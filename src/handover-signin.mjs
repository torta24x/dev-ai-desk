// Account handover (T-0247): the account of a real run, there and back. Only accounts.mjs touches a sign-in file; here is the order
// around it. The law: nothing is put live before the live sign-in was seen saved, byte for byte (liveIs), and only while no Claude
// runs, because a running one can write its old sign-in back or renew the one that was just saved. After a crash the bytes say where
// the switch stands: live = TO means it was done, and its mark (.current) is written again; no question is asked for that.
import { STEPS, say } from './handover-contract.mjs';
import { ended, stop, sumsOf, whoIsLive, zeroClaude } from './handover-rest.mjs';

const TRIES = 6; // for an account store that another program uses, each a pause apart
const AGAIN = ['switch_busy', 'profile_unavailable', 'renewing'];
// 2027-01-01 (T-0431): does the saved sign-in work? One that is being renewed is waited for (outside the lock of the accounts), filed, and asked once more.
const RENEW_WAIT_MS = 150_000;
async function asked(accounts, name) {
  const p = await accounts.probeSlot(name); if (p.code !== 'renewing') return p;
  await accounts.settleRenewals({ wait: RENEW_WAIT_MS }); return accounts.probeSlot(name);
}

// Before anything is touched: can this machine save the old sign-in, does the new one work, are they two accounts?
// clear = nothing else stands in the way, so the sign-in may be filed now: that proves the way, and writes the ids of a slot without them.
export async function signinChecks({ accounts, row: { from, to }, config, clear }) {
  const out = [], add = (code, names = [], level = null) => { const c = { ...say(code, { from, to, names }), about: 'accounts' }; out.push(level ? { ...c, level } : c); };
  const none = ['saveLive', 'liveIs', 'probeSlot', 'use', 'useVerified', 'liveNow'].filter((k) => typeof accounts?.[k] !== 'function'); if (none.length) { add('signin_missing', none); return out; }
  const p = await asked(accounts, to); if (p.code === 'renewing') add('renewing', [], 'FAIL'); else if (!p.verified) { add('to_not_proven', [], 'FAIL'); add('to_dead', [p.code]); }
  if (!clear || out.some((c) => c.level === 'FAIL')) return out;
  // Two names, one account? Only accounts.mjs reads the ids, and saveLive goes by them. The live sign-in is FROM's (checked before);
  // expected as TO's it goes to TO only when both are one account, else to its own slot, where it belongs anyway.
  if ((await accounts.saveLive({ expect: to })).slot === to) { add('same_account'); return out; }
  const s = await accounts.saveLive({ expect: from });
  if (!s.slot) add('live_unknown', [s.code], 'FAIL'); else if (s.slot !== from) add('from_not_live', [s.slot]); else if (!s.verified || !accounts.liveIs(from)) add('live_unknown', ['it changed while it was saved'], 'FAIL');
  else { const left = (await accounts.probeSlot(from)).minutesLeft; if (left !== null && left < config.liveMinLeftMin) add('live_expiring'); else add('ok'); }
  return out;
}


// The live sign-in goes into its slot. -> the slot that now holds exactly what is live. Call it only with zero Claude proven.
// expect = whose it should be. First without a guess; a guess (a mark in the slot, the old copy kept) only where no answer can come.
async function saved(r, expect, { guess = false, running = false } = {}) {
  let a = null;
  for (let i = 0; i < TRIES; i++) {
    if (i) await (running ? r.nap() : zeroClaude(r)); a = await r.accounts.saveLive({ expect }); // it takes some seconds, and a guess needs the proof fresh
    if (!a.slot && !running && (a.code === 'token_expired' || (guess && a.code === 'profile_failed'))) a = await r.accounts.saveLive({ expect, unverifiedOk: true });
    if (a.slot || !AGAIN.includes(a.code)) break;
  }
  if (a.code === 'live_older') throw stop('live_older'); // Δ 2026-12-25 (T-0247): the saved one is newer; filing the old one over it could lose the account
  if (!a.slot) throw stop('save_failed', a.code); if (!r.accounts.liveIs(a.slot)) throw stop('save_failed', 'it changed meanwhile');
  if (!a.verified) r.check('from_unproven', [], 'accounts'); return a.slot;
}
// Which slot holds what is live? Known by the bytes when it was saved before, else saved now. null = nothing usable is live, and what was
// live is saved since the park (a stop of the machine can leave the live file empty): there is nothing to lose.
async function holderOf(r, expect, first) {
  for (const n of first) if (r.accounts.liveIs(n)) return n;
  try { return await saved(r, expect); } catch (e) { if (e?.stop === 'save_failed' && e.names[0] === 'no_account' && r.last(STEPS.SAVE)?.what === 'done') return null; throw e; }
}

// All sessions are parked: the state of each conversation at rest, then the sign-in.
export async function save(r) {
  if (r.row().state === 'PARKED') {
    await zeroClaude(r); await sumsOf(r);
    if (r.facts().asLive) { r.state('FROM_SAVED'); return; } // the frame does it from there
    await zeroClaude(r); let slot = null; const from = r.row().from; // again, and right before: the sums can take minutes
    // Done before a crash and still true, byte for byte: not done again, so a run that is cut off at this point each time gets on.
    await r.effect(STEPS.SAVE, null, () => { slot = r.last(STEPS.SAVE)?.what === 'done' ? [from, r.row().to].find((n) => r.accounts.liveIs(n)) ?? null : null; return slot ? 'done' : 'not_done'; }, async () => { slot = await saved(r, from, { guess: true }); });
    if (slot !== from && slot !== r.row().to) { r.keep(null, { actualFrom: slot }); r.check('from_mismatch', [slot], 'accounts'); }
    r.state('FROM_SAVED');
  }
  r.state('READY', { go: false }); throw stop('owner_continue');
}

// The owner said go. The account to go to is asked again now: hours may have passed.
export async function ready(r) {
  const f = r.facts(); if (!f.go) throw stop('owner_continue');
  const p = await asked(r.accounts, r.to()); if (p.code === 'renewing') throw stop('renewing'); // nothing is known against it: the state stays
  if (!p.verified) { r.state('TO_DEAD'); throw stop('to_dead', p.code); }
  return swap(r);
}
async function put(r, name, savedFrom) {
  for (let i = 0; ; i++) try { return await r.accounts.useVerified(name, { savedFrom }); } catch (e) { if (!AGAIN.includes(e?.code) || i >= TRIES) throw e; if (e.code === 'renewing') await r.accounts.settleRenewals(); await zeroClaude(r); }
}
export async function swap(r) {
  const to = r.to(), from = r.from();
  await zeroClaude(r); const home = await holderOf(r, from, [to, from]); r.state('SWITCHING'); let code = null;
  try {
    // home = to: it was put live before a crash, or somebody signed in to it. The same call then only sets the mark right.
    await r.effect(STEPS.SWAP, null, () => (r.last(STEPS.SWAP)?.what === 'done' && r.accounts.liveIs(to) ? 'done' : 'not_done'), async () => { const a = await put(r, to, home); if (!r.accounts.liveIs(to)) code = 'the live file is another one'; else if (!a.verified) code = a.problem?.code ?? 'not confirmed'; });
  } catch (e) {
    if (!e?.reason || e.code === 'run_taken' || e.code === 'store_busy') throw e;
    if (e.code === 'renewing') throw stop('renewing'); if (AGAIN.includes(e.code)) throw stop('save_failed', e.code);
    if (!r.accounts.liveIs(to)) { r.state('TO_DEAD'); throw stop('to_dead', e.code); } code = e.code;
  }
  await zeroClaude(r); // one that lived across the switch could write the old sign-in back
  if (!code) { const l = await whoIsLive(r); if (!l.verified) code = l.code ?? 'not confirmed'; else if (l.slot !== to) code = `live is ${l.slot ?? 'an account that is not saved'}`; }
  if (!code) { r.line(r.row(), `  live account: ${to}`); r.state('SWITCHED', { liveAt: r.box.now() }); return; }
  try { await r.accounts.use(from, { savedFrom: await holderOf(r, to, [to]) }); } catch (e) { if (['run_taken', 'store_busy'].includes(e?.code)) throw e; throw stop('no_way_back', code); }
  if (!r.accounts.liveIs(from)) throw stop('no_way_back', code);
  r.state('SWITCH_FAILED'); throw stop('switch_failed', code);
}

// "continue --as-live": whatever account works and is live is the one. The way out when neither saved sign-in works any more. Sessions that
// run already read the live file again by themselves; while they run it is only saved, never written.
export async function asLive(r) {
  const up = r.sessions.some((s) => r.living(s)); if (!up) await zeroClaude(r); const l = await whoIsLive(r); if (!l.verified) throw stop('as_live_unproven', l.code ?? 'no answer');
  const slot = await saved(r, l.slot ?? r.to(), { running: up }); if (up) await r.accounts.markLive(slot); else await r.accounts.use(slot, { savedFrom: slot }); // both set its mark (.current)
  if (r.facts().ending === 'back_out') { r.keep(null, { actualFrom: slot, signinBack: true, asLive: false }); if (r.row().state !== 'RESUMING') r.state('RESUMING'); }
  else { r.keep(null, { actualTo: slot, usedLive: true, asLive: false }); r.state(r.sessions.some((s) => r.last(STEPS.START, s.name)) ? 'RESUMING' : 'SWITCHED', { liveAt: r.box.now() }); }
  await sumsOf(r, { only: r.sessions.filter((s) => r.facts(s.name).sums), again: true }); // who has not answered is told once more, with the account of now
}

// Going back before any switch: the sign-in was left alone, but a stop of the machine can leave the live file empty, cut or gone. Only then, and
// only while no Claude runs (one that runs can write its own sign-in back), the saved sign-in of From is put back when it works; the live file is
// looked at once more right before the write, because a person can sign in meanwhile. Δ 2026-12-25 (T-0247 rework7, lead's ruling of 18:15): a
// sign-in that Anthropic refuses is NEVER replaced: a 401 can be a passing trouble, and whose a refused token is cannot be told.
// -> null = fine, or nothing for this tool to do ; else why nobody is signed in now.
const nobody = (l) => !l.verified && l.code === 'no_account';
export async function liveAgain(r) {
  const from = r.from(); if (!nobody(await whoIsLive(r))) return null;
  if (!(await r.tools.park.zeroClaude()).none) return 'a Claude runs, so the saved sign-in was not written under it';
  for (let i = 0, why; ; i++) {
    try {
      const p = await r.accounts.probeSlot(from); why = p.code;
      if (p.verified) { if (!nobody(await whoIsLive(r))) return null; await r.accounts.use(from); why = 'the live file is another one'; if (r.accounts.liveIs(from)) { r.check('from_put_back', [], 'accounts'); r.line(r.row(), `  live account: ${from}, put back`); return null; } }
    } catch (e) { if (!e?.reason || ['run_taken', 'store_busy'].includes(e.code)) throw e; why = e.code; }
    if (!AGAIN.includes(why) || i >= TRIES) return why; await r.sleep(r.config.pollSec * 1000);
  }
}
// A live sign-in that Anthropic refuses, at an abort or a back out: said, never changed. nobody_live only when the saved one of From is refused too.
// end = the run ends now. Before that only the passing kind is noted: with both refused the first start shows it, and a later sign-in must not find an old FAIL.
export async function refusedLive(r, l, { end = true } = {}) {
  if (l.refused !== true) return false; const from = r.from(); let both = r.accounts.liveIs(from);
  if (!both) try { both = (await r.accounts.probeSlot(from)).refused === true; } catch (e) { if (!e?.reason) throw e; }
  if (both && end) r.check('nobody_live', ['Anthropic refuses the live sign-in, and the saved one too'], 'accounts'); else if (!both) r.check('live_refused', [l.current ?? from], 'accounts'); return true;
}

// Back out: the old account again, before anything is started. A switch that was never begun left the sign-in alone.
export async function backToFrom(r) {
  const f = r.facts(), touched = r.last(STEPS.SWAP) || f.usedLive;
  if (f.asLive) await asLive(r);
  else if (touched) {
    const from = r.from(); await zeroClaude(r); const home = await holderOf(r, r.to(), [from, r.to()]);
    try { await r.accounts.use(from, { savedFrom: home }); } catch (e) { if (!e?.reason) throw e; throw stop('no_way_back', e.code); }
    if (!r.accounts.liveIs(from)) throw stop('no_way_back', 'the live file is another one'); await zeroClaude(r);
  } else { const why = await liveAgain(r); if (why) throw stop('no_way_back', why); await refusedLive(r, await whoIsLive(r), { end: false }); } // refused: said, and the first start shows it
  // Ended, but the engine was cut off before it could write that down, or the machine had stopped: it is one of those that must come back.
  for (const s of r.sessions) if (!r.left(s) && ((r.last(STEPS.EXIT, s.name) && (await r.tools.park.park(s).probe()) === 'done') || await ended(r, s))) r.note(STEPS.EXIT, s.name, 'done');
  await sumsOf(r, { only: r.sessions.filter((s) => r.left(s)), again: true });
  r.keep(null, { signinBack: true }); if (r.row().state !== 'RESUMING') r.state('RESUMING');
}

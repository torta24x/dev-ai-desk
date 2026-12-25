// Account handover (T-0247): the parked sessions come back, each once, and the proof that nothing was lost. The first one comes
// back alone and must answer; then the leads, then the rest in small groups while the machine has room.
// Going back out uses the same way under the old account, for the sessions that were ended.
import { join } from 'node:path';
import { FILES, STEPS, refuse } from './handover-contract.mjs';
import { ended, keeper, outside, stop, sumsOf, whoIsLive, zeroClaude } from './handover-rest.mjs';
import { liveAgain, refusedLive } from './handover-signin.mjs';
import { notOpen, typeLine } from './handover-window.mjs';
import { cancelText, resumeText, startedAgainText } from './handover-words.mjs';

const isBack = (r) => r.facts().ending === 'back_out';
const account = (r) => (isBack(r) ? r.from() : r.to());
const listOf = (r) => (isBack(r) ? r.sessions.filter((s) => r.left(s)) : r.sessions);
const STARTS = 2; // one that ends again after so many starts is for the owner; his Continue counts from 0 again
const NO_ANSWER = ['marker_missing', 'message_arrived'];
const named = (list) => [list[0].code, list.filter((x) => x.code === list[0].code).map((x) => x.name)];

function setFlow(r) {
  const row = r.row(), word = isBack(r) ? row.flowBefore : row.flowAfter; if (!word || r.flowWord() === word) return null;
  return r.effect(STEPS.FLOW, null, () => (r.flowWord() === word ? 'done' : 'not_done'), () => { r.setFlow(word); if (r.flowWord() !== word) throw new Error('flow'); })
    .catch((e) => { if (['run_taken', 'store_busy'].includes(e?.code)) throw e; r.check('flow_failed', [word], 'flow'); }); // no reason to leave the sessions parked
}
async function start(r, old) {
  if ((r.facts(old.name).starts ?? 0) >= STARTS && await ended(r, old)) throw refuse('not_started', { names: old.name, cli: r.cli });
  const s = await r.tools.windows.windowFor(r, old), h = r.tools.resume.start(s), own = r.begun(STEPS.START, s.name), left = Boolean(r.last(STEPS.EXIT, s.name)); // before the new intent
  // act() looks for a living one itself and types nothing in doubt, so an answer that is not known goes on to it.
  if (await r.effect(STEPS.START, s.name, async () => ((await h.probe()) === 'done' ? 'done' : 'not_done'), () => h.act({ own, left }))) { r.line(r.row(), `  ${s.name}: started`); r.keep(s.name, { startedAt: null, starts: (r.facts(s.name).starts ?? 0) + 1 }); }
  if (!r.facts(s.name).startedAt) r.keep(s.name, { startedAt: new Date(r.box.now()).toISOString(), code: null });
}
const prompt = (r, s) => r.tell(STEPS.PROMPT, s, resumeText({ run: r.id, dir: r.row().dir, name: s.name, to: account(r), flow: r.flowWord() ?? 'not known', loadMax: r.config.loadMax, byDesk: r.facts(s.name).packet === 'desk', file: r.files().get(s.name) }));
// Did it answer, with its whole conversation? null = yes, else the code.
async function answered(r, s) {
  const f = r.facts(s.name); if (f.accepted || (f.marker && f.prefix)) return null;
  if (!f.marker) { if (!(await r.tools.verify.marker(s, r.id, { from: f.from ?? 0 }))) return f.arrived ? 'message_arrived' : 'marker_missing'; r.keep(s.name, { marker: true, code: null }); }
  if (!(await r.tools.verify.prefix(s, f.sums))) { r.keep(s.name, { prefix: false, code: 'transcript_changed' }); return 'transcript_changed'; }
  r.keep(s.name, { prefix: true, code: null }); return null;
}
async function group(r, list) {
  const bad = []; let wait = [];
  for (const s of list) {
    if (r.facts(s.name).accepted) continue; r.orders();
    try { await start(r, s); wait.push(s); } catch (e) { if (!e?.reason || ['run_taken', 'store_busy'].includes(e.code)) throw e; r.keep(s.name, { code: e.code }); bad.push({ name: s.name, code: e.code }); }
  }
  for (const from = r.box.now(); wait.length;) {
    const still = [];
    for (const s of wait) { const t = await prompt(r, s); if (t.state === 'queued') still.push(s); else if (t.state === 'refused') { r.keep(s.name, { code: 'message_refused' }); bad.push({ name: s.name, code: 'message_refused' }); } }
    wait = still; if (!wait.length) break;
    if (r.box.now() - from >= r.config.markerMin * 60_000) { for (const s of wait) { r.keep(s.name, { code: 'prompt_not_delivered' }); bad.push({ name: s.name, code: 'prompt_not_delivered' }); } break; }
    await r.nap(1);
  }
  return bad;
}
async function room(r) {
  for (const from = r.box.now(); r.box.load() >= r.config.loadMax;) {
    const n = r.box.load().toFixed(1); if (r.box.now() - from >= r.config.loadWaitMin * 60_000) throw stop('load_high', [], { n });
    r.wait('load_high', [], { n }); await r.nap();
  }
  r.goOn();
}

// Going back out: one that this run had not ended, and that is gone all the same (the machine had stopped), comes back with the others.
async function joinGone(r) {
  let n = 0; if (isBack(r)) for (const s of r.sessions) if (!r.left(s) && await ended(r, s)) { r.note(STEPS.EXIT, s.name, 'done'); n++; }
  return n;
}
export async function comeBack(r) {
  await joinGone(r); if (isBack(r)) await sumsOf(r, { only: r.sessions.filter((s) => r.left(s) && !r.facts(s.name).sums && !r.living(s)) }); // at rest now, before it starts
  const f = r.facts(), list = listOf(r), { resume } = r.tools; await setFlow(r);
  // Nobody was started yet: the last moment to see that no Claude runs and that the right account is live.
  if (!isBack(r) && !r.sessions.some((s) => r.last(STEPS.START, s.name))) {
    await zeroClaude(r); const l = await whoIsLive(r);
    if (!l.verified) throw stop('live_unknown', l.code ?? 'no answer'); if (l.slot !== r.to()) { r.state('READY'); throw stop('wrong_live', l.slot ?? 'one that is not saved'); }
  }
  await keeper(r);
  if (r.row().state !== 'RESUMING') r.state('RESUMING');
  // Going back out there is nothing to try out: the account is the one they had. Each one is started, whatever another one does.
  const bad = [], tired = (s) => bad.some((x) => x.name === s.name); let first = null;
  while (!isBack(r) && (first = resume.pilot(list.filter((s) => !tired(s)), f.parkLast)) && !r.facts(first.name).accepted) {
    const it = first, fail = (code) => { r.keep(it.name, { code }); const w = r.words(code, [it.name], { line: typeLine(it), session: it.name.split(':')[0] }); return stop('pilot_failed', it.name, { why: w.words, do: w.fix }); };
    const one = async () => { const b = await group(r, [it]); if (b.length && (b[0].code !== 'not_started' || (r.facts(it.name).starts ?? 0) < STARTS)) throw fail(b[0].code); bad.push(...b); return !b.length; }; // it came up, and ended again each time: that says nothing of the account, so another one goes first
    if (!(await one())) continue;
    for (let code; !tired(it) && (code = await answered(r, it));) {
      if (await ended(r, it)) { await one(); continue; }
      if (!NO_ANSWER.includes(code) || r.past(r.sentAt(STEPS.PROMPT, it.name), r.config.markerMin)) throw fail(code); await r.nap();
    }
    if (!tired(it)) break;
  }
  const rest = list.filter((s) => s.name !== first?.name && !tired(s)), lead = (s) => f.parkLast.includes(s.name);
  const groups = [...resume.batches(f.parkLast.map((n) => rest.find((s) => s.name === n)).filter(Boolean), r.config.batchSize), ...resume.batches(rest.filter((s) => !lead(s)), r.config.batchSize)];
  for (const g of groups) { if (g.some((s) => !r.living(s))) await room(r); bad.push(...await group(r, g)); }
  if (bad.length) { await others(r, list.filter((s) => !tired(s))); throw stop(...named(bad)); }
  r.state('VERIFYING');
}

// One is for the owner; what the others answer is still seen, so that he reads the truth about them.
async function others(r, list) {
  for (;;) {
    let open = 0; for (const s of list) { const code = await answered(r, s); if (code && NO_ANSWER.includes(code) && !r.past(r.sentAt(STEPS.PROMPT, s.name), r.config.markerMin) && !(await ended(r, s))) open++; else if (code) r.keep(s.name, { code }); }
    if (!open) return; await r.nap();
  }
}
export async function verify(r) {
  if (await joinGone(r)) { r.state('RESUMING'); return; }
  const list = listOf(r), open = (s) => !r.facts(s.name).accepted;
  for (;;) {
    // The owner said "send again", or one is not open any more (the machine had stopped): back to the start of the sessions.
    if (list.some((s) => open(s) && (r.last(STEPS.PROMPT, s.name)?.code === 'again' || r.facts(s.name).lookAgain))) { r.state('RESUMING'); return; }
    for (const s of list.filter(open)) if (await ended(r, s)) { r.keep(s.name, { code: null }); r.state('RESUMING'); return; }
    const bad = []; for (const s of list.filter(open)) { const code = await answered(r, s); if (code) bad.push({ name: s.name, code, late: !NO_ANSWER.includes(code) || r.past(r.sentAt(STEPS.PROMPT, s.name), r.config.markerMin) }); r.orders(); }
    if (!bad.length) break; if (bad.every((x) => x.late)) { for (const x of bad) r.keep(x.name, { code: x.code }); throw stop(...named(bad)); }
    await r.nap();
  }
  const read = await r.read(), now = await read.take(), twice = r.tools.verify.doubles(now); if (twice.length) throw stop('opened_twice', twice);
  const more = await outside(r, now); if (!more) throw stop('not_looked', 'the list of programs'); if (more.length) throw stop('opened_twice', more.map((x) => `${x.name} (process ${x.pid}, outside its window)`));
  const gone = r.tools.verify.missing({ sessions: r.sessions.filter(open) }, now);
  if (gone.length) { for (const n of gone) r.keep(n, { code: 'session_missing' }); r.state('RESUMING'); throw stop('session_missing', gone); } // continue starts them again
  const d = r.tools.verify.manifestDiff(r.manifest(), await read.manifest()), seen = [...d.added, ...d.removed, ...d.changed];
  if (seen.length && r.facts().sumsOk !== JSON.stringify(d)) { r.keep(null, { sumsSeen: JSON.stringify(d) }); throw stop('sums_changed', seen.length > 5 ? [...seen.slice(0, 5), `${seen.length - 5} more`] : seen); }
  const want = account(r); let l = await whoIsLive(r); for (let i = 0; i < 3 && !l.verified; i++) { await r.nap(); l = await whoIsLive(r); }
  if (l.verified && l.slot !== want) throw stop('wrong_live', l.slot ?? 'one that is not saved', { to: want });
  if (!l.verified) { if (!isBack(r)) throw stop('live_unknown', l.code ?? 'no answer'); r.check('live_unknown', [l.code ?? 'no answer'], 'accounts'); }
  r.keep(null, { liveAt: r.box.now() });
  if (isBack(r)) await cancel(r, r.sessions.filter((s) => !r.left(s)));
  await finish(r, isBack(r) ? 'BACKED_OUT' : 'CLOSED');
}

// Those that were told to pause hear that they can go on, and so does each one that was started again for it.
export async function cancel(r, list) {
  const back = new Set(r.facts().startedAgain ?? []), told = (s) => { const l = r.last(STEPS.PAUSE, s.name); return l && !(l.what === 'fail' && ['queued', 'message_refused'].includes(l.code)); };
  const wait = new Set(list.filter((s) => back.has(s.name) || told(s))), from = r.box.now();
  for (;;) {
    for (const s of [...wait]) {
      const t = await r.tell(STEPS.CANCEL, s, (back.has(s.name) ? startedAgainText : cancelText)({ run: r.id })); if (t.state === 'sent') { wait.delete(s); r.keep(s.name, { code: null }); } else if (t.state !== 'queued') { r.check('cancel_not_delivered', [s.name], 'sessions'); wait.delete(s); }
    }
    if (!wait.size) return;
    if (r.box.now() - from >= r.config.markerMin * 60_000) { r.check('cancel_not_delivered', [...wait].map((s) => s.name), 'sessions'); return; }
    await r.sleep(r.config.pollSec * 1000); r.mine.beat(); // no order can change this any more
  }
}
// Called off before the run ended anybody. Whose Claude is gone all the same (the machine had stopped) is started again; one that does not
// come back is named at the end with its lines.
export async function abort(r) {
  r.folder(join(r.row().dir, FILES.prompts)); if (r.sessionsKnown()) await liveAgain(r); // what it could not do is said at the end
  const gone = [], lost = new Set(); if (r.sessionsKnown()) for (const s of r.sessions) if (await ended(r, s)) gone.push(s);
  if (gone.length) {
    await keeper(r); r.keep(null, { startedAgain: [...new Set([...(r.facts().startedAgain ?? []), ...gone.map((s) => s.name)])] });
    for (const s of gone) { r.orders(); await room(r); try { await start(r, s); } catch (e) { if (!e?.reason || ['run_taken', 'store_busy'].includes(e.code)) throw e; r.keep(s.name, { code: e.code }); lost.add(s.name); } }
  }
  if (r.sessionsKnown()) await cancel(r, r.sessions.filter((s) => !lost.has(s.name))); await finish(r, 'ABORTED');
}
// Which of ours are not open now, and what a person types to open them. Asked at every end, so no end is silent about one.
export async function notBack(r) {
  const out = r.sessionsKnown() ? await notOpen(r.box, r.sessions, r.row().dir) : [];
  r.keep(null, { notBack: out, startedAgain: (r.facts().startedAgain ?? []).filter((n) => !out.some((x) => x.name === n)) }); if (out.length) r.check('not_back', out.map((x) => x.name), 'sessions'); return out;
}
// Who is live at the end, and its mark. The run that closes has just proven it; a question that has no answer now does not undo that.
async function endLive(r, state) {
  let l = await whoIsLive(r); if (!l.verified && l.code !== 'no_account' && state === 'CLOSED') l = { slot: r.to(), verified: true, code: null }; r.keep(null, { endLive: l });
  if (l.verified || l.code === 'no_account') await r.accounts.markLive?.(l.slot).catch(() => {}); // the mark only; the next switch sets it again
  if (l.code === 'no_account') r.check('nobody_live', ['nobody is signed in'], 'accounts'); else if (state !== 'CLOSED' && await refusedLive(r, l)) { /* said there */ } else if (!l.verified && state !== 'CLOSED') r.check('live_unknown', [l.code ?? 'no answer'], 'accounts', 'WARN');
}

// The hold goes first, then the run is closed: a crash between the two does the end again, and the other way round the hold would
// stay behind a closed run and keep everything else stopped.
export async function finish(r, state) {
  await endLive(r, state); const gone = await notBack(r); r.goOn(); if (r.tools.holds.heldBy() !== null && !r.tools.holds.release(r.id)) r.check('hold_unknown', [], 'hold');
  if (state === 'CLOSED') r.mine.patch({ result: gone.length ? 'WARN' : 'PASS' }); r.mine.close(state); r.line(r.row(), `RUN ${r.id} ${state}`); r.papers();
}

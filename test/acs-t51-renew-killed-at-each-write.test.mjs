// ACS-T51 [sev:critical] Dev Desk T-0334: the desk is killed (kill -9) just before each write of a renew. No sign-in is lost, no name is added, the next press ends it.
// Owner words (2026-12-29, verbatim): "we would rather have just 2 accounts switching back and forth rather than creating new accounts every single time."
// §1 the order of the writes: what is replaced is kept first, then the slot, the live file; the mark only when its name changes. Each is a whole new file put in place.
// §2 killed at each write, for: a renew, the same bytes live and saved, an expired live sign-in, the other account live, Replace and use now.
// §3 killed at each write of the switch after a save without "use now".
// §4 a stop or a disk error at any write of a renew, then to the other account and back with no press in between: once the new sign-in is saved it is the live one.
// §6 Replace while the other account is live, stopped at any write: the name holds one whole sign-in and its own facts, the old or the new ones, and works.
// §5 a disk error at any write (refused, or done and then reported): the same press, with the same sign-in, finishes the renew.
import './helpers/no-real-home.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { bytes, cred, json, pair, tokenIn } from './helpers/accounts-two-box.mjs';
import { other } from './hnd-t60-signin-box.mjs';

const PRESS = (tag) => `const { id } = await acc.startLogin('a'); tell(await acc.finishLogin(id, 'a/a/${tag}', { useNow: true }));`;
// Refused first, then Replace. When the press before got far enough the name has the other account already: then the first call saves it.
const REPLACE = (tag) => `const { id } = await acc.startLogin('a'); let r = null; try { r = await acc.finishLogin(id, 'c/c/${tag}', { useNow: true }); } catch (x) { if (x.code !== 'wrong_account') throw x; } tell(r ?? await acc.finishLogin(id, '', { useNow: true, replace: true }));`;
const WATCH = `const real2 = fs.renameSync; const to = []; fs.renameSync = (f, x) => { to.push(String(x).split('/').pop()); return real2(f, x); }; syncBuiltinESMExports();`;
const CASES = {
  'a renew': { set: () => {}, press: PRESS, who: 'a' },
  'the same bytes live and saved': { set: (e) => e.putLive(bytes(e.slot('a'))), press: PRESS, who: 'a' },
  'an expired live sign-in': { set: (e) => e.putLive(cred('tok-a-live', { expiresAt: 1 })), press: PRESS, who: 'a' },
  'the other account live': { set: (e) => { e.mark('b\n'); e.putLive(cred('tok-b-live')); }, press: PRESS, who: 'a' },
  'Replace and use now': { set: () => {}, press: REPLACE, who: 'c' },
};

for (const [what, c] of Object.entries(CASES).slice(0, 3)) test(`ACS-T51 §1 the order of the writes: ${what}`, async (t) => {
  const e = await pair(t); c.set(e); const live = e.live.split('/').pop(); const { ino } = statSync(e.live); const r = await other(t, e, `${WATCH} ${c.press('n1')} tell({ to });`).end; const to = r.lines.find((l) => l.to)?.to; assert.ok(to, r.text);
  const at = (x) => { const i = to.indexOf(x); assert.ok(i >= 0, `${x} is written: ${to}`); assert.equal(to.lastIndexOf(x), i, `${x} is written once`); return i; }; const kept = to.map((x, i) => (/\.json\.prev-|^before-desk-/.test(x) ? i : -1)).filter((i) => i >= 0);
  const order = ['a.json', live].map(at); assert.equal(to.includes('.current'), false, 'its name is the same, so it stays: its time is the one of the last switch (T-0431)'); assert.ok(to.includes('a.meta')); // where the ids go is held by §2 to §5, by what is on the disk after a stop
  assert.deepEqual(order, [...order].sort((x, y) => x - y), String(to)); assert.ok(Math.max(...kept) < order[0], String(to)); assert.equal(kept.length, { 'a renew': 2, 'the same bytes live and saved': 1, 'an expired live sign-in': 3 }[what], String(to)); assert.ok(to.filter((x) => x === 'a.meta').length <= 2 && to.length <= kept.length + 5, String(to)); assert.notEqual(statSync(e.live).ino, ino, 'a new file, not written in place');
});

// What holds after a kill at any write.
function whole(e, before, who, at) {
  for (const f of readdirSync(e.slots).filter((x) => /\.json$|\.meta$|\.json\.prev-/.test(x))) assert.notEqual(json(join(e.slots, f)), null, `${at}: ${f} is whole`); assert.notEqual(json(e.live), null, `${at}: the live file is whole`);
  assert.deepEqual([e.lost(before), e.shown()], [[], ['a', 'b']], at); if (tokenIn(e.live) === `tok-${who}-n1`) assert.equal(tokenIn(e.slot('a')), `tok-${who}-n1`, `${at}: live only after it is saved`); assert.match(e.current() ?? '', /^(a|b|before-desk-[\w-]+)$/, at);
  if (tokenIn(e.slot('b')) !== 'tok-b-slot') assert.equal(tokenIn(e.slot('b')), 'tok-b-live', at);
}
for (const [what, c] of Object.entries(CASES)) test(`ACS-T51 §2 killed before each write, then the same press again: ${what}`, async (t) => {
  const clean = await pair(t); c.set(clean); const end = (await other(t, clean, c.press('n1')).end).lines.at(-1); assert.equal(end.done, true, JSON.stringify(end)); assert.equal(tokenIn(clean.live), `tok-${c.who}-n1`, 'a run that nobody stops puts it live'); assert.ok(end.renames >= 4, String(end.renames));
  for (let n = 1; n <= end.renames; n += 1) {
    const e = await pair(t); c.set(e); const before = e.tokens(); const at = `killed before write ${n} of ${end.renames}`; const r = await other(t, e, c.press('n1'), { dieAtRename: n }).end; assert.equal(r.signal, 'SIGKILL', `${at}: ${r.text}`); whole(e, before, c.who, at);
    const again = await other(t, e, c.press('n2')).end; const fin = again.lines.at(-1); assert.equal(fin.done, true, `${at}, then again: ${again.text}`);
    const tok = tokenIn(e.live); assert.match(tok, new RegExp(`^tok-${c.who}-n2$`), at); assert.deepEqual([tokenIn(e.slot('a')), e.current(), e.shown(), e.lost(before)], [tok, 'a', ['a', 'b'], []], at); assert.equal(bytes(e.live), bytes(e.slot('a')), at); assert.equal((await e.acc.useVerified('a')).verified, true, at);
  }
});

test('ACS-T51 §3 saved without "use now", then the switch is killed before each write: the new sign-in stays, the next switch puts it live', async (t) => {
  const set = async () => { const e = await pair(t); await e.press('a', 'a/a/n1'); return e; }; const clean = await set(); const end = (await other(t, clean, `tell(await acc.use('a'))`).end).lines.at(-1); assert.equal(end.done, true); assert.equal(tokenIn(clean.live), 'tok-a-n1');
  for (let n = 1; n <= end.renames; n += 1) { const e = await set(); const before = e.tokens(); const at = `killed before write ${n} of ${end.renames}`; const r = await other(t, e, `tell(await acc.use('a'))`, { dieAtRename: n }).end; assert.equal(r.signal, 'SIGKILL', r.text); assert.deepEqual([e.lost(before), tokenIn(e.slot('a')), e.shown()], [[], 'tok-a-n1', ['a', 'b']], at); assert.equal((await e.acc.useVerified('a')).verified, true, at); assert.deepEqual([tokenIn(e.live), e.lost(before)], ['tok-a-n1', []], at); }
});

// The n-th rename breaks like a bad disk, once. late = the file is in place and the error comes after it (its folder could not be forced to disk).
const BREAK = (n, late) => `const real3 = fs.renameSync; let k = 0; fs.renameSync = (f, x) => { k += 1; if (k !== ${n}) return real3(f, x); if (${late}) real3(f, x); throw Object.assign(new Error('a made-up disk error'), { code: 'EIO', syscall: 'rename' }); }; syncBuiltinESMExports();`;
const FIRST = `const { id } = await acc.startLogin('a'); let code = null; try { await acc.finishLogin(id, 'a/a/n1', { useNow: true }); } catch (x) { code = x.code ?? 'no code'; }`;
const RENEWS = Object.entries(CASES).filter(([k]) => ['a renew', 'the same bytes live and saved', 'the other account live'].includes(k));
const STOPS = { 'killed before': (e, t, n) => other(t, e, PRESS('n1'), { dieAtRename: n }).end, 'a disk error instead of': (e, t, n) => other(t, e, `${BREAK(n, false)} ${FIRST} tell({ code });`).end, 'a disk error after': (e, t, n) => other(t, e, `${BREAK(n, true)} ${FIRST} tell({ code });`).end };
for (const [what, c] of RENEWS) for (const [stop, go] of Object.entries(STOPS)) test(`ACS-T51 §4 ${stop} each write, then away and back: ${what}`, async (t) => {
  const clean = await pair(t); c.set(clean); const end = (await other(t, clean, PRESS('n1')).end).lines.at(-1); assert.equal(end.done, true); let saved = 0;
  for (let n = 1; n <= end.renames; n += 1) {
    const e = await pair(t); c.set(e); const before = e.tokens(); const at = `${stop} write ${n} of ${end.renames}`; const r = await go(e, t, n); if (stop === 'killed before') assert.equal(r.signal, 'SIGKILL', r.text); whole(e, before, 'a', at);
    const there = tokenIn(e.slot('a')) === 'tok-a-n1'; const old = tokenIn(e.live); for (const to of ['b', 'a', 'b', 'a']) { assert.equal((await e.acc.useVerified(to)).verified, true, at); assert.equal(tokenIn(e.live).startsWith(`tok-${to}-`), true, at); }
    if (there) { saved += 1; assert.equal(tokenIn(e.live), 'tok-a-n1', `${at}: the new sign-in was saved (live was ${old}), so it is the live one`); assert.equal(tokenIn(e.slot('a')), 'tok-a-n1', at); } assert.deepEqual([e.lost(before), e.shown()], [[], ['a', 'b']], at);
  }
  assert.ok(saved >= (what === 'the other account live' ? 2 : 1), `only ${saved} stops after the slot was written`); // .current is no write when its name stays (T-0431)
});
for (const [what, c] of RENEWS) for (const late of [false, true]) test(`ACS-T51 §5 a disk error ${late ? 'after' : 'instead of'} each write, then the same press: ${what}`, async (t) => {
  const clean = await pair(t); c.set(clean); const end = (await other(t, clean, PRESS('n1')).end).lines.at(-1); assert.equal(end.done, true);
  for (let n = 1; n <= end.renames; n += 1) {
    const e = await pair(t); c.set(e); const before = e.tokens(); const at = `a disk error at write ${n} of ${end.renames}`; const r = await other(t, e, `${BREAK(n, late)} let first = null, code = null; const { id } = await acc.startLogin('a'); try { first = await acc.finishLogin(id, 'a/a/n1', { useNow: true }); } catch (x) { code = x.code ?? 'no code'; } tell({ first, code }); if (!first?.use?.done) tell({ again: await acc.finishLogin(id, '', { useNow: true }) });`).end;
    const said = r.lines.find((l) => 'code' in l); assert.ok(said, r.text); assert.ok(said.code !== null || said.first.use.done === false, `${at}: it is said`); assert.equal(r.lines.at(-1).done, true, `${at}, the same press: ${r.text}`); assert.equal(r.lines.find((l) => l.again)?.again.use.done, true, `${at}: ${r.text}`);
    assert.deepEqual([tokenIn(e.live), tokenIn(e.slot('a')), e.current(), e.shown(), e.lost(before), e.litter()], ['tok-a-n1', 'tok-a-n1', 'a', ['a', 'b'], [], []], at); await e.acc.useVerified('b'); await e.acc.useVerified('a'); assert.equal(tokenIn(e.live), 'tok-a-n1', at);
  }
});

test('ACS-T51 §6 Replace while the other account is live, killed before each write: the name works with what it holds, and stays right there and back', async (t) => {
  const set = async () => { const e = await pair(t); e.mark('b\n'); e.putLive(cred('tok-b-live')); return e; }; const clean = await set(); const end = (await other(t, clean, REPLACE('n1')).end).lines.at(-1); assert.equal(end.done, true); assert.equal(tokenIn(clean.live), 'tok-c-n1'); const seen = new Set();
  for (let n = 1; n <= end.renames; n += 1) {
    const e = await set(); const before = e.tokens(); const at = `killed before write ${n} of ${end.renames}`; const r = await other(t, e, REPLACE('n1'), { dieAtRename: n }).end; assert.equal(r.signal, 'SIGKILL', r.text); const has = tokenIn(e.slot('a')); assert.ok(['tok-a-slot', 'tok-c-n1'].includes(has), `${at}: ${has}`); seen.add(has);
    for (const to of ['b', 'a', 'b', 'a']) { const x = await e.acc.useVerified(to).catch((err) => { throw new Error(`${at}, slot ${has}: use ${to}: ${err.code}`); }); assert.equal(x.verified, true, at); } assert.deepEqual([tokenIn(e.live), tokenIn(e.slot('a')), tokenIn(e.slot('b')), e.lost(before), e.shown()], [has, has, 'tok-b-live', [], ['a', 'b']], at);
  }
  assert.equal(seen.size, 2, 'stops on both sides of the slot');
});

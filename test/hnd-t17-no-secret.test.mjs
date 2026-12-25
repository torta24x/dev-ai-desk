// HND-T17 (T-0247; plan HND-T45 "planted token, e-mail and transcript sentence appear in no result"). Seam: every result of
// src/handover-snapshot.mjs on the full box, where each planted text sits in all the places it could come from.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fullBox, accounts, leaks, PLANTED } from './fixtures/handover/box.mjs';
import { openSnapshot, snapshotPage } from '../src/handover-snapshot.mjs';

const { b, s } = await fullBox(); test.after(() => b.end());
const S = openSnapshot({ box: b.box, config: b.config, scan: b.scan }); const snap = await S.take().catch((e) => e); // an error fails each test below on its own

test('HND-T17 §1 no token, e-mail, talk, agent prompt or screen text in the snapshot', () => { assert.equal(snap.sessions.length, 7); assert.deepEqual(leaks(snap), []); });
test('HND-T17 §2 nor any part of the e-mail, masked or not', () => { assert.equal(snap.sessions.length, 7); assert.ok(!/hazel|example\.org|\w\*\*\*@/.test(JSON.stringify(snap))); });
test('HND-T17 §3 the agent whose description held them is still listed, with the harmless words', () => {
  const d = snap.sessions.find((r) => r.name === 'elm').agents.map((a) => a.description).find((x) => x !== 'count the pears'); assert.match(d, /^ask .*with/); assert.ok(d.length < 120);
});
test('HND-T17 §4 nor in the checks', () => { const c = S.checks({ snapshot: snap, accounts: accounts(), from: 'north', to: 'south' }); assert.ok(c.length > 5); assert.deepEqual(leaks(c), []); });
test('HND-T17 §5 nor in the page of a session, which still says what a resume needs', () => {
  for (const r of snap.sessions) assert.deepEqual(leaks(snapshotPage(r, snap)), [], r.name);
  const p = snapshotPage(snap.sessions.find((r) => r.name === 'elm'), snap);
  for (const w of ['elm', s.elm.id, s.elm.cwd, 'hive', 'count the pears', 'wf_1a2b3c4d-5e6', '*/7 * * * *']) assert.ok(p.includes(w), w);
  assert.match(snapshotPage(snap.sessions.find((r) => r.name === 'alder'), snap), /--effort['"]? ['"]?medium/);
});
test('HND-T17 §6 the command line of a child is never kept, only its program name', () => { for (const r of snap.sessions) for (const c of r.children) assert.match(c.comm, /^[\w.-]+$/); assert.ok(!JSON.stringify(snap).includes(PLANTED.token.slice(0, 13))); });

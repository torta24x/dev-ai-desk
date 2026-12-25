// HND-T42 (T-0247; plan 1 "Journal law", 2.5; check 4): the proof that a session is parked, an exit that takes too long, and an
// engine that ends at any key. Seam: openPark().park(row) -> { probe, act }, made-up tmux and /proc.
// Delta 2026-12-25 (rework3.md, ruling 6): the menus here name a helper, a shell in the menu is not ended any more.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { parkBox, open, tryPark, faults, LINE } from './fixtures/handover/park-box.mjs';

const probe = async (w, v) => (await open(w)).park.park(v.row).probe();

test('HND-T42 §1 Claude ends only after 50 s: parked, with no key while it waits', async (t) => {
  const w = parkBox(t), v = w.session('alder', 1); w.slowMs = 50_000; const r = await tryPark(w, v); assert.equal(r.ok, true, r.text);
    assert.deepEqual(w.keys().slice(0, 2), ['/exit', 'Enter']); assert.ok(w.pressed.slice(2).every((k) => k.front === 'bash'));
});
test('HND-T42 §2 longer than the limit: stuck and named after about 60 s, no second try, no signal', async (t) => {
  const w = parkBox(t), v = w.session('alder', 1); v.exits = false; const r = await tryPark(w, v);
  assert.equal(r.ok, false); assert.equal(r.state, 'PARK_STUCK'); assert.equal(r.code, 'exit_slow'); assert.match(r.text, /alder/);
    assert.ok(r.ms >= 59_000 && r.ms <= 75_000, `waited ${r.ms} ms`); assert.deepEqual(w.keys(), ['/exit', 'Enter']); assert.equal(r.probe, 'not_done'); assert.deepEqual(faults(w), []);
});
test('HND-T42 §3 longer than the limit after the pick in the menu: the pick is not done again', async (t) => {
  const w = parkBox(t), v = w.session('alder', 1, { work: 'helper' }); w.slowMs = 500_000; const r = await tryPark(w, v);
  assert.equal(r.ok, false); assert.equal(r.code, 'exit_slow'); assert.match(r.text, /alder/); assert.equal(w.pressed.filter((k) => k.menu).length, 1); assert.deepEqual(faults(w), []);
});
test('HND-T42 §4 the limit comes from the config', async (t) => {
  const w = parkBox(t), v = w.session('alder', 1); v.exits = false; const r = await tryPark(w, v, { config: { exitWaitSec: 10 } }); assert.equal(r.code, 'exit_slow');
    assert.ok(r.ms >= 9_000 && r.ms <= 20_000, `waited ${r.ms} ms`);
});
test('HND-T42 §5 probe: lives = not_done, gone = done', async (t) => {
  const w = parkBox(t), v = w.session('alder', 1); assert.equal(await probe(w, v), 'not_done'); w.leave(v); await w.sleep(5000); assert.equal(await probe(w, v), 'done');
    assert.deepEqual(w.keys(), []);
});
test('HND-T42 §6 probe: the same process number with another start time is another program', async (t) => {
  const w = parkBox(t), v = w.session('alder', 1), n = w.reuse(v, ['/opt/node/bin/claude', '--resume', 'x']); assert.equal(n.pid, v.row.claudePid);
    assert.notEqual(String(n.start), v.row.procStart); assert.equal(await probe(w, v), 'done'); assert.deepEqual(w.keys(), []);
});
test('HND-T42 §7 probe: the process cannot be read = unknown, never done', async (t) => {
  const w = parkBox(t), v = w.session('alder', 1), stat = join(w.procDir, String(v.main.pid), 'stat'); w.file(stat, 'not a line of this kind'); assert.equal(await probe(w, v), 'unknown');
  rmSync(w.procDir, { recursive: true }); assert.equal(await probe(w, v), 'unknown');
});
test('HND-T42 §8 probe: a row without a start time proves nothing', async (t) => {
  const w = parkBox(t), v = w.session('alder', 1); v.row.procStart = null; assert.notEqual(await probe(w, v), 'done'); assert.equal((await tryPark(w, v)).ok, false);
    assert.deepEqual(w.keys(), []);
});
test('HND-T42 §9 a session file that stayed behind does not keep a dead Claude alive', async (t) => {
  const w = parkBox(t), v = w.session('alder', 1); w.leave(v); await w.sleep(5000); w.sessionFile(v.main.pid, v.file); assert.equal(await probe(w, v), 'done');
});
// The engine ends right before or right after the nth key. A new engine asks probe, and acts again only on not_done.
const SHAPES = { 'nothing running': '', 'a helper at rest': 'helper' };
for (const [i, [name, work]] of Object.entries(SHAPES).entries()) for (const wait of [0,
  5000]) test(`HND-T42 §10.${i + 1}${wait ? 'b' : 'a'} the engine ends at each key (${name}), the next one looks ${wait ? 'later' : 'at once'}`, async (t) => {
  const clean = parkBox(t), c = clean.session('alder', 1, { work }); assert.equal((await tryPark(clean, c)).ok, true); const all = clean.pressed.length;
    assert.ok(all >= (work ? 5 : 4), `${all} keys`);
  for (let n = 1; n <= all; n++) for (const when of ['before', 'after']) {
    const at = `key ${n} of ${all}, ${when} it`, w = parkBox(t), v = w.session('alder', 1, { work }); w.crash = { n, when };
    const first = await tryPark(w, v); assert.ok(w.engineDead, at); if (w.alive(v)) assert.equal(first.ok, false, at);
    w.reborn(); if (wait) await w.sleep(wait); const p = await probe(w, v); assert.equal(p, w.alive(v) ? 'not_done' : 'done', at);
    // Its own /exit in the box, its own open menu and an exit under way are all finished by the second try.
    if (p !== 'done') { const r = await tryPark(w, v); assert.ok(r.ok || r.state === 'PARK_STUCK', at); if (!r.ok) { await w.sleep(5000); const again = await probe(w, v);
      if (again !== 'done') { const r3 = await tryPark(w, v); assert.equal(r3.ok, true, `${at}: ${r3.text}`); } } }
    assert.equal(await probe(w, v), 'done', at); assert.deepEqual(faults(w), [], at); assert.ok(w.ran.length <= 1, at); assert.ok(['', LINE].includes(v.line), at);
  }
});
test('HND-T42 §11 tmux ends the call with an error after the key went in: the pick is not pressed twice', async (t) => {
  const w = parkBox(t), v = w.session('alder', 1, { work: 'helper' }); const exec = w.box.exec; w.box.exec = async (cmd, args, x) => { const r = await exec(cmd, args, x);
    return args[0] === 'send-keys' && /^\d$/.test(args.at(-1)) ? { code: 1, stdout: '', stderr: 'timeout' } : r; };
  await tryPark(w, v); assert.deepEqual(w.picks, ['Exit and stop tasks']); assert.equal(w.pressed.filter((k) => /^\d$/.test(k.keys)).length, 1); assert.deepEqual(faults(w), []);
});

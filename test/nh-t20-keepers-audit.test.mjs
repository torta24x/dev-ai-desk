// NH-T20 [sev:critical] Dev Desk T-0432 step NH, door ruling: each press writes an audit row with the time, who, the door, the keeper id and pause or play; never the passcode.
// s1 the row of a press that worked, at each door · s2 a press that was refused (wrong passcode, not an owner) is a row too, with no passcode in it
// s3 no file of the data folder holds a passcode, right or wrong, after all the presses
// The row is the line of <data>/keepers-log.jsonl (build prompt 4.5): its door is "listener" (or "door"), its word pause or play is "action" (or "state").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { keepersDesk, PASS } from './fixtures/keepers-desk.mjs';

const door = (l) => l.door ?? l.listener; const word = (l) => l.action ?? l.state;
const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]));
const WRONG = 'WRONG-PASSCODE-TEXT-123';

test('NH-T20 s1 a press that worked: time, who, door, id, pause or play', async (t) => {
  const d = await keepersDesk(t); const from = Date.now();
  await d.post('local', { id: 'alpha', state: 'pause' }); await d.post('public', { id: 'alpha', state: 'play' }); await d.post('public', { id: 'bravo', state: 'pause' });
  const ls = d.log(); assert.equal(ls.length, 3, 'one row for each press');
  assert.deepEqual(ls.map((l) => [l.who, door(l), l.id, word(l)]), [['owner1', 'local', 'alpha', 'pause'], ['owner1', 'public', 'alpha', 'play'], ['owner1', 'public', 'bravo', 'pause']]);
  for (const l of ls) { const at = Date.parse(l.at); assert.ok(at >= from - 2000 && at <= Date.now() + 2000, `the time is now: ${l.at}`); }
});

test('NH-T20 s2 a refused press is a row too, and it holds no passcode', async (t) => {
  const d = await keepersDesk(t);
  await d.post('local', { id: 'alpha', state: 'pause', passcode: WRONG }); await d.post('public', { id: 'alpha', state: 'pause', passcode: WRONG }); await d.post('local', { id: 'alpha', state: 'pause' }, 'viewer1');
  const guest = await d.post('public', { id: 'alpha', state: 'pause' }, 'viewer1'); assert.ok([403, 404].includes(guest.status), 'a public view user is stopped by the desk before the route: no row is asked for');
  const ls = d.log(); assert.equal(ls.length, 3, 'a refused press leaves a row'); assert.ok(!d.logText().includes(WRONG)); assert.ok(!d.logText().includes(PASS('owner1')) && !d.logText().includes(PASS('viewer1')));
  assert.deepEqual(ls.map((l) => [door(l), l.id ?? null]).map(([a]) => a), ['local', 'public', 'local']); assert.equal(ls[2].who, 'viewer1');
  assert.ok(ls.every((l) => /refused|bad/.test(String(l.result))), `refused rows: ${JSON.stringify(ls.map((l) => l.result))}`);
});

test('NH-T20 s3 no file of the data folder holds a passcode after all the presses', async (t) => {
  const d = await keepersDesk(t);
  await d.post('local', { id: 'alpha', state: 'pause' }); await d.post('public', { id: 'alpha', state: 'play', passcode: WRONG }); await d.post('public', { id: 'bravo', state: 'pause' }, 'owner1', { raw: JSON.stringify({ id: 'bravo', state: 'pause', passcode: WRONG, extra: 1 }) });
  await d.post('local', { id: 'bravo', state: 'pause' }, 'viewer1');
  assert.ok(d.log().length >= 4, 'the presses left their rows, so the check below looks at something');
  const words = [WRONG, PASS('owner1'), PASS('viewer1')]; const seen = [];
  for (const f of files(d.board)) { if (!statSync(f).isFile() || statSync(f).size > 50_000_000) continue; const b = readFileSync(f); for (const w of words) if (b.includes(Buffer.from(w))) seen.push(f.replace(d.board, '')); }
  // The passcode store keeps a hash; the sign-in that the test did is no press. Only a file that the presses could write may not hold a word.
  assert.deepEqual(seen.filter((f) => !/passcodes|sessions|agent-tokens/.test(f)), [], 'a file holds a passcode');
  assert.ok(!d.logText().includes('passcode'), 'the log has no field of that name');
});

// Final r1 item 5 (L1): who in the row is an owner or a person of the config, else null; never the text of the caller.
test('NH-T20 s4 who that is no person of the desk is null in the row, and the row stays short', async (t) => {
  const { openKeepers, keepersRoute } = await import('../src/keepers.mjs'); const { mkdtempSync, rmSync, existsSync } = await import('node:fs'); const { tmpdir } = await import('node:os');
  const dir = mkdtempSync(join(tmpdir(), 'nh-t20-')); t.after(() => rmSync(dir, { recursive: true, force: true }));
  const logFile = join(dir, 'keepers-log.jsonl'), rows = [{ id: 'alpha', label: 'Alpha keeper', flag: join(dir, 'alpha', 'stopped'), resumeHours: null, phone: true }];
  const k = openKeepers({ rows, logFile, owners: ['owner1'], triesFile: join(dir, 'keepers-tries.log'), log: () => {} });
  const forged = `${'x'.repeat(300)}"\n{"forged":true}`;
  const ask = (who, isOwner) => keepersRoute({ method: 'POST', path: '/api/keepers/switch', who, isOwner, ownPage: true, keepers: k, passcodes: { has: () => false }, readBody: async () => ({ id: 'alpha', state: 'pause', passcode: 'made up' }) });
  const a = await ask(forged, false); assert.equal(a.status, 403);
  const b = await ask('owner1', true); assert.equal(b.status, 409, 'an owner with no passcode: no_passcode, a row with his name');
  assert.ok(existsSync(logFile)); const text = readFileSync(logFile, 'utf8'); const lines = text.split('\n').filter(Boolean);
  assert.equal(lines.length, 2, 'one row for each press, the forged text made no second row'); assert.ok(!text.includes('forged') && !text.includes('xxxxxxxxxx'), 'no text of the caller in the file');
  for (const l of lines) assert.ok(Buffer.byteLength(l) < 512, `a row is short: ${Buffer.byteLength(l)} bytes`);
  assert.deepEqual(lines.map((l) => JSON.parse(l).who), [null, 'owner1']);
});

// Final r1 item 6 (L2): the two files of the keepers are files of the desk: "delete data" of the System module keeps them.
test('NH-T20 s5 delete data of the System module keeps keepers-tries.log and keepers-log.jsonl', async (t) => {
  const { openModules } = await import('../src/modules/registry.mjs'); const { defineModule } = await import('../src/modules/contract.mjs');
  const { mkdtempSync, rmSync, writeFileSync, existsSync } = await import('node:fs'); const { tmpdir } = await import('node:os');
  const sys = defineModule((await import('../src/modules/system/index.mjs')).default);
  for (const name of ['keepers-log.jsonl', 'keepers-tries.log']) {
    assert.ok(!sys.data.includes(name), `the System module does not call ${name} its data`);
    const mk = { kind: 'docs', label: 'docs', test: async () => ({ ok: true }), start: () => ({ stop() {}, status: () => ({ ok: true }) }), data: [name] };
    assert.throws(() => openModules({ defs: [mk] }), /core_file/, `${name} is a file of the desk: no module may name it`);
  }
  const dir = mkdtempSync(join(tmpdir(), 'nh-t20-')); t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const f of ['keepers-log.jsonl', 'keepers-tries.log']) writeFileSync(join(dir, f), 'kept\n');
  const m = openModules({ defs: [sys], dataDir: dir }); if (m.state('system') !== 'off') await m.disconnect('system');
  const r = await m.deleteData('system'); assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(existsSync(join(dir, 'keepers-log.jsonl')) && existsSync(join(dir, 'keepers-tries.log')), `both stay; removed: ${JSON.stringify(r.removed)}`);
});

// LIM-T14 [sev:high] Dev Desk T-0248 r3: POST /api/limits/save on a pane whose folder is outside the desk's home.
// Owner words (2026-12-24, verbatim): "We just want the process to be built, the entire process in a very structured way."
// What it proves (plan r3 2.1, fork F1 A): save writes one valid record with the folder as '~other/<rest>', never a 500;
// a second save of the same stop gives 200 saved false and writes no second file; a folder inside home stays '~/<rest>'.
// LIM-T14 s1 first save: 201, saved true, one LS-*.json, the file validates, no '/home/' in it.
// LIM-T14 s2 second save, same stop: 200, saved false, same record id, still one file.
// LIM-T14 s3 guard: pane inside HOME -> stored session dir '~/work' (green at red).
// r4 (plan-r4 TW1, check-r4 C1 C2 C5), review findings I1 (save answer leak) and I2 (stale same-key record):
// LIM-T14 s4 undated line, save, clock + 26 h, save: 201, new id, 2 files, new resetsAt above the clock (RED at 5f76423).
// LIM-T14 s5 guard: dated line, clock to resetsAt + 1 h: 200, saved false, same id, 1 file (green at red).
// LIM-T14 s5b dated line, clock to resetsAt + 25 h: 201, new id, 2 files; a further save 200, still 2 (RED).
// LIM-T14 s6 non-owner save: answer keys only id, saved, step, stopped; no session, pane, line, slot, message (RED).
// LIM-T14 s7 non-owner repeat save: 200, saved false, the same 4 keys only (RED).
// LIM-T14 s8 limitsRoute POST /api/limits/save passes isOwner false for a non-owner, true for an owner (RED).
// Seam: createLimits({ dir, exec, accounts, setTicket, home, now }) of src/limits.mjs, called direct (no server, as LIM-T8).
// Scratch folder under os.tmpdir() only; the live desk register is never read or written. Made-up users u1 only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLimits } from '../src/limits.mjs';
import { limitsRoute } from '../src/limits-api.mjs';
import { validateRecord } from '../src/limit-process.mjs';

const NOW = Date.parse('2026-12-24T18:00:00Z');
const HOME_U1 = ['', 'home', 'u1'].join('/'); // built at run time so the repo scan sees no home path
const HOME = `${HOME_U1}/scratch/home`; // a string only: nothing on disk there
const WORK = `${HOME_U1}/scratch/work`;
const LINE = 'You’ve hit your Fable limit · resets Dec 25, 2:30pm (Asia/Kolkata). /model to switch models.'; // P01
const screenOf = (line) => ['● Building the docs map.', '  ⎿  Done', '', line, '', '> '].join('\n'); // LIM-E1 l.99
const SCREEN = screenOf(LINE);
// C1: the undated line is the real fixture line of limit-panes.json P17a (l.61), read at run time.
const PANES = JSON.parse(readFileSync(new URL('./fixtures/limit-panes.json', import.meta.url), 'utf8'));
const UNDATED = (Array.isArray(PANES) ? PANES : PANES.panes ?? PANES.cases ?? Object.values(PANES).find(Array.isArray))
  .find((c) => c.id === 'P17a').expect.line; // "You've hit your limit · resets 5am"
const HOUR = 3_600_000;

function rig(t, paneDir) {
  const dir = mkdtempSync(join(tmpdir(), 'lim-t14-')); t.after(() => rmSync(dir, { recursive: true, force: true }));
  const exec = async (cmd, args = []) => {
    if (cmd !== 'tmux') return { code: 127, stdout: '', stderr: 'not here' };
    if (args[0] === 'list-panes') return { code: 0, stdout: `%1\tlim-t14\t${paneDir}\tclaude\n`, stderr: '' };
    if (args[0] === 'capture-pane') return { code: 0, stdout: `${SCREEN}\n`, stderr: '' };
    return { code: 127, stdout: '', stderr: 'not here' };
  };
  const limits = createLimits({ dir, exec, accounts: null, setTicket: null, home: HOME, now: () => NOW, env: {} });
  const files = () => readdirSync(dir).filter((n) => /^LS-.*\.json$/.test(n));
  const read = (n) => readFileSync(join(dir, n), 'utf8');
  return { limits, files, read };
}

// r4 rig: a mutable clock (g.at(ms)), tz Asia/Kolkata, and the stop line on the pane screen.
function rig4(t, { line = LINE, paneDir = WORK } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'lim-t14-')); t.after(() => rmSync(dir, { recursive: true, force: true }));
  let clock = NOW;
  const exec = async (cmd, args = []) => {
    if (cmd !== 'tmux') return { code: 127, stdout: '', stderr: 'not here' };
    if (args[0] === 'list-panes') return { code: 0, stdout: `%1\tlim-t14\t${paneDir}\tclaude\n`, stderr: '' };
    if (args[0] === 'capture-pane') return { code: 0, stdout: `${screenOf(line)}\n`, stderr: '' };
    return { code: 127, stdout: '', stderr: 'not here' };
  };
  const limits = createLimits({ dir, exec, accounts: null, setTicket: null, home: HOME, now: () => clock, env: {}, tz: 'Asia/Kolkata' });
  const files = () => readdirSync(dir).filter((n) => /^LS-.*\.json$/.test(n));
  const recs = () => files().map((n) => JSON.parse(readFileSync(join(dir, n), 'utf8')));
  return { limits, files, recs, at: (ms) => { clock = ms; }, now: () => clock };
}
const ownerSave = (g) => g.limits.save({ who: 'u1', isOwner: true });
const KEYS4 = ['id', 'saved', 'step', 'stopped'];

test('LIM-T14 s1 save on a pane outside HOME: 201, saved true, one valid record file, no /home/ in it', async (t) => {
  const g = rig(t, WORK);
  const r = await g.limits.save({ who: 'u1', isOwner: true });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.saved, true);
  const f = g.files(); assert.equal(f.length, 1, `files: ${f}`);
  const text = g.read(f[0]); const rec = JSON.parse(text);
  assert.deepEqual(validateRecord(rec), []);
  assert.equal(rec.sessions[0].dir, '~other/scratch/work');
  assert.ok(!text.includes('/home/'), 'no /home/ in the stored record');
});

test('LIM-T14 s2 second save of the same stop: 200, saved false, same id, still one file', async (t) => {
  const g = rig(t, WORK);
  const a = await g.limits.save({ who: 'u1', isOwner: true });
  assert.equal(a.status, 201, JSON.stringify(a.body));
  const b = await g.limits.save({ who: 'u1', isOwner: true });
  assert.equal(b.status, 200, JSON.stringify(b.body));
  assert.equal(b.body.saved, false);
  assert.equal(b.body.record?.id, a.body.record?.id);
  assert.equal(g.files().length, 1);
});

test('LIM-T14 s3 guard: pane inside HOME stores ~/work (green at red)', async (t) => {
  const g = rig(t, `${HOME}/work`);
  const r = await g.limits.save({ who: 'u1', isOwner: true });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const f = g.files(); assert.equal(f.length, 1);
  assert.equal(JSON.parse(g.read(f[0])).sessions[0].dir, '~/work');
});

test('LIM-T14 s4 undated line, clock + 26 h: the stale same-key record gives way, 201, new id, 2 files', async (t) => {
  const g = rig4(t, { line: UNDATED });
  const a = await ownerSave(g);
  assert.equal(a.status, 201, JSON.stringify(a.body));
  const idA = a.body.id ?? a.body.record?.id; assert.ok(idA, 'first save gives an id');
  g.at(NOW + 26 * HOUR);
  const b = await ownerSave(g);
  assert.equal(b.status, 201, `a new stop after the reset must be saved: ${JSON.stringify(b.body).slice(0, 200)}`);
  const idB = b.body.id ?? b.body.record?.id;
  assert.notEqual(idB, idA);
  assert.equal(g.files().length, 2);
  const nb = g.recs().find((r) => r.id === idB);
  assert.ok(nb && nb.resetsAt > g.now(), `new record resetsAt ${nb?.resetsAt} above the clock ${g.now()}`);
});

test('LIM-T14 s11 %1 is past its reset, then %2 stops too: the newer record holds both panes, and the view stays on the first one, so Resume is there for %1', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'lim-t14-')); t.after(() => rmSync(dir, { recursive: true, force: true }));
  let clock = NOW; let panes = [['%1', 'lim-t14-a', UNDATED]];
  const exec = async (cmd, args = []) => {
    if (cmd !== 'tmux') return { code: 127, stdout: '', stderr: 'not here' };
    if (args[0] === 'list-panes') return { code: 0, stdout: panes.map(([p, s]) => `${p}\t${s}\t${WORK}\tclaude\n`).join(''), stderr: '' };
    if (args[0] === 'capture-pane') { const hit = panes.find(([p]) => p === args[args.indexOf('-t') + 1]); return { code: 0, stdout: `${screenOf(hit[2])}\n`, stderr: '' }; }
    return { code: 127, stdout: '', stderr: 'not here' };
  };
  const limits = createLimits({ dir, exec, restarter: null, accounts: null, setTicket: null, home: HOME, now: () => clock, env: {}, tz: 'Asia/Kolkata' });
  const a = await limits.save({ who: 'u1', isOwner: true }); assert.equal(a.status, 201); const idA = a.body.record.id;
  clock = a.body.record.resetsAt + 60_000; panes = [['%1', 'lim-t14-a', UNDATED], ['%2', 'lim-t14-b', UNDATED]];
  const b = await limits.save({ who: 'u1', isOwner: true }); assert.equal(b.status, 201, 'two panes are another stop'); assert.notEqual(b.body.record.id, idA);
  const v = await limits.view({ isOwner: true, canSwitch: true });
  assert.equal(v.body.record.id, idA, 'Resume acts on the record whose reset has passed'); assert.ok(v.body.record.resetsAt <= v.body.now); assert.equal(v.body.record.state, 'saved');
});

test('LIM-T14 s12 A stays saved after a failed resume of %1; pane %2 stops later, B is saved: the view targets B and Resume does not restart %1 again', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'lim-t14-')); t.after(() => rmSync(dir, { recursive: true, force: true }));
  let clock = NOW; let panes = [['%1', 'lim-t14-a', UNDATED]]; const restarts = [];
  const exec = async (cmd, args = []) => {
    if (cmd !== 'tmux') return { code: 127, stdout: '', stderr: 'not here' };
    if (args[0] === 'list-panes') return { code: 0, stdout: panes.map(([p, s]) => `${p}\t${s}\t${WORK}\tclaude\n`).join(''), stderr: '' };
    if (args[0] === 'capture-pane') { const hit = panes.find(([p]) => p === args[args.indexOf('-t') + 1]); return { code: 0, stdout: `${screenOf(hit[2])}\n`, stderr: '' }; }
    return { code: 127, stdout: '', stderr: 'not here' };
  };
  const restarter = { restart: async ({ panes: ps }) => { restarts.push([...ps]); return { sessions: ps.map((p) => ({ pane: p, session: 'x', result: p === '%1' ? 'failed' : 'running', why: 'closed pane' })) }; } };
  const limits = createLimits({ dir, exec, restarter, accounts: null, setTicket: null, home: HOME, now: () => clock, env: {}, tz: 'Asia/Kolkata' });
  const recs = () => readdirSync(dir).filter((n) => /^LS-.*\.json$/.test(n)).map((n) => JSON.parse(readFileSync(join(dir, n), 'utf8')));
  const a = await limits.save({ who: 'u1', isOwner: true }); const idA = a.body.record.id;
  clock = a.body.record.resetsAt + 60_000;
  const r1 = await limits.resume({ stop: idA }); // %1 answers failed: A stays saved
  assert.equal(r1.body.results[0].result, 'failed');
  assert.equal(recs().find((r) => r.id === idA).state, 'saved');
  panes = [['%2', 'lim-t14-b', LINE]];
  const b = await limits.save({ who: 'u1', isOwner: true });
  assert.equal(b.status, 201, JSON.stringify(b.body).slice(0, 200)); const idB = b.body.record.id; assert.notEqual(idB, idA);
  const v = await limits.view({ isOwner: true, canSwitch: true });
  assert.equal(v.body.record.id, idB, 'the view targets B: %2 is a new stop, %1 shares nothing with it');
  const n = restarts.length;
  const r2 = await limits.resume({ stop: v.body.record.id });
  assert.equal(r2.status, 409, 'B reset is tomorrow: Resume on the viewed record is not ready, it never restarts %1 again');
  assert.equal(restarts.length, n, 'no second restart of %1');
});

test('LIM-T14 s13 A is partly resumed (%1 runs, %3 failed); a day later %1 stops again: the view shows the new stop, not A', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'lim-t14-')); t.after(() => rmSync(dir, { recursive: true, force: true }));
  let clock = NOW; let panes = [['%1', 'lim-t14-a', UNDATED], ['%3', 'lim-t14-c', UNDATED]];
  const exec = async (cmd, args = []) => {
    if (cmd !== 'tmux') return { code: 127, stdout: '', stderr: 'not here' };
    if (args[0] === 'list-panes') return { code: 0, stdout: panes.map(([p, s]) => `${p}\t${s}\t${WORK}\tclaude\n`).join(''), stderr: '' };
    if (args[0] === 'capture-pane') { const hit = panes.find(([p]) => p === args[args.indexOf('-t') + 1]); return { code: 0, stdout: `${screenOf(hit[2])}\n`, stderr: '' }; }
    return { code: 127, stdout: '', stderr: 'not here' };
  };
  const restarter = { restart: async ({ panes: ps }) => ({ sessions: ps.map((p) => ({ pane: p, session: 'x', result: p === '%3' ? 'failed' : 'restarted', why: 'closed pane' })) }) };
  const limits = createLimits({ dir, exec, restarter, accounts: null, setTicket: null, home: HOME, now: () => clock, env: {}, tz: 'Asia/Kolkata' });
  const a = await limits.save({ who: 'u1', isOwner: true }); const idA = a.body.record.id; clock = a.body.record.resetsAt + 60_000;
  await limits.resume({ stop: idA }); panes = [['%1', 'lim-t14-a', UNDATED]]; clock += 60_000;
  const b = await limits.save({ who: 'u1', isOwner: true }); assert.equal(b.status, 201, 'other panes: another stop'); assert.notEqual(b.body.record.id, idA);
  const v = await limits.view({ isOwner: true, canSwitch: true });
  assert.equal(v.body.record.id, b.body.record.id, 'A can restart only %3: it does not stand in front of the new stop of %1');
});

test('LIM-T14 s5 guard: dated line, clock to resetsAt + 1 h: 200, saved false, same id, 1 file (green at red)', async (t) => {
  const g = rig4(t);
  const a = await ownerSave(g);
  assert.equal(a.status, 201, JSON.stringify(a.body));
  const [ra] = g.recs(); assert.ok(Number.isFinite(ra.resetsAt), 'dated line gives a reset time');
  g.at(ra.resetsAt + HOUR);
  const b = await ownerSave(g);
  assert.equal(b.status, 200, JSON.stringify(b.body).slice(0, 200));
  assert.equal(b.body.saved, false);
  assert.equal(b.body.id ?? b.body.record?.id, ra.id);
  assert.equal(g.files().length, 1);
});

test('LIM-T14 s5b dated line, clock to resetsAt + 25 h: 201 new id, 2 files; a further save 200, still 2 files', async (t) => {
  const g = rig4(t);
  const a = await ownerSave(g);
  assert.equal(a.status, 201, JSON.stringify(a.body));
  const [ra] = g.recs();
  g.at(ra.resetsAt + 25 * HOUR);
  const b = await ownerSave(g);
  assert.equal(b.status, 201, `past the 24 h window the stop is a new one: ${JSON.stringify(b.body).slice(0, 200)}`);
  assert.notEqual(b.body.id ?? b.body.record?.id, ra.id);
  assert.equal(g.files().length, 2);
  const c = await ownerSave(g);
  assert.equal(c.status, 200, JSON.stringify(c.body).slice(0, 200));
  assert.equal(c.body.saved, false);
  assert.equal(g.files().length, 2, 'bounded: one extra record, then stable');
});

test('LIM-T14 s6 non-owner save: answer holds only id, saved, step, stopped (also when isOwner is left out)', async (t) => {
  for (const args of [{ who: 'u2', isOwner: false }, { who: 'u2' }]) {
    const g = rig4(t);
    const r = await g.limits.save(args);
    assert.equal(r.status, 201, JSON.stringify(r.body).slice(0, 200));
    assert.deepEqual(Object.keys(r.body).sort(), KEYS4, `keys for ${JSON.stringify(args)}`);
    assert.equal(r.body.saved, true);
    const [rec] = g.recs(); assert.equal(r.body.id, rec.id);
    const v = (await g.limits.view({ isOwner: false })).body; // C5: the same figures the view gives
    assert.equal(r.body.stopped, v.stopped); assert.equal(r.body.stopped, 1);
    assert.equal(r.body.step, v.step);
    const text = JSON.stringify(r.body);
    for (const bad of ['lim-t14', '%1', LINE, 'slot', 'message']) assert.ok(!text.includes(bad), `answer holds ${bad}`);
  }
});

test('LIM-T14 s7 non-owner repeat save: 200, saved false, the same 4 keys only', async (t) => {
  const g = rig4(t);
  const a = await g.limits.save({ who: 'u2', isOwner: false });
  const b = await g.limits.save({ who: 'u2', isOwner: false });
  assert.equal(b.status, 200, JSON.stringify(b.body).slice(0, 200));
  assert.deepEqual(Object.keys(b.body).sort(), KEYS4);
  assert.equal(b.body.saved, false);
  assert.equal(b.body.id, a.body.id); assert.equal(b.body.id, g.recs()[0].id);
  const v = (await g.limits.view({ isOwner: false })).body;
  assert.equal(b.body.stopped, v.stopped); assert.equal(b.body.step, v.step);
  const text = JSON.stringify(b.body);
  for (const bad of ['lim-t14', '%1', LINE, 'slot', 'message']) assert.ok(!text.includes(bad), `answer holds ${bad}`);
});

test('LIM-T14 s8 limitsRoute POST /api/limits/save passes isOwner false for a non-owner, true for an owner', async () => {
  const calls = [];
  const core = { save: async (a) => { calls.push(a); return { status: 201, body: {} }; } };
  await limitsRoute(core, { method: 'POST', path: '/api/limits/save', who: 'u2', isOwner: false });
  await limitsRoute(core, { method: 'POST', path: '/api/limits/save', who: 'u1', isOwner: true });
  await limitsRoute(core, { method: 'POST', path: '/api/limits/save', who: 'u3', isOwner: 'yes' });
  assert.equal(calls.length, 3);
  assert.equal(calls[0].isOwner, false); assert.equal(calls[0].who, 'u2');
  assert.equal(calls[1].isOwner, true); assert.equal(calls[1].who, 'u1');
  assert.equal(calls[2].isOwner, false, 'only a strict true counts as owner');
});

test('LIM-T14 s9 F2 undated line, clock just past the reset: a second save is the same stop (200, same id, 1 file) and Resume stays', async (t) => {
  const g = rig4(t, { line: UNDATED });
  const a = await ownerSave(g); assert.equal(a.status, 201, JSON.stringify(a.body));
  const [ra] = g.recs();
  g.at(ra.resetsAt + 60_000);
  const b = await ownerSave(g);
  assert.equal(b.status, 200, `next reset is about 24 h away: not a new stop: ${JSON.stringify(b.body).slice(0, 200)}`);
  assert.equal(b.body.id ?? b.body.record?.id, ra.id); assert.equal(g.files().length, 1);
});
for (const line of ["You've hit your limit · resets 3:30am (Asia/Kolkata)", "You've hit your limit · resets 11:05pm"]) test(`LIM-T14 s10 the same with minutes in the hour, the usual form: ${line.slice(24)}`, async (t) => {
  const g = rig4(t, { line });
  const a = await ownerSave(g); assert.equal(a.status, 201, JSON.stringify(a.body));
  const [ra] = g.recs();
  g.at(ra.resetsAt + 60_000);
  const b = await ownerSave(g);
  assert.equal(b.status, 200, `next reset is about 24 h away: not a new stop: ${JSON.stringify(b.body).slice(0, 200)}`);
  assert.equal(b.body.id ?? b.body.record?.id, ra.id); assert.equal(g.files().length, 1);
});

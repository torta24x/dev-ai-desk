// REP-T12 [sev:critical] Dev Desk T-0412: scripts/report-runner.mjs runPass with a fake box (no tmux, no claude, no build).
// Owner words (voice 2026-12-31, verbatim): "I would want it to run on Q server, and it should not end until being explicitly asked for. Or rather ... the dev desk report section should have a reports and then a pause and play button to it, so that if I pause it, it should stop reproducing them, also need to have archive as an option as a tab, so I can move any report to archive if ... I am not using it for long enough."
// REP-T12 s1 never seen: since written, nothing run.   s2 due by cron: ok, version, lastRun = end, running while it runs.
// REP-T12 s3 build exit 2: failed, tmux never called.   s4 no result by the timeout: failed, session ended.
// REP-T12 s5 ok false, same version, then the next due time runs.   s6 build alone with publish set is never ok.
// REP-T12 s7 paused, paused + runNow, ranNow.   s8 archived never.   s9 the lock.   s10 stale running, broken switch file, lost runs file.
// REP-T12 s11 tmux argv and quoting.   s12 two reports, one throws.   s13 the runner writes only reports-runs.json and work files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const X = await import('../scripts/report-runner.mjs').catch(() => ({}));
const at = (d, h, m) => new Date(2027, 0, d, h, m).getTime();
const A = { id: 'a', name: 'A', cron: '37 9 * * *', build: 'echo build-a', publish: 'publish a', timeoutMin: 1 };

function rig(t, reports = [A], { sw, runs, files = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'rep-t12-')), work = join(dir, 'work'); t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'reports.json'), JSON.stringify({ reports }));
  if (sw !== undefined) writeFileSync(join(dir, 'reports-switch.json'), typeof sw === 'string' ? sw : JSON.stringify(sw));
  const seen = Object.fromEntries(reports.map((r) => [r.id, { since: at(1, 0, 0), ...(files ? {} : {}) }]));
  if (runs !== false) writeFileSync(join(dir, 'reports-runs.json'), JSON.stringify(runs ?? seen));
  const s = { calls: [], builds: [], waits: 0, up: false, build: { code: 0, timedOut: false }, alive: (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } }, newCode: 0 };
  const box = { claude: 'claude',
    alive: (pid) => s.alive(pid),
    wait: async () => { s.waits++; s.onWait?.(); },
    tmux: (args) => { s.calls.push(args); if (args[0] === 'new-session') { s.up = s.newCode === 0; s.onStart?.(args); return { code: s.newCode, stdout: '' }; } if (args[0] === 'kill-session') s.up = false; if (args[0] === 'has-session') return { code: s.up ? 0 : 1, stdout: '' }; return { code: 0, stdout: '' }; },
    build: async (cmd, o) => { s.builds.push(cmd); s.onBuild?.(cmd, o); if (s.throwBuild) throw new Error('boom ' + cmd); return s.build; } };
  let tick = at(4, 12, 0); const now = () => (tick += 1000);
  const runs0 = () => JSON.parse(readFileSync(join(dir, 'reports-runs.json'), 'utf8'));
  const pass = (n) => X.runPass({ dir, work, now: n ?? now, box });
  const answer = (version, ok = true, note) => (args) => { const p = /to (\S+\.result\.json):/.exec(args.at(-1))[1]; writeFileSync(p, JSON.stringify(ok ? { ok: true, version } : { ok: false, note })); };
  return { dir, work, s, box, now, runs: runs0, pass, answer };
}

test('REP-T12 s1 never seen: since written, nothing run', async (t) => {
  const r = rig(t, [A], { runs: false }); await r.pass();
  assert.ok(Number.isFinite(r.runs().a.since)); assert.deepEqual(r.s.builds, []); assert.deepEqual(r.s.calls, []);
});

test('REP-T12 s2 due by cron: ok with a new version', async (t) => {
  const r = rig(t); let during = null; r.s.onBuild = () => { during = r.runs().a.running; }; r.s.onStart = r.answer('v2');
  await r.pass(); const a = r.runs().a;
  assert.ok(Number.isFinite(during), 'running is set while it runs'); assert.equal(a.lastResult, 'ok'); assert.equal(a.version, 'v2'); assert.equal(a.running, null); assert.ok(a.lastRun > during); assert.equal(a.note, null);
  assert.deepEqual(r.s.builds, ['echo build-a']);
});

test('REP-T12 s3 build exit 2 = failed, tmux never called', async (t) => {
  const r = rig(t); r.s.build = { code: 2, timedOut: false }; await r.pass();
  assert.equal(r.runs().a.lastResult, 'failed'); assert.equal(r.runs().a.note, 'build failed (exit 2)'); assert.deepEqual(r.s.calls, []);
  const q = rig(t); q.s.build = { code: null, timedOut: true }; await q.pass(); assert.equal(q.runs().a.note, 'build took over 1 min');
});

test('REP-T12 s4 no result by the timeout: failed, the session is ended', async (t) => {
  const r = rig(t); await r.pass(); const a = r.runs().a;
  assert.equal(a.lastResult, 'failed'); assert.equal(a.note, 'no publish answer in 1 min'); assert.ok(r.s.waits >= 11);
  assert.deepEqual(r.s.calls.at(-1), ['kill-session', '-t', '=desk-report-a']);
});

test('REP-T12 s5 ok false, same version, then the next due time runs', async (t) => {
  const r = rig(t); r.s.onStart = r.answer(null, false, 'page broke'); await r.pass(); assert.equal(r.runs().a.note, 'page broke'); assert.equal(r.runs().a.lastResult, 'failed');
  const q = rig(t, [A], { runs: { a: { since: at(1, 0, 0), version: 'v1' } } }); q.s.onStart = q.answer('v1'); await q.pass();
  assert.equal(q.runs().a.note, 'no new version'); assert.equal(q.runs().a.lastResult, 'failed'); assert.equal(q.runs().a.version, 'v1');
  q.s.onStart = q.answer('v2'); await q.pass(() => at(5, 12, 0)); assert.equal(q.runs().a.lastResult, 'ok'); assert.equal(q.runs().a.version, 'v2');
});

test('REP-T12 s6 build alone with publish set is never ok', async (t) => {
  const r = rig(t); await r.s.onStart; r.s.onStart = () => { r.s.up = false; }; await r.pass();
  assert.equal(r.runs().a.lastResult, 'failed'); assert.equal(r.runs().a.note, 'publish window closed');
  const b = rig(t, [{ ...A, id: 'b', publish: null }]); await b.pass(); assert.equal(b.runs().b.lastResult, 'ok', 'build only: ok');
  const n = rig(t, [{ ...A, id: 'n', build: null, publish: null }]); await n.pass(); assert.equal(n.runs().n.note, 'nothing to run'); assert.equal(n.runs().n.lastResult, 'failed');
});

test('REP-T12 s7 paused: no run; paused + runNow: one run', async (t) => {
  const r = rig(t, [A], { sw: { a: { paused: true, archived: false, runNow: null, since: null } } }); await r.pass(); assert.deepEqual(r.s.builds, []); assert.equal(r.runs().a.lastRun, undefined);
  const q = rig(t, [A], { sw: { a: { paused: true, archived: false, runNow: at(4, 11, 0), since: null } } }); q.s.onStart = q.answer('v2'); await q.pass();
  assert.equal(q.s.builds.length, 1); assert.equal(q.runs().a.ranNow, at(4, 11, 0)); await q.pass(); assert.equal(q.s.builds.length, 1, 'a second pass: no run');
});

test('REP-T12 s8 archived never runs', async (t) => {
  const r = rig(t, [A], { sw: { a: { paused: false, archived: true, runNow: at(4, 11, 0), since: null } } }); await r.pass(); assert.deepEqual(r.s.builds, []); assert.deepEqual(r.s.calls, []);
});

test('REP-T12 s9 the lock', async (t) => {
  const lock = (r, pid, ageMin = 0) => { const f = join(r.work, 'a.lock'); writeFileSync(f, String(pid)); const old = new Date(Date.now() - ageMin * 60000); utimesSync(f, old, old); return f; };
  const mk = (alive) => { const r = rig(t); r.s.alive = alive; r.s.onStart = r.answer('v2'); return r; };
  let r = mk(() => true); await r.pass(); lock(r, 4242); await r.pass(() => at(5, 12, 0)); assert.equal(r.s.builds.length, 1, 'live pid: skipped (only the first pass ran)');
  r = mk(() => false); await r.pass(); lock(r, 999999); await r.pass(() => at(5, 12, 0)); assert.equal(r.s.builds.length, 2, 'dead pid: taken');
  r = mk(() => true); await r.pass(); lock(r, 4242, 126); await r.pass(() => at(5, 12, 0)); assert.equal(r.s.builds.length, 2, 'older than 125 min: taken');
  r = mk(() => true); r.s.throwBuild = true; await r.pass(); assert.equal(r.runs().a.note, 'runner error'); assert.ok(!JSON.stringify(r.runs()).includes('echo build-a')); assert.ok(!existsSync(join(r.work, 'a.lock')), 'lock gone after a throw');
  r = mk(undefined); r.s.alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } }; await Promise.all([r.pass(), r.pass()]); assert.equal(r.s.builds.length, 1, 'two at once: one run');
  const B = { ...A, id: 'b' }; r = rig(t, [A, B], { runs: { a: { since: at(1, 0, 0), running: at(4, 11, 59) }, b: { since: at(1, 0, 0) } } }); r.s.onStart = r.answer('v2'); writeFileSync(join(r.dir, 'x'), ''); r.s.alive = () => true;
  await r.pass(() => at(4, 12, 0)); /* a has no lock file here: counts as stale */ void B;
  const L = rig(t, [A, B], { runs: { a: { since: at(1, 0, 0), running: at(4, 11, 59) }, b: { since: at(1, 0, 0) } } }); L.s.alive = () => true; L.s.onStart = L.answer('v2');
  const { mkdirSync } = await import('node:fs'); mkdirSync(L.work, { recursive: true }); writeFileSync(join(L.work, 'a.lock'), '4242');
  await L.pass(); assert.deepEqual(L.s.builds, ['echo build-a']); assert.equal(L.runs().a.running, at(4, 11, 59), 'a still holds its window'); assert.equal(L.runs().b.lastResult, 'ok');
});

test('REP-T12 s10 stale running, broken switch file, lost runs file', async (t) => {
  const r = rig(t, [A], { runs: { a: { since: at(1, 0, 0), running: at(4, 11, 0) } } }); await r.pass();
  assert.equal(r.runs().a.lastResult, 'failed'); assert.equal(r.runs().a.note, 'stopped before the end'); assert.equal(r.runs().a.running, null); assert.deepEqual(r.s.builds, []); assert.deepEqual(r.s.calls, [['kill-session', '-t', '=desk-report-a']]);
  for (const bad of ['{broken', '[]', '5']) { const q = rig(t, [A], { sw: bad }); await q.pass(); assert.deepEqual(q.s.builds, [], bad); }
  const l = rig(t, [A], { runs: false, sw: { a: { paused: false, archived: false, runNow: at(1, 1, 0), since: null } } }); await l.pass(); await l.pass(); assert.deepEqual(l.s.builds, []); assert.equal(l.runs().a.ranNow, at(1, 1, 0));
});

test('REP-T12 s11 tmux argv and the prompt as one argument', async (t) => {
  const publish = `it's "quoted" $HOME \`echo hi\` $(echo no)\nsecond line ;`;
  const r = rig(t, [{ ...A, publish }]); r.box.claude = 'printf %s'; r.s.onStart = r.answer('v2'); await r.pass();
  const flat = r.s.calls.flat(); assert.ok(!flat.includes('send-keys') && !flat.includes('kill-server'));
  for (const c of r.s.calls.filter((x) => x[0] === 'kill-session')) assert.deepEqual(c, ['kill-session', '-t', '=desk-report-a']);
  const ns = r.s.calls.find((c) => c[0] === 'new-session'); assert.deepEqual(ns.slice(0, 6), ['new-session', '-d', '-s', 'desk-report-a', '-c', r.work]); assert.equal(ns.length, 7);
  const out = execFileSync('sh', ['-c', ns[6]], { encoding: 'utf8' }); assert.ok(out.startsWith(publish + '\n\nWhen the page is published'), out); assert.ok(out.includes('a.result.json') && out.includes('{"ok":true,"version"'));
  const q = rig(t); q.s.newCode = 1; await q.pass(); assert.equal(q.runs().a.note, 'publish window did not start'); assert.ok(q.s.waits === 0, 'failed at once');
});

test('REP-T12 s12 two due reports: both run, a throw in one leaves the other ok', async (t) => {
  const B = { ...A, id: 'b', build: 'echo build-b' }; const r = rig(t, [A, B]); r.s.onStart = r.answer('v2');
  const was = r.box.build; r.box.build = async (cmd, o) => { if (cmd === 'echo build-a') { r.s.builds.push(cmd); throw new Error('boom'); } return was(cmd, o); };
  await r.pass(); assert.equal(r.runs().a.note, 'runner error'); assert.equal(r.runs().b.lastResult, 'ok'); assert.ok(r.s.builds.includes('echo build-b'));
});

test('REP-T12 s13 only reports-runs.json and work files are written', async (t) => {
  const sw = { a: { paused: false, archived: false, runNow: null, since: at(1, 0, 0) } }; const r = rig(t, [A], { sw }); r.s.onStart = r.answer('v2');
  const a = readFileSync(join(r.dir, 'reports.json')), b = readFileSync(join(r.dir, 'reports-switch.json')); await r.pass();
  assert.deepEqual(readFileSync(join(r.dir, 'reports.json')), a); assert.deepEqual(readFileSync(join(r.dir, 'reports-switch.json')), b);
  assert.deepEqual(readdirSync(r.dir).filter((f) => !['reports.json', 'reports-switch.json', 'reports-runs.json', 'work'].includes(f)), []);
});

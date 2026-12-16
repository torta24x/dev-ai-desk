// Seam: the CI tab's HTTP API (T-0112, plan sections 4 and 7) on both listeners, over openCi and a temp copy
// of test/fixtures/ci. DCI-T5 list and refusals, DCI-T6 run answer, ETag and gzip, DCI-T7 log tail, cleaning
// and redaction, DCI-T8 download, traversal and ?user=, DCI-T9 assets, the opt-in helper and the read-only proof.
// Written from the plan, not from src/ciapi.mjs. One mutation per id, to try once the API is green (result noted here):
//   T5: parse the pid start time after the FIRST `)` (the `(a b) c)` record turns cancelled, red).
//   T6: hash the running seconds into the list ETag (the "one second later" ETag check goes red).
//   T7: redact the window only, without the read-back to the line start (`from` inside API_KEY leaks, red).
//   T8: accept `?user=` when sec-fetch-site is same-site (the same-site row goes red).
//   T9: build `ci` for any truthy enabled (the "true" string row goes red).
// DCI-T22..T30: the W1 adversarial checker's findings on f6790f0 (attack.test.mjs A3, A4, A9, A12, A13, A16, A18, M1, M2),
// manager ruling "fix all, test-first". T21 is the whole-suite row of the plan table, so these start at T22.
//   T22/T23: open the log by its scan-time path without the realpath + dev:ino check (outside text served, red).
//   T24/T25: reset the "hide to end of line" state at each 8 MB read piece (z / S bytes shown, red).
//   T26: redact log text only, not record fields (command/note/step name values shown, red).
//   T27: pass cwd through unchanged (absolute path shown, red). T28: rule 1 without the quoted / flag forms (red).
//   T32: leave `load` out of the list ETag again (the changed-load poll answers 304, red).
//   T33..T36: security review of 099cc47 (B1..B4), manager ruling "fix all, test-first".
//   T33: send command/cwd/host/pid/session on the public run answer (red). T34: an unbounded JWT regex (over 2000 ms, red).
//   T35: no 'close' cleanup of the download read stream (fds stay open, red). T36: drop one token family from rule 5 (red).
//   T37: serve a no-newline window of a running job before it is full (half a token goes out in clear, red).
//   T38: stat/open every report's job logs whatever its age, and re-read a growing log whole each rescan (red).
//   T39: leave `days` out of the list answer (red).
//   T40..T45: round 3 review of ecde4a4 (M1, L5, L4, L2, L6, L3), manager ruling "fix test-first".
//   T40: restore URLCRED's \S{0,1024} (a 1 MB `://x:` line takes seconds, red). T41: drop the try/catch round the
//   download pipe (an EISDIR read after the headers is an unhandled rejection, red). T42: download the running tail whole
//   (the half line goes out, red). T43: leave running/queued out of the list tag (304, red). T44: keep the last 2000 run
//   folders by name (the newest gate run drops, red). T45: drop the argv rule (`-p x` shown, red).
//   T46..T48: adversarial re-attack of ecde4a4 (B7, B4, B2b). T46: let a piece that ends right after a key name drop its
//   hide range (value shown, red). T47: filter record text but not job keys / names cut at 80 / host / session (red).
//   T48: serve a full window that cuts a word of a running line (Q run of the token shown, red).
//   T49..T54: round 4 review of 5c029fb (N1..N6). T49: hold every full running window with no space (a finished long
//   line freezes the tail, red). T50: skip URL credentials when the next @ is far (password shown, red). T51: tool flags
//   only for `curl -u` with a space (bundled / --user / path forms shown, red). T52: filter job names, not record keys
//   (red). T53: hide a user-only URL whose `@` follows the host's path (npm scope mangled, red). T54: look for the tool
//   name in the same piece only (mysql -pX after an 8 MB cut shown, red).
//   T55..T56: round 5, final adversarial pass on ffdaf63. T55: drop the carry of a key cut inside the piece end, or of the
//   whitespace between key and value (value shown at some of the 372 split positions, red). T56: keep the word-start
//   anchor on token rules (`repo-ghp_…`, `deploy-ghp_…`, `x_ghp_…` shown, red).
//   T57..T58: round 5 additions from the round-4 attack (last redaction round; the feature ships off). T57: drop the
//   user-only URL rule for a token holding `/` (regression of 5c029fb), the grouped -pu/-au flags, quoted values, or the
//   cheap tool forms (red). T58: hide --user for any tool, or a host before `/@` (alice, 1000:1000, localhost hidden, red).
//   T29: check ?user= only under /api/ci/ (bare /api/ci answers 403/404, red). T30: take the FIRST job= (red).
// Mutation results (5c029fb, 2026-12-08, each id's tests run alone on a scratch copy of the source, then restored):
//   y = the id goes red. T5 y (first `)`); T6 y (running seconds hashed); T7 y (no read-back); T8 y (same-site
//   accepted); T9 y (truthy enabled); T22 y (scan follows a symlinked run folder AND skips the inside check: either one
//   alone stays green, the other guard holds); T23 y (open skips the folder re-check AND the log realpath check: either
//   alone stays green); T24 y (8 MB piece cut at the byte cap AND no lead carry: either alone stays green, the space
//   cut or the lead carry hides the token); T25 y; T26 y; T27 y; T28 y (no quoted JSON key form); T29 y; T30 y; T32 y;
//   T33 y; T34 y (unbounded JWT, no word start); T35 y; T36 y (glpat- dropped); T37 y 1/2 (unfinished line served);
//   T38 y + y (old reports scanned; growing log re-read whole); T39 y; T40 y (URLCRED regex restored); T41 y; T42 y;
//   T43 y; T44 y (cap by name); T45 y; T46 y 3/4 (a piece ending on a key no longer hides the next word: the
//   `API_KEY =` form stays hidden by its own run-on range); T47 y 2/2 (secret job keys kept); T47 session case y
//   (session hidden whole); T48 y. No id stays green under its mutation.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, openSync, cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, lstatSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { request, get as httpGet } from 'node:http';
import { gunzipSync } from 'node:zlib';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';
import { openPasscodes } from '../src/auth.mjs';

const FIX = fileURLToPath(new URL('./fixtures/ci/', import.meta.url));
const CONFIG = { users: ['owner', 'manager'], owners: ['owner'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {} };
const NOW = Date.parse('2026-12-09T00:00:00Z');
const RA = 'roots/a/testing/reports/ci'; const RB = 'roots/b/testing/reports/ci';
const SECRETS = 'gate-20261208-120000-50020'; // passed record whose log.txt holds one planted fake per redaction rule
const LIVE = 'gate-20261208-110000-50001'; // running record (pid alive in the fake proc)
const RED = 'replay-20261207-232458';

function ciHome(t) {
  const dir = mkdtempSync(join(tmpdir(), 'dci-api-'));
  cpSync(FIX, dir, { recursive: true });
  const last = join(dir, 'replay-home/last.json');
  writeFileSync(last, readFileSync(last, 'utf8').replaceAll('__FIXTURE_ROOT__', dir));
  // nightly states read file mtimes against the clock: pin them 3 h before NOW, whatever day the suite runs
  const old = new Date(NOW - 3 * 3600_000);
  for (const n of readdirSync(join(dir, 'nightly'))) utimesSync(join(dir, 'nightly', n), old, old);
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
const ciBlock = (dir, extra = {}) => ({ enabled: true, publicLogs: true, runsDir: join(dir, 'runs'), replayRoots: [join(dir, RA), join(dir, RB)],
  replayHome: join(dir, 'replay-home'), nightlyDir: join(dir, 'nightly'), ...extra });
async function makeCi(dir, { config = {}, clock = { now: NOW }, home = dir, loadavg } = {}) {
  const { openCi } = await import('../src/ci.mjs'); // inside the test, so a missing module is one red per test
  return openCi(ciBlock(dir, config), { home, now: () => clock.now, procRoot: join(dir, 'proc'), tickets: () => [], ...(loadavg ? { loadavg } : {}) });
}
// Exact bytes on the wire: the raw path (no client-side dot-segment folding) and exactly the headers given.
const raw = (port, path, headers = {}, method = 'GET') => new Promise((ok, no) => {
  const req = request({ host: '127.0.0.1', port, path, method, headers }, (res) => {
    const parts = []; res.on('data', (c) => parts.push(c));
    res.on('end', () => { const buf = Buffer.concat(parts); let body = null; try { body = JSON.parse(buf.toString('utf8')); } catch { /* text or gzip */ }
      ok({ status: res.statusCode, headers: res.headers, buf, body, text: buf.toString('utf8') }); });
  });
  req.setTimeout(8000, () => req.destroy(new Error(`timeout on ${path}`))); req.on('error', no); req.end();
});
async function listen(t, server) {
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  return server.address().port;
}
// The local listener: x-desk-user trusted, Host/Origin checked.
async function localDesk(t, dir, opts = {}) {
  const ci = opts.ci === undefined ? await makeCi(dir, opts) : opts.ci;
  const port = await listen(t, createDeskServer(openStore(':memory:', CONFIG), { ci, publicDir: opts.publicDir }));
  const get = (path, headers = {}, user = 'manager') => raw(port, path, user ? { 'x-desk-user': user, ...headers } : headers);
  return { port, get, ok: async (path) => { const r = await get(path); assert.equal(r.status, 200, `${path}: ${r.text.slice(0, 200)}`); return r.body ?? r.text; } };
}
// The public listener: session cookie only.
async function publicDesk(t, dir, opts = {}) {
  const passcodes = openPasscodes(join(mkdtempSync(join(tmpdir(), 'dci-pass-')), 'passcodes.json'));
  passcodes.set('owner', 'correct horse battery');
  const ci = await makeCi(dir, opts);
  const port = await listen(t, createDeskServer(openStore(':memory:', CONFIG), { publicMode: true, passcodes, ci }));
  const login = await fetch(`http://127.0.0.1:${port}/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user: 'owner', passcode: 'correct horse battery' }) });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  return { port, get: (path, headers = {}) => raw(port, path, { cookie, ...headers }), anon: (path) => raw(port, path) };
}
const logUrl = (id, job, q = '') => `/api/ci/runs/${id}/log?job=${encodeURIComponent(job)}${q}`;
const fileOf = (dir, id) => join(dir, 'runs', id, 'log.txt');

// ---- DCI-T5 list, refusals --------------------------------------------------------------------------

test('DCI-T5 the pid start time is read after the LAST `)` of /proc/<pid>/stat (comm "(a b) c)")', async (t) => {
  const dir = ciHome(t);
  const base = JSON.parse(readFileSync(join(dir, 'runs', LIVE, 'run.json'), 'utf8'));
  for (const [id, pidStart] of [['gate-20261208-130000-31337', 987654321], ['gate-20261208-130100-31337', 987654320]]) {
    mkdirSync(join(dir, 'runs', id));
    writeFileSync(join(dir, 'runs', id, 'run.json'), JSON.stringify({ ...base, id, pid: 31337, pidStart }));
    writeFileSync(join(dir, 'runs', id, 'log.txt'), 'x\n');
  }
  const l = await (await localDesk(t, dir)).ok('/api/ci/runs');
  assert.equal(l.runs.find((r) => r.id === 'gate-20261208-130000-31337').state, 'running', 'same start time');
  assert.equal(l.runs.find((r) => r.id === 'gate-20261208-130100-31337').state, 'cancelled', 'other start time');
});

test('DCI-T5 the list: running and queued first, then newest first; counts, load and threads', async (t) => {
  const dir = ciHome(t);
  const l = await (await localDesk(t, dir)).ok('/api/ci/runs?days=90');
  const live = (r) => r.state === 'running' || r.state === 'queued';
  const firstDone = l.runs.findIndex((r) => !live(r));
  assert.ok(l.runs.slice(firstDone).every((r) => !live(r)), 'no running row after a finished one');
  const done = l.runs.slice(firstDone).map((r) => Date.parse(r.startedAt));
  assert.deepEqual(done, [...done].sort((a, b) => b - a), 'newest first');
  assert.deepEqual(l.runs.filter((r) => r.state === 'running').map((r) => r.id).sort(), ['gate-20261208-110000-50001', 'nightly-20261208-0830', 'replay-20261208-091500']);
  assert.equal(l.running, 3); assert.equal(l.queued, 0);
  assert.equal(l.load.length, 3); assert.ok(l.load.every((n) => typeof n === 'number' && n >= 0));
  assert.ok(Number.isInteger(l.threads) && l.threads > 0); assert.equal(l.loadLimit, 18);
  assert.equal(typeof l.at, 'string');
  assert.ok(l.runs.every((r) => !('jobs' in r) || r.jobs.every((j) => !j.steps)), 'a row carries no steps');
});

test('DCI-T5 filters: state, kind, q on name / branch / sha prefix / ticket (case-blind), days and limit', async (t) => {
  const d = await localDesk(t, ciHome(t));
  const ids = async (q) => (await d.ok(`/api/ci/runs?days=90&${q}`)).runs.map((r) => r.id);
  const failed = (await d.ok('/api/ci/runs?days=90&state=failed')).runs;
  assert.ok(failed.length >= 5 && failed.every((r) => r.state === 'failed'));
  assert.ok((await d.ok('/api/ci/runs?days=90&kind=nightly')).runs.every((r) => r.kind === 'nightly'));
  assert.deepEqual(await ids('q=066220CA'), [RED]);
  assert.ok((await ids('q=FIX%2F2026-12-05')).includes(RED));
  assert.ok((await ids('q=t-0112')).includes('prepush-20261208-091500-50100'));
  assert.ok((await ids('q=PNPM%20PREFLIGHT')).includes('preflight-20261208-093000-50200'));
  assert.equal((await ids('limit=2')).length, 2);
  assert.ok(!(await ids('days=1')).includes('nightly-20261128-2350'));
});

test('DCI-T5 bad query values are 400 bad_query', async (t) => {
  const d = await localDesk(t, ciHome(t));
  for (const q of ['days=0', 'days=91', 'days=abc', 'limit=0', 'limit=501', 'limit=2.5', 'state=exploded', 'kind=deploy']) {
    const r = await d.get(`/api/ci/runs?${q}`);
    assert.deepEqual([r.status, r.body?.error], [400, 'bad_query'], q);
  }
  for (const q of ['days=90', 'days=1', 'limit=500', 'limit=1', 'state=cancelled', 'kind=prepush']) assert.equal((await d.get(`/api/ci/runs?${q}`)).status, 200, q);
});

test('DCI-T5 strangers, signed-out visitors, writes and boards without ci are all refused', async (t) => {
  const dir = ciHome(t);
  const d = await localDesk(t, dir);
  const s = await d.get('/api/ci/runs', {}, 'stranger'); assert.deepEqual([s.status, s.body.error], [403, 'unknown_user']);
  assert.equal((await d.get('/api/ci/runs', {}, '')).status, 403);
  for (const [m, p] of [['POST', '/api/ci/runs'], ['DELETE', `/api/ci/runs/${RED}`], ['PUT', `/api/ci/runs/${RED}`], ['POST', `/api/ci/runs/${RED}/log?job=checks`]])
    assert.equal((await raw(d.port, p, { 'x-desk-user': 'manager' }, m)).status, 404, `${m} ${p}`);
  assert.equal((await d.get('/api/ci/runs/no-such-run')).status, 404);
  const pub = await publicDesk(t, dir);
  assert.equal((await pub.anon('/api/ci/runs')).status, 401);
  assert.equal((await pub.anon(`/api/ci/runs/${SECRETS}/log?job=run`)).status, 401);
  const off = await localDesk(t, dir, { ci: null });
  // Δ 2026-12-16 (ship, lead "ci probe A"): CI off answers the probe 200 { enabled: false, runs: [] } (no 404 in the console);
  // every other CI path stays 404, and a write to the list is still 404
  const probe = await off.get('/api/ci/runs');
  assert.deepEqual([probe.status, probe.body], [200, { enabled: false, runs: [] }]);
  assert.equal((await raw(off.port, '/api/ci/runs', { 'x-desk-user': 'manager' }, 'POST')).status, 404);
  for (const p of ['/api/ci', `/api/ci/runs/${RED}`, logUrl(SECRETS, 'run')]) assert.equal((await off.get(p)).status, 404, p);
});

// ---- DCI-T6 run answer, ETag, gzip --------------------------------------------------------------

test('DCI-T6 the run answer: full record, stages, timings, jobs with key and logSize, no absolute path', async (t) => {
  const dir = ciHome(t);
  const rec = await (await localDesk(t, dir)).ok(`/api/ci/runs/${RED}`);
  assert.equal(rec.id, RED); assert.equal(rec.schema, 1); assert.equal(rec.state, 'failed');
  assert.ok(Array.isArray(rec.stages) && rec.stages.length === 6);
  assert.equal(typeof rec.timings, 'object');
  const checks = rec.jobs.find((j) => j.key === 'checks');
  assert.equal(checks.logSize, statSync(join(dir, RA, RED, 'checks.log')).size);
  assert.ok(!JSON.stringify(rec).includes(dir), 'no server path leaves the server');
  assert.ok(!JSON.stringify(rec).includes('../../../../etc/passwd'));
});

test('DCI-T6 ETag: stable while nothing changes (running seconds aside), 304 on if-none-match, changes when a step lands', async (t) => {
  const dir = ciHome(t); const clock = { now: NOW };
  const d = await localDesk(t, dir, { clock });
  const a = await d.get('/api/ci/runs');
  assert.ok(a.headers.etag, 'list carries an ETag');
  clock.now += 1000; // running rows tick, nothing on disk changed
  const b = await d.get('/api/ci/runs');
  assert.equal(b.headers.etag, a.headers.etag);
  const nm = await d.get('/api/ci/runs', { 'if-none-match': a.headers.etag });
  assert.equal(nm.status, 304); assert.equal(nm.buf.length, 0);
  const r1 = await d.get('/api/ci/runs/replay-20261208-091500');
  assert.equal((await d.get('/api/ci/runs/replay-20261208-091500', { 'if-none-match': r1.headers.etag })).status, 304);
  // a step lands in the running replay
  const file = join(dir, RA, 'replay-20261208-091500.json');
  const o = JSON.parse(readFileSync(file, 'utf8')); const j = o.jobs.find((x) => x.job === 'test shard 1/4');
  j.steps.push({ ...j.steps[9], index: 10, name: 'vitest (node:22-bookworm container)', exit: 0, seconds: 99 });
  writeFileSync(file, JSON.stringify(o));
  clock.now += 6000; // past the 5 s rescan
  const r2 = await d.get('/api/ci/runs/replay-20261208-091500', { 'if-none-match': r1.headers.etag });
  assert.equal(r2.status, 200); assert.notEqual(r2.headers.etag, r1.headers.etag);
  assert.notEqual((await d.get('/api/ci/runs')).headers.etag, a.headers.etag);
});

test('DCI-T6 gzip when accepted and the answer is over 1 KB; plain otherwise', async (t) => {
  const d = await localDesk(t, ciHome(t));
  const z = await d.get(`/api/ci/runs/${RED}`, { 'accept-encoding': 'gzip' });
  assert.equal(z.headers['content-encoding'], 'gzip');
  assert.equal(JSON.parse(gunzipSync(z.buf).toString('utf8')).id, RED);
  const p = await d.get(`/api/ci/runs/${RED}`);
  assert.equal(p.headers['content-encoding'], undefined); assert.equal(p.body.id, RED);
  const small = await d.get('/api/ci/runs?limit=1&q=no-such-run-anywhere', { 'accept-encoding': 'gzip' });
  assert.equal(small.headers['content-encoding'], undefined, 'under 1 KB stays plain');
});

// ---- DCI-T7 log tail ----------------------------------------------------------------------------

const HIDDEN = [/planted-fake-123/, /and more words after it/, /planted-bearer-token/, /rest of the line/, /planted-user/, /planted-pass/,
  /plantedbearer0123456789abcdef/, /eyJhbGciOiJIUzI1NiJ9/, /eyJzdWIiOiJwbGFudGVkIn0/, /ghp_x{10}/, /sk-plantedplanted/, /AKIAPLANTEDFAKE00000/,
  /plantedfakekeyline1/, /plantedfakekeyline2/];

test('DCI-T7 a whole finished log: from, to, size, eof; ANSI and control bytes gone, tab and unicode kept', async (t) => {
  const dir = ciHome(t);
  const size = statSync(fileOf(dir, SECRETS)).size;
  const r = await (await localDesk(t, dir)).ok(logUrl(SECRETS, 'run', '&from=0'));
  assert.deepEqual([r.job, r.from, r.to, r.size, r.eof, r.truncatedHead], ['run', 0, size, size, true, false]);
  assert.doesNotMatch(r.text, /\x1b|\x07/);
  assert.match(r.text, /red ansi text and a bell and a tab\tkept/);
  assert.match(r.text, /café — ✓ 日本語/);
  assert.match(r.text, /the end/);
});

test('DCI-T7 each of the six redaction rules hides its planted value to the end of the line', async (t) => {
  const r = await (await localDesk(t, ciHome(t))).ok(logUrl(SECRETS, 'run', '&from=0'));
  for (const re of HIDDEN) assert.doesNotMatch(r.text, re);
  assert.match(r.text, /\[hidden\]/);
  assert.match(r.text, /API_KEY=/, 'the name stays, the value goes');
  assert.match(r.text, /https:\/\/.*git\.example\.com\/org\/repo\.git/, 'scheme and host stay');
  assert.match(r.text, /building with secrets/); assert.match(r.text, /== use/);
});

test('DCI-T7 windows cut at a line end, under the cap, and walk the file to eof', async (t) => {
  const dir = ciHome(t); const buf = readFileSync(fileOf(dir, SECRETS));
  const d = await localDesk(t, dir, { config: { tailBytes: 100 } });
  let from = 0; let text = ''; let n = 0;
  for (;;) {
    const r = await d.ok(logUrl(SECRETS, 'run', `&from=${from}`));
    assert.equal(r.from, from); assert.ok(r.to > from, 'to always moves'); assert.ok(r.to - from <= 100, 'cap');
    if (r.to < buf.length) { assert.equal(buf[r.to - 1], 0x0a, `cut at a line end (${r.to})`); assert.equal(r.eof, false); }
    text += r.text; from = r.to;
    if (r.eof) break; assert.ok(++n < 50, 'walks to eof');
  }
  assert.match(text, /the end/);
  for (const re of HIDDEN) assert.doesNotMatch(text, re);
  const tail = await d.ok(logUrl(SECRETS, 'run', '&tail=1'));
  assert.equal(tail.to, buf.length); assert.equal(tail.truncatedHead, true);
  assert.ok(tail.from > 0 && buf.length - tail.from <= 100); assert.equal(buf[tail.from - 1], 0x0a, 'tail starts at a line start');
  const past = await d.ok(logUrl(SECRETS, 'run', `&from=${buf.length + 50}`));
  assert.equal(past.text, '');
});

test('DCI-T7 a running log that grows: the next poll from the last `to` returns only the new bytes', async (t) => {
  const dir = ciHome(t); const file = fileOf(dir, LIVE);
  const d = await localDesk(t, dir);
  const a = await d.ok(logUrl(LIVE, 'run', '&from=0'));
  assert.equal(a.eof, false, 'the job still runs');
  appendFileSync(file, 'new line one\nnew line two\n');
  const b = await d.ok(logUrl(LIVE, 'run', `&from=${a.to}`));
  assert.equal(b.text, 'new line one\nnew line two\n'); assert.equal(b.to, statSync(file).size); assert.equal(b.eof, false);
});

test('DCI-T7 a window with no newline is served whole, never splitting a UTF-8 character, and `to` moves', async (t) => {
  // A FINISHED job: its long last line is served window by window. (A running job holds a window that would cut a
  // word: DCI-T37 and DCI-T48.)
  const dir = ciHome(t); const file = fileOf(dir, SECRETS);
  writeFileSync(file, `start\n${'a'}${'é'.repeat(200_000)}`); // 400001 bytes after `start\n`, no newline: written at run time
  const start = 6;
  const d = await localDesk(t, dir);
  const a = await d.ok(logUrl(SECRETS, 'run', `&from=${start}`));
  assert.ok(a.to > start && a.to - start <= 262144, `to ${a.to}`);
  assert.equal((a.to - start) % 2, 1, 'cut on a character boundary');
  assert.ok(a.text.length > 0); assert.ok(!a.text.includes('�'));
  assert.equal(Buffer.byteLength(a.text), a.to - start);
  const b = await d.ok(logUrl(SECRETS, 'run', `&from=${a.to}`));
  assert.deepEqual([b.to, b.eof], [statSync(file).size, true]); assert.ok(!b.text.includes('�'));
});

test('DCI-T7 `from` inside the API_KEY value returns no byte of the secret', async (t) => {
  const dir = ciHome(t); const buf = readFileSync(fileOf(dir, SECRETS));
  const at = buf.indexOf('planted-fake-123') + 4;
  for (const tailBytes of [262144, 8]) {
    const r = await (await localDesk(t, dir, { config: { tailBytes } })).ok(logUrl(SECRETS, 'run', `&from=${at}`));
    assert.equal(r.from, at);
    assert.doesNotMatch(r.text, /ted-fake|fake-123|-123|more words/, `tailBytes ${tailBytes}: ${JSON.stringify(r.text.slice(0, 60))}`);
  }
});

test('DCI-T7 `from` inside the private key block returns no byte of the key (line start and mid-line)', async (t) => {
  const dir = ciHome(t); const buf = readFileSync(fileOf(dir, SECRETS));
  const d = await localDesk(t, dir);
  for (const at of [buf.indexOf('plantedfakekeyline2'), buf.indexOf('plantedfakekeyline2') + 5, buf.indexOf('b3BlbnNzaC1rZXkt')]) {
    const r = await d.ok(logUrl(SECRETS, 'run', `&from=${at}`));
    assert.doesNotMatch(r.text, /plantedfakekeyline|edfakekeyline|b3BlbnNzaC1rZXkt/, `from ${at}: ${JSON.stringify(r.text.slice(0, 60))}`);
    assert.match(r.text, /the end/, 'lines after the END line are back');
  }
});

test('DCI-T7 publicLogs: true serves log text on the public listener; false = 403 local_only there, local still 200', async (t) => {
  const dir = ciHome(t);
  const on = await publicDesk(t, dir);
  assert.equal((await on.get(logUrl(SECRETS, 'run', '&from=0'))).status, 200);
  assert.notEqual((await on.get(`/api/ci/runs/${SECRETS}`)).body.logs, false);
  const off = await publicDesk(t, dir, { config: { publicLogs: false } });
  const refused = await off.get(logUrl(SECRETS, 'run', '&from=0'));
  assert.deepEqual([refused.status, refused.body.error], [403, 'local_only']);
  assert.ok(!refused.text.includes('the end'));
  const runAnswer = await off.get(`/api/ci/runs/${SECRETS}`);
  assert.deepEqual([runAnswer.status, runAnswer.body.logs], [200, false]);
  const listAnswer = await off.get('/api/ci/runs');
  assert.deepEqual([listAnswer.status, listAnswer.body.logs], [200, false]);
  const local = await localDesk(t, dir, { config: { publicLogs: false } });
  assert.equal((await local.get(logUrl(SECRETS, 'run', '&from=0'))).status, 200);
  assert.equal((await local.get(`/api/ci/runs/${SECRETS}/log/download?job=run`)).status, 200);
});

// ---- DCI-T8 download, traversal, ?user= ---------------------------------------------------------

test('DCI-T8 one job\'s log downloads whole, cleaned and redacted, as an attachment that never renders', async (t) => {
  const dir = ciHome(t); const d = await localDesk(t, dir);
  const r = await d.get(`/api/ci/runs/${SECRETS}/log/download?job=run`);
  assert.equal(r.status, 200);
  assert.equal(r.headers['content-type'], 'text/plain; charset=utf-8');
  assert.equal(r.headers['content-disposition'], `attachment; filename="${SECRETS}-run.log"`);
  assert.equal(r.headers['x-content-type-options'], 'nosniff');
  assert.equal(r.headers['cache-control'], 'no-store');
  for (const re of HIDDEN) assert.doesNotMatch(r.text, re);
  assert.doesNotMatch(r.text, /\x1b/);
  assert.equal(r.text, (await d.ok(logUrl(SECRETS, 'run', '&from=0'))).text, 'same text as the view');
});

test('DCI-T8 without job: every job log of the run in order, each under its ===== name ===== line', async (t) => {
  const dir = ciHome(t);
  const r = await (await localDesk(t, dir)).get(`/api/ci/runs/${RED}/log/download`);
  assert.equal(r.status, 200);
  const order = ['checks', 'test shard 1/4', 'test shard 2/4', 'test shard 3/4', 'test shard 4/4', 'test', 'image',
    'e2e shard 1/4', 'e2e shard 2/4', 'e2e shard 3/4', 'e2e shard 4/4', 'e2e', 'e2e-cad-dispatch'];
  const at = order.map((n) => r.text.indexOf(`===== ${n} =====`));
  assert.ok(at.every((i) => i >= 0), JSON.stringify(at));
  assert.deepEqual(at, [...at].sort((a, b) => a - b));
  assert.ok(r.text.indexOf('══ job checks') > at[0] && r.text.indexOf('══ job checks') < at[1]);
  assert.match(r.text, /AssertionError: expected/);
});

test('DCI-T8 a download over downloadMaxBytes is 413 too_big', async (t) => {
  const r = await (await localDesk(t, ciHome(t), { config: { downloadMaxBytes: 100 } })).get(`/api/ci/runs/${SECRETS}/log/download?job=run`);
  assert.deepEqual([r.status, r.body?.error], [413, 'too_big']);
});

test('DCI-T8 traversal: no request text ever reaches a file outside its run folder', { timeout: 30_000 }, async (t) => {
  const dir = ciHome(t);
  const outside = join(dir, 'outside-secret.txt'); writeFileSync(outside, 'OUTSIDE-SECRET\n');
  // a log that is a symlink (record and replay), a fifo, and a run.json whose log climbs out
  rmSync(fileOf(dir, 'gate-20261208-120500-50021')); symlinkSync(outside, fileOf(dir, 'gate-20261208-120500-50021'));
  const img = join(dir, RA, 'replay-20261206-101500/image.log'); rmSync(img); symlinkSync(outside, img);
  rmSync(fileOf(dir, 'gate-20261208-110500-50002')); execFileSync('mkfifo', [fileOf(dir, 'gate-20261208-110500-50002')]);
  const climb = join(dir, 'runs/gate-20261208-140000-50777'); mkdirSync(climb);
  const rec = JSON.parse(readFileSync(join(dir, 'runs', SECRETS, 'run.json'), 'utf8'));
  writeFileSync(join(climb, 'run.json'), JSON.stringify({ ...rec, id: 'gate-20261208-140000-50777', jobs: rec.jobs.map((j) => ({ ...j, log: '../x' })) }));
  writeFileSync(join(dir, 'runs/x'), 'OUTSIDE-SECRET\n');
  const d = await localDesk(t, dir);
  const paths = [
    '/api/ci/runs/..%2f..%2fetc%2fpasswd/log?job=run', '/api/ci/runs/%2e%2e%2f%2e%2e%2fetc/log?job=run', '/api/ci/runs/../../etc/passwd',
    `/api/ci/runs/${SECRETS}/log?job=..%2frun.json`, `/api/ci/runs/${SECRETS}/log?job=%2fetc%2fpasswd`, `/api/ci/runs/${SECRETS}/log?job=run%00`,
    `/api/ci/runs/${SECRETS}/log?job=log.txt`, `/api/ci/runs/${SECRETS}/log?job=checks`, `/api/ci/runs/${SECRETS}/log`,
    `/api/ci/runs/${SECRETS}/log/download?job=..%2f..%2foutside-secret.txt`, `/api/ci/runs/${SECRETS}%2f..%2f..%2foutside-secret.txt/log?job=run`,
    `/api/ci/runs/${encodeURIComponent(join(dir, 'runs', SECRETS))}/log?job=run`, '/api/ci/runs/invalid-log-dotdot/log?job=run',
    '/api/ci/runs/gate-20261208-140000-50777/log?job=run', '/api/ci/runs/gate-20261208-140000-50777/log/download',
    '/api/ci/runs/gate-20261208-120500-50021/log?job=run', '/api/ci/runs/gate-20261208-120500-50021/log/download?job=run',
    '/api/ci/runs/replay-20261206-101500/log?job=image', '/api/ci/runs/gate-20261208-110500-50002/log?job=run',
    '/api/ci/runs/gate-20261208-110500-50002/log/download?job=run'];
  for (const p of paths) {
    const r = await d.get(p);
    assert.ok(r.status === 404 || r.status === 400, `${p} -> ${r.status}`);
    assert.ok(!r.text.includes('OUTSIDE-SECRET') && !r.text.includes('root:x:'), p);
  }
  // the replay report's own `log` field (../../../../etc/passwd) is never used: the path comes from the job name
  const own = await d.ok(logUrl('replay-20261207-232458-2', 'checks', '&from=0'));
  assert.match(own.text, /══ job checks/); assert.doesNotMatch(own.text, /root:/);
  // the folder that climbs out is not a run at all
  assert.ok(!(await d.ok('/api/ci/runs?days=90')).runs.some((r) => r.id === 'gate-20261208-140000-50777'));
});

test('DCI-T8 ?user= names the caller on the local download only, and only for same-origin, none or no sec-fetch-site', async (t) => {
  const dir = ciHome(t); const d = await localDesk(t, dir);
  const dl = `/api/ci/runs/${SECRETS}/log/download?job=run&user=owner`;
  assert.equal((await d.get(dl, {}, '')).status, 200, 'no sec-fetch-site');
  assert.equal((await d.get(dl, { 'sec-fetch-site': 'same-origin' }, '')).status, 200);
  assert.equal((await d.get(dl, { 'sec-fetch-site': 'none' }, '')).status, 200);
  for (const site of ['same-site', 'cross-site']) {
    const r = await d.get(dl, { 'sec-fetch-site': site }, '');
    assert.deepEqual([r.status, r.body?.error], [403, 'bad_host'], site); assert.ok(!r.text.includes('the end'));
  }
  const stranger = await d.get(`/api/ci/runs/${SECRETS}/log/download?job=run&user=stranger`, {}, '');
  assert.deepEqual([stranger.status, stranger.body?.error], [403, 'unknown_user']);
  const foreign = await d.get(dl, { host: 'evil.example' }, '');
  assert.deepEqual([foreign.status, foreign.body?.error], [403, 'bad_host']);
  for (const p of ['/api/ci/runs?user=owner', `/api/ci/runs/${SECRETS}?user=owner`, `${logUrl(SECRETS, 'run', '&from=0')}&user=owner`])
    assert.equal((await d.get(p, {}, '')).status, 403, `?user= is for the download route only: ${p}`);
  const pub = await publicDesk(t, dir);
  for (const p of [dl, '/api/ci/runs?user=owner', `/api/ci/runs/${SECRETS}?user=owner`]) {
    const r = await pub.get(p);
    assert.deepEqual([r.status, r.body?.error], [400, 'bad_query'], p);
  }
});

test('DCI-T8 publicLogs false: the public download is 403 local_only, the local one 200', async (t) => {
  const dir = ciHome(t);
  const off = await publicDesk(t, dir, { config: { publicLogs: false } });
  const r = await off.get(`/api/ci/runs/${SECRETS}/log/download?job=run`);
  assert.deepEqual([r.status, r.body?.error], [403, 'local_only']);
  assert.equal((await off.get(`/api/ci/runs/${RED}/log/download`)).status, 403);
  const local = await localDesk(t, dir, { config: { publicLogs: false } });
  assert.equal((await local.get(`/api/ci/runs/${SECRETS}/log/download?job=run`)).status, 200);
});

// ---- DCI-T9 assets, opt-in, read-only -----------------------------------------------------------

test('DCI-T9 the four CI assets are served from publicDir by name; nothing else new is', async (t) => {
  const pub = mkdtempSync(join(tmpdir(), 'dci-pub-')); t.after(() => rmSync(pub, { recursive: true, force: true }));
  const stubs = { 'ci.js': 'stub ci', 'ci.css': 'stub css', 'ci-log.js': 'stub ci-log', 'tabs.js': 'stub tabs', 'ci-secret.js': 'never', 'ci.txt': 'never' };
  for (const [n, s] of Object.entries(stubs)) writeFileSync(join(pub, n), s);
  writeFileSync(join(pub, 'index.html'), '<!doctype html>');
  const d = await localDesk(t, ciHome(t), { publicDir: pub });
  for (const [path, type, body] of [['/ci.js', 'text/javascript', 'stub ci'], ['/ci.css', 'text/css', 'stub css'], ['/ci-log.js', 'text/javascript', 'stub ci-log'], ['/tabs.js', 'text/javascript', 'stub tabs']]) {
    const r = await d.get(path, {}, '');
    assert.deepEqual([r.status, r.headers['content-type'], r.text], [200, `${type}; charset=utf-8`, body], path);
  }
  for (const path of ['/ci-secret.js', '/ci.txt', '/ci-schema.mjs', '/../src/ci.mjs', '/ci.js/../ci-secret.js']) assert.equal((await d.get(path, {}, '')).status, 404, path);
});

test('DCI-T9 the start block builds ci only for config.ci.enabled === true', async () => {
  const { ciEnabled } = await import('../src/server.mjs');
  assert.equal(typeof ciEnabled, 'function', 'src/server.mjs exports ciEnabled(config)');
  assert.equal(ciEnabled({ ci: { enabled: true } }), true);
  for (const c of [{}, { ci: null }, { ci: {} }, { ci: { enabled: false } }, { ci: { enabled: 'true' } }, { ci: { enabled: 1 } }, { ci: true }])
    assert.equal(ciEnabled(c), false, JSON.stringify(c));
});

const treeHash = (root) => {
  const h = createHash('sha256');
  const walk = (rel) => {
    for (const name of readdirSync(join(root, rel)).sort()) {
      const p = join(rel, name); const s = lstatSync(join(root, p));
      h.update(`${p}\0${s.mode}\0${s.size}\0${s.mtimeMs}\0`);
      if (s.isDirectory()) walk(p); else if (s.isFile()) h.update(readFileSync(join(root, p)));
    }
  };
  walk(''); return h.digest('hex');
};

test('DCI-T9 read-only: the whole CI home is byte-equal after every route was called', { timeout: 60_000 }, async (t) => {
  const dir = ciHome(t);
  const before = treeHash(dir);
  const d = await localDesk(t, dir);
  const l = await d.ok('/api/ci/runs?days=90');
  for (const q of ['', '?state=failed', '?kind=nightly', '?q=dev', '?limit=1']) await d.get(`/api/ci/runs${q}`);
  for (const r of l.runs) {
    const rec = await d.ok(`/api/ci/runs/${r.id}`);
    for (const j of rec.jobs) {
      await d.get(logUrl(r.id, j.key, '&from=0')); await d.get(logUrl(r.id, j.key, '&tail=1'));
      await d.get(`/api/ci/runs/${r.id}/log/download?job=${encodeURIComponent(j.key)}`);
    }
    await d.get(`/api/ci/runs/${r.id}/log/download`);
  }
  assert.equal(treeHash(dir), before);
});

// ---- DCI-T22..T30 adversarial findings ----------------------------------------------------------

const OUTSIDE = 'OUTSIDE-FILE-CONTENT-must-never-be-served';
const outsideDir = (t) => { const o = mkdtempSync(join(tmpdir(), 'dci-out-')); t.after(() => rmSync(o, { recursive: true, force: true })); return o; };

test('DCI-T22 a replay run FOLDER that is a symlink to an outside dir: no logs at scan, log and download 404', async (t) => {
  const dir = ciHome(t); const o = outsideDir(t);
  writeFileSync(join(o, 'checks.log'), `${OUTSIDE}\n`);
  rmSync(join(dir, RA, RED), { recursive: true }); symlinkSync(o, join(dir, RA, RED));
  const d = await localDesk(t, dir);
  const rec = await d.get(`/api/ci/runs/${RED}`);
  if (rec.status === 200) assert.ok(rec.body.jobs.every((j) => !j.logSize), `no job of a symlinked run folder has a log: ${JSON.stringify(rec.body.jobs.map((j) => [j.key, j.logSize]))}`);
  for (const p of [logUrl(RED, 'checks', '&from=0'), logUrl(RED, 'checks', '&tail=1'), `/api/ci/runs/${RED}/log/download?job=checks`, `/api/ci/runs/${RED}/log/download`]) {
    const r = await d.get(p);
    assert.equal(r.status, 404, `${p} -> ${r.status}`); assert.ok(!r.text.includes(OUTSIDE), p);
  }
});

test('DCI-T23 a record folder swapped for a symlink after the scan: log and download 404 (realpath and dev:ino from the scan)', async (t) => {
  const dir = ciHome(t); const o = outsideDir(t);
  const d = await localDesk(t, dir);
  assert.equal((await d.get(`/api/ci/runs/${SECRETS}`)).status, 200, 'scanned');
  const folder = join(dir, 'runs', SECRETS);
  cpSync(folder, o, { recursive: true }); writeFileSync(join(o, 'log.txt'), `${OUTSIDE}\n`);
  renameSync(folder, `${folder}.moved`); symlinkSync(o, folder);
  for (const p of [logUrl(SECRETS, 'run', '&from=0'), `/api/ci/runs/${SECRETS}/log/download?job=run`, `/api/ci/runs/${SECRETS}/log/download`]) {
    const r = await d.get(p);
    assert.equal(r.status, 404, `${p} -> ${r.status}`); assert.ok(!r.text.includes(OUTSIDE), p);
  }
});

test('DCI-T24 download: a token after an 8454134-byte run of "a" on one line is still hidden', { timeout: 60_000 }, async (t) => {
  const dir = ciHome(t);
  writeFileSync(fileOf(dir, SECRETS), Buffer.concat([Buffer.alloc(8454134, 'a'), Buffer.from(` ghp_${'z'.repeat(30)} tail\nthe end\n`)]));
  const r = await (await localDesk(t, dir)).get(`/api/ci/runs/${SECRETS}/log/download?job=run`);
  assert.equal(r.status, 200);
  assert.doesNotMatch(r.text, /zz/, 'no run of the token\'s z bytes');
  assert.match(r.text, /the end/);
});

test('DCI-T25 download: API_KEY= then 9 MB of value then a newline shows 0 value bytes (hidden to the end of the line across pieces)', { timeout: 60_000 }, async (t) => {
  const dir = ciHome(t);
  writeFileSync(fileOf(dir, SECRETS), `API_KEY=${'S'.repeat(9 * 1024 * 1024)}\nthe end\n`);
  const r = await (await localDesk(t, dir)).get(`/api/ci/runs/${SECRETS}/log/download?job=run`);
  assert.equal(r.status, 200);
  assert.equal((r.text.match(/S/g) ?? []).length, 0);
  assert.match(r.text, /API_KEY=/); assert.match(r.text, /the end/);
});

test('DCI-T26 secrets in record fields (command, note, step and job names) are redacted in run, list and the download header, both listeners', async (t) => {
  const dir = ciHome(t);
  const id = 'gate-20261208-140000-50020'; mkdirSync(join(dir, 'runs', id));
  const rec = JSON.parse(readFileSync(join(dir, 'runs', SECRETS, 'run.json'), 'utf8'));
  Object.assign(rec, { id, command: 'deploy --token=plantedcmdsecret999 --x', note: 'password=plantednotesecret' });
  rec.jobs[0].name = 'deploy password=plantedjobname9';
  rec.jobs[0].steps[0].name = `curl -H "Authorization: Bearer ghp_${'y'.repeat(30)}"`;
  writeFileSync(join(dir, 'runs', id, 'run.json'), JSON.stringify(rec)); writeFileSync(join(dir, 'runs', id, 'log.txt'), 'x\n');
  const SEEN = /plantedcmdsecret999|plantednotesecret|plantedjobname9|ghp_yyyy|yyyyyyyyyy/;
  const local = await localDesk(t, dir); const pub = await publicDesk(t, dir); const pubOff = await publicDesk(t, dir, { config: { publicLogs: false } });
  for (const [name, d] of [['local', local], ['public', pub], ['public, publicLogs false', pubOff]]) {
    const run = await d.get(`/api/ci/runs/${id}`); const list = await d.get('/api/ci/runs');
    assert.equal(run.status, 200); assert.equal(list.status, 200);
    assert.doesNotMatch(run.text, SEEN, `${name} run answer`); assert.doesNotMatch(list.text, SEEN, `${name} list answer`);
  }
  for (const d of [local, pub]) {
    const all = await d.get(`/api/ci/runs/${id}/log/download`);
    assert.equal(all.status, 200); assert.match(all.text, /===== /); assert.doesNotMatch(all.text, SEEN, 'the ===== job name ===== header is filtered');
  }
});

test('DCI-T27 a cwd outside the server home is its last folder name or null, never an absolute path', async (t) => {
  const dir = ciHome(t);
  const id = 'gate-20261208-150000-50020'; mkdirSync(join(dir, 'runs', id));
  const rec = JSON.parse(readFileSync(join(dir, 'runs', SECRETS, 'run.json'), 'utf8'));
  writeFileSync(join(dir, 'runs', id, 'run.json'), JSON.stringify({ ...rec, id, cwd: '/srv/elsewhere/checkout' })); writeFileSync(join(dir, 'runs', id, 'log.txt'), 'x\n');
  const d = await localDesk(t, dir, { home: '/home/someoneelse' });
  const list = await d.ok('/api/ci/runs?days=90');
  const run = await d.ok(`/api/ci/runs/${id}`);
  assert.ok(['checkout', null].includes(run.cwd), `run cwd ${run.cwd}`);
  const row = list.runs.find((r) => r.id === id);
  assert.ok(row.cwd === undefined || ['checkout', null].includes(row.cwd), `row cwd ${row.cwd}`);
  for (const r of list.runs) {
    const full = await d.ok(`/api/ci/runs/${r.id}`);
    for (const c of [r.cwd, full.cwd]) assert.ok(c == null || !c.startsWith('/'), `${r.id} cwd ${c}`);
    assert.doesNotMatch(JSON.stringify(full), /\/srv\/elsewhere|\/home\/ciuser/, r.id);
  }
});

test('DCI-T28 rule 1 widened: JSON, flag, empty-user and @ or / in a URL password are hidden in tail and download', async (t) => {
  const dir = ciHome(t);
  writeFileSync(fileOf(dir, SECRETS), ['{"token":"plantedjson3"}', '{"password": "plantedjson4"}', 'mysql -u root --password plantedflag5',
    'https://:plantedemptyuser1@git.example.com/x', 'https://u:pl@ntedat2@git.example.com/x', 'https://u:a/plantedslash6@git.example.com/x',
    'GITHUB_TOKEN = plantedspace7', 'the end', ''].join('\n'));
  const SEEN = /plantedjson3|plantedjson4|plantedflag5|plantedemptyuser1|pl@nted|ntedat2|plantedslash6|plantedspace7/;
  const d = await localDesk(t, dir);
  const tail = await d.ok(logUrl(SECRETS, 'run', '&from=0'));
  assert.doesNotMatch(tail.text, SEEN, tail.text);
  const dl = await d.get(`/api/ci/runs/${SECRETS}/log/download?job=run`);
  assert.equal(dl.status, 200); assert.doesNotMatch(dl.text, SEEN, dl.text);
  assert.match(dl.text, /git\.example\.com/); assert.match(dl.text, /the end/);
});

test('DCI-T29 the public listener refuses ?user= on the bare /api/ci too: 400 bad_query', async (t) => {
  const pub = await publicDesk(t, ciHome(t));
  for (const p of ['/api/ci?user=x', '/api/ci?user=owner', '/api/ci/?user=x']) {
    const r = await pub.get(p);
    assert.deepEqual([r.status, r.body?.error], [400, 'bad_query'], p);
  }
});

test('DCI-T30 a repeated job= on the log routes takes the LAST value, like the list', async (t) => {
  const d = await localDesk(t, ciHome(t));
  const last = await d.get(`/api/ci/runs/${SECRETS}/log?job=nope&job=run&from=0`);
  assert.deepEqual([last.status, last.body?.job], [200, 'run']);
  assert.equal((await d.get(`/api/ci/runs/${SECRETS}/log?job=run&job=nope&from=0`)).status, 404);
  assert.equal((await d.get(`/api/ci/runs/${SECRETS}/log/download?job=nope&job=run`)).status, 200);
  assert.equal((await d.get(`/api/ci/runs/${SECRETS}/log/download?job=run&job=nope`)).status, 404);
});

// ---- DCI-T32 spec review: the list ETag carries the load ------------------------------------------

test('DCI-T32 (T6 case) the list ETag changes when the load (rounded to 1 decimal) changes; the same rounded load stays 304', async (t) => {
  const la = { v: [5, 5, 5] }; const clock = { now: NOW };
  const d = await localDesk(t, ciHome(t), { clock, loadavg: () => la.v });
  const a = await d.get('/api/ci/runs');
  assert.equal(a.status, 200); assert.ok(a.headers.etag);
  la.v = [19.2, 7.1, 5]; clock.now += 60_000;
  const b = await d.get('/api/ci/runs', { 'if-none-match': a.headers.etag });
  assert.equal(b.status, 200, 'a new load is a change: a 304 would freeze Load and its over-18 mark');
  assert.equal(b.body.load[0], 19.2); assert.notEqual(b.headers.etag, a.headers.etag);
  la.v = [19.23, 7.14, 5.02]; clock.now += 60_000;
  const c = await d.get('/api/ci/runs', { 'if-none-match': b.headers.etag });
  assert.equal(c.status, 304, 'the same load at 1 decimal is no change');
});

// ---- DCI-T33..T36 security review findings ------------------------------------------------------

test('DCI-T33 secrets in record text are hidden on both listeners; the public run answer drops command, cwd, host, pid and session', async (t) => {
  const dir = ciHome(t);
  const id = 'gate-20261208-160000-50020'; mkdirSync(join(dir, 'runs', id));
  const rec = JSON.parse(readFileSync(join(dir, 'runs', SECRETS, 'run.json'), 'utf8'));
  Object.assign(rec, { id, name: `deploy --token=ghp_${'a'.repeat(36)}`,
    command: 'curl -H "Authorization: Bearer plantedbearerB1xyz0123456789" https://u:plantedurlpass@git.example.com/x',
    note: 'password=plantednotepw', starter: { ...rec.starter, via: 'agent', session: '0b6c1d2e-1111-4222-8333-944455556666' } });
  rec.jobs[0].steps[0].name = 'session eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJwbGFudGVkQjEifQ.cGxhbnRlZEIxc2ln';
  rec.jobs[0].steps[1] = { ...rec.jobs[0].steps[1], state: 'failed', exit: 1, why: 'aws_secret_access_key=wJalrXUtnFEMI/K7MDENG/bPxRfiCYPLANTEDB1' };
  writeFileSync(join(dir, 'runs', id, 'run.json'), JSON.stringify(rec)); writeFileSync(join(dir, 'runs', id, 'log.txt'), 'x\n');
  const SEEN = /ghp_aaaa|aaaaaaaaaa|plantedbearerB1|plantedurlpass|plantednotepw|eyJzdWIiOiJwbGFudGVkQjEifQ|cGxhbnRlZEIxc2ln|wJalrXUtnFEMI|PLANTEDB1/;
  const local = await localDesk(t, dir); const pub = await publicDesk(t, dir);
  for (const [name, d] of [['local', local], ['public', pub]]) {
    const run = await d.get(`/api/ci/runs/${id}`); const list = await d.get('/api/ci/runs');
    assert.equal(run.status, 200); assert.equal(list.status, 200);
    assert.doesNotMatch(run.text, SEEN, `${name} run answer`); assert.doesNotMatch(list.text, SEEN, `${name} list answer`);
  }
  const body = (await pub.get(`/api/ci/runs/${id}`)).body;
  for (const k of ['command', 'cwd', 'host', 'pid']) assert.ok(!(k in body), `public run answer has no ${k}`);
  assert.ok(!body.starter || !('session' in body.starter), 'public run answer has no starter.session');
  const row = (await pub.get('/api/ci/runs')).body.runs.find((r) => r.id === id);
  for (const k of ['command', 'cwd', 'host', 'pid']) assert.ok(!(k in row), `public list row has no ${k}`);
  assert.ok(!row.starter || !('session' in row.starter), 'public list row has no starter.session');
  assert.ok('command' in (await local.get(`/api/ci/runs/${id}`)).body, 'the local listener keeps the command (redacted)');
});

test('DCI-T34 a 300 KB and an 8 MB line of repeated eyJ: tail and download each answer in under 2000 ms', { timeout: 60_000 }, async (t) => {
  const dir = ciHome(t); const d = await localDesk(t, dir);
  for (const n of [300 * 1024, 8 * 1024 * 1024]) {
    writeFileSync(fileOf(dir, SECRETS), `${'eyJ'.repeat(Math.ceil(n / 3))}\nthe end\n`);
    for (const p of [logUrl(SECRETS, 'run', '&from=0'), logUrl(SECRETS, 'run', '&tail=1'), `/api/ci/runs/${SECRETS}/log/download?job=run`]) {
      const t0 = performance.now(); const r = await d.get(p); const ms = performance.now() - t0;
      assert.equal(r.status, 200, p);
      assert.ok(ms < 2000, `${n} bytes, ${p}: ${Math.round(ms)} ms`);
    }
  }
});

test('DCI-T35 a 30 MB download dropped after its first chunk, 5 times: every handler settles and no file stays open', { timeout: 60_000 }, async (t) => {
  const dir = ciHome(t);
  writeFileSync(fileOf(dir, SECRETS), `${'x'.repeat(99)}\n`.repeat(300_000)); // 30 MB
  const d = await localDesk(t, dir);
  const fds = () => readdirSync('/proc/self/fd').length;
  const settle = async (want) => { for (let i = 0; i < 40 && fds() !== want; i++) await new Promise((r) => setTimeout(r, 100)); return fds(); };
  await new Promise((r) => setTimeout(r, 200));
  const start = fds();
  for (let i = 0; i < 5; i++) {
    await new Promise((ok, no) => {
      const req = httpGet({ host: '127.0.0.1', port: d.port, path: `/api/ci/runs/${SECRETS}/log/download?job=run`, agent: false, headers: { 'x-desk-user': 'manager' } }, (res) => {
        assert.equal(res.statusCode, 200);
        res.once('data', () => { req.destroy(); ok(); });
      });
      req.on('error', (e) => (e.code === 'ECONNRESET' ? ok() : no(e)));
    });
  }
  assert.equal(await settle(start), start, 'open fds back to the start value');
  const after = await d.get(`/api/ci/runs/${SECRETS}?x=1`); assert.equal(after.status, 200, 'the server still answers');
});

test('DCI-T36 more token families and URL forms are hidden in tail and download', async (t) => {
  const dir = ciHome(t);
  writeFileSync(fileOf(dir, SECRETS), ['redis://:plantedredispw@cache.example.com:6379', 'aws_secret_access_key wJalrXUtnFEMI/K7MDENG/bPxRfiCYPLANTEDB4',
    `npm token npm_PLANTEDnpm${'0'.repeat(30)}`, 'slack xoxb-1234567890-1234567890-plantedslackB4', `pat github_pat_11PLANTEDB4_${'g'.repeat(59)}`,
    'gitlab glpat-plantedgitlabB4xyz', 'clone https://plantedusertokenB4@git.example.com/org/repo.git', 'the end', ''].join('\n'));
  const SEEN = /plantedredispw|wJalrXUtnFEMI|PLANTEDB4|PLANTEDnpm|plantedslackB4|ggggggggggg|plantedgitlabB4|plantedusertokenB4/;
  const d = await localDesk(t, dir);
  const tail = await d.ok(logUrl(SECRETS, 'run', '&from=0'));
  assert.doesNotMatch(tail.text, SEEN, tail.text);
  const dl = await d.get(`/api/ci/runs/${SECRETS}/log/download?job=run`);
  assert.equal(dl.status, 200); assert.doesNotMatch(dl.text, SEEN, dl.text);
  assert.match(dl.text, /cache\.example\.com/); assert.match(dl.text, /git\.example\.com\/org\/repo\.git/); assert.match(dl.text, /the end/);
});

// ---- DCI-T37..T39 code review findings (live tail window, scan scope) and the list's days ------

test('DCI-T37 live tail: a running job\'s unfinished line is held back until its newline, so half a token never goes out', async (t) => {
  const dir = ciHome(t); const file = fileOf(dir, LIVE);
  writeFileSync(file, 'step one ok\n');
  const d = await localDesk(t, dir);
  let at = (await d.ok(logUrl(LIVE, 'run', '&from=0'))).to;
  assert.equal(at, Buffer.byteLength('step one ok\n'));
  const cases = [['push with ghp_ABCDEFGHIJ', 'KLMNOPQRSTUVWXYZ0123 done', /ghp_|ABCDEFGHIJ/],
    ['token eyJhbGciOiJIUzI1NiJ9', '.eyJzdWIiOiJ4In0.c2lnbmF0dXJl used', /eyJ|hbGciOiJIUzI1NiJ9/],
    ['key sk-abcdefghij', 'klmnopqrstuvwxyz done', /sk-|abcdefghij/],
    ['auth Bearer abcdefgh', 'ijklmnopqrstu done', /abcdefgh/]];
  for (const [half, rest, seen] of cases) {
    appendFileSync(file, half);
    for (let i = 0; i < 2; i++) {
      const r = await d.ok(logUrl(LIVE, 'run', `&from=${at}`));
      assert.deepEqual([r.text, r.to], ['', at], `${half}: an unfinished line of a running job is not served yet`);
    }
    appendFileSync(file, `${rest}\n`);
    const r = await d.ok(logUrl(LIVE, 'run', `&from=${at}`));
    assert.doesNotMatch(r.text, seen, r.text); assert.match(r.text, /\[hidden\]/, half);
    assert.equal(r.to, statSync(file).size); at = r.to;
  }
});

test('DCI-T37 (N1) a running job\'s cut multi-byte character is never served as a replacement char; a finished job\'s last line with no newline is', async (t) => {
  const dir = ciHome(t); const file = fileOf(dir, LIVE);
  writeFileSync(file, Buffer.concat([Buffer.from('x\n'), Buffer.from('日').subarray(0, 2)]));
  const d = await localDesk(t, dir);
  const r = await d.ok(logUrl(LIVE, 'run', '&from=2'));
  assert.ok(!r.text.includes('�')); assert.deepEqual([r.text, r.to], ['', 2]);
  writeFileSync(fileOf(dir, SECRETS), 'a\nlast line with no newline');
  const done = await d.ok(logUrl(SECRETS, 'run', '&from=2'));
  assert.deepEqual([done.text, done.eof], ['last line with no newline', true]);
});

// Every path the collector touches through node:fs (and statFile), and the bytes it reads per path.
function spyFs(t) {
  const touched = []; const bytes = new Map(); const fdPath = new Map();
  const orig = { openSync: fs.openSync, readSync: fs.readSync, readFileSync: fs.readFileSync, statSync: fs.statSync, lstatSync: fs.lstatSync };
  const add = (p, n) => bytes.set(String(p), (bytes.get(String(p)) ?? 0) + n);
  fs.openSync = function (p, ...a) { const fd = orig.openSync.call(this, p, ...a); touched.push(String(p)); fdPath.set(fd, String(p)); return fd; };
  fs.readSync = function (fd, ...a) { const n = orig.readSync.call(this, fd, ...a); if (fdPath.has(fd)) add(fdPath.get(fd), n); return n; };
  fs.readFileSync = function (p, ...a) { const v = orig.readFileSync.call(this, p, ...a); touched.push(String(p)); add(p, v.length); return v; };
  fs.statSync = function (p, ...a) { touched.push(String(p)); return orig.statSync.call(this, p, ...a); };
  fs.lstatSync = function (p, ...a) { touched.push(String(p)); return orig.lstatSync.call(this, p, ...a); };
  syncBuiltinESMExports();
  const restore = () => { Object.assign(fs, orig); syncBuiltinESMExports(); };
  t.after(restore);
  return { touched, bytes, restore };
}

test('DCI-T38 a replay report older than `days` never has its job logs opened or statted', async (t) => {
  const dir = ciHome(t);
  const old = '20261101-120000';
  {
    const o = JSON.parse(readFileSync(join(dir, RA, `${RED}.json`), 'utf8'));
    Object.assign(o, { stamp: old, startedAt: '2026-11-01T06:30:00.000Z', endedAt: '2026-11-01T10:30:00.000Z' });
    writeFileSync(join(dir, RA, `replay-${old}.json`), JSON.stringify(o));
    cpSync(join(dir, RA, RED), join(dir, RA, `replay-${old}`), { recursive: true });
  }
  const spy = spyFs(t); const statted = [];
  const { openCi } = await import('../src/ci.mjs');
  const ci = openCi(ciBlock(dir), { home: dir, now: () => NOW, procRoot: join(dir, 'proc'), tickets: () => [], statFile: (p) => { statted.push(String(p)); return statSync(p); } });
  const port = await listen(t, createDeskServer(openStore(':memory:', CONFIG), { ci }));
  const l = await raw(port, '/api/ci/runs', { 'x-desk-user': 'manager' });
  spy.restore();
  assert.equal(l.status, 200);
  assert.ok(!l.body.runs.some((r) => r.id === `replay-${old}`), 'outside 14 days');
  const opened = [...spy.touched, ...statted].filter((p) => p.includes(`replay-${old}/`));
  assert.deepEqual(opened, [], 'no job log of an out-of-window run is touched');
});

test('DCI-T38 a growing running log is scanned on from where the last scan stopped, not re-read whole', async (t) => {
  const dir = ciHome(t); const clock = { now: NOW };
  const file = join(dir, RA, 'replay-20261208-091500/test-shard-1-4.log');
  appendFileSync(file, `${' ✓ a vitest line that keeps the open step busy\n'.repeat(40_000)}`); // ~2 MB inside the open vitest step
  const { openCi } = await import('../src/ci.mjs');
  const ci = openCi(ciBlock(dir), { home: dir, now: () => clock.now, procRoot: join(dir, 'proc'), tickets: () => [] });
  const port = await listen(t, createDeskServer(openStore(':memory:', CONFIG), { ci }));
  const get = (p) => raw(port, p, { 'x-desk-user': 'manager' });
  assert.equal((await get('/api/ci/runs')).status, 200); // first scan reads it once
  appendFileSync(file, ' ✓ one more line\n');
  clock.now += 6000;
  const spy = spyFs(t);
  const l = await get('/api/ci/runs');
  const rec = await get('/api/ci/runs/replay-20261208-091500');
  spy.restore();
  assert.equal(l.status, 200); assert.equal(rec.status, 200);
  const read = [...spy.bytes].filter(([p]) => p.endsWith('replay-20261208-091500/test-shard-1-4.log')).reduce((n, [, b]) => n + b, 0);
  assert.ok(read < 256 * 1024, `rescan read ${read} bytes of a ${statSync(file).size}-byte log`);
  const j = rec.body.jobs.find((x) => x.key === 'test-shard-1-4');
  assert.equal(j.steps.at(-1).state, 'running', 'the open step is still found');
});

test('DCI-T39 the list answer carries `days`: the configured ci.days, 14 when unset', async (t) => {
  const dir = ciHome(t);
  assert.equal((await (await localDesk(t, dir)).ok('/api/ci/runs')).days, 14);
  assert.equal((await (await localDesk(t, dir, { config: { days: 30 } })).ok('/api/ci/runs')).days, 30);
});

// ---- DCI-T40..T45 round 3 review findings ----------------------------------------------------------

test('DCI-T40 (T34 case) 1 MB lines of `://` and of `://x:`: tail and download each answer in under 2000 ms', { timeout: 120_000 }, async (t) => {
  const dir = ciHome(t); const d = await localDesk(t, dir);
  for (const [name, line] of [['://', '://'.repeat(Math.ceil(1024 * 1024 / 3))], ['://x:', '://x:'.repeat(Math.ceil(1024 * 1024 / 5))]]) {
    writeFileSync(fileOf(dir, SECRETS), `${line}\nthe end\n`);
    for (const p of [logUrl(SECRETS, 'run', '&from=0'), logUrl(SECRETS, 'run', '&tail=1'), `/api/ci/runs/${SECRETS}/log/download?job=run`]) {
      const t0 = performance.now(); const r = await d.get(p); const ms = performance.now() - t0;
      assert.equal(r.status, 200, p); assert.ok(ms < 2000, `${name} x 1 MB, ${p}: ${Math.round(ms)} ms`);
    }
  }
});

test('DCI-T41 a read error after the download headers went out destroys that response and never crashes the server', async (t) => {
  const dir = ciHome(t);
  const rejections = []; const onRej = (e) => rejections.push(e); process.on('unhandledRejection', onRej); t.after(() => process.off('unhandledRejection', onRej));
  // A log handle whose reads fail (a directory fd: EISDIR) once the 200 and its headers are sent.
  const fd = openSync(dir, 'r'); // the server's download closes it (never closed here: a reused fd number is someone else's)
  const real = await makeCi(dir);
  const ci = Object.create(real);
  ci.openLog = async (id, key) => (id === SECRETS ? { fd, size: 100, key: 'run', name: 'run', running: false } : real.openLog(id, key));
  const d = await localDesk(t, dir, { ci });
  const got = await new Promise((ok) => {
    const req = httpGet({ host: '127.0.0.1', port: d.port, path: `/api/ci/runs/${SECRETS}/log/download?job=run`, agent: false, headers: { 'x-desk-user': 'manager' } }, (res) => {
      res.on('data', () => {}); res.on('error', () => ok({ status: res.statusCode, complete: false }));
      res.on('close', () => ok({ status: res.statusCode, complete: res.complete }));
    });
    req.on('error', () => ok({ status: 0, complete: false }));
  });
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(got.complete, false, 'a failed download is cut off, never ended as if whole');
  assert.deepEqual(rejections, [], 'no unhandled rejection');
  assert.equal((await d.get('/api/ci/runs')).status, 200, 'the server still answers');
});

test('DCI-T42 a download of a running log leaves out its unfinished last line, like the tail hold', async (t) => {
  const dir = ciHome(t);
  writeFileSync(fileOf(dir, LIVE), 'line one\nline two\nhalf a line with ghp_ABCDEFGHIJ');
  const d = await localDesk(t, dir);
  const one = await d.get(`/api/ci/runs/${LIVE}/log/download?job=run`);
  assert.equal(one.status, 200); assert.equal(one.text, 'line one\nline two\n');
  const all = await d.get(`/api/ci/runs/${LIVE}/log/download`);
  assert.equal(all.status, 200); assert.doesNotMatch(all.text, /half a line|ghp_/); assert.match(all.text, /line two\n/);
});

test('DCI-T43 a filtered list answer\'s ETag covers the running and queued counts: a run that starts is a change', async (t) => {
  const dir = ciHome(t); const clock = { now: NOW };
  const d = await localDesk(t, dir, { clock });
  const a = await d.get('/api/ci/runs?state=failed');
  assert.equal(a.status, 200); assert.ok(a.headers.etag);
  // gate-...-50002 was "runner died"; its pid comes back with the same start time: it runs again
  mkdirSync(join(dir, 'proc/50002'));
  writeFileSync(join(dir, 'proc/50002/stat'), readFileSync(join(dir, 'proc/50001/stat'), 'utf8').replaceAll('50001', '50002').replace('700000001', '700000002'));
  clock.now += 6000;
  const b = await d.get('/api/ci/runs?state=failed', { 'if-none-match': a.headers.etag });
  assert.equal(b.status, 200, 'Running n changed: a 304 would freeze it');
  assert.equal(b.body.running, a.body.running + 1);
});

test('DCI-T44 past 2000 run folders the newest runs by time survive, whatever their names sort to', { timeout: 120_000 }, async (t) => {
  const dir = ciHome(t);
  const base = JSON.parse(readFileSync(join(dir, 'runs/prepush-20261208-091500-50100/run.json'), 'utf8'));
  const old = new Date(NOW - 9 * 86400_000);
  for (let i = 0; i < 2000; i++) {
    const id = `prepush-20261130-000000-${60000 + i}`; const f = join(dir, 'runs', id); mkdirSync(f);
    writeFileSync(join(f, 'run.json'), JSON.stringify({ ...base, id, pid: 60000 + i, startedAt: '2026-11-30T00:00:00.000Z', endedAt: '2026-11-30T00:01:00.000Z' }));
    utimesSync(join(f, 'run.json'), old, old); utimesSync(f, old, old);
  }
  const newest = 'gate-20261208-235900-50999'; const f = join(dir, 'runs', newest); mkdirSync(f);
  writeFileSync(join(f, 'run.json'), JSON.stringify({ ...base, id: newest, kind: 'gate', pid: 50999, startedAt: '2026-12-08T18:29:00.000Z', endedAt: '2026-12-08T18:30:00.000Z' }));
  writeFileSync(join(f, 'log.txt'), 'x\n');
  const l = await (await localDesk(t, dir)).ok('/api/ci/runs?days=90&limit=500&kind=gate');
  assert.ok(l.runs.some((r) => r.id === newest), 'the newest gate run is listed');
});

test('DCI-T45 passwords given as argv flags are hidden in tail and download', async (t) => {
  const dir = ciHome(t);
  writeFileSync(fileOf(dir, SECRETS), ['curl -u admin:plantedcurlpw https://api.example.com/x', 'sshpass -p plantedsshpw ssh deploy@host.example.com',
    'docker login -u me -p planteddockerpw registry.example.com', 'redis-cli -a plantedredispw2 ping', 'mysql -uroot -pplantedmysqlpw appdb', 'the end', ''].join('\n'));
  const SEEN = /plantedcurlpw|plantedsshpw|planteddockerpw|plantedredispw2|plantedmysqlpw/;
  const d = await localDesk(t, dir);
  const tail = await d.ok(logUrl(SECRETS, 'run', '&from=0'));
  assert.doesNotMatch(tail.text, SEEN, tail.text);
  const dl = await d.get(`/api/ci/runs/${SECRETS}/log/download?job=run`);
  assert.equal(dl.status, 200); assert.doesNotMatch(dl.text, SEEN, dl.text);
  assert.match(dl.text, /registry\.example\.com/); assert.match(dl.text, /the end/);
});

// ---- DCI-T46..T48 adversarial re-attack findings --------------------------------------------------

const MB8 = 8 * 1024 * 1024;
for (const [name, mid] of [['API_KEY =value', 'API_KEY =plantedPieceA0123456789'], ['password value', 'password plantedPieceB0123456789'],
  ['Bearer value', 'Bearer plantedPieceC0123456789xyz'], ['--password value', '--password plantedPieceD0123456789']]) {
  test(`DCI-T46 download: "${name}" with the key ending one 8 MB read piece and the value starting the next stays hidden`, { timeout: 120_000 }, async (t) => {
    const dir = ciHome(t);
    const sp = mid.lastIndexOf(' ') + 1; const value = mid.slice(sp); const lead = mid.slice(0, sp);
    writeFileSync(fileOf(dir, SECRETS), `${'a'.repeat(MB8 - 200)} ${lead}${value}${'v'.repeat(200_000)}\nnext\n`);
    const r = await (await localDesk(t, dir)).get(`/api/ci/runs/${SECRETS}/log/download?job=run`);
    assert.equal(r.status, 200);
    assert.ok(!r.text.includes('plantedPiece'), `${name}: value shown`);
    assert.equal((r.text.match(/v/g) ?? []).length, 0, `${name}: the rest of the line is hidden too`);
    assert.match(r.text, /next\n$/);
  });
}

const P = { cmd: 'plantedCmdTok0123', note: 'plantedNoteTok0123', name: 'plantedNameTok0123', cwd: 'plantedCwd0123', repo: 'plantedRepoTok0123', branch: 'plantedBranchTok0123',
  host: 'plantedHost0123', user: 'plantedUserTok0123', agent: 'plantedAgentTok0123', session: 'plantedSession0123', jname: 'plantedJobNameTok0123', jgroup: 'plantedGroupTok0123',
  jwhy: 'plantedJobWhyTok0123', jnote: 'plantedJobNoteTok0123', sname: 'plantedStepNameTok0123', swhy: 'plantedStepWhyTok0123', jlog: 'plantedLogTok0123',
  ghpKey: `ghp_${'K'.repeat(36)}`, ghpName80: `ghp_${'N'.repeat(36)}`, rbranch: 'plantedReplayBranch0123', rjob: `ghp_${'J'.repeat(36)}`, rstep: 'plantedReplayStep0123',
  rskip: 'plantedReplaySkip0123', rwhy: 'plantedReplayWhy0123', nstep: 'plantedNightlyStep0123', nstep2: 'plantedNightlyBearer0123456789' };
// Secrets in every text field a run can carry, across the three sources (from the checker's attack2 B4).
function plantEverywhere(dir) {
  const id = 'gate-20261208-160000-50020'; mkdirSync(join(dir, 'runs', id));
  const rj = JSON.parse(readFileSync(join(dir, 'runs', SECRETS, 'run.json'), 'utf8'));
  Object.assign(rj, { id, name: `x token=${P.name}`, command: `deploy --token ${P.cmd}`, note: `password: ${P.note}`, cwd: `/srv/API_KEY=${P.cwd}`,
    repo: `repo token=${P.repo}`, branch: `feature/secret=${P.branch}`, host: `host token=${P.host}`,
    starter: { via: 'shell', user: `u token=${P.user}`, agent: `a token=${P.agent}`, session: P.session, ticket: null } });
  rj.jobs = [{ key: 'run', name: `job token=${P.jname}`, group: `g token=${P.jgroup}`, state: 'failed', why: `why token=${P.jwhy}`, note: `note token=${P.jnote}`, log: 'log.txt',
    steps: [{ name: `step token=${P.sname}`, state: 'failed', why: `token=${P.swhy}` }] },
  { name: `curl Bearer ${P.ghpKey}`, state: 'passed', log: `API_KEY=${P.jlog}.log`, steps: [] }];
  writeFileSync(join(dir, 'runs', id, 'run.json'), JSON.stringify(rj)); writeFileSync(join(dir, 'runs', id, 'log.txt'), 'x\n');
  const id2 = 'gate-20261208-161000-50020'; mkdirSync(join(dir, 'runs', id2)); // named by its command, cut at 80 chars
  writeFileSync(join(dir, 'runs', id2, 'run.json'), JSON.stringify({ ...rj, id: id2, name: undefined, command: `${'x'.repeat(60)} ${P.ghpName80} more`, jobs: undefined }));
  writeFileSync(join(dir, 'runs', id2, 'log.txt'), 'x\n');
  const rp = JSON.parse(readFileSync(join(dir, RA, 'replay-20261206-101500.json'), 'utf8'));
  rp.branch = `b token=${P.rbranch}`; rp.jobs[0].job = `deploy ${P.rjob}`; rp.jobs[0].why = `token=${P.rwhy}`;
  rp.jobs[0].steps = [{ index: 0, name: null, command: `curl --password ${P.rstep}\nsecond line`, exit: 0 }, { index: 1, name: null, command: 'x', exit: 1, skipped: `password=${P.rskip}` }];
  writeFileSync(join(dir, RA, 'replay-20261206-101500.json'), JSON.stringify(rp));
  const nf = join(dir, 'nightly', 'dev-nightly-20261208-0900.log');
  writeFileSync(nf, `dev = ${'a'.repeat(40)}\n== deploy --token ${P.nstep} (09:00:01)\nhi\n== curl -H Bearer ${P.nstep2} (09:00:05)\n== done (09:00:09)\n`);
  const old = new Date(NOW - 3 * 3600_000); utimesSync(nf, old, old);
}
const strings = (v, path, out) => {
  if (Array.isArray(v)) v.forEach((x, i) => strings(x, `${path}[${i}]`, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { out.keys.push(`${path}.${k}`); strings(x, `${path}.${k}`, out); }
  else if (typeof v === 'string') out.text.push([path, v]);
  return out;
};
for (const mode of ['local', 'public']) {
  test(`DCI-T47 ${mode}: no planted secret in any string of the list or any run answer (keys, stages.fold/jobs, cut names, host, session)`, async (t) => {
    const dir = ciHome(t); plantEverywhere(dir);
    const d = mode === 'public' ? await publicDesk(t, dir, { config: { days: 90 } }) : await localDesk(t, dir, { config: { days: 90 } });
    const list = await d.get('/api/ci/runs?days=90&limit=500'); assert.equal(list.status, 200);
    const ids = list.body.runs.map((r) => r.id);
    for (const id of ['gate-20261208-160000-50020', 'gate-20261208-161000-50020', 'replay-20261206-101500', 'nightly-20261208-0900']) assert.ok(ids.includes(id), id);
    const answers = [['list', list.body]];
    for (const r of list.body.runs) answers.push([r.id, (await d.get(`/api/ci/runs/${r.id}`)).body]);
    const frag = Object.values(P).flatMap((s) => [s.slice(0, 12), s.slice(-12)]).concat(['KKKKKK', 'NNNNNN', 'JJJJJJ']);
    const hits = []; const badKeys = [];
    for (const [where, body] of answers) {
      const acc = strings(body, where, { keys: [], text: [] });
      if (mode === 'public') badKeys.push(...acc.keys.filter((k) => /\.(command|cwd|host|pid|pidStart)$|\.starter\.session$/.test(k)));
      for (const [p, v] of acc.text) for (const f of frag) if (v.includes(f)) hits.push(`${p}=${JSON.stringify(v.slice(0, 90))}`);
    }
    if (mode === 'local') {
      const dl = await d.get('/api/ci/runs/gate-20261208-160000-50020/log/download');
      for (const f of frag) if (dl.text.includes(f) || String(dl.headers['content-disposition']).includes(f)) hits.push(`download all: ${f}`);
    }
    assert.deepEqual(badKeys, []); assert.deepEqual([...new Set(hits)], []);
  });
}

test('DCI-T48 a running job tailed through a tiny window never serves a window that cuts a word (a token still being written)', async (t) => {
  const dir = ciHome(t); const file = fileOf(dir, LIVE);
  for (const tailBytes of [8, 16]) {
    writeFileSync(file, `x ghp_${'Q'.repeat(18)}`); // the token is still being written: no newline, longer than the window
    const d = await localDesk(t, dir, { config: { tailBytes } });
    let from = 0; let text = '';
    for (let i = 0; i < 20; i++) { const r = await d.ok(logUrl(LIVE, 'run', `&from=${from}`)); text += r.text; if (r.to === from) break; from = r.to; }
    appendFileSync(file, `${'Q'.repeat(18)} done\n`);
    for (let i = 0; i < 40; i++) { const r = await d.ok(logUrl(LIVE, 'run', `&from=${from}`)); text += r.text; if (r.to === from) break; from = r.to; }
    assert.doesNotMatch(text, /QQQQ|ghp_/, `tailBytes ${tailBytes}: ${JSON.stringify(text)}`);
  }
});

test('DCI-T47 local: a real session uuid still reaches the local run answer (the filter must not over-hide)', async (t) => {
  const run = await (await localDesk(t, ciHome(t))).ok('/api/ci/runs/prepush-20261208-091500-50100');
  const s = run.starter?.session;
  assert.ok(s === '0b6c1d2e-1111-4222-8333-944455556666' || s === '0b6c1d2e', `session shown whole or as its short id: ${s}`);
});

// ---- DCI-T49..T54 round 4 review findings -------------------------------------------------------------

test('DCI-T49 a running job\'s FINISHED line over one window with no space (minified JSON) does not freeze the tail', { timeout: 60_000 }, async (t) => {
  const dir = ciHome(t);
  writeFileSync(fileOf(dir, LIVE), `start\n${'{"a":1,'.repeat(50_000)}\nafter\n`); // 350 KB line, then a newline, then more
  const d = await localDesk(t, dir);
  let from = 0; let text = '';
  for (let i = 0; i < 20 && !text.includes('after'); i++) {
    const r = await d.ok(logUrl(LIVE, 'run', `&from=${from}`));
    text += r.text; if (r.to === from) break; from = r.to;
  }
  assert.match(text, /^start\n/); assert.match(text, /\{"a":1,/); assert.match(text, /after\n$/, 'the poll reaches the line after the long one');
});

test('DCI-T50 URL credentials are hidden when another @ sits far along the line (JSON, a long query)', async (t) => {
  const dir = ciHome(t);
  writeFileSync(fileOf(dir, SECRETS), [`{"url":"https://bob:ghTok3nValue@github.com/o/r", "x":"${'x'.repeat(1400)}", "mail":"a@b.c"}`,
    `git clone https://bob:plantedPw9@host.example.com/x?q=${'a'.repeat(1300)}@y`, 'the end', ''].join('\n'));
  const d = await localDesk(t, dir);
  for (const text of [(await d.ok(logUrl(SECRETS, 'run', '&from=0'))).text, (await d.get(`/api/ci/runs/${SECRETS}/log/download?job=run`)).text]) {
    assert.doesNotMatch(text, /ghTok3nValue|plantedPw9/);
    assert.match(text, /^\{"url":"https:\/\//); assert.match(text, /b\.c"\}\n/); assert.match(text, /git clone https:\/\//); assert.match(text, /the end/);
  }
});

test('DCI-T51 tool flags in every spelling are hidden: path, $( ), bundled -sSu, --user, attached sshpass -p', async (t) => {
  const dir = ciHome(t);
  writeFileSync(fileOf(dir, SECRETS), ['/usr/bin/curl -u a:plantedC1 https://h.example.com/x', 'out=$(curl -u a:plantedC2)', 'curl -sSu admin:plantedC3 https://h.example.com/y',
    'curl --user a:plantedC4 https://h.example.com/z', 'sshpass -pplantedC5 ssh deploy@host.example.com', 'the end', ''].join('\n'));
  const SEEN = /plantedC[1-5]/;
  const d = await localDesk(t, dir);
  for (const text of [(await d.ok(logUrl(SECRETS, 'run', '&from=0'))).text, (await d.get(`/api/ci/runs/${SECRETS}/log/download?job=run`)).text]) {
    assert.doesNotMatch(text, SEEN, text);
    for (const keep of ['https://h.example.com/x', 'https://h.example.com/y', 'https://h.example.com/z', 'ssh deploy@host.example.com', 'the end']) assert.ok(text.includes(keep), keep);
  }
});

test('DCI-T52 a job KEY holding a token (its name clean) never reaches a run or list answer', async (t) => {
  const dir = ciHome(t);
  const id = 'gate-20261208-170000-50020'; mkdirSync(join(dir, 'runs', id));
  const rec = JSON.parse(readFileSync(join(dir, 'runs', SECRETS, 'run.json'), 'utf8'));
  const key = `deploy-ghp_${'T'.repeat(30)}`;
  rec.id = id; rec.jobs = [{ ...rec.jobs[0], key, name: 'deploy', group: 'deploy', log: 'log.txt' }];
  writeFileSync(join(dir, 'runs', id, 'run.json'), JSON.stringify(rec)); writeFileSync(join(dir, 'runs', id, 'log.txt'), 'deploy ok\n');
  for (const d of [await localDesk(t, dir), await publicDesk(t, dir)]) {
    const run = await d.get(`/api/ci/runs/${id}`); const list = await d.get('/api/ci/runs');
    assert.equal(run.status, 200); assert.doesNotMatch(run.text, /ghp_|TTTTTTTT/); assert.doesNotMatch(list.text, /ghp_|TTTTTTTT/);
    assert.equal(run.body.jobs[0].name, 'deploy', 'the clean name stays');
  }
});

test('DCI-T53 an npm scope in a URL path is not a user-only credential: the line stays as written', async (t) => {
  const dir = ciHome(t);
  const line = 'GET https://registry.npmjs.org/@types%2fnode 200 OK';
  writeFileSync(fileOf(dir, SECRETS), `${line}\nthe end\n`);
  const d = await localDesk(t, dir);
  assert.equal((await d.ok(logUrl(SECRETS, 'run', '&from=0'))).text, `${line}\nthe end\n`);
  assert.equal((await d.get(`/api/ci/runs/${SECRETS}/log/download?job=run`)).text, `${line}\nthe end\n`);
});

test('DCI-T54 download: a line over 8 MB cut right after the tool name still hides the attached password (mysql -pX)', { timeout: 120_000 }, async (t) => {
  const dir = ciHome(t);
  writeFileSync(fileOf(dir, SECRETS), `${'a'.repeat(MB8 - 100)} run mysql -u root -pplantedM6${'b'.repeat(200_000)} db\nthe end\n`);
  const r = await (await localDesk(t, dir)).get(`/api/ci/runs/${SECRETS}/log/download?job=run`);
  assert.equal(r.status, 200);
  assert.ok(!r.text.includes('plantedM6'), 'the password after the cut is hidden');
  assert.ok(r.text.includes(' run mysql -u root '), 'the command stays'); assert.match(r.text, / db\nthe end\n$/);
});

// ---- DCI-T55..T56 round 5 findings (final adversarial pass) --------------------------------------------

// The checker's carry2.mjs sweep: a key phrase placed so the 8 MB download piece ends at every byte from before the
// key to just after it, after a fill with spaces and one without; the value must never come out. (` end` after the
// value may be hidden with it: rule 1 hides to the end of the line, DCI-T7; the next line must survive.)
const K8 = 129 * 65536; const VAL5 = 'Zq9SEKRETVALUEabcdefgh1234';
const PHRASES5 = ['API_KEY=', 'API_KEY = ', 'API_KEY: ', 'API_KEY  =  ', 'password ', 'password  ', 'password: ', 'Bearer ', 'Bearer  ', '--password ', '--password  ',
  'token: ', 'token:  ', 'token = ', 'client_secret ', 'npm_token  '];
const FILLS5 = { spaced: (n) => 'y '.repeat(n / 2 + 1).slice(-n), semi: (n) => ';'.repeat(n) };
const leaks5 = (s) => /SEKRET|VALUE|abcdefgh|Zq9S/.test(s);

test('DCI-T55 the same 372 key lines, unsplit, are hidden in tail and download (the baseline the sweep relies on)', async (t) => {
  const dir = ciHome(t); const lines = [];
  for (const fill of Object.values(FILLS5)) for (const p of PHRASES5) for (let off = 0; off <= p.length + 1; off++) lines.push(`${fill(400).slice(-40)}${p}${VAL5} end`);
  assert.equal(lines.length, 372);
  writeFileSync(fileOf(dir, SECRETS), `${lines.join('\n')}\n`);
  const d = await localDesk(t, dir);
  for (const text of [(await d.ok(logUrl(SECRETS, 'run', '&from=0'))).text, (await d.get(`/api/ci/runs/${SECRETS}/log/download?job=run`)).text]) {
    // rule 1 hides a value to the end of its line (plan 7, DCI-T7), so ` end` may go; each line itself stays
    assert.ok(!leaks5(text)); assert.equal((text.match(/\n/g) ?? []).length, 372, 'every line stays a line');
  }
});

// The sweep is sampled to stay fast (each case streams 8 MB, ~0.3 s): one split position per fill and key phrase,
// the first position the checker's full 372-case sweep (carry2.mjs) found leaking for that pair (21 pairs leak),
// else the middle of the phrase; plus four cuts in the whitespace between key and value. The full sweep failed
// 110 of 372 on the pre-fix code; this sample fails 25 of 36 there.
const SWEEP5 = [['spaced', 'API_KEY=', 4], ['spaced', 'API_KEY = ', 8], ['spaced', 'API_KEY: ', 5], ['spaced', 'API_KEY  =  ', 8], ['spaced', 'password ', 5],
  ['spaced', 'password  ', 9], ['spaced', 'password: ', 5], ['spaced', 'Bearer ', 4], ['spaced', 'Bearer  ', 7], ['spaced', '--password ', 6], ['spaced', '--password  ', 6],
  ['spaced', 'token: ', 4], ['spaced', 'token:  ', 4], ['spaced', 'token = ', 6], ['spaced', 'client_secret ', 7], ['spaced', 'npm_token  ', 10],
  ['semi', 'API_KEY=', 4], ['semi', 'API_KEY = ', 5], ['semi', 'API_KEY: ', 5], ['semi', 'API_KEY  =  ', 5], ['semi', 'password ', 1], ['semi', 'password  ', 1],
  ['semi', 'password: ', 1], ['semi', 'Bearer ', 1], ['semi', 'Bearer  ', 1], ['semi', '--password ', 3], ['semi', '--password  ', 3], ['semi', 'token: ', 1],
  ['semi', 'token:  ', 1], ['semi', 'token = ', 1], ['semi', 'client_secret ', 7], ['semi', 'npm_token  ', 4],
  ['semi', 'API_KEY = ', 8], ['semi', 'Bearer  ', 7], ['semi', '--password  ', 11], ['semi', 'client_secret ', 13]];

test('DCI-T55 download of a line over 8 MB: a value never shows, wherever the piece cut falls around its key (36 sampled positions)', { timeout: 300_000 }, async (t) => {
  const dir = ciHome(t); const d = await localDesk(t, dir); const broken = [];
  for (const [fn, p, off] of SWEEP5) {
    writeFileSync(fileOf(dir, SECRETS), `${FILLS5[fn](K8 - off)}${p}${VAL5} end\nnext line\n`);
    const r = await d.get(`/api/ci/runs/${SECRETS}/log/download?job=run`);
    assert.equal(r.status, 200);
    if (leaks5(r.text)) { const i = r.text.search(/SEKRET|VALUE|abcdefgh|Zq9S/); broken.push(`${fn} ${JSON.stringify(p)} off=${off}: ${JSON.stringify(r.text.slice(Math.max(0, i - 30), i + 30))}`); }
    else assert.match(r.text, /\nnext line\n$/, `${fn} ${JSON.stringify(p)} off=${off}: the next line survives`);
  }
  assert.deepEqual(broken, [], `${broken.length} of ${SWEEP5.length} split positions show the value`);
});

test('DCI-T56 a token glued to a word by - or _ is hidden in record fields, replay log names and log lines; normal names stay', async (t) => {
  const dir = ciHome(t); const TOK = `ghp_${'R'.repeat(30)}`;
  const base = JSON.parse(readFileSync(join(dir, 'runs', SECRETS, 'run.json'), 'utf8'));
  for (const [id, repo] of [['gate-20261208-180000-50020', `repo-${TOK}`], ['gate-20261208-180100-50020', 'my-repo']]) {
    mkdirSync(join(dir, 'runs', id)); writeFileSync(join(dir, 'runs', id, 'run.json'), JSON.stringify({ ...base, id, repo })); writeFileSync(join(dir, 'runs', id, 'log.txt'), 'x\n');
  }
  const rp = join(dir, RA, 'replay-20261206-101500.json'); const o = JSON.parse(readFileSync(rp, 'utf8'));
  o.jobs[0].job = `deploy-ghp_${'J'.repeat(30)}`; writeFileSync(rp, JSON.stringify(o));
  writeFileSync(fileOf(dir, SECRETS), [`export x_${TOK} done`, `push origin-${TOK}@github.com/org/repo.git`, 'the end', ''].join('\n'));
  for (const d of [await localDesk(t, dir), await publicDesk(t, dir)]) {
    const list = await d.get('/api/ci/runs?days=90&limit=500'); assert.equal(list.status, 200);
    const texts = [list.text]; for (const id of ['gate-20261208-180000-50020', 'replay-20261206-101500']) texts.push((await d.get(`/api/ci/runs/${id}`)).text);
    for (const x of texts) assert.doesNotMatch(x, /RRRRRRRR|JJJJJJJJ/);
    assert.equal(list.body.runs.find((r) => r.id === 'gate-20261208-180100-50020').repo, 'my-repo');
    assert.equal(list.body.runs.find((r) => r.id === 'prepush-20261208-091500-50100').repo, 'AC_ERP');
  }
  const d = await localDesk(t, dir);
  for (const text of [(await d.ok(logUrl(SECRETS, 'run', '&from=0'))).text, (await d.get(`/api/ci/runs/${SECRETS}/log/download?job=run`)).text]) {
    assert.doesNotMatch(text, /RRRRRRRR/); assert.match(text, /export /); assert.match(text, /github\.com\/org\/repo\.git/); assert.match(text, /the end/);
  }
});

// ---- DCI-T57..T58 round 5 additions from the round-4 attack ------------------------------------------

const R4_LEAKS = [ // [line, secret that must not show, text that must stay]
  ['clone https://S3cret/E7tok+x=@github.com/o/r', 'E7tok', 'github.com/o/r'],
  ['curl -pu admin:S3cretA8 https://h.example.com/a', 'S3cretA8', 'https://h.example.com/a'],
  ['curl -au admin:S3cretA9 https://h.example.com/b', 'S3cretA9', 'https://h.example.com/b'],
  ['curl -fsSLpu admin:S3cretB1 https://h.example.com/c', 'S3cretB1', 'https://h.example.com/c'],
  ['curl -u "admin:my S3cretA5" https://h.example.com/d', 'S3cretA5', 'https://h.example.com/d'],
  ['curl --user "admin:my S3cretA4" https://h.example.com/e', 'S3cretA4', 'https://h.example.com/e'],
  ['sshpass -p "my S3cretC3" ssh deploy@h.example.com', 'S3cretC3', 'ssh deploy@h.example.com'],
  ['curl -U proxy:S3cretB2 -x http://p.example.com https://h.example.com/f', 'S3cretB2', 'https://h.example.com/f'],
  ['curl --proxy-user proxy:S3cretB3 https://h.example.com/g', 'S3cretB3', 'https://h.example.com/g'],
  ['MYSQL_PWD=S3cretC4 mysql -u root appdb', 'S3cretC4', 'mysql -u root appdb'],
  ['mysqldump -u root -pS3cretC5 appdb', 'S3cretC5', 'appdb'],
  ['mysqladmin -u root -pS3cretC6 ping', 'S3cretC6', 'ping'],
  ['mariadb -u root -pS3cretC7 appdb', 'S3cretC7', 'appdb'],
  ['docker login -u me -pS3cretD6 registry.example.com', 'S3cretD6', 'registry.example.com'],
  ['redis-cli --pass S3cretD9 ping', 'S3cretD9', 'ping'],
  ['REDISCLI_AUTH=S3cretE1 redis-cli ping', 'S3cretE1', 'redis-cli ping'],
];
const R4_KEEP = [ // lines that must come back exactly as written
  'node app --user alice', 'docker run --user=1000:1000 img', 'open http://localhost:5173/@fs/home/x/a.ts', 'GET http://localhost:4873/@types/node 200'];

test('DCI-T57 round-4 attack leaks are hidden in tail and download, and the rest of each line stays', async (t) => {
  const dir = ciHome(t);
  writeFileSync(fileOf(dir, SECRETS), `${R4_LEAKS.map(([l]) => l).join('\n')}\nthe end\n`);
  const d = await localDesk(t, dir);
  for (const [where, text] of [['tail', (await d.ok(logUrl(SECRETS, 'run', '&from=0'))).text], ['download', (await d.get(`/api/ci/runs/${SECRETS}/log/download?job=run`)).text]]) {
    const lines = text.split('\n'); const shown = []; const lost = [];
    R4_LEAKS.forEach(([line, secret, keep], i) => { if (lines[i].includes(secret)) shown.push(line); if (!lines[i].includes(keep)) lost.push(`${line} -> ${lines[i]}`); });
    assert.deepEqual(shown, [], `${where}: secret shown`); assert.deepEqual(lost, [], `${where}: non-secret text lost`);
    assert.match(text, /the end\n$/);
  }
});

test('DCI-T58 no over-hiding: --user outside curl/wget and a host before `/@` stay readable', async (t) => {
  const dir = ciHome(t);
  writeFileSync(fileOf(dir, SECRETS), `${R4_KEEP.join('\n')}\n`);
  const d = await localDesk(t, dir);
  assert.equal((await d.ok(logUrl(SECRETS, 'run', '&from=0'))).text, `${R4_KEEP.join('\n')}\n`);
  assert.equal((await d.get(`/api/ci/runs/${SECRETS}/log/download?job=run`)).text, `${R4_KEEP.join('\n')}\n`);
});

// ---- DCI-T61..T70 T-0114 W1: timings on the list, the shown log name, redaction round 6 ----------------------
// T-0114: manager follow-up filed from the T-0112 review rounds; not an owner ask. Lead ruling 12-14: "redaction errs
// on hiding more". [sev:low] T61, T62; [sev:high] T63..T70. Mutation per ID (an inverse Edit, then back):
//   T61: leave `timings` off the list answer, or out of its ETag (red).
//   T62: show the disk log file name in `log` again (red).
//   T63: read back only 64 KB and treat that point as a line start (a flag or key before it is not seen, red).
//   T64: cut the 8 MB download piece without carrying the tool name over (pin, green today; red if the carry drops).
//   T65: hide to the FIRST eligible @ of a userinfo run, or stop looking after 1280 chars (red).
//   T66: match tool names case-sensitively (CURL, SSHPASS, REDIS-CLI shown, red).
//   T67: hide every user-only ssh URL, or none (git@github.com hidden, or a token user shown, red).
//   T68: skip the `sudo -u` value only when no `:` is checked, or never (www-data hidden, or admin:pw shown, red).
//   T69: take `-production` for `-p<password>` (mysql-client -production hidden, red).
//   T70: rebuild the key from the unfiltered name (`reset` in the key, pin goes red).
async function bothTexts(d, id, job, q = '&from=0') {
  const tail = await d.get(logUrl(id, job, q)); assert.equal(tail.status, 200, tail.text.slice(0, 200));
  const dl = await d.get(`/api/ci/runs/${id}/log/download?job=${encodeURIComponent(job)}`); assert.equal(dl.status, 200);
  return { tail: tail.body.text, download: dl.text };
}
// Writes the lines as the SECRETS job log; returns [['tail'|'download', its lines]...].
async function linesOf(t, lines) {
  const dir = ciHome(t); writeFileSync(fileOf(dir, SECRETS), `${lines.join('\n')}\nthe end\n`);
  const d = await localDesk(t, dir); const { tail, download } = await bothTexts(d, SECRETS, 'run');
  for (const [w, x] of [['tail', tail], ['download', download]]) assert.match(x, /the end\n$/, `${w}: the last line survives`);
  return [['tail', tail.split('\n')], ['download', download.split('\n')]];
}

test('DCI-T61 the list answer carries timings from the config (default 10000 / 5000 / 2000), on both listeners, and they change its ETag', async (t) => {
  const dir = ciHome(t); const want = { listMs: 10000, runMs: 5000, tailMs: 2000 };
  const mk = { local: (cfg) => localDesk(t, dir, { config: cfg }), public: (cfg) => publicDesk(t, dir, { config: cfg }) };
  for (const mode of ['local', 'public']) {
    const a = await (await mk[mode]({})).get('/api/ci/runs'); assert.equal(a.status, 200);
    assert.deepEqual(a.body.timings, want, `${mode} default`);
    const b = await (await mk[mode]({ listMs: 3000 })).get('/api/ci/runs');
    assert.deepEqual(b.body.timings, { ...want, listMs: 3000 }, `${mode} listMs 3000`);
    assert.ok(a.headers.etag && b.headers.etag && a.headers.etag !== b.headers.etag, `${mode}: the list ETag differs between the two configs`);
  }
});

test('DCI-T62 the shown `log` is "<key>.log", never the disk file name (a real name in the record stays out of every answer)', async (t) => {
  const dir = ciHome(t);
  const d1 = await localDesk(t, dir);
  const r1 = await d1.ok(`/api/ci/runs/${SECRETS}`);
  assert.equal(r1.jobs[0].log, `${r1.jobs[0].key}.log`, 'a log.txt job answers its key plus .log');
  const id = 'gate-20261208-190000-50020'; mkdirSync(join(dir, 'runs', id));
  const rec = JSON.parse(readFileSync(join(dir, 'runs', SECRETS, 'run.json'), 'utf8'));
  rec.id = id; rec.jobs = [{ ...rec.jobs[0], log: 'build-output-9f3.txt' }];
  writeFileSync(join(dir, 'runs', id, 'run.json'), JSON.stringify(rec)); writeFileSync(join(dir, 'runs', id, 'build-output-9f3.txt'), 'line one\nline two\n');
  const d = await localDesk(t, dir);
  const run = await d.get(`/api/ci/runs/${id}`); const list = await d.get('/api/ci/runs?days=90&limit=500');
  assert.equal(run.status, 200);
  assert.doesNotMatch(run.text, /build-output-9f3/); assert.doesNotMatch(list.text, /build-output-9f3/);
  const k = run.body.jobs[0].key;
  assert.equal(run.body.jobs[0].log, `${k}.log`);
  const both = await bothTexts(d, id, k); assert.equal(both.tail, 'line one\nline two\n'); assert.equal(both.download, 'line one\nline two\n');
  // a job renamed by hideKeys keeps showing "<new key>.log"
  const id3 = 'gate-20261208-190100-50020'; mkdirSync(join(dir, 'runs', id3));
  rec.id = id3; rec.jobs = [{ ...rec.jobs[0], key: `deploy-ghp_${'U'.repeat(36)}`, name: `deploy ghp_${'U'.repeat(36)}`, log: 'log.txt' }];
  writeFileSync(join(dir, 'runs', id3, 'run.json'), JSON.stringify(rec)); writeFileSync(join(dir, 'runs', id3, 'log.txt'), 'x\n');
  const r3 = await (await localDesk(t, dir)).get(`/api/ci/runs/${id3}`); assert.equal(r3.status, 200);
  assert.doesNotMatch(r3.text, /ghp_|UUUUUUUU/); assert.equal(r3.body.jobs[0].log, `${r3.body.jobs[0].key}.log`);
});

test('DCI-T63 tail: a flag or key far before `from` still hides its value (flag 80 KB in, key 80 KB of value, 9 MB line)', { timeout: 120_000 }, async (t) => {
  const dir = ciHome(t); const d = await localDesk(t, dir); const file = fileOf(dir, SECRETS);
  const a1pre = `curl ${'x '.repeat(40000)}`; const a1 = `${a1pre}-u admin:plantedA1 https://h.example.com/x\nthe end\n`;
  writeFileSync(file, a1);
  for (const from of [70000, 75000, a1pre.length - 5]) {
    const r = await d.ok(logUrl(SECRETS, 'run', `&from=${from}`));
    assert.doesNotMatch(r.text, /plantedA1/, `a1 from ${from}`); assert.ok(r.text.includes('https://h.example.com/x'), `a1 from ${from}: the URL stays`);
  }
  writeFileSync(file, `API_KEY=${'v'.repeat(80 * 1024)}plantedA2\nthe end\n`);
  for (const from of [70000, 75000, 3]) {
    const r = await d.ok(logUrl(SECRETS, 'run', `&from=${from}`));
    assert.doesNotMatch(r.text, /plantedA2|vvvvvvvv/, `a2 from ${from}`);
  }
  writeFileSync(file, `${'x'.repeat(9 * 1024 * 1024)} token=plantedA3`);
  const size = statSync(file).size; const t0 = Date.now();
  const r3 = await d.ok(logUrl(SECRETS, 'run', `&from=${size - 200}`)); const ms = Date.now() - t0; console.log(`DCI-T63 a3 answered in ${ms} ms`);
  assert.doesNotMatch(r3.text, /plantedA3|xxxxxxxx/, 'a3: no line start within 8 MB, so the served part is hidden'); assert.ok(ms < 2000, `a3 took ${ms} ms`);
  // control: the DCI-T49 shape (a 350 KB minified line) polled from inside the line still shows its text
  writeFileSync(file, `${'{"a":1,'.repeat(50_000)}\nthe end\n`);
  assert.match((await d.ok(logUrl(SECRETS, 'run', '&from=200000'))).text, /\{"a":1,/);
});

test('DCI-T64 download: the 8 MB piece cut falls inside the word `curl` and the -u password is still hidden (pin, green on live)', { timeout: 120_000 }, async (t) => {
  const dir = ciHome(t);
  // pipeLog reads 64 KB chunks and cuts once the pending line is over 8 MB: after chunk 129, at byte 129 * 65536 = 8454144.
  // With no space in front of the cut it falls at that byte itself, so `(cu` is the last 3 bytes of piece one.
  const cutAt = (Math.floor(MB8 / 65536) + 1) * 65536; assert.equal(cutAt, 8454144);
  const line = `${'x'.repeat(cutAt - 3)}(curl -u admin:plantedB1 https://h.example.com/x)`;
  assert.ok(line.slice(0, cutAt).endsWith('(cu') && line.slice(cutAt).startsWith('rl -u'), 'the cut lands between cu and rl');
  writeFileSync(fileOf(dir, SECRETS), `${line}\nthe end\n`);
  const r = await (await localDesk(t, dir)).get(`/api/ci/runs/${SECRETS}/log/download?job=run`);
  assert.equal(r.status, 200); assert.doesNotMatch(r.text, /plantedB1/); assert.match(r.text, /the end\n$/);
});

test('DCI-T65 URL userinfo: hide to the LAST eligible @, also beyond 1280 chars; controls stay', async (t) => {
  const lines = [`git clone https://${'u'.repeat(1290)}plantedC6@host.example.com/x`,
    `git clone https://${'u'.repeat(700)}:p@ss${'w'.repeat(700)}plantedC7@host.example.com/x`,
    'git clone https://bob:plantedC8@host.example.com/x', `https://h.example.com/p?x=${'a'.repeat(1300)}@y`];
  for (const [w, ls] of await linesOf(t, lines)) {
    assert.doesNotMatch(ls[0], /plantedC6/, `${w} C6`); assert.doesNotMatch(ls[1], /plantedC7|ssw|wwww/, `${w} C7`);
    assert.doesNotMatch(ls[2], /plantedC8/, `${w} C8`); assert.ok(ls[3].includes('h.example.com'), `${w}: the query line keeps its host`);
  }
});

test('DCI-T66 tool names in any case: CURL -u, Curl -u, SSHPASS -p, REDIS-CLI -a are hidden; curl -u control too', async (t) => {
  const lines = ['CURL -u admin:plantedD1 https://h.example.com/x', 'Curl -u admin:plantedD2 https://h.example.com/x', 'SSHPASS -p plantedD3 ssh h', 'REDIS-CLI -a plantedD4',
    'curl -u admin:plantedD5 https://h.example.com/x'];
  for (const [w, ls] of await linesOf(t, lines)) lines.forEach((_, i) => assert.doesNotMatch(ls[i], new RegExp(`plantedD${i + 1}`), `${w} line ${i + 1}: ${ls[i]}`));
});

test('DCI-T67 ssh URL: a user-only `git@` / `deploy@` stays; a user with password, a token or a mixed-case token as user is hidden', async (t) => {
  const tok = `ghp_${'E4'.repeat(18)}`;
  const keep = ['git clone ssh://git@github.com/o/r', 'git clone git+ssh://git@github.com/o/r', 'ssh://deploy@host.example.com/x'];
  const lines = [...keep, 'ssh://git:plantedE1@host.example.com/x', 'https://plantedE2tok@host.example.com/x', 'ssh://PlantedE3MixedCaseUserTok0123456789@h/x', `ssh://${tok}@h/x`];
  for (const [w, ls] of await linesOf(t, lines)) {
    assert.ok(ls[0].includes('ssh://git@github.com'), `${w}: ${ls[0]}`); assert.ok(ls[1].includes('ssh://git@github.com'), `${w}: ${ls[1]}`);
    assert.ok(ls[2].includes('ssh://deploy@host.example.com'), `${w}: ${ls[2]}`);
    assert.doesNotMatch(ls[3], /plantedE1|ssh:\/\/git/, `${w} E1`); assert.doesNotMatch(ls[4], /plantedE2/, `${w} E2`);
    assert.doesNotMatch(ls[5], /PlantedE3/, `${w} E3`); assert.doesNotMatch(ls[6], /ghp_E4E4/, `${w} E4`);
  }
});

test('DCI-T68 `sudo -u <user>` after a curl on the line shows its user; `sudo -u user:pw` and curl -u still hide', async (t) => {
  const lines = ['$(curl -s https://h.example.com/x) sudo -u www-data id', 'curl sudo -u admin:plantedF1 https://h.example.com/x', '$(curl -s https://h.example.com/x) sudo -u deploy:plantedF2 id',
    'curl -u admin:plantedF3 https://h.example.com/x', 'sudo curl -u admin:plantedF4 https://h.example.com/x'];
  for (const [w, ls] of await linesOf(t, lines)) {
    assert.ok(ls[0].includes('-u www-data id'), `${w}: ${ls[0]}`);
    for (let i = 1; i <= 4; i++) assert.doesNotMatch(ls[i], new RegExp(`plantedF${i}`), `${w} line ${i + 1}: ${ls[i]}`);
  }
});

test('DCI-T69 `-production` in an install line stays readable; mysql -p<password> forms are hidden', async (t) => {
  const lines = ['apt-get install mysql-client -production', 'mysql -pplantedG1 db', 'mysqldump -pplantedG2 db', '/usr/bin/mysql -pplantedG3 db'];
  for (const [w, ls] of await linesOf(t, lines)) {
    assert.ok(ls[0].includes('-production'), `${w}: ${ls[0]}`);
    for (let i = 1; i <= 3; i++) assert.doesNotMatch(ls[i], new RegExp(`plantedG${i}`), `${w} line ${i + 1}: ${ls[i]}`);
  }
});

test('DCI-T70 pin: a job named `e2e password reset` is shown as `e2e password [hidden]`, its key is rebuilt and still serves the log (green on live)', async (t) => {
  const dir = ciHome(t); const { jobKey } = await import('../src/ci-schema.mjs'); const { KEY_RE } = await import('../src/ci-schema.mjs');
  const id = 'gate-20261208-200000-50020'; mkdirSync(join(dir, 'runs', id));
  const rec = JSON.parse(readFileSync(join(dir, 'runs', SECRETS, 'run.json'), 'utf8')); const n1 = 'e2e password reset'; const n2 = 'deploy password letters';
  rec.id = id; rec.jobs = [{ ...rec.jobs[0], name: n1, key: jobKey(n1), log: 'log.txt' }, { ...rec.jobs[0], name: n2, key: jobKey(n2), log: 'log2.txt' }];
  writeFileSync(join(dir, 'runs', id, 'run.json'), JSON.stringify(rec)); writeFileSync(join(dir, 'runs', id, 'log.txt'), 'first line\nsecond line\n'); writeFileSync(join(dir, 'runs', id, 'log2.txt'), 'other\n');
  const d = await localDesk(t, dir);
  const run = await d.get(`/api/ci/runs/${id}`); assert.equal(run.status, 200);
  const [j1, j2] = run.body.jobs;
  assert.equal(j1.name, 'e2e password [hidden]'); assert.doesNotMatch(j1.key, /reset/); assert.match(j1.key, KEY_RE); assert.equal(j1.log, `${j1.key}.log`);
  const both = await bothTexts(d, id, j1.key); assert.equal(both.tail, 'first line\nsecond line\n'); assert.equal(both.download, 'first line\nsecond line\n');
  const dl = await d.get(`/api/ci/runs/${id}/log/download?job=${j1.key}`); assert.ok(String(dl.headers['content-disposition']).includes(j1.key));
  const list = await d.get('/api/ci/runs?days=90&limit=500');
  for (const x of [run.text, list.text, dl.headers['content-disposition']]) assert.doesNotMatch(String(x), /letters/);
  assert.ok(j2.name.startsWith('deploy password'));
});

// DCI-T75 [sev:medium] review r1 R1: `sudo` counts as a command word only at a command start; as a plain argument of curl it must not unhide -u.
// Mutation tried (y): old regex (sudo preceded by whitespace or line start) -> case 1 red.
test('DCI-T75 `curl --data sudo -u <key>` hides the key; `sudo -u www-data` after ; && | ` ( or a closed $( ) still shows', async (t) => {
  const lines = ['curl --data sudo -u PlantedApiKeyNoColon https://h.example.com/x', 'curl -s https://h.example.com/x; sudo -u www-data id', 'curl -s https://h.example.com/x && sudo -u www-data id',
    'curl -s https://h.example.com/x | sudo -u www-data id', 'x=`curl -s https://h.example.com/x` sudo -u www-data id', 'curl -s https://h.example.com/x (sudo -u www-data id)'];
  for (const [w, ls] of await linesOf(t, lines)) {
    assert.doesNotMatch(ls[0], /PlantedApiKeyNoColon/, `${w}: ${ls[0]}`);
    for (let i = 1; i < lines.length; i++) assert.ok(ls[i].includes('-u www-data id'), `${w} line ${i + 1}: ${ls[i]}`);
  }
});

// DCI-T76 [sev:low] review r1 L2: the ssh login exception needs a real ssh scheme and a name that is not a 32-char hex token.
// Mutation tried (y): old sshLogin (suffix scheme, hex allowed) -> both planted cases red.
test('DCI-T76 `fakessh://tok@h` and `ssh://<32 hex>@h` are hidden; `ssh://git@h` and `git+ssh://deploy@h` stay', async (t) => {
  const lines = ['fakessh://plantedtokenuser@h.example.com/x', 'ssh://a1b2c3d4e5f60718293a4b5c6d7e8f90@h.example.com/x', 'ssh://git@h.example.com/x', 'git+ssh://deploy@h.example.com/x'];
  for (const [w, ls] of await linesOf(t, lines)) {
    assert.doesNotMatch(ls[0], /plantedtokenuser/, `${w}: ${ls[0]}`); assert.doesNotMatch(ls[1], /a1b2c3d4e5f6/, `${w}: ${ls[1]}`);
    assert.ok(ls[2].includes('ssh://git@'), `${w}: ${ls[2]}`); assert.ok(ls[3].includes('ssh://deploy@'), `${w}: ${ls[3]}`);
  }
});

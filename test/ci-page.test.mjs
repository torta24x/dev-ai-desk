// Seam: public/ci.js createCi({ document, api, now, schedule, storage, location, user }) -> { render, show, hide, destroy },
// driven in the fake DOM with a fake `api` (answers built from plan section 4 shapes and the W0 fixture runs), an injected
// clock and an injected schedule(fn, ms) -> cancel (tagged by ms: 1000 tick, 2000 tail, 5000 run, 10000 list).
// DOM hooks are the test contract sent to the W3 builder: [data-run], [data-state], [data-stage], [data-shard], [data-job],
// [data-step], [data-ci=summary|load], [data-log], line nodes with a data-n attribute, error lines class lerr, a[download].
// DCI-T16 list, DCI-T17 run page, DCI-T18 live tail and the Activity pause.
// Mutations tried (y, one per id, on 4cfd2e3+): T16 run name set by innerHTML -> 2 fail (columns, markup-as-text);
// T17 failed steps not auto-opened -> 1 fail (failed steps open); T18 tail always from=0 -> 1 fail (from=<last to>).
// Later pins (y): seq guard removed -> search newest fails; finished run keeps reloading -> runMs fails; plural always -> 1 error line fails.
// Changed 12-29 (T-0329, owner: "This CI view need to be exactly like GitHub view"): the look of the list and of the run page.
//   T16 columns: nine columns become the five of GitHub's row; the squares of the stages leave the list (they stay on the run page, T17). Holds T-0112 "what is running, what is the name, how long it has been running": icon and word, title and line 2, the ticking duration.
//   T16 filters: the state chips become the Status menu, the kind menu becomes the workflows on the left. Holds the same ask: the rows can be narrowed to what fails or runs.
//   T17 strip: it stands on Summary, so the test opens Summary; every stage, shard and expected mark is checked as before. Holds T-0112 "what are the stages, where exactly are the stages".
//   T17 passed run: "opens nothing by itself" becomes "opens Summary"; still no log is opened or asked. T17 reload: a passed run is known by its Summary, not by a step. Holds T-0112 "what is the detail, what are the components".
//   The made-up server knows state=noskip (the page starts at "All but skipped").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PINNED_SITE } from './fixtures/pins.mjs'; // T-0425: this test holds what OUR desk shows
import { makeDocument } from './fake-dom.mjs';
globalThis.DeskSite = PINNED_SITE; // as index.html does with the board answer of our desk

const doc = makeDocument();
globalThis.document = doc; // overlay.js (pulled in by dual.js for the Activity test) binds to the page it finds
const { createCi } = await import('../public/ci.js');
const { wireCards } = await import('../public/cards.js');

const NOW = Date.parse('2026-12-08T09:16:05Z');
const iso = (msAgo) => new Date(NOW - msAgo).toISOString();
const SHA_RED = '066220ca2a6a397dd9cbee17f796965e9b33a16d';
const SHA_RUN = '6f5fa18e9c2b4d1a8e7f6a5b4c3d2e1f0a9b8c7d';
const sq = (group, state, shards = 0) => ({ group, state, seconds: 60, shards });
const starterAgent = { via: 'agent', user: 'person', session: 'abcd1234-ef56-7890-abcd-ef1234567890', agent: 'builder', ticket: 'T-0112' };
const cron = { via: 'cron', user: null, session: null, agent: null, ticket: null };

// ---- list answer (GET /api/ci/runs) ----
const ROWS = [
  { id: 'replay-20261208-091500', source: 'qserver', kind: 'replay', name: 'ci:replay', repo: 'AC_ERP', branch: 'dev', sha: SHA_RUN, starter: starterAgent,
    state: 'running', startedAt: iso(65e3), endedAt: null, seconds: 65, approx: false, note: null, stamps: { green: false, tried: false },
    stages: [sq('checks', 'passed'), sq('test', 'running', 4), sq('e2e', 'pending', 4)] },
  { id: 'nightly-20261209-0100', source: 'qserver', kind: 'nightly', name: 'dev-nightly', repo: 'AC_ERP', branch: 'dev', sha: null, starter: cron,
    state: 'queued', startedAt: iso(30e3), endedAt: null, seconds: 30, approx: false, note: null, stamps: null, stages: [sq('nightly', 'queued')] },
  { id: 'replay-20261207-232458', source: 'qserver', kind: 'replay', name: 'ci:replay', repo: 'AC_ERP', branch: 'fix/2026-12-05-scan-results', sha: SHA_RED, starter: cron,
    state: 'failed', startedAt: iso(36e6), endedAt: iso(30e6), seconds: 6000, approx: false, note: null, stamps: { green: false, tried: true },
    stages: [sq('checks', 'passed'), sq('test', 'failed', 4), sq('nuke-proof', 'skipped')] },
  { id: 'replay-20261206-101500', source: 'qserver', kind: 'replay', name: 'ci:replay', repo: 'AC_ERP', branch: 'dev', sha: '8af75d218d68e391388b3f4b3360f03355f0c128', starter: cron,
    state: 'passed', startedAt: iso(170e6), endedAt: iso(165e6), seconds: 5000, approx: false, note: null, stamps: { green: true, tried: true }, stages: [sq('checks', 'passed')] },
  { id: 'replay-20261205-140000', source: 'qserver', kind: 'replay', name: 'ci:replay', repo: 'AC_ERP', branch: 'dev', sha: SHA_RED, starter: cron,
    state: 'cancelled', startedAt: iso(240e6), endedAt: iso(239e6), seconds: 1000, approx: false, note: null, stamps: null, stages: [sq('checks', 'passed'), sq('test', 'cancelled', 4)] },
  { id: 'gate-20261208-120500-50021', source: 'qserver', kind: 'other', name: '<img src=x onerror=1>', repo: 'AC_ERP', branch: '"><img src=x onerror=window.__y=1>', sha: null,
    starter: { via: 'shell', user: 'person', session: null, agent: null, ticket: null },
    state: 'failed', startedAt: iso(50e6), endedAt: iso(49e6), seconds: 12, approx: false, note: null, stamps: null, stages: [] },
];
const LIST = { at: new Date(NOW).toISOString(), load: [19.5, 12.1, 10.4], threads: 24, loadLimit: 18, running: 1, queued: 1, skipped: 2, runs: ROWS };

// ---- one failed run (GET /api/ci/runs/<id>) and its job log, cut into step sections by byte offsets ----
const enc = (s) => Buffer.byteLength(s);
const VITEST = [
  '── run   vitest run --shard 4/4',
  ' RUN  v3.2.4 /home/ciuser/x',
  ' ✓ src/b.test.ts (3 tests) 12ms',
  ' FAIL  src/a.test.ts > adds two numbers',
  'AssertionError: expected 2 to equal 3',
  '    at src/a.test.ts:3:5',
  ' Test Files  1 failed | 3 passed (4)',
  '── RED   vitest run --shard 4/4  exit 1 · 30.0s',
].join('\n') + '\n';
const INSTALL = '── run   pnpm install\ninstalled 300 packages\n── ok    pnpm install  exit 0 · 3.1s\n';
const UPLOAD = '── skip  upload-artifact  (a previous step failed)\n';
const TEARDOWN = '── run   teardown\nstopped db\n── ok    teardown  exit 0 · 0.4s\n';
const RED_LOG = '\n══ job test shard 4/4 · 2026-12-07\n' + INSTALL + VITEST + UPLOAD + TEARDOWN;
const at0 = enc('\n══ job test shard 4/4 · 2026-12-07\n');
const offs = []; { let p = at0; for (const s of [INSTALL, VITEST, UPLOAD, TEARDOWN]) { offs.push([p, p + enc(s)]); p += enc(s); } }

const job = (key, name, state, seconds, steps = [], extra = {}) => {
  const m = /^(.*) shard (\d+)\/(\d+)$/.exec(name);
  return { key, name, group: m ? m[1] : name, shard: m ? { index: Number(m[2]), total: Number(m[3]) } : null, state, startedAt: null, endedAt: null,
    seconds, approx: false, log: `${key}.log`, logSize: 4000, steps, ...extra };
};
const step = (index, name, state, seconds, exit, [logFrom, logTo] = [null, null], why = null) => ({ index, name, state, seconds, exit, why, logFrom, logTo });
const shardStep = (state) => [step(0, 'pnpm install', 'passed', 3.1, 0), step(1, 'vitest run', state, 120, state === 'failed' ? 1 : 0)];
const RED_JOBS = [
  job('checks', 'checks', 'passed', 771.2, [step(0, 'pnpm lint', 'passed', 3.1, 0)]),
  job('test-shard-1-4', 'test shard 1/4', 'passed', 300, shardStep('passed')),
  job('test-shard-2-4', 'test shard 2/4', 'passed', 300, shardStep('passed')),
  job('test-shard-3-4', 'test shard 3/4', 'passed', 300, shardStep('passed')),
  job('test-shard-4-4', 'test shard 4/4', 'failed', 330, [
    step(0, 'pnpm install', 'passed', 3.1, 0, offs[0]), step(1, 'vitest run --shard 4/4', 'failed', 30, 1, offs[1]),
    step(2, 'upload-artifact', 'skipped', null, null, offs[2], 'a previous step failed'), step(3, 'teardown', 'passed', 0.4, 0, offs[3])]),
  job('test', 'test', 'failed', 5, []),
  job('nuke-proof', 'nuke-proof', 'skipped', null, [], { why: "if: github.event_name == 'schedule'" }),
];
const stage = (group, state, jobs, shards = [], extra = {}) => ({ group, state, seconds: 100, approx: false, expected: false, fold: null, jobs, shards, ...extra });
const RED_RUN = { ...ROWS[2], schema: 1, command: 'pnpm ci:replay', cwd: 'worktrees/scan-results', host: 'qserver', pid: 1, pidStart: 1, exit: 1,
  jobs: RED_JOBS, ticketKey: null, logs: true, timings: { runMs: 5000, tailMs: 2000 },
  stages: [
    stage('checks', 'passed', ['checks']),
    stage('test', 'failed', ['test-shard-1-4', 'test-shard-2-4', 'test-shard-3-4', 'test-shard-4-4', 'test'],
      [1, 2, 3, 4].map((i) => ({ key: `test-shard-${i}-4`, index: i, total: 4, state: i === 4 ? 'failed' : 'passed', seconds: 300 })), { fold: 'test' }),
    stage('e2e', 'pending', [], [], { expected: true, seconds: null }),
    stage('nuke-proof', 'skipped', ['nuke-proof']),
  ] };
const PASSED_RUN = { ...ROWS[3], schema: 1, jobs: [job('checks', 'checks', 'passed', 60, [step(0, 'pnpm lint', 'passed', 3, 0, [1, 50])])], logs: true,
  timings: { runMs: 5000, tailMs: 2000 }, stages: [stage('checks', 'passed', ['checks'])] };

// ---- a running run: its running step's log grows between polls ----
const HEAD = '\n══ job test shard 1/4 ·\n── run   pnpm install\n── ok    pnpm install  exit 0\n';
const RUN_RUN = (state = 'running') => ({ ...ROWS[0], state, schema: 1, logs: true, timings: { runMs: 5000, tailMs: 2000 },
  jobs: [job('checks', 'checks', 'passed', 60, [step(0, 'pnpm lint', 'passed', 3, 0)]),
    job('test-shard-1-4', 'test shard 1/4', state, 65, [step(0, 'pnpm install', 'passed', 3, 0, [1, enc(HEAD)]), step(1, 'vitest run', state, 62, null, [enc(HEAD), null])])],
  stages: [stage('checks', 'passed', ['checks']), stage('test', state, ['test-shard-1-4'], [{ key: 'test-shard-1-4', index: 1, total: 4, state, seconds: 65 }])] });

const settle = () => new Promise((r) => setTimeout(r, 5));
async function until(cond, what = 'condition', each = null) {
  for (let i = 0; i < 300; i++) { if (cond()) return; await each?.(); await settle(); }
  assert.fail(`timed out waiting for ${what}`);
}
// Data hooks may be set as dataset or as attributes: the fake DOM keeps the two apart, a browser does not.
const dv = (n, k) => n.dataset?.[k.replace(/-(\w)/g, (_, c) => c.toUpperCase())] ?? n.getAttribute?.(`data-${k}`) ?? undefined;
const walk = (root, keep) => { const out = []; const go = (x) => { for (const c of x.children ?? []) { if (c.tagName !== '#TEXT') { if (keep(c)) out.push(c); go(c); } } }; go(root); return out; };
const select = (root, sel) => { const m = /^\[data-([\w-]+)(?:="([^"]*)")?\]$/.exec(sel);
  if (!m) return root.querySelectorAll(sel);
  return walk(root, (n) => { const v = dv(n, m[1]); return v !== undefined && v !== null && (m[2] === undefined || String(v) === m[2]); }); };
const isDownload = (a) => a.hasAttribute('download') || Boolean(a.download);
const hrefOf = (a) => a.getAttribute('href') ?? a.href;
const shown = (n) => { for (let x = n; x && x !== doc; x = x.parentNode) if (x.hidden || x.hasAttribute?.('hidden')) return false; return true; };
const q = (path) => new URLSearchParams(path.split('?')[1] ?? '');
const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

// The fake server. Log bytes come from `logs[jobKey]` (a string the test may grow); a job log request is answered the
// way section 4 says: [from, to) capped, eof only when the job has finished and to reached the size.
function setup({ list = () => LIST, runs = { [RED_RUN.id]: () => RED_RUN, [PASSED_RUN.id]: () => PASSED_RUN }, logs = {}, running = () => false } = {}) {
  let clock = NOW;
  const timers = []; const asked = [];
  const schedule = (fn, ms) => { const t = { fn, ms, live: true }; timers.push(t); return () => { t.live = false; }; };
  const api = async (path, opts = {}) => {
    asked.push({ path, etag: opts.etag ?? null });
    const [p] = path.split('?');
    if (p === '/api/ci/runs') {
      const a = await list(path, opts); if (a.status) return a;
      const kinds = [...new Set(a.runs.map((r) => r.kind))].map((value) => ({ value, n: a.runs.filter((r) => r.kind === value).length }));
      const want = q(path); let rows = a.runs;
      if (want.get('state')) rows = rows.filter((r) => (want.get('state') === 'noskip' ? r.state !== 'skipped' : r.state === want.get('state')));
      if (want.get('workflow')) rows = rows.filter((r) => r.kind === want.get('workflow')); // these rows have no workflow: the kind stands in (R6)
      if (want.get('kind')) rows = rows.filter((r) => r.kind === want.get('kind'));
      if (want.get('q')) { const s = want.get('q').toLowerCase(); rows = rows.filter((r) => [r.name, r.branch, r.sha ?? '', r.starter?.ticket ?? ''].some((v) => String(v).toLowerCase().includes(s))); }
      return { status: 200, etag: 'W/"list-1"', body: { ...a, runs: rows, facets: { workflows: kinds, repos: [], events: [], branches: [], actors: [] } } };
    }
    let m;
    if ((m = /^\/api\/ci\/runs\/([^/]+)\/log$/.exec(p))) {
      const key = q(path).get('job'); const text = logs[key] ?? RED_LOG; const buf = Buffer.from(text); const size = buf.length;
      const tail = q(path).get('tail') === '1';
      let to = q(path).has('to') ? Math.min(Number(q(path).get('to')), size) : size;
      let from = q(path).has('from') ? Number(q(path).get('from')) : 0;
      if (tail) from = Math.max(from, to - 262144);
      if (from > size) return { status: 200, etag: null, body: { job: key, from, to: from, size, eof: false, truncatedHead: false, text: '' } };
      return { status: 200, etag: null, body: { job: key, from, to, size, eof: !running(key) && to === size, truncatedHead: false, text: buf.subarray(from, to).toString() } };
    }
    if ((m = /^\/api\/ci\/runs\/([^/]+)$/.exec(p))) {
      const r = runs[decodeURIComponent(m[1])]; if (!r) return { status: 404, etag: null, body: { error: 'not_found' } };
      return { status: 200, etag: null, body: r() };
    }
    return { status: 404, etag: null, body: { error: 'not_found' } };
  };
  const el = doc.createElement('div'); doc.body.append(el);
  const location = { hash: '' };
  const ci = createCi({ document: doc, api, now: () => clock, schedule, storage: memory(), location, user: () => 'owner' });
  ci.render(el);
  const fire = async (ms) => { for (const t of timers.filter((x) => x.live && x.ms === ms)) await t.fn(); await settle(); };
  const all = (sel, root = el) => select(root, sel).filter(shown);
  // a debounce may ride on schedule too: run the short ones once
  const fireShort = async () => { for (const t of timers.filter((x) => x.live && x.ms < 1000)) { t.live = false; await t.fn(); } };
  return { ci, el, asked, timers, location, fire, fireShort, all, tick: (ms) => { clock += ms; }, done: () => { ci.destroy(); el.remove(); } };
}
const rowsOf = (s) => s.all('[data-run]').filter((n) => dv(n, 'run')); // the row elements, in screen order
const logPaths = (s) => s.asked.map((a) => a.path).filter((p) => /\/log\?/.test(p));

// ===================================== DCI-T16 runs list =====================================

test('DCI-T16 the list shows every run in the server order with name, kind, repo, branch, short sha, started by and state', async () => {
  const s = setup(); s.ci.show({});
  await until(() => rowsOf(s).length === ROWS.length, 'six rows');
  assert.deepEqual(rowsOf(s).map((r) => dv(r, 'run')), ROWS.map((r) => r.id));
  const red = rowsOf(s)[2];
  assert.match(red.textContent, /ci:replay/); assert.match(red.textContent, /AC_ERP/); assert.match(red.textContent, /fix\/2026-12-05-scan-results/);
  assert.match(red.textContent, /066220c/); assert.doesNotMatch(red.textContent, new RegExp(SHA_RED), 'only 7 chars of the sha are shown');
  assert.ok([red, ...walk(red, () => true)].some((n) => n.title === SHA_RED || n.getAttribute('title') === SHA_RED), 'full sha in a title');
  assert.ok(select(red, '[data-state]').some((n) => dv(n, 'state') === 'failed'), 'state pill');
  assert.match(red.textContent, /Failed/, 'the word beside the icon'); assert.match(red.textContent, /replay/, 'its kind is the workflow');
  assert.equal(select(red, '[data-stage]').length, 0, 'the stages are on the run page (DCI-T17)');
  assert.match(red.textContent, /1h 40m 00s/, 'took');
  assert.ok(walk(red, () => true).some((n) => (n.title || n.getAttribute('title')) === ROWS[2].startedAt), 'the ISO start time sits in a title');
  const run = rowsOf(s)[0];
  assert.match(run.textContent, /Running/); assert.match(run.textContent, /1m 05s/, 'how long it has been running');
  assert.match(rowsOf(s)[1].textContent, /Queued/); // who started it: `by <actor>`, held by DCI-T88 s4; the starter itself by the run page below
  s.done();
});

test('DCI-T16 the summary strip says running and queued counts and the load, marked over the limit', async () => {
  const s = setup(); s.ci.show({});
  await until(() => /Running/.test(s.all('[data-ci="summary"]')[0]?.textContent ?? '') && rowsOf(s).length === ROWS.length, 'summary filled');
  const sum = s.all('[data-ci="summary"]')[0].textContent;
  assert.match(sum, /Running\D{0,3}1(?!\d)/); assert.match(sum, /Queued\D{0,3}1(?!\d)/); // the fake DOM joins spans with no space
  assert.match(sum, /19\.5/); assert.match(sum, /24/);
  assert.ok(s.all('[data-ci="load"]')[0].classList.contains('over'), 'load over 18 is marked');
  s.done();
  const calm = setup({ list: () => ({ ...LIST, load: [3.2, 4, 5] }) }); calm.ci.show({});
  await until(() => /3\.2/.test(calm.all('[data-ci="load"]')[0]?.textContent ?? ''), 'load filled');
  assert.ok(!calm.all('[data-ci="load"]')[0].classList.contains('over'));
  calm.done();
});

test('DCI-T16 the Status menu, the workflows on the left and the search box narrow the rows', async () => {
  const s = setup(); s.ci.show({});
  await until(() => rowsOf(s).length === ROWS.length, 'rows');
  const status = s.all('select').find((x) => x.getAttribute('aria-label') === 'Status'); assert.ok(status, 'Status menu');
  const words = [...status.children].map((o) => o.textContent); for (const w of ['All', 'Running', 'Failed', 'Passed', 'Cancelled']) assert.ok(words.includes(w), `Status ${w}`);
  const start = status.value; status.value = 'failed'; await doc.fire(status, 'change');
  await until(() => rowsOf(s).length === 2, 'failed rows only');
  assert.ok(rowsOf(s).every((r) => ['replay-20261207-232458', 'gate-20261208-120500-50021'].includes(dv(r, 'run'))));
  status.value = start; await doc.fire(status, 'change');
  await until(() => rowsOf(s).length === ROWS.length, 'all again');

  const flow = (word) => s.all('nav').flatMap((n) => select(n, 'button')).find((b) => b.textContent.startsWith(word)); assert.ok(flow('nightly'), 'the nightly runs are a workflow');
  await flow('nightly').click();
  await until(() => rowsOf(s).length === 1, 'nightly only');
  assert.equal(dv(rowsOf(s)[0], 'run'), 'nightly-20261209-0100');
  await flow('All workflows').click();
  await until(() => rowsOf(s).length === ROWS.length, 'workflow cleared');

  const box = s.all('input').find((i) => i.getAttribute('type') === 'search'); assert.ok(box, 'search box');
  box.value = '8af75d2'; await doc.fire(box, 'input');
  await until(() => rowsOf(s).length === 1, 'sha prefix search', s.fireShort);
  assert.equal(dv(rowsOf(s)[0], 'run'), 'replay-20261206-101500');
  s.done();
});

test('DCI-T16 search asks per keystroke and only the newest answer is drawn (a slow older answer never wins)', async () => {
  const s = setup({ list: async (path) => { if (q(path).get('q') === 'a') await new Promise((r) => setTimeout(r, 80)); return LIST; } }); s.ci.show({});
  await until(() => rowsOf(s).length === ROWS.length, 'rows');
  const box = s.all('input').find((i) => i.getAttribute('type') === 'search');
  box.value = 'a'; await doc.fire(box, 'input');
  box.value = '8af75d2'; await doc.fire(box, 'input');
  await until(() => s.asked.some((a) => q(a.path).get('q') === '8af75d2'), 'newest asked', s.fireShort);
  await until(() => rowsOf(s).length === 1, 'newest drawn', s.fireShort);
  await new Promise((r) => setTimeout(r, 150)); // the slow 'a' answer lands now
  assert.deepEqual(rowsOf(s).map((r) => dv(r, 'run')), ['replay-20261206-101500']);
  s.done();
});

test('DCI-T16 a running row ticks every second from the clock, without asking the server', async () => {
  const s = setup(); s.ci.show({});
  await until(() => rowsOf(s).length === ROWS.length, 'rows');
  assert.match(rowsOf(s)[0].textContent, /1m 05s/);
  const before = s.asked.length;
  s.tick(1000); await s.fire(1000);
  assert.match(rowsOf(s)[0].textContent, /1m 06s/);
  s.tick(60000); await s.fire(1000);
  assert.match(rowsOf(s)[0].textContent, /2m 06s/);
  assert.equal(s.asked.length, before, 'no request for the tick');
  s.done();
});

test('DCI-T16 a row click or Enter opens the run', async () => {
  const s = setup(); s.ci.show({});
  await until(() => rowsOf(s).length === ROWS.length, 'rows');
  await rowsOf(s)[2].click();
  // ci.js may open the run itself or only set the hash for tabs.js to route (DCI-T15 covers that path)
  await until(() => s.asked.some((a) => a.path === '/api/ci/runs/replay-20261207-232458') || /^#ci\/replay-20261207-232458$/.test(s.location.hash), 'run opened on click');
  s.done();
  const k = setup(); k.ci.show({});
  await until(() => rowsOf(k).length === ROWS.length, 'rows');
  await doc.fire(rowsOf(k)[3], 'keydown', { key: 'Enter' });
  await until(() => k.asked.some((a) => a.path === '/api/ci/runs/replay-20261206-101500') || /^#ci\/replay-20261206-101500$/.test(k.location.hash), 'run opened on Enter');
  k.done();
});

test('DCI-T16 empty list says so; a failed refresh keeps the last list and shows the message', async () => {
  const e = setup({ list: () => ({ ...LIST, running: 0, queued: 0, runs: [] }) }); e.ci.show({});
  await until(() => /No CI run on QServer\b/.test(e.el.textContent), 'empty text'); // the period wording is the builder's (plan: 14 days)
  e.done();
  let fail = false;
  const s = setup({ list: () => (fail ? { status: 500, etag: null, body: { error: 'server', message: 'disk gone' } } : LIST) }); s.ci.show({});
  await until(() => rowsOf(s).length === ROWS.length, 'rows');
  fail = true; await s.fire(10000);
  await until(() => /disk gone/.test(s.el.textContent), 'error message');
  assert.equal(rowsOf(s).length, ROWS.length, 'last list kept');
  s.done();
});

test('DCI-T16 the list refresh sends the last ETag and a 304 keeps the rows', async () => {
  let n = 0;
  const s = setup({ list: (path, opts) => (n++ === 0 ? LIST : opts.etag === 'W/"list-1"' ? { status: 304, etag: 'W/"list-1"', body: null } : LIST) }); s.ci.show({});
  await until(() => rowsOf(s).length === ROWS.length, 'rows');
  await s.fire(10000);
  await until(() => n === 2, 'second poll');
  const polls = s.asked.filter((a) => a.path.split('?')[0] === '/api/ci/runs');
  assert.equal(polls.at(-1).etag, 'W/"list-1"');
  assert.equal(rowsOf(s).length, ROWS.length);
  s.done();
});

test('DCI-T16 a 304 keeps the rows and the load of the last 200, but "updated" follows the clock', async () => {
  const was = process.env.TZ; process.env.TZ = 'UTC'; // the stamp is local time: name the zone so the literals hold anywhere
  try {
    let n = 0;
    const s = setup({ list: () => (n++ === 0 ? LIST : { status: 304, etag: 'W/"list-1"', body: null }) }); s.ci.show({});
    await until(() => rowsOf(s).length === ROWS.length, 'rows');
    const sum = () => s.all('[data-ci="summary"]')[0].textContent;
    assert.match(sum(), /09:16:05/);
    s.tick(60_000); await s.fire(10000);
    await until(() => n === 2, 'the 304 poll');
    await until(() => /09:17:05/.test(sum()), `updated follows now() after a 304: ${sum()}`);
    assert.doesNotMatch(sum(), /09:16:05/);
    assert.match(s.all('[data-ci="load"]')[0].textContent, /19\.5/, 'load of the last 200 body');
    assert.ok(s.all('[data-ci="load"]')[0].classList.contains('over'), 'its over-18 mark kept');
    assert.equal(rowsOf(s).length, ROWS.length);
    s.done();
  } finally { process.env.TZ = was; }
});

test('DCI-T16 a run named like markup and a branch like markup are text, never elements', async () => {
  const s = setup(); s.ci.show({});
  await until(() => rowsOf(s).length === ROWS.length, 'rows');
  const row = rowsOf(s).find((r) => dv(r, 'run') === 'gate-20261208-120500-50021');
  assert.match(row.textContent, /<img src=x onerror=1>/);
  assert.match(row.textContent, /"><img src=x onerror=window\.__y=1>/);
  assert.equal(s.el.querySelectorAll('img').length, 0);
  s.done();
});

// ===================================== DCI-T17 run page =====================================

test('DCI-T17 run page: crumb, header detail, stage strip in order with states, shard pills and the expected stage', async () => {
  const s = setup(); s.ci.show({ id: RED_RUN.id, job: '.summary' });
  await until(() => s.all('[data-stage]').length === 4, 'four stages');
  assert.match(s.el.textContent, /CI\s*\/\s*replay/, 'the crumb says the workflow'); assert.equal(s.el.querySelector('h2').textContent, 'ci:replay'); assert.match(s.el.textContent, /cron/, 'who started it');
  assert.match(s.el.textContent, /fix\/2026-12-05-scan-results/); assert.match(s.el.textContent, /066220c/);
  assert.deepEqual(s.all('[data-stage]').map((n) => [dv(n, 'stage'), dv(n, 'state')]),
    [['checks', 'passed'], ['test', 'failed'], ['e2e', 'pending'], ['nuke-proof', 'skipped']]);
  const e2e = s.all('[data-stage]')[2];
  assert.ok(dv(e2e, 'expected') === 'true' || e2e.classList.contains('expected'), 'expected stage marked');
  const test = s.all('[data-stage]')[1];
  assert.deepEqual(select(test, '[data-shard]').map((n) => [dv(n, 'shard'), dv(n, 'state')]),
    [['1/4', 'passed'], ['2/4', 'passed'], ['3/4', 'passed'], ['4/4', 'failed']]);
  const pill = select(test, '[data-shard]')[3];
  assert.match(`${pill.textContent} ${pill.title ?? ''} ${pill.getAttribute('title') ?? ''}`, /5m 00s/, 'shard duration (text or title)');
  s.done();
});

test('DCI-T17 the jobs list shows every job with state and duration; the first failed job is selected', async () => {
  const s = setup(); s.ci.show({ id: RED_RUN.id });
  await until(() => s.all('[data-job]').length >= RED_JOBS.length, 'jobs');
  // one entry per job in the jobs list (a shard pill elsewhere may also carry data-job: take the one with a state and the name)
  const jobs = new Map();
  for (const n of s.all('[data-job]')) { const j = RED_JOBS.find((x) => x.key === dv(n, 'job')); if (j && dv(n, 'state') && n.textContent.includes(j.name) && !jobs.has(j.key)) jobs.set(j.key, n); }
  assert.deepEqual([...jobs.keys()].sort(), RED_JOBS.map((j) => j.key).sort());
  for (const j of RED_JOBS) assert.equal(dv(jobs.get(j.key), 'state'), j.state, j.key);
  assert.match(jobs.get('checks').textContent, /12m 51s/);
  assert.match(jobs.get('test-shard-4-4').textContent, /5m 30s/);
  assert.deepEqual([...jobs.values()].filter((n) => n.getAttribute('aria-current') === 'true').map((n) => dv(n, 'job')), ['test-shard-4-4']);
  s.done();
});

test('DCI-T17 failed steps are open by default with error lines marked and counted; passed steps stay shut; skipped says why', async () => {
  const s = setup(); s.ci.show({ id: RED_RUN.id });
  await until(() => s.all('[data-n]').length > 0, 'log lines of the failed step');
  const steps = s.all('[data-step]');
  assert.deepEqual(steps.map((n) => [dv(n, 'step'), dv(n, 'state')]), [['0', 'passed'], ['1', 'failed'], ['2', 'skipped'], ['3', 'passed']]);
  const asked = logPaths(s);
  assert.ok(asked.some((p) => q(p).get('job') === 'test-shard-4-4' && Number(q(p).get('to')) === offs[1][1]), `section of the failed step asked: ${asked}`);
  const lines = s.all('[data-n]');
  assert.ok(lines.some((n) => /AssertionError: expected 2 to equal 3/.test(n.textContent)));
  assert.ok(!lines.some((n) => /installed 300 packages/.test(n.textContent)), 'passed step not open');
  const errs = lines.filter((n) => n.classList.contains('lerr'));
  assert.deepEqual(errs.map((n) => n.textContent.trim().slice(0, 14)), ['FAIL  src/a.te', 'AssertionError', '── RED   vites']);
  assert.ok(lines.every((n) => /^\d+$/.test(String(dv(n, 'n')))), 'line numbers in data-n');
  assert.ok(!lines.some((n) => n.textContent.startsWith(String(dv(n, 'n')) + ' ')), 'the number is drawn by CSS, not part of the text');
  assert.match(s.el.textContent, /3 error lines/);
  assert.ok(s.all('button').some((b) => /Next error/.test(b.textContent)));
  assert.ok(s.all('button').some((b) => /Previous error/.test(b.textContent)));
  assert.match(steps[2].textContent, /a previous step failed/);
  s.done();
});

test('DCI-T17 a passed run opens Summary and no log; a step row opens its log', async () => {
  const s = setup(); s.ci.show({ id: PASSED_RUN.id });
  await until(() => s.all('[data-stage]').length === 1, 'the Summary with its stages');
  assert.deepEqual(s.all('[data-job]').filter((n) => n.getAttribute('aria-current') === 'true').map((n) => dv(n, 'job')), ['.summary']);
  await settle(); assert.equal(s.all('[data-n]').length, 0); assert.equal(logPaths(s).length, 0, 'no log is asked for');
  await s.all('[data-job]').find((n) => dv(n, 'job') === 'checks').click();
  await until(() => s.all('[data-step]').length === 1, 'step row');
  await settle(); await settle();
  assert.equal(s.all('[data-n]').length, 0, 'nothing open on a passed run');
  const row = s.all('[data-step]')[0]; await (select(row, 'button')[0] ?? row).click(); // the row or its own button
  await until(() => s.all('[data-n]').length > 0, 'log opened by click');
  s.done();
});

test('DCI-T17 the run page reloads every runMs while the run is running, and never for a finished run', async () => {
  const runs = (s) => s.asked.filter((a) => a.path === `/api/ci/runs/${ROWS[0].id}` || a.path === `/api/ci/runs/${PASSED_RUN.id}`).length;
  const done = setup(); done.ci.show({ id: PASSED_RUN.id });
  await until(() => done.all('[data-stage]').length === 1, 'passed run drawn');
  let n = runs(done); await done.fire(5000); await done.fire(5000);
  assert.equal(runs(done), n, 'no reload of a passed run');
  done.done();
  const live = setup({ runs: { [ROWS[0].id]: () => RUN_RUN('running') }, logs: { 'test-shard-1-4': HEAD + 'a\n' }, running: () => true }); live.ci.show({ id: ROWS[0].id });
  await until(() => live.all('[data-step]').length === 2, 'running run drawn');
  n = runs(live); await live.fire(5000);
  assert.equal(runs(live), n + 1, 'reloaded after runMs');
  live.done();
});

test('DCI-T17 one error line is counted as "1 error line"; a job with no steps opens its whole log when failed', async () => {
  const ONE = { ...PASSED_RUN, id: 'gate-20261208-120500-50021', state: 'failed',
    jobs: [job('run', 'gate', 'failed', 12, [])], stages: [stage('gate', 'failed', ['run'])] };
  const s = setup({ runs: { [ONE.id]: () => ONE }, logs: { run: 'starting\nError: boom\nbye\n' } }); s.ci.show({ id: ONE.id });
  await until(() => s.all('[data-n]').length === 3, 'whole log open');
  assert.match(s.el.textContent, /(?<!\d)1 error line(?!s)/); // the fake DOM joins texts with no space
  assert.equal(s.all('[data-n]').filter((n) => n.classList.contains('lerr')).length, 1);
  s.done();
});

test('DCI-T17 download links for this job and for all logs point at the download route', async () => {
  const s = setup(); s.ci.show({ id: RED_RUN.id });
  await until(() => s.all('a').filter(isDownload).length >= 2, 'two download links');
  const hrefs = s.all('a').filter(isDownload).map(hrefOf);
  const base = `/api/ci/runs/${RED_RUN.id}/log/download`;
  assert.ok(hrefs.some((h) => h.startsWith(base) && q(h).get('job') === 'test-shard-4-4'), `job link in ${hrefs}`);
  assert.ok(hrefs.some((h) => h.startsWith(base) && !q(h).has('job')), `all-logs link in ${hrefs}`);
  for (const h of hrefs) if (q(h).has('user')) assert.equal(q(h).get('user'), 'owner');
  s.done();
});

test('DCI-T17 logs: false shows steps and durations, no log text, no download link, and says logs are on QServer only', async () => {
  const s = setup({ runs: { [RED_RUN.id]: () => ({ ...RED_RUN, logs: false }) } }); s.ci.show({ id: RED_RUN.id });
  await until(() => s.all('[data-step]').length === 4, 'steps');
  await settle(); await settle();
  assert.match(s.el.textContent, /Logs are readable on QServer only/);
  assert.equal(s.all('[data-n]').length, 0);
  assert.equal(s.el.querySelectorAll('a').filter(isDownload).length, 0);
  assert.equal(logPaths(s).length, 0, 'no log request at all');
  assert.match(s.el.textContent, /30s|30\.0s/);
  s.done();
});

// ===================================== DCI-T18 live tail =====================================

const tailSetup = (initial) => {
  const logs = { 'test-shard-1-4': initial }; let live = true; let state = 'running';
  const s = setup({ runs: { [ROWS[0].id]: () => RUN_RUN(state) }, logs, running: () => live });
  return { s, grow: (t) => { logs['test-shard-1-4'] += t; }, finish: () => { live = false; state = 'passed'; } };
};

test('DCI-T18 a running run opens the running step; the next poll asks from=<last to> and appends only the new lines', async () => {
  const t = tailSetup(HEAD + 'line a\nline b\n'); const { s } = t;
  s.ci.show({ id: ROWS[0].id });
  await until(() => s.all('[data-n]').some((n) => /line b/.test(n.textContent)), 'running step log');
  const first = s.all('[data-n]'); const firstTo = Number(Buffer.byteLength(HEAD + 'line a\nline b\n'));
  t.grow('line c\nline d\n');
  await s.fire(2000);
  await until(() => s.all('[data-n]').some((n) => /line d/.test(n.textContent)), 'new lines');
  const last = logPaths(s).at(-1);
  assert.equal(Number(q(last).get('from')), firstTo, `tail asks from the last to: ${last}`);
  const now = s.all('[data-n]');
  assert.equal(now.length, first.length + 2, 'only the new lines were added');
  first.forEach((n, i) => assert.equal(now[i], n, 'old line nodes are kept, not redrawn'));
  s.done();
});

test('DCI-T18 the view follows the end, stops following when the reader scrolls up, and Follow brings it back', async () => {
  const t = tailSetup(HEAD + 'line a\n'); const { s } = t;
  s.ci.show({ id: ROWS[0].id });
  await until(() => s.all('[data-log]').length > 0 && s.all('[data-n]').length > 0, 'log box');
  const box = s.all('[data-log]').at(-1);
  box.scrollHeight = 5000; box.clientHeight = 100;
  t.grow('line b\n'); await s.fire(2000);
  await until(() => s.all('[data-n]').some((n) => /line b/.test(n.textContent)), 'line b');
  assert.ok(box.scrollTop >= 4900, 'follows the end');
  box.scrollTop = 0; await doc.fire(box, 'scroll');
  t.grow('line c\n'); await s.fire(2000);
  await until(() => s.all('[data-n]').some((n) => /line c/.test(n.textContent)), 'line c');
  assert.equal(box.scrollTop, 0, 'stays where the reader is');
  const follow = s.all('button').find((b) => /Follow/.test(b.textContent)); assert.ok(follow, 'Follow button shown');
  await follow.click();
  assert.ok(box.scrollTop >= 4900, 'Follow goes back to the end');
  s.done();
});

test('DCI-T18 the tail stops at eof', async () => {
  const t = tailSetup(HEAD + 'line a\n'); const { s } = t;
  s.ci.show({ id: ROWS[0].id });
  await until(() => s.all('[data-n]').length > 0, 'log');
  t.grow('done\n'); t.finish();
  await s.fire(2000);
  await until(() => s.all('[data-n]').some((n) => /done/.test(n.textContent)), 'last bytes');
  await s.fire(5000);
  const n = logPaths(s).length;
  for (let i = 0; i < 3; i++) await s.fire(2000);
  assert.equal(logPaths(s).length, n, 'no log poll after eof');
  s.done();
});

test('DCI-T18 at most 5000 lines stay in the view per step, the oldest dropped with a note', async () => {
  const many = (from, n) => Array.from({ length: n }, (_, i) => `row ${from + i}`).join('\n') + '\n';
  const t = tailSetup(HEAD + many(0, 3000)); const { s } = t;
  s.ci.show({ id: ROWS[0].id });
  await until(() => s.all('[data-n]').length >= 3000, '3000 lines');
  t.grow(many(3000, 2500)); await s.fire(2000);
  await until(() => s.all('[data-n]').some((n) => n.textContent === 'row 5499'), 'last line in');
  const lines = s.all('[data-n]');
  assert.ok(lines.length <= 5000, `kept ${lines.length}`);
  assert.ok(!lines.some((n) => n.textContent === 'row 0'), 'oldest dropped');
  assert.match(s.el.textContent, /earlier|dropped|older/i);
  s.done();
});

test('DCI-T18 the Activity card stops its poll while the CI tab is shown (wireCards hidden())', async () => {
  const root = doc.createElement('div'); doc.body.append(root);
  const filters = doc.createElement('section'); const main = doc.createElement('main'); doc.body.append(filters, main);
  const asked = []; let hidden = false; const timers = [];
  const api = async (path) => { asked.push(path);
    if (path.startsWith('/api/flow/agents')) return []; if (path.startsWith('/api/flow/tasks')) return []; if (path === '/api/flow/usage') return null;
    return { nodes: [], edges: [], summary: {} }; };
  const board = { config: () => ({}), tickets: () => [], cols: [['inbox', 'Inbox']], viewer: () => 'owner', busy: () => false, parts: [filters, main], render: () => {} };
  const cards = wireCards({ document: doc, root, board, api, now: () => NOW, hidden: () => hidden, onFocus: () => {},
    schedule: (fn, ms) => { const t = { fn, ms, live: true }; timers.push(t); return () => { t.live = false; }; } });
  await cards.dual.focus('activity'); await settle();
  const flows = () => asked.filter((p) => p === '/api/flow' || p.startsWith('/api/flow?')).length;
  const fireAll = async () => { for (const t of timers.filter((x) => x.live && x.ms === 30000)) await t.fn(); await settle(); };
  let n = flows(); await fireAll(); assert.ok(flows() > n, 'polls while shown');
  hidden = true; n = flows(); await fireAll(); assert.equal(flows(), n, 'no poll while the CI tab is shown');
  hidden = false; await fireAll(); assert.ok(flows() > n, 'polls again after');
  cards.destroy(); root.remove(); filters.remove(); main.remove();
});

// ---- T-0114 W2 (3): the list poll follows timings.listMs from the server ----
// DCI-T72 Mutation tried (y): listMs ignored (always 10000) -> case 1 red.
test('DCI-T72 the list timer follows timings.listMs, falls back to 10000, and stops on hide', async () => {
  const live = (s, ms) => s.timers.filter((t) => t.live && t.ms === ms);
  const withMs = (v) => ({ ...LIST, timings: { listMs: v } });
  { // (1) 4000
    const s = setup({ list: () => withMs(4000) }); s.ci.show({});
    await until(() => rowsOf(s).length === ROWS.length, 'rows');
    assert.equal(live(s, 4000).length, 1); assert.equal(live(s, 10000).length, 0);
    const n = s.asked.filter((a) => a.path.startsWith('/api/ci/runs?') || a.path === '/api/ci/runs').length;
    await s.fire(4000);
    assert.ok(s.asked.filter((a) => a.path.startsWith('/api/ci/runs?') || a.path === '/api/ci/runs').length > n, 'asks the list again');
    s.done();
  }
  { // (2) no timings
    const s = setup(); s.ci.show({});
    await until(() => rowsOf(s).length === ROWS.length, 'rows');
    assert.equal(live(s, 10000).length, 1); s.done();
  }
  { // (3) 4000 then 7000
    let ms = 4000;
    const s = setup({ list: () => withMs(ms) }); s.ci.show({});
    await until(() => rowsOf(s).length === ROWS.length, 'rows');
    assert.equal(live(s, 4000).length, 1);
    ms = 7000; await s.fire(4000);
    await until(() => live(s, 7000).length === 1, 'seven seconds');
    assert.equal(live(s, 4000).length, 0); assert.equal(live(s, 7000).length, 1); s.done();
  }
  for (const bad of [0, -5, 'x', null]) { // (4)
    const s = setup({ list: () => withMs(bad) }); s.ci.show({});
    await until(() => rowsOf(s).length === ROWS.length, 'rows');
    assert.equal(live(s, 10000).length, 1, `listMs ${JSON.stringify(bad)}`); s.done();
  }
  { // (5) hide
    const s = setup({ list: () => withMs(4000) }); s.ci.show({});
    await until(() => rowsOf(s).length === ROWS.length, 'rows');
    s.ci.hide();
    assert.equal(live(s, 4000).length, 0); assert.equal(live(s, 10000).length, 0); s.done();
  }
});

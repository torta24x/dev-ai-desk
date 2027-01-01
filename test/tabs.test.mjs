// Seam: public/tabs.js wireTabs({ document, nav, cardsRoot, ciRoot, dual, ci, location, storage, window }) over the REAL
// mountDual (public/dual.js, with its additive onFocus option) and the REAL createCi (public/ci.js) on a fake `api`,
// plus the static markup of public/index.html (nav, ciMain, ci.css, wireTabs call).
// DCI-T15: three tabs; Board and Activity focus the dual card; CI hides the cards and shows ciMain; hash in and out;
// [ ] and a narrow-card click move the active tab; aria-selected; arrow keys; CI tab hidden on 404; the run id and job key
// regex copies agree with src/ci-schema.mjs. (logs: false hiding log text and links is pinned in test/ci-page.test.mjs, DCI-T17.)
// Mutation tried (y): tabs.js ID_RE without the leading-character rule -> 2 fail (regex sample table, bad hash '-lead').
// available() probing on every call -> 1 fail (one probe).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PINNED_SITE } from './fixtures/pins.mjs'; // T-0425: this test holds what OUR desk shows
import { readFileSync } from 'node:fs';
import { makeDocument } from './fake-dom.mjs';
import { ID_RE, KEY_RE } from '../src/ci-schema.mjs';
globalThis.DeskSite = PINNED_SITE; // as index.html does with the board answer of our desk

const doc = makeDocument();
globalThis.document = doc; // overlay.js binds to the page it finds when dual.js loads it
const T = await import('../public/tabs.js');
const { mountDual } = await import('../public/dual.js');
const { createCi } = await import('../public/ci.js');

const HTML = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const LIST = { at: '2026-12-08T09:16:05Z', load: [3, 4, 5], threads: 24, loadLimit: 18, running: 0, queued: 0, skipped: 0, runs: [] };
const RUN = { id: 'replay-20261207-232458', schema: 1, source: 'qserver', kind: 'replay', name: 'ci:replay', repo: 'AC_ERP', branch: 'dev', sha: null,
  starter: { via: 'cron' }, state: 'passed', startedAt: '2026-12-07T23:24:58Z', endedAt: '2026-12-08T00:24:58Z', seconds: 3600, approx: false, note: null, stamps: null,
  logs: true, timings: { runMs: 5000, tailMs: 2000 },
  jobs: [{ key: 'checks', name: 'checks', group: 'checks', shard: null, state: 'passed', seconds: 60, approx: false, logSize: 10, steps: [] }],
  stages: [{ group: 'checks', state: 'passed', seconds: 60, approx: false, expected: false, fold: 'checks', jobs: ['checks'], shards: [] }] };

const settle = () => new Promise((r) => setTimeout(r, 5));
async function until(cond, what) { for (let i = 0; i < 200; i++) { if (cond()) return; await settle(); } assert.fail(`timed out waiting for ${what}`); }

function setup({ hash = '', ciStatus = 200, storage = null } = {}) {
  const header = doc.createElement('header'); const nav = doc.createElement('nav'); nav.id = 'tabs'; nav.setAttribute('role', 'tablist');
  // the three buttons as index.html writes them (the CI one starts hidden until /api/ci/runs answers 200)
  const btn = {};
  for (const [id, label] of [['board', 'Board'], ['activity', 'Activity'], ['ci', 'CI']]) {
    const b = doc.createElement('button'); b.setAttribute('role', 'tab'); b.dataset.tab = id; b.setAttribute('type', 'button'); b.textContent = label;
    if (id === 'ci') b.hidden = true;
    nav.append(b); btn[id] = b;
  }
  header.append(nav);
  const cardsRoot = doc.createElement('div'); cardsRoot.id = 'cards';
  const ciRoot = doc.createElement('main'); ciRoot.id = 'ciMain'; ciRoot.hidden = true;
  doc.body.append(header, cardsRoot, ciRoot);

  const asked = []; const timers = [];
  const schedule = (fn, ms) => { const t = { fn, ms, live: true }; timers.push(t); return () => { t.live = false; }; };
  const api = async (path, opts = {}) => {
    asked.push(path); const p = path.split('?')[0];
    if (p === '/api/ci/runs') return ciStatus === 'off' ? { status: 200, etag: null, body: { enabled: false, runs: [] } } // Δ 2026-12-16 (ship): CI off answers 200
      : ciStatus === 200 ? { status: 200, etag: 'W/"1"', body: LIST } : { status: ciStatus, etag: null, body: { error: 'not_found' } };
    if (p === `/api/ci/runs/${RUN.id}`) return { status: 200, etag: null, body: RUN };
    if (p.startsWith(`/api/ci/runs/${RUN.id}/log`)) return { status: 200, etag: null, body: { job: 'checks', from: 0, to: 3, size: 3, eof: true, truncatedHead: false, text: 'ok\n' } };
    return { status: 404, etag: null, body: { error: 'not_found' } };
  };
  const location = { hash };
  const win = { listeners: [], addEventListener(type, fn) { this.listeners.push({ type, fn }); }, removeEventListener(type, fn) { this.listeners = this.listeners.filter((l) => l.fn !== fn); } };
  const calls = [];
  const card = (id, title) => ({ id, title, render: () => calls.push(['render', id]), mini: () => {} });
  let tabs = null;
  const dual = mountDual({ root: cardsRoot, cards: [card('board', 'Board'), card('activity', 'Activity')], config: {}, storage, viewer: 'owner', document: doc,
    schedule, onFocus: (id) => { calls.push(['onFocus', id]); tabs?.onFocus(id); } });
  const ci = createCi({ document: doc, api, now: () => Date.parse('2026-12-08T09:16:05Z'), schedule, storage, location, user: () => 'owner' });
  tabs = T.wireTabs({ document: doc, nav, cardsRoot, ciRoot, dual, ci, location, storage, window: win });
  const selected = () => Object.entries(btn).filter(([, b]) => b.getAttribute('aria-selected') === 'true').map(([id]) => id);
  const cardEl = (id) => [...cardsRoot.children].find((c) => c.dataset.card === id);
  const hashchange = async (h) => { location.hash = h; for (const l of win.listeners.filter((x) => x.type === 'hashchange')) await l.fn({ type: 'hashchange' }); await settle(); };
  return { nav, btn, cardsRoot, ciRoot, dual, ci, tabs, asked, calls, location, selected, cardEl, hashchange, timers,
    done: () => { tabs.destroy?.(); ci.destroy(); dual.destroy(); header.remove(); cardsRoot.remove(); ciRoot.remove(); } };
}

test('DCI-T15 index.html: the tab strip after the title, ciMain hidden, the CI styles, and the module script calls wireTabs', () => {
  // Δ 2026-12-16 (ship, lead "one tab bar"): the CI tab lives in the views row; Board and Activity are its deskTab and flowTab
  const nav = /<nav class="tabs" aria-label="Views">([\s\S]*?)<\/nav>/.exec(HTML);
  assert.ok(nav, 'the views row');
  const tabs = [...nav[1].matchAll(/<button[^>]*data-tab="(\w+)"[^>]*>/g)];
  assert.deepEqual(tabs.map((m) => m[1]), ['ci']);
  assert.ok(HTML.indexOf('id="title"') < HTML.indexOf('id="ciTab"'), 'the tabs come after the title');
  assert.match(HTML, /<main class="g-page" id="ciMain"[^>]*\bhidden\b/);
  assert.ok(HTML.indexOf('id="cards"') < HTML.indexOf('id="ciMain"'), 'ciMain after #cards');
  assert.match(HTML, /<link rel="stylesheet" href="\/ci\.css">/);
  assert.match(HTML, /<script type="module">[\s\S]*from '\/tabs\.js'[\s\S]*wireTabs\(/);
});

test('DCI-T15 three tabs; Board is the default with the cards shown and ciMain hidden; aria-selected follows', async () => {
  const p = setup(); await settle();
  assert.deepEqual(p.selected(), ['board']);
  assert.equal(p.btn.activity.getAttribute('aria-selected'), 'false');
  assert.equal(p.cardsRoot.hidden, false); assert.equal(p.ciRoot.hidden, true);
  assert.equal(p.tabs.current(), 'board');
  p.done();
});

test('DCI-T15 the Activity tab focuses the Activity card, Board brings the Board card back', async () => {
  const p = setup(); await settle();
  await p.btn.activity.click(); await settle();
  assert.equal(p.dual.focused(), 'activity'); assert.deepEqual(p.selected(), ['activity']);
  assert.ok(['#activity', '', '#'].includes(p.location.hash), `hash ${p.location.hash}`);
  await p.btn.board.click(); await settle();
  assert.equal(p.dual.focused(), 'board'); assert.deepEqual(p.selected(), ['board']);
  p.done();
});

test('DCI-T15 the CI tab hides the cards, shows ciMain with the runs list, and writes #ci; Board undoes it', async () => {
  const p = setup(); await until(() => !p.btn.ci.hidden, 'CI tab shown after 200');
  await p.btn.ci.click(); await settle();
  assert.equal(p.cardsRoot.hidden, true); assert.equal(p.ciRoot.hidden, false);
  assert.deepEqual(p.selected(), ['ci']); assert.equal(p.location.hash, '#ci');
  assert.ok(p.asked.some((a) => a.split('?')[0] === '/api/ci/runs'));
  await until(() => /No CI run on QServer\b/.test(p.ciRoot.textContent), 'the list drawn inside ciMain');
  await p.btn.board.click(); await settle();
  assert.equal(p.cardsRoot.hidden, false); assert.equal(p.ciRoot.hidden, true);
  assert.equal(p.dual.focused(), 'board'); assert.notEqual(p.location.hash, '#ci');
  p.done();
});

test('DCI-T15 the CI tab stays hidden when /api/ci/runs answers 404 (feature off on this board)', async () => {
  const p = setup({ ciStatus: 404 });
  await until(() => p.asked.some((a) => a.split('?')[0] === '/api/ci/runs'), 'probe');
  await settle(); await settle();
  assert.equal(p.btn.ci.hidden, true);
  assert.equal(p.ciRoot.hidden, true); assert.equal(p.cardsRoot.hidden, false);
  p.done();
  const on = setup({ ciStatus: 200 });
  await until(() => on.btn.ci.hidden === false, 'CI tab shown on 200');
  on.done();
});

test('DCI-T15 [ ] and a click on the narrow card move the active tab with the dual focus', async () => {
  const p = setup(); await settle();
  await doc.fire(doc.body, 'keydown', { key: ']' }); await settle();
  assert.equal(p.dual.focused(), 'activity'); assert.deepEqual(p.selected(), ['activity']);
  await doc.fire(p.cardEl('board'), 'click'); await settle();
  assert.equal(p.dual.focused(), 'board'); assert.deepEqual(p.selected(), ['board']);
  p.done();
});

test('DCI-T15 dual.js onFocus is called once at mount and after every focus change', async () => {
  const p = setup(); await settle();
  assert.deepEqual(p.calls.filter((c) => c[0] === 'onFocus'), [['onFocus', 'board']]);
  await p.dual.focus('activity'); await p.dual.focus('activity'); await p.dual.swap();
  assert.deepEqual(p.calls.filter((c) => c[0] === 'onFocus').map((c) => c[1]), ['board', 'activity', 'board']);
  p.done();
});

test('DCI-T15 saved focus on load selects the matching tab', async () => {
  const m = new Map([['desk-dual:owner', 'activity']]);
  const p = setup({ storage: { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) } }); await settle();
  assert.equal(p.dual.focused(), 'activity'); assert.deepEqual(p.selected(), ['activity']);
  p.done();
});

test('DCI-T15 arrow keys move between the tabs and select them', async () => {
  const p = setup(); await until(() => !p.btn.ci.hidden, 'CI shown');
  await doc.fire(p.btn.board, 'keydown', { key: 'ArrowRight' }); await settle();
  assert.deepEqual(p.selected(), ['activity']); assert.equal(p.dual.focused(), 'activity');
  await doc.fire(p.btn.activity, 'keydown', { key: 'ArrowRight' }); await settle();
  assert.deepEqual(p.selected(), ['ci']); assert.equal(p.ciRoot.hidden, false);
  await doc.fire(p.btn.ci, 'keydown', { key: 'ArrowLeft' }); await settle();
  assert.deepEqual(p.selected(), ['activity']); assert.equal(p.ciRoot.hidden, true);
  p.done();
});

test('DCI-T15 a link with #ci/<id>/<jobKey> opens that run; a bad id or key never reaches the server and falls back to the list', async () => {
  const p = setup({ hash: `#ci/${RUN.id}/checks` });
  await until(() => p.asked.includes(`/api/ci/runs/${RUN.id}`), 'run asked');
  assert.deepEqual(p.selected(), ['ci']); assert.equal(p.ciRoot.hidden, false); assert.equal(p.cardsRoot.hidden, true);
  p.done();
  for (const bad of ['#ci/BAD_ID', '#ci/..%2f..%2fetc', '#ci/-lead', `#ci/${RUN.id}/a b`, `#ci/${RUN.id}/..%2fx`]) {
    const b = setup({ hash: bad });
    const badId = !bad.startsWith(`#ci/${RUN.id}/`); // a bad key may still open its (good) run, with no job picked
    await until(() => b.asked.some((a) => a.split('?')[0] === '/api/ci/runs' || (!badId && a.split('?')[0] === `/api/ci/runs/${RUN.id}`)), `answer for ${bad}`);
    await settle(); await settle();
    assert.ok(!b.asked.some((a) => /^\/api\/ci\/runs\/[^?]/.test(a) && !a.startsWith(`/api/ci/runs/${RUN.id}`)), `${bad}: ${b.asked}`);
    assert.ok(!b.asked.some((a) => /[?&]job=/.test(a) && !/job=checks/.test(a)), `${bad}: a bad job key reached the server: ${b.asked}`);
    assert.deepEqual(b.selected(), ['ci']);
    b.done();
  }
});

test('DCI-T15 hash out and in: #board or #activity after a hash change select those, #ci/<id> opens the run', async () => {
  const p = setup(); await until(() => !p.btn.ci.hidden, 'CI shown');
  await p.hashchange(`#ci/${RUN.id}`);
  await until(() => p.asked.includes(`/api/ci/runs/${RUN.id}`), 'run on hashchange');
  assert.deepEqual(p.selected(), ['ci']);
  await p.hashchange('#activity');
  assert.deepEqual(p.selected(), ['activity']); assert.equal(p.dual.focused(), 'activity'); assert.equal(p.ciRoot.hidden, true);
  await p.hashchange('');
  assert.equal(p.cardsRoot.hidden, false);
  p.done();
});

test('DCI-T15 ci.available() is the one 404 probe: true on 200, false on 404; tabs.ready resolves to the same answer', async () => {
  const on = setup({ ciStatus: 200 });
  assert.equal(await on.ci.available(), true); assert.equal(await on.tabs.ready, true);
  assert.equal(on.asked.filter((a) => a === '/api/ci/runs').length <= 1, true, 'asked once, not per caller');
  on.done();
  const off = setup({ ciStatus: 404 });
  assert.equal(await off.ci.available(), false); assert.equal(await off.tabs.ready, false);
  off.done();
  // Δ 2026-12-16 (ship, lead "ci probe A"): the off answer is 200 { enabled: false }: still no CI tab
  const off2 = setup({ ciStatus: 'off' });
  assert.equal(await off2.ci.available(), false); assert.equal(await off2.tabs.ready, false);
  await settle(); assert.equal(off2.btn.ci.hidden, true);
  off2.done();
});

test('DCI-T15 sync() re-reads the address without a hashchange event', async () => {
  const p = setup(); await p.tabs.ready;
  p.location.hash = '#activity'; await p.tabs.sync(); await settle();
  assert.deepEqual(p.selected(), ['activity']); assert.equal(p.dual.focused(), 'activity');
  p.location.hash = `#ci/${RUN.id}`; await p.tabs.sync();
  await until(() => p.asked.includes(`/api/ci/runs/${RUN.id}`), 'run on sync');
  assert.deepEqual(p.selected(), ['ci']);
  p.done();
});

test('DCI-T15 the run id and job key regex copies in tabs.js agree with src/ci-schema.mjs on a sample set', () => {
  assert.ok(T.ID_RE instanceof RegExp && T.KEY_RE instanceof RegExp, 'tabs.js exports ID_RE and KEY_RE');
  const ids = ['replay-20261207-232458', 'replay-20261207-232458-2', 'nightly-20261208-0100', 'prepush-20261208-091500-12345', 'a', '0.x_y-z',
    'Replay-1', '-lead', '.hidden', '_x', 'a/b', 'a b', '..', '../x', '', 'x'.repeat(100), 'x'.repeat(101), 'a\u0000b', 'é', 'a%2fb'];
  const keys = ['checks', 'test-shard-4-4', 'e2e-cad-dispatch', 'run', 'A.b_c-1', '..', '.', 'a b', 'a/b', '', 'k'.repeat(120), 'k'.repeat(121), 'a\nb', 'ü', '%2e%2e'];
  for (const s of ids) assert.equal(T.ID_RE.test(s), ID_RE.test(s), `id ${JSON.stringify(s)}`);
  for (const s of keys) assert.equal(T.KEY_RE.test(s), KEY_RE.test(s), `key ${JSON.stringify(s)}`);
  assert.equal(T.ID_RE.source, ID_RE.source); assert.equal(T.KEY_RE.source, KEY_RE.source);
});

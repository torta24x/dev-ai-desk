// WLK-T11 [sev:high] Dev Desk T-0448: a module of many kinds with no row, a blocked module, and the words of a start that comes later.
// Owner words (2027-01-02, verbatim): "connect and have a sub window and a sub window that keeps the process sequential. Rather than showing it like this. And even if you want to show it like this after it has been connected, I would want it to be side by side, not one on the left corner and the other on the right corner. That doesn't make a lot of sense. It's very difficult to correlate whether a module has been linked or not."
// s1 `many` module with connectors.rows(kind) empty: Connect opens the connector walk with walk-module ("Connects Repos too"); at fields walk-skip ("Connect without one"): only the module is connected and tested (connect, test of the module; no connector POST)
// s2 the same module with one row, or with a connectors object that has no rows(): the plain module walk (no walk-module, no walk-skip)
// s3 a blocked module (needs another that is off): the about step only, "Connect Claude accounts first", no walk-next, 0 POST, also for a `many` module
// s4 next-start kinds end with data-result next and "Saved. Takes effect at the next start", never "Connected" alone: a module with live false; a connector ROW with live false; a live row with restart in the answer says Connected (C8, the row wins)
// s5 the first repo while Repos is off: its row is live only when the module is on (as the desk says it). The word is made at the end: Connected, here and in the row. A row that stays live false (GitHub) still says next start
// s6 the same with the answer of the module call lost: it was done, no second call goes out, and the word is Connected
// Red first: on main a many module with no row opens the plain passcode dialog and there is no walk-module, walk-skip, walk-step or data-result (s1 fails at walk-module).
// Mutants for the run agent: "skip still adds" (s1 sees a connectors POST); "next ignored" (s4 sees Connected); "restart of the answer wins over the row" (s4 the repo says next start).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { browserPage } from './helpers/bab-dom.mjs';
import { mountModules } from '../public/modules.js';
import { walkDesk, mod, PASS, settle, restoreConsole } from './helpers/walk-kit.mjs';

const REPOS = (more = {}) => mod('repos', 'Repos', 'off', { instances: 'many', ...more });
test('WLK-T11 s1 many with no row: the connector walk, and Connect without one', async (t) => {
  t.after(restoreConsole); const d = await walkDesk({ modules: [REPOS()] }); await d.press(d.has('repos', 'mod-connect')); assert.equal(d.step(), 'about'); assert.match(d.text(d.tid('walk-module')), /Connects Repos too/); assert.deepEqual(d.steps(), ['about', 'fields', 'pass', 'test']); assert.equal(d.tid('walk-skip'), null, 'only at fields');
  await d.press(d.tid('walk-next')); assert.equal(d.step(), 'fields'); assert.match(d.text(d.tid('walk-skip')), /Connect without one/); await d.press(d.tid('walk-skip')); assert.equal(d.step(), 'pass'); assert.deepEqual(d.steps(), ['pass', 'test'], 'now the module walk'); assert.equal(d.tid('walk-module'), null);
  await d.pass(); assert.deepEqual(d.posts().map((c) => [c.path, c.body]), [['/api/modules/repos/connect', { passcode: PASS }], ['/api/modules/repos/test', {}]], 'only the module; no connector is added'); assert.equal(d.st.list.length, 0);
});
test('WLK-T11 s2 with a row, or with no rows(): the plain module walk', async (t) => {
  t.after(restoreConsole); const d = await walkDesk({ modules: [REPOS()], list: [{ id: 'c_000000000002', kind: 'repo', name: 'app', path: '/srv/made-up/app', secrets: {}, test: null, fromConfig: [], live: true }] }); await d.press(d.has('repos', 'mod-connect')); assert.equal(d.step(), 'pass'); assert.equal(d.tid('walk-module'), null); assert.equal(d.tid('walk-skip'), null); assert.deepEqual(d.steps(), ['pass', 'test']);
  // a connectors object with no rows(): as the screen of today builds it in the tests of the old rows
  const p = browserPage({ width: 1920, height: 1080 }), sent = [], root = p.el('main', { id: 'setMain' }), box = p.el('div'); p.body.append(root); root.append(box);
  const api = async (method, path, body) => { sent.push({ method, path, body }); if (method === 'GET') return { fresh: false, modules: [REPOS()] }; return { ok: true, state: 'on' }; };
  const m = mountModules({ document: p.doc, root, connectors: { show() {}, hide() {}, count: () => 0 }, connectorsBox: box, api, isOwner: () => true, address: { set() {} }, later: () => 0, win: p.win }); await m.prime(); await m.page.show(); await settle();
  p.press(root.querySelector('.modrow[data-kind="repos"] [data-testid="mod-connect"]')); await settle(); const at = (x) => root.querySelector(`[data-testid="${x}"]`); assert.equal(at('walk-module'), null); assert.equal(at('walk-skip'), null); assert.equal(at('walk-step').getAttribute('data-step'), 'pass');
});
test('WLK-T11 s3 blocked: the about step and nothing else', async (t) => {
  t.after(restoreConsole);
  for (const more of [{}, { instances: 'many' }]) {
    const d = await walkDesk({ modules: [mod('claude', 'Claude accounts', 'off'), mod('handover', 'Handover', 'off', { needs: ['claude'], ...more })] }); await d.press(d.has('handover', 'mod-connect')); assert.equal(d.step(), 'about'); assert.deepEqual(d.steps(), ['about']); assert.match(d.text(d.tid('walk-needs')), /Connect Claude accounts first/); assert.equal(d.tid('walk-next'), null, 'no Next');
    await d.key(d.dlg(), 'Enter'); assert.equal(d.tid('con-pass'), null, 'no passcode box ever'); assert.equal(d.tid('walk-skip'), null); assert.equal(d.posts().length, 0, '0 POST');
  }
});
test('WLK-T11 s4 a start that comes later: "Saved. Takes effect at the next start", data-result next', async (t) => {
  t.after(restoreConsole); const d = await walkDesk({ modules: [mod('public', 'Public address', 'off', { live: false })] }); await d.press(d.has('public', 'mod-connect')); await d.pass(); assert.equal(d.result(), 'next'); assert.match(d.text(d.tid('walk-result')), /Saved\. Takes effect at the next start/i); assert.ok(!/^\s*Connected\s*$/i.test(d.text(d.tid('walk-result'))));
  const add = async (o) => { const e = await walkDesk({ modules: [REPOS()], start: 'connectors', ...o }); await e.press(e.tid('con-add-repo')); await e.press(e.tid('walk-next')); e.fill({ name: 'my-app', path: '/srv/made-up/my-app' }); await e.press(e.tid('walk-next')); await e.pass(); return e; };
  const e = await add({ rowLive: false }); assert.equal(e.result(), 'next', 'C8: the row itself is not live'); assert.match(e.text(e.tid('walk-result')), /Takes effect at the next start/i);
  const g = await add({ restartOnAdd: true }); assert.equal(g.result(), 'works', 'C8: a repo added while a server waits for a start (restart in the answer, its own row live) says connected'); assert.match(g.text(g.tid('walk-result')), /Connected/); assert.ok(!/next start/i.test(g.text(g.tid('walk-result'))));
  const f = await walkDesk({ modules: [mod('sessions', 'Sessions', 'off')] }); await f.press(f.has('sessions', 'mod-connect')); await f.pass(); assert.equal(f.result(), 'works'); assert.match(f.text(f.tid('walk-result')), /Connected/);
});
const addOne = async (d, kind, o) => { await d.press(d.has(kind, 'mod-connect')); await d.press(d.tid('walk-next')); d.fill(o); await d.press(d.tid('walk-next')); if (d.step() === 'secret') await d.press(d.tid('walk-next')); await d.pass(); };
const FOLLOWS = (r, st) => st.modules[0].state === 'on', APP = { name: 'my-app', path: '/srv/made-up/my-app' };
test('WLK-T11 s5 the first repo of a module that is off: the word at the end is of the end', async (t) => {
  t.after(restoreConsole); const d = await walkDesk({ modules: [REPOS()], rowLive: FOLLOWS }); await addOne(d, 'repos', APP); assert.deepEqual(d.names(), ['connectors', 'modules/repos/connect', 'connectors/test']); assert.match(d.text(d.has('repos', 'mod-state')), /^connected$/i);
  assert.equal(d.result(), 'works', 'the row is live now'); assert.match(d.text(d.tid('walk-result')), /^Connected$/);
  const g = await walkDesk({ modules: [mod('github', 'GitHub', 'off', { instances: 'many' })], rowLive: false }); await addOne(g, 'github', { name: 'a', login: 'someone' }); assert.equal(g.result(), 'next', 'the row itself waits for the next start');
  const m = await walkDesk({ modules: [mod('server', 'Server', 'off', { instances: 'many', live: false })], rowLive: true }); await addOne(m, 'server', { name: 'box', host: 'server.example.com' }); assert.equal(m.result(), 'next', 'the module itself waits for the next start');
});
test('WLK-T11 s6 the module call was done but its answer is lost: no second call, and a true word', async (t) => {
  t.after(restoreConsole); const lost = (kind) => ({ [`POST /api/modules/${kind}/connect`]: (b, n) => (n === 1 ? 'applied' : undefined) });
  const d = await walkDesk({ modules: [REPOS()], rowLive: FOLLOWS, replies: lost('repos') }); await addOne(d, 'repos', APP); assert.match(d.text(d.tid('walk-why')), /did not answer/); await d.press(d.tid('walk-again')); assert.deepEqual(d.names(), ['connectors', 'modules/repos/connect', 'connectors/test'], 'no second module call, no pass step'); assert.equal(d.result(), 'works');
  const g = await walkDesk({ modules: [mod('github', 'GitHub', 'off', { instances: 'many' })], rowLive: false, replies: lost('github') }); await addOne(g, 'github', { name: 'a', login: 'someone' }); await g.press(g.tid('walk-again')); assert.equal(g.result(), 'next');
});

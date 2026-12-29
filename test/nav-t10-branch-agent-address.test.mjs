// NAV-T10 [sev:high] Dev Desk T-0326: an opened branch (/branches/<16 hex>) and an opened agent (/activity/<id>) have an address of their own.
// Owner words (2026-12-29, verbatim): "almost every tab every card need to have its own URL for the ease of use overall, and going back and forth should be very much permissible."
// NAV-T10 s1 the rows of nav-plan-r2 4.1 for a branch and an agent: a push for a person's act, a replace for a place the page picked.
// NAV-T10 s2 open([id]) of a branch before its first list waits for the list. s3 gone and hidden: the same words, false, the tab stays usable; open([]) shuts the window.
// NAV-T10 s4 hide(), a redraw, a poll and an opening by NAV write nothing. s5 an id that is not on the list: read() null, the server says 404.
// NAV-T10 s6 Top token use (an agent opened inside nav.move): one entry; Back and Forward open and write nothing. s7 place() is [id] while the agent panel is open.
// Mutants: write the branch name; push on hide(); two entries in s6; (see build-slice/mutants.md).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDocument } from './fake-dom.mjs';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';
import { signInConfig, wire } from './fixtures/signin-doors.mjs';
import { AG, BR, fakeWindow, loadAddress, settle as settleNav } from './helpers/nav-kit.mjs';

let P = null; let W = null; let missing = ''; try { P = await import('../public/branches.js'); W = await import('../public/branch-detail.js'); } catch (e) { missing = e.message; } const loaded = () => assert.ok(P && W, `the page files load: ${missing}`);
const H = 3600_000; const NOW = 1_900_000_000_000; const nap = (ms) => new Promise((r) => setTimeout(r, ms)); const settle = () => nap(10); const ok = { ok: true, at: NOW, why: null }; const hex = (n) => n.toString(16).padStart(16, '0');
const STAGES = [['local', 'Local'], ['proof', 'Local CI'], ['pushed', 'Pushed'], ['pr', 'PR'], ['ci', 'GitHub CI'], ['review', 'Review'], ['dev', 'dev'], ['deployed', 'Deployed'], ['main', 'main']].map(([id, label]) => ({ id, label })); const IDS = STAGES.map((s) => s.id);
// Stands at CI: Local 9 h ago, Local CI 7 h ago, Pushed 6 h 30 ago, PR 3 h 30 ago, CI running since 30 minutes.
const AGO = { local: 9, proof: 7, pushed: 6.5, pr: 3.5, ci: 0.5 }; const cells = () => Object.fromEntries(IDS.map((s) => [s, s in AGO ? { s: 'x', word: s === 'ci' ? 'running' : `done ${s}`, tone: s === 'ci' ? 'run' : 'good', at: NOW - AGO[s] * H, note: `note of ${s}` } : { s: 'none', word: 'not in', tone: 'none', at: null, note: `none of ${s}` }]));
const row = (n, more = {}) => ({ id: hex(n), branch: `work/made-up-${n}`, kind: 'fix', machines: ['qserver'], tip: 'a'.repeat(40), tipAt: NOW - H, by: 'Test Person', subject: 's', title: `title ${n}`, ticket: null, features: [], shots: null, ahead: 1, worktree: 'none', pr: null, state: 'open', at: 'ci', movedAt: NOW - n, stuck: null, cells: cells(), ...more });
const project = (name, hue, rows) => ({ name, hue, collapsed: false, private: true, na: [], read: { git: ok, remote: ok, gh: ok, base: { ref: 'gh/dev', sha: '1f', fetchedAt: null, behindRemote: false }, deploy: { ...ok, sha: null, source: null } }, counts: { total: rows.length, local: rows.length, githubOnly: 0, skipped: 0, shown: rows.length, red: 0, stuck: 0, open: rows.length, quiet: 0, closed: 0, merged: 0, hidden: { merged: 0, old: 0, nocommits: 0 } }, rows });
const VIEW = () => ({ enabled: true, now: NOW, refreshMs: 60000, stuckMs: 2 * H, windowDays: 7, reading: false, shots: true, stages: STAGES, machines: [], repos: [project('alpha', 0, [row(1), row(2), row(3)]), project('beta', 1, [row(4), row(5)])] });
// A document whose elements can move: animate() is recorded, runs in real time and can be cancelled, as in a browser.
function stage(t, { reduce = false } = {}) {
  const document = makeDocument(); const before = globalThis.document; globalThis.document = document; t.after(() => { globalThis.document = before; }); const g = { document, moves: [] }; const wrap = (make) => (...a) => { const n = make(...a); n.setPointerCapture = () => {}; n.releasePointerCapture = () => {}; Object.defineProperty(n, 'isConnected', { configurable: true, get: () => { let x = n; while (x.parentNode) x = x.parentNode; return x === document.body || document.body.contains(n); } }); n.cloneNode ??= (deep) => { const c = document.createElement(n.tagName.toLowerCase()); for (const k of ['class', 'style', 'aria-hidden']) if (n.getAttribute(k) != null) c.setAttribute(k, n.getAttribute(k)); Object.assign(c.dataset, n.dataset); if (deep) for (const k of [...n.children]) c.append(k.cloneNode(true)); return c; };
    n.getAnimations = () => g.moves.filter((m) => m.n === n && m.on).map((m) => m.api);
    n.animate = (frames, how = {}) => { const o = typeof how === 'number' ? { duration: how } : how; const m = { n, frames, ms: (o.delay ?? 0) + (o.duration ?? 0) + (o.endDelay ?? 0), on: true }; let done; let fail; const finished = new Promise((r, j) => { done = r; fail = j; }); finished.catch(() => {}); const heard = []; const end = () => { if (!m.on) return; m.on = false; clearTimeout(timer); m.api.playState = 'finished'; m.api.onfinish?.(); for (const [k, f] of heard) if (k === 'finish') f(); done(m.api); }; const timer = setTimeout(() => end(), m.ms); m.api = { finished, playState: 'running', onfinish: null, oncancel: null, addEventListener: (k, f) => heard.push([k, f]), removeEventListener() {}, finish: end, cancel() { if (!m.on) return; m.on = false; clearTimeout(timer); m.api.playState = 'idle'; m.api.oncancel?.(); for (const [k, f] of heard) if (k === 'cancel') f(); fail(Object.assign(new Error('cancelled'), { name: 'AbortError' })); }, play() {}, pause() {}, commitStyles() {} }; g.moves.push(m); return m.api; }; return n; };
  document.createElement = wrap(document.createElement); document.createElementNS = wrap(document.createElementNS); g.media = () => ({ matches: reduce, addEventListener() {}, removeEventListener() {} }); return g;
}

async function mounted(t, opts = {}) {
  loaded(); const g = stage(t, opts); const { document } = g; Object.assign(g, { view: VIEW(), timers: [], heard: [] }); const add = (tag) => { const n = document.createElement(tag); document.body.append(n); return n; }; const root = g.root = add('main');
  const win = { setTimeout: (fn, ms) => { if (ms >= 5000) { const x = { fn, ms, live: true }; g.timers.push(x); return x; } return setTimeout(fn, ms); }, clearTimeout: (x) => { if (x && 'live' in x) x.live = false; else clearTimeout(x); }, addEventListener: (type, fn) => g.heard.push({ type, fn }), removeEventListener() {}, matchMedia: g.media, getComputedStyle: () => ({ transform: 'none', opacity: '1' }), URL };
  g.page = P.mountBranches({ document, root, tab: add('button'), count: add('span'), win, side: opts.side, address: opts.address, watching: () => true, storage: { getItem: () => null, setItem() {} }, openTicket() {}, api: opts.api ?? (async () => structuredClone(g.view)), shot: async () => new Response('{}', { status: 404 }) });
  g.port = root.querySelectorAll('[data-testid]').find((x) => x.dataset.testid === 'scrollport'); g.name = (n) => root.querySelectorAll('[data-row]').find((x) => x.dataset.row === hex(n)); g.panels = () => root.querySelectorAll('[role="dialog"]').filter((x) => !x.hidden); g.gone = async () => { for (let i = 0; i < 80 && g.panels().length; i++) await settle(); }; g.open = async (n) => { await g.name(n).click(); await settle(); assert.equal(g.panels().length, 1, 'the window'); };
  g.click = async (n, dx = 0) => { const fire = (type, more) => document.fire(n, type, { button: 0, buttons: 1, pointerId: 1, pointerType: 'mouse', isPrimary: true, clientX: 300, clientY: 300, ...more }); await fire('pointerdown'); if (dx) for (const s of [0.5, 1]) await fire('pointermove', { clientX: 300 + dx * s }); const up = fire('pointerup', { clientX: 300 + dx, buttons: 0 }); await Promise.all([up, fire('click', { clientX: 300 + dx, buttons: 0 })]); await settle(); };
  g.tag = () => root.querySelectorAll('.brtagpick').find((x) => x.getAttribute('aria-pressed') === 'true')?.dataset.key; g.tick = async () => { for (const x of g.timers.filter((y) => y.live)) { x.live = false; x.fn(); } await settle(); }; if (opts.late) return g; await g.page.show(); await settle(); return g;}

// What the page was told: 'set [id] push', 'set [] replace'.
const spy = () => { const calls = []; return { calls, set: (parts, o = {}) => { calls.push(`set [${parts}] ${o.replace ? 'replace' : 'push'}`); }, get: () => [], href: () => null }; };
const GONE = 'That branch is no longer in the list';

test('NAV-T10 s1 a branch: a press pushes its id, another branch pushes again, every way to shut it by hand pushes the list', async (t) => {
  const a = spy(); const g = await mounted(t, { address: a });
  await g.name(1).click(); await settle(); assert.deepEqual(a.calls, [`set [${hex(1)}] push`], 'a row, the id and never the name'); assert.ok(!a.calls.join().includes('work/'));
  await g.click(g.name(2)); await nap(300); assert.deepEqual(a.calls.slice(1), [`set [${hex(2)}] push`], 'branch A to B');
  await g.click(g.port); await g.gone(); assert.deepEqual(a.calls.slice(2), ['set [] push'], 'the background');
  a.calls.length = 0; await g.open(3); await g.document.fire(g.root, 'keydown', { key: 'Escape' }); await g.gone(); assert.deepEqual(a.calls, [`set [${hex(3)}] push`, 'set [] push'], 'Esc');
  a.calls.length = 0; await g.open(3); await nap(300); await g.name(3).click(); await g.gone(); assert.deepEqual(a.calls, [`set [${hex(3)}] push`, 'set [] push'], 'a second press on the same name');
  a.calls.length = 0; await g.open(4); await g.panels()[0].querySelectorAll('button').find((b) => /close|x/i.test(b.textContent) || /close/i.test(b.getAttribute('aria-label') ?? ''))?.click(); await g.gone(); assert.deepEqual(a.calls, [`set [${hex(4)}] push`, 'set [] push'], 'the X of the window');
});
test('NAV-T10 s1 the open row left the list: a replace of the list, with the words of today', async (t) => {
  const a = spy(); const g = await mounted(t, { address: a }); await g.open(2); a.calls.length = 0;
  g.view.repos[0].rows = g.view.repos[0].rows.filter((r) => r.id !== hex(2)); await g.tick(); await g.gone();
  assert.deepEqual(a.calls, ['set [] replace']); assert.ok(g.root.textContent.includes('The open branch left the list'));
});
test('NAV-T10 s2 open([id]) before the first list waits for it, then opens and answers true', async (t) => {
  const a = spy(); let release; const gate = new Promise((r) => { release = r; }); const g = await mounted(t, { address: a, late: true, api: async () => { await gate; return structuredClone(g.view); } });
  g.page.show(); const asked = g.page.open([hex(2)]); let answered = null; asked.then((v) => { answered = v; }); await nap(30); assert.equal(answered, null, 'it waits'); assert.equal(g.panels().length, 0);
  release(); assert.equal(await asked, true); await settle(); assert.equal(g.panels().length, 1); assert.ok(g.panels()[0].textContent.includes('work/made-up-2'));
  assert.deepEqual(a.calls, [], 'NAV opened it: NAV writes the address'); assert.equal(await g.page.open([hex(2)]), true, 'the same one again'); assert.equal(g.panels().length, 1);
  assert.equal(await g.page.open([hex(3)]), true); await nap(300); assert.equal(g.panels().length, 1); assert.ok(g.panels()[0].textContent.includes('work/made-up-3'), 'another branch'); assert.deepEqual(a.calls, []);
});
test('NAV-T10 s3 a branch that is gone or hidden from this person: false, the same words, the tab stays usable; open([]) shuts the window', async (t) => {
  const a = spy(); const g = await mounted(t, { address: a }); const bar = () => g.root.textContent;
  assert.equal(await g.page.open([hex(99)]), false, 'gone'); assert.ok(bar().includes(GONE)); const wordsGone = bar().split(GONE).length;
  const h = await mounted(t, { address: spy(), api: async () => { const v = structuredClone(g.view); v.repos[0].rows = []; return v; } }); // the desk sends this person no such row
  assert.equal(await h.page.open([hex(1)]), false, 'hidden'); assert.ok(h.root.textContent.includes(GONE), 'the same words'); assert.equal(h.root.textContent.split(GONE).length, wordsGone);
  assert.equal(g.panels().length, 0); assert.deepEqual(a.calls, []); await g.open(2); assert.equal(g.panels().length, 1, 'the tab stays usable');
  a.calls.length = 0; assert.equal(await g.page.open([]), true); await g.gone(); assert.equal(g.panels().length, 0); assert.deepEqual(a.calls, [], 'NAV shut it: no write');
  assert.equal(await g.page.open([]), true, 'shut already');
  await g.open(2); assert.equal(await g.page.open([hex(99)]), false, 'a window is open and the next id is gone'); await g.gone(); assert.equal(g.panels().length, 0, 'the address says the list: no window is left');
});
test('NAV-T10 s4 hide(), a redraw, a poll and the opening by NAV write nothing', async (t) => {
  const a = spy(); const g = await mounted(t, { address: a }); await g.open(2); a.calls.length = 0;
  g.view.repos[0].rows[1].title = 'a new title'; await g.tick(); await g.tick(); assert.deepEqual(a.calls, [], 'a poll and a redraw'); assert.equal(g.panels().length, 1);
  g.page.hide(); await g.gone(); assert.deepEqual(a.calls, [], 'hide'); await g.page.show(); await settle(); assert.deepEqual(a.calls, [], 'show');
  await g.page.open([hex(1)]); await g.page.open([]); assert.deepEqual(a.calls, [], 'open() of NAV');
});
test('NAV-T10 s5 an id that is not 16 hex, or holds a slash, dots or %2F: no address, and the server says 404', async (t) => {
  const { read } = await loadAddress(); const bad = ['xyz', BR.slice(1), `${BR}0`, BR.toUpperCase(), '0123456789abcdeg', '..', '.', '%2F', 'a%2Fb', 'a/b', `${BR}/x`, '']; const good = [`/branches/${BR}`, `/activity/${AG}`, '/activity/a'];
  for (const id of bad) { assert.equal(read(`/branches/${id}`), null, `/branches/${id}`); if (id) assert.equal(read(`/activity/${id}`)?.parts?.[0] === id && /[/.]|%/.test(id), false, `/activity/${id}`); }
  assert.equal(read('/activity/a%2Fb'), null); assert.equal(read('/activity/..'), null); // the server never sees /x/..: new URL() makes it '/', the page of '/'
  assert.equal(read('/activity/-a'), null); assert.deepEqual(read(`/branches/${BR}`)?.parts, [BR]);
  const desk = createDeskServer(openStore(':memory:', signInConfig({ signIn: undefined }))); await new Promise((r) => desk.listen(0, '127.0.0.1', r)); t.after(() => { desk.closeAllConnections(); desk.close(); }); const port = desk.address().port;
  const ask = (p) => wire(port, 'GET', p, { host: `127.0.0.1:${port}`, origin: `http://127.0.0.1:${port}`, 'x-desk-user': 'owner1' });
  for (const p of good) assert.equal((await ask(p)).status, 200, p); for (const id of bad.filter((x) => x && !/^\.+$/.test(x))) assert.equal((await ask(`/branches/${id}`)).status, 404, `/branches/${id}`);
  for (const p of ['/activity/a%2Fb', '/activity/-a', `/activity/${'a'.repeat(65)}`, '/activity/a/b']) assert.equal((await ask(p)).status, 404, p);
});

// ---- the agent panel ----
let A = null; let amiss = ''; try { A = await import('../public/activity.js'); } catch (e) { amiss = e.message; }
const AG2 = 'fedcba98765432100'; const AGT = 'aaaabbbbccccdddd1';
const ROWS = [AG, AG2].map((id, i) => ({ id, kind: 'lead', name: `agent ${i + 1}`, model: 'claude-opus-5-5', colour: 'green', state: 'active' }));
const DETAIL = Object.fromEntries(ROWS.map((r) => [r.id, { ...r, prompt: 'a prompt', files: [], tokens: {} }]));
const TASKS = [{ id: AGT, agent: 'done helper', model: 'claude-opus-5-5', colour: 'green', ticket: 'T-0001', result: 'done', tokens: {} }];
const GRAPH = { nodes: [{ id: 'ask:P', kind: 'ask', label: 'asked' }, { id: 'L-1', agentId: AG, kind: 'lead', label: 'agent 1', model: 'claude-opus-5-5', colour: 'green', state: 'active' }, { id: 'next:P', kind: 'next', label: 'running' }], edges: [{ from: 'ask:P', to: 'L-1' }, { from: 'L-1', to: 'next:P' }], summary: {} };
// A fake overlay: close() runs the close function the panel gave, as the real one does for Esc, a press outside and the Close button.
async function agent(t, { address = spy(), hidden = [] } = {}) {
  assert.ok(A, `public/activity.js loads: ${amiss}`); const doc = makeDocument(); const host = doc.createElement('div'); doc.body.append(host); const shut = new Map(); const at = []; const g = { doc, host, address, asked: [] };
  const overlay = { isOpen: (el) => shut.has(el), close: async (el) => { const f = shut.get(el); if (!f) return true; shut.delete(el); f(); return true; }, forget: (el) => shut.delete(el), open() {} };
  const api = async (path) => { g.asked.push(path); if (path === '/api/flow' || path.startsWith('/api/flow?')) return GRAPH; if (path.startsWith('/api/flow/agents/')) { const id = decodeURIComponent(path.split('/').pop()); if (hidden.includes(id) || !DETAIL[id]) throw Object.assign(new Error('not found'), { status: 404 }); return DETAIL[id]; }
    if (path.startsWith('/api/flow/agents')) return ROWS; if (path.startsWith('/api/flow/tasks')) return TASKS; if (path.startsWith('/api/flow/usage')) return { byModel: {}, bySource: {}, total: 0, cacheRead: 0, agents: 0, sessions: 0 }; throw new Error(`unexpected ${path}`); };
  g.a = A.createActivity({ document: doc, api, address, overlay, openPanel: async (panel, o) => { host.append(panel); shut.set(panel, o.close); at.push(panel); return true; }, schedule: () => () => {}, now: () => 0, debounceMs: 0 });
  g.el = doc.createElement('div'); doc.body.append(g.el); await g.a.render(g.el); await nap(20); t.after(() => g.a.destroy());
  g.panels = () => host.querySelectorAll('.apanel'); g.err = () => g.el.textContent; g.row = (id) => doc.querySelectorAll('[data-agent-row]').find((r) => r.dataset.agentRow === id);
  g.hand = async (id) => { await doc.fire(g.row(id), 'click'); await nap(20); }; g.close = async () => { const x = g.panels().at(-1)?.querySelectorAll('button').find((b) => b.textContent === 'Close'); await doc.fire(x, 'click'); await nap(10); };
  return g;
}
test('NAV-T10 s1 an agent: a press pushes its id; another agent pushes again with no entry for the one it closes; Close by hand pushes the list', async (t) => {
  const a = spy(); const g = await agent(t, { address: a }); await g.hand(AG); assert.deepEqual(a.calls, [`set [${AG}] push`]); assert.equal(g.panels().length, 1);
  await g.hand(AG2); assert.deepEqual(a.calls.slice(1), [`set [${AG2}] push`], 'A to B: the swap writes no list'); assert.equal(g.panels().length, 1);
  await g.close(); assert.deepEqual(a.calls.slice(2), ['set [] push'], 'Close'); assert.equal(g.panels().length, 0);
  a.calls.length = 0; assert.equal(await g.a.openAgent(AG), true, 'openAgent answers true when the panel is on screen'); assert.deepEqual(a.calls, [`set [${AG}] push`]);
  await g.a.openAgent(AG); assert.deepEqual(a.calls, [`set [${AG}] push`], 'the same agent again: nothing');
});
test('NAV-T10 s3 an agent that is gone or hidden: false, today\'s words, nothing written; open() takes the done task as its fallback', async (t) => {
  const a = spy(); const g = await agent(t, { address: a, hidden: [AG2] }); const WORDS = 'That agent is no longer in the collector.';
  assert.equal(await g.a.openAgent('zzz'), false); assert.ok(g.err().includes(WORDS)); const gone = g.err().split(WORDS).length;
  const h = await agent(t, { hidden: [AG2] }); assert.equal(await h.a.openAgent(AG2), false); assert.equal(h.err().split(WORDS).length, gone, 'hidden: the same words'); assert.equal(h.err().includes(WORDS), true);
  assert.deepEqual(a.calls, []); assert.equal(await g.a.open(['zzz']), false); assert.equal(await g.a.open([AG2]), false);
  assert.equal(await g.a.open([AGT]), true, 'a done task with no agent record'); assert.equal(g.panels().length, 1); assert.deepEqual(a.calls, [], 'NAV opened it');
  assert.equal(await g.a.open(['zzz']), false); assert.equal(g.panels().length, 0, 'the address says the list: the old panel goes'); assert.deepEqual(a.calls, []);
  assert.equal(await g.a.open([AG]), true, 'the tab stays usable'); assert.equal(g.panels().length, 1);
});
test('NAV-T10 s4 open([]) shuts the panel with no write; a poll, a redraw and a second render write nothing', async (t) => {
  const a = spy(); const g = await agent(t, { address: a }); assert.equal(await g.a.open([AG]), true); assert.equal(g.panels().length, 1); await g.a.refresh(); await g.a.render(g.el); await nap(20); await g.a.onClock?.({ failed: false });
  assert.deepEqual(a.calls, [], 'NAV opened it; a poll and a render are quiet'); assert.equal(await g.a.open([]), true); assert.equal(g.panels().length, 0); assert.deepEqual(a.calls, [], 'NAV shut it');
  assert.equal(await g.a.open([]), true, 'nothing open');
});
test('NAV-T10 s7 place() is [id] while the agent panel is open, and [] when it is shut by anything', async (t) => {
  const g = await agent(t); assert.deepEqual(g.a.place(), []); await g.hand(AG); assert.deepEqual(g.a.place(), [AG]); await g.hand(AG2); assert.deepEqual(g.a.place(), [AG2]); await g.close(); assert.deepEqual(g.a.place(), []);
  await g.a.open([AG]); assert.deepEqual(g.a.place(), [AG]); await g.a.open([]); assert.deepEqual(g.a.place(), []); await g.hand(AG); await g.hand('nobody'); assert.deepEqual(g.a.place(), [AG], 'a press on a gone one leaves the panel as it was');
});
test('NAV-T10 s6 Top token use: an agent opened inside nav.move is ONE entry; Back and Forward open it and write nothing', async (t) => {
  const { mountAddress } = await loadAddress(); const bar = fakeWindow('/machines'); let nav = null; const g = await agent(t, { address: { set: (p, o) => nav.for('activity').set(p, o) } });
  const views = { board: { can: () => true, open: async () => true }, machines: { can: () => true, open: async (p) => p.length === 0 }, activity: { can: () => true, open: (p) => g.a.open(p) } };
  nav = mountAddress({ window: bar.win, views, ticket: { current: () => null, open: async () => 'open', close: async () => true } }); await nav.start(); await settleNav(); const n0 = bar.log.length;
  await nav.move(async () => { nav.note('activity', g.a.place()); return g.a.openAgent(AG); }); await settleNav(); assert.deepEqual(bar.log.slice(n0), [['push', `/activity/${AG}`]], 'one push, the id');
  await g.close(); await settleNav(); assert.equal(bar.here, '/activity', 'shut by hand'); assert.equal(bar.log.length, n0 + 2);
  await bar.back(); await settleNav(); assert.equal(bar.here, `/activity/${AG}`); assert.equal(g.panels().length, 1, 'Back opens the agent again'); assert.equal(bar.log.length, n0 + 2, 'Back writes nothing');
  await bar.back(); await settleNav(); assert.equal(bar.here, '/machines'); assert.equal(bar.log.length, n0 + 2, 'Back writes nothing');
  await bar.forward(); await settleNav(); assert.equal(bar.here, `/activity/${AG}`); assert.equal(g.panels().length, 1); assert.equal(bar.log.length, n0 + 2, 'Forward writes nothing');
});

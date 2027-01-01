// Helper of NAV-T1 to T8 (T-0326): the closed address list as literals, and a browser's address bar with its history.
// public/address.js is loaded at call time, so on a tree without it each section fails on its own assertion.
import assert from 'node:assert/strict';

export async function loadAddress(...names) {
  let M = null; try { M = await import('../../public/address.js'); } catch (e) { assert.fail(`public/address.js must be there and load: ${e.message.split('\n')[0]}`); }
  for (const n of ['read', 'write', 'fromHash', 'safeNext', 'loginFor', 'mountAddress', 'isPage', ...names]) assert.equal(typeof M[n], 'function', `address.js exports ${n}`);
  return M;
}

export const BR = '0123456789abcdef', BR2 = 'fedcba9876543210', AG = '0123456789abcdef0', UUID = '6f1d0c1e-1111-4222-8333-944455556666', HEX12 = '0a1b2c3d4e5f';
// [path, view, parts]: one or more of each row of the list (nav-plan-r2 section 4, contract C11), written by hand.
export const PAGES = [
  ['/board', 'board', []], ['/activity', 'activity', []], ['/machines', 'machines', []], ['/branches', 'branches', []], ['/ci', 'ci', []], ['/deploy', 'deploy', []],
  ['/reports', 'reports', []], ['/docs', 'docs', []], ['/handover', 'handover', []], ['/usage', 'usage', []], ['/accounts', 'accounts', []], ['/my-time', 'my-time', []],
  [`/activity/${AG}`, 'activity', [AG]], [`/activity/${UUID}`, 'activity', [UUID]], ['/activity/a', 'activity', ['a']], [`/activity/${'a'.repeat(64)}`, 'activity', ['a'.repeat(64)]],
  [`/branches/${BR}`, 'branches', [BR]],
  ['/ci/run1', 'ci', ['run1']], ['/ci/run1/job2', 'ci', ['run1', 'job2']], ['/ci/2026-12-29_1.a/E2E_Shard-1.x', 'ci', ['2026-12-29_1.a', 'E2E_Shard-1.x']], ['/ci/run1/.summary', 'ci', ['run1', '.summary']],
  ['/deploy/T-0072', 'deploy', ['T-0072']], ['/deploy/made%20up%20%2F%20item', 'deploy', ['made up / item']], ['/deploy/caf%C3%A9', 'deploy', ['café']],
  ['/docs/map', 'docs', ['map']], ['/docs/uml', 'docs', ['uml']], ['/docs/uml/states1', 'docs', ['uml', 'states1']], [`/docs/map/p_${HEX12}`, 'docs', ['map', `p_${HEX12}`]],
  [`/docs/file/f_${HEX12}`, 'docs', ['file', `f_${HEX12}`]], [`/docs/near/f_${HEX12}`, 'docs', ['near', `f_${HEX12}`]], ['/docs/flows', 'docs', ['flows']], ['/docs/flows/advanced3', 'docs', ['flows', 'advanced3']],
  ['/docs/graphs', 'docs', ['graphs']], ['/docs/graphs/cron-jobs', 'docs', ['graphs', 'cron-jobs']],
];
// Not a page, for the list and for the server. '//x' is apart: new URL() makes it '/', the old answer of the server.
export const NOT_PAGES = ['/nope', '/board/', '/board/x', '/board/T-', '/board/T-1234567890', '/board/T-1/x', '/board/t-1', '/ci/', '/ci/a/b/c', '/ci/Run1', '/ci/run1/', '/ci/run1/a%2Fb', '/prompts', '/threads', '/prompt', '/src/server.mjs', '/Board', '/boards', '/xboard', '/board.html',
  '/index.html/board', '/docs/map/p_1', `/docs/file/p_${HEX12}`, '/docs/none', '/docs/uml/UP', '/docs/flows/a/b', '/docs/graphs/1a', '/branches/xyz', `/branches/${BR.slice(1)}`, `/branches/${BR}0`, `/branches/${BR.toUpperCase()}`, '/branches/feature%2Fone', '/branches/feature/one',
  '/activity/a/b', '/activity/-a', `/activity/${'a'.repeat(65)}`, '/activity/a%2Fb', '/machines/x', '/reports/x', '/handover/x', '/usage/x', '/accounts/x', '/my-time/x', '/deploy/a/b', '/deploy/', '/login/x', '/api', '/config.json'];

// ---- the address bar ----
// A window with one tab's history as a browser keeps it: pushState cuts the entries in front, go() lands later with a popstate, and a new hash
// makes an entry with no state, a popstate and a hashchange. log: each entry made and each address changed in place, in order.
export function fakeWindow(start = '/', { state = null, before = [], after = [] } = {}) {
  const ORIGIN = 'http://desk.test'; const entries = [...before, { url: start, state }, ...after].map((e) => ({ url: new URL(e.url, ORIGIN).href, state: e.state ?? null })); let at = before.length;
  const log = [], left = [], ears = []; const url = () => new URL(entries[at].url); const text = (u) => u.pathname + u.search + u.hash;
  const listen = { addEventListener: (type, fn) => ears.push({ type, fn }), removeEventListener: (type, fn) => { const i = ears.findIndex((e) => e.type === type && e.fn === fn); if (i >= 0) ears.splice(i, 1); } };
  const doc = { ...listen, defaultView: null };
  const tell = (type, more = {}) => { for (const e of ears.filter((x) => x.type === type)) e.fn({ type, target: win, ...more }); };
  const travel = (to) => { if (to === at || to < 0 || to >= entries.length) return; const old = entries[at].url; at = to; const now = entries[at].url; tell('popstate', { state: entries[at].state }); if (old.split('#')[0] === now.split('#')[0] && old !== now) tell('hashchange', { oldURL: old, newURL: now }); };
  const same = (u) => { const n = new URL(u ?? entries[at].url, entries[at].url); if (n.origin !== ORIGIN) throw new Error(`SecurityError: ${n.href}`); return n; };
  const history = { get state() { return entries[at].state; }, get length() { return entries.length; }, scrollRestoration: 'auto',
    pushState(s, _t, u) { const n = same(u); entries.splice(at + 1); entries.push({ url: n.href, state: structuredClone(s) }); at++; log.push(['push', text(n)]); },
    replaceState(s, _t, u) { const n = same(u); if (n.href !== entries[at].url) log.push(['replace', text(n)]); entries[at] = { url: n.href, state: structuredClone(s) }; },
    go(n = 0) { log.gone.push(n); setTimeout(() => travel(at + n), 0); }, back() { setTimeout(() => travel(at - 1), 0); }, forward() { setTimeout(() => travel(at + 1), 0); } };
  Object.defineProperty(log, 'gone', { value: [] });
  const location = { origin: ORIGIN, protocol: 'http:', hostname: 'desk.test', host: 'desk.test', get pathname() { return url().pathname; }, get search() { return url().search; },
    get hash() { return url().hash; }, set hash(h) { const n = url(); n.hash = h; if (n.href === entries[at].url) return; const old = entries[at].url; entries.splice(at + 1); entries.push({ url: n.href, state: null }); at++; tell('popstate', { state: null }); tell('hashchange', { oldURL: old, newURL: n.href }); },
    get href() { return entries[at].url; }, set href(u) { left.push(String(u)); }, assign: (u) => left.push(String(u)), replace: (u) => left.push(String(u)), reload: () => left.push('reload'), toString: () => entries[at].url };
  const win = { ...listen, location, history, document: doc, URL, URLSearchParams, setTimeout, clearTimeout, queueMicrotask, console }; doc.defaultView = win; win.window = win;
  const bar = { win, doc, log, left, history, location, /** what the address bar shows */ get here() { return text(url()); }, get urls() { return entries.map((e) => text(new URL(e.url))); }, get at() { return at; }, get states() { return entries.map((e) => e.state); }, tell,
    /** the person presses Back or Forward */ back: async (n = 1) => { travel(at - n); await settle(); }, forward: async (n = 1) => { travel(at + n); await settle(); }, travel };
  return bar;
}
export const settle = async (n = 12) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
// Two entries next to each other never hold the same address.
export const noTwins = (bar) => { const u = bar.urls; for (let i = 1; i < u.length; i++) assert.notEqual(u[i], u[i - 1], `the same address twice in a row: ${u.join('  ')}`); };

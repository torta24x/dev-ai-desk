// Helper of TOP-T8 and TOP-T9 (T-0449 slice 2): the real public/index.html and all its module scripts on the wheel of clk-page.mjs (a clock that moves only by pass()),
// against a made-up desk that keeps the asks: each /api/board and /api/people with its x-desk-user, each write to storage, each call of a `change` handler of #me,
// each value the page gives to the `hidden` flag of the label around #me. Not a test: the CI glob is test/**/*.test.mjs.
import { answer, openPage } from './clk-page.mjs';

// Every board fixture carries `me`, as the local door does (server.mjs: me is null unless the door is public or sign-in is on).
export const tickets = (title) => [{ key: 'T-7', status: 'inbox', name: title, ownerWords: 'made up', fields: {}, version: 'V', category: 'C', feature: 'F', repo: 'alpha', priority: 'normal', createdAt: '2026-12-01T00:00:00Z' }];

// s: the state the test may change at any time.
//   owners, users, agents: the config of the board. known: the names the desk lets in (else 403 unknown_user). people: what /api/people answers as `users`.
//   peopleMode: ok | throw | text | nousers | hang. me, viewer: the keys of the answer (me: null is the local door). rev: changes the text of each board.
export async function whoPage(t, { storage = {}, seed = {}, modules = true } = {}) {
  const s = { owners: ['owner1'], users: ['owner1', 'agent1'], agents: [], known: ['owner1', 'agent1'], people: ['owner1'], peopleMode: 'ok', me: null, viewer: null, rev: 0, hold: null, ...seed };
  const log = []; const writes = []; const hiddenSets = []; const changes = { n: 0 }; let label = null; 
  const page = { s };
  const boardOf = (user) => ({ tickets: tickets(user === 'owner1' ? `Owner ticket rev${s.rev}` : `Agent-only ticket rev${s.rev}`), levels: [], statuses: [], moves: {}, activity: { agentsRunning: 0 }, me: s.me, ...(s.viewer ? { viewer: s.viewer } : {}), config: { title: 'Made up desk', users: s.users, owners: s.owners, agents: s.agents, maxBuilding: 8, transitions: [] } });
  const net = { answer: (path, method, opts) => {
    const p = String(path).split('?')[0]; const user = opts?.headers?.['x-desk-user'];
    if (p === '/api/board') { log.push({ path: p, user, hidden: label?.hidden }); return (async () => { if (s.hold && user === s.hold.user) await s.hold.gate;
      if (!s.known.includes(user)) return answer(403, { error: 'unknown_user', message: 'unknown user' }); return answer(200, boardOf(user)); })(); }
    if (p === '/api/people') { log.push({ path: p, user, hidden: label?.hidden }); if (s.peopleMode === 'throw') return Promise.reject(new TypeError('Failed to fetch')); if (s.peopleMode === 'hang') return new Promise(() => {});
      if (s.peopleMode === 'text') return answer(200, 'this is no json'); if (s.peopleMode === 'nousers') return answer(200, { list: [] }); return answer(200, { users: s.people }); }
    if (p === '/api/flow') return answer(200, { repos: [] });
    return answer(404, { error: 'not_found', message: 'not found' }); } };
  // The page is made in three steps: before (storage, my-time taken), loaded (the label and #me watched before the page script runs), then the page script.
  const before = (pg) => {
    const store = pg.storage; const set = store.setItem; store.setItem = (k, v) => { writes.push([k, String(v)]); set(k, v); };
    const was = globalThis.__clkImport; globalThis.__clkImport = async (n) => { const m = await was(n); if (n !== '/my-time.js') return m; return { ...m, mountMyTime: (o) => { page.mt = o; return { prime: async () => {}, show() {}, hide() {} }; } }; };
  };
  const loaded = (pg) => {
    const me = pg.doc.getElementById('me'); label = me.parentNode; let v = label.hidden; Object.defineProperty(label, 'hidden', { configurable: true, get: () => v, set(x) { v = Boolean(x); hiddenSets.push(v); } });
    let on = null; Object.defineProperty(me, 'onchange', { configurable: true, get: () => on, set(f) { on = typeof f === 'function' ? (...a) => { changes.n++; return f(...a); } : f; } });
    const add = me.addEventListener?.bind(me); me.addEventListener = (type, f, o) => add(type, type === 'change' ? (...a) => { changes.n++; return f(...a); } : f, o);
    const dis = me.dispatchEvent?.bind(me); me.dispatchEvent = (ev) => { if (ev?.type === 'change') changes.n++; return dis ? dis(ev) : true; };
  };
  const pg = await openPage(t, { modules, cards: false, net, before, loaded, storage: { ...storage } });
  Object.assign(page, { page: pg, log, writes, hiddenSets, changes, label: () => label });
  page.asks = (re = /./) => log.filter((a) => re.test(a.path)).map((a) => `${a.path.slice(5)} ${a.user ?? ''}`.trim());
  page.count = (re) => log.filter((a) => re.test(a.path)).length;
  // a later beat: the board text changes, the page reads it (an ask must come of it, else the test proves nothing)
  page.beat = async (n = 1) => { for (let i = 0; i < n; i++) { const was = page.count(/board/); s.rev++; await pg.pass(10_000); if (page.count(/board/) <= was) throw new Error('the page did not read a board in the beat'); } };
  page.text = () => pg.doc.body.textContent; page.me = () => pg.doc.getElementById('me'); page.names = () => page.me().options.map((o) => o.value);
  page.store = (k) => pg.storage.m.get(k) ?? null; page.sole = () => globalThis.DeskBoard.sole?.(); page.B = () => globalThis.DeskBoard;
  page.ready = async () => { let done = false; globalThis.DeskBoard.ready.then(() => { done = true; }); await pg.wheel.settle(); return done; };
  return page;
}

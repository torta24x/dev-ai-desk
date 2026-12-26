// The made-up answers of HND-T20 to HND-T24 (T-0247), in the row shapes of src/handover-contract.mjs, a made-up engine for the
// server and a page world on the fake document. Every name, id and path is made up. No real box, home, session or account is read.
import { CONTRACT, PHASES, say } from '../../src/handover-contract.mjs';
import { makeDocument } from '../fake-dom.mjs';

export const RUN1 = 'H-20261224-210000-aaaa', RUN2 = 'H-20261224-220000-bbbb', RUN3 = 'H-20261224-230000-cccc';
export const runRow = (id, more = {}) => ({ id, kind: 'dry', from: 'harbour', to: 'meadow', flowBefore: 'advanced2', flowAfter: 'advanced', startedBy: 'owner1', door: 'page', state: 'CLOSED', result: 'PASS', wait: null, failed: null,
  backOf: null, dir: `/made/up/handover/${id}`, contract: CONTRACT, engineSha: 'abc1234', createdAt: '2026-12-24T17:30:00.000Z', beatAt: '2026-12-24T17:30:20.000Z', closedAt: '2026-12-24T17:30:21.000Z', counts: { sessions: 2, agents: 1, others: 1, strays: 0, typers: 0 }, ...more });
export const session = (name, more = {}) => ({ name, pane: '%1', panePid: 100, claudePid: 101, procStart: '5001', sessionId: '00000001-0000-4000-8000-000000000000', why: null, cwd: '/made/up/alpha', args: ['--model', 'opus'], model: 'claude-opus-5-5', branch: 'feature/lamps', sha: 'abc1234',
  ticket: 'T-0001', status: 'idle', dialog: false, children: [], agents: [], workflows: [], crons: [], statusFile: null, transcript: { path: '/made/up/projects/x.jsonl', bytes: 10 }, ...more });
export const snapshotRow = (more = {}) => ({ at: '2026-12-24T17:30:10.000Z', others: [{ name: 'lamp-tunnel', command: 'sleep' }], strays: [], typers: [], proof: { held: false, holder: null, waiting: [] }, pushes: [], load: 3, versions: { tmux: '3.0a', claude: '2.1.329', clients: 1 }, notLooked: [], ...more });
export const check = (code, about, vars = {}) => ({ ...say(code, vars), about });
const phases = (now = null, state = 'now') => PHASES.map(({ n, name, label }) => ({ n, name, label, state: n === now ? state : now === null ? (n === 1 ? 'done' : 'next') : n < now ? 'done' : 'next' }));
export const viewOf = (run, more = {}) => ({ run, phases: phases(), alive: false, sessions: [session('crane', { agents: [{ id: 'a1', description: 'count the lamps', running: true }] }), session('quay', { pane: '%2', status: 'busy' })], snapshot: snapshotRow(),
  checks: [check('ok', 'tmux'), check('ok', 'sessions')], steps: [], ...more });
export const PASSED = () => viewOf(runRow(RUN1));
export const FAILED = () => viewOf(runRow(RUN2, { result: 'FAIL' }), { phases: phases(1, 'fail'), checks: [check('ok', 'tmux'), check('two_claudes', 'sessions', { names: ['crane'] }), check('typer_unheld', 'typers', { names: ['crontab'] }), check('proof_running', 'proof', { names: ['quay'] })],
  sessions: [session('crane', { why: 'two_claudes', sessionId: null }), session('quay')] });
export const RUNNING = () => viewOf(runRow(RUN3, { state: 'PREFLIGHT', result: null, closedAt: null, counts: null }), { phases: phases(1), alive: true, sessions: [], snapshot: null, checks: [] });
export const DEAD = () => ({ ...RUNNING(), alive: false });
export const LONG = (n = 60) => viewOf(runRow(RUN1, { counts: { sessions: n, agents: 0, others: 1, strays: 0, typers: 0 } }), { sessions: Array.from({ length: n }, (_, i) => session(`lamp-${String(i + 1).padStart(2, '0')}`, { pane: `%${i + 1}` })) });
export const CARD = 'HANDOVER CARD\nThe run folder is /made/up/handover\nDo not run cc-account during a run.\n';
export const CHOICES = { slots: ['harbour', 'meadow'], live: 'harbour', flow: 'advanced2', flows: ['medium', 'advanced', 'advanced2', 'advanced3'] };

/** An engine with the calls of openHandover. Every call is in `calls`; views = newest first. A method that is not in the contract for the page throws. */
export function fakeEngine({ views = [PASSED()], card = CARD, choices = CHOICES, begin = null, launch = null } = {}) {
  const e = { calls: [], views, made: 0 }; const said = (name, ...a) => { e.calls.push([name, ...a]); };
  const find = (id) => (id === null || id === undefined ? e.views[0] ?? null : e.views.find((v) => v.run.id === id) ?? null);
  Object.assign(e, { view: (id = null) => { said('view', id); return find(id); }, history: () => { said('history'); return e.views.map((v) => v.run); }, card: (id = null) => { said('card', id); return find(id) ? card : null; }, choices: async () => { said('choices'); return choices; }, doctor: async () => { said('doctor'); return []; },
    begin: (o) => { said('begin', o); if (begin) return begin(o, e); const v = RUNNING(); v.run = { ...v.run, id: `H-20261224-23000${++e.made}-dddd`, from: o.from, to: o.to, flowAfter: o.flowAfter, startedBy: o.startedBy, door: o.door }; e.views = [v, ...e.views]; return v.run; },
    launch: async (id) => { said('launch', id); if (launch) return launch(id, e); return find(id).run; }, run: async (id) => { said('run', id); return find(id); }, end: () => {} });
  e.did = (...names) => e.calls.filter(([n]) => names.includes(n)); return e;
}
export const answer = (views = [PASSED()], more = {}) => ({ runs: views.map((v) => v.run), last: views[0] ?? null, card: views.length ? CARD : null, choices: CHOICES, ...more });

// ---- the page on the fake document ----
const flush = () => new Promise((r) => setImmediate(r));
export const data = (n, k) => { const key = k.replace(/-(\w)/g, (_, c) => c.toUpperCase()); return n?.dataset[key] ?? n?.getAttribute(`data-${k}`) ?? undefined; };
export const NOW = Date.parse('2026-12-24T18:00:00.000Z'); // half an hour after every made-up run began
/** Two things of a browser that the shared fake document does not have, and the page needs: text set on a node stays when a child is added to it, and a list has the value of its picked line. */
function asBrowser(document) {
  const mk = document.createElement; document.createElement = (tag) => { const n = mk(tag);
    Object.defineProperty(n, 'textContent', { configurable: true, enumerable: false, get: () => n.kids.map((c) => c.textContent).join(''), set: (v) => { n.kids = []; if (String(v)) n.append(document.createTextNode(v)); } });
    if (tag === 'select') { let v = null; const has = (x) => n.kids.some((o) => o.value === x); Object.defineProperty(n, 'value', { configurable: true, enumerable: false, get: () => (v !== null && has(v) ? v : n.kids[0]?.value ?? ''), set: (x) => { v = String(x); } }); } return n; };
}
/** state.list = the answer of GET /api/handover (or an Error); state.runs = id -> answer of GET /api/handover/<id>, else the last run of the list; state.post = a value, an Error or a function; state.there = the word of the board; state.watching = somebody looks at the desk. */
export async function handoverWorld(t, load, given = {}) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] }); const document = makeDocument(); asBrowser(document); const state = { list: answer(), runs: {}, post: { ...RUNNING().run }, there: true, watching: true, now: NOW, ...given }; const calls = [];
  const location = { hash: '', pathname: '/', search: '' }; const go = (_s, _t, url) => { location.hash = String(url).includes('#') ? String(url).slice(String(url).indexOf('#')) : ''; }; const win = { document, location, history: { replaceState: go, pushState: go }, addEventListener() {}, removeEventListener() {} };
  const root = document.createElement('main'), tab = document.createElement('button'); root.setAttribute('id', 'handoverMain'); tab.setAttribute('id', 'hoTab'); tab.hidden = true; root.hidden = true; document.body.append(tab, root);
  const give = async (x) => { const v = await x; if (v instanceof Error) throw v; return v === undefined ? v : JSON.parse(JSON.stringify(v)); };
  const api = async (method, path, body) => { calls.push({ method, path, body }); const p = new URL(path, 'http://desk').pathname; if (method === 'POST' && p === '/api/handover/dry-run') return give(typeof state.post === 'function' ? state.post(body) : state.post); if (method === 'GET' && p === '/api/handover') return give(state.list);
    const id = /^\/api\/handover\/(H-[\w-]+)$/.exec(p)?.[1]; if (method === 'GET' && id && state.list instanceof Error) return give(state.list); if (method === 'GET' && id && state.runs[id]) return give(state.runs[id]); if (method === 'GET' && id && state.list.last?.run.id === id) return give({ ...state.list.last, card: state.list.card }); throw Object.assign(new Error('no such route'), { code: 'not_found', status: 404 }); };
  const page = load.mountHandover({ document, root, tab, api, win, there: async () => { if (state.there instanceof Error) throw state.there; return state.there; }, watching: () => state.watching, now: () => state.now });
  const settle = async () => { for (let i = 0; i < 5; i++) { await flush(); t.mock.timers.tick(1); } await flush(); }; const tick = async (ms) => { await flush(); state.now += ms; t.mock.timers.tick(ms); await settle(); };
  const shown = (n) => { for (let y = n; y && y !== document; y = y.parentNode) if (y.hidden) return false; return true; }; const cells = (tr) => tr.querySelectorAll('td').map((c) => c.textContent.trim());
  const x = { document, root, tab, calls, state, page, settle, tick, win, location,
    all: (id) => root.querySelectorAll(`[data-testid="${id}"]`).filter(shown), one: (id) => x.all(id)[0] ?? null, asked: (method, re = /./) => calls.filter((c) => c.method === method && re.test(c.path)),
    rows: (id) => (x.one(id)?.querySelectorAll('tbody')[0]?.querySelectorAll('tr') ?? []).map(cells), phases: () => x.one('handover-phases').querySelectorAll('li').map((p) => data(p, 'state')), result: () => ({ level: data(x.one('handover-result'), 'level') ?? '', text: x.one('handover-result').textContent }), alert: () => x.one('handover-alert')?.textContent ?? '', dry: () => x.one('handover-dry'), tabOf: (key) => x.one(`handover-tab-${key}`), go: async (key) => x.press(x.tabOf(key)), runButton: (id) => x.one('handover-history').querySelectorAll('button').find((b) => data(b, 'run') === id),
    pick: async (id, value) => { const s = x.one(`handover-${id}`); s.value = value; await x.fire(s, 'input'); await x.fire(s, 'change'); }, text: () => { const out = []; const down = (n) => { if (n.hidden) return; if (!n.kids.length) out.push(n.textContent); else n.kids.forEach(down); }; down(root); return out.join(' '); },
    fire: async (n, type, init = {}) => { let ev = null; document.fire(n, type, init).then((v) => { ev = v; }); await settle(); return ev; } /* not waited for: an answer may be held back */, press: async (n) => { if (n.disabled) return; await x.fire(n, 'click', { button: 0, detail: 1 }); },
    force: async (n) => { await x.fire(n, 'click', { button: 0, detail: 1 }); }, key: async (n, key) => { n.focus(); return x.fire(n, 'keydown', { key }); }, prime: async () => { const p = page.prime(); await settle(); await p; await settle(); },
    open: async () => { await x.prime(); root.hidden = false; const b = page.show(); await settle(); await b; await settle(); } };
  t.after(() => { try { page.hide(); } catch { /* it never opened */ } }); return x;
}

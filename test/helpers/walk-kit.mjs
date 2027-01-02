// Dev Desk T-0448 helper of the WLK tests (no test in here): the two Settings screens (Modules, Connectors) on the fake page, with a made-up desk behind one api.
// Nothing real: no port, no desk, no file, no clock. `later` collects the fns; a test runs them by hand. The repo is public: made-up names and markers only.
import assert from 'node:assert/strict';
import { browserPage } from './bab-dom.mjs';
import { KINDS } from '../../src/connectors-contract.mjs';
import { mountConnectors } from '../../public/connectors.js';
import { mountModules } from '../../public/modules.js';

for (const k of ['DESK_CONFIG', 'DESK_HOME', 'DESK_PIPELINE']) delete process.env[k]; // a test never reads the live desk
export const PASS = 'made up words';
export const IDLE = 300000;
export const settle = async (n = 8) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };
export const refuse = (code, more = {}, status = 403) => Object.assign(new Error(more.message ?? code), { code, status, reason: more.reason, faults: more.faults, body: { error: code, ...more } });
export const marker = () => ['zz', 'mark-', [...Array(24)].map(() => 'abcdefghijklmnopqrstuvwxyz'[Math.floor(Math.random() * 26)]).join('')].join('');
export const mod = (kind, label, state, more = {}) => ({ kind, label, about: `About ${label}`, state, reason: null, fix: null, status: state === 'on' ? { ok: true } : null, needs: [], uses: [], neededBy: [], live: true, fixed: false, instances: 'one', found: false, tabs: [], jobs: [], data: [], fields: [], secrets: [], ...more });
export const MODULE_OF = { repo: 'repos', github: 'github', server: 'server', claude: 'claude', public: 'public', notify: 'notify' };
const SAYS = (s) => JSON.stringify(s);

// opts: modules (list of the made-up answer), list (connector rows), replies (path -> value | fn(body, n) | [v1, v2, ...] | Error), owner, width, autoOn (a new connector switches its module on, as a fresh desk does),
//       rowLive (live of a new row: a value, or fn(row, st) asked at each answer), a reply 'applied' (done by the desk, then no answer), showModal (give the dialog a showModal that only sets open), start ('modules' | 'connectors')
export async function walkDesk({ modules = [], list = [], replies = {}, owner = true, width = 1920, autoOn = false, start = 'modules', checklist = [], restartOnAdd = false, rowLive = true } = {}) {
  const p = browserPage({ width, height: 1080 }), sent = [], laters = [], addresses = [], removals = [], dialogs = [], consoleCalls = []; const root = p.el('main', { id: 'setMain' }), box = p.el('div'), tab = p.el('button'); p.body.append(tab, root); root.append(box);
  const st = { modules: structuredClone(modules), list: structuredClone(list), n: 0, checklist, restart: false }, hits = new Map();
  const made = p.doc.createElement;
  Object.defineProperty(p.doc, 'createElement', { configurable: true, value: (tag) => { const n = made.call(p.doc, tag); if (tag === 'dialog') { dialogs.push(n); let cur = n.parentNode; Object.defineProperty(n, 'parentNode', { configurable: true, enumerable: false, get: () => cur, set(v) { if (cur && v !== cur) removals.push(n); cur = v; } }); } return n; } });
  for (const k of ['log', 'info', 'warn', 'error', 'debug']) { const was = console[k]; console[k] = (...a) => { consoleCalls.push(a.map(String).join(' ')); }; d_restore.push(() => { console[k] = was; }); }
  const answer = () => ({ kinds: structuredClone(KINDS), connectors: structuredClone(st.list).map((r) => (typeof rowLive === 'function' ? { ...r, live: rowLive(r, st) } : r)), checklist: structuredClone(st.checklist), audit: [], broken: null, restart: st.restart });
  const by = (kind) => st.modules.find((m) => m.kind === kind);
  const defaults = {
    'GET /api/modules': () => ({ fresh: false, modules: structuredClone(st.modules) }),
    'GET /api/connectors': () => answer(),
    'POST /api/connectors': (b) => {
      const c = b.connector; const at = st.list.findIndex((r) => r.id === c.id);
      if (c.id && at >= 0) { const was = st.list[at]; st.list[at] = { ...was, ...c, secrets: { ...was.secrets } }; const k = KINDS[c.kind]; for (const f of k.fields.filter((x) => x.address)) if (c[f.key] !== was[f.key]) for (const s of k.fields.filter((x) => x.secret)) st.list[at].secrets[s.key] = 'not set'; return answer(); }
      if (st.list.some((r) => r.kind === c.kind && r.name === c.name)) throw refuse('bad_connector', { message: 'not a good connector', faults: [{ at: 'connector.name', code: 'double_name' }] }, 400);
      const secrets = Object.fromEntries(KINDS[c.kind].fields.filter((f) => f.secret).map((f) => [f.key, 'not set']));
      if (restartOnAdd) st.restart = true; st.list.push({ secrets, test: null, fromConfig: [], live: typeof rowLive === 'function' ? true : rowLive, ...c, id: `c_${(++st.n).toString(16).padStart(12, '0')}` });
      if (autoOn && by(MODULE_OF[c.kind]) && by(MODULE_OF[c.kind]).state === 'off') by(MODULE_OF[c.kind]).state = 'on'; return answer();
    },
    'POST /api/connectors/secret': (b) => { const r = st.list.find((x) => x.id === b.id); if (r) r.secrets[b.field] = 'set'; return { id: b.id, field: b.field, state: 'set' }; },
    'POST /api/connectors/test': () => ({ test: { ok: true } }),
  };
  const counts = new Map();
  const api = async (method, path, body) => {
    sent.push({ method, path, body: body === undefined ? undefined : structuredClone(body) }); if (!owner) throw refuse('not_found', {}, 404); const key = `${method} ${path}`, n = (counts.get(key) ?? 0) + 1; counts.set(key, n); let r = replies[key] ?? replies[path];
    if (Array.isArray(r)) r = r[Math.min(n, r.length) - 1]; if (typeof r === 'function') r = r(body, n); if (r && typeof r.then === 'function') r = await r; if (r instanceof Error) throw r; if (r === 'applied') { await does(method, path, body); throw new Error('no answer'); } if (r !== undefined) return r === 'pending' ? new Promise(() => {}) : structuredClone(r);
    return does(method, path, body);
  };
  // What the desk does by itself. A reply 'applied' does it too, and then the answer is lost.
  const does = (method, path, body) => {
    const key = `${method} ${path}`, m = /^\/api\/modules\/([^/]+)\/(connect|secret|test|disconnect)$/.exec(path); if (method === 'POST' && m) {
      const mm = by(m[1]); if (m[2] === 'connect') { if (mm && mm.live !== false) mm.state = 'on'; return { ok: true, state: mm?.state ?? 'on', again: false }; } if (m[2] === 'secret') { const s = mm?.secrets.find((x) => x.key === body.key); if (s) s.set = true; return { ok: true, set: true }; } return { ok: true };
    }
    const f = defaults[key]; if (!f) throw refuse('not_found', {}, 404); return f(body);
  };
  const later = (fn, ms) => { laters.push({ fn, ms }); return laters.length; };
  let conn; let mods;
  conn = mountConnectors({ document: p.doc, root: box, tab, isOwner: () => owner, api, later, win: p.win, onChange: () => mods?.refresh(), moduleOf: (k) => mods?.moduleOf?.(k) ?? null });
  mods = mountModules({ document: p.doc, root, connectors: conn, connectorsBox: box, api, isOwner: () => owner, address: { set: (parts) => addresses.push(parts.join('/')) }, later, win: p.win });
  await conn.prime().catch(() => {}); await mods.prime().catch(() => {}); await mods.page.show(); await settle();
  const q = (sel, from = root) => from.querySelector(sel), id = (x) => `[data-testid="${x}"]`, row = (kind) => q(`.modrow[data-kind="${kind}"]`), has = (kind, x) => q(id(x), row(kind));
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : null), tid = (x) => q(id(x));
  const press = async (n) => { assert(n, 'the control is there'); p.press(n); await settle(); };
  const type = (n, v) => { assert(n, 'the box is there'); n.value = v; p.fire(n, 'input'); };
  const key = async (n, k) => { const ev = p.fire(n ?? p.doc.activeElement, 'keydown', { key: k }); await Promise.all(ev.waits); await settle(); return ev; };
  const d = {
    p, m: mods, c: conn, root, box, sent, laters, addresses, removals, dialogs, consoleCalls, st, q, id, tid, row, has, text, press, type, key,
    posts: () => sent.filter((c) => c.method === 'POST'), names: () => sent.filter((c) => c.method === 'POST').map((c) => c.path.replace('/api/', '')), gets: () => sent.filter((c) => c.method === 'GET').length,
    dlg: () => q(id('con-dlg')), step: () => tid('walk-step')?.getAttribute('data-step') ?? null, count: () => text(tid('walk-count')), steps: () => tid('walk-steps')?.querySelectorAll('li').map((li) => li.getAttribute('data-step')) ?? [],
    fault: () => text(tid('con-fault')), active: () => p.doc.activeElement?.getAttribute?.('data-testid') ?? null, result: () => tid('walk-result')?.getAttribute('data-result') ?? null,
    idle: () => laters.filter((l) => l.ms === IDLE), fireIdle: async (which = 'newest') => { const l = d.idle(); const one = which === 'newest' ? l.at(-1) : l[0]; assert(one, 'an idle call was made'); one.fn(); await settle(); },
    pass: async (word = PASS) => { type(tid('con-pass'), word); await press(tid('con-save')); },
    toConnectors: async () => { await press(tid('set-connectors')); }, toModules: async () => { await press(tid('set-modules')); },
    fill: (o) => { for (const [k, v] of Object.entries(o)) type(tid(`con-f-${k}`), v); },
    hidden: async (on = true) => { Object.defineProperty(p.doc, 'visibilityState', { configurable: true, value: on ? 'hidden' : 'visible' }); Object.defineProperty(p.doc, 'hidden', { configurable: true, value: on }); p.fire(p.doc, 'visibilitychange'); await settle(); },
    pagehide: async () => { p.fire(p.win, 'pagehide'); await settle(); },
    // where a marker may be: a value, an own text, an attribute (data-* too), the address parts, a console call, a request body (by path in `allowed`)
    scan: (m) => { const out = []; const walk = (n) => { const own = n.tagName === '#TEXT' ? n._text ?? '' : ''; const attrs = [...(n.attributes?.values?.() ?? [])].map((a) => (typeof a === 'string' ? a : `${a.name}=${a.value}`)).join(' '); if (`${n.value ?? ''} ${own} ${attrs}`.includes(m)) out.push(n.tagName); for (const k of n.kids ?? []) walk(k); }; walk(p.body); if (addresses.some((a) => a.includes(m))) out.push('address'); if (consoleCalls.some((c) => c.includes(m))) out.push('console'); return out; },
    inBodies: (m) => sent.filter((c) => SAYS(c.body ?? {}).includes(m)).map((c) => c.path),
    later1: () => settle(),
  };
  if (start === 'connectors') await d.toConnectors();
  return d;
}
const d_restore = [];
export const restoreConsole = () => { while (d_restore.length) d_restore.pop()(); };

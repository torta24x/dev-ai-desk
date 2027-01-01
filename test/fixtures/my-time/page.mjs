// T-0429 (MYT-T13): mountMyTime of public/my-time.js on the fake DOM of test/fake-dom.mjs, with made-up answers of the desk. Invented names only.
import { readFileSync } from 'node:fs';
import { makeDocument } from '../../fake-dom.mjs';

export const VIEW = JSON.parse(readFileSync(new URL('./view.json', import.meta.url), 'utf8'));
export const clone = (x) => structuredClone(x);
export const all = (n, pred, out = []) => { if (n && n.tagName !== '#TEXT' && pred(n)) out.push(n); for (const k of n?.kids ?? []) all(k, pred, out); return out; };
export const idOf = (n) => n.getAttribute?.('data-testid') ?? n.dataset?.testid ?? null;
export const byId = (from, id) => all(from, (n) => idOf(n) === id);
export const one = (from, id) => byId(from, id)[0] ?? null;
export const txt = (n) => String(n?.textContent ?? '');
export const attr = (n, k) => n.getAttribute?.(k) ?? n.dataset?.[k.replace(/^data-/, '')] ?? null;
export const settle = () => new Promise((r) => setTimeout(r, 12));
export const hmOf = (s) => { const m = /(\d+):(\d\d)/.exec(s); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };

export async function mount({ view = VIEW, bar = { bars: [], usedMs: VIEW.totalMs }, there = async () => true, watching = () => true, where = () => ({ view: 'board', ticket: null }), post = null, get = null, clock = { t: VIEW.now }, confirm = () => true, chosen = undefined } = {}) {
  const document = makeDocument(); const root = document.createElement('main'), tab = document.createElement('button'), count = document.createElement('span'), barEl = document.createElement('div');
  tab.hidden = true; barEl.hidden = true; document.body.append(root, tab, barEl); tab.append(count);
  const calls = [], timers = [], listeners = [], opened = []; const state = { view: clone(view), bar: clone(bar) };
  // every answer of the desk carries the set-up of now beside the shown day
  state.view.setup ??= { groups: state.view.groups.map(({ id, name, limitMin, members }) => ({ id, name, limitMin, members: clone(members) })), settings: clone(state.view.settings) };
  const api = async (method, path, body) => {
    calls.push({ method, path, body: body === undefined ? undefined : clone(body) });
    if (method === 'GET' && path === '/api/my-time/bar') return clone(state.bar);
    if (method === 'GET' && path.startsWith('/api/my-time')) { if (get) { const a = get(path); if (a) return a; } return clone(state.view); }
    if (post) { const a = post(method, path, body, state); if (a !== undefined) return a; }
    if (path === '/api/my-time/groups') { state.view.rev += 1; return clone(state.view); } if (path === '/api/my-time/beat' || path === '/api/my-time/dismiss') return { ok: true }; return clone(state.view);
  };
  const schedule = (fn, ms) => { const t = { fn, ms, live: true }; timers.push(t); return () => { t.live = false; }; };
  const win = { listeners, addEventListener: (type, fn, opt) => listeners.push({ type, fn, opt }), removeEventListener: (type, fn) => { const i = listeners.findIndex((l) => l.type === type && l.fn === fn); if (i >= 0) listeners.splice(i, 1); }, confirm: (...a) => { win.asked = (win.asked ?? 0) + 1; return confirm(...a); }, asked: 0,
    fire: (type, ev = {}) => listeners.filter((l) => l.type === type).forEach((l) => l.fn({ type, ...ev })) };
  const { mountMyTime } = await import('../../../public/my-time.js');
  const page = mountMyTime({ document, root, tab, count, bar: barEl, api, there, schedule, watching: (...a) => watching(...a), win, where: () => where(), chosen, openTicket: (k) => opened.push(k), now: () => clock.t });
  const press = async (n) => { await document.fire(n, 'click'); await settle(); }; const key = async (n, k) => { await document.fire(n, 'keydown', { key: k }); await settle(); };
  const live = (ms) => timers.filter((t) => t.live && (ms === undefined || t.ms === ms));
  const run = async (ms) => { for (const t of live(ms)) await t.fn(); await settle(); };
  const rows = () => byId(root, 'mt-row'); const row = (name) => rows().find((r) => txt(one(r, 'mt-name')).includes(name));
  return { document, root, tab, count, bar: barEl, api, calls, timers, listeners, win, page, press, key, run, live, rows, row, clock, state, opened, posts: (p) => calls.filter((c) => c.method === 'POST' && (!p || c.path === p)), gets: (p) => calls.filter((c) => c.method === 'GET' && (!p || c.path === p)) };
}

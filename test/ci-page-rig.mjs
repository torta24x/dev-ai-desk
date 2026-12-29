// Shared, no test in here (T-0329, 2026-12-29): the CI view (public/ci.js) in the made-up DOM over a made-up server that answers with test/fixtures/ci-shape/shape.mjs, for DCI-T88 to T94.
import assert from 'node:assert/strict';
import { makeDocument } from './fake-dom.mjs';
import { LIST, NOW, RUNS } from './fixtures/ci-shape/shape.mjs';

export const doc = makeDocument(); globalThis.document ??= doc;
const { createCi } = await import('../public/ci.js');
export const settle = () => new Promise((r) => setTimeout(r, 4));
export async function until(cond, what = 'the page') { for (let i = 0; i < 300; i++) { if (cond()) return; await settle(); } assert.fail(`waited for ${what}`); }
export const queryOf = (path) => Object.fromEntries(new URLSearchParams(path.split('?')[1] ?? ''));
export const walk = (root) => { const out = []; const go = (x) => { for (const c of x.children ?? []) if (c.tagName !== '#TEXT') { out.push(c); go(c); } }; go(root); return out; };
export const shown = (n) => { for (let x = n; x && x !== doc; x = x.parentNode) if (x.hidden || x.hasAttribute?.('hidden')) return false; return true; };
export const memory = (start = {}) => { const m = new Map(Object.entries(start)); return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
// What the server of plan 3.5 does with the filters, for the rows of the example.
export function answerOf(list, path) {
  const q = queryOf(path); const fits = (r) => (!q.state || q.state === 'all' || (q.state === 'noskip' ? r.state !== 'skipped' : r.state === q.state)) && ['workflow', 'repo', 'event', 'branch', 'actor'].every((k) => !q[k] || r[k] === q[k]) && (!q.q || [r.title, r.branch, r.sha, r.workflow].some((v) => String(v ?? '').toLowerCase().includes(q.q.toLowerCase())));
  const rows = list.runs.filter(fits); const n = (o) => rows.filter((r) => r.origin === o).length; return { ...list, runs: rows.filter((r) => !q.source || q.source === 'all' || r.origin === q.source), counts: list.fixed ?? { all: rows.length, local: n('local'), github: n('github') } };
}
export const LOG_TEXT = 'first line\nError: made-up failure\nlast line\n';
// clock, navigate: given to createCi only when they are here. list: () => the list answer or { status }; runs: id -> run.
export function page({ list = () => LIST, runs = RUNS, storage = memory(), clock, navigate, slow = null, log = () => LOG_TEXT, logStep = undefined, hash = '' } = {}) {
  let now = NOW; const timers = [], asked = []; const schedule = (fn, ms) => { const x = { fn, ms, live: true }; timers.push(x); return () => { x.live = false; }; };
  const api = async (path) => {
    asked.push(path); await slow?.(path); const [p] = path.split('?'); let m;
    if (p === '/api/ci/runs') { const a = list(path); return a.status ? a : { status: 200, etag: null, body: answerOf(a, path) }; }
    if ((m = /^\/api\/ci\/runs\/([^/]+)\/log$/.exec(p))) { const text = log(path); if (typeof text !== 'string') return text; return { status: 200, etag: null, body: { job: queryOf(path).job, from: 0, to: text.length, size: text.length, eof: true, truncatedHead: false, text, ...(logStep === undefined ? {} : { step: logStep }) } }; }
    const r = runs[/^\/api\/ci\/runs\/([^/]+)$/.exec(p)?.[1]]; return r ? { status: 200, etag: null, body: structuredClone(typeof r === 'function' ? r() : r) } : { status: 404, etag: null, body: { error: 'not_found' } };
  };
  const el = doc.createElement('div'); doc.body.append(el); const location = { hash }; const ci = createCi({ document: doc, api, now: () => now, schedule, location, user: () => 'owner1', storage, ...(clock ? { clock } : {}), ...(navigate ? { navigate } : {}) }); ci.render(el);
  const all = (sel, root = el) => root.querySelectorAll(sel).filter(shown); const s = { ci, el, asked, timers, location, storage, all, one: (sel, root = el) => { const n = all(sel, root)[0]; assert.ok(n, `${sel} is on the page`); return n; } };
  s.has = (sel, root) => all(sel, root).length > 0; s.lists = () => asked.filter((p) => p.split('?')[0] === '/api/ci/runs'); s.logs = () => asked.filter((p) => /\/log\?/.test(p)); s.live = (ms) => timers.filter((x) => x.live && (ms === undefined || x.ms === ms)); s.fire = async (ms) => { for (const x of s.live(ms)) await x.fn(); await settle(); };
  s.rows = () => all('.cirow'); s.row = (id) => { const r = s.rows().find((x) => x.dataset.run === id); assert.ok(r, `the row ${id}`); return r; }; s.later = (ms) => { now += ms; };
  s.button = (text, root = el) => { const b = all('button', root).find((x) => (text instanceof RegExp ? text.test(x.textContent.trim()) : x.textContent.trim() === text)); assert.ok(b, `the button ${text}`); return b; }; s.pick = async (label, value) => { const sel = all('select').find((x) => x.getAttribute('aria-label') === label); assert.ok(sel, `the menu ${label}`); sel.value = value; await doc.fire(sel, 'change'); await settle(); return sel; };
  s.list = async () => { ci.show({}); await until(() => s.rows().length > 0, 'the rows'); return s; }; s.open = async (id, job) => { ci.show({ id, ...(job ? { job } : {}) }); await until(() => s.has('.cijobs'), `the run ${id}`); await settle(); return s; }; s.done = () => { ci.destroy(); el.remove(); }; return s;
}
// The key that is chosen on the left of a run page.
export const current = (s) => s.all('[data-job]').filter((n) => n.getAttribute('aria-current') === 'true').map((n) => n.dataset.job);

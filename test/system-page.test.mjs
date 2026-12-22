// FLW-T50 [sev:high] Dev Desk T-0122: the System tab, public/system.js and public/system.css.
// Owner words (2026-12-13, verbatim): "the system information like queue server, htop information every 30 seconds, Mac htop information every 30 seconds." and "put chunks in front of the user, not everything ... the tab has to be on top".
// FLW-T50 §1 helpers fmtBytes, pct, machineLabel.
// FLW-T50 §2 one section per machine with CPU, RAM, three loads and cores, numbers first; processes closed by default, rows in the order sent.
// FLW-T50 §3 refresh: first GET on show, interval = the answer's refreshMs, redraw on fire, open list stays open, hide cancels.
// FLW-T50 §4 stale, no system numbers, off, failed refresh.
// FLW-T50 §5 system.css: every font size on --fs-bump.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeDocument } from './fake-dom.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let S = null;
try { S = await import('../public/system.js'); } catch { /* red until W2 */ }
const sys = () => { assert.ok(S, 'public/system.js exists'); return S; };

const GB = 2 ** 30;
const flat = (s) => String(s).replace(/\s+/g, '');
const all = (n, pred, out = []) => { if (pred(n)) out.push(n); for (const k of n.kids ?? []) all(k, pred, out); return out; };
const settle = () => new Promise((r) => setTimeout(r, 15));
const top = (n) => Array.from({ length: n }, (_, i) => ({ pid: 100 + i, cpu: 50 - i, mem: 2 + i / 10, cmd: `proc${i}` }));
const machine = (extra = {}) => ({ name: 'qserver', at: 1_000_000, stale: false, cpu: 37, cores: 24, mem: { used: Math.round(41.2 * GB), total: 125 * GB }, load: [3.5, 5.6, 6.9], top: top(10), ...extra });
const ANSWER = (machines, extra = {}) => ({ refreshMs: 30000, machines, ...extra });

function mount(answers, { clock = () => '02:14' } = {}) {
  const document = makeDocument(); const root = document.createElement('main'); document.body.append(root);
  const calls = []; const timers = []; let i = 0;
  const api = async (method, path) => { calls.push([method, path]); const a = answers[Math.min(i++, answers.length - 1)]; if (a instanceof Error) throw a; return a; };
  const schedule = (fn, ms) => { const t = { fn, ms, live: true }; timers.push(t); return () => { t.live = false; }; };
  // Δ 2026-12-21 (T-0171, owner 12-21 "with manual refresh option on dev desk"): a fake age timer; the default (setInterval) would keep the test process alive. Old: none.
  const m = sys().mountSystem({ document, root, api, schedule, ageSchedule: () => () => {}, clock });
  const live = () => timers.filter((t) => t.live);
  const sections = () => all(root, (n) => n.dataset?.machine);
  const proc = (sec) => all(sec, (n) => n.tagName === 'DETAILS' && n.classList.contains('sysproc'))[0];
  return { document, root, calls, timers, live, m, sections, proc };
}

test('FLW-T50 helpers: fmtBytes in GB with one decimal and no trailing .0, pct rounded with a percent sign, machineLabel upper-cases the first letter', () => {
  const { fmtBytes, pct, machineLabel } = sys();
  assert.equal(fmtBytes(Math.round(41.2 * GB)), '41.2 GB'); assert.equal(fmtBytes(125 * GB), '125 GB');
  assert.equal(pct(37), '37%'); assert.equal(pct(36.6), '37%'); assert.equal(pct(0), '0%');
  assert.equal(machineLabel('mac'), 'Mac'); assert.equal(machineLabel('qserver'), 'Qserver');
});

test('FLW-T50 show() asks /api/system once and draws one section per machine with CPU, RAM, three loads and the cores, number first', async () => {
  const x = mount([ANSWER([machine(), machine({ name: 'mac', cpu: 21.5, cores: 10, mem: { used: 9 * GB, total: 16 * GB }, load: [1.2, 1.5, 1.7] })])]);
  x.m.show(); await settle();
  assert.deepEqual(x.calls, [['GET', '/api/system']]);
  assert.deepEqual(x.sections().map((s) => s.dataset.machine), ['qserver', 'mac']);
  const q = flat(x.sections()[0].textContent);
  for (const w of ['CPU 37%', 'RAM 41.2 / 125 GB', '3.5', '5.6', '6.9', '24 cores']) assert.ok(q.includes(flat(w)), `qserver section lacks "${w}": ${x.sections()[0].textContent}`);
  assert.ok(x.root.classList.contains('sysmain'), 'root has class sysmain');
});

test('FLW-T50 the process list is closed by default, says "Top processes 10", and holds 10 rows in the order sent', async () => {
  const x = mount([ANSWER([machine()])]); x.m.show(); await settle();
  const d = x.proc(x.sections()[0]); assert.ok(d, 'details.sysproc exists');
  assert.ok(!d.open && !d.hasAttribute('open'), 'closed by default');
  const sum = all(d, (n) => n.tagName === 'SUMMARY')[0]; assert.equal(flat(sum.textContent), flat('Top processes 10'));
  const rows = all(d, (n) => n.tagName === 'TR' && all(n, (c) => c.tagName === 'TD').length);
  assert.equal(rows.length, 10);
  assert.deepEqual(rows.map((r) => all(r, (c) => c.tagName === 'TD')[1].textContent), top(10).map((t) => t.cmd));
  assert.ok(['PID', 'Command', 'CPU %', 'Mem %'].every((h) => flat(d.textContent).includes(flat(h))), 'column heads');
});

test('FLW-T50 the schedule uses the refreshMs the answer sent; firing it asks again and redraws', async () => {
  const x = mount([ANSWER([machine()], { refreshMs: 12000 }), ANSWER([machine({ cpu: 88 })], { refreshMs: 12000 })]);
  x.m.show(); await settle();
  assert.equal(x.live().length, 1, 'exactly one live timer'); assert.equal(x.live()[0].ms, 12000);
  await x.live()[0].fn(); await settle();
  assert.equal(x.calls.length, 2); assert.ok(flat(x.root.textContent).includes('CPU88%'), 'redrawn with the new number');
  const d = mount([ANSWER([machine()])]); d.m.show(); await settle(); assert.equal(d.live()[0].ms, 30000);
});

test('FLW-T50 an opened process list stays open after a redraw, per machine; hide() cancels the timer', async () => {
  const x = mount([ANSWER([machine(), machine({ name: 'mac' })]), ANSWER([machine(), machine({ name: 'mac' })])]);
  x.m.show(); await settle();
  const d = x.proc(x.sections()[0]); d.open = true; d.ontoggle?.(); await x.document.fire(d, 'toggle');
  await x.live()[0].fn(); await settle();
  assert.ok(x.proc(x.sections()[0]).open || x.proc(x.sections()[0]).hasAttribute('open'), 'qserver list still open');
  assert.ok(!x.proc(x.sections()[1]).open, 'mac list still closed');
  x.m.hide(); assert.equal(x.live().length, 0);
});

// Δ 2026-12-21 (T-0158): re-pinned by owner 12-21 "refresh rate should be 10s only when someone is watching the page" and "dev desk upgrade for mac , qserver status like htop , btop , pending": a stale row with no state is "offline, last seen" (plan r3 7.3).
test('FLW-T50 a stale machine says "<Label> offline, last seen hh:mm" and keeps its last numbers; no system says so; off says numbers are off', async () => {
  const x = mount([ANSWER([machine(), machine({ name: 'mac', stale: true, at: 5, cpu: 21 })])], { clock: () => '02:14' });
  x.m.show(); await settle();
  const mac = x.sections()[1]; assert.ok(flat(mac.textContent).includes(flat('Mac offline, last seen 02:14')), mac.textContent);
  assert.ok(mac.classList.contains('stale')); assert.ok(flat(mac.textContent).includes('CPU21%'), 'last numbers kept');
  assert.ok(!x.sections()[0].classList.contains('stale'));
  const y = mount([ANSWER([machine(), { name: 'mac', at: 5, stale: false, noSystem: true }])]); y.m.show(); await settle();
  assert.ok(flat(y.sections()[1].textContent).includes(flat('Mac: no system numbers yet')), y.sections()[1].textContent);
  const z = mount([{ off: true, machines: [] }]); z.m.show(); await settle();
  assert.ok(flat(z.root.textContent).includes(flat('System numbers are off')));
});

test('FLW-T50 a failing refresh keeps the last view and shows "Not updated"', async () => {
  const x = mount([ANSWER([machine()]), new Error('desk down')]);
  x.m.show(); await settle(); await x.live()[0].fn(); await settle();
  assert.ok(flat(x.root.textContent).includes('CPU37%'), 'last view kept');
  assert.ok(flat(x.root.textContent).includes(flat('Not updated')), x.root.textContent);
});

test('FLW-T50 system.css: every font size is calc(<n>px + var(--fs-bump)) and the panels use page tokens', () => {
  const css = readFileSync(join(ROOT, 'public/system.css'), 'utf8');
  const sizes = [...css.matchAll(/font-size\s*:\s*([^;}]+)/g)].map((m) => m[1].trim()); assert.ok(sizes.length > 0, 'has font sizes');
  for (const v of sizes) assert.match(v, /^calc\(.*var\(--fs-bump\)\s*\)$/, `font size ${v}`);
  const shorthand = [...css.matchAll(/[^-]font\s*:\s*([^;}]+)/g)].map((m) => m[1]);
  for (const v of shorthand) assert.match(v, /var\(--fs-bump\)/, `font shorthand ${v}`);
  assert.match(css, /\.sysmain/); assert.match(css, /var\(--line\)/);
});

// Δ 2026-12-21 (T-0158 fix r1): re-pinned. Owner 12-21: "refresh rate should be 10s only when someone is watching the page also disaply current accpunt usage (claude)and details what has consume max token ,every 10s".
// A failed first call now re-arms at RETRY_MS (10 s) instead of keeping the 30 s first timer.
test('FLW-T50 F7 before any answer the first refresh timer is armed at FIRST_REFRESH_MS (30 s); a failing first call re-arms at RETRY_MS (10 s) and firing it asks again', async () => {
  const x = mount([new Error('boom'), ANSWER([machine()])]);
  x.m.show(); await settle();
  assert.equal(x.calls.length, 1); assert.equal(x.live().length, 1, 'one live timer after the failed first call');
  assert.equal(sys().FIRST_REFRESH_MS, 30000); assert.equal(x.live()[0].ms, sys().RETRY_MS); assert.equal(sys().RETRY_MS, 10000);
  await x.live()[0].fn(); await settle();
  assert.equal(x.calls.length, 2); assert.equal(x.sections().length, 1, 'second call drew the machine');
});

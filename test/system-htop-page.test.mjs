// SYS-T3 [sev:high] Dev Desk T-0134: the htop-style System page, public/system.js and public/system.css.
// Owner words (2026-12-14, verbatim): "We needed to have a dedicated page for monitoring htop from Mac and on Q server onto this as a dedicated button. Taking inspiration from AC ERP design aspect, that is still missing."
// Earlier ask (T-0122, 12-13, verbatim): "the system information like queue server, htop information every 30 seconds, Mac htop information every 30 seconds"
// SYS-T3 §1 helpers band, fmtSize, fmtCpuTime, fmtDur, fmtAge, sortProcs.
// SYS-T3 §2 per-core bars: count, 0-based label, width, band class, percent text, data-cores.
// SYS-T3 §3 tiles: old three kept, Swap and Tasks tiles.
// SYS-T3 §4 sample age per panel.
// SYS-T3 §5 process table visible without a click: 8 heads, 25 rows, exact cells.
// SYS-T3 §6 sorting by CPU or Mem: one page-wide state that survives a redraw; inputs never mutated.
// SYS-T3 §7 "Processes X of Y" and procN.
// SYS-T3 §8 old payload keeps the closed details list.
// SYS-T3 §9 refresh follows the answer's 5000.
// SYS-T3 §10 every cell through textContent.
// SYS-T3 §11 system.css: tokens, fonts, bar classes, no width media rule.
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
const fn = (name) => { const f = sys()[name]; assert.equal(typeof f, 'function', `system.js exports ${name}`); return f; };

const GB = 2 ** 30;
const NOW = 1_000_000;
const flat = (s) => String(s).replace(/\s+/g, '');
const all = (n, pred, out = []) => { if (pred(n)) out.push(n); for (const k of n.kids ?? []) all(k, pred, out); return out; };
const settle = () => new Promise((r) => setTimeout(r, 15));
const top = (n) => Array.from({ length: n }, (_, i) => ({ pid: 100 + i, cpu: 50 - i, mem: 2 + i / 10, cmd: `proc${i}` }));

// QS: 50 procs, cpu strictly falling with i; pid 1040 has the top mem (60) but is NOT in the first 25 by cpu.
const qsProcs = () => Array.from({ length: 50 }, (_, i) => ({
  pid: 1000 + i, user: 'root', state: 'S', cpu: 90 - i * 1.5, mem: i === 40 ? 60 : Number((1 + i * 0.1).toFixed(1)),
  rss: i === 0 ? 356515840 : i === 2 ? null : 20480, time: i === 0 ? 125 : i === 1 ? 3723 : i === 2 ? null : 60, cmd: `qproc${i}`,
}));
// MAC: 30 procs; pid 2028 has the top mem (33.3) and is NOT in the first 25 by cpu.
const macProcs = () => Array.from({ length: 30 }, (_, i) => ({
  pid: 2000 + i, user: 'hem', state: 'R', cpu: 60 - i * 1.5, mem: i === 28 ? 33.3 : Number((2 + i * 0.1).toFixed(1)), rss: 1288490189, time: 30, cmd: `mproc${i}`,
}));
const QS_CORES = [5, 59.9, 60, 84.9, 85, 100, ...Array.from({ length: 18 }, (_, i) => 10 + i)];
const MAC_CORES = [0, 20, 40, 59.9, 60, 70, 84.9, 85, 90, 100];
const QS = (extra = {}) => ({ name: 'qserver', at: NOW, stale: false, cpu: 37, cores: 24, mem: { used: Math.round(41.2 * GB), total: 125 * GB }, load: [3.5, 5.6, 6.9], top: top(10),
  perCore: QS_CORES, swap: { used: 0, total: 0 }, uptime: 1051200, tasks: 612, procs: qsProcs(), ...extra });
const MAC = (extra = {}) => ({ name: 'mac', at: NOW - 28000, stale: false, cpu: 21.5, cores: 10, mem: { used: 9 * GB, total: 16 * GB }, load: [1.2, 1.5, 1.7], top: top(10),
  perCore: MAC_CORES, swap: { used: Math.round(1.2 * GB), total: 8 * GB }, uptime: 11520, tasks: 431, procs: macProcs(), ...extra });
const OLD = (extra = {}) => ({ name: 'qserver', at: NOW, stale: false, cpu: 37, cores: 24, mem: { used: Math.round(41.2 * GB), total: 125 * GB }, load: [3.5, 5.6, 6.9], top: top(10), ...extra });
const ANSWER = (machines, extra = {}) => ({ refreshMs: 5000, now: NOW, procN: 25, machines, ...extra });

function mount(answers, { clock = () => '02:14' } = {}) {
  const document = makeDocument(); const root = document.createElement('main'); document.body.append(root);
  const calls = []; const timers = []; let i = 0;
  const api = async (method, path) => { calls.push([method, path]); const a = answers[Math.min(i++, answers.length - 1)]; if (a instanceof Error) throw a; return a; };
  const schedule = (f, ms) => { const t = { fn: f, ms, live: true }; timers.push(t); return () => { t.live = false; }; };
  // Δ 2026-12-21 (T-0171, owner 12-21 "with manual refresh option on dev desk"): a fake age timer; the default (setInterval) would keep the test process alive. Old: none.
  const m = sys().mountSystem({ document, root, api, schedule, ageSchedule: () => () => {}, clock });
  const live = () => timers.filter((t) => t.live);
  const sections = () => all(root, (n) => n.dataset?.machine);
  const sec = (name) => sections().find((s) => s.dataset.machine === name);
  const table = (s) => all(s, (n) => n.tagName === 'TABLE' && n.classList.contains('sysprocs'))[0];
  const rows = (s) => all(table(s), (n) => n.tagName === 'TR' && n.dataset?.pid !== undefined);
  const cells = (r) => all(r, (n) => n.tagName === 'TD');
  const heads = (s) => all(table(s), (n) => n.tagName === 'TH');
  const sortBtn = (s, key) => all(s, (n) => n.tagName === 'BUTTON' && n.dataset?.sort === key)[0];
  const pids = (s) => rows(s).map((r) => Number(r.dataset.pid));
  return { document, root, calls, timers, live, m, sections, sec, table, rows, cells, heads, sortBtn, pids };
}

// ---- §1 helpers ----
test('SYS-T3 §1 band: below 60 good, below 85 warn, else crit, at the edges 59.9 / 60 / 84.9 / 85', () => {
  const band = fn('band');
  assert.equal(band(0), 'good'); assert.equal(band(59.9), 'good'); assert.equal(band(60), 'warn');
  assert.equal(band(84.9), 'warn'); assert.equal(band(85), 'crit'); assert.equal(band(100), 'crit');
});
test('SYS-T3 §1 fmtSize: 512 -> 512B, 20480 -> 20K, 356515840 -> 340M, 1288490189 -> 1.2G', () => {
  const f = fn('fmtSize');
  assert.equal(f(512), '512B'); assert.equal(f(20480), '20K'); assert.equal(f(356515840), '340M'); assert.equal(f(1288490189), '1.2G');
});
test('SYS-T3 §1 fmtCpuTime: 125 -> 2:05, 3723 -> 1:02:03, null -> "-"', () => {
  const f = fn('fmtCpuTime');
  assert.equal(f(125), '2:05'); assert.equal(f(3723), '1:02:03'); assert.equal(f(null), '-');
});
test('SYS-T3 §1 fmtDur: 300 -> 5m, 11520 -> 3h 12m, 1051200 -> 12d 4h', () => {
  const f = fn('fmtDur');
  assert.equal(f(300), '5m'); assert.equal(f(11520), '3h 12m'); assert.equal(f(1051200), '12d 4h');
});
test('SYS-T3 §1 fmtAge: 3 -> "3 s ago", 119 -> "119 s ago", 600 -> "10 min ago", negative -> "0 s ago"', () => {
  const f = fn('fmtAge');
  assert.equal(f(3), '3 s ago'); assert.equal(f(119), '119 s ago'); assert.equal(f(600), '10 min ago'); assert.equal(f(-5), '0 s ago');
});
test('SYS-T3 §1 sortProcs: key desc, pid asc on ties, new array, input untouched', () => {
  const f = fn('sortProcs');
  const input = [{ pid: 5, cpu: 1, mem: 9 }, { pid: 3, cpu: 7, mem: 2 }, { pid: 4, cpu: 7, mem: 2 }, { pid: 2, cpu: 3, mem: 9 }];
  const before = JSON.stringify(input);
  assert.deepEqual(f(input, 'cpu').map((p) => p.pid), [3, 4, 2, 5]);
  assert.deepEqual(f(input, 'mem').map((p) => p.pid), [2, 5, 3, 4]);
  assert.equal(JSON.stringify(input), before, 'input not mutated'); assert.notEqual(f(input, 'cpu'), input);
});

// ---- §2 cores ----
test('SYS-T3 §2 cores: QServer 24 bars, Mac 10; each has its 0-based label, width, band class, percent text; data-cores matches', async () => {
  const x = mount([ANSWER([QS(), MAC()])]); x.m.show(); await settle();
  for (const [name, vals] of [['qserver', QS_CORES], ['mac', MAC_CORES]]) {
    const grid = all(x.sec(name), (n) => n.classList.contains('syscores'));
    assert.equal(grid.length, 1, `${name} has one .syscores`); assert.equal(grid[0].dataset.cores, String(vals.length));
    const cores = all(grid[0], (n) => n.classList.contains('syscore'));
    assert.equal(cores.length, vals.length, `${name} core count`);
    cores.forEach((c, i) => {
      assert.equal(all(c, (n) => n.classList.contains('syscoren'))[0].textContent, String(i), `${name} label ${i}`);
      const bar = all(c, (n) => n.classList.contains('sysbar'))[0]; const fill = all(bar, (n) => n.tagName === 'I')[0];
      assert.equal(fill.style.width, `${vals[i]}%`, `${name} core ${i} width`);
      const band = vals[i] < 60 ? 'good' : vals[i] < 85 ? 'warn' : 'crit';
      assert.ok(fill.classList.contains(band), `${name} core ${i} (${vals[i]}) class ${band}`);
      assert.equal(all(c, (n) => n.classList.contains('syscorev'))[0].textContent, `${Math.round(vals[i])}%`, `${name} core ${i} text`);
    });
  }
});

// ---- §3 tiles ----
test('SYS-T3 §3 tiles: QServer keeps CPU 37%, RAM 41.2 / 125 GB, three loads, 24 cores; Swap "none"; Tasks 612 with "up 12d 4h"', async () => {
  const x = mount([ANSWER([QS(), MAC()])]); x.m.show(); await settle();
  const q = flat(x.sec('qserver').textContent);
  for (const w of ['CPU 37%', 'RAM 41.2 / 125 GB', '3.5', '5.6', '6.9', '24 cores', 'Swap none', 'Tasks 612', 'up 12d 4h']) assert.ok(q.includes(flat(w)), `qserver lacks "${w}": ${x.sec('qserver').textContent}`);
  const m = flat(x.sec('mac').textContent);
  for (const w of ['Swap 1.2 / 8 GB', 'Tasks 431', 'up 3h 12m']) assert.ok(m.includes(flat(w)), `mac lacks "${w}": ${x.sec('mac').textContent}`);
});

// ---- §4 age ----
// Δ 2026-12-21 (T-0171, owner 12-21 "with manual refresh option on dev desk"): re-pin. Old: "0 s ago" / "28 s ago".
// New: "updated 0 s ago" / "updated 28 s ago" (plan r1 4.3: the word updated in front; fmtAge itself unchanged, §1 above).
test('SYS-T3 §4 age: QServer "updated 0 s ago", Mac "updated 28 s ago" in .sysage; no view.now = no .sysage', async () => {
  const x = mount([ANSWER([QS(), MAC()])]); x.m.show(); await settle();
  const age = (s) => all(s, (n) => n.classList.contains('sysage')).map((n) => n.textContent);
  assert.deepEqual(age(x.sec('qserver')), ['updated 0 s ago']); assert.deepEqual(age(x.sec('mac')), ['updated 28 s ago']);
  const a = ANSWER([QS(), MAC()]); delete a.now;
  const y = mount([a]); y.m.show(); await settle();
  assert.equal(all(y.root, (n) => n.classList.contains('sysage')).length, 0, 'no .sysage without now');
});

// ---- §5 table ----
test('SYS-T3 §5 table: visible with no click (no details.sysproc), 8 heads in order, 25 rows, first row = highest cpu, exact cells', async () => {
  const x = mount([ANSWER([QS(), MAC()])]); x.m.show(); await settle();
  for (const name of ['qserver', 'mac']) {
    assert.equal(all(x.sec(name), (n) => n.tagName === 'DETAILS' && n.classList.contains('sysproc')).length, 0, `${name} has no details.sysproc`);
    assert.ok(x.table(x.sec(name)), `${name} has table.sysprocs`);
    assert.deepEqual(x.heads(x.sec(name)).map((h) => flat(h.textContent)), ['PID', 'User', 'S', 'CPU%', 'Mem%', 'RSS', 'Time', 'Command']);
    assert.equal(x.rows(x.sec(name)).length, 25);
  }
  const q = x.sec('qserver'); const rows = x.rows(q);
  assert.equal(rows[0].dataset.pid, '1000');
  assert.deepEqual(x.cells(rows[0]).map((c) => c.textContent), ['1000', 'root', 'S', '90.0', '1.0', '340M', '2:05', 'qproc0']);
  assert.deepEqual(x.cells(rows[1]).map((c) => c.textContent), ['1001', 'root', 'S', '88.5', '1.1', '20K', '1:02:03', 'qproc1']);
  assert.deepEqual(x.cells(rows[2]).map((c) => c.textContent), ['1002', 'root', 'S', '87.0', '1.2', '-', '-', 'qproc2']);
  assert.ok(x.cells(rows[0])[7].classList.contains('syscmd'), 'command cell has class syscmd');
  const mrow = x.rows(x.sec('mac'))[0];
  assert.deepEqual(x.cells(mrow).map((c) => c.textContent), ['2000', 'hem', 'R', '60.0', '2.0', '1.2G', '0:30', 'mproc0']);
});

// ---- §6 sort ----
test('SYS-T3 §6 sort: Mem button re-sorts every panel by mem desc, aria-sort moves, a redraw keeps it, CPU returns, inputs untouched', async () => {
  const qsIn = QS(); const macIn = MAC(); const before = JSON.stringify([qsIn.procs, macIn.procs]);
  const x = mount([ANSWER([qsIn, macIn])]); x.m.show(); await settle();
  const q = () => x.sec('qserver'); const mc = () => x.sec('mac');
  const th = (s, key) => x.heads(s).find((h) => all(h, (n) => n.dataset?.sort === key).length);
  assert.equal(th(q(), 'cpu').getAttribute('aria-sort'), 'descending'); assert.equal(th(q(), 'mem').getAttribute('aria-sort'), null);
  await x.document.fire(x.sortBtn(q(), 'mem'), 'click'); await settle();
  assert.equal(x.pids(q())[0], 1040, 'first QServer row = highest mem, a pid that was not in the cpu 25');
  assert.equal(x.pids(q())[1], 1049); assert.equal(x.pids(q()).length, 25);
  assert.equal(x.pids(mc())[0], 2028, 'Mac panel sorted by mem too');
  assert.equal(th(q(), 'mem').getAttribute('aria-sort'), 'descending'); assert.equal(th(q(), 'cpu').getAttribute('aria-sort'), null);
  await x.live()[0].fn(); await settle();
  assert.equal(x.pids(q())[0], 1040, 'a redraw keeps the mem sort'); assert.equal(th(q(), 'mem').getAttribute('aria-sort'), 'descending');
  await x.document.fire(x.sortBtn(q(), 'cpu'), 'click'); await settle();
  assert.equal(x.pids(q())[0], 1000); assert.equal(th(q(), 'cpu').getAttribute('aria-sort'), 'descending');
  assert.equal(JSON.stringify([qsIn.procs, macIn.procs]), before, 'input arrays not mutated');
});

// ---- §7 counts ----
test('SYS-T3 §7 "Processes 25 of 612" (QServer) and "Processes 25 of 431" (Mac); procN 10 shows 10 rows', async () => {
  const x = mount([ANSWER([QS(), MAC()])]); x.m.show(); await settle();
  const head = (s) => all(s, (n) => n.classList.contains('sysprochead')).map((n) => flat(n.textContent));
  assert.deepEqual(head(x.sec('qserver')), [flat('Processes 25 of 612')]); assert.deepEqual(head(x.sec('mac')), [flat('Processes 25 of 431')]);
  const y = mount([ANSWER([QS(), MAC()], { procN: 10 })]); y.m.show(); await settle();
  assert.equal(y.rows(y.sec('qserver')).length, 10); assert.equal(y.rows(y.sec('mac')).length, 10);
  assert.deepEqual(all(y.sec('qserver'), (n) => n.classList.contains('sysprochead')).map((n) => flat(n.textContent)), [flat('Processes 10 of 612')]);
});

// ---- §8 old payload ----
test('SYS-T3 §8 (guard) old payload: no .syscores, no table.sysprocs, the closed details.sysproc "Top processes 10" stays', async () => {
  const x = mount([ANSWER([OLD()])]); x.m.show(); await settle();
  const s = x.sec('qserver');
  assert.equal(all(s, (n) => n.classList.contains('syscores')).length, 0); assert.equal(all(s, (n) => n.tagName === 'TABLE' && n.classList.contains('sysprocs')).length, 0);
  const d = all(s, (n) => n.tagName === 'DETAILS' && n.classList.contains('sysproc'))[0]; assert.ok(d, 'details.sysproc exists');
  assert.ok(!d.open && !d.hasAttribute('open'), 'closed');
  assert.equal(flat(all(d, (n) => n.tagName === 'SUMMARY')[0].textContent), flat('Top processes 10'));
  assert.ok(flat(s.textContent).includes('CPU37%'));
});

// ---- §9 refresh ----
test('SYS-T3 §9 (guard) refresh: the live timer is 5000 after the first answer', async () => {
  const x = mount([ANSWER([QS()])]); x.m.show(); await settle();
  assert.equal(x.live().length, 1); assert.equal(x.live()[0].ms, 5000);
});

// ---- §10 safety ----
test('SYS-T3 §10 a cmd of "<img src=x onerror=1>" lands as text: no IMG node, the cell text is the string', async () => {
  const procs = qsProcs(); procs[0].cmd = '<img src=x onerror=1>';
  const x = mount([ANSWER([QS({ procs })])]); x.m.show(); await settle();
  assert.equal(all(x.root, (n) => n.tagName === 'IMG').length, 0, 'no IMG node');
  assert.equal(x.cells(x.rows(x.sec('qserver'))[0])[7].textContent, '<img src=x onerror=1>');
});

// ---- §11 css ----
test('SYS-T3 §11 system.css: AC ERP tokens, Plex fonts, tabular numbers, bar classes, no width media rule, every font size on --fs-bump', () => {
  const css = readFileSync(join(ROOT, 'public/system.css'), 'utf8');
  assert.match(css, /--sys-brand\s*:\s*#0969dd/i); assert.match(css, /#4d9dff/i);
  assert.match(css, /IBM Plex Sans/); assert.match(css, /IBM Plex Mono/); assert.match(css, /tabular-nums/);
  assert.match(css, /\.syscores/); assert.match(css, /\.sysprocs/);
  for (const c of ['good', 'warn', 'crit']) assert.match(css, new RegExp(`\\.${c}\\b`), `class .${c}`);
  assert.doesNotMatch(css, /@media[^{]*(max|min)-width/, 'no width media rule');
  const sizes = [...css.matchAll(/font-size\s*:\s*([^;}]+)/g)].map((m) => m[1].trim());
  for (const v of sizes) assert.match(v, /^calc\(.*var\(--fs-bump\)\s*\)$/, `font size ${v}`);
  for (const v of [...css.matchAll(/[^-]font\s*:\s*([^;}]+)/g)].map((m) => m[1])) assert.match(v, /var\(--fs-bump\)/, `font shorthand ${v}`);
});

// Δ 2026-12-15 (T-0134): lead note from team 6 review: the main page --f/--m stay Inter and system mono, so system.css sets Plex itself.
test('SYS-T3 §11b system.css sets its own font-family: Plex Sans on .sysmain, Plex Mono on numbers and the table, each with system fallbacks', () => {
  const css = readFileSync(join(ROOT, 'public/system.css'), 'utf8');
  const decl = (name) => { const m = css.match(new RegExp(`${name}\\s*:\\s*([^;}]+)`)); return m ? m[1] : ''; };
  assert.match(decl('--sys-f'), /^\s*["']IBM Plex Sans["'].*(system-ui|-apple-system|Segoe UI|sans-serif)/, '--sys-f = Plex Sans + system sans fallback');
  assert.match(decl('--sys-m'), /^\s*["']IBM Plex Mono["'].*(ui-monospace|SFMono-Regular|Menlo|monospace)/, '--sys-m = Plex Mono + system mono fallback');
  assert.doesNotMatch(decl('--sys-f') + decl('--sys-m'), /var\(--[fm]\)/, 'no fallback through the main page Inter / mono variables');
  assert.match(css, /\.sysmain\s*\{[^}]*font-family\s*:\s*var\(--sys-f\)/, '.sysmain sets font-family itself');
  for (const sel of ['.sysprocs', '.syscmd', '.syscorev', '.sysv']) {
    const rule = css.split('}').find((r) => r.includes(sel) && /font-family|font:/.test(r)) ?? '';
    assert.match(rule, /var\(--sys-m\)/, `${sel} uses the Plex Mono token`);
  }
});

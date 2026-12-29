// SYS-T8 [sev:high] Dev Desk T-0158: the Machines page, public/system.js, public/system.css and public/index.html.
// Owner words (2026-12-21, verbatim): "dev desk upgrade for mac , qserver status like htop , btop , pending"
// Owner words (2026-12-21, verbatim): "refresh rate should be 10s only when someone is watching the page also disaply current accpunt usage (claude)and details what has consume max token ,every 10s"
// SYS-T8 s1 index.html: tab label "Machines " + count span, kept ids, link, import and mountTabs text, no kill or renice.
// SYS-T8 s2 watch gate, five cases: show hidden = 0 calls; tick hidden or blurred = 0; regain = exactly 1; blur = Paused; prime peek only.
// SYS-T8 s3 no visibility API = polls as today; one live timer, the gate adds none.
// SYS-T8 s4 load against the ceiling: 48 of 18 crit + icon + "Over 18"; remote 12 of 10 crit; 3 of 10 good; no ceiling = old tile.
// SYS-T8 s5 disk (4 shown + "+2 more"), net, gpu (local only), pressure.
// SYS-T8 s6 group chips: counts, filter, clear, filter kept across a refresh.
// SYS-T8 s7 the four state texts + the off text; a row with no state derives it.
// SYS-T8 s8 Pending strip: counts and links; no pending key = no counts.
// SYS-T8 s9 24 core bars, 15 rows (procN 15), sort.
// SYS-T8 s10 slots: same two node objects after a redraw, no data-machine; index.html one watching function, the 7.7 wrapper, B.openAgent.
// SYS-T8 s11 createDeskServer serves /sysusage.js and /sysusage.css with 200 and the right type.
// Seams: mountSystem({ document, root, api, schedule, clock, watching, win }) + prime() + slots (plan r3 7.7); index.html text.
// Red before: system.js has no watching gate, prime, slots, states, strip, chips; index.html says "System".
// Delta 2026-12-29 (T-0326, owner 12-29 "almost every tab every card need to have its own URL"): s8 the CI link is /ci, s13 the address is /machines (an old #machines link: NAV-T1 s5, NAV-T5 s2). The ask of 12-21 "status like htop , btop" and one GET for one opening hold.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeDocument } from './fake-dom.mjs';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const HTML = readFileSync(join(ROOT, 'public/index.html'), 'utf8');
const CSS = readFileSync(join(ROOT, 'public/system.css'), 'utf8');
const SYSJS = readFileSync(join(ROOT, 'public/system.js'), 'utf8');
let S = null;
try { S = await import('../public/system.js'); } catch { /* red until W4 */ }
const sys = () => { assert.ok(S, 'public/system.js exists'); return S; };

const GB = 2 ** 30;
const NOW = 1_000_000_000;
const flat = (s) => String(s).replace(/\s+/g, '');
const one = (s) => String(s).replace(/\s+/g, ' ');
const all = (n, pred, out = []) => { if (pred(n)) out.push(n); for (const k of n.kids ?? []) all(k, pred, out); return out; };
const settle = () => new Promise((r) => setTimeout(r, 15));

const procs = (n, f = () => ({})) => Array.from({ length: n }, (_, i) => ({
  pid: 5000 + i, user: 'root', state: 'S', cpu: 90 - i * 2, mem: i === n - 2 ? 70 : Number((1 + i * 0.1).toFixed(1)), rss: 20480, time: 60, cmd: `p${i}`, ...f(i),
}));
const mounts = (names) => names.map((m, i) => ({ mount: m, used: (i + 1) * 10 * GB, total: 100 * GB }));
const QS = (extra = {}) => ({
  name: 'qserver', local: true, state: 'live', at: NOW, seenAt: NOW, stale: false, ceiling: 18,
  cpu: 37, cores: 24, mem: { used: Math.round(41.2 * GB), total: 125 * GB }, load: [3.5, 5.6, 6.9], top: [],
  perCore: Array.from({ length: 24 }, (_, i) => 10 + i), swap: { used: 0, total: 0 }, uptime: 1051200, tasks: 612, procs: procs(30), ...extra,
});
const MAC = (extra = {}) => ({
  name: 'mac', local: false, state: 'live', at: NOW - 4000, seenAt: NOW - 4000, stale: false, ceiling: 10,
  cpu: 21.5, cores: 10, mem: { used: 9 * GB, total: 16 * GB }, load: [1.2, 1.5, 1.7], top: [],
  perCore: Array.from({ length: 10 }, (_, i) => 5 + i), swap: { used: Math.round(1.2 * GB), total: 8 * GB }, uptime: 11520, tasks: 431,
  procs: procs(12, (i) => ({ pid: 7000 + i, cmd: `m${i}` })), ...extra,
});
const ANSWER = (machines, extra = {}) => ({ refreshMs: 10000, now: NOW, procN: 15, loadLimit: 18, watching: true, machines, ...extra });

function makeWin() {
  const w = { listeners: [] };
  w.addEventListener = (type, fn) => { w.listeners.push({ type, fn }); };
  w.removeEventListener = (type, fn) => { w.listeners = w.listeners.filter((l) => !(l.type === type && l.fn === fn)); };
  w.fire = async (type) => { await Promise.all(w.listeners.filter((l) => l.type === type).map((l) => l.fn({ type }))); await settle(); };
  return w;
}

// gate: undefined = do not pass watching / win (no visibility API); otherwise a page state { vis, focus }.
function mount(answers, { gate, clock = () => '02:14', extra = {} } = {}) {
  const document = makeDocument(); const root = document.createElement('main'); document.body.append(root);
  const count = document.createElement('span'); count.setAttribute('id', 'sysN'); document.body.append(count);
  const calls = []; const timers = []; let i = 0;
  const api = async (method, path) => { calls.push([method, path]); const a = answers[Math.min(i++, answers.length - 1)]; if (a instanceof Error) throw a; return structuredClone(a); };
  const schedule = (fn, ms) => { const t = { fn, ms, live: true }; timers.push(t); return () => { t.live = false; }; };
  const page = gate ? { vis: 'visible', focus: true, ...gate } : null;
  const win = page ? makeWin() : null;
  // Δ 2026-12-21 (T-0171, owner 12-21 "with manual refresh option on dev desk"): a fake age timer; the default (setInterval) would keep the test process alive. Old: none.
  const ageSchedule = () => () => {};
  const opts = { document, root, api, schedule, ageSchedule, clock, count, ...extra };
  if (page) { opts.watching = () => page.vis !== 'hidden' && page.focus; opts.win = win; }
  const m = sys().mountSystem(opts);
  const live = () => timers.filter((t) => t.live);
  const tick = async () => { const l = live(); assert.equal(l.length, 1, `exactly one live timer, got ${l.length}`); await l[0].fn(); await settle(); };
  const visible = async (v) => { page.vis = v; await document.fire(document, 'visibilitychange'); await settle(); };
  const focus = async (f) => { page.focus = f; await win.fire(f ? 'focus' : 'blur'); };
  const sections = () => all(root, (n) => n.dataset?.machine !== undefined);
  const sec = (name) => sections().find((s) => s.dataset.machine === name);
  const tile = (s, key) => all(s, (n) => n.classList?.contains('systile') && all(n, (k) => k.classList?.contains('sysk'))[0]?.textContent === key)[0];
  const rows = (s) => all(s, (n) => n.tagName === 'TR' && n.dataset?.pid !== undefined).map((r) => Number(r.dataset.pid));
  const buttons = (n) => all(n, (k) => k.tagName === 'BUTTON');
  return { document, root, count, calls, timers, live, tick, visible, focus, page, win, m, sections, sec, tile, rows, buttons };
}

// ---- s1 ----
test('SYS-T8 s1 index.html: tab reads "Machines " with a count span, ids, link, import and what mountTabs gets, no kill or renice', () => {
  const views = /<nav class="tabs" aria-label="Views">([\s\S]*?)<\/nav>/.exec(HTML)?.[1] ?? '';
  const btn = /<button id="sysTab"[^>]*>[\s\S]*?<\/button>/.exec(views)?.[0] ?? '';
  assert.match(btn, /data-testid="system-tab"/, 'system-tab test id kept');
  assert.match(btn, />Machines <span class="tabn" id="sysN"><\/span><\/button>$/, `tab label: ${btn}`);
  assert.ok(HTML.includes('<main class="g-page" id="systemMain" hidden data-testid="system-main">'), 'systemMain tag kept');
  assert.ok(HTML.includes('<link rel="stylesheet" href="/system.css">'), 'system.css link kept');
  assert.ok(HTML.includes("import { mountSystem } from '/system.js'"), 'import line kept');
  assert.match(HTML, /pages = mountTabs\(\{(?=[^\n]*\bdual\b)(?=[^\n]*\busage\b)(?=[^\n]*\bsystem\b)[^\n]*\}\);/, 'the tab row is given both cards, Trial usage and Machines'); // Delta 2026-12-29 (T-0326): was the exact text; the page hands it more now (restore, move). What the tab opens: NAV-T5 s1
  for (const [name, text] of [['index.html', HTML], ['system.js', SYSJS], ['system.css', CSS]]) assert.doesNotMatch(text, /\b(kill|renice)\b/i, `${name} holds no kill or renice`);
});

// ---- s2 ----
test('SYS-T8 s2 (1) show() while the page is not watched makes 0 calls', async () => {
  const x = mount([ANSWER([QS(), MAC()])], { gate: { vis: 'hidden' } });
  await x.m.show(); await settle();
  assert.deepEqual(x.calls, [], 'hidden page: no call on show');
  const y = mount([ANSWER([QS(), MAC()])], { gate: { focus: false } });
  await y.m.show(); await settle();
  assert.deepEqual(y.calls, [], 'blurred page: no call on show');
});

test('SYS-T8 s2 (2) a timer tick while hidden, and one while blurred, make 0 calls', async () => {
  const x = mount([ANSWER([QS(), MAC()])], { gate: {} });
  await x.m.show(); await settle();
  assert.deepEqual(x.calls, [['GET', '/api/system']], 'watched show makes the one call');
  x.page.vis = 'hidden'; await x.tick();
  assert.equal(x.calls.length, 1, 'tick while hidden: 0 calls');
  x.page.vis = 'visible'; x.page.focus = false; await x.tick();
  assert.equal(x.calls.length, 1, 'tick while blurred: 0 calls');
  x.page.focus = true; await x.tick();
  assert.equal(x.calls.length, 2, 'tick while watched asks again');
});

test('SYS-T8 s2 (3) visibilitychange to visible, and focus on the window, each make exactly 1 call at once', async () => {
  const x = mount([ANSWER([QS(), MAC()])], { gate: { vis: 'hidden' } });
  await x.m.show(); await settle(); assert.equal(x.calls.length, 0);
  await x.visible('visible');
  assert.deepEqual(x.calls, [['GET', '/api/system']], 'regain by visibilitychange = exactly 1 call');
  await x.focus(false); assert.equal(x.calls.length, 1, 'blur makes no call');
  await x.focus(true);
  assert.equal(x.calls.length, 2, 'regain by focus = exactly 1 call');
  assert.deepEqual(x.calls[1], ['GET', '/api/system']);
  await x.visible('hidden'); assert.equal(x.calls.length, 2, 'going hidden makes no call');
  x.m.hide();
  await x.visible('visible'); await x.focus(false); await x.focus(true);
  assert.equal(x.calls.length, 2, 'a regain while the Machines page is not shown makes no call');
});

test('SYS-T8 s2 (4) blur: the next tick makes 0 calls and the strip shows a Paused mark; regain clears it', async () => {
  const x = mount([ANSWER([QS(), MAC()])], { gate: {} });
  await x.m.show(); await settle();
  assert.ok(!flat(x.root.textContent).includes('Paused'), 'no Paused mark while polling');
  await x.focus(false); await x.tick();
  assert.equal(x.calls.length, 1, 'tick after blur: 0 calls');
  assert.ok(flat(x.root.textContent).includes('Paused'), `Paused mark in the DOM: ${x.root.textContent.slice(0, 200)}`);
  const mark = all(x.root, (n) => n.kids?.length === 0 && n.textContent === 'Paused')[0] ?? all(x.root, (n) => flat(n.textContent) === 'Paused')[0];
  assert.ok(mark, 'a node that reads exactly "Paused"');
  for (let y = mark; y && y !== x.root; y = y.parentNode) assert.equal(y.dataset?.machine, undefined, 'the Paused mark is not inside a pane');
  await x.focus(true);
  assert.equal(x.calls.length, 2, 'regain asks once');
  assert.ok(!flat(x.root.textContent).includes('Paused'), 'Paused mark gone after the regain');
});

test('SYS-T8 s2 (5) prime() is the only call a hidden page makes: once, with peek=1, and it writes n into the tab label', async () => {
  const x = mount([ANSWER([QS(), MAC()])], { gate: { vis: 'hidden' } });
  assert.equal(typeof x.m.prime, 'function', 'handle has prime()');
  await x.m.prime(); await settle();
  assert.deepEqual(x.calls, [['GET', '/api/system?peek=1']], 'prime = one peek call');
  assert.equal(x.count.textContent, '2', 'tab count = machines shown');
  assert.equal(x.live().length, 0, 'prime arms no timer');
  await x.visible('visible'); await x.focus(false); await x.focus(true);
  assert.equal(x.calls.length, 1, 'no further call while the page is not shown');
});

// ---- s3 ----
test('SYS-T8 s3 no visibility API: polls as today, one live timer; with the gate on a regain still leaves one live timer', async () => {
  const x = mount([ANSWER([QS(), MAC()]), ANSWER([QS({ cpu: 88 }), MAC()])]);
  await x.m.show(); await settle();
  assert.deepEqual(x.calls, [['GET', '/api/system']]);
  assert.equal(x.live().length, 1); assert.equal(x.live()[0].ms, 10000, 'timer follows the answer');
  await x.tick();
  assert.equal(x.calls.length, 2); assert.ok(flat(x.root.textContent).includes('CPU88%'), 'redrawn');
  assert.ok(!flat(x.root.textContent).includes('Paused'), 'no Paused mark without a visibility API');
  const y = mount([ANSWER([QS(), MAC()])], { gate: {} });
  await y.m.show(); await settle(); await y.focus(false); await y.focus(true); await y.visible('hidden'); await y.visible('visible');
  assert.equal(y.live().length, 1, 'still exactly one live timer after regains');
});

// ---- s4 ----
test('SYS-T8 s4 loadBand: 48 of 18 crit, 12 of 10 crit, 3 of 10 good', () => {
  const f = sys().loadBand; assert.equal(typeof f, 'function', 'system.js exports loadBand');
  assert.equal(f(48, 18), 'crit'); assert.equal(f(12, 10), 'crit'); assert.equal(f(3, 10), 'good');
});

test('SYS-T8 s4 Load tile: loads first, then "of <ceiling>"; over it = crit + icon + "Over <ceiling>"; no ceiling key = the old tile', async () => {
  const x = mount([ANSWER([QS({ load: [48, 40, 30] }), MAC({ load: [12, 9, 8] })])]);
  await x.m.show(); await settle();
  for (const [name, ceil, l1] of [['qserver', 18, '48.0'], ['mac', 10, '12.0']]) {
    const t = x.tile(x.sec(name), 'Load'); assert.ok(t, `${name} has a Load tile`);
    const txt = flat(t.textContent);
    assert.ok(txt.startsWith(`Load${l1}`), `${name}: Load directly followed by the loads: ${t.textContent}`);
    assert.ok(txt.includes(`of${ceil}`), `${name}: "of ${ceil}" in ${t.textContent}`);
    const over = all(t, (n) => n.classList?.contains('crit') && flat(n.textContent).includes(`Over${ceil}`));
    assert.ok(over.length, `${name}: "Over ${ceil}" sits in a crit element`);
    assert.ok(all(t, (n) => /ico/i.test(n.className ?? '')).length, `${name}: an icon element (class with "ico") in the Load tile`);
  }
  const y = mount([ANSWER([QS(), MAC({ load: [3, 2, 1] })])]); await y.m.show(); await settle();
  const ok = y.tile(y.sec('mac'), 'Load');
  assert.ok(flat(ok.textContent).includes('of10'), ok.textContent);
  assert.ok(!flat(ok.textContent).includes('Over'), '3 of 10 is not over');
  assert.equal(all(ok, (n) => n.classList?.contains('crit')).length, 0, '3 of 10 has no crit');
  const old = QS(); delete old.ceiling;
  const z = mount([ANSWER([old])]); await z.m.show(); await settle();
  const ot = z.tile(z.sec('qserver'), 'Load');
  assert.ok(!/of\d/.test(flat(ot.textContent)), `no ceiling key = no "of": ${ot.textContent}`);
  assert.ok(flat(ot.textContent).includes('24cores'), 'old cores text kept');
});

// ---- s5 ----
test('SYS-T8 s5 disk rows: first 4 mounts + "+2 more"; Net tile; GPU tile only where gpu is sent; pressure after the RAM GB text', async () => {
  const qs = QS({ disk: mounts(['/vola', '/volb', '/volc', '/vold', '/vole', '/volf']), net: { rx: 1048576, tx: 524288 },
    gpu: [{ name: 'GPU0', util: 77, memUsed: 4 * GB, memTotal: 24 * GB, temp: 61 }] });
  const mac = MAC({ disk: mounts(['/', '/Volumes/x']), net: { rx: 2048, tx: 1024 }, pressure: 42 });
  const x = mount([ANSWER([qs, mac])]); await x.m.show(); await settle();
  const q = x.sec('qserver'); const m = x.sec('mac');
  for (const v of ['/vola', '/volb', '/volc', '/vold']) assert.ok(q.textContent.includes(v), `${v} shown`);
  for (const v of ['/vole', '/volf']) assert.ok(!q.textContent.includes(v), `${v} folded`);
  assert.ok(flat(q.textContent).includes('+2more'), `"+2 more": ${q.textContent.slice(0, 400)}`);
  assert.ok(m.textContent.includes('/Volumes/x'), 'mac disk row'); assert.ok(!flat(m.textContent).includes('more'), 'two mounts, no "more"');
  for (const s of [q, m]) { const n = x.tile(s, 'Net'); assert.ok(n, `${s.dataset.machine} Net tile`); assert.match(n.textContent, /\d/, 'Net tile has numbers'); }
  const g = x.tile(q, 'GPU'); assert.ok(g, 'local GPU tile'); assert.ok(flat(g.textContent).includes('77%'), g.textContent);
  assert.equal(x.tile(m, 'GPU'), undefined, 'no gpu key = no GPU tile');
  const ram = flat(x.tile(m, 'RAM').textContent); assert.match(ram, /GB.*42%/, `pressure after the GB text: ${ram}`);
  const y = mount([ANSWER([QS(), MAC()])]); await y.m.show(); await settle();
  assert.equal(y.tile(y.sec('qserver'), 'Net'), undefined, 'no net key = no Net tile');
  assert.equal(y.tile(y.sec('qserver'), 'GPU'), undefined, 'no gpu key = no GPU tile');
});

// ---- s6 ----
const GROUPS = { claude: { n: 3, cpu: 120, mem: 9 }, node: { n: 2, cpu: 40, mem: 3 }, chrome: { n: 1, cpu: 5, mem: 2 }, postgres: { n: 4, cpu: 2, mem: 1 }, docker: { n: 1, cpu: 1, mem: 1 } };
const groupProcs = () => procs(20, (i) => (i < 3 ? { group: 'claude' } : i < 5 ? { group: 'node' } : {}));
test('SYS-T8 s6 chips: counts, click filters the table, click again clears, the filter survives a refresh; chips are not sort buttons', async () => {
  const ans = ANSWER([QS({ groups: GROUPS, procs: groupProcs() }), MAC()], { procN: 25 });
  const x = mount([ans, ans, ans]); await x.m.show(); await settle();
  const chip = (label) => x.buttons(x.sec('qserver')).find((b) => b.dataset.sort === undefined && flat(b.textContent).startsWith(label));
  for (const [label, n] of [['claude', 3], ['node/vitest', 2], ['postgres', 4]]) { const c = chip(label); assert.ok(c, `chip ${label}`); assert.ok(flat(c.textContent).includes(`${label}${n}`), `chip ${label} count: ${c.textContent}`); }
  assert.equal(x.rows(x.sec('qserver')).length, 20, 'all rows before a filter');
  await x.document.fire(chip('claude'), 'click'); await settle();
  assert.deepEqual(x.rows(x.sec('qserver')), [5000, 5001, 5002], 'claude filter');
  await x.document.fire(chip('claude'), 'click'); await settle();
  assert.equal(x.rows(x.sec('qserver')).length, 20, 'second click clears');
  await x.document.fire(chip('node/vitest'), 'click'); await settle();
  assert.deepEqual(x.rows(x.sec('qserver')), [5003, 5004], 'node filter');
  await x.tick();
  assert.equal(x.calls.length, 2, 'refreshed');
  assert.deepEqual(x.rows(x.sec('qserver')), [5003, 5004], 'filter kept across the refresh');
  assert.equal(x.rows(x.sec('mac')).length, 12, 'a chip on one pane does not filter the other');
});

// ---- s7 ----
test('SYS-T8 s7 state texts: live = label, waiting, offline with the seenAt clock, noSystem, off; class stale and last numbers on offline', async () => {
  const SEEN = NOW - 600000; const AT = NOW - 700000;
  const clock = (ms) => (ms === SEEN ? '02:14' : ms === AT ? '03:30' : '09:09');
  const cases = [
    [{ name: 'mac', local: false, state: 'waiting', at: null, seenAt: null, stale: false, noSystem: true }, 'Mac: waiting for numbers'],
    [MAC({ state: 'offline', stale: true, at: AT, seenAt: SEEN, cpu: 21 }), 'Mac offline, last seen 02:14'],
    [{ name: 'mac', local: false, state: 'noSystem', at: null, seenAt: null, stale: false, noSystem: true }, 'Mac: no system numbers yet'],
  ];
  for (const [row, want] of cases) {
    const x = mount([ANSWER([QS(), row])], { clock }); await x.m.show(); await settle();
    const m = x.sec('mac'); assert.ok(m, `pane for ${row.state}`);
    assert.ok(flat(m.textContent).includes(flat(want)), `${row.state}: want "${want}" in ${m.textContent.slice(0, 200)}`);
    const q = flat(x.sec('qserver').textContent);
    assert.ok(q.startsWith('Qserver') || q.includes('Qserver'), 'live pane reads its label');
    for (const w of ['waiting', 'offline', 'nosystem']) assert.ok(!q.toLowerCase().includes(w), `live pane has no "${w}"`);
    if (row.state === 'offline') { assert.ok(m.classList.contains('stale'), 'offline pane has class stale'); assert.ok(flat(m.textContent).includes('CPU21%'), 'last numbers kept'); }
    if (row.state === 'waiting') assert.ok(!flat(m.textContent).includes(flat('no system numbers yet')), 'waiting is not noSystem');
  }
  const z = mount([{ off: true, machines: [] }]); await z.m.show(); await settle();
  assert.ok(flat(z.root.textContent).includes(flat('System numbers are off')));
});

test('SYS-T8 s7 a row with no state key derives it: noSystem, stale = offline (clock from seenAt, else at), else live', async () => {
  const SEEN = NOW - 600000; const AT = NOW - 700000;
  const clock = (ms) => (ms === SEEN ? '02:14' : ms === AT ? '03:30' : '09:09');
  const strip = (r) => { const o = { ...r }; delete o.state; delete o.local; delete o.ceiling; return o; };
  const x = mount([ANSWER([strip(QS()), strip(MAC({ stale: true, at: AT, seenAt: undefined, cpu: 21 }))])], { clock }); await x.m.show(); await settle();
  assert.ok(flat(x.sec('mac').textContent).includes(flat('Mac offline, last seen 03:30')), x.sec('mac').textContent.slice(0, 200));
  assert.ok(!flat(x.sec('qserver').textContent).toLowerCase().includes('offline'), 'fresh row with no state = live');
  const y = mount([ANSWER([strip(QS()), strip(MAC({ stale: true, at: AT, seenAt: SEEN }))])], { clock }); await y.m.show(); await settle();
  assert.ok(flat(y.sec('mac').textContent).includes(flat('Mac offline, last seen 02:14')), 'seenAt wins over at');
  const z = mount([ANSWER([strip(QS()), { name: 'mac', at: 5, stale: false, noSystem: true }])]); await z.m.show(); await settle();
  assert.ok(flat(z.sec('mac').textContent).includes(flat('Mac: no system numbers yet')));
});

// ---- s8 ----
test('SYS-T8 s8 Pending strip: total, CI queued (opens /ci), Held by load with ticket chips (open the ticket); first row; not a pane', async () => {
  const pending = { total: 3, ci: { queued: 2 }, tickets: [{ key: 'T-0001', name: 'Load held one' }], ticketN: 1 };
  const opened = []; const loc = { hash: '' };
  const prev = globalThis.DeskBoard; globalThis.DeskBoard = { ...(prev ?? {}), openTicket: (k) => opened.push(k) };
  try {
    const x = mount([ANSWER([QS(), MAC()], { pending })], { extra: { openTicket: (k) => opened.push(k), location: loc } }); await x.m.show(); await settle();
    const t = flat(x.root.textContent);
    for (const w of ['Pending 3', 'CI queued 2', 'Held by load 1', 'T-0001']) assert.ok(t.includes(flat(w)), `strip has "${w}": ${x.root.textContent.slice(0, 300)}`);
    assert.ok(t.indexOf('Pending3') < t.indexOf('Qserver'), 'strip sits above the panes');
    assert.equal(x.sections().length, 2, 'the strip carries no data-machine');
    const link = (pred) => all(x.root, (n) => (n.tagName === 'A' || n.tagName === 'BUTTON') && pred(flat(n.textContent)));
    const ci = link((s) => s.includes('CIqueued'))[0]; assert.ok(ci, 'CI queued is a link or button');
    assert.equal(ci.getAttribute('href'), '/ci', 'CI queued is a link to the CI tab');
    const chip = link((s) => s === 'T-0001')[0]; assert.ok(chip, 'ticket key chip is a link or button');
    await x.document.fire(chip, 'click'); await settle();
    assert.ok(opened.includes('T-0001'), 'ticket chip opens the ticket');
    for (const s of x.sections()) for (const b of x.buttons(s)) assert.notEqual(flat(b.textContent), 'T-0001', 'chip not inside a pane');
  } finally { globalThis.DeskBoard = prev; }
  const y = mount([ANSWER([QS(), MAC()])]); await y.m.show(); await settle();
  const t = flat(y.root.textContent);
  assert.doesNotMatch(t, /Pending\d/, 'no pending key = no counts'); assert.ok(!t.includes('CIqueued'), 'no CI count'); assert.ok(!t.includes('Heldbyload'), 'no load count');
});

// ---- s9 ----
test('SYS-T8 s9 24 core bars, 15 rows with procN 15, Mem sort moves the top-mem row first', async () => {
  const x = mount([ANSWER([QS(), MAC()])]); await x.m.show(); await settle();
  const q = x.sec('qserver');
  assert.equal(all(q, (n) => n.classList?.contains('syscore')).length, 24, '24 bars');
  assert.equal(x.rows(q).length, 15, '15 rows');
  assert.equal(x.rows(q)[0], 5000, 'cpu sort first');
  const memBtn = x.buttons(q).find((b) => b.dataset.sort === 'mem'); assert.ok(memBtn, 'mem sort button');
  await x.document.fire(memBtn, 'click'); await settle();
  assert.equal(x.rows(x.sec('qserver'))[0], 5028, 'top mem row first (pid 5028 is not in the first 15 by cpu)');
});

// ---- s10 ----
test('SYS-T8 s10 slots: two nodes made once, re-appended (same objects, children kept) on every draw, no data-machine', async () => {
  const x = mount([ANSWER([QS(), MAC()]), ANSWER([QS({ cpu: 70 }), MAC()])]);
  const { usage, tokens } = x.m.slots ?? {};
  assert.ok(usage && tokens && usage !== tokens, 'handle.slots has usage and tokens nodes');
  const mark = x.document.createElement('div'); mark.textContent = 'W6 card'; usage.append(mark);
  await x.m.show(); await settle();
  assert.ok(x.root.contains(usage) && x.root.contains(tokens), 'slots inside the page after the first draw');
  await x.tick();
  assert.equal(x.m.slots.usage, usage, 'same usage node'); assert.equal(x.m.slots.tokens, tokens, 'same tokens node');
  assert.ok(x.root.contains(usage) && x.root.contains(tokens), 'slots still inside after a redraw');
  assert.ok(usage.contains(mark), 'slot children kept');
  for (const s of [usage, tokens]) for (let y = s; y && y !== x.root; y = y.parentNode) assert.equal(y.dataset?.machine, undefined, 'no data-machine on a slot or its parents');
  assert.equal(x.sections().length, 2, 'only the two panes carry data-machine');
});

test('SYS-T8 s10 index.html: one watching function, mountSystem gets it with win, the 7.7 wrapper, mountSysUsage on the slots, B.openAgent; one --sys-pane-h (T-0171: was one --sys-slot-h)', () => {
  const H = one(HTML);
  assert.equal(H.split('const watching = ').length - 1, 1, 'exactly one watching function');
  assert.ok(H.includes("const watching = () => document.visibilityState !== 'hidden' && (document.hasFocus?.() ?? true)"), 'watching = visible and focused, missing API counts as watching');
  assert.match(H, /const sysPage = mountSystem\(\{ document, root: document\.getElementById\('systemMain'\), api: deskApi,[^)]*\bwatching, win: window \}\)/, 'mountSystem gets watching and win');
  assert.ok(H.includes('const system = { show() { sysUsage.show(); return sysPage.show(); }, hide() { sysPage.hide(); sysUsage.hide(); } };'), 'the 7.7 wrapper');
  const su = /const sysUsage = mountSysUsage\(\{([\s\S]*?)\}\)/.exec(H)?.[1] ?? '';
  assert.ok(su, 'const sysUsage = mountSysUsage({ ... })');
  assert.ok(su.includes('usageRoot: sysPage.slots.usage, tokensRoot: sysPage.slots.tokens'), `mountSysUsage on the two slots: ${su}`);
  assert.match(su, /\bvisible: watching\b/, 'mountSysUsage visible = the same watching');
  assert.ok(su.includes('openAgent: (id) => B.openAgent(id)'), 'openAgent through B.openAgent');
  assert.match(H, /B\.openAgent = async \(id\) => \{ await pages\.show\('activity'\); return [\w.?]+\.activity\.openAgent\(id\); \}/, 'B.openAgent opens Activity then the agent');
  assert.match(H, /sysPage\.prime\(\)/, 'prime() called at page load');
  // Δ 2026-12-21 (T-0171, owner 12-21 "50% smaller in height and 30% by width to accommodate account usage information to the
  // right"): re-pin. Old: --sys-slot-h declared once, 240px (a slot row under the panes). New: the slot row is gone (the
  // compact grid places the slots, SYS-T15 b), so no --sys-slot-h; the one height variable is --sys-pane-h, declared once.
  assert.equal(CSS.split('--sys-slot-h').length - 1, 0, 'no --sys-slot-h left');
  assert.equal(CSS.split('--sys-pane-h:').length - 1, 1, '--sys-pane-h declared once');
});

// ---- s11 ----
test('SYS-T8 s11 createDeskServer serves /sysusage.js and /sysusage.css with 200 and their types', async (t) => {
  const CONFIG = { users: ['owner', 'manager'], owners: ['owner'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {} };
  const server = createDeskServer(openStore(':memory:', CONFIG));
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;
  for (const [path, type] of [['/sysusage.js', 'text/javascript'], ['/sysusage.css', 'text/css']]) {
    const res = await fetch(base + path); const body = await res.text();
    assert.equal(res.status, 200, `${path} status`);
    assert.ok(String(res.headers.get('content-type')).startsWith(type), `${path} type ${res.headers.get('content-type')}`);
    assert.equal(body, readFileSync(join(ROOT, 'public', path.slice(1)), 'utf8'), `${path} body is the file`);
  }
});

// ---- s12, s13 (fix r1, Fable review-code finding 6 and 9; lead file t0158-fix-r1.md W4) ----
// SYS-T8 s12 tick in-flight guard; an answer that lands while not watching keeps "Paused"; a failed first call arms
// the timer at the last known refreshMs (peek or answer) or 10000, not 30000.
// SYS-T8 s13 one show(), one GET: show() while shown makes no second call and no second timer; index.html shows
// the system page from the #machines hash only when the stored tab did not already show it.
const deferredApi = () => {
  const calls = []; const waits = [];
  const api = (method, path) => { calls.push([method, path]); return new Promise((resolve, reject) => waits.push({ resolve, reject })); };
  return { calls, waits, api };
};

test('SYS-T8 s12 (1) a timer tick while a call is in flight makes no second call; the next tick after the answer does', async () => {
  const d = deferredApi();
  const x = mount([], { gate: {}, extra: { api: d.api } });
  x.m.show(); await settle();
  assert.equal(d.calls.length, 1, 'show makes the one call');
  // Δ 2026-12-21 (T-0158 fix r2): never await the timer fn on a deferred api. tick -> refresh() awaits a promise
  // only this test resolves, so an await hung the file and cancelled s12/s13 instead of failing. Fire, then settle.
  assert.equal(x.live().length, 1); x.live()[0].fn(); await settle();
  assert.equal(d.calls.length, 1, 'tick while the first call is in flight: 0 calls');
  d.waits[0].resolve(ANSWER([QS(), MAC()])); await settle();
  assert.equal(x.live().length, 1); x.live()[0].fn(); await settle();
  assert.equal(d.calls.length, 2, 'tick after the answer asks again');
  d.waits[1].resolve(ANSWER([QS(), MAC()])); await settle(); // no promise left open
});

test('SYS-T8 s12 (2) blur while a call is in flight: the answer lands, the Paused mark stays', async () => {
  const d = deferredApi();
  const x = mount([], { gate: {}, extra: { api: d.api } });
  x.m.show(); await settle();
  await x.focus(false);
  assert.ok(flat(x.root.textContent).includes('Paused'), 'Paused mark drawn on blur');
  d.waits[0].resolve(ANSWER([QS(), MAC()])); await settle();
  assert.equal(x.sections().length, 2, 'the answer is drawn');
  assert.ok(flat(x.root.textContent).includes('Paused'), 'Paused mark kept: nothing polls while blurred');
  await x.focus(true);
  assert.equal(d.calls.length, 2, 'regain asks once');
  d.waits[1].resolve(ANSWER([QS(), MAC()])); await settle();
  assert.ok(!flat(x.root.textContent).includes('Paused'), 'Paused mark gone after the regain answer');
});

test('SYS-T8 s12 (3) a failed first call arms the timer at 10000, or at the refreshMs the peek sent; never 30000', async () => {
  const x = mount([new Error('desk restarting'), ANSWER([QS(), MAC()])], { gate: {} });
  await x.m.show(); await settle();
  assert.equal(x.calls.length, 1);
  assert.equal(x.live().length, 1, 'one live timer after the failed first call');
  assert.equal(x.live()[0].ms, 10000, 'retry in 10 s, not 30 s');
  await x.tick();
  assert.equal(x.calls.length, 2, 'the retry asks again'); assert.equal(x.sections().length, 2, 'and draws');
  const y = mount([ANSWER([QS(), MAC()], { refreshMs: 7000 }), new Error('desk restarting')], { gate: {} });
  await y.m.prime(); await y.m.show(); await settle();
  assert.equal(y.calls.length, 2, 'peek then the one show call');
  assert.equal(y.live().length, 1);
  assert.equal(y.live()[0].ms, 7000, 'retry at the refreshMs the peek sent');
});

test('SYS-T8 s13 (1) show() while already shown makes no second GET and keeps one live timer', async () => {
  const x = mount([ANSWER([QS(), MAC()])], { gate: {} });
  const a = x.m.show(); const b = x.m.show(); await a; await b; await settle();
  assert.deepEqual(x.calls, [['GET', '/api/system']], 'two show() calls = one GET');
  assert.equal(x.live().length, 1, 'one live timer');
  x.m.hide(); await x.m.show(); await settle();
  assert.equal(x.calls.length, 2, 'show after hide asks again');
});

test('SYS-T8 s13 (2) index.html: the address of Machines shows the system page only when it is not already the current page', () => {
  const H = one(HTML);
  assert.match(H, /machines: page\('machines', 'sysTab'\)/, 'the address /machines opens it'); assert.match(H, /const v = view === 'machines' \? 'system' : view; if \(pages\.current\(\) !== v\) await /, 'not a second time when a kept tab shows it already: one GET');
  assert.ok(!H.includes("pages.show('system')") && !H.includes('SYS_HASH'), 'no second way in');
});

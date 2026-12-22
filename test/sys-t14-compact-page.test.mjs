// SYS-T14 [sev:high] Dev Desk T-0171: the Machines page Refresh button, "waiting for <Label>", "no answer",
// the ticking "updated N s ago" text and the fast peek timer (public/system.js, fake DOM).
// Owner words (2026-12-21, verbatim): "use public ip only for qserver information transmission, make this as a service on
// mac to check and send at lower frequency lets say 1 min with manual refresh option on dev desk, also make the qserver
// and mac system information 50% smaller in height and 30% by width to accommodate account usage information to the right"
// Δ 2026-12-21 (T-0171, owner: "with manual refresh option on dev desk"): plan r1 section 4.3 + check r1 A5.
// SYS-T14 a one button.sysrefresh per pane (every state), text Refresh, data-refresh, aria-label; no description node;
//            root class "sysmain syscompact".
// SYS-T14 b click on the local pane: one POST { machine }; onRefresh(name); one live timer.
// SYS-T14 c click on mac: "waiting for Mac", tiles kept, button disabled, timer FAST_MS, ticks peek; one full GET per
//            knownMs (A5); pending gone: timer back at knownMs, wait text gone, button usable.
// SYS-T14 d timedOut: .sysnoans "no answer" with an icon; no wait text.
// SYS-T14 e .sysage "updated 5 s ago"; 3 age ticks of +1000 ms: "updated 8 s ago"; no call, no redraw.
// SYS-T14 f POST rejects: "Not updated: <message>"; button usable again; while in flight: disabled + aria-busy.
// SYS-T14 g a redraw after Refresh keeps the table scrollTop and the same slot nodes.
// SYS-T14 h hide() and destroy() cancel the fetch timer and the age timer.
// SYS-T14 i after timedOut the timer is back at knownMs (no fast polling for ever).
// SYS-T14 j (review r1 finding 1) a pending refresh, then every GET fails (desk down): the timer leaves FAST_MS for knownMs
//            (or a longer back-off); at most 3 + 60000 / knownMs calls in 60 s; still one live timer.
// Seams: mountSystem({ document, root, api, schedule, clock, nowMs, onRefresh, ageSchedule }), FAST_MS, AGE_TICK_MS,
// handle.refreshMachine. test/fake-dom.mjs is not edited; helpers live here.
// Red before: system.js has no FAST_MS, no button, no nowMs, no ageSchedule, and .sysage reads "5 s ago".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDocument } from './fake-dom.mjs';

let S = null;
try { S = await import('../public/system.js'); } catch { /* red until B3 */ }
const sys = () => { assert.ok(S, 'public/system.js loads'); return S; };

const GB = 2 ** 30;
const NOW = 1_000_000_000; // view.now (desk clock)
const T0 = 5_000_000; // page clock (nowMs) when the first view lands
const flat = (s) => String(s).replace(/\s+/g, '');
const all = (n, pred, out = []) => { if (pred(n)) out.push(n); for (const k of n.kids ?? []) all(k, pred, out); return out; };
const has = (n, c) => Boolean(n?.classList?.contains?.(c));
const settle = () => new Promise((r) => setTimeout(r, 15));

const procs = (n, base) => Array.from({ length: n }, (_, i) => ({ pid: base + i, user: 'root', state: 'S', cpu: 50 - i, mem: 1, rss: 20480, time: 60, cmd: `p${i}` }));
const QS = (extra = {}) => ({
  name: 'qserver', local: true, state: 'live', at: NOW, seenAt: NOW, stale: false, ceiling: 18, cpu: 37, cores: 4,
  mem: { used: 41 * GB, total: 125 * GB }, load: [3.5, 5.6, 6.9], top: [], perCore: [10, 20, 30, 40], swap: { used: 0, total: 0 },
  uptime: 1000, tasks: 600, procs: procs(30, 5000), ...extra,
});
const MAC = (extra = {}) => ({
  name: 'mac', local: false, state: 'live', at: NOW - 5000, seenAt: NOW - 5000, stale: false, ceiling: 10, cpu: 21, cores: 4,
  mem: { used: 9 * GB, total: 16 * GB }, load: [1.2, 1.5, 1.7], top: [], perCore: [5, 6, 7, 8], swap: { used: 0, total: 8 * GB },
  uptime: 1000, tasks: 400, procs: procs(12, 7000), ...extra,
});
const ANSWER = (machines, extra = {}) => ({ refreshMs: 10000, now: NOW, procN: 15, loadLimit: 18, watching: true, machines, ...extra });
const PENDING = (askedAt = NOW) => ({ askedAt, pending: true, timedOut: false });
const TIMEDOUT = (askedAt = NOW - 50000) => ({ askedAt, pending: false, timedOut: true });

// serve(method, path, body) answers every call; a thrown Error = a failed call. The page clock is x.clockAt.
function mount(serve, { extra = {} } = {}) {
  const document = makeDocument(); const root = document.createElement('main'); document.body.append(root);
  const calls = []; const timers = []; const ageTimers = []; const refreshed = [];
  const x = { now: T0 };
  const api = async (method, path, body) => { calls.push({ method, path, body }); const a = await serve(method, path, body, calls.length); if (a instanceof Error) throw a; return structuredClone(a); };
  const schedule = (fn, ms) => { const t = { fn, ms, live: true }; timers.push(t); return () => { t.live = false; }; };
  const ageSchedule = (fn, ms) => { const t = { fn, ms, live: true }; ageTimers.push(t); return () => { t.live = false; }; };
  const m = sys().mountSystem({ document, root, api, schedule, ageSchedule, clock: () => '02:14', nowMs: () => x.now, onRefresh: (n) => refreshed.push(n), ...extra });
  const live = () => timers.filter((t) => t.live);
  const liveAge = () => ageTimers.filter((t) => t.live);
  const tick = async () => { const l = live(); assert.equal(l.length, 1, `exactly one live fetch timer, got ${l.length}`); x.now += l[0].ms; await l[0].fn(); await settle(); };
  const sec = (name) => all(root, (n) => n.dataset?.machine === name)[0];
  const head = (name) => all(sec(name), (n) => has(n, 'syshead'))[0];
  const btn = (name) => all(sec(name) ?? root, (n) => n.tagName === 'BUTTON' && has(n, 'sysrefresh'))[0];
  const byCls = (name, c) => all(sec(name), (n) => has(n, c));
  const click = async (name) => { const b = btn(name); assert.ok(b, `a Refresh button on ${name}`); await document.fire(b, 'click'); await settle(); };
  return Object.assign(x, { document, root, calls, timers, ageTimers, refreshed, m, live, liveAge, tick, sec, head, btn, byCls, click });
}
// Δ 2026-12-22 (T-0171 review r2): a disabled button drops the focus, so the button says aria-disabled and never disabled.
const off = (b) => { assert.ok(!b.disabled, 'never the disabled attribute: it drops the focus'); return b.getAttribute('aria-disabled') === 'true'; };
const busy = (b) => b.getAttribute?.('aria-busy') === 'true' || b.ariaBusy === 'true' || b.ariaBusy === true;
const dataRefresh = (b) => b.dataset?.refresh ?? b.getAttribute?.('data-refresh');

// ---- a ----
test('SYS-T14 a one button.sysrefresh per pane in every state: type button, text Refresh, data-refresh, aria-label; no description node; root "sysmain syscompact"', async () => {
  const rows = [QS(), MAC(),
    { name: 'mini', local: false, state: 'waiting', at: null, seenAt: null, stale: false, noSystem: true },
    { name: 'box', local: false, state: 'noSystem', at: null, seenAt: null, stale: false, noSystem: true },
    MAC({ name: 'old', state: 'offline', stale: true })];
  const x = mount(() => ANSWER(rows));
  await x.m.show(); await settle();
  assert.equal(x.root.className, 'sysmain syscompact', 'root class');
  for (const r of rows) {
    const s = x.sec(r.name); assert.ok(s, `pane ${r.name}`);
    const bs = all(s, (n) => n.tagName === 'BUTTON' && has(n, 'sysrefresh'));
    assert.equal(bs.length, 1, `${r.name} (${r.state}): exactly one Refresh button`);
    const b = bs[0];
    assert.equal(b.textContent, 'Refresh', `${r.name}: label`);
    assert.equal(b.type ?? b.getAttribute('type'), 'button', `${r.name}: type button`);
    assert.equal(dataRefresh(b), r.name, `${r.name}: data-refresh = machine name`);
    assert.equal(b.getAttribute('aria-label'), `Refresh ${sys().machineLabel(r.name)}`, `${r.name}: aria-label`);
    assert.ok(x.head(r.name).contains(b), `${r.name}: the button sits in the pane head`);
    assert.ok(!off(b), `${r.name}: usable when nothing is pending`);
  }
  // The head holds only the state icon, the name, clock, age, wait / no-answer marks and the button: no description line.
  const allowed = ['sysico', 'sysname', 'systime', 'sysage', 'syswait', 'sysnoans', 'sysrefresh'];
  for (const r of rows) for (const k of x.head(r.name).kids) {
    assert.ok(allowed.some((c) => has(k, c)), `${r.name}: unexpected head child <${k.tagName} class="${k.className}"> "${k.textContent}"`);
  }
  assert.equal(all(x.root, (n) => has(n, 'syswait') || has(n, 'sysnoans')).length, 0, 'no wait or no-answer mark without a refresh key');
});

// ---- b ----
test('SYS-T14 b click Refresh on the local pane: one POST /api/system/refresh { machine }, the answer drawn, onRefresh(name), one live timer', async () => {
  const x = mount((method) => (method === 'POST' ? ANSWER([QS({ cpu: 77 }), MAC()]) : ANSWER([QS(), MAC()])));
  await x.m.show(); await settle();
  assert.deepEqual(x.calls.map((c) => [c.method, c.path]), [['GET', '/api/system']]);
  await x.click('qserver');
  const posts = x.calls.filter((c) => c.method === 'POST');
  assert.equal(posts.length, 1, 'one POST');
  assert.equal(posts[0].path, '/api/system/refresh');
  assert.deepEqual(posts[0].body, { machine: 'qserver' }, 'body { machine }');
  assert.equal(x.calls.length, 2, 'no extra GET after the POST');
  assert.ok(flat(x.sec('qserver').textContent).includes('CPU77%'), 'the POST answer is the new view');
  assert.deepEqual(x.refreshed, ['qserver'], 'onRefresh called once with the local name');
  assert.equal(x.live().length, 1, 'one live fetch timer');
  assert.equal(x.live()[0].ms, 10000, 'nothing pending: the timer stays at refreshMs');
  await x.click('mac');
  assert.deepEqual(x.refreshed, ['qserver'], 'a remote pane does not call onRefresh');
  assert.deepEqual(x.calls.at(-1).body, { machine: 'mac' });
  assert.equal(typeof x.m.refreshMachine, 'function', 'handle.refreshMachine exists');
});

// ---- c ----
test('SYS-T14 c click Refresh on mac: "waiting for Mac", tiles kept, button disabled, timer FAST_MS on peek ticks; pending gone: timer back, text gone', async () => {
  assert.equal(sys().FAST_MS, 2000, 'FAST_MS = 2000');
  let pending = false;
  const x = mount(() => ANSWER([QS(), MAC(pending ? { refresh: PENDING() } : {})]));
  await x.m.show(); await settle();
  assert.equal(x.live()[0].ms, 10000);
  pending = true;
  await x.click('mac');
  const wait = x.byCls('mac', 'syswait');
  assert.equal(wait.length, 1, 'one .syswait in the mac pane');
  assert.equal(flat(wait[0].textContent), flat('waiting for Mac'));
  assert.ok(all(wait[0], (n) => /\bsysico\b/.test(n.className ?? '')).length, 'the wait text carries an icon');
  assert.equal(x.byCls('qserver', 'syswait').length, 0, 'the other pane is not waiting');
  assert.ok(x.byCls('mac', 'systile').length >= 3, 'numbers stay shown while waiting');
  assert.ok(flat(x.sec('mac').textContent).includes('CPU21%'));
  assert.equal(off(x.btn('mac')), true, 'mac Refresh disabled while pending');
  assert.ok(!off(x.btn('qserver')), 'qserver Refresh still usable');
  const asked = x.calls.length; await x.click('mac'); assert.equal(x.calls.length, asked, 'a press while it waits asks nothing');
  assert.equal(x.live().length, 1, 'one live fetch timer');
  assert.equal(x.live()[0].ms, 2000, 'timer at FAST_MS while pending');
  const before = x.calls.length;
  await x.tick();
  assert.deepEqual([x.calls.at(-1).method, x.calls.at(-1).path], ['GET', '/api/system?peek=1'], 'a fast tick peeks');
  assert.equal(x.calls.length, before + 1);
  pending = false;
  await x.tick();
  assert.equal(x.byCls('mac', 'syswait').length, 0, 'wait text gone once the row has no pending refresh');
  assert.ok(!off(x.btn('mac')), 'button usable again');
  assert.equal(x.live().length, 1);
  assert.equal(x.live()[0].ms, 10000, 'timer back at refreshMs');
});

test('SYS-T14 c (A5) knownMs 10000, pending for 12 s of fast ticks: exactly one tick is a full GET, the others peek; one live timer', async () => {
  let pending = false;
  const x = mount(() => ANSWER([QS(), MAC(pending ? { refresh: PENDING() } : {})]));
  await x.m.show(); await settle(); // full GET at T0
  pending = true;
  await x.click('mac'); // POST at T0, the answer is pending
  assert.equal(x.calls.at(-1).method, 'POST');
  const start = x.calls.length;
  for (let s = 0; s < 6; s += 1) { await x.tick(); assert.equal(x.live().length, 1, 'one live timer'); assert.equal(x.live()[0].ms, 2000, 'still fast'); }
  assert.equal(x.now - T0, 12000, '12 s of fast ticks');
  const ticks = x.calls.slice(start);
  assert.equal(ticks.length, 6, 'one call per tick');
  assert.ok(ticks.every((c) => c.method === 'GET'), 'ticks only GET');
  const full = ticks.filter((c) => c.path === '/api/system');
  const peek = ticks.filter((c) => c.path === '/api/system?peek=1');
  assert.equal(full.length, 1, `exactly one full GET in 12 s: ${ticks.map((c) => c.path).join(' ')}`);
  assert.equal(peek.length, 5, 'the other ticks peek');
});

// ---- d ----
test('SYS-T14 d timedOut: .sysnoans "no answer" with an icon in the mac head; no wait text; numbers kept; button usable', async () => {
  const x = mount(() => ANSWER([QS(), MAC({ refresh: TIMEDOUT() })]));
  await x.m.show(); await settle();
  const no = x.byCls('mac', 'sysnoans');
  assert.equal(no.length, 1, 'one .sysnoans');
  assert.equal(flat(no[0].textContent), flat('no answer'));
  assert.ok(all(no[0], (n) => /\bsysico\b/.test(n.className ?? '')).length, 'status = icon + label');
  assert.ok(x.head('mac').contains(no[0]), 'in the pane head');
  assert.equal(x.byCls('mac', 'syswait').length, 0, 'not waiting');
  assert.ok(flat(x.sec('mac').textContent).includes('CPU21%'), 'numbers kept');
  assert.ok(!off(x.btn('mac')), 'Refresh usable to ask again');
  assert.equal(x.byCls('qserver', 'sysnoans').length, 0);
});

// ---- e ----
test('SYS-T14 e .sysage "updated 5 s ago"; 3 age ticks with nowMs +1000 each: "updated 8 s ago"; no call, no redraw', async () => {
  assert.equal(sys().AGE_TICK_MS, 1000, 'AGE_TICK_MS = 1000');
  const x = mount(() => ANSWER([QS(), MAC()]));
  await x.m.show(); await settle();
  const age = (name) => x.byCls(name, 'sysage').map((n) => n.textContent);
  assert.deepEqual(age('mac'), ['updated 5 s ago']);
  assert.deepEqual(age('qserver'), ['updated 0 s ago']);
  assert.equal(x.liveAge().length, 1, 'one live age timer');
  assert.equal(x.liveAge()[0].ms, 1000, 'age timer every AGE_TICK_MS');
  const secBefore = x.sec('mac'); const calls = x.calls.length;
  for (let i = 0; i < 3; i += 1) { x.now += 1000; await x.liveAge()[0].fn(); }
  await settle();
  assert.deepEqual(age('mac'), ['updated 8 s ago'], 'age counts on with the page clock');
  assert.deepEqual(age('qserver'), ['updated 3 s ago']);
  assert.equal(x.calls.length, calls, 'age ticks make no call');
  assert.equal(x.sec('mac'), secBefore, 'age ticks do not redraw the pane');
  // A new view resets gotAt: the age is view.now - m.at again.
  await x.tick();
  assert.deepEqual(age('mac'), ['updated 5 s ago'], 'a new view restarts the count from its own now');
});

// ---- f ----
test('SYS-T14 f POST in flight: button disabled + aria-busy; POST rejects: "Not updated: <message>", button usable again', async () => {
  let fail = null;
  const x = mount((method) => {
    if (method !== 'POST') return ANSWER([QS(), MAC()]);
    return new Promise((resolve, reject) => { fail = () => reject(new Error('desk busy')); });
  });
  await x.m.show(); await settle();
  x.document.fire(x.btn('mac'), 'click'); await settle(); // not awaited: the POST stays open
  const b = x.btn('mac');
  assert.equal(off(b), true, 'disabled while the POST is in flight');
  assert.ok(busy(b), 'aria-busy while the POST is in flight');
  assert.ok(fail, 'the POST was sent');
  fail(); await settle();
  assert.ok(flat(x.root.textContent).includes(flat('Not updated: desk busy')), x.root.textContent.slice(0, 300));
  const after = x.btn('mac');
  assert.ok(!off(after), 'button usable again');
  assert.ok(!busy(after), 'aria-busy cleared');
  assert.equal(x.live().length, 1, 'one live timer');
  assert.equal(x.live()[0].ms, 10000, 'a failed POST does not start fast polling');
});

// ---- g ----
test('SYS-T14 g a redraw after Refresh keeps the process table scrollTop and the same slot nodes', async () => {
  const x = mount(() => ANSWER([QS(), MAC()]));
  const { usage, tokens } = x.m.slots;
  await x.m.show(); await settle();
  const wrap = () => all(x.sec('qserver'), (n) => has(n, 'sysprocwrap'))[0];
  const w = wrap(); assert.ok(w, 'process wrap');
  w.scrollTop = 120; await x.document.fire(w, 'scroll');
  await x.click('qserver');
  assert.notEqual(wrap(), w, 'the pane was redrawn');
  assert.equal(wrap().scrollTop, 120, 'scrollTop kept across the Refresh redraw');
  assert.equal(x.m.slots.usage, usage); assert.equal(x.m.slots.tokens, tokens);
  assert.ok(x.root.contains(usage) && x.root.contains(tokens), 'slots still in the page');
});

// ---- h ----
test('SYS-T14 h hide() cancels the fetch timer and the age timer; show() arms one of each again; destroy() cancels both', async () => {
  const x = mount(() => ANSWER([QS(), MAC()]));
  await x.m.show(); await settle();
  assert.equal(x.live().length, 1); assert.equal(x.liveAge().length, 1);
  x.m.hide();
  assert.equal(x.live().length, 0, 'fetch timer cancelled');
  assert.equal(x.liveAge().length, 0, 'age timer cancelled');
  await x.m.show(); await settle();
  assert.equal(x.live().length, 1, 'one fetch timer after show'); assert.equal(x.liveAge().length, 1, 'one age timer after show');
  x.m.destroy();
  assert.equal(x.live().length, 0, 'destroy cancels the fetch timer');
  assert.equal(x.liveAge().length, 0, 'destroy cancels the age timer');
});

// ---- i ----
test('SYS-T14 i a pending row that turns timedOut: the timer goes back to knownMs, the ticks are full GETs again', async () => {
  let row = { refresh: PENDING() };
  const x = mount(() => ANSWER([QS(), MAC(row)]));
  await x.m.show(); await settle();
  assert.equal(x.live()[0].ms, 2000, 'pending: fast');
  row = { refresh: TIMEDOUT() };
  await x.tick();
  assert.equal(x.byCls('mac', 'sysnoans').length, 1, 'no answer shown');
  assert.equal(x.live().length, 1);
  assert.equal(x.live()[0].ms, 10000, 'timedOut: back at knownMs');
  const n = x.calls.length;
  await x.tick();
  assert.equal(x.calls.length, n + 1);
  assert.equal(x.calls.at(-1).path, '/api/system', 'a normal tick, no peek');
  assert.equal(x.live()[0].ms, 10000, 'and stays at knownMs');
});

// ---- j ----
// Δ 2026-12-22 (T-0171 review r1 finding 1, owner: "check and send at lower frequency lets say 1 min with manual refresh
// option on dev desk"): a stale view that still says pending must not keep a 2 s poll alive while the desk is down.
test('SYS-T14 j Refresh pending, then every GET fails: the timer goes back to knownMs or longer, never stays at FAST_MS; one live timer', async () => {
  let down = false; let pending = false;
  const x = mount((method) => (down && method === 'GET' ? new Error('desk down') : ANSWER([QS(), MAC(pending ? { refresh: PENDING() } : {})])));
  await x.m.show(); await settle();
  pending = true;
  await x.click('mac');
  assert.equal(x.live()[0].ms, 2000, 'pending: fast');
  down = true;
  const start = x.calls.length; const t0 = x.now;
  for (let i = 0; i < 40 && x.now - t0 < 60000; i += 1) await x.tick(); // tick() asserts exactly one live timer each time
  const failed = x.calls.slice(start);
  assert.ok(failed.every((c) => c.method === 'GET'), 'only GETs while down');
  assert.ok(failed.length <= 3 + 60000 / 10000, `at most 9 calls in 60 s while the desk is down, got ${failed.length}`);
  assert.equal(x.live().length, 1, 'one live timer');
  assert.ok(x.live()[0].ms >= 10000, `after the failures the timer is knownMs or longer, got ${x.live()[0].ms}`);
  assert.ok(flat(x.root.textContent).includes(flat('Not updated: desk down')), 'the failure is shown');
});

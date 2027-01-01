// SYS-T10 [sev:high] Dev Desk T-0158: the Claude usage panel and Top token use card (public/sysusage.js, public/sysusage.css) and the Activity openAgent hook (public/activity.js).
// Owner words (2026-12-21, verbatim): "dev desk upgrade for mac , qserver status like htop , btop , pending"
// Owner words (2026-12-21, verbatim): "refresh rate should be 10s only when someone is watching the page also disaply current accpunt usage (claude)and details what has consume max token ,every 10s"
// SYS-T10 §1 visibility gate: show() while not visible = 0 calls; its own timer tick while not visible = 0 calls; visible = 1 call; refresh() gated; hide() stops it; timer 10 s.
// SYS-T10 §2 over limitPct: 92% = crit + icon + "Over 91%"; 91% is not.
// SYS-T10 §3 reset texts: "resets hh:mm" for 5 hours; day and time for the week.
// SYS-T10 §4 an account with null numbers shows its note.
// SYS-T10 §5 Top token use: window (5 h, 7 d) and group (Session, Ticket, Repo, Model) switch; 10 rows without a saved layout, up to 30 with one (T-0218); order kept; Mac share line.
// SYS-T10 §6 clicks: session row with an agent calls openAgent(agent); agent null = no button; ticket row calls openTicket; repo and model rows plain.
// SYS-T10 §7 off answer shows "Usage is off".
// SYS-T10 §8 createActivity's handle has openAgent and it opens the agent panel.
// SYS-T10 §9 a rejected call (old server 404) shows "Not updated", keeps the last view, never throws.
// SYS-T10 §10 values only by textContent: a planted <b> stays text; no innerHTML in sysusage.js.
// SYS-T10 §11 sysusage.css: sysu- classes, font sizes on --fs-bump, no width media rule, cards fill the slot and scroll inside.
// SYS-T10 §12 fix r1 C3: a stale account row keeps its percent, shows "as of hh:mm", is never red (no crit, no "Over"), bars dimmed.
// SYS-T10 §13 fix r1 regain: visibilitychange on the document or focus on the injected win = one immediate call; not shown or in flight = none.
// SYS-T10 §14 fix r1 off back-off: an off answer moves the one timer to 60 s; an on answer moves it back to 10 s.
// SYS-T10 §15 fix r1 in-flight guard: a tick while a call is in flight makes no second call.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PINNED_SITE } from './fixtures/pins.mjs'; // T-0425: this test holds what OUR desk shows
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeDocument } from './fake-dom.mjs';
globalThis.DeskSite = PINNED_SITE; // as index.html does with the board answer of our desk

process.env.TZ = 'UTC'; // reset times are local clock: name the zone so the literals hold anywhere

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let U = null;
try { U = await import('../public/sysusage.js'); } catch { /* red until W6 build lands */ }
const mod = () => { assert.ok(U, 'public/sysusage.js exists and loads'); assert.equal(typeof U.mountSysUsage, 'function', 'sysusage.js exports mountSysUsage'); return U; };

const NOW = Date.UTC(2026, 11, 21, 12, 0);
const all = (n, pred, out = []) => { if (n && pred(n)) out.push(n); for (const k of n?.kids ?? []) all(k, pred, out); return out; };
const settle = () => new Promise((r) => setTimeout(r, 15));
const txt = (n) => String(n?.textContent ?? '');
const cls = (n) => String(n?.className ?? (n?.getAttribute?.('class') ?? ''));
const buttons = (root) => all(root, (n) => n.tagName === 'BUTTON');
const btnText = (root, label) => buttons(root).filter((b) => txt(b).trim() === label);
// The smallest element under root whose text holds every needle: the account row or token row.
const rowOf = (root, ...needles) => all(root, (n) => n.tagName !== '#TEXT' && needles.every((s) => txt(n).includes(s)))
  .sort((a, b) => txt(a).length - txt(b).length)[0] ?? null;
const hasCrit = (row) => all(row, (n) => /\bcrit\b/.test(cls(n))).length > 0 || /\bcrit\b/.test(cls(row));
const hasIcon = (row) => all(row, (n) => /icon/i.test(cls(n)) || n.getAttribute?.('aria-hidden') === 'true' || n.tagName === 'svg').length > 0;

const g = (prefix, n, extra = () => ({})) => Array.from({ length: n }, (_, i) => ({
  id: `${prefix}-${String.fromCharCode(97 + i)}`, label: `${prefix}-${String.fromCharCode(97 + i)}`, tokens: 9_000_000 - i * 500_000, agent: null, ticket: null, ...extra(i) }));
const ACCT = (label, five, week, extra = {}) => ({ label, machine: 'qserver', fiveHour: five, week, at: NOW, note: null, ...extra });
const ANSWER = (extra = {}) => ({
  now: NOW, limitPct: 91,
  accounts: [
    ACCT('Desk', { pct: 92, resetsAt: Date.UTC(2026, 11, 21, 14, 5) }, { pct: 40, resetsAt: Date.UTC(2026, 11, 24, 9, 30) }),
    ACCT('Mac company', { pct: 91, resetsAt: Date.UTC(2026, 11, 21, 16, 45) }, { pct: 12, resetsAt: Date.UTC(2026, 11, 25, 18, 0) }, { machine: 'mac' }),
    ACCT('Mac personal', null, null, { machine: 'mac', note: 'sign-in expired' }),
  ],
  top: {
    h5: {
      session: [
        { id: 'sess-0001-full-id', label: 'lead hem-ag', tokens: 9_500_000, agent: 'agent-lead-77', ticket: 'T-0158' },
        { id: 'sess-0002-full-id', label: 'sess-orph', tokens: 9_400_000, agent: null, ticket: null },
        ...g('sess', 10),
      ],
      ticket: [{ id: 'T-0007', label: 'T-0007', tokens: 5_000_000, agent: null, ticket: 'T-0007' }, ...g('tick', 3)],
      repo: [{ id: 'dev-desk', label: 'dev-desk', tokens: 4_000_000, agent: null, ticket: null }],
      model: [{ id: 'claude-opus-5-5', label: 'claude-opus-5-5', tokens: 3_000_000, agent: null, ticket: null }],
    },
    d7: { session: g('week', 4), ticket: g('wtick', 2), repo: g('wrepo', 2), model: g('wmodel', 2) },
  },
  macShare: { pct: 23, at: '2026-12-21T11:00:00Z' },
  ...extra,
});

function makeWin() {
  const w = { listeners: [] };
  w.addEventListener = (type, fn) => { w.listeners.push({ type, fn }); };
  w.removeEventListener = (type, fn) => { w.listeners = w.listeners.filter((l) => !(l.type === type && l.fn === fn)); };
  w.fire = async (type) => { await Promise.all(w.listeners.filter((l) => l.type === type).map((l) => l.fn({ type }))); await settle(); };
  return w;
}
function mount(answers = [ANSWER()], { visible = true, win, hold = false } = {}) {
  const document = makeDocument();
  const usageRoot = document.createElement('div'); const tokensRoot = document.createElement('div');
  document.body.append(usageRoot, tokensRoot);
  const calls = []; const timers = []; const agents = []; const tickets = []; let i = 0;
  const state = { visible };
  // api may be called as api(path) or api(method, path): record the path either way.
  const api = async (...args) => {
    const path = args.find((a) => typeof a === 'string' && a.startsWith('/')) ?? args[0];
    const method = args.length > 1 && typeof args[0] === 'string' && !args[0].startsWith('/') ? args[0] : 'GET';
    calls.push([method, path]);
    if (hold) await new Promise((r) => { state.release = r; });
    const a = answers[Math.min(i++, answers.length - 1)];
    if (a instanceof Error) throw a;
    return structuredClone(a);
  };
  const schedule = (fn, ms) => { const t = { fn, ms, live: true }; timers.push(t); return () => { t.live = false; }; };
  const m = mod().mountSysUsage({ document, usageRoot, tokensRoot, api, openAgent: (id) => { agents.push(id); }, openTicket: (k) => { tickets.push(k); },
    visible: () => state.visible, schedule, ...(win ? { win } : {}) });
  const live = () => timers.filter((t) => t.live);
  const tick = async () => { for (const t of live()) await t.fn(); await settle(); };
  return { document, usageRoot, tokensRoot, calls, timers, live, tick, agents, tickets, state, m };
}
const show = async (p) => { await p.m.show(); await settle(); };
const pick = async (p, label) => { const b = btnText(p.tokensRoot, label)[0]; assert.ok(b, `a "${label}" button in the Top token use card`); await p.document.fire(b, 'click'); await settle(); };

// ---- §1 visibility gate ----
test('SYS-T10 §1 show() while visible() is false makes 0 calls', async () => {
  const p = mount([ANSWER()], { visible: false });
  await show(p);
  assert.equal(p.calls.length, 0);
});
test('SYS-T10 §1 its own timer tick while visible() is false makes 0 calls; once visible a tick makes exactly 1 call to GET /api/system/usage', async () => {
  const p = mount([ANSWER()], { visible: false });
  await show(p);
  assert.ok(p.live().length >= 1, 'a timer is armed even while hidden, so polling resumes when watched');
  await p.tick(); await p.tick();
  assert.equal(p.calls.length, 0, 'hidden ticks fetch nothing');
  p.state.visible = true;
  await p.tick();
  assert.deepEqual(p.calls, [['GET', '/api/system/usage']]);
});
test('SYS-T10 §1 show() while visible makes exactly 1 call; refresh() while hidden makes 0', async () => {
  const p = mount();
  await show(p);
  assert.deepEqual(p.calls, [['GET', '/api/system/usage']]);
  p.state.visible = false;
  await p.m.refresh(); await settle();
  assert.equal(p.calls.length, 1, 'refresh asks visible() first');
});
test('SYS-T10 §1 the poll timer is 10 s (owner: "every 10s"), one live timer, and hide() stops it', async () => {
  const p = mount();
  await show(p);
  assert.equal(p.live().length, 1, 'one live timer');
  assert.equal(p.live()[0].ms, 10000);
  p.m.hide();
  const before = p.calls.length;
  await p.tick();
  assert.equal(p.calls.length, before, 'no fetch after hide');
});

// ---- §2 over the limit ----
test('SYS-T10 §2 92% over limitPct 91 = crit + icon + "Over 91%"; 91% is not over', async () => {
  const p = mount();
  await show(p);
  const desk = rowOf(p.usageRoot, 'Desk', '92%');
  assert.ok(desk, 'the Desk row shows 92%');
  assert.ok(txt(desk).includes('Over 91%'), 'label "Over 91%"');
  assert.ok(hasCrit(desk), 'crit class on the over row');
  assert.ok(hasIcon(desk), 'an icon beside the label (status never by colour alone)');
  const mac = rowOf(p.usageRoot, 'Mac company', '91%');
  assert.ok(mac, 'the Mac company row shows 91%');
  assert.ok(!txt(mac).includes('Over'), '91% is not over 91');
  assert.ok(!hasCrit(mac), 'no crit class at exactly the limit');
});

// ---- §3 reset texts ----
test('SYS-T10 §3 5-hour reset "resets 14:05"; week reset names the day and the time', async () => {
  const p = mount();
  await show(p);
  const desk = rowOf(p.usageRoot, 'Desk', '92%');
  assert.ok(txt(desk).includes('resets 14:05'), `5-hour reset text in: ${txt(desk)}`);
  assert.match(txt(desk), /Thu[^\n]*09:30/, 'week reset: day (Thu, 24 Dec) and time');
  const mac = rowOf(p.usageRoot, 'Mac company', '91%');
  assert.ok(txt(mac).includes('resets 16:45'));
});

// ---- §4 note row ----
test('SYS-T10 §4 an account with null numbers shows its note and no percent', async () => {
  const p = mount();
  await show(p);
  const row = rowOf(p.usageRoot, 'Mac personal', 'sign-in expired');
  assert.ok(row, 'the note "sign-in expired" sits in the Mac personal row');
  assert.ok(!/\d%/.test(txt(row)), 'no percent for null numbers');
  assert.ok(!txt(row).includes('Over'));
});

// ---- §5 window and group ----
test('SYS-T10 §5 5 h + Session: 10 rows, in the order sent; the 11th and 12th are not shown', async () => {
  const p = mount();
  await show(p);
  await pick(p, '5 h'); await pick(p, 'Session');
  const t = txt(p.tokensRoot);
  const shown = ['lead hem-ag', 'sess-orph', ...g('sess', 8).map((r) => r.label)];
  let at = -1;
  for (const l of shown) { const k = t.indexOf(l); assert.ok(k > at, `${l} shown, after the row before it`); at = k; }
  assert.ok(!t.includes('sess-i'), '11th row not shown');
  assert.ok(!t.includes('sess-j'), '12th row not shown');
});
// Δ 2026-12-22 (T-0218): with a card layout (data-grid-on) every row sent, 30 at most; without one the 10 above stay.
test('SYS-T10 §5 with a card layout up to 30 rows; the switch shows at once, with no new call; back to 10 without it', async () => {
  let fire = null; const win = Object.assign(makeWin(), { MutationObserver: class { constructor(f) { this.f = f; } observe(n, o) { if (o.attributeFilter?.includes('data-grid-on')) fire = this.f; } disconnect() {} } });
  const a = ANSWER(); a.top.h5.session = Array.from({ length: 35 }, (_, i) => ({ id: `s${i}`, label: `row-${i}`, tokens: 1000 - i, agent: null, ticket: null }));
  const p = mount([a], { win }); const main = p.document.createElement('main'); main.dataset.grid = 'machines'; p.document.body.append(main); main.append(p.tokensRoot);
  const n = () => all(p.tokensRoot, (x) => x.dataset?.row !== undefined).length;
  await show(p); assert.equal(n(), 10, 'no layout: 10');
  assert.equal(typeof fire, 'function', 'the card watches the grid switch');
  const calls = p.calls.length; main.dataset.gridOn = ''; fire(); assert.equal(n(), 30, 'layout: 30 of 35');
  delete main.dataset.gridOn; fire(); assert.equal(n(), 10, 'reset: 10 again'); assert.equal(p.calls.length, calls, 'no call for the switch');
});
test('SYS-T10 §5 the 7 d window and the Ticket, Repo, Model groups switch the rows', async () => {
  const p = mount();
  await show(p);
  await pick(p, '7 d'); await pick(p, 'Session');
  assert.ok(txt(p.tokensRoot).includes('week-a') && !txt(p.tokensRoot).includes('lead hem-ag'), '7 d sessions');
  await pick(p, 'Ticket');
  assert.ok(txt(p.tokensRoot).includes('wtick-b') && !txt(p.tokensRoot).includes('week-a'), '7 d tickets');
  await pick(p, '5 h');
  assert.ok(txt(p.tokensRoot).includes('T-0007') && !txt(p.tokensRoot).includes('wtick-b'), 'group kept, window back to 5 h');
  await pick(p, 'Repo');
  assert.ok(txt(p.tokensRoot).includes('dev-desk') && !txt(p.tokensRoot).includes('T-0007'));
  await pick(p, 'Model');
  assert.ok(txt(p.tokensRoot).includes('claude-opus-5-5') && !txt(p.tokensRoot).includes('dev-desk'));
});
test('SYS-T10 §5 "Mac share 7 d 23%" line when macShare is set; none when null', async () => {
  const p = mount();
  await show(p);
  assert.match(txt(p.usageRoot) + txt(p.tokensRoot), /Mac share 7 d\s*23%/);
  const q = mount([ANSWER({ macShare: null })]);
  await show(q);
  assert.ok(!(txt(q.usageRoot) + txt(q.tokensRoot)).includes('Mac share'));
});

// ---- §6 clicks ----
test('SYS-T10 §6 a session row with an agent is a button that calls openAgent with the agent id; agent null = no button', async () => {
  const p = mount();
  await show(p);
  await pick(p, '5 h'); await pick(p, 'Session');
  const b = buttons(p.tokensRoot).find((n) => txt(n).includes('lead hem-ag'));
  assert.ok(b, 'session row with an agent is a button');
  await p.document.fire(b, 'click'); await settle();
  assert.deepEqual(p.agents, ['agent-lead-77']);
  assert.ok(txt(p.tokensRoot).includes('sess-orph'), 'the agent-less row is still listed');
  assert.equal(buttons(p.tokensRoot).filter((n) => txt(n).includes('sess-orph')).length, 0, 'agent null = no button');
});
test('SYS-T10 §6 a ticket row calls openTicket with the key; repo and model rows have no button', async () => {
  const p = mount();
  await show(p);
  await pick(p, '5 h'); await pick(p, 'Ticket');
  const b = buttons(p.tokensRoot).find((n) => txt(n).includes('T-0007'));
  assert.ok(b, 'ticket row is a button');
  await p.document.fire(b, 'click'); await settle();
  assert.deepEqual(p.tickets, ['T-0007']);
  assert.deepEqual(p.agents, []);
  await pick(p, 'Repo');
  assert.ok(txt(p.tokensRoot).includes('dev-desk'));
  assert.equal(buttons(p.tokensRoot).filter((n) => txt(n).includes('dev-desk')).length, 0, 'repo row plain');
  await pick(p, 'Model');
  assert.equal(buttons(p.tokensRoot).filter((n) => txt(n).includes('claude-opus-5-5')).length, 0, 'model row plain');
});

// ---- §7 off ----
test('SYS-T10 §7 an off answer shows "Usage is off" and no account rows', async () => {
  const p = mount([{ off: true, accounts: [] }]);
  await show(p);
  assert.ok(txt(p.usageRoot).includes('Usage is off'));
  assert.ok(!/\d%/.test(txt(p.usageRoot)));
});

// ---- §8 Activity hook ----
test('SYS-T10 §8 createActivity returns openAgent, and calling it opens that agent\'s panel', async () => {
  const { createActivity } = await import('../public/activity.js');
  const doc = makeDocument(); const asked = []; const opened = [];
  const api = async (path) => { asked.push(path);
    if (path.startsWith('/api/flow/agents/')) { const id = decodeURIComponent(path.slice(17)); return { id, name: `${id} agent`, kind: 'lead', model: 'claude-opus-5-5', colour: 'green', state: 'active', tokens: {} }; }
    if (path.startsWith('/api/flow/agents')) return [];
    if (path.startsWith('/api/flow/tasks')) return [];
    if (path === '/api/flow' || path.startsWith('/api/flow?')) return { agents: [], edges: [] };
    return null; };
  const a = createActivity({ document: doc, api, openPanel: (el) => { opened.push(el.getAttribute('aria-label')); return true; }, now: () => NOW, schedule: () => () => {}, overlay: null, debounceMs: 0 });
  assert.equal(typeof a.openAgent, 'function', 'handle.openAgent');
  await a.openAgent('agent-lead-77'); await settle();
  assert.ok(asked.includes('/api/flow/agents/agent-lead-77'), 'asks for that agent');
  assert.deepEqual(opened, ['Agent agent-lead-77 agent']);
});

// ---- §9 failed call ----
test('SYS-T10 §9 a rejected first call (old server 404) shows "Not updated" and does not throw', async () => {
  const p = mount([new Error('404 Not Found')]);
  await assert.doesNotReject(() => p.m.show());
  await settle();
  assert.ok((txt(p.usageRoot) + txt(p.tokensRoot)).includes('Not updated'));
});
test('SYS-T10 §9 a rejected later call keeps the last view and adds "Not updated"', async () => {
  const p = mount([ANSWER(), new Error('404 Not Found')]);
  await show(p);
  assert.ok(!(txt(p.usageRoot) + txt(p.tokensRoot)).includes('Not updated'), 'no failure line on a good answer');
  await assert.doesNotReject(async () => { await p.tick(); });
  assert.equal(p.calls.length, 2, 'the tick fetched');
  assert.ok((txt(p.usageRoot) + txt(p.tokensRoot)).includes('Not updated'));
  assert.ok(rowOf(p.usageRoot, 'Desk', '92%'), 'last account view kept');
});

// ---- §10 textContent only ----
test('SYS-T10 §10 a planted <b> in a label stays literal text; no node gets innerHTML', async () => {
  const bad = ANSWER();
  bad.accounts[0].label = '<b>x</b>';
  bad.top.h5.session[1].label = '<b>tok</b>';
  bad.accounts[2].note = '<i>n</i>';
  const p = mount([bad]);
  await show(p);
  await pick(p, '5 h'); await pick(p, 'Session');
  assert.ok(txt(p.usageRoot).includes('<b>x</b>'), 'account label kept as text');
  assert.ok(txt(p.usageRoot).includes('<i>n</i>'), 'note kept as text');
  assert.ok(txt(p.tokensRoot).includes('<b>tok</b>'), 'token row label kept as text');
  const html = all(p.document.body, (n) => Object.prototype.hasOwnProperty.call(n, 'innerHTML') || Object.prototype.hasOwnProperty.call(n, 'outerHTML'));
  assert.equal(html.length, 0, 'no innerHTML or outerHTML set on any node');
});
test('SYS-T10 §10 sysusage.js source has no innerHTML, outerHTML, insertAdjacentHTML or document.write', () => {
  const f = join(ROOT, 'public', 'sysusage.js');
  assert.ok(existsSync(f), 'public/sysusage.js exists');
  const src = readFileSync(f, 'utf8');
  assert.doesNotMatch(src, /innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
});

// ---- §11 css ----
test('SYS-T10 §11 sysusage.css: class selectors start sysu- (or the .sysmain scope), font sizes on --fs-bump, no width media rule', () => {
  const f = join(ROOT, 'public', 'sysusage.css');
  assert.ok(existsSync(f), 'public/sysusage.css exists');
  const css = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const classes = [...css.matchAll(/\.([A-Za-z_][\w-]*)(?=[^{}]*\{)/g)].map((m) => m[1]);
  assert.ok(classes.length > 0, 'has class rules');
  const stray = [...new Set(classes.filter((c) => !c.startsWith('sysu-') && c !== 'sysmain' && !['crit', 'warn', 'good', 'on', 'active', 'link'].includes(c)))];
  assert.deepEqual(stray, [], 'every class is sysu- prefixed (state words, the shared link class and the .sysmain scope allowed)');
  for (const m of css.matchAll(/font-size\s*:\s*([^;}]+)/g)) assert.match(m[1].trim(), /^calc\(\s*\d+(\.\d+)?px\s*\+\s*var\(--fs-bump\)\s*\)$/, `font-size ${m[1]}`);
  assert.doesNotMatch(css, /@media[^{]*\b(max|min)-width/, 'no width media rule');
  assert.match(css, /height\s*:\s*100%/, 'a card fills its slot');
  assert.match(css, /overflow(-y)?\s*:\s*auto/, 'and scrolls inside it');
});

// ---- §12 C3 stale account row ----
test('SYS-T10 §12 a stale account row keeps its percent, shows "as of 09:07", no crit, no "Over", bars dimmed', async () => {
  const a = ANSWER();
  a.accounts[1] = ACCT('Mac company', { pct: 95, resetsAt: Date.UTC(2026, 11, 21, 16, 45) }, { pct: 12, resetsAt: null }, { machine: 'mac', stale: true, at: Date.UTC(2026, 11, 21, 9, 7) });
  const p = mount([a]);
  await show(p);
  const row = rowOf(p.usageRoot, 'Mac company', '95%');
  assert.ok(row, 'the stale row keeps its percent');
  const box = all(p.usageRoot, (n) => n.dataset?.account === 'Mac company')[0];
  assert.ok(box, 'the account box');
  assert.ok(txt(box).includes('as of 09:07'), `as-of text in: ${txt(box)}`);
  assert.ok(!txt(box).includes('Over'), 'a stale row never says Over');
  assert.ok(!hasCrit(box), 'a stale row is never red');
  assert.match(cls(box), /\bsysu-stale\b/, 'stale class dims the bars');
  const desk = all(p.usageRoot, (n) => n.dataset?.account === 'Desk')[0];
  assert.ok(hasCrit(desk) && !txt(desk).includes('as of'), 'a fresh over row is still red, no as-of');
});
test('SYS-T10 §12 sysusage.css dims the bars of a stale row', () => {
  const css = readFileSync(join(ROOT, 'public', 'sysusage.css'), 'utf8');
  assert.match(css, /\.sysu-stale[^{]*\{[^}]*opacity\s*:/, 'a .sysu-stale rule with opacity');
});

// ---- §13 regain ----
test('SYS-T10 §13 visibilitychange and focus on the injected win each make exactly 1 call at once', async () => {
  const win = makeWin();
  const p = mount([ANSWER()], { visible: false, win });
  await show(p);
  assert.equal(p.calls.length, 0);
  p.state.visible = true;
  await p.document.fire(p.document, 'visibilitychange'); await settle();
  assert.equal(p.calls.length, 1, 'regain by visibilitychange = 1 call');
  await win.fire('focus');
  assert.equal(p.calls.length, 2, 'regain by focus = 1 call');
  p.m.hide();
  await win.fire('focus'); await p.document.fire(p.document, 'visibilitychange'); await settle();
  assert.equal(p.calls.length, 2, 'not shown = no call on regain');
});
test('SYS-T10 §13 a regain while still hidden, or while a call is in flight, makes no call', async () => {
  const win = makeWin();
  const p = mount([ANSWER()], { visible: false, win });
  await show(p);
  await win.fire('focus');
  assert.equal(p.calls.length, 0, 'hidden regain = no call');
  const win2 = makeWin();
  const q = mount([ANSWER()], { win: win2, hold: true });
  const first = q.m.show(); await settle();
  assert.equal(q.calls.length, 1);
  await win2.fire('focus');
  assert.equal(q.calls.length, 1, 'in flight = no second call');
  q.state.release(); await first;
});

// ---- §14 off back-off ----
test('SYS-T10 §14 an off answer moves the one timer to 60 s; an on answer moves it back to 10 s', async () => {
  const p = mount([{ off: true, accounts: [] }, { off: true, accounts: [] }, ANSWER()]);
  await show(p);
  assert.equal(p.live().length, 1, 'one live timer');
  assert.equal(p.live()[0].ms, 60000, 'off = one ask per 60 s');
  await p.tick();
  assert.equal(p.calls.length, 2);
  assert.equal(p.live().length, 1); assert.equal(p.live()[0].ms, 60000);
  await p.tick();
  assert.equal(p.calls.length, 3);
  assert.equal(p.live().length, 1, 'still one live timer');
  assert.equal(p.live()[0].ms, 10000, 'on again = 10 s');
});

// ---- §15 in-flight guard ----
test('SYS-T10 §15 a tick while a call is in flight makes no second call', async () => {
  const p = mount([ANSWER()], { hold: true });
  const first = p.m.show(); await settle();
  assert.equal(p.calls.length, 1);
  for (const t of p.live()) t.fn(); await settle();
  assert.equal(p.calls.length, 1, 'no overlap');
  p.state.release(); await first; await settle();
  const second = Promise.all(p.live().map((t) => t.fn())); await settle();
  assert.equal(p.calls.length, 2, 'the next tick after the answer fetches');
  p.state.release(); await second;
});

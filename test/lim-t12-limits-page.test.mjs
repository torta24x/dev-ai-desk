// LIM-T12 [sev:high] Dev Desk T-0248: the Limits card in the Machines tab (public/limits.js, public/limits.css, index.html).
// Owner words (2026-12-24, verbatim): "use the same account, continue using it ... As soon as you hit the limit, let me know. I'll ... reset the account for this."
// Owner words (2026-12-24, verbatim): "there's no need to switch context as of now. We just want the process to be built, the entire process in a very structured way. Either we can access it from dev desk or from here via skill, let's say, but no need for us dedicatedly right now changing the account for now."
// Seam (plan-r1.md 10.3, check-r1.md C1, C9): mountLimits({ document, root, tab, api, openTicket, visible, schedule, win })
//   root = the usage slot (sysPage.slots.usage), tab = the Machines tab button (#sysTab, holds #sysN); mountLimits makes
//   span#limN right after #sysN. Returns { show, hide, refresh }.
//   api(method, path, body) as deskApi in index.html. GET /api/limits answers { now, usage, stopped, record, step, next,
//   canSwitch, slots, current } (coordinator 12-24: stopped = array of rows { session, kind, line, ticket, resetsAt,
//   resetText } for the owner, a number for others; next = { label }). A refused POST throws as deskApi does:
//   Error(out.message) with code and status; the fix text is in message (B4 puts it there).
// LIM-T12 s1 the card: a "Limits" card is appended into the usage slot; the Claude usage card stays there, before it (C9).
// LIM-T12 s2 the chip: "1 stopped" with an icon; "OK" when nothing is stopped.
// LIM-T12 s3 one row per stopped session: session name and "resets hh:mm".
// LIM-T12 s4 the 5-step strip in order, one step marked, and "Next: <label>".
// LIM-T12 s5 #limN: made in the tab right after #sysN; "1 stopped" and shown when n > 0; hidden at 0, also after it was shown.
// LIM-T12 s6 owner controls (slot select, Switch, Resume) absent without canSwitch; the count still shows.
// LIM-T12 s7 no code input anywhere (C1): no INPUT element; limits.js makes none.
// LIM-T12 s8 Switch sends one POST /api/limits/switch { stop, slot } with no code, word or passcode.
// LIM-T12 s9 a refused switch shows its fix line and does not throw.
// LIM-T12 s10 after a switch: "Resume <n>" sends one POST /api/limits/resume with the stop id.
// LIM-T12 s11 values by textContent only; no innerHTML in limits.js.
// LIM-T12 s12 poll: GET /api/limits only while visible(); one timer of 30 s; hide() stops it.
// LIM-T12 s13 limits.css: no hex colour; font sizes 11 to 14 px on --fs-bump (AC ERP 11 badge, 12 meta, 13 body, 14 card head = system.css .syshead), or a token.
// LIM-T12 s15 r4 I3 + C3 + C4: reset passed, switch null, step 5 (number or { step: 5 }): select + Switch AND "Resume 1";
//            Resume POSTs /api/limits/resume { stop }. Mirrors resume() (src/limits.mjs:181): switched or reset passed.
// LIM-T12 s16 r4 F2 + C3: step 2, state saved, switch null, record.resetsAt <= view.now: the same three controls.
// LIM-T12 s17 r4 guard: step 5, switch null, canSwitch false: no Resume, no Switch, no select.
// LIM-T12 s18 r4 guard: reset not passed (step 4), or view.now not a number (C4): select + Switch, no Resume.
// LIM-T12 s19 r4 guard (M8): step 3, state told, switch null, record.resetsAt null: select + Switch, no Resume
//            (null <= now is true in JS; only Number.isFinite(resetsAt) refuses it).
// LIM-T12 s20 r4 guard (M7): state resumed, switch null, reset passed: select + Switch, no Resume
//            (only saved, told, switch_asked resume on a passed reset).
// LIM-T12 s14 wiring: index.html links limits.css and imports limits.js once, mounts after mountSysUsage into
//            sysPage.slots.usage with tab #sysTab, holds no literal #limN (pinned text);
//            server.mjs serves /limits.js and /limits.css (ASSETS list; the public listener serves nothing else).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeDocument } from './fake-dom.mjs';

process.env.TZ = 'UTC'; // reset times are local clock: name the zone so the literals hold anywhere

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let L = null; let loadError = null;
try { L = await import('../public/limits.js'); } catch (e) { loadError = e; }
const { mountSysUsage } = await import('../public/sysusage.js');
const mod = () => { assert.ok(L, `public/limits.js loads (${loadError?.message ?? ''})`); assert.equal(typeof L.mountLimits, 'function', 'limits.js exports mountLimits'); return L; };

const NOW = Date.UTC(2026, 11, 24, 18, 0);
const RESET = Date.UTC(2026, 11, 25, 14, 30);
const LINE = 'You’ve hit your Fable limit · resets Dec 25, 2:30pm (Asia/Kolkata). /model to switch models.';
const STOP_ID = 'LS-20261224-2330-7f3a';
const HIT = (session, extra = {}) => ({ session, pane: '%12', kind: 'usage-limit', strong: true, scope: 'model:Fable', line: LINE,
  resetText: '2:30pm', resetTz: null, resetsAt: RESET, busy: false, stopped: true, ticket: 'T-0241', ...extra });
const RECORD = (sessions, extra = {}) => ({ id: STOP_ID, state: 'saved', kind: 'usage-limit', scope: 'model:Fable', resetsAt: RESET,
  sessions: sessions.map((h) => ({ session: h.session, pane: h.pane, ticket: h.ticket, line: h.line, state: 'stopped' })), switch: null, resume: null, ...extra });
const ANSWER = (hits = [HIT('desk1224')], extra = {}) => ({
  now: NOW, usage: { fiveHourPct: 97, weekPct: 64, fiveHourResetsAt: RESET, weekResetsAt: RESET + 3 * 86400_000, at: NOW, note: null },
  sessions: hits, stopped: hits, record: hits.length ? RECORD(hits) : null,
  step: hits.length ? 3 : 1, next: hits.length ? { step: 4, label: 'Switch' } : { step: 1, label: 'Detect' },
  canSwitch: true, slots: ['slotA', 'slotB'], current: 'slotA', ...extra,
});
const OK = () => ANSWER([]);
const GUEST = () => ({ now: NOW, stopped: 1, step: 3, next: { step: 4, label: 'Switch' }, canSwitch: false });
const SWITCHED = () => ANSWER([HIT('desk1224')], { step: 5, next: { step: 5, label: 'Resume' }, current: 'slotB',
  record: RECORD([HIT('desk1224')], { state: 'switched', switch: { from: 'slotA', to: 'slotB', at: NOW, door: 'desk', verified: true, problem: null } }) });
const FIX = 'Pick another account: slotA is the account in use now.';
const USAGE = { now: NOW, limitPct: 91, accounts: [{ label: 'Desk', machine: 'qserver', fiveHour: { pct: 97, resetsAt: RESET }, week: { pct: 64, resetsAt: RESET }, at: NOW, note: null }], top: null, macShare: null };

const all = (n, pred, out = []) => { if (n && pred(n)) out.push(n); for (const k of n?.kids ?? []) all(k, pred, out); return out; };
const settle = () => new Promise((r) => setTimeout(r, 15));
const txt = (n) => String(n?.textContent ?? '');
const cls = (n) => String(n?.className ?? '');
const tags = (root, tag) => all(root, (n) => n.tagName === tag);
const exact = (root, s) => all(root, (n) => n.tagName !== '#TEXT' && txt(n).trim() === s);
const btn = (root, re) => tags(root, 'BUTTON').filter((b) => re.test(txt(b).trim()));
const hasIcon = (n) => all(n, (x) => /icon/i.test(cls(x)) || x.getAttribute?.('aria-hidden') === 'true' || x.tagName === 'svg').length > 0;
const isHidden = (n) => n.hidden === true || n.hasAttribute?.('hidden');

function mount(answers, { visible = true, post = null } = {}) {
  const document = makeDocument();
  const tab = document.createElement('button'); tab.setAttribute('id', 'sysTab'); tab.append('Machines ');
  const sysN = document.createElement('span'); sysN.setAttribute('id', 'sysN'); sysN.className = 'tabn';
  tab.append(sysN); // index.html has no #limN (SYS-T8 s1, tbr-t2 pin its text): mountLimits({ tab }) makes it after #sysN
  const root = document.createElement('div'); root.className = 'sysslot sysslot-usage';
  document.body.append(tab, root);
  const calls = []; const timers = []; const tickets = []; const state = { visible }; let i = 0;
  const api = async (method, path, body) => {
    calls.push({ method, path, body });
    if (path === '/api/system/usage') return structuredClone(USAGE);
    if (method === 'GET' && path === '/api/limits') { const a = answers[Math.min(i++, answers.length - 1)]; if (a instanceof Error) throw a; return structuredClone(a); }
    if (post) return post(method, path, body);
    return { ok: true };
  };
  const schedule = (fn, ms) => { const t = { fn, ms, live: true }; timers.push(t); return () => { t.live = false; }; };
  mountSysUsage({ document, usageRoot: root, tokensRoot: null, api, visible: () => true, schedule: () => () => {}, win: null });
  const m = mod().mountLimits({ document, root, tab, api, openTicket: (k) => { tickets.push(k); }, visible: () => state.visible, schedule, win: null });
  const live = () => timers.filter((t) => t.live);
  const tick = async () => { for (const t of live()) await t.fn(); await settle(); };
  const card = () => all(root, (n) => n.tagName !== '#TEXT' && n.parentNode === root && exact(n, 'Limits').length > 0)[0] ?? null;
  const count = document.getElementById('limN');
  return { document, root, tab, count, calls, timers, live, tick, tickets, state, m, card, gets: () => calls.filter((c) => c.method === 'GET' && c.path === '/api/limits') };
}
const show = async (p) => { await p.m.show(); await settle(); };

// ---- s1 card ----
test('LIM-T12 s1 a Limits card is appended into the usage slot; the Claude usage card stays, before it', async () => {
  const p = mount([ANSWER()]);
  await show(p);
  const c = p.card();
  assert.ok(c, 'a direct child of the slot holds a "Limits" heading');
  const usage = all(p.root, (n) => n.parentNode === p.root && /\bsysu-usage\b/.test(cls(n)))[0];
  assert.ok(usage, 'the Claude usage card is still in the slot after a Limits draw');
  assert.ok(txt(usage).includes('Claude usage'));
  const kids = [...p.root.children];
  assert.ok(kids.indexOf(usage) < kids.indexOf(c), 'Limits comes after Claude usage (append, never replace)');
});

// ---- s2 chip ----
test('LIM-T12 s2 chip "1 stopped" with an icon; "OK" when nothing is stopped', async () => {
  const p = mount([ANSWER()]);
  await show(p);
  const chip = exact(p.card(), '1 stopped')[0] ?? all(p.card(), (n) => n.tagName !== '#TEXT' && /^\s*1 stopped\s*$/.test(txt(n)))[0];
  assert.ok(chip, `chip text "1 stopped" in: ${txt(p.card())}`);
  const holder = chip.parentNode && txt(chip.parentNode).trim() === '1 stopped' ? chip.parentNode : chip;
  assert.ok(hasIcon(holder), 'status with an icon beside the label, never colour alone');
  const q = mount([OK()]);
  await show(q);
  assert.ok(exact(q.card(), 'OK').length > 0, `chip "OK" in: ${txt(q.card())}`);
  assert.ok(!/stopped/.test(txt(q.card())), 'no "stopped" at 0');
});

// ---- s3 rows ----
test('LIM-T12 s3 one row per stopped session with its name and "resets 14:30"', async () => {
  const p = mount([ANSWER([HIT('desk1224'), HIT('ship1224', { pane: '%14', ticket: 'T-0242' })])]);
  await show(p);
  const t = txt(p.card());
  for (const s of ['desk1224', 'ship1224']) {
    const row = all(p.card(), (n) => n.tagName !== '#TEXT' && txt(n).includes(s) && /resets\s*14:30/.test(txt(n)))
      .sort((a, b) => txt(a).length - txt(b).length)[0];
    assert.ok(row, `a row for ${s} with "resets 14:30" in: ${t}`);
    assert.ok(!txt(row).includes(s === 'desk1224' ? 'ship1224' : 'desk1224'), 'one row per session');
  }
});

// ---- s4 step strip ----
test('LIM-T12 s4 the 5 steps in order, one marked, and "Next: Switch"', async () => {
  const p = mount([ANSWER()]);
  await show(p);
  const t = txt(p.card());
  let at = -1;
  for (const s of ['Detect', 'Tell', 'Save', 'Switch', 'Resume']) { const k = t.indexOf(s, at + 1); assert.ok(k > at, `${s} after the step before it`); at = k; }
  const marked = all(p.card(), (n) => n.getAttribute?.('aria-current') === 'step' || /\b(cur|current|now|on)\b/.test(cls(n)));
  assert.equal(marked.length, 1, 'exactly one step marked as the current one');
  assert.match(t, /Next:\s*Switch/);
});

// ---- s5 tab count ----
test('LIM-T12 s5 #limN reads "1 stopped" and shows; at 0 it hides, also after it was shown', async () => {
  const p = mount([ANSWER(), OK()]);
  assert.ok(p.count, 'span#limN exists after mountLimits');
  const kids = [...p.tab.children];
  assert.equal(kids.indexOf(p.count), kids.indexOf(p.document.getElementById('sysN')) + 1, '#limN right after #sysN, in the tab');
  await show(p);
  assert.match(txt(p.count), /1 stopped/);
  assert.ok(!isHidden(p.count), '#limN shown when n > 0');
  await p.m.refresh(); await settle();
  assert.ok(isHidden(p.count), '#limN hidden at 0');
  const q = mount([OK()]);
  await show(q);
  assert.ok(isHidden(q.count), '#limN hidden at 0 from the first draw');
});

// ---- s6 owner controls ----
test('LIM-T12 s6 without canSwitch: no slot select, no Switch, no Resume; the count still shows', async () => {
  for (const a of [GUEST(), { ...SWITCHED(), canSwitch: false }]) {
    const p = mount([a]);
    await show(p);
    assert.equal(tags(p.card(), 'SELECT').length, 0, 'no slot select');
    assert.equal(btn(p.card(), /^Switch$/).length, 0, 'no Switch button');
    assert.equal(btn(p.card(), /^Resume\b/).length, 0, 'no Resume button');
    assert.match(txt(p.card()), /1 stopped/);
  }
  const o = mount([ANSWER()]);
  await show(o);
  assert.equal(tags(o.card(), 'SELECT').length, 1, 'owner: one slot select');
  assert.equal(btn(o.card(), /^Switch$/).length, 1, 'owner: one Switch button');
});

// ---- s7 no code input ----
test('LIM-T12 s7 no code input anywhere (C1): no INPUT element; limits.js makes none', async () => {
  for (const a of [ANSWER(), SWITCHED()]) {
    const p = mount([a]);
    await show(p);
    assert.equal(tags(p.document.body, 'INPUT').length, 0, 'no input element on the page');
    assert.doesNotMatch(txt(p.card()), /\bcode\b/i, 'no word "code" shown');
  }
  const src = readFileSync(join(ROOT, 'public', 'limits.js'), 'utf8');
  assert.doesNotMatch(src, /createElement\(\s*['"`]input['"`]/i, 'limits.js creates no input');
  assert.doesNotMatch(src, /maxlength/i, 'no 6-character box');
});

// ---- s8 switch ----
test('LIM-T12 s8 Switch sends one POST /api/limits/switch { stop, slot } and nothing secret', async () => {
  const p = mount([ANSWER(), SWITCHED()]);
  await show(p);
  const sel = tags(p.card(), 'SELECT')[0];
  assert.ok(sel, 'slot select');
  const names = tags(sel, 'OPTION').map((o) => (o.value ?? o.getAttribute('value') ?? txt(o)).trim());
  assert.ok(names.includes('slotB'), `slotB offered: ${names}`);
  sel.value = 'slotB'; await p.document.fire(sel, 'change'); await p.document.fire(sel, 'input');
  await p.document.fire(btn(p.card(), /^Switch$/)[0], 'click'); await settle();
  const posts = p.calls.filter((c) => c.method === 'POST');
  assert.equal(posts.length, 1, 'one POST');
  assert.equal(posts[0].path, '/api/limits/switch');
  assert.equal(posts[0].body?.slot, 'slotB');
  assert.equal(posts[0].body?.stop, STOP_ID);
  for (const k of ['code', 'word', 'passcode']) assert.ok(!(k in (posts[0].body ?? {})), `no ${k} in the body`);
});

// ---- s9 refusal ----
test('LIM-T12 s9 a refused switch shows its fix line and does not throw', async () => {
  const refuse = () => { const e = new Error(FIX); Object.assign(e, { code: 'same_slot', status: 403 }); throw e; }; // the deskApi shape
  const p = mount([ANSWER()], { post: refuse });
  await show(p);
  const sel = tags(p.card(), 'SELECT')[0]; sel.value = 'slotA'; await p.document.fire(sel, 'change');
  await assert.doesNotReject(async () => { await p.document.fire(btn(p.card(), /^Switch$/)[0], 'click'); await settle(); });
  assert.ok(txt(p.card()).includes(FIX), `fix line shown in: ${txt(p.card())}`);
});

// ---- s10 resume ----
test('LIM-T12 s10 after a switch "Resume 1" sends one POST /api/limits/resume with the stop id', async () => {
  const p = mount([SWITCHED()]);
  await show(p);
  const b = btn(p.card(), /^Resume 1$/);
  assert.equal(b.length, 1, `one "Resume 1" button in: ${txt(p.card())}`);
  await p.document.fire(b[0], 'click'); await settle();
  const posts = p.calls.filter((c) => c.method === 'POST');
  assert.equal(posts.length, 1);
  assert.equal(posts[0].path, '/api/limits/resume');
  assert.equal(posts[0].body?.stop, STOP_ID);
});

// ---- s11 text only ----
test('LIM-T12 s11 a planted <b> stays text; no innerHTML set; none in limits.js', async () => {
  const p = mount([ANSWER([HIT('<b>x</b>', { line: '<i>y</i>' })])]);
  await show(p);
  assert.ok(txt(p.card()).includes('<b>x</b>'), 'session name kept as text');
  const html = all(p.document.body, (n) => Object.prototype.hasOwnProperty.call(n, 'innerHTML') || Object.prototype.hasOwnProperty.call(n, 'outerHTML'));
  assert.equal(html.length, 0, 'no innerHTML or outerHTML set on any node');
  assert.doesNotMatch(readFileSync(join(ROOT, 'public', 'limits.js'), 'utf8'), /innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
});

// ---- s12 poll ----
test('LIM-T12 s12 GET /api/limits only while visible(); one 30 s timer; hide() stops it', async () => {
  const p = mount([ANSWER()], { visible: false });
  await show(p);
  assert.equal(p.gets().length, 0, 'not watched = no call');
  await p.tick();
  assert.equal(p.gets().length, 0, 'a tick while not watched = no call');
  p.state.visible = true;
  await p.tick();
  assert.equal(p.gets().length, 1, 'watched tick = one call');
  assert.equal(p.live().length, 1, 'one live timer');
  assert.equal(p.live()[0].ms, 30000, 'every 30 s');
  p.m.hide();
  await p.tick();
  assert.equal(p.gets().length, 1, 'no call after hide');
});

// ---- s13 css ----
test('LIM-T12 s13 limits.css: no hex colour; font sizes 11 to 14 px on --fs-bump (AC ERP 11 badge, 12 meta, 13 body, 14 card head = system.css .syshead), or a token', () => {
  const f = join(ROOT, 'public', 'limits.css');
  assert.ok(existsSync(f), 'public/limits.css exists');
  const css = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(/\{[^}]*:/.test(css), 'has rules');
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b(?![\w-]*\s*\{)/i, 'no hex colour: AC ERP tokens only');
  for (const m of css.matchAll(/font-size\s*:\s*([^;}]+)/g)) {
    assert.match(m[1].trim(), /^(calc\(\s*1[1-4]px\s*\+\s*var\(--fs-bump\)\s*\)|var\(--[\w-]+\))$/, `font-size ${m[1]}`);
  }
});

// ---- s14 wiring ----
test('LIM-T12 s14 index.html links and mounts the card once, after mountSysUsage, into the usage slot with the Machines tab', () => {
  const html = readFileSync(join(ROOT, 'public', 'index.html'), 'utf8');
  assert.equal((html.match(/<link rel="stylesheet" href="\/limits\.css">/g) ?? []).length, 1, 'one css link');
  assert.equal((html.match(/import\s*\{[^}]*\bmountLimits\b[^}]*\}\s*from\s*'\/limits\.js'/g) ?? []).length, 1, 'one import');
  const su = html.indexOf('mountSysUsage({'); const ml = html.indexOf('mountLimits(');
  assert.ok(su > 0 && ml > su, 'mountLimits is called after mountSysUsage');
  assert.equal((html.match(/\bmountLimits\(/g) ?? []).length, 1, 'mounted once');
  const call = html.slice(ml, html.indexOf(');', ml));
  assert.match(call, /root:\s*sysPage\.slots\.usage\b/, 'root = the usage slot (C9)');
  assert.match(call, /tab:\s*document\.getElementById\('sysTab'\)/, 'tab = the Machines tab button');
  assert.doesNotMatch(html, /id="limN"/, 'no literal #limN in index.html (SYS-T8 s1, tbr-t2)');
});
test('LIM-T12 s14 server.mjs serves /limits.js and /limits.css', () => {
  const src = readFileSync(join(ROOT, 'src', 'server.mjs'), 'utf8');
  assert.match(src, /'\/limits\.js'\s*:\s*'text\/javascript'/);
  assert.match(src, /'\/limits\.css'\s*:\s*'text\/css'/);
});

// ---- s15-s18 Resume on the default path (r4 I3, C3, C4) ----
const PAST = NOW - 3600_000; // the reset time is 1 h before view.now
const DUE = (rec, extra = {}) => ANSWER([HIT('desk1224', { resetsAt: PAST })], { record: RECORD([HIT('desk1224')], rec), ...extra });
const threeControls = (p, why) => {
  assert.equal(tags(p.card(), 'SELECT').length, 1, `${why}: one slot select in: ${txt(p.card())}`);
  assert.equal(btn(p.card(), /^Switch$/).length, 1, `${why}: one Switch button (C3: Switch stays while switch is null)`);
  assert.equal(btn(p.card(), /^Resume 1$/).length, 1, `${why}: one "Resume 1" button in: ${txt(p.card())}`);
};
const resumePost = async (p, why) => {
  await p.document.fire(btn(p.card(), /^Resume 1$/)[0], 'click'); await settle();
  const posts = p.calls.filter((c) => c.method === 'POST');
  assert.equal(posts.length, 1, `${why}: one POST`);
  assert.equal(posts[0].path, '/api/limits/resume', `${why}: the POST goes to resume`);
  assert.equal(posts[0].body?.stop, STOP_ID, `${why}: the POST names the stop record`);
};

test('LIM-T12 s15 step 5, state told, switch null, reset passed: select + Switch + "Resume 1"; Resume POSTs the stop id', async () => {
  const a = DUE({ state: 'told', resetsAt: PAST }, { step: 5, next: { step: 5, label: 'Resume' } });
  const p = mount([a]);
  await show(p);
  threeControls(p, 's15a');
  await resumePost(p, 's15a');
  // C4: the page reads the step through stepNo (limits.js:25), so { step: 5 } counts as step 5 too.
  const b = ANSWER([HIT('desk1224', { resetsAt: null })], { step: { step: 5 }, next: { step: 5, label: 'Resume' },
    record: RECORD([HIT('desk1224')], { state: 'told', resetsAt: null }) });
  const q = mount([b]);
  await show(q);
  threeControls(q, 's15b step { step: 5 }');
  await resumePost(q, 's15b');
});

test('LIM-T12 s16 step 2, state saved, switch null, record.resetsAt <= view.now: select + Switch + "Resume 1"', async () => {
  for (const at of [PAST, NOW]) {
    const p = mount([DUE({ state: 'saved', resetsAt: at }, { step: 2, next: { step: 3, label: 'Save' } })]);
    await show(p);
    threeControls(p, `s16 resetsAt ${at === NOW ? '= now' : '< now'}`);
    await resumePost(p, 's16');
  }
});

test('LIM-T12 s17 step 5, switch null, canSwitch false: no Resume, no Switch, no select', async () => {
  const p = mount([DUE({ state: 'told', resetsAt: PAST }, { step: 5, next: { step: 5, label: 'Resume' }, canSwitch: false })]);
  await show(p);
  assert.equal(btn(p.card(), /^Resume\b/).length, 0, 'no Resume button');
  assert.equal(btn(p.card(), /^Switch$/).length, 0, 'no Switch button');
  assert.equal(tags(p.card(), 'SELECT').length, 0, 'no slot select');
});

test('LIM-T12 s18 reset not passed, or view.now not a number (C4): select + Switch, no Resume', async () => {
  const future = ANSWER([HIT('desk1224')], { step: 4, next: { step: 4, label: 'Switch' }, record: RECORD([HIT('desk1224')], { state: 'told' }) });
  const noNow = { ...DUE({ state: 'saved', resetsAt: PAST }, { step: 2, next: { step: 3, label: 'Save' } }) }; delete noNow.now;
  for (const [why, a] of [['step 4, resetsAt above now', future], ['view.now missing', noNow], ['view.now text', { ...noNow, now: 'soon' }],
    ['view.now a number in a string (only Number.isFinite refuses it)', { ...noNow, now: String(NOW) }]]) {
    const p = mount([a]);
    await show(p);
    assert.equal(tags(p.card(), 'SELECT').length, 1, `${why}: one slot select`);
    assert.equal(btn(p.card(), /^Switch$/).length, 1, `${why}: one Switch button`);
    assert.equal(btn(p.card(), /^Resume\b/).length, 0, `${why}: no Resume button in: ${txt(p.card())}`);
  }
});

const noResume = async (a, why) => {
  const p = mount([a]);
  await show(p);
  assert.equal(tags(p.card(), 'SELECT').length, 1, `${why}: one slot select`);
  assert.equal(btn(p.card(), /^Switch$/).length, 1, `${why}: one Switch button`);
  assert.equal(btn(p.card(), /^Resume\b/).length, 0, `${why}: no Resume button in: ${txt(p.card())}`);
};

test('LIM-T12 s19 step 3, state told, switch null, record.resetsAt null: select + Switch, no Resume', async () => {
  const a = ANSWER([HIT('desk1224', { resetsAt: null })], { step: 3, next: { step: 4, label: 'Switch' },
    record: RECORD([HIT('desk1224')], { state: 'told', resetsAt: null }) });
  assert.equal(a.record.resetsAt, null, 'the record has no reset time');
  await noResume(a, 's19');
});

test('LIM-T12 s20 state resumed, switch null, reset passed: select + Switch, no Resume', async () => {
  const a = DUE({ state: 'resumed', resetsAt: PAST }, { step: 2, next: { step: 1, label: 'Detect' } });
  assert.ok(a.record.resetsAt <= a.now && a.record.switch === null, 'reset passed, no switch');
  await noResume(a, 's20');
});

test('LIM-T12 s21 F3 a refusal that carries a reason: the card shows the reason', async () => {
  const REASON = 'Finish or stop that run first.';
  const refuse = () => { const e = new Error('an account handover is open'); Object.assign(e, { code: 'handover_open', status: 409, reason: REASON }); throw e; }; // the deskApi shape
  const p = mount([ANSWER()], { post: refuse });
  await show(p);
  const sel = tags(p.card(), 'SELECT')[0]; sel.value = 'slotB'; await p.document.fire(sel, 'change');
  await p.document.fire(btn(p.card(), /^Switch$/)[0], 'click'); await settle();
  assert.ok(txt(p.card()).includes(REASON), `reason shown in: ${txt(p.card())}`);
});

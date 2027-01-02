// FLW-T16 FLW-T17 FLW-T18 FLW-T19 FLW-T20 FLW-T21 [sev:high] Dev Desk T-0119: the chain flow switch (API, header control, Mac sync).
// Owner words (2026-12-12, verbatim): "two versions, the existing version, new version ... the advanced and medium flow graph. And we'll follow the medium right now. If required, we'll switch back to advanced."
// FLW-T16 GET /api/chainflow: shape, who can switch, unknown user, no chain-flow object.
// FLW-T17 POST /api/chainflow: owner only, both files written, log line, bad words, pinned.
// FLW-T18 public listener: signed in only.
// FLW-T19 Mac reporter: applyFlow, pushCommand, snapshot chainFlow, round trip through mac.json.
// FLW-T20 mountFlowSwitch with the fake DOM. Δ 2026-12-22 (T-0206): four buttons, no timer. Owner: "Fable-only with timer : not needed , insted lets ahev 3 level in advance from current advance to 3rd level with fable only".
// FLW-T21 static assets, index.html wiring, graph ticket flow hook.
// Δ 2027-01-02 (T-0449, C5 and C1): the level buttons are rows of one drop-down (button[data-flow] role menuitemradio, aria-checked); the chip is one button with .fl and .fs; canSwitch false = a span, no button, no menu;
//   the switch stands in .hright before Accounts ("#count, #upd, #flowSw, label I am + #me, #mtTab, #setBtn, #accBtn, ... #newBtn"). Full cases of the menu: TOP-T6, TOP-T7.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PINNED_SITE } from './fixtures/pins.mjs'; // T-0425: this test holds what OUR desk shows
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, statSync, utimesSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';
import { openPasscodes } from '../src/auth.mjs';
import { listAgents } from '../src/collector.mjs';
import { openChainFlow } from '../src/chain-flow.mjs';
import { chainFlowRoute } from '../src/chainflow-api.mjs';
import { applyFlow, pushCommand, snapshot } from '../src/mac-reporter.mjs';
import { mountFlowSwitch } from '../public/flowswitch.js';
import { makeDocument } from './fake-dom.mjs';
globalThis.DeskSite = PINNED_SITE; // as index.html does with the board answer of our desk

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG = { users: ['owner', 'manager'], owners: ['owner'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {} };
const read = (f) => readFileSync(f, 'utf8');

const REAL_WORD = join(userInfo().homedir, '.claude', 'hooks', 'chain-flow');
const realState = () => ({ word: existsSync(REAL_WORD) ? readFileSync(REAL_WORD, 'utf8') : null, mtime: existsSync(REAL_WORD) ? statSync(REAL_WORD).mtimeMs : null, until: existsSync(REAL_WORD + '-until') });
const REAL_BEFORE = realState();

// ---- a desk with a real chain-flow object on temp paths (never the real hooks folder) ----
function rig(t, { word = 'medium', pinned = null, flowOpts = {}, store = openStore(':memory:', CONFIG) } = {}) {
  const tmp = mkdtempSync(join(tmpdir(), 'flw-'));
  const qsFile = join(tmp, 'qs', '.claude', 'hooks', 'chain-flow');
  const inbox = join(tmp, 'inbox'); mkdirSync(inbox, { recursive: true });
  mkdirSync(dirname(qsFile), { recursive: true });
  if (word) writeFileSync(qsFile, word + '\n');
  const chainFlow = openChainFlow({ file: qsFile, logFile: join(tmp, 'log.jsonl'), outboxFile: join(inbox, 'chain-flow'), inboxDir: inbox, other: 'mac' /* T-0425: the machine of flow.machines */, ...(pinned ? { pinned } : {}) });
  const db = new DatabaseSync(':memory:'); listAgents(db);
  return { tmp, qsFile, inbox, outbox: join(inbox, 'chain-flow'), chainFlow, db, store, flow: { db, config: {}, chainFlow, ...flowOpts } };
}
async function listen(t, server) {
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  return `http://127.0.0.1:${server.address().port}`;
}
async function local(t, opts = {}, serverOpts = {}) {
  const r = rig(t, opts);
  const base = await listen(t, createDeskServer(r.store, { flow: serverOpts.flow === undefined ? r.flow : serverOpts.flow }));
  const call = async (method, path, user = 'owner', body) => {
    const res = await fetch(base + path, { method, headers: { 'x-desk-user': user, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch { /* not json */ }
    return { status: res.status, json, text, headers: res.headers };
  };
  return { ...r, base, call };
}

// ---- FLW-T16 ----
test('FLW-T16 GET /api/chainflow: file medium gives flow, source, canSwitch by person; stranger refused; no chain-flow object is 404; PUT is 404', async (t) => {
  const d = await local(t);
  const m = await d.call('GET', '/api/chainflow', 'manager');
  assert.equal(m.status, 200);
  assert.equal(m.json.flow, 'medium'); assert.equal(m.json.source, 'file'); assert.equal(m.json.pinned, false); assert.equal(m.json.canSwitch, false);
  assert.deepEqual(m.json.mac, { flow: null, at: null, synced: false });
  assert.equal((await d.call('GET', '/api/chainflow', 'owner')).json.canSwitch, true);
  const s = await d.call('GET', '/api/chainflow', 'stranger');
  assert.equal(s.status, 403); assert.equal(s.json.error, 'unknown_user');
  assert.equal((await d.call('PUT', '/api/chainflow', 'owner', { flow: 'advanced' })).status, 404);

  const noObj = await local(t, {}, { flow: { db: new DatabaseSync(':memory:'), config: {} } });
  const n = await noObj.call('GET', '/api/chainflow', 'owner');
  assert.equal(n.status, 404); assert.equal(n.json.error, 'not_found');
  const noFlow = await local(t, {}, { flow: null });
  assert.equal((await noFlow.call('GET', '/api/chainflow', 'owner')).status, 404);
});

// ---- FLW-T17 ----
test('FLW-T17 POST /api/chainflow: an owner switches, both files and the log follow; others and bad words change nothing; pinned is 409', async (t) => {
  const d = await local(t);
  const p = await d.call('POST', '/api/chainflow', 'owner', { flow: 'advanced' });
  assert.equal(p.status, 200); assert.equal(p.json.flow, 'advanced');
  assert.equal(read(d.qsFile), 'advanced\n');
  assert.equal(read(d.outbox), 'advanced\n');
  assert.equal(d.chainFlow.log().at(-1).by, 'owner');
  assert.equal((await d.call('GET', '/api/chainflow', 'manager')).json.flow, 'advanced');

  const denied = await d.call('POST', '/api/chainflow', 'manager', { flow: 'medium' });
  assert.equal(denied.status, 403); assert.equal(denied.json.error, 'owner_only');
  assert.equal(read(d.qsFile), 'advanced\n'); assert.equal(read(d.outbox), 'advanced\n');
  for (const body of [{ flow: 'fast' }, undefined]) {
    const bad = await d.call('POST', '/api/chainflow', 'owner', body);
    assert.equal(bad.status, 400); assert.equal(bad.json.error, 'bad_query');
  }
  assert.equal(read(d.qsFile), 'advanced\n'); assert.equal(read(d.outbox), 'advanced\n');

  const pin = await local(t, { pinned: 'medium' });
  const pp = await pin.call('POST', '/api/chainflow', 'owner', { flow: 'advanced' });
  assert.equal(pp.status, 409); assert.equal(pp.json.error, 'flow_pinned');
  assert.equal(read(pin.qsFile), 'medium\n');
  const g = (await pin.call('GET', '/api/chainflow', 'owner')).json;
  assert.equal(g.pinned, true); assert.equal(g.canSwitch, false); assert.equal(g.source, 'config');
});

// ---- FLW-T18 ----
test('FLW-T18 public listener: not signed in is 401 (the header alone is not enough); signed in as an owner switches', async (t) => {
  const r = rig(t);
  const passcodes = openPasscodes(join(r.tmp, 'passcodes.json')); passcodes.set('owner', 'correct horse battery');
  const base = await listen(t, createDeskServer(r.store, { publicMode: true, passcodes, flow: r.flow }));
  const go = (path, opts = {}) => fetch(base + path, { redirect: 'manual', ...opts, headers: { 'content-type': 'application/json', ...(opts.headers || {}) } });
  const post = (headers = {}) => go('/api/chainflow', { method: 'POST', headers, body: JSON.stringify({ flow: 'advanced' }) });
  for (const res of [await go('/api/chainflow'), await post()]) { assert.equal(res.status, 401); assert.equal((await res.json()).error, 'not_signed_in'); }
  assert.equal((await go('/api/chainflow', { headers: { 'x-desk-user': 'owner' } })).status, 401);
  assert.equal((await post({ 'x-desk-user': 'owner' })).status, 401);
  assert.equal(read(r.qsFile), 'medium\n');
  const ok = await go('/login', { method: 'POST', body: JSON.stringify({ user: 'owner', passcode: 'correct horse battery' }) });
  const cookie = ok.headers.get('set-cookie').split(';')[0];
  const done = await post({ cookie });
  assert.equal(done.status, 200); assert.equal((await done.json()).flow, 'advanced');
  assert.equal(read(r.qsFile), 'advanced\n');
});

// ---- FLW-T19 ----
test('FLW-T19 Mac side: applyFlow writes only the two words, once; pushCommand reads the desk word back; snapshot carries chainFlow', async (t) => {
  const mac = join(mkdtempSync(join(tmpdir(), 'flw-')), 'mac', '.claude', 'hooks', 'chain-flow');
  assert.equal(applyFlow('advanced', mac), 'written'); assert.equal(read(mac), 'advanced\n');
  const old = new Date(Date.now() - 3_600_000); utimesSync(mac, old, old);
  const before = statSync(mac).mtimeMs;
  assert.equal(applyFlow('advanced', mac), 'same'); assert.equal(statSync(mac).mtimeMs, before);
  for (const w of ['fast', '', 'advanced; rm -rf x', null]) { assert.equal(applyFlow(w, mac), 'ignored'); assert.equal(read(mac), 'advanced\n'); }
  assert.equal(applyFlow(' medium\n', mac), 'written'); assert.equal(read(mac), 'medium\n');

  const cmd = pushCommand('in/box', 'mac');
  for (const piece of ['mkdir -p in/box', 'cat > in/box/mac.json.part', 'mv in/box/mac.json.part in/box/mac.json', 'cat in/box/chain-flow 2>/dev/null']) assert.ok(cmd.includes(piece), piece);
  assert.ok(cmd.endsWith('exit $rc'));

  const empty = mkdtempSync(join(tmpdir(), 'flw-'));
  const flowFile = join(empty, 'cf'); writeFileSync(flowFile, 'advanced\n');
  const s = await snapshot(empty, { flowFile });
  assert.equal(s.chainFlow, 'advanced'); assert.ok(Array.isArray(s.agents));
  assert.equal((await snapshot(empty, { flowFile: join(empty, 'missing') })).chainFlow, null);
  assert.equal((await snapshot(empty)).chainFlow, null);
  const text = JSON.stringify(s);
  assert.ok(!text.includes('/home/') && !/"prompt"/.test(text) && !/token/i.test(text));
});

test('FLW-T19 round trip: the Mac word in mac.json shows as synced only while it matches the desk word and is fresh', async (t) => {
  const d = await local(t, { word: 'advanced' });
  const macFile = join(d.inbox, 'mac.json');
  writeFileSync(macFile, JSON.stringify({ machine: 'mac', at: 1, agents: [], chainFlow: 'advanced' }));
  const a = (await d.call('GET', '/api/chainflow')).json;
  assert.equal(a.mac.flow, 'advanced'); assert.equal(a.mac.synced, true);
  const m = (await d.call('POST', '/api/chainflow', 'owner', { flow: 'medium' })).json;
  assert.equal(m.mac.synced, false);
  const back = (await d.call('POST', '/api/chainflow', 'owner', { flow: 'advanced' })).json;
  assert.equal(back.mac.synced, true);
  const stale = new Date(Date.now() - 4 * 60_000); utimesSync(macFile, stale, stale);
  assert.equal((await d.call('GET', '/api/chainflow')).json.mac.synced, false);
});

// ---- FLW-T20 ----
const settle = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); };
function mount(first, { postError = null } = {}) {
  const document = makeDocument(); const el = document.createElement('span'); document.body.append(el);
  const calls = []; const state = { get: first, postError };
  const call = async (method, path, body) => {
    calls.push([method, path, body]);
    if (method === 'GET') { if (state.get instanceof Error) throw state.get; return state.get; }
    if (state.postError) throw new Error(state.postError);
    state.get = { ...state.get, flow: body.flow }; return state.get;
  };
  const stops = []; const scheduled = [];
  const schedule = (fn, ms) => { scheduled.push({ fn, ms }); const stop = () => stops.push(1); return stop; };
  const sw = mountFlowSwitch({ document, el, call, schedule, overlay: { open() {}, forget() {} } });
  const chip = () => el.querySelector('[data-flow-chip]'); const menu = () => document.getElementById('flowMenu');
  const open = async () => { if (!menu() && chip()?.tagName.toUpperCase() === 'BUTTON') { await chip().click(); await settle(); } };
  const btn = (f) => menu()?.querySelector(`[data-flow="${f}"]`);
  const status = () => menu()?.querySelector('[data-flow-mac]') ?? el.querySelector('[data-flow-mac]') ?? el.querySelector('[role="status"]'); // fake DOM matches data-* via dataset only
  return { document, el, calls, state, stops, scheduled, sw, btn, status, open, menu, chip };
}
const ANSWER = { flow: 'medium', canSwitch: true, pinned: false, mac: { flow: null } };

test('FLW-T20 mountFlowSwitch draws Flow, four rows with the flow in force checked, and the Mac word', async () => {
  const m = mount(ANSWER); await settle(); await m.open();
  assert.ok(m.el.textContent.includes('Flow'));
  assert.equal(m.menu().querySelectorAll('[data-flow]').length, 4); // Δ 2026-12-22 (T-0206): Medium, L1, L2, L3 (FLW-T83)
  assert.equal(m.btn('medium').getAttribute('aria-checked'), 'true'); assert.equal(m.btn('advanced').getAttribute('aria-checked'), 'false');
  assert.equal(m.status().textContent, 'Mac not reporting');
  assert.equal(m.el.hidden, false);
  assert.equal(m.scheduled.length, 1);
});

test('FLW-T20 a click on the other button posts once and redraws; the pressed button sends nothing', async () => {
  const m = mount(ANSWER); await settle(); await m.open();
  await m.btn('advanced').click(); await settle();
  const posts = m.calls.filter((c) => c[0] === 'POST');
  assert.deepEqual(posts, [['POST', '/api/chainflow', { flow: 'advanced' }]]);
  await m.open(); assert.equal(m.btn('advanced').getAttribute('aria-checked'), 'true');
  await m.btn('advanced').click(); await settle();
  assert.equal(m.calls.filter((c) => c[0] === 'POST').length, 1);
});

test('FLW-T20 a refused switch shows the message and keeps the buttons usable; canSwitch false disables all; pinned titles the box', async () => {
  const m = mount(ANSWER, { postError: 'only an owner switches the chain flow' }); await settle();
  await m.open(); await m.btn('advanced').click(); await settle();
  assert.equal(m.status().textContent, 'only an owner switches the chain flow');
  assert.ok(!m.btn('medium').disabled && !m.btn('advanced').disabled);
  const ro = mount({ ...ANSWER, canSwitch: false }); await settle();
  assert.equal(ro.el.querySelectorAll('button').length, 0, 'no button for a person who cannot switch'); assert.equal(ro.menu(), null);
  assert.equal(ro.chip().dataset.flowNow, 'medium');
  const pin = mount({ ...ANSWER, pinned: true, canSwitch: false }); await settle();
  assert.equal(pin.el.title, 'Set in config');
});

test('FLW-T20 Mac words: synced, waiting; a failing GET hides the switch without throwing; destroy stops the timer', async () => {
  const s = mount({ ...ANSWER, mac: { flow: 'medium', synced: true } }); await settle(); await s.open(); // C5: the Mac word is the status row of the menu
  assert.equal(s.status().textContent, 'Mac synced');
  const w = mount({ ...ANSWER, flow: 'advanced', mac: { flow: 'medium', synced: false } }); await settle(); await w.open();
  assert.equal(w.status().textContent, 'Mac waiting');
  const bad = mount(new Error('not found')); await settle();
  assert.equal(bad.el.hidden, true);
  w.sw.destroy(); assert.equal(w.stops.length, 1);
});

test('FLW-T20 flowswitch.css sets font sizes only through calc(... var(--fs-bump))', () => {
  const css = read(join(ROOT, 'public', 'flowswitch.css'));
  const sizes = css.match(/font-size\s*:[^;}]+/g) ?? [];
  assert.ok(sizes.length > 0);
  for (const s of sizes) assert.match(s, /calc\([^)]*var\(--fs-bump\)\)/, s);
});

// ---- FLW-T21 ----
test('FLW-T21 the server serves the four assets, and index.html wires the switch beside Accounts', async (t) => {
  const d = await local(t);
  for (const [p, type] of [['/chainflow.js', 'text/javascript'], ['/flowswitch.js', 'text/javascript'], ['/chainflow.css', 'text/css'], ['/flowswitch.css', 'text/css']]) {
    const r = await d.call('GET', p); assert.equal(r.status, 200, p); assert.ok(r.headers.get('content-type').startsWith(type), p);
  }
  const html = read(join(ROOT, 'public', 'index.html'));
  assert.ok(html.includes('<link rel="stylesheet" href="/chainflow.css">'));
  assert.ok(html.includes('<link rel="stylesheet" href="/flowswitch.css">'));
  const acc = html.indexOf('id="accBtn"'), sw = html.indexOf('<span id="flowSw"'), nw = html.indexOf('id="newBtn"');
  assert.ok(acc >= 0 && sw >= 0 && nw > acc && sw < acc, 'flowSw sits before accBtn, and newBtn after it (T-0449 C1: .hright order)');
  assert.ok(html.includes('DeskBoard.call = api'));
  assert.ok(html.includes("import { mountFlowSwitch } from '/flowswitch.js'"));
});

test('FLW-T21 a ticket flagged advanced draws as advanced in /api/flow while the file says medium (the flowTicket hook)', async (t) => {
  const store = openStore(':memory:', CONFIG);
  const T = store.createTicket({ ownerWords: 'chain flow check', repo: 'dev-desk' }, 'owner');
  store.update(T.key, { fields: { chainFlow: 'advanced' } }, 'owner');
  const d = await local(t, { store });
  const start = Date.now() - 5 * 60_000;
  const ins = d.db.prepare(`INSERT INTO flow_agent (id, session, parent, kind, name, description, ticket, model, state, prompt, files, tokens, by_model, context, started, last, seen_at, machine)
    VALUES (?,?,?,?,?,?,?,?,?,?,'[]','{}','{}',0,?,?,?,?)`);
  const name = `plan ${T.key} r1: x`;
  ins.run('a1', 'S0', 'S0', 'helper', name, name, T.key, 'claude-fable-5-2', 'ended', null, start, start + 60_000, Date.now(), null);
  const f = (await d.call('GET', '/api/flow')).json;
  const node = f.nodes.find((n) => n.id === `ticket:${T.key}`);
  assert.ok(node, 'ticket node present');
  assert.equal(node.flow, 'advanced');
  assert.equal(f.chainFlow.flow, 'medium');
});

test('FLW-T16 route unit: chainFlowRoute refuses a missing chain-flow object', () => {
  assert.throws(() => chainFlowRoute({ method: 'GET', path: '/api/chainflow', who: 'owner', owners: ['owner'], chainFlow: null }), { code: 'not_found' });
});

// ---- FLW-T23 ----
test('FLW-T23 public listener: a signed-in non-owner POST is 403 owner_only and writes nothing', async (t) => {
  // the manager is an agent and cannot sign in on the public listener, so the non-owner is a second person
  const r = rig(t, { store: openStore(':memory:', { ...CONFIG, users: ['owner', 'manager', 'asha'] }) });
  const passcodes = openPasscodes(join(r.tmp, 'passcodes.json')); passcodes.set('asha', 'another long passcode');
  const base = await listen(t, createDeskServer(r.store, { publicMode: true, passcodes, flow: r.flow }));
  const go = (path, opts = {}) => fetch(base + path, { redirect: 'manual', ...opts, headers: { 'content-type': 'application/json', ...(opts.headers || {}) } });
  const ok = await go('/login', { method: 'POST', body: JSON.stringify({ user: 'asha', passcode: 'another long passcode' }) });
  assert.equal(ok.status, 200);
  const cookie = ok.headers.get('set-cookie').split(';')[0];
  const res = await go('/api/chainflow', { method: 'POST', headers: { cookie }, body: JSON.stringify({ flow: 'advanced' }) });
  assert.equal(res.status, 403); assert.equal((await res.json()).error, 'owner_only');
  assert.equal(read(r.qsFile), 'medium\n'); assert.ok(!existsSync(r.outbox) || read(r.outbox) === 'medium\n');
  assert.equal(r.chainFlow.log().some((e) => e.by === 'asha'), false);
});

// Δ 2026-12-22 (T-0206): the tests above write only temp files; the real word file must not move (userInfo ignores HOME)
test('FLW-T20 last: the real ~/.claude/hooks/chain-flow is untouched and no chain-flow-until appeared', () => { assert.deepEqual(realState(), REAL_BEFORE); });

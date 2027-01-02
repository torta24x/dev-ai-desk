// PRM-T9 [sev:high] Dev Desk T-0128: the Prompts tab: public/prompt.js, the tab in index.html and the wiring in public/tabs.js.
// Owner words (2026-12-13, verbatim): "deploy dev dash onto public URL ... We should be able to give prompt for this particular window from there."
// §1 the tab stays hidden when GET /api/prompts is refused or says off; it shows with the waiting count when on.
// §2 Send posts { target, text }; the thread renders roles, states and chips; New starts a fresh composer.
// §3 polling: every pollMs while shown, stops on hide.
// §4 every text is a text node (an <img onerror> reply is no element); prompt.js has no innerHTML.
// §5 the counter and Send: over maxChars disables Send and shows "8001 / 8000"; mod+Enter sends.
// §6 errors in #promptErr by code; the ticket key is a link that calls openTicket.
// §7 index.html has #promptTab (hidden) after #depTab and #promptMain (g-page); the server serves prompt.js; tabs.js (add) shows and hides the prompt view and works without it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeDocument } from './fake-dom.mjs';
import { promptDesk } from './fixtures/prompt-desk.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = join(ROOT, 'public');
let P = null; try { P = await import('../public/prompt.js'); } catch { /* red until W2 */ }
let T = null; try { T = await import('../public/tabs.js'); } catch { /* red until W2 */ }
const page = () => { assert.ok(P, 'public/prompt.js exists'); assert.equal(typeof P.mountPrompt, 'function', 'mountPrompt exported'); return P; };
const settle = () => new Promise((r) => setTimeout(r, 20));
const all = (n, pred, out = []) => { if (pred(n)) out.push(n); for (const k of n.kids ?? []) all(k, pred, out); return out; };
const isDisabled = (el) => el.disabled === true || el.hasAttribute('disabled');
const err = (code, status) => Object.assign(new Error(code), { code, status });

const THREAD = { id: 'P-0001', target: 'manager', ticket: 'T-0007', title: 'Add dark mode' };
const LIST = (over = {}) => ({ on: true, targets: ['manager', 'helper'], limits: { maxChars: 8000, perMinute: 6 }, pollMs: 10000, threads: [], ...over });
const msg = (n, role, state, text, who = role === 'agent' ? 'manager' : 'owner') => ({ n, at: `2026-12-13T09:0${n}:00.000Z`, who, role, text, state });

// answers: { list, thread, post, postFollow, fail: { 'POST /api/prompts': Error } }
function mount(answers = {}) {
  const document = makeDocument(); const root = document.createElement('main'); document.body.append(root);
  const tab = document.createElement('button'); tab.hidden = answers.tabHidden ?? true; document.body.append(tab);
  const count = document.createElement('span'); document.body.append(count);
  const calls = []; const timers = []; const opened = [];
  const state = { list: answers.list ?? LIST(), thread: answers.thread ?? { ...THREAD, messages: [msg(1, 'owner', 'queued', 'hello there')] }, post: answers.post ?? { ...THREAD, lastAt: 'x', count: 1, waiting: true }, fail: answers.fail ?? {} };
  const api = async (method, path, body) => {
    calls.push([method, path, body]);
    const f = state.fail[`${method} ${path}`] ?? state.fail[method]; if (f) throw f;
    if (method === 'GET' && path === '/api/prompts') { if (state.list instanceof Error) throw state.list; return state.list; }
    if (method === 'GET' && /^\/api\/prompts\/P-\d+$/.test(path)) return state.thread;
    if (method === 'POST' && path === '/api/prompts') return state.post;
    if (method === 'POST' && /\/messages$/.test(path)) return { thread: 'P-0001', ...msg(2, 'owner', 'queued', body.text) };
    throw new Error(`unexpected ${method} ${path}`);
  };
  const schedule = (fn, ms) => { const t = { fn, ms, live: true }; timers.push(t); return () => { t.live = false; }; };
  const m = page().mountPrompt({ document, root, tab, count, api, schedule, openTicket: (k) => opened.push(k) });
  const $ = (id) => document.getElementById(id);
  const live = () => timers.filter((x) => x.live);
  const gets = () => calls.filter((c) => c[0] === 'GET').map((c) => c[1]);
  const type = async (text) => { const ta = $('promptText'); ta.value = text; await document.fire(ta, 'input'); };
  const send = async () => { await document.fire($('promptSend'), 'click'); await settle(); };
  const msgs = () => all(root, (n) => n.classList?.contains('pmsg'));
  return { document, root, tab, count, calls, timers, opened, state, m, $, live, gets, type, send, msgs };
}

// Δ T-0128 rework r1: finding 9. "No retry" was a test-writer choice, not an owner ask; a refused GET still hides the tab, but recheck() asks again (see below).
test('PRM-T9 §1 the tab stays hidden when the first GET is refused or says off', async () => {
  for (const list of [err('prompt_off', 404), err('owner_only', 403), new Error('network'), LIST({ on: false })]) {
    const w = mount({ list, tabHidden: false }); await settle(); // the tab starts shown, so prompt.js itself must hide it
    assert.equal(w.tab.hidden, true, String(list.message ?? list.on)); assert.deepEqual(w.calls.map((c) => c.slice(0, 2)), [['GET', '/api/prompts']], 'one GET on mount');
  }
});

test('PRM-T9 §1 refused, then shown: recheck() asks again once the people are loaded and the tab shows', async () => {
  const w = mount({ list: err('unknown_user', 403) }); await settle(); assert.equal(w.tab.hidden, true);
  w.state.list = LIST({ threads: [{ ...THREAD, lastAt: 'x', count: 1, waiting: true }] });
  assert.equal(typeof w.m.recheck, 'function', 'recheck exported'); await w.m.recheck();
  assert.equal(w.tab.hidden, false); assert.equal(w.count.textContent, '1'); assert.equal(w.gets().length, 2, 'a second GET');
});

test('PRM-T9 §1 a person change: recheck() shows the tab for an owner and hides it again for anyone else', async () => {
  const w = mount(); await settle(); assert.equal(w.tab.hidden, false);
  w.state.list = err('owner_only', 403); await w.m.recheck(); assert.equal(w.tab.hidden, true, 'hidden for a non-owner');
  w.state.list = LIST(); await w.m.recheck(); assert.equal(w.tab.hidden, false, 'shown again for an owner');
});

test('PRM-T9 §7 index.html runs prompt.recheck() after B.ready and on every #me change', () => {
  const html = readFileSync(join(PUBLIC, 'index.html'), 'utf8');
  assert.match(html, /B\.ready\.then\([^\n]*prompt\.recheck\(\)/, 'after B.ready');
  assert.match(html, /getElementById\('me'\)\.addEventListener\('change',[^\n]*prompt\.recheck\(\)/, 'on #me change');
});

test('PRM-T9 §7 tabs.js: a stored "prompt" view is saved and restored once the tab is shown; hidden tab: falls back to the board', async () => {
  const w = world(); await settle(); await w.t.show('prompt'); assert.equal(w.store.get('desk-tab'), 'prompt', 'saved as prompt');
  const shown = world({ stored: 'prompt', tabHidden: false }); await settle(); assert.equal(shown.t.current(), 'prompt', 'restored');
  const hid = world({ stored: 'prompt', tabHidden: true }); await settle(); assert.equal(hid.t.current(), 'board', 'tab hidden: not restored');
});

test('PRM-T9 §1 the tab is hidden from the moment of mount, before the first answer comes', async () => {
  const document = makeDocument(); const root = document.createElement('main'); document.body.append(root);
  const tab = document.createElement('button'); tab.hidden = false; document.body.append(tab); const count = document.createElement('span');
  page().mountPrompt({ document, root, tab, count, api: () => new Promise(() => {}), schedule: () => () => {}, openTicket() {} });
  assert.equal(tab.hidden, true, 'hidden while the GET is pending');
});

test('PRM-T9 §1 a tab that was shown is hidden again when a later answer says prompts are off', async () => {
  const w = mount(); await settle(); assert.equal(w.tab.hidden, false);
  w.state.list = LIST({ on: false }); await w.m.refresh(); await settle();
  assert.equal(w.tab.hidden, true);
});

test('PRM-T9 §1 on with 2 waiting threads: the tab shows and the count reads 2; on with none waiting: shown, count empty', async () => {
  const th = (id, waiting) => ({ ...THREAD, id, lastAt: '2026-12-13T09:00:00.000Z', count: 1, waiting });
  const w = mount({ list: LIST({ threads: [th('P-0003', true), th('P-0002', false), th('P-0001', true)] }) }); await settle();
  assert.equal(w.tab.hidden, false); assert.equal(w.count.textContent, '2');
  const none = mount({ list: LIST({ threads: [th('P-0001', false)] }) }); await settle();
  assert.equal(none.tab.hidden, false); assert.equal(none.count.textContent, '');
});

test('PRM-T9 §2 Send posts { target, text } for the chosen target, then shows the new thread with its message queued', async () => {
  const w = mount(); await settle(); w.m.show(); await settle();
  assert.deepEqual(w.$('promptTarget').querySelectorAll('option').map((o) => o.textContent), ['manager', 'helper'], 'one option per target');
  w.$('promptTarget').value = 'helper'; await w.type('hello there'); await w.send();
  const posts = w.calls.filter((c) => c[0] === 'POST'); assert.deepEqual(posts, [['POST', '/api/prompts', { target: 'helper', text: 'hello there' }]]);
  const m1 = w.msgs(); assert.equal(m1.length, 1); assert.deepEqual([m1[0].dataset.role, m1[0].dataset.state], ['owner', 'queued']); assert.ok(m1[0].textContent.includes('hello there'));
});

test('PRM-T9 §2 the thread renders each message with its role and state, and a chip: Queued, Delivered, Failed; none on a reply', async () => {
  const thread = { ...THREAD, messages: [msg(1, 'owner', 'queued', 'one'), msg(2, 'owner', 'delivered', 'two'), msg(3, 'owner', 'failed', 'three'), msg(4, 'agent', 'reply', 'four')] };
  const w = mount({ thread }); await settle(); w.m.show(); await settle(); await w.type('start'); await w.send();
  const ms = w.msgs(); assert.deepEqual(ms.map((n) => [n.dataset.role, n.dataset.state]), [['owner', 'queued'], ['owner', 'delivered'], ['owner', 'failed'], ['agent', 'reply']]);
  assert.ok(ms[0].textContent.includes('Queued') && ms[1].textContent.includes('Delivered') && ms[2].textContent.includes('Failed'), 'chips');
  assert.ok(ms[3].textContent.includes('four')); assert.ok(!/Queued|Delivered|Failed/.test(ms[3].textContent), 'no chip on a reply');
  assert.ok(ms.slice(0, 3).every((n, i) => n.textContent.includes(['one', 'two', 'three'][i])));
});

test('PRM-T9 §2 New closes the open thread: the next Send starts a new thread (POST /api/prompts), not a follow-up', async () => {
  const w = mount(); await settle(); w.m.show(); await settle(); await w.type('hello there'); await w.send(); assert.equal(w.msgs().length, 1);
  await w.document.fire(w.$('promptNew'), 'click'); await settle(); assert.equal(w.msgs().length, 0, 'no thread shown');
  await w.type('a fresh one'); await w.send();
  assert.deepEqual(w.calls.filter((c) => c[0] === 'POST').map((c) => c[1]), ['/api/prompts', '/api/prompts']);
});

test('PRM-T9 §3 polling: nothing before show; show polls the list every pollMs (and the open thread); hide stops it', async () => {
  const w = mount({ list: LIST({ pollMs: 7000 }) }); await settle(); assert.equal(w.live().length, 0, 'no timer while hidden');
  w.m.show(); await settle(); assert.ok(w.live().length >= 1 && w.live().every((x) => x.ms === 7000), JSON.stringify(w.timers.map((x) => x.ms)));
  await w.type('hello there'); await w.send();
  const before = w.gets().length; for (const tm of w.live()) await tm.fn(); await settle();
  const polled = w.gets().slice(before); assert.ok(polled.includes('/api/prompts') && polled.includes('/api/prompts/P-0001'), polled.join());
  assert.ok(w.live().length >= 1, 'it keeps polling while shown');
  w.m.hide(); assert.equal(w.live().length, 0, 'hide cancels the timer'); const after = w.calls.length; await settle();
  assert.equal(w.calls.length, after, 'nothing is asked after hide');
  w.m.show(); await settle(); assert.ok(w.live().length >= 1, 'show starts it again');
});

test('PRM-T9 §3 refresh() asks the list again and updates the tab count', async () => {
  const w = mount(); await settle(); assert.equal(w.count.textContent, '');
  w.state.list = LIST({ threads: [{ ...THREAD, lastAt: 'x', count: 2, waiting: true }] }); await w.m.refresh(); await settle();
  assert.equal(w.count.textContent, '1');
});

test('PRM-T9 §4 a reply that is HTML is shown as text: a text node, no IMG element, nothing parsed', async () => {
  const evil = '<img src=x onerror=alert(1)>'; const title = '<b>bold</b> title';
  const thread = { ...THREAD, title, messages: [msg(1, 'owner', 'queued', evil), msg(2, 'agent', 'reply', evil)] };
  const w = mount({ thread, post: { ...THREAD, title, lastAt: 'x', count: 2, waiting: false } }); await settle(); w.m.show(); await settle(); await w.type('x'); await w.send();
  assert.deepEqual(all(w.root, (n) => ['IMG', 'SCRIPT'].includes(n.tagName)).map((n) => n.tagName), [], 'no element made from the text');
  assert.equal(w.msgs().length, 2); assert.ok(w.msgs().every((n) => n.textContent.includes(evil)), 'the text is there, as text');
  assert.ok(all(w.root, (n) => typeof n._text === 'string' && n._text.includes(evil)).length >= 2, 'set as text (textContent or a text node), never parsed');
  assert.ok(w.root.textContent.includes(title), 'the title is text too');
});

test('PRM-T9 §4 prompt.js uses no innerHTML (nor outerHTML, insertAdjacentHTML or document.write)', () => {
  const src = readFileSync(join(PUBLIC, 'prompt.js'), 'utf8');
  for (const bad of [/innerHTML/, /outerHTML/, /insertAdjacentHTML/, /document\.write/, /\beval\(/]) assert.ok(!bad.test(src), `prompt.js has ${bad}`);
});

test('PRM-T9 §5 over maxChars disables Send and the counter reads "8001 / 8000"; 8000 enables it; blank disables it; the counter starts at "0 / 8000"', async () => {
  const w = mount(); await settle(); w.m.show(); await settle();
  assert.equal(w.$('promptCount').textContent, '0 / 8000'); assert.equal(isDisabled(w.$('promptSend')), true, 'blank: disabled');
  await w.type('a'.repeat(8000)); assert.equal(w.$('promptCount').textContent, '8000 / 8000'); assert.equal(isDisabled(w.$('promptSend')), false);
  await w.type('a'.repeat(8001)); assert.equal(w.$('promptCount').textContent, '8001 / 8000'); assert.equal(isDisabled(w.$('promptSend')), true);
  await w.type('   \n '); assert.equal(isDisabled(w.$('promptSend')), true, 'only blanks');
  await w.type('ok'); assert.equal(w.$('promptCount').textContent, '2 / 8000'); assert.equal(isDisabled(w.$('promptSend')), false);
  await w.type('\u{1F600}'.repeat(8000)); assert.equal(w.$('promptCount').textContent, '8000 / 8000', 'characters, not UTF-16 units');
});

test('PRM-T9 §5 the limit comes from the list answer: maxChars 20 reads "21 / 20"', async () => {
  const w = mount({ list: LIST({ limits: { maxChars: 20, perMinute: 6 } }) }); await settle(); w.m.show(); await settle();
  await w.type('x'.repeat(21)); assert.equal(w.$('promptCount').textContent, '21 / 20'); assert.equal(isDisabled(w.$('promptSend')), true);
});

test('PRM-T9 §5 mod+Enter sends (meta or ctrl); plain Enter does not; a disabled Send is not bypassed', async () => {
  const w = mount(); await settle(); w.m.show(); await settle(); const ta = () => w.$('promptText'); const posts = () => w.calls.filter((c) => c[0] === 'POST').length;
  await w.type('hello'); await w.document.fire(ta(), 'keydown', { key: 'Enter' }); await settle(); assert.equal(posts(), 0, 'plain Enter');
  await w.document.fire(ta(), 'keydown', { key: 'Enter', metaKey: true }); await settle(); assert.equal(posts(), 1, 'meta+Enter');
  await w.type('again'); await w.document.fire(ta(), 'keydown', { key: 'Enter', ctrlKey: true }); await settle(); assert.equal(posts(), 2, 'ctrl+Enter');
  await w.type('a'.repeat(8001)); await w.document.fire(ta(), 'keydown', { key: 'Enter', ctrlKey: true }); await settle(); assert.equal(posts(), 2, 'over the limit: nothing sent');
  await w.type(''); await w.document.fire(ta(), 'keydown', { key: 'Enter', ctrlKey: true }); await settle(); assert.equal(posts(), 2, 'blank: nothing sent');
});

test('PRM-T9 §6 errors show one line in #promptErr (role alert) by code: 429 Wait a minute, too_long Too long, owner_only Owner only, bad_origin Refused, anything else Not sent', async () => {
  const cases = [[err('rate_limited', 429), 'Wait a minute'], [err('too_long', 413), 'Too long'], [err('owner_only', 403), 'Owner only'], [err('bad_origin', 403), 'Refused'], [err('bad_target', 400), 'Not sent'], [new Error('network down'), 'Not sent']];
  for (const [e, line] of cases) {
    const w = mount({ fail: { 'POST /api/prompts': e } }); await settle(); w.m.show(); await settle(); await w.type('hello'); await w.send();
    const box = w.$('promptErr'); assert.ok(box, 'a #promptErr element'); assert.equal(box.getAttribute('role'), 'alert'); assert.equal(box.textContent, line, e.code ?? e.message);
    assert.equal(w.msgs().length, 0, 'no thread appears for a refused send');
  }
});

test('PRM-T9 §6 the error line is empty before anything fails, and a follow-up refusal shows the same lines', async () => {
  const w = mount({ fail: { 'POST /api/prompts/P-0001/messages': err('rate_limited', 429) } }); await settle(); w.m.show(); await settle();
  assert.equal(w.$('promptErr').textContent, ''); await w.type('first'); await w.send(); assert.equal(w.$('promptErr').textContent, '');
  await w.type('second'); await w.send(); assert.equal(w.$('promptErr').textContent, 'Wait a minute');
});

test('PRM-T9 §6 a follow-up in the open thread posts { text } to /messages', async () => {
  const w = mount(); await settle(); w.m.show(); await settle(); await w.type('first'); await w.send(); await w.type('and more'); await w.send();
  assert.deepEqual(w.calls.filter((c) => c[0] === 'POST').map((c) => c.slice(1)), [['/api/prompts', { target: 'manager', text: 'first' }], ['/api/prompts/P-0001/messages', { text: 'and more' }]]);
});

test('PRM-T9 §6 the ticket key is a link that calls openTicket(key)', async () => {
  const w = mount(); await settle(); w.m.show(); await settle(); await w.type('first'); await w.send();
  const link = all(w.root, (n) => n.textContent === 'T-0007' && n.tagName !== '#TEXT').pop(); assert.ok(link, 'an element holding exactly the ticket key');
  await w.document.fire(link, 'click'); assert.deepEqual(w.opened, ['T-0007']);
});

const HTML = readFileSync(join(PUBLIC, 'index.html'), 'utf8');
// Δ 2026-12-16 (T-0128 merge of main dda07be, lead order "Board, Activity, System, CI, Deploy, then Prompts"): the tab
// sits right after #depTab (main put CI and Deploy after System); #promptMain carries main's g-page grid class.
test('PRM-T9 §7 index.html: #promptTab (hidden, data-testid prompt-tab, "Prompts" + #promptN) right after #depTab in the Views nav; #promptMain hidden g-page beside systemMain', () => {
  const nav = /<nav class="tabs" aria-label="Views">([\s\S]*?)<\/nav>/.exec(HTML)?.[1]; assert.ok(nav, 'the Views nav');
  // T-0449 C1/C3: Deploy went into the Ship strip; the Ship button stands where Deploy stood, so Prompts keeps its place right after it.
  const sys = nav.indexOf('id="shipTab"'), prm = nav.indexOf('id="promptTab"'); assert.ok(sys >= 0 && prm > sys, 'promptTab after shipTab (where depTab stood)'); assert.ok(!nav.includes('id="depTab"'), 'depTab is in the Ship strip');
  const btn = /<button[^>]*id="promptTab"[^>]*>([\s\S]*?)<\/button>/.exec(nav); assert.ok(btn, 'a button');
  assert.match(btn[0], /\bhidden\b/); assert.match(btn[0], /data-testid="prompt-tab"/); assert.match(btn[1], /Prompts\s*<span[^>]*id="promptN"/);
  const between = nav.slice(nav.indexOf('</button>', sys) + '</button>'.length, nav.lastIndexOf('<button', prm)); assert.ok(!/<button/.test(between), 'nothing between depTab and promptTab');
  const main = /<main[^>]*id="promptMain"[^>]*>/.exec(HTML)?.[0] ?? ''; assert.match(main, /\bhidden\b/); assert.match(main, /data-testid="prompt-main"/); assert.match(main, /class="g-page"/);
  assert.ok(HTML.indexOf('id="promptMain"') > HTML.indexOf('id="systemMain"') - 5, 'beside systemMain');
  assert.ok(/from '\/prompt\.js'/.test(HTML), 'the page imports prompt.js');
});

test('PRM-T9 §7 the desk serves /prompt.js to a signed-in person', async (t) => {
  const d = await promptDesk(t); const me = await d.as('owner'); const r = await me('GET', '/prompt.js');
  assert.equal(r.status, 200); assert.match(r.headers['content-type'], /javascript/); assert.match(r.text, /mountPrompt/);
});

function world({ withPrompt = true, stored = null, tabHidden = false } = {}) {
  const document = makeDocument(); const make = (tag, id, extra = {}) => { const n = document.createElement(tag); n.setAttribute('id', id); Object.assign(n, extra); document.body.append(n); return n; };
  const els = {}; for (const id of ['deskTab', 'flowTab', 'sysTab', 'usageTab', 'promptTab']) els[id] = make('button', id);
  els.cards = make('div', 'cards'); els.usageMain = make('main', 'usageMain', { hidden: true }); els.systemMain = make('main', 'systemMain', { hidden: true }); els.promptMain = make('main', 'promptMain', { hidden: true });
  const store = new Map(); if (stored) store.set('desk-tab', stored); els.promptTab.hidden = tabHidden; const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
  const log = []; let foc = 'board';
  const dual = { focus: async (v) => { log.push(['focus', v]); foc = v; }, focused: () => foc };
  const usage = { show: () => log.push(['usage.show']), hide: () => log.push(['usage.hide']) }; const system = { show: () => log.push(['system.show']), hide: () => log.push(['system.hide']) };
  const prompt = { show: () => log.push(['prompt.show']), hide: () => log.push(['prompt.hide']) };
  assert.ok(T, 'public/tabs.js exists');
  // Δ 2026-12-16 (T-0128 merge of main dda07be): the Prompts page joins through main's add(view, { tab, main, page }), like Deploy.
  const t = T.mountTabs({ document, storage, dual, usage, system, Observer: undefined });
  if (withPrompt) t.add('prompt', { tab: 'promptTab', main: 'promptMain', page: prompt });
  const selected = () => ['deskTab', 'flowTab', 'sysTab', 'usageTab', 'promptTab'].filter((id) => els[id].getAttribute('aria-selected') === 'true');
  return { els, log, t, selected, store };
}

test('PRM-T9 §7 tabs.js: show("prompt") shows #promptMain, hides the cards and the other panes, starts the prompt view once and selects only Prompts', async () => {
  const w = world(); await settle(); w.log.length = 0;
  await w.t.show('prompt');
  assert.equal(w.els.promptMain.hidden, false); assert.equal(w.els.cards.hidden, true); assert.equal(w.els.systemMain.hidden, true); assert.equal(w.els.usageMain.hidden, true);
  assert.equal(w.log.filter((l) => l[0] === 'prompt.show').length, 1); assert.deepEqual(w.selected(), ['promptTab']); assert.equal(w.t.current(), 'prompt');
});

test('PRM-T9 §7 tabs.js: leaving Prompts hides #promptMain and stops it; the other views hide it from the start', async () => {
  const w = world(); await settle(); await w.t.show('prompt'); w.log.length = 0;
  await w.t.show('board'); assert.equal(w.els.promptMain.hidden, true); assert.equal(w.els.cards.hidden, false); assert.equal(w.log.filter((l) => l[0] === 'prompt.hide').length, 1);
  await w.t.show('system'); assert.equal(w.els.promptMain.hidden, true); assert.equal(w.els.systemMain.hidden, false); await w.t.show('usage'); assert.equal(w.els.promptMain.hidden, true);
  await w.t.show('prompt'); await w.t.show('system'); assert.equal(w.els.promptMain.hidden, true); assert.equal(w.els.systemMain.hidden, false);
  w.els.promptTab.onclick(); await settle(); assert.equal(w.t.current(), 'prompt', 'the tab button opens it');
});

test('PRM-T9 §7 tabs.js: without a prompt module mountTabs still works for every other view', async () => {
  const w = world({ withPrompt: false }); await settle();
  await w.t.show('system'); assert.equal(w.els.systemMain.hidden, false); assert.deepEqual(w.selected(), ['sysTab']);
  await w.t.show('usage'); assert.equal(w.els.usageMain.hidden, false); await w.t.show('board'); assert.equal(w.els.cards.hidden, false); assert.equal(w.t.current(), 'board');
});

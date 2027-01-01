// ACS-P01..P08 [sev:high] Dev Desk T-0118: the accounts page (public/accounts.js) on the fake DOM.
// Owner words (2026-12-12, verbatim): "fix dev desk account switch"
// P01 live chip and header, P02 Use then note, P03 refusal box, P04 not-confirmed box, P05 Add account + Use now,
// P09 a kept sign-in stays on the page, P10 Replace what is saved (T-0247). P06 Restart sessions, P07 failures and no secrets, P08 wiring in index.html.
// All data is fake. The page is imported inside each test so a missing file is a red test, not a crashed run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeDocument } from './fake-dom.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const tick = () => new Promise((r) => setTimeout(r, 5));
const refuse = (message, code, reason) => Object.assign(new Error(message), { code, reason });
const LIVE_B = { verified: true, email: 'b@example.com', masked: 'b***@example.com', plan: 'Max 20x', slot: 'b', current: 'b' };
const NOT_CONFIRMED = { verified: false, email: null, masked: null, plan: null, slot: null, problem: { code: 'profile_failed', message: 'M', fix: 'F' } };
const ROWS = [{ name: 'a', plan: 'Max 5x', email: 'a***@example.com', active: true }, { name: 'b', plan: 'Max 20x', email: 'b***@example.com', active: false }];
const PANES = { panes: [{ pane: '%1', session: 's1', busy: false }, { pane: '%2', session: 's2', busy: true }, { pane: '%3', session: 's3', busy: false }] };
const RESTARTED = { dryRun: false, counts: { restarted: 2, skipped_busy: 1, failed: 0 },
  sessions: [{ session: 's1', pane: '%1', result: 'restarted', why: null }, { session: 's2', pane: '%2', result: 'skipped_busy', why: 'busy' }, { session: 's3', pane: '%3', result: 'restarted', why: null }] };

class Seq { constructor(...items) { this.items = items; } }
// answers: 'METHOD path' -> value, or a function (body) -> value; an Error value is thrown. A Seq of values is used in turn.
function harness(answers = {}) {
  const doc = makeDocument();
  const h = { doc, log: [], showDlg: 0, leaveActivity: 0, confirmAsked: [], confirmAnswer: true, turns: {} };
  h.el = (tag, props = {}, ...kids) => {
    const n = doc.createElement(tag);
    for (const [k, v] of Object.entries(props ?? {})) {
      if (k === 'id') n.setAttribute('id', v);
      else if (k === 'onclick') { n.onclick = v; n.addEventListener('click', v); }
      else n[k] = v;
    }
    n.append(...kids);
    return n;
  };
  h.$ = (id) => doc.getElementById(id);
  h.api = async (method, path, body) => {
    const key = `${method} ${path}`;
    h.log.push([method, path, body]);
    let a = answers[key];
    if (a instanceof Seq) { const i = (h.turns[key] = (h.turns[key] ?? -1) + 1); a = a.items[Math.min(i, a.items.length - 1)]; }
    if (typeof a === 'function') a = a(body);
    if (a instanceof Error) throw a;
    if (a === undefined) throw refuse(`no canned answer for ${key}`, 'test_gap');
    return a;
  };
  h.showDlg = () => { h.showDlg.count++; };
  h.showDlg.count = 0;
  h.leaveActivity = () => { h.leaveActivity.count++; };
  h.leaveActivity.count = 0;
  h.confirm = (q) => { h.confirmAsked.push(q); return h.confirmAnswer; };
  doc.body.append(h.el('div', { id: 'dlgBody' }), h.el('div', { id: 'dlg', close: () => { h.closed = true; } }), h.el('button', { id: 'accBtn' }));
  return h;
}
const page = () => import('../public/accounts.js');
const text = (h, id) => h.$(id)?.textContent ?? null;
const has = (h, id) => h.$(id) !== null;
const body = (h) => h.$('dlgBody').textContent;
const chipsY = (h) => h.doc.querySelectorAll('.chip').filter((c) => c.classList.contains('y'));
// the account name a node belongs to: the first ancestor whose text names one of the fake accounts
function rowName(node, names = ['a', 'b']) {
  for (let x = node.parentNode; x; x = x.parentNode) {
    const t = x.textContent; const hit = names.filter((n) => new RegExp(`(^|[^\\w@*])${n}(?![a-z0-9*@])`).test(t));
    if (hit.length === 1) return hit[0];
    if (hit.length > 1) return null;
  }
  return null;
}
const useButton = (h, name) => h.doc.querySelectorAll('button').find((b) => b.textContent === 'Use' && rowName(b) === name);
const click = async (n) => { await n.click(); await tick(); };
const std = (extra = {}) => ({ 'GET /api/accounts': ROWS, 'GET /api/accounts/live': LIVE_B, 'GET /api/accounts/sessions': PANES, ...extra });

test('ACS-P01 live header and the Live chip show only a confirmed live account', async () => {
  const { accountsPage } = await page();
  const h = harness(std());
  await accountsPage(h);
  assert.equal(text(h, 'accLive'), 'Live now: b@example.com (Max 20x)');
  const chips = h.doc.querySelectorAll('.chip');
  const y = chips.filter((c) => c.classList.contains('y'));
  assert.equal(y.length, 1); assert.equal(y[0].textContent, 'Live'); assert.equal(rowName(y[0]), 'b');
  assert.equal(useButton(h, 'a') !== undefined, true, 'a keeps a Use button');
  assert.equal(useButton(h, 'b') === undefined, true, 'b has no Use button');
  assert.equal(h.leaveActivity.count, 1); assert.ok(h.showDlg.count >= 1);
  // the old active flag alone marks nothing
  const h2 = harness(std({ 'GET /api/accounts/live': NOT_CONFIRMED }));
  await accountsPage(h2);
  assert.equal(chipsY(h2).length, 0);
  assert.equal(text(h2, 'accLive'), 'Live now: not confirmed');
  assert.equal(text(h2, 'accWarn').split('\n')[0].startsWith('Live sign-in not confirmed') || text(h2, 'accWarn').startsWith('Live sign-in not confirmed'), true);
});

test('ACS-P02 Use posts, then shows the confirmed email as a note', async () => {
  const { accountsPage } = await page();
  const LIVE_A = { verified: true, email: 'a@example.com', masked: 'a***@example.com', plan: 'Max 5x', slot: 'a', current: 'a' };
  const h = harness(std({ 'GET /api/accounts/live': new Seq(LIVE_B, LIVE_A),
    'POST /api/accounts/a/use': { name: 'a', active: true, verified: true, live: LIVE_A, problem: null },
    'GET /api/accounts': new Seq(ROWS, [{ ...ROWS[0] }, { ...ROWS[1], active: false }]) }));
  await accountsPage(h);
  const btn = useButton(h, 'a'); assert.ok(btn !== undefined);
  await click(btn);
  assert.equal(h.log.some(([m, p]) => m === 'POST' && p === '/api/accounts/a/use'), true);
  assert.equal(text(h, 'accNote'), 'Live now: a@example.com');
  assert.equal(h.$('accNote').classList.contains('ok'), true);
  assert.equal(text(h, 'accLive').startsWith('Live now: a@example.com'), true);
});

test('ACS-P03 a refused Use shows the message and the Fix line in an alert, and no success', async () => {
  const { accountsPage } = await page();
  const fix = 'Sign in to a again with Add account, then switch.';
  const h = harness(std({ 'POST /api/accounts/a/use': refuse('a is not the account in that slot', 'mismatch', fix) }));
  await accountsPage(h);
  await click(useButton(h, 'a'));
  const err = h.$('accErr'); assert.ok(err !== null);
  assert.equal(err.getAttribute('role'), 'alert');
  const lines = err.kids.map((k) => k.textContent);
  assert.equal(lines[0], 'a is not the account in that slot');
  assert.equal(lines[1], `Fix: ${fix}`);
  assert.equal(has(h, 'accNote'), false);
  assert.equal(chipsY(h).some((c) => rowName(c) === 'a'), false, 'nothing claims the account that was not switched to');
  // a bare "Not allowed" reason has no Fix line
  const h2 = harness(std({ 'POST /api/accounts/a/use': refuse('only an owner manages accounts', 'owner_only', 'Not allowed') }));
  await accountsPage(h2); await click(useButton(h2, 'a'));
  assert.equal(h2.$('accErr').kids.length, 1);
  assert.equal(text(h2, 'accErr').includes('Fix:'), false);
});

test('ACS-P04 switched but not confirmed: warning box, no leftover email, no Live chip', async () => {
  const { accountsPage } = await page();
  const LIVE_A = { verified: true, email: 'a@example.com', masked: 'a***@example.com', plan: 'Max 5x', slot: 'a', current: 'a' };
  const h = harness(std({ 'GET /api/accounts/live': new Seq(LIVE_A, NOT_CONFIRMED),
    'POST /api/accounts/b/use': { name: 'b', active: true, verified: false, live: null, problem: { code: 'profile_failed', message: 'M', fix: 'F' } } }));
  await accountsPage(h);
  assert.equal(text(h, 'accLive'), 'Live now: a@example.com (Max 5x)');
  await click(useButton(h, 'b'));
  const warn = h.$('accWarn'); assert.ok(warn !== null);
  assert.equal(warn.getAttribute('role'), 'alert');
  assert.deepEqual(warn.kids.map((k) => k.textContent), ['Switched to b, not confirmed', 'M', 'Fix: F']);
  assert.equal(text(h, 'accLive'), 'Live now: not confirmed');
  assert.equal(body(h).includes('a@example.com'), false);
  assert.equal(has(h, 'accNote'), false);
  assert.equal(chipsY(h).length, 0);
  assert.equal(has(h, 'accRestart'), true);
});

test('ACS-P05 Add account: Use now decides whether the saved account is switched to', async () => {
  const { accountsPage } = await page();
  for (const useNow of [true, false]) {
    const h = harness(std({ 'POST /api/accounts/login': { id: '00000000-0000-0000-0000-000000000000', url: 'https://claude.example/x' },
      'POST /api/accounts/login/00000000-0000-0000-0000-000000000000/code': { name: 'newone' },
      'POST /api/accounts/newone/use': { name: 'newone', active: true, verified: true, live: { ...LIVE_B, email: 'n@example.com', slot: 'newone' }, problem: null } }));
    await accountsPage(h);
    assert.equal(has(h, 'accUseNow'), false, 'the tick is a part of the steps');
    h.$('accName').value = 'newone';
    const add = h.doc.querySelectorAll('button').find((b) => b.textContent === 'Add account'); assert.ok(add !== undefined);
    await click(add);
    h.$('accCode').value = 'abc';
    // 2027-01-01 (T-0431): the tick is off from the start. The owner's words of that day on a better fix replace the default of 2026-12-29.
    assert.equal(h.$('accUseNow').checked, false, 'off by default');
    assert.equal(h.$('accUseNow').type, 'checkbox');
    h.$('accUseNow').checked = useNow;
    const save = h.doc.querySelectorAll('button').find((b) => b.textContent === 'Save account'); assert.ok(save !== undefined);
    await click(save);
    const calls = h.log.filter(([m]) => m === 'POST').map(([, p]) => p);
    const code = calls.findIndex((p) => p.endsWith('/code')); assert.ok(code >= 0);
    const use = calls.findIndex((p) => p === '/api/accounts/newone/use');
    if (useNow) assert.ok(use > code, 'use POST after the code POST'); else assert.equal(use, -1);
    if (!useNow) assert.equal(text(h, 'accNote'), 'Saved newone.');
  }
});

test('ACS-P06 Restart sessions: count, result table, busy retry, then a fresh live check', async () => {
  const { accountsPage } = await page();
  const FRESH = '/api/accounts/live?fresh=1';
  const h = harness(std({ 'GET /api/accounts/live': NOT_CONFIRMED, [`GET ${FRESH}`]: LIVE_B,
    'POST /api/accounts/restart-sessions': (b) => (b?.force ? { ...RESTARTED, counts: { restarted: 3, skipped_busy: 0, failed: 0 }, sessions: RESTARTED.sessions.map((s) => ({ ...s, result: 'restarted', why: null })) } : RESTARTED) }));
  await accountsPage(h);
  assert.equal(has(h, 'accWarn'), true);
  const btn = h.$('accRestart'); assert.ok(btn !== null);
  assert.equal(btn.textContent, 'Restart sessions 3');
  assert.equal(btn.title.includes('s2 %2'), true); assert.equal(btn.title.includes('s1'), false);
  await click(btn);
  const posts = h.log.filter(([m, p]) => m === 'POST' && p === '/api/accounts/restart-sessions');
  assert.deepEqual(posts[0][2], {});
  const th = h.$('accRestartResult').querySelectorAll('th').map((c) => c.textContent);
  assert.deepEqual(th, ['Session', 'Pane', 'Result', 'Why']);
  assert.equal(h.$('accRestartResult').querySelectorAll('tr').filter((r) => r.querySelectorAll('td').length).length, 3);
  assert.equal(has(h, 'accRestartBusy'), true);
  const last = h.log.findLastIndex(([, p]) => p === '/api/accounts/restart-sessions');
  assert.ok(h.log.slice(last + 1).some(([m, p]) => m === 'GET' && p === FRESH), 'fresh live check after restart');
  assert.equal(text(h, 'accLive'), 'Live now: b@example.com (Max 20x)');
  assert.equal(chipsY(h).some((c) => rowName(c) === 'b'), true);
  assert.equal(has(h, 'accWarn'), false);
  assert.equal(has(h, 'accRestartResult'), true);
  // busy retry asks first, then forces only the busy pane
  await click(h.$('accRestartBusy'));
  assert.equal(h.confirmAsked[0], 'Restart busy sessions? Their current turn stops.');
  const forced = h.log.filter(([m, p, b]) => m === 'POST' && p === '/api/accounts/restart-sessions' && b?.force);
  assert.deepEqual(forced[0][2], { force: true, panes: ['%2'] });
  const lastForce = h.log.findLastIndex(([, p, b]) => p === '/api/accounts/restart-sessions' && b?.force);
  assert.ok(h.log.slice(lastForce + 1).some(([m, p]) => m === 'GET' && p === FRESH));
  assert.equal(has(h, 'accRestartResult'), true);
  // owner_only on the sessions call: no button, no error box
  const h2 = harness(std({ 'GET /api/accounts/sessions': refuse('only an owner manages accounts', 'owner_only', 'Owner only') }));
  await accountsPage(h2);
  assert.equal(has(h2, 'accRestart'), false); assert.equal(has(h2, 'accErr'), false);
});

test('ACS-P07 every failed call is shown, and a non-owner sees no full email and no token', async () => {
  const { accountsPage } = await page();
  const cases = [['GET /api/accounts', 'list failed'], ['GET /api/accounts/live', 'live failed'], ['GET /api/accounts/sessions', 'restarting sessions is off on this desk']];
  for (const [key, msg] of cases) {
    const h = harness(std({ [key]: refuse(msg, key.endsWith('sessions') ? 'no_tmux' : 'boom', 'Start sessions inside tmux, then try again.') }));
    await accountsPage(h);
    assert.equal(has(h, 'accErr'), true, key);
    assert.equal(text(h, 'accErr').includes(msg), true, key);
  }
  const h = harness(std({ 'GET /api/accounts/live': { ...LIVE_B, email: null } }));
  await accountsPage(h);
  assert.equal(text(h, 'accLive'), 'Live now: b***@example.com (Max 20x)');
  assert.equal(body(h).includes('b@example.com'), false);
  assert.equal(/tok-|ref-/.test(body(h)), false);
});

test('ACS-P08 index.html loads the page module and the page wires the Accounts button', async () => {
  const html = readFileSync(join(ROOT, 'public/index.html'), 'utf8');
  assert.equal(html.includes('function accountsPage'), false);
  assert.equal(/<script[^>]*src="\/accounts\.js"/.test(html), false);
  assert.equal(html.includes("import { wireAccounts } from '/accounts.js'"), true);
  assert.equal(html.includes('wireAccounts(B.acc)'), true);
  const board = /globalThis\.DeskBoard = \{[\s\S]*?\n\};|globalThis\.DeskBoard = \{[\s\S]*?acc:[^\n]*/.exec(html)?.[0] ?? '';
  for (const part of ['acc:', 'el', 'api', '$', 'showDlg', 'leaveActivity']) assert.equal(board.includes(part), true, part);
  const { wireAccounts } = await page();
  const h = harness(std());
  wireAccounts(h);
  assert.equal(typeof h.$('accBtn').onclick, 'function');
  await h.$('accBtn').onclick(); await tick();
  assert.equal(has(h, 'accLive'), true);
  assert.equal(h.$('dlgBody').querySelector('#accLive') !== undefined, true);
  assert.equal(h.leaveActivity.count, 1); assert.ok(h.showDlg.count >= 1);
});

const ID = '00000000-0000-0000-0000-000000000000'; const CODE = `/api/accounts/login/${ID}/code`;
const button = (h, label) => h.doc.querySelectorAll('button').find((b) => b.textContent === label);
async function upToCode(answer, name) {
  const { accountsPage } = await page(); const h = harness(std({ 'POST /api/accounts/login': { id: ID, url: 'https://claude.example/x' }, [`POST ${CODE}`]: answer }));
  await accountsPage(h); h.$('accName').value = name; await click(button(h, 'Add account')); h.$('accCode').value = 'abc';
  await click(button(h, 'Save account')); return h;
}
const codes = (h) => h.log.filter(([m, p]) => m === 'POST' && p === CODE).map(([, , b]) => b);

test('ACS-P09 a sign-in that is kept keeps its code field and can be saved again; a lost one does not', async () => {
  for (const kept of ['switch_busy', 'handover_open', 'profile_unavailable']) {
    const h = await upToCode(new Seq(refuse('wait', kept, 'Try again.'), { name: 'newone' }), 'newone');
    assert.equal(h.$('accCode')?.value, 'abc', kept); assert.equal(h.$('accKept')?.hidden, false); assert.match(text(h, 'accKept'), /15 minutes from the link/); assert.equal(h.$('accUseNow').checked, false); assert.equal(text(h, 'accErr').includes('Fix: Try again.'), true);
    assert.equal(has(h, 'accReplace'), false);
    await click(button(h, 'Save account')); assert.equal(text(h, 'accNote'), 'Saved newone.'); assert.equal(has(h, 'accCode'), false); assert.equal(has(h, 'accErr'), false);
  }
  const h = await upToCode(refuse('sign-in did not complete', 'login_failed', 'x'), 'newone'); assert.equal(has(h, 'accCode'), false); assert.equal(has(h, 'accErr'), true);
  const after = await upToCode({ name: 'newone' }, 'newone'); assert.equal(has(after, 'accCode'), false);
});

test('ACS-P10 another account than the saved one: only a press on Replace sends replace', async () => {
  const no = refuse('the browser was signed in to another account, not a', 'wrong_account', 'F');
  const h = await upToCode(new Seq(no, refuse('busy', 'switch_busy', 'Wait.'), { name: 'a' }), 'a');
  assert.deepEqual(codes(h), [{ code: 'abc' }]); assert.equal(h.$('accReplace').textContent, 'Replace what is saved as a'); assert.equal(h.$('accKept')?.hidden, false);
  await click(h.$('accReplace')); assert.equal(codes(h)[1].replace, true); assert.equal(has(h, 'accReplace'), true, 'busy: the step stays');
  await click(h.$('accReplace')); assert.equal(text(h, 'accNote'), 'Saved a.'); assert.equal(has(h, 'accReplace'), false);
  const fresh = await upToCode(no, 'newone'); assert.equal(has(fresh, 'accReplace'), false, 'nothing is saved under a new name'); assert.equal(has(fresh, 'accCode'), false);
});

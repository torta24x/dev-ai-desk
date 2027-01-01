// ACS-P11 [sev:high] Dev Desk T-0334: the accounts page with two names: Sign in again on each row, no way to make a new name.
// Owner words (2026-12-29, verbatim): "we would rather have just 2 accounts switching back and forth rather than creating new accounts every single time. So if we can fix that, that will be better."
// §1 Sign in again on each row, not on a kept copy. §2 with a list there is no name field and no Add account. §3 the live row: one call that saves and puts live.
// §4 another row: the tick decides. §5 the hidden names, on a press, as text. §6 a live account that is not in the list is said. §7 a sign-in that was put aside is said.
// §12 Sign in again on the rows in turn, over the real accounts. §13 a view user and a hidden name. §14 the name of the tick, and where the focus is after a refusal.
// §8 a listed name with no sign-in. §9 saved and not live is a warning, not a success. §10 another account in the browser: Replace. §11 a refusal that keeps the sign-in.
import './helpers/no-real-home.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDeskServer } from '../src/server.mjs';
import { openStore } from '../src/store.mjs';
import { pair } from './helpers/accounts-two-box.mjs';
import { harness, refusal, Seq } from './helpers/accounts-page-harness.mjs';

const ID = '00000000-0000-4000-8000-000000000001', CODE = `/api/accounts/login/${ID}/code`;
const row = (name, more = {}) => ({ name, plan: 'Max 20x', email: null, active: name === 'a', addedAt: null, signedIn: true, ...more });
const LIVE = { verified: true, email: null, masked: 'person a', plan: 'Max 20x', slot: 'a', current: 'a', problem: null }; const LIST = { ...LIVE, only: ['a', 'b'], hidden: ['before-desk-1', 'old'] };
async function page(live = LIST, more = {}, rows = [row('a'), row('b')]) {
  const { accountsPage } = await import('../public/accounts.js');
  const h = harness({ 'GET /api/accounts': rows, 'GET /api/accounts/live': live, 'GET /api/accounts/sessions': { panes: [] }, 'POST /api/accounts/login': { id: ID, url: 'https://claude.example/x' }, ...more }); await accountsPage(h); return h;
}
const again = async (h, name, code = 'made-up-code') => { await h.click(h.$(`accAgain-${name}`)); h.$('accCode').value = code; };
const save = (h) => h.click(h.buttons('Save account')[0]);

test('ACS-P11 §1 Sign in again on each row, with and without a list; none on a kept copy', async () => {
  for (const live of [LIVE, LIST]) { const h = await page(live, {}, [row('a'), row('b'), row('before-desk-7')]); assert.deepEqual(['a', 'b'].map((n) => h.text(`accAgain-${n}`)), ['Sign in again', 'Sign in again']); assert.equal(h.has('accAgain-before-desk-7'), false); assert.equal(h.buttons('Sign in again').length, 2); }
});

test('ACS-P11 §2 with a list: no name field, no Add account, before and during a sign-in; without one both are there', async () => {
  const h = await page(); const none = () => assert.deepEqual([h.has('accName'), h.buttons('Add account').length], [false, 0]); none(); await again(h, 'b'); none(); assert.deepEqual(h.posts(), [['/api/accounts/login', { name: 'b' }]]);
  const free = await page(LIVE); assert.deepEqual([free.has('accName'), free.buttons('Add account').length, free.has('accHidden'), free.has('accOther')], [true, 1, false, false]);
});

test('ACS-P11 §3 the live row: one call saves and puts live; no tick, no Use after it', async () => {
  for (const live of [LIST, LIVE, { ...LIST, verified: false, slot: null, masked: null, problem: { code: 'token_expired', message: 'M', fix: 'F' } }]) {
    const h = await page(live, { [`POST ${CODE}`]: { name: 'a', use: { done: true, kept: null } } }); await again(h, 'a'); if (live.only) assert.equal(h.has('accUseNow'), false, 'no tick');
    await save(h); assert.deepEqual(h.posts(), [['/api/accounts/login', { name: 'a' }], [CODE, { code: 'made-up-code', useNow: true }]]); assert.equal(h.text('accNote'), 'Live now: a'); assert.equal(h.has('accCode'), false); assert.equal(h.log.filter(([, p]) => p === '/api/accounts').length, 2, 'the page is read again');
  }
});

// 2027-01-01 (T-0431): the tick is off from the start. The owner's words of that day on a better fix replace the default of 2026-12-29.
test('ACS-P11 §4 another row: the tick is off and only saves; tick on puts it live', async () => {
  for (const live of [LIST, LIVE]) for (const tick of [true, false]) {
    const h = await page(live, { [`POST ${CODE}`]: { name: 'b', ...(tick ? { use: { done: true, kept: null } } : {}) } }); await again(h, 'b'); assert.equal(h.$('accUseNow').checked, false); h.$('accUseNow').checked = tick; await save(h);
    assert.deepEqual(h.posts().slice(1), [[CODE, tick ? { code: 'made-up-code', useNow: true } : { code: 'made-up-code' }]]); assert.equal(h.text('accNote'), tick ? 'Live now: b' : 'Saved b.');
  }
});

test('ACS-P11 §5 Hidden n: the names come on a press, as text only, and go again; closed when the page opens; none for a view user', async () => {
  const h = await page(); assert.equal(h.text('accHidden'), 'Hidden 2'); assert.equal(h.has('accHiddenList'), false); await h.click(h.$('accHidden')); assert.match(h.text('accHiddenList'), /before-desk-1[\s\S]*old/); assert.equal(h.$('accHiddenList').querySelectorAll('button').length, 0); await h.click(h.$('accHidden')); assert.equal(h.has('accHiddenList'), false);
  await h.click(h.$('accHidden')); const { accountsPage } = await import('../public/accounts.js'); await accountsPage(h); assert.equal(h.has('accHiddenList'), false, 'closed at each open'); for (const hidden of [[], undefined]) assert.equal((await page({ ...LIST, hidden })).has('accHidden'), false);
});

test('ACS-P11 §6 a live account that is not in the list is said in one line; a listed one and an unknown one are not', async () => {
  const other = { ...LIST, slot: 'old', current: 'old' }; assert.equal((await page(other)).text('accOther'), 'Live is old, not one of: a, b'); assert.equal((await page({ ...other, slot: null })).text('accOther'), 'Live is an account that is not saved, not one of: a, b');
  assert.equal((await page()).has('accOther'), false); assert.equal((await page({ ...LIST, verified: false, slot: null, problem: { code: 'profile_failed', message: 'M', fix: 'F' } })).has('accOther'), false, 'nobody knows who it is');
});

test('ACS-P11 §7 a live sign-in that was put aside is named after Use and after Sign in again', async () => {
  const used = { name: 'b', active: true, verified: true, live: { ...LIVE, slot: 'b', masked: 'person b' }, problem: null }; const h = await page(LIST, { 'POST /api/accounts/b/use': { ...used, kept: 'before-desk-9' } }); await h.click(h.buttons('Use')[0]); assert.match(h.text('accNote'), /^Live now: person b\b[\s\S]*Kept the old live sign-in as before-desk-9$/);
  const plain = await page(LIST, { 'POST /api/accounts/b/use': used }); await plain.click(plain.buttons('Use')[0]); assert.equal(plain.text('accNote'), 'Live now: person b'); const r = await page(LIST, { [`POST ${CODE}`]: { name: 'a', use: { done: true, kept: 'before-desk-9' } } }); await again(r, 'a'); await save(r); assert.match(r.text('accNote'), /^Live now: a\b[\s\S]*Kept the old live sign-in as before-desk-9$/);
});

test('ACS-P11 §8 a listed name with no sign-in: said on its row, no Use, Sign in again is there', async () => {
  const h = await page(LIST, {}, [row('a'), row('b', { signedIn: false, plan: null })]); assert.equal(h.doc.querySelectorAll('.chip').filter((c) => c.textContent === 'Not signed in').length, 1); assert.equal(h.buttons('Use').length, 0); assert.equal(h.has('accAgain-b'), true); assert.equal((await page()).doc.querySelectorAll('.chip').filter((c) => c.textContent === 'Not signed in').length, 0);
});

test('ACS-P11 §9 saved and not live: a warning with its words and its fix, no success note', async () => {
  const h = await page(LIST, { [`POST ${CODE}`]: { name: 'b', use: { done: false, code: 'handover_open', message: 'a handover is open', fix: 'finish that run' } } }); await again(h, 'b'); await save(h);
  assert.match(h.text('accWarn'), /Saved b, not live[\s\S]*a handover is open[\s\S]*finish that run/); assert.equal(h.has('accNote'), false); assert.equal(h.has('accErr'), false); assert.equal(h.posts().length, 2, 'no Use by itself');
});

test('ACS-P11 §10 another account in the browser: Replace is a press of its own, and it also puts live', async () => {
  const h = await page(LIST, { [`POST ${CODE}`]: new Seq(refusal('the browser was signed in to another account, not a', 'wrong_account', 'F'), { name: 'a', use: { done: true, kept: null } }) }); await again(h, 'a'); await save(h);
  assert.match(h.text('accErr'), /another account, not a/); assert.equal(h.has('accNote'), false); await h.click(h.$('accReplace')); assert.deepEqual(h.posts().at(-1), [CODE, { code: 'made-up-code', useNow: true, replace: true }]); assert.equal(h.text('accNote'), 'Live now: a');
});

test('ACS-P11 §11 a refusal that keeps the sign-in keeps the code field: the same button saves it', async () => {
  for (const code of ['profile_unavailable', 'switch_busy', 'bad_live', 'handover_open', 'server_error']) { const h = await page(LIST, { [`POST ${CODE}`]: new Seq(refusal('wait', code, 'Press again.'), { name: 'a', use: { done: true, kept: null } }) }); await again(h, 'a'); await save(h); assert.equal(h.$('accCode')?.value, 'made-up-code', code); assert.equal(h.$('accKept').hidden, false); assert.match(h.text('accErr'), /Press again/); await save(h); assert.equal(h.text('accNote'), 'Live now: a', code); assert.equal(h.has('accErr'), false); }
  const lost = await page(LIST, { [`POST ${CODE}`]: refusal('did not complete', 'login_failed', 'x') }); await again(lost, 'a'); await save(lost); assert.equal(lost.has('accCode'), false); assert.equal(lost.has('accAgain-a'), true, 'it can be started again');
});

test('ACS-P11 §4 one tick on the page at most: it stands only in the steps of a sign-in that is open', async () => {
  const ticks = (h) => h.doc.querySelectorAll('input').filter((i) => i.getAttribute('id') === 'accUseNow').length;
  for (const [name, open] of [['a', 0], ['b', 1]]) { const h = await page(LIVE, { [`POST ${CODE}`]: refusal('did not complete', 'login_failed', 'x') }); assert.equal(ticks(h), 0); await again(h, name); assert.equal(ticks(h), open, name); await save(h); assert.deepEqual([h.has('accCode'), ticks(h)], [false, 0], `${name}: gone with its steps`); }
});

// The page over the real server and the real accounts of a made-up box. said = the text of each answer.
async function over(t, e, who = 'owner1') {
  const server = createDeskServer(openStore(':memory:', { users: ['owner1', 'viewer1'], owners: ['owner1'], agents: [], maxBuilding: 8, similarAt: 0.5, models: {} }), { accounts: e.acc }); await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const { accountsPage } = await import('../public/accounts.js'); const h = harness(); const said = [];
  h.api = async (method, path, body) => { h.log.push([method, path, body]); if (path === '/api/accounts/sessions') return { panes: [] }; const r = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { method, headers: { 'content-type': 'application/json', 'x-desk-user': who }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const text = await r.text(), a = JSON.parse(text); said.push(text); if (!r.ok) throw refusal(a.message ?? a.error, a.error, a.reason); return a; };
  await accountsPage(h); return { h, said };
}
const settle = async (test) => { for (const end = Date.now() + 8000; !test() && Date.now() < end;) await new Promise((r) => setTimeout(r, 20)); };

test('ACS-P11 §12 Sign in again on the rows in turn, eight times: never too many sign-ins, and the last one works', async (t) => {
  const e = await pair(t); const { h } = await over(t, e); const starts = () => h.log.filter(([, p]) => p === '/api/accounts/login').length;
  for (let i = 0; i < 8; i += 1) { const link = h.$('accCode'); await h.click(h.$(`accAgain-${i % 2 ? 'b' : 'a'}`)); await settle(() => h.has('accErr') || (h.has('accCode') && h.$('accCode') !== link)); assert.equal(h.text('accErr'), null, `press ${i + 1}`); assert.equal(starts(), i + 1); }
  assert.ok(e.logins().length <= 2, `${e.logins().length} sign-ins wait`); h.$('accCode').value = 'b/b'; h.$('accUseNow').checked = true; await save(h); await settle(() => h.has('accNote')); assert.equal(h.text('accNote'), 'Live now: b'); assert.deepEqual(e.shown(), ['a', 'b']);
});

test('ACS-P11 §13 a hidden account is live: a view user reads its name in no answer and nowhere on the page; an owner does', async (t) => {
  for (const name of ['quietname', 'before-desk-quietname']) {
    const e = await pair(t); e.stranger(name, 'c'); await e.acc.use(name); const { h, said } = await over(t, e, 'viewer1'); assert.ok(said.length >= 2); assert.equal(JSON.stringify(said).includes('quietname'), false, JSON.stringify(said)); assert.equal(h.$('dlgBody').textContent.includes('quietname'), false); assert.equal(h.text('accOther'), 'Live is not one of: a, b', 'and nothing untrue is said'); assert.equal(h.has('accHidden'), false);
    await h.click(h.$('accCheck')); await settle(() => said.length >= 3); assert.ok(said.length >= 3); assert.equal(JSON.stringify(said).includes('quietname'), false, 'after Check'); const own = await over(t, e); assert.match(own.h.text('accOther'), new RegExp(name)); await e.acc.use('a'); const back = await over(t, e, 'viewer1'); assert.match(back.said.join(), /"slot":"a"/, 'a listed name is no secret');
  }
});

const nameOf = (h) => { const n = h.$('accUseNow'); const labels = h.doc.querySelectorAll('label'); const mine = labels.find((l) => (l.htmlFor ?? l.getAttribute('for')) === 'accUseNow' || l.contains(n)); return n['ariaLabel'] ?? n.getAttribute('aria-label') ?? mine?.textContent.trim() ?? null; };
test('ACS-P11 §14 the tick has a name that is read out, on a row and beside Add account', async () => {
  const h = await page(); await again(h, 'b'); assert.equal(nameOf(h), 'Use now: switch this machine to b'); const free = await page(LIVE); free.$('accName').value = 'c'; await free.click(free.buttons('Add account')[0]); assert.equal(nameOf(free), 'Use now: switch this machine to this account');
});
test('ACS-P11 §14 after a refused Save the focus is on the step that is still there, not lost', async () => {
  for (const [code, name] of [['wrong_account', 'a'], ['profile_unavailable', 'a'], ['switch_busy', 'b'], ['bad_live', 'a']]) for (const from of ['the code', 'Save']) {
    const h = await page(LIST, { [`POST ${CODE}`]: refusal('wait', code, 'F') }); await again(h, name); (from === 'Save' ? h.buttons('Save account')[0] : h.$('accCode')).focus(); await save(h); assert.equal(h.has('accErr'), true); const at = h.doc.activeElement;
    assert.ok(at && h.$('dlgBody').contains(at), `${code} from ${from}: the focus is lost`); assert.ok(['accCode', 'accReplace'].includes(at.getAttribute('id')) || at.textContent === 'Save account', `${code}: the focus is on ${at.textContent}`);
  }
});

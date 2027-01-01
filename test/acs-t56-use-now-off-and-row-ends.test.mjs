// ACS-T56 [sev:high] Dev Desk T-0431: the tick "Use now" is off until it is pressed, and each row says when its sign-in ends.
// Owner words (2027-01-01, verbatim): signing the second account in again a few hours before every switch "will not be ideally a good idea. So I want a better fix for that."
// §1 the tick is off for Add account and for a row that is not live; the live row has none. §2 Save with the tick off only saves; with it on it puts live.
// §3 the choice stays after a refusal, and is off again at the next start. §4 the order: link, code field, tick, Save account; the whole line is the tick.
// §5 the second line of each row. §6 the words of each case.
import './helpers/no-real-home.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { harness, refusal, Seq } from './helpers/accounts-page-harness.mjs';

const ENDS = await import('../public/accounts-ends.js').catch(() => ({}));
const ID = '00000000-0000-4000-8000-000000000001', CODE = `/api/accounts/login/${ID}/code`, DAY = 86_400_000;
const at = (days) => new Date(Date.now() + days * DAY).toISOString(), long = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const row = (name, more = {}) => ({ name, plan: 'Max 20x', email: null, active: name === 'a', addedAt: null, signedIn: true, accessEndsAt: at(0.2), signInEndsAt: at(27.5), ...more });
const LIVE = { verified: true, email: null, masked: 'person a', plan: 'Max 20x', slot: 'a', current: 'a', problem: null, accessEndsAt: at(0.2), signInEndsAt: at(20.5) };
async function page(more = {}, { live = LIVE, rows = [row('a'), row('b')] } = {}) {
  const { accountsPage } = await import('../public/accounts.js');
  const h = harness({ 'GET /api/accounts': rows, 'GET /api/accounts/live': live, 'GET /api/accounts/sessions': { panes: [] }, 'POST /api/accounts/login': { id: ID, url: 'https://claude.example/x' }, ...more }); await accountsPage(h); return h;
}
const add = async (h, name = 'c') => { h.$('accName').value = name; await h.click(h.buttons('Add account')[0]); h.$('accCode').value = 'made-up-code'; };
const again = async (h, name) => { await h.click(h.$(`accAgain-${name}`)); h.$('accCode').value = 'made-up-code'; };
const save = (h) => h.click(h.buttons('Save account')[0]);

test('ACS-T56 §1 the tick is off, and it is there only inside the steps', async () => {
  const h = await page(); assert.equal(h.has('accUseNow'), false, 'no tick before a press'); await add(h); assert.equal(h.$('accUseNow')?.checked, false, 'Add account'); assert.match(h.text('accUseNowLine'), /^Use now: switch this machine to this account$/);
  await again(h, 'b'); assert.equal(h.$('accUseNow')?.checked, false, 'a row that is not live'); assert.equal(h.text('accUseNowLine'), 'Use now: switch this machine to b'); assert.equal(h.doc.querySelectorAll('input').filter((i) => i.getAttribute('id') === 'accUseNow').length, 1);
  await again(h, 'a'); assert.equal(h.has('accUseNow'), false, 'the live row');
});

test('ACS-T56 §2 tick off: saved and nothing else; tick on: live', async () => {
  for (const tick of [false, true]) {
    const r = await page({ [`POST ${CODE}`]: { name: 'b', ...(tick ? { use: { done: true, kept: null } } : {}) } }); await again(r, 'b'); if (tick) r.$('accUseNow').checked = true; await save(r);
    assert.deepEqual(r.posts().slice(1), [[CODE, { code: 'made-up-code', ...(tick ? { useNow: true } : {}) }]]); assert.equal(r.text('accNote'), tick ? 'Live now: b' : 'Saved b.');
    const n = await page({ [`POST ${CODE}`]: { name: 'c' }, 'POST /api/accounts/c/use': { name: 'c', live: { ...LIVE, masked: 'person c' }, problem: null } }); await add(n); if (tick) n.$('accUseNow').checked = true; await save(n);
    assert.deepEqual(n.posts().map(([p]) => p), ['/api/accounts/login', CODE, ...(tick ? ['/api/accounts/c/use'] : [])]);
  }
});

test('ACS-T56 §3 the choice stays after a refusal; the next start is off again', async () => {
  for (const tick of [false, true]) {
    const h = await page({ [`POST ${CODE}`]: new Seq(refusal('another account', 'wrong_account', 'F'), { name: 'b', ...(tick ? { use: { done: true, kept: null } } : {}) }) }); await again(h, 'b'); h.$('accUseNow').checked = tick; await save(h); assert.equal(h.$('accUseNow').checked, tick);
    await h.click(h.$('accReplace')); assert.deepEqual(h.posts().at(-1), [CODE, { code: 'made-up-code', replace: true, ...(tick ? { useNow: true } : {}) }]);
  }
  const h = await page(); await again(h, 'b'); h.$('accUseNow').checked = true; await add(h); assert.equal(h.$('accUseNow').checked, false, 'Add account after a ticked row'); h.$('accUseNow').checked = true; await again(h, 'b'); assert.equal(h.$('accUseNow').checked, false, 'a row after a ticked Add account');
});

test('ACS-T56 §4 link, code field, tick, Save account; the line wraps the tick', async () => {
  for (const start of [(h) => add(h), (h) => again(h, 'b')]) {
    const h = await page(); await start(h); const all = h.doc.querySelectorAll('a, input, button'), link = all.find((n) => n.textContent === 'Sign in to Claude'), places = [link, h.$('accCode'), h.$('accUseNow'), h.buttons('Save account')[0]].map((n) => all.indexOf(n));
    assert.ok(places.every((n, i) => n >= 0 && (i === 0 || n > places[i - 1])), places.join()); assert.ok(h.$('accUseNowLine').contains(h.$('accUseNow'))); assert.equal(h.$('accUseNowLine').tagName.toLowerCase(), 'label');
  }
});

test('ACS-T56 §5 each row says when its sign-in ends; the live row reads the live file; a kept copy and an empty name say nothing', async () => {
  const h = await page({}, { rows: [row('a'), row('b'), row('before-desk-7'), row('c', { signedIn: false })] }); assert.equal(h.text('accEnds-b'), `Sign-in ends ${long(row('b').signInEndsAt)}`); assert.equal(h.text('accEnds-a'), `Sign-in ends ${long(LIVE.signInEndsAt)}`); assert.equal(h.has('accEnds-before-desk-7'), false); assert.equal(h.has('accEnds-c'), false);
  const old = await page({}, { rows: [row('a'), row('b', { accessEndsAt: null, signInEndsAt: null })] }); assert.equal(old.text('accEnds-b'), 'End of sign-in not known');
});

test('ACS-T56 §6 the words of each case', () => {
  const { rowLine, dayWords, WARN_DAYS } = ENDS; assert.equal(typeof rowLine, 'function', 'public/accounts-ends.js'); assert.equal(WARN_DAYS, 10); const now = Date.parse('2027-01-01T12:00:00Z'), on = (d, h = 0) => new Date(now + d * DAY + h * 3_600_000).toISOString(); assert.equal(dayWords('2027-01-28T12:00:00.000Z', 'UTC'), '28 January 2027');
  const line = (end, access = on(0, 5), more = {}) => rowLine({ signedIn: true, accessEndsAt: access, signInEndsAt: end }, { now, ...more }), D = (d) => dayWords(on(d));
  assert.equal(line(on(27)), `Sign-in ends ${D(27)}`); assert.equal(line(on(11)), `Sign-in ends ${D(11)}`); assert.equal(line(null), 'End of sign-in not known');
  assert.equal(line(on(10)), `Sign-in ends ${D(10)}, 10 days left. Sign in again before then.`); assert.equal(line(on(0, 3)), `Sign-in ends ${dayWords(on(0, 3))}, 1 day left. Sign in again before then.`);
  assert.equal(line(on(27), on(0, -1)), `Sign-in ends ${D(27)}. Sign in again before a handover.`); assert.equal(line(on(5), on(0, -1)), `Sign-in ends ${D(5)}. Sign in again before a handover.`); assert.equal(line(on(-1), on(-2)), 'Not ready. Press Sign in again.');
  assert.equal(line(on(27), on(0, -1), { live: true }), `Sign-in ends ${D(27)}`, 'Claude renews the live one by itself'); assert.equal(rowLine({ signedIn: false, accessEndsAt: null, signInEndsAt: null }, { now }), null);
  for (const f of ['accounts.js', 'accounts-ends.js']) assert.doesNotMatch(readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8'), /can be renewed/i, f); // 2027-01-01 (T-0431 part B): "Ready until", "Renewing now" and "Next try at" are words of ACS-T66 now; only the promise that Claude can renew a saved sign-in stays out
});

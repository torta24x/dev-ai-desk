// ACS-T66 [sev:high] Dev Desk T-0431 part B: the second line of each row of the accounts page says what the renewal does, in the words of C7.
// Owner words (2027-01-01, verbatim): signing the second account in again a few hours before every switch "will not be ideally a good idea. So I want a better fix for that."
// §1 each state of row.renew gives its line: ready, ready with 10 days or less, renewing, retry and rest, stopped or ended, off (the line of part A), the live row.
// §2 the same words on the page itself, from GET /api/accounts, and a row with no renew block reads as off.
// Mutants that turn it red: the 10-day line for ready with 11 days (§1); the live row says "Ready until" (§1); the words of part A for a state that is not off (§1).
import './helpers/no-real-home.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { harness } from './helpers/accounts-page-harness.mjs';

const ENDS = await import('../public/accounts-ends.js').catch(() => ({}));
const DAY = 86_400_000, now = Date.parse('2027-01-01T12:00:00Z'), on = (d, h = 0) => new Date(now + d * DAY + h * 3_600_000).toISOString();
const renew = (state, more = {}) => ({ state, lastOkAt: on(0, -2), nextAt: null, reason: null, ...more });
const row = (r, more = {}) => ({ name: 'b', signedIn: true, accessEndsAt: on(0, 5), signInEndsAt: on(27), renew: r, ...more });

test('ACS-T66 §1 the second line of a row, for each state', () => {
  const { rowLine, dayWords } = ENDS; assert.equal(typeof rowLine, 'function'); const D = (d) => dayWords(on(d)), line = (a, more = {}) => rowLine(a, { now, ...more });
  assert.equal(line(row(renew('ready'))), `Ready until ${D(27)}`); assert.equal(line(row(renew('ready'), { signInEndsAt: on(11) })), `Ready until ${D(11)}`);
  assert.equal(line(row(renew('ready'), { signInEndsAt: on(10) })), `Ready until ${D(10)}. Sign in again before then.`); assert.equal(line(row(renew('ready'), { signInEndsAt: on(3) })), `Ready until ${D(3)}. Sign in again before then.`);
  assert.equal(line(row(renew('ready'), { accessEndsAt: on(0, -1) })), `Ready until ${D(27)}`, 'the short part over is what the renewal is for');
  assert.equal(line(row(renew('renewing'))), 'Renewing now');
  for (const state of ['retry', 'rest']) assert.match(line(row(renew(state, { nextAt: on(0, 1), reason: 'unchanged' }))), /^Not ready yet\. Next try at \S.*\.$/, state);
  assert.equal(line(row(renew('stopped', { reason: 'failed' }))), 'Not ready. Press Sign in again.'); assert.equal(line(row(renew('stopped', { reason: 'other_account' }))), 'Not ready. Press Sign in again.');
  for (const state of ['ready', 'stopped']) assert.equal(line(row(renew(state), { signInEndsAt: on(-1) })), 'Not ready. Press Sign in again.', `ended, ${state}`);
  assert.equal(line(row(renew('off'))), `Sign-in ends ${D(27)}`); assert.equal(line(row(renew('off'), { accessEndsAt: on(0, -1) })), `Sign-in ends ${D(27)}. Sign in again before a handover.`);
  assert.equal(line(row(undefined)), `Sign-in ends ${D(27)}`, 'no renew block: as off');
  for (const state of ['ready', 'renewing', 'retry', 'stopped', 'off']) assert.equal(line(row(renew(state)), { live: true }), `Sign-in ends ${D(27)}`, `the live row, ${state}`);
  assert.equal(rowLine({ signedIn: false, accessEndsAt: null, signInEndsAt: null, renew: renew('ready') }, { now }), null, 'not signed in: no line');
});

test('ACS-T66 §2 the page shows the line under each row', async () => {
  const { accountsPage } = await import('../public/accounts.js'); const D = (d) => ENDS.dayWords(new Date(Date.now() + d * DAY).toISOString()), at = (d) => new Date(Date.now() + d * DAY).toISOString();
  const rows = [{ name: 'a', plan: 'Max 20x', email: null, active: true, addedAt: null, signedIn: true, accessEndsAt: at(0.2), signInEndsAt: at(20), renew: renew('off') }, { name: 'b', plan: 'Max 20x', email: null, active: false, addedAt: null, signedIn: true, accessEndsAt: at(0.2), signInEndsAt: at(27.5), renew: renew('ready') },
    { name: 'c', plan: 'Max 20x', email: null, active: false, addedAt: null, signedIn: true, accessEndsAt: at(0.2), signInEndsAt: at(5), renew: renew('renewing') }, { name: 'd', plan: 'Max 20x', email: null, active: false, addedAt: null, signedIn: true, accessEndsAt: at(0.2), signInEndsAt: at(27.5), renew: renew('stopped', { reason: 'failed' }) }];
  const live = { verified: true, email: null, masked: 'person a', plan: 'Max 20x', slot: 'a', current: 'a', problem: null, accessEndsAt: at(0.2), signInEndsAt: at(20) };
  const h = harness({ 'GET /api/accounts': rows, 'GET /api/accounts/live': live, 'GET /api/accounts/sessions': { panes: [] } }); await accountsPage(h);
  assert.equal(h.text('accEnds-a'), `Sign-in ends ${D(20)}`); assert.equal(h.text('accEnds-b'), `Ready until ${D(27.5)}`); assert.equal(h.text('accEnds-c'), 'Renewing now'); assert.equal(h.text('accEnds-d'), 'Not ready. Press Sign in again.');
});

// MYT-T2 [sev:high] Dev Desk T-0429: which group a moment belongs to, and Other (src/time-calc.mjs groupOf(), minutes()); worked examples E2 and E13.
// Owner words (2027-01-01, verbatim): "this is my time, not the time of agents. So how much of time I've spent talking to Claude, managing Claude, answering questions on Artifact, that all need to be counted"
// MYT-T2 s1 E2: two repos, A 12, B 5, total 17. s2 E13: order ticket, then the ticket's repo, then session, then repo; no match = Other with its repo part.
// MYT-T2 s3 key() joins spellings. s4 parts add up to their row and rows plus Other to the total, in whole ms (odd seconds). s5 kind name matches nothing.
// Mutants: order session before ticket; key() without the dash; Other dropped from the total; parts rounded to minutes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupOf, minutes } from '../src/time-calc.mjs';
import { A, B, C, DAY, addsUp, at, groupMs, mom, ms, partSum, settings } from './fixtures/my-time/make.mjs';

const run = (moments, groups, ticketRepo = {}, s = {}) => minutes({ day: DAY, now: at('23:00'), moments, manual: [], groups, settings: settings(s), ticketRepo });

test('MYT-T2 s1 E2: alpha, beta, alpha, alpha: A 12, B 5, total 17', () => {
  const r = run([['10:00', 'alpha'], ['10:05', 'beta'], ['10:10', 'alpha'], ['10:15', 'alpha']].map(([h, repo]) => mom({ at: at(h), repo })), [A, B]);
  assert.equal(groupMs(r, A), ms(12)); assert.equal(groupMs(r, B), ms(5)); assert.equal(r.totalMs, ms(17)); assert.equal(r.other.ms, 0); assert.ok(addsUp(r));
});
test('MYT-T2 s2 E13: ticket through its repo to B, session to C, repo gamma to Other with a repo part', () => {
  const lead = { kind: 'session', name: 'lead' }; const CC = { ...C, members: [lead] };
  const r = run([mom({ at: at('10:00'), ticket: 'T-0001', session: 'lead', repo: null }), mom({ at: at('10:05'), session: 'lead', repo: 'alpha' }), mom({ at: at('10:08'), repo: 'gamma' })], [A, B, CC], { 'T-0001': 'beta' });
  assert.equal(groupMs(r, B), ms(2), 'the ticket typed in lead goes by its repo, not by the session'); assert.equal(groupMs(r, CC), ms(5), 'a session member beats the repo alpha'); assert.equal(groupMs(r, A), 0);
  assert.equal(r.other.ms, ms(3)); assert.deepEqual(r.other.parts.map((p) => [p.kind, p.name, p.ms]), [['repo', 'gamma', ms(3)]]); assert.equal(r.totalMs, ms(10)); assert.ok(addsUp(r));
});
test('MYT-T2 s2b the order: a ticket member first, then the ticket repo, then session, then repo', () => {
  const D = { id: 'g0000000d', name: 'Group D', limitMin: 0, members: [{ kind: 'ticket', name: 'T-0002' }] }; const S = { id: 'g0000000e', name: 'Group S', limitMin: 0, members: [{ kind: 'session', name: 'lead' }] };
  const pick = (m, groups, tr = {}) => groupOf(m, { groups, ticketRepo: tr });
  assert.equal(pick(mom({ ticket: 'T-0002', session: 'lead', repo: 'alpha' }), [A, S, D]), D.id, 'ticket member wins over session and repo');
  assert.equal(pick(mom({ ticket: 'T-0001', session: 'lead', repo: 'alpha' }), [A, B, S], { 'T-0001': 'beta' }), B.id, 'the ticket repo wins over session and repo');
  assert.equal(pick(mom({ session: 'lead', repo: 'alpha' }), [A, S]), S.id, 'session wins over repo'); assert.equal(pick(mom({ repo: 'alpha' }), [A, S]), A.id);
  assert.equal(pick(mom({ repo: 'nowhere' }), [A, S]), null, 'no match = Other (null)');
});
test('MYT-T2 s3 key() joins spellings: Beta App, beta_app and beta-app are one repo', () => {
  const G = { id: 'g0000000f', name: 'Group G', limitMin: 0, members: [{ kind: 'repo', name: 'Beta App' }] };
  for (const repo of ['beta_app', 'beta-app', 'BETA APP', 'betaapp']) assert.equal(groupOf(mom({ repo }), { groups: [G], ticketRepo: {} }), G.id, repo);
  assert.equal(groupOf(mom({ repo: 'beta apps' }), { groups: [G], ticketRepo: {} }), null);
});
test('MYT-T2 s4 parts add up to their row and rows plus Other to the total, in whole ms, with odd seconds', () => {
  const list = [['10:00:07', 'alpha', null], ['10:03:41', 'beta', 'T-0001'], ['10:07:13', 'alpha', null], ['10:09:59', 'gamma', null], ['10:14:02', 'tools', null], ['10:30:11', 'alpha', null]];
  const r = run(list.map(([h, repo, ticket]) => mom({ at: at(h), repo, ticket })), [A, B, C], { 'T-0001': 'beta' });
  assert.ok(addsUp(r), JSON.stringify(r.groups.map((g) => [g.ms, partSum(g)]))); for (const g of [...r.groups, r.other]) for (const p of g.parts) assert.ok(Number.isInteger(p.ms) && p.ms >= 0 && p.n >= 1 && p.first <= p.last, JSON.stringify(p));
  assert.ok(r.groups.some((g) => g.ms % 60000 !== 0), 'the test really holds odd seconds'); assert.ok(r.other.ms > 0);
});
test('MYT-T2 s5 a member of kind name matches nothing: that time is counted by hand only', () => {
  const N = { id: 'g0000000g', name: 'Group N', limitMin: 0, members: [{ kind: 'name', name: 'alpha' }] };
  const r = run([mom({ at: at('10:00'), repo: 'alpha' })], [N]); assert.equal(groupMs(r, N), 0); assert.equal(r.other.ms, ms(2));
});

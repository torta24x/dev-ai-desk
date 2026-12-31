// GHS-T1 [sev:high] Dev Desk T-0406: the rules of the GitHub board sync, without GitHub.
// Owner words (2026-12-31, verbatim): "Q1: torta24x / Q2: AC_ERP, dev-desk, jobdesk, my_llm, maple-erp, Also future repos as wel / Q3: A / Q4: A / Q5: B"
// GHS-T1 s1 which repos: the named ones, and every one made after the start; no old one, no fork, no archived one. s2 what text goes out: title, key and acceptance; a public repo gets no acceptance; secrets are masked, no name is called.
// GHS-T1 s3 the state of a card, with a closed issue. s4 who changed what: one side, both sides, the same value, nothing. s5 a state that the desk does not know goes out as Inbox and comes back as nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
const R = await import('../src/gh-sync-rules.mjs').catch((e) => ({ missing: e.message }));
const T = { key: 'T-0009', name: 'A name', status: 'ready', acceptance: 'All green. Ask @someone.', prompt: 'private prompt', ownerWords: 'private words', agent: 'desk1', priority: 'high', repo: 'one' };

test('GHS-T1 s1 which repos', () => {
  assert.equal(R.missing, undefined); const repo = (name, more = {}) => ({ name: `ann/${name}`, private: true, archived: false, fork: false, issues: true, at: '2026-01-01T00:00:00Z', ...more });
  const list = [repo('one'), repo('old'), repo('fresh', { at: '2027-01-05T00:00:00Z' }), repo('forked', { at: '2027-01-05T00:00:00Z', fork: true }), repo('shut', { at: '2027-01-05T00:00:00Z', archived: true }), repo('mute', { at: '2027-01-05T00:00:00Z', issues: false })];
  assert.deepEqual(R.chosen(list, { repos: ['ann/ONE'], newAfter: '2026-12-31T00:00:00Z' }).map((r) => r.name), ['ann/one', 'ann/fresh']);
  assert.deepEqual(R.chosen(list, { repos: ['ann/ONE'], notRepos: ['Ann/Fresh', 'ann/one'], newAfter: '2026-12-31T00:00:00Z' }), [], 'never beats named and new');
});
test('GHS-T1 s2 what goes out', () => {
  const body = R.bodyOf(T, { open: false }); assert.match(body, /T-0009/); assert.match(body, /All green\./); assert.doesNotMatch(body, /private prompt|private words|desk1|high/); assert.doesNotMatch(body, /@someone/, 'nobody is called'); assert.match(body, /<!-- desk:T-0009 -->/);
  const pub = R.bodyOf(T, { open: true }); assert.match(pub, /T-0009/); assert.doesNotMatch(pub, /All green/);
  const secret = `ghp_${'a1B2'.repeat(9)}`; assert.doesNotMatch(R.bodyOf({ ...T, acceptance: `token ${secret}` }, { open: false }), new RegExp(secret)); assert.doesNotMatch(R.titleOf({ ...T, name: `Use ${secret}` }), new RegExp(secret));
  assert.ok(R.titleOf({ ...T, name: 'x'.repeat(400) }).length <= 250); assert.equal(R.markOf(body), 'T-0009'); assert.equal(R.markOf('text'), null);
});
test('GHS-T1 s3 the state of a card', () => { const s = (status, closed = false) => R.stateOf({ status, closed }); assert.equal(s('Ready'), 'ready'); assert.equal(s('Waiting for owner'), 'waiting_owner'); assert.equal(s('Ready', true), 'done'); assert.equal(s('Duplicate', true), 'duplicate'); assert.equal(s('Done'), 'done'); assert.equal(s(null), null); assert.equal(s('Made up'), null); });
test('GHS-T1 s4 who changed what', () => {
  const base = { desk: { title: 'a', state: 'ready' }, gh: { title: 'a', state: 'ready' } }; const d = (desk, gh) => R.decide({ desk: { ...base.desk, ...desk }, gh: { ...base.gh, ...gh }, base });
  assert.deepEqual(d({}, {}), { toGh: {}, toDesk: {}, clash: [] }); assert.deepEqual(d({ title: 'b' }, {}), { toGh: { title: 'b' }, toDesk: {}, clash: [] }); assert.deepEqual(d({}, { state: 'review' }), { toGh: {}, toDesk: { state: 'review' }, clash: [] });
  assert.deepEqual(d({ title: 'b' }, { state: 'review' }), { toGh: { title: 'b' }, toDesk: { state: 'review' }, clash: [] }, 'different fields: both are kept'); assert.deepEqual(d({ title: 'b' }, { title: 'c' }), { toGh: { title: 'b' }, toDesk: {}, clash: [{ field: 'title', lost: 'c' }] }, 'the desk wins'); assert.deepEqual(d({ title: 'b' }, { title: 'b' }), { toGh: {}, toDesk: {}, clash: [] });
  const wait = { desk: { title: 'a', state: 'review' }, gh: { title: 'a', state: 'done' } }; assert.deepEqual(R.decide({ desk: wait.desk, gh: wait.gh, base: wait }), { toGh: {}, toDesk: {}, clash: [] }, 'a card that waits for the owner stays');
  assert.deepEqual(d({}, { state: null }), { toGh: { state: 'ready' }, toDesk: {}, clash: [] }, 'an empty card gets the state of the desk');
});
test('GHS-T1 s5 a state the desk no longer has', () => { assert.equal(R.deskSide({ ...T, status: 'backlog' }).state, 'inbox'); assert.equal(R.deskSide(T).title, 'A name'); });

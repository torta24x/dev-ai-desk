// BRN-T77 [sev:medium] Dev Desk T-0235: what a branch is about: its description from the board, and what is missing of its name and description.
// Owner words (2026-12-24, verbatim): "every feature branch need to have a slightly long form name where it describes what exactly the feature is. It can be 50 character, it can be 100 character also at max. And every feature branch should have a description ... available even when hover on the feature branch"
// BRN-T77 s1 which text: the branch's own entry in a map, the ticket of the branch, a ticket that its name names (only without a map); a value that is no text is ignored.
// BRN-T77 s2 one line of at most 300 characters. s3 missing: name (under 50 characters), description, both, null. s4 base and completed branches owe nothing. s5 no GitHub call; folders, tokens and, for a guest, emails are masked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { H, runsRig } from './brn-runs.mjs';
import { forViewer } from '../src/branches-api.mjs';

const LONG = 'feature/2026-12-20-harbour-ledger-lists-every-ship-t0901'; const SECOND = 'feature/2026-12-20-harbour-crane-plan-by-the-week-t0901'; const PLAIN = 'feature/2026-12-21-lamp-posts-count-their-own-hours-of-light'; const SHORT = 'work/lamps';
assert.ok([LONG, SECOND, PLAIN].every((x) => x.length >= 50) && SHORT.length < 50);
const ticket = (key, more = {}, fields = {}) => ({ key, name: `made-up ${key}`, category: 'Feature', branch: '', status: 'open', ...more, fields });
const about = async (t, tickets, names = [LONG]) => { const g = runsRig(t, { tickets }); for (const n of names) g.tip(n); await g.read(); const of = (n) => { const a = g.row(n).about; assert.ok(a, `${n} has about`); return a; }; return { g, of, text: of(names[0]).text }; };

test('BRN-T77 s1 the entry of the branch in a map comes first, whatever ticket has it', async (t) => {
  const { of } = await about(t, [ticket('T-0901', { branch: LONG }, { branchDescription: 'the text of the ticket' }), ticket('T-0950', {}, { branchDescriptions: { [LONG]: 'the text of this branch', [SECOND]: 'the text of the other' } })], [LONG, SECOND]); assert.deepEqual(of(LONG), { text: 'the text of this branch', missing: null }); assert.equal(of(SECOND).text, 'the text of the other');
});
test('BRN-T77 s1 then the ticket whose branch field is the branch, before the one its name names', async (t) => {
  assert.equal((await about(t, [ticket('T-0901', {}, { branchDescription: 'by the name' }), ticket('T-0950', { branch: LONG }, { branchDescription: 'by the branch field' })])).text, 'by the branch field');
  assert.equal((await about(t, [ticket('T-0901', {}, { branchDescription: 'by the name' }), ticket('T-0950', { branch: LONG }, {})])).text, 'by the name', 'the first that HAS a text');
});
test('BRN-T77 s1 a ticket with a map says nothing of a branch that is not in the map, when only the name names it', async (t) => {
  assert.equal((await about(t, [ticket('T-0901', {}, { branchDescription: 'about another branch', branchDescriptions: { [SECOND]: 'x' } })])).text, null); assert.equal((await about(t, [ticket('T-0901', { branch: LONG }, { branchDescription: 'its own', branchDescriptions: { [SECOND]: 'x' } })])).text, 'its own', 'the branch field is no guess');
});
test('BRN-T77 s1 values that are no text, and names of the language, are ignored', async (t) => {
  for (const bad of [7, null, {}, ['x'], true, '', '   ']) { const { text } = await about(t, [ticket('T-0950', {}, { branchDescriptions: { [LONG]: bad } }), ticket('T-0901', { branch: LONG }, { branchDescription: bad })]); assert.equal(text, null, JSON.stringify(bad)); }
  for (const map of [[], 'x', 7, null]) assert.equal((await about(t, [ticket('T-0901', { branch: LONG }, { branchDescriptions: map, branchDescription: 'still here' })])).text, 'still here', JSON.stringify(map)); const { of } = await about(t, [ticket('T-0950', {}, { branchDescriptions: { x: 'y' } })], ['constructor']); assert.equal(of('constructor').text, null); assert.equal((await about(t, [{ key: 'T-0901', branch: LONG }])).text, null, 'a ticket without fields');
});
test('BRN-T77 s1 a ticket of another project says nothing of the branch (T-0240)', async (t) => {
  const one = (repo) => [ticket('T-0901', { branch: LONG, repo }, { branchDescription: 'x' })]; const name = (await about(t, [])).g.p().name; assert.equal(typeof name, 'string'); assert.deepEqual([(await about(t, one('another'))).of(LONG), (await about(t, one(name.toUpperCase()))).text, (await about(t, one(null))).text], [{ text: null, missing: 'description' }, 'x', 'x']);
});
test('BRN-T77 s2 one line, no control characters, at most 300', async (t) => {
  const { text } = await about(t, [ticket('T-0901', { branch: LONG }, { branchDescription: `  first\nline\u0000‮\t of <b>it</b> ${'z'.repeat(500)}` })]); assert.ok(text.length <= 300 && text.length > 250, `${text.length}`); assert.match(text, /^first line/); assert.doesNotMatch(text, /[\u0000-\u001f‮]/); assert.ok(text.includes('<b>it</b>'), 'text stays text; the page shows it as text');
});
test('BRN-T77 s3 what is missing', async (t) => {
  const { of } = await about(t, [ticket('T-0950', {}, { branchDescriptions: { [LONG]: 'a', 'work/lit': 'b' } })], [LONG, PLAIN, SHORT, 'work/lit']); assert.deepEqual([of(LONG).missing, of(PLAIN).missing, of(SHORT).missing, of('work/lit').missing], [null, 'description', 'both', 'name']); assert.equal(of(PLAIN).text, null);
  const fifty = `feature/${'a'.repeat(42)}`; const under = `feature/${'b'.repeat(41)}`; assert.deepEqual([fifty.length, under.length], [50, 49]); const two = await about(t, [ticket('T-0950', {}, { branchDescriptions: { [fifty]: 'a', [under]: 'b' } })], [fifty, under]); assert.deepEqual([two.of(fifty).missing, two.of(under).missing], [null, 'name']);
});
test('BRN-T77 s4 a base branch and a completed one owe nothing; a text that is there is still sent, but for a base branch; merged and waiting still owes', async (t) => {
  const g = runsRig(t, { tickets: [ticket('T-0950', {}, { branchDescriptions: { 'work/done': 'what it was', main: 'the base' } })] }); g.squash(1, 'work/done', 3 * H); g.squash(2, 'work/bare', 3 * H); g.live = g.dev; g.squash(3, 'work/waits', 2 * H); await g.read(); await g.read(6 * 60_000); assert.deepEqual([g.row('work/done').complete, g.row('work/waits').complete], [true, false]);
  assert.deepEqual([g.row('work/done').about, g.row('work/bare').about, g.row('work/waits').about], [{ text: 'what it was', missing: null }, { text: null, missing: null }, { text: null, missing: 'both' }]); assert.deepEqual(g.row('main').about, { text: null, missing: null }, 'T-0240: a base branch takes no text of a ticket, for each project has one of this name'); for (const r of g.p().done) assert.ok('about' in r, r.branch);
});
test('BRN-T77 s5 no call of gh for it; folders and tokens are masked for all, emails for a guest', async (t) => {
  const count = async (tickets) => { const { g } = await about(t, tickets); return g.calls.length; }; const token = `gh${'p'}_abcdefghij`; const secret = `see /home/someone/x and ${token} of person@example.com`; const list = [ticket('T-0901', { branch: LONG }, { branchDescription: secret })]; assert.equal(await count(list), await count([]));
  const { g, text } = await about(t, list); assert.equal(typeof text, 'string'); const v = structuredClone(g.b.view()); v.repos[0].private = false; const at = (viewer) => forViewer(v, viewer).repos[0].rows.find((r) => r.branch === LONG).about; const owner = at({ publicMode: true, isOwner: true }), guest = at({ publicMode: true, isOwner: false, ownersOnly: true }); assert.equal(owner.text, 'see [path] and [token] of person@example.com'); assert.equal(guest.text, 'see [path] and [token] of [email]'); assert.equal(guest.missing, null);
});

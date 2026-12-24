// BAB-T1 [sev:medium] Dev Desk T-0240: what a list says about a branch name, and when it says nothing (public/branch-about.js).
// Owner words (2026-12-24, verbatim): "every feature branch need to have a slightly long form name where it describes what exactly the feature is. It can be 50 character, it can be 100 character also at max. And every feature branch should have a description ... available even when hover on the feature branch"
// BAB-T1 §1 which text comes first: the branch's own key in a map, the ticket of the branch, a ticket the name names (only without a map).
// BAB-T1 §2 one line of at most 300 code points. §3 what is missing: name (under 50), description, both, null.
// BAB-T1 §4 base names, HEAD, empty, "-" and prose: no card. §5 done and repeat tickets clear the sign, one open one keeps it; a text is still sent.
// BAB-T1 §9 a ticket and a branch of two projects that are both known have nothing to do with each other.
// BAB-T1 §6 the names inside a ticket's Branch field. §7 the mask is the one of the Branches page. §8 an empty or wrong board: null, no error.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { forViewer } from '../src/branches-api.mjs';
import { STATUSES } from '../src/store.mjs';

let M = null, why = ''; try { M = await import('../public/branch-about.js'); } catch (e) { why = e.message; }
const it = (name, fn) => test(`BAB-T1 ${name}`, () => { assert.ok(M, `public/branch-about.js loads: ${why}`); return fn(M); });
const LONG = 'feature/2026-12-20-harbour-ledger-lists-every-ship-t0901', SECOND = 'feature/2026-12-20-harbour-crane-plan-by-the-week-t0901', PLAIN = 'feature/2026-12-21-lamp-posts-count-their-own-hours-of-light', SHORT = 'work/lamps';
assert.ok([LONG, SECOND, PLAIN].every((x) => x.length >= 50) && SHORT.length < 50);
const ticket = (key, more = {}, fields = {}) => ({ key, name: `made-up ${key}`, category: 'Feature', branch: '', status: 'building', ...more, fields });
const map = (o) => ticket('T-0950', {}, { branchDescriptions: o });

it('the module loads with no document, and has the names of the contract', (m) => {
  assert.equal(typeof globalThis.document, 'undefined'); assert.deepEqual([m.ABOUT_MAX, m.NAME_MIN, m.NAMELESS], [300, 50, 'name or description missing']);
  for (const f of ['cleanText', 'ticketIndex', 'namedIn', 'aboutOf', 'isBase', 'branchNames', 'aboutFor', 'maskAbout', 'markAbout', 'mountBranchAbout']) assert.equal(typeof m[f], 'function', f);
});
it('§1 the own key in a map wins, and two branches of one ticket have their own texts', (m) => {
  const list = [ticket('T-0901', { branch: `${LONG}, ${SECOND}` }, { branchDescription: 'the text of the ticket' }), map({ [LONG]: 'the ledger', [SECOND]: 'the cranes' })];
  assert.deepEqual([m.aboutFor(LONG, list), m.aboutFor(SECOND, list)], [{ text: 'the ledger', missing: null }, { text: 'the cranes', missing: null }]);
});
it('§1 then the ticket whose branch field holds the name (space, comma, plus), before the ticket the name names', (m) => {
  const named = ticket('T-0901', {}, { branchDescription: 'by the name' });
  for (const branch of [LONG, `work/x ${LONG}`, `work/x,${LONG}`, `work/x + ${LONG}`]) assert.equal(m.aboutFor(LONG, [named, ticket('T-0950', { branch }, { branchDescription: 'by the branch field' })]).text, 'by the branch field', branch);
  assert.equal(m.aboutFor(LONG, [named, ticket('T-0950', { branch: LONG })]).text, 'by the name', 'the first that has a text');
});
it('§1 a ticket that is only named, and has a map, says nothing of another branch', (m) => {
  const f = { branchDescription: 'about another branch', branchDescriptions: { [SECOND]: 'x' } };
  assert.equal(m.aboutFor(LONG, [ticket('T-0901', {}, f)]).text, null); assert.equal(m.aboutFor(LONG, [ticket('T-0901', { branch: LONG }, f)]).text, 'about another branch');
});
it('§1 a value that is no text is ignored', (m) => {
  for (const bad of [7, null, {}, ['x'], true, '', '  \n ']) assert.equal(m.aboutFor(LONG, [map({ [LONG]: bad }), ticket('T-0901', {}, { branchDescription: bad })]).text, null, JSON.stringify(bad));
  assert.equal(m.aboutFor('feature/constructor-of-a-very-long-name-for-nobody-at-all', [map({ x: 'y' })]).text, null);
});
it('§1 T-numbers in a name: t0901, t-0901, three figures, in any place; not inside a word', (m) => {
  const list = [ticket('T-0901', {}, { branchDescription: 'nine' }), ticket('T-0090', {}, { branchDescription: 'ninety' })]; const keys = (b) => m.namedIn(b, m.ticketIndex(list)).map((t) => t.key);
  assert.deepEqual([keys('work/t0901-x'), keys('work/T-0901'), keys('t090_x'), keys('work/t0901-t0090'), keys('work/xt0901'), keys('work/t09011')], [['T-0901'], ['T-0901'], ['T-0090'], ['T-0901', 'T-0090'], [], []]);
});
it('§1 an index is taken as it is', (m) => { const ix = m.ticketIndex([map({ [LONG]: 'a' })]); assert.equal(m.ticketIndex(ix), ix); assert.equal(m.aboutOf(LONG, ix).text, 'a'); });
it('§2 one line, no control or bidi marks, cut at 300 code points', (m) => {
  const { text } = m.aboutFor(LONG, [map({ [LONG]: `  first\nline\u0000‮\tof <b>it</b> ${'\u{1F6A2}'.repeat(400)}` })]);
  assert.match(text, /^first line of <b>it<\/b> /); assert.equal([...text].length, 300); assert.ok(!/[\u0000-\u001f‮]/.test(text)); assert.ok(!text.includes('�') && /\u{1F6A2}$/u.test(text), 'no half sign at the end');
  assert.equal([...m.cleanText('x'.repeat(500))].length, 200, 'cleanText keeps its own default');
});
it('§3 name, description, both, none; the edge is 50', (m) => {
  const fifty = `feature/${'a'.repeat(42)}`, under = `feature/${'b'.repeat(41)}`; assert.deepEqual([fifty.length, under.length], [50, 49]); const list = [map({ [LONG]: 'a', [fifty]: 'a', [under]: 'a' })];
  assert.deepEqual([LONG, PLAIN, SHORT, fifty, under].map((b) => m.aboutFor(b, list).missing), [null, 'description', 'both', null, 'name']); assert.deepEqual(m.aboutFor(SHORT, list), { text: null, missing: 'both' });
  assert.equal(m.aboutOf(SHORT, list).missing, 'both'); assert.equal(m.aboutOf(SHORT, list, false).missing, null);
});
it('§4 no card for a base branch, HEAD, nothing, a dash or prose', (m) => {
  const list = [map({ [LONG]: 'a' })]; for (const b of ['main', 'master', 'dev', 'develop', 'trunk', 'HEAD', ` dev `, '', '   ', '-', null, undefined, 7, {}, 'two words', `${LONG} and more`]) assert.equal(m.aboutFor(b, list), null, JSON.stringify(b));
  for (const b of ['dev', 'main', 'master']) for (const list2 of [[map({ [b]: 'x' })], [ticket('T-0901', { branch: `${b} ${LONG}` }, { branchDescription: 'x' })]]) { assert.equal(m.aboutFor(b, list2), null, `${b}: many projects have this name, so the text of one ticket is not about it`); assert.deepEqual(m.aboutOf(b, list2), { text: null, missing: null }); } assert.deepEqual(m.aboutFor(`  ${LONG} `, list), { text: 'a', missing: null }, 'trimmed');
  assert.deepEqual(['dev', 'HEAD', 'dev2', 'work/dev', 'Dev', ''].map((b) => Boolean(m.isBase(b))), [true, true, false, false, false, false]);
});
it('§4 a name that the config calls a base is one too', (m) => {
  const list = [ticket('T-0901', { branch: 'integration' }, { branchDescription: 'x' })]; assert.equal(m.aboutFor('integration', list).text, 'x'); assert.equal(m.aboutFor('integration', list, null, ['integration']), null); assert.deepEqual([m.isBase('integration', ['integration']), m.isBase('dev', ['integration'])], [true, true]);
});
it('§9 a ticket of another project says nothing of a branch, whatever way it holds it; the names of a project are written in many ways', (m) => {
  const ways = { 'the number in the name': [ticket('T-0150', { repo: 'AC_ERP' }, { branchDescription: 'x' })], 'the branch field': [ticket('T-0950', { repo: 'AC_ERP', branch: 'work/t150-play' }, { branchDescription: 'x' })], 'a map': [ticket('T-0950', { repo: 'AC_ERP' }, { branchDescriptions: { 'work/t150-play': 'x' } })] };
  for (const [what, list] of Object.entries(ways)) {
    assert.deepEqual(m.aboutFor('work/t150-play', list, 'my_llm'), { text: null, missing: 'both' }, what); for (const same of ['AC_ERP', 'ac-erp', 'AC ERP', '/made/up/AC_ERP/', 'someone/ac-erp', 'personal-AC_ERP', null, undefined, '', '  ']) assert.equal(m.aboutFor('work/t150-play', list, same).text, 'x', `${what}: ${same}`);
    assert.equal(m.aboutFor('work/t150-play', list.map((t) => ({ ...t, repo: null })), 'my_llm').text, 'x', `${what}: a ticket with no project, as before`); assert.equal(m.aboutOf('work/t150-play', list, true, ['Harbour', 'example/AC-ERP']).text, 'x', 'one of the names of a project is enough');
  }
  const two = [ticket('T-0150', { repo: 'AC_ERP' }, { branchDescription: 'theirs', branchDescriptions: { [LONG]: 'theirs' } }), ticket('T-0951', { repo: 'my_llm', branch: LONG }, { branchDescription: 'ours', branchDescriptions: { [LONG]: 'our own key' } })]; assert.equal(m.aboutFor(LONG, two, 'my_llm').text, 'our own key'); assert.equal(m.aboutFor(LONG, two, 'AC_ERP').text, 'theirs');
  assert.equal(m.aboutFor(SHORT, [ticket('T-0960', { branch: SHORT, status: 'done', repo: 'AC_ERP' })], 'my_llm').missing, 'both', 'nor does its done state clear the sign');
});
it('§5 every ticket of the branch is done or a repeat: no sign; no text either: no card', (m) => {
  assert.deepEqual(STATUSES.slice(-2).toSorted(), ['done', 'duplicate'], 'the two closed states of the board');
  for (const status of ['done', 'duplicate']) { assert.equal(m.aboutFor(SHORT, [ticket('T-0960', { branch: SHORT, status })]), null, status); assert.deepEqual(m.aboutFor(SHORT, [ticket('T-0960', { branch: SHORT, status }, { branchDescription: 'what it was' })]), { text: 'what it was', missing: null }, status); }
  assert.equal(m.aboutFor('work/t0901-lamps', [ticket('T-0901', { status: 'done' })]), null, 'held by the number in its name');
});
it('§5 one open ticket keeps the sign, whatever way it holds the branch; the owner of a map key is no holder', (m) => {
  const done = ticket('T-0960', { branch: SHORT, status: 'done' }); for (const status of STATUSES.slice(0, -2)) assert.equal(m.aboutFor(SHORT, [done, ticket('T-0961', { branch: SHORT, status })]).missing, 'both', status);
  assert.equal(m.aboutFor('work/t0901-lamps', [ticket('T-0901', { status: 'building' }), ticket('T-0960', { branch: 'work/t0901-lamps', status: 'done' })]).missing, 'both');
  assert.deepEqual(m.aboutFor(SHORT, [{ ...map({ [SHORT]: 'a' }), status: 'done' }]), { text: 'a', missing: 'name' }, 'no holder at all');
});
it('§6 the names inside a Branch field', (m) => {
  const cases = [['work/a', ['work/a']], ['work/a, work/b+work/c', ['work/a', 'work/b', 'work/c']], ['work/a  work/b', ['work/a', 'work/b']], ['dev', ['dev']], ['work/a + dev', ['work/a', 'dev']], ['lamps', []], ['-', []], ['', []], ['   ', []], [null, []], [undefined, []], [7, []], ['none (install, no repo)', []], ['work/a (old)', []], ['work/a: the ledger', []], ['work/a “b”', []]];
  for (const [v, want] of cases) assert.deepEqual([...m.branchNames(v)], want, JSON.stringify(v));
});
it('§7 the mask of a text is the mask of the Branches page', (m) => {
  const tokens = [`gh${'p'}_abcdefghij`, `github${'_pat'}_abcdefghij`, `sk-${'ant'}-abcdefghij`]; const texts = [`see /home/someone/x and ${tokens[0]} of person@example.com`, `${tokens[1]} (${tokens[2]}) in ~/notes and /tmp/a/b, not and/or`, 'https://example.test/home/page/x stays, /Users/someone/x goes', 'feature/home/page', 'plain words'];
  for (const text of texts) for (const guest of [false, true]) {
    const view = { repos: [{ name: 'alpha', private: false, rows: [{ branch: LONG, about: { text, missing: null } }] }] }; const want = forViewer(view, guest ? { publicMode: true, isOwner: false } : { isOwner: true }).repos[0].rows[0].about.text;
    assert.equal(m.maskAbout(text, guest), want, `${guest ? 'guest' : 'owner'}: ${text}`);
  }
  assert.ok(m.maskAbout(texts[0], true).includes('[email]') && m.maskAbout(texts[0], false).includes('person@example.com') && !m.maskAbout(texts[0], false).includes('someone/x'), 'the check itself is about something');
});
it('§8 an empty or wrong board: nothing to say, nothing thrown', (m) => {
  for (const board of [[], null, undefined, {}, 'x', 7]) assert.equal(m.aboutFor(LONG, board), null, JSON.stringify(board));
  for (const odd of [null, {}, 7, { key: 'T-0901' }, { key: 'T-0902', branch: 7, fields: null }, { key: 'T-0903', branch: LONG, fields: 'x' }, { key: 'T-0904', fields: { branchDescriptions: ['x'] } }]) assert.deepEqual(m.aboutFor(LONG, [odd]), { text: null, missing: 'description' }, JSON.stringify(odd));
});

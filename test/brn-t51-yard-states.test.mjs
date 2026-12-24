// BRN-T51 [sev:med] Dev Desk T-0208 3D view: how each state of a branch looks in the yard (public/branch-yard-plan.js, trackState).
// Owner words (2026-12-22, verbatim): "install /anotomy skill from gitub adn redo teh dev desk branxh as more 3d and more understndable after playwrie change have been done"; "use more meuted color for backround"
// BRN-T51 s1 every shape of the desk: its station, gate, lamp and tone. s2 half way when a person decides after a passed run. s3 a base branch has no carriage.
// BRN-T51 s4 the lens is the sign of the marker, whatever the label says ("changes asked for" is amber). s5 nothing that branch-progress.js does not say, over every row the desk can make. s6 the places in px.
// Changed 12-23 (T-0223, owner 09:25): "barnches that are merged to dev adn deokoyed on aws should show all green": a complete branch has no covers and no gaps on its track; one that waits for the deploy stands at Merged with no gate and no lamp; when the server could not be read it has the "?" of everything that is not read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NOW, SHAPES } from './brn-shapes.mjs';
import { everyBranch, NOW as EVERY_NOW, rowFor } from './brn-every.mjs';
import { markerOf, milestonesOf, sentenceOf } from '../public/branch-progress.js';

const { trackState, placesOf, AT } = await import('../public/branch-yard-plan.js');
const S = SHAPES(); const stateOf = (row) => trackState(row, NOW); const marks = (t) => t.marks.map((m) => `${m.id} ${m.kind}`);

// shape: x, gate, lamp, tone, marks
const LOOKS = {
  local: [.07, false, null, 'hi'], quiet: [.07, false, null, 'pale'], pushedOnly: [.29, true, 'amber', 'hi'], prOpen: [.29, true, 'amber', 'hi'], running: [.51, false, 'ring', 'hi'], red: [.51, true, 'red', 'hi'],
  mergedLive: [.92, false, 'green', 'hi'], mergedNotLive: [.75, false, null, 'hi'], mergedNoPr: [.92, false, 'green', 'hi'], shelfMerged: [.92, false, 'green', 'hi'], lampMerged: [.75, false, 'green', 'hi'],
  liveNotMerged: [.07, false, null, 'hi', ['live early']], closed: [.29, true, 'off', 'hi'], unread: [.07, false, 'ask', 'faint', ['pr unread', 'ci unread', 'merged unread', 'live unread']], bare: [.07, false, null, 'hi'],
};
for (const [name, [x, gate, lamp, tone, has = []]] of Object.entries(LOOKS)) test(`BRN-T51 s1 ${name}`, () => {
  const t = stateOf(S[name]); assert.equal(t.x, x); assert.equal(t.laid, x); assert.equal(Boolean(t.gate), gate); assert.equal(t.lamp, lamp); assert.equal(t.tone, tone); assert.deepEqual(marks(t), has); assert.equal(t.base, false); assert.equal(t.ends, name === 'closed');
});
test('BRN-T51 s2 passed, a person must decide: half way to Merged, behind a gate, with the word', () => {
  const t = stateOf({ ...S.green, pr: { number: 320 } }); assert.equal(t.x, .63); assert.equal(t.lamp, 'amber'); assert.equal(t.gate.x, .63); assert.equal(t.word, 'review'); assert.equal(t.between, true);
});
test('BRN-T51 s3 a base branch: no beam, no carriage, no gate and no lamp, also when it is not pushed and needs action', () => {
  for (const row of [S.trunk, S.plainTrunk]) { const t = stateOf(row); assert.deepEqual([t.base, t.x, t.laid, t.gate, t.lamp, t.word, t.marks], [true, null, 0, null, null, null, []]); }
  assert.equal(sentenceOf(S.trunk, NOW).group, 'action');
});
test('BRN-T51 s4 a reviewer asked for changes: amber, as the marker says', () => {
  const cell = (s, tone, word) => ({ s, tone, word, at: NOW, note: '' }); const row = { ...S.prOpen, cells: { ...S.prOpen.cells, ci: cell('cancelled', 'info', 'cancelled'), review: cell('changes', 'bad', 'changes') }, state: 'stuck' };
  assert.equal(sentenceOf(row, NOW).id, 'changes'); assert.equal(markerOf(row, NOW).sign, 'stuck'); const t = stateOf(row); assert.equal(t.lamp, 'amber'); assert.equal(t.word, 'answer review');
});
test('BRN-T51 s5 over every row that the desk can make, the yard says what the marker says', () => {
  const LAMP = { bad: 'red', stuck: 'amber', check: 'green', run: 'ring', closed: 'off' }; let n = 0;
  for (const [, facts, repo, read] of everyBranch()) {
    const row = rowFor(facts, repo, read); if (n++ % 7) continue; const t = trackState(row, EVERY_NOW); const mk = markerOf(row, EVERY_NOW); const m = milestonesOf(row, EVERY_NOW); const dark = sentenceOf(row, EVERY_NOW).tone === 'unknown';
    assert.equal(t.lamp, LAMP[mk.sign] ?? (mk.sign && dark ? 'ask' : null)); assert.equal(Boolean(t.gate), ['bad', 'stuck', 'closed'].includes(mk.sign)); assert.equal(t.word, mk.word); assert.equal(t.base, m.trunk);
    if (!m.trunk) { assert.ok(t.laid <= t.x); assert.equal(t.x, mk.between ? (AT[mk.at] + AT[mk.next]) / 2 : AT[mk.at]); assert.deepEqual(marks(t), m.list.filter((q) => ['early', 'skipped', 'unread'].includes(q.state)).map((q) => `${q.id} ${q.state}`)); }
  } assert.ok(n > 7000, String(n));
});
test('BRN-T51 s5 rows have one key when they look the same, and only then', () => {
  const all = [...Object.keys(LOOKS).map((k) => S[k]), { ...S.red, id: 'other', branch: 'work/other' }].map(stateOf); const look = ({ key, ...rest }) => JSON.stringify(rest);
  for (const a of all) for (const b of all) assert.equal(a.key === b.key, look(a) === look(b)); assert.equal(all.at(-1).key, stateOf(S.red).key);
});
test('BRN-T51 s6 the gate stands 12 px after the carriage, the lamp 22 after the gate, the word 16 after the lamp', () => {
  assert.deepEqual(placesOf(stateOf(S.red), 1000), { x: 510, laid: 540, gate: 552, lamp: 574, word: 599, end: 1000 }); assert.deepEqual(placesOf(stateOf(S.closed), 1000), { x: 290, laid: 320, gate: 332, lamp: 354, word: 379, end: 376 });
  const t = placesOf(stateOf(S.closed), 1000); const lamp = t.lamp + 9 + 0.4 * 7; /* half the head, and what it leans away */ assert.ok(t.end + 0.4 * 16 >= lamp + 12, 'the second buffer stop stands clear of the lamp');
  assert.deepEqual(placesOf(stateOf(S.local), 1000), { x: 70, laid: 100, gate: null, lamp: null, word: null, end: 1000 }); assert.deepEqual(placesOf(stateOf(S.trunk), 1000), { x: null, laid: 0, gate: null, lamp: null, word: null, end: 1000 });
});

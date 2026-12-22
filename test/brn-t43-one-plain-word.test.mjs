// BRN-T43 (T-0208, final check of clarity round 1) [sev:med] A word of the desk has one plain form, wherever it stands.
// Live case: the card on the circle said "Build: failed A3" while the sentence and the opened row said "failed at step A3".
// §1 the plain forms · §2 the Stages view and the window use the same function
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plainOf } from '../public/branch-lanes.js';
import { plainWord } from '../public/branch-graph.js';

test('§1 raw words become plain ones, other words stay', () => {
  const want = { 'failed A3': 'failed at step A3', '5 unpushed': '5 not pushed', red: 'failed', green: 'passed', live: 'in use', 'older sha': 'older commit', '8 commits': '8 commits', '#320': '#320', 'failed twice today': 'failed twice today', constructor: 'constructor' };
  for (const [raw, plain] of Object.entries(want)) assert.equal(plainWord(raw), plain, raw);
  assert.equal(plainWord(null), '');
});
test('§2 one function for both', () => assert.equal(plainOf, plainWord));

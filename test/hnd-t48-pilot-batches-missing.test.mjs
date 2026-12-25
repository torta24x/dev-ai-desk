// HND-T48 (T-0247) [sev:high] One quiet session goes first, the rest in small groups, and nobody is lost on the way. (plan T37, T38, T40)
// §1 the pilot has the fewest agents and is none of the last ones · §2 empty list, one session · §3 groups: size, order, nobody lost or twice
// §4 a session that is not back is named, by its conversation and not by the name of its window · §5 changed, new and lost skill files are named, equal = nothing
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { U } from './fixtures/handover/resume-box.mjs';
import { batches, checker, pilot } from './fixtures/handover/resume-names.mjs';

const agents = (n) => Array.from({ length: n }, (_, i) => ({ id: `a${i}`, description: 'x', running: true }));
const s = (name, n, k = 0) => ({ name, sessionId: U(n), why: null, argsHidden: false, args: [], cwd: '/x', agents: agents(k), children: [] });
const names = (list) => list.map((x) => (typeof x === 'string' ? x : x.name)); const LIST = [s('alder', 1, 4), s('birch', 2, 2), s('cedar', 3, 0), s('dogwood', 4, 1), s('elm', 5, 3)];

test('HND-T48 §1 the pilot: fewest agents, never one of the last ones', () => {
  assert.equal(pilot(LIST, []).name, 'cedar'); assert.equal(pilot(LIST, ['cedar']).name, 'dogwood'); assert.equal(pilot(LIST, ['dogwood', 'cedar', 'not-there']).name, 'birch');
  assert.equal(pilot([...LIST].reverse(), ['cedar']).name, 'dogwood', 'the order of the list does not matter');
});
test('HND-T48 §1 choosing does not change the list', () => { const before = JSON.stringify(LIST); pilot(LIST, ['cedar']); batches(LIST, 2); assert.equal(JSON.stringify(LIST), before); });
test('HND-T48 §2 an empty list has no pilot and no group; one session is its own pilot and group', () => {
  assert.equal(pilot([], []) ?? null, null); assert.deepEqual(batches([], 3), []); assert.equal(pilot([LIST[0]], []).name, 'alder');
  assert.deepEqual(batches([LIST[0]], 3).map(names), [['alder']]);
});
test('HND-T48 §3 groups of the asked size, in order, everybody once', () => {
  const want = { 1: [['alder'], ['birch'], ['cedar'], ['dogwood'], ['elm']], 2: [['alder', 'birch'], ['cedar', 'dogwood'], ['elm']],
    3: [['alder', 'birch', 'cedar'], ['dogwood', 'elm']], 5: [names(LIST)], 9: [names(LIST)] };
  for (const [n, w] of Object.entries(want)) assert.deepEqual(batches(LIST, Number(n)).map(names), w, `size ${n}`);
});
test('HND-T48 §4 missing: named by conversation', () => {
  const { missing } = checker(); const was = { sessions: LIST }; const lost = (sessions) => names(missing(was, { sessions })).sort();
  assert.deepEqual(lost([...LIST].reverse()), []); assert.deepEqual(lost([...LIST, s('new', 40)]), [], 'a new one is no loss'); assert.deepEqual(lost(LIST.slice(1, 4)), ['alder', 'elm']);
  assert.deepEqual(lost(LIST.map((x) => (x.name === 'birch' ? s('birch', 41) : x))), ['birch'], 'the window is back with another conversation');
  assert.deepEqual(lost(LIST.map((x) => (x.name === 'cedar' ? { ...x, sessionId: null } : x))), ['cedar'], 'its conversation cannot be read'); assert.deepEqual(lost([]), names(LIST));
  const odd = { ...s('fern', 42), sessionId: null }; assert.deepEqual(names(missing({ sessions: [odd] },
  { sessions: [{ ...s('gorse', 43), sessionId: null }] })), ['fern'], 'two unknown ids are not the same one');
});
test('HND-T48 §5 the manifest: each changed, new, lost or no longer readable file is named; equal = nothing', () => {
  const { manifestDiff } = checker(); const A = { files: { '/s/one': '11', '/s/two': '22', '/s/three': '33' }, leftOut: [] };
  const flat = (d) => JSON.stringify(d).match(/\/s\/\w+/g)?.sort() ?? [];
  assert.deepEqual(flat(manifestDiff(A, structuredClone(A))), []); assert.deepEqual(flat(manifestDiff(A,
  { ...A, files: { '/s/three': '33', '/s/two': '22', '/s/one': '11' } })), [], 'another order');
  const other = { files: { '/s/one': '11', '/s/two': '99', '/s/four': '44' }, leftOut: ['/s/three'] };
  assert.deepEqual([...new Set(flat(manifestDiff(A, other)))], ['/s/four', '/s/three', '/s/two']);
});

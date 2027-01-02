// WLK-T1 [sev:high] Dev Desk T-0448: stepsOf, the list of steps of the Connect window (public/connect-walk.js, pure).
// Owner words (2027-01-02, verbatim): "connect and have a sub window and a sub window that keeps the process sequential. Rather than showing it like this. And even if you want to show it like this after it has been connected, I would want it to be side by side, not one on the left corner and the other on the right corner. That doesn't make a lot of sense. It's very difficult to correlate whether a module has been linked or not."
// s1 blocked (not empty) = [about] only, whatever else is given
// s2 typed 0 and secrets 0 = [pass, test]
// s3 the other cases: about first; fields only when typed > 0; secret only when secrets > 0; pass, test last; n of N = the length
// s4 pure: the same answer for the same input, the input is not changed, no default gives a step that is not needed
// Red first: public/connect-walk.js does not exist on main (import fails), so all four sections fail at the import.
// Mutants for the run agent: "about always first" (s2 gets about); "secret step with 0 secrets" (s3 gets secret).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './helpers/walk-kit.mjs';

const { stepsOf } = await import('../public/connect-walk.js');
test('WLK-T1 s1 blocked is the about step alone, with no Next', () => {
  assert.deepEqual(stepsOf({ blocked: ['claude'] }), ['about']); assert.deepEqual(stepsOf({ blocked: ['claude', 'sessions'], typed: 3, secrets: 2 }), ['about']);
});
test('WLK-T1 s2 nothing to type and no secret: the pass step and the test', () => {
  assert.deepEqual(stepsOf({ typed: 0, secrets: 0 }), ['pass', 'test']); assert.deepEqual(stepsOf({}), ['pass', 'test'], 'the defaults are blocked [], typed 0, secrets 0'); assert.deepEqual(stepsOf({ blocked: [] }), ['pass', 'test']);
});
test('WLK-T1 s3 the other three cases, and n of N', () => {
  assert.deepEqual(stepsOf({ typed: 2 }), ['about', 'fields', 'pass', 'test']); assert.deepEqual(stepsOf({ secrets: 1 }), ['about', 'secret', 'pass', 'test']); assert.deepEqual(stepsOf({ typed: 1, secrets: 3 }), ['about', 'fields', 'secret', 'pass', 'test']);
  assert.equal(stepsOf({ typed: 1, secrets: 1 }).length, 5); assert.equal(stepsOf({ typed: 1 }).length, 4); assert.equal(stepsOf({}).length, 2);
});
test('WLK-T1 s4 pure: same in, same out; the input stays as it is', () => {
  const given = Object.freeze({ blocked: Object.freeze(['x']), typed: 1, secrets: 1 }); assert.deepEqual(stepsOf(given), stepsOf(given)); const a = stepsOf({ typed: 1 }); a.push('zz'); assert.deepEqual(stepsOf({ typed: 1 }), ['about', 'fields', 'pass', 'test'], 'a new list each time');
});

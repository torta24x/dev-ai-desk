// BRN-T73 [sev:high] Dev Desk T-0235: the switch "Done (48 h)" over the circle: off by default, so only pending branches are drawn; on adds what was completed in the last 48 hours.
// Owner words (2026-12-24, verbatim): "whatever has been done branches, right, for the past 48 hours or 28 hours, I should be able to toggle see and unsee them. Right now there's no option to unsee them, so I'm not able to see exactly which branches are actually pending."
// BRN-T73 s1 off by default: the pending ones only; a branch that is merged and not deployed is pending and stays.
// BRN-T73 s2 on adds each one of the last 48 h, off takes them away and closes the window of one; the count is what the press adds; an hour that passes takes a line away.
// BRN-T73 s3 it is kept apart from "Finished n"; an old store has none = off.
// BRN-T73 s4 "Finished n" is hidden on the circle only; Stages draws the same, switch on or off, and has no switch.
// Changed 12-25 (T-0277, owner: 'Simply delete the 3D version of branches. That doesn't make a lot of sense. What we have in Radial is much more sensible.'): s4 checks Stages only; these words of 25 December replace the earlier ones on the third view.
// BRN-T73 s5 closed without a merge, and done more than 48 h ago: never on the circle. s6 an answer with no doneHours counts as 48; another number is taken from the answer.
// RETIRED 2026-12-30 (T-0397, owner D19 words: "on dev desk I need to abeable to see the last 7 days branche s"): the chip "Done (48 h)" is gone, and so is its whole subject: a window (Today, 7 days, 30 days, All) replaces it, and the finished ones are part of the window.
// Each old section and where it lives now (no assertion is dropped without a named replacement):
//   s1 off by default, the chip stands where "Finished n" stood      -> BWN-T8 s3 (the window switch stands in the first row), BWN-T8 s5 (no chip, no Finished n switch)
//   s2 on adds the last 48 h, off takes them away, the window closes  -> BWN-T9 s2 (every number moves with the window), BWN-T10 s4 (a finished row opens, a gone one does not)
//   s3 kept apart from Finished n, an old store is off                -> BWN-T8 s1 (the store keeps win; done and done48 are not read)
//   s4 Finished n only in Stages, the same rows with the chip on/off  -> BWN-T8 s5, BWN-T11 s3 (Stages: 30 finished, then "n more finished")
//   s5 closed ones never on the circle, 48 h edge                     -> BWN-T10 s5 (Stages and the Dial hold the same set for every window; closed ones stand on the Dial since R16)
//   s6 doneHours of the answer                                        -> kept by the server for the plain answer only (BWN-T5 s1: the plain answer does not change)
// What is left here: the two things that must stay true of an old browser and of the code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readStore } from '../public/branches.js';
import { NOW, pageWith, withRuns } from './brn-turned.mjs';

test('BRN-T73 s3 retired: a store of before, with done and done48, reads as a store without them; no switch of theirs is drawn', async () => {
  const old = readStore({ getItem: () => JSON.stringify({ v: 1, done: true, done48: true }) }); assert.equal('done48' in old, false); assert.equal('done' in old, false);
  const g = await pageWith([withRuns('local', null), withRuns('mergedLive', null, { completeAt: NOW - 3600_000, recent: true })], { stored: { done: true, done48: true } });
  assert.equal(g.key('x:done48'), null, 'no chip'); assert.equal(g.key('x:done'), null, 'no Finished n on the circle'); await g.press('v:stages'); assert.equal(g.key('x:done'), null, 'and none in Stages');
  assert.doesNotMatch(readFileSync(new URL('../public/branches.js', import.meta.url), 'utf8'), /kept\.done48/, 'no code reads it');
});

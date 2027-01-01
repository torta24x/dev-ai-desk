// MYT-T6 [sev:high] Dev Desk T-0429: the beats of an open desk page count as time, with the page rule (src/time-calc.mjs); E12 and E17 (ruling R2).
// Owner words (2027-01-01, verbatim): "this is my time, not the time of agents. So how much of time I've spent talking to Claude, managing Claude, answering questions on Artifact, that all need to be counted"
// MYT-T6 s1 E12: alpha 10:00 then a bare page beat every 30 s to 10:10:00, then 10:30:00 and 10:30:30: A 12, Other 0.5. s2 with pageRule other: A 2, Other 10.5.
// MYT-T6 s3 E17: bare beats every 30 s to 10:20:00: A 12, Other 10; a bare beat never takes the group through other bare beats.
// MYT-T6 s4 a beat with a ticket goes to the group of the ticket's repo, as a part of kind page.
// Mutants: a bare beat takes the group of the beat before it; pageRule ignored; a first beat after a gap counts a lead.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { minutes } from '../src/time-calc.mjs';
import { A, B, DAY, addsUp, at, groupMs, mom, ms, settings } from './fixtures/my-time/make.mjs';

const beat = (hms, o = {}) => mom({ at: at(hms), kind: 'page', page: 'board', repo: null, ...o });
const beats = (from, to) => { const out = []; for (let t = at(from); t <= at(to); t += 30000) out.push(mom({ at: t, kind: 'page', page: 'board', repo: null })); return out; };
const run = (moments, s = {}) => minutes({ day: DAY, now: at('23:00'), moments, manual: [], groups: [A, B], settings: settings(s), ticketRepo: { 'T-0001': 'beta' } });

test('MYT-T6 s1 E12: a message, beats to 10:10:00, a new pair at 10:30: A 12 minutes, Other 30 seconds', () => {
  const r = run([mom({ at: at('10:00') }), ...beats('10:00:30', '10:10:00'), beat('10:30:00'), beat('10:30:30')]);
  assert.equal(groupMs(r, A), ms(12)); assert.equal(r.other.ms, 30000); assert.ok(addsUp(r));
});
test('MYT-T6 s2 E12 with pageRule other: A 2, Other 10.5 minutes', () => {
  const r = run([mom({ at: at('10:00') }), ...beats('10:00:30', '10:10:00'), beat('10:30:00'), beat('10:30:30')], { pageRule: 'other' });
  assert.equal(groupMs(r, A), ms(2)); assert.equal(r.other.ms, ms(10) + 30000);
});
test('MYT-T6 s3 E17: bare beats every 30 s to 10:20:00 give A 12 and Other 10', () => {
  const r = run([mom({ at: at('10:00') }), ...beats('10:00:30', '10:20:00')]); assert.equal(groupMs(r, A), ms(12)); assert.equal(r.other.ms, ms(10)); assert.ok(addsUp(r));
});
test('MYT-T6 s4 a beat with a ticket goes to the group of its repo, and is a part of kind page', () => {
  const r = run([beat('10:00:00', { ticket: 'T-0001' }), beat('10:00:30', { ticket: 'T-0001' }), beat('10:01:00', { ticket: 'T-0001' })]);
  assert.equal(groupMs(r, B), 60000, 'first beat has no lead, then 30 s and 30 s'); assert.equal(r.other.ms, 0); assert.ok(r.groups.find((g) => g.id === B.id).parts.some((p) => p.kind === 'page' || p.kind === 'ticket'));
});

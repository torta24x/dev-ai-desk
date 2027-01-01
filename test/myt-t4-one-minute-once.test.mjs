// MYT-T4 [sev:critical] Dev Desk T-0429: one minute counts once: two machines, a moment read twice, relay and unclear moments (src/time-calc.mjs, src/time-store.mjs); E3, E4, E5, E6.
// Owner words (2027-01-01, verbatim): "this is my time, not the time of agents. So how much of time I've spent talking to Claude, managing Claude, answering questions on Artifact, that all need to be counted"
// MYT-T4 s1 E3: the same four moments again from machine m2 with other ids add 0. s2 E4: 121 moments in an hour from two machines = 62 min, A 32, B 30.
// MYT-T4 s3 E5: relay 1 and unclear 2 add 0 and are counted in notCounted. s4 E6: no moment of the person = 0. s5 the same id twice is one row, also after a reopen.
// Mutants: machine in the gap test; relay moments counted; INSERT without OR IGNORE; span of a moment added twice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { minutes } from '../src/time-calc.mjs';
import { openTimeStore } from '../src/time-store.mjs';
import { idLocal } from '../src/time-contract.mjs';
import { A, B, DAY, addsUp, at, groupMs, mom, ms, settings } from './fixtures/my-time/make.mjs';

const run = (moments, s = {}) => minutes({ day: DAY, now: at('23:00'), moments, manual: [], groups: [A, B], settings: settings(s), ticketRepo: {} });
const E2 = (o = {}) => [['10:00', 'alpha'], ['10:05', 'beta'], ['10:10', 'alpha'], ['10:15', 'alpha']].map(([h, repo]) => mom({ at: at(h), repo, ...o }));

test('MYT-T4 s1 E3: the four moments again from machine m2, other ids, same times: A 12, B 5, total 17', () => {
  const r = run([...E2(), ...E2({ machine: 'm2' })]); assert.equal(groupMs(r, A), ms(12)); assert.equal(groupMs(r, B), ms(5)); assert.equal(r.totalMs, ms(17)); assert.ok(addsUp(r));
});
test('MYT-T4 s2 E4: moments every 30 s from two machines for an hour give 62 minutes, never more: A 32, B 30', () => {
  const list = []; for (let i = 0; i <= 120; i++) list.push(mom({ at: at('10:00') + i * 30000, machine: i % 2 ? 'm2' : 'm1', repo: i % 2 ? 'beta' : 'alpha' }));
  const r = run(list); assert.equal(r.totalMs, ms(62)); assert.equal(groupMs(r, A), ms(32)); assert.equal(groupMs(r, B), ms(30)); assert.ok(addsUp(r));
});
test('MYT-T4 s3 E5: relay 1 at 10:04 and 10:07, unclear 2 at 10:09: A 4 minutes; notCounted relay 2, unclear 1', () => {
  const r = run([mom({ at: at('10:00') }), mom({ at: at('10:04'), relay: 1 }), mom({ at: at('10:07'), relay: 1 }), mom({ at: at('10:09'), relay: 2 }), mom({ at: at('10:30') })]);
  assert.equal(groupMs(r, A), ms(4), '2 + 2 (10:30 follows a gap of 30)'); assert.equal(r.notCounted.relay, 2); assert.equal(r.notCounted.unclear, 1); assert.ok(r.notCounted.unclearUntil >= at('10:09'));
});
test('MYT-T4 s4 E6: no moment of the person between 09:00 and 12:00 is 0', () => {
  assert.equal(run([]).totalMs, 0); const r = run([mom({ at: at('10:00'), relay: 1 }), mom({ at: at('10:20'), relay: 2 })]); assert.equal(r.totalMs, 0); assert.deepEqual([r.notCounted.relay, r.notCounted.unclear], [1, 1]);
});
test('MYT-T4 s5 the same id twice is one row, and a reopen does not add it again', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'myt4-')); t.after(() => rmSync(dir, { recursive: true, force: true })); const file = join(dir, 'my-time.sqlite'); let s = openTimeStore({ file, now: () => at('12:00') });
  const m = mom({ at: at('10:00'), id: idLocal('00000000-0000-4000-8000-000000000001', 's1', at('10:00')) });
  assert.equal(s.addMoments([m, m]), 1, 'twice in one list'); assert.equal(s.addMoments([m]), 0, 'again'); s.close(); s = openTimeStore({ file, now: () => at('12:00') }); t.after(() => s.close());
  assert.equal(s.addMoments([{ ...m }]), 0, 'after a reopen'); assert.equal(s.momentsBetween('owner1', at('00:00'), at('23:59')).length, 1);
  assert.equal(idLocal('u1', 's', 1), idLocal('u1', 's', 2), 'the id comes from the line uuid, not from the time');
});

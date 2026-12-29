// FXR-T2 [sev:high] Dev Desk T-0329 rework (final review): the off switch of GitHub reads does not fail open.
// Owner words: T-0329 "CI like GitHub"; no GitHub-hosted minutes, no call when it is off.
// §1 github false, {enabled:"false"}, {enabled:false}, {perHour:0}: a list asks GitHub zero times · §2 a missing key stays on
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ciDesk, ghRun } from './ci-gh-rig.mjs';

for (const [name, github] of [['false', false], ['enabled string false', { enabled: 'false' }], ['enabled false', { enabled: false }], ['perHour 0', { perHour: 0 }]]) {
  test(`FXR-T2 §1 ${name}: no call`, async (t) => {
    const d = ciDesk(t, { config: { github } }); d.gh.runs['acme/harbour'] = [ghRun({ id: 7 })];
    await d.list(); await d.gh.quiet();
    assert.equal(d.gh.calls.length, 0, JSON.stringify(d.gh.calls.slice(0, 3)));
  });
}
test('FXR-T2 §2 a missing key stays on', async (t) => {
  const d = ciDesk(t, { config: {} }); d.gh.runs['acme/harbour'] = [ghRun({ id: 7 })];
  await d.fill(2); assert.ok(d.gh.calls.length > 0);
});

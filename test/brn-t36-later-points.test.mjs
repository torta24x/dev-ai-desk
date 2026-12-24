// BRN-T36 [sev:medium] Dev Desk T-0208: small points of the last review of the dial and the Stages view.
// Owner words (2026-12-22, verbatim): "it just is not comprehensible in terms of where we are for that particular branch"
// BRN-T36 s1 the project band is only a sign: no hand, no change under the pointer, no tooltip (the wedge lies over it, and the tag picks the project).
// BRN-T36 s2 the marker of a branch names the same stage in the dial and in the Stages view. s3 a branch that left the Stages view leaves no answer behind.
// Changed 12-24 (T-0235), owner: "whatever iteration happened, we should show it in detail there": s2 in the bands of the runs the marker belongs to the band (its newest run or the sign at its place), elsewhere it carries the stage as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { milestonesOf } from '../public/branch-progress.js';
import { crowdOf, dialOf, pageOf, shapes, SHAPES, spokeOf } from './brn-shapes.mjs';

test('BRN-T36 s1 the band has no hand, no hover and no tooltip', async () => {
  const css = readFileSync(new URL('../public/branch-dial.css', import.meta.url), 'utf8'); for (const [, sel, body] of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)) if (sel.includes('.brband')) { assert.doesNotMatch(sel, /:hover/); assert.doesNotMatch(body, /cursor/); }
  const box = await dialOf(crowdOf(12)); for (const b of box.querySelectorAll('.brband')) assert.equal(b.querySelectorAll('title').length, 0);
});
// T-0235 (12-24), owner: "there will be like multiple stages in between in terms of CI, local CI, whatever, right? And whatever iteration happened, we should show it in detail there."
test('BRN-T36 s2 every shape: the marker carries the stage that branch-progress.js says; on the ring of the CI runs that ring', async () => {
  const rows = shapes().map(([, r]) => r); const box = await dialOf(rows); let n = 0; let runs = 0; for (const r of rows) { const m = milestonesOf(r); if (m.trunk) continue; n++; const node = spokeOf(box, r.id).querySelector('[data-now]').dataset.node; assert.equal(node, m.id === 'ci' ? 'ci' : m.stage, r.branch); if (m.id === 'ci') runs++; } assert.ok(n > 10 && runs >= 3, `${n}, ${runs} at CI`);
});
test('BRN-T36 s3 a branch closed in the Stages view keeps no answer after the next drawing: opened again it is asked again', async () => {
  const s = SHAPES(); const rows = [s.green, s.red]; const g = await pageOf(rows, { 'desk-branches': JSON.stringify({ view: 'stages' }) }); const asked = () => g.calls.filter((c) => c.includes('/events?id=') && c.includes(s.green.id)).length;
  if (!g.rows().length) { g.root.querySelectorAll('.brview').find((b) => b.textContent === 'Stages').click(); await g.wait(); }
  const press = async () => { const b = g.key(`b:${s.green.id}`); await b.click(); await g.wait(20); };
  await press(); assert.equal(asked(), 1, 'open'); await press(); await press(); assert.equal(asked(), 1, 'no drawing between: the answer is still here'); await press();
  g.root.querySelectorAll('.brtagpick')[1].click(); await g.wait(); g.root.querySelectorAll('.brtagpick')[0].click(); await g.wait(); await press(); assert.equal(asked(), 2, 'after a drawing');
});

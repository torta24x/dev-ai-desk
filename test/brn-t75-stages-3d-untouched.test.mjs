// BRN-T75 [sev:high] Dev Desk T-0235: Stages and 3D stay as they are while the dial turns (public/branch-lanes.js, branch-yard*.js, branch-graph.js).
// Owner words (2026-12-24, verbatim, same ask): "forget about 3D. Let's only focus on the radial part for now"
// BRN-T75 s1 the seven files are the same, byte for byte: prints as literals, taken once from cbcd13b. GitHub checks out one commit, so no git is read here. A change of one of them by a later ask moves its print, with the words of that ask.
// BRN-T75 s2 the runs that a row now carries change nothing in Stages and in 3D: drawn alone and on the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { crowdOf, lanesOf, NOW, shapes } from './brn-shapes.mjs';
import { attempts, ci, dump, pageWith, proof, runsOf, SHA } from './brn-turned.mjs';
import { yardOf } from './brn-yard-read.mjs';

const FILES = {
  'branch-yard.js': '068c14dac8cca757d6062466bd8c4fac93aafc016d54c100f3d063fccf7b2f44', 'branch-yard-plan.js': '60faed8fa8b5f42e929f2308ea8b0e136bbf9457938aca206fc6f8a3f3a71c84', 'branch-yard-solids.js': '58ddb3f42d9de76ea9e9121e602c853b4b5a105c942b8682d81f0e619878ea78', 'branch-yard.css': '38192e0509144db5ee10dc5a564bc11dcf84d67f11558e45d7bdd6ab7fbe8103',
  'branch-lanes.js': '5ad3c9f00a1b58ee2d1fa949a39efac364eada1f15fb21c3448c298e155ce8a5', 'branch-lanes.css': '8465fd9ed04ffff1956b5ca99be10649d26a353e68a5d3524889a91ab9837701', 'branch-graph.js': 'edbfc13f00789e93b3a3a87e7b6e820db7530b1ab7bb4ac089ec37924e884001',
};
for (const [f, want] of Object.entries(FILES)) test(`BRN-T75 s1 ${f} is the same file`, () => assert.equal(createHash('sha256').update(readFileSync(new URL(`../public/${f}`, import.meta.url))).digest('hex'), want));

const RUNS = [runsOf({ proof: [proof(1, 'failed'), proof(2, 'passed')], ci: attempts(['failed', 'failed', 'running']) }), runsOf({ proof: [proof(1, 'partial')], ci: [ci(1, 'passed', { sha8: SHA.old })], more: { ci: 9 }, moreBad: { ci: 4 } }), runsOf()];
const plain = () => [...shapes().map(([, r]) => r), ...crowdOf(12).map((r, i) => ({ ...r, id: (0x750000 + i).toString(16).padStart(16, '0'), branch: `${r.branch}-more` }))].sort((a, b) => a.repo.localeCompare(b.repo)); const busy = (rows) => rows.map((r, i) => ({ ...r, runs: RUNS[i % 3] }));
const same = (a, b, what) => { if (a === b) return; let i = 0; while (a[i] === b[i]) i++; assert.fail(`${what}: ${a.slice(Math.max(0, i - 80), i + 80)}\n  became ${b.slice(Math.max(0, i - 80), i + 80)}`); };
for (const groupBy of ['action', 'project']) test(`BRN-T75 s2 Stages by ${groupBy}: the same rows with and without runs`, async () => { const rows = plain(); const open = new Set([rows[2].id]); const [a, b] = [dump(await lanesOf(rows, { groupBy, open })), dump(await lanesOf(busy(rows), { groupBy, open: new Set(open) }))]; assert.ok(a.length > 50_000, `${a.length}`); same(a, b, 'Stages'); });
for (const groupBy of ['action', 'project']) test(`BRN-T75 s2 3D by ${groupBy}: the same yard with and without runs`, () => { const rows = plain(); const [a, b] = [rows, busy(rows)].map((list) => dump(yardOf(list, { now: NOW, groupBy }))); assert.ok(a.length > 50_000, `${a.length}`); same(a, b, '3D'); });
for (const [view, sel] of [['stages', '.brrows'], ['yard', '.byard']]) test(`BRN-T75 s2 on the page, ${view}: the runs, the 48 hours and the chip of the dial change nothing`, async () => {
  const rows = plain(); const read = async (list, stored, doneHours) => { const g = await pageWith(list, { doneHours, stored: { view, ...stored } }); assert.equal(g.root.dataset.view, view); const box = g.root.querySelector(sel); const out = dump(box); const chip = g.root.querySelectorAll('[data-key]').find((x) => x.dataset.key === 'x:done' && g.seen(x)); return { out, chip: g.text(chip) }; };
  for (const done of [false, true]) { const a = await read(rows, { done }, null); assert.match(a.chip, /^Finished \d+$/); assert.ok(a.out.length > 20_000, `${a.out.length}`); for (const done48 of [false, true]) { const b = await read(busy(rows), { done, done48 }, 48); same(a.out, b.out, `${view}, Finished ${done}, chip ${done48}`); assert.equal(b.chip, a.chip); } }
});

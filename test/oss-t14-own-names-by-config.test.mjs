// OSS-T14 [sev:mid] Dev Desk D29 (T-0413): the code holds a made-up product; a desk shows its own names by config, so no private name is needed in the repo.
// OSS-T14 s1 pipelineNames changes the texts and links of the deploy graph, keeps the shape, and leaves the source as it was. s2 ci.project names a nightly run and a replay in a worktree. s3 none given = as before.
// T-0425 (plan 4b, src/pipeline.mjs, src/ci-nightly.mjs, src/ci-replay.mjs): the graph is the example file; with no ci.project a worktree run has the name of its folder and a nightly run none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GRAPHS, emptyState, pipelineView } from '../src/pipeline.mjs';
test('OSS-T14 s1 s3 the texts of the deploy graph', () => {
  const before = JSON.stringify(GRAPHS), plain = pipelineView(emptyState()); assert.deepEqual(plain.graphs, GRAPHS); assert.ok(before.includes('dev.erp.example.com'));
  const v = pipelineView(emptyState(), { 'dev.erp.example.com': 'shop.example.org', '/opt/ac-erp': '/opt/"shop"\\x' }); const s = JSON.stringify(v.graphs); assert.ok(!s.includes('dev.erp.example.com') && s.includes('https://shop.example.org')); assert.equal(JSON.stringify(GRAPHS), before); assert.deepEqual(Object.keys(v), Object.keys(plain));
});
test('OSS-T14 s2 the project name of the CI rows comes from the config', () => {
  for (const [f, other] of [['ci-nightly', /ctx\.cfg\?\.project \?\? null/], ['ci-replay', /ctx\.cfg\?\.project \?\? basename\(checkout\)/]]) assert.match(readFileSync(new URL(`../src/${f}.mjs`, import.meta.url), 'utf8'), other);
});

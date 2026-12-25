// HND-T86 [sev:high] Dev Desk T-0247: what is not set up for a real run is said before it: by the dry run and by doctor, with what it costs.
// Lead's ruling (rework 5): "Dry run and doctor WARN for each of proofLock, tmuxStart, keeperStart, windowOptions, typerFiles that is missing, with what it costs".
// HND-T86 s1 one WARN for each one that is missing, empty counts as missing. s2 all set: silence. s3 the dry run and doctor say it. s4 docs/config.md and the first step of docs/handover.md name all five.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setupChecks } from '../src/handover-setup.mjs';
import { ASK, engine, parts, tempDir } from './hnd-engine-box.mjs';

const FIVE = ['proofLock', 'tmuxStart', 'keeperStart', 'windowOptions', 'typerFiles'], ALL = { proofLock: '/x/proof.lock', tmuxStart: '/x/start.sh', keeperStart: '/x/keep.sh', windowOptions: { '@dir': '{cwd}' }, typerFiles: ['/x/watch'] };
const names = (list) => list.map((c) => FIVE.find((k) => c.words.includes(k)));
const doc = (f) => readFileSync(new URL(`../docs/${f}`, import.meta.url), 'utf8');

test('HND-T86 s1 each one that is missing', () => {
  for (const config of [{}, { proofLock: null, tmuxStart: null, keeperStart: '', windowOptions: {}, typerFiles: [] }]) { const list = setupChecks(config); assert.deepEqual(names(list), FIVE); for (const c of list) { assert.deepEqual([c.level, c.about, c.code], ['WARN', 'config', 'not_set']); assert.ok(c.fix); assert.ok(c.words.length > 40, `${c.words}: what it costs`); } }
  for (const k of FIVE) assert.deepEqual(names(setupChecks({ ...ALL, [k]: null })), [k]);
});
test('HND-T86 s2 all set', () => assert.deepEqual(setupChecks(ALL), []));
test('HND-T86 s3 the dry run and doctor', async (t) => {
  const p = parts(tempDir(t)); const e = await engine(p.opts); t.after(() => e.end()); const v = await e.run(e.begin(ASK).id); assert.deepEqual(names(v.checks.filter((c) => c.code === 'not_set')), FIVE); assert.equal(v.run.result, 'PASS', 'a warning stops nothing'); assert.deepEqual(names((await e.doctor()).filter((c) => c.code === 'not_set')), FIVE);
});
test('HND-T86 s4 the documents', () => {
  const config = doc('config.md'); assert.match(/\| proofLock \|.*/.exec(config)[0], /null = a real run (?:is refused|refuses)/); for (const k of FIVE) assert.match(config, new RegExp(`\\| ${k} \\|`));
  const step = /## The first real run, step by step\n[\s\S]*?\n1\. ([\s\S]*?)\n2\. /.exec(doc('handover.md'))[1]; for (const k of FIVE) assert.ok(step.includes(`\`${k}\``), `step 1 names ${k}`);
});

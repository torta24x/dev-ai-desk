// SGN-T9 (T-0269), the recording of the kept answers. Not part of the suite (no .test in its name). It writes
// test/fixtures/sgn-t9-kept-off.json ONCE, on the code before the wiring, and refuses to write over it:
//   SGN_KEPT_WRITE=1 bash <build>/t.sh 2 test/sgn-t9-record.mjs
// It records twice and wants the two the same, so nothing that changes by itself is kept.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { KEPT_FILE, ROOT, pack, recordDesk, recordStart } from './sgn-t9-kept.mjs';

test('the answers of "off" are recorded twice, are the same, and are kept', { timeout: 300000 }, async () => {
  const one = await recordDesk(), two = await recordDesk();
  assert.equal(one.parts, null, 'signInParts must be null without the key');
  for (const k of Object.keys(one.answers)) assert.deepEqual(two.answers[k], one.answers[k], `two recordings of the desk differ at: ${k}`);
  assert.deepEqual(two.answers, one.answers, 'two recordings of the desk differ: something is not masked');
  const s1 = await recordStart(), s2 = await recordStart();
  for (const k of Object.keys(s1.answers)) assert.deepEqual(s2.answers[k], s1.answers[k], `two recordings of the start differ at: ${k}`);
  assert.deepEqual(s2.answers, s1.answers, 'two recordings of the start differ'); assert.deepEqual(s2.lines, s1.lines); assert.deepEqual(s2.files, s1.files);
  // SGN_KEPT_BASE: the recording runs in a plain copy of that commit (git archive), where no other writer's edit can be.
  const git = (...a) => (process.env.SGN_KEPT_BASE ? (a[0] === 'rev-parse' ? process.env.SGN_KEPT_BASE : '') : execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' }).trim());
  const kept = { about: 'T-0269 SGN-T9: the answers of the desk while sign-in is off, recorded before the wiring. Never edit by hand; PR 6 must not touch this file.',
    base: git('rev-parse', 'HEAD'), srcChanged: git('status', '--porcelain', '--', 'src', 'public', 'bin').split('\n').filter(Boolean),
    desk: pack(one.answers), start: { ...pack(s1.answers), lines: s1.lines, files: s1.files } };
  const n = Object.keys(kept.desk.calls).length, m = Object.keys(kept.start.calls).length;
  console.log(`KEPT desk calls ${n} (answers ${kept.desk.answers.length}), start calls ${m}, base ${kept.base}, src changed ${JSON.stringify(kept.srcChanged)}`);
  const by = {}; for (const a of Object.values(one.answers)) if (a?.status) by[a.status] = (by[a.status] ?? 0) + 1; console.log(`KEPT statuses ${JSON.stringify(by)}`);
  console.log(`KEPT start lines ${JSON.stringify(s1.lines)} files ${JSON.stringify(s1.files)}`);
  if (process.env.SGN_KEPT_WRITE !== '1') return console.log('KEPT not written: SGN_KEPT_WRITE is not 1');
  assert.ok(!existsSync(KEPT_FILE), 'the kept file is there already: it is recorded once');
  assert.deepEqual(kept.srcChanged, [], 'src, public or bin differ from the commit: record on the unchanged code only');
  writeFileSync(KEPT_FILE, `${JSON.stringify(kept, null, 1)}\n`);
});

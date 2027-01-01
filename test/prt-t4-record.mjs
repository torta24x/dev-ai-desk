// PRT-T4 (T-0425), the recording. Not part of the suite. It writes test/fixtures/prt-t4-before.json ONCE, on the code before T-0425, twice over, and
// refuses to write over it:  PRT_KEPT_WRITE=1 node --test --import ./test/helpers/own-tmp.mjs test/prt-t4-record.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { BEFORE, recordAnswers } from './prt-t4-kit.mjs';

test('the recording of PRT-T4', { skip: process.env.PRT_KEPT_WRITE !== '1' }, async (t) => {
  const one = await recordAnswers(t), two = await recordAnswers(t); assert.deepEqual(two, one, 'an answer that changes by itself is not kept');
  writeFileSync(BEFORE, `${JSON.stringify({ base: 'ec4380c', answers: one }, null, 1)}\n`, { flag: 'wx' });
});

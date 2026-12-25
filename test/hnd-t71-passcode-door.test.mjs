// HND-T71 [sev:critical] Dev Desk T-0247: the passcode gate of the handover doors, one for the page and the shell.
// Owner words (2026-12-24, verbatim): "we can initiate it either via dev desk or otherwise. Think about it very carefully and structure it well."
// HND-T71 s1 the right passcode of an owner passes; no passcode, a wrong one, another person's and a person who is no owner do not.
// HND-T71 s2 five wrong ones lock for 15 minutes, for the page and the shell together, the right one too. s3 the tries file holds no passcode, is for this user only, and passcodes.json is untouched.
// HND-T71 s4 when the tries cannot be written down, nobody passes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { openPasscodes } from '../src/auth.mjs';
import { openDoor } from '../src/handover-door.mjs';
import { modeOf, tempDir } from './hnd-engine-box.mjs';

const RIGHT = 'a made-up passcode 1234', OTHER = 'another made-up one 99', WRONG = 'not the made-up passcode';
function world(t) {
  const dir = tempDir(t), file = join(dir, 'passcodes.json'), codes = openPasscodes(file); codes.set('owner1', RIGHT); codes.set('guest1', OTHER);
  const w = { dir, at: Date.parse('2026-12-24T18:00:00Z'), tries: join(dir, 'handover-tries.log'), codes: () => readFileSync(file, 'utf8') };
  w.door = () => openDoor({ passcodes: openPasscodes(file), owners: ['owner1'], file: w.tries, now: () => w.at });
  return w;
}
const code = (door, who, pass) => { try { door.pass(who, pass); return 'in'; } catch (e) { assert.ok(e.reason, `${e.code} has a fix`); assert.ok(!e.message.includes(WRONG)); return e.code; } };

test('HND-T71 s1 only an owner with his own passcode passes', (t) => {
  const w = world(t), d = w.door(); assert.equal(code(d, 'owner1', RIGHT), 'in');
  for (const p of [undefined, null, '', 5, {}, [RIGHT], { toString: () => RIGHT }]) assert.equal(code(w.door(), 'owner1', p), 'bad_passcode', String(JSON.stringify(p)));
  assert.equal(existsSync(w.tries), false, 'no passcode is no guess');
  assert.equal(code(d, 'owner1', WRONG), 'bad_passcode'); assert.equal(code(d, 'owner1', OTHER), 'bad_passcode');
  assert.equal(code(d, 'guest1', OTHER), 'owner_only'); assert.equal(code(d, '', RIGHT), 'owner_only');
});
test('HND-T71 s2 five wrong ones lock both doors for 15 minutes', (t) => {
  const w = world(t), page = w.door(), shell = w.door(); for (let i = 0; i < 5; i++) assert.equal(code(i % 2 ? page : shell, 'owner1', WRONG), 'bad_passcode');
  for (const d of [page, shell, w.door()]) assert.equal(code(d, 'owner1', RIGHT), 'locked');
  w.at += 14 * 60_000; assert.equal(code(page, 'owner1', RIGHT), 'locked'); w.at += 61_000; assert.equal(code(page, 'owner1', RIGHT), 'in');
});
test('HND-T71 s3 what is written down', (t) => {
  const w = world(t), before = w.codes(); code(w.door(), 'owner1', WRONG); const text = readFileSync(w.tries, 'utf8');
  assert.match(text, /^\S+ owner1\n$/); assert.ok(!text.includes(WRONG)); assert.equal(modeOf(w.tries), '600'); assert.equal(w.codes(), before);
});
test('HND-T71 s4 tries that cannot be written or read let nobody in', (t) => { const w = world(t); mkdirSync(w.tries); assert.equal(code(w.door(), 'owner1', RIGHT), 'tries_unknown'); assert.equal(code(w.door(), 'owner1', WRONG), 'tries_unknown'); });

// HND-T49 (T-0247) [sev:critical] After the start: the old conversation is still there, byte for byte, and the session answered. (plan T39, T40)
// §1 the sums are the size and the sha256 of the whole file · §2 only grown = yes · §3 changed in the middle, shorter, gone, no sums = no
// §4 the answer line = yes, with no text of the talk in what comes back · §5 all that only looks like the answer = no
// §6 300 MB: small in memory, other work gets its turn · §7 a file that grows while it is summed is never called changed
// Changed 25 Dec (review 3): the big made-up file has 70 kB of text at its end, because zero bytes in the last 64 KB now mean a cut file (HND-T76 s5).
import { cleanEnv } from './hnd-engine-box.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { leaks, PLANTED, resumeBox, row, RUN, U } from './fixtures/handover/resume-box.mjs';
import { checker } from './fixtures/handover/resume-names.mjs';

const yes = (x) => x === true || x === 'yes'; const no = (x) => x === false || x === 'no'; const BACK = `HANDOVER ${RUN} BACK alder`; const MB = 1024 * 1024;
const box = (t) => { const w = resumeBox(t); const s = row(w.b, 'alder', 1); return { w, b: w.b, s, file: s.transcript.path, v: checker(w.box, w.config) }; };

test('HND-T49 §1 size and sha256 of the whole file, and nothing of the talk', async (t) => {
  const { s, file, v } = box(t); const sums = await v.sums(s); const bytes = readFileSync(file);
  assert.ok(Object.values(sums).includes(bytes.length)); assert.ok(Object.values(sums).includes(createHash('sha256').update(bytes).digest('hex'))); assert.deepEqual(leaks(sums), []);
  assert.deepEqual(await v.sums(s), sums, 'at rest: twice the same');
});
test('HND-T49 §2 the same file, and a file that only grew: yes', async (t) => {
  const { b, s, file, v } = box(t); const sums = JSON.parse(JSON.stringify(await v.sums(s))); assert.ok(yes(await v.prefix(s, sums)));
  appendFileSync(file, b.asked() + b.said('claude-opus-5-5')); assert.ok(yes(await v.prefix(s, sums))); appendFileSync(file, 'half a li'); assert.ok(yes(await v.prefix(s, sums)));
});
test('HND-T49 §3 changed, shorter, gone or never summed: no', async (t) => {
  const { b, s, file, v } = box(t); const sums = await v.sums(s); const old = readFileSync(file); const more = Buffer.from(b.said('claude-opus-5-5'));
  const flip = (i) => { const x = Buffer.from(old); x[i] ^= 1; return x; };
  const bad = { 'first byte': flip(0), middle: Buffer.concat([flip(old.length >> 1), more]),
    'last byte': Buffer.concat([flip(old.length - 1), more]), 'a byte put in': Buffer.concat([old.subarray(0, 9), Buffer.from('x'), old.subarray(9), more]), empty: Buffer.alloc(0) };
  for (const [what, bytes] of Object.entries(bad)) { writeFileSync(file, bytes); assert.ok(no(await v.prefix(s, sums)), what); }
  writeFileSync(file, old); truncateSync(file, old.length - 1); assert.ok(no(await v.prefix(s, sums)), 'shorter');
  writeFileSync(file, old); assert.ok(yes(await v.prefix(s, sums)), 'the old bytes are back'); for (const x of [null, undefined, {}]) assert.ok(no(await v.prefix(s, x)), 'no sums is never fine');
  rmSync(file); assert.ok(no(await v.prefix(s, sums)), 'gone'); let none; try { none = await v.sums(s); } catch { none = null; } assert.equal(none, null, 'no file has no sums');
  assert.ok(no(await v.prefix({ ...s, transcript: null }, sums)));
});
test('HND-T49 §4 the answer: yes, wherever it stands and whatever follows, and no text comes back', async (t) => {
  const { b, s, file, v } = box(t); assert.ok(no(await v.marker(s, RUN)), 'not yet'); const old = readFileSync(file, 'utf8');
  const think = JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'thinking', thinking: 'x' }, { type: 'text', text: `${BACK}\n1. go` }] } }) + '\n';
  const good = { alone: b.said('m', BACK), 'with the next steps': b.said('m', `${BACK}\n\n1. ${PLANTED.talk}`), 'behind a thought': think,
    'then 3 MB of work': b.said('m', BACK) + b.said('m', 'y'.repeat(1000)).repeat(3000) };
  for (const [what, text] of Object.entries(good)) { writeFileSync(file, old + text); const got = await v.marker(s, RUN); assert.ok(yes(got), what); assert.deepEqual(leaks(got), []); }
});
test('HND-T49 §5 what only looks like the answer: no', async (t) => {
  const { b, s, file, v } = box(t); const old = readFileSync(file, 'utf8'); const line = (o) => JSON.stringify(o) + '\n';
  const bad = {
    'the prompt that asks for it': b.asked(`From the desk, x, P-900001:\nHANDOVER ${RUN}: resume.\n4. First line of your reply exactly:\n${BACK}`), 'the prompt is only that line': b.asked(BACK),
    'an older run': b.said('m', 'HANDOVER H-20261220-101010-ffff BACK alder'), 'another session': b.said('m', `HANDOVER ${RUN} BACK birch`), 'a longer name': b.said('m', `${BACK}2`),
    'a file it read': b.result('toolu_1', BACK), 'a command it ran': b.used('Bash',
    { command: BACK }), 'words about it': b.said('m', `I will answer ${BACK} soon`), 'not the first line': b.said('m', `Wait.\n${BACK}`),
    'a helper said it': line({ type: 'assistant', isSidechain: true, message: { role: 'assistant', content: [{ type: 'text', text: BACK }] } }),
    'a thought': line({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'thinking', thinking: BACK }] } }),
    'the prompt in the queue': line({ type: 'queue-operation', operation: 'enqueue', content: BACK }),
    'a line cut in half': b.said('m', BACK).slice(0, -8), 'the packet is written': b.said('m', `HANDOVER ${RUN} PACKET WRITTEN`),
  };
  for (const [what, text] of Object.entries(bad)) { writeFileSync(file, old + text); assert.ok(no(await v.marker(s, RUN)), what); }
  rmSync(file); assert.ok(no(await v.marker(s, RUN)), 'no file');
});
const child = (o) => new Promise((ok, bad) => execFile(process.execPath, [fileURLToPath(new URL('./fixtures/handover/resume-big-child.mjs', import.meta.url)), JSON.stringify(o)],
  { timeout: 300_000, env: cleanEnv() }, (e, out, err) => (e ? bad(new Error(err || e.message)) : ok(JSON.parse(out)))));
test('HND-T49 §6 a conversation of 300 MB: under 100 MB of memory, other work gets its turn, the right answer', async (t) => {
  const { b, s, file, w } = box(t); b.sparse(file, 300 * MB, b.asked(), '\n' + b.said('m', 'y'.repeat(70_000)) + b.said('m', 'the end')); const { home, claudeDir, procDir, runsDir } = w.box;
  const o = { row: s, run: RUN, box: { home, claudeDir, procDir, runsDir } };
  const calm = (r, what) => { assert.ok(r.moreMB < 100, `${what}: ${r.moreMB} MB more`); assert.ok(r.turns >= 20, `${what}: ${r.turns} turns`); return r.got; };
  const sums = calm(await child({ ...o, what: 'sums' }), 'sums'); assert.ok(Object.values(sums).includes(300 * MB)); appendFileSync(file, b.said('m', BACK));
  assert.ok(yes(calm(await child({ ...o, what: 'prefix', sums }), 'prefix'))); assert.ok(yes(calm(await child({ ...o, what: 'marker' }), 'marker')));
});
test('HND-T49 §7 a file that grows while it is summed: no sums, or sums that hold', async (t) => {
  const { b, s, file, v } = box(t); b.sparse(file, 60 * MB, b.asked(), '\n' + b.said('m', 'y'.repeat(70_000)) + b.said('m', 'the end')); const p = Promise.resolve(v.sums(s)).catch(() => null); let on = true;
  const add = () => { if (on) { appendFileSync(file, b.asked()); setImmediate(add); } }; setImmediate(add); const sums = await p; on = false;
  assert.ok(sums === null || typeof sums === 'object');
  if (sums) assert.ok(yes(await v.prefix(s, sums)));
});

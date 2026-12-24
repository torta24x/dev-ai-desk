// PSE-T2 [sev:high] Dev Desk T-0237: a round reads and masks only what changed.
// Owner words: none (a session finding: the desk paused 0.3 to 0.9 s every 30 s, most of it masking 4,080 unchanged files again).
// Each figure is taken twice: from lastWork() and from counters round node:fs and the first masking rule, so a wrong
// figure of the collector cannot make it green.
// §1 a quiet round: 0 masks, 0 chat files, 0 metas, 0 machine files · §2 one grown file, one new meta
// §3 machine files: one new file, one new prompt in a file of 450 · §4 what was not seen in a round is not kept
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { basename } from 'node:path';
import { world, maskCalls, fileReads, said, title, user, macAgent, macFile, NOW, S, MIN, HOUR, L1, P1, P3, H1, H2, H4 } from './helpers/pse-fixture.mjs';

const T = NOW - HOUR;
async function round(w, run = () => w.collectNew()) {
  const { value: { value, texts }, chats, metas, paths } = await fileReads(() => maskCalls(run)); assert.equal(typeof w.nu.lastWork, 'function', 'collector.mjs exports lastWork');
  const k = w.nu.lastWork(); w.now += 30 * S;
  return { value, texts, chats: chats.map((p) => basename(p)), metas: metas.map((p) => basename(p)), boxes: paths.filter((p) => /inbox-new.*\.json$/.test(p)).map((p) => basename(p)),
    said: { masked: k.masked, read: k.read, metas: k.metas, inboxRead: k.inboxRead } };
}
const NOTHING = { masked: 0, read: 0, metas: 0, inboxRead: 0 };
const nothing = (r, label) => { assert.deepEqual({ texts: r.texts, chats: r.chats, metas: r.metas, boxes: r.boxes }, { texts: [], chats: [], metas: [], boxes: [] }, label); assert.deepEqual(r.said, NOTHING, `${label}: lastWork()`); };

test('PSE-T2 §1 the first round reads all, a quiet one nothing', async (t) => {
  const w = await world(t); const first = await round(w);
  assert.equal(first.chats.length, 7); assert.equal(first.said.read, 7); assert.equal(first.said.metas, 4); assert.equal(first.metas.length, 4); assert.equal(first.said.inboxRead, 1); assert.ok(first.said.masked > 7 && first.texts.length > 7, 'the counters count');
  nothing(await round(w), 'quiet'); w.now += 91 * S; nothing(await round(w), 'everything ends by the clock'); w.now += 31 * MIN; nothing(await round(w), 'done tasks are saved');
  w.tickets = w.tickets.slice(1); w.branches = { [w.alpha]: 'feature/zz-live' }; w.kill(100); nothing(await round(w), 'other tickets, branch and processes');
});

test('PSE-T2 §1b a bare parse() is quiet too', async (t) => {
  const w = await world(t); const parse = () => w.nu.parse(w.projects, w.now); await round(w, parse); const r = await round(w, parse); nothing(r, 'parse'); assert.equal(r.value.agents.length, 7);
});

test('PSE-T2 §2 one grown file is one read and its own masks; one new meta is one read', async (t) => {
  const w = await world(t); await round(w); await round(w);
  w.add(P1, [said('n', T, { text: 'zz grown' })], w.now - S); let r = await round(w);
  assert.deepEqual([r.chats, r.metas, r.said.read, r.said.metas], [[basename(P1)], [], 1, 0]); assert.ok(r.texts.length >= 2 && r.texts.length <= 5, `masks of one file: ${JSON.stringify(r.texts)}`); assert.ok(r.said.masked >= 1 && r.said.masked <= 5, `masked ${r.said.masked}`);
  for (const x of r.texts) assert.ok(/zz grown|do the first job|lead alpha/.test(x), `the text of another file was masked: ${x}`);
  w.meta(H1, { name: 'zz new', description: 'zz new words' }, w.now); r = await round(w); assert.deepEqual([r.chats, r.metas, r.said.read, r.said.metas], [[], ['agent-h1.meta.json'], 0, 1]); assert.ok(r.texts.length && r.texts.every((x) => /^zz new/.test(x)), JSON.stringify(r.texts));
  w.touch(H4, w.now); r = await round(w); assert.deepEqual(r.chats, ['agent-h4.jsonl'], 'a new time is read again'); nothing(await round(w), 'and quiet after it');
});

test('PSE-T2 §3 machine files: read when new, and only a new prompt is masked', async (t) => {
  const w = await world(t); const long = (i) => `zz-prompt ${i} ${'w'.repeat(500)}`; const list = Array.from({ length: 450 }, (_, i) => macAgent(`q${i}`, { prompt: long(i) })); const prompts = (r) => r.texts.filter((x) => x.startsWith('zz-prompt'));
  w.inbox('mac.json', macFile(list), w.now); let r = await round(w); assert.equal(prompts(r).length, 450); assert.equal(r.said.inboxRead, 1); nothing(await round(w), 'quiet');
  w.inbox('lap.json', macFile([macAgent('one', { prompt: long(1) })], 'lap'), w.now); r = await round(w); assert.deepEqual([r.boxes, r.said.inboxRead, r.chats, prompts(r).length], [['lap.json'], 1, [], 1]);
  list[7] = { ...list[7], prompt: long('seven') }; w.inbox('mac.json', macFile(list), w.now); r = await round(w); assert.deepEqual([r.boxes, r.said.inboxRead], [['mac.json'], 1]); assert.deepEqual(prompts(r), [long('seven')], 'one new prompt, one mask'); assert.match(w.row('mac-q7').prompt, /seven/);
  w.now += 10 * MIN; nothing(await round(w), 'the file goes stale by the clock');
});

test('PSE-T2 §4 a file that was not seen in a round is read again when it is back', async (t) => {
  // The folder is renamed, not the file: size, times and inode of the file stay, so only a dropped record makes the read.
  const w = await world(t); const parse = (o) => () => w.nu.parse(w.projects, w.now, o); await round(w); await round(w);
  w.move('-work-alpha', '../aside'); await round(w); w.move('../aside', '-work-alpha'); let r = await round(w);
  assert.deepEqual([...r.chats].sort(), [basename(P1), 'agent-h1.jsonl', 'agent-h2.jsonl', 'agent-h3.jsonl'].sort()); assert.equal(r.metas.length, 3); assert.equal(w.row(L1).state, 'ended');
  const since = parse({ since: w.now - 10 * MIN }); await round(w, since); r = await round(w); assert.ok(r.chats.includes(basename(P3)) && r.chats.includes(basename(H2)), `left out by since, then back: ${r.chats}`);
  w.inboxGone('mac.json'); await round(w); assert.equal(w.row('mac-m-a').state, 'ended');
  w.write(P1, [title('x'), user('y', T)], w.now); await round(w); nothing(await round(w), 'quiet at the end');
});

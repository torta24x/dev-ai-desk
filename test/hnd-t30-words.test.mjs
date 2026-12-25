// HND-T30 (T-0247) [sev:critical] the texts the desk types into a session: each names its run, folder and session, and holds nothing a pane reads as a key.
// Owner: "starting everything back with a proper prompt and information". A line that starts with "/" is a command to Claude; a line break in a shell comment runs what follows it.
// §1 pause · §2 cancel · §3 resume · §4 parked line
// §5 owner's word file · §6 no odd key in any text · §7 odd values handed in do no harm · §8 each text goes through the chat door unchanged
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { cleanText } from '../src/chat-pane.mjs';
import { tempDir } from './hnd-engine-box.mjs';

const words = () => import('../src/handover-words.mjs');
const run = 'H-20261224-231500-a1b2', name = 'wbs1221', dir = `/made/up/handover/${run}`, at = '2026-12-24T17:45:00.000Z';
const BASE = { run, dir, name, startedBy: 'owner', at, from: 'alpha', to: 'beta', flowAfter: 'advanced3', flow: 'advanced3', loadMax: 17, byDesk: false, door: 'cli' };
const KINDS = ['pauseText', 'cancelText', 'resumeText', 'parkedLine', 'ownerWord'];
const all = async (more = {}) => { const w = await words(); return Object.fromEntries(KINDS.map((k) => [k, w[k]({ ...BASE, ...more })])); };
const CONTROL = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/;
const order = (text, list) => { let from = 0; for (const x of list) { const i = text.indexOf(x, from); assert.notEqual(i, -1, `"${x}" is missing or stands too early`);
  from = i + x.length; } };

test('HND-T30 §1 the pause names run, starter, packet file and answer, and asks for each thing in order', async () => {
  const t = (await all()).pauseText; const first = t.trimStart().split('\n')[0];
  order(first, [`HANDOVER ${run}:`, 'automatic message', 'owner', 'account change', `${dir}/OWNER-WORD.md`]);
  order(t, ['1.', 'Start nothing new', 'session crons and loops', 'CRONS', 'not a reason to carry on', '2.', '10 minutes', '3.', `${dir}/packets/${name}.md`, '4.',
    `HANDOVER ${run} PACKET WRITTEN`, `HANDOVER ${run} REFUSED`]);
  assert.match(t, /no permission dialog/i); assert.match(t, /token, password, key or e-mail/i); assert.ok(t.includes('## REFUSED'));
  // The session is told the words that let it go on; they must be the words the two later texts begin with.
  for (const w of ['resume', 'cancelled']) assert.ok(t.includes(`HANDOVER ${run}: ${w}`), w);
  order(t, [`# HANDOVER PACKET ${run} ${name}`, '## STATUS', '## NEXT', '## AGENTS', '## WORKFLOWS', '## CRONS', '## BACKGROUND', '## OWNER QUESTIONS', `## END ${run}`]);
});
test('HND-T30 §2 the cancel names the run and says to carry on', async () => {
  const t = (await all()).cancelText.trimStart(); assert.ok(t.startsWith(`HANDOVER ${run}: cancelled`), t.slice(0, 60)); order(t, ['No account change', 'Carry on', 'NEXT']);
});
test('HND-T30 §3 the resume names account, flow, both papers, the load limit and the exact first line of the answer', async () => {
  const t = (await all()).resumeText.trimStart(); assert.ok(t.startsWith(`HANDOVER ${run}: resume`), t.slice(0, 60));
  order(t, ['same conversation', 'beta', 'advanced3', `${dir}/packets/${name}.md`, `${dir}/snapshot/${name}.md`, 'sha', 'one at a time', '17', 'start it again from its prompt']);
  assert.ok(t.split('\n').includes(`HANDOVER ${run} BACK ${name}`), 'the exact answer stands on a line of its own');
  assert.ok(!t.includes('18'), 'the limit comes from the config, not from the code');
  const desk = (await all({ byDesk: true })).resumeText; assert.notEqual(desk.trimStart(), t, 'a packet the desk made is said to be so');
  assert.match(desk, /desk made/i); assert.doesNotMatch(t, /desk made/i);
  order(desk, [`HANDOVER ${run} BACK ${name}`]);
});
test('HND-T30 §4 the parked line is one shell comment that does nothing when a shell reads it', async (t) => {
  const line = (await all()).parkedLine; assert.ok(line.startsWith(`# HANDOVER ${run} PARKED`), line); assert.ok(!/[\n\r]/.test(line)); order(line, ['Do not start claude here',
    `${dir}/CARD.txt`]);
  const box = tempDir(t); const r = spawnSync('/bin/bash', ['-c', line], { cwd: box, env: {}, encoding: 'utf8' }); assert.deepEqual([r.status, r.stdout, r.stderr], [0, '', '']);
});
test('HND-T30 §5 the owner file names run, starter, time and both accounts', async () => {
  const t = (await all()).ownerWord; for (const x of [run, 'owner', 'alpha', 'beta', 'advanced3']) assert.ok(t.includes(x), x); assert.match(t, /2026-12-2[45]/);
});
test('HND-T30 §6 no text holds a control or unseen character, and no line starts with a key Claude or a shell acts on', async () => {
  for (const byDesk of [false, true]) for (const [k, t] of Object.entries(await all({ byDesk }))) {
    assert.equal(typeof t, 'string', k); assert.ok(t.trim().length > 20, k); assert.doesNotMatch(t, CONTROL, k); assert.doesNotMatch(t,
      /undefined|null|NaN|\[object|\{\w+\}|<(?:run|dir|name|flow)/, k);
    for (const l of t.split('\n')) assert.doesNotMatch(l, /^\s*\//, `${k}: a line starts with "/": ${l}`);
    assert.doesNotMatch(t.trimStart(), /^[!/@&]/, `${k}: first key`); if (k !== 'parkedLine' && k !== 'ownerWord') assert.doesNotMatch(t.trimStart(), /^#/, `${k}: first key`);
  }
});
test('HND-T30 §7 a line break, Escape or shell word in a value never comes out: refused or cleaned', async (t) => {
  const w = await words(); const box = tempDir(t); const mark = join(box, 'ran'); const bad = [`x\ntouch ${mark}`, `x\r/exit`, 'x\u001b[200~', 'x\u0003', 'x\u2028/exit', 'x\u202ey'];
  for (const k of KINDS) for (const key of ['name', 'dir', 'startedBy', 'to', 'flow', 'run']) for (const v of bad) {
    const clean = w[k](BASE); assert.ok(clean, k); let out; try { out = w[k]({ ...BASE, [key]: v }); } catch { continue; } // refused is fine
    assert.doesNotMatch(out, CONTROL, `${k} ${key}`); assert.equal(out.split('\n').length, clean.split('\n').length, `${k} ${key}: a value made a line of its own`);
    for (const l of out.split('\n')) assert.doesNotMatch(l, /^\s*\//, `${k} ${key}`);
    if (k === 'parkedLine') spawnSync('/bin/bash', ['-c', out], { cwd: box, env: { PATH: '/usr/bin:/bin' } });
  }
  assert.ok(!existsSync(mark), 'a value in the parked line was run by the shell');
});
test('HND-T30 §8 the chat door leaves each typed text as it is, so its first words arrive whole', async () => {
  const t = await all(); for (const k of ['pauseText', 'cancelText', 'resumeText', 'parkedLine']) assert.ok(t[k], k);
  for (const k of ['pauseText', 'cancelText', 'resumeText', 'parkedLine']) assert.equal(cleanText(t[k]), t[k], k);
});

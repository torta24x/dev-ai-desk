// HND-T39 [sev:critical] Dev Desk T-0247: the desk and the engine, two real processes at one pane, never type at the same time.
// Owner words (verbatim): "this may happen multiple times on and off between accounts, so to be able to manage that well"
// HND-T39 s1 two processes at one moment: one text whole in the pane, the other queued with zero bytes.
// HND-T39 s2 while the desk holds the pane in the shared folder nothing is typed; when it lets go the message goes in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { hasTmux, nap, tmuxBox, until } from './fixtures/chat/tmux-box.mjs';
import { PATTERNS } from './fixtures/chat/pane-sim.mjs';

const skip = hasTmux ? false : 'tmux is not on this machine', opts = { skip, timeout: 240_000 };
const at = (f) => JSON.stringify(new URL(`../src/${f}`, import.meta.url).href);
// One process of its own: it loads, says it is there, waits for the start file, speaks once and prints the answer.
const CHILD = `import { execFile } from 'node:child_process'; import { existsSync, writeFileSync } from 'node:fs';
import { openChatPane, realExecIn } from ${at('chat-pane.mjs')}; import { openTalk } from ${at('handover-talk.mjs')};
const o = JSON.parse(process.argv[2]); const own = (a) => ['-L', o.sock, '-f', '/dev/null', ...a];
const exec = (cmd, a) => new Promise((res) => execFile('tmux', own(a), (e, stdout, stderr) => res({ code: e ? 1 : 0, stdout, stderr })));
const pane = openChatPane({ exec, execIn: (cmd, a, input) => realExecIn('tmux', own(a), input), ...o.patterns, lockDir: o.lockDir, sessionsDir: o.sessionsDir, settleMs: 400 });
const talk = openTalk({ pane, config: { startedBy: 'owner1', lockDir: o.lockDir } });
writeFileSync(o.go + '.' + o.n, ''); while (!existsSync(o.go)) await new Promise((r) => setTimeout(r, 5));
console.log(JSON.stringify(await talk.say({ session: o.session, text: o.text, n: o.n, startedBy: 'owner1' })));`;
async function rig(t) {
  const box = tmuxBox(t); const c = await box.claude('one', { ctl: { replyMs: 600_000 } }); const file = join(box.dir, 'speaker.mjs'); writeFileSync(file, CHILD);
  const lockDir = join(box.dir, 'locks'), go = join(box.dir, 'go'); mkdirSync(lockDir);
  const session = { name: 'one', pane: c.pane, claudePid: c.pid, procStart: c.session().procStart, sessionId: c.id, cwd: box.dir };
  const speak = (n, text) => new Promise((resolve, reject) => {
    const o = { sock: box.sock, patterns: PATTERNS, lockDir, sessionsDir: join(box.home, '.claude/sessions'), go, session, n, text };
    const p = spawn(process.execPath, [file, JSON.stringify(o)], { env: box.env }); let out = '', err = ''; p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (err += d));
    p.on('close', () => { try { resolve(JSON.parse(out)); } catch { reject(new Error(`the speaker did not answer: ${err.slice(0, 400)}`)); } });
  });
  const start = async (...ns) => { await until('the speakers are there', () => ns.every((n) => existsSync(`${go}.${n}`)), 60_000); writeFileSync(go, ''); };
  return { box, c, lockDir, speak, start };
}

test('HND-T39 s1 two at one moment', opts, async (t) => {
  const { box, c, speak, start } = await rig(t); const texts = { 900001: 'first '.repeat(60).trim(), 900002: 'second '.repeat(60).trim() };
  const both = Promise.all([speak(900001, texts[900001]), speak(900002, texts[900002])]); both.catch(() => {}); await Promise.race([start(900001, 900002), both]); const answers = await both;
  assert.deepEqual(answers.map((r) => r.state).sort(), ['queued', 'sent'], JSON.stringify(answers)); const n = answers[0].state === 'sent' ? 900001 : 900002;
  await until('one turn', () => c.did('submit').length === 1); await nap(200);
  assert.deepEqual(c.did('submit').map((e) => e.text), [`From the desk, owner1, P-${n}:\n${texts[n]}`], 'whole, and not mixed');
  assert.equal(c.bytes().toString('latin1').split('\x1b[200~').length - 1, 1, 'one paste reached the pane'); assert.ok(box.alive());
});
test('HND-T39 s2 the desk holds the pane', opts, async (t) => {
  const { c, lockDir, speak, start } = await rig(t); const lock = join(lockDir, `pane-${c.pane.slice(1)}.lock`); writeFileSync(lock, '1 made-up\n');
  const held = speak(900001, 'pause'); held.catch(() => {}); await Promise.race([start(900001), held]); assert.deepEqual(await held, { state: 'queued', why: 'pane_locked' });
  await nap(100); assert.equal(c.bytes().length, 0, 'zero bytes'); rmSync(lock);
  assert.equal((await speak(900001, 'pause')).state, 'sent'); await until('one turn', () => c.did('submit').length === 1); assert.equal(existsSync(lock), false, 'the lock is let go');
});

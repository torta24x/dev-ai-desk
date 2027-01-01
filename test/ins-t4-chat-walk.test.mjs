// INS-T4 [sev:normal] Dev Desk T-0425: the walk of a chat-only LLM (Path B of INSTALL-PROMPT.md), written out with pasted outputs.
// Owner words (lead, 1 Jan 2027, verbatim): "A plain chat LLM cannot run commands, so two paths ... a chat-only LLM walks the person step by step and checks each output they paste back."
// A real run in one other LLM is a hand check by the lead, not this test.
// §1 the good walk: for each step B1 to B7 a pasted output, and the check that the prompt names for it (the words are in the prompt; the output passes them)
// §2 the walk with "node: command not found" (two shells): the prompt names the fix line "Install Node 22 from https://nodejs.org"
// §3 the walk with the port in use: the real installer prints a STOP line, and the prompt names the fix: run again with --port
// §4 every step gives one command and waits: no step holds two commands to paste at once, and none asks for a secret
// Red first: INSTALL-PROMPT.md and scripts/install.mjs do not exist yet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT } from './fixtures/connectors-desk.mjs';

const prompt = () => { const f = join(ROOT, 'INSTALL-PROMPT.md'); assert.ok(existsSync(f), 'INSTALL-PROMPT.md must exist at the repo root'); return readFileSync(f, 'utf8'); };
const pathB = (text) => { const i = text.indexOf('## Path B'), j = text.indexOf('\n## ', i + 5); assert.ok(i >= 0, 'a "Path B" section'); return text.slice(i, j < 0 ? undefined : j); };
const stepOf = (b, n) => { const m = new RegExp(`^B${n}\\.[\\s\\S]*?(?=^B${n + 1}\\.|$(?![\\s\\S]))`, 'm').exec(b); assert.ok(m, `step B${n} in the prompt`); return m[0]; };

// What a person pastes back, and the rule of the prompt that it must pass. `names` = words that the step must hold in the prompt.
const WALK = [
  { n: 1, names: [/node --version/, /v22\.13/], good: 'v22.23.2', rule: (o) => { const [a, b] = /^v(\d+)\.(\d+)/.exec(o.trim())?.slice(1).map(Number) ?? []; return a > 22 || (a === 22 && b >= 13); } },
  { n: 2, names: [/git --version/], good: 'git version 2.43.0', rule: (o) => /^git version \d/.test(o.trim()) },
  { n: 3, names: [/git clone https:\/\/github\.com\/torta24x\/dev-ai-desk\.git/, /fatal/], good: "Cloning into 'dev-ai-desk'...\nremote: Enumerating objects: 100, done.", rule: (o) => !/^fatal/m.test(o.trim().split('\n').at(-1)) },
  { n: 4, names: [/node scripts\/install\.mjs/, /STOP/], good: 'OK node v22.23.2\nOK git 2.43.0\nOK folder /home/someone/dev-ai-desk\nOK can write /home/someone/dev-ai-desk\nOK port 4780 is free\nOK wrote config.json\nNEXT npm start', rule: (o) => !/^STOP/m.test(o) },
  { n: 5, names: [/npm start/, /Dev Desk on http:\/\/127\.0\.0\.1:/], good: 'Dev Desk on http://127.0.0.1:4780', rule: (o) => /Dev Desk on http:\/\/127\.0\.0\.1:\d+/.test(o) },
  { n: 6, names: [/node src\/passcode\.mjs owner/, /saved for owner/], good: 'Passcode (12+ characters): Again: saved for owner', rule: (o) => /saved for owner/.test(o) },
  { n: 7, names: [/127\.0\.0\.1/, /empty board/], good: 'I see a board with the tabs Board, Flow and no tickets.', rule: (o) => /board/i.test(o) },
];

test('INS-T4 §1: the good walk: each pasted output passes the check the prompt names', () => {
  const b = pathB(prompt());
  for (const s of WALK) { const step = stepOf(b, s.n); for (const re of s.names) assert.match(step, re, `B${s.n} names ${re}`); assert.ok(s.rule(s.good), `B${s.n}: the pasted output passes its rule`); }
  assert.match(b, /one command|one step|Give one command/i, 'the chat gives one command and waits');
});

test('INS-T4 §2: "node: command not found" ends in the fix line of the prompt', () => {
  const b = pathB(prompt()); const b1 = stepOf(b, 1);
  for (const pasted of ['bash: node: command not found', 'zsh: command not found: node', "'node' is not recognized as an internal or external command"]) { assert.ok(!WALK[0].rule(pasted), `the rule refuses: ${pasted}`); }
  assert.match(b1, /Install Node 22 from https:\/\/nodejs\.org\. Then run it again\./); assert.match(b1, /Not found|lower number|missing/i, 'B1 says what to do with a missing Node');
  const old = 'v20.11.1'; assert.ok(!WALK[0].rule(old), 'an older Node fails the rule too');
});

test('INS-T4 §3: a port in use: the real installer says STOP with the other port, and the prompt names that fix', async (t) => {
  const b4 = stepOf(pathB(prompt()), 4); assert.match(b4, /--port 4781/); assert.match(b4, /Port in use/i);
  const home = mkdtempSync(join(tmpdir(), 'desk-ins4-')); t.after(() => rmSync(home, { recursive: true, force: true }));
  const hold = createServer(); await new Promise((ok) => hold.listen(0, '127.0.0.1', ok)); t.after(() => hold.close()); const port = hold.address().port;
  const out = await new Promise((ok) => { const c = spawn(process.execPath, [join(ROOT, 'scripts/install.mjs'), '--port', String(port), '--home', home], { env: { PATH: process.env.PATH, HOME: home } }); let s = ''; c.stdout.on('data', (d) => (s += d)); c.stderr.on('data', (d) => (s += d)); c.on('exit', (status) => ok({ status, s })); });
  assert.equal(out.status, 1, out.s); const stop = out.s.split('\n').find((l) => /^STOP/.test(l)); assert.match(stop, new RegExp(`^STOP port ${port} is in use: run again with --port \\d+$`), stop);
  assert.ok(!WALK[3].rule(out.s), 'the chat sees a STOP line and does not go on');
});

// Each "Now this:" is a turn of its own.
test('INS-T4 §4: one command at a time, and never a secret', () => {
  const b = pathB(prompt());
  for (let n = 1; n <= 7; n++) { const cmds = [...stepOf(b, n).replace(/Now this: `[^`]+`/g, 'Now this: one').matchAll(/`([^`]+)`/g)].map((m) => m[1]).filter((c) => /^(node|git|npm|cd|ssh)\b/.test(c)); assert.ok(cmds.length <= 2, `B${n}: ${cmds.length} commands at once: ${cmds.join(' | ')}`); }
  assert.ok(!/(?<!not )paste (the|your) (token|password|passcode|key)|send (me|it) (the|your) (token|password|passcode|key)/i.test(b), 'Path B asks for no secret'); assert.match(b, /Do not paste the passcode here/);
});

test('INS-T4 §5: the folder is there from before: it is brought up to date, one command at a time', () => {
  const b3 = stepOf(pathB(prompt()), 3), at = b3.indexOf('"already exists"'); assert.ok(at > 0); const rest = b3.slice(at);
  assert.match(rest, /Now this: `cd ~\/dev-ai-desk`[\s\S]*Now this: `git pull`/); assert.doesNotMatch(rest, /cd ~\/dev-ai-desk[^`]*(?:&&|;)/);
});

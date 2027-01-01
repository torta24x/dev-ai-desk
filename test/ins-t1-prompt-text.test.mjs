// INS-T1 [sev:high] Dev Desk T-0425: the install prompt, one text that a person copies into any AI chat and that ends with a running desk.
// Owner words (2027-01-01, verbatim): "I want a prompt that can be given to any LLM, maybe DeepSeek, maybe Claude or ChatGPT. For anyone to just copy that, paste it into their LLM chat session, and it will install and set up the complete DevDesk for them"
// Owner words (2027-01-01, verbatim): "I think all the details can be shared on LLM in their chat session."
// INS-T1 s1 at the root, plain text, under the limit of the route, one address of ours. s2 the example file in it passes checkFile, every secret "set later".
// INS-T1 s3 both paths, a system step first, and what to see at each step. s4 each connection detail is asked and may be skipped.
// INS-T1 s5 no secret: the rule, what to do after a slip, never asked for, no token shape. s6 no step with more rights; every file and command in it is real.
// INS-T1 s7 a port that is not 4780 reaches every command line.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkFile, KINDS, LATER, looksSecret } from '../src/connectors-contract.mjs';

const ROOT = join(import.meta.dirname, '..'), FILE = join(ROOT, 'INSTALL-PROMPT.md');
const text = existsSync(FILE) ? readFileSync(FILE, 'utf8') : '';
const part = (head) => { const at = text.indexOf(`\n## ${head}`); assert.ok(at >= 0, `a part "${head}"`); const end = text.indexOf('\n## ', at + 5); return text.slice(at, end < 0 ? undefined : end); };
const steps = (head, sign) => part(head).split(new RegExp(`\n(?=${sign}\\d+\\. )`)).slice(1);
const flat = (s) => s.replace(/\s+/g, ' ');

test('INS-T1 s1 one plain text at the root of the repo', () => {
  assert.ok(text, 'INSTALL-PROMPT.md is at the root');
  assert.ok(Buffer.byteLength(text) < 40_000, 'under 40,000 bytes'); assert.doesNotMatch(text, /[^\x0a\x20-\x7e]/, 'plain ASCII: it must survive any chat box');
  assert.doesNotMatch(text, /!\[|<img|\]\(/, 'no picture and no hidden link');
  const ours = [...text.matchAll(/https?:\/\/[^\s`"'),]+/g)].map((m) => m[0].replace(/\.$/, '')).filter((u) => !/^https?:\/\/(?:127\.0\.0\.1|desk\.example\.com|nodejs\.org|git-scm\.com)/.test(u));
  assert.deepEqual([...new Set(ours)], ['https://github.com/torta24x/dev-ai-desk.git'], 'the clone address is the only thing of ours');
});

test('INS-T1 s2 the example block is a file that the import takes', () => {
  const blocks = [...text.matchAll(/```json\n([\s\S]*?)```/g)]; assert.equal(blocks.length, 1, 'one json block');
  const data = JSON.parse(blocks[0][1]), said = checkFile(data); assert.deepEqual(said.faults, []); assert.equal(said.ok, true);
  const kinds = data.connectors.map((c) => c.kind); for (const k of ['repo', 'server', 'github', 'claude', 'public']) assert.ok(kinds.includes(k), `an example of ${k}`);
  assert.equal(data.connectors.find((c) => c.kind === 'repo').name, 'my-app'); assert.equal(data.connectors.find((c) => c.kind === 'repo').dev, 'origin/main');
  assert.equal(data.connectors.find((c) => c.kind === 'public').port, 4781, 'without a port the desk opens no public listener');
  let secrets = 0; for (const c of data.connectors) for (const f of KINDS[c.kind].fields.filter((x) => x.secret && c[x.key] !== undefined)) { secrets++; assert.equal(c[f.key], LATER); }
  assert.ok(secrets > 0, 'the example shows what "set later" looks like');
});

test('INS-T1 s3 a step for the system, then two paths, and each step says what the person sees', () => {
  const heads = [...text.matchAll(/^## (.+)$/gm)].map((m) => m[1]); const at = (re) => { const i = heads.findIndex((h) => re.test(h)); assert.ok(i >= 0, String(re)); return i; };
  assert.ok(at(/^Rules/) < at(/^First step/) && at(/^First step/) < at(/^First question/) && at(/^First question/) < at(/^Path A/) && at(/^Path A/) < at(/^Path B/) && at(/^Path B/) < at(/^Collect/) && at(/^Collect/) < at(/^Print the file/) && at(/^Print the file/) < at(/^The end/));
  const first = flat(part('First step')); for (const re of [/Windows/, /macOS/, /Linux/, /server/, /ssh/, /not tried on Windows/, /WSL/, /Ubuntu/, /open.{0,40}terminal/i]) assert.match(first, re);
  const a = steps('Path A', 'A'), b = steps('Path B', 'B'); assert.ok(a.length >= 7 && b.length >= 7, `${a.length} and ${b.length} steps`);
  for (const [i, s] of b.entries()) assert.match(flat(s), /They (?:must |should )?see|One of its lines must be|It must show/, `B${i + 1} says what comes back`);
  for (const all of [a, b]) { const s = flat(all.join(' ')); for (const re of [/node --version/, /v22\.13/, /git --version/, /git clone/, /node scripts\/install\.mjs/, /npm start/, /Dev-orch on http:\/\/127\.0\.0\.1:/, /node src\/passcode\.mjs owner/, /saved for owner/]) assert.match(s, re); }
  assert.doesNotMatch(text, /[Ii]t must print/, 'other lines come with it: "One of its lines must be"');
  assert.match(flat(part('The end')), /\/settings\/connectors/); assert.match(flat(part('The end')), /zero connectors/); assert.match(flat(part('The end')), /checklist/);
});

test('INS-T1 s4 each detail is asked, one at a time, and each may be skipped', () => {
  const c = flat(part('Collect')); assert.match(c, /one at a time/); assert.match(c, /"skip"/);
  for (const re of [/code folders/, /full path/, /git (?:URL|address)/i, /owner\/name/, /host name/, /ssh port/, /ssh user/, /key FILE/, /GitHub user name/, /Claude folder/, /https address/]) assert.match(c, re);
  assert.match(c, /between \/\/ and @.{0,60}leave that part out/i); assert.match(c, /If ssh asks for a password, type it in the terminal only/);
  assert.match(text, /gh auth login/); assert.match(flat(text), /code (?:that )?it shows is not pasted here/);
});

test('INS-T1 s5 nobody is asked for a secret, and a slip has an answer', () => {
  const rules = flat(part('Rules')); assert.match(rules, /Never ask for a token, a password, a passcode or a private key/); assert.match(rules, /Never let the person paste one/);
  assert.match(rules, /Make a new one/); assert.match(rules, /delete the old one/); assert.match(rules, /never open, print or copy a key file, an \.env file, a token file or the folder ~\/\.ssh/);
  assert.match(rules, /in the person's own browser, on the Connectors page/);
  for (const word of text.split(/\s+/)) assert.equal(looksSecret(word), false, 'a token shape in the text');
  // A sentence that wants something given here may not name a secret, unless it is the sentence that forbids it.
  const asks = flat(text).split(/(?<=[.?!:])\s+/).filter((s) => /\b(?:token|password|passcode|private key|secret)\b/i.test(s) && /\b(?:paste|tell me|give me|send me|share|what is your)\b/i.test(s));
  for (const s of asks) assert.match(s, /\b(?:not|never|no)\b/i, `asks for a secret: ${s}`);
  for (const head of ['Path A', 'Path B']) assert.match(flat(part(head)), /(?:must not tell me the passcode|[Dd]o not paste the passcode)/);
  assert.match(flat(steps('Path A', 'A').join(' ')), /Do NOT set the passcode yourself/); assert.match(flat(part('Print the file')), /dry run only/);
  assert.doesNotMatch(text, /set-secret|DESK_TOKEN|GH_TOKEN|git remote -v`? shows/);
});

test('INS-T1 s6 no step wants more rights, and what the text names is real', () => {
  assert.equal((text.match(/sudo/gi) ?? []).length, 1, 'only in the sentence that forbids it'); assert.match(part('Rules'), /No sudo in any step here/);
  assert.doesNotMatch(text, /\b(?:apt(?:-get)?|brew|dnf|yum) install|rm -|curl [^\n]*\|\s*(?:ba)?sh/);
  const mine = new Set([...text.matchAll(/\b((?:src|scripts|docs)\/[\w.-]+\.(?:mjs|md))\b/g)].map((m) => m[1])); assert.ok(mine.size >= 4);
  for (const f of mine) assert.ok(existsSync(join(ROOT, f)), `${f} is in the repo`);
  assert.match(readFileSync(join(ROOT, '.gitignore'), 'utf8'), /^desk-connectors\.json$/m, 'the file of the person never gets into git');
});

test('INS-T1 s7 another port: remembered, and in front of every command line', () => {
  const t = flat(text); assert.match(t, /[Rr]emember the port that the installer printed \(4780 unless it said another\)/);
  for (const cmd of ['connector import desk-connectors.json --dry-run', 'connector import desk-connectors.json']) {
    assert.ok(text.includes(`\`DESK_USER=owner node src/cli.mjs ${cmd}\``), `the form of 4780: ${cmd}`);
    assert.ok(text.includes(`\`DESK_URL=http://127.0.0.1:<port> DESK_USER=owner node src/cli.mjs ${cmd}\``), `the form of another port: ${cmd}`);
  }
  const five = flat(part('Collect')).split(' 5. ')[1]; assert.match(five, /port/); assert.match(five, /4781/); assert.match(five, /other than <port>/, 'the desk itself can have 4781');
  for (const m of text.matchAll(/node src\/cli\.mjs/g)) assert.match(text.slice(m.index - 16, m.index), /DESK_USER=owner $/, 'never without the name');
});

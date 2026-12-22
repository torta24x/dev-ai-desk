// BMV-T4 [sev:critical] Dev Desk T-0214: no secret reaches a ticket through a plan agent's prompt.
// Owner words (2026-12-22, verbatim): "major ambigity , there are 18 agnt running in activity but in barod there is only 1 task in review , are we failing to add task while wortking /retro"
// BMV-T4 s1 each kind of secret is masked, paths and words stay. s2 the length limit never cuts a character in half.
// BMV-T4 s3 the prompt that /api/board sends is the masked one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rig, load } from './fixtures/bmv/desk.mjs';
import { createDeskServer } from '../src/server.mjs';

// Made up, and joined here so that no scanner takes this file for a leak.
const j = (...x) => x.join(''); const A = 'Qq7Zz8Ww9Ee1Rr2Tt3Yy4Uu5Ii6Oo7Pp8';
const SECRETS = { 'a model key': j('sk-', 'ant-', 'api03-', A), 'a GitHub token': j('gh', 'p_', A.slice(0, 34)), 'a cloud key': j('AK', 'IA', 'Q7Z8W9E1R2T3Y4U5'), 'a signed token': j('ey', 'JhbGciOiJIUzI1NiJ9', '.ey', 'JzdWIiOiIxMjM0NTY3ODkwIn0.', 'c2lnbmF0dXJlLXBhcnQtaGVyZQ') };
const LINES = { password: [`password=${j('Tr0ub', 'adour9x')}`, j('Tr0ub', 'adour9x')], bearer: [`Authorization: Bearer ${A}`, A], 'a database address': [`postgres://desk:${j('Hx9', 'kLm22pq')}@db.example:5432/app`, j('Hx9', 'kLm22pq')],
  'a KEY=value line': [`STRIPE_SECRET_KEY=${j('wJal', 'rXUtnFEMIK7')}`, j('wJal', 'rXUtnFEMIK7')], email: [`ask ${j('casey', '@', 'example.org')} first`, j('casey', '@', 'example.org')],
  'a private key block': [[j('-----BEGIN ', 'RSA PRIVATE KEY-----'), j('MIIEow', 'IBAAKCAQEA7bq'), j('Zk3vPq', 'LmNoPqRsTuVwXy'), j('-----END ', 'RSA PRIVATE KEY-----')].join('\n'), j('Zk3vPq', 'LmNoPqRsTuVwXy')] };
const ALL = [...Object.entries(SECRETS).map(([k, v]) => [k, `use ${v} now`, v]), ...Object.entries(LINES).map(([k, [line, v]]) => [k, line, v])];

test('BMV-T4 s1 every kind of secret is masked; the lines around it stay', async () => {
  const { maskPrompt } = await load();
  for (const [what, line, secret] of ALL) { const out = maskPrompt(`Step one: read the plan\n${line}\nStep two: build it`); assert.ok(!out.includes(secret), what); assert.match(out, /^Step one: read the plan\n/, what); assert.match(out, /\nStep two: build it$/, what); }
});
test('BMV-T4 s1 paths, branches and ticket keys stay; a home folder becomes ~', async () => {
  const { maskPrompt } = await load(); const home = j('/ho', 'me/casey/code/desk/src/store.mjs');
  const out = maskPrompt(`Edit src/auto-move.mjs and /opt/desk/app/server.mjs\nand ${home}\non branch feature/2026-12-22-t0214 for T-0214`);
  assert.equal(out, 'Edit src/auto-move.mjs and /opt/desk/app/server.mjs\nand ~/code/desk/src/store.mjs\non branch feature/2026-12-22-t0214 for T-0214');
});
test('BMV-T4 s2 cut at 20000 characters, never through a pair', async () => {
  const { maskPrompt, PROMPT_LIMIT } = await load(); assert.equal(PROMPT_LIMIT, 20000); assert.equal(maskPrompt('word '.repeat(9000)).length, 20000);
  const half = maskPrompt('a'.repeat(9) + '\u{1F600}' + 'b', 10); assert.equal(half, 'a'.repeat(9)); assert.equal(maskPrompt('a'.repeat(8) + '\u{1F600}' + 'b', 10), 'a'.repeat(8) + '\u{1F600}');
});
test('BMV-T4 s2 a secret that lies across the limit does not leave its first part', async () => {
  const { maskPrompt } = await load(); const key = SECRETS['a model key']; const out = maskPrompt('x '.repeat(9990) + key + ' end'); assert.ok(out.length <= 20000); assert.ok(!out.includes(key.slice(0, 14)), out.slice(-30));
});
test('BMV-T4 s3 /api/board sends the masked prompt', async (t) => {
  const g = await rig(t); const key = g.ticket({ prompt: null }); g.agent(`plan ${key} r1`, { state: 'ended', prompt: ['Build the page', ...ALL.map((x) => x[1]), 'in src/page.mjs'].join('\n') }); g.agent(`build ${key}`, { branch: 'work/one' }); g.round(); assert.equal(g.status(key), 'building');
  const server = createDeskServer(g.store); await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  for (const path of ['/api/board', `/api/tickets/${key}`]) { const text = await (await fetch(`http://127.0.0.1:${server.address().port}${path}`, { headers: { 'x-desk-user': 'pat' } })).text(); assert.match(text, /Build the page/); assert.match(text, /in src\/page\.mjs/); for (const [what, , secret] of ALL) assert.ok(!text.includes(secret), `${path}: ${what}`); }
});
test('BMV-T4 s1 pass=, invisible and direction marks, and the line after a word such as Key:', async () => {
  const { maskPrompt } = await load(); const pw = j('Zq81', 'mmTop4'); assert.ok(!maskPrompt(`log in with pass=${pw} then go on`).includes(pw));
  const out = maskPrompt('Edit \u202Esrc/a.mjs\u2069 and\u200B src/b.mjs\uFEFF'); assert.equal(out, 'Edit src/a.mjs and src/b.mjs');
  const key = SECRETS['a model key']; const hidden = maskPrompt(`use ${key.slice(0, 9)}\u200B${key.slice(9)} now`); assert.ok(!hidden.includes(key.slice(12)), 'a mark inside a secret does not save it');
  for (const [what, v] of Object.entries(SECRETS)) for (const p of [`/opt/desk/${v}/x`, `~/desk/${v}`, `/var/run?token=${v}`]) assert.ok(!maskPrompt(`open ${p} now`).includes(v), `${what} inside a folder name`);
  assert.equal(maskPrompt('Step 0 in ~/desk/src, then 1, 2 and 10 in /opt/desk/app'), 'Step 0 in ~/desk/src, then 1, 2 and 10 in /opt/desk/app', 'numbers beside folders');
  for (const word of ['Key:', 'Token:', 'API key:', 'Password:']) assert.match(maskPrompt(`${word}\nRead the plan first\nThen build`), /\nRead the plan first\nThen build$/, word);
});

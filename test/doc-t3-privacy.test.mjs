// DOC-T3 [sev:critical] Dev Desk T-0241: private text stays with an owner at the local address.
// Owner words (verbatim): "all of the MD files, how they are interconnected ... in UML diagram"
// Lead ruling (plan 10): owner only, local listener only; tokens, secrets, e-mail addresses and the home name are masked.
// DOC-T3 s1 the public listener: 401, 403, or "on: false"; nothing else, also when it is wired wrong.
// DOC-T3 s2 the tab off, and a local person who is no owner. s3 only an id of the last scan opens a file.
// DOC-T3 s4 what changed after the scan: a link, a folder, a pipe, a file that grows, also between the check and the open.
// DOC-T3 s5 the mask on the text, on names, folders, labels, purposes and on the flow answer.
// DOC-T3 s5d a secret that is written like a link target: no answer shows it, in no field, also past the cut.
// DOC-T3 s4e a hard link is not read. s5e secrets in lists, tables without a rule, HTML, words and a bare key; plain text stays.
// DOC-T3 s6 the cut: a whole character, and no piece of a secret at the cut.
// DOC-T3 s7 no answer and no log line holds the folder or the home name. s8 headers, no 304.
// DOC-T3 s9 the log of a failed scan and a config error.
// DOC-T3 s10 (2026-12-25, T-0251) the headings, new in the map and the file answer, are masked over the whole desk; every form: DFM-T2.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs, { appendFileSync, linkSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { PASS, ROUTES, docsDesk } from './fixtures/docs/docs-desk.mjs';
import { LIMITS, fileId, homeOf, load, makeHomes, scan, write } from './fixtures/docs/homes.mjs';

const PEEK = '/api/docs?peek=1'; const ALL = [PEEK, ...ROUTES]; const ROOT = new URL('..', import.meta.url).pathname;
const code = (r) => [r.status, r.json?.error]; const file = (x, id, who = 'owner1') => x.call('local', who, 'GET', `/api/docs/file?id=${id}`);
const TOKEN = `${'gh' + 'p_'}${'Q7wE9r'.repeat(6)}`, EMAIL = `kim.reed${'@'}mail.example.test`;
const parse = (v) => (typeof v === 'string' ? JSON.parse(v) : v);
// a desk whose first home "h" holds these files
async function small(t, files, more = {}) {
  const root = homeOf(t, files); const homes = [{ id: 'h', label: 'H', kind: 'rule', root: join(root, 'h'), include: ['**/*.md'], ...more.home }];
  return docsDesk(t, { ...more, home: { root, docs: { enabled: true, refreshMs: 10000, homes }, expect: {} } });
}

test('DOC-T3 s1 the public listener gives nothing', async (t) => {
  const x = await docsDesk(t); const m = await x.map(); const paths = [...ALL, `/api/docs/file?id=${m.files[0].id}`, `/api/docs/map?have=${m.map.stamp}`];
  for (const p of paths) for (const h of [{}, { 'x-desk-user': 'owner1' }]) { const r = await x.call('public', null, 'GET', p, h); assert.deepEqual(code(r), [401, 'not_signed_in'], p); }
  for (const who of ['owner1', 'guest1']) { const k = await x.call('public', who, 'GET', PEEK); assert.equal(k.status, 200); assert.deepEqual(k.json, { on: false, why: 'address' }, 'no count, no stamp'); for (const p of paths.slice(1)) assert.deepEqual(code(await x.call('public', who, 'GET', p, { 'x-desk-user': 'owner1' })), [404, 'docs_off'], `${who} ${p}`); }
  for (const method of ['POST', 'PUT', 'DELETE', 'HEAD']) { const r = await x.call('public', 'owner1', method, '/api/docs/map'); assert.equal(r.status, 404, method); }
  const board = await x.call('public', 'owner1', 'GET', '/api/board'); assert.equal(board.status, 200); assert.ok(!board.text.includes(x.root) && !board.text.includes('skipFolders') && !('docs' in board.json.config), 'the board names no home');
});
test('DOC-T3 s1b behind Access', async (t) => {
  const x = await docsDesk(t, { access: true }); await x.ready();
  for (const p of ALL) { assert.deepEqual(code(await x.call('public', null, 'GET', p)), [403, 'access_required'], p); assert.deepEqual(code(await x.call('public', null, 'GET', p, { cookie: await x.cookie('owner1') })), [403, 'access_required'], 'a session alone'); assert.deepEqual(code(await x.call('public', null, 'GET', p, x.token('owner1'))), [401, 'not_signed_in'], 'a token alone'); assert.deepEqual(code(await x.call('public', 'owner1', 'GET', p, x.token('guest1'))), [401, 'not_signed_in'], 'the token of another person'); }
  assert.deepEqual((await x.call('public', 'owner1', 'GET', PEEK)).json, { on: false, why: 'address' }); for (const p of ROUTES) assert.deepEqual(code(await x.call('public', 'owner1', 'GET', p)), [404, 'docs_off']);
});
test('DOC-T3 s1c a public listener that is handed the docs by mistake still gives nothing', async (t) => {
  const x = await docsDesk(t, { wire: (docs) => ({ docs }) }); const m = await x.map();
  assert.deepEqual((await x.call('public', 'owner1', 'GET', PEEK)).json, { on: false, why: 'address' }); for (const p of ['/api/docs/map', '/api/docs/flows', `/api/docs/file?id=${m.files[0].id}`]) assert.deepEqual(code(await x.call('public', 'owner1', 'GET', p)), [404, 'docs_off'], p);
  const line = readFileSync(join(ROOT, 'src/server.mjs'), 'utf8').split('\n').find((l) => l.includes('publicMode: true,') && l.includes('createDeskServer')); assert.match(line, /\{ \.\.\.both,/); assert.doesNotMatch(line, /[{,]\s*docs\s*[,}:]/, 'and the start of the desk does not hand it over'); // 2027-01-01 (T-0425): the parts of the public listener come from the registry: MOD-T8
});
test('DOC-T3 s2 off, and a person who is no owner', async (t) => {
  const off = await docsDesk(t, { docs: null }); for (const side of ['local', 'public']) { const k = await off.call(side, 'owner1', 'GET', PEEK); assert.equal(k.status, 200); assert.deepEqual(k.json, { on: false }); for (const p of ROUTES) assert.deepEqual(code(await off.call(side, 'owner1', 'GET', p)), [404, 'docs_off'], `${side} ${p}`); }
  const x = await docsDesk(t); const m = await x.map(); const words = (await off.call('local', 'owner1', 'GET', '/api/docs/map')).text;
  for (const who of ['guest1', 'agent1']) { assert.deepEqual((await x.call('local', who, 'GET', PEEK)).json, { on: false, why: 'owner' }); for (const p of ['/api/docs/map', `/api/docs/map?have=${m.map.stamp}`, '/api/docs/flows', `/api/docs/file?id=${m.files[0].id}`]) { const r = await x.call('local', who, 'GET', p); assert.deepEqual(code(r), [404, 'docs_off'], `${who} ${p}`); assert.equal(r.text, words, 'the same words as off'); } }
  for (const p of ALL) { assert.equal((await x.call('local', null, 'GET', p)).status, 403); assert.equal((await x.call('local', 'stranger', 'GET', p)).status, 403); assert.deepEqual(code(await x.call('local', 'owner1', 'GET', p, { host: 'evil.example.test' })), [403, 'bad_host']); assert.deepEqual(code(await x.call('local', 'owner1', 'GET', p, { origin: 'https://evil.example.test' })), [403, 'bad_host']); }
  for (const method of ['POST', 'PUT', 'DELETE']) assert.deepEqual(code(await x.call('local', 'owner1', method, '/api/docs/map')), [404, 'not_found'], method); assert.deepEqual(code(await x.call('local', 'owner1', 'GET', '/api/docs/other')), [404, 'not_found']);
  assert.ok(!(await x.call('local', 'guest1', 'GET', '/api/board')).text.includes(x.root));
});
test('DOC-T3 s3 an id, never a path', async (t) => {
  const x = await small(t, { 'h/a.md': '# A', 'h/gone.md': '# GONE-TEXT', 'far/p.md': '# FAR-TEXT', 'h/not.txt': 'TXT-TEXT' }); const m = await x.map(); const good = m.file('h/a.md').id; assert.equal((await file(x, good)).status, 200);
  const far = join(x.root, 'far/p.md'); const bad = ['', 'a.md', 'h/a.md', '../far/p.md', far, encodeURIComponent(far), encodeURIComponent('../far/p.md'), '..%2ffar%2fp.md', '%252e%252e%252ffar', '~/far/p.md', `${good}/../x`, `${good}%00`, `${good}%0a`, good.toUpperCase(), `${good}0`, good.slice(0, -1), `file://${far}`, '__proto__', `${good}&id=${far}`, `${far}&id=${good}`];
  for (const id of bad) { const r = await file(x, id); assert.deepEqual(code(r), [400, 'bad_query'], id); assert.ok(!/TEXT|# A/.test(r.text) && !r.text.includes(x.root), id); } assert.equal((await x.call('local', 'owner1', 'GET', '/api/docs/file')).status, 400);
  for (const id of ['f_000000000000', fileId('h', 'not.txt'), fileId('h', '../far/p.md'), fileId('far', 'p.md'), m.packages[0].id.replace('p_', 'f_')]) assert.deepEqual(code(await file(x, id)), [404, 'not_found'], id);
  for (const p of ['/api/docs/..%2f..%2ffar%2fp.md', '/api/docs/file/a.md', '/api/docs/file?path=h/a.md', '/docs/config.md', '/src/docs-api.mjs', '/api/docs/map/../../../config.json']) { const r = await x.call('local', 'owner1', 'GET', p); assert.ok(r.status === 404 || r.status === 400, `${p} ${r.status}`); }
  rmSync(join(x.root, 'h/gone.md')); const r = await file(x, m.file('h/gone.md').id); assert.deepEqual(code(r), [404, 'not_found']); assert.equal(r.text, (await file(x, 'f_000000000000')).text, 'gone and never there read the same');
});
test('DOC-T3 s4 a link, a folder or a pipe put there after the scan is not read', { timeout: 60000 }, async (t) => {
  const x = await small(t, { 'h/link.md': '# L', 'h/dir/in.md': '# D', 'h/pipe.md': '# P', 'h/fold.md': '# F', 'h/ok.md': '# OK', 'far/link.md': '# FAR-TEXT', 'far/in.md': '# FAR-TEXT' }); const m = await x.map(); const h = (p) => join(x.root, 'h', p); const id = (k) => m.file(`h/${k}`).id;
  rmSync(h('link.md')); symlinkSync(join(x.root, 'far/link.md'), h('link.md')); renameSync(h('dir'), join(x.root, 'moved')); symlinkSync(join(x.root, 'far'), h('dir')); rmSync(h('fold.md')); mkdirSync(h('fold.md'));
  for (const k of ['link.md', 'dir/in.md', 'fold.md']) { const r = await file(x, id(k)); assert.deepEqual(code(r), [404, 'not_found'], k); assert.ok(!r.text.includes('FAR-TEXT')); }
  rmSync(h('pipe.md')); execFileSync('mkfifo', [h('pipe.md')]); const t0 = Date.now(); assert.deepEqual(code(await file(x, id('pipe.md'))), [404, 'not_found'], 'a pipe'); assert.ok(Date.now() - t0 < 3000, 'and at once'); assert.equal((await file(x, id('ok.md'))).status, 200, 'the next file still opens');
  renameSync(join(x.root, 'h'), join(x.root, 'h-old')); mkdirSync(join(x.root, 'evil')); writeFileSync(join(x.root, 'evil/ok.md'), '# FAR-TEXT'); symlinkSync(join(x.root, 'evil'), join(x.root, 'h')); const r = await file(x, id('ok.md')); assert.ok(!r.text.includes('FAR-TEXT'), 'the home folder itself became a link');
});
test('DOC-T3 s4b a link put there between the check and the open is not followed', async (t) => {
  const root = homeOf(t, { 'h/a.md': '# A', 'far/x.md': '# FAR-TEXT' }); const m = await scan(root, [['h', 'rule', ['*.md']]]); const { readDoc } = await load('docs-scan.mjs', 'readDoc'); const a = join(root, 'h/a.md'), entry = m.ids.get(fileId('h', 'a.md'));
  assert.match(parse(readDoc(entry, { maxFileBytes: 4096, home: root })).text, /# A/); let swapped = 0; const kept = {};
  for (const n of ['realpathSync', 'lstatSync', 'statSync']) { kept[n] = fs[n]; fs[n] = Object.assign(function (...v) { const r = kept[n].apply(this, v); if (String(v[0]) === a && !swapped) { swapped = 1; rmSync(a); symlinkSync(join(root, 'far/x.md'), a); } return r; }, kept[n]); }
  syncBuiltinESMExports(); let out = null; try { out = readDoc(entry, { maxFileBytes: 4096, home: root }); } catch { /* refused */ } finally { Object.assign(fs, kept); syncBuiltinESMExports(); }
  assert.equal(swapped, 1, 'the file is checked before it is opened'); assert.ok(!String(typeof out === 'string' ? out : JSON.stringify(out)).includes('FAR-TEXT'));
});
test('DOC-T3 s4c a file that grew is read to the limit', async (t) => {
  const x = await small(t, { 'h/a.md': '# A\n' }, { docs: { maxFileBytes: 4096 } }); const id = (await x.map()).file('h/a.md').id; appendFileSync(join(x.root, 'h/a.md'), `${'b'.repeat(200000)}THE-END`);
  const r = await file(x, id); assert.equal(r.status, 200); assert.equal(r.json.cut, true); assert.equal(r.json.shownBytes, 4096); assert.equal(Buffer.byteLength(r.json.text), 4096); assert.ok(!r.text.includes('THE-END')); assert.equal(r.json.bytes, 200011, 'the size of now');
});
test('DOC-T3 s4d a link to a file of the home that is no page of it: not .md, or in a skipped folder', async (t) => {
  const x = await small(t, { 'h/a.md': '# A', 'h/b.md': '# B', 'h/keys.env': 'ENV-TEXT', 'h/.git/x.md': 'GIT-TEXT', 'h/ok.md': '# OK' }); const h = (p) => join(x.root, 'h', p); symlinkSync(h('keys.env'), h('door.md')); symlinkSync(h('.git/x.md'), h('door2.md')); const m = await x.map();
  for (const k of ['h/door.md', 'h/door2.md']) { const f = m.file(k); if (f) assert.ok(!/ENV-TEXT|GIT-TEXT/.test((await file(x, f.id)).text), `at the scan: ${k}`); } assert.ok(!/ENV-TEXT|GIT-TEXT/.test(JSON.stringify(m.map)));
  rmSync(h('a.md')); symlinkSync(h('keys.env'), h('a.md')); rmSync(h('b.md')); symlinkSync(h('.git/x.md'), h('b.md')); for (const k of ['a.md', 'b.md']) assert.ok(!/ENV-TEXT|GIT-TEXT/.test((await file(x, m.file(`h/${k}`).id)).text), `after the scan: ${k}`);
});
test('DOC-T3 s5 the mask', async (t) => {
  const { maskDoc } = await load('docs-scan.mjs', 'maskDoc'); const home = '/srv/people/marlowe'; const say = (s, h = home) => maskDoc(s, { home: h });
  for (const [bad, text] of [[TOKEN, `use ${TOKEN} now`], [EMAIL, `to ${EMAIL}, please`], ['hunter2X9', 'password: hunter2X9 end'], ['marlowe', '-home-marlowe-code-x'], ['marlowe', 'by MARLOWE and Marlowe'], ['marlowe', '/srv/people/marlowe/x'], ['Zebra9', '| Site | Token |\n|---|---|\n| a | Zebra9 |'], ['kim.reed', `<${EMAIL}>`], ['kim.reed', `(mailto:${EMAIL})`], ['kim.reed', EMAIL.toUpperCase()]]) assert.ok(!say(text).toLowerCase().includes(bad.toLowerCase()), `${bad} in: ${say(text)}`);
  assert.equal(say('see /home/marlowe/notes/x.txt here'), 'see ~/notes/x.txt here'); assert.equal(say('see /Users/marlowe/notes/x.txt here'), 'see ~/notes/x.txt here'); assert.equal(say('-home-marlowe-code-x'), '-home-[name]-code-x');
  for (const same of ['see docs/plans/north.txt here', 'see ~/notes/x.md here', '# Head\n\n- one\n- two', 'at /etc/hosts and @types/node', 'https://example.test/a/b', '€ \u{1f600} done']) assert.equal(say(same), same);
  assert.equal(say('a+b.c', '/srv/a+b.c').includes('a+b.c'), false); assert.equal(say('axbyc', '/srv/a.b.c'), 'axbyc', 'the name is text, not a pattern'); assert.equal(say('plain words', '/'), 'plain words');
  const x = await docsDesk(t); await x.ready(); const s = x.expect.secret; const r = await file(x, x.expect.secretFile); assert.equal(r.status, 200); for (const k of ['token', 'email', 'password', 'name']) assert.ok(!r.text.toLowerCase().includes(s[k].toLowerCase()), k);
  assert.match(r.json.text, /~\/notes\/plan\.txt today/); assert.match(r.json.text, /docs\/plans\/north\.txt/); assert.match(r.json.text, /harbour \|/); assert.match(r.json.text, /The end line\./);
});
test('DOC-T3 s5e a secret in a form the chat mask does not know', async (t) => {
  const { maskDoc } = await load('docs-scan.mjs', 'maskDoc'); const V = 'Hunter' + '2pw9zz', W = 'Other' + '3pw8yy', hex = '0123456789abcdef'.repeat(4); const say = (s) => maskDoc(s, { home: '/srv/people/marlowe' });
  const cases = { bullet: `- password\n  - ${V}`, 'yaml list': `passwords:\n  - ${V}\n  - ${W}`, 'yaml list, same indent': `passwords:\n- ${V}\n- plainword`, 'a pair in a list': `- Credentials\n  - admin: ${V}`, heading: `## Password\n\n- ${V}\n`, 'table without a rule': `| User | Password |\n| bob | ${V} |\n| kim | plainword |`, 'html pair': `<tr><td>password</td><td>${V}</td></tr>`, 'html columns': `<table>\n<tr><th>User</th><th>Password</th></tr>\n<tr>\n<td>bob</td>\n<td>${V}</td>\n</tr></table>`,
    pw: `user admin, pw ${V}`, 'pass phrase': `<!-- the pass phrase ${V} -->`, 'sign in': `Sign in with ${EMAIL} and ${V}`, 'full width colon': `password： ${V}`, 'full width, plain': 'password： plainword', hex: `the ${hex} is it`, otp: 'OTP 482913', code: 'the one-time code is 482913' };
  const shown = Object.entries(cases).filter(([, s]) => [V, W, 'plainword', hex, '482913', 'kim.reed'].some((v) => say(s).includes(v))).map(([k, s]) => `${k}: ${say(s)}`); assert.deepEqual(shown, []);
  for (const [k, s] of Object.entries(cases)) assert.equal(say(s).split('\n').length, s.split('\n').length, `${k}: the lines keep their number`);
  const same = ['Each person signs in with a passkey.', '- Rules for a password\n  - at least twelve signs\n  - no old one again', 'Design tokens:\n- colour\n- spacing', 'The tokens are in packages/ui/tokens.css', 'Sign in with your work address', '| Page | Text |\n| one | two |', 'OTP by text message is off', 'commit 0123456789abcdef0123456789abcdef01234567 is live', 'see DOC-T3 and T-0241 for the token', 'the token is read at TokenStore.ts:41-52 and LoginPage.tsx:9'];
  assert.deepEqual(same.filter((s) => say(s) !== s).map((s) => `${s} => ${say(s)}`), [], 'plain text about passwords stays');
  const root = homeOf(t, { 'h/a.md': `OTP 482913 and pw ${V}\n`, 'h/b.md': `---\ndescription: pass phrase ${V}\n---\n` }); const m = await scan(root, [['h', 'rule', ['*.md']]]); assert.ok(!m.mapText.includes(V) && !m.mapText.includes('482913'), 'the purposes too');
});
test('DOC-T3 s4e a file with a second name on the disk is not read', async (t) => {
  const root = homeOf(t, { 'h/a.md': '# A', 'h/b.md': '# B', 'far/x.txt': 'FAR-TEXT' }); linkSync(join(root, 'far/x.txt'), join(root, 'h/hard.md')); const m = await scan(root, [['h', 'rule', ['*.md']]]); const { readDoc } = await load('docs-scan.mjs', 'readDoc');
  assert.ok(!m.mapText.includes('FAR-TEXT')); assert.equal(m.file('h/hard.md'), undefined); assert.equal(m.files.length, 2); assert.equal(m.home('h').leftOut.symlinkOut, 1, 'counted');
  const entry = m.ids.get(fileId('h', 'b.md')); rmSync(join(root, 'h/b.md')); linkSync(join(root, 'far/x.txt'), join(root, 'h/b.md')); assert.equal(readDoc(entry, { maxFileBytes: 4096, home: root }), null, 'put there after the scan');
});
test('DOC-T3 s5b names, folders, labels and purposes', async (t) => {
  const x = await small(t, { [`h/-home-marlowe-code/${TOKEN}.md`]: `---\ndescription: ask ${EMAIL} or Marlowe\n---\n`, [`h/${EMAIL}/a.md`]: `# Use ${TOKEN}\n`, 'h/-home-marlowe-code/b.md': `[x](${TOKEN}.md) [y](no-${EMAIL}.md)\n` }, { home: { label: 'Of Marlowe', include: ['**/*.md'], groups: [] } });
  const m = await x.map(); assert.equal(m.files.length, 3); const all = [m.map, ...await Promise.all(m.files.map(async (f) => { const r = await file(x, f.id); assert.equal(r.status, 200); return r.json; }))].map((v) => JSON.stringify(v)).join('\n');
  for (const bad of [TOKEN, 'kim.reed', 'marlowe', x.root]) assert.ok(!all.toLowerCase().includes(bad.toLowerCase()), `${bad}: ${all.slice(Math.max(0, all.toLowerCase().indexOf(bad.toLowerCase()) - 80)).slice(0, 200)}`);
});
test('DOC-T3 s5c the flow answer', async (t) => {
  const skill = `---\nname: chain\n---\n| Role | MEDIUM | ADVANCED (advanced) |\n|---|---|---|\n| ${TOKEN} | opus | opus |\n| ${EMAIL} | sonnet | marlowe |\n| plan T-n r1 | ${TOKEN} | fable |\n\nmedium is in force says ${EMAIL} of marlowe\n`;
  const x = await docsDesk(t, { flows: { skill, guard: `need = { "${EMAIL}": ["${TOKEN}"] }.get(role, ["marlowe"])\n`, rules: `advanced2 is in force, ask ${EMAIL}\n` } }); await x.ready(); const r = await x.call('local', 'owner1', 'GET', '/api/docs/flows'); assert.equal(r.status, 200); assert.deepEqual(r.json.inForce, { flow: 'advanced2', found: true, source: 'file' }); assert.ok(r.json.sources?.length, r.text.slice(0, 200));
  for (const bad of [TOKEN, 'kim.reed', 'marlowe', x.root]) assert.ok(!r.text.toLowerCase().includes(bad.toLowerCase()), `${bad}: ${r.text.slice(Math.max(0, r.text.toLowerCase().indexOf(bad.toLowerCase()) - 80)).slice(0, 200)}`);
  const src = Object.fromEntries(r.json.sources.map((s) => [s.key, s.id ?? null])); assert.equal(src.skill, fileId('skills', 'chain/SKILL.md'), 'a source that is on the map opens by id'); assert.equal(src.rules, x.expect.mainRules); assert.equal(src.guard, null);
});
test('DOC-T3 s5d a secret in the place of a link target', async (t) => {
  const pem = (w) => `-----${w} ${'PRIVATE'} KEY-----`; let n = 10; const where = {}; const z = (what) => { const s = `Zebra${n++}x`; where[s] = what; return s; }; // each place has a secret of its own
  const lines = (tag) => [...[['a ~ path', (s) => `password: ~/${s}`], ['a path', (s) => `password: abc/${s}.md`], ['a key', (s) => `API_KEY=~/${s}`], ['a token', (s) => `token: ~/a/${s}.md`], ['a link', (s) => `password: [x](${s}.md)`], ['an escaped link', (s) => `password: [x](sub%2F${s}.md)`], ['a memory mark', (s) => `password: [[${s}]]`], ['an equal sign', (s) => `secret = docs/${s}.md`], ['a flag', (s) => `run --password abc/${s}.md`], ['quotes', (s) => `client_secret="~/${s}"`], ['a bearer', (s) => `Authorization: Bearer ~/${s}`], ['an address', (s) => `[x](https://kim:${s}${'@'}example.test/a.md)`], ['the next line', (s) => `token = \\\n@~/${s}.md`], ['a key block', (s) => `${pem('BEGIN')}\n~/${s}/abc.md\n${pem('END')}`]].map(([k, f]) => f(z(`${tag}: ${k}`))),
    '', '| Site | Token |', '|---|---|', ...[['a ~ path', (s) => `~/${s}`], ['a memory mark', (s) => `[[${s}]]`], ['a path', (s) => `abc/${s}.md`], ['a link', (s) => `[x](${s}.md)`]].map(([k, f]) => `| harbour | ${f(z(`${tag}: table, ${k}`))} |`), ''].join('\n');
  const flows = { skill: `# Chain\n\n| Role | MEDIUM |\n|---|---|\n| plan | opus |\n\n${lines('skill source')}`, rules: `medium is in force, password: ~/${z('rules source')}\n${lines('rules source')}` };
  const root = homeOf(t); const made = makeHomes(root, { flows });
  write(root, 'notes/s-first.md', lines('memory file')); write(root, 'rules/s-first.md', lines('rule file')); write(root, 'rules/s-past.md', `# Past\n\n${'plain words here.\n'.repeat(400)}\n${lines('past the cut')}`); write(root, 'rules/s-head.md', `# password: ~/${z('heading')}\n`); write(root, 'rules/s-desc.md', `---\ndescription: password: abc/${z('description')}.md\n---\n`); write(root, 'rules/s-line.md', `password: ~/${z('first line')}\n`);
  const y = await docsDesk(t, { home: { root, ...made }, docs: { maxFileBytes: 4096 } }); const m = await y.map(); const own = m.files.filter((f) => f.name.startsWith('s-') || f.id === made.expect.mainRules || f.key === 'skills/chain/SKILL.md'); assert.equal(own.length, 8);
  const answers = [['map', JSON.stringify(m.map)], ['flows', (await y.call('local', 'owner1', 'GET', '/api/docs/flows')).text]]; for (const f of own) { const r = await file(y, f.id); assert.equal(r.status, 200, f.key); if (f.name === 's-past.md') { assert.equal(r.json.cut, true); assert.ok(r.json.unresolved.length > 0, 'rows past the cut are there'); } const { text, ...rest } = r.json; answers.push([`${f.key} text`, text], [`${f.key} rows`, JSON.stringify(rest)]); }
  const shown = []; for (const [at, text] of answers) for (const [s, what] of Object.entries(where)) if (text.includes(s) || decodeURIComponent(text.replace(/%(?![0-9A-Fa-f]{2})/g, '%25')).includes(s)) shown.push(`${at} <- ${what}`); assert.deepEqual(shown, []);
});
test('DOC-T3 s6 the cut falls on a whole character', async (t) => {
  const root = homeOf(t); const { readDoc } = await load('docs-scan.mjs', 'readDoc'); for (const [ch, n] of [['€', 3], ['\u{1f600}', 4], ['é', 2]]) for (let p = 0; p < n; p++) write(root, `h/${n}-${p}.md`, 'a'.repeat(p) + ch.repeat(5000));
  const m = await scan(root, [['h', 'rule', ['*.md']]]); for (const f of m.files) { const d = parse(readDoc(m.ids.get(f.id), { maxFileBytes: 4096, home: root })); assert.ok(!d.text.includes('�') && !/[\ud800-\udbff]$/.test(d.text), f.name); assert.ok(Buffer.byteLength(d.text) <= 4096 && Buffer.byteLength(d.text) > 4090, f.name); assert.equal(d.cut, true); }
});
test('DOC-T3 s6b no piece of a secret stands at the cut', async (t) => {
  const root = homeOf(t); const { readDoc } = await load('docs-scan.mjs', 'readDoc'); const shapes = { token: [TOKEN, TOKEN.slice(0, 12)], email: [EMAIL, 'kim.reed'], name: ['-home-marlowe-code', 'marlow'], url: [`https://kim:${'Zebra99x'}${'@'}example.test/x`, 'Zebra99'] };
  for (const [k, [s]] of Object.entries(shapes)) for (let i = 1; i <= s.length; i++) write(root, `h/${k}-${i}.md`, `${'word '.repeat(900).slice(0, 4096 - i - 1)} ${s} and more\n`);
  const m = await scan(root, [['h', 'rule', ['*.md']]]); const bad = {}; for (const f of m.files) { const k = f.name.split('-')[0]; const d = parse(readDoc(m.ids.get(f.id), { maxFileBytes: 4096, home: root })); assert.equal(d.cut, true); if (d.text.includes(shapes[k][1])) (bad[k] ??= []).push(d.text.slice(-24)); }
  assert.deepEqual(bad, {});
});
test('DOC-T3 s7 no answer and no log line holds the folder or the name', async (t) => {
  const x = await docsDesk(t); const m = await x.map(); const out = []; const go = async (p, who = 'owner1') => { const r = await x.call('local', who, 'GET', p); out.push(`${p} ${r.text} ${JSON.stringify(r.headers)}`); };
  for (const p of [...ALL, `/api/docs/map?have=${m.map.stamp}`, '/api/docs/map', '/api/docs/nothing', '/api/docs/file?id=x', `/api/docs/file?id=${x.expect.secretFile}`, `/api/docs/file?id=${x.expect.deadFile}`, `/api/docs/file?id=${x.expect.mainRules}`, `/api/docs/file?id=${x.expect.linkedSkill}`, `/api/docs/file?id=${x.expect.notHereFile}`]) for (const who of ['owner1', 'guest1']) await go(p, who);
  rmSync(join(x.root, 'notes'), { recursive: true }); await go(`/api/docs/file?id=${x.expect.hub.id}`); for (const s of [...out, ...x.said]) for (const bad of [x.root, x.top, 'marlowe']) assert.ok(!s.toLowerCase().includes(bad.toLowerCase()), `${bad} in ${s.slice(0, 200)}`);
  assert.equal(m.map.homes.some((h) => 'root' in h || 'include' in h), false);
});
test('DOC-T3 s8 headers: nothing kept, no 304', async (t) => {
  const x = await docsDesk(t); const m = await x.map(); const paths = [PEEK, '/api/docs/map', '/api/docs/flows', `/api/docs/file?id=${m.files[0].id}`, `/api/docs/map?have=${m.map.stamp}`];
  for (const p of paths) for (const enc of [undefined, 'gzip']) { const r = await x.call('local', 'owner1', 'GET', p, { 'accept-encoding': enc, 'if-none-match': '*' }); assert.equal(r.status, 200, p); const h = r.headers; assert.match(h['cache-control'], /no-store/); assert.equal(h['x-content-type-options'], 'nosniff'); assert.match(h.vary ?? '', /accept-encoding/i); assert.equal(h.etag, undefined, p); assert.equal(h['last-modified'], undefined); assert.match(h['content-type'], /^application\/json/); assert.equal(h['access-control-allow-origin'], undefined); }
  assert.deepEqual((await x.call('local', 'owner1', 'GET', paths[4])).json, { on: true, same: true, stamp: m.map.stamp });
  for (const [who, p] of [['guest1', '/api/docs/map'], ['owner1', '/api/docs/file?id=f_000000000000'], ['owner1', '/api/docs/file?id=x']]) assert.match((await x.call('local', who, 'GET', p)).headers['cache-control'], /no-store/);
});
test('DOC-T3 s9 the log and a config error name no folder and no value', async (t) => {
  for (const body of ["parentPort.on('message', (m) => parentPort.postMessage({ type: 'error', seq: m.seq, message: `ENOENT: no such file, open '${workerData.home}/notes/private.md'` }));", "parentPort.on('message', () => { throw new Error(`cannot read ${workerData.home}/notes/private.md`); });", "parentPort.on('message', () => { const e = new Error('x'); e.code = `${workerData.home}/private.md`; throw e; });", "throw new Error(`start ${workerData.home}`);"]) {
    const root = homeOf(t); const workerFile = write(root, 'bad-worker.mjs', `import { parentPort, workerData } from 'node:worker_threads';\n${body}\n`); const x = await docsDesk(t, { parts: { workerFile } });
    await x.call('local', 'owner1', 'GET', PEEK); for (let i = 0; i < 60 && !x.said.length; i++) await new Promise((r) => setTimeout(r, 50)); const r = await x.call('local', 'owner1', 'GET', '/api/docs/map'); assert.equal(r.status, 200); const k = await x.call('local', 'owner1', 'GET', PEEK);
    assert.ok(x.said.length >= 1, 'a failed scan is told once'); for (const s of [...x.said, r.text, k.text]) assert.ok(!/marlowe|private\.md/i.test(s) && !s.includes(x.root), s.slice(0, 200)); await x.close();
  }
  for (const docs of [{ homes: [{ id: 'a', label: 'A', kind: 'rule', root: 'PRIVATE-VALUE/x', include: ['*.md'] }] }, { flows: { skill: 'PRIVATE-VALUE' } }, { refreshMs: 'PRIVATE-VALUE' }, { skipFolders: ['PRIVATE-VALUE/x'] }]) await assert.rejects(docsDesk(t, { docs }), (e) => /config key docs\./.test(e.message) && !e.message.includes('PRIVATE-VALUE'));
});
test('DOC-T3 s5f a code of the second step of a sign-in is hidden', async () => {
  const { maskDoc } = await import('../src/docs-mask.mjs');
  for (const line of ['2FA code 482913', 'mfa code: 482913', 'the 2FA is 482913', 'two-factor code 482913']) assert.doesNotMatch(maskDoc(line), /482913/, line);
  assert.match(maskDoc('the 2FA panel has 3 fields'), /panel has 3 fields/);
});
test('DOC-T3 s10 headings on the whole desk', async (t) => {
  const x = await docsDesk(t); const m = await x.map(); const s = x.expect.secret, f = m.files.find((v) => v.id === x.expect.secretFile), r = await file(x, f.id); assert.equal(f.headTotal, 4); assert.equal(r.json.heads.length, 4);
  assert.deepEqual(r.json.heads.map(([n, level, , text]) => ({ n, level, text: /^Password/.test(text) ? '[hidden]' : text })), f.heads, 'the map and the file say the same, but for a heading with a secret word (leak-rule.md, last round)'); assert.equal(f.heads[3].text, 'Harbour doors', 'a plain one stays'); assert.match(f.heads[0].text, /hidden|secret/);
  for (const [at, text] of [['map', JSON.stringify(m.map)], ['file', r.text]]) for (const k of ['token', 'email', 'password', 'name']) assert.ok(!text.toLowerCase().includes(s[k].toLowerCase()), `${k} in the ${at}`); assert.ok(!JSON.stringify(f.heads).includes('kim'));
  const home = await file(x, x.expect.hub.id); assert.deepEqual(home.json.heads, [], 'a file with no H2 or H3');
});

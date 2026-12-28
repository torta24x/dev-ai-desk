// DFM-T2 [sev:critical] Dev Desk T-0251: no secret leaves through a heading, neither with the map nor with the file.
// Owner words (verbatim): "even improvis ethe doc with better view to undersntad relation better use AC ERP uml diagram stup"
// Lead ruling: headings are masked with the whole text around them; every heading under a secret label is hidden.
// DFM-T2 s1 a made-up secret as a heading, in every place the mask of the whole text knows. s2 under a secret label.
// DFM-T2 s3 signs inside a heading (emphasis, a link) do not put a secret together again. s4 anchors and slugs.
// DFM-T2 s5 past the cut, and at each place of the cut. s6 a mask that changes the number of lines hides all of them.
// DFM-T2 s7 headings that must stay readable; where the mask of the file text hides a word, it wins (lead, 2026-12-25). s8 map and file say the same, also after a change. s9 the public side.
// Second round (2026-12-25), found by trying the real code: s10 labels in other words and signs. s11 what may stand between a
// label and its value. s12 a made-up word among others under a label. s13 a label or an address hidden by signs, and purposes.
// Changed 2026-12-25 (W1) after the lead's rule, docsuml/leak-rule.md: s7, s8 and s9 held headings readable that stand under a label heading.
// They are hidden now, of any length, up to a heading of the same level or above. s14 the edges of that rule.
// Third round (2026-12-25), what people really write: s15 labels in glued words, of keys and codes, in German and Hindi. s15b a value
// before its label, or behind one with no colon. s15c the file name, the folder or the title of the page is the label. s15d what stays readable.
// Written limits of the lead's rule, not tested: a label of more than 5 words ("All logins and passwords of the site office"); a value more
// than 6 lines after a label line (a long table); a heading beside its label, not under it (## Passwords, ## kim, ## x); an H4 label with text
// before an H3; the name of a file that is missing ([wifi password](x.md)); a plain word in "x - login", "x: password", "Login kim x", "PIN x";
// labels such as Wi-Fi, Access, Door code, Kunji, Gupt code, Losung, Schluessel, and words in another script.
// Changed 2026-12-25 (W1), leak-rule.md "Last round": the map is stricter than the file view. s15b and s15c ask the map only: the file view still
// shows a value that stands before its label or behind one with no colon, and the headings of a page that only its name or title marks.
// s7 and s8: a heading that holds a secret word is hidden in the map, also where the file view shows it. s16 the same for s15d, and purposes.
// Every secret is made here and is another one in each place, so a leak names its place. They are looked for as written,
// decoded, and with all signs off (a slug, a word cut in two). Written limits, not tested: a made-up word as the text of a
// link with no label near it; a sign of no width inside "password".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { docsDesk } from './fixtures/docs/docs-desk.mjs';
import { LIMITS, homeOf, load, scan } from './fixtures/docs/homes.mjs';

const HIDDEN = '[hidden]', AT = '@', NAME = 'marlowe';
const made = (i) => `Hx${i}kQ${i}mVw9Lp`, plain = (i) => `bluehorse${String.fromCharCode(97 + (i % 26), 97 + Math.floor(i / 26))}`;
const bare = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const decoded = (s) => s.replace(/(?:%[0-9A-Fa-f]{2})+/g, (x) => { try { return decodeURIComponent(x); } catch { return x; } });
const holds = (text, secret) => [text, decoded(text)].some((x) => x.includes(secret) || bare(x).includes(bare(secret)));
// One file for each place. forms = [[what, (secret) -> text, make, path]]; path = a file name of its own, in a folder of its own; -> the answers of each file, and what leaked where.
async function tried(t, forms, { limits = {}, extra = {}, view = 'both' } = {}) {
  const cases = forms.map(([what, text, make = made, path], i) => ({ what, secret: make(i + 10), path: path ? `d${i}/${path}` : `c${i}.md`, text }));
  const root = homeOf(t, { ...Object.fromEntries(cases.map((c) => [`h/${c.path}`, c.text(c.secret)])), ...extra });
  const m = await scan(root, [['h', 'rule', ['**/*.md']]], { limits }); const { readDoc } = await load('docs-scan.mjs', 'readDoc'); const leaks = [];
  for (const c of cases) {
    const f = m.files.findIndex((x) => x.path === c.path); assert.ok(m.map.heads, 'the map has heads'); c.map = m.map.heads[f];
    c.file = JSON.parse(readDoc(m.ids.get(m.files[f].id), { maxFileBytes: limits.maxFileBytes ?? LIMITS.maxFileBytes, home: root })); assert.ok(Array.isArray(c.file.heads), 'the file answer has heads'); const { text, ...rest } = c.file; c.body = text;
    if (holds(m.mapText, c.secret)) leaks.push(`map <- ${c.what}`); if (view === 'both' && holds(JSON.stringify(rest), c.secret)) leaks.push(`file <- ${c.what}`);
    c.texts = c.file.heads.map((h) => h[3]);
  }
  return { m, root, cases, leaks };
}

test('DFM-T2 s1 what the mask of the whole text knows', async (t) => {
  const pem = (w) => `-----${w} ${'PRIVATE'} KEY-----`, hex = (i) => `${i}a`.repeat(32).slice(0, 64), token = (i) => `${'gh' + 'p_'}${`Q7wE${i}`.repeat(6)}`, mail = (i) => `kim.reed${i}${AT}mail.example.test`;
  const forms = [
    ['an HTML cell after Password', (s) => `<table><tr><td>Password</td><td>\n## ${s}\n</td></tr></table>`], ['an HTML column', (s) => `<table>\n<tr><th>User</th><th>Password</th></tr>\n<tr><td>bob</td><td>\n\n### ${s}\n\n</td></tr></table>`, plain],
    ['under password:', (s) => `password:\n  ## ${s}`], ['under password: with a blank line', (s) => `password:\n\n## ${s}\n`], ['after a backslash', (s) => `token = \\\n## ${s}\n`], ['a key block', (s) => `${pem('BEGIN')}\n## ${s}\n${pem('END')}\n`], ['a key block with no end', (s) => `${pem('BEGIN')}\ntext\n### ${s}\n`],
    ['a comment', (s) => `<!-- password:\n## ${s}\n-->`], ['password: in the heading', (s) => `## Password: ${s}`, plain], ['with closing signs', (s) => `## Password: ${s} ##`, plain], ['in backticks', (s) => `## Password \`${s}\``, plain], ['pw in the heading', (s) => `## the pw is ${s}`], ['a login', (s) => `## Login: kim / ${s}`],
    ['a key name', (s) => `## API_KEY=${s}`, plain], ['a flag', (s) => `### run --password ${s}`, plain], ['a one-time code', (s) => `## OTP ${s}`, (i) => `4829${i}`], ['a pass phrase', (s) => `## the pass phrase ${s}`], ['CRLF', (s) => `## Password: ${s}\r\n### next\r\n`, plain],
    ['a hex key', (s) => `## ${s}`, hex], ['a token', (s) => `## Use ${s} here`, token], ['an e-mail', (s) => `## Ask ${s} first`, mail], ['a mail link', (s) => `## [mail](mailto:${s})`, mail], ['a value after 70 signs', (s) => `## ${'long '.repeat(14)} password: ${s}`, plain], ['a token over the 80th sign', (s) => `## ${'a '.repeat(30)}${s}`, token],
    ['a link address', (s) => `## [door](https://kim:${s}${AT}example.test/x)`], ['a query', (s) => `## [door](https://example.test/?token=${s})`], ['a table of secrets above', (s) => `| Site | Token |\n|---|---|\n| a | ${s} |\n\n## ok\n`],
    ['a line of 20000 signs', (s) => `## ${'x '.repeat(10500)}${s}\n`]];
  const { cases, leaks } = await tried(t, forms); assert.deepEqual(leaks, []);
  assert.deepEqual(cases.filter((c) => holds(c.body, c.secret)).map((c) => c.what), [], 'nor does the text'); for (const c of cases) assert.equal(c.map[0], c.file.heads.length, c.what);
  const over = cases.find((c) => c.what === 'a token over the 80th sign'); for (const n of [8, 12, 16]) assert.ok(!JSON.stringify([over.map, over.texts]).includes(over.secret.slice(0, n)), 'no piece of it: masked first, cut after');
  const own = await tried(t, [['the home', (s) => `## /home/${s}/notes of ${s}`], ['in a folder name', (s) => `## -home-${s}-code`], ['in capitals', (s) => `## by ${s.toUpperCase()}`]].map(([w, f]) => [w, f, () => NAME])); assert.deepEqual(own.leaks, []);
});
test('DFM-T2 s2 one word under a secret label', async (t) => {
  const under = [['a heading', (s) => `# Password\n## ${s}`], ['two H3 under Credentials', (s) => `## Credentials\n### kim\n### ${s}`], ['two levels down', (s) => `# Passwords\n\ntext here\n\n## The site door\n\ntext\n\n### ${s}`], ['a label of three words', (s) => `## Wifi guest password\n### ${s}`], ['text between', (s) => `## Admin password\n\nIt is this one.\n\n### ${s}`],
    ['underlined with ---', (s) => `Password\n---\n## ${s}`], ['underlined with ===', (s) => `Password\n===\n\n## ${s}`], ['underlined Credentials with two H3', (s) => `Credentials\n---\n\n### kim\n### ${s}`], ['underlined, with text between', (s) => `Password\n===\n\nIt is this one.\n\n## ${s}`], ['two H3 after a plain line', (s) => `Password\n### kim\n### ${s}`], ['a rule between', (s) => `Password\n\n---\n\n## ${s}`], ['a plain line', (s) => `Password\n## ${s}`], ['a plain line and blank lines', (s) => `Password\n\n\n## ${s}`], ['with a colon', (s) => `API key:\n## ${s}`],
    ['bold', (s) => `**Password**\n## ${s}`], ['bold with a colon', (s) => `**Password:**\n\n## ${s}`], ['a list item', (s) => `- Password\n## ${s}`], ['a numbered item', (s) => `1. Password\n\n## ${s}`], ['a quote', (s) => `> Password\n\n## ${s}`], ['an H4 label', (s) => `## Doors\n#### Password\n## ${s}`], ['a label of the same level', (s) => `## Password\n## ${s}`],
    ['small letters', (s) => `# password\n## ${s}`], ['capitals', (s) => `# PASSWORD\n## ${s}`], ['CRLF', (s) => `# Password\r\n\r\n## ${s}\r\n`], ['closing signs', (s) => `# Password #\n## ${s} ##`], ['a label with signs', (s) => `# \`Password\`\n## ${s}`],
    ...['Secret', 'Secrets', 'Token', 'PIN', 'Pins', 'Passcode', 'Passcodes', 'Passwd', 'pwd', 'Credential', 'API-key', 'api_key'].map((w) => [`the word ${w}`, (s) => `# ${w}\n## ${s}`])];
  const wrapped = [['in backticks', (s) => `# Password\n## \`${s}\``], ['bold', (s) => `# Password\n## **${s}**`], ['a link', (s) => `# Password\n## [${s}](x.md)`], ['a link with a long address', (s) => `# Password\n## [${s}](a b)`], ['a memory mark', (s) => `# Password\n## [[${s}]]`], ['holds a link', (s) => `# Password\n## ${s}\n[x](x.md)`], ['is the target of an anchor', (s) => `# Password\n## ${s}\n[x](x.md)\n### ${s}`]];
  for (const make of [made, plain]) { // a made-up word and a plain one
    const { cases, leaks } = await tried(t, [...under, ...wrapped].map(([w, f]) => [w, f, make]), { extra: { 'h/x.md': '# X\n' } }); assert.deepEqual(leaks, [], make === made ? 'made up' : 'a plain word');
    for (const c of cases) assert.equal(c.texts.at(-1), HIDDEN, c.what); for (const c of cases) assert.equal(c.map.at(-1)[2], HIDDEN, `${c.what}, map`);
  }
});
test('DFM-T2 s3 taking the signs off makes no secret whole', async (t) => {
  const cut = (s, sign) => `${s.slice(0, 6)}${sign}${s.slice(6)}`, token = (i) => `${'gh' + 'p_'}${`Q7wE${i}`.repeat(6)}`, mail = (i) => `kim.reed${i}${AT}mail.example.test`;
  const forms = [['a token with a star', (s) => `## Use ${cut(s, '*')}`, token], ['a token with a backtick', (s) => `## Use ${cut(s, '`')}`, token], ['a token over two links', (s) => `## Use [${s.slice(0, 6)}](a.md)${s.slice(6)}`, token], ['an e-mail with stars', (s) => `## Ask ${s.replace(AT, `*${AT}*`)}`, mail], ['an e-mail in backticks', (s) => `## Ask \`${s.replace(AT, `\`${AT}`)}`, mail],
    ['the home name with stars', () => '## by mar**low**e', () => NAME], ['the word password in two', (s) => `## pass**word**: ${s}`], ['the word password in two, a plain value', (s) => `## pass**word**: ${s}`, plain], ['a value in two', (s) => `## password: ${cut(s, '**')}`]];
  assert.deepEqual((await tried(t, forms)).leaks, []);
});
test('DFM-T2 s4 an anchor or a slug says nothing', async (t) => {
  const forms = [['an anchor that is found', (s) => `# Password\n## ${s}\n`], ['an anchor to nothing', (s) => `[x](x.md#${s})\n`], ['with a target that is missing', (s) => `[x](gone.md#${s})\n`], ['with a title', (s) => `[x](x.md "${s}")\n[x](gone.md#a "${s}")\n`], ['%-written', (s) => `[x](x.md#%48${s.slice(1)})\n`], ['twice', (s) => `# Token\n## ${s}\n## ${s}\n[x](x.md)\n`]];
  const { m, leaks, cases } = await tried(t, forms, { extra: { 'h/x.md': `# X\n[a](c0.md#${made(10).toLowerCase()})\n` } }); assert.deepEqual(leaks, []);
  assert.deepEqual(m.links.find((l) => l.from === 'h/x.md').at, [[0, 1, 1, 2]], 'and the link still goes to its heading, by number'); assert.equal(cases[0].map.at(-1)[2], HIDDEN); for (const f of m.map.heads) for (const h of f.slice(1)) assert.deepEqual(h.map((v) => typeof v), ['number', 'number', 'string']); for (const c of cases) for (const h of c.file.heads) assert.equal(h.length, 4);
});
test('DFM-T2 s5 past the cut, and at the cut', async (t) => {
  const max = { maxFileBytes: 4096 }, fill = 'word '.repeat(1000); const { cases, leaks } = await tried(t, [['far past it', (s) => `## First\n${fill}\n## ${s}\n`], ['a plain name past it', (s) => `## First\n${fill}\n## The ${s} door\n`, plain], ['a label before it', (s) => `# Password\n${fill}\n## ${s}\n`], ['the target of a link', (s) => `## First\n${fill}\n## ${s}\n[x](c0.md)\n`]], { limits: max }); assert.deepEqual(leaks, []);
  for (const c of cases) { assert.equal(c.file.cut, true); assert.equal(c.texts.at(-1), HIDDEN, c.what); assert.equal(c.map.at(-1)[2], HIDDEN, c.what); } assert.equal(cases[0].texts[0], 'First'); assert.deepEqual(cases[3].map.slice(1).map((h) => h[2]), ['First', HIDDEN]);
  const token = `${'gh' + 'p_'}${'Q7wE9r'.repeat(6)}`, shapes = { token: [token, token.slice(0, 8)], email: [`kim.reed${AT}mail.example.test`, 'kim.r'], name: [`-home-${NAME}-code`, NAME.slice(0, 5)], pair: ['password: bluehorse', 'blueh'] }, files = {};
  for (const [k, [s]] of Object.entries(shapes)) for (let i = 1; i <= s.length + 1; i++) files[`h/${k}-${i}.md`] = `${'word '.repeat(900).slice(0, 4096 - i - 4)}\n## ${s} and more\n`;
  const root = homeOf(t, files), m = await scan(root, [['h', 'rule', ['*.md']]], { limits: max }), { readDoc } = await load('docs-scan.mjs', 'readDoc'), bad = [];
  for (const [i, f] of m.files.entries()) { const k = f.name.split('-')[0], d = JSON.parse(readDoc(m.ids.get(f.id), { ...max, home: root })); assert.equal(d.cut, true); if (JSON.stringify([m.map.heads[i], d.heads]).includes(shapes[k][1])) bad.push(f.name); } assert.deepEqual(bad, [], 'no piece of it at any place of the cut');
});
test('DFM-T2 s6 when the lines cannot be told apart, every heading is hidden', async (t) => {
  const { maskDoc } = await load('docs-scan.mjs', 'maskDoc'); const text = (s) => `## Before\nthe bearer\nmessengers-of-the-harbour\n## Middle\n## ${s}\n`; const s = plain(10);
  assert.ok(maskDoc(text(s), { home: '/srv/people/marlowe' }).split('\n').length < text(s).split('\n').length, 'this text loses a line under the mask'); const { cases } = await tried(t, [['a line is gone', text, plain]]);
  assert.deepEqual(cases[0].texts, [HIDDEN, HIDDEN, HIDDEN]); assert.deepEqual(cases[0].map, [3, [1, 2, HIDDEN], [2, 2, HIDDEN], [3, 2, HIDDEN]]);
});
test('DFM-T2 s7 plain headings stay', async (t) => {
  const same = { '# API key\n## How to rotate\n': [HIDDEN], '## Design tokens\n### Colours\n': ['Design tokens', 'Colours'], '## Password\n\nAt least twelve signs.\n\n## Setup\n': ['Password', 'Setup'], '## Tokens\n### How they work\n## Setup\n### Start\n': ['Tokens', HIDDEN, 'Setup', 'Start'], '# How to set a password\n## Steps\n': [HIDDEN], '# Password for the site\n## Fields\n': [HIDDEN], '# Login\n## Screens\n': [HIDDEN], '# Token count\n## Fields\n': ['Fields'], '# Keyboard\n## Fields\n': ['Fields'], '# Primary key\n## Fields\n': ['Fields'], '# How to set a new password here\n## Steps\n': ['Steps'], '# Handbook\n## Overview\n### Rules\n': ['Overview', 'Rules'], '## The password page\n### Fields\n': ['The password [hidden]', HIDDEN],
    '## `code` and *more* of [a page](x.md)\n': ['code and more of a page'], '## T-0251 at 2026-12-25\n### v2.1 of docs/plan.md\n': ['T-0251 at 2026-12-25', 'v2.1 of docs/plan.md'], '## A list [x] of <b>\n': null };
  const { cases } = await tried(t, Object.keys(same).map((text) => [text, () => text])); for (const c of cases) if (same[c.what]) { assert.deepEqual(c.texts, same[c.what], c.what); assert.deepEqual(c.map.slice(1).map((h) => h[2]), same[c.what].map((x) => (/^(Password|Tokens|The password \[hidden\])$/.test(x) ? HIDDEN : x)), `${c.what}, map`); }
  const h = (await tried(t, [['brackets', () => '## [hidden] and [a](b.md)\n']])).cases[0]; assert.match(h.texts[0], /^\[hidden\] and a$/, 'the word hidden keeps its brackets');
});
test('DFM-T2 s8 the map and the file say the same, also after a change', async (t) => {
  const text = (s) => `# Password\n## ${s}\n## Two words\n### Ask kim${AT}mail.example.test now\n# Open\n## Token: ${s}\n${Array.from({ length: 20 }, (_, i) => `## Part ${i}\n`).join('')}`; const { m, root, cases, leaks } = await tried(t, [['all of it', text]]); assert.deepEqual(leaks, []); const c = cases[0]; assert.equal(c.map.length, 13); assert.ok(c.map.slice(1).some((h) => h[2] === 'Part 5'), 'and not all of them are hidden');
  const inFile = new Map(c.file.heads.map((h) => [h[0], h])); for (const [n, level, said] of c.map.slice(1)) assert.deepEqual([level, said], [inFile.get(n)[1], inFile.get(n)[3].startsWith('Token') ? HIDDEN : inFile.get(n)[3]], `heading ${n}`);
  const next = made(77); writeFileSync(join(root, 'h/c0.md'), `text\n\n# Secret\n## ${next}\n# Open\n## New words\n`); const { readDoc } = await load('docs-scan.mjs', 'readDoc'); const d = JSON.parse(readDoc(m.ids.get(m.files[0].id), { maxFileBytes: 262144, home: root }));
  assert.deepEqual(d.heads, [[1, 2, 4, HIDDEN], [2, 2, 6, 'New words']], 'the headings of now, not those of the scan');
});
test('DFM-T2 s9 only an owner at the local address gets headings', async (t) => {
  const s = made(42), root = homeOf(t, { 'h/a.md': `# Password\n## ${s}\n# Open\n## Harbour-words here\n` }), homes = [{ id: 'h', label: 'H', kind: 'rule', root: join(root, 'h'), include: ['*.md'] }]; const x = await docsDesk(t, { home: { root, docs: { enabled: true, refreshMs: 10000, homes }, expect: {} } }); const m = await x.map(), file = `/api/docs/file?id=${m.files[0].id}`;
  assert.deepEqual(m.map.heads, [[2, [1, 2, HIDDEN], [2, 2, 'Harbour-words here']]]); const mine = await x.call('local', 'owner1', 'GET', file); assert.deepEqual(mine.json.heads, [[1, 2, 2, HIDDEN], [2, 2, 4, 'Harbour-words here']]);
  for (const [side, who] of [['public', 'owner1'], ['public', 'guest1'], ['local', 'guest1'], ['local', 'agent1']]) for (const p of ['/api/docs/map', file]) { const r = await x.call(side, who, 'GET', p); assert.deepEqual([r.status, r.json.error], [404, 'docs_off'], `${side} ${who} ${p}`); assert.ok(!r.text.includes('Harbour')); }
  for (const line of x.said) assert.ok(!line.includes(s) && !line.includes('Harbour'), 'nor does a log line');
});
const both = (forms) => [made, plain].flatMap((make) => forms.map(([w, f]) => [`${w}, ${make === made ? 'made up' : 'plain'}`, f, make]));
const onlyMade = (forms) => forms.map(([w, f]) => [w, f, made]);
test('DFM-T2 s10 a secret label in other words and signs', async (t) => {
  const label = (l) => [l.replaceAll('\n', ' / '), (s) => `${l}\n## ${s}`], X = { 'h/x.md': '# X\n' };
  // the label says nothing else
  const sure = ["# Kim's password", '# Caf\u00e9 password', '# Wifi/site password', '# API keys', '# Access key', '# Private key', '# PW', '# Pass phrase', '# Passphrase', '# OTP', '# [Password](x.md)', '# pass**word**', '# Password {#pw}', '# Password <!-- x -->', '<h1>Password</h1>\n', '<b>Password</b>', 'Password<br>', '- [x] Password', '# \uff30assword'];
  // the label says more
  const loose = ['# Password (old)', '# Password for the site', '# Password 2', '# The old site admin password', '# Passwords and keys', '# Tokens', '# Login'];
  assert.deepEqual((await tried(t, [...both(sure.map(label)), ...onlyMade(loose.map(label))], { extra: X })).leaks, []);
});
test('DFM-T2 s11 what stands between a label and its value', async (t) => {
  const forms = [['stars as a rule', (s) => `Password\n\n***\n\n## ${s}`], ['low lines as a rule', (s) => `Password\n___\n## ${s}`], ['a rule with spaces', (s) => `Password\n\n- - -\n## ${s}`], ['a line break tag', (s) => `Password\n<br>\n## ${s}`], ['a comment', (s) => `**Password**\n<!-- x -->\n## ${s}`], ['the rule of a table', (s) => `| Password |\n|---|\n\n## ${s}`]];
  const more = [['the end of a code block', (s) => `\`\`\`\npassword\n\`\`\`\n## ${s}`], ['a note after the first value', (s) => `Password\n## kim\nnote here\n## ${s}`]];
  assert.deepEqual((await tried(t, [...both(forms), ...onlyMade(more)])).leaks, []);
});
test('DFM-T2 s12 a made-up word among others under a secret label', async (t) => {
  const forms = [['new:', (s) => `# Password\n## new: ${s}`], ['(old)', (s) => `# Password\n## ${s} (old)`], ['after a name', (s) => `# Password\n## kim ${s}`], ['with a number', (s) => `# Password\n## 1. ${s}`], ['after a slash', (s) => `# Credentials\n### kim / ${s}`], ['a space that does not break', (s) => `# Password\n## ${s}\u00a0x`], ['a memory mark', (s) => `# Password\n## [[${s}]] here`]];
  assert.deepEqual((await tried(t, onlyMade(forms))).leaks, []);
});
test('DFM-T2 s13 signs that hide the label or the address, in headings and purposes', async (t) => {
  const forms = [['a colon as a code', (s) => `## Password&#58; ${s}`], ['a colon after a backslash', (s) => `## Password\\: ${s}`], ['a tag around the label', (s) => `## <b>Password</b>: ${s}`], ['a tag inside the label', (s) => `## pass<b>word</b>: ${s}`], ['a label struck out', (s) => `## ~~Password~~ ${s}`], ['a label as a reference link', (s) => `## [Password][1] ${s}`], ['an address with brackets', (s) => `## [door](https://e.example.test/a(b)?${s})`]];
  const mail = [['an e-mail with a backslash', (s) => `## Ask ${s.replace(AT, `\\${AT}`)}`, (i) => `kim.reed${i}${AT}mail.example.test`]];
  const purposes = [['an H1 under a tag label', (s) => `<b>Password</b>\n# ${s}`, plain], ['an H1 of two words under a label', (s) => `Password\n\n# the ${s}`, made]];
  assert.deepEqual((await tried(t, [...forms.map(([w, f]) => [w, f, plain]), ...mail, ...purposes])).leaks, []);
});
test('DFM-T2 s14 the edges of the rule', async (t) => {
  const lines = (n) => 'a line of the text that says nothing\n'.repeat(n), same = { [`Password\n${lines(5)}## Six\n`]: [HIDDEN], [`Password\n${lines(6)}## Seven\n`]: ['Seven'], '# Password\n## A long one of six words\n### Deep\n# Next\n## Free\n': [HIDDEN, HIDDEN, 'Free'], '## Password -> bluehorse\n': ['Password [hidden]'], '## The login is bluehorse\n': ['The login is [hidden]'], '## Kim / the pass / bluehorse\n': ['Kim / the pass / [hidden]'], '| The site of the old house | Password |\n|---|---|\n\n## Two words\n': [HIDDEN], '## Caf\u00e9 `a` &amp; b\n': ['Caf\u00e9 a &amp; b'] };
  const { cases } = await tried(t, Object.keys(same).map((text) => [text, () => text])); for (const c of cases) assert.deepEqual(c.texts, same[c.what], c.what);
  const text = cases[2].body; assert.equal(text, '# Password\n## [hidden]\n### [hidden]\n# Next\n## Free\n', 'the text of the file says the same');
});
test('DFM-T2 s15 labels that people really write', async (t) => {
  const label = (l) => [l, (s) => `${l}\n## ${s}`];
  const glued = ['# siteToken', '# awsAccessKey', '# userPassword', '# wifiPassword', '# adminpw'], keys = ['# SSH key', '# SSH keys', '# Encryption key', '# AWS keys', '# Service account key', '# Recovery codes', '# Backup codes', '# Creds', '# Sign-in', '# Log in'];
  const german = ['# Passw\u00f6rter', '# Kennwort', '# WLAN Kennwort', '# Zugangsdaten', '# Anmeldedaten', '# Geheimzahl'], hindi = ['# Paasvard', '# Wifi ka pasvard', '# Pasword'];
  assert.deepEqual((await tried(t, both([...glued, ...keys, ...german, ...hindi].map(label)))).leaks, []);
});
test('DFM-T2 s15b a value before its label, or behind one with no colon', async (t) => {
  const word = (l) => [l, (s) => `## ${l.replace('X', s)}\n`], head = ['X is the wifi password', 'X (password)', 'X = admin password', 'X password hai', 'X ist das Passwort', 'Kennwort: X', 'Zugangsdaten: kim / X', 'Password \u2192 X', 'Wifi pw X', 'user kim pass X'];
  const looksMade = ['Passwort X', 'Kennwort X', 'Passwort ist X', 'Das Passwort lautet X', 'SSH key X'], below = [['a label line right below', (s) => `# Site\n## ${s}\n(password)\n`], ['a label below, of more words', (s) => `# Site\n## ${s}\nPassword for the site\n`]];
  assert.deepEqual((await tried(t, onlyMade(below))).leaks, [], 'in both views');
  const purposes = [['purpose, first line', (s) => `${s} is the wifi password\n`], ['purpose, a name and a value', (s) => `user kim pass ${s}\n`], ['purpose, description', (s) => `---\ndescription: ${s} is the wifi password\n---\n`]];
  assert.deepEqual((await tried(t, [...both([...head.map(word), ...purposes]), ...onlyMade(looksMade.map(word))], { view: 'map' })).leaks, []);
});
test('DFM-T2 s15c the name of the file or the title of the page is the label', async (t) => {
  const page = (s) => `# Site office\n\n## kim\n\ntext\n\n## ${s}\n`, named = [made, plain].flatMap((make) => [...['wifi-password.md', 'passwords.md', 'API_KEYS.md', 'credentials/office.md'].map((p) => [p, page, make, p]), ['wifi-password.md, H1 as the purpose', (s) => `# ${s}\n`, make, 'wifi-password.md'], ['credentials/kim.md, H1 as the purpose', (s) => `# ${s}\n`, make, 'credentials/kim.md']]);
  const front = [['a title with more fields under it', (s) => `---\ntitle: Password\nauthor: kim\ndate: 2026-01-01\nstate: open\nowner: kim\nteam: site\nplace: house\n---\n## Office\n## ${s}\n`], ['a title and the value as description', (s) => `---\ntitle: Wifi password\ndescription: ${s}\n---\n`]];
  assert.deepEqual((await tried(t, [...named, ...both(front)], { view: 'map' })).leaks, []);
});
test('DFM-T2 s15d the same words where they mean something else', async (t) => {
  const same = [...['# Foreign keys', '# Arrow keys', '# Zip codes', '# Passenger list', '# Compass', '# Pinboard', '# Monkeys'].map((l) => [`${l}\n## Fields\n`, ['Fields']]), ['# Site\n## Fields\nPassword\n', ['Fields']], ['## Setup - login\n', ['Setup - login']], ['# Colours\n## Blue\n', ['Blue'], 'design-tokens.md'], ['# Parts\n## Needle\n', ['Needle'], 'compass.md']];
  const { cases } = await tried(t, same.map(([text, , path]) => [text, () => text, made, path])); for (const [i, c] of cases.entries()) assert.deepEqual(c.texts, same[i][1], c.what);
});
test('DFM-T2 s16 the map is stricter, and only where it must be', async (t) => {
  const same = [['## Foreign keys\n## Zip codes\n## Passenger list\n## Compass\n## Design tokens\n', ['Foreign keys', 'Zip codes', 'Passenger list', 'Compass', 'Design tokens']], ['## Setup - login\n## A page of many plain words that ends in the word token\n## Next\n', [HIDDEN, HIDDEN, 'Next']], ['## One\n', ['One'], 'my-notes.md'], ['## One\n', [HIDDEN], 'login.md'], ['## One\n', [HIDDEN], 'WifiPassword.md'], ['---\ntitle: How the harbour works\n---\n## One\n', ['One']]];
  const { m, cases } = await tried(t, same.map(([text, , path]) => [text, () => text, made, path])); for (const [i, c] of cases.entries()) assert.deepEqual(c.map.slice(1).map((h) => h[2]), same[i][1], c.path);
  assert.deepEqual(cases[4].file.heads, [[1, 2, 1, 'One']], 'the file view keeps it'); assert.deepEqual(cases[4].map, [1, [1, 2, HIDDEN]], 'number and level stay');
  const said = await tried(t, [['plain', () => '# How the harbour works\n'], ['a secret word', () => '# How a guest gets his login at the harbour\n'], ['nothing', () => '', made, 'login.md']]), purpose = (i) => said.m.files.find((f) => f.path === said.cases[i].path).purpose;
  assert.deepEqual([0, 1, 2].map(purpose), ['How the harbour works', HIDDEN, '']); assert.equal(m.files.length, same.length);
});
test('DFM-T2 s17 labels with a number or a glued word', async (t) => { // T-0251 rework 1, point 4
  const labels = ['# dbPassword', '# clientSecret', '# accessToken', '# Password1', '# password2', '# PIN2', 'password1:', 'dbPassword:'].map((l) => [l, (s) => `${l}\n## ${s}\n`]), values = ['Password1: X', 'password1 is X', 'dbPassword -> X', 'clientSecret = X', 'accessToken1: X'].map((l) => [l, (s) => `## ${l.replace('X', s)}\n`]);
  const { cases, leaks } = await tried(t, both([...labels, ...values])); assert.deepEqual(leaks, []); for (const c of cases) assert.equal(c.map.at(-1)[2], HIDDEN, c.what);
  const { cases: free } = await tried(t, [['# Passat3'], ['# Compass1'], ['# Key2'], ['# Sha256']].map(([l]) => [l, () => `${l}\n## Fields\n`])); for (const c of free) assert.deepEqual([c.texts, c.map[1][2]], [['Fields'], 'Fields'], c.what);
});
test('DFM-T2 s18 one list before key and code, people as labels, and pass and pin as plain words', async (t) => { // T-0251 rework 2
  const words = ['SSH', 'Encryption', 'AWS', 'Wi-Fi', 'wi fi', 'WiFi', 'Recovery', 'Backup', 'Master', 'Service', 'Deploy'].flatMap((w) => [`# ${w} key`, `# ${w} codes`]), short = ['# Pass', '# PIN', '# Wi-Fi pass', '# Admin pass', '# SIM PIN', '# Pass:', 'pass:', 'pin ='];
  const labels = [...words, '# Super admin', '# Superadmin', '# Test user', '# Test users', ...short].map((l) => [l, (s) => `${l}\n## ${s}\n`]), values = ['Pass: X', 'Kim pass: X', 'pin = X', 'Pass -> X', 'user kim pass X'].map((l) => [l, (s) => `## ${l.replace('X', s)}\n`]);
  const all = await tried(t, both([...labels, ...values.slice(0, 4)])); assert.deepEqual(all.leaks, []); for (const c of all.cases) assert.equal(c.map.at(-1)[2], HIDDEN, `${c.what}, map`);
  assert.deepEqual((await tried(t, [...both(values.slice(4)), ['a value after pass', (s) => `## Door pass ${s}\n`, made], ['a number after PIN', (s) => `## The door PIN ${s}\n`, (i) => `4829${i}`]], { view: 'map' })).leaks, []);
  const table = (head, row) => [`| Case one of the list here | ${head} |\n|---|---|\n| the first of them all | ${row} |\n\n## Fields\n`], rows = (await tried(t, [table('State', 'Pass'), table('Pass', 'x')].map(([x]) => [x, () => x]))).cases; assert.deepEqual(rows.map((c) => c.texts), [['Fields'], [HIDDEN]], 'a result in a row is no label, the head of a column is');
  const free = ['Tests pass', 'All tests pass today', 'Pin the version', 'Second pass over the text', 'Pass 1, read the plan', 'We pin each action', 'Postal codes', 'Primary key', 'Account codes', 'Test the user page', 'A pass of the reader'];
  const { cases } = await tried(t, free.map((l) => [l, () => `# ${l}\n## ${l}\n### Fields\n`])); for (const c of cases) assert.deepEqual([c.texts, c.map.slice(1).map((h) => h[2])], [[c.what, 'Fields'], [c.what, 'Fields']], c.what);
});

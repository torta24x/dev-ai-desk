// PRT-T1 [sev:high] Dev Desk T-0425: no name, path, zone, address or machine of one house is fixed in the code or the docs.
// Owner words (2027-01-01, verbatim): "as of now the dev desk is ... in hard way connected to our Q server, our Mac, our login IDs ... anyone can start using it"
// §1 the program and its texts (src, public, bin, scripts, examples, docs with every sub-folder, and four files of the root), comments of code left out, hold none of the words but those of ALLOW
// §2 ALLOW only shrinks: an entry that no longer hits is red; each one names who takes it out
// §3 the gate bites: a planted word, address, e-mail or repo is found, also two folders down, and the made-up values pass
// §4 the one address of ours is the home of the desk: package.json says it, INSTALL-PROMPT.md gives the same one
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { noComments } from './sgn-t2-routes.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (root, file) => readFileSync(join(root, file), 'utf8');
// The one place that says where the desk lives (ruling G2). "owner/name".
const REPO_HOME = /github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?$/.exec(JSON.parse(read(ROOT, 'package.json')).repository?.url ?? '')?.[1] ?? null;

// The folder name of Claude Code is not on the list (ruling G1): it is the same on any machine. The folder of two accounts is a word of ours.
const WORDS = { QServer: /QServer/, qserver: /(?<![A-Za-z])qserver/, Qserver_IP: /Qserver_IP/, Maple: /Maple/, AC_ERP: /AC_ERP/, 'AC ERP': /AC ERP/, 'my-ops': /my-ops/, 'ag-ci-replay': /ag-ci-replay/, 'Asia/Kolkata': /Asia\/Kolkata/, 'en-IN': /\ben-IN\b/,
  AWS: /\bAWS\b/, agerp: /\bagerp/, 'ac-erp': /\bac-erp/, 'com.maple': /com\.maple/, 'dev.erp.example.com': /dev\.erp\.example\.com/, "'mac'": /['"`]mac(?:\.json)?['"`]/, '.claude-accounts': /(?:['"`]|~\/)\.claude-accounts/ };
// In code "Mac" counts inside a text; in a doc "a Mac" is any computer and "the Mac" is ours.
const MAC = { code: /['"`>][^'"`]*\bMac\b/, doc: /\b[Tt]he Mac\b|['"]Mac['" ]/ };
const IP = /(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.])/g, IP_OK = /^(?:127\.0\.0\.1$|0\.0\.0\.0$|192\.0\.2\.|198\.51\.100\.|203\.0\.113\.)/;
const MAIL = /[A-Za-z0-9._%+-]+@(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,}/g, MAIL_OK = /[@.](?:example\.(?:com|org)|[a-z0-9-]+\.test)$/;
const REPOS = [/github\.com[/:]([A-Za-z0-9_][\w.-]*\/[A-Za-z0-9_][\w.-]*)/g, /(?<![\w-])(?:-R|--repo)['"]?[\s=,]+['"]?([A-Za-z0-9_][\w.-]*\/[A-Za-z0-9_][\w.-]*)/g, /\brepos\/([A-Za-z0-9_][\w.-]*\/[A-Za-z0-9_][\w.-]*)/g];
const sameRepo = (r) => r.replace(/\.git$/, '') === REPO_HOME;

const TOP = ['src', 'public', 'bin', 'scripts', 'examples', 'docs'], ONE = ['README.md', 'INSTALL-PROMPT.md', 'config.example.json', 'package.json'];
const under = (root, dir) => readdirSync(join(root, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? under(root, `${dir}/${e.name}`) : e.isFile() ? [`${dir}/${e.name}`] : []));
const cssOut = (text) => text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ''));
function code(file, text) {
  if (/\.m?js$/.test(file)) return noComments(text).replace(/;\s+\/\/ .*$/gm, ';').replace(/\/\*(?!\*?\/)[^\n]*?\*\//g, '');
  if (/\.html$/.test(file)) return noComments(text.replace(/<!--[\s\S]*?-->/g, '')).replace(/\/\*[^\n]*?\*\//g, '');
  return /\.css$/.test(file) ? cssOut(text) : /\.sh$/.test(file) ? text.replace(/^\s*#.*$/gm, '') : text;
}
// The names of what one line holds.
function wordsIn(line, doc) {
  const out = Object.entries(WORDS).filter(([, re]) => re.test(line)).map(([w]) => w); if (MAC[doc ? 'doc' : 'code'].test(line)) out.push('Mac');
  if ((line.match(IP) ?? []).some((v) => !IP_OK.test(v))) out.push('address'); if ((line.match(MAIL) ?? []).some((v) => !MAIL_OK.test(v))) out.push('e-mail');
  if (REPOS.some((re) => [...line.matchAll(re)].some((m) => !sameRepo(m[1])))) out.push('repo'); return out;
}
function hitsIn(root) {
  const files = [...TOP.flatMap((d) => under(root, d)), ...ONE], first = new Map();
  for (const file of files) {
    const text = read(root, file); if (text.includes('\0')) continue;
    for (const line of code(file, text).split('\n')) for (const word of wordsIn(line, /\.md$/.test(file))) { const k = `${file} | ${word}`; if (!first.has(k)) first.set(k, line.trim().slice(0, 140)); }
  }
  return { files, first };
}

// Each entry: who takes it out, and why it still stands. The list ends empty; an entry whose owner was cut stays and is named on the handoff.
const row = (reason, file, ...words) => words.map((word) => ({ file, word, reason }));
const OLD = 'nobody: the two machine names of rows, records and reporters from before T-0425. They are read where there is no config (a stored row, an old CI record, the reporter of another machine), and PRT-T4 s2 and s5 hold them for a config with no pins',
  HAND = 'W4: one line of the table of programs', FAR = 'W6: the words of the page', OURS = 'the lead: the old words of our own desk, for its config; the file moves out of the repo when the live config has them';
const ALLOW = [...row(OLD, 'src/connectors-contract.mjs', 'qserver', "'mac'"), ...row(HAND, 'docs/handover.md', 'Mac'), ...row(FAR, 'docs/remote-machines.md', 'qserver', "'mac'", 'Mac'),
  ...row(OURS, 'docs/pins-t0425.json', 'QServer', 'qserver', 'Maple', 'AC_ERP', 'my-ops', 'ag-ci-replay', 'Asia/Kolkata', 'en-IN', "'mac'", 'Mac')];
const key = (a) => `${a.file} | ${a.word}`;
const now = hitsIn(ROOT);

test('PRT-T1 §1 the program and its texts name nothing of one house', () => {
  const ok = new Set(ALLOW.map(key)); assert.deepEqual([...now.first].filter(([k]) => !ok.has(k)).map(([k, line]) => `${k} | ${line}`), []);
  for (const f of ['src/modules/contract.mjs', 'examples/pipeline/graph.example.json', 'docs/config.md', 'README.md']) assert.ok(now.files.includes(f), `${f} is read`);
});

test('PRT-T1 §2 each entry of ALLOW still hits, says who takes it out, and stands there once', (t) => {
  assert.deepEqual(ALLOW.filter((a) => !now.first.has(key(a))).map(key), []); assert.equal(new Set(ALLOW.map(key)).size, ALLOW.length);
  for (const a of ALLOW) assert.match(a.reason, /^(?:W\d|the lead|nobody): .{10}/, key(a)); t.diagnostic(`ALLOW: ${ALLOW.length} entries in ${new Set(ALLOW.map((a) => a.file)).size} files`);
});

test('PRT-T1 §3 a planted word is found in every folder, two folders down too; a made-up value is not', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'prt-t1-')); t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const f of ONE) writeFileSync(join(root, f), ''); for (const d of TOP) mkdirSync(join(root, d, 'a', 'b'), { recursive: true });
  const found = (file, text) => { writeFileSync(join(root, file), text); try { return [...hitsIn(root).first.keys()]; } finally { writeFileSync(join(root, file), ''); } };
  const host = ['10', '20', '30', '40'].join('.'), mail = ['someone', 'corp.io'].join('@'), other = ['someone', 'else'].join('/');
  for (const d of TOP) assert.deepEqual(found(`${d}/a/b/x.mjs`, "const a = 'QServer';\n"), [`${d}/a/b/x.mjs | QServer`]);
  for (const f of ONE) assert.deepEqual(found(f, 'see Maple\n'), [`${f} | Maple`]);
  for (const [text, word] of [[`const h = '${host}';`, 'address'], [`const m = '${mail}';`, 'e-mail'], [`open https://github.com/${other}.git`, 'repo'], [`git@github.com:${other}`, 'repo'], [`gh pr list --repo ${other}`, 'repo'], [`run('gh', ['-R', '${other}'])`, 'repo'],
    [`gh api repos/${other}/pulls`, 'repo'], ["join(home, '.claude-accounts')", '.claude-accounts']]) assert.ok(found('src/a/x.mjs', text).includes(`src/a/x.mjs | ${word}`), text);
  for (const text of ["join(home, '.claude')", "'127.0.0.1' '0.0.0.0' '192.0.2.7' '198.51.100.7' '203.0.113.7'", "'a@example.com' 'b@mail.example.org' 'c@desk.test'", `https://github.com/${REPO_HOME}.git`, 'https://github.com/<owner>/<name>', '`repos/${owner}/${name}`', '// QServer', "'version 1.2.3'"])
    assert.deepEqual(found('src/a/x.mjs', text), [], text);
  assert.deepEqual(found('docs/a/x.md', 'on a Mac with TextEdit\n'), []); assert.deepEqual(found('docs/a/x.md', 'then the Mac reads it\n'), ['docs/a/x.md | Mac']); assert.deepEqual(found('public/a/x.css', '/* the\n QServer */ a {}\n'), []);
});

test('PRT-T1 §4 package.json names the home of the desk, and the install prompt and the docs give the same one', () => {
  assert.ok(REPO_HOME, 'package.json has a repository with a GitHub address');
  for (const f of ['INSTALL-PROMPT.md', 'README.md', 'docs/install.md']) { const got = [...read(ROOT, f).matchAll(/https:\/\/github\.com\/([\w.-]+\/[\w.-]+?)\.git\b/g)].map((m) => m[1]); assert.ok(got.length > 0, f); assert.deepEqual([...new Set(got)], [REPO_HOME], f); }
});

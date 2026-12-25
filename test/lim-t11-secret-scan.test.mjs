// LIM-T11 [sev:critical] Dev Desk T-0248: no sign-in secret name and no new account-switch path in the new desk files.
// Owner words (2026-12-24, verbatim): "use the same account, continue using it ... As soon as you hit the limit, let me know. I'll ... reset the account for this."
// Owner words (2026-12-24, verbatim): "there's no need to switch context as of now. We just want the process to be built, the entire process in a very structured way. Either we can access it from dev desk or from here via skill, let's say, but no need for us dedicatedly right now changing the account for now."
// What it proves (plan-r1.md section 3 and 11 A6, check-r1.md C10):
// LIM-T11 s1 every new desk code file of PLAN 10 exists (red until B4 and B5 land).
// LIM-T11 s2 no banned string of PLAN 3 in any new desk file (code, tests, fixtures, e2e). Patterns are joined from
//            parts here, so this file does not hold them either.
// LIM-T11 s3 C10: the only accounts URL in new code files is the GET /api/accounts/live (no new write path to switch).
// LIM-T11 s4 C10: useVerified is called exactly once in the new code files, and that call is in src/limits-api.mjs.
// LIM-T11 s5 the scan finds a planted banned string (guard against a scan that reads nothing).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const P = (...parts) => parts.join('');
// PLAN 3, joined from parts so that no file of the repo holds them whole.
const BANNED = [
  P('.credentials', '.json'), P('claude', '-accounts'), P('access', 'Token'), P('refresh', 'Token'),
  P('claudeAi', 'Oauth'), P('Bear', 'er '), P('find-generic', '-password'), P('account', ' next'),
];
// The new code files of PLAN 10 (desk repo). Tests, fixtures and the e2e are added below when they exist.
const CODE = ['src/limit-detect.mjs', 'src/limit-process.mjs', 'src/limits.mjs', 'src/limits-api.mjs', 'public/limits.js', 'public/limits.css'];
const EXTRA = ['e2e/limits-page.mjs', 'test/fixtures/limit-panes.json', 'test/fixtures/watchdog-stop-re.txt'];
const tests = () => readdirSync(join(ROOT, 'test')).filter((n) => /^lim-t\d+-.*\.test\.mjs$/.test(n)).map((n) => `test/${n}`);
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const present = (list) => list.filter((rel) => existsSync(join(ROOT, rel)));

function bannedHits(files, readText = read) {
  const hits = [];
  for (const rel of files) {
    const text = readText(rel);
    for (const b of BANNED) if (text.includes(b)) hits.push(`${rel}: ${b.length} characters banned string #${BANNED.indexOf(b) + 1}`);
  }
  return hits;
}

test('LIM-T11 s1 every new desk code file of PLAN 10 exists', () => {
  const missing = CODE.filter((rel) => !existsSync(join(ROOT, rel)));
  assert.deepEqual(missing, [], 'new code files missing');
});

test('LIM-T11 s2 no banned sign-in string in any new desk file', () => {
  const files = [...present(CODE), ...present(EXTRA), ...tests()];
  assert.ok(files.length >= 3, `the scan reads files (${files.length})`);
  assert.deepEqual(bannedHits(files), []);
});

test('LIM-T11 s3 the only accounts URL in new code files is GET /api/accounts/live', () => {
  const bad = [];
  for (const rel of [...present(CODE), ...present(['e2e/limits-page.mjs'])]) {
    for (const m of read(rel).matchAll(/\/api\/accounts(?:\/[A-Za-z0-9_.$%{}-]*)*/g)) {
      if (m[0] !== '/api/accounts/live') bad.push(`${rel}: ${m[0]}`);
    }
  }
  assert.deepEqual(bad, [], 'a new file names an accounts URL other than /api/accounts/live');
});

test('LIM-T11 s4 useVerified is called once, in src/limits-api.mjs', () => {
  const calls = [];
  for (const rel of present(CODE)) for (const _ of read(rel).matchAll(/\buseVerified\s*\(/g)) calls.push(rel);
  assert.deepEqual(calls, ['src/limits-api.mjs']);
});

test('LIM-T11 s5 the scan catches a planted banned string', () => {
  const planted = { 'x/a.mjs': `const f = '${P('access', 'Token')}';`, 'x/b.mjs': 'clean' };
  const hits = bannedHits(Object.keys(planted), (rel) => planted[rel]);
  assert.equal(hits.length, 1);
  assert.match(hits[0], /^x\/a\.mjs: /);
});

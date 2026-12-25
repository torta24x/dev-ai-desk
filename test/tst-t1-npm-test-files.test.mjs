// TST-T1 [sev:high] Dev Desk: `npm test` runs the test files and nothing else.
// GitHub ran test/fixtures/chat/fake-claude.mjs as a test and was red (run 51027547662, 2026-12-22); local runs named the files and never saw it.
// §1 the pattern in package.json takes every *.test.mjs under test/ and no helper · §2 no test file hides elsewhere
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { globSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const all = (dir) => readdirSync(join(ROOT, dir), { recursive: true }).map((f) => `${dir}/${f.split(sep).join('/')}`).filter((f) => f.endsWith('.mjs')).sort();

test('§1 npm test takes every test file and no helper', () => {
  const script = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).scripts.test;
  const pattern = /^node --no-warnings --test --import \.\/test\/helpers\/own-tmp\.mjs(?: --test-(?:timeout|concurrency)=\d+)* "([^"]+)"$/.exec(script)?.[1]; assert.ok(pattern, `npm test names no pattern: ${script}`);
  const taken = globSync(pattern, { cwd: ROOT }).map((f) => f.split(sep).join('/')).sort();
  assert.deepEqual(taken, all('test').filter((f) => f.endsWith('.test.mjs'))); assert.ok(taken.length > 100);
});
test('§2 no test file outside test/', () => { for (const d of ['src', 'public', 'scripts', 'e2e']) assert.deepEqual(all(d).filter((f) => f.endsWith('.test.mjs')), []); });

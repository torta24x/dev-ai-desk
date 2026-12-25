// DOC-T16 [sev:mid] Dev Desk T-0246 point 11: the four limits of the Docs scan (maxFileBytes, maxFiles, skipFolders, skipFiles) stand in one place, src/docs-scan.mjs.
// Owner words: none. The point comes from the review of 24 December 2026 (lead).
// DOC-T16 s1 (C2) DOCS_DEFAULTS and a scan without limits use the same four values. s2 the source of docs-api.mjs and of the test fixture holds none of them; the one place is frozen.
// DOC-T16 s3 other values in that one place (a scratch copy of src/ and the fixture) change the config, the scan and the fixture.
// Pin (true before and after the change, held by a planted fault): s1.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = join(import.meta.dirname, '..'), FIXTURE = 'test/fixtures/docs/homes.mjs';
// Written out here on purpose: the test is the second opinion on the values.
const WANT = { maxFileBytes: 262144, maxFiles: 3000, skipFolders: ['node_modules', '.git', 'worktrees', 'scratch', 'plugins', '.trash', 'synced'], skipFiles: ['*.bak*'] };
const OTHER = { maxFileBytes: 5000, maxFiles: 101, skipFolders: [...WANT.skipFolders.slice(0, -1), 'cellar'], skipFiles: ['*.old*'] };
const four = (o) => Object.fromEntries(Object.keys(WANT).map((k) => [k, o?.[k]]));
const temp = (t) => { const d = realpathSync(mkdtempSync(join(tmpdir(), 'doc-t16-'))); t.after(() => rmSync(d, { recursive: true, force: true })); return d; };
const put = (root, path, text) => { mkdirSync(dirname(join(root, path)), { recursive: true }); writeFileSync(join(root, path), text); };
const code = (path) => readFileSync(join(ROOT, path), 'utf8').replace(/^\s*\/\/.*$/gm, ''); // whole comment lines may name a value

// A scan with no limits given, over a home that shows each of the four values at work.
function usedBy({ scanDocs }, home, { maxFileBytes, maxFiles, skipFolders, skipFiles }) {
  const all = (id, include = ['**/*.md']) => ({ id, label: id, kind: 'repo', root: join(home, id), include, groups: [], archive: [], copies: false }); const run = (h) => JSON.parse(scanDocs({ homes: [h], home, cache: new Map() }).mapText); const col = (m, c) => m.files.map((f) => f[m.fileCols.indexOf(c)]);
  put(home, 'size/a.md', 'a'.repeat(maxFileBytes)); put(home, 'size/b.md', 'b'.repeat(maxFileBytes + 1)); const size = run(all('size'));
  for (const d of [...skipFolders, 'kept']) put(home, `skip/${d}/x.md`, '# X\n'); put(home, `skip/${skipFiles[0].replaceAll('*', 'q')}.md`, '# Old\n'); const skip = run(all('skip'));
  for (let i = 0; i <= maxFiles; i++) put(home, `many/n${i}.md`, ''); const many = run(all('many'));
  return { big: col(size, 'big'), shown: col(skip, 'path'), skipped: skip.homes[0].leftOut.skippedFolders, backup: skip.homes[0].leftOut.backup, count: many.files.length, over: many.homes[0].leftOut.limit, partial: many.partial };
}
const works = (v) => ({ big: [0, 1], shown: ['kept/x.md'], skipped: v.skipFolders.length, backup: 1, count: v.maxFiles, over: 1, partial: true });

test('DOC-T16 s1 the config and a scan without limits use the same four values', async (t) => {
  const { DOCS_DEFAULTS, docsConfig } = await import('../src/docs-api.mjs'); assert.deepEqual(four(DOCS_DEFAULTS), WANT); assert.deepEqual(four(docsConfig({}, {}, '/srv/people/marlowe')), WANT);
  assert.deepEqual(usedBy(await import('../src/docs-scan.mjs'), temp(t), WANT), works(WANT));
});

test('DOC-T16 s2 only src/docs-scan.mjs holds the four values, and nobody can change them there', async () => {
  const copies = (path) => { const s = code(path); return [/\b262_?144\b/, /\b3_?000\b/, /['"`]synced['"`]/, /['"`]\*\.bak\*['"`]/].map((re) => s.match(new RegExp(re, 'g'))?.length ?? 0); };
  assert.deepEqual({ api: copies('src/docs-api.mjs'), fixture: copies(FIXTURE), scan: copies('src/docs-scan.mjs') }, { api: [0, 0, 0, 0], fixture: [0, 0, 0, 0], scan: [1, 1, 1, 1] });
  const { DOCS_LIMITS } = await import('../src/docs-scan.mjs'); assert.deepEqual(DOCS_LIMITS, WANT); assert.deepEqual([DOCS_LIMITS, DOCS_LIMITS.skipFolders, DOCS_LIMITS.skipFiles].map(Object.isFrozen), [true, true, true]);
});

test('DOC-T16 s3 other values in the one place reach the config, the scan and the fixture', async (t) => {
  const copy = temp(t); cpSync(join(ROOT, 'src'), join(copy, 'src'), { recursive: true }); cpSync(join(ROOT, 'public'), join(copy, 'public'), { recursive: true }); put(copy, 'package.json', readFileSync(join(ROOT, 'package.json'), 'utf8')); put(copy, FIXTURE, readFileSync(join(ROOT, FIXTURE), 'utf8'));
  const file = join(copy, 'src/docs-scan.mjs'); let s = readFileSync(file, 'utf8'); for (const [re, to] of [[/\b262_?144\b/, '5000'], [/\b3_?000\b/, '101'], [/(['"`])synced\1/, "'cellar'"], [/(['"`])\*\.bak\*\1/, "'*.old*'"]]) { assert.match(s, re); s = s.replace(re, to); } writeFileSync(file, s);
  const from = (path) => import(pathToFileURL(join(copy, path)).href); const { DOCS_DEFAULTS, docsConfig } = await from('src/docs-api.mjs'); const { LIMITS } = await from(FIXTURE);
  assert.deepEqual({ defaults: four(DOCS_DEFAULTS), config: four(docsConfig({}, {}, '/srv/people/marlowe')), fixture: four(LIMITS) }, { defaults: OTHER, config: OTHER, fixture: OTHER });
  assert.deepEqual(usedBy(await from('src/docs-scan.mjs'), temp(t), OTHER), works(OTHER));
});

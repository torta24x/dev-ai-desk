// CHT-T18 [sev:critical] Dev Desk T-0210: closing the desk's database to other users never puts what it holds at risk.
// Owner words (2026-12-22, verbatim): "option to tracka nd maintain deatils and promtps and outpu there"
// CHT-T18 s1 the desk has its database open, the chat closes it to others, another process reads it once, the desk is killed: every row is there.
// CHT-T18 s2 nothing in src/ opens, reads or copies desk.sqlite, -wal or -shm but SQLite: on Linux, closing such a file drops the locks of the whole process.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const API = new URL('../src/chat-api.mjs', import.meta.url).href;
test('CHT-T18 s1 no row is lost', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'cht-t18-')); t.after(() => rmSync(dir, { recursive: true, force: true })); const file = join(dir, 'desk.sqlite'); const desk = join(dir, 'desk.mjs');
  const reader = "const { DatabaseSync } = require('node:sqlite'); const d = new DatabaseSync(process.argv[1]); d.prepare('SELECT count(*) FROM t').get(); d.close()";
  writeFileSync(desk, `import { DatabaseSync } from 'node:sqlite'; import { execFileSync } from 'node:child_process'; import { existsSync } from 'node:fs'; import { closeToOthers } from ${JSON.stringify(API)};
const file = ${JSON.stringify(file)}; const a = new DatabaseSync(file); a.exec("PRAGMA journal_mode = WAL; CREATE TABLE t (x); INSERT INTO t VALUES ('before')"); const b = new DatabaseSync(file); b.prepare('SELECT count(*) FROM t').get();
const why = closeToOthers(${JSON.stringify(dir)}, file); execFileSync(process.execPath, ['--no-warnings', '-e', ${JSON.stringify(reader)}, file]); const wal = existsSync(file + '-wal');
for (let i = 0; i < 50; i++) a.exec("INSERT INTO t VALUES ('row')"); console.log(JSON.stringify({ why, wal })); process.kill(process.pid, 'SIGKILL');`);
  const r = spawnSync(process.execPath, ['--no-warnings', desk], { encoding: 'utf8' }); assert.equal(r.signal, 'SIGKILL', r.stderr); assert.deepEqual(JSON.parse(r.stdout), { why: null, wal: true }, 'the write log is still there after another process read');
  for (const f of [file, `${file}-wal`, `${file}-shm`]) assert.equal((statSync(f).mode & 0o777).toString(8), '600', f); assert.ok(existsSync(file)); const z = new DatabaseSync(file); assert.equal(z.prepare('SELECT count(*) AS n FROM t').get().n, 51); z.close();
});
test('CHT-T18 s2 only SQLite opens these files', () => {
  const src = new URL('../src/', import.meta.url); const bad = []; let seen = 0;
  const OPENS = /\b(?:openSync|open|readFileSync|readFile|createReadStream|createWriteStream|copyFileSync|copyFile|cpSync|appendFileSync|writeFileSync|truncateSync)\s*\(([^\n]*)/g;
  for (const f of readdirSync(src).filter((x) => x.endsWith('.mjs'))) for (const m of readFileSync(new URL(f, src), 'utf8').matchAll(OPENS)) { seen++; if (/dbFile|sqlite|-wal|-shm/.test(m[1])) bad.push(`${f}: ${m[0].slice(0, 100)}`); }
  assert.ok(seen > 20, `the search finds the calls (${seen})`); assert.deepEqual(bad, []);
  const api = readFileSync(new URL('chat-api.mjs', src), 'utf8'); assert.doesNotMatch(api, /\bopenSync\b|\bfchmod/, 'the chat changes the mode by path');
});

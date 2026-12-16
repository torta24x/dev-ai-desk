// T-0043 (item 1, BU-T2b, BU-T2): flow_agent gains a repo column on an old board db, and the collector stores each
// agent's repo when it first finds it, so a removed worktree keeps its repo. Seams: collect() on a db file, then the
// /api/flow routes (flowRoute) and PRAGMA table_info for the schema.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { collect } from '../src/collector.mjs';
import { flowRoute } from '../src/flowapi.mjs';

// the base's exact flow_agent DDL (8dd1d0c): the CREATE, then the machine column the base adds by ALTER
const BASE_DDL = `CREATE TABLE flow_agent (id TEXT PRIMARY KEY, session TEXT, parent TEXT, kind TEXT, name TEXT, description TEXT,
  ticket TEXT, model TEXT, state TEXT, blocked TEXT, doing TEXT, prompt TEXT, result TEXT, cwd TEXT, branch TEXT,
  files TEXT, tokens TEXT, by_model TEXT, context INTEGER, mem_kb INTEGER, peak_mem_kb INTEGER, started INTEGER, last INTEGER, seen_at INTEGER)`;
const NOW = Date.parse('2026-12-07T10:00:00Z');
const cols = (db) => db.prepare('PRAGMA table_info(flow_agent)').all().map((c) => c.name);
const seed = (db, id, cwd) => db.prepare(`INSERT INTO flow_agent (id, session, kind, name, model, state, cwd, files, tokens, by_model, context, started, last, seen_at)
  VALUES (?, ?, 'lead', ?, 'claude-opus-5-5', 'ended', ?, '[]', '{}', '{}', 0, ?, ?, ?)`).run(id, id, id, cwd, NOW - 60_000, NOW - 30_000, NOW - 30_000);
function dirs() {
  const root = mkdtempSync(join(tmpdir(), 'desk-colrepo-'));
  mkdirSync(join(root, 'projects'), { recursive: true });
  mkdirSync(join(root, 'code', 'erp', '.git'), { recursive: true });
  return root;
}
const run = (db, root) => collect({ db, claudeProjectsDir: join(root, 'projects'), procRoot: join(root, 'proc'), now: NOW, runGit: async () => null });
const route = (db, path, qs = '') => flowRoute({ db, config: {}, now: () => NOW }, path, new URLSearchParams(qs));

test('BU-T2b an old db (machine, no repo) opens, gains repo, keeps its rows, and they get the fallback repo', async () => {
  const root = dirs(); const file = join(root, 'desk.sqlite');
  const old = new DatabaseSync(file); old.exec(BASE_DDL); old.exec('ALTER TABLE flow_agent ADD COLUMN machine TEXT');
  seed(old, 'A1', join(root, 'code', 'erp')); seed(old, 'A2', join(root, 'code', 'erp')); old.close();
  const db = new DatabaseSync(file);
  await assert.doesNotReject(run(db, root));
  assert.ok(cols(db).includes('repo'));
  const rows = db.prepare('SELECT id FROM flow_agent ORDER BY id').all().map((r) => r.id);
  assert.deepEqual(rows, ['A1', 'A2']);
  const agents = route(db, '/api/flow/agents', 'state=all');
  assert.deepEqual(agents.map((a) => a.repo), ['erp', 'erp'], 'fallback: the folder\'s checkout');
  const before = cols(db).length;
  await assert.doesNotReject(run(db, root));
  assert.equal(cols(db).length, before, 'a second open adds nothing');
  db.close(); rmSync(root, { recursive: true, force: true });
});

test('BU-T2b a db with neither machine nor repo ends with both; a fresh db has repo from the CREATE', async () => {
  const root = dirs();
  const older = new DatabaseSync(':memory:'); older.exec(BASE_DDL); seed(older, 'A1', '/nowhere');
  await run(older, root);
  assert.ok(cols(older).includes('machine')); assert.ok(cols(older).includes('repo'));
  const fresh = new DatabaseSync(':memory:'); await run(fresh, root);
  assert.ok(cols(fresh).includes('repo'));
  rmSync(root, { recursive: true, force: true });
});

test('BU-T2 the repo is written on the row on the next collect, so a removed worktree keeps its repo after a restart', async () => {
  const root = dirs(); const db = new DatabaseSync(':memory:');
  await run(db, root);
  const wt = join(root, 'code', 'erp-wt'); mkdirSync(join(root, 'code', 'erp', '.git', 'worktrees', 'erp-wt'), { recursive: true });
  mkdirSync(wt); (await import('node:fs')).writeFileSync(join(wt, '.git'), `gitdir: ${join(root, 'code', 'erp', '.git', 'worktrees', 'erp-wt')}\n`);
  seed(db, 'W1', wt);
  await run(db, root);
  assert.equal(db.prepare("SELECT repo FROM flow_agent WHERE id = 'W1'").get().repo, 'erp', 'stored on the row');
  // the worktree is removed and the server restarts: a folder never looked up before stands in for the lost cache
  seed(db, 'W2', join(root, 'code', 'gone-wt')); db.prepare("UPDATE flow_agent SET repo = 'erp' WHERE id = 'W2'").run();
  assert.equal(route(db, '/api/flow/agents', 'state=all').find((a) => a.id === 'W2').repo, 'erp');
  rmSync(root, { recursive: true, force: true });
});

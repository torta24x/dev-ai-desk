// FRZ-T10 (T-0216) [sev:high] One collection asks once per ticket whether its agent now holds it, not once per agent.
// Measured on real data, 2026-12-22: the same whole-table search for each of the agents blocked the desk for 2 s in every round.
// §1 many agents on one ticket: one search · §2 two tickets: each keeps its own answer · §3 the next collection asks again
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { collect, getAgent } from '../src/collector.mjs';

const NOW = Date.parse('2026-12-22T09:00:00Z');
const id = (n) => `00000000-aaaa-4bbb-8ccc-${String(n).padStart(12, '0')}`;
const ticket = (key, agent) => ({ key, branch: 'main', agent, status: 'building' }); // a shared branch: only then is the question asked
// `count` quiet sessions whose transcripts name no ticket, and a database that counts the "who holds it" searches.
function setup(t, count) {
  const dir = mkdtempSync(join(tmpdir(), 'desk-frz10-')); t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'projects', 'p'), { recursive: true }); mkdirSync(join(dir, 'proc'));
  for (let n = 1; n <= count; n++) writeFileSync(join(dir, 'projects', 'p', `${id(n)}.jsonl`),
    JSON.stringify({ type: 'user', timestamp: '2026-12-22T08:00:00Z', cwd: '/srv/x', gitBranch: 'main', message: { role: 'user', content: `job ${n}` } }) + '\n');
  const real = new DatabaseSync(':memory:'); const asked = [];
  const db = { exec: (s) => real.exec(s), prepare(sql) { const st = real.prepare(sql);
    return /^SELECT 1 FROM flow_agent WHERE name/.test(sql) ? { get: (...a) => { asked.push(a.join(' ')); return st.get(...a); } } : st; } };
  const run = (boardTickets) => collect({ db, claudeProjectsDir: join(dir, 'projects'), procRoot: join(dir, 'proc'), now: NOW, runGit: async () => null, boardTickets });
  const give = (n, key) => real.prepare('UPDATE flow_agent SET ticket = ? WHERE id = ?').run(key, id(n));
  const holder = (name, key) => real.prepare("INSERT INTO flow_agent (id, session, kind, name, ticket, state, seen_at) VALUES (?, 's', 'helper', ?, ?, 'ended', 0)").run(`h-${name}`, name, key);
  return { real, asked, run, give, holder, of: (n) => getAgent(real, id(n)).ticket };
}

test('§1 twelve agents kept on one ticket: one search, and every agent keeps it', async (t) => {
  const s = setup(t, 12); await s.run([]); for (let n = 1; n <= 12; n++) s.give(n, 'T-0900');
  await s.run([ticket('T-0900', 'nobody')]);
  assert.deepEqual(s.asked, ['nobody T-0900']);
  for (let n = 1; n <= 12; n++) assert.equal(s.of(n), 'T-0900');
});

test('§2 two tickets: the one whose agent holds it lets the others go, the other one keeps them', async (t) => {
  const s = setup(t, 4); await s.run([]); s.give(1, 'T-0901'); s.give(2, 'T-0902'); s.give(3, 'T-0901'); s.give(4, 'T-0902'); s.holder('owner-1', 'T-0901');
  const inserts = await s.run([ticket('T-0901', 'owner-1'), ticket('T-0902', 'nobody')]); assert.ok(inserts);
  assert.deepEqual([...s.asked].sort(), ['nobody T-0902', 'owner-1 T-0901']);
  assert.deepEqual([1, 2, 3, 4].map(s.of).map((k) => k ?? null).filter((k) => k !== null), ['T-0902', 'T-0902']);
});

test('§3 the next collection asks again: a new holder is seen', async (t) => {
  const s = setup(t, 2); await s.run([]); s.give(1, 'T-0903'); s.give(2, 'T-0903');
  const T = [ticket('T-0903', 'late')]; await s.run(T); assert.equal(s.of(1), 'T-0903');
  s.holder('late', 'T-0903'); await s.run(T);
  assert.equal(s.asked.length, 2);
  assert.equal(s.of(1) ?? null, null);
});

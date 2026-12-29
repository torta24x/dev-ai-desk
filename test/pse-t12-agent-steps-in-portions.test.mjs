// PSE-T12 [sev:high] Dev Desk T-0237: the agent steps for Branches are read in small portions, so nobody waits for the whole table.
// Found 29 Dec on the live desk: 27 stops of 102 to 236 ms in half an hour, one for each Branches answer; the read of 5,000 agents in one go was the largest part.
// s1 fresh() then forRows() gives, step for step, what the read in one go gives, over 6,000 agents, equal start times and names (mutant: no sort by start; the oldest kept instead of the newest)
// s2 fresh() hands the thread over at least once for each 500 agents, and a second caller waits for the same read (mutant: no turn between portions)
// s3 inside 15 s nothing is read again; after it, a call reads again · s4 the route waits for fresh() before it makes the answer (mutant: no await) · s5 a table that cannot be read keeps the old steps
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { openBranchSteps } from '../src/branch-steps.mjs';
import { branchesRoute } from '../src/branches-api.mjs';

const N = 6000; const ROLES = ['plan', 'check', 'build', 'test', 'run', 'review'];
function table() {
  const db = new DatabaseSync(':memory:'); db.exec(`CREATE TABLE flow_agent (id TEXT PRIMARY KEY, kind TEXT, name TEXT, description TEXT, branch TEXT, model TEXT, state TEXT, blocked TEXT, started INTEGER, last INTEGER);
    CREATE TABLE flow_name (id TEXT PRIMARY KEY, ticket TEXT NOT NULL, letter TEXT NOT NULL, n INTEGER NOT NULL, role TEXT NOT NULL, at INTEGER NOT NULL)`);
  const put = db.prepare('INSERT INTO flow_agent VALUES (?,?,?,?,?,?,?,?,?,?)'); db.exec('BEGIN');
  for (let i = 0; i < N; i++) { const key = `T-${String(1 + (i % 40)).padStart(4, '0')}`; const at = 1_700_000_000_000 + (i < 2000 ? i : Math.floor(i / 3) * 3) * 20_000; /* equal start times, but not where the 5,000 end */ put.run(`zz${(i * 7919) % N}`, i % 11 ? 'helper' : 'lead', `a${i}`, `${ROLES[i % 6]} ${key}${[0, 1, 4].includes(i % 6) ? ' r1' : ''}: made-up work`, `work/${key.toLowerCase()}-lamp`, 'claude-opus-5-5', i % 97 ? 'ended' : 'active', i % 50 ? null : 'api', at, at + 5000 + i); }
  db.exec('COMMIT'); return db;
}
const rows = Array.from({ length: 40 }, (_, i) => ({ id: `r${i}`, repo: 'lamp', branch: `work/t-${String(i + 1).padStart(4, '0')}-lamp`, tipAt: i, cells: {} }));
const out = (s) => [...s.forRows(rows)].map(([id, v]) => [id, v]);

test('PSE-T12 s1 in portions the same steps as in one go', async () => {
  const db = table(); const one = openBranchSteps({ db, repos: ['lamp'] }), two = openBranchSteps({ db, repos: ['lamp'] }); await two.fresh(); const want = out(one); assert.equal(want.length, 40); assert.ok(want.every(([, v]) => v.steps.length > 20), 'the case is real'); assert.deepEqual(out(two), want);
  // straight from the table: of the newest 5,000 agents, each ticket's steps are its newest ended ones, oldest first, and each running one, however old
  const all = db.prepare("SELECT description, started, state FROM flow_agent WHERE kind = 'helper' ORDER BY started DESC LIMIT 5000").all();
  for (const [id, v] of want) { const key = `T-${String(Number(id.slice(1)) + 1).padStart(4, '0')}`; const mine = all.filter((x) => x.description.includes(key)).reverse(), at = (list) => list.map((x) => Math.floor(x.started / 1000)); const [over, going] = [v.steps.filter((x) => x[3] !== 'running'), v.steps.filter((x) => x[3] === 'running')].map((l) => l.map((x) => x[1]));
    assert.deepEqual(over, at(mine.filter((x) => x.state !== 'active')).slice(-over.length), `${key}: the newest ended, in order`); assert.deepEqual(going, at(mine.filter((x) => x.state === 'active')), `${key}: each running one`); assert.equal(v.steps.length + v.more, mine.length, `${key}: and the count of the rest`); }
});
test('PSE-T12 s2 others get the thread between the portions, and two callers share one read', async () => {
  const db = table(); const s = openBranchSteps({ db, repos: ['lamp'] }); let turns = 0, on = true; const tick = () => { turns++; if (on) setImmediate(tick); }; setImmediate(tick); try { const a = s.fresh(), b = s.fresh(); assert.equal(a, b); await a; } finally { on = false; } assert.ok(turns >= N / 500, `${turns} turns`);
});
test('PSE-T12 s3 kept for 15 s', async () => {
  const db = table(); let at = 1e12, reads = 0; const seen = { prepare: (q) => { if (/FROM flow_agent/.test(q)) reads++; return db.prepare(q); } }; const s = openBranchSteps({ db: seen, repos: ['lamp'], now: () => at });
  await s.fresh(); const first = reads; assert.ok(first > 0); await s.fresh(); out(s); assert.equal(reads, first, 'nothing is read again'); at += 16_000; await s.fresh(); assert.ok(reads > first); const second = reads; out(s); assert.equal(reads, second, 'the answer uses what fresh() read');
});
test('PSE-T12 s4 the route waits for the fresh steps', async () => {
  const order = []; const branches = { enabled: true, fresh: async () => { await new Promise((r) => setTimeout(r, 20)); order.push('fresh'); }, view: () => { order.push('view'); return { repos: [] }; }, watch: async () => { order.push('watch'); return { repos: [] }; } };
  await branchesRoute({ method: 'GET', path: '/api/branches', query: new URLSearchParams(''), branches, isOwner: true }); assert.deepEqual(order, ['fresh', 'watch']);
  order.length = 0; await branchesRoute({ method: 'GET', path: '/api/branches', query: new URLSearchParams('peek=1'), branches, isOwner: true }); assert.deepEqual(order, ['fresh', 'view']);
});
test('PSE-T12 s5 a table that cannot be read keeps the old steps', async (t) => {
  const db = table(); let at = 1e12, bad = false; const s = openBranchSteps({ db: { prepare: (q) => { if (bad) throw Object.assign(new Error('no'), { code: 'ZZ' }); return db.prepare(q); } }, repos: ['lamp'], now: () => at }); await s.fresh(); const want = out(s);
  const err = console.error; const said = []; console.error = (x) => said.push(x); t.after(() => { console.error = err; }); bad = true; at += 16_000; await s.fresh(); assert.deepEqual(out(s), want); at += 16_000; await s.fresh(); assert.equal(said.length, 1, 'said once');
});

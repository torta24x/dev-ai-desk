// PSE-T9 [sev:high] Dev Desk T-0237: a round writes a row only when it differs from the row in the database at that moment.
// Owner words: none (review of T-0237: with every row written each round the log was 18 MB and its one checkpoint held the desk 150 to 306 ms).
// §1 a quiet round changes no row and leaves almost no log; a grown one changes its own · §2 every column changed by hand is right after the next round
// §3 every column a chat file, a meta, a process or a machine file can move lands · §4 the ended sweep and the deletes still work on rows that were not written
// §5 two rounds at once on one handle leave its settings as they were · §6 4,000 rows: the checkpoint of a quiet round is short
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { world, watchDb, user, said, macAgent, macFile, rowsOf, NOW, S, MIN, HOUR, L1, L2, P1, P2, H1, H2, H4 } from './helpers/pse-fixture.mjs';

const T = NOW - HOUR; const pragma = (db, name) => Object.values(db.prepare(`PRAGMA ${name}`).get())[0];
const rows = (w) => new Map(rowsOf(w.dbs[1], 'flow_agent').map((r) => [r.id, r]));
// The rows that are not what they were, told by the table itself, not by the collector. seen_at of a running agent moves each round.
const moved = (a, b) => [...b].filter(([id, r]) => JSON.stringify(a.get(id)) !== JSON.stringify(r)).map(([id]) => id).sort();
const go = async (w) => { const a = rows(w); w.now += 30 * S; await w.collectNew(); return { ids: moved(a, rows(w)), fig: w.nu.lastWork() }; };

test('PSE-T9 §1 a quiet round writes nothing, a grown one its own row', async (t) => {
  const w = await world(t, { onDisk: true }); w.now += 3 * HOUR; await w.collectNew(); await go(w); // all ended, tasks saved
  let r = await go(w); assert.deepEqual(r.ids, []); assert.equal(r.fig.rowsWritten, 0); assert.ok(r.fig.walBytes < 20_000, `log of a quiet round: ${r.fig.walBytes}`); assert.equal(typeof r.fig.longestCheckpointMs, 'number');
  w.add(H4, [said('new', T, { text: 'zz grown' })], w.now - 2 * HOUR); r = await go(w); assert.deepEqual(r.ids, ['h4']); assert.equal(r.fig.rowsWritten, 1); assert.equal(w.row('h4').doing, 'zz grown');
  r = await go(w); assert.equal(r.fig.rowsWritten, 0); w.touch(P1, w.now); r = await go(w); assert.deepEqual(r.ids, [L1]); assert.equal(w.row(L1).state, 'active'); assert.equal(w.row(L1).seen_at, w.now);
  r = await go(w); assert.deepEqual(r.ids, [L1], 'a running agent is seen in every round: the ended sweep reads seen_at');
  w.now += 3 * HOUR; await go(w); await go(w); await w.restart(); r = await go(w); assert.deepEqual(r.ids, []); assert.equal(r.fig.rowsWritten, 0, 'the first round after a restart compares with the table too');
});

test('PSE-T9 §2 a row changed by hand is put right by the next round, column by column', async (t) => {
  const w = await world(t); w.now += 3 * HOUR; await w.collectNew(); await go(w); const db = w.dbs[1]; const before = rows(w);
  const cols = db.prepare('PRAGMA table_info(flow_agent)').all().map((c) => c.name); let tried = 0;
  // Not the collector's to write again: the key; repo (kept once found); seen_at (when it was written); for this machine's rows machine and
  // prompt_full; for another machine's rows what it never sends. The old collector left these alone too.
  const local = new Set(['id', 'repo', 'seen_at', 'machine', 'prompt_full']), far = new Set([...local, 'description', 'blocked', 'doing', 'result', 'branch', 'files', 'tokens', 'by_model', 'context', 'mem_kb', 'peak_mem_kb'].filter((c) => !['machine', 'prompt_full'].includes(c)));
  for (const [id, skip] of [['h1', local], [L1, local], ['mac-m-a', far]]) for (const c of cols) if (!skip.has(c)) for (const bad of ['by hand', null, 7]) {
    if ((c === 'machine' || c === 'peak_mem_kb') && bad !== 'by hand') continue; // no machine = a row of this machine; the peak only grows from what is stored
    if (c === 'peak_mem_kb') continue; if (Object.is(before.get(id)[c], bad)) continue;
    db.prepare(`UPDATE flow_agent SET ${c} = ? WHERE id = ?`).run(bad, id); await go(w); tried++;
    const now = rows(w).get(id), was = before.get(id); assert.deepEqual({ ...now, seen_at: 0 }, { ...was, seen_at: 0 }, `${id}.${c} = ${bad}`);
  }
  assert.ok(tried > 90, `${tried} tried`);
  db.prepare('UPDATE flow_agent SET peak_mem_kb = NULL WHERE id = ?').run(L1); await go(w); assert.equal(w.row(L1).peak_mem_kb, 5700, 'the peak is taken from the process again');
  db.prepare('DELETE FROM flow_agent WHERE id = ?').run('h1'); await go(w); assert.equal(w.row('h1').name, 'build one');
});

test('PSE-T9 §3 every change at the source lands, alone', async (t) => {
  const w = await world(t); w.now += 3 * HOUR; const check = async (label, id, cols) => { const a = rows(w).get(id); w.now += 30 * S; await w.check(label); const b = rows(w).get(id);
    for (const c of cols) assert.notDeepEqual(b[c], a[c], `${label}: ${c}`); }; await w.check('first'); w.now += 30 * S; await w.check('quiet');
  const old = w.now - 2 * HOUR; const o = { cwd: w.alpha, branch: 'feature/zz-one' };
  w.add(H1, [said('a1', T + MIN, { ...o, model: 'claude-other-zz', text: 'other words', tool: ['Read', { file_path: `${w.alpha}/new.txt` }] })], old); await check('a reply', 'h1', ['model', 'doing', 'result', 'files', 'tokens', 'by_model', 'last']);
  w.add(H1, [said('a2', T + 2 * MIN, { ...o, read: 555 })], old); await check('context', 'h1', ['context']);
  w.add(H1, [said('a3', T - 9 * HOUR, { ...o, cwd: w.beta, branch: 'feature/zz-two' })], old); await check('cwd, branch, started', 'h1', ['cwd', 'branch', 'started']);
  w.add(H1, [JSON.stringify({ type: 'system', subtype: 'api_error', timestamp: new Date(T + 3 * MIN).toISOString(), error: { message: 'zz busy' } })], old); await check('blocked', 'h1', ['blocked']);
  w.meta(H1, { name: 'other T-0102', description: 'other', parentAgentId: 'h2' }); await check('meta', 'h1', ['name', 'description', 'parent', 'ticket']);
  w.write(H1, [user('another first prompt', T, o)], old); await check('prompt', 'h1', ['prompt']);
  w.pid(100, { comm: 'claude', kb: 9000, argv: ['claude', '--resume', L1] }); await check('memory', L1, ['mem_kb', 'peak_mem_kb']); w.touch(P1, w.now); await check('state', L1, ['state', 'seen_at']);
  const far = (more) => w.inbox('mac.json', macFile([macAgent('m-a', { title: 'T-0101 on the mac', ...more }), macAgent('m-b', { parent: 'm-a', session: 'm-a', kind: 'helper' })]), w.now + 5 * S);
  for (const [col, more] of [['name', { title: 'zz T-0101' }], ['model', { model: 'zz' }], ['prompt', { prompt: 'x' }], ['cwd', { project: 'eta' }], ['started', { started: 5 }], ['last', { last: 6 }], ['parent', { parent: 'm-c' }], ['session', { session: 'm-c' }], ['kind', { kind: 'helper' }], ['ticket', { title: 'T-0102 x' }], ['state', { state: 'ended' }]]) {
    far({}); w.now += S; await w.check('mac as before'); far(more); await check(`mac ${col}`, 'mac-m-a', [col]); }
  w.inbox('mac.json', macFile([macAgent('m-n', { prompt: undefined, ask: 'short' })]), w.now); await w.check('ask only'); w.inbox('mac.json', macFile([macAgent('m-n', { prompt: 'short' })]), w.now); await check('the same words, now whole', 'mac-m-n', ['prompt_full']);
});

test('PSE-T9 §4 a file that is gone ends its agent, a folder outside the repos deletes its rows', async (t) => {
  const w = await world(t); w.touch(P2, w.now); await w.check('first'); for (let i = 0; i < 3; i++) { w.now += 5 * S; await w.check(`quiet ${i}`); assert.equal(w.row(L2).state, 'active', 'an unchanged running agent stays running'); }
  w.gone(P2); w.now += 5 * S; await w.check('gone'); assert.equal(w.row(L2).state, 'ended');
  w.now += 3 * HOUR; await w.check('all ended'); w.now += 30 * S; await w.check('quiet'); w.repos = [w.beta]; w.now += 30 * S; await w.check('alpha is out'); assert.equal(w.row(L1), undefined); assert.equal(w.row('h2'), undefined);
  w.repos = null; w.now += 30 * S; await w.check('alpha is back'); assert.ok(w.row(L1) && w.row('h2'));
});

test('PSE-T9 §5 two rounds at once on one handle: both settings are back after the last one', async (t) => {
  const w = await world(t, { onDisk: true }); const db = w.dbs[1]; db.exec('PRAGMA synchronous = NORMAL'); db.exec('PRAGMA wal_autocheckpoint = 777');
  for (const late of [0, 1, 3, 8]) { w.inbox(`mac.bf-${late + 1}-1.json`, macFile([macAgent(`b${late}`)])); const auto = new Set(); const h = watchDb(db, { commit: () => auto.add(pragma(db, 'wal_autocheckpoint')) }).db;
    const one = w.collectNew({ db: h }); for (let i = 0; i < late; i++) await new Promise(setImmediate); const two = w.collectNew({ db: h }); await Promise.all([one, two]); assert.deepEqual([...auto], [0], 'off in every part of both');
    assert.deepEqual([pragma(db, 'synchronous'), pragma(db, 'wal_autocheckpoint')], [1, 777], `the second ${late} turns later`); }
  await assert.rejects(Promise.all([w.collectNew(), w.collectNew({ db: new Proxy(db, { get(d, k) { if (k === 'exec') return (q) => { if (q === 'BEGIN') throw new Error('zz no'); return d.exec(q); }; const v = d[k]; return typeof v === 'function' ? v.bind(d) : v; } }) })]), /zz no/);
  await new Promise((r) => setTimeout(r, 300)); assert.deepEqual([pragma(db, 'synchronous'), pragma(db, 'wal_autocheckpoint')], [1, 777], 'after a fault in one of them');
});

test('PSE-T9 §6 4,000 rows: almost no log and a short checkpoint in a quiet round', async (t) => {
  const w = await world(t, { empty: true, onDisk: true }); w.dbs[1].exec('PRAGMA synchronous = NORMAL'); const words = 'made up words. '.repeat(270);
  for (let i = 0; i < 4000; i++) w.write(`-work-p${i % 9}/zz-${i}.jsonl`, [user(`${i} ${words}`, T), said(`m${i}`, T + S, { text: words })], NOW - HOUR);
  await w.collectNew(); const first = w.nu.lastWork(); assert.equal(first.rowsWritten, 4000); const quiet = []; for (let i = 0; i < 3; i++) quiet.push((await go(w)).fig);
  t.diagnostic(JSON.stringify([first, ...quiet].map((f) => ({ rows: f.rowsWritten, logKb: Math.round(f.walBytes / 1024), checkpoint: Math.round(f.longestCheckpointMs) }))));
  for (const f of quiet) { assert.equal(f.rowsWritten, 0); assert.ok(f.walBytes < 100_000, `log ${f.walBytes}`); } assert.ok(Math.min(...quiet.map((f) => f.longestCheckpointMs)) <= 100);
});

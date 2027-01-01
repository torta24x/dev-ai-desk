// DDN-T41 DDN-T42 DDN-T43 [sev:high] Dev Desk T-0105: a prompt stored from an ask line only says so, and a batched backfill brings whole prompts.
// Owner words (2026-12-06, verbatim): "prompts in dev desk nodes are not visibale , if they are ther but not visible then make them suraface to UI else identify the gap and fix this post that run /retro"
// DDN-T41 getAgent (src/collector.mjs): promptPartial true only for a machine row whose prompt is 1..100 chars and prompt_full is not 1; the column is added to an old table; old rows keep NULL.
// DDN-T42 readInbox + collect (src/collector.mjs): <machine>.bf-<digits>-<digits>.json batch files are read before <machine>.json, agents stored ended, files listed in consumed and removed after COMMIT only; other dotted names are skipped.
// DDN-T43 backfillBatches + the --backfill command line (src/mac-reporter.mjs): non-active agents with a prompt, newest first, each batch within maxBytes, under 500 agents, no prompt dropped or cut, masked, no chainFlow; --days defaults to 30.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PINS } from './fixtures/pins.mjs'; // T-0425: this test holds what OUR desk shows
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import * as R from '../src/mac-reporter.mjs';
import * as K from '../src/collector.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const line = (o) => JSON.stringify(o) + '\n';
const touchAt = (p, now, ageS) => { const t = new Date(now - ageS * 1000); utimesSync(p, t, t); };
const NOW = Date.parse('2026-12-14T10:00:00Z');
const ASK100 = 'a'.repeat(100);
const P250 = ("first line of a whole prompt\n" + "b".repeat(100) + "\n" + "c".repeat(150)).slice(0, 250);

// ---------------- inbox helpers (copied in style from prompt-visible.test.mjs) ----------------
const agent = (id, over = {}) => ({ id, session: id, parent: null, kind: 'lead', project: 'AC_ERP', model: 'claude-opus-5-5',
  title: `title ${id}`, ask: ASK100, state: 'ended', started: NOW - 600e3, last: NOW - 60e3, machine: 'mac', ...over });
function board() {
  const root = mkdtempSync(join(tmpdir(), 'desk-pp-'));
  const projects = join(root, 'projects'); mkdirSync(projects);
  const inbox = join(root, 'inbox'); mkdirSync(inbox);
  const db = new DatabaseSync(join(root, 'desk.sqlite'));
  const putPlain = (agents) => { const f = join(inbox, 'mac.json'); writeFileSync(f, JSON.stringify({ machine: 'mac', at: NOW, agents })); touchAt(f, NOW, 20); return f; };
  const putFile = (name, body) => { const f = join(inbox, name); writeFileSync(f, typeof body === 'string' ? body : JSON.stringify(body)); return f; };
  const run = () => K.collect({ db, claudeProjectsDir: projects, procRoot: join(root, 'proc'), now: NOW, config: PINS, runGit: async () => null, inboxDir: inbox, boardTickets: [] });
  const get = (id) => K.getAgent(db, `mac-${id}`);
  return { root, projects, inbox, db, putPlain, putFile, run, get };
}
const flag = (a) => ('promptPartial' in a ? a.promptPartial : undefined);

// ---------------- DDN-T41: promptPartial ----------------
test('DDN-T41 a: a prompt sent whole (250 chars, three lines) is not partial', async () => {
  const b = board(); b.putPlain([agent('fa', { prompt: P250 })]); await b.run();
  const a = b.get('fa');
  assert.equal(a.prompt.length, 250, 'A1: stored whole');
  assert.equal('promptPartial' in a, false, 'A1: no promptPartial key on a whole prompt');
});

test('DDN-T41 b: an old reporter row (no prompt key, ask 100 chars) is partial', async () => {
  const b = board(); b.putPlain([agent('ob')]); await b.run();
  const a = b.get('ob');
  assert.equal(a.prompt.length, 100, 'A2: the ask line is stored');
  assert.equal(a.promptPartial, true, 'A2: an ask-only row says it is partial');
});

test('DDN-T41 c: full then ask-only, and ask-only then full, both end whole', async () => {
  const b = board(); b.putPlain([agent('c1', { prompt: P250 })]); await b.run();
  b.putPlain([agent('c1')]); await b.run();
  assert.equal(b.get('c1').prompt.length, 250, 'A3: ask-only never shrinks the prompt');
  assert.equal('promptPartial' in b.get('c1'), false, 'A3: still not partial');
  const r = board(); r.putPlain([agent('c2')]); await r.run();
  assert.equal(r.get('c2').promptPartial, true, 'A3: partial first');
  r.putPlain([agent('c2', { prompt: P250 })]); await r.run();
  assert.equal(r.get('c2').prompt.length, 250);
  assert.equal('promptPartial' in r.get('c2'), false, 'A3: a full send clears it');
});

test('DDN-T41 c2: a short whole prompt (80 chars) stays whole after an ask-only snapshot of the same text', async () => {
  const p80 = 'w'.repeat(80);
  const b = board(); b.putPlain([agent('c80', { prompt: p80, ask: p80 })]); await b.run();
  assert.equal('promptPartial' in b.get('c80'), false, 'A3: whole at 80 chars');
  b.putPlain([agent('c80', { ask: p80 })]); await b.run();
  assert.equal(b.get('c80').prompt, p80);
  assert.equal('promptPartial' in b.get('c80'), false, 'A3: once whole, stays whole');
});

test('DDN-T41 d: an old-shape table gets prompt_full; machine rows at or under 100 are partial, the rest are not; nothing is rewritten', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE flow_agent (id TEXT PRIMARY KEY, session TEXT, parent TEXT, kind TEXT, name TEXT, description TEXT,
      ticket TEXT, model TEXT, state TEXT, blocked TEXT, doing TEXT, prompt TEXT, result TEXT, cwd TEXT, branch TEXT,
      files TEXT, tokens TEXT, by_model TEXT, context INTEGER, mem_kb INTEGER, peak_mem_kb INTEGER, started INTEGER, last INTEGER, seen_at INTEGER, machine TEXT)`);
  const ins = db.prepare("INSERT INTO flow_agent (id, session, kind, name, state, prompt, files, tokens, by_model, machine) VALUES (?,?,'lead','n','ended',?,'[]','{}','{}',?)");
  ins.run('mac-a', 'mac-a', 'a'.repeat(100), 'mac'); ins.run('mac-b', 'mac-b', 'b'.repeat(300), 'mac'); ins.run('q-1', 'q-1', 'q'.repeat(100), null);
  let a, b, q;
  assert.doesNotThrow(() => { a = K.getAgent(db, 'mac-a'); b = K.getAgent(db, 'mac-b'); q = K.getAgent(db, 'q-1'); }, 'A4: reading an old table does not throw');
  assert.ok(db.prepare('PRAGMA table_info(flow_agent)').all().some((c) => c.name === 'prompt_full'), 'A4: the column was added');
  assert.equal(a.promptPartial, true, 'A4: machine row at 100 is partial');
  assert.equal('promptPartial' in b, false, 'A4: machine row at 300 is whole (sent before the column)');
  assert.equal('promptPartial' in q, false, 'A4: a QServer row (machine NULL) is never partial');
  assert.equal(a.prompt.length, 100); assert.equal(b.prompt.length, 300); assert.equal(q.prompt.length, 100);
  assert.equal(db.prepare('SELECT count(*) AS n FROM flow_agent').get().n, 3, 'A4: no row added or removed');
  assert.equal(db.prepare('SELECT count(*) AS n FROM flow_agent WHERE prompt_full IS NOT NULL').get().n, 0, 'A4: old rows keep NULL');
});

test('DDN-T41 e: an empty ask (no prompt) and a QServer transcript agent never carry the key', async () => {
  const b = board(); b.putPlain([agent('em', { ask: '' })]);
  const proj = join(b.projects, '-home-x-code-p'); mkdirSync(proj, { recursive: true });
  const SID = '99999999-aaaa-4bbb-8ccc-000000000009', cwd = '/home/x/code/p';
  const f = join(proj, `${SID}.jsonl`);
  writeFileSync(f, line({ type: 'user', cwd, timestamp: new Date(NOW - 600e3).toISOString(), message: { role: 'user', content: 'short qserver prompt' } })
    + line({ type: 'assistant', cwd, timestamp: new Date(NOW - 500e3).toISOString(), message: { id: 'm1', model: 'claude-opus-5-5', content: [{ type: 'text', text: 'ok' }], usage: { input_tokens: 1, output_tokens: 1 } } }));
  touchAt(f, NOW, 400);
  await b.run();
  assert.equal('promptPartial' in b.get('em'), false, 'no prompt, no key');
  const qs = K.listAgents(b.db, { config: PINS }).filter((x) => x.machine === 'qserver');
  assert.ok(qs.length >= 1, 'the transcript agent was collected');
  for (const x of qs) assert.equal('promptPartial' in x, false, `${x.id}: a QServer agent never carries the key`);
});

// ---------------- DDN-T42: backfill batch files in the inbox ----------------
const batchBody = (ids, over = {}) => ({ machine: 'mac', at: NOW, agents: ids.map((id) => agent(id, { prompt: `${id} whole prompt\n` + 'p'.repeat(280), ...over })) });

test('DDN-T42 a: two batch files, no mac.json: six ended rows with whole prompts; both files removed', async () => {
  const b = board();
  const f1 = b.putFile('mac.bf-1765700000000-1.json', batchBody(['x1', 'x2', 'x3']));
  const f2 = b.putFile('mac.bf-1765700000000-2.json', batchBody(['x4', 'x5', 'x6']));
  const res = await b.run();
  assert.equal(res.agents, 6, 'A5: six agents collected');
  for (const id of ['x1', 'x2', 'x3', 'x4', 'x5', 'x6']) {
    const a = b.get(id);
    assert.ok(a, `${id} stored with the mac- prefix`);
    assert.equal(a.machine, 'mac'); assert.equal(a.state, 'ended');
    assert.ok(a.prompt.length > 290, `${id} prompt whole (${a.prompt.length})`);
    assert.equal('promptPartial' in a, false, `${id} not partial`);
  }
  assert.equal(existsSync(f1), false, 'batch 1 removed after COMMIT'); assert.equal(existsSync(f2), false, 'batch 2 removed after COMMIT');
});

test('DDN-T42 b: an agent a batch file calls active is stored ended', async () => {
  const b = board(); b.putFile('mac.bf-1765700000000-1.json', batchBody(['y1'], { state: 'active' })); await b.run();
  assert.equal(b.get('y1').state, 'ended', 'A5: a backfill is history; always ended');
});

test('DDN-T42 c: the same id in a batch (ended, 300) and mac.json (active, ask-only) keeps active and the whole prompt; mac.json stays', async () => {
  const b = board();
  const bf = b.putFile('mac.bf-1765700000000-1.json', batchBody(['z1']));
  const plain = b.putPlain([agent('z1', { state: 'active' })]);
  await b.run();
  const a = b.get('z1');
  assert.equal(a.state, 'active', 'batch files are read first, so the live file has the last word');
  assert.ok(a.prompt.length > 290, 'the whole prompt from the batch is kept');
  assert.equal('promptPartial' in a, false);
  assert.equal(existsSync(plain), true, 'mac.json is never deleted'); assert.equal(existsSync(bf), false);
});

test('DDN-T42 d: a batch with a 1222-char prompt completes a partial row; later ask-only runs keep it', async () => {
  const b = board(); b.putPlain([agent('w1')]); await b.run();
  assert.equal(b.get('w1').promptPartial, true, 'partial before the batch');
  const long = 'L'.repeat(1221) + 'E';
  b.putFile('mac.bf-1765700000000-1.json', batchBody(['w1'], { prompt: long })); await b.run();
  assert.equal(b.get('w1').prompt.length, 1222);
  assert.equal('promptPartial' in b.get('w1'), false, 'A5: no longer partial');
  await b.run();
  assert.equal(b.get('w1').prompt.length, 1222, 'the next ask-only run keeps it');
  assert.equal('promptPartial' in b.get('w1'), false);
});

test('DDN-T42 e: bad batch names or bodies are skipped with a warning; their files stay; nothing throws', async () => {
  const b = board();
  const files = [
    b.putFile('mac.bf-1-1.json', 'not json'),
    b.putFile('qserver.bf-1-1.json', batchBody(['q1'])),
    b.putFile('mac.bf-x-1.json', batchBody(['q2'])),
    b.putFile('mac.extra.json', batchBody(['q3'])),
  ];
  const r = K.readInbox(b.inbox, NOW, { here: K.hereNames(PINS) }); // T-0425: the names of this machine come from the config
  assert.equal(r.agents.length, 0, 'no agents from any of the four');
  assert.ok(r.warnings.length >= 4, `a warning each (${r.warnings.length})`);
  assert.deepEqual(r.consumed ?? null, [], 'A5: readInbox reports consumed, and none of these count');
  let res; await assert.doesNotReject(async () => { res = await b.run(); });
  assert.equal(res.agents, 0);
  for (const f of files) assert.equal(existsSync(f), true, `${f} stays`);
});

test('DDN-T42 f: readInbox alone lists both batch files as consumed and deletes nothing', () => {
  const b = board();
  const f1 = b.putFile('mac.bf-1765700000000-1.json', batchBody(['r1', 'r2', 'r3']));
  const f2 = b.putFile('mac.bf-1765700000000-2.json', batchBody(['r4', 'r5', 'r6']));
  const r = K.readInbox(b.inbox, NOW);
  assert.equal(r.agents.length, 6);
  assert.deepEqual([...(r.consumed ?? [])].sort(), [f1, f2].sort(), 'consumed = the full paths of both files');
  assert.equal(existsSync(f1), true, 'readInbox deletes nothing'); assert.equal(existsSync(f2), true);
});

// ---------------- DDN-T43: the reporter's backfill ----------------
const LEAD = '22222222-aaaa-4bbb-8ccc-000000000002';
const HELP = 'a9000000000000009';
const uid = (i) => `77777777-aaaa-4bbb-8ccc-${String(i).padStart(12, '0')}`;
const CWD = '/Users/me/code/AC_ERP';
// leads: [id, ageS, promptText]; an active lead and a helper are added when withActive
function folder({ now = NOW, leads = [], withActive = true } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'desk-pp-mac-'));
  const projects = join(root, 'projects'), proj = join(projects, '-Users-me-code-AC-ERP');
  mkdirSync(join(proj, LEAD, 'subagents'), { recursive: true });
  const iso = (ageS) => new Date(now - ageS * 1000).toISOString();
  const asst = (ageS, id) => line({ type: 'assistant', cwd: CWD, timestamp: iso(ageS), message: { id, model: 'claude-sonnet-5-5', content: [{ type: 'text', text: 'ok' }], usage: { input_tokens: 1, output_tokens: 1 } } });
  if (withActive) {
    writeFileSync(join(proj, `${LEAD}.jsonl`), line({ type: 'user', cwd: CWD, timestamp: iso(600), message: { role: 'user', content: 'active lead prompt' } }) + asst(30, 'a1'));
    writeFileSync(join(proj, LEAD, 'subagents', `agent-${HELP}.jsonl`), line({ type: 'user', cwd: CWD, timestamp: iso(500), message: { role: 'user', content: 'Q'.repeat(3000) } }) + asst(10, 'h1'));
    writeFileSync(join(proj, LEAD, 'subagents', `agent-${HELP}.meta.json`), JSON.stringify({ description: 'a helper' }));
    touchAt(join(proj, `${LEAD}.jsonl`), now, 20); touchAt(join(proj, LEAD, 'subagents', `agent-${HELP}.jsonl`), now, 10);
  }
  for (const [id, ageS, text] of leads) {
    writeFileSync(join(proj, `${id}.jsonl`), line({ type: 'user', cwd: CWD, timestamp: iso(ageS + 60), message: { role: 'user', content: text } }) + asst(ageS, `x${id}`));
    touchAt(join(proj, `${id}.jsonl`), now, ageS);
  }
  return { root, projects };
}
const bytes = (o) => Buffer.byteLength(JSON.stringify(o));
const snapOf = (f, now = NOW) => R.snapshot(f.projects, { now, maxBytes: 0, sinceMs: 30 * 86400e3 });

test('DDN-T43 a: 40 ended prompts split into batches within maxBytes, newest first, none lost, no active agent', async () => {
  assert.equal(typeof R.backfillBatches, 'function', 'A5: backfillBatches is exported');
  const leads = Array.from({ length: 40 }, (_, i) => [uid(i), 3600 + i * 120, `ended ${i}\n` + 'e'.repeat(3000)]);
  const snap = await snapOf(folder({ leads }));
  const batches = R.backfillBatches(snap, 20000);
  assert.ok(batches.length > 1, `more than one batch (${batches.length})`);
  batches.forEach((b, k) => {
    assert.ok(bytes(b) <= 20000, `A5: batch ${k + 1} is ${bytes(b)} bytes`);
    assert.equal(b.backfill.n, k + 1, 'n counts from 1'); assert.equal(b.backfill.of, batches.length, 'of = number of batches');
    assert.equal(b.backfill.run, snap.at); assert.equal(b.machine, snap.machine); assert.equal(b.at, snap.at);
    assert.equal('chainFlow' in b, false, 'a backfill never carries the flow word');
    assert.ok(b.agents.length < 500);
  });
  const all = batches.flatMap((b) => b.agents);
  const want = leads.map((l) => l[0]).sort();
  assert.deepEqual(all.map((a) => a.id).sort(), want, 'A5: exactly the 40 ended leads, each once (no active lead, no helper)');
  for (const a of all) { assert.notEqual(a.state, 'active'); assert.ok(a.prompt.length > 3000, `${a.id}: whole prompt (${a.prompt.length})`); }
  const lasts = all.map((a) => a.last ?? 0);
  assert.deepEqual(lasts, [...lasts].sort((x, y) => y - x), 'newest last first across the batches');
});

test('DDN-T43 b: one agent bigger than maxBytes goes alone, whole', async () => {
  assert.equal(typeof R.backfillBatches, 'function', 'A5: backfillBatches is exported');
  const leads = [[uid(1), 3600, 'big one\n' + 'g'.repeat(19000)], [uid(2), 7200, 'small\nok'], [uid(3), 9000, 'small two\nok']];
  const batches = R.backfillBatches(await snapOf(folder({ leads })), 5000);
  const big = batches.find((b) => b.agents.some((a) => a.id === uid(1)));
  assert.ok(big, 'the big agent is in a batch');
  assert.equal(big.agents.length, 1, 'alone in its batch');
  assert.ok(big.agents[0].prompt.length > 19000, 'not cut');
  assert.equal(batches.flatMap((b) => b.agents).length, 3, 'nothing dropped');
});

test('DDN-T43 c: batches stay masked: title and ask at most 100, email, token and home folder gone', async () => {
  assert.equal(typeof R.backfillBatches, 'function', 'A6: backfillBatches is exported');
  const text = 'Fix for me@example.com token=sk-abcdefghijklmnop123 in /Users/me/code/AC_ERP/src/a.ts ' + 'x'.repeat(200) + '\nsecond line ' + 'y'.repeat(100);
  const batches = R.backfillBatches(await snapOf(folder({ leads: [[uid(1), 3600, text]] })), 20000);
  const body = JSON.stringify(batches);
  assert.ok(batches.flatMap((b) => b.agents).length >= 1);
  for (const a of batches.flatMap((b) => b.agents)) assert.ok(a.title.length <= 100 && a.ask.length <= 100, 'A6: title and ask at most 100');
  assert.doesNotMatch(body, /me@example\.com|sk-abcdefghijklmnop123|\/Users\/me/, 'A6: nothing raw');
  assert.match(body, /\[email\]/); assert.match(body, /\[secret\]/); assert.match(body, /~\/code\/AC_ERP/);
});

test('DDN-T43 d: no ended agent with a prompt gives no batch', async () => {
  assert.equal(typeof R.backfillBatches, 'function', 'A5: backfillBatches is exported');
  assert.deepEqual(R.backfillBatches(await snapOf(folder()), 20000), [], 'only active agents: nothing to backfill');
  assert.deepEqual(R.backfillBatches({ machine: 'mac', at: NOW, agents: [] }, 20000), []);
});

test('DDN-T43 e: --backfill defaults --days to 30 and prints an array; without it the output is an object', () => {
  const real = Date.now(); const OLD = '66666666-aaaa-4bbb-8ccc-000000000001'; const text = 'ten day old\n' + 'z'.repeat(3000);
  const f = folder({ now: real, leads: [[OLD, 10 * 86400, text]] });
  const run = (...args) => {
    const r = spawnSync(process.execPath, ['--no-warnings', join(ROOT, 'src', 'mac-reporter.mjs'), '--print', '--projects', f.projects, '--tasks', join(f.root, 'none'), ...args], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout);
  };
  const out = run('--backfill', '--max-bytes', '20000');
  assert.ok(Array.isArray(out), 'A5: --backfill --print prints a JSON array of batches');
  const got = out.flatMap((b) => b.agents).find((a) => a.id === OLD);
  assert.ok(got, '--days defaults to 30 under --backfill: the 10-day-old agent is in');
  assert.equal(got.prompt, text.trim(), 'whole prompt');
  const plain = run();
  assert.equal(Array.isArray(plain), false, 'without --backfill the output is a snapshot object');
});

test('DDN-T43 f: batches written as mac.bf-<run>-<n>.json round trip into the board: 40 whole rows, no files left', async () => {
  assert.equal(typeof R.backfillBatches, 'function', 'A5: backfillBatches is exported');
  const leads = Array.from({ length: 40 }, (_, i) => [uid(i), 3600 + i * 120, `ended ${i}\n` + 'e'.repeat(3000)]);
  const snap = await snapOf(folder({ leads }));
  const batches = R.backfillBatches(snap, 20000);
  assert.ok(batches.length > 1);
  const b = board();
  const paths = batches.map((x) => b.putFile(`mac.bf-${x.backfill.run}-${x.backfill.n}.json`, x));
  await b.run();
  for (const [id] of leads) {
    const a = b.get(id);
    assert.ok(a, `${id} stored`); assert.ok(a.prompt.length > 3000, `${id} whole (${a.prompt.length})`);
    assert.equal('promptPartial' in a, false);
  }
  assert.equal(b.db.prepare("SELECT count(*) AS n FROM flow_agent WHERE machine = 'mac'").get().n, 40, 'A5: 40 mac rows');
  for (const p of paths) assert.equal(existsSync(p), false, 'batch file consumed');
});

test('DDN-T43 g: no batch holds 500 agents or more', () => {
  assert.equal(typeof R.backfillBatches, 'function', 'A5: backfillBatches is exported');
  const agents = Array.from({ length: 1200 }, (_, i) => ({ id: `t${i}`, session: `t${i}`, kind: 'lead', state: 'ended', prompt: 'p', title: 't', ask: 'p', last: i }));
  const batches = R.backfillBatches({ machine: 'mac', at: NOW, agents }, 50_000_000);
  assert.equal(batches.flatMap((b) => b.agents).length, 1200, 'nothing lost');
  for (const b of batches) assert.ok(b.agents.length < 500, `batch of ${b.agents.length}`);
});

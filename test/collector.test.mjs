// Seams: parse(projectsDir, now, opts) reads Claude transcripts into agents; collect({db, ...}) stores them in the
// board SQLite; listAgents / listTasks / getAgent / buildFlow / modelColour answer the Flow page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, mkdirSync, symlinkSync, utimesSync, readdirSync, statSync, writeFileSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { parse, collect, listAgents, listTasks, getAgent, modelColour, buildFlow } from '../src/collector.mjs';

const FIX = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'collector');
const S = '11111111-aaaa-4bbb-8ccc-000000000001';
const NOW = Date.parse('2026-11-21T10:10:00Z');

// A fresh copy of the fixture with every transcript last written `ageS` seconds before NOW (per file overrides).
function copy(ages = {}, ageS = 600) {
  const dir = mkdtempSync(join(tmpdir(), 'desk-flow-'));
  cpSync(FIX, dir, { recursive: true, verbatimSymlinks: true });
  const walk = (d) => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else if (n.endsWith('.jsonl')) {
    const age = ages[n] ?? ageS; const t = new Date(NOW - age * 1000); utimesSync(p, t, t); } } };
  walk(join(dir, 'projects'));
  return { dir, projects: join(dir, 'projects'), proc: join(dir, 'proc') };
}
const byId = (r, id) => r.agents.find((a) => a.id === id);

test('parser reads the lead and its helpers: prompt, model, usage once per reply, files, parent and child', async () => {
  const { projects } = copy();
  const r = await parse(projects, NOW);
  assert.deepEqual(r.agents.map((a) => a.id).sort(), [S, 'a1000000000000001', 'a2000000000000002', 'a3000000000000003']);
  const lead = byId(r, S);
  assert.equal(lead.parent, null);
  assert.equal(lead.name, 'Desk manager');
  assert.equal(lead.prompt, 'Plan the flow collector for T-0042 and start a builder.');
  assert.deepEqual(lead.tokens, { input: 16, output: 29, cacheRead: 600, cacheWrite: 50 });
  assert.deepEqual(lead.files, ['/home/user/code/desk/src/store.mjs']);
  const b = byId(r, 'a1000000000000001');
  assert.equal(b.parent, S);
  assert.equal(b.name, 't-0042-builder');
  assert.equal(b.prompt, 'You are t-0042-builder. Write src/collector.mjs on branch feature/t-0042-flow.'); // the meta reminder is not the prompt
  assert.equal(b.model, 'claude-opus-5-5');
  assert.deepEqual(b.tokens, { input: 123, output: 121, cacheRead: 9100, cacheWrite: 210 });
  assert.deepEqual(b.files, ['/home/user/code/desk/src/collector.mjs', '/home/user/code/desk/test/collector.test.mjs']);
  assert.equal(b.result, 'Done: collector built, 12 tests pass.');
  assert.equal(b.context, 2 + 3100 + 10);
  assert.equal(b.started, Date.parse('2026-11-21T10:01:00Z'));
  assert.equal(b.last, Date.parse('2026-11-21T10:08:00Z'));
  const t = byId(r, 'a2000000000000002');
  assert.equal(t.parent, 'a1000000000000001');            // a helper's helper hangs under the helper
  assert.equal(t.name, 'Run the tests');
  assert.equal(t.doing, 'Bash npm test');                 // last tool call, first line only
  assert.equal(byId(r, 'a3000000000000003').prompt, 'Review the diff of T-0042 for bugs.'); // array-of-text prompt
});

test('an agent is active while its file changed within the threshold, else ended; the threshold is a parameter', async () => {
  const { projects } = copy({ 'agent-a2000000000000002.jsonl': 30 }, 600);
  const states = (r) => Object.fromEntries(r.agents.map((a) => [a.id, a.state]));
  assert.deepEqual(states(await parse(projects, NOW)), { [S]: 'ended', a1000000000000001: 'ended', a2000000000000002: 'active', a3000000000000003: 'ended' });
  assert.equal(states(await parse(projects, NOW, { activeMs: 20_000 })).a2000000000000002, 'ended');
  assert.equal(states(await parse(projects, NOW, { activeMs: 3_600_000 }))[S], 'active');
});

test('blocked only when the transcript ends on an error; a pending tool call is not guessed as blocked', async () => {
  const { projects } = copy();
  const r = await parse(projects, NOW);
  assert.equal(byId(r, 'a3000000000000003').blocked, 'Unable to connect to API (ECONNRESET)');
  assert.equal(byId(r, 'a2000000000000002').blocked, null); // last record is a tool call with no result yet
  assert.equal(byId(r, S).blocked, null);
  const f = join(projects, '-home-user-code-desk', S, 'subagents', 'agent-a3000000000000003.jsonl');
  appendFileSync(f, JSON.stringify({ type: 'user', timestamp: '2026-11-21T10:06:00Z', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'x', content: 'ok' }] } }) + '\n');
  assert.equal(byId(await parse(projects, NOW), 'a3000000000000003').blocked, null); // it moved on after the error
});

test('a garbage line is skipped and an oversized file is read at its head and tail only, with a warning', async () => {
  const { projects } = copy();
  const f = join(projects, '-home-user-code-desk', S, 'subagents', 'agent-a1000000000000001.jsonl');
  const r = await parse(projects, NOW, { maxFileBytes: statSync(f).size - 1, edgeBytes: Math.floor(statSync(f).size / 3) });
  assert.ok(byId(r, 'a1000000000000001'), 'a long session is still listed (owner 12-04: the manager and Mac leads were missing)');
  assert.equal(r.warnings.length, 1);
  assert.match(r.warnings[0], /agent-a1000000000000001\.jsonl.*over.*head and tail/);
  assert.ok(byId(r, S), 'the lead with a garbage line is still read');
  const whole = await parse(projects, NOW, { maxFileBytes: statSync(f).size - 1 }); // head and tail of 8 MB would overlap: read whole, no warning
  assert.ok(byId(whole, 'a1000000000000001')); assert.equal(whole.warnings.length, 0);
});

test('an oversized transcript: the prompt comes from its head, the model and last record from its tail, the middle is never read', async () => {
  const { projects } = copy();
  const big = join(projects, '-home-user-code-desk', 'bbbbbbbb-aaaa-4bbb-8ccc-000000000009.jsonl');
  const L = (o) => JSON.stringify(o) + '\n';
  let body = L({ type: 'user', cwd: '/home/user/code/desk', timestamp: '2026-11-21T08:00:00Z', message: { role: 'user', content: 'Run the manager loop' } });
  body += L({ type: 'assistant', timestamp: '2026-11-21T08:01:00Z', message: { id: 'early', model: 'claude-sonnet-5-5', content: [{ type: 'text', text: 'starting' }], usage: { input_tokens: 1, output_tokens: 1 } } });
  for (let i = 0; i < 400; i++) body += L({ type: 'assistant', timestamp: '2026-11-21T09:00:00Z', message: { id: `mid${i}`, model: 'claude-haiku-4-5', content: [{ type: 'text', text: 'middle '.repeat(20) }], usage: { input_tokens: 1, output_tokens: 1 } } });
  body += L({ type: 'assistant', timestamp: '2026-11-21T10:05:00Z', message: { id: 'late', model: 'claude-opus-5-5', content: [{ type: 'text', text: 'still going' }], usage: { input_tokens: 1, output_tokens: 1 } } });
  writeFileSync(big, body); utimesSync(big, new Date(NOW - 10_000), new Date(NOW - 10_000));
  const r = await parse(projects, NOW, { maxFileBytes: 20_000, edgeBytes: 4_000 });
  const a = byId(r, 'bbbbbbbb-aaaa-4bbb-8ccc-000000000009');
  assert.ok(a, 'listed');
  assert.equal(a.prompt, 'Run the manager loop');
  assert.equal(a.model, 'claude-opus-5-5');
  assert.equal(a.last, Date.parse('2026-11-21T10:05:00Z'));
  assert.equal(a.state, 'active');
  assert.ok(a.tokens.output < 100, 'the middle (400 replies) was not read');
});

test('secrets and emails in prompts and results are masked before they are kept', async () => {
  const { projects } = copy();
  const sub = join(projects, '-home-user-code-desk', S, 'subagents');
  const fake = ['sk', 'ant', 'api03', 'Zz9Zz9Zz9Zz9Zz9Zz9'].join('-');
  writeFileSync(join(sub, 'agent-a4000000000000004.jsonl'), [
    JSON.stringify({ type: 'user', timestamp: '2026-11-21T10:00:00Z', message: { role: 'user', content: `use key ${fake} and password: hunter22, mail ops@example.org` } }),
    JSON.stringify({ type: 'assistant', timestamp: '2026-11-21T10:01:00Z', message: { id: 'm', model: 'claude-haiku-5-5', content: [{ type: 'text', text: `token=${fake}` }], usage: { input_tokens: 1, output_tokens: 1 } } }),
  ].join('\n') + '\n');
  const a = byId(await parse(projects, NOW), 'a4000000000000004');
  assert.equal(a.prompt, 'use key [secret] and password: [secret] mail [email]');
  assert.equal(a.result, 'token=[secret]');
  assert.equal(a.name, 'a4000000000000004'); // no meta file: the id is the name
});

const TICKETS = [{ key: 'T-0042', agent: 't-0042-builder', branch: 'feature/t-0042-flow', name: 'Flow collector' }, { key: 'T-0099', agent: 'x', branch: 'feature/t-0099-x', name: 'Other' }];
const fakeGit = (calls = []) => async (cwd) => { calls.push(cwd); return cwd === '/home/user/code/desk' ? 'feature/t-0042-flow' : null; };
const run = (f, db, extra = {}) => collect({ db, claudeProjectsDir: f.projects, procRoot: f.proc, now: NOW, config: {}, runGit: fakeGit(), boardTickets: TICKETS, ...extra });

test('collect saves each finished helper once as a done task, even when run twice and after a fresh DB open', async () => {
  const f = copy({ 'agent-a2000000000000002.jsonl': 10 });
  const file = join(f.dir, 'board.sqlite');
  let db = new DatabaseSync(file);
  await run(f, db); await run(f, db);
  const tasks = listTasks(db);
  assert.deepEqual(tasks.map((t) => t.id), ['a1000000000000001']); // meta says finished; a2 runs, a3 is only quiet, the lead is not a task
  const b = tasks[0];
  assert.deepEqual([b.ticket, b.title, b.agent, b.model, b.result], ['T-0042', 'T-0042 builder: flow collector', 't-0042-builder', 'claude-opus-5-5', 'Done: collector built, 12 tests pass.']);
  assert.equal(b.took_ms, 7 * 60_000);
  assert.deepEqual(b.tokens, { input: 123, output: 121, cacheRead: 9100, cacheWrite: 210 });
  db.close();
  // the agent writes again after its task was saved: the saved task is never overwritten or doubled
  const g = join(f.projects, '-home-user-code-desk', S, 'subagents', 'agent-a1000000000000001.jsonl');
  appendFileSync(g, JSON.stringify({ type: 'assistant', timestamp: '2026-11-21T10:09:00Z', message: { id: 'late', model: 'claude-opus-5-5', content: [{ type: 'text', text: 'late words' }], usage: { input_tokens: 9, output_tokens: 9 } } }) + '\n');
  const t = new Date(NOW - 600_000); utimesSync(g, t, t);
  db = new DatabaseSync(file);
  await run(f, db);
  const again = listTasks(db);
  assert.equal(again.length, 1);
  assert.equal(again[0].result, 'Done: collector built, 12 tests pass.');
});

test('a helper with no finished mark is saved only after 30 quiet minutes; a lead session is never a done task', async () => {
  const f = copy({}, 600);
  const db = new DatabaseSync(':memory:');
  await run(f, db);
  assert.deepEqual(listTasks(db).map((t) => t.id), ['a1000000000000001']); // a2 waits on a tool, a3 on a retry: both may go on
  await run(f, db, { now: NOW + 31 * 60_000 });
  assert.deepEqual(listTasks(db).map((t) => t.id).sort(), ['a1000000000000001', 'a2000000000000002', 'a3000000000000003']);
});

test('memory is the RSS of the whole Claude process tree of the session, and the peak is kept across collections', async () => {
  const f = copy({ [`${S}.jsonl`]: 5, 'agent-a2000000000000002.jsonl': 5 });
  const db = new DatabaseSync(':memory:');
  await run(f, db);
  let lead = getAgent(db, S);
  assert.equal(lead.memKb, 500000 + 20000 + 1000); // claude + node + rg, not the unrelated bash
  assert.equal(lead.peakMemKb, 521000);
  const h = getAgent(db, 'a2000000000000002');
  assert.deepEqual([h.memKb, h.memScope], [521000, 'session']); // a helper runs inside its session's process: shown, marked shared
  assert.equal(lead.memScope, 'process');
  writeFileSync(join(f.proc, '100', 'status'), 'Name:\tclaude\nPPid:\t1\nVmRSS:\t  100000 kB\n');
  await run(f, db);
  lead = getAgent(db, S);
  assert.equal(lead.memKb, 121000);
  assert.equal(lead.peakMemKb, 521000);
});

test('a Claude process with no session id on its command line is matched by its folder', async () => {
  const f = copy({ [`${S}.jsonl`]: 5 });
  writeFileSync(join(f.proc, '100', 'cmdline'), ['/usr/bin/node', '/home/user/.nvm/bin/claude', ''].join('\0'));
  const db = new DatabaseSync(':memory:');
  await run(f, db);
  assert.equal(getAgent(db, S).memKb, 521000);
});

test('two Claude processes in one folder: each live session gets one process tree, an ended session gets none', async () => {
  const f = copy({ [`${S}.jsonl`]: 5 });
  const S2 = '22222222-aaaa-4bbb-8ccc-000000000002', S3 = '33333333-aaaa-4bbb-8ccc-000000000003';
  const pdir = join(f.projects, '-home-user-code-desk');
  const line = (min) => JSON.stringify({ type: 'user', timestamp: `2026-11-21T10:0${min}:00Z`, cwd: '/home/user/code/desk', message: { role: 'user', content: 'hello' } }) + '\n';
  writeFileSync(join(pdir, `${S2}.jsonl`), line(9)); writeFileSync(join(pdir, `${S3}.jsonl`), line(9));
  const old = new Date(NOW - 3_600_000); utimesSync(join(pdir, `${S3}.jsonl`), old, old); // ended, but newest by name order
  const t = new Date(NOW - 2000); utimesSync(join(pdir, `${S2}.jsonl`), t, t);
  writeFileSync(join(f.proc, '100', 'cmdline'), ['/home/user/.nvm/bin/claude', ''].join('\0'));
  mkdirSync(join(f.proc, '300'));
  writeFileSync(join(f.proc, '300', 'comm'), 'claude\n'); writeFileSync(join(f.proc, '300', 'cmdline'), 'claude\0--continue\0');
  writeFileSync(join(f.proc, '300', 'status'), 'Name:\tclaude\nPPid:\t1\nVmRSS:\t  400000 kB\n');
  symlinkSync('/home/user/code/desk', join(f.proc, '300', 'cwd'));
  const db = new DatabaseSync(':memory:');
  await run(f, db);
  const mems = [getAgent(db, S).memKb, getAgent(db, S2).memKb].sort((a, b) => a - b);
  assert.deepEqual(mems, [400000, 521000]); // never both trees summed onto one session
  assert.equal(getAgent(db, S3).memKb, null);
});

test('the ticket comes from the agent name or branch before a ticket its prompt merely mentions; a detached HEAD is no branch', async () => {
  const f = copy({ [`${S}.jsonl`]: 5, 'agent-a2000000000000002.jsonl': 5 });
  const g = join(f.projects, '-home-user-code-desk', S, 'subagents', 'agent-a2000000000000002.jsonl');
  writeFileSync(g, JSON.stringify({ type: 'user', timestamp: '2026-11-21T10:06:00Z', cwd: '/home/user/code/desk', message: { role: 'user', content: 'Queue behind T-0099, then run the tests.' } }) + '\n');
  const t = new Date(NOW - 5000); utimesSync(g, t, t);
  const db = new DatabaseSync(':memory:');
  await run(f, db);
  assert.equal(getAgent(db, 'a2000000000000002').ticket, 'T-0042'); // branch feature/t-0042-flow from git wins over the prompt
  const db2 = new DatabaseSync(':memory:');
  await run(f, db2, { runGit: async () => 'HEAD' });
  assert.equal(getAgent(db2, S).branch, 'main'); // git said detached: keep the branch the transcript recorded
});

test('session titles and error text are masked like prompts; one unreadable file is a warning, not a failed collection', async () => {
  const f = copy();
  const pdir = join(f.projects, '-home-user-code-desk');
  const fake = ['sk', 'ant', 'api03', 'Qq8Qq8Qq8Qq8Qq8Qq8'].join('-');
  appendFileSync(join(pdir, `${S}.jsonl`), JSON.stringify({ type: 'custom-title', customTitle: `deploy with token=${fake}` }) + '\n');
  appendFileSync(join(pdir, S, 'subagents', 'agent-a3000000000000003.jsonl'),
    JSON.stringify({ type: 'system', subtype: 'api_error', level: 'error', timestamp: '2026-11-21T10:05:30Z', error: { formatted: `Invalid API key ${fake}` } }) + '\n');
  symlinkSync(join(pdir, 'loop-b.jsonl'), join(pdir, 'loop-a.jsonl')); symlinkSync(join(pdir, 'loop-a.jsonl'), join(pdir, 'loop-b.jsonl'));
  const r = await parse(f.projects, NOW);
  assert.equal(byId(r, S).name, 'deploy with token=[secret]');
  assert.equal(byId(r, 'a3000000000000003').blocked, 'Invalid API key [secret]');
  assert.equal(r.agents.length, 4);
  assert.ok(r.warnings.some((w) => /loop-a\.jsonl/.test(w)));
});

test('branch comes from git in the agent folder and the ticket from the key in its name, prompt or branch', async () => {
  const f = copy({ [`${S}.jsonl`]: 5, 'agent-a2000000000000002.jsonl': 5 });
  const db = new DatabaseSync(':memory:'); const calls = [];
  await run(f, db, { runGit: fakeGit(calls) });
  assert.deepEqual(calls, ['/home/user/code/desk']); // once per folder, only for live agents
  const a = getAgent(db, 'a2000000000000002');
  assert.equal(a.branch, 'feature/t-0042-flow');
  assert.equal(a.ticket, 'T-0042');                   // from the branch: its own prompt names no ticket
  assert.equal(getAgent(db, 'a1000000000000001').ticket, 'T-0042');
  assert.equal(getAgent(db, S).ticket, 'T-0042');     // the lead's prompt names it
  assert.equal(getAgent(db, 'a1000000000000001').branch, 'main'); // ended: the branch its transcript recorded
});

test('getAgent answers the side panel: doing now, prompt, memory, context share, tokens, model, branch, files', async () => {
  const f = copy({ [`${S}.jsonl`]: 5 });
  const db = new DatabaseSync(':memory:');
  await run(f, db);
  const a = getAgent(db, 'a1000000000000001', { config: { flow: { contextWindow: 1000 } } });
  assert.equal(a.doing, 'Done: collector built, 12 tests pass.');
  assert.equal(a.prompt, 'You are t-0042-builder. Write src/collector.mjs on branch feature/t-0042-flow.');
  assert.deepEqual(a.context, { tokens: 3112, window: 1000 });
  assert.equal(a.model, 'claude-opus-5-5');
  assert.deepEqual(a.files, ['/home/user/code/desk/src/collector.mjs', '/home/user/code/desk/test/collector.test.mjs']);
  assert.equal(a.tokens.cacheRead, 9100);
  assert.equal(getAgent(db, 'nope'), null);
});

test('agents list chips (active, ended, all) and done task filters (ticket, model) pick the right rows', async () => {
  const f = copy({ 'agent-a2000000000000002.jsonl': 10 });
  const db = new DatabaseSync(':memory:');
  await run(f, db);
  const ids = (rows) => rows.map((r) => r.id).sort();
  assert.deepEqual(ids(listAgents(db, { state: 'active' })), ['a2000000000000002']);
  assert.deepEqual(ids(listAgents(db, { state: 'ended' })), [S, 'a1000000000000001', 'a3000000000000003']);
  assert.equal(listAgents(db).length, 4);
  await run(f, db, { now: NOW + 31 * 60_000 });
  assert.deepEqual(ids(listTasks(db, { model: 'opus' })), ['a1000000000000001']);
  assert.deepEqual(ids(listTasks(db, { model: 'fable' })), ['a3000000000000003']);
  assert.deepEqual(ids(listTasks(db, { ticket: 'T-0042', model: 'sonnet' })), ['a2000000000000002']);
  assert.deepEqual(listTasks(db, { ticket: 'T-0099' }), []);
});

test('model colours come from the config: Fable orange, Opus green, others blue by default; a config change changes them', () => {
  assert.equal(modelColour('claude-fable-5', {}), 'orange');
  assert.equal(modelColour('claude-opus-5-5', {}), 'green');
  assert.equal(modelColour('claude-sonnet-5-5', {}), 'blue');
  assert.equal(modelColour(null, {}), 'blue');
  const config = { flow: { colours: { orange: ['sonnet'], green: ['haiku'] } } };
  assert.equal(modelColour('claude-sonnet-5-5', config), 'orange');
  assert.equal(modelColour('claude-haiku-5-5', config), 'green');
  assert.equal(modelColour('claude-opus-5-5', config), 'blue');
});

test('flow graph: owner ask, ticket, lead, helpers under their parent, next; each agent box has its model colour and blocked flag', async () => {
  const f = copy({ [`${S}.jsonl`]: 5, 'agent-a2000000000000002.jsonl': 5 });
  const db = new DatabaseSync(':memory:');
  await run(f, db);
  const g = buildFlow(db, { now: NOW, tickets: [{ key: 'T-0042', name: 'Flow collector', ownerWords: 'show me the flow' }] });
  const node = (id) => g.nodes.find((n) => n.id === id);
  assert.deepEqual(g.nodes.map((n) => [n.id, n.kind]), [['ask:T-0042', 'ask'], ['ticket:T-0042', 'ticket'], [S, 'lead'],
    ['a1000000000000001', 'helper'], ['a2000000000000002', 'helper'], ['a3000000000000003', 'helper'], ['next:T-0042', 'next']]);
  assert.equal(node('ask:T-0042').label, 'show me the flow');
  assert.equal(node('ticket:T-0042').label, 'T-0042 Flow collector');
  assert.deepEqual(g.edges.map((e) => `${e.from}>${e.to}`).sort(), [
    `${S}>a1000000000000001`, `${S}>a3000000000000003`, 'a1000000000000001>a2000000000000002', 'a2000000000000002>next:T-0042',
    'a3000000000000003>next:T-0042', `ask:T-0042>ticket:T-0042`, `ticket:T-0042>${S}`].sort());
  assert.deepEqual([node('a1000000000000001').colour, node('a2000000000000002').colour, node('a3000000000000003').colour], ['green', 'blue', 'orange']);
  assert.deepEqual([node('a3000000000000003').blocked, node('a1000000000000001').blocked], [true, false]);
  assert.equal(buildFlow(db, { now: NOW, config: { flow: { colours: { orange: ['sonnet'] } } } }).nodes.find((n) => n.id === 'a2000000000000002').colour, 'orange');
  assert.equal(buildFlow(db, { now: NOW + 3 * 3_600_000 }).nodes.length, 0); // long-ended agents drop off the live graph
});

test('snapshots are kept per collection for live agents and bounded to the last 200 per agent', async () => {
  const f = copy({ 'agent-a2000000000000002.jsonl': 5 });
  const db = new DatabaseSync(':memory:');
  for (let i = 0; i < 205; i++) await run(f, db, { now: NOW + i });
  const count = (id) => db.prepare('SELECT count(*) AS n FROM flow_snapshot WHERE agent_id = ?').get(id).n;
  assert.equal(count('a2000000000000002'), 200);
  assert.equal(count('a1000000000000001'), 1); // an ended agent is written once, when its state is first seen
});

test('workflow helpers one folder deeper (subagents/workflows/<run>/agent-*.jsonl) are read too; other jsonl files are not agents', async () => {
  const { projects } = copy();
  const wf = join(projects, '-home-user-code-desk', S, 'subagents', 'workflows', 'wf_0001');
  mkdirSync(wf, { recursive: true });
  writeFileSync(join(wf, 'agent-a5000000000000005.jsonl'), JSON.stringify({ type: 'user', timestamp: '2026-11-21T10:00:00Z', message: { role: 'user', content: 'map the reference tools' } }) + '\n');
  writeFileSync(join(wf, 'agent-a5000000000000005.meta.json'), JSON.stringify({ agentType: 'workflow-subagent', description: 'research:reference-tools', workflowPhase: 'Map' }));
  writeFileSync(join(wf, 'journal.jsonl'), '{"type":"user","message":{"content":"not an agent"}}\n');
  const r = await parse(projects, NOW);
  const a = byId(r, 'a5000000000000005');
  assert.deepEqual([a.parent, a.name, a.prompt], [S, 'research:reference-tools', 'map the reference tools']);
  assert.equal(r.agents.length, 5);
});

test('a ticket found while an agent was live stays after it ends; a helper with no key of its own takes its parent ticket', async () => {
  const f = copy({ 'agent-a2000000000000002.jsonl': 5, [`${S}.jsonl`]: 5 });
  const db = new DatabaseSync(':memory:');
  await run(f, db, { boardTickets: [] , runGit: async () => 'feature/t-0077-x' });
  assert.equal(getAgent(db, 'a2000000000000002').ticket, 'T-0077');
  await run(f, db, { now: NOW + 3_600_000, boardTickets: [], runGit: async () => null });
  assert.equal(getAgent(db, 'a2000000000000002').ticket, 'T-0077');
  const g = new DatabaseSync(':memory:');
  await run(f, g, { runGit: async () => null });
  assert.equal(getAgent(g, 'a2000000000000002').ticket, 'T-0042'); // from its parent, the T-0042 builder
});

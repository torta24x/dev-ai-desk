// Seams: src/mac-reporter.mjs snapshot(projectsDir, {now, tasksDir}) turns the Mac's Claude transcripts into a short,
// secret-free list; collect({db, inboxDir, ...}) merges each machine's snapshot file from the inbox into the agents
// list with its machine; a snapshot older than 3 min (by when it arrived) shows its agents as ended.
// Owner 2026-12-03: "also even show the agents running on mac on the dev desk".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PINNED_SITE, PINS } from './fixtures/pins.mjs'; // T-0425: this test holds what OUR desk shows
import { cpSync, readdirSync, mkdtempSync, mkdirSync, writeFileSync, utimesSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { snapshot } from '../src/mac-reporter.mjs';
import { collect, listAgents, getAgent } from '../src/collector.mjs';
import { flowRoute } from '../src/flowapi.mjs';
import * as F from '../public/flow.js';
globalThis.DeskSite = PINNED_SITE; // as index.html does with the board answer of our desk

const NOW = Date.parse('2026-12-03T10:00:00Z');
const LEAD = '22222222-aaaa-4bbb-8ccc-000000000002';
const OLD = '33333333-aaaa-4bbb-8ccc-000000000003';
const line = (o) => JSON.stringify(o) + '\n';
const touch = (p, ageS) => { const t = new Date(NOW - ageS * 1000); utimesSync(p, t, t); };

// A Mac-shaped Claude folder: one live lead with a helper, one lead quiet for an hour.
function macFolder() {
  const root = mkdtempSync(join(tmpdir(), 'desk-mac-'));
  const projects = join(root, 'projects'), proj = join(projects, '-Users-me-code-AC-ERP');
  mkdirSync(join(proj, LEAD, 'subagents'), { recursive: true });
  const cwd = '/Users/me/code/AC_ERP';
  const long = 'Fix the login page for me@example.com with token=sk-abcdefghijklmnop123 ' + 'x'.repeat(200) + '\nsecond line never sent';
  writeFileSync(join(proj, `${LEAD}.jsonl`),
    line({ type: 'user', cwd, timestamp: '2026-12-03T09:50:00Z', message: { role: 'user', content: long } })
    + line({ type: 'assistant', cwd, timestamp: '2026-12-03T09:59:30Z', message: { id: 'm1', model: 'claude-opus-5-5', content: [{ type: 'tool_use', name: 'Read', input: { file_path: '/Users/me/secret.env' } }], usage: { input_tokens: 5, output_tokens: 5 } } })
    + line({ type: 'ai-title', aiTitle: 'Login page fix' }));
  writeFileSync(join(proj, LEAD, 'subagents', 'agent-a9000000000000009.jsonl'),
    line({ type: 'user', cwd, timestamp: '2026-12-03T09:55:00Z', message: { role: 'user', content: 'Review the diff' } })
    + line({ type: 'assistant', cwd, timestamp: '2026-12-03T09:59:50Z', message: { id: 'h1', model: 'claude-fable-1', content: [{ type: 'text', text: 'Looking' }], usage: { input_tokens: 1, output_tokens: 1 } } }));
  writeFileSync(join(proj, LEAD, 'subagents', 'agent-a9000000000000009.meta.json'), JSON.stringify({ description: 'diff reviewer' }));
  writeFileSync(join(proj, `${OLD}.jsonl`),
    line({ type: 'user', cwd, timestamp: '2026-12-03T08:00:00Z', message: { role: 'user', content: 'Old work' } })
    + line({ type: 'assistant', cwd, timestamp: '2026-12-03T09:00:00Z', message: { id: 'o1', model: 'claude-sonnet-5-5', content: [{ type: 'text', text: 'Done' }], usage: { input_tokens: 1, output_tokens: 1 } } }));
  touch(join(proj, `${LEAD}.jsonl`), 20); touch(join(proj, LEAD, 'subagents', 'agent-a9000000000000009.jsonl'), 10); touch(join(proj, `${OLD}.jsonl`), 3600);
  return { root, projects, proj };
}

// Δ 2026-12-06 (T-0105): the snapshot now carries the whole prompt, masked (owner: "prompts in dev desk nodes are not visibale ,
// if they are ther but not visible then make them suraface to UI else identify the gap and fix this"); the 12-03 "never sent: prompts" rule is reversed.
test('the Mac snapshot keeps ids, project, model, a 100-char title and ask line, the whole prompt masked, state and times: no paths or secrets', async () => {
  const f = macFolder();
  const s = await snapshot(f.projects, { machine: 'mac', now: NOW });
  assert.equal(s.machine, 'mac'); assert.equal(s.at, NOW);
  const lead = s.agents.find((a) => a.id === LEAD);
  assert.deepEqual(Object.keys(lead).sort(), ['ask', 'id', 'kind', 'last', 'machine', 'model', 'parent', 'project', 'prompt', 'session', 'started', 'state', 'title']); // Δ 2026-12-06 (T-0105): + prompt
  assert.deepEqual([lead.kind, lead.project, lead.model, lead.title, lead.state, lead.machine], ['lead', 'AC_ERP', 'claude-opus-5-5', 'Login page fix', 'active', 'mac']);
  assert.ok(lead.ask.length <= 100, 'ask cut to 100');
  assert.doesNotMatch(lead.ask, /example\.com|sk-abc|second line/);
  assert.equal(lead.started, Date.parse('2026-12-03T09:50:00Z'));
  const body = JSON.stringify(s);
  assert.doesNotMatch(body, /secret\.env|\/Users\/me|sk-abcdefghijklmnop123|me@example\.com/);
  const h = s.agents.find((a) => a.id === 'a9000000000000009');
  assert.deepEqual([h.kind, h.parent, h.session, h.title, h.model, h.state], ['helper', LEAD, LEAD, 'diff reviewer', 'claude-fable-1', 'active']);
  assert.equal(s.agents.find((a) => a.id === OLD).state, 'ended');
});

test('a Mac session whose background task output changed in the last 90 s is active though its transcript is quiet', async () => {
  const f = macFolder(); touch(join(f.proj, `${LEAD}.jsonl`), 600);
  const tasks = join(f.root, 'tmp'); const td = join(tasks, '-Users-me-code-AC-ERP', LEAD, 'tasks'); mkdirSync(td, { recursive: true });
  writeFileSync(join(td, 'b1.output'), 'running'); touch(join(td, 'b1.output'), 30);
  symlinkSync(join(f.proj, `${OLD}.jsonl`), join(td, 'a1.output')); // a helper's transcript link is not a running task of its own
  assert.equal((await snapshot(f.projects, { machine: 'mac', now: NOW })).agents.find((a) => a.id === LEAD).state, 'ended');
  assert.equal((await snapshot(f.projects, { machine: 'mac', now: NOW, tasksDir: tasks })).agents.find((a) => a.id === LEAD).state, 'active');
  touch(join(td, 'b1.output'), 300);
  assert.equal((await snapshot(f.projects, { machine: 'mac', now: NOW, tasksDir: tasks })).agents.find((a) => a.id === LEAD).state, 'ended');
});

// The board side: the collector fixture as QServer's own folder (4 ended agents) plus an inbox holding mac.json.
function board(snap, arrivedAgoS = 20) {
  const root = mkdtempSync(join(tmpdir(), 'desk-inbox-'));
  const projects = join(root, 'projects'); cpSync(join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'collector', 'projects'), projects, { recursive: true });
  for (const f of readdirSync(projects, { recursive: true })) if (String(f).endsWith('.jsonl')) touch(join(projects, String(f)), 600);
  const inbox = join(root, 'inbox'); mkdirSync(inbox);
  writeFileSync(join(inbox, 'mac.json'), JSON.stringify(snap)); touch(join(inbox, 'mac.json'), arrivedAgoS);
  const db = new DatabaseSync(':memory:');
  const run = (extra = {}) => collect({ db, claudeProjectsDir: projects, procRoot: join(root, 'proc'), now: NOW, config: PINS, runGit: async () => null, inboxDir: inbox, ...extra });
  return { db, inbox, run };
}

test('collect merges the Mac snapshot into the agents list as machine mac, ids prefixed, QServer rows untouched', async () => {
  const s = await snapshot(macFolder().projects, { machine: 'mac', now: NOW });
  const b = board(s);
  await b.run();
  const all = listAgents(b.db, { config: PINS });
  const lead = all.find((a) => a.id === `mac-${LEAD}`);
  assert.ok(lead, 'Mac lead listed');
  assert.deepEqual([lead.machine, lead.session, lead.kind, lead.name, lead.model, lead.colour, lead.state], ['mac', `mac-${LEAD}`, 'lead', 'Login page fix', 'claude-opus-5-5', 'green', 'active']);
  const h = all.find((a) => a.id === 'mac-a9000000000000009');
  assert.deepEqual([h.parent, h.colour, h.state], [`mac-${LEAD}`, 'orange', 'active']);
  // Δ 2026-12-06 (T-0105, owner: "prompts in dev desk nodes are not visibale"): the board stores the whole Mac prompt, masked, not the 100-char line
  const mp = getAgent(b.db, `mac-${LEAD}`).prompt;
  assert.ok(mp.length > 100 && /second line never sent/.test(mp), 'the whole prompt, every line');
  assert.doesNotMatch(mp, /me@example\.com|sk-abcdefghijklmnop123/);
  assert.deepEqual(listAgents(b.db, { config: PINS, machine: 'mac' }).length, 3);
  assert.deepEqual(listAgents(b.db, { config: PINS, machine: 'qserver' }).map((a) => a.machine), ['qserver', 'qserver', 'qserver', 'qserver']);
  const api = flowRoute({ db: b.db, config: {} }, '/api/flow/agents', new URLSearchParams('state=active&machine=mac'));
  assert.deepEqual(api.map((a) => a.id).sort(), [`mac-${LEAD}`, 'mac-a9000000000000009']);
  // a second run with the same snapshot does not double rows
  await b.run(); assert.equal(listAgents(b.db, { config: PINS }).length, 7);
});

test('stale rule: a Mac snapshot that arrived over 3 min ago shows every Mac agent as ended; a fresh one brings them back', async () => {
  const s = await snapshot(macFolder().projects, { machine: 'mac', now: NOW });
  const b = board(s, 181);
  await b.run();
  assert.deepEqual(listAgents(b.db, { config: PINS, state: 'active' }).map((a) => a.id), []);
  assert.equal(listAgents(b.db, { config: PINS, machine: 'mac' }).length, 3, 'ended rows stay listed');
  touch(join(b.inbox, 'mac.json'), 179);
  await b.run();
  assert.equal(listAgents(b.db, { config: PINS, state: 'active' }).length, 2);
});

test('Mac rows survive the config.repos filter; a bad or foreign inbox file is skipped, never thrown', async () => {
  const s = await snapshot(macFolder().projects, { machine: 'mac', now: NOW });
  const b = board(s);
  writeFileSync(join(b.inbox, 'junk.json'), '{not json'); writeFileSync(join(b.inbox, 'bad name!.json'), JSON.stringify(s));
  const r = await b.run({ repos: ['/somewhere/else'] });
  assert.equal(listAgents(b.db, { config: PINS, machine: 'mac' }).length, 3);
  assert.equal(listAgents(b.db, { config: PINS }).length, 3, 'QServer rows outside repos go, Mac rows stay');
  assert.ok(r.warnings.some((w) => /junk\.json/.test(w)));
});

test('page helpers: machine labels, a machine filter and chips with counts', () => {
  const A = [{ id: 'q', state: 'active', machine: 'qserver' }, { id: 'm1', state: 'active', machine: 'mac' }, { id: 'm2', state: 'ended', machine: 'mac' }, { id: 'old', state: 'ended' }];
  assert.equal(F.machineLabel('mac'), 'Mac'); assert.equal(F.machineLabel('qserver'), 'QServer'); assert.equal(F.machineLabel(undefined), 'QServer');
  assert.deepEqual(F.filterAgents(A, 'all', 'mac').map((a) => a.id), ['m1', 'm2']);
  assert.deepEqual(F.filterAgents(A, 'active', 'qserver').map((a) => a.id), ['q']);
  assert.deepEqual(F.filterAgents(A, 'all', null).length, 4);
  assert.deepEqual(F.machineChips(A).map((c) => [c.value, c.label, c.count]), [[null, 'All', 4], ['qserver', 'QServer', 2], ['mac', 'Mac', 2]]);
});

test('the ask line skips IDE and command wrapper blocks and never carries a home folder path', async () => {
  const f = macFolder(); const id = '44444444-aaaa-4bbb-8ccc-000000000004';
  writeFileSync(join(f.proj, `${id}.jsonl`), line({ type: 'user', cwd: '/Users/me/code/AC_ERP', timestamp: '2026-12-03T09:59:00Z',
    message: { role: 'user', content: '<ide_selection>The user selected lines 1 to 8 from /Users/me/.ssh/config:\nHost x</ide_selection>\nCheck /Users/me/code/AC_ERP/src/a.ts and /home/bob/x please' } }));
  writeFileSync(join(f.proj, `${OLD}.jsonl`), line({ type: 'user', cwd: '/Users/me/code/AC_ERP', timestamp: '2026-12-03T09:59:00Z', message: { role: 'user', content: '<command-name>/clear</command-name>\n<command-message>clear</command-message>' } }));
  const s = await snapshot(f.projects, { machine: 'mac', now: NOW });
  assert.equal(s.agents.find((a) => a.id === id).ask, 'Check ~/code/AC_ERP/src/a.ts and ~/x please');
  assert.equal(s.agents.find((a) => a.id === OLD).ask, '/clear');
});

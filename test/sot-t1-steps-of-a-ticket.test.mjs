// SOT-T1 [sev:medium] Dev Desk T-0007: the steps of each ticket under its chain on the Activity page, and a doing-now line without a code fence.
// Owner words (2026-11-21, verbatim): "on the activity board, I need a slightly more clearer indicator a live indicator that shows what stage is the current task is in"; (2027-01-01, waiting page) "Agent pushes and merges it, then I close".
// Built in November, never merged; brought onto the graph of today on 1 January 2027 with its tests. First the rules of a strip, then what a transcript tells, the drawing, the board's fields and last moves, and the answers:
// a ticket has a strip, a session without one has none, a guest gets none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readdirSync, readFileSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { buildFlow, chainStage, collect, evidenceBy, parse } from '../src/collector.mjs';
import { DEFAULT_STEPS, stageFor, stepList, stepWords } from '../src/stage.mjs';
import { flowRoute } from '../src/flowapi.mjs';
import { guestFlow } from '../src/guest-flow.mjs';
import { openStore } from '../src/store.mjs';
import { makeDocument } from './fake-dom.mjs';
import * as F from '../public/flow.js';

const HERE = dirname(fileURLToPath(import.meta.url)), FIX = join(HERE, 'fixtures', 'collector'), PUBLIC = join(HERE, '..', 'public');
const S = '11111111-aaaa-4bbb-8ccc-000000000001', NOW = Date.parse('2026-11-21T10:10:00Z');
const CONFIG = { users: ['ann', 'manager'], owners: ['ann'], agents: ['manager'], maxBuilding: 8, similarAt: 1, models: {} }, TICKET = (over = {}) => ({ version: 'V', category: 'C', feature: 'F', name: 'A lamp', ownerWords: 'a lamp', ...over }), code = (c) => (e) => e.code === c;
function copy(ages = {}, ageS = 600) {
  const dir = mkdtempSync(join(tmpdir(), 'desk-flow-'));
  cpSync(FIX, dir, { recursive: true, verbatimSymlinks: true });
  const walk = (d) => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else if (n.endsWith('.jsonl')) {
    const age = ages[n] ?? ageS; const t = new Date(NOW - age * 1000); utimesSync(p, t, t); } } };
  walk(join(dir, 'projects'));
  return { dir, projects: join(dir, 'projects'), proc: join(dir, 'proc') };
}
const byId = (r, id) => r.agents.find((a) => a.id === id);

const NOW1 = Date.parse('2026-11-21T12:00:00Z');
const ago = (min) => new Date(NOW1 - min * 60_000).toISOString();
const states = (s) => s.steps.map((x) => x.state).join(' ');

test('SOT-T1 s1 the current step comes from the board status: building is Build, steps before it done, after it next', () => {
  const s = stageFor({ ticket: { status: 'building', movedAt: ago(12), fields: {} }, now: NOW1 });
  assert.deepEqual(s.steps.map((x) => x.name), ['Brief', 'Plan', 'Build', 'Test', 'Review', 'Push', 'PR', 'CI', 'Merge', 'Deploy']);
  assert.equal(s.current, 'Build');
  assert.equal(states(s), 'done done current next next next next next next next');
  assert.equal(s.sinceMs, 12 * 60_000);
  assert.equal(s.reason, null);
  for (const [status, step] of [['inbox', 'Brief'], ['ready', 'Plan'], ['review', 'Review'], ['waiting_owner', 'Merge']])
    assert.equal(stageFor({ ticket: { status, fields: {} }, now: NOW1 }).current, step, status);
});

test('SOT-T1 s2 transcript evidence refines Build, but never moves the step back and an unknown signal keeps the status step', () => {
  const b = { status: 'building', movedAt: ago(30), fields: {} };
  assert.equal(stageFor({ ticket: b, evidence: { step: 'test', at: NOW1 - 120_000 }, now: NOW1 }).current, 'Test');
  assert.equal(stageFor({ ticket: b, evidence: { step: 'test', at: NOW1 - 120_000 }, now: NOW1 }).sinceMs, 120_000);
  assert.equal(stageFor({ ticket: b, evidence: { step: 'push', at: NOW1 }, now: NOW1 }).current, 'Push');
  assert.equal(stageFor({ ticket: b, evidence: { step: 'pr', at: NOW1 }, now: NOW1 }).current, 'PR');
  assert.equal(stageFor({ ticket: b, evidence: { step: 'ci', at: NOW1 }, now: NOW1 }).current, 'CI');
  assert.equal(stageFor({ ticket: b, evidence: { step: 'bogus', at: NOW1 }, now: NOW1 }).current, 'Build');
  const r = { status: 'review', movedAt: ago(5), fields: {} };
  assert.equal(stageFor({ ticket: r, evidence: { step: 'test', at: NOW1 }, now: NOW1 }).current, 'Review', 'a test run in review stays Review');
  assert.equal(stageFor({ ticket: { status: 'waiting_owner', fields: {} }, evidence: { step: 'push', at: NOW1 }, now: NOW1 }).current, 'Merge', 'owner steps take no evidence');
});

test('SOT-T1 s3 fields.step names the step outright, and fields.stepAt says since when', () => {
  const s = stageFor({ ticket: { status: 'building', movedAt: ago(60), fields: { step: 'review', stepAt: ago(3) } }, evidence: { step: 'test', at: NOW1 }, now: NOW1 });
  assert.equal(s.current, 'Review'); assert.equal(s.sinceMs, 3 * 60_000);
  assert.equal(stageFor({ ticket: { status: 'building', fields: { step: 'Nope' } }, now: NOW1 }).current, 'Build', 'a step not in the list is ignored');
});

test('SOT-T1 s4 a ticket list of steps replaces the default; a bad list falls back to config, then the default', () => {
  const own = stageFor({ ticket: { status: 'review', fields: { steps: ['Brief', 'Build', 'Ship'] } }, now: NOW1 });
  assert.deepEqual(own.steps.map((x) => x.name), ['Brief', 'Build', 'Ship']);
  assert.equal(own.current, 'Build', 'review has no step of its own here: the last known step before it');
  assert.deepEqual(stepList({ steps: ['A', 'B'] }, ['X', 'Y']), ['A', 'B']);
  assert.deepEqual(stepList({ steps: Array(15).fill('x') }, ['X', 'Y']), ['X', 'Y'], 'over 14 steps');
  assert.deepEqual(stepList({ steps: ['ok', 'x'.repeat(25)] }, null), DEFAULT_STEPS, 'a name over 24 characters');
  assert.deepEqual(stepList({ steps: ['ok', 7] }, null), DEFAULT_STEPS);
  assert.deepEqual(stepList({ steps: 'Brief' }, null), DEFAULT_STEPS);
  assert.deepEqual(stepList({ steps: [] }, null), DEFAULT_STEPS);
  assert.deepEqual(stepList({ steps: ['a\nb'] }, null), DEFAULT_STEPS, 'one plain line each');
});

test('SOT-T1 s5 blocked: the ticket blocker or a blocked agent turns the current step red with the reason', () => {
  const s = stageFor({ ticket: { status: 'building', fields: { blocker: { what: 'needs the usage word', word: 'usage' } } }, now: NOW1 });
  assert.equal(states(s), 'done done blocked next next next next next next next');
  assert.equal(s.reason, 'needs the usage word');
  assert.equal(stageFor({ ticket: { status: 'building', fields: {} }, agentBlocked: 'API Error: 529 overloaded', now: NOW1 }).reason, 'API Error: 529 overloaded');
  assert.equal(stageFor({ ticket: { status: 'building', fields: { blocker: true } }, now: NOW1 }).reason, 'blocked');
  assert.equal(stageFor({ ticket: { status: 'building', fields: { blocker: { what: 'x'.repeat(5000) } } }, now: NOW1 }).reason.length, 160, 'bounded');
});

test('SOT-T1 s6 a done ticket has every step done and nothing current; a duplicate has no strip; no ticket is Build from the transcript', () => {
  const d = stageFor({ ticket: { status: 'done', fields: {} }, now: NOW1 });
  assert.ok(d.steps.every((x) => x.state === 'done')); assert.equal(d.current, null);
  assert.equal(stageFor({ ticket: { status: 'duplicate', fields: {} }, now: NOW1 }), null);
  const solo = stageFor({ ticket: null, evidence: { step: 'test', at: NOW1 - 60_000 }, startedAt: NOW1 - 600_000, now: NOW1 });
  assert.equal(solo.current, 'Test');
  assert.equal(stageFor({ ticket: null, startedAt: NOW1 - 600_000, now: NOW1 }).sinceMs, 600_000);
});

test('SOT-T1 s7 time in step reads as plain words', () => {
  assert.equal(stepWords(20_000), 'under 1 min');
  assert.equal(stepWords(12 * 60_000), '12 min');
  assert.equal(stepWords((2 * 60 + 5) * 60_000), '2 h 5 min');
  assert.equal(stepWords(3 * 3600_000), '3 h');
  assert.equal(stepWords((26 * 60) * 60_000), '1 d 2 h');
  assert.equal(stepWords(null), '');
});

test('SOT-T1 s8 review: a list that shares no names with the default list places the step by status order, not always first', () => {
  const steps = ['Design', 'Code', 'Ship'];
  const cur = (status) => stageFor({ ticket: { status, fields: { steps } }, now: NOW1 }).current;
  assert.deepEqual(['inbox', 'building', 'waiting_owner'].map(cur), ['Design', 'Code', 'Ship']);
});

// T-0007 stage strip: the last tool calls say which step the agent is on; a doing-now line never shows a code fence.
const bash = (t, command, description) => JSON.stringify({ type: 'assistant', timestamp: t, message: { id: `m-${t}`, model: 'claude-opus-5-5',
  content: [{ type: 'tool_use', id: `u-${t}`, name: 'Bash', input: { command, description } }], usage: { input_tokens: 1, output_tokens: 1 } } });
const edit = (t) => JSON.stringify({ type: 'assistant', timestamp: t, message: { id: `e-${t}`, model: 'claude-opus-5-5',
  content: [{ type: 'tool_use', id: `v-${t}`, name: 'Edit', input: { file_path: '/home/user/made-up/src/x.mjs' } }], usage: { input_tokens: 1, output_tokens: 1 } } });
function helper(projects, id, lines) {
  writeFileSync(join(projects, '-home-user-code-desk', S, 'subagents', `agent-${id}.jsonl`),
    [JSON.stringify({ type: 'user', timestamp: '2026-11-21T10:00:00Z', message: { role: 'user', content: 'work' } }), ...lines].join('\n') + '\n');
}
test('SOT-T1 s9 evidence: a test run, git push, gh pr or CI check in the last tool calls names the step and since when; old evidence fades', async () => {
  const { projects } = copy();
  helper(projects, 'a5000000000000005', [edit('2026-11-21T10:01:00Z'), bash('2026-11-21T10:02:00Z', 'cd x && nice -n 10 npm test'), bash('2026-11-21T10:03:00Z', 'node --test test/a.test.mjs')]);
  helper(projects, 'a6000000000000006', [bash('2026-11-21T10:01:00Z', 'npm test'), bash('2026-11-21T10:02:00Z', 'git push -u origin feature/x')]);
  helper(projects, 'a7000000000000007', [bash('2026-11-21T10:01:00Z', 'gh pr create --title x')]);
  helper(projects, 'a8000000000000008', [bash('2026-11-21T10:01:00Z', 'gh pr checks 12 --watch', 'Wait for CI')]);
  helper(projects, 'aa00000000000000a', [bash('2026-11-21T10:01:00Z', "node -e \"save(['Push','PR','CI'])\"", 'Restrict the CI word')]);
  helper(projects, 'a9000000000000009', [bash('2026-11-21T10:01:00Z', 'npm test'), ...Array.from({ length: 8 }, (_, i) => edit(`2026-11-21T10:0${2 + (i % 7)}:${10 + i}Z`))]);
  const r = await parse(projects, NOW);
  assert.deepEqual(evidenceBy(byId(r, 'a5000000000000005')), { step: 'test', at: Date.parse('2026-11-21T10:02:00Z') });
  assert.equal(evidenceBy(byId(r, 'a6000000000000006')).step, 'push');
  assert.equal(evidenceBy(byId(r, 'a7000000000000007')).step, 'pr');
  assert.equal(evidenceBy(byId(r, 'a8000000000000008')).step, 'ci');
  assert.equal(evidenceBy(byId(r, 'aa00000000000000a')), null, 'CI inside a command text is not a CI check');
  assert.equal(evidenceBy(byId(r, 'a9000000000000009')), null, 'a test run eight tool calls ago is no longer evidence');
  const db = new DatabaseSync(':memory:');
  await collect({ db, claudeProjectsDir: projects, procRoot: join(projects, '..', 'proc'), now: NOW, config: {}, runGit: async () => null });
  const lead = { id: 'a6000000000000006', state: 'active', started: 0 }; assert.equal(chainStage([lead], { status: 'building', stage: {} }, { now: NOW, db }).current, 'Push', 'the last round is known'); assert.equal(db.prepare('PRAGMA table_info(flow_agent)').all().some((c) => c.name === 'evidence'), false, 'nothing new is stored');
});

test('SOT-T1 s10 a doing-now line from a reply that opens with a code fence shows the text, not the fence', async () => {
  const { projects } = copy();
  const reply = (id, text) => helper(projects, id, [JSON.stringify({ type: 'assistant', timestamp: '2026-11-21T10:01:00Z',
    message: { id: 'r', model: 'claude-sonnet-5-5', content: [{ type: 'text', text }], usage: { input_tokens: 1, output_tokens: 1 } } })]);
  reply('b1000000000000001', '```json\n{"verdict": "clear"}\n```');
  reply('b2000000000000002', '```\n\n```');
  reply('b3000000000000003', 'Done: ```inline``` text');
  const r = await parse(projects, NOW);
  assert.equal(byId(r, 'b1000000000000001').doing, '{"verdict": "clear"}');
  assert.equal(byId(r, 'b2000000000000002').doing, null);
  assert.equal(byId(r, 'b3000000000000003').doing, 'Done: ```inline``` text');
});

test('SOT-T1 s11 review: read-only gh pr and a grep for jest are no evidence; a push stays reached after later calls; the chain takes the furthest step', async () => {
  const { projects } = copy();
  helper(projects, 'c1000000000000001', [bash('2026-11-21T10:01:00Z', 'gh pr list --state open'), bash('2026-11-21T10:02:00Z', 'gh pr view 12'), bash('2026-11-21T10:03:00Z', 'grep -rn jest package.json')]);
  helper(projects, 'c2000000000000002', [bash('2026-11-21T10:01:00Z', 'git push origin x'), ...Array.from({ length: 9 }, (_, i) => edit(`2026-11-21T10:0${2 + (i % 7)}:${10 + i}Z`))]);
  helper(projects, 'c4000000000000004', [bash('2026-11-21T10:01:00Z', "cat >> test/a.mjs <<'EOF'\nbash('gh pr checks 12 --watch'); git push\nEOF\nnode -e 1")]);
  helper(projects, 'c5000000000000005', [bash('2026-11-21T10:01:00Z', 'git commit -q -m "steps from git push, gh pr create and npm test" && git log -1')]);
  helper(projects, 'c3000000000000003', [bash('2026-11-21T10:01:00Z', 'cd x && timeout 300 nice -n 10 npm test')]);
  const r = await parse(projects, NOW);
  assert.equal(evidenceBy(byId(r, 'c1000000000000001')), null);
  assert.deepEqual(evidenceBy(byId(r, 'c2000000000000002')), { step: null, at: null, reached: { step: 'push', at: Date.parse('2026-11-21T10:01:00Z') } });
  assert.equal(evidenceBy(byId(r, 'c3000000000000003')).step, 'test');
  assert.equal(evidenceBy(byId(r, 'c4000000000000004')), null, 'text inside a heredoc is data, not a command');
  assert.equal(evidenceBy(byId(r, 'c5000000000000005')), null, 'text inside quotes is data, not a command');
  const t = { status: 'building', movedAt: '2026-11-21T09:00:00Z', fields: {} };
  const a = (state, evidence) => ({ state, evidence, started: Date.parse('2026-11-21T09:30:00Z') });
  const at = (s) => Date.parse(`2026-11-21T${s}Z`);
  // a lead pushed (and has since ended); a live helper runs tests later: the strip stays at Push
  assert.equal(chainStage([a('ended', { step: null, at: null, reached: { step: 'push', at: at('10:00:00') } }), a('active', { step: 'test', at: at('10:01:00') })], t, { now: NOW }).current, 'Push');
  // a push made before the ticket's last move does not count
  assert.equal(chainStage([a('active', { step: null, at: null, reached: { step: 'push', at: at('08:00:00') } })], t, { now: NOW }).current, 'Build');
  // the windowed test step counts only while that agent runs
  assert.equal(chainStage([a('ended', { step: 'test', at: at('10:01:00') })], t, { now: NOW }).current, 'Build');
});

const CHAIN = {
  nodes: [
    { id: 'ask:T-0042', kind: 'ask', label: 'show me the flow' }, { id: 'ticket:T-0042', kind: 'ticket', label: 'T-0042 Flow' },
    { id: 'L', kind: 'lead', label: 'manager', colour: 'green', model: 'claude-opus-5-5', state: 'active' },
    { id: 'H1', kind: 'helper', label: 'builder', colour: 'orange', model: 'claude-fable-1', state: 'active', blocked: true },
    { id: 'H2', kind: 'helper', label: 'checker', colour: 'blue', model: 'claude-sonnet-5-5', state: 'ended' },
    { id: 'H3', kind: 'helper', label: 'reviewer', colour: 'blue', model: 'claude-haiku-4-5', state: 'ended' },
    { id: 'next:T-0042', kind: 'next', label: 'running' },
    { id: 'ask:session:s1', kind: 'ask', label: 'tidy up' }, { id: 'S', kind: 'lead', label: 'solo', colour: 'green', state: 'ended' }, { id: 'next:session:s1', kind: 'next', label: 'ended' },
  ],
  edges: [['ask:T-0042', 'ticket:T-0042'], ['ticket:T-0042', 'L'], ['L', 'H1'], ['L', 'H2'], ['H2', 'H3'], ['H1', 'next:T-0042'], ['H3', 'next:T-0042'],
    ['ask:session:s1', 'S'], ['S', 'next:session:s1']].map(([from, to]) => ({ from, to })),
};
// ---- T-0007: the live stage strip, one per task, inside its chain band on the overview ----
const STAGE = { steps: ['Brief', 'Plan', 'Build', 'Test', 'Review'].map((name, i) => ({ name, state: i < 2 ? 'done' : i === 2 ? 'current' : 'next' })),
  current: 'Build', sinceMs: 12 * 60_000, sinceWords: '12 min', reason: null };
const BLOCKED = { ...STAGE, steps: STAGE.steps.map((s) => (s.state === 'current' ? { ...s, state: 'blocked' } : s)), reason: 'needs the usage word' };
const staged = (stage) => ({ ...CHAIN, nodes: CHAIN.nodes.map((n) => (n.id === 'ask:T-0042' ? { ...n, strip: stage } : n)) });

test('SOT-T1 s12 layout: a chain with a stage gets a strip row at the foot of its band, below every box, and the band grows to hold it', () => {
  const plain = F.layoutFlow(CHAIN), L = F.layoutFlow(staged(STAGE));
  const band = L.bands.find((b) => b.id === 'ask:T-0042');
  assert.deepEqual(band.steps, STAGE);
  assert.ok(band.h > plain.bands.find((b) => b.id === 'ask:T-0042').h);
  const s = band.strip;
  assert.ok(s.y >= Math.max(...L.nodes.filter((n) => n.y >= band.y && n.y < band.y + band.h).map((n) => n.y + n.h)), 'below the boxes');
  assert.ok(s.y + 22 <= band.y + band.h, 'inside the band');
  assert.equal(L.bands.find((b) => b.id === 'ask:session:s1').strip, undefined, 'no stage, no strip');
});

test('SOT-T1 s13 the strip draws done, current, blocked and next steps with their own classes, names in words and the current step with its time', () => {
  const doc = makeDocument(); const svg = doc.createElementNS(F.SVG, 'svg');
  F.drawFlow(svg, F.layoutFlow(staged(STAGE)), { document: doc });
  const strip = svg.querySelectorAll('[data-steps]')[0];
  assert.equal(strip.dataset.steps, 'ask:T-0042');
  const steps = strip.querySelectorAll('.fstep');
  assert.deepEqual(steps.map((g) => g.getAttribute('class')), ['fstep s-done', 'fstep s-done', 'fstep s-current', 'fstep s-next', 'fstep s-next']);
  assert.deepEqual(steps.map((g) => g.querySelectorAll('text')[0].textContent), ['Brief', 'Plan', 'Build', 'Test', 'Review']);
  assert.equal(strip.querySelectorAll('.fsnow')[0].textContent, 'Now: Build, 12 min');
  assert.match(strip.getAttribute('aria-label'), /Build, 12 min/);
  F.drawFlow(svg, F.layoutFlow(staged(BLOCKED)), { document: doc });
  const b = svg.querySelectorAll('[data-steps]')[0];
  assert.equal(b.querySelectorAll('.fstep')[2].getAttribute('class'), 'fstep s-blocked');
  assert.ok(b.querySelectorAll('.fstep')[2].querySelectorAll('path').some((p) => /fswarn/.test(p.getAttribute('class'))), 'a drawn warning sign, not colour alone');
  assert.equal(b.querySelectorAll('.fsnow')[0].textContent, 'Blocked at Build, 12 min');
  assert.equal(b.querySelectorAll('.fsreason')[0].textContent, 'needs the usage word', 'the reason on its own line');
});

test('SOT-T1 s14 a hostile or huge step list stays text and stays inside the band: 14 long names fit, script text is never markup', () => {
  const names = Array.from({ length: 14 }, (_, i) => (i === 3 ? '<script>alert(1)</script>' : `Step number ${i} long`).slice(0, 24));
  const stage = { steps: names.map((name, i) => ({ name, state: i < 3 ? 'done' : i === 3 ? 'current' : 'next' })), current: names[3], sinceWords: '2 h 5 min', reason: null };
  const L = F.layoutFlow(staged(stage)); const doc = makeDocument(); const svg = doc.createElementNS(F.SVG, 'svg');
  F.drawFlow(svg, L, { document: doc });
  const strip = svg.querySelectorAll('[data-steps]')[0]; const band = L.bands.find((b) => b.id === 'ask:T-0042');
  const rects = strip.querySelectorAll('rect').filter((r) => /fspill/.test(r.getAttribute('class')));
  assert.equal(rects.length, 14);
  const right = Math.max(...rects.map((r) => Number(r.getAttribute('x')) + Number(r.getAttribute('width'))));
  assert.ok(right <= band.strip.x + band.strip.w, 'pills stay in the strip');
  assert.ok(strip.querySelectorAll('text').every((t) => t.kids.every((k) => k.tagName === '#TEXT') && !t.querySelectorAll('script').length));
  const label = strip.querySelectorAll('.fstep')[3].querySelectorAll('text')[0].textContent;
  assert.ok(label.length <= 24, 'names abbreviate to fit');
  assert.match(strip.querySelectorAll('.fsnow')[0].textContent, /<script>alert\(1\)<\/script, 2 h 5 min/, 'the current name in full, as text');
});

test('SOT-T1 s15 the HTML strip for the side panel and the phone list: one item per step with its state class and a drawn blocked icon', () => {
  const doc = makeDocument();
  const el = F.stripHtml(doc, BLOCKED);
  assert.equal(el.getAttribute('class'), 'hstrip');
  const items = el.querySelectorAll('li');
  assert.deepEqual(items.map((li) => li.getAttribute('class')), ['s-done', 's-done', 's-blocked', 's-next', 's-next']);
  assert.ok(items[2].querySelectorAll('.swarn').length === 1, 'the blocked step has a CSS-drawn sign');
  assert.equal(el.querySelectorAll('.hsnow')[0].textContent, 'Blocked at Build, 12 min: needs the usage word');
  assert.equal(F.stripHtml(doc, null), null);
});

test('SOT-T1 s16 strip css: done filled, next hollow, current pulses, and under reduced motion the current step has a heavier outline instead', () => {
  const css = readFileSync(join(PUBLIC, 'flow.css'), 'utf8'); assert.match(css, /\.s-current \.fspill\{[^}]*animation:fsteppulse/); assert.match(css, /@media \(prefers-reduced-motion:reduce\)\{\.s-current \.fspill\{animation:none;stroke-width:3/); assert.match(css, /\.s-next \.fspill\{[^}]*fill:none/); assert.match(css, /\.s-done \.fspill\{[^}]*fill:var\(--qs\)/);
});
test('SOT-T1 s17 a poll that says the same keeps the element, so the pulse goes on; a new time draws it anew; a blocked strip has a second line', () => {
  const doc = makeDocument(), svg = doc.createElementNS(F.SVG, 'svg'), one = () => svg.querySelectorAll('[data-steps]')[0]; F.drawFlow(svg, F.layoutFlow(staged(STAGE)), { document: doc }); const was = one(); F.drawFlow(svg, F.layoutFlow(staged({ ...STAGE })), { document: doc }); assert.equal(one(), was); F.drawFlow(svg, F.layoutFlow(staged({ ...STAGE, sinceWords: '13 min' })), { document: doc }); assert.notEqual(one(), was); assert.equal(one().querySelectorAll('.fsnow')[0].textContent, 'Now: Build, 13 min');
  const h = (s) => F.layoutFlow(staged(s)).bands.find((b) => b.id === 'ask:T-0042').h; assert.ok(h(BLOCKED) > h(STAGE));
});

test('SOT-T1 s18 stage fields: a ticket step list is 1 to 14 plain names up to 24 characters; step and stepAt are short text; others are refused', () => {
  const s = openStore(':memory:', CONFIG); const t = s.createTicket(TICKET(), 'manager');
  s.update(t.key, { fields: { steps: ['Brief', 'Build', 'Ship'], step: 'Build', stepAt: '2026-11-21T10:00:00Z' } }, 'manager');
  assert.deepEqual(s.get(t.key).fields.steps, ['Brief', 'Build', 'Ship']);
  s.update(t.key, { fields: { steps: null, step: null, stepAt: null } }, 'manager'); // clearing is fine
  for (const fields of [{ steps: [] }, { steps: Array(15).fill('x') }, { steps: ['x'.repeat(25)] }, { steps: ['<script>alert(1)</script>', 7] },
    { steps: 'Brief' }, { steps: ['a\nb'] }, { steps: ['ab\u202ecd'] }, { steps: [' '] }, { step: 'x'.repeat(25) }, { step: 3 }, { stepAt: 'yesterday' }])
    assert.throws(() => s.update(t.key, { fields }, 'manager'), code('bad_value'), JSON.stringify(fields));
  assert.throws(() => s.createTicket(TICKET({ fields: { steps: Array(99).fill('y') } }), 'manager'), code('bad_value'));
});

test('SOT-T1 s19 movedAt gives each ticket the time of its last status move', () => {
  const s = openStore(':memory:', CONFIG); const r = s.createTicket(TICKET(), 'manager'); s.update(r.key, { prompt: 'p', fields: { repeatCheck: 'clear' } }, 'manager'); s.move(r.key, 'ready', 'manager'); const plain = s.createTicket(TICKET({ name: 'Never moved' }), 'manager');
  const m = s.movedAt();
  assert.equal(m[r.key], s.get(r.key).history.filter((h) => h.action === 'moved').at(-1).at);
  assert.equal(m[plain.key], undefined); assert.equal(s.movedAt(), m, 'kept'); s.move(r.key, 'inbox', 'manager'); assert.notEqual(s.movedAt(), m, 'a new move is seen');
});

test('SOT-T1 s20 the answers: a ticket has its strip, a session without a ticket has none, the panel of an agent has it, a guest gets none', async () => {
  const { projects } = copy(), db = new DatabaseSync(':memory:'), ticket = { key: 'T-0042', name: 'A lamp', ownerWords: 'a lamp', repo: 'open1', status: 'building', movedAt: '2026-11-21T09:00:00Z', stage: { blocker: { what: 'waits for the key' } } };
  await collect({ db, claudeProjectsDir: projects, procRoot: join(projects, '..', 'proc'), now: NOW, config: {}, boardTickets: [ticket], runGit: async () => null }); const all = db.prepare('SELECT id, ticket FROM flow_agent').all(), one = all[0]; db.prepare('UPDATE flow_agent SET ticket = ? WHERE id = ?').run('T-0042', one.id);
  const g = buildFlow(db, { now: NOW, tickets: [ticket] }), asks = g.nodes.filter((x) => x.kind === 'ask'); const mine = asks.find((x) => x.ticket === 'T-0042'); assert.equal(mine.strip.current, 'Build'); assert.equal(mine.strip.reason, 'waits for the key'); for (const a of asks) if (!a.ticket) assert.equal(a.strip, undefined);
  const later = buildFlow(db, { now: NOW + 20_000, tickets: [ticket] }).nodes.find((x) => x.ticket === 'T-0042'); assert.deepEqual(later.strip, mine.strip, 'twenty seconds later the same words: the page gets no new answer'); const { stage: _s, ...bare } = ticket; assert.equal(buildFlow(db, { now: NOW, tickets: [bare] }).nodes.some((x) => x.strip), false);
  assert.equal(buildFlow(db, { now: NOW, tickets: [] }).nodes.some((x) => x.strip), false, 'a key that is on no board');
  const panel = flowRoute({ db, config: {}, tickets: () => [ticket] }, `/api/flow/agents/${one.id}`, new URLSearchParams()); assert.equal((await panel).strip.current, 'Build');
  const see = { open: () => true, rowOpen: () => true, keyOpen: () => true, scrub: (v) => v }; assert.doesNotMatch(JSON.stringify(guestFlow({ nodes: g.nodes.map((x) => ({ ...x, repo: 'open1' })), edges: g.edges }, see)), /waits for the key|"strip"/);
});

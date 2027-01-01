// Seams: src/pipeline.mjs (the two graphs and the state file's rules) and scripts/pipeline-state.mjs (the writer the
// release loop calls at every step). The graph only reads the file; nothing on it is typed by hand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PINS } from './fixtures/pins.mjs'; // T-0425: this test holds what OUR desk shows
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { GRAPHS, setItem, dropItem, emptyState, readState, pipelineView } from '../src/pipeline.mjs';

const SCRIPT = new URL('../scripts/pipeline-state.mjs', import.meta.url).pathname;
const tmp = () => join(mkdtempSync(join(tmpdir(), 'pipe-')), 'pipeline-state.json');
const run = (file, ...args) => spawnSync(process.execPath, [SCRIPT, ...args], { env: { ...process.env, PIPELINE_STATE: file }, encoding: 'utf8' });

test('PS-1 two linked graphs: Development ends on Feature ready, which jumps to the first Deployment node', () => {
  const [dev, dep] = GRAPHS;
  assert.deepEqual([dev.id, dep.id], ['development', 'deployment']);
  assert.deepEqual(dev.nodes.map((n) => n.id), ['ask', 'brief', 'plan', 'build', 'review', 'ready']);
  assert.deepEqual(dep.nodes.filter((n) => !n.red).map((n) => n.id), ['gate', 'push', 'pr', 'ci', 'merge', 'devci', 'awsbuild', 'deploy', 'checks', 'live']);
  assert.equal(dev.nodes.at(-1).label, 'Feature ready'); assert.equal(dev.nodes.at(-1).jump, 'gate');
  for (const n of [...dev.nodes, ...dep.nodes]) for (const k of ['label', 'does', 'owner', 'inputs', 'outputs', 'command']) assert.ok(n[k], `${n.id}.${k}`);
  // the red path: a red CI run goes to the fix loop and back to the builders
  assert.ok(dep.edges.some((e) => e.from === 'ci' && e.to === 'redlogs' && e.red));
  assert.ok(dep.edges.some((e) => e.from === 'redlogs' && e.to === 'build' && e.red && e.cross));
});

test('PS-2 set places an item on a node; since moves only when node or state changes; each step is a run', () => {
  let s = emptyState();
  s = setItem(s, { item: 'H12a', chunk: 'cit-t08', node: 'pr', state: 'running', branch: 'fix/h12a', sha: 'a08864bd6', links: { pr: 'https://x/pr/1' } }, '2026-12-02T10:00:00Z');
  s = setItem(s, { item: 'H12a', chunk: 'cit-t08', node: 'pr', state: 'running' }, '2026-12-02T10:05:00Z');
  assert.equal(s.items.length, 1); assert.equal(s.items[0].since, '2026-12-02T10:00:00Z');
  assert.equal(s.items[0].branch, 'fix/h12a'); assert.equal(s.items[0].links.pr, 'https://x/pr/1'); // kept from the first write
  s = setItem(s, { item: 'H12a', chunk: 'cit-t08', node: 'ci', state: 'red', links: { log: '/r/red.md' } }, '2026-12-02T11:00:00Z');
  assert.deepEqual([s.items[0].node, s.items[0].state, s.items[0].since], ['ci', 'red', '2026-12-02T11:00:00Z']);
  assert.deepEqual(s.items[0].links, { pr: 'https://x/pr/1', log: '/r/red.md' });
  assert.deepEqual(s.runs.map((r) => [r.node, r.state]), [['pr', 'running'], ['ci', 'red']]);
  s = setItem(s, { item: 'H12a', chunk: 'cade', node: 'build', state: 'running' }, '2026-12-02T11:01:00Z');
  assert.equal(s.items.length, 2); // a chunk is its own row
  assert.equal(dropItem(s, 'H12a', 'cade').items.length, 1);
  assert.equal(dropItem(s, 'H12a').items.length, 0);
});

test('PS-3 set refuses an unknown node or state, and a blank item', () => {
  assert.throws(() => setItem(emptyState(), { item: 'x', chunk: 'a', node: 'nowhere', state: 'running' }), /node/);
  assert.throws(() => setItem(emptyState(), { item: 'x', chunk: 'a', node: 'ci', state: 'sleepy' }), /state/);
  assert.throws(() => setItem(emptyState(), { item: ' ', chunk: 'a', node: 'ci', state: 'running' }), /item/);
  assert.throws(() => setItem(emptyState(), { item: 'x', chunk: 'a', node: 'ci', state: 'running', links: { pr: 'javascript:alert(1)' } }), /link/);
});

test('PS-4 the view: last 5 runs per node newest first, items per node, and the red path', () => {
  let s = emptyState();
  for (let i = 0; i < 7; i++) s = setItem(s, { item: 'I' + i, chunk: 'c', node: 'ci', state: i === 6 ? 'red' : 'green' }, `2026-12-02T0${i}:00:00Z`);
  const v = pipelineView(s);
  assert.deepEqual(v.runs.ci.map((r) => r.item), ['I6', 'I5', 'I4', 'I3', 'I2']);
  assert.equal(v.items.filter((i) => i.node === 'ci').length, 7);
  assert.deepEqual(v.red, { nodes: ['ci'], edges: ['ci>redlogs', 'redlogs>build'] });
  assert.equal(v.graphs.length, 2);
});

test('PS-5 readState: a missing file is an empty state; a broken one says so and shows nothing', () => {
  const f = tmp();
  assert.deepEqual(readState(f).items, []); assert.equal(readState(f).missing, true);
  writeFileSync(f, '{ not json'); assert.deepEqual(readState(f).items, []); assert.match(readState(f).error, /JSON/);
  writeFileSync(f, JSON.stringify({ items: [{ item: 'ok', chunk: 'a', node: 'ci', state: 'running', since: 'x' }, { item: 'bad', node: 'mars', state: 'running' }, 7] }));
  assert.deepEqual(readState(f).items.map((i) => i.item), ['ok']); // a row the writer could never write is left out
});

test('PS-6 the writer script: set, show and drop through the file, written whole every time', () => {
  const f = tmp();
  let r = run(f, 'set', '3D set', 'integrate', 'gate', 'running', '--branch', 'feature/2026-12-02-3d-set-on-dev', '--sha', '94dd27350', '--ticket', 'T-0063', '--link', 'log=/home/x/gate.log');
  assert.equal(r.status, 0, r.stderr);
  const saved = JSON.parse(readFileSync(f, 'utf8'));
  assert.deepEqual([saved.items[0].item, saved.items[0].node, saved.items[0].sha, saved.items[0].ticket, saved.items[0].links.log], ['3D set', 'gate', '94dd27350', 'T-0063', '/home/x/gate.log']);
  assert.ok(!existsSync(f + '.tmp'));
  r = run(f, 'set', '3D set', 'integrate', 'moon', 'running'); assert.equal(r.status, 2); assert.match(r.stderr, /node/);
  assert.equal(JSON.parse(readFileSync(f, 'utf8')).items[0].node, 'gate'); // a refused write leaves the file as it was
  r = run(f, 'show'); assert.equal(r.status, 0); assert.match(r.stdout, /3D set/);
  r = run(f, 'drop', '3D set'); assert.equal(r.status, 0);
  assert.deepEqual(JSON.parse(readFileSync(f, 'utf8')).items, []);
  assert.equal(JSON.parse(readFileSync(f, 'utf8')).runs.length, 2); // the drop is a run too
  assert.equal(run(f).status, 2);
});

test('PS-7 GET /api/pipeline serves the view of the state file to anyone on the user list', async () => {
  const { openStore } = await import('../src/store.mjs'); const { createDeskServer } = await import('../src/server.mjs');
  const f = tmp(); run(f, 'set', 'T-0072', 'ui', 'build', 'running', '--ticket', 'T-0072');
  const server = createDeskServer(openStore(':memory:', { users: ['owner', 'manager'], owners: ['owner'], maxBuilding: 2, similarAt: 0.5, models: {}, pipelineGraphFile: PINS.pipelineGraphFile }), { pipelineFile: f });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const ok = await fetch(base + '/api/pipeline', { headers: { 'x-desk-user': 'owner' } });
    const v = await ok.json();
    assert.equal(ok.status, 200); assert.deepEqual(v.items.map((i) => [i.item, i.node, i.ticket]), [['T-0072', 'build', 'T-0072']]);
    assert.equal(v.graphs[1].id, 'deployment'); assert.equal(v.runs.build[0].item, 'T-0072');
    assert.equal((await fetch(base + '/api/pipeline', { headers: { 'x-desk-user': 'stranger' } })).status, 403);
    writeFileSync(f, JSON.stringify({ items: [{ item: 'later', chunk: 'a', node: 'live', state: 'green' }] })); // read fresh on every ask
    assert.deepEqual((await (await fetch(base + '/api/pipeline', { headers: { 'x-desk-user': 'owner' } })).json()).items.map((i) => i.item), ['later']);
    const page = await fetch(base + '/deploy.js'); assert.equal(page.status, 200); assert.match(page.headers.get('content-type'), /javascript/);
    assert.equal((await fetch(base + '/deploy.css')).status, 200);
  } finally { await new Promise((r) => server.close(r)); }
});

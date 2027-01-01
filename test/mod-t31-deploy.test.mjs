// MOD-T31 [sev:high] Dev Desk T-0425: the deploy line is a module: the graph and the state file are fields, for any server.
// Owner 2027-01-01: every outside link of the desk is a module behind one interface; connect and disconnect on the page.
// s1 the def is taken; s2 legacy on three configs; s3 test() good and bad; s4 start, stop, start, nothing left; s5 the part; s6 the same answer as openPipeline; s7 the writer script finds what the page was told
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DATA_FILE, defineModule, PARTS } from '../src/modules/contract.mjs';
import { openModules, leftAfter, nothingLeft } from './mod-kit.mjs';
import { base, withEnv } from './mod-w2-kit.mjs';
import { emptyState, openPipeline, setItem, writeState } from '../src/pipeline.mjs';
import deploy from '../src/modules/deploy/index.mjs';

const GRAPH = { graphs: [{ id: 'line', title: 'Line', note: '', nodes: [{ id: 'made', label: 'Made', col: 0, row: 0, owner: 'team' }, { id: 'shipped', label: 'Shipped', col: 1, row: 0, owner: 'team' }], edges: [{ from: 'made', to: 'shipped' }] }] };
const put = (file, v) => { writeFileSync(file, typeof v === 'string' ? v : JSON.stringify(v)); return file; };
function rig(t, config = {}) { withEnv(t, 'DESK_PIPELINE', undefined); const b = base(t, config); const graph = put(join(b.root, 'graph.json'), GRAPH); return { b, graph, state: join(b.root, 'state.json') }; }
const item = (name) => setItem(emptyState(), { item: name, node: 'made', state: 'running' }, '2026-12-31T10:00:00Z', GRAPH.graphs);

test('MOD-T31 s1 defineModule takes the def: GET /api/pipeline and depTab', () => {
  const d = defineModule(deploy); assert.equal(d.kind, 'deploy'); assert.deepEqual(d.tabs.map((x) => x.id), ['depTab']); assert.equal(d.routes.length, 1); assert.equal(d.routes[0].off, 'pass');
});

test('MOD-T31 s2 legacy: on when the config names a graph file; DESK_PIPELINE beats the file, and is a fallback of the page', (t) => {
  withEnv(t, 'DESK_PIPELINE', undefined);
  for (const [config, on] of [[{}, false], [{ pipelineGraphFile: '' }, false], [{ pipelineFile: '/x/s.json' }, false], [{ pipelineGraphFile: '/x/g.json' }, true]]) assert.equal(deploy.legacy(config, {}).on, on, JSON.stringify(config));
  assert.deepEqual(deploy.legacy({ pipelineGraphFile: '/x/g.json', pipelineFile: '/x/s.json' }, {}).values, { graphFile: '/x/g.json', stateFile: '/x/s.json' });
  process.env.DESK_PIPELINE = '/x/env.json';
  assert.equal(deploy.legacy({ pipelineFile: '/x/s.json' }, {}).values.stateFile, '/x/env.json'); assert.equal(deploy.legacy({}, {}).values.stateFile, undefined);
});

test('MOD-T31 s3 test(): a graph file passes; none, a wrong one and a broken state file say what to do', async (t) => {
  const { b, graph, state } = rig(t); assert.deepEqual(await deploy.test({ graphFile: graph }, b), { ok: true }); assert.deepEqual(await deploy.test({ graphFile: graph, stateFile: state }, b), { ok: true }); assert.equal(existsSync(state), false, 'test() made a file');
  put(state, 'no json'); const wrong = put(join(b.root, 'wrong.json'), { graphs: [] });
  for (const v of [{}, { graphFile: join(b.root, 'gone.json') }, { graphFile: wrong }, { graphFile: graph, stateFile: state }]) { const r = await deploy.test(v, b); assert.equal(r.ok, false, JSON.stringify(v)); assert.ok(r.why && r.fix); }
});

test('MOD-T31 s4 s5 s6 start, stop, start again: nothing left, only the names of PARTS, the same answer as today', async (t) => {
  const { b, graph, state } = rig(t); Object.assign(b.config, { pipelineGraphFile: graph, pipelineFile: state, pipelineNames: { Made: 'Built' } }); writeState(state, item('T-1'));
  const mods = openModules({ defs: [deploy], base: b });
  const left = await leftAfter(async () => { await mods.startAll(); assert.equal(mods.state('deploy'), 'on'); await mods.disconnect('deploy'); assert.equal(mods.part('deploy'), null); await mods.connect('deploy'); });
  assert.equal(nothingLeft(left), null); assert.deepEqual(Object.keys(mods.part('deploy')), PARTS.deploy);
  const answer = mods.part('deploy').pipeline.answer(); assert.deepEqual(answer, openPipeline({ config: b.config, dataDir: b.dataDir, home: b.home }).answer());
  assert.equal(answer.items[0].item, 'T-1'); assert.equal(answer.graphs[0].nodes[0].label, 'Built'); assert.equal(mods.list()[0].status.ok, true);
  put(state, 'no json'); assert.equal(mods.list()[0].status.ok, false); await mods.stopAll();
});

test('MOD-T31 s4 a graph file that cannot be used: failed, with the reason', async (t) => {
  const { b } = rig(t); b.config.pipelineGraphFile = join(b.root, 'gone.json'); const mods = openModules({ defs: [deploy], base: b }); await mods.startAll();
  const row = mods.list()[0]; assert.equal(row.state, 'failed'); assert.match(row.reason, /cannot be read/); assert.ok(row.fix); assert.equal(mods.part('deploy'), null);
});

test('MOD-T31 s7 the writer script writes where the page reads, with the graph that was given on the page', async (t) => {
  const { b, graph, state } = rig(t); mkdirSync(b.dataDir, { recursive: true });
  put(join(b.dataDir, DATA_FILE), { version: 1, modules: { deploy: { on: true, values: { graphFile: graph, stateFile: state } } } });
  const env = { ...process.env, DESK_HOME: b.dataDir, HOME: b.home }; for (const k of ['DESK_CONFIG', 'PIPELINE_STATE', 'DESK_PIPELINE']) delete env[k];
  const r = spawnSync(process.execPath, [new URL('../scripts/pipeline-state.mjs', import.meta.url).pathname, 'set', 'T-9', 'all', 'shipped', 'green'], { env, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr); assert.ok(existsSync(state));
  const mods = openModules({ defs: [deploy], base: b, want: { deploy: true }, values: { deploy: { graphFile: graph, stateFile: state } } }); await mods.startAll();
  assert.equal(mods.part('deploy').pipeline.answer().items[0].item, 'T-9'); await mods.stopAll();
});

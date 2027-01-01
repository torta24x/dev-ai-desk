// The module "Deploy line" (T-0425 W2): the graph from a ready change to your server, with each item where it is now.
// The desk only reads: the graph file is yours, and your release steps write the state file with scripts/pipeline-state.mjs. It reaches no server by itself.
import { isAbsolute } from 'node:path';
import { deployValues, openDeploy } from '../../pipeline.mjs';
import { defineModule } from '../contract.mjs';

const FIX = 'give the full path of a graph file; examples/pipeline/graph.example.json shows its shape';
function opened(values, ctx) {
  let said = null; const pipeline = openDeploy({ config: ctx.config, values, dataDir: ctx.dataDir, home: ctx.home, log: (line) => { said ??= line; } });
  return { pipeline, why: pipeline.graphs ? null : said?.replace(/^pipeline: /, '').replace(/; the Deploy tab is off$/, '') ?? 'no graph file is named' };
}
const STATE_FIX = 'correct the state file or move it away; the next step of a release writes a new one';

export default defineModule({
  kind: 'deploy', label: 'Deploy line', about: 'Where each change is on its way to your server',
  fields: [
    { key: 'graphFile', label: 'Graph file', type: 'path', required: true, configKey: 'pipelineGraphFile' },
    { key: 'stateFile', label: 'State file', type: 'path', configKey: 'pipelineFile' },
  ],
  routes: [{ method: 'GET', path: /^\/api\/pipeline$/, off: 'pass' }],
  tabs: [{ id: 'depTab', view: 'deploy', label: 'Deploy' }],
  data: ['pipeline-state.json'],
  legacy(config) { const values = deployValues(config); return { on: typeof values.graphFile === 'string', values }; },

  async test(values, ctx) {
    if (values.stateFile && !isAbsolute(values.stateFile) && !/^~(\/|$)/.test(values.stateFile)) return { ok: false, why: 'the state file is not a full path', fix: 'start it with / or ~/' };
    const { pipeline, why } = opened(values, ctx); if (why) return { ok: false, why, fix: FIX };
    const { error } = pipeline.answer(); return error ? { ok: false, why: error, fix: STATE_FIX } : { ok: true };
  },

  start(ctx) {
    const { pipeline, why } = opened(ctx.values, ctx); if (why) throw Object.assign(new Error(why), { fix: FIX });
    return { part: { pipeline }, stop() { /* it holds no file, timer or child: each answer reads the state file once */ },
      status() { const a = pipeline.answer(); return a.error ? { ok: false, why: a.error, fix: STATE_FIX } : { ok: true, note: a.missing ? 'no state file yet' : `${a.items.length} on the line` }; } };
  },
});

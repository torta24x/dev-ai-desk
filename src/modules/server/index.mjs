// The module "server" (T-0425): the machines that the desk reaches by ssh. Its rows are the Server connectors; the row opens that list.
// It gives no part, no route and no timer: the readers that use a server (Branches, the inbox door) belong to their own modules.
import { childEnv } from '../../branch-read.mjs';
import { testConnector } from '../../connector-tests.mjs';
import { KINDS, checkConnector } from '../../connectors-contract.mjs';
import { LIMITS, defineModule } from '../contract.mjs';

const KEYS = KINDS.server.fields.map((f) => f.key), ALL_MS = LIMITS.testMs - 1000; // the answer comes before the contract's end
const ADD = 'Add a Server on the Connectors page';
const serversOf = (rows) => (Array.isArray(rows) ? rows.filter((c) => c?.kind === 'server') : []);

// ctx.exec answers { code, stdout, stderr }; the ssh look of connector-tests.mjs wants text or a throw.
// One child for each server: "cat" shows the sign-in and the file at once (ssh itself ends with 255), so no second child can outlive the test.
function runOf(exec, file) {
  let first = null; // the look asks "true", then the file: the second question gets the answer of the same child
  return async (cmd, args, { env }) => {
    const r = await (first ??= exec(cmd, file ? [...args.slice(0, -1), 'cat', file] : args, { env })), onlyFile = Boolean(file) && args.at(-1) === 'true' && ![0, 127, 255].includes(r.code);
    if (r.code !== 0 && !onlyFile) throw Object.assign(new Error('failed'), { code: r.code === 127 ? 'ENOENT' : r.code, stderr: r.stderr });
    return r.stdout;
  };
}
async function look(c, ctx) {
  const fault = checkConnector(c, { at: 'server', stored: true })[0]; if (fault) return { ok: false, why: `${fault.at}: ${fault.code}`, fix: 'Correct that field of the server' }; // a place and a code, never the value
  const r = await testConnector(c, { run: runOf(ctx.exec, c.deployFile), home: ctx.home, env: childEnv(process.env, ctx.home), allMs: ALL_MS });
  return r.ok ? { ok: true } : { ok: false, why: r.why, fix: r.fix };
}

export default defineModule({
  kind: 'server', label: 'Server', about: 'Machines that the desk reaches by SSH, from the Connectors list', instances: 'many',
  // The store is no part of config.json: the registry hands its rows as config.connectors.
  legacy: (config) => ({ on: serversOf(config?.connectors).length > 0, values: {} }),
  async test(values, ctx) {
    const given = KEYS.filter((k) => values?.[k] !== undefined && values[k] !== null && values[k] !== '');
    if (given.length) return look({ kind: 'server', name: 'server', ...Object.fromEntries(given.map((k) => [k, values[k]])) }, ctx);
    const rows = serversOf(ctx.connectors?.list()); if (!rows.length) return { ok: false, why: 'no server yet', fix: ADD };
    const all = await Promise.all(rows.map((c) => look(c, ctx))), i = all.findIndex((r) => !r.ok);
    return i < 0 ? { ok: true } : { ...all[i], why: `${rows[i].name}: ${all[i].why}` };
  },
  start: async (ctx) => ({ stop: async () => {}, status: () => { const n = serversOf(ctx.connectors?.list()).length; return n ? { ok: true, note: `${n} server${n === 1 ? '' : 's'}` } : { ok: false, why: 'no server yet', fix: ADD }; } }),
});

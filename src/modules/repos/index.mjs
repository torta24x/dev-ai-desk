// The module "repos" (T-0425): the projects of this desk and their branches, read by src/branches.mjs. One reader at a time writes branches-state.json.
// part: branchesHold.now() -> { branches } = the reader of now, so nobody keeps one across a reopen; reopen() = the config has other projects.
import { defineModule } from '../contract.mjs';
import { openBranchSteps } from '../../branch-steps.mjs';
import { childEnv, findGh, makeRun } from '../../branch-read.mjs';
import { secretRun, tildeOf } from '../../connectors.mjs';

const KEYS = ['refreshMs', 'stuckMs', 'windowDays', 'mergedHours', 'doneHours', 'preflightDir', 'replayHome'], REOPEN_WAIT_MS = 2000;
const given = (o, keys) => Object.fromEntries(keys.filter((k) => o?.[k] !== undefined && o[k] !== null).map((k) => [k, o[k]]));
const route = (path) => ({ method: 'GET', path, off: 'pass' });
const reposOf = (ctx) => { const list = ctx.config.branches?.repos ?? ctx.example?.branches?.repos; return Array.isArray(list) ? list : []; };

// branches.gh names a program that the desk runs, so it comes from config.json only and is no field of the page.
// The config that the reader gets: this module is on, whatever branches.enabled says; a value of the page stands under one of config.json.
const configOf = (ctx) => ({ ...ctx.config, branches: { ...given(ctx.values, KEYS), ...(ctx.config.branches ?? {}), enabled: true } });
async function openReader(ctx) {
  const { openBranches } = await import('../../branches.mjs'); // loaded only when it is on
  const config = configOf(ctx), name = { ...(ctx.example?.branches ?? {}), ...config.branches }.gh, c = ctx.connectors, tickets = () => ctx.store?.kept() ?? [];
  const gh = () => findGh(typeof name === 'string' && name && !name.startsWith('-') ? name : 'gh', { env: process.env, home: ctx.home }); // the very name that the reader uses
  return openBranches({ config, example: ctx.example, dataDir: ctx.dataDir, home: ctx.home, tickets,
    ...(c?.count() ? { run: secretRun(makeRun(), { secrets: c.secrets, tokenFor: c.tokenFor, gh: gh() }) } : {}),
    steps: ctx.flowDb ? openBranchSteps({ db: ctx.flowDb, tickets, repos: reposOf(ctx).map((r) => r?.name) }) : null });
}

async function start(ctx) {
  // No project left and not on in the file: nobody gets a reader, so each page answers as a desk with no Branches. Asked anew each time, for a connector comes and goes.
  const left = () => ctx.config.branches?.enabled === true || (Array.isArray(ctx.config.branches?.repos) && ctx.config.branches.repos.length > 0);
  let reader = await openReader(ctx), ended = false, swap = Promise.resolve();
  async function change() {
    if (ended) return; await reader.idle();
    if (ended) return; await reader.stop(); // a viewer in this moment gets what is known and starts no round
    const next = await openReader(ctx); if (ended) await next.stop(); else reader = next;
  }
  // -> true = the new reader is there; false = the old one still reads, the change goes on behind the answer.
  async function reopen() {
    const mine = swap = swap.then(change).catch((e) => ctx.log(`the reader could not be opened again (${e?.code ?? 'error'})`)); let timer;
    try { return await Promise.race([mine.then(() => true), new Promise((r) => { timer = setTimeout(r, REOPEN_WAIT_MS, false); })]); } finally { clearTimeout(timer); }
  }
  function status() {
    if (!left()) return { ok: true, note: 'no project yet: add a Repo under Connectors' };
    const all = reader.health(), bad = all.find((x) => x.why); if (bad) return { ok: false, why: `${bad.name}: ${bad.why}`, fix: 'Check the folder of this project' };
    const note = `${all.length} project${all.length === 1 ? '' : 's'}`;
    return { ok: true, note: ctx.config.branches?.enabled === false ? `${note}; config.json has branches.enabled false, Connect here wins` : note };
  }
  return { part: { branchesHold: { now: () => ({ branches: left() ? reader : null }) }, reopen }, status, stop: async () => { ended = true; await reader.stop(); await swap; } };
}

async function test(_values, ctx) {
  const env = childEnv(process.env, ctx.home), git = (args) => ctx.exec('git', args, { env }); // in C, with no question in a terminal
  const gone = { ok: false, why: 'no git', fix: 'Install git on the desk machine' };
  if ((await git(['--version'])).code === 127) return gone;
  for (const r of reposOf(ctx)) {
    const dir = tildeOf(r?.dir, ctx.home), got = typeof dir === 'string' && dir.startsWith('/') ? await git(['-C', dir, 'rev-parse', '--is-inside-work-tree']) : { code: 1 };
    if (got.code !== 0 || got.stdout.trim() !== 'true') return { ok: false, why: `${r?.name ?? 'a project'}: not a git folder`, fix: 'Give the top folder of a git checkout' };
  }
  return { ok: true };
}

export default defineModule({
  kind: 'repos', label: 'Repos and branches', about: 'Your git projects and where each branch stands', instances: 'many',
  fields: [
    { key: 'refreshMs', label: 'Read again after (ms)', type: 'number', fallback: 60000, configKey: 'branches.refreshMs' },
    { key: 'stuckMs', label: 'Stuck after (ms)', type: 'number', fallback: 7200000, configKey: 'branches.stuckMs' },
    { key: 'windowDays', label: 'Days on the page', type: 'number', fallback: 7, configKey: 'branches.windowDays' },
    { key: 'mergedHours', label: 'Hours a merged branch stays', type: 'number', fallback: 24, configKey: 'branches.mergedHours' },
    { key: 'doneHours', label: 'Hours a done branch stays', type: 'number', fallback: 48, configKey: 'branches.doneHours' },
    { key: 'preflightDir', label: 'Folder of local proof logs', type: 'path', configKey: 'branches.preflightDir' },
    { key: 'replayHome', label: 'Folder of replay stamps', type: 'path', configKey: 'branches.replayHome' }],
  routes: [route(/^\/api\/branches$/), route(/^\/api\/branches\/shot$/), route(/^\/api\/branches\/events$/), route(/^\/api\/branches\/run$/)],
  tabs: [{ id: 'brTab', view: 'branches', label: 'Branches' }], data: ['branches-state.json'],
  legacy: (config) => ({ on: config?.branches?.enabled === true, values: given(config?.branches, KEYS), ...(config?.branches?.enabled === false ? { hint: 'config.json has branches.enabled false; Connect here wins' } : {}) }), test, start,
});

// Claude sessions and Activity (T-0425 W3): the collector's round, the reader of the session logs, the restarter and the auto-move, as one module.
// 2027-01-01 (T-0425): this is what start() of server.mjs did between openRestarter and openAutoMove, in the same order, with an end.
// The rows of the agents stay in the database of the desk (data is empty): off writes none and removes none, so they are back when it goes on again.
// The flow connection, the inbox folder and the chain flow are of the core: taken from ctx, never closed here.
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { defineModule } from '../contract.mjs';
import { createActivityReader } from '../../activity-reader.mjs';
import { configReader, openAutoMove } from '../../auto-move.mjs';
import { collect, homeless, listAgents } from '../../collector.mjs';
import { siteOf } from '../../connectors-contract.mjs';
import { foldersOf, tildeOf } from '../../connectors.mjs';
import { flowRefresher, openFlowCache } from '../../flowapi.mjs';
import { openRestarter } from '../../sessions.mjs';
import { note, step } from '../../stop-marks.mjs';

const ROUND_MS = 30_000;
// A stop lets the round in flight come to its end for this long, then cuts it between two parts: the registry gives a stop 5 s in all.
const CUT_MS = 2500;
const FIELDS = [
  // the folder name of Claude Code stands in siteOf() only
  { key: 'claudeDir', label: 'Folder of Claude Code', type: 'path', configKey: 'paths.claudeDir', fallback: siteOf({}, { home: '~' }).claudeDir },
  { key: 'activityDir', label: 'Session logs, if they are elsewhere', type: 'path', configKey: 'activityDir' },
  { key: 'flowDir', label: 'Session logs of the agents, if they are elsewhere', type: 'path', configKey: 'flow.projectsDir' },
  { key: 'credentialsFile', label: 'Sign-in file, for the name of the plan', type: 'path', configKey: 'flow.credentialsFile' },
  { key: 'refreshMs', label: 'Time between two rounds, in ms', type: 'number', configKey: 'flow.refreshMs', fallback: ROUND_MS },
];
const valueAt = (config, path) => path.split('.').reduce((o, k) => o?.[k], config);
const positive = (v, other) => (Number(v) > 0 ? Number(v) : other);

// The folders by the values: the folder of Claude Code gives all of them, a folder of its own wins.
function foldersBy(values, config, home) {
  const given = (v) => (typeof v === 'string' && v ? tildeOf(v, home) : null), claudeDir = given(values.claudeDir);
  const site = siteOf(claudeDir ? { ...config, paths: { ...config.paths, claudeDir } } : config, { home }), logs = given(values.activityDir) ?? site.projectsDir;
  return { projectsDir: site.projectsDir, sessionsDir: site.sessionsDir, activityDir: logs, flowDir: given(values.flowDir) ?? logs, credentialsFile: given(values.credentialsFile) ?? site.credentialsFile };
}

async function start(ctx) {
  const { config = {}, example = {}, values = {}, store, flowDb, inboxDir, chainFlow, today = {} } = ctx, home = ctx.home ?? '';
  if (!flowDb || !store) throw new Error('the database of the desk is not open');
  for (const name of ['flowTickets', 'autoMoveStep', 'fileState']) if (typeof today[name] !== 'function') throw new Error(`the desk gives no ${name}`);
  const at = foldersBy(values, config, home), activityRepos = foldersOf(config.repos, home), cut = new AbortController();
  let closed = false, refresher = null; ctx.onStop(() => { closed = true; refresher?.stop(); });

  const restarter = openRestarter({ exec: ctx.exec, projectsDir: at.projectsDir, sessionsDir: at.sessionsDir, held: ctx.held ?? undefined });
  const activityReader = createActivityReader({ dir: at.activityDir, repos: activityRepos, maxMb: config.activity?.workerMaxMb ?? example.activity?.workerMaxMb,
    keptFile: join(ctx.dataDir, 'activity-last.json'), log: ctx.log });
  // the reader makes a new thread after a crash, so its own stop() is what ends the thread of that moment
  ctx.child({ kill: () => { activityReader.stop(); } });

  const flowConfig = { ...config, flow: { ...(example.flow ?? {}), ...(values.refreshMs == null ? {} : { refreshMs: values.refreshMs }), ...(config.flow ?? {}) } };
  const everyMs = positive(flowConfig.flow.refreshMs, ROUND_MS), cache = openFlowCache({ db: flowDb, config: flowConfig, maxAgeMs: everyMs });
  await cache.refresh().catch((e) => ctx.log(`flow list not read: ${e?.message ?? e}`));
  // the registry gave this start up while the list was read: nothing may begin any more
  if (closed) { await activityReader.stop(); throw new Error('stopped while it started'); }

  // The Branches reader of now, asked at each call; null when there was none at the start, as before.
  const hold = ctx.part('repos')?.branchesHold ?? null, branchesNow = () => hold?.now()?.branches ?? null, branches = branchesNow();
  const autoMoveConfig = { ...(example.autoMove ?? {}), ...(config.autoMove ?? {}) }; let autoMove = null, afterCollect = () => {};
  try {
    // the mode is read again from the config file before each round, so a switch needs no restart
    const configFile = ctx.configFile ?? process.env.DESK_CONFIG ?? join(process.env.DESK_HOME ?? ctx.root, 'config.json');
    autoMove = openAutoMove({ store, config: autoMoveConfig, state: today.fileState(join(ctx.dataDir, 'auto-move.json')), reload: configReader(configFile, example.autoMove), log: ctx.log,
      merged: branches ? () => branchesNow()?.merged() ?? null : null, worktrees: branches ? () => branchesNow()?.worktrees() ?? null : null,
      listActive: () => listAgents(flowDb, { state: 'active', config: flowConfig }), listAll: (q = {}) => listAgents(flowDb, { ...q, state: 'all', config: flowConfig }) });
    afterCollect = today.autoMoveStep({ autoMove, branches: branches?.look ? { look: () => branchesNow()?.look() } : null, tickets: () => store.kept(), lookMs: positive(autoMoveConfig.mergeLookMs, 600_000), log: ctx.log });
  } catch (e) { ctx.log(`auto-move is off: ${e?.message ?? e}`); }

  // One round. After a stop began, the collector may end its rows (or is cut); the chain flow and the auto-move do not run any more.
  async function round() {
    if (closed) return;
    try {
      const boardTickets = step('ticket list', () => today.flowTickets(store, store.kept())); await new Promise((r) => setImmediate(r));
      if (!closed) await collect({ db: flowDb, claudeProjectsDir: at.flowDir, inboxDir, config: flowConfig, boardTickets, repos: activityRepos, note, signal: cut.signal });
    } catch (e) { if (!closed) throw e; } finally { if (!closed) await cache.refresh(); }
    if (closed) return;
    if (chainFlow) step('chain flow', () => chainFlow.current());
    step('after round', afterCollect);
  }
  // Last of all: from here on nothing of the start can fail.
  refresher = flowRefresher({ everyMs, run: round, log: ctx.log, setTimer: (tick, ms) => ctx.every('flow round', ms, tick), clearTimer: () => {} });

  return {
    async stop() {
      closed = true; const late = setTimeout(() => cut.abort(), CUT_MS);
      try { await Promise.all([refresher.stop(), activityReader.stop(), restarter.stop()]); } finally { clearTimeout(late); }
    },
    status() {
      const s = refresher.status(), reader = activityReader.status();
      if (s.lastError) return { ok: false, why: `the last round failed: ${homeless(s.lastError).slice(0, 120)}`, fix: 'look at the folder of Claude Code and the log of the desk' };
      if (reader.failed) return { ok: false, why: 'the session logs cannot be read', fix: 'look at the folder of the session logs and its rights' };
      const n = cache.rows()?.filter((a) => a.state === 'active').length ?? 0; return { ok: true, note: s.runs ? `${n} agents running` : 'the first round runs' };
    },
    part: { flow: { inboxDir, db: flowDb, config: flowConfig, credentialsFile: at.credentialsFile, status: refresher.status, chainFlow, cache }, activityReader, activityDir: at.activityDir, activityRepos, restarter, autoMove },
  };
}

const route = (method, path) => ({ method, path, off: 'pass' });
export default defineModule({
  kind: 'sessions', label: 'Claude sessions', about: 'The agents that run on this machine, from the session logs of Claude Code', uses: ['repos'], fields: FIELDS,
  // No config of today switches this off, so it is on for each old desk. A new desk (fresh) waits for the click.
  legacy: (config) => ({ on: true, values: Object.fromEntries(FIELDS.map((f) => [f.key, valueAt(config, f.configKey)]).filter(([, v]) => v != null)) }),
  // Looks at the names in the folders of the logs; no log is opened.
  async test(values, ctx) {
    const at = foldersBy(values ?? {}, ctx.config ?? {}, ctx.home ?? '');
    for (const dir of new Set([at.activityDir, at.flowDir])) try { await readdir(dir); } catch (e) {
      return e?.code === 'ENOENT' ? { ok: false, why: 'there are no session logs in this folder', fix: 'start Claude Code once on this machine, or give the folder that it uses' }
        : { ok: false, why: `the folder of the session logs cannot be read (${e?.code ?? 'error'})`, fix: 'give a folder that the user of the desk can read' };
    }
    return { ok: true };
  },
  start,
  routes: [route('GET', /^\/api\/activity$/), route('GET', /^\/api\/flow(?:\/.*)?$/), route('GET', /^\/api\/chainflow$/), route('POST', /^\/api\/chainflow$/), route('GET', /^\/api\/auto-move$/)],
  tabs: [{ id: 'flowTab', view: 'flow', label: 'Activity' }, { id: 'actBtn', view: 'activity', label: 'Threads' }],
  jobs: [{ name: 'flow round', everyMs: ROUND_MS }],
  data: [],
});

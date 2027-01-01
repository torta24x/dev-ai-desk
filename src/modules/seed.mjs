// The seed (T-0425): the modules of today that have no folder of their own yet, one block for each kind. The lines are those of the start of the desk of
// before, as they stood in server.mjs; a block that src/modules/<kind>/index.mjs stands in for is not used. When every kind has its folder this file goes.
// today = the helpers of server.mjs (they come in, for no module imports the server). Each block gives { stop, status, part } with the names of PARTS.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { onlyOf, openAccounts } from '../accounts.mjs';
import { createActivityReader } from '../activity-reader.mjs';
import { configReader, openAutoMove } from '../auto-move.mjs';
import { makeRun } from '../branch-read.mjs';
import { paneTakesKeys } from '../chat-pane.mjs'; // Δ 2026-12-22 (T-0210): asked before the Prompts tab types
import { openCi } from '../ci.mjs'; // T-0112: the CI tab
import { collect, listAgents } from '../collector.mjs';
import { foldersOf, ghNameOf, secretRun } from '../connectors.mjs';
import { setTeamNames } from '../flow-chain.mjs'; // D24 (T-0405)
import { flowRefresher, openFlowCache } from '../flowapi.mjs';
import { openGhClient } from '../gh-client.mjs';
import { beat, ghSyncConfig } from '../gh-sync-start.mjs'; // T-0406
import { openGhSync } from '../gh-sync.mjs';
import { openInbox } from '../inbox-api.mjs'; // Δ 2026-12-19 (T-0143): the inbox door for machines the desk cannot reach
import { openNotify } from '../notify.mjs';
import { openPipeline } from '../pipeline.mjs'; // Δ 2026-12-16 (T-0072): deploy graph state
import { openPrompts } from '../prompts.mjs'; // Δ 2026-12-13 (T-0128): prompts from the page
import { REPORTS_FILE } from '../reports.mjs';
import { openRestarter } from '../sessions.mjs';
import { note, step } from '../stop-marks.mjs';
import { createPending, openSystem } from '../system-api.mjs'; // Δ 2026-12-13 (T-0122)
import { createUsage, dockerPsql, usageIntervalMs } from '../usage.mjs';

const fine = () => ({ ok: true }), pass = (method, path) => ({ method, path, off: 'pass' }), get = (path) => pass('GET', path), post = (path) => pass('POST', path);
const byWords = (why, fix) => Object.assign(new Error(why), { fix });
// The work that runs now: stop() waits for it, so nothing is written or typed after it.
const inFlight = () => { const set = new Set(); return { run: (f) => { const p = Promise.resolve().then(f); set.add(p); const done = () => { set.delete(p); }; p.then(done, done); return p; }, end: () => Promise.allSettled([...set]) }; };
// The Branches reader of now, for the ones that hold it over a change of the repos: it asks the reader of now, never an old one; null when there is none at the start.
function forward(hold) {
  let last = hold?.now().branches ?? null; const now = () => (last = hold.now().branches ?? last);
  return last && new Proxy({}, { get: (_, key) => (typeof key !== 'string' || key === 'then' ? undefined : typeof now()[key] === 'function' ? (...a) => now()[key](...a) : now()[key]) });
}
const reposOf = (ctx) => forward(ctx.part('repos')?.branchesHold);
const fullOf = ({ config, example }) => ({ ...config, prompt: { ...(example.prompt ?? {}), ...(config.prompt ?? {}) }, access: config.access ?? { enabled: false } });
const logsOf = ({ config, site }) => config.activityDir ?? site.projectsDir;
const usageEnvOf = (config) => process.env.DESK_USAGE_ENV ?? config.usage?.envFile;

// In the order of the start of before; the registry puts a module after those that it needs and uses.
export function seedDefs({ ciEnabled, branchesEnabled, chatEnabled, docsEnabled, handoverEnabled }) {
  const row = (kind, label, about, more) => ({ kind, label, about, test: async () => ({ ok: true }), start: () => ({ stop() {}, status: fine }), ...more });
  return [
    row('usage', 'Usage of a product', 'Counts from the database of a product', { legacy: (config) => ({ on: Boolean(usageEnvOf(config)) && existsSync(usageEnvOf(config)) }),
      routes: [get(/^\/api\/usage$/), post(/^\/api\/usage\/refresh$/)], tabs: [{ id: 'usageTab', view: 'usage' }],
      // Δ 2026-12-10 (T-0117): the Trial usage tab reads the ERP dev database through a one-shot psql container that is
      // handed the env FILE (config.usage.envFile or DESK_USAGE_ENV); this process never opens it. Off when neither is set.
      start({ config, site, every }) {
        const work = inFlight(), psql = dockerPsql({ envFile: usageEnvOf(config) }), usage = createUsage({ run: (...a) => work.run(() => psql(...a)), intervalMs: usageIntervalMs(config), tz: site.timeZone, setTimer: (f, ms) => every('read', ms, f) });
        usage.refresh(); return { stop: async () => { usage.stop(); await work.end(); }, status: fine, part: { usage } };
      } }),
    row('ci', 'CI', 'Runs of the checks, from here and from GitHub', { uses: ['repos'], legacy: (config) => ({ on: ciEnabled(config) }),
      routes: [get(/^\/api\/ci$/), get(/^\/api\/ci\/runs$/), get(/^\/api\/ci\/runs\/[^/]+$/), get(/^\/api\/ci\/runs\/[^/]+\/log(?:\/download)?$/)], tabs: [{ id: 'ciTab', view: 'ci' }],
      // T-0112: the CI tab reads the CI files of this machine (read-only); off unless this board's config says ci.enabled true.
      start(ctx) { const { config, example, home, site, store, dataDir } = ctx, branches = reposOf(ctx); const ci = openCi({ ...(example.ci ?? {}), ...config.ci }, { home, site, tickets: () => store.kept(), hub: () => branches?.hub?.() ?? null, dataDir }); return { stop: () => ci.stop?.(), status: fine, part: { ci } }; } }),
    row('system', 'Machines', 'Load, memory and disk of each machine', { uses: ['ci'], byDefault: 'on', legacy: () => ({ on: true }), routes: [get(/^\/api\/system$/), post(/^\/api\/system\/refresh$/)], tabs: [{ id: 'sysTab', view: 'system' }],
      // Δ 2026-12-21 (T-0158): owner "refresh rate should be 10s only when someone is watching the page": no timer; a viewer
      // call samples when the cache is older than config.system.refreshMs. Pending = queued CI runs + open load-blocked tickets.
      start({ config, inboxDir, store, part }) { const system = openSystem({ config, inboxDir, pending: createPending({ ci: part('ci')?.ci ?? null, tickets: () => store.kept() }) }); return { stop: () => system.stop?.(), status: fine, part: { system } }; } }),
    row('claude', 'Claude accounts', 'The sign-ins of Claude Code, their limits and their usage', { uses: ['sessions', 'system'], legacy: (config) => ({ on: Boolean(config.loginCommand) || config.limits?.on === true || config.system?.claudeUsage === true || handoverEnabled(config) }),
      routes: [get(/^\/api\/accounts(?:\/[^/]+)*$/), post(/^\/api\/accounts(?:\/[^/]+)+$/), get(/^\/api\/limits(?:\/[^/]+)*$/), post(/^\/api\/limits\/[^/]+$/), get(/^\/api\/system\/usage$/)], tabs: [{ id: 'accBtn', view: 'accounts' }],
      async start(ctx) {
        // Sign-in files live in the Claude folder of the user running this server; the command comes from config.
        const { config, example, home, site, store, held, exec, flowDb, today, part, log } = ctx, slotsDir = site.accountsDir, sessions = part('sessions'), system = part('system')?.system ?? null;
        let opened = null; // Δ 2026-12-25 (T-0258): the accounts themselves, not the stand-in: the stop and the sweep do nothing when there are none
        const accounts = (config.loginCommand && today.accountsOrWords(() => opened = openAccounts({ slotsDir, only: onlyOf(config), // Δ 2026-12-29 (T-0334)
          liveFile: site.credentialsFile, loginCommand: config.loginCommand, profileUrl: 'https://api.anthropic.com/api/oauth/profile' }), { dir: slotsDir })) || null;
        try { const n = opened?.sweepLogins(); if (n?.removed + n?.failed > 0) console.log(`Dev Desk removed ${n.removed} sign-in folders of an ended desk (${n.failed} could not be removed)`); } catch { /* the desk starts all the same */ }
        // Δ 2026-12-21 (T-0158): owner "disaply current accpunt usage (claude)and details what has consume max token": opt in by
        // config.system.claudeUsage true; the module loads only then. Label = system.name, else the word Desk (never a host name).
        const activityReader = sessions?.activityReader ?? null, flow = { credentialsFile: config.flow?.credentialsFile ?? site.credentialsFile };
        const claudeUsage = await today.usageFromConfig(config, { example, flow, activityDir: logsOf(ctx), flowDb, system, topSource: activityReader?.top ?? null, topStatus: activityReader?.status ?? null }); // Δ 2026-12-21 (T-0158 fix r1): gate tested in SYS-T6 j
        const limits = await today.limitsFromConfig(config, { example, home, accounts, restarter: sessions?.restarter ?? null, claudeUsage, store, held, exec }); // Δ 2026-12-24 (T-0248): one instance for both listeners
        return { stop: async () => { await limits?.stop?.(); await claudeUsage?.stop?.(); try { opened?.stopLogins(); } catch { log('the sign-in folders could not be removed'); } }, status: fine, part: { accounts, limits, claudeUsage } };
      } }),
    row('github', 'GitHub', 'The sign-in that reads your repos there', { instances: 'many', legacy: (config) => ({ on: config.githubSync?.enabled === true || (Array.isArray(config.branches?.repos) && config.branches.repos.some((r) => r?.github || r?.ghDir)) }) }),
    row('github-sync', 'GitHub board', 'Tickets and a GitHub project say the same', { uses: ['github'], legacy: (config) => ({ on: config.githubSync?.enabled === true }), routes: [get(/^\/api\/gh-sync$/)],
      start({ config, store, dataDir, home }) { // T-0406
        const c = ghSyncConfig(config, home), work = inFlight(), ghSync = openGhSync({ store, file: join(dataDir, 'gh-sync.sqlite'), config: c, clients: c.accounts.map((a) => openGhClient(a)) }), halt = beat({ round: () => work.run(() => ghSync.round()) }, c.pollMs);
        return { stop: async () => { halt(); await work.end(); ghSync.close(); }, status: fine, part: { ghSync } };
      } }),
    row('repos', 'Repos', 'Branches and pull requests of your repos', { instances: 'many', legacy: (config) => ({ on: branchesEnabled(config) }), tabs: [{ id: 'brTab', view: 'branches' }],
      routes: [get(/^\/api\/branches$/), get(/^\/api\/branches\/(?:shot|events|run)$/)],
      async start({ config, example, dataDir, home, store, connectors, flowDb, log }) {
        // Δ 2026-12-22 (T-0208): one Branches reader for both listeners, so one cache; its module loads only when the tab is on.
        // 2027-01-01 (T-0425): with connectors, a gh call in the folder of a repo may get the token of its GitHub connector (secretRun); every other call is the same.
        const openReader = async () => (await import('../branches.mjs')).openBranches({ config, example, dataDir, home, tickets: () => store.kept(),
          ...(connectors?.count() ? { run: secretRun(makeRun(), { secrets: connectors.secrets, tokenFor: connectors.tokenFor, gh: ghNameOf(config, example, home) }) } : {}),
          steps: (await import('../branch-steps.mjs')).openBranchSteps({ db: flowDb, tickets: () => store.kept(), repos: (config.branches?.repos ?? example.branches?.repos ?? []).map((r) => r?.name) }) }); // the agent steps come from the collector's own table
        let reader = await openReader(), swap = Promise.resolve(), ended = false; const wait = (ms) => new Promise((r) => { setTimeout(r, ms).unref?.(); });
        const rest = async (old) => { if (old?.idle) await old.idle(); else for (let i = 0; old?.view?.()?.reading && i < 1600; i++) await wait(100); };
        // A new reader, once the old one is at rest: one writer of branches-state.json. The config was taken in place before this.
        async function reopen() {
          const mine = swap = swap.then(async () => { await rest(reader); if (!ended) reader = await openReader(); }).catch((e) => log(`connectors: the Branches reader could not be opened again (${e?.code ?? 'error'})`));
          await Promise.race([mine, wait(2000)]); // the answer does not wait for a long read; the swap goes on
        }
        return { stop: async () => { ended = true; await reader.stop?.(); await rest(reader); }, status: fine, part: { branchesHold: { now: () => ({ branches: branchesEnabled(config) ? reader : null }) }, reopen } };
      } }),
    row('sessions', 'Claude sessions', 'The agents that run on this machine', { uses: ['repos'], legacy: () => ({ on: true }), tabs: [{ id: 'flowTab', view: 'flow' }, { id: 'actBtn', view: 'activity' }],
      routes: [get(/^\/api\/activity$/), get(/^\/api\/flow$/), get(/^\/api\/flow\/(?:agents|tasks|usage)$/), get(/^\/api\/flow\/agents\/[^/]+$/), get(/^\/api\/chainflow$/), post(/^\/api\/chainflow$/), get(/^\/api\/auto-move$/)],
      async start(ctx) {
        const { config, example, home, site, store, dataDir, inboxDir, flowDb, chainFlow, held, exec, every, today, configFile } = ctx, kept = () => store.kept(), branches = reposOf(ctx), activityRepos = foldersOf(config.repos, home ?? '');
        const restarter = openRestarter({ exec, projectsDir: site.projectsDir, sessionsDir: site.sessionsDir, held }), activityDir = logsOf(ctx);
        // Δ 2026-12-22 (T-0215): one reader for both listeners and the usage view; its first scan starts here, in its own thread.
        const activityReader = createActivityReader({ dir: activityDir, repos: activityRepos, maxMb: config.activity?.workerMaxMb ?? example.activity?.workerMaxMb,
          keptFile: join(dataDir, 'activity-last.json'), log: console.error });
        ctx.onStop(() => activityReader.stop());
        // The Flow collector: one run every config.flow.refreshMs (30 s) for both listeners, into its own tables in the board
        // SQLite, through its own connection. It reads the same folders the activity view may see (config.repos).
        const flowConfig = { ...config, flow: { ...(example.flow ?? {}), ...(config.flow ?? {}) } }, everyMs = Number(flowConfig.flow.refreshMs) > 0 ? Number(flowConfig.flow.refreshMs) : 30000, claudeProjectsDir = config.flow?.projectsDir ?? activityDir;
        // Δ 2026-12-24 (T-0237): the round's list for /api/flow and usage, read once before the first page and after each round, a failed one too.
        const flowCache = openFlowCache({ db: flowDb, config: flowConfig, maxAgeMs: everyMs });
        await flowCache.refresh().catch((e) => console.error(`flow list not read: ${e?.message ?? e}`));
        // Δ 2026-12-22 (T-0214): off unless autoMove.mode in the config file is report or on, read again before each round, so a switch needs no restart; a fault here leaves it off, never the desk.
        const autoMoveConfig = { ...(example.autoMove ?? {}), ...(config.autoMove ?? {}) }; let autoMove = null, afterCollect = () => {};
        try {
          autoMove = openAutoMove({ store, config: autoMoveConfig, state: today.fileState(join(dataDir, 'auto-move.json')), merged: branches ? () => branches.merged() : null, worktrees: branches ? () => branches.worktrees() : null, reload: configReader(configFile, example.autoMove),
            listActive: () => listAgents(flowDb, { state: 'active', config: flowConfig }), listAll: (q = {}) => listAgents(flowDb, { ...q, state: 'all', config: flowConfig }) });
          afterCollect = today.autoMoveStep({ autoMove, branches, tickets: kept, lookMs: Number(autoMoveConfig.mergeLookMs) || 600000 });
        } catch (e) { console.error(`auto-move is off: ${e?.message ?? e}`); }
        const work = inFlight(), round = async () => { try { const boardTickets = step('ticket list', () => today.flowTickets(store, store.kept())); await new Promise((r) => setImmediate(r)); /* Delta 2026-12-29 (T-0237): the list and the sweep are two turns */ await collect({ db: flowDb, claudeProjectsDir, inboxDir, config: flowConfig, boardTickets, repos: activityRepos, note }); } finally { await flowCache.refresh(); } step('chain flow', () => chainFlow?.current()); step('after round', afterCollect); }; // Δ 2026-12-12 (T-0119): reconcile flow log
        const loop = flowRefresher({ everyMs, setTimer: (f, ms) => every('collect', ms, f), run: () => work.run(round) });
        const flow = { inboxDir, db: flowDb, config: flowConfig, credentialsFile: config.flow?.credentialsFile ?? site.credentialsFile, status: loop.status, chainFlow, cache: flowCache }; // Δ 2026-12-12 (T-0119)
        return { stop: async () => { loop.stop(); await work.end(); }, status: fine, part: { flow, activityReader, activityDir, activityRepos, restarter, autoMove } };
      } }),
    row('chat', 'Chat and prompts', 'Write to a Claude session from the page', { needs: ['sessions'], uses: ['repos'], legacy: () => ({ on: true }), tabs: [{ id: 'promptTab', view: 'prompts' }],
      routes: [get(/^\/api\/prompts(?:\/[^/]+)*$/), post(/^\/api\/prompts(?:\/[^/]+)*$/), get(/^\/api\/chat(?:\/[^/]+)*$/), post(/^\/api\/chat(?:\/[^/]+)*$/)],
      async start(ctx) {
        const { config, example, store, exec, passcodes, held, kindOf, dbFile, dataDir, home, site, flowDb, every } = ctx, fullConfig = fullOf(ctx), work = inFlight();
        const prompts = openPrompts({ kindOf, file: dbFile, config: fullConfig, store, exec, passcodes, takesKeys: (target) => paneTakesKeys(exec, target), held }); // Δ 2026-12-22 (T-0210): takesKeys
        let chat = null; try {
          // Δ 2026-12-22 (T-0210): one chat for both listeners: one reader, one sender, one switch. Loaded only when it is on; a bad key stops the start.
          const branches = reposOf(ctx); chat = chatEnabled(config) && branches ? (await import('../chat-api.mjs')).openChat({ kindOf, config: fullConfig, example, file: dbFile, dataDir, home, projectsDir: config.flow?.projectsDir ?? logsOf(ctx), sessionsDir: site.sessionsDir, flowDb, branches, passcodes, exec, held }) : null;
        } catch (e) { prompts.close(); throw e; }
        every('deliver', Number(fullConfig.prompt.deliverMs) > 0 ? Number(fullConfig.prompt.deliverMs) : 5000, () => work.run(() => prompts.deliver()));
        return { stop: async () => { await work.end(); prompts.close(); await chat?.close(); }, status: fine, part: { prompts, chat } };
      } }),
    row('docs', 'Docs map', 'The docs and skills that your agents read', { legacy: (config) => ({ on: docsEnabled(config) }), tabs: [{ id: 'docsTab', view: 'docs' }], routes: [get(/^\/api\/docs(?:\/[^/]+)*$/), post(/^\/api\/docs(?:\/[^/]+)*$/)],
      async start({ config, example, home, chainFlow }) { const docs = (await import('../docs-api.mjs')).openDocs({ config, example, home, chainFlow }); // Δ 2026-12-24 (T-0241): loaded only when on; its thread starts with the first look
        if (docs?.names) setTeamNames(docs.names.of); // D24 (T-0405): the graph names its agents by their team
        return { stop: () => docs?.close?.(), status: fine, part: { docs } }; } }),
    row('handover', 'Account handover', 'Moves the running sessions to another account', { needs: ['sessions', 'claude'], legacy: (config) => ({ on: handoverEnabled(config) }), tabs: [{ id: 'hoTab', view: 'handover' }], routes: [get(/^\/api\/handover(?:\/[^/]+)*$/), post(/^\/api\/handover(?:\/[^/]+)*$/)],
      // Δ 2026-12-24 (T-0247): the engine that the CLI opens too, from the same files; opened only when on, given to the local listener only.
      async start() { const handover = await (await import('../handover-run.mjs')).openFromEnv(); return { stop: () => handover?.end?.(), status: fine, part: { handover, triesFile: handover?.triesFile ?? null } }; } }),
    row('reports', 'Reports', 'Report pages that a runner keeps fresh', { legacy: () => ({ on: true }), tabs: [{ id: 'repTab', view: 'reports' }], routes: [get(/^\/api\/reports$/), post(/^\/api\/reports\/switch$/)],
      start: ({ inboxDir }) => ({ stop() {}, status: fine, part: { reportsFile: join(inboxDir, REPORTS_FILE) } }) }),
    row('notify', 'Notify', 'One message when a ticket waits for the owner', { instances: 'many', legacy: () => ({ on: true }), start: ({ connectors }) => ({ stop() {}, status: fine, part: { notify: openNotify({ connectors }) } }) }),
    // Δ 2026-12-19 (T-0143): the inbox door, on the public listener only; config.inbox.tokenHashes holds sha256 hex, never a token.
    row('machines', 'Other machines', 'Agents of a machine that this desk cannot reach', { legacy: (config) => ({ on: Object.keys(config.inbox?.tokenHashes ?? {}).length > 0 }), routes: [post(/^\/api\/inbox\/[^/]*$/)],
      start: ({ config, inboxDir, site }) => ({ stop() {}, status: fine, part: { inbox: openInbox({ dir: inboxDir, hashes: config.inbox?.tokenHashes ?? {}, local: site.machine.id, perMinute: Number(config.inbox?.perMinute) > 0 ? Number(config.inbox.perMinute) : 6 }) } }) }),
    row('deploy', 'Deploy', 'Where each change is on its way to the server', { legacy: () => ({ on: true }), tabs: [{ id: 'depTab', view: 'deploy' }], routes: [get(/^\/api\/pipeline$/)],
      start: ({ config, dataDir, home }) => ({ stop() {}, status: fine, part: { pipeline: openPipeline({ config, file: process.env.DESK_PIPELINE ?? null, dataDir, home }) } }) }), // Δ 2026-12-16 (T-0072): the loop's state file
    row('server', 'Servers', 'The machines that your repos are deployed to', { instances: 'many', legacy: (config) => ({ on: Array.isArray(config.branches?.repos) && config.branches.repos.some((r) => r?.deploy?.kind === 'ssh') }) }),
    // The second listener opens at the start of the desk only, when this one is on (server.mjs).
    row('public', 'Public address', 'A second door with sign-in, for a tunnel or a proxy', { instances: 'many', live: false, legacy: (config) => ({ on: Boolean(config.public) }),
      start({ fresh, kindOf }) { if (fresh && !kindOf) throw byWords('turn the sign-in on first', 'Set signIn.enabled to true in config.json, then start the desk again'); return { stop() {}, status: fine }; } }),
    row('signin', 'Sign-in', 'Who may open this desk', { fixed: true, start: ({ kindOf }) => ({ stop() {}, status: () => ({ ok: true, note: kindOf ? 'on' : 'off on this computer' }) }) }),
  ];
}

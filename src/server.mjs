// HTTP API and board page. Thin on purpose: every rule lives in store.mjs.
import { StringDecoder } from 'node:string_decoder';
import { createServer } from 'node:http';
import { hostname } from 'node:os';
import { readFile } from 'node:fs/promises';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { DeskError, STATUSES, MOVES, openStore, isPerson, withTransitions } from './store.mjs';
import { testingSummary, stuckOf } from './test-loop.mjs'; // Delta 2026-12-29 (T-0391)
import { onlyOf, openAccounts } from './accounts.mjs';
import { accountsRoute } from './accounts-api.mjs';
import { openRestarter, realExec } from './sessions.mjs';
import { openAccess, httpsJson } from './access.mjs'; // Δ 2026-12-13 (T-0128): Cloudflare Access gate
import { openPrompts } from './prompts.mjs'; // Δ 2026-12-13 (T-0128): prompts from the page
import { createActivityReader, inlineReader } from './activity-reader.mjs'; // Δ 2026-12-22 (T-0215): the session logs are read in a worker
import { isPage, loginFor, safeNext } from '../public/address.js'; // Delta 2026-12-29 (T-0326): the closed list of page addresses, one copy for page and server
import { startLoopLag } from './loop-lag.mjs';
import { note, step } from './stop-marks.mjs'; // Δ 2026-12-24 (T-0245): names the steps for the loop-lag line; log only
import { openPasscodes, openSessions } from './auth.mjs';
import { flowRefresher, flowRoute, openFlowCache } from './flowapi.mjs';
import { leanTicket } from './board-lean.mjs'; // Delta 2026-12-29 (T-0328): no pictures on the board
import { collect, inboxMachines, listAgents } from './collector.mjs';
import { DatabaseSync } from 'node:sqlite';
import { openPipeline } from './pipeline.mjs'; // Δ 2026-12-16 (T-0072): deploy graph state
import { existsSync } from 'node:fs';
import { createUsage, dockerPsql, usageIntervalMs } from './usage.mjs';
import { openCi } from './ci.mjs'; // T-0112: the CI tab
import { ciCaller, ciRoute, writeCi } from './ciapi.mjs';
import { systemRoute, openSystem, createPending } from './system-api.mjs'; // Δ 2026-12-13 (T-0122): System tab API; Δ 2026-12-21 (T-0158): Pending strip
import { etagFor, tagOf, unchanged, writeAnswer, writeAnswerLater } from './compress.mjs';
import { chainFlowRoute, openDeskChainFlow } from './chainflow-api.mjs'; // Δ 2026-12-12 (T-0119): chain flow switch API
import { INBOX_PATH, openInbox } from './inbox-api.mjs'; // Δ 2026-12-19 (T-0143): the inbox door for machines the desk cannot reach
import { checkEmails, checkClosers } from './config.mjs'; // Δ 2026-12-21 (T-0193): the email map check at start
import { BRANCH_PATHS, branchesRoute } from './branches-api.mjs'; // Δ 2026-12-22 (T-0208): the Branches page API
import { REPORTS_FILE, reportsAnswer, reportsSwitch } from './reports.mjs'; // Δ 2026-12-22 (T-0205): the Reports tab
import { shotSettings } from './branch-shots.mjs'; // Δ 2026-12-22 (T-0208): its screenshots
import { ticketShot } from './ticket-shots.mjs'; // Delta 2026-12-29 (T-0324): the pictures a ticket lists
import { paneTakesKeys } from './chat-pane.mjs'; // Δ 2026-12-22 (T-0210): asked before the Prompts tab types
import { configReader, openAutoMove } from './auto-move.mjs'; // Δ 2026-12-22 (T-0214): the Board follows the running agents
import { EVENTS_PATH, RUN_PATH, branchEventsRoute, branchRunRoute, openBranchEvents } from './branch-events.mjs'; // Δ 2026-12-22 (T-0208): what happened on one branch
import { refName } from './branch-stages.mjs'; // Delta 2026-12-24 (T-0240): with isBase, the base names of the config
import { isBase } from '../public/branch-about.js';
import { repoOfCwd } from './repos.mjs';
import { handoverRoute } from './handover-api.mjs'; // Δ 2026-12-24 (T-0247)
import { openDoor } from './handover-door.mjs'; // Δ 2026-12-25 (T-0247)
import { openHolds } from './handover-holds.mjs';
import { openLayouts, originCheck } from './layout-api.mjs'; // Δ 2026-12-22 (T-0218): each person's window sizes
import { namedPage, signInParts } from './signin.mjs'; // Δ 2026-12-25 (T-0269): sign-in on both addresses; off unless config.signIn.enabled is true
import { openMyTime } from './time-api.mjs'; // T-0429: the owner's own time
import { HTTP_NEW } from './time-contract.mjs';
import { guestSee } from './guest-view.mjs'; // Delta 2026-12-25 (T-0256): the one door for what a guest gets
import { ghSyncAnswer, startGhSync } from './gh-sync-start.mjs'; // T-0406
import { openViewProjects } from './view-projects.mjs'; // 2027-01-01 (T-0269)
import { setTeamNames } from './flow-chain.mjs'; // D24 (T-0405)
import { foldersOf, openConnectors, keyDirOf, secretRun } from './connectors.mjs'; // 2027-01-01 (T-0425): Settings > Connectors
import { CONNECTORS_PAGE, connectorsHere, openConnectorsDoor } from './connectors-api.mjs';
import { overlay, siteOf } from './connectors-contract.mjs';
import { findGh, makeRun } from './branch-read.mjs';
import { openNotify } from './notify.mjs';
import { boardConfig } from './board-config.mjs'; // Delta 2026-12-25 (T-0194): the config keys the board answer may send

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
// The board page's own files, by name only: nothing else under public/ (or outside it) is ever served.
const ASSETS = { '/filters.js': 'text/javascript', '/overlay.js': 'text/javascript', '/panel.js': 'text/javascript', '/board.css': 'text/css',
  '/dual.js': 'text/javascript', '/dual.css': 'text/css', '/flow.js': 'text/javascript', '/flow.css': 'text/css', '/activity.js': 'text/javascript', '/flowexport.js': 'text/javascript', '/cards.js': 'text/javascript', '/accounts.js': 'text/javascript', '/usage.js': 'text/javascript', '/usage.css': 'text/css',
  '/condget.js': 'text/javascript', // Δ 2026-12-06 (T-0099): the page's conditional GET
  '/flowpick.js': 'text/javascript' }; // T-0043: the Activity card's pure pick helpers, re-exported by flow.js
const HTTP_FOR = { bad_query: 400, bad_host: 403, unknown_user: 403, owner_only: 403, agent_only: 403, not_found: 404, bad_key: 404, no_account: 404, no_login: 404 }; // every other rule refusal is a 409
// T-0112 (CI tab): its four page files and its one refusal, as statements of their own so the branches that rewrite
// the ASSETS and HTTP_FOR entries above (T-0040, T-0043 r2, T-0099, T-0113) merge without touching these.
Object.assign(ASSETS, { '/tabs.js': 'text/javascript', '/ci.js': 'text/javascript', '/ci-log.js': 'text/javascript', '/ci-list.js': 'text/javascript', '/ci.css': 'text/css' });
Object.assign(ASSETS, { '/clock.js': 'text/javascript' }); // Delta 2026-12-29 (T-0328): the one refresh clock of the page
Object.assign(ASSETS, { '/board-card.js': 'text/javascript', '/board-move.js': 'text/javascript' }); // Delta 2026-12-30 (T-0396): the roomy card and the slide of a card
Object.assign(HTTP_FOR, { local_only: 403 });
// The CI tab is opt in per board: only `"ci": { "enabled": true }` in its own config turns it on (plan D1b).
export const ciEnabled = (config) => config?.ci?.enabled === true;
Object.assign(ASSETS, { '/prompt.js': 'text/javascript', '/prompt.css': 'text/css' }); // Δ 2026-12-13 (T-0128): the Prompts tab
Object.assign(HTTP_FOR, { prompt_off: 404, bad_origin: 403, bad_text: 400, bad_target: 400, too_long: 413, rate_limited: 429, bad_passcode: 401 }); // Δ 2026-12-13 (T-0128)
Object.assign(ASSETS, { '/chainflow.js': 'text/javascript', '/flowswitch.js': 'text/javascript', '/chainflow.css': 'text/css', '/flowswitch.css': 'text/css' }); // Δ 2026-12-12 (T-0119): new page files
Object.assign(ASSETS, { '/flowshapes.js': 'text/javascript', '/flowshapes.css': 'text/css', '/LUCIDE-LICENSE.txt': 'text/plain' }); // Δ 2026-12-13 (T-0121): step shape catalog
Object.assign(ASSETS, { '/favicon.svg': 'image/svg+xml', '/favicon.ico': 'image/x-icon', '/apple-touch-icon.png': 'image/png' }); // Δ 2026-12-15 (T-0136): tab icon
Object.assign(ASSETS, { '/deploy.js': 'text/javascript', '/deploy.css': 'text/css' }); // Δ 2026-12-16 (T-0072): deployment architecture segment

Object.assign(ASSETS, { '/system.js': 'text/javascript', '/system.css': 'text/css', '/tabs.js': 'text/javascript' }); // Δ 2026-12-13 (T-0122): System tab and tab strip files
Object.assign(ASSETS, { '/sysusage.js': 'text/javascript', '/sysusage.css': 'text/css' }); // Δ 2026-12-21 (T-0158): Claude usage and top token panel (slice S3)
Object.assign(ASSETS, { '/limits.js': 'text/javascript', '/limits.css': 'text/css' }); // Δ 2026-12-24 (T-0248): the Limits card
Object.assign(ASSETS, { '/grid.css': 'text/css' }); // Δ 2026-12-16 (T-0140): the shared background grid
Object.assign(ASSETS, { '/theme.css': 'text/css', '/ui.css': 'text/css', '/ui-views.css': 'text/css', '/shell.js': 'text/javascript', '/panes.js': 'text/javascript', '/tables.js': 'text/javascript' }); // Δ 2026-12-13 (T-0120): redesign files
Object.assign(ASSETS, { '/branches.js': 'text/javascript', '/branches.css': 'text/css' }); // Δ 2026-12-22 (T-0208): the Branches page files
Object.assign(ASSETS, { '/branch-dial.js': 'text/javascript', '/branch-dial.css': 'text/css' }); // Δ 2026-12-22 (T-0208): the Branches dial
Object.assign(ASSETS, { '/branch-rings.js': 'text/javascript', '/branch-origin.js': 'text/javascript' }); // Δ 2026-12-24 (T-0235): the rings of the turned dial
Object.assign(ASSETS, { '/branch-tags.js': 'text/javascript', '/branch-tags.css': 'text/css', '/branch-detail.js': 'text/javascript', '/branch-detail.css': 'text/css' }); // Δ 2026-12-22 (T-0208): the project tags and the branch details
Object.assign(ASSETS, { '/branch-zoom.js': 'text/javascript', '/branch-zoom.css': 'text/css', '/branch-cats.js': 'text/javascript', '/branch-cats.css': 'text/css' }); // Δ 2026-12-22 (T-0208): zoom and pan, and the category chips
Object.assign(ASSETS, { '/branch-legend.js': 'text/javascript' }); // Δ 2026-12-22 (T-0208): the legend inside the dial
Object.assign(ASSETS, { '/branch-legend.css': 'text/css' });
Object.assign(ASSETS, { '/branch-graph.js': 'text/javascript', '/branch-graph.css': 'text/css' }); // Δ 2026-12-22 (T-0208): the branch as a git graph
Object.assign(ASSETS, { '/branch-progress.js': 'text/javascript', '/branch-lanes.js': 'text/javascript', '/branch-lanes.css': 'text/css' }); // Δ 2026-12-22 (T-0208 round 9): how far a branch is, and the Stages view
Object.assign(ASSETS, { '/reports.js': 'text/javascript', '/reports.css': 'text/css' }); // Δ 2026-12-22 (T-0205): the Reports tab files
Object.assign(ASSETS, { '/branch-about.js': 'text/javascript', '/branch-about.css': 'text/css' }); // Delta 2026-12-24 (T-0240): the card of a branch name
// Δ 2026-12-22 (T-0208): the Branches tab is opt in per board: only `"branches": { "enabled": true }` turns the reader on.
export const branchesEnabled = (config) => config?.branches?.enabled === true;
// Δ 2026-12-22 (T-0210): the chat panel of the Branches page: its page files and its refusals. Opt in: `"chat": { "enabled": true }`.
Object.assign(ASSETS, { '/chat.js': 'text/javascript', '/chat-md.js': 'text/javascript', '/chat.css': 'text/css' });
Object.assign(HTTP_FOR, { chat_off: 404, person_only: 403, locked: 429, day_limit: 429, queue_full: 429, send_off: 409, not_proven: 409, not_running: 409, not_busy: 409, not_queued: 409, marked_text: 400 });
Object.assign(HTTP_FOR, { bad_layout: 400 }); // Δ 2026-12-22 (T-0218)
Object.assign(ASSETS, { '/docs.js': 'text/javascript', '/docs-panel.js': 'text/javascript', '/docs-menu.js': 'text/javascript', '/docs-map-place.js': 'text/javascript', '/docs-box.js': 'text/javascript', '/docs-flow.js': 'text/javascript', '/docs-flow-layout.js': 'text/javascript', '/docs.css': 'text/css', '/docs-box.css': 'text/css', '/docs-flow.css': 'text/css' }); // Δ 2026-12-24 (T-0241): the Docs tab files; Delta 2026-12-25 (T-0251): the box drawer, the placement and the menu in place of docs-map*
Object.assign(ASSETS, { '/docs-graphs.js': 'text/javascript', '/docs-graphs-layout.js': 'text/javascript', '/docs-graphs.css': 'text/css' }); // Δ 2026-12-25 (T-0252): the diagrams of the Docs tab
Object.assign(ASSETS, { '/docs-tree.js': 'text/javascript', '/docs-md.js': 'text/javascript', '/docs-chart.js': 'text/javascript', '/docs-persona.js': 'text/javascript', '/docs-file.js': 'text/javascript', '/docs-edit.js': 'text/javascript', '/docs-tree.css': 'text/css' }); // D23 (T-0404): the Atlas tree
Object.assign(ASSETS, { '/close-many.js': 'text/javascript', '/close-many.css': 'text/css', '/view-projects.js': 'text/javascript' }); // 2027-01-01 (T-0393, T-0269)
Object.assign(ASSETS, { '/gh-sync.js': 'text/javascript', '/gh-sync.css': 'text/css' }); // T-0406: the GitHub board sync
Object.assign(HTTP_FOR, { bad_name: 400 }); // D24 (T-0405)
Object.assign(HTTP_FOR, { docs_off: 404, docs_busy: 429, docs_slow: 503, not_saved: 500 }); // Δ 2026-12-24 (T-0241)
Object.assign(ASSETS, { '/address.js': 'text/javascript' }); // Delta 2026-12-29 (T-0326): the list of page addresses
Object.assign(ASSETS, { '/handover.js': 'text/javascript', '/handover-now.js': 'text/javascript', '/handover.css': 'text/css' }); // Δ 2026-12-24 (T-0247): the Handover tab
Object.assign(HTTP_FOR, { bad_request: 400, no_run: 404 }); // Δ 2026-12-24 (T-0247)
// Δ 2026-12-25 (T-0269): the refusals of the sign-in (its rules are in signin.mjs and signin-roles.mjs) and the page file that hides what a view user may not use.
Object.assign(HTTP_FOR, { not_signed_in: 401, bad_token: 401, view_only: 403, agent_scope: 403, no_rule: 403, passcodes_unreadable: 503 });
Object.assign(ASSETS, { '/viewer.js': 'text/javascript' });
Object.assign(ASSETS, { '/connectors.js': 'text/javascript', '/connectors.css': 'text/css' }); // 2027-01-01 (T-0425)
Object.assign(ASSETS, { '/my-time.js': 'text/javascript', '/my-time.css': 'text/css' }); Object.assign(HTTP_FOR, HTTP_NEW); // T-0429
// Δ 2026-12-24 (T-0247): the Handover tab is opt in: only `"handover": { "enabled": true }` opens its engine.
export const handoverEnabled = (config) => config?.handover?.enabled === true;

// Δ 2026-12-25 (T-0247): the accounts, or, when their folder cannot be read, a stand-in: the desk starts all the same, each call says what is
// wrong and looks again, so no restart is needed once the folder is right.
export function accountsOrWords(open, { dir, log = console.error }) {
  let real = null; const words = (e) => `the accounts folder cannot be read (${e.code}): ${dir}`;
  try { return open(); } catch (e) { if (typeof e?.code !== 'string' || !e.syscall) throw e; log(`Dev Desk runs without the accounts: ${words(e)}`); }
  return new Proxy({}, { get: (_, key) => (typeof key !== 'string' || key === 'then' ? undefined : (...args) => {
    try { real ??= open(); } catch (e) { throw new DeskError('accounts_unreadable', words(e), 'Make it a folder that this user can read and write (mode 700), then open this page again.'); }
    return real[key](...args);
  }) });
}
// Δ 2026-12-25 (T-0258): a stop removes the folders of waiting sign-ins, then the desk ends by the same signal, as before.
// opened() is asked at that moment: the accounts can be opened later than this, or never (null). A signal that was ignored at the
// start gets no handler, which would end the desk; Node itself sets SIGHUP, SIGINT and SIGTERM back to default when it starts.
const ignoredAtStart = (n) => { try { return Boolean((BigInt(`0x${/^SigIgn:\s*([0-9a-f]+)/m.exec(readFileSync('/proc/self/status', 'utf8'))[1]}`) >> BigInt(n - 1)) & 1n); } catch { return false; } };
export function stopBySignal(opened, { proc = process, log = console.log, ignored = ignoredAtStart } = {}) {
  for (const [signal, n] of [['SIGHUP', 1], ['SIGINT', 2], ['SIGTERM', 15]]) if (!ignored(n)) proc.on(signal, function onSignal() {
    // The handler stays on until the clean-up is over (it has a deadline): a second signal must not end the desk half-way.
    try { opened()?.stopLogins(); } catch { log('Dev Desk could not remove the sign-in folders at its stop'); } finally { proc.off(signal, onSignal); proc.kill(proc.pid, signal); }
  });
}
// Δ 2026-12-24 (T-0241): the Docs tab is opt in. Any value but false loads the module, whose check then stops the start on a bad one.
export const docsEnabled = (config) => (config?.docs?.enabled ?? false) !== false;
// Δ 2026-12-24 (T-0241): the local listener trusts x-desk-user, so the docs are open only where no other machine can connect.
const LOOPBACK = new Set(['127.0.0.1', '::1', 'localhost']);
// A tunnel or proxy on this machine connects from 127.0.0.1 and may rewrite Host; these headers say that the request came from elsewhere.
const RELAYED = ['cf-connecting-ip', 'cf-ray', 'x-forwarded-for', 'x-forwarded-host', 'x-real-ip', 'via', 'forwarded'];
export const chatEnabled = (config) => config?.chat?.enabled === true && branchesEnabled(config);
// Δ 2026-12-24 (T-0248): the usage-limit process. Off unless config.limits.on is exactly true; off = src/limits.mjs is never loaded.
export async function limitsFromConfig(config, { example = {}, home = process.env.HOME ?? '', accounts = null, restarter = null, claudeUsage = null, store = null, held = null, exec = realExec, load = () => import('./limits.mjs') } = {}) {
  if (config?.limits?.on !== true) return null;
  const c = { ...(example?.limits ?? {}), ...config.limits }; const n = config.system?.name;
  return (await load()).createLimits({ dir: typeof c.dir === 'string' && c.dir ? c.dir : '~/.claude/limit-stops', exec, restarter, accounts, home, scanMs: c.scanMs, ...(held ? { held } : {}),
    machine: (typeof n === 'string' && /^[A-Za-z0-9 -]{1,30}$/.test(n) ? n : 'Desk').replaceAll(' ', '-'), usageView: () => claudeUsage?.view?.() ?? null, // the usage row's machine name
    tickets: () => store?.list() ?? [], setTicket: store ? (key, patch, who) => store.update(key, patch, who) : null });
}

// Δ 2026-12-22 (T-0214): what runs after each collection: the auto-move round, then, while a ticket in building or review has
// a branch of its own, one Branches read at most every lookMs (its merges count on the next round). Nothing here throws.
const SHARED_BRANCH = /^(main|master|dev|develop|trunk|HEAD)$/; // the collector's list: such a branch belongs to no one ticket
export function autoMoveStep({ autoMove, branches = null, tickets, lookMs = 600000, now = Date.now, log = console.error }) {
  let lookedAt = -Infinity; const said = new Set();
  const say = (e) => { const m = `auto-move: ${e?.message ?? e}`; if (!said.has(m)) { said.add(m); log(m); } };
  const own = (t) => (t.status === 'building' || t.status === 'review') && t.branch && !SHARED_BRANCH.test(t.branch);
  return () => {
    try { step('auto-move', () => autoMove.round()); } catch (e) { say(e); }
    try {
      if (!branches?.look || autoMove.status?.().mode === 'off' || now() - lookedAt < lookMs || !tickets().some(own)) return;
      lookedAt = now(); Promise.resolve(branches.look()).catch(say);
    } catch (e) { say(e); }
  };
}

// Its one kept value (when the mode first became on) in a small file of the board's own data folder.
export function fileState(file) {
  let kept = {}; try { const v = JSON.parse(readFileSync(file, 'utf8')); if (v && typeof v === 'object' && !Array.isArray(v)) kept = v; } catch { /* no file yet, or not readable: start empty */ }
  return { get: (key) => kept[key], set: (key, value) => { kept = { ...kept, [key]: value }; writeFileSync(`${file}.tmp`, JSON.stringify(kept), { mode: 0o600 }); renameSync(`${file}.tmp`, file); } };
}

// publicMode: the listener the internet can reach. It ignores the x-desk-user header and needs a signed-in person.
// Δ 2026-12-21 (T-0158 fix r1): the Claude usage switch, out of the run-as-main block so a test holds it. On only when
// config.system.claudeUsage is exactly true; off = null and claude-usage.mjs is never loaded. Label = system.name, else
// the word Desk (never a host name; cleanAccounts drops any other label).
export async function usageFromConfig(config = {}, { example = {}, flow = {}, activityDir = null, flowDb = null, system = null, topSource = null, topStatus = null, load = () => import('./claude-usage.mjs'), fetch = globalThis.fetch, home = process.env.HOME ?? '' } = {}) {
  if (config?.system?.claudeUsage !== true) return null;
  const sysCfg = { ...(example?.system ?? {}), ...config.system };
  const label = typeof config.system.name === 'string' && /^[A-Za-z0-9 -]{1,30}$/.test(config.system.name) ? config.system.name : 'Desk';
  return (await load()).createClaudeUsage({
    credentialsFile: flow?.credentialsFile, label, machine: label.replaceAll(' ', '-'), refreshMs: sysCfg.refreshMs, usageMs: sysCfg.usageMs, limitPct: sysCfg.usageLimitPct, usageUrl: sysCfg.usageUrl,
    activityDir, repos: foldersOf(config.repos, home), flowDb, relayMeterFile: sysCfg.relayMeterFile ?? null, fetch, remoteAccounts: () => system?.accounts?.() ?? [], topSource, topStatus });
}

// Names of the config's base branches that a page does not know by itself (public/branch-about.js isBase). A guest gets those of open projects only.
export const basesOf = (config, guest = false) => [...new Set((Array.isArray(config?.branches?.repos) ? config.branches.repos : []).filter((r) => r && (!guest || r.private === false))
  .flatMap((r) => [r.dev, r.main].filter((x) => typeof x === 'string' && x).map((x) => refName(x, r.remote))))].filter((x) => !isBase(x));

// Delta 2026-12-24 (T-0240): a session's repo is the name of its folder; project = the checkout that folder belongs to, null when it is gone. For the newest
// sessions only: the page shows 15, and each new folder is a look at the disk.
const withProjects = (a) => (Array.isArray(a?.sessions) ? { ...a, sessions: a.sessions.map((s, i) => (i < 40 ? { ...s, project: repoOfCwd(s.cwd) } : s)) } : a);

let toldInline = false; // one line per process
export function createDeskServer(store, { accounts = null, activityDir = null, publicDir = join(ROOT, 'public'), publicMode = false, passcodes = null, secureCookie = false, sessionHours = 12, activityRepos = null, flow = null, restarter = null, usage = null, system = null, access = null, prompts = null } = {}) {
  // Δ 2026-12-12 (owner: public URL, grill Q6 "7 days"): one length for the session and its cookie, from config.
  const hours = Number(sessionHours) > 0 ? Number(sessionHours) : 12;
  // A session lives while its person may still sign in and their passcode is the one it started under.
  const ci = arguments[1]?.ci ?? null; // T-0112: openCi(...) or null (CI tab off); read here so the signature line stays as other branches edit it
  const inbox = arguments[1]?.inbox ?? null; // Δ 2026-12-19 (T-0143): openInbox(...) or null (door off); public listener only
  const claudeUsage = arguments[1]?.claudeUsage ?? null; // Δ 2026-12-21 (T-0158): createClaudeUsage(...) or null (usage route answers off)
  const viewProjects = arguments[1]?.viewProjects ?? null; // 2027-01-01 (T-0269): openViewProjects(...) or null (nothing is ticked)
  viewProjects?.serve(store.config);
  // Δ 2026-12-22 (T-0208): openBranches(...) or null (Branches tab off). 2027-01-01 (T-0425): asked at each request, for a new Repo connector brings a new reader.
  const branchesHold = arguments[1]?.branchesHold ?? { now: () => ({ branches: arguments[1]?.branches ?? null }) };
  const connectorsDoor = arguments[1]?.connectors ?? null, connectorsHereNow = connectorsHere(store.config, { publicMode }); // 2027-01-01 (T-0425): openConnectorsDoor(...) or null
  const notify = arguments[1]?.notify ?? null; // 2027-01-01 (T-0425): openNotify(...) or null
  const chat = arguments[1]?.chat ?? null; // Δ 2026-12-22 (T-0210): openChat(...) or null (chat off)
  // Δ 2026-12-24 (T-0241): openDocs(...) or null (off). The public listener, and a local one whose host is not loopback, never hold it, whatever they are given: they only know that it is there.
  const docs = publicMode || !LOOPBACK.has(store.config.host ?? '127.0.0.1') ? null : arguments[1]?.docs ?? null;
  // Δ 2026-12-24 (T-0247): openHandover(...) or null. Never held by the public listener or on a host that is not loopback; those, and a relayed request, get 404.
  const handover = publicMode || !LOOPBACK.has(store.config.host ?? '127.0.0.1') ? null : arguments[1]?.handover ?? null;
  const handoverHere = (req) => Boolean(handover) && LOOPBACK.has(req.socket.server?.address()?.address) && !RELAYED.some((h) => h in req.headers);
  // Δ 2026-12-25 (T-0247): the passcode gate of a real run; the shell counts its wrong tries in the same file.
  const handoverDoor = handover ? arguments[1]?.door ?? openDoor({ passcodes, owners: store.config.owners, file: arguments[1]?.triesFile ?? null }) : null;
  const held = arguments[1]?.held ?? null; // Δ 2026-12-25 (T-0247): held() -> the id of the handover run that holds the accounts, or null; on both listeners, for both change the same sign-in
  const docsThere = arguments[1]?.docsThere === true || Boolean(arguments[1]?.docs);
  const layouts = arguments[1]?.layouts ?? null; // Δ 2026-12-22 (T-0218): openLayouts(...) or null (sizes are not kept)
  const myTime = arguments[1]?.myTime ?? null; // T-0429: openMyTime(...) or null (off)
  const autoMove = arguments[1]?.autoMove ?? null; // Δ 2026-12-22 (T-0214): openAutoMove(...) or null (off)
  const ticketShots = shotSettings(store.config.tickets?.shots, { home: process.env.HOME, warn: (m) => console.warn(m.replace('branches.', 'tickets.')) }); // Delta 2026-12-29 (T-0324): no root = off
  // Δ 2026-12-22 (T-0208): the reader with its shots and events of this listener, made again only when the reader is another one.
  let branchesPart = null; const branchesNow = () => { const { branches } = branchesHold.now(); if (!branchesPart || branchesPart.branches !== branches) branchesPart = { branches, shots: branches ? shotSettings(store.config.branches?.shots, { home: process.env.HOME }) : null, events: branches ? openBranchEvents({ branches, config: store.config }) : null }; return branchesPart; };
  branchesNow(); // at the start, as before
  const reportsFile = arguments[1]?.reportsFile ?? (flow?.inboxDir ? join(flow.inboxDir, REPORTS_FILE) : null); // Δ 2026-12-22 (T-0205): read only, never written here
  const fromOwnPage = originCheck(store.config); // Δ 2026-12-22 (T-0171 review r2)
  const ghSync = arguments[1]?.ghSync ?? null; // T-0406: null = off
  const limits = arguments[1]?.limits ?? null; // Δ 2026-12-24 (T-0248): createLimits(...) or null (off: GET { off: true }, POST 404)
  const pipeline = openPipeline({ config: store.config, file: arguments[1]?.pipelineFile ?? process.env.DESK_PIPELINE ?? null, dataDir: arguments[1]?.dataDir ?? null, home: process.env.HOME }), pipelineFile = pipeline.file; // Δ 2026-12-16 (T-0072): the loop's state file
  // Δ 2026-12-25 (T-0269): signIn = the sign-in of this listener, or null: off, and every line below runs as before. On, the sessions are its own, kept on disk.
  const signIn = arguments[1]?.signIn ?? null;
  const sessions = signIn ? signIn.sessions : openSessions({ ttlMs: hours * 3600_000, stampOf: (u) => (passcodes && isPerson(store.config, u) ? passcodes.stamp(u) : null) });
  // The Set-Cookie of the public sign-in (a token) and sign-out (null): the sign-in's own lines when it is on, else the one line of before.
  const publicCookie = (token) => (signIn ? sessions.cookies(token, { secure: secureCookie })
    : token ? `desk_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${Math.round(hours * 3600)}${secureCookie ? '; Secure' : ''}` : 'desk_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
  // The local listener believes x-desk-user, so it answers only requests addressed to this machine by name.
  // A page elsewhere that rebinds its own name to 127.0.0.1 still sends its own Host and Origin, and is refused.
  const extra = store.config.allowedHosts ?? [];
  const withPort = (h) => /^[^:]+:\d+$/.test(h) || /\]:\d+$/.test(h);
  if (!Array.isArray(extra) || !extra.every((h) => typeof h === 'string' && h && !withPort(h)))
    throw new Error('config.allowedHosts must be a list of host names without ports, for example ["devbox"]');
  const hostName = (h) => /^(\[[^\]]*\]|[^:]*)(?::\d+)?$/.exec(String(h ?? '').toLowerCase())?.[1] ?? '';
  const asHost = (h) => { const s = String(h).toLowerCase(); return s.includes(':') && !s.startsWith('[') ? `[${s}]` : s; }; // config names, written as a Host header would
  const LOCAL = new Set(['127.0.0.1', 'localhost', '::1', store.config.host, ...extra]
    .filter((h) => h && h !== '0.0.0.0' && h !== '::').map(asHost));
  const addressedHere = (req) => {
    if (!LOCAL.has(hostName(req.headers.host))) return false;
    const origin = req.headers.origin; if (origin === undefined) return true; // the desk command sends none
    try { return LOCAL.has(hostName(new URL(origin).host)); } catch { return false; }
  };
  // Each board's own name (config.title) replaces the default one on the sign-in page.
  const named = (html) => namedPage(html, store.config);
  const withTickets = (f) => ({ ...f, tickets: () => flowTickets(store, store.kept()) });
  // Δ 2026-12-22 (T-0215): the last finished result, never a scan inside a request. start() hands one worker reader to both
  // listeners; the inline one is for a server made without it (tests). No result yet = null sums and reading (or failed), never 0.
  if (activityDir && !arguments[1]?.activityReader && !toldInline) { toldInline = true; console.error('activity: no activityReader given, the session logs are read inside each request'); }
  const reader = arguments[1]?.activityReader ?? (activityDir ? inlineReader({ dir: activityDir, repos: activityRepos }) : null);
  const activity = () => {
    if (!reader) return NO_ACTIVITY;
    const a = reader.activity();
    const { stale, at, failed } = reader.status();
    if (!a) return { reading: true, ...(failed ? { failed: true } : {}), summary: null, sessions: [], byBranch: {} };
    return stale ? { ...a, stale: true, at } : a; // the kept result of before the restart, and its time
  };
  const NO_ACTIVITY = { summary: { sessions: 0, agentsRunning: 0, byRepo: {}, byModel: {}, cacheRead: 0, total: 0 }, sessions: [], byBranch: {} };
  const ownerOnly = (who) => { if (!store.config.owners.includes(who)) throw new DeskError('owner_only', 'only an owner manages accounts'); };
  const knownUser = (who) => { if (!store.config.users.includes(who)) throw new DeskError('unknown_user', `unknown user: ${who}`); };
  // Δ 2026-12-06 (T-0099): gzip when accepted; a polled read carries an ETag and answers 304 with no body when the page's
  // if-none-match still names it. no-store stays: nothing lands in the browser's disk cache.
  // Delta 2026-12-26 (T-0256): the folders and the machines that this desk knows beside its config; asked for a guest only, when a text needs it.
  const place = () => ({ folders: [process.env.HOME, ROOT, activityDir, flow?.inboxDir, pipelineFile, reportsFile, store.config.pauseDir ? dirname(store.config.pauseDir) : null],
    machines: [hostname(), ...(flow?.inboxDir ? inboxMachines(flow.inboxDir).map((m) => m.name) : [])] });
  const pathOf = (req) => new URL(req.url, 'http://desk').pathname;
  const send = (res, status, body) => step('send', () => {
    if (res.deskSee?.guest) ({ status, body } = res.deskSee.answer(res.req.method, pathOf(res.req), status, body)); // Delta 2026-12-25 (T-0256): before the ETag, so it is of the guest's own body
    const etag = etagFor(res.req, status, body);
    if (etag && unchanged(res.req, etag)) { res.writeHead(304, { etag, 'cache-control': 'no-store', vary: 'accept-encoding' }); return res.end(); }
    return writeAnswer(res.req, res, status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...(etag ? { etag } : {}) }, JSON.stringify(body));
  });
  // Δ 2026-12-24 (T-0237): send() for the long Flow answers: a turn of the loop between build, hash, stringify and gzip. The body is
  // made and frozen before the first turn, so an edit in between is in the next answer; the kept tag of a known answer costs no hash.
  const turn = () => new Promise((r) => setImmediate(r));
  // Delta 2026-12-29 (T-0328): wrap (or null) puts the round round a list, last of all and before the tag.
  const sendFlow = async (res, cache, body, wrap = null) => {
    if (res.deskSee?.guest) { // Delta 2026-12-25 (T-0256): filtered, scrubbed and hashed at each poll (the kept tag is of the owner's body), with a turn between the steps
      const see = res.deskSee; await turn(); /* body is the very object of flowRoute: what the filter needs hangs on it */ const g = step('guest flow', () => see.pass(res.req.method, pathOf(res.req), 200, body)); if (g.status !== 200) return send(res, g.status, g.body);
      await turn(); body = step('guest scrub', () => see.scrub(g.body));
    }
    if (wrap) body = wrap(body);
    await turn(); const etag = cache.tag(res.req, body), head = { 'cache-control': 'no-store', ...(etag ? { etag } : {}) };
    if (etag && unchanged(res.req, etag)) { res.writeHead(304, { ...head, vary: 'accept-encoding' }); return res.end(); }
    await turn(); const text = JSON.stringify(body); await turn();
    return writeAnswerLater(res.req, res, 200, { 'content-type': 'application/json; charset=utf-8', ...head }, text);
  };
  // Delta 2026-12-29 (T-0237): the board in turns too: tickets with pictures in their fields made it 5 MB, and send() held the desk 155 to 190 ms a minute.
  const sendBoard = async (res, body) => {
    if (res.deskSee?.guest) { const g = step('guest board', () => res.deskSee.answer(res.req.method, pathOf(res.req), 200, body)); if (g.status !== 200) return send(res, g.status, g.body); body = g.body; }
    await turn(); const text = step('board text', () => JSON.stringify(body)); await turn(); const etag = step('board tag', () => tagOf(text)), head = { etag, 'cache-control': 'no-store' };
    if (unchanged(res.req, etag)) { res.writeHead(304, { ...head, vary: 'accept-encoding' }); return res.end(); }
    await turn(); return writeAnswerLater(res.req, res, 200, { 'content-type': 'application/json; charset=utf-8', ...head }, text);
  };
  // Δ 2026-12-25 (T-0269): what the sign-in answered by itself: its page, a way to it, or JSON; with the cookies of a sign-in or sign-out.
  const sendSignIn = (res, { answer, cookie }) => {
    if (cookie) res.setHeader('set-cookie', cookie);
    if (answer.redirect) { res.writeHead(302, { location: answer.redirect }); return res.end(); }
    if (answer.html) return writeAnswer(res.req, res, 200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }, answer.html);
    return send(res, answer.status, answer.body);
  };
  // Δ 2026-12-22 (T-0208): a Branches answer is JSON, or image bytes that a browser may only show, never run or keep.
  // Delta 2026-12-30 (T-0397, D19): a window answer goes out in turns, as the board does: the guest step, text, tag and gzip with a turn between.
  const writeBranches = (res, { status, body, image }) => {
    if (!image && status === 200 && body?.window) return sendBoard(res, body);
    if (!image) return send(res, status, body);
    res.writeHead(status, { 'content-type': image.type, 'content-length': image.buf.length, 'x-content-type-options': 'nosniff', 'cache-control': 'no-store',
      'content-security-policy': "default-src 'none'", 'content-disposition': 'inline', 'x-shot-at': new Date(image.at).toISOString(), 'x-shot-name': image.name, 'x-shot-total': String(image.total) });
    return res.end(image.buf);
  };
  // Δ 2026-12-13 (T-0128): one console line per refusal reason per minute, as a code only.
  const said = new Map();
  const sayOnce = (reason) => { const t = Date.now(); if (t - (said.get(reason) ?? 0) >= 60000) { said.set(reason, t); console.warn(`access refused: ${reason}`); } };
  const readBody = async (req, max = 2_000_000) => {
    let raw = ''; const word = new StringDecoder('utf8'); /* a letter can be cut between two pieces */ for await (const chunk of req) { raw += word.write(chunk); if (raw.length > max) throw new DeskError('too_big', 'request too large'); }
    if (!raw) return {};
    try { return JSON.parse(raw); } catch { throw new DeskError('bad_json', 'body is not JSON'); }
  };
  // Delta 2026-12-26 (T-0256): the body of a ticket change. A guest who names a hidden ticket or project in it is refused here, before the verb.
  const sentBody = async (req, res, path) => { const b = await readBody(req), no = res.deskSee.refusal(path, b); if (no) throw new DeskError(no.code, no.message, no.reason); return b; };

  return createServer(async (req, res) => {
    // Delta 2026-12-25 (T-0275): `GET //` is no address. Thrown here, outside the try, it ended the whole desk, without a sign-in.
    let url; try { url = new URL(req.url, 'http://desk'); } catch { res.writeHead(400, { 'content-type': 'application/json', connection: 'close' }); return res.end('{"error":"bad_address"}'); }
    // Δ 2026-12-25 (T-0269): with the sign-in on, the header names nobody: who and kind (admin, view, agent) come from the session or the token.
    const path = url.pathname, page = isPage(path) && req.url.split('?')[0] === path; // Delta 2026-12-29 (T-0326): the raw text too: new URL() turns //x/board and /x/../board into /board
    let who = signIn ? '' : req.headers['x-desk-user'] ?? '', kind = null;
    try {
      if (!publicMode && INBOX_PATH.test(path)) return send(res, 404, { error: 'not_found' }); // Δ 2026-12-19 (T-0143): public listener only
      if (!publicMode && !addressedHere(req)) throw new DeskError('bad_host', 'this listener answers only requests addressed to this machine');
      if (signIn && !publicMode) { // Δ 2026-12-25 (T-0269): the local door: health, the sign-in page, sign-in, sign-out, a token, a session
        const r = await signIn.enter(req, { path, page, search: url.search, method: req.method, readBody: () => readBody(req) });
        if (r.answer) return sendSignIn(res, r);
        who = r.who; kind = r.kind;
      }
      if (publicMode) {
        // Δ 2026-12-19 (T-0143): the inbox door answers before Access and sign-in: its bearer token is its own gate,
        // and it is checked nowhere else. Off (404) when no token hash is set.
        const ib = INBOX_PATH.exec(path);
        // The name is used as sent (no decoding: machine names hold no %); the wrong-token limit keys on the visitor's
        // address, believed from the tunnel only when it connects from this machine (as for sign-in below).
        const near0 = req.socket.remoteAddress ?? ''; const ip0 = ((near0 === '127.0.0.1' || near0 === '::1' || near0 === '::ffff:127.0.0.1') && req.headers['cf-connecting-ip']) || near0;
        if (ib) { const r = inbox?.on ? await inbox.handle(req, ib[1], String(ip0)) : { status: 404, error: 'not_found' };
          if (r.status === 204) { res.writeHead(204, { 'cache-control': 'no-store' }); return res.end(); }
          return send(res, r.status, { error: r.error }); }
        // The tunnel connects from this machine; only then is its report of the visitor's address believed.
        const near = req.socket.remoteAddress ?? ''; const loop = near === '127.0.0.1' || near === '::1' || near === '::ffff:127.0.0.1';
        const ip = (loop && req.headers['cf-connecting-ip']) || near;
        // Δ 2026-12-13 (T-0128): Access first, before any route: the header is believed only from the tunnel on this machine.
        let jwtUser = null;
        if (access) {
          const deny = (reason) => { sayOnce(reason); return send(res, 403, { error: 'access_required' }); };
          if (!loop) return deny('not_loopback');
          const v = await access.verify(req.headers['cf-access-jwt-assertion']);
          if (!v.ok) return deny(v.reason);
          jwtUser = v.user;
        }
        if (path === '/logout' && req.method === 'POST') { sessions.end(req.headers.cookie); res.setHeader('set-cookie', publicCookie(null)); return send(res, 200, { ok: true }); }
        if (path === '/login' && req.method === 'GET') return writeAnswer(req, res, 200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }, named(await readFile(join(publicDir, 'login.html'), 'utf8')));
        if (path === '/login' && req.method === 'POST') {
          const got = await readBody(req); const b = got !== null && typeof got === 'object' ? got : {};
          // Checked after the body is in and counted before the passcode work, so tries sent together are each counted.
          if (sessions.locked(ip)) return send(res, 429, { error: 'locked', message: 'too many wrong tries; wait 15 minutes' });
          sessions.failed(ip); // a right passcode clears it below
          // Δ 2026-12-21 (T-0193): the Name box also takes a person's email. The map's own key (trimmed, lower case)
          // gives the person NAME; passcode, person check, Access compare, session and reply all use that name.
          // No hit (a plain name, an unknown email) = what was typed, untouched, as before. One check either way.
          const emails = store.config.emails; const key = (typeof b.user === 'string' ? b.user : '').trim().toLowerCase();
          const mapped = emails !== null && typeof emails === 'object' && !Array.isArray(emails) && Object.hasOwn(emails, key) && typeof emails[key] === 'string' ? emails[key] : null;
          // Δ 2026-12-25 (T-0269): on, signIn.login is the one rule of both doors (e-mail, letter case, passcode, person): the name, or null.
          const name = signIn ? signIn.login(b.user, b.passcode) : mapped ?? b.user;
          const right = signIn ? name !== null : Boolean(passcodes) && passcodes.check(String(name ?? ''), b.passcode) && isPerson(store.config, name); // same work for any name
          if (!right || (access && name !== jwtUser))
            return send(res, 401, { error: 'bad_login', message: 'wrong name or passcode' });
          const token = sessions.start(name, ip);
          res.setHeader('set-cookie', publicCookie(token));
          return send(res, 200, { user: name, ...('next' in b ? { next: safeNext(b.next) } : {}) }); // Delta 2026-12-29 (T-0326): the way back, built again from the list
        }
        who = (signIn ? signIn.whoOf(req.headers.cookie) : sessions.user(req.headers.cookie)) ?? ''; // whoOf: a passcode file that cannot be read = nobody, not a 500
        if (access && who && who !== jwtUser) who = ''; // a session of another person than the Access identity is signed out
        if (!who) { if (path.startsWith('/api/')) return send(res, 401, { error: 'not_signed_in', message: 'sign in first' }); res.writeHead(302, { location: req.method === 'GET' && page ? loginFor(path, url.search) : '/login' }); return res.end(); }
      }
      // Δ 2026-12-25 (T-0269): on, both doors: the rule of this route for this kind of caller, before any page file or route. It only adds a refusal.
      if (signIn) { kind ??= signIn.kind(who); signIn.gate({ kind, method: req.method, path, req }); }
      if (req.method === 'GET' && path === CONNECTORS_PAGE && connectorsDoor && !connectorsHereNow(req)) return send(res, 404, { error: 'not_found' }); // 2027-01-01 (T-0425): this machine or HTTPS only
      if (req.method === 'GET' && path === CONNECTORS_PAGE && signIn && !store.config.owners.includes(who)) { res.writeHead(302, { location: '/' }); return res.end(); }
      if (req.method === 'GET' && (path === '/' || path === '/index.html' || page)) {
        return writeAnswer(req, res, 200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }, await readFile(join(publicDir, 'index.html')));
      }
      if (req.method === 'GET' && Object.hasOwn(ASSETS, path)) {
        return writeAnswer(req, res, 200, { 'content-type': `${ASSETS[path]}; charset=utf-8`, 'cache-control': 'no-store' }, await readFile(join(publicDir, path.slice(1))));
      }
      if (!path.startsWith('/api/')) return send(res, 404, { error: 'not_found' });

      // The local board page asks who may pick themselves before it has a name; agents act through the desk command.
      if (req.method === 'GET' && path === '/api/people' && !publicMode)
        return send(res, 200, { users: store.config.users.filter((u) => isPerson(store.config, u)) });
      // T-0112: a download link cannot carry x-desk-user, so the CI download route alone may name the caller in ?user=
      // (local listener only, same-origin requests only; plan section 7). The name still has to pass knownUser below.
      if (!signIn && (path === '/api/ci' || path.startsWith('/api/ci/')) && url.searchParams.has('user')) who = ciCaller(req, url, who, { publicMode });
      knownUser(who); // every other API call names someone on the user list
      // Delta 2026-12-25 (T-0256): who is a guest is said once, in guestOf (guest-view.mjs); send, sendFlow and the CI route read it from here.
      const see = res.deskSee = guestSee(store.config, { who, publicMode, kind, tickets: () => store.kept(), place });
      if (see.closed(req.method, path)) return send(res, 404, { error: 'not_found' }); // no row for this change: it does not run
      const outside = publicMode || see.guest; // not who asks but where the answer goes: Branches and CI keep machine detail, shots and logs from the public address, for an owner there too
      if (path === '/api/prompts' || path.startsWith('/api/prompts/')) { // Δ 2026-12-13 (T-0128)
        const r = prompts && await prompts.route({ method: req.method, path, who, publicMode, headers: req.headers, body: req.method === 'POST' ? await readBody(req) : null });
        return r ? send(res, r.status, r.body) : send(res, 404, { error: 'not_found' });
      }
      if (path === '/api/connectors' || path.startsWith('/api/connectors/')) { // 2027-01-01 (T-0425): all its checks are in its route, in one order; it never throws
        const r = connectorsDoor && !see.guest ? await connectorsDoor.route({ method: req.method, path, who, isOwner: store.config.owners.includes(who), req, publicMode, here: connectorsHereNow, readBody: (max) => readBody(req, max) }) : { status: 404, body: { error: 'not_found' } };
        return send(res, r.status, r.body);
      }
      if (path === '/api/limits' || path.startsWith('/api/limits/')) { // Δ 2026-12-24 (T-0248): switch and resume need the public listener and a signed-in owner (src/limits-api.mjs)
        const r = limits ? await limits.route({ method: req.method, path, who, isOwner: store.config.owners.includes(who), publicMode, fromOwnPage: fromOwnPage(req.headers), readBody: () => readBody(req) }) : null;
        return r ? send(res, r.status, r.body) : send(res, ...(req.method === 'GET' && path === '/api/limits' && !limits ? [200, { off: true }] : [404, { error: 'not_found' }]));
      }
      if (path === '/api/chat' || path.startsWith('/api/chat/')) { // Δ 2026-12-22 (T-0210)
        if (!chat) throw new DeskError('chat_off', 'the chat is off here');
        const r = await chat.route({ method: req.method, path, query: url.searchParams, who, publicMode, headers: req.headers, readBody: () => readBody(req) });
        return send(res, r.status, r.body);
      }
      if (path === '/api/docs' || path.startsWith('/api/docs/')) { // Δ 2026-12-24 (T-0241): owners on the local listener only; the peek is always 200, so no page logs an error
        res.setHeader('x-content-type-options', 'nosniff'); // on a refusal too
        const bound = req.socket.server?.address()?.address; // where this listener really stands, whatever the config says; not known = closed
        if (docs && LOOPBACK.has(bound) && !RELAYED.some((h) => h in req.headers)) return docs.write(res, await docs.route({ method: req.method, path, query: url.searchParams, isOwner: store.config.owners.includes(who), ownPage: fromOwnPage(req.headers), readBody: () => readBody(req) }));
        if (req.method === 'GET' && path === '/api/docs') return send(res, 200, { on: false, ...(docsThere ? { why: 'address' } : {}) });
        throw req.method === 'GET' && ['/api/docs/map', '/api/docs/file', '/api/docs/flows', '/api/docs/graphs', '/api/docs/graph'].includes(path) ? new DeskError('docs_off', 'the docs are off here') : new DeskError('not_found', 'no such route');
      }
      if (path === '/api/handover' || path.startsWith('/api/handover/')) { // Δ 2026-12-24 (T-0247)
        if (!handoverHere(req)) throw new DeskError('not_found', 'no such route');
        const r = await handoverRoute({ method: req.method, path, who, isOwner: store.config.owners.includes(who), headers: req.headers, sameOrigin: fromOwnPage, handover, door: handoverDoor, readBody: () => readBody(req) });
        return send(res, r.status, r.body);
      }
      if (layouts && path === '/api/layout') { // Δ 2026-12-22 (T-0218): the caller's own window sizes, on both listeners
        const r = await layouts.route({ method: req.method, path, who, headers: req.headers, readBody: (max) => readBody(req, max) });
        return send(res, r.status, r.body);
      }
      if (path === '/api/my-time' || path.startsWith('/api/my-time/')) { const mt = myTime && !see.guest ? await myTime.route({ method: req.method, path, query: url.searchParams, who, local: !publicMode && !RELAYED.some((h) => h in req.headers), headers: req.headers, readBody: (max) => readBody(req, max) }) : { status: 404, body: { error: 'not_found' } }; return send(res, mt.status, mt.body); } // T-0429
      // Δ 2026-12-16 (ship, lead "ci probe A"): CI off answers the tab probe 200 { enabled: false, runs: [] }, not a 404 the console logs
      if (!ci && path === '/api/ci/runs' && req.method === 'GET') return await writeCi(req, res, { status: 200, body: { enabled: false, runs: [] } });
      if (path === '/api/ci' || path.startsWith('/api/ci/')) return await writeCi(req, res, ci ? await ciRoute(ci, req, url, { publicMode: outside, see, isOwner: store.config.owners.includes(who) }) : null);
      if (req.method === 'GET' && path === '/api/board') {
        const { summary, byBranch, sessions: _sessions, ...read } = activity(); // Δ 2026-12-22 (T-0215): read = reading, failed, stale, at
        // Δ 2026-12-04 (owner "fix header count"): the header's "Agents running" is the Activity Summary's own number
        // (/api/flow summary.active, the Flow collector, both machines), not the QServer-only transcript scan it read before.
        // Delta 2026-12-29 (T-0328): the figure and the tickets are of one ticket list; round says of which agent list; ?pictures=1 is the answer of before: pictures, no round.
        const all = step('board list', () => store.kept()), full = url.searchParams.get('pictures') === '1';
        const fb = flow ? await flowRoute({ ...flow, tickets: () => flowTickets(store, all) }, '/api/flow', new URLSearchParams(), { see, stamp: true, ...(flow.cache ? { turn } : {}) }) : null, seen = fb?.summary ?? null; if (flow?.cache) await turn(); // Δ 2026-12-24 (T-0237): the build may be the round's first
        const live = seen ? seen.active : summary?.agentsRunning ?? null; const figure = seen?.figure ?? null;
        // Δ 2026-12-22 (T-0214): running = the live agents of the ticket, from the same figure object the Activity card shows
        const tickets = all.map((t) => ({ ...(full ? t : leanTicket(t)), tokensSpent: summary ? (t.branch && byBranch[t.branch]?.total) || 0 : null, running: figure?.byTicket[t.key] ?? 0 }));
        // Delta 2026-12-25 (T-0194): the config goes out through the allow list of board-config.mjs; store.config keeps every key.
        const bases = basesOf(store.config, see.guest); // Delta 2026-12-24 (T-0240): only the names, for the card of a branch name
        return await sendBoard(res, { tickets, ...(bases.length ? { bases } : {}), levels: store.levels(), statuses: STATUSES, moves: MOVES, config: boardConfig(store.config, { guest: see.guest }), activity: { ...summary, ...read, agentsRunning: live, figure, ...(full || fb?.round === undefined ? {} : { round: fb.round }) }, me: publicMode || signIn ? who : null, ...(signIn ? { viewer: signIn.viewer(kind, who) } : {}), prompt: { on: Boolean(prompts && prompts.on(publicMode)) }, chat: chat ? chat.board(publicMode) : { on: false, send: false }, ...(handoverHere(req) && store.config.owners.includes(who) ? { handover: { on: true } } : {}), ...(myTime?.shows(who) && !see.guest ? { myTime: { on: true } } : {}) }); // Δ 2026-12-24 (T-0247): the tab shows on this word
      }
      if (req.method === 'GET' && path === '/api/activity') return send(res, 200, withProjects(activity()));
      if (req.method === 'GET' && path === '/api/auto-move' && !publicMode) { // Δ 2026-12-22 (T-0214): what the auto-move did or would do
        if (!store.config.owners.includes(who)) throw new DeskError('owner_only', 'only an owner reads the auto-move');
        return send(res, 200, { mode: 'off', onAt: null, last: null, ...autoMove?.status(), report: autoMove?.report() ?? [], collectorMs: flow?.status?.().lastMs ?? null });
      }
      // Deployment architecture (T-0072): the two graphs and where each item is now, read fresh from the loop's state file
      // 2027-01-01 (T-0269): the projects that a view user sees; an owner reads and ticks them
      if (path === '/api/view-projects' && !store.config.owners.includes(who)) throw new DeskError('owner_only', 'only an owner says what a view user sees');
      if (req.method === 'GET' && path === '/api/view-projects') return viewProjects ? send(res, 200, viewProjects.list()) : send(res, 404, { error: 'not_found' });
      if (req.method === 'POST' && path === '/api/view-projects') {
        if (!fromOwnPage(req.headers)) throw new DeskError('bad_origin', 'refused'); const v = await readBody(req);
        return viewProjects ? send(res, 200, viewProjects.set(v.name, v.open, who)) : send(res, 404, { error: 'not_found' });
      }
      if (req.method === 'GET' && path === '/api/gh-sync') return send(res, 200, ghSyncAnswer(ghSync, { isOwner: store.config.owners.includes(who) })); // T-0406
      if (req.method === 'GET' && path === '/api/reports') return send(res, 200, reportsAnswer(reportsFile, { owner: store.config.owners.includes(who) && !see.guest })); // Δ 2026-12-22 (T-0205): an owner sees all rows, a guest the public ones (T-0256); Δ 2026-12-31 (T-0412): the owner also gets the run state, a guest no archived row
      if (req.method === 'POST' && path === '/api/reports/switch') { // Δ 2026-12-31 (T-0412): pause, play, run now, archive, restore; the runner reads the file (scripts/report-runner.mjs)
        if (!store.config.owners.includes(who)) throw new DeskError('owner_only', 'only an owner changes a report');
        if (!fromOwnPage(req.headers)) throw new DeskError('bad_origin', 'refused');
        const r = reportsSwitch(reportsFile, await readBody(req)); return send(res, r.status, r.body); // '/api/reports/switch'
      }
      if (req.method === 'GET' && path === '/api/pipeline') return send(res, 200, pipeline.answer());
      // The Flow card: agents, tasks, the graph and usage, from the collector's tables (prompts only past the check above).
      if (req.method === 'GET' && (path === '/api/flow' || path.startsWith('/api/flow/')))
        { const lists = flow?.cache && !see.guest && url.searchParams.get('stamp') === '1' && (path === '/api/flow/agents' || path === '/api/flow/tasks'); // Delta 2026-12-29 (T-0328): the lists read the tables, so settled is false while a round writes them
          const of = lists ? { round: flow.cache.round(), settled: !flow.status?.().running } : null, wrap = of && ((rows) => ({ ...of, rows })); // read before the rows, in the same turn
          const body = await flowRoute(flow && withTickets(flow), path, url.searchParams, { see, stamp: true, ...(flow?.cache ? { turn } : {}) }); return flow?.cache ? await sendFlow(res, flow.cache, body, wrap) : send(res, 200, body); }
      // Δ 2026-12-21 (T-0171, owner: "manual refresh option on dev desk"): POST /api/system/refresh. The sign-in check above covers it;
      // Δ 2026-12-22 (T-0171 review r2): the Origin check is here, on both listeners, the same as POST /api/layout and before the body is read.
      if (path === '/api/system/refresh' && req.method === 'POST' && !fromOwnPage(req.headers)) throw new DeskError('bad_origin', 'refused');
      if (path === '/api/system' || path === '/api/system/usage' || path === '/api/system/refresh') return send(res, 200, await systemRoute({ method: req.method, path, query: url.searchParams, body: req.method === 'POST' ? await readBody(req) : null, system, claudeUsage })); // Δ 2026-12-13 (T-0122); Δ 2026-12-21 (T-0158): watch, peek, usage
      if (path === EVENTS_PATH) return writeBranches(res, await branchEventsRoute({ method: req.method, query: url.searchParams, branches: branchesNow().branches, events: branchesNow().events, publicMode: outside, isOwner: store.config.owners.includes(who), ownersOnly: store.config.branches?.ownersOnly !== false })); // Δ 2026-12-22 (T-0208)
      if (path === RUN_PATH) return writeBranches(res, await branchRunRoute({ method: req.method, query: url.searchParams, branches: branchesNow().branches, events: branchesNow().events, publicMode: outside, isOwner: store.config.owners.includes(who), ownersOnly: store.config.branches?.ownersOnly !== false })); // Δ 2026-12-24 (T-0235): one run with its reds
      if (BRANCH_PATHS.has(path)) return writeBranches(res, await branchesRoute({ method: req.method, path, query: url.searchParams, branches: branchesNow().branches, publicMode: outside, isOwner: store.config.owners.includes(who), ownersOnly: store.config.branches?.ownersOnly !== false, shots: branchesNow().shots })); // Δ 2026-12-22 (T-0208)
      // Δ 2026-12-10 (T-0117): Trial usage, read-only counts from the ERP dev database, cached; Refresh reads it now.
      if (path === '/api/usage' && req.method === 'GET') return send(res, 200, usage ? usage.view() : { off: true, orgs: [] });
      if (path === '/api/usage/refresh' && req.method === 'POST') return send(res, 200, usage ? await usage.refresh() : { off: true, orgs: [] });
      if (req.method === 'GET' && path === '/api/similar')
        return send(res, 200, store.similar(url.searchParams.get('q') ?? '', url.searchParams.get('except') ?? undefined));
      if (path === '/api/chainflow') return send(res, 200, chainFlowRoute({ method: req.method, path, who, owners: store.config.owners, body: req.method === 'POST' ? await readBody(req) : null, chainFlow: flow?.chainFlow ?? null })); // Δ 2026-12-12 (T-0119): flow switch
      if (req.method === 'POST' && path === '/api/tickets')
        return send(res, 201, store.createTicket(await sentBody(req, res, path), who));

      // Accounts page: anyone on the user list may see names and plans; only an owner adds or switches.
      if (accounts && path.startsWith('/api/accounts')) {
        const r = await accountsRoute({ method: req.method, path, query: url.searchParams, isOwner: store.config.owners.includes(who), accounts, restarter, readBody: () => readBody(req), ...(held ? { held } : {}) }); if (r) return send(res, r.status, r.body);
        if (req.method === 'GET' && path === '/api/accounts') return send(res, 200, accounts.list());
        ownerOnly(who);
        if (req.method === 'POST' && path === '/api/accounts/login') { const b = await readBody(req); return send(res, 200, await accounts.startLogin(b.name, { instead: b.instead })); } // Δ 2026-12-29 (T-0334): instead = the waiting sign-in it takes the place of
        return send(res, 404, { error: 'not_found' });
      }

      const shotOf = req.method === 'GET' ? /^\/api\/tickets\/(T-\d+)\/shot$/.exec(path) : null; // Delta 2026-12-29 (T-0324): it refuses a guest itself, before it reads the ticket
      if (shotOf) return writeBranches(res, await ticketShot({ key: shotOf[1], query: url.searchParams, guest: see.guest, store, shots: ticketShots }));
      const m = /^\/api\/tickets\/(T-\d+)(?:\/(move|moves|claim|autofill))?$/.exec(path);
      if (m) {
        const [, key, verb] = m;
        if (see.guest && !see.keyOpen(key)) throw new DeskError('not_found', `no ticket ${key}`); // Delta 2026-12-25 (T-0256): a hidden ticket answers as one that is not there, before any verb
        if (req.method === 'GET' && !verb) return send(res, 200, store.get(key));
        if (req.method === 'PATCH' && !verb) return send(res, 200, store.update(key, await sentBody(req, res, path), who));
        if (req.method === 'GET' && verb === 'moves') return send(res, 200, store.movesFor(key, who));
        if (req.method === 'POST' && verb === 'move') { const b = await sentBody(req, res, path), moved = store.move(key, b.to, who, b); if (notify && b.to === 'waiting_owner' && moved?.status === 'waiting_owner') void notify.waiting(moved); return send(res, 200, moved); }
        if (req.method === 'POST' && verb === 'autofill') return send(res, 200, store.autofill(key, await sentBody(req, res, path), who));
        if (req.method === 'POST' && verb === 'claim') { const b = await readBody(req); return send(res, 200, store.claim(key, b.paths ?? [], who)); }
      }
      return send(res, 404, { error: 'not_found' });
    } catch (e) {
      if (e instanceof DeskError) return send(res, HTTP_FOR[e.code] ?? (e.code === 'bad_json' ? 400 : 409), { error: e.code, message: e.message, reason: e.reason });
      console.error(e); return send(res, 500, { error: 'server_error' });
    }
  });
}

// What the Flow card needs of a ticket: its labels, and whether it waits on the owner.
const flowTicket = (t) => ({ key: t.key, agent: t.agent, branch: t.branch, repo: t.repo ?? null, name: t.name, ownerWords: t.ownerWords, status: t.status, blocker: Boolean(t.fields?.blocker) || stuckOf(t.fields), ...(testingSummary(t.fields) ? { testing: testingSummary(t.fields) } : {}), // Delta 2026-12-29 (T-0391): a stuck test loop needs the owner; testing only with a sheet
  promptLoop: Array.isArray(t.fields?.promptLoop) ? t.fields.promptLoop : null, // Δ 2026-12-04 (Dev Desk prompt loop): verdicts for the graph
  createdAt: t.createdAt ?? null, chainSkips: Array.isArray(t.fields?.chainSkips) ? t.fields.chainSkips : null, chainFlow: t.fields?.chainFlow ?? null }); // Δ 2026-12-05 (T-0094): every chain step drawn; Δ 2026-12-12 (T-0119): ticket flow word

// T-0007: the same with what the stage strip needs: the last move and the step fields; of a blocker its words only, cut short.
const wordsOf = (b) => (typeof b === 'string' ? b : typeof b?.what === 'string' ? b.what : null)?.slice(0, 300) ?? null;
function flowTickets(store, list) {
  const moved = store.movedAt?.() ?? {};
  return list.map((t) => ({ ...flowTicket(t), movedAt: moved[t.key] ?? t.startedAt ?? t.createdAt ?? null, stage: { steps: t.fields?.steps ?? null, step: t.fields?.step ?? null, stepAt: t.fields?.stepAt ?? null, blocker: t.fields?.blocker ? { what: wordsOf(t.fields.blocker) } : null } }));
}

// Started directly: `node src/server.mjs`. Config and data sit beside the code, outside git.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // One code copy, many boards: DESK_HOME is a board's own folder (config.json, desk.sqlite, passcodes.json).
  // Without it the first board keeps its old layout beside the code.
  const H = process.env.DESK_HOME;
  // The one place config is loaded: config.json, with the transition table's defaults from config.example.json under it.
  const example = JSON.parse(await readFile(join(ROOT, 'config.example.json'), 'utf8'));
  const configFile = process.env.DESK_CONFIG ?? (H ? join(H, 'config.json') : join(ROOT, 'config.json'));
  let fileConfig = withTransitions(JSON.parse(await readFile(configFile, 'utf8')), example.transitions ?? []);
  // 2027-01-01 (T-0425): the connectors over the config file: the file wins. None = this very object, no new file and no new line.
  const dataDir = H ?? join(ROOT, 'data'), home = process.env.HOME;
  const connectors = openConnectors({ dataDir, keyDir: keyDirOf(process.env, home), root: ROOT, home, log: console.error });
  const config = connectors.count() ? overlay(fileConfig, connectors.list()) : fileConfig;
  const site = siteOf(config, { home: home ?? '', zone: Intl.DateTimeFormat().resolvedOptions().timeZone });
  // Δ 2026-12-21 (T-0193): this start never runs validateConfig, so the email map is checked here, before any folder,
  // database or listener: a bad map stops the start with "config key emails must ...".
  checkEmails(config);
  const only = onlyOf(config); // Δ 2026-12-29 (T-0334): the account names of this desk; a bad list stops the start here too
  checkClosers(config); // Δ 2026-12-29 (T-0393): closers name people, never an agent
  console.log(`Dev Desk transitions: ${config.transitions.length} rows: ${config.transitions.map((r) => r.label ?? `${r.from} to ${r.to}`).join(', ')}`);
  // Pause files (data/pause/<key>-<time>.md) sit in the board's own data folder; the store checks a linked file is there.
  config.pauseDir = join(dataDir, 'pause'); mkdirSync(config.pauseDir, { recursive: true, mode: 0o700 });
  const dbFile = process.env.DESK_DB ?? join(dataDir, 'desk.sqlite');
  mkdirSync(dirname(dbFile), { recursive: true, mode: 0o700 }); // a fresh clone has no data folder yet
  const store = openStore(dbFile, config);
  const host = config.host ?? '127.0.0.1'; const port = Number(process.env.DESK_PORT ?? config.port ?? 4780);
  if ((host === '0.0.0.0' || host === '::') && !config.allowedHosts?.length)
    console.warn(`Dev Desk listens on ${host}, but the local listener trusts x-desk-user and is not for the network: set host to 127.0.0.1 and use the SSH tunnel or the public listener`);
  // Sign-in files live in the Claude folder of the user running this server; the command comes from config.
  const slotsDir = site.accountsDir;
  let opened = null; // Δ 2026-12-25 (T-0258): the accounts themselves, not the stand-in: the stop and the sweep do nothing when there are none
  const accounts = config.loginCommand && accountsOrWords(() => opened = openAccounts({ slotsDir, only, // Δ 2026-12-29 (T-0334)
    liveFile: site.credentialsFile, loginCommand: config.loginCommand, profileUrl: 'https://api.anthropic.com/api/oauth/profile' }), { dir: slotsDir });
  stopBySignal(() => opened);
  try { const n = opened?.sweepLogins(); if (n?.removed + n?.failed > 0) console.log(`Dev Desk removed ${n.removed} sign-in folders of an ended desk (${n.failed} could not be removed)`); } catch { /* the desk starts all the same */ }
  // Δ 2026-12-25 (T-0247): asked at each account door and before each prompt, whatever handover.enabled says: the shell can start a run without the tab.
  const runsDir = [config.handover?.runsDir, example.handover?.runsDir, join(dataDir, 'handover')].find((d) => typeof d === 'string' && d), held = openHolds({ runsDir: runsDir.startsWith('~/') ? join(home, runsDir.slice(2)) : runsDir }).heldBy;
  const restarter = openRestarter({ exec: realExec, projectsDir: site.projectsDir, sessionsDir: site.sessionsDir, held });
  const activityDir = config.activityDir ?? site.projectsDir;
  // Δ 2026-12-22 (T-0215): one reader for both listeners and the usage view; its first scan starts here, in its own thread.
  const activityReader = createActivityReader({ dir: activityDir, repos: foldersOf(config.repos, home ?? ''), maxMb: config.activity?.workerMaxMb ?? example.activity?.workerMaxMb,
    keptFile: join(dataDir, 'activity-last.json'), log: console.error });
  startLoopLag({ log: console.error });
  // The Flow collector: one run every config.flow.refreshMs (30 s) for both listeners, into its own tables in the board
  // SQLite, through its own connection. It reads the same folders the activity view may see (config.repos).
  const flowDb = new DatabaseSync(dbFile, { timeout: 5000 });
  flowDb.exec('PRAGMA synchronous = NORMAL'); // Δ 2026-12-24 (T-0237): no wait for the disk at each COMMIT; a power cut loses the last rounds, the next one writes the agents again
  const flowConfig = { ...config, flow: { ...(example.flow ?? {}), ...(config.flow ?? {}) } };
  const claudeProjectsDir = config.flow?.projectsDir ?? activityDir;
  // Other machines push <machine>.json here (src/mac-reporter.mjs); their agents join the list with a machine label.
  const inboxDir = config.flow?.inboxDir ?? join(dataDir, 'inbox'); mkdirSync(inboxDir, { recursive: true, mode: 0o700 });
  const chainFlow = openDeskChainFlow({ config, home, dataDir, inboxDir }); // Δ 2026-12-12 (T-0119): chain flow state
  // Δ 2026-12-24 (T-0237): the round's list for /api/flow and usage, read once before the first page and after each round, a failed one too.
  const flowCache = openFlowCache({ db: flowDb, config: flowConfig, maxAgeMs: Number(flowConfig.flow.refreshMs) > 0 ? Number(flowConfig.flow.refreshMs) : 30000 });
  await flowCache.refresh().catch((e) => console.error(`flow list not read: ${e?.message ?? e}`));
  let afterCollect = () => {}; // Δ 2026-12-22 (T-0214): set below, once the Branches reader is open
  const flowStatus = flowRefresher({ everyMs: Number(flowConfig.flow.refreshMs) > 0 ? Number(flowConfig.flow.refreshMs) : 30000,
    run: async () => { try { const boardTickets = step('ticket list', () => flowTickets(store, store.kept())); await new Promise((r) => setImmediate(r)); /* Delta 2026-12-29 (T-0237): the list and the sweep are two turns */ await collect({ db: flowDb, claudeProjectsDir, inboxDir, config: flowConfig, boardTickets, repos: foldersOf(config.repos, home ?? ''), note }); } finally { await flowCache.refresh(); } step('chain flow', () => chainFlow.current()); step('after round', afterCollect); } }).status; // Δ 2026-12-12 (T-0119): reconcile flow log
  const flow = { inboxDir, db: flowDb, config: flowConfig, credentialsFile: config.flow?.credentialsFile ?? site.credentialsFile, status: flowStatus, chainFlow, cache: flowCache }; // Δ 2026-12-12 (T-0119)
  // Δ 2026-12-10 (T-0117): the Trial usage tab reads the ERP dev database through a one-shot psql container that is
  // handed the env FILE (config.usage.envFile or DESK_USAGE_ENV); this process never opens it. Off when neither is set.
  const usageEnv = process.env.DESK_USAGE_ENV ?? config.usage?.envFile;
  const usage = usageEnv && existsSync(usageEnv) ? createUsage({ run: dockerPsql({ envFile: usageEnv }), intervalMs: usageIntervalMs(config), tz: site.timeZone }) : null;
  usage?.refresh();
  // T-0112: the CI tab reads QServer's CI files (read-only); off unless this board's config says ci.enabled true.
  const ci = ciEnabled(config) ? openCi({ ...(example.ci ?? {}), ...config.ci }, { home, site, tickets: () => store.kept(), hub: () => branchesFwd?.hub?.() ?? null, dataDir }) : null;
  // Δ 2026-12-21 (T-0158): owner "refresh rate should be 10s only when someone is watching the page": no timer; a viewer
  // call samples when the cache is older than config.system.refreshMs. Pending = queued CI runs + open load-blocked tickets.
  const system = openSystem({ config, inboxDir, pending: createPending({ ci, tickets: () => store.kept() }) });
  // Δ 2026-12-21 (T-0158): owner "disaply current accpunt usage (claude)and details what has consume max token": opt in by
  // config.system.claudeUsage true; the module loads only then. Label = system.name, else the word Desk (never a host name).
  const claudeUsage = await usageFromConfig(config, { example, flow, activityDir, flowDb, system, topSource: activityReader.top, topStatus: activityReader.status }); // Δ 2026-12-21 (T-0158 fix r1): gate tested in SYS-T6 j
  const ghSync = startGhSync({ config, store, file: join(dataDir, 'gh-sync.sqlite'), home }); // T-0406: null unless githubSync.enabled
  const viewProjects = openViewProjects({ file: join(dataDir, 'view-projects.json'), config, repos: () => store.kept().map((t) => t.repo) }); // 2027-01-01 (T-0269): one for both listeners
  const limits = await limitsFromConfig(config, { example, home, accounts, restarter, claudeUsage, store, held, exec: realExec }); // Δ 2026-12-24 (T-0248): one instance for both listeners
  // Δ 2026-12-22 (T-0208): one Branches reader for both listeners, so one cache; its module loads only when the tab is on.
  // 2027-01-01 (T-0425): with connectors, a gh call in the folder of a repo may get the token of its GitHub connector (secretRun); every other call is the same.
  const ghOf = () => { const { gh } = { ...(example.branches ?? {}), ...(config.branches ?? {}) }; return findGh(typeof gh === 'string' && gh && !gh.startsWith('-') ? gh : 'gh', { env: process.env, home }); }; // the very name that branches.mjs uses
  const openReader = async () => (await import('./branches.mjs')).openBranches({ config, example, dataDir, home, tickets: () => store.kept(),
    ...(connectors.count() ? { run: secretRun(makeRun(), { secrets: connectors.secrets, tokenFor: connectors.tokenFor, gh: ghOf() }) } : {}),
    steps: (await import('./branch-steps.mjs')).openBranchSteps({ db: flowDb, tickets: () => store.kept(), repos: (config.branches?.repos ?? example.branches?.repos ?? []).map((r) => r?.name) }) }); // the agent steps come from the collector's own table
  // The reader of now, for everybody. Auto-move, CI and chat hold branchesFwd: it asks the reader of now, never an old one; null when Branches was off at the start, as before.
  let reader = branchesEnabled(config) ? await openReader() : null; const branchesHold = { now: () => ({ branches: branchesEnabled(config) ? reader : null }) };
  const branchesFwd = reader && new Proxy({}, { get: (_, key) => (typeof key !== 'string' || key === 'then' ? undefined : typeof reader[key] === 'function' ? (...a) => reader[key](...a) : reader[key]) });
  // A Repo connector came, changed or went: the config takes it in place (the store and both listeners hold this object), then a new reader, once the old one is at rest: one writer of branches-state.json.
  let swap = Promise.resolve();
  async function reposChanged() {
    if (fileConfig === config) fileConfig = structuredClone(config); // from now on the desk writes into config, so the words of the file are kept apart
    const next = overlay(fileConfig, connectors.list()); for (const key of ['branches', 'repos']) { if (next[key] === undefined) delete config[key]; else config[key] = structuredClone(next[key]); }
    viewProjects.serve(config);
    const wait = (ms) => new Promise((r) => { setTimeout(r, ms).unref?.(); });
    const mine = swap = swap.then(async () => {
      const old = reader; if (!old && !branchesEnabled(config)) return;
      if (old?.idle) await old.idle(); else for (let i = 0; old?.view?.()?.reading && i < 1600; i++) await wait(100);
      reader = await openReader();
    }).catch((e) => console.error(`connectors: the Branches reader could not be opened again (${e?.code ?? 'error'})`));
    await Promise.race([mine, wait(2000)]); // the answer does not wait for a long read; the swap goes on
  }
  // Δ 2026-12-22 (T-0214): off unless autoMove.mode in the config file is report or on, read again before each round, so a switch needs no restart; a fault here leaves it off, never the desk.
  const autoMoveConfig = { ...(example.autoMove ?? {}), ...(config.autoMove ?? {}) }; let autoMove = null;
  try {
    autoMove = openAutoMove({ store, config: autoMoveConfig, state: fileState(join(dataDir, 'auto-move.json')), merged: branchesFwd ? () => branchesFwd.merged() : null, worktrees: branchesFwd ? () => branchesFwd.worktrees() : null, reload: configReader(configFile, example.autoMove),
      listActive: () => listAgents(flowDb, { state: 'active', config: flowConfig }), listAll: (q = {}) => listAgents(flowDb, { ...q, state: 'all', config: flowConfig }) });
    afterCollect = autoMoveStep({ autoMove, branches: branchesFwd, tickets: () => store.kept(), lookMs: Number(autoMoveConfig.mergeLookMs) || 600000 });
  } catch (e) { console.error(`auto-move is off: ${e?.message ?? e}`); }
  // Δ 2026-12-13 (T-0128): prompts from the page and the Access gate, both configured with defaults from the example file.
  const fullConfig = { ...config, prompt: { ...(example.prompt ?? {}), ...(config.prompt ?? {}) }, access: config.access ?? { enabled: false } };
  const access = fullConfig.access.enabled ? openAccess({ ...fullConfig.access, fetchJson: httpsJson }) : null; // bad config throws: never silently open
  // Δ 2026-12-16 (T-0128, owner Q4 b): one passcode file for the public sign-in and every prompt send on either listener.
  const passcodes = openPasscodes(join(dataDir, 'passcodes.json'));
  const connectorsDoor = openConnectorsDoor({ connectors, config, fileConfig: () => fileConfig, passcodes, dbFile, dataDir, root: ROOT, home, gh: ghOf, deskPort: port, onChange: async (kind) => { if (kind === 'repo') await reposChanged(); } }); // 2027-01-01 (T-0425): one for both listeners; it makes no file before the first change
  const notify = openNotify({ connectors });
  // Δ 2026-12-25 (T-0269): null unless config.signIn.enabled is true (DESK_SIGNIN=off switches it off for one start). kindOf says what a name is, for the three below.
  const signIn = signInParts(config, { dataDir, passcodes, alive: () => store.kept(), port }), kindOf = signIn?.kindOf;
  const prompts = openPrompts({ kindOf, file: dbFile, config: fullConfig, store, exec: realExec, passcodes, takesKeys: (target) => paneTakesKeys(realExec, target), held }); // Δ 2026-12-22 (T-0210): takesKeys
  setInterval(() => prompts.deliver(), Number(fullConfig.prompt.deliverMs) > 0 ? Number(fullConfig.prompt.deliverMs) : 5000);
  // Δ 2026-12-22 (T-0210): one chat for both listeners: one reader, one sender, one switch. Loaded only when it is on; a bad key stops the start.
  const chat = chatEnabled(config) ? (await import('./chat-api.mjs')).openChat({ kindOf, config: fullConfig, example, file: dbFile, dataDir, home, projectsDir: claudeProjectsDir, sessionsDir: site.sessionsDir, flowDb, branches: branchesFwd, passcodes, exec: realExec, held }) : null;
  const docs = docsEnabled(config) ? (await import('./docs-api.mjs')).openDocs({ config, example, home, chainFlow }) : null; // Δ 2026-12-24 (T-0241): loaded only when on; a bad key stops the start; its thread starts with the first look
  if (docs?.names) setTeamNames(docs.names.of); // D24 (T-0405): the graph names its agents by their team
  // Δ 2026-12-24 (T-0247): the engine that the CLI opens too, from the same files; opened only when on, given to the local listener only.
  const handover = handoverEnabled(config) ? await (await import('./handover-run.mjs')).openFromEnv() : null;
  const layouts = openLayouts({ file: join(dataDir, 'layout.sqlite'), config, kindOf }); // Δ 2026-12-22 (T-0218): one store for both listeners
  const myTime = config.myTime?.enabled === true ? openMyTime({ config, dataDir, inboxDir, projectsDirs: [claudeProjectsDir], sessionsDir: site.sessionsDir, tickets: () => store.kept(), kindOf }) : null; myTime?.start(); // T-0429
  // Optional second listener for outside access: login required, header ignored. Off unless config.public is set.
  // Δ 2026-12-19 (T-0143): the inbox door, on the public listener only; config.inbox.tokenHashes holds sha256 hex, never a token.
  const inbox = openInbox({ dir: inboxDir, hashes: config.inbox?.tokenHashes ?? {}, local: site.machine.id, perMinute: Number(config.inbox?.perMinute) > 0 ? Number(config.inbox.perMinute) : 6 });
  const activityRepos = foldersOf(config.repos, home ?? '');
  // 2027-01-01 (T-0425): a public port that cannot be used costs the public listener only: one line, and the desk on this machine goes on, with the page that can fix it.
  const why = (e) => `${e?.code === 'EADDRINUSE' ? 'is in use' : 'cannot be used'} (${e?.code ?? 'error'})`;
  function openPublic() {
    const { port: open } = config.public, at = config.public.host ?? '0.0.0.0', off = (e) => console.error(`Dev Desk public listener is off: port ${open} ${Number(open) === port ? "is the desk's own" : why(e)}. Give another public port, then start again; the desk on this machine goes on`);
    try {
      createDeskServer(store, { dataDir, myTime, viewProjects, ghSync, signIn: signIn?.signIn(true), inbox, accounts, activityDir, activityReader, activityRepos, restarter, publicMode: true, passcodes, secureCookie: Boolean(config.public.secureCookie), sessionHours: config.public.sessionHours, flow, usage, ci, system, claudeUsage, access, prompts, branchesHold, connectors: connectorsDoor, notify, chat, autoMove, layouts, docsThere: Boolean(docs), held, limits })
        .on('error', off).listen(open, at, () => console.log(`Dev Desk public listener on ${at}:${open}`));
    } catch (e) { off(e); } // a number that is no port is thrown, not told
  }
  const samePort = Boolean(config.public) && Number(config.public.port) === port; // then the local desk takes it first
  if (config.public && !samePort) openPublic();
  createDeskServer(store, { dataDir, myTime, viewProjects, ghSync, signIn: signIn?.signIn(false), accounts, activityDir, activityReader, activityRepos, flow, usage, restarter, ci, system, claudeUsage, prompts, branchesHold, connectors: connectorsDoor, notify, chat, autoMove, layouts, docs, handover, held, passcodes, triesFile: handover?.triesFile ?? null, limits })
    .on('error', (e) => { console.error(`Dev Desk cannot start: port ${port} on ${host} ${why(e)}. Stop the program that has it, or set another port in config.json`); process.exit(1); })
    .listen(port, host, () => { console.log(`Dev Desk on http://${host}:${port}`); if (samePort) openPublic(); });
}

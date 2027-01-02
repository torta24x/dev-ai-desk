// Delta 2026-12-25 (T-0269): who may call which route when sign-in is on. Pure: no file, no network, no clock.
// A row only ADDS a refusal: each route keeps its own checks (owner only, passcode, public or not). A new route needs a row
// here; without one a change is refused to everybody (no_rule) and a read is for an admin only.
import { PAGE_RE } from '../public/address.js';

export const KINDS = Object.freeze(['admin', 'view', 'agent']);

const has = (list, name) => Array.isArray(list) && list.includes(name);

// The kind of a person signed in with a passcode, read from the config at each request. Owner first, also for a name that stands in
// agents too: the owner is never locked out. The kind agent comes from a token only (signin-tokens.mjs).
export function personKind(config, name) {
  if (typeof name !== 'string' || !name || !has(config?.users, name)) return null;
  if (has(config.owners, name)) return 'admin';
  return has(config.agents, name) ? null : 'view';
}

const ALL = ['admin', 'view', 'agent'], PEOPLE = ['admin', 'view'], WORK = ['admin', 'agent'], ADMIN = ['admin'];
const row = (id, method, path, allow, more = {}) =>
  Object.freeze({ id, method, path, change: method !== 'GET', doors: 'both', ...more, allow: Object.freeze([...allow]) });
const LOCAL = { doors: 'local' };

// First match wins. Every path is anchored at both ends and is no wider than the route itself (an address from
// new URL() holds no white space, so \s takes nothing away).
export const RULES = Object.freeze([
  // Routes with a gate of their own: nobody has to be signed in.
  row('login-page', 'GET', /^\/login$/, [], { own: true }),
  row('login', 'POST', /^\/login$/, [], { own: true }),
  row('logout', 'POST', /^\/logout$/, [], { own: true }),
  row('forgot', 'POST', /^\/login\/forgot$/, [], { own: true, doors: 'public' }), // 2027-01-01 (T-0437)
  row('reset', 'POST', /^\/login\/reset$/, [], { own: true, doors: 'public' }),
  row('health', 'GET', /^\/api\/health$/, [], { own: true, doors: 'local' }),
  row('inbox', 'POST', /^\/api\/inbox\/[^/\s]*$/, [], { own: true, doors: 'public' }),

  // Pages. The files go by shape: the server serves only the names on its own list, any other stays a 404.
  row('page', 'GET', /^\/(?:index\.html)?$/, PEOPLE),
  row('page-view', 'GET', PAGE_RE, PEOPLE), // Delta 2026-12-29 (T-0326): the addresses of tabs and tickets give the same page file
  row('app-manifest', 'GET', /^\/app\.webmanifest$/, [], { own: true }), // 2027-01-02 (T-0446): what an install asks for, before any sign-in
  row('app-icon', 'GET', /^\/app-(?:180|192|512|maskable-512)\.png$/, [], { own: true }),
  row('asset', 'GET', /^\/[A-Za-z0-9-]+\.(?:js|mjs|css|svg|ico|png|txt)$/, PEOPLE),

  // Board reads.
  row('people', 'GET', /^\/api\/people$/, ADMIN, LOCAL), // with sign-in on nobody picks a name any more
  row('board', 'GET', /^\/api\/board$/, ALL),
  row('ticket', 'GET', /^\/api\/tickets\/T-\d+$/, ALL),
  row('ticket-moves', 'GET', /^\/api\/tickets\/T-\d+\/moves$/, ALL),
  row('ticket-shot', 'GET', /^\/api\/tickets\/T-\d+\/shot$/, PEOPLE), // Delta 2026-12-29 (T-0324): as branch-shot; the route itself refuses a view user
  row('similar', 'GET', /^\/api\/similar$/, ALL),
  row('activity', 'GET', /^\/api\/activity$/, ALL),
  row('reports', 'GET', /^\/api\/reports$/, ALL),
  row('pipeline', 'GET', /^\/api\/pipeline$/, WORK),
  row('flow', 'GET', /^\/api\/flow$/, ALL),
  row('flow-agents', 'GET', /^\/api\/flow\/agents$/, ALL),
  row('flow-tasks', 'GET', /^\/api\/flow\/tasks$/, ALL),
  row('flow-usage', 'GET', /^\/api\/flow\/usage$/, ALL),
  row('flow-agent', 'GET', /^\/api\/flow\/agents\/[^/\s]+$/, ALL),
  row('flow-later', 'GET', /^\/api\/flow\/later$/, ADMIN), // Delta 2027-01-02 (T-0447): one owner's own messages; to others as an address that is not there
  row('system', 'GET', /^\/api\/system$/, WORK),
  row('chainflow', 'GET', /^\/api\/chainflow$/, ALL),
  row('layout', 'GET', /^\/api\/layout$/, PEOPLE),

  // Branches, CI, Machines and Deploy: no page of a view user (owner, 2027-01-01: "Open projects only: board, tickets, activity, reports").
  row('branches', 'GET', /^\/api\/branches$/, ADMIN),
  row('branch-shot', 'GET', /^\/api\/branches\/shot$/, ADMIN),
  row('branch-events', 'GET', /^\/api\/branches\/events$/, ADMIN),
  row('branch-run', 'GET', /^\/api\/branches\/run$/, ADMIN),
  row('ci-runs', 'GET', /^\/api\/ci\/runs$/, ADMIN),
  row('ci-run', 'GET', /^\/api\/ci\/runs\/[^/\s]+$/, ADMIN),
  row('ci-log', 'GET', /^\/api\/ci\/runs\/[^/\s]+\/log$/, ADMIN),
  row('ci-download', 'GET', /^\/api\/ci\/runs\/[^/\s]+\/log\/download$/, ADMIN),

  // Private reads.
  row('accounts', 'GET', /^\/api\/accounts$/, ADMIN),
  row('accounts-live', 'GET', /^\/api\/accounts\/live$/, WORK),
  row('accounts-sessions', 'GET', /^\/api\/accounts\/sessions$/, ADMIN),
  row('docs', 'GET', /^\/api\/docs$/, ADMIN), // both doors: the public one says { on: false }, so the page logs no error
  row('docs-map', 'GET', /^\/api\/docs\/map$/, ADMIN, LOCAL),
  row('docs-file', 'GET', /^\/api\/docs\/file$/, ADMIN, LOCAL),
  row('docs-flows', 'GET', /^\/api\/docs\/flows$/, ADMIN, LOCAL),
  row('docs-graphs', 'GET', /^\/api\/docs\/graphs$/, ADMIN, LOCAL),
  row('docs-graph', 'GET', /^\/api\/docs\/graph$/, ADMIN, LOCAL),
  row('view-projects', 'GET', /^\/api\/view-projects$/, ADMIN), // 2027-01-01
  row('view-projects-set', 'POST', /^\/api\/view-projects$/, ADMIN),
  row('gh-sync', 'GET', /^\/api\/gh-sync$/, ADMIN), // T-0406
  // 2027-01-01 (T-0425): Settings > Connectors. Its route asks for the place, the owner and the passcode as well.
  row('connectors', 'GET', /^\/api\/connectors$/, ADMIN),
  row('connectors-prompt', 'GET', /^\/api\/connectors\/prompt$/, ADMIN),
  row('connector-save', 'POST', /^\/api\/connectors$/, ADMIN),
  row('connector-test', 'POST', /^\/api\/connectors\/test$/, ADMIN),
  row('connector-remove', 'POST', /^\/api\/connectors\/remove$/, ADMIN),
  row('connector-secret', 'POST', /^\/api\/connectors\/secret$/, ADMIN),
  row('connector-import', 'POST', /^\/api\/connectors\/import$/, ADMIN),
  // 2027-01-01 (T-0425): the modules. The route asks for the place, the owner and the passcode as well. The two rows /api/m/ cover each new module.
  row('modules', 'GET', /^\/api\/modules$/, ADMIN),
  row('module-connect', 'POST', /^\/api\/modules\/[a-z][a-z0-9-]{0,30}\/connect$/, ADMIN),
  row('module-disconnect', 'POST', /^\/api\/modules\/[a-z][a-z0-9-]{0,30}\/disconnect$/, ADMIN),
  row('module-test', 'POST', /^\/api\/modules\/[a-z][a-z0-9-]{0,30}\/test$/, ADMIN),
  row('module-secret', 'POST', /^\/api\/modules\/[a-z][a-z0-9-]{0,30}\/secret$/, ADMIN),
  row('module-delete-data', 'POST', /^\/api\/modules\/[a-z][a-z0-9-]{0,30}\/delete-data$/, ADMIN),
  row('m-read', 'GET', /^\/api\/m\/[a-z][a-z0-9-]{0,30}(?:\/[A-Za-z0-9._~/-]{0,200})?$/, ADMIN),
  row('m-change', 'POST', /^\/api\/m\/[a-z][a-z0-9-]{0,30}(?:\/[A-Za-z0-9._~/-]{0,200})?$/, ADMIN),
  row('docs-names', 'GET', /^\/api\/docs\/names$/, ADMIN, LOCAL), // D24 (T-0405): the names of the teams
  row('docs-rename', 'POST', /^\/api\/docs\/names$/, ADMIN, LOCAL),
  row('docs-save', 'POST', /^\/api\/docs\/save$/, ADMIN, LOCAL), // D27 (T-0408): an MD file is changed on the page
  row('chat-sessions', 'GET', /^\/api\/chat\/sessions$/, ADMIN),
  row('chat-rows', 'GET', /^\/api\/chat\/rows$/, ADMIN),
  row('chat-history', 'GET', /^\/api\/chat\/history$/, ADMIN),
  row('chat-audit', 'GET', /^\/api\/chat\/audit$/, ADMIN),
  row('prompts', 'GET', /^\/api\/prompts$/, WORK),
  row('prompt-thread', 'GET', /^\/api\/prompts\/P-\d{4,}$/, WORK, { change: true }), // an agent's read marks the messages delivered
  row('auto-move', 'GET', /^\/api\/auto-move$/, ADMIN, LOCAL),
  row('usage', 'GET', /^\/api\/usage$/, ADMIN),
  row('limits', 'GET', /^\/api\/limits$/, ADMIN),
  row('system-usage', 'GET', /^\/api\/system\/usage$/, WORK),
  row('handover', 'GET', /^\/api\/handover$/, ADMIN, LOCAL),
  row('handover-run', 'GET', /^\/api\/handover\/H-[0-9a-f-]+$/, ADMIN, LOCAL),

  // Changes that agents make too.
  row('ticket-new', 'POST', /^\/api\/tickets$/, WORK),
  row('ticket-set', 'PATCH', /^\/api\/tickets\/T-\d+$/, WORK),
  row('ticket-move', 'POST', /^\/api\/tickets\/T-\d+\/move$/, WORK),
  row('ticket-claim', 'POST', /^\/api\/tickets\/T-\d+\/claim$/, WORK),
  row('ticket-autofill', 'POST', /^\/api\/tickets\/T-\d+\/autofill$/, WORK), // the store still takes it from an agent only
  row('prompt-reply', 'POST', /^\/api\/prompts\/P-\d{4,}\/reply$/, WORK, LOCAL), // so does the prompts route

  // Changes of an owner.
  row('prompt-new', 'POST', /^\/api\/prompts$/, ADMIN),
  row('prompt-message', 'POST', /^\/api\/prompts\/P-\d{4,}\/messages$/, ADMIN),
  row('chat-send', 'POST', /^\/api\/chat\/send$/, ADMIN),
  row('chat-stop', 'POST', /^\/api\/chat\/stop$/, ADMIN),
  row('chat-pick', 'POST', /^\/api\/chat\/pick$/, ADMIN),
  row('chat-switch', 'POST', /^\/api\/chat\/switch$/, ADMIN),
  row('chat-cancel', 'POST', /^\/api\/chat\/cancel$/, ADMIN),
  row('chainflow-set', 'POST', /^\/api\/chainflow$/, ADMIN),
  row('limits-save', 'POST', /^\/api\/limits\/save$/, ADMIN),
  row('limits-switch', 'POST', /^\/api\/limits\/switch$/, ADMIN), // the limits route itself refuses the local address
  row('reports-switch', 'POST', /^\/api\/reports\/switch$/, ADMIN),
  row('limits-resume', 'POST', /^\/api\/limits\/resume$/, ADMIN),
  row('account-login', 'POST', /^\/api\/accounts\/login$/, ADMIN),
  row('account-code', 'POST', /^\/api\/accounts\/login\/[0-9a-f-]{36}\/code$/, ADMIN),
  row('account-use', 'POST', /^\/api\/accounts\/[A-Za-z0-9_-]+\/use$/, ADMIN),
  row('accounts-restart', 'POST', /^\/api\/accounts\/restart-sessions$/, ADMIN),
  row('layout-set', 'POST', /^\/api\/layout$/, ADMIN),
  row('system-refresh', 'POST', /^\/api\/system\/refresh$/, ADMIN),
  row('keepers', 'GET', /^\/api\/keepers$/, ADMIN), // T-0432 NH: the Keepers block of the System page
  row('keepers-switch', 'POST', /^\/api\/keepers\/switch$/, ADMIN), // Pause and Play: an owner, from the desk's own page; the route asks both
  row('usage-refresh', 'POST', /^\/api\/usage\/refresh$/, ADMIN),
  row('handover-start', 'POST', /^\/api\/handover\/start$/, ADMIN, LOCAL),
  row('handover-dry-run', 'POST', /^\/api\/handover\/dry-run$/, ADMIN, LOCAL),
  row('handover-order', 'POST', /^\/api\/handover\/H-[0-9a-f-]+\/(?:continue|abort|accept-all|close|back-out|back|session)$/, ADMIN, LOCAL),

  // T-0429: the owner's own time. No view user and no agent reads it; an agent may only hand in the time of an answer, on this machine.
  row('my-time', 'GET', /^\/api\/my-time$/, ADMIN),
  row('my-time-bar', 'GET', /^\/api\/my-time\/bar$/, ADMIN),
  row('my-time-set', 'POST', /^\/api\/my-time\/(?:groups|timer|beat|dismiss|delete)$/, ADMIN),
  row('my-time-moment', 'POST', /^\/api\/my-time\/(?:moment|slots)$/, WORK, LOCAL),
]);

const asRead = (method) => (method === 'HEAD' ? 'GET' : method);

export function ruleFor(method, path) {
  const m = asRead(method);
  return typeof path === 'string' ? RULES.find((r) => r.method === m && r.path.test(path)) ?? null : null;
}

const no = (status, code) => ({ ok: false, status, code });
const notYours = (kind) => no(403, kind === 'view' ? 'view_only' : 'agent_scope');

// kind: from personKind, or 'agent' for a good token (signin-tokens.mjs tokenNameFault), anything else is nobody. -> { ok: true, rule } | { ok: false, status, code }
export function decide({ kind, method, path, publicMode = false }) {
  const rule = ruleFor(method, path), here = rule !== null && (rule.doors === 'both' || rule.doors === (publicMode ? 'public' : 'local'));
  if (rule?.own && here) return { ok: true, rule };
  if (!KINDS.includes(kind)) return no(401, 'not_signed_in');
  if (!rule) {
    if (asRead(method) !== 'GET') return no(403, 'no_rule');
    return kind === 'admin' ? { ok: true, rule: null } : notYours(kind);
  }
  if (!here) return no(404, 'not_found');
  return rule.allow.includes(kind) ? { ok: true, rule } : notYours(kind);
}

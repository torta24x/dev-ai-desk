// Delta 2026-12-25 (T-0256): the one door for what a guest gets. A guest is a person who signed in on the public listener
// and is not an owner, or (T-0269) a user of kind view. He gets nothing of a project that is not open, and no folder,
// command or machine address. Closed by default: a route with no row in GUEST_ROUTES answers a guest 404.
// Pure: no file, clock, network or environment. The filters of the big answers are in guest-flow.mjs and guest-misc.mjs.
import { repoName } from './repos.mjs';
import { masked } from './branches-api.mjs';
import { guestActivity, guestBoardActivity, guestFlow, guestFlowAgent, guestFlowAgents, guestFlowTasks, guestFlowUsage } from './guest-flow.mjs';
import { guestAccounts, guestLimits, guestPipeline, guestReports, guestSystem, guestSystemUsage, guestUsage } from './guest-misc.mjs';

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const list = (v) => (Array.isArray(v) ? v : []);

// kind is not given today: then the listener and config.owners decide. A kind nobody knows is a guest.
export function guestOf(config, { who, publicMode = false, kind } = {}) {
  if (kind === undefined || kind === null) return Boolean(publicMode) && !list(config?.owners).includes(who);
  return kind !== 'admin' && kind !== 'agent';
}

// Open = the Branches rows that carry the name (as `name` or as the last folder of `dir`) all say private: false.
// A name in no row is private. Worked out once for each config object.
const rowNames = (row) => [repoName(row?.name), repoName(row?.dir)].filter(Boolean);
const known = new WeakMap(), ticked = new WeakMap();
// Delta 2027-01-01 (T-0269): the projects that an owner ticked for view users (view-projects.mjs). The newest tick counts, also over a row of the config.
export function tickOpen(config, { open = [], hidden = [] }) { ticked.set(config, { open, hidden }); known.delete(config); placesKept.delete(config); }
function projectsOf(config) {
  if (!isObject(config)) return { words: null, openOf: { has: () => false } };
  if (known.has(config)) return known.get(config);
  const open = new Set(), hidden = new Set();
  for (const row of list(config.branches?.repos)) for (const n of rowNames(row)) (row.private === false ? open : hidden).add(n);
  for (const n of hidden) open.delete(n);
  const t = ticked.get(config); for (const n of t?.hidden ?? []) if (!open.has(n)) hidden.add(n); for (const n of t?.open ?? []) { open.add(n); hidden.delete(n); }
  const found = { open, words: wordRule(open, hidden), openOf: { has: (name) => { const n = repoName(name); return n !== null && open.has(n); } } }; known.set(config, found); return found;
}
export const openOf = (config) => projectsOf(config).openOf;

// Free text of an open ticket can name a hidden project. The longest name wins, so an open name is never cut by a
// hidden one inside it. A hyphen ends a word: beta in beta-login is found.
const plain = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function wordRule(open, hidden) {
  if (!hidden.size) return null;
  const names = [...hidden, ...open].sort((a, b) => b.length - a.length).map(plain).join('|');
  const find = new RegExp(`(?<![\\w])(?:personal-)?(${names})(?![\\w])`, 'gi');
  const lower = new Set([...hidden].map((n) => n.toLowerCase()));
  const near = (s) => { const low = s.toLowerCase(); for (const n of lower) if (low.includes(n)) return true; return false; }; // cheap look first
  return { text: (s) => !near(s) ? s : s.replace(find, (m, n) => (open.has(n) || !lower.has(n.toLowerCase()) ? m : '[project]')),
    key: (s) => s.replace(find, (m, n) => (hidden.has(n) ? '[project]' : m)) };
}

// What the config and the desk (place() of server.mjs: { folders, machines }) know of this machine. A folder is any text of the config that is a path
// from the root or from ~; it goes with all that is under it. Kept for one config while the desk names the same places.
const textsOf = (v) => (typeof v === 'string' ? [v] : v !== null && typeof v === 'object' ? Object.values(v).flatMap(textsOf) : []);
const PRIVATE_END = '(?:lan|local|internal|ts\\.net|arpa|corp|home)', PRIVATE_HOST = new RegExp(`^(?:[^.]+|.+\\.${PRIVATE_END})\\.?$`, 'i');
const placesKept = new WeakMap();
function placesOf(config, place) {
  const { folders = [], machines = [] } = place?.() ?? {}, asked = JSON.stringify([folders, machines]); const kept = isObject(config) ? placesKept.get(config) : null; if (kept?.asked === asked) return kept;
  const dirs = [...textsOf(config), ...list(folders)].filter((s) => typeof s === 'string' && /^(?:\/|~\/)[^\n]*$/.test(s)).map((s) => s.split('*')[0].replace(/\/+$/, '')).filter((s) => /^~?\/[^/]/.test(s));
  const hosts = [config?.host, config?.public?.host, ...list(config?.allowedHosts)].filter((h) => typeof h === 'string' && /[a-z]/i.test(h) && PRIVATE_HOST.test(h));
  const names = [config?.system?.name, ...list(config?.system?.machines), ...Object.keys(config?.inbox?.tokenHashes ?? {}), ...hosts, ...list(machines)].filter((n) => typeof n === 'string' && n.trim().length > 1).map((n) => n.trim());
  const { open } = projectsOf(config); const all = [...new Set(names.flatMap((n) => [n, n.split('.')[0]]))].filter((n) => n.length > 1 && !/^localhost$/i.test(n) && ![...open].some((o) => o.toLowerCase() === n.toLowerCase()));
  const longest = (l) => [...new Set(l)].sort((a, b) => b.length - a.length).map(plain).join('|');
  const found = { asked, folder: dirs.length ? new RegExp(`(?<![\\w./-])(?:${longest(dirs)})[^\\s"'\`)]*`, 'g') : null, low: all.map((n) => n.toLowerCase()),
    machine: all.length ? new RegExp(`(?<!\\w)(?:${longest(all)})(?!\\w)`, 'gi') : null };
  if (isObject(config)) placesKept.set(config, found); return found;
}

// Machine addresses: every link that is not https, an IPv4 with or without a port, localhost. A version of four parts
// reads as an address; three parts, or a letter before it (v1.2.3.4), do not.
const LINK = /\b([a-z][a-z0-9+.-]*):\/\/[^\s"'`<>)]+/gi;
const PART = '(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)';
const HOST = new RegExp(`(?:[\\w.+-]+@)?(?:(?<![A-Za-z0-9_]|\\d\\.)${PART}(?:\\.${PART}){3}(?!\\.?\\d)|(?<![\\w.-])localhost(?![\\w-]))(?::\\d+)?`, 'gi');
// Folders that masked() leaves: after a colon (host:/tmp/x), under $HOME, and the folder names of the session logs.
// Not each text that starts with a slash: tickets name routes (/api/flow) and those must stay readable. Also ~name/ and drive letters.
const FOLDER = /(?<![\w./-])(?:~(?:[A-Za-z_][\w.-]*)?|\$\{?HOME\}?|\/(?:tmp|var|etc|opt|mnt|srv|usr|private|Volumes|media|run|data|code|workspaces?|nix|Applications|Library|System|lib|lib64|app|proc|sys|dev|boot|snap|bin|sbin))\/[^\s"'`)]*|(?<![\w-])-(?:home|Users|root|tmp)-[\w.-]+/g;
const DRIVE = /(?<![A-Za-z0-9])[A-Za-z]:(?:\\|\/(?!\/))[^\s"'`)]*/g;
// Names of machines that no list knows: user@host, a name with a port of four digits or more (a file with its line is none), a name with a private ending.
const USER_AT = /(?<![\w.@/+-])[A-Za-z_][\w.+-]*@(?!(?:latest|next)\b)[A-Za-z][\w-]*(?![\w@])/g;
const WITH_PORT = /(?<![\w./@:-])(?!T-\d)([A-Za-z][\w-]*(?:\.[\w-]+)*):\d{4,5}(?!\d)/g, NO_HOST = /^(?:lines?|rows?|pr|issue|count|total|size|pid|port|at)$|\.(?:[cm]?[jt]sx?|json|css|html|md|sql|sh|py|ya?ml|txt|log|toml|lock|svg)$/i;
const PRIVATE_NAME = /(?<![\w.@/-])(?:[\w-]+\.)+(?:lan|local|internal|ts\.net|arpa|corp)(?![\w-]|\.\w)(?::\d+)?/gi;
const httpsHost = (link) => /^https:\/\/(?:[^/?#@]*@)?([^/?#:]*)/i.exec(link)[1];
// A branch name writes T-0072 as t0072. Without the hyphen only four digits or more count: T1 is a test id.
const TICKET = /(?<![A-Za-z0-9])T(?:-(\d+)|(\d{4,}))(?!\d)/gi;
// IPv6: in brackets with or without a port, or bare; bare it needs a digit, so a::b in code is none.
const G6 = '[0-9a-f]{1,4}', FULL6 = `(?:${G6}:){7}${G6}`, SHORT6 = `(?:${G6}(?::${G6})*)?::(?:${G6}(?::${G6})*)?`;
const HOST6 = new RegExp(`(?<![\\w:.])(?:\\[(?:${FULL6}|${SHORT6})(?:%\\w+)?\\](?::\\d+)?|(?:${FULL6}|(?=[a-f:]*\\d)${SHORT6})(?![\\w:]))`, 'gi');
const REF_KEYS = new Set(['branch', 'base', 'ref']); // as in masked(): a branch name keeps its slashes
const isRef = (key, s) => REF_KEYS.has(key) && !/^[~/$-]|[\s:]/.test(s);
// Each rule runs only on a text that can hold its sign: the Flow answer has thousands of short texts, polled.
const MAY_HOST = /\d\.\d{1,3}\.\d{1,3}\.\d|localhost/i, MAY_MASK = /[/@]|gh[opsur]_|github_pat_|sk-ant-/, MAY_FOLDER = /[/\\]|-(?:home|Users|root|tmp)-/, MAY_TICKET = /T-?\d/i, MAY_HOST6 = /::|(?:[0-9a-f]{1,4}:){7}/i, MAY_PORT = /[\w-]:\d{4}/, MAY_NAME = /\.(?:lan|local|internal|ts\.net|arpa|corp)/i;
function cleanText(s, key, { words, open, places }, isKey = false) {
  let out = s; const ref = isRef(key, s);
  if (out.includes('://')) out = out.replace(LINK, (m, scheme) => (scheme.toLowerCase() === 'https' && (httpsHost(m).startsWith('[') || !PRIVATE_HOST.test(httpsHost(m))) ? m : '[address]'));
  if (places.folder && !ref && out.includes('/')) out = out.replace(places.folder, '[path]');
  if (MAY_HOST.test(out)) out = out.replace(HOST, '[address]');
  if (MAY_HOST6.test(out)) out = out.replace(HOST6, '[address]');
  if (MAY_MASK.test(out)) out = masked(out, out.includes('@'), ref ? key : '');
  if (!ref && MAY_FOLDER.test(out)) out = out.replace(FOLDER, '[path]').replace(DRIVE, '[path]');
  if (out.includes('@')) out = out.replace(USER_AT, '[address]');
  if (MAY_PORT.test(out)) out = out.replace(WITH_PORT, (m, name) => (NO_HOST.test(name) ? m : '[address]'));
  if (MAY_NAME.test(out)) out = out.replace(PRIVATE_NAME, '[address]');
  if (places.machine && !ref) { const low = out.toLowerCase(); if (places.low.some((n) => low.includes(n))) out = out.replace(places.machine, '[machine]'); } // a branch name keeps its words: the pages join by it
  if (MAY_TICKET.test(out)) out = out.replace(TICKET, (m, n, bare) => (open.has(Number(n ?? bare)) ? m : 'T-[hidden]'));
  return words ? words[isKey ? 'key' : 'text'](out) : out;
}
function clean(v, rules, key = '') {
  if (typeof v === 'string') {
    if (v.length > 40 || REF_KEYS.has(key)) return cleanText(v, key, rules);
    let out = rules.texts.get(v); // states, models, keys: few texts, thousands of times
    if (out === undefined) rules.texts.set(v, out = cleanText(v, key, rules));
    return out;
  }
  if (Array.isArray(v)) return v.map((x) => clean(x, rules));
  if (!isObject(v)) return v;
  const out = {};
  for (const k of Object.keys(v)) {
    let name = rules.keys.get(k); // the same few keys come thousands of times
    if (name === undefined) rules.keys.set(k, name = cleanText(k, '', rules, true));
    if (name === '__proto__') continue;
    out[name] = clean(v[k], rules, k);
  }
  return out;
}

// ---- the ticket answers -------------------------------------------------------------------------------------------
const without = (o, keys) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
const PAUSE_FILES = ['pauseFile', 'pauseFiles', 'lastPauseFile', 'pauseLine'];
const LOOP_FIELDS = ['expectedSheet', 'testRuns', 'testVerdict']; // Delta 2026-12-29 (T-0391)
const LOOP_ACTIONS = ['sheet', 'runs'];
// Delta 2027-01-02 (T-0450): the name of the field that holds a decision page goes too.
const bareDetail = (d) => { const out = without(d, ['prompt', ...PAUSE_FILES]); if (Array.isArray(out.fields)) out.fields = out.fields.filter((k) => k !== 'decide'); return out; };
const bareTicket = (t) => {
  const out = { ...t };
  if (isObject(t.fields)) {
    // Delta 2026-12-29 (T-0391): the run pictures are taken out of beforeAfter BEFORE testRuns goes, then the 3 fields of the test loop; closedBy and closedAt go too (T-0393).
    const runShots = new Set(list(t.fields.testRuns).map((r) => r?.shot).filter((s) => typeof s === 'string'));
    out.fields = without(t.fields, [...PAUSE_FILES, ...LOOP_FIELDS, 'closedBy', 'closedAt', 'decide']);
    if (Array.isArray(t.fields.beforeAfter) && runShots.size) {
      const kept = t.fields.beforeAfter.filter((x) => !(typeof x === 'string' && runShots.has(x)));
      if (kept.length) out.fields.beforeAfter = kept; else delete out.fields.beforeAfter;
    }
  }
  if (isObject(t.action)) out.action = without(t.action, ['prompt']);
  if (Array.isArray(t.history)) {
    // What was written before the ticket came to its project belongs to the project it was in.
    const from = t.history.findLastIndex((h) => isObject(h?.detail) && Object.hasOwn(h.detail, 'repo'));
    out.history = t.history.slice(Math.max(from, 0)).filter((h) => !LOOP_ACTIONS.includes(h?.action)).map((h) => (isObject(h?.detail) ? { ...h, detail: bareDetail(h.detail) } : h));
  }
  return out;
};
const readTicket = (t, see) => (see.ticketOpen(t) ? bareTicket(t) : null);
const writtenTicket = (t, see) => (see.ticketOpen(t) ? bareTicket(t) : { key: t?.key, status: t?.status }); // the writer's own, now or from the start in no open project
// The levels are a tree by id; a ticket names its three by name.
function levelsOf(levels, tickets) {
  const keep = new Set();
  const find = (kind, name, parent) => levels.find((l) => l.kind === kind && l.name === name && (l.parentId ?? null) === parent);
  for (const t of tickets) {
    let parent = null;
    for (const kind of ['version', 'category', 'feature']) { const l = find(kind, t[kind], parent); if (!l) break; keep.add(l); parent = l.id; }
  }
  return levels.filter((l) => keep.has(l));
}
// A new key of the board answer is left out until it stands here.
const BOARD_KEEP = ['config', 'me', 'viewer', 'statuses', 'moves', 'prompt', 'chat'];
const guestBoard = (body, see) => {
  const out = {};
  // tokensSpent is summed by branch name alone, and two projects can share one: not known for a guest
  out.tickets = list(body.tickets).filter(see.ticketOpen).map((t) => ({ ...bareTicket(t), tokensSpent: null }));
  for (const k of ['bases', ...BOARD_KEEP]) if (Object.hasOwn(body, k)) out[k] = body[k];
  out.levels = levelsOf(list(body.levels), out.tickets);
  out.activity = guestBoardActivity(body.activity, see);
  return out;
};
const guestSimilar = (body, see) => list(body).filter((r) => see.keyOpen(r?.key));

// ---- the routes ---------------------------------------------------------------------------------------------------
// how: a filter (body, see) -> body (null = 404 with `gone`), 'scrub' (text only), 'own' (the route has its own guard,
// tested in `proof`), 'refuse' (never runs for a guest). keep: top level keys that are not scrubbed.
const row = (method, path, how, more = {}) => Object.freeze({ method, path, how, ...more });
const own = (method, path, proof) => row(method, path, 'own', { proof: `test/${proof}.test.mjs` });
const NO_KEY = Object.freeze({ error: 'not_found', message: 'no ticket T-[hidden]', reason: 'No such ticket' }); // as an unknown key reads after scrub
export const GUEST_ROUTES = Object.freeze([
  row('GET', /^\/api\/board$/, guestBoard, { keep: BOARD_KEEP }),
  row('GET', /^\/api\/tickets\/T-\d+$/, readTicket, { gone: NO_KEY }),
  row('PATCH', /^\/api\/tickets\/T-\d+$/, writtenTicket, { keep: ['key'] }),
  row('GET', /^\/api\/tickets\/T-\d+\/moves$/, 'scrub'),
  own('GET', /^\/api\/tickets\/T-\d+\/shot$/, 'crd-t6-ticket-shot-route'), // Delta 2026-12-29 (T-0324)
  row('POST', /^\/api\/tickets\/T-\d+\/(?:move|autofill)$/, writtenTicket, { keep: ['key'] }),
  row('POST', /^\/api\/tickets\/T-\d+\/claim$/, 'refuse'), // claims are made by agents, and a clash names the files of hidden tickets
  row('POST', /^\/api\/tickets$/, writtenTicket, { keep: ['key'] }),
  row('GET', /^\/api\/similar$/, guestSimilar),
  row('GET', /^\/api\/activity$/, guestActivity),
  row('GET', /^\/api\/flow$/, guestFlow),
  row('GET', /^\/api\/flow\/agents$/, guestFlowAgents),
  row('GET', /^\/api\/flow\/tasks$/, guestFlowTasks),
  row('GET', /^\/api\/flow\/agents\/[^/]+$/, guestFlowAgent, { gone: Object.freeze({ error: 'not_found', message: 'no such agent', reason: 'No such ticket' }) }),
  row('GET', /^\/api\/flow\/usage$/, guestFlowUsage),
  row('GET', /^\/api\/flow\/later$/, 'refuse'), // Delta 2027-01-02 (T-0447): one owner's own messages
  row('GET', /^\/api\/system$/, guestSystem),
  row('POST', /^\/api\/system\/refresh$/, 'refuse'), // it writes a stamp file, and its answer tells whether a machine name is right
  row('GET', /^\/api\/system\/usage$/, guestSystemUsage),
  row('GET', /^\/api\/pipeline$/, guestPipeline),
  row('GET', /^\/api\/reports$/, guestReports),
  row('GET', /^\/api\/usage$/, guestUsage),
  row('GET', /^\/api\/limits$/, guestLimits),
  row('GET', /^\/api\/accounts$/, guestAccounts),
  row('GET', /^\/api\/chainflow$/, 'scrub'),
  own('POST', /^\/api\/chainflow$/, 'chain-flow-switch'),
  // Each address by itself: a new one under the same start has no guard yet, so it has no row and is closed.
  own('GET', /^\/api\/branches(?:\/(?:shot|events|run))?$/, 'brn-t28-hidden-and-guests'),
  own('GET', /^\/api\/chat(?:\/(?:sessions|rows|history|audit))?$/, 'cht-t5-gates'),
  own('POST', /^\/api\/chat\/(?:send|stop|pick|switch|cancel)$/, 'cht-t5-gates'),
  own('GET', /^\/api\/docs(?:\/(?:map|file|flows))?$/, 'doc-t3-privacy'),
  own('GET', /^\/api\/layout$/, 'win-t5-layout-api'),
  own('POST', /^\/api\/layout$/, 'win-t5-layout-api'),
  own('GET', /^\/api\/prompts(?:\/P-\d{4,}(?:\/messages)?)?$/, 'prm-t5-prompt-flag-owner'),
  own('POST', /^\/api\/prompts(?:\/P-\d{4,}\/(?:messages|reply))?$/, 'prm-t5-prompt-flag-owner'),
  own('GET', /^\/api\/ci\/runs(?:\/[^/]+(?:\/log(?:\/download)?)?)?$/, 'ci-api'),
  own('GET', /^\/api\/accounts\/(?:live|sessions)$/, 'accounts-switch'),
  own('GET', /^\/api\/auto-move$/, 'bmv-t15-mode'),
  own('GET', /^\/api\/people$/, 'public'),
  // 2027-01-01 (T-0425): the modules: the route answers an owner only, 404 to a guest
  own('GET', /^\/api\/modules$/, 'mod-t6-routes'),
  own('POST', /^\/api\/modules\/[a-z][a-z0-9-]{0,30}\/(?:connect|disconnect|test|secret|delete-data)$/, 'mod-t6-routes'),
  own('GET', /^\/api\/m\/[a-z][a-z0-9-]{0,30}(?:\/[A-Za-z0-9._~/-]{0,200})?$/, 'mod-t6-routes'),
  own('POST', /^\/api\/m\/[a-z][a-z0-9-]{0,30}(?:\/[A-Za-z0-9._~/-]{0,200})?$/, 'mod-t6-routes'),
  row('POST', /^\/api\/usage\/refresh$/, 'refuse'), // it reads the customer database
]);
export const routeOf = (method, path) => GUEST_ROUTES.find((r) => r.method === method && r.path.test(path)) ?? null;

// What a guest sends: each value, at any depth, that is a ticket key and nothing else (or a row of keys). A key inside a sentence is only text.
const KEY = /^(?:T-\d+|T\d{4,})$/i;
const keysIn = (v) => textsOf(v).flatMap((s) => { const parts = s.trim().split(/[\s,;]+/); return parts.every((p) => KEY.test(p)) ? parts : []; });

// ---- one request --------------------------------------------------------------------------------------------------
const NONE = Object.freeze({ error: 'not_found' });
const yes = () => true;
export function guestSee(config, { who, publicMode = false, kind, tickets = () => [], place = null } = {}) {
  if (!guestOf(config, { who, publicMode, kind })) {
    const same = (_method, _path, status, body) => ({ status, body });
    return { guest: false, open: yes, ticketOpen: yes, keyOpen: yes, rowOpen: yes, runOpen: yes, openTickets: () => list(tickets()),
      closed: () => false, refusal: () => null, pass: same, scrub: (v) => v, answer: same };
  }
  const { words } = projectsOf(config); const open = openOf(config).has;
  let rows = null, numbers = null; // the tickets are read once, when a rule first needs them
  const ticketOpen = (t) => open(t?.repo);
  const openTickets = () => (rows ??= list(tickets()).filter(ticketOpen));
  const openNumbers = () => (numbers ??= new Set(openTickets().map((t) => Number(String(t.key).slice(2)))));
  const keyOpen = (key) => { const m = /^T-(\d+)$/.exec(typeof key === 'string' ? key : ''); return m !== null && openNumbers().has(Number(m[1])); };
  const none = (key) => key === undefined || key === null || key === '';
  const rowOpen = (r) => open(r?.repo) && (none(r.ticket) || keyOpen(r.ticket));
  const runOpen = (r) => rowOpen(r) && [r.ticketKey, r.starter?.ticket].every((k) => none(k) || keyOpen(k));
  let places = null;
  const rules = { words, get places() { return (places ??= placesOf(config, place)); }, keys: new Map(), texts: new Map(), open: { has: (n) => openNumbers().has(n) } };
  const scrub = (v) => clean(v, rules);

  const see = { guest: true, open, ticketOpen, keyOpen, rowOpen, runOpen, openTickets, scrub };
  see.closed = (method, path) => { if (method === 'GET') return false; const r = routeOf(method, path); return !r || r.how === 'refuse'; };
  // Before the verb runs: null, or the refusal { code, message, reason }. Hidden and not there read the same.
  see.refusal = (path, body) => {
    const key = keysIn(body).find((k) => !openNumbers().has(Number(k.replace(/\D/g, ''))));
    if (key) return { code: 'not_found', message: `no ticket ${key}`, reason: 'No such ticket' };
    const repo = /^\/api\/tickets(?:\/T-\d+)?$/.test(path) && isObject(body) && typeof body.repo === 'string' ? body.repo.trim() : '';
    return repo && !open(repo) ? { code: 'not_found', message: 'no such project', reason: 'No such project' } : null;
  };
  const step = (method, path, status, body) => {
    const r = routeOf(method, path);
    if (!(status >= 200 && status < 300)) return { status, body, r: null };
    if (!r || r.how === 'refuse') return { status: 404, body: NONE, r: null };
    if (typeof r.how !== 'function') return { status, body, r };
    const out = r.how(body, see);
    return out === null || out === undefined ? { status: 404, body: r.gone ?? NONE, r: null } : { status, body: out, r };
  };
  see.pass = (method, path, status, body) => { const g = step(method, path, status, body); return { status: g.status, body: g.body }; };
  see.answer = (method, path, status, body) => {
    const g = step(method, path, status, body);
    if (g.r?.how === 'own') return { status: g.status, body: g.body };
    const out = scrub(g.body);
    if (g.r?.keep && isObject(g.body)) for (const k of g.r.keep) if (Object.hasOwn(g.body, k) && g.body[k] !== undefined) out[k] = g.body[k];
    return { status: g.status, body: out };
  };
  return see;
}

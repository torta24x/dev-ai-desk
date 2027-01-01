// Connectors (T-0425): the one shape that the store, the page, the command, the installer prompt and the tests share.
// Pure. A fault is { at, code }: at = a place ("connectors[2].token"), never a value and never the name of an unknown key.
// Where Claude Code keeps its files when nobody says otherwise: the one place of this name. No import in this file: the reporter of another machine carries it alone.
export const CLAUDE_HOME = '~/.claude', ACCOUNTS_HOME = `${CLAUDE_HOME}-accounts`;
// The name of the product, in this one place. A desk with a title in its config shows that one.
export const PRODUCT = 'Dev-orch';
export const VERSION = 1, LATER = 'set later';
// This machine in a record that names none. The names of before (flow.oldNames in the config) are read by siteOf and isHere.
export const HERE = 'local';
export const LIMITS = Object.freeze({ fileBytes: 200_000, connectors: 60, name: 60, text: 300, secretBytes: 4096,
  perKind: Object.freeze({ server: 10, repo: 30, github: 5, claude: 1, public: 1, notify: 1 }) });
// Never the id of a connector's machine: the collector reads these names as this machine or as no machine (collector.mjs:410, :455; branch-stages.mjs:365).
export const NOT_MACHINES = Object.freeze([HERE, 'reports', 'reports-switch', 'reports-runs', 'github']);

const CTRL = /[\u0000-\u001f\u007f-\u009f]/;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = (v, max = LIMITS.text) => typeof v === 'string' && v.length >= 1 && v.length <= max && !CTRL.test(v) && v === v.trim();
const noDots = (v) => !v.split('/').includes('..');
// type -> true when the value may be stored. No type takes a text that starts with "-" (an argument of a child).
const plain = (v, max) => str(v, max) && !v.startsWith('-');
export const TYPES = Object.freeze({
  text: (v) => plain(v, LIMITS.name),
  host: (v) => str(v, 253) && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(v),                     // as SSH_HOST, branch-read.mjs:281
  port: (v) => Number.isInteger(v) && v >= 1 && v <= 65535,
  user: (v) => str(v, 32) && /^[A-Za-z_][A-Za-z0-9_.-]*$/.test(v),                         // an ssh user; no "@"
  login: (v) => str(v, 39) && /^[A-Za-z0-9](?:[A-Za-z0-9-]*)$/.test(v),                    // a GitHub login, gh-sync-start.mjs:8
  path: (v) => str(v) && (/^\/[^\n]+$/.test(v) || /^~\/[^\n]+$/.test(v)) && noDots(v),     // this machine: from the root or from ~
  sshpath: (v) => str(v) && /^\/[A-Za-z0-9._/-]+$/.test(v) && !v.includes('..'),           // the other machine, as sshAllowed: no ".." anywhere
  url: (v) => str(v) && cleanUrl(v) !== null,
  slug: (v) => str(v, 121) && /^[A-Za-z0-9_][A-Za-z0-9._-]{0,59}\/[A-Za-z0-9._-]{1,60}$/.test(v), // as SLUG, branches.mjs:30
  ref: (v) => str(v, 100) && /^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(v) && !v.includes('..') && !v.includes('//'), // as REF and checkRepo, branches.mjs
  remote: (v) => str(v, 40) && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(v),
  machine: (v) => str(v, 20) && /^[a-z0-9-]+$/.test(v) && !NOT_MACHINES.includes(v),       // inbox-api.mjs:14
  sha256: (v) => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v),                         // the hash of a token, never the token
  words: (v) => Array.isArray(v) && v.length <= 20 && v.every((x) => plain(x, 100)),
  flag: (v) => typeof v === 'boolean',
});
// https://host[:port][/path] or http://..., or git@host:owner/name(.git). No user:password@, no ?query, no #part: a token hides there.
function cleanUrl(v) {
  if (/^[A-Za-z0-9_][A-Za-z0-9_-]{0,31}@[A-Za-z0-9][A-Za-z0-9.-]{0,252}:[A-Za-z0-9._/-]{1,200}$/.test(v)) return v;
  let u; try { u = new URL(v); } catch { return null; }
  if (!['https:', 'http:'].includes(u.protocol) || u.username || u.password || u.search || u.hash) return null;
  return v;
}
const f = (key, label, type, more = {}) => Object.freeze({ key, label, type, required: false, secret: false, address: false, ...more });
// address: true = where a secret would be sent. A change of such a field drops the secret of the connector (A17).
export const KINDS = Object.freeze({
  server: Object.freeze({ label: 'Server', optional: false, restart: true, fields: Object.freeze([
    f('host', 'Host', 'host', { required: true }), f('port', 'Port', 'port'), f('user', 'User', 'user'), f('keyPath', 'Key file', 'path'),
    f('deployFile', 'File with the live commit', 'sshpath'), f('machine', 'Machine id', 'machine'), f('inboxHash', 'Inbox token (sha256)', 'sha256')]) }),
  repo: Object.freeze({ label: 'Repo', optional: false, restart: false, fields: Object.freeze([
    f('path', 'Folder', 'path'), f('url', 'Git URL', 'url'), f('remote', 'Remote', 'remote'), f('github', 'GitHub repo', 'slug'),
    f('dev', 'Dev branch', 'ref'), f('main', 'Main branch', 'ref'), f('ci', 'CI workflows', 'words'), f('server', 'Server', 'text'), f('private', 'Private', 'flag')]) }),
  github: Object.freeze({ label: 'GitHub', optional: false, restart: true, fields: Object.freeze([
    f('login', 'Login', 'login', { required: true, address: true }), f('configDir', 'gh folder', 'path', { address: true }),
    f('token', 'Token', 'text', { secret: true })]) }),
  claude: Object.freeze({ label: 'Claude account', optional: false, restart: true, fields: Object.freeze([
    f('configDir', 'Claude folder', 'path', { required: true }), f('accountsDir', 'Saved accounts folder', 'path')]) }),
  public: Object.freeze({ label: 'Public URL', optional: true, restart: true, fields: Object.freeze([
    f('url', 'Address', 'url', { required: true }), f('port', 'Port of the public listener', 'port')]) }),
  notify: Object.freeze({ label: 'Notify', optional: true, restart: false, fields: Object.freeze([
    f('url', 'Webhook address', 'url', { secret: true })]) }),
});
export const KIND_IDS = Object.freeze(Object.keys(KINDS));
const REPO_NAME = /^[A-Za-z0-9._ -]{1,40}$/;       // as NAME, branches.mjs: Branches leaves out a project with any other name
const OWN = new Set(['kind', 'name']);            // every connector; the store adds id, secrets, test, addedAt, changedAt
const STORE_KEYS = new Set(['id', 'secrets', 'test', 'addedAt', 'changedAt']);

// A value that looks like a secret, in a field that is none. Fixed shapes only; the store adds ci-redact.mjs on top (it is not pure to import here).
const TOKEN = [/gh[pousr]_[A-Za-z0-9]{20,}/, /github_pat_[A-Za-z0-9_]{20,}/, /AKIA[A-Z0-9]{16}/, /AIza[A-Za-z0-9_-]{30}/, /sk-[A-Za-z0-9_-]{20,}/,
  /xox[abprs]-[A-Za-z0-9-]{10,}/, /dsk_[A-Za-z0-9_-]{43}/, /-----BEGIN [A-Z ]*PRIVATE KEY/, /hooks\.slack\.com\/services\//i, /discord(?:app)?\.com\/api\/webhooks\//i,
  /api\.telegram\.org\/bot/i];
// 40 or more signs of one run with a digit, a small and a capital letter: a key, not a name (a long branch name has "/" or no capital).
const RANDOM = (v) => /^[A-Za-z0-9+_=-]{40,}$/.test(v) && /\d/.test(v) && /[a-z]/.test(v) && /[A-Z]/.test(v);
export const looksSecret = (v) => (Array.isArray(v) ? v.some(looksSecret) : typeof v === 'string' && (TOKEN.some((re) => re.test(v)) || RANDOM(v)));
export const sameName = (a, b) => String(a).toLowerCase().replace(/[\s_]+/g, '-') === String(b).toLowerCase().replace(/[\s_]+/g, '-'); // as view-projects.mjs:10

// One connector as a person or a file gives it. stored: true = a row of connectors.json (id, secrets, test are allowed and not looked at here).
// -> [{ at, code }]; empty = good. Codes: not_object, bad_kind, bad_name, unknown_key, bad_value, missing, secret_in_file, looks_secret,
//    need_path_or_url, reserved_machine, hash_needs_machine.
export function checkConnector(c, { at = 'connector', stored = false } = {}) {
  const faults = [], say = (key, code) => faults.push({ at: key ? `${at}.${key}` : at, code });
  if (!isObj(c)) return [{ at, code: 'not_object' }];
  const kind = KINDS[c.kind]; if (typeof c.kind !== 'string' || !Object.hasOwn(KINDS, c.kind)) return [{ at: `${at}.kind`, code: 'bad_kind' }];
  if (!TYPES.text(c.name) || (c.kind === 'repo' && !REPO_NAME.test(c.name))) say('name', 'bad_name'); else if (looksSecret(c.name)) say('name', 'looks_secret');
  const fields = new Map(kind.fields.map((x) => [x.key, x]));
  for (const key of Object.keys(c)) if (!OWN.has(key) && !fields.has(key) && !(stored && STORE_KEYS.has(key))) say('?', 'unknown_key');
  for (const x of kind.fields) {
    const v = c[x.key], there = v !== undefined && v !== null;
    if (x.secret) { if (there && v !== LATER) say(x.key, 'secret_in_file'); continue; }   // a secret comes in by the page only
    if (!there) { if (x.required) say(x.key, 'missing'); continue; }
    if (!TYPES[x.type](v)) { say(x.key, x.type === 'machine' && typeof v === 'string' && NOT_MACHINES.includes(v) ? 'reserved_machine' : 'bad_value'); continue; }
    if (x.type !== 'sha256' && x.type !== 'flag' && x.type !== 'port' && looksSecret(v)) say(x.key, 'looks_secret');
  }
  if (c.kind === 'repo' && c.path == null && c.url == null) say('path', 'need_path_or_url');
  if (c.kind === 'server' && c.inboxHash != null && c.machine == null) say('machine', 'hash_needs_machine');
  return faults;
}

// desk-connectors.json, parsed. -> { ok, connectors, faults }. One fault = the whole file is refused (A20). connectors hold no secret key at all.
// More codes: bad_file, bad_version, too_many, too_many_of_kind, double_name.
export function checkFile(data) {
  const bad = (at, code) => ({ ok: false, connectors: [], faults: [{ at, code }] });
  if (!isObj(data)) return bad('file', 'bad_file');
  if (Object.keys(data).some((k) => k !== 'version' && k !== 'connectors')) return bad('file.?', 'unknown_key');
  if (data.version !== VERSION) return bad('file.version', 'bad_version');
  if (!Array.isArray(data.connectors)) return bad('file.connectors', 'bad_file');
  if (data.connectors.length > LIMITS.connectors) return bad('file.connectors', 'too_many');
  const faults = [], seen = [], count = {};
  data.connectors.forEach((c, i) => {
    const at = `connectors[${i}]`, own = checkConnector(c, { at }); faults.push(...own); if (own.length) return;
    count[c.kind] = (count[c.kind] ?? 0) + 1; if (count[c.kind] > LIMITS.perKind[c.kind]) faults.push({ at, code: 'too_many_of_kind' });
    if (seen.some((s) => s.kind === c.kind && sameName(s.name, c.name))) faults.push({ at: `${at}.name`, code: 'double_name' }); seen.push(c);
  });
  if (faults.length) return { ok: false, connectors: [], faults };
  const secretKeys = (kind) => new Set(KINDS[kind].fields.filter((x) => x.secret).map((x) => x.key));
  return { ok: true, faults: [], connectors: data.connectors.map((c) => Object.fromEntries(Object.entries(c).filter(([k, v]) => v !== null && !secretKeys(c.kind).has(k)))) };
}

const evened = (p) => (typeof p === 'string' ? p.replace(/\/+$/, '') : p); // a folder with and without the slash at its end is one folder

// The config that the readers get. config = config.json parsed; list = the connectors of the store, in their saved order.
// No connector that gives a key = the SAME object back (nothing is cloned, nothing changes). Else a deep copy; the input is never changed.
// Rules: (1) a value that config.json has wins, (2) a list gets the rows of config.json first, then the connectors in list order,
// (3) a connector that fails checkConnector gives nothing, (4) "~/" is left as it is: the readers expand it as they do today.
// -> the config. shadowed() below says which connector lost to config.json.
export function overlay(config, list) {
  const rows = (Array.isArray(list) ? list : []).filter((c) => checkConnector(c, { stored: true }).length === 0);
  const gives = rows.some((c) => c.kind !== 'notify' && !(c.kind === 'repo' && c.path == null));
  if (!gives) return config;
  const out = structuredClone(config), of = (kind) => rows.filter((c) => c.kind === kind), set = (obj, key, v) => { if ((!Object.hasOwn(obj, key) || obj[key] === undefined) && v !== undefined && v !== null) obj[key] = v; };
  const part = (key) => (isObj(out[key]) ? out[key] : (out[key] = {}));
  // Claude account: the two folders. Every other Claude path follows from them in siteOf().
  for (const c of of('claude')) { const p = part('paths'); set(p, 'claudeDir', c.configDir); set(p, 'accountsDir', c.accountsDir); }
  // Server: a machine that reports, and the hash of its inbox token.
  for (const c of of('server')) {
    if (c.machine && Array.isArray(out.system?.machines) && !out.system.machines.includes(c.machine)) out.system.machines.push(c.machine); // not a list = every machine shows (system-api.mjs:80): left so
    if (c.machine && c.inboxHash && c.machine !== (out.flow?.localMachine?.id ?? 'local')) { const inbox = part('inbox'); if (!isObj(inbox.tokenHashes)) inbox.tokenHashes = {}; set(inbox.tokenHashes, c.machine, c.inboxHash); }
  }
  // Repo: one row of branches.repos for each connector with a folder. A row of config.json with the same name stays and the connector gives none.
  const repos = of('repo').filter((c) => c.path != null);
  if (repos.length) {
    const b = part('branches'), have = Array.isArray(b.repos) ? b.repos : (b.repos = []);
    const hubs = of('github'), ghOf = (slug) => hubs.find((g) => slug && sameName(g.login, slug.split('/')[0])) ?? (hubs.length === 1 ? hubs[0] : null);
    for (const c of repos) {
      if (have.some((r) => r && sameName(r.name, c.name))) continue;
      const server = c.server ? of('server').find((s) => sameName(s.name, c.server)) : null, hub = c.github ? ghOf(c.github) : null;
      const row = { name: c.name, dir: c.path };
      for (const k of ['remote', 'github', 'dev', 'main', 'ci']) if (c[k] != null) row[k] = structuredClone(c[k]);
      row.private = c.private !== false;
      if (hub?.configDir) row.ghDir = hub.configDir;
      if (server?.deployFile) row.deploy = { kind: 'ssh', host: server.host, path: server.deployFile, from: c.dev ? 'dev' : 'main',
        ...(server.port != null ? { port: server.port } : {}), ...(server.user != null ? { user: server.user } : {}), ...(server.keyPath != null ? { keyPath: server.keyPath } : {}) };
      have.push(row);
      if (Array.isArray(out.repos) && !out.repos.some((p) => evened(p) === evened(c.path))) out.repos.push(c.path); // a list of folders = a filter of the activity; no list = all, left so
    }
    set(b, 'enabled', true); // a false of config.json stays false
  }
  // Public URL: its host may send changes; https sets the secure cookie; a port opens the public listener on this machine only.
  for (const c of of('public')) {
    let u; try { u = new URL(c.url); } catch { continue; }
    if (!isObj(out.public) && c.port == null) continue; // no listener asked: the address is kept in the store only
    const p = part('public'); set(p, 'port', c.port); set(p, 'host', '127.0.0.1'); set(p, 'url', c.url);
    if (u.protocol === 'https:') set(p, 'secureCookie', true);
    p.origins = [...new Set([...(Array.isArray(p.origins) ? p.origins : []), u.host.toLowerCase()])];
  }
  return JSON.stringify(out) === JSON.stringify(config) ? config : out; // every connector lost to config.json, or gave nothing: the same object back
}
// Which connectors lost to config.json, for the mark "from config.json" (A5). -> [{ id, keys: ['branches.repos'] }]
export function shadowed(config, list) {
  const out = [], note = (c, key) => { const row = out.find((x) => x.id === c.id) ?? out[out.push({ id: c.id ?? null, name: c.name, keys: [] }) - 1]; row.keys.push(key); };
  for (const c of Array.isArray(list) ? list : []) {
    if (c.kind === 'repo' && (config?.branches?.repos ?? []).some((r) => r && sameName(r.name, c.name))) note(c, 'branches.repos');
    if (c.kind === 'repo' && c.path != null && config?.branches?.enabled === false) note(c, 'branches.enabled'); // the tab stays off: the repo is not live
    if (c.kind === 'claude') { if (config?.paths?.claudeDir !== undefined) note(c, 'paths.claudeDir'); if (c.accountsDir != null && config?.paths?.accountsDir !== undefined) note(c, 'paths.accountsDir'); }
    if (c.kind === 'public') { if (c.port != null && config?.public?.port !== undefined) note(c, 'public.port'); }
    if (c.kind === 'server' && c.machine && c.inboxHash && isObj(config?.inbox?.tokenHashes) && Object.hasOwn(config.inbox.tokenHashes, c.machine)) note(c, 'inbox.tokenHashes');
  }
  return out;
}

// What this desk calls itself and where its Claude folders are. The caller gives the two things that are not pure: the home folder and the zone.
// old: the names that rows from before the machines had ids carry: local = this machine, reporter = the one that pushes over ssh. null = none.
// -> { machine: { id, label }, old: { local, reporter }, claudeDir, accountsDir, projectsDir, sessionsDir, credentialsFile, timeZone, title }
export function siteOf(config, { home = '', zone = 'UTC' } = {}) {
  const tilde = (p) => (p === '~' ? home : typeof p === 'string' && p.startsWith('~/') ? `${home.replace(/\/+$/, '')}/${p.slice(2)}` : p);
  const text = (v, d) => (typeof v === 'string' && v && !CTRL.test(v) ? v : d), lm = config?.flow?.localMachine, was = config?.flow?.oldNames, name = (v) => (typeof v === 'string' && /^[a-z0-9-]{1,20}$/.test(v) ? v : null);
  const id = typeof lm?.id === 'string' && /^[a-z0-9-]{1,40}$/.test(lm.id) ? lm.id : 'local';       // as config.mjs:10, :19
  const claudeDir = tilde(text(config?.paths?.claudeDir, CLAUDE_HOME)), join = (a, b) => `${a.replace(/\/+$/, '')}/${b}`;
  return { machine: { id, label: text(lm?.label, id === 'local' ? 'This machine' : id) }, old: { local: name(was?.local), reporter: name(was?.reporter) }, claudeDir, accountsDir: tilde(text(config?.paths?.accountsDir, ACCOUNTS_HOME)),
    projectsDir: join(claudeDir, 'projects'), sessionsDir: join(claudeDir, 'sessions'), credentialsFile: join(claudeDir, '.credentials.json'),
    timeZone: text(config?.timeZone, zone), title: text(config?.title, PRODUCT) };
}
// Is a stored machine name this machine? null (old rows), the id of today, and its old name, when the config gives one.
export const isHere = (name, site) => name == null || name === site.machine.id || (site.old?.local != null && name === site.old.local);

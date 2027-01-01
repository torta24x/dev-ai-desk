// Modules (T-0425 r2): the one shape of every outside link. Pure: no file, no network, no clock, no import.
// FROZEN after commit C0. A change here = a new plan round, never a builder's edit.
export const VERSION = 1;
export const STATES = Object.freeze(['off', 'starting', 'on', 'failed']);
export const KINDS = Object.freeze(['repos', 'github', 'github-sync', 'ci', 'server', 'deploy', 'sessions', 'claude', 'chat', 'handover',
  'machines', 'docs', 'reports', 'notify', 'public', 'signin', 'usage', 'mytime', 'system']);
export const FIELD_TYPES = Object.freeze(['text', 'path', 'host', 'port', 'user', 'url', 'number', 'bool', 'list', 'choice']);
export const LIMITS = Object.freeze({ startMs: 90000, stopMs: 5000, testMs: 10000, reason: 200, fields: 30, routes: 40 });
// <data folder>/modules.json, 0600: { version, fresh?, modules: { <kind>: { on, values } } }; never a secret.
// fresh true (written by the installer only): a kind is on only when this file says so; legacy() gives values, never on.
export const DATA_FILE = 'modules.json';
export const secretId = (kind, key) => `module:${kind}:${key}`; // the name of a module secret in the store of connector-secrets.mjs
// check r2: what start() of a module of today gives as part = the names that createDeskServer reads. The registry hands them to both
// listeners at each request (partsOf); a module that is not on gives null for each of its names, and the null path of today answers.
export const PARTS = Object.freeze({ repos: ['branchesHold', 'reopen'], 'github-sync': ['ghSync'], ci: ['ci'], deploy: ['pipeline'], usage: ['usage'],
  sessions: ['flow', 'activityReader', 'activityDir', 'activityRepos', 'restarter', 'autoMove'], system: ['system'], claude: ['accounts', 'limits', 'claudeUsage'],
  handover: ['handover', 'triesFile'], chat: ['prompts', 'chat'], notify: ['notify'], machines: ['inbox'], docs: ['docs'], reports: ['reportsFile'], mytime: ['myTime'] });
const LOCAL_ONLY = ['docs', 'handover', 'triesFile'], PUBLIC_ONLY = ['inbox']; // as start() of today gives them to the two listeners
export const GENERIC = /^\/api\/m\/([a-z][a-z0-9-]{0,30})(\/[A-Za-z0-9._~/-]{0,200})?$/; // the routes of a NEW module: def.handle answers them

// A module is open to a request only in the state on. starting and failed answer as off.
export const isOpen = (state) => state === 'on';

export class ModuleFault extends Error { constructor(at, code) { super(`${at}: ${code}`); this.at = at; this.code = code; } }
const fail = (at, code) => { throw new ModuleFault(at, code); };
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const word = (v, max = 60) => typeof v === 'string' && v.length >= 1 && v.length <= max && v === v.trim();
const fn = (v) => typeof v === 'function';
const KEY = /^[a-z][A-Za-z0-9]{0,39}$/;

// def -> the same def, checked and frozen. Throws ModuleFault(at, code); at is a place, never a value.
//   kind, label, about          one of KINDS; the name on the page; one line (max 120)
//   needs [], uses []           kinds. needs: cannot start without. uses: start() reads ctx.part(kind) and takes null; the registry starts
//                               this module after those it uses, and again each time one of them goes on or off (usersOf).
//                               A module that asks ctx.part(kind) at each call, and keeps nothing of it, does not name that kind here
//   instances 'one'|'many'      many = its rows are connectors (Server, Repo, GitHub, Claude account, Public, Notify)
//   live true|false             false = connect and disconnect are kept and take effect at the next start; the page says so
//   fixed true                  a setting: shown with its status, never disconnected (signin)
//   byDefault 'on'|'off'        the state on a desk whose config.json and modules.json say nothing
//   fields [{ key, label, type, required, fallback, configKey, options }]   configKey = where an old config.json holds it ("ci.runsDir")
//   secrets [{ key, label }]    entered in the browser only; start reads one with ctx.secret(key)
//   legacy(config, example)     -> { on, values }: what a config.json of today says. Pure.
//   test(values, ctx)           -> { ok: true } or { ok: false, why, fix }. Changes nothing. Ends within LIMITS.testMs.
//   start(ctx)                  -> { stop, status, part, busy? }. Throws = failed, with the reason. busy() -> words of a work that a stop would cut, or null:
//                               while it says words, no act of the page stops this module
//   routes [{ method, path, off }]  the addresses it owns; path a RegExp anchored at both ends. off, when the module is not on:
//                               'pass' = the gate lets it through and the null path of today answers (EVERY route of today says pass);
//                               { status, body } = this answer; none = 404 not_found (a new route)
//   handle(req)                 only a new module: answers its GENERIC routes, -> { status, body }
//   tabs [{ id, view, label, script }]  id = the button in index.html (data-mod), or a new one with its script /mod-<kind>.js
//   jobs [{ name, everyMs }]    its timers, by name: started with ctx.every, shown on the page, ended by the registry
//   data [names]                what it writes under the data folder; "delete data" removes these, only while off
export function defineModule(def) {
  if (!isObj(def)) fail('module', 'not_an_object');
  const at = `module ${typeof def.kind === 'string' ? def.kind : '?'}`;
  if (!KINDS.includes(def.kind)) fail(`${at}.kind`, 'unknown_kind');
  if (!word(def.label, 40)) fail(`${at}.label`, 'bad_text');
  if (def.about !== undefined && def.about !== '' && !word(def.about, 120)) fail(`${at}.about`, 'bad_text');
  for (const list of ['needs', 'uses']) for (const [i, k] of (def[list] ?? []).entries())
    if (!KINDS.includes(k) || k === def.kind) fail(`${at}.${list}[${i}]`, 'unknown_kind');
  if (![undefined, 'one', 'many'].includes(def.instances)) fail(`${at}.instances`, 'bad_choice');
  if (![undefined, 'on', 'off'].includes(def.byDefault)) fail(`${at}.byDefault`, 'bad_choice');
  const fields = def.fields ?? [], secrets = def.secrets ?? [], routes = def.routes ?? [], tabs = def.tabs ?? [], jobs = def.jobs ?? [];
  if (fields.length > LIMITS.fields) fail(`${at}.fields`, 'too_many');
  if (routes.length > LIMITS.routes) fail(`${at}.routes`, 'too_many');
  const seen = new Set();
  for (const [i, f] of [...fields, ...secrets].entries()) {
    const p = `${at}.${i < fields.length ? 'fields' : 'secrets'}[${i < fields.length ? i : i - fields.length}]`;
    if (!isObj(f) || !KEY.test(f.key ?? '') || seen.has(f.key)) fail(`${p}.key`, 'bad_key'); seen.add(f.key);
    if (!word(f.label, 60)) fail(`${p}.label`, 'bad_text');
    if (i < fields.length && !FIELD_TYPES.includes(f.type)) fail(`${p}.type`, 'bad_type');
    if (i < fields.length && f.type === 'choice' && !(Array.isArray(f.options) && f.options.length)) fail(`${p}.options`, 'missing');
  }
  for (const [i, r] of routes.entries()) {
    if (!isObj(r) || !['GET', 'POST', 'PATCH'].includes(r.method)) fail(`${at}.routes[${i}].method`, 'bad_choice');
    if (!(r.path instanceof RegExp) || !r.path.source.startsWith('^\\/api\\/') || !r.path.source.endsWith('$')) fail(`${at}.routes[${i}].path`, 'not_anchored');
    if (r.off !== undefined && r.off !== 'pass' && !(isObj(r.off) && Number.isInteger(r.off.status) && isObj(r.off.body))) fail(`${at}.routes[${i}].off`, 'bad_shape');
  }
  for (const [i, t] of tabs.entries()) if (!isObj(t) || !/^[a-z][A-Za-z]{1,30}$/.test(t.id ?? '') || !/^[a-z][a-z0-9-]{0,30}$/.test(t.view ?? '')) fail(`${at}.tabs[${i}]`, 'bad_shape');
  for (const [i, j] of jobs.entries()) if (!isObj(j) || !word(j.name, 40) || !(Number.isInteger(j.everyMs) && j.everyMs >= 1000)) fail(`${at}.jobs[${i}]`, 'bad_shape');
  for (const [i, d] of (def.data ?? []).entries()) if (!word(d, 80) || d.startsWith('/') || d.split('/').includes('..')) fail(`${at}.data[${i}]`, 'bad_path');
  for (const name of ['test', 'start']) if (!fn(def[name])) fail(`${at}.${name}`, 'missing');
  for (const name of ['legacy', 'handle']) if (def[name] !== undefined && !fn(def[name])) fail(`${at}.${name}`, 'not_a_function');
  if (def.fixed && def.live === false) fail(`${at}.fixed`, 'bad_choice');
  return Object.freeze({ needs: [], uses: [], instances: 'one', live: true, fixed: false, byDefault: 'off', about: '', ...def,
    fields: Object.freeze(fields.map((f) => Object.freeze({ required: false, ...f }))), secrets: Object.freeze(secrets.map((s) => Object.freeze({ ...s }))),
    routes: Object.freeze(routes.map((r) => Object.freeze({ ...r }))), tabs: Object.freeze(tabs.map((t) => Object.freeze({ ...t }))), jobs: Object.freeze(jobs.map((j) => Object.freeze({ ...j }))), data: Object.freeze([...(def.data ?? [])]) });
}

// What start() gave back -> { stop, status, part }, or a ModuleFault. status() -> { ok: true, note? } or { ok: false, why, fix? }; it never throws for the page.
export function checkStarted(kind, got) {
  if (!isObj(got) || !fn(got.stop) || !fn(got.status)) fail(`module ${kind}.start`, 'bad_result');
  if (PARTS[kind] && got.part != null && !(isObj(got.part) && Object.keys(got.part).every((k) => PARTS[kind].includes(k)))) fail(`module ${kind}.start`, 'bad_part');
  return { stop: got.stop, status: got.status, part: got.part ?? null, busy: fn(got.busy) ? got.busy : null };
}
// The text of a fault for the page and the log: one line, no more than LIMITS.reason, never a stack.
export const reasonOf = (e) => String(e?.code && e?.at ? `${e.at}: ${e.code}` : e?.message ?? e ?? 'failed').split('\n')[0].slice(0, LIMITS.reason);

// defs -> the kinds in the order of start: a module after all that it needs and all that it uses. Throws on a need that is not there and on a ring.
// A kind in uses that is not among defs is passed over (soft).
export function startOrder(defs) {
  const by = new Map(defs.map((d) => [d.kind, d])), out = [], mark = new Map();
  const visit = (kind, from) => {
    if (!by.has(kind)) fail(`module ${from}.needs`, 'need_not_there');
    if (mark.get(kind) === 2) return; if (mark.get(kind) === 1) fail(`module ${kind}.needs`, 'ring');
    mark.set(kind, 1); for (const n of by.get(kind).needs) visit(n, kind); for (const u of by.get(kind).uses) if (by.has(u)) visit(u, kind); mark.set(kind, 2); out.push(kind);
  };
  for (const d of defs) visit(d.kind, d.kind);
  return out;
}
// The kinds that cannot stay on without this one, nearest last (the order in which they stop before it).
export function neededBy(defs, kind) {
  const order = startOrder(defs), hit = new Set([kind]);
  for (const k of order) if (defs.find((d) => d.kind === k).needs.some((n) => hit.has(n))) hit.add(k);
  hit.delete(kind); return order.filter((k) => hit.has(k)).reverse();
}
// The kinds that hold something of this one (they use it, or need or use one that does), in the order of start: the registry stops
// those that are on and starts them again after this one went on or off, so nobody keeps a part of a module that stopped.
export function usersOf(defs, kind) {
  const order = startOrder(defs), hit = new Set([kind]);
  for (const k of order) { const d = defs.find((x) => x.kind === k); if ([...d.needs, ...d.uses].some((n) => hit.has(n))) hit.add(k); }
  hit.delete(kind); return order.filter((k) => hit.has(k));
}
// rows [{ kind, state, part }] -> the parts for createDeskServer, per request: every name of PARTS, null unless its module is on.
// The public listener never gets docs or handover (docsThere says that docs are on); the local one never gets the inbox door.
export function partsOf(rows, publicMode = false) {
  const out = {};
  for (const names of Object.values(PARTS)) for (const n of names) out[n] = null;
  for (const r of rows) if (isOpen(r.state) && PARTS[r.kind] && isObj(r.part)) for (const n of PARTS[r.kind]) out[n] = r.part[n] ?? null;
  out.docsThere = Boolean(out.docs);
  for (const n of publicMode ? LOCAL_ONLY : PUBLIC_ONLY) out[n] = null;
  return out;
}
// Every kind that claims this address: more than one is a fault of the defs (MOD-T5 asks this for each route of today).
export const claimsOf = (defs, method, path) => defs.filter((d) => d.routes.some((r) => r.method === method && r.path.test(path)) || (GENERIC.exec(path)?.[1] === d.kind && d.handle)).map((d) => d.kind);
// Which module owns this address, and what it answers while the module is not on (off null = pass: the null path of today answers).
// null = no module owns it (a core route).
export function claimOf(defs, method, path) {
  for (const d of defs) for (const r of d.routes) if (r.method === method && r.path.test(path)) return { kind: d.kind, off: r.off === 'pass' ? null : r.off ?? { status: 404, body: { error: 'not_found' } } };
  const m = GENERIC.exec(path), d = m && defs.find((x) => x.kind === m[1] && x.handle);
  return d ? { kind: d.kind, off: { status: 404, body: { error: 'not_found' } } } : null;
}

// The registry of the modules (T-0425): which ones are there, which one is on, and the one way to switch it. The rules are in contract.mjs.
// A module runs between its start and its stop; what it opened with ctx (timers, children, onStop) the registry ends itself.
import { existsSync, realpathSync, readdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join, normalize, sep } from 'node:path';
import { LATER, TYPES, looksSecret } from '../connectors-contract.mjs';
import { keyDirOf } from '../connector-secrets.mjs';
import { KINDS, LIMITS, ModuleFault, checkStarted, claimOf, claimsOf, defineModule, isOpen, neededBy, partsOf, reasonOf, startOrder, usersOf } from './contract.mjs';
import { openModuleSecrets, openModuleStore } from './store.mjs';

const OFF = Object.freeze({ state: 'off', reason: null, fix: null });
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const within = (ms, p, code) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error(code)), ms); })]).finally(() => clearTimeout(t)); };
const stopChild = (k) => { try { k.kill?.(); k.terminate?.(); } catch { /* gone */ } };

// Files of the desk itself: no module may call one its data, for "delete data" removes what a module names (C15).
const CORE = new Set(['config.json', 'modules.json', 'module-secrets.json', 'connectors.json', 'passcodes.json', 'agent-tokens.json', 'sessions.json', 'layout.sqlite', 'view-projects.json', 'pause',
  'connector-tries.log', 'module-tries.log', 'handover-tries.log', 'desk.sqlite', '.env']);
function checkData(d) {
  for (const [i, name] of d.data.entries()) {
    const top = normalize(name).split(sep)[0].toLowerCase().replace(/-(?:wal|shm|journal)$/, '').replace(/\.(?:bad-\d+|\d+\.tmp)$/, '');
    if (top === '.' || top === '' || CORE.has(top)) throw new ModuleFault(`module ${d.kind}.data[${i}]`, 'core_file');
  }
}

// The modules that are there: src/modules/<kind>/index.mjs, else the block of the seed for that kind. -> { defs, onSeed }
export async function findModules({ seed = [], folder = new URL('./', import.meta.url), log = console.error } = {}) {
  const there = new Set(readdirSync(folder, { withFileTypes: true }).filter((e) => e.isDirectory() && existsSync(new URL(`${e.name}/index.mjs`, folder))).map((e) => e.name)), seeds = new Map(seed.map((d) => [d.kind, d])), defs = [], onSeed = [];
  for (const kind of [...seeds.keys(), ...KINDS.filter((k) => !seeds.has(k))]) {
    let def = null; if (there.has(kind)) try { def = defineModule((await import(new URL(`${kind}/index.mjs`, folder).href)).default); checkData(def); if (def.kind !== kind) throw new ModuleFault(`module ${kind}`, 'other_kind'); } catch (e) { def = null; log(`modules: ${kind} cannot be loaded (${reasonOf(e)})`); }
    if (!def && seeds.has(kind)) { def = seeds.get(kind); onSeed.push(kind); } if (def) defs.push(def);
  }
  return { defs, onSeed };
}

// The core reads the keys of these from config.json, at the start: a value of the page would be a word that nobody hears.
const FILE_ONLY = new Set(['public', 'signin']);
const textOk = (v, max) => typeof v === 'string' && v.length >= 1 && v.length <= max && !/[\u0000-\u001f\u007f]/.test(v) && v === v.trim();
const FITS = { text: (v) => textOk(v, 300) && !v.startsWith('-'), path: TYPES.path, host: TYPES.host, port: TYPES.port, user: TYPES.user, url: TYPES.url, number: (v) => typeof v === 'number' && Number.isFinite(v), bool: (v) => typeof v === 'boolean',
  list: (v) => Array.isArray(v) && v.length <= 50 && v.every((x) => textOk(x, 300) && !x.startsWith('-')), choice: (v, f) => f.options.includes(v) };
const at = (config, key) => key.split('.').reduce((o, k) => (isObj(o) ? o[k] : undefined), config);

// A value in each spelling in which a text could carry it: plain, in an address, in JSON, backwards, hex, base64 (also behind other signs, where its middle is another one).
export function spellings(value) {
  const b = Buffer.from(value, 'utf8'), all = [value, [...value].reverse().join(''), encodeURIComponent(value), JSON.stringify(value).slice(1, -1), b.toString('hex')];
  for (const pad of ['', 'x', 'xx']) for (const code of ['base64', 'base64url']) { const text = Buffer.from(pad + value, 'utf8').toString(code); all.push(pad || text.length > 12 ? text.slice(4, -4) : text.replace(/=+$/, '')); }
  return [...new Set(all)].filter((s) => s.length >= Math.min(8, value.length));
}

// defs, base, want, values, secrets, fresh: as the tests of the modules give them, in memory. dataDir: with a file (store.mjs); then the file says want, values and fresh.
// onSeed: the kinds that still run on the seed; they are switched at the next start of the desk.
export function openModules({ defs, base = {}, want = {}, values = {}, secrets = {}, fresh = false, dataDir = null, onSeed = [] } = {}) {
  const list = defs.map(defineModule); for (const d of list) checkData(d);
  const by = new Map(list.map((d) => [d.kind, d])), run = new Map(), order = startOrder(list), seeds = new Set(onSeed), log = base.log ?? (() => {});
  const row = (kind) => run.get(kind) ?? OFF, live = (d) => d.live && !seeds.has(d.kind);
  const keep = dataDir ? openModuleStore({ dataDir, log }) : memory(want, values), isFresh = dataDir ? keep.fresh : fresh;
  const safe = dataDir ? openModuleSecrets({ dataDir, keyDir: base.keyDir ?? keyDirOf(process.env, base.home), root: base.root, log }) : pocket(secrets);

  function memory(on0, values0) { const on = { ...on0 }, vals = { ...values0 }; return { on: (k) => on[k], values: (k) => vals[k] ?? {}, set: (c) => { for (const [k, x] of Object.entries(c)) { if (x.on !== undefined) on[k] = x.on; if (x.values) vals[k] = x.values; } } }; }
  function pocket(given) { const s = { ...given }, id = (k, key) => `${k}:${key}`; return { get: (k, key) => s[id(k, key)] ?? null, isSet: (k, key) => s[id(k, key)] != null, set: (k, key, v) => { s[id(k, key)] = v; }, drop: (k, key) => { delete s[id(k, key)]; } }; }

  // What config.json says of a kind: { on, values, hint? }, hint = why it is off, for the row of an off kind that nobody switched. Never a throw: one odd config must not take the page away.
  // The rows of the connectors come along as config.connectors, for the modules whose rows they are.
  const told = () => { const rows = base.connectors?.list?.(); return rows ? { ...(base.config ?? {}), connectors: rows } : base.config ?? {}; };
  const old = (d) => { try { return d.legacy?.(told(), base.example ?? {}) ?? {}; } catch (e) { return { on: true, fault: reasonOf(e) }; } };
  const wanted = (d) => d.fixed || (keep.on(d.kind) ?? (isFresh ? d.byDefault === 'on' : d.legacy ? Boolean(old(d).on) : d.byDefault === 'on'));
  // Each field with its value and where it comes from: config.json, else the page, else what legacy() fills in, else the fallback of the field.
  const pageOf = (d) => (FILE_ONLY.has(d.kind) ? {} : keep.values(d.kind));
  function fieldsNow(d, page = pageOf(d)) {
    const file = old(d).values ?? {};
    return d.fields.map((f) => {
      const given = file[f.key]; if (FILE_ONLY.has(d.kind)) return { f, value: given ?? f.fallback, from: 'config.json' }; const inFile = given !== undefined && (!f.configKey || at(base.config, f.configKey) !== undefined);
      const [value, from] = inFile ? [given, 'config.json'] : page[f.key] !== undefined ? [page[f.key], 'page'] : [given ?? f.fallback, 'fallback']; return { f, value, from };
    });
  }
  const valuesNow = (d, page = pageOf(d)) => ({ ...Object.fromEntries(Object.entries({ ...page, ...(old(d).values ?? {}) }).filter(([, v]) => v !== undefined)), ...Object.fromEntries(fieldsNow(d, page).filter((x) => x.value !== undefined).map((x) => [x.f.key, x.value])) });

  // No text of a module leaves with one of its secrets in it, however it is spelled.
  function clean(d, v) {
    if (v == null || !d.secrets.length) return v; const text = JSON.stringify(v) ?? '', low = text.toLowerCase();
    for (const s of d.secrets) { const value = safe.get(d.kind, s.key); if (value && spellings(value).some((x) => text.includes(x) || low.includes(x.toLowerCase()))) return typeof v === 'string' ? 'the text held a secret, so it is not shown' : { ok: false, why: 'the text held a secret, so it is not shown' }; }
    return v;
  }
  function ctxOf(d, mine, page) {
    const say = (text) => log(`${d.kind}: ${clean(d, String(text))}`);
    return { ...base, kind: d.kind, fresh: isFresh, values: valuesNow(d, page ?? pageOf(d)), secret: (key) => safe.get(d.kind, key), part: (kind) => (isOpen(row(kind).state) ? row(kind).part : null), log: say,
      every: (name, ms, f) => { if (mine.ended) return null; const t = setInterval(() => { Promise.resolve().then(f).catch((e) => say(`${name}: ${reasonOf(e)}`)); }, ms); t.unref?.(); mine.timers.add(t); return t; },
      child: (k) => { if (mine.ended) stopChild(k); else { mine.kids.add(k); k.once?.('exit', () => mine.kids.delete(k)); } return k; }, onStop: (f) => { mine.ends.push(f); } };
  }
  const sheet = () => ({ timers: new Set(), kids: new Set(), ends: [], ended: false });
  // The order of a stop: timers end, onStop (last added first), stop() with its time, then the children. A fault is kept and the rest still runs.
  async function endOf(mine, stop) {
    let fault = null; const tryIt = async (f) => { try { await f(); } catch (e) { fault ??= e; } }; mine.ended = true;
    for (const t of mine.timers) clearInterval(t); mine.timers.clear();
    for (const f of [...mine.ends].reverse()) await tryIt(() => within(LIMITS.stopMs, Promise.resolve().then(f), 'onStop took too long'));
    if (stop) await tryIt(() => within(LIMITS.stopMs, Promise.resolve().then(stop), 'stop took too long'));
    for (const k of mine.kids) stopChild(k); mine.kids.clear(); if (fault) throw fault;
  }
  async function startOne(kind) {
    const d = by.get(kind), needs = d.needs.filter((n) => !isOpen(row(n).state));
    if (needs.length) { run.set(kind, { state: 'failed', reason: `needs ${needs.join(', ')}`, fix: `connect ${needs[0]} first` }); return { ok: false, code: 'needs_off', needs }; }
    const mine = sheet(); let late = false; run.set(kind, { state: 'starting', reason: null, fix: null });
    try {
      const going = Promise.resolve().then(() => d.start(ctxOf(d, mine))); // one that comes back after its limit is stopped at once
      going.then((got) => { if (late) return got?.stop?.(); return null; }).catch(() => {});
      const got = checkStarted(kind, await within(LIMITS.startMs, going, 'start took too long').catch((e) => { late = true; throw e; })); run.set(kind, { ...OFF, state: 'on', ...got, mine }); return { ok: true, state: 'on' };
    } catch (e) { try { await endOf(mine, null); } catch { /* the desk goes on */ } const reason = clean(d, reasonOf(e)); run.set(kind, { state: 'failed', reason, fix: clean(d, e?.fix ?? null) }); log(`module ${kind} is not on: ${reason}`); return { ok: false, code: 'start_failed', reason }; }
  }
  async function stopOne(kind) {
    const was = row(kind); run.set(kind, OFF); // closed to every request first
    try { if (was.mine) await endOf(was.mine, was.stop); } catch (e) { const reason = `did not stop clean: ${clean(by.get(kind), reasonOf(e))}`; run.set(kind, { state: 'failed', reason, fix: 'restart the desk' }); log(`module ${kind} ${reason}`); }
  }
  // After kind went on or off: each module that is on and holds something of it stops (last started first) and starts again (in the order of start).
  async function again(kind) {
    const users = usersOf(list, kind).filter((k) => row(k).state === 'on');
    for (const k of [...users].reverse()) await stopOne(k); for (const k of users) await startOne(k); return users;
  }
  // One lock per kind. An act takes the kinds that it may touch all at once, so no two acts can wait for each other; kinds apart do not wait.
  const tails = new Map();
  async function locked(kind, act) {
    const mine = new Set([kind]); for (const k of usersOf(list, kind)) mine.add(k); for (const k of [...mine]) for (const n of [...by.get(k).needs, ...by.get(k).uses]) if (by.has(n)) mine.add(n);
    const before = [...mine].map((k) => tails.get(k)).filter(Boolean); let free; const tail = new Promise((r) => { free = r; }); for (const k of mine) tails.set(k, tail);
    try { await Promise.all(before); return await act(); } finally { free(); for (const k of mine) if (tails.get(k) === tail) tails.delete(k); }
  }
  const busy = () => { try { return base.held?.() ?? null; } catch { return 'unknown'; } }; // a handover run holds the accounts: no module changes under it
  // The values that came in -> what the page keeps, or a refusal. null or an empty text takes the value of the page away.
  function taken(d, given) {
    if (given === undefined) return { page: undefined }; const no = (reason, code = 'bad_request') => ({ no: { ok: false, code, reason } }); if (!isObj(given)) return no('values: not an object'); const page = { ...keep.values(d.kind) };
    for (const [key, raw] of Object.entries(given)) {
      const f = d.fields.find((x) => x.key === key); if (!f) return no('values: no such field'); if (FILE_ONLY.has(d.kind)) return no(`${f.label}: set ${f.configKey ?? f.key} in config.json, then start the desk again`); if (raw === null || raw === '') { delete page[key]; continue; }
      const v = ['port', 'number'].includes(f.type) && typeof raw === 'string' && /^-?\d+(?:\.\d+)?$/.test(raw.trim()) ? Number(raw) : raw;
      if (looksSecret(v)) return no(`${f.label}: this looks like a secret`, 'secret_here'); if (!FITS[f.type](v, f)) return no(`${f.label}: not a right value`); page[key] = structuredClone(v);
    }
    return { page };
  }
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  async function connect(kind, { values: given } = {}) {
    const d = by.get(kind); if (!d) return { ok: false, code: 'unknown_kind' }; const t = taken(d, given); if (t.no) return t.no;
    return locked(kind, async () => {
      if (busy()) return { ok: false, code: 'held' };
      const moved = t.page !== undefined && !same(t.page, keep.values(kind)), on = isOpen(row(kind).state), choice = { [kind]: { ...(d.fixed ? {} : { on: true }), ...(moved ? { values: t.page } : {}) } };
      if (!live(d)) { keep.set(choice); return { ok: true, state: row(kind).state, again: [] }; }
      if (on && !moved) { if (keep.on(kind) === false) keep.set(choice); return { ok: true, state: 'on', again: [] }; }
      const off = d.needs.filter((n) => !isOpen(row(n).state)); if (off.length) return startOne(kind); // it says what it needs; nothing is written
      keep.set(choice); if (on) await stopOne(kind); else if (row(kind).state === 'failed' && row(kind).reason?.startsWith('did not stop')) return { ok: false, code: 'start_failed', reason: row(kind).reason };
      const r = await startOne(kind), others = await again(kind); return r.ok ? { ...r, again: others } : r;
    });
  }
  async function disconnect(kind, { withDependents = false } = {}) {
    const d = by.get(kind); if (!d) return { ok: false, code: 'unknown_kind' }; if (d.fixed) return { ok: false, code: 'fixed' };
    return locked(kind, async () => {
      if (busy()) return { ok: false, code: 'held' };
      const held = neededBy(list, kind).filter((k) => (live(d) ? row(k).state !== 'off' : wanted(by.get(k)))); if (held.length && !withDependents) return { ok: false, code: 'needed_by', neededBy: held };
      const all = [...held, kind]; keep.set(Object.fromEntries(all.map((k) => [k, { on: false }]))); // first: a desk that dies now comes back without them
      if (live(d)) for (const k of all) await stopOne(k);
      for (const k of all) for (const s of by.get(k).secrets) try { safe.drop(k, s.key); } catch { log(`module ${k}: its secret could not be taken away`); } // a saved secret goes at once, the data stays
      return { ok: true, stopped: live(d) ? all : [], again: live(d) ? await again(kind) : [] };
    });
  }
  async function setSecret(kind, key, value) {
    const d = by.get(kind); if (!d) return { ok: false, code: 'unknown_kind' }; if (!d.secrets.some((s) => s.key === key)) return { ok: false, code: 'no_field' };
    if (value !== null && (typeof value !== 'string' || !value || value === LATER)) return { ok: false, code: 'bad_secret' };
    return locked(kind, async () => {
      if (busy()) return { ok: false, code: 'held' }; if (value === null) safe.drop(kind, key); else safe.set(kind, key, value);
      if (live(d) && isOpen(row(kind).state)) { await stopOne(kind); if (row(kind).state === 'off') await startOne(kind); await again(kind); } return { ok: true, set: safe.isSet(kind, key) };
    });
  }
  // Looks, and changes nothing: whatever the test opened with ctx ends with it.
  async function check(kind, { values: given } = {}) {
    const d = by.get(kind); if (!d) return { ok: false, code: 'unknown_kind' }; const t = taken(d, given); if (t.no) return t.no; const mine = sheet(), page = t.page ?? pageOf(d);
    try { const r = await within(LIMITS.testMs, Promise.resolve().then(() => d.test(valuesNow(d, page), ctxOf(d, mine, page))), 'no answer in time'); return r?.ok === true ? { ok: true } : clean(d, { ok: false, why: reasonOf(r?.why ?? 'failed'), fix: r?.fix == null ? null : String(r.fix).slice(0, LIMITS.reason) }); }
    catch (e) { return clean(d, { ok: false, why: reasonOf(e), fix: e?.fix ?? null }); } finally { try { await endOf(mine, null); } catch { /* it was a look */ } }
  }
  async function deleteData(kind) {
    const d = by.get(kind); if (!d) return { ok: false, code: 'unknown_kind' };
    return locked(kind, async () => {
      if (row(kind).state !== 'off') return { ok: false, code: 'not_off' }; if (busy()) return { ok: false, code: 'held' }; const removed = [], folder = dataDir ?? base.dataDir; if (!folder || !existsSync(folder)) return { ok: true, removed }; const real = realpathSync(folder);
      for (const name of d.data) { const path = join(folder, name), up = dirname(path); if (!existsSync(path)) continue; const where = realpathSync(up); if (where !== real && !where.startsWith(real + sep)) continue; rmSync(path, { recursive: true, force: true }); removed.push(name); }
      return { ok: true, removed };
    });
  }
  // New desk: is there something to connect? A look at whether its folders exist; nothing is read.
  function foundOf(d) { const paths = fieldsNow(d).filter((x) => x.f.type === 'path' && typeof x.value === 'string'); return paths.length > 0 && paths.every((x) => { try { return Boolean(statSync(x.value.startsWith('~/') ? join(base.home ?? '', x.value.slice(2)) : x.value)); } catch { return false; } }); }

  return { connect, disconnect, setSecret, test: check, deleteData, fresh: isFresh, kinds: () => [...order], has: (kind) => by.has(kind), def: (kind) => by.get(kind) ?? null, chosen: (kind) => keep.on(kind) !== undefined,
    // The start of the desk: no hold is asked (a desk may start during a run). A module whose need nobody wants stays off and says for what it waits.
    startAll: async () => { for (const k of order) { const d = by.get(k); if (!wanted(d)) continue; const idle = d.needs.filter((n) => !by.has(n) || !wanted(by.get(n))); if (idle.length) run.set(k, { state: 'off', reason: `waits for ${idle.join(', ')}`, fix: `connect ${idle[0]}` }); else await startOne(k); } },
    stopAll: async () => { for (const k of [...order].reverse()) if (row(k).state !== 'off') await stopOne(k); },
    // The config changed while the desk runs (a Repo connector): a kind that it now wants starts, on the seed too. Nothing is written, and no run is disturbed.
    follow: (kind) => locked(kind, async () => { const d = by.get(kind); if (!d || row(kind).state !== 'off' || !wanted(d) || busy()) return false; const r = await startOne(kind); if (r.ok) await again(kind); return r.ok; }),
    // What a module hands out became another thing by itself (the first project came, the last one went): its users start again. Not under a run.
    renew: (kind) => locked(kind, async () => (isOpen(row(kind).state) && !busy() ? again(kind) : [])),
    state: (kind) => row(kind).state, part: (kind) => (isOpen(row(kind).state) ? row(kind).part : null),
    parts: (publicMode = false) => partsOf(order.map((k) => ({ kind: k, state: row(k).state, part: row(k).part })), publicMode),
    gate: (method, path) => { const c = claimOf(list, method, path); return !c || isOpen(row(c.kind).state) ? null : c.off; }, claims: (method, path) => claimsOf(list, method, path),
    list: () => order.map((k) => {
      const d = by.get(k), r = row(k); let status = null; if (r.state === 'on') { try { status = r.status(); } catch (e) { status = { ok: false, why: reasonOf(e) }; } status = clean(d, status ?? null); }
      return { kind: k, label: d.label, about: d.about, state: r.state, reason: r.reason ?? (r.state === 'off' && keep.on(k) === undefined ? old(d).hint ?? null : null), fix: r.fix, status, needs: d.needs, uses: d.uses, neededBy: neededBy(list, k), live: live(d), fixed: d.fixed, instances: d.instances, onSeed: seeds.has(k), want: Boolean(wanted(d)), found: r.state === 'off' ? foundOf(d) : null, tabs: d.tabs, jobs: d.jobs, data: d.data,
        fields: fieldsNow(d).map(({ f, value, from }) => ({ key: f.key, label: f.label, type: f.type, required: f.required, ...(f.options ? { options: f.options } : {}), configKey: f.configKey ?? null, value: looksSecret(value) ? null : value ?? null, from })), secrets: d.secrets.map((s) => ({ key: s.key, label: s.label, set: safe.isSet(k, s.key) })) };
    }) };
}

// The store of the connectors (T-0425): <data>/connectors.json, mode 0600. Opening reads one file and writes nothing; no file = no connectors,
// and the desk is the one of before. A broken file never stops the start. A fault holds a place and a code, never a value.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { saveWhole, setAside } from './auth.mjs';
import { findGh } from './branch-read.mjs';
import { redactText } from './ci-redact.mjs';
import { KINDS, LIMITS, VERSION, checkConnector, checkFile, looksSecret, overlay, sameName, shadowed } from './connectors-contract.mjs';
import { keyDirOf, openSecrets } from './connector-secrets.mjs';
import { DeskError } from './store.mjs';

export { keyDirOf };
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v), ID = /^c_[0-9a-f]{12}$/, DESK = /^[0-9a-f]{32}$/;
const fieldsOf = (kind) => KINDS[kind].fields, secretsOf = (kind) => fieldsOf(kind).filter((f) => f.secret).map((f) => f.key);
const equal = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const refusal = (faults) => Object.assign(faults.some((f) => ['secret_in_file', 'looks_secret'].includes(f.code))
  ? new DeskError('secret_here', 'a secret is set on the Connectors page only', 'Take it out here, then press Set at that connector')
  : new DeskError('bad_connector', 'the connector is not right', 'Look at each place that is named'), { faults });
export const tildeOf = (p, home) => (typeof p === 'string' && (p === '~' || p.startsWith('~/')) ? join(home, p.slice(1)) : p); // as branches.mjs does
// config.repos as its readers want it: full paths, no slash at the end, each folder once. No list = null = every folder.
export const foldersOf = (list, home) => (Array.isArray(list) ? [...new Set(list.filter((p) => typeof p === 'string' && p).map((p) => tildeOf(p, home).replace(/\/+$/, '') || '/'))] : null);

// A folder that another user made, or can write in, is not used for a sign-in (ruling R4). -> the path as it was given, or null.
export function unsafeFolder(c, home) {
  if (c.kind !== 'claude' && c.kind !== 'github') return null; const me = process.getuid?.() ?? null;
  for (const given of [c.configDir, c.accountsDir]) { if (typeof given !== 'string') continue; let st; try { st = statSync(tildeOf(given, home)); } catch { continue; } if ((me !== null && st.uid !== me) || (st.mode & 0o022)) return given; }
  return null;
}
// The plain fields of a connector that came in: no null, no "set later".
const cleaned = (c) => { const out = { kind: c.kind, name: c.name }; for (const f of fieldsOf(c.kind)) if (!f.secret && c[f.key] !== undefined && c[f.key] !== null) out[f.key] = structuredClone(c[f.key]); return out; };
function textFaults(c, at) {
  const out = []; for (const key of ['name', ...fieldsOf(c.kind).filter((f) => !f.secret && f.type !== 'sha256').map((f) => f.key)]) if ([c[key]].flat().some((v) => typeof v === 'string' && redactText(v) !== v)) out.push({ at: `${at}.${key}`, code: 'looks_secret' });
  return out;
}

export function openConnectors({ dataDir, keyDir = keyDirOf(), root, home = process.env.HOME ?? '', log = console.error, now = Date.now, random = randomBytes }) {
  const file = join(dataDir, 'connectors.json'), iso = () => new Date(now()).toISOString();
  let desk = null, entries = [], broken = null, pending = false; const changed = new Set(); // changed: the connectors that wait for a start of the desk

  function readFile() {
    let text; try { const st = statSync(file); if (!st.isFile()) return 'not_a_file'; if (st.size > LIMITS.fileBytes) return 'too_big'; text = readFileSync(file, 'utf8'); } catch (e) { return e.code === 'ENOENT' ? null : e.code ?? 'unreadable'; }
    let data; try { data = JSON.parse(text); } catch { return 'bad_json'; }
    if (!isObj(data)) return 'bad_file'; if (data.version !== VERSION) return 'bad_version'; if (!Array.isArray(data.connectors) || data.connectors.length > LIMITS.connectors || (data.desk !== undefined && !DESK.test(data.desk))) return 'bad_file';
    desk = data.desk ?? null; /* none = a file made by hand: the next save gives it one */ const seen = new Set(), names = [], count = {};
    entries = data.connectors.map((raw, i) => {
      let code = checkConnector(raw, { stored: true })[0]?.code ?? null; const good = ID.test(raw?.id ?? '') && !seen.has(raw.id), id = good ? raw.id : `bad_${i}`; seen.add(id);
      if (!code && !good) code = 'bad_id';
      if (!code && raw.secrets !== undefined) code = !isObj(raw.secrets) || Object.entries(raw.secrets).some(([k, s]) => !secretsOf(raw.kind).includes(k) || !isObj(s) || s.store !== 'file' || !(s.lost === true || (typeof s.sealed === 'string' && /^v1(?:\.[A-Za-z0-9_-]+){3}$/.test(s.sealed)))) ? 'secret_in_file' : null;
      if (!code) code = textFaults(raw, '')[0]?.code ?? null;
      if (!code && names.some((n) => n.kind === raw.kind && sameName(n.name, raw.name))) code = 'double_name';
      if (!code && (count[raw.kind] = (count[raw.kind] ?? 0) + 1) > LIMITS.perKind[raw.kind]) code = 'too_many_of_kind';
      if (!code) names.push(raw); return { id, raw, code };
    });
    return null;
  }
  let fault; try { fault = readFile(); } catch { fault = 'bad_file'; } /* whatever stands in it, the desk starts */ if (fault) { broken = { code: fault }; entries = []; desk = null; log(`connectors: ${file} cannot be used (${fault}); the desk runs without connectors`); }
  const bad = entries.map((e) => (e.code || !unsafeFolder(e.raw, home) ? e : { ...e, code: 'unsafe_folder' })).filter((e) => e.code); if (bad.length) log(`connectors: ${bad.length} connector${bad.length === 1 ? ' is' : 's are'} not used (${bad.map((e) => `${e.id}: ${e.code}`).join(', ')})`);

  const notBroken = () => { if (broken) throw new DeskError('connectors_broken', 'connectors.json cannot be used', 'Set it aside and start new, on the Connectors page'); };
  const deskId = () => (desk ??= random(16).toString('hex'));
  // On the disk first, then in memory: what is not saved does not count.
  function save(next) {
    notBroken();
    const id = deskId(), text = `${JSON.stringify({ version: VERSION, desk: id, connectors: next.map((e) => e.raw) }, null, 1)}\n`;
    if (Buffer.byteLength(text) > LIMITS.fileBytes) throw refusal([{ at: 'file', code: 'too_many' }]);
    try { saveWhole(file, text); } catch (e) { if (!e.unsure) throw new DeskError('not_saved', `nothing is saved (${e.code ?? 'error'})`, 'Look at the disk and the rights of the data folder'); }
    entries = next;
  }
  const good = () => entries.filter((e) => !e.code), find = (id) => { notBroken(); const e = entries.find((x) => x.id === id); if (!e) throw new DeskError('no_connector', 'no such connector'); return e; };
  const usable = (id) => { const e = find(id); if (e.code) throw refusal([{ at: 'connector', code: e.code }]); return e; };
  const waits = (kind, id) => { if (KINDS[kind]?.restart) { pending = true; changed.add(id); } };
  const event = (action, e, field = null) => ({ action, connector: e.id, kind: typeof e.raw?.kind === 'string' && Object.hasOwn(KINDS, e.raw.kind) ? e.raw.kind : null, field });

  const secrets = openSecrets({ keyDir, dataDir, root, random, now, rows: {
    desk: deskId, entry: (id, field) => { const e = entries.find((x) => x.id === id && !x.code); return e && Object.hasOwn(e.raw.secrets ?? {}, field) ? e.raw.secrets[field] : null; },
    put(id, field, value, { lostOthers = false }) {
      usable(id); let others = false;
      const next = entries.map((e) => {
        if (e.code) return e; const all = { ...(e.raw.secrets ?? {}) };
        if (lostOthers) for (const k of Object.keys(all)) if ((e.id !== id || k !== field) && all[k].lost !== true) { all[k] = { store: 'file', lost: true }; others = true; }
        if (lostOthers && e.id === id && all[field]) others = true; // its own old text goes too: the old file is kept for a look
        if (e.id === id) { if (value) all[field] = value; else delete all[field]; }
        else if (!lostOthers) return e;
        const { secrets: _s, test, ...rest } = e.raw, raw = { ...rest, ...(Object.keys(all).length ? { secrets: all } : {}), ...(e.id === id ? { changedAt: iso() } : test ? { test } : {}) }; return { ...e, raw }; // a test of before says nothing of the new secret
      });
      if (others && existsSync(file)) setAside(file); save(next);
    } } });

  // What would stand there after this connector comes in. rows: the good ones, as they will be.
  function fits(rows, row, at) {
    const faults = []; if (rows.some((r) => r.kind === row.kind && sameName(r.name, row.name))) faults.push({ at: `${at}.name`, code: 'double_name' });
    if (rows.filter((r) => r.kind === row.kind).length >= LIMITS.perKind[row.kind]) faults.push({ at, code: 'too_many_of_kind' }); return faults;
  }
  // A value that is refused and has a token shape is said as that, so the person makes a new token.
  const sharper = (faults, rowOf) => faults.map((f) => (['bad_name', 'bad_value'].includes(f.code) && looksSecret(rowOf(f.at)?.[f.at.split('.').at(-1)]) ? { ...f, code: 'looks_secret' } : f));
  const checked = (row, at = 'connector') => { const faults = sharper(checkConnector(row, { at }), () => row); if (!faults.length) faults.push(...textFaults(row, at)); if (faults.length) throw refusal(faults); return cleaned(row); };
  const made = (row) => ({ id: `c_${random(6).toString('hex')}`, ...row, addedAt: iso(), changedAt: iso() });
  const plain = (raw) => cleaned(raw);
  // The new raw row and what was dropped: an address that changes takes the secret away (A17).
  function renewed(e, row) {
    const was = plain(e.raw), moved = fieldsOf(row.kind).some((f) => f.address && !equal(was[f.key], row[f.key])), { secrets: kept, test, addedAt } = e.raw, dropped = moved && kept ? Object.keys(kept) : [];
    const onlyName = equal({ ...was, name: 0 }, { ...row, name: 0 });
    return { e: { ...e, raw: { id: e.id, ...row, ...(kept && !dropped.length ? { secrets: kept } : {}), ...(onlyName && test ? { test } : {}), addedAt, changedAt: iso() } }, dropped };
  }

  // Of what came in alone, before the passcode: its shape, and no secret in it. Nothing of the store is said.
  const lookAt = (given) => { notBroken(); checked(given); };
  function lookAtFile(data) { notBroken(); const r = checkFile(data), faults = sharper(r.faults, (at) => data.connectors[Number(/\d+/.exec(at)?.[0])]); if (!faults.length) r.connectors.forEach((c, i) => faults.push(...textFaults(c, `connectors[${i}]`))); if (faults.length) throw refusal(faults); return r; }
  // Looks at a connector or a file as add, change and import will, and saves nothing. -> what to do.
  function planOne(given, id = null) {
    notBroken(); const row = checked(given), rest = good().filter((e) => e.id !== id).map((e) => e.raw);
    if (id === null) { if (entries.length >= LIMITS.connectors) throw refusal([{ at: 'connector', code: 'too_many' }]); const faults = fits(rest, row, 'connector'); if (faults.length) throw refusal(faults); return row; }
    const e = usable(id); if (e.raw.kind !== row.kind) throw refusal([{ at: 'connector.kind', code: 'bad_kind' }]); const faults = fits(rest, row, 'connector'); if (faults.length) throw refusal(faults); return row;
  }
  function planFile(data) {
    const r = lookAtFile(data), faults = [], steps = r.connectors.map((c) => { const row = cleaned(c), e = good().find((x) => x.raw.kind === row.kind && sameName(x.raw.name, row.name)) ?? null; return { row, e, what: !e ? 'added' : equal(plain(e.raw), row) ? 'same' : 'changed' }; });
    const more = steps.filter((s) => s.what === 'added'), rows = good().map((e) => e.raw); if (entries.length + more.length > LIMITS.connectors) faults.push({ at: 'file.connectors', code: 'too_many' });
    for (const s of more) { faults.push(...fits(rows, s.row, `connectors[${steps.indexOf(s)}]`)); rows.push(s.row); } if (faults.length) throw refusal(faults); return steps;
  }

  // Activity and the chat list read config.repos once, at the start: does a repo that came or went change that list? No list = no.
  const atStart = good().map((e) => e.raw), folders = (config, rows) => JSON.stringify(foldersOf(overlay(config, rows)?.repos, home)?.sort() ?? null);
  // reposOn: is the module that reads the repos on? It wins over branches.enabled of the file, both ways. Not given = the word of the file.
  const view = (config, { reposOn } = {}) => {
    const lost = shadowed(typeof reposOn === 'boolean' ? { ...config, branches: { ...config?.branches, enabled: reposOn } } : config, good().map((e) => e.raw));
    return { broken, restart: pending || folders(config, atStart) !== folders(config, good().map((e) => e.raw)), shadowed: lost.map(({ id, keys }) => ({ id, keys })), connectors: entries.map((e) => {
      if (e.code) { const r = isObj(e.raw) ? e.raw : {}, kind = typeof r.kind === 'string' && Object.hasOwn(KINDS, r.kind) ? r.kind : null; return { id: e.id, kind, name: kind && typeof r.name === 'string' && !checkConnector({ kind, name: r.name }).some((f) => f.at.endsWith('.name')) && redactText(r.name) === r.name ? r.name : 'not readable', secrets: {},
        test: { at: null, ok: false, why: e.code, fix: e.code === 'secret_in_file' ? 'A secret stood in the file: remove this connector and make a new secret at its service' : 'Remove it, then add it again' }, fromConfig: [], live: false, unused: e.code }; }
      const unsafe = unsafeFolder(e.raw, home), t = e.raw.test;
      return { id: e.id, ...plain(e.raw), secrets: Object.fromEntries(secretsOf(e.raw.kind).map((k) => [k, secrets.state(e.id, k)])),
        test: unsafe ? { at: t?.at ?? null, ok: false, why: 'unsafe_folder', fix: `chmod go-w ${unsafe}` } : t ? { at: t.at, ok: t.ok === true, why: t.why, fix: t.fix ?? null } : null,
        fromConfig: lost.find((x) => x.id === e.id)?.keys ?? [], live: !unsafe && !changed.has(e.id) && !lost.some((x) => x.id === e.id && x.keys.includes('branches.enabled')) };
    }) };
  };

  return {
    secrets, file, count: () => good().length, broken: () => broken, restart: () => pending,
    // The rows for overlay(): no sealed text. A GitHub row with an unsafe folder keeps its name and loses the folder, so no other account takes its place.
    list: () => good().filter((e) => e.raw.kind !== 'claude' || !unsafeFolder(e.raw, home)).map((e) => { const row = { ...plain(e.raw), id: e.id, ...(e.raw.secrets ? { secrets: Object.fromEntries(Object.keys(e.raw.secrets).map((k) => [k, true])) } : {}) }; if (row.kind === 'github' && unsafeFolder(row, home)) delete row.configDir; return row; }),
    get: (id) => { const e = usable(id); return { ...plain(e.raw), id: e.id }; },
    secretField: (id, field) => { const e = usable(id); if (typeof field !== 'string' || !secretsOf(e.raw.kind).includes(field)) throw new DeskError('no_field', 'this kind has no such secret'); return e.raw.kind; },
    view, lookAt, lookAtFile, notBroken,
    add(given) { const row = made(planOne(given)), e = { id: row.id, raw: row, code: null }; save([...entries, e]); waits(row.kind, e.id); return { id: e.id, kind: row.kind, events: [event('add', e)] }; },
    change(id, given) { const row = planOne(given, id), old = usable(id), { e, dropped } = renewed(old, row); if (equal(plain(old.raw), row)) return { id, kind: row.kind, events: [] }; save(entries.map((x) => (x.id === id ? e : x))); waits(row.kind, id); return { id, kind: row.kind, events: [event('change', e), ...dropped.map((f) => event('secret_dropped', e, f))] }; },
    remove(id) { const e = find(id); save(entries.filter((x) => x !== e)); const ev = event('remove', e); if (!e.code) waits(ev.kind, id); changed.delete(id); return { id, kind: ev.kind, events: [ev] }; },
    importFile(data, { dryRun = false } = {}) {
      const steps = planFile(data), out = { dryRun, added: [], changed: [], same: [], faults: [] }, events = [], kinds = new Set(); for (const s of steps) out[s.what].push({ kind: s.row.kind, name: s.row.name });
      if (dryRun || steps.every((s) => s.what === 'same')) return { answer: out, events, kinds: [] };
      let next = [...entries]; for (const s of steps) { if (s.what === 'same') continue; kinds.add(s.row.kind);
        if (s.what === 'added') { const raw = made(s.row), e = { id: raw.id, raw, code: null }; next.push(e); events.push(event('import', e)); } else { const { e, dropped } = renewed(s.e, s.row); next = next.map((x) => (x.id === e.id ? e : x)); events.push(event('import', e), ...dropped.map((f) => event('secret_dropped', e, f))); } }
      save(next); for (const ev of events) waits(ev.kind, ev.connector); return { answer: out, events, kinds: [...kinds] };
    },
    setSecret(id, field, value) { const was = secrets.state(id, field) !== 'not set'; secrets.set(id, field, value); const e = find(id); return { events: [event(was ? 'secret_changed' : 'secret_set', e, field)] }; },
    removeSecret(id, field) { const there = secrets.state(id, field) !== 'not set'; secrets.drop(id, field); return { events: there ? [event('secret_removed', find(id), field)] : [] }; },
    // The result of a test; a connector that changed in the meantime keeps none.
    noteTest(id, result, { changedAt } = {}) { const e = entries.find((x) => x.id === id && !x.code); if (!e || (changedAt !== undefined && e.raw.changedAt !== changedAt)) return false; const t = { at: iso(), ok: result.ok === true, why: result.why, ...(result.fix ? { fix: result.fix } : {}), ...(result.usesToken ? { usesToken: true } : {}) }; save(entries.map((x) => (x === e ? { ...e, raw: { ...e.raw, test: t } } : x))); return true; },
    changedAt: (id) => usable(id).raw.changedAt,
    setAside() { if (!broken) throw new DeskError('bad_request', 'connectors.json is good'); const code = broken.code; try { if (code !== 'not_a_file') setAside(file); } catch (e) { throw new DeskError('not_saved', `the file cannot be copied (${e.code ?? 'error'})`, `chmod 600 ${file}`); }
      broken = null; try { save([]); } catch (e) { broken = { code }; throw e; } return { events: [{ action: 'set_aside', connector: null, kind: null, field: null }] }; },
    // PLAN-3: which secret a gh call in this folder gets, or null: the GitHub connector of that repo, only when gh has no sign-in of its own (the last test said so).
    tokenFor(cwd) {
      const repo = good().find((e) => e.raw.kind === 'repo' && e.raw.path != null && e.raw.github && tildeOf(e.raw.path, home) === cwd); if (!repo) return null;
      const hubs = good().filter((e) => e.raw.kind === 'github'), owner = repo.raw.github.split('/')[0], hub = hubs.find((e) => sameName(e.raw.login, owner)) ?? (hubs.length === 1 ? hubs[0] : null);
      return hub && !hub.raw.configDir && hub.raw.test?.ok === true && hub.raw.test.usesToken === true && secrets.state(hub.id, 'token') === 'set' ? { id: hub.id, field: 'token' } : null;
    },
  };
}

// A child that got a secret: its own error and its text never leave. quiet(): fixed words only.
const quiet = (e = {}) => Object.assign(new Error('failed'), { code: e.code, killed: e.killed, signal: e.signal, stderr: '' });
const holds = (out, value) => { const text = typeof out === 'string' ? out : Buffer.isBuffer(out) ? out.toString('utf8') : String(out?.stdout ?? out ?? ''), b = Buffer.from(value, 'utf8'); return [value, b.toString('base64'), b.toString('base64').replace(/=+$/, ''), b.toString('base64url')].some((x) => text.includes(x)) || text.toLowerCase().includes(b.toString('hex')); };
export async function runWithToken(run, secrets, { id, field }, file, args, opts = {}) {
  return secrets.withSecret(id, field, async (value) => {
    let out; try { out = await run(file, args, { ...opts, env: { ...opts.env, GH_TOKEN: value } }); } catch (e) { throw quiet(e); }
    if (holds(out, value)) throw quiet(); return out;
  });
}
// The run of the Branches reader: the same one, but a gh call in the folder of a repo whose GitHub connector uses its token gets GH_TOKEN. gh = the very name or path the reader uses.
export const secretRun = (run, { secrets, gh, tokenFor }) => (file, args, opts = {}) => { const use = file === gh && opts.cwd ? tokenFor(opts.cwd) : null; return use ? runWithToken(run, secrets, use, file, args, opts) : run(file, args, opts); };

// Who changed what, and each refused try: in the board's own database, through its own connection, made at the first row. It has no place for a value.
export function openConnectorAudit({ file, now = Date.now }) {
  let db = null, made = false;
  const auditDb = () => (db ??= new DatabaseSync(file, { timeout: 5000 }));
  const ready = () => { if (made) return; auditDb().exec(`CREATE TABLE IF NOT EXISTS connector_audit (at TEXT NOT NULL, who TEXT, door TEXT NOT NULL, action TEXT NOT NULL,
    connector TEXT, kind TEXT, field TEXT, ok INTEGER NOT NULL, reason TEXT)`); made = true; };
  return {
    ready, close: () => { db?.close(); db = null; },
    add({ who = null, door, action, connector = null, kind = null, field = null, ok, reason = null }) { ready(); auditDb().prepare('INSERT INTO connector_audit (at, who, door, action, connector, kind, field, ok, reason) VALUES (?,?,?,?,?,?,?,?,?)').run(new Date(now()).toISOString(), who, door, action, connector, kind, field, ok ? 1 : 0, reason); },
    last(n = 20) { if (!db && !existsSync(file)) return []; if (!made && !auditDb().prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='connector_audit'").get()) return [];
      return auditDb().prepare('SELECT at, who, door, action, connector, kind, field, ok, reason FROM connector_audit ORDER BY rowid DESC LIMIT ?').all(n).map((r) => ({ ...r, ok: r.ok === 1 })); },
  };
}
// The very name or path of gh that the Branches reader uses (branches.gh, else gh).
export const ghNameOf = (config, example, home, env = process.env) => { const { gh } = { ...(example?.branches ?? {}), ...(config?.branches ?? {}) }; return findGh(typeof gh === 'string' && gh && !gh.startsWith('-') ? gh : 'gh', { env, home }); };

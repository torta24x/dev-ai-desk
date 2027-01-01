// What the page decided about the modules (T-0425): <data folder>/modules.json, 0600: { version, fresh?, unsure?, modules: { <kind>: { on, values } } }.
// unsure = it was broken once, so nobody knows whether this is a new desk; it stays so until a person takes the word out.
// Opening reads one file and writes nothing. No file = nothing was decided, and the desk is the one of its config.json.
// A secret never stands in it. The secrets of the modules are in a file of their own, sealed by connector-secrets.mjs under secretId(kind, key).
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { saveWhole, setAside } from '../auth.mjs';
import { openSecrets } from '../connector-secrets.mjs';
import { DeskError } from '../store.mjs';
import { DATA_FILE, KINDS, VERSION, secretId } from './contract.mjs';

export const SECRETS_FILE = 'module-secrets.json';
const MAX_BYTES = 200_000, DESK = /^[0-9a-f]{32}$/, SEALED = /^v1(?:\.[A-Za-z0-9_-]+){3}$/;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// -> { data, fault }: data null when there is no file or when it cannot be used.
function readObject(file) {
  let text; try { const st = statSync(file); if (!st.isFile()) return { data: null, fault: 'not_a_file' }; if (st.size > MAX_BYTES) return { data: null, fault: 'too_big' }; text = readFileSync(file, 'utf8'); }
  catch (e) { return { data: null, fault: e.code === 'ENOENT' ? null : e.code ?? 'unreadable' }; }
  let data; try { data = JSON.parse(text); } catch { return { data: null, fault: 'bad_json' }; }
  if (!isObj(data)) return { data: null, fault: 'bad_file' }; if (data.version !== VERSION) return { data: null, fault: 'bad_version' }; return { data, fault: null };
}
// On the disk whole, or not at all. A file that could not be used is set aside first, for a person to look at.
function write(file, data, aside) {
  try { if (aside) setAside(file); saveWhole(file, `${JSON.stringify(data, null, 1)}\n`); }
  catch (e) { if (!e.unsure) throw new DeskError('not_saved', `nothing is saved (${e.code ?? 'error'})`, 'Look at the disk and the rights of the data folder'); }
}

export function openModuleStore({ dataDir, log = console.error }) {
  const file = join(dataDir, DATA_FILE), got = readObject(file); let fault = got.fault;
  if (!fault && got.data && !isObj(got.data.modules ?? {})) fault = 'bad_file';
  if (fault) log(`modules: ${file} cannot be used (${fault}); the desk starts as its config says`);
  const data = fault ? null : got.data, fresh = fault || data?.unsure === true ? undefined : data?.fresh === true; // undefined = not known: the public address then stays closed without a sign-in
   let modules = {};
  // Only what is known is taken: a kind of this version, on as true or false, values as an object.
  for (const [kind, m] of Object.entries(data?.modules ?? {})) if (KINDS.includes(kind) && isObj(m)) modules[kind] = { ...(typeof m.on === 'boolean' ? { on: m.on } : {}), ...(isObj(m.values) ? { values: m.values } : {}) };
  return {
    file, fresh, fault: () => fault,
    on: (kind) => modules[kind]?.on, values: (kind) => modules[kind]?.values ?? {},
    // changes: { <kind>: { on?, values? } }, all in one write. On the disk first, then in memory.
    set(changes) {
      const next = { ...modules }; for (const [kind, c] of Object.entries(changes)) next[kind] = { ...next[kind], ...c };
      if (JSON.stringify(next) === JSON.stringify(modules) && !fault) return;
      write(file, { version: VERSION, ...(fresh ? { fresh: true } : {}), ...(fresh === undefined ? { unsure: true } : {}), modules: next }, fault !== null && fault !== 'not_a_file'); modules = next; fault = null;
    },
  };
}

// The secrets: set, drop, get and whether one is set. The file is made at the first secret, its key file too.
export function openModuleSecrets({ dataDir, keyDir, root, log = console.error, random = randomBytes, now = Date.now }) {
  const file = join(dataDir, SECRETS_FILE), got = readObject(file); let fault = got.fault, desk = null, rows = {};
  if (got.data) { if (DESK.test(got.data.desk ?? '') && isObj(got.data.secrets)) { desk = got.data.desk; for (const [id, s] of Object.entries(got.data.secrets)) if (isObj(s) && (s.lost === true || SEALED.test(s.sealed ?? ''))) rows[id] = s; } else fault = 'bad_file'; }
  if (fault) log(`modules: ${file} cannot be used (${fault}); each secret of a module must be entered again`);
  const deskId = () => (desk ??= random(16).toString('hex'));
  const box = openSecrets({ keyDir, dataDir, root, random, now, rows: {
    desk: deskId, entry: (id) => (Object.hasOwn(rows, id) ? rows[id] : null),
    put(id, field, value, { lostOthers = false }) {
      const next = lostOthers ? Object.fromEntries(Object.keys(rows).map((k) => [k, { store: 'file', lost: true }])) : { ...rows }; if (value) next[id] = value; else delete next[id];
      write(file, { version: VERSION, desk: deskId(), secrets: next }, existsSync(file) && (fault !== null || (lostOthers && Object.keys(rows).length > 0)) && fault !== 'not_a_file'); rows = next; fault = null;
    } } });
  return {
    set: (kind, key, value) => box.set(secretId(kind, key), key, value), drop: (kind, key) => box.drop(secretId(kind, key), key),
    isSet: (kind, key) => box.state(secretId(kind, key), key) === 'set',
    get: (kind, key) => { try { return box.withSecret(secretId(kind, key), key, (v) => v); } catch { return null; } },
  };
}

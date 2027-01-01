// The routes of the modules (T-0425): /api/modules for the page, and the one door of /api/m/<kind>/... for a new module. Same checks and same order as
// connectors-api.mjs: place, owner, origin, body, passcode, act. A refusal is a fixed word; nothing thrown in here reaches the server's own catch.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { STATUS as SAME } from '../connectors-api.mjs';
import { LIMITS as SIZES, looksSecret } from '../connectors-contract.mjs';
import { openDoor } from '../handover-door.mjs';
import { originCheck } from '../layout-api.mjs';
import { ownPage } from '../signin-origin.mjs';
import { DeskError } from '../store.mjs';
import { GENERIC } from './contract.mjs';

export const MODULES_PAGE = '/settings/modules'; // the same place and owner check as the page of the connectors
export const MODULES_PATH = /^\/api\/modules(?:\/([a-z][a-z0-9-]{0,30})\/(connect|disconnect|test|secret|delete-data))?$/;
// held, needed_by and the others say "not now": nothing was changed. start_failed is an answer (200): the choice is kept, the module says why it is not on.
const STATUS = { ...SAME, unknown_kind: 404, held: 409, needed_by: 409, needs_off: 409, fixed: 409, not_off: 409 };
const BODY = SIZES.fileBytes, SECRET_BODY = 64_000, MINUTE = 60_000, GAP_MS = 2000;
const KEYS = { connect: ['passcode', 'values'], disconnect: ['passcode', 'withDependents'], test: ['values'], secret: ['passcode', 'key', 'value'], 'delete-data': ['passcode'] };
const ACTION = { connect: 'module_connect', disconnect: 'module_disconnect', secret: 'module_secret', 'delete-data': 'module_delete_data' };
const SAY = { owner_only: ['only an owner changes a module', 'choose an owner of this desk'], bad_passcode: ['wrong passcode', 'type it again; after 5 wrong ones the door is closed for 15 minutes'], locked: ['too many wrong passcodes: wait 15 minutes', 'wait 15 minutes, then try again'],
  tries_unknown: ['the file with the wrong tries cannot be used', 'make module-tries.log in the data folder of the desk a plain file that you can write'] };
const WORDS = { unknown_kind: 'no such module', held: 'a handover run is open: finish or stop that run first', needed_by: 'other modules need this one', needs_off: 'it needs a module that is not on', fixed: 'this is a setting, it cannot be disconnected', not_off: 'disconnect it first',
  no_field: 'this module has no such secret', bad_secret: 'the value is empty, too long, or holds a sign that cannot be kept', bad_request: 'a value is not right', secret_here: 'a secret goes into its own box' };
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v), no = (code, message, reason) => { throw new DeskError(code, message, reason); };
const holds = (v) => (isObj(v) || Array.isArray(v) ? Object.values(v).some(holds) : looksSecret(v));

// Who changed what, and each refused try: a table of its own in the board's database, made at the first row. It has no place for a value.
export function openModuleAudit({ file, now = Date.now }) {
  let db = null, made = false; const open = () => (db ??= new DatabaseSync(file, { timeout: 5000 }));
  const ready = () => { if (made) return; open().exec('CREATE TABLE IF NOT EXISTS module_audit (at TEXT NOT NULL, who TEXT, door TEXT NOT NULL, action TEXT NOT NULL, kind TEXT, field TEXT, ok INTEGER NOT NULL, reason TEXT)'); made = true; };
  return { ready, close: () => { db?.close(); db = null; made = false; },
    add({ who = null, door, action, kind = null, field = null, ok, reason = null }) { ready(); open().prepare('INSERT INTO module_audit (at, who, door, action, kind, field, ok, reason) VALUES (?,?,?,?,?,?,?,?)').run(new Date(now()).toISOString(), who, door, action, kind, field, ok ? 1 : 0, reason); },
    last(n = 20) { if (!db && !existsSync(file)) return []; if (!made && !open().prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='module_audit'").get()) return [];
      return open().prepare('SELECT at, who, door, action, kind, field, ok, reason FROM module_audit ORDER BY rowid DESC LIMIT ?').all(n).map((r) => ({ ...r, ok: r.ok === 1 })); } };
}

// One for both listeners. modules = openModules(...).
export function openModulesDoor({ modules, config, passcodes, dbFile, dataDir, now = Date.now, log = console.error, audit = openModuleAudit({ file: dbFile, now }),
  door = openDoor({ passcodes, owners: config.owners ?? [], file: join(dataDir, 'module-tries.log'), now, say: SAY }) }) {
  const refusedAt = new Map(), testing = new Map(), write = (row) => { try { audit.add(row); } catch { log('modules: a row of the list of changes is not written'); } };
  // A refused try has a row too, at most one a minute for each person and word: a program of this machine must not fill the database.
  function refused(who, row, code) { const key = `${who}|${code}`, t = now(); if (t - (refusedAt.get(key) ?? -Infinity) < MINUTE) return; if (refusedAt.size > 500) refusedAt.clear(); refusedAt.set(key, t); write({ ...row, ok: false, reason: code }); }
  const answer = () => ({ fresh: modules.fresh === true, modules: modules.list() });
  async function look(kind, b) {
    const last = testing.get(kind), t = now(); if (last && (last.runs || t - last.at < GAP_MS)) no('busy', 'this module was tested just now', 'Wait 2 seconds, then press Test again');
    const mine = { at: t, runs: true }; testing.set(kind, mine); try { return await modules.test(kind, { values: b.values }); } finally { mine.runs = false; }
  }
  const acts = { connect: (kind, b) => modules.connect(kind, { values: b.values }), disconnect: (kind, b) => modules.disconnect(kind, { withDependents: b.withDependents === true }), 'delete-data': (kind) => modules.deleteData(kind),
    secret: (kind, b) => { const { key, value } = b; delete b.value; return modules.setSecret(kind, key, value === '' ? null : value); } };

  async function steps({ method, path, who, isOwner, req, publicMode, here, readBody }) {
    const [, kind, verb] = MODULES_PATH.exec(path) ?? []; if (!here(req) || !MODULES_PATH.test(path) || method !== (verb ? 'POST' : 'GET')) no('not_found', 'no such route');
    if (!isOwner) no('owner_only', ...SAY.owner_only);
    if (!verb) return answer();
    if (!(verb === 'secret' ? ownPage(config, { publicMode })(req) : originCheck(config)(req.headers))) no('bad_origin', 'refused');
    const b = await readBody(verb === 'secret' ? SECRET_BODY : BODY); if (!isObj(b) || Object.keys(b).some((k) => !KEYS[verb].includes(k))) no('bad_request', 'the body holds something that does not belong here');
    if (b.values !== undefined && !isObj(b.values)) no('bad_request', 'values is one object'); if (b.values && holds(b.values)) no('secret_here', WORDS.secret_here);
    if (!modules.has(kind)) no('unknown_kind', WORDS.unknown_kind);
    if (verb === 'test') return settled(await look(kind, b));
    const field = verb === 'secret' && modules.def(kind).secrets.some((s) => s.key === b.key) ? b.key : null, row = { who, door: publicMode ? 'public' : 'local', action: ACTION[verb], kind, field };
    try {
      let has = false; try { has = passcodes?.has(who) === true; } catch { no('passcodes_unreadable', 'the passcode file cannot be read', 'In a terminal, in the folder of the desk: node src/passcode.mjs <name>'); }
      if (!has) no('no_passcode', 'you have no desk passcode yet', `In a terminal, in the folder of the desk: node src/passcode.mjs ${/^[A-Za-z0-9._-]+$/.test(who) ? who : '<name>'}`);
      try { door.pass(who, b.passcode); } catch (e) { if (e instanceof DeskError) throw e; no('passcodes_unreadable', 'the passcode file cannot be read'); } finally { delete b.passcode; }
    } catch (e) { refused(who, row, e.code); throw e; }
    try { audit.ready(); } catch { no('not_saved', 'the list of changes cannot be written, so nothing is changed', 'Look at the disk and the rights of the data folder'); }
    let done; try { done = await acts[verb](kind, b); } catch (e) { write({ ...row, ok: false, reason: e instanceof DeskError ? e.code : 'failed' }); throw e; }
    write({ ...row, ok: done.ok === true, reason: done.ok ? null : done.code }); return settled(done);
  }
  // An answer of the registry: a refusal becomes one of the fixed words, with the names that the page needs.
  const settled = (r) => { if (r.ok || !Object.hasOwn(STATUS, r.code ?? '')) return r; throw Object.assign(new DeskError(r.code, ['busy', 'not_off'].includes(r.code) && r.reason ? r.reason : WORDS[r.code] ?? r.code, r.reason ?? null), { more: { ...(r.needs ? { needs: r.needs } : {}), ...(r.neededBy ? { neededBy: r.neededBy } : {}) } }); };
  // -> { status, body }, always. readBody(max) is called only after the first three checks.
  async function route(call) {
    try { return { status: 200, body: await steps(call) }; } catch (e) {
      const known = e instanceof DeskError && Object.hasOwn(STATUS, e.code); // any other error is dropped here, with its text
      return known ? { status: STATUS[e.code], body: { ok: false, code: e.code, error: e.code, message: e.message, reason: e.reason, fix: e.reason, ...e.more } } : { status: 500, body: { ok: false, code: 'failed', error: 'failed', message: 'the desk could not do this', reason: 'Nothing of the error is kept' } };
    }
  }
  // /api/m/<kind>/...: only for an owner or an admin, and only while the module is on (the gate of the server answered before). A change only from the desk's own page.
  async function generic({ method, path, query, who, isOwner, isAdmin, local = false, req, readBody }) {
    const kind = GENERIC.exec(path)?.[1], def = kind && modules.def(kind), none = { status: 404, body: { error: 'not_found' } };
    if (!def?.handle || modules.state(kind) !== 'on' || !(isOwner || isAdmin)) return none;
    if (method !== 'GET' && !originCheck(config)(req.headers)) return { status: 403, body: { error: 'bad_origin', message: 'refused' } };
    try { const r = await def.handle({ method, path, query, who, isOwner, headers: req.headers, local, body: method === 'GET' ? null : await readBody() }); return Number.isInteger(r?.status) ? { status: r.status, body: r.body ?? null } : none; }
    catch (e) { if (e instanceof DeskError) throw e; log(`module ${kind}: a request failed (${e?.code ?? e?.name ?? 'error'})`); return { status: 500, body: { error: 'server_error' } }; }
  }
  return { route, generic, audit };
}

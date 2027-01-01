// Shared helper of the T-0425 registry tests: a desk in this process, with both listeners, made-up people and the modules that the test gives. No test in here.
// Every module may be made up; the real server, the real registry, the real store and the real door stand between the test and it.
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openPasscodes } from '../../src/auth.mjs';
import { createDeskServer } from '../../src/server.mjs';
import { openStore } from '../../src/store.mjs';
import { openModulesDoor } from '../../src/modules/api.mjs';
import { openModules } from '../../src/modules/registry.mjs';
import { PASS, PEOPLE, ROOT, call } from './connectors-desk.mjs';

export const mk = (kind, more = {}) => ({ kind, label: kind, test: async () => ({ ok: true }), start: () => ({ stop() {}, status: () => ({ ok: true }) }), ...more });
export const row = (list, kind) => list.find((r) => r.kind === kind);
// opts: defs, config (more keys), base (more of the ctx), signIn (signInParts), secure (the public listener stands behind https), server (more for createDeskServer)
export async function modulesDesk(t, { defs, config: more = {}, base = {}, onSeed = [], secure = true, server = {}, start = true } = {}) {
  const top = mkdtempSync(join(tmpdir(), 'mod-desk-')), dataDir = join(top, 'data'), home = join(top, 'home'), inboxDir = join(dataDir, 'inbox'); for (const d of [inboxDir, home]) mkdirSync(d, { recursive: true });
  const config = { ...PEOPLE, maxBuilding: 8, similarAt: 0.5, models: {}, public: { port: 1, secureCookie: secure }, ...more }, dbFile = join(dataDir, 'desk.sqlite'), store = openStore(dbFile, config), passcodes = openPasscodes(join(dataDir, 'passcodes.json')), lines = [], log = (x) => lines.push(String(x));
  for (const who of ['owner1', 'viewer1']) passcodes.set(who, PASS(who));
  const open = () => openModules({ defs, onSeed, dataDir, base: { config, example: {}, dataDir, home, root: ROOT, keyDir: join(top, 'keys'), site: {}, store, dbFile, inboxDir, held: () => null, log, ...base } });
  const modules = open(); if (start) await modules.startAll(); const modulesDoor = openModulesDoor({ modules, config, passcodes, dbFile, dataDir, log });
  const both = { modules, modulesDoor, dataDir, inboxDir, passcodes, ...server }, listeners = {};
  for (const [name, publicMode] of [['local', false], ['public', true]]) { const s = createDeskServer(store, { ...both, publicMode, secureCookie: false }); await new Promise((r) => { s.listen(0, '127.0.0.1', r); }); listeners[name] = s; }
  t.after(async () => { for (const s of Object.values(listeners)) { s.closeAllConnections(); s.close(); } await modules.stopAll(); modulesDoor.audit.close(); rmSync(top, { recursive: true, force: true }); });
  const port = (door) => listeners[door].address().port, cookies = {};
  const cookie = async (who) => (cookies[who] ??= (await call(port('public'), 'POST', '/login', { headers: { 'content-type': 'application/json' }, body: { user: who, passcode: PASS(who) } })).headers['set-cookie'][0].split(';')[0]);
  const own = (door) => ({ 'content-type': 'application/json', origin: `http${door === 'public' ? 's' : ''}://127.0.0.1:${port(door)}`, 'sec-fetch-site': 'same-origin' });
  // who on the local door is a name, on the public door a session behind a proxy that says https.
  const ask = async (method, path, body = null, { who = 'owner1', door = 'local', headers = {}, host } = {}) => call(port(door), method, path, { body, host, headers: { ...(method === 'GET' ? {} : own(door)), ...(door === 'local' ? (who ? { 'x-desk-user': who } : {}) : { 'x-forwarded-proto': 'https', ...(who ? { cookie: await cookie(who) } : {}) }), ...headers } });
  const act = (kind, verb, body = {}, o = {}) => ask('POST', `/api/modules/${kind}/${verb}`, verb === 'test' ? body : { passcode: PASS(o.who ?? 'owner1'), ...body }, o);
  return { top, dataDir, home, inboxDir, config, store, passcodes, modules, modulesDoor, open, lines, port, ask, act, cookie, list: async (o) => (await ask('GET', '/api/modules', null, o)).json?.modules };
}
// The ctx base of the seed, as the start of the desk builds it, on made-up folders: a store, the flow tables, no account and no repo of anybody. HOME, DESK_HOME and DESK_CONFIG
// are set for the time of the test, for the handover engine reads them itself.
export async function seedBase(t, more = {}) {
  const [server, { openDeskChainFlow }, { siteOf }, { openConnectors }, { DatabaseSync }, { readFileSync, writeFileSync }] = await Promise.all([import('../../src/server.mjs'), import('../../src/chainflow-api.mjs'), import('../../src/connectors-contract.mjs'), import('../../src/connectors.mjs'), import('node:sqlite'), import('node:fs')]);
  const top = mkdtempSync(join(tmpdir(), 'mod-seed-')), dataDir = join(top, 'data'), home = join(top, 'home'), inboxDir = join(dataDir, 'inbox'), configFile = join(top, 'config.json'); for (const d of [inboxDir, join(dataDir, 'pause'), join(home, 'repo'), join(home, '.claude', 'projects')]) mkdirSync(d, { recursive: true });
  const example = JSON.parse(readFileSync(join(ROOT, 'config.example.json'), 'utf8')), config = { ...PEOPLE, maxBuilding: 8, similarAt: 0.5, models: {}, pauseDir: join(dataDir, 'pause'), ...(typeof more === 'function' ? more({ home, top }) : more) }; writeFileSync(configFile, JSON.stringify(config));
  const was = { HOME: process.env.HOME, DESK_HOME: process.env.DESK_HOME, DESK_CONFIG: process.env.DESK_CONFIG }; Object.assign(process.env, { HOME: home, DESK_HOME: dataDir, DESK_CONFIG: configFile });
  const dbFile = join(dataDir, 'desk.sqlite'), store = openStore(dbFile, config), flowDb = new DatabaseSync(dbFile, { timeout: 5000 }), site = siteOf(config, { home, zone: 'UTC' }), calls = [];
  t.after(() => { flowDb.close(); for (const [k, v] of Object.entries(was)) if (v === undefined) delete process.env[k]; else process.env[k] = v; rmSync(top, { recursive: true, force: true }); });
  const exec = async (cmd, args = []) => { calls.push([cmd, ...args].join(' ')); return { code: 1, stdout: '', stderr: '' }; }, lines = [];
  return { config, example, dataDir, home, root: ROOT, keyDir: join(top, 'keys'), site, store, dbFile, flowDb, inboxDir, chainFlow: openDeskChainFlow({ config, home, dataDir, inboxDir }), connectors: openConnectors({ dataDir, keyDir: join(top, 'keys'), root: ROOT, home, log: () => {} }),
    passcodes: openPasscodes(join(dataDir, 'passcodes.json')), exec, held: () => null, kindOf: undefined, today: server, configFile, log: (x) => lines.push(String(x)), lines, calls };
}

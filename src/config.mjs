// The config loader: find the file, fill the defaults, check the keys. Pure; the server wires it in later.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { ACCOUNTS_HOME, CLAUDE_HOME, PRODUCT } from './connectors-contract.mjs';
import { FLOWS } from '../public/chainflow.js'; // Δ 2026-12-21 (T-0172): the flow words, one source

const fail = (code, message) => Object.assign(new Error(message), { code });
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const tilde = (p, home) => (typeof p === 'string' ? (p === '~' ? home : p.startsWith('~/') ? join(home, p.slice(2)) : p) : p);
const ID = /^[a-z0-9-]{1,40}$/;

// New object with the defaults filled in; the input is never changed, unknown keys stay.
export function applyDefaults(raw, { home = homedir() } = {}) {
  const c = structuredClone(raw ?? {});
  c.title ??= PRODUCT;
  c.tagline ??= 'Tickets, agents and activity.';
  c.flow = isObj(c.flow) ? c.flow : (c.flow === undefined ? {} : c.flow);
  if (isObj(c.flow)) {
    c.flow.localMachine ??= { id: 'local', label: 'This machine' };
    c.flow.modelExceptions ??= [];
  }
  c.paths = isObj(c.paths) ? c.paths : (c.paths === undefined ? {} : c.paths);
  if (isObj(c.paths)) {
    const p = c.paths;
    p.claudeDir = tilde(p.claudeDir ?? CLAUDE_HOME, home);
    p.accountsDir = tilde(p.accountsDir ?? ACCOUNTS_HOME, home);
    if (typeof c.chainFlowFile === 'string') p.chainFlowFile = c.chainFlowFile;
    else p.chainFlowFile ??= typeof p.claudeDir === 'string' ? join(p.claudeDir, 'hooks', 'chain-flow') : undefined;
    p.chainFlowFile = tilde(p.chainFlowFile, home);
  }
  if (c.decisions === undefined) c.decisions = {};
  if (isObj(c.decisions) && c.decisions.hosts === undefined) c.decisions.hosts = ['claude.ai'];
  return c;
}

// Δ 2026-12-21 (T-0193): the sign-in email map (top-level emails: email -> person name). A key is a lower-case,
// trimmed email that is no user name; a value is a user that is not an agent. Absent = no email sign-in.
export function checkEmails(cfg) {
  const bad = (what) => { throw fail('bad_config', `config key emails must ${what}`); };
  const emails = cfg?.emails;
  if (emails === undefined) return cfg;
  if (!isObj(emails)) bad('be an object of email to person name');
  if (!Array.isArray(cfg.users)) bad('come with users as a list');
  if (!Array.isArray(cfg.agents ?? [])) bad('come with agents as a list');
  const agents = cfg.agents ?? [];
  for (const [key, name] of Object.entries(emails)) {
    if (!key.includes('@')) bad(`have email keys with an @: ${key}`);
    if (key !== key.trim()) bad(`have keys without outer spaces: "${key}"`);
    if (key !== key.toLowerCase()) bad(`have lower-case keys: ${key}`);
    if (cfg.users.includes(key)) bad(`not use a user name as a key: ${key}`);
    if (typeof name !== 'string') bad(`map ${key} to a person name as text`);
    if (!cfg.users.includes(name)) bad(`map ${key} to a name in users`);
    if (agents.includes(name)) bad(`map ${key} to a person, not an agent`);
  }
  return cfg;
}

// Delta 2026-12-29 (T-0393): config.closers, people who are not owners and may close an answered junior issue.
// Absent = none. Each name is a user, not an agent, not the auto-move user.
export function checkClosers(cfg) {
  const closers = cfg?.closers;
  if (closers === undefined) return cfg;
  const bad = (what) => { throw fail('bad_config', `config key closers must ${what}`); };
  if (!Array.isArray(closers) || closers.some((x) => typeof x !== 'string')) bad('be a list of names');
  const users = Array.isArray(cfg.users) ? cfg.users : []; const agents = Array.isArray(cfg.agents) ? cfg.agents : [];
  const auto = cfg.autoMove?.user ?? 'auto';
  for (const n of closers) if (!users.includes(n) || agents.includes(n) || n === auto) bad(`name a person, not an agent: ${n}`);
  return cfg;
}

// Delta 2027-01-02 (T-0450): config.decisions, the register of decision pages and the hosts a page may stand on.
const HOST = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*$/;
export function checkDecisions(cfg) {
  const d = cfg?.decisions; if (d === undefined) return cfg;
  const bad = (what) => { throw fail('bad_config', `config key decisions${what}`); };
  if (!isObj(d)) bad(' must be an object with pagesFile and hosts');
  for (const k of Object.keys(d)) if (k !== 'pagesFile' && k !== 'hosts') bad(` must not hold ${k}`);
  if (d.pagesFile !== undefined && !(typeof d.pagesFile === 'string' && d.pagesFile.startsWith('/'))) bad('.pagesFile must be a full path');
  if (d.hosts !== undefined && !(Array.isArray(d.hosts) && d.hosts.length >= 1 && d.hosts.length <= 20 && d.hosts.every((h) => typeof h === 'string' && HOST.test(h)))) bad('.hosts must be a list of 1 to 20 host names in small letters');
  return cfg;
}

export function validateConfig(cfg) {
  const bad = (key, what) => { throw fail('bad_config', `config key ${key} must ${what}`); };
  if (typeof cfg.title !== 'string') bad('title', 'be text');
  if (typeof cfg.tagline !== 'string') bad('tagline', 'be text');
  if (cfg.port !== undefined && !(Number.isInteger(cfg.port) && cfg.port >= 1 && cfg.port <= 65535)) bad('port', 'be a whole number from 1 to 65535');
  if (!isObj(cfg.flow)) bad('flow', 'be an object');
  const lm = cfg.flow.localMachine;
  if (!isObj(lm)) bad('flow.localMachine', 'be an object with id and label');
  if (typeof lm.id !== 'string' || !ID.test(lm.id)) bad('flow.localMachine.id', 'match a-z, 0-9, dash (1-40)');
  if (typeof lm.label !== 'string') bad('flow.localMachine.label', 'be text');
  const me = cfg.flow.modelExceptions;
  if (!Array.isArray(me)) bad('flow.modelExceptions', 'be a list');
  me.forEach((r, i) => {
    const at = `flow.modelExceptions[${i}]`;
    if (!isObj(r)) bad(at, 'be an object');
    if (!FLOWS.includes(r.flow)) bad(`${at}.flow`, `be ${FLOWS.slice(0, -1).join(', ')} or ${FLOWS.at(-1)}`); // Δ 2026-12-21 (T-0172): any FLOWS word, fable too
    if (typeof r.role !== 'string') bad(`${at}.role`, 'be text');
    if (!Array.isArray(r.tickets) || r.tickets.some((x) => typeof x !== 'string')) bad(`${at}.tickets`, 'be a list of ticket keys');
    if (!Array.isArray(r.models) || r.models.some((x) => typeof x !== 'string')) bad(`${at}.models`, 'be a list of model names');
  });
  if (!isObj(cfg.paths)) bad('paths', 'be an object');
  for (const k of ['claudeDir', 'accountsDir', 'chainFlowFile']) if (typeof cfg.paths[k] !== 'string') bad(`paths.${k}`, 'be text');
  checkEmails(cfg); // Δ 2026-12-21 (T-0193): the sign-in email map
  checkClosers(cfg); // Δ 2026-12-29 (T-0393)
  checkDecisions(cfg);
  return cfg;
}

// File order, as server.mjs always did: DESK_CONFIG, then DESK_HOME/config.json, then <root>/config.json.
export async function loadConfig({ env = process.env, root, home = homedir() } = {}) {
  const file = env.DESK_CONFIG || join(env.DESK_HOME || root || process.cwd(), 'config.json');
  let text;
  try { text = await readFile(file, 'utf8'); } catch (e) {
    if (e.code === 'ENOENT') throw fail('no_config', `no config at ${file}: copy config.example.json to config.json`);
    throw e;
  }
  let raw;
  try { raw = JSON.parse(text); } catch (e) { throw fail('bad_json', `config file ${file} is not valid JSON: ${e.message}`); }
  if (!isObj(raw)) throw fail('bad_config', `config file ${file} must hold an object`);
  return { config: validateConfig(applyDefaults(raw, { home })), file };
}

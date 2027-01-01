// Shared by PSE-T1 to T5 (T-0237): one made-up tree that the frozen collector (c1e6cff) and the new one both read, and a
// check that compares everything they give and everything they store. All names, ids and texts are invented.
// The frozen side is a NEW module instance in every check (its own cache is empty): it always answers from the bytes on
// disk now. That matters for one case only: same size, same mtime, new text, where a warm frozen collector is stale itself.
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, utimesSync, readFileSync, statSync, existsSync, symlinkSync, renameSync, unlinkSync } from 'node:fs';
import { withPins } from '../fixtures/pins.mjs'; // T-0425: this test holds what OUR desk shows
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { isDeepStrictEqual } from 'node:util';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SRC = pathToFileURL(join(ROOT, 'src', 'collector.mjs')).href;
const FROZEN = pathToFileURL(join(ROOT, 'test', 'fixtures', 'pse', 'collector-cbcd13b.mjs')).href;
export const NOW = Date.parse('2026-12-20T09:00:00Z');
export const S = 1000, MIN = 60 * S, HOUR = 60 * MIN;
export const CONFIG = withPins({ flow: { activeMs: 90_000 } });

let n = 0;
const load = async (href) => { const url = `${href}?pse=${process.pid}-${++n}`; return Object.assign({ url }, await import(url)); };
export const newCollector = () => load(SRC); // one instance = one started desk: it keeps what it keeps until the "restart"
export const oldCollector = () => load(FROZEN);

// The Mac reporter of today over either collector: its file, with only the collector's address changed.
async function reporterOver(dir, url) {
  const text = readFileSync(join(ROOT, 'src', 'mac-reporter.mjs'), 'utf8').replace(/from '(\.[^']+)'/g, (_, p) =>
    `from '${p === './collector.mjs' ? url : new URL(p, SRC).href}'`);
  if (!text.includes(url)) throw new Error('mac-reporter.mjs no longer imports ./collector.mjs');
  const f = join(dir, `reporter-${++n}.mjs`); writeFileSync(f, text); return import(pathToFileURL(f).href);
}

// ---- lines of a chat file ----
const iso = (t) => new Date(t).toISOString();
const J = JSON.stringify;
export const user = (text, t, { cwd = '/work/zz', branch = 'main', ...more } = {}) => J({ type: 'user', timestamp: iso(t), cwd, gitBranch: branch, message: { role: 'user', content: text }, ...more });
export const said = (id, t, { model = 'claude-opus-zz', text = 'working', tool = null, input = 10, output = 5, read = 100, write = 1, cwd = '/work/zz', branch = 'main' } = {}) =>
  J({ type: 'assistant', timestamp: iso(t), cwd, gitBranch: branch, message: { id, model, usage: { input_tokens: input, output_tokens: output, cache_read_input_tokens: read, cache_creation_input_tokens: write },
    content: [{ type: 'text', text }, ...(tool ? [{ type: 'tool_use', name: tool[0], input: tool[1] }] : [])] } });
export const failed = (t, text) => J({ type: 'system', subtype: 'api_error', timestamp: iso(t), error: { message: text } });
export const title = (text) => J({ type: 'custom-title', customTitle: text });

// Secrets are put together here, so that no scanner and no reader takes them for real ones.
export const SECRETS = { key: 'sk' + '-zzzzinventedkey0123456789', mail: 'zz.nobody' + '@' + 'example.invalid', pass: 'zz-invented-pass-77', mac: 'zzmacuser' };

const spin = (ms) => { const end = performance.now() + ms; while (performance.now() < end) { /* the disk's clock ticks every few ms */ } };

export function firstDiff(a, b, at = '') {
  if (isDeepStrictEqual(a, b)) return null;
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    if (Array.isArray(a) && Array.isArray(b) && a.length !== b.length) return `${at}.length: old ${a.length}, new ${b.length}`;
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (!(k in a)) return `${at}.${k}: only new has it (${J(b[k])?.slice(0, 80)})`; if (!(k in b)) return `${at}.${k}: only old has it (${J(a[k])?.slice(0, 80)})`;
      const d = firstDiff(a[k], b[k], `${at}.${k}`); if (d) return d;
    }
    return `${at}: not the same kind of object`;
  }
  const show = (v) => { const s = typeof v === 'string' ? v : String(J(v)); return s.length > 120 ? `${s.slice(0, 60)}...(${s.length})...${s.slice(-40)}` : s; };
  return `${at}: old ${show(a)} | new ${show(b)}`;
}
export function same(label, a, b) { const d = firstDiff(a, b); if (d) throw new Error(`${label}: ${d}`); }

export const TABLES = { flow_agent: 'SELECT rowid AS r, * FROM flow_agent ORDER BY rowid', flow_task: 'SELECT rowid AS r, * FROM flow_task ORDER BY rowid', flow_snapshot: 'SELECT * FROM flow_snapshot ORDER BY n' };
export const rowsOf = (db, table) => db.prepare(TABLES[table]).all();
export const dump = (db) => J(Object.keys(TABLES).map((t) => rowsOf(db, t)));

// ---- the world: one tree, two databases, two inboxes (a collector removes the batch files it read) ----
export async function world(t, { onDisk = false, empty = false } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'desk-pse-')); t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = (...p) => { const d = join(root, ...p); mkdirSync(d, { recursive: true }); return d; };
  const projects = dir('projects'), proc = dir('proc'), boxes = [dir('inbox-old'), dir('inbox-new')], mods = dir('mods');
  const db = (who) => { const d = new DatabaseSync(onDisk ? join(root, `${who}.db`) : ':memory:'); if (onDisk) d.exec('PRAGMA journal_mode = WAL'); return d; };
  const w = { root, projects, proc, boxes, now: NOW, tickets: [], branches: {}, repos: null, config: CONFIG, checks: 0,
    chainFlow: { word: 'advanced', log: [] }, dbs: [db('old'), db('new')], nu: await newCollector() };
  w.nuReporter = await reporterOver(mods, w.nu.url);
  // A restart: the tables stay (on disk), every kept thing in memory is gone, the handle is a new one.
  w.restart = async () => { if (!onDisk) throw new Error('a restart needs onDisk'); for (const d of w.dbs) d.close(); w.dbs = [db('old'), db('new')]; w.nu = await newCollector(); w.nuReporter = await reporterOver(mods, w.nu.url); };
  w.folder = (name, { git = true } = {}) => { const d = dir('work', name); if (git) mkdirSync(join(d, '.git'), { recursive: true }); return d; };

  const at = (p) => join(projects, p);
  const stamp = (f, mtime) => utimesSync(f, mtime / 1000, mtime / 1000);
  w.path = at;
  w.write = (p, lines, mtime = w.now - 10 * S) => { const f = at(p); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, Array.isArray(lines) ? lines.join('\n') + '\n' : lines); stamp(f, mtime); return f; };
  w.lines = (p) => readFileSync(at(p), 'utf8').split('\n').filter(Boolean);
  w.add = (p, lines, mtime = w.now - 5 * S) => w.write(p, [...w.lines(p), ...lines], mtime);
  w.touch = (p, mtime) => stamp(at(p), mtime);
  w.gone = (p) => rmSync(at(p), { recursive: true, force: true });
  w.move = (a, b) => { mkdirSync(dirname(at(b)), { recursive: true }); renameSync(at(a), at(b)); };
  // New text, same size, the old time put back: only ctime tells. how 'swap' puts another file in its place (as mv does).
  w.sneak = (f, from, to, { how = 'write' } = {}) => {
    if (Buffer.byteLength(from) !== Buffer.byteLength(to)) throw new Error('sneak needs the same length');
    const was = statSync(f), text = readFileSync(f, 'utf8'); if (!text.includes(from)) throw new Error(`no "${from}" in ${f}`);
    spin(12); const target = how === 'swap' ? `${f}.tmp` : f;
    writeFileSync(target, text.replaceAll(from, to)); utimesSync(target, was.mtimeMs / 1000, was.mtimeMs / 1000); if (how === 'swap') renameSync(target, f);
    const is = statSync(f); if (is.size !== was.size || is.mtimeMs !== was.mtimeMs || is.ctimeMs === was.ctimeMs) throw new Error('the file is not a hidden change on this disk');
  };
  w.meta = (p, m, mtime = w.now - 10 * S) => w.write(p.replace(/\.jsonl$/, '.meta.json'), typeof m === 'string' ? m : J(m), mtime);
  w.pid = (pid, { ppid = 1, kb = 1000, argv = ['node'], comm = 'node', cwd = null } = {}) => { const d = join(proc, String(pid)); rmSync(d, { recursive: true, force: true }); mkdirSync(d);
    writeFileSync(join(d, 'status'), `Name:\t${comm}\nPPid:\t${ppid}\nVmRSS:\t  ${kb} kB\n`); writeFileSync(join(d, 'cmdline'), argv.join('\0') + '\0'); writeFileSync(join(d, 'comm'), comm + '\n'); if (cwd) symlinkSync(cwd, join(d, 'cwd')); };
  w.kill = (pid) => rmSync(join(proc, String(pid)), { recursive: true, force: true });
  w.inbox = (name, body, mtime = w.now - 5 * S) => { for (const b of boxes) { const f = join(b, name); writeFileSync(f, typeof body === 'string' ? body : J(body)); stamp(f, mtime); } };
  w.inboxGone = (name) => { for (const b of boxes) if (existsSync(join(b, name))) unlinkSync(join(b, name)); };
  w.sneakInbox = (name, from, to) => { for (const b of boxes) w.sneak(join(b, name), from, to); };

  const flowOf = (word, log) => ({ flowAt: (ms) => { let f = null; for (const e of log) if (e.at <= ms) f = e.flow; return Number.isFinite(ms) ? f ?? 'advanced' : word; } });
  w.opts = (i) => ({ db: w.dbs[i], claudeProjectsDir: projects, procRoot: proc, now: w.now, config: w.config, boardTickets: structuredClone(w.tickets), repos: w.repos,
    inboxDir: boxes[i], runGit: async (cwd) => { const b = w.branches[cwd]; if (b instanceof Error) throw b; return b ?? null; } });
  w.collectNew = (more = {}) => quiet(() => w.nu.collect({ ...w.opts(1), ...more }));
  // Runs one round of both and compares: the round's answer, every column of the three tables, the list, the graph, the
  // bare parse() and the Mac reporter's snapshot. Any difference throws with its label, path and both values.
  w.check = async (label) => {
    w.checks++; const old = await oldCollector();
    const bare = ({ ms, ...r }) => JSON.parse(J(r).replaceAll('inbox-old', 'inbox').replaceAll('inbox-new', 'inbox'));
    const a = await quiet(() => old.collect(w.opts(0))); const b = await w.collectNew();
    same(`${label}: collect()`, bare(a), bare(b));
    // seen_at of an ended row is when it was last written (review of T-0237: an unchanged row is not written again, PSE-T9); of a running one it is this round, as before.
    const cols = (d, table) => rowsOf(d, table).map((r) => (table === 'flow_agent' && r.state !== 'active' ? { ...r, seen_at: 'ended' } : r));
    for (const table of Object.keys(TABLES)) same(`${label}: ${table}`, cols(w.dbs[0], table), cols(w.dbs[1], table));
    for (const state of ['all', 'active', 'ended']) same(`${label}: listAgents ${state}`, old.listAgents(w.dbs[0], { state, config: w.config }), w.nu.listAgents(w.dbs[1], { state, config: w.config }));
    same(`${label}: listTasks`, old.listTasks(w.dbs[0], { config: w.config }), w.nu.listTasks(w.dbs[1], { config: w.config }));
    const flow = { config: w.config, now: w.now, tickets: w.tickets, chainFlow: flowOf(w.chainFlow.word, w.chainFlow.log) };
    const g = old.buildFlow(w.dbs[0], flow); same(`${label}: buildFlow`, g, w.nu.buildFlow(w.dbs[1], flow));
    if (w.nu.listAgentsPage) same(`${label}: buildFlow with agents`, g, w.nu.buildFlow(w.dbs[1], { ...flow, agents: w.nu.listAgents(w.dbs[1], { config: w.config }) }));
    await w.checkParse(label, {}, old);
    const snap = (m) => m.snapshot(projects, { now: w.now, sinceMs: 100 * 24 * HOUR });
    same(`${label}: reporter snapshot()`, await snap(await reporterOver(mods, old.url)), await snap(w.nuReporter));
    return { old: a, nu: b };
  };
  w.checkParse = async (label, opts = {}, old = null) => {
    const o = await (old ?? await oldCollector()).parse(projects, w.now, opts), x = await w.nu.parse(projects, w.now, opts);
    same(`${label}: parse() ${J(opts)}`, o, x); return x;
  };
  w.row = (id) => w.dbs[1].prepare('SELECT * FROM flow_agent WHERE id = ?').get(id);
  if (!empty) small(w);
  return w;
}
async function quiet(fn) { const was = console.warn; console.warn = () => {}; try { return await fn(); } finally { console.warn = was; } }

// The usual tree: two leads with helpers, a workflow helper, a helper whose lead has no file (nobody looks for it), tickets, processes, a Mac.
export const L1 = '11111111-zzzz-4bbb-8ccc-000000000001', L2 = '22222222-zzzz-4bbb-8ccc-000000000002', L3 = '33333333-zzzz-4bbb-8ccc-000000000003', LOST = '44444444-zzzz-4bbb-8ccc-000000000004';
export const P1 = `-work-alpha/${L1}.jsonl`, P2 = `-work-beta/${L2}.jsonl`, P3 = `-work-beta/${L3}.jsonl`;
export const H1 = `-work-alpha/${L1}/subagents/agent-h1.jsonl`, H2 = `-work-alpha/${L1}/subagents/agent-h2.jsonl`, H3 = `-work-alpha/${L1}/subagents/workflows/wf1/agent-h3.jsonl`,
  H4 = `-work-beta/${L2}/subagents/agent-h4.jsonl`, H5 = `-work-gone/${LOST}/subagents/agent-h5.jsonl`;
export const macAgent = (id, more = {}) => ({ id, session: id, parent: null, kind: 'lead', project: 'zeta', model: 'claude-opus-zz', title: `mac ${id}`, ask: `ask ${id}`, prompt: `the whole prompt of ${id}`, state: 'active', started: NOW - HOUR, last: NOW - MIN, ...more });
export const macFile = (agents, machine = 'mac') => ({ machine, at: NOW, agents });
function small(w) {
  const alpha = w.folder('alpha'), beta = w.folder('beta'); Object.assign(w, { alpha, beta });
  const A = { cwd: alpha, branch: 'feature/zz-one' }, B = { cwd: beta, branch: 'main' }; const t = NOW - 2 * HOUR;
  w.write(P1, [title('lead alpha'), user('do the first job', t, A), said('m1', t + S, { ...A, text: 'reading\nmore', tool: ['Read', { file_path: `${alpha}/a.txt` }] }), said('m2', t + 2 * S, { ...A, model: 'claude-sonnet-zz', text: 'done with a' })], NOW - 20 * S);
  w.write(H1, [user('build T-0101 of it', t, A), said('h1a', t + S, { ...A, text: 'half way' })], NOW - 30 * S); w.meta(H1, { name: 'build one', description: 'build T-0101: one' });
  // no cwd of its own: it takes its lead's folder
  w.write(H2, [J({ type: 'user', timestamp: iso(t), message: { content: 'check it' } }), said('h2a', t + S, { cwd: null, branch: null, text: 'all right' })], NOW - 40 * MIN); w.meta(H2, { description: 'a check', finished: true });
  w.write(H3, [user('flow step', t, A), said('h3a', t + S, A)], NOW - 5 * MIN); w.meta(H3, { name: 'step', parentAgentId: 'h1' });
  w.write(P2, [user('second job', t, B), said('m3', t + S, B), failed(t + 2 * S, 'the line is busy')], NOW - 40 * S);
  w.write(H4, [user('small thing', t, B), said('h4a', t + S, B)], NOW - 20 * MIN); w.meta(H4, { name: 'helper four' });
  w.write(P3, [title('third'), user('third job', t, B), said('m4', t + S, B)], NOW - 3 * HOUR);
  w.write(H5, [user('orphan', t), said('h5a', t + S)], NOW - 50 * MIN); w.meta(H5, { name: 'orphan', finished: true });
  w.pid(100, { comm: 'claude', kb: 5000, argv: ['claude', '--resume', L1] }); w.pid(101, { ppid: 100, kb: 700 }); w.pid(200, { comm: 'claude', kb: 3000, argv: ['claude'], cwd: beta });
  w.tickets = [ticket('T-0101', { name: 'one' }), ticket('T-0102', { branch: 'feature/zz-one' }), ticket('T-0103', { agent: 'helper four' }), ticket('T-0104', { branch: 'main', agent: 'third' })];
  w.inbox('mac.json', macFile([macAgent('m-a', { title: 'T-0101 on the mac' }), macAgent('m-b', { parent: 'm-a', session: 'm-a', kind: 'helper' })]));
}
export const ticket = (key, more = {}) => ({ key, name: `job ${key}`, ownerWords: `words ${key}`, status: 'building', branch: null, agent: null, createdAt: new Date(NOW - 3 * HOUR).toISOString(), ...more });

// ---- counters that do not trust the collector's own figures ----
// Every run of the first masking rule, with the text it got. Put it round one round only.
export async function maskCalls(fn) {
  const was = String.prototype.replace; const texts = [];
  // eslint-disable-next-line no-extend-native
  String.prototype.replace = function (p, r) { if (p instanceof RegExp && p.source.startsWith('\\b(sk-')) texts.push(String(this)); return was.call(this, p, r); };
  try { return { value: await fn(), texts }; } finally { String.prototype.replace = was; }
}
// Every whole read of a file by node:fs, by path.
export async function fileReads(fn) {
  const keep = { readFileSync: fs.readFileSync, createReadStream: fs.createReadStream }; const paths = [];
  for (const k of Object.keys(keep)) fs[k] = function (p, ...a) { paths.push(String(p)); return keep[k].call(this, p, ...a); };
  syncBuiltinESMExports();
  try { return { value: await fn(), paths, chats: paths.filter((p) => p.endsWith('.jsonl')), metas: paths.filter((p) => p.endsWith('.meta.json')) }; }
  finally { Object.assign(fs, keep); syncBuiltinESMExports(); }
}

// A handle that notes each transaction: rows written in it, its COMMIT, and what `hooks` wants to see or break.
export function watchDb(real, hooks = {}) {
  const parts = []; let cur = null, checkpointMs = 0;
  const run = (sql, go) => {
    const w = /^\s*(BEGIN|COMMIT|ROLLBACK|PRAGMA)\b/i.exec(sql)?.[1]?.toUpperCase();
    if (w === 'BEGIN') { hooks.begin?.(parts.length); cur = { upserts: 0, ids: [], sql: [] }; }
    if (w === 'COMMIT') hooks.commit?.(parts.length, cur);
    if (w === 'PRAGMA') hooks.pragma?.(sql, cur);
    const t0 = performance.now(); const v = go();
    if (/wal_checkpoint/i.test(sql)) checkpointMs = Math.max(checkpointMs, performance.now() - t0);
    if (w === 'COMMIT' || w === 'ROLLBACK') { parts.push({ ...cur, end: w, commitMs: performance.now() - t0 }); cur = null; }
    return v;
  };
  const statement = (sql, st) => new Proxy(st, { get(s, k) { const v = s[k]; if (typeof v !== 'function') return v;
    return (...a) => { cur?.sql.push(sql);
      if (k === 'run' && /^\s*INSERT INTO flow_agent\b/i.test(sql)) { if (cur) { cur.upserts++; cur.ids.push(a[0]); } hooks.upsert?.(a, cur, parts.length); }
      return run(sql, () => v.apply(s, a)); }; } });
  const db = new Proxy(real, { get(d, k) { if (k === 'exec') return (sql) => run(sql, () => d.exec(sql)); if (k === 'prepare') return (sql) => statement(sql, d.prepare(sql));
    const v = d[k]; return typeof v === 'function' ? v.bind(d) : v; } });
  return { db, parts, waits: () => ({ commit: Math.round(Math.max(0, ...parts.map((p) => p.commitMs))), checkpoint: Math.round(checkpointMs) }) };
}

// Runs fn with an immediate that fires in every turn of the loop; each(k) is called in each. Gives the CPU time of the
// longest stretch between two turns (process.cpuUsage: a loaded machine does not move it much; helper threads count too).
export async function perTurn(fn, each = () => {}) {
  let on = true, turns = 0, longest = 0, last = process.cpuUsage(), broke = null;
  const beat = () => { const c = process.cpuUsage(last); longest = Math.max(longest, (c.user + c.system) / 1000); turns++; if (!broke) try { each(turns); } catch (e) { broke = e; } last = process.cpuUsage(); if (on) setImmediate(beat); };
  setImmediate(beat); await new Promise((r) => setImmediate(r)); longest = 0;
  let value; try { value = await fn(); } finally { await new Promise((r) => setImmediate(r)); on = false; }
  if (broke) throw broke; return { value, turns, cpuMs: longest };
}

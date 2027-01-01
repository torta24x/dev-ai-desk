// The deployment architecture (T-0072): the two linked graphs and the rules of the one state file the release
// loop writes at every step (the config key pipelineFile). The board only reads that file;
// scripts/pipeline-state.mjs is the one writer. Nothing on the graph is typed by hand.
import { readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { dirname, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const STATE_FILE = 'pipeline-state.json'; // in the data folder, when the config names no other (pipelineFile)
const fail = (msg) => { throw new Error(msg); };
export const STATES = ['waiting', 'running', 'green', 'red', 'held', 'done'];
const RUNS_KEPT = 500; // the file stays small; the panel shows the last 5 per node
const TEXT_MAX = 200;

// T-0425: the graphs are a file, not code: { "graphs": [ { id, title, note, nodes: [{ id, label, col, row, owner, does, inputs, outputs, command,
// links? }], edges: [{ from, to, red?, cross?, label? }] } ] }. col and row place a node on its graph's grid; the page turns them into pixels.
// jump: the node another graph starts from. A desk names its file in the config (pipelineGraphFile); the example is one house's own way to deploy.
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const EXAMPLE_GRAPH = join(ROOT, 'examples', 'pipeline', 'graph.example.json');
const nodesOf = (graphs) => new Set(graphs.flatMap((g) => g.nodes.map((n) => n.id)));
const tilde = (p, home) => (p === '~' || p.startsWith('~/') ? join(home, p.slice(1)) : p);
// -> the graphs; throws words a person can act on.
export function readGraphFile(file) {
  let got; try { got = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { fail(`${file} ${e.code ? `cannot be read (${e.code})` : 'is not JSON'}`); }
  const rows = (v) => Array.isArray(v) && v.every((x) => x && typeof x === 'object'), list = got?.graphs, ids = new Set();
  if (!rows(list) || !list.length || !list.every((g) => typeof g.id === 'string' && rows(g.nodes) && rows(g.edges) && g.nodes.every((n) => typeof n.id === 'string' && !ids.has(n.id) && ids.add(n.id)))) fail(`${file} holds no graphs: see examples/pipeline/graph.example.json`);
  if (!list.every((g) => g.edges.every((e) => ids.has(e.from) && ids.has(e.to)))) fail(`${file}: an edge names a node that is not there`);
  return list;
}
// The example, for the writer of the state file and the Docs graphs when no other is given; a copy of the program without the examples has none.
export const GRAPHS = (() => { try { return readGraphFile(EXAMPLE_GRAPH); } catch { return []; } })();

const text = (v, what, { need = false } = {}) => {
  if (v == null || v === '') { if (need) fail(`${what} is needed`); return null; }
  const s = String(v).trim();
  if (need && !s) fail(`${what} is needed`);
  if (s.length > TEXT_MAX || /[\u0000-\u001f]/.test(s)) fail(`${what} must be one line of at most ${TEXT_MAX} characters`);
  return s || null;
};
// A link is a web address or a file path on this machine; nothing the page could run.
const linkOk = (u) => typeof u === 'string' && u.length <= 500 && (/^https?:\/\//i.test(u) || /^[~/.]/.test(u));
const cleanLinks = (links) => {
  const out = {};
  for (const [k, v] of Object.entries(links ?? {})) {
    if (!/^[\w-]{1,30}$/.test(k) || !linkOk(v)) fail(`link ${k}=${v} is not a web address or file path`);
    out[k] = v;
  }
  return out;
};

export const emptyState = () => ({ version: 1, updatedAt: null, items: [], runs: [] });

// One step of the loop: the item (a ticket, branch or release name) and its chunk now sit at this node in this state.
export function setItem(state, input, at = new Date().toISOString(), graphs = GRAPHS) {
  const nodes = nodesOf(graphs);
  const item = text(input.item, 'item', { need: true }); const chunk = text(input.chunk, 'chunk') ?? 'all';
  if (!nodes.has(input.node)) fail(`node ${input.node} is not on the graph: ${[...nodes].join(', ')}`);
  if (!STATES.includes(input.state)) fail(`state ${input.state} is not one of ${STATES.join(', ')}`);
  const links = cleanLinks(input.links);
  const old = state.items.find((i) => i.item === item && i.chunk === chunk);
  const moved = !old || old.node !== input.node || old.state !== input.state;
  const row = { item, chunk, ticket: text(input.ticket, 'ticket') ?? old?.ticket ?? null, branch: text(input.branch, 'branch') ?? old?.branch ?? null,
    sha: text(input.sha, 'sha') ?? old?.sha ?? null, node: input.node, state: input.state, since: moved ? at : old.since, links: { ...(old?.links ?? {}), ...links } };
  const items = old ? state.items.map((i) => (i === old ? row : i)) : [...state.items, row];
  const runs = moved ? [...state.runs, { at, item, chunk, node: row.node, state: row.state, sha: row.sha, links: row.links }].slice(-RUNS_KEPT) : state.runs;
  return { ...state, updatedAt: at, items, runs };
}
// The item left the pipeline (live, or given up): its rows go; the run list keeps a line for it.
export function dropItem(state, item, chunk = null, at = new Date().toISOString()) {
  const gone = state.items.filter((i) => i.item === item && (chunk == null || i.chunk === chunk));
  return { ...state, updatedAt: at, items: state.items.filter((i) => !gone.includes(i)),
    runs: [...state.runs, ...gone.map((i) => ({ at, item: i.item, chunk: i.chunk, node: i.node, state: 'done', sha: i.sha, links: i.links }))].slice(-RUNS_KEPT) };
}

// Rows the writer could not have written are left out, so a hand edit never draws something odd.
const goodRow = (r, nodes) => r && typeof r === 'object' && typeof r.item === 'string' && r.item.trim() && nodes.has(r.node) && STATES.includes(r.state);
export function readState(file, graphs = GRAPHS) {
  const nodes = nodesOf(graphs); let raw; try { raw = readFileSync(file, 'utf8'); } catch { return { ...emptyState(), missing: true }; }
  let got; try { got = JSON.parse(raw); } catch { return { ...emptyState(), error: `${file} is not JSON` }; }
  if (!got || typeof got !== 'object') return { ...emptyState(), error: `${file} is not an object` };
  const items = (Array.isArray(got.items) ? got.items : []).filter((r) => goodRow(r, nodes)).map((r) => ({ ...r, links: r.links && typeof r.links === 'object' ? Object.fromEntries(Object.entries(r.links).filter(([, v]) => linkOk(v))) : {} }));
  const runs = (Array.isArray(got.runs) ? got.runs : []).filter((r) => goodRow({ ...r, state: r?.state }, nodes));
  return { version: 1, updatedAt: typeof got.updatedAt === 'string' ? got.updatedAt : null, items, runs };
}
// Written whole: a temp file, then a rename, so a reader never sees half a file.
export function writeState(file, state) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file + '.tmp', JSON.stringify(state, null, 1) + '\n'); renameSync(file + '.tmp', file);
}

// The red path: from each node holding a red item, the red edges onward, followed through.
function redPath(items, graphs) {
  const all = graphs.flatMap((g) => g.edges);
  const nodes = [...new Set(items.filter((i) => i.state === 'red').map((i) => i.node))];
  const edges = []; const seen = new Set(); const todo = [...nodes];
  while (todo.length) {
    const at = todo.shift(); if (seen.has(at)) continue; seen.add(at);
    for (const e of all) if (e.red && e.from === at) { edges.push(`${e.from}>${e.to}`); todo.push(e.to); }
  }
  return { nodes, edges };
}
// What the page draws: the graphs, every live item, the last 5 runs per node (newest first) and the red path.
// names = { "a word in these texts": "the word to show" }, from the config key pipelineNames: the texts here use a made-up product.
export function pipelineView(state, names = null, graphs = GRAPHS) {
  const say = (v) => { let s = JSON.stringify(v); for (const [from, to] of Object.entries(names ?? {})) if (from) s = s.replaceAll(JSON.stringify(from).slice(1, -1), JSON.stringify(String(to)).slice(1, -1)); return JSON.parse(s); };
  const runs = {};
  for (const r of [...state.runs].reverse()) { const list = (runs[r.node] ??= []); if (list.length < 5) list.push(r); }
  return { graphs: names ? say(graphs) : graphs, states: STATES, items: state.items, runs, red: redPath(state.items, graphs), updatedAt: state.updatedAt, ...(state.error ? { error: state.error } : {}), ...(state.missing ? { missing: true } : {}) };
}
// 2027-01-01 (T-0425): the words of the Deploy module, for the module and for the writer script, so both use the same two files. What the config file says, by the
// key of the field: a key that it does not hold is undefined and the page may give it. DESK_PIPELINE beats pipelineFile, as before; with no pipelineFile it is the last choice.
export const deployValues = (config, env = process.env) => ({ graphFile: config?.pipelineGraphFile || undefined, stateFile: config?.pipelineFile ? env.DESK_PIPELINE || config.pipelineFile : undefined });
export const openDeploy = ({ config = {}, values = {}, env = process.env, ...more }) => openPipeline({ ...more, config: { ...config, pipelineGraphFile: values.graphFile, pipelineFile: values.stateFile || env.DESK_PIPELINE } });
// T-0425: the pipeline of one desk. file = the state file (the caller's own, else config.pipelineFile, else the one in the data folder); graphs = null when
// the config names no graph file, or one that cannot be used (said once, in the log): then the page has no Deploy tab.
// A graph file that is not absolute is looked for from the folder of the program.
export function openPipeline({ config = {}, file = null, dataDir = null, home = '', log = console.error } = {}) {
  const path = (v) => (typeof v === 'string' && v ? tilde(v, home) : null), named = path(config?.pipelineGraphFile);
  const state = file ?? path(config?.pipelineFile) ?? (dataDir ? join(dataDir, STATE_FILE) : null); let graphs = null;
  if (named) try { graphs = readGraphFile(isAbsolute(named) ? named : join(ROOT, named)); } catch (e) { log(`pipeline: ${e.message}; the Deploy tab is off`); }
  const empty = { ...emptyState(), missing: true };
  return { file: state, graphs, answer: () => (graphs ? pipelineView(state ? readState(state, graphs) : empty, config.pipelineNames ?? null, graphs) : { off: true }) };
}

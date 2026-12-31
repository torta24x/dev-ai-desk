// The deployment architecture (T-0072): the two linked graphs and the rules of the one state file the release
// loop writes at every step (~/code/my-ops/scratch/release/pipeline-state.json). The board only reads that file;
// scripts/pipeline-state.mjs is the one writer. Nothing on the graph is typed by hand.
import { readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { homedir } from 'node:os';

export const DEFAULT_FILE = join(homedir(), 'code/my-ops/scratch/release/pipeline-state.json');
export const STATES = ['waiting', 'running', 'green', 'red', 'held', 'done'];
const RUNS_KEPT = 500; // the file stays small; the panel shows the last 5 per node
const TEXT_MAX = 200;

// col and row place a node on its graph's grid; the page turns them into pixels. jump: the node another graph starts from.
const node = (id, label, col, row, owner, does, inputs, outputs, command, more = {}) => ({ id, label, col, row, owner, does, inputs, outputs, command, ...more });
export const GRAPHS = [
  { id: 'development', title: 'Development', note: 'From the owner\'s ask to a feature ready to ship (Dev Desk board, QServer)',
    nodes: [
      node('ask', 'Owner ask', 0, 0, 'owner', 'The owner says what is wanted, in their own words, from the phone, the Mac or the board.', 'Owner words', 'A ticket in Inbox', 'Board: New ticket, or desk new'),
      node('brief', 'Brief', 1, 0, 'manager', 'The manager runs the repeat check, fills version, category, feature and repo, and writes the five-line prompt.', 'Ticket in Inbox', 'Ticket in Ready with prompt and acceptance', 'desk similar; desk set T-n; desk move T-n ready', { links: { rules: '~/code/my-ops/dev-desk/manager/CLAUDE.md' } }),
      node('plan', 'Plan and split', 2, 0, 'manager', 'The work is split into chunks that share no files (300 to 400 lines each); each chunk gets a branch, a worktree and a builder.', 'Ready tickets, git diff --stat', 'Chunks with branch, agent and model; file claims', 'desk claim T-n <files>; desk move T-n building', { links: { sop: '~/.claude/skills/parallel-release/SKILL.md' } }),
      node('build', 'Builders, test first', 3, 0, 'builder', 'One builder per chunk: red test, fix, green, mutation check. Owns only its chunk\'s files.', 'Chunk prompt, branch', 'Commits with a TDD evidence row', 'mattpocock-skills:tdd; node --test / vitest'),
      node('review', 'Reviews', 4, 0, 'builder', 'Parallel reviews per chunk: code-review, security-review, code-review-skill; thermos for money, stock and permissions. Findings go back to the builders.', 'Chunk diff', 'Findings with file:line, fixed test first', 'code-review; security-review; code-review-skill; pstack:thermos'),
      node('ready', 'Feature ready', 5, 0, 'manager', 'The chunk is reviewed and green locally; it is handed to the deployment loop. Click through to the Deployment graph.', 'Reviewed, green chunk', 'ready.json for the Mac loop', 'write-ready.sh <name> <branch>', { jump: 'gate' }),
    ],
    edges: [{ from: 'ask', to: 'brief' }, { from: 'brief', to: 'plan' }, { from: 'plan', to: 'build' }, { from: 'build', to: 'review' }, { from: 'review', to: 'ready' },
      { from: 'review', to: 'build', back: true, label: 'findings' }] },
  { id: 'deployment', title: 'Deployment', note: 'From a ready feature to live on AWS dev (QServer gate, Mac loop, GitHub, AWS)',
    nodes: [
      node('gate', 'Local gate', 0, 0, 'manager', 'Typecheck, lint, full vitest, e2e smoke on QServer, all on one sha, machine quiet.', 'Ready branch', 'Gate logs; ready.json', 'preflight --fast; pnpm ci:prepush', { links: { logs: '~/code/my-ops/scratch/release/ci/' } }),
      node('push', 'Push', 1, 0, 'mac-loop', 'The Mac loop reads ready.json, checks the sha, that it contains dev and has no secrets, then pushes the branch.', 'ready.json', 'Branch on GitHub; taken.json', 'ci-loop.sh (Mac)'),
      node('pr', 'Pull request', 2, 0, 'mac-loop', 'A PR into dev is opened for the branch.', 'Pushed branch', 'PR into dev', 'gh pr create --base dev'),
      node('ci', 'CI shards', 3, 0, 'github', 'GitHub CI on the QServer runners: test, typecheck and the e2e shards; CAD e2e runs in its own non-blocking job.', 'PR', 'Green or red run with job logs', 'GitHub Actions (actions-runner 1 to 6)'),
      node('merge', 'Merge', 4, 0, 'mac-loop', 'A green PR is merged into dev at once; a red one never is.', 'Green PR', 'dev moves forward', 'gh pr merge --merge'),
      node('devci', 'Dev CI', 4, 1, 'github', 'The push to dev runs CI again; it must be green before AWS takes it.', 'dev push', 'Green dev sha', 'GitHub Actions on dev'),
      node('awsbuild', 'AWS build', 3, 1, 'aws', 'The AWS watcher sees a green dev and builds the image.', 'Green dev sha', 'Image', 'agerp watch dev (every 2 min)'),
      node('deploy', 'Deploy', 2, 1, 'aws', 'The image is deployed to AWS dev and migrations run.', 'Image', 'Running containers', 'deploy-branch.sh <branch>; agerp hold dev'),
      node('checks', 'Six checks', 1, 1, 'aws', 'last-sha equals the sha, the site answers 200, a fake login gets 401, containers healthy, migrations applied, logs clean.', 'Deployed sha', 'Pass or fail per check', '/opt/ac-erp/dev/last-sha; curl https://dev.erp.example.com'),
      node('live', 'Live on dev', 0, 1, 'aws', 'The feature is live on https://dev.erp.example.com.', 'Six checks green', 'Live site', 'https://dev.erp.example.com', { links: { site: 'https://dev.erp.example.com' } }),
      node('redlogs', 'Fix loop (red.md)', 5, 0.5, 'mac-loop', 'A red run: the failed job logs are saved to red.md and handed to that chunk\'s builder; the chunk goes round again.', 'Red CI run', 'red.md with failed logs; back to the builders', 'gh run view --job <id> --log-failed', { red: true }),
    ],
    edges: [{ from: 'gate', to: 'push' }, { from: 'push', to: 'pr' }, { from: 'pr', to: 'ci' }, { from: 'ci', to: 'merge' }, { from: 'merge', to: 'devci' },
      { from: 'devci', to: 'awsbuild' }, { from: 'awsbuild', to: 'deploy' }, { from: 'deploy', to: 'checks' }, { from: 'checks', to: 'live' },
      { from: 'ci', to: 'redlogs', red: true }, { from: 'devci', to: 'redlogs', red: true }, { from: 'checks', to: 'redlogs', red: true },
      { from: 'redlogs', to: 'build', red: true, cross: true, label: 'back to the builders' }] },
];
const NODES = new Map(GRAPHS.flatMap((g) => g.nodes.map((n) => [n.id, n])));
const EDGES = GRAPHS.flatMap((g) => g.edges);

const fail = (msg) => { throw new Error(msg); };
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
export function setItem(state, input, at = new Date().toISOString()) {
  const item = text(input.item, 'item', { need: true }); const chunk = text(input.chunk, 'chunk') ?? 'all';
  if (!NODES.has(input.node)) fail(`node ${input.node} is not on the graph: ${[...NODES.keys()].join(', ')}`);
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
const goodRow = (r) => r && typeof r === 'object' && typeof r.item === 'string' && r.item.trim() && NODES.has(r.node) && STATES.includes(r.state);
export function readState(file = DEFAULT_FILE) {
  let raw; try { raw = readFileSync(file, 'utf8'); } catch { return { ...emptyState(), missing: true }; }
  let got; try { got = JSON.parse(raw); } catch { return { ...emptyState(), error: `${file} is not JSON` }; }
  if (!got || typeof got !== 'object') return { ...emptyState(), error: `${file} is not an object` };
  const items = (Array.isArray(got.items) ? got.items : []).filter(goodRow).map((r) => ({ ...r, links: r.links && typeof r.links === 'object' ? Object.fromEntries(Object.entries(r.links).filter(([, v]) => linkOk(v))) : {} }));
  const runs = (Array.isArray(got.runs) ? got.runs : []).filter((r) => goodRow({ ...r, state: r?.state }));
  return { version: 1, updatedAt: typeof got.updatedAt === 'string' ? got.updatedAt : null, items, runs };
}
// Written whole: a temp file, then a rename, so a reader never sees half a file.
export function writeState(file, state) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file + '.tmp', JSON.stringify(state, null, 1) + '\n'); renameSync(file + '.tmp', file);
}

// The red path: from each node holding a red item, the red edges onward, followed through.
function redPath(items) {
  const nodes = [...new Set(items.filter((i) => i.state === 'red').map((i) => i.node))];
  const edges = []; const seen = new Set(); const todo = [...nodes];
  while (todo.length) {
    const at = todo.shift(); if (seen.has(at)) continue; seen.add(at);
    for (const e of EDGES) if (e.red && e.from === at) { edges.push(`${e.from}>${e.to}`); todo.push(e.to); }
  }
  return { nodes, edges };
}
// What the page draws: the graphs, every live item, the last 5 runs per node (newest first) and the red path.
// names = { "a word in these texts": "the word to show" }, from the config key pipelineNames: the texts here use a made-up product.
export function pipelineView(state, names = null) {
  const say = (v) => { let s = JSON.stringify(v); for (const [from, to] of Object.entries(names ?? {})) if (from) s = s.replaceAll(JSON.stringify(from).slice(1, -1), JSON.stringify(String(to)).slice(1, -1)); return JSON.parse(s); };
  const runs = {};
  for (const r of [...state.runs].reverse()) { const list = (runs[r.node] ??= []); if (list.length < 5) list.push(r); }
  return { graphs: names ? say(GRAPHS) : GRAPHS, states: STATES, items: state.items, runs, red: redPath(state.items), updatedAt: state.updatedAt, ...(state.error ? { error: state.error } : {}), ...(state.missing ? { missing: true } : {}) };
}

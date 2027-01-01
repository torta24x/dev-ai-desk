// Flow collector: who is working, on what, with which model, how much memory, read every 30 s with no model tokens.
// Sources: Claude transcripts (~/.claude/projects/<project>/<session>.jsonl and <session>/subagents/agent-*.jsonl
// with .meta.json), /proc for memory per process tree, git for the branch, the board for tickets.
// Paths found inside transcripts are data: shown, never opened.
// Δ 2026-12-24 (T-0237): a round no longer holds the main thread: what did not change is not worked out again, the rest runs in slices.
import { createReadStream, readdirSync, readFileSync, readlinkSync, statSync, unlinkSync } from 'node:fs';
import { stageFor } from './stage.mjs'; // T-0007
import { createInterface } from 'node:readline';
import { join, basename, sep } from 'node:path';
import { execFile } from 'node:child_process';
import { ticketFlow, modelMismatch } from './chain-flow.mjs'; // Δ 2026-12-12 (T-0119): flow per ticket
import { loopRole, chainEdges, chainStages, finalReviews, modelColour, DEFAULT_COLOURS, letterOf, whoOf } from './flow-chain.mjs';
import { repoName, repoOfCwd } from './repos.mjs';
import { NOT_MACHINES as RESERVED, isHere, siteOf } from './connectors-contract.mjs'; // T-0425

export { loopRole, modelColour, DEFAULT_COLOURS }; // Δ 2026-12-05 (T-0094): the colour map moved beside the chain's stage models

const MB = 1024 * 1024;
const DOING_MAX = 160, RESULT_MAX = 2000;
export const PROMPT_MAX = 20000; // Δ 2026-12-06 (T-0105): one cap, the Mac reporter reads it too
const ASK_MAX = 160; // a graph card's prompt line
const FILE_TOOLS = new Set(['Read', 'Edit', 'Write', 'MultiEdit', 'NotebookEdit']);

// Claude writes and deletes these files while we read them: a folder or file that cannot be read is skipped.
const names = (d) => { try { return readdirSync(d); } catch { return []; } };
const statOf = (p) => { try { return statSync(p); } catch { return null; } };
const cut = (s, n) => (s && s.length > n ? s.slice(0, n) : s);
// Cut first (a little over, so a secret on the edge is still seen whole), mask, then cut to size: a huge text costs no more than a short one.
let masks = 0; // texts masked so far (T-0237): a round's figure is the difference
const clean = (s, n) => { if (s) masks++; return cut(redact(cut(s, n + 256)), n); };

// ---- the clock of a round (T-0237) ----
// A slice is the work between two turns of the event loop. longestMs is by the wall clock (reading a file: the wait for the disk is in it),
// longestCpuMs is processor time of the whole process, so a busy machine does not change it much.
const SLICE_MS = 25;
const PHASES = ['sweep', 'inbox', 'proc', 'tickets', 'store'];
let lastFigures = null;
const cpuMs = () => { const c = process.cpuUsage(); return (c.user + c.system) / 1000; };
// Δ 2026-12-24 (T-0245): note(name, from, to) is told each stretch of a round; the desk hands it in. No new import here:
// scripts/mac-reporter-update.sh copies this file with a fixed list of others.
// 2027-01-01 (T-0425): signal cuts a round where the event loop turns, so never inside a transaction: the parts before it stay, as after a fault.
function newWork(note = null, signal = null) {
  const cutNow = () => { if (signal?.aborted) throw new Error('the round was cut'); };
  const fig = { read: 0, masked: 0, metas: 0, inboxRead: 0, ticketIndexes: 0, txns: 0, maxRowsPerTxn: 0, longestMs: 0, longestCpuMs: 0,
    rowsWritten: 0, longestCommitMs: 0, checkpoints: 0, checkpointMs: 0, longestCheckpointMs: 0, walBytes: 0, phases: Object.fromEntries(PHASES.map((p) => [p, { ms: 0, longest: 0 }])) };
  const masks0 = masks; let phase = null, phaseName = null, from = performance.now(), cpu = cpuMs(), phaseFrom = from, phaseStart = from;
  const tell = (t) => { if (phase) note?.(`collect ${phaseName}`, phaseFrom, t); };
  const cutHere = () => { // the slice ends here
    const t = performance.now(), c = cpuMs();
    fig.longestMs = Math.max(fig.longestMs, t - from); fig.longestCpuMs = Math.max(fig.longestCpuMs, c - cpu);
    if (phase) phase.longest = Math.max(phase.longest, t - phaseFrom); tell(t);
  };
  const go = () => { from = phaseFrom = performance.now(); cpu = cpuMs(); };
  const endPhase = () => { const t = performance.now(); tell(t); if (phase) { phase.ms += t - phaseStart; phase.longest = Math.max(phase.longest, t - phaseFrom); } phaseFrom = phaseStart = t; };
  return { fig, note: note ?? (() => {}),
    phase(name) { endPhase(); phase = fig.phases[name]; phaseName = name; },
    due: () => performance.now() - from >= SLICE_MS,
    async turn() { cutHere(); await new Promise(setImmediate); go(); cutNow(); }, // always lets the event loop turn
    async breath() { if (performance.now() - from >= SLICE_MS) await this.turn(); },
    async wait(p) { cutHere(); try { return await p; } finally { go(); cutNow(); } }, // waiting for something else is not our slice
    end() { cutHere(); endPhase(); phase = null; fig.masked = masks - masks0; lastFigures = fig; } };
}
// The figures of the last parse() or collect() that ended (a collect counts its own parse): for tests and scripts/t0237-round.mjs.
export const lastWork = () => (lastFigures ? structuredClone(lastFigures) : null);

// Secrets never reach the database: keys, tokens, passwords and emails are masked in every text kept.
const SECRET = [
  /\b(sk-[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9]{20,}|xox[abprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+)/g,
  /\b(bearer)\s+[A-Za-z0-9._~+/=-]{12,}/gi,
  /\b([A-Za-z_]{0,40}?(?:password|passwd|passcode|secret|token|api[_-]?key))(["']?\s*[:=]\s*["']?)[^\s"']+/gi, // also accessToken=, "refreshToken": "..."
  /[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,253}\.[A-Za-z]{2,24}/g, // bounded, so a long run of letters is scanned in linear time
];
// 2027-01-01 (T-0437): the token of a passcode reset link, also when the # and the = are encoded, or a line break or a backtick stands after the =. First of all, for a token can look like another secret.
const RESET_LINK = /(#|%(?:25)*23|&(?:#35|#x23|num);)reset(=|%(?:25)*3[d]|&(?:#61|#x3d|equals);)((?:\s|`|\\[nr]){0,8})[A-Za-z0-9_-]{16,}/gi;
export function redact(s) {
  if (!s) return s;
  return s.replace(RESET_LINK, '$1reset$2$3[hidden]').replace(SECRET[0], '[secret]').replace(SECRET[1], '$1 [secret]').replace(SECRET[2], '$1$2[secret]').replace(SECRET[3], '[email]');
}
// Δ 2026-12-06 (T-0105): home folders become ~ (the user name is not sent or kept); the Mac reporter and readInbox share it.
// Δ 2026-12-19 (T-0143): Windows home folders too (C:\\Users\\<name>, any case, either slash). A Windows user name may hold
// spaces, so the name runs to the next slash or the end of the line: more is masked, never less.
const WIN_HOME = /\b[A-Za-z]:[\\/]Users[\\/][^\\/\r\n"'<>|]+/gi;
export const homeless = (s) => (typeof s === 'string' ? s.replace(WIN_HOME, '~').replace(/\/(?:Users|home)\/[^/\s]+(\/|\b)/g, '~$1') : s);

const textOf = (content) => (typeof content === 'string' ? content
  : Array.isArray(content) ? content.filter((c) => c?.type === 'text' && typeof c.text === 'string').map((c) => c.text).join('\n') : '');
const firstLine = (s) => String(s ?? '').split('\n')[0];
function toolDoing(c) {
  const i = c.input ?? {};
  const arg = i.file_path ?? i.notebook_path ?? i.command ?? i.pattern ?? i.description ?? i.url ?? i.query ?? '';
  return `${c.name}${arg ? ' ' + firstLine(arg) : ''}`;
}

// T-0007: a reply's first line of text for doing now: fence lines (``` or ```json) are not text.
const FENCE = /^\s*```[\w+-]*\s*$/;
const replyLine = (s) => String(s ?? '').split('\n').find((l) => l.trim() && !FENCE.test(l))?.trim() ?? null;
// T-0007: which step a tool call is evidence of: CI checks, a pull request, a push, a test run, or none.
// CI counts only in the call's own description and only about waiting on or reading checks ("Wait for CI", "Check CI status"), never inside command text.
const CI_WORDS = /\b(?:wait|watch|check|poll|read)\w*\b[^.\n]*\bCI\b|\bCI\b[^.\n]*\b(?:checks?|runs?|status|pass\w*|green|results?)\b/i;
// A test runner counts only where a command starts (after cd x &&, nice or timeout), so grep jest is not a test run.
const RUN = String.raw`(?:^|[;&|(]\s*)(?:\w+=\S*\s+)*(?:(?:nice(?:\s+-n\s*-?\d+)?|timeout\s+\S+|npx|pnpm\s+exec)\s+)*`;
const SIGNALS = [['ci', /\bgh\s+(?:pr\s+checks|run\s+(?:watch|view|list))\b|^CI$/m], ['pr', /\bgh\s+pr\s+(?:create|ready|edit)\b/], ['push', /\bgit\s+push\b/],
  ['test', new RegExp(`${RUN}(?:(?:npm|pnpm|yarn|bun)\\s+(?:run\\s+)?test\\b|node\\s+(?:--[\\w-]+(?:=\\S+)?\\s+)*--test\\b|(?:pytest|vitest|jest)\\b|(?:go|cargo)\\s+test\\b)`, 'm')]];
// Push, PR and CI cannot be undone by later work, so the furthest of them stays reached; Test is live (last few calls).
const STICKY = ['push', 'pr', 'ci'], RECENT_CALLS = 8, COMMAND_READ = 20_000;
const HEREDOC = /<<-?\s*(['"]?)(\w+)\1[^\n]*\n[\s\S]*?(?:\n\2[ \t]*(?=\n|$)|$)/g, QUOTED = /"(?:[^"\\]|\\[\s\S])*"|'[^']*'/g, WORTH = /\b(?:push|gh|test|jest|vitest|pytest)\b/;
function signalOf(c) {
  if (c.name !== 'Bash') return null; const raw = String(c.input?.command ?? '').slice(0, COMMAND_READ), ci = CI_WORDS.test(c.input?.description ?? ''); if (!ci && !WORTH.test(raw)) return null; // most calls: one cheap look
  const s = `${raw.replace(HEREDOC, '\n').replace(QUOTED, '""')}\n${ci ? 'CI' : ''}`; // a heredoc body or a quoted string (a commit message, a script) is text, not a command run
  return SIGNALS.find(([, re]) => re.test(s))?.[0] ?? null;
}
// step: the newest signal in the last few tool calls, since the first call of its unbroken run there.
// reached: the furthest of push, PR and CI anywhere in the transcript, since it was first seen. None of both is null.
function evidenceOf(calls, reached) {
  const i = calls.findLastIndex((c) => c.step); if (i < 0 && !reached) return null; let step = null, at = null;
  if (i >= 0) { step = calls[i].step; let j = i; for (let k = i - 1; k >= 0; k--) { if (calls[k].step === step) j = k; else if (calls[k].step) break; } at = calls[j].at; }
  return reached ? { step, at, reached } : { step, at };
}

// Kept in memory only, beside the facts and not in them: no answer and no stored row changes by it. A restart reads the files again. seenBy: an agent of parse() -> its evidence;
// seenIn: a database -> Map(agent id -> evidence) of its last whole round.
const seenBy = new WeakMap(), seenIn = new WeakMap();
export const evidenceBy = (agent) => seenBy.get(agent) ?? null;

// One transcript file into one agent's facts. Lines that fail to parse are skipped.
// ranges: [[start, end], ...] byte ranges to read (an oversized file: its head and tail); null reads the whole file.
async function readTranscript(file, ranges = null, w = null) {
  const a = { replies: new Map(), lastReply: null, files: [], prompt: null, doing: null, result: null, first: null, last: null,
    cwd: null, branch: null, title: null, lastKind: null, blocked: null, calls: [], reached: null };
  const seenFiles = new Set();
  // A range that starts mid-line gives one broken first line: it fails to parse and is skipped like any garbage line.
  for (const [start, end] of ranges ?? [[0, Infinity]]) {
  const rl = createInterface({ input: createReadStream(file, { encoding: 'utf8', start, end: end === Infinity ? undefined : end }), crlfDelay: Infinity });
  for await (const line of rl) {
    if (w?.due()) await w.breath();
    if (!line || line.startsWith('{"type":"api-request')) continue;
    // Speed (most bytes are tool output): a tool result only says "the agent moved on" and when, so it is not parsed
    // in full once the prompt is known; request dumps and attachments carry nothing used here.
    const head = line.slice(0, 400);
    if (head.includes(',"attachment":{')) continue;
    if (a.prompt && head.includes('"type":"user"') && head.includes('"tool_result"')) {
      const i = line.indexOf('"timestamp":"'); const t = i < 0 ? NaN : Date.parse(line.slice(i + 13, i + 50).split('"')[0]);
      if (Number.isFinite(t)) { a.first = Math.min(a.first ?? t, t); a.last = Math.max(a.last ?? t, t); }
      a.lastKind = 'user'; a.blocked = null;
      continue;
    }
    let d; try { d = JSON.parse(line); } catch { continue; }
    if (!d || typeof d !== 'object') continue;
    if (d.type === 'custom-title' && d.customTitle) { a.title = d.customTitle; continue; }
    if (d.type === 'agent-name' && d.agentName) { a.title ??= d.agentName; continue; }
    if (d.type === 'ai-title' && d.aiTitle) { a.aiTitle = d.aiTitle; continue; }
    if (d.type !== 'user' && d.type !== 'assistant' && d.type !== 'system') continue;
    const t = Date.parse(d.timestamp);
    if (Number.isFinite(t)) { a.first = Math.min(a.first ?? t, t); a.last = Math.max(a.last ?? t, t); }
    if (d.cwd) a.cwd = d.cwd;
    if (d.gitBranch && d.gitBranch !== 'HEAD') a.branch = d.gitBranch;
    const m = d.message;
    if (d.type === 'system') {
      if (d.subtype === 'api_error' || d.level === 'error') { a.lastKind = 'error'; a.blocked = cut(d.error?.formatted ?? d.error?.message ?? 'API error', DOING_MAX); }
      continue;
    }
    if (d.type === 'user') {
      // Δ 2026-12-06 (T-0105, owner: "prompts in dev desk nodes are not visibale"): a helper started by a skill or a
      // workflow gets its prompt as an isMeta record of its own; it counts while no prompt is known. Wrapped text
      // (<system-reminder>, command tags) never does, and a lead's isMeta records stay skipped.
      if (d.isMeta) {
        const meta = !a.prompt && (d.isSidechain === true || typeof d.agentId === 'string') ? textOf(m?.content).trim() : '';
        if (meta && !meta.startsWith('<')) a.prompt = meta;
        continue;
      }
      const text = textOf(m?.content);
      if (!a.prompt && text) a.prompt = text;
      a.lastKind = 'user'; a.blocked = null;
      continue;
    }
    // assistant
    if (d.isApiErrorMessage || d.error) { a.lastKind = 'error'; a.blocked = cut(textOf(m?.content) || String(d.error ?? 'API error'), DOING_MAX); continue; }
    a.lastKind = 'assistant'; a.blocked = null;
    const u = m?.usage;
    if (u && m.model && m.id && m.model !== '<synthetic>') {
      const r = { model: m.model, input: u.input_tokens ?? 0, output: u.output_tokens ?? 0, cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0 };
      a.replies.set(m.id, r); a.lastReply = r;
    }
    for (const c of Array.isArray(m?.content) ? m.content : []) {
      if (c?.type === 'tool_use' && typeof c.name === 'string') {
        a.doing = toolDoing(c);
        const sig = signalOf(c), when = Number.isFinite(t) ? t : null; a.calls.push({ step: sig, at: when }); if (a.calls.length > RECENT_CALLS) a.calls.shift();
        if (STICKY.indexOf(sig) > STICKY.indexOf(a.reached?.step)) a.reached = { step: sig, at: when };
        const p = FILE_TOOLS.has(c.name) && (c.input?.file_path ?? c.input?.notebook_path);
        if (typeof p === 'string' && !seenFiles.has(p)) { seenFiles.add(p); a.files.push(p); }
      } else if (c?.type === 'text' && typeof c.text === 'string' && c.text.trim()) {
        a.doing = replyLine(c.text); a.result = c.text.trim();
      }
    }
  }
  }
  return a;
}

// Δ 2026-12-24 (T-0237): a file's state. ctime moves on every write, also when the size is the same and the mtime was set back.
const stateKey = (st) => `${st.size}:${st.mtimeMs}:${st.ctimeMs}:${st.ino}`;
// The clock of the disk moves in ticks (4 to 10 ms): a second write in the tick of the first one gives the same state. So a file written
// less than TICK_MS ago waits one tick before it is read, and what is read of a file that is still that young (or from the future) is not kept.
const TICK_MS = 10;
const settled = (st) => Date.now() - st.ctimeMs >= TICK_MS; // ask it before the read, never after
const young = (st) => !settled(st) && Date.now() - st.ctimeMs > -TICK_MS;
const nextTick = () => new Promise((resolve) => setTimeout(resolve, TICK_MS + 1));

const cache = new Map(); // transcript file -> { key, rec }: rec is what an agent shows, masked, so an unchanged file is not read or masked again
const metaKept = new Map(); // a helper's meta file -> { key, meta }
// A text of its own: a cut text would keep the whole text it was cut from in memory.
const own = (s, raw) => (typeof s === 'string' && s !== raw ? JSON.parse(JSON.stringify(s)) : s);
const EMPTY = () => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
function sum(replies) {
  const tokens = EMPTY(), byModel = {};
  for (const r of replies.values()) for (const into of [tokens, (byModel[r.model] ??= EMPTY())])
    for (const k of Object.keys(tokens)) into[k] += r[k];
  return { tokens, byModel };
}
// What an agent takes from its helper's meta file; no file, or one that cannot be read, is {} as before and asked again.
async function metaOf(file, seen, w) {
  let st = statOf(file); if (!st) return metaFacts({});
  if (young(st)) { await w.wait(nextTick()); st = statOf(file); if (!st) return metaFacts({}); }
  const sure = settled(st);
  seen.add(file); const key = stateKey(st); const kept = metaKept.get(file); if (kept?.key === key) return kept.meta;
  metaKept.delete(file);
  let text; try { text = readFileSync(file, 'utf8'); w.fig.metas++; } catch { return metaFacts({}); }
  let m; try { m = JSON.parse(text); } catch { m = null; }
  const meta = metaFacts(m && typeof m === 'object' ? m : {});
  if (sure) metaKept.set(file, { key, meta });
  return meta;
}
const metaFacts = (m) => ({ parent: typeof m.parentAgentId === 'string' ? m.parentAgentId : null, name: own(clean(m.name ?? m.description ?? null, DOING_MAX)),
  description: own(clean(m.description ?? null, DOING_MAX)), finished: m.finished === true });

// Every agent in every transcript under projectsDir. A file over maxFileBytes is read at its first and last edgeBytes only,
// with a warning (owner 12-04: long manager and Mac lead sessions were missing): prompt and title from the head, model,
// state, last record and doing now from the tail; its tokens count only what was read.
// since: files last written before it are left out (the Mac reporter sends only the last day).
export async function parse(projectsDir, now = Date.now(), opts = {}) {
  const w = newWork(); w.phase('sweep');
  try { return await sweep(projectsDir, now, opts, w); } finally { w.end(); }
}
async function sweep(projectsDir, now, { activeMs = 90_000, maxFileBytes = 50 * MB, edgeBytes = 8 * MB, since = null }, w) {
  const agents = [], warnings = [], seen = new Set();
  const isBig = (st) => st.size > maxFileBytes && st.size > 2 * edgeBytes; // head and tail would overlap: read it whole
  const keyOf = (st) => `${stateKey(st)}:${isBig(st) ? edgeBytes : 'whole'}`; // how much of the file is read hangs on the limits
  // The facts of one transcript that hang on its bytes only. The file's state, the clock, its meta and its lead are not in here.
  const factsOf = (t, base) => {
    const { tokens, byModel } = sum(t.replies); const lr = t.lastReply;
    for (const x of [tokens, byModel, t.files, ...Object.values(byModel)]) Object.freeze(x);
    return Object.freeze({ prompt: own(clean(t.prompt, PROMPT_MAX), t.prompt) ?? null, model: lr?.model ?? null, tokens, byModel,
      context: lr ? lr.input + lr.cacheRead + lr.cacheWrite : 0, files: t.files, doing: own(clean(t.doing, DOING_MAX)) ?? null,
      result: own(clean(t.result, RESULT_MAX), t.result) ?? null, started: t.first, last: t.last, cwd: t.cwd, branch: t.branch,
      blocked: t.lastKind === 'error' ? own(clean(t.blocked, DOING_MAX)) : null,
      name: own(clean(base.kind === 'lead' ? t.title ?? t.aiTitle ?? base.session.slice(0, 8) : base.id, DOING_MAX)) }); // a helper: its id, until its meta names it
  };
  const one = async (file, base) => {
    if (w.due()) await w.breath();
    const stat = () => { try { return statSync(file); } catch (e) { if (e.code !== 'ENOENT') warnings.push(`skipped ${file}: ${e.code ?? e.message}`); return null; } };
    const out = (st) => !st || !st.isFile() || (since != null && st.mtimeMs < since);
    let st = stat(); if (out(st)) return null;
    let k = keyOf(st), kept = cache.get(file);
    if (kept?.key !== k && young(st)) { await w.wait(nextTick()); st = stat(); if (out(st)) return null; k = keyOf(st); kept = cache.get(file); }
    const big = isBig(st), sure = settled(st);
    if (big) warnings.push(`partly read ${file}: ${Math.round(st.size / MB)} MB is over the ${Math.round(maxFileBytes / MB)} MB limit, head and tail only`);
    let rec = kept?.key === k ? kept.rec : null, steps = kept?.key === k ? kept.steps : null;
    if (!rec) {
      cache.delete(file); w.fig.read++;
      try { const t = await readTranscript(file, big ? [[0, edgeBytes - 1], [Math.max(edgeBytes, st.size - edgeBytes), st.size - 1]] : null, w); rec = factsOf(t, base); steps = evidenceOf(t.calls, t.reached); } catch (e) { if (e.code !== 'ENOENT') warnings.push(`skipped ${file}: ${e.code ?? e.message}`); return null; }
      if (sure) cache.set(file, { key: k, rec, steps });
    }
    seen.add(file);
    const a = { ...base, file, mtime: st.mtimeMs, ...rec, state: now - st.mtimeMs <= activeMs ? 'active' : 'ended' }; if (steps) seenBy.set(a, steps); return a; // new each round: a round writes on it
  };
  for (const project of names(projectsDir)) {
    const pdir = join(projectsDir, project);
    if (!statOf(pdir)?.isDirectory()) continue;
    for (const f of names(pdir).filter((x) => x.endsWith('.jsonl'))) {
      const session = f.slice(0, -6);
      const lead = await one(join(pdir, f), { id: session, session, project, parent: null, kind: 'lead' });
      if (lead) agents.push(lead);
      const sub = join(pdir, session, 'subagents'), wf = join(sub, 'workflows');
      const helpers = [sub, ...names(wf).map((w) => join(wf, w))].flatMap((sdir) =>
        names(sdir).filter((x) => x.startsWith('agent-') && x.endsWith('.jsonl')).map((g) => [sdir, g]));
      for (const [sdir, g] of helpers) {
        const id = g.slice(6, -6); const h = await one(join(sdir, g), { id, session, project, parent: null, kind: 'helper' });
        if (!h) continue;
        const meta = await metaOf(join(sdir, `agent-${id}.meta.json`), seen, w);
        h.parent = meta.parent ?? session; h.name = meta.name ?? h.name; h.description = meta.description; h.finished = meta.finished;
        h.cwd ??= lead?.cwd ?? null;
        agents.push(h);
      }
    }
  }
  for (const map of [cache, metaKept]) for (const f of map.keys()) if (f.startsWith(join(projectsDir, sep)) && !seen.has(f)) map.delete(f);
  return { agents, warnings };
}

// ---- memory: one Claude process tree per session, from /proc (procRoot so tests use a fake tree) ----
function readProc(procRoot, n) {
  if (!/^\d+$/.test(n)) return null;
  const d = join(procRoot, n);
  let status, cmd, comm = '';
  try { status = readFileSync(join(d, 'status'), 'utf8'); cmd = readFileSync(join(d, 'cmdline'), 'utf8'); } catch { return null; }
  try { comm = readFileSync(join(d, 'comm'), 'utf8').trim(); } catch { /* optional */ }
  let cwd = null; try { cwd = readlinkSync(join(d, 'cwd')); } catch { /* another user's process, or gone */ }
  return { pid: Number(n), ppid: Number(/^PPid:\s*(\d+)/m.exec(status)?.[1] ?? 0), rssKb: Number(/^VmRSS:\s*(\d+)/m.exec(status)?.[1] ?? 0),
    comm, argv: cmd.split('\0').filter(Boolean), cwd };
}
const isClaude = (p) => p.comm === 'claude' || p.argv.slice(0, 2).some((x) => basename(x) === 'claude');

// session id -> RSS kB of its Claude process tree (a nested Claude process counts for its own session only)
export function sessionMemory(procRoot, leads) {
  const procs = new Map(); for (const n of names(procRoot)) { const p = readProc(procRoot, n); if (p) procs.set(p.pid, p); }
  return memoryOf(procs, leads);
}
// The same, with a turn of the event loop between processes (T-0237): 2,000 processes took 0.1 s in one block.
async function sessionMemorySliced(procRoot, leads, w) {
  const procs = new Map(); for (const n of names(procRoot)) { if (w.due()) await w.breath(); const p = readProc(procRoot, n); if (p) procs.set(p.pid, p); }
  return memoryOf(procs, leads);
}
function memoryOf(procs, leads) {
  const kids = new Map();
  for (const p of procs.values()) { if (!kids.has(p.ppid)) kids.set(p.ppid, []); kids.get(p.ppid).push(p); }
  const tree = (root) => { let kb = 0; const stack = [root]; while (stack.length) { const p = stack.pop(); kb += p.rssKb;
    for (const c of kids.get(p.pid) ?? []) if (!isClaude(c)) stack.push(c); } return kb; };
  // One process per session: the session id on the command line first; a process without one takes the newest
  // live session in its folder that no process has claimed yet.
  const ids = new Set(leads.map((l) => l.id)), out = new Map(), unmatched = [];
  const tops = [...procs.values()].filter(isClaude).sort((a, b) => a.pid - b.pid);
  for (const p of tops) { const sid = p.argv.find((x) => ids.has(x)); if (sid && !out.has(sid)) out.set(sid, tree(p)); else if (!sid) unmatched.push(p); }
  for (const p of unmatched) {
    const l = p.cwd && leads.filter((x) => x.state === 'active' && x.cwd === p.cwd && !out.has(x.id)).sort((a, b) => b.mtime - a.mtime)[0];
    if (l) out.set(l.id, tree(p));
  }
  return out;
}

// ---- git and tickets ----
export const defaultRunGit = (cwd, signal = null) => new Promise((resolve) => {
  execFile('git', ['-C', cwd, 'rev-parse', '--abbrev-ref', 'HEAD'], { timeout: 3000, windowsHide: true, ...(signal ? { signal } : {}) }, (err, out) => resolve(err ? null : String(out).trim() || null)); // 'HEAD' (detached) is dropped by the caller
});
const KEY = /\bT-(\d{4,})\b/i;
// T-0043 item 1: a default branch every repo has links no agent to a ticket (T-0001 on main took every agent on main, in any repo).
const SHARED_BRANCH = /^(main|master|dev|develop|trunk|HEAD)$/;
// The ticket an earlier run gave, kept while it could still be right. A ticket on a shared branch links an agent only by
// its name or key (ticketFor, which found neither here). Such an old link came by the branch, or by a name the ticket
// had before it was handed to another agent: it is kept until the ticket's agent now holds the ticket (held), then dropped.
function keptTicket(a, key, index, held) {
  const t = key && index.byKey.get(key);
  return t && t.branch && SHARED_BRANCH.test(t.branch) && t.agent !== a.name && held(t) ? null : key ?? null;
}
// Δ 2026-12-24 (T-0237): one table of the board's tickets for a round, not one for each agent. byAgent and byBranch hold the
// place of the first ticket in the list with that agent, or on that branch of its own.
function ticketIndex(tickets) {
  const list = tickets ?? [], known = new Set(), byKey = new Map(), byAgent = new Map(), byBranch = new Map();
  const first = (map, k, v) => { if (!map.has(k)) map.set(k, v); };
  list.forEach((t, i) => {
    known.add(String(t.key).toUpperCase()); first(byKey, t.key, t);
    if (t.agent) first(byAgent, t.agent, i);
    if (t.branch && !SHARED_BRANCH.test(t.branch)) first(byBranch, t.branch, i);
  });
  return { list, known, byKey, byAgent, byBranch };
}
// prompt: false (another machine's agents, T-0094 review): a key its ask line only mentions is not its ticket.
function ticketFor(a, { list, known, byAgent, byBranch }, { prompt = true } = {}) {
  const ok = (k) => (k && (!known.size || known.has(k)) ? k : null);
  for (const s of [a.name, a.branch, a.description, ...(prompt ? [a.prompt] : [])]) { // its own name or branch before a ticket its prompt mentions
    const m = KEY.exec(s ?? ''); const k = ok(m && `T-${m[1]}`); if (k) return k;
  }
  return list[Math.min(byAgent.get(a.name) ?? Infinity, byBranch.get(a.branch) ?? Infinity)]?.key ?? null; // the first ticket of the list that fits either way
}
// The same answer as ticketFor for this machine's agents, kept while nothing it hangs on moved: the board's list (sig) and
// the agent's own four texts. Agents not asked for in a round go.
let ticketKept = { sig: null, by: new Map() };
function ticketLookup(tickets, index) {
  const sig = JSON.stringify((tickets ?? []).map((t) => [t.key, t.agent, t.branch]));
  const before = ticketKept.sig === sig ? ticketKept.by : new Map(), by = new Map();
  return { of(a) {
    let k = before.get(a.id);
    if (!k || k.name !== a.name || k.branch !== a.branch || k.description !== a.description || k.prompt !== a.prompt) k = { name: a.name, branch: a.branch, description: a.description, prompt: a.prompt, key: ticketFor(a, index) };
    by.set(a.id, k); return k.key;
  }, end() { ticketKept = { sig, by }; } };
}

// ---- store ----
function ensureTables(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS flow_agent (id TEXT PRIMARY KEY, session TEXT, parent TEXT, kind TEXT, name TEXT, description TEXT,
      ticket TEXT, model TEXT, state TEXT, blocked TEXT, doing TEXT, prompt TEXT, result TEXT, cwd TEXT, branch TEXT,
      files TEXT, tokens TEXT, by_model TEXT, context INTEGER, mem_kb INTEGER, peak_mem_kb INTEGER, started INTEGER, last INTEGER, seen_at INTEGER, repo TEXT);
    CREATE TABLE IF NOT EXISTS flow_snapshot (n INTEGER PRIMARY KEY AUTOINCREMENT, agent_id TEXT NOT NULL, at INTEGER NOT NULL, state TEXT,
      blocked TEXT, doing TEXT, model TEXT, mem_kb INTEGER, tokens TEXT, context INTEGER);
    CREATE INDEX IF NOT EXISTS flow_snapshot_agent ON flow_snapshot (agent_id, n);
    CREATE TABLE IF NOT EXISTS flow_task (id TEXT PRIMARY KEY, ticket TEXT, title TEXT, agent TEXT, model TEXT, started INTEGER, finished INTEGER,
      took_ms INTEGER, tokens TEXT, peak_mem_kb INTEGER, result TEXT, prompt TEXT, saved_at INTEGER);
    CREATE INDEX IF NOT EXISTS flow_task_finished ON flow_task (finished);
    CREATE TABLE IF NOT EXISTS flow_name (id TEXT PRIMARY KEY, ticket TEXT NOT NULL, letter TEXT NOT NULL,
      n INTEGER NOT NULL, role TEXT NOT NULL, at INTEGER NOT NULL, UNIQUE (ticket, letter, n));`);
  // machine: null is this machine; another machine's rows come from its snapshot in the inbox.
  const cols = new Set(db.prepare('PRAGMA table_info(flow_agent)').all().map((c) => c.name));
  if (!cols.has('machine')) db.exec('ALTER TABLE flow_agent ADD COLUMN machine TEXT');
  // Δ 2026-12-14 (T-0105 r14): prompt_full 1 = a whole prompt was sent; NULL = not known whole (old rows are never rewritten).
  if (!cols.has('prompt_full')) db.exec('ALTER TABLE flow_agent ADD COLUMN prompt_full INTEGER');
  if (!cols.has('repo')) db.exec('ALTER TABLE flow_agent ADD COLUMN repo TEXT'); // T-0043: the folder's repo, kept once found (src/repos.mjs)
}
// ---- other machines (owner 2026-12-03: "also even show the agents running on mac on the dev desk") ----
// Each machine pushes <machine>.json ({machine, at, agents}) into the inbox (src/mac-reporter.mjs). When the file
// last arrived, by this machine's clock, decides freshness: older than staleMs and every agent in it shows as ended.
export const REMOTE_STALE_MS = 3 * 60_000;
const MACHINE = /^[a-z0-9-]{1,20}$/, BATCH = /^([a-z0-9-]{1,20})\.bf-\d{1,15}-\d{1,4}\.json$/, RID = /^[A-Za-z0-9_-]{1,60}$/, TITLE_MAX = 100;
const num = (v) => (Number.isFinite(v) ? v : null);
// Δ 2026-12-22 (T-0205): inbox files that are not a machine's snapshot. reports.json is the list for the Reports tab (src/reports.mjs).
// T-0425: a file with the name of this machine (here, or the name of before), or a reserved one, is no other machine.
export const hereNames = (config) => { const { machine, old } = siteOf(config); return [machine.id, old.local]; };
const notOther = (machine, here) => !MACHINE.test(machine) || RESERVED.includes(machine) || here.includes(machine);
export const NOT_MACHINES = new Set(['reports', 'reports-switch', 'reports-runs']); // Δ 2026-12-31 (T-0412): the desk's switches and the runner's runs sit in the same folder
// Δ 2026-12-24 (T-0237): a machine's file that did not change is not parsed or masked again; of one that did, a text is masked again only
// when it is not the very text kept for that agent. Batch files are read once and removed: never kept. Whether an agent is
// active comes from the clock each time. inboxSteps stops every INBOX_SLICE agents, so collect can let the event loop turn there.
const inboxKept = new Map(); // machine file -> { key, list, texts }
const INBOX_SLICE = 50;
export function readInbox(inboxDir, now = Date.now(), { staleMs = REMOTE_STALE_MS, here = [] } = {}) {
  const steps = inboxSteps(inboxDir, now, staleMs, null, here);
  for (;;) { const s = steps.next(); if (s.done) return s.value; }
}
async function readInboxSliced(inboxDir, now, staleMs, w, here) {
  const steps = inboxSteps(inboxDir, now, staleMs, w, here);
  for (;;) { const s = steps.next(); if (s.done) return s.value; if (s.value === 'young') await w.wait(nextTick()); else if (s.value === 'turn') await w.turn(); else if (w.due()) await w.breath(); }
}
// The agents of one machine's file; texts (agent id -> the raw texts and their masked forms) come from the last read of it.
function* inboxAgents(machine, list, before, texts) {
  const agents = []; const id = (x) => (typeof x === 'string' && RID.test(x) ? `${machine}-${x}` : null); let n = 0;
  for (const a of list) {
    if (++n % INBOX_SLICE === 0) yield 'slice';
    if (!a || !id(a.id) || !id(a.session)) continue;
    const old = before?.get(a.id), t = {};
    const text = (k, raw, make) => { t[k] = { raw, out: old && old[k].raw === raw ? old[k].out : own(make(raw), raw) }; return t[k].out; };
    const project = text('project', typeof a.project === 'string' ? a.project : null, (s) => (s == null ? null : clean(s.replace(/[/\\]/g, ''), 60)));
    const full = typeof a.prompt === 'string';
    agents.push({ id: id(a.id), session: id(a.session), parent: id(a.parent), kind: a.kind === 'helper' ? 'helper' : 'lead', machine,
      name: text('name', typeof a.title === 'string' ? firstLine(a.title) : null, (s) => clean(s, TITLE_MAX)) || a.id.slice(0, 8),
      // Δ 2026-12-06 (T-0105): the whole prompt when sent (masked and home-folded again here: the board never trusts the
      // sender); an old reporter's ask line otherwise. full: false never replaces a longer stored prompt.
      prompt: full ? text('prompt', a.prompt, (s) => clean(homeless(s), PROMPT_MAX)) || null
        : text('ask', typeof a.ask === 'string' ? firstLine(a.ask) : null, (s) => clean(homeless(s), TITLE_MAX)) ?? null, full,
      model: typeof a.model === 'string' ? cut(a.model, 60) : null, state: a.state === 'active' ? 'active' : 'ended', // as its machine says
      started: num(a.started), last: num(a.last), cwd: project ? `${machine}/${project}` : machine });
    t.prompt ??= NO_TEXT; t.ask ??= NO_TEXT; texts?.set(a.id, t);
  }
  return agents;
}
const NO_TEXT = { raw: undefined, out: null };
function* inboxSteps(inboxDir, now, staleMs, w, here = []) {
  const agents = [], warnings = [], consumed = [], seen = new Set();
  // Δ 2026-12-14 (T-0105 r14): <machine>.bf-<run>-<n>.json are backfill batches: read first (sorted), always 'ended', removed by collect after COMMIT.
  const all = names(inboxDir).filter((x) => x.endsWith('.json')).sort();
  const files = [...all.filter((x) => BATCH.test(x)), ...all.filter((x) => !BATCH.test(x))];
  for (const f of files) {
    const bm = BATCH.exec(f); const machine = bm ? bm[1] : f.slice(0, -5); const file = join(inboxDir, f);
    if (!bm && NOT_MACHINES.has(machine)) continue;
    if (notOther(machine, here)) { warnings.push(`skipped ${file}: not a machine name`); continue; }
    let st, key, kept, sure, snap = null;
    try {
      st = statSync(file); kept = bm ? undefined : inboxKept.get(file);
      if (!bm && kept?.key !== stateKey(st) && young(st)) { yield 'young'; st = statSync(file); }
      key = stateKey(st); sure = settled(st);
      if (bm || kept?.key !== key) { yield 'turn'; const text = readFileSync(file, 'utf8'); if (w) w.fig.inboxRead++; snap = JSON.parse(text); yield 'turn'; }
    } catch (e) { warnings.push(`skipped ${file}: ${e.code ?? 'not JSON'}`); continue; }
    let list = kept?.list;
    if (bm || kept?.key !== key) {
      if (!Array.isArray(snap?.agents)) { warnings.push(`skipped ${file}: no agents`); continue; }
      const texts = bm ? null : new Map();
      list = yield* inboxAgents(machine, snap.agents.slice(0, 2000), kept?.texts, texts);
      if (!bm && sure) inboxKept.set(file, { key, list, texts }); else inboxKept.delete(file);
    }
    if (bm) consumed.push(file); else seen.add(file);
    const fresh = !bm && now - st.mtimeMs <= staleMs;
    for (const a of list) agents.push({ ...a, state: fresh && a.state === 'active' ? 'active' : 'ended' });
  }
  for (const f of inboxKept.keys()) if (f.startsWith(join(inboxDir, sep)) && !seen.has(f)) inboxKept.delete(f);
  return { agents, warnings, consumed };
}

// Δ 2026-12-19 (T-0143): one row per reporting machine, with when its file last arrived (this machine's clock), for the
// Activity chip's "last seen". The same names readInbox takes; backfill batches and half-written files are not machines.
export function inboxMachines(inboxDir, now = Date.now(), { staleMs = REMOTE_STALE_MS, here = [] } = {}) {
  const out = [];
  for (const f of names(inboxDir).filter((x) => x.endsWith('.json') && !BATCH.test(x)).sort()) {
    const machine = f.slice(0, -5); if (notOther(machine, here)) continue;
    const st = statOf(join(inboxDir, f)); if (!st) continue;
    out.push({ name: machine, seenAt: Math.round(st.mtimeMs), stale: now - st.mtimeMs > staleMs });
  }
  return out;
}

const SNAPSHOTS_KEPT = 200;
const PART_ROWS = 200, PART_MS = 30; // one transaction of a round: no more rows, no longer
// The write-ahead log during a round (T-0237). A checkpoint waits for the disk even under synchronous = NORMAL, and SQLite would run one inside
// any COMMIT once the log is long: off during the round, one after its last COMMIT. The settings are this connection's own and go back after it.
// Two rounds at once on one handle share them: the first one reads them, the last one puts them back.
const logSettings = new WeakMap(); // handle -> { rounds, auto, fulls, sync }
function walOf(db) {
  const value = (name) => Object.values(db.prepare(`PRAGMA ${name}`).get() ?? {})[0];
  if (!logSettings.has(db)) logSettings.set(db, { rounds: 0, auto: null, fulls: 0, sync: null });
  const all = logSettings.get(db); let quiet = false, full = false, wrote = 0; const changes = () => db.prepare('SELECT total_changes() AS n').get().n;
  return {
    quiet() { if (!all.rounds) all.auto = value('wal_autocheckpoint'); all.rounds++; quiet = true; wrote = changes(); db.exec('PRAGMA wal_autocheckpoint = 0'); },
    full() { if (!all.fulls) all.sync = value('synchronous'); all.fulls++; full = true; if (all.sync < 2) db.exec('PRAGMA synchronous = FULL'); }, // only outside a transaction
    // A FULL COMMIT syncs the whole log, the parts before it too, but only when it writes something: this writes the first page, with no change.
    touch() { db.exec(`PRAGMA user_version = ${Number(value('user_version')) || 0}`); },
    back() { if (full) { full = false; if (!--all.fulls && all.sync < 2) db.exec(`PRAGMA synchronous = ${all.sync}`); } },
    checkpoint(fig) {
      const t = performance.now(), size = value('page_size'), r = db.prepare('PRAGMA wal_checkpoint(PASSIVE)').get();
      // The first write after a finished checkpoint starts the log again; with no write SQLite still tells the length of the old one.
      if (r?.log >= 0) { fig.checkpoints++; fig.walBytes = changes() !== wrote ? r.log * (size + 24) : 0; fig.checkpointMs = performance.now() - t; fig.longestCheckpointMs = Math.max(fig.longestCheckpointMs, fig.checkpointMs); } // -1: this database keeps no log
    },
    end() { this.back(); if (quiet) { quiet = false; if (!--all.rounds && all.auto != null) db.exec(`PRAGMA wal_autocheckpoint = ${all.auto}`); } },
  };
}
// An agent's row, written only when it differs from the row in the database at that moment, compared by SQLite in the statement itself: nothing is
// kept, so nothing is stale. Every row written in every round made a log of 18 MB, and its checkpoint one block of 0.15 to 0.3 s.
// insert: column -> its value in VALUES. update: column -> what it becomes. One list makes both the SET and the comparison, so no column can miss one of them.
// seen_at is when the row was last written. A running agent is written in every round: the "ended" sweep goes by its seen_at.
function upsertAgent(db, insert, update) {
  const cols = Object.keys(insert), sets = Object.entries(update);
  return db.prepare(`INSERT INTO flow_agent (${cols.join(', ')}) VALUES (${Object.values(insert).join(', ')})
    ON CONFLICT(id) DO UPDATE SET ${sets.map(([c, v]) => `${c} = ${v}`).join(', ')}, seen_at = excluded.seen_at
    WHERE excluded.state = 'active' OR ${sets.map(([c, v]) => `flow_agent.${c} IS NOT ${v}`).join(' OR ')}`);
}
const ALL_COLS = ['session', 'parent', 'kind', 'name', 'description', 'ticket', 'model', 'state', 'blocked', 'doing', 'prompt', 'result', 'cwd', 'branch',
  'files', 'tokens', 'by_model', 'context', 'mem_kb', 'peak_mem_kb', 'started', 'last'];
const REMOTE_COLS = ['session', 'parent', 'kind', 'name', 'model', 'state', 'cwd', 'started', 'last', 'machine'];
const same = (cols, v) => Object.fromEntries(cols.map((c) => [c, v(c)]));
function storeParts(db, w) {
  let open = false, rows = 0, from = 0;
  const begin = async () => { await w.turn(); db.exec('BEGIN'); open = true; rows = 0; from = performance.now(); w.fig.txns++; };
  const commit = () => { const t = performance.now(); db.exec('COMMIT'); open = false; w.fig.longestCommitMs = Math.max(w.fig.longestCommitMs, performance.now() - t); };
  return { begin, commit,
    // before each row: a full part ends and the next one starts
    async row() { if (rows >= PART_ROWS || (rows && performance.now() - from >= PART_MS)) { commit(); await begin(); } w.fig.maxRowsPerTxn = Math.max(w.fig.maxRowsPerTxn, ++rows); },
    undo() { if (open) { open = false; db.exec('ROLLBACK'); } } };
}
// T-0389: the agent names. The one writer of flow_name: a number per (ticket, letter), given once, in start order of the agents not named yet,
// never moved, never deleted (rollback: the table stays unread). Its parts are its own; the round's last part never holds a name.
async function nameAgents(db, w, part, index, now, started) {
  await w.turn();
  const todo = [];
  const rows = db.prepare('SELECT id, name, description FROM flow_agent WHERE id NOT IN (SELECT id FROM flow_name)').all();
  for (const a of rows) {
    if (w.due()) await w.breath();
    const r = loopRole(a.description) ?? loopRole(a.name);
    if (r && (!index.known.size || index.known.has(r.ticket)) && letterOf(r.role)) todo.push({ id: a.id, r, started: started.get(a.id) });
  }
  if (!todo.length) return;
  const need = todo.filter((t) => t.started === undefined), startOf = db.prepare('SELECT started FROM flow_agent WHERE id = ?');
  for (let i = 0; i < need.length; i++) {
    if (i && i % 200 === 0) await w.turn();
    need[i].started = startOf.get(need[i].id)?.started ?? null;
  }
  todo.sort((x, y) => ((x.started ?? 0) - (y.started ?? 0)) || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  const put = db.prepare(`INSERT INTO flow_name (id, ticket, letter, n, role, at)
    SELECT ?, ?, ?, coalesce(max(n), 0) + 1, ?, ? FROM flow_name WHERE ticket = ? AND letter = ? ON CONFLICT(id) DO NOTHING`);
  for (let i = 0; i < todo.length;) {
    await part.begin();
    const from = performance.now(); let n = 0;
    while (i < todo.length && n < PART_ROWS && (!n || performance.now() - from < PART_MS)) { // no await until the commit
      const t = todo[i++], letter = letterOf(t.r.role); n++;
      put.run(t.id, t.r.ticket, letter, t.r.role, now, t.r.ticket, letter);
    }
    part.commit();
  }
}

const warned = new Set();
const QUIET_DONE_MS = 30 * 60_000; // a helper with no finished mark may be waiting on a long tool or a retry until then

// One collection: read, enrich, store. Returns counts; never throws on a bad transcript or a gone process.
export async function collect({ db, claudeProjectsDir, now = Date.now(), config = {}, procRoot = '/proc', runGit = defaultRunGit, boardTickets = [],
  activeMs = config.flow?.activeMs ?? 90_000, maxFileBytes, repos = null, inboxDir = null, remoteStaleMs = REMOTE_STALE_MS, note = null, signal = null } = {}) {
  const w = newWork(note, signal);
  try { return await round({ db, claudeProjectsDir, now, config, procRoot, runGit, boardTickets, activeMs, maxFileBytes, repos, inboxDir, remoteStaleMs, signal }, w); } finally { w.end(); }
}
async function round({ db, claudeProjectsDir, now, config, procRoot, runGit, boardTickets, activeMs, maxFileBytes, repos, inboxDir, remoteStaleMs, signal }, w) {
  const t0 = Date.now(); w.phase('sweep');
  ensureTables(db);
  const parsed = await sweep(claudeProjectsDir, now, { activeMs, maxFileBytes }, w); const { warnings } = parsed;
  // repos: the folders this board may see, as the activity view (a company's board never keeps another company's agents)
  const mine = (cwd) => !repos || Boolean(cwd && repos.some((r) => { const root = String(r).replace(/\/+$/, ''); return cwd === root || cwd.startsWith(root + '/'); }));
  const agents = parsed.agents.filter((a) => mine(a.cwd));
  const leads = agents.filter((a) => a.kind === 'lead');
  w.phase('proc');
  let mem = new Map(); try { mem = await sessionMemorySliced(procRoot, leads, w); } catch (e) { warnings.push(`memory not read: ${e.code ?? e.message}`); }
  w.phase('tickets');
  const branches = new Map();
  for (const a of agents) if (a.state === 'active' && a.cwd && !branches.has(a.cwd)) branches.set(a.cwd, null);
  await w.wait(Promise.all([...branches.keys()].map(async (cwd) => { try { branches.set(cwd, await runGit(cwd, signal)); } catch { /* no branch */ } })));

  const prev = db.prepare('SELECT state, peak_mem_kb FROM flow_agent WHERE id = ?');
  const upsert = upsertAgent(db, same(['id', ...ALL_COLS, 'seen_at'], () => '?'), same(ALL_COLS, (c) => `excluded.${c}`));
  const snap = db.prepare('INSERT INTO flow_snapshot (agent_id, at, state, blocked, doing, model, mem_kb, tokens, context) VALUES (?,?,?,?,?,?,?,?,?)');
  const trim = db.prepare(`DELETE FROM flow_snapshot WHERE agent_id = ? AND n <= (SELECT n FROM flow_snapshot WHERE agent_id = ? ORDER BY n DESC LIMIT 1 OFFSET ${SNAPSHOTS_KEPT})`);
  const task = db.prepare(`INSERT OR IGNORE INTO flow_task (id, ticket, title, agent, model, started, finished, took_ms, tokens, peak_mem_kb, result, prompt, saved_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  for (const a of agents) if (a.state === 'active') { const b = branches.get(a.cwd); if (b && b !== 'HEAD') a.branch = b; }
  // ticket: its own key, else the one found on an earlier collection (a live branch is gone once it ends), else its parent's
  const prevTicket = db.prepare('SELECT ticket FROM flow_agent WHERE id = ?');
  const index = ticketIndex(boardTickets), lookup = ticketLookup(boardTickets, index); w.fig.ticketIndexes++;
  const own = new Map(); for (const a of agents) { if (w.due()) await w.breath(); own.set(a.id, lookup.of(a)); }
  lookup.end();
  const holds = db.prepare('SELECT 1 FROM flow_agent WHERE name = ? AND ticket = ? LIMIT 1');
  // Δ 2026-12-22 (T-0216): asked once per ticket. The same whole-table search for each agent blocked the desk for 2 s in every round.
  const heldBy = new Map();
  const held = (t) => { if (!heldBy.has(t.key)) heldBy.set(t.key, Boolean(t.agent) && (agents.some((a) => a.name === t.agent && own.get(a.id) === t.key) || Boolean(holds.get(t.agent, t.key)))); return heldBy.get(t.key); };
  for (const a of agents) { if (w.due()) await w.breath(); a.ticket = own.get(a.id) ?? keptTicket(a, prevTicket.get(a.id)?.ticket, index, held); }
  const byId = new Map(agents.map((a) => [a.id, a]));
  const inherit = (a, depth = 0) => a.ticket ?? (depth < 20 && byId.has(a.parent) ? inherit(byId.get(a.parent), depth + 1) : null);
  for (const a of agents) a.ticket = inherit(a);
  w.phase('inbox');
  const remote = inboxDir ? await readInboxSliced(inboxDir, now, remoteStaleMs, w, hereNames(config)) : { agents: [], warnings: [], consumed: [] };
  warnings.push(...remote.warnings);
  w.phase('tickets');
  // Δ 2026-12-05 (T-0094): another machine's agent joins its ticket the same way (its name is the helper's description there)
  for (const a of remote.agents) a.ticket = ticketFor(a, index, { prompt: false }); // by name only; a stored ticket is kept by the upsert
  const remoteById = new Map(remote.agents.map((a) => [a.id, a]));
  const inheritRemote = (a, depth = 0) => a.ticket ?? (depth < 20 && remoteById.has(a.parent) ? inheritRemote(remoteById.get(a.parent), depth + 1) : null);
  for (const a of remote.agents) a.ticket = inheritRemote(a);
  let saved = 0, active = 0;
  w.phase('store');
  // Δ 2026-12-24 (T-0237): the rows go in parts, each its own transaction, with a turn of the event loop between two parts and never
  // inside one (requests read through this same connection). Between two parts a reader sees whole rows, some of this round, some of the last.
  // Every step that looks at the whole table is in the last part. After a fault the parts before it stay; the next round compares all rows again.
  const part = storeParts(db, w), log = walOf(db);
  try {
    log.quiet();
    await part.begin();
    for (const a of agents) {
      await part.row();
      if (a.state === 'active') active++;
      a.memKb = a.kind === 'lead' ? mem.get(a.session) ?? null : null; // helpers share the lead's process: read through getAgent
      const p = prev.get(a.id);
      const peak = Math.max(p?.peak_mem_kb ?? 0, a.memKb ?? 0) || null;
      const tokens = JSON.stringify(a.tokens);
      w.fig.rowsWritten += upsert.run(a.id, a.session, a.parent, a.kind, a.name, a.description ?? null, a.ticket, a.model, a.state, a.blocked, a.doing, a.prompt, a.result,
        a.cwd, a.branch, JSON.stringify(a.files), tokens, JSON.stringify(a.byModel), a.context, a.memKb, peak, a.started, a.last, now).changes;
      if (a.state === 'active' || p?.state !== a.state) {
        snap.run(a.id, now, a.state, a.blocked, a.doing, a.model, a.memKb, tokens, a.context);
        trim.run(a.id, a.id);
      }
      // A done task is one helper's one job: saved when its meta says finished, or when it has been quiet so long it
      // must have died. A lead session is a conversation, not a task: it stays in the agents list only.
      const done = a.kind === 'helper' && a.state === 'ended' && (a.finished || now - a.mtime > QUIET_DONE_MS);
      if (done) {
        const took = a.started != null && a.last != null ? a.last - a.started : null;
        const sessionPeak = prev.get(a.session)?.peak_mem_kb ?? null; // the helper ran inside its session's process
        saved += Number(task.run(a.id, a.ticket, a.description ?? a.name, a.name, a.model, a.started, a.last, took, tokens, sessionPeak, a.result, a.prompt, now).changes);
      }
    }
    // Other machines' agents: as their snapshot says, no memory, tokens or done tasks (only the short facts are sent).
    const remoteUpsert = upsertAgent(db, { ...same(['id', 'session', 'parent', 'kind', 'name', 'model', 'state', 'prompt', 'cwd'], () => '?'), files: "'[]'", tokens: '?', by_model: "'{}'", context: '0',
      ...same(['started', 'last', 'seen_at', 'machine', 'ticket', 'prompt_full'], () => '?') },
    { ...same(REMOTE_COLS, (c) => `excluded.${c}`), ticket: 'coalesce(excluded.ticket, flow_agent.ticket)',
      prompt: "CASE WHEN excluded.prompt_full OR length(coalesce(flow_agent.prompt, '')) <= length(coalesce(excluded.prompt, '')) THEN excluded.prompt ELSE flow_agent.prompt END",
      prompt_full: 'CASE WHEN excluded.prompt_full THEN 1 ELSE coalesce(flow_agent.prompt_full, 0) END' });
    for (const a of remote.agents) {
      await part.row();
      if (a.state === 'active') active++;
      const p = prev.get(a.id);
      // Δ 2026-12-06 (T-0105): an ask-only row (old reporter, or a prompt dropped for size) never shrinks a stored prompt
      w.fig.rowsWritten += remoteUpsert.run(a.id, a.session, a.parent, a.kind, a.name, a.model, a.state, a.prompt, a.cwd, JSON.stringify(EMPTY()), a.started, a.last, now, a.machine, a.ticket ?? null, a.full ? 1 : 0).changes;
      if (a.state === 'active' || p?.state !== a.state) { snap.run(a.id, now, a.state, null, null, a.model, null, JSON.stringify(EMPTY()), 0); trim.run(a.id, a.id); }
    }
    part.commit();
    await nameAgents(db, w, part, index, now, new Map([...agents, ...remote.agents].map((a) => [a.id, a.started])));
    const once = remote.consumed.length > 0; // batch files are deleted below and exist once: their rows must be on the disk first
    if (once) log.full();
    await part.begin(); const lastFrom = performance.now(); // the last part
    if (once) log.touch();
    // Backfill (T-0094): another machine's rows stored before they carried a ticket, from their stored name and prompt.
    const setTicket = db.prepare('UPDATE flow_agent SET ticket = ? WHERE id = ? AND ticket IS NULL');
    for (const r of db.prepare('SELECT id, name, description, prompt, branch FROM flow_agent WHERE machine IS NOT NULL AND ticket IS NULL').all()) {
      const k = ticketFor(r, index, { prompt: false }); if (k) setTicket.run(k, r.id);
    }
    // Clean-up (T-0094 review, idempotent): a ticket on another machine's row that neither its name nor any parent's name
    // earns was linked from an ask line before: cleared.
    const remoteRows = new Map(db.prepare('SELECT id, parent, name, description, branch, ticket FROM flow_agent WHERE machine IS NOT NULL').all().map((r) => [r.id, r]));
    const earned = (r, depth = 0) => Boolean(ticketFor(r, index, { prompt: false })) || (depth < 20 && remoteRows.has(r.parent) && r.parent !== r.id && earned(remoteRows.get(r.parent), depth + 1));
    const clearTicket = db.prepare('UPDATE flow_agent SET ticket = NULL WHERE id = ?');
    for (const r of remoteRows.values()) if (r.ticket != null && !earned(r)) clearTicket.run(r.id);
    // T-0043: a row's repo is its folder's checkout, written once found, so a removed worktree keeps it. Another machine's
    // row (cwd "machine/project") is named by its project folder. A folder found nowhere stays null and is asked again.
    const setRepo = db.prepare('UPDATE flow_agent SET repo = ? WHERE id = ?');
    for (const r of db.prepare('SELECT id, cwd, machine FROM flow_agent WHERE repo IS NULL').all()) {
      const name = r.machine != null ? (String(r.cwd ?? '').includes('/') ? repoName(r.cwd.slice(r.cwd.indexOf('/') + 1)) : null) : repoOfCwd(r.cwd, { now });
      if (name) setRepo.run(name, r.id);
    }
    // An agent not seen this run (file gone, too big, or now outside repos) is not running any more.
    db.prepare("UPDATE flow_agent SET state = 'ended' WHERE state = 'active' AND seen_at < ?").run(now);
    // Rows from folders this board may no longer see go, with their tasks and snapshots.
    if (repos) for (const r of db.prepare('SELECT id, cwd FROM flow_agent WHERE machine IS NULL').all()) if (!mine(r.cwd)) {
      for (const sql of ['DELETE FROM flow_agent WHERE id = ?', 'DELETE FROM flow_task WHERE id = ?', 'DELETE FROM flow_snapshot WHERE agent_id = ?']) db.prepare(sql).run(r.id);
    }
    seenIn.set(db, new Map(agents.filter((a) => seenBy.has(a)).map((a) => [a.id, seenBy.get(a)]))); // T-0007
    part.commit(); log.back(); w.note('last part', lastFrom, performance.now()); await w.turn();
    const logFrom = performance.now();
    try { log.checkpoint(w.fig); } catch (e) { warnings.push(`log not written back: ${e.code ?? e.message}`); } // the rows are safe in the log; the next round tries again
    w.note('checkpoint', logFrom, performance.now()); await w.turn();
    for (const f of remote.consumed ?? []) { try { unlinkSync(f); } catch (e) { warnings.push(`could not remove ${f}: ${e.code ?? 'error'}`); } }
  } catch (e) { part.undo(); throw e; } finally { log.end(); }
  for (const m of warnings) { const k = m.split(': ')[0]; if (!warned.has(k)) { warned.add(k); console.warn(`flow collector: ${m}`); } } // once per file
  return { agents: agents.length + remote.agents.length, active, saved, warnings, ms: Date.now() - t0 };
}

// ---- the stage strip of one ticket (T-0007): the ticket's status and fields, refined by its agents' tool calls ----
export function chainStage(all, ticket, { config = {}, now = Date.now(), db = null } = {}) {
  const seenHere = db && seenIn.get(db), members = seenHere ? all.map((a) => (seenHere.has(a.id) ? { ...a, evidence: seenHere.get(a.id) } : a)) : all;
  const live = members.filter((a) => a.state === 'active'); if (!ticket?.status) return null;
  // The furthest step the chain has shown since the ticket's last move: a push, PR or CI check by any of its agents (ended ones too),
  // or a test run by one still running. Never the newest, so a later test cannot pull a push back.
  const moved = Date.parse(ticket.movedAt ?? '') || 0, RANK = ['test', ...STICKY];
  const seen = [...members.map((a) => a.evidence?.reached), ...live.map((a) => a.evidence?.step && { step: a.evidence.step, at: a.evidence.at })].filter((e) => e?.step && (e.at ?? 0) >= moved);
  const evidence = seen.sort((x, y) => RANK.indexOf(y.step) - RANK.indexOf(x.step) || (x.at ?? 0) - (y.at ?? 0))[0] ?? null, starts = members.map((a) => a.started).filter(Number.isFinite);
  const { sinceMs: _ms, source: _source, ...out } = stageFor({ ticket: { status: ticket.status, movedAt: ticket.movedAt, fields: ticket.stage ?? ticket.fields }, evidence, agentBlocked: live.find((a) => a.blocked)?.blocked ?? null,
    startedAt: starts.length ? Math.min(...starts) : null, configSteps: config.flow?.steps ?? null, now }) ?? {};
  return out.steps ? out : null; // the time in words only: a number that runs on would make each answer a new one
}

// ---- queries for the page ----
const json = (s, d) => { try { return s == null ? d : JSON.parse(s); } catch { return d; } };
function contextWindow(model, config) {
  const f = config?.flow ?? {};
  for (const [pat, n] of Object.entries(f.windows ?? {})) if (model && Number(n) > 0 && model.toLowerCase().includes(pat.toLowerCase())) return Number(n);
  return f.contextWindow ?? 200_000;
}
function agentRow(r, config) {
  const site = siteOf(config); // T-0425
  return { id: r.id, session: r.session, parent: r.parent, kind: r.kind, name: r.name, description: r.description, ticket: r.ticket,
    model: r.model, colour: modelColour(r.model, config), state: r.state, blocked: r.blocked, doing: r.doing, prompt: r.prompt,
    ...(typeof r.prompt === 'string' && r.prompt.length >= PROMPT_MAX ? { promptCut: true } : {}),
    ...(r.machine != null && typeof r.prompt === 'string' && r.prompt.length > 0 && r.prompt_full !== 1 && r.prompt.length <= TITLE_MAX ? { promptPartial: true } : {}), result: r.result,
    machine: isHere(r.machine, site) ? site.machine.id : r.machine, cwd: r.cwd, repo: r.repo ?? null, branch: r.branch, files: json(r.files, []), tokens: json(r.tokens, EMPTY()), byModel: json(r.by_model, {}),
    context: { tokens: r.context ?? 0, window: contextWindow(r.model, config) }, memKb: r.mem_kb, peakMemKb: r.peak_mem_kb, started: r.started, last: r.last };
}
export function getAgent(db, id, { config = {} } = {}) {
  ensureTables(db);
  const r = db.prepare('SELECT * FROM flow_agent WHERE id = ?').get(id);
  if (!r) return null;
  const a = agentRow(r, config);
  if (a.kind === 'lead') return { ...a, memScope: 'process' };
  const lead = db.prepare('SELECT mem_kb, peak_mem_kb FROM flow_agent WHERE id = ?').get(r.session);
  return { ...a, memKb: lead?.mem_kb ?? null, peakMemKb: lead?.peak_mem_kb ?? null, memScope: 'session' };
}
// T-0389: id -> { ticket, letter, n, role } of the named agents (all, or the ids given). Read only; nameAgents is the one writer.
export function listNames(db, ids = null) {
  ensureTables(db);
  const rows = ids ? db.prepare('SELECT id, ticket, letter, n, role FROM flow_name WHERE id IN (SELECT value FROM json_each(?))').all(JSON.stringify([...ids]))
    : db.prepare('SELECT id, ticket, letter, n, role FROM flow_name').all();
  return new Map(rows.map((r) => [r.id, { ticket: r.ticket, letter: r.letter, n: r.n, role: r.role }]));
}
export function listAgents(db, { state = 'all', ticket = null, model = null, machine = null, since = null, config = {} } = {}) {
  ensureTables(db);
  const where = [], args = [];
  if (state === 'active' || state === 'ended') { where.push('state = ?'); args.push(state); }
  if (ticket) { where.push('ticket = ?'); args.push(ticket); }
  if (model) { where.push("lower(model) LIKE '%' || lower(?) || '%'"); args.push(model); }
  const site = siteOf(config); if (machine && isHere(machine, site)) { where.push('(machine IS NULL OR machine IN (?, ?))'); args.push(site.machine.id, site.old.local ?? site.machine.id); } else if (machine) { where.push('machine = ?'); args.push(machine); }
  if (since != null) { where.push("(state = 'active' OR coalesce(last, started, 0) >= ?)"); args.push(since); } // inWindow, in SQL
  const rows = db.prepare(`SELECT * FROM flow_agent ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY last DESC`).all(...args);
  return rows.map((r) => agentRow(r, config));
}
// Every agent in pages, in table order (T-0237), so a reader of the whole table can let the event loop turn between pages.
// last: the after of the next page; a page shorter than limit is the last one. Right only while no row comes or goes between pages.
export function listAgentsPage(db, { after = 0, limit = 400, config = {} } = {}) {
  ensureTables(db);
  const rows = db.prepare('SELECT rowid AS row_n, * FROM flow_agent WHERE rowid > ? ORDER BY rowid LIMIT ?').all(after, limit);
  return { rows: rows.map((r) => agentRow(r, config)), last: rows.at(-1)?.row_n ?? after };
}
// Agents' ticket, stored repo and folder (T-0043), without the heavy columns, for a done task's repo. ids: these agents only.
// repo: the agents that can be in that repo (stored there, on one of keys, the tickets of that repo, or not stored yet);
// repo '': the agents with no stored repo. The caller decides each with its own rule.
export function agentRepoRows(db, { ids = null, repo = null, keys = [] } = {}) {
  ensureTables(db);
  if (ids) return db.prepare('SELECT id, ticket, repo, cwd FROM flow_agent WHERE id IN (SELECT value FROM json_each(?))').all(JSON.stringify(ids));
  if (repo === '') return db.prepare('SELECT id, ticket, repo, cwd FROM flow_agent WHERE repo IS NULL').all();
  return db.prepare('SELECT id, ticket, repo, cwd FROM flow_agent WHERE repo = ? OR repo IS NULL OR ticket IN (SELECT value FROM json_each(?))').all(repo, JSON.stringify(keys));
}
// The session with the newest record, every agent in it marked newest: what a quiet window shows.
// every (T-0237): every agent as listAgents gives them, when the caller has them; then nothing is read from the table.
export function newestSession(db, config = {}, every = null) {
  if (every) { const top = every[0]; return top ? { last: top.last, agents: every.filter((a) => a.session === top.session).map((a) => ({ ...a, newest: true })) } : null; }
  ensureTables(db);
  const top = db.prepare('SELECT session, last FROM flow_agent ORDER BY last DESC LIMIT 1').get();
  if (!top) return null;
  const agents = db.prepare('SELECT * FROM flow_agent WHERE session = ? ORDER BY last DESC').all(top.session).map((r) => ({ ...agentRow(r, config), newest: true }));
  return { last: top.last, agents };
}
// pick (T-0043, one repo's done tasks, chosen in SQL before the limit): { ids, nullIds, keys, none }. ids: agents in the
// repo; nullIds: agents in no repo; keys: tickets in the repo (none: tickets in any repo). A task is in the repo by its
// agent, else (agent in no repo, or its row gone) by its ticket.
export function listTasks(db, { ticket = null, model = null, since = null, limit = 500, config = {}, pick = null } = {}) {
  ensureTables(db);
  const where = [], args = [];
  if (pick) {
    const inList = (col) => `${col} IN (SELECT value FROM json_each(?))`;
    const loose = `(${inList('id')} OR NOT EXISTS (SELECT 1 FROM flow_agent a WHERE a.id = flow_task.id))`; // its agent names no repo
    if (pick.none) { where.push(`${loose} AND (ticket IS NULL OR NOT ${inList('ticket')})`); args.push(JSON.stringify(pick.nullIds), JSON.stringify(pick.keys)); }
    else { where.push(`(${inList('id')} OR (${inList('ticket')} AND ${loose}))`); args.push(JSON.stringify(pick.ids), JSON.stringify(pick.keys), JSON.stringify(pick.nullIds)); }
  }
  if (ticket) { where.push('ticket = ?'); args.push(ticket); }
  if (model) { where.push("lower(model) LIKE '%' || lower(?) || '%'"); args.push(model); }
  if (since != null) { where.push('finished >= ?'); args.push(since); }
  args.push(limit);
  return db.prepare(`SELECT * FROM flow_task ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY finished DESC LIMIT ?`).all(...args)
    .map((r) => ({ ...r, tokens: json(r.tokens, EMPTY()), colour: modelColour(r.model, config) }));
}

// ---- model colours: modelColour and DEFAULT_COLOURS live in src/flow-chain.mjs (re-exported above) ----

// ---- time windows (owner 2026-12-04: "past activities or past chains shown in slots ... a drop down") ----
// The one list of windows: the page builds its dropdown from what /api/flow sends.
export const FLOW_WINDOWS = [['5m', 'Last 5 min', 5], ['30m', 'Last 30 min', 30], ['2h', 'Last 2 h', 120], ['6h', 'Last 6 h', 360],
  ['12h', 'Last 12 h', 720], ['24h', 'Last 24 h', 1440], ['48h', 'Last 48 h', 2880]].map(([key, label, min]) => ({ key, label, ms: min * 60_000 }));
export const DEFAULT_WINDOW = '2h';
export const windowMs = (key) => FLOW_WINDOWS.find((w) => w.key === key)?.ms ?? null;
// In the window: running now, or its last record (an agent that started before the window and ended inside counts) is at or after from.
export const inWindow = (a, from) => a.state === 'active' || (a.last ?? a.started ?? 0) >= from;

// ---- graph search: one text against what a person knows a node by ----
const squash = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');
function nodeText(n, a) {
  if (!a) return [n.label, n.ticket, n.who?.row];
  return [a.name, a.description, firstLine(a.prompt ?? ''), a.branch, a.ticket, a.model, a.machine, n.who?.row]; // T-0389: the agent's name is found too
}
export function searchNodes(nodes, byId, q) {
  const want = String(q ?? '').trim().toLowerCase(); const wantSquash = squash(want);
  if (!want) return [];
  const hit = (s) => { const t = String(s ?? '').toLowerCase(); return Boolean(t) && (t.includes(want) || (wantSquash.length > 1 && squash(t).includes(wantSquash))); };
  return nodes.filter((n) => n.kind !== 'next' && nodeText(n, byId.get(n.agentId ?? '')).some(hit)).map((n) => n.id);
}

// ---- flow graph: owner ask -> ticket -> lead agent -> helper agents (under their parent) -> next ----
// Agents in the window (from; or the last endedWithinMs when no from is given). An agent with no ticket takes its parent's; with none at all it
// is grouped by its session. tickets: [{key, name, ownerWords}] from the board, for the ask and ticket labels.
// Δ 2026-12-05 (T-0094): a ticket with a chain-role agent, or created on or after config.flow.chainSince (no default in
// code: absent, no date rule), shows every chain step: a step with no agent is a placeholder (src/flow-chain.mjs chainStages).
const HANDED_OFF = new Set(['review', 'waiting_owner', 'done']);
const timeOf = (v) => (typeof v === 'number' ? v : Date.parse(String(v ?? '')));
const roleOf = (a) => loopRole(a.description) ?? loopRole(a.name);
// repoOf(agent) (T-0043, given by /api/flow): the repo an agent works in; then every box carries one (a chain's boxes: its ticket's repo, else its first agent's).
export function buildFlow(db, { config = {}, now = Date.now(), endedWithinMs = 3_600_000, from = null, tickets = [], q = '', chainFlow = null, repoOf = null, agents = null, names = null } = {}) { // Δ 2026-12-12 (T-0119): chain flow object. agents (T-0237): every agent as listAgents gives them, when the caller has them
  const since = from ?? now - endedWithinMs;
  const every = agents ?? listAgents(db, { config });
  const chainSince = config?.flow?.chainSince != null ? timeOf(config.flow.chainSince) : NaN;
  const moduleSince = config?.flow?.moduleSince != null ? timeOf(config.flow.moduleSince) : NaN;
  const reviews = finalReviews(config);
  let all = every.filter((a) => (from == null ? (a.last ?? 0) >= since : inWindow(a, since))); // by time, so a stopped collector shows nothing stale
  // owner 12-04: a quiet window still shows the newest chain, marked newest, so "Last 5 min" is never a blank page
  let newest = null;
  if (from != null && !all.length) { const n = newestSession(db, config, agents); if (n) { all = n.agents; newest = { outside: true, last: n.last }; } }
  const byId = new Map(all.map((a) => [a.id, a]));
  const groupOf = (a, seen = new Set()) => {
    if (a.ticket) return a.ticket;
    const p = byId.get(a.parent);
    if (p && !seen.has(p.id)) { seen.add(a.id); return groupOf(p, seen); }
    return `session:${a.session}`;
  };
  const groups = new Map();
  for (const a of [...all].sort((x, y) => (x.started ?? 0) - (y.started ?? 0))) {
    const g = groupOf(a); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(a);
  }
  const info = new Map(tickets.map((t) => [t.key, t]));
  const nodes = [], edges = [], chains = [];
  const searchById = new Map(byId);
  const roleByTicket = new Map(); // the ticket's chain-role agents, indexed once for the pull-in
  for (const a of every) { const k = roleOf(a)?.ticket; if (k) { if (!roleByTicket.has(k)) roleByTicket.set(k, []); roleByTicket.get(k).push(a); } }
  const edge = (from, to, extra = {}) => edges.push({ from, to, ...extra });
  const reworkIds = new Set(); // Δ 2026-12-06 (T-0097 rework r1): every edge into or out of a rework card is loop 'rework'
  // Δ 2026-12-06 (T-0097 rework r2, final review 2 fix 3): ... when its other end is in the chain (chainIds), never a helper
  const chainIds = new Set(); // chain-role cards, stage and Done placeholders, next cards
  for (const [g, inWin] of groups) {
    const isTicket = !g.startsWith('session:'); const first = nodes.length;
    // chain pull-in: the ticket's chain-role agents outside the window are drawn (ended), not counted in the window
    let members = inWin;
    if (isTicket) {
      const pulled = (roleByTicket.get(g) ?? []).filter((a) => !byId.has(a.id));
      if (pulled.length) { members = [...inWin, ...pulled].sort((x, y) => (x.started ?? 0) - (y.started ?? 0)); for (const a of pulled) searchById.set(a.id, a); }
    }
    const inGroup = new Set(members.map((a) => a.id));
    const roots = members.filter((a) => !inGroup.has(a.parent));
    const kids = (id) => members.filter((a) => a.parent === id);
    const t = info.get(g);
    const anyBlocked = inWin.some((a) => a.blocked);
    const strip = isTicket && t?.stage ? chainStage(members, t, { config, now, db }) : null; // T-0007: a session with no ticket has no steps to show
    nodes.push({ id: `ask:${g}`, kind: 'ask', ...(strip ? { strip } : {}), ticket: isTicket ? g : null, blocked: false, colour: null,
      label: t?.ownerWords ?? t?.name ?? (isTicket ? g : firstLine(roots[0]?.prompt ?? '').slice(0, 120)) });
    let head = `ask:${g}`;
    if (isTicket) { nodes.push({ id: `ticket:${g}`, kind: 'ticket', ticket: g, label: t?.name ? `${g} ${t.name}` : g, blocked: anyBlocked, colour: null }); edge(head, `ticket:${g}`); head = `ticket:${g}`; }
    const next = `next:${g}`;
    // Δ 2026-12-04 (Dev Desk prompt loop): agents named by the fable-chain contract are linked by the chain's steps
    // (src/flow-chain.mjs), not by who started them; a chain with none of them is drawn as before.
    const roles = new Map();
    if (isTicket) for (const a of members) { const r = loopRole(a.description) ?? loopRole(a.name); if (r && r.ticket === g) roles.set(a.id, { role: r.role, round: r.round, ...(r.module ? { module: r.module } : {}) }); }
    for (const [id, r] of roles) if (r.role === 'rework') reworkIds.add(id);
    const roleAgents = members.filter((a) => roles.has(a.id)).map((a) => ({ id: a.id, started: a.started, ...roles.get(a.id) }));
    const linked = roles.size ? chainEdges(roleAgents, t?.promptLoop) : [];
    const seq = isTicket && (roles.size > 0 || timeOf(t?.createdAt) >= chainSince); // NaN (no chainSince, no createdAt) is never >=
    // Δ 2026-12-12 (T-0119): the ticket's flow, from when its plan r1 started
    const cf = seq && chainFlow ? ticketFlow({ fieldFlow: t?.chainFlow, agents: roleAgents, createdAt: t?.createdAt, flowAt: chainFlow.flowAt, now }) : null;
    if (cf) nodes.find((n) => n.id === `ticket:${g}`).flow = cf;
    // Δ 2026-12-05 (T-0097): per-module test and run placeholders only for a ticket created on or after config.flow.moduleSince
    const perModule = timeOf(t?.createdAt) >= moduleSince;
    const st = seq ? chainStages(roleAgents, linked, { ticket: g, status: t?.status, skips: t?.chainSkips, steps: t?.promptLoop, config, perModule, flow: cf, createdAt: t?.createdAt }) : { nodes: [], edges: [], accepted: [] };
    const chainLinks = [...linked, ...st.edges];
    for (const id of [...roles.keys(), ...st.nodes.map((n) => n.id), next]) chainIds.add(id);
    const hasIn = new Set(chainLinks.map((e) => e.to)), hasOut = new Set(chainLinks.map((e) => e.from));
    const accepted = new Set(st.accepted);
    // the first card of the chain keeps its edge from the ticket card or its parent, whatever arrives at it
    const firstCard = roleAgents.filter((a) => a.role === 'rewrite').sort((x, y) => (x.started ?? 0) - (y.started ?? 0))[0]?.id // Δ 2026-12-13 (T-0121)
      ?? st.nodes.find((n) => n.loop.role === 'rewrite')?.id
      ?? roleAgents.filter((a) => a.role === 'plan').sort((x, y) => (x.started ?? 0) - (y.started ?? 0))[0]?.id
      ?? st.nodes.find((n) => n.loop.role === 'plan')?.id ?? null;
    // a chain-role agent with no chain edge out goes to the final slot (the first final after it, else the final placeholder)
    const finalPh = st.nodes.filter((n) => n.loop?.role === 'final').at(-1)?.id ?? null;
    const finalSlot = (a) => roleAgents.filter((x) => x.role === 'final' && (x.started ?? 0) > (a.started ?? 0) && x.id !== a.id)
      .sort((x, y) => (x.started ?? 0) - (y.started ?? 0))[0]?.id ?? finalPh ?? `done:${g}`;
    const visit = (a, kind) => {
      // Δ 2026-12-06 (T-0105): the card says a prompt is there (ask: its first line, promptChars: its size); the whole text stays in
      // /api/flow/agents/<id>. No prompt: neither field (absent reads as 0), so a node without one is the payload it was (DDN-T12 pin).
      const ask = String(a.prompt ?? '').split('\n').map((l) => l.trim()).find(Boolean)?.slice(0, ASK_MAX) ?? null;
      const mm = cf && roles.has(a.id) ? modelMismatch({ flow: chainFlow.flowAt(a.started) ?? cf, role: roles.get(a.id).role, round: roles.get(a.id).round, model: a.model, ticket: g }) : null; // Δ 2026-12-12 (T-0119): wrong model flag
      const who = whoOf(names?.get(a.id), a, g); // T-0389 (S3): always with the group, so a card outside its chain says its ticket
      nodes.push({ id: a.id, kind, ticket: isTicket ? g : null, agentId: a.id, label: a.name, doing: a.doing, model: a.model, colour: a.colour,
        ...(a.prompt ? { ask, promptChars: a.prompt.length } : {}),
        blocked: Boolean(a.blocked), state: a.state, ...(a.newest ? { newest: true } : {}), ...(roles.has(a.id) ? { loop: roles.get(a.id) } : {}),
        ...(roles.get(a.id)?.role === 'final' && reviews ? { reviews: [...reviews] } : {}),
        ...(accepted.has(a.id) ? { stage: { state: 'accepted' }, ...(a.state !== 'active' ? { doing: 'accepted as is' } : {}) } : {}),
        ...(mm ? { mismatch: mm } : {}), ...(who ? { who } : {}) });
      const c = kids(a.id);
      for (const k of c) { if (!hasIn.has(k.id) || k.id === firstCard) edge(a.id, k.id, roles.has(k.id) ? { loop: 'forward' } : {}); visit(k, 'helper'); }
      if (!c.length && !hasOut.has(a.id) && roles.get(a.id)?.role !== 'rewrite') edge(a.id, seq && roles.has(a.id) ? finalSlot(a) : next); // Δ 2026-12-13 (T-0121 r1): a late rewrite draws no long edge to final
    };
    for (const r of roots) {
      const role = roles.has(r.id);
      // a chain agent reached by a chain edge hangs off that edge, not the ticket card; a helper with no role stays a helper
      if (!(seq && role && hasIn.has(r.id) && r.id !== firstCard)) edge(head, r.id);
      visit(r, seq && !role && r.kind === 'helper' ? 'helper' : 'lead');
    }
    if (t?.testing) { // Delta 2026-12-29 (T-0391): the test loop's short summary, on the test and run cards of this ticket and the newest run agent; nothing else of the answer changes
      for (const n of st.nodes) if (n.loop?.role === 'test' || n.loop?.role === 'run') n.testing = t.testing;
      const newestRun = roleAgents.filter((a) => a.role === 'run').sort((x, y) => (y.started ?? 0) - (x.started ?? 0))[0];
      const card = newestRun && nodes.find((n) => n.id === newestRun.id); if (card) card.testing = t.testing;
    }
    nodes.push(...st.nodes);
    if (st.nodes.some((n) => n.id === firstCard)) edge(head, firstCard);
    if (st.nodes.some((n) => n.id === `done:${g}`)) edge(`done:${g}`, next); // Done is the one way into NEXT
    edges.push(...chainLinks);
    const live = inWin.some((a) => a.state === 'active');
    chains.push({ id: g, started: Math.min(...inWin.map((a) => a.started ?? Infinity)), state: anyBlocked ? 'failed' : live ? 'running' : 'done' });
    nodes.push({ id: next, kind: 'next', ticket: isTicket ? g : null, blocked: anyBlocked, colour: null,
      label: anyBlocked ? 'blocked: needs a look' : live ? 'running' : 'ended: owner review',
      ...(seq ? { stage: { role: 'handoff', state: HANDED_OFF.has(t?.status) ? 'done' : 'pending' } } : {}) });
    const chainRepo = repoOf && ((isTicket && repoOf({ ticket: g })) || (members[0] ? repoOf(roots[0] ?? members[0]) : null) || null);
    if (repoOf) for (const n of nodes.slice(first)) n.repo = n.agentId && searchById.has(n.agentId) ? repoOf(searchById.get(n.agentId)) : chainRepo;
  }
  const reworkEdge = (e) => (reworkIds.has(e.from) && chainIds.has(e.to)) || (reworkIds.has(e.to) && chainIds.has(e.from));
  for (const e of edges) if (reworkEdge(e)) e.loop = 'rework'; // the fallback edges too
  return { nodes, edges, chains: newest ? [] : chains, agents: newest ? [] : all, newest, matches: searchNodes(nodes, searchById, q) }; // a newest chain shown is not counted in the window
}

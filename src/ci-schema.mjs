// CI tab contract (T-0112, plan section 3): the one run-record shape every source is normalised to,
// and the stage parsers the ci-run wrapper feeds. Pure: no file system, no clock, no process access,
// so the server (src/ci.mjs), the wrapper (bin/ci-run.mjs) and the tests all share one truth.
// public/tabs.js keeps its own copies of ID_RE and KEY_RE (it cannot import src/); DCI-T15 pins them equal.
import { OLD_LOCAL } from './connectors-contract.mjs';
import { redactText } from './ci-redact.mjs'; // pure too: the run name cut from a command is filtered first

export const RUN_STATES = Object.freeze(['queued', 'running', 'passed', 'failed', 'cancelled']);
export const JOB_STATES = Object.freeze(['pending', 'queued', 'running', 'passed', 'failed', 'cancelled', 'skipped']);
export const STEP_STATES = Object.freeze(['pending', 'running', 'passed', 'failed', 'warned', 'skipped']);
export const KINDS = Object.freeze(['replay', 'nightly', 'prepush', 'preflight', 'gate', 'other']);
export const VIAS = Object.freeze(['cron', 'agent', 'shell', 'hook']);
export const ID_RE = /^[a-z0-9][a-z0-9._-]{0,99}$/;
export const KEY_RE = /^[A-Za-z0-9._-]{1,120}$/;
const SHARD_RE = /^(.*) shard (\d+)\/(\d+)$/;
export const SHA_RE = /^[0-9a-f]{40}$/i;
export const TICKET_RE = /^T-\d{1,6}$/;
export const LIVE = new Set(['running', 'queued']); // a run or job still going

// Roll-up order of plan 2 / 3.1: the worst member decides. Warned steps count as passed (continue-on-error).
const RANK = ['failed', 'cancelled', 'running', 'queued', 'pending', 'passed', 'skipped'];
const worst = (states) => {
  let best = null;
  for (const s of states) { const r = RANK.indexOf(s === 'warned' ? 'passed' : s); if (r >= 0 && (best === null || r < best)) best = r; }
  return best === null ? null : RANK[best];
};

// replay.mjs names a job log by this rule (scripts/ci/replay.mjs `fileKey`). null = a key no route can serve.
export function jobKey(name) {
  if (typeof name !== 'string') return null;
  const key = name.replace(/[^A-Za-z0-9._-]+/g, '-');
  return KEY_RE.test(key) ? key : null;
}

// `<group> shard <i>/<n>` = { index, total } (the record's `shard` field); anything else null.
export function shardOf(name) {
  const m = typeof name === 'string' ? SHARD_RE.exec(name) : null;
  if (!m) return null;
  const index = Number(m[2]); const total = Number(m[3]);
  return index >= 1 && index <= total ? { index, total } : null;
}
// The stage a job belongs to: the part before " shard i/n", else the job's own name.
export function groupOf(name) {
  return shardOf(name) ? SHARD_RE.exec(name)[1] : name;
}

// ---- normalise / validate ------------------------------------------------------------------------
// One bad field makes the whole record invalid (it is skipped and counted, never half shown).
class Bad extends Error {}
const bad = (why) => { throw new Bad(why); };
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = (v, field, max = 2000) => {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string' || v.length > max) bad(`${field}: not text`);
  return v;
};
const iso = (v, field) => {
  if (v === undefined || v === null) return null;
  const t = typeof v === 'string' ? Date.parse(v) : NaN;
  if (!Number.isFinite(t)) bad(`${field}: not an ISO time`);
  return new Date(t).toISOString();
};
const int = (v, field, min = 0) => {
  if (v === undefined || v === null) return null;
  if (!Number.isInteger(v) || v < min) bad(`${field}: not a whole number`);
  return v;
};
const num = (v, field) => {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) bad(`${field}: not a duration`);
  return v;
};
const oneOf = (v, list, field, dflt) => {
  if (v === undefined || v === null) { if (dflt !== undefined) return dflt; bad(`${field}: missing`); }
  if (!list.includes(v)) bad(`${field}: ${String(v).slice(0, 40)} is not one of ${list.join(', ')}`);
  return v;
};
const bool = (v, field) => {
  if (v === undefined || v === null) return false;
  if (typeof v !== 'boolean') bad(`${field}: not true or false`);
  return v;
};
// A log is a bare file name inside the run folder: no slash, no backslash, no NUL, not . or .. (plan 3.1, 7).
const bareFile = (v, field) => {
  if (v === undefined || v === null) return 'log.txt';
  if (typeof v !== 'string' || !v || v.length > 255 || /[/\\\0]/.test(v) || v === '.' || v === '..') bad(`${field}: not a bare file name`);
  return v;
};
const secs = (a, b) => (a && b ? Math.max(0, (Date.parse(b) - Date.parse(a)) / 1000) : null);

function normStep(s, i, field) {
  if (!isObj(s)) bad(`${field}: not an object`);
  const logFrom = int(s.logFrom, `${field}.logFrom`); const logTo = int(s.logTo, `${field}.logTo`);
  if (logFrom !== null && logTo !== null && logTo < logFrom) bad(`${field}.logTo: before logFrom`);
  return {
    index: int(s.index, `${field}.index`) ?? i,
    name: str(s.name, `${field}.name`, 500) ?? `step ${i + 1}`,
    state: oneOf(s.state, STEP_STATES, `${field}.state`, 'pending'),
    seconds: num(s.seconds, `${field}.seconds`),
    exit: int(s.exit, `${field}.exit`, -1024),
    why: str(s.why, `${field}.why`, 500),
    startedAt: iso(s.startedAt, `${field}.startedAt`), // known for nightly stages; null when not recorded
    logFrom, logTo,
  };
}

function normJob(j, i) {
  const field = `jobs[${i}]`;
  if (!isObj(j)) bad(`${field}: not an object`);
  const name = str(j.name, `${field}.name`, 300);
  if (!name) bad(`${field}.name: missing`);
  const key = j.key === undefined || j.key === null ? jobKey(name) : j.key;
  if (typeof key !== 'string' || !KEY_RE.test(key)) bad(`${field}.key: not a valid job key`);
  if (j.steps !== undefined && j.steps !== null && !Array.isArray(j.steps)) bad(`${field}.steps: not a list`);
  const steps = (j.steps ?? []).map((s, k) => normStep(s, k, `${field}.steps[${k}]`));
  const group = j.group === undefined || j.group === null ? groupOf(name) : str(j.group, `${field}.group`, 300);
  // No state given: the steps decide (warned does not fail a job); no steps either = pending.
  const state = oneOf(j.state, JOB_STATES, `${field}.state`, worst(steps.map((s) => s.state)) ?? 'pending');
  const startedAt = iso(j.startedAt, `${field}.startedAt`); const endedAt = iso(j.endedAt, `${field}.endedAt`);
  return {
    key, name, group, shard: shardOf(name), state, startedAt, endedAt,
    seconds: num(j.seconds, `${field}.seconds`) ?? secs(startedAt, endedAt),
    approx: bool(j.approx, `${field}.approx`),
    expected: bool(j.expected, `${field}.expected`),
    log: bareFile(j.log, `${field}.log`),
    why: str(j.why, `${field}.why`, 500), // a skipped job's reason (replay `if:` text)
    note: str(j.note, `${field}.note`, 500), // e.g. "red, continue-on-error"
    steps,
  };
}

function normStarter(s) {
  if (s === undefined || s === null) return { via: null, user: null, session: null, agent: null, ticket: null };
  if (!isObj(s)) bad('starter: not an object');
  const ticket = str(s.ticket, 'starter.ticket', 20);
  if (ticket !== null && !TICKET_RE.test(ticket)) bad('starter.ticket: not a ticket key');
  return {
    via: s.via === undefined || s.via === null ? null : oneOf(s.via, VIAS, 'starter.via'),
    user: str(s.user, 'starter.user', 100), session: str(s.session, 'starter.session', 200),
    agent: str(s.agent, 'starter.agent', 200), ticket,
  };
}

// raw: a parsed run.json, or its text. folder: the run folder's own name when it came from one (id must equal it).
// Returns { ok: true, record } in the full v1 shape (every field present, null when unknown) or { ok: false, why }.
// Server-side extras (seconds of a running run, logSize, ticketKey) are added by src/ci.mjs, not here.
export function normaliseRecord(raw, { folder } = {}) {
  try {
    let r = raw;
    if (typeof r === 'string') { try { r = JSON.parse(r); } catch { bad('not JSON'); } }
    if (!isObj(r)) bad('not an object');
    if (r.schema !== 1) bad('schema: not 1');
    if (typeof r.id !== 'string' || !ID_RE.test(r.id)) bad('id: not a valid run id');
    if (folder !== undefined && folder !== null && r.id !== folder) bad('id: not equal to its folder name');
    // A run with no name is named by its command cut at 80 chars, filtered BEFORE the cut (a secret cut in half by
    // the cut would no longer match the filter).
    const name = str(r.name, 'name', 300) ?? redactText(str(r.command, 'command', 4000))?.slice(0, 80) ?? r.id;
    const state = oneOf(r.state, RUN_STATES, 'state');
    const startedAt = iso(r.startedAt, 'startedAt');
    if (!startedAt) bad('startedAt: missing');
    const endedAt = iso(r.endedAt, 'endedAt');
    let sha = str(r.sha, 'sha', 40);
    if (sha !== null) { if (!SHA_RE.test(sha)) bad('sha: not 40 hex'); sha = sha.toLowerCase(); }
    const source = str(r.source, 'source', 40) ?? OLD_LOCAL; // a record from before there was a source
    if (!/^[a-z][a-z0-9-]*$/.test(source)) bad('source: not a source name');
    if (r.jobs !== undefined && r.jobs !== null && !Array.isArray(r.jobs)) bad('jobs: not a list');
    let jobs = (r.jobs ?? []).map(normJob);
    // A record with no jobs is one job holding the whole log (plan 3.1).
    if (!jobs.length) jobs = [normJob({ key: 'run', name, group: name, log: 'log.txt', startedAt, endedAt, state }, 0)];
    const keys = new Set();
    for (const j of jobs) { if (keys.has(j.key)) bad(`jobs: key ${j.key} twice`); keys.add(j.key); }
    let stamps = null;
    if (r.stamps !== undefined && r.stamps !== null) {
      if (!isObj(r.stamps)) bad('stamps: not an object');
      stamps = { green: bool(r.stamps.green, 'stamps.green'), tried: bool(r.stamps.tried, 'stamps.tried') };
    }
    const record = {
      schema: 1, id: r.id, source,
      kind: oneOf(r.kind, KINDS, 'kind', 'other'),
      name,
      repo: str(r.repo, 'repo', 200), cwd: str(r.cwd, 'cwd', 1000),
      branch: str(r.branch, 'branch', 300), sha,
      command: str(r.command, 'command', 4000),
      starter: normStarter(r.starter),
      host: str(r.host, 'host', 200),
      pid: int(r.pid, 'pid', 1), pidStart: int(r.pidStart, 'pidStart'),
      state, startedAt, endedAt,
      exit: int(r.exit, 'exit', -1024),
      note: str(r.note, 'note', 500),
      stamps,
      jobs,
    };
    return { ok: true, record };
  } catch (e) {
    if (e instanceof Bad) return { ok: false, why: e.message };
    throw e;
  }
}

// A stage still to come in a running run, drawn from an earlier run's job: pending, no times, no log, no steps.
export function expectedJob(j) {
  return { key: j.key, name: j.name, group: j.group ?? groupOf(j.name), shard: j.shard ?? shardOf(j.name), state: 'pending',
    startedAt: null, endedAt: null, seconds: null, approx: false, expected: true, log: null, why: null, note: null, steps: [] };
}

// ---- stages -------------------------------------------------------------------------------------
// Jobs grouped into stages in first-seen order. The fold job (the group's own name, no shard) is the
// stage's verdict once it has one; otherwise the worst member decides. Shards become pills.
// Stage seconds = the members' sum (replay runs jobs one after another).
export function stagesOf(jobs) {
  const stages = new Map();
  for (const j of jobs ?? []) {
    const shard = j.shard ?? shardOf(j.name);
    const group = j.group ?? groupOf(j.name);
    let st = stages.get(group);
    if (!st) { st = { group, members: [], fold: null }; stages.set(group, st); }
    st.members.push({ ...j, shard });
    if (!shard && j.name === group) st.fold = j;
  }
  return [...stages.values()].map(({ group, members, fold }) => {
    const verdict = fold && ['passed', 'failed', 'cancelled'].includes(fold.state) ? fold.state : null;
    const known = members.filter((m) => typeof m.seconds === 'number');
    return {
      group,
      state: verdict ?? worst(members.map((m) => m.state)) ?? 'pending',
      seconds: known.length ? known.reduce((a, m) => a + m.seconds, 0) : null,
      approx: members.some((m) => m.approx === true),
      expected: members.every((m) => m.expected === true),
      fold: fold ? fold.key : null,
      jobs: members.map((m) => m.key),
      shards: members.filter((m) => m.shard).sort((a, b) => a.shard.index - b.shard.index)
        .map((m) => ({ key: m.key, index: m.shard.index, total: m.shard.total, state: m.state, seconds: m.seconds ?? null })),
    };
  });
}

// ---- marker parsers -----------------------------------------------------------------------------
// Each parser is fed the command's output as it arrives: push(chunkText, atMs, byteOffset), then end(exitCode, atMs).
// byteOffset is where chunkText starts in log.txt (counted by the parser itself when left out). Both return
// events { type: 'start' | 'end', name, state?, why?, at, offset }: a start's offset is the first byte of its
// marker line, an end's offset is the first byte after the step's section. A line may arrive in pieces.
// end(exitCode): 0 = the open step passed, null/undefined = cancelled (killed by a signal), anything else = failed.
// Colour codes only, for marker matching; ci-redact.mjs has its own ANSI that strips every escape, bounded.
const ANSI = /\x1b\[[0-9;?]*[ -/]*[@-~]/g;
const enc = new TextEncoder();
const bytes = (s) => enc.encode(s).length;
const exitState = (code) => (code === 0 ? 'passed' : code === null || code === undefined ? 'cancelled' : 'failed');
const clean = (s) => s.replace(/\r$/, '').replace(ANSI, '');

// The shared line splitter: rules.partial(text, ctx) sees an unfinished line (true = it was a marker, do not
// look again), rules.line(text, ctx) every whole line, rules.end(exitCode, ctx) the end of output.
function lineParser(rules) {
  let buf = ''; let bufStart = 0; let total = 0; let partialSeen = false;
  const events = [];
  const emit = (e) => events.push(e);
  return {
    push(chunk, at, byteOffset) {
      const text = String(chunk ?? '');
      if (Number.isInteger(byteOffset) && byteOffset >= 0) { total = byteOffset; bufStart = total - bytes(buf); }
      total += bytes(text);
      buf += text;
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const raw = buf.slice(0, nl + 1);
        const end = bufStart + bytes(raw);
        rules.line(clean(raw.slice(0, -1)), { emit, at, start: bufStart, end, partialSeen });
        buf = buf.slice(nl + 1); bufStart = end; partialSeen = false;
      }
      if (buf && !partialSeen) partialSeen = rules.partial(clean(buf), { emit, at, start: bufStart }) === true;
      return events.splice(0);
    },
    end(exitCode, at) {
      if (buf) { rules.line(clean(buf), { emit, at, start: bufStart, end: total, partialSeen }); buf = ''; bufStart = total; }
      rules.end(exitCode, { emit, at, end: total });
      return events.splice(0);
    },
  };
}

// scripts/ci/prepush.sh: printf '── <name> … ' (no newline while the check runs), then `ok` or `RED` and, after
// RED, the last 25 lines of its output, which belong to the failed step until the next marker.
export function prepushParser() {
  const START = /^── (.+?) … /;
  let open = null; let red = null; // red = { name, at }: a failed step still taking its tail lines
  const closeRed = (ctx, offset) => { if (red) { ctx.emit({ type: 'end', name: red.name, state: 'failed', at: red.at, offset }); red = null; } };
  const begin = (name, ctx) => { closeRed(ctx, ctx.start); open = name; ctx.emit({ type: 'start', name, at: ctx.at, offset: ctx.start }); };
  return lineParser({
    partial(text, ctx) {
      const m = START.exec(text);
      if (m) begin(m[1], ctx);
      return Boolean(m);
    },
    line(text, ctx) {
      const m = START.exec(text);
      if (m) {
        if (!ctx.partialSeen) begin(m[1], ctx);
        const rest = text.slice(m[0].length).trim();
        if (rest === 'ok') { ctx.emit({ type: 'end', name: open, state: 'passed', at: ctx.at, offset: ctx.end }); open = null; }
        else if (rest === 'RED') { red = { name: open, at: ctx.at }; open = null; }
        return;
      }
      if (/^PRE-PUSH: /.test(text)) closeRed(ctx, ctx.start);
    },
    end(code, ctx) {
      closeRed(ctx, ctx.end);
      if (open) { ctx.emit({ type: 'end', name: open, state: exitState(code), at: ctx.at, offset: ctx.end }); open = null; }
    },
  });
}

// scripts/preflight.mjs: `  → <id padded to 20> ` while the gate runs, then `PASS|FAIL|SKIP (reason)  12.3s`.
// A FAIL the report table later marks `FAIL*` is advisory (continue-on-error in ci.yml): it stays failed in v1,
// and a second end event for the same step (same at and offset) carries why "advisory".
export function preflightParser() {
  const START = /^ {2}→ (\S+) +/;
  const VERDICT = /^(PASS|FAIL|SKIP)(?: \((.*)\))?\s+[\d.]+s$/;
  let open = null; const failed = new Map(); // id -> { at, offset } of its FAIL end
  const begin = (name, ctx) => {
    if (open) ctx.emit({ type: 'end', name: open, state: 'failed', why: 'no verdict line', at: ctx.at, offset: ctx.start });
    open = name; ctx.emit({ type: 'start', name, at: ctx.at, offset: ctx.start });
  };
  return lineParser({
    partial(text, ctx) {
      const m = START.exec(text);
      if (m) begin(m[1], ctx);
      return Boolean(m);
    },
    line(text, ctx) {
      const m = START.exec(text);
      if (m) {
        if (!ctx.partialSeen) begin(m[1], ctx);
        const v = VERDICT.exec(text.slice(m[0].length).trim());
        if (!v) return;
        const state = v[1] === 'PASS' ? 'passed' : v[1] === 'FAIL' ? 'failed' : 'skipped';
        ctx.emit({ type: 'end', name: open, state, ...(v[2] ? { why: v[2] } : {}), at: ctx.at, offset: ctx.end });
        if (state === 'failed') failed.set(open, { at: ctx.at, offset: ctx.end });
        open = null;
        return;
      }
      const adv = /^ {2}(\S+)\s+✗ FAIL\*\s/.exec(text);
      if (adv && failed.has(adv[1])) {
        const f = failed.get(adv[1]); failed.delete(adv[1]);
        ctx.emit({ type: 'end', name: adv[1], state: 'failed', why: 'advisory', at: f.at, offset: f.offset });
      }
    },
    end(code, ctx) {
      if (open) { ctx.emit({ type: 'end', name: open, state: exitState(code), at: ctx.at, offset: ctx.end }); open = null; }
    },
  });
}

// Any command that prints `== <title>` (dev-nightly) or GitHub-style `::group::<title>` lines: each such line starts
// a step and ends the one before as passed; `::endgroup::` ends the open one; the last open step takes the exit.
// The one reading of a stage line, shared by genericParser (ci-run) and the dev-nightly source (src/ci.mjs):
// `== <title>` with an optional ` (HH:MM:SS)` stamp, or `::group::<title>`. Returns { text, title, time: [h, m, s] | null }:
// text is the whole line after the marker (a ci-run step's name keeps its stamp), title the text without the stamp.
export function stageLine(text) {
  const m = /^(?:== |::group::)(.*)$/.exec(String(text ?? ''));
  if (!m) return null;
  const t = /^(.*) \((\d{2}):(\d{2}):(\d{2})\)$/.exec(m[1]);
  return t ? { text: m[1], title: t[1], time: [Number(t[2]), Number(t[3]), Number(t[4])] } : { text: m[1], title: m[1], time: null };
}

export function genericParser() {
  let open = null;
  const close = (ctx, offset, state = 'passed') => {
    if (open !== null) { ctx.emit({ type: 'end', name: open, state, at: ctx.at, offset }); open = null; }
  };
  return lineParser({
    partial() { return false; },
    line(text, ctx) {
      if (text === '::endgroup::') { close(ctx, ctx.end); return; }
      const m = stageLine(text);
      if (!m) return;
      close(ctx, ctx.start);
      open = m.text.trim() || 'step';
      ctx.emit({ type: 'start', name: open, at: ctx.at, offset: ctx.start });
    },
    end(code, ctx) { close(ctx, ctx.end, exitState(code)); },
  });
}

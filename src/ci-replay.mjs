// CI source `replay` (T-0112, plan 3.2): the reports scripts/ci/replay.mjs writes, their job logs and the replay home
// (last.json, lock, green/ and tried/ stamps). runs(ctx) returns { record, folder, pin, root, light, workflow, report }.
import { lstatSync, realpathSync } from 'node:fs';
import { join, basename, dirname } from 'node:path';
import { normaliseRecord, expectedJob, jobKey, KEY_RE, SHA_RE } from './ci-schema.mjs';
import { MAX_JSON, MAX_SCAN, MAX_ENTRIES, DIED, realOrNull, pinFolder, isFile, lsdir, readSmall, readRange, memo, linesOf, alive } from './ci-files.mjs';
// replay.mjs result words, for a run and a job alike; no result = running while the runner lives, else cancelled.
export const RESULT_STATE = Object.freeze(Object.assign(Object.create(null), { green: 'passed', red: 'failed', interrupted: 'cancelled', skipped: 'skipped' }));
// Delta 2026-12-24 (T-0235): one report from its file, for the CI tab and for src/branch-runs.mjs.
// body = its bytes when the caller has read them; cache null = the caller keeps its own.
export function readReport(file, st, cache, body = null) {
  const parse = () => {
    try { const v = JSON.parse((body ?? readSmall(file, MAX_JSON)).toString('utf8')); return v && typeof v === 'object' && Array.isArray(v.jobs) ? v : null; } catch { return null; }
  };
  return cache ? memo(cache, file, st, parse) : parse();
}
const birth = async (ctx, file) => { try { const st = await ctx.statFile(file); return st && st.birthtimeMs > 0 ? st.birthtimeMs : null; } catch { return null; } };

// ---- replay job logs: step sections (plan 3.2, S2) -------------------------------------------------------
// Matched by order and kind, never by label text against the report: a skipped or refused row takes one single
// marker line; a run row takes its `── run` line through its closing `── ok|RED|WARN … exit n` line (which may sit
// mid-line); a uses row takes its single marker plus any following single ok/RED line of the same label
// (setup-node prints two). Anything that does not add up = no offsets for the job (whole-log view).
const RUN = /^── run {3}(.*)$/;
const SINGLE = /^── (ok |RED |WARN|skip) +(.*)$/;
const CLOSE = /── (ok |RED |WARN) +.*? {2}exit -?\d+/;
const labelOf = (rest) => rest.replace(/ {2}\(.*\)$/, '');
// base: where buf starts in the file (a growing log is scanned from where the last scan stopped, F5).
function scanJobLog(buf, base = 0, name = null) {
  const tokens = []; let jobName = name;
  for (const l of linesOf(buf).map((x) => ({ ...x, start: x.start + base, end: x.end + base }))) {
    if (jobName === null) { const j = /^══ job (.+?) ·/.exec(l.text); if (j) { jobName = j[1]; continue; } }
    let m;
    if ((m = RUN.exec(l.text))) tokens.push({ kind: 'run', label: m[1], start: l.start, end: l.end });
    else if (CLOSE.test(l.text)) tokens.push({ kind: 'close', start: l.start, end: l.end });
    else if ((m = SINGLE.exec(l.text))) tokens.push({ kind: 'single', word: m[1].trim(), label: labelOf(m[2]), start: l.start, end: l.end });
  }
  return { tokens, jobName };
}
const NO_SECTIONS = Object.freeze({ sections: null, open: null });
// rows: the report's steps. Returns { sections: [{ from, to }] | null, open: { label, from } | null }.
function sectionsFor(tokens, rows) {
  const sections = []; let i = 0;
  for (const row of rows) {
    const t = tokens[i];
    if (!t) return NO_SECTIONS;
    if (typeof row?.skipped === 'string') {
      if (t.kind !== 'single') return NO_SECTIONS;
      sections.push({ from: t.start, to: t.end }); i += 1; continue;
    }
    if (t.kind === 'run') {
      let k = i + 1;
      while (tokens[k] && tokens[k].kind !== 'close') { if (tokens[k].kind === 'run') return NO_SECTIONS; k += 1; }
      if (!tokens[k]) return NO_SECTIONS;
      sections.push({ from: t.start, to: tokens[k].end }); i = k + 1; continue;
    }
    if (t.kind === 'single' && t.word !== 'skip') {
      let k = i + 1;
      while (tokens[k]?.kind === 'single' && tokens[k].word !== 'skip' && tokens[k].label === t.label) k += 1;
      sections.push({ from: t.start, to: tokens[k - 1].end }); i = k; continue;
    }
    return NO_SECTIONS;
  }
  const rest = tokens.slice(i);
  if (!rest.length) return { sections, open: null };
  // The step that still runs: its `── run` line has no closing line yet.
  if (rest[0].kind === 'run' && rest.slice(1).every((t) => t.kind === 'single')) return { sections, open: { label: rest[0].label, from: rest[0].start } };
  return NO_SECTIONS;
}

// A job log's marker tokens. F5: a log that only grew (same file, longer) is read from the end of its last whole
// line, not again from byte 0; an unfinished last line is scanned each time but not kept.
async function jobLog(ctx, file) {
  let st; try { st = lstatSync(file); } catch { return null; }
  if (!st.isFile()) return null;
  if (st.size > MAX_SCAN) return { tokens: [], jobName: null };
  const hit = ctx.caches.joblog.get(file); const same = hit && hit.dev === st.dev && hit.ino === st.ino;
  if (same && hit.size === st.size && hit.mtimeMs === st.mtimeMs) return hit.value;
  try {
    const grew = same && st.size >= hit.parsedTo;
    const base = grew ? hit.parsedTo : 0;
    const buf = readRange(file, base, st.size); const whole = buf.lastIndexOf(10) + 1;
    const done = scanJobLog(buf.subarray(0, whole), base, grew ? hit.jobName : null);
    const tokens = grew ? hit.tokens.concat(done.tokens) : done.tokens;
    const open = scanJobLog(buf.subarray(whole), base + whole, done.jobName);
    const value = { tokens: open.tokens.length ? tokens.concat(open.tokens) : tokens, jobName: open.jobName };
    ctx.caches.joblog.set(file, { dev: st.dev, ino: st.ino, size: st.size, mtimeMs: st.mtimeMs, parsedTo: base + whole, tokens, jobName: done.jobName, value });
    return value;
  } catch { ctx.caches.joblog.delete(file); return null; }
}

export async function runs(ctx) {
  const rhome = ctx.tilde(ctx.cfg.replayHome); let last = null;
  try { const raw = readSmall(join(rhome, 'last.json'), MAX_JSON); if (raw) last = JSON.parse(raw.toString('utf8')); } catch { last = null; }
  let lastReal = null; try { if (last && typeof last.json === 'string') lastReal = realpathSync(last.json); } catch { lastReal = null; }
  const lastAlive = Boolean(last) && alive(ctx.procRoot, last.pid, null);
  const stamp = (sha, kind) => Boolean(rhome) && typeof sha === 'string' && SHA_RE.test(sha) && isFile(join(rhome, kind, `${sha.toLowerCase()}.json`));
  const seen = new Map(); const out = [];
  for (const root of (Array.isArray(ctx.cfg.replayRoots) ? ctx.cfg.replayRoots : []).flatMap(ctx.expand)) {
    const rootReal = realOrNull(root); if (!rootReal) continue;
    const names = lsdir(root).filter((e) => e.isFile() && /^replay-\d{8}-\d{6}\.json$/.test(e.name)).map((e) => e.name).sort().slice(-MAX_ENTRIES);
    for (const name of names) {
      const file = join(root, name); let st; try { st = lstatSync(file); } catch { continue; }
      if (st.size > MAX_JSON) { ctx.skipped += 1; continue; }
      const report = readReport(file, st, ctx.caches.report);
      if (!report) { ctx.skipped += 1; continue; }
      const s = name.slice(7, 22); const n = (seen.get(s) ?? 0) + 1; seen.set(s, n);
      const id = `replay-${s}${n > 1 ? `-${n}` : ''}`; // same stamp in two roots: root order decides
      let real = null; try { real = realpathSync(file); } catch { real = null; }
      // Running = no verdict AND last.json names this report AND its pid is alive (plan 1.2).
      const running = report.result == null && lastAlive && real !== null && real === lastReal;
      // F5: a run that started before the days window (ci.days, at most 90) is listed from its report alone: none
      // of its job logs is opened, stat'ed or scanned (no step offsets, no log sizes; its logs still open on request).
      const light = !running && Date.parse(stampTime(s)) < ctx.now() - Math.min(90, Math.max(1, Number(ctx.cfg.days) || 14)) * 86400000;
      const built = await replayRecord(ctx, { id, file, root, rootReal, report, running, light, stamps: { green: stamp(report.sha, 'green'), tried: stamp(report.sha, 'tried') } });
      if (built) out.push(built); else ctx.skipped += 1;
    }
  }
  // Pending stages of a running run (dashed, "expected"), drawn from a finished run of the same workflow: the newest
  // one in the same checkout root (its workflow file is the same copy); else, from any root, the one with the most
  // jobs, a green one first, then the newest (a short red run would hide the stages still to come).
  const newer = (a, b) => (a.record.startedAt < b.record.startedAt ? 1 : a.record.startedAt > b.record.startedAt ? -1 : 0);
  for (const r of out.filter((x) => x.record.state === 'running')) {
    const done = out.filter((x) => x !== r && x.workflow === r.workflow && x.report.result && x.record.startedAt < r.record.startedAt);
    const prev = done.filter((x) => x.root === r.root).sort(newer)[0]
      ?? done.sort((a, b) => (b.record.jobs.length - a.record.jobs.length) || ((b.report.result === 'green') - (a.report.result === 'green')) || newer(a, b))[0];
    for (const j of prev?.record.jobs ?? []) {
      if (r.record.jobs.some((x) => x.key === j.key)) continue;
      r.record.jobs.push(expectedJob(j));
    }
  }
  return out;
}

async function replayRecord(ctx, { id, file, root, rootReal, report, running, light = false, stamps }) {
  const s = basename(file).slice(7, 22); const folder = join(dirname(file), `replay-${s}`);
  // A run folder that is a symlink or leaves its root gives the run no logs at all (no offsets, no log route).
  const pin = pinFolder(folder, rootReal);
  const checkout = dirname(dirname(dirname(root))); // <checkout>/testing/reports/ci
  const inWorktrees = basename(dirname(checkout)) === 'worktrees';
  const result = report.result ?? null;
  const runState = RESULT_STATE[result] ?? (running ? 'running' : 'cancelled');
  const startedAt = typeof report.startedAt === 'string' && Date.parse(report.startedAt) ? report.startedAt : stampTime(s);
  const workflow = typeof report.workflow === 'string' ? report.workflow : '.github/workflows/ci.yml';
  const jobs = []; let clock = Date.parse(startedAt);
  for (const j of report.jobs) {
    if (!j || typeof j.job !== 'string') return null;
    const key = jobKey(j.job); if (!key) return null;
    const logName = `${key}.log`; const logPath = join(folder, logName); // never the report's own `log` field (plan 3.2)
    const finished = j.result != null;
    const state = j.result === 'red' && j.continueOnError ? 'passed' : RESULT_STATE[j.result] ?? (running ? 'running' : 'cancelled');
    const rows = Array.isArray(j.steps) ? j.steps : [];
    const steps = rows.map((r, i) => replayStep(r, i, j.continueOnError === true));
    const scan = pin && !light ? await jobLog(ctx, logPath) : null;
    if (scan) {
      const { sections, open } = sectionsFor(scan.tokens, rows);
      sections?.forEach((sec, i) => { steps[i].logFrom = sec.from; steps[i].logTo = sec.to; });
      if (open && !finished) {
        steps.push({ index: steps.length, name: open.label, state: running ? 'running' : 'failed', why: running ? null : DIED,
          seconds: null, exit: null, logFrom: open.from, logTo: null });
      }
    }
    const b = pin && !light && isFile(logPath) ? await birth(ctx, logPath) : null;
    const jobStart = b ?? clock; const secs = typeof j.seconds === 'number' && j.seconds >= 0 ? j.seconds : null;
    jobs.push({ key, name: j.job, state, startedAt: j.result === 'skipped' && b === null ? null : new Date(jobStart).toISOString(),
      endedAt: finished && secs !== null ? new Date(jobStart + secs * 1000).toISOString() : null, seconds: finished ? secs : null,
      approx: b === null, log: logName, steps, why: typeof j.why === 'string' ? j.why.slice(0, 500) : null, note: j.result === 'red' && j.continueOnError ? 'red, continue-on-error' : null });
    clock = jobStart + (secs ?? 0) * 1000;
  }
  // A job whose first step still runs is not in the report yet; its log file is (plan 1.2).
  if (result === null && pin && !light) {
    const known = new Set(jobs.map((j) => j.key));
    for (const e of lsdir(folder).filter((x) => x.isFile() && x.name.endsWith('.log')).map((x) => x.name).sort()) {
      const key = e.slice(0, -4); if (known.has(key) || !KEY_RE.test(key)) continue;
      const scan = await jobLog(ctx, join(folder, e)); if (!scan?.jobName || jobKey(scan.jobName) !== key) continue;
      const { open } = sectionsFor(scan.tokens, []);
      const b = await birth(ctx, join(folder, e));
      jobs.push({ key, name: scan.jobName, state: running ? 'running' : 'cancelled', startedAt: new Date(b ?? clock).toISOString(), endedAt: null, seconds: null,
        approx: b === null, log: e, steps: open ? [{ index: 0, name: open.label, state: running ? 'running' : 'failed', why: running ? null : DIED, logFrom: open.from, logTo: null }] : [] });
    }
  }
  const raw = { schema: 1, id, source: ctx.machine?.id, kind: 'replay', name: `ci:replay${workflow === '.github/workflows/ci.yml' ? '' : ` (${basename(workflow)})`}`,
    repo: inWorktrees ? ctx.cfg?.project ?? basename(checkout) : basename(checkout), cwd: inWorktrees ? `worktrees/${basename(checkout)}` : basename(checkout),
    branch: typeof report.branch === 'string' ? report.branch : null,
    sha: typeof report.sha === 'string' && SHA_RE.test(report.sha) ? report.sha : null, command: 'pnpm ci:replay', starter: null, host: null,
    state: runState, startedAt, endedAt: result === null ? null : report.endedAt ?? null, note: result === null && !running ? DIED : null, stamps, jobs };
  const n = normaliseRecord(raw);
  if (!n.ok) return null;
  return { record: n.record, folder, pin, root, light, workflow, report, source: 'replay' };
}
function replayStep(r, i, soft = false) {
  const exit = Number.isInteger(r?.exit) ? r.exit : null; const skipped = typeof r?.skipped === 'string' ? r.skipped : null;
  const label = typeof r?.name === 'string' && r.name ? r.name : String(r?.command ?? `step ${i + 1}`).split('\n')[0];
  // Exit first (S1): a refused step has skipped text AND exit 2, and is a failure.
  const state = exit !== null ? (exit === 0 ? 'passed' : r.continueOnError || soft ? 'warned' : 'failed') : skipped !== null ? 'skipped' : 'pending';
  const why = [exit === 0 ? null : skipped, r?.timedOut ? 'timed out' : null].filter(Boolean).join('; ');
  return { index: Number.isInteger(r?.index) ? r.index : i, name: label.slice(0, 500), state, seconds: typeof r?.seconds === 'number' && r.seconds >= 0 ? r.seconds : null,
    exit, why: why ? why.slice(0, 500) : null, logFrom: null, logTo: null };
}
const stampTime = (s) => new Date(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), +s.slice(9, 11), +s.slice(11, 13), +s.slice(13, 15)).toISOString();

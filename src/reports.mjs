// Δ 2026-12-22 (T-0205): the report pages that cron jobs refresh, read from <inbox>/reports.json for the Reports tab.
// Owner words (2026-12-22): "with other report based cron jobn URL in repot section on dev desk".
// Read only: the desk never writes the file. Seven fields leave this module; job, note and any other key stay here.
import { readFileSync, statSync } from 'node:fs';
import { dirname } from 'node:path';
import { nextAt, readRegistry, readRuns, readSwitches, setSwitch } from './report-registry.mjs'; // Δ 2026-12-31 (T-0412)

export const REPORTS_FILE = 'reports.json';
const MAX_BYTES = 262144, MAX_ROWS = 200;
const ID = /^[A-Za-z0-9._-]{1,60}$/, DAY = /^\d{4}-\d{2}-\d{2}$/;
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
// White space, control characters and the invisible direction marks. public/reports.js holds the same rule (REP-T4 s6).
const HIDDEN = /[\s\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/;
const HIDDEN_MARKS = /[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/;

// http and https only, with no sign-in part. Returns the parsed address, never the raw text.
export const safeUrl = (u) => {
  if (typeof u !== 'string' || !u || u.length > 500 || HIDDEN.test(u)) return null;
  let p; try { p = new URL(u); } catch { return null; }
  return (p.protocol === 'http:' || p.protocol === 'https:') && !p.username && !p.password && p.href.length <= 500 ? p.href : null;
};

const line = (v, max) => {
  if (typeof v !== 'string' || CONTROL.test(v) || HIDDEN_MARKS.test(v)) return null;
  const s = v.trim(); return s && s.length <= max ? s : null;
};

function rowOf(r) {
  if (!r || typeof r !== 'object' || typeof r.id !== 'string' || !ID.test(r.id)) return null;
  const name = line(r.name, 120); if (!name) return null;
  return { id: r.id, name, what: line(r.what, 300), url: safeUrl(r.url), schedule: line(r.schedule, 120),
    lastPublished: typeof r.lastPublished === 'string' && DAY.test(r.lastPublished) ? r.lastPublished : null,
    share: r.share === 'owner' || r.share === 'public' ? r.share : null };
}

// Reads the file on every call, so a changed file shows on the next load. Never throws; a file it cannot use gives no rows.
export function readReports(file) {
  let raw; try { if (!file || statSync(file).size > MAX_BYTES) return { reports: [] }; raw = JSON.parse(readFileSync(file, 'utf8')); } catch { return { reports: [] }; }
  const reports = [], seen = new Set();
  for (const r of Array.isArray(raw?.reports) ? raw.reports : []) {
    if (reports.length >= MAX_ROWS) break;
    const row = rowOf(r); if (!row || seen.has(row.id)) continue;
    seen.add(row.id); reports.push(row);
  }
  return { reports };
}

// Δ 2026-12-31 (T-0412): the answer of GET /api/reports. Everyone: archived rows only for an owner; lastPublished is the later of the file's day and the
// local day of the last good run (C5). An owner also gets what the Reports tab needs to pause, play, run and archive. Never build, publish, cron, timeoutMin, version or a folder.
const dayOf = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export function reportsAnswer(file, { owner = false, now = Date.now() } = {}) {
  const { reports } = readReports(file); if (!file) return { reports };
  const dir = dirname(file), sw = readSwitches(dir), runs = readRuns(dir), cron = owner ? new Map(readRegistry(dir).map((r) => [r.id, r.cron])) : null;
  const out = [];
  for (const row of reports) {
    const s = sw[row.id] ?? {}, run = runs[row.id] ?? {};
    if (s.archived === true && !owner) continue;
    const good = run.lastResult === 'ok' && typeof run.version === 'string' && Number.isFinite(run.lastRun) ? dayOf(run.lastRun) : null;
    const r = { ...row, lastPublished: good && (!row.lastPublished || good > row.lastPublished) ? good : row.lastPublished };
    if (owner) {
      const has = Boolean(cron.get(row.id)), paused = s.paused === true, archived = s.archived === true;
      Object.assign(r, { runs: has, paused, archived, running: Number.isFinite(run.running), lastRun: Number.isFinite(run.lastRun) ? run.lastRun : null,
        lastResult: run.lastResult === 'ok' || run.lastResult === 'failed' ? run.lastResult : null, note: typeof run.note === 'string' ? run.note : null,
        next: has && !paused && !archived ? nextAt(cron.get(row.id), now) : null });
    }
    out.push(r);
  }
  return { reports: out };
}

// Δ 2026-12-31 (T-0412): the body of POST /api/reports/switch -> { status, body }. The route has already checked who asks and where from.
export function reportsSwitch(file, body, { now = Date.now() } = {}) {
  const bad = { status: 400, body: { error: 'bad_input' } };
  if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.id !== 'string' || !['pause', 'play', 'archive', 'restore', 'run'].includes(body.action)) return bad;
  const dir = file ? dirname(file) : null, row = dir ? readRegistry(dir).find((r) => r.id === body.id) : null;
  if (!row) return { status: 404, body: { error: 'not_found' } };
  const sw = readSwitches(dir)[body.id] ?? {};
  if (['pause', 'play', 'run'].includes(body.action) && !row.cron) return bad;
  if (body.action === 'run' && sw.archived === true) return bad;
  return { status: 200, body: setSwitch(dir, body.id, { action: body.action, now, running: Number.isFinite(readRuns(dir)[body.id]?.running) }) };
}

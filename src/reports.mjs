// Δ 2026-12-22 (T-0205): the report pages that cron jobs refresh, read from <inbox>/reports.json for the Reports tab.
// Owner words (2026-12-22): "with other report based cron jobn URL in repot section on dev desk".
// Read only: the desk never writes the file. Seven fields leave this module; job, note and any other key stay here.
import { readFileSync, statSync } from 'node:fs';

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

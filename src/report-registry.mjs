// Δ 2026-12-31 (T-0412): the registry of the reports that run: cron, the desk's switches, the runner's runs. No dependencies.
// Owner words (voice 2026-12-31): "I would want it to run on Q server, and it should not end until being explicitly asked for ... a pause and play button ... archive as an option as a tab".
// Three files in the inbox folder, ONE writer each: reports.json (people), reports-switch.json (the desk), reports-runs.json (the runner).
// Every write goes to a new file .<name>.<pid>.tmp and is renamed. A missing, broken or too big file reads as empty; none of the readers throws.
import { closeSync, openSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const SWITCH_FILE = 'reports-switch.json', RUNS_FILE = 'reports-runs.json';
const MAX_BYTES = 262144, MAX_ROWS = 200, ID = /^[A-Za-z0-9._-]{1,60}$/, CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
const LOCK = '.reports-runs.lock';

const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
function readJson(file) { try { if (statSync(file).size > MAX_BYTES) return undefined; return JSON.parse(readFileSync(file, 'utf8')); } catch { return undefined; } }
function readObject(dir, name) { const v = readJson(join(dir, name)); return plain(v) ? v : {}; }
// 'missing' | 'ok' | 'broken' (there, but not a JSON object, or too big): the runner starts nothing on 'broken' (else a paused report would run)
export function switchState(dir) {
  try { statSync(join(dir, SWITCH_FILE)); } catch { return 'missing'; }
  return plain(readJson(join(dir, SWITCH_FILE))) ? 'ok' : 'broken';
}
function writeJson(dir, name, obj) { const tmp = join(dir, `.${name}.${process.pid}.tmp`); writeFileSync(tmp, JSON.stringify(obj)); renameSync(tmp, join(dir, name)); }

export const readSwitches = (dir) => readObject(dir, SWITCH_FILE);
export const readRuns = (dir) => readObject(dir, RUNS_FILE);

// A sync lock file made with 'wx', tried again every 20 ms for 15 s; one older than 10 s is removed. Always removed at the end.
export function locked(dir, fn) {
  const file = join(dir, LOCK), end = Date.now() + 15000; let fd = null;
  while (fd === null) {
    try { fd = openSync(file, 'wx'); } catch (e) {
      if (e?.code !== 'EEXIST') throw e;
      try { if (Date.now() - statSync(file).mtimeMs > 10000) { unlinkSync(file); continue; } } catch { continue; }
      if (Date.now() > end) throw new Error('reports lock busy');
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
    }
  }
  try { return fn(); } finally { try { closeSync(fd); } catch { /* gone */ } try { unlinkSync(file); } catch { /* gone */ } }
}
// Never call inside locked(): it takes the lock itself.
export function writeRun(dir, id, patch) { locked(dir, () => { const all = readRuns(dir); all[id] = { ...(plain(all[id]) ? all[id] : {}), ...patch }; writeJson(dir, RUNS_FILE, all); }); }

export function setSwitch(dir, id, { action, now, running }) {
  const all = readSwitches(dir), old = plain(all[id]) ? all[id] : {};
  const s = { paused: false, archived: false, runNow: null, since: null, ...old };
  if (action === 'pause') s.paused = true;
  else if (action === 'play') { s.paused = false; s.since = now; }
  else if (action === 'archive') { s.archived = true; s.runNow = null; }
  else if (action === 'restore') { s.archived = false; s.since = now; }
  else if (action === 'run') { if (running !== true) s.runNow = now; }
  all[id] = s; writeJson(dir, SWITCH_FILE, all);
  return { id, paused: s.paused, archived: s.archived, runNow: s.runNow };
}

// ---- cron: five fields, local time ----
const RANGE = [[0, 59], [0, 23], [1, 31], [1, 12], [0, 7]];
function field(text, [lo, hi]) {
  if (typeof text !== 'string' || !text) return null;
  const out = new Set();
  for (const part of text.split(',')) {
    const m = /^(\*|\d{1,2}(?:-\d{1,2})?)(?:\/(\d{1,2}))?$/.exec(part); if (!m) return null;
    const step = m[2] === undefined ? 1 : Number(m[2]); if (step < 1) return null;
    let a, b;
    if (m[1] === '*') { a = lo; b = hi; } else if (m[1].includes('-')) { [a, b] = m[1].split('-').map(Number); } else { if (m[2] !== undefined) return null; a = b = Number(m[1]); }
    if (a < lo || b > hi || a > b) return null;
    for (let v = a; v <= b; v += step) out.add(v);
  }
  return out;
}
function parse(cron) {
  if (typeof cron !== 'string') return null;
  const parts = cron.trim().split(/\s+/); if (parts.length !== 5) return null;
  const sets = parts.map((p, i) => field(p, RANGE[i])); if (sets.some((s) => !s)) return null;
  const dow = new Set([...sets[4]].map((v) => v % 7));
  return { min: [...sets[0]].sort((x, y) => x - y), hour: [...sets[1]].sort((x, y) => x - y), dom: sets[2], month: sets[3], dow, domStar: parts[2].startsWith('*'), dowStar: parts[4].startsWith('*') };
}
export const badCron = (cron) => parse(cron) === null;
const dayOk = (c, d) => c.month.has(d.getMonth() + 1) && (c.domStar || c.dowStar ? c.dom.has(d.getDate()) && c.dow.has(d.getDay()) : c.dom.has(d.getDate()) || c.dow.has(d.getDay()));

// The first minute after fromMs that the cron names, or null (366 days ahead at most). Steps by days, then picks hour and minute from the lists.
export function nextAt(cron, fromMs) {
  const c = parse(cron); if (!c || !Number.isFinite(fromMs)) return null;
  const start = new Date(Math.floor(fromMs / 60000) * 60000 + 60000);
  for (let i = 0; i <= 366; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    if (!dayOk(c, d)) continue;
    for (const h of c.hour) for (const m of c.min) { const t = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m).getTime(); if (t >= start.getTime()) return t; }
  }
  return null;
}
export function dueAt(cron, fromMs, toMs) { if (!(fromMs < toMs)) return false; const n = nextAt(cron, fromMs); return n !== null && n <= toMs; }

export function isDue(report, sw, run, nowMs) {
  if (!report?.cron || sw?.archived) return null;
  if (Number(sw?.runNow) > (run?.ranNow ?? 0)) return 'now';
  if (sw?.paused) return null;
  const froms = [run?.lastRun, run?.since, sw?.since].filter(Number.isFinite); if (!froms.length) return null;
  return dueAt(report.cron, Math.max(...froms), nowMs) ? 'cron' : null;
}

const line = (v, max) => { if (typeof v !== 'string' || CONTROL.test(v)) return null; const s = v.trim(); return s && s.length <= max ? s : null; };
const text = (v) => (typeof v === 'string' && v.trim() ? v : null);
// The only reader of build and publish. Same id rule as src/reports.mjs; first id wins; no cron, a bad cron or a dot in the id = a link only.
export function readRegistry(dir) {
  const raw = readJson(join(dir, 'reports.json')), rows = [], seen = new Set();
  for (const r of Array.isArray(raw?.reports) ? raw.reports : []) {
    if (rows.length >= MAX_ROWS) break;
    if (!plain(r) || typeof r.id !== 'string' || !ID.test(r.id) || seen.has(r.id)) continue;
    const name = line(r.name, 120); if (!name) continue; seen.add(r.id);
    const t = r.timeoutMin;
    rows.push({ id: r.id, name, cron: !r.id.includes('.') && typeof r.cron === 'string' && !badCron(r.cron) ? r.cron.trim() : null, build: text(r.build), publish: text(r.publish), timeoutMin: Number.isInteger(t) && t >= 1 && t <= 120 ? t : 30 });
  }
  return rows;
}

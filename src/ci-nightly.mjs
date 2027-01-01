// CI source `nightly` (T-0112, plan 3.3): the dev-nightly logs, one run each, its `== title (HH:MM:SS)` stages as steps.
import { lstatSync } from 'node:fs';
import { join } from 'node:path';
import { normaliseRecord, stageLine, LIVE } from './ci-schema.mjs';
import { MAX_SCAN, MAX_ENTRIES, decoder, realOrNull, pinFolder, lsdir, readSmall, memo, linesOf } from './ci-files.mjs';
const mtimeOf = async (ctx, file) => { try { return (await ctx.statFile(file)).mtimeMs; } catch { return null; } };

// ---- nightly logs (plan 3.3) --------------------------------------------------------------------------------
export const NIGHTLY_FILE = /^dev-nightly-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})\.log$/;
const FETCH_FAILED = /fetch from gh failed — stopping/;
const LOCKED = /another dev-nightly run holds the lock — exiting/;
const stepFailed = (text) => /replay exit [1-9]\d*/.test(text) || /— stopping/.test(text) || /failed[ \t]*$/m.test(text) || /could not reach/.test(text);
function parseNightly(buf, startMs) {
  const lines = linesOf(buf); const marks = []; let dayShift = 0; let lastSec = null;
  const day0 = new Date(startMs); day0.setHours(0, 0, 0, 0);
  for (const l of lines) {
    const m = /^== /.test(l.text) ? stageLine(l.text) : null; // dev-nightly writes `== <title> (HH:MM:SS)` only
    if (!m?.time) continue;
    const [hh, mm, ss] = m.time; const sec = hh * 3600 + mm * 60 + ss;
    if (lastSec !== null && sec < lastSec) dayShift += 1; // past midnight
    lastSec = sec;
    const d = new Date(day0); d.setDate(d.getDate() + dayShift); d.setHours(hh, mm, ss, 0);
    marks.push({ title: m.title, at: d.getTime(), start: l.start });
  }
  const sections = marks.map((k, i) => decoder().decode(buf.subarray(k.start, marks[i + 1]?.start ?? buf.length)));
  // capture form (the sha inside a line), not SHA_RE
  return { marks, sections, size: buf.length, sha: /^dev = ([0-9a-f]{40})\b/m.exec(decoder().decode(buf))?.[1] ?? null,
    lastLine: [...lines].reverse().find((l) => l.text.trim())?.text ?? '' };
}

export async function runs(ctx) {
  const runningShas = ctx.runningShas ?? new Set();
  const out = []; if (!ctx.cfg.nightlyDir) return out; const dir = ctx.tilde(ctx.cfg.nightlyDir);
  for (const name of lsdir(dir).filter((e) => e.isFile() && NIGHTLY_FILE.test(e.name)).map((e) => e.name).sort().slice(-MAX_ENTRIES)) {
    const file = join(dir, name); let st; try { st = lstatSync(file); } catch { continue; }
    if (st.size > MAX_SCAN) { ctx.skipped += 1; continue; }
    const m = NIGHTLY_FILE.exec(name); const startMs = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]).getTime(); // server local time
    const p = memo(ctx.caches.nightly, file, st, () => { try { return parseNightly(readSmall(file, MAX_SCAN), startMs); } catch { return null; } });
    if (!p) { ctx.skipped += 1; continue; }
    const built = nightlyRecord(ctx, { id: `nightly-${m[1]}${m[2]}${m[3]}-${m[4]}${m[5]}`, name, p, startMs, mtime: (await mtimeOf(ctx, file)) ?? st.mtimeMs, runningShas });
    if (built) out.push(built); else ctx.skipped += 1;
  }
  return out;
}
// Heuristics over free text (plan 3.3); the page shows each step's own log so the owner can read the truth.
function nightlyRecord(ctx, { id, name, p, startMs, mtime, runningShas }) {
  const t = ctx.now(); const steps = []; let state; let note = null; let endedAt = null;
  p.marks.forEach((k, i) => {
    if (k.title === 'done') return;
    const next = p.marks[i + 1];
    const verdict = FETCH_FAILED.test(k.title) || LOCKED.test(k.title); // marker lines that are verdicts themselves (S4)
    steps.push({ index: steps.length, name: k.title, state: LOCKED.test(k.title) ? 'skipped' : (verdict || stepFailed(p.sections[i])) ? 'failed' : 'passed',
      why: LOCKED.test(k.title) ? 'another run held the lock' : null, seconds: next ? Math.max(0, (next.at - k.at) / 1000) : verdict ? 0 : null,
      exit: null, logFrom: k.start, logTo: next ? next.start : p.size, at: k.at });
  });
  const done = p.marks.find((k) => k.title === 'done'); const lock = p.marks.find((k) => LOCKED.test(k.title));
  const fetchFailed = p.marks.find((k) => FETCH_FAILED.test(k.title));
  if (lock) { state = 'cancelled'; note = 'another run held the lock'; endedAt = lock.at; }
  else if (fetchFailed) { state = 'failed'; endedAt = fetchFailed.at; }
  else if (done) { state = steps.some((s) => s.state === 'failed') ? 'failed' : 'passed'; endedAt = done.at; }
  else if (/waiting \(try/.test(p.lastLine) && t - mtime < 6 * 60 * 1000) state = 'queued'; // the script sleeps 300 s between tries
  else if (t - mtime < 15 * 60 * 1000 || (p.sha && runningShas.has(p.sha))) state = 'running';
  else { state = 'cancelled'; note = 'no done line'; }
  const last = steps[steps.length - 1];
  if (last && !done && !lock && !fetchFailed) {
    if (LIVE.has(state)) last.state = 'running';
    else if (last.state !== 'failed') { last.state = 'failed'; last.why = 'no done line'; }
  }
  const iso = (ms) => (ms === null ? null : new Date(ms).toISOString());
  const raw = { schema: 1, id, source: ctx.machine?.id, kind: 'nightly', name: 'dev-nightly', repo: ctx.cfg?.project ?? null, cwd: null, branch: 'dev', sha: p.sha,
    command: 'dev-nightly.sh', starter: { via: 'cron' }, host: null, state, startedAt: iso(startMs), endedAt: iso(endedAt), note,
    jobs: [{ key: 'nightly', name: 'nightly', group: 'nightly', state, startedAt: iso(startMs), endedAt: iso(endedAt), log: name,
      steps: steps.map(({ at, ...x }) => ({ ...x, startedAt: iso(at) })) }] };
  const n = normaliseRecord(raw);
  if (!n.ok) return null;
  return { record: n.record, folder: ctx.tilde(ctx.cfg.nightlyDir), pin: pinFolder(ctx.tilde(ctx.cfg.nightlyDir), realOrNull(ctx.tilde(ctx.cfg.nightlyDir)), true), source: 'nightly' };
}

// Activity reader: the main side of the session-log scan (T-0215: the scan froze the desk up to 89 s after a restart).
// Δ 2026-12-22 (T-0215): new file. The scan runs in one worker thread (activity-worker.mjs); requests read the last finished
// result and never wait. One reader serves both listeners and the usage view.
//   createActivityReader({ dir, repos, activeMinutes, maxMb, refreshMs, scanTimeoutMs, keptFile, workerFile, backoffMs, log, now })
//   now = the clock of ages and waits (performance.now: a step of the wall clock changes nothing)
//   inlineReader({ dir, repos, activeMinutes })  same interface, scans on each call: for tests without a worker
// Interface (every function works unbound, so reader.top can be handed on as it is):
//   activity() { summary, sessions, byBranch, partial? } or null (no result yet); partial = logs left out as too big
//   top()      { h5, d7, at, stale, partial } or null; rows are raw topTokens rows, at = the scan's now (ms)
//   status()   { reading, failed, stale, at, receivedAt, ms, lastScanMs, rssMb, heapMb, bytes, scans, restarts, failures, lastError, keptError, partial, running }
//              reading = nothing to show; stale = the shown numbers are old (their time: at): the kept result of before the
//              restart, 3 failed scans in a row, or an age over 2 min plus the time that scan took; a good scan ends it
//              failed = 3 failed scans in a row and no good one in this process
//   ready()    promise of the first scan of this process; refresh({ now }) promise of the next one (tests); stop() promise
// A scan starts at creation, then only when activity() or top() is called refreshMs or more after the last one ENDED.
import { readFileSync, statSync } from 'node:fs';
import { Worker } from 'node:worker_threads';
import { scanActivity, topTokens } from './activity.mjs';

export const KEPT_VERSION = 1; // raise it when a parse rule or the result shape changes: an older kept file is then not shown
export const H5 = 5 * 3_600_000, D7 = 7 * 86_400_000;
const KEPT_MAX = 16 * 1024 * 1024, FAILED_AT = 3, BACKOFF_CAP = 60, STALE_MS = 120_000;
const HEAP_MB = 1536, HEAP_FLOOR_MB = 512; // a floor against typing faults only: over the limit V8 can abort the whole process, not just the thread
const WORKER = new URL('./activity-worker.mjs', import.meta.url);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const codeOf = (e) => String(e?.code ?? e?.name ?? 'error'); // never the message: it can quote a log line

export function inlineReader({ dir, repos = null, activeMinutes = 5 } = {}) {
  const scan = (now = Date.now()) => ({ now, activity: scanActivity(dir, { now, activeMinutes, repos }),
    top: { h5: topTokens(dir, { now, windowMs: H5, repos }), d7: topTokens(dir, { now, windowMs: D7, repos }) } });
  return {
    activity: () => scanActivity(dir, { activeMinutes, repos }),
    top: () => { const r = scan(); return { ...r.top, at: r.now, stale: false }; },
    status: () => ({ reading: false, failed: false, stale: false, at: Date.now(), receivedAt: null, ms: null, lastScanMs: null, rssMb: null,
      heapMb: null, bytes: null, scans: 0, restarts: 0, failures: 0, lastError: null, keptError: null, running: false }),
    ready: async () => scan(), refresh: async ({ now } = {}) => scan(now), stop: async () => {},
  };
}

// The result of before the restart, or null when it is absent, broken, or made for another folder, repo list or version.
function readKept(file, want) {
  if (!file) return null;
  try {
    if (statSync(file).size > KEPT_MAX) return null;
    const k = JSON.parse(readFileSync(file, 'utf8'));
    if (k.v !== KEPT_VERSION || k.dir !== want.dir || k.activeMinutes !== want.activeMinutes || JSON.stringify(k.repos) !== JSON.stringify(want.repos)) return null;
    const { now, activity: a, top: t } = k;
    if (!Number.isFinite(now) || !isObj(a?.summary) || !isObj(a.summary.byRepo) || !isObj(a.summary.byModel) || !Number.isFinite(a.summary.total) || !Array.isArray(a.sessions) || !isObj(a.byBranch) || !Array.isArray(t?.h5) || !Array.isArray(t?.d7)) return null;
    return { now, activity: a, top: t };
  } catch { return null; }
}

export function createActivityReader({ dir, repos = null, activeMinutes = 5, maxMb = HEAP_MB, refreshMs = 10_000, scanTimeoutMs = 600_000,
  keptFile = null, workerFile = WORKER, backoffMs = 1000, log = console.error, now = () => performance.now() } = {}) {
  const heapMb = Number(maxMb) > 0 ? Math.max(HEAP_FLOOR_MB, Number(maxMb)) : HEAP_MB;
  const workerData = { dir, repos: repos ?? null, activeMinutes, keptFile };
  let last = readKept(keptFile, workerData); let good = null; // good = the clock at the start and end of the last good scan; null = last is the kept result
  let worker = null, flight = null, seq = 0, endedAt = null, receivedAt = null, backoff = null, stopped = false, stopping = null;
  let scans = 0, restarts = 0, failures = 0, lastError = null, lastScanMs = null, keptError = null, rescan = false;
  let toldScan = null; // the code of the last failed scan in the log: one line per change
  let waiters = []; // { resolve, now, seq }: ready() and refresh(); seq = the first scan that may answer it

  // The thread and the timers never keep the process alive, except while someone awaits a result.
  const hold = () => { const m = waiters.length && !stopped ? 'ref' : 'unref'; worker?.[m](); backoff?.[m]?.(); };
  const timer = (fn, ms) => { const t = setTimeout(fn, ms); t.unref?.(); return t; };

  const stale = () => last !== null && (!good || failures >= FAILED_AT || now() - good.from > STALE_MS + (good.to - good.from));

  function spawn() {
    try {
      const w = new Worker(workerFile, { workerData, resourceLimits: { maxOldGenerationSizeMb: heapMb } });
      worker = w;
      w.on('message', (m) => { if (w === worker) message(m); });
      w.on('error', (e) => crashed(w, codeOf(e)));
      w.on('messageerror', (e) => crashed(w, codeOf(e)));
      w.on('exit', (code) => crashed(w, `exit ${code}`)); // any exit that stop() did not ask for
      hold();
    } catch (e) { worker = null; crashed(null, codeOf(e)); }
  }

  function scan() {
    if (stopped || flight || backoff) return;
    if (!worker) spawn();
    if (!worker) return;
    const s = ++seq; const pinned = waiters.find((x) => x.now !== undefined)?.now; const w = worker;
    flight = { seq: s, startedAt: now(), pinned, timer: timer(() => crashed(w, 'scan timeout'), scanTimeoutMs) };
    w.postMessage({ type: 'scan', seq: s, now: pinned });
  }
  const land = () => { clearTimeout(flight.timer); lastScanMs = now() - flight.startedAt; endedAt = now(); const f = flight; flight = null; return f; };

  function message(m) {
    if (!flight || m?.seq !== flight.seq) return; // an answer nobody waits for
    if (m.type === 'result') {
      const f = land(); const { type, seq: s, ...result } = m;
      last = result; good = { from: f.startedAt, to: endedAt }; receivedAt = Date.now(); scans++; failures = 0; lastError = null; toldScan = null;
      const k = m.keptError ?? null; if (k && k !== keptError) log(`activity result not kept: ${k}`); keptError = k;
      const done = waiters.filter((x) => x.now === undefined ? s >= x.seq : x.now === f.pinned);
      waiters = waiters.filter((x) => !done.includes(x)); hold();
      for (const x of done) x.resolve(result);
    } else if (m.type === 'error') { 
      land(); failures++; lastError = String(m.message); const code = lastError.split(' ')[0]; // the path stays in status()
      if (code !== toldScan) { toldScan = code; log(`activity scan failed: ${code}`); }
    }
    else return;
    if (waiters.length) { if (failures) pause(); else scan(); }
  }

  // Wait before the next try: 1, 2, 4 ... 60 s; the count starts again after a good result.
  function pause() {
    const s = Math.min(BACKOFF_CAP, 2 ** (failures - 1)) * backoffMs / 1000;
    backoff = timer(() => { backoff = null; if (!worker) { restarts++; spawn(); } if (rescan || waiters.length) { rescan = false; scan(); } }, s * 1000);
    hold(); return s;
  }

  function crashed(w, code) {
    if (stopped || w !== worker) return; // already handled (an error is followed by an exit)
    worker = null; rescan = flight !== null || scans === 0; if (flight) land(); endedAt = now();
    failures++; lastError = code; clearTimeout(backoff);
    const s = pause(); w?.terminate();
    log(`activity worker stopped: ${code}, restart in ${s} s`);
  }

  function ask() { if (endedAt !== null && now() - endedAt >= refreshMs) scan(); }
  const wait = (x) => (stopped ? Promise.resolve(null) : new Promise((resolve) => { waiters.push({ ...x, resolve }); hold(); scan(); }));

  scan();
  return {
    activity: () => { ask(); return last?.activity ?? null; },
    top: () => { ask(); return last ? { ...last.top, at: last.now, stale: stale(), partial: last.activity.partial ?? 0 } : null; },
    status: () => ({ reading: last === null, failed: scans === 0 && failures >= FAILED_AT, stale: stale(), at: last?.now ?? null, receivedAt,
      ms: last?.ms ?? null, lastScanMs, rssMb: last?.rssMb ?? null, heapMb: last?.heapMb ?? null, bytes: last?.bytes ?? null,
      scans, restarts, failures, lastError, keptError, partial: last?.activity.partial ?? 0, running: flight !== null }),
    ready: () => (scans ? Promise.resolve(last) : wait({ seq: 0 })),
    refresh: ({ now: at } = {}) => wait({ now: at, seq: at === undefined && flight ? flight.seq : seq + 1 }),
    stop: () => (stopping ??= (async () => {
      stopped = true; clearTimeout(backoff); clearTimeout(flight?.timer); flight = null; backoff = null;
      const w = worker; worker = null; const left = waiters; waiters = [];
      await w?.terminate(); for (const x of left) x.resolve(null);
    })()),
  };
}

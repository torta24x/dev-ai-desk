// The main side of the Docs scan (T-0241): one worker thread, started by the first look at the tab.
// Δ 2026-12-24 (T-0241): new file. A request never waits for a scan and never reads a file here: the thread does all of it.
//   createDocsReader({ docs, home, inForce, workerFile, backoffMs, fileMs, scanWaitMs, scanMs, maxFiles, log, now })
//     docs = the checked block of docsConfig; inForce() = the flow word of now; now = a clock that never steps back
// Interface: peek(), map(have), flows(), graphs(), graph(id) answer at once from the last finished scan; file(id) is a promise.
//   A map or flows answer is { text } (the thread's own string, handed on as it is) or a small object.
//   2027-01-01 (T-0425): child(thread) is told of each thread that is made, so the registry of the modules can end it too.
//   Refusals are DeskErrors: not_found, docs_busy, docs_slow. No answer, error or log line holds a path or file text.
//   Δ 2026-12-25 (T-0251): a file asked for while a scan runs waits for it, scanWaitMs at most; fileMs counts from its end. Then,
//   or when the thread stops in the scan, the answer is { on, reading: true } as for the map, and the page asks again.
// A peek, map or flows call starts a scan when the last one ENDED refreshMs or more ago. No request = no scan, no timer.
import { Worker } from 'node:worker_threads';
import { DeskError } from './store.mjs';

const WORKER = new URL('./docs-worker.mjs', import.meta.url), HEAP_MB = 256, BACKOFF_CAP = 60;
// A code, never a message: the message of a file error holds the path.
export const codeOf = (e) => { const c = String(e?.code ?? e?.name ?? e ?? ''); return /^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(c) ? c : 'error'; };
const slow = () => new DeskError('docs_slow', 'the file could not be read in time, try again');
const noGraph = () => new DeskError('not_found', 'no such diagram');
export const notThere = () => new DeskError('not_found', 'no such file'); // one wording: never there, gone, or no longer allowed

export function createDocsReader({ docs, home, inForce = () => null, workerFile = WORKER, backoffMs = 1000, fileMs = 5000, scanWaitMs = 15_000, scanMs = 120_000, saveMs = 60_000, maxFiles = 4,
  log = console.error, now = () => performance.now(), child = (w) => w } = {}) {
  let last = null, worker = null, flight = null, backoff = null, endedAt = null, seq = 0, stopped = false;
  const stale = (text) => (failed ? `{"stale":${JSON.stringify(failed)},${text.slice(1)}` : text); // Δ 2026-12-25 (T-0252): the last scan failed; `at` in the text stays that of the good one
  let failures = 0, failed = null, told = null, scans = 0, restarts = 0;
  let known = false; // this thread has been asked for a scan, so it holds (or will hold) the ids
  const files = new Map(); // one entry for each click that waits: seq -> { id, resolve, reject, timer }
  const out = new Map(); // id -> seq of the read the thread still has: it stays when the click ran out of time, so the next click waits for the same read
  const saves = new Map(); // seq -> { resolve, reject, timer }: the saves the thread still has (D27)
  let waiters = [];
  const timer = (fn, ms) => { const t = setTimeout(fn, ms); t.unref?.(); return t; };
  const hold = () => worker?.[files.size || saves.size || waiters.length ? 'ref' : 'unref'](); // the thread keeps the process alive only while someone waits
  const say = (what, code) => { const s = `${what} ${code}`; if (s !== told) { told = s; log(`docs: ${what}: ${code}`); } };

  function spawn() {
    try {
      const w = new Worker(workerFile, { workerData: { docs, home }, resourceLimits: { maxOldGenerationSizeMb: HEAP_MB } });
      worker = w; known = false; child(w);
      w.on('message', (m) => { if (w === worker) message(m); });
      w.on('error', (e) => crashed(w, codeOf(e)));
      w.on('messageerror', (e) => crashed(w, codeOf(e)));
      w.on('exit', () => crashed(w, 'exit'));
      hold();
    } catch (e) { worker = null; crashed(null, codeOf(e)); }
  }

  function scan() {
    if (stopped || flight || backoff) return;
    if (!worker) spawn();
    const w = worker; if (!w) return;
    let word = null; try { word = inForce(); } catch { /* the page says "level not readable" */ }
    flight = { seq: ++seq, timer: timer(() => crashed(w, 'scan_timeout'), scanMs) }; known = true;
    w.postMessage({ type: 'scan', seq, inForce: word });
  }
  const land = () => { clearTimeout(flight?.timer); flight = null; endedAt = now(); for (const [n, f] of files) { clearTimeout(f.timer); f.timer = expiry(n); } }; // the thread reads only now
  // The time of one waiting click: long and mild behind a scan, short and an error for a read.
  const expiry = (n) => { const behind = flight !== null; return timer(() => { const f = files.get(n); files.delete(n); hold(); if (behind) f.resolve(later()); else f.reject(slow()); }, behind ? scanWaitMs : fileMs); };

  function message(m) {
    if (m?.type === 'file') {
      const id = [...out].find(([, n]) => n === m.seq)?.[0]; if (id === undefined) return; out.delete(id);
      for (const [n, f] of files) if (f.id === id) { files.delete(n); clearTimeout(f.timer); if (typeof m.text === 'string') f.resolve(m.text); else f.reject(notThere()); }
      return hold();
    }
    if (m?.type === 'saved') { const s = saves.get(m.seq); if (!s) return; saves.delete(m.seq); clearTimeout(s.timer); hold(); if (m.code) { say('save failed', m.code); return s.reject(new DeskError('not_saved', 'the file could not be written, so nothing was changed')); } return typeof m.text === 'string' ? s.resolve(m.text) : s.reject(notThere()); }
    if (!flight || m?.seq !== flight.seq) return;
    land();
    if (m.type === 'result') {
      last = { stamp: m.stamp, count: m.count, partial: m.partial === true, ms: m.ms, mapText: m.mapText, flowsText: m.flowsText, graphsText: m.graphsText ?? null, graphs: new Map(Object.entries(m.graphs ?? {})) };
      scans++; failures = 0; failed = null; told = null;
      const done = waiters; waiters = []; hold(); for (const r of done) r(last);
    } else { failures++; failed = codeOf(m.message); say('scan failed', failed); }
  }

  // Wait 1, 2, 4 ... 60 s before the next thread; the next request after that starts it. The last result still answers.
  function crashed(w, code) {
    if (stopped || w !== worker) return; // an error is followed by an exit
    const scanning = flight !== null; worker = null; known = false; if (flight) land(); failures++; failed = code; restarts++;
    out.clear(); const gone = [...files.values()]; files.clear(); for (const f of gone) { clearTimeout(f.timer); if (scanning) f.resolve(later()); else f.reject(slow()); }
    unsure();
    w?.terminate();
    clearTimeout(backoff); backoff = timer(() => { backoff = null; if (waiters.length) scan(); }, Math.min(BACKOFF_CAP, 2 ** (failures - 1)) * backoffMs);
    if (waiters.length) backoff.ref?.();
    say('worker stopped', code);
  }

  const maybe = () => new DeskError('docs_slow', 'no answer, so it is not known if the file was saved: open it again'), unsure = () => { for (const s of saves.values()) { clearTimeout(s.timer); s.reject(maybe()); } saves.clear(); };
  const ask = () => { if (endedAt === null || !worker || now() - endedAt >= docs.refreshMs) scan(); };
  const waiting = () => ({ on: true, reading: true, ...(failed ? { failed } : {}) }); // failed = a code, for "the scan failed"
  const later = () => JSON.stringify(flight ? { on: true, reading: true } : waiting()); // a file answer is text; while a scan runs, how the last one ended says nothing
  return {
    peek: () => { ask(); return { on: true, count: last?.count ?? null, stamp: last?.stamp ?? null, reading: last === null, partial: last?.partial ?? false, ...(last ? { refreshMs: docs.refreshMs } : {}), ...(failed && !last ? { failed } : {}) }; },
    map: (have = null) => { ask(); return !last ? waiting() : have === last.stamp ? { on: true, same: true, stamp: last.stamp } : { text: last.mapText }; },
    flows: () => { ask(); return last ? { text: last.flowsText } : waiting(); },
    // Δ 2026-12-25 (T-0252): no folder of diagrams = { on: false }, and then no diagram is there
    graphs: () => { if (!docs.graphs?.dir) return { on: false }; ask(); return !last ? waiting() : last.graphsText === null ? { on: false } : { text: stale(last.graphsText) }; },
    graph: (id) => { if (!docs.graphs?.dir) throw noGraph(); ask(); if (!last) return waiting(); const text = last.graphs.get(id); if (text === undefined) throw noGraph(); return { text }; },
    file: (id) => new Promise((resolve, reject) => {
      if (!worker || !known) scan(); // a new thread holds no ids yet: it scans first, then reads (messages keep their order)
      if (!worker) return resolve(later()); // it stopped, and the next one is not started yet
      if (files.size >= maxFiles || (!out.has(id) && out.size >= maxFiles)) return flight ? resolve(later()) : reject(new DeskError('docs_busy', 'too many files are being read, try again'));
      const n = ++seq;
      files.set(n, { id, resolve, reject, timer: expiry(n) }); hold();
      if (!out.has(id)) { out.set(id, n); worker.postMessage({ type: 'file', seq: n, id }); }
    }),
    // D27: one save after the other, never sent twice. A thread that has not looked yet holds no ids: then nothing is sent.
    save: (id, { rev, text, words }) => new Promise((resolve, reject) => {
      if (!worker || !last || !known || saves.size) return reject(new DeskError('docs_busy', 'the desk is still reading the files, try again in a moment'));
      const n = ++seq; saves.set(n, { resolve, reject, timer: timer(() => { saves.delete(n); hold(); reject(maybe()); }, saveMs) }); hold(); worker.postMessage({ type: 'save', seq: n, id, rev, text, words });
    }),
    ready: () => (last ? Promise.resolve(last) : stopped ? Promise.resolve(null) : new Promise((r) => { waiters.push(r); scan(); hold(); })),
    status: () => ({ scans, restarts, failures, failed, running: flight !== null, started: worker !== null, waiting: files.size }),
    stop: async () => {
      stopped = true; clearTimeout(backoff); clearTimeout(flight?.timer); backoff = null; flight = null;
      const w = worker; worker = null; const left = waiters; waiters = [];
      for (const f of files.values()) { clearTimeout(f.timer); f.reject(slow()); } files.clear(); unsure();
      await w?.terminate(); for (const r of left) r(null);
    },
  };
}

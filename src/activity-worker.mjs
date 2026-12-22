// The worker thread of the session-log scan (T-0215). It holds the only parse cache of activity.mjs.
// Δ 2026-12-22 (T-0215): new file. In: { type: 'scan', seq, now? }. Out, once per scan and whole:
//   { type: 'result', seq, now, at, ms, rssMb, heapMb, bytes, keptError, activity, top: { h5, d7 } } or { type: 'error', seq, message }.
// Only finished sums leave the thread (no reply rows, no text); an error is its code and path, never a log line.
// rssMb is the whole process (threads share it); heapMb is this thread's own heap.
import { chmodSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { parentPort, workerData } from 'node:worker_threads';
import { scanActivity, topTokens } from './activity.mjs';
import { D7, H5, KEPT_VERSION } from './activity-reader.mjs';

const { dir, repos, activeMinutes, keptFile } = workerData;
const mb = (n) => Math.round(n / 1048576);

// The last result on disk, so a restarted desk has numbers at once. Written aside, then renamed: never half a file.
function keep(result) {
  if (!keptFile) return null;
  const aside = `${keptFile}.tmp`;
  try {
    rmSync(aside, { force: true });
    writeFileSync(aside, `{"v":${KEPT_VERSION},"dir":${JSON.stringify(dir)},"repos":${JSON.stringify(repos)},"activeMinutes":${activeMinutes},${result.slice(1)}`, { mode: 0o600, flag: 'wx' });
    chmodSync(aside, 0o600); renameSync(aside, keptFile); return null;
  } catch (e) { return String(e.code ?? e.name); }
}

parentPort.on('message', (m) => {
  if (m?.type !== 'scan') return;
  try {
    const now = m.now ?? Date.now(); const t0 = performance.now();
    const activity = scanActivity(dir, { now, activeMinutes, repos });
    const top = { h5: topTokens(dir, { now, windowMs: H5, repos }), d7: topTokens(dir, { now, windowMs: D7, repos }) };
    const text = JSON.stringify({ now, activity, top }); const mem = process.memoryUsage();
    const ms = Math.round(performance.now() - t0);
    const keptError = keep(text); // a full disk or a missing folder never stops the answer
    parentPort.postMessage({ type: 'result', seq: m.seq, now, at: Date.now(), ms, rssMb: mb(mem.rss), heapMb: mb(mem.heapUsed + mem.external),
      bytes: Buffer.byteLength(text), keptError, activity, top });
  } catch (e) { parentPort.postMessage({ type: 'error', seq: m.seq, message: [e?.code ?? e?.name ?? 'error', e?.path].filter(Boolean).join(' ') }); }
});

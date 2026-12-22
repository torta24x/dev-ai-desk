// T-0215 probe: loaded into a desk by t0215-proof.mjs (node --import), writes one JSON line a second to T0215_PROBE.
// A 10 ms tick that is never reset, so no block is missed; each worker answer's own figures; the main thread's own heap.
import { appendFileSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { isMainThread } from 'node:worker_threads';

const out = process.env.T0215_PROBE;
if (out && isMainThread) {
  const t0 = performance.now(); let last = t0, blocks = [], scans = [];
  setInterval(() => { const n = performance.now(); if (n - last - 10 > 40) blocks.push([Math.round(last - t0), Math.round(n - last - 10)]); last = n; }, 10).unref();
  const wt = createRequire(import.meta.url)('node:worker_threads'); const Real = wt.Worker;
  wt.Worker = class extends Real { constructor(...a) { super(...a); this.on('message', (m) => scans.push({ t: Math.round(performance.now() - t0), type: m?.type, ms: m?.ms, rssMb: m?.rssMb, heapMb: m?.heapMb, bytes: m?.bytes, sessions: m?.activity?.sessions?.length })); this.unref(); } };
  syncBuiltinESMExports();
  const mb = (n) => Math.round(n / 1048576);
  setInterval(() => { const m = process.memoryUsage(); appendFileSync(out, JSON.stringify({ t: Math.round(performance.now() - t0), rss: mb(m.rss), mainHeap: mb(m.heapUsed), mainExternal: mb(m.external), blocks, scans }) + '\n'); blocks = []; scans = []; }, 1000).unref();
}

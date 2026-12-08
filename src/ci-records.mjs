// CI source `record` (T-0112, plan 3.4): the run folders bin/ci-run.mjs writes (run.json + logs), schema v1 as written.
import { lstatSync } from 'node:fs';
import { join } from 'node:path';
import { normaliseRecord } from './ci-schema.mjs';
import { MAX_JSON, MAX_SCAN, MAX_ENTRIES, DIED, LIVE, decoder, realOrNull, pinFolder, isFile, lsdir, readSmall, readRange, memo, linesOf, alive } from './ci-files.mjs';

export function runs(ctx) {
  const runs = ctx.tilde(ctx.cfg.runsDir); const out = []; const runsReal = realOrNull(runs);
  for (const name of lsdir(runs).filter((e) => e.isDirectory()).map((e) => e.name).sort().slice(-MAX_ENTRIES)) {
    const file = join(runs, name, 'run.json'); let st; try { st = lstatSync(file); } catch { continue; } // no run.json = not a run
    if (!st.isFile() || st.size > MAX_JSON) { ctx.skipped += 1; continue; }
    const n = memo(ctx.caches.record, file, st, () => { try { return normaliseRecord(readSmall(file, MAX_JSON).toString('utf8'), { folder: name }); } catch { return { ok: false, why: 'unreadable' }; } });
    if (!n.ok) { ctx.skipped += 1; continue; }
    const record = structuredClone(n.record);
    // A live state is believed only while its pid lives AND is the same process (pidStart guards pid reuse).
    if (LIVE.has(record.state) && !alive(ctx.procRoot, record.pid, record.pidStart)) {
      record.state = 'cancelled'; record.note = DIED;
      for (const j of record.jobs) if (LIVE.has(j.state) || j.state === 'pending') j.state = 'cancelled';
    }
    out.push({ record, folder: join(runs, name), pin: pinFolder(join(runs, name), runsReal), source: 'record' });
  }
  return out;
}

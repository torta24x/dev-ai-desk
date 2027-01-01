// CI source `record` (T-0112, plan 3.4): the run folders bin/ci-run.mjs writes (run.json + logs), schema v1 as written.
import { lstatSync } from 'node:fs';
import { join } from 'node:path';
import { normaliseRecord, LIVE } from './ci-schema.mjs';
import { HERE, isHere } from './connectors-contract.mjs';
import { MAX_JSON, MAX_ENTRIES, DIED, realOrNull, pinFolder, lsdir, readSmall, memo, alive } from './ci-files.mjs';

export function runs(ctx) {
  const out = []; if (!ctx.cfg.runsDir) return out; const runs = ctx.tilde(ctx.cfg.runsDir); const runsReal = realOrNull(runs);
  // L6: the cap keeps the newest folders by time (folder mtime), not by name.
  const mtime = (n) => { try { return lstatSync(join(runs, n)).mtimeMs; } catch { return 0; } };
  const folders = lsdir(runs).filter((e) => e.isDirectory()).map((e) => ({ name: e.name, at: mtime(e.name) }))
    .sort((a, b) => a.at - b.at || (a.name < b.name ? -1 : 1)).slice(-MAX_ENTRIES).map((e) => e.name).sort();
  for (const name of folders) {
    const file = join(runs, name, 'run.json'); let st; try { st = lstatSync(file); } catch { continue; } // no run.json = not a run
    if (!st.isFile() || st.size > MAX_JSON) { ctx.skipped += 1; continue; }
    const n = memo(ctx.caches.record, file, st, () => {
      try {
        return normaliseRecord(readSmall(file, MAX_JSON).toString('utf8'), { folder: name }); // the name cut is filtered in the schema
      } catch { return { ok: false, why: 'unreadable' }; }
    });
    if (!n.ok) { ctx.skipped += 1; continue; }
    const record = structuredClone(n.record);
    // T-0425: a record made here says what this machine is called now
    if (ctx.machine && (record.source === HERE || isHere(record.source, ctx))) record.source = ctx.machine.id;
    // A live state is believed only while its pid lives AND is the same process (pidStart guards pid reuse).
    if (LIVE.has(record.state) && !alive(ctx.procRoot, record.pid, record.pidStart)) {
      record.state = 'cancelled'; record.note = DIED;
      for (const j of record.jobs) if (LIVE.has(j.state) || j.state === 'pending') j.state = 'cancelled';
    }
    out.push({ record, folder: join(runs, name), pin: pinFolder(join(runs, name), runsReal), source: 'record' });
  }
  return out;
}

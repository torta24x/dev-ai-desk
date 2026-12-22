// T-0215: how long one flow collector round holds its thread, on the real session logs (read only), in a process of its own.
// Decides slice 3. Prints figures only. Round 1 = after a restart; rounds 2 and 3 = every 30 s after it.
//   node --no-warnings scripts/t0215-collector-block.mjs <scratch folder> [projects folder]
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { homedir, setPriority, loadavg } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { collect } from '../src/collector.mjs';

const [scratch, projects = join(homedir(), '.claude', 'projects')] = process.argv.slice(2);
if (!scratch || !existsSync(scratch)) { console.error('usage: t0215-collector-block.mjs <scratch folder> [projects folder]'); process.exit(2); }
setPriority(10); const root = mkdtempSync(join(scratch, 't0215-collector-'));
const stop = (code) => { rmSync(root, { recursive: true, force: true }); process.exit(code); };
setTimeout(() => { console.error('stopped at the 15 minute cap'); stop(1); }, 15 * 60_000).unref();
let last = performance.now(), longest = 0, over = 0;
setInterval(() => { const n = performance.now(); const b = n - last - 10; last = n; longest = Math.max(longest, b); if (b > 100) over++; }, 10);
const db = new DatabaseSync(join(root, 'flow.sqlite'), { timeout: 5000 });
for (let i = 1; i <= 3; i++) {
  longest = 0; over = 0; const t0 = performance.now(); await collect({ db, claudeProjectsDir: projects }); await new Promise((r) => setTimeout(r, 50));
  console.log(JSON.stringify({ round: i, wallMs: Math.round(performance.now() - t0), longestBlockMs: Math.round(longest), blocksOver100: over, rssMb: Math.round(process.memoryUsage().rss / 1048576), load: loadavg()[0].toFixed(1) }));
}
db.close(); stop(0);

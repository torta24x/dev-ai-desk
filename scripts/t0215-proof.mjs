// T-0215 proof: a private desk on the real session logs (read only), run three times: the flow collector off, on, and on
// again after a restart (the kept result). Prints figures only: no name, no path, no text.
//   node --no-warnings scripts/t0215-proof.mjs <scratch folder> [projects folder] [scans to wait for, default 10]
// "Off" = config.flow.projectsDir is an empty folder; the timer still runs. HOME is the scratch folder, so the desk sees
// no sign-in, no hooks and no accounts. The scratch folder of the run is removed at the end.
// Limits: 15 minutes a run, 40 in all; on any end, Ctrl-C too, the private desk is stopped by its pid.
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { homedir, loadavg } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const [scratch, projects = join(homedir(), '.claude', 'projects'), want = '10'] = process.argv.slice(2);
if (!scratch || !existsSync(scratch)) { console.error('usage: t0215-proof.mjs <scratch folder> [projects folder] [scans]'); process.exit(2); }
const HERE = dirname(fileURLToPath(import.meta.url)); const CAP = 15 * 60_000;
const TOTAL = 40 * 60_000; let live = null, folder = null; // the desk of this run, ended by its own pid however this script ends
const endAll = () => { if (live) { try { process.kill(live, 'SIGKILL'); } catch { /* gone */ } live = null; } if (folder) rmSync(folder, { recursive: true, force: true }); };
process.on('exit', endAll); for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => process.exit(1));
setTimeout(() => { console.error('stopped at the 40 minute limit'); process.exit(1); }, TOTAL).unref();
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((r) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });

async function run(name, root, home, collector) {
  const port = await freePort(); if (port === 4780 || port === 4800) return run(name, root, home, collector);
  const empty = join(root, 'empty'); mkdirSync(empty, { recursive: true }); const config = join(root, `${name}.json`); const probe = join(root, `${name}.probe`);
  writeFileSync(config, JSON.stringify({ users: ['zz-owner', 'manager'], owners: ['zz-owner'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {}, activityDir: projects, flow: { projectsDir: collector ? projects : empty }, system: { claudeUsage: true } }));
  const t0 = performance.now(); let log = '';
  const child = spawn(process.execPath, ['--no-warnings', '--import', join(HERE, 't0215-probe.mjs'), join(HERE, '..', 'src', 'server.mjs')], { env: { PATH: process.env.PATH, HOME: root, DESK_CONFIG: config, DESK_HOME: home, DESK_PORT: String(port), T0215_PROBE: probe } }); live = child.pid;
  child.stdout.on('data', (c) => (log += c)); child.stderr.on('data', (c) => (log += c)); let gone = null; child.on('exit', (c) => { gone = c ?? 'signal'; live = null; });
  const get = async (path) => { const s = performance.now(); try { const r = await fetch(`http://127.0.0.1:${port}${path}`, { headers: { 'x-desk-user': 'manager' }, signal: AbortSignal.timeout(300_000) }); const body = await r.json(); return { ms: Math.round(performance.now() - s), status: r.status, a: body.activity }; } catch { return null; } };
  const out = { run: name, load: loadavg()[0].toFixed(1) }; const lines = [];
  const take = () => { lines.length = 0; if (existsSync(probe)) for (const l of readFileSync(probe, 'utf8').split('\n')) if (l) try { lines.push(JSON.parse(l)); } catch { /* half a line */ } };
  const scans = () => lines.flatMap((l) => l.scans).filter((s) => s.type === 'result');
  try {
    let first = null; while (!first && gone === null && performance.now() - t0 < CAP) { first = await get('/api/board'); if (!first) await nap(50); }
    if (!first) { console.log(name, 'no answer; the desk ended:', gone); return; }
    Object.assign(out, { firstAnswerSec: +((performance.now() - t0) / 1000).toFixed(2), firstAnswerTook: first.ms, firstReading: first.a.reading === true, firstStale: first.a.stale === true });
    let slowest = first.ms, polls = 0;
    while (performance.now() - t0 < CAP && gone === null) {
      await nap(2000); const b = await get('/api/board'); if (!b) continue; slowest = Math.max(slowest, b.ms); polls++;
      if (!out.fullSec && !b.a.reading && !b.a.stale) out.fullSec = +((performance.now() - t0) / 1000).toFixed(1);
      if (polls % 5 === 0) { for (const p of ['/api/system/usage', '/api/activity', '/api/flow']) slowest = Math.max(slowest, (await get(p))?.ms ?? 0); }
      take(); if (scans().length >= Number(want)) break;
    }
    take(); const s = scans(); const blocks = lines.flatMap((l) => l.blocks).sort((a, b) => b[1] - a[1]); const at = (t) => lines.find((l) => l.t >= t) ?? lines.at(-1);
    const memory = (x) => x && ({ sec: Math.round(x.t / 1000), workerHeapMb: x.heapMb, processRssMb: x.rssMb, mainHeapMb: at(x.t).mainHeap, mainExternalMb: at(x.t).mainExternal });
    Object.assign(out, { slowestAnswerMs: slowest, longestBlockMs: blocks[0]?.[1] ?? 0, blocksOver100: blocks.filter((b) => b[1] > 100).length, fiveLongest: blocks.slice(0, 5).map(([t, ms]) => `${ms} ms at ${(t / 1000).toFixed(1)} s`),
      peakRssMb: Math.max(...lines.map((l) => l.rss)), scans: s.length, firstScanMs: s[0]?.ms, laterScanMs: s.slice(1).map((x) => x.ms), resultBytes: s.at(-1)?.bytes, sessions: s.at(-1)?.sessions, memoryFirst: memory(s[0]), memoryLast: memory(s.at(-1)),
      lagLines: log.split('\n').filter((l) => /^main thread blocked for/.test(l)), workerStops: log.split('\n').filter((l) => /^activity worker stopped/.test(l)).length });
    console.log(JSON.stringify(out, null, 1));
  } finally { child.kill('SIGTERM'); for (let i = 0; gone === null && i < 100; i++) await nap(50); if (gone === null) child.kill('SIGKILL'); }
}

const root = mkdtempSync(join(scratch, 't0215-proof-')); folder = root;
try {
  await run('collector-off', root, join(root, 'home-off'), false);
  await run('collector-on', root, join(root, 'home-on'), true);
  await run('restart-with-kept-result', root, join(root, 'home-on'), true);
} finally { rmSync(root, { recursive: true, force: true }); }

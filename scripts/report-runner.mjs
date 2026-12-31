// Δ 2026-12-31 (T-0412): the report runner. One pass, then exit 0: node scripts/report-runner.mjs --inbox <dir> [--work <dir>]
// Owner words (voice 2026-12-31): "I would want it to run on Q server, and it should not end until being explicitly asked for."
// A cron job (set by the lead, each minute, no end date) starts it. It builds and publishes each due report; it writes only reports-runs.json and files in --work.
// REPORT_CLAUDE (lead only) is the start line of Claude, used as it is, flags and all; under cron it is a full path.
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDue, locked, readRegistry, readRuns, readSwitches, switchState, writeRun } from '../src/report-registry.mjs';

// the lock age is the file clock (Date.now), never the injected one
const LOCK_MAX_MS = 125 * 60000, POLL_MS = 5000, FRESH_MS = 10 * 60000;
const quote = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
const clean = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160) || null;
const stderr = (m) => { try { process.stderr.write(`report-runner: ${m}\n`); } catch { /* closed */ } };

export function realBox() {
  const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e?.code === 'EPERM'; } };
  return {
    claude: process.env.REPORT_CLAUDE || 'claude', alive,
    wait: (ms) => new Promise((r) => setTimeout(r, ms)),
    tmux: (args) => { const r = spawnSync('tmux', args, { encoding: 'utf8', timeout: 15000 }); return { code: r.status ?? 1, stdout: r.stdout ?? '' }; },
    build: (cmd, { timeoutMs, log }) => new Promise((resolveBuild) => {
      const fd = openSync(log, 'w', 0o600); let timedOut = false, done = false;
      const child = spawn('bash', ['-lc', cmd], { detached: true, stdio: ['ignore', fd, fd] });
      const end = (code) => { if (done) return; done = true; clearTimeout(timer); try { closeSync(fd); } catch { /* closed */ } resolveBuild({ code, timedOut }); };
      const timer = setTimeout(() => { timedOut = true; try { process.kill(-child.pid, 'SIGTERM'); } catch { /* gone */ } setTimeout(() => { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* gone */ } }, 5000).unref(); }, timeoutMs);
      child.on('error', () => end(127)); child.on('exit', (code) => end(code ?? 1));
    }),
  };
}

function readResult(file) { try { const j = JSON.parse(readFileSync(file, 'utf8')); return j && typeof j === 'object' ? j : null; } catch { return null; } }

// Takes <work>/<id>.lock inside the registry lock. Returns a release function, or null when a live holder has it.
function takeLock(dir, work, id, box) {
  const file = join(work, `${id}.lock`);
  return locked(dir, () => {
    const make = () => { writeFileSync(file, String(process.pid), { flag: 'wx' }); return () => { try { unlinkSync(file); } catch { /* gone */ } }; };
    try { return make(); } catch (e) { if (e?.code !== 'EEXIST') throw e; }
    let pid = NaN, age = Infinity;
    try { pid = Number(readFileSync(file, 'utf8').trim()); age = Date.now() - statSync(file).mtimeMs; } catch { /* gone: take it */ }
    if (Number.isInteger(pid) && pid > 0 && box.alive(pid) && age < LOCK_MAX_MS) return null;
    try { unlinkSync(file); } catch { /* gone */ }
    return make();
  });
}

async function runOne(r, { dir, work, now, box }) {
  const release = takeLock(dir, work, r.id, box); if (!release) return;
  const name = `desk-report-${r.id}`, target = `=${name}`;
  try {
    const sw = readSwitches(dir)[r.id], run = readRuns(dir)[r.id] ?? {};
    if (run.running) { box.tmux(['kill-session', '-t', target]); writeRun(dir, r.id, { running: null, lastRun: now(), lastResult: 'failed', note: 'stopped before the end' }); return; }
    const kind = isDue(r, sw, run, now()); if (!kind) return;
    const startedAt = now(), timeoutMs = r.timeoutMin * 60000;
    writeRun(dir, r.id, { running: startedAt, ...(kind === 'now' ? { ranNow: sw.runNow } : {}) });
    let ok = false, note = null, version = run.version ?? null;
    try {
      let buildOk = true;
      if (!r.build && !r.publish) { buildOk = false; note = 'nothing to run'; }
      else if (r.build) {
        const b = await box.build(r.build, { timeoutMs, log: join(work, `${r.id}.log`) });
        if (b.timedOut) { buildOk = false; note = `build took over ${r.timeoutMin} min`; } else if (b.code !== 0) { buildOk = false; note = `build failed (exit ${b.code})`; }
      }
      if (buildOk && r.publish) {
        const res = await publish(r, { work, now, box, name, target, timeoutMs: Math.max(timeoutMs - (now() - startedAt), 0) });
        if (res.fail) note = res.fail; else if (typeof res.version !== 'string' || res.version === run.version) note = 'no new version'; else { ok = true; version = res.version; }
      } else if (buildOk) ok = true;
    } catch (e) { ok = false; note = 'runner error'; stderr(`${r.id}: ${e?.message}`); }
    writeRun(dir, r.id, { running: null, lastRun: now(), lastResult: ok ? 'ok' : 'failed', note: ok ? null : clean(note), version });
  } catch (e) {
    stderr(`${r.id}: ${e?.message}`);
    try { writeRun(dir, r.id, { running: null, lastRun: now(), lastResult: 'failed', note: 'runner error' }); } catch { /* the pass goes on */ }
  } finally { release(); }
}

// The publish window: one detached tmux session with the prompt as ONE shell-quoted argument. Always ended at the end. Returns { fail } or { version }.
async function publish(r, { work, now, box, name, target, timeoutMs }) {
  const result = join(work, `${r.id}.result.json`); try { unlinkSync(result); } catch { /* none */ }
  const prompt = `${r.publish}\n\nWhen the page is published, write one line of JSON to ${result}: {"ok":true,"version":"<the new version>"}. If it fails write {"ok":false,"note":"<why, one line>"}. Then stop.`;
  try {
    if (box.tmux(['has-session', '-t', target]).code === 0) box.tmux(['kill-session', '-t', target]);
    if (box.tmux(['new-session', '-d', '-s', name, '-c', work, `${box.claude} ${quote(prompt)}`]).code !== 0) return { fail: 'publish window did not start' };
    let waited = 0;
    for (;;) {
      const left = timeoutMs - waited; if (left <= 0) return { fail: `no publish answer in ${r.timeoutMin} min` };
      await box.wait(Math.min(POLL_MS, left)); waited += Math.min(POLL_MS, left);
      let j = readResult(result);
      if (!j && box.tmux(['has-session', '-t', target]).code !== 0) { j = readResult(result); if (!j) return { fail: 'publish window closed' }; }
      if (j) return j.ok === true ? { version: j.version } : { fail: typeof j.note === 'string' && j.note ? j.note : 'publish failed' };
    }
  } finally { try { box.tmux(['kill-session', '-t', target]); } catch { /* gone */ } }
}

export async function runPass({ dir, work, now = Date.now, box = realBox() }) {
  work = work ?? join(dir, '..', 'report-runs'); mkdirSync(work, { recursive: true });
  if (switchState(dir) === 'broken') { stderr('reports-switch.json is not a JSON object: nothing starts in this pass'); return; }
  const rows = readRegistry(dir).filter((r) => r.cron), runs = readRuns(dir), sw = readSwitches(dir), t0 = now(), fresh = new Set();
  for (const r of rows) if (!runs[r.id]) { fresh.add(r.id); const n = sw[r.id]?.runNow; writeRun(dir, r.id, { since: t0, ranNow: Number.isFinite(n) && n < t0 - FRESH_MS ? n : null }); }
  const go = rows.filter((r) => !fresh.has(r.id) && (runs[r.id]?.running || isDue(r, sw[r.id], runs[r.id], t0)));
  await Promise.all(go.map((r) => runOne(r, { dir, work, now, box })));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
  const inbox = arg('--inbox'); if (!inbox || !existsSync(inbox)) { stderr('usage: report-runner.mjs --inbox <dir> [--work <dir>]'); process.exit(2); }
  runPass({ dir: resolve(inbox), work: arg('--work') ? resolve(arg('--work')) : undefined }).then(() => process.exit(0), (e) => { stderr(e?.message); process.exit(1); });
}

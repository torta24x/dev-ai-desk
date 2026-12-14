// CI tab collector (T-0112, plan sections 3 and 7): reads the files QServer's CI runners already write and turns
// them into run records of schema v1 (src/ci-schema.mjs). No store, no timer: the index is rebuilt on demand at most
// every 5 s (rescanMs), each file parsed once per size:mtime. Read-only by design: files are only ever opened for
// reading, nothing is created, renamed or deleted (DCI-T9 pins the tree byte-equal after every route).
import { lstatSync, statSync, realpathSync, openSync, closeSync, fstatSync, constants } from 'node:fs';
import { join, basename, dirname, sep } from 'node:path';
import os from 'node:os';
import { ID_RE, KEY_RE, LIVE, TICKET_RE, jobKey } from './ci-schema.mjs';
import { MAX_ENTRIES, inside, lsdir } from './ci-files.mjs';
import { runs as replayRuns } from './ci-replay.mjs';
import { runs as nightlyRuns, NIGHTLY_FILE } from './ci-nightly.mjs';
import { runs as recordRuns } from './ci-records.mjs';
export { parsePidStart } from './ci-files.mjs';
import { scrubRecord, redactText } from './ci-redact.mjs';

export const CI_DEFAULTS = Object.freeze({
  publicLogs: false, runsDir: '~/code/my-ops/ci-runs',
  replayRoots: ['~/code/AC_ERP/testing/reports/ci', '~/code/my-ops/worktrees/*/testing/reports/ci'],
  replayHome: '~/.cache/ag-ci-replay', nightlyDir: '~/code/my-ops/dev-nightly/logs',
  days: 14, limit: 200, loadLimit: 18, listMs: 10000, runMs: 5000, tailMs: 2000,
  tailBytes: 262144, downloadMaxBytes: 209715200, rescanMs: 5000,
});
export function openCi(config = {}, {
  home = os.homedir(), now = Date.now, procRoot = '/proc', statFile = statSync, tickets = () => [], loadavg = os.loadavg, threads = os.availableParallelism,
} = {}) {
  const cfg = { ...CI_DEFAULTS, ...(config ?? {}) };
  const tilde = (p) => (typeof p === 'string' && (p === '~' || p.startsWith('~/')) ? join(home, p.slice(1)) : p);
  // A root may hold `*` as a whole path segment (every worktree): expanded one level, sorted, capped.
  const expand = (p) => {
    if (typeof p !== 'string' || !p) return [];
    const parts = tilde(p).split(sep); let found = [parts[0] === '' ? sep : parts[0]];
    for (const part of parts.slice(1)) {
      if (!part) continue;
      if (part !== '*') { found = found.map((f) => join(f, part)); continue; }
      found = found.flatMap((f) => lsdir(f).filter((e) => e.isDirectory()).map((e) => e.name).sort().slice(0, MAX_ENTRIES).map((n) => join(f, n)));
    }
    return found;
  };
  const caches = { report: new Map(), nightly: new Map(), record: new Map(), joblog: new Map() };
  let index = null; let scanning = null;

  // ---- the index: every source, merged (3.4), starters and tickets filled in (D9)
  async function scan() {
    const ctx = { cfg, now, tilde, expand, caches, procRoot, statFile, skipped: 0 };
    const replays = await replayRuns(ctx);
    ctx.runningShas = new Set(replays.filter((r) => r.record.state === 'running' && r.record.sha).map((r) => r.record.sha));
    const nightlies = await nightlyRuns(ctx);
    const records = recordRuns(ctx);
    // An open window reaches now only while the run lives; a dead one ends at its last known step.
    const end = (r) => (r.endedAt ? Date.parse(r.endedAt) : LIVE.has(r.state) ? now()
      : Math.max(Date.parse(r.startedAt), ...r.jobs.flatMap((j) => j.steps.map((s) => (s.startedAt ? Date.parse(s.startedAt) : 0)))));
    const within = (r, outer, slackMs = 0) => Date.parse(r.startedAt) >= Date.parse(outer.startedAt) - slackMs && Date.parse(r.startedAt) <= end(outer);
    const kept = [];
    for (const rec of records) {
      const r = rec.record;
      // A wrapped `pnpm ci:replay` (or dev-nightly) and the report it wrote are one row: the report's jobs and logs,
      // the wrapper's starter and command. A nightly file name has minutes only, hence 60 s of slack.
      const twin = r.kind === 'replay' ? replays.find((x) => !x.merged && x.record.sha && x.record.sha === r.sha && within(x.record, r))
        : r.kind === 'nightly' ? nightlies.find((x) => !x.merged && (!x.record.sha || !r.sha || x.record.sha === r.sha) && within(x.record, r, 60_000)) : null;
      if (twin) { twin.merged = true; twin.record.starter = r.starter; twin.record.command = r.command; continue; }
      kept.push(rec);
    }
    for (const x of replays) {
      if (x.merged) continue;
      if (nightlies.some((n) => n.record.sha && n.record.sha === x.record.sha && within(x.record, n.record)))
        x.record.starter = { via: 'cron', user: null, session: null, agent: 'dev-nightly', ticket: null };
    }
    let board = []; try { board = (await tickets()) ?? []; } catch { board = []; }
    const byId = new Map();
    for (const e of [...replays, ...nightlies, ...kept]) {
      if (byId.has(e.record.id)) { ctx.skipped += 1; continue; }
      const r = e.record;
      if (!r.starter.ticket && r.branch && Array.isArray(board)) {
        const t = board.find((k) => k && typeof k.branch === 'string' && k.branch === r.branch && TICKET_RE.test(k.key));
        if (t) r.starter.ticket = t.key;
      }
      r.ticketKey = r.starter.ticket ?? null;
      hideKeys(e);
      // B4: a session id is shown short (8 characters, enough to tell sessions apart), never whole.
      if (typeof r.starter.session === 'string') r.starter.session = r.starter.session.slice(0, 8);
      scrubRecord(r); // B1: free text (command, names, note, why) is filtered once, at index time, for every answer
      // The server user's home is not shown (no absolute path of this machine leaves the server).
      if (typeof r.cwd === 'string' && (r.cwd === home || r.cwd.startsWith(home + sep))) r.cwd = `~${r.cwd.slice(home.length)}`;
      else if (typeof r.cwd === 'string' && r.cwd.startsWith('/')) r.cwd = basename(r.cwd) || null; // elsewhere: its last folder name only (A18)
      byId.set(r.id, e);
    }
    return { at: now(), byId, skipped: ctx.skipped };
  }
  async function current() {
    const t = now();
    if (index && t >= index.at && t - index.at < Number(cfg.rescanMs)) return index;
    if (!scanning) scanning = scan().then((x) => { index = x; return x; }).finally(() => { scanning = null; });
    return scanning;
  }

  // B4: a job key made from a job name that holds a secret would carry it into every answer (keys, stages, the
  // download's file name): such a key is rebuilt from the filtered name. The log's file name on disk is kept apart in
  // entry.logs (the record's own `log` field is filtered for the answers like any other text).
  function hideKeys(entry) {
    entry.logs = new Map(); const used = new Set();
    for (const j of entry.record.jobs) {
      const words = (s) => s.replace(/[-.]+/g, ' '); // N4: `_` stays, it is part of token shapes (ghp_, API_KEY)
      let key = j.key;
      const fromName = key === jobKey(j.name) && redactText(j.name) !== j.name; // e.g. a replay job `deploy ghp_…`
      if (fromName || redactText(key) !== key || redactText(words(key)) !== words(key)) key = jobKey(redactText(j.name)) ?? 'job';
      const base = key; for (let n = 2; used.has(key); n += 1) key = `${base}-${n}`;
      used.add(key);
      entry.logs.set(key, j.log);
      // log in an answer is a label; the file name on disk lives in entry.logs and never leaves the server
      if (typeof j.log === 'string') j.log = `${key}.log`;
      j.key = key;
    }
  }
  const diskLog = (entry, job) => entry.logs.get(job.key);
  const logPath = (entry, job) => { const f = diskLog(entry, job); return typeof f === 'string' && f && !/[/\\\0]/.test(f) && f !== '.' && f !== '..' ? join(entry.folder, f) : null; };
  // Seconds of what still runs are worked out at answer time (plan 3.1), on a copy so the index stays as scanned.
  function live(entry) {
    const e = entry;
    const t = now(); const r = structuredClone(entry.record);
    r.seconds = LIVE.has(r.state) ? Math.max(0, (t - Date.parse(r.startedAt)) / 1000)
      : r.endedAt ? Math.max(0, (Date.parse(r.endedAt) - Date.parse(r.startedAt)) / 1000) : null;
    r.approx = r.jobs.some((j) => j.approx && LIVE.has(j.state));
    for (const j of r.jobs) {
      if (LIVE.has(j.state) && j.startedAt) j.seconds = Math.max(0, (t - Date.parse(j.startedAt)) / 1000);
      let clock = j.startedAt ? Date.parse(j.startedAt) : null;
      for (const s of j.steps) {
        if (s.state === 'running' && clock !== null) s.seconds = Math.max(0, (t - (s.startedAt ? Date.parse(s.startedAt) : clock)) / 1000);
        if (clock !== null) clock += (s.seconds ?? 0) * 1000;
      }
      const p = logPath(entry, j); j.logSize = null;
      if (p && e.pin && !e.light) { try { const st = lstatSync(p); j.logSize = st.isFile() ? st.size : null; } catch { j.logSize = null; } }
    }
    return r;
  }

  // A job's log, opened for reading only after the section 7 checks: the path comes from the index, never from the
  // request; the run folder must still be the very folder pinned at scan (same dev:ino and realpath, not a symlink,
  // inside its root); the log must be a regular file (lstat, no symlink, no fifo) directly in it. lstat before and
  // after the open and the fd's own fstat must agree, so a folder or file swapped between check and open is refused.
  function openChecked(entry, job) {
    const p = logPath(entry, job); const pin = entry.pin; if (!p || !pin) return null;
    const same = (a, b) => a.dev === b.dev && a.ino === b.ino;
    const folderNow = () => { const st = pin.isRoot ? statSync(entry.folder) : lstatSync(entry.folder); return st.isDirectory() && same(st, pin) && realpathSync(entry.folder) === pin.real; };
    let fd = null;
    try {
      if (!folderNow() || !inside(pin.real, pin.rootReal)) return null;
      if (entry.source === 'nightly' && !NIGHTLY_FILE.test(basename(p))) return null;
      const before = lstatSync(p); if (!before.isFile()) return null;
      if (dirname(realpathSync(p)) !== pin.real) return null;
      fd = openSync(p, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      const fst = fstatSync(fd); const after = lstatSync(p);
      if (fst.isFile() && after.isFile() && same(fst, before) && same(after, before) && folderNow()) return { fd, size: fst.size };
      closeSync(fd); return null;
    } catch {
      if (fd !== null) try { closeSync(fd); } catch { /* closed already */ }
      return null;
    }
  }

  return {
    config: cfg, now,
    async list() { const x = await current(); return { runs: [...x.byId.values()].map(live), skipped: x.skipped }; },
    async get(id) {
      if (typeof id !== 'string' || !ID_RE.test(id)) return null;
      const e = (await current()).byId.get(id); return e ? live(e) : null;
    },
    // { fd, size, running, key, name } of one job's log, or null (unknown id or key, no file, a check failed). The caller closes fd.
    async openLog(id, key) {
      if (typeof id !== 'string' || !ID_RE.test(id) || typeof key !== 'string' || !KEY_RE.test(key)) return null;
      const e = (await current()).byId.get(id); const job = e?.record.jobs.find((j) => j.key === key);
      if (!job || job.expected) return null;
      const h = openChecked(e, job); if (!h) return null;
      return { ...h, key, name: job.name, running: LIVE.has(job.state) };
    },
    // The keys of a run's jobs that have a log, in run order (the all-jobs download); null for an unknown id.
    async jobKeys(id) {
      if (typeof id !== 'string' || !ID_RE.test(id)) return null;
      const e = (await current()).byId.get(id); return e ? e.record.jobs.filter((j) => !j.expected && j.log).map((j) => j.key) : null;
    },
    load() { return { load: loadavg().map((v) => Math.round(v * 100) / 100), threads: threads(), loadLimit: Number(cfg.loadLimit) }; },
  };
}

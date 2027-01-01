// Delta 2026-12-29 (T-0329): the GitHub Actions runs of the CI tab: when to ask, how often, and what is kept.
// Read only. Every call goes out through the runner of the Branches reader and an argument builder that knows GET paths
// only (src/branch-read.mjs), so nothing here can start, repeat or stop a run. There is no timer: work starts when a
// route calls watch(), get() or openLog(), so nobody watching = no call.
// The limit: at most `perHour` (300) counted calls in any 60 minutes; none under 1000 calls left on the login.
// Kept over a restart in <dataDir>/ci-github.json: the list rows, cleaned, and the times of the calls of the last hour.
// Jobs and logs stay in memory.
import { createHash } from 'node:crypto';
import { renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as rd from './branch-read.mjs';
import { masked } from './branches-api.mjs';
import { readSmall } from './ci-files.mjs';
import { redactText } from './ci-redact.mjs';
import { LIVE } from './ci-schema.mjs';
import { flowOf, ghId, linkOf, parseGhId, projectPart, stateOfGh, viewGithub, workflowNames } from './ci-view.mjs';

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const FLOOR = 1000, SLOW = 2000, LIMIT_MS = 5 * MIN; // calls left on the login: stop, slow down; how long that number is believed
const WAIT_MS = [2, 4, 8, 10].map((n) => n * MIN); // after a failed read
const LIST_HOLD = 130 / 300, SLOW_USE = 240 / 300, LOGS_HOUR = 30; // of the hour: kept back for the list, slow after, logs
const KINDS = ['list', 'detail', 'log']; // of a counted call
const PAGES = 5, MAX_ROWS = 600, MAX_FILE = 2 * 1024 * 1024, RUNS_KEPT = 200, LOG_KEPT_MS = 10 * MIN, LINES = 2000;
const FIRST_WAIT_MS = 8000, AGAIN_WAIT_MS = 2000; // how long an answer waits for the jobs: not known yet, known but old
const waitOf = (fails) => WAIT_MS[Math.min(fails, WAIT_MS.length) - 1];
const isoOf = (ms) => (Number.isFinite(ms) ? new Date(ms).toISOString() : null);
const hash = (slug) => createHash('sha1').update(slug).digest('hex');
const ended = (row) => row.status === 'completed' && row.conclusion !== null;

// Long work is cut in turns, so no other caller of the desk waits for it. onStep(ms) hears how long each turn was.
export function turns(onStep = null, maxMs = 20) {
  let t = performance.now();
  const turn = async () => { onStep?.(performance.now() - t); await new Promise((r) => { setImmediate(r); }); t = performance.now(); };
  return { turn, due: () => performance.now() - t > maxMs };
}

// Text of GitHub is free text of anybody: tokens, folders of a machine and e-mail addresses go before it is kept.
const clean = (v, max, key = '') => (v === null ? null
  : masked(redactText(v.replace(/\s+/g, ' ')), true, key).trim().slice(0, max) || null);
const cleanRow = (r, slug) => ({ ...r, workflow: clean(r.workflow, 100), file: clean(r.file, 100), title: clean(r.title, 300), branch: clean(r.branch, 300, 'branch'),
  actor: clean(r.actor, 100), event: /^[a-z_]{1,40}$/.test(r.event ?? '') ? r.event : null, url: linkOf(r.url, slug) });
const cleanJob = (j, slug) => ({ ...j, name: clean(j.name, 300) ?? `job ${j.id}`, url: linkOf(j.url, slug),
  steps: j.steps.map((s) => ({ ...s, name: clean(s.name, 500) ?? `step ${s.number}` })) });
const pageOf = (slug, id) => `https://github.com/${slug}/actions/runs/${id}`;

// The log of a job as bytes, each line without its time, and the part of each step: Map(step number -> [from, to]).
// A line belongs to the last step that had started by then. parts is null when that does not add up: a step that starts
// before the one in front of it, one part only for several steps, or a private key that would be cut in two.
const STAMP = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{1,9}Z) ?/;
export async function prepareLog(text, steps, { onStep = null } = {}) {
  const ran = steps.filter((s) => s.startedAt && s.conclusion !== 'skipped').map((s) => ({ n: s.number, at: Date.parse(s.startedAt) }));
  let whole = !ran.length || ran.some((s, i) => i > 0 && s.at < ran[i - 1].at);
  const t = turns(onStep), bufs = [], from = [0]; let bytes = 0, part = '', cur = 0, inKey = false;
  const flush = () => { if (part) { const b = Buffer.from(part); bufs.push(b); bytes += b.length; part = ''; } };
  for (let pos = text.charCodeAt(0) === 0xfeff ? 1 : 0; pos < text.length;) {
    for (let n = 0; n < LINES && pos < text.length; n += 1) {
      const nl = text.indexOf('\n', pos), end = nl < 0 ? text.length : nl + 1, m = STAMP.exec(text.slice(pos, Math.min(end, pos + 40)));
      const at = m ? Date.parse(m[1]) : NaN; let next = cur;
      while (next + 1 < ran.length && ran[next + 1].at <= at) next += 1;
      if (next !== cur) { flush(); if (inKey) whole = true; while (cur < next) { cur += 1; from[cur] = bytes; } }
      const line = text.slice(pos + (m ? m[0].length : 0), end); part += line; pos = end;
      if (line.includes('PRIVATE KEY-----')) inKey = line.lastIndexOf('-----BEGIN ') > line.lastIndexOf('-----END ');
    }
    flush(); await t.turn();
  }
  const parts = new Map(ran.map((s, i) => [s.n, [from[i] ?? bytes, from[i + 1] ?? bytes]]));
  if (ran.length > 1 && [...parts.values()].filter(([a, b]) => b > a).length < 2) whole = true;
  const buf = Buffer.concat(bufs, bytes); await t.turn();
  return { buf, parts: whole ? null : parts };
}

export function openCiGithub({ hub = () => null, config = {}, dataDir = null, now = Date.now, ticketOf = () => null, onStep = null } = {}) {
  const c = config.github ?? {}, num = (v, d) => (Number(v) > 0 ? Number(v) : d);
  const perHour = Math.floor(num(c.perHour, 300)), everyMs = num(c.everyMs, 2 * MIN), slowMs = num(c.slowMs, 5 * MIN), jobsMs = num(c.jobsMs, 30_000);
  const logsMax = num(c.logs, 8), logBytes = num(c.logBytes, 8 * 1024 * 1024), days = num(config.days, 14);
  const file = dataDir ? join(dataDir, 'ci-github.json') : null;
  let over = false, shut = false; // 2027-01-01 (T-0425): stop() was called: no new call; its work in flight is done: no write
  let tools = null, opened = false, opening = null, projects = [], saved = '', roundAt = null, busy = null, busyLimit = null;
  const done = Promise.resolve();
  let limit = { left: null, resetAt: null, at: null, fails: 0, why: null }, used = []; // used = [{ at, kind }] of the last hour
  const older = new Map(), jobs = new Map(), failed = new Map(), logs = new Map(), asking = new Map(); // by run and attempt; logs by job
  const said = new Map(), tell = (what, why) => { if (said.get(what) !== why) { said.set(what, why); if (why) console.error(`ci: github ${what}: ${why}`); } };

  // ---- the projects and the kept rows, looked up the first time a route needs them: every route waits for open()
  const ready = () => opened && projects.length > 0;
  function open() {
    if (opened || over) return done;
    opening ??= (async () => { if (setUp()) { await load(); opened = true; } })().catch((e) => tell('open', word(e))).finally(() => { opening = null; });
    return opening;
  }
  function setUp() {
    let h = null; try { h = hub(); } catch { return false; }
    if (!h) return false; projects = [];
    tools = h; const parts = new Set();
    for (const r of h.repos ?? []) {
      if (!r.github) continue;
      const part = projectPart(r.name); if (parts.has(part)) { tell(part, 'two projects with one short name, the second is off'); continue; }
      parts.add(part);
      projects.push({ name: r.name, part, slug: r.github, at: { run: h.run, dir: r.dir, env: r.env ?? h.env }, rows: new Map(), page: new Set(), readAt: null, askedAt: 0,
        fails: 0, waitUntil: 0, why: null, filled: false, next: null, names: null });
    }
    return true;
  }
  // A full file takes over 100 ms, so it is checked in turns.
  async function load() {
    const t = turns(onStep); let all; try { all = JSON.parse(readSmall(file, MAX_FILE).toString('utf8')); } catch { return; }
    if (all?.v !== 1 || !all.projects || typeof all.projects !== 'object') return;
    const old = now() - HOUR; // the hour goes on over a restart
    used = KINDS.flatMap((kind) => (Array.isArray(all.calls?.[kind]) ? all.calls[kind] : []).filter((at) => Number.isFinite(at) && at > old && at <= now())
      .map((at) => ({ at, kind }))).sort((a, b) => a.at - b.at);
    for (const p of projects) {
      const x = Object.hasOwn(all.projects, p.name) ? all.projects[p.name] : null; if (x?.of !== hash(p.slug) || !Array.isArray(x.rows)) continue;
      p.filled = x.filled === true; p.readAt = Number.isFinite(x.readAt) && x.readAt > 0 && x.readAt <= now() ? x.readAt : null;
      for (const k of x.rows.slice(0, MAX_ROWS)) {
        if (t.due()) await t.turn();
        const row = rd.ciRunRow(k && { ...k, name: k.workflow, path: k.file, workflowId: k.flow, url: k.link === true ? pageOf(p.slug, k.id) : null });
        if (row && [row.startedAt, row.createdAt].every((v) => Date.parse(v) <= now())) p.rows.set(row.id, cleanRow(row, p.slug));
      }
      if ([...p.rows.values()].some((r) => flowOf(r) === null)) p.filled = false; // a file of the version before: read every page once more
      trim(p);
    }
  }
  function save() {
    if (!file || shut) return;
    usedNow(); const calls = Object.fromEntries(KINDS.map((k) => [k, used.filter((x) => x.kind === k).map((x) => x.at)]));
    const pack = (max) => JSON.stringify({ v: 1, calls, projects: Object.fromEntries(projects.map((p) => [p.name, { of: hash(p.slug), readAt: p.readAt, filled: p.filled,
      rows: newest(p).slice(0, max).map(({ url, ...r }) => ({ ...r, link: url === pageOf(p.slug, r.id) })) }])) });
    let max = MAX_ROWS, body = pack(max); while (Buffer.byteLength(body) > MAX_FILE && max > 1) body = pack(max = Math.floor(max * 0.7));
    if (body === saved) return;
    try { 
      const tmp = `${file}.tmp`; rmSync(tmp, { force: true }); writeFileSync(tmp, body, { mode: 0o600 }); renameSync(tmp, file); saved = body; tell('kept file', null);
    } catch (e) { tell('kept file', `not written, ${e.code ?? 'error'}`); }
  }

  // ---- the rows
  const newest = (p) => [...p.rows.values()].sort((a, b) => (a.startedAt < b.startedAt ? 1 : a.startedAt > b.startedAt ? -1 : b.id - a.id));
  // A run that still goes on by an old answer, is not on the newest page any more and began over a day ago: nobody knows.
  function stateNow(p, row) {
    const s = stateOfGh(row.status, row.conclusion);
    return LIVE.has(s) && !p.page.has(row.id) && now() - Date.parse(row.startedAt) > DAY ? 'unknown' : s;
  }
  function trim(p) {
    p.names = null;
    const old = now() - days * DAY;
    for (const [id, r] of p.rows) if (Date.parse(r.startedAt) < old && !LIVE.has(stateNow(p, r))) p.rows.delete(id);
    if (p.rows.size > MAX_ROWS) for (const r of newest(p).slice(MAX_ROWS)) p.rows.delete(r.id);
  }
  const keyOf = (p, id, attempt) => `${p.part}/${id}/${attempt}`;
  const put = (map, key, v, max) => { map.delete(key); map.set(key, v); while (map.size > max) map.delete(map.keys().next().value); };
  function merge(p, row) {
    const had = p.rows.get(row.id);
    if (had && (row.attempt < had.attempt || (row.attempt === had.attempt && ended(had) && flowOf(had) !== null))) return; // an ended attempt never changes
    if (had && row.attempt > had.attempt && ended(had)) put(older, keyOf(p, had.id, had.attempt), had, RUNS_KEPT);
    p.rows.set(row.id, cleanRow(row, p.slug)); p.names = null;
  }
  const viewed = (p, row, top = row) => {
    const key = keyOf(p, row.id, row.attempt), got = jobs.get(key); let pr = null; try { pr = tools.prOf?.(p.name, row.branch, row.sha) ?? null; } catch { /* not known */ }
    p.names ??= workflowNames(p.rows.values());
    return viewGithub(row, { project: p.name, workflow: p.names.get(flowOf(row)),
      attempts: top.attempt, now: now(), state: row === top ? stateNow(p, row) : undefined, pr, ticketKey: row.branch ? ticketOf(row.branch) : null,
      jobs: got?.jobs ?? null, total: got?.total ?? null, jobsWhy: got ? null : failed.get(key)?.why ?? null });
  };
  // { p, top, attempt } of an id this store has, or null: an unknown id never asks GitHub.
  function find(id) {
    const f = ready() ? parseGhId(id) : null, p = f && projects.find((x) => x.part === f.project), top = p?.rows.get(f.runId);
    return top && f.attempt <= top.attempt ? { p, top, attempt: f.attempt, key: keyOf(p, top.id, f.attempt) } : null;
  }

  // ---- the limits
  // Calls of the last 60 minutes: all, 'any' = all but the list, or of one kind.
  function usedNow(kind = null) {
    const old = now() - HOUR; if (used[0]?.at <= old) used = used.filter((x) => x.at > old);
    return kind ? used.filter((x) => x.kind !== 'list' && (kind === 'any' || x.kind === kind)).length : used.length;
  }
  const count = (kind) => { used.push({ at: now(), kind }); };
  // Why no call may go out now: limit, hour, the word of the failed question for the limit; null = go.
  const stopped = () => (over ? 'off' : limit.left === null ? limit.why ?? 'limit' : limit.left < FLOOR ? 'limit' : usedNow() >= perHour ? 'hour' : null);
  const slow = () => limit.left < SLOW || usedNow() > perHour * SLOW_USE;
  const limitDue = () => !over && (limit.at === null || now() - limit.at >= (limit.left === null ? waitOf(limit.fails) : LIMIT_MS));
  const word = (e) => (e?.why ? e.why : rd.whyOf(e, 'gh'));
  function askLimit() {
    busyLimit ??= rd.ghRate(projects[0].at, { gh: tools.gh }).then((v) => { limit = { ...v, at: now(), fails: 0, why: null }; },
      (e) => { limit = { left: null, resetAt: null, at: now(), fails: limit.fails + 1, why: word(e) }; }).finally(() => { busyLimit = null; tell('limit', limit.why); });
    return busyLimit;
  }
  function nextAt() {
    const beat = roundAt === null ? now() : roundAt + (slow() ? slowMs : everyMs), why = stopped();
    if (why === 'hour') return Math.max(beat, used[used.length - perHour].at + HOUR);
    if (why) return limit.at === null ? beat : limit.left === null ? limit.at + waitOf(limit.fails) : limit.resetAt > now() ? limit.resetAt : limit.at + LIMIT_MS;
    const waits = projects.map((p) => p.waitUntil); return Math.max(beat, waits.every((w) => w > now()) ? Math.min(...waits) : 0);
  }
  function state() {
    if (!ready()) return { state: 'off' };
    const bad = projects.filter((p) => p.why), times = (bad.length ? bad : projects).map((p) => p.readAt).filter(Boolean), why = stopped();
    const first = limit.at === null || (busy !== null && projects.some((p) => p.readAt === null && !p.why));
    return { state: first ? 'reading' : why ? 'paused' : bad.length ? 'failed' : slow() ? 'slow' : 'ok', readAt: times.length ? isoOf(Math.min(...times)) : null,
      why: first ? null : why ?? bad[0]?.why ?? null, left: limit.left, used: usedNow(), perHour, next: first ? null : isoOf(nextAt()) };
  }

  // ---- the list: one round for every viewer
  async function readPage(p, page) {
    if (stopped()) return false;
    count('list'); p.askedAt = now();
    try {
      const got = await rd.ghRunsPage(p.at, { gh: tools.gh, github: p.slug, page });
      if (got.skipped) tell(`${p.part} rows left out`, String(got.skipped));
      const oldest = got.rows.reduce((m, r) => Math.min(m, Date.parse(r.createdAt)), Infinity), last = !got.full || oldest < now() - days * DAY;
      if (page === 1) {
        p.page = new Set(got.rows.map((r) => r.id));
        if (last) { p.filled = true; p.next = null; } else if (!p.filled || !got.rows.some((r) => p.rows.has(r.id))) { p.filled = false; p.next ??= 2; } // a gap since the last look is filled again
      } else if (last || page >= PAGES) { p.filled = true; p.next = null; } else p.next = page + 1;
      for (const r of got.rows) merge(p, r);
      p.readAt = now(); p.fails = 0; p.why = null; p.waitUntil = 0;
    } catch (e) { p.fails += 1; p.why = word(e); p.waitUntil = now() + waitOf(p.fails); }
    tell(p.part, p.why); return p.why === null;
  }
  async function round() {
    if (limitDue()) await askLimit();
    if (!stopped()) for (const p of projects.toSorted((a, b) => a.askedAt - b.askedAt)) {
      if (now() < p.waitUntil) continue;
      const page = p.filled ? null : p.next; // known before this round: the first look takes one page of each project
      if (await readPage(p, 1) && page && !p.filled) await readPage(p, page);
      trim(p);
    }
    save();
  }
  function watch() {
    if (over) return done;
    try {
      dropLogs(); if (!opened) return open().then(() => (opened ? watch() : undefined));
      if (!ready()) return done;
      if (busy) return busy; // ten viewers cost what one costs
      if (roundAt !== null) {
        const noLimit = limit.left === null || limit.left < FLOOR;
        if (noLimit ? !limitDue() : now() - roundAt < (slow() ? slowMs : everyMs) || usedNow() >= perHour) return done;
      }
      roundAt = now(); busy = round().catch((e) => tell('round', word(e))).finally(() => { busy = null; }); return busy;
    } catch { return done; }
  }

  // ---- one run: its jobs, and the facts of an older attempt. One call at a time, beside the list; logs have their own line.
  const line = { detail: done, log: done };
  const inLine = (kind, fn) => { const p = line[kind].then(fn); line[kind] = p.catch(() => {}); return p; };
  function mayCall(kind) {
    const why = stopped() ?? (usedNow('any') >= perHour - Math.round(perHour * LIST_HOLD) || (kind === 'log' && usedNow('log') >= LOGS_HOUR) ? 'hour' : null);
    if (why) throw Object.assign(new Error(why), { why });
    count(kind);
  }
  const rowAt = ({ p, top, attempt, key }) => (attempt === top.attempt ? p.rows.get(top.id) ?? top : older.get(key) ?? null);
  // The read that is due for this run now, or null. A finished run is asked once.
  function detail(at) {
    const { p, top, attempt, key } = at; if (asking.has(key)) return asking.get(key);
    const had = jobs.get(key), gap = slow() ? 2 * jobsMs : jobsMs, bad = failed.get(key);
    if (had?.final || (had && now() - had.at < gap) || (bad && now() - bad.at < gap)) return null;
    const read = inLine('detail', async () => {
      if (limitDue()) await askLimit();
      const ask = { gh: tools.gh, github: p.slug, id: top.id, attempt };
      if (!rowAt(at)) { mayCall('detail'); put(older, key, cleanRow(await rd.ghRunAttempt(p.at, ask), p.slug), RUNS_KEPT); }
      const final = ended(rowAt(at)), since = now(); mayCall('detail'); const got = await rd.ghRunJobs(p.at, ask);
      put(jobs, key, { at: since, final, total: got.total, jobs: got.jobs.map((j) => cleanJob(j, p.slug)) }, RUNS_KEPT); failed.delete(key);
    }).catch((e) => { put(failed, key, { at: now(), why: word(e) }, RUNS_KEPT); }).finally(() => { asking.delete(key); save(); });
    asking.set(key, read); return read;
  }
  const atMost = async (promise, ms) => { let timer; await Promise.race([promise, new Promise((r) => { timer = setTimeout(r, ms); })]); clearTimeout(timer); };
  async function get(id, { mayAsk = false } = {}) {
    await open(); const at = find(id); if (!at) return null;
    const read = mayAsk ? detail(at) : null; if (read) await atMost(read, jobs.has(at.key) ? AGAIN_WAIT_MS : FIRST_WAIT_MS);
    const top = at.p.rows.get(at.top.id) ?? at.top, row = rowAt(at);
    if (row) return viewed(at.p, row, at.attempt === top.attempt ? row : top);
    const nothing = { status: null, conclusion: null, startedAt: null, updatedAt: null, actor: null }; // an older attempt that was not read
    return viewed(at.p, { ...top, ...nothing, attempt: at.attempt }, top);
  }

  // ---- the log of one ended job, in memory only
  function dropLogs() { for (const [k, x] of logs) if (now() - x.at > LOG_KEPT_MS) logs.delete(k); }
  const refuse = (status, error, message) => ({ refuse: { status, body: { error, message } } });
  function refusal(why) {
    if (why === 'too_big') return refuse(413, 'too_big', `the log is over ${logBytes} bytes; open it on GitHub`);
    if (why === 'hour' || why === 'limit') return refuse(429, 'budget', 'GitHub: no calls left for logs now; try again later or open it on GitHub');
    return refuse(502, 'not_read', `GitHub did not give the log: ${why}`);
  }
  function readLog(p, job, key) {
    if (asking.has(key)) return asking.get(key);
    const read = inLine('log', async () => {
      if (limitDue()) await askLimit();
      mayCall('log'); const text = await rd.ghJobLog(p.at, { gh: tools.gh, github: p.slug, job: job.id, maxBytes: logBytes });
      put(logs, key, { ...await prepareLog(text, job.steps, { onStep }), at: now() }, logsMax); failed.delete(key);
    }).catch((e) => { put(failed, key, { at: now(), why: word(e) }, RUNS_KEPT); }).finally(() => { asking.delete(key); save(); });
    asking.set(key, read); return read;
  }
  // step = the number of a step, or null for the whole log.
  async function openLog(id, jobKey, step = null) {
    await open();
    const at = find(id), number = Number(/^j(\d{1,15})$/.exec(jobKey ?? '')?.[1]); if (!at || !number) return null;
    dropLogs(); await detail(at);
    const got = jobs.get(at.key); if (!got) return refusal(failed.get(at.key)?.why ?? 'failed');
    const job = got.jobs.find((j) => j.id === number); if (job?.status !== 'completed' || job.conclusion === 'skipped') return null;
    if (step !== null && !job.steps.some((s) => s.number === step)) return null;
    const key = `${at.p.part}/log/${number}`, bad = failed.get(key);
    if (!logs.has(key)) { if (bad && (bad.why === 'too_big' || now() - bad.at < jobsMs)) return refusal(bad.why); await readLog(at.p, job, key); }
    const log = logs.get(key); if (!log) return refusal(failed.get(key)?.why ?? 'failed');
    put(logs, key, { ...log, at: now() }, logsMax);
    const cut = step !== null && log.parts !== null, [from, to] = cut ? log.parts.get(step) ?? [0, 0] : [0, log.buf.length];
    return { size: to - from, read: (a, b) => log.buf.subarray(from + a, Math.min(from + b, to)), key: jobKey, name: job.name, running: false, step: cut ? step : null };
  }

  // The calls of the hour are kept before the end, so the next start counts on.
  async function stop() { over = true; await Promise.allSettled([opening, busy, busyLimit, ...asking.values()]); shut = true; logs.clear(); }

  return {
    open, watch, state, get, openLog, stop,
    rows: () => (ready() ? projects.flatMap((p) => [...p.rows.values()].map((r) => viewed(p, r))) : []),
    attemptIds: (id) => { const at = find(id); return at ? Array.from({ length: at.top.attempt }, (_, i) => ghId(at.p.name, at.top.id, i + 1)) : []; },
    bySha(sha) {
      const all = sha && ready() ? projects.flatMap((p) => [...p.rows.values()].filter((r) => r.sha === sha).map((r) => [p, r])) : [];
      const [p, row] = all.sort((a, b) => (a[1].startedAt < b[1].startedAt ? 1 : -1))[0] ?? []; return row ? viewed(p, row) : null;
    },
  };
}

// GET /api/system (T-0122): this machine's last sample plus every inbox machine's, cleaned. Rules for the numbers live in system.mjs.
// Δ 2026-12-13 (T-0122): new file; the System tab reads this every refreshMs.
// Δ 2026-12-14 (T-0134): view() also carries now (for "N s ago") and procN (rows the page shows); config.system.procN 1..25.
// Δ 2026-12-21 (T-0158): owner "refresh rate should be 10s only when someone is watching the page": no timer and no boot
// sample; a viewer call (watch) samples when the cache is older than refreshMs and touches <inbox>/watching so the Mac
// sends its <machine>.sys; ?peek=1 reads the cache only. Rows carry state, local, seenAt, ceiling; the answer carries pending.
// Δ 2026-12-21 (T-0158 fix r1): cache age from sample START (a 10 s poll got a fresh sample only every 20 s); the watch window
// (C1) = max(30, ceil(2*refreshMs/1000)+5) s, written into <inbox>/watching for the Mac; a newer .json system block beats a
// left-over .sys (C2); account rows of an old .sys keep their numbers and carry stale true (C3).
// Δ 2026-12-21 (T-0171, owner: "use public ip only for qserver information transmission ... check and send at lower frequency
// lets say 1 min with manual refresh option on dev desk"): refresh(machine) = POST /api/system/refresh. The local name takes a
// forced sample; an inbox machine gets the stamp <inbox>/refresh-<machine> (one integer line, ms), which the Mac reads on its
// next check. Its row carries refresh { askedAt, pending, timedOut } until the numbers file answers. sysStaleMs 150000.
import { readdirSync, readFileSync, statSync, writeFileSync, utimesSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import os from 'node:os';
import { DeskError, MOVES } from './store.mjs';
import { NOT_MACHINES } from './collector.mjs'; // Δ 2026-12-22 (T-0205): reports.json is not a machine
import { createSampler, cleanSystem } from './system.mjs';
import { cleanAccounts } from './claude-usage-read.mjs';

// C1: seconds a viewer call keeps the watch open. A gap over it starts a new watch; the Mac reads it from <inbox>/watching.
export const watchWindowS = (refreshMs) => Math.max(30, Math.ceil((2 * refreshMs) / 1000) + 5);
const slackOf = (ms) => Math.min(1000, ms / 10); // a poll that lands a little early still counts as a new period
const TOUCH_MS = 5000; // the watching flag is touched at most this often
const PENDING_MS = 10000; // pending counts are read at most this often
const NAME_RE = /^([a-z0-9-]{1,20})\.(json|sys)$/;
const MACHINE_RE = /^[a-z0-9-]{1,20}$/;
const FORCE_REUSE_MS = 2000; // Δ 2026-12-21 (T-0171): a forced local sample that started this recently is reused
const STAMP_KEEP_MS = 5000; // Δ 2026-12-21 (T-0171): a refresh stamp this young is kept, not rewritten
const STAMP_RE = /^(\d{1,16})\s*$/; // Δ 2026-12-21 (T-0171): stamp content = digits only; anything else = no stamp
const EMPTY_PENDING = () => ({ total: 0, ci: null, tickets: [], ticketN: 0 });

// Δ 2026-12-21 (T-0158): the Pending strip = CI runs queued + open tickets whose blocker text names load.
// Text heuristic: /\bload\b/i on fields.blocker (free-form in store.mjs). Open = the status still has a move (MOVES).
export function createPending({ ci = null, tickets = null, now = Date.now, everyMs = PENDING_MS } = {}) {
  let last = EMPTY_PENDING(), at = null, inFlight = null;
  async function read() {
    let ciPart = null;
    if (ci) { try { const runs = (await ci.list())?.runs ?? []; ciPart = { queued: runs.filter((r) => r?.state === 'queued').length }; } catch { ciPart = null; } }
    let hits = [];
    if (tickets) {
      try {
        hits = (tickets() ?? []).filter((t) => (MOVES[t?.status]?.length ?? 0) > 0 && typeof t?.fields?.blocker === 'string' && /\bload\b/i.test(t.fields.blocker))
          .map((t) => ({ key: String(t.key), name: String(t.name ?? '').slice(0, 120) }));
      } catch { hits = []; }
    }
    last = { total: (ciPart?.queued ?? 0) + hits.length, ci: ciPart, tickets: hits.slice(0, 20), ticketN: hits.length };
    return last;
  }
  return {
    view: () => last,
    async refresh() {
      if (at !== null && now() - at < everyMs - slackOf(everyMs)) return last;
      if (!inFlight) { const t0 = now(); inFlight = read().finally(() => { at = t0; inFlight = null; }); } // stamp at read start
      return inFlight;
    },
  };
}

export function openSystem({ config = {}, inboxDir = null, sampler = null, now = Date.now, setTimer = setInterval, clearTimer = clearInterval, hostname = os.hostname, readFile = (p) => readFileSync(p, 'utf8'),
  stat = (p) => statSync(p), touch = null, pending = null, makeSampler = createSampler } = {}) { // Δ 2026-12-21 (T-0171): makeSampler
  void setTimer; void clearTimer; // Δ 2026-12-21 (T-0158): kept in the signature for old callers; no timer is set any more
  const c = config.system ?? {};
  const refreshMs = Math.max(2000, Number(c.refreshMs) > 0 ? Number(c.refreshMs) : 30000);
  const topN = Math.min(50, Math.max(1, Number.isFinite(Number(c.topN)) && Number(c.topN) > 0 ? Math.floor(Number(c.topN)) : 10));
  const pn = Math.floor(Number(c.procN)); // Δ 2026-12-14 (T-0134): rows in the process table, 1..25, default 25
  const procN = pn >= 1 && pn <= 25 ? pn : 25;
  const staleMs = Number(c.staleMs) > 0 ? Number(c.staleMs) : 90000;
  const windowS = watchWindowS(refreshMs), windowMs = windowS * 1000; // C1
  // Δ 2026-12-21 (T-0158): age limit of <machine>.sys; fix r1 (C1): never under the watch window
  // Δ 2026-12-21 (T-0171, owner: "send at lower frequency lets say 1 min"): fallback 150000 (was 30000), so a 60 s push stays live
  const sysStaleMs = Math.max(Number(c.sysStaleMs) > 0 ? Number(c.sysStaleMs) : 150000, windowMs);
  const waitWindowMs = Math.min(sysStaleMs, 30000); // Δ 2026-12-21 (T-0171): rule 3 (bare "waiting for numbers") ends by 30 s
  // Δ 2026-12-21 (T-0171, owner: "manual refresh option on dev desk"): a refresh ask is pending this long, then timed out
  const refreshWaitMs = Math.max(15000, Number(c.refreshWaitMs) > 0 ? Number(c.refreshWaitMs) : 45000);
  const refreshKeepMs = Math.max(sysStaleMs, refreshWaitMs + 60000); // A4: after this the row drops the refresh key. Δ 2026-12-22 (T-0171 review r2): "no answer" shows for 60 s at least
  // Δ 2026-12-21 (T-0158): system.loadLimit, else ci.loadLimit, else 18 (the CI default, ci.mjs CI_DEFAULTS)
  const loadLimit = [c.loadLimit, config.ci?.loadLimit].map((v) => (v == null ? NaN : Number(v))).find((v) => Number.isFinite(v) && v > 0) ?? 18;
  const listed = Array.isArray(c.machines) ? new Set(c.machines.filter((m) => typeof m === 'string' && MACHINE_RE.test(m.toLowerCase())).map((m) => m.toLowerCase())) : null; // unset = every inbox machine
  const name = typeof c.name === 'string' && c.name ? c.name : hostname();
  // Δ 2026-12-21 (T-0171, A9): at a 10 s poll a viewer back after 60 s starts a fresh CPU base
  const smp = sampler ?? makeSampler({ topN, procN, maxGapMs: Math.max(60000, 2.5 * refreshMs) });
  const doTouch = touch ?? ((p, t, text) => { writeFileSync(p, text); utimesSync(p, t / 1000, t / 1000); }); // C1: one integer line
  let last = null, sampledAt = null, inFlight = null;
  let watchStart = null, lastViewer = null, touchedAt = null;
  // 2027-01-01 (T-0425): after stop() nobody samples; what was read last is still shown to whoever holds this.
  let ended = false, pendingRead = null;
  let forcedAt = null; // Δ 2026-12-21 (T-0171): start of the last forced local sample
  const stamps = new Map(); // Δ 2026-12-21 (T-0171): stamp path -> { at: mtimeMs, askedAt }; read only when its mtime moves
  const parsed = new Map(); // file path -> { at: mtimeMs, clean, usage }; mac.json can be MBs, so parse only when its mtime moves

  async function sample() {
    const t0 = now(); // fix r1: the cache age counts from the sample start
    try { last = await smp.sample(); } catch { /* keep the earlier sample */ }
    sampledAt = t0; return last;
  }

  function local() {
    const clean = last ? cleanSystem(last, { topN }) : null;
    if (!clean) return { name, at: null, stale: true, noSystem: true, state: 'noSystem', local: true };
    const at = Number.isFinite(last.at) ? last.at : now();
    // Δ 2026-12-21 (T-0158 rework r1): final S1: the desk answers this very call, so its own row is never offline or stale;
    // an old cache (a peek after minutes with no viewer) keeps its numbers and its age (at, seenAt). Remote rows keep staleMs.
    return { name, at, stale: false, ...clean, local: true, state: 'live', seenAt: at, ceiling: loadLimit };
  }

  const statOf = (p) => { try { return stat(p).mtimeMs; } catch { return null; } };
  const readSys = (o) => ({ clean: cleanSystem(o?.system, { topN }), usage: Array.isArray(o?.usage) ? o.usage : [] });
  function cached(p, at, build) { // throws on an unreadable or non-JSON file
    let hit = parsed.get(p);
    if (!hit || hit.at !== at) { hit = { at, ...build(JSON.parse(readFile(p))) }; parsed.set(p, hit); }
    return hit;
  }

  // Δ 2026-12-21 (T-0171): askedAt of <inbox>/refresh-<m>, or null (no file, or not digits only)
  function stampOf(m) {
    const p = join(inboxDir, `refresh-${m}`), at = statOf(p);
    if (at === null) { stamps.delete(p); return null; }
    let hit = stamps.get(p);
    if (!hit || hit.at !== at) {
      let askedAt = null;
      try { const x = STAMP_RE.exec(String(readFile(p))); askedAt = x ? Number(x[1]) : null; } catch { askedAt = null; }
      hit = { at, askedAt }; stamps.set(p, hit);
    }
    return hit.askedAt;
  }

  // Δ 2026-12-21 (T-0171, A2, A4): the refresh key; answeredAt = mtime of the file the numbers come from (.sys, or a .json
  // with a valid system block). Present only while unanswered and inside refreshKeepMs. Not a state: the row keeps its own.
  function refreshKey(m, answeredAt) {
    const askedAt = stampOf(m);
    if (askedAt === null) return null;
    const age = now() - askedAt;
    if ((answeredAt !== null && answeredAt >= askedAt) || age > refreshKeepMs) return null;
    const pending = age <= refreshWaitMs;
    return { askedAt, pending, timedOut: !pending };
  }

  // One inbox machine, first matching rule wins (plan 7.3). W = ms since this watch began (Infinity: no watch).
  function machineRow(m, W) {
    const row = machineRowOf(m, W);
    if (!row) return row;
    const rk = refreshKey(m, row.answeredAt);
    delete row.answeredAt;
    return rk ? { ...row, refresh: rk } : row;
  }

  function machineRowOf(m, W) {
    const jp = join(inboxDir, `${m}.json`), sp = join(inboxDir, `${m}.sys`);
    let jAt = statOf(jp), sAt = statOf(sp); // a missing file is found by stat; readFile is never called for it
    let jClean = null, sys = null;
    if (jAt !== null) { try { jClean = cached(jp, jAt, readSys).clean; } catch { jAt = null; } } // unreadable = as if absent
    if (sAt !== null) { try { sys = cached(sp, sAt, readSys); } catch { sAt = null; } }
    if (jAt === null && sAt === null && !listed?.has(m)) return null;
    const t = now();
    const newest = Math.max(jAt ?? -Infinity, sAt ?? -Infinity);
    const seenAt = Number.isFinite(newest) ? newest : null;
    const answeredAt = Math.max(sAt !== null && sys?.clean ? sAt : -Infinity, jClean ? jAt : -Infinity); // Δ 2026-12-21 (T-0171, A2)
    const ans = Number.isFinite(answeredAt) ? answeredAt : null;
    const withNumbers = (clean, at, state) => ({ name: m, at, stale: state === 'offline', ...clean, local: false, state, seenAt, ceiling: clean.cores, answeredAt: ans });
    const bare = (state) => ({ name: m, at: seenAt, stale: state === 'offline', noSystem: true, local: false, state, seenAt, answeredAt: ans });
    if (jClean && (sAt === null || jAt > sAt)) return withNumbers(jClean, jAt, t - jAt <= staleMs ? 'live' : 'offline'); // 1. old reporter; C2: or a .json newer than a left-over .sys
    if (sAt !== null && sys.clean && t - sAt <= sysStaleMs) return withNumbers(sys.clean, sAt, 'live'); // 2. fresh .sys
    if (W < waitWindowMs && (listed?.has(m) || sAt !== null)) return bare('waiting'); // 3. Δ 2026-12-21 (T-0171): window min(sysStaleMs, 30 s); watch just began, numbers expected
    if (sAt === null && jAt !== null && t - jAt <= staleMs) return bare('noSystem'); // 4. reporting, no numbers
    return sys?.clean ? withNumbers(sys.clean, sAt, 'offline') : bare('offline'); // 5. offline, last .sys numbers kept
  }

  function names() {
    if (!inboxDir) return [];
    let files = []; try { files = readdirSync(inboxDir); } catch { files = []; }
    const out = new Set(listed ?? []);
    for (const f of files) { const x = NAME_RE.exec(f); if (x) out.add(x[1]); }
    return [...out].filter((m) => m !== name.toLowerCase() && !NOT_MACHINES.has(m) && (!listed || listed.has(m))).sort();
  }

  function inbox() {
    if (!inboxDir) return [];
    const W = watchStart === null ? Infinity : now() - watchStart;
    const out = [];
    for (const m of names()) { try { const r = machineRow(m, W); if (r) out.push(r); } catch { /* skipped */ } }
    return out;
  }

  const watchingNow = () => lastViewer !== null && now() - lastViewer <= windowMs;
  const view = () => ({ refreshMs, now: now(), procN, loadLimit, watching: watchingNow(), machines: [local(), ...inbox()], pending: pending ? pending.view() : EMPTY_PENDING() });

  async function watch() {
    if (ended) return view();
    const t = now();
    if (lastViewer === null || t - lastViewer > windowMs) watchStart = t;
    lastViewer = t;
    if (inboxDir && (touchedAt === null || t - touchedAt >= TOUCH_MS)) { try { doTouch(join(inboxDir, 'watching'), t, `${windowS}\n`); touchedAt = t; } catch { /* no flag: the Mac stays quiet */ } }
    if (!last || sampledAt === null || now() - sampledAt >= refreshMs - slackOf(refreshMs)) {
      if (!inFlight) inFlight = sample().finally(() => { inFlight = null; }); // one sample in flight; a second viewer waits on it
      await inFlight;
    }
    if (pending && !ended) { try { await (pendingRead = pending.refresh()); } catch { /* last counts stay */ } }
    return { ...view(), watching: true };
  }

  // Δ 2026-12-21 (T-0171, owner: "manual refresh option on dev desk"): answer = view(). Local name: forced sample (one in flight
  // shared, one started under 2 s ago reused), no stamp. Inbox machine: stamp written aside then renamed, kept when under 5 s old.
  // The stamp path is built only after the name passed MACHINE_RE and names(). Anything else: not_found, nothing written.
  async function refresh(machineName) {
    if (ended) return view();
    if (typeof machineName !== 'string' || machineName.length < 1) throw new DeskError('not_found', 'no such machine');
    const m = machineName.toLowerCase();
    // Δ 2026-12-21 (T-0171, review finding 4): the local name is matched before the 20-char gate (a long host name refreshes itself)
    if (m === name.toLowerCase()) {
      if (!inFlight && (forcedAt === null || now() - forcedAt >= FORCE_REUSE_MS)) { forcedAt = now(); inFlight = sample().finally(() => { inFlight = null; }); }
      if (inFlight) await inFlight;
      return view();
    }
    if (m.length > 20 || !MACHINE_RE.test(m) || !names().includes(m)) throw new DeskError('not_found', 'no such machine');
    const askedAt = stampOf(m), t = now();
    if (askedAt === null || t - askedAt >= STAMP_KEEP_MS || askedAt > t) {
      const p = join(inboxDir, `refresh-${m}`), part = `${p}.part`;
      writeFileSync(part, `${t}\n`); renameSync(part, p);
    }
    return view();
  }

  // The usage rows each shown machine sent in its .sys file (plan 7.4), cleaned and bounded by cleanAccounts.
  // C3: rows of a .sys older than sysStaleMs keep their numbers and carry stale true (the panel shows "as of", never red).
  function accounts() {
    if (!inboxDir) return [];
    const rows = [];
    for (const m of names()) {
      const sp = join(inboxDir, `${m}.sys`), at = statOf(sp);
      if (at === null) continue;
      const stale = now() - at > sysStaleMs;
      try { rows.push(...cleanAccounts(cached(sp, at, readSys).usage.map((u) => ({ ...u, machine: m }))).map((r) => (stale ? { ...r, stale: true } : r))); } catch { /* skipped */ }
    }
    return rows.slice(0, cleanAccounts(rows).length); // rows are clean already: this applies the cleanAccounts ceiling over every machine
  }

  return {
    sample, view, watch, accounts, refresh,
    start() { /* Δ 2026-12-21 (T-0158): no timer and no boot sample; a viewer call samples */ },
    async stop() { ended = true; try { await inFlight; } catch { /* its reader was told */ } try { await pendingRead; } catch { /* the last counts stay */ } },
  };
}

// Δ 2026-12-21 (T-0158): async. GET /api/system = watch(); ?peek=1 = the cached view; GET /api/system/usage =
// claudeUsage.watch(), or off when the feature is off. Every other method or path is 404.
// Δ 2026-12-21 (T-0171, owner: "manual refresh option on dev desk"): POST /api/system/refresh, body { machine } = refresh(machine).
export async function systemRoute({ method, path, query = null, body = null, system, claudeUsage = null }) {
  if (method === 'POST' && path === '/api/system/refresh') return system ? await system.refresh(body?.machine) : { off: true, machines: [] };
  if (method === 'GET' && path === '/api/system') {
    if (!system) return { off: true, machines: [] };
    return query?.get?.('peek') === '1' ? system.view() : await system.watch();
  }
  if (method === 'GET' && path === '/api/system/usage') return claudeUsage ? await claudeUsage.watch() : { off: true, accounts: [] };
  throw new DeskError('not_found', 'no such route');
}

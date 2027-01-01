// T-0429 (My time): the service behind /api/my-time: one tick that reads and counts, and the routes. Off unless config.myTime.enabled is true.
// One person, the time keeper (myTime.person, else the first owner). Nobody else gets a number or a name. The contract: time-contract.mjs.
import * as fs from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { VIEWS } from '../public/address.js';
import { originCheck } from './layout-api.mjs';
import { notHome, repoName, repoOfCwd } from './repos.mjs';
import { kindOf as kindToday } from './signin.mjs';
import { DeskError } from './store.mjs';
import { dayBounds, dayOf, minutes, reachMs, stagesOf, stateOf, timerEnd } from './time-calc.mjs';
import { ADD_MAX, BEAT_PER_MINUTE, CONFIG, FILE, FOCUS_FILE_MAX, HOUR, HTTP_NEW, KEEP_DAY_DAYS, KEEP_MOMENT_DAYS, MACHINE_RE, MAX_BODY, MAX_MEMBERS, MIN, MOMENTS_FILE_MAX, OTHER_KEEP_H, PER_MINUTE, SLOT_MS, STALE_MS, TICKET_RE,
  cleanGroups, cleanSettings, fault, focusFile, focusWhy, idAnswer, idLocal, idPage, key, momentsFile, slotsBody, stageAtMs, warnLine, zoneOk } from './time-contract.mjs';
import { hasPrompt, listTranscripts, openRelayLog, readStep } from './time-read.mjs';
import { newGroupId, openTimeStore } from './time-store.mjs';

const DAY = 24 * HOUR, DAY_RE = /^\d{4}-\d{2}-\d{2}$/, STAGE_RE = /^[po]\d{1,4}$/;
const ARG_FIRST_MS = 2 * MIN; // a prompt given as an argument is sent this soon after the start of its process
const QUEUED_BACK_MS = 30 * MIN; // a queued message has the time it was delivered; a relay may have put it there this long before
const HOOK_LATE_MS = 3000, HOOK_WAIT_MS = 1500; // the hook writes beside the message: a message this young waits once for its line
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v), bad = (what) => new DeskError('bad_time', what);
const tooBig = () => ({ status: 413, body: { error: 'too_big', message: 'the change is too large' } });
const ok = (body) => ({ status: 200, body });
const nextDay = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);

// -> { route, tick, start, close, shows } or null (off). io: node:fs, for tests.
export function openMyTime({ config, dataDir, inboxDir = null, projectsDirs = [], sessionsDir = null, tickets = () => [], kindOf = kindToday(config), now = Date.now, home = homedir(), io: ioGiven = {}, log = console.error }) {
  if (config.myTime?.enabled !== true) return null;
  const own = { ...CONFIG, ...config.myTime }, io = { ...fs, ...ioGiven }, keeper = own.person ?? config.owners?.[0];
  if (typeof keeper !== 'string' || !(config.owners ?? []).includes(keeper)) { log('my time is off: its person is not an owner'); return null; }
  const path = (p) => (typeof p === 'string' && p ? (p.startsWith('~/') ? join(homedir(), p.slice(2)) : p) : null), above = (v, d) => (Number(v) > 0 ? Number(v) : d);
  const relay = path(own.relayLog) ? openRelayLog({ file: path(own.relayLog), io }) : null, warnFile = path(own.warnFile), readBytes = above(own.readBytes, CONFIG.readBytes), expect = (Array.isArray(own.expect) ? own.expect : []).filter((m) => MACHINE_RE.test(m));
  let store; try { store = openTimeStore({ file: join(dataDir, FILE), now }); } catch { log('my time is off: its file cannot be opened or closed to others'); return null; }
  if (store.kv('since') === null) store.setKv('since', now());
  store.keeper(keeper);
  const said = new Set(), say = (word) => { if (!closed && !said.has(word)) { said.add(word); log(`my time: ${word}`); } }; // fixed words only, each once
  let closed = false, timer = null, busy = null, behind = 0, lastDay = null, cleaned = -Infinity, recount = 0;
  const dirty = new Set(); // days before today to count again

  // ---- Settings in use ----
  const zone = zoneOk(config.branches?.dayZone) ? config.branches.dayZone : 'UTC';
  const inUse = (settings) => ({ ...settings, zone: settings.zone ?? zone });
  const current = () => { const s = store.setup(keeper); return { ...s, used: inUse(s.settings) }; };

  // ---- Counting ----
  const ticketRepo = () => Object.fromEntries(tickets().filter((t) => t.repo).map((t) => [t.key, repoName(t.repo)]));
  const counted = (day, { groups, used }) => {
    const { from, to } = dayBounds(day, used), reach = reachMs(used);
    return minutes({ day, now: now(), moments: store.momentsBetween(keeper, from - reach, to + reach), manual: store.timers(keeper, from, to), spans: store.spansBetween(keeper, from - SLOT_MS, to), groups, settings: used, ticketRepo: ticketRepo() });
  };
  const keep = (day, r, groups, today) => store.putDay(day, keeper, [...r.groups.map((g, i) => ({ grp: g.id, name: groups[i].name, limitMin: groups[i].limitMin, usedMs: g.ms })), { grp: '', name: 'Other', limitMin: null, usedMs: r.other.ms }], { today });
  // Its moments are all still here: a day that is partly cleaned away keeps the number it has.
  const whole = (day, used) => dayBounds(day, used).from - reachMs(used) >= now() - KEEP_MOMENT_DAYS * DAY;
  function countPast(day, s) {
    if (!whole(day, s.used)) return;
    const r = counted(day, s); if (r.totalMs > 0 || store.days(keeper, day, day).length) keep(day, r, s.groups, false);
  }
  const touch = (at, used) => { const reach = reachMs(used); for (const t of [at - reach, at, at + reach]) dirty.add(dayOf(t, used)); };
  const touchStretch = ({ from, to }, used) => { for (let day = dayOf(from, used), last = dayOf(to - 1, used); day <= last; day = nextDay(day, 1)) dirty.add(day); };
  function recountAll() { // one day per turn; a newer change starts over
    const mine = ++recount, s = current(), today = dayOf(now(), s.used); let day = nextDay(dayOf(now() - KEEP_MOMENT_DAYS * DAY, s.used), 1);
    const step = () => { if (closed || mine !== recount || day >= today) return; try { countPast(day, s); } catch { say('count'); } day = nextDay(day, 1); setImmediate(step); };
    setImmediate(step);
  }
  function closeDue(s) { const t = store.running(keeper); if (!t) return; const end = timerEnd(t.from_at, s.used); if (end <= now()) { store.stopTimer(keeper, end); touch(t.from_at, s.used); } }

  // ---- Stages: today only; each speaks once a day for a limit, and only when it is the highest so far. What spoke for a lower limit counts no more ----
  function stages(day, r, s) {
    const fired = store.fired(day, keeper);
    for (const [i, g] of s.groups.entries()) {
      const usedMs = r.groups[i].ms, reached = stagesOf({ usedMs, limitMin: g.limitMin, settings: s.used }), had = fired.filter((f) => f.grp === g.id).filter((f) => f.limit_min === null || f.limit_min >= g.limitMin);
      const fresh = reached.filter((x) => !had.some((f) => f.stage === x)); if (!fresh.length) continue;
      const top = fresh.at(-1), speaks = had.every((f) => stageAtMs(f.stage, g.limitMin) < stageAtMs(top, g.limitMin));
      for (const x of fresh) {
        // closed_at is for the person, and for a stage below one that spoke before. A stage that is not reached any more stays open and is not shown (bars).
        const first = store.fire(day, keeper, g.id, x, now(), speaks ? null : now(), g.limitMin);
        if (speaks && x === top && first && warnFile) try { io.appendFileSync(warnFile, warnLine({ name: g.name, usedMs, limitMin: g.limitMin, at: now() })); } catch { say('warn file'); }
      }
    }
  }
  // Counts today, keeps it and looks at the stages. -> { s, day, r }
  function refresh() {
    const s = current(); closeDue(s); const day = dayOf(now(), s.used), r = counted(day, s);
    keep(day, r, s.groups, true); stages(day, r, s); return { s, day, r };
  }
  function bars({ s, day, r }) {
    const open = store.fired(day, keeper).filter((f) => f.closed_at === null), out = [];
    for (const [i, g] of s.groups.entries()) {
      const usedMs = r.groups[i].ms, reached = stagesOf({ usedMs, limitMin: g.limitMin, settings: s.used });
      const f = open.filter((x) => x.grp === g.id && reached.includes(x.stage)).sort((a, b) => a.at - b.at || stageAtMs(a.stage, g.limitMin) - stageAtMs(b.stage, g.limitMin)).at(-1);
      if (f) out.push({ group: g.id, name: g.name, stage: f.stage, usedMs, limitMin: g.limitMin });
    }
    return out;
  }

  // ---- Reading: names of sessions, transcripts, other machines ----
  const files = new Map(); // session files: name -> { stamp, id, tmux, repo, at }
  const argued = new Map(); // session -> { at: when its process started, first: its first message }, only when that process got a prompt as an argument
  function lookAtArgs(j) {
    if (!Number.isInteger(j.pid) || !Number.isFinite(j.startedAt) || argued.get(j.sessionId)?.at === j.startedAt || now() - j.startedAt > DAY) return;
    try { if (hasPrompt(io.readFileSync(`/proc/${j.pid}/cmdline`, 'utf8').split('\0').filter(Boolean))) argued.set(j.sessionId, { at: j.startedAt, first: null }); } catch { /* gone, or a system with no /proc */ }
  }
  function byArgument(l) {
    const p = argued.get(l.sessionId); if (!p || l.at < p.at || l.at > p.at + ARG_FIRST_MS) return false;
    const id = l.uuid ?? l.at; p.first ??= id; return p.first === id;
  }
  function readSessions() {
    for (const [id, p] of argued) if (now() - p.at > DAY) argued.delete(id);
    if (!sessionsDir) return;
    let names = []; try { names = io.readdirSync(sessionsDir).filter((x) => x.endsWith('.json')); } catch { return; }
    for (const x of files.keys()) if (!names.includes(x)) files.delete(x);
    for (const x of names) try {
      const st = io.statSync(join(sessionsDir, x)), stamp = `${st.mtimeMs} ${st.size}`; if (files.get(x)?.stamp === stamp) continue;
      const j = JSON.parse(io.readFileSync(join(sessionsDir, x), 'utf8')); if (typeof j?.sessionId !== 'string') continue; lookAtArgs(j);
      files.set(x, { stamp, id: j.sessionId, tmux: typeof j.tmux === 'string' && j.tmux ? j.tmux.replace(/:@\d+\.%\d+$/, '') : null, repo: notHome(repoOfCwd(j.cwd, { now: now() }), home), at: Number(j.statusUpdatedAt) || st.mtimeMs });
    } catch { /* being written: the next look has it */ }
    const newest = new Map(); for (const f of files.values()) { const had = newest.get(f.id); if (!had || f.at > had.at || (f.at === had.at && f.tmux)) newest.set(f.id, f); }
    for (const f of newest.values()) { const had = store.session(f.id); if (!had || had.tmux !== f.tmux || had.cwd_repo !== f.repo || now() - had.seen > DAY) store.setSession(f.id, f.tmux, f.repo); }
  }
  // 0 counts, 1 relay, 2 unclear. In doubt it does not count, and the page says how many.
  function relayOf(line, session) {
    if (line.relayStart) return 1;
    if (!session) return 2;
    if (!session.tmux) return 0;
    if (!relay || relay.since() === null || line.at < relay.since()) return 2;
    if (relay.has(session.tmux, line.at)) return 1;
    return line.queued && relay.has(session.tmux, line.at, QUEUED_BACK_MS) ? 2 : 0;
  }
  const places = new Map(); // transcript -> its kept place and the size at the last look
  async function readTranscripts(s) {
    const since = Number(store.kv('since')), list = (await listTranscripts(projectsDirs, io)).sort((a, b) => b.mtimeMs - a.mtimeMs), fresh = []; if (closed) return;
    for (const f of list) if (!places.has(f.file)) {
      let c = store.cursor(f.file); if (!c) { c = { ino: f.ino, pos: f.birthtimeMs > 0 && f.birthtimeMs > since ? 0 : f.size, skip: 0 }; fresh.push({ file: f.file, ...c }); }
      places.set(f.file, { ...c, size: null });
    }
    if (fresh.length) store.setCursors(fresh);
    const there = new Set(list.map((f) => f.file)); for (const f of places.keys()) if (!there.has(f)) places.delete(f);
    let left = readBytes, late = 0;
    for (const f of list) {
      const p = places.get(f.file); if (f.ino === p.ino && (f.size === p.pos || f.size === p.size)) continue;
      if (left <= 0) { late += f.ino === p.ino && f.size >= p.pos ? f.size - p.pos : f.size; continue; }
      try {
        const got = await readStep({ file: f.file, cursor: p, budget: left, relayStarts: s.used.relayStarts, io }); if (closed) return;
        left -= got.bytes; late += got.left; const lines = got.lines.filter((l) => l.at >= since && l.at <= now() + 5 * MIN && l.at >= now() - KEEP_MOMENT_DAYS * DAY);
        if (lines.some((l) => l.sessionId && !store.session(l.sessionId))) readSessions();
        if (relay && lines.length) { if (lines.some((l) => Math.abs(now() - l.at) < HOOK_LATE_MS)) await new Promise((r) => setTimeout(r, HOOK_WAIT_MS)); if (closed) return; relay.look(); }
        const from = Number(store.kv('since')); // again: the time data may have been deleted during the read
        const moments = lines.filter((l) => l.at >= from).map((l) => { const session = l.sessionId ? store.session(l.sessionId) : null, own = repoOfCwd(l.cwd, { now: now() });
          return { id: idLocal(l.uuid, l.sessionId, l.at), at: l.at, person: keeper, machine: 'local', kind: 'message', session: session?.tmux ?? null, repo: notHome(own, home) ?? notHome(session?.cwd_repo, home) ?? (own ? null : notHome(repoName(l.cwd), home)), ticket: l.ticket, page: null, relay: relayOf(l, session) || (byArgument(l) ? 2 : 0) }; });
        store.addWithCursor(moments, { file: f.file, ...got.cursor }, { skipped: got.skipped }); for (const m of moments) touch(m.at, s.used);
        places.set(f.file, { ...got.cursor, size: got.left ? null : f.size });
      } catch { say('read'); }
    }
    behind = late;
  }
  const machines = new Map(); // name -> { at, fault, stamp }
  function readInbox(s) {
    let names = []; try { names = inboxDir ? io.readdirSync(inboxDir).filter((x) => x.endsWith('.moments')) : []; } catch { /* no inbox yet */ }
    const wiped = Number(store.kv('wiped') ?? 0);
    for (const x of names) {
      const name = basename(x, '.moments'); if (!MACHINE_RE.test(name)) continue;
      try {
        const st = io.lstatSync(join(inboxDir, x)), stamp = `${st.ino} ${st.mtimeMs} ${st.size}`, had = machines.get(name); if (had?.stamp === stamp) continue;
        const fail = (fault) => machines.set(name, { at: had?.at ?? null, fault, stamp });
        if (!st.isFile() || st.size > MOMENTS_FILE_MAX) { fail('size'); continue; }
        let obj; try { obj = JSON.parse(io.readFileSync(join(inboxDir, x), 'utf8')); } catch { fail('json'); continue; }
        const got = momentsFile(obj, name, now()); if (got.fault) { fail(got.fault); continue; }
        const list = got.moments.filter((m) => m.at >= wiped).map((m) => ({ ...m, person: keeper, machine: name, page: null, relay: 0 }));
        if (store.addMoments(list)) for (const m of list) touch(m.at, s.used);
        machines.set(name, { at: obj.at, fault: null, stamp });
      } catch { say('inbox'); }
    }
  }

  // The focus of another machine: <machine>.focus. Its spans stay as they are when the newest file is not taken.
  const focus = new Map(); // name -> { at, note: of the last file taken, fault, stamp }
  function readFocus(s) {
    let names = []; try { names = inboxDir ? io.readdirSync(inboxDir).filter((x) => x.endsWith('.focus')) : []; } catch { /* no inbox yet */ }
    const wiped = Number(store.kv('wiped') ?? 0);
    for (const x of names) {
      const name = basename(x, '.focus'); if (!MACHINE_RE.test(name)) continue;
      try {
        const st = io.lstatSync(join(inboxDir, x)), stamp = `${st.ino} ${st.mtimeMs} ${st.size}`, had = focus.get(name); if (had?.stamp === stamp) continue;
        const kept = store.kv(`focus-at ${name}`), lastAt = kept === null ? null : Number(kept), fail = (fault) => focus.set(name, { at: lastAt, note: had?.note ?? null, fault, stamp });
        if (!st.isFile() || st.size > FOCUS_FILE_MAX) { fail('size'); continue; }
        let obj; try { obj = JSON.parse(io.readFileSync(join(inboxDir, x), 'utf8')); } catch { fail('json'); continue; }
        const got = focusFile(obj, name, now(), { arrived: st.mtimeMs, lastAt }); if (got.fault) { fail(got.fault); continue; }
        const from = Math.max(got.window.from, wiped), spans = got.spans.filter((p) => p.to > wiped).map((p) => ({ ...p, from: Math.max(p.from, wiped) }));
        const diff = got.empty || from >= got.window.to ? null : store.replaceSpans(keeper, name, 'mac-focus', { from, to: got.window.to }, spans); if (diff) touchStretch(diff, s.used);
        store.setKv(`focus-at ${name}`, got.at); focus.set(name, { at: got.at, note: got.note, fault: null, stamp });
      } catch { say('inbox'); }
    }
  }

  async function look() {
    const s = current(), today = dayOf(now(), s.used);
    if (lastDay === null) { dirty.add(nextDay(today, -1)); dirty.add(nextDay(today, -2)); } else if (lastDay !== today) dirty.add(lastDay);
    lastDay = today;
    relay?.look(); readSessions(); await readTranscripts(s); if (closed) return;
    readInbox(s); readFocus(s); refresh();
    const late = current(), days = [...dirty]; dirty.clear(); for (const day of days) if (day < dayOf(now(), late.used)) { countPast(day, late); await new Promise((r) => setImmediate(r)); if (closed) return; }
    if (now() - cleaned >= HOUR) { cleaned = now(); store.clean(now(), places.size ? { files: [...places.keys()] } : {}); try { relay?.trim(now()); } catch { say('relay log'); } }
  }
  // Never two at once, never throws. A fault is one word in the log.
  const tick = () => (closed ? Promise.resolve() : busy ??= look().catch(() => say('tick')).finally(() => { busy = null; }));
  function start() { if (timer || closed) return; timer = setInterval(tick, above(own.tickMs, CONFIG.tickMs)); timer.unref(); setImmediate(tick); }
  async function close() { if (closed) return; closed = true; clearInterval(timer); await busy; store.close(); }

  // ---- The answer ----
  const limited = (usedMs, limitMin, used) => ({ limitMin, usedMs, leftMs: limitMin > 0 ? Math.max(0, limitMin * MIN - usedMs) : 0, state: stateOf(usedMs, limitMin, used) });
  function view(asked = null) {
    const t = refresh(), { s, day: today } = t, day = asked ?? today, past = day !== today, t0 = now();
    const r = !past ? t.r : whole(day, s.used) ? counted(day, s) : null, kept = past ? store.days(keeper, day, day) : [], of = new Map(kept.map((k) => [k.grp, k]));
    const group = (id, name, limitMin, ms, parts, members) => ({ id, name, ...limited(ms, limitMin, s.used), running: !past && r.running?.grp === id ? r.running.from : null, members, parts });
    const groups = r ? s.groups.map((g, i) => group(g.id, past ? of.get(g.id)?.name ?? g.name : g.name, past ? of.get(g.id)?.limit_min ?? 0 : g.limitMin, r.groups[i].ms, r.groups[i].parts, g.members))
      : kept.filter((k) => k.grp).map((k) => group(k.grp, k.name, k.limit_min ?? 0, k.used_ms, [], s.groups.find((g) => g.id === k.grp)?.members ?? []));
    const other = r ? { usedMs: r.other.ms, parts: r.other.parts } : { usedMs: of.get('')?.used_ms ?? 0, parts: [] };
    const names = [...new Set([...expect, ...machines.keys()])].map((name) => { const m = machines.get(name); return { name, at: m?.at ?? null, stale: !m?.at || t0 - m.at > STALE_MS, ...(m?.fault ? { fault: m.fault } : {}) }; });
    const seen = [...focus.keys()].sort().map((name) => { const f = focus.get(name); return { name, at: f.at, ...focusWhy(f, t0) }; });
    const rows = store.days(keeper, nextDay(today, -6), today), week = Array.from({ length: 7 }, (_, i) => { const d = nextDay(today, i - 6), on = rows.filter((x) => x.day === d), g = on.filter((x) => x.grp);
      return { day: d, usedMs: on.reduce((n, x) => n + x.used_ms, 0), plannedMin: g.reduce((n, x) => n + (x.limit_min ?? 0), 0), groups: g.map((x) => ({ name: x.name, usedMs: x.used_ms, limitMin: x.limit_min ?? 0 })) }; });
    return { on: true, day, today, now: t0, since: Number(store.kv('since')), rev: s.rev, setup: { groups: s.groups, settings: s.settings }, settings: s.settings, zone: s.used.zone, planned: { min: groups.reduce((n, g) => n + g.limitMin, 0), ofMin: 1440 },
      totalMs: groups.reduce((n, g) => n + g.usedMs, 0) + other.usedMs, groups, other,
      notSeen: { ...(r?.notCounted ?? { relay: 0, unclear: 0, unclearUntil: null }), skipped: Number(store.kv('skipped') ?? 0), behindBytes: behind, relayLog: Boolean(relay && relay.since() !== null), machines: names, ...(seen.length ? { focus: seen } : {}) },
      week, bars: bars(t), names: store.names(keeper) };
  }

  // ---- The routes ----
  const sameOrigin = originCheck(config), posts = new Map();
  function countPost(k, most) { const t = now(), recent = (posts.get(k) ?? []).filter((x) => t - x < 60_000); if (recent.length >= most) throw new DeskError('rate_limited', 'too many changes; wait a minute'); posts.set(k, [...recent, t]); }
  // Every gate of a change, then its body. -> the body, or null when it is too large.
  async function sent({ who, headers, readBody }, kind = 'set', most = PER_MINUTE) {
    if (!sameOrigin(headers)) throw new DeskError('bad_origin', 'refused');
    countPost(`${kind} ${who}`, most);
    if (Number(headers['content-length']) > MAX_BODY) return null;
    let b; try { b = await readBody(MAX_BODY); } catch (e) { if (e.code === 'too_big') return null; throw e; }
    if (!isObject(b)) throw bad('the body is one object'); return b;
  }
  // A refusal of the contract (an Error with .code) becomes one of the desk.
  const checked = (fn) => { try { return fn(); } catch (e) { if (Object.hasOwn(HTTP_NEW, e.code ?? '') || e.code === 'stale_rev') throw new DeskError(e.code, e.message); throw e; } };
  const known = (id) => { if (!store.setup(keeper).groups.some((g) => g.id === id)) throw bad('unknown group'); return id; };
  // Kept focus carries the name that a group had. A group with a new name keeps the old one as a part, so that its past stays with it.
  function keepOldNames(was, groups) {
    const sentNames = new Set(store.spanNames(keeper).map(key)), names = new Set(groups.map((g) => key(g.name))), parts = new Set(groups.flatMap((g) => g.members.filter((m) => m.kind === 'name').map((m) => key(m.name))));
    // A name that is an old name of another group is not free: its kept focus would go over to the new owner of the name.
    for (const g of groups) {
      const k = key(g.name), mine = was.find((x) => x.id === g.id); if (mine && key(mine.name) === k) continue;
      const before = sentNames.has(k) ? was.find((x) => x.id !== g.id && key(x.name) === k) : undefined;
      const holder = groups.find((h) => h !== g && (h.id === before?.id || h.members.some((m) => m.kind === 'name' && key(m.name) === k)));
      if (holder) throw fault('twice', `${g.name} is an old name of ${holder.name}; choose another name`);
    }
    return groups.map((g) => {
      const old = was.find((x) => x.id === g.id), k = key(old?.name);
      if (!old || k === key(g.name) || !sentNames.has(k) || names.has(k) || parts.has(k) || g.members.length >= MAX_MEMBERS) return g;
      parts.add(k); return { ...g, members: [...g.members, { kind: 'name', name: old.name }] };
    });
  }
  function dayAsked(query) {
    const day = query?.get?.('day'); if (day === null || day === undefined) return null;
    const today = dayOf(now(), current().used); if (!DAY_RE.test(day) || !Number.isFinite(Date.parse(`${day}T00:00:00Z`)) || nextDay(day, 0) !== day || day > today || day < nextDay(today, -KEEP_DAY_DAYS)) throw bad('unknown day');
    return day;
  }

  // who = the name the server checked. local: this machine's own listener, not relayed. -> { status, body }
  async function route({ method, path, query, who, local = false, headers = {}, readBody }) {
    const call = { who, headers, readBody }; let b;
    if (method === 'POST' && path === '/api/my-time/moment') {
      if (!local) throw new DeskError('not_found', 'no such route');
      if (who !== keeper && kindOf(who) !== 'agent') throw new DeskError('owner_only', 'only the owner of this time');
      if ((b = await sent(call, 'moment')) === null) return tooBig();
      const at = typeof b.at === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:?\d\d)$/.test(b.at) ? Date.parse(b.at) : b.at;
      if (b.kind !== 'answer') throw bad('the kind is answer');
      if (typeof b.ticket !== 'string' || !TICKET_RE.test(b.ticket)) throw bad('a ticket is written T-0001');
      if (!Number.isInteger(at) || at < now() - OTHER_KEEP_H * HOUR || at > now() + 2 * MIN) throw bad('the time is of the last 48 hours, with its zone');
      const added = at >= Number(store.kv('wiped') ?? 0) && store.addMoments([{ id: idAnswer(b.ticket, at), at, person: keeper, machine: 'local', kind: 'answer', ticket: b.ticket, relay: 0 }]) > 0;
      if (added) { touch(at, current().used); refresh(); } return ok({ ok: true, added });
    }
    if (method === 'POST' && path === '/api/my-time/slots') {
      if (!local) throw new DeskError('not_found', 'no such route');
      if (who !== keeper && kindOf(who) !== 'agent') throw new DeskError('owner_only', 'only the owner of this time');
      if ((b = await sent(call, 'slots')) === null) return tooBig();
      const { ticket, spans, dropped } = checked(() => slotsBody(b, now(), Number(store.kv('wiped') ?? 0)));
      if (!tickets().some((t) => t.key === ticket)) return ok({ ok: true, added: 0, changed: 0, dropped: b.slots.length }); // no such ticket here
      const r = checked(() => store.putSlots(keeper, spans));
      if (r.from !== null) { touchStretch({ from: r.from, to: Math.ceil(r.to / SLOT_MS) * SLOT_MS }, current().used); refresh(); } return ok({ ok: true, added: r.added, changed: r.changed, dropped });
    }
    if (who !== keeper) throw new DeskError('owner_only', 'only the owner of this time');
    if (method === 'GET' && path === '/api/my-time') return ok(view(dayAsked(query)));
    if (method === 'GET' && path === '/api/my-time/bar') { const t = refresh(); return ok({ bars: bars(t), usedMs: t.r.totalMs }); }
    if (method === 'POST' && path === '/api/my-time/groups') {
      if ((b = await sent(call)) === null) return tooBig();
      if (Object.keys(b).some((k) => !['rev', 'groups', 'settings'].includes(k))) throw bad('send rev, groups and settings');
      checked(() => { const was = store.setup(keeper); if (b.rev !== was.rev) throw new DeskError('stale_rev', 'changed elsewhere, read again');
        store.saveSetup(keeper, b.rev, { groups: keepOldNames(was.groups, cleanGroups(b.groups, { keptIds: was.groups.map((g) => g.id), newId: newGroupId })), settings: b.settings === undefined ? was.settings : cleanSettings(b.settings) }); });
      recountAll(); return ok(view());
    }
    if (method === 'POST' && path === '/api/my-time/timer') {
      if ((b = await sent(call)) === null) return tooBig();
      const s = current(), t = now(); closeDue(s);
      if (b.do === 'start') store.startTimer(keeper, known(b.group), t);
      else if (b.do === 'stop') store.stopTimer(keeper, t);
      else if (b.do === 'add') { known(b.group); if (!Number.isInteger(b.min) || b.min === 0 || Math.abs(b.min) > ADD_MAX) throw bad(`add whole minutes, at most ${ADD_MAX}`); store.addMinutes(keeper, b.group, b.min, t); }
      else throw bad('start, stop or add');
      return ok(view());
    }
    if (method === 'POST' && path === '/api/my-time/beat') {
      if ((b = await sent(call, 'beat', BEAT_PER_MINUTE)) === null) return tooBig();
      if (!VIEWS.includes(b.view)) throw bad('unknown view');
      if (b.ticket !== null && b.ticket !== undefined && (typeof b.ticket !== 'string' || !TICKET_RE.test(b.ticket))) throw bad('a ticket is written T-0001');
      const at = now(); if (store.addMoments([{ id: idPage(keeper, at), at, person: keeper, machine: 'local', kind: 'page', ticket: b.ticket ?? null, page: b.view, relay: 0 }])) touch(at, current().used);
      return ok({ ok: true });
    }
    if (method === 'POST' && path === '/api/my-time/dismiss') {
      if ((b = await sent(call)) === null) return tooBig();
      known(b.group); if (typeof b.stage !== 'string' || !STAGE_RE.test(b.stage)) throw bad('unknown stage');
      const s = current(), day = dayOf(now(), s.used), limit = s.groups.find((g) => g.id === b.group).limitMin; // the lower ones too: a closed bar does not uncover an older one
      for (const f of store.fired(day, keeper)) if (f.grp === b.group && f.closed_at === null && stageAtMs(f.stage, limit) <= stageAtMs(b.stage, limit)) store.dismiss(day, keeper, b.group, f.stage, now());
      return ok({ ok: true });
    }
    if (method === 'POST' && path === '/api/my-time/delete') {
      if ((b = await sent(call)) === null) return tooBig();
      if (b.sure !== 'delete') throw bad('say delete'); recount++; dirty.clear(); store.wipe(keeper); return ok(view());
    }
    throw new DeskError('not_found', 'no such route');
  }
  return { route, tick, start, close, shows: (who) => who === keeper };
}

// T-0429 (DESK-TIME): the contract of "My time". One file, three readers: the server side (B1), the page (B2), the tests (T1).
// It goes into the repo byte for byte as src/time-contract.mjs (B1 and T1 both add it; nobody edits it; a needed change goes to the lead).
// Pure: no file, no clock, no network. Public repo: invented names only (alpha, beta-app, tools, T-0001).
// NEVER kept, sent, logged or printed anywhere in this feature: message text, answer text, titles, search words, file paths.
import { createHash } from 'node:crypto';

// ---- 1. Sizes and fixed values ---------------------------------------------------------------------------------------------
import { NOT_MACHINES } from './connectors-contract.mjs';
export const FILE = 'my-time.sqlite';                       // in the data folder, mode 600; made only when config.myTime.enabled === true
export const CONFIG = Object.freeze({ enabled: false, person: null, relayLog: null, warnFile: null, expect: Object.freeze([]), tickMs: 20000, readBytes: 4194304 });
export const MIN = 60000, HOUR = 3600000;
export const PIECE = 262144, LINE_MAX = 16777216;           // reader: bytes per read call; a longer line is skipped and counted
export const RELAY_BEFORE_MS = 20000, RELAY_AFTER_MS = 2000; // a relay line in [at - 20 s, at + 2 s] of the same tmux session
export const KEEP_MOMENT_DAYS = 30, KEEP_DAY_DAYS = 400, RELAY_LOG_DAYS = 31;
export const MOMENTS_FILE_MAX = 1048576, MOMENTS_MAX = 5000, OTHER_KEEP_H = 48, STALE_MS = 180000;
export const MAX_BODY = 65536, PER_MINUTE = 60, BEAT_PER_MINUTE = 6, BEAT_MS = 30000, IDLE_MS = 60000, PAGE_BUCKET_MS = 20000;
export const MAX_GROUPS = 40, MAX_MEMBERS = 60, ADD_MAX = 600;
export const RELAY = Object.freeze({ counts: 0, relay: 1, unclear: 2 });
export const KINDS = Object.freeze(['message', 'answer', 'page']);
export const MEMBER_KINDS = Object.freeze(['repo', 'ticket', 'session', 'name']); // 'name' = a free part, counted only by hand
export const MACHINE_RE = /^[a-z0-9-]{1,20}$/, TICKET_RE = /^T-\d{1,9}$/, TICKET_IN_TEXT = /\bT-\d{4,9}\b/, GROUP_ID_RE = /^g[0-9a-f]{8}$/, HEX16 = /^[0-9a-f]{16}$/;
export const REPO_SENT_RE = /^[A-Za-z0-9._ -]{1,60}$/;      // a repo name from another machine: a folder name, never a path

// ---- 2. Settings (kept per person; every value is changed on the tab; a change counts the kept 30 days again) ---------------
export const DEFAULTS = Object.freeze({
  gapMin: 10,          // F1: a gap up to this counts in full. 1..120
  leadMin: 2,          // F1: the first message or answer after a longer gap counts this. 0..30
  eachMin: 0,          // F1 D: over 0 = each message or answer counts this many minutes; gapMin and leadMin are not used for them. 0..30
  dayStart: '04:00',   // F7
  zone: null,          // null = config.branches.dayZone when it is a zone Intl takes, else 'UTC'
  stagePcts: Object.freeze([80, 100]), // F5: 1..4 whole numbers 1..100
  overEveryMin: 30,    // F5: after the limit, again every n minutes over. 0 = never, else 5..240
  pageRule: 'last',    // F8: 'last' | 'other'
  timerMaxMin: 120,    // ruling 7. 5..720
  relayStarts: Object.freeze(['<pasted_content']), // ruling f: a message whose text starts with one of these is a relay. Plain starts, no pattern. Used when a line is read, not on a recount
});
const whole = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
export const fault = (code, message) => Object.assign(new Error(message), { code });
export const zoneOk = (z) => { if (typeof z !== 'string' || !z || z.length > 64) return false; try { new Intl.DateTimeFormat('en-US', { timeZone: z }); return true; } catch { return false; } };
// -> whole settings (defaults for absent keys), or throws bad_time. Unknown keys are refused.
export function cleanSettings(input = {}) {
  if (!isObject(input)) throw fault('bad_time', 'settings are one object');
  for (const k of Object.keys(input)) if (!Object.hasOwn(DEFAULTS, k)) throw fault('bad_time', 'unknown setting');
  const s = { ...DEFAULTS, ...input }, no = (what) => { throw fault('bad_time', what); };
  if (!whole(s.gapMin, 1, 120)) no('the gap is 1 to 120 minutes');
  if (!whole(s.leadMin, 0, 30)) no('the first message counts 0 to 30 minutes');
  if (!whole(s.eachMin, 0, 30)) no('each message counts 0 to 30 minutes');
  if (typeof s.dayStart !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s.dayStart)) no('the day start is a time such as 04:00');
  if (s.zone !== null && !zoneOk(s.zone)) no('unknown time zone');
  if (!Array.isArray(s.stagePcts) || s.stagePcts.length < 1 || s.stagePcts.length > 4 || !s.stagePcts.every((p) => whole(p, 1, 100)) || new Set(s.stagePcts).size !== s.stagePcts.length) no('stages are 1 to 4 different whole numbers from 1 to 100');
  if (!(s.overEveryMin === 0 || whole(s.overEveryMin, 5, 240))) no('the repeat over the limit is 0, or 5 to 240 minutes');
  if (s.pageRule !== 'last' && s.pageRule !== 'other') no('the page rule is last or other');
  if (!whole(s.timerMaxMin, 5, 720)) no('a timer runs 5 to 720 minutes');
  if (!Array.isArray(s.relayStarts) || s.relayStarts.length > 20 || !s.relayStarts.every((t) => typeof t === 'string' && t.length >= 1 && t.length <= 40)) no('relay starts are at most 20 short texts');
  return { ...s, stagePcts: [...s.stagePcts].sort((a, b) => a - b), relayStarts: [...s.relayStarts] };
}

// ---- 3. Groups ---------------------------------------------------------------------------------------------------------------
// group = { id: 'g' + 8 hex (made by the server), name, limitMin (0 = no limit), members: [{ kind, name }] }
export const key = (name) => String(name ?? '').toLowerCase().replace(/[\s_-]+/g, ''); // "Beta App" = "beta_app" = "beta-app"
export const hm = (ms) => { const m = Math.max(0, Math.floor(ms / MIN)); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
// input: what the page sent. keptIds: ids of the kept groups. newId(): -> a free id. -> clean groups, or throws
// bad_time | limit_range | over_24h | twice, each with a plain sentence (the page shows it as it is).
export function cleanGroups(input, { keptIds = [], newId }) {
  if (!Array.isArray(input) || input.length > MAX_GROUPS) throw fault('bad_time', `at most ${MAX_GROUPS} groups`);
  const out = [], names = new Set(), owner = new Map(), ids = new Set(); let sum = 0;
  for (const g of input) {
    if (!isObject(g) || Object.keys(g).some((k) => !['id', 'name', 'limitMin', 'members'].includes(k))) throw fault('bad_time', 'a group has a name, a limit and members');
    const name = typeof g.name === 'string' ? g.name.replace(/\p{Cc}/gu, ' ').trim() : '';
    if (!name || [...name].length > 60) throw fault('bad_time', 'a group name has 1 to 60 characters');
    if (names.has(key(name))) throw fault('bad_time', `two groups are named ${name}`); names.add(key(name));
    if (!whole(g.limitMin, 0, 1440)) throw fault('limit_range', 'a limit is 0 to 24 hours, in whole minutes');
    sum += g.limitMin;
    if (g.id !== undefined && (typeof g.id !== 'string' || !keptIds.includes(g.id) || ids.has(g.id))) throw fault('bad_time', 'unknown group');
    const id = g.id ?? newId(); ids.add(id);
    if (!Array.isArray(g.members) || g.members.length > MAX_MEMBERS) throw fault('bad_time', `at most ${MAX_MEMBERS} members in a group`);
    const members = [], mine = new Set();
    for (const m of g.members) {
      if (!isObject(m) || Object.keys(m).length !== 2 || !MEMBER_KINDS.includes(m.kind) || typeof m.name !== 'string') throw fault('bad_time', 'a member has a kind and a name');
      const mn = m.name.replace(/\p{Cc}/gu, ' ').trim();
      if (!mn || [...mn].length > 80 || (m.kind === 'ticket' && !TICKET_RE.test(mn))) throw fault('bad_time', m.kind === 'ticket' ? 'a ticket is written T-0001' : 'a member name has 1 to 80 characters');
      const k = `${m.kind}\0${key(mn)}`; if (mine.has(k)) continue; mine.add(k);
      if (owner.has(k)) throw fault('twice', `${mn} is in ${owner.get(k)} and ${name}`);
      owner.set(k, name); members.push({ kind: m.kind, name: mn });
    }
    out.push({ id, name, limitMin: g.limitMin, members });
  }
  if (sum > 1440) throw fault('over_24h', `the limits add up to ${hm(sum * MIN)}; a day has 24 h`);
  return out;
}

// ---- 4. Stages and state (today only) --------------------------------------------------------------------------------------
// Stage id: 'p<pct>' (p80, p100) or 'o<minutes over>' (o30, o60). Every stage reached, lowest threshold first. No limit = none.
export const stageAtMs = (stage, limitMin) => (stage[0] === 'p' ? limitMin * MIN * Number(stage.slice(1)) / 100 : limitMin * MIN + Number(stage.slice(1)) * MIN);
export function stagesOf({ usedMs, limitMin, settings }) {
  if (!(limitMin > 0)) return [];
  const out = settings.stagePcts.filter((p) => usedMs >= limitMin * MIN * p / 100).map((p) => `p${p}`);
  if (settings.overEveryMin > 0) for (let n = settings.overEveryMin; n <= 1440 && usedMs >= (limitMin + n) * MIN; n += settings.overEveryMin) out.push(`o${n}`);
  return out.sort((a, b) => stageAtMs(a, limitMin) - stageAtMs(b, limitMin));
}
export const stateOf = (usedMs, limitMin, settings) => (!(limitMin > 0) ? 'none' : usedMs >= limitMin * MIN ? 'over' : usedMs >= limitMin * MIN * Math.min(...settings.stagePcts) / 100 ? 'near' : 'ok');
export const STATE_WORD = Object.freeze({ none: 'No limit', ok: 'On track', near: 'Near limit', over: 'Over' });
// The one line per fired stage in config.myTime.warnFile (ruling 2 and b): it starts MY-TIME and holds the word LIMIT, the group, used, limit. Nothing else.
export const warnLine = ({ name, usedMs, limitMin, at }) => `MY-TIME daily time LIMIT ${String(name).replace(/\p{Cc}/gu, ' ')} ${hm(usedMs)} of ${hm(limitMin * MIN)} ${new Date(at).toISOString()}\n`;

// ---- 5. Moments --------------------------------------------------------------------------------------------------------------
// Moment = { id, at (ms), person, machine ('local' | inbox name), kind, session (tmux session NAME of a local session | null),
//            repo (name | null), ticket ('T-n' | null), page (view name | null), relay (0 counts | 1 relay | 2 unclear) }
const h16 = (...parts) => createHash('sha256').update(parts.join('\0')).digest('hex').slice(0, 16);
export const idLocal = (uuid, sessionId, at) => h16('local', uuid || `${sessionId}\0${at}`); // a line with no uuid: session id and time
export const idSent = (machine, id) => h16(machine, id);          // the other machine sends id = first 16 hex of sha256(uuid of the line)
export const idAnswer = (ticket, at) => h16('answer', ticket, at);
export const idPage = (person, at) => h16('page', person, Math.floor(at / PAGE_BUCKET_MS));
// The file <inbox>/<machine>.moments of another machine. -> { moments } or { fault: 'short word' }. Strict: any wrong key or value = the whole file is not taken.
export function momentsFile(obj, fileMachine, now) {
  const bad = (w) => ({ fault: w });
  if (!isObject(obj) || Object.keys(obj).sort().join() !== 'at,machine,moments') return bad('shape');
  if (obj.machine !== fileMachine || !MACHINE_RE.test(fileMachine) || NOT_MACHINES.includes(fileMachine)) return bad('machine');
  if (!Number.isInteger(obj.at) || obj.at > now + 5 * MIN) return bad('time');
  if (!Array.isArray(obj.moments) || obj.moments.length > MOMENTS_MAX) return bad('count');
  const out = [];
  for (const m of obj.moments) {
    if (!isObject(m) || Object.keys(m).sort().join() !== 'at,id,kind,repo,session,ticket') return bad('keys');
    if (!HEX16.test(m.id ?? '') || !Number.isInteger(m.at) || m.kind !== 'message') return bad('value');
    if (!(m.session === null || HEX16.test(m.session)) || !(m.repo === null || (typeof m.repo === 'string' && REPO_SENT_RE.test(m.repo))) || !(m.ticket === null || (typeof m.ticket === 'string' && TICKET_RE.test(m.ticket)))) return bad('value');
    if (m.at < now - (OTHER_KEEP_H + 1) * HOUR || m.at > now + 5 * MIN) continue; // out of the window: dropped, not a fault
    out.push({ id: idSent(fileMachine, m.id), at: m.at, kind: 'message', session: null, repo: m.repo, ticket: m.ticket });
  }
  return { moments: out };
}

// ---- 6. Routes and refusals ------------------------------------------------------------------------------------------------
// who may: 'person' = the time keeper only (config.myTime.person ?? config.owners[0], and on the owner list). Another owner, a view user,
// an agent = 403 owner_only with no number and no name. A guest = 404 (no row in GUEST_ROUTES). Off = 404 not_found for everybody.
// 'person+agent' = the time keeper or an agent, on the local listener only and not relayed (else 404 not_found).
export const ROUTES = Object.freeze([
  { n: 1, method: 'GET', path: '/api/my-time', who: 'person', doors: 'both' },          // ?day=YYYY-MM-DD (one of the kept days) -> View
  { n: 2, method: 'GET', path: '/api/my-time/bar', who: 'person', doors: 'both' },      // -> { bars: Bar[], usedMs }
  { n: 3, method: 'POST', path: '/api/my-time/groups', who: 'person', doors: 'both' },  // { rev, groups: [{ id?, name, limitMin, members }], settings? } -> View
  { n: 4, method: 'POST', path: '/api/my-time/timer', who: 'person', doors: 'both' },   // { do: 'start' | 'stop' | 'add', group?, min? } -> View. add: min whole, -600..600, not 0
  { n: 5, method: 'POST', path: '/api/my-time/beat', who: 'person', doors: 'both' },    // { view, ticket | null } -> { ok: true }. The server sets the time
  { n: 6, method: 'POST', path: '/api/my-time/dismiss', who: 'person', doors: 'both' }, // { group, stage } -> { ok: true }
  { n: 7, method: 'POST', path: '/api/my-time/delete', who: 'person', doors: 'both' },  // { sure: 'delete' } -> View (empty)
  { n: 8, method: 'POST', path: '/api/my-time/moment', who: 'person+agent', doors: 'local' }, // { at: ISO text | ms, kind: 'answer', ticket } -> { ok: true, added: bool }
  { n: 9, method: 'POST', path: '/api/my-time/slots', who: 'person+agent', doors: 'local' },  // { ticket, slots: [[slot, beats]] } -> { ok: true, added, changed, dropped }
]);
// New codes for HTTP_FOR in server.mjs (stale_rev is 409 by the default; too_big is an answer object as layout-api.mjs tooBig).
export const HTTP_NEW = Object.freeze({ bad_time: 400, limit_range: 400, over_24h: 400, twice: 400 });
// Used codes: owner_only 403, not_found 404, bad_origin 403, rate_limited 429 (all exist), bad_time, limit_range, over_24h, twice 400, stale_rev 409, too_big 413.
// The board answer (GET /api/board) carries myTime: { on: true } for the time keeper only while the feature is on; absent for everybody else.
// The page makes NO call to /api/my-time* unless that flag is there.

// ---- 7. Answers --------------------------------------------------------------------------------------------------------------
// View = { on: true, day, today, now, since, rev, setup: { groups: [{ id, name, limitMin, members }], settings } (always the set-up of now: a change is made from this, also when a past day is shown),
//   settings, zone (the zone in use), planned: { min, ofMin: 1440 }, totalMs,
//   groups: [{ id, name, limitMin, usedMs, leftMs (never below 0), state, running: from ms | null, members, parts: Part[] }],
//   other: { usedMs, parts: Part[] },
//   notSeen: { relay, unclear, unclearUntil: ms | null, skipped, behindBytes, relayLog: bool, machines: [{ name, at: ms | null, stale: bool, fault?: word }] },
//   week: [{ day, usedMs, plannedMin, groups: [{ name, usedMs, limitMin }] }],   // 7 days, oldest first, today last
//   bars: Bar[], names: { repos: [], sessions: [], tickets: [] } }                // names seen in the kept moments, for the editor
// Part = { kind: 'ticket' | 'repo' | 'session' | 'page' | 'timer' | 'added', name, ms, n, first: ms | null, last: ms | null }
// Bar  = { group, name, stage, usedMs, limitMin }   // today, per group the newest fired stage that the person did not close and that is reached now
// Sums are exact in whole ms: parts = their row, rows + other = totalMs. The page rounds only what it shows (hm).

// ---- 8. Spans: the focus of another machine and the slots of our own pages (round 2) ------------------------------------------
// Span (kept) = { id, person, machine (inbox name | 'local' for a page slot), source, from_at, to_at (ms, to > from), name (what was sent: a group name, a ticket | null) }
// NEVER in a span, a log or an answer: a window title, an address, an app name. A name is the fixed word of a rule on the other machine.
// Order of sources in minutes(), strongest first: timer > focus with a group > page slot > messages and beats (one chain) > focus with no group.
// New Part kinds: 'focus' (name = the sent name, or NO_RULE) and 'ourpage' (name = the ticket). No new key in Part.
// View.notSeen.focus = [{ name (machine), at: ms | null, why: word | null, since: ms | null }], one per machine with a .focus file.
export const SPAN_SOURCES = Object.freeze(['mac-focus', 'page']);
export const FOCUS_FILE_MAX = 2097152, SPANS_MAX = 20000, FOCUS_HOURS_MAX = 72, FOCUS_SILENT_MS = 600000, CLOCK_OFF_MS = 300000;
export const SLOT_MS = 300000, SLOT_BEATS = 10, SLOT_KEEP_H = 168, SLOTS_MAX = 288, PAGE_ROWS_MAX = 20000, NAMES_MAX = 100;
export const NO_RULE = '(no rule)';
export const FOCUS_WHY = Object.freeze(['file', 'windows', 'titles', 'away', 'window']); // after the fault words shape, machine, source, time, clock, old, note, count, value, size, json
export const GROUP_SENT = (v) => v === null || (typeof v === 'string' && v.trim().length >= 1 && [...v].length <= 60 && !/[\p{Cc}\p{Cf}]/u.test(v));
export const idSpan = (machine, source, from, name) => h16('span', machine, source, from, name ?? '');
export const idSlot = (ticket, slot) => h16('slot', ticket, slot);

// The file <inbox>/<machine>.focus. arrived = the time this machine got the file (its mtime); lastAt = `at` of the last file taken from that machine, or null.
// note.first (may be left out) = the start, in whole seconds, of the oldest event the other machine still has; null = not known. A store that began again says nothing about the time before it: the window begins there.
// empty = no window or no away data at all: such a file changes no span.
// -> { at, spans: [{ from, to, name }] (ms, sorted by from), window: { from, to }, note, empty } or { fault: word }. Strict: a wrong key or value = the file is not taken.
export function focusFile(obj, fileMachine, now, { arrived = now, lastAt = null } = {}) {
  const bad = (w) => ({ fault: w }), time = (v) => v === null || Number.isInteger(v);
  if (!isObject(obj) || Object.keys(obj).sort().join() !== 'at,hours,machine,note,source,spans') return bad('shape');
  if (obj.machine !== fileMachine || !MACHINE_RE.test(fileMachine) || NOT_MACHINES.includes(fileMachine)) return bad('machine');
  if (obj.source !== 'mac-focus') return bad('source');
  if (!Number.isInteger(obj.at) || obj.at > now + 5 * MIN || !whole(obj.hours, 1, FOCUS_HOURS_MAX)) return bad('time');
  if (obj.at < arrived - CLOCK_OFF_MS) return bad('clock'); // the clock of that machine is behind: every span would stand in the wrong minutes
  if (lastAt !== null && obj.at < lastAt) return bad('old');  // an older file after a newer one would take the newer spans away
  const n = obj.note;
  if (!isObject(n) || Object.keys(n).filter((k) => k !== 'first').sort().join() !== 'lastAway,lastWindow,titled,windows' || !((n.first ?? null) === null || whole(n.first, 0, Number.MAX_SAFE_INTEGER)) || !whole(n.windows, 0, Number.MAX_SAFE_INTEGER) || !whole(n.titled, 0, Number.MAX_SAFE_INTEGER) || !time(n.lastAway) || !time(n.lastWindow)) return bad('note');
  if (!Array.isArray(obj.spans) || obj.spans.length > SPANS_MAX) return bad('count');
  const window = { from: Math.max(obj.at - obj.hours * HOUR, (n.first ?? 0) * 1000), to: obj.at }, end = Math.min(obj.at, now), spans = [], names = new Set();
  for (const s of obj.spans) {
    if (!isObject(s) || Object.keys(s).sort().join() !== 'group,seconds,start') return bad('value');
    if (!GROUP_SENT(s.group) || !Number.isSafeInteger(s.start) || !whole(s.seconds, 1, obj.hours * 3600)) return bad('value');
    if (s.group !== null && names.add(s.group.trim()).size > NAMES_MAX) return bad('count'); // names of rules, never a name for each window
    const from = Math.max(s.start * 1000, window.from), to = Math.min((s.start + s.seconds) * 1000, end);
    if (to > from) spans.push({ from, to, name: s.group === null ? null : s.group.trim() }); // outside the window or after `at`: dropped, not a fault
  }
  spans.sort((a, b) => a.from - b.from || a.to - b.to || String(a.name).localeCompare(String(b.name)));
  return { at: obj.at, spans, window, note: { windows: n.windows, titled: n.titled, lastWindow: n.lastWindow, lastAway: n.lastAway }, empty: n.windows === 0 || n.lastAway === null };
}
// What the page says about the focus of a machine. at, note = of the last file that was TAKEN (null = none yet); fault = the word of the newest file when it was not taken.
// -> { why: word | null, since: ms | null }. The first that fits.
export function focusWhy({ at = null, note = null, fault: word = null }, now) {
  if (word) return { why: word, since: at };
  if (at === null || !note) return { why: 'file', since: null };
  if (now - at > STALE_MS) return { why: 'file', since: at };
  if (note.windows === 0) return { why: 'windows', since: at };
  if (note.titled === 0) return { why: 'titles', since: at };
  if (note.lastAway === null || at - note.lastAway * 1000 > FOCUS_SILENT_MS) return { why: 'away', since: note.lastAway === null ? at : note.lastAway * 1000 };
  if (note.lastWindow === null || at - note.lastWindow * 1000 > FOCUS_SILENT_MS) return { why: 'window', since: note.lastWindow === null ? at : note.lastWindow * 1000 };
  return { why: null, since: null };
}
// More rows of page slots than a person may keep: the whole call is refused.
export const slotsFull = () => fault('bad_time', `at most ${PAGE_ROWS_MAX} slots are kept; older ones go after 30 days`);
// The body of route 9. floor = nothing before this is taken (the time of the last "Delete"; 0 = none).
// -> { ticket, spans: [{ id, from, to, name }], dropped } or throws bad_time. A wrong shape refuses the whole body; a slot outside the kept time is dropped and counted.
export function slotsBody(b, now, floor = 0) {
  const no = (what) => { throw fault('bad_time', what); };
  if (!isObject(b) || Object.keys(b).sort().join() !== 'slots,ticket') no('send a ticket and slots');
  if (typeof b.ticket !== 'string' || !TICKET_RE.test(b.ticket)) no('a ticket is written T-0001');
  if (!Array.isArray(b.slots) || b.slots.length < 1 || b.slots.length > SLOTS_MAX) no(`send 1 to ${SLOTS_MAX} slots`);
  const seen = new Set(), spans = []; let dropped = 0;
  for (const p of b.slots) {
    if (!Array.isArray(p) || p.length !== 2 || !Number.isSafeInteger(p[0]) || p[0] < 0 || !whole(p[1], 1, SLOT_BEATS)) no(`a slot is [number, beats], beats 1 to ${SLOT_BEATS}`);
    if (seen.has(p[0])) no('a slot is sent once'); seen.add(p[0]);
    const from = p[0] * SLOT_MS;
    if (!Number.isSafeInteger(from) || from > now || from < now - SLOT_KEEP_H * HOUR || from < floor) { dropped++; continue; }
    spans.push({ id: idSlot(b.ticket, p[0]), from, to: Math.min(from + p[1] * (SLOT_MS / SLOT_BEATS), from + SLOT_MS), name: b.ticket });
  }
  return { ticket: b.ticket, spans, dropped };
}
// The group of a span: by what was sent. -> group id | null (null = Other, and the span is of the weakest kind).
// A ticket: its ticket member, else the repo of the ticket. A name: the group of that name, else a member of that name (repo, then session, then a free part).
export function spanGroup(name, { groups, ticketRepo = {} }) {
  if (typeof name !== 'string' || !key(name)) return null;
  const member = (kind, n) => groups.find((g) => (g.members ?? []).some((m) => m.kind === kind && key(m.name) === key(n)))?.id;
  if (TICKET_RE.test(name)) return member('ticket', name) ?? (Object.hasOwn(ticketRepo, name) ? member('repo', ticketRepo[name]) : undefined) ?? null;
  return groups.find((g) => key(g.name) === key(name))?.id ?? member('repo', name) ?? member('session', name) ?? member('name', name) ?? null;
}

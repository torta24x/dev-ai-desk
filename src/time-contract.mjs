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
// Bar  = { group, name, stage, usedMs, limitMin }   // today, per group the newest fired stage that is not closed and is still reached
// Sums are exact in whole ms: parts = their row, rows + other = totalMs. The page rounds only what it shows (hm).

// Exports: WINDOW_IDS, DEFAULT_ZONE, isWindowId(id), zoneOf(name), dayStart(now, zone), windowStart(id, now, zone) -> ms | null (all),
//   whenOf(facts) -> { at, kind, since? }, tagTarget(tagName, { known, hidden, base }) -> { branch, matched, hidden }, WHEN_KINDS, PRIORITY.
// Delta 2026-12-30 (T-0397, D19): the one date rule of a branch, the window start and the tag to branch match. Pure: no file, no git, no clock.
// facts of whenOf: { live, nocommits, created, pushed, commit, merged, closed, deleted: { at, since? } | null, archived, archivedCommit } (each a ms or null).
// Rules (check-r1 R5 and R8): never `now`, a file time or movedAt; a live ref is never dated by a deletion or a tag; archived-commit only when nothing else dates it.

// Delta 2026-12-31 (T-0402, D20): the day windows 1, 2, 3, 7, 14 and 30 roll; today stays for a page left open.
export const WINDOW_IDS = ['1', '2', '3', '7', '14', '30', 'all', 'today'];
export const DEFAULT_ZONE = 'UTC'; // T-0425: for a caller that names none; the reader gives branches.dayZone, else the zone of the desk
export const WHEN_KINDS = ['merged', 'closed', 'deleted', 'archived', 'archived-commit', 'pushed', 'commit', 'created'];
// Equal times: the earlier in this list wins (R5).
export const PRIORITY = ['deleted', 'archived', 'merged', 'closed', 'pushed', 'commit', 'created'];
const DAY = 86_400_000;

export const isWindowId = (id) => typeof id === 'string' && WINDOW_IDS.includes(id);
// A bad zone name falls back to `other`, never throws (R13).
export function zoneOf(name, other = DEFAULT_ZONE) {
  if (typeof name !== 'string' || !name) return other;
  try { new Intl.DateTimeFormat('en-GB', { timeZone: name }); return name; } catch { return other; }
}
// The start of the day that `now` falls in, in `zone`: ms since the epoch. A day of 23 or 25 hours is handled: the offset is read at the midnight itself.
const partsOf = (t, zone) => Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(t)).map((x) => [x.type, Number(x.value)]));
const localMs = (t, zone) => { const q = partsOf(t, zone); return Date.UTC(q.year, q.month - 1, q.day, q.hour, q.minute, q.second) + (((t % 1000) + 1000) % 1000); };
export function dayStart(now, zone = DEFAULT_ZONE) {
  const z = zoneOf(zone), q = partsOf(now, z), midnight = Date.UTC(q.year, q.month - 1, q.day);
  let t = midnight - (localMs(now, z) - now); // first guess: the offset of now
  t = midnight - (localMs(t, z) - t); // then the offset at that moment
  return t;
}
// today = since midnight in the zone (F6); a number of days rolls; all = null.
export function windowStart(id, now, zone = DEFAULT_ZONE) {
  if (id === 'today') return dayStart(now, zone);
  if (/^\d+$/.test(id)) return now - Number(id) * DAY;
  return null;
}

const ok = (v) => Number.isFinite(v) && v > 0;
// The latest known dated event. Events of a gone branch (deleted, archived) never apply to a live one (R8).
export function whenOf(f = {}) {
  const events = [], last = Number.isFinite(f.now) ? f.now + DAY : Infinity; // W5: an event more than a day ahead of now is a wrong clock, not a date
  const add = (kind, at, extra = {}) => { if (ok(at) && at <= last) events.push({ kind, at, ...extra }); };
  if (f.nocommits) { // its tip belongs to the base: the commit date is not its own
    add('created', f.created); if (!events.length) add('commit', f.commit);
  } else {
    add('merged', f.merged); add('closed', f.closed); add('pushed', f.pushed); add('commit', f.commit); add('created', f.created);
    if (!f.live) { if (f.deleted && ok(f.deleted.at)) add('deleted', f.deleted.at, ok(f.deleted.since) ? { since: f.deleted.since } : {}); else add('archived', f.archived); } // F1: a deletion the desk saw dates the branch, whatever tag it got: tag and delete are one clean-up
  }
  if (!events.length && !f.live && !f.nocommits) add('archived-commit', f.archivedCommit);
  if (!events.length) return { at: null, kind: null };
  events.sort((a, b) => b.at - a.at || PRIORITY.indexOf(a.kind) - PRIORITY.indexOf(b.kind));
  const { at, kind, since } = events[0];
  return since !== undefined ? { at, kind, since } : { at, kind };
}

const MMDD = /-(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])$/;
const dashed = (s) => s.replaceAll('/', '-');
const dashes = new WeakMap(); // the dashed form of each known name, made once for each set
function dashOf(known) {
  const m = dashes.get(known); if (m && m.of === known.size) return m.map;
  const map = new Map(); for (const k of known) map.set(dashed(k), [...(map.get(dashed(k)) ?? []), k]);
  dashes.set(known, { of: known.size, map }); return map;
}
// Which known branch does an archive tag name stand for? Known = live, merged, PR and ledger names (not tickets).
// Tries the full name, then the name without its first folder; for each: as written, without a valid -MMDD ending, then both with / as -.
// Two known names with the same dashed form: no match. No match: the name as written less a leading YYYY-MM-DD/. hidden(name) and base(name) are checks of the caller.
export function tagTarget(tag, { known = new Set(), hidden = () => false, base = () => false } = {}) {
  const name = String(tag).replace(/^archive\//, '');
  const byDash = dashOf(known);
  const first = name.includes('/') ? name.slice(name.indexOf('/') + 1) : null;
  let found = null, ambiguous = false;
  for (const c of [name, first].filter((x) => x)) {
    const forms = [c, c.replace(MMDD, '')].filter((x, i, a) => x && a.indexOf(x) === i);
    for (const form of forms) if (known.has(form)) { found = form; break; }
    if (!found) for (const form of forms) { const hit = byDash.get(dashed(form)); if (hit) { if (hit.length === 1) found = hit[0]; else ambiguous = true; break; } }
    if (found || ambiguous) break;
  }
  const shown = found ?? name.replace(/^\d{4}-\d{2}-\d{2}\//, '');
  const mark = (x) => x.split('/').some((s) => s.startsWith('pre-fold-'));
  const isHide = (x) => hidden(x) || mark(x) || base(x);
  return { branch: shown, matched: found !== null, hidden: isHide(shown) || isHide(name) };
}

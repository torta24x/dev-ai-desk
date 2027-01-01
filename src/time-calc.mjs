// T-0429 (My time): the minutes of a day per group. Pure: no file, no clock, no network; Intl only.
// The rules in words are in docs/my-time.md, the shapes in time-contract.mjs.
import { DEFAULTS, MIN, HOUR, NO_RULE, SLOT_MS, key, spanGroup, stagesOf, stateOf } from './time-contract.mjs';

export { stagesOf, stateOf };

// ---- The day: from the day start in the zone in use to the next one (23 or 25 h on a clock change) ----
const DAY = 24 * HOUR, clocks = new Map(), starts = new Map();
function offsetAt(ms, zone) {
  let f = clocks.get(zone);
  if (!f) clocks.set(zone, f = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }));
  const p = {}; for (const { type, value } of f.formatToParts(ms)) p[type] = Number(value);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
}
const plus = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
// The first moment at which the clock of the zone shows the day start of this day, or later when that hour is left out.
function startOf(day, zone, dayStart) {
  const id = `${zone} ${dayStart} ${day}`; let at = starts.get(id); if (at !== undefined) return at;
  const shown = Date.parse(`${day}T${dayStart}:00Z`), before = offsetAt(shown - DAY, zone), after = offsetAt(shown + DAY, zone);
  at = shown - before;
  if (before !== after) {
    let lo = shown - DAY, hi = shown + DAY; while (hi - lo > 1000) { const mid = Math.floor((lo + hi) / 2000) * 1000; if (offsetAt(mid, zone) === before) lo = mid; else hi = mid; }
    if (at >= hi) at = Math.max(hi, shown - after);
  }
  if (starts.size > 5000) starts.clear();
  starts.set(id, at); return at;
}
const whole = (settings) => { const s = { ...DEFAULTS, ...settings }; return { ...s, zone: s.zone ?? 'UTC' }; };
export function dayBounds(day, settings) {
  const s = whole(settings); return { from: startOf(day, s.zone, s.dayStart), to: startOf(plus(day, 1), s.zone, s.dayStart) };
}
export function dayOf(ms, settings) {
  const s = whole(settings); let day = plus(new Date(ms + offsetAt(ms, s.zone)).toISOString().slice(0, 10), 1);
  while (startOf(day, s.zone, s.dayStart) > ms) day = plus(day, -1);
  return day;
}

// ---- The group of a moment: its ticket, the repo of its ticket, its session, its repo ----
function finder(groups, ticketRepo = {}) {
  const of = new Map(); for (const g of groups) for (const m of g.members ?? []) if (m.kind !== 'name') of.set(`${m.kind} ${key(m.name)}`, g.id);
  const look = (kind, name) => (name ? of.get(`${kind} ${key(name)}`) : undefined);
  return (m) => look('ticket', m.ticket) ?? (m.ticket && Object.hasOwn(ticketRepo, m.ticket) ? look('repo', ticketRepo[m.ticket]) : undefined) ?? look('session', m.session) ?? look('repo', m.repo) ?? null;
}
export const groupOf = (moment, { groups, ticketRepo }) => finder(groups, ticketRepo)(moment);

const partOf = (m) => (m.kind === 'page' ? ['page', m.page ?? 'board'] : m.ticket ? ['ticket', m.ticket] : m.repo ? ['repo', m.repo] : m.session ? ['session', m.session] : ['repo', '(no repo)']);

// How far outside a day a moment can still change it.
export const reachMs = (settings) => { const s = whole(settings); return Math.max(s.gapMin, s.leadMin, s.eachMin) * MIN; };
// When a timer stops by itself: at its longest time or at the next day start.
export function timerEnd(from, settings) { const s = whole(settings); return Math.min(from + s.timerMaxMin * MIN, dayBounds(dayOf(from, s), s).to); }

// ---- Pieces [a, b, ...]: whole ms, sorted, none over another ----
// The parts of the pieces that lie outside taken. Both lists are sorted and disjoint.
function cut(pieces, taken) {
  const out = [];
  for (const [a, b, ...rest] of pieces) {
    let lo = 0, hi = taken.length, at = a;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (taken[mid][1] <= a) lo = mid + 1; else hi = mid; }
    for (; lo < taken.length && taken[lo][0] < b; lo++) { if (taken[lo][0] > at) out.push([at, taken[lo][0], ...rest]); at = taken[lo][1]; }
    if (at < b) out.push([at, b, ...rest]);
  }
  return out;
}
const together = (x, y) => x.concat(y).sort((p, q) => p[0] - q[0]);
// Spans that may lie over each other -> pieces [a, b, span]: the span that began last has the stretch (same start: the greater machine, then id).
// What is outside [from, to] is left out; the real start still decides. One sweep: a stack has the newest span on top, one that is over is dropped when it comes up.
function winners(spans, from, to) {
  const order = (x, y) => x.from_at - y.from_at || (x.machine === y.machine ? 0 : x.machine < y.machine ? -1 : 1) || (x.id < y.id ? -1 : 1);
  const out = [], stack = []; let at = from;
  const upTo = (end) => {
    while (stack.length && at < end) { const s = stack.at(-1), b = Math.min(s.to_at, end); if (b > at) { out.push([at, b, s]); at = b; } if (s.to_at <= at) stack.pop(); }
    at = Math.max(at, end);
  };
  for (const s of [...spans].sort(order)) if (s.to_at > from && s.from_at < to) { upTo(Math.max(s.from_at, from)); stack.push(s); }
  upTo(to); return out;
}

// Page slots -> pieces. A slot says how long, not when: the slots of one 5 minute window lie one after the other from its start, in the order of their tickets' names, and end with it.
function beside(slots, from, to) {
  const windows = new Map(), out = []; for (const s of slots) { const w = Math.floor(s.from_at / SLOT_MS) * SLOT_MS; windows.set(w, [...(windows.get(w) ?? []), s]); }
  for (const [w, list] of [...windows].sort((x, y) => x[0] - y[0])) {
    let at = w;
    for (const s of list.sort((x, y) => (x.name === y.name ? 0 : x.name < y.name ? -1 : 1) || (x.id < y.id ? -1 : 1))) {
      const end = Math.min(at + s.to_at - s.from_at, w + SLOT_MS), a = Math.max(at, from), b = Math.min(end, to); if (b > a) out.push([a, b, s]); at = end;
    }
  }
  return out;
}

// moments: rows of time-contract.mjs section 5. manual: [{ grp, kind: 'timer' | 'add', from_at, to_at, min }].
// spans: rows of section 8. One minute counts once. The strongest first: timer, focus with a group, page slot, messages and looks, focus with no group.
export function minutes({ day, now, moments, manual = [], groups, settings, ticketRepo = {}, spans = [] }) {
  const s = whole(settings), { from, to } = dayBounds(day, s), reach = reachMs(s), gapMs = s.gapMin * MIN;
  const rows = new Map(groups.map((g) => [g.id, { id: g.id, ms: 0, parts: new Map() }])), other = { ms: 0, parts: new Map() };
  const partIn = (row, kind, name) => { const k = `${kind} ${key(name)}`; let p = row.parts.get(k); if (!p) row.parts.set(k, p = { kind, name, ms: 0, n: 0, first: null, last: null }); return p; };
  const give = (row, kind, name, ms) => { const p = partIn(row, kind, name); p.ms += ms; row.ms += ms; return p; };
  const seen = (p, at, end = at) => { p.n++; p.first = Math.min(p.first ?? at, at); p.last = Math.max(p.last ?? end, end); };

  // Timers first: they win over every moment of the same minutes. Only a running one is cut at its longest time.
  const timers = []; let running = null, free = -Infinity;
  for (const t of manual.filter((x) => x.kind === 'timer' && rows.has(x.grp)).sort((a, b) => a.from_at - b.from_at)) {
    const last = timerEnd(t.from_at, s), end = t.to_at ?? Math.min(now, last), a = Math.max(t.from_at, from, free), b = Math.min(end, to);
    if (t.to_at == null && now >= t.from_at && now < last) running = { grp: t.grp, from: t.from_at };
    if (b > a) { timers.push([a, b]); free = b; seen(give(rows.get(t.grp), 'timer', 'timer', b - a), a, b); }
  }

  // Then the spans that are stronger than a message.
  const names = new Map(), rowOf = (s) => { if (!names.has(s.name)) names.set(s.name, rows.get(spanGroup(s.name, { groups, ticketRepo })) ?? null); return names.get(s.name); };
  const until = Math.min(to, now), lay = (pieces, kind) => {
    const gave = new Set();
    for (const [a, b, s] of pieces) {
      const p = give(rowOf(s) ?? other, kind, s.name ?? NO_RULE, b - a);
      if (!gave.has(s)) { gave.add(s); p.n++; } p.first = Math.min(p.first ?? a, a); p.last = Math.max(p.last ?? b, b);
    }
    return pieces;
  };
  const focus = spans.filter((s) => s.source === 'mac-focus'), slots = spans.filter((s) => s.source === 'page'); let taken = timers;
  taken = together(taken, lay(cut(winners(focus.filter((s) => rowOf(s)), from, until), taken), 'focus'));
  taken = together(taken, lay(cut(beside(slots, from, until), taken), 'ourpage'));
  const chain = []; // what the messages and looks got

  const notCounted = { relay: 0, unclear: 0, unclearUntil: null }, ids = new Set(), counted = [];
  for (const m of moments) {
    if (m.at < from - reach || m.at > to + reach || ids.has(m.id)) continue; ids.add(m.id);
    if (m.relay === 0) { counted.push(m); continue; }
    if (m.at < from || m.at >= to) continue;
    if (m.relay === 1) notCounted.relay++; else { notCounted.unclear++; notCounted.unclearUntil = Math.max(notCounted.unclearUntil ?? m.at, m.at); }
  }
  counted.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));

  const find = finder(groups, ticketRepo); let before = null, named = null; // named: the last moment that says a group by itself
  for (const m of counted) {
    const bare = m.kind === 'page' && !m.ticket, grp = !bare ? find(m) : s.pageRule === 'last' && named && m.at - named.at <= gapMs ? named.grp : null;
    if (!bare) named = { at: m.at, grp };
    const p = before ?? -Infinity, each = s.eachMin > 0 && m.kind !== 'page';
    const start = each ? Math.max(p, m.at - s.eachMin * MIN) : m.at - p <= gapMs ? p : Math.max(p, m.at - (m.kind === 'page' ? 0 : s.leadMin * MIN));
    before = m.at;
    const a = Math.max(start, from), b = Math.min(m.at, to), inside = m.at >= from && m.at < to, free = b > a ? cut([[a, b]], taken) : [], ms = free.reduce((n, [x, y]) => n + y - x, 0);
    if (!inside && ms === 0) continue;
    for (const x of free) chain.push(x);
    const part = give(rows.get(grp) ?? other, ...partOf(m), ms); if (inside) seen(part, m.at);
  }

  // A focus with no group says the least: it gets only what nothing else took.
  lay(cut(winners(focus.filter((s) => !rowOf(s)), from, until), together(taken, chain)), 'focus');

  // Minutes by hand last: they may take away, but a row never falls below 0.
  const added = new Map(); for (const x of manual) if (x.kind === 'add' && rows.has(x.grp) && x.from_at >= from && x.from_at < to) added.set(x.grp, [...(added.get(x.grp) ?? []), x]);
  for (const [grp, list] of added) {
    const row = rows.get(grp), p = give(row, 'added', 'added', Math.max(-row.ms, list.reduce((n, x) => n + x.min, 0) * MIN)); for (const x of list) seen(p, x.from_at);
  }

  const shown = (r) => ({ ms: r.ms, parts: [...r.parts.values()].sort((a, b) => b.ms - a.ms || (a.first ?? 0) - (b.first ?? 0)) });
  const list = [...rows.values()].map((r) => ({ id: r.id, ...shown(r) }));
  return { day, totalMs: list.reduce((n, r) => n + r.ms, 0) + other.ms, groups: list, other: shown(other), notCounted, running };
}

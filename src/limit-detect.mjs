// T-0248 step 1 (Detect): classify pane or agent-result text as a usage limit, expiry, rate limit or other stop.
// Owner words (2026-12-24): "As soon as you hit the limit, let me know. I'll ... reset the account for this."
// Leaf: imports nothing. Same file is copied byte for byte into the hem-account-switch skill bin (ACC-T9).
// Rules: PLAN 5.1 with check-r1 C3 (NOT_MODEL, NOT_USAGE, leading digit, rate limit reached, bare number).
// A weak hit (talk about limits) and a warning are never a stop.

// cc-watchdog STOP_RE, byte for byte (cc-watchdog line 14). T-0249: it sees "hit your Fable limit" (was PLAN FINDING 1).
export const WATCHDOG_STOP_RE = 'usage limit|limit reached|hit your ([a-z0-9.-]+ ){0,2}limit|limit will reset|session expired|run /login|please log in|api error|overloaded|rate.limit|connection error|internal server error';
// A name in front of "limit" that is one of these words is the whole account, not a model.
export const NOT_MODEL = ['usage', 'weekly', 'daily', 'monthly', 'session', '5-hour', 'five-hour', 'hourly', 'plan', 'account', 'spending'];
// A name in front of "limit" that is one of these words is not a usage limit (context, token and so on).
export const NOT_USAGE = ['context', 'token', 'turn', 'output', 'tool', 'file', 'size', 'length', 'depth', 'retry', 'time'];
export const KINDS = ['usage-limit', 'expiry', 'rate-limit', 'other', 'warning', 'none'];
// Same text as src/sessions.mjs BUSY (not imported: the leaf imports nothing).
export const BUSY = /esc to interrupt/i;

const RANK = { 'usage-limit': 4, expiry: 3, 'rate-limit': 2, other: 1 };
const LOOK = 15, LINE_MAX = 200, DAY = 86_400_000;
const STOP_RE = new RegExp(WATCHDOG_STOP_RE, 'i');
const WARNING = /\bapproaching (?:your )?(?:usage )?limit\b|\b\d{1,3}% of (?:your )?(?:usage |weekly |session )?limit\b/i;
const HIT_YOUR = /\byou(?:'|’)?ve hit your (?:([A-Za-z0-9][A-Za-z0-9. -]{0,23}?) )?limit\b/i;
const USAGE_REACHED = /\b(?:claude )?usage limit reached\b/i;
const WINDOW_REACHED = /\b(5-hour|five-hour|weekly|daily|session) limit reached\b/i;
// Model name rule: a capital first letter (CLI model names are capitalised) and not a common word, so talk such as
// "about limit reached" in a pane is weak, not a model stop. Narrower than PLAN 5.1 rule 4 (which is /i).
const NAME_REACHED = /\b([A-Z][A-Za-z0-9.]{1,15}) [Ll]imit [Rr]eached\b/;
const NOT_NAME = ['the', 'your', 'my', 'our', 'a', 'an', 'this', 'that', 'no', 'any', 'about', 'when', 'if'];
const WILL_RESET = /\blimit will reset at\b/i;
const EXPIRY = /\bAPI Error:? \(?401\b|OAuth token has expired|authentication_error|\bplease run \/login\b|^\s*session expired\b/i;
const RATE = /\bAPI Error:? \(?429\b|rate_limit_error|\brate limit reached\b/i;
const OTHER = /\bAPI Error:? \(?(?:5\d\d)\b|overloaded_error|\bAPI Error:? \(?Connection error/i;
const MON = '(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\\.?';
const RESET = new RegExp(`\\bresets?(?: at)?\\s+((?:${MON} \\d{1,2},? )?\\d{1,2}(?::\\d{2})?\\s?(?:am|pm)?)(?![\\w:])(?:\\s*\\(([A-Za-z_]+\\/[A-Za-z0-9_+-]+)\\))?`, 'i');
// Any reset phrase that RESET does not read ("resets in 3 hours"): text kept, time not guessed.
const RESET_LOOSE = /\bresets?(?: at)?\s+([^()·∙|]{1,40}?)\s*(?:\(|[·∙|]|\.(?:\s|$)|$)/i;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

// CSI and other escape sequences out; other control characters dropped (new line and tab kept).
export function stripAnsi(text) {
  return String(text ?? '')
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '')
    .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, '')
    .replace(/\x1b[@-_]/g, '')
    .replace(/[\x00-\x08\x0b-\x1f\x7f\x9b]/g, '');
}

const words = (s) => String(s).toLowerCase().split(/\s+/).filter(Boolean);
const inList = (s, list) => words(s).some((w) => list.includes(w));

// One line -> { kind, strong, scope, notUsage } or null. First strong rule wins; NOT_USAGE stops the usage rules.
const NOT_USAGE_RE = new RegExp(`\\b(?:${NOT_USAGE.join('|')})s? limit\\b`, 'i');
function strongOf(line) {
  let notUsage = NOT_USAGE_RE.test(line) && !HIT_YOUR.test(line);
  const usage = (scope) => ({ kind: 'usage-limit', strong: true, scope, notUsage: false });
  const m1 = HIT_YOUR.exec(line);
  if (m1) {
    const name = m1[1]?.trim();
    if (!name) return usage('account');
    if (inList(name, NOT_USAGE)) notUsage = true;
    else return usage(inList(name, NOT_MODEL) ? 'account' : `model:${name}`);
  }
  if (!notUsage && USAGE_REACHED.test(line)) return usage('account');
  if (!notUsage && WINDOW_REACHED.test(line)) return usage('account');
  if (!notUsage && !RATE.test(line)) {
    const m4 = NAME_REACHED.exec(line);
    if (m4 && !NOT_NAME.includes(m4[1].toLowerCase())) {
      if (inList(m4[1], NOT_USAGE)) notUsage = true;
      else return usage(inList(m4[1], NOT_MODEL) ? 'account' : `model:${m4[1]}`);
    }
  }
  if (!notUsage && WILL_RESET.test(line)) return usage('account');
  if (EXPIRY.test(line)) return { kind: 'expiry', strong: true, scope: null, notUsage };
  if (RATE.test(line)) return { kind: 'rate-limit', strong: true, scope: null, notUsage };
  if (OTHER.test(line)) return { kind: 'other', strong: true, scope: null, notUsage };
  return notUsage ? { kind: 'none', strong: false, scope: null, notUsage } : null;
}

const WEAK = [
  [/usage limit|limit reached|hit your limit|limit will reset/i, 'usage-limit'],
  [/session expired|run \/login|please log in/i, 'expiry'],
  [/rate.limit/i, 'rate-limit'],
  [/api error|overloaded|connection error|internal server error/i, 'other'],
];

// A STOP_RE line with no strong rule -> its best weak kind. A NOT_USAGE line gives no weak usage-limit.
function weakOf(line, notUsage) {
  if (!STOP_RE.test(line)) return null;
  for (const [re, kind] of WEAK) {
    if (kind === 'usage-limit' && notUsage) continue;
    if (re.test(line)) return { kind, strong: false, scope: null };
  }
  return null;
}

function lineKind(line) {
  if (WARNING.test(line)) return { kind: 'warning', strong: false, scope: null };
  const s = strongOf(line);
  if (s && s.kind !== 'none') return s;
  return weakOf(line, Boolean(s?.notUsage));
}

// Offset (ms) of the zone at an instant: wall time in the zone minus UTC.
function zoneOffset(ts, tz) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric',
    day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
  const p = Object.fromEntries(f.formatToParts(new Date(ts)).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - Math.floor(ts / 1000) * 1000;
}
function wallToEpoch(y, mo, d, h, mi, tz) {
  const guess = Date.UTC(y, mo, d, h, mi);
  let t = guess - zoneOffset(guess, tz);
  t = guess - zoneOffset(t, tz);
  return t;
}
function wallParts(ts, tz) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: 'numeric', day: 'numeric' });
  const p = Object.fromEntries(f.formatToParts(new Date(ts)).map((x) => [x.type, x.value]));
  return { y: +p.year, mo: +p.month - 1, d: +p.day };
}
function validZone(tz) {
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; }
}

// "Dec 25, 2:30pm" / "3:30am" / "21:00" -> epoch ms in zone, or null. A bare number (no am/pm, no colon) is null.
export function parseReset(text, zone, now) {
  const m = /^(?:([A-Za-z]+)\.? (\d{1,2}),? )?(\d{1,2})(?::(\d{2}))?\s?(am|pm)?$/i.exec(String(text ?? '').trim());
  if (!m || !zone || !validZone(zone)) return null;
  const [, mon, day, hh, mm, ap] = m;
  if (!ap && mm === undefined) return null;
  let h = Number(hh); const mi = mm === undefined ? 0 : Number(mm);
  if (mi > 59) return null;
  if (ap) { if (h < 1 || h > 12) return null; h = (h % 12) + (ap.toLowerCase() === 'pm' ? 12 : 0); }
  else if (h > 23) return null;
  if (mon) {
    const mo = MONTHS.indexOf(mon.slice(0, 3).toLowerCase()); const d = Number(day);
    if (mo < 0 || d < 1 || d > 31) return null;
    const y0 = wallParts(now, zone).y;
    const cands = [y0 - 1, y0, y0 + 1].map((y) => wallToEpoch(y, mo, d, h, mi, zone)).filter((t) => t >= now - DAY);
    return cands.length ? Math.min(...cands) : null;
  }
  const w = wallParts(now, zone);
  for (let add = 0; add < 3; add++) {
    const t = wallToEpoch(w.y, w.mo, w.d + add, h, mi, zone);
    if (t > now) return t;
  }
  return null;
}

function resetOf(line, { now, tz }) {
  const m = RESET.exec(line);
  if (m) {
    const resetText = m[1].trim(); const resetTz = m[2] && validZone(m[2]) ? m[2] : null;
    const zone = m[2] ? resetTz : (tz || Intl.DateTimeFormat().resolvedOptions().timeZone);
    return { resetText, resetTz, resetsAt: parseReset(resetText, zone, now) };
  }
  const l = RESET_LOOSE.exec(line);
  if (l && l[1].trim()) return { resetText: l[1].trim(), resetTz: null, resetsAt: null };
  return { resetText: null, resetTz: null, resetsAt: null };
}

const clip = (s) => s.trim().slice(0, LINE_MAX);

// Any text (pane capture or agent result) -> one verdict over its last 15 non-blank lines.
export function classify(text, { now = Date.now(), tz = null } = {}) {
  const lines = stripAnsi(text).split(/\r?\n/).filter((l) => l.trim()).slice(-LOOK);
  const busy = lines.some((l) => BUSY.test(l));
  let best = null, warn = null;
  lines.forEach((line, i) => {
    const k = lineKind(line);
    if (!k) return;
    if (k.kind === 'warning') { warn = { i, line }; return; }
    const score = (k.strong ? 10 : 0) + RANK[k.kind];
    if (!best || score >= best.score) best = { ...k, score, i, line };
  });
  const none = { kind: 'none', strong: false, scope: null, line: null, busy, stopped: false, resetText: null, resetTz: null, resetsAt: null };
  if (best && best.strong) {
    let r = resetOf(best.line, { now, tz });
    if (!r.resetText && lines[best.i + 1]) r = resetOf(lines[best.i + 1], { now, tz });
    return { kind: best.kind, strong: true, scope: best.kind === 'usage-limit' ? best.scope : null, line: clip(best.line),
      busy, stopped: !busy, ...r };
  }
  if (warn) return { ...none, kind: 'warning', line: clip(warn.line), ...resetOf(warn.line, { now, tz }) };
  if (best) return { ...none, kind: best.kind, line: clip(best.line) };
  return none;
}

const pctOf = (b) => (b && Number.isFinite(b.pct) ? b.pct : null);
const atOf = (b) => (b && Number.isFinite(b.resetsAt) ? b.resetsAt : null);
const rowsOf = (view, machine) => (Array.isArray(view?.accounts) ? view.accounts : [])
  .filter((r) => r && typeof r === 'object' && r.stale !== true && (machine == null || r.machine === machine));

// Third source: a usage row at or over fullPct is a usage limit even with no pane text.
export function fromUsage(view, { machine = null, fullPct = 100 } = {}) {
  for (const r of rowsOf(view, machine)) {
    const five = pctOf(r.fiveHour), week = pctOf(r.week);
    if (five !== null && five >= fullPct) return { kind: 'usage-limit', scope: 'account', window: '5h', pct: five, resetsAt: atOf(r.fiveHour) };
    if (week !== null && week >= fullPct) return { kind: 'usage-limit', scope: 'account', window: '7d', pct: week, resetsAt: atOf(r.week) };
  }
  return null;
}

// The 5 h and 7 d figures of one machine's row (numbers or null).
export function usageFigures(view, machine) {
  const r = rowsOf(view, machine ?? null)[0];
  return {
    fiveHourPct: pctOf(r?.fiveHour), weekPct: pctOf(r?.week),
    fiveHourResetsAt: atOf(r?.fiveHour), weekResetsAt: atOf(r?.week),
    at: Number.isFinite(r?.at) ? r.at : null, note: typeof r?.note === 'string' ? r.note : null,
  };
}

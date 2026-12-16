// The CI tab's pure helpers (T-0112): which log lines are errors, durations, times, state labels and the stage
// squares of a list row. It also holds the element builder (makeH, given a doc by the caller) and the timer (every).
// No global DOM and no imports, so node runs it as is (DCI-T14) and the page and tests share it.

// A line that reads as an error in vitest, pnpm, playwright, replay and nightly logs (plan section 5).
// Summary lines that count zero failures are never errors, though they hold the words.
const ERROR_RES = [
  /\bERR!/, /\bError:/, /\b(Assertion|Type|Reference|Syntax)Error\b/, /^\s*(FAIL|✗|×|✘)(?=\s|$)/, /── RED/, /\bRED\s*$/,
  /\bexit [1-9]\d*/, /ELIFECYCLE/, /Timed out|timed out/, /\bFAILED\b/, /ENOSPC/, /Segmentation fault/,
];
const NOT_ERROR = /\b0 failed\b|\b0 errors\b/;
export function isErrorLine(line) {
  const s = String(line ?? '');
  if (NOT_ERROR.test(s)) return false;
  return ERROR_RES.some((re) => re.test(s));
}

// Text into lines: \n or \r\n, inner empty lines kept, no empty last line for a trailing newline.
export function splitLines(text) {
  const s = String(text ?? '');
  if (!s) return [];
  const lines = s.split(/\r?\n/);
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
}

const pad = (n) => String(n).padStart(2, '0');
// Seconds as `1h 02m 05s`, `4m 07s`, `9s`; nothing for an unknown duration.
export function fmtDuration(seconds) {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) return '';
  const t = Math.floor(seconds);
  const h = Math.floor(t / 3600); const m = Math.floor((t % 3600) / 60); const s = t % 60;
  if (h) return `${h}h ${pad(m)}m ${pad(s)}s`;
  if (m) return `${m}m ${pad(s)}s`;
  return `${s}s`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// A time in the browser's local time: today = hh:mm:ss, another day = `7 Dec 23:24`. The page puts the ISO time in the title.
export function fmtWhen(iso, now = Date.now()) {
  const ms = Date.parse(iso ?? '');
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms); const today = new Date(now);
  const clock = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const sameDay = d.getFullYear() === today.getFullYear() && d.getMonth() === today.getMonth() && d.getDate() === today.getDate();
  return sameDay ? `${clock}:${pad(d.getSeconds())}` : `${d.getDate()} ${MONTHS[d.getMonth()]} ${clock}`;
}

const LABELS = { queued: 'Queued', running: 'Running', passed: 'Passed', failed: 'Failed', cancelled: 'Cancelled', pending: 'Pending', skipped: 'Skipped', warned: 'Warned' };
export function stateLabel(state) {
  return LABELS[state] ?? (state ? String(state) : 'Unknown');
}

// One small square per stage of a list row, same order: its state (a class name the page knows) and a title to read.
export function stageSquares(stages) {
  return (stages ?? []).map((s) => {
    const state = LABELS[s.state] ? s.state : 'pending';
    const took = fmtDuration(s.seconds);
    const shards = s.shards > 1 ? ` · ${s.shards} shards` : '';
    return { group: String(s.group ?? ''), state, title: `${s.group}: ${stateLabel(state)}${took ? ` · ${took}` : ''}${shards}` };
  });
}

// every(fn, ms) -> cancel: the page's repeating timer.
export const every = (fn, ms) => { const id = setInterval(fn, ms); return () => clearInterval(id); };

// makeH(doc) -> h(tag, props, ...kids): builds one element. text goes in as text, never markup.
export const makeH = (doc) => (tag, props = {}, ...kids) => {
  const n = doc.createElement(tag);
  const { className, text, data, attrs, on, ...rest } = props;
  if (className) n.className = className;
  if (text != null) n.textContent = String(text);
  for (const [k, v] of Object.entries(data ?? {})) if (v != null) n.dataset[k] = String(v);
  for (const [k, v] of Object.entries(attrs ?? {})) if (v != null) n.setAttribute(k, String(v));
  for (const [k, fn] of Object.entries(on ?? {})) n.addEventListener(k, fn);
  Object.assign(n, rest);
  for (const k of kids) if (k != null && k !== '') n.append(k);
  return n;
};

// The CI tab's pure helpers (T-0112): which log lines are errors, durations, times and state labels.
// It also holds the element builder (makeH, given a doc by the caller) and the timer (every).
// The words and the state table are the same for local and GitHub runs (T-0329).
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

// One table for every state of a run, a job or a step, for both sources (T-0329, plan 4.4, ruling R1): its word and its
// class. ci.css draws the icon and the colour of the class. A state the page does not know reads as unknown, never as passed.
export const STATE_VIEW = Object.freeze(Object.fromEntries([['queued', 'Queued'], ['running', 'Running'], ['passed', 'Passed'], ['failed', 'Failed'],
  ['cancelled', 'Cancelled'], ['pending', 'Pending'], ['skipped', 'Skipped'], ['warned', 'Warned'], ['unknown', 'Unknown']]
  .map(([state, word]) => [state, Object.freeze({ word, cls: state })])));
const viewOf = (state) => (Object.hasOwn(STATE_VIEW, String(state)) ? STATE_VIEW[state] : STATE_VIEW.unknown);
export const stateClass = (state) => viewOf(state).cls;
export const stateLabel = (state) => viewOf(state).word;
export const iconOf = (state) => `ciicon ${stateClass(state)}`;

// ---- the words of a run, the same for a local and a GitHub one (T-0329). null = the source does not record it: left out ----
// An answer of before T-0329 has no origin, title or workflow: it is a local run, its name and its kind stand in (R6).
export const originOf = (run) => (run?.origin === 'github' ? 'github' : 'local');
export const SOURCE_WORD = Object.freeze({ local: 'Local', github: 'GitHub' });
export const titleOf = (run) => String(run.title ?? run.name ?? run.workflow ?? run.id);
export const workflowOf = (run) => String(run.workflow ?? run.kind ?? '');
export const sha7 = (run) => String(run?.sha ?? '').slice(0, 7);

const timeOf = (iso) => { const ms = Date.parse(iso ?? ''); return Number.isFinite(ms) ? new Date(ms) : null; };
// `28 Dec 08:47`, always with its day: it stands where GitHub has the run number.
export function fmtStamp(iso) { const d = timeOf(iso); return d ? `${d.getDate()} ${MONTHS[d.getMonth()]} ${fmtClock(iso)}` : ''; }
function fmtClock(iso) { const d = timeOf(iso); return d ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : ''; }
export function fmtAge(iso, now = Date.now()) {
  const d = timeOf(iso); if (!d) return '';
  const min = Math.floor((now - d.getTime()) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  return min < 1440 ? `${Math.floor(min / 60)}h ago` : `${Math.floor(min / 1440)}d ago`;
}

// What started the run. A local replay is not a push by a person, so it says "replayed" (R8).
export function eventWords(run) {
  const sha = sha7(run); const event = run.event ?? null;
  if (originOf(run) === 'local') {
    if (run.kind === 'nightly') return 'Scheduled';
    if (run.kind === 'replay') return `${sha ? `Commit ${sha} replayed` : 'Replayed'}${event ? ` (${event})` : ''}`;
  }
  if (event === 'push') return sha ? `Commit ${sha} pushed` : 'Pushed';
  if (event === 'pull_request') return run.pr?.number ? `Pull request #${run.pr.number}` : 'Pull request';
  if (event === 'schedule') return 'Scheduled';
  if (event === 'workflow_dispatch') return 'Manually run';
  return event === null ? '' : String(event);
}
// `#2321`, or the start of a local run: it has no number.
export const numberOf = (run) => (run.number != null ? `#${run.number}` : originOf(run) === 'local' ? fmtStamp(run.startedAt) : '');
export function runLine2(run) {
  const what = [run.repo, workflowOf(run), numberOf(run)].filter(Boolean).join(' ');
  const why = [eventWords(run), run.actor ? `by ${run.actor}` : ''].filter(Boolean).join(' ');
  return why ? `${what}: ${why}` : what;
}

// The state of the GitHub read in one line (plan 4.5); nothing for a guest, whose answer has no `github`.
export function githubLine(g, now = Date.now()) {
  if (!g) return '';
  const read = g.readAt ? `read ${fmtAge(g.readAt, now)}` : 'not read yet';
  const rows = g.readAt ? `, rows from ${fmtClock(g.readAt)}` : ', no rows yet';
  if (g.state === 'off') return 'GitHub off';
  if (g.state === 'slow') return `GitHub slowed: ${g.left == null ? '' : `${Number(g.left).toLocaleString('en-US')} calls left, `}${read}`;
  if (g.state === 'paused') {
    const why = Number(g.used) >= Number(g.perHour) ? `${g.used} of ${g.perHour} calls this hour` : g.left == null ? 'limit not known' : 'limit low';
    return `GitHub paused: ${why}${rows}${g.next ? `, next read ${fmtClock(g.next)}` : ''}`;
  }
  if (g.state === 'failed') return `GitHub not read: ${g.why ?? 'no answer'}${rows}`;
  return g.state === 'ok' && g.readAt ? `GitHub ${read}` : 'GitHub: reading';
}

// A link out of the desk: GitHub over https in plain ASCII, or none.
export const githubUrl = (url) => (typeof url === 'string' && /^https:\/\/github\.com\/[\x21-\x7e]+$/.test(url) ? url : null);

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

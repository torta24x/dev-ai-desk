// Δ 2026-12-25 (T-0252): when a loop starts (the cron table) and when it last ran (its log), for the diagrams of the Docs tab.
// Runs in the docs worker. The cron table also holds private jobs: only the schedule of a line leaves, never a word of its command.
// A job that starts and does nothing must show: of its newest log only yes or no leaves, never the line.
//   cronOf(lines, { cron, flag, say }) -> { text, code }      lines null = the table could not be read
//   lastOf(path, { starts, ends, trouble, within }, fs, now) -> { text, t, code, note?, due? }
//     within = hours: an older log is late (beside another code: as a note), and no log at all is due.
//     path = a file, or a folder whose newest fitting plain file counts. t = ms. trouble is only for logs with one file for each run.
//   code: null | nocron | nolog | trouble | late | unread. The words of a mark are made in docs-graphs.mjs. Neither throws, neither logs.
import { join } from 'node:path';

const SHOWN = 3, WORDS = 28, MAX_ENTRIES = 2000, TAIL = 65536;
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const NICK = { '@reboot': 'at start', '@daily': 'daily 00:00', '@midnight': 'daily 00:00', '@weekly': 'Sunday 00:00', '@hourly': 'each hour', '@monthly': 'day 1 of each month 00:00', '@yearly': 'each 1 Jan 00:00', '@annually': 'each 1 Jan 00:00' };
const PART = String.raw`(?:\*|\d{1,2}(?:-\d{1,2})?|[A-Za-z]{3}(?:-[A-Za-z]{3})?)(?:\/\d{1,2})?`;
const FIELD = new RegExp(`^${PART}(?:,${PART})*$`);
const two = (n) => String(n).padStart(2, '0');
const escape = (s) => s.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');

// What does not look like a schedule is no job: a broken line must not show its words in the place of the 5 fields.
function jobOf(line) {
  const nick = /^\s*(@[a-z]+)\s+(.+)$/.exec(line); if (nick) return Object.hasOwn(NICK, nick[1]) ? { when: NICK[nick[1]], command: nick[2] } : null;
  const m = /^\s*(\S+)\s+(\S+)\s+(\S+)\s+(\S+)\s+(\S+)\s+(.+)$/.exec(line); if (!m) return null;
  const fields = m.slice(1, 6); return fields.every((f) => FIELD.test(f)) ? { when: wordsOf(fields), command: m[6] } : null;
}
// One field as its sorted numbers; null = not a field that can be said.
function numbersOf(field, low, high, names = []) {
  const all = new Set(), at = (w) => (/^\d+$/.test(w) ? +w : names.findIndex((n) => n.slice(0, 3).toLowerCase() === w.toLowerCase()));
  for (const part of field.split(',')) {
    const [span, step = '1'] = part.split('/'), ends = span === '*' ? [low, high] : span.split('-').map(at), [from, to = step === '1' ? from : high] = ends;
    if (!(+step > 0) || from < low || to > high || from > to) return null; for (let n = from; n <= to; n += +step) all.add(n);
  }
  return [...all].sort((x, y) => x - y);
}
// 0, 5, 10 ... round the whole clock -> 5. "*/7" starts again at 0 and is not even: null.
const evenOf = (list, size) => (list.every((n, i) => n * list.length === i * size) ? size / list.length : null);
function daysOf(week) {
  const numbers = numbersOf(week, 0, 7, DAYS.slice(0, 7)); if (!numbers) return null;
  const days = [...new Set(numbers.map((n) => n || 7))].sort((x, y) => x - y), first = days[0], end = days.at(-1); if (days.length === 7) return 'daily';
  return days.length > 2 && end - first === days.length - 1 ? `${DAYS[first]} to ${DAYS[end]}` : days.map((d) => DAYS[d]).join(', ');
}
function dateOf(day, month, week) {
  if (day === '*' && month === '*') return daysOf(week); if (week !== '*' || !/^\d+$/.test(day) || +day < 1 || +day > 31) return null;
  return month === '*' ? `day ${+day} of each month` : /^\d+$/.test(month) && MONTHS[month - 1] ? `each ${+day} ${MONTHS[month - 1]}` : null;
}
function saidOf([min, hour, day, month, week]) {
  const minutes = numbersOf(min, 0, 59), hours = numbersOf(hour, 0, 23), date = dateOf(day, month, week); if (!minutes || !hours || !date) return null;
  const each = (n, what) => (n === 1 ? `each ${what}` : `each ${n} ${what}s`), step = hour.includes('*') ? evenOf(hours, 24) : null;
  if (date === 'daily' && step && minutes.length === 1) return each(step, 'hour') + (minutes[0] ? ` at :${two(minutes[0])}` : '');
  if (date === 'daily' && step === 1) { const n = evenOf(minutes, 60); return n && each(n, 'minute'); }
  const times = hours.flatMap((h) => minutes.map((m) => `${two(h)}:${two(m)}`)), end = times.pop();
  return `${date} ${times.length ? `${times.join(', ')} and ${end}` : end}`;
}
const wordsOf = (fields) => { const said = saidOf(fields); return said && said.length <= WORDS ? said : fields.join(' '); }; // a long line would be cut in its box
// A note at the end of a command names a job, it does not start it.
const bare = (command) => command.replace(/"[^"]*"|'[^']*'|(^|\s)#.*$/g, (all, blank) => (blank === undefined ? all : ''));

export function cronOf(lines, { cron, flag = null, say = null }) {
  if (!Array.isArray(lines)) return { text: null, code: 'unread' };
  const name = new RegExp(`(?<![\\w.-])${escape(cron)}(?![\\w-]|\\.\\w)`), flagged = flag && new RegExp(`(?<!\\S)${escape(flag)}(?!\\S)`), found = [];
  for (const line of lines) { const job = jobOf(line); if (!job) continue; const command = bare(job.command); if (name.test(command)) found.push(job.when + (say && flagged?.test(command) ? `, ${say}` : '')); }
  if (!found.length) return { text: null, code: 'nocron' };
  return { text: found.slice(0, SHOWN).join(', '), code: null };
}

const said = (ms) => { const d = new Date(ms); return `last ${d.getDate()} ${MONTHS[d.getMonth()]} ${two(d.getHours())}:${two(d.getMinutes())}`; };
const none = (code) => ({ text: null, t: null, code });

function newestIn(path, { starts = '', ends = '' }, fs) {
  const names = fs.readdirSync(path); if (names.length > MAX_ENTRIES) throw Object.assign(new Error('too many entries'), { code: 'EFBIG' });
  let best = null;
  for (const name of names) {
    if (!name.startsWith(starts) || !name.endsWith(ends)) continue; const at = join(path, name);
    let st; try { st = fs.lstatSync(at); } catch (e) { if (e?.code === 'ENOENT') continue; throw e; } // a log can go while it is looked for
    if (st.isFile() && (!best || st.mtimeMs > best.ms || (st.mtimeMs === best.ms && name > best.name))) best = { at, name, ms: st.mtimeMs };
  }
  return best;
}
function holds(path, words, fs) {
  const { O_RDONLY, O_NOFOLLOW = 0, O_NONBLOCK = 0 } = fs.constants, fd = fs.openSync(path, O_RDONLY | O_NOFOLLOW | O_NONBLOCK);
  try {
    const st = fs.fstatSync(fd); if (!st.isFile()) throw Object.assign(new Error('not a plain file'), { code: 'EINVAL' });
    const buf = Buffer.alloc(Math.min(TAIL, st.size)), from = st.size - buf.length; let n = 0, got;
    while (n < buf.length && (got = fs.readSync(fd, buf, n, buf.length - n, from + n)) > 0) n += got;
    const tail = buf.subarray(0, n); return words.some((w) => tail.includes(w));
  } finally { fs.closeSync(fd); }
}

export function lastOf(path, read, fs, now = Date.now()) {
  const run = runOf(path, read, fs), hours = read.within; if (!(hours > 0)) return run; if (run.code === 'nolog') return { ...run, due: true };
  if (run.t === null || now - run.t <= hours * 3_600_000) return run; return run.code ? { ...run, note: 'late' } : { ...run, code: 'late' };
}
function runOf(path, read, fs) {
  let best = null;
  try {
    const st = fs.lstatSync(path); if (st.isDirectory()) best = newestIn(path, read, fs); else if (st.isFile()) best = { at: path, ms: st.mtimeMs }; else return none('unread');
  } catch (e) { return none(e?.code === 'ENOENT' ? 'nolog' : 'unread'); }
  if (!best) return none('nolog');
  const run = { text: said(best.ms), t: Math.round(best.ms), code: null }; if (!read.trouble?.length) return run;
  try { return holds(best.at, read.trouble, fs) ? { ...run, code: 'trouble' } : run; } catch { return { ...run, code: 'unread' }; } // the time holds; that nothing went wrong is not known
}

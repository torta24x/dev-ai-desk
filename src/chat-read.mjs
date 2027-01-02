// Delta 2026-12-22 (T-0210): the chat rows of one Claude session, read from the tail of its transcript. Read-only: no
// tmux, no child process, no timer; a file is read only when a viewer asks, and one read serves every viewer.
// A row leaves here masked and by an allow list. What is not on the list is a fixed grey word or is left out: tool
// output, thinking text, folders and ids never leave. Only the command of a tool row differs by viewer (owners).
//
// Who typed a message: Claude marks it with origin.kind "human" (terminal, VS Code panel and queued prompts alike).
// promptSource says where it came from, not who ("sdk" is a person in VS Code and also a program), so it is not used.
// A message typed while Claude works is no user row: it is an attachment "queued_command" with the same origin mark.
import * as fsp from 'node:fs/promises';
import { basename, join } from 'node:path';
import { homeless, redact } from './collector.mjs';
import { cleanLine, hiddenRanges, render } from './ci-redact.mjs';
import { DeskError } from './store.mjs';

const MB = 1048576, NL = 10;
const SESSION = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CURSOR = /^(\d{1,20}):(\d{1,15})$/;
const MAX_LINE = 2 * MB, ENOUGH_ROWS = 30, YIELD_LINES = 200, YIELD_MS = 20, MAX_RESULTS = 5000;
const SHARE_MS = 1000, KEEP_MS = 60_000, BACK_MS = 60_000, BACK_MAX = 30; // pages back per person in a minute
const TEXT_MAX = 20_000, CMD_MAX = 2000, LINE_MAX = 200;
const LIMITS = { firstBytes: MB, maxBytes: 4 * MB, maxRows: 400 };

// The token and folder patterns of src/branches-api.mjs; an https link stays whole.
const TOKEN_TEXT = /(?<![A-Za-z0-9])(?:gh[opsur]_|github_pat_|sk-ant-)[\w-]{4,}/g;
// Keys of well-known services, by their own shape.
const VENDOR = /(?<![A-Za-z0-9])(?:(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{8,}|whsec_[A-Za-z0-9]{8,}|AIza[\w-]{20,}|ASIA[0-9A-Z]{12,}|AGE-SECRET-KEY-1[A-Z0-9]{8,}|hooks\.slack\.com\/services\/[\w/-]{8,})/gi;
// Delta 2027-01-02 (T-0447): the one-time token of a password link goes, in a link only: a folder named reset, "?reset=true" and "[hidden]" stay.
// The folder or word may also be reset-password or password_reset, and one or two short parts ("confirm/MQ") may stand before the token.
const RESET_TEXT = /(https?:\/\/[^\s"'`<>)]{1,2000}?[/?&#](?:(?:password|passcode)[_-]?)?reset(?:[_-]?(?:password|passcode))?(?:[=#]|\/(?:[A-Za-z0-9_-]{1,12}\/){0,2}))[A-Za-z0-9_.~%+=-]{16,}/gi;
const PATH_TEXT = /https:\/\/[^\s"'`<>)]+|\/(?:home|Users|root)\/[^\s"'`)]*|(?<![\w./:-])(?:~|\/(?:tmp|var|etc|opt|mnt|srv))\/[^\s"'`)]*/g;
// The CI filter hides from a word like "token" to the end of the line. In a chat that takes too much, so only the value
// goes when it can be told apart: in quotes, one word after = or a --flag, or a word that looks made up. Else (a
// password of plain words, a cookie) the rest of the line goes, as in the CI filter.
const BEFORE = /(?:^|[^A-Za-z])(?:--?)?[\w-]{0,64}?(secret|token|password|passwd|key|authorization|cookie)[\w-]{0,64}["']?\s*([=:]?)(\s*)$/i;
const FLAGGED = /(?:^|\s)--?[\w-]{1,64}\s+$/;
const madeUp = (w) => w.length >= 6 && /\d/.test(w) && /[A-Za-z]/.test(w) || w.length >= 16 && /[a-z]/.test(w) && /[A-Z]/.test(w) || /^[^A-Za-z]*\d{4,}/.test(w);
// Where a word ends: a space, a comma or a closing bracket. After a closing quote too ('a'bc is one value).
const wordEnd = (line, at) => at + /^[^\s,;)}\]|&]*/.exec(line.slice(at, at + 4096))[0].length;
function valueEnd(line, start) {
  const [, word = 'password', sign = '', gap = ''] = BEFORE.exec(line.slice(Math.max(0, start - 160), start)) ?? [], kind = word.toLowerCase();
  const joined = sign === '=' && !gap, flagged = FLAGGED.test(line.slice(Math.max(0, start - 80), start));
  const at = start + /^[\s*|=>:([]*/.exec(line.slice(start, start + 200))[0].length, q = line[at];
  if (`"'\``.includes(q ?? '-')) { const close = line.indexOf(q, at + 1); return close < 0 ? line.length : wordEnd(line, close + 1); }
  if (kind === 'cookie') return line.length;
  if (kind === 'authorization') { const m = /^(?:Bearer|Basic|Token)\s+\S+/i.exec(line.slice(at, at + 8192)); return m && m[0].length < 8192 ? at + m[0].length : line.length; }
  const space = line.slice(at).search(/\s/), end = space < 0 ? line.length : at + space, first = line.slice(at, end);
  if (joined || flagged || madeUp(first)) return end;
  // A plain word: "Key: the pane" is a sentence, unless a made-up word follows; a password may be plain words.
  return ['key', 'token'].includes(kind) && sign && !line.slice(end).split(/\s+/).some(madeUp) ? end : line.length;
}
// More names of secrets, for the chat only: after = or : the next word goes. "pass" and "pin" are plain words too, so a
// count ("pass: 12"), a verdict ("PASS: the board opens") and a plain word after "pin:" stay.
const NAMED = /(?<![A-Za-z0-9])((?:[A-Za-z0-9]{1,40}[_-]){0,4})(pass|pwd|passcode|pin|credentials?|sig|signature)(?:[_-][A-Za-z0-9]{1,20}){0,2}["'`*]{0,3}\s{0,3}([=:])\s{0,3}/gi;
// With only a space or "is" between, the value must look made up; four to eight digits do after PIN or passcode.
const SPACED = /(?<![A-Za-z0-9_-])(pass|pwd|passcodes?|pin|credentials?|secret|token|(?:api|access|secret|licen[cs]e)[ _-]key)["'`*]{0,3}(?:\s{1,3}(?:is|was|->|\u2192))?\s{1,3}["'`(*]{0,3}([^\s"'`)*|]{4,256})/gi;
const secretWord = (w) => /^[\w+/=.~-]{8,}$/.test(w) && /\d/.test(w) && (/[a-z]/.test(w) && /[A-Z]/.test(w) && !/^[A-Z]{1,4}-T?\d/.test(w) || /^[a-z0-9]{12,}$/.test(w));
// "Login: name / value" with a made-up value; psql -W value; a name at the end of a line that goes on with a backslash.
const LOGIN = /(?<![A-Za-z0-9])(?:log|sign)[ -]?in["'`*]{0,3}\s{0,3}:\s{0,3}[^\s/]{1,80}\s{1,3}\/\s{1,3}["'`*]{0,3}([^\s"'`*|]{4,256})/gi;
const PSQL = /(?<![\w-])psql\s(?:[^;|&]{0,200}?\s)?-W\s{1,3}([^\s-]\S{0,255})/g;
const GOES_ON = /(?:secret|token|pass|passw(?:or)?d|passcode|pwd|key|credentials?)[\w-]{0,40}["']?\s{0,3}[=:]\s{0,3}\\\s*$/i;
function moreRanges(line) {
  const out = [], last = (m) => [m.index + m[0].length - m[1].length, m.index + m[0].length];
  for (const m of line.matchAll(LOGIN)) if (madeUp(m[1])) out.push(last(m));
  for (const m of line.matchAll(PSQL)) out.push(last(m));
  for (const m of line.matchAll(NAMED)) {
    const [all, prefix, word, sign] = m, kind = word.toLowerCase(), after = m.index + all.length, lead = /^[*`(["']*/.exec(line.slice(after, after + 8))[0], at = after + lead.length;
    const quote = /["'`]/.exec(lead)?.[0], close = quote ? line.indexOf(quote, at) : -1, end = wordEnd(line, close < 0 ? at : close);
    const value = line.slice(at, end); if (!value || /^\d{1,3}\W*$/.test(value)) continue;
    if (sign === ':' && !prefix && !madeUp(value) && (kind === 'pin' || kind === 'sig' || word === 'PASS')) continue;
    // "credentials: name value": a made-up word further on goes too.
    out.push([at, ['pwd', 'passcode', 'credential', 'credentials'].includes(kind) && !madeUp(value) && line.slice(end, end + 200).split(/\s+/).some(secretWord) ? line.length : end]);
  }
  for (const m of line.matchAll(SPACED)) {
    const value = m[2].replace(/[.,;:!?]+$/, ''), from = m.index + m[0].length - m[2].length;
    if (secretWord(value) || (/^(?:pin|passcodes?)$/i.test(m[1]) && /^\d{4,8}$/.test(value))) out.push([from, from + value.length]);
  }
  return out;
}
// The cells of a table row, each [start, end) without its outer spaces.
function cellsOf(line) {
  const out = []; let from = /^\s*\|?/.exec(line)[0].length;
  while (from < line.length && out.length < 60) {
    const bar = line.indexOf('|', from), end = bar < 0 ? line.length : bar, text = line.slice(from, end), a = from + text.length - text.trimStart().length;
    if (bar >= 0 || text.trim()) out.push([a, Math.max(a, from + text.trimEnd().length)]);
    from = end + 1;
  }
  return out;
}
const RULE = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*){0,60}\|?\s*$/;
const PLAIN_HEAD = /^[\p{L}\p{M} _*`().?/-]{0,40}$/u;
const SECRET_HEAD = /^\W*(?:[\w-]+ ){0,3}(?:password|passwd|pwd|passcode|pin|secret|token|credentials?|api[ _-]?key)\W*$/i;
const MAX_VALUES = 40; // more on one line: the rest of it goes
// cells: the columns of a table row that stand under a heading such as "Password".
function maskLine(raw, st, cells = [], goesOn = false) {
  const line = cleanLine(raw), ranges = []; let from = 0;
  for (let n = 0; from < line.length; n++) {
    const found = hiddenRanges(from ? line.slice(from) : line, from ? { inKey: false, skipKey: true } : st), open = found.filter((r) => r[2]).map((r) => r[0] + from);
    ranges.push(...found.filter((r) => !r[2]).map(([a, b]) => [a + from, b + from]));
    if (!open.length) break;
    const start = Math.min(...open), end = n < MAX_VALUES ? valueEnd(line, start) : line.length;
    ranges.push([start, end]); from = Math.max(end, start + 1);
  }
  if (goesOn) { // the value of the name on the line before
    const at = /^\s*/.exec(line)[0].length, quote = `"'`.includes(line[at] ?? '-') ? line.indexOf(line[at], at + 1) : at;
    ranges.push([at, quote < 0 ? line.length : wordEnd(line, quote)]);
  }
  ranges.push(...moreRanges(line), ...cells.map((k) => cellsOf(line)[k]).filter((c) => c && c[1] > c[0]));
  return render(line, ranges);
}
// Line by line; the state carries a private key block from one line to the next.
export function maskText(text) {
  const st = { inKey: false }, lines = String(text ?? '').split('\n'); let cells = null; // null = not in a table
  const isRule = (l) => l !== undefined && l.length < 2000 && l.includes('|') && RULE.test(l);
  const out = lines.map((l, i) => {
    if (cells && !l.includes('|')) cells = null;
    if (l.includes('|') && l.length < 2000 && !st.inKey && isRule(lines[i + 1])) {
      const line = cleanLine(l); cells = cellsOf(line).flatMap(([a, b], k) => (SECRET_HEAD.test(line.slice(a, b)) ? [k] : []));
      // A row of plain names stays; any other cell in it may be a value and goes.
      const odd = cellsOf(line).flatMap(([a, b], k) => (PLAIN_HEAD.test(line.slice(a, b)) ? [] : [k]));
      if (cells.length) return odd.length ? maskLine(l, st, odd) : line;
    }
    return maskLine(l, st, cells && !isRule(l) && !isRule(lines[i + 1]) ? cells : [], i > 0 && GOES_ON.test(lines[i - 1].slice(-200)));
  });
  return homeless(redact(out.join('\n')).replace(VENDOR, '[token]'))
    .replace(TOKEN_TEXT, '[token]').replace(RESET_TEXT, '$1[token]').replace(PATH_TEXT, (m) => (m.startsWith('https://') ? m : '[path]'));
}
export const cutText = (s, max) => (s.length > max ? s.slice(0, max).replace(/[\ud800-\udbff]$/, '') : s);
// The mask runs on twice the length that is shown, so a long text cannot hold up the desk. The last word of that piece
// may be half a secret and is dropped; one word without an end is not shown at all.
export function maskedTo(text, max) {
  let s = text;
  if (s.length > 2 * max) { let end = 2 * max; while (end > 0 && !/\s/.test(s[end - 1])) end -= 1; s = end ? s.slice(0, end) : '[hidden]'; }
  const all = maskText(s).trim();
  return { text: cutText(all, max), cut: all.length > max || s !== text };
}
const oneLine = (s, max = LINE_MAX) => cutText(maskedTo(s, max).text.replace(/\s+/g, ' ').trim(), max);

const SENT_FROM = /^\s*From the desk, ([A-Za-z0-9_.-]{1,40}), (P-\d{4,}):[ \n]*/;
// Claude Code records a paste inside a mark of its own, with one id at both ends. Only a mark around the whole message is
// taken off, and only one: anything else stays as it is.
export function unwrapPaste(text) {
  const m = /^(?:\n\n)?<pasted_content id="([\w-]{1,40})">\n([\s\S]*)\n<\/pasted_content id="([\w-]{1,40})">\n?$/.exec(text);
  return m && m[1] === m[3] && !m[2].includes(`</pasted_content id="${m[1]}">`) ? m[2] : text;
}
const MAX_MARKS = 200;
// Text Claude Code adds to a typed message. lead = only what stands in front of the message.
function withoutAdded(text, lead = false) {
  const open = /<(system-reminder|ide_[a-z_]{1,40})>/g, noEnd = new Set(); let out = '', from = 0;
  for (let m = open.exec(text), n = 0; m && n < MAX_MARKS; m = open.exec(text)) {
    if (lead && (out + text.slice(from, m.index)).trim()) break;
    const mark = `</${m[1]}>`; if (noEnd.has(mark)) continue;
    n += 1; const end = text.indexOf(mark, open.lastIndex);
    if (end < 0) { noEnd.add(mark); if (lead) break; continue; }
    out += text.slice(from, m.index); from = open.lastIndex = end + mark.length;
  }
  return out + text.slice(from);
}
const HAS_HEAD = /From the desk, [A-Za-z0-9_.-]{1,40}, P-\d{4,}:/;
const NOTES = { peer: 'Message from another session', 'task-notification': 'Background task update' };
const blocksOf = (content) => (typeof content === 'string' ? [{ type: 'text', text: content }] : Array.isArray(content) ? content.filter((b) => b && typeof b === 'object') : []);
const textOf = (blocks) => blocks.filter((b) => b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('\n');
const timeOf = (o) => { const t = Date.parse(o.timestamp); return Number.isFinite(t) ? new Date(t).toISOString() : null; };

function personRow(blocks) {
  // A message sent from the desk is shown whole: what its sender wrote as a "system-reminder" must not be hidden here.
  const typed = textOf(blocks), sent = HAS_HEAD.test(typed);
  let raw = withoutAdded(typed, sent); const whole = unwrapPaste(raw.trim()); if (whole !== raw.trim()) raw = whole;
  const slash = sent ? null : /<command-name>([^<]*)<\/command-name>/.exec(raw);
  if (slash) raw = `${slash[1]} ${/<command-args>([\s\S]*?)<\/command-args>/.exec(raw)?.[1] ?? ''}`;
  if (blocks.some((b) => b.type === 'image')) raw = `${raw.trim()}\n[image]`;
  const head = SENT_FROM.exec(raw), { text, cut } = maskedTo((head ? raw.slice(head[0].length) : raw).trim(), TEXT_MAX);
  if (!text && !head) return null;
  return { kind: 'user', text, cut, from: head ? { who: head[1], id: head[2] } : null };
}
function toolRow(b) {
  const name = /^[\w.:-]{1,80}$/.test(b.name ?? '') ? b.name : 'Tool', i = b.input ?? {}, file = i.file_path ?? i.notebook_path;
  const summary = name === 'Bash' ? (typeof i.description === 'string' && oneLine(i.description)) || 'Ran a command'
    : ['Read', 'Edit', 'Write', 'NotebookEdit'].includes(name) && typeof file === 'string' ? `${name} ${oneLine(basename(file))}` : name;
  // A command cut over lines is joined first: the mask knows "curl -u" only on one line.
  const cmd = name === 'Bash' && typeof i.command === 'string' ? maskedTo(i.command.replace(/\\\r?\n\s*/g, ' '), CMD_MAX).text : undefined;
  return { row: { kind: 'tool', name, summary, ok: null, size: null }, cmd, use: b.id };
}
const sizeOf = (c) => (typeof c === 'string' ? Buffer.byteLength(c) : Array.isArray(c) ? c.reduce((n, b) => n + (typeof b?.text === 'string' ? Buffer.byteLength(b.text) : b?.source?.data?.length ?? 0), 0) : 0);

// One transcript line -> { off, at, items }: rows, tool results and titles, in file order.
function readLine(buf, off) {
  if (!buf.length || buf.length > MAX_LINE) return null;
  let o; try { o = JSON.parse(buf.toString('utf8')); } catch { return null; }
  if (!o || typeof o !== 'object' || o.isSidechain === true) return null;
  const items = [], note = (word) => items.push({ row: { kind: 'note', word } });
  const person = (content) => { const row = personRow(blocksOf(content)); if (row) items.push({ row }); };
  if (o.type === 'ai-title' || o.type === 'custom-title') { const title = o.aiTitle ?? o.customTitle; if (typeof title === 'string') items.push({ title: oneLine(title, 120) }); }
  else if (o.type === 'attachment') {
    const a = o.attachment;
    if (a?.type !== 'queued_command' || a.isMeta) return null;
    if (a.origin?.kind === 'human') person(a.prompt); else note(NOTES[a.origin?.kind] ?? 'System message');
  } else if (o.type === 'assistant') {
    blocksOf(o.message?.content).forEach((b, n) => {
      if (b.type === 'text' && typeof b.text === 'string' && b.text.trim()) { const { text: md, cut } = maskedTo(b.text, TEXT_MAX); items.push({ n, row: { kind: 'text', md, cut } }); }
      else if (b.type === 'thinking' || b.type === 'redacted_thinking') items.push({ n, row: { kind: 'think', seconds: Number.isFinite(o.thinkingDurationMs) ? Math.max(1, Math.round(o.thinkingDurationMs / 1000)) : null } });
      else if (b.type === 'tool_use') items.push({ n, ...toolRow(b) });
    });
  } else if (o.type === 'user') {
    const blocks = blocksOf(o.message?.content), results = blocks.filter((b) => b.type === 'tool_result'), text = textOf(blocks);
    for (const b of results) if (typeof b.tool_use_id === 'string') items.push({ result: b.tool_use_id, ok: b.is_error !== true, size: sizeOf(b.content) });
    if (results.length) { /* a tool result, no message */ }
    else if (o.isCompactSummary) note('Conversation compacted');
    else if (o.isMeta) return null;
    else if (o.origin?.kind === 'human') person(o.message?.content);
    else if (/^\s*\[Request interrupted/.test(text)) note('Interrupted');
    else if (/^\s*<local-command/.test(text)) return null;
    else note(/^\s*<command-/.test(text) ? 'Command' : NOTES[o.origin?.kind] ?? 'System message');
  } else return null;
  return { off, at: timeOf(o), items };
}
async function readLines(buf, base) {
  const out = []; let from = 0, n = 0, since = performance.now();
  for (let i = buf.indexOf(NL); i >= 0; from = i + 1, i = buf.indexOf(NL, from)) {
    const l = readLine(buf.subarray(from, i), base + from); if (l) out.push(l);
    if (++n % YIELD_LINES === 0 || performance.now() - since > YIELD_MS) { await new Promise((r) => setImmediate(r)); since = performance.now(); }
  }
  return out;
}
const rowsIn = (lines) => lines.reduce((n, l) => n + l.items.filter((x) => x.row).length, 0);

// Puts read lines into a view { rows: [{ off, rev, row, cmd }], uses, results, title }. rev = the place in the
// file that changed a row last, so a tool row is sent again, with the same id, when its result arrives.
function fold(v, lines) {
  for (const { off, at, items } of lines) {
    items.forEach((x, k) => {
      if (x.title) v.title = x.title;
      else if (x.result) {
        const r = v.uses.get(x.result);
        if (r) { r.row.ok = x.ok; r.row.size = x.size; r.rev = off; v.uses.delete(x.result); }
        else if (v.results.size < MAX_RESULTS) v.results.set(x.result, { ok: x.ok, size: x.size });
      } else {
        const row = { id: `${off}-${x.n ?? k}`, kind: x.row.kind, at, ...x.row };
        const kept = { off, rev: off, row, cmd: x.cmd }; v.rows.push(kept);
        if (x.use) { const late = v.results.get(x.use); if (late) Object.assign(row, late); else v.uses.set(x.use, kept); }
      }
    });
  }
}
// The oldest rows go first, by whole lines; answers the place in the file where the kept rows start.
function trim(v, max) {
  let k = v.rows.length - max; if (k <= 0) return;
  while (k < v.rows.length && v.rows[k].off === v.rows[k - 1].off) k += 1;
  v.start = k < v.rows.length ? v.rows[k].off : v.end;
  for (const x of v.rows.splice(0, k)) if (x.row.ok === null) for (const [id, r] of v.uses) if (r === x) v.uses.delete(id);
}
const emptyView = (results = new Map()) => ({ rows: [], uses: new Map(), results, title: null, start: 0, end: 0 });

// io: { stat, open, readdir } of node:fs/promises, for tests that count reads.
export function openChatReader({ projectsDir, limits = {}, io = fsp, now = Date.now }) {
  const lim = Object.fromEntries(Object.entries(LIMITS).map(([k, d]) => [k, Number(limits[k]) > 0 ? Number(limits[k]) : d]));
  const files = new Map(), kept = new Map(), queue = new Map(), backs = new Map();
  const gone = () => new DeskError('not_found', 'no such session');

  async function fileOf(id) {
    const had = files.get(id);
    if (had) { try { return { file: had, st: await io.stat(had) }; } catch { files.delete(id); } }
    let best = null, dirs = []; try { dirs = await io.readdir(projectsDir); } catch { /* no transcripts */ }
    for (const d of dirs) {
      const file = join(projectsDir, d, `${id}.jsonl`);
      try { const st = await io.stat(file); if (st.isFile() && (!best || st.mtimeMs > best.st.mtimeMs)) best = { file, st }; } catch { /* not in this folder */ }
    }
    if (!best) { kept.delete(id); throw gone(); }
    files.set(id, best.file); return best;
  }
  async function bytes(h, from, to) {
    const buf = Buffer.allocUnsafe(to - from); let at = 0;
    while (at < buf.length) { const { bytesRead } = await h.read(buf, at, buf.length - at, from + at); if (!bytesRead) break; at += bytesRead; }
    return buf.subarray(0, at);
  }
  // Reads back from `end` in steps of firstBytes until there are enough rows, never more than maxBytes.
  // rest = what follows the last whole line; cut = that rest began before the window (a line too long to hold).
  async function readBack(h, end) {
    let from = end, begin = null, head = Buffer.alloc(0), rest = null, cut = false; const parts = [];
    while (from > 0 && end - from < lim.maxBytes && parts.reduce((n, l) => n + rowsIn(l), 0) < ENOUGH_ROWS) {
      const to = from; from = Math.max(0, from - lim.firstBytes, end - lim.maxBytes);
      let buf = Buffer.concat([await bytes(h, from, to), head]);
      if (rest === null) {
        const last = buf.lastIndexOf(NL);
        if (last < 0 && from > 0) { head = buf; continue; }
        rest = buf.subarray(last + 1); buf = buf.subarray(0, last + 1);
      }
      const first = from > 0 ? buf.indexOf(NL) + 1 : 0; // the first line is broken unless the window starts the file
      if (from > 0 && !first) { head = buf; continue; }
      head = buf.subarray(0, first); begin = from + first;
      parts.unshift(await readLines(buf.subarray(first), begin));
    }
    if (rest === null) { rest = Buffer.alloc(0); cut = end > from; }
    if (begin === null || (begin >= end && from > 0)) begin = from; // one line fills the window: step over it
    return { begin, lines: parts.flat(), rest, cut };
  }
  async function opened(id, st) {
    const h = await io.open(files.get(id), 'r');
    try {
      const { begin, lines, rest, cut } = await readBack(h, st.size), v = emptyView();
      fold(v, lines);
      Object.assign(v, { ino: String(st.ino), start: begin, end: st.size - rest.length, size: st.size, part: rest, skip: cut });
      trim(v, lim.maxRows); return v;
    } finally { await h.close(); }
  }
  async function grown(id, v, st) {
    const h = await io.open(files.get(id), 'r'); let add;
    try { add = await bytes(h, v.size, st.size); } finally { await h.close(); }
    v.size += add.length;
    let buf = Buffer.concat([v.part, add]), base = v.size - buf.length; v.part = Buffer.alloc(0);
    if (v.skip) { const i = buf.indexOf(NL); if (i < 0) { v.end = v.size; return; } buf = buf.subarray(i + 1); base += i + 1; v.skip = false; }
    const last = buf.lastIndexOf(NL) + 1;
    fold(v, await readLines(buf.subarray(0, last), base));
    v.part = Buffer.from(buf.subarray(last)); v.end = base + last;
    if (v.part.length > MAX_LINE) { v.part = Buffer.alloc(0); v.skip = true; v.end = v.size; }
    trim(v, lim.maxRows);
  }
  // The view as the file is now; one stat, and a read only when the file changed.
  async function fresh(id) {
    if (typeof id !== 'string' || !SESSION.test(id)) throw gone();
    const t = now(); for (const [k, v] of kept) if (t - v.usedAt > KEEP_MS) kept.delete(k);
    let v = kept.get(id);
    if (!v || t - v.readAt >= SHARE_MS) {
      const { st } = await fileOf(id);
      if (!v || v.ino !== String(st.ino) || st.size < v.size || st.size - v.size > lim.maxBytes) kept.set(id, v = await opened(id, st));
      else if (st.size > v.size) { try { await grown(id, v, st); } catch (e) { kept.delete(id); throw e; } }
      v.readAt = t;
    }
    v.usedAt = t; return v;
  }
  // Each page back reads up to maxBytes and is not kept. viewer.who = the person; without it all share one count.
  function countBack(who = '') {
    const t = now(); for (const [k, l] of backs) if (t - l.at(-1) >= BACK_MS) backs.delete(k);
    const mine = (backs.get(who) ?? []).filter((x) => t - x < BACK_MS);
    if (mine.length >= BACK_MAX) throw new DeskError('rate_limited', 'wait a minute');
    backs.set(who, [...mine, t]);
  }
  // One request at a time per session: the second viewer finds the first one's answer.
  function inTurn(id, fn) {
    const p = (queue.get(id) ?? Promise.resolve()).catch(() => {}).then(fn); queue.set(id, p);
    p.catch(() => {}).then(() => { if (queue.get(id) === p) queue.delete(id); });
    return p;
  }
  const cursorOf = (c) => { const m = typeof c === 'string' ? CURSOR.exec(c) : null; if (!m) throw new DeskError('bad_query', 'unknown value in the address'); return { ino: m[1], off: Number(m[2]) }; };
  const shown = (v, rows, viewer, start, reset = false) => ({ title: v.title, reset, before: `${v.ino}:${start}`, after: `${v.ino}:${v.end}`, more: start > 0,
    rows: rows.map((x) => (viewer?.isOwner === true && x.cmd !== undefined ? { ...x.row, cmd: x.cmd } : { ...x.row })) });

  return {
    first: (id, viewer) => inTurn(id, async () => { const v = await fresh(id); return shown(v, v.rows, viewer, v.start); }),
    // Rows that are new or changed since the cursor; reset true = the page starts over with these rows.
    after: (id, cursor, viewer) => inTurn(id, async () => {
      const c = cursorOf(cursor), v = await fresh(id);
      if (c.ino !== v.ino || c.off > v.end || c.off < v.start) return shown(v, v.rows, viewer, v.start, true);
      return shown(v, v.rows.filter((x) => x.rev >= c.off), viewer, v.start);
    }),
    // The rows in front of the cursor. ok null on such a row: its result is not known here.
    before: (id, cursor, viewer) => inTurn(id, async () => {
      const c = cursorOf(cursor), v = await fresh(id);
      if (c.ino !== v.ino || c.off > v.end) return shown(v, v.rows, viewer, v.start, true);
      countBack(viewer?.who);
      const h = await io.open(files.get(id), 'r');
      try {
        const { begin, lines } = await readBack(h, c.off), page = { ...emptyView(v.results), ino: v.ino, start: begin, end: v.end };
        fold(page, lines); trim(page, lim.maxRows);
        return shown({ ...page, title: v.title }, page.rows, viewer, page.start);
      } finally { await h.close(); }
    }),
  };
}

// T-0429 (My time): reads the times of a person's own messages out of session transcripts, and the log of the tmux hook.
// The text of a line is looked at inside lineMoment only and dropped there: nothing here returns, throws, keeps or logs a piece of it.
import * as fs from 'node:fs';
import { join } from 'node:path';
import { LINE_MAX, PIECE, RELAY_AFTER_MS, RELAY_BEFORE_MS, RELAY_LOG_DAYS, TICKET_IN_TEXT } from './time-contract.mjs';

const NL = 10, HUMAN = '"human"', HUMAN_BYTES = Buffer.from(HUMAN), DAY = 86400000;
const turn = () => new Promise((r) => setImmediate(r));
const blocksOf = (content) => (typeof content === 'string' ? [{ type: 'text', text: content }] : Array.isArray(content) ? content.filter((b) => b && typeof b === 'object') : []);

// The two cases of a person's line in chat-read.mjs. queued: it waited while the session worked, so its time is not the time it was typed.
function personLine(text, relayStarts) {
  if (!text.includes(HUMAN)) return null;
  let o; try { o = JSON.parse(text); } catch { return null; } // no message of this fault: it holds a piece of the line
  if (!o || typeof o !== 'object' || o.isSidechain === true || o.isMeta) return null;
  let content, queued = false;
  if (o.type === 'attachment') {
    const a = o.attachment; if (a?.type !== 'queued_command' || a.isMeta || a.origin?.kind !== 'human') return null;
    content = a.prompt; queued = true;
  } else if (o.type === 'user') {
    if (o.isCompactSummary || o.origin?.kind !== 'human') return null;
    content = o.message?.content; queued = o.promptSource === 'queued';
  } else return null;
  const blocks = blocksOf(content); if (o.type === 'user' && blocks.some((b) => b.type === 'tool_result')) return null;
  const at = Date.parse(o.timestamp); if (!Number.isFinite(at)) return null;
  const typed = blocks.filter((b) => b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('\n'), word = (v) => (typeof v === 'string' && v ? v : null);
  return { at, uuid: word(o.uuid), sessionId: word(o.sessionId), cwd: word(o.cwd), ticket: TICKET_IN_TEXT.exec(typed)?.[0] ?? null,
    relayStart: relayStarts.some((s) => typed.startsWith(s) || typed.trimStart().startsWith(s)), queued };
}
export function lineMoment(text, { relayStarts = [] } = {}) {
  const m = personLine(text, relayStarts); if (!m) return null;
  const { queued: _, ...rest } = m; return rest;
}

// From the kept place { ino, pos, skip } on. Only whole lines move the place. The budget is looked at between lines: a started line is
// read to its end, or past LINE_MAX, where it is left out (skip = 1 until its newline). -> { lines, cursor, bytes, skipped, left }
export async function readStep({ file, cursor, budget, relayStarts = [], io = fs }) {
  const fd = io.openSync(file, 'r');
  try {
    const st = io.fstatSync(fd); let { pos, skip = 0 } = cursor ?? { pos: 0 }, bytes = 0, skipped = 0;
    const lines = []; if ((cursor?.ino != null && cursor.ino !== st.ino) || st.size < pos) { pos = 0; skip = 0; } // another file now: from its start; the ids keep a line from counting twice
    let parts = [], held = 0, moved = false; // parts: the started line, held: its bytes
    const take = (buf) => { if (buf.includes(HUMAN_BYTES)) { const m = personLine(buf.toString('utf8'), relayStarts); if (m) lines.push(m); } };
    while (pos + held < st.size) {
      const spare = budget - bytes; if (spare <= 0 && (moved || !held)) break;
      const buf = Buffer.allocUnsafe(Math.min(PIECE, st.size - pos - held, spare > 0 ? spare : PIECE)), n = io.readSync(fd, buf, 0, buf.length, pos + held); if (!n) break;
      bytes += n; let from = 0; const got = buf.subarray(0, n), last = got.lastIndexOf(NL);
      if (last >= 0) {
        if (!skip && held) { const end = got.indexOf(NL); if (held + end > LINE_MAX) skipped++; else take(Buffer.concat([...parts, got.subarray(0, end)])); from = end + 1; }
        else if (skip) { from = got.indexOf(NL) + 1; skip = 0; }
        // Whole lines of this piece: only those around a find are looked at.
        for (let hit = got.indexOf(HUMAN_BYTES, from); hit >= 0 && hit < last; hit = got.indexOf(HUMAN_BYTES, from)) {
          const a = Math.max(from, got.lastIndexOf(NL, hit) + 1), b = got.indexOf(NL, hit); take(got.subarray(a, b)); from = b + 1;
        }
        pos += held + last + 1; moved = true; parts = n > last + 1 ? [got.subarray(last + 1)] : []; held = n - last - 1;
      } else if (skip) { pos += n; moved = true; } else { parts.push(got); held += n; }
      if (held > LINE_MAX) { pos += held; held = 0; parts = []; skip = 1; skipped++; moved = true; }
      await turn();
    }
    return { lines, cursor: { ino: st.ino, pos, skip }, bytes, skipped, left: bytes >= budget ? st.size - pos : 0 };
  } finally { io.closeSync(fd); }
}

// A session can start with its first message as an argument (claude "<prompt>"); its transcript marks that line as typed by a person.
// args: the whole command line. One word after a flag is that flag's value; a few flags take words with spaces.
const TAKES_WORDS = new Set(['--append-system-prompt', '--system-prompt', '--settings', '--allowedTools', '--allowed-tools', '--disallowedTools', '--disallowed-tools', '--mcp-config', '--agents', '--add-dir', '--plugin-dir', '--name', '-n', '--remote-control']);
export function hasPrompt(args) {
  const own = args.slice(/(?:^|\/)(?:node|bun)$/.test(args[0] ?? '') ? 2 : 1);
  return own.some((a, i) => a && a[0] !== '-' && (own[i - 1]?.[0] !== '-' || (/\s/.test(a) && !TAKES_WORDS.has(own[i - 1]))));
}

// The transcripts of whole conversations: <folder>/*/*.jsonl, no helper files below. -> [{ file, ino, size, mtimeMs, birthtimeMs }]
export async function listTranscripts(dirs, io = fs) {
  const out = []; let n = 0; const names = (d) => { try { return io.readdirSync(d); } catch { return []; } };
  for (const dir of dirs) for (const project of names(dir)) {
    for (const x of names(join(dir, project))) if (x.endsWith('.jsonl')) {
      const file = join(dir, project, x); try { const st = io.statSync(file); if (st.isFile()) out.push({ file, ino: st.ino, size: st.size, mtimeMs: st.mtimeMs, birthtimeMs: st.birthtimeMs }); } catch { /* gone */ }
    }
    if (++n % 40 === 0) await turn();
  }
  return out;
}

// ---- The log of the tmux hook: `<epoch seconds> <session name>` per line; #installed and #removed are its own marks ----
const LINE = /^(\d{9,11}) (.+)$/;
export function relayLines(text) {
  const out = []; for (const l of String(text).split('\n')) { const m = LINE.exec(l); if (m && m[2][0] !== '#') out.push({ at: Number(m[1]) * 1000, session: m[2] }); }
  return out;
}
const near = (line, at, before) => line >= at - before && line <= at + RELAY_AFTER_MS;
export const isRelay = (moment, relays) => relays.some((r) => r.session === moment.session && near(r.at, moment.at, RELAY_BEFORE_MS));

// Kept in memory; the file is read from its last place on, and whole after a start or a change of the file.
export function openRelayLog({ file, io = fs }) {
  // first: the oldest line that is no mark; the last mark is always kept, so its age says nothing about what there is to trim.
  let of = new Map(), since = null, ino = null, pos = 0, first = null;
  const forget = () => { of = new Map(); since = null; pos = 0; first = null; };
  function look() {
    let fd; try { fd = io.openSync(file, 'r'); } catch { forget(); ino = null; return; }
    try {
      const st = io.fstatSync(fd); if (st.ino !== ino || st.size < pos) { forget(); ino = st.ino; }
      if (st.size <= pos) return;
      const buf = Buffer.alloc(st.size - pos), n = io.readSync(fd, buf, 0, buf.length, pos), end = buf.subarray(0, n).lastIndexOf(NL) + 1, text = buf.toString('utf8', 0, end); pos += end;
      for (const l of text.split('\n')) { const m = LINE.exec(l); if (!m) continue; const at = Number(m[1]) * 1000; if (m[2][0] !== '#') first ??= at; if (m[2] === '#installed') since = at; else if (m[2] === '#removed') since = null; }
      for (const r of relayLines(text)) { const list = of.get(r.session); if (list) list.push(r.at); else of.set(r.session, [r.at]); }
    } finally { io.closeSync(fd); }
  }
  // Keeps 31 days and the last mark. Written aside and renamed; what the hook added meanwhile to the old file is carried over.
  function trim(now) {
    const old = now - RELAY_LOG_DAYS * DAY; if (first === null || first >= old - DAY) return;
    const fd = io.openSync(file, 'r');
    try {
      const size = io.fstatSync(fd).size, buf = Buffer.alloc(size); io.readSync(fd, buf, 0, size, 0);
      const whole = buf.lastIndexOf(NL) + 1, lines = buf.toString('utf8', 0, whole).split('\n').filter(Boolean), mark = lines.findLastIndex((l) => /^\d+ #(?:installed|removed)$/.test(l));
      const kept = lines.filter((l, i) => i === mark || Number(LINE.exec(l)?.[1]) * 1000 >= old);
      const part = `${file}.part`; io.writeFileSync(part, kept.length ? `${kept.join('\n')}\n` : '', { mode: 0o600 }); io.renameSync(part, file);
      const late = io.fstatSync(fd).size - whole; if (late > 0) { const more = Buffer.alloc(late); io.readSync(fd, more, 0, late, whole); io.appendFileSync(file, more); }
    } finally { io.closeSync(fd); }
    look();
  }
  const has = (session, at, before = RELAY_BEFORE_MS) => (of.get(session) ?? []).some((t) => near(t, at, before));
  return { look, trim, has, since: () => since };
}

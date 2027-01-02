// T-0447: the later messages of one person, from the day files that a hook of another machine writes into one folder.
// Only the marked 3-line blocks are read. Each of them is data of another machine: fields are read by name and type, and nothing
// of it becomes a path, a key of a plain object, a log line or an error. The index holds no text: a text is read again when the
// panel asks for it, and it leaves here masked, as the chat page does it.
import * as fsp from 'node:fs/promises';
import { constants, statSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { maskedTo } from './chat-read.mjs';

const MB = 1048576, NL = 10, DAY_MS = 86400000, SCAN_MS = 60000, YIELD_BLOCKS = 200, MAX_NUMS = 5;
const LIMITS = { fileBytes: 32 * MB, lineBytes: 128 * 1024, piece: MB, panel: 200, text: 4000 };
const BEGIN = Buffer.from('<!-- owner-prompt:begin v1 -->\n'), END = Buffer.from('<!-- owner-prompt:end -->');
const DAY_FILE = /^(\d{4}-\d{2}-\d{2})\.md$/, UUID = /^[A-Za-z0-9-]{8,64}$/, ZONED = /T\d{2}:\d{2}.*(?:Z|[+-]\d{2}:?\d{2})$/;
const NAMED = /\bT-(\d{1,6})\b/g, KEY = /^T-(\d{1,6})$/;
const turn = () => new Promise((r) => setImmediate(r));
const msOf = (v) => (typeof v === 'number' ? v : typeof v === 'string' ? Date.parse(v) : NaN);

// The JSON line of a block -> { uuid, at, text, images, cut }, or null. What JSON.parse says of a bad line quotes it, so it goes nowhere.
function blockOf(line, latest) {
  let o; try { o = JSON.parse(line.toString('utf8')); } catch { return null; }
  if (o === null || typeof o !== 'object' || o.v !== 1 || typeof o.uuid !== 'string' || !UUID.test(o.uuid) || typeof o.text !== 'string') return null;
  const at = typeof o.at === 'string' && o.at.length <= 64 && ZONED.test(o.at) ? Date.parse(o.at) : NaN; if (!(at <= latest)) return null;
  return { uuid: o.uuid, at, text: o.text, images: Number.isInteger(o.images) && o.images >= 1 && o.images <= 99 ? o.images : 0, cut: Boolean(o.cut) };
}
// The first 5 different ticket numbers that a text names.
function numbersIn(text) {
  const out = new Set(); for (const m of text.matchAll(NAMED)) { out.add(Number(m[1])); if (out.size === MAX_NUMS) break; }
  return [...out];
}

// Reads one open file from byte `from` to byte `to`. each(line, start, length) is called for a block with a right end mark and a line
// that is not too long, bad() for any other. Answers the byte where the next scan goes on: after the last whole line, or at the start of
// a block whose 2 next lines are not whole yet.
async function scan(fh, from, to, { piece, lineBytes }, each, bad) {
  const space = Buffer.allocUnsafe(Math.min(piece, Math.max(1, to - from)));
  let pos = from, base = from, buf = Buffer.alloc(0), lineStart = true, doneTo = from, torn = null, long = null, blocks = 0;
  while (pos < to) {
    const { bytesRead } = await fh.read(space, 0, Math.min(space.length, to - pos), pos); if (!bytesRead) break;
    buf = Buffer.concat([buf, space.subarray(0, bytesRead)]); pos += bytesRead; torn = null; let at = 0;
    if (long !== null) { // inside a JSON line that is over the limit: nothing of it is kept
      const nl = buf.indexOf(NL);
      if (nl < 0) { base += buf.length; buf = Buffer.alloc(0); await turn(); continue; }
      bad(); long = null; at = nl + 1; lineStart = true; doneTo = base + at;
    }
    const last = buf.lastIndexOf(NL); if (last >= 0) doneTo = Math.max(doneTo, base + last + 1);
    let keep = -1;
    for (let i = buf.indexOf(BEGIN, at); i >= 0; i = buf.indexOf(BEGIN, at)) {
      const json = i + BEGIN.length; if (!(i ? buf[i - 1] === NL : lineStart)) { at = json; continue; }
      const end = buf.indexOf(NL, json);
      if (end < 0 && buf.length - json > lineBytes) { long = base + i; break; }
      const stop = end < 0 ? -1 : buf.indexOf(NL, end + 1);
      if (end < 0 || (stop < 0 && buf.length - end - 1 <= END.length)) { keep = i; torn = base + i; break; } // not whole yet
      if (end - json > lineBytes || stop < 0 || !buf.subarray(end + 1, stop).equals(END)) bad(); else each(buf.subarray(json, end), base + i, stop + 1 - i);
      at = json; if (++blocks % YIELD_BLOCKS === 0) await turn();
    }
    // the rest of a line that can still become a begin mark is kept, everything before it is done
    if (keep < 0 && long === null) {
      const start = last >= 0 ? last + 1 : lineStart ? 0 : buf.length; keep = Math.max(at, buf.length - start < BEGIN.length ? start : buf.length);
    } else if (keep < 0) keep = buf.length;
    lineStart = keep ? buf[keep - 1] === NL : lineStart; base += keep; buf = Buffer.from(buf.subarray(keep)); await turn();
  }
  return long ?? torn ?? doneTo;
}

// null when dir is no absolute path of a folder: the part is then off and no answer has a key of it.
export function openOwnerWords({ dir, days = 60, io = fsp, now = Date.now, limits = {}, stat = statSync, warn = console.warn } = {}) {
  if (dir === undefined || dir === null) return null;
  let usable = false; try { usable = typeof dir === 'string' && isAbsolute(dir) && Boolean(stat(dir, { throwIfNoEntry: false })?.isDirectory()); } catch { /* no way in: as no folder */ }
  if (!usable) { warn('config key flow.ownerPrompts.dir is not a folder that this desk can read: your messages stay off'); return null; }
  const L = { ...LIMITS, ...limits }, span = (Number(days) > 0 ? Number(days) : 60) * DAY_MS;
  // name -> { size, mtimeMs, doneTo, over, good, bad, dups, rows, uuids }; seen: uuid -> the name of the file that has it
  const files = new Map(), seen = new Map(); let busy = null, timer = null, scans = 0;
  const inWindow = (name) => { const m = DAY_FILE.exec(name), d = m ? Date.parse(m[1]) : NaN; return d > now() - span && d <= now() + DAY_MS; };
  const openFile = async (name) => {
    const fh = await io.open(join(dir, name), constants.O_RDONLY | constants.O_NOFOLLOW);
    try { const st = await fh.stat(); if (st.isFile()) return { fh, st }; } catch { /* as no plain file */ }
    await fh.close(); return null;
  };
  // A file goes, or its new reading (next) takes its place. A uuid that no file has any more may have a twin that was skipped for it: every
  // file that skipped one is then read from 0.
  const drop = (name, next = null) => {
    const f = files.get(name); files.delete(name); for (const u of f?.uuids ?? []) seen.delete(u);
    if (next) { files.set(name, next); for (const u of next.uuids) seen.set(u, name); }
    for (const u of f?.uuids ?? []) if (!seen.has(u)) { for (const [other, o] of files) if (o.dups && other !== name) o.again = true; break; }
  };
  async function readFile(name) {
    const old = files.get(name), look = await io.lstat(join(dir, name)); if (!look.isFile()) return drop(name);
    if (old && !old.again && old.size === look.size && old.mtimeMs === look.mtimeMs) return undefined;
    const got = await openFile(name); if (!got) return drop(name);
    try {
      const { size, mtimeMs } = got.st, on = old && !old.again && size > old.size ? old : null, to = Math.min(size, L.fileBytes), latest = now() + DAY_MS;
      const add = { good: 0, bad: 0, dups: 0, rows: [], uuids: new Set() };
      const doneTo = await scan(got.fh, on?.doneTo ?? 0, to, L, (line, start, length) => {
        const b = blockOf(line, latest); if (!b) { add.bad += 1; return; }
        const has = seen.get(b.uuid); if (add.uuids.has(b.uuid) || (has !== undefined && (has !== name || on))) { add.dups += 1; return; }
        add.good += 1; add.uuids.add(b.uuid); const nums = numbersIn(b.text);
        if (nums.length) add.rows.push({ uuid: b.uuid, at: b.at, nums, file: name, start, length, images: b.images });
      }, () => { add.bad += 1; });
      // all at once, after the last read: a scan that fails half-way leaves the index as it was
      const next = { ...add, size, mtimeMs, doneTo, over: size > L.fileBytes };
      if (on) {
        for (const key of ['good', 'bad', 'dups']) next[key] += on[key];
        for (const r of add.rows) on.rows.push(r);
        for (const u of add.uuids) { on.uuids.add(u); seen.set(u, name); }
        files.set(name, { ...next, rows: on.rows, uuids: on.uuids });
      } else drop(name, next);
    } finally { await got.fh.close(); }
    return undefined;
  }
  async function round() {
    let names; try { names = (await io.readdir(dir)).filter(inWindow).sort(); } catch (e) { if (e?.code !== 'ENOENT') return; names = []; }
    for (const name of [...files.keys()]) if (!names.includes(name)) drop(name);
    for (const name of names) try { await readFile(name); } catch (e) { if (e?.code === 'ENOENT' || e?.code === 'ELOOP') drop(name); } // any other fault: the next scan looks again
    scans += 1;
  }
  const refresh = () => (busy ??= round().catch(() => {}).finally(() => { busy = null; }));
  const sum = (key) => { let n = 0; for (const f of files.values()) n += Number(f[key]); return n; };
  const stats = () => ({ good: sum('good'), bad: sum('bad'), over: sum('over'), files: files.size, scans });
  return {
    refresh, stats,
    start() { if (timer) return; void refresh(); timer = setInterval(refresh, SCAN_MS); timer.unref?.(); },
    stop() { clearInterval(timer); timer = null; },
    // { 'T-0447': 6 }: the messages that name a ticket of the board and came after it was made, so its first prompt is not one of them
    counts(tickets) {
      const byNum = new Map();
      for (const t of tickets) { const m = KEY.exec(t.key); if (m) byNum.set(Number(m[1]), { key: t.key, made: msOf(t.createdAt), n: 0 }); }
      for (const f of files.values()) for (const r of f.rows) for (const num of r.nums) { const t = byNum.get(num); if (t && r.at > t.made) t.n += 1; }
      const out = {}; for (const t of byNum.values()) if (t.n) out[t.key] = t.n;
      return out;
    },
    async read(ticketKey, tickets) {
      const m = typeof ticketKey === 'string' ? KEY.exec(ticketKey) : null, ticket = m && tickets.find((t) => t.key === ticketKey); if (!ticket) return null;
      const num = Number(m[1]), made = msOf(ticket.createdAt), rows = [];
      for (const f of files.values()) for (const r of f.rows) if (r.at > made && r.nums.includes(num)) rows.push(r);
      if (!rows.length) return null;
      const shown = rows.sort((a, b) => a.at - b.at).slice(-L.panel), messages = [], open = new Map(); let gone = 0;
      const lost = (name) => { gone += 1; const f = files.get(name); if (f) f.again = true; }; // the file is another one now: the next scan reads it from 0
      try {
        for (const r of shown) {
          try { // the block is read again at its place; another one there now, or none, is "gone", and no word of it goes out
            if (!open.has(r.file)) open.set(r.file, await openFile(r.file).catch(() => null));
            const buf = Buffer.alloc(r.length), { bytesRead } = await open.get(r.file).fh.read(buf, 0, r.length, r.start);
            const json = BEGIN.length, end = buf.indexOf(NL, json), whole = bytesRead === r.length && buf.subarray(0, json).equals(BEGIN) && end > 0 && buf.subarray(end + 1, -1).equals(END) && buf.at(-1) === NL;
            const b = whole ? blockOf(buf.subarray(json, end), Infinity) : null; if (!b || b.uuid !== r.uuid || b.at !== r.at) { lost(r.file); continue; }
            const masked = maskedTo(b.text, L.text); messages.push({ at: new Date(b.at).toISOString(), text: masked.text, cut: masked.cut || b.cut, images: b.images });
          } catch { lost(r.file); }
        }
      } finally { for (const o of open.values()) await o?.fh.close().catch(() => {}); }
      return { ticket: ticket.key, madeAt: new Date(made).toISOString(), total: rows.length, older: rows.length - shown.length, gone, bad: stats().bad, messages };
    },
  };
}

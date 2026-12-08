// CI tab API (T-0112, plan sections 4 and 7): GET only, every route after knownUser(who) on both listeners.
// Log text leaves the server cleaned (ANSI and control bytes gone) and redacted, always on WHOLE lines, so a caller
// who picks `from` inside a secret still gets none of it.
import { readSync, closeSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { once } from 'node:events';
import { DeskError } from './store.mjs';
import { ID_RE, KEY_RE, RUN_STATES, KINDS, stagesOf } from './ci-schema.mjs';

const NOT_FOUND = { status: 404, body: { error: 'not_found' } };
const LIVE = new Set(['running', 'queued']);
const DOWNLOAD = /^\/api\/ci\/runs\/[^/]+\/log\/download$/;
const bad = (message) => ({ status: 400, body: { error: 'bad_query', message } });

// ?user= on a CI route (server.mjs calls this only when the parameter is there). A download link cannot carry
// x-desk-user, so the local listener's download route alone believes ?user=, and only from a same-origin page or a
// typed address: any other stack on 127.0.0.1 is same-site and must not start a download (plan section 7).
export function ciCaller(req, url, who, { publicMode = false } = {}) {
  if (publicMode) throw new DeskError('bad_query', '?user= is not accepted on this listener');
  if (!DOWNLOAD.test(url.pathname)) return who;
  const site = req.headers['sec-fetch-site'];
  if (site !== undefined && site !== 'same-origin' && site !== 'none') throw new DeskError('bad_host', 'a download named by ?user= must come from this page');
  return who || (url.searchParams.get('user') ?? '');
}

// ---- cleaning and redaction ---------------------------------------------------------------------------------
const ANSI = /\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\)|[@-Z\\-_])/g;
const CONTROL = /[\x00-\x08\x0b-\x1f\x7f-\x9f]/g; // tab and newline stay
export const cleanLine = (s) => s.replace(ANSI, '').replace(CONTROL, '');
// Rule 1 also takes a quoted key ({"token":"x"}, {"password": "x"}) and a command-line flag (--password x).
const KEYVAL = /(password|passwd|secret|token|api[_-]?key|authorization|cookie)["']?\s*[=:]\s*/i;
const FLAG = /(?:^|\s)--?(?:password|passwd|secret|token|api[_-]?key)\s+/i;
// Rule 2: an empty user (https://:tok@h/) and a password holding @ or / (up to the last @ of the run) are credentials too.
const URLCRED = /:\/\/([^\s/@:]*):(\S*)@/g;
const BEARER = /\bBearer\s+(\S{16,})/g;
const JWT = /eyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)?/g;
const TOKENS = /gh[pousr]_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}/g;
const BEGIN = /-----BEGIN [A-Z ]*PRIVATE KEY-----/; const END = /-----END [A-Z ]*PRIVATE KEY-----/;
// The character ranges of one cleaned line that are hidden. st.inKey carries rule 6 from line to line.
function hiddenRanges(line, st) {
  const r = []; let from = 0;
  if (st.inKey) {
    const e = END.exec(line);
    if (!e) return [[0, line.length]];
    r.push([0, e.index]); st.inKey = false; from = e.index + e[0].length;
  }
  const b = BEGIN.exec(line.slice(from));
  if (b) {
    const s = from + b.index + b[0].length; const e = END.exec(line.slice(s));
    if (e) r.push([s, s + e.index]); else { r.push([s, line.length]); st.inKey = true; }
  }
  // The value to the end of the line; `true` marks a range that runs on into the next piece of a split line.
  for (const re of [KEYVAL, FLAG]) { const kv = re.exec(line); if (kv) r.push([kv.index + kv[0].length, line.length, true]); }
  for (const m of line.matchAll(URLCRED)) { const u = m.index + 3; r.push([u, u + m[1].length], [u + m[1].length + 1, u + m[1].length + 1 + m[2].length]); }
  for (const m of line.matchAll(BEARER)) r.push([m.index + m[0].length - m[1].length, m.index + m[0].length]);
  for (const re of [JWT, TOKENS]) for (const m of line.matchAll(re)) r.push([m.index, m.index + m[0].length]);
  return r.filter(([a, b]) => b > a);
}
// Characters [at, end) of the line, each hidden run (clipped to them) shown once as [hidden].
function render(line, ranges, at = 0, end = line.length) {
  const sorted = ranges.slice().sort((x, y) => x[0] - y[0]); let out = ''; let pos = at;
  for (const [a, b] of sorted) {
    if (b <= pos) continue;
    if (a >= end) break;
    out += line.slice(pos, Math.max(a, pos)) + '[hidden]'; pos = b;
    if (pos >= end) return out;
  }
  return out + line.slice(pos, end);
}
const filterLine = (text, st) => { const c = cleanLine(text); return render(c, hiddenRanges(c, st)); };
// One piece of a line that may go on in the next piece (the download splits lines over 8 MB). st.rest: a value hidden
// to the end of the line is still running (A13); st.lead: the piece before was hidden whole, so this piece's leading
// word may be the rest of a token cut in two (A12).
function filterPiece(text, st, endsLine) {
  const c = cleanLine(endsLine ? text.replace(/\r$/, '') : text); let out;
  if (st.rest) out = c ? '[hidden]' : '';
  else {
    const ranges = hiddenRanges(c, st);
    if (st.lead) { const w = /^\S*/.exec(c)[0].length; if (w) ranges.push([0, w]); }
    st.lead = false;
    if (endsLine || ranges.some((x) => x[2]) || /\s/.test(c.slice(-1))) { out = render(c, ranges); if (!endsLine && ranges.some((x) => x[2])) st.rest = true; }
    else { out = '[hidden]'; st.lead = true; } // no word boundary to cut at: the piece is hidden whole
  }
  if (endsLine) { st.rest = false; st.lead = false; }
  return out;
}
// Free text of a record (names, command, note, why) goes through the same filter as log lines (A9).
const scrub = (v) => (typeof v === 'string' ? filterLine(v, { inKey: false }) : v);
function scrubRecord(r) {
  for (const k of ['name', 'command', 'note', 'cwd']) r[k] = scrub(r[k]);
  if (r.starter) for (const k of ['agent', 'user', 'session']) r.starter[k] = scrub(r.starter[k]);
  for (const j of r.jobs ?? []) {
    for (const k of ['name', 'group', 'why', 'note']) j[k] = scrub(j[k]);
    for (const st of j.steps ?? []) { st.name = scrub(st.name); st.why = scrub(st.why); }
  }
  return r;
}

// ---- log reads ------------------------------------------------------------------------------------------------
const READ_BACK = 64 * 1024;
function readAt(fd, start, end) {
  const buf = Buffer.alloc(Math.max(0, end - start)); let n = 0;
  while (n < buf.length) { const r = readSync(fd, buf, n, buf.length - n, start + n); if (!r) break; n += r; }
  return buf.subarray(0, n);
}
const isCont = (b) => (b & 0xc0) === 0x80;
// Length of buf cut back so no UTF-8 character is split at its end.
function charSafe(buf, len) {
  let k = len - 1; while (k >= 0 && isCont(buf[k])) k -= 1;
  if (k < 0) return len;
  const lead = buf[k]; const need = lead >= 0xf0 ? 4 : lead >= 0xe0 ? 3 : lead >= 0xc0 ? 2 : 1;
  return k + need > len ? k : len;
}
const intParam = (v) => (v === null ? undefined : /^\d{1,15}$/.test(v) ? Number(v) : NaN);

// GET …/log?job=&from=&to=&tail=1 (plan section 4).
function tail(h, query, cap) {
  const params = { get: (k) => query.getAll(k).at(-1) ?? null };
  const from = intParam(params.get('from')); const to = intParam(params.get('to')); const tailOn = params.get('tail') === '1';
  if (Number.isNaN(from) || Number.isNaN(to)) return bad('from and to are byte numbers');
  const size = h.size; let start = from ?? 0;
  const answer = (o) => ({ status: 200, body: { job: h.key, from: o.from, to: o.to, size, eof: !h.running && o.to === size, truncatedHead: Boolean(o.truncatedHead), text: o.text } });
  if (start > size) return answer({ from: start, to: start, text: '' });
  const end = Math.min(to ?? size, size);
  if (end <= start) return answer({ from: start, to: start, text: '' });
  // Never start inside a UTF-8 character.
  const probe = readAt(h.fd, start, Math.min(end, start + 4)); let skip = 0; while (skip < probe.length && isCont(probe[skip])) skip += 1; start += skip;
  let truncatedHead = false;
  if (tailOn && end - start > cap) {
    // The last cap bytes of [from, to), moved forward to the next line start.
    const s = end - cap; const head = readAt(h.fd, s, end); const nl = head.indexOf(10);
    start = nl >= 0 && nl + 1 < head.length ? s + nl + 1 : s; truncatedHead = true;
    while (start < end && isCont(readAt(h.fd, start, start + 1)[0])) start += 1;
  }
  const winEnd = Math.min(end, start + cap);
  const rb = Math.max(0, start - READ_BACK);
  // Read back to the line start and read ahead past the window: a line served in part is still redacted as a whole
  // line, so a token cut by the window edge is recognised on both sides of the cut.
  const ahead = readAt(h.fd, rb, Math.min(size, winEnd + READ_BACK)); const buf = ahead.subarray(0, winEnd - rb); const win = buf.subarray(start - rb);
  let cut = win.length;
  if (!(!h.running && start + win.length === size)) {
    const nl = win.lastIndexOf(10);
    if (nl >= 0) cut = nl + 1;
    else {
      // One line longer than the window (or a line still being written): served whole so `to` moves, cut back to a
      // space when there is one (a token is never cut in half) and always to a whole UTF-8 character. The plan says
      // UTF-8 boundary only; the cut at the last space is added on purpose (W1 adversarial check).
      const sp = Math.max(win.lastIndexOf(0x20), win.lastIndexOf(0x09));
      cut = charSafe(win, sp > 0 ? sp + 1 : win.length);
      if (cut === 0) cut = win.length;
    }
  }
  const stop = start - rb + cut; // end of what is served, in buf
  // Redaction runs on whole lines: from the read-back point (after its first newline, unless it is the file start
  // or holds none: then the 64 KB point counts as a line start) through what is served; earlier lines feed state only.
  let at = 0;
  if (rb > 0) { const nl = buf.subarray(0, start - rb).indexOf(10); if (nl >= 0) at = nl + 1; }
  const st = { inKey: false }; const dec = new TextDecoder('utf-8'); let text = '';
  while (at < stop) {
    const nl = ahead.indexOf(10, at); const whole = nl >= 0 ? nl : ahead.length; // the line's end, past the window if need be
    const lineEnd = Math.min(whole, stop); const next = whole < stop ? whole + 1 : stop;
    const line = cleanLine(dec.decode(ahead.subarray(at, whole)).replace(/\r$/, ''));
    const ranges = hiddenRanges(line, st); const lineStart = rb + at;
    if (rb + next > start) {
      const charsTo = (b) => cleanLine(dec.decode(ahead.subarray(at, b))).length;
      const atChar = lineStart >= start ? 0 : charsTo(start - rb);
      const endChar = lineEnd === whole ? line.length : charsTo(lineEnd);
      text += render(line, ranges, Math.min(atChar, line.length), Math.min(endChar, line.length)) + (whole < stop ? '\n' : '');
    }
    at = next;
  }
  return answer({ from: start, to: start + cut, truncatedHead, text });
}

// The whole log streamed through the same line filter; never read whole.
// A line over 8 MB is cut at its last space or tab (filterPiece carries the hiding over the cut).
const PIECE = 8 * 1024 * 1024;
async function pipeLog(res, h, st) {
  const chunk = Buffer.alloc(64 * 1024); let pos = 0; let parts = []; let partLen = 0;
  const write = async (s) => { if (s && !res.write(s)) await once(res, 'drain'); };
  while (pos < h.size && !res.destroyed) {
    const n = readSync(h.fd, chunk, 0, Math.min(chunk.length, h.size - pos), pos); if (!n) break; pos += n;
    const b = Buffer.from(chunk.subarray(0, n)); let at = 0; let out = ''; let nl;
    while ((nl = b.indexOf(10, at)) >= 0) {
      parts.push(b.subarray(at, nl)); out += filterPiece(Buffer.concat(parts).toString('utf8'), st, true) + '\n';
      parts = []; partLen = 0; at = nl + 1;
    }
    if (at < b.length) { parts.push(b.subarray(at)); partLen += b.length - at; }
    if (partLen > PIECE) {
      const c = Buffer.concat(parts); const ws = Math.max(c.lastIndexOf(0x20), c.lastIndexOf(0x09));
      const k = ws >= 0 ? ws + 1 : charSafe(c, c.length);
      out += filterPiece(c.subarray(0, k).toString('utf8'), st, false);
      const rest = c.subarray(k); parts = rest.length ? [rest] : []; partLen = rest.length;
    }
    await write(out);
  }
  if (partLen && !res.destroyed) await write(filterPiece(Buffer.concat(parts).toString('utf8'), st, true));
}

async function download(ci, id, key, max) {
  const keys = key === null ? await ci.jobKeys(id) : [key];
  if (!keys) return NOT_FOUND;
  const handles = [];
  for (const k of keys) { const h = await ci.openLog(id, k); if (h) handles.push(h); else if (key !== null) return NOT_FOUND; }
  const closeAll = () => { for (const h of handles) try { closeSync(h.fd); } catch { /* closed */ } };
  if (!handles.length) return NOT_FOUND;
  if (handles.reduce((a, h) => a + h.size, 0) > max) { closeAll(); return { status: 413, body: { error: 'too_big', message: `the log is over ${max} bytes; read it on QServer` } }; }
  return {
    status: 200,
    async download(res) {
      try {
        res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'content-disposition': `attachment; filename="${id}${key === null ? '' : `-${key}`}.log"`,
          'x-content-type-options': 'nosniff', 'cache-control': 'no-store' });
        for (const h of handles) {
          if (key === null) { const ok = res.write(`===== ${scrub(h.name)} =====\n`); if (!ok) await once(res, 'drain'); }
          await pipeLog(res, h, { inKey: false, rest: false, lead: false });
        }
        res.end();
      } finally { closeAll(); }
    },
  };
}

// ---- list and run --------------------------------------------------------------------------------------------
function listAnswer(ci, all, query, logs) {
  const cfg = ci.config; const q = {};
  const params = { get: (k) => query.getAll(k).at(-1) ?? null }; // a repeated parameter: the last one counts
  const range = (name, lo, hi, dflt) => {
    const v = params.get(name); if (v === null || v === '') return dflt;
    const n = /^\d{1,4}$/.test(v) ? Number(v) : NaN; return n >= lo && n <= hi ? n : NaN;
  };
  q.days = range('days', 1, 90, Number(cfg.days) || 14); q.limit = range('limit', 1, 500, Number(cfg.limit) || 200);
  if (Number.isNaN(q.days)) return bad('days is 1 to 90');
  if (Number.isNaN(q.limit)) return bad('limit is 1 to 500');
  const state = params.get('state') ?? ''; const kind = params.get('kind') ?? ''; const text = (params.get('q') ?? '').trim().toLowerCase();
  if (state && state !== 'all' && !RUN_STATES.includes(state)) return bad(`state is one of ${RUN_STATES.join(', ')}`);
  if (kind && !KINDS.includes(kind)) return bad(`kind is one of ${KINDS.join(', ')}`);
  if (text.length > 200) return bad('q is at most 200 characters');
  const since = ci.now() - q.days * 86400000;
  all.runs.forEach(scrubRecord); // copies made by ci.list(): the scan's index is untouched
  const recent = all.runs.filter((r) => LIVE.has(r.state) || Date.parse(r.startedAt) >= since);
  const hit = (r) => (!state || state === 'all' || r.state === state) && (!kind || r.kind === kind)
    && (!text || [r.name, r.branch, r.starter?.ticket, r.ticketKey].some((v) => typeof v === 'string' && v.toLowerCase().includes(text)) || (r.sha ?? '').startsWith(text));
  const rows = recent.filter(hit).sort((a, b) => (LIVE.has(b.state) - LIVE.has(a.state)) || (a.startedAt < b.startedAt ? 1 : a.startedAt > b.startedAt ? -1 : 0))
    .slice(0, q.limit).map((r) => ({
      id: r.id, source: r.source, kind: r.kind, name: r.name, repo: r.repo, branch: r.branch, sha: r.sha, starter: r.starter, ticketKey: r.ticketKey ?? null,
      state: r.state, startedAt: r.startedAt, endedAt: r.endedAt, seconds: r.seconds, approx: r.approx, note: r.note, stamps: r.stamps,
      stages: stagesOf(r.jobs).map((s) => ({ group: s.group, state: s.state, seconds: s.seconds, shards: s.shards.length, expected: s.expected })),
    }));
  const { load, threads, loadLimit } = ci.load();
  // The ETag covers the whole of every listed run (a step that lands changes it), not only the row fields.
  const tagged = recent.filter(hit).map((r) => r.id);
  return { status: 200, tag: { runs: all.runs.filter((r) => tagged.includes(r.id)), logs, skipped: all.skipped, limit: q.limit,
    loadTenths: load.map((v) => Math.round(v * 10) / 10), threads, loadLimit }, body: { at: new Date(ci.now()).toISOString(), load, threads, loadLimit,
    running: recent.filter((r) => r.state === 'running').length, queued: recent.filter((r) => r.state === 'queued').length,
    skipped: all.skipped, logs, runs: rows } };
}

// The four routes of plan section 4; anything else under /api/ci is 404 (no write route exists).
export async function ciRoute(ci, req, url, { publicMode = false } = {}) {
  if (req.method !== 'GET') return NOT_FOUND;
  const logs = !publicMode || ci.config.publicLogs !== false;
  if (url.pathname === '/api/ci/runs') return listAnswer(ci, await ci.list(), url.searchParams, logs);
  const m = /^\/api\/ci\/runs\/([^/]+)(\/log(\/download)?)?$/.exec(url.pathname);
  if (!m || !ID_RE.test(m[1])) return NOT_FOUND;
  const id = m[1];
  if (!m[2]) {
    const r = await ci.get(id); if (!r) return NOT_FOUND;
    scrubRecord(r);
    const c = ci.config;
    return { status: 200, tag: true, body: { ...r, stages: stagesOf(r.jobs), timings: { listMs: Number(c.listMs), runMs: Number(c.runMs), tailMs: Number(c.tailMs) }, ticketKey: r.ticketKey ?? null, logs } };
  }
  if (!logs) return { status: 403, body: { error: 'local_only', message: 'Logs are readable on QServer only' } };
  const key = url.searchParams.getAll('job').at(-1) ?? null; // a repeated parameter: the last one counts (M2)
  if (m[3]) {
    if (key !== null && !KEY_RE.test(key)) return NOT_FOUND;
    return download(ci, id, key, Number(ci.config.downloadMaxBytes));
  }
  if (key === null || !KEY_RE.test(key)) return NOT_FOUND;
  const h = await ci.openLog(id, key); if (!h) return NOT_FOUND;
  try { return tail(h, url.searchParams, Math.max(1, Number(ci.config.tailBytes) || 262144)); } finally { closeSync(h.fd); }
}

// ---- answering -----------------------------------------------------------------------------------------------
// D6: a private weak ETag (304) and gzip for the list and run answers. T-0099's src/compress.mjs and
// public/condget.js (riding on T-0043 r2) do this for every answer; at the T-0112 rebase over T-0043 r2 this helper
// goes, the /api/ci paths join compress.mjs TAGGED and `at` and running seconds its unhashed keys. NOT `load`: the plan's
// D6 leaves load unhashed, but then a 304 would keep a stale load on the page; the list tag carries it rounded to
// 0.1 (listAnswer), and the rebase must keep that (hash load rounded, never leave it out).
function volatile(k, v) {
  if (k === 'at' || k === 'load') return undefined;
  if (k === 'seconds' && this && LIVE.has(this.state)) return undefined; // a running clock is not a change
  return v;
}
const tagOf = (body) => `W/"${createHash('sha1').update(JSON.stringify(body, volatile)).digest('base64url')}"`;
export async function writeCi(req, res, answer) {
  const a = answer ?? NOT_FOUND;
  if (a.download) return a.download(res);
  const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', vary: 'accept-encoding' };
  if (a.status === 200 && a.tag) {
    headers.etag = tagOf(a.tag === true ? a.body : a.tag);
    const inm = String(req.headers['if-none-match'] ?? '').split(',').map((s) => s.trim());
    if (inm.includes(headers.etag)) { res.writeHead(304, { etag: headers.etag, 'cache-control': 'no-store', vary: 'accept-encoding' }); return res.end(); }
  }
  const text = JSON.stringify(a.body);
  if (/\bgzip\b/.test(String(req.headers['accept-encoding'] ?? '')) && Buffer.byteLength(text) > 1024) {
    res.writeHead(a.status, { ...headers, 'content-encoding': 'gzip' }); return res.end(gzipSync(text));
  }
  res.writeHead(a.status, headers); return res.end(text);
}

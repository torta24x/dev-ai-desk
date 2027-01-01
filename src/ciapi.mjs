// CI tab API (T-0112, plan sections 4 and 7): GET only, every route after knownUser(who) on both listeners.
// Log text leaves the server cleaned (ANSI and control bytes gone) and redacted, always on WHOLE lines, so a caller
// who picks `from` inside a secret still gets none of it.
import { readSync, closeSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { DeskError } from './store.mjs';
import { ID_RE, KEY_RE, KINDS, LIVE } from './ci-schema.mjs';
import { cleanLine, hiddenRanges, render, filterPiece, redactText } from './ci-redact.mjs';
import { ORIGINS, RUN_VIEW_STATES, facetsOf, parseGhId, rowOf, viewLocal } from './ci-view.mjs'; // Delta 2026-12-29 (T-0329)
import { turns } from './ci-github.mjs';

const NOT_FOUND = { status: 404, body: { error: 'not_found' } };
const DOWNLOAD = /^\/api\/ci\/runs\/[^/]+\/log\/download$/;
// The poll timings the page follows (T-0114): one shape for the run answer and the list answer.
const timingsOf = (c) => ({ listMs: Number(c.listMs), runMs: Number(c.runMs), tailMs: Number(c.tailMs) });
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

// ---- log reads ------------------------------------------------------------------------------------------------
const READ_BACK = 64 * 1024;
const LINE_BACK = 8 * 1024 * 1024; // how far back a line start is looked for (T-0114 6a)
// h = an open log: a file ({ fd }) or, for a job of GitHub, bytes in memory ({ read(start, end) }) (T-0329).
function readAt(h, start, end) {
  if (h.read) return h.read(start, Math.max(start, end));
  const fd = h.fd; const buf = Buffer.alloc(Math.max(0, end - start)); let n = 0;
  while (n < buf.length) { const r = readSync(fd, buf, n, buf.length - n, start + n); if (!r) break; n += r; }
  return buf.subarray(0, n);
}
const closeLog = (h) => { if (!h.read) closeSync(h.fd); };
const isCont = (b) => (b & 0xc0) === 0x80;
// Length of buf cut back so no UTF-8 character is split at its end.
function charSafe(buf, len) {
  let k = len - 1; while (k >= 0 && isCont(buf[k])) k -= 1;
  if (k < 0) return len;
  const lead = buf[k]; const need = lead >= 0xf0 ? 4 : lead >= 0xe0 ? 3 : lead >= 0xc0 ? 2 : 1;
  return k + need > len ? k : len;
}
// Is there a newline at or after byte `from`? Looked for 64 KB at a time, at most 8 MB ahead (a line still longer
// than that counts as unfinished and waits, as before).
function newlineAfter(h, from, size) {
  for (let at = from; at < size && at < from + 8 * 1024 * 1024; at += 65536) if (readAt(h, at, Math.min(size, at + 65536)).indexOf(10) >= 0) return true;
  return false;
}
const intParam = (v) => (v === null ? undefined : /^\d{1,15}$/.test(v) ? Number(v) : NaN);

// GET …/log?job=&from=&to=&tail=1 (plan section 4).
function tailQuery(query) {
  const params = { get: (k) => query.getAll(k).at(-1) ?? null };
  const from = intParam(params.get('from')); const to = intParam(params.get('to')); const tailOn = params.get('tail') === '1';
  if (Number.isNaN(from) || Number.isNaN(to)) return { error: bad('from and to are byte numbers') };
  return { from, to, tailOn };
}
// Start of the line holding byte `rb` (the byte right after the last newline before it), or -1 when none lies within 8 MB.
function lineStartBefore(h, rb) {
  let p = rb;
  while (p > 0) {
    if (rb - p >= LINE_BACK) return -1;
    const from = Math.max(0, p - READ_BACK); const nl = readAt(h, from, p).lastIndexOf(10);
    if (nl >= 0) return from + nl + 1;
    p = from;
  }
  return 0;
}
// Where the served window starts: `from` moved off a UTF-8 continuation byte, and with tail=1 the last cap bytes of
// [from, end) moved forward to the next line start.
function tailStart(h, from, end, tailOn, cap) {
  let start = from; let truncatedHead = false;
  // Never start inside a UTF-8 character.
  const probe = readAt(h, start, Math.min(end, start + 4)); let skip = 0; while (skip < probe.length && isCont(probe[skip])) skip += 1; start += skip;
  if (tailOn && end - start > cap) {
    const s = end - cap; const head = readAt(h, s, end); const nl = head.indexOf(10);
    start = nl >= 0 && nl + 1 < head.length ? s + nl + 1 : s; truncatedHead = true;
    while (start < end && isCont(readAt(h, start, start + 1)[0])) start += 1;
  }
  return { start, truncatedHead };
}
// How many bytes of the window `win` (starting at `start`, at most up to winEnd) are served.
function tailCut(h, win, start, winEnd, cap) {
  if (!h.running && start + win.length === h.size) return win.length;
  const nl = win.lastIndexOf(10);
  if (nl >= 0) return nl + 1;
  // One line longer than the window (or a line still being written): served whole so `to` moves, cut back to a
  // space when there is one (a token is never cut in half) and always to a whole UTF-8 character. The plan says
  // UTF-8 boundary only; the cut at the last space is added on purpose (W1 adversarial check).
  // F1: on a running job such a window is served only when it is full (a line longer than the cap): a short
  // line still being written waits for its newline (text '', to = from), so a token is never shown half-typed.
  const full = win.length >= cap;
  const sp = Math.max(win.lastIndexOf(0x20), win.lastIndexOf(0x09));
  // B2b: a running job's full window with no space in it would cut a word (maybe a token being written): it waits too.
  // N1 (round 4): only while that line is still unfinished; a finished long line with no space is served whole.
  const lineDone = newlineAfter(h, winEnd, h.size);
  if (h.running && (!full || (sp <= 0 && !lineDone))) return 0;
  const cut = charSafe(win, sp > 0 ? sp + 1 : win.length);
  return cut === 0 ? win.length : cut; // a window of one cut character: served so `to` moves
}
// Redaction runs on whole lines: from `at` (a line start in ahead; -1 = the first line has no known start, so what is
// served of it is hidden whole) through what is served; earlier lines feed state only.
function redactWindow(ahead, buf, rb, start, stop, at0) {
  const hideFirst = at0 < 0; let at = Math.max(0, at0);
  const st = { inKey: false }; const dec = new TextDecoder('utf-8'); let text = '';
  while (at < stop) {
    const nl = ahead.indexOf(10, at); const whole = nl >= 0 ? nl : ahead.length; // the line's end, past the window if need be
    const lineEnd = Math.min(whole, stop); const next = whole < stop ? whole + 1 : stop;
    const line = cleanLine(dec.decode(ahead.subarray(at, whole)).replace(/\r$/, ''));
    const ranges = hideFirst && at === 0 ? [[0, line.length]] : hiddenRanges(line, st); const lineStart = rb + at;
    if (rb + next > start) {
      const charsTo = (b) => cleanLine(dec.decode(ahead.subarray(at, b))).length;
      const atChar = lineStart >= start ? 0 : charsTo(start - rb);
      const endChar = lineEnd === whole ? line.length : charsTo(lineEnd);
      text += render(line, ranges, Math.min(atChar, line.length), Math.min(endChar, line.length)) + (whole < stop ? '\n' : '');
    }
    at = next;
  }
  return text;
}
// The bytes redaction reads for the window [start, winEnd): read back to a line start and ahead past the window, so a
// line served in part is still redacted as a whole line (a token cut by the window edge is recognised on both sides).
// With no newline in the 64 KB read-back the line start is looked for further back, 64 KB at a time, 8 MB at most (the
// file start counts as a line start). None found: `at` is -1 and the served part of that first line is hidden whole.
function tailRead(h, start, winEnd) {
  let rb = Math.max(0, start - READ_BACK); let ahead = readAt(h, rb, Math.min(h.size, winEnd + READ_BACK));
  let nl = rb > 0 ? ahead.subarray(0, start - rb).indexOf(10) : -1; let at = nl >= 0 ? nl + 1 : 0;
  if (rb > 0 && nl < 0) {
    const ls = lineStartBefore(h, rb);
    if (ls >= 0) { rb = ls; ahead = readAt(h, rb, Math.min(h.size, winEnd + READ_BACK)); } else at = -1;
  }
  const buf = ahead.subarray(0, winEnd - rb);
  return { rb, ahead, buf, win: buf.subarray(start - rb), at };
}
function tail(h, query, cap) {
  const q = tailQuery(query); if (q.error) return q.error;
  const size = h.size;
  const answer = (o) => ({ status: 200, body: { job: h.key, from: o.from, to: o.to, size, eof: !h.running && o.to === size, truncatedHead: Boolean(o.truncatedHead), text: o.text } });
  if ((q.from ?? 0) > size) return answer({ from: q.from ?? 0, to: q.from ?? 0, text: '' });
  const end = Math.min(q.to ?? size, size);
  if (end <= (q.from ?? 0)) return answer({ from: q.from ?? 0, to: q.from ?? 0, text: '' });
  const { start, truncatedHead } = tailStart(h, q.from ?? 0, end, q.tailOn, cap);
  const winEnd = Math.min(end, start + cap);
  const { rb, ahead, buf, win, at } = tailRead(h, start, winEnd);
  const cut = tailCut(h, win, start, winEnd, cap);
  const text = redactWindow(ahead, buf, rb, start, start - rb + cut, at);
  return answer({ from: start, to: start + cut, truncatedHead, text });
}

// The whole log streamed through the same line filter; never read whole.
// B3: a write that must wait waits for drain OR the end of the connection, so a download the client drops settles
// (pipeLog stops on res.destroyed) and its fds are closed in download()'s finally.
const drained = (res) => new Promise((ok) => {
  const done = () => { res.off('drain', done); res.off('close', done); res.off('error', done); ok(); };
  res.on('drain', done); res.on('close', done); res.on('error', done);
});
// A line over 8 MB is cut at its last space or tab (filterPiece carries the hiding over the cut).
const PIECE = 8 * 1024 * 1024;
async function pipeLog(res, h, st) {
  const CHUNK = 64 * 1024; let pos = 0; let parts = []; let partLen = 0;
  const write = async (s) => { if (s && !res.write(s)) await drained(res); };
  while (pos < h.size && !res.destroyed) {
    const b = readAt(h, pos, Math.min(h.size, pos + CHUNK)); if (!b.length) break; pos += b.length;
    let at = 0; let out = ''; let nl;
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
    await write(out); await new Promise((ok) => { setImmediate(ok); }); // T-0329: other callers get their turn between two pieces
  }
  // L4: a running log's last line without a newline is still being written; it is left out, as the tail does (F1).
  if (partLen && !res.destroyed && !h.running) await write(filterPiece(Buffer.concat(parts).toString('utf8'), st, true));
}

const hereWord = (ci) => { const label = ci.machine?.label; return !label || ci.machine.id === 'local' ? 'this machine' : label; }; // T-0425
async function download(ci, id, key, max) {
  const keys = key === null ? await ci.jobKeys(id) : [key];
  if (!keys) return NOT_FOUND;
  const handles = [];
  for (const k of keys) { const h = await ci.openLog(id, k); if (h?.refuse) return h.refuse; if (h) handles.push(h); else if (key !== null) return NOT_FOUND; }
  const closeAll = () => { for (const h of handles) try { closeLog(h); } catch { /* closed */ } };
  if (!handles.length) return NOT_FOUND;
  if (handles.reduce((a, h) => a + h.size, 0) > max) { closeAll(); return { status: 413, body: { error: 'too_big', message: `the log is over ${max} bytes; read it on ${hereWord(ci)}` } }; }
  return {
    status: 200,
    async download(res) {
      try {
        res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'content-disposition': `attachment; filename="${id}${key === null ? '' : `-${key}`}.log"`,
          'x-content-type-options': 'nosniff', 'cache-control': 'no-store' });
        for (const h of handles) {
          if (res.destroyed) break;
          if (key === null && !res.write(`===== ${redactText(h.name)} =====\n`)) await drained(res);
          await pipeLog(res, h, { inKey: false, rest: false, lead: false });
        }
        res.end();
      } catch (e) {
        // L5: the headers are already sent, so the server's own error answer cannot follow: end the connection here.
        res.destroy(e);
      } finally { closeAll(); }
    },
  };
}

// ---- list and run --------------------------------------------------------------------------------------------
// B1: the public listener gets no machine detail the page does not use: no command, cwd, host, pid or session id.
function forPublic(r) {
  for (const k of ['command', 'cwd', 'host', 'pid', 'pidStart']) delete r[k];
  if (r.starter) delete r.starter.session;
  return r;
}
// Delta 2026-12-25 (T-0256): a guest (see.guest, src/guest-view.mjs) gets the runs of open projects only, no log, and nothing of the machine: its load,
// its limits and what it skipped are null. The runs are left out before anything is counted or hashed.
const OF_THE_BOX = { load: null, threads: null, loadLimit: null, skipped: null, timings: null };
// The filters of the list. A text filter is compared, never used in a command or a path.
const TEXTS = { workflow: 100, repo: 100, event: 40, branch: 300, actor: 100 };
function listQuery(query, cfg) {
  const get = (k) => query.getAll(k).at(-1) ?? null; // a repeated parameter: the last one counts
  const range = (name, lo, hi, dflt) => {
    const v = get(name); if (v === null || v === '') return dflt;
    const n = /^\d{1,4}$/.test(v) ? Number(v) : NaN; return n >= lo && n <= hi ? n : NaN;
  };
  const q = { days: range('days', 1, 90, Number(cfg.days) || 14), limit: range('limit', 1, 500, Number(cfg.limit) || 200),
    state: get('state') || 'all', kind: get('kind') ?? '', source: get('source') || 'all', text: (get('q') ?? '').trim().toLowerCase(), is: [] };
  if (Number.isNaN(q.days)) return { error: bad('days is 1 to 90') };
  if (Number.isNaN(q.limit)) return { error: bad('limit is 1 to 500') };
  const states = [...RUN_VIEW_STATES, 'noskip', 'all'];
  if (!states.includes(q.state)) return { error: bad(`state is one of ${states.join(', ')}`) };
  if (q.kind && !KINDS.includes(q.kind)) return { error: bad(`kind is one of ${KINDS.join(', ')}`) };
  if (!['all', ...ORIGINS].includes(q.source)) return { error: bad('source is one of all, local, github') };
  if (q.text.length > 200) return { error: bad('q is at most 200 characters') };
  for (const [k, max] of Object.entries(TEXTS)) {
    const v = get(k); if (v === null || v === '') continue;
    if (v.length > max) return { error: bad(`${k} is at most ${max} characters`) };
    q.is.push([k, v]);
  }
  return q;
}
const inText = (r, text) => [r.name, r.title, r.workflow, r.branch, r.starter?.ticket, r.ticketKey].some((v) => typeof v === 'string' && v.toLowerCase().includes(text))
  || (r.sha ?? '').startsWith(text);
const matches = (r, q) => (q.state === 'all' || (q.state === 'noskip' ? r.state !== 'skipped' : r.state === q.state)) && (!q.kind || r.kind === q.kind)
  && q.is.every(([k, v]) => r[k] === v) && (!q.text || inText(r, q.text));
const newestFirst = (a, b) => (LIVE.has(b.state) - LIVE.has(a.state)) || (a.startedAt < b.startedAt ? 1 : a.startedAt > b.startedAt ? -1 : 0);
// A local run in the shape of the tab, or null when this guest may not see it. That is decided by the repo the run itself carries, as
// before T-0329; the project found for it adds its name, title and pull request, and to a guest only when it is open too.
function localView(ci, run, see) {
  if (see?.guest && !see.runOpen(run)) return null;
  let facts = ci.facts?.(run.id, { mayAsk: !see?.guest }) ?? null;
  if (see?.guest && facts?.project && !see.runOpen({ ...run, repo: facts.project })) facts = { ...facts, project: null, title: null, pr: null };
  return viewLocal(run, facts);
}
// Every run of both sources in one shape, as this caller may see them. A guest's runs are left out before anything is counted
// or hashed, and scrubbed before ?q= looks: a hit must not tell of a hidden word.
async function viewsFor(ci, all, see, publicMode, t) {
  const out = [];
  const local = all.runs.map((r) => () => localView(ci, r, see)); // the runs are copies made by ci.list(): the scan's index is untouched
  for (const make of [...local, ...(ci.github?.rows() ?? []).map((r) => () => (see?.guest && !see.runOpen(r) ? null : r))]) {
    if (t.due()) await t.turn();
    let r = make(); if (!r) continue; if (see?.guest) r = see.scrub(r);
    out.push(publicMode ? forPublic(r) : r);
  }
  return out;
}
async function listAnswer(ci, query, logs, publicMode, see, onStep) {
  const cfg = ci.config; const q = listQuery(query, cfg); if (q.error) return q.error;
  await ci.github?.open?.(); // the kept rows, the first time
  const t = turns(onStep); if (!see?.guest) ci.github?.watch(); // the read is not waited for; a guest starts none
  const all = await ci.list(); if (t.due()) await t.turn();
  const runs = await viewsFor(ci, all, see, publicMode, t);
  const since = ci.now() - q.days * 86400000;
  const recent = runs.filter((r) => LIVE.has(r.state) || Date.parse(r.startedAt) >= since);
  const hits = recent.filter((r) => matches(r, q)).sort(newestFirst);
  const of = (origin) => hits.filter((r) => r.origin === origin); const local = of('local'); const github = of('github');
  // The limit counts for each source, so a busy one never pushes the other out.
  const rows = [...(q.source === 'github' ? [] : local.slice(0, q.limit)), ...(q.source === 'local' ? [] : github.slice(0, q.limit))].sort(newestFirst).map(rowOf);
  const body = { days: Number(cfg.days) || 14, counts: { all: hits.length, local: local.length, github: github.length },
    more: { local: Math.max(0, local.length - q.limit), github: Math.max(0, github.length - q.limit) }, facets: facetsOf(recent),
    running: recent.filter((r) => r.state === 'running').length, queued: recent.filter((r) => r.state === 'queued').length, timings: timingsOf(cfg), skipped: all.skipped, logs,
    ...(see?.guest ? {} : { github: ci.github?.state() ?? { state: 'off' } }) };
  // The ETag covers the whole of every matching run (a step that lands changes it), not only the row fields; one hash a run, in turns.
  const marks = []; for (const r of hits) { if (t.due()) await t.turn(); marks.push(tagOf(r)); }
  const { load, threads, loadLimit } = ci.load(); if (t.due()) await t.turn();
  const tag = { ...body, runs: marks, limit: q.limit, source: q.source, loadTenths: load.map((v) => Math.round(v * 10) / 10), threads, loadLimit };
  const answer = { status: 200, tag, body: { at: new Date(ci.now()).toISOString(), ...body, load, threads, loadLimit, runs: rows } };
  if (see?.guest) { Object.assign(tag, OF_THE_BOX, { loadTenths: null }); Object.assign(answer.body, OF_THE_BOX); }
  return answer;
}
// One run of either source: the full record, the run of the same commit in the other source, and what the page follows.
async function runAnswer(ci, id, { logs, ghLogs, publicMode, see }) {
  const gh = parseGhId(id) !== null; const mayAsk = !see?.guest; await ci.github?.open?.(); if (mayAsk) ci.github?.watch();
  if (gh) await ci.scanned?.(); // a run of a hidden ticket stays hidden on the first call too
  const found = gh ? await ci.github?.get(id, { mayAsk }) : await ci.get(id); if (!found) return NOT_FOUND;
  const r = gh ? found : localView(ci, found, see); if (!r || (gh && see?.guest && !see.runOpen(r))) return NOT_FOUND;
  let twin = (r.sha && (gh ? await ci.bySha?.(r.sha) : ci.github?.bySha(r.sha))) || null; if (twin && see?.guest && !see.runOpen(twin)) twin = null;
  const timings = timingsOf(ci.config); if (gh && LIVE.has(r.state)) timings.runMs = Math.max(timings.runMs, 15000); // GitHub is asked every 30 s at most
  const body = { ...r, timings, twin: twin && { id: twin.id, origin: gh ? 'local' : 'github', state: twin.state },
    attemptIds: gh ? ci.github.attemptIds(id) : [id], logs: gh ? ghLogs : logs };
  if (publicMode) forPublic(body);
  return { status: 200, tag: true, body: see?.guest ? see.scrub({ ...body, timings: null }) : body };
}

// The four routes of plan section 4; anything else under /api/ci is 404 (no write route exists).
export async function ciRoute(ci, req, url, { publicMode = false, see = null, isOwner = false, onStep = null } = {}) {
  if (req.method !== 'GET') return NOT_FOUND;
  const logs = !see?.guest && (!publicMode || ci.config.publicLogs !== false); // a guest: no log, said before the run is looked up
  if (url.pathname === '/api/ci/runs') return listAnswer(ci, url.searchParams, logs, publicMode, see, onStep);
  const m = /^\/api\/ci\/runs\/([^/]+)(\/log(\/download)?)?$/.exec(url.pathname);
  if (!m || !ID_RE.test(m[1])) return NOT_FOUND;
  const id = m[1]; const gh = parseGhId(id) !== null;
  const ghLogs = logs && !publicMode && isOwner; // Delta (T-0329): a log of GitHub names machines and folders: an owner on the local address, whatever publicLogs says
  if (!m[2]) return runAnswer(ci, id, { logs, ghLogs, publicMode, see });
  if (!logs || (gh && publicMode)) return { status: 403, body: { error: 'local_only', message: `Logs are readable on ${hereWord(ci)} only` } };
  if (gh && !ghLogs) return { status: 403, body: { error: 'owner_only', message: 'Logs of GitHub are for an owner' } };
  const key = url.searchParams.getAll('job').at(-1) ?? null; // a repeated parameter: the last one counts (M2)
  if (gh && !ci.github) return NOT_FOUND;
  if (gh) await ci.scanned?.();
  if (m[3]) {
    if (key !== null && !KEY_RE.test(key)) return NOT_FOUND;
    if (gh && key === null) return bad('name one job: a log of GitHub is read for one job at a time');
    return download(gh ? ci.github : ci, id, key, Number(ci.config.downloadMaxBytes));
  }
  if (key === null || !KEY_RE.test(key)) return NOT_FOUND;
  const cap = Math.max(1, Number(ci.config.tailBytes) || 262144);
  if (gh) return githubLog(ci.github, id, key, url.searchParams, cap);
  const h = await ci.openLog(id, key); if (!h) return NOT_FOUND;
  try { return tail(h, url.searchParams, cap); } finally { closeLog(h); }
}
async function githubLog(github, id, key, query, cap) {
  const step = intParam(query.getAll('step').at(-1) ?? null); if (Number.isNaN(step)) return bad('step is a number');
  const h = await github.openLog(id, key, step ?? null); if (!h) return NOT_FOUND;
  if (h.refuse) return h.refuse;
  const answer = tail(h, query, cap); if (answer.status === 200) answer.body.step = h.step;
  return answer;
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

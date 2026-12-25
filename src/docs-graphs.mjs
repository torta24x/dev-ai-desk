// The diagrams of the Docs tab (T-0252): the definitions of one folder in, checked against the files they name, finished JSON out.
// Δ 2026-12-25 (T-0252): new file. It runs in src/docs-worker.mjs, never on the main thread. Nothing is written.
//   readGraphs({ dir, home, flows, inForce, graphs, ids, crontab, run, fs, kept, now, clock }) -> { listText, byId }
//     flows = the model of readFlows or null, inForce = the flow word or null, graphs = GRAPHS of src/pipeline.mjs, ids(path) = the id of a file on the map or null
//     run = execFileSync or a stand-in, kept = a Map the caller holds between scans; byId = Map id -> JSON text of one graph
// One definition that is wrong gives { id, title, failed: code } and leaves the others alone.
// No path, crontab line, setting or hook command goes out: a file is its last two path parts, a proof is a word, a number or a time.
// A source text is masked as a whole and then parsed. Settings are the exception: the mask breaks their JSON, so hookOf reads them raw, gives
// out event, matcher and label only, and that is masked here.
import nodeFs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { basename, dirname, join, normalize } from 'node:path';
import { joinGraphs } from './docs-graph-chain.mjs';
import { cronOf, lastOf } from './docs-graph-cron.mjs';
import { envOf, gitText, hookOf, scanRun } from './docs-graph-hooks.mjs';
import { maskDoc } from './docs-mask.mjs';
import { codeOf } from './docs-reader.mjs';

export const LIMITS = Object.freeze({ definitions: 12, definitionBytes: 65_536, boxes: 60, rows: 20, edges: 120, files: 60, title: 40, row: 60, label: 14, list: 40, note: 200, sourceBytes: 524_288, budgetMs: 2000, within: 8784 });
export const GRAPH_ID = /^[a-z][a-z0-9-]{0,30}$/;
const NAME = /^[A-Za-z][A-Za-z0-9+-]{0,40}$/, KEY_WORD = /^[a-z][a-z0-9-]{0,20}$/;
const WORDS = { gone: 'file is gone', unproven: 'proof line not found', unread: 'could not be read', planned: 'planned', elsewhere: 'not visible from here', session: 'by a session', off: 'off',
  wired: 'wired', notwired: 'not wired', nolog: 'no log', nocron: 'not in the cron table', trouble: 'ran with errors', late: 'late' };
// A declared state never hides a real fault: BROKEN and FAULTY win over it.
const BROKEN = new Set(['gone', 'unproven', 'unread']), FAULTY = new Set([...BROKEN, 'trouble', 'late']), TO_CHECK = new Set([...FAULTY, 'nocron', 'notwired']), STATES = new Set(['planned', 'session', 'elsewhere', 'off']);
const JOIN_CODES = new Set(['flows_unread', 'graph_unknown']); // what joinGraphs may say
const KINDS = ['line', 'list', 'cron', 'last', 'hook', 'env'], STAND_FOR = { list: 'steps', cron: 'schedule', last: 'last run', hook: 'hook', env: 'setting', line: '' };

const ADDRESS = /(?<![\d.])\d{1,3}(?:\.\d{1,3}){3}(?![\d.]*\d)/g; // of a machine: maskDoc leaves those
const OPEN_PATH = /^(?:~\/|\/)[^/]/; // a full path or one below the home folder
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const fail = (code) => { throw Object.assign(new Error(code), { graph: code }); };
const cut = (s, max) => (s.length <= max ? s : `${s.slice(0, max - 3).trimEnd()}...`);
const missing = (e) => e?.code === 'ENOENT' || e?.code === 'ENOTDIR';
const markOf = (code, on) => (code ? { code, text: code === 'partly' ? `only ${on}` : WORDS[code] ?? WORDS.unread } : null);
const part = (map, key) => { if (!map.has(key)) map.set(key, new Map()); return map.get(key); };
const pathOf = (v) => String(isObj(v) ? v.path : v ?? '');

/* ---- the definition: its shape, before anything is read ---- */
function text(v, max, { need = false } = {}) {
  if (v === undefined || v === null) return need ? fail('bad_shape') : null;
  if (typeof v !== 'string' || (need && !v.trim()) || /[\u0000-\u001f\u007f]/.test(v)) fail('bad_shape');
  return v.length > max ? fail('too_long') : v;
}
const list = (v, max) => (v === undefined ? [] : !Array.isArray(v) ? fail('bad_shape') : v.length > max ? fail('too_big') : v);
function checkRead(read, files) {
  if (read === undefined) return;
  if (!isObj(read)) fail('bad_shape');
  const kinds = KINDS.filter((k) => k in read); if (kinds.length !== 1) fail('bad_shape');
  const words = (v) => typeof v === 'string' && v !== '' && v.length <= 200, keys = (v) => Array.isArray(v) && v.length > 0 && v.every((k) => Object.hasOwn(files, k));
  const [kind] = kinds; if (!words(read[kind])) fail('bad_shape');
  for (const k of ['flag', 'say', 'starts', 'ends', 'holds']) if (read[k] !== undefined && !words(read[k])) fail('bad_shape');
  if (kind === 'list' && (!/^[A-Z]$/.test(read.list) || !words(read.under))) fail('bad_shape');
  if (read.within !== undefined && !(kind === 'last' && Number.isFinite(read.within) && read.within > 0 && read.within <= LIMITS.within)) fail('bad_shape');
  if (kind === 'last' && !Object.hasOwn(files, read.last)) fail('bad_shape');
  if ((kind === 'hook' || kind === 'env') && !keys(read.in)) fail('bad_shape');
  if (kind === 'env' && !words(read.holds)) fail('bad_shape');
  if (read.off !== undefined && !keys(read.off)) fail('bad_shape');
  if (read.trouble !== undefined && !(Array.isArray(read.trouble) && read.trouble.length > 0 && read.trouble.length <= 6 && read.trouble.every((w) => words(w) && w.length <= 60))) fail('bad_shape');
}
function checkPart(p, files) { // a box, a row or an edge
  if (p.file !== undefined && !Object.hasOwn(files, p.file)) fail('bad_shape');
  if (p.state !== undefined && !STATES.has(p.state)) fail('bad_shape');
  checkRead(p.read, files);
}
function checkFiles(files) {
  if (Object.keys(files).length > LIMITS.files) fail('too_big');
  for (const [k, v] of Object.entries(files)) {
    if (!NAME.test(k) || !(typeof v === 'string' || isObj(v))) fail('bad_shape');
    const inRepo = isObj(v) && ('repo' in v || 'ref' in v), path = text(pathOf(v), 4096, { need: true }); if (isObj(v)) text(v.label, LIMITS.title);
    if (path.split('/').includes('..') || (inRepo ? /^[-/~]/.test(path) : !OPEN_PATH.test(path))) fail('bad_shape');
    if (inRepo && (!OPEN_PATH.test(text(v.repo, 4096, { need: true })) || v.repo.split('/').includes('..') || /^-|\.\./.test(text(v.ref, 200, { need: true })))) fail('bad_shape');
  }
}
// The whole of it, once the shared halves are joined in.
function checkGraph(def) {
  const boxes = list(def.boxes, LIMITS.boxes), edges = list(def.edges, LIMITS.edges), rows = new Map(); if (!boxes.length) fail('bad_shape');
  for (const b of boxes) {
    if (!isObj(b) || !NAME.test(b.id) || rows.has(b.id)) fail('bad_id');
    text(b.title, LIMITS.title, { need: true }); text(b.kind, LIMITS.title); checkPart(b, def.files); if (b.read && !b.read.line) fail('bad_shape');
    const own = new Set(); rows.set(b.id, own);
    for (const r of list(b.rows, LIMITS.rows)) { if (!isObj(r) || !NAME.test(r.id) || own.has(r.id)) fail('bad_id'); own.add(r.id); text(r.text, LIMITS.row); checkPart(r, def.files); if (r.read?.list && !pathOf(def.files[r.file ?? b.file]).endsWith('.md')) fail('bad_shape'); if (r.text === undefined && !r.read) fail('bad_shape'); }
  }
  for (const e of edges) {
    if (!isObj(e) || !rows.has(e.from) || !rows.has(e.to)) fail('bad_edge');
    if ((e.fromRow != null && !rows.get(e.from).has(e.fromRow)) || (e.toRow != null && !rows.get(e.to).has(e.toRow))) fail('bad_edge');
    text(e.label, LIMITS.label); checkPart(e, def.files); if (e.read && !e.read.line) fail('bad_shape');
  }
  checkPlace(def.place, (id) => rows.has(id)); if (def.place.flat(2).length !== rows.size) fail('bad_place');
  for (const h of list(def.heads, LIMITS.boxes)) text(h, LIMITS.title);
}
// What comes from the chain or the deploy list is cut to its length; only a text of the definition itself is refused.
function trim(def) { def.boxes = def.boxes.map((b) => (b.src ? { ...b, title: cut(b.title, LIMITS.title) } : b)); def.edges = def.edges.map((e) => (e.src && e.label ? { ...e, label: cut(e.label, LIMITS.label) } : e)); }
// Bands > columns > stack. Each id stands once.
function checkPlace(place, there) {
  if (!Array.isArray(place) || !place.every((band) => Array.isArray(band) && band.every(Array.isArray))) fail('bad_place');
  const ids = place.flat(2); if (new Set(ids).size !== ids.length || !ids.every(there)) fail('bad_place');
}

/* ---- the files of one scan: each is looked at once ---- */
function openFiles({ home, ids, fs, run, kept, crontab }) {
  const mask = (s) => maskDoc(String(s), { home }).replace(ADDRESS, '[address]'), used = new Set(), known = new Map(), texts = part(kept, 'texts'), commits = part(kept, 'git'); let table;
  const nameOf = (path) => { const up = dirname(path), last = basename(path); return cut(mask(up === home || up === '/' || up === '.' ? last : `${basename(up)}/${last}`), LIMITS.row); };

  function disk(path) {
    let stat = null, why = null; try { stat = fs.statSync(path); if (!stat.isFile() && !stat.isDirectory()) why = 'unread'; } catch (e) { why = missing(e) ? 'gone' : 'unread'; }
    const raw = () => {
      if (why) return { text: null, why }; if (!stat.isFile() || stat.size > LIMITS.sourceBytes) return { text: null, why: 'unread' };
      const rev = `${stat.size}:${stat.mtimeMs}`, old = texts.get(path); used.add(path); if (old?.rev === rev) return old;
      const now = { rev, text: readPlain(fs, path, LIMITS.sourceBytes), why: null }; if (now.text === null) return { text: null, why: 'unread' }; texts.set(path, now); return now;
    };
    return { why: () => why, raw };
  }
  function git(spec) {
    let got = null; const raw = () => {
      if (got) return got; const r = gitText(spec, run, commits); if (r.text === null || r.text.length > LIMITS.sourceBytes) return (got = { text: null, why: r.gone ? 'gone' : 'unread' });
      const key = `git ${spec.repo} ${spec.ref} ${spec.path}`, old = texts.get(key); used.add(key); if (old?.text === r.text) return (got = old);
      texts.set(key, got = { text: r.text, why: null }); return got;
    };
    return { why: () => raw().why, raw };
  }
  function file(value) {
    const spec = isObj(value) ? value : { path: value }, key = JSON.stringify([spec.repo, spec.ref, spec.path]); if (known.has(key)) return { ...known.get(key), label: mask(spec.label ?? nameOf(spec.path)) };
    const inRepo = spec.repo !== undefined || spec.ref !== undefined, path = inRepo ? spec.path : full(spec.path, home);
    const f = { ...(inRepo ? git({ repo: full(spec.repo, home), ref: spec.ref, path }) : disk(path)), path, name: nameOf(path), id: inRepo ? null : ids(path) ?? null };
    f.masked = () => { const r = f.raw(); if (r.text === null) return null; r.masked ??= mask(r.text); return r.masked; };
    known.set(key, f); return { ...f, label: mask(spec.label ?? f.name) };
  }
  const cron = () => { if (table === undefined) { try { table = mask(run(crontab, ['-l'], { ms: 2000, max: 262_144 })).split('\n'); } catch { table = null; } } return table; };
  const tidy = () => { for (const k of texts.keys()) if (!used.has(k)) texts.delete(k); };
  return { file, cron, mask, tidy, fs, home };
}
const full = (v, home) => normalize(v.startsWith('~/') ? join(home, v.slice(2)) : v); // checked by checkFiles
// Never waits on a pipe; what is read is what the open handle is.
function readPlain(fs, path, max) {
  let fd = null;
  try {
    fd = fs.openSync(path, nodeFs.constants.O_RDONLY | (nodeFs.constants.O_NONBLOCK ?? 0)); const st = fs.fstatSync(fd); if (!st.isFile() || st.size > max) return null;
    const buf = Buffer.alloc(st.size); let n = 0, got; while (n < buf.length && (got = fs.readSync(fd, buf, n, buf.length - n, n)) > 0) n += got; return buf.toString('utf8', 0, n);
  } catch { return null; } finally { if (fd !== null) fs.closeSync(fd); }
}

// A switch file is on while it exists. Its one word, the word for an empty one, or null when it cannot be said.
function wordIn(f, note) { const word = f.masked()?.trim(); return word === '' ? note.empty ?? null : KEY_WORD.test(word ?? '') ? word : null; }
// A note with `model`: while its file is there, the steps on that model run on another one.
function swapOf(def, files) {
  for (const note of list(def.notes, LIMITS.rows)) {
    if (!isObj(note) || !Object.hasOwn(def.files, note.file)) fail('bad_shape'); for (const k of ['model', 'empty']) if (note[k] !== undefined && !(typeof note[k] === 'string' && KEY_WORD.test(note[k]))) fail('bad_shape');
    if (note.model === undefined) continue; const f = files.file(def.files[note.file]); if (f.why() !== 'gone') return { note, model: note.model, word: wordIn(f, note) };
  }
  return null;
}

/* ---- one definition ---- */
const linesOf = (s) => s.split(/\r\n|\n|\r/);
function build(def, files, now, swap) {
  const say = (s, max) => (s == null ? null : cut(files.mask(s), max)), of = new Map(), open = (key) => { if (!of.has(key)) of.set(key, files.file(def.files[key])); return of.get(key); };
  const srcOf = (x) => (x.src ? { name: say(x.src.name, LIMITS.row), id: x.src.id ?? null, line: x.src.line ?? null } : null);
  const shown = (f, line = null) => (f ? { name: f.name, id: f.id, line } : null);
  // A line of a file: only its number leaves. broken = the file is the trouble, not the line.
  const lineIn = (f, want) => { const r = f.raw(); if (r.text === null) return { code: r.why, broken: true, line: null }; const i = linesOf(r.text).findIndex((l) => l.includes(want)); return i < 0 ? { code: 'unproven', line: null } : { code: null, line: i + 1 }; };
  const prove = (f, read) => { const why = f.why(); if (why) return { code: why, broken: true, line: null }; return read?.line ? lineIn(f, read.line) : { code: null, line: null }; };

  function steps(f, read) { // "A0. Base first. ..." up to the next heading, one row for each
    const s = f.masked(); if (s === null) return []; const lines = linesOf(s), from = lines.findIndex((l) => l.startsWith(read.under)); if (from < 0) return [];
    const item = new RegExp(`^(?:\\*\\*)?(${read.list}\\d{1,3}[a-z]?)\\.(?:\\*\\*)?\\s+(\\S.*)$`), out = [];
    for (let i = from + 1; i < lines.length && !lines[i].startsWith('## '); i++) { const m = lines[i].match(item); if (m) out.push({ label: m[1], text: cut(`${m[1]} ${m[2].replace(/[`*]/g, '').split(/[.:](?:\s|$)/)[0].trim()}`, LIMITS.list), line: i + 1 }); }
    return out;
  }
  function ask(read) { // -> { text, code, t, on, note }
    if (read.cron !== undefined) return cronOf(files.cron(), read);
    if (read.last !== undefined) { const f = def.files[read.last]; return isObj(f) && f.repo ? fail('bad_shape') : lastOf(full(pathOf(f), files.home), read, files.fs, now); }
    const texts = {}; for (const k of [...read.in, ...(read.off ?? [])]) { const f = open(k), raw = f.raw(); texts[k] = { text: raw.text === null ? null : read.hook ? raw.text : f.masked(), label: f.label, ...(raw.why === 'gone' ? { gone: true } : {}) }; }
    const got = read.hook !== undefined ? hookOf(read, texts) : envOf(read, texts), { code, text } = got.mark, partly = code === 'partly';
    if (read.env !== undefined) return { text: partly ? text : null, code, on: `${got.have} of ${got.of}` };
    return { text: null, code, on: partly ? text.replace(/^only /, '') : null, note: got.where.map((w) => `${w.event} ${w.matcher}, ${w.label}`).join('; ') };
  }
  function row(b, r, quiet) {
    const own = r.file !== undefined, key = r.file ?? b.file, f = key === undefined ? null : open(key), read = r.read ?? {};
    const out = (more) => ({ id: r.id, text: say(r.text, LIMITS.row) ?? '', mark: markOf(r.mark ?? r.state), t: null, file: f ? shown(f) : srcOf(r) ?? srcOf(b), ...more });
    if (quiet || r.state === 'planned') return [out()];
    let first = { code: null, line: null };
    if (own || read.line) { if (!f) fail('bad_shape'); first = prove(f, read); if (first.broken && !own) first = { code: null, line: null }; }
    if (first.code) return [out({ mark: markOf(first.code), file: shown(f, first.line) })];
    if (read.list) {
      if (!f) fail('bad_shape'); if (f.raw().text === null) return own ? [out({ text: STAND_FOR.list, mark: markOf('unread') })] : [];
      const all = steps(f, read); if (!all.length) return [out({ text: say(r.text, LIMITS.row) ?? STAND_FOR.list, mark: markOf('unproven') })];
      return all.map((s) => out({ id: `${r.id}-${s.label.toLowerCase()}`, text: s.text, file: shown(f, s.line) }));
    }
    const kind = KINDS.find((k) => k in read); if (!kind || kind === 'line') return [out(f ? { file: shown(f, first.line) } : {})];
    const got = ask(read), words = [r.text, got.text].filter(Boolean).join(': ') || STAND_FOR[kind];
    const code = r.state && !FAULTY.has(got.code) && !got.due ? r.state : got.code; // due: no log, and there should be one
    return [out({ text: say(words, LIMITS.row), mark: code ? { ...markOf(code, say(got.on, LIMITS.title)), ...(got.due ? { due: true } : {}) } : null, t: got.t ?? null, ...(got.note ? { note: say(got.note, LIMITS.note) } : {}) })];
  }

  const counts = (x) => TO_CHECK.has(x.mark?.code) || Boolean(x.mark?.due); let marks = def.lost?.length ?? 0; // a step that went away in its source counts
  const boxes = def.boxes.map((b) => {
    const quiet = b.state === 'planned', f = b.file === undefined ? null : open(b.file), first = f && !quiet ? prove(f, b.read) : { code: null, line: null };
    let rows = (b.rows ?? []).flatMap((r) => row(b, r, quiet)); marks += rows.filter(counts).length; // before the cut: what is hidden counts too, and its first mark shows
    if (rows.length > LIMITS.rows) { const rest = rows.slice(LIMITS.rows - 1); rows = [...rows.slice(0, LIMITS.rows - 1), { id: 'more', text: `${rest.length} more`, mark: rest.find(counts)?.mark ?? null, t: null, file: shown(f) }]; }
    return { id: b.id, title: say(b.title, LIMITS.title), kind: say(b.kind, LIMITS.title) ?? 'step', mark: markOf(first.code ?? b.state), rows, file: f ? shown(f, first.line) : srcOf(b) };
  });
  const have = new Map(boxes.map((b) => [b.id, new Set(b.rows.map((r) => r.id))])), rowIn = (box, id) => (id != null && have.get(box).has(id) ? id : null);
  const edges = (def.edges ?? []).map((e) => {
    const key = e.file ?? (e.read ? def.boxes.find((b) => b.id === e.from).file : undefined), f = key === undefined ? null : open(key); if (e.read && !f) fail('bad_shape');
    let first = f ? prove(f, e.read) : { code: null }; if (first.broken && e.file === undefined) first = { code: null };
    return { from: e.from, fromRow: rowIn(e.from, e.fromRow), to: e.to, toRow: rowIn(e.to, e.toRow), label: say(e.label, LIMITS.label), back: e.back === true, mark: markOf(first.code ?? (e.src && e.mark) ?? e.state) };
  });
  const notes = list(def.notes, LIMITS.rows).flatMap((n) => {
    if (!isObj(n) || !Object.hasOwn(def.files, n.file)) fail('bad_shape'); const words = text(n.text, LIMITS.note, { need: true }), f = open(n.file), why = f.why(); if (why === 'gone') return [];
    if (!words.includes('{word}')) return [say(words, LIMITS.note)];
    const word = n === swap?.note ? swap.word : wordIn(f, n); return [word ? say(words.replace('{word}', word), LIMITS.note) : `${f.name}: ${WORDS.unread}`];
  });
  if (def.lost?.length) notes.push(say(`not found: ${def.lost.join(', ')}`, LIMITS.note));
  const graph = { on: true, id: def.id, title: say(def.title, LIMITS.title), kind: def.kind, at: now, notes, heads: (def.heads ?? []).map((h) => say(h, LIMITS.title)), place: def.place, ...(def.bands ? { bands: def.bands } : {}), boxes, edges };
  return { graph, marks: marks + [...boxes, ...edges].filter(counts).length };
}

/* ---- the folder ---- */
export function readGraphs({ dir, home, flows = null, inForce = null, graphs = [], ids = () => null, crontab = 'crontab', run = execFileSync, fs = nodeFs, kept = new Map(), now = Date.now, clock = () => performance.now() }) {
  const at = now(), byId = new Map(), rows = [];
  const limited = scanRun({ exec: run, now: clock, ms: LIMITS.budgetMs }); // all commands of one scan share the time: a click on a file waits in this same thread
  const answer = (more) => ({ listText: JSON.stringify({ on: true, at, list: rows.map(({ order, ...r }) => r), ...more }), byId }), good = part(kept, 'good'); // good.at = the last time the folder could be read
  let names; try { names = fs.readdirSync(dir).filter((n) => n.endsWith('.json')).sort(); } catch (e) { return answer({ at: good.get('at') ?? null, failed: missing(e) ? 'gone' : 'unread' }); }
  good.set('at', at); const those = names.map((n) => n.slice(0, -5)).filter((id) => GRAPH_ID.test(id));
  const files = openFiles({ home, ids, fs, run: limited, kept, crontab });
  those.slice(0, LIMITS.definitions * 2).forEach((id, i) => {
    let title = id, order = Infinity;
    try {
      if (i >= LIMITS.definitions) fail('too_many');
      const path = join(dir, `${id}.json`); let st; try { st = fs.lstatSync(path); } catch { fail('unread'); } if (!st.isFile()) fail('unread'); if (st.size > LIMITS.definitionBytes) fail('too_big');
      const raw = readPlain(fs, path, LIMITS.definitionBytes); if (raw === null) fail('unread');
      let def; try { def = JSON.parse(raw); } catch { fail('bad_json'); } if (!isObj(def)) fail('bad_shape');
      if (typeof def.title === 'string' && def.title.trim() && def.title.length <= LIMITS.title) title = files.mask(def.title.replace(/[\u0000-\u001f\u007f]/g, ' ')); if (Number.isFinite(def.order)) order = def.order;
      if (def.version !== 1) fail('bad_version'); if (def.id !== id) fail('bad_id'); text(def.title, LIMITS.title, { need: true }); if (!GRAPH_ID.test(def.kind)) fail('bad_shape');
      if (def.files !== undefined && !isObj(def.files)) fail('bad_shape'); def.files ??= {}; checkFiles(def.files);
      const alone = !list(def.use, LIMITS.definitions).length; if (alone) checkGraph(def); else checkPlace(def.place, (x) => typeof x === 'string');
      const swap = swapOf(def, files); try { def = joinGraphs(def, { flows, graphs, inForce, swap }); } catch (e) { fail(JOIN_CODES.has(e?.code) ? e.code : 'bad_shape'); }
      if (!alone) trim(def); checkGraph(def); const { graph, marks } = build(def, files, at, swap);
      byId.set(id, JSON.stringify(graph)); rows.push({ order, id, title: graph.title, kind: graph.kind, boxes: graph.boxes.length, marks });
    } catch (e) { const failed = e?.graph ?? codeOf(e); byId.set(id, JSON.stringify({ id, title, failed })); rows.push({ order, id, title, failed }); }
  });
  files.tidy(); rows.sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1));
  // A file whose name is no id is said too, under an id that is free.
  let n = 0; for (const name of names.filter((x) => !GRAPH_ID.test(x.slice(0, -5))).slice(0, LIMITS.definitions)) {
    let id; do id = `bad-name-${++n}`; while (those.includes(id)); const title = cut(files.mask(name.replace(/[\u0000-\u001f\u007f]/g, ' ')), LIMITS.title);
    byId.set(id, JSON.stringify({ id, title, failed: 'bad_name' })); rows.push({ id, title, failed: 'bad_name' });
  }
  return answer();
}

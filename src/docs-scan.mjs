// Δ 2026-12-24 (T-0241): the scan of the Docs tab: walk the configured homes, read the md files, resolve their links.
// Synchronous on purpose: it runs in src/docs-worker.mjs, never on the main thread. Nothing is written, nothing is logged.
//   scanDocs({ homes, limits, home, cache, flows })
//     homes  = docs.homes of the config with "repos": true already put out into one entry for each repo; roots full or ~
//     limits = { maxFileBytes, maxFiles, skipFolders, skipFiles } (docs of the config will do); home = the home folder
//     cache  = a Map the caller keeps between scans: a file with the same size and time is not opened again
//     flows  = { skill, guard, rules } paths or null (optional): they come back in sources and count for the stamp
//     -> { mapText, count, stamp, partial, ids, sources }
//        ids = Map id -> { id, home, path, real, root, rev, lines, linksCut, unresolved } (path, real, root full: never leave the worker)
//        the map: links hold at = [[fromHead, toHead, n, line], ...]; heads (parallel to files) = [total, [n, level, text], ...]
//        sources = { [key]: { id, name, read, lines, text } | null } (null = not configured)
//   readDoc(entry, { maxFileBytes, home }) -> the file answer as text, or null when it may not or cannot be read
// Δ 2026-12-25 (T-0251): each link knows the heading that holds it and the one it points at. The texts of the headings come
// from the masked text of the whole file, cut as readDoc cuts it, and stay in the cache with the file.
//   maskDoc(text, { home }) -> the text as it may be shown: secrets, e-mails and the home folder's name go, paths stay
import fs from 'node:fs'; // the default object: a test can watch each call
import { createHash } from 'node:crypto';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { cutText } from './chat-read.mjs';
import { headTexts, headsOf, lineTold, mapText as toldInMap, mapTexts, maskedDoc, pageIsLabel, shownText } from './docs-heads.mjs';
import { factsOf, linksOf, targetsOf } from './docs-links.mjs';
import { maskDoc } from './docs-mask.mjs';

export { maskDoc };

export const MAX_SCAN_BYTES = 8388608, MAX_ENTRIES = 20000, MAX_DEPTH = 8;
const MAX_KEPT = 48e6; // signs of link targets kept for all files, so that the thread stays inside its heap
// Delta 2026-12-25 (T-0246): the one place of the four limits; src/docs-api.mjs takes its defaults from here. Frozen: both threads and the tests share it.
export const DOCS_LIMITS = Object.freeze({ maxFileBytes: 262144, maxFiles: 3000, skipFolders: Object.freeze(['node_modules', '.git', 'worktrees', 'scratch', 'plugins', '.trash', 'synced']), skipFiles: Object.freeze(['*.bak*']) });
const KINDS = ['import', 'memory', 'link', 'skill', 'path'];
const FILE_COLS = ['id', 'pkg', 'name', 'path', 'purpose', 'lines', 'bytes', 'rev', 'big', 'in', 'out', 'missing', 'ambiguous', 'outside', 'notHere'];
const LINK_COLS = ['from', 'to', 'kind', 'n', 'line', 'at'];
const PURPOSE_MAX = 120, WANT_MAX = 300, HEADS_SHOWN = 12;

const hash = (s, n) => createHash('sha256').update(s).digest('hex').slice(0, n);
export const revOf = (st) => `r_${hash(`${st.size}:${st.mtimeMs}`, 8)}`;
const full = (p, home) => (p === '~' ? home : p.startsWith('~/') ? join(home, p.slice(2)) : resolve(p));
const inside = (p, root) => p === root || p.startsWith(root.endsWith(sep) ? root : root + sep);
const escape = (s) => s.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
const isMd = (name) => name.toLowerCase().endsWith('.md');
const isSkill = (path) => basename(path) === 'SKILL.md';

// ---- the mask ----
const shortOf = (text, max, opt) => cutText(maskDoc(text.replace(/\s+/g, ' ').trim(), opt), max);
const SECRET_HEAD = /^\W*(?:[\w-]+ ){0,3}(?:password|passwd|pwd|passcode|pin|secret|token|credentials?|api[ _-]?key)\W*$/i; // as in chat-read.mjs
const TABLE_RULE = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*){0,60}\|?\s*$/;
function hasSecretColumn(text) {
  const lines = text.split('\n');
  return lines.some((l, i) => l.length < 2000 && l.includes('|') && lines[i + 1]?.length < 2000 && lines[i + 1].includes('|') && TABLE_RULE.test(lines[i + 1]) && l.split('|').some((c) => SECRET_HEAD.test(c.trim())));
}

// ---- one file ----
// Never follows a link and never waits on a pipe; what is read is what the open handle is.
function readPlain(real, max) {
  const fd = fs.openSync(real, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0) | (fs.constants.O_NONBLOCK ?? 0));
  try {
    const st = fs.fstatSync(fd); if (!st.isFile() || st.nlink > 1) return null; // a second name may be that of a file outside the home
    const buf = Buffer.allocUnsafe(Math.min(max, st.size + 65536)); let n = 0, got; // a file can grow while it is read
    while (n < buf.length && (got = fs.readSync(fd, buf, n, buf.length - n, n)) > 0) n += got;
    return { st, buf: buf.subarray(0, n) };
  } finally { fs.closeSync(fd); }
}

// ---- which files an include means ----
const segRe = (s) => new RegExp(`^${s.split('*').map(escape).join('[^/]*')}$`);
const compile = (globs) => globs.map((g) => g.split('/').filter((s) => s && s !== '.').map((s) => (s === '**' ? s : segRe(s))));
function fits(pat, segs, p = 0, i = 0) {
  if (p === pat.length) return i === segs.length;
  if (pat[p] === '**') return (p === pat.length - 1 && i < segs.length) || fits(pat, segs, p + 1, i) || (i < segs.length && fits(pat, segs, p, i + 1));
  return i < segs.length && pat[p].test(segs[i]) && fits(pat, segs, p + 1, i + 1);
}
// Can a file under this folder still fit?
function reaches(pat, segs) {
  for (let i = 0; ; i++) { if (pat[i] === '**') return true; if (i === segs.length) return i < pat.length; if (i >= pat.length - 1 || !pat[i].test(segs[i])) return false; }
}

function walk(h, { skip, backup }) {
  const left = { notIncluded: 0, tooBig: 0, unreadable: 0, symlinkOut: 0, backup: 0, limit: 0, skippedFolders: 0, notFile: 0, rootMissing: 0, examples: 0, memoryMarkOutside: 0 };
  const files = [], none = { found: false, real: null, files, left, partial: false };
  let real; try { if (!fs.lstatSync(h.root).isDirectory()) throw 0; real = fs.realpathSync(h.root); } catch { left.rootMissing = 1; return none; }
  const pats = compile(h.include), wanted = (segs) => pats.some((p) => fits(p, segs)), enter = (segs) => pats.some((p) => reaches(p, segs));
  const seen = new Set(), dirs = [{ at: real, segs: [] }], links = []; let entries = 0, partial = false;
  const addFile = (at, segs, linked) => {
    if (!wanted(segs)) { left.notIncluded += 1; return; }
    let st; try { st = fs.lstatSync(at); } catch { left.unreadable += 1; return; }
    if (!st.isFile()) { left.notFile += 1; return; }
    if (st.nlink > 1) { left.symlinkOut += 1; return; } // a hard link: its other name may stand outside the home
    files.push({ segs, rel: segs.join('/'), real: at, size: st.size, mtimeMs: st.mtimeMs, linked });
  };
  const addLink = ({ at, segs }) => {
    const md = isMd(segs.at(-1)), folder = enter(segs); if (!md && !folder) return;
    let to, st; try { to = fs.realpathSync(at); if (!inside(to, real)) { if (md || fs.statSync(to).isDirectory()) left.symlinkOut += 1; return; } st = fs.lstatSync(to); } catch { if (md) left.unreadable += 1; return; }
    if (relative(real, to).split(sep).slice(0, st.isDirectory() ? undefined : -1).some((s) => skip.has(s))) { left.skippedFolders += 1; return; }
    if (st.isDirectory()) { if (folder) dirs.push({ at: to, segs }); } else if (md && st.isFile() && isMd(to)) addFile(to, segs, true); else if (md) left.notFile += 1;
  };
  while (!partial && (dirs.length || links.length)) {
    if (!dirs.length) { addLink(links.shift()); continue; } // links last: a folder keeps its own place, not that of a link to it
    const d = dirs.shift(); if (seen.has(d.at)) continue; seen.add(d.at);
    if (d.segs.length > MAX_DEPTH) { left.limit += 1; continue; }
    let list; try { list = fs.readdirSync(d.at, { withFileTypes: true }); } catch { left.unreadable += 1; continue; }
    list.sort((a, b) => (a.name < b.name ? -1 : 1));
    for (const e of list) {
      if (++entries > MAX_ENTRIES) { partial = true; left.limit += 1; break; }
      const at = join(d.at, e.name), segs = [...d.segs, e.name], isDir = e.isDirectory(), isLink = e.isSymbolicLink();
      if (isDir || isLink) {
        if (skip.has(e.name)) { if (enter(segs)) left.skippedFolders += 1; continue; }
        if (isLink) links.push({ at, segs }); else if (enter(segs)) dirs.push({ at, segs });
      } else if (e.name.toLowerCase().includes('.md') && backup.some((r) => r.test(e.name))) left.backup += 1;
      else if (!isMd(e.name)) continue;
      else if (e.isFile()) addFile(at, segs, false); else left.notFile += 1;
    }
  }
  return { found: true, real, files, left, partial };
}

// The group of a file: its first folder segments, as many as the config says for that folder (1 when it says nothing).
function groupOf(segs, groups) {
  const dir = segs.slice(0, -1); let depth = 1, best = -1;
  for (const g of groups) { const u = g.under.split('/').filter(Boolean); if (u.length > best && u.length <= dir.length && u.every((s, i) => s === dir[i])) { best = u.length; depth = g.depth; } }
  return dir.slice(0, depth).join('/');
}
function byPath(a, b) {
  const x = a.split('/'), y = b.split('/');
  for (let i = 0; i < x.length && i < y.length; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  return x.length - y.length;
}

export function scanDocs({ homes, limits = {}, home, cache = new Map(), flows = {} }) {
  const t0 = performance.now(), lim = { ...DOCS_LIMITS, ...Object.fromEntries(Object.entries(limits).filter(([k, v]) => k in DOCS_LIMITS && v != null)) };
  const rules = { skip: new Set(lim.skipFolders), backup: lim.skipFiles.map(segRe) }, mask = { home };
  const used = new Set(), files = [], packages = [], outHomes = []; let partial = false, held = 0;
  const kept = (key, st, make) => { // from the cache while size and time stand
    used.add(key); const old = cache.get(key); if (old && old.size === st.size && old.mtimeMs === st.mtimeMs) return old;
    const now = { size: st.size, mtimeMs: st.mtimeMs, ...make() }; cache.set(key, now); return now;
  };

  // 1. walk and read
  const list = homes.map((h) => ({ ...h, label: maskDoc(h.label, mask), root: full(h.root, home) }));
  for (const [hi, h] of list.entries()) {
    const w = walk(h, rules), groups = h.groups ?? [], archive = (h.archive ?? []).map((a) => a.replace(/\/+$/, '')); h.real = w.real; partial ||= w.partial;
    const room = Math.max(0, lim.maxFiles - files.length); w.files.sort((a, b) => byPath(a.rel, b.rel));
    if (w.files.length > room) { w.left.limit += w.files.length - room; w.files.length = room; partial = true; }
    const pkgs = new Map([['', null]]); for (const f of w.files) { f.group = groupOf(f.segs, groups); pkgs.set(f.group, null); }
    for (const g of [...pkgs.keys()].sort((a, b) => (a && b ? byPath(a, b) : a ? 1 : -1))) {
      pkgs.set(g, packages.length);
      packages.push({ id: `p_${hash(`${h.id}\0${g}`, 12)}`, home: hi, path: maskDoc(g, mask), label: g ? maskDoc(g, mask) : h.label, archive: !!g && archive.some((a) => g === a || g.startsWith(`${a}/`)), files: 0, missing: 0, ambiguous: 0, outside: 0, notHere: 0 });
    }
    for (const f of w.files) {
      const tooBig = f.size > MAX_SCAN_BYTES; if (tooBig) w.left.tooBig += 1;
      const facts = kept(`${h.id}\0${f.rel}\0${f.real}`, f, () => {
        const base = { name: maskDoc(isSkill(f.rel) ? f.segs.at(-2) ?? h.label : f.segs.at(-1), mask), shown: maskDoc(f.rel, mask), skill: isSkill(f.rel) ? f.segs.at(-2) ?? null : null, alias: null, purpose: '', lines: null, heads: [], texts: [], hits: [], mentions: [], examples: 0, marks: 0, cut: false };
        if (tooBig) return base;
        try { // whatever goes wrong with one file stays with that file
          const got = readPlain(f.real, MAX_SCAN_BYTES); if (!got) return { ...base, bad: true };
          const text = got.buf.toString('utf8'), said = factsOf(text), heads = headsOf(text), found = linksOf(text, { memory: h.kind === 'memory', heads });
          const shown = got.buf.length > lim.maxFileBytes ? shownText(got.buf.subarray(0, lim.maxFileBytes), true).text : text, masked = maskedDoc(shown, mask).text;
          const page = pageIsLabel([f.segs.at(-1), f.segs.at(-2) ?? basename(h.root), said.title]), texts = mapTexts(headTexts(shown, heads, { home, masked }), shown, heads, page);
          const of = factsOf(masked).purpose, purpose = toldInMap(lineTold(of, mask), `${of} ${said.purpose}`, page); // of the masked text: it can be a heading too
          if (base.skill !== null && said.name) { base.skill = said.name; base.name = shortOf(said.name, PURPOSE_MAX, mask); }
          return { ...base, alias: said.name, purpose: shortOf(purpose, PURPOSE_MAX, mask), lines: said.lines, heads, texts, ...found,
            weight: [...found.hits, ...found.mentions].reduce((n, r) => n + 100 + (r.want ?? r.word).length + r.at.reduce((k, e) => k + 40 + (e[1]?.length ?? 0), 0), 0) + heads.reduce((n, x, i) => n + 100 + x.slug.length + texts[i].length, 0) };
        } catch { return { ...base, bad: true }; }
      });
      if (facts.bad) { w.left.unreadable += 1; cache.delete(`${h.id}\0${f.rel}\0${f.real}`); } // looked at again next time
      if (facts.weight && (held += facts.weight) > MAX_KEPT) Object.assign(facts, { heads: [], texts: [], hits: [], mentions: [], cut: true, weight: 0 });
      if (facts.cut) w.left.tooBig += 1; // its box stands; not all its links do
      w.left.examples += facts.examples; w.left.memoryMarkOutside += facts.marks;
      const pkg = pkgs.get(f.group); packages[pkg].files += 1;
      files.push({ ...f, i: files.length, id: `f_${hash(`${h.id}\0${f.rel}`, 12)}`, hi, pkg, at: join(h.root, f.rel), rev: revOf(f), facts, count: { missing: 0, ambiguous: 0, outside: 0, notHere: 0 }, unresolved: [], from: new Set(), to: new Set(), carries: new Set() });
    }
    outHomes.push({ id: h.id, label: h.label, kind: h.kind, copies: !!h.copies, files: w.files.length, found: w.found, leftOut: w.left });
  }

  // 2. resolve
  const byAt = new Map(), byReal = new Map(), skills = new Map(), aliases = new Map(), put = (m, k, f) => { const l = m.get(k); if (l) l.push(f); else m.set(k, [f]); };
  for (const f of files) {
    put(byAt, f.at, f); if (f.linked) put(byReal, f.real, f); else byReal.set(f.real, [f, ...(byReal.get(f.real) ?? [])]);
    if (f.facts.skill) put(skills, f.facts.skill, f);
    if (list[f.hi].kind === 'memory' && f.facts.alias) put(aliases, `${dirname(f.at)}\0${f.facts.alias}`, f);
  }
  const pick = (l, f) => l?.find((x) => x.hi === f.hi) ?? l?.[0], there = new Map();
  // Is there something at this place inside a home? The file behind it when it is one of ours under another name.
  const look = (p) => {
    if (!there.has(p)) { let v = null; try { fs.lstatSync(p); v = { files: null }; try { v.files = byReal.get(fs.realpathSync(p)) ?? null; } catch { /* a link to nothing */ } } catch { /* not there */ } there.set(p, v); }
    return there.get(p);
  };
  const rows = new Map(), slugs = new Map(); // slugs: only of a file that an anchor points at
  const headBy = (to, anchor) => {
    if (!anchor) return 0; if (!slugs.has(to.i)) slugs.set(to.i, new Map(to.facts.heads.map((x) => [x.slug, x.n])));
    return slugs.get(to.i).get(anchor.toLowerCase()) ?? 0;
  };
  const link = (f, to, kind, { n, line, at }) => {
    if (to === f) return; const key = `${f.i}:${to.i}:${kind}`; let r = rows.get(key);
    if (r) { r[3] += n; r[4] = Math.min(r[4], line); } else rows.set(key, r = [f.i, to.i, KINDS.indexOf(kind), n, line, new Map()]);
    for (const [from, anchor, k, l] of at) {
      const head = headBy(to, anchor), spot = `${from}:${head}`, e = r[5].get(spot); if (from) f.carries.add(from); if (head) to.carries.add(head);
      if (e) { e[2] += k; e[3] = Math.min(e[3], l); } else r[5].set(spot, [from, head, k, l]);
    }
    f.to.add(to.i); to.from.add(f.i);
  };
  const open = (f, why, row) => { f.count[why] += 1; packages[f.pkg][why] += 1; f.unresolved.push({ kind: row.kind, why, want: row.want, line: row.line, n: row.n, ...(row.candidates && { candidates: row.candidates }), ...(row.note && { note: row.note }) }); };
  for (const f of files) {
    const h = list[f.hi];
    for (const hit of f.facts.hits) {
      const { paths, note } = targetsOf(hit.kind, hit.want, { file: f.at, root: h.root, home });
      let to = null; for (const p of paths) if ((to = pick(byAt.get(p), f))) break;
      if (!to && hit.kind === 'memory') to = pick(aliases.get(`${dirname(f.at)}\0${hit.want}`), f);
      if (to) { link(f, to, hit.kind, hit); continue; }
      if (note) { open(f, 'outside', { ...hit, note }); continue; }
      const ours = paths.filter((p) => list.some((x) => x.real && inside(p, x.root)));
      if (paths.length && !ours.length) { open(f, 'outside', hit); continue; } // no look at the disk outside the homes
      const got = ours.map(look).filter(Boolean); to = pick(got.find((g) => g.files)?.files, f);
      if (to) link(f, to, hit.kind, hit); else open(f, got.length ? 'outside' : hit.kind === 'path' ? 'notHere' : 'missing', hit);
    }
    for (const m of f.facts.mentions) {
      if (!m.tick && m.word.length < 5) continue;
      const can = (skills.get(m.word) ?? []).filter((x) => x.hi === f.hi || !list[x.hi].copies), same = can.filter((x) => x.hi === f.hi), set = same.length ? same : can;
      if (!set.length || set.includes(f)) continue;
      if (set.length === 1) link(f, set[0], 'skill', m);
      else {
        const old = f.unresolved.find((u) => u.kind === 'skill' && u.want === m.word); // in backticks and beside "skill": one row
        if (old) { old.n += m.n; old.line = Math.min(old.line, m.line); } else open(f, 'ambiguous', { kind: 'skill', want: m.word, line: m.line, n: m.n, candidates: set.map((x) => x.id) });
      }
    }
    f.unresolved.sort((a, b) => a.line - b.line);
  }

  // 3. the flow sources: read here, so that the reader of the flows opens no file
  const sources = {};
  for (const [key, p] of Object.entries(flows ?? {})) {
    if (!p) { sources[key] = null; continue; }
    const at = full(p, home), id = byAt.get(at)?.[0].id ?? null, name = maskDoc(basename(at), mask);
    try {
      const real = fs.realpathSync(at), st = fs.lstatSync(real);
      const got = kept(`\0flow\0${real}`, st, () => { const r = st.size > MAX_SCAN_BYTES ? null : readPlain(real, MAX_SCAN_BYTES); if (!r) throw new Error('unread'); const text = r.buf.toString('utf8'); return { text, lines: factsOf(text).lines }; });
      sources[key] = { id, name, read: true, lines: got.lines, text: got.text, rev: revOf(st) };
    } catch { sources[key] = { id, name, read: false, lines: null, text: null, rev: null }; }
  }
  for (const key of cache.keys()) if (!used.has(key)) cache.delete(key);

  const stamp = `s_${hash(JSON.stringify([files.map((f) => [f.id, f.rev]), Object.entries(sources).map(([k, s]) => [k, s?.rev ?? null]), homes, lim, flows]), 8)}`;
  // The headings of a box: each one that holds a link or is pointed at, then the first others up to 12, in file order.
  const headsFor = ({ facts, carries }) => {
    let room = HEADS_SHOWN - carries.size;
    return [facts.heads.length, ...facts.heads.flatMap((x, i) => (carries.has(x.n) || room-- > 0 ? [[x.n, x.level, facts.texts[i]]] : []))];
  };
  const mapText = JSON.stringify({
    on: true, stamp, at: Date.now(), ms: Math.round(performance.now() - t0), partial, kinds: KINDS, homes: outHomes, packages, fileCols: FILE_COLS,
    files: files.map((f) => [f.id, f.pkg, f.facts.name, f.facts.shown, f.facts.purpose, f.facts.lines, f.size, f.rev, f.size > lim.maxFileBytes ? 1 : 0, f.from.size, f.to.size, f.count.missing, f.count.ambiguous, f.count.outside, f.count.notHere]),
    heads: files.map(headsFor), linkCols: LINK_COLS,
    links: [...rows.values()].sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]).map((r) => [...r.slice(0, 5), [...r[5].values()].sort((a, b) => a[0] - b[0] || a[1] - b[1])]),
  });
  const ids = new Map(files.map((f) => [f.id, { id: f.id, home: list[f.hi].id, path: f.at, real: f.real, root: list[f.hi].root, rev: f.rev, lines: f.facts.lines, linksCut: f.facts.cut, heads: f.facts.heads, unresolved: f.unresolved }]));
  return { mapText, count: files.length, stamp, partial, ids, sources };
}

// The target of an unresolved row, as it may be shown: only when it still stands in its own line of the masked text. By
// itself it does not say that it stood after "password:" or in a Token column. Past the cut there is no such line, so it
// is hidden there; so is each one when the mask took a line break away and the lines cannot be told apart.
const HIDDEN = '[hidden]';
function wantsOf(rows, text, masked, mask) {
  const lines = masked.split('\n'), known = lines.length === text.split('\n').length;
  return rows.map((u) => { const want = maskDoc(u.want, mask); return { ...u, want: known && want && lines[u.line - 1]?.includes(want) ? cutText(want, WANT_MAX) : HIDDEN }; });
}
export function readDoc(entry, { maxFileBytes = DOCS_LIMITS.maxFileBytes, home, edit = null } = {}) { // edit(text) -> what the page may change of a whole MD file (D27)
  let got; // the place is tested again now: the same place as at the scan, or it is not read (a link put there since)
  try { const real = fs.realpathSync(entry.path); if (real !== entry.real || !inside(real, fs.realpathSync(entry.root))) return null; got = readPlain(real, maxFileBytes); } catch { return null; }
  if (!got) return null;
  const { st, buf } = got, cut = st.size > buf.length, rev = revOf(st), mask = { home };
  const { text, bytes: shownBytes } = shownText(buf, cut);
  const all = maskedDoc(text, mask), masked = all.text, lines = cut ? entry.lines ?? null : factsOf(text).lines;
  // A cut file still lists the headings past the cut, as the scan found them; their text is not known here, so it is hidden.
  const heads = cut && entry.rev === rev && entry.heads ? entry.heads : headsOf(text), texts = headTexts(text, heads, { home, masked });
  return JSON.stringify({
    on: true, id: entry.id, rev, bytes: st.size, lines, mtime: Math.round(st.mtimeMs), cut, shownBytes, secretColumns: all.column || hasSecretColumn(text), linksCut: !!entry.linksCut, text: masked,
    heads: heads.map((x, i) => [x.n, x.level, x.line, texts[i]]),
    unresolved: wantsOf(entry.unresolved ?? [], text, masked, mask), ...(edit && isMd(entry.path) ? { edit: cut || !Buffer.from(text).equals(buf) ? null : edit(text) } : {}),
  });
}

// Δ 2026-12-24 (T-0241): the links of one md file, for the Docs tab. Pure: text in, rows out; no file is opened here.
//   factsOf(text)                 -> { name, title, purpose, lines }: name and title of the frontmatter, the short purpose
//   linksOf(text, { memory, heads }) -> { hits, mentions, examples, marks, cut }
//       hits     = [{ kind: import | link | memory | path, want, n, line }] as written, one row for each target text
//       mentions = [{ word, tick, n, line }] words that may be a skill name; the scan keeps those it knows
//       heads = headsOf(text) of docs-heads.mjs (optional): each row then has at = [[head, anchor | null, n, line]], one entry
//       for each heading and anchor that holds it; head 0 = the title row. The n of at add up to the n of the row.
//   headAt(heads, line)           -> the n of the heading a line stands under, or 0
//       Δ 2026-12-25 (T-0251): at and headAt, so that the map can draw a link from the heading that holds it.
//   targetsOf(kind, want, place)  -> the full paths a target may stand for, in order; note = why it can be no box
// A pattern blanks what it took, so the next one cannot count it again. Every quantifier is bounded or starts at a word
// start only, so a line of any length is read in linear time.
import { dirname, join, resolve } from 'node:path';

export const MAX_ROWS = 10000; // targets of one file; over it the rest is not kept and cut says so
const KINDS = ['import', 'link', 'memory', 'path'];
const blank = (s) => ' '.repeat(s.length);
// A short copy that does not hold the whole file text in memory.
export const own = (s) => Buffer.from(s).toString();

const FENCE = /^[ \t]*(?:>[ \t]*)*(?:[-*+] +|\d{1,9}[.)] +)?(`{3,}|~{3,})([^\n]*)$/; // not a dot: it stops at the CR of a CRLF line, and the block was not seen
// Code blocks become spaces; each line keeps its number and its length.
export function blankFences(text) {
  let open = null;
  return text.split('\n').map((line) => {
    const m = FENCE.exec(line), mark = m?.[1];
    if (!open) { if (!m || (mark[0] === '`' && m[2].includes('`'))) return line; open = mark; return blank(line); }
    if (m && mark[0] === open[0] && mark.length >= open.length && !m[2].trim()) open = null;
    return blank(line);
  }).join('\n');
}

export const frontOf = (text) => /^﻿?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
// One value of the frontmatter; a value over more lines (> or |, or indented lines) is joined with spaces.
function frontValue(front, key) {
  const lines = front.split(/\r?\n/), at = lines.findIndex((l) => l.startsWith(`${key}:`)); if (at < 0) return null;
  const first = lines[at].slice(key.length + 1).trim(), parts = /^[>|][+-]?\d?$/.test(first) ? [] : [first];
  for (let i = at + 1; i < lines.length && /^(?:[ \t]+\S|[ \t]*$)/.test(lines[i]); i++) if (lines[i].trim()) parts.push(lines[i].trim());
  const v = parts.join(' ').trim(), q = /^(["'])([\s\S]*)\1$/.exec(v);
  return (q ? q[2] : v) || null;
}
export function factsOf(text) {
  const front = frontOf(text), body = front ? text.slice(front[0].length) : text.replace(/^﻿/, '');
  const name = front && frontValue(front[1], 'name'), title = front && frontValue(front[1], 'title'), said = front && frontValue(front[1], 'description');
  const purpose = said || /^# +(\S.*)$/m.exec(blankFences(body))?.[1] || /^.*\S.*$/m.exec(body)?.[0] || '';
  const nl = text.split('\n').length;
  return { name: name ? own(name) : null, title: title ? own(title) : null, purpose: own(purpose.slice(0, 600).trim()), lines: text === '' ? 0 : text.endsWith('\n') ? nl - 1 : nl };
}

const IMPORT = /^@(\S+)[ \t\r]*$/gm;
// The text before "](" is optional in the pattern, so that a bracket in it ends the try at once; see the test in pass(LINK).
const LINK = /(?:\[[^[\]\n]{0,1000})?\]\(([^()\s#]{1,1000}\.md)(#[^)\n]{0,1000})?\)/g;
const MARK = /\[\[([^[\]\n|]{1,300})(?:\|[^[\]\n]{0,300})?(?:\]\])?/g;
const PATH = /~\/[\w./-]*\w|(?<![\w./~-])(?:(?:[\w.-]+\/)+[\w.-]+\.md\b|(?:[\w.-]+\/)+[*<{][^\s`]{0,200}?\.md\b)/g; // starts at a word start, so nothing right after "/"; docs/*/x.md is an example
const TICK = /`([A-Za-z0-9][\w.-]*)`|`[\w.-]+:([A-Za-z0-9][\w.-]*)`/g; // `name`, `pack:name`
const BEFORE = /(?<![\w.:/`-])([A-Za-z0-9][\w-]{4,80})(?=["*_]{0,3}[ \t]{1,3}skills?\b)/g;
const AFTER = /(?<=(?<![\w-])skills?:?[ \t]{1,3}["*_]{0,3})([A-Za-z0-9][\w-]{4,80})(?![\w-]|:\w)/g;
// A pattern or a gap instead of a name: "docs/*.md", "~/x/<name>", "~/x/...".
const exampleAt = (text, a, b) => /[*<{]$|\.\.\.\/?$/.test(text.slice(Math.max(0, a - 4), a)) || /^[/.-]?[*<{]|^\/?\.\.\./.test(text.slice(b, b + 4)) || /\.\.\.|[*<{]/.test(text.slice(a, b));

const decode = (s) => { try { return decodeURIComponent(s); } catch { return s; } }; // a bad escape stays as written
const anchorOf = (sign) => (sign && decode(sign.slice(1).split(/\s/, 1)[0])) || null; // a title after it goes
export function headAt(heads, line) {
  let a = 0, b = heads.length; while (a < b) { const m = (a + b) >> 1; if (heads[m].line <= line) a = m + 1; else b = m; }
  const h = heads[a - 1]; return h && line <= h.end ? h.n : 0;
}
export function linksOf(text, { memory = false, heads = null } = {}) {
  const rows = new Map(), spots = new Map(); let more = 0, cut = false, left = blankFences(text), examples = 0, marks = 0;
  // take = what a match says: a row, or null; what it matched is blanked in both cases. keep = the match stays.
  const pass = (re, take) => {
    let line = 1, next = left.indexOf('\n');
    left = left.replace(re, (...a) => {
      const all = a[0], offset = a.find((x) => typeof x === 'number');
      while (next >= 0 && next < offset) { line += 1; next = left.indexOf('\n', next + 1); }
      const got = take(a, offset); if (got === 'keep') return all;
      if (got) {
        const key = `${got.kind}\0${got.want}\0${got.tick ?? ''}`, row = rows.get(key);
        if (!row && rows.size + more >= MAX_ROWS) cut = true;
        else {
          const { anchor = null, ...said } = got;
          if (row) { row.n += 1; row.line = Math.min(row.line, line); } else rows.set(key, { ...said, want: own(got.want), n: 1, line, ...(heads && { at: [] }) });
          if (heads) {
            const at = rows.get(key).at, head = headAt(heads, line), spot = `${key}\0${head}\0${anchor ?? ''}`; let e = spots.get(spot);
            if (!e && at.length && rows.size + more >= MAX_ROWS) e = at[0]; // no room: the link counts at the first one
            if (e) { e[2] += 1; e[3] = Math.min(e[3], line); } else { if (at.length) more += 1; at.push(e = [head, anchor && own(anchor), 1, line]); spots.set(spot, e); }
          }
        }
      }
      return blank(all);
    });
  };
  pass(IMPORT, ([, to]) => (/\.md$/i.test(to) || /^(?:~\/|\/|\.\.?\/)/.test(to) ? { kind: 'import', want: to } : 'keep'));
  pass(LINK, ([all, to, sign], at) => (all[0] === ']' && !left.slice(Math.max(0, at - 1000), at).split('\n').at(-1).includes('[') ? 'keep' : /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(to) ? null : { kind: 'link', want: to, anchor: anchorOf(sign) }));
  pass(MARK, ([, to]) => { if (!memory) { marks += 1; return null; } return to.trim() ? { kind: 'memory', want: to.trim() } : null; });
  pass(PATH, ([all], at) => { if (at > 0 && left[at - 1] === '/') return null; if (exampleAt(left, at, at + all.length)) { examples += 1; return null; } return { kind: 'path', want: all }; });
  pass(TICK, ([, word, packed]) => ({ kind: 'skill', want: word ?? packed, tick: 1 }));
  const beside = ([, word]) => ({ kind: 'skill', want: word, tick: 0 });
  pass(BEFORE, beside); pass(AFTER, beside);
  const all = [...rows.values()];
  return { hits: all.filter((r) => KINDS.includes(r.kind)), mentions: all.filter((r) => r.kind === 'skill').map(({ want, tick, n, line, at }) => ({ word: want, tick: !!tick, n, line, ...(at && { at }) })), examples, marks, cut };
}

// place = { file: full path of the file, root: its home root, home: the home folder }.
export function targetsOf(kind, want, { file, root, home }) {
  const here = dirname(file), to = decode(kind === 'path' ? want : want.replace(/[?#].*$/, ''));
  if (to.includes('\0')) return { paths: [] };
  if (kind === 'memory') return { paths: [...new Set([join(here, `${to}.md`), join(here, to)])] };
  const paths = to.startsWith('~/') ? [join(home, to.slice(2))] : kind === 'path' && !/^\.\.?\//.test(to) ? [...new Set([resolve(root, to), resolve(here, to)])] : [resolve(here, to)];
  return /\.md$/i.test(to) ? { paths } : { paths, note: 'not an md file' };
}

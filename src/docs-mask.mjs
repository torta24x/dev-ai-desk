// Δ 2026-12-24 (T-0241): the text of a file as the Docs tab may show it. Secrets, e-mails and the home folder's name go;
// paths stay. Best effort: a pattern filter, no promise. It runs the chat mask (src/chat-read.mjs) and adds what a file
// holds and a chat line does not: a list or a heading under a secret word, a table without a rule row, HTML cells, a bare key.
// Each line keeps its number, so a row of the panel can be tested against its own line. Every step is linear.
import { basename } from 'node:path';
import { maskText } from './chat-read.mjs';
import { homeless } from './collector.mjs';

const HIDDEN = '[hidden]', LONG = 20000; // a longer line is hidden as a whole: no page to read, and the patterns stay fast
const ASIDE = ''; // stands inside a folder name while maskText runs, whose last step would take every path away
const escape = (s) => s.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');

// Words that name a secret. STRONG: any single word under them goes. WEAK ("Design tokens:"): only one that looks made up.
const STRONG = String.raw`pass(?:word|wd|code)?s?|pass[ _-]?phrases?|pwds?|pw|pins?|otps?|credentials?`;
const WEAK = String.raw`secrets?|tokens?|(?:api|access|secret|private|licen[cs]e|encryption)[ _-]?keys?`;
const label = (words) => new RegExp(String.raw`^[^\w]{0,12}(?:[\w-]{1,30}[ _-]){0,3}(?:${words})[^\w]{0,8}$`, 'i');
const STRONG_LABEL = label(STRONG), WEAK_LABEL = label(WEAK);
const labelOf = (s) => (s.length > 160 ? 0 : STRONG_LABEL.test(s) ? 2 : WEAK_LABEL.test(s) ? 1 : 0);
const CONTEXT = new RegExp(String.raw`(?<![A-Za-z])(?:${STRONG}|${WEAK}|(?:sign|log)(?:s|ged|ging)?[ -]?in|user(?:name)?)(?![A-Za-z])`, 'i');

// Does this word look like a value? A file name, a ticket number, a date or a plain word does not.
const core = (w) => w.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '');
const NO_VALUE = /\/|\.[a-z]{1,5}\d?(?:[:#~]+[\d,:-]+)?$|#[a-z]?[A-Z]?\d*$|^[A-Z]{1,6}-?[A-Z]?\d|^\d{1,4}[-:.]\d|^v?\d+\.\d|^T-\d/;
const madeUp = (w) => { const c = core(w); return c.length >= 6 && c.length <= 256 && !NO_VALUE.test(c) && ((/\d/.test(c) && /[A-Za-z]/.test(c)) || /^\d{4,}$/.test(c)); };
const mixed = (w) => { const c = core(w); return c.length >= 8 && madeUp(c) && /[a-z]/.test(c) && /[A-Z]/.test(c) && /\d/.test(c); };
const swap = (line, test) => line.replace(/[^\s"'`<>|,;()[\]{}]+/g, (w) => (test(w) ? HIDDEN : w));

const HEX = /(?<![A-Za-z0-9])(?=[a-f]*\d)(?=\d*[a-f])[0-9a-f]{64,}(?![A-Za-z0-9])/gi; // digits and letters both, or it is a line of one sign
// "pw VALUE", "pass phrase VALUE", "OTP 482913", "the code is 482913".
const AFTER = /(?<![A-Za-z])(?:pw|pass[ _-]?phrase|otp|pin|passcode|(?:2fa|mfa|two[ -]factor)(?:[ -]code)?|(?:one[ -]time|verification|security|login|sign[ -]?in|auth(?:entication)?)[ -]code)(?![A-Za-z])["'`*]{0,3}\s{0,3}(?:(?:is|was|->|[:=])\s{1,3})?["'`(*]{0,3}([^\s"'`)*|<]{4,256})/gi;
const ITEM = /^(\s*)(?:[-*+]|\d{1,4}[.)])\s+(\S.*)$/;
const RULE = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*){0,60}\|?\s*$/;
const cells = (line) => { const at = line.replace(/^\s*\|/, ''); return at.replace(/\|\s*$/, '').split('|'); };
const indentOf = (line) => /^\s*/.exec(line)[0].length;

// The value of a list item or a line under a secret word: one word goes; of more words, those that look made up.
function under(line, level) {
  const m = ITEM.exec(line), body = m ? m[2] : line.trim(), head = line.slice(0, line.length - (m ? body.length : line.trimStart().length));
  const pair = /^([^:=]{1,60}[:=]\s*)(\S+)\s*$/.exec(body), value = pair ? pair[2] : body;
  if (!/\s/.test(value) && core(value).length >= 3 && (level === 2 || madeUp(value))) return head + (pair ? pair[1] : '') + HIDDEN;
  return swap(line, madeUp);
}

function lists(lines) {
  let open = null; // { level, indent, head: a "# Password" heading, left: lines it still covers }
  return lines.map((line, i) => {
    if (!line.trim()) return line;
    const heading = /^\s{0,3}#{1,6}\s/.test(line), item = ITEM.exec(line), indent = indentOf(line);
    if (open) {
      const inside = open.head ? !heading && open.left-- > 0 : indent > open.indent || (indent === open.indent && item && !open.item);
      if (inside) { const deeper = labelOf(line); if (deeper && !open.head) open.level = Math.max(open.level, deeper); return deeper ? line : under(line, open.head ? (item ? open.level : 1) : open.level); }
      open = null;
    }
    const level = line.includes('|') ? 0 : labelOf(item ? item[2] : line.replace(/^\s*#+/, ''));
    if (level && (heading || item || /[:>|-]\s*["'*_`]*$/.test(line) || (i + 1 < lines.length && indentOf(lines[i + 1]) > indent))) open = { level, indent, item: !!item, head: heading, left: 20 };
    return line;
  });
}

// A table whose first row names a secret column and has no rule row under it: the chat mask does not see it as a table.
function tables(lines) {
  let ruled = false, cols = null, count = 0; const seen = { column: false };
  const out = lines.map((line, i) => {
    if (!line.includes('|')) { ruled = false; cols = null; return line; }
    if (RULE.test(line)) { ruled = true; cols = null; return line; }
    if (ruled) return line;
    if (lines[i + 1]?.includes('|') && RULE.test(lines[i + 1])) return line;
    const row = cells(line);
    if (!cols) { const at = row.flatMap((c, k) => (labelOf(c.trim()) ? [k] : [])); if (at.length && row.length > 1) { cols = at; count = 0; } return line; }
    seen.column = true; count += 1; const lead = /^\s*\|?/.exec(line)[0]; let k = -1;
    return lead + line.slice(lead.length).split('|').map((c) => (k++, cols.includes(k) && c.trim() ? ` ${HIDDEN} ` : c)).join('|');
  });
  return { lines: out, column: seen.column };
}

// HTML cells: the cell after "password" in its row, and the cells under a head cell with that name.
const TAG = /<(\/?)(table|tr|td|th)(?![A-Za-z])[^<>]{0,500}>/gi;
function html(text) {
  if (!/<t[dh]/i.test(text)) return text;
  let out = '', from = 0, col = -1, next = false, cols = new Set(), start = null;
  const close = (end) => { // the cell that began at start ends here
    if (!start) return; const body = text.slice(start.at, end), level = labelOf(body.replace(/<[^<>]{0,500}>/g, '').trim());
    if (level) { if (start.head) cols.add(col); next = !start.head; }
    else if (body.trim() && (next || cols.has(col))) { out += text.slice(from, start.at) + body.replace(/[^\n]*\S[^\n]*/g, HIDDEN); from = end; next = false; }
    start = null;
  };
  for (const m of text.matchAll(TAG)) {
    const name = m[2].toLowerCase(); close(m.index);
    if (name === 'table') cols = new Set(); else if (name === 'tr') { col = -1; next = false; } else if (!m[1]) { col += 1; start = { at: m.index + m[0].length, head: name === 'th' }; }
  }
  return out + text.slice(from);
}

const FOLDER = /(?:~|\/(?:home|Users|root|tmp|var|etc|opt|mnt|srv))(?=\/)/g;
// Right after the name of a secret a path is not set aside: its value may be the secret, so maskText sees it as it is.
const SECRET_NAME = /pass|pwd|passw(?:or)?d|pin|credentials?|secret|token|key|authorization|cookie|login|sign[ -]?in|psql/gi;
const REACH = /[^\s]{0,60}\s{0,3}(?:(?:is|was|->|-W)\s{1,3})?\S{0,200}/y;
function aside(line) {
  if (!line.includes('/')) return line;
  const near = []; for (const m of line.matchAll(SECRET_NAME)) { REACH.lastIndex = m.index + m[0].length; REACH.exec(line); near.push([m.index + m[0].length, REACH.lastIndex]); }
  let k = 0, end = -1; // the reaches start in order, so one walk along the line is enough
  return line.replace(FOLDER, (m, at) => { while (k < near.length && near[k][0] <= at) end = Math.max(end, near[k++][1]); return at <= end ? m : m + ASIDE; });
}

export function maskAll(text, { home } = {}) {
  let s = String(text ?? '').replaceAll(ASIDE, '').split('\n').map((l) => (l.length > LONG ? `[hidden: a line of ${l.length} signs]` : l)).join('\n');
  const name = home ? basename(home) : '';
  if (home && home !== '/') s = s.replace(new RegExp(`${escape(home)}(?![\\w.-])`, 'g'), '~');
  s = html(homeless(s)).replace(HEX, HIDDEN);
  const rows = tables(lists(s.split('\n'))), lines = rows.lines.map((l) => {
    let line = l; if (!CONTEXT.test(line) && !/code|2fa|mfa|two[ -]factor/i.test(line)) return aside(line);
    line = line.replace(/：|﹕/g, ':').replace(/＝/g, '=');
    line = line.replace(AFTER, (all, value) => (madeUp(value) || /^\d{4,8}\W*$/.test(value) ? all.slice(0, all.length - value.length) + HIDDEN : all));
    return aside(CONTEXT.test(line) ? swap(line, mixed) : line);
  });
  s = maskText(lines.join('\n')).replaceAll(ASIDE, '');
  // A very short name goes only as a word of its own, or it would eat into every word.
  if (name && name !== 'root') s = s.replace(new RegExp(name.length < 4 ? `(?<![A-Za-z0-9])${escape(name)}(?![A-Za-z0-9])` : escape(name), 'gi'), '[name]');
  return { text: s, column: rows.column };
}
export const maskDoc = (text, opt) => maskAll(text, opt).text;

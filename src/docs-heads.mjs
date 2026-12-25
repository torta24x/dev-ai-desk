// Δ 2026-12-25 (T-0251): the headings of one md file, so that a link knows the heading that holds it. Pure: no file is opened.
//   headsOf(text)            -> [{ n, level, line, end, slug }] of the H2 and H3 lines; the id of a heading is n, 1, 2, ...
//       end = the last line it covers: an H1, H2 or H3 ends it, an H4 to H6 does not. slug (as GitHub makes it, twins counted
//       over H1 to H6) is raw text and can hold a secret: it never leaves the worker.
//   shownText(buf, cut)      -> { text, bytes }: what of a file is masked and shown, and its size before the last word went;
//       cut = buf is only the first part of the file
//   maskedDoc(text, { home }) -> { text, column } of maskAll, with the heading rule below on each heading line
//   headTexts(text, heads, { home, masked }) -> the text of each heading as it may be shown. text = what shownText gave,
//       masked = the text of maskedDoc for it.
//   mapTexts, mapText, pageIsLabel -> the same for the map answer, which is stricter; see there
//   lineTold(line, { home }) -> a masked line without link targets, or its plain reading when only that shows a secret
// The mask sees the WHOLE text, never one heading alone: a value in an HTML cell or in a key block is known by its place only.
// The heading rule (lead, 2026-12-25), closed by default: a line is read plain first (read). A label = at most 5 words, one of
// them a secret word. Under a label heading every heading is hidden, up to one of its level or above. A label line hides the
// headings in the 6 lines after it, whatever stands between. A value behind a label in one heading is hidden. Readable
// headings lost by this are accepted. Written limits: underlined headings (=== or ---) are no rows here, but they are labels;
// a made-up word as the text of a link with no label near it stays, as it does in the file text.
import { StringDecoder } from 'node:string_decoder';
import { cutText } from './chat-read.mjs';
import { blankFences, frontOf, own } from './docs-links.mjs';
import { maskAll, maskDoc } from './docs-mask.mjs';

const HIDDEN = '[hidden]', TEXT_MAX = 80, LINE_MAX = 1000, MAX_HEADS = 10000;
const lineOf = (s) => { const m = /^ {0,3}(#{1,6})(?=[ \t\r]|$)/.exec(s); return m && { level: m[1].length, raw: s.slice(m[0].length, LINE_MAX).trim().replace(/(?<![^ \t])#{1,1000}$/, '').trim() }; };
// The body with the front block and the code blocks as empty lines; each line keeps its number.
const bodyOf = (text) => { const front = frontOf(text)?.[0] ?? ''; return blankFences((front.replace(/[^\n]+/g, '') + text.slice(front.length)).replace(/^﻿/, '')).split('\n'); };
// Link targets (the mask can eat the end of one), backticks and * go; what the mask put in keeps its brackets.
const MARK = '\u0001', TARGET = String.raw`\((?:[^()]|\([^()]{0,300}\)){0,1000}(?:\)|$)`;
const LINKED = new RegExp(String.raw`!?\[([^[\]]{0,1000})\](?:${TARGET}|\[[^[\]]{0,300}\])`, 'g'), MARKED = new RegExp(MARK + TARGET, 'g');
const blanks = (s) => s.replaceAll(MARK, HIDDEN).replace(/\s+/g, ' ').trim();
const unlink = (s) => s.slice(0, LINE_MAX).replaceAll(MARK, '').replaceAll(HIDDEN, MARK).replace(LINKED, '$1').replace(MARKED, MARK);
const plain = (s) => blanks(unlink(s).replace(/[`*]/g, ''));
// The one plain reading, for a heading, a label line and a purpose: what a reader sees, in plain letters.
const NAMED = { colon: ':', equals: '=', commat: '@', sol: '/', nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", lowbar: '_', period: '.', hyphen: '-' };
const code = (n) => (n > 31 && n < 0x110000 ? String.fromCodePoint(n) : ' ');
const read = (s) => blanks(unlink(s).replace(/<!--.{0,1000}?-->|<!--|-->/g, '').replace(/<br\b[^<>]{0,300}>/gi, ' ').replace(/<\/?[a-z][a-z0-9]{0,20}(?:[\s/][^<>]{0,500})?>/gi, '')
  .replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]{2,8}));/gi, (all, d, x, name) => (d ? code(+d) : x ? code(parseInt(x, 16)) : NAMED[name.toLowerCase()] ?? all))
  .replace(/\{[#.:][^{}]{0,300}\}/g, '').replace(/\\([!-/:-@[-`{-~])/g, '$1').replace(/~~|==|[`*]/g, '')
  .normalize('NFKD').replace(/[\p{M}\p{Cf}]/gu, '').replace(/['’]s\b/gi, ''));
const slugOf = (raw) => plain(raw).toLowerCase().replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, '').replace(/ /g, '-');

export function headsOf(text) {
  const out = [], lines = bodyOf(text), seen = new Map(); let open = null;
  for (let i = 0; i < lines.length; i++) {
    const h = lineOf(lines[i]); if (!h) continue;
    const base = slugOf(h.raw); let slug = base, k = seen.get(base) ?? 0;
    if (seen.has(base)) { do slug = `${base}-${++k}`; while (seen.has(slug)); seen.set(base, k); }
    seen.set(slug, 0);
    if (h.level > 3) continue;
    if (open) { open.end = i; open = null; }
    if (h.level === 1) continue;
    if (out.length === MAX_HEADS) break;
    out.push(open = { n: out.length + 1, level: h.level, line: i + 1, end: lines.length, slug: own(slug) });
  }
  return out;
}

// The one cut of a file: a whole character, and the last word goes, for half a key or half an address is not known as one.
export function shownText(buf, cut) {
  const text = cut ? new StringDecoder('utf8').write(buf) : buf.toString('utf8');
  return { text: cut ? text.slice(0, -400) + text.slice(-400).replace(/(?<=\s)\S+$/, '') : text, bytes: Buffer.byteLength(text) };
}

// The secret words, in plain letters (an umlaut is its letter by now). "key" and "code" say nothing alone (a primary key, a
// zip code), so they need their word before them. Two phrases are harmless and come out first: design tokens are colours and
// sizes, a token count is a number. A glued word counts by its end (adminpw), a word in capitals or with a
// number by its parts (userPassword, Password1). "Super admin" and "Test user" head the access data of a person.
const HARMLESS = /\b(?:design tokens?|tokens? counts?)\b/g;
const SECRET = new RegExp(String.raw`\b(?:pass(?:words?|wort|woe?rter|wd|codes?| ?phrases?)|pasword|pa{1,2}s{1,2}vard|kennw(?:ort|oe?rter)|zugangsdaten|anmeldedaten|gehe?imzahl|geimzahl|[a-z\d]+(?:passwords?|passwort|kennwort|pw)`
  + String.raw`|pwd?|otp|2fa|secrets?|cred(?:ential)?s?|(?:log|sign) ?ins?|tokens?|apikeys?|(?:api|access|private|secret|signing|licen[cs]e|ssh|encryption|aws|wifi|recovery|backup|master|service|deploy) (?:key|code)s?|account keys?|super ?admins?|test users?)\b`);
// "pass" and "pin" are plain words in most headings (Tests pass, Pin the version). They count alone, behind the word of a door
// or a person, before a sign or a value (letters and a digit, or the digits of a PIN), and in "user kim pass x".
const BARE = new RegExp(String.raw`^\W*(?:pins?(?: ?\d{1,2})?|pass\d{0,2})\W*$|\b(?:wifi|admin|user|guest|door|gate|card|sim|phone|bank|site) (?:pass|pins?)\b`
  + String.raw`|\b(?:pass|pins?)\d{0,2} ?(?:[:=→]|->|(?:is|ist|hai)\b)|\b(?:pass|pins?) (?=\S*\d)(?=\S*[a-z])\S{4}|\bpins? \d{4}|\b(?:the|my) (?:pass|pins?) ?\/|\buser\b.{1,40}\bpass \S`);
const LABEL_WORDS = 5, REACH = 6;
const lower = (said) => said.toLowerCase().replace(/\bwi[ -]fi\b/g, 'wifi'), wordsOf = (said) => lower(said).match(/[\p{L}\p{N}]+/gu) ?? [];
const parts = (said) => said.replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/([A-Z])([A-Z][a-z])/g, '$1 $2').replace(/([A-Za-z])(\d)/g, '$1 $2');
const holdsSecret = (said) => BARE.test(lower(said)) || [said, parts(said)].some((x) => SECRET.test(wordsOf(x).join(' ').replace(HARMLESS, ' ')));
// sign = what stands right behind it: "Kim pass" is a label only before a sign.
const isLabel = (said, sign = '') => wordsOf(said).filter((w) => !/^\d+$/.test(w)).length <= LABEL_WORDS && holdsSecret(said + sign);
// The map goes out for all files at once, so it is stricter than the answer for one file. A page is a label when its file name,
// its folder or its title is one: names = those three. Then nothing of its text goes with the map.
export const pageIsLabel = (names) => names.some((x) => x && isLabel(read(x.replace(/\.md$/i, '').replace(/[-_]/g, ' '))));
// A text of the map that holds a secret word anywhere in its source is hidden, for its value may stand before or behind it.
export const mapText = (told, source, page) => (told && (page || holdsSecret(read(source))) ? HIDDEN : told);
export function mapTexts(texts, text, heads, page) { const raw = text.split('\n'); return texts.map((told, i) => mapText(told, raw[heads[i].line - 1] ?? '', page)); }
// Rule 4: what stands behind a label in the same line.
function noValue(said) {
  for (const m of said.matchAll(/\s*(?:->|[:=/]|\bis\b)\s*/gi)) { const at = m.index + m[0].length; if (at < said.length && isLabel(said.slice(0, m.index), m[0])) return `${said.slice(0, at)}${/\s$/.test(m[0]) ? '' : ' '}${HIDDEN}`; }
  return said;
}
export function lineTold(line, { home } = {}) {
  const said = read(line), safe = noValue(said === line ? said : maskDoc(said, { home }));
  return safe === said ? plain(line) : safe;
}

// The line numbers of the headings (H1 to H6) that a label hides. text = the source, where labels stand as written.
function underLabel(text, body) {
  const raw = text.split('\n'), out = new Set(), stack = [], known = new Map();
  const result = (c, i) => /^\W*pass\W*$/i.test(c) && !/^[\s|:-]*-[\s|:-]*$/.test(raw[i + 1] ?? ''); // "| Pass |" under the head of a table is the result of a test
  const lineAt = (i) => { // what a line says, read once and only near a heading
    if (!known.has(i)) { const said = read(raw[i]), cells = raw[i].slice(0, LINE_MAX).split('|'); known.set(i, { empty: !/[\p{L}\p{N}]/u.test(said), label: isLabel(said) || (cells.length > 1 && cells.some((c) => !result(c, i) && isLabel(read(c)))) }); }
    return known.get(i);
  };
  const filled = []; // the lines with a sign on them, in order
  for (let i = 0; i < raw.length; i++) {
    if (!raw[i].trim()) continue;
    const h = lineOf(body[i]), under = !h && body[i].trim() && /^ {0,3}(=+|-+)\s*$/.exec(body[i + 1] ?? ''), level = h?.level ?? (under ? (under[1][0] === '=' ? 1 : 2) : 0);
    if (level) while (stack.length && stack.at(-1).level >= level) stack.pop();
    if (h) {
      let hide = stack.some((x) => x.label), direct = true; // direct = nothing but rules, comments and tags so far
      for (let k = filled.length - 1; !hide && k >= 0 && k >= filled.length - REACH; k--) {
        const { at, head } = filled[k], line = lineAt(at); if (line.label && (!head || direct)) hide = true; if (!line.empty) direct = false;
      }
      // A made-up word (letters and a digit) with its label right below it.
      if (!hide && /(?=\S*\d)(?=\S*[a-z])\S{6}/i.test(read(h.raw))) { let k = i + 1; while (k < raw.length && k <= i + REACH && lineAt(k).empty) k += 1; hide = k < raw.length && !lineOf(body[k]) && lineAt(k).label; }
      if (hide) out.add(i + 1);
    }
    if (level) stack.push({ level, label: lineAt(i).label });
    filled.push({ at: i, head: !!h });
  }
  return out;
}

export function maskedDoc(text, { home } = {}) {
  const all = maskAll(text, { home }), lines = all.text.split('\n');
  const source = lines.length === text.split('\n').length ? text : all.text, raw = source.split('\n'), body = bodyOf(source), hide = underLabel(source, body);
  for (let i = 0; i < raw.length; i++) {
    if (!lineOf(body[i])) continue;
    const h = lineOf(lines[i]), said = read(lineOf(body[i]).raw); let told = hide.has(i + 1) ? HIDDEN : h ? lineTold(h.raw, { home }) : null;
    // The label is read in the source: the mask can take "Password1:" itself for a made-up word and leave the value behind it.
    if (told !== null && noValue(said) !== said && !told.endsWith(HIDDEN)) told = HIDDEN;
    // Written new from the signs in the source: after "password:" the mask can take the "##" for the value and leave the word.
    if (told !== null && (told === HIDDEN || told !== plain(h.raw))) lines[i] = raw[i].replace(/^( {0,3}#{1,6})[^\r]*/, (_, signs) => `${signs} ${told}`);
  }
  return { text: lines.join('\n'), column: all.column };
}

export function headTexts(text, heads, { home, masked = maskedDoc(text, { home }).text } = {}) {
  if (!heads.length) return [];
  const lines = masked.split('\n'), whole = lines.length === text.split('\n').length;
  return heads.map(({ line, level }) => {
    const h = whole ? lineOf(lines[line - 1] ?? '') : null; if (h?.level !== level) return HIDDEN;
    return own(cutText(plain(h.raw), TEXT_MAX)) || HIDDEN;
  });
}

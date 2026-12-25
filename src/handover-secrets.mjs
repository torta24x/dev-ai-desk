// Account handover (T-0247): does a line of a packet hold a secret. A secret is a value, not the word: "login token: expired"
// is fine, "token: q7Rk29xLmP04" is not. The masks of the chat and of the contract find the places; here each place is judged.
// clean() is for papers the desk writes itself. It hides whatever a mask hides: there nobody has to write a line again.
import { maskText } from './chat-read.mjs';
import { mask } from './handover-contract.mjs';

const MARK = /\[(?:secret|token|hidden|email|path)\]/g, marks = (s) => (s.match(MARK) ?? []).filter((m) => m !== '[path]').length;
// Looks like an address and is none: git@host:folder, and a unit of systemd such as user@1000.service.
const NO_ADDRESS = /\bgit@(?=[\w.-]+:)|(?<![\w.+-])[\w.-]+@[\w.\\-]*\.(?:service|socket|timer|scope|slice|target|mount)\b/g;
const PLAIN = new Set('none no yes ok done green red expired missing unset hidden changed reset rotated same old new wrong open empty unknown true false null value name'.split(' '));
const PASSWORD = /(?:password|passwd|passw|pass|pwd|passcode|pin)["'`*]*\s*([:=])\s*["'`(]*$/i, NAMED = /[A-Za-z]["'`]?=["'`]?$/;

const bare = (w) => w.replace(/^["'`(<[*]+|["'`)>\]*.,;:!?]+$/g, '');
// A word that somebody made up to be a secret, and not a ticket, date, version, file, sha, session or variable name.
function madeUp(word) {
  const w = bare(word); if (w.length < 8 || /^\$|^\[/.test(w)) return false;
  if (/^[0-9a-f]+$/i.test(w) && /\d/.test(w)) return w.length > 12 && w.length !== 40; // 40 = a sha
  if (/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(w) || /[/\\]/.test(w) && !/[+=]/.test(w) || /\.[a-z]{1,5}(?::\d+)*$/i.test(w)) return false;
  if (/^(?:[A-Za-z]+\d{0,4}|\d+)(?:[-_.:][A-Za-z]*\d*)*$/.test(w) && !/[a-z][A-Z].*\d|[A-Za-z]{20}/.test(w)) return false; // desk1216, hnd-t31, 2026-12-24, v2.1.329
  if (/^[A-Za-z]?[a-z]+(?:[A-Z][a-z]+)*$/.test(w)) return false; // a word, or a name such as idleQuietSec
  return /\d/.test(w) && /[A-Za-z]/.test(w) || w.length >= 16;
}
// taken = what a mask took out ; ahead = the text in front of it
function isValue(taken, ahead) {
  const lead = /^[\s*|=>:([]*/.exec(taken)[0], piece = taken.slice(lead.length), before = ahead + lead; // a mask may take the sign too
  const first = bare(piece.trim().split(/[\s,;|]/)[0] ?? ''), sign = PASSWORD.exec(before)?.[1], plain = !first || PLAIN.has(first.toLowerCase()) || /^\$|^\[/.test(first);
  if (piece.split(/\s+/).some(madeUp)) return true;
  if (plain) return false;
  if (sign === '=' || (sign && !/\s\w/.test(piece.trim()))) return first.length >= 4; // "password: plumtree" is one; "password: the owner has it" is a sentence
  return !sign && NAMED.test(before) && first.length >= 8 && !/[/\\]/.test(first); // API_KEY=plumtreeorchard
}
// What the mask took out of a line: the text between the parts that stayed.
function pieces(line, masked) {
  const kept = masked.split(MARK), found = masked.match(MARK) ?? [], out = []; let at = line.startsWith(kept[0]) ? kept[0].length : 0;
  for (const [i, m] of found.entries()) {
    const next = kept[i + 1], end = next === '' ? (i === found.length - 1 ? line.length : at) : line.indexOf(next, at);
    const stop = end < 0 ? line.length : end; out.push({ mark: m, piece: line.slice(at, stop), before: line.slice(Math.max(0, at - 80), at) });
    at = stop + (end < 0 ? 0 : next.length);
  }
  return out;
}
// Places the chat's mask does not know: "the login is demo / <value>", a cookie, a password in an address.
const OWN = [/\b(?:log|sign)[ -]?in["'`]?\s*(?:is|was|with|[:=])\s*[^\s/|]{1,80}\s*\/\s*([^\s|]{6,256})/gi,
  /\bcookies?\b[^=|]{0,60}=\s*([^\s;,|]{16,4096})/gi, /:\/\/[^\s/@:[]{1,80}:([^\s/@[]{3,256})@/g];
const own = (line) => OWN.flatMap((re, k) => [...line.matchAll(re)].map((m) => m[1]).filter((v) => k === 2 || madeUp(v)));

const KEY_BLOCK = /-----BEGIN [A-Z ]*PRIVATE KEY/; // its other lines need no look: the packet is refused
const MARK_ONLY = /^\s*\[\w+\]\s*$/;
const certain = ({ mark, piece }) => /token|email/.test(mark) && !MARK_ONLY.test(piece);
function lay(lines) {
  const plain = lines.map((l) => l.replace(NO_ADDRESS, '')), masked = maskText(plain.join('\n')).split('\n');
  return masked.length === lines.length ? { plain, masked } : null;
}
// -> the numbers of the lines that hold a secret ; null = the lines cannot be told apart
export function secretLines(lines) {
  const t = lay(lines); if (!t) return null;
  return t.plain.flatMap((l, i) => (KEY_BLOCK.test(l) || mask(l) !== l || own(l).length || (marks(t.masked[i]) > marks(l)
    && pieces(l, t.masked[i]).some((p) => certain(p) || (/secret|hidden/.test(p.mark) && isValue(p.piece, p.before)))) ? [i] : []));
}

export function clean(text) {
  const lines = String(text).split(/\r?\n/), t = lay(lines); if (!t) return '[hidden]';
  const out = lines.map((l, i) => {
    let s = marks(t.masked[i]) > marks(t.plain[i]) ? t.masked[i] : l;
    for (const v of own(s)) s = s.replaceAll(v, '[secret]');
    return mask(s);
  });
  const left = secretLines(out); if (!left) return '[hidden]';
  for (const i of left) out[i] = '[hidden]';
  return out.join('\n');
}

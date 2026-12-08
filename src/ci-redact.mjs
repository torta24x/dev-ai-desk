// The CI log line filter (T-0112, plan section 7), one module for every path that shows CI text: the server's tail
// and download (src/ciapi.mjs), the record fields (src/ci.mjs) and the ci-run wrapper (bin/ci-run.mjs).
// cleanLine strips ANSI and control bytes (tab and newline stay); hiddenRanges finds the six secret rules on one
// cleaned line; render shows each hidden run once as [hidden]. Pure: no file system, no clock.
// Every quantifier is bounded and every token rule starts only at a word start (B2); URL credentials are found by a
// plain scan, not a regex (M1, round 3). A 300 KB or 8 MB line of `eyJ`, letters, `://` or escapes is linear time.
const ANSI = /\x1b(?:\[[0-?]{0,64}[ -/]{0,16}[@-~]|\][^\x07\x1b]{0,4096}(?:\x07|\x1b\\)|[@-Z\\-_])/g;
const CONTROL = /[\x00-\x08\x0b-\x1f\x7f-\x9f]/g; // tab and newline stay
export const cleanLine = (s) => s.replace(ANSI, '').replace(CONTROL, '');
// Rule 1, widened (B4, W2 argv test): any key NAME that contains secret, token, password, passwd or key (API_KEY,
// client_secret, aws_secret_access_key), optionally quoted ({"token":"x"}), then `=` or `:`; or, with a whitespace
// separator, a name built around one of those words with `_` or `-` (npm_token x, aws_secret_access_key x),
// Authorization, password or passwd (a bare "secrets are ..." in prose is not a key); or a --password style flag.
const WORD = 'secret|token|passw(?:or)?d|key|authorization|cookie';
const KEYVAL = new RegExp(`(?<![A-Za-z0-9_-])[A-Za-z0-9_-]{0,64}?(?:${WORD})[A-Za-z0-9_-]{0,64}["']?\\s{0,64}[=:]\\s{0,64}`, 'i');
const KEYWS = /(?<![A-Za-z0-9_-])(?:[A-Za-z0-9_-]{0,64}?[_-](?:secret|token|passw(?:or)?d|key)[A-Za-z0-9_-]{0,64}|(?:secret|token|passw(?:or)?d|key)[_-][A-Za-z0-9_-]{1,64}|authorization|password|passwd)["']?\s{1,64}(?=\S)/i;
const FLAG = /(?:^|\s)--?(?:password|passwd|secret|token|api[_-]?key)\s{1,64}/i;
// Rule 2: user:password@ up to the LAST @ before the host (a password may hold @ or /), an empty user
// (https://:tok@h/), and a user-only URL (https://tok@h/) whose user is hidden. One pass: each `://` is followed to
// the next whitespace or the next `://`, whichever comes first, and the scan goes on from there.
const isSpace = (c) => c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\f' || c === '\v';
function urlRanges(line, r) {
  let at = line.indexOf('://');
  while (at >= 0) {
    const s = at + 3; let e = s; let lastAt = -1;
    while (e < line.length && !isSpace(line[e]) && !(line[e] === ':' && line.startsWith('://', e))) { if (line[e] === '@') lastAt = e; e += 1; }
    if (lastAt > s - 1 && lastAt - s <= 1280) {
      const colon = line.indexOf(':', s);
      if (colon >= 0 && colon < lastAt) r.push([s, colon], [colon + 1, lastAt]); else r.push([s, lastAt]);
    }
    at = line.indexOf('://', e);
  }
}
// Rule 1 for tools that take a secret as a short flag: curl -u user:pass, sshpass -p x, docker login -p x,
// redis-cli -a x, and mysql -pX (attached): the flag's value (one word) is hidden, the rest of the line stays.
// Linear: each tool's first place is found once, then each short flag after it.
const TOOLS = [['u', /(?:^|\s)curl\b/, 'any'], ['p', /(?:^|\s)sshpass\b/, 'spaced'], ['p', /(?:^|\s)docker\s{1,8}login\b/, 'spaced'],
  ['a', /(?:^|\s)redis-cli\b/, 'spaced'], ['p', /(?:^|\s)mysql\b/, 'attached']];
const SHORTFLAG = /(?:^|\s)-([upa])(?:\s{1,64}(\S{1,1024})|(\S{1,1024}))/g;
function toolFlagRanges(line, r) {
  const at = TOOLS.map(([f, re, how]) => { const m = re.exec(line); return m ? [f, m.index, how] : null; }).filter(Boolean);
  if (!at.length) return;
  for (const m of line.matchAll(SHORTFLAG)) {
    const value = m[2] ?? m[3]; const spaced = m[2] !== undefined;
    if (at.some(([f, i, how]) => f === m[1] && i < m.index && (how === 'any' || (how === 'spaced') === spaced)))
      r.push([m.index + m[0].length - value.length, m.index + m[0].length]);
  }
}
const BEARER = /\bBearer\s{1,16}(\S{16,4096})/g;
const JWT = /(?<![A-Za-z0-9_-])eyJ[A-Za-z0-9_-]{1,4096}\.eyJ[A-Za-z0-9_-]{1,4096}(?:\.[A-Za-z0-9_-]{1,4096})?/g;
const TOKENS = /(?<![A-Za-z0-9_-])(?:gh[pousr]_[A-Za-z0-9]{20,255}|github_pat_[A-Za-z0-9_]{20,255}|glpat-[A-Za-z0-9_-]{16,255}|npm_[A-Za-z0-9]{20,255}|xox[abprs]-[A-Za-z0-9-]{10,255}|sk-[A-Za-z0-9_-]{20,255}|AKIA[0-9A-Z]{16})/g;
const BEGIN = /-----BEGIN [A-Z ]{0,64}PRIVATE KEY-----/; const END = /-----END [A-Z ]{0,64}PRIVATE KEY-----/;
// The character ranges of one cleaned line that are hidden. st.inKey carries rule 6 from line to line.
export function hiddenRanges(line, st) {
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
  toolFlagRanges(line, r);
  for (const re of [KEYVAL, KEYWS, FLAG]) { const kv = re.exec(line); if (kv) r.push([kv.index + kv[0].length, line.length, true]); }
  urlRanges(line, r);
  for (const m of line.matchAll(BEARER)) r.push([m.index + m[0].length - m[1].length, m.index + m[0].length]);
  for (const re of [JWT, TOKENS]) for (const m of line.matchAll(re)) r.push([m.index, m.index + m[0].length]);
  // B7: an empty "runs on" range is kept: a piece that ends right after `API_KEY=` still hides the next piece.
  return r.filter(([a, b, on]) => b > a || on);
}
// B7: a piece that ends on a key name, a separator, `Bearer` or a flag (plus space) gives its value to the next piece,
// whose first word is then hidden.
const ENDS_ON_KEY = new RegExp(`(?:(?:${WORD}|bearer)[A-Za-z0-9_-]{0,64}["']?\\s{0,64}[=:]?\\s{0,64}|(?:^|\\s)--?[A-Za-z][A-Za-z0-9_-]{0,63}\\s{1,64})$`, 'i');
// Characters [at, end) of the line, each hidden run (clipped to them) shown once as [hidden].
export function render(line, ranges, at = 0, end = line.length) {
  const sorted = ranges.slice().sort((x, y) => x[0] - y[0]); let out = ''; let pos = at;
  for (const [a, b] of sorted) {
    if (b <= pos) continue;
    if (a >= end) break;
    out += line.slice(pos, Math.max(a, pos)) + '[hidden]'; pos = b;
    if (pos >= end) return out;
  }
  return out + line.slice(pos, end);
}
export const filterLine = (text, st) => { const c = cleanLine(text); return render(c, hiddenRanges(c, st)); };
// One piece of a line that may go on in the next piece (the download splits lines over 8 MB). st.rest: a value hidden
// to the end of the line is still running (A13); st.lead: the piece before was hidden whole, so this piece's leading
// word may be the rest of a token cut in two (A12).
export function filterPiece(text, st, endsLine) {
  const c = cleanLine(endsLine ? text.replace(/\r$/, '') : text); let out;
  if (st.rest) out = c ? '[hidden]' : '';
  else {
    const ranges = hiddenRanges(c, st);
    if (st.lead) { const w = /^\S*/.exec(c)[0].length; if (w) ranges.push([0, w]); }
    st.lead = false;
    if (endsLine || ranges.some((x) => x[2]) || /\s/.test(c.slice(-1))) {
      out = render(c, ranges);
      if (!endsLine && ranges.some((x) => x[2])) st.rest = true;
      else if (!endsLine && ENDS_ON_KEY.test(c.slice(-400))) st.lead = true;
    }
    else { out = '[hidden]'; st.lead = true; } // no word boundary to cut at: the piece is hidden whole
  }
  if (endsLine) { st.rest = false; st.lead = false; }
  return out;
}
// Free text of a record (names, command, note, why) goes through the same filter as log lines (A9).
export const redactText = (v) => (typeof v === 'string' ? filterLine(v, { inKey: false }) : v);
const scrub = redactText;
export function scrubRecord(r) {
  for (const k of ['name', 'command', 'note', 'cwd', 'repo', 'branch', 'host']) r[k] = scrub(r[k]);
  if (r.starter) for (const k of ['agent', 'user', 'session']) r.starter[k] = scrub(r.starter[k]);
  for (const j of r.jobs ?? []) {
    for (const k of ['name', 'group', 'why', 'note', 'log']) j[k] = scrub(j[k]);
    for (const st of j.steps ?? []) { st.name = scrub(st.name); st.why = scrub(st.why); }
  }
  return r;
}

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
// --user user:pass (curl, wget): only the value word is hidden, the URL after it stays.
const USERFLAG = /(?:^|\s)--user(?:\s{1,64}|=)(\S{1,1024})/g;
// Rule 2: user:password@ up to the LAST @ before the host (a password may hold @ or /), an empty user
// (https://:tok@h/), and a user-only URL (https://tok@h/) whose user is hidden. One pass: each `://` is followed to
// the next whitespace or the next `://`, whichever comes first, and the scan goes on from there.
const isSpace = (c) => c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\f' || c === '\v';
function urlRanges(line, r) {
  let at = line.indexOf('://');
  while (at >= 0) {
    const s = at + 3; let e = s; let lastAt = -1; let nearAt = -1; let slash = -1; let colonFirst = false; let atFirst = -1;
    while (e < line.length && !isSpace(line[e]) && !(line[e] === ':' && line.startsWith('://', e))) {
      const c = line[e];
      if (c === '@') { lastAt = e; if (e - s <= 1280) nearAt = e; if (slash < 0) atFirst = e; } // N2: the last @ in reach
      else if (c === '/' && slash < 0) slash = e;
      else if (c === ':' && slash < 0) colonFirst = true;
      e += 1;
    }
    // N5: with no `:` before the first `/`, only an @ before that `/` is a user (registry.npmjs.org/@types stays).
    const cut = slash >= 0 && !colonFirst ? atFirst : lastAt - s <= 1280 ? lastAt : nearAt;
    if (cut >= s) {
      const colon = line.indexOf(':', s);
      if (colon >= 0 && colon < cut) r.push([s, colon], [colon + 1, cut]); else r.push([s, cut]);
    }
    at = line.indexOf('://', e);
  }
}
// Rule 1 for tools that take a secret as a short flag: curl -u user:pass, sshpass -p x, docker login -p x,
// redis-cli -a x, and mysql -pX (attached): the flag's value (one word) is hidden, the rest of the line stays.
// Linear: each tool's first place is found once, then each short flag after it. A tool name starts a word (N3: also
// after a quote or `;`); curl takes grouped flags (-su user:pass); sshpass takes -p spaced or attached.
// st.tools: tools seen in the earlier pieces of a line cut in pieces (N6), so a tool before the cut still counts.
const TOOLS = [['u', /(?<![A-Za-z0-9_-])curl\b/, 'any', true], ['p', /(?<![A-Za-z0-9_-])sshpass\b/, 'any', false],
  ['p', /(?<![A-Za-z0-9_-])docker\s{1,8}login\b/, 'spaced', false], ['a', /(?<![A-Za-z0-9_-])redis-cli\b/, 'spaced', false],
  ['p', /(?<![A-Za-z0-9_-])mysql\b/, 'attached', false]];
const SHORTFLAG = /(?:^|\s)-([A-Za-z]{0,8}?)([upa])(?:\s{1,64}(\S{1,1024})|(?=\S)(\S{1,1024}))/g;
function toolFlagRanges(line, r, st) {
  const at = [];
  TOOLS.forEach(([f, re, how, grouped], k) => {
    if (st?.tools?.has(k)) at.push([f, -1, how, grouped]);
    else { const m = re.exec(line); if (m) { at.push([f, m.index, how, grouped]); if (st) (st.toolsFound ??= new Set()).add(k); } }
  });
  if (!at.length) return;
  for (const m of line.matchAll(SHORTFLAG)) {
    const value = m[3] ?? m[4]; const spaced = m[3] !== undefined;
    if (at.some(([f, i, how, grouped]) => f === m[2] && (grouped || !m[1]) && i < m.index && (how === 'any' || (how === 'spaced') === spaced)))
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
  toolFlagRanges(line, r, st);
  for (const m of line.matchAll(USERFLAG)) r.push([m.index + m[0].length - m[1].length, m.index + m[0].length]);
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
    st.tools = st.carry ?? null; st.toolsFound = null;
    const ranges = hiddenRanges(c, st);
    if (!endsLine && st.toolsFound) st.carry = new Set([...(st.carry ?? []), ...st.toolsFound]);
    if (st.lead) { const w = /^\S*/.exec(c)[0].length; if (w) ranges.push([0, w]); }
    st.lead = false;
    if (endsLine || ranges.some((x) => x[2]) || /\s/.test(c.slice(-1))) {
      out = render(c, ranges);
      if (!endsLine && ranges.some((x) => x[2])) st.rest = true;
      else if (!endsLine && ENDS_ON_KEY.test(c.slice(-400))) st.lead = true;
    }
    else { out = '[hidden]'; st.lead = true; } // no word boundary to cut at: the piece is hidden whole
  }
  if (endsLine) { st.rest = false; st.lead = false; st.carry = null; }
  st.tools = null;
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

// ---- the wrapper's command line (bin/ci-run.mjs) ----------------------------------------------------------------
// argv of a command, filtered once as a whole and once per argument; returns the filtered argv (a string in, a string
// out). The joined text catches what spans arguments (curl -u user:pass, sshpass -p x, Bearer x, --password x: only
// the value is hidden, later arguments stay); per argument, the log rules, a key=value argument whose key holds a
// secret word, and the argument after a bare secret flag.
const SECRET_WORDS = 'password|passwd|pass|pwd|secret|token|api[_-]?key|auth|cookie|credential';
const SECRET_KEY_ARG = new RegExp(`^(-{0,2}[\\w.-]{0,64}(?:${SECRET_WORDS})[\\w.-]{0,64}[=:])(.+)$`, 'i');
export const SECRET_FLAG = new RegExp(`^--?[\\w.-]{0,64}(?:${SECRET_WORDS})[\\w.-]{0,64}$`, 'i');
const FLAG_VALUE = /(?:^|\s)--?(?:password|passwd|pass|pwd|secret|token|api[_-]?key)(?:\s{1,64}|=)(\S{1,1024})/gi;
export function redactCommand(argv) {
  if (typeof argv === 'string') return redactText(argv);
  if (!Array.isArray(argv)) return argv;
  const args = argv.map((a) => cleanLine(String(a)));
  const joined = args.join(' '); const starts = []; let p = 0;
  for (const a of args) { starts.push(p); p += a.length + 1; }
  const jr = []; toolFlagRanges(joined, jr, null);
  for (const re of [USERFLAG, BEARER, FLAG_VALUE]) for (const m of joined.matchAll(re)) jr.push([m.index + m[0].length - m[1].length, m.index + m[0].length]);
  return args.map((a, i) => {
    if (i > 0 && SECRET_FLAG.test(args[i - 1])) return '[hidden]';
    const s = starts[i]; const e = s + a.length;
    const ranges = jr.filter(([x, y]) => y > s && x < e).map(([x, y]) => [Math.max(0, x - s), Math.min(a.length, y - s)]);
    ranges.push(...hiddenRanges(a, { inKey: false }));
    const k = SECRET_KEY_ARG.exec(a); if (k) ranges.push([k[1].length, a.length]);
    return render(a, ranges);
  });
}

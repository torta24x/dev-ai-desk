// The CI log line filter (T-0112, plan section 7), one module for every path that shows CI text: the server's tail
// and download (src/ciapi.mjs), the record fields (src/ci.mjs) and the ci-run wrapper (bin/ci-run.mjs).
// cleanLine strips ANSI and control bytes (tab and newline stay); hiddenRanges finds the six secret rules on one
// cleaned line; render shows each hidden run once as [hidden]. Pure: no file system, no clock.
// A best-effort pattern filter, not a guarantee: do not put secrets in CI command lines or logs.
// Every quantifier is bounded and every token rule starts only at a word start (B2); URL credentials are found by a
// plain scan, not a regex (M1, round 3). A 300 KB or 8 MB line of `eyJ`, letters, `://` or escapes is linear time.
// Strips every escape, bounded; ci-schema.mjs has its own ANSI for colour codes only (marker matching).
const ANSI = /\x1b(?:\[[0-?]{0,64}[ -/]{0,16}[@-~]|\][^\x07\x1b]{0,4096}(?:\x07|\x1b\\)|[@-Z\\-_])/g;
const CONTROL = /[\x00-\x08\x0b-\x1f\x7f-\x9f]/g; // tab and newline stay
export const cleanLine = (s) => s.replace(ANSI, '').replace(CONTROL, '');
// Rule 1, widened (B4, W2 argv test): any key NAME that contains secret, token, password, passwd or key (API_KEY,
// client_secret, aws_secret_access_key), optionally quoted ({"token":"x"}), then `=` or `:`; or, with a whitespace
// separator, a name built around one of those words with `_` or `-` (npm_token x, aws_secret_access_key x),
// Authorization, password or passwd (a bare "secrets are ..." in prose is not a key); or a --password style flag.
const WORD = 'secret|token|passw(?:or)?d|key|authorization|cookie';
const KEYVAL = new RegExp(`(?<![A-Za-z0-9_-])[A-Za-z0-9_-]{0,64}?(?:${WORD})[A-Za-z0-9_-]{0,64}["']?\\s{0,64}[=:]\\s{0,64}`, 'i');
const KEYWS = new RegExp([
  String.raw`(?<![A-Za-z0-9_-])(?:[A-Za-z0-9_-]{0,64}?[_-](?:secret|token|passw(?:or)?d|key)[A-Za-z0-9_-]{0,64}`,
  String.raw`(?:secret|token|passw(?:or)?d|key)[_-][A-Za-z0-9_-]{1,64}`,
  String.raw`authorization|password|passwd)["']?\s{1,64}(?=\S)`,
].join('|'), 'i');
const FLAG = /(?:^|\s)--?(?:password|passwd|secret|token|api[_-]?key)\s{1,64}/i;
// Rule 2: user:password@ up to the LAST @ before the host (a password may hold @ or /), an empty user
// (https://:tok@h/), and a user-only URL (https://tok@h/) whose user is hidden. One pass: each `://` is followed to
// the next whitespace or the next `://`, whichever comes first, and the scan goes on from there.
const isSpace = (c) => c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\f' || c === '\v';
// ssh://git@host: a user-only cut after an ssh scheme is a login name, not a secret, when it looks like a Unix name
// (lower case, 32 at most); anything else (mixed case, a token) is hidden as before.
const SSH_USER = /^[a-z_][a-z0-9_-]{0,31}$/;
function sshLogin(line, at, s, cut) {
  let b = at; while (b > 0 && /[A-Za-z0-9+.-]/.test(line[b - 1])) b -= 1;
  const user = line.slice(s, cut); // scheme is `ssh` or `<word>+ssh` whole (not `fakessh`); a 32-char hex name is a token
  return /^(?:[a-z]+\+)?ssh$/i.test(line.slice(b, at)) && cut - s <= 32 && SSH_USER.test(user) && !/^[0-9a-f]{32}$/.test(user);
}
const USERINFO = /[A-Za-z0-9._~%+/=:@!$&'()*,;-]/; // chars a userinfo run may hold (RFC 3986 plus the `/` of base64 tokens)
function urlRanges(line, r) {
  let at = line.indexOf('://');
  while (at >= 0) {
    // The user part ends at the last @ before any `?` or `#`; an @ right after `/` starts a path segment
    // (registry.npmjs.org/@types, /@fs, webpack://@scope) and is not one. A user may hold `/` (base64 tokens).
    const s = at + 3; let e = s; let lastAt = -1; let nearAt = -1; let okAt = -1; let open = true; let runOk = true;
    while (e < line.length && !isSpace(line[e]) && !(line[e] === ':' && line.startsWith('://', e))) {
      const c = line[e];
      if (!USERINFO.test(c)) runOk = false;
      if (c === '?' || c === '#') open = false;
      else if (open && c === '@' && line[e - 1] !== '/' && e > s) { lastAt = e; if (e - s <= 1280) nearAt = e; if (runOk) okAt = e; } // N2: the last @ in reach
      e += 1;
    }
    // Past 1280 chars: the last @ of an unbroken userinfo run still counts (a password holding @ is hidden whole).
    const cut = lastAt - s <= 1280 ? lastAt : Math.max(nearAt, okAt);
    if (cut >= s) {
      const colon = line.indexOf(':', s);
      if (colon >= 0 && colon < cut) r.push([s, colon], [colon + 1, cut]); else if (!sshLogin(line, at, s, cut)) r.push([s, cut]);
    }
    at = line.indexOf('://', e);
  }
}
// Rule 1 for tools that take a secret as a flag: the flag's value is hidden, the rest of the line stays. curl -u/-U
// (grouped: -sSu, -fsSLpu; attached: -uadmin:pw), curl --user/--proxy-user, wget --user, sshpass -p and docker login
// -p (spaced or attached), redis-cli -a/--pass, mysql/mysqldump/mysqladmin/mariadb -pX (attached). A value in quotes
// is hidden whole, spaces and all. --user counts only after curl or wget (node app --user alice stays).
// Linear: each tool's first place is found once, then each `-` word after it, up to the end of that command
// (`;`, `|` or `&`: curl x | sudo -u www-data stays). A tool name starts a word (N3).
// st.tools: tools seen in the earlier pieces of a line cut in pieces (N6), so a tool before the cut still counts.
const TOOLS = [
  { re: /(?<![A-Za-z0-9_-])curl(?![A-Za-z0-9_-])/i, short: 'uU', group: true, spaced: true, attached: true, long: ['user', 'proxy-user'] },
  { re: /(?<![A-Za-z0-9_-])wget(?![A-Za-z0-9_-])/i, short: '', long: ['user'] },
  { re: /(?<![A-Za-z0-9_-])sshpass(?![A-Za-z0-9_-])/i, short: 'p', spaced: true, attached: true },
  { re: /(?<![A-Za-z0-9_-])docker\s{1,8}login(?![A-Za-z0-9_-])/i, short: 'p', spaced: true, attached: true },
  { re: /(?<![A-Za-z0-9_-])redis-cli(?![A-Za-z0-9_-])/i, short: 'a', spaced: true, long: ['pass'] },
  { re: /(?<![A-Za-z0-9_-])(?:mysql|mysqldump|mysqladmin|mariadb)(?![A-Za-z0-9_-])/i, short: 'p', attached: true },
];
const DASHWORD = /(?:^|\s)-(\S{1,1024})/g;
// The value starting at i: a quoted run (to its closing quote) or one word; [start, end) or null.
function valueAt(line, i) {
  // the 4096 cap counts from where the value search starts (an absolute index missed every value past byte 4096)
  const lim = i + 4096;
  while (i < line.length && (line[i] === ' ' || line[i] === '\t') && i < lim) i += 1;
  if (i >= line.length) return null;
  const q = line[i];
  if (q === '"' || q === "'") { const close = line.indexOf(q, i + 1); return [i, close > i && close - i <= 4096 ? close + 1 : Math.min(line.length, i + 4096)]; }
  let e = i; while (e < line.length && !isSpace(line[e]) && e - i < 4096) e += 1;
  return e > i ? [i, e] : null;
}
function toolFlagRanges(line, r, st) {
  const at = [];
  const segEnd = (i) => { const k = line.slice(Math.max(0, i)).search(/[;|&]/); return k < 0 ? line.length : Math.max(0, i) + k; };
  TOOLS.forEach((t, k) => {
    if (st?.tools?.has(k)) at.push([t, -1, segEnd(0)]);
    else { const m = t.re.exec(line); if (m) { at.push([t, m.index, segEnd(m.index)]); if (st) (st.toolsFound ??= new Set()).add(k); } }
  });
  if (!at.length) return;
  for (const m of line.matchAll(DASHWORD)) {
    const word = m[1]; const w0 = m.index + m[0].length - word.length; // index of the word after `-`
    const live = at.filter(([, i, end]) => i < m.index && m.index < end).map(([t]) => t);
    if (!live.length) continue;
    let v = null;
    if (word[0] === '-') { // --long[=value] or --long value
      const eq = word.indexOf('='); const name = (eq < 0 ? word.slice(1) : word.slice(1, eq)).toLowerCase();
      if (live.some((t) => t.long?.includes(name))) v = eq < 0 ? valueAt(line, w0 + word.length) : valueAt(line, w0 + eq + 1);
    } else {
      for (const t of live) {
        if (!t.short) continue;
        let j = 0; // the flag letter: first char, or (grouped) the first of t.short after other letters
        if (t.group) { while (j < word.length && /[A-Za-z]/.test(word[j]) && !t.short.includes(word[j])) j += 1; }
        if (j >= word.length || !t.short.includes(word[j])) continue;
        if (j === word.length - 1 && t.spaced) v = valueAt(line, w0 + word.length);
        else if (j < word.length - 1 && t.attached) v = valueAt(line, w0 + j + 1);
        if (v) break;
      }
    }
    // `sudo` is a command word only at the line start or after `(`, `)`, a backtick, `;`, `&&` or `|` (`curl --data sudo -u K` hides K).
function sudoUser(line, idx) {
  const from = Math.max(0, idx - 64); const pre = line.slice(from, idx);
  return (from === 0 ? /(?:^|[(`;|)]|&&)\s*sudo\s*$/ : /[(`;|)]\s*sudo\s*$|&&\s*sudo\s*$/).test(pre);
}
// `sudo -u www-data id` after a curl names the user to run as, not a secret: skipped only for -u and only when the
    // value holds no `:` (`sudo -u deploy:pw` still hides). Anything else errs on hiding.
    if (v && word[0] === 'u' && sudoUser(line, m.index) && !line.slice(v[0], v[1]).includes(':')) v = null;
    if (v) r.push(v);
  }
}
// Secrets passed in the environment of a command line: MYSQL_PWD=x, REDISCLI_AUTH=x (PGPASSWORD is rule 1 already).
const ENVSECRET = /(?<![A-Za-z0-9_])(?:MYSQL_PWD|REDISCLI_AUTH)=(\S{1,4096})/g;
const BEARER = /\bBearer\s{1,16}(\S{16,})/g; // the whole word (a value cut by an 8 MB piece keeps no tail)
const JWT = /(?<![A-Za-z0-9_-])eyJ[A-Za-z0-9_-]{1,4096}\.eyJ[A-Za-z0-9_-]{1,4096}(?:\.[A-Za-z0-9_-]{1,4096})?/g;
// N5b: a token may follow `_` or `-` (x_ghp_…, origin-ghp_…, deploy-ghp_… in a job key or log name).
const TOKENS = new RegExp([
  '(?<![A-Za-z0-9])(?:gh[pousr]_[A-Za-z0-9]{20,255}', 'github_pat_[A-Za-z0-9_]{20,255}', 'glpat-[A-Za-z0-9_-]{16,255}',
  'npm_[A-Za-z0-9]{20,255}', 'xox[abprs]-[A-Za-z0-9-]{10,255}', 'sk-[A-Za-z0-9_-]{20,255}', 'AKIA[0-9A-Z]{16})',
].join('|'), 'g');
const BEGIN = /-----BEGIN [A-Z ]{0,64}PRIVATE KEY-----/; const END = /-----END [A-Z ]{0,64}PRIVATE KEY-----/;
// Rule 6 alone on one cleaned line: the ranges of a private key block, st.inKey carried from line to line.
function keyRanges(line, st) {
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
  return r;
}
// The character ranges of one cleaned line that are hidden. st.inKey carries rule 6 from line to line.
export function hiddenRanges(line, st) {
  const wasInKey = st.inKey;
  const r = st.skipKey ? [] : keyRanges(line, st); // skipKey: rule 6 is done apart (filterPiece)
  if (wasInKey && st.inKey) return r; // a line inside a key block is hidden whole
  // The value to the end of the line; `true` marks a range that runs on into the next piece of a split line.
  toolFlagRanges(line, r, st);
  for (const m of line.matchAll(ENVSECRET)) r.push([m.index + m[0].length - m[1].length, m.index + m[0].length]);
  for (const re of [KEYVAL, KEYWS, FLAG]) { const kv = re.exec(line); if (kv) r.push([kv.index + kv[0].length, line.length, true]); }
  urlRanges(line, r);
  for (const m of line.matchAll(BEARER)) r.push([m.index + m[0].length - m[1].length, m.index + m[0].length]);
  for (const re of [JWT, TOKENS]) for (const m of line.matchAll(re)) r.push([m.index, m.index + m[0].length]);
  // B7: an empty "runs on" range is kept: a piece that ends right after `API_KEY=` still hides the next piece.
  return r.filter(([a, b, on]) => b > a || on);
}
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
// One piece of a line that may go on in the next piece (the download cuts lines over 8 MB). As the tail route reads
// back, a piece is filtered together with the last 400 characters of the piece before it (st.prev) and only its own
// part is shown, so a key, `Bearer` or a flag before the cut still hides a value after it, and a token cut in two is
// seen whole (N2, round 5). st.rest: a value hidden to the end of the line is still running (A13); st.carry: tools
// seen earlier on the line (N6). Rule 6 (private key blocks) runs on the piece alone, keeping st.inKey.
const PREV = 400;
export function filterPiece(text, st, endsLine) {
  const c = cleanLine(endsLine ? text.replace(/\r$/, '') : text); let out;
  const prev = st.prev ?? '';
  if (st.rest) out = c ? '[hidden]' : '';
  else {
    const scan = { inKey: false, skipKey: true, tools: st.carry ?? null, toolsFound: null };
    const ranges = hiddenRanges(prev + c, scan).map(([x, y, on]) => [x - prev.length, y - prev.length, on]).filter(([x, y, on]) => y > 0 || (on && y >= 0));
    if (!endsLine && scan.toolsFound) st.carry = new Set([...(st.carry ?? []), ...scan.toolsFound]);
    ranges.push(...keyRanges(c, st));
    if (endsLine || ranges.some((x) => x[2]) || /\s/.test(c.slice(-1))) {
      out = render(c, ranges);
      if (!endsLine && ranges.some((x) => x[2])) st.rest = true;
    } else out = '[hidden]'; // no word boundary to cut at: the piece is hidden whole
  }
  st.prev = endsLine ? '' : (prev + c).slice(-PREV);
  if (endsLine) { st.rest = false; st.carry = null; }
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
  for (const re of [ENVSECRET, BEARER, FLAG_VALUE]) for (const m of joined.matchAll(re)) jr.push([m.index + m[0].length - m[1].length, m.index + m[0].length]);
  return args.map((a, i) => {
    if (i > 0 && SECRET_FLAG.test(args[i - 1])) return '[hidden]';
    const s = starts[i]; const e = s + a.length;
    const ranges = jr.filter(([x, y]) => y > s && x < e).map(([x, y]) => [Math.max(0, x - s), Math.min(a.length, y - s)]);
    ranges.push(...hiddenRanges(a, { inKey: false }));
    const k = SECRET_KEY_ARG.exec(a); if (k) ranges.push([k[1].length, a.length]);
    return render(a, ranges);
  });
}

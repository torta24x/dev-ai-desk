// The CI log line filter (T-0112, plan section 7), one module for every path that shows CI text: the server's tail
// and download (src/ciapi.mjs), the record fields (src/ci.mjs) and the ci-run wrapper (bin/ci-run.mjs).
// cleanLine strips ANSI and control bytes (tab and newline stay); hiddenRanges finds the six secret rules on one
// cleaned line; render shows each hidden run once as [hidden]. Pure: no file system, no clock.
const ANSI = /\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\)|[@-Z\\-_])/g;
const CONTROL = /[\x00-\x08\x0b-\x1f\x7f-\x9f]/g; // tab and newline stay
export const cleanLine = (s) => s.replace(ANSI, '').replace(CONTROL, '');
// Rule 1 also takes a quoted key ({"token":"x"}, {"password": "x"}) and a command-line flag (--password x).
const KEYVAL = /(password|passwd|secret|token|api[_-]?key|authorization|cookie)["']?\s*[=:]\s*/i;
const FLAG = /(?:^|\s)--?(?:password|passwd|secret|token|api[_-]?key)\s+/i;
// Rule 2: an empty user (https://:tok@h/) and a password holding @ or / (up to the last @ of the run) are credentials too.
const URLCRED = /:\/\/([^\s/@:]*):(\S*)@/g;
const BEARER = /\bBearer\s+(\S{16,})/g;
const JWT = /eyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)?/g;
const TOKENS = /gh[pousr]_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}/g;
const BEGIN = /-----BEGIN [A-Z ]*PRIVATE KEY-----/; const END = /-----END [A-Z ]*PRIVATE KEY-----/;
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
  for (const re of [KEYVAL, FLAG]) { const kv = re.exec(line); if (kv) r.push([kv.index + kv[0].length, line.length, true]); }
  for (const m of line.matchAll(URLCRED)) { const u = m.index + 3; r.push([u, u + m[1].length], [u + m[1].length + 1, u + m[1].length + 1 + m[2].length]); }
  for (const m of line.matchAll(BEARER)) r.push([m.index + m[0].length - m[1].length, m.index + m[0].length]);
  for (const re of [JWT, TOKENS]) for (const m of line.matchAll(re)) r.push([m.index, m.index + m[0].length]);
  return r.filter(([a, b]) => b > a);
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
    if (endsLine || ranges.some((x) => x[2]) || /\s/.test(c.slice(-1))) { out = render(c, ranges); if (!endsLine && ranges.some((x) => x[2])) st.rest = true; }
    else { out = '[hidden]'; st.lead = true; } // no word boundary to cut at: the piece is hidden whole
  }
  if (endsLine) { st.rest = false; st.lead = false; }
  return out;
}
// Free text of a record (names, command, note, why) goes through the same filter as log lines (A9).
export const redactText = (v) => (typeof v === 'string' ? filterLine(v, { inKey: false }) : v);
const scrub = redactText;
export function scrubRecord(r) {
  for (const k of ['name', 'command', 'note', 'cwd']) r[k] = scrub(r[k]);
  if (r.starter) for (const k of ['agent', 'user', 'session']) r.starter[k] = scrub(r.starter[k]);
  for (const j of r.jobs ?? []) {
    for (const k of ['name', 'group', 'why', 'note']) j[k] = scrub(j[k]);
    for (const st of j.steps ?? []) { st.name = scrub(st.name); st.why = scrub(st.why); }
  }
  return r;
}

// Delta 2026-12-22 (T-0208): GET /api/branches/events: what happened on one branch, for the graph in the left window.
// Read only and on demand: git log by full sha, the two reflogs of the branch as files, and one `gh run list` kept for a
// minute. The facts of the row (folder, tip, pull request, live commit) come from branches.eventSource(id).
//
// The order is the order of the branch's own line of commits, never the clock: each other event carries `after`, the
// commit it hangs on, and time only orders what hangs on the same one. A time that is not known is left out.
import { statSync } from 'node:fs';
import { join } from 'node:path';
import * as rd from './branch-read.mjs';
import { readRange } from './ci-files.mjs';
import { branchPrefixes, ciOf, cleanText, refName } from './branch-stages.mjs';
import { forViewer } from './branches-api.mjs';
import { RUN_KEY, fullRuns, parseJobs } from './branch-runs.mjs'; // Delta 2026-12-24 (T-0235): the runs of the branch, and GET /api/branches/run: one of them with its reds

export const EVENTS_PATH = '/api/branches/events', RUN_PATH = '/api/branches/run';
const MIN = 60_000, GIT_MS = 5000, GH_MS = 5000, LOG_BYTES = 256 * 1024;
const MAX_EVENTS = 200, MAX_SIDE = 90, MAX_TRUNK = 100, MAX_WALK = 3000, MAX_LINE = 20_000, MAX_KEPT = 60;
const RUNS_KEPT_MS = MIN, GUEST_RUNS_MS = 10 * MIN, GH_PER_MIN = 6;
const SLUG = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,59}\/[A-Za-z0-9._-]{1,60}$/, BRANCH = /^[A-Za-z0-9_][A-Za-z0-9._/@#+=-]{0,199}$/;
const ZERO = '0'.repeat(40), RUN_FIELDS = 'databaseId,workflowName,conclusion,status,url,createdAt,startedAt,updatedAt,headSha,event';
const safeRef = (v) => typeof v === 'string' && v !== '' && !/[\0-\x1f]/.test(v) && !v.split('/').includes('..');
const RANK = ['push', 'pr', 'ci', 'pull', 'rebase', 'merge', 'deploy'];
const s8 = (sha) => String(sha).slice(0, 8);
const plural = (n) => `${n} commit${n === 1 ? '' : 's'}`;
const msOf = (v) => { const n = typeof v === 'number' ? v : Date.parse(v ?? ''); return Number.isFinite(n) ? n : null; };
const timed = (e, at) => (Number.isFinite(at) && at > 0 ? { ...e, at } : e);

// ---- the reflog of one ref, from its file: [{ from, to, at, msg }], oldest first; cut = older lines were not read ----
export function parseReflog(text) {
  const out = [];
  for (const line of text.split('\n')) {
    const tab = line.indexOf('\t'), m = /^([0-9a-f]{40}) ([0-9a-f]{40}) .*> (\d+) [+-]\d{4}$/.exec(tab < 0 ? line : line.slice(0, tab));
    if (m) out.push({ from: m[1], to: m[2], at: Number(m[3]) * 1000, msg: tab < 0 ? '' : line.slice(tab + 1) });
  }
  return out;
}
export function readReflog(common, ref) {
  if (!common || !safeRef(ref)) return { lines: [], ok: false, missing: true, cut: false };
  const path = join(common, 'logs', ref);
  try {
    const { size } = statSync(path), start = Math.max(0, size - LOG_BYTES), text = readRange(path, start, size).toString('utf8');
    return { lines: parseReflog(start ? text.slice(text.indexOf('\n') + 1) : text), ok: true, missing: false, cut: start > 0 };
  } catch (e) { const missing = e.code === 'ENOENT' || e.code === 'ENOTDIR'; return { lines: [], ok: false, missing, cut: false }; }
}
const FF = /^(?:merge (.+)|pull\b.*): Fast-forward$/, REBASED = /^(?:rebase|pull)\b.*(?:finished:|\(finish\):)/, MADE = /^(?:commit|cherry-pick|am|revert)\b|^merge .+: Merge made/;
// Where the branch began: the first line of its reflog. again: it was only made again from its own remote copy, so it began before.
function birthOf(log, pushes, branch, remote) {
  const born = !log.cut && log.lines[0]?.from === ZERO ? log.lines[0] : null;
  const bornFrom = /^branch: Created from (?:refs\/(?:heads|remotes)\/)?(.+)$/.exec(born?.msg ?? '')?.[1] ?? null;
  return { born, bornFrom, again: Boolean(born && (refName(bornFrom, remote) === branch || pushes.some((x) => x.at < born.at))) };
}
const pushesOf = (far) => far.lines.filter((x) => x.msg === 'update by push' && x.to !== ZERO);
// Delta 2026-12-25 (T-0246): the commit a branch was cut at, or null when its reflogs do not prove one. Only "Created from" is a cut: a fetch into the
// branch is none. Made again from its own copy, of any remote, or after its remote copy was seen here: its work is older than this birth.
function cutAt({ born, bornFrom, again }, far, branch) {
  if (!born || again || bornFrom === null || bornFrom === branch || bornFrom.endsWith(`/${branch}`) || far.cut) return null;
  return far.lines.some((x) => x.to !== ZERO && (x.at < born.at || (x.at === born.at && x.msg !== 'update by push'))) ? null : born.to;
}
// What the reflogs say of a branch at `tip`, from files alone. fresh: it stands where it was cut and never moved, so no commit is its own.
// work: its last own commit, when it was only moved forward since. cut: see cutAt. Without a reflog none is known.
export function lifeOf(common, branch, tip, remote = null) {
  const log = readReflog(common, `refs/heads/${branch}`), out = { fresh: false, work: null, cut: null }; if (!log.lines.length) return out;
  const far = remote ? readReflog(common, `refs/remotes/${remote}/${branch}`) : { lines: [], cut: false }, birth = birthOf(log, pushesOf(far), branch, remote);
  out.cut = cutAt(birth, far, branch);
  const i = log.lines.findLastIndex((x) => MADE.test(x.msg));
  if (i >= 0) return { ...out, work: i < log.lines.length - 1 && log.lines.at(-1).to === tip && log.lines.slice(i + 1).every((x) => x.from === x.to || FF.test(x.msg)) ? log.lines[i].to : null };
  if (log.lines.some((x) => x.to !== tip)) return out;
  return { ...out, fresh: birth.bornFrom !== null && !birth.again };
}

// ---- one line of commits by first parents, newest first ----
async function readLine(git, sha, max) {
  const list = [];
  for (const row of (await git(['log', '--first-parent', '-n', String(max), '--format=%H %P%x00%ct%x00%an%x00%s', sha])).split('\n')) {
    const [ids, unix, author, subject] = row.split('\0'), [id, ...parents] = ids.trim().split(' ');
    if (rd.SHA.test(id)) list.push({ sha: id, parents, at: Number(unix) * 1000, author: author ?? '', subject: subject ?? '' });
  }
  const at = new Map(list.map((x, i) => [x.sha, i]));
  return { tip: sha, list, at, has: (x) => at.has(x) };
}
// How many files each of the newest n commits of the line changed; a merge has none here.
async function filesOf(git, sha, n) {
  const files = new Map(); let id = null;
  for (const row of (await git(['log', '--first-parent', '-n', String(n), '--no-renames', '--no-ext-diff', '--no-textconv', '--shortstat', '--format=%x01%H', sha])).split('\n')) {
    if (row.startsWith('\x01')) id = row.slice(1); else { const m = /^ (\d+) files? changed/.exec(row); if (m && id) files.set(id, Number(m[1])); }
  }
  return files;
}
// The commit of `line` that brought `sha` in; null when it is not in it.
async function arrival(git, sha, line) {
  if (line.has(sha)) return sha;
  let best = null;
  for (const x of (await git(['rev-list', '--ancestry-path', line.tip, `^${sha}`])).split('\n')) if (line.has(x) && (best === null || line.at.get(x) > line.at.get(best))) best = x;
  return best;
}
// A ref that was only moved forward has no commit that tells when: the reflog does, if this machine moved it.
function movedAt(log, line, sha) {
  const hit = log.lines.find((x) => line.has(x.to) && line.at.get(x.to) <= line.at.get(sha));
  return hit && /^update by push$|^merge |^commit/.test(hit.msg) ? hit.at : null;
}
const resolve = (refs, v) => {
  if (!v) return null;
  const hit = refs.get(`refs/heads/${v}`) ?? refs.get(`refs/remotes/${v}`);
  return hit ? { sha: hit.sha, ref: hit.ref } : null;
};
const namedIn = (subject) => /^Merge pull request #\d+ from [^/\s]+\/(\S+)/.exec(subject)?.[1] ?? /^Merge (?:remote-tracking )?(?:branch|commit|tag) '([^']+)'/.exec(subject)?.[1] ?? null;
const prNumber = (subject) => Number(/^Merge pull request #(\d+)\b/.exec(subject)?.[1] ?? /\(#(\d+)\)$/.exec(subject)?.[1]) || null;

// ---- the events of one branch, from git, the reflogs and the runs that were read ----
// `ask` answers the questions about commits: from git (askGit) for the window, from what the desk has in memory for the dial.
// So both tell a pull, a push, a merge and a run by the same rules.
const askGit = (git, src, lineOf) => ({
  refs: async () => (await rd.gitRefs({ run: (f, a, o) => src.run(f, a, { ...o, timeoutMs: GIT_MS }), dir: src.dir, env: src.env }, { remote: src.remote ?? null })).refs,
  line: (sha, max) => readLine(git, sha, max), lineOf, files: (sha, n) => filesOf(git, sha, n), log: readReflog,
  count: async (to, from) => Number(await git(['rev-list', '--count', to, `^${from}`])),
  holders: async (sha) => (await git(['for-each-ref', '--contains', sha, '--format=%(refname)', 'refs/heads'])).split('\n').filter(Boolean),
  arrival: (sha, line) => arrival(git, sha, line),
  isIn: (sha, tip) => git(['merge-base', '--is-ancestor', sha, tip]).then(() => true, (e) => { if (e.code === 1) return false; throw e; }),
});
// refs = the refs of the project; get(sha) = { parents, at, subject } or undefined. Nothing here starts a child process.
export function askMemory({ refs, get, came = () => null }) {
  const logs = new Map(), lineAt = new Map(), cameTo = new Map(), under = new Map(), aboveAt = new Map(), once = (map, key, fn) => { if (!map.has(key)) map.set(key, fn()); return map.get(key); };
  const line = (tip, max) => {
    const list = [], at = new Map();
    for (let sha = tip, x = get(sha); x && list.length < max; sha = x.parents[0], x = get(sha)) { at.set(sha, list.length); list.push({ sha, parents: x.parents, at: x.at, author: '', subject: x.subject ?? '' }); }
    return { tip, list, at, has: (x) => at.has(x) };
  };
  return {
    refs: () => refs, line, lineOf: (sha) => once(lineAt, sha, () => line(sha, MAX_LINE)), files: () => new Map(), count: () => 0, holders: () => [],
    log: (common, ref) => once(logs, ref, () => readReflog(common, ref)),
    arrival: (sha, l) => (l.has(sha) ? sha : once(cameTo, l.tip, () => came(l.tip) ?? rd.arrivals(l.list.map((x) => x.sha), get)).get(sha) ?? null),
    isIn: (sha, tip) => once(under, tip, () => rd.arrivals([tip], get)).has(sha),
    // Delta 2026-12-26 (T-0297): the first-parent commits from `tip` down to (not into) `stop`'s line; only the dial can ask this.
    above: (tip, stop) => once(aboveAt, tip, () => { const set = new Set(); for (let sha = tip, x = get(sha); x && !stop.has(sha) && set.size < MAX_WALK; sha = x.parents[0], x = get(sha)) set.add(sha); return set; }),
  };
}
export async function history(src, { ask, runs, ci, helpers, unread }) {
  const { branch, remote = null, pr = null, github = null } = src, trunk = Boolean(src.trunk), tip = src.tip;
  const base = src.baseCol ?? 'main';
  const plain = (name) => refName(name, remote), endName = plain(src.base), mainName = plain(src.main), hub = github ? `https://github.com/${github}/` : null;
  const linkOk = (url) => hub && typeof url === 'string' && url.startsWith(hub) && /^[\x21-\x7e]+$/.test(url);
  let whole = true;
  const miss = (what) => { whole = false; if (what) unread.add(what); };
  // A commit this copy does not have makes git fail; that is no failed read, only less to tell.
  const read = async (fn, other) => { try { return await fn(); } catch (e) { miss(rd.whyOf(e) === 'failed' ? null : 'git'); return other; } };

  const common = rd.commonDir(src.dir);
  const refs = await read(() => ask.refs(), new Map());
  const baseAt = resolve(refs, src.base);
  const none = { tip: null, list: [], at: new Map(), has: () => false };
  const empty = { ...none }, walk = rd.SHA.test(tip ?? '') ? await read(() => ask.line(tip, trunk ? MAX_TRUNK + 1 : MAX_WALK), empty) : empty;
  const baseLine = baseAt ? await read(() => ask.lineOf(baseAt.sha), none) : none;

  const here = refs.has(`refs/heads/${branch}`), log = ask.log(common, `refs/heads/${branch}`);
  const far = remote ? ask.log(common, `refs/remotes/${remote}/${branch}`) : { lines: [], ok: true, missing: false, cut: false };
  if ((here && !log.ok) || (!log.ok && !log.missing) || (!far.ok && !far.missing)) miss('reflog');
  if (log.cut || far.cut) whole = false;
  const pushes = pushesOf(far);

  const { born, bornFrom, again } = birthOf(log, pushes, branch, remote);
  const start = born && !again ? born.to : null;

  // The own line: down to the base's line, to the commit it was made at, or else to the nearest tip of another branch.
  const tips = new Map(), note = (sha, name) => { if (name && name !== branch && !helpers.some((h) => name.startsWith(h))) tips.set(sha, [...(tips.get(sha) ?? []), name]); };
  for (const x of refs.values()) note(x.sha, x.ref.startsWith('refs/heads/') ? x.ref.slice(11) : x.ref.slice(`refs/remotes/${remote}/`.length));
  for (const x of baseLine.list) if (x.parents[1] && x.parents[1] !== tip) note(x.parents[1], /^Merge pull request/.test(x.subject) ? namedIn(x.subject) : null);
  let cutSha = null, own = [];
  if (trunk) own = walk.list.slice(0, MAX_TRUNK);
  else if (baseLine.has(tip)) { // nothing of its own, or the base was moved forward to it: then only its reflog can tell its commits
    let from = start && baseLine.has(start) && walk.has(start) ? start : null;
    if (from) for (const x of log.lines) if (!MADE.test(x.msg) && baseLine.has(x.to) && walk.has(x.to)) from = x.to;
    cutSha = from ?? tip; own = walk.list.slice(0, walk.at.get(cutSha) ?? 0);
  } else {
    const byBirth = start && start !== tip && walk.has(start);
    const end = walk.list.findIndex((x) => baseLine.has(x.sha) || (x.sha !== tip && (byBirth ? x.sha === start : tips.has(x.sha))));
    own = end < 0 ? walk.list : walk.list.slice(0, end); cutSha = walk.list[end]?.sha ?? null;
  }
  if (walk.list.length > own.length ? trunk : walk.list.at(-1)?.parents.length) whole = false; // more than was read
  own = own.toReversed();
  const ownAt = new Map(own.map((x, i) => [x.sha, i])), last = own.at(-1)?.sha ?? cutSha;

  // ---- the points of the line ----
  const lane = trunk ? 'base' : 'branch', files = own.length ? await read(() => ask.files(tip, Math.min(own.length, MAX_EVENTS)), new Map()) : new Map();
  const mergedName = (x) => plain(/^merge (.+?): Merge made/.exec(log.lines.find((y) => y.to === x.sha)?.msg ?? '')?.[1] ?? namedIn(x.subject) ?? tips.get(x.parents[1])?.[0] ?? null) ?? 'another branch';
  let points = own.map((x) => {
    const e = timed({ kind: 'commit', note: '', lane, sha: x.sha, subject: cleanText(x.subject, 160), author: cleanText(x.author, 60), ...(files.has(x.sha) ? { files: files.get(x.sha) } : {}) }, x.at);
    const n = trunk && github ? prNumber(x.subject) : null;
    if (n) return { ...e, kind: 'merge', note: `PR #${n}`, pr: { number: n, url: `${hub}pull/${n}` } };
    if (x.parents.length < 2) return e;
    if (trunk) return { ...e, kind: 'merge', note: `merged ${cleanText(mergedName(x), 100)} in`, from: x.parents[1] };
    return baseLine.has(x.parents[1]) ? { ...e, kind: 'pull', note: `${base} merged in`, from: x.parents[1] } : { ...e, kind: 'merge', note: `merged ${cleanText(mergedName(x), 100)} in`, from: x.parents[1] };
  });
  const inGroup = new Map(), pointOf = (sha) => inGroup.get(sha) ?? sha;
  const group = (from, to, e) => { // points [from, to] become one, named by the newest
    const sha = points[to].sha; for (const p of points.slice(from, to + 1)) { inGroup.set(p.sha, sha); for (const [k, v] of inGroup) if (v === p.sha) inGroup.set(k, sha); }
    points.splice(from, to - from + 1, { ...timed({ kind: 'commit', note: '', lane, sha }, points[to].at), ...e });
  };
  const placeOf = (i) => { for (let j = i; j >= 0; j--) if (ownAt.has(log.lines[j].to)) return log.lines[j].to; return cutSha ?? own[0]?.sha ?? null; };
  const side = [];
  for (const [i, x] of trunk ? [] : log.lines.entries()) {
    const ff = FF.exec(x.msg), move = { from: x.from, to: x.to };
    if (ff && baseLine.has(x.to) && x.from !== ZERO) side.push(timed({ kind: 'pull', note: `fast-forward to ${base} ${s8(x.to)}`, lane, ...move, after: placeOf(i) }, x.at));
    else if (ff?.[1] && ownAt.has(x.to) && plain(ff[1]) !== branch) {
      const to = points.findIndex((p) => p.sha === pointOf(x.to)), old = points.findIndex((p) => p.sha === pointOf(x.from));
      if (to < 0 || old >= to) continue;
      const n = await read(() => ask.count(x.to, x.from), 0) || to - old;
      group(old + 1, to, timed({ count: n, note: `fast-forward, ${plural(n)} of ${cleanText(plain(ff[1]), 80)}`, ...move }, x.at));
    } else if (REBASED.test(x.msg) && x.from !== x.to) {
      const onto = / onto ([0-9a-f]{40})/.exec(x.msg)?.[1] ?? (x.to === log.lines.findLast((y) => REBASED.test(y.msg)).to ? cutSha : null);
      side.push(timed({ kind: 'rebase', note: onto ? `rebased onto ${baseLine.has(onto) ? `${base} ` : ''}${s8(onto)}` : 'rebased', lane, ...move, after: placeOf(i) }, x.at));
    }
  }
  // An open graph starts at the cut; the page draws the ring where the base's line is left.
  let cut = null;
  // Delta 2026-12-26 (T-0297): where the branch was pulled from, for the ring on the dial. No git call is made here.
  const names = tips.get(cutSha) ?? [], told = bornFrom ? plain(bornFrom) : null, stands = (n) => Boolean(n) && refs.has(`refs/heads/${n}`);
  const pick = names.includes(told) ? told : names[0], ontoSha = / onto ([0-9a-f]{40})/.exec(log.lines.findLast((y) => REBASED.test(y.msg))?.msg ?? '')?.[1] ?? null;
  // The birth proves the cut only while the branch was not moved elsewhere since: a reset, a "Reset to", a fast-forward of another branch or a rebase that lands outside the base line cancels it.
  const ontoOf = (msg) => / onto ([0-9a-f]{40})/.exec(msg)?.[1] ?? null;
  const moved = log.lines.slice(1).some((x) => (FF.test(x.msg) ? Boolean(FF.exec(x.msg)[1]) && plain(FF.exec(x.msg)[1]) !== branch && !baseLine.has(x.to) : /^reset\b|^branch: Reset to/.test(x.msg) ? !baseLine.has(x.to) : REBASED.test(x.msg) && x.from !== x.to && !baseLine.has(ontoOf(x.msg))));
  const viaBirth = cutSha !== null && cutSha === start && !moved, proven = cutSha !== null && (viaBirth || cutSha === ontoSha);
  // Two branches that guess each other (neither reflog proves the cut) name no one: a candidate that was born at this cut and names this branch, or names no branch, is skipped.
  const mutual = (n) => { if (proven && n === told) return false; const b = birthOf(ask.log(common, `refs/heads/${n}`), [], n, remote); if (!b.born || b.born.to !== cutSha) return false; const t = b.bornFrom ? plain(b.bornFrom) : null; return t === branch || (!proven && !stands(t)); };
  const cands = names.filter((n) => !mutual(n)), pick2 = cands.includes(told) ? told : cands[0];
  const nameOf = (ref) => (ref.startsWith('refs/heads/') ? ref.slice(11) : ref.slice(`refs/remotes/${remote}/`.length));
  const taken = () => Boolean(own[0] && ask.above) && [...refs.values()].some((r) => { const n = nameOf(r.ref); if (n === branch || n === endName || helpers.some((h) => n.startsWith(h))) return false; const s = ask.above(r.sha, baseLine); return s.has(own[0].sha) && (r.sha === tip || !s.has(tip)); });
  const from1 = (name, sure) => (name === endName ? { branch: base, sure, base: true } : { branch: cleanText(name, 200), sure, base: false }), dark = { branch: null, sure: 'unknown', base: false };
  const originOf = () => {
    if (trunk || cutSha === null) return trunk ? null : dark;
    if (start === tip && !baseLine.has(tip)) { const at = tips.get(tip) ?? []; return at.includes(told) || stands(told) ? from1(told, 'exact') : at[0] ? from1(at[0], 'guessed') : dark; }
    if (baseLine.has(cutSha)) { // exact when the birth or the rebase names the base; a birth that names a live branch that stands on the base line now (it was merged in) is a guess
      if (cutSha === ontoSha || (viaBirth && (!stands(told) || told === endName || told === mainName))) return { branch: base, sure: 'exact', base: true };
      return viaBirth || !taken() ? { branch: base, sure: 'guessed', base: true } : dark;
    }
    if (cands.length) return from1(pick2, proven && pick2 === told ? 'exact' : 'guessed');
    if (viaBirth && stands(told)) return from1(told, 'exact');
    return dark;
  };
  const origin = originOf();
  if (!trunk && cutSha) {
    let from = baseLine.has(cutSha) ? base : pick ?? (cutSha === start && refs.size && bornFrom && refs.has(`refs/heads/${bornFrom}`) ? bornFrom : null);
    if (!from) { // the branch that stood on this commit, by its own reflog
      const names = (await read(() => ask.holders(cutSha), [])).filter((x) => x !== `refs/heads/${branch}` && !helpers.some((h) => x.slice(11).startsWith(h)));
      const stood = names.slice(0, 500).map((ref) => ({ ref, at: ask.log(common, ref).lines.find((x) => x.to === cutSha && x.from !== ZERO)?.at })).filter((x) => x.at).sort((a, b) => a.at - b.at)[0];
      from = stood ? stood.ref.slice(11) : null;
    }
    cut = timed({ kind: 'cut', note: `cut from ${cleanText(from ?? 'another branch', 100)}`, lane: 'base', sha: cutSha }, cutSha === start ? born.at : null); // a rebase moves the cut, not the birth
  }

  // ---- what hangs on them ----
  const anchor = (sha) => (ownAt.has(sha) ? pointOf(sha) : sha === cutSha || !own.length ? cutSha : null);
  const rebases = side.filter((x) => x.kind === 'rebase'); let before = cutSha ?? points[0]?.sha ?? null;
  const pushedAt = [];
  for (const x of pushes) {
    const on = anchor(x.to) ?? (baseLine.has(x.to) && !trunk ? cutSha : null), i = on ? -1 : log.lines.findLastIndex((y) => y.to === x.to);
    if (trunk && !on) continue; // older than what is shown
    const after = on ?? pointOf(i >= 0 ? placeOf(i) : before), n = ownAt.has(x.to) && (ownAt.has(x.from) || x.from === cutSha) ? ownAt.get(x.to) - (ownAt.get(x.from) ?? -1) : null;
    const old = on ? '' : rebases.some((r) => r.at >= x.at) ? 'before rebase, ' : 'not on the line now, ';
    side.push(timed({ kind: 'push', note: `${old}seen on this machine`, lane, ...(x.from === ZERO ? {} : { from: x.from }), to: x.to, ...(n > 0 ? { count: n } : {}), after }, x.at));
    pushedAt.push({ to: x.to, at: x.at, after }); before = after;
  }
  const headAt = anchor(pr?.head) ?? pointOf(last);
  if (pr && !trunk) {
    const at = msOf(pr.createdAt), then = at === null ? null : pushedAt.findLast((x) => x.at <= at + MIN)?.after ?? points.findLast((x) => x.at <= at)?.sha ?? cutSha;
    const end = pr.state === 'closed' ? ', closed and not merged' : pr.state === 'merged' && ![endName, mainName].includes(pr.base) ? ', merged there' : pr.draft ? ', draft' : '';
    side.push(timed({ kind: 'pr', note: `PR #${pr.number} into ${cleanText(pr.base, 100)}${end}`, lane, after: then ?? headAt, result: pr.state,
      pr: { number: pr.number, ...(linkOk(pr.url) ? { url: pr.url } : {}), title: cleanText(pr.title, 120) } }, at));
  }
  const mine = new Set([...ownAt.keys(), ...pushes.map((x) => x.to), pr?.head, own.length ? tip : null].filter(Boolean));
  for (const x of runs ?? []) {
    if (!x || !mine.has(x.headSha) || (Array.isArray(ci) && ci.length && !ci.includes(x.workflowName))) continue; // a fork's, or an older branch of this name
    const name = cleanText(x.workflowName, 60) || 'CI', up = (v) => String(v ?? '').toUpperCase(), ended = x.status === 'completed';
    const r = ciOf([{ status: up(x.status), conclusion: up(x.conclusion), workflowRun: { workflow: { name } } }], [name]).s;
    const after = anchor(x.headSha) ?? pushedAt.findLast((y) => y.to === x.headSha)?.after ?? headAt;
    if (r === 'skipped' || (trunk && !ownAt.has(x.headSha))) continue;
    const from = msOf(x.startedAt) ?? msOf(x.createdAt), to = msOf(x.updatedAt);
    side.push(timed({ kind: 'ci', note: `${name} ${r}`, lane, sha: x.headSha, result: r, after, run: { name, result: r, ...(linkOk(x.url) ? { url: x.url } : {}), ...(ended && to >= from ? { ms: to - from } : {}) } }, ended ? to : from));
  }

  // ---- into the base, to the server ----
  const onto = [];
  if (!trunk) {
    const isBase = pr?.state === 'merged' && (pr.base === endName);
    let reached = false;
    if (isBase) {
      const x = baseLine.list[baseLine.at.get(pr.mergeOid)], how = !x ? null : x.parents.length > 1 ? 'merge' : own.length > 1 && x.subject === own.at(-1).subject ? 'rebase' : 'squash';
      onto.push(timed({ kind: 'merge', note: `PR #${pr.number}${how === 'squash' ? ' squash' : how === 'rebase' ? ' rebased' : ''} into ${base}`, lane: 'base', ...(rd.SHA.test(pr.mergeOid ?? '') ? { sha: pr.mergeOid } : {}), ...(how ? { how } : {}), after: headAt }, msOf(pr.mergedAt) ?? x?.at));
      reached = pr.head === tip;
    }
    for (const x of own.length ? baseLine.list.toReversed() : []) {
      const p = x.parents.slice(1).find((y) => ownAt.has(y)); if (!p || (isBase && x.sha === pr.mergeOid)) continue;
      const n = github && /^Merge pull request/.test(x.subject) ? prNumber(x.subject) : null;
      onto.push(timed({ kind: 'merge', note: n ? `PR #${n} into ${base}` : `merged into ${base}`, lane: 'base', sha: x.sha, how: 'merge', after: pointOf(p) }, x.at));
      reached ||= p === tip;
    }
    if (own.length && !reached) {
      if (baseLine.has(tip)) onto.push(timed({ kind: 'merge', note: `fast-forward of ${base}`, lane: 'base', sha: tip, how: 'fast-forward', after: pointOf(tip) }, movedAt(ask.log(common, baseAt.ref), baseLine, tip)));
      else if (baseLine.tip) {
        const x = baseLine.list[baseLine.at.get(await read(() => ask.arrival(tip, baseLine), null))];
        if (x) onto.push(timed({ kind: 'merge', note: `came into ${base} with ${cleanText(namedIn(x.subject) ?? 'another merge', 100)}`, lane: 'base', sha: x.sha, how: 'other', after: pointOf(tip) }, x.at));
      }
    }
    onto.sort((a, b) => (baseLine.at.get(b.sha) ?? -1) - (baseLine.at.get(a.sha) ?? -1));
  }
  const landed = trunk ? null : onto.at(-1), goal = trunk ? null : landed?.sha ?? (own.length ? tip : null);
  const ends = [];
  const { live } = src;
  if (rd.SHA.test(live ?? '') && (goal || (trunk && ownAt.has(live)))) {
    const inIt = trunk || goal === live || await read(() => ask.isIn(goal, live), false);
    if (inIt) ends.push(timed({ kind: 'deploy', note: `${cleanText(src.liveFrom ?? 'the live copy', 40)} runs ${s8(live)}`, lane: 'base', sha: live, after: goal ?? live }, src.firstLiveAt));
  }

  // ---- one list: at most 200, the newest stay ----
  const small = side.filter((x) => x.kind === 'push' || x.kind === 'ci').sort((a, b) => (a.at ?? 0) - (b.at ?? 0)), drop = new Set(small.slice(0, Math.max(0, small.length - MAX_SIDE)));
  const kept = side.filter((x) => !drop.has(x)), room = MAX_EVENTS - 1 - Math.min(kept.length + onto.length + ends.length, MAX_EVENTS - 50);
  if (drop.size) whole = false;
  if (points.length > room) { const n = points.slice(0, points.length - room + 1).reduce((m, x) => m + (x.count ?? 1), 0); group(0, points.length - room, { count: n, note: `${n} older commits` }); whole = false; }
  const hang = new Map();
  for (const e of [...kept, ...onto]) { e.after = pointOf(e.after); hang.set(e.after, [...(hang.get(e.after) ?? []), e]); }
  const events = [], order = (a, b) => (Number.isFinite(a.at) && Number.isFinite(b.at) ? a.at - b.at : 0) || RANK.indexOf(a.kind) - RANK.indexOf(b.kind);
  const put = (e) => { events.push(e); for (const x of (hang.get(e.sha) ?? []).sort(order)) { events.push(x); if (x === landed) events.push(...ends.sort(order)); } hang.delete(e.sha); };
  if (cut) put(cut);
  for (const p of points) put(p);
  for (const list of hang.values()) for (const x of list.sort(order)) { if (!x.after) delete x.after; events.push(x); if (x === landed) events.push(...ends.sort(order)); } // the commits are not in this copy
  if (!landed) events.push(...ends.sort(order));
  if (!walk.list.length) whole = false;
  return { base, origin, events: events.slice(-MAX_EVENTS), whole: whole && events.length <= MAX_EVENTS, mine: trunk ? new Set(ownAt.keys()) : mine }; // mine: the commits whose runs count for the branch
}

// The points of one branch for the dial: { git: [[kind, at, x]], more }. at = seconds, or null; x = the result of a run or
// the number of a pull request, else left out. A completed branch keeps only its few points. The cut stays first; `more` = the older ones left out.
const MAX_TRAIL = 60, FEW = new Set(['cut', 'pr', 'merge', 'deploy']);
export function trailOf(events, completed) {
  const lastRun = events.findLast((e) => e.kind === 'ci'), weight = (list) => list.reduce((n, e) => n + (e.count && e.kind === 'commit' ? e.count : 1), 0);
  const all = completed ? events.filter((e) => FEW.has(e.kind) || e === lastRun) : events;
  const cut = all[0]?.kind === 'cut' ? [all[0]] : [], keep = [...cut, ...all.slice(cut.length).slice(-(MAX_TRAIL - cut.length))];
  const x = (e) => (e.kind === 'ci' ? [e.result] : e.kind === 'pr' ? [e.pr.number] : []);
  return { git: keep.map((e) => [e.kind, Number.isFinite(e.at) ? Math.floor(e.at / 1000) : null, ...x(e)]), more: weight(events) - weight(keep) };
}
// The last runs of a project for all its branches: 100 of each name in `names`, one call each (T-0235: the mixed list reaches back only days);
// without names the last 100 of all. miss(e, name) = that one could not be read, the others stand.
const WORKFLOW = /^[A-Za-z0-9_.][A-Za-z0-9 _.()&/-]{0,99}$/;
export async function projectRuns({ run, dir, env, gh, github, names = [], miss = () => {} }) {
  if (!SLUG.test(github)) return null;
  const one = async (more) => { const got = JSON.parse(await run(gh, ['run', 'list', '-R', github, ...more, '--limit', '100', '--json', `${RUN_FIELDS},attempt,headBranch`], { cwd: dir, env, timeoutMs: 2 * GH_MS })); return Array.isArray(got) ? got.filter((x) => rd.SHA.test(x?.headSha ?? '')).slice(0, 100) : null; };
  if (!names.length || !names.every((x) => WORKFLOW.test(x))) return one([]);
  const lists = [], bad = [];
  for (const name of names) try { const got = await one(['--workflow', name]); if (got) lists.push(got); else bad.push([null, name]); } catch (e) { bad.push([e, name]); }
  if (!lists.length) { const e = bad.find((x) => x[0])?.[0]; if (e) throw e; return null; }
  for (const [e, name] of bad) miss(e, name);
  return lists.flat();
}

// source(id) = branches.eventSource. `run`, `env`, `gh` and `now` come with it when the desk's reader has its own.
export function openBranchEvents({ branches, config = {}, home = process.env.HOME, env = process.env, run = rd.makeRun(), now = Date.now } = {}) {
  const c = config.branches ?? {}, { helpers } = branchPrefixes(c);
  const lines = new Map(), runsOf = new Map(), asking = new Map(), kept = new Map(), busy = new Map(); let asked = [];
  const trim = (map) => { while (map.size > MAX_KEPT) map.delete(map.keys().next().value); };
  const toolsOf = (src) => {
    const kidEnv = src.env ?? rd.childEnv(env, home), name = typeof c.gh === 'string' && c.gh && !c.gh.startsWith('-') ? c.gh : 'gh';
    return { run: src.run ?? run, env: kidEnv, gh: src.gh ?? rd.findGh(name, { env: kidEnv, home }), clock: src.now ?? now };
  };
  // What a guest may see of the runs an owner's ask has read: nothing past ten minutes.
  const guestRuns = (key, t) => { const had = runsOf.get(key); return had && t - had.at <= GUEST_RUNS_MS ? had : null; };
  // CI runs of the branch: null = not read. One call at a time per project, at most 6 a minute for the desk; a guest starts none.
  async function readRuns(src, tools, mayAsk) {
    const key = `${src.github}\n${src.branch}`, t = tools.clock(), had = runsOf.get(key);
    if (!mayAsk) return guestRuns(key, t)?.runs ?? null;
    if (had && t - had.at < RUNS_KEPT_MS) return had.runs;
    if (!SLUG.test(src.github) || !BRANCH.test(src.branch) || src.branch.includes('..')) return null;
    const front = asking.get(src.github);
    if (front) { await front; return readRuns(src, tools, mayAsk); }
    asked = asked.filter((x) => t - x < MIN); if (asked.length >= GH_PER_MIN) return null;
    asked.push(t);
    const call = (async () => {
      let runs = null;
      try {
        const got = JSON.parse(await tools.run(tools.gh, ['run', 'list', '-R', src.github, `--branch=${src.branch}`, '--limit', '40', '--json', RUN_FIELDS], { cwd: src.dir, env: tools.env, timeoutMs: GH_MS }));
        if (Array.isArray(got)) runs = got;
      } catch (e) { console.error(`branches: ${src.name} runs: ${e instanceof SyntaxError ? 'bad answer' : rd.whyOf(e, 'gh')}`); }
      runsOf.delete(key); runsOf.set(key, { at: tools.clock(), runs }); trim(runsOf); return runs;
    })();
    asking.set(src.github, call);
    try { return await call; } finally { asking.delete(src.github); }
  }
  async function read(id, src, mayAsk) {
    const tools = toolsOf(src), repo = (Array.isArray(c.repos) ? c.repos : []).find((r) => r?.name === (src.name)), ci = src.ci ?? repo?.ci ?? null;
    const at = { ...src, run: tools.run, env: tools.env }, unread = new Set();
    const git = async (args) => String(await tools.run('git', args, { cwd: src.dir, env: tools.env, timeoutMs: GIT_MS }));
    const lineOf = async (sha) => { const key = `${src.dir}\n${sha}`; if (!lines.has(key)) { lines.set(key, readLine(git, sha, MAX_LINE)); lines.get(key).catch(() => lines.delete(key)); while (lines.size > 12) lines.delete(lines.keys().next().value); } return lines.get(key); };
    const wants = Boolean(src.github) && !(Array.isArray(ci) && !ci.length), runs = wants ? await readRuns(src, tools, mayAsk) : [];
    if (runs === null) unread.add('gh');
    const got = await history(at, { ask: askGit(git, at, lineOf), runs, ci, helpers, unread });
    return { id, base: got.base, at: tools.clock(), whole: got.whole && !unread.size, unread: [...unread], events: got.events, runs: fullRuns(branches.runSource?.(id)?.runs()) };
  }
  // The same facts within a minute give the same answer without a child process, also when a source was not read.
  async function events(id, { mayAsk = true } = {}) {
    const src = branches.eventSource?.(id); if (!src) return null;
    const { clock } = toolsOf(src), common = rd.commonDir(src.dir), t = clock(), key = `${id}\n${mayAsk}`;
    const stat = (ref) => { try { const s = statSync(join(common, 'logs', ref)); return `${s.size}:${s.mtimeMs}`; } catch { return '-'; } };
    const facts = JSON.stringify([src, branches.runSource?.(id)?.stamp ?? null, safeRef(src.branch) && [stat(`refs/heads/${src.branch}`), src.remote && stat(`refs/remotes/${src.remote}/${src.branch}`)], mayAsk ? null : guestRuns(`${src.github}\n${src.branch}`, t)?.at ?? null]);
    const had = kept.get(key); if (had?.facts === facts && t - had.at < RUNS_KEPT_MS) return had.answer;
    if (busy.has(key + facts)) return busy.get(key + facts);
    const job = read(id, src, mayAsk).then((answer) => { kept.delete(key); kept.set(key, { facts, at: t, answer }); trim(kept); return answer; }).finally(() => busy.delete(key + facts));
    busy.set(key + facts, job); return job;
  }
  // One run by its key. The names of the red jobs of a GitHub run are read on the first ask of an owner and kept.
  const jobs = new Map();
  async function run1(id, key, { mayAsk = true } = {}) {
    const find = () => { const src = branches.runSource?.(id), all = src?.runs(); return { src, hit: all && [...all.proof, ...all.ci].find((r) => r.key === key) }; };
    const { src, hit } = find(); if (!hit) return null;
    if (hit.kind !== 'ci' || hit.reds !== null || !['failed', 'stopped'].includes(hit.result) || !mayAsk || !SLUG.test(src.github ?? '')) return hit;
    const name = `${src.github} ${key}`;
    if (!jobs.has(name)) jobs.set(name, (async () => {
      if (!(await src.room())) return;
      const t = src.now(); asked = asked.filter((x) => t - x < MIN); if (asked.length >= GH_PER_MIN) return;
      asked.push(t); src.spend();
      try { const reds = parseJobs(await src.run(src.gh, ['api', `repos/${src.github}/actions/runs/${hit.id}/attempts/${hit.n}/jobs?per_page=100`], { cwd: src.dir, env: src.env, timeoutMs: GH_MS })); if (reds) src.keepReds(hit.id, hit.n, reds); }
      catch (e) { console.error(`branches: run jobs: ${rd.whyOf(e, 'gh')}`); }
    })().finally(() => jobs.delete(name)));
    await jobs.get(name); return find().hit ?? hit;
  }
  return { events, run: run1 };
}

// Only the id is taken from the address. A row this viewer may not see answers as one that is not there.
export async function branchEventsRoute({ method, query, branches = null, events = null, publicMode = false, isOwner = false, ownersOnly = true }) {
  const no = { status: 404, body: { error: 'not_found', message: 'no such branch' } }, id = query.get('id') ?? '', viewer = { publicMode, isOwner, ownersOnly };
  if (method !== 'GET' || !branches || branches.enabled === false || !events || !/^[0-9a-f]{16}$/.test(id)) return no;
  const guest = publicMode && !isOwner, src = branches.eventSource?.(id);
  if (!src || (guest && ownersOnly) || !forViewer(branches.view(), viewer).repos.some((r) => r.name === (src.name))) return no;
  const answer = await events.events(id, { mayAsk: !guest });
  if (!answer) return no;
  const { repos: _none, ...body } = forViewer({ ...answer, repos: [] }, viewer); // masks folders, tokens and, for a guest, emails
  return { status: 200, body };
}
// GET /api/branches/run?id=<row>&key=<Run.key>: the rights of the events route. A read that fails gives reds null, never its error text.
export async function branchRunRoute({ method, query, branches = null, events = null, publicMode = false, isOwner = false, ownersOnly = true }) {
  const no = { status: 404, body: { error: 'not_found', message: 'no such run' } }, id = query.get('id') ?? '', key = query.get('key') ?? '', viewer = { publicMode, isOwner, ownersOnly };
  if (method !== 'GET' || !branches || branches.enabled === false || !events?.run || !/^[0-9a-f]{16}$/.test(id)) return no;
  if (!RUN_KEY.test(key)) return { status: 400, body: { error: 'bad_query', message: 'unknown value in the address' } };
  const guest = publicMode && !isOwner, src = branches.eventSource?.(id);
  if (!src || (guest && ownersOnly) || !forViewer(branches.view(), viewer).repos.some((r) => r.name === src.name)) return no;
  const run = await events.run(id, key, { mayAsk: !guest }); if (!run) return no;
  const { repos: _none, ...body } = forViewer({ run, repos: [] }, viewer);
  return { status: 200, body };
}

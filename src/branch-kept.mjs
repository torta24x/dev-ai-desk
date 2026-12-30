// Delta 2026-12-22 (T-0208): the last good answers of GitHub (pull requests, CI runs), the remote and the dev server, kept in branches-state.json, so
// a restart without the internet does not empty the Branches page. Pure: src/branches.mjs reads and writes the file.
// One answer = { at, of, v }: its time, a hash of the address it came from, and the content. All that comes back from the
// file is checked; a bad, foreign or old answer is left out and the others stay.
import { createHash } from 'node:crypto';
import { SHA } from './branch-read.mjs';
import { LINK, MAX_ATTEMPTS, MAX_PARTS, MAX_REDS, cleanName } from './branch-runs.mjs';

export const KEPT_MS = 24 * 3600_000;
const MAX_CHARS = 1024 * 1024, MAX_PRS = 100, MAX_SUITES = 30;
const FROM = { gh: (r) => r.github, remote: (r) => r.remote && `${r.dir}\n${r.remote}`, runs: (r) => r.github, deploy: (r) => r.deploy.kind === 'ssh' && `${r.deploy.host}\n${r.deploy.path}`, ci: (r) => r.github };
const hash = (key, repo) => createHash('sha1').update(FROM[key](repo)).digest('hex');
const pack = { gh: ({ over, open, done }) => ({ over, open, done }), remote: (heads) => [...heads], runs: (list) => list.map(({ workflowName, conclusion, status, createdAt, startedAt, updatedAt, headSha, databaseId, attempt, url }) => ({ workflowName, conclusion, status, createdAt, startedAt, updatedAt, headSha, databaseId, attempt, url })), deploy: (sha) => sha,
  ci: ({ flows, runners, runsOn }) => ({ flows, runners, runsOn }) }; // Delta (T-0276): the workflow states and runners of a project (src/branch-ci-state.mjs)

// The answer as it goes into the file, or undefined when it is too large to keep.
export function toKeep(key, repo, v, at) {
  const x = { at, of: hash(key, repo), v: pack[key](v) };
  return JSON.stringify(x).length <= MAX_CHARS ? x : undefined;
}

const text = (v) => typeof v === 'string', time = (v) => v === null || Number.isFinite(v), obj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const goodPr = (states) => (p) => obj(p) && Number.isInteger(p.number) && [p.title, p.url, p.branch, p.base].every(text) && SHA.test(p.head) && states.includes(p.state) && time(p.createdAt)
  && (p.state === 'open' ? Array.isArray(p.suites) && p.suites.length <= MAX_SUITES && p.suites.every(obj) && Number.isInteger(p.suiteTotal) && time(p.updatedAt) : time(p.closedAt) && time(p.mergedAt));
const listOf = (v, ok) => Array.isArray(v) && v.length <= MAX_PRS && v.every(ok);
const read = {
  gh: (v) => (obj(v) && listOf(v.open, goodPr(['open'])) && listOf(v.done, goodPr(['merged', 'closed'])) ? { over: v.over === true, open: v.open, done: v.done } : null),
  remote: (v) => (Array.isArray(v) && v.every((x) => Array.isArray(x) && text(x[0]) && SHA.test(x[1])) ? new Map(v) : null),
  runs: (v) => (listOf(v, (x) => obj(x) && SHA.test(x.headSha)) ? v : null),
  deploy: (v) => (text(v) && SHA.test(v) ? v : null),
  ci: (v) => (obj(v) && listOf(v.flows, (x) => obj(x) && [x.name, x.state, x.path].every(text) && (x.since === null || text(x.since))) && obj(v.runsOn)
    && Object.values(v.runsOn).every((x) => obj(x) && typeof x.selfHosted === 'boolean' && (x.labels === null || (Array.isArray(x.labels) && x.labels.every(text))))
    && (v.runners === null || listOf(v.runners, (x) => obj(x) && text(x.name) && typeof x.online === 'boolean' && Array.isArray(x.labels) && x.labels.every(text)))
    ? { flows: v.flows, runners: v.runners, runsOn: v.runsOn } : null),
};
// The merged pull requests and the answers of the state file, without the entries that cannot be used.
const goodMerged = ([head, k]) => SHA.test(head) && obj(k) && Number.isInteger(k.number) && text(k.base) && text(k.branch) && Number.isFinite(k.mergedAt);
export const cleanMerged = (merged) => Object.fromEntries(Object.entries(merged).map(([name, list]) => [name, Object.fromEntries(Object.entries(list).filter(goodMerged))]));
export const cleanAnswers = (answers) => Object.fromEntries(Object.entries(obj(answers) ? answers : {}).filter(([, x]) => obj(x)));
// Delta 2026-12-23 (T-0223): since when each merged branch is complete, and when each project's deployed version was last read.
const goodComplete = ([, x]) => obj(x) && text(x.key) && Number.isFinite(x.at) && typeof x.seen === 'boolean' && (x.off === undefined || Number.isFinite(x.off));
export const cleanComplete = (all) => Object.fromEntries(Object.entries(obj(all) ? all : {}).filter(([, x]) => obj(x)).map(([name, x]) => [name, Object.fromEntries(Object.entries(x).filter(goodComplete))]));
export const cleanLooks = (looks) => Object.fromEntries(Object.entries(obj(looks) ? looks : {}).filter(([, at]) => Number.isFinite(at)));
// { gh, remote, runs, deploy, ci } of one project, each { at, v } and only when it is good to use now.
export function fromKept(kept, repo, now) {
  const out = {};
  for (const key of obj(kept) ? Object.keys(FROM) : []) {
    const x = kept[key];
    if (!FROM[key](repo) || !obj(x) || !Number.isFinite(x.at) || x.at > now || now - x.at > KEPT_MS || x.of !== hash(key, repo)) continue;
    const v = read[key](x.v); if (v) out[key] = { at: x.at, v };
  }
  return out;
}

// Delta 2026-12-24 (T-0235): the runs of each branch: runlog[project][branch] = { at, ci, last, proof, held?, open? }; the forms stand at the top of src/branch-runs.mjs.
// What has a wrong shape goes, the rest stays. Without a prototype, so a branch or a commit named __proto__ is a key like any other.
const RESULTS = new Set(['passed', 'failed', 'running', 'stopped', 'partial', 'unread', 'skipped']), when = (v) => v === null || (Number.isInteger(v) && v >= 0), whole = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;
const names = (v) => (Array.isArray(v) ? v.filter(text).map((x) => cleanName(x)).filter(Boolean).slice(0, MAX_REDS) : []);
const sign = (v) => text(v) && /^\d{1,3}:[\d.ms]{0,13}:[0-9a-f]{8}$/.test(v);
const goodPart = (p) => Array.isArray(p) && (p.length === 6 || (p.length === 7 && sign(p[6]))) && text(p[0]) && p[0] === cleanName(p[0]) && (RESULTS.has(p[1]) || p[1] === 'missing') && whole(p[2], 1e12) && whole(p[3], 1e12) && text(p[4]) && p[4].length <= 20 && (p[5] === 0 || p[5] === 1);
const pick = (v, fn) => { const out = Object.create(null); for (const [k, x] of Object.entries(obj(v) ? v : {})) { const y = fn(k, x); if (y !== undefined) out[k] = y; } return out; };
const attempts = (v, fn) => pick(v, (n, x) => (/^[1-9]\d?$/.test(n) ? fn(x) : undefined));
const cleanCi = (id, x) => (/^\d{1,15}$/.test(id) && obj(x) && SHA.test(x.sha) && text(x.name) && whole(x.of, 99) && x.of > 0 ? {
  sha: x.sha, name: cleanName(x.name, 60), url: text(x.url) && x.url.length <= 300 && LINK.test(x.url) ? x.url : null, of: x.of,
  a: pick(Object.fromEntries(Object.entries(attempts(x.a, (a) => (Array.isArray(a) && RESULTS.has(a[0]) && when(a[1]) && when(a[2]) ? a.slice(0, 3) : undefined))).slice(-MAX_ATTEMPTS)), (n, a) => a),
  tries: attempts(x.tries, (n) => (whole(n, 99) ? n : undefined)), reds: attempts(x.reds, (r) => (Array.isArray(r) ? names(r) : undefined)) } : undefined);
const cleanProof = (key, e) => (/^proof:[0-9a-f]{8}:[1-9]\d{0,11}$/.test(key) && Array.isArray(e) && e.length === 7 && e[0] === key.slice(6, 14) && RESULTS.has(e[1]) && e[1] !== 'running' && when(e[2]) && whole(e[3], 1e12) && whole(e[4], 9999) && Array.isArray(e[5]) && Array.isArray(e[6])
  ? [...e.slice(0, 5), names(e[5]), e[6].filter(goodPart).slice(0, MAX_PARTS)] : undefined);
const goodHeld = (g) => Array.isArray(g) && ['a3', 'a4'].includes(g[0]) && when(g[1]) && whole(g[2], 1e12) && Array.isArray(g[3]) && g[3].length > 0 && g[3].length <= MAX_PARTS && g[3].every((p) => Array.isArray(p) && text(p[0]) && RESULTS.has(p[1])) && Array.isArray(g[4]) && sign(g[5]);
export const cleanRunlog = (all) => pick(all, (name, of) => (obj(of) ? pick(of, (branch, x) => {
  if (!obj(x) || !Number.isFinite(x.at)) return undefined;
  const proof = pick(x.proof, cleanProof), last = pick(x.last, (sha8, k) => (/^[0-9a-f]{8}$/.test(sha8) && whole(k, 999_999_999_999) ? k : undefined));
  for (const key of Object.keys(proof)) last[key.slice(6, 14)] = Math.max(last[key.slice(6, 14)] ?? 0, Number(key.slice(15))); // no number is given twice
  const held = pick(x.held, (sha8, list) => (/^[0-9a-f]{8}$/.test(sha8) && Array.isArray(list) && list.some(goodHeld) ? list.filter(goodHeld).slice(-8).map((g) => [...g.slice(0, 4), names(g[4]), g[5]]) : undefined));
  const open = pick(x.open, (sha8, of1) => { const got = /^[0-9a-f]{8}$/.test(sha8) && pick(of1, (k, v) => (/^[1-9]\d{0,11}$/.test(k) && Array.isArray(v) ? v.filter((y) => text(y) && y.length <= 60).slice(0, 32) : undefined)); if (!got || !Object.keys(got).length) return undefined; last[sha8] = Math.max(last[sha8] ?? 0, ...Object.keys(got).map(Number)); return got; });
  return { at: x.at, ci: pick(x.ci, cleanCi), last, proof, ...(Object.keys(held).length ? { held } : {}), ...(Object.keys(open).length ? { open } : {}) };
}) : undefined));

// Delta 2026-12-30 (T-0397): the ledger of what each project's git held, so a deletion has a date: ledger[project] = { of, at, refs, gone, tags }.
//   of = hash of folder and remote (another value = a new baseline); at = the last complete read; refs[branch] = [tip, tipAt, missAt?, since?];
//   gone[branch] = { at, since, tip, tipAt }; tags[name] = 0 at the baseline, else when it was first seen. What has a wrong shape goes; the rest stays.
export const LEDGER_GONE_MAX = 1000;
const goodRef = (a) => Array.isArray(a) && SHA.test(a[0]) && time(a[1]) && (a[2] === undefined || Number.isFinite(a[2])) && (a[3] === undefined || time(a[3])) && a.length <= 4;
const goodGone = (g) => obj(g) && SHA.test(g.tip) && Number.isFinite(g.at) && time(g.since) && time(g.tipAt);
export const cleanLedger = (all) => pick(all, (name, x) => {
  if (!obj(x) || !text(x.of) || !Number.isFinite(x.at)) return undefined;
  const gone = Object.entries(pick(x.gone, (b, g) => (goodGone(g) ? { at: g.at, since: g.since, tip: g.tip, tipAt: g.tipAt } : undefined))).sort((a, b) => b[1].at - a[1].at).slice(0, LEDGER_GONE_MAX);
  return { of: x.of, at: x.at, refs: pick(x.refs, (b, a) => (goodRef(a) ? a : undefined)), gone: Object.assign(Object.create(null), Object.fromEntries(gone)), tags: obj(x.tags) ? pick(x.tags, (n, v) => (Number.isFinite(v) && v >= 0 ? v : undefined)) : null }; // tags null = no good tag read yet (R27)
});
export const ledgerKey = (repo, url = '') => createHash('sha1').update(`${repo.dir}\n${repo.remote ?? ''}\n${url}`).digest('hex'); // W1: the address of the remote is part of the key

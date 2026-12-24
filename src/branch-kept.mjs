// Delta 2026-12-22 (T-0208): the last good answers of GitHub (pull requests, CI runs), the remote and the dev server, kept in branches-state.json, so
// a restart without the internet does not empty the Branches page. Pure: src/branches.mjs reads and writes the file.
// One answer = { at, of, v }: its time, a hash of the address it came from, and the content. All that comes back from the
// file is checked; a bad, foreign or old answer is left out and the others stay.
import { createHash } from 'node:crypto';
import { SHA } from './branch-read.mjs';

export const KEPT_MS = 24 * 3600_000;
const MAX_CHARS = 1024 * 1024, MAX_PRS = 100, MAX_SUITES = 30;
const FROM = { gh: (r) => r.github, remote: (r) => r.remote && `${r.dir}\n${r.remote}`, runs: (r) => r.github, deploy: (r) => r.deploy.kind === 'ssh' && `${r.deploy.host}\n${r.deploy.path}` };
const hash = (key, repo) => createHash('sha1').update(FROM[key](repo)).digest('hex');
const pack = { gh: ({ over, open, done }) => ({ over, open, done }), remote: (heads) => [...heads], runs: (list) => list.map(({ workflowName, conclusion, status, createdAt, startedAt, updatedAt, headSha }) => ({ workflowName, conclusion, status, createdAt, startedAt, updatedAt, headSha })), deploy: (sha) => sha };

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
};
// The merged pull requests and the answers of the state file, without the entries that cannot be used.
const goodMerged = ([head, k]) => SHA.test(head) && obj(k) && Number.isInteger(k.number) && text(k.base) && text(k.branch) && Number.isFinite(k.mergedAt);
export const cleanMerged = (merged) => Object.fromEntries(Object.entries(merged).map(([name, list]) => [name, Object.fromEntries(Object.entries(list).filter(goodMerged))]));
export const cleanAnswers = (answers) => Object.fromEntries(Object.entries(obj(answers) ? answers : {}).filter(([, x]) => obj(x)));
// Delta 2026-12-23 (T-0223): since when each merged branch is complete, and when each project's deployed version was last read.
const goodComplete = ([, x]) => obj(x) && text(x.key) && Number.isFinite(x.at) && typeof x.seen === 'boolean' && (x.off === undefined || Number.isFinite(x.off));
export const cleanComplete = (all) => Object.fromEntries(Object.entries(obj(all) ? all : {}).filter(([, x]) => obj(x)).map(([name, x]) => [name, Object.fromEntries(Object.entries(x).filter(goodComplete))]));
export const cleanLooks = (looks) => Object.fromEntries(Object.entries(obj(looks) ? looks : {}).filter(([, at]) => Number.isFinite(at)));
// { gh, remote, runs, deploy } of one project, each { at, v } and only when it is good to use now.
export function fromKept(kept, repo, now) {
  const out = {};
  for (const key of obj(kept) ? Object.keys(FROM) : []) {
    const x = kept[key];
    if (!FROM[key](repo) || !obj(x) || !Number.isFinite(x.at) || x.at > now || now - x.at > KEPT_MS || x.of !== hash(key, repo)) continue;
    const v = read[key](x.v); if (v) out[key] = { at: x.at, v };
  }
  return out;
}

// Exports: NOW, DAY, STAGE_IDS, whenRow(branch, over), goneRow(branch, over), windowAnswer({ id }), PRIVATE_NAME, OPEN_NAME, KINDS, GONE.
// Delta 2026-12-30 (T-0397, D19): one sample answer of GET /api/branches?window=<id> in the exact contract of check-r1 R2, for the page tests
// and the e2e rig. Made-up names and times only. Pure: no file, no clock, no git.
//   windowAnswer({ id = '7' }) -> the answer: { enabled, now, refreshMs, stuckMs, windowDays, doneHours, reading, shots, stages, machines,
//     window: { id }, repos: [alpha (open project, private false), vault (private project, private true)] }
//   Each repo: counts.window = { total, more }; rows = unfinished and merged-waiting-for-deploy rows; done = complete merged, closed and state 'gone' rows.
//   Each row has when: { at: ms|null, kind, since? } and gone: null | 'deleted' | 'archived'. Every id stands once in the whole answer.
//   `more` = rows cut (here always 0 for alpha, 3 for vault so the sum is testable). counts.window = { total, more, archived } (R25): total and more leave archived-only rows out
//   (state 'gone', gone 'archived', when.kind 'archived' or 'archived-commit'); archived counts them.
//   KINDS = the when kinds (merged, closed, deleted, archived, archived-commit, pushed, commit, created, null); GONE = the gone words.
export const NOW = Date.parse('2026-12-30T10:00:00Z'), DAY = 86_400_000, HOUR = 3_600_000;
export const STAGE_IDS = ['local', 'proof', 'pushed', 'pr', 'ci', 'review', 'dev', 'deployed', 'main'];
export const KINDS = ['merged', 'closed', 'deleted', 'archived', 'archived-commit', 'pushed', 'commit', 'created', null];
export const GONE = [null, 'deleted', 'archived'];
export const OPEN_NAME = 'alpha', PRIVATE_NAME = 'vault';

const hex = (n) => String(n).padStart(2, '0').repeat(20);
const idOf = (repo, branch) => `${[...`${repo}\0${branch}`].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(16).padStart(8, '0')}${hex(1).slice(0, 8)}`;
const cell = (s, word, tone, at = null) => ({ s, word, tone, at, note: '' }); // as the desk builds it: no url key without a link
const cells = (tone = 'none', over = {}) => Object.fromEntries(STAGE_IDS.map((id) => [id, over[id] ?? (tone === 'na' ? cell('na', '-', 'na') : cell('none', '-', tone))]));

// A live (or merged-waiting) row, as the plain answer builds it, with when and gone added.
export function whenRow(repo, branch, { state = 'open', when, gone = null, tipAt = NOW - DAY, n = 1, ...over } = {}) {
  return {
    id: idOf(repo, branch), branch, machines: ['qserver'], tip: hex(n), tipAt, by: 'Test Person', subject: `work on ${branch}`, title: `Work on ${branch}`, ticket: null,
    about: { text: null, missing: null }, kind: 'feature', features: [], shots: null, ahead: 1, worktree: 'none', pr: null, state, at: 'local', movedAt: tipAt, stuck: null,
    cells: cells('none', { local: cell('commits', '1 commit', 'good', tipAt) }), runs: { proof: [], ci: [] }, trail: { git: [], steps: [], more: { git: 0, steps: 0 } },
    when: when ?? { at: tipAt, kind: 'commit' }, gone, ...over,
  };
}
// A row of a branch whose ref is gone (R9): from a tag, the ledger or a merged or closed pull request. Never built by rowOf.
export function goneRow(repo, branch, { gone = 'deleted', when, tipAt = NOW - 3 * DAY, n = 2, ...over } = {}) {
  return whenRow(repo, branch, { state: 'gone', gone, tipAt, n, when: when ?? { at: tipAt, kind: gone === 'archived' ? 'archived-commit' : 'deleted' }, movedAt: (when ?? { at: tipAt }).at, machines: [], pr: null, stuck: null, trail: null, shots: null, features: [], runs: { proof: [], ci: [] }, cells: cells('na'), ...over });
}
const mergedRow = (repo, branch, { at, gone = null, complete = true, n = 3, over = {} } = {}) => whenRow(repo, branch, {
  state: 'merged', gone, n, tipAt: at - HOUR, when: { at, kind: 'merged', ...(gone ? { since: at } : {}) }, machines: gone ? [] : ['qserver'], doneAt: at, doneIn: 'dev', complete, completeAt: complete ? at + HOUR : null, usedAt: null,
  pr: { number: n, state: 'merged', draft: false, title: `PR ${branch}`, base: 'dev', head: hex(n), createdAt: at - 2 * HOUR, mergedAt: at }, ...over,
});

function repoOf(name, isPrivate, { more = 0 } = {}) {
  const p = (b) => `${name === OPEN_NAME ? 'feature' : 'secret'}/${b}`;
  const rows = [
    whenRow(name, p('live-pushed'), { state: 'open', n: 10, tipAt: NOW - 1 * DAY, when: { at: NOW - 2 * HOUR, kind: 'pushed' } }),
    whenRow(name, p('quiet-five-days'), { state: 'quiet', n: 11, tipAt: NOW - 5 * DAY, when: { at: NOW - 5 * DAY, kind: 'commit' } }),
    whenRow(name, p('red-ci'), { state: 'red', n: 12, tipAt: NOW - 2 * DAY, when: { at: NOW - 2 * DAY, kind: 'created' } }),
    whenRow(name, p('stuck-review'), { state: 'stuck', n: 13, tipAt: NOW - 3 * DAY, when: { at: NOW - 3 * DAY, kind: 'commit' } }),
    whenRow(name, p('no-date-known'), { state: 'open', n: 14, tipAt: null, when: { at: null, kind: null } }),
    mergedRow(name, p('merged-waits-for-deploy'), { at: NOW - 6 * HOUR, complete: false, n: 15 }),
  ];
  const done = [
    mergedRow(name, p('merged-still-live'), { at: NOW - 2 * DAY, n: 20 }),
    mergedRow(name, p('merged-then-deleted'), { at: NOW - 5 * DAY, gone: 'deleted', n: 21, over: { when: { at: NOW - 4 * DAY, kind: 'deleted', since: NOW - 5 * DAY } } }),
    whenRow(name, p('pr-closed'), { state: 'closed', n: 22, tipAt: NOW - 3 * DAY, when: { at: NOW - 3 * DAY, kind: 'closed' }, pr: { number: 22, state: 'closed', draft: false, title: 'PR closed', base: 'dev', head: hex(22), createdAt: NOW - 4 * DAY } }),
    goneRow(name, p('deleted-by-ledger'), { gone: 'deleted', n: 23, when: { at: NOW - 1 * DAY, kind: 'deleted', since: NOW - 2 * DAY } }),
    goneRow(name, p('tag-only-lightweight'), { gone: 'archived', n: 24, tipAt: NOW - 6 * DAY, when: { at: NOW - 6 * DAY, kind: 'archived-commit' } }),
    goneRow(name, p('tag-annotated'), { gone: 'archived', n: 25, tipAt: NOW - 4 * DAY, when: { at: NOW - 3 * DAY, kind: 'archived' } }),
  ];
  const shown = rows.filter((r) => r.state !== 'merged'), count = (s) => shown.filter((r) => r.state === s).length;
  const archived = done.filter((x) => x.state === 'gone' && x.gone === 'archived' && ['archived', 'archived-commit'].includes(x.when.kind)).length, total = rows.length + done.length - archived + more; // R25: total leaves the archived-only rows out
  return { name, hue: name === OPEN_NAME ? 0 : 1, private: isPrivate, na: [], read: { git: { ok: true, at: NOW, why: null } },
    counts: { total: rows.length, local: rows.length, githubOnly: 0, skipped: 0, shown: shown.length, red: count('red'), stuck: count('stuck'), open: count('open'), quiet: count('quiet'), closed: 0, merged: 0, waiting: 1, done: done.length, hidden: { merged: 0, old: 0, nocommits: 0 }, window: { total, more, archived } },
    rows, done };
}
export function windowAnswer({ id = '7' } = {}) {
  return { enabled: true, now: NOW, refreshMs: 60_000, stuckMs: 7_200_000, windowDays: 3, doneHours: 48, reading: false, shots: false,
    stages: STAGE_IDS.map((s) => ({ id: s, label: s })), machines: [{ name: 'qserver', label: 'QServer', state: 'live', at: NOW }, { name: 'mac', label: 'Mac', state: 'not_reporting', at: null, note: 'Mac: not reporting branches yet' }],
    window: { id }, repos: [repoOf(OPEN_NAME, false), repoOf(PRIVATE_NAME, true, { more: 3 })] };
}

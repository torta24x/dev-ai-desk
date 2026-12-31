import { withDone as wD } from './helpers/show-done.mjs';
// Shared by BRN-T29 to BRN-T32 (T-0208 round 9): one made-up branch for each shape that the real rows of the desk have (read 2026-12-22:
// 93 active and 82 completed ones), with made-up names, and what the owner must be told about it. No test in here.
// want: done, here (milestone), early (milestones reached after a gap), word (beside the name; null = not held here).
// Changed 12-23 (T-0223, owner 09:25): the rows are as a real answer has them now: "no need for main" = no main cell beside dev; "barnches that are merged to dev adn deokoyed on aws should show all green" = complete, completeAt, usedAt, recent;
//   the one that is merged and not deployed waits (complete: false) and stands among the rows, the complete ones of the last day in both lists. The branch that waited for main can not be made any more.
export const H = 3600_000; export const NOW = 1_900_000_000_000; export const sec = (h) => Math.floor((NOW - h * H) / 1000);
export const IDS = ['local', 'proof', 'pushed', 'pr', 'ci', 'review', 'dev', 'deployed', 'main'];
const LABEL = { local: 'Local', proof: 'Local CI', pushed: 'Pushed', pr: 'PR', ci: 'GitHub CI', review: 'Review', dev: 'dev', deployed: 'Deployed', main: 'main' }; export const STAGES = IDS.map((id) => ({ id, label: LABEL[id] }));
const NA = { library: ['main'], shelf: ['proof', 'dev'], lamp: ['proof', 'dev', 'deployed'], plain: ['proof', 'pushed', 'pr', 'ci', 'review', 'dev', 'deployed'] }; // the stages a project has not; library has all but main
const none = { s: 'none', word: 'none', tone: 'none', at: null, note: 'none' }; const na = { s: 'na', word: '-', tone: 'na', at: null, note: '' };
const c = (s, tone, word = s, h = 2) => ({ s, tone, word, at: NOW - h * H, note: `note ${word}` });
const past = { s: 'past', word: 'past', tone: 'na', at: null, note: '' }; const T = { git: [['cut', sec(30)], ['commit', sec(20)], ['commit', sec(19)], ['commit', sec(18)]], steps: [], more: { git: 0, steps: 0 } };
let made = 0;
export function make(repo, branch, state, cells, want, more = {}) {
  return { id: (++made + 0x5000).toString(16).padStart(16, '0'), branch, kind: 'feature', machines: ['q'], tip: 'a'.repeat(40), tipAt: NOW - H, by: 'Test Person', subject: 's', title: `title ${made}`, ticket: null, features: [], worktree: 'none', pr: null, shots: null, ahead: 3, stuck: null, movedAt: NOW - made * H, state, at: 'local', repo, pale: state === 'quiet', trail: structuredClone(T),
    cells: Object.fromEntries(IDS.map((id) => [id, structuredClone(cells[id] ?? (NA[repo]?.includes(id) ? na : none))])), want, ...more };
}
const local = c('commits', 'good', '3 commits', 18); const pushed = c('pushed', 'good', 'pushed', 10); const pr = c('open', 'good', '#320', 9); const green = c('green', 'good', 'green', 3); const red = c('red', 'bad', 'red', 3); const live = c('live', 'good', 'live', 1); const merged = c('merged', 'good', 'merged', 2); const done = c('done', 'good', 'done', 18); const trunk = c('trunk', 'info', 'trunk'); const unread = { s: 'unknown', word: 'not read', tone: 'unknown', at: null, note: 'not read' };
const full = { git: [['cut', sec(30)], ['commit', sec(20)], ['commit', sec(19)], ['push', sec(10)], ['pr', sec(9), 320], ['ci', sec(8), 'failure'], ['commit', sec(7)], ['ci', sec(3), 'success']], steps: [['plan', sec(20), H, 'done', 'opus'], ['build', sec(19), H, 'done', 'opus'], ['run', sec(18), H, 'done', 'haiku'], ['build', sec(8), H, 'done', 'opus'], ['test', sec(7), H, 'done', 'opus']], more: { git: 0, steps: 0 } };
const over = { doneAt: NOW - 2 * H, doneIn: 'dev', complete: true, completeAt: NOW - H, usedAt: NOW - H, recent: true }; const waits = { ...over, complete: false, completeAt: null, usedAt: null, recent: false };
export const SHAPES = () => { made = 0; return {
  local: make('library', 'feature/shelf-labels', 'open', { local }, { done: false, here: 'build', early: [] }),
  quiet: make('library', 'work/old-lamp', 'quiet', { local: c('quiet', 'info') }, { done: false, here: 'build', early: [] }),
  pushedOnly: make('library', 'fix/2026-12-19-window', 'stuck', { local, pushed }, { done: false, here: 'pr', early: [] }, { stuck: { stage: 'pushed', since: 1, word: 'no PR 8 h' }, kind: 'fix', at: 'pushed' }),
  prOpen: make('library', 'feature/reading-room', 'open', { local, pushed, pr }, { done: false, here: 'pr', early: [] }, { at: 'pr' }),
  running: make('library', 'work/ci-of-the-catalogue', 'open', { local, pushed, pr, ci: c('running', 'run', 'running') }, { done: false, here: 'ci', early: [] }, { kind: 'ci', at: 'ci', trail: full }),
  green: make('library', 'design/2026-12-21-a-long-made-up-name-for-a-page-of-shelves', 'stuck', { local, pushed, pr, ci: green }, { done: false, here: 'ci', early: [] }, { stuck: { stage: 'ci', since: 1, word: 'green, waits 5 h' }, kind: 'design', at: 'ci', trail: full }),
  red: make('library', 'feature/2026-12-20-loans', 'red', { local, proof: c('older', 'info'), pushed: c('behind', 'run', '2 behind'), pr, ci: red }, { done: false, here: 'ci', early: [] }, { stuck: { stage: 'ci', since: 1, word: 'CI red 3 h' }, at: 'ci', trail: full }),
  mergedLive: make('library', 'feature/returns', 'merged', { local: na, pushed, pr: c('merged', 'good', '#300'), ci: past, review: past, dev: merged, deployed: live }, { done: true, early: [] }, { ...over, at: 'deployed' }),
  mergedNoPr: make('library', 'docs/house-rules', 'merged', { local: done, dev: merged, deployed: live }, { done: true, early: [] }, { ...over, kind: 'docs', at: 'deployed' }), // 48 of the real ones: no PR, no CI was seen
  mergedNotLive: make('library', 'feature/index-cards', 'merged', { local: done, pushed, pr: c('merged', 'good', '#301'), ci: past, review: past, dev: merged }, { done: false, here: 'merged', early: [], word: /^Merged, not deployed$/ }, { ...waits, at: 'dev' }),
  redAfter: make('library', 'fix/stamp', 'merged', { local: done, pushed, pr: c('merged', 'good', '#302'), ci: red, dev: merged, deployed: live }, { done: true, early: [] }, { ...over, kind: 'fix', at: 'deployed' }),
  liveNotMerged: make('shelf', 'live/2026-12-22-room', 'open', { local, deployed: live }, { done: false, here: 'build', early: ['live'], word: /^in use, not merged$/ }, { at: 'deployed' }), // 19 of the real ones: the reason of this round
  livePrOpen: make('shelf', 'integ/2026-12-22-library', 'open', { local, pushed, pr, ci: green, deployed: live }, { done: false, here: 'ci', early: ['live'], word: /^in use, not merged$/ }, { at: 'deployed' }),
  shelfMerged: make('shelf', 'feature/t-0901-labels', 'merged', { local: done, pushed, pr: c('merged', 'good', '#303'), ci: past, review: past, deployed: live, main: merged }, { done: true, early: [] }, { ...over, doneIn: 'main', at: 'main' }),
  lampMerged: make('lamp', 'work/bulb', 'merged', { local: done, main: merged }, { done: true, early: [] }, { ...over, completeAt: over.doneAt, usedAt: null, doneIn: 'main', at: 'main' }), // no deploy: Merged is the rim
  trunk: make('lamp', 'main', 'open', { local: trunk, pushed: c('behind', 'run', '4 behind'), main: trunk }, { trunk: true, done: false, word: /^base$/ }),
  plainTrunk: make('plain', 'master', 'open', { local: trunk, main: trunk }, { trunk: true, done: false, word: /^base$/ }),
  closed: make('library', 'feature/given-up', 'closed', { local, pushed, pr: c('closed', 'info', 'closed') }, { done: false, here: 'pr', early: [], closed: true, word: /^closed$/ }, { at: 'pr' }),
  unread: make('library', 'feature/not-read', 'open', { local, pushed: unread, pr: unread, ci: unread, review: unread, dev: unread, deployed: unread }, { done: false, here: 'build', early: [], unread: true }),
  mergeInto: make('library', 'work/trial-three', 'open', { local }, { done: false, here: 'build', early: [] }, { trail: { git: [['cut', sec(30)], ['commit', sec(20)], ['merge', sec(10)], ['commit', sec(9)]], steps: [], more: { git: 0, steps: 0 } } }), // another branch was merged INTO it: like a pull
  bare: make('library', 'work/no-trail', 'open', { local }, { done: false, here: 'build', early: [] }, { trail: null }),
}; };
// Reached to the end and still not merged: commits after the merge of its PR ("merged +2").
export const NOT_FINISHED = () => { const moved = c('moved', 'run', 'merged +2'); const was = { local, pushed, pr: c('merged', 'good', '#310'), ci: past, review: past }; const w = { done: false }; return { movedDev: make('library', 'feature/more-after-the-merge', 'open', { ...was, dev: moved }, w), movedLive: make('library', 'feature/more-and-live', 'open', { ...was, dev: moved, deployed: live }, w), movedLamp: make('lamp', 'work/more-in-main', 'open', { ...was, main: moved }, w)}; };
export const shapes = () => Object.entries(SHAPES());
export const reposOf = (rows) => [...new Set(rows.map((r) => r.repo))].map((name, i) => ({ name, hue: i, na: NA[name] ?? [], private: true, collapsed: false, counts: { hidden: {}, red: 0, stuck: 0, open: 0 }, read: { base: { ref: 'gh/dev' } }, rows: rows.filter((r) => r.repo === name && (r.state !== 'merged' || r.complete === false || r.recent)), done: rows.filter((r) => r.repo === name && r.state === 'merged' && r.complete !== false) }));
export const viewOf = (rows) => ({ enabled: true, now: NOW, refreshMs: 60000, stuckMs: 2 * H, windowDays: 7, reading: false, shots: true, stages: STAGES, machines: [], repos: reposOf(rows) });
// n branches of all shapes, each with its own id and name.
export const crowdOf = (n) => { const all = shapes().map(([, r]) => r).filter((r) => !r.want.trunk); return Array.from({ length: n }, (_, i) => { const r = structuredClone({ ...all[i % all.length], want: null }); r.want = all[i % all.length].want; r.id = (0x9000 + i).toString(16).padStart(16, '0'); if (i >= all.length) r.branch = `${r.branch}-${i}`; r.kind = ['feature', 'fix', 'ci', 'docs', 'design', 'other'][i % 6]; return r; }).sort((a, b) => a.repo.localeCompare(b.repo)); };
// What the views get: the row as the page hands it on, and one drawing of each view.
import { makeDocument } from './fake-dom.mjs';
const HUE = { library: 0, shelf: 1, lamp: 2, plain: 3 };
export async function dialOf(rows, opts = {}) { const { drawDial } = await import('../public/branch-dial.js'); const document = makeDocument(); const box = drawDial(viewOf(rows), rows, { document, width: 1888, height: 960, hue: (n) => HUE[n], ...opts }); document.body.append(box); box.document = document; return box; }
export async function lanesOf(rows, opts = {}) { const { drawLanes } = await import('../public/branch-lanes.js'); const document = makeDocument(); const before = globalThis.document; globalThis.document = document; try { const box = drawLanes(viewOf(rows), rows, { document, width: 1888, height: 960, hue: (n) => HUE[n], open: new Set(), events: async () => null, onOpen() {}, ...opts }); document.body.append(box); box.document = document; return box; } finally { globalThis.document = before; } }
export const spokeOf = (box, id) => box.querySelectorAll('[data-spoke]').find((x) => x.dataset.spoke === id);
// Radius of the five rings for lines that end at R: Build has 45% of the way from 84 px to the rim, then 12, 15, 14 and 14%.
export const ringAt = (R, id) => 84 + (R - 84) * { build: 0.45, pr: 0.57, ci: 0.72, merged: 0.86, live: 1 }[id];
// Every end and corner of a path, as distances from the middle.
export const reachOf = (d, cx, cy) => { const out = []; for (const [, k, rest] of d.matchAll(/([MLCQA])([^MLCQAZ]*)/g)) { const v = (rest.match(/-?\d*\.?\d+(?:e-?\d+)?/g) ?? []).map(Number); const step = { M: 2, L: 2, C: 6, Q: 4, A: 7 }[k]; for (let i = step - 2; i + 1 < v.length; i += step) out.push(Math.hypot(v[i] - cx, v[i + 1] - cy)); } return out; };
// The whole page on these rows, with what it kept in the browser before.
export async function pageOf(rows, stored = {}) {
  const { mountBranches } = await import('../public/branches.js'); const document = makeDocument(); globalThis.document = document; const make = document.createElement; document.createElement = (t) => Object.assign(make(t), { setPointerCapture() {}, releasePointerCapture() {} }); const root = document.createElement('main'); const tab = document.createElement('button'); document.body.append(tab, root); const kept = { ...stored }; const view = viewOf(rows); const calls = [];
  const win = { setTimeout: (f, ms) => (ms >= 5000 ? {} : setTimeout(f, ms)), clearTimeout: (x) => clearTimeout(x), addEventListener() {}, removeEventListener() {} }; const wait = (ms = 5) => new Promise((r) => setTimeout(r, ms));
  const p = mountBranches({ document, root, tab, count: document.createElement('span'), win, watching: () => true, storage: wD({ getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } }), openTicket() {}, api: async (m, path) => { calls.push(path); return structuredClone(view); }, shot: async () => new Response('{}', { status: 404 }) }); await p.show(); await wait();
  return { document, root, kept, calls, wait, key: (k) => root.querySelectorAll('[data-key]').find((x) => x.dataset.key === k), dial: () => root.querySelectorAll('[data-spoke]').map((x) => x.dataset.spoke).sort(), rows: () => root.querySelectorAll('[data-lane-row]').map((x) => x.dataset.laneRow).sort(), shown: (n) => root.querySelectorAll('[data-count]').find((x) => x.dataset.count === n), panel: () => root.querySelectorAll('[role="dialog"]').find((x) => !x.hidden) ?? null };
}

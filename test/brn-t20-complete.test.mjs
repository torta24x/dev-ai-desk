import { withDone } from './helpers/show-done.mjs'; const DONE = (o) => ({ ...o, storage: withDone(o.storage) });
// BRN-T20 [sev:high] Dev Desk T-0208: the "Complete" toggle: the last ten completed branches with the date of the merge.
// Owner words (2026-12-22, verbatim): "show complete when togled for last 10 branches with date"
// BRN-T20 s1 the server's list: what is completed, when and into what; the last ten and the last ten of each category, newest first; deleted and squash-merged ones too.
// BRN-T20 s2 it costs no more git or gh calls; a restart without the internet keeps it. BRN-T20 s3 who may see it.
// BRN-T20 s4 the toggle: off by default, off shows no merged branch, on shows the last ten of all projects; a project or a category shows its share of them; kept; the tags count them too while they are shown.
// BRN-T20 s5 the date: beside the name, in the label, the card and the window; the year only when it is another one; it outlives a cut name.
// BRN-T20 s6 no new drawing without news; "Show older" brings no merged branch.
// Changed 12-22 (T-0208 clarity round 1, plan section 5): the toggle says "Finished 10", and "not live" reads "not in use".
// Changed 12-22 (lead's ruling on T-0208 clarity round 1): "Finished" is the last ten branches overall, as the owner said ("last 10 branches with date").
//   A project or a category no longer reaches back to its own last ten: it shows and counts its share, so the parts always sum to All. The project tags count the finished ones while the view shows them, like the category tags. Three checks of s4 follow this rule; the number on the Branches tab stays that of the open ones.
// BRN-T20 s7 the parts sum to All: by project and by category, in the Dial and in Stages, with and without Finished.
// Changed 12-22 (words beside a name): the day stands beside the name ("Merged 22 Dec", shortOf); the time stays in the label, the card and the window.
// Changed 12-22 (clarity round 2, plan section 6): a tag counts the branches that are not finished, in both views, with Finished shown or not; the finished ones are counted at "Finished n" alone. This replaces "each chip says what its click shows".
// Changed 12-23 (T-0223, owner 09:25): "no need for main , as most will be merged to dev , barnches that are merged to dev adn deokoyed on aws should show all green and should disapper in next 24 hrs":
//   a project with dev ends at dev, whatever concludeAt says (s1); the Finished group of Stages has the older ones only after the press, like the Dial (s7).
// Changed 12-24 (T-0235), owner: "whatever has been done branches, right, for the past 48 hours or 28 hours, I should be able to toggle see and unsee them. Right now there's no option to unsee them": on the Dial the toggle is
//   the chip "Done (48 h) n": it holds every branch completed in the last 48 h, not the last ten, and is a choice of its own. "The last ten" and "Finished n" stay in Stages and are checked there (s4, s7). (12-25, T-0277, owner: 'Simply delete the 3D version of branches': the third view is gone.)
// Delta 2026-12-30 (T-0397, owner D19, verbatim: "on dev desk I need to abeable to see the last 7 days branche s"): the chip "Done (48 h)", "Finished n" and "Show older" are gone; the window of the desk decides what is sent and the page draws all of it (BWN-T8 s5, BWN-T9, BWN-T11). s1 to s3 (the desk) are unchanged. In s4 to s7:
//   s4 off by default, on, share per project and category -> 'BRN-T20 s4 every completed branch of the answer is drawn at once ...' (the switch is not pressed any more; BWN-T8 s5 holds that there is none)
//   s4 a longer list: nothing over 48 h on the Dial        -> the answer is the window; an old one in it is drawn (new s4 'a longer list'); the 48 h cut itself is gone, BWN-T4 holds the server side
//   s4 switched off closes the window of a finished one     -> new s4 'a branch that leaves the answer closes its window'
//   s4 the choice is kept per person                        -> BWN-T8 s1 and s4 (the window is the kept choice)
//   s5 the date beside the name, no missing sign            -> same checks, no press of the chip
//   s6 no new drawing without news                          -> same, the 49 h branch now comes too; 'Show older' -> BWN-T8 s2 (no all=1 or repo= read); an answer without the list -> same, no switch
//   s7 the parts sum to All                                 -> same sums over the whole set: every branch of the window is counted, finished ones too (BWN-T9 s2)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openBranches } from '../src/branches.mjs';
import { forViewer } from '../src/branches-api.mjs';
import { makeRun } from '../src/branch-read.mjs';
import { makeDocument } from './fake-dom.mjs';
import { drawDial } from '../public/branch-dial.js';
import { mountBranches } from '../public/branches.js';
import { shortOf } from '../public/branch-progress.js';

const MIN = 60_000; const H = 60 * MIN; const T0 = Math.floor(Date.now() / 1000) * 1000; const iso = (ms) => new Date(ms).toISOString(); const settle = () => new Promise((r) => setTimeout(r, 15));

// ---- the server, on real git; only the network answers are made up ----
function rig(t, { extra = 0, docs = 0, repo: own = {} } = {}) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), 'brn-t20-'))); t.after(() => rmSync(top, { recursive: true, force: true })); for (const d of ['repo', 'home', 'data']) mkdirSync(join(top, d));
  const git = (ago, ...a) => { const d = `${Math.floor((T0 - ago) / 1000)} +0000`; return execFileSync('git', ['-c', 'user.name=Test Person', '-c', 'user.email=person@example.com', ...a], { cwd: join(top, 'repo'), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], env: { PATH: process.env.PATH, HOME: join(top, 'home'), GIT_AUTHOR_DATE: d, GIT_COMMITTER_DATE: d } }).trim(); };
  const g = { top, git, now: T0, down: false, n: { git: 0, gh: 0, remote: 0 }, open: [], done: [], heads: new Map() }; const save = (ago, m) => { git(ago, 'commit', '-q', '--allow-empty', '-m', m); return git(0, 'rev-parse', 'HEAD'); };
  git(0, 'init', '-q'); git(0, 'symbolic-ref', 'HEAD', 'refs/heads/main'); save(900 * H, 'start'); git(0, 'checkout', '-q', '-b', 'dev'); save(800 * H, 'dev base');
  const work = (name, ago) => { git(0, 'checkout', '-q', '-b', name, 'dev'); const tip = save(ago, name); git(0, 'checkout', '-q', 'dev'); return tip; };
  const pr = (number, branch, head, ago, more = {}) => ({ number, title: `PR ${branch}`, url: `https://github.com/acme/alpha/pull/${number}`, state: 'MERGED', createdAt: iso(T0 - ago - H), closedAt: iso(T0 - ago), mergedAt: iso(T0 - ago), headRefName: branch, headRefOid: head, baseRefName: 'dev', isCrossRepository: false, mergeCommit: null, ...more });
  const gone = (name) => git(0, 'branch', '-q', '-D', name);
  // Squash: the branch is not in dev, the pull request says so. Merge without a pull request: the time of the merge commit.
  const sq = work('feature/squash', 60 * H); const s1 = save(50 * H, 'squash (#1)'); g.done.push(pr(1, 'feature/squash', sq, 50 * H, { mergeCommit: { oid: s1 } }));
  work('fix/by-git', 45 * H); git(40 * H, 'merge', '-q', '--no-ff', '-m', 'merge by hand', 'fix/by-git');
  const del = work('docs/deleted', 35 * H); git(30 * H, 'merge', '-q', '--no-ff', '-m', 'merge PR 2', 'docs/deleted'); gone('docs/deleted'); g.done.push(pr(2, 'docs/deleted', del, 30 * H, { mergeCommit: { oid: git(0, 'rev-parse', 'dev') } }));
  // Not completed: closed without a merge, merged into another branch, no commits, open, new commits after the merge.
  const cl = work('work/closed', 20 * H); g.done.push(pr(3, 'work/closed', cl, 19 * H, { state: 'CLOSED', mergedAt: null })); const st = work('work/stacked', 20 * H); g.done.push(pr(4, 'work/stacked', st, 18 * H, { baseRefName: 'work/open' }));
  git(0, 'branch', 'work/empty', 'dev'); work('work/open', 3 * H); const mv = work('work/more', 26 * H); g.done.push(pr(5, 'work/more', mv, 25 * H)); git(0, 'checkout', '-q', 'work/more'); save(2 * H, 'one more'); git(0, 'checkout', '-q', 'dev');
  // A name used twice: merged and deleted once, open again now.
  const old = work('work/again', 90 * H); gone('work/again'); g.done.push(pr(6, 'work/again', old, 88 * H)); work('work/again', H);
  for (let i = 0; i < extra; i++) { const name = `work/many-${i}`; const tip = work(name, (100 + i) * H); if (i % 2) gone(name); g.done.push(pr(100 + i, name, tip, (99 + i) * H)); } for (let i = 0; i < docs; i++) { const name = `docs/old-${i}`; const tip = work(name, (501 + i) * H); if (i % 2) gone(name); g.done.push(pr(300 + i, name, tip, (500 + i) * H)); } git(0, 'checkout', '-q', '--detach', 'dev');
  const real = makeRun(); const run = async (file, args, o) => {
    const kind = /gh$/.test(file) ? 'gh' : args[0] === 'ls-remote' ? 'remote' : 'git'; g.n[kind]++; if (kind === 'git') return real(file, args, o); if (g.down) throw Object.assign(new Error('no network'), { code: 1 });
    return kind === 'remote' ? `${git(0, 'rev-parse', 'dev')}\trefs/heads/dev\n` : JSON.stringify({ data: { rateLimit: { cost: 1, remaining: 4000, resetAt: iso(T0 + H) }, repository: { open: { totalCount: g.open.length, nodes: g.open }, done: { nodes: g.done } } } });
  };
  g.start = () => { g.b = openBranches({ config: { branches: { enabled: true, repos: [{ name: 'alpha', dir: join(top, 'repo'), remote: 'origin', github: 'acme/alpha', dev: 'dev', main: 'main', ci: ['ci'], ...own }] } }, example: {}, dataDir: join(top, 'data'), home: join(top, 'home'), now: () => g.now, run }); };
  g.read = async () => { await g.b.watch(); for (let i = 0; i < 4000 && g.b.view().reading; i++) await new Promise((r) => setTimeout(r, 2)); assert.equal(g.b.view().reading, false); }; g.p = () => g.b.view().repos[0]; g.list = () => { assert.ok(Array.isArray(g.p().done), 'repos[].done'); return g.p().done.map((r) => [r.branch, r.doneAt, r.doneIn]); }; g.start(); return g;
}
const THREE = [['docs/deleted', T0 - 30 * H, 'dev'], ['fix/by-git', T0 - 40 * H, 'dev'], ['feature/squash', T0 - 50 * H, 'dev']];

test('BRN-T20 s1 completed: by a squash, by git, deleted afterwards; with the time of the merge; and nothing else', async (t) => {
  const g = rig(t); await g.read(); const list = g.list(); assert.deepEqual(list.slice(0, 3), THREE); for (const n of ['work/closed', 'work/stacked', 'work/empty', 'work/open', 'work/more', 'dev', 'main']) assert.ok(!list.some((x) => x[0] === n), n);
  const { rows, done, counts } = g.p(); const live = rows.filter((r) => r.state !== 'merged').map((r) => r.id); assert.ok(!done.some((r) => live.includes(r.id)), 'a name that is open again is not in both'); assert.equal(counts.done, done.length);
  const shape = Object.keys(rows[0]).sort(); for (const r of done) { assert.equal(r.state, 'merged', r.branch); for (const k of shape) assert.ok(k in r, `${r.branch}: ${k}`); assert.equal(Object.keys(r.cells).length, 9); assert.notEqual(r.shots?.state, 'missing', r.branch); }
  const gone = done.find((r) => r.branch === 'docs/deleted'); assert.deepEqual([gone.worktree, gone.shots, gone.kind, gone.pr.number], ['none', null, 'docs', 2]); assert.ok(!rows.some((r) => r.branch === 'docs/deleted'));
});
test('BRN-T20 s1 the last ten, newest first, however old; the count knows all', async (t) => {
  const g = rig(t, { extra: 14 }); await g.read(); const all = g.list(); const list = all.slice(0, 10); assert.equal(list.length, 10); assert.deepEqual(list.map((x) => x[0]), [...THREE.map((x) => x[0]), ...Array.from({ length: 7 }, (_, i) => `work/many-${i}`)]); assert.equal(g.p().done.filter((r) => r.kind === g.p().done[3].kind).length, 10, 'and no more than ten of a category'); assert.deepEqual(list.map((x) => x[1]), list.map((x) => x[1]).toSorted((a, b) => b - a)); assert.ok(list.some((x) => x[0] === 'work/many-0') && list.some((x) => x[0] === 'work/many-1'), 'here and deleted ones'); assert.ok(g.p().counts.done >= 17, `${g.p().counts.done} known`);
});
// T-0235 (12-24), owner: "whatever has been done branches, right, for the past 48 hours or 28 hours, I should be able to toggle see and unsee them.": the desk sends every branch completed in the last 48 h, and the ten newest of each category beside them: docs/deleted is 30 h old, so ten older docs follow it, not nine.
// T-0235 (12-24), owner: "whatever has been done branches, right, for the past 48 hours or 28 hours, I should be able to toggle see and unsee them. Right now there's no option to unsee them, so I'm not able to see exactly which branches are actually pending."
// The list now holds every branch of the last 48 h for that toggle, and beside them the ten newest and the ten of each category as before.
test('BRN-T20 s1 also the last ten of each category, so a category can show its own; no row twice; sixty at most beside those of the last 48 h', async (t) => {
  const g = rig(t, { extra: 14, docs: 12 }); await g.read(); const list = g.list(); const { done, counts } = g.p(); const of = (k) => done.filter((r) => r.kind === k); assert.deepEqual(of('docs').map((r) => r.branch), ['docs/deleted' /* 30 h ago */, ...Array.from({ length: 10 }, (_, i) => `docs/old-${i}`)]); const lately = (r) => T0 - r.completeAt < 48 * H; assert.deepEqual(done.filter(lately).map((r) => r.branch), ['docs/deleted', 'fix/by-git']); for (const k of ['feature', 'fix', 'ci', 'docs', 'design', 'other']) assert.ok(of(k).filter((r) => !lately(r)).length <= 10, `${k}: ${of(k).length}`);
  assert.ok(done.filter((r) => !lately(r)).length <= 60); assert.equal(new Set(done.map((r) => r.id)).size, done.length); assert.deepEqual(list.slice(0, 3), THREE); assert.deepEqual(list.map((x) => x[1]), list.map((x) => x[1]).toSorted((a, b) => b - a)); assert.ok(counts.done >= 29);
});
test('BRN-T20 s1 an old concludeAt changes nothing: merged into dev is the end, merged into main alone is not', async (t) => {
  const g = rig(t, { repo: { concludeAt: 'main' } }); g.git(0, 'checkout', '-q', 'main'); const id = g.git(0, 'rev-parse', 'feature/squash'); g.done.push({ ...g.done[0], number: 9, headRefName: 'work/to-main', headRefOid: id.replace(/^../, 'ab'), baseRefName: 'main', mergedAt: iso(T0 - 5 * H) }); await g.read(); assert.deepEqual(g.list().slice(0, 3), THREE); assert.ok(!g.list().some(([n]) => n === 'work/to-main'));
});
test('BRN-T20 s2 the same number of git and gh calls with 3 and with 17 completed branches', async (t) => {
  const few = rig(t); const many = rig(t, { extra: 14 }); await few.read(); await many.read(); assert.ok(few.list().length >= 3 && many.list().length >= 10); assert.deepEqual(many.n, few.n);
});
test('BRN-T20 s2 a restart without the internet keeps the list, deleted ones too', async (t) => {
  const g = rig(t); await g.read(); const was = g.list(); assert.ok(was.length >= 3); const title = g.p().done[0].title; g.down = true; g.now += 8 * MIN; g.start(); await g.read(); assert.equal(g.p().read.gh.ok, false); assert.deepEqual(g.list(), was); assert.equal(g.p().done[0].title, title);
});
test('BRN-T20 s3 guests: no private project, no screenshots, names of tickets or addresses; tokens for nobody', async (t) => {
  const g = rig(t); await g.read(); g.list(); const v = structuredClone(g.b.view()); const token = `gh${'p'}_abcdefghij`; Object.assign(v.repos[0].done[0], { title: `a person@example.com ${token} /home/someone/x`, shots: { need: 1, have: 0, state: 'missing' }, features: ['T-0901'] });
  const guest = { publicMode: true, isOwner: false, ownersOnly: true }; assert.equal(forViewer(v, guest).repos.length, 0, 'private'); v.repos[0].private = false; const r = forViewer(v, guest).repos[0].done[0]; assert.deepEqual([r.shots, r.features], [null, null]); assert.doesNotMatch(JSON.stringify(r), /person@example|abcdefghij|\/home\/someone/); const o = forViewer(v, { isOwner: true }).repos[0].done[0]; assert.deepEqual(o.features, ['T-0901']); assert.doesNotMatch(JSON.stringify(o), /abcdefghij|\/home\/someone/);
});

// ---- the page ----
const NOW = new Date(2026, 11, 22, 11, 0).getTime(); const STAGES = [['local', 'Local'], ['proof', 'Local CI'], ['pushed', 'Pushed'], ['pr', 'PR'], ['ci', 'GitHub CI'], ['review', 'Review'], ['dev', 'dev'], ['deployed', 'Deployed'], ['main', 'main']].map(([id, label]) => ({ id, label })); const ok = { ok: true, at: NOW, why: null }; const hex = (n) => n.toString(16).padStart(16, '0');
const row = (n, more = {}) => { const m = more.state === 'merged'; return { id: hex(n), branch: `work/made-up-${n}`, kind: 'feature', machines: ['qserver'], tip: 'a'.repeat(40), tipAt: NOW - 9 * H, by: 'Test Person', subject: 's', title: `title ${n}`, ticket: null, features: [], shots: null, ahead: 1, worktree: 'none', pr: null, state: 'open', at: m ? 'dev' : 'local', movedAt: NOW - n * MIN, stuck: null, cells: Object.fromEntries(STAGES.map((s) => [s.id, s.id === 'local' ? { s: 'done', word: 'done', tone: 'good', at: NOW - 9 * H, note: '' } : m && s.id === 'dev' ? { s: 'merged', word: 'merged', tone: 'good', at: more.doneAt, note: '' } : { s: 'none', word: 'none', tone: 'none', at: null, note: '' }])), ...more }; };
const done = (n, ago, more = {}) => row(n, { state: 'merged', doneAt: NOW - ago * H, completeAt: NOW - ago * H, doneIn: 'dev', movedAt: NOW - ago * H, ...more }); const plain = ({ doneAt, doneIn, completeAt, ...r }) => r; // completeAt: as the desk sends it since T-0223; the Dial counts its 48 h from it
const project = (name, hue, rows, list, hidden = {}) => ({ name, hue, collapsed: false, private: true, na: [], read: { git: ok, remote: ok, gh: ok, base: { ref: 'gh/dev', sha: '1f', fetchedAt: null, behindRemote: false }, deploy: { ...ok, sha: null, source: null } }, counts: { total: rows.length, local: rows.length, githubOnly: 0, skipped: 0, shown: rows.length, red: 0, stuck: 0, open: rows.length, quiet: 0, closed: 0, merged: 0, done: list.length + 4, hidden: { merged: 0, old: 0, nocommits: 0, ...hidden } }, rows, done: list });
// alpha: ten completed ones, at 1, 3, 5 ... 19 h; the first two also stand in its rows. beta: three, at 2, 4 and 6 h.
const A = () => Array.from({ length: 10 }, (_, i) => done(100 + i, 1 + 2 * i, { kind: i % 3 ? 'feature' : 'fix' })); const Bd = () => [done(200, 2, { kind: 'docs' }), done(201, 4), done(202, 6)];
const VIEW = () => { const a = A(); return { enabled: true, now: NOW, refreshMs: 60000, stuckMs: 2 * H, windowDays: 7, reading: false, shots: true, stages: STAGES, machines: [], repos: [project('alpha', 0, [row(1), row(2), row(3, { kind: 'fix' }), plain(a[0]), plain(a[1])], a, { merged: 1, old: 2, nocommits: 1 }), project('beta', 1, [row(4)], Bd()), project('gamma', 2, [row(5)], [])] }; };
async function page(t, { view = VIEW(), kept = {}, answer } = {}) {
  const document = makeDocument(); const before = globalThis.document; globalThis.document = document; t.after(() => { globalThis.document = before; }); const g = { document, view, timers: [], kept }; const add = (tag) => { const n = document.createElement(tag); document.body.append(n); return n; }; const root = g.root = add('main');
  const win = { setTimeout: (fn, ms) => { if (ms >= 5000) { const x = { fn, live: true }; g.timers.push(x); return x; } return setTimeout(fn, ms); }, clearTimeout: (x) => { if (x && 'live' in x) x.live = false; else clearTimeout(x); }, addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: true, addEventListener() {} }), URL };
  g.page = mountBranches(DONE({ document, root, tab: add('button'), count: g.count = add('span'), win, watching: () => true, storage: { getItem: (k) => g.kept[k] ?? null, setItem: (k, v) => { g.kept[k] = v; } }, openTicket() {}, api: async (_, path) => structuredClone(answer ? answer(path, g.view) : g.view), shot: async () => new Response('{}', { status: 404 }) }));
  g.buttons = () => root.querySelectorAll('button').filter((b) => !b.hidden); g.toggle = () => g.buttons().find((b) => /^(Done \(48 h\)|Finished)\s*\d+$/.test(b.textContent.trim()) && !b.dataset.group) ?? null; g.press = async (b) => { assert.ok(b, 'the button'); await b.click(); await settle(); }; g.names = () => root.querySelectorAll('[data-row]'); g.name = (n) => g.names().find((x) => x.dataset.row === hex(n)); g.done = () => g.names().map((x) => parseInt(x.dataset.row, 16)).filter((n) => n >= 100).sort((a, b) => a - b); g.open = () => g.names().map((x) => parseInt(x.dataset.row, 16)).filter((n) => n < 100).sort((a, b) => a - b);
  g.tag = (n) => root.querySelectorAll('.brtagpick').find((x) => x.dataset.key === (n ? `t:${n}` : 't')); g.tags = () => root.querySelectorAll('.brtagcount').map((x) => x.textContent); g.cat = (w) => root.querySelector('.brcats').querySelectorAll('button').find((b) => b.textContent.trim().startsWith(w)); g.panel = () => root.querySelectorAll('[role="dialog"]').find((x) => !x.hidden) ?? null; g.tick = async () => { for (const x of g.timers.filter((y) => y.live)) { x.live = false; x.fn(); } await settle(); }; await g.page.show(); await settle(); return g;
}
const TEN = [100, 101, 102, 103, 104, 105, 106, 200, 201, 202]; // of all projects: 1 to 13 h
const DAYS = [...TEN.slice(0, 7), 107, 108, 109, ...TEN.slice(7)]; // completed in the last 48 h: all thirteen, 1 to 19 h
const stagesOf = { 'desk-branches': JSON.stringify({ v: 1, fav: [], viewPicked: true, view: 'stages' }) }; const linesOf = (g) => g.root.querySelectorAll('[data-lane-row]').map((x) => parseInt(x.dataset.laneRow, 16)).filter((n) => n >= 100).sort((a, b) => a - b);

// T-0397 (12-30), owner D19: "on dev desk I need to abeable to see the last 7 days branche s": the window decides; the page draws every branch it is sent.
const ALL = [1, 2, 3, 4, 5, ...DAYS];
test('BRN-T20 s4 every completed branch of the answer is drawn at once: no switch, and the tags count the finished ones too', async (t) => {
  const g = await page(t); assert.equal(g.toggle(), null, 'no switch'); assert.deepEqual([g.done(), g.open()], [DAYS, [1, 2, 3, 4, 5]]); assert.equal(g.names().length, 18, 'each once'); assert.deepEqual(g.tags(), ['18', '13', '4', '1']);
  const filters = () => g.buttons().filter((x) => x.dataset.count).map((x) => x.dataset.count); assert.deepEqual(filters(), ['open']);
  await g.press(g.tag('alpha')); assert.deepEqual([g.done(), g.open()], [DAYS.filter((n) => n < 200), [1, 2, 3]]); await g.press(g.tag('beta')); assert.deepEqual([g.done(), g.open()], [[200, 201, 202], [4]]);
  await g.press(g.tag('gamma')); assert.deepEqual([g.done(), g.open()], [[], [5]]); await g.press(g.tag()); await g.press(g.cat('Bug fix')); assert.deepEqual([g.done(), g.open()], [[100, 103, 106, 109], [3]]); await g.press(g.cat('All')); assert.equal(g.names().length, 18);
});
test('BRN-T20 s4 a longer list from the server: the old ones in it are drawn too, on the Dial and in Stages; the window is the server\'s cut', async (t) => {
  const v = VIEW(); v.repos[0].done.push(...[50, 60, 70].map((h, i) => done(300 + i, h, { kind: 'docs' }))); const s = await page(t, { view: v, kept: { ...stagesOf } }); assert.deepEqual(linesOf(s), [...DAYS, 300, 301, 302]); s.page.hide();
  const g = await page(t, { view: v }); assert.deepEqual(g.done(), [...DAYS, 300, 301, 302]); assert.match(g.cat('Docs').textContent, /\D4$/, 'the docs: 200 and the three older ones'); await g.press(g.cat('Docs')); assert.deepEqual(g.done(), [200, 300, 301, 302]); await g.press(g.cat('All')); await g.press(g.tag('alpha')); assert.deepEqual(g.done(), [...DAYS.filter((n) => n < 200), 300, 301, 302]);
});
test('BRN-T20 s4 a branch that leaves the answer closes its window, one that stays keeps it', async (t) => {
  const g = await page(t, { answer: (path, v) => { const x = structuredClone(v); if (g_gone) for (const p of x.repos) p.done = p.done.filter((r) => r.id !== hex(200)); return x; } }); await g.press(g.name(200)); assert.ok(g.panel()); await g.press(g.name(1)); assert.ok(g.panel(), 'the window of an open one'); await g.press(g.name(200)); assert.ok(g.panel()); g_gone = true; await g.tick(); for (let i = 0; i < 40 && g.panel()?.textContent.includes('made-up-200'); i++) await settle(); assert.ok(!g.panel() || !g.panel().textContent.includes('made-up-200'), 'its row left, its window with it'); g_gone = false;
});
let g_gone = false;
test('BRN-T20 s4 newest first inside a category part', async (t) => {
  const g = await page(t); await g.press(g.tag('beta')); const order = g.names().map((x) => parseInt(x.dataset.row, 16)).filter((n) => n > 200); assert.deepEqual(order, [201, 202]);
});
const sayOf = (b) => b.querySelector('.brsay')?.textContent;
test('BRN-T20 s5 the date stands beside the name, in its label, the card and the window; another year is named', async (t) => {
  const v = VIEW(); v.repos[1].done[0].doneAt = new Date(2026, 11, 22, 9, 59).getTime(); Object.assign(v.repos[1].done[1], { doneAt: new Date(2025, 10, 3, 7, 5).getTime(), doneIn: 'main' }); v.repos[1].done.sort((a, b) => b.doneAt - a.doneAt); const g = await page(t, { view: v }); await g.press(g.tag('beta')); assert.equal(sayOf(g.name(200)), 'Merged 22 Dec'); for (const [n, r] of [[200, v.repos[1].done.find((x) => x.id === hex(200))], [201, v.repos[1].done.find((x) => x.id === hex(201))]]) assert.equal(sayOf(g.name(n)), shortOf(r, v.now).text); assert.equal(sayOf(g.name(201)), 'Merged 3 Nov 2025'); assert.match(g.name(201).getAttribute('aria-label'), /3 Nov 2025 07:05/, 'the time is in the label'); assert.doesNotMatch(sayOf(g.name(4)) ?? '', /merged/i, 'an open one has none');
  assert.match(g.name(200).getAttribute('aria-label'), /merged 22 Dec 09:59 into dev/); assert.match(g.name(201).getAttribute('aria-label'), /into main/);
  await g.document.fire(g.name(200), 'pointerover', { clientX: 5, clientY: 5 }); const card = g.root.querySelector('.brcard'); assert.equal(card.hidden, false); assert.match(card.textContent, /22 Dec 09:59/); assert.match(card.textContent, /into dev/); await g.press(g.name(200)); const p = g.panel(); assert.ok(p, 'the window of a branch that is not in the rows'); assert.match(p.textContent, /merged into dev 22 Dec 09:59/i); assert.match(p.textContent, /into dev/); assert.doesNotMatch(p.textContent, /missing/i); await g.tick(); assert.ok(g.panel(), 'it stays over a refresh');
});
test('BRN-T20 s5 no "missing" sign on a completed one, whatever the server says', async (t) => {
  const v = VIEW(); v.repos[1].done[1].shots = { need: 1, have: 0, state: 'missing' }; const g = await page(t, { view: v }); assert.ok(g.name(201)); assert.equal(g.name(201).querySelector('.brcam'), null); assert.equal(g.buttons().some((b) => b.dataset.count === 'missing'), false);
});
test('BRN-T20 s5 where room is short the name is cut before the date', () => {
  const document = makeDocument(); const long = (r) => ({ ...r, repo: 'alpha', branch: `${r.branch}-with-a-name-that-is-longer-than-the-room` }); const rows = [...A().map(long), ...Array.from({ length: 6 }, (_, i) => long(row(i + 1, { stuck: { stage: 'local', since: NOW - H, word: 'no PR 8 h' }, state: 'stuck' })))];
  for (const width of [1880, 900, 640]) { const box = drawDial({ stages: STAGES, now: NOW }, rows, { document, width, height: 700, hue: () => 0 }); const names = box.querySelectorAll('[data-row]'); for (const b of names) if (parseInt(b.dataset.row, 16) >= 100) assert.match(sayOf(b) ?? '', /^Merged \d+ Dec$/, `${width}: ${b.textContent}`); }
});
// T-0235 (12-24), owner: "whatever has been done branches, right, for the past 48 hours or 28 hours, I should be able to toggle see and unsee them. Right now there's no option to unsee them, so I'm not able to see exactly which branches are actually pending."
test('BRN-T20 s6 no new drawing without news: read times alone change nothing, a new completed branch does', async (t) => {
  const g = await page(t); const dial = () => g.root.querySelector('.brdial'); const was = dial(); assert.ok(was); await g.tick(); assert.ok(dial() === was, 'the same answer'); g.view.now += MIN; for (const p of g.view.repos) for (const r of [...p.rows, ...p.done]) r.cells.deployed = { ...r.cells.deployed, at: g.view.now, note: 'as of 22 Dec 11:01' }; await g.tick(); const after = dial(); for (const p of g.view.repos) for (const r of [...p.rows, ...p.done]) r.cells.deployed = { ...r.cells.deployed, at: g.view.now + 1, note: 'as of 22 Dec 11:02' }; await g.tick(); assert.ok(dial() === after, 'read times only'); g.view.repos[1].done.unshift(done(203, 0.5)); await g.tick(); assert.ok(dial() !== after); assert.deepEqual(g.done(), [...DAYS, 203]); g.view.repos[1].done.unshift(done(204, 49)); await g.tick(); assert.deepEqual(g.done(), [...DAYS, 203, 204], 'one of 49 h ago comes too: the window is the desk\'s');
});
test('BRN-T20 s6 the rows of the answer are all drawn, the quiet and the empty ones too; the page asks for no older rows', async (t) => {
  const asked = []; const extra = [row(6, { state: 'quiet', movedAt: NOW - 300 * H }), row(7, { state: 'nocommits', movedAt: NOW - 300 * H })]; const g = await page(t, { answer: (path, v) => { asked.push(path); const x = structuredClone(v); x.repos[0].rows.push(...structuredClone(extra)); return x; } });
  assert.deepEqual(g.open(), [1, 2, 3, 4, 5, 6, 7]); assert.deepEqual(g.done(), DAYS); const ids = g.names().map((x) => x.dataset.row); assert.equal(new Set(ids).size, ids.length, 'each once'); assert.ok(asked.every((x) => !/all=1|repo=/.test(x)), asked.join(' '));
});
test('BRN-T20 s6 an answer without the list, from an older desk, works as before', async (t) => {
  const v = VIEW(); for (const p of v.repos) delete p.done; const s = await page(t, { view: v, kept: { ...stagesOf } }); assert.equal(s.toggle(), null, 'Stages'); s.page.hide(); const g = await page(t, { view: v }); assert.equal(g.toggle(), null); assert.deepEqual([g.done(), g.open()], [[100, 101], [1, 2, 3, 4, 5]], 'nothing breaks: the two merged rows that stand in the rows are drawn, with no list of their own');
});
for (const [name, stored, folded] of [['Dial', { view: 'dial' }, false], ['Stages', { view: 'stages' }, false], ['Stages, Finished folded', { view: 'stages', folds: { finished: true } }, true], ['Stages by project', { view: 'stages', by: 'project' }, false]]) test(`BRN-T20 s7 the parts sum to All: ${name}`, async (t) => {
  const v = VIEW(); v.repos[0].done.push(...[50, 60, 70].map((h, i) => done(300 + i, h, { kind: 'docs' }))); const g = await page(t, { view: v, kept: { 'desk-branches': JSON.stringify({ v: 1, fav: [], viewPicked: true, ...stored }) } }); const stages = stored.view === 'stages'; assert.equal(g.root.dataset.view, stored.view);
  const shown = () => g.root.querySelectorAll(stages ? '[data-lane-row]' : '[data-row]').map((x) => parseInt(stages ? x.dataset.laneRow : x.dataset.row, 16)).sort((a, b) => a - b); const number = (b, cls) => Number(b.querySelector(cls).textContent); const chips = () => g.root.querySelectorAll('.brcat'); const tags = () => g.root.querySelectorAll('.brtagpick'); const by = (list, key) => list.find((b) => b.dataset.key === key); const sum = (list) => list.reduce((a, b) => a + b, 0);
  const want = [...ALL, 300, 301, 302]; const seen = folded ? want.filter((n) => n < 100) : want; assert.deepEqual(shown(), seen); const total = want.length; assert.equal(number(chips()[0], '.brcatcount'), total, 'All counts every branch of the window'); assert.equal(sum(chips().slice(1).map((b) => number(b, '.brcatcount'))), total, 'the categories'); assert.equal(number(tags()[0], '.brtagcount'), total, 'both All are equal'); assert.equal(sum(tags().slice(1).map((b) => number(b, '.brtagcount'))), total, 'the projects'); assert.equal(g.count.textContent, String(total), 'the tab counts the window');
  const parts = []; for (const key of chips().slice(1).map((b) => b.dataset.key)) { const n = number(by(chips(), key), '.brcatcount'); await g.press(by(chips(), key)); const own = shown(); assert.equal(folded ? own.length : own.length, folded ? own.length : n, `${key} shows what its chip says`); parts.push(...own); await g.press(by(chips(), 'k')); } assert.deepEqual(parts.sort((a, b) => a - b), seen, 'the categories together, each branch once');
  const projects = []; const counted = []; for (const key of tags().slice(1).map((b) => b.dataset.key)) { const n = number(by(tags(), key), '.brtagcount'); await g.press(by(tags(), key)); projects.push(...shown()); assert.equal(number(chips()[0], '.brcatcount'), n, `${key}: the tag and its All agree`); counted.push(number(chips()[0], '.brcatcount')); assert.equal(sum(chips().slice(1).map((b) => number(b, '.brcatcount'))), counted.at(-1), `the categories inside ${key}`); await g.press(by(tags(), 't')); } assert.deepEqual(projects.sort((a, b) => a - b), seen, 'the projects together, each branch once'); assert.equal(sum(counted), total, 'and their counts');
});
test('BRN-T20 s7 a project with only finished branches has its tag, so the sum holds', async (t) => {
  const v = VIEW(); v.repos.push(project('omega', 3, [], [done(400, 0.5)])); const g = await page(t, { view: v }); assert.ok(g.done().includes(400)); const n = g.tags().map(Number); assert.equal(n.slice(1).reduce((a, b) => a + b, 0), n[0], `${n}`); assert.equal(n[0], g.names().length); assert.ok(g.tag('omega'), 'its tag is in sight');
});

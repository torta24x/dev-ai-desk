// BWN-T5 [sev:high] Dev Desk T-0397 (D19): GET /api/branches?window=: the contract, who sees what, and the plain answer unchanged.
// Owner words (2026-12-30, verbatim): "on dev desk I need to abeable to see the last 7 days branche s"
// BWN-T5 s1 a window answers 200 with window.id and per repo counts.window; each other value, an empty one, a repeated one, and one beside repo= or all= answers 400 bad_query.
// BWN-T5 s2 no window: the answer has none of the new keys, and it equals what the reader's own view gives, through the route and through the server.
// BWN-T5 s3 forViewer holds for a window: paths and tokens masked for everyone, e-mail too for a guest, private projects out for a guest.
// BWN-T5 s4 a guest: no tag-only row, no ledger row, no closed or other-base row, no tag name, no archived kind; his rows do not shrink because private projects have 450 newer ones.
// BWN-T5 s5 an owner: the 400 cut over all projects, total = sent + more per project.
// BWN-T5 s6 ownersOnly false: a guest gets every project, still no tag and no ledger row.
// BWN-T5 s7 through the real server: 200, json, the same contract; a bad value is 400.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../src/store.mjs';
import * as SERVER from '../src/server.mjs';
import { DAY, GUEST, H, MIN, NOW, allRows, box, byBranch, desk, namesOf, repoOf, repoRow } from './helpers/bwn-box.mjs';

const cleanups = []; after(() => { for (const f of cleanups.reverse()) f(); });
const RISKY = 'T-0911 fix /home/someone/proj for dev@example.com with ghp_abcdef123456';
const memo = {};
// big = alpha and a private project with 450 newer branches; alone = alpha only (what an owner sees of alpha with nothing to cut).
function world(vault = true) {
  memo[vault] ??= (async () => {
    const t = { after: (f) => cleanups.push(f) };
    const x = box(t, 'bwn-t5-'); x.init('alpha'); x.remote('alpha'); x.push('alpha', ['main'], NOW - 8 * DAY);
    const live = (b, cutAt, at, msg = `T-0912 on ${b}`) => { x.cut('alpha', b, 'main', cutAt); const s = x.commit('alpha', msg, at); x.leave('alpha', at); x.push('alpha', [b], at); return s; };
    live('work/open-one', NOW - 2 * DAY, NOW - DAY, RISKY); live('work/doomed', NOW - 3 * DAY, NOW - 3 * DAY);
    x.tagged('alpha', 'archive/work/tag-only', NOW - 3 * DAY); x.tagged('alpha', 'archive/work/open-one-1223', NOW - 4 * DAY); x.tagged('alpha', 'archive/work/annotated-secret', NOW - 3 * DAY, { annotated: true, tagAt: NOW - 2 * DAY });
    const head = (n) => x.git('alpha', ['commit-tree', x.git('alpha', ['rev-parse', 'main^{tree}']), '-p', 'main', '-m', n], NOW - 4 * DAY);
    const prs = { alpha: [
      { number: 51, branch: 'work/merged-gone', head: head('mg'), base: 'main', state: 'merged', mergedAt: NOW - 2 * DAY },
      { number: 52, branch: 'work/closed-gone', head: head('cg'), base: 'main', state: 'closed', closedAt: NOW - 2 * DAY },
      { number: 53, branch: 'work/other-base', head: head('ob'), base: 'release/x', state: 'merged', mergedAt: NOW - 2 * DAY },
    ] };
    const repos = [repoRow(x, 'alpha', { remote: 'gh', github: 'acme/alpha', private: false })];
    if (vault) { x.init('vault'); x.bulk('vault', { heads: Array.from({ length: 1100 }, (_, i) => [`secret/b${i}`, NOW - H - i * MIN]), tags: [['archive/secret/tag-only', NOW - 2 * DAY]] }); repos.push(repoRow(x, 'vault')); }
    const d = desk(t, x, repos, { prs });
    await d.read(); x.git('alpha', ['branch', '-q', '-D', 'work/doomed']); x.git('alpha', ['push', '-q', 'gh', ':work/doomed']); await d.read(); await d.read(); // work/doomed: two misses
    return { x, d };
  })();
  return memo[vault];
}
const GUEST_ONLY = { ...GUEST, ownersOnly: true };
const NOT_FOR_GUESTS = ['work/tag-only', 'work/doomed', 'work/closed-gone', 'work/other-base', 'work/annotated-secret'];

test('BWN-T5 s1 the contract: 200 with the window id and the counts; 400 for the rest', async (t) => {
  const { d } = await world(); void t;
  for (const id of ['today', '7', '30', 'all']) { const r = await d.route(`window=${id}&peek=1`); assert.equal(r.status, 200, id); assert.deepEqual(r.body.window, { id }, id); for (const p of r.body.repos) assert.ok(Number.isInteger(p.counts.window.total) && Number.isInteger(p.counts.window.more) && Number.isInteger(p.counts.window.archived), `${id} ${p.name}`); }
  const wrong = await d.route('repo=nowhere'); assert.equal(wrong.status, 400);
  for (const q of ['window=', 'window=4', 'window=01', 'window=week', 'window=ALL', 'window=Today', 'window=7d', 'window=07', 'window=-7', 'window=7.0', 'window=%207', 'window=__proto__', 'window=7&window=30', 'window=7&window=7', 'window=7&all=1', 'window=7&repo=alpha', 'window=7&repo=alpha&all=1', 'window=all&repo=alpha&all=1']) {
    const r = await d.route(q); assert.equal(r.status, 400, q); assert.deepEqual(r.body, wrong.body, `${q}: the same words as any other bad address`); assert.equal(r.body.error, 'bad_query', q);
  }
  assert.equal((await d.route('peek=1')).status, 200); assert.equal((await d.route('repo=alpha&all=1&peek=1')).status, 200, 'the kin read of the chat still works');
});

test('BWN-T5 s2 no window: none of the new keys, the same as the reader\'s own view', async () => {
  const { d } = await world();
  for (const q of ['peek=1', 'repo=alpha&all=1', 'repo=alpha&all=1&peek=1']) {
    const r = await d.route(q); assert.equal(r.status, 200, q); const a = r.body;
    assert.equal('window' in a, false, `${q}: no window`);
    for (const p of a.repos) { assert.equal('window' in p.counts, false, `${q} ${p.name}`); assert.equal('attention' in p.counts, false); for (const row of [...p.rows, ...(p.done ?? [])]) for (const k of ['when', 'gone', 'light']) assert.equal(k in row, false, `${q}: ${row.branch} has ${k}`); }
    const own = d.b.view(q.startsWith('repo=alpha&all=1') ? { repo: 'alpha', all: true } : undefined);
    assert.deepEqual(a.repos.map((p) => [p.name, p.rows.length, (p.done ?? []).length]), own.repos.map((p) => [p.name, Math.min(p.rows.length, 800), (p.done ?? []).length]), q); // the plain answer keeps its own cut at 800 rows
  }
  // The keys of a plain row, as they were before D19 (read from the unchanged code): nothing is added to them.
  const plain = (await d.route('peek=1')).body, live = repoOf(plain).rows.find((r) => r.branch === 'work/open-one'), done = repoOf(plain).done.find((r) => r.branch === 'work/merged-gone');
  assert.deepEqual(Object.keys(live).sort(), ['about', 'ahead', 'at', 'branch', 'by', 'cells', 'features', 'id', 'kind', 'machines', 'movedAt', 'origin', 'pr', 'runs', 'shots', 'state', 'stuck', 'subject', 'ticket', 'tip', 'tipAt', 'title', 'trail', 'worktree']);
  assert.deepEqual(Object.keys(done).sort(), ['about', 'ahead', 'at', 'branch', 'by', 'cells', 'complete', 'completeAt', 'doneAt', 'doneIn', 'features', 'id', 'kind', 'machines', 'movedAt', 'origin', 'pr', 'recent', 'runs', 'shots', 'state', 'stuck', 'subject', 'ticket', 'tip', 'tipAt', 'title', 'trail', 'usedAt', 'worktree']);
  assert.deepEqual(Object.keys(repoOf(plain)).sort(), ['counts', 'done', 'hue', 'na', 'name', 'private', 'read', 'rows']);
  const noTag = plain; assert.doesNotMatch(JSON.stringify(noTag), /tag-only|annotated-secret/, 'a tag is not in the plain answer');
});

test('BWN-T5 s3 forViewer holds: paths and tokens masked for all, e-mail for a guest, no private project for a guest', async () => {
  const { d } = await world(false), big = (await world()).d; const owner = await d.window('7'), guest = await big.window('7', GUEST_ONLY); // the owner's answer of alpha is not cut here
  for (const [who, a] of [['owner', owner], ['guest', guest]]) { const text = JSON.stringify(a); assert.doesNotMatch(text, /\/home\/someone/, who); assert.doesNotMatch(text, /ghp_abcdef/, who); assert.match(text, /\[path\]/, who); assert.match(text, /\[token\]/, who); }
  assert.match(JSON.stringify(owner), /dev@example\.com/, 'an owner keeps the address'); assert.doesNotMatch(JSON.stringify(guest), /dev@example\.com|@example\.com/, 'a guest does not');
  assert.match(JSON.stringify(guest), /\[email\]/);
  assert.deepEqual(guest.repos.map((p) => p.name), ['alpha'], 'the private project is not there'); assert.doesNotMatch(JSON.stringify(guest), /vault|secret\//);
  assert.equal(guest.shots, false);
});

test('BWN-T5 s4 a guest: no tag, no ledger row, no private count, no row lost to private rows', async () => {
  const { d } = await world(), alone = (await world(false)).d;
  const owner = await alone.window('all'); for (const n of NOT_FOR_GUESTS) assert.equal(byBranch(owner, n).length, 1, `the owner has a row ${n}`);
  await d.window('all'); // the owner asks first, so an answer kept for him is there to be handed on
  const guest = await d.window('all', GUEST_ONLY), same = await alone.window('all', GUEST_ONLY), g = namesOf(guest);
  for (const n of NOT_FOR_GUESTS) { assert.equal(g.includes(n), false, `a guest gets no row ${n}`); assert.equal(namesOf(same).includes(n), false, `${n}, also with no private project`); }
  assert.doesNotMatch(JSON.stringify(guest), /tag-only|annotated-secret|"gone":"archived"|"kind":"archived/, 'no tag name and no archived word');
  assert.deepEqual(allRows(guest).filter((r) => r.state === 'gone' || ['archived', 'archived-commit', 'deleted'].includes(r.when?.kind)).map((r) => r.branch), [], 'no row of a guest comes from a tag or the ledger, or is dated by one');
  assert.equal(byBranch(guest, 'work/merged-gone')[0].when.kind, 'merged', 'a merged and deleted branch keeps its merge date for a guest');
  for (const n of ['work/open-one', 'work/merged-gone']) assert.equal(byBranch(guest, n).length, 1, `a guest still sees ${n}`);
  assert.notEqual(byBranch(guest, 'work/open-one')[0].when.kind, 'archived', 'a tag of the same name dates nothing for a guest');
  const key = (a) => allRows(a).map((r) => [r.branch, r.state, r.when.kind, r.when.at]).sort(), p = repoOf(guest);
  assert.deepEqual(key(guest), key(same), 'the same rows with 1,100 newer private ones as with none');
  assert.deepEqual(p.counts.window, repoOf(same).counts.window, 'and the same counts'); assert.equal(p.counts.window.more, 0); assert.equal(p.counts.window.total, p.rows.length + p.done.length, 'his total counts his rows only');
  assert.deepEqual(guest.window, { id: 'all' }, 'no top-level count that carries a private number');
});

test('BWN-T5 s5 an owner: the 1,000 cut over all projects; total and more leave archived-only rows out', async () => {
  const { d } = await world(); const a = await d.window('all'); let sent = 0;
  const isArchived = (r) => r.state === 'gone' && r.gone === 'archived' && ['archived', 'archived-commit'].includes(r.when.kind);
  for (const p of a.repos) { const rows = [...p.rows, ...p.done]; sent += rows.length; assert.equal(p.counts.window.total, rows.filter((r) => !isArchived(r)).length + p.counts.window.more, `${p.name}: total = sent (without archived-only) + more`); }
  assert.equal(sent, 1000, 'the cap'); assert.deepEqual(namesOf(a, 'vault'), Array.from({ length: 1000 }, (_, i) => `secret/b${i}`).sort(), 'the newest 1000, oldest cut first');
  assert.equal(repoOf(a, 'alpha').rows.length + repoOf(a, 'alpha').done.length, 0, 'older rows are cut first');
  assert.deepEqual([repoOf(a, 'vault').counts.window.total, repoOf(a, 'vault').counts.window.more, repoOf(a, 'vault').counts.window.archived], [1101, 101, 1], 'vault: 1,100 live and main, the 101 oldest cut, one tag apart');
  assert.equal(repoOf(a, 'alpha').counts.window.archived, 2, 'alpha: two tag-only branches (tag-only and annotated-secret)'); assert.ok(repoOf(a, 'alpha').counts.window.more >= 5);
});

test('BWN-T5 s6 ownersOnly false: a guest sees every project, still no tag and no ledger row', async () => {
  const { d } = await world(); const a = await d.window('all', { ...GUEST, ownersOnly: false });
  assert.deepEqual(a.repos.map((p) => p.name).sort(), ['alpha', 'vault']);
  assert.doesNotMatch(JSON.stringify(a), /tag-only|annotated-secret|"gone":"archived"|"kind":"archived/); for (const n of NOT_FOR_GUESTS) assert.equal(namesOf(a).includes(n), false, n);
  assert.equal(allRows(a).some((r) => r.state === 'gone' || r.gone), false);
});

test('BWN-T5 s7 through the real server: the same contract on the wire', async (t) => {
  const { d } = await world(); const CFG = { users: ['owner1'], owners: ['owner1'], agents: [], maxBuilding: 8, similarAt: 0.5, models: {}, branches: { enabled: true, repos: [] } };
  const server = SERVER.createDeskServer(openStore(':memory:', CFG), { branches: d.b }); await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const get = async (q) => { const res = await fetch(`http://127.0.0.1:${server.address().port}/api/branches${q}`, { headers: { 'x-desk-user': 'owner1' } }); const text = await res.text(); return { status: res.status, type: res.headers.get('content-type'), json: JSON.parse(text) }; };
  const a = await get('?window=7&peek=1'); assert.equal(a.status, 200); assert.match(a.type, /json/); assert.deepEqual(a.json.window, { id: '7' }); assert.ok(repoOf(a.json).counts.window.total >= 0);
  const r = await get('?window=4'); assert.equal(r.status, 400); assert.equal(r.json.error, 'bad_query');
  const plain = await get('?peek=1'); assert.equal(plain.status, 200); assert.equal('window' in plain.json, false);
});

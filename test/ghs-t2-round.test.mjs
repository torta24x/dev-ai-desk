// GHS-T2 [sev:high] Dev Desk T-0406: a round of the GitHub board sync against a made-up GitHub, with the real ticket store.
// Owner words (2026-12-31, verbatim): "a copy and a two-way sync with both of the board and the GitHub"; answers: "Q3: A / Q4: A / Q5: B"
// GHS-T2 s1 mode read writes nothing and says how much it would. s2 open tickets of the chosen repos get one issue and one card each; a second round writes nothing. s3 a stop between the issue and its record makes no second issue.
// GHS-T2 s4 a move on the desk goes to the card; done closes the issue. s5 a move on GitHub goes through the rules of the desk: a good one moves the ticket, a refused one puts the card back and says why, once.
// GHS-T2 s6 Done on GitHub never closes a ticket: it waits for the owner; a move by the owner puts the card right; closing by the owner ends the wait. s7 an issue made after the start becomes an inbox ticket, an old one or one of a stranger does not, and its text stays on GitHub.
// GHS-T2 s12 two accounts: each has its own board, made when its first ticket goes out (31 Dec: a board shows torta24x no private issue of the other account); an account that cannot be read for a while loses no card.
// GHS-T2 s8 an account that is not signed in, or has no board permission, stops only its own repos and is named. s9 a card that is gone never deletes a ticket. s10 the limit of writes for an hour; a refusal of GitHub makes it wait. s11 a repo that turns public loses its acceptance text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../src/store.mjs';
const S = await import('../src/gh-sync.mjs').catch((e) => ({ missing: e.message }));
const START = '2026-12-31T00:00:00Z';

// one made-up GitHub for all accounts
function hub() {
  const g = { repos: {}, issues: new Map(), items: new Map(), fields: null, comments: [], writes: 0, fail: null, boards: {}, n: 0 };
  g.repo = (login, name, more = {}) => { (g.repos[login] ??= []).push({ id: `R_${name}`, name: `${login}/${name}`, private: true, archived: false, fork: false, issues: true, at: '2026-01-01T00:00:00Z', ...more }); };
  g.person = (login, scopes = ['repo', 'project']) => {
    const w = (f) => async (...a) => { if (g.fail) throw g.fail; g.writes++; return f(...a); };
    return { login, whoami: async () => { if (scopes === null) throw Object.assign(new Error('out'), { why: 'signed out' }); return { login, scopes }; }, repos: async () => structuredClone(g.repos[login] ?? []), findBoard: async () => g.boards[login] ?? null, makeBoard: w(async (title) => (g.boards[login] = { id: `B_${login}`, title, url: `https://github.com/users/${login}/projects/1` })), prepare: async () => ({ open: g.openBoard === true }),
      createDraft: w(async (b, { title, body }) => { const id = `D${++g.n}`; g.issues.set(id, { id, repo: null, number: null, title, body, closed: false, draft: true, url: `https://github.com/users/${login}/projects/1/views/1?pane=issue&itemId=${g.n}` }); g.items.set(`C${id}`, { id: `C${id}`, issue: id, board: b.id, status: null }); if (g.dieAfterIssue) { g.dieAfterIssue = false; throw Object.assign(new Error('cut'), { why: 'timeout' }); } return { issue: id, item: `C${id}`, number: null, url: g.issues.get(id).url }; }),
      editDraft: w(async (id, v) => { const i = g.issues.get(id); assert.equal(i.draft, true); Object.assign(i, v); }), setTexts: w(async (_b, rows) => { assert.ok(rows.length <= 20, 'twenty cards in one request at most'); for (const { item, ...v } of rows) Object.assign(g.items.get(item), v); }),
      items: async (b) => [...g.items.values()].filter((x) => !x.gone && x.board === b.id).map((x) => { const i = g.issues.get(x.issue); return { item: x.id, issue: i.id, repo: i.repo, number: i.number, title: i.title, closed: i.closed, status: x.status, url: i.url, ...(i.draft ? { draft: true, body: i.body } : {}) }; }),
      createIssue: w(async ({ repo, title, body }) => { const id = `I${++g.n}`; const name = Object.values(g.repos).flat().find((r) => r.id === repo).name; g.issues.set(id, { id, repo: name, number: g.n, title, body, closed: false, at: new Date().toISOString(), author: login, url: `https://github.com/${name}/issues/${g.n}` }); if (g.dieAfterIssue) { g.dieAfterIssue = false; throw Object.assign(new Error('cut'), { why: 'timeout' }); } const i = g.issues.get(id); return { issue: id, number: i.number, url: i.url, item: null }; }),
      addItem: w(async (b, issue) => { const had = [...g.items.values()].find((x) => x.issue === issue && !x.gone); if (had) return had.id; const id = `C${issue}`; g.items.set(id, { id, issue, board: b.id, status: null }); return id; }), setCard: w(async (_b, item, v) => { if (v.state) g.items.get(item).status = S.WORDS[v.state]; for (const k of ['key', 'repo', 'agent']) if (v[k]) g.items.get(item)[k] = v[k]; }),
      editIssue: w(async (id, v) => { const i = g.issues.get(id); assert.ok(!i.draft, 'a draft card is no issue'); if (v.title !== undefined) i.title = v.title; if (v.body !== undefined) i.body = v.body; if (v.closed !== undefined) i.closed = v.closed; }), comment: w(async (id, text) => { g.comments.push([id, text]); }), recent: async (repo) => [...g.issues.values()].filter((i) => i.repo === repo).map((i) => ({ issue: i.id, number: i.number, title: i.title, body: i.body, author: i.author, at: i.at, closed: i.closed, url: i.url })) };
  };
  return g;
}
function world(t, { mode = 'write', people = null, cfg = {} } = {}) {
  assert.equal(S.missing, undefined); const dir = mkdtempSync(join(tmpdir(), 'ghs2-')); t.after(() => rmSync(dir, { recursive: true, force: true })); const config = { users: ['ann', 'manager'], owners: ['ann'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {} };
  const store = openStore(join(dir, 'd.sqlite'), config); const g = hub(); g.repo('one1', 'alpha'); g.repo('one1', 'other'); const clock = { now: Date.parse('2026-12-31T10:00:00Z') };
  const clients = people ? people(g) : [g.person('one1')]; const open = () => S.openGhSync({ store, clients, file: join(dir, 'gh.sqlite'), now: () => clock.now, wait: async () => {}, log: () => {}, config: { mode, repos: ['one1/alpha'], newAfter: START, board: 'Dev Desk', user: 'manager', perHour: 400, ...cfg } });
  const w = { store, g, clock, clients, open, sync: open(), t: (name, more = {}) => store.createTicket({ name, repo: 'alpha', ownerWords: 'said', prompt: 'p', ...more }, 'manager'), card: (key) => { const l = w.sync.status().links[key]; const i = [...g.issues.values()].find((x) => x.url === l?.url); const c = i && [...g.items.values()].find((x) => x.issue === i.id); return i ? { i, c } : null; }, round: async () => { clock.now += 60_000; return w.sync.round(); } };
  return w;
}

test('GHS-T2 s1 read only', async (t) => { const w = world(t, { mode: 'read' }); w.t('A'); w.t('B', { repo: 'other' }); w.t('C', { repo: 'nowhere' }); await w.round(); assert.equal(w.g.writes, 0); const s = w.sync.status(); assert.equal(s.toCreate, 1); assert.equal(s.mode, 'read'); });
test('GHS-T2 s2 one issue and one card each, and no second one', async (t) => {
  const w = world(t); const a = w.t('A', { acceptance: 'It works' }); w.t('B'); w.t('Else', { repo: 'other' }); await w.round(); assert.equal(w.g.issues.size, 2); const c = w.card(a.key); assert.equal(c.i.title, 'A'); assert.match(c.i.body, /It works/); assert.equal(c.c.status, 'Inbox'); assert.equal(c.c.key, a.key);
  const n = w.g.writes, at = w.store.get(a.key).updatedAt; await w.round(); await w.round(); assert.equal(w.g.writes, n, 'nothing new: nothing written'); assert.equal(w.store.get(a.key).updatedAt, at, 'the ticket is not touched'); w.sync = w.open(); await w.round(); assert.equal(w.g.writes, n, 'nor after a restart');
});
test('GHS-T2 s3 a stop in the middle', async (t) => { const w = world(t); const a = w.t('A'); w.g.dieAfterIssue = true; await w.round(); assert.equal(w.g.issues.size, 1); w.sync = w.open(); await w.round(); await w.round(); assert.equal(w.g.issues.size, 1, 'the issue is found by its mark'); assert.equal(w.card(a.key).c.status, 'Inbox'); });
test('GHS-T2 s4 from the desk', async (t) => {
  const w = world(t); const a = w.t('A', { fields: {} }); await w.round(); w.store.update(a.key, { name: 'A two', fields: { repeatCheck: 'clear' } }, 'manager'); w.store.move(a.key, 'ready', 'manager'); await w.round(); assert.equal(w.card(a.key).i.title, 'A two'); assert.equal(w.card(a.key).c.status, 'Ready');
  const b = w.t('B'); await w.round(); w.store.move(b.key, 'duplicate', 'manager', { duplicateOf: a.key }); await w.round(); assert.equal(w.card(b.key).i.closed, true); assert.equal(w.card(b.key).c.status, 'Duplicate'); const n = w.g.writes; await w.round(); assert.equal(w.g.writes, n);
});
test('GHS-T2 s5 from GitHub, through the rules of the desk', async (t) => {
  const w = world(t); const a = w.t('A'), b = w.t('B'); w.store.update(a.key, { fields: { repeatCheck: 'clear' } }, 'manager'); await w.round(); w.card(a.key).c.status = 'Ready'; w.card(a.key).i.title = 'A by hand'; w.card(b.key).c.status = 'Review'; await w.round();
  assert.equal(w.store.get(a.key).status, 'ready'); assert.equal(w.store.get(a.key).name, 'A by hand'); assert.equal(w.store.get(b.key).status, 'inbox'); assert.equal(w.card(b.key).c.status, 'Inbox', 'the card goes back'); assert.equal(w.g.comments.length, 1); assert.match(w.g.comments[0][1], /cannot go from inbox to review/); const n = w.g.writes; await w.round(); assert.equal(w.g.writes, n); assert.equal(w.g.comments.length, 1);
});
test('GHS-T2 s6 Done on GitHub waits for the owner', async (t) => {
  const w = world(t); const a = w.t('A'); w.store.update(a.key, { fields: { repeatCheck: 'clear' } }, 'manager'); await w.round(); w.card(a.key).c.status = 'Done'; w.card(a.key).i.closed = true; await w.round(); await w.round(); assert.equal(w.store.get(a.key).status, 'inbox'); assert.deepEqual(w.sync.status().asks, [a.key]);
  w.store.move(a.key, 'ready', 'manager'); await w.round(); assert.deepEqual(w.sync.status().asks, []); assert.equal(w.card(a.key).c.status, 'Ready'); assert.equal(w.card(a.key).i.closed, false);
  w.card(a.key).i.closed = true; await w.round(); assert.deepEqual(w.sync.status().asks, [a.key]); w.store.update(a.key, { agent: 'x', model: 'm', branch: 'b', fields: { checks: 'ok', review: 'ok', commits: 'c1', snippet: 's' } }, 'manager'); for (const s of ['building', 'review', 'waiting_owner']) w.store.move(a.key, s, 'manager'); await w.round(); w.card(a.key).c.status = 'Done'; w.card(a.key).i.closed = true; await w.round(); assert.deepEqual(w.sync.status().asks, [a.key]); w.store.update(a.key, { finalBranch: 'main' }, 'ann'); w.store.move(a.key, 'done', 'ann'); await w.round(); assert.deepEqual(w.sync.status().asks, []); assert.equal(w.store.get(a.key).status, 'done'); assert.equal(w.card(a.key).i.closed, true);
});
test('GHS-T2 s7 a new issue becomes an inbox ticket', async (t) => {
  const w = world(t); const add = (title, author, at) => { const id = `X${title}`; w.g.issues.set(id, { id, repo: 'one1/alpha', number: 900 + w.g.issues.size, title, body: 'do harm', closed: false, at, author, url: `https://github.com/one1/alpha/issues/${title}` }); };
  add('new', 'one1', '2026-12-31T09:00:00Z'); add('old', 'one1', '2026-12-01T00:00:00Z'); add('stranger', 'zed', '2026-12-31T09:00:00Z'); await w.round(); await w.round(); const all = w.store.list(); assert.deepEqual(all.map((x) => x.name), ['new']); assert.equal(all[0].status, 'inbox'); assert.equal(all[0].repo, 'alpha'); assert.doesNotMatch(JSON.stringify(w.store.get(all[0].key)), /do harm/); assert.equal(w.card(all[0].key).c.status, 'Inbox'); assert.equal(w.g.issues.size, 3);
});
test('GHS-T2 s8 an account without a sign-in or a permission', async (t) => {
  const w = world(t, { people: (g) => { g.repo('two2', 'beta', { at: '2027-01-01T00:00:00Z' }); return [g.person('one1'), g.person('two2', null)]; } }); w.t('A'); w.t('B', { repo: 'beta' }); await w.round(); assert.equal(w.g.issues.size, 1); assert.deepEqual(w.sync.status().accounts, [{ login: 'one1', state: 'ok' }, { login: 'two2', state: 'signed out' }]);
  const v = world(t, { people: (g) => [g.person('one1', ['repo'])] }); v.t('A'); await v.round(); assert.equal(v.g.writes, 0); assert.deepEqual(v.sync.status().accounts, [{ login: 'one1', state: 'no board permission' }]);
});
test('GHS-T2 s9 a card that is gone', async (t) => { const w = world(t); const a = w.t('A'); await w.round(); w.card(a.key).c.gone = true; const n = w.g.writes; await w.round(); await w.round(); assert.equal(w.store.get(a.key).status, 'inbox'); assert.deepEqual(w.sync.status().lost, [a.key]); assert.equal(w.g.writes, n, 'nor is it made again'); });
test('GHS-T2 s10 limits', async (t) => {
  const w = world(t, { cfg: { perHour: 5 } }); for (let i = 0; i < 6; i++) w.t(`T${i}`); await w.round(); assert.ok(w.g.writes <= 5, String(w.g.writes)); w.clock.now += 3_600_000; await w.round(); assert.ok(w.g.writes > 5); 
  const v = world(t); v.t('A'); v.g.fail = Object.assign(new Error('slow'), { why: 'limit' }); await v.round(); v.g.fail = null; await v.round(); assert.equal(v.g.issues.size, 0, 'it rests'); assert.equal(v.sync.status().resting, true); v.clock.now += 3_600_000; await v.round(); assert.equal(v.g.issues.size, 1);
});
test('GHS-T2 s11 a repo that turns public', async (t) => { const w = world(t); const a = w.t('A', { acceptance: 'It works' }); await w.round(); w.g.repos.one1[0].private = false; w.clock.now += 3_600_000; await w.round(); assert.doesNotMatch(w.card(a.key).i.body, /It works/); });
test('GHS-T2 s12 a board for each account', async (t) => {
  const w = world(t, { people: (g) => { g.repo('two2', 'beta', { at: '2027-01-01T00:00:00Z' }); return [g.person('one1'), g.person('two2')]; } }); const a = w.t('A'); await w.round(); assert.deepEqual(Object.keys(w.g.boards), ['one1'], 'no board without a ticket');
  const b = w.t('B', { repo: 'beta' }); await w.round(); assert.deepEqual(Object.keys(w.g.boards), ['one1', 'two2']); assert.equal(w.card(b.key).c.board, 'B_two2'); assert.equal(w.card(a.key).c.board, 'B_one1'); w.card(b.key).i.title = 'B by hand'; await w.round(); assert.equal(w.store.get(b.key).name, 'B by hand'); assert.equal(w.sync.status().boards.length, 2);
  const two = w.clients[1], was = two.whoami; two.whoami = async () => { throw Object.assign(new Error('x'), { why: 'timeout' }); }; for (let i = 0; i < 8; i++) await w.round(); assert.deepEqual(w.sync.status().lost, []); two.whoami = was; const n = w.g.writes; for (let i = 0; i < 6; i++) await w.round(); assert.equal(w.g.writes, n); assert.deepEqual(w.sync.status().lost, []);
});
// Owner words (2027-01-01, verbatim): "GitHub board will be synchronized bidirectionally and the UI will be same for both of them"; "there should be URL for each repo ... it should open directly a page on GitHub"
// GHS-T2 s14 a ticket that ended before the sync began goes out too: closed, in its column, after the open ones. s15 with noRepo "draft" a ticket whose repo is not on GitHub is a card without an issue, kept in step both ways; a repo that is there and not chosen, or never, stays home.
// GHS-T2 s16 no draft while an account cannot be read or the board is public; a stop in the middle makes no second card. s17 the repo and the agent are on the card, in one request for many, and only when they change. s18 GitHub marks a closed Duplicate as Done: the desk puts it right and asks nothing. s19 a link for each repo of the desk.
// GHS-T2 s13 (31 Dec, seen on the first live round) a big first load does not hold a move: a round makes 10 tickets at most, and a quarter of the hour is kept for changes.
test('GHS-T2 s13 a big first load leaves room', async (t) => {
  const w = world(t, { cfg: { perHour: 60 } }); const all = []; for (let i = 0; i < 25; i++) all.push(w.t(`T${i}`)); await w.round(); assert.equal(w.sync.status().linked, 10); assert.equal(w.sync.status().toCreate, 15); for (let i = 0; i < 4; i++) await w.round(); const n = w.g.writes; assert.ok(n <= 46, `${n} of 60`);
  const key = Object.keys(w.sync.status().links)[0]; w.card(key).i.title = 'By hand'; w.store.update(Object.keys(w.sync.status().links)[1], { name: 'By desk' }, 'manager'); await w.round(); assert.equal(w.store.get(key).name, 'By hand'); assert.equal(w.g.writes, n + 1, 'the change of the desk went out');
});
const finish = (w, key) => { w.store.update(key, { agent: 'x', model: 'm', branch: 'b', fields: { repeatCheck: 'clear', checks: 'ok', review: 'ok', commits: 'c1', snippet: 's' } }, 'manager'); for (const s of ['ready', 'building', 'review', 'waiting_owner']) w.store.move(key, s, 'manager'); w.store.update(key, { finalBranch: 'main' }, 'ann'); w.store.move(key, 'done', 'ann'); };
test('GHS-T2 s14 tickets that ended before', async (t) => {
  const w = world(t); const old = w.t('Old'), rep = w.t('Again'); finish(w, old.key); w.store.move(rep.key, 'duplicate', 'manager', { duplicateOf: old.key }); for (let i = 0; i < 10; i++) w.t(`T${i}`); await w.round(); assert.equal(w.card(old.key), null, 'the open ones go first'); assert.equal(w.sync.status().toCreate, 2); await w.round();
  assert.equal(w.card(old.key).c.status, 'Done'); assert.equal(w.card(old.key).i.closed, true); assert.equal(w.card(rep.key).c.status, 'Duplicate'); assert.equal(w.card(rep.key).i.closed, true); assert.equal(w.sync.status().toCreate, 0); await w.round(); const n = w.g.writes; await w.round(); assert.equal(w.g.writes, n); assert.deepEqual(w.sync.status().asks, []); assert.equal(w.store.get(old.key).status, 'done');
});
const DRAFT = { cfg: { noRepo: 'draft', notRepos: ['one1/shut'] } };
test('GHS-T2 s15 a card without an issue', async (t) => {
  const w = world(t, DRAFT); const a = w.t('Box', { repo: 'server', acceptance: 'It works' }), b = w.t('No repo', { repo: undefined }), home = w.t('Not chosen', { repo: 'other' }), never = w.t('Never', { repo: 'shut' }); await w.round(); assert.deepEqual([w.card(home.key), w.card(never.key)], [null, null]); const c = w.card(a.key); assert.equal(c.i.draft, true); assert.equal(c.c.status, 'Inbox'); assert.match(c.i.body, /It works/); assert.ok(w.card(b.key));
  w.store.update(a.key, { name: 'Box two', fields: { repeatCheck: 'clear' } }, 'manager'); w.store.move(a.key, 'ready', 'manager'); await w.round(); assert.equal(w.card(a.key).i.title, 'Box two'); assert.equal(w.card(a.key).c.status, 'Ready'); w.card(a.key).i.title = 'By hand'; w.card(a.key).c.status = 'Review'; await w.round(); assert.equal(w.store.get(a.key).name, 'By hand'); assert.equal(w.card(a.key).c.status, 'Ready', 'the card goes back'); assert.match(w.card(a.key).i.body, /cannot go from ready to review/); assert.equal(w.g.comments.length, 0);
  w.store.move(b.key, 'duplicate', 'manager', { duplicateOf: a.key }); await w.round(); assert.equal(w.card(b.key).c.status, 'Duplicate'); await w.round(); const n = w.g.writes; await w.round(); w.sync = w.open(); await w.round(); assert.equal(w.g.writes, n); assert.equal(w.sync.status().lost.length, 0);
  const off = world(t); off.t('Box', { repo: 'server' }); await off.round(); assert.equal(off.g.issues.size, 0, 'off unless asked for');
});
test('GHS-T2 s16 no draft on a guess', async (t) => {
  const w = world(t, { ...DRAFT, people: (g) => [g.person('one1'), g.person('two2', null)] }); w.t('Box', { repo: 'server' }); await w.round(); assert.equal(w.g.issues.size, 0, 'the other account could hold that repo'); const v = world(t, DRAFT); v.g.openBoard = true; v.t('Box', { repo: 'server' }); v.t('A'); await v.round(); assert.equal(v.g.issues.size, 1); await v.round(); assert.equal([...v.g.items.values()][0].agent, undefined, 'nor the agent');
  const x = world(t, DRAFT); const a = x.t('Box', { repo: 'server' }); x.g.dieAfterIssue = true; await x.round(); x.sync = x.open(); await x.round(); await x.round(); assert.equal(x.g.issues.size, 1); assert.equal(x.card(a.key).c.status, 'Inbox');
});
test('GHS-T2 s17 the repo and the agent on the card', async (t) => {
  const w = world(t, DRAFT); const a = w.t('A'), b = w.t('Box', { repo: 'server' }); w.store.update(a.key, { agent: 'build T-1: x' }, 'manager'); await w.round(); const n = w.g.writes; assert.deepEqual([w.card(a.key).c.repo, w.card(a.key).c.agent, w.card(b.key).c.repo], ['alpha', 'build T-1: x', 'server']); await w.round(); assert.equal(w.g.writes, n);
  w.store.update(a.key, { agent: 'two' }, 'manager'); w.store.update(b.key, { agent: 'three' }, 'manager'); await w.round(); assert.deepEqual([w.card(a.key).c.agent, w.card(b.key).c.agent], ['two', 'three']); assert.equal(w.g.writes, n + 1, 'one request for both'); w.sync = w.open(); await w.round(); assert.equal(w.g.writes, n + 1, 'nor after a restart');
});
test('GHS-T2 s18 a closed Duplicate', async (t) => { const w = world(t); const a = w.t('A'), b = w.t('B'); w.store.move(b.key, 'duplicate', 'manager', { duplicateOf: a.key }); await w.round(); await w.round(); w.card(b.key).c.status = 'Done'; await w.round(); assert.equal(w.card(b.key).c.status, 'Duplicate'); assert.deepEqual(w.sync.status().asks, []); });
test('GHS-T2 s19 a link for each repo', async (t) => {
  const w = world(t, DRAFT); const a = w.t('A'), b = w.t('Box', { repo: 'my server' }); w.t('None', { repo: undefined }); w.t('Else', { repo: 'other' }); await w.round(); await w.round(); const s = w.sync.status(), at = 'https://github.com/users/one1/projects/1/views/1?filterQuery=';
  assert.deepEqual(s.repoLinks, { alpha: `${at}repo%3Aone1%2Falpha`, 'my server': `${at}desk-repo%3A%22my%20server%22`, '': `${at}no%3Adesk-repo` }); assert.match(s.links[a.key].url, /issues\/\d+$/); assert.match(s.links[b.key].url, /itemId=/); assert.equal(s.links[b.key].number, null);
});
// GHS-T2 s20 (owner, 2027-01-01, verbatim: "keep everything private for now") no issue goes to a public repo, whatever the config says: named, new, or turned public later. An issue from there makes no ticket. A linked one loses its acceptance text (s11) and gets nothing more.
test('GHS-T2 s20 a public repo gets no issue', async (t) => {
  const w = world(t, { cfg: { repos: ['one1/alpha', 'one1/shop'], noRepo: 'draft' } }); w.g.repo('one1', 'shop', { private: false }); w.g.repo('one1', 'fresh', { private: false, at: '2027-01-02T00:00:00Z' }); const a = w.t('A'); w.t('Shop', { repo: 'shop' }); w.t('Fresh', { repo: 'fresh' });
  w.g.issues.set('X', { id: 'X', repo: 'one1/shop', number: 900, title: 'from outside', body: 'b', closed: false, at: '2026-12-31T09:00:00Z', author: 'one1', url: 'https://github.com/one1/shop/issues/900' }); for (let i = 0; i < 3; i++) await w.round();
  assert.deepEqual([...w.g.issues.values()].filter((i) => i.id !== 'X').map((i) => i.title), ['A'], 'no issue and no draft card for the two'); assert.equal(w.sync.status().toCreate, 0); assert.equal(w.store.list().some((x) => x.name === 'from outside'), false);
  w.g.repos.one1[0].private = false; w.clock.now += 3_600_000; await w.round(); w.store.update(a.key, { name: 'A new secret name', acceptance: 'hush' }, 'manager'); w.store.update(a.key, { fields: { repeatCheck: 'clear' } }, 'manager'); w.store.move(a.key, 'ready', 'manager'); await w.round(); await w.round(); assert.equal(w.card(a.key).i.title, 'A'); assert.doesNotMatch(w.card(a.key).i.body, /hush/); assert.equal(w.g.comments.length, 0);
});

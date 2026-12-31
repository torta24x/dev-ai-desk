// T-0406 (2026-12-31): the two-way sync of the tickets with a GitHub board. One round: read the accounts, the repos, the board; bring each linked pair in step; then make what is missing.
//   openGhSync({ store, clients, file, config, now, wait, log }) -> { round(), status(), close() }
//   clients: one for each account (src/gh-client.mjs). Each account has a board of its own, made when its first ticket goes out: a personal board does not show its owner the private issues of another account (tried 31 Dec).
//   config: { mode: read | write, repos, newAfter, board, user, perHour }
// Kept in a file of its own: the pair of each ticket and what both sides said last. A ticket is written only when GitHub changed it. Nothing is ever deleted, here or there.
// GitHub acts as `user`, an agent: it passes the rules of the desk for an agent, and Done waits for the owner.
import { DatabaseSync } from 'node:sqlite';
import { bodyOf, chosen, decide, deskSide, ENDED, hashOf, markOf, shortOf, stateOf, WORDS } from './gh-sync-rules.mjs';
export { WORDS };

const HOUR = 3_600_000, REST = 15 * 60_000, REPOS_EVERY = 5 * 60_000, SLOW = 5 * 60_000, AT_ONCE = 10; // new tickets in one round, so that a move never waits long
const stop = (why) => Object.assign(new Error(why), { why });

export function openGhSync({ store, clients, file, config: set, now = Date.now, wait = (ms) => new Promise((r) => { setTimeout(r, ms).unref?.(); }), log = console.error }) {
  const db = new DatabaseSync(file); db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS link (ticket TEXT PRIMARY KEY, repo TEXT, issue TEXT UNIQUE, number INTEGER, url TEXT, item TEXT, own INTEGER, base TEXT, body TEXT, ask INTEGER DEFAULT 0, missed INTEGER DEFAULT 0, since INTEGER); CREATE TABLE IF NOT EXISTS kept (k TEXT PRIMARY KEY, v TEXT)');
  const links = new Map(db.prepare('SELECT * FROM link').all().map((r) => [r.ticket, { ...r, base: r.base ? JSON.parse(r.base) : null }]));
  const save = (l) => { links.set(l.ticket, l); db.prepare('INSERT OR REPLACE INTO link (ticket, repo, issue, number, url, item, own, base, body, ask, missed, since) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run(l.ticket, l.repo, l.issue ?? null, l.number ?? null, l.url ?? null, l.item ?? null, l.own, l.base ? JSON.stringify(l.base) : null, l.body ?? null, l.ask ?? 0, l.missed ?? 0, l.since ?? null); };
  const write = set.mode === 'write', perHour = set.perHour ?? 400; const newAfter = Date.parse(set.newAfter);
  let accounts = clients.map((c) => ({ login: c.login, state: 'not read' })), repos = [], reposAt = -Infinity, issuesAt = -Infinity; const boards = new Map(), ready = new Set(); // login -> board
  let restUntil = 0, busy = null, last = { at: null, ok: false, why: null }, toCreate = 0, spent = [], faults = new Map();

  // Every write goes through here: one after the other, under the limit of an hour.
  async function put(f) { const t = now(); spent = spent.filter((x) => x > t - HOUR); if (spent.length >= perHour) throw stop('budget'); spent.push(t); const out = await f(); await wait(1000); return out; }
  const ok = (login) => accounts.find((a) => a.login === login)?.state === 'ok';
  const repoOf = (t) => repos.find((r) => shortOf(r.name) === shortOf(t.repo)) ?? null;

  async function look() {
    if (now() - reposAt < REPOS_EVERY) return; const seen = [], list = [];
    for (const c of clients) {
      let state = 'ok'; try { const me = await c.whoami(); if (me.login !== c.login) state = 'another account is signed in'; else if (!me.scopes.includes('repo')) state = 'no repo permission'; else if (!me.scopes.includes('project')) state = 'no board permission'; if (state === 'ok' || state === 'no board permission') for (const r of chosen(await c.repos(), set)) list.push({ ...r, client: c }); }
      catch (e) { if (e.why === 'limit') throw e; state = e.why === 'signed out' ? 'signed out' : 'could not be read'; }
      seen.push({ login: c.login, state });
    }
    accounts = seen; repos = list; reposAt = now();
  }
  async function boardOf(c, make) { // the board of an account that is ok; null = there is none and make is false
    const k = `board:${c.login}`; let board = boards.get(c.login) ?? JSON.parse(db.prepare('SELECT v FROM kept WHERE k=?').get(k)?.v ?? 'null') ?? await c.findBoard(set.board);
    if (!board) { if (!make) return null; board = await put(() => c.makeBoard(set.board)); } if (!boards.has(c.login)) { boards.set(c.login, board); db.prepare('INSERT OR REPLACE INTO kept (k, v) VALUES (?, ?)').run(k, JSON.stringify(board)); }
    if (!ready.has(c.login)) { await c.prepare(board, Object.values(WORDS)); ready.add(c.login); } return board;
  }
  const paint = (c, l, v) => put(() => c.setCard(boards.get(c.login), l.item, v));

  // An issue and a card for one ticket, from wherever the last try stopped.
  async function make(t, l, repo) {
    const c = repo.client, want = deskSide(t), board = await boardOf(c, true);
    if (!l) { l = { ticket: t.key, repo: repo.name, own: 1, since: now(), ask: 0, missed: 0 }; save(l); // on record first: a stop in the middle is found by the mark in the issue
      const body = bodyOf(t, { open: !repo.private }), made = await put(() => c.createIssue({ repo: repo.id, title: want.title, body, board: board.id })); Object.assign(l, { issue: made.issue, number: made.number, url: made.url, item: made.item ?? null, body: hashOf(body) }); save(l); }
    if (!l.item) { l.item = await put(() => c.addItem(board, l.issue)); save(l); }
    if (!l.base) { await paint(c, l, { state: want.state, key: t.key }); l.base = { desk: want, gh: l.own ? want : { title: l.seen ?? want.title, state: want.state } }; save(l); }
  }
  async function step(t, l, card, repo) {
    const desk = deskSide(t), gh = { title: card.title, state: stateOf(card) }, d = decide({ desk, gh, base: l.base }), c = repo.client; const next = { desk: { ...desk }, gh: { ...gh } }; let ask = l.ask;
    const edit = async (v) => { await put(() => c.editIssue(l.issue, v)); };
    const shut = async (state) => { if (ENDED.has(state) !== card.closed) await edit({ closed: ENDED.has(state), why: state === 'duplicate' ? 'DUPLICATE' : 'COMPLETED' }); };
    if (d.toDesk.title !== undefined) { try { store.update(t.key, { name: d.toDesk.title }, set.user); next.desk.title = d.toDesk.title; } catch { d.toGh.title = desk.title; } }
    if (d.toDesk.state !== undefined) {
      if (ENDED.has(d.toDesk.state)) ask = 1;
      else try { store.move(t.key, d.toDesk.state, set.user); next.desk.state = d.toDesk.state; ask = 0; }
      catch (e) { d.toGh.state = desk.state; await put(() => c.comment(l.issue, `The desk did not take the move to ${WORDS[gh.state]}: ${String(e.message).replace(/@/g, '@​').slice(0, 300)}. The card is back at ${WORDS[desk.state]}.`)); }
    }
    if (d.toGh.title !== undefined) { await edit({ title: d.toGh.title }); next.gh.title = d.toGh.title; }
    if (d.toGh.state !== undefined) { await paint(c, l, { state: d.toGh.state }); await shut(d.toGh.state); next.gh.state = d.toGh.state; ask = 0; }
    if (next.desk.state === next.gh.state) { ask = 0; if (!Object.keys(d.toGh).length && ENDED.has(next.desk.state)) await shut(next.desk.state); }
    if (d.clash.length) store.update(t.key, { fields: { githubOther: d.clash.map((x) => `${x.field}: ${x.lost}`).join('; ').slice(0, 300) } }, set.user);
    if (JSON.stringify(next) !== JSON.stringify(l.base) || ask !== l.ask) save({ ...l, base: next, ask });
    if (l.own) { const body = bodyOf(t, { open: !repo.private }), h = hashOf(body); if (h !== l.body) { await edit({ body }); save({ ...links.get(t.key), body: h }); } }
  }
  // Issues that no ticket has: one that this sync made and did not record, by its mark; one made by an account of the owner after the start, as an inbox ticket.
  async function strays(byKey) {
    const open = [...links.values()].filter((l) => !l.issue); if (!open.length && now() - issuesAt < SLOW) return; const logins = new Set(clients.map((c) => c.login.toLowerCase())), have = new Set([...links.values()].map((l) => l.issue).filter(Boolean));
    for (const r of repos.filter((x) => ok(x.client.login))) for (const i of await r.client.recent(r.name, set.newAfter)) {
      if (have.has(i.issue) || !logins.has(String(i.author ?? '').toLowerCase())) continue; const key = markOf(i.body), l = key ? links.get(key) : null;
      if (key) { if (l && !l.issue && byKey.has(key)) { have.add(i.issue); save({ ...l, issue: i.issue, number: i.number, url: i.url, body: null }); } continue; }
      if (i.closed || !(Date.parse(i.at) >= newAfter)) continue; const t = store.createTicket({ name: String(i.title).slice(0, 200), repo: byRepo(r.name), receivedFrom: 'GitHub', receivedVia: i.url }, set.user); have.add(i.issue); save({ ticket: t.key, repo: r.name, own: 0, since: now(), ask: 0, missed: 0, issue: i.issue, number: i.number, url: i.url, seen: i.title }); byKey.set(t.key, t);
    }
    for (const l of open) if (!links.get(l.ticket).issue) { links.delete(l.ticket); db.prepare('DELETE FROM link WHERE ticket=? AND issue IS NULL').run(l.ticket); } // nothing was made: the next round makes it
    issuesAt = now();
  }
  const byRepo = (name) => store.list().find((t) => shortOf(t.repo) === shortOf(name))?.repo ?? name.split('/').at(-1);

  async function go() {
    await look(); let list = store.list(); const waits = () => list.filter((t) => !ENDED.has(t.status) && !links.get(t.key)?.base && repoOf(t)); toCreate = waits().length;
    if (!write) return; const cards = new Map(), looked = new Set(); // looked: the accounts whose board was read in this round
    for (const c of clients) { if (!ok(c.login)) continue; const board = await boardOf(c, false); if (board) for (const x of await c.items(board)) cards.set(x.issue, x); looked.add(c.login); }
    const byKey = new Map(list.map((t) => [t.key, t])); faults = new Map();
    const each = async (key, f) => { try { await f(); } catch (e) { if (['budget', 'limit', 'signed out'].includes(e.why)) throw e; faults.set(key, e.why ?? 'failed'); } };
    for (const l of [...links.values()]) { const repo = repos.find((r) => r.name === l.repo); if (!l.base || !byKey.has(l.ticket) || !repo || !looked.has(repo.client.login)) continue; const card = cards.get(l.issue); if (!card) { if (l.missed < 2) save({ ...l, missed: l.missed + 1 }); continue; } if (l.missed) { l.missed = 0; save(l); } await each(l.ticket, () => step(byKey.get(l.ticket), l, card, repo)); }
    await strays(byKey); list = [...byKey.values()];
    let n = 0; const room = () => spent.filter((x) => x > now() - HOUR).length < perHour * 0.75; // the rest of the hour is for changes
    for (const t of waits().reverse()) { const repo = repoOf(t); if (!ok(repo.client.login)) continue; if (n >= AT_ONCE || !room()) break; n++; await each(t.key, () => make(t, links.get(t.key), repo)); } toCreate = waits().length;
  }
  const round = () => (busy ??= (async () => {
    if (now() < restUntil) return; try { await go(); last = { at: now(), ok: true, why: null }; }
    catch (e) { if (e.why === 'budget') last = { at: now(), ok: true, why: null }; else { if (e.why === 'limit') restUntil = now() + REST; if (e.why === 'signed out') reposAt = -Infinity; last = { ...last, ok: false, why: e.why ?? 'failed' }; log(`the GitHub sync stopped a round: ${e.why ?? e.name}`); } } // the reason only: no title, no text
  })().finally(() => { busy = null; }));
  return { round, close: () => db.close(), status: () => { const all = [...links.values()]; return { mode: set.mode, at: last.at, ok: last.ok, why: last.why, resting: now() < restUntil, accounts, repos: repos.map((r) => r.name), boards: [...boards.values()].map((b) => b.url), toCreate, linked: all.filter((l) => l.base).length,
    asks: all.filter((l) => l.ask).map((l) => l.ticket), lost: all.filter((l) => l.missed >= 2).map((l) => l.ticket), faults: Object.fromEntries(faults), links: Object.fromEntries(all.filter((l) => l.url).map((l) => [l.ticket, { number: l.number, url: l.url }])) }; } };
}

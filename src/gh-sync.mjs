// T-0406 (2026-12-31): the two-way sync of the tickets with a GitHub board. One round: read the accounts, the repos, the board; bring each linked pair in step; then make what is missing.
//   openGhSync({ store, clients, file, config, now, wait, log }) -> { round(), status(), close(), stop() }
//   clients: one for each account (src/gh-client.mjs). Each account has a board of its own, made when its first ticket goes out: a personal board does not show its owner the private issues of another account (tried 31 Dec).
//   config: { mode: read | write, repos, notRepos, newAfter, board, user, perHour, noRepo: skip | draft }
// noRepo draft (1 Jan 2027): a ticket whose repo is on no account is a draft card, a card without an issue, on the board of the first account. All tickets go out, the ended ones last and closed.
// Kept in a file of its own: the pair of each ticket and what both sides said last. A ticket is written only when GitHub changed it. Nothing is ever deleted, here or there.
// GitHub acts as `user`, an agent: it passes the rules of the desk for an agent, and Done waits for the owner.
import { DatabaseSync } from 'node:sqlite';
import { bodyOf, chosen, decide, deskSide, ENDED, hashOf, markOf, shortOf, stateOf, textsOf, WORDS } from './gh-sync-rules.mjs';
export { WORDS };

const HOUR = 3_600_000, REST = 15 * 60_000, REPOS_EVERY = 5 * 60_000, SLOW = 5 * 60_000, AT_ONCE = 10; // new tickets in one round, so that a move never waits long
const stop = (why) => Object.assign(new Error(why), { why });

export function openGhSync({ store, clients: given, file, config: set, now = Date.now, wait = (ms) => new Promise((r) => { setTimeout(r, ms).unref?.(); }), log = console.error }) {
  // 2027-01-01 (T-0425): after stop() no call to GitHub starts; the round in flight ends at its next call.
  let ended = false, stopped = null; const clients = given.map((c) => new Proxy(c, { get: (o, k) => (typeof o[k] === 'function' ? async (...a) => { if (ended) throw stop('stopped'); return o[k](...a); } : o[k]) }));
  const db = new DatabaseSync(file); db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS link (ticket TEXT PRIMARY KEY, repo TEXT, issue TEXT UNIQUE, number INTEGER, url TEXT, item TEXT, own INTEGER, base TEXT, body TEXT, ask INTEGER DEFAULT 0, missed INTEGER DEFAULT 0, since INTEGER); CREATE TABLE IF NOT EXISTS kept (k TEXT PRIMARY KEY, v TEXT)');
  if (!db.prepare('PRAGMA table_info(link)').all().some((c) => c.name === 'shown')) db.exec('ALTER TABLE link ADD COLUMN shown TEXT'); // the texts that the card has
  const links = new Map(db.prepare('SELECT * FROM link').all().map((r) => [r.ticket, { ...r, base: r.base ? JSON.parse(r.base) : null }]));
  const save = (l) => { links.set(l.ticket, l); db.prepare('INSERT OR REPLACE INTO link (ticket, repo, issue, number, url, item, own, base, body, ask, missed, since, shown) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)').run(l.ticket, l.repo, l.issue ?? null, l.number ?? null, l.url ?? null, l.item ?? null, l.own, l.base ? JSON.stringify(l.base) : null, l.body ?? null, l.ask ?? 0, l.missed ?? 0, l.since ?? null, l.shown ?? null); };
  const write = set.mode === 'write', perHour = set.perHour ?? 400; const newAfter = Date.parse(set.newAfter);
  let accounts = clients.map((c) => ({ login: c.login, state: 'not read' })), repos = [], reposAt = -Infinity, issuesAt = -Infinity; const boards = new Map(), ready = new Set(), open = new Set(); let known = new Set(), repoLinks = {}; // login -> board; open: boards that everybody reads; known: every repo there is, chosen or not
  const home = { name: '', draft: true, private: true, client: clients[0] }; // where a card without an issue lives
  let restUntil = 0, busy = null, last = { at: null, ok: false, why: null }, toCreate = 0, spent = [], faults = new Map();

  // Every write goes through here: one after the other, under the limit of an hour.
  async function put(f) { const t = now(); spent = spent.filter((x) => x > t - HOUR); if (spent.length >= perHour) throw stop('budget'); spent.push(t); const out = await f(); if (!ended) await wait(1000); return out; }
  const ok = (login) => accounts.find((a) => a.login === login)?.state === 'ok';
  const drafts = () => set.noRepo === 'draft' && accounts.length > 0 && accounts.every((a) => a.state === 'ok') && !open.has(home.client.login); // an account that is not read could hold that repo
  const never = new Set((set.notRepos ?? []).map(shortOf)), stays = (t) => { const s = shortOf(t.repo); return never.has(s) || known.has(s); };
  const repoOf = (t) => repos.find((r) => shortOf(r.name) === shortOf(t.repo)) ?? (drafts() && !stays(t) ? home : null);
  const mayGo = (t) => repoOf(t)?.private === true; // owner, 2027-01-01: "keep everything private for now": a public repo gets no issue, whatever the config says

  async function look() {
    if (now() - reposAt < REPOS_EVERY) return; const seen = [], list = [], all = new Set();
    for (const c of clients) {
      let state = 'ok'; try { const me = await c.whoami(); if (me.login !== c.login) state = 'another account is signed in'; else if (!me.scopes.includes('repo')) state = 'no repo permission'; else if (!me.scopes.includes('project')) state = 'no board permission'; if (state === 'ok' || state === 'no board permission') { const own = await c.repos(); for (const r of own) all.add(shortOf(r.name)); for (const r of chosen(own, set)) list.push({ ...r, client: c }); } }
      catch (e) { if (['limit', 'stopped'].includes(e.why)) throw e; state = e.why === 'signed out' ? 'signed out' : 'could not be read'; }
      seen.push({ login: c.login, state });
    }
    accounts = seen; repos = list; known = all; reposAt = now();
  }
  async function boardOf(c, make) { // the board of an account that is ok; null = there is none and make is false
    const k = `board:${c.login}`; let board = boards.get(c.login) ?? JSON.parse(db.prepare('SELECT v FROM kept WHERE k=?').get(k)?.v ?? 'null') ?? await c.findBoard(set.board);
    if (!board) { if (!make) return null; board = await put(() => c.makeBoard(set.board)); } if (!boards.has(c.login)) { boards.set(c.login, board); db.prepare('INSERT OR REPLACE INTO kept (k, v) VALUES (?, ?)').run(k, JSON.stringify(board)); }
    if (!ready.has(c.login)) { if ((await c.prepare(board, Object.values(WORDS)))?.open) open.add(c.login); ready.add(c.login); } return board;
  }
  const paint = (c, l, v) => put(() => c.setCard(boards.get(c.login), l.item, v));

  // An issue and a card for one ticket, from wherever the last try stopped.
  async function make(t, l, repo) {
    if (repo.private !== true) throw stop('public repo');
    const c = repo.client, want = deskSide(t), board = await boardOf(c, true); if (repo.draft && open.has(c.login)) return;
    if (!l) { l = { ticket: t.key, repo: repo.name, own: 1, since: now(), ask: 0, missed: 0 }; save(l); // on record first: a stop in the middle is found by the mark in the issue
      const body = bodyOf(t, { open: !repo.private }), made = await put(() => (repo.draft ? c.createDraft(board, { title: want.title, body }) : c.createIssue({ repo: repo.id, title: want.title, body, board: board.id }))); Object.assign(l, { issue: made.issue, number: made.number, url: made.url, item: made.item ?? null, body: hashOf(body) }); save(l); }
    if (!l.item) { l.item = await put(() => c.addItem(board, l.issue)); save(l); }
    if (!l.base) { const texts = open.has(c.login) ? null : textsOf(t); await paint(c, l, { state: want.state, key: t.key, ...texts }); if (ENDED.has(want.state) && !repo.draft) await put(() => c.editIssue(l.issue, { closed: true, why: want.state === 'duplicate' ? 'DUPLICATE' : 'COMPLETED' })); if (texts) l.shown = JSON.stringify(texts); l.base = { desk: want, gh: l.own ? want : { title: l.seen ?? want.title, state: want.state } }; save(l); }
  }
  async function step(t, l, card, repo) {
    if (repo.private !== true) { const body = bodyOf(t, { open: true }), h = hashOf(body); if (l.own && h !== l.body) { await put(() => repo.client.editIssue(l.issue, { body })); save({ ...l, body: h }); } return; } // it turned public: its acceptance text goes, and nothing more is written
    const desk = deskSide(t), gh = { title: card.title, state: stateOf(card) }, d = decide({ desk, gh, base: l.base }), c = repo.client; const next = { desk: { ...desk }, gh: { ...gh } }; let ask = l.ask;
    const edit = async (v) => { await put(() => (repo.draft ? c.editDraft(l.issue, v) : c.editIssue(l.issue, v))); };
    const shut = async (state) => { if (!repo.draft && ENDED.has(state) !== card.closed) await edit({ closed: ENDED.has(state), why: state === 'duplicate' ? 'DUPLICATE' : 'COMPLETED' }); };
    if (d.toDesk.title !== undefined) { try { store.update(t.key, { name: d.toDesk.title }, set.user); next.desk.title = d.toDesk.title; } catch { d.toGh.title = desk.title; } }
    if (d.toDesk.state !== undefined) {
      if (ENDED.has(d.toDesk.state)) ask = 1;
      else try { store.move(t.key, d.toDesk.state, set.user); next.desk.state = d.toDesk.state; ask = 0; }
      catch (e) { d.toGh.state = desk.state; const said = `The desk did not take the move to ${WORDS[gh.state]}: ${String(e.message).replace(/@/g, '@​').slice(0, 300)}. The card is back at ${WORDS[desk.state]}.`; if (repo.draft) await edit({ body: `${bodyOf(t, { open: false })}\n\n${said}` }); else await put(() => c.comment(l.issue, said)); }
    }
    if (d.toGh.title !== undefined) { await edit({ title: d.toGh.title }); next.gh.title = d.toGh.title; }
    if (d.toGh.state !== undefined) { await paint(c, l, { state: d.toGh.state }); await shut(d.toGh.state); next.gh.state = d.toGh.state; ask = 0; }
    if (next.desk.state === next.gh.state) { ask = 0; if (!Object.keys(d.toGh).length && ENDED.has(next.desk.state)) await shut(next.desk.state); }
    if (d.clash.length) store.update(t.key, { fields: { githubOther: d.clash.map((x) => `${x.field}: ${x.lost}`).join('; ').slice(0, 300) } }, set.user);
    if (JSON.stringify(next) !== JSON.stringify(l.base) || ask !== l.ask) save({ ...l, base: next, ask });
    if (l.own) { const body = bodyOf(t, { open: !repo.private }), h = hashOf(body); if (h !== l.body) { await edit({ body }); save({ ...links.get(t.key), body: h }); } }
  }
  // Issues that no ticket has: one that this sync made and did not record, by its mark; one made by an account of the owner after the start, as an inbox ticket.
  async function strays(byKey, cards) {
    for (const x of cards.values()) { const l = x.draft ? links.get(markOf(x.body)) : null; if (l && !l.issue && l.repo === home.name) save({ ...l, issue: x.issue, item: x.item, url: x.url }); } // a draft card that was made and not recorded
    const open = [...links.values()].filter((l) => !l.issue); if (!open.length && now() - issuesAt < SLOW) return; const logins = new Set(clients.map((c) => c.login.toLowerCase())), have = new Set([...links.values()].map((l) => l.issue).filter(Boolean));
    for (const r of repos.filter((x) => x.private === true && ok(x.client.login))) for (const i of await r.client.recent(r.name, set.newAfter)) {
      if (have.has(i.issue) || !logins.has(String(i.author ?? '').toLowerCase())) continue; const key = markOf(i.body), l = key ? links.get(key) : null;
      if (key) { if (l && !l.issue && byKey.has(key)) { have.add(i.issue); save({ ...l, issue: i.issue, number: i.number, url: i.url, body: null }); } continue; }
      if (i.closed || !(Date.parse(i.at) >= newAfter)) continue; const t = store.createTicket({ name: String(i.title).slice(0, 200), repo: byRepo(r.name), receivedFrom: 'GitHub', receivedVia: i.url }, set.user); have.add(i.issue); save({ ticket: t.key, repo: r.name, own: 0, since: now(), ask: 0, missed: 0, issue: i.issue, number: i.number, url: i.url, seen: i.title }); byKey.set(t.key, t);
    }
    for (const l of open) if (!links.get(l.ticket).issue) { links.delete(l.ticket); db.prepare('DELETE FROM link WHERE ticket=? AND issue IS NULL').run(l.ticket); } // nothing was made: the next round makes it
    issuesAt = now();
  }
  const byRepo = (name) => store.list().find((t) => shortOf(t.repo) === shortOf(name))?.repo ?? name.split('/').at(-1);

  async function go() {
    await look(); let list = store.list(); const waits = () => list.filter((t) => !links.get(t.key)?.base && mayGo(t)).sort((a, b) => ENDED.has(b.status) - ENDED.has(a.status)); toCreate = waits().length; // taken from the end: the open ones first
    if (!write) return; const cards = new Map(), looked = new Set(); // looked: the accounts whose board was read in this round
    for (const c of clients) { if (!ok(c.login)) continue; const board = await boardOf(c, false); if (board) for (const x of await c.items(board)) cards.set(x.issue, x); looked.add(c.login); }
    const byKey = new Map(list.map((t) => [t.key, t])); faults = new Map();
    const each = async (key, f) => { if (ended) throw stop('stopped'); try { await f(); } catch (e) { if (['budget', 'limit', 'signed out', 'stopped'].includes(e.why)) throw e; faults.set(key, e.why ?? 'failed'); } };
    for (const l of [...links.values()]) { const repo = l.repo === home.name ? home : repos.find((r) => r.name === l.repo); if (!l.base || !byKey.has(l.ticket) || !repo || !looked.has(repo.client.login)) continue; const card = cards.get(l.issue); if (!card) { if (l.missed < 2) save({ ...l, missed: l.missed + 1 }); continue; } if (l.missed) { l.missed = 0; save(l); } await each(l.ticket, () => step(byKey.get(l.ticket), l, card, repo)); }
    await strays(byKey, cards); list = [...byKey.values()];
    let n = 0; const room = () => spent.filter((x) => x > now() - HOUR).length < perHour * 0.75; // the rest of the hour is for changes
    for (const t of waits().reverse()) { const repo = repoOf(t); if (!ok(repo.client.login)) continue; if (n >= AT_ONCE || !room()) break; n++; await each(t.key, () => make(t, links.get(t.key), repo)); } toCreate = waits().length;
    const rows = new Map(); for (const l of links.values()) { const t = byKey.get(l.ticket), card = cards.get(l.issue), c = (l.repo === home.name ? home : repos.find((r) => r.name === l.repo))?.client; if (!t || !card || !c || !l.base || open.has(c.login)) continue; const want = textsOf(t), text = JSON.stringify(want), had = l.shown ? JSON.parse(l.shown) : { repo: '', agent: '' }; if (text === l.shown) continue; const row = { item: l.item, l, text }; for (const k of ['repo', 'agent']) if (want[k] !== had[k]) row[k] = want[k]; if (row.repo === undefined && row.agent === undefined) save({ ...l, shown: text }); else rows.set(c, [...(rows.get(c) ?? []), row]); }
    for (const [c, all] of rows) for (let i = 0; i < all.length && room(); i += 20) { const part = all.slice(i, i + 20); await each(part[0].l.ticket, async () => { await put(() => c.setTexts(boards.get(c.login), part.map(({ l, text, ...row }) => row))); for (const x of part) save({ ...links.get(x.l.ticket), shown: x.text }); }); }
    repoLinks = linksOf(list);
  }
  // Where each repo of the desk is on GitHub: the board, only the cards of that repo. Key: the repo as the desk writes it, '' for none.
  function linksOf(list) {
    const out = {}; for (const t of list) { const k = textsOf(t).repo; if (k in out) continue; const r = repoOf(t), board = r && boards.get(r.client.login); if (board) out[k] = `${board.url}/views/1?filterQuery=${encodeURIComponent(r.draft ? (k ? `desk-repo:"${k.replace(/"/g, '')}"` : 'no:desk-repo') : `repo:${r.name}`)}`; } return out;
  }
  const round = () => (busy ??= (async () => {
    if (ended || now() < restUntil) return; try { await go(); last = { at: now(), ok: true, why: null }; }
    catch (e) { if (e.why === 'stopped') return; if (e.why === 'budget') last = { at: now(), ok: true, why: null }; else { if (e.why === 'limit') restUntil = now() + REST; if (e.why === 'signed out') reposAt = -Infinity; last = { ...last, ok: false, why: e.why ?? 'failed' }; log(`the GitHub sync stopped a round: ${e.why ?? e.name}`); } } // the reason only: no title, no text
  })().finally(() => { busy = null; }));
  return { round, close: () => db.close(), stop: () => (stopped ??= (async () => { ended = true; await busy; db.close(); })()), status: () => { const all = [...links.values()]; return { mode: set.mode, at: last.at, ok: last.ok, why: last.why, resting: now() < restUntil, accounts, repos: repos.map((r) => r.name), boards: [...boards.values()].map((b) => b.url), repoLinks, toCreate, linked: all.filter((l) => l.base).length,
    asks: all.filter((l) => l.ask).map((l) => l.ticket), lost: all.filter((l) => l.missed >= 2).map((l) => l.ticket), faults: Object.fromEntries(faults), links: Object.fromEntries(all.filter((l) => l.url).map((l) => [l.ticket, { number: l.number, url: l.url }])) }; } };
}

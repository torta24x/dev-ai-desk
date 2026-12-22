// Delta 2026-12-22 (T-0210): what the desk keeps of the chat: each prompt sent from the desk with its state and answer,
// the picked session of a ticket, the send switch and the audit. One store with the Prompts tab: a chat prompt is a
// prompt_threads row (one P-n counter) with target "chat:<session>"; its messages carry state "chat", never "queued", so
// the Prompts tab's delivery does not touch them. No other module writes chat_meta, chat_pick or chat_state.
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { cutText, maskText } from './chat-read.mjs';
import { DeskError } from './store.mjs';

const ID = /^P-\d{4,}$/, NONCE = /^[A-Za-z0-9_-]{16,64}$/;
const MIN = 60_000, DAY = 24 * 60 * MIN;
const NEXT = { queued: ['sending', 'failed', 'cancelled'], sending: ['sent', 'stopped', 'not_confirmed'], sent: ['confirmed', 'not_confirmed'], confirmed: [], not_confirmed: [], stopped: [], failed: [], cancelled: [] };
const ACTIONS = ['chat_send', 'chat_stop', 'chat_pick', 'chat_switch', 'chat_cancel'];
const PAGE = 30, ANSWER_MAX = 20_000, ANSWER_MS = 30 * MIN, CLOCK_SLACK_MS = 2000, QUIET_TICKS = 2, TRIES = 5;
const CLASH = new Set([5, 6, 1555, 2067]); // busy, locked, primary key, unique
const badQuery = () => new DeskError('bad_query', 'unknown value in the address');

// The first three tables are those of src/prompts.mjs, word for word: whichever opens first makes them.
const TABLES = `PRAGMA busy_timeout = 5000;
  CREATE TABLE IF NOT EXISTS prompt_threads (id TEXT PRIMARY KEY, target TEXT NOT NULL, ticket TEXT, title TEXT NOT NULL, created_at TEXT NOT NULL, by TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS prompt_messages (thread TEXT NOT NULL, n INTEGER NOT NULL, at TEXT NOT NULL, who TEXT NOT NULL, role TEXT NOT NULL, text TEXT NOT NULL, state TEXT NOT NULL, PRIMARY KEY (thread, n));
  CREATE TABLE IF NOT EXISTS prompt_audit (at TEXT NOT NULL, who TEXT, action TEXT NOT NULL, target TEXT, thread TEXT, chars INTEGER, delivered INTEGER NOT NULL DEFAULT 0, reason TEXT);
  CREATE TABLE IF NOT EXISTS chat_meta (thread TEXT PRIMARY KEY, nonce TEXT NOT NULL, who TEXT NOT NULL, at INTEGER NOT NULL, repo TEXT NOT NULL, branch TEXT NOT NULL, row TEXT NOT NULL, ticket TEXT,
    session TEXT NOT NULL, name TEXT NOT NULL, pane TEXT, private INTEGER NOT NULL, shown TEXT NOT NULL, state TEXT NOT NULL, state_at INTEGER NOT NULL, why TEXT, mark TEXT, typed_at INTEGER, cursor TEXT, tools INTEGER NOT NULL DEFAULT 0,
    answer_at TEXT, answer_cut INTEGER NOT NULL DEFAULT 0, answer_done INTEGER NOT NULL DEFAULT 0, UNIQUE (who, nonce));
  CREATE INDEX IF NOT EXISTS chat_meta_branch ON chat_meta (repo, branch);
  CREATE TABLE IF NOT EXISTS chat_pick (key TEXT PRIMARY KEY, session TEXT NOT NULL, by TEXT NOT NULL, at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS chat_state (k TEXT PRIMARY KEY, v TEXT NOT NULL);`;

// reader: openChatReader(), asked only by answer().
export function openChatLog({ file, reader = null, keepDays = 90, now = Date.now }) {
  const db = new DatabaseSync(file, { timeout: 5000 }); db.exec(TABLES);
  const iso = () => new Date(now()).toISOString();
  const quiet = new Map(); // P-n -> ticks with nothing new while the session is idle

  // Takes the write lock first, so what fn reads (the highest P-n) cannot change under it.
  function tx(fn) {
    for (let i = 1; ; i++) {
      try { db.exec('BEGIN IMMEDIATE'); } catch (e) { if (i < TRIES && CLASH.has(e.errcode)) continue; throw e; }
      try { const v = fn(); db.exec('COMMIT'); return v; }
      catch (e) { try { db.exec('ROLLBACK'); } catch { /* already rolled back */ } if (i < TRIES && CLASH.has(e.errcode)) continue; throw e; }
    }
  }
  const meta = (id) => db.prepare('SELECT * FROM chat_meta WHERE thread = ?').get(id);
  function note(who, action, { session = null, thread = null, chars = null, reason = null } = {}) {
    if (!ACTIONS.includes(action)) throw new Error('chat audit: action');
    db.prepare('INSERT INTO prompt_audit (at, who, action, target, thread, chars, delivered, reason) VALUES (?,?,?,?,?,?,0,?)').run(iso(), who ?? null, action, session && `chat:${session}`, thread, chars, reason);
  }
  // Text of prompts and answers goes after keepDays; the rows stay.
  function purge() {
    const before = now() - keepDays * DAY;
    db.prepare("UPDATE prompt_messages SET text = '' WHERE text <> '' AND thread IN (SELECT thread FROM chat_meta WHERE at < ?)").run(before);
    db.prepare("UPDATE chat_meta SET shown = '', answer_done = 1 WHERE shown <> '' AND at < ?").run(before);
  }
  const move = (id, from, to, why) => Number(db.prepare('UPDATE chat_meta SET state = ?, state_at = ?, why = ? WHERE thread = ? AND state = ?').run(to, now(), why, id, from).changes) === 1;
  // mark = where the transcript ended when the typing began ("<inode>:<offset>"), kept with the state "sending".
  function state(id, to, why = null, mark = null) {
    if (!Object.hasOwn(NEXT, to)) throw new Error('chat state: word');
    const from = meta(id)?.state; if (!from || !NEXT[from].includes(to) || !move(id, from, to, why)) return false;
    if (to === 'sending') db.prepare('UPDATE chat_meta SET mark = ?, typed_at = ? WHERE thread = ?').run(mark, now(), id);
    return true;
  }

  // One prompt = one P-n. The same person and nonce again (a double press, a network retry) = the same P-n.
  // pane = where the session was then: the sender types nowhere else.
  // isPrivate = the session's folder is in no public project now; anything but false counts as private.
  function open({ who, nonce, text, repo, branch, row, ticket = null, session, name, pane = null, private: isPrivate }) {
    if (!NONCE.test(nonce ?? '')) throw badQuery();
    purge();
    return tx(() => {
      const had = db.prepare('SELECT thread, state, why, at FROM chat_meta WHERE who = ? AND nonce = ?').get(who, nonce);
      if (had) return { id: had.thread, state: had.state, why: had.why, at: new Date(had.at).toISOString(), again: true };
      const max = db.prepare("SELECT max(CAST(substr(id, 3) AS INTEGER)) AS n FROM prompt_threads").get().n ?? 0;
      const id = `P-${String(max + 1).padStart(4, '0')}`, at = iso();
      db.prepare('INSERT INTO prompt_threads (id, target, ticket, title, created_at, by) VALUES (?,?,?,?,?,?)').run(id, `chat:${session}`, ticket, 'Chat prompt', at, who); // no copy of the text in the title
      db.prepare("INSERT INTO prompt_messages (thread, n, at, who, role, text, state) VALUES (?,1,?,?,'owner',?,'chat')").run(id, at, who, text);
      db.prepare("INSERT INTO chat_meta (thread, nonce, who, at, repo, branch, row, ticket, session, name, pane, private, shown, state, state_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'queued',?)")
        .run(id, nonce, who, now(), repo, branch, row, ticket, session, name, pane, isPrivate === false ? 0 : 1, maskText(text), now());
      note(who, 'chat_send', { session, thread: id, chars: [...text].length });
      return { id, state: 'queued', why: null, at, again: false };
    });
  }

  // ---- the answer: the text rows after the prompt's own row, until the next person ----
  const offsetOf = (row) => Number(row.id.split('-')[0]);
  function keepAnswer(m, rows, cursor, close, cut) {
    const texts = rows.filter((r) => r.kind === 'text'), from = m.cursor ? Number(m.cursor.split(':')[1]) : 0;
    tx(() => {
      const had = db.prepare('SELECT text FROM prompt_messages WHERE thread = ? AND n = 2').get(m.thread)?.text ?? '';
      const all = [had, ...texts.map((r) => r.md)].filter(Boolean).join('\n\n'), long = all.length > ANSWER_MAX || texts.some((r) => r.cut);
      if (texts.length) db.prepare("INSERT INTO prompt_messages (thread, n, at, who, role, text, state) VALUES (?,2,?,'claude','agent',?,'chat') ON CONFLICT (thread, n) DO UPDATE SET at = excluded.at, text = excluded.text").run(m.thread, iso(), cutText(all, ANSWER_MAX));
      // A tool row comes again, with the same id, when its result arrives: only a row past the last place counts.
      const tools = rows.filter((r) => r.kind === 'tool' && offsetOf(r) >= from).length;
      db.prepare('UPDATE chat_meta SET cursor = ?, tools = tools + ?, answer_at = coalesce(?, answer_at), answer_cut = max(answer_cut, ?), answer_done = ? WHERE thread = ?')
        .run(cursor, tools, texts.at(-1)?.at ?? null, long || cut ? 1 : 0, close ? 1 : 0, m.thread);
    });
    if (close) quiet.delete(m.thread);
    return close;
  }
  // The place of a prompt's own row in what the reader gave, or -1. Another desk or an older database has used the same
  // P-n before, so the row must be new: past the transcript's end when the typing began, or, when that place is not
  // known in this file, not older than the typing. A row with neither is not taken.
  function ownRow(id, got) {
    const m = meta(id), [file, end] = m?.mark?.split(':') ?? []; if (!m?.typed_at) return -1;
    const sameFile = file !== undefined && got.after?.split(':')[0] === file;
    return got.rows.findIndex((r) => r.from?.id === id && r.from.who === m.who && (sameFile ? offsetOf(r) >= Number(end) : r.at != null && Date.parse(r.at) >= m.typed_at - CLOCK_SLACK_MS));
  }
  // One look for the answer of a confirmed prompt; idle = the session works on nothing now. True = it is closed.
  async function answer(id, { idle = false } = {}) {
    const m = meta(id); if (!m || m.state !== 'confirmed' || !reader) return false;
    if (m.answer_done) return true;
    let got = m.cursor ? await reader.after(m.session, m.cursor) : await reader.first(m.session), rows = got.rows;
    if (got.reset) return keepAnswer(m, [], m.cursor, true, true); // the place in the chat is lost: keep what is there
    if (!m.cursor) {
      const at = ownRow(id, got);
      if (at < 0) return keepAnswer(m, [], got.after, true, true);
      rows = rows.slice(at + 1);
    }
    const next = rows.findIndex((r) => r.kind === 'user'), mine = next < 0 ? rows : rows.slice(0, next);
    quiet.set(id, idle && !rows.length ? (quiet.get(id) ?? 0) + 1 : 0);
    return keepAnswer(m, mine, got.after, next >= 0 || quiet.get(id) >= QUIET_TICKS || now() - m.state_at > ANSWER_MS, false);
  }

  // ---- reads for the page: masked again on every read, for owners too ----
  const textIn = (id, n) => db.prepare('SELECT text FROM prompt_messages WHERE thread = ? AND n = ?').get(id, n)?.text;
  // The search runs on the masked text: a hit must not prove what a masked word was. Prompts to a session that was
  // private when they were sent are for owners: others get no row, no hit and no count of them.
  function search(repo, branch, q = null, before = null, viewer = null) {
    if (q !== null && (typeof q !== 'string' || q.length < 2 || q.length > 80)) throw badQuery();
    if (before !== null && !ID.test(before)) throw badQuery();
    const like = q === null ? '%' : `%${q.replace(/[\\%_]/g, '\\$&')}%`, num = 'CAST(substr(m.thread, 3) AS INTEGER)';
    const from = "FROM chat_meta m LEFT JOIN prompt_messages a ON a.thread = m.thread AND a.n = 2 WHERE m.repo = ? AND m.branch = ? AND m.private <= ? AND (m.shown LIKE ? ESCAPE '\\' OR a.text LIKE ? ESCAPE '\\' OR ? IS NULL)";
    const args = [repo, branch, viewer?.isOwner === true ? 1 : 0, like, like, q], count = db.prepare(`SELECT count(*) AS n ${from}`).get(...args).n;
    const rows = db.prepare(`SELECT m.*, a.text AS md ${from} AND ${num} < ? ORDER BY ${num} DESC LIMIT ${PAGE + 1}`).all(...args, before === null ? Number.MAX_SAFE_INTEGER : Number(before.slice(2)));
    return { count, more: rows.length > PAGE, items: rows.slice(0, PAGE).map((m) => ({ id: m.thread, who: m.who, at: new Date(m.at).toISOString(), session: maskText(m.name), state: m.state, prompt: maskText(m.shown),
      answer: m.cursor === null ? null : { md: maskText(m.md), at: m.answer_at, done: m.answer_done === 1, tools: m.tools, cut: m.answer_cut === 1 } })) };
  }
  // A line without a prompt of its own (a Stop, a refusal) names the session as its last prompt did, else by a short sign
  // that is no part of the session id.
  function sessionOf(p) {
    if (p.name !== null) return maskText(p.name);
    const id = /^chat:(.+)$/.exec(p.target ?? '')?.[1]; if (!id) return null;
    const last = db.prepare('SELECT name FROM chat_meta WHERE session = ? ORDER BY at DESC, rowid DESC LIMIT 1').get(id);
    return last ? maskText(last.name) : `Session ${createHash('sha256').update(`chat\0${id}`).digest('hex').slice(0, 8)}`;
  }
  function audit(limit = 50) {
    return db.prepare(`SELECT p.*, m.state, m.name, m.shown FROM prompt_audit p LEFT JOIN chat_meta m ON m.thread = p.thread WHERE p.action IN (${ACTIONS.map(() => '?').join(',')}) ORDER BY p.rowid DESC LIMIT ?`)
      .all(...ACTIONS, Math.min(200, Math.max(1, Math.trunc(Number(limit)) || 50)))
      .map((p) => ({ at: p.at, who: p.who, action: p.action, id: p.thread, session: sessionOf(p), chars: p.chars, result: p.state ?? (p.reason && !['on', 'off'].includes(p.reason) ? 'refused' : 'done'), reason: p.reason, text: p.shown === null ? null : maskText(p.shown) }));
  }
  const kv = (k) => db.prepare('SELECT v FROM chat_state WHERE k = ?').get(k)?.v;

  if (kv('send') === undefined) db.prepare("INSERT OR IGNORE INTO chat_state (k, v) VALUES ('send', 'off')").run(); // whatever the config says
  purge();
  const daily = setInterval(() => { try { purge(); } catch { /* the store was busy: tomorrow again */ } }, DAY); daily.unref?.();
  return {
    open, state, ownRow, answer, search, audit, note,
    // The sender calls this once at its start: a prompt cut off by a restart is never typed again.
    recover: () => { db.prepare("UPDATE chat_meta SET state = 'not_confirmed', why = 'desk restarted', state_at = ? WHERE state = 'sending'").run(now()); },
    // Prompts that still need the sender, oldest first; text is the real text, for the pane only.
    waiting: () => db.prepare("SELECT * FROM chat_meta WHERE state IN ('queued', 'sending', 'sent') OR (state = 'confirmed' AND answer_done = 0) ORDER BY at, rowid").all()
      .map((m) => ({ id: m.thread, state: m.state, who: m.who, at: m.at, stateAt: m.state_at, session: m.session, pane: m.pane, repo: m.repo, branch: m.branch, row: m.row, text: textIn(m.thread, 1) })),
    cancel: (id, who, isOwner) => { const m = meta(id); return Boolean(m) && (isOwner === true || m.who === who) && tx(() => { const ok = move(id, 'queued', 'cancelled', null); if (ok) note(who, 'chat_cancel', { session: m.session, thread: id }); return ok; }); },
    sentSince: (who, since) => db.prepare('SELECT count(*) AS n FROM chat_meta WHERE who = ? AND at >= ?').get(who, since).n,
    // For a viewer the rule of search() holds; without one it is the desk's own look.
    sends: (session, viewer = { isOwner: true }) => db.prepare('SELECT thread, who, at, state, why FROM chat_meta WHERE session = ? AND at >= ? AND private <= ? ORDER BY at, rowid').all(session, now() - DAY, viewer?.isOwner === true ? 1 : 0).map((m) => ({ id: m.thread, who: m.who, at: new Date(m.at).toISOString(), state: m.state, why: m.why })),
    pickOf: (key) => db.prepare('SELECT session FROM chat_pick WHERE key = ?').get(key)?.session ?? null,
    setPick: (key, session, who) => tx(() => {
      db.prepare('INSERT INTO chat_pick (key, session, by, at) VALUES (?,?,?,?) ON CONFLICT (key) DO UPDATE SET session = excluded.session, by = excluded.by, at = excluded.at').run(key, session, who, iso());
      note(who, 'chat_pick', { session });
    }),
    sendOn: () => kv('send') === 'on',
    setSend: (on, who) => tx(() => {
      db.prepare("UPDATE chat_state SET v = ? WHERE k = 'send'").run(on === true ? 'on' : 'off');
      if (on !== true) db.prepare("UPDATE chat_meta SET state = 'cancelled', why = 'sending switched off', state_at = ? WHERE state = 'queued'").run(now());
      note(who, 'chat_switch', { reason: on === true ? 'on' : 'off' });
    }),
    close: () => { clearInterval(daily); db.close(); },
  };
}

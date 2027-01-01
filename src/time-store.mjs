// T-0429 (My time): what is kept, in its own small database. No message text, title or path: a transcript is known by a hash of its path.
import { createHash, randomBytes } from 'node:crypto';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { closeToOthers } from './chat-api.mjs';
import { GROUP_ID_RE, KEEP_DAY_DAYS, KEEP_MOMENT_DAYS, cleanGroups, cleanSettings, fault } from './time-contract.mjs';

const DAY = 86400000;
// warned.grp + stage is the key of a day: a stage speaks once, also after a restart; limit_min is the limit it spoke for, and a higher one lets it speak again. days.grp '' = Other.
const TABLES = `
  CREATE TABLE IF NOT EXISTS moments (id TEXT PRIMARY KEY, at INTEGER NOT NULL, person TEXT NOT NULL, machine TEXT NOT NULL, kind TEXT NOT NULL,
    session TEXT, repo TEXT, ticket TEXT, page TEXT, relay INTEGER NOT NULL DEFAULT 0);
  CREATE INDEX IF NOT EXISTS moments_at ON moments (person, at);
  CREATE TABLE IF NOT EXISTS manual (id INTEGER PRIMARY KEY, person TEXT NOT NULL, grp TEXT NOT NULL, kind TEXT NOT NULL, from_at INTEGER NOT NULL, to_at INTEGER, min INTEGER);
  CREATE TABLE IF NOT EXISTS setup (person TEXT PRIMARY KEY, body TEXT NOT NULL, rev INTEGER NOT NULL, at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS days (day TEXT NOT NULL, person TEXT NOT NULL, grp TEXT NOT NULL, name TEXT NOT NULL, limit_min INTEGER, used_ms INTEGER NOT NULL, PRIMARY KEY (day, person, grp));
  CREATE TABLE IF NOT EXISTS warned (day TEXT NOT NULL, person TEXT NOT NULL, grp TEXT NOT NULL, stage TEXT NOT NULL, at INTEGER NOT NULL, closed_at INTEGER, limit_min INTEGER, PRIMARY KEY (day, person, grp, stage));
  CREATE TABLE IF NOT EXISTS cursors (file TEXT PRIMARY KEY, ino INTEGER NOT NULL, pos INTEGER NOT NULL, skip INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, tmux TEXT, cwd_repo TEXT, seen INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL);`;
const nameOf = (file) => createHash('sha256').update(file).digest('hex').slice(0, 32);
export const newGroupId = () => `g${randomBytes(4).toString('hex')}`;

// Throws when the file cannot be opened or closed to others: the caller runs on without it.
export function openTimeStore({ file, now = Date.now }) {
  const db = new DatabaseSync(file, { timeout: 5000 });
  try {
    db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA secure_delete = ON;'); db.exec(TABLES);
    if (!db.prepare('PRAGMA table_info(warned)').all().some((c) => c.name === 'limit_min')) db.exec('ALTER TABLE warned ADD COLUMN limit_min INTEGER'); // a file from before the column: null = any limit
    const open = closeToOthers(dirname(file), file); if (open) throw new Error(open);
  } catch (e) { db.close(); throw e; }
  const made = new Map(), sql = (text) => { let s = made.get(text); if (!s) made.set(text, s = db.prepare(text)); return s; };
  function tx(fn) {
    db.exec('BEGIN IMMEDIATE');
    try { const v = fn(); db.exec('COMMIT'); return v; } catch (e) { try { db.exec('ROLLBACK'); } catch { /* already rolled back */ } throw e; }
  }

  const put = (list) => { let n = 0; for (const m of list) n += Number(sql('INSERT OR IGNORE INTO moments (id, at, person, machine, kind, session, repo, ticket, page, relay) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .run(m.id, m.at, m.person, m.machine, m.kind, m.session ?? null, m.repo ?? null, m.ticket ?? null, m.page ?? null, m.relay ?? 0).changes); return n; };
  const place = (c) => sql('INSERT INTO cursors (file, ino, pos, skip) VALUES (?,?,?,?) ON CONFLICT (file) DO UPDATE SET ino = excluded.ino, pos = excluded.pos, skip = excluded.skip').run(nameOf(c.file), c.ino, c.pos, c.skip ?? 0);
  const putKv = (k, v) => sql('INSERT INTO kv (k, v) VALUES (?,?) ON CONFLICT (k) DO UPDATE SET v = excluded.v').run(k, String(v));
  const kv = (k) => sql('SELECT v FROM kv WHERE k = ?').get(k)?.v ?? null;
  const setup = (person) => { const row = sql('SELECT body, rev FROM setup WHERE person = ?').get(person), b = row ? JSON.parse(row.body) : {}; return { rev: row?.rev ?? 0, groups: b.groups ?? [], settings: cleanSettings(b.settings) }; };
  const stop = (person, at) => Number(sql("UPDATE manual SET to_at = MAX(from_at, ?) WHERE person = ? AND kind = 'timer' AND to_at IS NULL").run(at, person).changes) > 0;

  return {
    addMoments: (list) => tx(() => put(list)),
    addWithCursor: (list, cursor, { skipped = 0 } = {}) => tx(() => { const n = put(list); place(cursor); if (skipped) putKv('skipped', Number(kv('skipped') ?? 0) + skipped); return n; }),
    momentsBetween: (person, from, to) => sql('SELECT * FROM moments WHERE person = ? AND at >= ? AND at <= ? ORDER BY at, id').all(person, from, to),
    firstMoment: (person) => sql('SELECT min(at) AS at FROM moments WHERE person = ?').get(person).at ?? null,
    // The names of the kept moments, for the editor.
    names: (person) => Object.fromEntries([['repos', 'repo'], ['sessions', 'session'], ['tickets', 'ticket']].map(([k, col]) => [k, sql(`SELECT DISTINCT ${col} AS v FROM moments WHERE person = ? AND ${col} IS NOT NULL ORDER BY ${col}`).all(person).map((r) => r.v)])),
    cursor: (file) => sql('SELECT ino, pos, skip FROM cursors WHERE file = ?').get(nameOf(file)) ?? null,
    allCursors: () => sql('SELECT file, ino, pos, skip FROM cursors').all(),
    setCursor: (c) => place(c), setCursors: (list) => tx(() => { for (const c of list) place(c); }),
    session: (id) => sql('SELECT tmux, cwd_repo, seen FROM sessions WHERE id = ?').get(id) ?? null,
    setSession: (id, tmux, repo) => sql('INSERT INTO sessions (id, tmux, cwd_repo, seen) VALUES (?,?,?,?) ON CONFLICT (id) DO UPDATE SET tmux = excluded.tmux, cwd_repo = excluded.cwd_repo, seen = excluded.seen').run(id, tmux ?? null, repo ?? null, now()),
    kv, setKv: (k, v) => putKv(k, v),

    setup,
    // Checked inside the write, so two pages at once cannot both win. A removed group takes its timers and added minutes along.
    saveSetup: (person, rev, { groups, settings }) => tx(() => {
      const was = setup(person); if (rev !== was.rev) throw fault('stale_rev', 'changed elsewhere, read again');
      const given = Array.isArray(groups) ? groups.map((g) => g?.id).filter((id) => typeof id === 'string' && GROUP_ID_RE.test(id)) : [];
      const next = { groups: cleanGroups(groups, { keptIds: [...was.groups.map((g) => g.id), ...given], newId: newGroupId }), settings: cleanSettings(settings ?? was.settings) };
      sql('INSERT INTO setup (person, body, rev, at) VALUES (?,?,?,?) ON CONFLICT (person) DO UPDATE SET body = excluded.body, rev = excluded.rev, at = excluded.at').run(person, JSON.stringify(next), rev + 1, new Date(now()).toISOString());
      for (const g of was.groups) if (!next.groups.some((x) => x.id === g.id)) sql('DELETE FROM manual WHERE person = ? AND grp = ?').run(person, g.id);
      return { rev: rev + 1, ...next };
    }),

    // Timers and added minutes that begin in [from, to). A timer never runs over a day start, so the day of its start is its only day.
    timers: (person, from, to) => sql('SELECT id, grp, kind, from_at, to_at, min FROM manual WHERE person = ? AND from_at >= ? AND from_at < ? ORDER BY from_at, id').all(person, from, to),
    running: (person) => sql("SELECT id, grp, from_at FROM manual WHERE person = ? AND kind = 'timer' AND to_at IS NULL").get(person) ?? null,
    startTimer: (person, grp, at) => tx(() => { stop(person, at); sql("INSERT INTO manual (person, grp, kind, from_at) VALUES (?,?,'timer',?)").run(person, grp, at); }),
    stopTimer: (person, at) => stop(person, at),
    addMinutes: (person, grp, min, at) => { sql("INSERT INTO manual (person, grp, kind, from_at, min) VALUES (?,?,'add',?,?)").run(person, grp, at, min); },

    // rows: [{ grp, name, limitMin, usedMs }], the whole day. The name and the limit of a past day stay as they were on that day.
    putDay: (day, person, rows, { today = false } = {}) => tx(() => {
      const was = new Map(sql('SELECT grp, name, limit_min FROM days WHERE day = ? AND person = ?').all(day, person).map((r) => [r.grp, r]));
      sql('DELETE FROM days WHERE day = ? AND person = ?').run(day, person);
      for (const r of rows) { const old = today ? null : was.get(r.grp); sql('INSERT INTO days (day, person, grp, name, limit_min, used_ms) VALUES (?,?,?,?,?,?)').run(day, person, r.grp, old?.name ?? r.name, today ? r.limitMin ?? null : old?.limit_min ?? null, r.usedMs); }
    }),
    days: (person, fromDay, toDay) => sql('SELECT day, grp, name, limit_min, used_ms FROM days WHERE person = ? AND day >= ? AND day <= ? ORDER BY day, rowid').all(person, fromDay, toDay),

    fired: (day, person) => sql('SELECT grp, stage, at, closed_at, limit_min FROM warned WHERE day = ? AND person = ? ORDER BY at, rowid').all(day, person),
    fire: (day, person, grp, stage, at, closedAt = null, limitMin = null) => Number(sql(`INSERT INTO warned (day, person, grp, stage, at, closed_at, limit_min) VALUES (?,?,?,?,?,?,?)
      ON CONFLICT (day, person, grp, stage) DO UPDATE SET at = excluded.at, closed_at = excluded.closed_at, limit_min = excluded.limit_min WHERE warned.limit_min < excluded.limit_min`).run(day, person, grp, stage, at, closedAt, limitMin).changes) > 0,
    dismiss: (day, person, grp, stage, at) => { sql('UPDATE warned SET closed_at = ? WHERE day = ? AND person = ? AND grp = ? AND stage = ? AND closed_at IS NULL').run(at, day, person, grp, stage); },

    // files: the transcripts that are there now; not given = their places stay.
    clean: (t = now(), { files = null } = {}) => tx(() => {
      const old = t - KEEP_MOMENT_DAYS * DAY, day = new Date(t - KEEP_DAY_DAYS * DAY).toISOString().slice(0, 10);
      sql('DELETE FROM moments WHERE at < ?').run(old); sql('DELETE FROM manual WHERE from_at < ?').run(old); sql('DELETE FROM sessions WHERE seen < ?').run(old);
      sql('DELETE FROM days WHERE day < ?').run(day); sql('DELETE FROM warned WHERE day < ?').run(day);
      if (files) { const there = new Set(files.map(nameOf)); for (const { file: f } of sql('SELECT file FROM cursors').all()) if (!there.has(f)) sql('DELETE FROM cursors WHERE file = ?').run(f); }
    }),
    // Groups and settings stay, and so do the places in the files: nothing that is deleted is read again.
    wipe: (person) => tx(() => { for (const t of ['moments', 'manual', 'days', 'warned']) sql(`DELETE FROM ${t} WHERE person = ?`).run(person); for (const k of ['since', 'wiped']) putKv(k, now()); putKv('skipped', 0); }),
    close: () => db.close(),
  };
}

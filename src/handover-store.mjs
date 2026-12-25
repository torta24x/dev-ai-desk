// Account handover (T-0247): the record of each run, in the board's desk.sqlite through a connection of its own.
// One open real run at a time holds across processes (a partial unique index); a dry run is never counted and never in the way. handover_steps only grows: the database itself refuses a change or a delete.
import { DatabaseSync } from 'node:sqlite';
import { END_STATES, PROOFS, SIDE_STATES, STATES, refuse } from './handover-contract.mjs';

const TRIES = 5, WAIT_MS = 5000, QUICK_MS = 250, CLASH = new Set([5, 6]), UNIQUE = 2067; // busy, locked ; unique index
const TABLES = `CREATE TABLE IF NOT EXISTS handover_runs (id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('dry', 'real')), account_from TEXT NOT NULL, account_to TEXT NOT NULL,
    flow_before TEXT, flow_after TEXT NOT NULL, started_by TEXT NOT NULL, door TEXT NOT NULL, state TEXT NOT NULL, result TEXT, wait TEXT, failed TEXT, back_of TEXT, dir TEXT NOT NULL,
    contract INTEGER NOT NULL, engine_sha TEXT, created_at TEXT NOT NULL, owner TEXT, beat_at TEXT, closed_at TEXT, counts TEXT, snapshot TEXT, checks TEXT);
  CREATE UNIQUE INDEX IF NOT EXISTS handover_one_open ON handover_runs (kind) WHERE closed_at IS NULL AND kind = 'real';
  CREATE TABLE IF NOT EXISTS handover_sessions (run TEXT NOT NULL, n INTEGER NOT NULL, name TEXT NOT NULL, row TEXT NOT NULL, PRIMARY KEY (run, name));
  CREATE TABLE IF NOT EXISTS handover_steps (seq INTEGER PRIMARY KEY AUTOINCREMENT, run TEXT NOT NULL, phase INTEGER NOT NULL, session TEXT NOT NULL DEFAULT '', step TEXT NOT NULL,
    what TEXT NOT NULL CHECK (what IN ('intent', 'done', 'fail')), code TEXT, at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS handover_data (run TEXT NOT NULL, session TEXT NOT NULL DEFAULT '', data TEXT NOT NULL, PRIMARY KEY (run, session));
  CREATE TABLE IF NOT EXISTS handover_orders (seq INTEGER PRIMARY KEY AUTOINCREMENT, run TEXT NOT NULL, what TEXT NOT NULL, args TEXT NOT NULL, by_whom TEXT NOT NULL, door TEXT NOT NULL,
    at TEXT NOT NULL, taken_at TEXT);
  CREATE TABLE IF NOT EXISTS handover_numbers (n INTEGER PRIMARY KEY AUTOINCREMENT, run TEXT NOT NULL, session TEXT NOT NULL, step TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS handover_steps_run ON handover_steps (run, seq);
  CREATE TRIGGER IF NOT EXISTS handover_steps_keep BEFORE UPDATE ON handover_steps BEGIN SELECT RAISE(ABORT, 'handover_steps only grows'); END;
  CREATE TRIGGER IF NOT EXISTS handover_steps_stay BEFORE DELETE ON handover_steps BEGIN SELECT RAISE(ABORT, 'handover_steps only grows'); END;`;
const COLUMN = { id: 'id', kind: 'kind', from: 'account_from', to: 'account_to', flowBefore: 'flow_before', flowAfter: 'flow_after', startedBy: 'started_by', door: 'door', state: 'state',
  result: 'result', wait: 'wait', failed: 'failed', backOf: 'back_of', dir: 'dir', contract: 'contract', engineSha: 'engine_sha', createdAt: 'created_at', beatAt: 'beat_at', closedAt: 'closed_at', counts: 'counts' };
const PATCH = ['state', 'result', 'wait', 'failed', 'counts', 'flowBefore', 'engineSha'];
const parse = (t) => (t == null ? null : JSON.parse(t));

export function openHandoverStore({ file, now = Date.now }) {
  const db = new DatabaseSync(file, { timeout: WAIT_MS });
  const iso = () => new Date(now()).toISOString();
  // Takes the write lock first (as chat-log.mjs does), so what fn reads cannot change under it. One inside another is a part of it.
  let inside = false;
  function tx(fn, tries = TRIES) {
    if (inside) return fn();
    for (let i = 1; ; i++) {
      try { db.exec('BEGIN IMMEDIATE'); } catch (e) { if (!CLASH.has(e.errcode)) throw e; if (i < tries) continue; throw refuse('store_busy'); }
      inside = true; try { const v = fn(); db.exec('COMMIT'); return v; }
      catch (e) { try { db.exec('ROLLBACK'); } catch { /* already rolled back */ } if (i < tries && CLASH.has(e.errcode)) continue; throw e; }
      finally { inside = false; }
    }
  }
  tx(() => db.exec(TABLES));
  const out = (r) => (r ? Object.fromEntries(Object.entries(COLUMN).map(([k, c]) => [k, k === 'counts' ? parse(r[c]) : r[c]])) : null);
  const one = (where, ...a) => out(db.prepare(`SELECT * FROM handover_runs WHERE ${where} ORDER BY created_at DESC, rowid DESC LIMIT 1`).get(...a));
  const run = (id) => one('id = ?', id);
  const openRun = () => one("kind = 'real' AND closed_at IS NULL");

  // quick: one short try, for a caller that must not be held (the desk's page).
  // data = what a real run was asked to do (see "a real run" below).
  function createRun(row, { quick = false, data = null } = {}) {
    const full = { flowBefore: null, state: 'DRAFT', result: null, wait: null, failed: null, backOf: null, engineSha: null, createdAt: iso(), beatAt: null, closedAt: null, ...row, counts: null };
    if (quick) db.exec(`PRAGMA busy_timeout = ${QUICK_MS}`);
    try {
      return tx(() => {
        const keys = Object.keys(COLUMN);
        db.prepare(`INSERT INTO handover_runs (${keys.map((k) => COLUMN[k]).join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`).run(...keys.map((k) => full[k] ?? null));
        if (data) put(full.id, null, data);
        return run(full.id);
      }, quick ? 1 : TRIES);
    } catch (e) { const other = e.errcode === UNIQUE && openRun(); if (other) throw refuse('run_open', { run: other.id }); throw e; }
    finally { if (quick) db.exec(`PRAGMA busy_timeout = ${WAIT_MS}`); }
  }
  function patch(id, more) {
    const keys = Object.keys(more); if (keys.some((k) => !PATCH.includes(k))) throw new Error(`handover store: patch ${keys}`);
    if (keys.includes('state') && (![...STATES, ...SIDE_STATES].includes(more.state) || END_STATES.includes(more.state))) throw new Error(`handover store: ${more.state} is no state to go to`);
    db.prepare(`UPDATE handover_runs SET ${keys.map((k) => `${COLUMN[k]} = ?`).join(', ')} WHERE id = ? AND closed_at IS NULL`).run(...keys.map((k) => (k === 'counts' ? JSON.stringify(more[k]) : more[k])), id);
    return run(id);
  }
  function putLook(id, { snapshot, checks }) {
      if (snapshot) {
        const { sessions, ...rest } = snapshot;
        db.prepare('UPDATE handover_runs SET snapshot = ? WHERE id = ?').run(JSON.stringify(rest), id);
        db.prepare('DELETE FROM handover_sessions WHERE run = ?').run(id);
        sessions.forEach((s, n) => db.prepare('INSERT INTO handover_sessions (run, n, name, row) VALUES (?,?,?,?)').run(id, n, s.name, JSON.stringify(s)));
      }
      if (checks) db.prepare('UPDATE handover_runs SET checks = ? WHERE id = ?').run(JSON.stringify(checks), id);
  }
  function look(id) {
    const r = db.prepare('SELECT snapshot, checks FROM handover_runs WHERE id = ?').get(id); if (!r || (!r.snapshot && !r.checks)) return null;
    const sessions = db.prepare('SELECT row FROM handover_sessions WHERE run = ? ORDER BY n').all(id).map((s) => parse(s.row));
    return { snapshot: r.snapshot ? { ...parse(r.snapshot), sessions } : null, checks: parse(r.checks) };
  }
  const STEP = 'SELECT seq, phase, session, step, what, code, at FROM handover_steps';
  const step = (r) => (r ? { ...r, session: r.session || null } : null);
  function close(id, state) {
    if (!END_STATES.includes(state)) throw new Error(`handover store: ${state} is no end`);
    db.prepare('UPDATE handover_runs SET state = ?, closed_at = ? WHERE id = ? AND closed_at IS NULL').run(state, iso(), id); return run(id);
  }
  const note = ({ run: id, phase, session = null, step: name, what, code = null }) => { db.prepare('INSERT INTO handover_steps (run, phase, session, step, what, code, at) VALUES (?,?,?,?,?,?,?)').run(id, phase, session ?? '', name, what, code, iso()); };

  // ---- a real run. data = small facts beside the journal: of the run (session null) and of each session. Orders are what the
  // owner asked at a door; the engine takes them, so an order given while it ends or is down is never lost.
  const facts = (id, session) => parse(db.prepare('SELECT data FROM handover_data WHERE run = ? AND session = ?').get(id, session ?? '')?.data) ?? {};
  const put = (id, session, more) => { db.prepare('INSERT INTO handover_data (run, session, data) VALUES (?,?,?) ON CONFLICT (run, session) DO UPDATE SET data = excluded.data').run(id, session ?? '', JSON.stringify({ ...facts(id, session), ...more })); };
  const waiting = (id) => db.prepare('SELECT seq, what, args, by_whom AS by, door, at FROM handover_orders WHERE run = ? AND taken_at IS NULL ORDER BY seq').all(id).map((o) => ({ ...o, args: parse(o.args) }));
  // allowed(row, facts, worked on) throws when the order cannot be given now. -> true when an engine works on this run and will see it.
  const order = (id, { what, args = {}, by, door }, staleBefore, allowed) => tx(() => {
    const row = run(id); if (!row) throw refuse('no_run'); const works = Boolean(row.beatAt) && row.beatAt >= staleBefore; allowed(row, facts(id), works);
    db.prepare('INSERT INTO handover_orders (run, what, args, by_whom, door, at) VALUES (?,?,?,?,?,?)').run(id, what, JSON.stringify(args), by, door, iso()); return works; });
  function orders(id, fn) {
    const all = waiting(id); for (const o of all) { fn(o); db.prepare('UPDATE handover_orders SET taken_at = ? WHERE seq = ?').run(iso(), o.seq); }
    return all.length;
  }
  // The engine goes home. Not while an order waits: whoever gave it saw an engine at work and started none.
  function leave(id) {
    if (waiting(id).length) return false;
    db.prepare('UPDATE handover_runs SET owner = NULL, beat_at = NULL WHERE id = ?').run(id); return true;
  }
  const number = (id, session, name) => Number(db.prepare('INSERT INTO handover_numbers (run, session, step) VALUES (?,?,?)').run(id, session, name).lastInsertRowid);

  // Does fn in one transaction, only while the run is open and this engine owns it (null = nobody has taken it yet).
  const owned = (id, owner, fn) => tx(() => { if (!db.prepare('SELECT 1 FROM handover_runs WHERE id = ? AND closed_at IS NULL AND owner IS ?').get(id, owner)) throw refuse('run_taken'); return fn(); });
  function take(id, owner, staleBefore) {
    const got = tx(() => Number(db.prepare('UPDATE handover_runs SET owner = ?, beat_at = ? WHERE id = ? AND closed_at IS NULL AND (owner IS NULL OR owner = ? OR beat_at < ?)').run(owner, iso(), id, owner, staleBefore).changes));
    if (!got) throw refuse('run_taken');
    const mine = (fn) => (...a) => owned(id, owner, () => fn(id, ...a));
    return { patch: mine(patch), close: mine(close), putLook: mine(putLook), note: mine((_, r) => note(r)),
      put: mine(put), orders: mine(orders), leave: mine(leave), number: mine(number),
      beat: () => { db.prepare('UPDATE handover_runs SET beat_at = ? WHERE id = ? AND closed_at IS NULL AND owner = ?').run(iso(), id, owner); } };
  }
  return { createRun, run, openRun, facts, order, pending: (id) => waiting(id).length > 0, patch, look, close, note, owned, take, putLook: (id, l) => tx(() => putLook(id, l)),
    runs: ({ limit = 50 } = {}) => db.prepare('SELECT * FROM handover_runs ORDER BY created_at DESC, rowid DESC LIMIT ?').all(limit).map(out),
    last: ({ run: id, phase, session = null, step: name }) => step(db.prepare(`${STEP} WHERE run = ? AND phase = ? AND session = ? AND step = ? ORDER BY seq DESC LIMIT 1`).get(id, phase, session ?? '', name)),
    steps: (id) => db.prepare(`${STEP} WHERE run = ? ORDER BY seq`).all(id).map(step),
    end: () => db.close() };
}

// The journal law: intent is written before any outside effect, done only after its proof. act() waits for that proof itself
// and throws when it does not come. A step begun before is looked at first (probe): done = record it and go on; not_done =
// do it; anything else, an error too = stop with a code, never repeat it blind. Only an effect is a step: a proof (PROOFS) must
// look again each time. Each line is written only while the run is open and this engine owns it.
export function openJournal({ store, run, owner = null }) {
  const write = (line) => store.owned(run, owner, () => store.note(line));
  async function step({ phase, step: name, session = null, probe, act }) {
    if (PROOFS.includes(name)) throw new Error(`handover: ${name} is a proof, not a step`);
    const key = { run, phase, session, step: name }; const names = session ? `${name} ${session}` : name;
    const before = store.last(key);
    if (before?.what === 'done') return { did: false, value: null };
    if (before) {
      let p = 'unknown'; try { p = await probe(); } catch { /* unknown */ }
      if (p === 'done') { write({ ...key, what: 'done' }); return { did: false, value: null }; }
      if (p !== 'not_done') { write({ ...key, what: 'fail', code: 'step_unknown' }); throw refuse('step_unknown', { names }); }
    }
    write({ ...key, what: 'intent' });
    let value; try { value = await act(); } catch (e) { write({ ...key, what: 'fail', code: typeof e?.code === 'string' && e.reason ? e.code : 'step_failed' }); throw e; }
    write({ ...key, what: 'done' });
    return { did: true, value };
  }
  return { step };
}

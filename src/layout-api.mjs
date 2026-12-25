// Delta 2026-12-22 (T-0218): the window sizes and card places of each person, kept in their own small database.
// GET and POST /api/layout, on both listeners. The row belongs to the name the server checked; a name in the body is ignored.
// The contract is in docs/layout.md.
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { closeToOthers } from './chat-api.mjs';
import { DeskError } from './store.mjs';
import { kindOf as kindToday } from './signin.mjs';

const NAME = /^[A-Za-z0-9 :._-]{1,64}$/;
const MAX_TABS = 24, MAX_IDS = 64, MAX_CELL = 500, MAX_STORED = 32_768, MAX_BODY = 65_536, PER_MINUTE = 60;
const refused = (what) => new DeskError('bad_layout', what);
const tooBig = () => ({ status: 413, body: { error: 'too_big', message: 'the layout is too large' } });
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const hostOf = (h) => { try { return new URL(`http://${h}`).host.toLowerCase(); } catch { return null; } };
// A word every object already has (__proto__, constructor) is no name: written as a key it would change more than this record.
const isName = (v) => typeof v === 'string' && NAME.test(v) && !(v in {});
const isCell = (v) => isObject(v) && Object.keys(v).length === 4 && ['x', 'y', 'w', 'h'].every((k) => Object.hasOwn(v, k) && Number.isInteger(v[k]) && v[k] >= 0 && v[k] <= MAX_CELL);
const isValue = (v) => v === null || Number.isFinite(v) || isCell(v);

// The three changes a person can make. -> the new pages, or a refusal.
function changed(pages, b) {
  if (!isObject(b)) throw refused('the body is one object');
  const { tab, set, reset } = b;
  if (reset === 'all' && tab === undefined && set === undefined) return {};
  if (!isName(tab)) throw refused('unknown tab name');
  const { [tab]: before = {}, ...others } = pages;
  if (reset === true && set === undefined) return others;
  if (reset !== undefined || !isObject(set)) throw refused('send set, or reset');
  const ids = { ...before };
  for (const [id, value] of Object.entries(set)) {
    if (!isName(id) || !isValue(value)) throw refused('a value is a number, or whole x, y, w, h');
    if (value === null) delete ids[id]; else ids[id] = value;
  }
  if (Object.keys(ids).length > MAX_IDS) throw refused(`at most ${MAX_IDS} windows in one tab`);
  const next = Object.keys(ids).length ? { ...others, [tab]: ids } : others;
  if (Object.keys(next).length > MAX_TABS) throw refused(`at most ${MAX_TABS} tabs`);
  return next;
}

// The same rule as the chat: JSON only, and from the desk's own address (or one in public.origins). A request with no Origin is no page.
// Δ 2026-12-22 (T-0171 review r2): its own function, so POST /api/system/refresh asks the same.
export function originCheck(config) {
  const origins = Array.isArray(config.public?.origins) ? config.public.origins.map((o) => String(o).toLowerCase()) : [];
  return (headers) => {
    if (!/^application\/json\s*(?:;|$)/i.test(String(headers['content-type'] ?? ''))) return false;
    if (headers.origin === undefined) return true;
    const from = hostOf(String(headers.origin).replace(/^https?:\/\//i, '')); return Boolean(from) && (from === hostOf(String(headers.host ?? '')) || origins.includes(from));
  };
}

// -> the layouts, or null when the file cannot be opened or closed to others: the desk runs on without them.
// Δ 2026-12-25 (T-0269): kindOf(who) -> admin, view, agent or null, handed in by the start; not given = the rule of before the sign-in.
export function openLayouts({ file, config, now = Date.now, kindOf = kindToday(config) }) {
  let db;
  try {
    db = new DatabaseSync(file, { timeout: 5000 });
    db.exec('CREATE TABLE IF NOT EXISTS layouts (user TEXT PRIMARY KEY, body TEXT NOT NULL, rev INTEGER NOT NULL, at TEXT NOT NULL)');
    const open = closeToOthers(dirname(file), file); if (open) throw new Error(open);
  } catch (e) { db?.close(); console.error(`window sizes are not kept: ${e.message}`); return null; }
  const sameOrigin = originCheck(config);

  const read = (who) => { const row = db.prepare('SELECT body, rev FROM layouts WHERE user = ?').get(who); return { who, rev: row?.rev ?? 0, pages: row ? JSON.parse(row.body) : {} }; };
  // The write lock comes first, so two changes at once each build on the other. -> the new record, or null when it is too large.
  function write(who, b) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const was = read(who), pages = changed(was.pages, b), body = JSON.stringify(pages), rev = was.rev + 1;
      if (body.length > MAX_STORED) { db.exec('ROLLBACK'); return null; }
      db.prepare('INSERT INTO layouts (user, body, rev, at) VALUES (?,?,?,?) ON CONFLICT (user) DO UPDATE SET body = excluded.body, rev = excluded.rev, at = excluded.at').run(who, body, rev, new Date(now()).toISOString());
      db.exec('COMMIT'); return { who, rev, pages };
    } catch (e) { try { db.exec('ROLLBACK'); } catch { /* already rolled back */ } throw e; }
  }

  const posts = new Map(); // who -> times of the last minute; only people on the user list get here
  function countPost(who) {
    const t = now(), recent = (posts.get(who) ?? []).filter((x) => t - x < 60_000);
    if (recent.length >= PER_MINUTE) throw new DeskError('rate_limited', 'too many changes; wait a minute');
    posts.set(who, [...recent, t]);
  }

  // who = the name the server checked. readBody(max) is called only after every gate. -> { status, body }
  async function route({ method, path, who, headers = {}, readBody }) {
    if (!['admin', 'view'].includes(kindOf(who))) throw new DeskError('person_only', 'only a person keeps window sizes');
    if (path !== '/api/layout' || !['GET', 'POST'].includes(method)) throw new DeskError('not_found', 'no such route');
    if (method === 'GET') return { status: 200, body: read(who) };
    if (!sameOrigin(headers)) throw new DeskError('bad_origin', 'refused');
    countPost(who);
    if (Number(headers['content-length']) > MAX_BODY) return tooBig();
    let b; try { b = await readBody(MAX_BODY); } catch (e) { if (e.code === 'too_big') return tooBig(); throw e; }
    const kept = write(who, b); return kept ? { status: 200, body: kept } : tooBig();
  }
  return { route, close: () => db.close() };
}

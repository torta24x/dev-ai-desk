// Ticket store: the one place every rule of the board lives. The API, the CLI and the manager
// agent all go through these functions, so a rule enforced here cannot be skipped from the UI.
import { decideError } from './decide-rule.mjs';
import { validSteps, STEP_MAX, STEPS_MAX } from './stage.mjs'; // T-0007
import { DatabaseSync } from 'node:sqlite';
import { posix, join as joinPath, dirname as dirOf } from 'node:path';
import { lstatSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { checkSheet, checkRun, openRound, verdictOf, shotsKept, OPEN_MAX } from './test-loop.mjs';

// Who may move a ticket where. Blocked is a flag on a ticket, not a column.
export const STATUSES = ['inbox', 'ready', 'building', 'paused', 'review', 'waiting_owner', 'done', 'duplicate'];
export const MOVES = {
  inbox: ['ready', 'duplicate'],
  ready: ['building', 'inbox'],
  building: ['review', 'ready', 'paused'],
  paused: ['building', 'ready'], // the manager pauses an agent only after its work is saved to a pause file
  review: ['building', 'waiting_owner'],
  waiting_owner: ['done', 'building'],
  done: [],
  duplicate: [],
};
const ACTIVE = ['ready', 'building', 'paused', 'review', 'waiting_owner']; // statuses whose file claims are live
const CORE = ['name', 'ownerWords', 'prompt', 'acceptance', 'priority', 'repo', 'receivedFrom', 'receivedVia',
  'agent', 'model', 'branch', 'finalBranch', 'duplicateOf'];
const COL = { ownerWords: 'owner_words', receivedFrom: 'received_from', receivedVia: 'received_via',
  finalBranch: 'final_branch', duplicateOf: 'duplicate_of' };
const col = (k) => COL[k] ?? k;
// What a builder must leave on a ticket before the owner is asked to look. The pull request is the owner's to record.
const PROOF = ['checks', 'review', 'commits', 'snippet'];
// Proof is text that says something: a non-blank string, or a non-empty list or object whose every entry is
// proof (numbers allowed inside, such as a test count). true, 3, [] and {x: null} are not proof.
// Text shows something only if it has a letter, digit, punctuation, symbol or private-use (icon font) glyph
// once the marks Unicode says draw nothing (Default_Ignorable_Code_Point: zero-width, joiners, variation
// selectors, Hangul fillers ...) and the two blank glyphs it leaves out (Braille blank, null notehead) are gone.
// unseen() removes those marks, so text that only looks the same is stored the same.
const DRAWS_NOTHING = /[\p{Default_Ignorable_Code_Point}\u2800\u{1d159}]/gu;
const unseen = (s) => String(s ?? '').replace(DRAWS_NOTHING, '');
const blank = (s) => !/[\p{L}\p{N}\p{P}\p{S}\p{Co}]/u.test(unseen(s));
const filled = (v) => (typeof v === 'string' ? !blank(v) : typeof v === 'number' ? Number.isFinite(v)
  : typeof v === 'boolean' ? true // inside a table: lint: true
  : v !== null && typeof v === 'object' && Object.keys(v).length > 0 && Object.values(v).every(filled));
const present = (v) => typeof v !== 'number' && typeof v !== 'boolean' && filled(v);
const SHOWN = ['waiting_owner', 'done']; // statuses whose proof the owner relies on

// One spelling per file, so ./a.js, a//a.js and x/../a.js are the same claim. Case is kept: Linux tells A.js from a.js.
const claimPath = (p) => {
  if (typeof p !== 'string' || blank(p)) fail('bad_value', 'each claimed path must be a file name');
  const n = posix.normalize(unseen(p).trim()).replace(/\/+$/, '');
  if (!n || posix.isAbsolute(n) || n === '.' || n === '..' || n.startsWith('../')) fail('bad_value', `${p} is not a path inside the repo`);
  return n;
};

// A person signs in and picks themselves on the board; an agent on the user list acts only through the desk command.
export const isPerson = (config, u) => config.users.includes(u) && !(config.agents ?? []).includes(u);

// ---- Close and Reopen of an answered junior issue (T-0393) ----
// Delta 2026-12-29 (T-0393): an owner (or a person on config.closers) closes an answered junior issue from any open column.
// An agent never closes: not on agents, not the auto-move user, even when named in owners or closers.
export const mayClose = (config, who) => {
  if ((config.agents ?? []).includes(who) || who === (config.autoMove?.user ?? 'auto')) return false;
  if ((config.owners ?? []).includes(who)) return true;
  return Array.isArray(config.closers) && config.closers.includes(who) && isPerson(config, who);
};
const ANSWER_LINE = /^Owner answer \d{2}-\d{2}: [A-H](?: \([^)\n]*\))?\.?[ \t\r]*$/gm; // the same pattern is in public/panel.js
const LIVE_ID = /^[0-9a-f]{7,40}$/i;
const textOf = (v) => (typeof v === 'string' && !blank(v) ? v : null);
const oneLine = (s) => [...unseen(String(s).split('\n').find((l) => !blank(l)) ?? '').trim()].slice(0, 80).join('').trimEnd().replace(/\.$/, '');
// null, or { by, shown, live }: where the owner's answer stands on the ticket, and the commit that went live.
export function answerOf(t) {
  const f = t?.fields ?? {};
  const liveBy = ['live', 'deployed'].find((k) => typeof f[k] === 'string' && LIVE_ID.test(f[k].trim()));
  const live = liveBy ? f[liveBy].trim() : null;
  if (textOf(f.answer)) return { by: 'fields.answer', shown: oneLine(f.answer), live };
  if (textOf(f.designPick)) return { by: 'fields.designPick', shown: oneLine(f.designPick), live };
  const lines = String(t?.ownerWords ?? '').match(ANSWER_LINE);
  if (lines) return { by: 'ownerWords', shown: oneLine(lines.at(-1)), live };
  return live ? { by: `fields.${liveBy}`, shown: '', live } : null;
}
const CLOSABLE = ['inbox', 'ready', 'building', 'paused', 'review', 'waiting_owner'];

// Every refusal also carries a reason of a few plain words, which the board shows on a column it cannot drop on.
const REASONS = { bad_move: 'Not a next step', no_repeat_check: 'Needs repeat check', no_prompt: 'Needs a prompt',
  not_assigned: 'Needs agent and branch', at_capacity: 'Builders at capacity', no_proof: 'Proof not recorded', owner_only: 'Owner only',
  no_original: 'Name the original', no_pause_file: 'Pause file not saved', claimed: 'Files held elsewhere', unknown_user: 'Unknown user',
  not_found: 'No such ticket', bad_key: 'No such ticket', bad_value: 'Value not allowed', missing_level: 'Needs a level',
  agent_only: 'Only the manager auto-fills', owner_set: 'Owner set, kept',
  // Delta 2026-12-29 (T-0391): the test loop
  stale_sheet: 'Sheet changed, reload', bad_round: 'Not the open round', run_exists: 'Already recorded', no_sheet: 'No expected sheet',
  no_answer: 'No answer recorded', not_door: 'No close path' }; // Delta 2026-12-29 (T-0393)
export class DeskError extends Error {
  constructor(code, message, reason) { super(message); this.code = code; this.reason = reason ?? REASONS[code] ?? 'Not allowed'; }
}
const fail = (code, message, reason) => { throw new DeskError(code, message, reason); };

// The transition table: what each move does (label), what the board says about it (shows) and the prompt the
// manager gives the agent. Defaults come from config.example.json; rows in config.json replace them by from and to.
export function withTransitions(config, defaults = []) {
  const rows = config.transitions ?? [];
  if (!Array.isArray(rows) || !Array.isArray(defaults) || ![...rows, ...defaults].every((r) => r && typeof r.from === 'string' && typeof r.to === 'string'))
    throw new Error('config transitions must be a list of {from, to, label, shows, prompt}');
  const merged = new Map(defaults.map((r) => [`${r.from}>${r.to}`, r]));
  for (const r of rows) merged.set(`${r.from}>${r.to}`, r);
  return { ...config, transitions: [...merged.values()] };
}
// {pauseFile} is the ticket's pause file, or the last one once it has resumed; {pauseLine} is a sentence naming it, or nothing.
// Prompts name the pause file by its full path in the board's pause folder, so an agent in any folder finds it.
const fill = (template, t, pauseDir, usable = () => true) => {
  const found = t.fields.pauseFile ?? t.fields.lastPauseFile ?? ''; const name = found && usable(found) ? found : ''; // a missing file is never named
  const file = name && pauseDir ? joinPath(pauseDir, posix.basename(name)) : name;
  return String(template ?? '').replace(/\{(key|name|prompt|branch|agent|model|pauseFile|pauseLine|pauseDir)\}/g, (_, k) =>
    String(k === 'pauseFile' ? file : k === 'pauseLine' ? (file ? ` Read the pause file ${file} first.` : '') : k === 'pauseDir' ? pauseDir ?? 'data/pause' : t[k] ?? ''));
};
// Shapes a ticket's values must have; anything else is refused before it reaches the database.
const OWNER_ONLY = { core: ['finalBranch'], fields: ['pr'] }; // owner decision 2026-11-19
const plainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
// Sub-asks of one owner message, shown as T-00xx.n: { n, item, who, state, note }.
const ASK_KEYS = ['n', 'item', 'who', 'state', 'note'];
// stored: the asks already on the ticket. A row left exactly as it was is not re-checked against rules added
// later, so an old ask can never lock every later edit of the list.
function checkAsks(asks, stored = []) {
  const bad = (why) => fail('bad_value', `fields.asks ${why}`);
  if (!Array.isArray(asks)) bad('must be a list');
  if (asks.length > 30) bad('holds at most 30 asks');
  const seen = new Set();
  for (const a of asks) {
    if (!plainObject(a) || Object.keys(a).some((k) => !ASK_KEYS.includes(k))) bad('rows are {n, item, who, state, note}');
    const kept = stored.some((o) => JSON.stringify(o) === JSON.stringify(a));
    if (!Number.isInteger(a.n) || a.n < 1 || seen.has(a.n) || (a.n > 999 && !kept)) bad('numbers must be whole, 1 to 999, and not repeat'); seen.add(a.n);
    if (kept) continue;
    if (typeof a.item !== 'string' || blank(a.item) || a.item.length > 200) bad('item must be some text, at most 200 characters');
    // One plain line: no controls (newlines, escapes) and no invisible format marks (bidi overrides, zero-width
    // space), except the joiners emoji and some scripts need (U+200C, U+200D).
    for (const part of ['item', 'note']) if (typeof a[part] === 'string' && /\p{Cc}|\p{Zl}|\p{Zp}|(?![\u200C\u200D])\p{Cf}/u.test(a[part])) bad(`${part} must be one plain line of text`);
    if (!['agent', 'owner'].includes(a.who)) bad('who is agent or owner');
    if (!['next', 'doing', 'stuck', 'done'].includes(a.state)) bad('state is next, doing, stuck or done');
    if (a.note != null && (typeof a.note !== 'string' || a.note.length > 200)) bad('note must be text, at most 200 characters');
  }
}
function checkValues(input) {
  const bad = (k, why) => fail('bad_value', `${k} ${why}`);
  if (!plainObject(input)) bad('the change', 'must be an object');
  for (const k of CORE) {
    if (input[k] === undefined || k === 'duplicateOf') continue; const v = input[k];
    if (k === 'name' || k === 'priority') { if (typeof v !== 'string' || blank(v)) bad(k, 'must be some text'); }
    else if (v !== null && typeof v !== 'string') bad(k, 'must be text or null');
  }
  // The stage strip's fields (T-0007): drawn on the Activity page, so bounded here.
  const f = plainObject(input.fields) ? input.fields : {};
  if (f.steps != null && !validSteps(f.steps)) bad('fields.steps', `must be 1 to ${STEPS_MAX} plain step names of up to ${STEP_MAX} characters`);
  if (f.step != null && (typeof f.step !== 'string' || f.step.length > STEP_MAX)) bad('fields.step', `must be a step name of up to ${STEP_MAX} characters`);
  if (f.stepAt != null && (typeof f.stepAt !== 'string' || !Number.isFinite(Date.parse(f.stepAt)))) bad('fields.stepAt', 'must be a date and time');
  for (const k of ['version', 'category', 'feature']) {
    if (input[k] !== undefined && typeof input[k] !== 'string') bad(k, 'must be text');
    if (typeof input[k] === 'string' && input[k].trim().length > 120) bad(k, 'is longer than 120 characters');
  }
  if (input.fields != null && !plainObject(input.fields)) bad('fields', 'must be an object');
}
// Fields the desk itself keeps: asksRev counts asks writes, so an asks write names the version it started from.
const PAUSE_KEYS = ['pauseFile', 'pauseRequested', 'lastPauseFile', 'pauseFiles', 'pauseCount', 'asksRev'];
const isPauseKey = (k) => PAUSE_KEYS.includes(k);
// Auto marks (T-0033): fields.auto names the fields the manager or the desk filled, not the owner; fields.autoPending
// names those nobody has filled yet. Both are the desk's to keep. A plain edit of a field takes its marks off, and
// desk autofill writes only a field still marked, or empty and never edited, so a value the owner set (or cleared,
// or the manager recorded with desk set) is never overwritten.
const AUTO_MARKS = ['auto', 'autoPending'];
const AUTO_KEYS = ['version', 'category', 'feature', 'repo', 'name', 'priority', 'taskType'];
const LEVELS = ['version', 'category', 'feature'];
const AUTO_CHOICES = { priority: ['high', 'normal', 'low'], taskType: ['feature', 'bug fix', 'chore', 'docs'] }; // the board form's lists
const AUTOFILL_IN = ['inbox', 'ready']; // once building, the ticket is the builder's and the owner's; autofill stops
const NOT_SET = ''; // a version, category or feature nobody has picked yet: a level row with an empty name
const AUTO_NOTE = 'autoMove'; // Δ 2026-12-22 (T-0214): why the auto-move could not move this ticket; written by autoNote only
const DOOR_KEYS = ['closedBy', 'closedAt']; // Delta 2026-12-29 (T-0393): written by Close, removed by Reopen, never typed
const deskKept = (k) => isPauseKey(k) || AUTO_MARKS.includes(k) || k === AUTO_NOTE || DOOR_KEYS.includes(k);
// ---- Delta 2026-12-29 (T-0391): test loop, block of its own ---------------------------------------------------------
const LOOP_DESK = ['testRuns', 'testVerdict']; // set by the desk only
const LOOP_KEYS = ['expectedSheet', ...LOOP_DESK];
const loopWrite = (patch) => 'addRuns' in patch || (plainObject(patch.fields) && 'expectedSheet' in patch.fields);
const asDesk = (e) => (e instanceof DeskError || !(e && typeof e === 'object' && 'code' in e) ? e : new DeskError(e.code, e.message, e.reason)); // test-loop.mjs throws data
// A picture of a run: a plain file, no link, 1 byte to 4 MB; ~/ is the HOME of this process.
function shotFileOk(p) {
  try { const f = p.startsWith('~/') ? joinPath(process.env.HOME || homedir(), p.slice(2)) : p; const st = lstatSync(f); return st.isFile() && !st.isSymbolicLink() && st.size > 0 && st.size <= 4 * 1024 * 1024; } catch { return false; }
}
// ---- end of the test loop block -------------------------------------------------------------------------------------
// The ticket's name when only the owner's words are given: their first line that shows something, cut to 80 characters.
const firstLine = (s) => [...unseen(String(s ?? '').split('\n').find((l) => !blank(l)) ?? '').trim()].slice(0, 80).join('').trimEnd(); // by character, never half an emoji
const touchedAuto = (patch) => AUTO_KEYS.filter((k) => (k === 'taskType' ? plainObject(patch.fields) && k in patch.fields : k in patch));
const now = () => new Date().toISOString();
// Each write moves updatedAt forward, even within one millisecond, so it always orders the writes.
const nextStamp = (prev) => { const t = now(); return t > String(prev ?? '') ? t : new Date(Date.parse(prev) + 1).toISOString(); };
const words = (s) => new Set(String(s ?? '').toLowerCase().match(/[a-z0-9]{3,}/g) ?? []);
const share = (a, b) => { let both = 0; for (const w of a) if (b.has(w)) both++; return both / (a.size + b.size - both || 1); };
export const alike = (x, y) => share(words(x), words(y)); // 0 to 1, as similar() scores; 0 when either is empty

export function openStore(file, config) {
  const db = new DatabaseSync(file, { timeout: 5000 }); // waits for another writer, from the first statement on
  db.exec(`
    PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS levels (
      id INTEGER PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('version','category','feature')),
      name TEXT NOT NULL, parent_id INTEGER REFERENCES levels(id), UNIQUE (kind, name, parent_id));
    CREATE TABLE IF NOT EXISTS tickets (
      id INTEGER PRIMARY KEY, version_id INTEGER NOT NULL REFERENCES levels(id),
      category_id INTEGER NOT NULL REFERENCES levels(id), feature_id INTEGER NOT NULL REFERENCES levels(id),
      name TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'inbox', priority TEXT NOT NULL DEFAULT 'normal',
      repo TEXT, owner_words TEXT, prompt TEXT, acceptance TEXT, received_from TEXT, received_via TEXT,
      agent TEXT, model TEXT, branch TEXT, final_branch TEXT, duplicate_of INTEGER REFERENCES tickets(id),
      started_at TEXT, ended_at TEXT, fields TEXT NOT NULL DEFAULT '{}',
      created_by TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS history (
      id INTEGER PRIMARY KEY, ticket_id INTEGER NOT NULL REFERENCES tickets(id),
      at TEXT NOT NULL, who TEXT NOT NULL, action TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '{}');
    CREATE TABLE IF NOT EXISTS claims (
      ticket_id INTEGER NOT NULL REFERENCES tickets(id), path TEXT NOT NULL, PRIMARY KEY (ticket_id, path));
  `);

  const keyOf = (id) => 'T-' + String(id).padStart(4, '0');
  const idOf = (key) => {
    const m = /^T-(\d+)$/.exec(String(key)); if (!m) fail('bad_key', `not a ticket key: ${key}`);
    return Number(m[1]);
  };
  // Owner decision 2026-11-19: the final branch and the pull request are the owner's record, never an agent's.
  const ownerFields = (who, patch) => {
    const touched = [...OWNER_ONLY.core.filter((k) => k in patch), ...OWNER_ONLY.fields.filter((k) => plainObject(patch.fields) && k in patch.fields).map((k) => 'fields.' + k)];
    if (touched.length && !config.owners.includes(who)) fail('owner_only', `only an owner sets ${touched.join(' and ')}, not ${who}`);
  };
  // Delta 2027-01-02 (T-0450): the page where an owner decides, { url, question? } or null.
  const checkDecide = (fields) => {
    if (!plainObject(fields) || fields.decide === undefined) return;
    const why = decideError(fields.decide, config.decisions?.hosts ?? ['claude.ai']); if (why) fail('bad_value', `fields.decide ${why}`, 'Page address not allowed');
  };
  const known = (who) => { if (!config.users.includes(who)) fail('unknown_user', `unknown user: ${who}`); };
  const log = (id, who, action, detail = {}) =>
    db.prepare('INSERT INTO history (ticket_id, at, who, action, detail) VALUES (?,?,?,?,?)')
      .run(id, now(), who, action, JSON.stringify(detail));
  const tx = (fn) => { db.exec('BEGIN IMMEDIATE'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };

  // Rows saved before paths had one spelling are read in it where they can be, else as written.
  const storedPath = (p) => { try { return claimPath(p); } catch { return p; } };
  // A path held by another live ticket cannot be held by this one too.
  const refuseClashes = (id, paths) => {
    // Compared in their one spelling, so claims stored before spellings were made one still count.
    const held = db.prepare(`SELECT c.ticket_id AS id, c.path FROM claims c JOIN tickets t ON t.id=c.ticket_id
      WHERE c.ticket_id<>? AND t.status IN (${ACTIVE.map(() => '?').join(',')})`).all(id, ...ACTIVE);
    const holder = new Map(); for (const h of held) holder.set(storedPath(h.path), h.id);
    const clash = paths.map(storedPath).filter((p) => holder.has(p)).map((p) => `${p} (held by ${keyOf(holder.get(p))})`);
    if (clash.length) fail('claimed', `already claimed: ${clash.join(', ')}`);
  };

  // given: the caller named this level, so it must show something; a level not named yet files under NOT_SET.
  function level(kind, name, parentId, given = true) {
    const n = given ? unseen(name).trim() : NOT_SET; if (given && blank(n)) fail('missing_level', `${kind} is required`);
    const row = db.prepare('SELECT id FROM levels WHERE kind=? AND name=? AND parent_id IS ?').get(kind, n, parentId ?? null);
    return row ? row.id : Number(db.prepare('INSERT INTO levels (kind, name, parent_id) VALUES (?,?,?)').run(kind, n, parentId ?? null).lastInsertRowid);
  }

  const SELECT = `SELECT t.*, v.name AS version, c.name AS category, f.name AS feature
    FROM tickets t JOIN levels v ON v.id=t.version_id JOIN levels c ON c.id=t.category_id JOIN levels f ON f.id=t.feature_id`;
  const shape = (r) => r && ({
    key: keyOf(r.id), version: r.version, category: r.category, feature: r.feature, name: r.name,
    status: r.status, priority: r.priority, repo: r.repo, ownerWords: r.owner_words, prompt: r.prompt,
    acceptance: r.acceptance, receivedFrom: r.received_from, receivedVia: r.received_via, agent: r.agent,
    model: r.model, branch: r.branch, finalBranch: r.final_branch,
    duplicateOf: r.duplicate_of ? keyOf(r.duplicate_of) : null, startedAt: r.started_at, endedAt: r.ended_at,
    fields: JSON.parse(r.fields), createdBy: r.created_by, createdAt: r.created_at, updatedAt: r.updated_at,
  });
  let movesKept = null; // movedAt(): { top: the newest history row it knows, at }
  let keptAt = new Map(), keptList = Object.freeze([]); // kept(): id -> { at, t }
  const getRow = (key) => db.prepare(`${SELECT} WHERE t.id=?`).get(idOf(key)) ?? fail('not_found', `no ticket ${key}`);

  // The pause fields reach an agent's prompt, so they are the desk's to shape. pauseFile: only the manager (an agent on
  // the user list) or an owner sets it, to this ticket's saved file data/pause/<key>-<time>.md, which must exist in the
  // pause folder as a plain file; while Paused it cannot be removed. pauseRequested: anyone on the list asks; the desk
  // records who and when. lastPauseFile and any other pause field: set by the desk only.
  // A linked pause file must still be there, a plain file of its own in the pause folder, whenever it is used.
  const pausePath = (v) => joinPath(config.pauseDir ?? '', posix.basename(String(v)));
  function pauseFileOk(v) {
    if (!config.pauseDir) return false;
    try { const st = lstatSync(pausePath(v)); return st.isFile() && !st.isSymbolicLink() && st.nlink === 1 && st.size > 0 && // saved work has content
       dirOf(realpathSync(pausePath(v))) === realpathSync(config.pauseDir); } catch { return false; }
  }
  function pauseFields(row, fields, who) {
    const out = { ...fields }; const key = keyOf(row.id); const paused = row.status === 'paused';
    for (const k of Object.keys(out).filter(isPauseKey)) {
      if (k === 'pauseRequested') {
        const v = out[k]; if (v === null || v === false) { out[k] = null; continue; }
        if (v !== true && !plainObject(v)) fail('bad_value', 'fields.pauseRequested is true, or null to withdraw it');
        if (row.status !== 'building') fail('bad_value', `${key} is not building, so there is nothing to pause`, 'Only while building');
        out[k] = { by: who, at: now() }; continue;
      }
      if (k !== 'pauseFile') fail('bad_value', `fields.${k} is set by the desk`, 'Set by the desk'); // lastPauseFile, pauseFiles, asksRev
      const v = out[k];
      if (v === null || (typeof v === 'string' && blank(v))) { if (paused) fail('no_pause_file', `${key} is paused; its pause file stays until it resumes`, 'Pause file required'); out[k] = null; continue; }
      if (!(config.agents ?? []).includes(who) && !config.owners.includes(who)) fail('owner_only', `only the manager or an owner sets a pause file, not ${who}`, 'Manager sets pause file');
      const m = typeof v === 'string' && v.length <= 200 && !/[\u0000-\u001f\u007f]/.test(v) ? /^data\/pause\/(T-\d+)-([A-Za-z0-9_-]{1,60})\.md$/.exec(v) : null;
      if (!m || m[1] !== key) fail('bad_value', `fields.pauseFile must be data/pause/${key}-<time>.md`, 'Not a pause file');
      const before = JSON.parse(row.fields);
      if (v !== before.pauseFile && (v === before.lastPauseFile || (before.pauseFiles ?? []).includes(v)))
        fail('bad_value', `${v} was used for an earlier pause; save the work to a new file`, 'Pause file used before');
      if (!pauseFileOk(v)) fail('bad_value', `${v} is not a saved pause file in the pause folder`, 'Pause file not found');
      // A file linked while Paused is in use at once: it goes on record now, so swapping it cannot free it. A file
      // linked while Building goes on record when the ticket pauses with it.
      if (paused && !(before.pauseFiles ?? []).includes(v)) {
        if ((before.pauseFiles ?? []).length >= 100) fail('bad_value', `${key} has 100 pause files on record; split the work into a new ticket`, 'Too many pause files');
        out.pauseFiles = [...(before.pauseFiles ?? []), v];
      }
    }
    return out;
  }

  // Delta 2026-12-29 (T-0393): the close door. Read-only: null (no door, today's rules decide), a door
  // { kind, by, shown, auto, live, set }, or a refusal. checkMove is not touched.
  function doorOf(row, t, to, who, extra = {}) {
    const asked = extra.door != null;
    if (asked && extra.door !== 'close' && extra.door !== 'reopen') fail('bad_value', 'door is close or reopen');
    const junior = () => t.category === 'Junior issue' && textOf(t.fields.objective) && textOf(t.fields.blocker)
      && !db.prepare("SELECT detail FROM history WHERE ticket_id=? AND action IN ('updated','autofilled')").all(row.id).some((h) => 'category' in JSON.parse(h.detail));
    let door = null;
    if (to === 'done' && CLOSABLE.includes(t.status) && (!asked || extra.door === 'close') && junior()) {
      const a = answerOf(t);
      if (!a && t.status === 'waiting_owner' && !asked) return null; // today's rule decides there
      if (!mayClose(config, who)) fail('owner_only', `only an owner closes a ticket, not ${who}`, 'Owner closes tickets');
      if (!a) fail('no_answer', `${t.key} has no owner answer and no live fix recorded`, 'No answer recorded');
      const lastPick = db.prepare("SELECT who, detail FROM history WHERE ticket_id=? AND action='updated' ORDER BY id DESC").all(row.id)
        .find((h) => Array.isArray(JSON.parse(h.detail).fields) && JSON.parse(h.detail).fields.includes('designPick'))?.who ?? t.createdBy;
      door = { kind: 'close', by: a.by, shown: a.shown, live: a.live, auto: a.by === 'fields.designPick' && lastPick === (config.autoMove?.user ?? 'auto'),
        set: { status: 'done', ended_at: now() } };
    } else if (to === 'done' && t.status === 'waiting_owner' && t.category !== 'Junior issue' && config.owners.includes(who) && (extra.door === 'close' || (extra.offer && !recorded(t)))) {
      // Delta 2026-12-31 (T-0393, owner "close T-0237"): the owner's own Close of a finished ticket is the record; it needs no pull request. Owners only, no closer: for all others there is no such door. A plain move keeps the proof rule, and with a branch or pull request recorded it is offered as before.
      door = { kind: 'close', by: 'owner', shown: null, live: null, auto: false, set: { status: 'done', ended_at: now() } };
    } else if (t.status === 'done' && to === 'inbox' && (!asked || extra.door === 'reopen') && textOf(t.fields.closedBy)) {
      if (!mayClose(config, who)) fail('owner_only', `only an owner reopens a ticket, not ${who}`, 'Owner reopens tickets');
      door = { kind: 'reopen', set: { status: 'inbox', ended_at: null } };
    }
    if (asked && !door) fail('not_door', `${t.key} has no ${extra.door} path from ${t.status}`, extra.door === 'close' ? 'No close path' : 'No reopen path');
    return door;
  }

  // A final branch or a pull request (42 or its link) is on record.
  const recorded = (t) => present(t.finalBranch) || (typeof t.fields.pr === 'number' ? Number.isInteger(t.fields.pr) && t.fields.pr > 0 : present(t.fields.pr));

  // Every rule a move must pass, read-only: throws the refusal, or returns the columns to set. moveIn() writes them;
  // movesFor() only asks, so asking never writes or takes the database's write lock.
  function checkMove(row, t, to, who, extra) {
    if (!MOVES[t.status]?.includes(to)) fail('bad_move', `${t.key} cannot go from ${t.status} to ${to}`);
    const set = { status: to };
    if (to === 'ready' && t.status === 'inbox') {
      if (t.fields.repeatCheck !== 'clear') fail('no_repeat_check', `${t.key} has no clear repeat check yet`);
      if (blank(t.prompt)) fail('no_prompt', `${t.key} has no prompt yet`);
    }
    if (to === 'duplicate') {
      const of = extra.duplicateOf ? getRow(extra.duplicateOf) : fail('no_original', 'say which ticket this repeats');
      if (of.id === row.id) fail('no_original', 'a ticket cannot repeat itself');
      set.duplicate_of = of.id;
    }
    if (to === 'building') {
      if (blank(t.agent) || blank(t.model) || blank(t.branch)) fail('not_assigned', `${t.key} needs an agent, a model and a branch first`);
      const busy = db.prepare("SELECT count(*) AS n FROM tickets WHERE status='building'").get().n;
      if (busy >= config.maxBuilding) fail('at_capacity', `${busy} tickets are building, the cap is ${config.maxBuilding}`);
      if (!row.started_at) set.started_at = now();
    }
    if (to === 'paused' && (t.fields.pauseCount ?? 0) >= 50) fail('no_pause_file', `${t.key} has been paused 50 times; split the work into a new ticket`, 'Too many pauses');
    if (to === 'paused' && (!present(t.fields.pauseFile) || t.fields.pauseFile === t.fields.lastPauseFile || !pauseFileOk(t.fields.pauseFile))) // a second pause saves the work again
      fail('no_pause_file', `${t.key} has no pause file yet: the manager has the agent save its work first`);
    if (t.status === 'paused' && (to === 'building' || to === 'ready') && !pauseFileOk(t.fields.pauseFile)) // both prompts name it
      fail('no_pause_file', `${t.key}'s pause file is gone or was replaced; save the work again before resuming`, 'Pause file missing');
    if (to === 'waiting_owner') {
      const missing = PROOF.filter((k) => !present(t.fields[k]));
      if (missing.length) fail('no_proof', `${t.key} needs ${missing.map((k) => 'fields.' + k).join(', ')} before it waits on the owner`);
    }
    if (to === 'done') {
      if (!config.owners.includes(who)) fail('owner_only', `only an owner closes a ticket, not ${who}`, 'Owner closes tickets');
      if (!recorded(t)) fail('no_proof', `${t.key} has no final branch or pull request recorded`, 'No PR or branch');
      set.ended_at = now();
    }
    if (ACTIVE.includes(to) && !ACTIVE.includes(t.status)) // claims taken outside live work become live now
      refuseClashes(row.id, db.prepare('SELECT path FROM claims WHERE ticket_id=?').all(row.id).map((r) => r.path));
    return set;
  }

  // One move, inside a transaction the caller holds.
  function moveIn(key, to, who, extra) {
    const row = getRow(key); const t = shape(row);
    const door = doorOf(row, t, to, who, extra); const set = door ? { ...door.set } : checkMove(row, t, to, who, extra); // Delta 2026-12-29 (T-0393)
    // A pause request ends with any move out of Building. Leaving Paused files the pause file as the last one,
    // so the next pause has to save the work again.
    const f = { ...t.fields }; let fieldsChanged = false;
    if (t.status === 'building' && 'pauseRequested' in f) { delete f.pauseRequested; fieldsChanged = true; }
    if (to === 'paused') { // each pause is counted, and its file goes on record so it is never used for another
      f.pauseCount = (f.pauseCount ?? 0) + 1; if (!(f.pauseFiles ?? []).includes(f.pauseFile)) f.pauseFiles = [...(f.pauseFiles ?? []), f.pauseFile]; fieldsChanged = true; }
    if (t.status === 'paused' && 'pauseFile' in f) { f.lastPauseFile = f.pauseFile; delete f.pauseFile; fieldsChanged = true; }
    if (door?.kind === 'close') { f.closedBy = who; f.closedAt = set.ended_at; fieldsChanged = true; }
    if (door?.kind === 'reopen') { delete f.closedBy; delete f.closedAt; fieldsChanged = true; }
    if (fieldsChanged) set.fields = JSON.stringify(f);
    const keys = Object.keys(set);
    db.prepare(`UPDATE tickets SET ${keys.map((k) => `${k}=?`).join(', ')}, updated_at=? WHERE id=?`)
      .run(...keys.map((k) => set[k]), nextStamp(row.updated_at), row.id);
    if (!ACTIVE.includes(to)) db.prepare('DELETE FROM claims WHERE ticket_id=?').run(row.id);
    const after = shape(getRow(key)); const rule = (config.transitions ?? []).find((r) => r.from === t.status && r.to === to);
    const auto = who === (config.autoMove?.user ?? 'auto'); // Δ 2026-12-22 (T-0214): its agent runs already, so its moves carry no prompt
    const action = door ? null : rule ? { label: rule.label ?? `${t.status} to ${to}`, shows: rule.shows ?? '', ...(auto ? {} : { prompt: fill(rule.prompt, after, config.pauseDir, pauseFileOk) }) } : null;
    log(row.id, who, 'moved', { from: t.status, to, ...(door ? { action: door.kind === 'close' ? 'Close' : 'Reopen', ...(door.kind === 'close' ? { by: door.by } : {}) } : {}), ...(action ? { action: action.label, ...(auto ? {} : { prompt: action.prompt }) } : {}), ...(extra.note ? { note: extra.note } : {}) });
    return { ...after, action };
  }

  // One update, inside a transaction the caller holds. filled: the fields an autofill writes, marked auto.
  function updateIn(key, patch, who, filled = null) {
    const row = getRow(key); const sets = []; const vals = []; const changed = {};
    for (const k of CORE) if (k in patch && k !== 'duplicateOf') { const v = k === 'name' ? patch[k].trim() : patch[k]; sets.push(`${col(k)}=?`); vals.push(v); changed[k] = v; }
    // Version, category and feature are levels: a new name re-files the ticket, the chain below follows by name.
    if (['version', 'category', 'feature'].some((k) => k in patch)) {
      const t = shape(row); const pick = (k) => (k in patch ? patch[k] : t[k]); const named = (k) => k in patch || t[k] !== NOT_SET; // a level not set yet stays not set
      const v = level('version', pick('version'), null, named('version')), c = level('category', pick('category'), v, named('category')), f = level('feature', pick('feature'), c, named('feature'));
      sets.push('version_id=?', 'category_id=?', 'feature_id=?'); vals.push(v, c, f);
      for (const k of ['version', 'category', 'feature']) if (k in patch) changed[k] = unseen(patch[k]).trim();
    }
    const before = JSON.parse(row.fields); let merged = null;
    if (patch.fields) {
      // The asks list is written whole, so a write names the asks version it started from (fields.asksRev, 0 at first).
      const asksRev = JSON.parse(row.fields).asksRev ?? 0; const asksWrite = 'asks' in patch.fields;
      if (asksWrite) {
        if (!Number.isInteger(patch.asksBase)) fail('bad_value', 'an asks write needs asksBase: the ticket\'s fields.asksRev, or 0 when it has none', 'Asks need asksBase');
        if (patch.asksBase !== asksRev) fail('stale_asks', `${keyOf(row.id)}'s asks changed since you loaded them; reload and make the change again`, 'Asks changed, reload');
        if (patch.fields.asks !== null) checkAsks(patch.fields.asks, JSON.parse(row.fields).asks ?? []);
      }
      merged = { ...before }; const incoming = pauseFields(row, patch.fields, who);
      for (const [k, v] of Object.entries(incoming)) { if (v === null) delete merged[k]; else merged[k] = v; }
      if (asksWrite) merged.asksRev = asksRev + 1;
      if (SHOWN.includes(row.status)) { // the owner is looking at this proof: it cannot be taken off or blanked
        const lost = PROOF.filter((k) => present(before[k]) && !present(merged[k])); // older tickets may lack some
        if (lost.length) fail('no_proof', `${keyOf(row.id)} is ${row.status}; ${lost.map((k) => 'fields.' + k).join(', ')} cannot be removed or blanked`);
      }
      changed.fields = Object.keys(patch.fields);
    }
    // Auto marks: an autofill marks what it wrote; any plain edit (the owner's, or the manager recording the owner's
    // word with desk set) takes both marks off the fields it touched, and autofill leaves them from then on.
    const touched = filled ?? touchedAuto(patch);
    if (touched.length) {
      merged ??= { ...before }; const drop = (list) => (list ?? []).filter((k) => !touched.includes(k));
      const auto = filled ? [...new Set([...(merged.auto ?? []), ...filled])] : drop(merged.auto); const pending = drop(merged.autoPending);
      if (auto.length) merged.auto = auto; else delete merged.auto;
      if (pending.length) merged.autoPending = pending; else delete merged.autoPending;
    }
    if (merged) { sets.push('fields=?'); vals.push(JSON.stringify(merged)); }
    if (!sets.length) return shape(row);
    db.prepare(`UPDATE tickets SET ${sets.join(', ')}, updated_at=? WHERE id=?`).run(...vals, nextStamp(row.updated_at), row.id);
    log(row.id, who, filled ? 'autofilled' : 'updated', changed);
    return shape(getRow(key));
  }

  // ---- Delta 2026-12-29 (T-0391): the test loop, block of its own. Everything runs inside the caller's tx; the row is read in it.
  const loopRefuse = (fn) => { try { return fn(); } catch (e) { throw asDesk(e); } };
  const loopWho = (row, who) => {
    if (!(config.agents ?? []).includes(who) && !config.owners.includes(who)) fail('owner_only', `only an agent or an owner writes the test sheet and its runs, not ${who}`, 'Agents and owners only');
    if (['done', 'duplicate'].includes(row.status)) fail('bad_value', `${keyOf(row.id)} is closed; its test record stays as it is`, 'Ticket is closed');
  };
  function sheetIn(key, patch, who) {
    const row = getRow(key); const k = keyOf(row.id); loopWho(row, who);
    const fields = JSON.parse(row.fields); const sheet = patch.fields.expectedSheet; const verdict = fields.testVerdict; const runs = fields.testRuns ?? [];
    if (sheet !== null) loopRefuse(() => checkSheet(sheet));
    if (sheet !== null && JSON.stringify(sheet) === JSON.stringify(fields.expectedSheet) && plainObject(verdict)) return shape(row); // a retry
    if (!Number.isInteger(patch.sheetBase)) fail('bad_value', 'a sheet write needs sheetBase: the ticket\'s fields.testVerdict.sheetRev, or 0 when it has none', 'Sheet needs sheetBase');
    const rev = Number.isInteger(verdict?.sheetRev) ? verdict.sheetRev : 0;
    if (patch.sheetBase !== rev) fail('stale_sheet', `${k}'s sheet changed since you read it; read it and make the change again`);
    const was = fields.expectedSheet ?? null; const log2 = (detail) => { db.prepare('UPDATE tickets SET fields=?, updated_at=? WHERE id=?').run(JSON.stringify(fields), nextStamp(row.updated_at), row.id); log(row.id, who, 'sheet', detail); return shape(getRow(key)); };
    if (sheet === null) {
      if (runs.length) fail('bad_value', 'fields.expectedSheet stays while runs exist', 'Runs exist');
      if (!('expectedSheet' in fields) && !('testVerdict' in fields)) return shape(row);
      delete fields.expectedSheet; delete fields.testVerdict; return log2({ rev: 0, lines: 0, was });
    }
    if (runs.length && Array.isArray(was) && was.some((l) => !sheet.some((n) => n.n === l.n)) && !config.owners.includes(who))
      fail('owner_only', `only an owner takes a line out once a run exists, not ${who}`, 'Owner takes lines out');
    fields.expectedSheet = sheet; fields.testVerdict = verdictOf(sheet, runs, rev + 1, plainObject(verdict) ? verdict : null, now());
    return log2({ rev: rev + 1, lines: sheet.length, was });
  }
  function runsIn(key, rows, who) {
    const row = getRow(key); const k = keyOf(row.id); loopWho(row, who);
    const fields = JSON.parse(row.fields); const sheet = fields.expectedSheet; const verdict = fields.testVerdict;
    if (!Array.isArray(sheet) || !plainObject(verdict)) fail('no_sheet', `${k} has no expected sheet; write it first with sheetBase 0`);
    if (!Array.isArray(rows) || rows.length < 1 || rows.length > 20) fail('bad_value', 'addRuns holds 1 to 20 rows');
    const rev = Number.isInteger(verdict.sheetRev) ? verdict.sheetRev : 0; const stored = Array.isArray(fields.testRuns) ? fields.testRuns : [];
    const all = [...stored]; const accepted = []; const at = now();
    rows.forEach((r, i) => {
      const n = i + 1; const bad = (m, reason) => fail('bad_value', `addRuns row ${n}: ${m}`, reason);
      loopRefuse(() => checkRun(r, n));
      const same = all.find((x) => x.round === r.round && x.item === r.item);
      if (same) {
        if (same.sheetRev === r.sheetRev && same.actual === r.actual && same.match === r.match && same.shot === r.shot) return; // a retry
        fail('run_exists', `round ${r.round} line ${r.item} is recorded; a correction goes in the next round`);
      }
      if (r.sheetRev !== rev) fail('stale_sheet', `${k}'s sheet is revision ${rev}; read it and test against it`);
      const line = sheet.find((l) => l.n === r.item); if (!line) bad(`item ${r.item} is not a line of the sheet`);
      if (r.shot !== undefined && !shotFileOk(r.shot)) bad(`no picture file ${posix.basename(r.shot)}`, 'Picture not found');
      const open = openRound(sheet, all, rev);
      if (open > OPEN_MAX) fail('bad_round', `at most ${OPEN_MAX} rounds; split the work into a new ticket`);
      if (r.round !== open) fail('bad_round', `round ${r.round} is not open; round ${open} is`);
      const made = { round: r.round, item: r.item, sheetRev: r.sheetRev, expected: line.expected, actual: r.actual, match: r.match, ...(r.shot !== undefined ? { shot: r.shot } : {}), by: who, at };
      all.push(made); accepted.push(made);
    });
    if (!accepted.length) return shape(row);
    fields.testRuns = all;
    const shots = shotsKept(fields.beforeAfter, all); if (shots === undefined) delete fields.beforeAfter; else fields.beforeAfter = shots;
    fields.testVerdict = verdictOf(sheet, all, rev, verdict, at);
    db.prepare('UPDATE tickets SET fields=?, updated_at=? WHERE id=?').run(JSON.stringify(fields), nextStamp(row.updated_at), row.id);
    log(row.id, who, 'runs', { rows: accepted.map((x) => ({ round: x.round, item: x.item, match: x.match })) });
    return shape(getRow(key));
  }
  // ---- end of the test loop block

  return {
    config,
    close: () => db.close(),

    createTicket(input, who) {
      known(who);
      if (!plainObject(input)) checkValues(input); // refuses it
      input = { ...input, priority: input.priority ?? undefined }; // no priority given: normal
      // Only the owner's words (or a prompt) are needed: the name comes from their first line, marked auto, and
      // every level, repo or priority not given waits for the manager's autofill (autoPending). Empty fields are
      // autofill's to write either way; autoPending only says which ones nobody has filled yet.
      const auto = []; const autoPending = [];
      if (input.name == null) {
        const named = firstLine(input.ownerWords) || firstLine(input.prompt);
        if (!named) fail('bad_value', 'a ticket needs the owner words, a prompt or a name', 'Needs a prompt');
        input.name = named; auto.push('name');
      }
      for (const k of [...LEVELS, 'repo', 'priority']) if (input[k] == null) autoPending.push(k);
      checkValues(input); ownerFields(who, { fields: input.fields });
      if (plainObject(input.fields)) for (const k of LOOP_KEYS) if (k in input.fields) // Delta 2026-12-29 (T-0391)
        fail('bad_value', `fields.${k}: write the sheet with desk set after the ticket is made`, 'After the ticket is made');
      if (plainObject(input.fields) && input.fields.asks != null) checkAsks(input.fields.asks);
      checkDecide(input.fields);
      const fields = Object.fromEntries(Object.entries(input.fields ?? {}).filter(([k]) => !deskKept(k))); // a new ticket starts with no pause and no marks it did not earn
      if (auto.length) fields.auto = auto; if (autoPending.length) fields.autoPending = autoPending;
      return tx(() => {
        const v = level('version', input.version, null, input.version != null), c = level('category', input.category, v, input.category != null),
          f = level('feature', input.feature, c, input.feature != null);
        const at = now();
        const id = Number(db.prepare(`INSERT INTO tickets (version_id, category_id, feature_id, name, priority, repo,
            owner_words, prompt, acceptance, received_from, received_via, fields, created_by, created_at, updated_at)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(v, c, f, input.name.trim(), input.priority ?? 'normal',
          input.repo ?? null, input.ownerWords ?? null, input.prompt ?? null, input.acceptance ?? null,
          input.receivedFrom ?? who, input.receivedVia ?? null, JSON.stringify(fields), who, at, at).lastInsertRowid);
        log(id, who, 'created', { name: input.name });
        return shape(getRow(keyOf(id)));
      });
    },

    get(key) {
      const t = shape(getRow(key)); const id = idOf(key);
      t.history = db.prepare('SELECT at, who, action, detail FROM history WHERE ticket_id=? ORDER BY id').all(id)
        .map((h) => ({ ...h, detail: JSON.parse(h.detail) }));
      t.claims = db.prepare('SELECT path FROM claims WHERE ticket_id=? ORDER BY path').all(id).map((r) => r.path);
      return t;
    },

    // Delta 2026-12-29 (T-0237): every ticket, for a reader that only looks. A ticket whose own stamp did not change is not read again, and nothing changed
    // gives the same list. Frozen: ticket and fields are shared by all readers.
    // Each ticket's last status move (T-0007: the time in a step); a ticket never moved is left out. Read again only when a history row came.
    movedAt() {
      const top = db.prepare('SELECT max(id) AS n FROM history').get().n ?? 0; if (movesKept?.top === top) return movesKept.at;
      movesKept = { top, at: Object.fromEntries(db.prepare("SELECT ticket_id, max(at) AS at FROM history WHERE action='moved' GROUP BY ticket_id").all().map((r) => [keyOf(r.ticket_id), r.at])) }; return movesKept.at;
    },
    kept() {
      const rows = db.prepare('SELECT id, updated_at AS at FROM tickets ORDER BY id').all(); let same = rows.length === keptList.length; const next = new Map();
      for (const { id, at } of rows) { const had = keptAt.get(id); if (had?.at === at) next.set(id, had); else { same = false; const t = shape(getRow(keyOf(id))); Object.freeze(t.fields); next.set(id, { at, t: Object.freeze(t) }); } }
      if (!same) { keptAt = next; keptList = Object.freeze([...next.values()].map((x) => x.t)); } return keptList;
    },

    list(filter = {}) {
      return db.prepare(`${SELECT} ORDER BY t.id`).all().map(shape).filter((t) =>
        Object.entries(filter).every(([k, v]) => v == null || v === '' || t[k] === v));
    },

    // Core columns and free-form fields (blocker, pr, commits, screenshots, snippet, artifact, tokens, retries ...).
    update(key, patch, who) {
      known(who); checkValues(patch); ownerFields(who, patch);
      // Delta 2026-12-29 (T-0391): the runs and the verdict are the desk's; a sheet write or a run write stands alone and has its own path
      if (plainObject(patch.fields)) for (const k of LOOP_DESK) if (k in patch.fields) fail('bad_value', `fields.${k} is set by the desk`, 'Set by the desk');
      checkDecide(patch.fields);
      if (loopWrite(patch)) {
        const keys = Object.keys(patch);
        const alone = 'addRuns' in patch ? keys.length === 1
          : keys.every((x) => x === 'sheetBase' || x === 'fields') && Object.keys(patch.fields).length === 1; // a missing sheetBase is answered by sheetIn
        if (!alone) fail('bad_value', 'a sheet write or a run write stands alone: send nothing else with it', 'Send it alone');
        return tx(() => ('addRuns' in patch ? runsIn(key, patch.addRuns, who) : sheetIn(key, patch, who)));
      }
      if (plainObject(patch.fields) && Object.keys(patch.fields).some((k) => AUTO_MARKS.includes(k))) fail('bad_value', 'fields.auto and fields.autoPending are set by the desk', 'Set by the desk');
      if (plainObject(patch.fields) && DOOR_KEYS.some((k) => k in patch.fields)) fail('bad_value', 'fields.closedBy and fields.closedAt are set by the desk', 'Set by the desk'); // Delta 2026-12-29 (T-0393)
      if (plainObject(patch.fields) && AUTO_NOTE in patch.fields) fail('bad_value', 'fields.autoMove is set by the desk', 'Set by the desk');
      return tx(() => updateIn(key, patch, who));
    },

    // Δ 2026-12-22 (T-0214): the auto-move's refusal on the card, { code, reason, to, like? }, or null to take it off. The same
    // refusal again writes nothing; the history gets a row only when it differs from the ticket's last one. True = written.
    autoNote(key, mark, who) {
      known(who); if (!(config.agents ?? []).includes(who)) fail('agent_only', `only an agent user marks an auto-move, not ${who}`, 'Set by the desk');
      if (mark !== null && !(plainObject(mark) && filled(mark.code) && filled(mark.reason))) fail('bad_value', 'an auto-move mark needs a code and a reason');
      const same = (a, b) => a?.code === b.code && a.reason === b.reason && (a.like ?? null) === (b.like ?? null);
      return tx(() => {
        const row = getRow(key); const fields = JSON.parse(row.fields); const had = fields[AUTO_NOTE];
        if (mark === null ? !had : had && same(had, mark)) return false;
        const { code, reason, to = null, like } = mark ?? {}; const detail = { code, reason, to, ...(like ? { like } : {}) };
        if (mark === null) delete fields[AUTO_NOTE]; else fields[AUTO_NOTE] = { ...detail, at: now() };
        db.prepare('UPDATE tickets SET fields=?, updated_at=? WHERE id=?').run(JSON.stringify(fields), nextStamp(row.updated_at), row.id);
        const last = mark && db.prepare("SELECT detail FROM history WHERE ticket_id=? AND action='auto_refused' ORDER BY id DESC LIMIT 1").get(row.id);
        if (mark && !(last && same(JSON.parse(last.detail), mark))) log(row.id, who, 'auto_refused', detail);
        return true;
      });
    },

    // The manager's fill of a prompt-only ticket (desk autofill). All or nothing: a field the owner set is refused,
    // never overwritten; an empty field or one still marked is written and marked auto.
    autofill(key, values, who) {
      known(who);
      if (!(config.agents ?? []).includes(who)) fail('agent_only', `only the manager fills fields as auto, not ${who}; a person edits them`);
      if (!plainObject(values) || !Object.keys(values).length || Object.keys(values).some((k) => !AUTO_KEYS.includes(k)))
        fail('bad_value', `autofill takes some of ${AUTO_KEYS.join(', ')}`);
      for (const [k, v] of Object.entries(values)) {
        if (typeof v !== 'string' || blank(v)) fail(LEVELS.includes(k) ? 'missing_level' : 'bad_value', `${k} must be some text`);
        if (AUTO_CHOICES[k] && !AUTO_CHOICES[k].includes(v)) fail('bad_value', `${k} is one of ${AUTO_CHOICES[k].join(', ')}`);
      }
      const { taskType, ...core } = values; const patch = { ...core, ...(taskType !== undefined ? { fields: { taskType } } : {}) };
      checkValues(patch);
      return tx(() => {
        const row = getRow(key); const t = shape(row); const marked = [...(t.fields.auto ?? []), ...(t.fields.autoPending ?? [])]; // pending: nobody has written it yet
        if (!AUTOFILL_IN.includes(t.status)) fail('bad_value', `${t.key} is ${t.status}; autofill is for Inbox and Ready only`, 'Only before building');
        // Empty and never written by an edit: a field someone cleared on purpose stays cleared.
        const edited = new Set(db.prepare("SELECT detail FROM history WHERE ticket_id=? AND action='updated'").all(row.id)
          .flatMap((h) => { const d = JSON.parse(h.detail); return [...Object.keys(d), ...(Array.isArray(d.fields) ? d.fields : [])]; }));
        const empty = (k) => !edited.has(k) && (LEVELS.includes(k) ? t[k] === NOT_SET : k === 'taskType' ? t.fields.taskType == null : k === 'repo' ? t.repo == null || blank(t.repo) : false);
        const kept = Object.keys(values).filter((k) => !empty(k) && !marked.includes(k));
        if (kept.length) fail('owner_set', `${t.key}: ${kept.join(', ')} ${kept.length === 1 ? 'was' : 'were'} set by the owner or the manager; autofill leaves ${kept.length === 1 ? 'it' : 'them'}: send the rest again without ${kept.length === 1 ? 'it' : 'them'}`);
        return updateIn(key, patch, who, Object.keys(values));
      });
    },

    move(key, to, who, extra = {}) {
      known(who);
      return tx(() => moveIn(key, to, who, extra));
    },

    // Where a ticket could go now, by the same rules as move() (checkMove). Nothing is written.
    movesFor(key, who) {
      known(who); const from = shape(getRow(key)).status; const out = {};
      for (const to of STATUSES) {
        if (to === from) { out[to] = { ok: false, reason: 'Already here', code: 'same' }; continue; }
        const row = getRow(key);
        try { const t = shape(row); const d = doorOf(row, t, to, who, { offer: true }); // Delta 2026-12-29 (T-0393)
          if (d) { out[to] = d.kind === 'close' ? { ok: true, door: 'close', by: d.by, shown: d.shown, auto: d.auto, live: d.live } : { ok: true, door: 'reopen' }; continue; }
          checkMove(row, t, to, who, {}); out[to] = { ok: true }; }
        catch (e) { if (!(e instanceof DeskError)) throw e; out[to] = { ok: false, reason: e.reason, code: e.code }; }
      }
      return out;
    },

    // A ticket claims the files it will edit. A path held by another live ticket is refused, all or nothing.
    claim(key, paths, who) {
      known(who);
      return tx(() => {
        const row = getRow(key);
        if (!Array.isArray(paths) || !paths.length) fail('bad_value', 'paths must be a list of file names');
        const mine = new Set(db.prepare('SELECT path FROM claims WHERE ticket_id=?').all(row.id).map((r) => storedPath(r.path)));
        paths = [...new Set(paths.map(claimPath))].filter((p) => !mine.has(p)); // already held, however it was spelled then
        refuseClashes(row.id, paths);
        for (const p of paths) db.prepare('INSERT OR IGNORE INTO claims (ticket_id, path) VALUES (?,?)').run(row.id, p);
        log(row.id, who, 'claimed', { paths });
        return this.get(key);
      });
    },

    // Candidates for the repeat check: tickets whose name and owner words share enough words with the ask.
    // The manager's Sonnet pass reads these and decides; this only finds them.
    similar(text, exceptKey, at = config.similarAt) { // at: Δ 2026-12-22 (T-0214) the auto-move's own threshold
      const a = words(text); if (!a.size) return [];
      return this.list().filter((t) => t.key !== exceptKey && t.status !== 'duplicate').map((t) => {
        return { key: t.key, name: t.name, status: t.status, feature: t.feature, score: share(a, words(`${t.name} ${t.ownerWords ?? ''}`)) };
      }).filter((c) => c.score >= at).sort((x, y) => y.score - x.score);
    },

    levels() {
      return db.prepare('SELECT id, kind, name, parent_id AS parentId FROM levels ORDER BY kind, name').all();
    },
  };
}

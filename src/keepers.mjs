// T-0432 NH: Pause and Play for the keepers. A keeper is a program outside the desk that stops while its flag file is there.
// The config names each keeper and its flag (keepers.rows); the page never names a path. Pause makes the flag, Play removes it,
// and each press, a refused one too, is one line in <data folder>/keepers-log.jsonl. The System module holds the one instance.
// 2027-01-02 (door ruling): a change goes the way of modules and connectors: place, owner, origin, body, the desk passcode on
// each change (5 wrong = 15 minutes), act, log line. A keeper with "phone": false is paused at the local door only.
import { appendFileSync, closeSync, constants as FS, fstatSync, lstatSync, openSync, readSync, realpathSync, unlinkSync, writeSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { openDoor } from './handover-door.mjs';
import { DeskError } from './store.mjs';

const ID = /^[a-z][a-z0-9-]{0,30}$/, ROW_KEYS = ['id', 'label', 'flag', 'resumeHours', 'phone'], BLOCK_KEYS = ['rows', 'protect'];
// Programs that must never be paused from a page: the desk's own way in and its tunnel, the machine's door and CI runners.
// Final r1 item 4 (M1): each of id, label and flag is read with every mark taken out (a-z and 0-9 only), so "llm.desk", "LLMdesk",
// "tunnel/desk" and "desk/tunnel" all match. More folders that no page may touch: keepers.protect in config (real paths compared).
const NEVER = [['llm', 'desk'], ['desk', 'tunnel'], ['tunnel', 'desk'], ['cloud', 'flared'], ['runner'], ['sshd']].map((w) => w.join(''));
const fold = (v) => String(v).toLowerCase().replace(/[^a-z0-9]+/g, '');
// The real path of p, also when p (or a part of its end) is not there: the real path of the nearest folder that is there, then the rest.
function realOf(p) { let head = resolve(p), tail = ''; for (;;) { try { return join(realpathSync(head), tail); } catch { const up = dirname(head); if (up === head) return join(head, tail); tail = tail ? join(basename(head), tail) : basename(head); head = up; } } }
const SAY = { owner_only: ['only an owner pauses or plays a keeper', 'choose an owner of this desk'], bad_passcode: ['wrong passcode', 'type it again; after 5 wrong ones the door is closed for 15 minutes'],
  locked: ['too many wrong passcodes: wait 15 minutes', 'wait 15 minutes, then try again'], tries_unknown: ['the file with the wrong tries cannot be used', 'make module-tries.log in the data folder of the desk a plain file that you can write'] };
const STATUS = { not_found: 404, owner_only: 403, bad_origin: 403, bad_input: 400, no_passcode: 409, bad_passcode: 401, locked: 429, tries_unknown: 409, passcodes_unreadable: 503, phone_off: 403 };
const MAX_ROWS = 20, READ_BYTES = 1024, HOUR = 3_600_000;
// The one answer to "does this door take this press?" (door ruling): a keeper with "phone": false is paused at the local door only.
// The press is refused with it (403 phone_off) and the read says it (canSwitch), so the two cannot disagree. Play goes at both doors.
export const switchOpen = ({ phone, action, listener }) => !(action === 'pause' && listener === 'public' && phone === false);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
// eslint-disable-next-line no-control-regex
const text = (v, max) => typeof v === 'string' && v.length >= 1 && v.length <= max && !/[\u0000-\u001f\u007f]/.test(v);
const iso = (ms) => new Date(ms).toISOString();
const isIso = (v) => typeof v === 'string' && Number.isFinite(Date.parse(v)) && iso(Date.parse(v)) === v;

// config -> the checked rows (flag made absolute), or null when the key is not there. A bad value stops the start of the desk.
export function keepersOf(config, { home = null } = {}) {
  const block = config?.keepers, bad = (what) => { throw new DeskError('bad_config', `config key keepers${what}`, 'Put the value right, or take the key out; docs/config.md has the list.'); };
  if (block === undefined) return null;
  if (!isObj(block)) bad(' must be an object');
  const odd = Object.keys(block).find((k) => !BLOCK_KEYS.includes(k)); if (odd) bad(' has a key that is not known');
  const { rows } = block; if (!Array.isArray(rows) || rows.length < 1 || rows.length > MAX_ROWS) bad(`.rows must be a list of 1 to ${MAX_ROWS} rows`);
  const protect = block.protect ?? []; if (!Array.isArray(protect) || protect.length > MAX_ROWS || protect.some((f) => typeof f !== 'string' || f.includes('\0') || !isAbsolute(f))) bad(`.protect must be a list of absolute folder paths, ${MAX_ROWS} at most`);
  const guarded = protect.map(realOf), inside = (p) => guarded.some((g) => p === g || p.startsWith(g.endsWith('/') ? g : `${g}/`));
  const ids = new Set(), flags = new Set();
  return Object.freeze(rows.map((r, i) => {
    const at = `.rows[${i}]`; if (!isObj(r)) bad(`${at} must be an object`);
    if (Object.keys(r).some((k) => !ROW_KEYS.includes(k))) bad(`${at} has a key that is not known`);
    if (typeof r.id !== 'string' || !ID.test(r.id)) bad(`${at}.id must be a-z, 0-9 and -, 31 at most, a letter first`);
    if (ids.has(r.id)) bad(`${at}.id is there twice`); ids.add(r.id);
    if (!text(r.label, 40)) bad(`${at}.label must be a text of 1 to 40 characters`);
    if (typeof r.flag !== 'string' || r.flag.includes('\0') || r.flag.split('/').includes('..')) bad(`${at}.flag must be an absolute path or ~/..., with no ..`);
    let flag = r.flag;
    if (flag.startsWith('~/')) { if (typeof home !== 'string' || !isAbsolute(home)) bad(`${at}.flag starts with ~/ and there is no home folder`); flag = join(home, flag.slice(2)); }
    if (!isAbsolute(flag) || flag.endsWith('/')) bad(`${at}.flag must be an absolute path or ~/..., with no ..`);
    if (flags.has(flag)) bad(`${at}.flag is the flag of another row`); flags.add(flag);
    if ([r.id, r.label, flag].map(fold).some((w) => NEVER.some((n) => w.includes(n)))) bad(`${at} names a program that a page may never pause`);
    if (inside(realOf(flag))) bad(`${at}.flag is in a folder of keepers.protect`);
    if (r.phone !== undefined && typeof r.phone !== 'boolean') bad(`${at}.phone must be true or false`);
    if (!(r.resumeHours === null || (typeof r.resumeHours === 'number' && Number.isFinite(r.resumeHours) && r.resumeHours > 0))) bad(`${at}.resumeHours must be a number over 0, or null`);
    return Object.freeze({ id: r.id, label: r.label, flag, resumeHours: r.resumeHours, phone: r.phone !== false });
  }));
}

// The state of one flag. Final r1 item 3 (M3): open first (O_NOFOLLOW: a link is never read through; O_NONBLOCK: a fifo does not hang),
// then fstat of what was opened, then at most 1,024 bytes. Our own line gives by, since and until; any other content is a flag by hand.
function stateOf(row) {
  const none = { paused: false, since: null, by: null, until: null }, hand = (ms) => ({ paused: true, since: iso(ms), by: 'hand', until: null });
  let fd; try { fd = openSync(row.flag, FS.O_RDONLY | FS.O_NOFOLLOW | FS.O_NONBLOCK); } catch (e) {
    if (e?.code === 'ENOENT') return none;
    try { return hand(lstatSync(row.flag).mtimeMs); } catch { return none; } // a link, or a thing that does not open: there, by hand
  }
  try {
    const st = fstatSync(fd); if (!st.isFile()) return hand(st.mtimeMs);
    try {
      const buf = Buffer.alloc(READ_BYTES), n = readSync(fd, buf, 0, READ_BYTES, 0); const v = JSON.parse(buf.subarray(0, n).toString('utf8'));
      if (isObj(v) && v.v === 1 && v.via === 'desk' && text(v.by, 80) && isIso(v.at) && (v.until === null || isIso(v.until))) return { paused: true, since: v.at, by: v.by, until: v.until };
    } catch { /* not our line */ }
    return hand(st.mtimeMs);
  } catch { return hand(Date.now()); } finally { closeSync(fd); }
}

// rows = keepersOf(...). logFile = <data folder>/keepers-log.jsonl.
export function openKeepers({ rows, logFile, passcodes = null, owners = [], people = [], triesFile = null, now = Date.now, log = console.error, door = openDoor({ passcodes, owners, file: triesFile, now, say: SAY }) }) {
  const byId = new Map(rows.map((r) => [r.id, r]));
  // Final r1 item 5 (L1): who in a log line is an owner or a person of the config, 80 characters at most; else null. Never the caller's text.
  const whoOf = (who) => (text(who, 80) && (owners.includes(who) || people.includes(who)) ? who : null);
  // Both doors get id, label, state, since and canSwitch (ruling): can this door take the next press of the row. Never the path.
  const list = (listener = 'local') => rows.map((r) => { const st = stateOf(r); return { id: r.id, label: r.label, state: st.paused ? 'paused' : 'running', since: st.since,
    canSwitch: switchOpen({ phone: r.phone, action: st.paused ? 'play' : 'pause', listener }) }; });
  // One line for each press, in one write. id and action only when they are known values; no other text of the caller.
  function note({ who, id, action, result, listener }) {
    const line = { at: iso(now()), who: whoOf(who), id: byId.has(id) ? id : null, action: action === 'pause' || action === 'play' ? action : null, result, listener: listener === 'public' ? 'public' : 'local' };
    try { appendFileSync(logFile, `${JSON.stringify(line)}\n`, { mode: 0o600, flag: 'a' }); } catch (e) { log(`keepers: the log line is not written (${e?.code ?? 'error'})`); }
  }
  const answer = (status, body) => ({ status, body });
  const flagFault = () => answer(409, { error: 'bad_flag', message: 'the flag is not a plain file of this desk, or its folder is not there', reason: 'Look at the flag of this keeper on the machine' });
  // The folder of the flag must be a real folder, no link: the flag stays inside it.
  const folderOk = (row) => { try { return lstatSync(dirname(row.flag)).isDirectory(); } catch { return false; } };
  function pause(row, who) {
    if (!folderOk(row)) return 'bad';
    const at = now(), until = row.resumeHours === null ? null : iso(at + row.resumeHours * HOUR);
    let fd; try { fd = openSync(row.flag, FS.O_WRONLY | FS.O_CREAT | FS.O_EXCL | FS.O_NOFOLLOW, 0o600); } catch (e) {
      if (e?.code !== 'EEXIST') return 'bad';
      try { return lstatSync(row.flag).isFile() ? 'already' : 'bad'; } catch { return 'bad'; }
    }
    try { writeSync(fd, `${JSON.stringify({ v: 1, via: 'desk', by: who, at: iso(at), until })}\n`); } finally { closeSync(fd); }
    return 'done';
  }
  function play(row) {
    if (!folderOk(row)) return 'bad';
    let st; try { st = lstatSync(row.flag); } catch (e) { return e?.code === 'ENOENT' ? 'already' : 'bad'; }
    if (!st.isFile() || st.nlink !== 1) return 'bad';
    try { unlinkSync(row.flag); } catch (e) { return e?.code === 'ENOENT' ? 'already' : 'bad'; }
    return 'done';
  }
  return {
    list, door, note,
    // -> { status, body }: 200 { rows }, 404 not_found, 409 bad_flag. Exactly one log line. id and action are checked by the route.
    press({ id, action, who, listener }) {
      const row = byId.get(id); if (!row) { note({ who, id, action, result: 'bad', listener }); return answer(404, { error: 'not_found', message: 'no such keeper' }); }
      const result = action === 'pause' ? pause(row, who) : play(row);
      note({ who, id, action, result, listener }); return result === 'bad' ? flagFault() : answer(200, { rows: list(listener) });
    },
    has: (id) => byId.has(id), phoneOf: (id) => byId.get(id)?.phone !== false,
  };
}

// GET /api/keepers and POST /api/keepers/switch, on both listeners, as the routes of modules and connectors. -> { status, body }.
// keepers = openKeepers(...) or null (off). here(req): the place check of connectors-api.mjs. ownPage: the strict origin check.
export async function keepersRoute({ method, path, who = null, isOwner = false, here = () => true, req = null, ownPage = false, listener = 'local', keepers = null, passcodes = null, readBody }) {
  const say = (code, message, reason) => ({ status: STATUS[code] ?? 409, body: { error: code, message, ...(reason ? { reason } : {}) } });
  if (method === 'GET' && path === '/api/keepers') {
    if (!isOwner) return say('owner_only', SAY.owner_only[0]);
    return { status: 200, body: keepers ? { rows: keepers.list(listener) } : { off: true } };
  }
  if (!(method === 'POST' && path === '/api/keepers/switch') || !keepers) return say('not_found', 'no such route');
  const refuse = (code, message, reason, id = null, action = null) => { keepers.note({ who, id, action, result: 'refused', listener }); return say(code, message, reason); };
  if (!here(req)) return refuse('not_found', 'no such route');
  if (!isOwner) return refuse('owner_only', SAY.owner_only[0]);
  if (!ownPage) return refuse('bad_origin', 'refused');
  let b; try { b = await readBody(); } catch { b = null; }
  const ok = isObj(b) && Object.keys(b).every((k) => ['id', 'state', 'passcode'].includes(k)) && typeof b.id === 'string' && ID.test(b.id) && (b.state === 'pause' || b.state === 'play');
  if (!ok) { keepers.note({ who, id: isObj(b) ? b.id : null, action: isObj(b) ? b.state : null, result: 'bad', listener }); return say('bad_input', 'give id, state (pause or play) and passcode'); }
  const { id, state } = b, passcode = b.passcode; delete b.passcode;
  if (!keepers.has(id)) return keepers.press({ id, action: state, who, listener });
  if (!switchOpen({ phone: keepers.phoneOf(id), action: state, listener })) return refuse('phone_off', 'this keeper is paused on this machine only', 'Use the desk on this machine', id, state);
  try {
    let has = false; try { has = passcodes?.has(who) === true; } catch { return refuse('passcodes_unreadable', 'the passcode file cannot be read', null, id, state); }
    if (!has) return refuse('no_passcode', 'you have no desk passcode yet', 'Set one with Forgot passcode, or in the folder of the desk: node src/passcode.mjs <name>', id, state);
    keepers.door.pass(who, passcode);
  } catch (e) { if (e instanceof DeskError && Object.hasOwn(STATUS, e.code)) return refuse(e.code, e.message, e.reason, id, state); return refuse('passcodes_unreadable', 'the passcode file cannot be read', null, id, state); }
  return keepers.press({ id, action: state, who, listener });
}

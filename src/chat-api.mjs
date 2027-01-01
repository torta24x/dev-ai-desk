// Delta 2026-12-22 (T-0210): every /api/chat route, and the one place that puts the read side and the sender together.
// The gates run here, in one order, on both listeners: chat on, public side open, a person, same origin, a row and a
// session this viewer may see. The send gates are in src/chat-send.mjs. Read routes never run tmux.
import { chmodSync, lstatSync } from 'node:fs';
import { basename, isAbsolute, join } from 'node:path';
import { openChatLog } from './chat-log.mjs';
import { cleanText, openChatPane } from './chat-pane.mjs';
import { maskText, openChatReader } from './chat-read.mjs';
import { openChatSend } from './chat-send.mjs';
import { openChatSessions, refOf } from './chat-sessions.mjs';
import { DeskError } from './store.mjs';
import { kindOf as kindToday } from './signin.mjs';

const WHOLE = { pollMs: [500, 60_000], firstBytes: [65_536, 16_777_216], maxBytes: [65_536, 67_108_864], maxRows: [30, 2000], keepDays: [1, 3650], maxChars: [1, 20_000], maxCharsOthers: [1, 20_000],
  perMinute: [1, 60], perDayOthers: [0, 10_000], passcodeTries: [1, 20], lockMinutes: [1, 1440], maxQueued: [1, 50], queueMinutes: [1, 60], confirmSeconds: [5, 600], deliverMs: [500, 60_000], settleMs: [200, 5000] };
const ACTION = { '/api/chat/send': 'chat_send', '/api/chat/stop': 'chat_stop', '/api/chat/pick': 'chat_pick', '/api/chat/switch': 'chat_switch', '/api/chat/cancel': 'chat_cancel' };
const ROUTES = new Set([...Object.keys(ACTION).map((p) => `POST ${p}`), 'GET /api/chat/sessions', 'GET /api/chat/rows', 'GET /api/chat/history', 'GET /api/chat/audit']);
const off = () => new DeskError('chat_off', 'the chat is off here');
const badQuery = () => new DeskError('bad_query', 'unknown value');
const notFound = () => new DeskError('not_found', 'no such chat'); // one wording: a row that is not there and one the viewer may not see
const hostOf = (h) => { try { return new URL(`http://${h}`).host.toLowerCase(); } catch { return null; } };

// The chat block with the defaults of config.example.json under it. A bad value stops the start and names its key.
export function chatConfig(config, example, home) {
  const c = { ...(example.chat ?? {}), ...(config.chat ?? {}) }; const bad = (key, what) => { throw new Error(`config key chat.${key} must ${what}`); };
  for (const k of ['enabled', 'sendOn', 'publicOn']) if (typeof c[k] !== 'boolean') bad(k, 'be true or false');
  if (!['required', 'not_required'].includes(c.publicAccess)) bad('publicAccess', 'be "required" or "not_required"');
  for (const [k, [min, max]] of Object.entries(WHOLE)) if (!Number.isInteger(c[k]) || c[k] < min || c[k] > max) bad(k, `be a whole number from ${min} to ${max}`);
  const folder = (v) => (v === '~' ? home : typeof v === 'string' && v.startsWith('~/') ? join(home, v.slice(2)) : v);
  if (!Array.isArray(c.denyFolders) || !c.denyFolders.every((d) => typeof d === 'string' && isAbsolute(folder(d)))) bad('denyFolders', 'be a list of full paths');
  if (typeof c.othersLine !== 'string' || !c.othersLine.trim() || cleanText(c.othersLine) !== c.othersLine || c.othersLine.includes('\n') || c.othersLine.length > 500) bad('othersLine', 'be one line of plain text');
  const inputLine = config.prompt?.inputLine ?? example.prompt?.inputLine;
  for (const [k, v] of [['inputFrame', c.inputFrame], ['inputLine (under prompt)', inputLine]]) { try { if (typeof v !== 'string' || !v || new RegExp(v).test('plain words')) throw new Error(); } catch { bad(k, 'be a pattern that does not match plain words'); } }
  // Shared by every desk of this machine, so two desks never type into one pane at once.
  const lockDir = folder(c.lockDir ?? '~/.cache/dev-desk/chat-locks'); if (typeof lockDir !== 'string' || !isAbsolute(lockDir)) bad('lockDir', 'be a full path');
  return { ...c, inputLine, lockDir, denyFolders: c.denyFolders.map(folder) };
}

// The chat store holds what people wrote, so its folder and files are for this user only. A link or a file of another user
// is not touched. SQLite gives a -wal or -shm file made later the mode of the database. -> null, or why it cannot be done.
// The database files are never opened here: on Linux, closing one drops every lock SQLite holds for this whole process,
// and another program may then delete the -wal under the running desk (CHT-T18). So: look, then change the mode by path.
export function closeToOthers(dataDir, file) {
  const only = (path, mode, isRight, name, mayMiss = false) => {
    try {
      const st = lstatSync(path); if (!isRight(st) || st.uid !== process.getuid()) return `${name} is a link or not this user's own`;
      chmodSync(path, mode); return null;
    } catch (e) { return mayMiss && e.code === 'ENOENT' ? null : `${name} cannot be closed to others (${e.code})`; }
  };
  const isFile = (st) => st.isFile(), name = basename(file);
  return only(dataDir, 0o700, (st) => st.isDirectory(), 'the data folder') ?? only(file, 0o600, isFile, name)
    ?? only(`${file}-wal`, 0o600, isFile, `${name}-wal`, true) ?? only(`${file}-shm`, 0o600, isFile, `${name}-shm`, true);
}

// -> the chat, or null when its files cannot be closed to others: the desk runs on without it.
// parts: replacements for tests ({ pane, reader, sessions, log, tmuxVersion, readStat, readSession, sleep, now }).
export function openChat({ config, example = {}, file, dataDir, home, projectsDir, sessionsDir, flowDb, branches, passcodes, exec, execIn, held = () => null, kindOf = kindToday(config), ...parts }) { // Δ 2026-12-25 (T-0269): kindOf, as in layout-api.mjs
  const c = chatConfig(config, example, home); const now = parts.now ?? Date.now;
  const owners = config.owners ?? [], isOwner = (who) => owners.includes(who), ownersOnly = config.branches?.ownersOnly !== false;
  const origins = Array.isArray(config.public?.origins) ? config.public.origins.map((o) => String(o).toLowerCase()) : [];
  const tilde = (p) => (typeof p === 'string' && p.startsWith('~/') ? join(home, p.slice(2)) : p);
  const open = closeToOthers(dataDir, file); if (open) { console.error(`the chat stays off: ${open}`); return null; }
  const reader = parts.reader ?? openChatReader({ projectsDir, limits: c, now });
  const log = parts.log ?? openChatLog({ file, reader, keepDays: c.keepDays, now });
  const projects = (config.branches?.repos ?? []).filter((r) => typeof r?.name === 'string' && typeof r.dir === 'string').map((r) => ({ name: r.name, dir: tilde(r.dir) }));
  const sessions = parts.sessions ?? openChatSessions({ sessionsDir, projectsDir, flowDb, branches, log, projects, denyFolders: c.denyFolders, now });
  const pane = parts.pane ?? openChatPane({ exec, ...(execIn ? { execIn } : {}), inputLine: c.inputLine, inputFrame: c.inputFrame, lockDir: c.lockDir, sessionsDir, settleMs: c.settleMs,
    ...Object.fromEntries(['readStat', 'readSession', 'sleep'].filter((k) => parts[k]).map((k) => [k, parts[k]])) });
  // Asked again right before typing: the sender must still see that session. A side nobody remembers counts as public.
  const sentFrom = new Map(); // P-n -> true when it came in on the public listener
  const findSession = (p) => sessions.byRef(refOf(p.session), { isOwner: isOwner(p.who), publicMode: sentFrom.get(p.id) ?? true, ownersOnly }, p.row);
  const sender = openChatSend({ c, owners, pane, reader, log, passcodes, proofFile: join(dataDir, 'chat-paste-proof.json'), findSession, now, held,
    tmuxVersion: parts.tmuxVersion ?? (async () => { const r = await exec('tmux', ['-V']); return r.code === 0 ? r.stdout : ''; }) });

  const publicOpen = c.publicOn === true && (c.publicAccess === 'not_required' || config.access?.enabled === true);
  let shut = false; const flying = new Set(); // 2027-01-01 (T-0425): off for good, and the requests that are under way
  const on = (publicMode) => !shut && c.enabled === true && Boolean(branches) && branches.enabled !== false && (publicMode ? publicOpen : true);
  // On the closed public side a signed-in person learns one thing: the chat is there, at the local address.
  const board = (publicMode) => (publicMode && !publicOpen && on(false) ? { on: false, why: 'address' } : { on: on(publicMode), send: on(publicMode) && sender.sendOn() && sender.proof().ok });

  function sameOrigin(headers) {
    if (!/^application\/json\s*(?:;|$)/i.test(String(headers['content-type'] ?? ''))) return false;
    if (headers.origin === undefined) return true;
    const from = hostOf(String(headers.origin).replace(/^https?:\/\//i, '')); return Boolean(from) && (from === hostOf(String(headers.host ?? '')) || origins.includes(from));
  }
  const page = (v, who, publicMode) => {
    if (!v) throw notFound(); const owner = isOwner(who);
    return { on: true, send: sender.sendOn() ? 'on' : 'off', proof: sender.proof(), pollMs: c.pollMs, viewer: { who, owner, passcode: !publicMode, maxChars: owner ? c.maxChars : c.maxCharsOthers }, ...v };
  };

  // readBody is called only after the origin gate. -> { status, body }
  async function route({ method, path, query, who, publicMode = false, headers = {}, readBody = async () => ({}) }) {
    if (!on(publicMode)) throw off();
    if (!['admin', 'view'].includes(kindOf(who))) throw new DeskError('person_only', 'only a person uses the chat');
    if (!ROUTES.has(`${method} ${path}`)) throw notFound();
    let b = {};
    if (method === 'POST') {
      if (!sameOrigin(headers)) { log.note(who, ACTION[path], { reason: 'bad_origin' }); throw new DeskError('bad_origin', 'refused'); }
      b = await readBody(); if (b === null || typeof b !== 'object' || Array.isArray(b)) throw badQuery();
    }
    const viewer = { who, isOwner: isOwner(who), publicMode, ownersOnly }, ok = (body, status = 200) => ({ status, body }); const secret = { passcode: b.passcode, askPasscode: !publicMode };
    if (path === '/api/chat/audit') { if (!viewer.isOwner) throw new DeskError('owner_only', 'only an owner reads the audit'); return ok({ lines: log.audit(query.get('limit') ?? 50) }); }
    if (path === '/api/chat/switch') return ok(await sender.setSwitch({ who, to: b.send, ...secret }));
    if (path === '/api/chat/cancel') { if (!/^P-\d{4,}$/.test(typeof b.id === 'string' ? b.id : '')) throw badQuery(); return ok(sender.cancel({ who, id: b.id })); }

    const rowId = method === 'POST' ? b.row : query.get('row'), v = sessions.forRow(rowId, viewer); if (!v) throw notFound();
    if (path === '/api/chat/sessions') return ok(page(v, who, publicMode));
    if (path === '/api/chat/history') return ok(log.search(v.row.repo, v.row.branch, query.get('q') || null, query.get('before'), viewer));
    const ref = method === 'POST' ? b.session : query.get('session');
    if (path === '/api/chat/pick') return ok(page(sessions.pick(rowId, ref, who, viewer), who, publicMode));
    const session = sessions.byRef(ref, viewer, rowId); if (!session) throw notFound();
    if (path === '/api/chat/send') { const out = await sender.submit({ who, session, row: v.row, text: b.text, nonce: b.nonce, ...secret }); if (!sentFrom.has(out.id)) sentFrom.set(out.id, publicMode); return ok(out, 202); }
    if (path === '/api/chat/stop') return ok(await sender.stop({ who, session, ...secret }));
    const after = query.get('after'), before = query.get('before'); if (after !== null && before !== null) throw badQuery();
    const { title, ...rows } = await (after !== null ? reader.after(session.sessionId, after, viewer) : before !== null ? reader.before(session.sessionId, before, viewer) : reader.first(session.sessionId, viewer));
    return ok({ session: { ref: session.ref, name: maskText(session.name).slice(0, 80), state: session.state, title: title ?? session.title ?? null }, ...rows, sends: log.sends(session.sessionId, viewer).map((s) => (s.state === 'queued' ? { ...s, why: sender.whyOf(s.id) } : s)) });
  }
  // 2027-01-01 (T-0425): a request that is under way when the chat goes off may fall over its closed store: it says that the chat is off.
  const asked = (req) => { const work = route(req).catch((e) => { throw shut ? off() : e; }), done = () => flying.delete(work); flying.add(work); work.then(done, done); return work; };
  const shutNow = () => { shut = true; sender.close(); }; let closed = false;
  // shut: nothing begins any more. idle: the round and the requests under way have ended. close: shut, and the store is let go.
  return { route: asked, on, board, ready: sender.ready, tick: sender.tick, active: sender.active, shut: shutNow, idle: async () => { await Promise.allSettled([sender.idle(), ...flying]); },
    close: () => { shutNow(); if (!closed) { closed = true; log.close(); } } };
}

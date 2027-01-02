// T-0447 slice 2 (OWM-T): helpers of the "+ n later" tests. Not a test file (the glob is test/**/*.test.mjs).
// Every block, name and secret here is made up; the real folder of the owner's messages is never read. Secrets are put together at run time.
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import fsp from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDeskServer } from '../../src/server.mjs';
import { openStore, withTransitions } from '../../src/store.mjs';
import { openPasscodes } from '../../src/auth.mjs';
import { ROOT, doorsDesk } from '../fixtures/signin-doors.mjs';
import { PASS } from '../fixtures/signin-desk.mjs';
import { ask, deskParts, guestConfig, seedTickets } from '../fixtures/guest-desk.mjs';
import { makeDocument } from '../fake-dom.mjs';
import { createActivity } from '../../public/activity.js';
import { NOW as GRID_NOW, answer, chains, deepFreeze, settle, withEdges } from './grid.mjs';

export const NOW = Date.UTC(2027, 0, 2, 9, 0);
export const HOUR = 3600_000, DAYMS = 24 * HOUR;
export const BEGIN = '<!-- owner-prompt:begin v1 -->', END = '<!-- owner-prompt:end -->';
export const iso = (ms) => new Date(ms).toISOString();
// a clock that is a function (now()) and also a number (+now): the contract does not say which one the reader takes
export const clock = (ms = NOW) => { const f = () => ms; f.valueOf = () => ms; return f; };
export const dayName = (ms) => iso(ms).slice(0, 10);

let counter = 0;
export const uid = (tag = 'u') => `${tag}${String(++counter).padStart(8, '0')}`;
// the text of the hook: ASCII JSON, < and > as \u003c \u003e (claude-kit hooks/desk-sync.py prompt_block)
export const jsonLine = (obj) => JSON.stringify(obj).replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
export const objOf = (o = {}) => ({ v: 1, uuid: uid(), at: iso(NOW - 10 * 60_000), session: 'sess-one', proj: 'proj-one', origin: 'rc', origin_by: 'mac-one', text: 'T-0447 a made-up message', ...o });
// a whole block with the 2 line breaks before it; `drop`: names of keys that are left out of the fresh object
export function block(o = {}, { drop = [], ascii = true } = {}) {
  const obj = objOf(o); for (const k of drop) delete obj[k];
  return `\n\n${BEGIN}\n${ascii ? jsonLine(obj) : JSON.stringify(obj)}\n${END}\n`;
}
export const raw = (begin, json, end) => `\n\n${begin}\n${json}\n${end}\n`;
export const reply = (text = 'A reply of the agent, made up.') => `\n${text}\n`;

// ---- folders and files ----
export function tmp(t, name = 'owm') { const dir = mkdtempSync(join(tmpdir(), `${name}-`)); t.after(() => rmSync(dir, { recursive: true, force: true })); return dir; }
export const put = (dir, day, ...parts) => { const file = join(dir, `${day}.md`); writeFileSync(file, parts.join('')); return file; };
export const add = (file, ...parts) => appendFileSync(file, parts.join(''));
export const bump = (file, ms = 10_000) => { const at = new Date(Date.now() + ms); utimesSync(file, at, at); };
export const link = (dir, name, to) => symlinkSync(to, join(dir, name));

// ---- a spy io: the real one, counting what the reader asks ----
export function spyIo(hooks = {}) {
  const calls = { readdir: 0, lstat: 0, open: 0, read: 0, asked: 0, got: 0, gotBy: {}, readFile: 0 };
  const io = {
    readdir: (...a) => { calls.readdir++; return fsp.readdir(...a); },
    lstat: (...a) => { calls.lstat++; return fsp.lstat(...a); },
    open: async (path, ...rest) => {
      calls.open++; const fh = await fsp.open(path, ...rest); let nth = 0;
      return new Proxy(fh, { get(target, prop) {
        if (prop === 'read') return async (...args) => {
          const [b, o, len] = args; const asked = typeof o === 'object' && o !== null ? (o.length ?? (b?.length ?? 0) - (o.offset ?? 0)) : (len ?? b?.length ?? 0);
          calls.read++; calls.asked += asked; nth++; const r = await target.read(...args); calls.got += r.bytesRead; calls.gotBy[path] = (calls.gotBy[path] ?? 0) + r.bytesRead;
          await hooks.afterRead?.(path, nth); return r;
        };
        if (prop === 'readFile') return async (...args) => { calls.readFile++; const r = await target.readFile(...args); calls.got += r.length; calls.gotBy[path] = (calls.gotBy[path] ?? 0) + r.length; return r; };
        const v = target[prop]; return typeof v === 'function' ? v.bind(target) : v;
      } });
    },
  };
  const reset = () => { for (const k of Object.keys(calls)) calls[k] = k === 'gotBy' ? {} : 0; };
  const total = () => calls.readdir + calls.lstat + calls.open + calls.read + calls.readFile;
  return { io, calls, reset, total };
}

// ---- the reader on a folder ----
export const tk = (key, createdAt = NOW - 6 * HOUR) => ({ key, createdAt });
export const TICKETS = [tk('T-0447')];
// the numbers of plan section 2, written out so that a test that sets one limit leaves the others as they are
export const LIMITS = { fileBytes: 32 * 1024 * 1024, lineBytes: 128 * 1024, piece: 1024 * 1024, panel: 200, text: 4000 };
export async function openReader(t, { dir = tmp(t), days = 60, io = null, now = clock(), limits = null } = {}) {
  const { openOwnerWords } = await import('../../src/owner-words.mjs');
  const ow = openOwnerWords({ dir, days, ...(io ? { io } : {}), now, limits: { ...LIMITS, ...(limits ?? {}) } });
  if (!ow) throw new Error('openOwnerWords answered null for a good folder');
  t.after(() => ow.stop?.());
  return { ow, dir };
}
// the messages of one ticket, as the panel gets them
export async function messagesOf(ow, key = 'T-0447', tickets = TICKETS) { const r = await ow.read(key, tickets); return r ? r.messages.map((m) => m.text) : null; }
export const totalOf = async (ow, key = 'T-0447', tickets = TICKETS) => (await ow.read(key, tickets))?.total ?? 0;

// made-up secrets, from pieces
export const TOKEN43 = Array.from({ length: 43 }, (_, i) => 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'[(i * 7 + 3) % 62]).join('');
export const GH_TOKEN = `gh${'p_'}${'Ab'.repeat(18)}`;
export const PASSWORD = `hunter${'22'}x`;
export const WORDS = (n) => `zzword${n}alpha`; // a word of a fixture text that must never leak

// no text of a block in what a desk or a log gives out
export function watchConsole(t) {
  const seen = []; for (const k of ['log', 'info', 'warn', 'error', 'debug']) t.mock.method(console, k, (...a) => { seen.push(a.map((x) => (x instanceof Error ? `${x.message}\n${x.stack}` : typeof x === 'string' ? x : JSON.stringify(x))).join(' ')); });
  return seen;
}

// ---- a desk with the part handed in, beside the same desk without it (same store, same flow data) ----
export const person = 'owner1';
const ownerPrompts = (dir, who) => ({ flow: { ownerPrompts: { dir, days: 60, person: who } } });
// six blocks that name T-0001 (open ticket of the fixture), written as 3 day files of the last days; at = in the future of the tickets made now
export function desksBlocks(dir, n = 6, key = 'T-0001') {
  const texts = []; const files = [];
  for (let i = 0; i < n; i++) {
    const text = `${key} ${WORDS(i + 1)} later message ${i + 1}`; texts.push(text);
    const day = dayName(Date.now() - (2 + (i % 3)) * DAYMS); const file = join(dir, `${day}.md`);
    appendFileSync(file, reply() + block({ uuid: uid('d'), at: iso(Date.now() + HOUR + i * 60_000), text })); if (!files.includes(file)) files.push(file);
  }
  return { texts, files, addOne: (text) => { appendFileSync(files[0], block({ uuid: uid('d'), at: iso(Date.now() + 2 * HOUR), text })); } };
}

// -> { on, off, ow, folder, blocks, people }: on/off = { name: (path, headers?) => answer }; `on` has the part, `off` is the same desk without it
export async function twoDesks(t, { signIn, blocks = 6, who = person, extra = {} } = {}) {
  const folder = tmp(t, 'owm-blocks'); const made = desksBlocks(folder, blocks);
  const { openOwnerWords } = await import('../../src/owner-words.mjs');
  const ow = openOwnerWords({ dir: folder, days: 60 }); await ow.refresh(); t.after(() => ow.stop?.());
  const dir = tmp(t, 'owm-desk'); const pauseDir = join(dir, 'pause'); mkdirSync(pauseDir);
  const parts = await deskParts(t, { dir, cache: true });
  const config = (over) => guestConfig({ pauseDir, ...ownerPrompts(folder, who), ...over, ...extra });
  const on = {}, off = {};
  if (signIn) {
    const a = await doorsDesk(t, { config: config({ signIn: { enabled: true } }), more: { ...parts.more, ownerWords: ow }, people: ['owner1', 'owner2', 'viewer1'], ticket: false }); seedTickets(a.store, pauseDir);
    const b = await doorsDesk(t, { config: config({ signIn: { enabled: true } }), more: parts.more, dir: a.dir, ticket: false });
    for (const [set, d] of [[on, a], [off, b]]) {
      const call = (door, cookieOf) => async (path, headers = {}) => d.call(door, 'GET', path, { cookie: await cookieOf, headers });
      for (const door of ['local', 'public']) {
        set[`person, ${door} door`] = call(door, d.cookieOf(door, 'owner1')); set[`second owner, ${door} door`] = call(door, d.cookieOf(door, 'owner2')); set[`view user, ${door} door`] = call(door, d.cookieOf(door, 'viewer1'));
      }
      set['agent with its token'] = async (path, headers = {}) => d.call('local', 'GET', path, { token: d.token('agent1'), headers });
      set.nobody = async (path, headers = {}) => d.call('local', 'GET', path, { headers });
    }
    return { on, off, ow, folder, ...made, texts: made.texts, sign: true };
  }
  const example = JSON.parse(readFileSync(join(ROOT, 'config.example.json'), 'utf8')); const { signIn: _off, ...cfg } = config({});
  const store = openStore(join(dir, 'desk.sqlite'), withTransitions(cfg, example.transitions ?? [])); seedTickets(store, pauseDir);
  const passcodes = openPasscodes(join(dir, 'passcodes.json')); for (const w of ['owner1', 'owner2', 'viewer1']) passcodes.set(w, PASS(w));
  const servers = [];
  const listen = async (more, publicMode) => { const s = createDeskServer(store, { ...more, ...(publicMode ? { publicMode: true, passcodes } : {}) }); await new Promise((r) => s.listen(0, '127.0.0.1', r)); servers.push(s); return s.address().port; };
  t.after(() => { for (const s of servers) { s.closeAllConnections(); s.close(); } store.close(); });
  const ports = { on: { local: await listen({ ...parts.more, ownerWords: ow }, false), public: await listen({ ...parts.more, ownerWords: ow }, true) }, off: { local: await listen(parts.more, false), public: await listen(parts.more, true) } };
  const cookie = async (port, w) => { const r = await ask(port, 'POST', '/login', {}, { user: w, passcode: PASS(w) }); if (r.status !== 200) throw new Error(`${w}: ${r.status}`); return r.headers['set-cookie'][0].split(';')[0]; };
  for (const [set, p] of [[on, ports.on], [off, ports.off]]) {
    const local = (w) => async (path, headers = {}) => ask(p.local, 'GET', path, { 'x-desk-user': w, ...headers });
    const open = (w) => { let c = null; return async (path, headers = {}) => ask(p.public, 'GET', path, { cookie: (c ??= await cookie(p.public, w)), ...headers }); };
    Object.assign(set, { 'person, local door': local('owner1'), 'person, public door': open('owner1'), 'second owner, local door': local('owner2'), 'second owner, public door': open('owner2'), 'guest, public door': open('viewer1'), 'viewer, local door': local('viewer1') });
  }
  return { on, off, ow, folder, ...made, sign: false, store, parts, passcodes, dir, pauseDir, config };
}

// the answer of an address that is no route: what the others must get at /api/flow/later
export const plainAnswer = (r) => { const { date: _d, 'content-length': _l, ...headers } = r.headers; return JSON.stringify([r.status, headers, r.text]); };
export const noAt = (r) => { const j = JSON.parse(r.text); delete j.at; return JSON.stringify(j); };
export const all = (r) => `${r.text}\n${JSON.stringify(r.headers)}`;

// ---- the Activity page in the fake DOM, with the route of the later messages and a shell overlay that runs the close handler of a panel ----
// A flow answer with one chain K1 of ticket T-0447 (repo kit, prompt "Make the box smaller"), a plan agent and some helpers; `later` only when asked for.
export const PROMPT_WORDS = 'Make the box smaller';
export function laterFlow({ n = 6, blocks = n, ticket = 'T-0447', helpers = 2, later = true, extra = {} } = {}) {
  const agents = [['K1p', 'plan'], ...Array.from({ length: helpers }, (_, i) => [`K1h${i}`, null, { kind: 'helper', state: 'ended' }])];
  const g = withEdges(chains([{ id: 'K1', ask: { repo: 'kit', ticket, label: PROMPT_WORDS }, agents }]));
  return answer(g, { ...(later ? { later: { counts: n ? { [ticket]: n } : {}, blocks } } : {}), ...extra });
}
// the answer of GET /api/flow/later for `n` messages, an hour and ten minutes apart, old to new
export function laterAnswer({ n = 6, older = 0, gone = 0, bad = 0, texts = null, ticket = 'T-0447', over = [] } = {}) {
  const messages = Array.from({ length: n }, (_, i) => ({ at: iso(NOW - (n - i) * 70 * 60_000), text: texts?.[i] ?? `${ticket} ${WORDS(i + 1)} message ${i + 1}`, cut: false, images: 0, ...(over[i] ?? {}) }));
  return { ticket, madeAt: iso(NOW - 12 * HOUR), total: n + older, older, gone, bad, messages };
}
export function laterPage(ref) {
  const doc = makeDocument(); const asked = [], opened = [], addresses = []; const open = new Map();
  const api = async (path) => {
    asked.push(path);
    if (path === '/api/flow' || path.startsWith('/api/flow?')) return deepFreeze(structuredClone(ref.flow));
    if (path.startsWith('/api/flow/later')) { const key = new URLSearchParams(path.split('?')[1] ?? '').get('ticket'); const r = await ref.later?.(key, path); if (r instanceof Error) throw r; return r === null || r === undefined ? r : deepFreeze(structuredClone(r)); }
    if (path.startsWith('/api/flow/agents/')) { const id = decodeURIComponent(path.slice(17)); return { id, name: `${id} agent`, kind: 'helper', model: 'claude-opus-5-5', colour: 'green', state: 'ended', tokens: {} }; }
    if (path.startsWith('/api/flow/agents')) return [];
    if (path.startsWith('/api/flow/tasks')) return [];
    if (path === '/api/flow/usage') return null;
    throw new Error(`unexpected ${path}`);
  };
  // the shell's overlay: Esc and the Close button reach the close handler that the page handed in with the panel
  const overlay = { isOpen: (el) => open.has(el), close: async (el) => { const o = open.get(el); if (!o) return true; open.delete(el); o.close?.(); return true; }, open: () => {}, forget: () => {} };
  const openPanel = (el, o) => { opened.push({ el, label: el.getAttribute('aria-label'), o }); open.set(el, o); doc.body.append(el); return true; };
  const a = createActivity({ document: doc, api, openPanel, now: () => GRID_NOW, schedule: () => () => {}, overlay, debounceMs: 0, address: { set: (parts) => addresses.push(parts) } });
  const el = doc.createElement('div'); doc.body.append(el);
  const walk = function* (root) { for (const c of root.children) { if (c.tagName === '#TEXT') continue; yield c; yield* walk(c); } };
  const camel = (k) => k.replace(/-(\w)/g, (_, c) => c.toUpperCase());
  const dat = (e, k) => e.dataset?.[camel(k)] ?? e.getAttribute?.(`data-${k}`) ?? null;
  const every = (root, pred) => [...walk(root)].filter(pred);
  const p = {
    doc, a, el, asked, opened, addresses, ref, walk, dat, every,
    byData: (root, k, v) => every(root, (e) => dat(e, k) !== null && (v === undefined || dat(e, k) === v)),
    byTest: (root, id) => every(root, (e) => dat(e, 'testid') === id),
    later: () => every(el, (e) => dat(e, 'later') !== null)[0] ?? null,
    rows: () => every(el, (e) => dat(e, 'row') !== null && e.tagName === 'g'),
    panel: () => opened.at(-1)?.el ?? null,
    isOpen: () => Boolean(opened.at(-1) && open.has(opened.at(-1).el)),
    press: async (t) => { const ev = await doc.fire(t, 'click'); await settle(); return ev; },
    key: async (t, k) => { t.focus?.(); const ev = await doc.fire(t, 'keydown', { key: k }); await settle(); return ev; },
    esc: async () => { const e = opened.at(-1); if (e) await overlay.close(e.el); await settle(); },
    closeButton: () => { const e = opened.at(-1)?.el; return e ? every(e, (x) => String(x.tagName).toLowerCase() === 'button' && x.textContent === 'Close')[0] ?? null : null; },
    refresh: async (flow) => { if (flow) ref.flow = { ...flow, round: (ref.flow.round ?? 1) + 1, at: (ref.flow.at ?? 1000) + 1 }; await a.refresh(); await settle(); },
    stamp: () => every(el, (e) => e.classList.contains('fupd'))[0]?.textContent ?? null,
    focusedLater: () => { const f = doc.activeElement; return f && dat(f, 'later') !== null ? f : null; },
    ready: null,
  };
  p.ready = a.render(el).then(settle).then(async () => { const b = p.byData(el, 'show', 'all')[0]; if (b) { await doc.fire(b, 'click'); await settle(); } });
  return p;
}

// Shared by FRZ-T1 to T7 (T-0215): invented session logs in a temp folder, a desk on a free port, small waits.
// Layout: <root>/logs/<project>/<session>.jsonl; <root> itself holds the gate files of fixtures/frz/gate-worker.mjs.
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, utimesSync, readFileSync, openSync, writeSync, closeSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const GATE = new URL('../fixtures/frz/gate-worker.mjs', import.meta.url);
export const GATE_FILE = fileURLToPath(GATE);
export const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src');
export const H = 3_600_000;
export const SECRET_TEXT = 'zz-private-words-of-a-person'; // stands in every log: no result may hold it
export const CONFIG = { users: ['zz-owner', 'manager'], owners: ['zz-owner'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {} };

const made = new Set();
export function tmpRoot() { const root = mkdtempSync(join(tmpdir(), 'desk-frz-')); made.add(root); mkdirSync(join(root, 'logs')); return root; }
export function cleanUp() { for (const r of made) rmSync(r, { recursive: true, force: true }); made.clear(); }

// One log line. t = ms.
export const reply = (id, t, { model = 'claude-opus-zz', input = 100, output = 50, read = 1000, write = 10, cwd = '/work/alpha', branch = 'feature/zz-1', pad = '' } = {}) =>
  JSON.stringify({ type: 'assistant', timestamp: new Date(t).toISOString(), cwd, gitBranch: branch,
    message: { id, model, content: [{ type: 'text', text: SECRET_TEXT + pad }], usage: { input_tokens: input, output_tokens: output, cache_read_input_tokens: read, cache_creation_input_tokens: write } } });

export function put(root, path, lines, mtime = null) {
  const f = join(root, 'logs', path); mkdirSync(dirname(f), { recursive: true });
  writeFileSync(f, Array.isArray(lines) ? lines.join('\n') + '\n' : lines); if (mtime) utimesSync(f, mtime / 1000, mtime / 1000); return f;
}

// Two sessions with figures worked out by hand: fresh = input + output + cache writes.
// s1 (alpha, feature/zz-1): 160 + 160 main, 60 in a helper = 380; s2 (beta, main): 20, last written 30 h ago.
export const SMALL = { sessions: 2, total: 400, s1: 380, s2: 20, h5: 380, d7: 400 };
export function smallTree(root, now) {
  put(root, '-work-alpha/s1.jsonl', [reply('m1', now - 2 * H), reply('m2', now - 60_000)]);
  put(root, '-work-alpha/s1/subagents/agent-a1.jsonl', [reply('m3', now - 60_000, { model: 'claude-sonnet-zz', input: 30, output: 20 })]);
  put(root, '-work-beta/s2.jsonl', [reply('m9', now - 30 * H, { input: 5, output: 5, cwd: '/work/beta', branch: 'main' })], now - 30 * H);
}

// `files` logs of `mb` MB each. The returned touch() gives each file a new time, so that a scan reads it again.
export function bigTree(root, { files = 6, mb = 8, now = Date.now() } = {}) {
  const pad = 'x'.repeat(700); const list = [];
  for (let i = 0; i < files; i++) {
    const f = put(root, `-work-alpha/big${i}.jsonl`, ''); list.push(f); const fd = openSync(f, 'w'); let size = 0, n = 0;
    try { while (size < mb * 1024 * 1024) { let s = ''; for (let k = 0; k < 500; k++) s += reply(`b${i}-${n++}`, now - 60_000 - (n % 3000), { input: 1, output: 1, write: 0, pad }) + '\n'; size += writeSync(fd, s); } }
    finally { closeSync(fd); }
  }
  let step = 0; return { list, touch() { step++; for (const f of list) utimesSync(f, now / 1000 - step, now / 1000 - step); } };
}

export const gate = (root, name, text = '') => writeFileSync(join(root, name), text);
export const ungate = (root, name) => rmSync(join(root, name), { force: true });
export const read = (root, name) => (existsSync(join(root, name)) ? readFileSync(join(root, name), 'utf8') : '');

const realTimeout = globalThis.setTimeout; // tests that fake the clock still wait on the real one
export const nap = (ms) => new Promise((r) => realTimeout(r, ms));
export async function until(what, fn, ms = 20_000) {
  const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) assertFail(`waited ${ms} ms: ${what}`); await nap(10); }
}
const assertFail = (m) => { throw new Error(m); };

// The reader module, or null on a tree that has none (then the caller's own assertion shows the red, not an import error).
export async function readerModule() {
  try { return await import('../../src/activity-reader.mjs'); } catch (e) { if (e.code === 'ERR_MODULE_NOT_FOUND') return null; throw e; }
}

// A desk in this process on a free port of 127.0.0.1.
export async function deskWith(options = {}, { tickets = [] } = {}) {
  const { openStore } = await import('../../src/store.mjs'); const { createDeskServer } = await import('../../src/server.mjs');
  const store = openStore(':memory:', CONFIG);
  for (const t of tickets) { const k = store.createTicket({ version: 'zz', category: 'zz', feature: 'zz', name: t.name, ownerWords: t.name }, 'manager'); if (t.branch) store.update(k.key, { branch: t.branch }, 'manager'); }
  const server = createDeskServer(store, options); await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const get = async (path, headers = {}) => {
    const t0 = performance.now(); const res = await fetch(base + path, { headers: { 'x-desk-user': 'manager', ...headers } }); const text = await res.text();
    return { status: res.status, ms: performance.now() - t0, etag: res.headers.get('etag'), text, body: text ? JSON.parse(text) : null };
  };
  return { get, base, store, close: () => new Promise((r) => { server.closeAllConnections(); server.close(r); }) };
}

// The board page's own script against a desk, with just enough of a browser (as page.test.mjs does it).
const PUBLIC = join(SRC, '..', 'public');
function node(tag) {
  const own = { tag, value: '', options: [], open: false, textContent: '', kids: [], dataset: {}, style: {}, className: '',
    replaceChildren(...k) { own.kids.splice(0, own.kids.length, ...k); if (tag === 'select') { own.options = k; own.value = k[0]?.value ?? ''; } }, append(...k) { own.kids.push(...k); } };
  own.children = own.kids; return new Proxy(own, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { if (k === 'textContent') own.kids.length = 0; t[k] = v; return true; } }); // a text replaces the children, as in a browser
}
export const words = (n) => (typeof n === 'string' ? n : [n?.textContent || '', ...(n?.kids ?? []).map(words)].filter(Boolean).join(' '));
export async function boardPage(desk) {
  const vm = await import('node:vm'); const byId = new Map(); const polls = [];
  const page = { location: { href: '/' }, console, setInterval: (fn) => { polls.push(fn); return 0; }, setTimeout, clearTimeout, localStorage: { getItem: () => null, setItem: () => {} },
    fetch: (path, opts) => fetch(desk.base + path, opts),
    document: { createElement: node, body: node('body'), addEventListener: () => {}, getElementById: (id) => byId.get(id) ?? byId.set(id, node(id === 'me' ? 'select' : 'div')).get(id) } };
  vm.createContext(page);
  for (const f of ['filters.js', 'overlay.js', 'panel.js', 'condget.js']) vm.runInContext(readFileSync(join(PUBLIC, f), 'utf8'), page);
  vm.runInContext(/<script>([\s\S]*?)<\/script>/.exec(readFileSync(join(PUBLIC, 'index.html'), 'utf8'))[1], page);
  await until('the page shows a board', () => byId.get('count')?.textContent);
  return { page, text: (id) => words(byId.get(id)), load: () => page.load() };
}

// T-0324 took the token figure off the board tile (plan-r2.md: "Off the tile: ... tokens"). It stands in the ticket drawer, section Work, as "Tokens spent".
// This opens the first ticket with tokens (by the page's own press, as a person does) and gives the words of the drawer; 'Tokens spent 380' reads as "Tokens spent" and the number.
export async function drawerTokens(page, desk) {
  const key = (await desk.get('/api/board')).body.tickets.find((t) => t.tokensSpent > 0)?.key; if (!key) return { key: null, text: '' };
  await page.page.openTicket(key); await new Promise((r) => setTimeout(r, 60)); return { key, text: words(page.page.document.body) };
}

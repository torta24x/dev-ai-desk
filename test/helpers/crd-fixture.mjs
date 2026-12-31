// Fixture of CRD-T1 to CRD-T10 (T-0324, the card view). No test in here. Every ticket is made up.
// 1. a stand-in DOM: that of test/ticket-text.test.mjs plus focus and blur events and the scroll place a browser loses
// 2. SHAPES: one ticket a shape · 3. EVERY: each key of the field map (plan r2, 4.2) with its own sentinel
// 4. drawer(): the ticket drawer on the stand-in · 5. runPage(): the page's own script, card hunks applied, on a real scratch desk
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { landed, withCardHunks } from './crd-hunks.mjs';

export { landed };
export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const PUBLIC = join(ROOT, 'public');
export const pub = (f) => readFileSync(join(PUBLIC, f), 'utf8');
export const page = () => withCardHunks(pub('index.html'));

// ---- 1. the DOM ----
// Only the calls that plan r2 4.1 allows; any other call is a TypeError here on purpose (no querySelector, classList, layout read).
export function dom() {
  const listeners = {}; const state = { focused: null };
  const own = (n, type) => { const ev = { type, target: n, stopPropagation() {}, preventDefault() {} }; for (const fn of [...(n.own[type] ?? [])]) fn(ev); n['on' + type]?.(ev); };
  const make = (tag) => {
    const n = { tagName: tag.toUpperCase(), children: [], parent: null, dataset: {}, style: {}, className: '', value: '', hidden: false, disabled: false, own: {}, scrollTop: 0,
      // a node put in again starts at the top, as in a browser
      append(...kids) { for (const k of kids) { if (k === '' || k == null) continue; const c = typeof k === 'object' ? k : text(String(k)); if (c.parent) c.parent.children = c.parent.children.filter((x) => x !== c); c.parent = n; if ('scrollTop' in c) c.scrollTop = 0; n.children.push(c); } },
      replaceChildren(...kids) { for (const c of n.children) c.parent = null; n.children = []; n.scrollTop = 0; n.append(...kids); },
      remove() { if (n.parent) n.parent.children = n.parent.children.filter((c) => c !== n); n.parent = null; },
      contains(x) { for (let y = x; y; y = y.parent) if (y === n) return true; return false; },
      addEventListener(type, fn) { (n.own[type] ??= []).push(fn); },
      focus() { if (state.focused === n) return; const was = state.focused; state.focused = n; if (was) own(was, 'blur'); own(n, 'focus'); },
      blur() { if (state.focused === n) state.focused = null; own(n, 'blur'); },
      select() {}, setAttribute(k, v) { n[k] = String(v); }, getAttribute(k) { return n[k] ?? null; },
      get textContent() { return n.children.map((c) => c.textContent).join(''); },
      set textContent(v) { for (const c of n.children) c.parent = null; n.children = []; if (v !== '' && v != null) n.append(String(v)); },
    };
    return n;
  };
  const text = (s) => ({ textContent: s, children: [], parent: null });
  const document = { createElement: make, body: make('body'), addEventListener: (type, fn) => (listeners[type] ??= []).push(fn), get focused() { return state.focused; } };
  const STILL = new Set(['focus', 'blur', 'toggle', 'error', 'mouseenter', 'mouseleave']); // these do not bubble
  const fire = async (target, type, extra = {}) => {
    const ev = { type, target, key: extra.key, stopped: false, stopPropagation() { ev.stopped = true; }, preventDefault() {} };
    if (type === 'focus') state.focused = target; if (type === 'blur' && state.focused === target) state.focused = null;
    for (let x = target; x && !ev.stopped; x = STILL.has(type) ? null : x.parent) { for (const fn of [...(x.own?.[type] ?? [])]) await fn(ev); if (x['on' + type]) await x['on' + type](ev); }
    if (!ev.stopped && !STILL.has(type)) for (const fn of listeners[type] ?? []) await fn(ev);
    await tick();
  };
  return { document, fire };
}
export const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
export const all = (n, pred, out = []) => { assert.ok(n, 'the part to look in is not drawn'); if (pred(n)) out.push(n); for (const c of n.children ?? []) all(c, pred, out); return out; };
export const one = (n, pred) => all(n, pred)[0];
export const cls = (n, c) => String(n?.className ?? '').split(/\s+/).includes(c);
export const byClass = (n, c) => all(n, (x) => cls(x, c));
export const first = (n) => String(n.className ?? '').split(/\s+/)[0];
export const only = (n, c) => { const x = byClass(n, c)[0]; assert.ok(x, `no .${c} drawn`); return x; };
export const byK = (n, k) => all(n, (x) => x.dataset?.k === k);
export const field = (n, key) => one(n, (x) => x.dataset?.field === key);
export const up = (n, pred) => { for (let y = n; y; y = y.parent) if (pred(y)) return y; return null; };
export const plain = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v))); // objects of the vm have another Object
// Presses as a browser sends them.
export const press = async (fire, n) => { for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) await fire(n, type); };
// What a node shows, for "equal output" checks.
export const drawn = (n) => (n.tagName ? { tag: n.tagName, cls: n.className, title: n.title, data: { ...n.dataset }, aria: n['aria-label'] ?? n.ariaLabel, kids: n.children.map(drawn) } : n.textContent);

// ---- 2. the shapes ----
export const NOW = Date.parse('2026-12-29T12:00:00Z'); export const HOUR = 3_600_000;
export const iso = (h) => new Date(NOW - h * HOUR).toISOString();
const ask = (n, over = {}) => ({ n, item: `made-up ask ${n}`, who: 'agent', state: 'next', note: '', ...over });
export const mk = (over = {}, fields = {}) => ({ key: 'T-0901', name: 'Lamp shelf for the test room', status: 'review', priority: 'normal', version: 'R1', category: 'Rooms', feature: 'Shelves', repo: 'lamp-repo',
  agent: 'builder-1', model: 'opus', branch: 'feature/2026-12-20-lamp-shelf', finalBranch: null, duplicateOf: null, ownerWords: 'put a shelf under the lamp\nand keep it level', prompt: 'Build the shelf test first.', acceptance: 'The shelf is level.',
  receivedFrom: 'pat', receivedVia: 'chat', createdAt: iso(80), updatedAt: iso(3), startedAt: null, endedAt: null, claims: [], running: 0,
  history: [{ at: iso(5), who: 'manager', action: 'moved', detail: { from: 'building', to: 'review' } }], fields: { ...fields }, ...over });
export const LONG = `${'A made-up title that goes on about one lamp and one shelf '.repeat(6)}`.slice(0, 277).trimEnd().padEnd(277, 'x') + 'Z';
export const TEXT_BLOCK = 'the made-up lamp has no plug, zzTextBlocker';
export const BLOCK = { what: 'needs a lamp sample', evidence: 'no file in the box', solution: 'send one lamp', word: 'lamp sent' };
export const PNGS = Array.from({ length: 61 }, (_, i) => `/made-up/scratch/lamp-${String(i + 1).padStart(2, '0')}.png`);
export const SHAPES = Object.freeze({
  empty: () => mk({ status: 'inbox', name: 'Bare', version: '', category: '', feature: '', repo: null, agent: null, model: null, branch: null, ownerWords: '', prompt: null, acceptance: null, receivedFrom: null, receivedVia: null, history: [] }),
  blockedSolution: () => mk({}, { blocker: { ...BLOCK } }),
  blockedFix: () => mk({}, { blocker: { what: 'needs a lamp sample', solution: 'send one lamp', fix: 'buy a second lamp', zz: 'zz-sub-of-blocker' } }),
  blockedText: () => mk({ status: 'building' }, { blocker: TEXT_BLOCK }),
  ownerNeeds: () => mk({ status: 'waiting_owner' }, { ownerNeeds: { kind: 'zz-kind', what: 'look at the lamp', word: 'lamp ok', fix: 'press the switch', evidence: 'the lamp log', probedAt: iso(2), odd: 'zz-sub-of-needs' } }),
  question: () => mk({ status: 'waiting_owner' }, { ownerQuestion: 'Which colour for the lamp?' }),
  waitingNoWord: () => mk({ status: 'waiting_owner' }),
  ownerAsk: () => mk({}, { asks: [ask(1), ask(2, { who: 'owner', state: 'next' }), ask(3, { who: 'owner', state: 'done' })], asksRev: 1 }),
  running2: () => mk({ status: 'building', running: 2 }),
  five: () => mk({ status: 'review', running: 12 }, { blocker: { ...BLOCK, word: undefined }, autoMove: { to: 'waiting_owner', reason: 'Proof not recorded', at: iso(1), code: 'x' } }),
  pauseAsked: () => mk({ status: 'building', running: 1 }, { pauseRequested: { by: 'pat', at: iso(1) }, autoMove: { to: 'review', reason: 'Tests not recorded', at: iso(1), code: 'person_hold' }, blocker: { what: 'waits for the pause' } }),
  paused: () => mk({ status: 'paused' }, { pauseFile: 'data/pause/T-0901.md' }),
  doneBlocked: () => mk({ status: 'done', endedAt: iso(1) }, { blocker: { ...BLOCK }, whatIDid: 'Put the shelf up.', deployed: 'on the test desk' }),
  repeat: () => mk({ status: 'duplicate', duplicateOf: 'T-0900' }, { blocker: 'an old stop' }),
  backlog: () => mk({ status: 'backlog' }),
  noBranch: () => mk({ branch: null }),
  branchWords: () => mk({ branch: 'on main, no branch yet' }),
  branchInFields: () => mk({ branch: null }, { branch: 'work/2026-12-21-only-in-fields' }),
  shadow: () => mk({ branch: 'feature/2026-12-20-col-branch', agent: 'col-agent', receivedVia: 'col-via' }, { branch: 'zz-field-branch', agent: 'zz-field-agent', receivedVia: 'zz-field-via' }),
  longTitle: () => mk({ name: LONG }),
  loopList: () => mk({ status: 'building' }, { promptLoop: [{ round: 1, from: 'plan', to: 'check', verdict: 'revise', note: 'first made-up note' }, { round: 2, from: 'check', to: 'build', verdict: 'ready', note: 'newest made-up note' }] }),
  loopText: () => mk({ status: 'building' }, { promptLoop: 'round 3 went to build\nsecond made-up line' }),
  every: () => every(),
  unknown: () => mk({}, { zzTest: 'zz-unknown-text', zzObj: { a: { b: 'zz-unknown-deep' } } }),
  pictures: () => mk({ status: 'done' }, { liveShots: [...PNGS], screenshots: ['data:image/png;base64,iVBORw0KGgo='], shots: ['pictures of/lamp relative.png'] }),
});

// ---- 3. every key of the map, one sentinel each ----
// [where, key, category, value, what must be readable]. where: top = ticket column, fields = fields.<key>.
const T = (key, cat, value = `zz-top-${key}_`, seen = value) => ['top', key, cat, value, seen];
const F = (key, cat, value = `zz-f-${key}_`, seen = value) => ['fields', key, cat, value, seen];
const local = (x) => new Date(x).toLocaleString();
export const EVERY = [
  F('blocker', 'needs', { what: 'zz-f-blocker' }, 'zz-f-blocker'), F('ownerNeeds', 'needs', { what: 'zz-f-ownerNeeds' }, 'zz-f-ownerNeeds'), F('ownerQuestion', 'needs'), F('openQuestion', 'needs'), F('question', 'needs'),
  T('status', 'status', 'building', 'Building'), T('priority', 'status'), T('duplicateOf', 'status', 'T-9001'), T('startedAt', 'status', iso(70), local(iso(70))), T('endedAt', 'status', iso(20), local(iso(20))), T('updatedAt', 'status', iso(3), local(iso(3))), T('running', 'status', 7, '7 running'),
  F('pauseRequested', 'status', { by: 'zz-f-pauseBy', at: iso(9) }, 'zz-f-pauseBy'), F('pauseFile', 'status'), F('autoMove', 'status', { to: 'review', reason: 'zz-f-autoMove', at: iso(4), code: 'x' }, 'zz-f-autoMove'), F('eta', 'status'),
  F('sensitive', 'status', true, 'second checker'), ...['state', 'hold', 'waitsFor', 'waitingOn', 'dependsOn', 'deployed', 'live', 'mergeSha', 'mergedSha', 'mergedPR'].map((k) => F(k, 'status')),
  T('key', 'what', 'T-0901'), T('name', 'what'), T('ownerWords', 'what'), T('version', 'what'), T('category', 'what'), T('feature', 'what'), T('prompt', 'what'), T('acceptance', 'what'),
  ...['summary', 'goal', 'objective', 'branchDescription', 'scope', 'taskType', 'relatedTo'].map((k) => F(k, 'what')), F('asks', 'what', [ask(1, { item: 'zz-f-asks' })], 'zz-f-asks'), F('promptFrom', 'what', { agent: 'zz-f-promptFrom', by: 'auto' }, 'zz-f-promptFrom'),
  ...['whatIDid', 'result', 'tryLink', 'url', 'artifact', 'checks', 'tests', 'testOutput', 'review', 'handoff'].map((k) => F(k, 'result')),
  // Delta 2026-12-29 (T-0391): the 3 keys of the test loop, under Result. The sentinels add up (one line, one y row with its picture, a verdict that says matched), so the drawer draws them.
  F('expectedSheet', 'result', [{ n: 1, expected: 'zz-f-expectedSheet' }], 'zz-f-expectedSheet'),
  F('testRuns', 'result', [{ round: 1, item: 1, sheetRev: 1, expected: 'zz-f-expectedSheet', actual: 'zz-f-testRuns', match: 'y', shot: '/made-up/scratch/zz-run-1.png', by: 'agent1', at: iso(2) }], 'zz-f-testRuns'),
  F('testVerdict', 'result', { state: 'matched', round: 1, matched: 1, of: 1, sheetRev: 1, stuck: false, cleared: 1, open: 2, at: iso(2) }, 'Testing successful'), ...['screenshots', 'liveShots', 'screenshotFiles', 'shots', 'designShots', 'beforeAfter'].map((k) => F(k, 'result', [`zz-f-${k}_`], `zz-f-${k}_`)),
  T('repo', 'work'), T('agent', 'work'), T('model', 'work'), T('branch', 'work'), T('finalBranch', 'work'), T('claims', 'work', ['zz-top-claims'], 'zz-top-claims'), T('tokensSpent', 'work', 4321, /4[,.]?321|4\.3k|4k/),
  ...['pr', 'prLink', 'worktree', 'base', 'sha', 'team', 'parent', 'related', 'machine', 'account', 'tokens', 'retries', 'commits', 'snippet'].map((k) => F(k, 'work')),
  T('receivedFrom', 'history'), T('receivedVia', 'history'), T('createdAt', 'history', iso(80), local(iso(80))), T('createdBy', 'history'), T('history', 'history', [{ at: iso(6), who: 'zz-top-history', action: 'moved', detail: { from: 'ready', to: 'building' } }], 'zz-top-history'),
  F('lastPauseFile', 'history'), F('promptLoop', 'history', [{ round: 1, from: 'plan', to: 'check', verdict: 'zz-loop-old', note: 'n1' }, { round: 2, from: 'check', to: 'build', verdict: 'zz-loop-new', note: 'n2' }], 'zz-loop-old'), F('note', 'history'),
  ...['reviewR2', 'sweep2', 'round4', 'progress1', 'ownerRulingA', 'ownerWords1b', 'decision7'].map((k) => F(k, 'history')),
];
export const SHADOW = ['branch', 'agent', 'receivedVia', 'model', 'repo', 'duplicateOf', 'prompt'];
export function every() {
  const t = { fields: {} }; for (const [where, key, , value] of EVERY) (where === 'top' ? t : t.fields)[key] = value;
  return plain(t);
}
// What main (bc500e6) draws of fields and columns in the drawer. A guest gets these and no more (plan r2, section 7).
export const GUEST_NEW = ['ownerNeeds', 'ownerQuestion', 'openQuestion', 'question', 'state', 'hold', 'waitsFor', 'waitingOn', 'dependsOn', 'deployed', 'live', 'mergeSha', 'mergedSha', 'mergedPR',
  'goal', 'objective', 'branchDescription', 'scope', 'whatIDid', 'result', 'tryLink', 'url', 'tests', 'handoff', 'liveShots', 'screenshotFiles', 'shots', 'designShots', 'beforeAfter',
  'expectedSheet', 'testRuns', 'testVerdict', 'prLink', 'worktree', 'base', 'sha', 'team', 'parent', 'related', 'note', 'reviewR2', 'sweep2', 'round4', 'progress1', 'ownerRulingA', 'ownerWords1b', 'decision7'];

// ---- 4. panel.js and the drawer ----
export function panelJs(extra = {}) {
  const { document, fire } = dom(); const box = { document, confirm: () => false, setTimeout, clearTimeout, ...extra };
  for (const f of ['overlay.js', 'panel.js']) vm.runInNewContext(pub(f), box);
  return { P: box.DeskPanel, document, fire, overlay: box.DeskOverlay };
}
// The exports of step A1. A test that needs one says so by name, so a red never reads "x is not a function".
export function need(P, ...names) { for (const n of names) assert.ok(P[n] !== undefined, `no export: DeskPanel.${n}`); return P; }
export const MOVES = { inbox: ['ready'], ready: ['building', 'inbox'], building: ['review', 'ready', 'paused'], paused: ['building', 'ready'], review: ['building', 'waiting_owner'], waiting_owner: ['done', 'building'], done: [], duplicate: [], backlog: [] };
export const refused = (message, code = 'bad_value') => Object.assign(new Error(message), { code, reason: message });
// answers: 'METHOD /path' -> a value, an Error, or (body) => value or promise. on = the probe of the picture route.
export function drawer({ guest = false, readOnly = false, owner = true, answers = {}, confirm = () => false, live = () => null, on = false, showInGraph = null } = {}) {
  const { P, document, fire, overlay } = panelJs(); const calls = [], opened = [], closed = [], changed = [], shown = []; const h = { last: null };
  const api = async (method, path, body) => {
    calls.push([method, path, plain(body ?? null)]); const a = answers[`${method} ${path}`] ?? (/\/shot$/.test(path) ? { on, total: 60 } : undefined);
    const v = typeof a === 'function' ? await a(plain(body)) : await a; if (v instanceof Error) throw v; if (v !== undefined) return plain(v);
    const { fields, ...rest } = plain(body ?? {}); delete rest.asksBase; const t = { ...h.last, ...rest, fields: { ...h.last?.fields, ...fields } }; if (rest.to) t.status = rest.to; delete t.to; return plain(t);
  };
  const p = P.create({ document, api, moves: MOVES, isOwner: () => owner, readOnly: () => readOnly, guest: () => guest, live, confirm: (q) => confirm(q), onChange: (t) => changed.push(t.key), requestPause: () => {},
    ...(showInGraph ? { showInGraph: (k) => shown.push(k) } : {}), onOpen: (key) => opened.push(key), onClose: () => closed.push(1) });
  document.body.append(p.el);
  Object.assign(h, { p, P, el: p.el, document, fire, overlay, calls, opened, closed, changed, shown, answers,
    open: async (t) => { h.last = t; const r = await p.open(plain(t)); await tick(); return r; },
    body: () => one(p.el, (n) => cls(n, 'pbody')), cats: () => [...h.body().children], cat: (id) => h.cats().find((c) => c.dataset?.cat === id), sec: (id) => { const c = h.cat(id); assert.ok(c, `no section "${id}" in the drawer`); return c; },
    fold: (id) => one(p.el, (n) => n.tagName === 'DETAILS' && n.dataset?.fold === id), isOpen: () => cls(p.el, 'open'),
    edit: async (key, v) => { await fire(one(field(p.el, key), (n) => n.dataset?.role === 'value'), 'click'); const i = one(field(p.el, key), (n) => n.tagName === 'INPUT'); assert.ok(i, `no input for ${key}`); if (v !== undefined) i.value = v; return i; },
    gets: () => calls.filter(([m, path]) => m === 'GET' && !/\/shot/.test(path)).map(([, path]) => path) });
  return h;
}

// ---- 5. the page ----
export const CONFIG = { users: ['owner1', 'agent1', 'guest1'], owners: ['owner1'], agents: ['agent1'], maxBuilding: 8, similarAt: 0.5, models: {} };
// The plain node of page.test.mjs and bmv-t16: textContent is what was set, not what the children say. The page and those tests read it so.
export function flat(tag) {
  const own = { tag, value: '', options: [], open: false, textContent: '', kids: [], dataset: {}, style: {}, className: '',
    replaceChildren(...k) { own.kids.splice(0, own.kids.length, ...k); if (tag === 'select') { own.options = k; own.value = k[0]?.value ?? ''; } }, append(...k) { own.kids.push(...k); } };
  own.children = own.kids; return new Proxy(own, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => ((t[k] = v), true) });
}
export const walk = (n, pred, out = []) => { if (n && typeof n === 'object') { if (pred(n)) out.push(n); for (const k of n.kids ?? []) walk(k, pred, out); } return out; };
export const flatText = (n) => (typeof n !== 'object' ? String(n) : (n.textContent || '') + (n.kids ?? []).map(flatText).join(''));
// answer(method, path) -> a Response, a throw (a dropped network) or undefined = the real desk
export async function runPage(t, store, { board = (b) => b, answer = async () => undefined } = {}) {
  const { createDeskServer } = await import('../../src/server.mjs'); const server = createDeskServer(store);
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${server.address().port}`; const byId = new Map(); const sent = [];
  const ctx = { location: { href: '/' }, console, setInterval: () => 0, setTimeout, clearTimeout, localStorage: { getItem: (k) => (k === 'desk-user' ? 'owner1' : null), setItem: () => {} },
    fetch: async (path, o = {}) => { sent.push([o.method ?? 'GET', path]); const own = await answer(o.method ?? 'GET', path); if (own) return own; const r = await fetch(base + path, o); if (path !== '/api/board' || !r.ok) return r; return new Response(JSON.stringify(board(await r.json())), { status: 200, headers: { 'content-type': 'application/json' } }); },
    document: { createElement: (tag) => flat(tag), body: flat('body'), addEventListener: () => {}, getElementById: (id) => byId.get(id) ?? byId.set(id, flat(id === 'me' ? 'select' : 'div')).get(id) } };
  vm.createContext(ctx); for (const f of ['filters.js', 'overlay.js', 'panel.js', 'condget.js']) vm.runInContext(pub(f), ctx);
  vm.runInContext(/<script>([\s\S]*?)<\/script>/.exec(page())[1], ctx);
  for (let i = 0; !byId.get('count')?.textContent; i++) { if (i === 150) throw new Error('no board on the page'); await tick(20); }
  return { page: ctx, byId, sent, cards: () => walk(byId.get('board'), (n) => cls(n, 'card')) };
}

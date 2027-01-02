// BAB-T4 [sev:medium] Dev Desk T-0240: each list marks its branch names, and nothing else of the list changes.
// Owner words (2026-12-24, verbatim): "every feature branch should have a description ... available even when hover on the feature branch"
// BAB-T4 §1 ticket panel, Branch and Final branch. §2 CI list. §3 CI run head. §4 Deploy marker. §5 Deploy panel, "Now here".
// BAB-T4 §6 Latest sessions table. §7 agent panel of Activity. §8 chat title, with the about of its row.
// Each: the exact attributes; the words as before; a click still opens, edits or selects; no branch or prose: no mark.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { browserPage } from './helpers/bab-dom.mjs';
import { emptyState, setItem, pipelineView } from '../src/pipeline.mjs';

const read = (f) => readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8'); const settle = () => new Promise((r) => setTimeout(r, 5));
const A = 'feature/2026-12-20-harbour-ledger-lists-every-ship-t0901', B = 'work/lamps'; const marks = (n) => n.querySelectorAll('[data-branch]'); const names = (n) => marks(n).map((x) => x.dataset.branch);
const it = (name, fn) => test(`BAB-T4 ${name}`, fn);

// ---- 1 ----
const TICKET = (more = {}) => ({ key: 'T-0901', name: 'Harbour ledger', status: 'building', priority: 'normal', version: 'R1', category: 'Feature', feature: 'Harbour', repo: 'alpha', agent: 'agent1', model: 'opus', branch: A, finalBranch: null, ownerWords: 'made up', prompt: '', acceptance: '', fields: {}, claims: [], history: [], ...more });
const namesIn = (asked = []) => (v) => { asked.push(v); return /[(]/.test(v) ? [] : v.split(/[\s,+]+/).filter((x) => x.includes('/') || x === 'dev'); };
function panelRig({ owner = false, option = { branchNames: namesIn() } } = {}) {
  const p = browserPage(); const box = { document: p.doc, confirm: () => false }; for (const f of ['overlay.js', 'panel.js']) vm.runInNewContext(read(f), box); const calls = [];
  const panel = box.DeskPanel.create({ document: p.doc, api: async (m, path, body) => { calls.push([m, path, JSON.parse(JSON.stringify(body ?? null))]); return TICKET(body); }, moves: {}, isOwner: () => owner, ...option }); p.body.append(panel.el);
  return { ...p, panel, calls, value: (key) => panel.el.querySelector(`[data-field="${key}"]`).querySelector('.value') };
}
it('§1 one name: a mark inside the value, the button is the row, its title and its words stay', async () => {
  const g = panelRig(); await g.panel.open(TICKET({ finalBranch: B })); const v = g.value('branch'), f = g.value('finalBranch'); assert.deepEqual([names(v), v.textContent, v.tagName, v.title, v.getAttribute('data-branch-row'), v.hasAttribute('tabindex')], [[A], A, 'BUTTON', 'Click to edit', '', false]); assert.equal(marks(v)[0].tagName, 'SPAN'); assert.equal(marks(v)[0].textContent, A);
  assert.deepEqual([names(f), f.textContent, f.tagName, f.title, f.getAttribute('data-branch-row'), f.getAttribute('tabindex')], [[B], B, 'SPAN', 'Only an owner records this', '', '0'], 'not allowed to edit: no button, so a tab stop'); assert.equal(g.panel.el.querySelectorAll('[data-branch]').length, 2, 'no other field is marked');
});
it('§1 an owner has a button for the final branch, with no extra tab stop', async () => { const g = panelRig({ owner: true }); await g.panel.open(TICKET({ finalBranch: B })); const f = g.value('finalBranch'); assert.deepEqual([names(f), f.tagName, f.hasAttribute('tabindex')], [[B], 'BUTTON', false]); });
it('§1 several names: one mark for each, every sign between them stays', async () => {
  const g = panelRig(); for (const [text, want] of [[`${A}, ${B} + dev`, [A, B, 'dev']], ['work/a,  work/a-long+work/a', ['work/a', 'work/a-long', 'work/a']], [` ${B} `, [B]]]) { await g.panel.open(TICKET({ key: `T-${text.length}`, branch: text })); const v = g.value('branch'); assert.equal(v.textContent, text); assert.deepEqual(names(v), want); assert.deepEqual(marks(v).map((m) => m.textContent), want); }
});
it('§1 prose, nothing and a page with no option: as today, no mark', async () => {
  const g = panelRig(); for (const [branch, text] of [['none (install, no repo)', 'none (install, no repo)'], [null, '+ Branch'], ['', '+ Branch'], ['lamps', 'lamps']]) { await g.panel.open(TICKET({ key: `T-${text.length}${branch === ''}`, branch })); const v = g.value('branch'); assert.deepEqual([names(v), v.textContent, v.hasAttribute('data-branch-row')], [[], text, false], String(branch)); }
  const old = panelRig({ option: {} }); await old.panel.open(TICKET()); assert.deepEqual([names(old.value('branch')), old.value('branch').textContent], [[], A]);
  // Re-pinned 2026-12-29 (T-0324): the word on an empty branch is "+ Branch", was "Add" (owner 29 Dec: less text, and each part has its name). The earlier ask, an empty field is filled where it stands, is held here: press, type, save.
  const e = panelRig(); await e.panel.open(TICKET({ branch: null })); await e.doc.fire(e.value('branch'), 'click'); const input = e.panel.el.querySelector('[data-field="branch"]').querySelector('input'); assert.ok(input, 'the edit is open'); assert.equal(input.value, ''); input.value = B; await e.doc.fire(input, 'keydown', { key: 'Enter' }); await settle(); assert.deepEqual(e.calls, [['PATCH', '/api/tickets/T-0901', { branch: B }]]); assert.deepEqual(names(e.value('branch')), [B]);
});
it('§1 the option is asked on each drawing, with the text; and a click on the mark edits the whole field', async () => {
  const asked = []; let on = false; const real = namesIn(asked); const g = panelRig({ option: { branchNames: (v) => (on ? real(v) : []) } }); await g.panel.open(TICKET({ branch: `${A}, ${B}` })); assert.deepEqual(names(g.value('branch')), []); on = true; await g.panel.open(TICKET({ branch: `${A}, ${B}` })); assert.deepEqual(names(g.value('branch')), [A, B]); assert.ok(asked.length > 0 && asked.every((x) => typeof x === 'string'));
  await g.doc.fire(marks(g.value('branch'))[1], 'click'); const input = g.panel.el.querySelector('[data-field="branch"]').querySelector('input'); assert.ok(input, 'the edit is open'); assert.equal(input.value, `${A}, ${B}`); input.value = B; await g.doc.fire(input, 'keydown', { key: 'Enter' }); await settle(); assert.deepEqual(g.calls, [['PATCH', '/api/tickets/T-0901', { branch: B }]]); assert.deepEqual(names(g.value('branch')), [B]);
});

// ---- 2, 3 ----
const { createCi } = await import('../public/ci.js'); const NOW = Date.parse('2026-12-24T08:00:00Z'); const ago = (s) => new Date(NOW - s * 1000).toISOString();
const run = (n, branch, more = {}) => ({ id: `replay-20261224-07000${n}`, source: 'qserver', kind: 'replay', name: 'ci:replay', repo: 'alpha', branch, sha: '0123456789abcdef0123456789abcdef01234567', starter: { via: 'cron' }, state: 'passed', startedAt: ago(600), endedAt: ago(60), seconds: 540, approx: false, note: null, stamps: null, stages: [], jobs: [], ...more });
async function ciRig(runs) {
  const p = browserPage(); const timers = []; const api = async (path) => { const id = /^\/api\/ci\/runs\/([^/?]+)$/.exec(path)?.[1]; return { status: 200, etag: null, body: id ? runs.find((r) => r.id === id) : { at: ago(0), load: [1, 1, 1], threads: 24, loadLimit: 18, running: 0, queued: 0, runs } }; };
  const el = p.el('div'); p.body.append(el); const location = { hash: '' }; const had = globalThis.document; globalThis.document = p.doc; const ci = createCi({ document: p.doc, api, now: () => NOW, schedule: (fn, ms) => { timers.push({ fn, ms }); return () => {}; }, storage: { getItem: () => null, setItem() {} }, location, user: () => 'owner1' }); ci.render(el); globalThis.document = had; return { ...p, ci, el, location, done: () => ci.destroy() };
}
it('§2 CI list: the name carries its mark, the row its own, no new tab stop, a click on the name opens the run', async () => {
  const g = await ciRig([run(1, A), run(2, null), run(3, 'dev')]); g.ci.show({}); await settle(); const rows = g.el.querySelectorAll('tr.cirow'); assert.equal(rows.length, 3); const [one, none] = rows; const s = one.querySelector('.cibranch');
  assert.deepEqual([names(one), s.dataset.branch, s.textContent, s.hasAttribute('tabindex'), one.getAttribute('data-branch-row'), one.getAttribute('tabindex'), one.dataset.run], [[A], A, A, false, '', '0', 'replay-20261224-070001']); assert.equal(one.querySelector('code').title, '0123456789abcdef0123456789abcdef01234567', 'the title of the sha stays');
  assert.deepEqual([names(none), none.querySelector('.cibranch').textContent], [[], ''], 'a run with no branch'); assert.deepEqual(names(rows[2]), ['dev']); assert.deepEqual([s.dataset.branchRepo, none.querySelector('.cibranch').hasAttribute('data-branch-repo')], [run(1, A).repo, false], 'and its project'); await g.doc.fire(s, 'click'); await settle(); assert.match(g.location.hash, /replay-20261224-070001/); g.done();
});
it('§3 CI run head: the name has its mark and a tab stop; no branch, no mark', async () => {
  for (const [branch, want, tab] of [[A, [A], '0'], [null, [], null]]) { const g = await ciRig([run(1, branch)]); g.ci.show({ id: 'replay-20261224-070001' }); await settle(); const s = g.el.querySelector('.cirunhead').querySelector('.cibranch'); assert.deepEqual([names(g.el.querySelector('.cirunhead')), s.textContent, s.getAttribute('tabindex')], [want, branch ?? '', tab]); assert.equal(s.getAttribute('data-branch-repo'), branch ? run(1, A).repo : null); g.done(); }
});

// ---- 4, 5 ----
const page45 = browserPage(); { const box = { document: page45.doc, setTimeout, clearTimeout, setInterval, clearInterval, console, URL }; vm.createContext(box); for (const f of ['overlay.js', 'deploy.js']) vm.runInContext(read(f), box); page45.D = box.DeskDeploy; }
async function deployRig() {
  let s = emptyState(); for (const r of [{ item: 'Harbour set', chunk: 'one', node: 'gate', state: 'running', branch: A, sha: '94dd27350' }, { item: 'Lamps', chunk: 'two', node: 'gate', state: 'running', branch: B }, { item: 'Cranes', chunk: 'three', node: 'gate', state: 'red', sha: '0123abcd' }, { item: 'Quay', chunk: 'four', node: 'ci', state: 'red' }]) s = setItem(s, r, '2026-12-24T07:00:00Z');
  const seg = page45.D.mount({ document: page45.doc, api: async () => pipelineView(s), openTicket() {}, schedule: () => () => {}, now: () => NOW }); page45.body.append(seg.el); await seg.load(); return { seg, marker: (item) => seg.el.querySelector(`[data-item="${item}"]`), done: () => { seg.destroy(); seg.el.remove(); } };
}
it('§4 Deploy marker: its branch, and the lines of its title as facts; the title stays; an item with no branch has neither', async () => {
  const g = await deployRig(); const m = g.marker('Harbour set'), title = m.querySelector('title').textContent; assert.deepEqual([m.dataset.branch, m.dataset.branchFacts], [A, title]); assert.deepEqual(title.split('\n').slice(-2), [`branch ${A}`, 'sha 94dd27350']); assert.match(title, /^Harbour set \(one\)\nrunning for /);
  const none = g.marker('Cranes'); assert.deepEqual([none.hasAttribute('data-branch'), none.hasAttribute('data-branch-facts')], [false, false]); assert.match(none.querySelector('title').textContent, /sha 0123abcd$/); assert.deepEqual([m.dataset.item, m.dataset.at, m.getAttribute('tabindex'), m.getAttribute('role')], ['Harbour set', 'gate', '0', 'button']);
  await page45.doc.fire(m.querySelector('text'), 'click'); assert.equal(g.seg.focused(), 'gate', 'a click still selects'); assert.ok(m.classList.contains('hl')); g.done();
});
it('§5 "Now here": the branch is a mark with a tab stop, the sha is text beside it', async () => {
  const g = await deployRig(); await page45.doc.fire(g.marker('Harbour set'), 'click'); const lines = g.seg.el.querySelector('.ditems').querySelectorAll('.dpath'); const got = lines.map((d) => [d.textContent, names(d), marks(d).map((x) => [x.tagName, x.textContent, x.getAttribute('tabindex')])]).sort();
  assert.deepEqual(got, [['0123abcd', [], []], [`${A} @ 94dd27350`, [A], [['SPAN', A, '0']]], [B, [B], [['SPAN', B, '0']]]]); g.done();
});

// ---- 6 ----
function boardScript() { // the page's own script, with a board that never answers
  const p = browserPage(); const byId = new Map(); const byIdOf = (id) => byId.get(id) ?? byId.set(id, (id === 'me' ? p.el('label', {}).appendChild(p.el('select', { id })) /* T-0449: its label is hidden for a sole person */ : p.el('div', { id }))).get(id); const page = { document: p.doc, location: { href: '/' }, console, setInterval: () => 0, setTimeout: () => 0, clearTimeout() {}, clearInterval() {}, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, fetch: () => new Promise(() => {}) };
  Object.defineProperty(p.doc, 'getElementById', { value: byIdOf }); vm.createContext(page); for (const f of ['filters.js', 'overlay.js', 'panel.js', 'condget.js']) vm.runInContext(read(f), page); vm.runInContext(/<script>([\s\S]*?)<\/script>/.exec(read('index.html'))[1], page); return { ...p, page };
}
it('§6 Latest sessions: the Branch cell holds a mark with a tab stop; a session with no branch has an empty cell', () => {
  const g = boardScript(); const s = (branch) => ({ repo: 'alpha', branch, running: true, tokens: { 'claude-opus-5': 1 }, subagents: 0, lastAt: ago(60), total: 10 }); const view = g.page.sessionsView({ sessions: [s(A), s(null), s('dev')], summary: { agentsRunning: 1, sessions: 3, total: 30, cacheRead: 0, byRepo: { alpha: 30 }, byModel: {} } });
  const holder = g.el('div', {}, ...view); const rows = holder.querySelectorAll('table.act tr').slice(1).map((r) => [...r.children]); assert.equal(rows.length, 3); const cell = rows.map((r) => r[2]); assert.deepEqual(cell.map((c) => [c.tagName, c.textContent, names(c)]), [['TD', A, [A]], ['TD', '', []], ['TD', 'dev', ['dev']]]); const m = marks(cell[0])[0]; assert.deepEqual([m.tagName, m.getAttribute('tabindex')], ['SPAN', '0']); assert.equal(marks(holder).length, 2); assert.deepEqual(rows[0].map((c) => c.textContent).slice(1, 5), ['alpha', A, 'opus-5', '1'], 'the other cells'); assert.equal(m.dataset.branchRepo, 'alpha'); const other = g.el('div', {}, ...g.page.sessionsView({ sessions: [{ ...s(A), repo: 't-0043', project: 'dev-desk' }], summary: { agentsRunning: 1, sessions: 1, total: 1, cacheRead: 0, byRepo: {}, byModel: {} } })); assert.equal(marks(other)[0].dataset.branchRepo, 'dev-desk', 'the project of a worktree, not the name of its folder');
});

// ---- 7 ----
const { createActivity } = await import('../public/activity.js');
async function agentPanel(more) {
  const p = browserPage(); const row = { id: 'P1', kind: 'lead', name: 'P1 lead', model: 'claude-opus-5-5', colour: 'green', state: 'active' }; const graph = { nodes: [{ id: 'ask:P', kind: 'ask', label: 'asked' }, { id: 'L-P1', agentId: 'P1', label: 'P1 lead', ...row, id: 'L-P1' }, { id: 'next:P', kind: 'next', label: 'running' }], edges: [{ from: 'ask:P', to: 'L-P1' }, { from: 'L-P1', to: 'next:P' }], summary: {} };
  const api = async (path) => (/^\/api\/flow(\?|$)/.test(path) ? graph : path.startsWith('/api/flow/agents/') ? { ...row, prompt: 'x', files: [], tokens: {}, ticket: 'T-0901', cwd: '/made/up', ...more } : path.startsWith('/api/flow/agents') ? [row] : path.startsWith('/api/flow/tasks') ? [] : { byModel: {}, bySource: {}, total: 0, cacheRead: 0, agents: 0, sessions: 0 }); const host = p.el('div'), el = p.el('div'); p.body.append(host, el);
  const a = createActivity({ document: p.doc, api, openPanel: async (x) => { host.append(x); return true; }, overlay: null, schedule: () => () => {}, now: () => NOW }); await a.render(el); await p.doc.fire(el.querySelector('[data-agent-row="P1"]'), 'click'); await settle(); a.destroy(); const grid = host.querySelector('.apanel').querySelector('.agrid'); return { grid, of: (k) => grid.querySelectorAll('.fkv').find((x) => x.querySelector('span').textContent === k).querySelector('b') };
}
it('§7 agent panel: only the value of Branch is marked, with a tab stop; no branch, no mark', async () => {
  const g = await agentPanel({ branch: A }); const b = g.of('Branch'); assert.deepEqual([names(g.grid), b.dataset.branch, b.textContent, b.getAttribute('tabindex')], [[A], A, A, '0']); for (const k of ['Model', 'Ticket', 'Folder']) assert.equal(g.of(k).hasAttribute('tabindex'), false, k); assert.deepEqual([g.of('Ticket').textContent, g.of('Folder').textContent], ['T-0901', '/made/up']); assert.equal(b.hasAttribute('data-branch-repo'), false, 'no project known'); assert.equal((await agentPanel({ branch: A, repo: 'alpha' })).of('Branch').dataset.branchRepo, 'alpha');
  for (const branch of [null, '', undefined]) { const n = await agentPanel({ branch }); assert.deepEqual([names(n.grid), n.of('Branch').textContent, n.of('Branch').hasAttribute('tabindex')], [[], '', false], String(branch)); }
});

// ---- 8 ----
const { mountChat } = await import('../public/chat.js');
async function chatRig({ branch = A, about, session = null } = {}) {
  const p = browserPage(); const row = { id: '1'.repeat(16), branch, ticket: 'T-0901', ...(about === undefined ? {} : { about }) }; const timers = []; const win = { localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, setTimeout: (fn) => { const x = { fn, live: true }; timers.push(x); return x; }, clearTimeout: (x) => { if (x) x.live = false; }, navigator: {} };
  const list = () => (session ? [{ ref: '1'.repeat(16), state: 'idle', at: 1, tied: true, picked: false, ...session }] : []);
  const api = async (method, path) => (path.startsWith('/api/chat/rows') ? { session: list()[0] ?? null, reset: false, before: '1:0', after: '1:1', more: false, rows: [], sends: [] } : path.startsWith('/api/chat/history') ? { count: 0, more: false, items: [] } : { on: true, send: 'on', proof: { ok: true, claude: '2' }, pollMs: 1500, viewer: { who: 'owner1', owner: true, passcode: false, maxChars: 100 }, row: { id: row.id, branch, ticket: 'T-0901' }, mode: session ? 'one' : 'none', sessions: list() });
  const chat = mountChat({ document: p.doc, api, board: async () => ({ chat: { on: true, send: true } }), win, visible: () => true }); await chat.prime(); const slot = p.el('div'); p.body.append(slot); assert.notEqual(chat.side(row, slot), false); await settle(); const title = slot.querySelector('[data-testid="chat-title"]'); assert.ok(title, 'the chat has a title');
  return { ...p, title, chat, tick: async () => { for (const x of timers.filter((q) => q.live)) { x.live = false; x.fn(); } await settle(); }, name: (s) => { session = s; }, again: async (r) => { chat.side({ ...row, ...r }, slot); await settle(); } };
}
it('§8 chat title: a mark with a tab stop only while it is the branch', async () => {
  const g = await chatRig(); assert.deepEqual([g.title.textContent, g.title.dataset.branch, g.title.getAttribute('tabindex'), g.title.title], [A, A, '0', A]);
  const named = await chatRig({ session: { name: 'harbour session' } }); assert.deepEqual([named.title.textContent, named.title.hasAttribute('data-branch'), named.title.hasAttribute('tabindex')], ['harbour session', false, false]); const none = await chatRig({ branch: '' }); assert.deepEqual([none.title.textContent, none.title.hasAttribute('data-branch')], ['Chat', false]);
  const same = await chatRig({ session: { name: '', title: '' } }); assert.equal(same.title.dataset.branch, A, 'a session with no name: the title is the branch');
});
it('§8 the title goes from branch to session name: the mark goes with it', async (t) => {
  const real = Date.now; let later = 0; Date.now = () => real() + later; t.after(() => { Date.now = real; }); const g = await chatRig(); assert.equal(g.title.dataset.branch, A); g.name({ name: 'harbour session', title: 'Harbour talk' }); for (let i = 0; i < 6 && g.title.textContent === A; i++) { later += 6000; /* with no session the chat asks for the list each 5 s */ await g.tick(); } if (g.title.textContent === A) return assert.fail('the rig did not bring the session name'); assert.deepEqual([g.title.hasAttribute('data-branch'), g.title.hasAttribute('tabindex')], [false, false]);
});
it('§8 the card of the title shows the about of the row, not what the board says', async (t) => {
  const M = await import('../public/branch-about.js'); const had = globalThis.DeskBoard; globalThis.DeskBoard = { ...had, markAbout: M.markAbout }; t.after(() => { globalThis.DeskBoard = had; }); const card = async (about) => { const g = await chatRig({ about }); const c = M.mountBranchAbout({ document: g.doc, win: g.win, tickets: () => [{ key: 'T-0901', branch: A, status: 'building', fields: { branchDescription: 'From the board.' } }], guest: () => false, pointAt: g.pointAt }); g.focus(g.title); const box = g.doc.querySelector('.bacard'); assert.ok(box && !box.hidden, 'the card is open'); const text = box.querySelector('.bacarda')?.textContent; c.close(); return text; };
  assert.equal(await card({ text: 'From the row.', missing: null }), 'From the row.'); assert.equal(await card(undefined), 'From the board.', 'a row with no about (an older server): the rule');
});
it('§8 a row that loses its about: its old text goes, the board decides again', async (t) => {
  const M = await import('../public/branch-about.js'); const had = globalThis.DeskBoard; globalThis.DeskBoard = { ...had, markAbout: M.markAbout }; t.after(() => { globalThis.DeskBoard = had; }); const g = await chatRig({ about: { text: 'From the row.', missing: null } }); const c = M.mountBranchAbout({ document: g.doc, win: g.win, tickets: () => [{ key: 'T-0901', branch: A, status: 'building', fields: { branchDescription: 'From the board.' } }], pointAt: g.pointAt }); t.after(() => c.close());
  const says = () => { g.focus(g.title); const x = g.doc.querySelector('.bacard')?.querySelector('.bacarda')?.textContent; g.focus(g.body); return x; }; assert.equal(says(), 'From the row.'); await g.again({ about: undefined }); assert.equal(says(), 'From the board.'); await g.again({ about: { text: 'Another row text.', missing: null } }); assert.equal(says(), 'Another row text.');
});

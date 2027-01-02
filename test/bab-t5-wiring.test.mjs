// BAB-T5 [sev:medium] Dev Desk T-0240: the page and the server hold the card together.
// Owner words (2026-12-24, verbatim): "every feature branch should have a description ... available even when hover on the feature branch"
// BAB-T5 §1 (now) the panel asks for the names late, DeskBoard.card says who is a guest, and no address of the card is in the page while the server does not serve it.
// BAB-T5 §3 the names of the base branches of the config reach the page.
// BAB-T5 §2 (waits for T-0235) both files are served; index.html has the link and one module script of its own, which gives DeskBoard branchNames (panel) and markAbout (chat); nothing new in the tabs block.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import * as S from '../src/branch-stages.mjs';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';
import { browserPage } from './helpers/bab-dom.mjs';

const read = (f) => readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8'); const html = read('index.html');
const WAIT = typeof S.aboutOf === 'function' ? false : 'WAITS FOR T-0235: phase 2 of T-0240 (link, script, ASSETS) comes after the rebase; runs by itself then';
async function desk(t, more = {}, opts = {}) { const server = createDeskServer(openStore(':memory:', { ...more, users: ['owner1', 'agent1'], owners: ['owner1'], agents: ['agent1'], maxBuilding: 8, similarAt: 0.5, models: {} }), opts); await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); }); return async (path) => { const r = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { headers: { 'x-desk-user': 'owner1' } }); return { status: r.status, type: r.headers.get('content-type') ?? '', text: await r.text() }; }; }
const scripts = [...html.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)].map((m) => m[1]);

test('BAB-T5 §1 the panel is given the names of the module, asked late', () => {
  const create = /DeskPanel\.create\(\{[\s\S]*?\}\);/.exec(html)?.[0] ?? ''; assert.ok(create.includes('branchNames: (v) => globalThis.DeskBoard?.branchNames?.(v) ?? []'), create);
});
test('BAB-T5 §1 isGuest: a signed-in person who is not an owner; nobody on the machine itself', () => {
  const p = browserPage(); const byId = new Map(); Object.defineProperty(p.doc, 'getElementById', { value: (id) => byId.get(id) ?? byId.set(id, (id === 'me' ? p.el('label', {}).appendChild(p.el('select', { id })) /* T-0449: its label is hidden for a sole person */ : p.el('div', { id }))).get(id) });
  const page = { document: p.doc, location: { href: '/' }, console, setInterval: () => 0, setTimeout: () => 0, clearTimeout() {}, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, fetch: () => new Promise(() => {}) }; vm.createContext(page); for (const f of ['filters.js', 'overlay.js', 'panel.js', 'condget.js']) vm.runInContext(read(f), page); vm.runInContext(/<script>([\s\S]*?)<\/script>/.exec(html)[1], page);
  const is = (me, owners) => { vm.runInContext(`data = { ...data, me: ${JSON.stringify(me)}, config: ${JSON.stringify({ owners })} }`, page); return page.DeskBoard.card.isGuest(); }; assert.equal(typeof page.DeskBoard.card.isGuest, 'function', 'DeskBoard.card.isGuest'); assert.deepEqual([is(null, ['owner1']), is('owner1', ['owner1']), is('person2', ['owner1']), is('person2', undefined)], [false, false, true, true]);
});
test('BAB-T5 §1 each address of the card in the page is one the server serves', async (t) => {
  const get = await desk(t); for (const path of new Set([...html.matchAll(/["'](\/branch-about\.\w+)["']/g)].map((m) => m[1]))) assert.equal((await get(path)).status, 200, `${path} is in index.html and not served`);
});
test('BAB-T5 §3 the board says which names the config calls a base, and nothing else of that block', async (t) => {
  const repos = [{ name: 'alpha', dir: '/made/up/alpha', remote: 'gh', dev: 'gh/integration', main: 'gh/main', private: true }, { name: 'beta', dir: '/made/up/beta', dev: 'open-line', main: null, private: false }, { name: 'broken', dev: 7 }]; const board = async (branches) => JSON.parse((await (await desk(t, { branches }))('/api/board')).text);
  const b = await board({ enabled: true, repos }); assert.deepEqual(b.bases, ['integration', 'open-line']); assert.ok(!JSON.stringify(b).includes('/made/up/')); assert.ok(!('bases' in await board({ enabled: true, repos: [{ name: 'a', dev: 'dev', main: 'main' }] })) && !('bases' in await board(undefined)), 'nothing to add: no field');
  const { basesOf } = await import('../src/server.mjs'); assert.deepEqual([basesOf({ branches: { repos } }, true), basesOf({ branches: { repos } }, false)], [['open-line'], ['integration', 'open-line']], 'a guest does not get the one of a private project');
});
test('BAB-T5 §3 a session on /api/activity has the project of its folder: the checkout a worktree was cut from', async (t) => {
  const top = mkdtempSync(join(tmpdir(), 'bab-t5-')); t.after(() => rmSync(top, { recursive: true, force: true })); for (const d of ['alpha/.git/worktrees/lamp', 'wt/lamp', 'logs/one']) mkdirSync(join(top, d), { recursive: true }); writeFileSync(join(top, 'wt/lamp/.git'), `gitdir: ${join(top, 'alpha/.git/worktrees/lamp')}\n`);
  [join(top, 'wt/lamp'), '/made/up/gone'].forEach((cwd, i) => writeFileSync(join(top, `logs/one/s${i}.jsonl`), `${JSON.stringify({ type: 'user', timestamp: new Date(Date.now() - i * 1000).toISOString(), cwd, gitBranch: 'work/lamps', message: { role: 'user', content: 'x' } })}\n`));
  const get = await desk(t, {}, { activityDir: join(top, 'logs') }); let a; for (let i = 0; i < 100; i++) { a = JSON.parse((await get('/api/activity')).text); if (a.sessions?.length === 2) break; await new Promise((r) => setTimeout(r, 50)); } assert.deepEqual(a.sessions.map((s) => [s.repo, s.project]), [['lamp', 'alpha'], ['gone', null]]);
});
test('BAB-T5 §2 both files are served with their type', { skip: WAIT }, async (t) => { const get = await desk(t); for (const [path, type] of [['/branch-about.js', 'text/javascript'], ['/branch-about.css', 'text/css']]) { const r = await get(path); assert.equal(r.status, 200, path); assert.ok(r.type.startsWith(type), `${path}: ${r.type}`); assert.equal(r.text, read(path.slice(1))); } });
test('BAB-T5 §2 one link, in the head', { skip: WAIT }, () => { const at = html.indexOf('<link rel="stylesheet" href="/branch-about.css">'); assert.ok(at > html.indexOf('href="/ui-views.css"') && at < html.indexOf('</head>'), 'after ui-views.css, in the head'); assert.equal(html.split('/branch-about.css').length, 2, 'once'); });
test('BAB-T5 §2 one module script of its own, that waits for the board', { skip: WAIT }, () => {
  const mine = scripts.filter((s) => s.includes('/branch-about.js')); assert.equal(mine.length, 1, 'one script imports it'); const [s] = mine; for (const part of [/import \{[^}]*\bmountBranchAbout\b[^}]*\} from '\/branch-about\.js'/, /\.branchNames = branchNames\b|\bbranchNames\b[^;\n]*\}\)/, /\bmarkAbout\b[\s\S]*\bmarkAbout\b/, /\.ready\.then\(/, /tickets: \(\) => B\.card\.allTickets\(\)/, /guest: \(\) => B\.card\.isGuest\(\)/, /bases: \(\) => B\.card\.bases\(\)/]) assert.match(s, part);
  assert.ok(!s.includes('/tabs.js') && !s.includes('/cards.js'), 'not inside the tabs block'); assert.ok(html.indexOf(s) > html.indexOf("from '/flowswitch.js'"), 'after the flow switch script');
});

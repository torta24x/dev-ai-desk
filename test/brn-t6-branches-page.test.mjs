// BRN-T6 [sev:high] Dev Desk T-0208: the Branches page: public/branches.js, branches.css, the wiring in index.html, and the two page files served.
// Owner words (2026-12-22, verbatim): "where the branches are and what state they are in, where are they stuck"
// Owner words (2026-12-22, verbatim, round 1 answers): Q2 "go for sign wave like time line flow graoh with node , data and on click hover details"
//   Q3 "a sub windonw to left with details about the branch"; Q5 "order by most active and have option to add fav and order them".
// Owner words (2026-12-22 10:00, verbatim): "we did select teh circular shaope representaion , change the current represenatio of branchs"
//   So the wave list, its switch and its tests (s1, s4, s11, s12) went away; what still holds is kept here on the dial. The dial itself is BRN-T9.
// BRN-T6 s2 every tone has a look; colours come from the theme.
// BRN-T6 s3 hostile text is only text; links go to GitHub only.
// BRN-T6 s5 nothing is asked while nobody watches.
// BRN-T6 s6 a refresh keeps the open window and the focus.
// BRN-T6 s7 the detail window is docked on the left (Q3), focus and Esc. What it says is BRN-T11; the tags are BRN-T10.
// BRN-T6 s9 the Mac notice and sources that were not read.
// BRN-T6 s10 index.html, and the two page files served with their types.
// BRN-T6 s11 motion of the page around the dial.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeDocument } from './fake-dom.mjs';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'); const text = (f) => { try { return readFileSync(join(ROOT, f), 'utf8'); } catch { return ''; } };
const HTML = text('public/index.html'); const JS = text('public/branches.js'); const CSS = ['branches', 'branch-dial', 'branch-tags', 'branch-detail'].map((f) => text(`public/${f}.css`)).join('\n');
let P = null; let missing = ''; try { P = await import('../public/branches.js'); } catch (e) { missing = e.message; }
const page = () => { assert.ok(P, `public/branches.js loads: ${missing}`); return P; };
const H = 3600_000; const NOW = 1_900_000_000_000; const settle = () => new Promise((r) => setTimeout(r, 10));
const STAGES = [['local', 'Local'], ['proof', 'Local CI'], ['pushed', 'Pushed'], ['pr', 'PR'], ['ci', 'GitHub CI'], ['review', 'Review'], ['dev', 'dev'], ['deployed', 'Deployed'], ['main', 'main']].map(([id, label]) => ({ id, label }));
const c = (s, word, tone, at = null, note = 'a note', url) => ({ s, word, tone, at, note, ...(url ? { url } : {}) }); const none = c('none', 'none', 'none'); const HUB = 'https://github.com/acme/alpha';
const RUNNING = { local: c('commits', '8 commits', 'good', NOW - 9 * H), proof: c('older', 'older sha', 'info', NOW - 9 * H), pushed: c('behind', '1 unpushed', 'run', NOW - 9 * H), pr: c('open', '#320', 'good', NOW - 50 * H, 'into dev', `${HUB}/pull/320`), ci: c('red', 'red', 'bad', NOW - 8 * H, 'ci run 396 failed, for 9a82ae32 (not the local tip)', `${HUB}/actions/runs/396`), review: none, dev: c('none', 'not in', 'none'), deployed: c('none', 'not live', 'none'), main: c('none', 'not in', 'none') };
const MERGED = { ...RUNNING, local: c('done', 'done', 'good', NOW - 9 * H), ci: c('past', '-', 'na'), review: c('past', '-', 'na'), pr: c('merged', '#17', 'good', NOW - H), dev: c('merged', 'merged', 'good', NOW - H) };
const row = (n, branch, more = {}) => ({ id: String(n).repeat(16).slice(0, 16), branch, machines: ['qserver'], tip: `${n}`.repeat(40).slice(0, 40), tipAt: NOW - 9 * H, by: 'Test Person', subject: `subject ${n}`, title: `title ${n}`, ticket: { key: 'T-0108', by: 'name' }, ahead: 8, worktree: 'present', pr: { number: 320, url: `${HUB}/pull/320`, state: 'open', draft: false, title: 'the PR title', base: 'dev', head: 'a'.repeat(40), createdAt: NOW - 50 * H }, state: 'red', at: 'ci', movedAt: NOW - 8 * H, stuck: { stage: 'ci', since: NOW - 8 * H, word: 'CI red 8 h' }, cells: RUNNING, ...more });
const ok = { ok: true, at: NOW, why: null }; const project = (name, rows, more = {}) => ({ name, collapsed: false, private: true, na: [], read: { git: ok, remote: ok, gh: ok, base: { ref: 'gh/dev', sha: '1f1525eb', fetchedAt: null, behindRemote: false }, deploy: { ...ok, sha: '1f1525eb', source: 'nightly log' } },
  counts: { total: rows.length + 317, local: rows.length + 317, githubOnly: 0, skipped: 0, shown: rows.length, red: 1, stuck: 0, open: 0, quiet: 0, closed: 0, merged: 1, hidden: { merged: 225, old: 71, nocommits: 21 } }, rows, ...more });
const VIEW = (repos, more = {}) => ({ enabled: true, now: NOW, refreshMs: 60000, stuckMs: 2 * H, reading: false, shots: true, stages: STAGES, machines: [{ name: 'qserver', label: 'QServer', state: 'live', at: NOW }, { name: 'mac', label: 'Mac', state: 'not_reporting', at: null, note: 'Mac: not reporting branches yet' }], repos, ...more });
const TWO = () => VIEW([project('alpha', [row(1, 'work/one'), row(2, 'work/two', { state: 'merged', at: 'dev', stuck: null, cells: MERGED, ticket: null })]), project('beta', [row(3, 'work/three', { state: 'open', stuck: null, pr: null })])]);

function rig({ answers = [TWO()], stored = {}, on = true, storage, shot } = {}) {
  page(); const document = makeDocument(); globalThis.document = document; /* the parts of the page take the page's own */ const add = (tag, id) => { const n = document.createElement(tag); n.setAttribute('id', id); document.body.append(n); return n; }; const root = add('main', 'branchesMain'); const tab = add('button', 'brTab'); tab.hidden = true; const count = add('span', 'brN');
  const g = { document, root, tab, count, calls: [], timers: [], tickets: [], shots: [], on, kept: { ...stored }, answers: [...answers] }; const win = { listeners: [], addEventListener: (type, fn) => win.listeners.push({ type, fn }), removeEventListener() {}, setTimeout: (fn, ms) => { const x = { fn, ms, live: true }; g.timers.push(x); return x; }, clearTimeout: (x) => { if (x) x.live = false; } };
  g.storage = storage ?? { getItem: (k) => g.kept[k] ?? null, setItem: (k, v) => { g.kept[k] = v; } }; const api = async (method, path) => { g.calls.push(`${method} ${path}`); const a = g.answers.length > 1 ? g.answers.shift() : g.answers[0]; if (a instanceof Error) throw a; return typeof a === 'function' ? a(path) : structuredClone(a); };
  g.page = page().mountBranches({ document, root, tab, count, api, storage: g.storage, win, watching: () => g.on, openTicket: (k) => g.tickets.push(k), shot: async (id) => { g.shots.push(id); return shot ? shot(id) : new Response('{"error":"no_shot"}', { status: 404 }); } });
  g.live = () => g.timers.filter((x) => x.live); g.tick = async () => { const list = g.live(); for (const x of list) { x.live = false; x.fn(); } await settle(); }; g.win = async (type) => { for (const l of win.listeners.filter((x) => x.type === type)) l.fn({ type }); await settle(); };
  g.names = () => root.querySelectorAll('[data-row]'); g.name = (n) => g.names().find((x) => x.dataset.row === String(n).repeat(16)); g.panel = () => root.querySelectorAll('[role="dialog"]').find((d) => !d.hidden) ?? null; g.press = async (n) => { const x = g.name(n); if (x.tagName === 'BUTTON') await x.click(); else await document.fire(x, 'keydown', { key: 'Enter' }); await settle(); };
  g.key = (target, key, more = {}) => document.fire(target, 'keydown', { key, ...more }); g.show = async () => { await g.page.show(); await settle(); return g; }; return g;
}

test('BRN-T6 s2 every tone has a look and every colour comes from the theme', () => {
  const flat = CSS.replace(/\s+/g, ' '); for (const t of ['good', 'run', 'bad', 'stuck', 'info', 'none', 'unknown', 'na']) assert.match(flat, new RegExp(`\\[data-(?:g|tone)="?${t}"?\\]`), `a look for ${t}`); assert.doesNotMatch(CSS, /#[0-9a-f]{3,8}\b(?![\w-])|rgba?\(|hsla?\(/i, 'colours come from the theme only'); assert.doesNotMatch(CSS, /prefers-color-scheme/);
});
test('BRN-T6 s3 hostile names are shown as text, and a link that is not GitHub is not a link', async () => {
  const bad = '<img src=x onerror=alert(1)>'; const evil = row(1, bad, { title: `"><script>x</script>`, subject: bad, by: bad, pr: { number: 9, url: 'javascript:alert(1)', state: 'open', draft: false, title: bad, base: 'dev', head: 'a'.repeat(40) }, cells: { ...RUNNING, ci: c('red', 'red', 'bad', NOW, 'x', 'https://github.com.evil.example/run'), pr: c('open', '#9', 'good', NOW, 'x', 'javascript:alert(1)') } });
  const g = await rig({ answers: [VIEW([project('"><b>alpha', [evil, row(2, "-rf 'x' \"y\"")])])] }).show(); assert.ok(g.name(1).textContent.includes('onerror=alert(1)>')); assert.ok(g.name(2).textContent.includes("'x' \"y\"")); await g.press(1); assert.ok(g.panel().textContent.includes(bad)); for (const tag of ['img', 'script', 'b']) assert.equal(g.names().concat(g.panel()).flatMap((n) => n.querySelectorAll(tag)).filter((n) => /alert|x$/.test(n.textContent)).length, 0, tag);
  for (const a of g.root.querySelectorAll('a')) assert.ok(!a.hasAttribute('href') || a.getAttribute('href').startsWith('https://github.com/'), a.getAttribute('href')); assert.ok(!g.root.querySelectorAll('a').some((a) => /javascript|evil/.test(a.getAttribute('href') ?? ''))); assert.doesNotMatch(JS, /innerHTML|insertAdjacentHTML|document\.write|outerHTML|\beval\(/); assert.doesNotMatch(JS, /(['"`])(?:CHECK|CONTEXT|BUILD|TEST|TEST RUN|REVIEW|FINAL REVIEW|PROMPT LOOP: PLAN)\1/);
});
test('BRN-T6 s5 one peek at load; nothing is asked while nobody watches; coming back asks once; hide stops', async () => {
  const g = rig(); await g.page.prime(); assert.deepEqual(g.calls, ['GET /api/branches?peek=1']); assert.equal(g.tab.hidden, false); assert.equal(g.count.textContent.trim(), '2', 'red + stuck + open'); const off = rig({ answers: [{ enabled: false, repos: [] }] }); await off.page.prime(); assert.equal(off.tab.hidden, true);
  const away = rig({ on: false }); await away.show(); assert.equal(away.calls.length, 0); assert.match(away.root.textContent, /Paused/); assert.equal(away.live().length, 0); away.on = true; await away.win('focus'); assert.deepEqual(away.calls, ['GET /api/branches']); assert.doesNotMatch(away.root.textContent, /Paused/);
  await g.show(); g.calls.length = 0; assert.equal(g.live().length, 1); assert.equal(g.live()[0].ms, 60000); await g.tick(); assert.equal(g.calls.length, 1); g.on = false; await g.win('blur'); await g.tick(); assert.equal(g.calls.length, 1, 'no call after the focus left'); g.on = true; await g.win('focus'); assert.equal(g.calls.length, 2); g.page.hide(); assert.equal(g.live().length, 0); await g.win('focus'); assert.equal(g.calls.length, 2);
  const busy = await rig({ answers: [VIEW([], { reading: true })] }).show(); assert.equal(busy.live()[0].ms, 5000, 'sooner while a read runs');
});
test('BRN-T6 s6 a refresh keeps the open panel, the focus and, when nothing changed, the page itself', async () => {
  const next = TWO(); next.now += 60000; next.repos[0].rows[0].title = 'a new title'; const g = await rig({ answers: [TWO(), TWO(), next, VIEW([project('beta', [])])] }).show(); await g.press(1); g.name(2).focus(); const same = g.name(1); await g.tick(); assert.ok(g.name(1) === same, 'an equal answer draws nothing'); await g.tick(); assert.ok(g.panel().textContent.includes('a new title')); assert.equal(g.document.activeElement?.dataset?.row, '2'.repeat(16), 'the focus stays on its branch'); assert.ok(g.root.contains(g.document.activeElement), 'on the new drawing, not on the old one'); assert.equal(g.shots.length, 1, 'the picture is not asked again');
  await g.tick(); assert.equal(g.panel()?.textContent.includes('a new title') ?? false, false, 'its row left'); const err = await rig({ answers: [TWO(), new Error('down')] }).show(); await err.tick(); assert.equal(err.names().length, 3, 'the last picture stays'); assert.match(err.root.textContent, /Not updated since/); assert.equal(err.live().length, 1, 'and it tries again');
});
test('BRN-T6 s7 the detail panel sits left of the dial, takes the focus, and Esc gives it back to the name', async () => {
  const g = await rig().show(); await g.press(1); const p = g.panel(); assert.ok(p, 'open'); const port = g.root.querySelectorAll('[data-testid]').find((x) => x.dataset.testid === 'scrollport'); const kids = [...port.parentNode.children]; const at = kids.findIndex((k) => k.contains(p)); assert.ok(at >= 0 && at < kids.indexOf(port), 'the window comes before the dial, beside it'); assert.doesNotMatch(CSS.replace(/\s+/g, ''), /\.brdrawer\{[^}]*(?:^|[;{])right:/, 'not on the right');
  assert.ok(p.textContent.includes('work/one')); assert.equal(g.shots.length, 1, 'the picture is asked for once'); assert.ok(p.contains(g.document.activeElement) || g.document.activeElement === p, 'the focus went in'); await g.key(g.document.activeElement, 'Escape'); assert.ok(!g.panel(), 'closed'); assert.ok(g.document.activeElement === g.name(1), 'the focus is back on the row');
  await g.press(1); await g.press(1); assert.ok(!g.panel(), 'the same name closes it');
});
test('BRN-T6 s9 the Mac says it does not report; the page says for which project what was not read', async () => {
  const v = TWO(); v.repos[0].read.gh = { ok: false, at: NOW - H, why: 'rate limit' }; v.repos[0].read.base.behindRemote = true; v.repos[1].read.git = { ok: false, at: null, why: 'failed' }; v.repos[1].rows = []; const g = await rig({ answers: [v] }).show(); const t = g.root.textContent; assert.match(t, /Mac: not reporting branches yet/); assert.match(t, /GitHub not read since .*rate limit/); assert.match(t, /older than GitHub/); assert.match(t, /beta[\s\S]*(not readable|git not read)|(not readable|git not read)[\s\S]*beta/i); assert.equal(g.names().length, 2, 'the other project keeps its branches');
});
test('BRN-T6 s10 index.html: the tab after Machines and before CI, hidden at first; the page asks before a stored tab is restored', async (t) => {
  const at = (s) => { const i = HTML.indexOf(s); assert.ok(i >= 0, s); return i; }; const tab = /<button id="brTab"[^>]*>/.exec(HTML)?.[0] ?? ''; assert.match(tab, /\shidden[\s>]/); assert.match(HTML, /id="brTab"[^>]*>Branches <span class="tabn" id="brN"><\/span><\/button>/); assert.ok(at('id="sysTab"') < at('id="brTab"') && at('id="brTab"') < at('id="ciTab"')); assert.match(HTML, /<main class="g-page" id="branchesMain" hidden/); at('href="/branches.css"'); assert.match(HTML, /import \{ mountBranches \} from '\/branches\.js'/);
  assert.ok(at('await brPage.prime()') < at('pages = mountTabs(') && at('pages = mountTabs(') < at("pages.add('branches', { tab: 'brTab', main: 'branchesMain', page: brPage })"), 'a stored view is restored only after the first look'); assert.match(HTML, /const onPage = [^\n]*'branches'/); assert.match(HTML, /#branches/); const ui = text('public/ui.css').replace(/\s+/g, ''); assert.match(ui, /@media\(max-width:1499px\)\{(?:[^{}]*\{[^{}]*\})*[^{}]*h1\{display:none\}/, 'the title gives its room to the flow switch under 1500 px');
  const server = createDeskServer(openStore(':memory:', { users: ['owner1'], owners: ['owner1'], agents: [], maxBuilding: 8, similarAt: 0.5, models: {} })); await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); }); for (const [f, type] of [['/branches.js', 'text/javascript'], ['/branches.css', 'text/css']]) { const res = await fetch(`http://127.0.0.1:${server.address().port}${f}`, { headers: { 'x-desk-user': 'owner1' } }); assert.equal(res.status, 200, f); assert.ok(res.headers.get('content-type').startsWith(type), f); }
});
test('BRN-T6 s11 motion: only transform, opacity and dash offset move; all of it stops under reduced motion; no script per frame', () => {
  assert.ok(CSS, 'branches.css is there'); const flat = CSS.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' '); const frames = [...flat.matchAll(/@keyframes [\w-]+ ?\{((?:[^{}]*\{[^{}]*\})*)[^{}]*\}/g)]; assert.ok(frames.length, 'it moves'); for (const f of frames) for (const [, body] of f[1].matchAll(/\{([^{}]*)\}/g)) for (const d of body.split(';').filter((x) => x.trim())) assert.match(d.trim(), /^(transform|opacity|stroke-dashoffset)\s*:/, d);
  assert.match(text('public/ui.css'), /prefers-reduced-motion:reduce\)\{\*,\*::before,\*::after\{animation-duration:\.01ms!important/); assert.doesNotMatch(JS, /requestAnimationFrame|setInterval/);
});

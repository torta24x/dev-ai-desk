// CLK-T8 [sev:high] Dev Desk T-0328: the whole page, every tab opened once: nobody asks the desk while the page is hidden, and everybody hangs on the one clock.
// Owner words: 21 Dec "refresh rate should be 10s only when someone is watching the page"; 29 Dec "the whole dashboard need to refresh at a specific rate".
// §1 hidden for 60 s: no request from any tab · §2 back: one beat, no address twice · §3 the text of the page: each module gets the clock, no timer of its own, one door to the sign-in
// §4 a view user and a guest: no private request in three beats, "updated" and not late (R18); the guest files are as they were
// §5 back from another page to Activity after two rounds: the numbers of now come at once, not at the next beat, and no old one is seen
// The page's own scripts, all of them, on the made-up browser of clk-page.mjs; a real desk server for board and flow, made-up answers for the side tabs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answer, inlineScripts, openDesk, openPage, pageHtml } from './helpers/clk-page.mjs';

const TABS = ['sysTab', 'depTab', 'repTab', 'usageTab', 'promptTab', 'brTab', 'docsTab', 'ciTab', 'flowTab', 'deskTab'];
const SIDE = { '/api/ci/runs': () => ({ enabled: true, runs: [], timings: { listMs: 10_000 } }), '/api/system': () => ({ now: Date.now(), refreshMs: 10_000, machines: [{ name: 'box', local: true, at: Date.now(), cpu: 5, cores: 4, mem: { used: 1, total: 8 }, load: [1, 1, 1] }], pending: { total: 0 } }),
  '/api/system/usage': () => ({ accounts: [], top: {} }), '/api/limits': () => ({ now: Date.now(), slots: [] }), '/api/prompts': () => ({ on: true, threads: [], targets: ['made-up'], pollMs: 10_000 }), '/api/usage': () => ({ at: Date.now(), orgs: [] }), '/api/pipeline': () => ({ enabled: true, items: [], runs: [], graphs: [], red: { nodes: [], edges: [] } }), '/api/reports': () => ({ reports: [] }),
  '/api/branches': () => ({ enabled: true, refreshMs: 60_000, at: Date.now(), repos: [] }), '/api/docs': () => ({ enabled: true, on: true, files: [], count: 1 }), '/api/chainflow': () => ({ flow: 'medium', canSwitch: true, models: {}, mac: { synced: true } }) };
const side = (path) => { const f = SIDE[path.split('?')[0]]; return f ? answer(200, f()) : null; };
async function whole(t, more = {}) { const desk = openDesk(t); const page = await openPage(t, { desk, modules: true, net: { answer: side }, before: () => desk.round(4), ...more }); await page.pass(500); return { desk, page }; }
const faults = (page) => page.errors.map((e) => String(e?.stack ?? e).split('\n').slice(0, 3).join(' | '));

test('CLK-T8 §1 §2 all tabs opened once, then hidden for 60 s: silence; back: one beat', async (t) => {
  const { page } = await whole(t); const opened = []; for (const id of TABS) { const b = page.$(id); if (!b || b.hidden) continue; opened.push(id); await page.press(b); await page.pass(1500); } assert.deepEqual(faults(page), []); for (const id of ['sysTab', 'depTab', 'usageTab', 'ciTab', 'flowTab', 'deskTab']) assert.ok(opened.includes(id), `${id} was opened`);
  for (const [tab, re] of [['deskTab', /^\/api\/board/], ['sysTab', /^\/api\/system(\?|$)/], ['ciTab', /^\/api\/ci\/runs/], ['depTab', /^\/api\/pipeline/]]) await t.test(`hidden with ${tab} in front`, async () => {
    await page.press(page.$(tab)); await page.pass(200); let from = page.sent.length; await page.pass(30_000); const awake = page.sent.slice(from).filter((c) => re.test(c.path)).length; assert.ok(awake >= 2, `it polls while it is seen: ${awake}`);
    await page.show(false); from = page.sent.length; await page.pass(60_000); assert.deepEqual(page.sent.slice(from).map((c) => c.path), [], 'nobody watches'); await page.show(true); await page.pass(500); const back = page.sent.slice(from).map((c) => c.path); assert.ok(back.some((p) => /^\/api\/board/.test(p)), 'one beat at once'); assert.ok(back.some((p) => re.test(p)));
    const twice = back.filter((p, i) => back.indexOf(p) !== i); assert.deepEqual(twice, [], back.join(' '));
  });
});

test('CLK-T8 §3 the text of the page: the clock goes to every module that polls, and nothing else keeps a timer', async () => {
  const html = await pageHtml(); const code = inlineScripts(html).filter((s) => !s.id).map((s) => s.code).join('\n').split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
  const call = (name) => { const i = code.search(new RegExp(`(?<!import \\{ )\\b${name.replace('.', '\\.')}\\(\\{`)); assert.ok(i >= 0, name); let deep = 0, j = i + name.length; for (; j < code.length; j++) { if (code[j] === '(') deep++; if (code[j] === ')' && --deep === 0) break; } return code.slice(i, j); };
  for (const name of ['createCi', 'mountSystem', 'mountSysUsage', 'mountLimits', 'mountPrompt', 'DeskDeploy.mount', 'mountUsage', 'mountFlowSwitch']) assert.match(call(name), /\bschedule: (beatSchedule|(B|globalThis\.DeskBoard)\.clock\?\.schedule)\b/, `${name} gets the clock's schedule`);
  const timers = code.split('\n').filter((l) => /\bsetInterval\(/.test(l)); for (const l of timers) assert.match(l, /\bclock\b/, `a timer beside the clock: ${l.trim().slice(0, 120)}`); assert.match(code, /DeskClock\.create\(/); assert.ok(html.indexOf('<script src="/clock.js">') > 0 && html.indexOf('<script src="/clock.js">') < html.indexOf('const COLS ='), 'clock.js is there before the page script');
  const leaves = code.split('\n').filter((l) => /\bif \(res\.status === 401/.test(l)); assert.ok(leaves.length >= 4); for (const l of leaves) { assert.match(l, /signedOut\(\)/, l.trim().slice(0, 120)); assert.doesNotMatch(l, /location\.href\s*=\s*'\/login'/, l.trim().slice(0, 120)); }
  assert.match(call('DeskClock.create'), /\bedits:/, 'R11: an open edit in the ticket panel holds the page');
});

const { closedTo } = await import('../public/viewer.js');
for (const viewer of [{ name: 'viewer1', kind: 'view', guest: false }, { name: 'viewer1', kind: 'view', guest: true }]) test(`CLK-T8 §4 ${viewer.guest ? 'a guest' : 'a view user'}: three beats, no private request, "updated"`, async (t) => {
  // a guest's answers have no round (D8): the plain lists and null, as CLK-T6 §4 holds for the server
  const desk = openDesk(t); const guestly = async (path) => { const s = side(path); if (s || !viewer.guest) return s; if (!/^\/api\/flow/.test(path)) return null; const r = await desk.ask(path.replace(/[?&]stamp=1/, ''), { headers: { 'x-desk-user': 'owner1' } }); const b = await r.json(); if (!Array.isArray(b)) delete b.round; return answer(200, b); };
  const page = await openPage(t, { desk, modules: true, viewer, front: 'activity', before: () => desk.round(4) }); page.net.answer = side; page.net.after = null; if (viewer.guest) { const cache = new Map(); page.net.fail = () => false; page.net.answer = (p) => side(p) ?? cache.get(p) ?? null; for (const p of ['/api/flow', '/api/flow?window=2h', '/api/flow/usage']) cache.set(p, await page.wheel.hold(guestly(p))); }
  await page.pass(40_000); assert.deepEqual(faults(page), []); assert.deepEqual([...new Set(page.sent.filter((c) => c.at > page.sent[0].at + 1000 && closedTo(viewer, c.path)).map((c) => c.path))], []); assert.match(page.text('#upd'), /^updated \d\d:\d\d:\d\d$/); assert.ok(!page.$('upd').classList.contains('late')); assert.equal(page.text('#flowN'), '4');
});

test('CLK-T8 §5 Activity, then Machines for three rounds, then Activity again: the card reads at once', async (t) => {
  const { desk, page } = await whole(t, { front: 'activity' }); const card = () => page.doc.querySelector('.act'); const eye = () => globalThis.getComputedStyle(card()).visibility; assert.equal(page.numbers().list, 4); await page.press(page.$('sysTab')); for (const n of [7, 9, 6]) { await page.pass(15_000); await desk.round(n); } await page.pass(12_000); assert.equal(page.numbers().header, 6);
  const next = [...page.wheel.jobs.values()].filter((j) => j.every === 10_000).map((j) => j.at - page.wheel.now); if (Math.min(...next) < 3000) await page.pass(4000); // well before a beat
  page.net.delay = (p) => (/^\/api\/flow/.test(p) ? 200 : 0); const boards = page.calls(/^\/api\/board/).length; await page.press(page.$('flowTab')); for (let i = 0; i < 25; i++) { const s = page.numbers(); if (eye() === 'visible') for (const k of ['figure', 'chip', 'list']) assert.ok(s[k] === null || s[k] === s.header, `${k} after ${i * 100} ms: ${JSON.stringify(s)}`); await page.pass(100); }
  assert.equal(page.calls(/^\/api\/board/).length, boards, 'no beat in between'); assert.equal(eye(), 'visible'); assert.deepEqual(page.numbers(), { header: 6, figure: 6, chip: 6, list: 6 }); assert.deepEqual(faults(page), []);
});

// TSL-T10 e2e [sev:high] Dev Desk T-0391: the test loop on the ticket, in a real browser at 1920x1080.
// Re-pinned 2026-12-30 (T-0396): the Board has the roomy Comfortable card by default now; this script looks at today's three-line tile, so an init script sets the density Compact for each person (key desk-board:<name>).
// Owner words (2026-12-29, verbatim): "make a documentation of before and after implementation. If they match of what is expected as an output,
// we close saying the testing has been successful. If not, then we continue iterating until the expected output has been matched in that case."
// 01 a ticket with no sheet: no Testing block · 02 a sheet of 3 lines: "3 lines, not tested yet", 3 Not run · 03 round 1 from 3 pages at once: "Round 1: 2 of 3 match", the fold of line 2 opens on a press and its picture loads, no request holds a path
// 04 round 2: the badge, "3 of 3, round 2", Earlier rounds (1) closed, the tile equals the tile of a ticket with no sheet · 05 a ticket at round 4 with an n: Needs you first, the tile, the quick look
// 06 line 2 reworded after the match: no badge, the note · 07 Flow tab: the words on the run step, the test step closed · 08 a guest: nothing of it, in the page or in any answer
// 09 keys: Tab reaches a fold, Enter opens it · 10 working area: the first section starts at 162 px or less, 15 matched lines are under 120 px high · 11 no page error
// Env: PLAYWRIGHT_DIR (folder holding @playwright/test), DESK_E2E_SCRATCH (scratch folder); optional DESK_E2E_ROOT (the version of the desk to look at, default this checkout; a copy with a planted fault goes here),
//   DESK_E2E_PORT (first of 3 free ports, over 48100, default 48290), DESK_E2E_JOIN (the shots folder of a run on the BASE: makes one 1920 PNG a feature, left "Before <sha>", right "After <sha>", in <scratch>/test-loop/join).
// An OLD desk (no testVerdict in the answer of the sheet write): steps 02 to 07 only take their pictures and say "old desk"; they check nothing. Every ticket is made up. Own HOME and desk folder; the servers run in this
//   process and end with it. All sheet and run data goes through PATCH as agent1 (the real write path), never SQL. Pictures in <scratch>/test-loop/shots, night and -day. Exit 1 on a failed step, 2 when it cannot start.
// Planted faults that must turn a step red: add as replace (03), badge from fields.tests (04), stuck from round 5 (05), `testing` never sent (07), guest filter off (08).
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const E = process.env; const stop = (why) => { console.log(why); process.exit(2); };
for (const k of ['PLAYWRIGHT_DIR', 'DESK_E2E_SCRATCH']) if (!E[k]) stop(`need env ${k}`);
const { chromium } = createRequire(E.PLAYWRIGHT_DIR.replace(/\/?$/, '/'))('@playwright/test');
const WT = join(dirname(fileURLToPath(import.meta.url)), '..'), FROM = resolve(E.DESK_E2E_ROOT || WT), PORT = Number(E.DESK_E2E_PORT || 48290); if (!(PORT > 48100)) stop('DESK_E2E_PORT must be over 48100');
mkdirSync(E.DESK_E2E_SCRATCH, { recursive: true }); const SCR = join(realpathSync(E.DESK_E2E_SCRATCH), 'test-loop'), TREE = join(SCR, 'tree'), SHOTS = join(SCR, 'shots'), PICS = join(SCR, 'pics');
rmSync(SCR, { recursive: true, force: true }); for (const d of [TREE, SHOTS, PICS, join(SCR, 'home')]) mkdirSync(d, { recursive: true }); process.env.HOME = join(SCR, 'home');
for (const k of Object.keys(process.env)) if (/^DESK_/.test(k) && !/^DESK_E2E_/.test(k)) delete process.env[k];
for (const d of ['src', 'public', 'bin', 'package.json']) cpSync(join(FROM, d), join(TREE, d), { recursive: true });
const from = (f) => import(pathToFileURL(join(TREE, f)).href);
const { openStore } = await from('src/store.mjs'); const { createDeskServer } = await from('src/server.mjs'); const { openPasscodes } = await from('src/auth.mjs'); const { listAgents } = await from('src/collector.mjs');

// ---- the example (plan section 13, made up) ----
const L1 = 'The Add button stands right of the filter', L2 = 'Add with a name puts one row in the list and the count reads 4', L3 = 'Add with no name shows "Name is needed" and adds no row';
const SHEET = [{ n: 1, expected: L1 }, { n: 2, expected: L2 }, { n: 3, expected: L3 }]; const SEEN_N = 'one row more, the count still reads 3';
const BIG = Array.from({ length: 15 }, (_, i) => ({ n: i + 1, expected: `Line ${i + 1} of the long lamp sheet reads right` }));
const PASS = 'made up lamp words'; const FLOW = { chainSince: '2026-12-04', rewriteSince: '2026-12-13', moduleSince: '2026-12-05T09:00:00Z', refreshMs: 30000, finalReviews: ['code-review'], colours: {}, contextWindow: 200000, activeMs: 90000 };
const browser = await chromium.launch(); const N = Date.now(); const MIN = 60_000;
const joined = async (file, label) => { const c = await browser.newContext({ viewport: { width: 1920, height: 600 } }); const p = await c.newPage(); // one joined picture: Before left, After right
  await p.setContent(`<body style="margin:0;display:grid;grid-template-columns:1fr 1fr;height:100vh;font:600 70px sans-serif"><div style="display:grid;place-items:center;background:#dde6f2">Before ${label}</div><div style="display:grid;place-items:center;background:#e2f2dd">After ${label}</div></body>`); await p.screenshot({ path: file }); await c.close(); };
const pic = (round, item) => join(PICS, `r${round}-${item}.png`); const cfg = { title: 'Made-up Desk', host: '127.0.0.1', users: ['owner1', 'agent1', 'guest1'], owners: ['owner1'], agents: ['agent1'], maxBuilding: 8, similarAt: 0.5, models: {},
  tickets: { shots: { roots: [PICS] } }, flow: { ...FLOW, look: 'r14' }, branches: { enabled: false, repos: [{ name: 'lamp-repo', dir: '/made-up/lamp-repo', private: false, dev: 'origin/dev', main: 'origin/main', remote: 'origin' }] } };
const file = join(SCR, 'desk.sqlite'); const store = openStore(file, cfg); const KEY = {};
const make = (name, more = {}) => store.createTicket({ version: 'R1', category: 'Rooms', feature: 'Lamps', name, repo: 'lamp-repo', ownerWords: `${name} words`, prompt: 'Do it', ...more }, 'owner1').key;
KEY.none = make('A lamp list with no sheet'); KEY.plain = make('A lamp list with text only'); store.update(KEY.plain, { fields: { tests: 'Testing successful: 12 pass' } }, 'agent1');
for (const k of ['main', 'stuck', 'done', 'mis', 'big']) KEY[k] = make(`Lamp list ${k} gets an Add button`);
for (const k of ['main', 'stuck', 'mis']) store.update(KEY[k], { fields: { tests: 'Testing successful: 3 pass' } }, 'agent1'); // a text that says it: it never makes the badge
{ const db = new DatabaseSync(file); listAgents(db); const ins = db.prepare(`INSERT INTO flow_agent (id, session, parent, kind, name, description, ticket, model, state, prompt, files, tokens, by_model, context, started, last, seen_at, machine) VALUES (?,?,?,?,?,?,?,?,?,?,'[]','{}','{}',0,?,?,?,?)`); let i = 0;
  for (const k of ['done', 'mis']) for (const name of [`build ${KEY[k]}: W1`, `test ${KEY[k]}: W1`, `run ${KEY[k]} r1: a`, `run ${KEY[k]} r2: b`]) { const s = N - (90 - 10 * i++) * MIN; ins.run(`e2e${i}`, 'S0', 'S0', 'helper', name, name, KEY[k], 'claude-sonnet-5-5', 'ended', null, s, s + 30_000, N, null); } db.close(); }
store.close(); const db2 = new DatabaseSync(file); const store2 = openStore(file, cfg);
const servers = []; const passcodes = openPasscodes(join(SCR, 'passcodes.json')); for (const u of ['owner1', 'guest1']) passcodes.set(u, PASS);
const listen = async (port, more = {}) => { const s = createDeskServer(store2, { flow: { db: db2, config: cfg, status: () => ({}) }, ...more }); await new Promise((r, no) => { s.once('error', no); s.listen(port, '127.0.0.1', r); }).catch((e) => stop(`port ${port}: ${e.message}`)); servers.push(s); return `http://127.0.0.1:${port}`; };
const ON = await listen(PORT), OUT = await listen(PORT + 1, { publicMode: true, passcodes });

// ---- the write path: PATCH as agent1 ----
const send = async (key, body, who = 'agent1') => { const r = await fetch(`${ON}/api/tickets/${key}`, { method: 'PATCH', headers: { 'content-type': 'application/json', 'x-desk-user': who }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
const read = async (key) => (await (await fetch(`${ON}/api/tickets/${key}`, { headers: { 'x-desk-user': 'owner1' } })).json());
const rev = async (key) => (await read(key)).fields?.testVerdict?.sheetRev;
const sheet = (key, list = SHEET) => send(key, { sheetBase: 0, fields: { expectedSheet: list } });
const rows = async (key, round, matches, fixed = null) => { const sheetRev = fixed ?? await rev(key); const out = [];
  for (const [item, match] of Object.entries(matches)) { const shot = pic(round, Number(item)); if (!existsSync(shot)) await joined(shot, `r${round} line ${item}`);
    out.push({ round, item: Number(item), sheetRev, actual: match === 'y' ? `r${round} line ${item} as expected` : SEEN_N, match, shot }); } return out; };
const add = async (key, round, matches) => send(key, { addRuns: await rows(key, round, matches) });
let OLD = false;

// ---- the steps ----
let passed = 0, total = 0; const must = (ok, why) => { if (!ok) throw new Error(why); }; const eq = (a, b, why) => must(JSON.stringify(a) === JSON.stringify(b), `${why}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const step = async (name, fn) => { total++; try { await fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.log(`FAIL ${name}: ${String(e.message).split('\n').slice(0, 2).join(' ').slice(0, 500)}`); } };
const errors = [];
async function open(base, { width = 1920, height = 1080, who = null } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' }); const asked = [];
  await ctx.addInitScript(() => { try { for (const n of ['owner1', 'guest1', 'agent1', 'viewer1', 'manager']) localStorage.setItem('desk-board:' + n, JSON.stringify({ density: 'compact', fields: [] })); } catch { /* blocked storage: defaults */ } }); // T-0396 re-pin
  await ctx.route((u) => u.protocol.startsWith('http') && u.hostname !== '127.0.0.1', (r) => r.abort());
  const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message)); page.on('request', (q) => asked.push(q.url()));
  if (who) { await page.goto(`${base}/login`); await page.fill('#u', who); await page.fill('#p', PASS); await page.click('#b'); await page.waitForURL((u) => u.pathname === '/'); }
  else { await page.goto(base + '/', { waitUntil: 'load' }); await page.waitForSelector('#me option', { state: 'attached' }); await page.evaluate(() => { const me = document.getElementById('me'); me.value = 'owner1'; me.dispatchEvent(new Event('change')); }); }
  await page.waitForSelector('#board .card'); await page.waitForTimeout(900);
  const card = (k) => page.locator('#board .card').filter({ has: page.locator('.id', { hasText: KEY[k] }) }).first();
  const show = async (k) => { const r = await page.evaluate((key) => panel.openKey(key), KEY[k]); eq(r, 'open', k); await page.waitForSelector('.panel.open .pbody'); await page.waitForTimeout(250); }; // eslint-disable-line no-undef
  const shut = async () => { await page.evaluate(() => panel.close()); await page.waitForTimeout(120); }; // eslint-disable-line no-undef
  const shot = async (name) => { const was = await page.evaluate(() => document.documentElement.getAttribute('data-theme')); for (const [theme, end] of [['dark', ''], ['light', '-day']]) { await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme); await page.waitForTimeout(150); await page.screenshot({ path: join(SHOTS, `${name}${end}.png`) }); }
    await page.evaluate((t) => (t === null ? document.documentElement.removeAttribute('data-theme') : document.documentElement.setAttribute('data-theme', t)), was); };
  const refresh = async () => { await page.reload({ waitUntil: 'load' }); await page.waitForSelector('#me option', { state: 'attached' }); await page.waitForSelector('#board .card'); await page.waitForTimeout(700); };
  return { page, ctx, asked, card, show, shut, shot, refresh };
}
const p = await open(ON); const { page } = p; const T = '.panel.open [data-role="testing"]';
const text = (sel) => page.locator(sel).first().innerText();
const heads = () => page.locator(`${T} .tl-head`).first().innerText();
const marksOf = () => page.$$eval(`${T} .tl-row`, (a) => a.map((r) => r.dataset.mark));
const oldOnly = async (name) => { if (OLD) { console.log(`info: old desk, ${name} takes its picture only`); return true; } return false; };

await step('01 a ticket with no sheet: no Testing block', async () => {
  for (const k of ['none', 'plain']) { await p.show(k); eq(await page.locator(T).count(), 0, `${k}: no block`); eq(await page.locator('.panel.open .tl-badge').count(), 0, `${k}: no badge`); }
  await p.shot('01-no-sheet'); await p.shut();
});
await step('02 a sheet of 3 lines: "3 lines, not tested yet" and 3 Not run', async () => {
  for (const k of ['main', 'done', 'mis']) { const r = await sheet(KEY[k]); must(r.status === 200, `the sheet write: ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`); if (k === 'main') OLD = !r.body.fields?.testVerdict; }
  { const r = await sheet(KEY.stuck); must(r.status === 200, 'stuck sheet'); } { const r = await sheet(KEY.big, BIG); must(r.status === 200, 'big sheet'); } await p.refresh(); await p.show('main'); await p.shot('02-sheet'); if (await oldOnly('02')) return;
  eq(await heads(), '3 lines, not tested yet', 'the head'); eq(await marksOf(), ['notrun', 'notrun', 'notrun'], 'the marks'); eq(await page.locator(`${T} .tl-row`).count(), 3, 'rows');
  for (const t of [L1, L2, L3]) must((await text(T)).includes(t), t);
});
await step('03 round 1 from 3 pages at once: 2 of 3 match, a fold of line 2 opens and its picture loads, no request holds a path', async () => {
  const sr = await rev(KEY.main); const all = await rows(KEY.main, 1, { 1: 'y', 2: 'n', 3: 'y' }, sr ?? 1); const pages = [];
  for (let i = 0; i < 3; i++) { const pg = await (await browser.newContext()).newPage(); await pg.goto(`${ON}/nothing-here`); pages.push(pg); } // same origin as the desk, so the PATCH is allowed
  const res = await Promise.all(pages.map((pg, i) => pg.evaluate(async ([url, row]) => (await fetch(`${url}`, { method: 'PATCH', headers: { 'content-type': 'application/json', 'x-desk-user': 'agent1' }, body: JSON.stringify({ addRuns: [row] }) })).status, [`${ON}/api/tickets/${KEY.main}`, all[i]]).catch(() => null)));
  for (const pg of pages) await pg.context().close(); const stored = (await read(KEY.main)).fields.testRuns;
  if (!OLD) { eq(res, [200, 200, 200], 'three writers'); eq((stored ?? []).length, 3, 'no row lost'); }
  await p.refresh(); await p.show('main'); await p.shot('03-round1'); if (await oldOnly('03')) return;
  eq(await heads(), 'Round 1: 2 of 3 match', 'the head'); eq(await page.locator('.panel.open .tl-badge').count(), 0, 'text in fields.tests is no badge'); eq(await marksOf(), ['match', 'nomatch', 'match'], 'the marks'); must((await text(`${T} .tl-row[data-n="2"]`)).includes(SEEN_N), 'the seen text of line 2');
  const f = page.locator(`${T} details[data-fold="tl:2"]`); eq(await f.evaluate((d) => d.open), false, 'the fold is closed (R5)'); await f.locator('summary').click(); await page.waitForTimeout(300); eq(await f.evaluate((d) => d.open), true, 'a press opens it');
  must(await page.waitForFunction(() => { const i = document.querySelector('.panel.open [data-role="testing"] details[data-fold="tl:2"] img'); return i && i.naturalWidth >= 1920; }, null, { timeout: 8000 }).then(() => true, () => false), 'the picture of line 2 loads at 1920 or more');
  must(!p.asked.some((u) => u.includes(PICS) || /\.png/.test(new URL(u).pathname + new URL(u).search)), `a request holds a path: ${p.asked.filter((u) => u.includes('png')).slice(0, 2)}`); await p.shot('03-round1-open'); await p.shut();
  // a picture that fails to load, then the ticket drawn again: the row says so at once
  await page.route('**/api/tickets/*/shot?n=*', (r) => r.abort()); await p.show('main'); const g2 = page.locator(`${T} details[data-fold="tl:2"]`); await g2.locator('summary').click(); await page.waitForFunction(() => /Picture not shown/.test(document.querySelector('.panel.open [data-role="testing"] details[data-fold="tl:2"]')?.textContent ?? ''), null, { timeout: 5000 }).catch(() => { throw new Error('a picture that fails to load does not say so'); });
  await page.evaluate(async (k) => panel.update(await (await fetch(`/api/tickets/${k}`, { headers: { 'x-desk-user': 'owner1' } })).json()), KEY.main); must(/Picture not shown/.test(await page.locator(`${T} details[data-fold="tl:2"]`).textContent()), 'after the ticket is drawn again the row does not say "Picture not shown"'); await page.unroute('**/api/tickets/*/shot?n=*'); await p.shut();
});
await step('04 round 2: the badge, "3 of 3, round 2", Earlier rounds closed; the tile equals the tile of a ticket with no sheet', async () => {
  const r = await add(KEY.main, 2, { 1: 'y', 2: 'y', 3: 'y' }); if (!OLD) must(r.status === 200 && r.body.fields.testVerdict.state === 'matched', `round 2: ${r.status}`);
  await p.refresh(); await p.show('main'); await p.shot('04-matched'); if (await oldOnly('04')) return;
  eq(await page.locator('.panel.open .tl-badge').count(), 1, 'one badge'); eq((await page.locator('.panel.open .tl-badge').innerText()).trim(), 'Testing successful', 'the words'); eq((await page.locator(`${T} .tl-side`).innerText()).trim(), '3 of 3, round 2', 'the side');
  eq(await page.locator(`${T} details[data-fold="tl:earlier"]`).evaluate((d) => [d.open, d.querySelector('summary').textContent]), [false, 'Earlier rounds (1)'], 'Earlier rounds'); await p.shut();
  const html = (k) => p.card(k).evaluate((c, [key, name]) => c.outerHTML.split(key).join('KEY').split(name).join('NAME'), [KEY[k], k === 'main' ? 'Lamp list main gets an Add button' : 'A lamp list with text only']);
  await p.refresh(); const a = await html('main'), b = await html('plain'); const strip = (h) => h.replace(/<span class="cstate"[^>]*>.*?<\/span>/, ''); eq(a.replace(/title="[^"]*"/g, '').replace(/aria-label="[^"]*"/g, ''), b.replace(/title="[^"]*"/g, '').replace(/aria-label="[^"]*"/g, ''), 'the tile of the matched ticket and the tile of one with no sheet'); void strip;
  eq(await p.card('main').locator('.tl-badge, [data-mark="blocked"]').count(), 0, 'no badge and no blocked mark on the tile');
});
await step('05 a ticket at round 4 with an n: Needs you first, the tile blocked and You, the quick look', async () => {
  if (!OLD) { for (const r of [1, 2, 3, 4]) { const x = await add(KEY.stuck, r, { 1: 'y', 2: 'n', 3: 'y' }); must(x.status === 200, `round ${r}: ${x.status}`); } }
  await p.refresh(); await p.show('stuck'); await p.shot('05-stuck'); if (await oldOnly('05')) { await p.shut(); return; }
  const first = await page.evaluate(() => { const s = document.querySelector('.panel.open .pbody').children[0]; return [s.dataset.cat, s.innerText]; }); eq(first[0], 'needs', 'the first section'); must(first[1].includes('Testing') && first[1].includes('Round 4, 2 of 3 match') && first[1].includes(L2), first[1]); must(!/Say:/.test(first[1]), 'no word to say');
  eq(await heads(), 'Round 4: 2 of 3 match', 'the head'); await p.shut();
  const c = p.card('stuck'); eq(await c.locator('.cmark[data-mark="blocked"]').count(), 1, 'the blocked icon'); eq((await c.locator('.cwho').innerText()).trim(), 'You', 'whose move'); must(await c.evaluate((n) => n.classList.contains('blocked')), 'the red edge'); await p.shot('05-stuck-tile');
  await page.mouse.move(960, 4); await page.waitForTimeout(500); await c.locator('.ctitle').hover(); await page.locator('.quickpop .quick').waitFor({ timeout: 5000 }); const q = await page.locator('.quickpop .quick').innerText(); eq(q.split('Testing: round 4, 2 of 3 match').length - 1, 1, 'the quick look says it once'); must(!q.includes('Blocked: Testing'), q); await p.shot('05-stuck-look'); await page.mouse.move(960, 4);
});
await step('06 line 2 reworded after the match: no badge, the note, the old rows kept', async () => {
  if (!OLD) { const v = await rev(KEY.main); const r = await send(KEY.main, { sheetBase: v, fields: { expectedSheet: [SHEET[0], { n: 2, expected: 'Add with a name puts one more row in the list and the count reads 4' }, SHEET[2]] } }); must(r.status === 200, `the reword: ${r.status}`); }
  await p.refresh(); await p.show('main'); await p.shot('06-sheet-changed'); if (await oldOnly('06')) return;
  eq(await page.locator('.panel.open .tl-badge').count(), 0, 'no badge'); eq((await text(`${T} .tl-note`)).trim(), 'Sheet changed after round 2', 'the note'); eq(await heads(), '3 lines, not tested yet', 'the head'); eq(await marksOf(), ['notrun', 'notrun', 'notrun'], 'the marks');
  eq((await page.locator(`${T} details[data-fold="tl:earlier"] summary`).innerText()).trim(), 'Earlier rounds (2)', 'the old rows'); await p.shut();
});
await step('07 the Flow tab: the matched ticket says TESTING SUCCESSFUL 3 OF 3 and its test step is closed; a mismatch says its round', async () => {
  if (!OLD) { for (const r of [1, 2]) { const x = await add(KEY.done, r, r === 1 ? { 1: 'y', 2: 'n', 3: 'y' } : { 1: 'y', 2: 'y', 3: 'y' }); must(x.status === 200, `done round ${r}`); } const y = await add(KEY.mis, 1, { 1: 'y', 2: 'n', 3: 'y' }); must(y.status === 200, 'mis round 1'); }
  await p.refresh(); await page.click('#flowTab'); await page.waitForSelector('.fgraph', { timeout: 20000 }); if (await page.$('[data-show="all"]')) await page.click('[data-show="all"]'); await page.waitForSelector('.fnode', { timeout: 20000 }); await page.waitForTimeout(2500);
  await page.screenshot({ path: join(SHOTS, '07-graph.png') }); await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light')); await page.screenshot({ path: join(SHOTS, '07-graph-day.png') }); await page.evaluate(() => document.documentElement.removeAttribute('data-theme')); if (await oldOnly('07')) return;
  const words = (await page.$$eval('.fgraph text', (a) => a.map((x) => x.textContent))); must(words.includes('TESTING SUCCESSFUL 3 OF 3'), `the matched words: ${words.filter((w) => /TEST|ROUND/.test(w))}`); must(words.includes('ROUND 1: 2 OF 3 MATCH'), 'the mismatch words');
  // the r14 look of the live desk, one test agent and two ended run agents, drawn with the groups: every card of the two tickets is read from the drawn page (words, aria, hover)
  const BAD = /waits for|not started/i; const cards = await page.$$eval('.fgraph [data-node], .fgraph [data-group]', (a) => a.map((n) => ({ id: n.dataset.node || n.dataset.group, aria: n.getAttribute('aria-label') || '', text: [...n.querySelectorAll('text')].map((t) => t.textContent).join(' | ') })));
  for (const [key, word, say] of [[KEY.done, 'TESTING SUCCESSFUL 3 OF 3', 'all lines match'], [KEY.mis, 'ROUND 1: 2 OF 3 MATCH', 'not all lines match yet']]) {
    const mine = cards.filter((c) => c.id.includes(key)); const withWord = mine.filter((c) => c.text.includes(word)); must(withWord.length > 0, `${key}: no drawn card carries "${word}"; cards: ${mine.map((c) => c.text.slice(0, 40)).join(' // ')}`);
    for (const c of mine.filter((x) => /^stage:/.test(x.id) && /:(test|run)/.test(x.id))) { must(c.text.includes(say) || c.aria.includes(say), `${c.id}: the words say neither "${say}" in the text nor in the aria label: ${c.text} / ${c.aria}`); must(!BAD.test(c.text) && !BAD.test(c.aria), `${c.id}: still says the step waits: ${c.text} / ${c.aria}`); }
    const pick = mine.find((c) => !/^group:/.test(c.id) && /^stage:/.test(c.id) && /:(test|run)/.test(c.id)) ?? mine.find((c) => !/^group:/.test(c.id) && c.text.includes(word)); // a group card has no hover card
    if (!pick) { console.log(`info: ${key}: every card with the word is a group; no hover to read`); continue; }
    const card = page.locator('.fgraph [data-node]').filter({ has: page.locator('xpath=self::*') }).and(page.locator(`[data-node="${pick.id}"]`)).first(); await card.scrollIntoViewIfNeeded(); await page.mouse.move(960, 600); await page.waitForTimeout(300); await card.hover(); await page.waitForSelector('.fhover:not([hidden])', { timeout: 5000 }).catch(() => { throw new Error(`${key}: no hover card on ${pick.id}`); });
    const rows = await page.$$eval('.fhover:not([hidden]) .fhrow', (a) => a.map((r) => [r.querySelector('.fhk')?.textContent, r.querySelector('.fhv')?.textContent])); const doing = rows.find((r) => r[0] === 'Doing')?.[1] ?? '';
    must(!BAD.test(doing), `${key}: the hover on ${pick.id} says "${doing}" beside a round`); if (/^stage:/.test(pick.id)) must(doing.includes(say), `${key}: the hover Doing line on ${pick.id} says "${doing}", want "${say}"`);
    await page.mouse.move(960, 4); await page.waitForTimeout(400);
  }
  await page.locator('.zfit').first().click(); for (let i = 0; i < 2; i++) await page.locator('[aria-label="Zoom out"]').first().click(); await page.waitForTimeout(800); /* Fit stops at 85 percent, so the last column stays cut; two presses of zoom out show it whole */ await page.mouse.move(960, 600); await page.waitForTimeout(300); await page.screenshot({ path: join(SHOTS, '07-graph-r14.png') }); await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light')); await page.screenshot({ path: join(SHOTS, '07-graph-r14-day.png') }); await page.evaluate(() => document.documentElement.removeAttribute('data-theme'));
  const done = await page.$$eval('.fnode', (a, k) => a.filter((n) => n.dataset.node?.startsWith(`stage:${k}:`) && /:(test|run)/.test(n.dataset.node)).map((n) => n.getAttribute('class')), KEY.done); must(done.every((c) => /\bs-done\b/.test(c)), `closed steps: ${done}`);
  const open = await page.$$eval('.fnode', (a, k) => a.filter((n) => n.dataset.node?.startsWith(`stage:${k}:`) && /:(test|run)/.test(n.dataset.node)).map((n) => n.getAttribute('class')), KEY.mis); must(open.every((c) => !/\bs-done\b/.test(c)), `the mismatch stays open: ${open}`);
  await page.click('#deskTab');
});
await page.click('#deskTab').catch(() => {}); // back to the Board, also when step 07 stopped on the Flow tab
await step('08 a guest: no Testing block, and no answer holds the sheet, a seen text, a verdict or a picture path', async () => {
  const q = await open(OUT, { who: 'guest1' }); const bodies = []; q.page.on('response', async (r) => { if (/\/api\//.test(r.url())) bodies.push(await r.text().catch(() => '')); });
  for (const k of ['main', 'stuck', 'done']) { await q.show(k); eq(await q.page.locator('.panel.open [data-role="testing"]').count(), 0, `${k}: no block`); eq(await q.page.locator('.panel.open .tl-badge').count(), 0, `${k}: no badge`); const first = await q.page.evaluate(() => document.querySelector('.panel.open .pbody').children[0].dataset.cat); must(first !== 'needs' || k === 'none', `${k}: no Needs you for the loop`); if (k === 'stuck') await q.shot('08-guest'); }
  await q.shut(); await q.refresh(); const got = await q.page.evaluate(async (keys) => { const out = []; for (const u of ['/api/board', ...keys.map((k) => `/api/tickets/${k}`), '/api/flow?window=48h']) { try { out.push(await (await fetch(u)).text()); } catch { out.push(''); } } return out; }, [KEY.main, KEY.stuck, KEY.done]);
  const all = [...bodies, ...got].join('\n'); const bad = [L2, SEEN_N, 'expectedSheet', 'testRuns', 'testVerdict', '"testing"', PICS, 'r1-2.png', 'r4 line'].filter((w) => all.includes(w)); eq(bad, [], 'words of the loop in a guest answer'); must(got.join('').length > 500, 'the guest got real answers'); await q.ctx.close();
});
await step('09 keys: Tab reaches a Testing fold and Enter opens it', async () => {
  await p.show('stuck'); await page.evaluate(() => { document.querySelector('.panel.open .phead button').focus(); }); let hit = false;
  for (let i = 0; i < 80 && !hit; i++) { await page.keyboard.press('Tab'); hit = await page.evaluate(() => { const a = document.activeElement; return a?.tagName === 'SUMMARY' && /^tl:/.test(a.parentElement?.dataset?.fold ?? ''); }); }
  must(hit, 'Tab never came to a fold of the Testing block'); const was = await page.evaluate(() => document.activeElement.parentElement.open); await page.keyboard.press('Enter'); await page.waitForTimeout(200); eq(await page.evaluate(() => document.activeElement.parentElement.open), !was, 'Enter opens it'); await p.shot('09-keys'); await p.shut();
});
await step('10 working area: the first section starts at 162 px or less; 15 matched lines are under 120 px high', async () => {
  if (!OLD) { const x = await add(KEY.big, 1, Object.fromEntries(BIG.map((l) => [l.n, 'y']))); must(x.status === 200, `15 lines: ${x.status} ${JSON.stringify(x.body).slice(0, 200)}`); }
  await p.refresh(); await p.show('big'); const m = await page.evaluate(() => { const s = document.querySelector('.panel.open .pbody').children[0]; const t = document.querySelector('.panel.open [data-role="testing"]'); return { top: Math.round(s.getBoundingClientRect().top), cat: s.dataset.cat, h: t ? Math.round(t.getBoundingClientRect().height) : null }; });
  console.log(`info: the first section (${m.cat}) starts at ${m.top} px of 1080, the Testing block of 15 lines is ${m.h} px high`); must(m.top <= 162, `the first section starts at ${m.top} px, limit 162`); await p.shot('10-big'); if (await oldOnly('10')) return;
  must(m.h !== null && m.h < 120, `the block of 15 matched lines is ${m.h} px high, limit 120`); await p.shut();
});
await step('11 no error on any page', async () => eq(errors, [], 'page errors'));

// ---- before and after (24 Dec rule): the shots of a run on the base, joined with these ----
if (E.DESK_E2E_JOIN) {
  const sha = (dir) => { try { return execFileSync('git', ['-C', dir, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim(); } catch { return 'unknown'; } };
  const BEFORE = E.DESK_E2E_BASE_SHA || sha(resolve(E.DESK_E2E_JOIN, '..', '..', '..')), AFTER = E.DESK_E2E_HEAD_SHA || sha(FROM); mkdirSync(join(SCR, 'join'), { recursive: true });
  for (const [name, left, right] of [['testing-block', '04-matched', '04-matched'], ['needs-you', '05-stuck', '05-stuck'], ['graph-stage', '07-graph', '07-graph']]) {
    const a = join(E.DESK_E2E_JOIN, `${left}.png`), b = join(SHOTS, `${right}.png`); if (!existsSync(a) || !existsSync(b)) { console.log(`info: no pair for ${name}`); continue; }
    const c = await browser.newContext({ viewport: { width: 1920, height: 1080 } }); const pg = await c.newPage(); const img = (f) => `data:image/png;base64,${readFileSync(f).toString('base64')}`;
    await pg.setContent(`<body style="margin:0;display:grid;grid-template-columns:1fr 1fr;font:600 22px sans-serif;background:#fff"><figure style="margin:0"><figcaption style="padding:8px">Before ${BEFORE}</figcaption><img style="width:100%" src="${img(a)}"></figure><figure style="margin:0"><figcaption style="padding:8px">After ${AFTER}</figcaption><img style="width:100%" src="${img(b)}"></figure></body>`);
    await pg.screenshot({ path: join(SCR, 'join', `${name}.png`), fullPage: true }); await c.close(); console.log(`joined ${name}`);
  }
}
await browser.close(); for (const s of servers) { s.closeAllConnections(); s.close(); }
console.log(`shots in ${SHOTS}${OLD ? ' (old desk: pictures only)' : ''}`); console.log(`steps passed: ${passed} of ${total}`); process.exit(passed < total ? 1 : 0);

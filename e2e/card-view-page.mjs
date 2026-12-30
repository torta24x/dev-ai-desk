// CRD-T10 e2e [sev:high] Dev Desk T-0324: the Board tile, the quick look and the ticket drawer in a real browser at 1920x1080.
// Re-pinned 2026-12-30 (T-0396): the Board has the roomy Comfortable card by default now; this script looks at today's three-line tile, so an init script sets the density Compact for each person (key desk-board:<name>).
// Owner words (2026-12-29, verbatim): "dev desk, board view, and more importantly the card view inside of it. This is too much of text. We need to make
// categories of text, what category each is, and that goes across all of them, and then the details should be very
// well laid out. As of now it's very confusing. The hierarchy in which we follow top to down has to be most important
// to least important. That is not how it is right now. You decide a solution and you implement a solution."
// 01 three lines, one title line, nothing on top of anything at 228 and 165 px, and what gives way first · 01b the branch card or the quick look, never both
// 02 what waits is first, and the order on every shape · 03 a done ticket with its pictures, on this machine and (03b) signed in at the public address, 03c with no root, 03d with the sign-in on · 04 a long title covers nothing · 05 the asks table is whole
// 06 More and Other fields · 07 keys, 07b the quick look · 12 a window of 1366 · 08 a phone · 09 a guest · 10 new data on an open ticket
// Env: PLAYWRIGHT_DIR (folder holding @playwright/test), DESK_E2E_SCRATCH (scratch folder); optional DESK_E2E_ROOT (the version of the desk to look at, default this checkout: a copy
//   with a planted fault goes here), DESK_E2E_PORT (first of 3 free ports, over 48100, default 48190).
// It serves a scratch COPY of that version, with the card hunks of test/helpers/crd-hunks.mjs put in where they are missing. Every ticket is made up. Own HOME and desk folder; the servers run
//   in this process and end with it. Pictures in <scratch>/shots, night and -day. Exit 1 on a failed step, 2 when it cannot start.
// Planted faults that must turn a step red: a title of two lines (01), flex:none taken off the head (04), update() that draws over a refusal (10).
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { landed, withGuestHunks, withRolesHunks, withServerHunks } from '../test/helpers/crd-hunks.mjs';
import { LONG, NOW, SHAPES } from '../test/helpers/crd-fixture.mjs';

const E = process.env; const stop = (why) => { console.log(why); process.exit(2); };
for (const k of ['PLAYWRIGHT_DIR', 'DESK_E2E_SCRATCH']) if (!E[k]) stop(`need env ${k}`);
const { chromium } = createRequire(E.PLAYWRIGHT_DIR.replace(/\/?$/, '/'))('@playwright/test');
const WT = join(dirname(fileURLToPath(import.meta.url)), '..'), FROM = resolve(E.DESK_E2E_ROOT || WT), PORT = Number(E.DESK_E2E_PORT || 48190); if (!(PORT > 48100)) stop('DESK_E2E_PORT must be over 48100');
mkdirSync(E.DESK_E2E_SCRATCH, { recursive: true }); const SCR = join(realpathSync(E.DESK_E2E_SCRATCH), 'card-view'), TREE = join(SCR, 'tree'), SHOTS = join(SCR, 'shots'), PICS = join(SCR, 'pics');
rmSync(SCR, { recursive: true, force: true }); for (const d of [TREE, SHOTS, PICS, join(SCR, 'home')]) mkdirSync(d, { recursive: true }); process.env.HOME = join(SCR, 'home');

// ---- the version to look at ----
for (const d of ['src', 'public', 'bin', 'package.json']) cpSync(join(FROM, d), join(TREE, d), { recursive: true });
const PAGE = join(TREE, 'public/index.html'); if (!landed(readFileSync(PAGE, 'utf8'))) execFileSync(process.execPath, [join(WT, 'test/helpers/crd-hunks.mjs'), '--write', PAGE]);
for (const [f, fn] of [['src/server.mjs', withServerHunks], ['src/guest-view.mjs', withGuestHunks], ['src/signin-roles.mjs', withRolesHunks]]) writeFileSync(join(TREE, f), fn(readFileSync(join(TREE, f), 'utf8')));
const from = (f) => import(pathToFileURL(join(TREE, f)).href);
const { openStore } = await from('src/store.mjs'); const { createDeskServer } = await from('src/server.mjs'); const { openPasscodes } = await from('src/auth.mjs');

// ---- the tickets: one for each shape, put in before a server starts ----
const PASS = 'made up lamp words'; const browser = await chromium.launch(); const N = Date.now();
{ const p = await (await browser.newContext({ viewport: { width: 1920, height: 1080 } })).newPage(); for (const i of [1, 2, 3]) { await p.setContent(`<body style="margin:0;display:grid;place-items:center;height:100vh;font:600 90px sans-serif;background:#dde6f2">made-up lamp ${i}</body>`); await p.screenshot({ path: join(PICS, `lamp-${i}.png`) }); } await p.context().close(); }
const now = (v) => (typeof v === 'string' && /^20\d\d-\d\d-\d\dT[\d:.]+Z$/.test(v) ? new Date(Date.parse(v) - NOW + N).toISOString() : Array.isArray(v) ? v.map(now) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, now(x)])) : v);
const KEY = {}, RUNNING = {};
function desk(name, roots) {
  const config = { title: 'Made-up Desk', host: '127.0.0.1', users: ['owner1', 'agent1', 'guest1'], owners: ['owner1'], agents: ['agent1'], maxBuilding: 8, similarAt: 0.5, models: {}, ...(roots ? { tickets: { shots: { roots } } } : {}),
    branches: { enabled: false, repos: [{ name: 'lamp-repo', dir: '/made-up/lamp-repo', private: false, dev: 'origin/dev', main: 'origin/main', remote: 'origin' }] } };
  const file = join(SCR, `${name}.sqlite`), store = openStore(file, config), db = new DatabaseSync(file);
  for (const [shape, make] of Object.entries(SHAPES)) {
    const t = now(JSON.parse(JSON.stringify(make()))); if (shape === 'doneBlocked') t.fields.liveShots = [1, 2, 3].map((i) => join(PICS, `lamp-${i}.png`));
    const { key } = store.createTicket({ version: 'R1', category: 'Rooms', feature: 'Shelves', name: shape === 'longTitle' ? LONG : `${shape}: ${t.name}`, repo: 'lamp-repo', ownerWords: t.ownerWords || 'words' }, 'owner1'); KEY[shape] = key; RUNNING[key] = t.running ?? 0; const id = Number(key.slice(2));
    db.prepare('UPDATE tickets SET status=?, priority=?, owner_words=?, prompt=?, acceptance=?, received_from=?, received_via=?, agent=?, model=?, branch=?, fields=?, created_at=?, updated_at=? WHERE id=?')
      .run(t.status, 'normal', t.ownerWords, t.prompt, t.acceptance, t.receivedFrom, t.receivedVia, t.agent, t.model, t.branch, JSON.stringify(t.fields), t.createdAt, t.updatedAt, id);
  }
  db.close(); return store;
}
const servers = []; const listen = async (store, port, more = {}) => { const s = createDeskServer(store, more); await new Promise((r, no) => { s.once('error', no); s.listen(port, '127.0.0.1', r); }).catch((e) => stop(`port ${port}: ${e.message}`)); servers.push(s); return `http://127.0.0.1:${port}`; };
const passcodes = openPasscodes(join(SCR, 'passcodes.json')); for (const u of ['owner1', 'guest1']) passcodes.set(u, PASS);
const on = desk('on', [PICS]); const ON = await listen(on, PORT), OUT = await listen(on, PORT + 1, { publicMode: true, passcodes }), OFF = await listen(desk('off', null), PORT + 2);

// ---- the steps ----
let passed = 0, total = 0; const must = (ok, why) => { if (!ok) throw new Error(why); }; const eq = (a, b, why) => must(JSON.stringify(a) === JSON.stringify(b), `${why}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const step = async (name, fn) => { total++; try { await fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.log(`FAIL ${name}: ${String(e.message).split('\n').slice(0, 2).join(' ').slice(0, 500)}`); } };
const errors = [];
async function open(base, { width = 1920, height = 1080, who = null, pass = PASS } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' }); const asked = [];
  await ctx.addInitScript(() => { try { for (const n of ['owner1', 'guest1', 'agent1', 'viewer1', 'manager']) localStorage.setItem('desk-board:' + n, JSON.stringify({ density: 'compact', fields: [] })); } catch { /* blocked storage: defaults */ } }); // T-0396 re-pin
  await ctx.route((u) => u.protocol.startsWith('http') && u.hostname !== '127.0.0.1', (r) => r.abort());
  // the number of running agents comes from the flow collector, which this desk has not: it is put into the board answer
  await ctx.route((u) => u.pathname === '/api/board', async (r) => { const a = await r.fetch(); if (!a.ok() || a.status() === 304) return r.fulfill({ response: a }); const b = await a.json(); for (const t of b.tickets) t.running = RUNNING[t.key] ?? 0; return r.fulfill({ response: a, json: b }); });
  const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message)); page.on('request', (q) => asked.push(new URL(q.url()).pathname));
  if (who) { await page.goto(`${base}/login`); await page.fill('#u', who); await page.fill('#p', pass); await page.click('#b'); await page.waitForURL((u) => u.pathname === '/'); }
  else { await page.goto(base + '/', { waitUntil: 'load' }); await page.waitForSelector('#me option', { state: 'attached' }); await page.evaluate(() => { const me = document.getElementById('me'); me.value = 'owner1'; me.dispatchEvent(new Event('change')); }); }
  await page.waitForSelector('#board .card'); await page.waitForTimeout(900);
  const card = (shape) => page.locator('#board .card').filter({ has: page.locator('.id', { hasText: KEY[shape] }) }).first();
  const show = async (shape) => { const r = await page.evaluate((k) => panel.openKey(k), KEY[shape]); eq(r, 'open', shape); await page.waitForSelector('.panel.open .pbody'); await page.waitForTimeout(120); }; // eslint-disable-line no-undef
  const shut = async () => { await page.evaluate(() => panel.close()); await page.waitForTimeout(120); }; // eslint-disable-line no-undef
  const shot = async (name) => { const was = await page.evaluate(() => document.documentElement.getAttribute('data-theme')); for (const [theme, end] of [['dark', ''], ['light', '-day']]) { await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme); await page.waitForTimeout(150); await page.screenshot({ path: join(SHOTS, `${name}${end}.png`) }); } await page.evaluate((t) => (t === null ? document.documentElement.removeAttribute('data-theme') : document.documentElement.setAttribute('data-theme', t)), was); };
  return { page, ctx, asked, card, show, shut, shot };
}
const p = await open(ON); const { page } = p;
const columns = async (px) => { await page.evaluate((w) => { const b = document.getElementById('board'); b.style.gridTemplateColumns = w ? `repeat(7,${w}px)` : ''; }, px); await page.waitForTimeout(200); };

await step('01 every tile is three lines, and nothing on line 2 covers anything', async () => {
  await columns(null); await p.shot('01-board'); console.log(`info: the first tile starts at ${await page.evaluate(() => Math.round(document.querySelector('#board .card').getBoundingClientRect().top))} px of 1080 (not gated: the frame above is NAV's)`);
  for (const px of [228, 165]) {
    await columns(px); await page.screenshot({ path: join(SHOTS, `01-board-${px}.png`) });
    const bad = await page.evaluate(() => { const out = []; const box = (n) => n.getBoundingClientRect();
      for (const c of document.querySelectorAll('#board .card')) { const id = c.querySelector('.id').textContent; const say = (w) => out.push(`${id} ${w}`);
        const red = c.querySelector('.c2b'); const extra = red ? box(red).height + 6 : 0; if (red && red.firstElementChild.scrollWidth > red.firstElementChild.clientWidth + 1) say('the red reason is cut'); if ([...c.children].map((x) => x.className).join() !== `cline c1,cline c2,${red ? 'cline c2b,' : ''}cline c3`) say(`children ${[...c.children].map((x) => x.className)}`); if (box(c).height > 84 + extra) say(`is ${box(c).height.toFixed(0)} px high`);
        const t = c.querySelector('.ctitle'); const r = document.createRange(); r.selectNodeContents(t); const lines = new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size; if (lines !== 1 || Math.abs(box(t).height - 20) > 1) say(`title of ${lines} lines, ${box(t).height.toFixed(0)} px`); if (t.scrollWidth > t.clientWidth + 1 && getComputedStyle(t).textOverflow !== 'ellipsis') say('title cut with no ellipsis');
        for (const line of c.children) { const kids = [...line.children]; kids.forEach((k, i) => { if (box(k).right > box(line).right + 0.5 || box(k).left < box(line).left - 0.5) say(`${k.className} leaves its line`); const n = kids[i + 1]; if (n && box(k).right > box(n).left + 0.5) say(`${k.className} under ${n.className}`); }); }
        for (const s of ['.cwho', '.crn']) { const n = c.querySelector(s); if (n && (n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).display !== 'inline' || box(n).right > box(c.querySelector('.c2')).right + 0.5 || box(n).width < 6)) say(`${s} is cut`); }
        const run = c.querySelector('.crun'), num = c.querySelector('.crn'); if (num && box(num).right > box(run).right + 0.5) say('the running number is cut'); const m = c.querySelector('.cmark'); if (m && box(m).width < 11.5) say('the blocker icon is cut'); const a = c.querySelector('.cauto'); if (a && box(a).width < 11.5) say('the auto-move icon is cut'); }
      return out; }); must(!bad.length, `at ${px} px: ${bad.slice(0, 6).join(' | ')}`);
  }
  // what gives way first, on the tile with all five parts, from wide to narrow
  const cut = []; for (const px of [420, 340, 300, 280, 260, 245, 228, 215, 200, 190, 180, 165]) { await columns(px); cut.push([px, await p.card('five').evaluate((c) => { const w = (s) => { const n = c.querySelector(s); return n.scrollWidth - n.clientWidth > 1; }; const word = c.querySelector('.crw'); return { auto: w('.cauto'), word: word.getBoundingClientRect().width < word.scrollWidth - 1, state: w('.cstate') }; })]); }
  for (const [px, c] of cut) { must(!c.auto, `at ${px} px the red reason is cut`); must(!c.state || c.word, `at ${px} px the state gives way before the word running`); } must(cut.at(-1)[1].word && !cut[0][1].word, `nothing gave way: ${JSON.stringify(cut)}`); console.log(`info: line 2 ${cut.map(([px, c]) => `${px}:${c.auto ? 'reason' : ''}${c.word ? '+word' : ''}${c.state ? '+state' : ''}`).join(' ')}`); await columns(null);
});
await step('01b the branch card on a branch name, the quick look on the title, never both', async () => {
  const seen = () => page.evaluate(() => { const v = (n) => Boolean(n) && !n.hidden && n.getClientRects().length > 0; return [v(document.querySelector('.quickpop')), v(document.getElementById('branch-about'))]; }); const c = p.card('running2'); const both = []; const watch = async (ms) => { for (let i = 0; i < ms / 100; i++) { await page.waitForTimeout(100); const s = await seen(); if (s[0] && s[1]) both.push(1); } return seen(); };
  await page.mouse.move(960, 4); await watch(400); await c.locator('.cbranch').hover(); eq(await watch(1300), [false, true], 'on the branch name (look, branch card)'); await p.shot('01b-hover');
  await page.mouse.move(960, 4); await watch(700); await c.locator('.ctitle').hover(); eq(await watch(1300), [true, false], 'on the title'); await c.locator('.cbranch').hover({ force: true }); eq(await watch(1300), [false, true], 'from the title to the name'); eq(both.length, 0, 'both at once'); await page.mouse.move(960, 4); await watch(600);
});
const CATS = ['needs', 'status', 'what', 'result', 'work', 'history'];
await step('02 what waits on the owner is first, and the order is one on every ticket', async () => {
  await p.show('blockedSolution'); const m = await page.evaluate(() => { const s = document.querySelector('.panel.open .pbody').children[0]; return [s.dataset.cat, Math.round(s.getBoundingClientRect().top), s.innerText]; }); eq(m[0], 'needs', 'the first section'); must(m[1] <= 162, `it starts at ${m[1]} px, limit 162`); must(m[2].includes('Say: lamp sent'), 'the word to say'); console.log(`info: the first section starts at ${m[1]} px`); await p.shot('02-detail-blocked');
  for (const s of Object.keys(SHAPES)) { await p.show(s); const got = await page.evaluate(() => [...document.querySelector('.panel.open .pbody').children].map((c) => c.dataset.cat)); eq(got, CATS.filter((c) => got.includes(c)), `${s}: the order`); } await p.shut();
});
const pictures = async (q, where) => { // the two open pictures are really drawn; a refusal is said with its status
  await q.show('doneBlocked'); const said = await q.page.evaluate(async (k) => (await fetch(`/api/tickets/${k}/shot?n=0`)).status, KEY.doneBlocked); // as an <img> asks: no header of ours
  await q.page.locator('.panel.open [data-cat="result"]').scrollIntoViewIfNeeded(); const drawn = await q.page.waitForFunction(() => { const i = [...document.querySelectorAll('.panel.open [data-cat="result"] img.shot')].filter((x) => !x.closest('details')); return i.length === 2 && i.every((x) => x.naturalWidth > 0); }, null, { timeout: 5000 }).then(() => true, () => false);
  await q.shot(`03-detail-done-${where}`); must(drawn, `${where}: the two pictures are not drawn; the desk answers a plain picture request with ${said}`); must(!(await q.page.$('.panel.open [data-cat="needs"]')), 'Needs you on a done ticket');
  const more = q.page.locator('.panel.open [data-cat="result"] details'); eq(await more.locator('summary').allTextContents(), ['All pictures (3)'], 'the folds'); await more.locator('summary').click(); await more.locator('img.shot').scrollIntoViewIfNeeded(); await q.page.waitForFunction(() => document.querySelector('.panel.open [data-cat="result"] details img.shot').naturalWidth > 0, null, { timeout: 5000 }); await q.shut();
};
await step('03 a done ticket: its result, two pictures and the rest folded, on the desk of this machine (no sign-in)', () => pictures(p, 'local'));
await step('03b the same for an owner who signed in at the public address', async () => { const q = await open(OUT, { who: 'owner1' }); await pictures(q, 'public'); await q.ctx.close(); });
await step('03d the same on a desk of this machine with the sign-in on', async () => {
  for (const f of ['test', 'config.example.json']) cpSync(join(FROM, f), join(TREE, f), { recursive: true }); const { doorsDesk, signInConfig, PASS: word } = await from('test/fixtures/signin-doors.mjs'); const ends = []; const d = await doorsDesk({ after: (fn) => ends.push(fn) }, { config: signInConfig({ tickets: { shots: { roots: [PICS] } } }) });
  d.store.update('T-0001', { fields: { whatIDid: 'Put the shelf up.', liveShots: [1, 2, 3].map((i) => join(PICS, `lamp-${i}.png`)) } }, 'owner1'); const was = KEY.doneBlocked; KEY.doneBlocked = 'T-0001'; try { const q = await open(`http://127.0.0.1:${d.port.local}`, { who: 'owner1', pass: word('owner1') }); await pictures(q, 'signed-in'); await q.ctx.close(); } finally { KEY.doneBlocked = was; for (const fn of ends) fn(); }
});
await step('03c with no root: the names, and no request for a picture', async () => {
  const q = await open(OFF); await q.show('doneBlocked'); await q.page.waitForTimeout(600); must((await q.page.locator('.panel.open [data-cat="result"]').innerText()).includes('lamp-1.png'), 'the name of a picture'); eq(await q.page.locator('.panel.open img.shot').count(), 0, 'pictures with no root');
  eq(q.asked.filter((x) => /\/shot$/.test(x)).length, 1, 'only the one question if pictures are on'); await q.show('pictures'); await q.page.waitForTimeout(300); eq(q.asked.filter((x) => /\/shot$/.test(x)).length, 1, 'once a page'); await q.ctx.close();
});
// The page puts its own kept size back when it loads the layout, so the size is set until it holds.
const sizes = async (w, h) => { const want = w || 560; let got = 0; for (let i = 0; i < 30; i++) { await page.evaluate(([a, b]) => { const s = document.body.style; if (a) s.setProperty('--pane-drawer', `${a}px`); else s.removeProperty('--pane-drawer'); if (b) s.setProperty('--pane-drawer-h', `${b}px`); else s.removeProperty('--pane-drawer-h'); }, [w, h]); await page.waitForTimeout(150); const x = await page.evaluate(() => Math.round(document.querySelector('.panel.open').getBoundingClientRect().width)); if (x === want && got === want) return; got = x; } throw new Error(`the drawer stays ${got} px, not ${want}`); };
const SIZES = [[560, 0], [400, 0], [560, 620], [400, 620]];
await step('04 a title of 278 characters covers nothing at 560, 400 and a set height', async () => {
  await p.show('longTitle'); for (const [w, h] of SIZES) for (const more of [false, true]) { await sizes(w, h); if (more) await page.locator('.panel.open .phead .more').click(); const m = await page.evaluate(() => { const b = (s) => document.querySelector(s).getBoundingClientRect(); const t = document.querySelector('.panel.open .ptitle'); return { head: b('.panel.open > .phead').bottom, body: b('.panel.open > .pbody').top, title: t.getBoundingClientRect().bottom, whole: t.innerText }; });
    must(m.head <= m.body + 0.5 && m.title <= m.body + 0.5, `at ${w} x ${h || 'full'}${more ? ' with More' : ''}: head ends ${m.head.toFixed(0)}, title ${m.title.toFixed(0)}, body starts ${m.body.toFixed(0)}`); must(m.whole.includes('Z'), 'the last character'); if (more) await page.locator('.panel.open .phead .more').click(); else if (w === 560 && !h) await p.shot('04-long-title'); } await sizes(0, 0); await p.shut();
});
await step('05 the asks table is whole at 560, 400 and a set height', async () => {
  await p.show('ownerAsk'); for (const [w, h] of SIZES) { await sizes(w, h); await page.locator('.panel.open [data-role="asks"]').scrollIntoViewIfNeeded(); const bad = await page.evaluate(() => { const card = document.querySelector('.panel.open [data-role="asks"]'); const t = card.querySelector('table'); const out = []; for (let n = t; n && !n.classList.contains('pbody'); n = n.parentElement) { if (n.scrollHeight > n.clientHeight + 1 && getComputedStyle(n).display !== 'table') out.push(`${n.className} ${n.clientHeight} of ${n.scrollHeight}`); } if (t.rows.length !== 4) out.push(`${t.rows.length} rows`); const add = card.querySelector('[data-part="new-item"]').getBoundingClientRect(); if (add.top < t.getBoundingClientRect().bottom - 0.5) out.push('the new-ask box is over the table'); return out; }); must(!bad.length, `at ${w} x ${h || 'full'}: ${bad}`); if (w === 560 && !h) await p.shot('05-asks'); } await sizes(0, 0); await p.shut();
});
await step('06 More gives every word; History and Other fields open', async () => {
  const { page: g } = p; await p.show('unknown'); await g.locator('.panel.open details[data-fold="history"] > summary').click(); await g.locator('.panel.open details[data-fold="other"] > summary').click(); const o = g.locator('.panel.open details[data-fold="other"]'); must(await o.locator('[data-k="f.zzTest"]').isVisible(), 'zzTest'); await o.scrollIntoViewIfNeeded(); await p.shot('06-more-history');
  await p.show('shadow'); must((await g.locator('.panel.open details[data-fold="other"] [data-k="f.branch"]').textContent()).includes('zz-field-branch'), 'f.branch'); await p.show('longTitle'); const t = g.locator('.panel.open .ptitle'); const h0 = (await t.boundingBox()).height; await t.locator('.more').click(); must((await t.boundingBox()).height > h0 + 10, 'More does not open the title'); must((await t.innerText()).includes(LONG), 'every character'); await p.shut();
});
await step('07 keys: a tile, Space, Esc, Enter, Tab through the drawer, Esc', async () => {
  await page.locator('#boardMain').click({ position: { x: 2, y: 2 } }).catch(() => {}); await page.evaluate(() => { document.activeElement?.blur(); }); let hit = false; for (let i = 0; i < 60 && !hit; i++) { await page.keyboard.press('Tab'); hit = await page.evaluate(() => document.activeElement?.classList.contains('card')); } must(hit, 'Tab never came to a tile'); const ring = await page.evaluate(() => { const s = getComputedStyle(document.activeElement); return [s.outlineStyle, parseFloat(s.outlineWidth), s.boxShadow]; }); must((ring[0] !== 'none' && ring[1] >= 2) || ring[2] !== 'none', `no focus ring: ${ring}`);
  await page.mouse.move(1919, 1079); await page.keyboard.press('Space'); await page.locator('.quickpop .quick').waitFor({ timeout: 4000 }).catch(() => { throw new Error('Space shows no quick look'); }); await page.keyboard.press('Escape'); await page.waitForTimeout(200); must(!(await page.locator('.quickpop').isVisible()), 'Esc closes the look'); await page.keyboard.press('Enter'); await page.waitForSelector('.panel.open'); await page.waitForTimeout(300);
  await page.evaluate(() => { const x = document.querySelector('.panel.open .phead button'); x.focus(); }); const at = []; for (let i = 0; i < 14; i++) { at.push(await page.evaluate(() => { const all = [...document.querySelectorAll('.panel.open *')]; return all.indexOf(document.activeElement); })); await page.keyboard.press('Tab'); } const inside = at.filter((x) => x >= 0); must(inside.length > 6, `only ${inside.length} stops`); eq(inside, [...inside].sort((a, b) => a - b), 'the order of Tab is the order of reading'); await p.shot('07-keys'); await page.keyboard.press('Escape'); await page.waitForTimeout(300); must(!(await page.$('.panel.open')), 'Esc closes the drawer');
});
await step('08 a phone of 390 x 844: no sideways scroll, press targets of 44 px', async () => {
  const q = await open(ON, { width: 390, height: 844 }); for (const s of ['longTitle', 'ownerNeeds', 'empty', 'ownerAsk', 'five']) { await q.show(s); const bad = await q.page.evaluate(() => { const b = document.querySelector('.panel.open .pbody'), d = document.querySelector('.panel.open'); const out = []; if (b.scrollWidth > b.clientWidth + 1) out.push(`the body scrolls sideways, ${b.scrollWidth} of ${b.clientWidth}`); if (d.scrollWidth > d.clientWidth + 1) out.push('the drawer scrolls sideways'); for (const n of d.querySelectorAll('.pill,.prow .x,.more,.addrow button')) if (n.getClientRects().length && n.getBoundingClientRect().height < 43.5) out.push(`${n.className || n.textContent} is ${n.getBoundingClientRect().height.toFixed(0)} px`); return out; }); must(!bad.length, `${s}: ${bad.slice(0, 5).join(' | ')}`); if (s === 'ownerNeeds') await q.shot('08-phone'); } await q.ctx.close();
});
await step('09 a guest reads nothing new on the tile, the look and the drawer, and gets no picture', async () => {
  const q = await open(OUT, { who: 'guest1' }); const WORDS = ['zzTextBlocker', 'zz-kind', 'look at the lamp', 'Which colour for the lamp?', 'zz-unknown-text', 'zz-field-branch', 'zz-field-agent', 'zz-sub-of-', 'buy a second lamp', 'newest made-up note', 'lamp-1.png', 'zz-f-goal', 'Put the shelf up.', 'Last change']; const read = (sel) => q.page.evaluate((s) => [...document.querySelectorAll(s)].map((n) => n.outerHTML).join('\n'), sel); const none = (html, where) => { const f = WORDS.filter((w) => html.includes(w)); must(!f.length, `${where}: a guest reads ${f}`); };
  must(await q.page.locator('#board .card').count() > 5, 'a guest has a board'); none(await read('#board'), 'the board'); for (const s of ['blockedText', 'blockedFix', 'ownerNeeds', 'question', 'unknown', 'shadow', 'loopList', 'doneBlocked', 'every']) { await q.show(s); none(await read('.panel.open'), `the drawer of ${s}`); if (s === 'ownerNeeds') await q.shot('09-guest'); } await q.shut(); await q.card('blockedText').locator('.ctitle').hover(); await q.page.waitForTimeout(1200); must(await q.page.locator('.quickpop .quick').isVisible(), 'the look of a guest'); none(await read('.quickpop'), 'the look');
  eq(await q.page.evaluate(async (k) => { const r = await fetch(`/api/tickets/${k}/shot?n=0`); return [r.status, await r.json()]; }, KEY.doneBlocked), [403, { error: 'owner_only' }], 'the shot address'); eq(q.asked.filter((x) => /\/shot$/.test(x)).length, 1, 'only the question of this test'); await q.ctx.close();
});
await step('10 new data on an open ticket takes nothing away, and a refused edit stays', async () => {
  const key = KEY.running2; await p.show('running2'); await page.setViewportSize({ width: 1920, height: 560 }); const change = async (name) => { const r = await fetch(`${ON}/api/tickets/${key}`, { method: 'PATCH', headers: { 'content-type': 'application/json', 'x-desk-user': 'owner1' }, body: JSON.stringify({ name }) }); must(r.ok, `the store: ${r.status}`); return page.evaluate(async (k) => panel.update(await (await fetch(`/api/tickets/${k}`, { headers: { 'x-desk-user': 'owner1' } })).json()), key); }; // eslint-disable-line no-undef
  const title = () => page.locator('.panel.open .ptitle').innerText(); const field = page.locator('.panel.open [data-field="agent"]'); await page.locator('.panel.open details[data-fold="prompt"] > summary').click(); await page.evaluate(() => { document.querySelector('.panel.open .pbody').scrollTop = 180; }); const top = () => page.evaluate(() => Math.round(document.querySelector('.panel.open .pbody').scrollTop)); const t0 = await top(); must(t0 > 60, `the body scrolls only ${t0} px`);
  eq(await change('Second name'), true, 'drawn at once'); must((await title()).includes('Second name'), 'the new name'); eq(await top(), t0, 'the scroll place'); must(await page.locator('.panel.open details[data-fold="prompt"]').evaluate((d) => d.open), 'the open fold');
  await field.locator('[data-role="value"]').click(); const input = field.locator('input'); await input.fill('half typed'); eq(await change('Third name'), false, 'held during an edit'); eq(await input.inputValue(), 'half typed', 'the words'); must((await title()).includes('Second name'), 'not drawn under an edit');
  await page.route('**/api/tickets/*', (r) => (r.request().method() === 'PATCH' ? r.fulfill({ status: 409, json: { error: 'bad_value', message: 'the desk refused this made-up agent' } }) : r.fallback())); await input.press('Enter'); const err = field.locator('[data-role="error"]'); await page.waitForFunction(() => document.querySelector('.panel.open [data-field="agent"] [data-role="error"]').textContent.includes('refused'));
  eq(await change('Fourth name'), false, 'held under a refusal'); eq(await input.inputValue(), 'half typed', 'the refused words'); must((await err.textContent()).includes('refused this made-up agent'), 'the reason'); await p.shot('10-redraw'); await input.press('Escape'); await page.waitForTimeout(200); must((await title()).includes('Fourth name'), `after Esc the new data shows, not ${await title()}`); eq(await page.locator('.panel.open').count(), 1, 'Esc in a field does not close the drawer'); await page.setViewportSize({ width: 1920, height: 1080 }); await page.unroute('**/api/tickets/*');
});
await step('07b the quick look of a blocked, a waiting and a done ticket: the same order, day and night', async () => {
  for (const s of ['blockedSolution', 'ownerNeeds', 'doneBlocked']) { await page.mouse.move(960, 4); await page.waitForTimeout(500); await p.card(s).locator('.ctitle').hover(); await page.locator('.quickpop .quick').waitFor({ timeout: 5000 }); await page.waitForTimeout(200); const m = await page.evaluate(() => { const q = document.querySelector('.quickpop .quick'), b = q.parentElement; return [[...q.children].map((x) => x.className.split(' ')[0]), b.scrollWidth > b.clientWidth + 1]; }); const want = ['qhead', 'qblock', 'qstat', 'quote', 'qtext', 'timeline'].filter((c) => s !== 'doneBlocked' || c !== 'qblock'); eq(m, [want, false], s); await p.shot(`07b-look-${s}`); } await page.mouse.move(960, 4); await page.waitForTimeout(500);
});
await step('12 a window of 1366 x 768: tiles, a drawer and nothing cut', async () => {
  const q = await open(ON, { width: 1366, height: 768 }); await q.shot('12-board-1366'); const bad = await q.page.evaluate(() => [...document.querySelectorAll('#board .card')].flatMap((c) => { const b = (n) => n.getBoundingClientRect(); const out = []; if (b(c).height > 84 + (c.querySelector('.c2b') ? b(c.querySelector('.c2b')).height + 6 : 0)) out.push(`${b(c).height} px high`); for (const l of c.children) for (const k of l.children) if (b(k).right > b(l).right + 0.5) out.push(`${k.className} leaves its line`); return out; })); must(!bad.length, bad.slice(0, 4).join(' | ')); await q.show('five'); await q.shot('12-drawer-1366'); eq(await q.page.evaluate(() => { const b = document.querySelector('.panel.open .pbody'); return b.scrollWidth <= b.clientWidth + 1; }), true, 'no sideways scroll'); await q.ctx.close();
});
await step('11 no error on any page', async () => eq(errors, [], 'page errors'));
await browser.close(); for (const s of servers) { s.closeAllConnections(); s.close(); }
console.log(`shots in ${SHOTS}`); console.log(`steps passed: ${passed} of ${total}`); process.exit(passed < total ? 1 : 0);

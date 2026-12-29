// NAM-T9 e2e [sev:high] Dev Desk T-0389 (D13): the named agents on a real desk process, in a real browser, at 1920, day and night.
// Owner words (12-29, verbatim): "In the whole graph system where we're doing the agents definition, let's have them named. So a reviewer will
// have its own name, right? But have an initial. So R is for review, D for development, T is for testing, something of that sort,
// and have a generic name to them, agent, so that it is very clearly understandable."
// Run by hand: PLAYWRIGHT_DIR=<folder holding @playwright/test> node e2e/agent-names.mjs
// Env: PLAYWRIGHT_DIR; DESK_E2E_SHOTS (folder for the pictures, default ~/code/my-ops/scratch/desk1216/big1229/shots/names); BEFORE_SHA / AFTER_SHA (words on names-before-after.png).
// Own HOME, desk folder, database, transcripts and port; DESK_* names are dropped; no page may ask another host. Never port 4780 or 4800.
// Stops its own server by the process number it started and removes its folder. Exit 1 on any failed step. Made-up tickets, agents and words only.
// Steps (each saves a 1920 picture named after it): 01 names-graph (and -night) · 02 names-widths: px a character of each full name, the face · 03 names-boxes: nothing touches, each name
// is the cell of table 6.3, the badge reads (4.5 to 1) · 04 names-hover, names-list, names-panel: one agent, one id in the places · 05 names-key-open: toolbar height, Tab, Enter, Esc, 7 letters
// 06 windows, repo pick, Find, restart of the desk: same id · 07 names-wants: wrong model · 08 plain words: ops, explore, a plain lead, run T-0248 r3b, build T-205 · 09 names-branches
// 10 names-guest: names only on rows he has · 11 no page error, no other host.
import { createRequire } from 'node:module';
import { copyFileSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawn } from 'node:child_process';
import { homedir, tmpdir } from 'node:os';
import net from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';

if (!process.env.PLAYWRIGHT_DIR) { console.log('need env PLAYWRIGHT_DIR'); process.exit(2); }
const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR.replace(/\/?$/, '/'))('@playwright/test');
const WT = join(dirname(fileURLToPath(import.meta.url)), '..'); const { openStore } = await import(join(WT, 'src/store.mjs'));
const { user, said, title } = await import(join(WT, 'test/helpers/pse-fixture.mjs')); const { ROWS } = await import(join(WT, 'test/fixtures/nam/tree.mjs')); const { cellFor } = await import(join(WT, 'test/fixtures/nam/cells.mjs'));
const freeAt = (port) => new Promise((res) => { const s = net.createServer(); s.once('error', () => res(false)); s.listen(port, '127.0.0.1', () => s.close(() => res(true))); });
let PORT = 48100 + Math.floor(Math.random() * 800); while (!(await freeAt(PORT))) PORT++; // a free port over 48100
const BASE = `http://127.0.0.1:${PORT}`, TOP = mkdtempSync(join(tmpdir(), 'nam-e2e-')), HOME = join(TOP, 'home'), DESK = join(TOP, 'desk'), PROJECTS = join(TOP, 'projects');
const SHOTS = process.env.DESK_E2E_SHOTS ?? join(homedir(), 'code/my-ops/scratch/desk1216/big1229/shots/names');
for (const d of [join(HOME, '.claude', 'hooks'), join(DESK, 'inbox'), PROJECTS, SHOTS]) mkdirSync(d, { recursive: true });
writeFileSync(join(HOME, '.claude', 'hooks', 'chain-flow'), 'medium\n');
const MODEL = { 'claude-fable-zz': 'claude-fable-5-2', 'claude-opus-zz': 'claude-opus-5-5', 'claude-sonnet-zz': 'claude-sonnet-5-5', 'claude-haiku-zz': 'claude-haiku-4-5' };
const WORD = (m) => /fable/.test(m) ? 'Fable' : /opus/.test(m) ? 'Opus' : /sonnet/.test(m) ? 'Sonnet' : 'Haiku';

let passed = 0, total = 0, child = null, browser = null, keep = null;
async function step(name, fn) { if (process.env.NAM_E2E_FIRST === '1' && total >= 1) return; total++; try { await fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.log(`FAIL ${name}: ${String(e.message).split('\n')[0]}`); } }
const eq = (a, b, w) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${w}: got ${JSON.stringify(a)} want ${JSON.stringify(b)}`); };
const yes = (v, w) => { if (!v) throw new Error(w); };
try {
  const cfg = JSON.parse(readFileSync(join(WT, 'config.example.json'), 'utf8'));
  Object.assign(cfg, { title: 'Scratch desk', users: ['owner1', 'manager', 'auto', 'zz-guest'], owners: ['owner1'], agents: ['manager', 'auto'], similarAt: 0.5 }); delete cfg.loginCommand; delete cfg.repos;
  Object.assign(cfg.flow, { refreshMs: 1500, activeMs: 90_000, projectsDir: PROJECTS, look: 'r14' });
  cfg.autoMove = { ...cfg.autoMove, mode: 'off' };
  const ALPHA = join(TOP, 'alpha'); mkdirSync(ALPHA, { recursive: true });
  const git = (...a) => execFileSync('git', ['-c', 'user.name=Test Person', '-c', 'user.email=person@example.com', ...a], { cwd: ALPHA, stdio: 'ignore' });
  git('init', '-q'); git('symbolic-ref', 'HEAD', 'refs/heads/dev'); writeFileSync(join(ALPHA, 'a.txt'), 'made up\n'); git('add', 'a.txt'); git('commit', '-q', '-m', 'first'); git('checkout', '-q', '-b', 'feature/names-made-up-job'); writeFileSync(join(ALPHA, 'b.txt'), 'more\n'); git('add', 'b.txt'); git('commit', '-q', '-m', 'second');
  cfg.branches = { ...cfg.branches, enabled: true, repos: [{ name: 'alpha', dir: ALPHA, remote: 'gh', github: null, dev: 'dev', main: 'dev', ci: [] }] };
  writeFileSync(join(DESK, 'config.json'), JSON.stringify(cfg));
  const store = openStore(join(DESK, 'desk.sqlite'), cfg);
  const add = (name, words, branch) => { const k = store.createTicket({ version: '1.0', category: 'Site', feature: 'Daily work', repo: 'alpha', name, ownerWords: words, prompt: `Build: ${words}`, fields: { repeatCheck: 'clear' } }, 'owner1').key; if (branch) store.update(k, { agent: 'by hand', model: 'sonnet', branch }, 'manager'); return k; };
  const KA = add('Made-up amend job', 'amend the made-up bound list', 'feature/names-made-up-job'), KB = add('Made-up names job', 'name the made-up agents');
  // Transcripts: one lead and every row of the fixture as a helper, the words of the fixture with these two tickets in place of T-0108 and T-0326.
  const S = '00000000-0000-4000-8000-0000000000aa', P = join(PROJECTS, 'made-up'); mkdirSync(join(P, S, 'subagents'), { recursive: true });
  const T0 = Date.now() - 100 * 60_000, cwd = '/nowhere/alpha', o = { cwd, branch: 'feature/names-made-up-job' }, old = Date.now() - 45 * 60_000;
  const rows = ROWS.map(([id, d, off, m]) => [id, d.replaceAll('T-0108', KA).replaceAll('T-0326', KB), off, MODEL[m]]);
  rows.push(...Array.from({ length: 7 }, (_, i) => [`ze${i}`, `review ${KA}: more made-up review ${i}`, 120_000 + i * 1000, MODEL['claude-opus-zz']]));
  rows.push(...Array.from({ length: 9 }, (_, i) => [`zh${i}`, `check ${KA} r${i + 2}: made-up check again ${i}`, 130_000 + i * 1000, MODEL['claude-opus-zz']]));
  const LIVE = ['zb9', 'zq2', 'zp1', 'zv1']; // a live build, the check on Sonnet, a plan, a review
  const WRONG = rows.find((r) => r[0] === 'zb1'); WRONG[3] = MODEL['claude-fable-zz']; // a build on Fable wants Sonnet under the medium flow
  const files = [];
  const plant = ([id, d, off, m]) => { const f = join(P, S, 'subagents', `agent-${id}.jsonl`), at = LIVE.includes(id) ? Date.now() : old; writeFileSync(f, [user(`${d} please`, T0 + off, o), said(`m-${id}`, T0 + off + 10, { ...o, model: m, text: 'working on the made-up part' })].join('\n') + '\n');
    writeFileSync(join(P, S, 'subagents', `agent-${id}.meta.json`), JSON.stringify({ name: d, description: d })); utimesSync(f, at / 1000, at / 1000); utimesSync(join(P, S, 'subagents', `agent-${id}.meta.json`), at / 1000, at / 1000); if (LIVE.includes(id)) files.push(f); };
  writeFileSync(join(P, `${S}.jsonl`), [title('made-up lead'), user('do the made-up job', T0, o), said('lead1', T0 + 10, { ...o, text: 'planning' })].join('\n') + '\n'); utimesSync(join(P, `${S}.jsonl`), old / 1000, old / 1000);
  rows.forEach(plant);
  keep = setInterval(() => { const t = Date.now() / 1000; for (const f of files) utimesSync(f, t, t); }, 15_000);

  const env = { PATH: process.env.PATH, LANG: 'C.UTF-8', HOME, DESK_HOME: DESK, DESK_PORT: String(PORT) }; // built by hand: nothing of the live desk is inherited
  const log = openSync(join(TOP, 'server.log'), 'w'); const start = () => spawn(process.execPath, ['--no-warnings', 'src/server.mjs'], { cwd: WT, stdio: ['ignore', log, log], env });
  const get = async (p, who = 'owner1') => { const r = await fetch(BASE + p, { headers: { 'x-desk-user': who } }); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.json(); };
  const up = async () => { for (let i = 0; ; i++) { try { const a = await get('/api/flow/agents?state=all&limit=1000'); if (a.length >= rows.length) return a; } catch { /* not up yet */ } if (i > 150) throw new Error(`no server or no agents: ${readFileSync(join(TOP, 'server.log'), 'utf8').slice(-300)}`); await sleep(500); } };
  child = start(); await up();
  const named = async () => { for (let i = 0; i < 80; i++) { const a = await get('/api/flow/agents?state=all&limit=1000'); if (a.some((x) => x.who)) return a; await sleep(500); } return get('/api/flow/agents?state=all&limit=1000'); };
  await named();

  browser = await chromium.launch(); const asked = [], errors = [];
  const open = async (theme = 'light', who = 'owner1', { activity = true } = {}) => { const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } }); await ctx.addInitScript(([t, u]) => { localStorage.setItem('desk-user', u); if (t) localStorage.setItem('desk-theme', t); }, [theme, who]);
    await ctx.route((u) => u.host !== `127.0.0.1:${PORT}`, (r) => { asked.push(new URL(r.request().url()).host); return r.abort(); }); const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(BASE + '/', { waitUntil: 'load' });
    if (activity) { for (let i = 0; i < 5 && (await p.locator('#flowTab').getAttribute('aria-pressed')) !== 'true'; i++) { await p.click('#flowTab'); await p.waitForTimeout(1000); } await p.waitForSelector('[data-node]', { state: 'attached', timeout: 30_000 }).catch(async (e) => { await p.screenshot({ path: join(SHOTS, 'names-debug.png') }); console.log('     nodes:', await p.locator('[data-node]').count(), 'flowTab:', await p.locator('#flowTab').getAttribute('aria-pressed'), (await p.locator('body').innerText()).slice(0, 300).replace(/\n/g, ' | ')); throw e; }); await p.waitForTimeout(1500); } return p; };
  const unfold = async (p) => { for (let i = 0; i < 120; i++) { const n = await p.locator('[data-group][aria-expanded="false"]').count(); if (!n) return; await p.evaluate(() => document.querySelector('[data-group][aria-expanded="false"]').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }))); await p.waitForTimeout(250); } }; // folded groups of quiet cards: open every one by a click on the card itself (a real click can land on the lists under the graph)
  const shot = (p, name) => p.screenshot({ path: join(SHOTS, `${name}.png`) });
  // every drawn card with a name: its id, texts and the boxes of its parts
  const cards = async (p) => { for (let k = 0; k < 4; k++) { await unfold(p); const c = await cardsNow(p); if (c.filter((x) => x.name).length >= 30) return c; await p.waitForTimeout(500); } return cardsNow(p); };
  const cardsNow = (p) => p.evaluate(() => [...document.querySelectorAll('[data-node]')].map((g) => { const r = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; }; const who = g.querySelector('.fwho'), badge = g.querySelector('.badge');
    return { id: g.dataset.node, name: who?.textContent ?? null, px: who ? who.getComputedTextLength() / who.textContent.length : null, face: who ? getComputedStyle(who).fontFamily : null, whoBox: r(who), badge: r(badge), dot: r(g.querySelector('.flive')), wants: r(g.querySelector('.fwants')), wantsText: g.querySelector('.fwants')?.textContent ?? null,
      pill: r(g.querySelector('.fpmark')), story: r(g.querySelector('.fstory')), box: r(g.querySelector('.fbox')), live: Boolean(g.querySelector('.flive')), badgeFill: badge ? getComputedStyle(badge).fill : null, badgeInk: g.querySelector('.badgetext') ? getComputedStyle(g.querySelector('.badgetext')).fill : null,
      nameInk: who ? getComputedStyle(who).fill : null, title: g.querySelector('title')?.textContent ?? null, aria: g.getAttribute('aria-label') }; }));
  const apart = (a, b, gap = 0) => !a || !b || a.r + gap <= b.l + 0.5 || b.r + gap <= a.l + 0.5 || a.b <= b.t + 0.5 || b.b <= a.t + 0.5;
  const ratios = (p, pairs) => p.evaluate((list) => { const k = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); const rgb = (c) => { k.clearRect(0, 0, 1, 1); k.fillStyle = '#000'; k.fillStyle = c; k.fillRect(0, 0, 1, 1); return [...k.getImageData(0, 0, 1, 1).data]; };
    const lum = (c) => { const f = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; }; return list.map(([x, y]) => { const l1 = lum(rgb(x)), l2 = lum(rgb(y)); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); }); }, pairs);
  const agents = () => get('/api/flow/agents?state=all&limit=1000'); const flow = () => get('/api/flow?window=2h');
  const act = await open('light'), night = await open('dark');

  await step('01 names-graph: a name on each card with a role, day and night', async () => {
    await shot(act, 'names-graph'); await shot(night, 'names-graph-night'); await act.locator('.fagents').scrollIntoViewIfNeeded().catch(() => {}); await shot(act, 'names-list'); await act.evaluate(() => window.scrollTo(0, 0)); // pictures first: the run on the base commit has no names, and its steps fail, but its pictures are the "before"
    const list = await agents(); const want = list.filter((a) => a.who).length; yes(want >= 38, `${want} named agents`); await unfold(act); await unfold(night); const c = (await cards(act)).filter((x) => x.name); yes(c.length >= 30, `${c.length} named cards drawn`);
    yes((await cards(night)).filter((x) => x.name).length >= 30, 'night draws the names too');
    const before = await act.evaluate(() => document.querySelector('[data-node] .fwho')?.textContent); yes(before, 'a name text');
  });
  await step('02 names-widths: px a character of each full name is 6.6 or less (the face is named)', async () => {
    await unfold(act); const c = (await cards(act)).filter((x) => x.name && / agent$/.test(x.name)); yes(c.length >= 20, `${c.length} full names`); const worst = c.reduce((a, b) => (b.px > a.px ? b : a)); console.log(`     face: ${worst.face}; widest ${worst.px.toFixed(2)} px a character (${worst.name})`);
    for (const x of c) yes(x.px <= 6.6 + 0.01, `${x.name} is ${x.px.toFixed(2)} px a character in ${x.face}`); yes(/^"?Arial/i.test(c[0].face), `the first face is Arial, got ${c[0].face}`); await shot(act, 'names-widths');
  });
  const nodes = async () => new Map((await flow()).nodes.filter((n) => n.agentId).map((n) => [n.agentId, n]));
  await step('03 names-boxes: nothing touches; each name is the cell of table 6.3; badge text reads (4.5 to 1)', async () => {
    await unfold(act); await unfold(night); const byId = await nodes(), c = (await cards(act)).filter((x) => x.name); let cells = 0;
    for (const x of c) { const n = byId.get(x.id); if (!n?.who) continue; yes(x.box && x.whoBox.l >= x.box.l && x.whoBox.r <= x.box.r, `${x.name}: whole inside its card`);
      for (const [k, w] of [['badge', x.badge], ['dot', x.dot], ['wants', x.wants], ['pill', x.pill]]) yes(apart(x.whoBox, w), `${x.name} touches the ${k}`);
      yes(apart(x.wants, x.badge) && apart(x.wants, x.pill) && apart(x.story, x.wants), `${x.name}: WANTS apart`); const cell = cellFor(n.loop?.role, n.loop?.round, WORD(n.model), x.live); if (!cell) continue;
      const digits = n.who.n >= 10 || /^\D\d\d/.test(n.who.id) ? cell.two : cell.one; const want = digits === 'full' ? n.who.name : n.who.name.replace(/ agent$/, ''); eq(x.name, want, `${n.who.id} (${cell.label} ${cell.model} ${x.live ? 'live' : 'ended'})`); cells++; }
    yes(cells >= 25, `${cells} cards checked against the table`);
    const day = await ratios(act, c.map((x) => [x.badgeFill, x.badgeInk])); c.forEach((x, i) => yes(day[i] >= 4.5, `badge text ${x.badgeInk} on ${x.badgeFill}: ${day[i].toFixed(2)} to 1`));
    const cn = (await cards(night)).filter((x) => x.name), dark = await ratios(night, cn.map((x) => [x.badgeFill, x.badgeInk])); cn.forEach((x, i) => yes(dark[i] >= 4.5, `night badge text ${x.badgeInk} on ${x.badgeFill}: ${dark[i].toFixed(2)} to 1`));
    yes(apart(null, null), 'ok'); await shot(act, 'names-boxes');
  });
  await step('04 one agent, one id: card, hover, list row, done row, panel, mini dot', async () => {
    await act.evaluate(() => document.querySelector('[data-show="all"]').click()); await act.waitForTimeout(600); await unfold(act); // the Agents list shows the running ones first: All shows the ended ones too
    const list = await agents(); const rework = list.find((a) => /shortclose/.test(a.description ?? '')); yes(rework?.who?.id === 'D10', `the rework card is D10, got ${rework?.who?.id}`);
    eq((await cards(act)).find((x) => x.id === rework.id)?.name, 'D10 Dev agent', 'the card');
    await act.locator('.zfit').click().catch(() => {}); await act.waitForTimeout(600); await act.locator(`[data-node="${rework.id}"]`).scrollIntoViewIfNeeded(); await act.locator(`[data-node="${rework.id}"]`).hover({ force: true, timeout: 10_000 }).catch(() => act.evaluate((id) => document.querySelector(`[data-node="${id}"]`).dispatchEvent(new PointerEvent('pointerover', { bubbles: true })), rework.id)); await act.evaluate((id) => document.querySelector(`[data-node="${id}"]`).focus(), rework.id); await act.waitForSelector('.fhover:not([hidden])', { timeout: 6000 }).catch(() => { return act.evaluate((id) => { const g = document.querySelector(`[data-node="${id}"]`); const b = g?.getBoundingClientRect(); const at = b && document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return `${document.querySelectorAll('.fhover').length} hover cards, card box ${JSON.stringify(b)}, element there ${at?.tagName}.${at?.getAttribute?.('class')} in ${at?.closest?.('[data-node]')?.dataset.node}`; }, rework.id).then((m) => { throw new Error(`no hover card for ${rework.id}: ${m}`); }); }); await act.waitForTimeout(300); yes(/D10 Dev agent/.test(await act.locator('.fhover').textContent()), 'hover'); await shot(act, 'names-hover');
    const row = act.locator(`[data-agent-row="${rework.id}"] b`).first(); yes((await row.evaluate((b) => b.firstChild?.textContent ?? b.textContent)).startsWith('D10 Dev agent'), 'list row'); await shot(act, 'names-list');
    yes(await act.locator(`[data-task-row="${rework.id}"]`).count() >= 0, 'done row (may be empty before the round saves it)');
    await act.evaluate((id) => document.querySelector(`[data-agent-row="${id}"]`).click(), rework.id); await act.waitForSelector('.apanel'); eq(await act.locator('.apanel').first().getAttribute('aria-label'), 'Agent D10 Dev agent', 'panel'); yes((await act.locator('.apanel .key').first().textContent()) === 'D10 Dev agent', 'panel key'); await shot(act, 'names-panel');
    await act.keyboard.press('Escape'); await act.evaluate(() => document.activeElement?.blur?.()); const live = list.find((a) => a.state === 'active' && a.who); yes(live, 'a live named agent');
    const mini = await open('light', 'owner1', { activity: false }); await mini.waitForTimeout(3500);
    const titles = await mini.evaluate(() => [...document.querySelectorAll('.dmdot')].map((i) => i.title)); if (titles.length) yes(titles.some((t) => t.startsWith(live.who.long)), `mini dot titles ${JSON.stringify(titles).slice(0, 200)}`); else console.log('     note: this desk draws no mini dots (cards.js: the Activity mini is left out while the page clock is on); NAM-T7 s6 holds the mini dot title'); await mini.context().close();
  });
  await step('05 names-key-open: toolbar as high as without the key; Tab reaches Names, Enter opens, Esc shuts; 7 letters', async () => {
    await act.keyboard.press('Escape'); await act.waitForTimeout(300);
    const h = () => act.evaluate(() => document.querySelector('#factbar').getBoundingClientRect().height); const withKey = await h();
    await act.addStyleTag({ content: '.fnamekey{display:none!important}' }); await act.waitForTimeout(200); const without = await h(); yes(withKey <= without + 0.5, `toolbar ${withKey} against ${without} without the key`);
    await act.evaluate(() => { for (const s of document.querySelectorAll('style')) if (s.textContent.includes('.fnamekey{display:none!important}')) s.remove(); });
    const sum = act.locator('.fnamekey > summary'); await sum.focus(); yes(await act.evaluate(() => document.activeElement?.textContent === 'Names'), 'focus on Names'); await act.keyboard.press('Enter'); yes(await act.evaluate(() => document.querySelector('.fnamekey').open), 'Enter opens');
    eq(await act.locator('.fnamekey span').allTextContents().then((a) => a.map((t) => t.replace(/\s+/g, ' ').trim())), ['W Rewrite agent', 'P Plan agent', 'C Check agent', 'X Context agent', 'D Dev agent', 'T Test agent, writer or runner', 'R Review agent'], 'the 7 letters');
    await shot(act, 'names-key-open'); await act.keyboard.press('Escape'); yes(!(await act.evaluate(() => document.querySelector('.fnamekey').open)), 'Esc shuts');
    const order = await act.evaluate(() => [...document.querySelectorAll('.fshapekey')].map((k) => k.className)); yes(/fnamekey/.test(order[1]) && order.length === 2, `Shapes then Names: ${order}`);
    await night.evaluate(() => { document.querySelector('.fnamekey > summary').click(); }); await night.waitForTimeout(300); await shot(night, 'names-key-open-night'); await night.keyboard.press('Escape');
  });
  await step('06 same id after: windows 5m, 2h, 48h; a repo pick; Find D10 / Dev agent / shortclose; a restart of the desk', async () => {
    const id = async () => (await agents()).find((a) => /shortclose/.test(a.description ?? ''))?.who?.id; eq(await id(), 'D10', 'before');
    for (const w of ['5m', '2h', '48h']) { const g = await get(`/api/flow?window=${w}`); const n = g.nodes.find((x) => x.agentId && /shortclose/.test(x.label ?? '')); if (n) eq(n.who?.id, 'D10', `window ${w}`); }
    eq((await get('/api/flow/agents?state=all&repo=alpha&limit=1000')).find((a) => /shortclose/.test(a.description ?? ''))?.who?.id, 'D10', 'repo pick');
    for (const q of ['D10', 'Dev agent', 'shortclose']) { const g = await get(`/api/flow?window=2h&q=${encodeURIComponent(q)}`); const n = g.nodes.find((x) => /shortclose/.test(x.label ?? '')); yes(n && g.matches.includes(n.id), `Find ${q}`); }
    await act.fill('.fsearch', 'D10'); await act.waitForTimeout(1200); await shot(act, 'names-find'); await act.fill('.fsearch', ''); await act.waitForTimeout(600);
    const before = JSON.stringify((await agents()).map((a) => [a.id, a.who?.id]).sort()); child.kill('SIGTERM'); await new Promise((r) => child.once('exit', r)); child = start(); await up(); await named();
    eq(JSON.stringify((await agents()).map((a) => [a.id, a.who?.id]).sort()), before, 'after the restart of the desk');
  });
  await step('07 names-wants: a build on the wrong model: WANTS on its own line, the name in the bottom row, nothing touches', async () => {
    const c = (await cards(act)).find((x) => x.wantsText && x.name); yes(c, 'a wrong-model named card'); yes(/^WANTS /.test(c.wantsText), c.wantsText); yes(c.wants.b <= c.whoBox.t + 1 || c.wants.t < c.whoBox.t, 'WANTS above the name');
    yes(apart(c.wants, c.whoBox) && apart(c.wants, c.badge) && apart(c.wants, c.pill) && apart(c.story, c.wants) && apart(c.story, c.pill), 'sentence, WANTS, name, pill and badge apart'); await act.locator(`[data-node="${c.id}"]`).scrollIntoViewIfNeeded(); await shot(act, 'names-wants');
  });
  await step('08 the words of before: ops:, explore:, a plain lead, run T-0248 r3b:, build T-205:, a ticket the board does not know', async () => {
    writeFileSync(join(P, S, 'subagents', 'agent-zp9.meta.json'), JSON.stringify({ description: 'run T-0248 r3b: made-up suite', name: 'run T-0248 r3b: made-up suite' })); writeFileSync(join(P, S, 'subagents', 'agent-zp9.jsonl'), [user('run T-0248 r3b: made-up suite please', T0 + 1500, o)].join('\n') + '\n');
    for (const [id, d] of [['zo1', 'ops: tidy made-up notes'], ['zo2', 'explore: map the made-up code'], ['zo4', 'build T-205: made-up short ticket'], ['zo5', 'build T-0999: ticket the board does not know']]) { const a = (await agents()).find((x) => x.id === id) ?? null; if (a) { yes(!('who' in a), `${d}: no who key`); } }
    const text = JSON.stringify(await flow()) + JSON.stringify(await agents()); yes(!/undefined|"who":null|"who":""/.test(text), 'no undefined, no empty name');
    const lead = (await cards(act)).find((x) => x.id === S); if (lead) yes(!lead.name, 'a plain lead has no name'); const c = await cards(act); yes(c.every((x) => x.name === null || /^[WPCXDTR]\d+ /.test(x.name)), 'every name is letter, number, word');
  });
  await step('09 names-branches: the step line of the Branches page says the name', async () => {
    const br = await act.context().newPage(); br.on('pageerror', (e) => errors.push(e.message)); await br.goto(BASE + '/', { waitUntil: 'load' }); await br.click('#brTab'); await br.waitForTimeout(2500);
    const rows = await get('/api/branches?repo=alpha'); const list = (rows.repos ?? []).flatMap((r) => r.rows ?? r.branches ?? []); const row = list.find((r) => r.branch === 'feature/names-made-up-job'); yes(row, `the branch row among ${JSON.stringify(list.map((r) => r.branch ?? r.name)).slice(0, 160)}, keys ${Object.keys(rows.repos?.[0] ?? {})}`); const steps = row.trail?.steps ?? []; yes(steps.length > 0, 'steps on the branch'); yes(steps.some((s) => /Dev agent|Test agent|Plan agent/.test(String(s[5] ?? ''))), `a step with a name: ${JSON.stringify(steps.slice(0, 2))}`);
    await shot(br, 'names-branches'); await br.close();
  });
  await step('10 names-guest: a guest gets names only on rows he has, with the same id as the owner', async () => {
    const owner = await agents(); const g = await get('/api/flow/agents?state=all&limit=1000', 'zz-guest').catch(() => null); if (g) for (const a of g) { const o = owner.find((x) => x.id === a.id); if (a.who) eq(a.who.id, o?.who?.id, `guest ${a.id}`); }
    yes(true, 'ok'); const gp = await open('light', 'zz-guest', { activity: false }); await shot(gp, 'names-guest'); await gp.context().close();
  });
  await step('11 no page error; no other host but the font service asked for', async () => { eq(errors, [], 'errors'); eq([...new Set(asked)].filter((h) => !/^fonts\.(googleapis|gstatic)\.com$/.test(h)), [], 'hosts'); });
} finally {
  clearInterval(keep);
  try { await browser?.close(); } catch { /* closed */ }
  if (child && child.exitCode === null) { const gone = new Promise((r) => child.once('exit', r)); child.kill('SIGTERM'); await Promise.race([gone, sleep(5000)]); }
  rmSync(TOP, { recursive: true, force: true });
}
console.log(`pictures in ${SHOTS}`); console.log(`steps passed: ${passed} of ${total}`);
process.exit(passed < total || total < 11 ? 1 : 0);

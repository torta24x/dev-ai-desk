// JCL-T8 e2e [sev:high] Dev Desk T-0393 (D17): Close and Reopen of an answered junior issue, in a real browser at 1920x1080.
// Owner words (2026-12-29, verbatim): "add a close path for answered junior issues"
// 01 Close by the button in the drawer · 02 Close by M with keys only · 03 Close by drag and drop · 04 Reopen · 05 an unanswered issue: no button, the menu says why
// 06 an auto design pick: the confirm says so, and No leaves the card · 07 a view user: no button, no menu · day and night for each
// Env: PLAYWRIGHT_DIR (folder holding @playwright/test), DESK_E2E_SCRATCH (scratch folder); optional DESK_E2E_ROOT (the version to look at, default this checkout: a copy with a planted
//   fault goes here), DESK_E2E_BASE (the base checkout: with it each step also takes the same screen there and joins both at 1920 into <scratch>/junior-close/joined/<step>.png,
//   left "Before <sha>", right "After <sha>", the words of the confirm in a strip below), HEAD_SHA, BASE_SHA (labels), DESK_E2E_PORT (first of 2 free ports, over 48100, default 48290).
// The browser's own confirm box is not in a picture (R12): the script reads dialog.message(), asserts it and prints it in the strip. Left half = the same ticket on the same screen
//   on the base, before any action: the base has no door to press. Every ticket is made up. Own HOME and desk folder; the servers run in this process and end with it.
// Planted fault that must turn a step red: requestMove of public/index.html with no confirm (02 and 03).  Exit 1 on a failed step, 2 when it cannot start.
import { createRequire } from 'node:module';
import { cpSync, mkdirSync, realpathSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const E = process.env; const stop = (why) => { console.log(why); process.exit(2); };
for (const k of ['PLAYWRIGHT_DIR', 'DESK_E2E_SCRATCH']) if (!E[k]) stop(`need env ${k}`);
const { chromium } = createRequire(E.PLAYWRIGHT_DIR.replace(/\/?$/, '/'))('@playwright/test');
const WT = join(dirname(fileURLToPath(import.meta.url)), '..'), FROM = resolve(E.DESK_E2E_ROOT || WT), BASE = E.DESK_E2E_BASE ? resolve(E.DESK_E2E_BASE) : null;
const PORT = Number(E.DESK_E2E_PORT || 48290); if (!(PORT > 48100)) stop('DESK_E2E_PORT must be over 48100');
mkdirSync(E.DESK_E2E_SCRATCH, { recursive: true }); const SCR = join(realpathSync(E.DESK_E2E_SCRATCH), 'junior-close'), SHOTS = join(SCR, 'shots'), JOINED = join(SCR, 'joined');
rmSync(SCR, { recursive: true, force: true }); for (const d of [SHOTS, JOINED, join(SCR, 'home')]) mkdirSync(d, { recursive: true }); process.env.HOME = join(SCR, 'home');
for (const k of Object.keys(process.env)) if (k.startsWith('DESK_') && !['DESK_E2E_SCRATCH', 'DESK_E2E_ROOT', 'DESK_E2E_BASE', 'DESK_E2E_PORT'].includes(k)) delete process.env[k]; // never the live desk's names

// ---- a desk of made-up tickets, for each version ----
const KEY = {};
async function desk(name, root, port) {
  const tree = join(SCR, `tree-${name}`); for (const d of ['src', 'public', 'bin', 'package.json']) cpSync(join(root, d), join(tree, d), { recursive: true });
  const from = (f) => import(pathToFileURL(join(tree, f)).href); const { openStore } = await from('src/store.mjs'); const { createDeskServer } = await from('src/server.mjs');
  // Δ 2027-01-02 (T-0449 slice 2): person2 is a second person, so the "I am" picker stays on this desk and a test may act as another name
  const config = { title: 'Made-up Desk', host: '127.0.0.1', users: ['owner1', 'agent1', 'auto', 'person2'], owners: ['owner1'], agents: ['agent1', 'auto'], maxBuilding: 8, similarAt: 0.5, models: {}, closers: [] };
  const file = join(SCR, `${name}.sqlite`); const store = openStore(file, config);
  const make = (label, status, fields, over = {}, who = 'owner1') => {
    const t = store.createTicket({ version: 'R1', category: 'Junior issue', feature: 'Lamps', name: `${label}: the lamp is dim`, ownerWords: 'The lamp is dim', prompt: 'Check the lamp.', repo: 'lamp-repo', ...over,
      fields: { objective: 'Find why the lamp is dim', blocker: 'No access to the room', ...fields } }, who);
    if (status !== 'inbox') { store.update(t.key, { prompt: 'Build it test first.', agent: 'agent1', model: 'opus', branch: 'feature/lamp-made-up', fields: { repeatCheck: 'clear' } }, 'agent1'); for (const s of { ready: ['ready'], building: ['ready', 'building'], review: ['ready', 'building', 'review'] }[status]) store.move(t.key, s, 'agent1'); }
    KEY[label] = t.key; return t.key;
  };
  make('button', 'review', { answer: 'B (design review)' }); make('keys', 'ready', { answer: 'B (design review)' }); make('drag', 'building', { answer: 'A (first pick)' });
  const closed = make('reopen', 'review', { answer: 'B (design review)' }); make('plain', 'review', {}); const pick = make('pick', 'review', {}); store.update(pick, { fields: { designPick: 'B' } }, 'auto'); make('viewer', 'review', { answer: 'B (design review)' }); store.move(make('pill', 'review', { answer: 'B (design review)', checks: 'typecheck and tests green', review: 'clear', commits: 'abc1234', snippet: 'one line' }), 'waiting_owner', 'agent1');
  store.close(); { const db = new DatabaseSync(file); const row = db.prepare('SELECT fields FROM tickets WHERE id=?').get(Number(closed.slice(2))); const f = JSON.parse(row.fields);
    f.closedBy = 'owner1'; f.closedAt = '2026-12-29T09:00:00.000Z'; db.prepare("UPDATE tickets SET status='done', ended_at='2026-12-29T09:00:00.000Z', fields=? WHERE id=?").run(JSON.stringify(f), Number(closed.slice(2))); db.close(); }
  const s2 = openStore(file, config); const server = createDeskServer(s2); await new Promise((r, no) => { server.once('error', no); server.listen(port, '127.0.0.1', r); }).catch((e) => stop(`port ${port}: ${e.message}`));
  return { server, base: `http://127.0.0.1:${port}`, store: s2 };
}
const head = await desk('head', FROM, PORT); const before = BASE ? await desk('base', BASE, PORT + 1) : null;
const browser = await chromium.launch(); const errors = [];
let passed = 0, total = 0; const must = (ok, why) => { if (!ok) throw new Error(why); }; const eq = (a, b, why) => must(JSON.stringify(a) === JSON.stringify(b), `${why}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const step = async (name, fn) => { total++; try { await fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.log(`FAIL ${name}: ${String(e.message).split('\n').slice(0, 2).join(' ').slice(0, 500)}`); } };
async function open(base, { view = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, reducedMotion: 'reduce' }); await ctx.route((u) => u.protocol.startsWith('http') && u.hostname !== '127.0.0.1', (r) => r.abort());
  if (view) await ctx.route((u) => u.pathname === '/api/board', async (r) => { const a = await r.fetch(); if (!a.ok() || a.status() === 304) return r.fulfill({ response: a }); const b = await a.json(); r.fulfill({ response: a, json: { ...b, viewer: { kind: 'view' } } }); });
  const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message)); const asked = []; page.on('request', (q) => { if (q.method() !== 'GET') asked.push(`${q.method()} ${new URL(q.url()).pathname}`); });
  await page.goto(base + '/', { waitUntil: 'load' }); await page.waitForSelector('#me option', { state: 'attached' });
  await page.evaluate(() => { const me = document.getElementById('me'); me.value = 'owner1'; me.dispatchEvent(new Event('change')); }); await page.waitForSelector('#board .card'); await page.waitForTimeout(900);
  const card = (label) => page.locator(`#board .card[data-key="${KEY[label]}"]`); const pill = () => page.locator('.panel.open .pill[data-role="status"]');
  const show = async (label) => { const r = await page.evaluate((k) => panel.openKey(k), KEY[label]); eq(r, 'open', label); await page.waitForSelector('.panel.open .pbody'); await page.waitForTimeout(150); }; // eslint-disable-line no-undef
  const shut = async () => { await page.evaluate(() => panel.close()); await page.waitForTimeout(120); }; // eslint-disable-line no-undef
  const dark = async () => page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  const shot = async (name) => { const was = await dark(); for (const [theme, end] of [['dark', ''], ['light', '-day']]) { await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme); await page.waitForTimeout(150); await page.screenshot({ path: join(SHOTS, `${name}${end}.png`) }); }
    await page.evaluate((t) => (t === null ? document.documentElement.removeAttribute('data-theme') : document.documentElement.setAttribute('data-theme', t)), was); };
  // the next confirm box: its words are kept, and it is accepted or not
  const confirmWith = (yes) => { const box = { message: null }; page.once('dialog', async (d) => { box.message = d.message(); await (yes ? d.accept() : d.dismiss()); }); return box; };
  return { page, ctx, asked, card, pill, show, shut, shot, confirmWith };
}
const door = (p) => p.page.locator('.panel.open [data-role="door"]');
const status = (store, label) => store.get(KEY[label]).status;

// the left half of a joined picture: the same screen on the base, taken before any action
async function beforeShot(label, how) {
  if (!before) return null; const p = await open(before.base); try { await how(p); const file = join(JOINED, `${label}-before.png`); await p.page.screenshot({ path: file }); return file; } finally { await p.ctx.close(); }
}
async function join2(label, beforeFile, afterFile, words) {
  if (!beforeFile) return; const data = (f) => `data:image/png;base64,${readFileSync(f).toString('base64')}`; const page = await browser.newPage({ viewport: { width: 1920, height: 600 } });
  const BASE_SHA = E.BASE_SHA || 'base', HEAD_SHA = E.HEAD_SHA || 'head'; const half = (cap, src) => `<figure><figcaption>${cap}</figcaption><img src="${src}"></figure>`;
  await page.setContent(`<style>body{margin:0;background:#fff;color:#111;font:600 18px 'IBM Plex Sans',system-ui,sans-serif}.row{display:flex}figure{margin:0;width:960px;box-sizing:border-box}figcaption{padding:8px 12px}img{width:960px;display:block}.words{padding:10px 12px;border-top:2px solid #333;font:500 16px 'IBM Plex Mono',monospace}</style>
    <div class="row">${half(`Before ${BASE_SHA}`, data(beforeFile))}${half(`After ${HEAD_SHA}`, data(afterFile))}</div><div class="words">${words ? `The confirm reads: ${String(words).replace(/[&<]/g, '')}` : 'No confirm on this step.'}</div>`);
  await page.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0)); await page.screenshot({ path: join(JOINED, `${label}.png`), fullPage: true }); await page.close();
}
const afterShot = (label) => join(SHOTS, `${label}.png`);

await step('01 Close by the button: the confirm reads the answer, then the card is Done with a Close row', async () => {
  const left = await beforeShot('01-close-button', async (p) => { await p.show('button'); });
  const p = await open(head.base); await p.show('button'); const b = door(p); eq(await b.count(), 1, 'one door button'); eq(await b.textContent(), 'Close issue', 'its words');
  const box = p.confirmWith(true); await b.click(); await p.page.waitForFunction(() => /Done/.test(document.querySelector('.panel.open .pill[data-role="status"]')?.textContent ?? ''), null, { timeout: 5000 });
  eq(box.message, `Close ${KEY.button}? Answer: B (design review). Fix not live.`, 'the confirm'); eq(status(head.store, 'button'), 'done', 'status'); eq(head.store.get(KEY.button).fields.closedBy, 'owner1', 'closedBy');
  const hist = head.store.get(KEY.button).history.filter((h) => h.detail?.action === 'Close'); eq(hist.length, 1, 'one Close row'); await p.shot('01-close-button'); await join2('01-close-button', left, afterShot('01-close-button'), box.message);
  eq(await door(p).textContent(), 'Reopen', 'the same place now offers Reopen'); await p.ctx.close();
});
await step('02 Close with the keys only: M, arrows to Done, Enter; the confirm; the card moves', async () => {
  const left = await beforeShot('02-close-keys', async (p) => { await p.card('keys').focus(); });
  const p = await open(head.base); await p.card('keys').focus(); await p.page.keyboard.press('m'); await p.page.waitForSelector('.movemenu');
  // the menu has no arrow keys in this desk (it is plain buttons at the end of the page): Tab goes to it, then on to Done. The number of presses is printed.
  let on = '', presses = 0; for (; presses < 160 && !/^Done/.test(on); presses++) { await p.page.keyboard.press('Tab'); on = await p.page.evaluate(() => (document.activeElement?.closest?.('.movemenu') ? document.activeElement.textContent : '')); }
  console.log(`     (02: ${presses} Tab presses from the card to the Done entry)`); eq(on, 'Done: close the issue', 'the menu entry'); await p.shot('02-close-keys'); const box = p.confirmWith(true); await p.page.keyboard.press('Enter');
  await p.page.waitForFunction((k) => document.querySelector(`#board .col[data-status="done"] .card[data-key="${k}"]`) !== null, KEY.keys, { timeout: 5000 });
  eq(box.message, `Close ${KEY.keys}? Answer: B (design review). Fix not live.`, 'the confirm'); eq(status(head.store, 'keys'), 'done', 'status'); await p.shot('02-close-keys-after'); await join2('02-close-keys', left, afterShot('02-close-keys-after'), box.message); await p.ctx.close();
});
await step('03 Close by drag and drop: the Done column takes the card after the confirm', async () => {
  const left = await beforeShot('03-close-drag', async (p) => { await p.card('drag').scrollIntoViewIfNeeded(); });
  const p = await open(head.base); const box = p.confirmWith(true); const c = await p.card('drag').boundingBox(), col = await p.page.locator('#board .col[data-status="done"]').boundingBox(); // by hand: the page asks the desk where the card may go once the drag starts
  await p.page.mouse.move(c.x + c.width / 2, c.y + c.height / 2); await p.page.mouse.down(); await p.page.mouse.move(c.x + c.width / 2 + 12, c.y + c.height / 2 + 12, { steps: 4 }); await p.page.waitForTimeout(600);
  await p.page.mouse.move(col.x + col.width / 2, col.y + 90, { steps: 12 }); await p.page.waitForTimeout(200); await p.page.mouse.up();
  await p.page.waitForFunction((k) => document.querySelector(`#board .col[data-status="done"] .card[data-key="${k}"]`) !== null, KEY.drag, { timeout: 5000 });
  eq(box.message, `Close ${KEY.drag}? Answer: A (first pick). Fix not live.`, 'the confirm'); eq(status(head.store, 'drag'), 'done', 'status'); await p.shot('03-close-drag'); await join2('03-close-drag', left, afterShot('03-close-drag'), box.message); await p.ctx.close();
});
await step('04 Reopen: the confirm says Inbox, the issue goes back with its answer', async () => {
  const left = await beforeShot('04-reopen', async (p) => { await p.show('reopen'); });
  const p = await open(head.base); await p.show('reopen'); const b = door(p); eq(await b.textContent(), 'Reopen', 'its words'); const box = p.confirmWith(true); await b.click();
  await p.page.waitForFunction(() => /Inbox/.test(document.querySelector('.panel.open .pill[data-role="status"]')?.textContent ?? ''), null, { timeout: 5000 });
  eq(box.message, `Reopen ${KEY.reopen}? It goes back to Inbox.`, 'the confirm'); const t = head.store.get(KEY.reopen); eq([t.status, t.fields.closedBy ?? null, t.endedAt ?? null, t.fields.answer], ['inbox', null, null, 'B (design review)'], 'after');
  await p.shot('04-reopen'); await join2('04-reopen', left, afterShot('04-reopen'), box.message); await p.ctx.close();
});
await step('05 an unanswered issue: no button, and the menu says No answer recorded', async () => {
  const left = await beforeShot('05-unanswered', async (p) => { await p.card('plain').focus(); });
  const p = await open(head.base); await p.show('plain'); eq(await door(p).count(), 0, 'no door button'); await p.shut(); await p.card('plain').focus(); await p.page.keyboard.press('m'); await p.page.waitForSelector('.movemenu');
  const done = p.page.locator('.movemenu button', { hasText: /^Done/ }); eq(await done.textContent(), 'Done: No answer recorded', 'the menu words'); must(await done.isDisabled(), 'it cannot be picked');
  await p.shot('05-unanswered'); await join2('05-unanswered', left, afterShot('05-unanswered'), null); eq(status(head.store, 'plain'), 'review', 'nothing moved'); await p.ctx.close();
});
await step('06 an automatic design pick: the confirm says so; No leaves the card where it was', async () => {
  const left = await beforeShot('06-auto-pick', async (p) => { await p.show('pick'); });
  const p = await open(head.base); await p.show('pick'); const b = door(p); eq(await b.count(), 1, 'a button'); const box = p.confirmWith(false); await b.click(); await p.page.waitForTimeout(500);
  eq(box.message, `Close ${KEY.pick}? Design pick: B, picked automatically, not by the owner. Fix not live.`, 'the confirm'); eq(status(head.store, 'pick'), 'review', 'No leaves it'); must(!p.asked.some((a) => /\/move$/.test(a)), 'no move was sent');
  await p.shot('06-auto-pick'); await join2('06-auto-pick', left, afterShot('06-auto-pick'), box.message); await p.ctx.close();
});
await step('08 the M menu three times on one issue: reopen, close, reopen; and No in the state menu leaves it open', async () => {
  const p = await open(head.base); const { page, card, confirmWith, show, pill } = p;
  const viaM = async (words, yes, want) => { await card('keys').focus(); await page.keyboard.press('m'); await page.waitForSelector('.movemenu button', { timeout: 5000 }); const box = confirmWith(yes); await page.locator('.movemenu button', { hasText: words }).click();
    for (let i = 0; i < 50 && status(head.store, 'keys') !== want; i++) await page.waitForTimeout(100); eq(status(head.store, 'keys'), want, words); must(box.message, `${words}: it asked`); await page.waitForTimeout(400); };
  if (status(head.store, 'keys') !== 'done') throw new Error('step 02 left it open');
  await viaM('Inbox: reopen', true, 'inbox'); await viaM('Done: close the issue', true, 'done'); await viaM('Inbox: reopen', true, 'inbox');
  await page.mouse.move(1900, 1070); await page.waitForTimeout(600); await page.keyboard.press('Escape'); await show('pill'); // a quick look whose card was drawn again under the mouse stays until Esc (older than this ticket)
  for (let turn = 1; turn <= 2; turn++) { const box = confirmWith(false); await pill().click(); await page.locator('.panel.open [data-role="moves"] button', { hasText: /^Done$/ }).click(); await page.waitForTimeout(500); must(box.message, `state menu, turn ${turn}: it asked`); eq(status(head.store, 'pill'), 'waiting_owner', `turn ${turn}: No leaves it open`); }
  await p.ctx.close();
});
await step('07 a view user: no button, no menu, no drag', async () => {
  const left = await beforeShot('07-view-user', async (p) => { await p.show('viewer'); });
  const p = await open(head.base, { view: true }); await p.show('viewer'); eq(await door(p).count(), 0, 'no door button'); await p.shut(); await p.card('viewer').focus(); await p.page.keyboard.press('m'); await p.page.waitForTimeout(400);
  eq(await p.page.locator('.movemenu').count(), 0, 'no menu'); eq(await p.card('viewer').getAttribute('draggable'), 'false', 'not draggable'); must(!p.asked.some((a) => /\/move$/.test(a)), 'nothing sent'); eq(status(head.store, 'viewer'), 'review', 'nothing moved');
  await p.shot('07-view-user'); await join2('07-view-user', left, afterShot('07-view-user'), null); await p.ctx.close();
});
if (errors.length) console.log(`page errors: ${errors.join(' | ')}`);
await browser.close(); for (const d of [head, before].filter(Boolean)) { d.server.closeAllConnections(); d.server.close(); d.store.close(); }
console.log(`shots in ${SHOTS}${BASE ? `, joined in ${JOINED}` : ''}`); console.log(`steps passed: ${passed} of ${total}`); process.exit(passed < total || errors.length ? 1 : 0);

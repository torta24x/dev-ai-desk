// BWN-E2 e2e [sev:high] Dev Desk T-0402: the Branches page time drop-down, the Show done toggle and the clearer side strips, in a real browser at 1920x1080, dark, a first visit.
// Owner words (2026-12-31, verbatim): D20 "rather having today 7 day, 30 days, let's have a drop down to select from past 1 day, 2 days, 7 days"
//   D21 "toggle to show and hide done branches ... the done branches and non-done branches all are looking together. It is very hard to distinguish"
//   D22 "CI and activities on left and right side should have a slightly bigger text ... slight color variation, so that it is visible that there are these columns"
// One made-up answer of /api/branches (ctx.route), the same for both sides: 2 projects; 12 open rows (2 base, 1 needs action, 4 being built, 1 merged and waiting, 4 quiet);
//   20 done rows (12 merged and in use, 4 closed, 4 deleted); 3 archived-only. For the ids 1 and today fewer rows. No git repo, no real read.
// s1 D20 the time control  s2 D21 Stages  s3 D21 Dial  s4 D22 the side strips  s5 no page error, nothing leaves this machine
// Env: PLAYWRIGHT_DIR (folder holding @playwright/test), DESK_E2E_SIDE = before | after (default after), DESK_E2E_CODE (the desk code to serve: for before, `git archive 968b6fc` unpacked; default this worktree),
//   DESK_E2E_PORT (default 5190; never 4780 or 4800), DESK_E2E_SHOTS (folder for the single pictures: <side>-<step>.png, 1920 wide).
// Own temp HOME and desk folder, removed at the end. Exit 1 on a failed step, 2 when it cannot start. Run: DESK_E2E_SIDE=before DESK_E2E_CODE=<old copy> node e2e/branches-time-drop-down-and-done.mjs
import { join } from 'node:path';
import { openBench, must, WT } from '../test/fixtures/desk-bench.mjs';
import { NOW, whenRow, goneRow, windowAnswer } from '../test/helpers/bwn-answer.mjs';

const E = process.env; const SIDE = E.DESK_E2E_SIDE === 'before' ? 'before' : 'after'; const CODE = E.DESK_E2E_CODE || WT;
const b = await openBench({ name: 'bwn2', port: 5190, want: 5 });
const eq = (a, c, w) => must(JSON.stringify(a) === JSON.stringify(c), `${w}: got ${JSON.stringify(a)}, want ${JSON.stringify(c)}`);
const H = 3_600_000, D = 24 * H, SHIFT = Date.now() - NOW;

// ---- the made-up answer ----
const trunk = (name, repo, n) => { const row = whenRow(repo, name, { state: 'open', n, tipAt: NOW - 20 * D, when: { at: NOW - 20 * D, kind: 'commit' } }); row.cells.local = { s: 'trunk', word: 'trunk', tone: 'good', at: row.tipAt, note: '' }; row.cells.dev = { s: 'trunk', word: 'trunk', tone: 'good', at: row.tipAt, note: '' }; return row; };
const KIND = ['feature', 'fix', 'ci', 'docs']; let seq = 100; const kind = () => KIND[seq++ % KIND.length];
const rowsOf = (repo, nOpen, nMerged, nClosed, nDeleted, nArch) => {
  const p = repo === 'alpha' ? 'feature' : 'work'; const open = [], done = []; const k = (r) => Object.assign(r, { kind: kind() });
  for (const [i, n] of nOpen.base.entries()) open.push(k(trunk(`${n}`, repo, 1 + i)));
  for (let i = 0; i < nOpen.action; i++) open.push(k(whenRow(repo, `${p}/needs-action-${i}`, { state: 'stuck', stuck: { word: 'waiting 3 h' }, n: 10 + i, tipAt: NOW - 3 * H, when: { at: NOW - 3 * H, kind: 'pushed' } })));
  for (let i = 0; i < nOpen.building; i++) open.push(k(whenRow(repo, `${p}/being-built-${i}`, { state: 'open', n: 20 + i, tipAt: NOW - 20 * 60_000 * (i + 1), when: { at: NOW - 20 * 60_000 * (i + 1), kind: 'pushed' } })));
  for (let i = 0; i < nOpen.waiting; i++) { const at = NOW - 6 * H; open.push(k(whenRow(repo, `${p}/merged-waits-${i}`, { state: 'merged', n: 30 + i, tipAt: at - H, when: { at, kind: 'merged' }, doneAt: at, doneIn: 'dev', complete: false, completeAt: null, pr: { number: 30 + i, state: 'merged', draft: false, title: 'PR', base: 'dev', head: 'a'.repeat(40), createdAt: at - 2 * H, mergedAt: at } }))); }
  for (let i = 0; i < nOpen.quiet; i++) open.push(k(whenRow(repo, `${p}/quiet-${i}`, { state: 'quiet', n: 40 + i, tipAt: NOW - (2 + i) * D, when: { at: NOW - (2 + i) * D, kind: 'commit' } })));
  for (let i = 0; i < nMerged; i++) { const at = NOW - (1 + i * 0.3) * D; done.push(k(whenRow(repo, `${p}/merged-in-use-${i}`, { state: 'merged', n: 50 + i, tipAt: at - H, when: { at, kind: 'merged' }, doneAt: at, doneIn: 'dev', complete: true, completeAt: at + H, pr: { number: 50 + i, state: 'merged', draft: false, title: 'PR', base: 'dev', head: 'b'.repeat(40), createdAt: at - 2 * H, mergedAt: at } }))); }
  for (let i = 0; i < nClosed; i++) done.push(k(whenRow(repo, `${p}/closed-${i}`, { state: 'closed', n: 70 + i, tipAt: NOW - (2 + i * 0.4) * D, when: { at: NOW - (2 + i * 0.4) * D, kind: 'closed' }, pr: { number: 70 + i, state: 'closed', draft: false, title: 'PR closed', base: 'dev', head: 'c'.repeat(40), createdAt: NOW - 4 * D } })));
  for (let i = 0; i < nDeleted; i++) done.push(k(goneRow(repo, `${p}/deleted-${i}`, { gone: 'deleted', n: 80 + i, when: { at: NOW - (1 + i * 0.5) * D, kind: 'deleted', since: NOW - (2 + i) * D } })));
  for (let i = 0; i < nArch; i++) done.push(k(goneRow(repo, `${p}/tag-only-${i}`, { gone: 'archived', n: 90 + i, tipAt: NOW - (3 + i) * D, when: { at: NOW - (3 + i) * D, kind: 'archived-commit' } })));
  return { open, done };
};
const FULL = { alpha: rowsOf('alpha', { base: ['dev', 'main'], action: 1, building: 2, waiting: 1, quiet: 3 }, 8, 3, 2, 2), beta: rowsOf('beta', { base: [], action: 0, building: 2, waiting: 0, quiet: 1 }, 4, 1, 2, 1) };
const isDone = (x) => x.state === 'closed' || x.state === 'gone' || (x.state === 'merged' && x.complete !== false);
const isArch = (x) => x.state === 'gone' && x.gone === 'archived';
const idRepo = {}; for (const [repo, v] of Object.entries(FULL)) for (const x of [...v.open, ...v.done]) idRepo[x.id] = repo;
const answer = (id) => {
  const small = id === '1' || id === 'today'; const a = windowAnswer({ id }); a.now = NOW; a.windowDays = 7;
  a.repos = ['alpha', 'beta'].map((name, i) => {
    const v = FULL[name]; const rows = small ? v.open.slice(0, 3) : v.open; const done = small ? v.done.slice(0, 1) : v.done; const nd = done.filter((x) => isDone(x) && !isArch(x)).length;
    const arch = done.filter(isArch).length; const total = rows.length + done.length - arch;
    return { name, hue: i, private: false, na: [], read: { git: { ok: true, at: NOW, why: null } }, rows, done,
      counts: { total: rows.length, local: rows.length, githubOnly: 0, skipped: 0, shown: rows.length, red: 0, stuck: rows.filter((x) => x.state === 'stuck').length, open: rows.length, quiet: 0, closed: 0, merged: 0, waiting: 1, done: done.length, hidden: { merged: 0, old: 0, nocommits: 0 }, window: { total, more: 0, archived: arch, done: nd } } };
  });
  const walk = (o) => { if (Array.isArray(o)) return o.map(walk); if (o && typeof o === 'object') return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' && /(At|^at|^since|^now)$/.test(k) ? v + SHIFT : walk(v)])); return o; };
  return walk(a);
};
const asked = [];
b.config((c) => ({ ci: { ...c.ci, enabled: true, runsDir: join(b.TOP, 'ci-runs'), replayRoots: [] }, branches: { ...c.branches, enabled: true, refreshMs: 60_000, repos: [] } }));
let stored = {};
b.routes = async (ctx) => {
  await ctx.addInitScript((s) => { try { for (const [k, v] of Object.entries(s)) if (localStorage.getItem(`${k}#set`) == null) { localStorage.setItem(k, v); localStorage.setItem(`${k}#set`, '1'); } } catch { /* none */ } }, { 'desk-theme': 'dark', ...stored });
  await ctx.route('**/api/branches/events?*', (r) => r.fulfill({ json: { events: [] } })); // the made-up branches have no events on the real server
  await ctx.route('**/api/branches?*', async (r) => { const u = new URL(r.request().url()); const id = u.searchParams.get('window') ?? '7'; asked.push(id); if (!['1', '2', '3', '7', '14', '30', 'all', 'today'].includes(id) && SIDE === 'after') return r.fallback(); return r.fulfill({ json: answer(id) }); });
};
const M = '#branchesMain'; const at = (sel) => b.page.locator(`${M} ${sel}`);
const goto = async (hash = '#branches', view = null) => { if (b.page) await b.page.context().close(); b.page = await b.open('owner1', { hash }); await at('[data-lane-row]').first().waitFor({ state: 'visible', timeout: 30_000 }).catch(() => b.page.locator(`${M} .brdial`).first().waitFor({ state: 'visible', timeout: 30_000 })); if (view) { await at(`[data-key="v:${view}"]`).click(); } await b.page.waitForTimeout(500); };
const tab = async () => Number(/(\d+)\s*$/.exec((await b.page.locator('#brTab').innerText()).replace(/\s+/g, ' '))?.[1] ?? NaN);
const groups = () => at('button[data-group]').evaluateAll((n) => n.map((x) => ({ id: x.dataset.group, n: Number(/(\d+)\s*$/.exec(x.textContent.replace(/\s+/g, ' ').trim())?.[1] ?? NaN) })));
const radios = async () => (await at('[role="radio"]').allTextContents()).map((t) => t.trim());
const checked = async () => (await at('[role="radio"][aria-checked="true"]').allTextContents()).map((t) => t.trim());
const spokes = () => at('[data-spoke]').evaluateAll((n) => n.map((x) => ({ id: x.dataset.spoke, done: x.dataset.ended != null, op: Number(getComputedStyle(x).opacity) })));
const centre = async () => (await at('.brdial').first().innerText().catch(() => '')) + ' ' + (await at('.brdial svg').first().textContent().catch(() => ''));
// By sector (the project of a spoke): the open lines first, the done ones together after them?
const sectorOrder = (list) => { const by = {}; for (const s of list) (by[idRepo[s.id]] ??= []).push(s.done); return by; };
const together = (flags) => { const i = flags.indexOf(true); return i < 0 || flags.slice(i).every(Boolean); }; // no open line after the first done one
const strip = (id) => b.page.locator(`#${id}`).evaluate((n) => { const s = getComputedStyle(n); const r = n.getBoundingClientRect(); return { px: parseFloat(s.fontSize), weight: Number(s.fontWeight), bg: s.backgroundColor, border: s.borderTopColor, bw: s.borderTopWidth, text: n.textContent.trim(), cut: n.scrollHeight > n.clientHeight + 1 || n.scrollWidth > n.clientWidth + 1, w: r.width, h: r.height }; });
const pageBox = () => b.page.evaluate(() => { const m = document.querySelector('#branchesMain').getBoundingClientRect(); return { left: m.left, right: m.right, over: document.documentElement.scrollWidth - innerWidth }; });
const step = (what, fn) => b.step(what, async () => { await fn(); });
const shot = (name) => b.shot(`${SIDE}-${name}.png`);
const toggle = () => at('[data-key="x:showdone"]');
const numOf = (t) => Number(/(\d+)\s*$/.exec(t.replace(/\s+/g, ' ').trim())?.[1] ?? NaN);

try {
  await b.serve(CODE); b.page = null;
  await step('01 D20 time: ' + (SIDE === 'before' ? 'four buttons, 7 days on' : 'a drop-down on 7 days'), async () => {
    await goto();
    if (SIDE === 'before') { eq(await radios(), ['Stages', 'Dial', 'Today', '7 days', '30 days', 'All'], 'the switches'); eq(await checked(), ['Stages', '7 days'], 'on'); await shot('d20-drop-down'); return; }
    const sel = at('select.brwinsel'); eq(await sel.count(), 1, 'one drop-down'); eq(await at('.brwins [role="radio"]').count(), 0, 'no buttons of the old window');
    eq(await sel.locator('option').allTextContents(), ['1 day', '2 days', '3 days', '7 days', '14 days', '30 days', 'All'], 'the options'); eq(await sel.evaluate((n) => n.selectedOptions[0].textContent), '7 days', 'at first'); await shot('d20-drop-down');
    await sel.selectOption('1'); await b.page.waitForTimeout(600); must(asked.includes('1'), `?window=1 was asked: ${asked.join()}`);
    await b.page.reload({ waitUntil: 'load' }); await at('select.brwinsel').waitFor({ state: 'visible' }); eq(await at('select.brwinsel').evaluate((n) => n.selectedOptions[0].textContent), '1 day', 'kept over a reload');
    await at('[data-key^="w:"]').first().click(); const win = b.page.locator(`${M} aside[role="dialog"]`); await win.waitFor({ state: 'visible' }); await at('select.brwinsel').focus(); await b.page.keyboard.press('Space'); await b.page.waitForTimeout(200); await b.page.keyboard.press('Escape'); await b.page.waitForTimeout(300);
    eq(await win.isVisible(), true, 'Esc on the drop-down leaves the branch window open');
    await b.page.evaluate(() => localStorage.removeItem('desk-branches')); // back to a first visit for the next steps
  });
  await step('02 D21 Stages: ' + (SIDE === 'before' ? 'done rows among the open ones' : 'off, then on'), async () => {
    await goto();
    if (SIDE === 'before') {
      eq(await tab(), 32, 'the tab'); const g = await groups(); const ids = g.map((x) => x.id); const f = ids.indexOf('finished'); must(f >= 0 && f < ids.indexOf('quiet') && f < ids.indexOf('base'), `Finished above Quiet and Base: ${ids}`);
      eq(g.find((x) => x.id === 'finished').n, 20, 'Finished'); eq(g.find((x) => x.id === 'archived').n, 3, 'Archived only'); eq(g.find((x) => x.id === 'action').n, 1, 'Needs action'); eq(await toggle().count(), 0, 'no toggle'); await shot('d21-stages'); return;
    }
    const btn = toggle(); eq(await btn.count(), 1, 'the toggle'); eq(await btn.getAttribute('aria-pressed'), 'false', 'off at first'); must(/Show done\s*20/.test((await btn.innerText()).replace(/\s+/g, ' ')), `Show done 20: ${await btn.innerText()}`);
    eq(await tab(), 12, 'the tab, off'); let g = (await groups()).map((x) => x.id); must(!g.includes('finished') && !g.includes('archived'), `no Finished, no Archived only: ${g}`); eq(await at('[data-lane-row][data-ended]').count(), 0, 'no grey row');
    must(g.includes('landed'), 'merged and waiting is there'); eq((await groups()).find((x) => x.id === 'action').n, 1, 'Needs action, off'); await shot('d21-stages-off');
    await btn.click(); await b.page.waitForTimeout(400); eq(await btn.getAttribute('aria-pressed'), 'true', 'pressed');
    eq(await tab(), 32, 'the tab, on'); g = await groups(); const ids = g.map((x) => x.id); const last = ids.slice(-3); eq(last, ['base', 'finished', 'archived'], 'the open groups, Quiet, Base branches, then Finished, then Archived only: the last three'); must(ids.indexOf('quiet') < ids.indexOf('base'), `Quiet before Base: ${ids}`);
    eq(g.find((x) => x.id === 'finished').n, 20, 'Finished 20'); eq(g.find((x) => x.id === 'archived').n, 3, 'Archived only 3'); eq(g.find((x) => x.id === 'action').n, 1, 'Needs action, on'); eq(await at('[data-lane-row][data-ended]').count(), 20, 'twenty grey rows'); await shot('d21-stages');
    await b.page.reload({ waitUntil: 'load' }); await at('[data-lane-row]').first().waitFor({ state: 'visible' }); eq(await toggle().getAttribute('aria-pressed'), 'true', 'kept over a reload');
    await toggle().click(); await b.page.waitForTimeout(300); // off again for the next step
  });
  await step('03 D21 Dial: ' + (SIDE === 'before' ? 'done lines between open ones' : 'off, then on'), async () => {
    await goto(); await at('[data-key="v:dial"]').click(); await at('[data-spoke]').first().waitFor({ state: 'visible' }); await b.page.waitForTimeout(500);
    if (SIDE === 'before') { const all = await spokes(); console.log(`     spokes ${all.length}, done ${all.filter((x) => x.done).length}, ended-archived none`); const by = sectorOrder(await spokes()); must(Object.values(by).some((f) => !together(f)), `a sector with a done line before an open one: ${JSON.stringify(by)}`); must(/\d+ done/.test(await centre()), `n done in the centre: ${await centre()}`); await shot('d21-dial'); return; }
    let s = await spokes(); eq(s.filter((x) => x.done).length, 0, 'open lines only'); eq(s.length, 12, 'twelve open lines'); must(!/\d+ done/.test(await centre()), `no n done in the centre: ${await centre()}`); await shot('d21-dial-off');
    await toggle().click(); await b.page.waitForTimeout(500); s = await spokes(); eq(s.filter((x) => x.done).length, 20, 'twenty done lines'); eq(await at('.brwedges [data-ended]').evaluateAll((l) => l.filter((n) => Number(getComputedStyle(n).opacity) <= 0.4).length), 20, 'and their coloured fields are faint too'); const by = sectorOrder(s); must(Object.values(by).every(together), `the done lines together after the open ones: ${JSON.stringify(by)}`);
    must(s.filter((x) => x.done).every((x) => x.op < 0.5), `fainter: ${s.filter((x) => x.done).map((x) => x.op).join()}`); await shot('d21-dial');
  });
  await step('04 D22 strips: ' + (SIDE === 'before' ? '14 px, muted' : '17 px, 600, a tint and an edge'), async () => {
    await goto(); const l = await strip('stripL'), r = await strip('stripR'); eq([l.text, r.text], ['Activity', 'CI'], 'the names'); const rgb = (c) => (/^color\(srgb /.test(c) ? c.slice(11).split(' ').slice(0, 3).map((x) => parseFloat(x) * 255) : (/rgba?\(([^)]+)\)/.exec(c)?.[1] ?? '').split(',').map((x) => parseFloat(x)).slice(0, 3));
    const page = await b.page.evaluate(() => getComputedStyle(document.body).backgroundColor); const dist = (a, c) => Math.hypot(...rgb(a).map((v, i) => v - rgb(c)[i]));
    console.log(`     strips: ${JSON.stringify({ l, r })}`);
    if (SIDE === 'before') { eq([l.px, r.px], [14, 14], 'font size'); await shot('d22-strips'); return; }
    eq([l.px, r.px], [17, 17], 'font size'); eq([l.weight, r.weight], [600, 600], 'weight'); eq([l.bw, r.bw], ['1px', '1px'], 'edge'); must(dist(l.bg, page) > 12 && dist(r.bg, page) > 12, `a tint, not the colour of the page: ${l.bg} on ${page}`); must(!l.cut && !r.cut, 'the name is not cut');
    const box = await pageBox(); must(box.over <= 0, `the page does not scroll sideways: ${box.over}`);
    for (const path of ['/board', '/activity', '/ci']) { await b.page.goto(new URL(path, b.page.url()).href, { waitUntil: 'load' }); const tabs = b.page.locator('.sidetab:visible'); await tabs.first().waitFor({ state: 'visible' }); const px = await tabs.evaluateAll((l) => l.map((n) => getComputedStyle(n).fontSize)); must(px.length >= 1 && px.every((x) => x === '17px'), `${path}: ${px}`); console.log(`     ${path}: ${px.length} strip(s) at 17 px`); }
    for (const t of ['light', 'warm']) { await goto(); await b.page.evaluate((x) => { document.documentElement.dataset.theme = x; }, t); await b.page.waitForTimeout(200); const s3 = await strip('stripL'); eq([s3.px, s3.weight], [17, 600], `${t}`); await b.page.screenshot({ path: join(b.SHOTS, `${SIDE}-d22-strips-${t}.png`) }); }
    await goto(); await b.page.setViewportSize({ width: 1366, height: 768 }); await b.page.waitForTimeout(300); const small = await strip('stripL'); must(!small.cut, '1366: not cut'); must((await pageBox()).over <= 0, '1366: no sideways scroll');
  });
  await b.step('05 no page error, nothing leaves this machine', async () => { eq(b.errors.slice(0, 3), [], 'errors'); });
} catch (e) { console.log(`stopped: ${String(e.stack).split('\n').slice(0, 3).join(' ')}`); }
await b.end();

// NH-T23 [sev:high] Dev Desk T-0432 step NH: the Keepers block of the Machines tab keeps the whole row, with 1, 2 and 3 machine cards next to Claude usage and Top token use.
// Live bug: with 2 machine cards the block fell into the right column (about 170 px wide): no name showed, "Running" read "Run", the Passcode box ran out of the block.
// NH-T4 missed it because its desk has only 1 machine card. Here the machines after the first one report in through the inbox, as on the live desk.
// s1 the block is as wide as the row above it (the other blocks of the grid, side by side) · s2 each keeper name shows whole: its text is the config label and it is not clipped
// s3 the state word shows whole ("Running") · s4 the Passcode box sits inside the block · s5 no sideways scroll · at 1366, 1920 and 390 wide, with 1, 2 and 3 machine cards.
// Shots only with DD_SHOTS=1: nh-t23-keepers-<machines>m-<width>.png.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ALPHA_LABEL, keepersDesk, loadPlaywright, phoneBrowser, skipWhy } from './fixtures/keepers-desk.mjs';

const pw = await loadPlaywright();
const WIDTHS = [1366, 1920, 390];
const LABELS = { alpha: ALPHA_LABEL, bravo: 'Bravo keeper', gone: 'Gone keeper' };
const SYS = (at) => ({ at, cpu: 7.5, cores: 4, mem: { used: 1e9, total: 8e9 }, load: [0.5, 0.6, 0.7], top: [{ pid: 1, cpu: 4, mem: 1, cmd: 'p' }] });

for (const machines of [1, 2, 3]) for (const width of WIDTHS) {
  test(`NH-T23 the Keepers block keeps the whole row with ${machines} machine card(s) at ${width}`, { skip: skipWhy(pw) }, async (t) => {
    assert.ok(pw, 'Playwright not found'); const d = await keepersDesk(t); const base = `http://127.0.0.1:${d.P}`;
    // the desk itself is card 1; each other machine reports in through the inbox
    const inbox = join(d.board, 'inbox'); mkdirSync(inbox, { recursive: true });
    for (const name of ['mac', 'boxtwo'].slice(0, machines - 1)) writeFileSync(join(inbox, `${name}.sys`), JSON.stringify({ machine: name, at: Date.now(), system: SYS(Date.now()), usage: [] }));
    const b = await phoneBrowser(t, pw, base, { id: 'nh-t23', tag: `${machines}m-${width}`, size: { width, height: 1080 }, https: true }); const { page } = b;
    await page.locator('#sysTab').click(); const block = b.by('keepers'); await block.waitFor({ state: 'visible' });
    await page.locator('[data-card="usage"]').waitFor({ state: 'attached' }); await page.locator('[data-card="tokens"]').waitFor({ state: 'attached' });
    await page.waitForFunction((n) => document.querySelectorAll('#systemMain [data-card]').length >= n + 2, machines);
    // the owner has moved and sized the cards (the live desk keeps a saved layout): the cards sit on their cells, 3 of 12 columns at least, as on the live desk
    const ids = await page.locator('#systemMain [data-card]').evaluateAll((els) => els.map((e) => e.dataset.card));
    const cell = (id, i) => { const mach = ids.filter((x) => x !== 'usage' && x !== 'tokens'), k = mach.indexOf(id);
      if (k >= 0) return { x: (k % 3) * 4, y: 0, w: 4, h: 9 }; return id === 'usage' ? (mach.length >= 3 ? { x: 0, y: 9, w: 4, h: 9 } : { x: 8, y: 0, w: 4, h: 13 }) : { x: mach.length >= 3 ? 4 : 0, y: mach.length >= 3 ? 9 : 9, w: 8, h: 4 }; };
    const saved = await page.evaluate(async (set) => (await fetch('/api/layout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tab: 'system', set }) })).status, Object.fromEntries(ids.map((id, i) => [id, cell(id, i)])));
    assert.equal(saved, 200, 'the layout is saved'); await page.reload(); await page.locator('#sysTab').click(); await block.waitFor({ state: 'visible' });
    if (width > 640) await page.waitForFunction(() => document.querySelector('#systemMain').dataset.gridOn !== undefined);
    await b.shot('keepers');
    // s1 (asked last, so the reds of s2 to s5 show first) the block is as wide as the row of the other blocks of the grid
    const m = await page.evaluate(() => {
      const box = document.querySelector('[data-testid="keepers"]'), grid = box.parentElement; const r = (e) => { const x = e.getBoundingClientRect(); return { left: x.left, right: x.right, top: x.top, bottom: x.bottom }; };
      const above = [...grid.children].filter((c) => c !== box && c.offsetParent !== null && c.getBoundingClientRect().height > 0).map(r);
      return { block: r(box), above, pass: r(document.querySelector('[data-testid="keepers-passcode"]')) };
    });
    // s2 s3 each name and state word shows whole
    for (const id of ['alpha', 'bravo', 'gone']) {
      const name = b.by(`keeper-${id}`).locator('.keepers-name'); assert.equal((await name.innerText()).trim(), LABELS[id], `the name of ${id}`);
      const fit = async (loc) => loc.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
      const n = await fit(name); assert.ok(n.scroll <= n.client, `the name of ${id} is cut: ${n.scroll} over ${n.client}`);
      const st = b.by(`keeper-${id}-state`); assert.match(await st.innerText(), /^\s*Running\s*$/, `the state of ${id}`);
      const s = await fit(st.locator('span').last()); assert.ok(s.scroll <= s.client, `the state word of ${id} is cut: ${s.scroll} over ${s.client}`);
    }
    // s4 the Passcode box sits inside the block
    assert.ok(m.pass.left >= m.block.left - 0.5 && m.pass.right <= m.block.right + 0.5 && m.pass.top >= m.block.top - 0.5 && m.pass.bottom <= m.block.bottom + 0.5, 'the Passcode box is inside the block');
    // s5 no sideways scroll
    assert.ok(await b.wide() <= width, `the page scrolls sideways: ${await b.wide()} over ${width}`);
    assert.deepEqual(b.errors, [], 'no script error');
    const bw = m.block.right - m.block.left; const aboveW = Math.max(...m.above.map((x) => x.right)) - Math.min(...m.above.map((x) => x.left));
    assert.ok(m.above.length >= 1, 'there are other blocks next to the block');
    assert.ok(bw >= aboveW - 2, `the block is ${bw} px wide, the row of the other blocks ${aboveW} px`);
    assert.ok(bw >= 0.6 * (await page.locator('#systemMain').evaluate((el) => el.getBoundingClientRect().width)), 'the block is over 60 percent of the main area');
  });
}

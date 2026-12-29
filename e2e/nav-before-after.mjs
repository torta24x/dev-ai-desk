// The six before and after pictures of the NAV work (T-0326, T-0327, T-0331, T-0333, T-0335, T-0336), each 1920 wide: left the base, right the new head.
// Run after e2e/nav-page.mjs: PLAYWRIGHT_DIR=<folder> NAV_BEFORE=<folder with before-board.png and so on> NAV_AFTER=<DESK_E2E_SHOTS of nav-page> HEAD_SHA=<sha> node e2e/nav-before-after.mjs <docs/before-after/<branch>>
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const { PLAYWRIGHT_DIR, NAV_BEFORE, NAV_AFTER, HEAD_SHA, BASE_SHA = '14a415b' } = process.env; const OUT = process.argv[2];
if (!PLAYWRIGHT_DIR || !NAV_BEFORE || !NAV_AFTER || !HEAD_SHA || !OUT) { console.log('need PLAYWRIGHT_DIR, NAV_BEFORE, NAV_AFTER, HEAD_SHA and the folder to write to'); process.exit(2); }
const { chromium } = createRequire(PLAYWRIGHT_DIR.replace(/\/?$/, '/'))('@playwright/test'); mkdirSync(OUT, { recursive: true });
const PAIRS = [['addresses', 'before-board', 't0326-ticket-address'], ['margins', 'before-board', 't0327-margins-board'], ['prompts-off', 'before-prompts', 't0331-header-no-prompts'], ['threads-off', 'before-threads', 't0333-header-no-threads'], ['filters-in-tabs', 'before-filters', 't0335-board-filter'], ['side-tabs', 'before-activity', 't0336-strips-activity']];
const data = (dir, f) => `data:image/png;base64,${readFileSync(join(dir, f)).toString('base64')}`; const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 600 } });
  for (const [name, before, after] of PAIRS) {
    const half = (label, src) => `<figure><figcaption>${label}</figcaption><img src="${src}"></figure>`;
    await page.setContent(`<style>body{margin:0;background:#fff;color:#111;font:600 18px 'IBM Plex Sans',system-ui,sans-serif;display:flex;align-items:flex-start}figure{margin:0;width:960px;box-sizing:border-box}figcaption{padding:12px 16px;border-bottom:1px solid #ccd}img{width:100%;display:block}figure+figure{border-left:2px solid #ccd}</style>${half(`Before ${BASE_SHA}`, data(NAV_BEFORE, `${before}.png`))}${half(`After ${HEAD_SHA}`, data(NAV_AFTER, `${after}-1920.png`))}`);
    await page.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0)); await page.screenshot({ path: join(OUT, `${name}.png`), fullPage: true }); console.log(`made ${name}.png`);
  }
} finally { await browser.close(); }

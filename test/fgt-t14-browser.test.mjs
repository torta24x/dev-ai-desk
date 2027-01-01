// FGT-T14 [sev:high] Dev Desk T-0437: the reset link in a real browser, at 1920x1080 and 390x844.
// Owner words (verbatim): "Forgot the password , please add forgot password option on the page and enable that I will reset and login"
// §1 the sign-in page with the link; the ask form after an ask; the reset form; the changed note: each found by data-testid, each shot
// §2 no request leaves the desk (every request goes to the scratch desk's own address)
// Pattern: favicon-browser.test.mjs. Skips with a reason when Playwright is not found; fails instead when DD_SHOTS=1.
// Shots only with DD_SHOTS=1, to DD_SHOT_DIR (default: a scratch folder): fgt-01-link, fgt-02-ask, fgt-03-reset, fgt-04-changed, each -1920 and -390.
// Mutant: an outside address in the page (the request check).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ASKED_OK, resetDesk } from './fixtures/reset-desk.mjs';

const SHOTS = process.env.DD_SHOTS === '1';
const SHOT_DIR = process.env.DD_SHOT_DIR || join(tmpdir(), 'fgt-shots');
async function loadPlaywright() {
  const tries = [];
  if (process.env.DD_PLAYWRIGHT) tries.push(() => import(pathToFileURL(process.env.DD_PLAYWRIGHT).href));
  if (process.env.DD_PLAYWRIGHT_ROOT) tries.push(() => createRequire(join(process.env.DD_PLAYWRIGHT_ROOT, '/'))('@playwright/test'));
  tries.push(() => import('playwright'));
  for (const f of tries) { try { const m = await f(); const pw = m.default ?? m; if (pw.chromium) return pw; } catch { /* next */ } }
  return null;
}
const pw = await loadPlaywright();
const SKIP = !pw && !SHOTS ? 'Playwright not found (set DD_PLAYWRIGHT_ROOT, or DD_SHOTS=1 to make this a failure)' : false;

for (const [name, viewport] of [['1920', { width: 1920, height: 1080 }], ['390', { width: 390, height: 844 }]]) {
  test(`FGT-T14 the sign-in page with the reset link at ${name}`, { skip: SKIP }, async (t) => {
    assert.ok(pw, 'Playwright not found');
    const d = await resetDesk(t); const base = `http://127.0.0.1:${d.port.public}`;
    const browser = await pw.chromium.launch(); t.after(() => browser.close());
    const ctx = await browser.newContext({ viewport }); const page = await ctx.newPage(); const outside = [], errors = [];
    page.on('request', (q) => { if (!q.url().startsWith(base) && !q.url().startsWith('data:')) outside.push(q.url()); }); page.on('pageerror', (e) => errors.push(String(e)));
    if (SHOTS) mkdirSync(SHOT_DIR, { recursive: true }); const shot = (n) => (SHOTS ? page.screenshot({ path: join(SHOT_DIR, `fgt-${n}-${name}.png`) }) : null);
    const by = (id) => page.locator(`[data-testid="${id}"]`);

    await page.goto(`${base}/login`); await by('forgot-link').waitFor(); assert.equal(await by('forgot-link').isVisible(), true); assert.equal(await by('forgot-form').isVisible(), false); await shot('01-link');
    await by('forgot-link').click(); await by('forgot-form').waitFor({ state: 'visible' }); await by('forgot-name').fill('  Owner1@Example.test ');
    const job = d.spawn.until(1); await by('forgot-send').click(); await by('forgot-note').filter({ hasText: ASKED_OK.message }).waitFor(); await shot('02-ask');
    const sent = await job; await sent.written; const line = JSON.parse(sent.stdin); assert.equal(line.name, 'owner1', 'the page sent the name trimmed and in lower case'); sent.exit(0); await d.reset.idle();

    await page.goto(`${base}/login#reset=${sent.token}`); await by('reset-form').waitFor({ state: 'visible' });
    assert.ok(!page.url().includes(sent.token), 'the token left the address bar'); assert.equal(await by('forgot-form').isVisible(), false); await shot('03-reset');
    await by('reset-new').fill('a brand new made up passcode'); await by('reset-again').fill('a brand new made up passcode'); await by('reset-set').click();
    await by('changed-note').filter({ hasText: 'Passcode changed' }).waitFor(); assert.equal(await by('reset-form').isVisible(), false); assert.ok(page.url().startsWith(`${base}/login`), 'the page did not move'); await shot('04-changed');
    assert.deepEqual(outside, [], 'no request leaves the desk'); assert.deepEqual(errors, [], 'no script error');
    assert.equal(d.passcodes.check('owner1', 'a brand new made up passcode'), true);
    if (SHOTS) for (const n of ['01-link', '02-ask', '03-reset', '04-changed']) assert.ok(existsSync(join(SHOT_DIR, `fgt-${n}-${name}.png`)));
  });
}

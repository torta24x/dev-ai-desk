// NH-T2 [sev:high] Dev Desk T-0432 step NH, path H4: "Sign in again" on the Accounts page, on a phone (390x844), on the public listener.
// The owner presses "Sign in again" on a saved account: the link and the code box show; the code is pasted; Save files the new sign-in.
// The Claude program is test/fixtures/fake-login.sh (it expires at 1900000000000); the profile answer is a stand-in on 127.0.0.1. Nothing real is asked.
// May be green at once: then mutant M1 (the control hidden at 640 px or less) is the red. Shots only with DD_SHOTS=1 (nh-t2-*-390.png).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadPlaywright, phoneBrowser, phoneDesk, skipWhy } from './fixtures/keepers-desk.mjs';

const pw = await loadPlaywright();
test('NH-T2 the owner signs a saved account in again on a phone', { skip: skipWhy(pw) }, async (t) => {
  assert.ok(pw, 'Playwright not found'); const d = await phoneDesk(t); const b = await phoneBrowser(t, pw, d.base, { id: 'nh-t2' }); const { page } = b;
  const before = d.slot().expiresAt; assert.notEqual(before, 1900000000000);
  await page.locator('#accBtn').click(); const again = page.locator('#accAgain-work'); await again.waitFor({ state: 'visible' }); assert.equal(await again.isVisible(), true, 'the button is on the page at 390');
  const at = await again.boundingBox(); assert.ok(at.x >= 0 && at.x + at.width <= 390, `the button sits inside the screen: ${JSON.stringify(at)}`); await b.shot('01-row');
  await again.click(); const link = page.locator('a', { hasText: 'Sign in to Claude' }); await link.waitFor({ state: 'visible' });
  assert.equal(await link.getAttribute('href'), 'https://claude.example/oauth?state=abc', 'the link of the program'); const code = page.locator('#accCode'); await code.waitFor({ state: 'visible' });
  const c = await code.boundingBox(); assert.ok(c.x >= 0 && c.x + c.width <= 390, 'the code box sits inside the screen'); assert.ok(await b.wide() <= 390, 'no sideways scroll'); await b.shot('02-code');
  await code.fill('good-code'); const save = page.getByRole('button', { name: 'Save account' }); assert.equal(await save.isVisible(), true); await save.click();
  await page.locator('#accCode').waitFor({ state: 'detached' });
  await page.waitForFunction(() => /Saved work|Live now: work/.test(document.body.innerText)); await b.shot('03-saved');
  assert.equal(d.slot().expiresAt, 1900000000000, 'the new sign-in is filed'); assert.equal(d.slot().accessToken, 'tok-work');
  assert.ok(await b.wide() <= 390, 'no sideways scroll after the save'); assert.deepEqual(b.outside, [], 'no request leaves the desk'); assert.deepEqual(b.errors, [], 'no script error');
});

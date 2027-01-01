// NH-T1 [sev:high] Dev Desk T-0432 step NH, path H2: the owner ticks the projects that a view user sees, on a phone (390x844), on the public listener.
// Owner words (verbatim): "As we are not working independently, we need my constant support. Why is that so?"
// The owner signs in with the page's own form, opens Accounts, opens "What view users see", ticks one project. The tick is in view-projects.json; no sideways scroll.
// This may be green at once: then mutant M1 (the control is hidden at 640 px or less) is the red. Shots only with DD_SHOTS=1 (nh-t1-*-390.png).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadPlaywright, phoneBrowser, phoneDesk, skipWhy } from './fixtures/keepers-desk.mjs';

const pw = await loadPlaywright();
test('NH-T1 the owner ticks a project for view users on a phone', { skip: skipWhy(pw) }, async (t) => {
  assert.ok(pw, 'Playwright not found'); const d = await phoneDesk(t); const b = await phoneBrowser(t, pw, d.base, { id: 'nh-t1' });
  const { page } = b; await page.locator('#accBtn').click(); const box = page.locator('#viewProjects'); await box.waitFor({ state: 'visible' });
  assert.equal(await box.isVisible(), true, 'the box is on the page at 390'); await box.locator('summary').click();
  const tick = page.locator('input[data-project="alpha-app"]'); await tick.waitFor({ state: 'visible' }); assert.equal(await tick.isVisible(), true, 'the tick is visible at 390');
  assert.equal(await tick.isChecked(), false, 'nothing is ticked from the start'); assert.deepEqual(d.ticks(), []);
  const at = await tick.boundingBox(); assert.ok(at && at.width > 0 && at.height > 0 && at.x >= 0 && at.x + at.width <= 390, `the tick sits inside the screen: ${JSON.stringify(at)}`);
  assert.ok(await b.wide() <= 390, 'no sideways scroll on the page'); await b.shot('01-before');
  await tick.click(); await page.locator('#viewProjects .muted[role="status"]').filter({ hasText: 'View users see 1 of 2 projects' }).waitFor();
  assert.equal(await tick.isChecked(), true); assert.deepEqual(d.ticks(), ['alpha-app'], 'the tick is in view-projects.json');
  assert.ok(await b.wide() <= 390, 'no sideways scroll after the tick'); await b.shot('02-ticked');
  await tick.click(); await page.locator('#viewProjects .muted[role="status"]').filter({ hasText: 'View users see no project' }).waitFor(); assert.deepEqual(d.ticks(), [], 'the tick comes off again');
  assert.deepEqual(b.outside, [], 'no request leaves the desk'); assert.deepEqual(b.errors, [], 'no script error');
});

// NH-T3 [sev:high] Dev Desk T-0432 step NH, path H11: the chain-flow switch in the header, on a phone (390x844), on the public listener.
// The owner presses a level; the flow file of the scratch home holds the new word; the chip says it. May be green at once: then mutant M1 (hidden at 640 px or less) is the red.
// Shots only with DD_SHOTS=1 (nh-t3-*-390.png).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadPlaywright, phoneBrowser, phoneDesk, skipWhy } from './fixtures/keepers-desk.mjs';

const pw = await loadPlaywright();
test('NH-T3 the owner switches the chain flow on a phone', { skip: skipWhy(pw) }, async (t) => {
  assert.ok(pw, 'Playwright not found'); const d = await phoneDesk(t, { flow: 'medium' }); const b = await phoneBrowser(t, pw, d.base, { id: 'nh-t3' }); const { page } = b;
  const sw = page.locator('#flowSw'); await sw.waitFor({ state: 'visible' }); assert.equal(await sw.isVisible(), true, 'the switch is on the page at 390');
  const chip = sw.locator('[data-flow-chip]'); await chip.filter({ hasText: 'Flow: Medium' }).waitFor(); await b.shot('01-medium');
  const l2 = sw.locator('button[data-flow="advanced2"]'); await l2.waitFor({ state: 'visible' }); assert.equal(await l2.isVisible(), true, 'a level button is visible');
  const at = await l2.boundingBox(); assert.ok(at.x >= 0 && at.x + at.width <= 390 && at.width > 0, `the button sits inside the screen: ${JSON.stringify(at)}`); assert.equal(await l2.isEnabled(), true, 'an owner may press it');
  await l2.click(); await chip.filter({ hasText: 'Flow: Advanced L2' }).waitFor(); assert.equal(d.flowWord(), 'advanced2', 'the flow file holds the new word'); assert.equal(await l2.getAttribute('aria-pressed'), 'true');
  assert.ok(await b.wide() <= 390, 'no sideways scroll'); await b.shot('02-level-2');
  await sw.locator('button[data-flow="medium"]').click(); await chip.filter({ hasText: 'Flow: Medium' }).waitFor(); assert.equal(d.flowWord(), 'medium', 'and back');
  assert.deepEqual(b.outside, [], 'no request leaves the desk'); assert.deepEqual(b.errors, [], 'no script error');
});

// NH-T4 [sev:high] Dev Desk T-0432 step NH, paths H13 and H14: Pause and Play of the keepers on the System tab, on a phone (390x844) and at 1920x1080.
// Owner words (verbatim): "As we are not working independently, we need my constant support. Why is that so?"
// A real start of the desk (node src/server.mjs) with 3 keeper rows; the owner signs in on the PUBLIC listener with the page's own form.
// s1 the block "Keepers" is on the System tab (testid keepers; keeper-<id>, keeper-<id>-state, keeper-<id>-btn) · s2 Pause writes the flag and the row says Paused; Play removes it
// s3 a keeper that also stops others says so in its label ("Alpha (also stops Bravo cards)"), the row shows that text, and no press asks a question (no dialog) · s4 at 390: each button 44 px high or more, no sideways scroll
// s5 at 1920x1080 the working area starts in the top 15 percent · s6 each press wrote 1 log line. Shots only with DD_SHOTS=1: nh-t4-keepers-390.png and -1920.png.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALPHA_LABEL, PASS, keepersDesk, loadPlaywright, look, phoneBrowser, skipWhy } from './fixtures/keepers-desk.mjs';

const pw = await loadPlaywright();
const SIZES = [['390', { width: 390, height: 844 }], ['1920', { width: 1920, height: 1080 }]];

for (const [tag, size] of SIZES) {
  test(`NH-T4 the owner pauses and plays the keepers at ${tag}`, { skip: skipWhy(pw) }, async (t) => {
    assert.ok(pw, 'Playwright not found'); const d = await keepersDesk(t); const base = `http://127.0.0.1:${d.P}`;
    const b = await phoneBrowser(t, pw, base, { id: 'nh-t4', tag, size, https: true }); const { page } = b; const dialogs = [];
    page.on('dialog', async (dlg) => { dialogs.push(dlg.message()); await dlg.dismiss(); });
    await page.locator('#sysTab').click(); const block = b.by('keepers'); await block.waitFor({ state: 'visible' });
    assert.equal(await block.isVisible(), true, 'the Keepers block is on the System tab');
    for (const id of ['alpha', 'bravo', 'gone']) for (const part of ['', '-state', '-btn']) assert.equal(await b.by(`keeper-${id}${part}`).count(), 1, `testid keeper-${id}${part}`);
    assert.ok((await b.by('keeper-alpha').innerText()).includes(ALPHA_LABEL), 'the row shows the whole label, with its "also stops" words'); assert.match(await b.by('keeper-alpha-state').innerText(), /Running/); assert.equal((await b.by('keeper-alpha-btn').innerText()).trim(), 'Pause');
    assert.ok(!(await block.innerText()).includes(d.flags), 'no path on the page'); await b.shot('keepers');
    // s4 phone: the buttons are big enough to press, the page does not scroll sideways
    if (tag === '390') { for (const id of ['alpha', 'bravo', 'gone']) { const box = await b.by(`keeper-${id}-btn`).boundingBox(); assert.ok(box.height >= 44, `the button of ${id} is ${box.height} px high`); assert.ok(box.x >= 0 && box.x + box.width <= 390, `the button of ${id} sits inside the screen`); } assert.ok(await b.wide() <= 390, 'no sideways scroll'); }
    // s5 desktop: the working area starts in the top 15 percent
    if (tag === '1920') { const top = await page.locator('#systemMain').evaluate((el) => el.getBoundingClientRect().top); assert.ok(top <= 0.15 * 1080, `the working area starts at ${top} px`); }
    // s2 and s3 a press asks nothing
    await b.by('keepers-passcode').fill(PASS('owner1')); await b.by('keeper-alpha-btn').click(); await b.by('keeper-alpha-state').filter({ hasText: /Paused/ }).waitFor();
    assert.deepEqual(dialogs, [], 'no question is asked'); assert.equal(look(d.flag('alpha')).kind, 'file', 'the flag is there'); assert.equal((await b.by('keeper-alpha-btn').innerText()).trim(), 'Play');
    await b.by('keepers-passcode').fill(PASS('owner1')); await b.by('keeper-bravo-btn').click(); await b.by('keeper-bravo-state').filter({ hasText: /Paused/ }).waitFor(); assert.equal(dialogs.length, 0, 'no question'); assert.equal(look(d.flag('bravo')).kind, 'file');
    await b.shot('keepers-paused');
    await b.by('keepers-passcode').fill(PASS('owner1')); await b.by('keeper-alpha-btn').click(); await b.by('keeper-alpha-state').filter({ hasText: /Running/ }).waitFor(); assert.equal(look(d.flag('alpha')), null, 'Play removes the flag'); assert.equal(dialogs.length, 0, 'Play asks nothing');
    // the state is read from the desk, not kept in the page: still paused after a reload
    await page.reload(); await b.by('keepers').waitFor({ state: 'visible' }); assert.match(await b.by('keeper-bravo-state').innerText(), /Paused/, 'still paused after a reload');
    // s6 the log: pause alpha, pause bravo, play alpha
    assert.deepEqual(d.log().map((l) => `${l.id}:${l.action}:${l.result}:${l.listener}`), ['alpha:pause:done:public', 'bravo:pause:done:public', 'alpha:play:done:public']);
    assert.deepEqual(b.outside, [], 'no request leaves the desk'); assert.deepEqual(b.errors, [], 'no script error');
  });
}

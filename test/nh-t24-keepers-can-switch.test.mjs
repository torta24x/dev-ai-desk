// NH-T24 [sev:high] Dev Desk T-0432 step NH, door ruling: GET /api/keepers says, for each row, whether THIS door takes the NEXT press (canSwitch).
// canSwitch is false ONLY for a keeper with "phone": false, running, at the public door. Play is allowed at both doors, so a paused one keeps its Play button.
// The desk works it out with the same function that refuses the press; the 403 phone_off stays.
// s1 both doors x running and paused x phone true and false: canSwitch · s2 a row holds id, label, state, since and canSwitch, nothing else
// s3 the 403 phone_off of the press stays · s4 the page at the public door: a running phone:false keeper shows "Only on the machine itself" and no button; paused, it shows Play.
// Made-up keepers only. Shots only with DD_SHOTS=1: nh-t24-can-switch-1920.png.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { flagFolder, keepersDesk, loadPlaywright, phoneBrowser, skipWhy } from './fixtures/keepers-desk.mjs';

const pw = await loadPlaywright();
const WORDS = 'Only on the machine itself';
async function desk(t) {
  const dir = flagFolder(t); for (const n of ['watcher', 'open', 'watcher2', 'open2']) mkdirSync(join(dir, n));
  const row = (id, label, phone) => ({ id, label, flag: join(dir, id, 'stopped'), resumeHours: null, ...(phone === undefined ? {} : { phone }) });
  return keepersDesk(t, { keepers: { rows: [row('watcher', 'Watcher keeper', false), row('open', 'Open keeper', true), row('watcher2', 'Second watcher', false), row('open2', 'Open keeper two')] } });
}
const by = (rows, id) => rows.find((r) => r.id === id);

test('NH-T24 s1 s2 canSwitch at both doors, running and paused, phone true and false', async (t) => {
  const d = await desk(t);
  const want = (door, id, paused) => !(id.startsWith('watcher') && !paused && door === 'public');
  for (const paused of [false, true]) {
    if (paused) for (const id of ['watcher', 'open']) assert.equal((await d.post('local', { id, state: 'pause' })).status, 200, `pause ${id} at the local door`);
    for (const door of ['local', 'public']) {
      const rows = await d.rowsOf(door); assert.ok(Array.isArray(rows), `rows at ${door}`);
      for (const id of paused ? ['watcher', 'open'] : ['watcher', 'open', 'watcher2', 'open2']) {
        const r = by(rows, id); assert.equal(r.canSwitch, want(door, id, paused), `${door} ${paused ? 'paused' : 'running'} ${id}: canSwitch ${r.canSwitch}`);
        assert.deepEqual(Object.keys(r).sort(), ['canSwitch', 'id', 'label', 'since', 'state'], `the row of ${id} holds nothing else`);
      }
    }
  }
});

test('NH-T24 s3 the press of a running phone:false keeper at the public door is still refused, 403 phone_off', async (t) => {
  const d = await desk(t); const r = await d.post('public', { id: 'watcher', state: 'pause' });
  assert.equal(r.status, 403, r.text); assert.equal(r.json?.error, 'phone_off');
});

test('NH-T24 s4 the page at the public door: the words for a running phone:false keeper, Play when it is paused', { skip: skipWhy(pw) }, async (t) => {
  assert.ok(pw, 'Playwright not found'); const d = await desk(t); const base = `http://127.0.0.1:${d.P}`;
  const b = await phoneBrowser(t, pw, base, { id: 'nh-t24', tag: '1920', size: { width: 1920, height: 1080 }, https: true }); const { page } = b;
  await page.locator('#sysTab').click(); await b.by('keepers').waitFor({ state: 'visible' });
  const row = b.by('keeper-watcher'); assert.ok((await row.innerText()).includes(WORDS), 'the words are in the row');
  assert.equal(await b.by('keeper-watcher-btn').count(), 0, 'no button for a running phone:false keeper');
  assert.equal(await b.by('keeper-open-btn').count(), 1, 'the other keepers keep their button');
  await b.shot('can-switch');
  assert.equal((await d.post('local', { id: 'watcher', state: 'pause' })).status, 200);
  await page.reload(); await b.by('keepers').waitFor({ state: 'visible' }); await b.by('keeper-watcher-state').filter({ hasText: /Paused/ }).waitFor();
  assert.equal((await b.by('keeper-watcher-btn').innerText()).trim(), 'Play', 'paused: the Play button is there at the public door');
  assert.ok(!(await b.by('keeper-watcher').innerText()).includes(WORDS), 'no words when Play is there');
  assert.deepEqual(b.errors, [], 'no script error');
});

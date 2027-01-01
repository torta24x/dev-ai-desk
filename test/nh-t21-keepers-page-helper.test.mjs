// NH-T21 [sev:high] Dev Desk T-0432 step NH, final r1 items 1 and 2: the Keepers block on the whole page (nav-page helper).
// s1 each show of the Machines tab asks GET /api/keepers once; Board and back = one more ask; nothing else of the page changes
// s2 a Keepers block that fails (its mount throws, or its load throws) does not stop the Machines tab
// s3 the helper: a page script with no made-up mount* part fails loud (an error of the page), it does not hang a tab
// Cause of the 39 cancelled of run r1: the helper gave {} for mountKeepers, so keepers.load was no function and each show of a tab hung.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDesk } from './helpers/nav-page.mjs';

const asks = (d) => d.asked.filter((x) => x === 'GET /api/keepers').length;
const race = (p, ms, what) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error(`${what}: no end in ${ms} ms`)), ms).unref())]);

test('NH-T21 s1 each show of the Machines tab asks GET /api/keepers once', async (t) => {
  const d = await openDesk(t, '/'); assert.equal(asks(d), 0, 'the Board asks no keepers');
  await race(d.press('sysTab'), 5000, 'Machines'); assert.equal(d.shown(), 'machines'); assert.equal(asks(d), 1, 'one ask at the first show');
  await race(d.press('deskTab'), 5000, 'Board'); assert.equal(d.shown(), 'board'); assert.equal(asks(d), 1, 'the Board asks nothing');
  await race(d.press('sysTab'), 5000, 'Machines again'); assert.equal(asks(d), 2, 'one more ask at the next show');
  assert.deepEqual(d.errors, []);
  const m = await openDesk(t, '/machines'); assert.equal(m.shown(), 'machines'); assert.equal(asks(m), 1, 'the address /machines asks once'); assert.deepEqual(m.errors, []);
});

test('NH-T21 s2 a Keepers block that fails does not stop the Machines tab', async (t) => {
  const bad = {
    'its mount throws': { mountKeepers: () => { throw new Error('made-up keepers fault'); } },
    'its load throws': { mountKeepers: () => { const load = () => { throw new Error('made-up keepers fault'); }; return { load, refresh: load }; } },
  };
  for (const [what, mod] of Object.entries(bad)) {
    const d = await openDesk(t, '/', { swap: { '/keepers.js': mod } });
    await race(d.press('sysTab'), 5000, what); assert.equal(d.shown(), 'machines', `${what}: the Machines tab shows`); assert.ok(d.calls.includes('machines show'), `${what}: the machines are drawn`);
    await race(d.press('deskTab'), 5000, `${what}, Board`); assert.equal(d.shown(), 'board', `${what}: the other tabs still work`);
  }
});

test('NH-T21 s3 the helper: an import with no made-up mount* part fails loud', async (t) => {
  const d = await race(openDesk(t, '/', { swap: { '/keepers.js': null } }), 10000, 'openDesk');
  assert.ok(d.errors.some((e) => /\/keepers\.js/.test(e) && /mountKeepers/.test(e)), `an error names the script and the part: ${JSON.stringify(d.errors)}`);
});

// MYT-T14 [sev:high] Dev Desk T-0429: My time in the real public/index.html, on the made-up browser of test/helpers/nav-page.mjs: its own address, Back and Forward, and a hidden tab when it is off.
// Owner words (2027-01-01, verbatim): "in the dev desk I should be able to configure where I need to put how much amount of effort, on a daily basis"
// MYT-T14 s1 /my-time opens the page when the board says it is there. s2 the tab, Back and Forward. s3 off: the tab is hidden and the address falls to the Board with no fault.
// MYT-T14 s4 a view user: no tab, no bar, the address falls to the Board. s5 pinned text of index.html and server.mjs: the files, the tab and the bar start hidden.
// MYT-T14 s6 chosen: a name that the page took by itself is no chosen person; a picked one, a kept one and a signed-in one are.
// Mutants: the tab not hidden at the start; /my-time not in the address list; the bar not in the view-user list; the asset not served.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openDesk } from './helpers/nav-page.mjs';
import { loadAddress } from './helpers/nav-kit.mjs';

const file = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

test('MYT-T14 s1 /my-time opens the page when it is there', async (t) => {
  await loadAddress(); const w = await openDesk(t, '/my-time', { on: { myTime: true } }); assert.deepEqual([w.bar.urls, w.shown()], [['/my-time'], 'my-time']); assert.ok(w.visible('mtTab'), 'the tab shows'); assert.ok(w.calls.includes('my-time show')); assert.equal(w.$('mtTab').getAttribute('aria-selected'), 'true'); assert.deepEqual(w.errors, []);
});
test('MYT-T14 s2 the tab opens it, Back and Forward move between it and the Board', async (t) => {
  await loadAddress(); const w = await openDesk(t, '/board', { on: { myTime: true } }); await w.press('mtTab'); assert.deepEqual([w.bar.urls, w.shown()], [['/board', '/my-time'], 'my-time']); await w.press('flowTab'); assert.equal(w.shown(), 'activity');
  await w.bar.back(); await w.settle(); assert.deepEqual([w.bar.here, w.shown()], ['/my-time', 'my-time'], 'Back'); await w.bar.back(); await w.settle(); assert.deepEqual([w.bar.here, w.shown()], ['/board', 'board']); await w.bar.forward(1); await w.settle(); assert.deepEqual([w.bar.here, w.shown()], ['/my-time', 'my-time'], 'Forward'); assert.deepEqual(w.errors, []);
});
test('MYT-T14 s3 off: the tab is hidden and /my-time opens the Board with no fault', async (t) => {
  await loadAddress(); const w = await openDesk(t, '/my-time', { storage: { 'desk-dual:owner1': 'activity' } }); assert.deepEqual([w.bar.urls, w.shown(), w.errors], [['/board'], 'board', []]); assert.ok(!w.visible('mtTab'), 'the tab stays hidden'); assert.ok(!w.calls.includes('my-time show'));
  const v = await openDesk(t, '/board'); assert.ok(!v.visible('mtTab'));
});
test('MYT-T14 s4 a view user has no tab and no bar, and the address falls to the Board', async (t) => {
  await loadAddress(); const w = await openDesk(t, '/my-time', { on: { myTime: true }, viewer: 'viewer1' }); assert.deepEqual([w.bar.urls, w.shown(), w.errors], [['/board'], 'board', []]); assert.ok(!w.visible('mtTab')); assert.ok(!w.visible('mtBar')); assert.ok(!w.calls.includes('my-time show'));
});
test('MYT-T14 s5 pinned text: the page, the tab and the bar start hidden; the files are linked and served', () => {
  const html = file('public/index.html'); assert.match(html, /<link rel="stylesheet" href="\/my-time\.css">/); assert.match(html, /<button id="mtTab"[^>]*data-testid="my-time-tab"[^>]*\bhidden\b[^>]*><svg[^>]*aria-hidden="true">[\s\S]*?<\/svg><span class="w">My time<\/span> <span class="tabn" id="mtN"><\/span><\/button>/);
  assert.match(html, /<div id="mtBar" class="mt-bar" role="status" hidden data-private><\/div>/); assert.match(html, /<main class="g-page" id="myTimeMain" hidden data-testid="my-time-main"><\/main>/); assert.match(html, /import \{ mountMyTime \} from '\/my-time\.js'/);
  assert.match(html, /\(await B\.get\('\/api\/board'\)\)\.myTime\?\.on === true/, 'the one flag that switches it on'); assert.ok(html.indexOf('id="mtBar"') > html.indexOf('</header>'), 'the bar sits under the header');
  const srv = file('src/server.mjs'); assert.match(srv, /'\/my-time\.js': 'text\/javascript'/); assert.match(srv, /'\/my-time\.css': 'text\/css'/); assert.match(file('public/address.js'), /'my-time': \[''\]/); const v = file('public/viewer.js'); assert.ok(v.includes("'#mtTab'") && v.includes("'#mtBar'"), 'view users'); assert.ok(/my-time/.test(v), 'private page');
});
test('MYT-T14 s6 chosen: a name the page took by itself is no chosen person; a kept, a picked and a signed-in one are', async (t) => {
  await loadAddress(); const kept = await openDesk(t, '/board', { on: { myTime: true } }); assert.equal(kept.mtOpts.chosen(), true, 'kept from an earlier pick');
  const own = await openDesk(t, '/board', { on: { myTime: true }, storage: { 'desk-user-auto': '1' } }); assert.equal(own.mtOpts.chosen(), false, 'the page took it'); own.$('me').onchange(); assert.equal(own.mtOpts.chosen(), true, 'now a person picked');
  const none = await openDesk(t, '/board', { on: { myTime: true }, storage: { 'desk-user': '' } }); assert.equal(none.mtOpts.chosen(), false, 'nobody'); none.$('me').disabled = true; assert.equal(none.mtOpts.chosen(), true, 'the sign-in says who');
  assert.match(file('public/index.html'), /if \(me\(\) !== localStorage\.getItem\('desk-user'\)\) localStorage\.setItem\('desk-user-auto', '1'\)/, 'the page marks a name that it takes by itself');
});

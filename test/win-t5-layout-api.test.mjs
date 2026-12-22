// WIN-T5 [sev:critical] Dev Desk T-0218: sizes and places are kept per person on the server, GET and POST /api/layout.
// Owner words (2026-12-22, verbatim): "each section window which is popping up or being placed on left, right, top, bottom should be adjustable"
// §1 nothing saved = rev 0 and no pages · §2 set, delete with null, reset a tab, reset all; rev counts each write
// §3 two open pages that change different windows both keep their change · §4 a person never reads or writes another person's layout, local and public
// §5 one person has one layout on both addresses, and it survives a restart of the desk
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { layoutDesk } from './fixtures/layout-desk.mjs';

const CELL = { x: 6, y: 0, w: 6, h: 8 };
const ok = (r) => { assert.equal(r.status, 200, r.text); return r.json; };

test('WIN-T5 §1 nothing saved answers rev 0, no pages and the name the server knows', async (t) => {
  const d = await layoutDesk(t);
  assert.deepEqual(ok(await d.get('owner1')), { who: 'owner1', rev: 0, pages: {} });
});

test('WIN-T5 §2 set, null, reset of one tab and reset of all; every write answers the whole record and adds 1 to rev', async (t) => {
  const d = await layoutDesk(t); const p = async (b) => { const { rev, pages } = ok(await d.post('owner1', b)); return { rev, pages }; };
  assert.deepEqual(await p({ tab: 'desk', set: { drawer: 700, stage: 512.5 } }), { rev: 1, pages: { desk: { drawer: 700, stage: 512.5 } } });
  assert.deepEqual(await p({ tab: 'system', set: { 'm:alpha': CELL } }), { rev: 2, pages: { desk: { drawer: 700, stage: 512.5 }, system: { 'm:alpha': CELL } } });
  assert.deepEqual(await p({ tab: 'desk', set: { stage: null, drawer: 640 } }), { rev: 3, pages: { desk: { drawer: 640 }, system: { 'm:alpha': CELL } } });
  const r4 = await p({ tab: 'desk', reset: true }); assert.equal(r4.rev, 4); assert.deepEqual(r4.pages.desk ?? {}, {}); assert.deepEqual(r4.pages.system, { 'm:alpha': CELL }, 'the other tab stays');
  await p({ tab: 'usage', set: { ucard: 500 } });
  assert.deepEqual(await p({ reset: 'all' }), { rev: 6, pages: {} });
  const g = ok(await d.get('owner1')); assert.deepEqual([g.rev, g.pages], [6, {}], 'and the read says the same');
});

test('WIN-T5 §3 two pages opened from the same record change different windows at once: both changes stay', async (t) => {
  const d = await layoutDesk(t); await d.post('owner1', { tab: 'desk', set: { drawer: 500 } });
  const all = await Promise.all([['desk', 'stage', 600], ['desk', 'filters', 300], ['system', 'm:alpha', CELL], ['system', 'usage', { x: 0, y: 9, w: 6, h: 4 }]].map(([tab, id, v]) => d.post('owner1', { tab, set: { [id]: v } })));
  all.forEach(ok);
  assert.deepEqual(ok(await d.get('owner1')).pages, { desk: { drawer: 500, stage: 600, filters: 300 }, system: { 'm:alpha': CELL, usage: { x: 0, y: 9, w: 6, h: 4 } } });
  await d.post('owner1', { tab: 'desk', set: { drawer: 501 } }); await d.post('owner1', { tab: 'desk', set: { drawer: 502 } });
  assert.equal(ok(await d.get('owner1')).pages.desk.drawer, 502, 'the same window: the last write wins');
});

test('WIN-T5 §4 a person never reads or writes the layout of another: names in the body, the address or a header change nothing', async (t) => {
  const d = await layoutDesk(t); const mine = { desk: { drawer: 700 } };
  ok(await d.post('owner1', { tab: 'desk', set: { drawer: 700 } }));
  assert.deepEqual(ok(await d.get('person2')), { who: 'person2', rev: 0, pages: {} });
  const forged = { user: 'owner1', who: 'owner1', name: 'owner1' };
  const cookie = await d.login('person2');
  const tries = [d.post('person2', { tab: 'desk', set: { drawer: 401 }, ...forged }), d.post('person2', { tab: 'desk', set: { drawer: 402 } }, {}, '/api/layout?user=owner1&who=owner1'),
    d.pub(cookie, 'POST', { tab: 'desk', set: { drawer: 403 }, ...forged }, { 'x-desk-user': 'owner1' }), d.post('person2', { reset: 'all', ...forged }), d.pub(cookie, 'POST', { reset: 'all', ...forged }, { 'x-desk-user': 'owner1' })];
  for (const r of await Promise.all(tries)) assert.ok(r.status === 200 || r.status === 400, `${r.status} ${r.text}`);
  assert.deepEqual(ok(await d.get('owner1')), { who: 'owner1', rev: 1, pages: mine }, 'the owner keeps the layout, not one write reached it');
  for (const r of [await d.pub(cookie, 'GET', null, { 'x-desk-user': 'owner1' }), await d.get('person2', '/api/layout?user=owner1&who=owner1')]) { assert.equal(ok(r).who, 'person2'); assert.doesNotMatch(r.text, /700|owner1/); }
});

test('WIN-T5 §5 the public address and the local one read one record per person, and a restart keeps it', async (t) => {
  const d = await layoutDesk(t); const cookie = await d.login('person2');
  ok(await d.pub(cookie, 'POST', { tab: 'system', set: { 'm:alpha': CELL } }));
  ok(await d.post('person2', { tab: 'desk', set: { stage: 480 } }));
  const want = { who: 'person2', rev: 2, pages: { system: { 'm:alpha': CELL }, desk: { stage: 480 } } };
  assert.deepEqual(ok(await d.pub(cookie, 'GET')), want); assert.deepEqual(ok(await d.get('person2')), want);
  d.layouts.close(); const again = await d.start(); assert.deepEqual(ok(await again.get('person2')), want);
});

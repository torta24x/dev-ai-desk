// CLK-T4 [sev:med] Dev Desk T-0328: the Board number is the sum of its columns.
// Owner words (29 Dec, verbatim): "the values on the board number, the activity number, the machine has to reflect what is happening underneath"
// Measured 29 Dec: header 336, the columns 326. The other 10: repeats, and tickets whose status no column shows.
// §1 the header number, "of n" and the columns agree: a repeat is not counted, an unknown status is · §2 it stands in Inbox with its own word · §3 its record is as before
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../src/store.mjs';
import { CONFIG, openDesk, openPage } from './helpers/clk-page.mjs';

async function board(t) {
  const dir = mkdtempSync(join(tmpdir(), 'desk-clk4-')); t.after(() => rmSync(dir, { recursive: true, force: true })); const file = join(dir, 'desk.sqlite'); const store = openStore(file, CONFIG);
  const K = Object.fromEntries(['one', 'two', 'ready', 'odd', 'again'].map((n) => [n, store.createTicket({ version: 'V', category: 'C', feature: n, name: `Made-up ${n}`, ownerWords: `made-up words ${n}`, repo: 'zz-alpha' }, 'owner1').key]));
  const db = new DatabaseSync(file, { timeout: 5000 }); const put = db.prepare('UPDATE tickets SET status = ? WHERE id = ?'); for (const [k, s] of [['ready', 'ready'], ['odd', 'backlog'], ['again', 'duplicate']]) assert.equal(put.run(s, Number(K[k].slice(2))).changes, 1); db.close(); // as on the live desk: by hand, no move does it
  const desk = openDesk(t, { store, tickets: 0, collector: false }); const before = await desk.get(`/api/tickets/${K.odd}`);
  return { K, before, page: await openPage(t, { desk, cards: false }), get: desk.get };
}
test('CLK-T4 §1 the header number is what the columns add up to', async (t) => {
  const { page } = await board(t); const c = page.columns(); assert.deepEqual([c.inbox, c.ready], [3, 1]); assert.equal(Object.values(c).reduce((a, n) => a + n, 0), 4); assert.equal(page.text('#boardN'), '4'); assert.match(page.text('#count'), /Tasks done: 0 of 4\b/); assert.equal(page.tiles().length, 4);
});
test('CLK-T4 §2 a ticket of an unknown status is in Inbox with its own word; the others have none', async (t) => {
  const { page, K } = await board(t); const tile = page.tile(K.odd); assert.ok(tile, 'on the board'); assert.equal(tile.closest('.col').dataset.status, 'inbox'); assert.equal(tile.dataset.status, 'backlog'); assert.equal(tile.textContent.split('backlog').length - 1, 1, `the word stands once: ${tile.textContent}`); assert.equal(page.doc.querySelector('#board').textContent.split('backlog').length - 1, 1, 'and on no other tile'); assert.equal(page.tile(K.again), undefined, 'a repeat has no tile');
});
test('CLK-T4 §3 the record is not changed by the drawing', async (t) => {
  const { K, before, page, get } = await board(t); await page.pass(20_000); const now = await get(`/api/tickets/${K.odd}`); assert.equal(now.status, 'backlog'); assert.equal(now.updatedAt, before.updatedAt); assert.equal(now.history.length, before.history.length); assert.ok(page.sent.every((c) => c.method === 'GET'));
});

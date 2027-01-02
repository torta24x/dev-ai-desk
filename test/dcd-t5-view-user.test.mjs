// DCD-T5 [sev:critical] Dev Desk T-0450: a view user never gets a page address, "decisions", "decide" or "page missing", and cannot write fields.decide.
// Owner words (2027-01-02, verbatim): "when the ticket says it's blocked, it should have its artifact page inside the ticket itself so that I can click on the ticket go to the artifact page and make the required decision done that, and also waiting should be on that."
// DCD-T5 s1 each read of a view user (board, ticket with its history, moves, activity): none of the marks; the owner reads them (so the test proves something).
// DCD-T5 s2 the answers of a change, a move and a create: none of the marks. s3 the tag of the view user's board is the same before and after a register change; 304 holds.
// DCD-T5 s4 a view user's PATCH and POST with fields.decide answer 4xx, store nothing, alone and with another change.
// Planted faults and the assert that catches each one (each alone):
//  add decisions to BOARD_KEEP          -> s1 board has no "decisions"
//  drop 'decide' from bareTicket         -> s1 ticket, s2 answers hold no fields.decide
//  drop the history filter               -> s1 no "decide" in a history row's detail.fields
//  drop the see.guest lock               -> s1 (map built for a guest), s3 (tag moves)
//  drop the write refusal                -> s4 (4xx, nothing stored)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OPEN } from './fixtures/guest-desk.mjs';
import { addr, clean, href, ownerName, rawRow, registerDesk } from './helpers/dcd-kit.mjs';

clean();
const FIELD = { url: addr('zzfieldpage'), question: 'Zzquestion for the owner?' };
const MARKS = [/decisions/i, /decide/i, /zzfieldpage/, /zzrowpage/, /page missing/i, /zzquestion/i, /zzslugmark/, /zznotemark/, /owner_session/];
const WORDS = (text, who, what) => { for (const re of MARKS) assert.ok(!re.test(text), `${who} ${what}: ${re}: ${text.match(new RegExp(`.{0,40}${re.source}.{0,40}`, re.flags))?.[0]}`); };
const BLOCK = { what: 'needs a lamp', solution: 'send one', word: 'lamp sent' };
async function rig(t, signIn) {
  const d = await registerDesk(t, { rows: [rawRow({ url: addr('zzrowpage'), tickets: ['T-0007'], open: 3 })], signIn });
  d.store.update('T-0001', { fields: { decide: FIELD } }, 'owner1'); d.store.update('T-0006', { fields: { blocker: BLOCK } }, 'owner1'); return d;
}
const READS = ['/api/board', '/api/tickets/T-0001', '/api/tickets/T-0006', '/api/tickets/T-0007', '/api/tickets/T-0001/moves', '/api/activity'];

for (const signIn of [false, true]) {
  test(`DCD-T5 s1 the reads of a view user hold no mark; the owner's read holds them, sign-in ${signIn ? 'on' : 'off'}`, async (t) => {
    const d = await rig(t, signIn); const o = ownerName(d);
    const board = await d.callers[o]('GET', '/api/board'); assert.ok(board.json.decisions?.['T-0006'] && board.json.decisions['T-0007'] && board.json.decisions['T-0001'], 'the owner reads the map'); assert.ok(board.text.includes('zzrowpage') && board.text.includes('zzfieldpage'), 'and the addresses');
    const own = await d.callers[o]('GET', '/api/tickets/T-0001'); assert.ok(own.json.fields.decide, 'the owner reads the field'); assert.ok(own.json.history.some((h) => JSON.stringify(h.detail?.fields ?? '').includes('decide')), 'the history of the owner names the field, so the filter has work to do');
    for (const who of d.guests) for (const path of READS) {
      const r = await d.callers[who]('GET', path); if (r.status !== 200) continue; WORDS(r.text, who, path);
      if (path === '/api/board') assert.ok(!('decisions' in r.json));
      if (path.startsWith('/api/tickets/T-0001') && !path.endsWith('moves')) { assert.ok(!('decide' in (r.json.fields ?? {}))); for (const h of r.json.history ?? []) assert.ok(!JSON.stringify(h.detail?.fields ?? '').includes('decide'), `history row ${h.action}`); }
    }
    for (const who of d.guests) { const r = await d.callers[who]('GET', '/api/tickets/T-0001'); assert.equal(r.status, 200, `${who} reads the open ticket`); assert.ok(r.json.history.length > 0); }
  });
}

test('DCD-T5 s2 a change, a move and a create answered to a guest hold no mark', async (t) => {
  const d = await rig(t, false); const guest = d.callers['public guest'];
  const patch = await guest('PATCH', '/api/tickets/T-0001', { body: { priority: 'high' } }); assert.equal(patch.status, 200, patch.text); WORDS(patch.text, 'guest', 'PATCH');
  const move = await guest('POST', '/api/tickets/T-0001/move', { body: { to: 'review' } }); assert.equal(move.status, 200, move.text); WORDS(move.text, 'guest', 'move');
  const made = await guest('POST', '/api/tickets', { body: { name: 'zz one', repo: OPEN } }); assert.equal(made.status, 201, made.text); WORDS(made.text, 'guest', 'create');
  const read = await guest('GET', `/api/tickets/${made.json.key}`); assert.equal(read.status, 200); WORDS(read.text, 'guest', 'read of the new one');
  const again = await d.callers['local owner']('GET', '/api/tickets/T-0001'); assert.ok(again.json.fields.decide, 'the owner still reads it (the guest did not lose it)');
});

for (const signIn of [false, true]) {
  test(`DCD-T5 s3 the tag of the view user's board stays when the register changes; 304 holds, sign-in ${signIn ? 'on' : 'off'}`, async (t) => {
    const d = await rig(t, signIn); const o = ownerName(d);
    for (const who of d.guests) {
      const a = await d.callers[who]('GET', '/api/board'); assert.ok(a.headers.etag, `${who}: a tag`); const ownerTag = (await d.callers[o]('GET', '/api/board')).headers.etag;
      d.setRows([rawRow({ url: addr('zzrowpage'), tickets: ['T-0007'], open: 3 }), rawRow({ url: addr('zzrowtwo'), tickets: ['T-0008'], open: 1 })]);
      const b = await d.callers[who]('GET', '/api/board'); assert.equal(b.headers.etag, a.headers.etag, `${who}: the same tag after a register change`); assert.equal(b.text, a.text, `${who}: the same body`);
      const c = await d.callers[who]('GET', '/api/board', { headers: { 'if-none-match': a.headers.etag } }); assert.equal(c.status, 304, `${who}: 304 to If-None-Match`);
      assert.notEqual((await d.callers[o]('GET', '/api/board')).headers.etag, ownerTag, 'the owner tag did move, so the register change was seen');
      d.setRows([rawRow({ url: addr('zzrowpage'), tickets: ['T-0007'], open: 3 })]);
    }
  });
}

test('DCD-T5 s4 a view user cannot write fields.decide: 4xx, nothing stored, alone or with another change, on create too', async (t) => {
  for (const signIn of [false, true]) {
    const d = await registerDesk(t, { rows: [], signIn }); const good = { url: href('zzwrite') };
    for (const who of d.guests) {
      const before = d.state(); const onlyDecide = await d.callers[who]('PATCH', '/api/tickets/T-0001', { body: { fields: { decide: good } } }); assert.ok(onlyDecide.status >= 400 && onlyDecide.status < 500, `${who} alone: ${onlyDecide.status} ${onlyDecide.text.slice(0, 80)}`);
      const mixed = await d.callers[who]('PATCH', '/api/tickets/T-0001', { body: { priority: 'high', fields: { decide: good } } }); assert.ok(mixed.status >= 400 && mixed.status < 500, `${who} mixed: ${mixed.status}`);
      const clear = await d.callers[who]('PATCH', '/api/tickets/T-0001', { body: { fields: { decide: null } } }); assert.ok(clear.status >= 400 && clear.status < 500, `${who} clear: ${clear.status}`);
      const made = await d.callers[who]('POST', '/api/tickets', { body: { name: 'zz made', repo: OPEN, fields: { decide: good } } }); assert.ok(made.status >= 400 && made.status < 500, `${who} create: ${made.status}`);
      assert.equal(d.state(), before, `${who}: nothing is stored`); assert.equal(d.store.get('T-0001').fields.decide, undefined); assert.notEqual(d.store.get('T-0001').priority, 'high');
    }
    const owner = await d.callers[ownerName(d)]('PATCH', '/api/tickets/T-0001', { body: { fields: { decide: good } } }); assert.equal(owner.status, 200, `the owner may write it: ${owner.text.slice(0, 80)}`);
    assert.deepEqual(d.store.get('T-0001').fields.decide, good);
  }
});

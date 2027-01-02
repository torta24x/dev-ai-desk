// DCD-T4 [sev:high] Dev Desk T-0450: the board answer over the wire carries "decisions" for an owner and an agent, follows the register file without a restart, and leaks nothing of the row.
// Owner words (2027-01-02, verbatim): "when the ticket says it's blocked, it should have its artifact page inside the ticket itself so that I can click on the ticket go to the artifact page and make the required decision done that, and also waiting should be on that."
// DCD-T4 s1 decisions by key for the owner and the agent; one row shows at two tickets. s2 a change of the file (a new size) shows at the next answer, no restart; archive = gone.
// DCD-T4 s3 the whole body holds no private key name, no mark of a row, no path of the file; config holds no decisions. s4 no config and no field: no "decisions" key at all.
// DCD-T4 s5 the field alone (no register file) gives an entry with its question. s6 the same with the sign-in on: the agent with its token.
// Planted faults and the assert that catches each one:
//  spread the row into the entry                   -> s3 (marks and key names in the body), s1 (entry keys)
//  always send decisions: {}                        -> s4 (no such key)
//  build the map for an owner only                  -> s1 / s6 the agent gets the same map
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRIVATE, addr, agentName, clean, href, json, ownerName, rawRow, registerDesk, wellFormed } from './helpers/dcd-kit.mjs';

clean();
const LIVE = () => rawRow({ url: addr('pgwire'), tickets: ['T-0001', 'T-0007'], open: 5 });
const decisionsOf = async (d, who) => { const r = await d.callers[who]('GET', '/api/board'); assert.equal(r.status, 200, `${who}: ${r.text.slice(0, 100)}`); return { r, decisions: r.json.decisions }; };

test('DCD-T4 s1 an owner and an agent get decisions by key; one row shows at two tickets', async (t) => {
  const d = await registerDesk(t, { rows: [LIVE()] });
  for (const who of [ownerName(d), agentName(d)]) {
    const { decisions } = await decisionsOf(d, who); assert.ok(decisions, `${who}: a decisions key`);
    assert.deepEqual(Object.keys(decisions).sort(), ['T-0001', 'T-0007'], `${who}: the two keys of the row`);
    for (const k of Object.keys(decisions)) { wellFormed(decisions[k], `${who} ${k}`); assert.deepEqual(json(decisions[k]), { waits: 'page', state: 'link', url: href('pgwire'), question: 'Made-up page' }, `${who} ${k}: a row of 2 keys gives no count`); }
  }
  d.store.update('T-0001', { fields: { blocker: { what: 'needs a lamp', solution: 'send one', word: 'lamp sent' } } }, 'owner1');
  d.store.update('T-0006', { fields: { blocker: { what: 'needs a lamp', solution: 'send one', word: 'lamp sent' } } }, 'owner1');
  const { decisions } = await decisionsOf(d, ownerName(d)); assert.equal(decisions['T-0001'].waits, 'page', 'a live page wins over the blocker word');
  assert.deepEqual(json(decisions['T-0006']), { waits: 'blocker', state: 'missing', question: 'needs a lamp' }, 'a blocker with a word and no page');
});

test('DCD-T4 s2 a new size of the file shows at the next answer with no restart; archive the row = gone', async (t) => {
  const d = await registerDesk(t, { rows: [LIVE()] }); const o = ownerName(d);
  assert.deepEqual(Object.keys((await decisionsOf(d, o)).decisions).sort(), ['T-0001', 'T-0007']);
  d.setRows([LIVE(), rawRow({ url: addr('pgtwo'), tickets: ['T-0006'], open: 2 })]);
  const two = (await decisionsOf(d, o)).decisions; assert.deepEqual(Object.keys(two).sort(), ['T-0001', 'T-0006', 'T-0007']); assert.deepEqual(json(two['T-0006']), { waits: 'page', state: 'link', url: href('pgtwo'), count: 2, question: 'Made-up page' }, 'a row of one key counts');
  d.setRows([{ ...LIVE(), archived: true, archivedAt: '2020-01-01T00:00:00.000Z' }, rawRow({ url: addr('pgtwo'), tickets: ['T-0006'], open: 2 })]);
  const three = (await decisionsOf(d, o)).decisions; assert.deepEqual(Object.keys(three), ['T-0006'], 'the archived row is gone at the next answer');
  d.setRows([{ ...LIVE(), archived: true, archivedAt: '2020-01-01T00:00:00.000Z' }]);
  const none = await decisionsOf(d, o); assert.ok(!('decisions' in none.r.json), 'no entry left: no key'); assert.equal(none.r.status, 200);
  d.setRows('{ this is not a list'); const broken = await decisionsOf(d, o); assert.equal(broken.r.status, 200, 'a broken file never breaks the board'); assert.ok(!('decisions' in broken.r.json), 'the last good rows had none');
});

test('DCD-T4 s3 the body holds no private key name, no mark of a row, no path of the file, and config has no decisions', async (t) => {
  const d = await registerDesk(t, { rows: [LIVE()] });
  for (const who of [ownerName(d), agentName(d)]) {
    const { r } = await decisionsOf(d, who); assert.ok(r.json.decisions, 'the map is there, so this proves something');
    for (const [k, mark] of Object.entries(PRIVATE)) { assert.ok(!r.text.includes(mark), `${who}: mark of ${k}`); if (['owner_session', 'done_doc', 'copy_of', 'copied_to'].includes(k)) assert.ok(!r.text.includes(k), `${who}: key name ${k}`); }
    assert.ok(!r.text.includes(d.regDir) && !r.text.includes('pages-register'), `${who}: no path of the file`);
    assert.ok(!('decisions' in (r.json.config ?? {})), 'config holds no decisions'); assert.ok(!r.text.includes('pagesFile'), 'no pagesFile');
  }
});

test('DCD-T4 s4 no config and no field: no "decisions" key at all, for each caller', async (t) => {
  const d = await registerDesk(t, { withFile: false });
  for (const who of [...d.owners, ...d.others]) { const r = await d.callers[who]('GET', '/api/board'); assert.equal(r.status, 200, who); assert.ok(!('decisions' in r.json), `${who}: no decisions key`); assert.ok(!/decisions/.test(r.text), `${who}: not even the word`); }
  const file = await registerDesk(t, { rows: [] }); const r = await file.callers[ownerName(file)]('GET', '/api/board'); assert.ok(!('decisions' in r.json), 'an empty register and no field: no key');
});

test('DCD-T4 s5 the field alone, with no register file, gives an entry with its question', async (t) => {
  const d = await registerDesk(t, { withFile: false }); const q = 'Which colour for the lamp?';
  d.store.update('T-0001', { fields: { decide: { url: href('fieldonly'), question: q } } }, 'owner1');
  for (const who of [ownerName(d), agentName(d)]) { const { decisions } = await decisionsOf(d, who); assert.deepEqual(json(decisions), { 'T-0001': { waits: 'page', state: 'link', url: href('fieldonly'), question: q } }, who); }
  d.store.update('T-0001', { fields: { decide: null } }, 'owner1'); const { r } = await decisionsOf(d, ownerName(d)); assert.ok(!('decisions' in r.json), 'null clears');
});

test('DCD-T4 s6 with the sign-in on: the admin and the agent with its token read the same map', async (t) => {
  const d = await registerDesk(t, { rows: [LIVE()], signIn: true }); const want = ['T-0001', 'T-0007'];
  for (const who of ['admin, local door', 'admin, public door', 'agent with its token']) { const { decisions } = await decisionsOf(d, who); assert.deepEqual(Object.keys(decisions ?? {}).sort(), want, who); }
});

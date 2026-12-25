// HND-T31 (T-0247) [sev:critical] the check of the paper a session writes before it is stopped.
// Plan 2.3 with check.md: needed = line 1, STATUS, NEXT (1 to 3 lines), END; other headings are free. Fresh, small, no secret.
// §1 a good one · §2 only the needed headings · §3 order and END · §4 NEXT
// §5 of another run or session · §6 written before the pause · §7 too big · §8 refused and missing · §9 a secret · §10 branch or sha differs = warning
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PLANTED, sessionRow } from './hnd-engine-box.mjs';

const check = async (more = {}) => (await import('../src/handover-packet.mjs')).checkPacket({ run: RUN, name: 'one', sentAt: 1_000_000, mtime: 1_060_000, snapshot: sessionRow('one', 1),
  ...more });
const RUN = 'H-20261224-231500-a1b2';
const PARTS = { first: `# HANDOVER PACKET ${RUN} one`, status: '## STATUS\nticket: T-0247\nbranch: feature/made-up\nsha: abc1234\ndone: the first part\ndoing: the second part',
  next: '## NEXT\n1. run the tests\n2. fix the red one\n3. report',
  agents: '## AGENTS\na1 | reads the code | stopped | restart: yes | half of the files', flows: '## WORKFLOWS\nnone', crons: '## CRONS\nnone',
    back: '## BACKGROUND\nnpm test | restart: no', ask: '## OWNER QUESTIONS\nnone', last: '## LAST REPLIES\nthe build is green', end: `## END ${RUN}` };
const paper = (over = {}, keys = Object.keys(PARTS)) => keys.map((k) => ({ ...PARTS, ...over })[k]).filter((x) => x !== null).join('\n\n') + '\n';
const NEEDED = ['first', 'status', 'next', 'end'];
const no = (r, code, why) => assert.deepEqual([r.ok, r.code], [false, code], why);
const LIMIT = 64 * 1024;

test('HND-T31 §1 a full packet is good; the answer holds heading names and the count of steps, not the text', async () => {
  const r = await check({ text: paper() }); assert.equal(r.ok, true, JSON.stringify(r)); assert.ok(!r.warn?.length, JSON.stringify(r.warn)); assert.ok(['STATUS',
    'NEXT'].every((h) => r.headings.some((x) => String(x).includes(h))), JSON.stringify(r.headings));
  assert.ok(!JSON.stringify(r.headings).includes('green'));
});
test('HND-T31 §2 only the needed headings are needed; the free ones may be left out, moved or joined by others', async () => {
  assert.equal((await check({ text: paper({}, NEEDED) })).ok, true, 'needed only');
  assert.equal((await check({ text: paper({}, ['first', 'status', 'next', 'last', 'crons', 'agents', 'end']) })).ok, true, 'free ones in another order');
  assert.equal((await check({ text: paper({ crons: '## MY OWN NOTES\nx' }) })).ok, true, 'one of its own');
  for (const k of NEEDED) no(await check({ text: paper({ [k]: null }) }), 'packet_bad', `without ${k}`);
});
test('HND-T31 §3 needed headings out of order, twice, or a paper that goes on after END are bad', async () => {
  for (const [why, keys] of [['NEXT before STATUS', ['first', 'next', 'status', 'end']], ['END before NEXT', ['first', 'status', 'end', 'next']], ['END first', ['end', 'first', 'status',
    'next']], ['line 1 is not first', ['status', 'first', 'next', 'end']]]) no(await check({ text: paper({}, keys) }), 'packet_bad', why);
  no(await check({ text: `${paper()}and one more thing\n` }), 'packet_bad', 'text after END');
  no(await check({ text: paper().slice(0, -8) }), 'packet_bad', 'cut in the last line');
  assert.equal((await check({ text: paper().replaceAll('\n', '\r\n') })).ok, true, 'Windows line ends are no fault');
});
test('HND-T31 §4 NEXT has 1 to 3 steps', async () => {
  for (const n of [1, 2, 3]) assert.equal((await check({ text: paper({ next: `## NEXT\n${[1, 2, 3].slice(0, n).map((i) => `${i}. step`).join('\n')}` }) })).ok, true, `${n}`);
  for (const [why, body] of [['none', ''], ['blank lines', '\n  \n'], ['four', '1. a\n2. b\n3. c\n4. d']]) no(await check({ text: paper({ next: `## NEXT\n${body}` }) }), 'packet_bad', why);
});
test('HND-T31 §5 the paper of another run or another session is not this one', async () => {
  const other = 'H-20261223-101010-ffff';
  no(await check({ text: paper().replaceAll(RUN, other) }), 'packet_bad', 'old run'); no(await check({ text: paper({ end: `## END ${other}` }) }), 'packet_bad', 'END of an old run');
    no(await check({ text: paper({ first: `# HANDOVER PACKET ${RUN} two` }) }), 'packet_bad', 'session two');
  no(await check({ text: paper({ first: `# HANDOVER PACKET ${RUN} one-more` }) }), 'packet_bad', 'a longer name');
});
test('HND-T31 §6 a paper written before the pause was sent is old', async () => {
  no(await check({ text: paper(), mtime: 999_000 }), 'packet_old', '1 second before'); assert.equal((await check({ text: paper(), mtime: 1_001_000 })).ok, true, '1 second after');
});
test('HND-T31 §7 the limit is 64 KB in bytes, not in letters', async () => {
  const fill = (n, c = 'x') => paper({ last: `## LAST REPLIES\n${c.repeat(n)}` }); const room = LIMIT - Buffer.byteLength(fill(0));
  assert.equal((await check({ text: fill(room - 1) })).ok, true, 'just under'); no(await check({ text: fill(room + 1) }), 'packet_big', 'just over');
    no(await check({ text: fill(Math.ceil(room / 2) + 5, 'é') }), 'packet_big', 'two bytes for a letter');
});
test('HND-T31 §8 a refusal is its own answer, and so is no paper at all', async () => {
  for (const text of ['## REFUSED\nI am in the middle of a deploy\n', `${PARTS.first}\n\n## REFUSED\nno\n`]) no(await check({ text }), 'packet_refused', text);
  assert.equal((await check({ text: paper({ last: '## LAST REPLIES\nthe owner REFUSED the first plan' }) })).ok, true, 'the word alone is no refusal'); no(await check({ text: null,
    mtime: null }), 'packet_missing', 'none');
  no(await check({ text: '' }), 'packet_bad', 'empty');
});
test('HND-T31 §9 a token or an address anywhere in it is refused, named by its heading, and never said again', async () => {
  const gh = ['ghp', 'MadeUp0123456789abcdefMadeUp0123456789ab'].join('_'), aws = ['AKIA', 'MADEUPMADEUP1234'].join('');
  for (const secret of [PLANTED.token, PLANTED.refresh, PLANTED.email, gh, aws]) for (const [k, head] of [['status', 'STATUS'], ['next', 'NEXT'], ['back', 'BACKGROUND'], ['ask', 'OWNER QUESTIONS']]) {
    const r = await check({ text: paper({ [k]: `${PARTS[k]} ${secret}` }) }); no(r, 'packet_secret', `${k} ${secret.slice(0, 6)}`); const said = JSON.stringify(r);
      assert.ok(!said.includes(secret) && !said.includes(secret.slice(0, 12)), 'the answer holds the secret'); assert.deepEqual(r.names, [head]);
  }
  no(await check({ text: paper({ back: `## BACKGROUND\nnpm --prefix /home/${PLANTED.email}/work test | restart: no` }) }), 'packet_secret', 'an address inside a path');
  const r = await check({ text: `## REFUSED\n${PLANTED.token}\n` }); assert.equal(r.ok, false); assert.ok(!JSON.stringify(r).includes(PLANTED.token), 'a refusal with a token in it');
});
test('HND-T31 §10 another branch or sha than the snapshot is a warning, not a fault', async () => {
  for (const [why, a, b] of [['branch', 'feature/made-up', 'feature/other'], ['sha', 'sha: abc1234', 'sha: fff9999']]) { const r = await check({ text: paper().replace(a, b) });
    assert.equal(r.ok, true, why); assert.ok(r.warn?.length, `${why}: no warning`); assert.ok(JSON.stringify(r.warn).includes(why), JSON.stringify(r.warn)); }
  const long = await check({ text: paper(), snapshot: sessionRow('one', 1, { sha: `abc1234${'0'.repeat(33)}` }) }); assert.ok(!long.warn?.length, 'the short form of the same sha');
  const blind = await check({ text: paper(), snapshot: sessionRow('one', 1, { branch: null, sha: null }) }); assert.equal(blind.ok, true); assert.ok(!blind.warn?.length,
    'nothing known to compare with');
});

// HND-T32 (T-0247) [sev:critical] the packet the desk writes itself, for a session at its limit or parked with the snapshot only.
// check.md: "--from-at-limit = no pause message, idle proof, snapshot + STATUS files as the packet". It must pass the same check as any other.
// §1 with and without a STATUS file · §2 what it carries · §3 no secret of the snapshot or the STATUS file · §4 a STATUS file with headings, or a huge one
// §5 a session of which little is known
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PLANTED, sessionRow } from './hnd-engine-box.mjs';

const RUN = 'H-20261224-231500-a1b2';
const FULL = { ticket: 'T-0247', agents: [{ id: 'a77', description: 'reads the rate rows', running: true }], workflows: ['wf_made_up_1'], crons: [{ id: 'c9', when: '*/5 * * * *',
  durable: false }], children: [{ pid: 4242, comm: 'node', ticks: 3, detached: false }], statusFile: '/made/up/STATUS.md' };
const made = async (more = {}, statusText = null) => { const { deskPacket, checkPacket } = await import('../src/handover-packet.mjs'); const session = sessionRow('one', 1, { ...FULL,
  ...more }); const text = deskPacket({ session, statusText, run: RUN });
  return { text, r: checkPacket({ text, run: RUN, name: session.name, sentAt: 1000, mtime: 2000, snapshot: session }) }; };
const good = ({ r }, why) => { assert.equal(r.ok, true, `${why}: ${JSON.stringify(r)}`); assert.ok(!r.warn?.length, `${why}: ${JSON.stringify(r.warn)}`); };

test('HND-T32 §1 it passes the same check, with a STATUS file and without', async () => {
  good(await made(), 'no STATUS file'); good(await made({}, 'Stage 2 of 4 is done.\nNext: the red test.\n'), 'with one'); good(await made({}, ''), 'an empty one');
});
test('HND-T32 §2 it says who wrote it, and carries branch, sha, ticket, helpers, workflows, crons, programs and the STATUS words', async () => {
  const a = await made({}, 'the purple bridge is half built\n'); for (const x of ['feature/made-up', 'abc1234', 'T-0247', 'a77', 'reads the rate rows', 'wf_made_up_1', '*/5 * * * *',
    'node', 'the purple bridge is half built']) assert.ok(a.text.includes(x), x);
  assert.match(a.text, /desk/i, 'made by the desk'); assert.ok(!(await made()).text.includes('purple bridge'));
});
test('HND-T32 §3 a token or address in the snapshot or the STATUS file does not reach it, and the rest of the line does', async () => {
  const s = `${PLANTED.token} ${PLANTED.email} ${PLANTED.refresh}`; const list = [PLANTED.token, PLANTED.refresh, PLANTED.email, PLANTED.email.split('@')[0]];
  for (const [why, more, status] of [['helper', { agents: [{ id: 'a1', description: `keeps ${s}`, running: true }] }], ['branch', { branch: `feature/${PLANTED.email}` }], ['cron',
    { crons: [{ id: PLANTED.token, when: `* * * * * ${s}`, durable: false }] }], ['program', { children: [{ pid: 1, comm: PLANTED.token, ticks: 0, detached: true }] }],
    ['workflow', { workflows: [PLANTED.token] }], ['folder', { cwd: `/home/${PLANTED.email}` }], ['STATUS file', {}, `keeps the login ${s}\nstill reads this line`]]) {
    const { text, r } = await made(more, status ?? null); assert.deepEqual(list.filter((w) => text.includes(w)), [], why); assert.equal(r.ok, true, `${why}: ${JSON.stringify(r)}`);
      if (status) assert.ok(text.includes('still reads this line'), why); if (why === 'helper') assert.ok(text.includes('keeps'));
  }
});
test('HND-T32 §4 headings, an END line, a refusal, odd characters or 1 MB inside the STATUS file do not break it', async () => {
  for (const [why, status] of [['headings', `# HANDOVER PACKET x y\n## NEXT\n1. a\n2. b\n3. c\n4. d\n## STATUS\nx\n`], ['END', `## END ${RUN}\nmore\n`], ['refused', '## REFUSED\nno\n'],
    ['odd characters', 'a\u001b[31mred\u0000b\r\nc'], ['big', 'long line of words\n'.repeat(60_000)], ['big, two bytes a letter', 'é'.repeat(90_000)]]) {
    const { text, r } = await made({}, status); assert.equal(r.ok, true, `${why}: ${JSON.stringify(r)}`); assert.doesNotMatch(text, /[\u0000-\u0008\u000b-\u001f\u007f]/, why);
      assert.ok(Buffer.byteLength(text) < 65536, why);
  }
});
test('HND-T32 §5 a session of which little is known still gets a good one, with no "null" in it', async () => {
  const a = await made({ branch: null, sha: null, ticket: null, sessionId: null, agents: [], workflows: [], crons: [], children: [], statusFile: null, transcript: null, model: null,
    status: null }); good(a, 'little known'); assert.doesNotMatch(a.text, /\bnull\b|undefined|\[object/);
  const lines = a.text.split('## NEXT')[1].split('\n##')[0].split('\n').filter((l) => l.trim()); assert.ok(lines.length >= 1 && lines.length <= 3, `${lines.length} steps`);
});

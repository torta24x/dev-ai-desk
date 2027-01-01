// FGT-T2 [sev:critical] Dev Desk T-0437: the answer to "send me a link" tells nobody whether the name is known.
// Owner words (verbatim): "Forgot the password , please add forgot password option on the page and enable that I will reset and login"
// §1 known, unknown, agent, no passcode, over the name limit, over the address limit, brake on, failed command, no address, bad user: one status, headers and body
// §2 the answer is there while the command has not ended
// §3 the same work for a known and an unknown name: one asked row, one save of the link file, in the sync step, while the queue is held by an earlier job
// Mutants: a 404 for an unknown name; await the send before the answer; no file save for an unknown name.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ASKED_OK, BOTH, MIN, flush, look, resetDesk } from './fixtures/reset-desk.mjs';

const ip = (n) => `198.51.100.${n}`;
const CASES = {
  known: async (d) => { const n = d.spawn.jobs.length; const r = await d.ask('owner1'); const job = await d.spawn.until(n + 1); assert.equal(job.ended, false, 'the command has not ended'); job.exit(0); return r; },
  unknown: (d) => d.ask('zz nobody'),
  agent: (d) => d.ask('agent1'),
  'no passcode': (d) => d.ask('owner2'),
  'empty text': (d) => d.ask(''),
  'text too long': (d) => d.ask('a'.repeat(201)),
  'not a string': (d) => d.call('public', 'POST', '/login/forgot', { ip: ip(7), body: { user: 42 } }),
  'over the name limit': async (d) => { await d.send('owner1', { ip: ip(1) }); return d.ask('owner1', { ip: ip(9) }); }, // S4: one sent link a name in 20 minutes
  'over the address limit': async (d) => { for (const n of [1, 2, 3]) await d.asked(`zz ${n}`); await d.ask('zz 4'); return d.ask('zz 5'); },
  'brake on': async (d) => { d.seed(300); return d.ask('owner1'); },
  'failed command': async (d) => { const n = d.spawn.jobs.length; const r = await d.ask('owner1'); (await d.spawn.until(n + 1)).exit(1); return r; },
  'no address': async (d) => { writeFileSync(join(d.dir, 'addr.txt'), ''); return d.ask('owner1'); },
};

for (const on of BOTH) {
  test(`FGT-T2 s1 ${on ? 'sign-in on' : 'sign-in off'}: every case gets the same status, headers and bytes`, async (t) => {
    const seen = new Map();
    for (const [name, run] of Object.entries(CASES)) {
      const d = await resetDesk(t, { signInOn: on, block: (dir) => (name === 'no address' ? { urlFile: join(dir, 'addr.txt') } : {}) });
      const r = await run(d); assert.equal(r.status, 200, name); assert.deepEqual(r.json, ASKED_OK, name); seen.set(name, look(r));
      await flush();
    }
    const first = seen.get('known'); for (const [name, text] of seen) assert.equal(text, first, name);
    assert.equal(JSON.parse(JSON.parse(first).text).message, 'If the name is known, a reset link was sent.');
  });
  test(`FGT-T2 s2 ${on ? 'sign-in on' : 'sign-in off'}: the answer is sent while the command still runs`, async (t) => {
    const d = await resetDesk(t, { signInOn: on }); const r = await d.ask('owner1'); assert.equal(r.status, 200);
    const job = await d.spawn.until(1); assert.equal(job.ended, false); assert.equal(d.spawn.jobs.length, 1); job.exit(0); await d.reset.idle();
  });
  test(`FGT-T2 s3 ${on ? 'sign-in on' : 'sign-in off'}: a known and an unknown name do the same work in the sync step`, async (t) => {
    const d = await resetDesk(t, { signInOn: on });
    await d.ask('owner1', { ip: ip(1) }); const hold = await d.spawn.until(1); await hold.written;
    assert.equal(d.rows().length, 1, 'the first ask: one asked row'); assert.equal(d.liveLinks(), 1);
    const stamp = () => { const s = statSync(d.files.links, { bigint: true }); return `${s.ino}:${s.ctimeNs}`; };
    let before = stamp(); await new Promise((r) => setImmediate(r));
    const steps = [['zz unknown', 2, 1], ['viewer1', 3, 2], ['agent1', 4, 2], ['owner2', 5, 2]];
    for (const [who, rows, live] of steps) {
      await d.ask(who, { ip: ip(10 + rows) }); await flush();
      assert.equal(d.rows().length, rows, `${who}: one more row, no second row while the queue is held`); assert.equal(d.rows().at(-1).action, 'asked', who);
      assert.equal(d.liveLinks(), live, `${who}: the link file holds ${live}`); assert.notEqual(stamp(), before, `${who}: one save of the link file`); before = stamp();
    }
    assert.equal(d.spawn.jobs.length, 1, 'the queue is held by the first job');
    hold.exit(0); const second = await d.spawn.until(2); await second.written; second.exit(0); await d.reset.idle();
    const count = (f) => d.rows().filter(f).length;
    assert.equal(count((r) => r.action === 'asked'), 5); assert.equal(count((r) => r.action === 'sent'), 2);
    assert.equal(count((r) => r.action === 'refused' && r.reason === 'unknown'), 3, 'unknown, agent, no passcode: refused unknown, in the queue');
    assert.equal(d.liveLinks('owner1'), 1, 'a sent link stays');
  });
}

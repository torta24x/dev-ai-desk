// OWM-T7 [sev:high] Dev Desk T-0447 slice 2: a new block moves the person's count and tag at the next /api/flow, nobody else's tag, and no new block is a 304.
// Owner words (brief-2 line 3, words 1, verbatim): "In the dev desk, we have the activity. In activity, the start is owner as, right? Rather than owner as, it should be the repo. Name, right, in a very short box. A repo name and then the following content. And if possible, we can have all the repo name as one. So for example, there are 10 chains working on the same repo. It should have one box as repo and then spanning into all 10 chain first prompt and then all the successive messages in front of it."
// No time limit anywhere (the trap "a limit in ms"): each step waits for the answer of the desk, not for a clock.
// §1 a new block, then refresh(): the person's count goes 6 to 7 and the ETag moves at the next /api/flow; the panel route shows 7 too. Mutant: the count worked out once and kept (a new block is never seen).
// §2 nothing new: the same tag gives 304 (twice); the tag of the person is the same on both doors. Mutant: a field of `later` that changes in every answer (a time) in the tag.
// §3 the tag of a view user, of an agent and of a second owner does not move when a block comes; their If-None-Match still gives 304. Mutant: `later` put in the kept part (every tag moves).
// §4 a block that names a ticket that is not on the board moves no count (the tag can stay); blocks counts it as a good block. Mutant: every block counted for every ticket.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { twoDesks } from './helpers/owm.mjs';

const tag = (r) => r.headers.etag;
const count = (r, key = 'T-0001') => JSON.parse(r.text).later?.counts?.[key];

for (const signIn of [true, false]) {
  const label = signIn ? 'sign-in on' : 'sign-in off';
  test(`OWM-T7 §1 ${label}: a new block moves the person's count and tag`, async (t) => {
    const d = await twoDesks(t, { signIn }); const me = d.on['person, local door'];
    const a = await me('/api/flow'); assert.equal(count(a), 6); const first = tag(a);
    d.addOne('T-0001 zzword7alpha the seventh message'); await d.ow.refresh();
    const b = await me('/api/flow'); assert.equal(b.status, 200); assert.equal(count(b), 7); assert.notEqual(tag(b), first);
    const old = await me('/api/flow', { 'if-none-match': first }); assert.equal(old.status, 200, 'the old tag is no longer good'); assert.equal(count(old), 7);
    const panel = JSON.parse((await me('/api/flow/later?ticket=T-0001')).text); assert.equal(panel.total, 7);
    assert.ok(panel.messages.at(-1).text.includes('the seventh message'));
  });

  test(`OWM-T7 §2 ${label}: nothing new is a 304, on both doors`, async (t) => {
    const d = await twoDesks(t, { signIn }); const me = d.on['person, local door'], pub = d.on['person, public door'];
    const a = await me('/api/flow'); const k = tag(a); assert.ok(k);
    for (let i = 0; i < 2; i++) { await d.ow.refresh(); const r = await me('/api/flow', { 'if-none-match': k }); assert.equal(r.status, 304, `round ${i}`); }
    const p = await pub('/api/flow', { 'if-none-match': k }); assert.equal(p.status, 304, 'the public door: the same answer, the same tag');
  });

  test(`OWM-T7 §3 ${label}: the tag of the others does not move when a block comes`, async (t) => {
    const d = await twoDesks(t, { signIn }); const others = Object.keys(d.on).filter((n) => !n.startsWith('person,') && n !== 'nobody');
    const before = new Map(); for (const n of others) before.set(n, tag(await d.on[n]('/api/flow')));
    d.addOne('T-0001 zzword8alpha another one'); await d.ow.refresh();
    const wrong = [];
    for (const n of others) {
      const r = await d.on[n]('/api/flow', { 'if-none-match': before.get(n) });
      if (r.status !== 304) wrong.push(`${n}: ${r.status}, the tag moved`); else if (tag(r) && tag(r) !== before.get(n)) wrong.push(`${n}: another tag in the 304`);
    }
    assert.deepEqual(wrong, []);
  });
}

test('OWM-T7 §4 a block for a ticket that is not on the board moves no count', async (t) => {
  const d = await twoDesks(t, { signIn: true }); const me = d.on['person, local door'];
  const a = await me('/api/flow'); assert.equal(count(a), 6);
  d.addOne('T-9999 zzword9alpha a ticket that is not there and no other number'); await d.ow.refresh();
  const b = await me('/api/flow'); assert.equal(count(b), 6); assert.deepEqual(JSON.parse(b.text).later.counts, { 'T-0001': 6 });
  assert.ok(JSON.parse(b.text).later.blocks >= 7, 'blocks counts the good blocks of the window');
});

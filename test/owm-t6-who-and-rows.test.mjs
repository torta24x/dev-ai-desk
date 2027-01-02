// OWM-T6 [sev:critical] Dev Desk T-0447 slice 2 (R1, R2, R14): only the one person gets `later` and /api/flow/later; all others get what a desk without the part gives.
// Owner words (brief-2 line 3, words 1, verbatim): "In the dev desk, we have the activity. In activity, the start is owner as, right? Rather than owner as, it should be the repo. Name, right, in a very short box. A repo name and then the following content. And if possible, we can have all the repo name as one. So for example, there are 10 chains working on the same repo. It should have one box as repo and then spanning into all 10 chain first prompt and then all the successive messages in front of it."
// Desks: the same store and flow data twice, once with the part handed in (`on`), once without (`off`); sign-in on (view user, agent token, second owner, nobody) and sign-in off (guest on the public door, local people).
// §1 /api/flow for all but the person: no `later`, body (the `at` key apart) and ETag equal to the desk without the part; the person has `later` (6 for T-0001) and another tag. Mutants: the person check removed in server.mjs; person check turned to owners.includes(who).
// §2 If-None-Match with the person's tag gives nobody else a 304. Mutant: `later` put in the kept part (the tag of everybody moves).
// §3 /api/flow/later answers all but the person exactly as /api/flow/zzz (status, headers, body), also with ?q= and ?ticket= set; no word of a message anywhere in these calls. Mutant: allow ALL on the row (view user and agent then get 200 or another error).
// §4 the person: 200 on both doors; a missing ticket, "T-", "T-1234567", "../x", a lower case key, a key with a space, an unknown key and a ticket with 0 messages answer as zzz. Mutant: the ticket not matched against ^T-\d{1,6}$.
// §5 the person named in the config who is a guest (public door, sign-in off): no `later`, /api/flow/later as zzz. Mutant: owners.includes(who) as the only check, with the guest test dropped.
// §6 decide() for view, agent and nobody on /api/flow/later = on /api/flow/zzz; admin passes; the guest row is 'refuse'; config.example.json has dir null and person null. Mutants: allow ALL on the row; guest row left out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { decide } from '../src/signin-roles.mjs';
import { routeOf } from '../src/guest-view.mjs';
import { ROOT } from './fixtures/signin-doors.mjs';
import { twoDesks, noAt, plainAnswer, all } from './helpers/owm.mjs';

const LEAK = /zzword\d+alpha|later message \d/;
const isPerson = (n) => n.startsWith('person,');
const variants = [[true, 'sign-in on'], [false, 'sign-in off']];
const tagOf = (r) => r.headers.etag;

for (const [signIn, label] of variants) {
  test(`OWM-T6 §1 ${label}: /api/flow has no later for others, the body and the tag are those of a desk without the part`, async (t) => {
    const d = await twoDesks(t, { signIn }); const wrong = [];
    for (const n of Object.keys(d.on)) {
      const a = await d.on[n]('/api/flow'), b = await d.off[n]('/api/flow');
      if (isPerson(n)) {
        assert.equal(a.status, 200, n); const j = JSON.parse(a.text); assert.equal(j.later?.counts?.['T-0001'], 6, `${n}: six messages of T-0001`); assert.ok(j.later.blocks >= 6, n);
        assert.ok(!('later' in JSON.parse(b.text)), `${n}: the part off`); assert.notEqual(tagOf(a), tagOf(b), `${n}: the tag of the person moves with the part`);
        assert.equal(noAt(b), noAt({ text: JSON.stringify((({ later: _l, ...rest }) => rest)(j)) }), `${n}: apart from later the person's body is the body of the desk without the part`); continue;
      }
      if (a.status !== b.status) wrong.push(`${n}: status ${a.status} against ${b.status}`);
      if (a.status === 200) {
        if ('later' in JSON.parse(a.text)) wrong.push(`${n}: has later`);
        if (noAt(a) !== noAt(b)) wrong.push(`${n}: the body differs`);
        if (tagOf(a) !== tagOf(b)) wrong.push(`${n}: the tag ${tagOf(a)} against ${tagOf(b)}`);
      } else if (a.text !== b.text) wrong.push(`${n}: the refusal differs`);
      if (LEAK.test(all(a))) wrong.push(`${n}: a word of a message`);
    }
    assert.deepEqual(wrong, []);
  });

  test(`OWM-T6 §2 ${label}: the person's tag gives nobody else a 304`, async (t) => {
    const d = await twoDesks(t, { signIn }); const wrong = [];
    const mine = tagOf(await d.on['person, local door']('/api/flow')); assert.ok(mine, 'the person has a tag');
    for (const n of Object.keys(d.on)) {
      const a = await d.on[n]('/api/flow', { 'if-none-match': mine }); const b = await d.off[n]('/api/flow', { 'if-none-match': mine });
      if (!isPerson(n) && (a.status === 304 || b.status === 304)) wrong.push(`${n}: 304 for the tag of the person`);
      if (isPerson(n) && b.status === 304) wrong.push(`${n}: a desk without the part answers 304 to the tag of a desk with it`);
      if (isPerson(n) && a.status !== 304) wrong.push(`${n}: the person's own tag does not give 304 (${a.status})`);
    }
    assert.deepEqual(wrong, []);
  });

  test(`OWM-T6 §3 ${label}: /api/flow/later answers all but the person exactly as /api/flow/zzz`, async (t) => {
    const d = await twoDesks(t, { signIn }); const wrong = [];
    const tails = ['', '?ticket=T-0001', '?q=later%20message', '?ticket=T-0001&q=later', '?ticket=T-0001&window=48h'];
    for (const [set, side] of [[d.on, 'with the part'], [d.off, 'without the part']]) for (const n of Object.keys(set)) {
      if (isPerson(n) && set === d.on) continue;
      for (const q of tails) {
        const a = await set[n](`/api/flow/later${q}`), z = await set[n](`/api/flow/zzz${q}`);
        if (plainAnswer(a) !== plainAnswer(z)) wrong.push(`${side}, ${n}, ${q || 'no query'}: ${a.status} ${a.text.slice(0, 80)} against zzz ${z.status} ${z.text.slice(0, 80)}`);
        if (LEAK.test(all(a))) wrong.push(`${side}, ${n}, ${q}: a word of a message`);
        if (a.status === 200) wrong.push(`${side}, ${n}, ${q}: 200`);
      }
    }
    assert.deepEqual(wrong, []);
  });

  test(`OWM-T6 §4 ${label}: the person gets 200; a bad ticket is the answer of zzz`, async (t) => {
    const d = await twoDesks(t, { signIn }); const wrong = [];
    for (const n of Object.keys(d.on).filter(isPerson)) {
      const ok = await d.on[n]('/api/flow/later?ticket=T-0001'); assert.equal(ok.status, 200, n); const j = JSON.parse(ok.text);
      assert.equal(j.ticket, 'T-0001'); assert.equal(j.total, 6); assert.equal(j.messages.length, 6); assert.equal(ok.headers['cache-control'], 'no-store');
      const z = plainAnswer(await d.on[n]('/api/flow/zzz'));
      for (const q of ['', '?ticket=', '?ticket=T-', '?ticket=T-1234567', '?ticket=..%2Fx', '?ticket=../x', '?ticket=t-0001', '?ticket=T-0001%20', '?ticket=%20T-0001', '?ticket=T-0999', '?ticket=T-0002', '?q=T-0001']) {
        const r = await d.on[n](`/api/flow/later${q}`);
        if (plainAnswer(r) !== z) wrong.push(`${n} ${q || 'no query'}: ${r.status} ${r.text.slice(0, 100)}`);
        if (LEAK.test(r.text) && r.status !== 200) wrong.push(`${n} ${q}: a message in a refusal`);
      }
    }
    assert.deepEqual(wrong, []);
  });
}

test('OWM-T6 §5 a person who is a guest (public door, sign-in off) or not on the owners list gets nothing', async (t) => {
  const d = await twoDesks(t, { signIn: false, who: 'viewer1' }); const wrong = [];
  for (const n of ['guest, public door', 'viewer, local door', 'person, local door']) {
    const a = await d.on[n]('/api/flow'), b = await d.off[n]('/api/flow'); assert.equal(a.status, b.status, n);
    if (a.status === 200) { if ('later' in JSON.parse(a.text)) wrong.push(`${n}: has later`); if (noAt(a) !== noAt(b)) wrong.push(`${n}: body differs`); if (tagOf(a) !== tagOf(b)) wrong.push(`${n}: tag differs`); }
    const l = await d.on[n]('/api/flow/later?ticket=T-0001'), z = await d.on[n]('/api/flow/zzz?ticket=T-0001'); if (plainAnswer(l) !== plainAnswer(z)) wrong.push(`${n}: later ${l.status} against zzz ${z.status}`);
    if (LEAK.test(all(l)) || LEAK.test(all(a))) wrong.push(`${n}: a word of a message`);
  }
  assert.deepEqual(wrong, []);
});

test('OWM-T6 §6 decide(): view, agent and nobody on /api/flow/later = on /api/flow/zzz; admin passes; the guest row is refuse; the config key is null', () => {
  for (const kind of ['view', 'agent', null, 'nobody-knows']) for (const publicMode of [false, true]) {
    assert.deepEqual(decide({ kind, method: 'GET', path: '/api/flow/later', publicMode }), decide({ kind, method: 'GET', path: '/api/flow/zzz', publicMode }), `${kind}, public ${publicMode}`);
  }
  for (const publicMode of [false, true]) { const d = decide({ kind: 'admin', method: 'GET', path: '/api/flow/later', publicMode }); assert.equal(d.ok, true); assert.deepEqual([...d.rule.allow], ['admin']); assert.equal(d.rule.doors, 'both'); }
  assert.equal(routeOf('GET', '/api/flow/later')?.how, 'refuse'); assert.equal(routeOf('GET', '/api/flow/later/x'), null, 'the row is no wider than the route');
  const example = JSON.parse(readFileSync(join(ROOT, 'config.example.json'), 'utf8')); const key = example.flow?.ownerPrompts;
  assert.ok(key && typeof key === 'object', 'flow.ownerPrompts is in config.example.json'); assert.equal(key.dir, null); assert.equal(key.person, null);
});

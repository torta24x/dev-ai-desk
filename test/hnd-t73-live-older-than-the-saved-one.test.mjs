// HND-T73 [sev:critical] Dev Desk T-0247: the live sign-in is older than the saved one, and Anthropic does not say whose it is.
// Owner words (verbatim): "safley and completed move requried context to new account and back"
// HND-T73 s1 nothing is overwritten or switched, no session starts, and the owner reads why and what to do; again Continue = the same stop
// HND-T73 s2 a sign-in by hand and "continue with the live one" bring every session back
// HND-T73 s3 the steps of a new sign-in say what the desk does when the browser is at another account, and that a name without an id takes any
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeWorld } from './fixtures/handover/world-box.mjs';
import { cameBack, closed, live, ready, told, waits } from './fixtures/handover/world-checks.mjs';
import { ownerCard } from '../src/handover-orders.mjs';
import { say } from '../src/handover-contract.mjs';

// Something put a sign-in of long ago back into the live file. It has expired, so nobody is asked about it.
function old(w) {
  const file = join(w.home, '.claude', '.credentials.json'), c = JSON.parse(readFileSync(file, 'utf8')); Object.assign(c.claudeAiOauth, { accessToken: 'tok-amber-0', refreshToken: 'ref-tok-amber-0', expiresAt: Date.now() - 86_400_000 }); writeFileSync(file, JSON.stringify(c), { mode: 0o600 });
}
test('HND-T73 s1 s2 an old sign-in is live', async (t) => {
  const w = await makeWorld(t); ready(w, await w.start()); const amber = w.slotToken('amber'), beryl = w.slotToken('beryl'); old(w); const before = live(w);
  for (let i = 0; i < 2; i++) {
    const v = await w.continue(); waits(v, 'live_older'); assert.equal(live(w), before, 'the live file is as it was'); assert.equal(w.slotToken('amber'), amber, 'the newer saved one is kept'); assert.equal(w.slotToken('beryl'), beryl); assert.equal(w.opens.length, 0); assert.ok(w.noneUp() && w.hold());
    assert.ok(['continue', 'continue_as_live', 'back_out'].every((a) => v.actions.includes(a)), told(v)); assert.match(v.waiting.words, /amber/); assert.match(v.card.lines.join('\n'), /claude \/login[\s\S]*continue --as-live/); assert.deepEqual(w.lost(), []);
  }
  w.login('beryl'); const end = await w.continue({ asLive: true }); cameBack(w, end, { account: 'beryl' }); closed(w, end, { flow: 'advanced3', account: 'beryl' });
});
test('HND-T73 s3 the steps of a new sign-in', () => {
  const c = ownerCard({ row: { from: 'harbour', to: 'meadow' }, f: { waiting: { ...say('to_dead', { from: 'harbour', to: 'meadow', names: [] }), names: [], owner: true } }, sessions: [], checks: [] }), text = c.lines.join('\n');
  assert.match(text, /another account[^\n]*Replace what is saved as meadow/); assert.match(text, /without its account id takes/);
});

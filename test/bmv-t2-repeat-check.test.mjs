// BMV-T2 [sev:high] Dev Desk T-0214: the repeat check runs before a ticket starts by itself.
// Owner words (2026-12-22, verbatim): "major ambigity , there are 18 agnt running in activity but in barod there is only 1 task in review , are we failing to add task while wortking /retro"
// BMV-T2 s1 no match: the check is recorded, by auto, with its time and threshold. s2 a match: no move, a red line names it.
// BMV-T2 s3 its own threshold, repeatAt, not the board's similarAt. s4 two tickets that name each other were compared already.
// BMV-T2 s5 one owner message split into more tickets: the owner words are alike, so only the names are compared.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rig } from './fixtures/bmv/desk.mjs';

test('BMV-T2 s1 no match: clear is recorded with who, when and the threshold', async (t) => {
  const g = await rig(t); g.ticket(); const key = g.ticket({}, {}); g.agent(`build ${key}`, { branch: 'work/one' }); const t0 = Date.now(); g.round();
  const x = g.get(key); assert.equal(x.status, 'building'); assert.equal(x.fields.repeatCheck, 'clear'); const by = x.fields.repeatCheckBy;
  assert.equal(by.by, 'auto'); assert.equal(by.threshold, 0.6); const at = typeof by.at === 'number' ? by.at : Date.parse(by.at); assert.ok(at >= t0 - 1000 && at <= Date.now() + 1000, 'the time');
});
test('BMV-T2 s2 a match: no move, no check recorded, "Repeat check missing: like T-x"', async (t) => {
  const g = await rig(t); const old = g.ticket({ name: 'Show unit prices', ownerWords: 'show unit prices on the bill' }); const key = g.ticket({ name: 'Show unit prices', ownerWords: 'show unit prices on the bill page' }, {});
  g.agent(`build ${key}`, { branch: 'work/one' }); g.round(); const x = g.still(key, 'inbox', 'no_repeat_check');
  assert.equal(x.fields.autoMove.reason, `Repeat check missing: like ${old}`); assert.equal(x.fields.autoMove.like, old); assert.equal(x.fields.repeatCheck, undefined); assert.equal(x.fields.repeatCheckBy, undefined);
  assert.equal(x.agent, null, 'nothing is filled either'); assert.equal(x.branch, null);
});
test('BMV-T2 s2 a person clears the check: the next round goes on although the words still match', async (t) => {
  const g = await rig(t); g.ticket({ name: 'Show unit prices', ownerWords: 'show unit prices on the bill' }); const key = g.ticket({ name: 'Show unit prices', ownerWords: 'show unit prices on the bill page' }, {});
  g.agent(`build ${key}`, { branch: 'work/one' }); g.round(); g.store.update(key, { fields: { repeatCheck: 'clear' } }, 'pat'); g.round();
  assert.equal(g.status(key), 'building'); assert.equal(g.mark(key), null); assert.equal(g.get(key).fields.repeatCheckBy, undefined, 'the person did it, not auto');
});
test('BMV-T2 s3 repeatAt decides, not similarAt', async (t) => {
  for (const [auto, config, want] of [[{ repeatAt: 0.6 }, { similarAt: 0.1 }, 'building'], [{ repeatAt: 0.4 }, { similarAt: 0.9 }, 'inbox']]) { // half of the words are the same
    const g = await rig(t, { auto, config }); g.ticket({ name: 'alpha bravo carol', ownerWords: 'delta' }); const key = g.ticket({ name: 'alpha bravo carol', ownerWords: 'romeo sierra' }, {}); g.agent(`build ${key}`, { branch: 'work/one' }); g.round(); assert.equal(g.status(key), want); }
});
test('BMV-T2 s4 one names the other, on either side: no match; naming a third ticket changes nothing', async (t) => {
  const same = { name: 'Show unit prices', ownerWords: 'show unit prices on the bill' };
  for (const [field, side] of [['related', 'new'], ['replaces', 'new'], ['relatedTo', 'old'], ['related', 'none']]) { const g = await rig(t); const old = g.ticket(same); const key = g.ticket(same, side === 'none' ? { related: ['T-0999'] } : {}); if (side === 'new') g.store.update(key, { fields: { [field]: [old] } }, 'pat'); if (side === 'old') g.store.update(old, { fields: { [field]: `see ${key}` } }, 'pat');
    g.agent(`build ${key}`, { branch: 'work/one' }); g.round(); assert.equal(g.status(key), side === 'none' ? 'inbox' : 'building', `${field} on ${side}`); }
});
test('BMV-T2 s5 the same owner words: other names start, like names do not', async (t) => {
  const ownerWords = 'please make the weekly report faster and also give every supplier one page with open orders and dates'; const split = async (name, words = ownerWords) => { const g = await rig(t); const old = g.ticket({ name: 'Weekly report speed', ownerWords }); const key = g.ticket({ name, ownerWords: words }, {}); g.agent(`build ${key}`, { branch: 'work/one' }); g.round(); return [g.status(key), g.mark(key)?.like === old]; };
  assert.deepEqual(await split('Supplier page'), ['building', false]); assert.deepEqual(await split('Weekly report speed'), ['inbox', true]);
  assert.deepEqual(await split('Supplier page', ownerWords.replace('faster', 'quicker').replace('dates', 'totals').replace('please', 'kindly')), ['inbox', true], 'alike, but under 0.9: names and words together');
});

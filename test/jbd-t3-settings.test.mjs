// JBD-T3 [sev:high] Dev Desk T-0396: the Card fields and the density are kept for each person in this browser, and a wrong stored value never breaks the Board.
// Owner words (2026-12-30, verbatim): "For the board, let's take more inspiration from Jira. Right now it is compact, but it is too compact to understand what is happening. So let's take inspiration from design perspective, feature perspective from Jira board and implement it here. When moving a board or task, author should have the animation, should have the details in the card, the way Jira shows it, or have the configuration for it. Don't make it too complicated. Make it slightly more spacious, isolated, so that things are readable. They are not crammed into each other."
// JBD-T3 s1 the names and the defaults. s2 the key for each person. s3 wrong stored values, each one on its own. s4 the unknown and doubled names.
// JBD-T3 s5 a guest loses test and shots. s6 save and load round trip, two viewers apart. s7 storage that throws, or none. s8 the result is always a new whole object.
// Planted fault: load() returns the stored density unchecked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dom } from './helpers/crd-fixture.mjs';
import { loadDesk, plainOf } from './helpers/jbd-kit.mjs';

const { D } = loadDesk({ document: dom().document });
const need = (...names) => { for (const n of names) assert.equal(typeof D?.[n], 'function', `no function: DeskCard.${n}`); };
const DEFAULT_FIELDS = ['type', 'repo', 'priority', 'agent', 'age'];
const store = (seed = {}) => { const m = new Map(Object.entries(seed)); return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); } }; };
const read = (stored, viewer = 'owner', o = {}) => { need('load', 'keyFor'); return plainOf(D.load(store(stored === undefined ? {} : { [D.keyFor(viewer)]: stored }), viewer, o)); };
const WHOLE = { density: 'comfortable', fields: DEFAULT_FIELDS };

test('JBD-T3 s1 the 8 fields and the defaults', () => {
  assert.deepEqual(plainOf(D.FIELDS).map((f) => (typeof f === 'string' ? f : f.key ?? f.name ?? f.id)), ['type', 'repo', 'priority', 'branch', 'agent', 'age', 'test', 'shots']);
  assert.deepEqual(plainOf(D.DEFAULTS), WHOLE, 'Comfortable, type, repo, priority, agent, age');
});
test('JBD-T3 s2 the key is kept for each person, the way the filters do it', () => {
  need('keyFor'); assert.equal(D.keyFor('owner'), 'desk-board:owner'); assert.equal(D.keyFor(''), 'desk-board:anyone'); assert.equal(D.keyFor(null), 'desk-board:anyone'); assert.equal(D.keyFor(undefined), 'desk-board:anyone');
});
test('JBD-T3 s3 nothing stored, and each wrong stored value, give the defaults', () => {
  assert.deepEqual(read(undefined), WHOLE, 'nothing stored');
  for (const [name, stored] of Object.entries({ null: 'null', array: '[]', number: '7', string: '"x"', broken: '{"density":', empty: '', bool: 'true' })) assert.deepEqual(read(stored), WHOLE, `${name}: both defaults`);
  assert.deepEqual(read('{"density":"compact","fields":"x"}'), { density: 'compact', fields: DEFAULT_FIELDS }, 'compact stays, the fields are the default');
  assert.deepEqual(read('{"density":"wide","fields":["repo"]}'), { density: 'comfortable', fields: ['repo'] }, 'a wrong density gives Comfortable and keeps the fields');
  assert.deepEqual(read('{"density":"compact"}'), { density: 'compact', fields: DEFAULT_FIELDS }, 'no fields: the default list'); assert.deepEqual(read('{"fields":["branch"]}'), { density: 'comfortable', fields: ['branch'] });
  assert.deepEqual(read('{"density":"compact","fields":[]}'), { density: 'compact', fields: [] }, 'an empty list is valid: title and key only');
  assert.deepEqual(read('{"density":3,"fields":{"a":1}}'), WHOLE);
});
test('JBD-T3 s4 an unknown name is dropped and a doubled name stands once, in its place', () => {
  assert.deepEqual(read('{"density":"comfortable","fields":["type","zz-unknown","repo","type","age","repo"]}').fields, ['type', 'repo', 'age']); assert.deepEqual(read('{"fields":["zz","yy"]}').fields, [], 'only unknown names: an empty list, not the default');
  assert.deepEqual(read('{"fields":[1,null,"repo",{"a":1}]}').fields, ['repo'], 'a name that is not text is dropped');
});
test('JBD-T3 s5 a guest never has test or shots, a person does', () => {
  const stored = '{"density":"comfortable","fields":["type","test","shots","repo"]}'; assert.deepEqual(read(stored, 'g', { guest: true }).fields, ['type', 'repo']); assert.deepEqual(read(stored, 'g', { guest: false }).fields, ['type', 'test', 'shots', 'repo']); assert.deepEqual(read(stored, 'g').fields, ['type', 'test', 'shots', 'repo']);
});
test('JBD-T3 s6 save then load gives the same; two people do not share', () => {
  need('save', 'load'); const s = store(); D.save(s, 'pat', { density: 'compact', fields: ['repo', 'shots'] }); D.save(s, 'sam', { density: 'comfortable', fields: [] });
  assert.deepEqual(JSON.parse(s.m.get('desk-board:pat')), { density: 'compact', fields: ['repo', 'shots'] }, 'one key, one JSON'); assert.deepEqual(plainOf(D.load(s, 'pat')), { density: 'compact', fields: ['repo', 'shots'] }); assert.deepEqual(plainOf(D.load(s, 'sam')), { density: 'comfortable', fields: [] });
  assert.deepEqual(plainOf(D.load(s, 'new-person')), WHOLE, 'a new person gets the defaults'); assert.equal(s.m.size, 2, 'load writes nothing');
});
test('JBD-T3 s7 storage that throws at get or at set, or none, never throws and gives defaults', () => {
  need('save', 'load'); const bad = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  assert.deepEqual(plainOf(D.load(bad, 'pat')), WHOLE); assert.doesNotThrow(() => D.save(bad, 'pat', WHOLE)); assert.deepEqual(plainOf(D.load(null, 'pat')), WHOLE); assert.deepEqual(plainOf(D.load(undefined, 'pat')), WHOLE); assert.doesNotThrow(() => D.save(null, 'pat', WHOLE));
});
test('JBD-T3 s8 the result is always a new object: a change of it never changes the defaults', () => {
  need('load'); const a = D.load(store(), 'pat'); a.fields.push('shots'); a.density = 'compact'; assert.deepEqual(plainOf(D.load(store(), 'pat')), WHOLE); assert.deepEqual(plainOf(D.DEFAULTS), WHOLE);
  const b = D.load(store(), 'pat'), c = D.load(store(), 'pat'); assert.notEqual(b, c); assert.notEqual(b.fields, c.fields);
});

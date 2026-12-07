// BU-T4 (data half) and the other pure page helpers of T-0043 contract C0, in public/flow.js. W3 draws; these only shape data.
// Owner words (ticket T-0043, verbatim): "When I am clicking on a legend on the right side, it should only show those legend
// options" ... "There is this section saying 18 16 need you. What exactly is that? And it is not clickable".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../public/flow.js';

const agent = (id, extra = {}) => ({ id, kind: 'helper', label: id, state: 'ended', colour: 'blue', ...extra });

test('BU-T4a lookOf: blocked first, then a stored done or dead look, then running or done', () => {
  assert.equal(F.lookOf({ state: 'active', blocked: true }), 'blocked');
  assert.equal(F.lookOf({ state: 'ended', blocked: 'waiting on a question' }), 'blocked');
  assert.equal(F.lookOf({ state: 'active' }), 'active');
  assert.equal(F.lookOf({ state: 'ended' }), 'done');
  assert.equal(F.lookOf({ state: 'ended', look: 'dead' }), 'dead');
  assert.equal(F.lookOf({ state: 'ended', blocked: false }), 'done');
});

test('BU-T4b legendEntries: base order and words, kinds, unfiltered counts; Blocked last', () => {
  const flow = { legend: [{ colour: 'orange', models: ['fable'] }, { colour: 'green', models: ['opus', 'sonnet'] }, { colour: 'blue', models: [] }],
    nodes: [{ id: 'ask:1', kind: 'ask' }, agent('a', { colour: 'orange' }), agent('b', { colour: 'green', blocked: true }), agent('c', { kind: 'lead', colour: 'green' }),
      agent('d', { colour: 'blue' }), agent('e', { colour: null, blocked: 'error' }), { id: 'next:1', kind: 'next' }], edges: [] };
  const got = F.legendEntries(flow);
  assert.deepEqual(got.map((e) => e.label), ['Fable', 'Opus, Sonnet', 'Other models', 'Pending step', 'Skipped step', 'Rework: back to Opus', 'Final clear', 'Done', 'Blocked']);
  assert.deepEqual(got.map((e) => e.kind), ['model', 'model', 'model', 'key', 'key', 'key', 'key', 'key', 'look']);
  assert.deepEqual(got.map((e) => e.value), ['orange', 'green', 'blue', 'pending', 'skipped', 'rework', 'clear', 'done', 'blocked']);
  assert.deepEqual(got.map((e) => e.count), [1, 2, 2, null, null, null, null, null, 2]); // blue: blue plus no colour
  assert.deepEqual(got.slice(0, 3).map((e) => e.colour), ['orange', 'green', 'blue']);
  // the text the base pins (cards.test.mjs:286): Sonnet ... Opus ... Other models ... Blocked at the end
  assert.match(got.map((e) => e.label).join(''), /Blocked$/);
});

test('BU-T4c legendEntries: no legend in the payload gives the default three model entries', () => {
  const got = F.legendEntries({ nodes: [agent('a', { colour: 'green' })], edges: [] });
  assert.deepEqual(got.slice(0, 3).map((e) => [e.label, e.value, e.count]), [['Fable', 'orange', 0], ['Opus', 'green', 1], ['Other models', 'blue', 0]]);
  assert.equal(got.at(-1).label, 'Blocked');
  assert.deepEqual(F.legendEntries({}).map((e) => e.count).filter((c) => c != null), [0, 0, 0, 0]);
});

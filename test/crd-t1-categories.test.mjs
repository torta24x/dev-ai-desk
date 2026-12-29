// CRD-T1 [sev:high] Dev Desk T-0324: one list of six categories, and every text of a ticket has one of them.
// Owner words (2026-12-29, verbatim): "dev desk, board view, and more importantly the card view inside of it. This is too much of text. We need to make
// categories of text, what category each is, and that goes across all of them, and then the details should be very
// well laid out. As of now it's very confusing. The hierarchy in which we follow top to down has to be most important
// to least important. That is not how it is right now. You decide a solution and you implement a solution."
// CRD-T1 s1 six ids and labels in one order, frozen. s2 every key of the map (plan r2, 4.2) has its one category; running is status.
// CRD-T1 s3 an unknown key and a field that carries the name of a column: history, other. s4 a closed ticket needs nobody.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EVERY, SHADOW, SHAPES, need, panelJs, plain } from './helpers/crd-fixture.mjs';

const P = panelJs().P;
test('CRD-T1 s1 six categories, most important first, and nobody can change the list', () => {
  need(P, 'CATS');
  assert.deepEqual(plain(P.CATS), [{ id: 'needs', label: 'Needs you' }, { id: 'status', label: 'Status' }, { id: 'what', label: 'What' }, { id: 'result', label: 'Result' }, { id: 'work', label: 'Work' }, { id: 'history', label: 'History' }]);
  assert.ok(Object.isFrozen(P.CATS), 'the list is frozen');
});
test('CRD-T1 s2 every key of the map has its one category, and no key of the map is "other"', () => {
  need(P, 'catOf');
  for (const [where, key, cat] of EVERY) assert.deepEqual(plain(P.catOf(key, where)), { cat, other: false }, `${where}.${key}`);
  assert.deepEqual(plain(P.catOf('running', 'top')), { cat: 'status', other: false }, 'running has one home');
  // Delta 2026-12-29 (T-0391): grown, nothing loosened: the 3 keys of the test loop are in the map, each with its home under Result
  for (const k of ['expectedSheet', 'testRuns', 'testVerdict']) { assert.ok(EVERY.some(([where, key]) => where === 'fields' && key === k), `${k} is in the map`); assert.deepEqual(plain(P.catOf(k, 'fields')), { cat: 'result', other: false }, `fields.${k}`); }
  for (const f of P.FIELDS) assert.equal(P.catOf(f.key, f.inFields ? 'fields' : 'top').other, false, `the grid field ${f.key} is in the map`);
});
test('CRD-T1 s3 a key nobody planned, and a shadow key, land in History, Other fields', () => {
  need(P, 'catOf'); const other = { cat: 'history', other: true };
  for (const k of ['zzTest', 'repeatCheck', 'autoPending', 'asksRev', 'auto', 'promptCheck', 'constructor', '__proto__', 'toString', '']) assert.deepEqual(plain(P.catOf(k, 'fields')), other, `fields.${k}`);
  assert.deepEqual(plain(P.catOf('zzColumn', 'top')), other);
  for (const k of SHADOW) assert.deepEqual(plain(P.catOf(k, 'fields')), other, `the field ${k} that hides behind its column`);
});
test('CRD-T1 s4 done and repeat need nobody; an open one with a blocker does', () => {
  need(P, 'needsOf', 'isClosed');
  assert.equal(P.needsOf(SHAPES.doneBlocked()), null); assert.equal(P.needsOf(SHAPES.repeat()), null);
  assert.deepEqual([P.isClosed(SHAPES.doneBlocked()), P.isClosed(SHAPES.repeat()), P.isClosed(SHAPES.running2())], [true, true, false]);
  const n = P.needsOf(SHAPES.blockedSolution()); assert.equal(n.tone, 'critical'); assert.equal(n.items.length, 1); assert.equal(n.waiting, false); assert.equal(n.asks, 0);
  assert.equal(P.needsOf(SHAPES.ownerNeeds()).tone, 'warn'); assert.equal(P.needsOf(SHAPES.waitingNoWord()).waiting, true); assert.equal(P.needsOf(SHAPES.ownerAsk()).asks, 1, 'the ask that is done is not counted');
  assert.equal(P.needsOf(SHAPES.running2()), null, 'nothing waits on anybody');
});

// CRD-T3 [sev:high] Dev Desk T-0324: the ticket drawer and the quick look go from most to least important, in the same six categories.
// Owner words (2026-12-29, verbatim): "dev desk, board view, and more importantly the card view inside of it. This is too much of text. We need to make
// categories of text, what category each is, and that goes across all of them, and then the details should be very
// well laid out. As of now it's very confusing. The hierarchy in which we follow top to down has to be most important
// to least important. That is not how it is right now. You decide a solution and you implement a solution."
// CRD-T3 s1 the sections stand in the order of CATS on every shape. s2 no empty section, no empty text. s3 Needs you is first, and gone on a closed ticket.
// CRD-T3 s4 the exact stored words, never an invented one. s5 what is closed on opening, and folds on a redraw. s6 the quick look.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HOUR, SHAPES, TEXT_BLOCK, all, byClass, cls, drawer, first, mk, need, one, plain } from './helpers/crd-fixture.mjs';

const LABELS = { needs: 'Needs you', status: 'Status', what: 'What', result: 'Result', work: 'Work', history: 'History' }; const ORDER = Object.keys(LABELS);
const shown = async (t, o) => { const d = drawer(o); need(d.P, 'CATS'); await d.open(t); return d; };

test('CRD-T3 s1 every shape: only the six sections, in order, each opened by its label', async () => {
  for (const [name, make] of Object.entries(SHAPES)) {
    const d = await shown(make()); const got = d.cats().map((c) => c.dataset?.cat);
    assert.deepEqual(got, ORDER.filter((c) => got.includes(c)), `${name}: ${got}`); assert.ok(got.includes('status') && got.includes('what'), `${name}: status and what are always there`);
    for (const c of d.cats()) { assert.ok(cls(c, 'pcard') && cls(c, 'cat'), `${name}: ${c.className}`); const head = c.children[0]; assert.equal(head.textContent, LABELS[c.dataset.cat], name);
      assert.deepEqual([c.tagName, head.tagName], c.dataset.cat === 'history' ? ['DETAILS', 'SUMMARY'] : ['SECTION', 'H3'], name); if (c.dataset.cat !== 'history') assert.ok(cls(head, 'cath')); }
  }
});
test('CRD-T3 s1b the head holds the key, the state, Close and the title; priority and the pipeline link are in Status', async () => {
  const d = await shown(SHAPES.running2(), { showInGraph: true }); const head = d.el.children[0]; assert.equal(head.tagName, 'HEADER'); assert.ok(cls(head, 'phead'));
  assert.ok(one(head, (n) => n.dataset?.role === 'status')); assert.ok(one(head, (n) => n.dataset?.field === 'name')); assert.ok(one(head, (n) => n.textContent === 'Close' && n.tagName === 'BUTTON'));
  assert.equal(one(head, (n) => n.dataset?.field === 'priority'), undefined); assert.ok(one(d.sec('status'), (n) => n.dataset?.field === 'priority')); assert.ok(one(d.sec('status'), (n) => n.dataset?.role === 'pipeline'));
});
test('CRD-T3 s2 a section with nothing to say is not made, and the three empty texts are gone', async () => {
  for (const [name, make] of Object.entries(SHAPES)) { const d = await shown(make()); for (const w of ['Nothing yet', 'No checks recorded yet', 'No files claimed']) assert.ok(!d.el.textContent.includes(w), `${name}: ${w}`);
    for (const c of d.cats()) assert.ok(c.children.length > 1 && c.children.slice(1).some((x) => x.textContent || all(x, (n) => n.tagName === 'IMG' || n.tagName === 'INPUT').length), `${name}: ${c.dataset.cat} is empty`); }
  const d = await shown(SHAPES.empty(), { readOnly: true, guest: true }); assert.ok(!d.cat('result'), 'no result stored, no Result'); assert.ok(!d.cat('needs')); assert.equal(d.fold('prompt'), undefined); assert.equal(d.fold('acceptance'), undefined);
  assert.ok(!(await shown(SHAPES.running2())).cat('result')); assert.ok((await shown(SHAPES.doneBlocked())).sec('result').textContent.includes('Put the shelf up.'));
});
test('CRD-T3 s3 Needs you is the first section when somebody waits, and is never made on done and repeat', async () => {
  for (const k of ['blockedSolution', 'blockedFix', 'blockedText', 'ownerNeeds', 'question', 'waitingNoWord', 'ownerAsk', 'five']) assert.equal((await shown(SHAPES[k]())).cats()[0].dataset.cat, 'needs', k);
  for (const k of ['doneBlocked', 'repeat', 'running2', 'paused']) assert.ok(!(await shown(SHAPES[k]())).cat('needs'), k);
  const d = await shown(SHAPES.doneBlocked()); assert.ok(d.sec('history').textContent.includes('Closed blocker')); assert.ok(d.sec('history').textContent.includes('needs a lamp sample'), 'the old stop is still to be read');
});
test('CRD-T3 s4 Needs you says the stored words: a text blocker, solution and fix, the kind, and no "Say" without a word', async () => {
  const text = async (k) => (await shown(SHAPES[k]())).sec('needs').textContent;
  const say = async (k) => all((await shown(SHAPES[k]())).sec('needs'), (n) => cls(n, 'word')).map((n) => n.textContent);
  assert.ok((await text('blockedText')).includes(TEXT_BLOCK)); assert.deepEqual(await say('blockedText'), []);
  const fix = await text('blockedFix'); for (const w of ['needs a lamp sample', 'send one lamp', 'buy a second lamp', 'Fix', 'Solution']) assert.ok(fix.includes(w), w); assert.deepEqual(await say('blockedFix'), [], 'no word is built from the fix'); assert.ok(!/\bSay\b/.test(fix));
  const sol = await text('blockedSolution'); for (const w of ['needs a lamp sample', 'no file in the box', 'send one lamp']) assert.ok(sol.includes(w), w); assert.deepEqual(await say('blockedSolution'), ['Say: lamp sent']); assert.ok(sol.indexOf('needs a lamp sample') < sol.indexOf('Say: lamp sent') && sol.indexOf('Say: lamp sent') < sol.indexOf('no file in the box'), 'what, then the word, then the proof');
  const own = await text('ownerNeeds'); for (const w of ['zz-kind', 'look at the lamp', 'Say: lamp ok', 'press the switch', 'the lamp log', 'Checked']) assert.ok(own.includes(w), w);
  assert.ok((await text('question')).includes('Which colour for the lamp?')); assert.ok(!/\bSay\b/.test(await text('question'))); assert.ok(!(await text('question')).includes('No word recorded'));
  assert.ok((await text('waitingNoWord')).includes('Waiting on you. No word recorded.')); assert.deepEqual(await say('waitingNoWord'), []);
  assert.ok(one((await shown(SHAPES.ownerAsk())).sec('needs'), (n) => n.tagName === 'BUTTON' && /^1 asks? waits? on you$/.test(n.textContent)), 'the button to the asks');
});
test('CRD-T3 s4b Status says the newest hop of the prompt loop, and History the whole loop', async () => {
  const d = await shown(SHAPES.loopList()); const s = d.sec('status').textContent, h = d.sec('history').textContent; assert.ok(s.includes('Round 2: check to build, ready')); assert.ok(s.includes('newest made-up note')); assert.ok(!s.includes('first made-up note')); assert.ok(h.includes('first made-up note'));
  const x = await shown(SHAPES.loopText()); assert.ok(x.sec('status').textContent.includes('round 3 went to build')); assert.ok(!x.sec('status').textContent.includes('second made-up line')); assert.ok(x.sec('history').textContent.includes('second made-up line'));
});
test('CRD-T3 s5 the owner words are open; History, Other fields, Prompt and Acceptance are closed', async () => {
  const d = await shown(SHAPES.unknown()); for (const f of ['prompt', 'acceptance', 'history', 'other']) { const n = d.fold(f); assert.ok(n, `the fold ${f}`); assert.ok(!n.open, `${f} is closed`); }
  assert.equal(d.fold('owner'), undefined, 'the owner words are no fold'); const words = one(d.sec('what'), (n) => cls(n, 'quote') || n.dataset?.k === 'ownerWords'); assert.ok(words?.textContent.includes('and keep it level'), 'every line of the owner');
  for (let n = words; n; n = n.parent) assert.notEqual(n.tagName, 'DETAILS'); assert.ok(d.cat('history') === d.fold('history'));
});
test('CRD-T3 s5b an opened fold stays open when the ticket redraws, and is closed for another ticket', async () => {
  const d = await shown(SHAPES.running2()); const f = d.fold('prompt'); f.open = true; await d.fire(f, 'toggle'); const i = await d.edit('agent', 'builder-9'); await d.fire(i, 'keydown', { key: 'Enter' });
  assert.notEqual(d.fold('prompt'), f, 'redrawn'); assert.equal(d.fold('prompt').open, true); assert.ok(!d.fold('history').open);
  await d.open(mk({ key: 'T-0902', name: 'Other lamp' })); assert.ok(!d.fold('prompt').open);
});
test('CRD-T3 s6 the quick look has the same order, one line of status, and the same words', () => {
  const d = drawer(); need(d.P, 'tile'); const look = (t, o) => d.P.quickLook(d.document, plain({ ...t, updatedAt: new Date(Date.now() - 3.2 * HOUR).toISOString() }), o); const kinds = (n) => n.children.filter((x) => x.tagName).map(first); const at = (n, c) => byClass(n, c)[0]?.textContent;
  const a = look(SHAPES.blockedSolution()); assert.deepEqual(kinds(a), ['qhead', 'qblock', 'qstat', 'quote', 'qtext', 'timeline']); assert.equal(at(a, 'qhead'), 'T-0901 Lamp shelf for the test room'); assert.equal(at(a, 'qblock'), 'Blocked: needs a lamp sample. Say: lamp sent'); assert.equal(at(a, 'qstat'), 'Testing, review | You | 3 h'); assert.equal(at(a, 'quote'), 'put a shelf under the lamp');
  assert.equal(at(look(SHAPES.blockedText()), 'qblock'), `Blocked: ${TEXT_BLOCK}`, 'no Say without a word'); assert.equal(at(look(SHAPES.ownerNeeds()), 'qblock'), 'Needs you: look at the lamp. Say: lamp ok');
  const done = look(SHAPES.doneBlocked()); assert.deepEqual(kinds(done), ['qhead', 'qstat', 'quote', 'qtext', 'timeline']); assert.equal(at(done, 'qstat'), 'Done | 3 h', 'an empty part is left out');
  assert.equal(at(look(mk({ prompt: null })), 'muted'), 'No prompt yet');
});

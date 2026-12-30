// JBD-T2 [sev:high] Dev Desk T-0396: the roomy card is built right: five rows in order, no empty row or chip, the whole words kept, 8 fields on and off.
// Owner words (2026-12-30, verbatim): "For the board, let's take more inspiration from Jira. Right now it is compact, but it is too compact to understand what is happening. So let's take inspiration from design perspective, feature perspective from Jira board and implement it here. When moving a board or task, author should have the animation, should have the details in the card, the way Jira shows it, or have the configuration for it. Don't make it too complicated. Make it slightly more spacious, isolated, so that things are readable. They are not crammed into each other."
// JBD-T2 s1 the order of the parts: title, branch, status line, key, running, agent, age. s2 no empty row, no empty chip, no markup from a title.
// JBD-T2 s3 the kept parts and words: .id, .crun "running 2", the blocked mark, the branch hover, "backlog" once, the status lines whole, the title whole.
// JBD-T2 s4 each of the 8 fields, on and off. s5 a guest. s6 a long repo name, a ticket with no name.
// Planted fault: the chips row is made also when it has no chip.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dom, mk, NOW, SHAPES, LONG, TEXT_BLOCK, iso } from './helpers/crd-fixture.mjs';
import { loadDesk, plainOf, walkAll, byCls, hasClass, textOf } from './helpers/jbd-kit.mjs';

const { document } = dom(); const { D, P } = loadDesk({ document });
const ALL = ['type', 'repo', 'priority', 'branch', 'agent', 'age', 'test', 'shots'];
const agents = (key, ...ids) => new Map([[key, ids.map((id) => ({ id, name: `${id} agent` }))]]);
const card = (t, o = {}) => { assert.equal(typeof D?.card, 'function', 'no function: DeskCard.card'); return D.card(document, plainOf(t), { now: NOW, guest: false, column: t.status, agents: new Map(), fields: ALL.filter((f) => !['test', 'shots'].includes(f)), branchHover: false, branchNames: () => [], ...o }); };
const order = (c, ...classes) => { const all = walkAll(c); const at = (k) => { const i = all.findIndex((n) => hasClass(n, k) || n.dataset?.mark === k); assert.ok(i >= 0, `no .${k} on the card`); return i; }; const got = classes.map(at); assert.deepEqual(got, [...got].sort((a, b) => a - b), `the order ${classes.join(' < ')} is ${got}`); };
// a row (a child of the card) or a chip that holds nothing a person can see: no text, no icon mark, no tooltip, not hidden
const blank = (n) => textOf(n) === '' && !n.hidden && !walkAll(n, (x) => x.dataset?.mark !== undefined || x.title).length;
const emptyBoxes = (c) => walkAll(c, (n) => n !== c && ((c.children ?? []).includes(n) || /chip|badge|pill/.test(n.className ?? '')) && blank(n));
// the texts of the leaf elements: what a person reads as one piece
const leaves = (c) => walkAll(c, (n) => n.tagName && (n.children ?? []).every((k) => !k.tagName) && textOf(n) !== '').map(textOf);

test('JBD-T2 s1 the parts stand in the order of Jira: title, chips, branch, status, then key, running, agent, age', () => {
  const t = mk({ status: 'building', running: 2, branch: 'feature/2026-12-20-lamp-shelf' }, { blocker: TEXT_BLOCK, autoMove: { to: 'review', reason: 'Tests not recorded', at: iso(1), code: 'x' } });
  const c = card(t, { fields: ALL, agents: agents('T-0901', 'D4', 'D5') }); assert.ok(hasClass(c, 'card')); assert.ok(hasClass(c, 'blocked')); assert.ok(hasClass(c, 'running'));
  order(c, 'ctitle', 'cbranch', 'cmark', 'id', 'crun', 'jwho', 'cage'); order(c, 'ctitle', 'cauto', 'id');
  assert.ok(hasClass(byCls(c, 'ctitle')[0], 'jtitle'), 'the title has the class jtitle'); assert.equal(byCls(c, 'ctitle').length, 1, 'one title');
  assert.equal(c.role ?? c.getAttribute('role'), 'button'); assert.equal(c.tabIndex, 0);
});
test('JBD-T2 s2 no empty row, no empty chip; text of a title stays text; one card for every shape', () => {
  for (const [name, make] of Object.entries(SHAPES)) { if (name === 'every') continue; const t = make(); const c = card(t, { fields: ALL, agents: agents('T-0901', 'D4') }); assert.deepEqual(emptyBoxes(c).map((n) => n.className), [], `${name}: an empty row or chip`); assert.ok(byCls(c, 'id')[0], `${name}: the key`); }
  const evil = '<img src=x onerror=alert(1)>'; const c = card(mk({ name: evil })); assert.equal(byCls(c, 'ctitle')[0].textContent, evil); assert.equal(walkAll(c, (n) => n.tagName === 'IMG').length, 0, 'no element from a title');
  const bare = card(mk({ priority: null, repo: null, category: '', branch: null, updatedAt: null, agent: null }, {}), { fields: ALL }); assert.deepEqual(emptyBoxes(bare).map((n) => n.className), [], 'a ticket with nothing to say');
});
test('JBD-T2 s3 the words of today stay: key, running 2, the blocked mark, the branch hover, backlog once, the whole title and status', () => {
  const t = mk({ status: 'building', running: 2 }, { blocker: TEXT_BLOCK }); const c = card(t, { fields: ALL, branchHover: true, branchNames: (v) => (v === t.branch ? [v] : []) });
  assert.equal(byCls(c, 'id')[0].textContent, 'T-0901'); assert.equal(byCls(c, 'crun')[0].textContent, 'running 2'); assert.equal(byCls(c, 'cmark')[0].dataset.mark, 'blocked');
  assert.equal(byCls(c, 'cbranch')[0].dataset.branch, t.branch, 'the branch hover mark when the page asks'); const two = card(t, { fields: ALL, branchHover: true, branchNames: () => ['a', 'b'] }); assert.equal(byCls(two, 'cbranch')[0].dataset.branch, undefined, 'two names: no mark');
  assert.ok(byCls(c, 'cage')[0].textContent.length > 0);
  const view = P.tileView(plainOf(t), NOW, false); assert.equal(c.getAttribute('aria-label'), view.label, 'the spoken label is that of the tile'); assert.ok(walkAll(c, (n) => n.title === view.blockTitle).length >= 1, 'the whole blocker in a tooltip'); assert.ok(textOf(c).includes(TEXT_BLOCK), 'the whole blocker in the text');
  const bl = mk({ status: 'backlog' }); const inInbox = card(bl, { column: 'inbox' }); assert.equal((textOf(inInbox).match(/backlog/g) ?? []).length, 1, '"backlog" once on the card in Inbox'); assert.ok(!/backlog/.test(textOf(card(bl, { column: 'backlog' }))), 'no state chip in its own column');
  assert.ok(!/review/i.test(textOf(card(mk({ status: 'review' }), { column: 'review' }))), 'no state word in its own column');
  const long = card(SHAPES.longTitle()); assert.equal(byCls(long, 'ctitle')[0].textContent, LONG); assert.equal(byCls(long, 'ctitle')[0].title, LONG); assert.ok(long.getAttribute('aria-label').startsWith(`T-0901, ${LONG}, `));
  const red = card(SHAPES.five(), { column: 'review' }); assert.equal(byCls(red, 'cauto')[0].textContent, 'Proof not recorded', 'the red reason whole'); assert.ok(!hasClass(byCls(red, 'cauto')[0], 'hold'));
  assert.ok(hasClass(byCls(card(SHAPES.pauseAsked(), { column: 'building' }), 'cauto')[0], 'hold'), 'a hold by a person'); assert.match(textOf(card(SHAPES.pauseAsked(), { column: 'building' })), /Pause requested/);
  const wait = card(SHAPES.waitingNoWord(), { column: 'waiting_owner' }); assert.ok(hasClass(wait, 'you')); assert.match(textOf(wait), /Waiting on you/); assert.ok(!/no word/i.test(textOf(wait)), 'no made-up word');
  const stuck = mk({ status: 'building' }, { expectedSheet: [{ n: 1, expected: 'x' }], testVerdict: { state: 'mismatch', round: 4, sheetRev: 1, stuck: true }, testRuns: [{ round: 4, sheetRev: 1, item: 1, match: 'n', actual: 'y', expected: 'x' }] }); assert.ok(textOf(card(stuck)).includes(P.tileView(plainOf(stuck), NOW, false).blockTitle), 'the status of a stuck test loop');
});
test('JBD-T2 s4 each of the 8 fields: its mark when ticked, nothing of it when not', () => {
  const t = mk({ status: 'building', running: 1, repo: 'zz-repo-name', branch: 'feature/2026-12-20-lamp-shelf', priority: 'high', category: 'bug fix' }, { taskType: 'bug fix', liveShots: Array.from({ length: 7 }, (_, i) => `/m/p${i}.png`), expectedSheet: [{ n: 1, expected: 'x' }], testVerdict: { state: 'open', round: 1, sheetRev: 1 }, testRuns: [] });
  const only = (f) => card(t, { fields: f ? [f] : [], agents: agents('T-0901', 'D4'), column: 'building' });
  assert.ok(byCls(only(null), 'ctitle')[0] && byCls(only(null), 'id')[0], 'title and key with every field off'); assert.deepEqual(emptyBoxes(only(null)).map((n) => n.className), [], 'no empty row with every field off');
  const some = (c, re) => leaves(c).some((x) => re.test(x)); const on = { type: (c) => some(c, /bug/i), repo: (c) => some(c, /zz-repo-name/), priority: (c) => some(c, /high/i), branch: (c) => byCls(c, 'cbranch').length === 1, agent: (c) => some(c, /D4/), age: (c) => byCls(c, 'cage').length === 1,
    test: (c) => leaves(c).some((x) => x.includes(P.testingOf(plainOf(t)).head)), shots: (c) => some(c, /^7$/) };
  for (const f of ALL) { const mine = only(f); assert.ok(on[f](mine), `${f} ticked: its mark is on the card`); for (const g of ALL) if (g !== f) assert.ok(!on[g](mine), `${f} ticked shows also ${g}`); }
  assert.ok(!ALL.some((f) => on[f](only(null))), 'nothing of a field with every field off');
  assert.equal(byCls(only(null), 'cbranch').length, 0); assert.equal(byCls(only(null), 'cage').length, 0); const slot = byCls(only('agent'), 'jwho'); assert.equal(slot.length, 1, 'the agent slot, always made when ticked'); assert.equal(byCls(only(null), 'jwho').length, 0);
  const empty = card(mk({ status: 'building', running: 0 }), { fields: ['agent'], agents: new Map() }); const s = byCls(empty, 'jwho'); assert.equal(s.length, 1, 'the slot is there with no agent, for the patch'); assert.equal(s[0].hidden, true, 'hidden while empty'); assert.equal(textOf(s[0]), '');
});
test('JBD-T2 s5 a guest gets no test result and no pictures, and "Blocked" with no text', () => {
  const t = mk({ status: 'building' }, { blocker: TEXT_BLOCK, liveShots: ['/m/a.png'], expectedSheet: [{ n: 1, expected: 'x' }], testVerdict: { state: 'open', round: 1, sheetRev: 1 }, testRuns: [] });
  const c = card(t, { guest: true, fields: ALL }); assert.ok(!textOf(c).includes(TEXT_BLOCK), 'a guest never reads the blocker text'); assert.match(textOf(c), /Blocked/); assert.ok(!textOf(c).includes('not tested yet') && !/Testing/.test(textOf(c).replace(/Testing, review/, '')), 'no test result');
  assert.equal(walkAll(c, (n) => /\.png/.test(n.title ?? '')).length, 0, 'no picture name');
});
test('JBD-T2 s6 a repo name of 60 characters is written whole; a ticket with no name still shows its key', () => {
  const repo = 'a-repo-with-a-very-long-name-'.padEnd(60, 'x'); assert.equal(repo.length, 60); const c = card(mk({ repo }), { fields: ['repo'] }); assert.ok(textOf(c).includes(repo), 'the whole name in the text'); assert.deepEqual(emptyBoxes(c).map((n) => n.className), []);
  const n = card(mk({ name: null })); assert.equal(byCls(n, 'id')[0].textContent, 'T-0901'); assert.ok(n.getAttribute('aria-label').startsWith('T-0901'));
});
test('JBD-T2 s7 odd words in category and priority: the card is drawn with no type and no priority chip', () => {
  const odd = ['Constructor', '__proto__', 'toString', 7, [], null]; for (const w of odd) { const c = card(mk({ category: w, priority: w }, { taskType: w }), { fields: ['type', 'priority', 'repo'] }); assert.ok(byCls(c, 'id')[0], `${JSON.stringify(w)}: the card is there`); assert.equal(walkAll(c, (n) => n.dataset?.type !== undefined || n.dataset?.level !== undefined).length, 0, `${JSON.stringify(w)}: no type or priority icon`); }
});
test('JBD-T2 s8 a ticket that throws while it is drawn gives a plain card: key, name, the title "Not all details could be drawn", and one console line with the key only', () => {
  const lines = []; const spy = { log: (...a) => lines.push(a.join(' ')), warn: (...a) => lines.push(a.join(' ')), error: (...a) => lines.push(a.join(' ')), info: (...a) => lines.push(a.join(' ')), debug: (...a) => lines.push(a.join(' ')) };
  const { D: D2 } = loadDesk({ document, extra: { console: spy }, scripts: ['panel.js', 'board-card.js'] }); const bad = { ...plainOf(mk({ name: 'Lamp named zz-name' })) }; Object.defineProperty(bad, 'fields', { get() { throw new Error('boom secret-detail'); }, enumerable: true });
  let c; assert.doesNotThrow(() => { c = D2.card(document, bad, { now: NOW, guest: false, column: 'review', agents: new Map(), fields: ALL, branchHover: false, branchNames: () => [] }); }, 'the board draws on');
  assert.ok(hasClass(c, 'card')); assert.equal(byCls(c, 'id')[0].textContent, 'T-0901'); assert.ok(textOf(c).includes('Lamp named zz-name'), 'the name'); assert.equal(c.title, 'Not all details could be drawn'); assert.equal(c.tabIndex, 0);
  assert.equal(lines.length, 1, `one console line: ${JSON.stringify(lines)}`); assert.ok(lines[0].includes('T-0901'), 'with the key'); assert.ok(!/boom|secret|zz-name/.test(lines[0]), 'and nothing else of the ticket');
});

// CRD-T2 [sev:high] Dev Desk T-0324: a Board tile is three lines, the most important first.
// Owner words (2026-12-29, verbatim): "dev desk, board view, and more importantly the card view inside of it. This is too much of text. We need to make
// categories of text, what category each is, and that goes across all of them, and then the details should be very
// well laid out. As of now it's very confusing. The hierarchy in which we follow top to down has to be most important
// to least important. That is not how it is right now. You decide a solution and you implement a solution."
// CRD-T2 s1 exactly three lines, and the parts of line 2 in one order. s2 the summary, model, places, repo, priority and tokens left the tile.
// CRD-T2 s3 the state chip, a pause and whose move it is. s4 the blocker icon, running and auto-move. s5 the branch. s6 the age of the last change.
// CRD-T2 s7 the title is one piece. s8 the real page draws this tile; todo while index.html waits for the hunks of 9.3 (its team is NAV).
// Earlier ask that stays true here (2026-12-22): "major ambigity , there are 18 agnt running in activity but in barod there is only 1 task": running and why it did not move stay on the tile.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG, LONG, NOW, SHAPES, TEXT_BLOCK, all, byClass, cls, first, flatText, iso, landed, mk, need, only, page, panelJs, plain, pub, runPage, walk } from './helpers/crd-fixture.mjs';
import { openStore } from '../src/store.mjs';

const { P, document } = panelJs();
const tile = (t, o = {}) => { need(P, 'tile'); return P.tile(document, plain(t), { now: NOW, guest: false, ...o }); };
const part = (n, c) => byClass(n, c)[0];
const LINE2 = ['cstate', 'cwho', 'cmark', 'crun', 'cauto'];

test('CRD-T2 s1 three lines on every shape; line 2 keeps its order and holds no empty part', () => {
  for (const [name, make] of Object.entries(SHAPES)) {
    const c = tile(make()); const red = byClass(c, 'cauto').some((x) => !cls(x, 'hold')); // 12-29: a red reason has a line of its own, whole (owner 12-22, red lines whole and readable)
    assert.deepEqual(c.children.map((x) => String(x.className)), ['cline c1', 'cline c2', ...(red ? ['cline c2b'] : []), 'cline c3'], name);
    const got = c.children[1].children.map(first); assert.deepEqual(got, LINE2.filter((x) => got.includes(x)), `${name}: the order of line 2`); assert.equal(got[0], 'cstate', `${name}: the state comes first`);
    assert.ok(cls(c, 'card')); assert.equal(c.role ?? c.getAttribute('role'), 'button'); assert.equal(c.tabIndex, 0); assert.equal(c.title, 'Click to open. Hover or press Space for a quick look.');
    for (const x of c.children[1].children) assert.ok(cls(x, 'cmark') || cls(x, 'crun') || x.textContent, `${name}: an empty ${x.className}`);
  }
  const five = tile(SHAPES.five()); assert.deepEqual(five.children[1].children.map(first), LINE2.slice(0, 4), 'the four parts'); assert.deepEqual(five.children[2].children.map(first), ['cauto'], 'and the red reason under them');
  assert.ok(tile(SHAPES.pauseAsked()).children[1].children.some((x) => cls(x, 'cauto') && cls(x, 'hold')), 'a hold by a person stays on line 2');
});
test('CRD-T2 s2 no summary, model, category, feature, repo, priority, ETA, tokens or auto badge on a tile', () => {
  const c = tile(mk({ priority: 'high', tokensSpent: 123456, ownerWords: 'words of the owner', model: 'zz-model', category: 'zz-cat', feature: 'zz-feat', repo: 'zz-repo' }, { summary: 'zz-summary', eta: 'zz-eta', auto: ['name', 'repo', 'feature'] }));
  for (const w of ['zz-summary', 'words of the owner', 'zz-model', 'zz-cat', 'zz-feat', 'zz-repo', 'zz-eta', 'high', '123', 'tokens']) assert.ok(!c.textContent.includes(w), `still on the tile: ${w}`);
  assert.equal(byClass(c, 'abadge').length, 0); assert.equal(byClass(c, 'chip').length, 0);
});
test('CRD-T2 s3 the state in words, a pause in the chip, and whose move is next in one word', () => {
  for (const [status, label] of Object.entries(P.LABEL)) { const s = part(tile(mk({ status })), 'cstate'); assert.equal(s.textContent, label); assert.equal(s.title, label); assert.equal(s.dataset.pause, undefined); }
  assert.equal(only(tile(SHAPES.backlog()), 'cstate').textContent, 'backlog', 'a state with no label is shown as it is');
  const s = part(tile(SHAPES.pauseAsked()), 'cstate'); assert.equal(s.dataset.pause, ''); assert.equal(s.title, 'Building. Pause requested'); assert.equal(s.textContent, 'Building');
  const who = (t) => { const w = part(tile(t), 'cwho'); return w && [w.textContent, w.title, cls(w, 'you')]; };
  assert.deepEqual(who(SHAPES.blockedSolution()), ['You', 'you, say "lamp sent"', true]); assert.deepEqual(who(SHAPES.waitingNoWord()), ['You', 'you', true]);
  assert.deepEqual(who(mk({ status: 'inbox', agent: null })), ['Manager', 'manager', false]); assert.deepEqual(who(SHAPES.running2()), ['Agent', 'builder-1', false]);
  assert.equal(who(mk({ status: 'done' })), undefined); assert.equal(who(mk({ status: 'duplicate' })), undefined);
});
test('CRD-T2 s4 the blocker is an icon with its reason in the title, only on an open ticket; running and auto-move keep their words', () => {
  const c = tile(SHAPES.blockedText()); const m = part(c, 'cmark'); assert.ok(m, 'the blocked mark'); assert.equal(m.dataset.mark, 'blocked'); assert.equal(m.textContent, '', 'an icon, no word'); assert.equal(m.title, `Blocked: ${TEXT_BLOCK}`);
  assert.ok(cls(c, 'blocked')); assert.ok(c.getAttribute('aria-label').includes(`blocked: ${TEXT_BLOCK}`));
  assert.equal(only(tile(SHAPES.blockedSolution()), 'cmark').title, 'Blocked: needs a lamp sample');
  for (const k of ['doneBlocked', 'repeat', 'ownerNeeds', 'question']) { const x = tile(SHAPES[k]()); assert.equal(part(x, 'cmark'), undefined, `${k}: no mark`); assert.ok(!cls(x, 'blocked'), `${k}: no red edge`); }
  assert.ok(cls(tile(SHAPES.waitingNoWord()), 'you'));
  const five = tile(SHAPES.five()); const run = part(five, 'crun'); assert.equal(run.textContent, 'running 12'); assert.deepEqual(run.children.map((x) => [x.className, x.textContent]), [['crw', 'running '], ['crn', '12']]); assert.ok(cls(five, 'running'));
  assert.equal(part(tile(mk({ running: 0 })), 'crun'), undefined); assert.equal(part(tile(mk({ running: undefined })), 'crun'), undefined);
  const auto = part(five, 'cauto'); assert.equal(auto.textContent, 'Proof not recorded'); assert.match(auto.title, /^Proof not recorded, since \S/); assert.ok(!cls(auto, 'hold')); assert.ok(!/Invalid|undefined/.test(auto.title));
  assert.ok(cls(part(tile(SHAPES.pauseAsked()), 'cauto'), 'hold'), 'a hold by a person');
  const am = (status, to, running) => Boolean(part(tile(mk({ status, running }, { autoMove: { to, reason: 'r', at: iso(1), code: 'x' } })), 'cauto'));
  assert.deepEqual([am('building', 'review', 0), am('review', 'waiting_owner', 0), am('inbox', 'ready', 1), am('ready', 'building', 1), am('inbox', 'ready', 0), am('ready', 'review', 1), am('building', 'waiting_owner', 1), am('done', 'waiting_owner', 1)], [true, true, true, true, false, false, false, false]);
});
test('CRD-T2 s4b the names inside the running part never hold the word crun, so a reader by class finds one part', () => {
  for (const x of only(tile(SHAPES.running2()), 'crun').children) assert.ok(!/crun/.test(x.className));
});
test('CRD-T2 s5 the branch: short, full in the title; no branch says nothing; the hover mark only when the page asks for it', () => {
  const b = (t, o) => { const x = part(tile(t, o), 'cbranch'); return x && [x.textContent, x.title, x.dataset.branch]; };
  assert.deepEqual(b(mk()), ['lamp-shelf', 'feature/2026-12-20-lamp-shelf', undefined]); assert.deepEqual(b(mk({ branch: 'work/2026-12-20-a' })), ['a', 'work/2026-12-20-a', undefined]); assert.deepEqual(b(mk({ branch: 'fix/lamp' })), ['fix/lamp', 'fix/lamp', undefined]);
  const no = tile(SHAPES.noBranch()); assert.equal(part(no, 'cbranch'), undefined); assert.ok(!/no branch/i.test(no.textContent));
  assert.deepEqual(b(SHAPES.branchWords()), ['on main, no branch yet', 'on main, no branch yet', undefined]);
  assert.deepEqual(b(SHAPES.branchInFields()), ['only-in-fields', 'work/2026-12-21-only-in-fields', undefined], 'the field when the column is empty'); assert.equal(b(SHAPES.shadow())[1], 'feature/2026-12-20-col-branch', 'the column wins');
  assert.equal(b(mk({ branch: null }, { branch: ['a list'] })), undefined, 'only a text is a branch');
  const names = (v) => v.split(/[\s,]+/).filter((x) => /^feature\//.test(x));
  assert.equal(b(mk(), { branchNames: names })[2], undefined, 'names alone make no mark'); assert.equal(b(mk(), { branchHover: true, branchNames: names })[2], 'feature/2026-12-20-lamp-shelf');
  assert.equal(b(mk({ branch: 'feature/a, feature/b' }), { branchHover: true, branchNames: names })[2], undefined, 'two names: no mark'); assert.equal(b(SHAPES.branchWords(), { branchHover: true, branchNames: names })[2], undefined);
});
test('CRD-T2 s6 the age is that of the last change, not of the ticket', () => {
  const age = (h) => part(tile(mk({ createdAt: iso(2400), updatedAt: iso(h) })), 'cage')?.textContent;
  assert.deepEqual([age(0), age(0.5), age(3), age(49)], ['now', '30 min', '3 h', '2 d']);
  assert.equal(only(tile(mk()), 'cage').title, `Last change ${new Date(iso(3)).toLocaleString()}`); assert.equal(part(tile(mk({ updatedAt: null })), 'cage'), undefined, 'no date, no age');
});
test('CRD-T2 s7 a title of 278 characters is one piece on the tile, whole in the tooltip and in the spoken label', () => {
  assert.equal(LONG.length, 278); const c = tile(SHAPES.longTitle()); const t = byClass(c, 'ctitle'); assert.equal(t.length, 1); assert.equal(t[0].textContent, LONG); assert.equal(t[0].title, LONG); assert.equal(t[0].children.filter((x) => x.tagName).length, 0, 'one text, no second node');
  assert.ok(c.getAttribute('aria-label').startsWith(`T-0901, ${LONG}, Testing, review`)); assert.equal(all(c, (x) => x.textContent === LONG && x.tagName).length, 1);
  const n = tile(mk({ name: null })); assert.equal(n.children.length, 3); assert.equal(n.children[0].textContent, 'T-0901', 'no title: the id alone');
  const say = tile(SHAPES.pauseAsked()).getAttribute('aria-label'); assert.match(say, /^T-0901, .*, Building, pause requested, next: .*, blocked: waits for the pause, 1 running$/);
});
test('CRD-T2 s8 the page draws this tile: three lines, opened by a press, keys and drag still there', async (t) => {
  assert.match(page(), /DeskPanel\.tile\(document, t, \{ guest: isGuest\(\)/); need(P, 'tile');
  const store = openStore(':memory:', CONFIG); const k = store.createTicket({ version: 'V', category: 'C', feature: 'F', name: 'Lamp on the page', ownerWords: 'lamp words', repo: 'lamp-repo' }, 'owner1').key; store.createTicket({ version: 'V', category: 'C', feature: 'F', name: 'Second', repo: 'lamp-repo' }, 'owner1');
  const p = await runPage(t, store, { board: (b) => ({ ...b, tickets: b.tickets.map((x) => (x.key === k ? { ...x, running: 2 } : x)) }) }); const cards = p.cards(); assert.equal(cards.length, 2);
  for (const c of cards) { assert.deepEqual(c.kids.map((x) => x.className), ['cline c1', 'cline c2', 'cline c3']); assert.equal(typeof c.onkeydown, 'function'); assert.equal(c.draggable, true); assert.equal(typeof c.onmouseover, 'function'); }
  const lamp = cards.find((c) => flatText(c).includes(k)); assert.ok(!flatText(lamp).includes('lamp words')); assert.deepEqual(walk(lamp, (n) => cls(n, 'crun')).map((n) => n.textContent), ['running 2'], 'read by class and textContent, as BMV-T16 does');
  await lamp.onclick(); await new Promise((r) => setTimeout(r, 80)); const drawer = walk(p.page.document.body, (n) => cls(n, 'panel'))[0]; assert.ok(cls(drawer, 'open')); assert.match(flatText(drawer), /Lamp on the page/);
});
const raw = pub('index.html');
test('CRD-T2 s8 raw index.html holds the hunks of the card view', { todo: landed(raw) ? false : 'NAV lands H1 to H5 (test/helpers/crd-hunks.mjs)' }, () => { assert.ok(landed(raw), 'H1 to H5 are not all in public/index.html'); });

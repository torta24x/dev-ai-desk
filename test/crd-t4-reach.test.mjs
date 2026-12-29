// CRD-T4 [sev:high] Dev Desk T-0324: less text at first sight, and no text lost: every stored key has a place in the drawer.
// Owner words (2026-12-29, verbatim): "dev desk, board view, and more importantly the card view inside of it. This is too much of text. We need to make
// categories of text, what category each is, and that goes across all of them, and then the details should be very
// well laid out. As of now it's very confusing. The hierarchy in which we follow top to down has to be most important
// to least important. That is not how it is right now. You decide a solution and you implement a solution."
// CRD-T4 s1 every key of the map is on its own node, in its section. s2 a field hidden behind a column of the same name. s3 the sub-keys of blocker and ownerNeeds.
// CRD-T4 s4 a key nobody planned. s5 More: a cut text gives back every character. s6 pictures: asked once, shown or named. s7 an empty field can be filled. s8 markup is text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EVERY, PNGS, SHAPES, all, byClass, byK, cls, drawer, every, field, mk, need, one, press, tick, up } from './helpers/crd-fixture.mjs';

const shown = async (t, o) => { const d = drawer(o); need(d.P, 'CATS'); await d.open(t); await tick(5); return d; };
const reads = (n) => [n.textContent, ...all(n, (x) => x.tagName === 'INPUT' || x.tagName === 'SELECT').map((x) => x.value)].join('\n');
const holds = (n, seen) => (seen instanceof RegExp ? seen.test(reads(n)) : reads(n).includes(String(seen)));
const catOf = (n) => up(n, (x) => x.dataset?.cat)?.dataset.cat ?? null;
const PICTURES = new Set(['screenshots', 'liveShots', 'screenshotFiles', 'shots', 'designShots', 'beforeAfter', 'testVerdict']); // one row for six keys: held by its words in Result; (T-0391) the verdict is read as the head and badge of the Testing block

test('CRD-T4 s1 every key of the map has a node of its own that shows its value, in the section of its category', async () => {
  const t = every(); const live = () => ({ running: t.running, tokensSpent: t.tokensSpent }); const d = await shown(t, { live }); const lost = [];
  // Delta 2026-12-29 (T-0391): grown, nothing loosened: the 3 keys of the test loop are in the map and each is reached under Result
  for (const k of ['expectedSheet', 'testRuns', 'testVerdict']) assert.ok(EVERY.some(([where, key]) => where === 'fields' && key === k), `${k} is in the map`);
  assert.ok(byK(d.sec('result'), 'f.expectedSheet.1').length > 0 && byK(d.sec('result'), 'f.testRuns.1.1').length > 0, 'the line and the row have nodes of their own under Result'); assert.ok(d.sec('result').textContent.includes('Testing successful'), 'the verdict is read under Result');
  for (const [where, key, cat, , seen] of EVERY) {
    if (PICTURES.has(key)) { if (!holds(d.sec('result'), seen)) lost.push(`${key}: not under Result`); continue; }
    const k = where === 'top' ? key : `f.${key}`; const nodes = all(d.el, (n) => n.dataset?.k === k || String(n.dataset?.k ?? '').startsWith(`${k}.`)).filter((n) => holds(n, seen));
    if (!nodes.length) { lost.push(`${k}: no node with data-k="${k}" shows ${seen}`); continue; }
    if (!nodes.some((n) => catOf(n) === cat || (['key', 'name', 'status'].includes(key) && catOf(n) === null))) lost.push(`${k}: under ${catOf(nodes[0])}, not ${cat}`);
  }
  assert.deepEqual(lost, []);
  assert.equal(d.fold('other'), undefined, 'a key with a place of its own is not said again under Other fields');
});
test('CRD-T4 s2 a field with the name of a column: the column in its place, the field under Other fields, never twice', async () => {
  const t = SHAPES.shadow(); const d = await shown(t); const other = d.fold('other'); assert.ok(other, 'Other fields');
  for (const [k, v, col] of [['branch', 'zz-field-branch', 'feature/2026-12-20-col-branch'], ['agent', 'zz-field-agent', 'col-agent'], ['receivedVia', 'zz-field-via', 'col-via']]) {
    const n = byK(other, `f.${k}`); assert.equal(n.length, 1, `f.${k}`); assert.ok(n[0].textContent.includes(v)); assert.equal(byK(d.el, `f.${k}`).length, 1, 'one home'); assert.ok(byK(d.el, k).some((x) => holds(x, col)), `the column ${k}`); }
  assert.equal((await shown(mk({}, { branch: mk().branch }))).fold('other'), undefined, 'an equal value is not said again');
  assert.equal(byK((await shown(SHAPES.branchInFields())).fold('other'), 'f.branch').length, 1, 'an empty column differs');
});
test('CRD-T4 s3 no sub-key of a blocker or of ownerNeeds is dropped, open or closed', async () => {
  const b = (await shown(SHAPES.blockedFix())).cat('needs'); for (const [k, v] of Object.entries({ what: 'needs a lamp sample', solution: 'send one lamp', fix: 'buy a second lamp', zz: 'zz-sub-of-blocker' })) assert.ok(byK(b, `f.blocker.${k}`).some((n) => n.textContent.includes(v)) || (k === 'zz' && b.textContent.includes(v)), `blocker.${k}`);
  const o = (await shown(SHAPES.ownerNeeds())).cat('needs'); for (const v of ['zz-kind', 'zz-sub-of-needs', 'the lamp log']) assert.ok(o.textContent.includes(v), v);
  const done = await shown({ ...SHAPES.blockedFix(), status: 'done' }); assert.ok(!done.cat('needs')); for (const v of ['needs a lamp sample', 'send one lamp', 'buy a second lamp', 'zz-sub-of-blocker']) assert.ok(done.sec('history').textContent.includes(v), `closed: ${v}`);
  const gone = await shown({ ...SHAPES.ownerNeeds(), status: 'done' }); for (const v of ['zz-kind', 'look at the lamp', 'zz-sub-of-needs']) assert.ok(gone.sec('history').textContent.includes(v), `closed: ${v}`);
});
test('CRD-T4 s3b the kind of a blocker is said once, open and closed', async () => {
  const t = mk({}, { blocker: { kind: 'zz-one-kind', what: 'needs a lamp', word: 'lamp sent' } }); const times = (n) => n.textContent.split('zz-one-kind').length - 1;
  assert.equal(times((await shown(t)).sec('needs')), 1); assert.equal(times((await shown({ ...t, status: 'done' })).sec('history')), 1, 'closed');
});
test('CRD-T4 s4 a key written next week is under Other fields, also an object in an object', async () => {
  const d = await shown(SHAPES.unknown()); const o = d.fold('other'); assert.ok(byK(o, 'f.zzTest').some((n) => n.textContent.includes('zz-unknown-text'))); assert.ok(o.textContent.includes('zz-unknown-deep')); assert.ok(up(o, (n) => n.dataset?.cat === 'history'), 'inside History');
  for (const [name, make] of Object.entries(SHAPES)) { const x = await shown(make()); assert.ok(!x.el.textContent.includes('[object Object]'), name); }
});
test('CRD-T4 s5 a text over 200 characters or 3 lines has More, which gives every character; a shorter one has none', async () => {
  const at = async (ownerWords) => { const d = await shown(mk({ ownerWords })); const n = one(d.sec('what'), (x) => x.dataset?.k === 'ownerWords'); assert.ok(n, 'the owner words'); const box = n.parent; return { d, box, more: () => byClass(d.sec('what'), 'more'), clamp: () => byClass(d.sec('what'), 'clamp') }; };
  const long = `${'made-up '.repeat(25)}Z`; assert.equal(long.length, 201); const a = await at(long); assert.equal(a.more().length, 1); assert.equal(a.clamp().length, 1); assert.equal(a.more()[0].tagName, 'BUTTON'); assert.equal(a.more()[0].textContent, 'More'); assert.equal(a.more()[0].getAttribute('aria-expanded'), 'false');
  assert.ok(a.d.sec('what').textContent.includes(long), 'the cut is a style: the whole text is in the page'); await a.d.fire(a.more()[0], 'click'); assert.equal(a.clamp().length, 0, 'no cut any more'); assert.equal(a.more()[0].textContent, 'Less'); assert.equal(a.more()[0].getAttribute('aria-expanded'), 'true'); assert.ok(a.d.sec('what').textContent.includes(long));
  for (const short of ['x'.repeat(200), 'a\nb\nc']) { const b = await at(short); assert.deepEqual([b.more().length, b.clamp().length], [0, 0], JSON.stringify(short.slice(0, 9))); }
  assert.equal((await at('a\nb\nc\nd')).more().length, 1, 'four lines');
});
const route = (n) => n.tagName === 'IMG' && /\/api\/tickets\//.test(String(n.src ?? '')); const probes = (d) => d.calls.filter(([, p]) => /\/shot$/.test(p));
test('CRD-T4 s6 pictures off: names only, and no picture is asked for; the desk is asked once a page', async () => {
  for (const [o, asks] of [[{ on: false }, 1], [{ answers: { 'GET /api/tickets/T-0901/shot': new Error('down'), 'GET /api/tickets/T-0902/shot': new Error('down') } }, 2]]) { // an answer "off" is kept for the page; no answer is asked for again with the next ticket (s6c)
    const d = await shown(SHAPES.pictures(), o); assert.deepEqual(probes(d), [['GET', '/api/tickets/T-0901/shot', null]]); assert.equal(all(d.el, route).length, 0); const r = d.sec('result').textContent; for (const w of ['lamp-01.png', 'lamp-60.png']) assert.ok(r.includes(w), w);
    assert.equal(all(d.el, (n) => n.tagName === 'IMG' && /^data:image/.test(n.src)).length, 1, 'the picture inside the ticket is shown as before');
    await d.open({ ...SHAPES.pictures(), key: 'T-0902' }); await tick(5); assert.equal(probes(d).length, asks, 'an answer holds for the page, not for one ticket'); assert.equal(all(d.el, route).length, 0); }
  assert.equal(probes(await shown(mk())).length, 0, 'a ticket with no picture asks nothing');
});
test('CRD-T4 s6c a question that failed once is asked again with the next ticket, and its pictures show; a redraw asks nothing', async () => {
  let n = 0; const probe = () => { n++; if (n === 1) throw new Error('down'); return { on: true, total: 60 }; }; const d = await shown(SHAPES.pictures(), { answers: { 'GET /api/tickets/T-0901/shot': probe, 'GET /api/tickets/T-0902/shot': probe } });
  assert.equal(all(d.el, route).length, 0); assert.ok(d.sec('result').textContent.includes('lamp-01.png'), 'names meanwhile'); d.p.update({ ...SHAPES.pictures(), name: 'Newer', updatedAt: new Date(Date.parse(SHAPES.pictures().updatedAt) + 60_000).toISOString() }); await tick(5); assert.equal(probes(d).length, 1, 'new data on the same ticket does not ask again');
  await d.open({ ...SHAPES.pictures(), key: 'T-0902' }); await tick(5); assert.equal(probes(d).length, 2, 'the next ticket asks again'); assert.equal(all(d.el, route).length, 60, 'its pictures show'); await d.open({ ...SHAPES.pictures(), key: 'T-0903' }); await tick(5); assert.equal(probes(d).length, 2, 'an answer is kept');
});
test('CRD-T4 s6b pictures on: two open, the rest in a closed fold, and what cannot be shown is said with its full text', async () => {
  const d = await shown(SHAPES.pictures(), { on: true }); const inFold = (n) => up(n, (x) => x.tagName === 'DETAILS' && x.dataset?.cat !== 'history'); const pics = all(d.el, route);
  assert.deepEqual(pics.map((n) => n.src), Array.from({ length: 60 }, (_, i) => `/api/tickets/T-0901/shot?n=${i}`)); assert.deepEqual(pics.filter((n) => !inFold(n)).map((n) => n.alt), ['T-0901 picture 1', 'T-0901 picture 2']);
  assert.ok(pics.every((n) => cls(n, 'shot') && (n.loading ?? n.getAttribute('loading')) === 'lazy')); const folds = all(d.sec('result'), (n) => n.tagName === 'DETAILS'); const sum = (n) => n.children[0].textContent;
  const rest = folds.find((n) => /^All pictures \(\d+\)$/.test(sum(n))); assert.ok(rest, 'the fold All pictures'); assert.ok(!rest.open); assert.ok(pics.slice(2).every((n) => inFold(n) === rest));
  const not = folds.find((n) => /^Not shown \(2\)$/.test(sum(n))); assert.ok(not, `the fold Not shown (2): ${folds.map(sum)}`); assert.ok(!not.open); for (const w of [PNGS[60], 'pictures of/lamp relative.png']) assert.ok(not.textContent.includes(w), w);
  await d.fire(pics[0], 'error'); assert.ok(!all(d.el, route).includes(pics[0]), 'a picture that does not load'); assert.ok(d.sec('result').textContent.includes('lamp-01.png'), 'is its name');
});
test('CRD-T4 s7 an empty field has a + button that saves as every field; a must-have one says "Not set"', async () => {
  const d = await shown(SHAPES.empty()); const add = one(field(d.el, 'agent'), (n) => n.dataset?.role === 'value'); assert.equal(add.textContent, '+ Agent'); assert.ok(up(add, (n) => cls(n, 'addrow')), 'at the end of the section');
  const work = d.sec('work'); assert.ok(work, 'a section of + buttons for an editor'); for (const k of ['repo', 'agent', 'model', 'branch']) assert.equal(field(work, k).dataset.editable, 'yes', k);
  const i = await d.edit('agent', 'builder-3'); await d.fire(i, 'keydown', { key: 'Enter' }); assert.deepEqual(d.calls.at(-1), ['PATCH', '/api/tickets/T-0901', { agent: 'builder-3' }]);
  for (const k of ['version', 'category', 'feature']) assert.equal(field(d.sec('what'), k).textContent, 'Not set', k);
  const none = await shown(SHAPES.empty(), { owner: false }); assert.equal(field(none.el, 'pr'), undefined, 'an owner field that is empty is not shown to others'); const set = await shown(mk({ finalBranch: 'dev' }), { owner: false }); assert.equal(field(set.el, 'finalBranch').dataset.editable, 'no'); assert.equal(one(field(set.el, 'finalBranch'), (n) => n.dataset?.role === 'value').title, 'Only an owner records this');
});
test('CRD-T4 s7b a ticket with no asks shows "+ Ask" and no box; a press opens the box with the focus in it, and the words typed there stay', async () => {
  const later = (o) => ({ ...mk({ name: 'Newer name', ...o }), updatedAt: new Date(Date.parse(mk().updatedAt) + 60_000).toISOString() }); const d = await shown(mk()); const box = () => one(d.el, (n) => n.dataset?.part === 'new-item'); const plus = () => one(d.sec('what'), (n) => n.tagName === 'BUTTON' && n.textContent === '+ Ask');
  assert.equal(box(), undefined, 'no box before a press'); assert.ok(plus(), 'the button + Ask'); await press(d.fire, plus()); await tick(5); assert.ok(box(), 'the box'); assert.equal(d.document.focused, box(), 'the focus is in it'); assert.equal(plus(), undefined, 'the button gave way to the box');
  box().value = 'half an as'; await d.fire(box(), 'input'); d.p.update(later()); await tick(5); assert.equal(box()?.value, 'half an as', 'after a refresh'); const i = await d.edit('agent', 'builder-7'); await d.fire(i, 'keydown', { key: 'Enter' }); await tick(5); assert.equal(box()?.value, 'half an as', 'after another field is saved');
  await d.fire(one(d.sec('what'), (n) => n.tagName === 'BUTTON' && n.textContent === 'Add ask'), 'click'); await tick(10); assert.equal(d.calls.at(-1)[2].fields.asks.at(-1).item, 'half an as');
  const v = await shown(mk(), { readOnly: true, guest: true, owner: false }); assert.equal(all(v.el, (n) => n.textContent === '+ Ask').length, 0, 'a view user adds nothing'); assert.equal(one(v.el, (n) => n.dataset?.part === 'new-item'), undefined); assert.ok(one((await shown(SHAPES.ownerAsk())).el, (n) => n.dataset?.part === 'new-item'), 'a ticket with asks has the box as before');
});
test('CRD-T4 s8 markup stays text, and only an address on http or https is a link', async () => {
  const evil = '<img src=x onerror=alert(1)>'; const d = await shown(mk({ name: evil, ownerWords: evil }, { whatIDid: evil, url: 'javascript:alert(1)', tryLink: 'https://lamp.example/a', artifact: 'http://lamp.example/b', zzTest: evil, blocker: evil }));
  assert.equal(all(d.el, (n) => n.tagName === 'IMG').length, 0); assert.equal(all(d.el, (n) => 'innerHTML' in n || 'outerHTML' in n).length, 0, 'no markup is written'); assert.ok(d.el.textContent.split(evil).length > 4);
  const a = all(d.el, (n) => n.tagName === 'A'); assert.deepEqual(a.map((n) => n.href).sort(), ['http://lamp.example/b', 'https://lamp.example/a']); for (const n of a) assert.deepEqual([n.target, /noopener/.test(n.rel)], ['_blank', true]); assert.ok(d.el.textContent.includes('javascript:alert(1)'));
});
test('CRD-T4 s8b pressing "asks wait on you" and every + never throws on a page without scrollIntoView', async () => { const d = await shown(SHAPES.ownerAsk()); await press(d.fire, one(d.sec('needs'), (n) => n.tagName === 'BUTTON' && /on you$/.test(n.textContent))); assert.ok(d.isOpen()); });

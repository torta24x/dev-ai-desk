// DFM-T4 [sev:mid] Dev Desk T-0251 (and T-0252): what the box drawer draws and says (public/docs-box.js, public/docs-box.css).
// Owner words (2026-12-24, verbatim): "even improvis ethe doc with better view to undersntad relation better use AC ERP uml diagram stup"
// DFM-T4 s1 the T-0252 contract alone: boxes, rows, marks, lines, one child of the host, destroy. s2 names are text, clipped text has its whole words in a title.
// DFM-T4 s3 the extra keys of a box, a row, a line and a frame. s4 clicks, double clicks, right clicks and keys, with the row. s5 one tab stop for a box.
// DFM-T4 s6 update(): no box made again, one changed box made alone, the focus stays. s7 picked, two rings, the rest and the badges; hops null fades nothing.
// DFM-T4 s8 dim, and a search hit: ring one with nothing picked. s9 lines: at rest, at the picked box, over 80 lines, width, tone, hover and focus after 120 ms.
// Delta 2026-12-25 (T-0251): note, labels and match are cut, both ways is 3 px at most, other lines step back to .06 or go (check of the plan, section 3).
// DFM-T4 s10 five looks of a line differ without colour. s11 colours out of the css: 360 hues in 3 themes. s12 the css: tokens, no motion, reduced motion.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { data, every, labelBox, pathPoints, text } from './doc-geo.mjs';
import { box, draw, edge, placed, row, rowsOf } from './fixtures/docs/box.mjs';
import { contrast, makeSheets, pageSheets, sheetText } from './fixtures/docs/css.mjs';

const SHEETS = pageSheets(); const css = () => makeSheets(SHEETS);
const mark = { code: 'gone', text: 'file is gone' }; const whole = (n) => n.title || n.getAttribute('title') || '';
const titled = (n, words) => { for (let x = n; x?.tagName; x = x.parentNode) if (whole(x).includes(words)) return true; return false; };
const three = () => [box('a', 10, 20, 90, { rows: rowsOf(3) }), box('b', 400, 20, 33), box('c', 800, 20, 33)];
const near = (got, want, what) => assert.ok(Math.abs(got - want) < 0.011, `${what}: ${got}, not ${want}`);

test('DFM-T4 s1 the contract of T-0252, with no extra key', () => {
  const p = draw(placed([box('a', 10, 20, 109, { mark, rows: [row('r0'), row('r1', { mark: { code: 'nolog', text: 'no log' } }), row('r2')] }), box('b', 400, 20, 33)], [edge('a', 'b', { fromRow: 'r1', label: 'red', back: true, mark }), edge('a', 'b')]));
  assert.equal(p.host.children.length, 1); const boxes = every(p.host).filter((n) => data(n, 'testid') === 'uml-box'); assert.deepEqual(boxes.map((n) => [data(n, 'id'), n.tagName, data(n, 'mark') || null]), [['a', 'DIV', 'gone'], ['b', 'DIV', null]]); assert.equal(p.box('a'), boxes[0]); assert.equal(p.made.box('nobody'), null);
  const [head] = p.all('uml-head', boxes[0]); assert.equal(head.tagName, 'BUTTON'); assert.match(text(head), /Title a/); assert.doesNotMatch(text(head), /file is gone/, 'the mark of a box is in the foot, not in the title row');
  assert.deepEqual(p.all('uml-row', boxes[0]).map((r) => [data(r, 'row'), data(r, 'mark') || null]), [['r0', null], ['r1', 'nolog'], ['r2', null]]); assert.deepEqual(p.all('uml-mark', boxes[0]).map(text), ['no log', 'file is gone']);
  const [g, plain] = every(p.host).filter((n) => n.classList.contains('uml-edge')); assert.equal(g.tagName.toLowerCase(), 'g'); assert.deepEqual([data(g, 'back'), data(g, 'mark'), data(plain, 'back'), data(plain, 'mark') || null], ['true', 'gone', 'false', null]); assert.equal(p.paths(g, 'uml-line').length, 1); assert.ok(p.paths(g, 'uml-tip').length >= 1); assert.ok(p.paths(g, 'uml-line')[0] !== p.paths(g, 'uml-tip')[0], 'line and head are two paths');
  const title = every(g).find((n) => n.tagName.toLowerCase() === 'title'); assert.ok(title, 'a line says what it is'); for (const w of ['Title a', 'Title b']) assert.ok(text(title).includes(w), text(title));
});
test('DFM-T4 s1 no badge for an empty sigil; destroy takes away its own child only', () => {
  const p = draw(placed(three()), { sigilOf: (x) => (x.id === 'a' ? 'SK' : '') }); assert.deepEqual(p.all('uml-sigil').map(text), ['SK']); const mine = p.document.createElement('p'); p.host.append(mine); p.made.destroy(); assert.deepEqual([...p.host.children], [mine]);
});
test('DFM-T4 s1 rows over maxRows become one "n more"', () => {
  const p = draw(placed([box('a', 10, 20, 109, { rows: rowsOf(8) }), box('b', 400, 20, 90, { rows: rowsOf(2), more: 4 }), box('c', 800, 20, 109, { rows: rowsOf(5), more: 10 })]), { maxRows: 3 });
  assert.deepEqual(['a', 'b', 'c'].map((id) => { const r = p.all('uml-row', p.box(id)); return [r.length, text(r.at(-1))]; }), [[4, '5 more'], [3, '4 more'], [4, '12 more']]);
});

test('DFM-T4 s2 names stay text and clipped words stand whole in a title', () => {
  const bad = '<img src=x onerror=alert(1)>', long = `${'long name '.repeat(12)}end`; const p = draw(placed([box('a', 10, 20, 90, { title: bad, foot: bad, mark: { code: 'x', text: bad }, rows: [row('r0', { text: bad, end: bad, mark: { code: 'x', text: bad } }), row('r1', { text: long })] }), box('b', 400, 20, 33, { title: long })], [edge('a', 'b', { label: bad, kind: bad })], { frames: [{ id: 'f', title: bad, count: 2, x: 0, y: 0, w: 700, h: 300 }] }), { sigilOf: () => bad.slice(0, 2), hops: { one: new Set(['b']), two: new Set(), badges: new Map([['b', bad]]) }, picked: 'a' });
  assert.deepEqual([...new Set(every(p.host).map((n) => n.tagName.toLowerCase()))].filter((t) => !['div', 'span', 'button', 'svg', 'g', 'path', 'text', 'title'].includes(t)), []); assert.ok(text(p.all('uml-head', p.box('a'))[0]).includes(bad)); assert.ok(!/undefined|null|NaN|\[object/.test(text(p.host)));
  const sheet = css(); for (const [id, k, words] of [['a', 'uml-text', long], ['b', 'uml-title', long]]) { const n = p.all(k, p.box(id)).at(-1); assert.ok(titled(n, words), `${k} has its whole words in a title`); assert.equal(sheet.get(n, 'text-overflow'), 'ellipsis', k); assert.match(sheet.get(n, 'overflow') ?? '', /hidden|clip/, k); }
});
test('DFM-T4 s2 the file sets text only', () => { const js = sheetText('docs-box.js').replace(/^\s*\/\/.*$/gm, ''); assert.ok(js, 'public/docs-box.js is there'); assert.doesNotMatch(js, /innerHTML|outerHTML|insertAdjacentHTML|createContextualFragment|DOMParser|\beval\(|console\./); assert.doesNotMatch(js, /['"`](memory|skill|planned|elsewhere|wired|unproven|nolog|gone)['"`]/, 'no word of either ticket'); });

test('DFM-T4 s3 the extra keys of boxes, rows and frames', () => {
  const p = draw(placed([box('a', 10, 20, 109, { type: 'file', foot: '214 lines, 12 in', mark, rows: [row('r0', { level: 2 }), row('r1', { level: 3, end: '3 links', on: true, mark }), row('r2', { level: 2 })] }), box('b', 400, 20, 51, { type: 'lost', foot: '3 files' })], [], { frames: [{ id: 'home', title: 'Rules home', count: 16, x: 0, y: 0, w: 700, h: 300 }] })); const a = p.box('a'), sheet = css();
  assert.deepEqual([data(a, 'type'), data(p.box('b'), 'type')], ['file', 'lost']); assert.equal(text(p.all('uml-foot', p.box('b'))[0]), '3 files'); assert.equal(text(p.all('uml-end', a)[0]), '3 links'); assert.ok(titled(p.all('uml-end', a)[0], '3 links'));
  const line = every(a).filter((n) => /214 lines/.test(text(n)) && /file is gone/.test(text(n))).at(-1); assert.ok(line && line !== a, 'mark and foot stand in one foot line'); assert.ok(text(line).indexOf('file is gone') < text(line).indexOf('214 lines'), 'the mark first');
  const frame = p.all('uml-frame')[0]; assert.equal(data(frame, 'id'), 'home'); assert.match(text(frame), /Rules home/); assert.match(text(frame), /16/); assert.ok(every(p.host).indexOf(frame) < every(p.host).indexOf(a), 'the frame lies behind its boxes');
  const [, r1, r2] = p.all('uml-row', a); const left = (r) => [r, p.all('uml-text', r)[0]].reduce((s, n) => s + ['padding-left', 'margin-left'].reduce((q, k) => { const own = sheet.raw(n, k); const all = sheet.raw(n, k.split('-')[0])?.split(/\s+/) ?? []; return q + parseFloat(own ?? all[3] ?? all[1] ?? all[0] ?? 0); }, 0), 0); near(left(r1) - left(r2), 12, 'level 3 stands further in');
  const tracks = (sheet.get(r1, 'grid-template-columns') ?? '').replace(/\s*,\s*/g, ',').split(' '); assert.deepEqual(tracks, ['auto', 'minmax(0,1fr)', 'auto']); const words = p.all('uml-text', r1)[0]; assert.equal(Number(sheet.get(words, 'grid-column') ?? [...r1.children].indexOf(words) + 1), 2, 'the row text stands in the track that gives way'); assert.equal(sheet.get(p.all('uml-end', a)[0], 'max-width'), '92px');
  const weight = (r) => { const n = p.all('uml-text', r)[0]; return `${sheet.get(n, 'font-weight')} ${sheet.get(n, 'color')}`; }; assert.notEqual(weight(r1), weight(r2), 'a row that carries a link has strong text');
  for (const m of p.all('uml-mark', a)) { assert.notEqual(sheet.get(m, 'text-overflow'), 'ellipsis', 'a mark is never clipped'); assert.doesNotMatch(sheet.get(m, 'overflow') ?? '', /hidden|clip/); }
});
test('DFM-T4 s3 the extra keys of a line', () => {
  const p = draw(placed(three(), [edge('a', 'b', { kind: 'import', n: 2, both: true, fromRow: 'r1' }), edge('a', 'c', { kind: 'path', n: 100, both: true }), edge('b', 'c', { kind: 'link', n: 7 })])); const [g, big, one] = [p.group('a', 'b'), p.group('a', 'c'), p.group('b', 'c')], sheet = css();
  assert.deepEqual([data(g, 'kind'), data(g, 'n'), data(g, 'from-row'), data(g, 'to-row') || null], ['import', '2', 'r1', null]); const t = text(every(g).find((n) => n.tagName.toLowerCase() === 'title')); for (const w of ['Title a', 'Title b', 'import', '2']) assert.ok(t.includes(w), `${w} in "${t}"`);
  const width = (x) => parseFloat(sheet.get(p.paths(x, 'uml-line')[0], 'stroke-width')); near(width(g), 2.685, 'both ways, 2 links: 1.1 + log2(3)'); near(width(big), 3, 'never over 3'); near(width(one), 1.15, 'one way, whatever the count');
  const tips = (x) => p.paths(x, 'uml-tip').flatMap((n) => pathPoints(n.getAttribute('d'))); const at = (pts, [x, y]) => pts.some((q) => Math.hypot(q[0] - x, q[1] - y) < 0.6); assert.ok(at(tips(g), [230, 80.5]) && at(tips(g), [400, 36.5]), 'a head at each end'); assert.ok(!at(tips(one), [620, 36]), 'one way: one head'); assert.ok(at(tips(one), [800, 36.5]));
});

test('DFM-T4 s3 the keys that were cut do nothing', () => {
  const p = draw(placed([box('a', 10, 20, 33, { note: 'zz note' }), box('b', 400, 20, 33)], [edge('a', 'b', { label: 'go' })]), { labels: 'picked', match: new Set(['b']) }); const sheet = css(); assert.doesNotMatch(text(p.host), /zz note/); assert.match(text(p.group('a', 'b')), /go/); assert.equal(sheet.seen(p.box('a'), p.host), 1);
});

const lastCall = (p) => { const c = p.calls.splice(0); assert.equal(c.length, 1, `one call, not ${c.map((x) => x[0])}`); return c[0]; };
test('DFM-T4 s4 a click, a double click and a right click are heard on the whole box and give the row', async () => {
  const p = draw(placed([box('a', 10, 20, 109, { mark, rows: rowsOf(4) })]), { maxRows: 3 }); const a = p.box('a'), [r0, r1, , more] = p.all('uml-row', a); const inside = every(r1).at(-1) ?? r1;
  for (const [type, name] of [['click', 'pick'], ['dblclick', 'open']]) for (const [on, want] of [[p.all('uml-head', a)[0], null], [r0, 'r0'], [inside, 'r1'], [more, null], [a, null], [p.all('uml-mark', a)[0], null]]) { const ev = await p.document.fire(on, type, { button: 0, detail: 1 }); const [k, id, rowId, given] = lastCall(p); assert.deepEqual([k, id, rowId ?? null], [name, 'a', want]); assert.equal(given, ev, 'the event comes last'); }
  const ev = await p.document.fire(inside, 'contextmenu', { button: 2, clientX: 31, clientY: 47 }); const [k, id, x, y, rowId, given] = lastCall(p); assert.deepEqual([k, id, x, y, rowId], ['menu', 'a', 31, 47, 'r1']); assert.equal(given, ev); assert.equal(ev.defaultPrevented, true, 'the menu of the browser stays away');
});
test('DFM-T4 s4 the menu key and Shift F10 open the menu at the box, other keys do nothing', async () => {
  const p = draw(placed(three())); const [head] = p.all('uml-head', p.box('b')); p.box('b').getBoundingClientRect = head.getBoundingClientRect = () => ({ left: 400, top: 100, right: 620, bottom: 133, width: 220, height: 33 });
  for (const init of [{ key: 'ContextMenu' }, { key: 'F10', shiftKey: true }]) { const ev = await p.document.fire(head, 'keydown', init); const [k, id, x, y, rowId] = lastCall(p); assert.deepEqual([k, id, rowId ?? null], ['menu', 'b', null]); assert.ok(x >= 400 && x <= 620 && y >= 100 && y <= 141, `at the box: ${x} ${y}`); assert.equal(ev.defaultPrevented, true); }
  for (const init of [{ key: 'F10' }, { key: 'a' }, { key: 'Tab' }, { key: 'Enter' }, { key: 'Escape' }]) { const ev = await p.document.fire(head, 'keydown', init); assert.equal(p.calls.length, 0, init.key); assert.equal(ev.defaultPrevented, false, `${init.key} goes on: Enter is the click of the button`); }
  await p.document.fire(head, 'click', { detail: 0 }); assert.equal(lastCall(p).at(-1).detail, 0, 'the page can tell Enter from a click');
});
test('DFM-T4 s5 one tab stop for each box; lines take no pointer', () => {
  const p = draw(placed([box('a', 10, 20, 109, { mark, foot: 'x', rows: rowsOf(8) }), box('b', 400, 20, 33)], [edge('a', 'b', { label: 'go' })]), { maxRows: 3 }); const stops = (root) => every(root).filter((n) => /^(button|a|input|select)$/i.test(n.tagName) || (n.getAttribute('tabindex') !== null && Number(n.getAttribute('tabindex')) >= 0) || (typeof n.tabIndex === 'number' && n.tabIndex >= 0));
  assert.deepEqual(stops(p.host).map((n) => n.classList.contains('uml-head') || data(n, 'testid') === 'uml-head'), [true, true]); assert.equal(p.all('uml-head')[0].getAttribute('tabindex') === '-1', false); let n = p.paths(p.group('a', 'b'), 'uml-line')[0]; assert.equal(css().get(n, 'pointer-events'), 'none');
});

test('DFM-T4 s6 update() makes no box again and draws the lines new', () => {
  const edges = [edge('a', 'b'), edge('b', 'c')]; const p = draw(placed(three(), edges)); const was = ['a', 'b', 'c'].map(p.box), inner = every(was[0]).filter((n) => n.tagName !== '#TEXT'); p.all('uml-head', was[1])[0].focus();
  p.redraw(placed(three(), [...edges, edge('a', 'c')]), { picked: 'a', hops: { one: new Set(['b']), two: new Set(['c']), badges: new Map() } }); assert.ok(['a', 'b', 'c'].every((id, i) => p.box(id) === was[i])); const now = every(was[0]); assert.ok(inner.every((n) => now.includes(n)), 'not one part of the box is made again'); assert.equal(p.document.activeElement, p.all('uml-head', was[1])[0]);
  assert.equal(every(p.host).filter((n) => n.classList.contains('uml-edge')).length, 3); p.redraw(placed(three(), [])); assert.equal(every(p.host).filter((n) => n.classList.contains('uml-edge')).length, 0); assert.ok(['a', 'b', 'c'].every((id) => !data(p.box(id), 'hop') && !data(p.box(id), 'picked')), 'the rings go again'); assert.equal(p.host.children.length, 1);
});
test('DFM-T4 s6 a changed box is made alone and keeps the focus; a box can go, come and move', () => {
  const p = draw(placed(three())); const [a, b, c] = ['a', 'b', 'c'].map(p.box); p.all('uml-head', a)[0].focus(); const next = three(); next[0].rows[1] = row('r1', { text: 'Changed row', mark }); next[2].x = 830; p.redraw(placed(next));
  assert.match(text(p.box('a')), /Changed row/); assert.match(text(p.box('a')), /file is gone/); assert.equal(p.box('b'), b); assert.equal(p.document.activeElement, p.all('uml-head', p.box('a'))[0], 'the focus is on the new head'); assert.equal(parseFloat(p.box('c').style.left || p.box('c').style.getPropertyValue('left')), 830); void c;
  p.redraw(placed([next[0], box('d', 400, 200, 33)])); assert.equal(p.made.box('b'), null); assert.ok(p.box('d')); assert.deepEqual(every(p.host).filter((n) => data(n, 'testid') === 'uml-box').map((n) => data(n, 'id')).sort(), ['a', 'd']);
});
test('DFM-T4 s6 events after update() reach the newest callbacks, once', async () => { const p = draw(placed(three())); const late = []; p.redraw(placed(three()), { onPick: (...a) => late.push(a) }); await p.document.fire(p.all('uml-head', p.box('a'))[0], 'click', { detail: 1 }); assert.equal(p.calls.length, 0); assert.deepEqual(late.map((a) => a.slice(0, 2)), [['a', null]]); });

const five = () => ['me', 'near1', 'near2', 'far', 'rest'].map((id, i) => box(id, 10 + 250 * i, 20, 33)); const web = () => [edge('me', 'near1'), edge('near2', 'me'), edge('near1', 'far'), edge('far', 'rest')];
const ring = (sheet, el) => ['box-shadow', 'outline', 'outline-color', 'border', 'border-color'].map((k) => sheet.raw(el, k)).join(' | ');
const lineOf = (p, sheet, from, to) => { const n = p.paths(p.group(from, to), 'uml-line')[0]; return [Number(sheet.seen(n, p.host).toFixed(3)), parseFloat(sheet.get(n, 'stroke-width')), sheet.get(n, 'stroke')]; };
test('DFM-T4 s7 a picked box, two rings and the rest', () => {
  const hops = { one: new Set(['near1', 'near2']), two: new Set(['far']), badges: new Map([['far', '12 at 2 hops'], ['near1', '3 linked']]) }; const p = draw(placed(five(), web()), { picked: 'me', hops }); const sheet = css();
  assert.ok(data(p.box('me'), 'picked')); assert.deepEqual(['near1', 'near2', 'far', 'rest'].map((id) => data(p.box(id), 'hop')), ['one', 'one', 'two', 'rest']); assert.ok(!data(p.box('near1'), 'picked'));
  assert.deepEqual(['me', 'near1', 'near2', 'far', 'rest'].map((id) => Number(sheet.seen(p.all('uml-title', p.box(id))[0], p.host).toFixed(3))), [1, 1, 1, 0.2, 0.1]); const good = sheet.custom(p.box('me'), '--status-good'), brand = sheet.custom(p.box('me'), '--brand'); assert.ok(ring(sheet, p.box('me')).includes(brand), 'picked: a ring in the brand colour'); assert.match(ring(sheet, p.box('me')), /\b2px/); assert.ok(ring(sheet, p.box('near1')).includes(good), 'ring one: the good colour'); assert.ok(!ring(sheet, p.box('far')).includes(good));
  assert.deepEqual(p.all('uml-badge').map(text).sort(), ['12 at 2 hops', '3 linked']); assert.ok(p.all('uml-badge', p.box('far')).length === 1, 'the badge belongs to its box');
  assert.deepEqual(lineOf(p, sheet, 'me', 'near1'), [0.95, 2.2, good]); assert.deepEqual(lineOf(p, sheet, 'near2', 'me'), [0.95, 2.2, good]); for (const [a, b] of [['near1', 'far'], ['far', 'rest']]) assert.equal(lineOf(p, sheet, a, b)[0], 0.06, `${a} > ${b}`); assert.equal(lineOf(p, sheet, 'far', 'rest')[0], 0.06);
});
test('DFM-T4 s7 with hops null a pick lifts its own lines and nothing else fades', () => {
  const p = draw(placed(five(), web()), { picked: 'me', hops: null }); const sheet = css(); assert.deepEqual(five().map((b) => sheet.seen(p.all('uml-title', p.box(b.id))[0], p.host)), [1, 1, 1, 1, 1]); assert.equal(lineOf(p, sheet, 'me', 'near1')[0], 0.95); assert.equal(lineOf(p, sheet, 'near1', 'far')[0], 0.55); assert.equal(lineOf(p, sheet, 'far', 'rest')[0], 0.55); assert.ok(five().every((b) => !data(p.box(b.id), 'hop')));
});
test('DFM-T4 s7 with a pick and rings the other lines stand back up to 80 lines, over 80 they are not drawn', () => {
  const many = (n) => placed(five(), [...web(), ...Array.from({ length: n - 4 }, () => edge('far', 'rest'))]); const others = (p, sheet) => every(p.host).filter((n) => n.classList.contains('uml-edge') && data(n, 'from') === 'far').map((g) => p.paths(g, 'uml-line')[0]).filter((n) => { for (let x = n; x !== p.host; x = x.parentNode) if (sheet.get(x, 'display') === 'none') return false; return sheet.seen(n, p.host) > 0; });
  const hops = { one: new Set(['near1', 'near2']), two: new Set(['far']), badges: new Map() }; const p = draw(many(80), { picked: 'me', hops }); const sheet = css(); assert.equal(others(p, sheet).length, 77); assert.equal(Number(sheet.seen(others(p, sheet)[0], p.host).toFixed(3)), 0.06);
  p.redraw(many(81), { picked: 'me', hops }); assert.equal(others(p, css()).length, 0); assert.equal(lineOf(p, css(), 'me', 'near1')[0], 0.95, 'its own lines stay'); p.redraw(many(81)); assert.equal(others(p, css()).length, 78, 'all come back when the pick goes'); p.redraw(many(81), { picked: 'me' }); assert.equal(others(p, css()).length, 78, 'with no rings (T-0252) nothing goes');
});
test('DFM-T4 s7 a line with keep has the colour of its kind when it is lifted; a bare frame is only its words', () => {
  const p = draw(placed(five(), web().map((e, i) => (i ? e : { ...e, keep: true })), { frames: [{ id: 'in', title: 'In', count: '32', bare: true, x: 0, y: 0, w: 226, h: 28 }, { id: 'home', title: 'Home', count: 2, x: 0, y: 40, w: 226, h: 90 }] }), { picked: 'me', lookOf: () => ({ tone: 'violet', dash: null, head: 'open' }) }); const sheet = css(); const v = (k) => sheet.custom(p.box('me'), k); const [e, o] = web();
  assert.deepEqual(lineOf(p, sheet, e.from, e.to), [0.95, 2.2, v('--violet')]); assert.deepEqual(lineOf(p, sheet, o.from, o.to), [0.95, 2.2, v('--status-good')]);
  const [bare, full] = p.all('uml-frame'); assert.match(text(bare), /In\s*32/); assert.match(String(sheet.get(bare, 'border-top-color') ?? sheet.get(bare, 'border-color')), /transparent/); assert.doesNotMatch(String(sheet.get(full, 'border-top-color') ?? sheet.get(full, 'border-color')), /transparent/);
});
test('DFM-T4 s8 dim fades to .2; a search hit is ring one with nothing picked, in the brand colour', () => {
  const p = draw(placed(five()), { dim: new Set(['far']) }); let sheet = css(); assert.deepEqual(five().map((b) => Number(sheet.seen(p.all('uml-title', p.box(b.id))[0], p.host).toFixed(3))), [1, 1, 1, 0.2, 1]);
  p.redraw(placed(five()), { hops: { one: new Set(['me', 'rest']), two: new Set(), badges: new Map() } }); sheet = css(); const brand = sheet.custom(p.box('me'), '--brand'), good = sheet.custom(p.box('me'), '--status-good'); assert.deepEqual(['me', 'near1', 'far', 'rest'].map((id) => ring(sheet, p.box(id)).includes(brand)), [true, false, false, true]); assert.ok(!ring(sheet, p.box('me')).includes(good)); assert.equal(sheet.seen(p.box('me'), p.host), 1);
});

test('DFM-T4 s9 lines at rest: tone, width, label', () => {
  const p = draw(placed(three(), [edge('a', 'b', { label: 'green' }), edge('b', 'c', { back: true, label: 'red', points: [[620, 40], [700, 40], [700, 300], [800, 300]], labelAt: [700, 170] })])); const sheet = css(); const v = (k) => sheet.custom(p.box('a'), k); assert.deepEqual(lineOf(p, sheet, 'a', 'b'), [0.55, 1.15, v('--text-muted')]); assert.equal(lineOf(p, sheet, 'b', 'c')[2], v('--status-warn'));
  for (const [a, b] of [['a', 'b'], ['b', 'c']]) assert.equal(sheet.get(p.paths(p.group(a, b), 'uml-tip')[0], 'stroke'), lineOf(p, sheet, a, b)[2], 'the head has the tone of its line');
  const label = (a, b) => every(p.group(a, b)).find((n) => n.tagName.toLowerCase() === 'text'); assert.equal(text(label('a', 'b')), 'green'); const t = label('b', 'c'); assert.equal(text(t), 'red'); const as = (k) => sheet.get(t, k); assert.equal(parseFloat(as('font-size')), 11); assert.equal(as('stroke'), v('--bg'), 'a halo in the ground colour'); assert.match(as('paint-order') ?? '', /^stroke/);
  t.setAttribute('text-anchor', as('text-anchor') ?? 'start'); t.setAttribute('dominant-baseline', as('dominant-baseline') ?? 'auto'); const at = labelBox(t, []); assert.ok(Math.abs(at.x + at.w / 2 - 700) < 3 && Math.abs(at.y + at.h / 2 - 170) < 3, `labelAt is the middle of the label: ${JSON.stringify(at)}`);
});
const OVER = { relatedTarget: null, pointerType: 'mouse' }; const IN = ['pointerover', 'mouseover', 'pointerenter', 'mouseenter'], OUT = ['pointerout', 'mouseout', 'pointerleave', 'mouseleave'];
// A clock that stands still until it is told to go. These tests await nothing, so only the timers of the drawer are on it.
function clock(t) {
  const real = [globalThis.setTimeout, globalThis.clearTimeout], due = new Map(); let now = 0, n = 0; t.after(() => { [globalThis.setTimeout, globalThis.clearTimeout] = real; });
  globalThis.setTimeout = (fn, ms = 0) => { due.set(++n, { fn, at: now + ms }); return n; }; globalThis.clearTimeout = (id) => { due.delete(id); };
  return { due, go(ms) { now += ms; for (const [id, x] of [...due]) if (x.at <= now) { due.delete(id); x.fn(); } } };
}
test('DFM-T4 s9 with nothing picked, the pointer or the focus on a box lights its lines after 120 ms', (t) => {
  const time = clock(t); const p = draw(placed(five(), web())); const o = (a, b) => lineOf(p, css(), a, b)[0]; const el = p.box('me'), [head] = p.all('uml-head', el);
  for (const [name, inn, out, on] of [['pointer', IN, OUT, el], ['focus', ['focusin', 'focus'], ['focusout', 'blur'], head]]) {
    for (const e of inn) p.document.fire(on, e, OVER); time.go(119); assert.equal(o('me', 'near1'), 0.55, `${name}: not before 120 ms`); time.go(1);
    const sheet = css(); assert.deepEqual([['me', 'near1'], ['near2', 'me'], ['near1', 'far'], ['far', 'rest']].map(([a, b]) => o(a, b)), [0.95, 0.95, 0.06, 0.06], name); assert.deepEqual(five().map((b) => sheet.seen(p.box(b.id), p.host)), [1, 1, 1, 1, 1], `${name}: no box is dimmed`);
    const rings = ['near1', 'near2', 'far', 'rest'].map((id) => ring(sheet, p.box(id))); assert.equal(rings[0], rings[1]); assert.equal(rings[2], rings[3]); assert.notEqual(rings[0], rings[2], `${name}: a ring on the linked boxes`);
    for (const e of out) p.document.fire(on, e, OVER); assert.equal(o('me', 'near1'), 0.55, `${name} gone`); assert.equal(o('far', 'rest'), 0.55); assert.equal(ring(css(), p.box('near1')), rings[2], 'the ring goes too');
  }
});
test('DFM-T4 s9 a pointer that only passes lights nothing, a pick wins over it, and destroy leaves no timer', (t) => {
  const time = clock(t); const p = draw(placed(five(), web())); const o = (a, b) => lineOf(p, css(), a, b)[0]; const fire = (types) => { for (const e of types) p.document.fire(p.box('me'), e, OVER); };
  fire(IN); time.go(100); fire(OUT); time.go(500); assert.equal(o('me', 'near1'), 0.55, 'it only passed'); p.redraw(placed(five(), web()), { picked: 'far' }); fire(IN); time.go(500); assert.equal(o('me', 'near1'), 0.55, 'a pick wins'); assert.equal(o('near1', 'far'), 0.95); fire(OUT);
  p.redraw(placed(five(), web())); fire(IN); assert.equal(time.due.size, 1, 'it waits'); p.made.destroy(); assert.equal(time.due.size, 0, 'no timer is left after destroy()'); assert.equal(p.host.children.length, 0);
});

const LOOKS = { import: { tone: 'violet', dash: '6 4', head: 'open' }, link: { tone: 'brand', dash: null, head: 'open' }, memory: { tone: 'status-good', dash: null, head: 'filled' }, skill: { tone: 'status-warn', dash: '8 3 2 3', head: 'open' }, path: { tone: 'text-muted', dash: '2 4', head: 'open' } };
test('DFM-T4 s10 five kinds of line differ without colour', () => {
  const kinds = Object.keys(LOOKS); const boxes = kinds.flatMap((k, i) => [box(`f${i}`, 10, 20 + 60 * i, 33), box(`t${i}`, 400, 20 + 60 * i, 33)]); const p = draw(placed(boxes, kinds.map((kind, i) => edge(`f${i}`, `t${i}`, { kind, n: 1 }))), { lookOf: (e) => LOOKS[e.kind] }); const sheet = css(); const dash = (v) => (!v || v === 'none' || v === '0' ? null : v.replace(/px/g, '').replace(/[,\s]+/g, ' ').trim());
  const got = kinds.map((k, i) => { const g = p.group(`f${i}`, `t${i}`); const [line] = p.paths(g, 'uml-line'), [tip] = p.paths(g, 'uml-tip'); const fill = sheet.get(tip, 'fill'); assert.equal(sheet.get(line, 'fill'), 'none', 'a line has no fill'); assert.equal(sheet.get(line, 'stroke'), sheet.custom(p.box('f0'), `--${LOOKS[k].tone}`), k); assert.equal(dash(sheet.get(tip, 'stroke-dasharray')), null, 'the head is never dashed'); if (fill !== 'none') assert.equal(fill, sheet.get(line, 'stroke')); return [dash(sheet.get(line, 'stroke-dasharray')), fill === 'none' ? 'open' : 'filled']; });
  assert.deepEqual(got, kinds.map((k) => [LOOKS[k].dash, LOOKS[k].head])); assert.equal(new Set(got.map(String)).size, 5);
});

const flatText = (el) => every(el).filter((n) => n.kids.some((k) => k.tagName === '#TEXT' && text(k)) || (!n.kids.length && text(n)));
const ground = (sheet, el) => { for (let n = el; n?.tagName; n = n.parentNode) { const c = sheet.get(n, 'background-color'); if (c && c !== 'transparent') return c; } return null; };
for (const theme of ['dark', 'light', 'warm']) test(`DFM-T4 s11 ${theme}: 360 hues, the left edge at 3:1 and the title row at 4.5:1`, () => {
  const p = draw(placed([box('a', 10, 20, 109, { mark, foot: '3 files', rows: [row('r0', { end: 'one', mark }), row('r1', { on: true })] })]), { hueOf: () => 0 }); p.html.setAttribute('data-theme', theme); p.html.dataset.theme = theme; const el = p.box('a'), [head] = p.all('uml-head', el); let worst = [99, 99]; const tints = new Set();
  const sheet = css(); const text0 = flatText(head); assert.ok(text0.length >= 2, 'sigil and title');
  for (let hue = 0; hue < 360; hue++) {
    el.style.setProperty('--uh', String(hue)); const edgeOf = sheet.get(el, 'border-left-color'), tint = sheet.get(head, 'background-color'); assert.ok(edgeOf, 'the left edge has a colour'); assert.ok(tint, 'the title row has a tint'); tints.add(tint);
    worst = [Math.min(worst[0], contrast(edgeOf, sheet.custom(el, '--surface'))), Math.min(worst[1], ...text0.map((n) => contrast(sheet.get(n, 'color'), ground(sheet, n))))]; if (!hue) assert.equal(parseFloat(sheet.get(el, 'border-left-width')), 4);
  }
  assert.equal(tints.size, 360, 'the tint follows the hue'); assert.ok(worst[0] >= 3, `edge ${worst[0].toFixed(2)}`); assert.ok(worst[1] >= 4.5, `title row ${worst[1].toFixed(2)}`);
  for (const n of flatText(el).filter((x) => !head.contains(x))) { const c = contrast(sheet.get(n, 'color'), ground(sheet, n)); assert.ok(c >= 4.5, `"${text(n)}" ${c.toFixed(2)}`); }
  for (const state of ['hover', 'active']) { const on = makeSheets(SHEETS, [state]); assert.equal(on.get(head, 'background-color'), sheet.get(head, 'background-color'), `${state}: the tint stays, the button rule of the desk does not win`); }
});
test('DFM-T4 s11 eight tones are eight hues and hueOf wins over them', () => {
  const uh = (more) => { const p = draw(placed(Array.from({ length: 8 }, (_, i) => box(`b${i}`, 10, 10 + 50 * i, 33, { k: i }))), { toneOf: (b) => b.k, ...more }); return Array.from({ length: 8 }, (_, i) => Number(p.box(`b${i}`).style.getPropertyValue('--uh'))); }; const eight = uh({}); assert.equal(new Set(eight).size, 8); assert.ok(eight.every((h) => h >= 0 && h < 360), String(eight)); assert.deepEqual(uh({ hueOf: (b) => 100 + b.k }), [100, 101, 102, 103, 104, 105, 106, 107]);
});

test('DFM-T4 s12 the css: colours of the theme or the hue, no motion but a fade, none under reduced motion', () => {
  const sheet = sheetText('docs-box.css'); assert.ok(sheet, 'public/docs-box.css is there'); assert.doesNotMatch(sheet, /#[0-9a-f]{3,8}\b|\brgba?\(/i, 'no colour of its own'); for (const [c] of sheet.matchAll(/hsl\((?:[^()]|\([^()]*\))*\)/g)) assert.match(c, /var\(--uh/, c); assert.doesNotMatch(sheet, /@keyframes|(^|[;{\s])animation/);
  const moves = [...sheet.matchAll(/transition\s*:\s*([^;}]+)/g)].map((m) => m[1].trim()); assert.ok(moves.length, 'opacity eases'); assert.ok(moves.every((m) => /^(opacity\s+var\(--t-base\).*|none(\s*!important)?)$/.test(m) && !m.replace(/\([^)]*\)/g, '').includes(',')), String(moves)); const at = sheet.indexOf('prefers-reduced-motion'); assert.ok(at > 0, 'reduced motion is asked'); assert.match(sheet.slice(at, at + 400), /transition\s*:\s*none/);
});

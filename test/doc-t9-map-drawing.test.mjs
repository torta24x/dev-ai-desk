// DOC-T9 [sev:mid] Dev Desk T-0241 Docs tab: the UML signs of the map as they are drawn (public/docs-map.js).
// Owner words (2026-12-24, verbatim): "I want you to add doc section in dev desk with UML like diagram for all MD file and links and the strcuture of mdeium , advnce mode as UML diagram"
// DOC-T9 s1 a home is a package: its kind in guillemets, name, count, the 4 most linked files, "n more", missing only when there are; a home that is not found says so.
// DOC-T9 s2 a file is a class box of three compartments with its stereotype, and a name that can be read aloud.
// DOC-T9 s3 five kinds of line: each differs by its dash or its head, not by colour only, and carries its word.
// DOC-T9 s4 neighbours: missing and ambiguous stand as dashed rows with their word; a picked file marks what it links.
// DOC-T9 s5 the key. s6 a name that looks like a page stays text. s7 the clicks reach the page with the ids; the drawing can be taken away.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDocument } from './fake-dom.mjs';
import { BIG, byId, cssRules, data, drawnLine, every, fid, flat, homesMap, KINDS, look, makeMap, pid, says, state, text, throughBoxes } from './doc-geo.mjs';

const get = (f) => import(f).catch((e) => { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; return {}; });
const lib = await get('../public/docs-map-layout.js'), page = await get('../public/docs-map.js'); const rules = cssRules('docs-map.css');
const LAY = { homes: 'layoutHomes', package: 'layoutPackage', near: 'layoutNear' };
function show(map, st, more = {}) {
  const s = state(st); assert.equal(typeof lib[LAY[s.view]], 'function', `${LAY[s.view]} is not there`); assert.equal(typeof page.drawMap, 'function', 'drawMap is not there');
  const document = makeDocument(); const host = document.createElement('div'); document.body.append(host); const calls = []; const on = (name) => (...a) => { calls.push([name, a[0]]); };
  const lay = lib[LAY[s.view]](map, s, BIG); const made = page.drawMap(host, lay, { document, map, state: s, matches: null, onPick: on('pick'), onOpen: on('open'), onNear: on('near'), onBand: on('band'), onMore: on('more'), onGroup: on('group'), onStub: on('stub'), ...more }); return { host, document, lay, made, calls, all: (id) => byId(host, id) };
}
const me = fid('notes', 'note-000.md'); const to = (i) => fid('notes', `note-00${i}.md`);
const five = (extra = {}) => makeMap([{ id: 'notes', label: 'Notes', kind: 'memory', files: flat(8).map((f, i) => (i ? f : { ...f, ...extra })) }], KINDS.map((k, i) => [me, to(i + 1), k]));

test('DOC-T9 s1 a home shows its kind, name, count and the four files most linked to', () => {
  const files = flat(9, 'page'); const id = (i) => fid('ash', files[i].path); const map = makeMap([{ id: 'ash', label: 'Ash rules', kind: 'rule', files }, { id: 'birch', label: 'Birch', kind: 'kit', files: [{ path: 'a.md', missing: 3 }] }, { id: 'gone', label: 'Gone', kind: 'repo', files: [], found: false }], [[0, 7], [1, 7], [2, 7], [0, 3], [1, 3], [0, 5], [1, 0]].map(([a, b]) => [id(a), id(b)]));
  const { all } = show(map, {}); const [ash, birch, gone] = all('docs-home'); assert.equal(all('docs-home').length, 3); assert.match(text(ash), /«rule»/); assert.match(text(ash), /Ash rules/); assert.match(text(ash), /9 files/); assert.match(text(ash), /5 more/); assert.doesNotMatch(text(ash), /missing/);
  assert.deepEqual(byId(ash, 'docs-home-file').map((n) => [data(n, 'id'), text(n)]), [7, 3, 0, 5].map((i) => [id(i), files[i].path]), 'by links in, then by name'); assert.deepEqual([data(ash, 'id'), data(ash, 'home'), data(ash, 'kind')], [pid('ash'), 'ash', 'rule']);
  assert.match(text(birch), /3 missing/); assert.doesNotMatch(text(birch), /\bmore\b/); assert.match(text(gone), /folder not found/); assert.equal(data(gone, 'found'), 'false'); assert.equal(data(ash, 'found'), 'true'); assert.equal(ash.tagName, 'BUTTON'); assert.match(ash.getAttribute('aria-label') ?? text(ash), /package Ash rules, 9 files/i);
});
test('DOC-T9 s1 the line between two homes says both counts and has a head at each end that has links', () => {
  const { all } = show(homesMap(3, [[0, 1], [1, 2]]), {}); const [one, two] = all('docs-arrow'); assert.equal(all('docs-arrow').length, 2); const says1 = [one, two].map((g) => text(g)); assert.ok(says1.some((t) => /^\D*3\D*$/.test(t)), String(says1)); assert.ok(says1.some((t) => /37 \/ 4|4 \/ 37/.test(t)), String(says1));
  const heads = (g) => { const line = every(g).find((n) => look(n, 'marker-end', rules) || look(n, 'marker-start', rules)); return line ? [look(line, 'marker-start', rules), look(line, 'marker-end', rules)].filter((m) => m && m !== 'none').length : every(g).filter((n) => /^(path|polygon|polyline)$/i.test(n.tagName)).length - 1; };
  assert.deepEqual([one, two].map(heads).sort(), [1, 2]);
});
test('DOC-T9 s2 a class box has three compartments, its stereotype, and a name to read aloud', () => {
  const map = makeMap([{ id: 'skills', label: 'Skills', kind: 'skill', files: [{ path: 'one/long/folder/way/deeper/still/tidy.md', purpose: 'Tidies the desk', lines: 214, in: 12, out: 3 }, { path: 'huge.md', big: 1, bytes: 308224 }] }]); const { all } = show(map, { view: 'package', pkg: pid('skills') });
  assert.equal(all('docs-file').length, 2); const box = all('docs-file').find((b) => /tidy/.test(text(b))); assert.equal(box.tagName, 'BUTTON'); const part = (id, n = box) => { const got = byId(n, id); assert.equal(got.length, 1, id); return text(got[0]); };
  assert.match(part('docs-file-name'), /«skill»\s*tidy\.md/); assert.match(part('docs-file-path'), /214 lines/); assert.match(part('docs-file-purpose'), /Tidies the desk/); assert.match(text(box), /12 in, 3 out/); const order = every(box).map((n) => data(n, 'testid')).filter(Boolean); assert.deepEqual(order.filter((x) => /name|path|purpose/.test(x)), ['docs-file-name', 'docs-file-path', 'docs-file-purpose']);
  assert.equal(box.getAttribute('aria-label'), 'skill file tidy.md, one/long/folder/way/deeper/still/tidy.md, 214 lines, 12 links in, 3 links out'); const huge = all('docs-file').find((b) => /huge/.test(text(b))); assert.match(part('docs-file-path', huge), /301 KB/); assert.ok(data(huge, 'big'));
});
test('DOC-T9 s3 five kinds of line differ without colour, and each has its word', () => {
  const { all, lay } = show(five(), { view: 'near', file: me, pkg: pid('notes') }); const gs = all('docs-arrow'); assert.deepEqual(gs.map((g) => data(g, 'kind')).sort(), [...KINDS].sort());
  const sign = Object.fromEntries(gs.map((g) => {
    const kind = data(g, 'kind'); assert.match(text(g), new RegExp(kind), `the word on ${kind}`); const parts = every(g).filter((n) => /^(path|line|polyline|polygon)$/i.test(n.tagName)); const line = parts.find((n) => look(n, 'marker-end', rules)) ?? parts[0];
    const ref = /#([\w-]+)/.exec(look(line, 'marker-end', rules) ?? '')?.[1]; const marker = ref && every(g.ownerDocument.body).find((n) => n.getAttribute('id') === ref); assert.ok(!ref || marker, `the head ${ref} is there`); const head = marker ? every(marker).at(-1) : parts.find((n) => n !== line); assert.ok(head, `${kind} has a head`);
    return [kind, { dash: (look(line, 'stroke-dasharray', rules) ?? 'none').replace(/,\s*/g, ' ').replace(/^0$/, 'none'), head: (look(head, 'fill', rules) ?? 'black') === 'none' ? 'open' : 'filled' }];
  }));
  assert.deepEqual(sign, { import: { dash: '6 4', head: 'open' }, link: { dash: 'none', head: 'open' }, memory: { dash: 'none', head: 'filled' }, skill: { dash: '8 3 2 3', head: 'open' }, path: { dash: '2 4', head: 'open' } });
  for (const g of gs) assert.deepEqual(throughBoxes([{ from: data(g, 'from'), to: data(g, 'to'), points: drawnLine(g) }], lay.boxes.map((b) => ({ ...b, id: b.file ?? b.id }))), [], 'the drawn line crosses no box'); for (const g of gs) assert.ok(drawnLine(g).length > 1);
});
test('DOC-T9 s4 what is missing or could be two files stands as a row with its word', () => {
  const { all } = show(five({ missing: 1, ambiguous: 1 }), { view: 'near', file: me, pkg: pid('notes') }); const rows = all('docs-near-row'); const why = (w) => rows.filter((r) => data(r, 'why') === w);
  assert.equal(why('missing').length, 1); assert.match(text(why('missing')[0]), /«missing»/); assert.equal(why('ambiguous').length, 1); assert.match(text(why('ambiguous')[0]), /«ambiguous»/); for (const r of [...why('missing'), ...why('ambiguous')]) assert.equal(data(r, 'side'), 'out');
  for (const [i, k] of KINDS.entries()) { const r = rows.find((x) => data(x, 'id') === to(i + 1)); assert.equal(data(r, 'kind'), k); assert.match(text(r), new RegExp(k)); assert.match(text(r), new RegExp(`note-00${i + 1}`)); }
});
test('DOC-T9 s4 a picked file is pressed and marks its linked boxes in words', () => {
  const map = makeMap([{ id: 'notes', kind: 'memory', files: flat(8) }], [[me, to(1), 'memory'], [to(2), me, 'link']]); const { all } = show(map, { view: 'package', pkg: pid('notes'), file: me }); const box = (id) => all('docs-file').find((b) => data(b, 'id') === id);
  assert.equal(box(me).getAttribute('aria-pressed'), 'true'); assert.equal(box(to(1)).getAttribute('aria-pressed'), 'false'); assert.deepEqual([data(box(to(1)), 'mark'), data(box(to(1)), 'mark-kind')], ['out', 'memory']); assert.match(text(box(to(1))), /out «memory»/); assert.deepEqual([data(box(to(2)), 'mark'), data(box(to(2)), 'mark-kind')], ['in', 'link']); assert.match(text(box(to(2))), /in «link»/); assert.ok(!data(box(to(3)), 'mark'));
});
test('DOC-T9 s5 the key names the five lines and folds', async () => {
  const { all, document } = show(five(), { view: 'near', file: me, pkg: pid('notes') }); const [key] = all('docs-key'); assert.ok(key, 'the key button'); assert.equal(key.getAttribute('aria-expanded'), 'false'); await document.fire(key, 'click'); assert.equal(all('docs-key')[0].getAttribute('aria-expanded'), 'true'); const list = all('docs-key-list')[0]; assert.equal(list.hidden, false); for (const k of KINDS) assert.match(text(list), new RegExp(k)); assert.match(text(list), /missing/); assert.match(text(list), /ambiguous/);
});
test('DOC-T9 s6 a name that looks like a page stays text, on each of the three views', () => {
  const bad = '<img src=x onerror=alert(1)>.md', worse = '"></button><script>alert(2)</script>'; const map = makeMap([{ id: 'notes', label: worse, kind: 'memory', files: [{ path: bad, purpose: worse }, ...flat(3)] }, { id: 'other', label: 'Other', files: [{ path: bad }] }], [[me, fid('notes', bad), 'memory'], [me, fid('other', bad), 'path'], [fid('notes', bad), me, 'link']]);
  for (const st of [{}, { view: 'package', pkg: pid('notes'), file: me }, { view: 'near', pkg: pid('notes'), file: me }, { view: 'near', pkg: pid('notes'), file: fid('notes', bad) }]) { const { host } = show(map, st); const tags = every(host).map((n) => n.tagName.toLowerCase()); assert.ok(!tags.includes('img') && !tags.includes('script'), 'no element out of a name'); assert.ok(says(host).includes(bad), `${st.view ?? 'homes'}: the name stands as it is`); for (const n of every(host)) assert.ok(!Object.hasOwn(n, 'innerHTML') && !Object.hasOwn(n, 'outerHTML'), 'innerHTML'); }
});
test('DOC-T9 s7 clicks give the ids, box(id) finds the box, destroy takes all away', async () => {
  const a = show(homesMap(2, [[0, 1]]), {}); await a.document.fire(a.all('docs-home')[1], 'click'); assert.deepEqual(a.calls, [['open', pid('birch')]]); a.made.destroy(); assert.equal(byId(a.host, 'docs-home').length, 0); assert.equal(byId(a.host, 'docs-arrow').length, 0);
  const b = show(five(), { view: 'package', pkg: pid('notes') }); const box = b.all('docs-file').find((n) => data(n, 'id') === to(2)); assert.equal(b.made.box(to(2)), box); await b.document.fire(box, 'click'); assert.deepEqual(b.calls.filter(([n]) => n === 'pick'), [['pick', to(2)]]); await b.document.fire(box, 'dblclick'); assert.deepEqual(b.calls.filter(([n]) => n === 'near'), [['near', to(2)]]);
});

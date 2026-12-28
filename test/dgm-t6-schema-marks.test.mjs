// DGM-T6 [sev:high] Dev Desk T-0252: a diagram is drawn from its definition and the real files; what is not there has a mark in words.
// Owner words (2026-12-24, verbatim): "and more such loop , harness , groag need to bvisble there , deploy more agent saperately for this aslw ell"
// Lead ruling 8: a loop that runs and does nothing must show, and it counts in "n to check".
// DGM-T6 s1 a whole diagram: the list with counts, boxes, rows, edges, places, the file with its line. s2 the proof line.
// DGM-T6 s3 the marks, and which one wins. s4 the list proof. s5 every limit, on it and over it. s6 a definition that is wrong fails alone.
// DGM-T6 s7 a dropped id takes its edges; the chain without its model fails alone. s8 the note of a switch file.
// DGM-T6 s9 back and again lines, their labels. s10 what "to check" counts. s11 each command once a scan, at most. s12 a source that is no plain file.
// DGM-T6 s13 a step that went away in its source is named in a note; a new one stands in a band "New"; the picture stays.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, symlinkSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import { GRAPHS } from '../src/pipeline.mjs';
import { flowModel } from './fixtures/docs/chain.mjs';
import { boxOf, codeOf, graphsHome, plain, rowOf, SHA } from './fixtures/docsgraphs/graphs-home.mjs';

const ids = (n, p = 'b') => Array.from({ length: n }, (_, i) => `${p}${i}`);
const marked = (g, box) => boxOf(g, box).mark;

test('DGM-T6 s1 a whole diagram: the list, the boxes, the rows, the edges and the places', async (t) => {
  const w = graphsHome(t, { files: { 'tools/keep/keep.sh': '#!/bin/sh\n# starts it again\n', 'top.sh': 'x\n' }, cron: '* * * * * /x/keep/keep.sh\n', defs: {
    late: plain('late', { order: 9 }),
    keep: { version: 1, id: 'keep', order: 2, title: 'Keepers', kind: 'loops', files: { a: '~/src/a.md', k: '~/tools/keep/keep.sh', top: '~/top.sh' }, heads: ['Watch', 'After'],
      boxes: [{ id: 'one', title: 'Keeper', file: 'k', rows: [{ id: 'when', text: 'tmux', read: { cron: 'keep/keep.sh' } }, { id: 'ok', text: 'all is well' }, { id: 'own', text: 'reads a page', file: 'a', read: { line: 'proof one' } }] }, { id: 'two', title: 'Helper', file: 'top' }],
      edges: [{ from: 'one', fromRow: 'ok', to: 'two', label: 'tells' }], place: [[['one'], ['two']]] } } });
  const page = join(w.root, 'src/a.md'); const r = await w.read({ ids: (p) => (p === page ? 'f_00000000000a' : null) });
  assert.equal(r.on, true); assert.ok(Number.isFinite(r.at)); assert.deepEqual(r.list, [{ id: 'keep', title: 'Keepers', kind: 'loops', boxes: 2, marks: 0 }, { id: 'late', title: 'Title late', kind: 'loops', boxes: 1, marks: 0 }], 'in the order of the definitions');
  const g = r.graph('keep'); assert.equal(g.on, true); assert.deepEqual([g.id, g.title, g.kind, g.heads, g.place, g.notes], ['keep', 'Keepers', 'loops', ['Watch', 'After'], [[['one'], ['two']]], []]);
  assert.deepEqual(g.boxes.map((b) => [b.id, b.title, b.mark]), [['one', 'Keeper', null], ['two', 'Helper', null]]); assert.deepEqual(boxOf(g, 'two').rows, []);
  assert.deepEqual(boxOf(g, 'one').file, { name: 'keep/keep.sh', id: null, line: null }, 'the last two parts of the path'); assert.equal(boxOf(g, 'two').file.name, 'top.sh', 'right below the home folder: its own name only');
  assert.equal(rowOf(g, 'one', 'when').text, 'tmux: each minute'); assert.deepEqual(boxOf(g, 'one').rows.map((x) => [x.id, x.mark]), [['when', null], ['ok', null], ['own', null]]);
  assert.deepEqual(rowOf(g, 'one', 'own').file, { name: 'src/a.md', id: 'f_00000000000a', line: 2 }, 'a page of the map can be opened');
  assert.equal(g.edges.length, 1); const e = g.edges[0]; assert.deepEqual([e.from, e.fromRow, e.to, e.toRow, e.label, e.back, e.mark], ['one', 'ok', 'two', null, 'tells', false, null]);
  assert.equal(r.graph('none'), null); assert.ok(!r.list.some((x) => /readme/.test(x.id)), 'only .json files');
});

test('DGM-T6 s2 the proof line: its number, moved, changed, gone', async (t) => {
  const box = (id, more) => ({ id, title: id, file: 'a', ...more });
  const w = graphsHome(t, { files: { 'src/a.md': 'first\nsecond\n- The rule (x) stands\n- The rule (x) stands again\n' }, defs: { p: plain('p', { boxes: [box('a', { read: { line: '- The rule (x)' } }), box('b', { read: { line: 'The.rule' } })], edges: [{ from: 'a', to: 'b', file: 'a', read: { line: 'second' } }, { from: 'b', to: 'a', file: 'a', read: { line: 'third' } }], place: [[['a', 'b']]] }) } });
  let g = (await w.read()).graph('p'); assert.equal(boxOf(g, 'a').file.line, 3, 'the first line that holds it'); assert.equal(marked(g, 'a'), null); assert.deepEqual(marked(g, 'b'), { code: 'unproven', text: 'proof line not found' }, 'the text is text, not a pattern');
  assert.deepEqual(g.edges.map(codeOf), [null, 'unproven'], 'an edge has a proof of its own');
  w.put('src/a.md', `${'\n'.repeat(40)}- The rule (x) stands\nsecond\n`); g = (await w.read()).graph('p'); assert.equal(boxOf(g, 'a').file.line, 41, 'the next scan reads the line of now');
  w.put('src/a.md', 'second\n'); g = (await w.read()).graph('p'); assert.equal(codeOf(boxOf(g, 'a')), 'unproven'); rmSync(join(w.root, 'src/a.md')); g = (await w.read()).graph('p'); assert.deepEqual(marked(g, 'a'), { code: 'gone', text: 'file is gone' });
});

test('DGM-T6 s3 the marks and their order: the first that fits', async (t) => {
  const cases = { // [the box, the code, the words]
    gonebad: [{ file: 'none', read: { line: 'proof one' } }, 'gone', 'file is gone'], lost: [{ file: 'a', read: { line: 'no such' } }, 'unproven', 'proof line not found'],
    plan: [{ state: 'planned' }, 'planned', 'planned'], plangone: [{ state: 'planned', file: 'none' }, 'planned', 'planned'],
    far: [{ state: 'elsewhere' }, 'elsewhere', 'not visible from here'], farthere: [{ state: 'elsewhere', file: 'a' }, 'elsewhere', 'not visible from here'], fargone: [{ state: 'elsewhere', file: 'none' }, 'gone', 'file is gone'], farlost: [{ state: 'elsewhere', file: 'a', read: { line: 'no such' } }, 'unproven', 'proof line not found'],
    ses: [{ state: 'session', file: 'a' }, 'session', 'by a session'], seslost: [{ state: 'session', file: 'a', read: { line: 'no such' } }, 'unproven', 'proof line not found'],
    offed: [{ state: 'off', file: 'a' }, 'off', 'off'], offgone: [{ state: 'off', file: 'none' }, 'gone', 'file is gone'], well: [{ file: 'a', read: { line: 'proof one' } }, null, null], bare: [{}, null, null] };
  const w = graphsHome(t, { defs: { m: plain('m', { files: { a: '~/src/a.md', none: '~/src/none.md' }, boxes: Object.entries(cases).map(([id, [more]]) => ({ id, title: id, ...more })), place: [[Object.keys(cases)]] }) } });
  const g = (await w.read()).graph('m'); assert.deepEqual(g.boxes.map((b) => [b.id, b.mark?.code ?? null, b.mark?.text ?? null]), Object.entries(cases).map(([id, [, code, text]]) => [id, code, text]));
});
test('DGM-T6 s3 the computed marks of rows', async (t) => {
  const hook = (name) => JSON.stringify({ hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: `python3 /x/${name}` }] }] } });
  const files = { 'set/one.json': hook('both.py'), 'set/two.json': JSON.stringify({ hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'python3 /x/both.py' }, { type: 'command', command: 'python3 /x/half.py' }] }] } }), 'set/off.json': hook('sleeps.py'), 'set/bad.json': '{ no', 'r/1.env': 'JOB_HOOK=/x/job.sh\n', 'r/2.env': 'OTHER=1\n', 'logs/empty/x.txt': 'x' };
  const row = (id, read, file = 'a') => ({ id, text: id, file, read }); const S = { in: ['one', 'two'], off: ['off'] };
  const w = graphsHome(t, { files, cron: '0 2 * * * /x/other.sh\n', defs: { m: plain('m', { files: { a: '~/src/a.md', one: { path: '~/set/one.json', label: 'first set' }, two: { path: '~/set/two.json', label: 'second set' }, off: { path: '~/set/off.json', label: 'switched off' }, bad: { path: '~/set/bad.json', label: 'bad set' }, r1: '~/r/1.env', r2: '~/r/2.env', logs: '~/logs/empty', none: '~/none.md' },
    boxes: [{ id: 'a', title: 'A', file: 'a', rows: [row('wired', { hook: 'both.py', ...S }), row('partly', { hook: 'half.py', ...S }), row('off', { hook: 'sleeps.py', ...S }), row('notwired', { hook: 'nobody.py', ...S }), row('unread', { hook: 'both.py', in: ['bad'] }), row('nolog', { last: 'logs', ends: '.log' }), row('nocron', { cron: 'x/keep.sh' }), row('gone', { hook: 'both.py', ...S }, 'none'), row('runners', { env: 'JOB_HOOK', in: ['r1', 'r2'], holds: 'job.sh', say: 'runners' })] }] }) } });
  const rows = boxOf((await w.read()).graph('m'), 'a').rows; const code = Object.fromEntries(rows.map((r) => [r.id, r.mark])); const words = { wired: 'wired', partly: 'only second set', off: 'off', notwired: 'not wired', unread: 'could not be read', nolog: 'no log', nocron: 'not in the cron table', gone: 'file is gone' };
  for (const [k, text] of Object.entries(words)) assert.deepEqual(code[k], { code: k, text }, k); assert.match(rows.at(-1).text, /1 of 2 runners/);
});

test('DGM-T6 s4 the list proof: one row for each line of its section, in a page only', async (t) => {
  const text = ['# Page', 'A9. Before the section.', '## A. Local proof', '', 'A0. **Merged base** first. Then more words.', 'A1. Disk check', 'words between', '- A2. not at the start', 'A4b. This one has so many words that it goes on and on past the end', 'B1. another letter', '### A deeper head', 'A10. Last one', '## B. Push', 'A11. After the section'].join('\n');
  const list = { list: 'A', under: '## A.' }; const def = (file) => plain('l', { files: { a: '~/src/a.md', s: '~/src/a.sh' }, boxes: [{ id: 'a', title: 'Proof', file, rows: [{ id: 'x', read: list }] }] });
  const w = graphsHome(t, { files: { 'src/a.md': text, 'src/a.sh': text }, defs: { l: def('a') } }); let g = (await w.read()).graph('l'); const rows = boxOf(g, 'a').rows; assert.equal(rows.length, 4); assert.equal(new Set(rows.map((r) => r.id)).size, 4, 'each row has an id of its own');
  assert.match(rows[0].text, /^A0\b.*Merged base/); assert.ok(!/Then more|\*\*/.test(rows[0].text), 'the first sentence, without the signs of the page'); assert.match(rows[2].text, /^A4b\b/); assert.ok(rows[2].text.length <= 46, rows[2].text); assert.match(rows[3].text, /^A10\b/); assert.deepEqual(rows.map((r) => r.file.line), [5, 6, 9, 12]);
  w.put('src/a.md', text.replace('A1. Disk check', 'A1. Disk check\nA1b. A new step')); g = (await w.read()).graph('l'); assert.equal(boxOf(g, 'a').rows.length, 5, 'a new step shows by itself');
  w.put('src/a.md', text.replace('## A. Local', '## Q. Local')); g = (await w.read()).graph('l'); assert.ok([...boxOf(g, 'a').rows, boxOf(g, 'a')].some((x) => codeOf(x) === 'unproven'), 'no such section: a mark, not an empty box');
  w.def('l', def('s')); const r = await w.read(); assert.ok(!r.all.includes('Merged base'), 'the text of a script never leaves');
});

test('DGM-T6 s5 each limit: on it the diagram stands, over it the diagram fails alone', async (t) => {
  const many = (n) => ({ boxes: ids(n).map((id) => ({ id, title: id })), place: [[ids(n)]] }); const two = (label) => ({ boxes: [{ id: 'a', title: 'a' }, { id: 'b', title: 'b' }], place: [[['a', 'b']]], edges: [{ from: 'a', to: 'b', label }] });
  const rows = (n) => ({ boxes: [{ id: 'a', title: 'a', rows: ids(n, 'r').map((id) => ({ id, text: id })) }] }); const files = (n) => ({ files: Object.fromEntries(ids(n, 'k').map((k) => [k, '~/src/a.md'])), boxes: [{ id: 'a', title: 'a' }] });
  const edges = (n) => ({ ...many(12), edges: ids(n).map((_, i) => ({ from: `b${i % 12}`, to: `b${(i + 1 + Math.floor(i / 12)) % 12}`, label: `${i}` })) });
  const cases = { boxes: [many(60), many(61)], rows: [rows(20), rows(21)], edges: [edges(120), edges(121)], files: [files(60), files(61)], title: [{ title: 'T'.repeat(40) }, { title: 'T'.repeat(41) }], boxtitle: [{ boxes: [{ id: 'a', title: 'T'.repeat(40) }] }, { boxes: [{ id: 'a', title: 'T'.repeat(41) }] }],
    rowtext: [{ boxes: [{ id: 'a', title: 'a', rows: [{ id: 'r', text: 'x'.repeat(60) }] }] }, { boxes: [{ id: 'a', title: 'a', rows: [{ id: 'r', text: 'x'.repeat(61) }] }] }], label: [two('x'.repeat(14)), two('x'.repeat(15))] };
  for (const [name, [on, over]] of Object.entries(cases)) await t.test(name, async (s) => { const w = graphsHome(s, { defs: { on: plain('on', on), over: plain('over', over) } }); const r = await w.read(); assert.equal(r.item('on').failed, undefined, `on the limit: ${r.item('on').failed}`); assert.match(r.item('over').failed ?? '', /^[a-z_]{3,40}$/, 'over the limit'); assert.equal(r.graph('over').failed, r.item('over').failed); });
  await t.test('size', async (s) => { const pad = (n) => { const x = JSON.stringify(plain('p')); return x + ' '.repeat(n - x.length); }; const w = graphsHome(s, { defs: { p: pad(65536), q: pad(65537).replace('"id":"p"', '"id":"q"') } }); const r = await w.read(); assert.equal(r.item('p').failed, undefined); assert.ok(r.item('q').failed); });
  await t.test('twelve definitions', async (s) => { const w = graphsHome(s, { defs: Object.fromEntries(ids(13, 'd').map((id) => [id, plain(id)])) }); const r = await w.read(); assert.equal(r.list.filter((x) => !x.failed).length, 12); });
});

test('DGM-T6 s6 a definition that is wrong fails alone, with a code', async (t) => {
  const A = { id: 'a', title: 'a' }, B = { id: 'b', title: 'b' }; const both = { boxes: [A, B], place: [[['a', 'b']]] };
  const wrong = { json: '{ "version": 1, ', array: '[]', nul: 'null', version: plain('version', { version: 2 }), other: plain('another'), twice: plain('twice', { boxes: [A, A] }), unplaced: plain('unplaced', { boxes: [A, B] }), placedtwice: plain('placedtwice', { ...both, place: [[['a', 'b'], ['a']]] }), placedunknown: plain('placedunknown', { place: [[['a', 'zz']]] }),
    edgeto: plain('edgeto', { ...both, edges: [{ from: 'a', to: 'zz' }] }), edgerow: plain('edgerow', { ...both, edges: [{ from: 'a', fromRow: 'zz', to: 'b' }] }), filekey: plain('filekey', { boxes: [{ ...A, file: 'zz' }] }), state: plain('state', { boxes: [{ ...A, state: 'fine' }] }), kind: plain('kind', { kind: 7 }), boxes: plain('boxes', { boxes: { a: 1 } }),
    up: plain('up', { files: { a: '~/src/../../x.md' } }), relative: plain('relative', { files: { a: 'src/a.md' } }), ref: plain('ref', { files: { a: { repo: '~/alpha', ref: '--output=x', path: 'a.md' } } }), gitup: plain('gitup', { files: { a: { repo: '~/alpha', ref: 'main', path: '../a.md' } } }) };
  for (const [id, d] of Object.entries(wrong)) await t.test(id, async (s) => {
    const w = graphsHome(s, { git: { blobs: {} }, defs: { [id]: d, zgood: plain('zgood') } }); const r = await w.read(); const x = r.item(id); assert.ok(x, 'it stands in the list'); assert.match(x.failed ?? '', /^[a-z_]{3,40}$/); assert.ok(x.title, 'with a name');
    assert.deepEqual([r.graph(id).id, r.graph(id).failed, r.graph(id).boxes], [id, x.failed, undefined]); assert.equal(r.item('zgood').failed, undefined); assert.equal(boxOf(r.graph('zgood'), 'a').title, 'Box a', 'the others still answer'); assert.equal(w.calls.length, 0, 'no command for a wrong ref or path'); assert.ok(!r.all.includes('--output'));
  });
  await t.test('the folder is gone', async (s) => { const w = graphsHome(s, { defs: { a: plain('a') } }); rmSync(w.dir, { recursive: true }); const r = await w.read(); assert.equal(r.on, true); assert.deepEqual(r.list, []); });
  await t.test('empty folder', async (s) => { const r = await graphsHome(s, {}).read(); assert.deepEqual([r.on, r.list], [true, []]); });
});

const process3 = (more = {}) => plain('process', { kind: 'process', use: ['chain', 'deployment'], drop: ['end', 'redlogs'], boxes: [{ id: 'handoff', title: 'Handoff', kind: 'end', file: 'a' }], edges: [{ from: 'final', to: 'gate', label: 'clear' }, { from: 'live', to: 'handoff' }],
  place: [[['start', 'rewrite'], ['plan'], ['check', 'context'], ['build', 'test'], ['run'], ['review', 'final', 'rework']], [['gate'], ['push'], ['pr'], ['ci'], ['merge'], ['devci']], [['awsbuild'], ['deploy'], ['checks'], ['live'], ['handoff']]], ...more });
test('DGM-T6 s7 the used halves: a dropped id takes its edges; no model of the flows fails this diagram alone', async (t) => {
  const w = graphsHome(t, { defs: { process: process3(), other: plain('other') } }); const flows = flowModel(); let r = await w.read({ flows, inForce: 'advanced2' }); assert.equal(r.item('process').failed, undefined, String(r.item('process').failed)); const g = r.graph('process'); const have = new Set(g.boxes.map((b) => b.id));
  assert.equal(have.size, 22); for (const gone of ['end', 'redlogs']) assert.ok(!have.has(gone) && !g.edges.some((e) => e.from === gone || e.to === gone), gone); assert.ok(g.edges.every((e) => have.has(e.from) && have.has(e.to)), 'no edge into nothing'); assert.ok(g.edges.some((e) => e.from === 'final' && e.to === 'gate'), 'the two halves are one picture');
  assert.ok(!/gh pr create|ci-loop\.sh|dev\.erp|ready\.json/.test(r.all), 'commands, links and texts of the Deploy tab stay there'); assert.equal(r.item('process').boxes, 22);
  for (const bad of [null, { on: true, at: 1, failed: 'TypeError' }]) { r = await w.read({ flows: bad, inForce: 'advanced2' }); assert.equal(r.item('process').failed, 'flows_unread'); assert.equal(r.graph('process').failed, 'flows_unread'); assert.equal(r.item('other').failed, undefined); }
});

test('DGM-T6 s8 the note stands only while its switch file does', async (t) => {
  const w = graphsHome(t, { defs: { n: plain('n', { files: { a: '~/src/a.md', sw: '~/hooks/switch' }, notes: [{ file: 'sw', text: 'Steps run on {word} now' }] }) } }); const notes = async () => (await w.read()).graph('n').notes; assert.deepEqual(await notes(), []);
  w.put('hooks/switch', 'opus-high\n'); assert.deepEqual(await notes(), ['Steps run on opus-high now']); for (const bad of ['two words', 'Opus', '/x/y', `a${'b'.repeat(21)}`, '1opus', 'x=y']) { w.put('hooks/switch', `${bad}\n`); const r = await w.read(); assert.ok(!r.all.includes(bad), `not a plain word: ${bad}`); }
  rmSync(join(w.root, 'hooks/switch')); assert.deepEqual(await notes(), []);
});

test('DGM-T6 s9 back lines, again lines and their labels', async (t) => {
  const B = (id, more = {}) => ({ id, title: id, ...more }); const E = [{ from: 'a', to: 'b' }, { from: 'c', to: 'a' }, { from: 'b2', to: 'b' }, { from: 'c', to: 'b', back: true, label: 'red' }]; const shape = { boxes: ['a', 'b', 'b2', 'c'].map((x) => B(x)), edges: E, place: [[['a'], ['b', 'b2']], [['c']]] };
  const rows = (...r) => r.map((id) => ({ id, text: id })); const loop = (id, ...r) => B(id, { again: true, rows: rows(...r) }); const names = ['one', 'two', 'three'];
  const w = graphsHome(t, { defs: { p: plain('p', { kind: 'process', ...shape }), h: plain('h', { kind: 'harness', ...shape }), l: plain('l', { boxes: [loop('one', 'when', 'last', 'ok', 'bad'), loop('two', 'when', 'ok', 'last'), loop('three', 'when', 'last')], place: [[names]] }) } });
  const r = await w.read(); const back = (g) => g.edges.map((e) => [`${e.from}>${e.to}`, e.back]); assert.deepEqual(back(r.graph('p')), [['a>b', false], ['c>a', true], ['b2>b', true], ['c>b', true]], 'a process: the target stands earlier'); assert.deepEqual(back(r.graph('h')), [['a>b', false], ['c>a', false], ['b2>b', false], ['c>b', true]], 'anything else: only what is declared');
  assert.deepEqual(r.graph('l').edges.map((e) => [e.from, e.fromRow, e.to, e.toRow, e.back]), [['one', 'bad', 'one', 'when', false], ['two', 'ok', 'two', 'when', false], ['three', 'last', 'three', 'when', false]], 'a healthy loop is no back line');
  const flows = flowModel(); const g = (await (graphsHome(t, { defs: { process: process3() } })).read({ flows, inForce: 'advanced2' })).graph('process'); const label = (f, to) => g.edges.filter((e) => e.from === f && e.to === to).map((e) => [e.label, e.back]);
  assert.deepEqual(label('check', 'build'), [['ready', false]]); assert.deepEqual(label('run', 'plan'), [['red', true]]); assert.deepEqual(label('run', 'final'), [['after rework', false]]);
});

test('DGM-T6 s10 to check = gone, unproven, unread and trouble; the others are said, not counted', async (t) => {
  const day = new Date(2026, 11, 24, 1, 0); const w = graphsHome(t, { files: { 'logs/n-2.log': 'start\nsh: gh: command not found\ndone\n' }, cron: new Error('no table'), defs: { c: plain('c', { files: { a: '~/src/a.md', none: '~/none.md', logs: '~/logs' },
    boxes: [{ id: 'g', title: 'g', file: 'none' }, { id: 'u', title: 'u', file: 'a', read: { line: 'no such' } }, { id: 'n', title: 'n', file: 'a', rows: [{ id: 'when', read: { cron: 'x/n.sh' } }, { id: 'last', read: { last: 'logs', starts: 'n-', ends: '.log', trouble: ['command not found'] } }] }, ...['planned', 'elsewhere', 'session', 'off'].map((state) => ({ id: state, title: state, state }))],
    edges: [{ from: 'g', to: 'n', file: 'a', read: { line: 'nor this' } }], place: [[['g', 'u', 'n', 'planned', 'elsewhere', 'session', 'off']]] }) } });
  utimesSync(join(w.root, 'logs/n-2.log'), day, day); let r = await w.read(); const row = rowOf(r.graph('c'), 'n', 'last'); assert.deepEqual(row.mark, { code: 'trouble', text: 'ran with errors' }); assert.equal(row.t, day.getTime()); assert.match(row.text, /^last 24 Dec 01:00$/); assert.equal(codeOf(rowOf(r.graph('c'), 'n', 'when')), 'unread', 'a table that cannot be read is not "not in the cron table"'); assert.equal(r.item('c').marks, 5);
  w.put('logs/n-3.log', 'all well\n'); r = await w.read(); assert.equal(codeOf(rowOf(r.graph('c'), 'n', 'last')), null); assert.equal(r.item('c').marks, 4);
});

test('DGM-T6 s11 a command runs once a scan, and only when a diagram asks for it', async (t) => {
  const three = plain('x', { boxes: [{ id: 'a', title: 'A', file: 'a', rows: ['p.sh', 'q.sh', 'r.sh'].map((s, i) => ({ id: `r${i}`, read: { cron: `x/${s}` } })) }] }); const w = graphsHome(t, { cron: '* * * * * /x/p.sh\n0 2 * * * /x/q.sh\n@reboot /x/r.sh\n', defs: { x: three, y: { ...three, id: 'y' } } });
  const g = (await w.read()).graph('x'); assert.deepEqual(boxOf(g, 'a').rows.map((r) => r.text), ['each minute', 'daily 02:00', 'at start']); assert.equal(w.run.ran('crontab'), 1, 'one table for all rows of all diagrams'); await w.read(); assert.equal(w.run.ran('crontab'), 2, 'the next scan reads it again');
  const none = graphsHome(t, { defs: { a: plain('a') } }); await none.read(); assert.equal(none.calls.length, 0);
  const git = (path) => ({ repo: '~/alpha', ref: 'gh/dev', path }); const v = graphsHome(t, { git: { sha: SHA, blobs: { 'ops/watch.sh': 'one\nonly a green dev\n' } }, defs: { v: plain('v', { files: { a: git('ops/watch.sh'), b: git('ops/none.sh') }, boxes: [{ id: 'a', title: 'a', file: 'a', read: { line: 'only a green dev' } }, { id: 'b', title: 'b', file: 'b' }], place: [[['a', 'b']]] }) } });
  let r = await v.read(); assert.deepEqual(boxOf(r.graph('v'), 'a').file, { name: 'ops/watch.sh', id: null, line: 2 }); assert.equal(codeOf(boxOf(r.graph('v'), 'b')), 'gone', 'the branch has no such file'); assert.equal(v.run.ran('rev-parse'), 1); const n = v.calls.filter((c) => c.args.some((x) => x.endsWith(':ops/watch.sh'))).length; assert.equal(n, 1);
  await v.read(); assert.equal(v.run.ran('rev-parse'), 2); assert.equal(v.calls.filter((c) => c.args.some((x) => x.endsWith(':ops/watch.sh'))).length, 1, 'the same commit is not read twice'); v.run.state.git = new Error('fatal'); r = await v.read(); assert.equal(codeOf(boxOf(r.graph('v'), 'a')), 'unread');
});

test('DGM-T6 s12 a source or a definition that is no plain file does not stop the scan', { timeout: 20_000 }, async (t) => {
  const box = (id) => ({ id, title: id, file: id, read: { line: 'proof one' } }); const w = graphsHome(t, { files: { 'src/large.md': `proof one\n${'x'.repeat(524_288)}` }, defs: { s: plain('s', { files: { folder: '~/src/folder', pipe: '~/src/pipe', large: '~/src/large.md', a: '~/src/a.md' }, boxes: ['folder', 'pipe', 'large', 'a'].map(box), place: [[['folder', 'pipe', 'large', 'a']]] }) } });
  mkdirSync(join(w.root, 'src/folder')); execFileSync('mkfifo', [join(w.root, 'src/pipe')]); execFileSync('mkfifo', [join(w.dir, 'stuck.json')]); mkdirSync(join(w.dir, 'dir.json')); w.put('far/far.json', JSON.stringify(plain('far', { title: 'From elsewhere' }))); symlinkSync(join(w.root, 'far/far.json'), join(w.dir, 'far.json'));
  const r = await w.read(); assert.deepEqual(r.graph('s').boxes.map((b) => [b.id, codeOf(b)]), [['folder', 'unread'], ['pipe', 'unread'], ['large', 'unread'], ['a', null]]); for (const id of ['stuck', 'dir', 'far']) assert.ok(!r.item(id) || r.item(id).failed, id);
});

test('DGM-T6 s13 a step that went away in its source is named, a new one stands in a band "New"', async (t) => {
  const graphs = structuredClone(GRAPHS), d = graphs.find((g) => g.id === 'deployment'); d.nodes.find((n) => n.id === 'pr').id = 'tugboat'; for (const e of d.edges) for (const k of ['from', 'to']) if (e[k] === 'pr') e[k] = 'tugboat';
  const w = graphsHome(t, { defs: { process: process3() } }), more = { flows: flowModel(), inForce: 'advanced2' }; const was = (await w.read(more)).graph('process'); assert.deepEqual([was.notes, was.bands], [[], undefined], 'nothing is lost, nothing is new');
  const r = await w.read({ ...more, graphs }), g = r.graph('process'); assert.equal(g.failed, undefined, g.failed); assert.deepEqual(g.notes, ['not found: pr']); assert.deepEqual(g.bands, [null, null, null, 'New']); assert.deepEqual(g.place.at(-1), [['tugboat']]); assert.ok(boxOf(g, 'tugboat') && !boxOf(g, 'pr')); assert.equal(g.place.flat(2).length, g.boxes.length); assert.equal(r.item('process').boxes, 22);
  assert.deepEqual(g.edges.filter((e) => [e.from, e.to].includes('tugboat')).map((e) => `${e.from}>${e.to}`).sort(), ['push>tugboat', 'tugboat>ci'], 'with its lines');
});

// DGM-T13 [sev:high] Dev Desk T-0252 rework 1, the reader: what does not run, is off or was not read is said and counted.
// Owner words (2026-12-24, verbatim): "and more such loop , harness , groag need to bvisble there , deploy more agent saperately for this aslw ell"
// Lead ruling (2026-12-25): the purpose is that what does not run, is off or was not read is seen at once.
// DGM-T13 s1 a scan that fails: its code beside the last good list, with the time of that list. s2 a level that is not readable: each step says so, counted.
// DGM-T13 s3 "ran with errors" and "late" win over a declared state. s4 a guard whose script is gone. s5 what counts: late, no log with `within`, a lost step, nocron, notwired; partly does not.
// DGM-T13 s6 while the switch file is there the steps name the model that really runs. s7 all commands of a scan share 2 s. s8 a break leaves its code; no log option. s9 `within` in a definition. s10 a file whose name is no id.
// Rework 2: s11 a chain line whose word the skill does not say; which sentences say it. s12 the desk is away: the open diagram says so (mountDocs). s13 marks behind the cut at 20 rows.
// No old pin changed. The title of DGM-T6 s10 still names four codes only: late, nocron and notwired count too now (s5).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, rmSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import { GRAPHS } from '../src/pipeline.mjs';
import { flowModel, lineOf, skillText } from './fixtures/docs/chain.mjs';
import { docsWorld } from './fixtures/docs/page.mjs';
import { homeOf, load, write } from './fixtures/docs/homes.mjs';
import { boxOf, codeOf, graphsHome, plain, rowOf, SHA } from './fixtures/docsgraphs/graphs-home.mjs';

const HOUR = 3_600_000, PLACE = [[['start', 'rewrite'], ['plan'], ['check', 'context'], ['build', 'test'], ['run'], ['review', 'final', 'rework', 'end']]];
const chain = (more = {}) => plain('p', { kind: 'process', use: ['chain'], files: { sw: '~/hooks/switch' }, boxes: [], place: PLACE, ...more });
const one = (rows, more = {}) => plain('m', { boxes: [{ id: 'a', title: 'A', file: 'a', rows }], ...more });
const old = (w, path, hours) => { const at = new Date(Date.now() - hours * HOUR); utimesSync(join(w.root, path), at, at); };

test('DGM-T13 s1 a failed scan: its code beside the last good answer, until a scan is good again', async (t) => {
  const root = homeOf(t), { createDocsReader } = await load('docs-reader.mjs', 'createDocsReader');
  const workerFile = write(root, 'made-up-worker.mjs', `import { parentPort } from 'node:worker_threads'; let n = 0;
parentPort.on('message', (m) => { n += 1; if (n === 2) return parentPort.postMessage({ type: 'error', seq: m.seq, message: 'EIO' }); parentPort.postMessage({ type: 'result', seq: m.seq, stamp: 's', count: 1, partial: false, ms: 1, mapText: '{}', flowsText: '{}', graphsText: JSON.stringify({ on: true, at: 1000 + n, list: [] }), graphs: { keep: '{"id":"keep"}' } }); });\n`);
  let ahead = 0; const r = createDocsReader({ docs: { refreshMs: 1000, graphs: { dir: '/x' } }, home: root, workerFile, log: () => {}, now: () => performance.now() + ahead }); t.after(() => r.stop()); await r.ready();
  const list = () => JSON.parse(r.graphs().text), until = async (ok) => { for (let i = 0; i < 200; i++) { if (ok()) return; await new Promise((n) => setTimeout(n, 10)); } assert.fail('it did not come'); };
  assert.deepEqual(list(), { on: true, at: 1001, list: [] }, 'a good scan has no word of a failure');
  ahead += 2000; list(); await until(() => r.status().failures === 1); assert.deepEqual(list(), { stale: 'EIO', on: true, at: 1001, list: [] }, 'the time is that of the last good scan'); assert.equal(r.graph('keep').text, '{"id":"keep"}', 'a diagram still answers');
  ahead += 2000; list(); await until(() => r.status().scans === 2); assert.deepEqual(list(), { on: true, at: 1003, list: [] });
});
test('DGM-T13 s1 the folder of diagrams cannot be read: the time is that of the last good scan', async (t) => {
  const w = graphsHome(t, { defs: { m: one([]) } }); const first = await w.read({ now: () => 5000 }); assert.equal(first.at, 5000); const away = { dir: join(w.root, 'not-there') };
  const next = JSON.parse((await w.read({ ...away, now: () => 9000 })).raw.listText); assert.deepEqual(next, { on: true, at: 5000, list: [], failed: 'gone' });
  const never = JSON.parse((await w.read({ ...away, kept: new Map() })).raw.listText); assert.equal(never.at, null, 'never read'); assert.equal((await w.read({ now: () => 9500 })).at, 9500);
});

test('DGM-T13 s2 the level is not readable: each step says so and counts', async (t) => {
  const w = graphsHome(t, { defs: { p: chain() } });
  for (const inForce of [null, 'nolevel']) { const r = await w.read({ flows: flowModel(), inForce }), g = r.graph('p'), steps = g.boxes.filter((b) => !['start', 'end'].includes(b.kind)); assert.ok(steps.length >= 10);
    for (const b of steps) assert.deepEqual(b.rows.map((x) => [x.text, x.mark]), [['model', { code: 'unread', text: 'could not be read' }]], b.id); assert.deepEqual(g.boxes.filter((b) => ['start', 'end'].includes(b.kind)).flatMap((b) => b.rows), []); assert.equal(r.item('p').marks, steps.length); }
  assert.equal((await w.read({ flows: flowModel(), inForce: 'advanced2' })).item('p').marks, 0);
});

test('DGM-T13 s3 errors and a late run win over a declared state; a healthy run does not', async (t) => {
  const read = (last, more) => ({ last, ...more }), states = ['session', 'elsewhere', 'off'];
  const w = graphsHome(t, { files: { 'logs/bad.log': 'x: command not found\n', 'logs/slow.log': 'fine\n', 'logs/good.log': 'fine\n' }, defs: { m: one(states.flatMap((state) => [
    { id: `bad-${state}`, state, read: read('bad', { trouble: ['command not found'] }) }, { id: `late-${state}`, state, read: read('slow', { within: 26 }) }, { id: `good-${state}`, state, read: read('good', { within: 26 }) }]),
  { files: { a: '~/src/a.md', bad: '~/logs/bad.log', slow: '~/logs/slow.log', good: '~/logs/good.log' } }) } }); old(w, 'logs/slow.log', 27);
  const r = await w.read(), g = r.graph('m'); for (const s of states) { assert.equal(codeOf(rowOf(g, 'a', `bad-${s}`)), 'trouble', s); assert.deepEqual(rowOf(g, 'a', `late-${s}`).mark, { code: 'late', text: 'late' }, s); assert.equal(codeOf(rowOf(g, 'a', `good-${s}`)), s); } assert.equal(r.item('m').marks, 6);
});

test('DGM-T13 s4 a guard row with its script as file: a script that is gone is said, also while the settings still name it', async (t) => {
  const settings = JSON.stringify({ hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'python3 /x/keep.py' }] }] } });
  const w = graphsHome(t, { files: { 'set/one.json': settings }, git: { sha: SHA, blobs: { 'hooks/keep.py': '# keeps\n' } }, defs: { m: one([{ id: 'k', text: 'keep', file: 'k', read: { hook: 'keep.py', in: ['s'] } }], { files: { a: '~/src/a.md', s: '~/set/one.json', k: { repo: '~/repo', ref: 'gh/dev', path: 'hooks/keep.py' } } }) } });
  assert.equal(codeOf(rowOf((await w.read()).graph('m'), 'a', 'k')), 'wired'); w.run.state.git.blobs = {}; w.run.state.git.sha = SHA.replace('1', '2'); const r = await w.read({ kept: new Map() }); assert.equal(codeOf(rowOf(r.graph('m'), 'a', 'k')), 'gone'); assert.equal(r.item('m').marks, 1);
});

test('DGM-T13 s5 what counts as to check, one by one', async (t) => {
  const hook = (name) => JSON.stringify({ hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: `python3 /x/${name}` }] }] } });
  const files = { a: '~/src/a.md', log: '~/logs/x.log', none: '~/logs/none.log', s1: { path: '~/set/one.json', label: 'first' }, s2: { path: '~/set/two.json', label: 'second' }, off: '~/set/off.json' };
  const cases = { late: [{ last: 'log', within: 26 }, 1], nolog: [{ last: 'none' }, 0], nocron: [{ cron: 'x/keep.sh' }, 1], notwired: [{ hook: 'nobody.py', in: ['s1'] }, 1], partly: [{ hook: 'half.py', in: ['s1', 's2'] }, 0], off: [{ hook: 'sleeps.py', in: ['s1'], off: ['off'] }, 0], wired: [{ hook: 'half.py', in: ['s1'] }, 0] };
  const defs = Object.fromEntries(Object.entries(cases).map(([id, [read]]) => [id, { ...one([{ id: 'r', text: id, read }], { files }), id }])); defs.due = { ...one([{ id: 'r', read: { last: 'none', within: 26 } }], { files }), id: 'due' };
  const w = graphsHome(t, { files: { 'logs/x.log': 'fine\n', 'set/one.json': hook('half.py'), 'set/two.json': hook('other.py'), 'set/off.json': hook('sleeps.py') }, cron: '0 2 * * * /x/other.sh\n', defs }); old(w, 'logs/x.log', 27); const r = await w.read();
  for (const [id, [, n]] of Object.entries(cases)) { assert.equal(codeOf(rowOf(r.graph(id), 'a', 'r')), id); assert.equal(r.item(id).marks, n, id); }
  assert.deepEqual(rowOf(r.graph('due'), 'a', 'r').mark, { code: 'nolog', text: 'no log', due: true }, 'the page colours the box by it'); assert.deepEqual(rowOf(r.graph('nolog'), 'a', 'r').mark, { code: 'nolog', text: 'no log' }); assert.equal(r.item('due').marks, 1, 'a log that should be there');
});
test('DGM-T13 s5 each step that went away in its source counts', async (t) => {
  const w = graphsHome(t, { defs: { p: chain({ place: PLACE.map((band) => [...band, ['ghost', 'shade']]) }) } }); const r = await w.read({ flows: flowModel(), inForce: 'advanced2' }); assert.deepEqual(r.graph('p').notes, ['not found: ghost, shade']); assert.equal(r.item('p').marks, 2);
});

test('DGM-T13 s6 while the switch file is there the steps name the model that runs', async (t) => {
  const note = { file: 'sw', text: 'Fable steps run on {word} now', model: 'fable', empty: 'opus' }; const w = graphsHome(t, { defs: { p: chain({ notes: [note] }) } });
  const read = async () => { const r = await w.read({ flows: flowModel(), inForce: 'advanced2' }), g = r.graph('p'); return { g, marks: r.item('p').marks, plan: boxOf(g, 'plan').rows.map((x) => x.text), all: g.boxes.flatMap((b) => b.rows.map((x) => x.text)) }; };
  const before = await read(); assert.match(before.plan[0], /^r1: fable(, effort \w+)?$/); assert.deepEqual(before.g.notes, []); const others = before.all.filter((x) => !/fable/.test(x));
  w.put('hooks/switch', 'opus-high\n'); let r = await read(); assert.equal(r.plan[0], 'r1: fable, now opus-high'); assert.deepEqual(r.g.notes, ['Fable steps run on opus-high now']); assert.ok(r.all.filter((x) => /fable/.test(x)).every((x) => x.endsWith('fable, now opus-high'))); assert.deepEqual(r.all.filter((x) => !/fable/.test(x)), others, 'the other models stay'); assert.equal(r.marks, 0);
  for (const nothing of ['', '\n']) { w.put('hooks/switch', nothing); r = await read(); assert.equal(r.plan[0], 'r1: fable, now opus', 'an empty file is on too'); assert.deepEqual(r.g.notes, ['Fable steps run on opus now']); }
  w.put('hooks/switch', 'two words\n'); r = await read(); assert.ok(r.g.boxes.flatMap((b) => b.rows).filter((x) => /fable/.test(x.text)).every((x) => codeOf(x) === 'unread'), 'on, and nobody knows with which model'); assert.ok(r.marks > 0); assert.ok(!JSON.stringify(r.g).includes('two words'));
  rmSync(join(w.root, 'hooks/switch')); assert.deepEqual((await read()).plan, before.plan);
});

test('DGM-T13 s7 all commands of a scan share 2 s', async (t) => {
  let clock = 0; const git = Object.fromEntries(['one', 'two', 'three', 'four'].map((k) => [k, { repo: `~/${k}`, ref: 'main', path: 'a.sh' }])), rows = Object.keys(git).map((k) => ({ id: k, text: k, file: k }));
  const w = graphsHome(t, { defs: { m: one([{ id: 'when', read: { cron: 'x/keep.sh' } }, ...rows], { files: { a: '~/src/a.md', ...git } }) } }); const asked = [];
  const r = await w.read({ clock: () => clock, run: (cmd, args, o) => { asked.push([clock, o.timeout]); clock += Math.min(700, o.timeout); throw Object.assign(new Error('slow'), { code: 'ETIMEDOUT' }); } });
  assert.ok(clock <= 2000, `${clock} ms`); assert.ok(asked.length >= 2); for (const [at, timeout] of asked) assert.ok(at + timeout <= 2000, `${at} + ${timeout}`); assert.equal(r.item('m').marks, 5, 'what was not asked is said');
});

test('DGM-T13 s8 a break nobody expected leaves its code, alone, and never its words', async (t) => {
  const w = graphsHome(t, { defs: { m: one([]), z: plain('z', { files: { a: '~/src/b.md' } }) }, files: { 'src/b.md': 'x\n' } }); const said = [];
  const r = await w.read({ ids: (p) => { if (p.endsWith('b.md')) throw Object.assign(new Error('words of the file'), { code: 'EMADEUP' }); return null; }, log: (...a) => said.push(a) });
  assert.deepEqual([r.item('z').failed, r.graph('z').failed], ['EMADEUP', 'EMADEUP']); assert.equal(r.item('m').failed, undefined); assert.ok(!r.all.includes('words of')); assert.deepEqual(said, [], 'there is no log option');
});

test('DGM-T13 s9 `within` is hours, for a last run only; the page of the config says it', async (t) => {
  const bad = { zero: 0, minus: -1, text: '26', far: 8785, nothing: null }, defs = Object.fromEntries(Object.entries(bad).map(([id, within]) => [id, { ...one([{ id: 'r', read: { last: 'a', within } }]), id }])); defs.half = { ...one([{ id: 'r', read: { last: 'a', within: 0.5 } }]), id: 'half' }; defs.cron = { ...one([{ id: 'r', read: { cron: 'x', within: 5 } }]), id: 'cron' };
  const r = await graphsHome(t, { defs }).read(); for (const id of [...Object.keys(bad), 'cron']) assert.equal(r.item(id).failed, 'bad_shape', id); assert.equal(r.item('half').failed, undefined);
  const md = readFileSync(new URL('../docs/config.md', import.meta.url), 'utf8'); for (const word of ['within', '"late"', '2 seconds', 'empty']) assert.ok(md.includes(word), word); const { readGraphs } = await load('docs-graphs.mjs', 'readGraphs');
  const got = JSON.parse(readGraphs({ dir: new URL('../examples/docs-graphs', import.meta.url).pathname, home: homeOf(t), graphs: GRAPHS, run: () => '' }).listText); assert.equal(got.list[0].failed, undefined, 'the sample is right');
});

test('DGM-T13 s10 a definition whose file name is no id is listed as failed, after the others', async (t) => {
  const w = graphsHome(t, { defs: { m: one([]), 'bad-name-1': plain('bad-name-1') } }); w.put('graphs/My Loops.json', JSON.stringify(plain('m'))); w.put('graphs/9lives.json', '{ no'); const r = await w.read();
  assert.deepEqual(r.list.map((x) => [x.id, x.title, x.failed ?? null]), [['bad-name-1', 'Title bad-name-1', null], ['m', 'Title m', null], ['bad-name-2', '9lives.json', 'bad_name'], ['bad-name-3', 'My Loops.json', 'bad_name']]);
  for (const x of r.list.slice(2)) { assert.match(x.id, /^[a-z][a-z0-9-]{0,30}$/, 'the page can ask for it'); assert.deepEqual(r.graph(x.id), { id: x.id, title: x.title, failed: 'bad_name' }); }
  w.put(`graphs/${'Long '.repeat(20)}.json`, '{}'); assert.ok((await w.read()).list.every((x) => x.title.length <= 40));
});

const edge = (list, from, to) => list.find((e) => e.from === from && e.to === to);
test('DGM-T13 s11 a chain line whose word stands nowhere in the skill is marked and counted; an unread skill is said as that', async (t) => {
  const w = graphsHome(t, { defs: { p: chain() } }), look = async (skill) => { const r = await w.read({ flows: flowModel({ skill }), inForce: 'advanced2' }); return { edges: r.graph('p').edges, marks: r.item('p').marks }; };
  const well = await look(skillText()); assert.equal(well.marks, 0); assert.ok(well.edges.every((e) => e.mark === null));
  const g = await look(skillText({ replace: [['All green ->', 'Then']] })); for (const to of ['review', 'final']) assert.deepEqual(edge(g.edges, 'run', to).mark, { code: 'unproven', text: 'proof line not found' }, to); assert.equal(g.marks, 2); assert.equal(edge(g.edges, 'review', 'final').mark, null, 'a line without a word has nothing to say');
  const none = await look(null); assert.equal(codeOf(edge(none.edges, 'run', 'plan')), 'unread'); assert.equal(codeOf(edge(none.edges, 'review', 'final')), null);
});
test('DGM-T13 s11 "Loop until `ready`" and "final ..., after each run is green" say it too, and only for the step they name', () => {
  const bare = [['- `ready` + a number -> build and test start together', '- `ready` and a number'], ['All green ->', 'Then']], at = (skill, from, to) => edge(flowModel({ skill }).edges, from, to).said?.line ?? null;
  const loop = skillText({ replace: bare }); for (const to of ['build', 'test']) assert.equal(at(loop, 'check', to), lineOf(loop, 'Loop until `ready`'), to);
  const nothing = skillText({ replace: [...bare, ['Loop until `ready` with', 'Loop with']] }); assert.equal(at(nothing, 'check', 'build'), null, 'the bare word is not enough');
  const final = skillText({ replace: [...bare, ['## Final\n', '## Final step, one for each task, after every module is green\n']] }); assert.equal(at(final, 'run', 'final'), lineOf(final, '## Final step')); assert.equal(at(final, 'run', 'review'), null, 'it does not name the review');
  assert.deepEqual(flowModel({ skill: final }).unread.filter((u) => u.what === 'said').map((u) => u.guard), ['green'], 'said once');
});

test('DGM-T13 s12 the desk is away for 3 polls: the open diagram stands and says that it is old; back again, it does not', async (t) => {
  const D = await import('../public/docs.js'), S = await import('./fixtures/docsgraphs/box-stand-in.mjs'); let away = false;
  const g = { on: true, id: 'loops', title: 'Loops', kind: 'loops', at: 1000, notes: [], heads: [], place: [[['one']]], boxes: [{ id: 'one', title: 'One', kind: 'step', mark: null, rows: [], file: null }], edges: [] }, list = { on: true, at: 1000, list: [{ id: 'loops', title: 'Loops', kind: 'loops', boxes: 1, marks: 0 }] };
  const down = () => { throw Object.assign(new Error('no answer'), { code: 'offline' }); }, peek = { on: true, count: 264, stamp: 's_00000001', reading: false, partial: false, refreshMs: 60000 };
  const w = await docsWorld(t, { mountDocs: (o) => D.mountDocs({ ...o, box: S, api: async (m, p) => { if (away) down(); const path = new URL(p, 'http://desk').pathname; return path === '/api/docs/graphs' ? structuredClone(list) : path === '/api/docs/graph' ? structuredClone(g) : o.api(m, p); } }) }, { peek });
  await w.open('graphs/loops'); await w.settle(); assert.equal(w.seen('uml-box').length, 1); const words = () => w.root.textContent; assert.doesNotMatch(words(), /not read again/);
  away = true; for (let i = 0; i < 3; i++) { await w.tick(60_000); await w.settle(); assert.match(words(), /not read again \(offline\)/, `poll ${i + 1}`); assert.match(words(), /1 to check/); assert.equal(w.seen('uml-box').length, 1, 'the old picture stays'); }
  away = false; await w.tick(60_000); await w.settle(); assert.doesNotMatch(words(), /not read again|to check/);
});

test('DGM-T13 s13 a mark behind the cut at 20 rows counts, and the last row shows it', async (t) => {
  const page = ['## A. Steps', ...Array.from({ length: 25 }, (_, i) => `A${i}. Step ${i}`)].join('\n'), rows = [{ id: 's', read: { list: 'A', under: '## A.' } }, { id: 'when', read: { cron: 'x/keep.sh' } }, { id: 'last', read: { last: 'none', within: 5 } }];
  const w = graphsHome(t, { files: { 'src/a.md': page }, cron: '0 2 * * * /x/other.sh\n', defs: { m: one(rows, { files: { a: '~/src/a.md', none: '~/none.log' } }) } }); const r = await w.read(), shown = boxOf(r.graph('m'), 'a').rows;
  assert.equal(shown.length, 20); assert.equal(shown.at(-1).text, '8 more'); assert.equal(r.item('m').marks, 2); assert.equal(codeOf(shown.at(-1)), 'nocron', 'the box shows that something is there');
});

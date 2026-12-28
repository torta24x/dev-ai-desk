// DGM-T7 [sev:high] Dev Desk T-0252: the two routes of the diagrams: owners at the local address only, made in the worker, read again at each scan.
// Owner words (2026-12-24, verbatim): "Alsot the Graph that we made to follow the process og developmet tot test and deployim is not visblae here , it hsould be"
// DGM-T7 s1 an owner gets the list and a diagram. s2 the public side, a guest, a relayed call and another method get nothing.
// DGM-T7 s3 no folder in the config = off; the config block. s4 which id is wrong, which is unknown. s5 before the first scan, and when the worker stops.
// DGM-T7 s6 a definition, a source and the level in force change: the next scan shows it, with no change to the map. s7 a command that hangs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { skillText } from './fixtures/docs/chain.mjs';
import { docsDesk } from './fixtures/docs/docs-desk.mjs';
import { homeOf, load, write } from './fixtures/docs/homes.mjs';
import { boxOf, codeOf, cronScript, plain, rowOf } from './fixtures/docsgraphs/graphs-home.mjs';

const LIST = '/api/docs/graphs', ONE = (id) => `/api/docs/graph?id=${id}`; const code = (r) => [r.status, r.json?.error]; const own = (x, p, h) => x.call('local', 'owner1', 'GET', p, h);
const DEFS = { keep: plain('keep', { order: 1, title: 'Keepers', files: { a: '~/h/a.md', none: '~/none.sh' }, boxes: [{ id: 'a', title: 'Page', file: 'a', read: { line: 'proof one' }, rows: [{ id: 'when', read: { cron: 'x/keep.sh' } }] }, { id: 'b', title: 'Script', file: 'none' }], place: [[['a', 'b']]] }), other: plain('other', { order: 2, files: { a: '~/h/a.md' } }) };
// A desk with one page, a folder of definitions and a crontab command of its own. skip(ms) moves its clock, so the next call starts a scan.
async function desk(t, { defs = DEFS, graphs = {}, table = '*/5 * * * * /x/keep.sh', files = {}, docs = {}, ...more } = {}) {
  const root = homeOf(t, { 'h/a.md': '# A\nproof one\n', ...files }); for (const [id, d] of Object.entries(defs)) write(root, `graphs/${id}.json`, JSON.stringify(d)); const crontab = cronScript(root, table); let ahead = 0;
  const x = await docsDesk(t, { ...more, parts: { now: () => performance.now() + ahead, ...more.parts }, home: { root, expect: {}, docs: { enabled: true, refreshMs: 10000, homes: [{ id: 'h', label: 'H', kind: 'rule', root: join(root, 'h'), include: ['*.md'] }], ...docs, ...(graphs === 'none' ? {} : { graphs: { dir: join(root, 'graphs'), crontab, ...graphs } }) } } });
  const again = async (what, ok) => { ahead += 11_000; for (let i = 0; i < 200; i++) { const r = await own(x, what); if (ok(r.json)) return r.json; await new Promise((n) => setTimeout(n, 50)); } throw new Error(`${what}: not there after the next scan`); };
  return { ...x, put: (p, text) => write(root, p, text), def: (id, d) => write(root, `graphs/${id}.json`, JSON.stringify(d)), again, skip: (ms) => { ahead += ms; } };
}

test('DGM-T7 s1 an owner at the local address', async (t) => {
  const x = await desk(t); await x.ready(); const l = await own(x, LIST); assert.equal(l.status, 200); assert.equal(l.json.on, true); assert.deepEqual(l.json.list, [{ id: 'keep', title: 'Keepers', kind: 'loops', boxes: 2, marks: 1 }, { id: 'other', title: 'Title other', kind: 'loops', boxes: 1, marks: 0 }]);
  const r = await own(x, ONE('keep')); assert.equal(r.status, 200); const g = r.json; assert.deepEqual([g.on, g.id, g.title], [true, 'keep', 'Keepers']); assert.equal(rowOf(g, 'a', 'when').text, 'each 5 minutes', 'from the command of the config'); assert.equal(codeOf(boxOf(g, 'b')), 'gone');
  const page = (await x.map()).files[0]; assert.equal(boxOf(g, 'a').file.id, page.id, 'the id of the map'); assert.equal((await own(x, `/api/docs/file?id=${boxOf(g, 'a').file.id}`)).status, 200);
  for (const a of [l, r]) { assert.equal(a.headers['cache-control'], 'no-store'); assert.match(a.headers['content-type'], /^application\/json/); assert.equal(a.headers['x-content-type-options'], 'nosniff'); assert.equal(a.headers.etag, undefined); }
});

test('DGM-T7 s2 everyone else gets nothing', async (t) => {
  const x = await desk(t); await x.ready(); const paths = [LIST, ONE('keep'), ONE('none'), '/api/docs/graph']; const { json: words } = await x.call('local', 'guest1', 'GET', '/api/docs/map');
  for (const p of paths) {
    for (const who of ['owner1', 'guest1']) assert.deepEqual(code(await x.call('public', who, 'GET', p, { 'x-desk-user': 'owner1' })), [404, 'docs_off'], `public ${who} ${p}`);
    assert.equal((await x.call('public', null, 'GET', p, { 'x-desk-user': 'owner1' })).status, 401, p);
    for (const who of ['guest1', 'agent1']) { const r = await x.call('local', who, 'GET', p); assert.deepEqual(code(r), [404, 'docs_off'], `${who} ${p}`); assert.deepEqual(r.json, words, 'the same words as the map'); }
    for (const h of ['cf-ray', 'x-forwarded-for', 'via']) assert.deepEqual(code(await own(x, p, { [h]: '127.0.0.1' })), [404, 'docs_off'], `${h} ${p}`); assert.equal((await x.call('local', null, 'GET', p)).status, 403); assert.equal((await own(x, p, { origin: 'https://evil.example.test' })).status, 403);
    for (const m of ['POST', 'PUT', 'DELETE']) assert.deepEqual(code(await x.call('local', 'owner1', m, p)), [404, 'not_found'], `${m} ${p}`);
  }
  const wired = await desk(t, { wire: (docs) => ({ docs }) }); await wired.ready(); for (const p of paths) assert.deepEqual(code(await wired.call('public', 'owner1', 'GET', p)), [404, 'docs_off'], 'also when the public side is handed the docs by mistake');
  for (const side of ['local', 'public']) { const r = await x.call(side, 'owner1', 'GET', '/api/board'); assert.equal(r.status, 200); assert.ok(!r.text.includes('crontab') && !r.text.includes('graphs')); }
});

test('DGM-T7 s3 off without a folder; the config block', async (t) => {
  for (const [name, graphs] of [['no block', 'none'], ['null', { dir: null }]]) await t.test(name, async (s) => { const x = await desk(s, { graphs }); await x.ready(); const r = await own(x, LIST); assert.equal(r.status, 200); assert.deepEqual(r.json, { on: false }); assert.deepEqual(code(await own(x, ONE('keep'))), [404, 'not_found']); assert.equal((await own(x, '/api/docs/map')).status, 200, 'the map is as before'); });
  await t.test('docs off', async (s) => { const x = await docsDesk(s, { docs: null }); for (const side of ['local', 'public']) for (const p of [LIST, ONE('keep')]) assert.deepEqual(code(await x.call(side, 'owner1', 'GET', p)), [404, 'docs_off'], `${side} ${p}`); });
  await t.test('the block', async () => {
    const { docsConfig } = await load('docs-api.mjs', 'docsConfig'); const V = 'ZEBRA-VALUE', H = '/srv/people/marlowe'; const cfg = (graphs) => docsConfig({ docs: { graphs } }, {}, H).graphs; assert.deepEqual(docsConfig({}, {}, H).graphs, { dir: null, crontab: 'crontab' }); assert.deepEqual(cfg({ dir: null }), { dir: null, crontab: 'crontab' });
    assert.deepEqual(cfg({ dir: '~/defs/' }).dir, `${H}/defs`); assert.equal(cfg({ dir: '/srv/defs', crontab: '/usr/bin/crontab' }).crontab, '/usr/bin/crontab');
    const bad = (graphs, key) => assert.throws(() => cfg(graphs), (e) => { assert.ok(e.message.startsWith(`config key docs.${key} must `), e.message); assert.ok(!e.message.includes(V)); return true; }, JSON.stringify(graphs)); bad(V, 'graphs'); bad([], 'graphs'); for (const v of [V, 7, '', `x/${V}`, true]) bad({ dir: v }, 'graphs.dir'); for (const v of [`crontab -l ${V}`, V, '', null, 7, `./${V}`, 'crontab;x', ['crontab', '-l']]) bad({ crontab: v }, 'graphs.crontab');
    const ex = JSON.parse(readFileSync(new URL('../config.example.json', import.meta.url), 'utf8')); assert.deepEqual(ex.docs.graphs, { dir: null, crontab: 'crontab' }); const md = readFileSync(new URL('../docs/config.md', import.meta.url), 'utf8'); for (const k of ['docs.graphs.dir', 'docs.graphs.crontab']) assert.ok(md.includes(k), k);
  });
});

test('DGM-T7 s4 an id that is wrong, and one that is unknown', async (t) => {
  const x = await desk(t); await x.ready(); const far = encodeURIComponent('../h/a'); const bad = ['', 'Keep', '../keep', far, 'keep.json', '-keep', '1keep', 'keep%00', 'keep%0a', `k${'e'.repeat(31)}`, 'keep&id=other', '%2fetc%2fpasswd'];
  for (const id of bad) { const r = await own(x, ONE(id)); assert.deepEqual(code(r), [400, 'bad_query'], id); assert.ok(!r.text.includes(x.root)); } assert.deepEqual(code(await own(x, '/api/docs/graph')), [400, 'bad_query']);
  for (const id of ['none', 'constructor', `k${'e'.repeat(30)}`, 'readme']) { const r = await own(x, ONE(id)); assert.deepEqual(code(r), [404, 'not_found'], id); assert.match(r.text, /no such diagram/); }
});

test('DGM-T7 s5 before the first scan ends, and a worker that stops', async (t) => {
  const worker = (root, body) => write(root, 'made-up-worker.mjs', `import { parentPort } from 'node:worker_threads';\nparentPort.on('message', (m) => { ${body} });\n`); const r1 = homeOf(t);
  const slow = await desk(t, { parts: { workerFile: worker(r1, '') } }); for (const p of [LIST, ONE('keep')]) { const r = await own(slow, p); assert.equal(r.status, 200); assert.deepEqual(r.json, { on: true, reading: true }, p); } assert.deepEqual(code(await own(slow, ONE('../x'))), [400, 'bad_query']);
  const dead = await desk(t, { parts: { workerFile: worker(homeOf(t), 'process.exit(3);'), backoffMs: 20 } }); await own(dead, LIST); let r = null; for (let i = 0; i < 100 && !r?.json.failed; i++) { await new Promise((n) => setTimeout(n, 30)); r = await own(dead, LIST); } assert.equal(r.status, 200); assert.equal(r.json.reading, true); assert.match(r.json.failed, /^[A-Za-z_]+$/);
  const x = await desk(t); await x.ready(); const before = (await own(x, ONE('keep'))).text; await x.docs.reader.stop(); assert.equal((await own(x, ONE('keep'))).text, before, 'the last finished scan still answers');
});

test('DGM-T7 s6 each scan reads the definitions, the sources and the level again', async (t) => {
  const chain = plain('chain', { order: 3, kind: 'process', use: ['chain'], files: { chain: '~/h/skill.md' }, boxes: [], place: [[['start', 'rewrite'], ['plan'], ['check', 'context'], ['build', 'test'], ['run'], ['review', 'final', 'rework', 'end']]] });
  const x = await desk(t, { defs: { ...DEFS, chain }, files: { 'h/skill.md': skillText() }, docs: { flows: { skill: '~/h/skill.md' } } }).catch((e) => { throw e; }); const stamp = (await x.ready()).stamp;
  x.def('keep', { ...DEFS.keep, title: 'Keepers two' }); await x.again(LIST, (r) => r.list[0].title === 'Keepers two'); assert.equal((await own(x, '/api/docs?peek=1')).json.stamp, stamp, 'the map did not change, so the page must ask for the diagrams by itself');
  const models = (g, id) => boxOf(g, id).rows.map((r) => r.text).join(' '); const l2 = (await own(x, ONE('chain'))).json; assert.match(models(l2, 'plan'), /r1: fable/); assert.match(models(l2, 'review'), /fable/); x.setWord('medium'); const m = await x.again(ONE('chain'), (g) => !/fable/.test(models(g, 'review'))); assert.match(models(m, 'build'), /sonnet/);
  x.put('h/a.md', '# A\nno more\n'); const g = await x.again(ONE('keep'), (r) => codeOf(boxOf(r, 'a')) !== null); assert.equal(codeOf(boxOf(g, 'a')), 'unproven'); rmSync(join(x.root, 'graphs/other.json')); await x.again(LIST, (r) => r.list.length === 2); assert.deepEqual(code(await own(x, ONE('other'))), [404, 'not_found']);
});

test('DGM-T7 s7 a command that hangs costs the scan 4 s at most, and only its own rows', { timeout: 40_000 }, async (t) => {
  const git = Object.fromEntries(['one', 'two', 'three'].map((r) => [r, { repo: `~/${r}`, ref: 'main', path: 'a.sh' }])); const def = plain('keep', { files: { a: '~/h/a.md', ...git }, boxes: [{ id: 'a', title: 'A', file: 'a', read: { line: 'proof one' }, rows: [{ id: 'when', read: { cron: 'x/keep.sh' } }, { id: 'ok', text: 'fine' }] }] });
  const x = await desk(t, { defs: { keep: def } }); await x.ready(); const g0 = (await own(x, ONE('keep'))).json; assert.equal(codeOf(rowOf(g0, 'a', 'when')), null); write(x.root, 'bin/crontab-made-up', '#!/bin/sh\nexec sleep 30\n'); const t0 = Date.now(); const g = await x.again(ONE('keep'), (r) => codeOf(rowOf(r, 'a', 'when')) !== null); assert.equal(codeOf(rowOf(g, 'a', 'when')), 'unread'); assert.ok(Date.now() - t0 < 7000, `${Date.now() - t0} ms`); assert.equal(codeOf(boxOf(g, 'a')), null);
});

// MOD-T80 [sev:high] Dev Desk T-0425: the docs as a module: its def, its start and its end.
// Owner words: every outside link of the desk is a module; connect and disconnect on the page.
// s1 defineModule takes the def. s2 legacy on three configs, the same answer as docsEnabled of today. s3 test() good and bad.
// s4 start, stop, start again: the worker thread is gone. s5 the part has only names of PARTS. s6 the values of the page reach the
// docs, the file wins. s7 a thread that the reader made is handed to the registry.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PARTS, claimOf, defineModule } from '../src/modules/contract.mjs';
import { docsEnabled } from '../src/server.mjs';
import { fakeCtx, leftAfter, nothingLeft, openModules } from './mod-kit.mjs';

const load = async () => (await import('../src/modules/docs/index.mjs')).default;
// A made-up folder with one file, and the config that shows it.
function desk(more = {}) {
  const base = fakeCtx(), root = join(base.home, 'notes'); mkdirSync(root, { recursive: true }); writeFileSync(join(root, 'one.md'), '# One\n');
  const docs = { enabled: true, homes: [{ id: 'notes', label: 'Notes', kind: 'repo', root, include: ['**/*.md'] }] };
  return { root, base: { ...base, config: { docs: { ...docs, ...more } } } };
}

test('MOD-T80 s1 defineModule takes the def', async () => {
  const d = defineModule(await load()); assert.equal(d.kind, 'docs'); assert.deepEqual(d.tabs.map((t) => [t.id, t.script]), [['docsTab', undefined]]);
  for (const [m, p] of [['GET', '/api/docs'], ['GET', '/api/docs/map'], ['GET', '/api/docs/file'], ['GET', '/api/docs/flows'], ['GET', '/api/docs/graphs'], ['GET', '/api/docs/graph'], ['GET', '/api/docs/names'], ['POST', '/api/docs/names'], ['POST', '/api/docs/save']])
    assert.deepEqual(claimOf([d], m, p), { kind: 'docs', off: null }, `${m} ${p}`);
});

test('MOD-T80 s2 an old config says on or off as it does today', async () => {
  const d = await load();
  for (const c of [{}, { docs: {} }, { docs: { enabled: false } }, { docs: { enabled: true } }, { docs: { enabled: null } }, { docs: { enabled: 'yes' } }]) assert.equal(d.legacy(c, {}).on, docsEnabled(c), JSON.stringify(c));
  assert.equal(d.legacy({ docs: { refreshMs: 20000, graphs: { dir: '/made/up' } } }).values.refreshMs, 20000);
  assert.equal(d.legacy({ docs: { graphs: { dir: '/made/up' } } }).values.graphs, '/made/up');
});

test('MOD-T80 s3 the test says what is wrong and never the value', async () => {
  const d = await load(), good = desk(), vals = {};
  assert.deepEqual(await d.test(vals, good.base), { ok: true });
  const none = await d.test(vals, fakeCtx()); assert.equal(none.ok, false); assert.ok(none.why && none.fix);
  const gone = await d.test({ folders: ['/made-up/not-there'] }, fakeCtx()); assert.equal(gone.ok, false); assert.ok(!JSON.stringify(gone).includes('made-up'));
  const bad = await d.test({ refreshMs: 7 }, good.base); assert.equal(bad.ok, false); assert.match(bad.why, /docs\.refreshMs/);
});

test('MOD-T80 s4 after stop the worker thread is gone, and it starts again', async () => {
  const d = await load(), { base } = desk(), counts = [];
  const left = await leftAfter(async () => {
    const mods = openModules({ defs: [d], base }); await mods.startAll();
    for (let i = 0; i < 2; i++) {
      assert.equal(mods.state('docs'), 'on'); const docs = mods.part('docs').docs;
      assert.equal(docs.reader.status().started, false, 'no thread before the first look');
      docs.reader.peek(); assert.equal(docs.reader.status().started, true); counts.push((await docs.reader.ready()).count);
      assert.equal(mods.list()[0].status.ok, true);
      assert.equal((await mods.disconnect('docs')).ok, true); assert.equal(mods.part('docs'), null); assert.equal(docs.reader.status().started, false);
      docs.reader.peek(); assert.equal(docs.reader.status().started, false, 'a late look starts no thread');
      await mods.connect('docs');
    }
    await mods.stopAll();
  });
  assert.deepEqual(counts, [1, 1]); assert.equal(nothingLeft(left), null);
});

test('MOD-T80 s5 the part has only the names of today', async () => {
  const d = await load(), mods = openModules({ defs: [d], base: desk().base }); await mods.startAll();
  assert.deepEqual(Object.keys(mods.part('docs')), PARTS.docs);
  assert.equal(mods.parts(true).docs, null); assert.equal(mods.parts(true).docsThere, true); assert.ok(mods.parts().docs); await mods.stopAll();
});

test('MOD-T80 s6 a folder of the page is shown; a folder of the file wins', async () => {
  const d = await load(), { base, root } = desk(), other = join(base.home, 'other'); mkdirSync(other); for (const f of ['a.md', 'b.md']) writeFileSync(join(other, f), '# x\n');
  const count = async (config) => { const mods = openModules({ defs: [d], base: { ...base, config }, want: { docs: true }, values: { docs: { folders: [other] } } }); await mods.startAll(); const n = (await mods.part('docs').docs.reader.ready()).count; await mods.stopAll(); return n; };
  assert.equal(await count({}), 2); assert.equal(await count(base.config), 1, root);
});

test('MOD-T80 s7 the thread is handed to the registry', async () => {
  const d = await load(), { base } = desk(), kids = [];
  const got = await d.start({ ...base, values: {}, child: (k) => { kids.push(k); return k; }, log() {} });
  got.part.docs.reader.peek(); assert.equal(kids.length, 1); assert.equal(typeof kids[0].terminate, 'function'); await got.stop();
});

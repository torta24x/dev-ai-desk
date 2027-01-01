// MOD-T103 [sev:mid] Dev Desk T-0425: the example of docs/modules.md is a module that runs, and the page says what the contract says.
// Owner words (2027-01-01, verbatim): "anyone can start using it"
// s1 the example is at most 20 lines and defineModule takes it; s2 legacy on three configs; s3 test() good and bad
// s4 start, stop, start again, nothing left; s5 the part; s6 it counts, answers only while on, and starts from the number of the config
// s7 the words of the page: the four states, the field types, the keys of a module, the times of the limits; plain ASCII; its links lead somewhere
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { checkStarted, defineModule, FIELD_TYPES, LIMITS, STATES } from '../src/modules/contract.mjs';
import { findModules } from '../src/modules/registry.mjs';
import { fakeCtx, leftAfter, nothingLeft, openModules } from './mod-kit.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), PAGE = join(ROOT, 'docs', 'modules.md');
const text = existsSync(PAGE) ? readFileSync(PAGE, 'utf8') : '';
const blocks = [...text.matchAll(/```js\n([\s\S]*?)```/g)].map((m) => m[1]);
// The example as a reader would place it: src/modules/<kind>/index.mjs beside the contract.
async function example(t) {
  assert.equal(blocks.length, 1, 'docs/modules.md has one js block');
  const dir = mkdtempSync(join(tmpdir(), 'mod-t103-')); t.after(() => rmSync(dir, { recursive: true, force: true })); mkdirSync(join(dir, 'modules', 'mytime'), { recursive: true });
  copyFileSync(join(ROOT, 'src', 'modules', 'contract.mjs'), join(dir, 'modules', 'contract.mjs')); const file = join(dir, 'modules', 'mytime', 'index.mjs'); writeFileSync(file, blocks[0]);
  return (await import(pathToFileURL(file).href)).default;
}
const ON = { counter: { enabled: true, startAt: 5 } };
const open = (def, config = ON) => openModules({ defs: [def], base: fakeCtx({ config }) });
const ask = async (mods, def) => { const off = mods.gate('GET', '/api/m/mytime/'); return off ?? def.handle({ method: 'GET', path: '/api/m/mytime/', query: {}, who: 'owner', isOwner: true, body: null }); };

test('MOD-T103 s1 the example is short, and defineModule takes it', async (t) => {
  const def = await example(t); assert.ok(blocks[0].trim().split('\n').length <= 20, `${blocks[0].trim().split('\n').length} lines`); assert.equal(defineModule(def).kind, 'mytime');
});

test('MOD-T103 s2 an old config: no block, off, on', async (t) => {
  const def = await example(t); assert.equal(def.legacy({}).on, false); assert.equal(def.legacy({ counter: { enabled: false } }).on, false); assert.deepEqual(def.legacy(ON), { on: true, values: { startAt: 5 } });
});

test('MOD-T103 s3 the button Test', async (t) => {
  const def = await example(t), ctx = fakeCtx(); assert.deepEqual(await def.test({ startAt: 3 }, ctx), { ok: true }); assert.deepEqual(await def.test({}, ctx), { ok: true });
  const bad = await def.test({ startAt: 'x' }, ctx); assert.equal(bad.ok, false); assert.ok(bad.why && bad.fix); assert.equal(ctx.exec.count(), 0);
});

test('MOD-T103 s4 start, stop and start again leave nothing', async (t) => {
  const def = await example(t); let timers = null;
  const left = await leftAfter(async () => { const mods = open(def); await mods.startAll(); assert.equal(mods.state('mytime'), 'on'); await mods.disconnect('mytime'); assert.equal(mods.state('mytime'), 'off'); await mods.connect('mytime'); assert.equal(mods.state('mytime'), 'on'); await mods.stopAll(); });
  assert.equal(nothingLeft(left), null);
  const keep = open(def); t.after(() => keep.stopAll()); timers = await leftAfter(() => keep.startAll(), { settleMs: 50 }); assert.match(nothingLeft(timers) ?? '', /^intervals: 60000 ms/, 'the timer is there while it is on');
});

test('MOD-T103 s5 what start gives', async (t) => {
  const def = await example(t), got = checkStarted('mytime', await def.start({ ...fakeCtx(), values: {}, every: () => {} })); assert.equal(got.part, null); assert.equal(got.status().ok, true); await got.stop();
});

test('MOD-T103 s6 it counts while it is on, and answers 404 while it is off', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] }); const def = await example(t), mods = open(def); assert.equal((await ask(mods, def)).status, 404);
  await mods.startAll(); assert.deepEqual(await ask(mods, def), { status: 200, body: { minutes: 5 } });
  for (const minutes of [6, 7]) { t.mock.timers.tick(60_000); await new Promise((r) => setImmediate(r)); assert.deepEqual((await ask(mods, def)).body, { minutes }); }
  assert.equal(mods.list()[0].status.note, '7 minutes'); await mods.disconnect('mytime'); assert.equal((await ask(mods, def)).status, 404);
  t.mock.timers.tick(300_000); await mods.connect('mytime'); assert.deepEqual((await ask(mods, def)).body, { minutes: 5 }); await mods.stopAll();
});

test('MOD-T103 s7 the page says what the contract says', async (t) => {
  const def = await example(t); assert.doesNotMatch(text, /[^\x0a\x20-\x7e]/, 'plain ASCII');
  assert.deepEqual([...text.matchAll(/^\| `(off|starting|on|failed|[a-z]+)` \| [^|]+ \| [^|]+ \|$/gm)].map((m) => m[1]), [...STATES]);
  const types = /`type` is one of ([^.]+)\./.exec(text)?.[1] ?? ''; assert.deepEqual([...types.matchAll(/`(\w+)`/g)].map((m) => m[1]), [...FIELD_TYPES]);
  for (const key of ['kind', 'needs', 'uses', 'fields', 'secrets', 'legacy', 'test', 'start', 'jobs', 'tabs', 'handle', 'data']) { assert.match(text, new RegExp(`^\\| \`${key}\\b`, 'm'), key); assert.ok(key in def || ['handle', 'legacy'].includes(key), key); }
  for (const [ms, re] of [[LIMITS.startMs, /at most (\d+) seconds \|/], [LIMITS.stopMs, /`stop\(\)` [^\n]* ends in (\d+) seconds/], [LIMITS.testMs, /changes nothing and ends in (\d+) seconds/]]) assert.equal(Number(re.exec(text)?.[1]) * 1000, ms, String(re));
  for (const [, to] of text.matchAll(/\]\(([^)#\s]+)[^)\s]*\)/g)) assert.ok(existsSync(join(ROOT, 'docs', to)), to);
  for (const [, f] of text.matchAll(/`((?:src|test)\/[\w./-]+\.mjs)`/g)) assert.ok(existsSync(join(ROOT, f)), f);
});

test('MOD-T103 s8 the table of the fields is the fields of the modules', async () => {
  const { defs } = await findModules(), rows = [...text.matchAll(/^\| `([a-z-]+)` \|[^|]*\| ([^|]+) \|([^|]*)\|$/gm)].map(([, kind, names, keys]) => ({ kind, names: names.split(',').map((x) => x.trim()), keys: [...keys.matchAll(/`([^`]+)`/g)].map((m) => m[1]) }));
  for (const d of defs) {
    const mine = rows.filter((r) => r.kind === d.kind), want = d.fields.map((f) => [f.key, f.configKey ?? 'page only']); assert.ok(mine.length, `${d.kind} has no row`);
    const got = mine.flatMap((r) => (/^none/.test(r.names[0]) ? [] : r.names.map((n, i) => [n, r.keys.length === 1 && r.keys[0].endsWith('.') ? r.keys[0] + n : r.keys[i] ?? 'page only']))); const by = (a, b) => a[0].localeCompare(b[0]);
    assert.deepEqual(got.sort(by), want.sort(by), d.kind);
  }
});

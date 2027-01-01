// MOD-T7 [sev:critical] Dev Desk T-0425: a secret of a module is in no answer, no line, no row and no file in the clear, in no spelling.
// Owner words (2027-01-01, verbatim): "in hard way connected to our Q server, our Mac, our login IDs".
// s1 a module that puts its secret into everything it says (reason, fix, status, log, test): the marker is nowhere; the module itself reads it
// s2 a secret that comes in by a field or by connect is refused and is nowhere
// s3 the key file is gone: "not set", the module gets null, and nothing falls over
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { marker, spellings, tree } from './fixtures/connectors-desk.mjs';
import { mk, modulesDesk, row } from './fixtures/modules-desk.mjs';

const where = (m, texts) => { const all = spellings(m); return Object.entries(texts).filter(([, x]) => { const b = Buffer.isBuffer(x) ? x.toString('latin1') : String(x); return [...all].some((s) => b.includes(s)); }).map(([k]) => k); };
const files = (d) => tree(d.dataDir, join(d.top, 'keys'));

test('MOD-T7 s1 a module that talks too much', async (t) => {
  let seen = null, how = 'status'; const say = (v) => Buffer.from(v).toString('base64');
  const def = mk('notify', { secrets: [{ key: 'url', label: 'Address' }], test: async (_v, ctx) => ({ ok: false, why: `tried ${ctx.secret('url')}`, fix: say(ctx.secret('url')) }),
    start: (ctx) => { seen = ctx.secret('url'); ctx.log(`I have ${seen}`); if (how === 'throw') throw Object.assign(new Error(`cannot use ${seen}`), { fix: `try ${encodeURIComponent(seen)}` }); return { stop() { throw new Error(`stop ${seen}`); }, status: () => ({ ok: true, note: say(seen) }) }; } });
  const d = await modulesDesk(t, { defs: [def] }), m = marker(), got = {}; const keep = async (name, p) => { got[name] = (await p).text; };
  await keep('secret', d.act('notify', 'secret', { key: 'url', value: m })); await keep('test', d.act('notify', 'test')); await keep('on', d.act('notify', 'connect')); assert.equal(seen, m, 'the module reads it'); await keep('list', d.ask('GET', '/api/modules'));
  await keep('off', d.act('notify', 'disconnect')); await keep('list off', d.ask('GET', '/api/modules')); how = 'throw'; await d.act('notify', 'disconnect'); await keep('secret 2', d.act('notify', 'secret', { key: 'url', value: m })); await keep('throw', d.act('notify', 'connect')); await keep('list failed', d.ask('GET', '/api/modules'));
  assert.equal(d.modules.state('notify'), 'failed'); assert.match(got.test, /held a secret/); assert.deepEqual(where(m, { ...got, log: d.lines.join('\n'), audit: JSON.stringify(d.modulesDoor.audit.last(50)), ...files(d) }), []);
  assert.ok(d.lines.length > 0 && Object.keys(files(d)).some((f) => /module-secrets\.json$/.test(f)));
});
test('MOD-T7 s2 a secret in the wrong box', async (t) => {
  const d = await modulesDesk(t, { defs: [mk('docs', { fields: [{ key: 'root', label: 'Folder', type: 'text' }] })] }), m = `${'gh'}p_${'A1b2C3d4'.repeat(5)}`, got = {};
  got.values = (await d.act('docs', 'connect', { values: { root: m } })).text; got.deep = (await d.act('docs', 'test', { values: { root: [m] } })).text; got.key = (await d.act('docs', 'connect', { values: { [m]: 'x' } })).text; got.kind = (await d.ask('POST', `/api/modules/${m}/connect`, {})).text;
  assert.match(got.values, /secret_here/); assert.deepEqual(where(m, { ...got, log: d.lines.join('\n'), audit: JSON.stringify(d.modulesDoor.audit.last(50)), ...files(d) }), []);
});
test('MOD-T7 s3 without its key file a secret is not set', async (t) => {
  let seen = 'nothing'; const d = await modulesDesk(t, { defs: [mk('notify', { secrets: [{ key: 'url', label: 'Address' }], start: (ctx) => { seen = ctx.secret('url'); return { stop() {}, status: () => ({ ok: true }) }; } })] });
  await d.act('notify', 'secret', { key: 'url', value: marker() }); rmSync(join(d.top, 'keys'), { recursive: true }); assert.equal(row(await d.list(), 'notify').secrets[0].set, false); await d.act('notify', 'connect'); assert.equal(seen, null); assert.equal(d.modules.state('notify'), 'on');
});

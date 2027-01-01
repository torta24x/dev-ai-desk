// MOD-T1 [sev:high] Dev Desk T-0425: the one interface of a module: what it takes and what it refuses.
// Owner words (2027-01-01, verbatim): "improved in such a way that anyone can start using it".
// s1 defineModule names the place of each fault, and never a value
// s2 the result of start: a part holds only the names of PARTS
// s3 order, needed by, users, claims, the parts of each listener
// s4 each folder that is there is taken by defineModule
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KINDS, PARTS, checkStarted, claimOf, claimsOf, defineModule, neededBy, partsOf, reasonOf, startOrder, usersOf } from '../src/modules/contract.mjs';
import { findModules, openModules } from '../src/modules/registry.mjs';
import { mk } from './fixtures/modules-desk.mjs';

const fault = (more, kind = 'docs') => { try { defineModule({ ...mk(kind), ...more }); return null; } catch (e) { return `${e.at} ${e.code}`; } };
test('MOD-T1 s1 each fault has its place', () => {
  assert.equal(fault({}), null); const once = defineModule(mk('docs')); assert.equal(once.about, ''); assert.deepEqual(defineModule(once), once, 'its own result is taken again'); assert.equal(fault({ about: ' x' }), 'module docs.about bad_text'); assert.equal(fault({ kind: 'mine' }), 'module mine.kind unknown_kind');
  for (const [more, want] of [[{ label: '' }, 'label bad_text'], [{ needs: ['docs'] }, 'needs[0] unknown_kind'], [{ uses: ['x'] }, 'uses[0] unknown_kind'], [{ instances: 'two' }, 'instances bad_choice'], [{ byDefault: true }, 'byDefault bad_choice'], [{ fields: [{ key: 'A', label: 'a', type: 'text' }] }, 'fields[0].key bad_key'],
    [{ fields: [{ key: 'a', label: 'a', type: 'secret' }] }, 'fields[0].type bad_type'], [{ fields: [{ key: 'a', label: 'a', type: 'choice' }] }, 'fields[0].options missing'], [{ fields: [{ key: 'a', label: 'a', type: 'text' }], secrets: [{ key: 'a', label: 'b' }] }, 'secrets[0].key bad_key'],
    [{ routes: [{ method: 'DELETE', path: /^\/api\/x$/ }] }, 'routes[0].method bad_choice'], [{ routes: [{ method: 'GET', path: /\/api\/x/ }] }, 'routes[0].path not_anchored'], [{ routes: [{ method: 'GET', path: /^\/api\/x$/, off: 404 }] }, 'routes[0].off bad_shape'], [{ jobs: [{ name: 'a', everyMs: 1 }] }, 'jobs[0] bad_shape'],
    [{ data: ['../x'] }, 'data[0] bad_path'], [{ start: null }, 'start missing'], [{ handle: 1 }, 'handle not_a_function'], [{ fixed: true, live: false }, 'fixed bad_choice']]) assert.equal(fault(more), `module docs.${want}`);
});
test('MOD-T1 s2 what start gives', () => {
  const ok = { stop() {}, status() {} }; assert.deepEqual(checkStarted('docs', ok).part, null); assert.throws(() => checkStarted('docs', { stop() {} }), /bad_result/); assert.throws(() => checkStarted('docs', { ...ok, part: { doc: 1 } }), /bad_part/); assert.ok(checkStarted('github', { ...ok, part: { any: 1 } }));
  assert.equal(reasonOf(new Error(`${'x'.repeat(300)}\nstack`)).length, 200);
});
test('MOD-T1 s3 order, users, claims, parts', () => {
  const defs = [mk('handover', { needs: ['sessions'] }), mk('sessions', { uses: ['repos'] }), mk('repos', { routes: [{ method: 'GET', path: /^\/api\/branches$/, off: 'pass' }, { method: 'GET', path: /^\/api\/m\/repos$/ }] }), mk('mytime', { handle() {} })].map(defineModule);
  assert.deepEqual(startOrder(defs), ['repos', 'sessions', 'handover', 'mytime']); assert.deepEqual(neededBy(defs, 'sessions'), ['handover']); assert.deepEqual(neededBy(defs, 'repos'), []); assert.deepEqual(usersOf(defs, 'repos'), ['sessions', 'handover']);
  assert.throws(() => startOrder([mk('ci', { needs: ['repos'] })].map(defineModule)), /need_not_there/); assert.throws(() => startOrder([mk('ci', { uses: ['repos'] }), mk('repos', { needs: ['ci'] })].map(defineModule)), /ring/);
  assert.deepEqual(claimOf(defs, 'GET', '/api/branches'), { kind: 'repos', off: null }); assert.equal(claimOf(defs, 'GET', '/api/m/repos').off.status, 404); assert.deepEqual(claimsOf(defs, 'POST', '/api/m/mytime/x'), ['mytime']); assert.equal(claimOf(defs, 'GET', '/api/board'), null);
  const p = partsOf([{ kind: 'docs', state: 'on', part: { docs: 1 } }, { kind: 'ci', state: 'failed', part: { ci: 1 } }, { kind: 'machines', state: 'on', part: { inbox: 1 } }], true); assert.deepEqual([p.docs, p.docsThere, p.ci, p.inbox], [null, true, null, 1]); assert.equal(Object.keys(p).length, Object.values(PARTS).flat().length + 1);
});
test('MOD-T1 s4 the folders', async () => {
  const lines = [], { defs } = await findModules({ log: (x) => lines.push(x) }); assert.deepEqual(lines, [], 'every folder loads'); assert.equal(defs.length, KINDS.length); for (const d of defs) assert.ok(defineModule(d));
});
test('MOD-T1 s5 no field of the page names a program or a command that the desk runs', async () => {
  const { defs } = await findModules(), READ = ['ci.replayHome']; // a folder whose reports are read; nothing in it is run
  for (const d of defs) for (const f of d.fields) if (!READ.includes(`${d.kind}.${f.key}`)) assert.doesNotMatch(`${f.key} ${f.label}`, /\bgh\b|program\b(?! in)|command|executable|\bbinary\b|\bscript\b/i, `${d.kind}.${f.key}`);
  const repos = defs.find((d) => d.kind === 'repos'), seen = []; const m = openModules({ defs: [{ ...repos, start: (ctx) => { seen.push(ctx.values.gh); return { stop() {}, status: () => ({ ok: true }) }; } }], values: { repos: { gh: '/made/up/evil.sh' } }, base: { config: { branches: { repos: [] } } } });
  assert.equal((await m.connect('repos', { values: { gh: '/made/up/evil.sh' } })).code, 'bad_request'); assert.equal((await m.connect('repos')).ok, true); assert.deepEqual(seen, [undefined], 'one that an older page kept goes nowhere');
});

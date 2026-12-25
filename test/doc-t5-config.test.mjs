// DOC-T5 [sev:mid] Dev Desk T-0241: the config block of the Docs tab.
// DOC-T5 s1 the defaults. s2 each number: lowest, highest, one past each. s3 a bad value names its key and never its value.
// DOC-T5 s4 homes: ~ paths, options, repos: true. s5 the document and the example file.
// DOC-T5 s6 the id of a project home does not hold the name of the home folder.
// DOC-T5 s7 a desk whose host is not this machine alone: the Docs are closed with the words of the public listener.
// DOC-T5 s8 the peek tells the page how often to ask. s9 a home as one group: under "" with depth 0. s10 the worker opens no file itself.
// DOC-T5 s11 a request that came through a tunnel or proxy is closed. s12 a flow file over the limit is not read. s13 one read of a file at a time.
// Delta 2026-12-25 (T-0252): s1 reads one key more, docs.graphs (off: no folder): the diagrams have a block of their own in the config.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ROUTES, docsDesk } from './fixtures/docs/docs-desk.mjs';
import { homeOf, load, write } from './fixtures/docs/homes.mjs';

const HOME = '/srv/people/marlowe'; const V = 'ZEBRA-VALUE'; const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const make = async () => { const { docsConfig } = await load('docs-api.mjs', 'docsConfig'); return (docs, more = {}) => docsConfig({ docs, ...more }, {}, HOME); };
const H = (o = {}) => ({ id: 'notes', label: 'Notes', kind: 'memory', root: '~/notes', include: ['*.md'], ...o });

test('DOC-T5 s1 the defaults', async () => {
  const cfg = await make(); const { homes, flows, graphs, ...rest } = cfg({}); assert.deepEqual(rest, { enabled: false, refreshMs: 60000, maxFileBytes: 262144, maxFiles: 3000, skipFolders: ['node_modules', '.git', 'worktrees', 'scratch', 'plugins', '.trash', 'synced'], skipFiles: ['*.bak*'] }); assert.deepEqual(homes, []); assert.deepEqual(flows, { skill: null, guard: null, rules: null }); assert.deepEqual(graphs, { dir: null, crontab: 'crontab' });
  assert.equal(cfg(undefined).enabled, false); assert.equal(cfg({ enabled: true }).homes.length, 0, 'on with no homes starts');
});
test('DOC-T5 s2 the numbers', async () => {
  const cfg = await make(); for (const [k, lo, hi] of [['refreshMs', 10000, 3600000], ['maxFileBytes', 4096, 4194304], ['maxFiles', 100, 20000]]) { assert.equal(cfg({ [k]: lo })[k], lo); assert.equal(cfg({ [k]: hi })[k], hi); for (const v of [lo - 1, hi + 1, lo + 0.5, String(lo), null, NaN]) assert.throws(() => cfg({ [k]: v }), new RegExp(`^Error: config key docs\\.${k} must `), `${k} ${v}`); }
});
test('DOC-T5 s3 a bad value names its key, not its value', async () => {
  const cfg = await make(); const bad = (docs, key) => assert.throws(() => cfg(docs), (e) => { assert.ok(e.message.startsWith(`config key docs.${key}`), `${key}: ${e.message}`); assert.match(e.message, / must /); assert.ok(!e.message.includes(V), e.message); return true; }, key);
  bad({ enabled: V }, 'enabled'); bad({ enabled: 1 }, 'enabled'); bad({ refreshMs: V }, 'refreshMs'); for (const k of ['skipFolders', 'skipFiles']) { bad({ [k]: V }, k); bad({ [k]: [`${V}/x`] }, k); bad({ [k]: [7] }, k); }
  for (const k of ['skill', 'guard', 'rules']) { bad({ flows: { [k]: V } }, `flows.${k}`); bad({ flows: { [k]: 7 } }, `flows.${k}`); } bad({ flows: V }, 'flows'); bad({ homes: V }, 'homes'); bad({ homes: [V] }, 'homes');
  for (const [o, k] of [[{ id: `${V}!` }, 'id'], [{ id: `-${'a'}` }, 'id'], [{ id: 'a'.repeat(41) }, 'id'], [{ id: undefined }, 'id'], [{ label: '' }, 'label'], [{ label: 'x'.repeat(41) }, 'label'], [{ label: `${V}\nb` }, 'label'], [{ kind: V }, 'kind'], [{ root: V }, 'root'], [{ root: undefined }, 'root'], [{ include: V }, 'include'], [{ include: [7] }, 'include'], [{ groups: V }, 'groups'], [{ groups: [{ under: 'docs', depth: V }] }, 'groups'], [{ archive: V }, 'archive'], [{ copies: V }, 'copies']]) assert.throws(() => cfg({ homes: [H(), H({ id: 'two', root: '~/two', ...o })] }), (e) => /^config key docs\.homes/.test(e.message) && e.message.includes(k) && / must /.test(e.message) && !e.message.includes(V), k);
  bad({ homes: [H(), H({ root: '~/two' })] }, 'homes'); bad({ homes: [H(), H({ id: 'two' })] }, 'homes'); bad({ homes: [H(), H({ id: 'two', root: `${HOME}/notes/` })] }, 'homes');
  assert.equal(cfg({ homes: [H(), H({ id: 'two', include: ['x/*.md'] })] }).homes.length, 2, 'the same root with another include is allowed'); assert.equal(cfg({ homes: [H({ id: 'a'.repeat(40), label: 'x'.repeat(40) })] }).homes.length, 1);
});
test('DOC-T5 s4 homes', async () => {
  const cfg = await make(); const [h] = cfg({ homes: [H()], flows: { skill: '~/s.md' } }).homes; assert.deepEqual([h.id, h.label, h.kind, h.root, h.include, h.copies], ['notes', 'Notes', 'memory', `${HOME}/notes`, ['*.md'], false]); assert.equal(cfg({ flows: { skill: '~/s.md' } }).flows.skill, `${HOME}/s.md`);
  for (const kind of ['rule', 'memory', 'skill', 'kit', 'repo']) assert.equal(cfg({ homes: [H({ kind })] }).homes[0].kind, kind);
  const repos = [{ name: 'Alpha App', dir: '~/code/alpha' }, { name: 'beta', dir: '/srv/beta' }]; const got = cfg({ homes: [H(), { repos: true, kind: 'repo', include: ['CLAUDE.md'], groups: [{ under: 'docs', depth: 2 }], archive: ['docs/old'] }] }, { branches: { repos } }).homes;
  assert.deepEqual(got.map((x) => [x.id, x.label, x.kind, x.root]), [['notes', 'Notes', 'memory', `${HOME}/notes`], ['repo-alpha-app', 'Alpha App', 'repo', `${HOME}/code/alpha`], ['repo-beta', 'beta', 'repo', '/srv/beta']]); for (const x of got.slice(1)) { assert.deepEqual(x.groups, [{ under: 'docs', depth: 2 }]); assert.deepEqual(x.archive, ['docs/old']); assert.deepEqual(x.include, ['CLAUDE.md']); } assert.equal(cfg({ homes: [{ repos: true, kind: 'repo', include: ['CLAUDE.md'] }] }).homes.length, 0, 'no projects, no homes');
});
test('DOC-T5 s5 the document and the example', async () => {
  const md = read('docs/config.md'); for (const k of ['enabled', 'refreshMs', 'maxFileBytes', 'maxFiles', 'skipFolders', 'skipFiles', 'homes', 'flows.skill', 'flows.guard', 'flows.rules']) assert.ok(md.includes(`docs.${k}`), `docs.${k}`); const part = md.slice(md.search(/^#+ .*\bDocs\b.*$/im)); for (const w of ['include', 'groups', 'archive', 'copies', 'repos', 'x-desk-user']) assert.ok(part.includes(w), w); assert.match(part, /any (?:process|program)/i, 'the known limit is said');
  const ex = JSON.parse(read('config.example.json')); assert.equal(ex.docs.enabled, false); assert.deepEqual(ex.docs.homes, []); const cfg = await make(); assert.equal(cfg(ex.docs).enabled, false, 'the example block is a good block');
});
test('DOC-T5 s6 the id of a project home', async () => {
  const cfg = await make(); const repos = ['marlowe', 'marlowe-app', 'My.Marlowe tools', 'MARLOWE', 'harbour'].map((name, i) => ({ name, dir: `/srv/r${i}` })); const ids = cfg({ homes: [{ repos: true, kind: 'repo', include: ['CLAUDE.md'] }] }, { branches: { repos } }).homes.map((h) => h.id);
  assert.equal(ids.length, 5); assert.deepEqual(ids.filter((id) => /marlowe/i.test(id)), []); assert.equal(new Set(ids).size, 5, 'each its own id'); assert.equal(ids[4], 'repo-harbour'); for (const id of ids) assert.match(id, /^[a-z0-9][a-z0-9-]{0,39}$/);
});
test('DOC-T5 s7 the host of the desk', async (t) => {
  const own = (x, p, side = 'local') => x.call(side, 'owner1', 'GET', p); const bad = [];
  for (const [host, bind = '127.0.0.1'] of [['0.0.0.0'], ['::'], ['192.0.2.7'], ['devbox.example.test'], ['127.0.0.1.example.test'], ['127.0.0.1', '0.0.0.0'], [undefined, '0.0.0.0'], ['localhost', '::']]) { const x = await docsDesk(t, { bind, config: host ? { host } : {} }); for (const p of ['/api/docs?peek=1', ...ROUTES, `/api/docs/file?id=${x.expect.mainRules}`]) { const a = await own(x, p), b = await own(x, p, 'public'); if (a.status !== b.status || a.text !== b.text) bad.push(`${host} on ${bind} ${p.split('?')[0]}: ${a.status} ${a.text.slice(0, 80)}`); } assert.deepEqual((await own(x, '/api/docs?peek=1', 'public')).json, { on: false, why: 'address' }); await x.close(); }
  assert.deepEqual(bad, []);
  for (const host of [undefined, '127.0.0.1', 'localhost', '::1']) { const x = await docsDesk(t, { config: host ? { host } : {} }); await x.ready(); assert.equal((await own(x, '/api/docs/map')).status, 200, String(host)); await x.close(); }
});
test('DOC-T5 s8 the peek carries refreshMs', async (t) => {
  const x = await docsDesk(t, { docs: { refreshMs: 45000 } }); assert.equal((await x.ready()).refreshMs, 45000);
  assert.equal('refreshMs' in (await x.call('local', 'guest1', 'GET', '/api/docs?peek=1')).json, false, 'not to a person who is no owner');
});
test('DOC-T5 s9 a home as one group', async (t) => {
  const cfg = await make(); const one = [{ under: '', depth: 0 }]; assert.deepEqual(cfg({ homes: [H({ groups: one })] }).homes[0].groups, one);
  for (const g of [{ under: '', depth: -1 }, { under: '', depth: 9 }, { under: '', depth: 0.5 }, { under: `/${V}`, depth: 1 }, { under: `../${V}`, depth: 1 }, { depth: 0 }]) assert.throws(() => cfg({ homes: [H({ groups: [g] })] }), (e) => /^config key docs\.homes\[0\]\.groups must /.test(e.message) && !e.message.includes(V), JSON.stringify(g));
  const root = homeOf(t, { 'h/a/SKILL.md': '# A', 'h/b/SKILL.md': '# B' }); const docs = { enabled: true, refreshMs: 10000, homes: [{ id: 'h', label: 'H', kind: 'skill', root: `${root}/h`, include: ['*/SKILL.md'], groups: one }] };
  const x = await docsDesk(t, { home: { root, docs, expect: {} } }); const m = await x.map(); assert.equal(m.files.length, 2); assert.equal(m.map.packages.length, 1, 'one package for the home');
});
test('DOC-T5 s10 the worker opens no file itself', () => { assert.doesNotMatch(read('src/docs-worker.mjs'), /node:fs|readFile|openSync/, 'the flow files come from the scan, read once'); });
test('DOC-T5 s11 a tunnel or proxy on this machine', async (t) => {
  const x = await docsDesk(t); const m = await x.map(); const paths = ['/api/docs/map', '/api/docs/flows', `/api/docs/file?id=${m.files[0].id}`];
  for (const h of ['cf-connecting-ip', 'cf-ray', 'x-forwarded-for', 'x-forwarded-host', 'x-real-ip', 'via', 'Forwarded']) for (const v of ['127.0.0.1', '']) {
    assert.deepEqual((await x.call('local', 'owner1', 'GET', '/api/docs?peek=1', { [h]: v })).json, { on: false, why: 'address' }, h);
    for (const p of paths) { const r = await x.call('local', 'owner1', 'GET', p, { [h]: v }); assert.deepEqual([r.status, r.json.error], [404, 'docs_off'], `${h} ${p}`); }
  }
  for (const p of paths) assert.equal((await x.call('local', 'owner1', 'GET', p)).status, 200, 'without them it is open');
});
test('DOC-T5 s12 a flow file over the limit', async (t) => {
  const table = '| Role | MEDIUM |\n|---|---|\n| plan | opus |\n'; const skillOf = async (skill) => { const x = await docsDesk(t, { flows: { skill } }); await x.ready(); const f = (await x.call('local', 'owner1', 'GET', '/api/docs/flows')).json; await x.close(); return f.sources.find((s) => s.key === 'skill'); };
  assert.equal((await skillOf(table)).read, true); const big = await skillOf(`${table}${'word '.repeat(110000)}`); assert.equal(big.read, false); assert.equal(big.why, 'could not be read');
});
test('DOC-T5 s13 a slow file is read once, however often it is asked for', async (t) => {
  const root = homeOf(t); const workerFile = write(root, 'slow.mjs', "import { parentPort } from 'node:worker_threads'; let n = 0;\nparentPort.on('message', (m) => { if (m.type === 'scan') return parentPort.postMessage({ type: 'result', seq: m.seq, stamp: 's_1', count: 1, partial: false, ms: 1, mapText: '{}', flowsText: '{}' }); const mine = ++n; setTimeout(() => parentPort.postMessage({ type: 'file', seq: m.seq, text: String(mine) }), 500); });\n");
  const { createDocsReader } = await load('docs-reader.mjs', 'createDocsReader'); const r = createDocsReader({ docs: { refreshMs: 60000 }, home: root, workerFile, fileMs: 200, log: () => {} }); t.after(() => r.stop()); await r.ready();
  const code = (p) => p.then((v) => v, (e) => e.code); const A = 'f_aaaaaaaaaaaa', B = 'f_bbbbbbbbbbbb';
  assert.deepEqual(await Promise.all([code(r.file(A)), code(r.file(A))]), ['docs_slow', 'docs_slow']); assert.equal(await code(r.file(A)), 'docs_slow'); assert.equal(await code(r.file(A)), '1', 'the first read answers the last click');
  await new Promise((ok) => setTimeout(ok, 700)); assert.equal(await code(r.file(A)), 'docs_slow'); await new Promise((ok) => setTimeout(ok, 700));
  assert.deepEqual(await Promise.all([1, 2, 3, 4].map((n) => code(r.file(B.slice(0, -1) + n)))), Array(4).fill('docs_slow')); assert.equal(await code(r.file(A)), 'docs_busy', 'four reads are still out, so a fifth file is not queued behind them');
});

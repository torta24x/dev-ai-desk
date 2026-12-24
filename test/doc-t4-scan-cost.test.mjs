// DOC-T4 [sev:high] Dev Desk T-0241: the Docs scan never holds the desk, reads only what changed, and runs only when asked.
// Owner words (T-0215, the reason for the worker): the desk froze while a scan ran inside a request.
// DOC-T4 s1 1000 files and 20 MB: the main thread waits 20 ms at most during the first scan, the map and file requests.
//   Pairs of windows: a quiet one, then the busy one. A pair counts when its quiet window stayed at 8 ms or under. None counts = skipped, not a pass.
// DOC-T4 s2 an unchanged tree opens no file; one touched file is one read. s3 no request = no scan.
// DOC-T4 s4 a stopped worker is started again, and the last result still answers.
// DOC-T4 s5 the map goes out byte for byte as the worker wrote it; the flows get inForce put in front as text.
// DOC-T4 s6 the peek and the map never wait for the scan. s7 over 4 waiting reads = docs_busy; a read over its time = docs_slow.
// DOC-T4 s8 hostile files: 8 MB of names in a small heap, long lines, and one bad file never stops the scan.
import { test } from 'node:test';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import assert from 'node:assert/strict';
import { appendFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { join } from 'node:path';
import { docsDesk } from './fixtures/docs/docs-desk.mjs';
import { homeOf, load, makeHomes, scan, spied, write } from './fixtures/docs/homes.mjs';

const PEEK = '/api/docs?peek=1', MAP = '/api/docs/map'; const own = (x, p, h) => x.call('local', 'owner1', 'GET', p, h);
// A worker made up by the test: `on` is the body of its message handler (m = the message, n = the scans so far, out(o) = answer).
const stub = (root, on) => write(root, `stub-${Math.abs(on.length * 31 + on.charCodeAt(on.length >> 1))}.mjs`, `import { parentPort } from 'node:worker_threads';\nlet n = 0; const out = (o) => parentPort.postMessage(o); const result = (m, o = {}) => out({ type: 'result', seq: m.seq, stamp: 's_00000001', count: n, partial: false, ms: 1, mapText: '{"on":true}', flowsText: '{"on":true}', ...o });\nparentPort.on('message', (m) => { if (m.type === 'scan') n++; ${on} });\n`);
const reader = async (t, workerFile, home, more = {}) => { const { createDocsReader } = await load('docs-reader.mjs', 'createDocsReader'); const r = createDocsReader({ docs: { refreshMs: 400, homes: [], flows: {}, skipFolders: [], skipFiles: [], maxFiles: 100, maxFileBytes: 4096 }, home, workerFile, backoffMs: 20, log: () => {}, ...more }); t.after(() => r.stop()); return r; };
const until = async (fn, ms = 5000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await sleep(10); } };

test('DOC-T4 s1 the main thread waits 20 ms at most', { timeout: 300000 }, async (t) => {
  const root = homeOf(t); const made = makeHomes(root, { big: true }); assert.equal(made.expect.count, 1000); const h = monitorEventLoopDelay({ resolution: 2 }); h.enable(); t.after(() => h.disable()); const seen = [];
  await (async () => { const w = await docsDesk(t, { home: { root, ...made } }); await w.map(); await w.close(); })(); // the modules are loaded and warm
  for (let i = 0; i < 3; i++) {
    const x = await docsDesk(t, { home: { root, ...made } }); await own(x, '/api/people'); await sleep(300); h.reset(); await sleep(1500); const quiet = h.max / 1e6; h.reset();
    const first = await own(x, PEEK); assert.equal(first.json.reading, true); await x.ready(); const m = await own(x, MAP); assert.equal(m.status, 200); await Promise.all([x.expect.bigFile, x.expect.secretFile, x.expect.mainRules, x.expect.hub.id].map((id) => own(x, `/api/docs/file?id=${id}`))); await own(x, MAP, { 'accept-encoding': 'gzip' }); await sleep(100);
    const busy = h.max / 1e6; seen.push([Math.round(quiet * 10) / 10, Math.round(busy * 10) / 10]); await x.close(); if (quiet <= 8 && busy <= 20) break;
  }
  t.diagnostic(`quiet and busy, ms: ${JSON.stringify(seen)}`); const count = seen.filter(([q]) => q <= 8); if (!count.length) return t.skip('no quiet window: the machine is too busy to measure'); assert.ok(count.some(([, b]) => b <= 20), JSON.stringify(seen));
});
test('DOC-T4 s2 only what changed is read', async (t) => {
  const root = homeOf(t); const { docs } = makeHomes(root); const cache = new Map(); const opened = (seen) => seen.filter(([n, p]) => /^(open|readFile)Sync$/.test(n) && p.startsWith(root) && p.endsWith('.md')).map(([, p]) => p);
  const a = await spied(() => scan(root, docs.homes, { cache })); assert.ok(opened(a.seen).length >= 511); const b = await spied(() => scan(root, docs.homes, { cache })); assert.deepEqual(opened(b.seen), []); assert.equal(b.value.stamp, a.value.stamp); assert.deepEqual(b.value.links, a.value.links); assert.deepEqual(b.value.files, a.value.files);
  const f = join(root, 'notes/topic-050.md'); appendFileSync(f, 'See [[topic-051]].\n'); const c = await spied(() => scan(root, docs.homes, { cache })); assert.deepEqual([...new Set(opened(c.seen))], [f]); assert.equal(opened(c.seen).length, 1); assert.notEqual(c.value.stamp, a.value.stamp); assert.ok(c.value.from('notes/topic-050.md').some((l) => l.startsWith('memory notes/topic-051.md')));
});
test('DOC-T4 s3 no request, no scan', async (t) => {
  const root = homeOf(t); const r = await reader(t, stub(root, "if (m.type === 'scan') result(m);"), root); await sleep(150); assert.equal(r.peek().count, null, 'nothing ran before the first look'); assert.equal(await until(() => r.peek().count, 5000), 1);
  await sleep(1300); assert.equal(r.peek().count, 1, 'three times refreshMs and more without a request: still the first scan'); assert.equal(await until(() => (r.peek().count >= 2 ? r.peek().count : 0)), 2, 'that look started one'); const burst = r.peek().count; for (let i = 0; i < 50; i++) { r.peek(); r.map(); r.flows(); } await sleep(40); assert.equal(r.peek().count, burst, 'many looks inside refreshMs start none');
});
test('DOC-T4 s4 a worker that stops', async (t) => {
  const root = homeOf(t); const r = await reader(t, stub(root, "if (m.type === 'file') process.exit(3); else result(m, { mapText: '{\"map\":' + process.hrtime.bigint() + '}' });"), root); await until(() => r.peek().count); const before = r.map().text; assert.ok(before);
  await assert.rejects(r.file('f_000000000000'), (e) => e.code === 'docs_slow' || e.code === 'not_found'); assert.equal(r.map().text, before, 'the last result still answers'); assert.equal(r.peek().count, 1); assert.ok(await until(() => { const v = r.map().text; return v && v !== before; }), 'a new thread scans again');
});
test('DOC-T4 s5 the text of the worker goes out as it is', async (t) => {
  const root = homeOf(t); const map = '{"on":true,  "stamp":"s_00000001" , "x":1.0e2}', flows = '{"on":true,  "levels":[ ], "y":1.50}'; const workerFile = stub(root, `if (m.type === 'scan') result(m, { mapText: ${JSON.stringify(map)}, flowsText: ${JSON.stringify(flows)} }); else out({ type: 'file', seq: m.seq, text: '{"on":true, "t": 2.0}' });`);
  const x = await docsDesk(t, { parts: { workerFile } }); await x.ready(); assert.equal((await own(x, MAP)).text, map); assert.equal((await own(x, '/api/docs/flows')).text, `{"inForce":{"flow":"advanced2","found":true,"source":"file"},${flows.slice(1)}`); assert.equal((await own(x, '/api/docs/file?id=f_000000000000')).text, '{"on":true, "t": 2.0}');
  x.setWord('medium'); assert.equal((await own(x, '/api/docs/flows')).json.inForce.flow, 'medium', 'the word is of this request'); x.setWord(null); assert.deepEqual((await own(x, '/api/docs/flows')).json.inForce, { flow: null, found: false }); assert.deepEqual((await own(x, `${MAP}?have=s_00000001`)).json, { on: true, same: true, stamp: 's_00000001' }); assert.equal((await own(x, `${MAP}?have=s_00000002`)).text, map);
});
test('DOC-T4 s6 a request never waits for the scan', async (t) => {
  const root = homeOf(t); const x = await docsDesk(t, { parts: { workerFile: stub(root, "if (m.type === 'scan') setTimeout(() => result(m), 1500);") } }); const t0 = Date.now(); const p = await own(x, PEEK); assert.deepEqual(p.json, { on: true, count: null, stamp: null, reading: true, partial: false }); assert.deepEqual((await own(x, MAP)).json, { on: true, reading: true }); assert.deepEqual(Object.keys((await own(x, '/api/docs/flows')).json).filter((k) => k !== 'inForce').sort(), ['on', 'reading']); assert.ok(Date.now() - t0 < 1200); await x.ready();
});
test('DOC-T4 s7 busy and slow', async (t) => {
  const root = homeOf(t); const x = await docsDesk(t, { parts: { fileMs: 400, workerFile: stub(root, "if (m.type === 'scan') result(m);") } }); await x.ready(); const r = await Promise.all(Array.from({ length: 6 }, () => own(x, '/api/docs/file?id=f_000000000000'))); assert.deepEqual(r.map((a) => `${a.status} ${a.json.error}`).sort(), ['429 docs_busy', '429 docs_busy', '503 docs_slow', '503 docs_slow', '503 docs_slow', '503 docs_slow']);
  assert.deepEqual((await own(x, '/api/docs/file?id=f_000000000000')).status, 503, 'the places are free again'); assert.equal((await own(x, MAP)).status, 200);
});
test('DOC-T4 s8 files of 8 MB made of names only fit in the heap of the worker', { timeout: 300000 }, async (t) => {
  const word = (i) => `\`w${i.toString(36).padStart(6, '0')}\``; let text = ''; { const parts = []; for (let i = 0; parts.length * 10 < 8 << 20; i++) parts.push(word(i)); text = parts.join(' ').slice(0, 8388000); }
  const root = homeOf(t, { 'h/ok.md': '# OK\n[x](one.md)\n', 'h/one.md': '# One\n' }); for (let i = 0; i < 4; i++) write(root, `h/big-${i}.md`, `${text}\n${i}`);
  const code = `const { scanDocs, readDoc } = await import(${JSON.stringify(new URL('../src/docs-scan.mjs', import.meta.url).href)}); const cache = new Map(); const go = () => scanDocs({ homes: [{ id: 'h', label: 'H', kind: 'rule', root: '~/h', include: ['*.md'] }], home: ${JSON.stringify(root)}, cache }); const a = go(), b = go(); const m = JSON.parse(a.mapText); const big = JSON.parse(readDoc([...a.ids.values()].find((e) => e.path.endsWith('big-0.md')), { home: ${JSON.stringify(root)} })); console.log(JSON.stringify({ count: a.count, same: a.stamp === b.stamp, links: m.links.length, tooBig: m.homes[0].leftOut.tooBig, linksCut: big.linksCut }));`;
  const { stdout } = await promisify(execFile)(process.execPath, ['--no-warnings', '--max-old-space-size=256', '--input-type=module', '-e', code], { timeout: 200000 }); assert.deepEqual(JSON.parse(stdout), { count: 6, same: true, links: 1, tooBig: 4, linksCut: true });
});
test('DOC-T4 s8b long lines cost linear time', { timeout: 300000 }, async () => {
  const { maskDoc } = await load('docs-scan.mjs', 'maskDoc'), { linksOf, factsOf } = await load('docs-links.mjs', 'linksOf', 'factsOf'); const K = 262144, slow = []; const time = (what, fn) => { const t0 = performance.now(); fn(); const ms = performance.now() - t0; if (ms > 2500) slow.push(`${what} ${Math.round(ms)} ms`); };
  for (const p of ['~/', '/tmp', '[', '[[', '[a](', '](', 'a/', 'key=', 'pw ', 'password ', '<td>', '<tr', '| ', '`', 'skill ', 'token ~/']) { time(`mask ${p}`, () => maskDoc(p.repeat(K / p.length), { home: '/srv/people/marlowe' })); time(`mask lines ${p}`, () => maskDoc(`${p.repeat(4000 / p.length)}\n`.repeat(60), { home: '/srv/people/marlowe' })); time(`links ${p}`, () => { const s = p.repeat(4 * K / p.length); linksOf(s, { memory: true }); factsOf(s); }); }
  assert.deepEqual(slow, []); const long = `a\n${'x '.repeat(20000)}Zebra9Q7x\nb`, out = maskDoc(long, { home: '/srv/people/marlowe' }).split('\n'); assert.deepEqual([out.length, out[0], out[2]], [3, 'a', 'b']); assert.ok(out[1].length < 100 && !out[1].includes('Zebra'), 'a very long line is hidden as a whole');
});

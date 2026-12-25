// DOC-T4 [sev:high] Dev Desk T-0241: the Docs scan never holds the desk, reads only what changed, and runs only when asked.
// Owner words (T-0215, the reason for the worker): the desk froze while a scan ran inside a request.
// DOC-T4 s1 1000 files and 20 MB: the main thread works 20 ms at most in one go during the first scan, the map and file requests.
//   Changed 2026-12-25 (T-0251): CPU time of the main thread between two turns of its loop, not wall time. A busy machine takes the
//   processor away and made the wall time red; it adds nothing to the CPU time. A real block is there in each of the three tries.
//   Not seen: a wait of the main thread that uses no processor (a sleep, a slow disk).
// DOC-T4 s2 an unchanged tree opens no file; one touched file is one read. s3 no request = no scan.
// DOC-T4 s4 a stopped worker is started again, and the last result still answers.
// DOC-T4 s5 the map goes out byte for byte as the worker wrote it; the flows get inForce put in front as text.
// DOC-T4 s6 the peek and the map never wait for the scan. s7 over 4 waiting reads = docs_busy; a read over its time = docs_slow.
// DOC-T4 s9 (2026-12-25, T-0251) headings are masked once for each state of a file; s9b the map stays small; s9c hostile headings.
// DOC-T4 s8 hostile files: 8 MB of names in a small heap, long lines, and one bad file never stops the scan.
// DOC-T4 s10 (2026-12-25, T-0251 rework 1) a file asked for while a scan runs waits for it, longer than for a read; then { reading: true }, never an error.
import { test } from 'node:test';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import assert from 'node:assert/strict';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { join } from 'node:path';
import { docsDesk } from './fixtures/docs/docs-desk.mjs';
import { homeOf, load, makeHomes, scan, spied, write } from './fixtures/docs/homes.mjs';

const PEEK = '/api/docs?peek=1', MAP = '/api/docs/map'; const own = (x, p, h) => x.call('local', 'owner1', 'GET', p, h);
// A worker made up by the test: `on` is the body of its message handler (m = the message, n = the scans so far, out(o) = answer).
const stub = (root, on) => write(root, `stub-${Math.abs(on.length * 31 + on.charCodeAt(on.length >> 1))}.mjs`, `import { parentPort } from 'node:worker_threads';\nlet n = 0; const out = (o) => parentPort.postMessage(o); const result = (m, o = {}) => out({ type: 'result', seq: m.seq, stamp: 's_00000001', count: n, partial: false, ms: 1, mapText: '{"on":true}', flowsText: '{"on":true}', ...o });\nparentPort.on('message', (m) => { if (m.type === 'scan') n++; ${on} });\n`);
const reader = async (t, workerFile, home, more = {}) => { const { createDocsReader } = await load('docs-reader.mjs', 'createDocsReader'); const r = createDocsReader({ docs: { refreshMs: 400, homes: [], flows: {}, skipFolders: [], skipFiles: [], maxFiles: 100, maxFileBytes: 4096 }, home, workerFile, backoffMs: 20, log: () => {}, ...more }); t.after(() => r.stop()); return r; };
const until = async (fn, ms = 5000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await sleep(10); } };

// CPU time of this thread in ms; Node before 22.19 has no call for it, Linux keeps it in a file.
const cpuMs = () => { if (process.threadCpuUsage) { const c = process.threadCpuUsage(); return (c.user + c.system) / 1000; } return Number(readFileSync(`/proc/self/task/${process.pid}/schedstat`, 'utf8').split(' ')[0]) / 1e6; };
// The longest piece of work between two turns of the loop.
const longest = () => { let max = 0, last = cpuMs(); const look = () => { const c = cpuMs(); max = Math.max(max, c - last); last = c; }, timer = setInterval(look, 2); return () => { look(); clearInterval(timer); return Math.round(max * 10) / 10; }; };
// A worker whose scan ends when the test says so, not after a time. The minute is only there so that a broken test ends.
const held = (flag) => `{ const { existsSync } = process.getBuiltinModule('fs'), nap = new Int32Array(new SharedArrayBuffer(4)); for (let i = 0; i < 6000 && !existsSync(${JSON.stringify(flag)}); i++) Atomics.wait(nap, 0, 0, 10); result(m); }`;

test('DOC-T4 s1 the main thread works 20 ms at most in one go', { timeout: 300000 }, async (t) => {
  const root = homeOf(t); const made = makeHomes(root, { big: true }); assert.equal(made.expect.count, 1000); const seen = [];
  { const stop = longest(); await sleep(20); const end = cpuMs() + 40; while (cpuMs() < end); await sleep(20); const got = stop(); assert.ok(got >= 39, `the measure sees a block of 40 ms: ${got}`); }
  await (async () => { const w = await docsDesk(t, { home: { root, ...made } }); await w.map(); await w.close(); })(); // the modules are loaded and warm
  for (let i = 0; i < 3 && !(seen.at(-1) <= 20); i++) {
    const x = await docsDesk(t, { home: { root, ...made } }); await own(x, '/api/people'); await sleep(300); const stop = longest();
    const first = await own(x, PEEK); assert.equal(first.json.reading, true); await x.ready(); const m = await own(x, MAP); assert.equal(m.status, 200); await Promise.all([x.expect.bigFile, x.expect.secretFile, x.expect.mainRules, x.expect.hub.id].map((id) => own(x, `/api/docs/file?id=${id}`))); await own(x, MAP, { 'accept-encoding': 'gzip' }); await sleep(100);
    seen.push(stop()); await x.close();
  }
  t.diagnostic(`longest piece of work, CPU ms: ${JSON.stringify(seen)}`); assert.ok(seen.at(-1) <= 20, `in each try: ${JSON.stringify(seen)}`);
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
test('DOC-T4 s9 a second scan masks nothing again', { timeout: 120000 }, async (t) => {
  const root = homeOf(t), files = 120; for (let i = 0; i < files; i++) write(root, `h/f${i}.md`, `# F${i}\n${'## One part\npassword: abc and `code` of it here, in many plain words.\n'.repeat(400)}[next](f${(i + 1) % files}.md)\n`);
  // counted, not timed: every step of the mask goes over the text of the file, and the only text with this word is that of a file
  const real = String.prototype.replace; let over = 0; const cache = new Map(), go = async () => { over = 0; String.prototype.replace = function (...a) { if (this.length > 20000 && this.includes('many plain words')) over += 1; return real.apply(this, a); }; try { return await scan(root, [['h', 'rule', ['*.md']]], { cache }); } finally { String.prototype.replace = real; } };
  const a = await go(), first = over; assert.ok(first >= files, `the first scan masks all: ${first}`); const b = await go(); assert.equal(over, 0, 'nothing changed, so no text is gone over again'); assert.deepEqual(b.map.heads, a.map.heads); assert.deepEqual(b.links, a.links);
  appendFileSync(join(root, 'h/f7.md'), '## New part\n'); const c = await go(); assert.ok(over > 0 && over <= Math.ceil(first / files) + 2, `one file only: ${over} of ${first}`); assert.equal(c.file('h/f7.md').headTotal, 401); assert.equal(c.file('h/f8.md').headTotal, 400);
});
test('DOC-T4 s9b 840 files with headings: under 600 KB', { timeout: 120000 }, async (t) => {
  const root = homeOf(t); for (let i = 0; i < 840; i++) { const links = [1, 2, 3, 4].map((k) => `## Part ${k} of the harbour plan ${i}\n[a page](file-${(i + k * 7) % 840}.md#part-2-of-the-harbour-plan-${(i + k * 7) % 840})\n`).join(''); write(root, `h/file-${i}.md`, `# A page ${i}\n${links}${Array.from({ length: i % 40 }, (_, k) => `### Step ${k} of the work on it\n`).join('')}`); }
  const m = await scan(root, [['h', 'rule', ['*.md']]]); assert.equal(m.files.length, 840); assert.equal(m.links.length, 3360); assert.ok(m.links.every((l) => l.at.length === 1 && l.at[0][1] === 2), 'each one with its anchor'); const kb = Math.round(Buffer.byteLength(m.mapText) / 1024); t.diagnostic(`${kb} KB`); assert.ok(kb < 600, `${kb} KB`);
});
test('DOC-T4 s9c hostile headings cost linear time', { timeout: 300000 }, async (t) => {
  const root = homeOf(t), K = 262144, bad = { many: '## a\n'.repeat(K / 5), twins: '## same name here\n'.repeat(K / 18), long: `## ${'a '.repeat(K / 2)}\n`, signs: `## ${'#'.repeat(K)}x\n`, blanks: `##${' '.repeat(K)}x\n`, tail: `## x${' #'.repeat(K / 2)}y\n`, brackets: `## ${'['.repeat(9000)}${']('.repeat(5000)}\n`, label: `# Password\n${'### a\n'.repeat(K / 6)}`, empty: '\n'.repeat(K / 2) + '## x\n', rules: `${'---\n'.repeat(K / 8)}${'## x\n---\n'.repeat(K / 18)}` };
  for (const [k, text] of Object.entries(bad)) { write(root, `${k}/a.md`, text); const t0 = performance.now(), m = await scan(root, [[k, 'rule', ['*.md']]]), ms = Math.round(performance.now() - t0); assert.equal(m.files.length, 1); assert.equal(m.home(k).leftOut.unreadable, 0, k); assert.ok(ms < 4000, `${k}: ${ms} ms`); }
});
test('DOC-T4 s10 a file asked for during a scan', async (t) => {
  // the thread is busy for `ms` with each scan, as the real one is; a file is read after it
  const busy = (ms, file = "out({ type: 'file', seq: m.seq, text: '{\"on\":true,\"id\":\"x\"}' })") => `if (m.type === 'scan') { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ${ms}); result(m); } else { ${file} }`;
  const root = homeOf(t), ID = 'f_000000000000', what = (p) => p.then((x) => JSON.parse(x), (e) => e.code), WAIT = { on: true, reading: true };
  const a = await reader(t, stub(root, busy(1500)), root, { fileMs: 1000, scanWaitMs: 60000 }); assert.deepEqual(await what(a.file(ID)), { on: true, id: 'x' }, 'it waits for the scan, not only for its own time');
  const readIt = "else out({ type: 'file', seq: m.seq, text: '{\"on\":true,\"id\":\"x\"}' });", rb = homeOf(t), goB = join(rb, 'go'), rx = homeOf(t), goX = join(rx, 'go');
  const b = await reader(t, stub(rb, `if (m.type === 'scan') ${held(goB)} ${readIt}`), rb, { fileMs: 60000, scanWaitMs: 300 }); assert.deepEqual(await what(b.file(ID)), WAIT, 'the scan takes longer still'); assert.equal(b.status().running, true, 'said before the scan ends');
  const many = await Promise.all(Array.from({ length: 6 }, (_, i) => what(b.file(`f_00000000000${i}`)))); assert.deepEqual(many, Array(6).fill(WAIT), 'more than four at once is no error during a scan'); writeFileSync(goB, ''); await b.ready(); assert.deepEqual(await what(b.file(ID)), { on: true, id: 'x' }, 'asked again after it');
  const c = await reader(t, stub(root, busy(400, '')), root, { fileMs: 200, scanWaitMs: 60000 }); assert.equal(await what(c.file(ID)), 'docs_slow', 'a read that hangs after the scan is still told');
  const d = await reader(t, stub(root, "if (m.type === 'scan') process.exit(3);"), root, { backoffMs: 60000 }); assert.deepEqual(await what(d.file(ID)), { ...WAIT, failed: 'exit' }, 'the thread stops during the scan'); assert.deepEqual(await what(d.file(ID)), { ...WAIT, failed: 'exit' }, 'and before the next one starts');
  const x = await docsDesk(t, { parts: { workerFile: stub(rx, `if (m.type === 'scan') ${held(goX)} ${readIt}`), fileMs: 100, scanWaitMs: 200 } }); const r = await own(x, `/api/docs/file?id=${ID}`); assert.deepEqual([r.status, r.json], [200, WAIT]); writeFileSync(goX, ''); await x.ready();
});
test('DOC-T4 s11 "failed" stands in a file answer only when no scan runs', async (t) => {
  const root = homeOf(t), ID = 'f_000000000000', died = join(root, 'died'), go = join(root, 'go'), said = async (x) => JSON.parse(await x.file(ID));
  const once = `if (m.type === 'scan') { const fs = process.getBuiltinModule('fs'); if (!fs.existsSync(${JSON.stringify(died)})) { fs.writeFileSync(${JSON.stringify(died)}, ''); process.exit(3); } ${held(go)} } else out({ type: 'file', seq: m.seq, text: '{"on":true}' });`;
  const still = await reader(t, stub(homeOf(t), "if (m.type === 'scan') process.exit(3);"), root, { backoffMs: 60000, scanWaitMs: 60000 }); assert.deepEqual(await said(still), { on: true, reading: true, failed: 'exit' }, 'nothing runs: the reason stands there');
  // the first thread stops in its scan; the second one is in its scan until the test lets it go
  const r = await reader(t, stub(root, once), root, { backoffMs: 1, scanWaitMs: 150, fileMs: 60000 }); assert.ok(await until(() => { r.peek(); const v = r.status(); return v.restarts === 1 && v.running; }, 60000), 'the second scan runs'); assert.equal(r.status().failed, 'exit');
  const again = await Promise.all(Array.from({ length: 6 }, () => said(r))); assert.equal(r.status().running, true, 'and still does'); for (const a of again) assert.deepEqual(a, { on: true, reading: true }, 'a new scan runs: only reading');
  writeFileSync(go, ''); await r.ready(); assert.deepEqual(await said(r), { on: true });
});

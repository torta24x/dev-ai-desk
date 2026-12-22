// BRN-T5 [sev:high] Dev Desk T-0208: GET /api/branches/shot: the newest saved screenshot of a branch, and every file it must refuse.
// Owner words (2026-12-22, verbatim): "it should always give me some of the screenshot of the latest"
// BRN-T5 s1 the newest whole-page image, with headers that let a browser only show it.
// Round 3 (owner 2026-12-22 11:00, verbatim: "make it mandate to take ss of feature build"; lead addendum 5, point 10): only a PNG page of 1920 px or wider
//   counts and is shown, so the count and the pictures are one list. JPEG, WebP and a 1280 px page were served before; now they are refused.
// BRN-T5 s2 nothing in the request picks a file.
// BRN-T5 s3 refused: links, a worktree or file outside the root, a wrong type, too big, too small, older than the branch.
// BRN-T5 s4 pictures of a failure or a planted fault are never "the latest".
// BRN-T5 s5 who may see it: signed in; owners only, or everyone (owner 2026-12-22 Q9, verbatim: "everyone for now").
// BRN-T5 s6 the folders of the config, and a picked file that changes later.
// BRN-T5 s7 a miss is kept for 5 seconds (a minute before round 3), 24 bytes decide first, one pick at a time (review R2); hash names (lead finding 5).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linkSync, mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';
import { openPasscodes } from '../src/auth.mjs';

const H = 3600_000; const NOW = Date.now(); const ID = '1'.repeat(16); const PASS = 'correct horse battery';
// A real gray PNG; the text chunk brings it over the 20 KB floor and makes each picture its own.
function png(w = 1920, h = 1080, mark = 'x', pad = 24 * 1024) {
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const body = Buffer.concat([Buffer.from(type), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body)); return Buffer.concat([len, body, crc]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('tEXt', Buffer.from(`mark\0${mark}${'.'.repeat(pad)}`)), chunk('IDAT', deflateSync(Buffer.alloc((w + 1) * h))), chunk('IEND', Buffer.alloc(0))]);
}
const FILL = Buffer.alloc(24 * 1024, 32);
function box(t) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), 'brn-t5-'))); t.after(() => rmSync(top, { recursive: true, force: true })); mkdirSync(join(top, 'root', 'wt', '.playwright-mcp'), { recursive: true }); mkdirSync(join(top, 'outside'));
  const put = (file, buf = png(1920, 1080, file), at = NOW - H) => { const p = join(top, file); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, buf); utimesSync(p, new Date(at), new Date(at)); return p; };
  return { top, put, wt: (f) => `root/wt/.playwright-mcp/${f}` };
}
async function desk(t, x, { source, shots = {}, branches = {}, publicMode = false } = {}) {
  const asked = []; const src = source === undefined ? { dir: join(x.top, 'root', 'wt'), since: NOW - 10 * H } : source;
  const reader = { enabled: true, calls: () => 0, view: () => ({ enabled: true, repos: [] }), watch: async () => ({ enabled: true, repos: [] }), shotSource: (id) => { asked.push(id); return id === ID ? src : null; } };
  const config = { users: ['owner1', 'guest1', 'agent1'], owners: ['owner1'], agents: ['agent1'], maxBuilding: 8, similarAt: 0.5, models: {}, branches: { enabled: true, shots: { roots: [join(x.top, 'root')], ...shots }, repos: [], ...branches } };
  let passcodes = null; if (publicMode) { passcodes = openPasscodes(join(x.top, 'passcodes.json')); for (const u of ['owner1', 'guest1']) passcodes.set(u, PASS); }
  const server = createDeskServer(openStore(':memory:', config), { publicMode, passcodes, branches: reader }); await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); }); const base = `http://127.0.0.1:${server.address().port}`;
  const get = async (query = `id=${ID}`, user = 'owner1') => { const headers = {}; if (publicMode && user) { const l = await fetch(base + '/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user, passcode: PASS }) }); headers.cookie = l.headers.get('set-cookie').split(';')[0]; } else if (!publicMode) headers['x-desk-user'] = user;
    const res = await fetch(`${base}/api/branches/shot?${query}`, { headers, redirect: 'manual' }); const buf = Buffer.from(await res.arrayBuffer()); let error = null; try { error = JSON.parse(buf.toString()).error; } catch { /* an image */ } return { status: res.status, headers: res.headers, buf, error }; }; return { get, asked };
}
const served = (r, buf, what) => { assert.equal(r.status, 200, what); assert.ok(r.buf.equals(buf), `${what ?? ''} the right picture`); };
const none = (r, what) => assert.deepEqual([r.status, r.error], [404, 'no_shot'], what);

test('BRN-T5 s1 the newest whole-page image of the worktree, with safe headers', async (t) => {
  const x = box(t); const old = png(1920, 1080, 'old'); const fresh = png(1920, 1080, 'fresh'); x.put(x.wt('page/new.png'), fresh, NOW - H); x.put(x.wt('old.png'), old, NOW - 5 * H); x.put('root/wt/.cache/T-1/older.png', old, NOW - 6 * H); const d = await desk(t, x); const r = await d.get(); served(r, fresh);
  const h = (k) => r.headers.get(k); assert.deepEqual([h('content-type'), h('content-length'), h('x-content-type-options'), h('cache-control'), h('content-security-policy'), h('content-disposition'), h('x-shot-name')], ['image/png', String(fresh.length), 'nosniff', 'no-store', "default-src 'none'", 'inline', 'new.png']); assert.equal(Math.round(Date.parse(h('x-shot-at')) / 1000), Math.round((NOW - H) / 1000));
  assert.equal(h('x-shot-total'), '3'); x.put(x.wt('a b;c.png'), old, NOW - 1000); const j = await (await desk(t, x)).get(); served(j, old, 'a strange name'); assert.equal(j.headers.get('x-shot-name'), 'screenshot', 'a strange name is not sent');
  const second = await (await desk(t, x)).get(`id=${ID}&n=1`); served(second, fresh, 'the second newest'); none(await (await desk(t, x)).get(`id=${ID}&n=4`), 'past the end');
});

test('BRN-T5 s2 nothing in the request picks a file', async (t) => {
  const x = box(t); const good = png(); x.put(x.wt('good.png'), good); const secret = x.put('outside/secret.png', png(1920, 1080, 'secret')); const d = await desk(t, x); for (const k of ['path', 'file', 'dir', 'name', 'root']) served(await d.get(`id=${ID}&${k}=${encodeURIComponent(secret)}`), good, k);
  const n = d.asked.length; for (const id of ['../outside/secret', `${ID}/../x`, `${ID}%00`, '1'.repeat(15), ID.replace('1', 'A'), encodeURIComponent('/etc/passwd'), '']) { const r = await d.get(`id=${id}`); assert.deepEqual([r.status, r.error], [400, 'bad_query'], id); } assert.equal(d.asked.length, n, 'a bad id is not looked up'); none(await d.get(`id=${'2'.repeat(16)}`), 'an unknown id');
});

test('BRN-T5 s3 a link never leads out of the worktree, and is not followed inside it', async (t) => {
  for (const [what, make] of [
    ['a file link out of the root', (x) => symlinkSync(x.put('outside/s.png'), join(x.top, x.wt('l.png')))], ['a file link inside the worktree', (x) => symlinkSync(x.put('root/wt/other/s.png'), join(x.top, x.wt('l.png')))],
    ['a folder link out of the root', (x) => { x.put('outside/d/s.png'); symlinkSync(join(x.top, 'outside', 'd'), join(x.top, x.wt('d'))); }], ['a searched folder that is itself a link', (x) => { x.put('outside/d/s.png'); symlinkSync(join(x.top, 'outside', 'd'), join(x.top, 'root/wt/.cache')); }],
    ['a second name (hard link) of a file elsewhere', (x) => linkSync(x.put('outside/s.png'), join(x.top, x.wt('h.png')))],
  ]) { const x = box(t); make(x); none(await (await desk(t, x)).get(), what); }
});
test('BRN-T5 s3 a worktree outside every allowed root is refused, however it is named', async (t) => {
  const x = box(t); x.put('outside/wt/.playwright-mcp/s.png'); x.put('root-two/wt/.playwright-mcp/s.png'); symlinkSync(join(x.top, 'outside', 'wt'), join(x.top, 'root', 'link'));
  for (const dir of [join(x.top, 'outside', 'wt'), `${x.top}/root/../outside/wt`, `${x.top}/root/wt/../../outside/wt`, join(x.top, 'root', 'link'), join(x.top, 'root-two', 'wt'), 'root/wt', '', null, join(x.top, 'root', 'deleted')]) none(await (await desk(t, x, { source: { dir, since: 0 } })).get(), String(dir)); none(await (await desk(t, x, { source: null })).get(), 'no worktree');
});
test('BRN-T5 s3 the first bytes decide the type; size and age limits hold', async (t) => {
  const svg = Buffer.concat([Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>'), FILL]);
  for (const [what, file, buf, at] of [['a JPEG', 'j.jpg', Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), FILL])], ['a JPEG named png', 'j.png', Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), FILL])], ['a WebP', 'w.webp', Buffer.concat([Buffer.from('RIFF0000WEBPVP8 '), FILL])], ['a page under 1920 px', 'n.png', png(1919, 1080)], ['text named png', 't.png', FILL], ['SVG named png', 's.png', svg], ['SVG', 's.svg', svg], ['HTML named jpg', 'h.jpg', Buffer.concat([Buffer.from('<!doctype html>'), FILL])], ['GIF named png', 'g.png', Buffer.concat([Buffer.from('GIF89a'), FILL])], ['a good picture with another ending', 'p.txt', png()], ['a PNG signature and nothing after', 'z.png', Buffer.concat([png().subarray(0, 8), FILL])],
    ['too big', 'b.png', png(1920, 1080, 'b', 4 * 1024 * 1024)], ['a crop of one control', 'c.png', png(200, 40)], ['wide but low', 'w.png', png(1920, 300)], ['under 20 KB', 'u.png', png(1920, 1080, 'u', 10)], ['older than the branch', 'o.png', png(), NOW - 11 * H]]) { const x = box(t); x.put(x.wt(file), buf, at ?? NOW - H); none(await (await desk(t, x)).get(), what); }
  const x = box(t); const good = png(); x.put(x.wt('good.png'), good, NOW - 5 * H); x.put(x.wt('t.png'), FILL, NOW - H); x.put(x.wt('b.png'), png(1920, 1080, 'b', 4 * 1024 * 1024), NOW - H); served(await (await desk(t, x)).get(), good, 'the next good one is served instead'); none(await (await desk(t, x, { shots: { maxBytes: 21000 } })).get(), 'maxBytes from the config');
});

test('BRN-T5 s4 pictures of a failure or a planted fault are never shown, even when newest', async (t) => {
  for (const f of ['rec-mutant-shot.png', 'base-red.png', 'red.png', 'page.red.png', 'test-failed-1.png', 'x-diff.png', 'x-actual.png', 'x-expected.png', 'error.png', 'retry1/a.png', 'mutants/a.png', 'test-results/a.png', 'node_modules/a.png', 'trace/a.png']) { const x = box(t); const good = png(); x.put(x.wt('good.png'), good, NOW - 5 * H); x.put(x.wt(f), png(1920, 1080, 'bad'), NOW - H); served(await (await desk(t, x)).get(), good, f); }
  const x = box(t); const fine = png(); x.put(x.wt('credit-note.png'), fine); served(await (await desk(t, x)).get(), fine, '"red" inside a word is not a failure'); const y = box(t); y.put('root/wt/test-results/a.png'); none(await (await desk(t, y)).get(), 'test-results at the top');
});

test('BRN-T5 s5 who may see a shot', async (t) => {
  const x = box(t); const good = png(); x.put(x.wt('good.png'), good); const strict = await desk(t, x, { publicMode: true }); assert.equal((await strict.get(undefined, null)).status, 401); for (const id of [ID, '2'.repeat(16), 'junk']) { const g = await strict.get(`id=${id}`, 'guest1'); assert.deepEqual([g.status, g.error], [403, 'owner_only'], id); } assert.equal(strict.asked.length, 0, 'refused before any lookup'); served(await strict.get(), good, 'an owner');
  const open = await desk(t, x, { publicMode: true, branches: { ownersOnly: false } }); served(await open.get(undefined, 'guest1'), good, 'everyone for now'); assert.equal((await open.get(undefined, null)).status, 401, 'sign-in still holds'); none(await open.get(`id=${'2'.repeat(16)}`, 'guest1')); const local = await desk(t, x); served(await local.get(undefined, 'guest1'), good, 'the local listener'); assert.equal((await local.get(undefined, 'stranger')).status, 403);
  const off = await (await desk(t, x, { shots: { roots: [] } })).get(); assert.deepEqual([off.status, off.error], [404, 'shots_off']);
});

test('BRN-T5 s6 folders of the config: absolute, "..", and test-results entries are refused, good ones are used', async (t) => {
  const x = box(t); x.put('outside/s.png'); x.put('root/wt/test-results/s.png'); x.put('root/wt/s.png'); const good = png(); x.put('root/wt/shots/s.png', good); for (const dir of [join(x.top, 'outside'), '../../outside', 'shots/../../../outside', 'test-results', '.', '', 7]) none(await (await desk(t, x, { shots: { dirs: [dir] } })).get(), String(dir)); served(await (await desk(t, x, { shots: { dirs: ['../x', 'shots'] } })).get(), good);
});
test('BRN-T5 s6 a file picked before is checked again: swapped for a link, or gone', async (t) => {
  const x = box(t); const good = png(); const file = x.put(x.wt('good.png'), good); const d = await desk(t, x); served(await d.get(), good); const secret = x.put('outside/s.png', png(1920, 1080, 'secret')); renameSync(file, join(x.top, 'outside', 'kept.png')); symlinkSync(secret, file); none(await d.get(), 'swapped'); rmSync(file); none(await d.get(), 'gone'); const next = png(1920, 1080, 'next'); x.put(x.wt('next.png'), next); served(await (await desk(t, x)).get(), next, 'a fresh desk finds the next one');
});
test('BRN-T5 s7 "no shot" is remembered for 5 seconds for that branch, then looked for again', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: NOW }); const x = box(t); const d = await desk(t, x); none(await d.get(), 'nothing yet'); const good = png(); x.put(x.wt('good.png'), good, NOW - 1000); t.mock.timers.setTime(NOW + 4000); none(await d.get(), '4 s later'); t.mock.timers.setTime(NOW + 5000); served(await d.get(), good, '5 s later');
});
test('BRN-T5 s7 the first 24 bytes are judged before a whole file is read; a burst of asks reads one file at a time', async (t) => {
  const x = box(t); for (let i = 0; i < 5; i++) x.put(x.wt(`junk${i}.png`), Buffer.alloc(2 * 1024 * 1024, 32)); x.put(x.wt('crop.png'), png(300, 100, 'c', 1024 * 1024)); const good = png(1920, 1080, 'g', 200_000); x.put(x.wt('good.png'), good, NOW - 5 * H); const probe = await open(join(x.top, x.wt('good.png'))); const proto = Object.getPrototypeOf(probe); await probe.close();
  const sizes = []; let now = 0; let most = 0; const real = proto.read; t.mock.method(proto, 'read', async function (...a) { const len = a[2] ?? a[0]?.length; sizes.push(len); now++; most = Math.max(most, now); try { return await real.apply(this, a); } finally { now--; } }); const d = await desk(t, x); served(await d.get(), good); assert.ok(sizes.length >= 7, `${sizes.length} reads seen`); assert.equal(sizes.filter((n) => n > 24).length, 1, 'only the good file is read whole');
  const e = await desk(t, x); for (const r of await Promise.all(Array.from({ length: 6 }, () => e.get()))) served(r, good); assert.equal(most, 1, 'one at a time');
});
test('BRN-T5 s7 a file named only by a long hash is a part of a test report, not "the latest"', async (t) => {
  const x = box(t); const good = png(); x.put(x.wt('good.png'), good, NOW - 5 * H); x.put(x.wt(`${'0a'.repeat(20)}.png`), png(1920, 1080, 'hash')); served(await (await desk(t, x)).get(), good); const y = box(t); const named = png(); y.put(y.wt(`page-${'0a'.repeat(20)}.png`), named); served(await (await desk(t, y)).get(), named, 'a name with a hash in it is a name');
});

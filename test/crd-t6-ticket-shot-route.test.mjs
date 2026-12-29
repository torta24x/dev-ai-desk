// CRD-T6 [sev:critical] Dev Desk T-0324: GET /api/tickets/T-n/shot: a picture that a ticket lists, and every file it must refuse.
// Owner words (2026-12-29, verbatim): "dev desk, board view, and more importantly the card view inside of it. This is too much of text. We need to make
// categories of text, what category each is, and that goes across all of them, and then the details should be very
// well laid out. As of now it's very confusing. The hierarchy in which we follow top to down has to be most important
// to least important. That is not how it is right now. You decide a solution and you implement a solution."
// CRD-T6 s1 a listed picture, the probe, and off without a root. s2 the refusals, each a fixed body with no path. s2b a link on the way that stays inside is served.
// CRD-T6 s3 only GET, nothing is written. s4 the page and the server number the pictures alike. s5 the rows in the shared files; todo until they are in (plan r2, 9.4).
// s1 to s3 over the wire run on a scratch copy of src with the lines of 9.4 put in (test/helpers/crd-hunks.mjs), until src holds them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { CONFIG, PNGS, ROOT, SHAPES, mk, need, panelJs, plain } from './helpers/crd-fixture.mjs';
import { withGuestHunks, withRolesHunks, withRoutesHunks, withServerHunks } from './helpers/crd-hunks.mjs';
import { openStore } from '../src/store.mjs';

const load = async (f, name) => { const m = await import(`../src/${f}`).catch((e) => ({ why: e.message })); assert.equal(typeof m[name], 'function', `no export: src/${f} ${name} ${m.why ?? ''}`); return m; };
function png(w = 1920, h = 1080, mark = 'x', pad = 64) {
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const body = Buffer.concat([Buffer.from(type), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body)); return Buffer.concat([len, body, crc]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('tEXt', Buffer.from(`mark\0${mark}${'.'.repeat(pad)}`)), chunk('IDAT', deflateSync(Buffer.alloc((w + 1) * h))), chunk('IEND', Buffer.alloc(0))]);
}
function tree(t) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), 'crd-t6-'))); t.after(() => rmSync(top, { recursive: true, force: true })); mkdirSync(join(top, 'root')); mkdirSync(join(top, 'outside'));
  const put = (f, buf = png(1920, 1080, f)) => { const p = join(top, f); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, buf); return p; };
  return { top, root: join(top, 'root'), put, at: (f) => join(top, f) };
}
const desk = (liveShots, config = {}) => { const store = openStore(':memory:', { ...CONFIG, ...config }); const { key } = store.createTicket({ version: 'V', category: 'C', feature: 'F', name: 'Lamp', repo: 'lamp-repo' }, 'owner1'); store.update(key, { fields: { liveShots } }, 'owner1'); return { store, key }; };
const asker = async (x, liveShots, shots = {}) => { const { ticketShot } = await load('ticket-shots.mjs', 'ticketShot'); const { store, key } = desk(liveShots); const settings = { roots: [x.root], maxBytes: 4 * 1024 * 1024, ...shots };
  return { key, store, ask: async (q = '', o = {}) => ticketShot({ key, query: new URLSearchParams(q), guest: false, store, shots: settings, ...o }) }; };
const says = (r, status, error, x, what) => { assert.deepEqual([r.status, r.body], [status, { error }], what); assert.equal(r.image, undefined); if (x) assert.ok(!JSON.stringify(r).includes(basename(x.top)), 'no path in the answer'); };

test('CRD-T6 s1 a listed picture is served with its number of pictures; the probe says on or off', async (t) => {
  const x = tree(t); const a = png(1920, 1080, 'a'); const files = [x.put('root/one.png', a), x.put('root/deep/two.PNG')]; const d = await asker(x, files);
  const r = await d.ask('n=0'); assert.equal(r.status, 200); assert.ok(r.image.buf.equals(a)); assert.deepEqual([r.image.type, r.image.name, r.image.total], ['image/png', 'one.png', 2]); assert.ok(Number.isFinite(new Date(r.image.at).getTime())); assert.equal((await d.ask('n=1')).status, 200, 'the end of the name in capitals');
  assert.deepEqual(plain(await d.ask()), { status: 200, body: { on: true, total: 2 } }); const off = { shots: { roots: [], maxBytes: 1e6 } }; assert.deepEqual(plain(await d.ask('', off)), { status: 200, body: { on: false, total: 2 } }); says(await d.ask('n=0', off), 404, 'shots_off', x);
});
test('CRD-T6 s2 a guest is refused before any lookup, for a ticket that is there and one that is not', async (t) => {
  const x = tree(t); const d = await asker(x, [x.put('root/one.png')]); let looked = 0; const store = { get: (k) => { looked++; return d.store.get(k); } };
  for (const q of ['', 'n=0', 'n=zz']) for (const key of [d.key, 'T-9999']) says(await d.ask(q, { guest: true, store, key }), 403, 'owner_only', x, `${key} ${q}`); assert.equal(looked, 0, 'no lookup');
  await assert.rejects(d.ask('n=0', { key: 'T-9999' }), (e) => e.code === 'not_found', 'the 404 of today'); await assert.rejects(d.ask('', { key: 'T-9999' }), (e) => e.code === 'not_found');
});
test('CRD-T6 s2 a number that is not 0 to 59 is refused, and nothing else of the request is read', async (t) => {
  const x = tree(t); const secret = x.put('root/not-listed.png'); const d = await asker(x, [x.put('root/one.png')]);
  for (const n of ['60', '-1', '1e1', 'a', '05', '007', ' 1', '0x1', '1.0', '']) says(await d.ask(new URLSearchParams({ n }).toString()), 400, 'bad_query', x, `n="${n}"`);
  says(await d.ask('n=1'), 404, 'no_shot', x, 'past the list'); says(await d.ask('n=59'), 404, 'no_shot', x);
  for (const q of [`n=0&path=${secret}`, `n=0&file=${secret}&name=not-listed.png&key=T-9999&field=checks`]) assert.equal((await d.ask(q)).image.name, 'one.png', q);
});
test('CRD-T6 s2 every file that is not a whole-page PNG inside a root is the same "no_shot"', async (t) => {
  const x = tree(t); const out = x.put('outside/secret.png'); symlinkSync(out, x.at('root/link.png')); symlinkSync(x.at('outside'), x.at('root/way')); mkdirSync(x.at('root/folder.png')); const hard = x.put('root/hard.png'); linkSync(hard, x.at('root/hard2.png')); mkdirSync(x.at('root-next'));
  const bad = { 'outside the root': out, 'a link that leaves the root': x.at('root/link.png'), 'a folder on the way that leaves the root': x.at('root/way/secret.png'), 'a folder with the name of a picture': x.at('root/folder.png'), 'two names for one file': hard, 'a text with the name of a picture': x.put('root/text.png', Buffer.from('not a picture '.repeat(900))),
    'a narrow picture': x.put('root/narrow.png', png(1000, 1080)), 'a strip': x.put('root/strip.png', png(1920, 300)), 'too big': x.put('root/big.png', png(1920, 1080, 'big', 200_000)), 'a path with .. that leaves the root': `${x.root}/../outside/secret.png`, 'a file that is gone': x.at('root/gone.png'), 'a folder that only begins like the root': x.put('root-next/near.png') };
  const good = x.put('root/good.png'); const d = await asker(x, [...Object.values(bad), good], { maxBytes: 150_000 }); const names = Object.keys(bad); assert.ok(statSync(bad['too big']).size > 150_000 && statSync(good).size < 150_000);
  for (const [i, what] of names.entries()) says(await d.ask(`n=${i}`), 404, 'no_shot', x, what); assert.equal((await d.ask(`n=${names.length}`)).status, 200, 'the good one beside them');
  const rel = await asker(x, ['root/good.png', 'good.png', './good.png', 42, null, { path: good }, good]); assert.equal((await rel.ask()).body.total, 1, 'only a full path has a number'); assert.equal((await rel.ask('n=0')).image.name, 'good.png');
});
test('CRD-T6 s2b served: a link on the way whose real place is inside, and a root that is itself a link', async (t) => {
  const x = tree(t); x.put('root/real/one.png'); symlinkSync(x.at('root/real'), x.at('root/way')); const a = await asker(x, [x.at('root/way/one.png')]); assert.equal((await a.ask('n=0')).status, 200);
  symlinkSync(x.root, x.at('door')); const b = await asker(x, [x.at('door/real/one.png'), x.at('root/real/one.png')], { roots: [x.at('door')] }); assert.equal((await b.ask('n=0')).status, 200); assert.equal((await b.ask('n=1')).status, 200);
  const { listedShot } = await load('branch-shots.mjs', 'listedShot'); const one = await listedShot(x.at('root/way/one.png'), { roots: [x.root], maxBytes: 1e6 }); assert.deepEqual([one.type, one.name], ['image/png', 'one.png']);
  for (const f of ['root/real/one.png', join(x.root, 'real'), null, 42]) assert.equal(await listedShot(f, { roots: [x.root], maxBytes: 1e6 }), null, String(f)); assert.equal(await listedShot(x.at('root/real/one.png'), { roots: [], maxBytes: 1e6 }), null);
});
// The server with the lines of 9.4: src itself once they are in, else a scratch copy of src and public with them put in.
async function wired(t, x, config) {
  const top = join(x.top, 'desk'); for (const d of ['src', 'public', 'bin']) cpSync(join(ROOT, d), join(top, d), { recursive: true }); cpSync(join(ROOT, 'package.json'), join(top, 'package.json'));
  for (const [f, fn] of [['src/server.mjs', withServerHunks], ['src/guest-view.mjs', withGuestHunks], ['src/signin-roles.mjs', withRolesHunks]]) writeFileSync(join(top, f), fn(readFileSync(join(ROOT, f), 'utf8')));
  const from = (f) => import(pathToFileURL(join(top, f)).href); const { createDeskServer } = await from('src/server.mjs'); const { openStore: open } = await from('src/store.mjs'); const { openPasscodes } = await from('src/auth.mjs');
  const store = open(':memory:', { ...CONFIG, ...config }); const pass = 'made up lamp words'; const passcodes = openPasscodes(join(x.top, 'passcodes.json')); for (const u of ['owner1', 'guest1']) passcodes.set(u, pass); const bases = {};
  for (const publicMode of [false, true]) { const s = createDeskServer(store, publicMode ? { publicMode, passcodes } : {}); await new Promise((r) => s.listen(0, '127.0.0.1', r)); t.after(() => { s.closeAllConnections(); s.close(); }); bases[publicMode] = `http://127.0.0.1:${s.address().port}`; }
  const call = async (user, path, { method = 'GET', out = false } = {}) => { const headers = { 'content-type': 'application/json' }; if (out) { const l = await fetch(`${bases.true}/login`, { method: 'POST', headers, body: JSON.stringify({ user, passcode: pass }) }); headers.cookie = l.headers.get('set-cookie').split(';')[0]; } else headers['x-desk-user'] = user;
    const r = await fetch(bases[out] + path, { method, headers, ...(method === 'GET' ? {} : { body: '{}' }) }); const buf = Buffer.from(await r.arrayBuffer()); let body = null; try { body = JSON.parse(buf); } catch { /* an image */ } return { status: r.status, headers: r.headers, buf, body }; };
  return { store, call, top };
}
test('CRD-T6 s1 s2 s3 over the wire: the owner gets the picture with safe headers, a guest 403, any other method nothing', async (t) => {
  await load('ticket-shots.mjs', 'ticketShot'); const x = tree(t); const a = png(1920, 1080, 'wire'); const file = x.put('root/wire.png', a); const { store, call } = await wired(t, x, { tickets: { shots: { roots: [x.root] } } });
  const { key } = store.createTicket({ version: 'V', category: 'C', feature: 'F', name: 'Lamp', repo: 'lamp-repo' }, 'owner1'); store.update(key, { fields: { liveShots: [file, x.at('root/gone.png')] } }, 'owner1'); const path = `/api/tickets/${key}/shot`; const before = [JSON.stringify(store.get(key)), readdirSync(x.root).join()];
  for (const out of [false, true]) { const r = await call('owner1', `${path}?n=0`, { out }); assert.equal(r.status, 200); assert.ok(r.buf.equals(a)); const h = (k) => r.headers.get(k); assert.deepEqual([h('content-type'), h('x-shot-total'), h('x-shot-name'), h('x-content-type-options'), h('cache-control'), h('content-security-policy')], ['image/png', '2', 'wire.png', 'nosniff', 'no-store', "default-src 'none'"]); }
  assert.deepEqual((await call('owner1', path)).body, { on: true, total: 2 }); for (const [k, q] of [[key, '?n=0'], [key, ''], ['T-9999', '?n=0'], ['T-9999', '']]) { const g = await call('guest1', `/api/tickets/${k}/shot${q}`, { out: true }); assert.deepEqual([g.status, g.body], [403, { error: 'owner_only' }], k + q); }
  assert.equal((await call('owner1', '/api/tickets/T-9999/shot?n=0')).status, 404); const miss = await call('owner1', `${path}?n=1`); assert.deepEqual([miss.status, miss.body], [404, { error: 'no_shot' }]);
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) for (const [who, out] of [['owner1', false], ['guest1', true]]) assert.ok([403, 404, 405].includes((await call(who, `${path}?n=0`, { method, out })).status), `${method} ${who}`); assert.deepEqual([JSON.stringify(store.get(key)), readdirSync(x.root).join()], before, 'nothing written');
});
test('CRD-T6 s3b with the sign-in on: an owner gets the picture at both doors, a view user 403, an agent token and nobody are refused by the rule of the route', async (t) => {
  await load('ticket-shots.mjs', 'ticketShot'); const x = tree(t); const a = png(1920, 1080, 'door'); const file = x.put('root/door.png', a); const { top } = await wired(t, x, {}); for (const f of ['test', 'config.example.json']) cpSync(join(ROOT, f), join(top, f), { recursive: true });
  const { doorsDesk, signInConfig } = await import(pathToFileURL(join(top, 'test/fixtures/signin-doors.mjs')).href); const d = await doorsDesk(t, { config: signInConfig({ tickets: { shots: { roots: [x.root] } } }) }); d.store.update('T-0001', { fields: { liveShots: [file] } }, 'owner1'); const path = '/api/tickets/T-0001/shot';
  for (const door of ['local', 'public']) { const own = await d.cookieOf(door, 'owner1'), view = await d.cookieOf(door, 'viewer1'); const r = await d.call(door, 'GET', `${path}?n=0`, { cookie: own }); assert.deepEqual([r.status, r.headers['content-type'], r.headers['x-shot-total'], r.headers['content-length']], [200, 'image/png', '1', String(a.length)], door); assert.deepEqual((await d.call(door, 'GET', path, { cookie: own })).json, { on: true, total: 1 });
    for (const q of ['', '?n=0']) { const v = await d.call(door, 'GET', path + q, { cookie: view }); assert.deepEqual([v.status, v.json], [403, { error: 'owner_only' }], `${door}: a view user`); } const n = await d.call(door, 'GET', `${path}?n=0`); assert.ok([401, 403].includes(n.status), `${door}: nobody, ${n.status}`); }
  const g = await d.call('local', 'GET', `${path}?n=0`, { token: d.token().token ?? d.token() }); assert.deepEqual([g.status, g.json?.error], [403, 'agent_scope'], 'a picture is for people');
});
test('CRD-T6 s4 the page and the server list the same pictures in the same order', async () => {
  const M = await load('ticket-shots.mjs', 'shotPaths'); const { P } = panelJs(); need(P, 'shotList'); const names = (t) => plain(P.shotList(plain(t)).served.map((x) => x.name)); const server = (t) => M.shotPaths(plain(t)).map((p) => basename(p));
  const big = SHAPES.pictures(); assert.equal(server(big).length, 60, 'the first 60'); assert.deepEqual(names(big), server(big)); assert.deepEqual(plain(P.shotList(big).served.map((x) => x.n)), Array.from({ length: 60 }, (_, i) => i));
  const mixed = mk({}, { screenshots: ['/z/last.png', 'https://lamp.example/a.png'], beforeAfter: '/z/ba.png', designShots: { a: '/z/no.png' }, shots: ['/z/s 1.png', '  /z/s2.PNG  ', '/z/first.png', 'z/rel.png'], screenshotFiles: ['~/z/home.png', '/z/first.png', '/z/x.jpg', 7, null], liveShots: ['/z/first.png'] });
  assert.deepEqual(plain(names(mixed)), ['first.png', 'home.png', 's2.PNG', 'ba.png', 'last.png']); assert.deepEqual(server(mixed), plain(names(mixed)));
  const l = plain(P.shotList(plain(mixed))); assert.deepEqual(l.inline, ['https://lamp.example/a.png']); for (const w of ['/z/s 1.png', 'z/rel.png', '/z/x.jpg', '/z/no.png']) assert.ok(l.named.some((n) => n.text.includes(w)), `named: ${w}`); assert.ok(plain(P.shotList(big)).named.some((n) => n.text === PNGS[60] && n.name === 'lamp-61.png'), 'the 61st is named');
  assert.equal(names({ key: 'T-1' }).length, 0); assert.equal(server({ key: 'T-1' }).length, 0);
});
const rows = { guest: readFileSync(join(ROOT, 'src/guest-view.mjs'), 'utf8'), list: readFileSync(join(ROOT, 'test/sgn-t2-routes.mjs'), 'utf8'), server: readFileSync(join(ROOT, 'src/server.mjs'), 'utf8'), roles: readFileSync(join(ROOT, 'src/signin-roles.mjs'), 'utf8') }; const wiredIn = rows.guest === withGuestHunks(rows.guest) && rows.list === withRoutesHunks(rows.list) && rows.server === withServerHunks(rows.server) && rows.roles === withRolesHunks(rows.roles);
test('CRD-T6 s5 the route stands in the server, in GUEST_ROUTES and in the list of SGN-T2', { todo: wiredIn ? false : 'the integrator puts in the lines of 9.4 (test/helpers/crd-hunks.mjs)' }, () => {
  assert.match(rows.server, /await ticketShot\(\{ key: \w+(\[1\])?, query: url\.searchParams, guest: see\.guest/); assert.match(rows.guest, /own\('GET', \/\^\\\/api\\\/tickets\\\/T-\\d\+\\\/shot\$\/, 'crd-t6-ticket-shot-route'\)/); assert.match(rows.roles, /row\('ticket-shot', 'GET', .*PEOPLE\)/); assert.match(rows.list, /GET +\/api\/tickets\/T-1\/shot +both +av/);
});

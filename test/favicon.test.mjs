// FAV-T1..T4 the Dev Desk tab icon (T-0136, team 10, round r14)
// Owner words (12-15): "Something I forgot, dev does don't have a favicon. I think we need to have a favicon for that.
// Whatever it is, like, but just build one and then apply it. It seems very not professional to have that, not have that."
// Seam: the files in public/ and the two listeners of createDeskServer (local, and public with sign-in), read over HTTP.
// FAV-T1 every public/*.html head carries the icon links (login.html carries the same svg as a data URI).
// FAV-T2 the local listener serves favicon.svg, favicon.ico, apple-touch-icon.png with their types and exact bytes.
// FAV-T3 the three files are real: PNG 180x180, ICO with one 32x32 PNG entry, SVG light + dark, no script or links.
// FAV-T4 nothing else opens; public listener: signed out 302 /login, signed in 200.
// Red before: no icon files, no links, no ASSETS entries (all four fail for the missing feature).
// Mutations (builder, inverse edit): index.html drop apple-touch line (T1); login data URI colour drift (T1);
//   x-icon -> png (T2); drop the dark rule from favicon.svg (T3); extra '/favicon.png' ASSETS entry (T4).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';
import { openPasscodes } from '../src/auth.mjs';

const PUB = fileURLToPath(new URL('../public/', import.meta.url));
const CONFIG = { users: ['owner', 'manager'], owners: ['owner'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {} };
const FILES = { '/favicon.svg': 'image/svg+xml', '/favicon.ico': 'image/x-icon', '/apple-touch-icon.png': 'image/png' };
const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const need = (name) => { const p = join(PUB, name); assert.ok(existsSync(p), `public/${name} does not exist`); return readFileSync(p); };
const links = (html) => {
  const head = /<head[^>]*>([\s\S]*?)<\/head>/i.exec(html); assert.ok(head, 'page has no <head>');
  return [...head[1].matchAll(/<link\b[^>]*>/gi)].map((m) => {
    const a = {}; for (const x of m[0].matchAll(/([\w-]+)\s*=\s*"([^"]*)"/g)) a[x[1].toLowerCase()] = x[2]; return a;
  });
};
async function local(t) {
  const server = createDeskServer(openStore(':memory:', CONFIG));
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  return `http://127.0.0.1:${server.address().port}`;
}
async function publicDesk(t) {
  const passcodes = openPasscodes(join(mkdtempSync(join(tmpdir(), 'fav-pass-')), 'passcodes.json'));
  passcodes.set('owner', 'correct horse battery');
  const server = createDeskServer(openStore(':memory:', CONFIG), { publicMode: true, passcodes });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const go = (path, opts = {}) => fetch(base + path, { redirect: 'manual', ...opts, headers: { 'content-type': 'application/json', ...(opts.headers || {}) } });
  return { go, signIn: async () => (await go('/login', { method: 'POST', body: JSON.stringify({ user: 'owner', passcode: 'correct horse battery' }) })).headers.get('set-cookie').split(';')[0] };
}

test('FAV-T1 every served page head carries the icon links', async (t) => {
  const svgText = need('favicon.svg').toString('utf8');
  const pages = readdirSync(PUB).filter((n) => n.endsWith('.html'));
  assert.ok(pages.includes('index.html') && pages.includes('login.html'), 'index.html and login.html expected');
  for (const page of pages) {
    const ls = links(readFileSync(join(PUB, page), 'utf8'));
    if (page === 'login.html') {
      const icons = ls.filter((l) => l.rel === 'icon');
      assert.equal(icons.length, 1, 'login.html: exactly one rel=icon');
      assert.ok(icons[0].href.startsWith('data:image/svg+xml,'), 'login.html icon is an inline svg data URI');
      assert.equal(decodeURIComponent(icons[0].href.slice('data:image/svg+xml,'.length)), svgText, 'login.html icon equals public/favicon.svg');
      assert.ok(!icons[0].href.includes('0f766e'), 'old teal icon is gone');
      continue;
    }
    const has = (rel, href, extra) => ls.some((l) => l.rel === rel && l.href === href && Object.entries(extra).every(([k, v]) => l[k] === v));
    assert.ok(has('icon', '/favicon.svg', { type: 'image/svg+xml' }), `${page}: svg icon link`);
    assert.ok(has('icon', '/favicon.ico', { sizes: '32x32' }), `${page}: ico icon link`);
    assert.ok(has('apple-touch-icon', '/apple-touch-icon.png', {}), `${page}: apple-touch-icon link`);
  }
  const d = await publicDesk(t);
  const r = await d.go('/login'); assert.equal(r.status, 200);
  const served = links(await r.text()).filter((l) => l.rel === 'icon');
  assert.equal(served.length, 1);
  assert.equal(decodeURIComponent(served[0].href.slice('data:image/svg+xml,'.length)), svgText, 'served sign-in page carries the same svg');
});

test('FAV-T2 the local listener serves the three files', async (t) => {
  const base = await local(t);
  for (const [path, type] of Object.entries(FILES)) {
    const disk = need(path.slice(1));
    const r = await fetch(base + path);
    assert.equal(r.status, 200, `${path} status`);
    assert.ok(r.headers.get('content-type').startsWith(type), `${path} type ${r.headers.get('content-type')}`);
    assert.ok(Buffer.from(await r.arrayBuffer()).equals(disk), `${path} bytes equal the file`);
  }
});

test('FAV-T3 the files are real', () => {
  const png = need('apple-touch-icon.png');
  assert.ok(png.subarray(0, 8).equals(PNG_SIG), 'touch icon PNG signature');
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [180, 180], 'touch icon 180x180');
  const ico = need('favicon.ico');
  assert.deepEqual([...ico.subarray(0, 4)], [0, 0, 1, 0], 'ico header');
  assert.equal(ico.readUInt16LE(4), 1, 'ico entry count');
  assert.deepEqual([ico[6], ico[7]], [32, 32], 'ico entry 32x32');
  assert.equal(ico.readUInt32LE(14), ico.length - 22, 'ico entry size');
  assert.equal(ico.readUInt32LE(18), 22, 'ico entry offset');
  assert.ok(ico.subarray(22, 30).equals(PNG_SIG), 'ico payload is PNG');
  assert.deepEqual([ico.readUInt32BE(22 + 16), ico.readUInt32BE(22 + 20)], [32, 32], 'ico payload 32x32');
  const svg = need('favicon.svg').toString('utf8');
  assert.ok(svg.startsWith('<svg') && svg.trimEnd().endsWith('</svg>'), 'svg root');
  for (const s of ['viewBox="0 0 32 32"', '#0969dd', '#4d9dff', 'prefers-color-scheme:dark']) assert.ok(svg.includes(s), `svg has ${s}`);
  assert.ok(!svg.includes('<script') && !svg.includes('href') && !svg.includes('url('), 'svg has no script, href or url(');
  assert.deepEqual(svg.match(/http[^"]*/g), ['http://www.w3.org/2000/svg'], 'only the xmlns is a http reference');
  assert.ok(Buffer.byteLength(svg) < 2000, 'svg under 2000 bytes');
});

test('FAV-T4 nothing else opens, the gate is unchanged', async (t) => {
  const base = await local(t);
  for (const p of ['/favicon.png', '/apple-touch-icon-precomposed.png', '/public/favicon.svg', '/favicon.svg.bak', '/favicon.svg%2f..%2f..%2fsrc%2fserver.mjs']) {
    assert.notEqual((await fetch(base + p)).status, 200, `${p} must not open`);
  }
  const d = await publicDesk(t);
  for (const p of Object.keys(FILES)) {
    const r = await d.go(p); assert.equal(r.status, 302, `${p} signed out`); assert.equal(r.headers.get('location'), '/login');
  }
  const cookie = await d.signIn();
  for (const [p, type] of Object.entries(FILES)) {
    const r = await d.go(p, { headers: { cookie } });
    assert.equal(r.status, 200, `${p} signed in`); assert.ok(r.headers.get('content-type').startsWith(type), `${p} type`);
  }
});

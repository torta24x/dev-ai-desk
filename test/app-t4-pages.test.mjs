// APP-T4 [sev:high] the two pages link the manifest; nothing caches or registers a worker (T-0446)
// Owner words (voice, 2 January 2027): "like an internal app that can open? Prefer to have an internal app rather than having a dedicated page, but anything works fine in public and private URL both."
// §1 public/index.html: one line after the apple-touch-icon line; its 3 icon links stay.
// §2 public/login.html: line 4 is still one line, with the manifest link and the touch icon appended; same meta tags; same line count.
// §3 the pages as served (GET /login on the public door, GET / on the local door) carry the manifest link with crossorigin.
// §4 no viewport-fit in public/*.html; no element with the Reload test id; no serviceWorker and no "caches." in public/ (html, js) and src/app-install.mjs.
// Mutants: crossorigin dropped; a worker registered in app.js; the links put on a new line of login.html.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fourDesks, PUB, ROOT } from './helpers/app-kit.mjs';

const MANIFEST = '<link rel="manifest" href="/app.webmanifest" crossorigin="use-credentials">';
const TOUCH = '<link rel="apple-touch-icon" href="/app-180.png">';
const LOGIN_LINES = 91; // public/login.html at main 0a3fcca: the links are appended to line 4, so the count does not move
const lines = (name) => readFileSync(join(PUB, name), 'utf8').split('\n');
const linksOf = (html) => [...(/<head[^>]*>([\s\S]*?)<\/head>/i.exec(html)?.[1] ?? '').matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]);

test('APP-T4 s1 index.html: one new line, in the place of C6', () => {
  const l = lines('index.html').map((x) => x.trim());
  const touch = l.findIndex((x) => x === '<link rel="apple-touch-icon" href="/apple-touch-icon.png">');
  assert.ok(touch > 0, 'the apple-touch-icon line is there');
  assert.equal(l[touch + 1], MANIFEST, 'the manifest link is the line right after the apple-touch-icon line');
  const head = linksOf(lines('index.html').join('\n'));
  for (const want of ['<link rel="icon" href="/favicon.svg" type="image/svg+xml">', '<link rel="icon" href="/favicon.ico" sizes="32x32">', '<link rel="apple-touch-icon" href="/apple-touch-icon.png">'])
    assert.ok(head.some((x) => x.startsWith(want.slice(0, -1))), `kept: ${want}`);
  assert.equal(head.filter((x) => /rel="manifest"/.test(x)).length, 1, 'one manifest link');
});

test('APP-T4 s2 login.html: the links ride on line 4', () => {
  const l = lines('login.html');
  assert.equal(l.length - 1, LOGIN_LINES, 'no line added or taken');
  assert.ok(l[3].startsWith('<link rel="icon" href="data:image/svg+xml,'), 'line 4 is the icon link');
  assert.ok(l[3].endsWith(MANIFEST + TOUCH), 'line 4 ends with the manifest link and the touch icon, in this order');
  assert.equal(l.join('\n').split(MANIFEST).length - 1, 1, 'one manifest link');
  assert.equal((l.join('\n').match(/<meta\b/g) ?? []).length, 2, 'charset and viewport, nothing else');
  assert.ok(!/apple-mobile-web-app|viewport-fit/.test(l.join('\n')), 'no apple meta');
});

test('APP-T4 s3 the pages as served carry the links', async (t) => {
  const d = await fourDesks(t, { title: 'Quiet Harbour Desk' });
  const login = await d['public-off'].get('/login'); assert.equal(login.status, 200);
  assert.ok(linksOf(login.text).includes(MANIFEST), 'GET /login: the manifest link with crossorigin="use-credentials"');
  assert.ok(linksOf(login.text).includes(TOUCH), 'GET /login: the touch icon /app-180.png');
  const board = await d['local-off'].get('/'); assert.equal(board.status, 200);
  assert.ok(linksOf(board.text).includes(MANIFEST), 'GET /: the manifest link with crossorigin="use-credentials"');
  for (const [n, r] of [['/login', login], ['/', board]]) assert.ok(!r.text.includes('appReload'), `GET ${n}: no element with the Reload test id`);
  const sign = await d['local-on'].get('/login'); assert.equal(sign.status, 200);
  assert.ok(linksOf(sign.text).includes(MANIFEST), 'the local sign-in page: the manifest link');
});

test('APP-T4 s4 no viewport-fit, no worker, no cache', () => {
  const files = readdirSync(PUB).filter((n) => /\.(html|js|mjs)$/.test(n));
  assert.ok(files.includes('index.html'));
  for (const n of files) {
    const text = readFileSync(join(PUB, n), 'utf8');
    if (n.endsWith('.html')) assert.ok(!/viewport-fit/.test(text), `${n}: viewport-fit`);
    assert.ok(!/appReload/.test(text), `public/${n}: no Reload test id`);
    assert.ok(!/serviceWorker/.test(text), `public/${n}: serviceWorker`); assert.ok(!/caches\./.test(text), `public/${n}: caches.`);
  }
  const mod = join(ROOT, 'src', 'app-install.mjs'); assert.ok(existsSync(mod), 'src/app-install.mjs must exist');
  const src = readFileSync(mod, 'utf8'); assert.ok(!/serviceWorker/.test(src) && !/caches\./.test(src), 'src/app-install.mjs: no worker, no cache');
});

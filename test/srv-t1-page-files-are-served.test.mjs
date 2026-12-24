// SRV-T1 [sev:high] Dev Desk T-0235: the server hands out every file that the desk page loads.
// Owner words (2026-12-08, verbatim): "Are you hallucinating? Did you check by Playwright? I can't open the page"
// Seen 2026-12-24: a new file of public/ was imported by the page and not in the ASSETS list of src/server.mjs: one 404, and the whole page stayed empty.
// SRV-T1 s1 from public/index.html through every script, style sheet, icon and import (static, or import('./x.js')): each file is there, answers 200, with its own content type and its own bytes.
// SRV-T1 s2 the walk itself finds each way a file can be named. A new file needs no edit here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';

const CONFIG = { users: ['owner1'], owners: ['owner1'], agents: [], maxBuilding: 8, similarAt: 0.5, models: {} };
const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.png': 'image/png', '.woff2': 'font/woff2' };
const local = (ref, from) => { const u = new URL(ref, `http://desk${from}`); return u.origin === 'http://desk' && u.protocol === 'http:' ? u.pathname : null; };
const uncommented = (js) => js.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ');
const importsOf = (js) => { const t = uncommented(js); return [...[...t.matchAll(/(?:^|[;}\n])\s*(?:import|export)\s+(?:[\w$\s{},*]+?\s+from\s*)?(['"])([^'"\n]+)\1/g)].map((m) => m[2]), ...[...t.matchAll(/\bimport\(\s*(['"])([^'"\n]+)\1\s*\)/g)].map((m) => m[2])]; };
function refsOf(path, text) { // what one file loads, as the names stand in it
  if (path.endsWith('.css')) return [...text.replace(/\/\*[\s\S]*?\*\//g, ' ').matchAll(/@import\s+(?:url\(\s*)?['"]?([^'")\s;]+)/g)].map((m) => m[1]);
  if (/\.m?js$/.test(path)) return importsOf(text);
  if (path !== '/') return [];
  const html = text.replace(/<!--[\s\S]*?-->/g, ' '), out = [];
  for (const [, attrs, body] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) { const src = /\bsrc\s*=\s*["']([^"']+)/.exec(attrs)?.[1]; if (src) out.push(src); else out.push(...importsOf(body)); }
  for (const [tag] of html.replace(/<script\b[\s\S]*?<\/script>/g, ' ').matchAll(/<link\b[^>]*>/g)) if (/\brel\s*=\s*["'](?:stylesheet|modulepreload|icon|apple-touch-icon)["']/.test(tag)) out.push(/\bhref\s*=\s*["']([^"']+)/.exec(tag)[1]);
  return out;
}
const fileOf = (path) => new URL(`../public${path === '/' ? '/index.html' : path}`, import.meta.url);
function walk() { // path -> the file that asks for it
  const found = new Map([['/', 'the address']]);
  for (const [path] of found) { let text; try { text = readFileSync(fileOf(path), 'utf8'); } catch { continue; } for (const ref of refsOf(path, text)) { const next = local(ref, path); if (next && !found.has(next)) found.set(next, path); } }
  return found;
}

test('SRV-T1 s1 every file the page loads is handed out, with the right type', async (t) => {
  const server = createDeskServer(openStore(':memory:', CONFIG)); await new Promise((r) => { server.listen(0, '127.0.0.1', r); }); t.after(() => { server.closeAllConnections(); server.close(); }); const base = `http://127.0.0.1:${server.address().port}`;
  const files = walk(); assert.ok(files.size > 40, `only ${files.size} files found: the walk is broken`); assert.ok([...files.values()].some((from) => from.endsWith('.js')), 'and some only through an import'); const bad = [];
  for (const [path, from] of files) {
    const r = await fetch(base + path), body = Buffer.from(await r.arrayBuffer()), type = r.headers.get('content-type')?.split(';')[0], want = path === '/' ? 'text/html' : TYPES[extname(path)];
    if (r.status !== 200) bad.push(`${path} (loaded by ${from}): ${r.status}`); else if (type !== want) bad.push(`${path}: ${type}, wanted ${want ?? `a type for ${extname(path)} in this test`}`); else if (path !== '/' && !body.equals(readFileSync(fileOf(path)))) bad.push(`${path}: other bytes than the file`);
  }
  assert.deepEqual(bad, [], 'a file of the page is not served: add it to ASSETS in src/server.mjs');
});
test('SRV-T1 s2 the walk reads every way to name a file, and no comment or other host', () => {
  assert.deepEqual(refsOf('/a.js', "import { a,\n  b } from './b.js'; import * as c from './c.js';\nimport './d.js';\nexport { e } from './e.js';\nawait import('./f.js');\n// import x from './no.js'\n/* import y from './no.js' */\nconst s = 'important';"), ['./b.js', './c.js', './d.js', './e.js', './f.js']);
  assert.deepEqual(refsOf('/', '<link rel="icon" href="/i.svg"><link href="/a.css" rel="stylesheet"><!-- <script src="/no.js"></script> --><script src="/b.js"></script><script type="module">\nimport { x } from \'/c.js\'; // note\n</script>').sort(), ['/a.css', '/b.js', '/c.js', '/i.svg']); assert.deepEqual(refsOf('/a.css', "@import url('/b.css'); /* @import '/no.css'; */"), ['/b.css']);
  assert.deepEqual([local('https://fonts.example/x.css', '/'), local('./b.js', '/a.js'), local('/c.js', '/a.js'), local('data:text/css,x', '/')], [null, '/b.js', '/c.js', null]);
});

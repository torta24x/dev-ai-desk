// GRID-T01 GRID-T02 GRID-T03 [sev:med] Dev Desk T-0140 (owner 12-16: "need the left one for all view, and also the day and warm one").
// One shared grid (claude-kit grid.css, 40 px + 8 px lines, class g-page) on every view; three themes: dark, light, warm.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(join(ROOT, f), 'utf8');
const CONFIG = { users: ['owner', 'manager'], owners: ['owner'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {} };

test('GRID-T01 the server serves /grid.css; index.html links it before theme.css and puts g-page on body and every main', async (t) => {
  const server = createDeskServer(openStore(':memory:', CONFIG));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const r = await fetch(`http://127.0.0.1:${server.address().port}/grid.css`, { headers: { 'x-desk-user': 'owner' } });
  assert.equal(r.status, 200);
  assert.ok(r.headers.get('content-type').startsWith('text/css'));
  assert.match(await r.text(), /\.g-page/);
  const html = read('public/index.html');
  const at = (s) => html.indexOf(s);
  assert.ok(at('href="/grid.css"') > 0 && at('href="/grid.css"') < at('href="/theme.css"'), 'grid.css linked before theme.css');
  assert.match(html.match(/<body[^>]*>/)[0], /class="[^"]*\bg-page\b/);
  const mains = html.match(/<main\b[^>]*>/g);
  assert.ok(mains.length >= 4);
  for (const m of mains) assert.match(m, /class="[^"]*\bg-page\b/, m);
});

test('GRID-T02 the Activity view (.act and the flow .fstage) carries g-page; no 24 px grid rule is left in the css', () => {
  const js = read('public/activity.js');
  assert.match(js, /className: 'act g-page'/);
  assert.match(js, /className: 'fstage g-page'/);
  for (const f of ['public/flow.css', 'public/ui-views.css']) {
    const css = read(f).replace(/\/\*[\s\S]*?\*\//g, '');
    assert.ok(!/24px 24px/.test(css), `${f}: no 24px background-size`);
    assert.ok(!/linear-gradient\(var\(--grid\)/.test(css), `${f}: no own grid gradient`);
  }
  for (const f of ['public/ui.css']) assert.ok(!/^main\{[^}]*background:var\(--bg\)/m.test(read(f)), 'main no longer paints a flat bg over the grid');
});

const lum = (hex) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('GRID-T03 theme.css has a warm set: paper #f7f1e6, same names as light, dark text, AA contrast', () => {
  const css = read('public/theme.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const grab = (sel) => { const m = css.match(new RegExp(`${sel.replace(/[[\]"]/g, '\\$&')}\\s*\\{([^}]*)\\}`)); return m && new Map([...m[1].matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((x) => [x[1], x[2].trim()])); };
  const warm = grab(':root[data-theme="warm"]'), light = grab(':root[data-theme="light"]');
  assert.ok(warm, 'warm block exists');
  assert.equal(warm.get('--bg'), '#f7f1e6');
  for (const k of light.keys()) if (/^--(bg|surface|border|text|brand|status|violet)/.test(k)) assert.ok(warm.has(k), `warm sets ${k}`);
  for (const bg of ['--bg', '--surface', '--surface-2']) for (const fg of ['--text', '--text-muted', '--brand', '--violet', '--status-good', '--status-warn', '--status-critical'])
    assert.ok(ratio(warm.get(fg), warm.get(bg)) >= 4.5, `${fg} on ${bg} ${ratio(warm.get(fg), warm.get(bg)).toFixed(2)}`);
  assert.match(warm.get('color-scheme') ?? css.match(/data-theme="warm"\][^}]*color-scheme:\s*(\w+)/)?.[1] ?? '', /light/);
  assert.match(css, /html\[data-theme="warm"\] \.act/);
});

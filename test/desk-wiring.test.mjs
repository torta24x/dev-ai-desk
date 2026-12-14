// DSK-T06 DSK-T07 [sev:med] Dev Desk T-0120: the redesign files are served and index.html wires them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG = { users: ['owner', 'manager'], owners: ['owner'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {} };

async function local(t) {
  const server = createDeskServer(openStore(':memory:', CONFIG));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;
  return (path) => fetch(base + path, { headers: { 'x-desk-user': 'owner' } });
}

test('DSK-T06 the server serves theme.css, ui.css, ui-views.css as text/css and shell.js as text/javascript; an unknown css is not 200', async (t) => {
  const get = await local(t);
  for (const p of ['/theme.css', '/ui.css', '/ui-views.css']) {
    const r = await get(p); assert.equal(r.status, 200, p);
    assert.ok(r.headers.get('content-type').startsWith('text/css'), p);
    await r.text();
  }
  const js = await get('/shell.js'); assert.equal(js.status, 200, '/shell.js');
  assert.ok(js.headers.get('content-type').startsWith('text/javascript'));
  await js.text();
  const no = await get('/nope.css'); assert.notEqual(no.status, 200); await no.text();
});

test('DSK-T07 index.html: link order, theme boot script, first-script guard, header, filters, shell.js, ids and literals', () => {
  const html = readFileSync(join(ROOT, 'public', 'index.html'), 'utf8');
  const at = (s) => html.indexOf(s);
  const fs = at('href="/flowswitch.css"'), th = at('href="/theme.css"'), ui = at('href="/ui.css"'), uv = at('href="/ui-views.css"');
  assert.ok(fs >= 0 && th > fs && ui > th && uv > ui, 'theme, ui, ui-views after flowswitch.css, in that order');
  const boot = html.match(/<script id="themeBoot">([\s\S]*?)<\/script>/);
  assert.ok(boot, 'themeBoot script exists');
  assert.ok(at('<script id="themeBoot">') < at('<link'), 'themeBoot before the first <link');
  for (const w of ['desk-theme', 'try', 'catch']) assert.ok(boot[1].includes(w), `themeBoot contains ${w}`);
  const first = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(first && first[1].includes('const COLS ='), 'first plain inline script still holds const COLS =');
  assert.ok(html.includes('<header>'), 'header is a bare tag');
  assert.match(html.match(/<[^>]*id="filters"[^>]*>/)[0], /\bhidden\b/);
  assert.match(html.match(/<[^>]*id="filtBtn"[^>]*>/)[0], /aria-expanded="false"/);
  const shell = at('<script type="module" src="/shell.js"></script>');
  assert.ok(shell >= 0, 'shell.js module script present');
  const inline = [...html.matchAll(/<script type="module">/g)].map((m) => m.index);
  assert.ok(inline.length > 0 && shell > inline.at(-1), 'shell.js after the last inline module script');
  for (const id of ['title', 'me', 'filtBtn', 'count', 'actBtn', 'accBtn', 'deskTab', 'usageTab', 'flowSw', 'newBtn', 'outBtn', 'cards', 'usageMain', 'filters', 'boardMain', 'board', 'dlg', 'dlgBody']) {
    assert.ok(html.includes(`id="${id}"`), `id ${id}`);
  }
  assert.ok(html.includes('data-testid="usage-tab"') && html.includes('data-testid="usage-main"'));
  assert.ok(/:root\{[^}]*--fs-bump:2px/.test(html), '--fs-bump:2px in the inline :root');
  assert.ok(html.includes('>Threads</button>'));
});

test('DSK-T07b index.html: sessionsView shows an empty state when there are no sessions', () => {
  const html = readFileSync(join(ROOT, 'public', 'index.html'), 'utf8');
  const start = html.indexOf('function sessionsView(a)');
  assert.ok(start >= 0, 'sessionsView exists');
  const src = html.slice(start, html.indexOf('async function activityPage'));
  assert.match(src, /recent\.length\s*===\s*0/, 'branches on no recent sessions');
  assert.match(src, /className:\s*'empty'[^)]*textContent:\s*'No sessions yet'/, 'renders .empty "No sessions yet"');
});

test('DSK-T19 the server serves panes.js and tables.js; shell.js imports them; index.html does not script them', async (t) => {
  const get = await local(t);
  for (const p of ['/panes.js', '/tables.js']) {
    const r = await get(p); assert.equal(r.status, 200, p);
    assert.ok(r.headers.get('content-type').startsWith('text/javascript'), p);
    await r.text();
  }
  const shell = readFileSync(join(ROOT, 'public', 'shell.js'), 'utf8');
  assert.ok(/from\s*['"]\.\/panes\.js['"]|import\(\s*['"]\.\/panes\.js['"]\s*\)|['"]\.\/panes\.js['"]/.test(shell), 'shell.js imports ./panes.js');
  assert.ok(/['"]\.\/tables\.js['"]/.test(shell), 'shell.js imports ./tables.js');
  const html = readFileSync(join(ROOT, 'public', 'index.html'), 'utf8');
  for (const m of html.matchAll(/<script\b[^>]*>/g)) assert.ok(!/panes|tables/.test(m[0]), `index.html script tag names panes/tables: ${m[0]}`);
});

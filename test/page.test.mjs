// Seam: the board page's own script, run against a real desk with just enough of a browser around it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';
import { openPasscodes } from '../src/auth.mjs';

const HTML = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'index.html'), 'utf8');
const SCRIPT = /<script>([\s\S]*)<\/script>/.exec(HTML)[1];
const CONFIG = { users: ['owner', 'manager'], owners: ['owner'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {} };

// An element that takes any property and ignores any call it does not need to answer.
function node(tag) {
  const own = { tag, value: '', options: [], open: false, textContent: '', kids: [],
    replaceChildren(...k) { own.kids = k; if (tag === 'select') { own.options = k; own.value = k[0]?.value ?? ''; } },
    append(...k) { own.kids.push(...k); } };
  return new Proxy(own, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => ((t[k] = v), true) });
}
async function runPage(t, server) {
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${server.address().port}`; const sent = []; const byId = new Map(); const location = { href: '/' };
  const page = { location, console, sent, setInterval: () => 0, localStorage: { getItem: () => null, setItem: () => {} },
    fetch: (path, opts = {}) => { sent.push([path, opts.headers?.['x-desk-user'] ?? null]); return fetch(base + path, opts); },
    document: { createElement: (tag) => node(tag), getElementById: (id) => byId.get(id) ?? byId.set(id, node(id === 'me' ? 'select' : 'div')).get(id) } };
  vm.runInNewContext(SCRIPT, page);
  for (let i = 0; location.href === '/' && !byId.get('count')?.textContent; i++) {
    if (i === 100) throw new Error('the page neither showed a board nor left for /login');
    await new Promise((r) => setTimeout(r, 20));
  }
  return { location, sent, byId };
}

test('a signed-out visitor on the public board is sent to the sign-in page, not left on a frozen board', async (t) => {
  const passcodes = openPasscodes(join(mkdtempSync(join(tmpdir(), 'desk-page-')), 'passcodes.json'));
  const p = await runPage(t, createDeskServer(openStore(':memory:', CONFIG), { publicMode: true, passcodes }));
  assert.equal(p.location.href, '/login');
});

test('the local board page picks a person first, then loads the board as that person', async (t) => {
  const p = await runPage(t, createDeskServer(openStore(':memory:', CONFIG)));
  assert.equal(p.byId.get('me').value, 'owner');
  assert.deepEqual(p.sent.at(-1), ['/api/board', 'owner']);
  assert.match(p.byId.get('count').textContent, /Tasks done: 0 of 0/);
});

test('when the desk refuses the page, the page says why instead of staying blank', async (t) => {
  const p = await runPage(t, createDeskServer(openStore(':memory:', { ...CONFIG, users: ['manager'] })));  // nobody to pick
  assert.match(p.byId.get('count').textContent, /no person/i);
});

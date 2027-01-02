// MOD-T17 [sev:high] Dev Desk T-0425: on a new desk, who adds a connector sees its module go on, and its tab, without loading the page again.
// Owner words (2027-01-01, verbatim): "connect and disconnect on the page"; found by the walk on a clean machine (MOD-T104): Repos still said "off"
// s1 a connector that is added: the modules are asked again, the tabs follow, the row says on; a refused one asks nothing
// s2 index.html wires the two screens that way
// Dev Desk T-0448 (changed ask; owner words verbatim: "connect and have a sub window and a sub window that keeps the process sequential. Rather than showing it like this. And even if you want to show it like this after it has been connected, I would want it to be side by side, not one on the left corner and the other on the right corner. That doesn't make a lot of sense. It's very difficult to correlate whether a module has been linked or not."):
//   s1 the card's Add goes through the steps (con-add-repo, walk-next, the two fields, walk-next, con-pass, con-save); the POSTs are /api/connectors then /api/connectors/test and no module call (a fresh desk switches it on by itself); the Modules row says "connected" with data-state on. s2 is as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { KINDS } from '../src/connectors-contract.mjs';
import { mountConnectors } from '../public/connectors.js';
import { mountModules } from '../public/modules.js';
import { browserPage } from './helpers/bab-dom.mjs';

const settle = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r)); };
test('MOD-T17 s1 the module of a new connector shows at once', async () => {
  const p = browserPage({ width: 1920, height: 1080 }), root = p.el('main', { id: 'setMain' }), box = p.el('div'), tab = p.el('button'); p.body.append(tab, root); root.append(box);
  const made = p.doc.createElement; Object.defineProperty(p.doc, 'createElement', { value: (t) => { const n = made.call(p.doc, t); if (t === 'dialog') Object.assign(n, { showModal() {}, close() {} }); return n; } });
  const repos = { kind: 'repos', label: 'Repos', about: '', state: 'off', reason: null, fix: null, status: null, needs: [], uses: [], neededBy: [], live: true, fixed: false, instances: 'many', found: false, tabs: [], jobs: [], data: [], fields: [], secrets: [] };
  const list = [], asked = [], tabs = []; let refuse = true; const answer = () => ({ kinds: KINDS, connectors: structuredClone(list), checklist: [], audit: [], broken: null, restart: false });
  const api = async (method, path, body) => { asked.push(`${method} ${path}`); if (path === '/api/connectors/test') return { test: { ok: true } }; if (path === '/api/modules') return { fresh: true, modules: [structuredClone(repos)] }; if (method === 'POST') { if (refuse) throw Object.assign(new Error('wrong passcode'), { code: 'bad_passcode' }); list.push({ id: 'c_00000000000a', secrets: {}, test: null, fromConfig: [], live: true, ...body.connector }); repos.state = 'on'; } return answer(); };
  let modules = {}; const connectors = mountConnectors({ document: p.doc, root: box, tab, isOwner: () => true, api, later: () => 0, onChange: () => modules.refresh() });
  modules = mountModules({ document: p.doc, root, connectors, connectorsBox: box, api, isOwner: () => true, tabs: { apply: (l) => tabs.push(l?.map((m) => `${m.kind} ${m.state}`).join() ?? null) }, later: () => 0, win: p.win });
  await connectors.prime(); await modules.prime(); await modules.page.show(); await settle(); const at = (id) => root.querySelector(`[data-testid="${id}"]`), press = async (id) => { p.press(at(id)); await settle(); }, type = (id, v) => { at(id).value = v; p.fire(at(id), 'input'); };
  await press('set-connectors'); await press('con-add-repo'); assert.equal(at('walk-step').getAttribute('data-step'), 'about'); await press('walk-next'); type('con-f-name', 'my-app'); type('con-f-path', '/first'); await press('walk-next'); type('con-pass', 'made up words'); asked.length = 0; await press('con-save'); assert.deepEqual(asked, ['POST /api/connectors'], 'refused: nothing changed');
  refuse = false; type('con-pass', 'made up words'); await press('con-save'); assert.deepEqual(asked.slice(1).filter((x) => x.startsWith('POST')), ['POST /api/connectors', 'POST /api/connectors/test'], 'save, test, and no module call'); assert.ok(asked.slice(1).includes('GET /api/modules'), 'the modules are read again'); assert.equal(tabs.at(-1), 'repos on', 'the tab of Branches may come');
  await press('set-modules'); assert.equal(at('mod-state').textContent, 'connected'); assert.equal(at('mod-state').getAttribute('data-state'), 'on');
});
test('MOD-T17 s2 the page is wired so', () => { assert.match(readFileSync(new URL('../public/index.html', import.meta.url), 'utf8'), /mountConnectors\(\{[^\n]*onChange: \(\) => modules\.refresh\?\.\(\)/); });

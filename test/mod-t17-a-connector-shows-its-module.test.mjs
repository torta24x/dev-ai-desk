// MOD-T17 [sev:high] Dev Desk T-0425: on a new desk, who adds a connector sees its module go on, and its tab, without loading the page again.
// Owner words (2027-01-01, verbatim): "connect and disconnect on the page"; found by the walk on a clean machine (MOD-T104): Repos still said "off"
// s1 a connector that is added: the modules are asked again, the tabs follow, the row says on; a refused one asks nothing
// s2 index.html wires the two screens that way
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
  const api = async (method, path, body) => { asked.push(`${method} ${path}`); if (path === '/api/modules') return { fresh: true, modules: [structuredClone(repos)] }; if (method === 'POST') { if (refuse) throw Object.assign(new Error('wrong passcode'), { code: 'bad_passcode' }); list.push({ id: 'c_00000000000a', secrets: {}, test: null, fromConfig: [], live: true, ...body.connector }); repos.state = 'on'; } return answer(); };
  let modules = {}; const connectors = mountConnectors({ document: p.doc, root: box, tab, isOwner: () => true, api, onChange: () => modules.refresh() });
  modules = mountModules({ document: p.doc, root, connectors, connectorsBox: box, api, isOwner: () => true, tabs: { apply: (l) => tabs.push(l?.map((m) => `${m.kind} ${m.state}`).join() ?? null) }, later: () => 0, win: p.win });
  await connectors.prime(); await modules.prime(); await modules.page.show(); await settle(); const at = (id) => root.querySelector(`[data-testid="${id}"]`), press = async (id) => { p.press(at(id)); await settle(); }, type = (id, v) => { at(id).value = v; p.fire(at(id), 'input'); };
  await press('set-connectors'); await press('con-add-repo'); type('con-f-name', 'my-app'); type('con-f-path', '/first'); type('con-pass', 'made up words'); asked.length = 0; await press('con-save'); assert.deepEqual(asked, ['POST /api/connectors'], 'refused: nothing changed');
  refuse = false; type('con-pass', 'made up words'); await press('con-save'); assert.deepEqual(asked.slice(1), ['POST /api/connectors', 'GET /api/modules']); assert.equal(tabs.at(-1), 'repos on', 'the tab of Branches may come');
  await press('set-modules'); assert.equal(at('mod-state').textContent, 'on');
});
test('MOD-T17 s2 the page is wired so', () => { assert.match(readFileSync(new URL('../public/index.html', import.meta.url), 'utf8'), /mountConnectors\(\{[^\n]*onChange: \(\) => modules\.refresh\?\.\(\)/); });

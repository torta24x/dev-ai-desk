// CON-T23 [sev:high] Dev Desk T-0425: the row of a repo says when config.json keeps Branches off, and what to change.
// The lead's ruling (1 Jan 2027, verbatim): "The file still wins ... the page row shows it and says what to change; the row must not say live."
// s1 branches.enabled false: its own text, and Edit stays: the connector itself is fine · s2 a name that config.json has: "from config.json", no Edit, as before
// 2027-01-01 (T-0425): with the modules the page wins over branches.enabled, so the row points at the switch and not at the file (MOD-T26 holds both screens).
// s3 both at once: both texts, no Edit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KINDS } from '../src/connectors-contract.mjs';
import { mountConnectors } from '../public/connectors.js';
import { browserPage } from './helpers/bab-dom.mjs';

const TEXT = 'Branches is off: press Connect at Repos and branches, under Modules';
async function rowWith(fromConfig) {
  const { doc, el, body } = browserPage(), root = el('div'), tab = el('button'); body.append(root, tab);
  const c = { id: 'c_00000000000a', kind: 'repo', name: 'my-app', path: '/first', secrets: {}, test: { at: null, ok: true, why: 'works', fix: null }, fromConfig, live: fromConfig.length === 0 };
  const page = mountConnectors({ document: doc, root, tab, isOwner: () => true, api: async () => ({ kinds: KINDS, connectors: [c], checklist: [], audit: [], broken: null, restart: false }) });
  await page.prime(); await page.show(); const row = root.querySelector('[data-testid="con-row"]'); assert.ok(row);
  return { text: row.textContent, edit: Boolean(row.querySelector('[data-testid="con-edit"]')), said: row.querySelector('[data-testid="con-off"]')?.textContent ?? null };
}
test('CON-T23 s1 Branches kept off by config.json', async () => { const r = await rowWith(['branches.enabled']); assert.equal(r.said, TEXT); assert.equal(r.edit, true); assert.doesNotMatch(r.text, /from config\.json|\blive\b/); });
test('CON-T23 s2 a name that config.json has', async () => { const r = await rowWith(['branches.repos']); assert.equal(r.said, null); assert.equal(r.edit, false); assert.match(r.text, /from config\.json/); const none = await rowWith([]); assert.deepEqual([none.said, none.edit], [null, true]); });
test('CON-T23 s3 both', async () => { const r = await rowWith(['branches.repos', 'branches.enabled']); assert.equal(r.said, TEXT); assert.equal(r.edit, false); assert.match(r.text, /from config\.json/); });

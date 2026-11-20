// Seam: public/filters.js, the board's chip filters, run as the browser runs it (a plain script that sets DeskFilters).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const SRC = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'filters.js'), 'utf8');
const F = (() => { const box = {}; vm.runInNewContext(SRC, box); return box.DeskFilters; })();
const plain = (x) => JSON.parse(JSON.stringify(x)); // values made in the script's own realm compare by content
const T = (key, o) => ({ key, repo: 'AC_ERP', category: 'Estimation', feature: 'Slabs', version: 'R1', status: 'inbox', priority: 'normal', ...o });
const tickets = [T('T-1'), T('T-2', { repo: 'dev-desk', status: 'ready' }), T('T-3', { repo: 'dev-desk', category: 'Board', priority: 'high' }), T('T-4', { repo: null })];
const chip = (facets, dim, value) => facets.find((s) => s.dim === dim).chips.find((c) => c.value === value);

test('every section lists its values with counts, and nothing is filtered at first', () => {
  const f = F.facets(tickets, {});
  assert.deepEqual(plain(f.map((s) => s.label)), ['Repo', 'Category', 'Feature', 'Version', 'Status', 'Priority']);
  assert.deepEqual(plain(f[0].chips.map((c) => [c.value, c.count, c.on])), [['AC_ERP', 1, true], ['dev-desk', 2, true], ['', 1, true]]);
  assert.equal(f[0].chips[2].label, 'No repo');
  assert.equal(F.visible(tickets, {}).length, 4);
});

test('a chip turned off hides its tickets at once, and counts follow the other sections', () => {
  let off = F.toggle({}, 'repo', 'AC_ERP');
  assert.deepEqual(plain(F.visible(tickets, off).map((t) => t.key)), ['T-2', 'T-3', 'T-4']);
  off = F.toggle(off, 'priority', 'high');
  const f = F.facets(tickets, off);
  assert.deepEqual([chip(f, 'repo', 'AC_ERP').on, chip(f, 'repo', 'dev-desk').count, chip(f, 'priority', 'high').count], [false, 1, 1]);
  assert.deepEqual(plain(F.visible(tickets, F.toggle(off, 'repo', 'AC_ERP')).map((t) => t.key)), ['T-1', 'T-2', 'T-4']);
});

test('None turns a whole section off and All turns it back on', () => {
  const none = F.none({}, 'status', tickets);
  assert.deepEqual(plain(F.visible(tickets, none)), []);
  assert.equal(F.visible(tickets, F.all(none, 'status')).length, 4);
});

test('picks are remembered per viewer, and a broken or missing store is no problem', () => {
  const mem = new Map(); const store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  F.save(store, 'owner', F.toggle({}, 'repo', 'AC_ERP'));
  assert.deepEqual(plain(F.load(store, 'owner')), { repo: ['AC_ERP'] });
  assert.deepEqual(plain(F.load(store, 'manager')), {});
  const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
  assert.deepEqual(plain(F.load(broken, 'owner')), {}); F.save(broken, 'owner', {});
  mem.set('desk-filters:owner', '{not json'); assert.deepEqual(plain(F.load(store, 'owner')), {});
});

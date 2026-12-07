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
  assert.equal(f[0].chips[2].label, 'Repo not set');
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

// Activity threads: one block per feature, rows for each ticket and its sub-asks.
const TK = (key, o) => ({ key, name: `Ticket ${key}`, feature: 'Board', status: 'building', agent: 'builder-1', ownerWords: `words of ${key}\nsecond line`, createdAt: '2026-11-20T10:00:00Z', fields: {}, ...o });
test('threads: one block per feature, newest owner words first, ticket rows and sub-ask rows', () => {
  const tickets = [
    TK('T-0001', { createdAt: '2026-11-19T10:00:00Z', fields: { asks: [{ n: 1, item: 'Chips', who: 'agent', state: 'done', note: '' }, { n: 2, item: 'Panel', who: 'owner', state: 'stuck', note: 'needs a word' }] } }),
    TK('T-0002', { createdAt: '2026-11-20T10:00:00Z', status: 'waiting_owner' }),
    TK('T-0003', { feature: 'QServer move', status: 'done', createdAt: '2026-11-18T10:00:00Z' }),
    TK('T-0004', { feature: 'QServer move', status: 'duplicate', createdAt: '2026-11-18T11:00:00Z' }),
  ];
  const th = plain(F.threads(tickets));
  assert.deepEqual(th.open.map((b) => [b.feature, b.ids]), [['Board', ['T-0002', 'T-0001']]]);
  assert.deepEqual(th.open[0].words, ['words of T-0002', 'words of T-0001']);
  assert.deepEqual(th.open[0].rows.map((r) => [r.id, r.item, r.who, r.state]), [
    ['T-0002', 'Ticket T-0002', 'owner', 'next'], ['T-0001', 'Ticket T-0001', 'agent', 'doing'], ['T-0001.1', 'Chips', 'agent', 'done'], ['T-0001.2', 'Panel', 'owner', 'stuck']]);
  assert.deepEqual(th.done.map((b) => [b.feature, b.ids]), [['QServer move', ['T-0004', 'T-0003']]]);
});

test('threads: a block whose last row goes done folds into the Done list', () => {
  const one = [TK('T-0001', { status: 'done' }), TK('T-0002', { status: 'duplicate', fields: { asks: [{ n: 1, item: 'x', who: 'agent', state: 'doing' }] } }),
    TK('T-0003', { status: 'review', fields: { asks: [{ n: 1, item: 'x', who: 'agent', state: 'doing' }] } })];
  assert.deepEqual([plain(F.threads(one)).open.length, plain(F.threads(one)).done.length], [1, 0]);
  one[2].status = 'done';                                                        // the last open row: a closed ticket's asks count as done
  assert.deepEqual([plain(F.threads(one)).open.length, plain(F.threads(one)).done.length], [0, 1]);
});

test('threads: a paused ticket waits (next), it is not being worked on', () => {
  assert.equal(plain(F.threads([TK('T-0001', { status: 'paused' })])).open[0].rows[0].state, 'next');
});

test('threads review: same feature name under another category is another thread; repeats count as done; manager moves next', () => {
  const th = plain(F.threads([
    TK('T-0001', { category: 'UI', version: 'V1', status: 'done' }),
    TK('T-0002', { category: 'Ops', version: 'V2', status: 'building' }),
    TK('T-0003', { feature: 'Rates', status: 'duplicate', fields: { asks: [{ n: 1, item: 'x', who: 'agent', state: 'next' }] } }),
    TK('T-0004', { feature: 'Inbox things', status: 'inbox' }), TK('T-0005', { feature: 'Inbox things', status: 'paused' }),
  ]));
  assert.deepEqual(th.open.map((b) => [b.feature, b.ids]).sort(), [['Board', ['T-0002']], ['Inbox things', ['T-0005', 'T-0004']]]);
  assert.deepEqual(th.done.map((b) => [b.feature, b.ids]).sort(), [['Board', ['T-0001']], ['Rates', ['T-0003']]]);
  assert.notEqual(th.open.find((b) => b.feature === 'Board').id, th.done.find((b) => b.feature === 'Board').id);
  assert.deepEqual(th.open.find((b) => b.feature === 'Inbox things').rows.map((r) => r.who), ['manager', 'manager']);
});

test('round 10: level names with " / " in them never merge two threads; a done ticket\'s asks count as done', () => {
  const th = plain(F.threads([TK('T-0001', { version: 'v1 / web', category: 'ui', feature: 'f' }), TK('T-0002', { version: 'v1', category: 'web / ui', feature: 'f' })]));
  assert.equal(th.open.length, 2);
  const closed = plain(F.threads([TK('T-0003', { status: 'done', fields: { asks: [{ n: 1, item: 'x', who: 'agent', state: 'doing' }] } })]));
  assert.deepEqual([closed.open.length, closed.done.length], [0, 1]);
});

test('round 11: odd ask rows are skipped, and a thread stays open while any of its tickets is open, shown or filtered out', () => {
  const th = plain(F.threads([TK('T-0001', { fields: { asks: [null, 7, { n: 1, item: 'ok', who: 'agent', state: 'next' }] } })]));
  assert.deepEqual(th.open[0].rows.map((r) => r.id), ['T-0001', 'T-0001.1']);
  const all = [TK('T-0001', { status: 'done', repo: 'a' }), TK('T-0002', { status: 'building', repo: 'b' })];
  const shown = all.filter((t) => t.repo === 'a');                                    // a chip hides the building ticket
  const view = plain(F.threads(shown, all));
  assert.deepEqual([view.open.length, view.done.length, view.open[0]?.ids], [1, 0, ['T-0001']]);
});

test('round 11 review: rows that are not asks are skipped, and a thread kept open by hidden tickets says so', () => {
  const th = plain(F.threads([TK('T-0001', { fields: { asks: [[], {}, { n: 1, item: 'ok', who: 'agent', state: 'done' }] } })]));
  assert.deepEqual(th.open[0].rows.map((r) => r.id), ['T-0001', 'T-0001.1']);
  const all = [TK('T-0001', { status: 'done', repo: 'a' }), TK('T-0002', { status: 'building', repo: 'b' })];
  const view = plain(F.threads(all.filter((t) => t.repo === 'a'), all));
  assert.match(view.open[0].rows.at(-1).item, /1 open ticket hidden by filters/);
});

test('T-0033 review: prompt-only tickets with no feature yet are each their own thread, not one shared one', () => {
  const box = {}; vm.runInNewContext(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'filters.js'), 'utf8'), box);
  const t = (key, name) => ({ key, name, version: '', category: '', feature: '', status: 'inbox', ownerWords: name, fields: {}, createdAt: '2026-11-21T00:00:0' + key.at(-1) + 'Z' });
  const th = box.DeskFilters.threads([t('T-0001', 'Fix stock report'), t('T-0002', 'Simpler form')]);
  assert.equal(th.open.length, 2);
  assert.match(th.open[0].feature, /not sorted yet/i);
});

// T-0043 item 3: the Repo group lists every repo that has tickets OR agents, and every group carries a short hint.
test('T-0043: a repo with agents but no tickets still gets a Repo chip (count 0), listed once', () => {
  const f = F.facets(tickets, {}, { repos: ['shop', 'dev-desk', '', null] });
  assert.deepEqual(plain(f[0].chips.map((c) => [c.value, c.count, c.on])), [['AC_ERP', 1, true], ['dev-desk', 2, true], ['shop', 0, true], ['', 1, true]]);
  assert.deepEqual(plain(F.facets(tickets, {}).map((s) => s.chips.length)), plain(F.facets(tickets, {}, {}).map((s) => s.chips.length)), 'no repos given: as before');
  assert.equal(F.facets(tickets, {}, { repos: ['shop'] })[1].chips.some((c) => c.value === 'shop'), false, 'only the Repo group takes them');
});

test('T-0043: each filter group has its label and a hint that names it and says what turning a chip off does', () => {
  for (const s of F.facets(tickets, {})) {
    assert.equal(typeof s.hint, 'string');
    assert.ok(s.hint.startsWith(s.label + ':'), `hint of ${s.label} starts with its label: ${s.hint}`);
    assert.match(s.hint, /off hides/);
  }
});

test('T-0043 review r2: None also turns off the extra values given (agent-only repos)', () => {
  const off = F.none({}, 'repo', tickets, ['shop']);
  assert.deepEqual(plain(off.repo.sort()), ['', 'AC_ERP', 'dev-desk', 'shop']);
});

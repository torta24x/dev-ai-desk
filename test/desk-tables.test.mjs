// DSK-T14 DSK-T15 DSK-T16 [sev:med] Dev Desk T-0120 addendum: public/tables.js, sortable and resizable tables, lists and board columns.
// Plan: scratch/desk-land/t0120-plan-r2.md 2.2 and 3.1; corrections C2, C10, C11, C12, C13, C17 in t0120-check-r2.md.
// DSK-T14 pure core (cycleSort, parseCell, sortOrder, clampCol, colTracks, load/save). DSK-T15 DOM: tables and lists. DSK-T16 board columns.
// Seam: public/tables.js exports cycleSort, parseCell, sortOrder, clampCol, MIN_COL, colTracks, loadTable, saveTable, mountTables; test/fake-dom.mjs.
// Fake DOM rules (C12): data-* only through dataset; children filtered of '#TEXT'; one simple selector.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDocument } from './fake-dom.mjs';
import { cycleSort, parseCell, sortOrder, clampCol, MIN_COL, colTracks, loadTable, saveTable, mountTables } from '../public/tables.js';

const mapStorage = (init = {}) => { const m = new Map(Object.entries(init)); return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); } }; };
const throwing = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
const kids = (n) => [...n.children].filter((c) => c.tagName !== '#TEXT');

// ---------- DSK-T14 pure core ----------
const A = (col, dir = 'asc') => ({ col, dir });

test('DSK-T14 cycleSort: plain click asc, desc, removed', () => {
  let k = cycleSort([], 0, false); assert.deepEqual(k, [A(0)]);
  k = cycleSort(k, 0, false); assert.deepEqual(k, [A(0, 'desc')]);
  k = cycleSort(k, 0, false); assert.deepEqual(k, []);
});
test('DSK-T14 cycleSort: Shift adds a second key, cycles it, removes it', () => {
  let k = cycleSort([A(0)], 1, true); assert.deepEqual(k, [A(0), A(1)]);
  k = cycleSort(k, 1, true); assert.deepEqual(k, [A(0), A(1, 'desc')]);
  k = cycleSort(k, 1, true); assert.deepEqual(k, [A(0)]);
});
test('DSK-T14 cycleSort: plain click on another col resets; Shift on empty; Shift on primary promotes the second', () => {
  assert.deepEqual(cycleSort([A(0), A(1)], 2, false), [A(2)]);
  assert.deepEqual(cycleSort([], 1, true), [A(1)]);
  assert.deepEqual(cycleSort([A(0), A(1)], 0, true), [A(0, 'desc'), A(1)]);
  assert.deepEqual(cycleSort([A(0, 'desc'), A(1)], 0, true), [A(1)]);
  assert.deepEqual(cycleSort([A(0), A(1)], 2, true), [A(0), A(2)], 'a third column replaces the second key');
  assert.deepEqual(cycleSort([A(0), A(1)], 0, false), [A(0, 'desc')], 'plain click on primary with two keys cycles it and drops the second');
});
test('DSK-T14 cycleSort never mutates its input and keeps at most 2 keys', () => {
  const keys = [A(0), A(1)]; const copy = JSON.parse(JSON.stringify(keys));
  const out = cycleSort(keys, 2, true);
  assert.deepEqual(keys, copy);
  assert.ok(out.length <= 2);
});

test('DSK-T14 parseCell numbers, suffixes, "3 of 7"', () => {
  assert.equal(parseCell('900').n, 900);
  assert.equal(parseCell('12k').n, 12000);
  assert.equal(parseCell('1.2M').n, 1.2e6);
  assert.equal(parseCell('312 MB').n, 312e6);
  assert.equal(parseCell('1.1 GB').n, 1.1e9);
  assert.equal(parseCell('3 of 7').n, 3);
  assert.equal(parseCell('45%').n, 45);
  assert.equal(parseCell('1,200').n, 1200);
  assert.equal(parseCell('in session').n, null);
  assert.equal(parseCell('  In Session ').s, 'in session');
  assert.equal(parseCell('').s, '');
});
test('DSK-T14 parseCell durations sum s / min / h / d, with or without ago (C11)', () => {
  assert.equal(parseCell('12 s ago').n, 12);
  assert.equal(parseCell('5 min ago').n, 300);
  assert.equal(parseCell('3 h ago').n, 10800);
  assert.equal(parseCell('2 d ago').n, 172800);
  assert.equal(parseCell('30 s').n, 30);
  assert.equal(parseCell('4 min').n, 240);
  assert.equal(parseCell('1 h 5 min').n, 3900);
});
test('DSK-T14 a date-shaped text that Date.parse cannot read is text; a real date is a number', () => {
  assert.equal(parseCell('99/99/9999').n, null);
  assert.ok(Number.isFinite(parseCell('12/03/2026').n));
});

const rowsOf = (vals) => vals.map((v, i) => ({ ord: i, vals: [v] }));
const sortVals = (vals, dir) => sortOrder(rowsOf(vals), [A(0, dir)]).map((o) => vals[o]);

test('DSK-T14 sortOrder numbers: 900 < 12k < 1.2M and 312 MB < 1.1 GB', () => {
  assert.deepEqual(sortVals(['1.2M', '900', '12k'], 'asc'), ['900', '12k', '1.2M']);
  assert.deepEqual(sortVals(['1.1 GB', '312 MB'], 'asc'), ['312 MB', '1.1 GB']);
});
test('DSK-T14 sortOrder durations: Finished and Took columns (C11)', () => {
  assert.deepEqual(sortVals(['2 d ago', '5 min ago', '3 h ago', '12 s ago'], 'asc'), ['12 s ago', '5 min ago', '3 h ago', '2 d ago']);
  assert.deepEqual(sortVals(['1 h 5 min', '30 s', '4 min'], 'asc'), ['30 s', '4 min', '1 h 5 min']);
});
test('DSK-T14 sortOrder text is natural: T-2 < T-10', () => {
  assert.deepEqual(sortVals(['T-10', 'T-2', 'T-1'], 'asc'), ['T-1', 'T-2', 'T-10']);
});
test('DSK-T14 mixed column: numbers, then text, then empty; desc reverses non-empty, empty stays last', () => {
  const mixed = ['', 'in session', '1.2M', '900', '12k'];
  assert.deepEqual(sortVals(mixed, 'asc'), ['900', '12k', '1.2M', 'in session', '']);
  assert.deepEqual(sortVals(mixed, 'desc'), ['in session', '1.2M', '12k', '900', '']);
});
test('DSK-T14 sortOrder is stable on ties and returns the original ord for no keys', () => {
  const rows = [{ ord: 5, vals: ['b', '1'] }, { ord: 3, vals: ['a', '1'] }, { ord: 9, vals: ['c', '1'] }];
  assert.deepEqual(sortOrder(rows, [A(1)]), [5, 3, 9]);
  assert.deepEqual(sortOrder(rows, []), [3, 5, 9]);
  assert.deepEqual(sortOrder(rows, [A(1), A(0)]), [3, 5, 9], 'second key breaks the tie');
});
test('DSK-T14 clampCol, MIN_COL, colTracks', () => {
  assert.equal(MIN_COL, 60);
  assert.equal(clampCol(10), 60);
  assert.equal(clampCol(100.6), 101);
  assert.equal(colTracks(['12px', 'minmax(0,1fr)', '108px'], {}), '12px minmax(0,1fr) 108px');
  assert.equal(colTracks(['12px', 'minmax(0,1fr)', '108px'], { 2: 150 }), '12px minmax(0,1fr) 150px');
});
test('DSK-T14 loadTable / saveTable: key, round trip, junk and throwing storage', () => {
  const s = mapStorage();
  const empty = { sort: [], widths: {} };
  assert.deepEqual(loadTable(s, 'x'), empty);
  saveTable(s, 'x', { sort: [A(1, 'desc')], widths: { 2: 130 } });
  assert.ok(s.m.has('desk-table:x'));
  assert.deepEqual(loadTable(s, 'x'), { sort: [A(1, 'desc')], widths: { 2: 130 } });
  assert.deepEqual(loadTable(mapStorage({ 'desk-table:x': '{not json' }), 'x'), empty);
  assert.deepEqual(loadTable(throwing, 'x'), empty);
  assert.doesNotThrow(() => saveTable(throwing, 'x', { sort: [], widths: {} }));
});

// ---------- DOM helpers (built like index.html) ----------
const mk = (doc, tag, parent, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; (parent ?? doc.body).append(e); return e; };
const rect = (w) => () => ({ left: 0, top: 0, right: w, bottom: 20, width: w, height: 20 });

function buildTable(doc, parent, { cls = 'asks', head = ['ID', 'Item', 'State', 'Age'], rows } = {}) {
  const table = mk(doc, 'table', parent, cls);
  const hr = mk(doc, 'tr', table);
  for (const h of head) mk(doc, 'th', hr, null, h);
  for (const r of rows ?? [
    ['T-10', 'alpha', 'ready', '3 h ago'],
    ['T-2', 'beta', 'ready', '5 min ago'],
    ['T-9', 'gamma', 'building', '2 d ago'],
    ['T-1', 'delta', 'done', '12 s ago'],
  ]) { const tr = mk(doc, 'tr', table); for (const c of r) mk(doc, 'td', tr, null, c); }
  return table;
}
const dataRows = (table) => kids(table).slice(1);
const ids = (table) => dataRows(table).map((tr) => kids(tr)[0].textContent);
const headCells = (table) => kids(kids(table)[0]);
const sortBtn = (table, label) => headCells(table).map((th) => kids(th).find((k) => k.classList.contains('th-sort'))).find((b) => b && b.textContent.trim().startsWith(label));
const gripOf = (th) => kids(th).find((k) => k.classList.contains('col-grip'));
const mount = (doc, storage = mapStorage()) => { const t = mountTables({ document: doc, storage, observe: null }); t.ensure(); return { t, storage }; };
const spyMutations = (nodes) => {
  const calls = [];
  for (const n of nodes) for (const m of ['append', 'appendChild', 'insertBefore', 'prepend', 'replaceChildren']) {
    const orig = n[m]; n[m] = (...a) => { calls.push(m); return orig.apply(n, a); };
  }
  return calls;
};
const allNodes = (root) => { const out = [root]; const walk = (x) => { for (const c of x.children) if (c.tagName !== '#TEXT') { out.push(c); walk(c); } }; walk(root); return out; };

// ---------- DSK-T15 DOM: tables ----------
test('DSK-T15 ensure() adds one th-sort and one col-grip per non-empty th, and a second ensure() is idempotent (spy)', () => {
  const doc = makeDocument(); const dlgBody = mk(doc, 'div', null); dlgBody.setAttribute('id', 'dlgBody');
  const table = buildTable(doc, dlgBody);
  const { t } = mount(doc);
  const ths = headCells(table);
  assert.equal(ths.length, 4);
  for (const [i, th] of ths.entries()) {
    assert.equal(kids(th).filter((k) => k.classList.contains('th-sort')).length, 1);
    assert.equal(kids(th).filter((k) => k.classList.contains('col-grip')).length, 1);
    assert.equal(th.dataset.col, String(i));
  }
  const btn = sortBtn(table, 'State');
  assert.equal(btn.getAttribute('type'), 'button');
  assert.equal(btn.getAttribute('aria-label'), 'Sort by State');
  const grip = gripOf(ths[2]);
  assert.equal(grip.getAttribute('role'), 'separator');
  assert.equal(grip.getAttribute('tabindex'), '0');
  assert.equal(grip.getAttribute('aria-orientation'), 'vertical');
  assert.equal(grip.getAttribute('aria-label'), 'Resize State column');
  assert.equal(grip.getAttribute('aria-valuemin'), '60');
  const calls = spyMutations(allNodes(doc.body));
  t.ensure();
  assert.deepEqual(calls, [], 'a second ensure() makes no append / insertBefore');
  assert.equal(ths.map((th) => kids(th).filter((k) => k.classList.contains('th-sort')).length).join(), '1,1,1,1');
});
test('DSK-T15 an empty th is not sortable', () => {
  const doc = makeDocument(); const dlgBody = mk(doc, 'div', null); dlgBody.setAttribute('id', 'dlgBody');
  const table = buildTable(doc, dlgBody, { head: ['', 'Item'], rows: [['x', 'b'], ['y', 'a']] });
  mount(doc);
  const [h0, h1] = headCells(table);
  assert.equal(kids(h0).filter((k) => k.classList.contains('th-sort')).length, 0);
  assert.equal(kids(h1).filter((k) => k.classList.contains('th-sort')).length, 1);
});
test('DSK-T15 click State: asc, desc, then original order with no aria-sort; Shift+click ID adds rank 2; saved at desk-table:threads-asks', async () => {
  const doc = makeDocument(); const dlgBody = mk(doc, 'div', null); dlgBody.setAttribute('id', 'dlgBody');
  const table = buildTable(doc, dlgBody);
  const { storage } = mount(doc);
  const orig = ids(table);
  assert.deepEqual(orig, ['T-10', 'T-2', 'T-9', 'T-1']);
  const stateTh = headCells(table)[2];
  await doc.fire(sortBtn(table, 'State'), 'click');
  assert.deepEqual(ids(table), ['T-9', 'T-1', 'T-10', 'T-2']);
  assert.equal(stateTh.getAttribute('aria-sort'), 'ascending');
  assert.equal(headCells(table).filter((th) => th.getAttribute('aria-sort')).length, 1);
  assert.deepEqual(JSON.parse(storage.m.get('desk-table:threads-asks')).sort, [{ col: 2, dir: 'asc' }]);
  await doc.fire(sortBtn(table, 'ID'), 'click', { shiftKey: true });
  assert.deepEqual(ids(table), ['T-9', 'T-1', 'T-2', 'T-10'], 'ID breaks the tie inside the ready group');
  assert.equal(headCells(table)[0].dataset.sortRank, '2');
  assert.equal(headCells(table)[0].getAttribute('aria-sort'), 'ascending');
  assert.equal(stateTh.dataset.sortRank, undefined);
  await doc.fire(sortBtn(table, 'ID'), 'click', { shiftKey: true });
  assert.equal(headCells(table)[0].getAttribute('aria-sort'), 'descending');
  await doc.fire(sortBtn(table, 'ID'), 'click', { shiftKey: true });
  assert.equal(headCells(table)[0].getAttribute('aria-sort'), null);
  assert.equal(headCells(table)[0].dataset.sortRank, undefined);
  await doc.fire(sortBtn(table, 'State'), 'click');
  assert.equal(stateTh.getAttribute('aria-sort'), 'descending');
  assert.deepEqual(new Set(ids(table).slice(0, 2)), new Set(['T-10', 'T-2']));
  assert.deepEqual(ids(table).slice(2), ['T-1', 'T-9']);
  await doc.fire(sortBtn(table, 'State'), 'click');
  assert.deepEqual(ids(table), orig);
  assert.equal(headCells(table).filter((th) => th.getAttribute('aria-sort')).length, 0);
});
test('DSK-T15 sorting by duration text: Age asc puts 12 s ago first, 2 d ago last (C11)', async () => {
  const doc = makeDocument(); const dlgBody = mk(doc, 'div', null); dlgBody.setAttribute('id', 'dlgBody');
  const table = buildTable(doc, dlgBody);
  mount(doc);
  await doc.fire(sortBtn(table, 'Age'), 'click');
  assert.deepEqual(ids(table), ['T-1', 'T-2', 'T-10', 'T-9']);
});
test('DSK-T15 a fresh table after replaceChildren gets the saved sort on ensure()', async () => {
  const doc = makeDocument(); const dlgBody = mk(doc, 'div', null); dlgBody.setAttribute('id', 'dlgBody');
  const first = buildTable(doc, dlgBody);
  const { t } = mount(doc);
  await doc.fire(sortBtn(first, 'State'), 'click');
  dlgBody.replaceChildren();
  const second = buildTable(doc, dlgBody);
  t.ensure();
  assert.deepEqual(ids(second), ['T-9', 'T-1', 'T-10', 'T-2']);
  assert.equal(headCells(second)[2].getAttribute('aria-sort'), 'ascending');
  assert.equal(kids(headCells(second)[2]).filter((k) => k.classList.contains('th-sort')).length, 1);
});
test('DSK-T15 saved sort in storage is applied at mount', () => {
  const doc = makeDocument(); const dlgBody = mk(doc, 'div', null); dlgBody.setAttribute('id', 'dlgBody');
  const table = buildTable(doc, dlgBody);
  mount(doc, mapStorage({ 'desk-table:threads-asks': JSON.stringify({ sort: [{ col: 0, dir: 'asc' }], widths: {} }) }));
  assert.deepEqual(ids(table), ['T-1', 'T-2', 'T-9', 'T-10']);
});
test('DSK-T15 drawer case (C10): Item cells hold an input; sorting by Item orders by the input values; id panel-asks', async () => {
  const doc = makeDocument(); const panel = mk(doc, 'div', null, 'panel');
  const table = mk(doc, 'table', panel, 'asks');
  const hr = mk(doc, 'tr', table); mk(doc, 'th', hr, null, 'Item'); mk(doc, 'th', hr, null, 'Status');
  for (const [v, st] of [['zeta', 'b'], ['alpha', 'a'], ['mid', 'c']]) {
    const tr = mk(doc, 'tr', table); const td = mk(doc, 'td', tr); const inp = mk(doc, 'input', td); inp.value = v; mk(doc, 'td', tr, null, st);
  }
  const { storage } = mount(doc);
  await doc.fire(sortBtn(table, 'Item'), 'click');
  assert.deepEqual(dataRows(table).map((tr) => kids(kids(tr)[0])[0].value), ['alpha', 'mid', 'zeta']);
  assert.ok(storage.m.has('desk-table:panel-asks'));
});
test('DSK-T15 table ids: table.act is sessions, #accRestartResult is acc-restart', async () => {
  const doc = makeDocument();
  const act = buildTable(doc, null, { cls: 'act', head: ['Name', 'N'], rows: [['b', '2'], ['a', '1']] });
  const holder = mk(doc, 'div', null); holder.setAttribute('id', 'accRestartResult');
  const res = buildTable(doc, holder, { cls: 'res', head: ['Name', 'N'], rows: [['b', '2'], ['a', '1']] });
  const { storage } = mount(doc);
  await doc.fire(sortBtn(act, 'Name'), 'click');
  await doc.fire(sortBtn(res, 'Name'), 'click');
  assert.ok(storage.m.has('desk-table:sessions'));
  assert.ok(storage.m.has('desk-table:acc-restart'));
});
test('DSK-T15 grip: ArrowRight +16 px, table-layout fixed, table width = sum of th px (C13), drag clamps to 60, dblclick removes', async () => {
  const doc = makeDocument(); const dlgBody = mk(doc, 'div', null); dlgBody.setAttribute('id', 'dlgBody');
  const table = buildTable(doc, dlgBody);
  for (const th of headCells(table)) th.getBoundingClientRect = rect(100);
  mount(doc);
  const ths = headCells(table);
  const grip = gripOf(ths[1]);
  await doc.fire(grip, 'keydown', { key: 'ArrowRight' });
  assert.equal(ths[1].style.getPropertyValue('width'), '116px');
  assert.equal(ths[0].style.getPropertyValue('width'), '100px', 'every th is frozen at its measured width');
  assert.equal(table.style.getPropertyValue('table-layout'), 'fixed');
  const sum = ths.reduce((a, th) => a + parseFloat(th.style.getPropertyValue('width')), 0);
  assert.equal(sum, 416);
  assert.equal(table.style.getPropertyValue('width'), `${sum}px`);
  await doc.fire(grip, 'keydown', { key: 'ArrowLeft' });
  assert.equal(ths[1].style.getPropertyValue('width'), '100px');
  assert.equal(table.style.getPropertyValue('width'), '400px');
  await doc.fire(grip, 'pointerdown', { clientX: 500, pointerId: 1 });
  await doc.fire(doc, 'pointermove', { clientX: 0, pointerId: 1 });
  await doc.fire(doc, 'pointerup', { clientX: 0, pointerId: 1 });
  assert.equal(ths[1].style.getPropertyValue('width'), '60px');
  assert.equal(table.style.getPropertyValue('width'), '360px');
  await doc.fire(grip, 'dblclick');
  assert.equal(ths[1].style.getPropertyValue('width'), '');
});
test('DSK-T15 grip pointerdown is defaultPrevented (C2) and saves widths once at pointerup', async () => {
  const doc = makeDocument(); const dlgBody = mk(doc, 'div', null); dlgBody.setAttribute('id', 'dlgBody');
  const table = buildTable(doc, dlgBody);
  for (const th of headCells(table)) th.getBoundingClientRect = rect(100);
  const storage = mapStorage(); let writes = 0; const setItem = storage.setItem; storage.setItem = (k, v) => { writes++; setItem(k, v); };
  mountTables({ document: doc, storage, observe: null }).ensure();
  const grip = gripOf(headCells(table)[1]);
  const down = await doc.fire(grip, 'pointerdown', { clientX: 100, pointerId: 1 });
  assert.equal(down.defaultPrevented, true);
  await doc.fire(doc, 'pointermove', { clientX: 130, pointerId: 1 });
  await doc.fire(doc, 'pointermove', { clientX: 150, pointerId: 1 });
  assert.equal(writes, 0);
  await doc.fire(doc, 'pointerup', { clientX: 150, pointerId: 1 });
  assert.equal(writes, 1);
  assert.equal(headCells(table)[1].style.getPropertyValue('width'), '150px');
  assert.equal(JSON.parse(storage.m.get('desk-table:threads-asks')).widths['1'], 150);
  await doc.fire(doc, 'pointermove', { clientX: 400, pointerId: 1 });
  assert.equal(headCells(table)[1].style.getPropertyValue('width'), '150px', 'after pointerup the drag is over');
});
test('DSK-T15 destroy() makes the document listeners inert', async () => {
  const doc = makeDocument(); const dlgBody = mk(doc, 'div', null); dlgBody.setAttribute('id', 'dlgBody');
  const table = buildTable(doc, dlgBody);
  for (const th of headCells(table)) th.getBoundingClientRect = rect(100);
  const t = mountTables({ document: doc, storage: mapStorage(), observe: null }); t.ensure();
  const grip = gripOf(headCells(table)[1]);
  await doc.fire(grip, 'pointerdown', { clientX: 100, pointerId: 1 });
  t.destroy();
  await doc.fire(doc, 'pointermove', { clientX: 200, pointerId: 1 });
  await doc.fire(doc, 'pointerup', { clientX: 200, pointerId: 1 });
  assert.notEqual(headCells(table)[1].style.getPropertyValue('width'), '200px');
});

// ---------- DSK-T15 lists ----------
function buildAgents(doc) {
  const panel = mk(doc, 'div', null, 'fpanel fagents');
  const hdr = mk(doc, 'div', panel, 'frow fhdr'); hdr.setAttribute('aria-hidden', 'true');
  for (const h of ['', 'Agent', 'Model', 'State', 'Age']) mk(doc, 'span', hdr, null, h);
  const frows = mk(doc, 'div', panel, 'frows');
  const groups = [
    [['plan', 'opus', 'busy', '5'], ['build', 'haiku', 'idle', '9'], ['check', 'fable', 'busy', '1']],
    [['run', 'sonnet', 'busy', '3'], ['rewrite', 'opus', 'idle', '2']],
  ];
  const secs = groups.map((g, gi) => {
    const sec = mk(doc, 'div', frows, 'fsecrows'); mk(doc, 'div', sec, 'fsechead', `Group ${gi}`);
    for (const r of g) { const b = mk(doc, 'button', sec, 'frow'); mk(doc, 'span', b, null, ''); for (const c of r) mk(doc, 'span', b, null, c); }
    return sec;
  });
  return { panel, hdr, secs };
}
const rowNames = (sec) => kids(sec).filter((k) => k.classList.contains('frow')).map((r) => kids(r)[1].textContent);
test('DSK-T15 agents list: sort by Model reorders rows inside each group, fsechead stays first, aria-hidden removed, no role (C17)', async () => {
  const doc = makeDocument(); const { panel, hdr, secs } = buildAgents(doc);
  const { storage } = mount(doc);
  assert.equal(hdr.getAttribute('aria-hidden'), null);
  const cells = kids(hdr);
  assert.equal(cells.length, 5);
  for (const c of cells) assert.equal(c.getAttribute('role'), null);
  assert.equal(kids(cells[0]).length, 0, 'the empty first cell is not sortable');
  const btn = kids(cells[2]).find((k) => k.classList.contains('th-sort'));
  assert.equal(btn.getAttribute('aria-label'), 'Sort by Model');
  await doc.fire(btn, 'click');
  assert.deepEqual(rowNames(secs[0]), ['check', 'build', 'plan']);
  assert.deepEqual(rowNames(secs[1]), ['rewrite', 'run']);
  for (const s of secs) assert.ok(kids(s)[0].classList.contains('fsechead'));
  assert.equal(cells[2].getAttribute('aria-sort'), 'ascending');
  assert.ok(storage.m.has('desk-table:agents'));
  await doc.fire(btn, 'click');
  assert.deepEqual(rowNames(secs[0]), ['plan', 'build', 'check'], 'desc: opus, haiku, fable');
  assert.deepEqual(rowNames(secs[1]), ['run', 'rewrite']);
  assert.equal(cells[2].getAttribute('aria-sort'), 'descending');
  assert.ok(panel);
});
test('DSK-T15 agents list: second ensure() is idempotent (spy)', async () => {
  const doc = makeDocument(); const { secs } = buildAgents(doc);
  const { t } = mount(doc);
  await doc.fire(kids(kids(doc.querySelectorAll('.fhdr')[0])[2]).find((k) => k.classList.contains('th-sort')), 'click');
  const calls = spyMutations(allNodes(doc.body));
  t.ensure();
  assert.deepEqual(calls, []);
  assert.ok(secs.length);
});
test('DSK-T15 agents list: width on col 2 sets .fpanel --frow-cols', async () => {
  const doc = makeDocument(); const { panel, hdr } = buildAgents(doc);
  const cells = kids(hdr); cells[2].getBoundingClientRect = rect(108);
  mount(doc);
  const grip = kids(cells[2]).find((k) => k.classList.contains('col-grip'));
  await doc.fire(grip, 'keydown', { key: 'ArrowRight' });
  assert.equal(panel.style.getPropertyValue('--frow-cols'), colTracks(['12px', 'minmax(0,1fr)', '108px', '70px', '82px'], { 2: 124 }));
  assert.equal(panel.style.getPropertyValue('--frow-cols').split(' ')[2], '124px');
});
test('DSK-T15 tasks list: .ftasks .frows rows sort, header .fhdr is never a row', async () => {
  const doc = makeDocument();
  const panel = mk(doc, 'div', null, 'fpanel ftasks');
  const hdr = mk(doc, 'div', panel, 'frow fhdr'); hdr.setAttribute('aria-hidden', 'true');
  for (const h of ['', 'Task', 'Model', 'State', 'Age']) mk(doc, 'span', hdr, null, h);
  const frows = mk(doc, 'div', panel, 'frows');
  for (const n of ['T-3', 'T-1', 'T-2']) { const b = mk(doc, 'button', frows, 'frow'); mk(doc, 'span', b, null, ''); for (const c of [n, 'm', 's', '1']) mk(doc, 'span', b, null, c); }
  mount(doc);
  await doc.fire(kids(kids(hdr)[1]).find((k) => k.classList.contains('th-sort')), 'click');
  assert.deepEqual(kids(frows).map((r) => kids(r)[1].textContent), ['T-1', 'T-2', 'T-3']);
  assert.ok(kids(panel)[0].classList.contains('fhdr'));
});

// ---------- DSK-T16 board ----------
const STATUSES = ['inbox', 'ready', 'building', 'testing', 'review', 'waiting_owner', 'done'];
function buildBoard(doc) {
  const board = mk(doc, 'div', null, 'board'); board.setAttribute('id', 'board');
  const fill = () => STATUSES.map((s) => { const sec = mk(doc, 'section', null, 'col'); sec.dataset.status = s; mk(doc, 'h2', sec, null, s); return sec; });
  const cols = fill(); board.replaceChildren(...cols);
  return { board, cols, fill };
}
const grips = (board) => board.querySelectorAll('.col-grip');
test('DSK-T16 board: a grip in each h2, none re-added on a second ensure(), re-added after replaceChildren, no th-sort', () => {
  const doc = makeDocument(); const { board, fill } = buildBoard(doc);
  const { t } = mount(doc);
  assert.equal(grips(board).length, 7);
  for (const c of kids(board)) assert.equal(kids(kids(c)[0]).filter((k) => k.classList.contains('col-grip')).length, 1);
  assert.equal(board.querySelectorAll('.th-sort').length, 0);
  const calls = spyMutations(allNodes(board)); t.ensure(); assert.deepEqual(calls, [], 'idempotent');
  board.replaceChildren(...fill());
  assert.equal(grips(board).length, 0);
  t.ensure();
  assert.equal(grips(board).length, 7);
  assert.equal(board.querySelectorAll('.th-sort').length, 0);
});
test('DSK-T16 board: ArrowRight on the Ready grip (rect 200) -> 7 tracks, Ready 216px, others minmax(165px,1fr); saved keyed by status', async () => {
  const doc = makeDocument(); const { board, cols } = buildBoard(doc);
  for (const c of cols) { c.getBoundingClientRect = rect(200); kids(c)[0].getBoundingClientRect = rect(200); }
  const { storage } = mount(doc);
  const ready = grips(board)[1];
  await doc.fire(ready, 'keydown', { key: 'ArrowRight' });
  const tracks = board.style.getPropertyValue('--board-cols').split(' ');
  assert.equal(tracks.length, 7);
  assert.equal(tracks[1], '216px');
  assert.deepEqual(tracks.filter((_, i) => i !== 1), new Array(6).fill('minmax(165px,1fr)'));
  assert.equal(JSON.parse(storage.m.get('desk-table:board')).widths.ready, 216);
});
test('DSK-T16 board: width clamps to 160 min and 640 max; dblclick removes; saved width survives a re-render', async () => {
  const doc = makeDocument(); const { board, cols, fill } = buildBoard(doc);
  for (const c of cols) { c.getBoundingClientRect = rect(200); kids(c)[0].getBoundingClientRect = rect(200); }
  const { t } = mount(doc);
  const g = grips(board)[0];
  await doc.fire(g, 'pointerdown', { clientX: 1000, pointerId: 1 });
  await doc.fire(doc, 'pointermove', { clientX: 0, pointerId: 1 });
  await doc.fire(doc, 'pointerup', { clientX: 0, pointerId: 1 });
  assert.equal(board.style.getPropertyValue('--board-cols').split(' ')[0], '160px');
  await doc.fire(g, 'pointerdown', { clientX: 0, pointerId: 1 });
  await doc.fire(doc, 'pointermove', { clientX: 2000, pointerId: 1 });
  await doc.fire(doc, 'pointerup', { clientX: 2000, pointerId: 1 });
  assert.equal(board.style.getPropertyValue('--board-cols').split(' ')[0], '640px');
  board.replaceChildren(...fill());
  t.ensure();
  assert.equal(board.style.getPropertyValue('--board-cols').split(' ')[0], '640px');
  assert.equal(grips(board).length, 7);
  await doc.fire(grips(board)[0], 'dblclick');
  assert.ok(board.style.getPropertyValue('--board-cols').split(' ').every((x) => x === 'minmax(165px,1fr)') || board.style.getPropertyValue('--board-cols') === '');
});

// ---------- F7 review fixes ----------
test('DSK-T14 F7 a lowercase m is not a million', () => {
  assert.equal(parseCell('5m').n, null);
  assert.equal(parseCell('5M').n, 5e6);
  assert.equal(parseCell('5k').n, 5e3);
});
test('DSK-T14 F7 ISO parses; a data-sort value wins over locale text in sortOrder', () => {
  assert.equal(parseCell('14/12/2026, 10:00').n, null);
  assert.equal(parseCell('2026-12-05').n, Date.parse('2026-12-05'));
  const rows = [
    { ord: 0, vals: [{ text: '14/12/2026, 10:00', sort: '1797242400000' }] },
    { ord: 1, vals: [{ text: '05/12/2026, 10:00', sort: '1796464800000' }] },
    { ord: 2, vals: [{ text: '20/12/2026, 10:00', sort: '1797760800000' }] },
  ];
  assert.deepEqual(sortOrder(rows, [{ col: 0, dir: 'asc' }]), [1, 0, 2]);
});
test('DSK-T15 F7 a cell with data-sort sorts by that value, not its locale text', async () => {
  const doc = makeDocument(); const dlgBody = mk(doc, 'div', null); dlgBody.setAttribute('id', 'dlgBody');
  const table = buildTable(doc, dlgBody, { head: ['ID', 'When'], rows: [['a', '14/12/2026'], ['b', '05/12/2026'], ['c', '20/12/2026']] });
  const stamps = ['300', '100', '200'];
  dataRows(table).forEach((tr, i) => { kids(tr)[1].dataset.sort = stamps[i]; });
  mount(doc);
  await doc.fire(sortBtn(table, 'When'), 'click', {});
  assert.deepEqual(ids(table), ['b', 'c', 'a']);
});
test('DSK-T15 F7 a hidden table (0 width rects) is not frozen; no column collapses to 0px', () => {
  const doc = makeDocument(); const dlgBody = mk(doc, 'div', null); dlgBody.setAttribute('id', 'dlgBody');
  const table = buildTable(doc, dlgBody);
  for (const th of headCells(table)) th.getBoundingClientRect = rect(0);
  mount(doc, mapStorage({ 'desk-table:threads-asks': JSON.stringify({ sort: [], widths: { 1: 150 } }) }));
  assert.equal(table.dataset.frozenPx, undefined);
  for (const th of headCells(table)) assert.ok(!/^0px$/.test(th.style.getPropertyValue?.('width') ?? ''), 'no 0px width');
});

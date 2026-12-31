// BRN-T91 [sev:med] Dev Desk T-0246 part A: the runs of a branch are reached by the keys, also when its window was opened by the name (public/branch-detail.js, branches.js, branch-detail.css).
// Owner words: none. Points 1 and 3 of the ticket come from the reviews of T-0235; the closed lines are fork F1, a lead default.
// BRN-T91 s1 no window open: Enter on a name, Tab, Enter opens the list of its local proof runs. s2 one more Tab: GitHub CI.
// BRN-T91 s3 opened by the name: one closed line for each kind that has runs, in the words of the hover card; none for 0 runs; no colour and no size of its own.
// BRN-T91 s4 PIN (green before T-0246): opened from a tick the list is open and there is no closed line.
// BRN-T91 s5 the list stays open and the focus stays where it is over a refresh. s6 another branch in the same window starts closed.
// A node test cannot press Tab: s1 and s2 walk the tab stops in the order of the document. The real keys are pressed by e2e/branches-run-lines.mjs (BRN-T94).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeDocument } from './fake-dom.mjs';
import { attempts, ci, MIN, NOW, pageWith, proof, STAGES, withRuns } from './brn-turned.mjs';
import { drawDetail } from '../public/branch-detail.js';

const PROOFS = () => [proof(1, 'failed'), proof(2, 'partial'), proof(3, 'passed')]; const CIS = () => attempts(['failed', 'passed']);
const PROOF = 'Local proof: 3 runs, 1 failed'; const CI = 'GitHub CI: 2 runs, 1 failed';
const both = (more = {}) => withRuns('red', { proof: PROOFS(), ci: CIS(), ...more });
const words = (n) => n.textContent.replace(/[\s​]+/g, ' ').trim(); const seen = (n) => { for (let q = n; q?.tagName; q = q.parentNode) if (q.hidden) return false; return true; };
const lines = (box) => box.querySelectorAll('button').filter((b) => seen(b) && /^(Local proof|GitHub CI): /.test(words(b))); const said = (box) => lines(box).map(words);
const listed = (box) => box.querySelectorAll('[data-run]').filter(seen).map((n) => n.dataset.run); const proofKeys = (row) => row.runs.proof.map((q) => q.key).reverse(); const ciKeys = (row) => row.runs.ci.map((q) => q.key).reverse();
// What Tab stops at, in the order of the document.
const stops = (root) => { const out = []; const walk = (n) => { if (n.hidden || !n.getAttribute) return; const t = n.getAttribute('tabindex'); if (t == null ? ['BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'SUMMARY'].includes(n.tagName) || (n.tagName === 'A' && n.hasAttribute('href')) : Number(t) >= 0) out.push(n); for (const c of n.children) walk(c); }; walk(root); return out; };
const tab = (g) => { // from the element that has the focus, a stop itself or not
  const all = []; const walk = (n) => { all.push(n); for (const c of n.children ?? []) walk(c); }; walk(g.document.body); const at = all.indexOf(g.document.activeElement); assert.ok(at >= 0, 'something on the page has the focus'); const list = stops(g.document.body); assert.ok(list.every((n) => !(Number(n.getAttribute('tabindex')) > 0)), 'no positive tabindex: the order is that of the document');
  const next = list.find((n) => all.indexOf(n) > at); assert.ok(next, 'a next stop'); next.focus(); return next;
};
// Enter as a browser has it: the key first; when nobody took it, a button gets a click that no mouse made.
const enter = async (g) => { const n = g.document.activeElement; const ev = await g.document.fire(n, 'keydown', { key: 'Enter' }); if (!ev.defaultPrevented) await g.document.fire(n, 'click', { detail: 0 }); await g.wait(40); };
const byName = async (g, id) => { const n = g.name(id); assert.ok(n, 'the name on the circle'); n.focus(); await enter(g); assert.ok(g.panel(), 'the window is open'); assert.ok(g.panel().contains(g.document.activeElement), 'and has the focus'); };
const openLine = async (g, text) => { const b = lines(g.panel()).find((x) => words(x) === text); assert.ok(b, `a closed line "${text}", there is: ${JSON.stringify(said(g.panel()))}`); b.focus(); await enter(g); };
const isRun = (g, key) => { const n = g.document.activeElement; assert.ok(g.panel().contains(n), 'the focus is in the window'); assert.equal(n.closest('[data-run]')?.dataset.run, key, 'the run that has the focus'); };

test('BRN-T91 s1 no window open: Enter on the name, Tab, Enter: the list of its local proof runs, the focus on the newest', async () => {
  const row = both(); const g = await pageWith([row]); assert.equal(g.panel(), null); await byName(g, row.id);
  const b = tab(g); assert.equal(words(b), PROOF, 'the first stop'); await enter(g); assert.deepEqual(listed(g.panel()), proofKeys(row)); isRun(g, proofKeys(row)[0]);
});
test('BRN-T91 s2 one Tab more: GitHub CI, and Enter opens its runs', async () => {
  const row = both(); const g = await pageWith([row]); await byName(g, row.id); assert.deepEqual([words(tab(g)), words(tab(g))], [PROOF, CI], 'local proof first, then GitHub CI'); await enter(g);
  assert.deepEqual(listed(g.panel()), ciKeys(row)); isRun(g, ciKeys(row)[0]);
});
test('BRN-T91 s2 a branch that has only GitHub runs: the first Tab is GitHub CI', async () => {
  const row = withRuns('red', { ci: CIS() }); const g = await pageWith([row]); await byName(g, row.id); assert.equal(words(tab(g)), CI); await enter(g); assert.deepEqual(listed(g.panel()), ciKeys(row));
});

test('BRN-T91 s3 by the name: one closed line for each kind, before the picture, and no run is listed; a click opens it too', async () => {
  const row = both(); for (const view of ['dial', 'stages']) {
    const g = await pageWith([row], { stored: { view } }); if (view === 'dial') await g.press(`b:${row.id}`); else await g.press(`w:${row.id}`); await g.wait(40); const box = g.panel(); assert.ok(box, view); assert.deepEqual(said(box), [PROOF, CI], view); assert.deepEqual(listed(box), [], 'no run yet');
    for (const b of lines(box)) { assert.equal(b.getAttribute('aria-expanded'), 'false'); assert.equal(b.getAttribute('type'), 'button'); }
    const order = []; const walk = (n) => { if (lines(box).includes(n)) order.push('line'); if (n.classList?.contains('bdshot')) order.push('shot'); for (const c of n.children ?? []) walk(c); }; walk(box); assert.deepEqual(order, ['line', 'line', 'shot']);
    await lines(box)[1].click(); await g.wait(40); assert.deepEqual(listed(g.panel()), ciKeys(row), `${view}: a click`);
  }
});
test('BRN-T91 s3 the words are those of the hover card, also for the runs that the row only counts', async () => {
  const row = both({ more: { ci: 12 }, moreBad: { ci: 4 } }); const g = await pageWith([row]); await g.document.fire(g.name(row.id), 'pointerover'); await g.wait(); const card = g.card(); assert.ok(card, 'the card'); const has = [...card.children].map(words).filter((t) => /^(Local proof|GitHub CI): \d/.test(t));
  assert.deepEqual(has, [PROOF, 'GitHub CI: 14 runs, 5 failed'], 'the card'); await g.press(`b:${row.id}`); await g.wait(40); assert.deepEqual(said(g.panel()), has, 'the window');
});
test('BRN-T91 s3 one run is "1 run"; no line for a kind with 0 runs, none at all without runs', async () => {
  const at = async (runs) => { const row = withRuns('red', runs); const g = await pageWith([row]); await g.press(`b:${row.id}`); await g.wait(40); assert.ok(g.panel()); return said(g.panel()); };
  assert.deepEqual([await at({ proof: [proof(1, 'passed')] }), await at({ ci: [ci(1, 'failed')] }), await at({}), await at(null)], [['Local proof: 1 run, 0 failed'], ['GitHub CI: 1 run, 1 failed'], [], []]);
});
test('BRN-T91 s3 the line wears what the window has: its classes, no style of its own, no new colour and no new size in the css', async () => {
  const row = both(); const g = await pageWith([row]); await g.press(`b:${row.id}`); await g.wait(40); assert.equal(lines(g.panel()).length, 2); for (const b of lines(g.panel())) { assert.ok(b.classList.contains('bdrunhead'), b.className); for (const n of [b, ...b.querySelectorAll('span')]) assert.equal(n.getAttribute('style'), null); }
  const css = readFileSync(new URL('../public/branch-detail.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''); assert.deepEqual(css.match(/#[0-9a-f]{3,8}\b(?=[^{}]*[;}])|\b(?:rgb|hsl|hwb|lab|lch|oklab|oklch|color)a?\(/gi) ?? [], [], 'colours come from the tokens');
  const SIZES = '0px 10px 120px 16px 1px 20px 22px 24px 26px 28px 2px 32px 360px 3px 4px 520px 52px 5px 60px 6px 7px 84px 8px 96px 9px'.split(' '); assert.deepEqual([...new Set(css.match(/(?<![\w.-])[\d.]+(?:px|rem|em)\b/g))].filter((x) => !SIZES.includes(x)), [], 'the sizes of f063c1a'); // a later change that needs another size adds it here
});

test('BRN-T91 s4 PIN from a tick: the list is open with this run, and there is no closed line', async () => {
  const row = both(); const g = await pageWith([row]); const tick = g.root.querySelectorAll('[data-run]').find((n) => n.dataset.run === row.runs.ci[0].key); assert.ok(tick, 'the tick'); await g.document.fire(tick, 'click', { detail: 1 }); await g.wait(40);
  assert.deepEqual(listed(g.panel()), ciKeys(row)); assert.deepEqual(said(g.panel()), []); isRun(g, row.runs.ci[0].key); assert.equal(g.panel().querySelector('[data-open]')?.dataset.run, row.runs.ci[0].key);
});

// A refresh: the next answer of the desk, with or without news.
const refresh = async (g, id, change = null) => { g.view = structuredClone(g.view); g.view.now += MIN; if (change) for (const r of g.view.repos.flatMap((p) => p.rows)) if (r.id === id) change(r); const n = g.calls.length; await g.tick(); await g.wait(40); assert.ok(g.calls.length > n, 'the desk was asked'); };
test('BRN-T91 s5 the open list and the focus stand over a refresh, without news and with a new run', async () => {
  const row = both(); const g = await pageWith([row]); await byName(g, row.id); await openLine(g, CI); const second = ciKeys(row)[1]; const head = g.panel().querySelectorAll('[data-run]').find((n) => n.dataset.run === second).querySelector('button'); head.focus();
  await refresh(g, row.id); assert.deepEqual(listed(g.panel()), ciKeys(row), 'nothing new'); isRun(g, second);
  const next = ci(3, 'running', { of: 3, ago: 0 }); await refresh(g, row.id, (r) => { r.runs.ci.push(next); }); assert.deepEqual(listed(g.panel()), [next.key, ...ciKeys(row)], 'a new run joins'); isRun(g, second); assert.deepEqual(said(g.panel()), [], 'and no line closes it');
});
test('BRN-T91 s5 a closed line keeps the focus when its count changes, and stays closed', async () => {
  const row = both(); const g = await pageWith([row]); await byName(g, row.id); const b = lines(g.panel()).find((x) => words(x) === CI); assert.ok(b, CI); b.focus();
  await refresh(g, row.id, (r) => { r.runs.ci.push(ci(3, 'failed', { of: 3, ago: 0 })); }); assert.deepEqual(said(g.panel()), [PROOF, 'GitHub CI: 3 runs, 2 failed']); assert.deepEqual(listed(g.panel()), []); assert.equal(words(g.document.activeElement), 'GitHub CI: 3 runs, 2 failed'); assert.ok(g.panel().contains(g.document.activeElement));
});

test('BRN-T91 s6 another branch in the same window starts closed, with its own lines', async () => {
  const one = both(); const two = withRuns('red', { proof: [proof(1, 'passed')], ci: attempts(['passed', 'passed', 'passed']) }); const g = await pageWith([one, two]); await byName(g, one.id); await openLine(g, PROOF); const box = g.panel(); assert.equal(listed(box).length, 3);
  await byName(g, two.id); assert.ok(g.panel() === box, 'the same window'); assert.deepEqual(listed(box), []); assert.deepEqual(said(box), ['Local proof: 1 run, 0 failed', 'GitHub CI: 3 runs, 0 failed']);
  await byName(g, one.id); assert.deepEqual(listed(box), [], 'and back: closed again'); assert.deepEqual(said(box), [PROOF, CI]);
});
test('BRN-T91 s6 the window itself closes the list for another row, also when the page says nothing of runs', async (t) => {
  const before = globalThis.document; t.after(() => { globalThis.document = before; }); const document = globalThis.document = makeDocument(); const wait = () => new Promise((r) => setTimeout(r, 20)); const one = both(); const two = both();
  const d = drawDetail(one, { document, win: { URL, setTimeout, clearTimeout }, repo: { name: 'library', hue: 0 }, stages: STAGES, now: NOW, shots: true, openTicket() {}, onClose() {}, shot: async () => new Response('{}', { status: 404 }) }); document.body.append(d.el); t.after(() => d.destroy()); await wait();
  const b = lines(d.el)[0]; assert.ok(b, 'a closed line'); await b.click(); await wait(); assert.equal(listed(d.el).length, 3); d.update(one, { now: NOW + MIN }); await wait(); assert.equal(listed(d.el).length, 3, 'the same row: open'); d.update(two, { now: NOW + MIN }); await wait(); assert.deepEqual(listed(d.el), []); assert.deepEqual(said(d.el), [PROOF, CI]);
});

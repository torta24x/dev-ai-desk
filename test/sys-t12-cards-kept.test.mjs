// SYS-T12 [sev:high] Dev Desk T-0218: the cards of the Machines page stay the same nodes over a refresh.
// Owner words (2026-12-22, verbatim): "in the system information, I should be able to control the width and the height of the modules created"
// §1 one card node per machine over three draws, its handles and its cell kept, its numbers new · §2 data-card on the four cards, data-grid on the page
// §3 a machine that is gone leaves, one that is new comes, the desk's own stays first · §4 a draw keeps the mark of a changed grid
// §5 system.css: without the mark the rules of before, with it whole cells; the message rows are full width
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeDocument } from './fake-dom.mjs';
import { mountSystem } from '../public/system.js';

const GB = 2 ** 30; const M = (name, cpu, local = false) => ({ name, local, state: 'live', at: 1e9, seenAt: 1e9, cpu, cores: 4, mem: { used: GB, total: 4 * GB }, load: [1, 1, 1], top: [], perCore: [1, 2, 3, 4], tasks: 9, procs: [{ pid: 1, user: 'u', state: 'R', cpu: 1, mem: 1, rss: 1, time: 1, cmd: 'x' }] });
async function open(...answers) {
  const document = makeDocument(); const root = document.createElement('main'); root.setAttribute('id', 'systemMain'); document.body.append(root); let i = 0;
  const m = mountSystem({ document, root, api: async () => ({ refreshMs: 10000, now: 1e9, procN: 15, machines: answers[Math.min(i++, answers.length - 1)] }), schedule: () => () => {}, clock: () => '02:14', watching: () => true, win: null });
  await m.show(); return { document, root, m, cards: () => root.querySelectorAll('[data-card]'), card: (id) => root.querySelectorAll(`[data-card="${id}"]`)[0], text: (id) => root.querySelectorAll(`[data-card="${id}"]`)[0].textContent };
}

test('SYS-T12 §1 three draws: the same card nodes, handles and cells stay, the numbers are new', async () => {
  const p = await open([M('alpha', 11, true), M('beta', 12)], [M('alpha', 21, true), M('beta', 22)], [M('beta', 32), M('alpha', 31, true)]); const was = p.cards(); assert.equal(was.length, 4);
  for (const c of was) { for (const e of ['e', 's', 'se']) { const h = p.document.createElement('div'); h.className = 'pane-handle'; h.dataset.edge = e; c.append(h); } c.style.setProperty('--gx', '3'); } const marks = was.map((c) => c.querySelectorAll('.pane-handle'));
  for (const cpu of [21, 31]) { await p.m.refresh(); p.cards().forEach((c, i) => { assert.ok(c === was[i], `card ${i} is the same node`); const now = c.querySelectorAll('.pane-handle'); assert.ok(now.length === 3 && now.every((h, k) => h === marks[i][k]), `card ${i} keeps its handles`); assert.equal(c.style.getPropertyValue('--gx'), '3'); }); assert.match(p.text('m:alpha'), new RegExp(`${cpu}%`)); assert.doesNotMatch(p.text('m:alpha'), new RegExp(`${cpu - 10}%`), 'the old numbers are gone'); }
  assert.equal(p.root.querySelectorAll('.syshead').length, 2, 'one head per machine'); assert.equal(p.root.querySelectorAll('.sysstrip').length, 1);
});

test('SYS-T12 §2 the page is the grid machines, and each card has its own name in it', async () => {
  const p = await open([M('alpha', 1, true), M('beta', 2)]); assert.equal(p.root.dataset.grid, 'machines'); assert.deepEqual(p.cards().map((c) => c.dataset.card), ['m:alpha', 'm:beta', 'usage', 'tokens']); assert.ok(p.card('usage') === p.m.slots.usage && p.card('tokens') === p.m.slots.tokens, 'the two slots are the cards');
});

test('SYS-T12 §3 a machine that is gone leaves the page, a new one comes, and one that returns has one card', async () => {
  const a = M('alpha', 1, true), b = M('beta', 2), c = M('gamma', 3); const p = await open([a, b], [a], [c, b, a]); const alpha = p.card('m:alpha'); await p.m.refresh(); assert.deepEqual(p.cards().map((x) => x.dataset.card), ['m:alpha', 'usage', 'tokens']);
  await p.m.refresh(); assert.deepEqual(p.cards().map((x) => x.dataset.card), ['m:alpha', 'm:gamma', 'm:beta', 'usage', 'tokens']); assert.ok(p.card('m:alpha') === alpha, 'the same node');
});

test('SYS-T12 §4 a refresh leaves the mark and the columns of a changed grid', async () => {
  const p = await open([M('alpha', 1, true)]); p.root.dataset.gridOn = ''; p.root.style.setProperty('--grid-cols', '12'); await p.m.refresh(); assert.equal(p.root.dataset.gridOn, ''); assert.equal(p.root.style.getPropertyValue('--grid-cols'), '12');
});

test('SYS-T12 §5 system.css: every cell rule waits for the mark; cells of 48 px, 16 px apart; the message rows are full width', () => {
  const css = readFileSync(new URL('../public/system.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''); const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, s, b]) => [s.trim(), b]);
  const cell = rules.filter(([, b]) => /var\(--g[xywh]|--grid-cols/.test(b)); assert.ok(cell.length >= 2); for (const [s] of cell) for (const one of s.split(',')) assert.match(one, /\[data-grid-on\]/, `only on a changed grid: ${one}`);
  const grid = rules.find(([s]) => s === '.sysmain[data-grid-on]')?.[1] ?? ''; assert.match(grid, /grid-auto-rows:48px/); assert.match(grid, /gap:16px/); const wide = rules.filter(([, b]) => /grid-column:1 ?\/ ?-1/.test(b)).map(([s]) => s).join(); for (const c of ['.sysstrip', '.sysoff', '.syserr']) assert.ok(wide.includes(`[data-grid-on] ${c}`), c);
});

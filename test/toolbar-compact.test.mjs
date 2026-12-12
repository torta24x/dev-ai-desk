// FLW-T55 [sev:high] Dev Desk T-0122: the Activity toolbar takes less height (A8): the legend folds behind a More button, the bar stays on one line.
// Owner words (2026-12-13, verbatim): "Also reduce the text overall in the tickets"
// Design words (owner 12-12): "put chunks in front of the user, not everything ... the 70% is where the person should be working ... the tab has to be on top"
// FLW-T55 legend: .flegend children and words as before; [data-legend-more] is a sibling (not a child) with aria-expanded and More/Less; click toggles class open; DeskOverlay registers it and close() shuts it; the shapes key is untouched (13 children, closed).
// FLW-T55 css: .fpast nowrap, closed legend hides items 5 and up, .ftline2 does not wrap, .fstage keeps 100vh, the pinned toolbar rules stay.
// Seams: wireCards / activity.js (public/activity.js) on a fake document; flow.css text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeDocument } from './fake-dom.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(join(ROOT, f), 'utf8');
globalThis.document = makeDocument(); const doc = globalThis.document;
const { wireCards } = await import('../public/cards.js');
const settle = () => new Promise((r) => setTimeout(r, 20));
const E = (from, to) => ({ from, to });
async function mount() {
  const FLOW = { nodes: [{ id: 'ask:T', kind: 'ask', label: 'x', ticket: 'T-1' }, { id: 'ticket:T', kind: 'ticket', label: 'T-1 x', ticket: 'T-1' }], edges: [E('ask:T', 'ticket:T')], summary: { active: 0, chains: 1, blocked: 0, tokens: 0, models: [], needYou: 0 } };
  const root = doc.createElement('div'); doc.body.append(root);
  const filters = doc.createElement('section'); filters.className = 'filters'; const main = doc.createElement('main'); doc.body.append(filters, main);
  const api = async (path) => { if (path === '/api/flow' || path.startsWith('/api/flow?')) return FLOW; if (path.startsWith('/api/flow/agents')) return []; if (path.startsWith('/api/flow/tasks')) return [];
    if (path === '/api/flow/usage') return { byModel: {}, bySource: {}, total: 0 }; throw new Error('no ' + path); };
  const board = { config: () => ({ dual: { focused: 0.8 } }), tickets: () => [], cols: [['inbox', 'Inbox']], viewer: () => 'owner1', busy: () => false, parts: [filters, main], render: () => {} };
  const cards = wireCards({ document: doc, root, board, api, storage: null, now: () => Date.parse('2026-12-13T12:00:00Z'), schedule: () => () => {} });
  return { root, cards, done: () => { cards.destroy(); root.remove(); } };
}
const BASE_WORDS = ['Fable', 'Opus', 'Sonnet', 'Haiku'];
const cssRule = (css, sel) => { const i = css.indexOf(sel + '{'); assert.ok(i >= 0, `rule ${sel}`); return css.slice(i, css.indexOf('}', i)); };

test('FLW-T55 the legend keeps its items and words; More sits beside it, not inside; the shapes key is untouched', async () => {
  const p = await mount();
  try {
    await p.cards.dual.focus('activity'); await settle();
    const legend = p.root.querySelectorAll('.flegend')[0]; assert.ok(legend, '.flegend');
    const words = [...legend.children].map((c) => c.textContent);
    assert.ok(words.length >= 9, `legend items ${words.length}`);
    BASE_WORDS.forEach((w, i) => assert.ok(words[i].includes(w) || i >= 4, `model ${i} ${words[i]}`));
    assert.equal(words.at(-1), 'Blocked'); assert.ok(words.includes('Done') && words.includes('Final clear') && words.includes('Wrong model for flow'));
    const more = p.root.querySelectorAll('[data-legend-more]')[0]; assert.ok(more, 'More button exists');
    assert.equal(more.parentNode, legend.parentNode, 'same parent as the legend'); assert.ok(!legend.contains(more), 'not inside the legend');
    assert.equal(more.getAttribute('type'), 'button'); assert.equal(more.getAttribute('aria-expanded'), 'false'); assert.equal(more.textContent, 'More');
    assert.equal(more.getAttribute('aria-label'), 'Show the whole colour key');
    const key = p.root.querySelectorAll('.fshapekey')[0]; assert.equal(key.children.length, 13); assert.ok(!key.hasAttribute('open') && !key.open);
    assert.equal(key.parentNode, legend.parentNode, 'shapes key shares the legend parent');
  } finally { p.done(); }
});

test('FLW-T55 More toggles the open class, aria-expanded and the word', async () => {
  const p = await mount();
  try {
    await p.cards.dual.focus('activity'); await settle();
    const legend = p.root.querySelectorAll('.flegend')[0]; const more = p.root.querySelectorAll('[data-legend-more]')[0]; assert.ok(more);
    await doc.fire(more, 'click');
    assert.ok(legend.classList.contains('open'), 'open after click'); assert.equal(more.getAttribute('aria-expanded'), 'true'); assert.equal(more.textContent, 'Less');
    await doc.fire(more, 'click');
    assert.ok(!legend.classList.contains('open')); assert.equal(more.getAttribute('aria-expanded'), 'false'); assert.equal(more.textContent, 'More');
  } finally { p.done(); }
});

test('FLW-T55 an open legend registers with DeskOverlay; its close() shuts it; closing forgets it', async () => {
  const calls = []; const prev = globalThis.DeskOverlay;
  globalThis.DeskOverlay = { open: (el, o) => calls.push(['open', el, o]), forget: (el) => calls.push(['forget', el]), isOpen: () => false, close: async () => true };
  const p = await mount();
  try {
    await p.cards.dual.focus('activity'); await settle();
    const legend = p.root.querySelectorAll('.flegend')[0]; const more = p.root.querySelectorAll('[data-legend-more]')[0]; assert.ok(more);
    await doc.fire(more, 'click');
    const op = calls.find((c) => c[0] === 'open' && c[1] === legend); assert.ok(op, 'overlay.open called with the legend');
    op[2].close(); assert.ok(!legend.classList.contains('open'), 'close() removes open'); assert.equal(more.getAttribute('aria-expanded'), 'false');
    await doc.fire(more, 'click'); calls.length = 0; await doc.fire(more, 'click');
    assert.ok(calls.some((c) => c[0] === 'forget' && c[1] === legend), 'overlay.forget on close');
  } finally { p.done(); globalThis.DeskOverlay = prev; }
});

test('FLW-T55 css: Show past stays on one line, the closed legend hides items 5 and up, line 2 never wraps, the stage keeps 100vh, the pinned rules stay', () => {
  const css = read('public/flow.css');
  assert.match(cssRule(css, '.fpast'), /white-space:nowrap/);
  const i = css.indexOf('.flegend:not(.open) > span:nth-child(n+5)'); assert.ok(i >= 0, 'nth-child rule'); assert.match(css.slice(i, css.indexOf('}', i)), /display:none/);
  assert.match(cssRule(css, '.ftline2'), /flex-wrap:nowrap/);
  assert.match(cssRule(css, '.fstage'), /height:[^;]*100vh/); assert.doesNotMatch(cssRule(css, '.fstage'), /--stage-h/);
  assert.match(cssRule(css, '.ftoolbar'), /position:sticky/); assert.match(cssRule(css, '.ftoolbar'), /top:0/); assert.match(cssRule(css, '.ftoolbar'), /background/);
  assert.match(cssRule(css, '.ftsec.fts-time'), /margin-left:auto/); assert.match(cssRule(css, '.ftline'), /flex-wrap:nowrap/);
  assert.match(css, /\.flegend\.open\{[^}]*position:absolute/);
});

test('FLW-T59 [sev:high] summary chips never shrink (F1): .fwin children flex:none, the scrollbar is thin, Graph sits on line 1 before Window', async () => {
  // Owner words (2026-12-13, verbatim): "Also reduce the text overall in the tickets"
  const css = read('public/flow.css');
  assert.match(css, /\.ftsec \.fwin > \*\{[^}]*flex:none/); assert.match(css, /\.ftsec \.fwin\{[^}]*scrollbar-width:thin/); assert.doesNotMatch(css, /scrollbar-width:none/);
  assert.match(cssRule(css, '.ftsec.fts-graph'), /min-width:0/); assert.match(css, /\.ftsec\.fts-graph \.fcrumbs\{[^}]*flex-wrap:nowrap/); assert.match(cssRule(css, '.crumb'), /white-space:nowrap/);
  const p = await mount();
  try {
    await p.cards.dual.focus('activity'); await settle();
    const order = (ln) => [...ln.children].map((c) => c.dataset?.section ?? c.getAttribute('data-section'));
    const lines = p.root.querySelectorAll('.ftline');
    assert.deepEqual(order(lines[0]), ['show', 'find', 'colours', 'graph', 'time']); assert.deepEqual(order(lines[1]), ['summary']);
  } finally { p.done(); }
});

test('FLW-T59 the closed shapes key is inline after More (no absolute top on the closed key)', () => {
  const css = read('public/flowshapes.css');
  assert.match(css, /\.fshapekey:not\(\[open\]\)\{[^}]*position:static/); assert.match(css, /\.ftsec\.fts-colours\{[^}]*display:flex/);
});

// ACT-T1 [sev:med] Dev Desk T-0211: the Activity section has no Summary part any more.
// Owner words (2026-12-22, verbatim): "Summary / remove summary from dev desk activity seciot"
// §1 no section titled Summary, no counters, no failures row; every other section of the options bar stays, in its order.
// §2 nothing of the part is left in the page code or the styles.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeDocument } from './fake-dom.mjs';
const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const { createActivity } = await import('../public/activity.js');

const SUMMARY = { active: 2, chains: 1, blocked: 1, needYou: 1, byModel: {}, ids: { active: [], blocked: [], models: {}, chains: [], needYou: [] } };
const FLOW = { nodes: [], edges: [], summary: SUMMARY, windows: [{ key: '2h', label: '2 hours' }], window: '2h', newest: null,
  windowSummary: { chains: { total: 2, done: 1, failed: 1, running: 0 }, agents: {}, models: {}, tasksDone: 4, tokens: 9, failures: [{ id: 'H1', name: 'builder', blocked: 'API error', last: 0 }] } };

test('ACT-T1 §1 no Summary part; Show, Find, Colours, Graph, Window and Repo stay in order', async () => {
  const doc = makeDocument(); const el = doc.createElement('div'); doc.body.append(el);
  const api = async (p) => (p === '/api/flow' || p.startsWith('/api/flow?') ? FLOW : p === '/api/flow/usage' ? null : []);
  const a = createActivity({ document: doc, api, now: () => 0, schedule: () => () => {}, overlay: null }); await a.render(el);
  assert.deepEqual([...el.querySelectorAll('.ftsec')].map((s) => s.dataset.section), ['show', 'find', 'colours', 'graph', 'time', 'repo']);
  assert.ok(![...el.querySelectorAll('.ftlabel')].some((l) => l.textContent.trim() === 'Summary'), 'no label Summary');
  for (const s of ['.fwin', '.fcounted', '[data-counter]', '[data-failure]']) assert.equal(el.querySelectorAll(s).length, 0, s);
  a.destroy?.();
});

test('ACT-T1 §2 the page code and the styles hold nothing of it', () => {
  assert.doesNotMatch(read('public/activity.js'), /winStrip|countedEl|showCounted|windowSummary|'Summary'/);
  for (const f of ['public/flow.css', 'public/ui-views.css']) assert.doesNotMatch(read(f), /\.fwin\b(?!sel)|\.fcounted|\.fcounter|\.fcrow|\.ffail|fts-summary/, f);
});

// Shared by LVL-T1 to LVL-T5 (T-0330): the made-up skill in the shape of the real one, the owner's table typed by hand, and the drawing on the fake page.
import assert from 'node:assert/strict';
import { data, every, text } from './doc-geo.mjs';
import { makeDocument } from './fake-dom.mjs';
import { AS_TODAY, flowModel as read, skillText } from './fixtures/docs/chain.mjs';

export const OWNER = 'I think documentation needs an update. So we have the advanced L1, L2, L3 versions of things that is not reflected anywhere. I need it to be like a graph format.';
export const SET = ['medium', 'advanced', 'advanced2', 'advanced3'], NAMES = ['Medium', 'Advanced L1', 'Advanced L2', 'Advanced L3'];
// The steps in the order of the page, [role, later round, name]; the names are the ones of the Flow graph (LVL-T2 s1 holds that).
export const STEPS = [['rewrite', false, 'Rewrite'], ['plan', false, 'Plan'], ['plan', true, 'Plan again'], ['check', false, 'Check'], ['context', false, 'Fact finding'], ['build', false, 'Build'], ['test', false, 'Test writing'], ['run', false, 'Test run'], ['review', false, 'Review'], ['final', false, 'Final review'], ['rework', false, 'Rework']];
// typed from the owner's table, in the order of STEPS, so that the code is not its own witness
export const TABLE = {
  medium: ['Opus, medium effort', 'Fable', 'Opus', 'Opus', 'Sonnet', 'Sonnet, medium effort', 'Sonnet', 'Haiku', 'Opus', 'Opus', 'Sonnet, medium effort'],
  advanced: ['Opus, medium effort', 'Fable', 'Fable', 'Fable', 'Opus', 'Opus', 'Sonnet', 'Haiku', 'Opus', 'Opus', 'Opus'],
  advanced2: ['Opus, medium effort', 'Fable', 'Fable', 'Fable', 'Fable', 'Opus', 'Sonnet', 'Haiku', 'Fable', 'Fable', 'Opus'],
  advanced3: Array(11).fill('Fable'),
};
export const COUNT = { medium: { fable: 1, opus: 5, sonnet: 4, haiku: 1 }, advanced: { fable: 3, opus: 6, sonnet: 1, haiku: 1 }, advanced2: { fable: 6, opus: 3, sonnet: 1, haiku: 1 }, advanced3: { fable: 11, opus: 0, sonnet: 0, haiku: 0 } };

// The answer of /api/docs/flows: the real reader over a made-up skill. The skill file has an id, so a press can open it.
export const FILE = 'f_000000000005';
export function model({ force = 'advanced2', ...o } = {}) {
  const m = read({ skill: skillText({ ...o, replace: AS_TODAY }) }); m.inForce = force ? { flow: force, found: true, source: 'file' } : { flow: null, found: false, source: 'default' };
  Object.assign(m.sources.find((s) => s.key === 'skill'), { id: FILE }); m.at = 1_798_100_000_000; return m;
}
// The line of the level on show, read back: "Fable does Plan, Check and Review." -> [['Fable', ['Plan', ...]]], in the order of the line; all steps by one model may be said in one word.
export const whoDoes = (line) => [...line.matchAll(/(\w+) does ([^.]+)\./g)].map(([, m, list]) => [m, /\b(every step|all \d+ steps)\b/.test(list) ? STEPS.map((s) => s[2]) : list.split(/, and |, | and /).map((x) => x.trim())]);
// What it must say, from the table typed above: each model with its steps in step order, the models in the order of their first step, none without a step.
export const wanted = (flow, over = {}) => { const out = new Map(); TABLE[flow].forEach((w, i) => { const m = (over[i] ?? w).split(',')[0]; out.set(m, [...(out.get(m) ?? []), STEPS[i][2]]); }); return [...out]; };
// The model names in it: [model word of the table, its count].
export const wantedNames = (flow) => wanted(flow).map(([m, steps]) => [m.toLowerCase(), String(steps.length)]);
const get = (f) => import(f).catch((e) => { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; return {}; });
export const LIB = await get('../public/docs-flow-layout.js'), PAGE = await get('../public/docs-flow.js');
export const has = (lib, name) => assert.equal(typeof lib[name], 'function', `${name} is not there`);
export const later = (b) => b.role === 'plan' && /2/.test(String(b.variant ?? ''));

export function draw({ m = model(), flow = 'advanced2', w = 1872, tall = true, theme = 'dark' } = {}) {
  has(PAGE, 'drawLevels'); const document = makeDocument(); const html = document.createElement('html'); html.dataset.theme = theme; document.body.append(html); const host = document.createElement('div'); html.append(host); const calls = [];
  const view = PAGE.drawLevels(host, { document, model: m, flow, w, tall, onLevel: (f) => calls.push(['level', f]), onStep: (id) => calls.push(['step', id]), onSource: (s) => calls.push(['source', s?.key ?? s]), onList: (x) => calls.push(['list', x]) });
  assert.ok(view && typeof view.show === 'function', 'drawLevels gives the drawing back'); const all = (id) => every(host).filter((n) => data(n, 'testid') === id && !gone(n));
  const p = { document, host, view, calls, all, one: (id) => all(id)[0] ?? null, root: () => { const r = all('docs-levels')[0]; assert.ok(r, 'the levels are drawn'); return r; }, step: (role, again = false) => all('docs-step').find((s) => data(s, 'role') === role && (role !== 'plan' || later({ role, variant: data(s, 'variant') }) === again)) ?? null, press: (n) => document.fire(n, 'click', { detail: 1 }), plays: () => Number(data(p.root(), 'plays')), run: () => data(p.root(), 'run') };
  return p;
}
export const folds = (n) => n.tagName === 'DETAILS' && !(n.open === true || n.hasAttribute('open'));
const gone = (n) => { for (let y = n; y?.tagName; y = y.parentNode) if (y.hidden || y.hasAttribute?.('hidden')) return true; return false; };
// What a person reads with no press: no hidden part, and of a closed fold only its name.
export function shown(n) {
  if (n.tagName === '#TEXT') return n.textContent; if (n.hidden || n.hasAttribute('hidden')) return '';
  const kids = folds(n) ? [...n.children].filter((c) => c.tagName === 'SUMMARY') : [...n.children]; return n.children.length ? kids.map(shown).join(' ') : n.textContent;
}
export const words = (n) => shown(n).replace(/\s+/g, ' ').trim();
export { data, every, text };

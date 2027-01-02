// T-0447 (ACG-T): helpers of the Activity grid tests. Not a test file (the glob is test/**/*.test.mjs).
// Fixture graphs are built here or read from test/fixtures/acg; expected numbers stay in the tests, written by hand.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { makeDocument } from '../fake-dom.mjs';
import { createActivity } from '../../public/activity.js';

export const NOW = new Date(2027, 0, 2, 9, 0).getTime();
export const STAGES = ['rewrite', 'plan', 'check', 'context', 'build', 'test', 'run', 'review', 'final', 'rework'];
export const deepFreeze = (o) => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); for (const v of Object.values(o)) deepFreeze(v); } return o; };
export const worked = () => JSON.parse(readFileSync(fileURLToPath(new URL('../fixtures/acg/worked.json', import.meta.url)), 'utf8'));

// ---- builders (made-up names only) ----
export const ask = (id, { repo = null, ticket, label = 'do the thing' } = {}) => ({ id, kind: 'ask', repo, ...(ticket ? { ticket } : {}), label });
export const agent = (id, role, { repo = null, kind = 'helper', colour = 'green', state = 'ended', label, blocked = false, ticket } = {}) =>
  ({ id, kind, agentId: id, repo, ...(ticket ? { ticket } : {}), label: label ?? `${id} agent`, model: 'claude-opus-5-5', colour, state, blocked, ...(role ? { loop: { role } } : {}) });
// a graph of { ask, agents: [[id, role, opts], ...] } chains; ask opts carry the repo; agents take the ask's repo
export function chains(specs) {
  const nodes = []; const detail = {}; let t = 100;
  for (const s of specs) {
    nodes.push(ask(s.id, s.ask ?? {}));
    for (const [id, role, o = {}] of s.agents ?? []) {
      const { started = (t += 10), last = t + 5, ...rest } = o;
      nodes.push(agent(id, role, { repo: s.ask?.repo ?? null, ...rest })); detail[id] = { started, last };
    }
  }
  return { nodes, edges: [], detail };
}
// an ask->agent edge for each agent, for the page (narrowing and one chain read edges)
export function withEdges(g) {
  const edges = []; let cur = null;
  for (const n of g.nodes) { if (n.kind === 'ask') cur = n; else if (cur && n.agentId) edges.push({ from: cur.id, to: n.id }); }
  return { ...g, edges };
}
export function answer(g, extra = {}) {
  const ags = g.nodes.filter((n) => n.agentId); const repos = new Map();
  for (const n of ags) { const k = n.repo ?? ''; repos.set(k, (repos.get(k) ?? 0) + 1); }
  const running = ags.filter((n) => n.state === 'active').length;
  return { nodes: g.nodes, edges: g.edges ?? [], ...(g.detail ? { detail: g.detail } : {}), window: '2h', windows: [{ key: '30m', label: 'Last 30 min' }, { key: '2h', label: 'Last 2 h' }],
    repos: [...repos].map(([name, agents]) => ({ name: name || null, agents, tickets: 1 })),
    summary: { active: running, chains: g.nodes.filter((n) => n.kind === 'ask').length, blocked: 0, tokens: 0, needYou: 0, counts: { active: running, ended: ags.length - running, all: ags.length }, models: [] },
    round: 1, at: 1000,
    legend: [{ colour: 'orange', models: ['fable'] }, { colour: 'green', models: ['opus'] }, { colour: 'blue', models: [] }], ...extra };
}

// ---- reading the fake page: a grid item may carry its data- key as a dataset entry or as an attribute ----
export function* walk(root) { for (const c of root.children) { if (c.tagName === '#TEXT') continue; yield c; yield* walk(c); } }
const camel = (k) => k.replace(/-(\w)/g, (_, c) => c.toUpperCase());
export const dat = (el, k) => el.dataset?.[camel(k)] ?? el.getAttribute?.(`data-${k}`) ?? null;
export const all = (root, pred) => [...walk(root)].filter(pred);
export const byTest = (root, id) => all(root, (e) => dat(e, 'testid') === id);
export const byData = (root, k, v) => all(root, (e) => dat(e, k) !== null && (v === undefined || dat(e, k) === v));
export const hasClass = (e, c) => e.classList.contains(c);
export const byClass = (root, c) => all(root, (e) => hasClass(e, c));
export const textOf = (e) => e.textContent;
// a text that was cut keeps the whole in a title: the attribute, the property or a <title> child
export const titleOf = (e) => e.getAttribute?.('title') || e.title || all(e, (x) => x.tagName === 'title').map(textOf).join('') || '';
export const camY = (svg) => Number(/translate\(\s*(-?[\d.]+)[\s,]+(-?[\d.]+)/.exec(svg.querySelector('.fcam')?.getAttribute('transform') ?? '')?.[2] ?? NaN);

const cellsOf = (root) => byTest(root, 'grid-cell');
export const settle = (ms = 25) => new Promise((r) => setTimeout(r, ms));

// The page in the fake DOM. ref.flow = the answer the api gives (set a new one, then page.refresh()). ref.matches = ids the api returns for a search.
export function gridPage(ref, { show = 'all' } = {}) {
  const doc = makeDocument(); const asked = []; const opened = [];
  const api = async (path) => {
    asked.push(path);
    if (path === '/api/flow' || path.startsWith('/api/flow?')) {
      const q = new URLSearchParams(path.split('?')[1] ?? '').get('q');
      return deepFreeze(structuredClone({ ...ref.flow, ...(q ? { matches: ref.matches ?? [] } : {}) }));
    }
    if (path.startsWith('/api/flow/agents/')) { const id = decodeURIComponent(path.slice(17)); return { id, name: `${id} agent`, kind: 'helper', model: 'claude-opus-5-5', colour: 'green', state: 'ended', tokens: {} }; }
    if (path.startsWith('/api/flow/agents')) return [];
    if (path.startsWith('/api/flow/tasks')) return [];
    if (path === '/api/flow/usage') return null;
    throw new Error(`unexpected ${path}`);
  };
  const a = createActivity({ document: doc, api, openPanel: (el, o) => { opened.push({ el, label: el.getAttribute('aria-label'), o }); return true; }, now: () => NOW, schedule: () => () => {}, overlay: null, debounceMs: 0 });
  const el = doc.createElement('div'); doc.body.append(el);
  const p = {
    doc, a, el, asked, opened, ref,
    svg: () => el.querySelector('.fgraph'),
    cells: () => cellsOf(el), cell: (key) => cellsOf(el).find((c) => dat(c, 'cell') === key) ?? null,
    heads: () => byTest(el, 'grid-head').map(textOf),
    repoBoxes: () => byTest(el, 'grid-repo'),
    rowIds: () => byData(el, 'row').filter((e) => e.tagName === 'g').map((e) => dat(e, 'row')),
    prompts: () => byData(el, 'open'), prompt: (id) => byData(el, 'open', id)[0] ?? null,
    idsOf: (c) => (dat(c, 'ids') ?? '').split(' ').filter(Boolean),
    press: async (t) => { const ev = await doc.fire(t, 'click'); await settle(); return ev; },
    key: async (t, k) => { t.focus?.(); const ev = await doc.fire(t, 'keydown', { key: k }); await settle(); return ev; },
    // a real answer names its round and its time (activity.js take: the same round = the same answer); a new answer bumps both
    refresh: async (flow) => { if (flow) ref.flow = { ...flow, round: (ref.flow.round ?? 1) + 1, at: (ref.flow.at ?? 1000) + 1 }; await a.refresh(); await settle(); },
    chip: (kind, v) => byData(el, kind, v)[0] ?? null,
    search: async (q) => { const box = byData(el, 'search')[0]; box.value = q; await doc.fire(box, 'input'); await settle(60); return box; },
    found: () => byClass(el, 'fsearchn')[0]?.textContent ?? '',
    focused: () => doc.activeElement,
    counts: () => { const v = (c) => byClass(p.svg(), c).length; return { match: v('match'), dim: v('dim') }; },
    ready: null,
  };
  p.ready = a.render(el).then(settle).then(async () => { if (show === 'all') { const b = byData(el, 'show', 'all')[0]; await doc.fire(b, 'click'); await settle(); } });
  return p;
}
// openChain: press the first-prompt cell of a chain, wait for a [data-node] (the one-chain graph, plan section 5)
export async function openChain(page, askId) {
  // any page object with el and doc (the old tests have their own page())
  const root = page.el ?? page.root; const doc = page.doc ?? root.ownerDocument;
  const t = byData(root, 'open', askId)[0]; if (!t) throw new Error(`no [data-open=${askId}] on the page`);
  await doc.fire(t, 'click'); await settle();
  for (let i = 0; i < 40 && !byData(root, 'node').length; i++) await settle(25);
  if (!byData(root, 'node').length) throw new Error(`no [data-node] after opening ${askId}`);
}

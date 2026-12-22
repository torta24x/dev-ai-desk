// T-0043 contract C0: the pick helpers of the Activity card (Repo chips, legend picks, counters). Pure data, no DOM: the
// page draws. flow.js re-exports them, so every caller keeps reading them as F.<name>.
import { colourClass, modelLabel } from './flow.js';
import { DEFAULT_LEGEND } from './chainflow.js'; // Δ 2026-12-16 (T-0043 on r14): the four-model legend (T-0119)

// The Repo chips from /api/flow repos ([{ name, agents, tickets }]): All first, then each repo by name, then No repo (value '')
// for agents no rule could name. All counts every agent, no repo included; total (summary.counts.all) wins when larger. A
// picked repo gone from the list keeps a chip at 0 so the pick can still be seen and cleared. picked: null for All.
export function repoChips(repos, picked = null, total = 0) {
  const list = repos ?? []; const sum = list.reduce((n, r) => n + (Number(r.agents) || 0), 0);
  const named = list.filter((r) => r.name).map((r) => ({ label: r.name, value: r.name, count: Number(r.agents) || 0 }));
  if (picked && !named.some((c) => c.value === picked)) named.push({ label: picked, value: picked, count: 0 });
  named.sort((a, b) => a.label.localeCompare(b.label));
  const none = list.filter((r) => !r.name).reduce((n, r) => n + (Number(r.agents) || 0), 0);
  const chips = [{ label: 'All', value: null, count: Math.max(sum, Number(total) || 0) }, ...named, ...(none || picked === '' ? [{ label: 'No repo', value: '', count: none }] : [])];
  return chips.map((c) => ({ ...c, on: c.value === (picked ?? null) }));
}
// The graph narrowed to the agents a pick keeps (repo: a name, '' for no repo; look: lookOf's word; model: a legend colour word,
// matched by colour class), plus the ask, ticket, step and next boxes of each chain (a joined part) that still holds one. An
// edge into a kept box from a dropped agent is bridged to the nearest kept boxes above it, so a chain still reads left to
// right. No pick: the flow itself. Never changes the flow it is given; every other key rides along.
export function narrowGraph(flow, { repo = null, look = null, model = null } = {}) {
  if (repo == null && look == null && model == null) return flow;
  const nodes = flow?.nodes ?? []; const edges = flow?.edges ?? [];
  const match = (n) => (repo == null || (repo === '' ? !n.repo : n.repo === repo)) && (look == null || lookOf(n) === look)
    && (model == null || colourClass(n.colour) === colourClass(model));
  const links = new Map(nodes.map((n) => [n.id, []])); const parents = new Map(nodes.map((n) => [n.id, []]));
  for (const e of edges) { links.get(e.from)?.push(e.to); links.get(e.to)?.push(e.from); parents.get(e.to)?.push(e.from); }
  const byId = new Map(nodes.map((n) => [n.id, n])); const keep = new Set(); const seen = new Set();
  for (const start of nodes) {
    if (seen.has(start.id)) continue;
    const part = []; const todo = [start.id]; seen.add(start.id);
    while (todo.length) { const id = todo.pop(); part.push(byId.get(id)); for (const k of links.get(id) ?? []) if (!seen.has(k)) { seen.add(k); todo.push(k); } }
    if (!part.some((n) => isAgentNode(n) && match(n))) continue;
    for (const n of part) if (!isAgentNode(n) || match(n)) keep.add(n.id);
  }
  const out = []; const had = new Set();
  const add = (e) => { const k = `${e.from}>${e.to}`; if (e.from !== e.to && !had.has(k)) { had.add(k); out.push(e); } };
  for (const e of edges) {
    if (!keep.has(e.to)) continue;
    if (keep.has(e.from)) { add(e); continue; }
    const walked = new Set(); const up = [e.from];
    while (up.length) {
      const id = up.pop(); if (walked.has(id)) continue; walked.add(id);
      if (keep.has(id)) add({ from: id, to: e.to }); else up.push(...(parents.get(id) ?? []));
    }
  }
  return { ...flow, nodes: nodes.filter((n) => keep.has(n.id)), edges: out };
}
// An agent's look: blocked first (a reason string or true), then a stored done or dead look, then running or done.
const LOOKS = new Set(['done', 'dead']);
export function lookOf(agent) {
  if (agent?.blocked) return 'blocked';
  if (LOOKS.has(agent?.look)) return agent.look;
  return agent?.state === 'active' ? 'active' : 'done';
}
// The legend as data, in the order the page draws it (T-0099): model colours, the drawing keys, Blocked LAST. A model entry's
// value is its colour word and counts every agent of that colour class (blue: every colour with no class of its own); key
// entries are not pickable and carry no count. Counts are of the flow as given, never of a narrowed one.
// Δ 2026-12-16 (T-0043 on r14): r14's key adds 'Wrong model for flow' (T-0119) before Blocked
const LEGEND_KEYS = [['pending', 'Pending step'], ['skipped', 'Skipped step'], ['rework', 'Rework: back to Opus'], ['clear', 'Final clear'], ['done', 'Done'], ['mismatch', 'Wrong model for flow']];
const isAgentNode = (n) => n?.kind === 'lead' || n?.kind === 'helper';
const capital = (m) => String(m).charAt(0).toUpperCase() + String(m).slice(1);
export function legendEntries(flow) {
  const agents = (flow?.nodes ?? []).filter(isAgentNode);
  const models = (flow?.legend ?? DEFAULT_LEGEND).map((l) => ({ kind: 'model', value: l.colour, label: l.models?.length ? l.models.map(capital).join(', ') : 'Other models',
    colour: l.colour, count: agents.filter((a) => colourClass(a.colour) === colourClass(l.colour)).length }));
  return [...models, ...LEGEND_KEYS.map(([value, label]) => ({ kind: 'key', value, label, colour: null, count: null })),
    { kind: 'look', value: 'blocked', label: 'Blocked', colour: null, count: agents.filter((a) => lookOf(a) === 'blocked').length }];
}

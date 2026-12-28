// Δ 2026-12-25 (T-0252): the boxes and lines of one diagram of the Docs tab. A definition names what it uses; the steps, guards and models of the chain
// come from the readFlows result (src/docs-flows.mjs), the way to deploy from GRAPHS (src/pipeline.mjs). Neither is typed again here.
//   swap = { model, word } or null: steps on `model` run on `word` now; word null = nobody can say on what
//   joinGraphs(def, { flows, graphs, inForce, swap }) -> { ...def, boxes, edges, place, bands, lost }; without its source it throws an Error with a .code
// A box keeps the keys of the definition (file, read, state): the caller proves them. src = { name, id, line } is the file of a box that came from a used source.
// From GRAPHS only id, label, from, to, label and red are taken: never does, command, links or the state file.

const PIPELINE = { name: 'src/pipeline.mjs', id: null, line: null }, EDGE_LIST = { name: 'src/flow-chain.mjs', id: null, line: null };

function chainPart(flows, inForce, swap) {
  const skill = flows.sources.find((s) => s.key === 'skill'), at = (src) => (src && skill ? { name: skill.name, id: skill.id, line: src.line } : null);
  const steps = flows.levels.find((l) => l.flow === inForce)?.steps ?? [];
  const ids = [...new Set([...flows.edges.flatMap((e) => [e.from, e.to]), ...steps.map((s) => s.role)])]; // a role without a line is a step too: it lands in "New"
  const boxes = ids.map((id) => {
    if (id === 'start' || id === 'end') return { id, title: id, kind: id, rows: [], src: EDGE_LIST };
    const own = steps.filter((s) => s.role === id);
    const rows = own.map((s) => {
      const other = s.model && s.model === swap?.model ? swap : null;
      const word = other?.word ? `${s.model}, now ${other.word}` : s.model ? (s.effort ? `${s.model}, effort ${s.effort}` : s.model) : 'model';
      return { id: s.variant ?? 'model', text: s.variant ? `${s.variant}: ${word}` : word, src: at(s.src), ...(s.model && (!other || other.word) ? {} : { mark: 'unread' }) };
    });
    return { id, title: id, kind: 'step', rows: rows.length ? rows : [{ id: 'model', text: 'model', src: null, mark: 'unread' }], src: at(own[0]?.src) ?? EDGE_LIST };
  });
  // The list of the desk says that a line has a word (its guard); the skill must say that word too.
  const doubt = (e) => (!e.guard || e.said ? {} : { mark: skill?.read ? 'unproven' : 'unread' });
  return { boxes, edges: flows.edges.map((e) => ({ from: e.from, to: e.to, label: e.after ? `after ${e.after}` : e.guard, src: at(e.said) ?? EDGE_LIST, ...doubt(e) })) };
}

const graphPart = (g) => ({
  boxes: g.nodes.map((n) => ({ id: n.id, title: n.label, kind: 'step', rows: [], src: PIPELINE })),
  edges: g.edges.map((e) => ({ from: e.from, to: e.to, label: e.red ? (e.cross ? null : 'red') : e.label ?? null, ...(e.red ? { back: true } : {}), src: PIPELINE })),
});

function againOf(box) {
  const row = (id) => box.rows.find((r) => r.id === id), from = row('bad') ?? row('ok') ?? box.rows.at(-1), to = row('when') ?? box.rows[0];
  return { from: box.id, fromRow: from?.id ?? null, to: box.id, toRow: to === from ? null : to.id, label: null, back: false };
}

export function joinGraphs(def, { flows = null, graphs = [], inForce = null, swap = null } = {}) {
  const boxes = new Map(), lines = [], drop = new Set(def.drop), lost = new Set();
  for (const name of def.use ?? []) {
    const graph = graphs.find((g) => g.id === name);
    if (name === 'chain' ? !flows?.edges || flows.failed : !graph) { const code = name === 'chain' ? 'flows_unread' : 'graph_unknown'; throw Object.assign(new Error(code), { code }); }
    const part = name === 'chain' ? chainPart(flows, inForce, swap) : graphPart(graph);
    for (const b of part.boxes) if (!boxes.has(b.id)) boxes.set(b.id, b);
    lines.push(...part.edges);
  }
  for (const id of drop) boxes.delete(id);
  for (const b of def.boxes ?? []) boxes.set(b.id, { kind: 'step', ...b, rows: b.rows ?? [] });
  for (const [id, more] of Object.entries(def.over ?? {})) { if (boxes.has(id)) boxes.set(id, { ...boxes.get(id), ...more }); else lost.add(id); }
  const there = (id) => boxes.has(id) || (drop.has(id) || lost.add(id), false);

  const place = def.place.map((band) => band.map((stack) => stack.filter(there))), widest = Math.max(1, ...place.map((band) => band.length));
  const stands = new Set(place.flat(2)), fresh = [...boxes.keys()].filter((id) => !stands.has(id)), bands = fresh.length ? [...place.map(() => null), 'New'] : null;
  if (fresh.length) place.push(Array.from({ length: Math.min(widest, fresh.length) }, (_, c) => fresh.filter((_id, i) => i % widest === c)));

  const order = new Map(place.flat(2).map((id, i) => [id, i])); // band, then column, then stack
  const edges = [...lines, ...(def.edges ?? [])].filter((e) => [e.from, e.to].every(there)).map((e) => ({
    ...e, fromRow: e.fromRow ?? null, toRow: e.toRow ?? null, label: e.label ?? null, back: e.back === true || (def.kind === 'process' && order.get(e.to) < order.get(e.from)),
  }));
  edges.push(...[...boxes.values()].filter((b) => b.again && b.rows.length).map(againOf));
  const { use, drop: _drop, over, ...rest } = def;
  return { ...rest, boxes: [...boxes.values()].map(({ again, ...b }) => b), edges, place, bands, lost: [...lost] };
}

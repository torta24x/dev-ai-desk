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
// Delta 2027-01-02 (T-0447 rework 1): a filter may take the ask of a chain and keep an agent of it; cut "from ask to ask", that agent then
// falls into the chain before it. This puts the ask back, and only the ask, in the order of full (the graph before the filters), with an edge to
// each kept box of its chain that has none into it. The boxes before the first ask of the answer (flow) belong to no ask: they go first,
// because the order of the chains may have put them behind a running one. Nothing to change: the narrowed graph itself. Writes on no node.
export function putAsksBack(full, narrowed, flow = full) {
  const kept = new Map((narrowed?.nodes ?? []).map((n) => [n.id, n])); const head = new Set();
  for (const n of flow?.nodes ?? []) { if (n.kind === 'ask') break; head.add(n.id); }
  const lone = [], nodes = [], back = new Map(), askOf = new Map(); let ask = null;
  for (const n of full?.nodes ?? []) {
    if (head.has(n.id)) { if (kept.has(n.id)) lone.push(kept.get(n.id)); continue; }
    if (n.kind === 'ask') ask = n;
    if (!kept.has(n.id)) continue;
    if (ask && !kept.has(ask.id) && !back.has(ask.id)) { back.set(ask.id, []); nodes.push(ask); }
    if (ask) { askOf.set(n.id, ask.id); back.get(ask.id)?.push(n.id); }
    nodes.push(kept.get(n.id));
  }
  const all = [...lone, ...nodes]; if (!back.size && all.every((n, i) => n === narrowed.nodes[i])) return narrowed;
  const into = new Set(narrowed.edges.filter((e) => e.from !== e.to && askOf.get(e.from) === askOf.get(e.to)).map((e) => e.to)); const edges = [];
  for (const [id, boxes] of back) { const open = boxes.filter((b) => !into.has(b)); for (const to of open.length ? open : boxes.slice(0, 1)) edges.push({ from: id, to }); }
  return { ...narrowed, nodes: all, edges: [...narrowed.edges, ...edges] };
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

// ---- the grid of "All chains" ----
// Delta 2027-01-02 (T-0447, owner: "Rather than owner as, it should be the repo ... one box as repo and then spanning into all 10 chain",
// "let's make the stages ... more columnar"): one row for each chain, one box for each repo, one column for each stage.
export const GRID_STAGES = ['rewrite', 'plan', 'check', 'context', 'build', 'test', 'run', 'review', 'final', 'rework'];
export const GRID_HEADS = ['REPO', 'FIRST PROMPT', ...GRID_STAGES.map((s) => s.toUpperCase())];
const STAGE_AT = new Map(GRID_STAGES.map((s, i) => [s, i]));
// The graph as rows. detail: the answer's times per agentId (a view user may have none). repoOrder: the order of an earlier call, so a
// refresh moves nothing: a known repo keeps its place (also one that is out of view now), a new one goes below, no repo is always last.
// One pass over the nodes; the edges are not read and no node is written on.
// Delta 2027-01-02 (T-0447): later: { 'T-0447': 6 }, how many later messages name a ticket. A row has the key only when it has some.
export function chainRows(graph, detail = {}, { repoOrder = null, later = null } = {}) {
  const times = detail ?? {}; const chains = []; const repos = new Map(); let c = null;
  const begin = (id, ask) => {
    c = { id, repo: ask?.repo || null, prompt: String(ask?.label ?? '').trim() || 'no prompt found', ticket: ask?.ticket ?? null, lead: null, cells: GRID_STAGES.map(() => null),
      last: -1, extra: [], leads: [], leadOnly: false, ids: { prompt: ask ? [ask.id] : [] }, lone: !ask, newest: 0 };
    const n = ask?.ticket ? Number(later?.[ask.ticket]) || 0 : 0; if (n > 0) c.later = n;
    chains.push(c);
  };
  let i = -1;
  for (const n of graph?.nodes ?? []) {
    i += 1;
    if (n.kind === 'ask') { begin(n.id, n); continue; }
    if (!c) begin(`lone:${n.id}`, null);
    const agent = isAgentNode(n) && n.agentId; const at = agent ? STAGE_AT.get(n.loop?.role) : undefined;
    if (at === undefined) c.ids.prompt.push(n.id);
    if (n.kind === 'lead') c.leads.push({ n, i, started: Number(times[n.agentId]?.started) || 0 });
    if (!agent) continue;
    if (c.lone && !c.repo) c.repo = n.repo || null;
    const t = times[n.agentId]; c.newest = Math.max(c.newest, Number(t?.last) || 0);
    const a = { id: n.id, agentId: n.agentId, label: n.label, model: n.model, colour: n.colour, state: n.state, blocked: n.blocked };
    if (at === undefined) { if (n.kind === 'helper') c.extra.push(a); continue; }
    const cell = c.cells[at] ??= { stage: GRID_STAGES[at], n: 0, colour: null, running: false, blocked: false, mismatch: false, agents: [] };
    cell.agents.push({ a, i, started: Number(t?.started) || 0 });
    cell.running ||= n.state === 'active'; cell.blocked ||= Boolean(n.blocked); cell.mismatch ||= Boolean(n.mismatch);
  }
  for (const r of chains) {
    r.cells.forEach((cell, at) => {
      if (!cell) return;
      cell.agents = cell.agents.sort((p, q) => q.started - p.started || q.i - p.i).map((x) => x.a);
      cell.n = cell.agents.length; cell.colour = cell.agents[0].colour; r.last = at;
    });
    if (r.leads.length) { // the lead that runs, else the newest; the marks speak for all of them
      const runs = (x) => Number(x.n.state === 'active'); const [{ n }] = r.leads.sort((p, q) => runs(q) - runs(p) || q.started - p.started || q.i - p.i);
      r.lead = { id: n.id, agentId: n.agentId, name: n.label, running: n.state === 'active', blocked: r.leads.some((x) => Boolean(x.n.blocked)), more: r.leads.length - 1, ids: r.leads.map((x) => x.n.id) };
    }
    r.leadOnly = r.last === -1 && Boolean(r.lead);
    const k = r.repo; if (!repos.has(k)) repos.set(k, { name: k, label: k ?? 'no repo', rows: 0, newest: 0, chains: [] });
    const g = repos.get(k); g.rows += 1; g.newest = Math.max(g.newest, r.newest); g.chains.push(r);
    delete r.lone; delete r.newest; delete r.leads;
  }
  const known = new Set(repoOrder ?? []);
  const fresh = [...repos.values()].filter((g) => g.name !== null && !known.has(g.name)).sort((p, q) => q.newest - p.newest).map((g) => g.name);
  const order = [...known, ...fresh]; const shown = [...order, null].filter((k) => repos.has(k)).map((k) => repos.get(k));
  return { rows: shown.flatMap((g) => g.chains), repos: shown.map(({ chains: _, ...g }) => g), repoOrder: order };
}

// The grid's places, from the width of the stage. Wide: 12 columns, no sideways scroll. Narrow (a phone): the repo as a heading, the
// prompt, then only the stages that had an agent. nodes: each thing a person can press; places: the cells and prompts a search lit, in reading order
// (a lit lead or helper item lights its prompt too, and that is one place, not two).
export const GRID = { wide: 900, pad: 12, head: 32, row: 44, gap: 8, boxW: 30, boxH: 24, chipW: 84 };
const PX_13 = 7.2, PX_11 = 6.2;
// how wide a letter is, as a share of a plain small letter: an estimate on the safe side, so a text of wide letters ends in its column too
const charW = (c) => (c.codePointAt(0) > 0x2e7f ? 1.9 : /[WM@%]/.test(c) ? 1.75 : /[mw]/.test(c) ? 1.5 : /\p{Lu}/u.test(c) ? 1.3 : 1);
const textW = (s, ch) => Array.from(s).reduce((w, c) => w + charW(c), 0) * ch;
const cutAt = (s, px, ch) => {
  const x = String(s ?? ''); const most = Math.max(4, Math.floor(px / ch)); if (textW(x, 1) <= most) return x;
  let out = '', w = 0; for (const c of x) { w += charW(c); if (w > most - 3) break; out += c; }
  return `${out}...`;
};
const marksOf = (x) => `${x.running ? ', running' : ''}${x.blocked ? ', blocked' : ''}`;
// bump: the page's own step of the letter size (--fs-bump), so a cut text still fits its column.
export function layoutGrid(data, { w, matches = null, bump = 0 } = {}) {
  const px13 = PX_13 * (13 + bump) / 13, px11 = PX_11 * (11 + bump) / 11;
  const G = GRID; const wide = w >= G.wide; const lit = matches ? new Set(matches) : null;
  const heads = [], repos = [], rows = [], nodes = [], places = [];
  const put = (item) => { item.lit = Boolean(lit && item.ids.some((id) => lit.has(id))); nodes.push(item); if (item.lit && (item.kind === 'cell' || item.kind === 'prompt')) places.push(item.id); return item; };
  const pad = wide ? G.pad : G.gap; const wR = wide ? (w >= 1500 ? 96 : 84) : w - 2 * pad;
  const wP = wide ? Math.round(Math.min(330, Math.max(220, 0.17 * w))) : w - 2 * pad;
  const wS = wide ? Math.floor((w - 24 - wR - wP - 16) / GRID_STAGES.length) : G.chipW;
  const xP = wide ? pad + wR + G.gap : pad; const x0 = xP + wP + G.gap;
  const perLine = Math.max(1, Math.floor((w - 2 * pad) / (G.chipW + G.gap)));
  if (wide) [[pad, wR], [xP, wP], ...GRID_STAGES.map((_, i) => [x0 + i * wS, wS])].forEach(([x, hw], i) => heads.push({ text: GRID_HEADS[i], x, w: hw }));
  let y = wide ? pad + G.head : G.gap; let at = 0;
  const tail = (r, label) => `${r.ticket ?? 'no ticket'}, ${label}`;
  for (const g of data.repos) {
    const box = { name: g.name, label: cutAt(g.label, wide ? wR - 6 : wR - 60, px13), title: g.label, count: g.rows, x: pad, y: wide ? y + 3 : y, w: wR, h: wide ? g.rows * G.row - 6 : 28 };
    repos.push(box); if (!wide) y += box.h;
    for (let k = 0; k < g.rows; k += 1) {
      const r = data.rows[at]; at += 1; const top = y; const mid = y + G.row / 2; const base = { row: r.id, ticket: r.ticket, y, h: G.row };
      const more = r.extra.length ? `+ ${r.extra.length} helper${r.extra.length === 1 ? '' : 's'}` : '';
      const helps = { running: r.extra.some((a) => a.state === 'active'), blocked: r.extra.some((a) => Boolean(a.blocked)) }; const moreW = more ? Math.ceil(more.length * px11) + 8 + (helps.running ? 12 : 0) : 0;
      // Delta 2027-01-02 (T-0447): "+ 6 later" behind the ticket and the helpers. Wide: the ticket text comes first, then the full words, then "+6", and only then the
      // ticket text gives way. Narrow: always "+6", a target of its own left of the helpers.
      const n = r.later ?? 0, words = (t) => ({ label: t, w: Math.ceil(t.length * px11) + 8 }); const full = words(n > 99 ? '+ 99+ later' : `+ ${n} later`), brief = words(n > 99 ? '+99+' : `+${n}`);
      const taken = wide || !n ? 0 : 44 + G.gap, promptW = (wide || !more ? wP : wP - moreW - G.gap) - taken;
      const sub = r.ticket ?? 'no ticket'; const subW = (wide ? wP - 8 - moreW : wP - 8 - moreW - G.gap) - taken;
      const moreX = (t) => xP + 8 + Math.ceil(textW(t, px11)) + 4, laterX = (t) => (more ? moreX(t) + moreW : xP + 8 + Math.ceil(textW(t, px11))) + 6;
      let subText = cutAt(sub, subW, px11), mark = null;
      if (n && !wide) mark = { ...brief, w: 44, h: 44, x: pad + wP - moreW - (more ? G.gap : 0) - 44, short: true };
      else if (n) {
        const fits = (x) => laterX(subText) + x.w <= xP + wP - 4; const long = fits(full); if (!long && !fits(brief)) subText = cutAt(sub, subW - brief.w - 6, px11);
        mark = { ...(long ? full : brief), h: 20, x: laterX(subText), y: y + 22, short: !long };
      }
      const prompt = put({ ...base, id: `${r.id}|prompt`, kind: 'prompt', ids: r.ids.prompt, x: xP, w: promptW,
        label: cutAt(r.prompt, promptW - 12, px13), sub: subText, title: r.prompt, aria: `Open chain ${sub}: ${r.prompt}` });
      const cells = []; const row = { id: r.id, y: top, h: G.row, prompt, lead: null, extra: null, line: null, cells };
      if (more) {
        // wide: behind the ticket on the second line; narrow: a target of its own at the right end
        const place = wide ? { x: moreX(prompt.sub), y: y + 22, h: 20 } : { x: pad + wP - moreW };
        row.extra = put({ ...base, id: `${r.id}|extra`, kind: 'extra', ids: r.extra.map((a) => a.id), w: moreW, ...place, label: more, n: r.extra.length, agents: r.extra, ...helps,
          aria: `${r.extra.length} helper${r.extra.length === 1 ? '' : 's'}${marksOf(helps)}, ${tail(r, g.label)}` });
      }
      if (mark) { const said = `${n} later message${n === 1 ? '' : 's'} of yours`; row.later = put({ ...base, id: `${r.id}|later`, kind: 'later', ids: r.ids.prompt, n, ...mark, title: said, aria: `${said}, ${tail(r, g.label)}` }); }
      if (r.leadOnly) {
        if (!wide) y += G.row;
        const lw = wide ? GRID_STAGES.length * wS : wP; const { running, blocked, more: rest } = r.lead; const plus = rest ? ` + ${rest}` : '';
        row.lead = put({ ...base, y, id: `${r.id}|lead`, kind: 'lead', ids: r.lead.ids, x: wide ? x0 : pad, w: Math.min(lw, 420), label: cutAt(r.lead.name || 'lead', Math.min(lw, 420) - 32 - textW(plus, px13), px13) + plus,
          title: r.lead.name || 'lead', running, blocked, agentId: r.lead.agentId ?? r.lead.id, aria: `Lead ${r.lead.name || ''}${marksOf(r.lead)}${rest ? `, ${rest} more lead${rest === 1 ? '' : 's'}` : ''}, ${tail(r, g.label)}` });
      }
      if (wide && !r.leadOnly && r.last >= 0) row.line = { x1: x0, x2: x0 + r.last * wS + wS / 2 + G.boxW / 2, y: mid };
      let chip = 0; if (!wide && r.last >= 0) y += G.row;
      r.cells.forEach((c, i) => {
        if (!c) return;
        const place = wide ? { x: x0 + i * wS, w: wS } : { x: pad + (chip % perLine) * (G.chipW + G.gap), y: y + Math.floor(chip / perLine) * (G.row + G.gap), w: G.chipW };
        chip += 1; const stage = c.stage.toUpperCase(); const marks = `${marksOf(c)}${c.mismatch ? ', wrong model' : ''}`;
        cells.push(put({ ...base, id: `${r.id}|${c.stage}`, kind: 'cell', ids: c.agents.map((a) => a.id), ...place, stage: c.stage, n: c.n, label: c.n > 99 ? '99+' : String(c.n),
          title: c.n > 99 ? String(c.n) : '', colour: c.colour, running: c.running, blocked: c.blocked, mismatch: c.mismatch, agents: c.agents, aria: `${stage}, ${c.n} agent${c.n === 1 ? '' : 's'}${marks}, ${tail(r, g.label)}` }));
      });
      if (wide) y += G.row;
      else { if (chip) y += Math.ceil(chip / perLine) * (G.row + G.gap) - G.gap; else y += G.row; y += G.gap; row.h = y - top - G.gap; }
      rows.push(row);
    }
  }
  return { grid: true, mode: wide ? 'wide' : 'narrow', width: w, height: y + (wide ? G.pad : 0), heads, repos, rows, nodes, places };
}

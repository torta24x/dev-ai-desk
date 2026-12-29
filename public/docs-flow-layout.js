// Δ 2026-12-24 (T-0241): where each part of a chain level stands as a UML activity diagram: a lane for each model, one column for each stage,
// loops back in a channel above and below the lanes. Pure: the flow model of /api/docs/flows in, boxes and lines (px) out.
// Models, efforts, edges, guards and numbers come from the model; only the place of a role is known here.
const STEP_H = 48, MARK_H = 62, PAD = 16, CHANNEL = 40, NOTE_H = 22, CHAR = 5.9, GLYPH = 14;
const COLUMN = { rewrite: 1, plan: 2, check: 3, context: 3, build: 6, test: 6, run: 8, review: 10, rework: 10, final: 11 };
const LAST = 13; const NARROW = { 0: 24, 4: 32, 5: 12, 7: 12, 9: 32, 12: 32, 13: 24 }; // start, decision, fork, join, decision, decision, end
// a role that must stand under these when they share its lane (review and rework: the line into rework passes the column of final)
const UNDER = { context: ['check'], test: ['build'], rework: ['review', 'final'] };
const DECIDES = { check: 4, run: 9, final: 12 };
export const stepName = (s) => (s.variant ? `${s.role} ${s.variant}` : s.role);

export const levelOf = (model, flow) => model?.levels?.find((l) => l.flow === flow) ?? null;
export const inForceOf = (model, inForce = model?.inForce) => (inForce?.found ? levelOf(model, inForce.flow) : null);
export const stepsOf = (model, level) => (level?.steps?.length ? level.steps : levelOf(model, level?.sameAs)?.steps ?? []);
// The steps of a level whose model or effort is another than in the level in force: [{ role, variant, model, effort, was: { model, effort } }].
// A step that could not be read on one side is not a difference: nothing is known about it.
export function diffOf(level, inForceLevel) {
  if (!level || !inForceLevel) return [];
  const was = new Map(inForceLevel.steps.map((s) => [stepName(s), s]));
  return level.steps.flatMap((s) => {
    const o = was.get(stepName(s)); if (!o || s.model == null || o.model == null) return [];
    return s.model === o.model && (s.effort ?? null) === (o.effort ?? null) ? [] : [{ role: s.role, variant: s.variant ?? null, model: s.model, effort: s.effort ?? null, was: { model: o.model, effort: o.effort ?? null } }];
  });
}
export const wasWord = (s, was) => (s.model !== was.model ? was.model : was.effort ?? 'no effort');
export function noteText(n) {
  const known = n.value != null;
  if (n.what === 'round stop') return known ? `round ${n.value} without ${n.at === 'final' ? 'clear' : 'ready'}: to the owner` : 'round stop: could not be read';
  if (n.what === 'confidence floor') return known ? `ready needs confidence ${n.value} or more` : 'confidence floor: could not be read';
  return `${n.what}: ${known ? n.value : 'could not be read'}`;
}

export function layoutFlow(model, flow, { w = 1318 } = {}) {
  const none = { w: 0, h: 0, flow, boxes: [], arrows: [], unplaced: [], unrouted: [] };
  const level = levelOf(model, flow), read = stepsOf(model, level); if (!read.length) return none;
  const now = inForceOf(model); const differ = new Map(diffOf({ steps: read }, now && { steps: stepsOf(model, now) }).map((d) => [stepName(d), d.was]));
  const edges = model.edges ?? [];
  const steps = read.filter((s) => s.role in COLUMN);
  // a role the order names and the table does not hold is a step that could not be read, not a hole
  for (const r of new Set(edges.flatMap((e) => [e.from, e.to]))) if (r in COLUMN && !steps.some((s) => s.role === r)) steps.push({ role: r, variant: null, model: null, effort: null, unread: 'not in the table', src: null });

  /* columns */
  const big = w >= 1500, gap = big ? 28 : 18, head = big ? 88 : 80;
  const narrow = Object.values(NARROW).reduce((a, b) => a + b, 0), wide = LAST + 1 - Object.keys(NARROW).length;
  const stepW = Math.max(112, Math.min(148, Math.floor((w - head - narrow - LAST * gap) / wide)));
  const col = []; for (let i = 0, x = head; i <= LAST; i++) { const cw = NARROW[i] ?? stepW; col.push({ x, w: cw, mid: x + cw / 2, end: x + cw }); x += cw + gap; }
  const W = col[LAST].end; const inGap = (i, share) => col[i].end + gap * share; // a place in the gap after column i

  /* lanes: one for each model in order of first use, the unread ones last */
  const lanes = [...new Set(steps.map((s) => s.model ?? null))].sort((a, b) => (a === null) - (b === null)).map((m) => ({ model: m, steps: steps.filter((s) => (s.model ?? null) === m) }));
  const boxes = [], at = new Map(); const put = (b) => { boxes.push(b); at.set(b.id, b); return b; };
  put({ id: 'channel top', type: 'channel', x: 0, y: 0, w: W, h: CHANNEL });
  let y = CHANNEL;
  for (const lane of lanes) {
    const rows = [];
    for (const s of [...lane.steps].sort((a, b) => (UNDER[a.role] ? 1 : 0) - (UNDER[b.role] ? 1 : 0))) {
      const here = (r) => (rows[r] ?? []).some((o) => COLUMN[o.role] === COLUMN[s.role] || UNDER[s.role]?.includes(o.role));
      let r = 0; while (here(r)) r++; (rows[r] ??= []).push(s);
    }
    const box = put({ id: `lane ${lane.model ?? '?'}`, type: 'lane', model: lane.model, x: 0, y, w: W, h: 0, head }); let ry = y + PAD;
    for (const row of rows) {
      const rh = row.some((s) => differ.has(stepName(s))) ? MARK_H : STEP_H;
      for (const s of row) {
        const was = differ.get(stepName(s)) ?? null, h = was ? MARK_H : STEP_H, c = col[COLUMN[s.role]];
        put({ id: stepName(s), type: 'step', role: s.role, variant: s.variant ?? null, model: s.model ?? null, effort: s.effort ?? null, unread: s.model == null ? s.unread ?? 'could not be read' : null, src: s.src ?? null, differ: was, x: c.x, y: ry + (rh - h) / 2, w: c.w, h, top: ry });
      }
      ry += rh + PAD;
    }
    box.h = ry - y; y = ry;
  }
  const low = y; put({ id: 'channel bottom', type: 'channel', x: 0, y: low, w: W, h: CHANNEL });
  const midY = (b) => b.y + b.h / 2, right = (b) => b.x + b.w, midX = (b) => b.x + b.w / 2, bottom = (b) => b.y + b.h;
  const step = (role, last) => { const all = steps.filter((s) => s.role === role); return all.length ? at.get(stepName(last ? all.at(-1) : all[0])) : null; };
  const node = (id, type, i, beside, extra) => beside && put({ id, type, x: col[i].x, y: midY(beside) - col[i].w / 2, w: col[i].w, h: col[i].w, top: beside.top, ...extra });
  node('start', 'start', 0, step('rewrite'));
  for (const [role, i] of Object.entries(DECIDES)) node(`decision ${role}`, 'decision', i, step(role), { role });
  node('end', 'end', 13, step('final'));
  const pair = [step('build'), step('test')].filter(Boolean);
  if (pair.length) { const top = Math.min(...pair.map((b) => b.y)), h = Math.max(...pair.map(bottom)) - top; for (const [id, i] of [['fork', 5], ['join', 7]]) put({ id, type: id, x: col[i].x, y: top, w: col[i].w, h }); }

  /* lines */
  const arrows = [], unrouted = [];
  const line = (from, to, points, edge, label = null, labelAt = null) => arrows.push({ from: from.id, to: to.id, edge, kind: edge.kind ?? 'forward', loop: Boolean(edge.loop), n: 1, points: points.filter((p, i) => !i || p[0] !== points[i - 1][0] || p[1] !== points[i - 1][1]), guard: edge.guard ?? null, label, labelAt: label ? labelAt : null, src: edge.src ?? null, said: edge.said ?? null });
  const inside = (y0, b) => y0 >= b.y + 6 && y0 <= bottom(b) - 6;
  // from the right side of a to the left side of b, with one bend in the gap; toY: the port on b
  const across = (a, b, x, toY = midY(b), fromY = midY(a)) => (fromY === toY ? [[right(a), fromY], [b.x, toY]] : [[right(a), fromY], [x, fromY], [x, toY], [b.x, toY]]);
  const guardOf = (e) => (e.guard ? `[${e.guard}]` : null), wide1 = (s, loop) => s.length * CHAR + (loop ? GLYPH : 0);
  // a guard beside a decision stands in the free strip above its row; left of the decision when a bar passes there
  const beside = (d, text) => { const x = midX(d) + 6, f = at.get('fork'); const hit = f && x < right(f) && x + wide1(text) > f.x && f.y < d.top - 2 && bottom(f) > d.top - PAD; return [hit ? midX(d) - 8 - wide1(text) : x, d.top - 4]; };
  const alone = (b, dir) => !boxes.some((o) => o.type === 'step' && o.x === b.x && o !== b && (dir < 0 ? o.y < b.y : o.y > b.y));
  const decided = (role) => at.get(`decision ${role}`); const plans = steps.filter((s) => s.role === 'plan').map((s) => at.get(stepName(s))); const again = plans.at(-1);
  const top = (n) => 16 + 18 * n, foot = (n) => low + 8 + 24 * n;
  const own = (from, to) => ({ from, to, kind: 'forward' }); // a line inside one stage: step to its decision, bar to step
  for (const role of Object.keys(DECIDES)) if (decided(role)) line(step(role), decided(role), [[right(step(role)), midY(step(role))], [decided(role).x, midY(decided(role))]], own(role, `decision ${role}`));
  for (const b of pair) line(at.get('fork'), b, [[right(at.get('fork')), midY(b)], [b.x, midY(b)]], own('fork', b.role));

  const ROUTES = {
    'start>rewrite': (e) => line(at.get('start'), step('rewrite'), across(at.get('start'), step('rewrite'), inGap(0, 0.5)), e),
    'rewrite>plan': (e) => line(step('rewrite'), plans[0], across(step('rewrite'), plans[0], inGap(1, 0.4)), e),
    'plan>check': (e) => { const c = step('check'); const bent = plans.filter((p) => midY(p) !== midY(c)).sort((a, b) => Math.abs(midY(a) - midY(c)) - Math.abs(midY(b) - midY(c)));
      for (const p of plans) { const k = bent.indexOf(p); line(p, c, across(p, c, inGap(2, 0.5 + 0.25 * k), midY(c) + (k < 0 ? 0 : Math.sign(midY(p) - midY(c)) * (8 + 6 * k))), e); } },
    'check>plan': (e) => { const d = decided('check'), x = midX(d) + 3, t = guardOf(e), start = [[x, d.y + 3], [x, top(0)]];
      if (alone(again, -1)) line(d, again, [...start, [midX(again), top(0)], [midX(again), again.y]], e, t, [step('check').x, top(0) - 4]);
      else { const g = inGap(1, 0.75), py = midY(again) - 12; line(d, again, [...start, [g, top(0)], [g, py], [again.x, py]], e, t, [step('check').x, top(0) - 4]); } },
    'check>context': (e) => { const d = decided('check'), c = step('context'), x = midX(d) - 3, g = inGap(3, 0.5), t = guardOf(e);
      line(d, c, [[x, d.y + 3], [x, top(1)], [g, top(1)], [g, midY(c)], [right(c), midY(c)]], e, t, [g - 6 - wide1(t ?? '', e.loop), top(1) - 4]); },
    'context>plan': (e) => { const c = step('context'), same = midY(c) === midY(again), py = midY(again) + (midY(c) >= midY(again) ? 12 : -12), g = inGap(2, 0.25), cy = midY(c) + 6;
      line(c, again, same ? [[c.x, py], [right(again), py]] : [[c.x, cy], [g, cy], [g, py], [right(again), py]], e); },
    'check>build': (e) => { const d = decided('check'), f = at.get('fork'), t = guardOf(e); if (arrows.some((a) => a.from === d.id && a.to === 'fork')) return; // one line for both: the bar splits it
      line(d, f, across(d, f, inGap(4, 0.4), inside(midY(d), f) ? midY(d) : midY(f)), { ...e, to: 'fork' }, t, t && beside(d, t)); },
    'build>run': (e) => { const b = step(e.from), j = at.get('join'), r = step('run'); line(b, j, [[right(b), midY(b)], [j.x, midY(b)]], { ...e, to: 'join' });
      if (!arrows.some((a) => a.from === 'join')) { const y0 = inside(midY(r), j) ? midY(r) : midY(j); line(j, r, across(j, r, inGap(7, 0.5), midY(r), y0), { ...e, from: 'join' }); } },
    'run>plan': (e) => { const d = decided('run'), x = midX(d), start = [[x, bottom(d)], [x, foot(1)]], t = guardOf(e), lab = [col[6].x, foot(1) - 4];
      if (alone(again, 1)) line(d, again, [...start, [midX(again), foot(1)], [midX(again), bottom(again)]], e, t, lab);
      else { const g = inGap(1, 0.75), py = midY(again) + 12; line(d, again, [...start, [g, foot(1)], [g, py], [again.x, py]], e, t, lab); } },
    'run>review': (e) => { const d = decided('run'), r = step('review'), t = guardOf(e); line(d, r, across(d, r, inGap(9, 0.35)), e, t, t && beside(d, t)); },
    // over the place where the arrow from the fix came in, so the eye goes on; the label stands beside its start
    'run>final': (e) => { const d = decided('run'), f = step('final'); const t = `${guardOf(e) ?? ''}${e.after ? ` after ${e.after}` : ''}${e.said ? `, line ${e.said.line}` : ''}`.trim();
      line(d, f, [[midX(d), d.y], [midX(d), top(0)], [midX(f), top(0)], [midX(f), f.y]], e, t || null, [midX(d) + 8, top(0) - 4]); },
    'review>final': (e) => line(step('review'), step('final'), across(step('review'), step('final'), inGap(10, 0.4)), e),
    'final>rework': (e) => { const d = decided('final'), r = step('rework'), down = midY(r) > midY(d); line(d, r, [[midX(d), down ? bottom(d) : d.y], [midX(d), midY(r)], [right(r), midY(r)]], e, guardOf(e), [col[11].x - 6, midY(r) - 4]); },
    'rework>run': (e) => { const r = step('rework'), n = step('run'), g = inGap(9, 0.75), end = [[midX(n), foot(0)], [midX(n), bottom(n)]];
      line(r, n, alone(r, 1) ? [[midX(r), bottom(r)], [midX(r), foot(0)], ...end] : [[r.x, midY(r) + 6], [g, midY(r) + 6], [g, foot(0)], ...end], e); },
    'final>end': (e) => { const d = decided('final'), t = guardOf(e); line(d, at.get('end'), [[right(d), midY(d)], [at.get('end').x, midY(d)]], e, t, t && beside(d, t)); },
  };
  ROUTES['check>test'] = ROUTES['check>build']; ROUTES['test>run'] = ROUTES['build>run'];
  const place = (r) => (r === 'start' ? 0 : r === 'end' ? LAST : COLUMN[r]);
  for (const e of edges) { const route = ROUTES[`${e.from}>${e.to}`]; if (route) route({ ...e, loop: e.kind === 'back' || place(e.to) < place(e.from) }); else unrouted.push(`${e.from} to ${e.to}`); }

  /* notes: UML notes under the lanes, tied to their decision */
  const ny = low + CHANNEL + 10; const notes = model.notes ?? [];
  for (const role of Object.keys(DECIDES)) {
    const d = decided(role), mine = notes.filter((n) => n.at === role); if (!d || !mine.length) continue;
    const size = mine.map((n) => Math.ceil(noteText(n).length * CHAR) + 24); const x0 = Math.min(midX(d) + 1 - (mine.length > 1 ? size[0] : 24), W - size.reduce((a, b) => a + b + 4, -4));
    mine.reduce((x, n, i) => { const tie = Math.max(x + 2, Math.min(x + size[i] - 8, midX(d) + (i ? 7 : mine.length > 1 ? -7 : 7)));
      put({ id: `note ${role} ${n.what}`, type: 'note', at: role, what: n.what, unread: n.value == null, text: noteText(n), said: n.said ?? null, x, y: ny, w: size[i], h: NOTE_H, tie: [[tie, midY(d) + d.h / 2 - Math.abs(tie - midX(d))], [tie, ny]] }); return x + size[i] + 4; }, x0);
  }
  return { w: W, h: notes.length ? ny + NOTE_H + 2 : low + CHANNEL, flow, boxes, arrows, unplaced: [...new Set(read.filter((s) => !(s.role in COLUMN)).map(stepName))], unrouted };
}

/* ---- the simple picture of all levels ----
   Delta 2026-12-29 (T-0330): Owner 12-29 "I think documentation needs an update. So we have the advanced L1, L2, L3 versions of things that is not
   reflected anywhere. I need it to be like a graph format. Like how we have created a deployment graph, the similar way it has to be there with slight
   level of animation. Think it from a customer user perspective, it is very difficult."
   levelFacts counts what the read table says; layoutLevels gives each role its place. The place comes from the role alone, so no level moves a box. */
const PLACE = { start: [0, 0], rewrite: [1, 0], plan: [2, 0], check: [3, 0], context: [3, 1], build: [4, 0], test: [4, 1], run: [5, 0], review: [6, 0], final: [7, 0], rework: [7, 1], end: [8, 0] }; // [column, row]
const ORDER = ['rewrite', 'plan', 'check', 'context', 'build', 'test', 'run', 'review', 'final', 'rework'];
const AGAIN = 'r2+', placed = (role) => Object.hasOwn(PLACE, role);
export const isLater = (s) => s.role === 'plan' && Boolean(s.variant) && s.variant !== 'r1'; // the plan of a later round
const settable = (model) => (model?.levels ?? []).filter((l) => !l.retired);
// Back = to an earlier step, or into and out of the fix. after = taken only when the step before came from a named one.
export const arrowKind = (e) => (e.after ? 'after' : e.kind === 'back' || e.kind === 'rework' || (placed(e.from) && placed(e.to) && PLACE[e.to][0] < PLACE[e.from][0]) ? 'back' : 'forward');

// Each step that any level holds or an arrow names, in the order of the work; roles without a place come last.
export function stepsOfAll(model) {
  const seen = new Map(), read = settable(model).flatMap((l) => l.steps ?? []);
  const add = (role, variant) => { const s = { role, variant: variant ?? null }; if (!seen.has(stepName(s))) seen.set(stepName(s), { id: stepName(s), ...s }); };
  for (const s of read) add(s.role, s.variant);
  for (const r of new Set((model?.edges ?? []).flatMap((e) => [e.from, e.to]))) {
    if (r === 'start' || r === 'end' || read.some((s) => s.role === r)) continue;
    if (r === 'plan' && !read.length) { add(r, 'r1'); add(r, AGAIN); } else add(r); // without a table nobody can say that there is no later round
  }
  const rank = (s) => { const i = ORDER.indexOf(s.role); return (i < 0 ? ORDER.length : i) * 2 + (isLater(s) ? 1 : 0); };
  return [...seen.values()].sort((a, b) => rank(a) - rank(b));
}

export function levelFacts(model, inForce = model?.inForce) {
  const all = stepsOfAll(model), now = inForceOf(model, inForce); let before = null;
  const levels = settable(model).map((l) => {
    const read = new Map((l.steps ?? []).map((s) => [stepName(s), s])), count = {};
    const steps = all.map(({ id, role, variant }) => {
      const s = read.get(id), known = s?.model != null, was = before?.get(id); if (known) count[s.model] = (count[s.model] ?? 0) + 1;
      return { id, role, variant, model: s?.model ?? null, effort: s?.effort ?? null, unread: known ? null : s?.unread ?? 'not in the table', src: s?.src ?? null, changed: Boolean(known && was?.model != null && (was.model !== s.model || was.effort !== (s.effort ?? null))) };
    });
    before = new Map(steps.map((s) => [s.id, s])); return { flow: l.flow, label: l.label ?? l.flow, inUse: l === now, steps, count };
  });
  const models = [...new Set(levels.flatMap((l) => l.steps.map((s) => s.model)).filter((m) => m != null))];
  const last = levels.at(-1)?.count ?? {}, top = models.filter((m) => last[m]).sort((a, b) => last[b] - last[a])[0] ?? null;
  const of = levels.map((l) => l.count[top] ?? 0); // a level with nothing read is no smaller number, so nothing is said of a rise
  const rising = top !== null && levels.every((l) => l.steps.some((s) => s.model != null)) && of.every((n, i) => !i || n >= of[i - 1]) && of.at(-1) > of[0];
  return { total: all.length, models, top, rising, levels };
}

// Three forms by the width of the stage: wide, compact (the effort stands on a line of its own) and, under 1270 px, a list.
const FORMS = { wide: { bw: 180, bh: 84, gap: 24, pad: 28 }, compact: { bw: 132, bh: 76, gap: 20, pad: 16 } };
const TITLE = 56, OVER = 34, ROW_GAP = 60, BELOW = 40;
export function layoutLevels(model, { w = 1868 } = {}) {
  const all = stepsOfAll(model), extra = new Set(all.filter((s) => s.role === 'plan').slice(2)); // there is room for two plans
  const steps = all.filter((s) => placed(s.role) && !extra.has(s)), edges = model?.edges ?? [], form = w >= 1720 ? 'wide' : 'compact';
  const { bw, bh, gap, pad } = FORMS[form], mode = w < 1270 ? 'list' : 'graph', of = (n) => Math.round(n * bw / 180); // of: a distance along a box
  const y0 = TITLE + OVER, low = y0 + bh + ROW_GAP + bh, W = pad * 2 + 8 * (bw + gap) + bw, H = low + BELOW + pad;
  const box = (id, role, more) => { const again = isLater({ role, ...more }), [c, r] = again && steps.some((s) => s.role === 'plan' && !isLater(s)) ? [PLACE.plan[0], 1] : PLACE[role];
    return { id, type: 'step', role, variant: null, at: null, x: pad + c * (bw + gap), y: y0 + r * (bh + ROW_GAP), w: bw, h: bh, row: r, i: r === 0 || role === 'test' ? c : null, ...more }; };
  const cap = (at) => ({ ...box(at, at, { type: 'cap', at }), role: null });
  const boxes = [cap('start'), ...steps.map((s) => box(s.id, s.role, { variant: s.variant })), cap('end')];
  const unplaced = all.filter((s) => !steps.includes(s)).map((s) => s.id), none = { mode, form, w: W, h: H, boxes, arrows: [], unplaced, unrouted: [] };
  const node = (role) => boxes.find((b) => (b.at ?? b.role) === role), plans = boxes.filter((b) => b.role === 'plan'), first = plans[0], again = plans.at(-1);
  const midX = (b) => b.x + b.w / 2, midY = (b) => b.y + b.h / 2, right = (b) => b.x + b.w, bottom = (b) => b.y + b.h, inGap = (b) => right(b) + gap / 2; // the middle of the gap behind b
  const S = node('start'), E = node('end'), way = `M${midX(S)} ${midY(S)}L${midX(E)} ${midY(E)}`, at = { ...none, first: { cx: W / 2, cy: H / 2 }, way };
  if (mode === 'list') return at;

  const mid = y0 + bh + 30, under = low + 20, over = y0 - 22, arrows = [], unrouted = [];
  const line = (e, points, labelAt = null) => arrows.push({ from: e.from, to: e.to, kind: arrowKind(e), guard: e.guard ?? null, after: e.after ?? null, points, labelAt, said: e.said ?? null });
  const straight = (e) => line(e, [[right(node(e.from)), midY(node(e.from))], [node(e.to).x, midY(node(e.to))]]);
  const upInto = (e, a, b) => line(e, [[right(a), midY(a)], [inGap(a), midY(a)], [inGap(a), midY(b) + 14], [b.x, midY(b) + 14]]);
  const ROUTES = {
    'plan>check': (e) => { const c = node('check'); line(e, [[right(first), midY(first)], [c.x, midY(c)]]); if (again !== first) { const y = midY(again) - 10; line(e, [[right(again), y], [inGap(again), y], [inGap(again), midY(c) + 14], [c.x, midY(c) + 14]]); } },
    'check>test': (e) => { const c = node('check'), t = node('test'); line(e, [[inGap(c), midY(c)], [inGap(c), midY(t)], [t.x, midY(t)]]); },
    'test>run': (e) => upInto(e, node('test'), node('run')),
    'check>plan': (e) => { const c = node('check'), x = c.x + of(40), to = midX(again); line(e, [[x, bottom(c)], [x, mid], [to, mid], [to, again.row ? again.y : bottom(again)]], { x: inGap(again) - 6, y: mid - 6, anchor: 'end' }); },
    'check>context': (e) => { const c = node('check'), x = c.x + of(128); line(e, [[x, bottom(c)], [x, node('context').y]], { x: x - 6, y: mid + 18, anchor: 'end' }); },
    'context>plan': (e) => { const c = node('context'), y = midY(c) + 10; line(e, again.row ? [[c.x, y], [right(again), y]] : [[c.x, y], [again.x + of(150), y], [again.x + of(150), bottom(again)]]); },
    'run>plan': (e) => { const r = node('run'), x = r.x + of(60), to = again.x + of(28); line(e, [[x, bottom(r)], [x, under], [to, under], [to, bottom(again)]], { x: (x + to) / 2, y: under - 5, anchor: 'middle' }); },
    'final>rework': (e) => { const f = node('final'), x = midX(f); line(e, [[x, bottom(f)], [x, node('rework').y]], { x: x + 6, y: mid + 4, anchor: 'start' }); },
    'rework>run': (e) => { const r = node('rework'), n = node('run'), x = n.x + of(100); line(e, [[r.x, midY(r)], [x, midY(r)], [x, bottom(n)]]); },
    'run>final': (e) => { const r = node('run'), f = node('final'), x = r.x + of(100), to = midX(f); line(e, [[x, r.y], [x, over], [to, over], [to, f.y]], { x: x - 8, y: r.y - 7, anchor: 'end' }); },
  };
  for (const [a, b] of [['start', 'rewrite'], ['rewrite', 'plan'], ['check', 'build'], ['build', 'run'], ['run', 'review'], ['review', 'final'], ['final', 'end']]) ROUTES[`${a}>${b}`] = a === 'rewrite' ? (e) => line(e, [[right(node(a)), midY(node(a))], [first.x, midY(first)]]) : straight;
  for (const e of edges) { const route = Object.hasOwn(ROUTES, `${e.from}>${e.to}`) && ROUTES[`${e.from}>${e.to}`]; if (route) route(e); else unrouted.push(`${e.from} to ${e.to}`); }
  return { ...at, arrows, unrouted };
}

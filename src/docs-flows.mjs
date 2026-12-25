// Δ 2026-12-24 (T-0241): the chain flows for the Docs tab: the texts of the skill, the guard script and the rules file in, one flow model out.
// It opens no file and types no model, effort or number: what the texts do not hold is said (unread), never filled in. The order and the loops
// stand in prose only, so they come from CHAIN_EDGES (src/flow-chain.mjs) and the page names that list beside the lines that say it.
// readFlows({ skill, guard, rules, flows, setFlows, labels, stageModels, effortOf, edges, kindOf, inForce, at }); skill, guard, rules =
// { text, id, name } or null (no source); { text: null } = there, but not readable. inForce = the word of the level in force, when the caller has it: then only
// the lines that name another level are findings; without it each line that names a level "in force" is one, with wordFile null.

const NAMES = { skill: 'SKILL.md', guard: 'guard script', rules: 'rules file' };
const NOT_DRAWN = ['exceptions for single tickets', 'a level marked as a reading in the skill text'];
const NOT_COMPARED = ["the guard's own model tables", 'the model line of the agent files'];
const CELL = /^([a-z][a-z0-9.-]{1,20})(?:, (?:effort ([a-z]+)|no effort))?$/;
const ROLE = /^([a-z][a-z-]*)(?:\s+T-\S+)?(?:\s+(r\d+\+?|rk))?$/i;
const IN_FORCE = /\b(medium|advanced(?:\s+l(?:evel\s*)?[123]|[23])?|fable)\b[^.\n]{0,40}\bin force\b/gi;
const DAY = /\b[01]\d-[0-3]\d\b/;
const NEED = /^[ \t]*need\s*=\s*(\{[^{}]*\})\s*\.get\(\s*role\s*,\s*(\[[^\]]*\])\s*\)/m;

const linesOf = (text) => text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n');
// The lines after the frontmatter; the lines before stand as empty ones, so that a line keeps its number.
function bodyOf(lines) {
  const end = lines[0]?.trim() === '---' ? lines.findIndex((l, i) => i > 0 && l.trim() === '---') : -1;
  return lines.map((l, i) => (i <= end ? '' : l));
}
const cellsOf = (line) => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
const effortWords = (model, effort) => (effort ? `${model}, effort ${effort}` : model);

function readTable(body, flows) {
  let fence = false;
  const at = body.findIndex((l, i) => {
    if (/^\s*(```|~~~)/.test(l)) fence = !fence;
    return !fence && /^\s*\|/.test(l) && /^role/i.test(cellsOf(l)[0]) && /^[\s|:-]*-[\s|:-]*$/.test(body[i + 1] ?? '');
  });
  if (at < 0) return null;
  const cols = cellsOf(body[at]).map((c) => {
    const bare = c.toLowerCase(), inside = [...bare.matchAll(/\(([^)]*)\)/g)].flatMap((m) => m[1].split(/[^a-z0-9]+/));
    return flows.includes(bare) ? bare : inside.find((w) => flows.includes(w)) ?? null;
  });
  const rows = [], bad = [];
  for (let i = at + 2; /^\s*\|/.test(body[i] ?? ''); i++) {
    const cells = cellsOf(body[i]);
    for (const part of cells[0].replace(/\s*\([^)]*\)\s*$/, '').split('/')) {
      const m = ROLE.exec(part.trim()); const variant = m?.[2] && m[2].toLowerCase() !== 'rk' ? m[2].toLowerCase() : null; const role = m?.[1].toLowerCase();
      if (!m) bad.push({ line: i + 1, why: 'role not recognised' });
      else if (rows.some((r) => r.role === role && r.variant === variant)) bad.push({ line: i + 1, why: 'role stands twice' });
      else rows.push({ role, variant, cells, line: i + 1 });
    }
  }
  return { cols, rows, bad };
}

const stepOf = (row, col) => {
  const m = CELL.exec(row.cells[col] ?? '');
  return { role: row.role, variant: row.variant, model: m ? m[1] : null, effort: m?.[2] ?? null, ...(m ? {} : { unread: 'cell not recognised' }), src: { key: 'skill', line: row.line } };
};

// First the word in backticks beside an arrow or "back to", else the plain word in front of an arrow, in the same sentence: "Any red -> ...".
// A word behind the arrow ("`rework` -> ... without clear") says something of another step.
// Δ 2026-12-25 (T-0252): then "Loop until `ready`", and for one step only a line that names it: "Final ..., after every module is green".
function saidAt(body, word, to) {
  const plain = new RegExp(`(?<![\\w-])${word}(?![\\w-])[^.\\n]*?->`, 'i');
  let i = body.findIndex((l) => l.includes(`\`${word}\``) && /->|back to/i.test(l));
  if (i < 0) i = body.findIndex((l) => plain.test(l));
  if (i < 0) i = body.findIndex((l) => l.toLowerCase().includes(`loop until \`${word}\``));
  const after = new RegExp(`(?<![\\w-])${to}(?![\\w-]).*\\bafter\\b[^.\\n]*\\bis ${word}(?![\\w-])`, 'i');
  if (i < 0) i = body.findIndex((l) => after.test(l));
  return i < 0 ? null : { key: 'skill', line: i + 1 };
}

function readNotes(body) {
  const find = (re, ok = () => true) => { for (const [i, l] of body.entries()) { const m = re.exec(l); if (m && ok(l)) return { value: Number(m[1]), said: { key: 'skill', line: i + 1 } }; } return { value: null, said: null, unread: 'no line found' }; };
  const stop = /\bround (\d+) without/i, clear = (l) => /\bclear\b/i.test(l);
  return [{ at: 'check', what: 'round stop', ...find(stop, (l) => !clear(l)) }, { at: 'check', what: 'confidence floor', ...find(/\bconfidence (\d+) or more/i) }, { at: 'final', what: 'round stop', ...find(stop, clear) }];
}

const words = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string' && /^[a-z][a-z-]{0,30}$/.test(x)); // names of steps only: nothing else of the script is shown
function readOrder(text) {
  const m = NEED.exec(text); if (!m) return null;
  try {
    const need = JSON.parse(m[1]), other = JSON.parse(m[2]);
    if (!words(other) || !words(Object.keys(need)) || !Object.values(need).every(words)) return null;
    return { read: true, src: { key: 'guard', line: text.slice(0, m.index).split('\n').length }, rules: Object.entries(need).map(([role, needs]) => ({ role, needs })), other };
  } catch { return null; }
}

// What always stands before each step: the steps on every way from the start. Steps that leave one step with one guard run side by side (a fork),
// so where they meet again both are done.
function alwaysBefore(edges) {
  const all = [...new Set(edges.flatMap((e) => [e.from, e.to]))], into = (n) => edges.filter((e) => e.to === n);
  const forkOf = (n) => { const e = into(n).find((x) => x.guard && edges.some((y) => y !== x && y.from === x.from && y.guard === x.guard)); return e ? `${e.from}>${e.guard}` : null; };
  const before = new Map(all.map((n) => [n, new Set(into(n).length ? all : [])]));
  for (let moved = true; moved;) {
    moved = false;
    for (const n of all) {
      const ways = new Map();
      for (const e of into(n)) { const k = forkOf(e.from) ?? e.from; ways.set(k, new Set([...(ways.get(k) ?? []), ...before.get(e.from), e.from])); }
      if (!ways.size) continue;
      const [first, ...rest] = ways.values(); const next = new Set([...first].filter((x) => rest.every((w) => w.has(x))));
      if (next.size !== before.get(n).size) { before.set(n, next); moved = true; }
    }
  }
  return before;
}
function orderFindings(order, edges) {
  const before = alwaysBefore(edges), named = new Set(order.rules.map((r) => r.role));
  const rules = [...order.rules, ...[...before.keys()].filter((r) => !named.has(r) && r !== 'start' && r !== 'end').map((role) => ({ role, needs: order.other }))];
  return rules.flatMap(({ role, needs }) => (before.has(role) ? needs.filter((n) => !before.get(role).has(n)).map((n) => ({ kind: 'order', role, needs: n, edgeTable: `${n} is not before ${role}` }))
    : [{ kind: 'order', role, needs: needs.join(', ') || 'nothing', edgeTable: `${role} is not in the list` }]));
}

const levelWord = (s) => { const m = /^advanced\D*([123])?$/.exec(s.toLowerCase()); return m ? `advanced${m[1] && m[1] !== '1' ? m[1] : ''}` : s.toLowerCase(); };
function inForceFindings(key, lines, word) {
  return lines.flatMap((l, i) => [...new Set([...l.matchAll(IN_FORCE)].map((m) => levelWord(m[1])))].filter((says) => says !== word)
    .map((says) => ({ kind: 'in-force-text', where: { key, line: i + 1 }, says, wordFile: word, dated: DAY.test(l) })));
}

function deskFindings(levels, stageModels, effortOf) {
  const out = [];
  for (const { flow, steps } of levels) {
    if (!steps.length) continue; // nothing was read: said in unread
    const got = typeof stageModels === 'function' ? stageModels(flow) : stageModels, desk = got?.[flow] ?? got ?? {};
    const keyOf = (s) => (s.role === 'plan' && s.variant && s.variant !== 'r1' ? 'planLater' : s.role);
    const add = (role, variant, a, b) => { const same = a?.effort === b?.effort; const say = (x) => (x ? (same ? x.model : effortWords(x.model, x.effort)) : null); out.push({ kind: 'desk-table', flow, role, variant, skill: say(a), desk: say(b) }); };
    for (const s of steps) {
      if (s.model === null) continue;
      const model = desk[keyOf(s)] ?? null, b = model ? { model, effort: effortOf(flow, s.role) ?? null } : null;
      if (!b || b.model !== s.model || b.effort !== s.effort) add(s.role, s.variant, s, b);
    }
    // A row that went away: the first and the later plan are two rows; a plan row with no round stands for both.
    for (const k of Object.keys(desk)) {
      const role = k === 'planLater' ? 'plan' : k, there = steps.some((s) => keyOf(s) === k || (role === 'plan' && s.role === 'plan' && !s.variant));
      if (!there) add(role, k === 'planLater' ? 'r2+' : k === 'plan' ? 'r1' : null, null, { model: desk[k], effort: effortOf(flow, role) ?? null });
    }
  }
  return out;
}

export function readFlows({ skill = null, guard = null, rules = null, flows, setFlows, labels = {}, stageModels, effortOf, edges, kindOf, inForce = null, at = Date.now() }) {
  const given = { skill, guard, rules }, unread = [], findings = [];
  const lines = Object.fromEntries(Object.entries(given).map(([k, s]) => [k, typeof s?.text === 'string' ? linesOf(s.text) : null]));
  const why = (k) => (given[k] ? 'could not be read' : 'no source configured');
  const sources = Object.entries(given).map(([key, s]) => ({ key, name: s?.name ?? NAMES[key], id: s?.id ?? null, read: Boolean(lines[key]), ...(lines[key] ? { lines: lines[key].length } : { why: why(key) }) }));
  sources.push({ key: 'desk', name: 'src/flow-chain.mjs', id: null, read: true });

  const body = lines.skill ? bodyOf(lines.skill) : null, table = body && readTable(body, flows);
  if (!table) unread.push({ what: 'models', key: 'skill', why: body ? 'no table with a role column' : why('skill') });
  else unread.push(...table.bad.map((b) => ({ what: 'role', key: 'skill', ...b })));
  const labelOf = (f) => labels[f]?.chip ?? labels[f]?.label ?? (typeof labels[f] === 'string' ? labels[f] : f[0].toUpperCase() + f.slice(1));
  const levels = setFlows.map((flow) => {
    const col = table ? table.cols.indexOf(flow) : -1;
    if (table && col < 0) unread.push({ what: 'models', flow, key: 'skill', why: 'no column for this level' });
    return { flow, label: labelOf(flow), retired: false, sameAs: null, steps: col < 0 ? [] : table.rows.map((r) => stepOf(r, col)) };
  });
  findings.push(...deskFindings(levels, stageModels, effortOf));
  const last = levels.at(-1); // the highest level has the map of the retired one (the desk's own rule, public/chainflow.js)
  for (const flow of flows.filter((f) => !setFlows.includes(f))) levels.push({ flow, label: labelOf(flow), retired: true, sameAs: last.flow, steps: structuredClone(last.steps) });

  const said = new Map(edges.map((e) => [e, body && e.guard ? saidAt(body, e.guard, e.to) : null]));
  for (const g of new Set(edges.map((e) => e.guard).filter(Boolean))) if (body && edges.some((e) => e.guard === g && !said.get(e))) unread.push({ what: 'said', guard: g, key: 'skill', why: 'line not found' });
  const drawn = edges.map((e) => ({ from: e.from, to: e.to, kind: kindOf(e.from, e.to), guard: e.guard ?? null, ...(e.after ? { after: e.after } : {}), src: { key: 'desk' }, said: said.get(e) }));

  const order = lines.guard ? readOrder(lines.guard.join('\n')) : null;
  if (order) findings.push(...orderFindings(order, edges));
  else unread.push({ what: 'order', key: 'guard', why: lines.guard ? 'no order list found' : why('guard') });
  for (const k of ['skill', 'rules']) if (lines[k]) findings.push(...inForceFindings(k, lines[k], inForce));
  if (!lines.rules) unread.push({ what: 'level lines', key: 'rules', why: why('rules') });

  return { on: true, at, sources, levels, edges: drawn, order: order ?? { read: false, src: null, rules: [], other: [] }, notes: readNotes(body ?? []), findings, unread, notDrawn: [...NOT_DRAWN], notCompared: [...NOT_COMPARED] };
}

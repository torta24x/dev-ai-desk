// Delta 2026-12-22 (T-0208 round 9): the Stages view of the Branches page: one row for each branch, its nine stages from left to right.
// Owner 12-22: "add a vertical view where the features are on the left and the steps on the right that expand vertically".
// branch-progress.js alone says what is done, here and ahead; the points and the words of the events are those of branch-graph.js.
// stageLists (pure) says which event stands under which stage; drawLanes puts the rows on the page. Text goes in with textContent.
import { kindMark, kindOf } from './branch-dial.js';
import { graphRows, point, stamp } from './branch-graph.js';
import { isBaseMerge, milestonesOf } from './branch-progress.js';

const SVG = 'http://www.w3.org/2000/svg';
export const MOST = 10; // lines under one stage before "n more"
const WIDE = 3; // so many columns a line may take where the lists after it have none
const KIND_AT = { push: 'pushed', pr: 'pr', ci: 'ci', deploy: 'deployed', main: 'main' }; const STEP_AT = { run: 'proof', review: 'review', final: 'review' }; // all else is Local
const ALL = { has: () => true }; // graphRows with every group open: the clubs here are per stage
const HAPPENED = new Set(['good', 'run', 'bad', 'info']);
const own = (map, key) => (Object.hasOwn(map, key) ? map[key] : undefined);
const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

// ---- which event under which stage ----
// The place in the trail of every line that has one: the dial and the window know an event by it.
function spotsOf(row) {
  const out = new Map(); const add = (lane, list, name) => list?.forEach(([kind, at], i) => { const id = `${name(kind)}:${Number.isFinite(at) ? at : 'none'}`; let key = id; for (let n = 1; out.has(key); n++) key = `${id}#${n}`; out.set(key, { lane, kind, i }); });
  add('git', row.trail?.git, (k) => k); add('work', row.trail?.steps, (k) => `step:${k || '?'}`); return out;
}
// { local: [line], proof: [line], ... }, oldest first; a stage without a line is not in it. answer: of GET /api/branches/events, or null: then the trail speaks.
// line: { key, kind | role, tone, state, word, note, full, at, spot, members? }: spot is the point of the trail, null when the trail does not have it.
export function stageLists(row, stages, answer = null) {
  const events = answer?.events?.length ? answer.events : null; const spots = spotsOf(row); const base = answer?.base === 'main' || row.noDev || row.cells?.dev?.tone === 'na' ? 'main' : 'dev';
  const cellLines = new Map(graphRows({ row: { ...row, trail: null }, stages }).map((r) => [r.key.slice(6), r])); // "stage:ci"
  const flat = graphRows({ row, stages, events, base, open: ALL }).filter((r) => !r.group && !r.ahead && !r.off);
  const git = {}; const steps = []; const put = (id, line) => { (git[id] ??= []).push(line); };
  for (const r of flat) {
    const spot = spots.get(r.key) ?? null; const line = { key: r.key, kind: r.kind, tone: r.tone, word: r.word, note: r.note, full: r.full ?? r.note, at: r.at, spot };
    if (r.step) { const k = spot?.kind; steps.push({ ...line, role: r.role, state: r.state, stage: own(STEP_AT, k) ?? 'local' }); continue; }
    if (r.key.startsWith('stage:')) { put(r.stage ?? r.key.slice(6), { ...line, word: r.word || r.label }); continue; }
    const into = r.kind === 'merge' && (events ? r.lane === 'base' : isBaseMerge(row, spot?.i));
    if (r.kind === 'merge' && !into) Object.assign(line, { kind: 'pull', word: 'Merged in' }); // another branch came in
    if (r.kind === 'pull') { const from = /^(.+) merged in$/.exec(r.note)?.[1]; if (from) Object.assign(line, { word: 'Pull from', note: from }); }
    if (r.kind === 'push') line.note = r.events[0]?.count > 0 ? plural(r.events[0].count, 'commit') : ''; // where it was seen is in the tooltip
    if (r.kind === 'commit' && r.note) Object.assign(line, { word: '', full: r.full || r.note }); // the sign says commit, the subject needs the room
    put(into ? base : own(KIND_AT, r.kind) ?? 'local', { ...line, count: r.kind === 'group' ? r.events[0].count : 1 });
  }
  // Local: a run of commits is one line, and so is a round of the agents: what they did until the next check.
  const club = (list, key, rest) => (list.length < 2 ? list[0] : { ...list.at(-1), key: `club:${key}:${list[0].key}`, members: list, ...rest(list) });
  const lines = []; let run = []; const commit = (l) => l?.kind === 'commit' || l?.kind === 'group';
  const flush = () => { if (run.length) lines.push(club(run, 'commits', (l) => ({ kind: 'group', word: plural(l.reduce((n, x) => n + x.count, 0), 'commit'), note: l.at(-1).note }))); run = []; };
  for (const l of git.local ?? []) { if (commit(l)) run.push(l); else { flush(); lines.push(l); } } flush();
  const rounds = []; let before = null; for (const s of steps) { if (s.stage === 'local') { if (before !== 'local') rounds.push([]); rounds.at(-1).push(s); } else put(s.stage, s); before = s.stage; }
  for (const r of rounds) {
    const line = club(r, 'steps', (l) => ({ word: plural(l.length, 'step'), note: l[0].role === l.at(-1).role ? `last ${l.at(-1).word}` : `${l[0].word} to ${l.at(-1).word}`, full: l.map((x) => x.word).join(', '), state: l.some((x) => x.state === 'running') ? 'running' : l.at(-1).state }));
    const i = lines.findLastIndex((x) => x.at != null && r[0].at != null && x.at <= r[0].at); lines.splice(i < 0 ? (lines[0]?.kind === 'cut' ? 1 : 0) : i + 1, 0, line);
  }
  const out = {};
  for (const { id } of stages) {
    const list = id === 'local' ? lines : git[id] ?? []; const c = row.cells?.[id];
    // What only the row knows: a merge GitHub made, a review, a proof of this machine.
    if (c && HAPPENED.has(c.tone) && !list.some((l) => l.role == null)) { const r = cellLines.get(id); list.push({ key: `stage:${id}`, kind: r?.kind, tone: r?.tone, word: c.word, note: c.note ?? '', full: c.note ?? '', at: r?.read ? null : r?.at ?? null, spot: null }); }
    if (list.length) out[id] = list;
  }
  return out;
}

// ---- on the page ----
const KEPT = new WeakMap(); // the set of open rows -> what a new drawing takes over: the place, the open lists, the answers
const SIGNS = { check: 'M-5 .4L-1.6 3.8L5.2 -3.6', closed: 'M-4 -4L4 4M4 -4L-4 4', bad: 'M-4.6 -4.6H4.6V4.6H-4.6Z', stuck: 'M0 -5.6L5.6 4.4H-5.6Z', run: 'M0 -4A4 4 0 1 1 0 4A4 4 0 1 1 0 -4Z', dot: 'M0 -4A4 4 0 1 1 0 4A4 4 0 1 1 0 -4Z' };
const SAYS = { done: 'done', here: 'is here', early: 'done, out of order', skipped: 'left out', ahead: 'still ahead', unread: 'not read', na: 'not in this project', past: 'not there' };

// view: { stages, now }; rows: as drawDial takes them, in order, those of one project together (repo).
// opts: { document, onOpen(row, event), events(id): a promise of the events answer, open: the Set of the expanded ids (kept by the page), current: the id in the window,
//   hue(project) }. event: { lane, kind, i } a point of the trail, else the id of a stage, else null = the branch: what the window takes.
// Gives the box, which scrolls by itself; box.mark(id) says which branch the window shows. The name of a row has data-key "b:<id>".
export function drawLanes(view, rows, opts = {}) {
  const document = opts.document ?? globalThis.document; const open = opts.open ?? new Set(); const stages = view.stages ?? []; const now = view.now ?? Date.now();
  const kept = KEPT.get(open) ?? { top: 0, left: 0, rest: new Set(), clubs: new Map(), answers: new Map(), asked: new Map(), landed: new Map(), tops: new Map(), stop: null }; KEPT.set(open, kept);
  const el = (tag, cls, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; n.append(...kids.filter((k) => k != null && k !== '')); return n; };
  const role = (n, name, attrs = {}) => { n.setAttribute('role', name); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v)); return n; };
  const svg = (cls, box, ...ds) => { const s = document.createElementNS(SVG, 'svg'); s.setAttribute('class', cls); s.setAttribute('viewBox', box); s.setAttribute('aria-hidden', 'true'); for (const d of ds) { const p = document.createElementNS(SVG, 'path'); p.setAttribute('d', d); s.append(p); } return s; };
  const button = (cls, key, ...kids) => { const b = el('button', cls, ...kids); b.setAttribute('type', 'button'); b.dataset.key = key; return b; };
  const labels = new Map(stages.map((s) => [s.id, s.label])); const today = new Date(now).toDateString();
  const time = (at) => { if (at == null) return null; const [day, month, clock] = stamp(at).split(' '); const n = el('span', 'bltime', new Date(at).toDateString() === today ? null : el('span', 'blday', `${day} ${month}`), el('span', 'blclock', clock)); return n; };
  const drawn = []; const byId = new Map();

  // One stage of a closed row: the line, the point on it and the short word under it.
  const cell = (row, m, line, s, i) => {
    const c = row.cells?.[s.id]; let state = m.trunk ? (HAPPENED.has(c?.tone) ? 'done' : 'na') : i === 0 && m.stages[s.id] === 'na' ? 'done' : m.stages[s.id]; /* a branch only GitHub has: its commits are done all the same */ const here = m.stage === s.id; const at = stages.findIndex((x) => x.id === m.stage);
    if ((m.done || m.closed) && i > at && state !== 'early') state = state === 'na' ? 'na' : 'past';
    const n = role(el('div', 'blcell'), 'cell', { 'aria-colindex': i + 2 }); Object.assign(n.dataset, { stage: s.id, state });
    // The two halves of the line in this column; a branch that is finished or closed has none after its end.
    const solid = m.trunk || i < at; const none = !m.trunk && (m.done || m.closed); const after = none ? 'none' : 'ahead'; n.dataset.in = i === 0 ? 'none' : m.trunk || i <= at ? 'done' : after; n.dataset.out = i === stages.length - 1 ? 'none' : solid ? 'done' : after;
    const words = s.id === 'local' && row.ahead > 0 && !m.done ? plural(row.ahead, 'commit') : c?.word && c.word !== '-' ? c.word : ''; const shown = here || ['done', 'early', 'unread'].includes(state);
    if (here) {
      const mark = el('span', 'blhere', svg('blsign', '-9 -9 18 18', SIGNS[m.sign] ?? SIGNS.dot)); mark.dataset.here = m.sign; n.append(mark); n.dataset.tone = c?.tone ?? '';
    } else if (state === 'done' || state === 'early') { const p = point(document, { kind: line?.kind ?? 'commit', tone: line?.tone }); n.append(p); if (c?.tone === 'bad') n.dataset.tone = 'bad'; }
    else if (state === 'unread') n.append(el('span', 'blhollow', '?')); else if (state === 'ahead' || state === 'skipped') n.append(el('span', 'blhollow'));
    if (shown && words) n.append(el('span', 'blword', words)); n.append(el('span', 'blsaid', `${shown ? '' : words} ${SAYS[here && m.done ? 'done' : state] ?? ''}`)); if (c?.note) n.title = `${s.label}: ${c.note}`;
    return n;
  };

  const drawRow = (row) => {
    const m = milestonesOf(row, now); const kind = kindOf(row); const lines = new Map(graphRows({ row: { ...row, trail: null }, stages }).map((r) => [r.key.slice(6), r]));
    const name = button('blname', `b:${row.id}`, svg('blchevron', '0 0 24 24', 'M9 6l6 6-6 6'), kindMark(document, kind, `--bc-${kind}`), el('span', 'blbranch', ...parts(row.branch)));
    const alarm = m.alarm; const said = alarm && m.say.endsWith(alarm) ? m.say.slice(0, -alarm.length).replace(/[, ]+$/, '') : m.say; const missing = row.shots?.state === 'missing' && !m.done;
    const state = el('div', 'blstate', el('span', 'blat', said), alarm ? el('span', 'blalarm', alarm) : null, row.state === 'quiet' ? el('span', '', 'quiet') : null);
    if (missing) { const cam = svg('blcam', '0 0 24 24', 'M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z', 'M12 10a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'); const w = el('span', 'blshots', cam); w.title = `Screenshots missing: ${row.shots.have} of ${row.shots.need}`; state.append(w); }
    const go = button('blopen', `w:${row.id}`, svg('blicon', '0 0 24 24', 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', 'M9 3v18', 'M14 9l3 3-3 3')); go.dataset.window = '1'; go.title = 'Open'; go.setAttribute('aria-label', `Open ${row.branch}`);
    name.setAttribute('aria-label', [row.branch, said, alarm, row.state === 'quiet' ? 'quiet' : '', missing ? 'screenshots missing' : ''].filter(Boolean).join(', '));
    const head = role(el('div', 'blhead', name, state, go), 'rowheader', { 'aria-colindex': 1 });
    const n = role(el('div', 'blrow', head, ...stages.map((s, i) => cell(row, m, lines.get(s.id), s, i))), 'row'); n.dataset.laneRow = row.id; n.dataset.cat = kind; if (m.done) n.dataset.done = '1'; else if (row.state === 'quiet' || row.pale) n.dataset.pale = '1'; if (m.trunk) n.dataset.trunk = '1'; if (alarm) n.dataset.alarm = row.state === 'red' || /red|fail/.test(alarm) ? 'bad' : 'stuck';
    n.setAttribute('style', `--fill:var(--bc-${kind}-done);--trace:var(--bc-${kind}-ahead)`); const d = { row, m, n, name, go, more: null }; drawn.push(d); byId.set(row.id, d);
    n.addEventListener('click', (ev) => { ev.stopPropagation(); if (go.contains(ev.target)) { opts.onOpen?.(row, null); return; } toggle(d, true); });
    if (open.has(row.id)) unfold(d, false); else name.setAttribute('aria-expanded', 'false'); return d;
  };
  const parts = (text) => (String(text).match(/[/_-]+|(?:\d{4}-\d{2}-\d{2}|[^/_-])+?(?:[/_-]+|$)/g) ?? [text]).flatMap((w, i) => (i ? [document.createElement('wbr'), w] : [w])); // may break after "/", "-" and "_"

  // The steps under each stage
  const drawMore = (d, fresh) => {
    const { row, m } = d; const answer = d.from = kept.answers.get(row.id) ?? null; const lists = stageLists(row, stages, answer); const cells = []; const high = []; const drawnLists = []; const at = stages.findIndex((s) => s.id === m.stage);
    const older = row.trail?.more?.steps ?? 0; const facts = [row.title && row.title !== row.branch ? el('div', 'bltitle', row.title) : null, answer?.unread?.includes('gh') ? el('div', '', 'GitHub not read') : null, older > 0 ? el('div', '', `${older} older steps not listed`) : null];
    cells.push(role(el('div', 'blfacts', ...facts), 'cell', { 'aria-colindex': 1 }));
    for (let i = 0; i < stages.length; i++) {
      const s = stages[i]; const list = lists[s.id]; if (!list) continue;
      const cell = role(el('div', 'bllist'), 'cell', { 'aria-colindex': i + 2, 'aria-label': `${s.label}, ${plural(list.reduce((n, l) => n + (l.members?.length ?? 1), 0), 'step')}` }); cell.dataset.list = s.id; cell.setAttribute('style', `grid-column:${i + 2}`); if (i === at) cell.dataset.at = '1';
      // All of it when it fits, also what stands in a club.
      const roomy = list.reduce((n, l) => n + 1 + (l.members?.length ?? 0), 0) <= MOST; const key = `${row.id} ${s.id}`; const all = kept.rest.has(key) || list.length <= MOST; const show = all ? list : list.slice(-MOST);
      const ol = el('ol', 'bllines'); if (all && list.length > MOST) ol.dataset.all = '1';
      if (list.length > MOST) { const b = button('blrest', `n:${key}`, all ? 'Show less' : `${list.length - MOST} more`); b.dataset.rest = '1'; b.setAttribute('aria-expanded', String(all)); if (!all) b.title = `${list.length - MOST} older`; b.addEventListener('click', () => { if (all) kept.rest.delete(key), kept.tops.delete(key); else kept.rest.add(key); redo(d, b.dataset.key); }); cell.append(b); }
      const put = (l, inner) => {
        const club = l.members && !inner; const id = `${row.id} ${l.key}`; const shut = club && !(kept.clubs.get(id) ?? roomy); const b = button('blstep', `s:${id}`, point(document, l.role != null ? { role: l.role, state: l.state } : { kind: l.kind, tone: l.tone }, l.state === 'running'), el('span', 'bltext', l.word ? el('span', 'blw', l.word) : null, l.word && l.note ? ' ' : null, l.note), time(l.at));
        b.dataset.step = l.role ?? l.kind ?? ''; b.title = [l.word, l.full || l.note, l.at == null ? '' : stamp(l.at)].filter(Boolean).join('\n'); b.setAttribute('tabindex', '-1'); if (club) b.setAttribute('aria-expanded', String(!shut));
        b.addEventListener('click', () => { if (club) { kept.clubs.set(id, shut); redo(d, b.dataset.key); } else opts.onOpen?.(row, l.spot ?? s.id); });
        const li = el('li', '', b); if (inner) li.dataset.inner = '1'; else li.dataset.line = '1'; ol.append(li); if (club && !shut) for (const x of l.members) put(x, true);
      };
      for (const l of show) put(l, false); cell.append(ol); cells.push(cell); high[i] = ol.children.length + (list.length > MOST ? 1 : 0); drawnLists.push({ i, ol, first: list.length > MOST ? 1 : 0 });
    }
    // All lines are of one height, so a line may run on over the next columns where their lists have ended. A list that scrolls keeps to the free columns.
    const wide = (i, y) => { let w = 1; while (w < WIDE && i + w < stages.length && (high[i + w] ?? 0) <= y) w++; return w; };
    for (const { i, ol, first } of drawnLists) if (ol.dataset.all) { const w = wide(i, 0); ol.style.setProperty('--w', String(w)); if (w > 1) ol.dataset.wide = '1'; } else [...ol.children].forEach((li, y) => li.style.setProperty('--w', String(wide(i, y + first))));
    const n = role(el('div', 'blmore', el('div', 'blinner', ...cells)), 'row'); role(n.children[0], 'presentation'); n.dataset.moreOf = row.id; n.dataset.cat = d.n.dataset.cat; n.id = `bl-${row.id}`; if (fresh) n.dataset.fresh = '1';
    n.addEventListener('click', (ev) => ev.stopPropagation()); const first = n.querySelector('[data-step]') ?? n.querySelector('[data-rest]'); first?.setAttribute('tabindex', '0'); return n;
  };
  // The long lists that are open: each stands where it was, one that has just opened at its newest.
  const longLists = (d) => [...d.more?.querySelectorAll('[data-list]') ?? []].map((c) => [`${d.row.id} ${c.dataset.list}`, c.querySelector('ol')]).filter(([, ol]) => ol.dataset.all);
  const standLists = (d) => { for (const [id, ol] of longLists(d)) ol.scrollTop = kept.tops.get(id) ?? ol.scrollHeight ?? 0; };
  // Draw the steps again where they are: the place of the long lists and the focused step stay.
  const redo = (d, focus = null) => {
    if (!d.more) return; const a = document.activeElement; const key = focus ?? (a && d.more.contains(a) ? a.dataset.key : null);
    for (const [id, ol] of longLists(d)) kept.tops.set(id, ol.scrollTop ?? 0);
    const next = drawMore(d, false); d.more.parentNode.insertBefore(next, d.more); d.more.remove(); d.more = next;
    standLists(d);
    if (key) { const b = [...next.querySelectorAll('[data-key]')].find((x) => x.dataset.key === key) ?? next.querySelector('[data-step]') ?? d.name; hold(b, next); b.focus({ preventScroll: true }); }
  };
  const hold = (b, more) => { for (const x of more.querySelectorAll('[tabindex="0"]')) x.setAttribute('tabindex', '-1'); b.setAttribute('tabindex', '0'); }; // one tab stop in the steps of a row
  const place = (d) => { if (d.n.parentNode) d.n.parentNode.insertBefore(d.more, d.n.nextSibling ?? [...d.n.parentNode.children][[...d.n.parentNode.children].indexOf(d.n) + 1] ?? null); };
  function unfold(d, fresh) {
    open.add(d.row.id); d.n.dataset.open = '1'; d.name.setAttribute('aria-expanded', 'true'); d.name.setAttribute('aria-controls', `bl-${d.row.id}`); d.more = drawMore(d, fresh); place(d); standLists(d);
    // Another drawing may have kept the answer already, and an older question may be answered last.
    const id = d.row.id; const n = (kept.asked.get(id) ?? 0) + 1; kept.asked.set(id, n);
    const show = () => { if (kept.box !== box) return; /* a drawing that is gone */ const now = kept.answers.get(id) ?? null; if (JSON.stringify(now?.events) !== JSON.stringify(d.from?.events)) redo(d); };
    Promise.resolve(opts.events?.(id)).then((v) => { if (v?.events && n > (kept.landed.get(id) ?? 0)) { kept.landed.set(id, n); kept.answers.set(id, v); } show(); }, show); // not read: what is there stays
  }
  function fold(d) { open.delete(d.row.id); delete d.n.dataset.open; d.name.setAttribute('aria-expanded', 'false'); d.name.removeAttribute('aria-controls'); d.more?.remove(); d.more = null; }
  function toggle(d, mouse) { if (open.has(d.row.id)) fold(d); else { unfold(d, true); if (mouse) d.more.scrollIntoView?.({ block: 'nearest' }); } stopAt(d); d.name.focus({ preventScroll: true }); }
  const stopAt = (d) => { for (const x of drawn) for (const b of [x.name, x.go]) b.setAttribute('tabindex', x === d ? '0' : '-1'); if (d) kept.stop = d.row.id; };

  // The heads, with how many branches stand there now; then the projects
  const box = el('div', 'bllanes'); box.dataset.testid = 'stages-view'; const table = role(el('div', 'bltable'), 'table', { 'aria-label': 'Branches by stage', 'aria-colcount': stages.length + 1 }); box.append(table); kept.box = box;
  const groups = []; for (const row of rows) { const last = groups.at(-1); if (last?.name === row.repo) last.rows.push(row); else groups.push({ name: row.repo, rows: [row] }); }
  const bodies = groups.map((g) => {
    const square = el('span', 'blhue'); const hue = opts.hue?.(g.name) ?? 0; square.setAttribute('style', `--p:var(--bh${((hue % 8) + 8) % 8})`);
    const title = role(el('div', 'blgroup', role(el('div', '', square, el('b', '', g.name), ' ', el('span', 'blcount', String(g.rows.length))), 'rowheader', { 'aria-colspan': stages.length + 1 })), 'row');
    const n = role(el('div', 'blbody', title), 'rowgroup', { 'aria-label': `${g.name}, ${plural(g.rows.length, 'branch').replace(/hs$/, 'hes')}` }); for (const r of g.rows) { const d = drawRow(r); n.append(d.n); if (d.more) n.append(d.more); } return n;
  });
  const heads = stages.map((s, i) => { const k = drawn.filter((d) => !d.m.done && !d.m.trunk && d.m.stage === s.id).length; const n = role(el('div', 'blcol', el('span', '', labels.get(s.id)), k ? el('span', 'blcount', String(k)) : null), 'columnheader', { 'aria-colindex': i + 2 }); if (k) n.title = `${plural(k, 'branch').replace(/hs$/, 'hes')} here now`; return n; });
  table.append(role(el('div', 'blheads', role(el('div', 'blcorner', 'Branch'), 'columnheader', { 'aria-colindex': 1 }), ...heads), 'row'), ...bodies);
  stopAt(byId.get(kept.stop) ?? drawn[0]);

  // Keys: Up and Down go from branch to branch, Right opens a row and then goes to its steps, Left closes it; Enter and Space are the button's own.
  box.addEventListener('focusin', (ev) => { const d = drawn.find((x) => x.name === ev.target || x.go === ev.target); if (d) { stopAt(d); return; } const own = drawn.find((x) => x.more?.contains(ev.target)); if (own && ev.target.dataset?.key) hold(ev.target, own.more); });
  box.addEventListener('keydown', (ev) => {
    if (ev.altKey || ev.ctrlKey || ev.metaKey) return; const t = ev.target; const d = drawn.find((x) => x.n.contains(t) || x.more?.contains(t)); if (!d) return; const inside = d.more?.contains(t); const eat = () => { ev.preventDefault?.(); ev.stopPropagation?.(); };
    if (ev.key === 'Escape') { if (!d.more || box.dataset.window) return; eat(); fold(d); stopAt(d); d.name.focus({ preventScroll: true }); return; } // with a window open Esc is the window's
    const go = (b) => { if (!b) return; eat(); b.focus({ preventScroll: true }); b.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); };
    if (inside) {
      const lists = [...d.more.querySelectorAll('[data-list]')].map((c) => [...c.querySelectorAll('button')]); const x = lists.findIndex((l) => l.includes(t)); if (x < 0) return; const y = lists[x].indexOf(t); const near = (l) => l?.[Math.min(y, l.length - 1)];
      if (ev.key === 'ArrowUp' && !y) { stopAt(d); go(d.name); return; }
      const to = { ArrowDown: lists[x][y + 1], ArrowUp: lists[x][y - 1], ArrowRight: near(lists[x + 1]), ArrowLeft: near(lists[x - 1]), Home: lists[x][0], End: lists[x].at(-1) }[ev.key]; if (to) { hold(to, d.more); go(to); } else if (ev.key.startsWith('Arrow')) eat(); return;
    }
    const i = drawn.indexOf(d); if (ev.key === 'ArrowRight') { if (!d.more) { eat(); unfold(d, true); } else go(d.more.querySelector('[data-step]')); return; } if (ev.key === 'ArrowLeft') { if (d.more) { eat(); fold(d); } return; }
    const to = { ArrowDown: drawn[i + 1], ArrowUp: drawn[i - 1], Home: drawn[0], End: drawn.at(-1) }[ev.key]; if (to) { stopAt(to); go(to.name); }
  });

  // A new drawing stands where the last one stood, before it is painted.
  const settle = () => { box.scrollTop = kept.top; box.scrollLeft = kept.left; for (const d of drawn) standLists(d); aside(); }; const aside = () => { if (box.scrollLeft > 0) box.dataset.aside = '1'; else delete box.dataset.aside; };
  let ready = false; box.addEventListener('scroll', () => { aside(); if (ready && box.isConnected !== false) { kept.top = box.scrollTop; kept.left = box.scrollLeft; } });
  box.addEventListener('scroll', (ev) => { if (!ready || ev.target === box) return; for (const d of drawn) for (const [id, ol] of longLists(d)) if (ol === ev.target) kept.tops.set(id, ol.scrollTop); }, true); // a scroll inside does not come up by itself
  Promise.resolve().then(() => { settle(); ready = true; });
  box.mark = (id) => { if (id) box.dataset.window = '1'; else delete box.dataset.window; for (const d of drawn) if (d.row.id === id) d.n.dataset.current = '1'; else delete d.n.dataset.current; };
  box.mark(opts.current ?? null); return box;
}

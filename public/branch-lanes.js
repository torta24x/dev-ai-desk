// Delta 2026-12-22 (T-0208 round 9): the Stages view of the Branches page: one row for each branch, its nine stages from left to right.
// Owner 12-22: "add a vertical view where the features are on the left and the steps on the right that expand vertically".
// branch-progress.js alone says what is done, here and ahead; the points and the words of the events are those of branch-graph.js.
// Delta 2026-12-22 (T-0208 clarity 1): owner: "the clarity is missing". The rows stand in groups by what they need, a closed row says one
// sentence (sentenceOf) and five steps, and the nine stages stand in the opened row under their own names.
// Clarity 2: a passed run looks passed and the marker stands after it (markerOf), a round of agent steps is words, a stage without a line says why.
// Delta 2026-12-23 (T-0223): a complete row is green to its end with a check on each step, and says in words what did not happen; one that waits for the deploy stands at Merged.
// stageLists (pure) says which event stands under which stage; drawLanes puts the rows on the page. Text goes in with textContent.
import { KIND_WORDS } from './branch-cats.js';
import { kindMark, kindOf, lastAt, shotWords } from './branch-dial.js';
import { graphRows, plainWord, point, roundWord, stamp, stepCount } from './branch-graph.js';
import { archivedOnly, endedOf, GROUPS, isBaseMerge, markerOf, milestonesOf, missedOf, sentenceOf, STAGE_NAMES, stagesOf, STEPS, whenWords } from './branch-progress.js';

const SVG = 'http://www.w3.org/2000/svg';
export const MOST = 10; // lines under one stage before "n more"
export const FINISHED = 30; // Delta 2026-12-30 (T-0397, R19): finished rows of a group before "n more finished" (the newest first)
const SCROLLS = 19; // lines of a list that scrolls: 400 px, see branch-lanes.css
const WIDE = 3; // so many columns a line may take where the lists after it have none
const KIND_AT = { push: 'pushed', pr: 'pr', ci: 'ci', deploy: 'deployed' }; const STEP_AT = { run: 'proof', review: 'review', final: 'review' }; // all else is Local
const ALL = { has: () => true }; // graphRows with every group open: the clubs here are per stage
const HAPPENED = new Set(['good', 'run', 'bad', 'info']);
const capital = (w) => w.charAt(0).toUpperCase() + w.slice(1);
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
    if (r.key.startsWith('stage:')) { put(r.stage ?? r.key.slice(6), { ...line, word: capital((r.word || r.label).replace(/^Local (?:check|CI) (?=\S)/, '').replace(/^failed (?=\S+$)/, 'failed at step ')) }); continue; }
    const into = r.kind === 'merge' && (events ? r.lane === 'base' : isBaseMerge(row, spot?.i));

    // The stage above it says "CI tests" and "Pull request" already.
    if (r.kind === 'ci') line.word = capital(line.word.replace(/^CI (?:tests )?/, '')); else if (r.kind === 'pr') line.word = line.word.replace(/^(?:PR|Pull request) (?=#)/, '');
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
    const line = club(r, 'steps', (l) => ({ word: roundWord(l.map((x) => x.role)), note: stepCount(l.length), full: l.map((x) => x.word).join(', '), state: l.some((x) => x.state === 'running') ? 'running' : l.at(-1).state }));
    const i = lines.findLastIndex((x) => x.at != null && r[0].at != null && x.at <= r[0].at); lines.splice(i < 0 ? (lines[0]?.kind === 'cut' ? 1 : 0) : i + 1, 0, line);
  }
  const out = {};
  for (const { id } of stages) {
    const list = id === 'local' ? lines : git[id] ?? []; const c = row.cells?.[id];
    // What only the row knows: a merge GitHub made, a review, a proof of this machine.
    if (c && HAPPENED.has(c.tone) && !list.some((l) => l.role == null)) { const r = cellLines.get(id); list.push({ key: `stage:${id}`, kind: r?.kind, tone: r?.tone, word: plainOf(c.word), note: c.note ?? '', full: c.note ?? '', at: r?.read ? null : r?.at ?? null, spot: null }); }
    if (list.length) out[id] = list;
  }
  return out;
}

// ---- on the page ----
const KEPT = new WeakMap(); // the set of open rows -> what a new drawing takes over: the place, the open lists, the answers
const SIGNS = { check: 'M-5 .4L-1.6 3.8L5.2 -3.6', closed: 'M-4 -4L4 4M4 -4L-4 4', bad: 'M-4.6 -4.6H4.6V4.6H-4.6Z', stuck: 'M0 -5.6L5.6 4.4H-5.6Z', run: 'M0 -4A4 4 0 1 1 0 4A4 4 0 1 1 0 -4Z', dot: 'M0 -4A4 4 0 1 1 0 4A4 4 0 1 1 0 -4Z' };
const SAYS = { done: 'done', here: 'is here', early: 'done, out of order', skipped: 'left out', ahead: 'still ahead', unread: 'not read', na: 'not in this project', past: 'not there' };
const EMPTY = { ahead: 'not yet', unread: 'not read', skipped: 'left out' }; // under the name of a stage without a line
const COLS = Object.keys(STEPS); // build, pr, ci, merged, live
export const plainOf = plainWord; // the words of the cells, in plain words
const FOLDED = ['base', 'archived']; // on a first visit; Delta 2026-12-30 (T-0397, R15): Quiet is in sight, the window limits it
const TONES = { bad: 'bad', stuck: 'stuck', run: 'run', good: 'check' }; // the sign before the sentence

// The rows in groups by what they need. A row that is in twice (still listed and finished) counts once, the finished copy.
export function groupsOf(rows, now = Date.now()) {
  const once = new Map(); for (const row of rows) if (!once.has(row.id) || row.state === 'merged') once.set(row.id, row);
  const all = [...once.values()].map((row) => ({ row, say: sentenceOf(row, now) })); const moved = ({ row }) => lastAt(row);
  const waits = ({ row }) => row.stuck?.since ?? row.movedAt ?? now; const newest = (a, b) => moved(b) - moved(a); const urgent = (a, b) => (b.say.tone === 'bad') - (a.say.tone === 'bad') || waits(a) - waits(b);
  return GROUPS.map((g) => ({ ...g, rows: all.filter((x) => x.say.group === g.id).sort(g.id === 'action' ? urgent : newest).map((x) => x.row) })).filter((g) => g.rows.length);
}

// view: { stages, now }; rows: as drawDial takes them, in order, those of one project together (repo).
// opts: { document, onOpen(row, event), events(id): a promise of the events answer, open: the Set of the expanded ids (kept by the page), current: the id in the window,
//   hue(project), groupBy: 'project' | 'action', folded: the Set of the folded group ids (kept by the page), onFold(id, folded) }. event: { lane, kind, i } a point of the trail, else the id of a stage, else null = the branch: what the window takes.
// Gives the box, which scrolls by itself; box.mark(id) says which branch the window shows. The name of a row has data-key "b:<id>".
export function drawLanes(view, rows, opts = {}) {
  const document = opts.document ?? globalThis.document; const open = opts.open ?? new Set(); const byAction = opts.groupBy === 'action'; const folded = opts.folded ?? new Set(FOLDED); const stages = view.stages ?? []; const now = view.now ?? Date.now();
  const kept = KEPT.get(open) ?? { wide: new Set(), top: 0, left: 0, rest: new Set(), clubs: new Map(), answers: new Map(), asked: new Map(), landed: new Map(), tops: new Map(), stop: null }; KEPT.set(open, kept); if (kept.span !== opts.span) { kept.span = opts.span; kept.wide.clear(); } // R33: another window closes every "more"
  const el = (tag, cls, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; n.append(...kids.filter((k) => k != null && k !== '')); return n; };
  const role = (n, name, attrs = {}) => { n.setAttribute('role', name); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v)); return n; };
  const svg = (cls, box, ...ds) => { const s = document.createElementNS(SVG, 'svg'); s.setAttribute('class', cls); s.setAttribute('viewBox', box); s.setAttribute('aria-hidden', 'true'); for (const d of ds) { const p = document.createElementNS(SVG, 'path'); p.setAttribute('d', d); s.append(p); } return s; };
  const button = (cls, key, ...kids) => { const b = el('button', cls, ...kids); b.setAttribute('type', 'button'); b.dataset.key = key; return b; };
  const nameOf = (s) => STAGE_NAMES[s.id] ?? s.label;
  const time = (at) => (at == null ? null : el('span', 'bltime', stamp(at))); // one form everywhere: 22 Dec 14:05
  const square = (project) => { const n = el('span', 'blhue'); const hue = opts.hue?.(project) ?? 0; n.setAttribute('style', `--p:var(--bh${((hue % 8) + 8) % 8})`); return n; };
  let drawn = []; const byId = new Map(); // drawn: the rows in sight, in order

  // One of the five steps of a closed row: the line, the point on it and the short word under it.
  // mk (markerOf): a run that passed keeps its own sign, and the marker stands on the border to the next step with what a person has to do.
  const cell = (row, m, mk, id, i) => {
    const passed = mk.between && m.id === id; const gate = mk.between && mk.next === id;
    const x = m.list.find((q) => q.id === id); const at = COLS.indexOf(m.id); const here = m.id === id; const last = COLS.indexOf(m.list.at(-1)?.id); const state = x?.state ?? (m.trunk || i < last ? 'na' : 'past');
    const n = role(el('div', 'blcell'), 'cell', { 'aria-colindex': i + 3 }); Object.assign(n.dataset, { step: id, state, stage: here ? m.stage : x?.stage ?? id });
    // The two halves of the line in this column; it ends at the last step the branch can take.
    n.dataset.in = m.trunk || !i || i > last ? 'none' : i <= at ? 'done' : 'ahead'; n.dataset.out = m.trunk || i >= last ? 'none' : m.done ? 'done' : i < at || passed ? 'done' : 'ahead';
    const bad = x?.tone === 'bad' && !m.done; const miss = m.done && x ? missedOf(x) : null; /* complete: green, but in words what did not happen */ const shown = here || ['done', 'early', 'unread'].includes(state); const jumped = ['ahead', 'skipped'].includes(state) && m.list.slice(m.list.indexOf(x)).some((q) => ['done', 'early', 'here'].includes(q.state));
    let word = x?.word && x.word !== '-' ? plainOf(x.word) : ''; if (id === 'build') word = bad ? 'check failed' : row.ahead > 0 && !m.done ? plural(row.ahead, 'commit') : word; const when = row.doneAt ?? x?.at; if (id === 'merged' && m.landed && when != null) word = stamp(when); if (id === 'live' && m.done && row.usedAt != null) word = stamp(row.usedAt); if (miss) word = miss;
    const marker = () => { const mark = el('span', 'blhere', svg('blsign', '-9 -9 18 18', SIGNS[m.sign] ?? SIGNS.dot)); mark.dataset.here = m.sign; return mark; };
    if (here && ['bad', 'stuck'].includes(m.sign) && !passed) word = mk.word ?? word;
    if (passed) n.append(point(document, { kind: 'ci', tone: 'good' })); else if (here) { const mark = marker(); mark.title = mk.tip; n.append(mark); }
    else if (state === 'done' || state === 'early') n.append(point(document, bad ? { kind: 'ci', tone: 'bad' } : m.done ? { kind: 'ci', tone: 'good' } : { kind: 'commit' })); else if (state === 'unread') n.append(el('span', 'blhollow', '?')); else if (x) n.append(el('span', 'blhollow'));
    if (bad) n.dataset.tone = 'bad'; if (shown && word && !gate) n.append(el('span', 'blword', word)); if (gate) { n.dataset.gate = '1'; n.append(marker(), el('span', 'blword', mk.word ?? '')); } if (x) n.append(el('span', 'blsaid', gate ? ' is next, before this step' : miss ? '' : ` ${SAYS[passed ? 'done' : state] ?? ''}`)); const note = row.cells?.[x?.stage]?.note;
    if (gate) n.title = mk.tip; /* on the cell: the mouse goes through the marker */ else if (jumped || (m.done && x?.real === 'skipped')) n.title = 'Not done. The branch went on without it.'; else if (x?.ran) n.title = `${STEPS[id].name}: ${x.ran}`; else if (note) n.title = `${STEPS[id].name}: ${note}`; return n;
  };
  // The one sentence: where the branch is, and in bold what comes next.
  const sentence = (say) => {
    const sign = say.tone === 'good' && say.next ? 'dot' : TONES[say.tone]; // the check is for what is finished
    const n = role(el('div', 'blsay', sign ? svg('bltone', '-9 -9 18 18', SIGNS[sign]) : el('span', 'bltone'), el('span', '', `${say.next ? `${say.state}. ` : say.text}`, say.next ? 'Next: ' : null, say.next ? el('b', 'blnext', say.next) : null)), 'cell', { 'aria-colindex': 2 }); Object.assign(n.dataset, { tone: String(say.tone ?? 'none'), case: say.id, sign: sign ?? 'none' }); if (say.cannot) n.title = say.cannot; return n;
  };

  const drawRow = (row) => {
    const m = milestonesOf(row, now); const mk = markerOf(row, now); const say = sentenceOf(row, now); const kind = kindOf(row); const sign = el('span', 'blkind', kindMark(document, kind, `--bc-${kind}`)); sign.title = KIND_WORDS[kind];
    const name = button('blname', `b:${row.id}`, svg('blchevron', '0 0 24 24', 'M9 6l6 6-6 6'), sign, el('span', 'blbranch', ...parts(row.branch)));
    const missing = row.shots?.state === 'missing' && !m.landed; const under = el('div', 'blunder', byAction || archivedOnly(row) ? el('span', 'blproj', square(row.repo), row.repo) : null);
    // Delta 2026-12-25 (T-0246): a branch with no screen change says which picture is missing, in the words of the circle, the card and the window.
    const pictures = !missing ? '' : row.shots.want === 'logic' && row.shots.lack?.length ? shotWords(row.shots) : (row.shots.have > 0 ? `${row.shots.have} of ${row.shots.need} screenshots` : 'no screenshot yet');
    if (missing) { const w = el('span', 'blshots', svg('blcam', '0 0 24 24', 'M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z', 'M12 10a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'), el('span', 'blshotw', pictures)); w.title = capital(pictures); under.append(w); }
    const go = button('blopen', `w:${row.id}`, svg('blicon', '0 0 24 24', 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', 'M9 3v18', 'M14 9l3 3-3 3')); go.dataset.window = '1'; go.title = 'Open'; go.setAttribute('aria-label', `Open ${row.branch}`);
    name.setAttribute('aria-label', [row.branch, say.text, byAction ? row.repo : '', pictures].filter(Boolean).join(', '));
    // Delta 2026-12-30 (T-0397, R18): the date of the newest known event, in the line under the name: "last commit 29 Dec", "merged 26 Dec, deleted 30 Dec", "date not known".
    const said = row.state === 'gone' ? '' : whenWords(row); const ended = endedOf(row); const gone = row.state === 'gone'; if (said) { const w = el('span', 'blwhen', said); w.title = said; under.append(w); }
    const head = role(el('div', 'blhead', name, byAction || archivedOnly(row) || missing || said ? under : null), 'rowheader', { 'aria-colindex': 1 });
    const n = role(el('div', 'blrow', head, sentence(say), ...COLS.map((id, i) => cell(row, m, mk, id, i)), role(el('div', 'blend', go), 'cell', { 'aria-colindex': 8 })), 'row'); n.dataset.laneRow = row.id; n.dataset.cat = kind; if (ended) n.dataset.ended = ended; if (gone) n.dataset.gone = '1'; n.dataset.group = say.group; if (m.done) n.dataset.done = '1'; else if (row.state === 'quiet' || row.pale) n.dataset.pale = '1'; if (m.trunk) n.dataset.trunk = '1';
    const d = { row, m, n, name, go, more: null }; byId.set(row.id, d);
    if (gone) { go.hidden = true; go.setAttribute('tabindex', '-1'); name.removeAttribute('aria-expanded'); n.addEventListener('click', (ev) => ev.stopPropagation()); return d; } // R10: a deleted or archived row has nothing to open
    n.addEventListener('click', (ev) => { ev.stopPropagation(); if (go.contains(ev.target)) { opts.onOpen?.(row, null); return; } toggle(d, true); });
    if (open.has(row.id)) unfold(d, false); else name.setAttribute('aria-expanded', 'false'); return d;
  };
  const parts = (text) => (String(text).match(/[/_-]+|(?:\d{4}-\d{2}-\d{2}|[^/_-])+?(?:[/_-]+|$)/g) ?? [text]).flatMap((w, i) => (i ? [document.createElement('wbr'), w] : [w])); // may break after "/", "-" and "_"

  // The steps under each stage
  const drawMore = (d, fresh) => {
    const { row, m } = d; const answer = d.from = kept.answers.get(row.id) ?? null; const lists = stageLists(row, stages, answer); const cells = []; const high = []; const drawnLists = [];
    const older = row.trail?.more?.steps ?? 0; const facts = [row.title && row.title !== row.branch ? el('div', 'bltitle', row.title) : null, answer?.unread?.includes('gh') ? el('div', '', 'GitHub not read') : null, older > 0 ? el('div', '', `${older} older steps not listed`) : null];
    // The stages this branch has, each with its name over its steps.
    const order = stagesOf(row); const nth = (s) => (order.includes(s.id) ? order.indexOf(s.id) : stages.indexOf(s) - 0.5); const own = stages.filter((s) => s.id === 'local' || lists[s.id] || order.includes(s.id) || (row.cells?.[s.id] && row.cells[s.id].s !== 'na')).sort((a, b) => nth(a) - nth(b)); const nine = el('div', 'blnine', ...own.map((s) => { const n = el('span', '', nameOf(s)); Object.assign(n.dataset, { stage: s.id, state: lists[s.id] ? 'done' : m.stages[s.id] ?? 'na' }); if (s.id === m.stage) n.dataset.at = '1'; return n; })); nine.setAttribute('aria-hidden', 'true'); // the lists carry the names too
    for (let i = 0; i < own.length; i++) {
      const s = own[i]; const list = lists[s.id];
      if (!list) { const says = m.done ? missedOf({ stage: s.id, real: m.truth[s.id] }) : EMPTY[m.stages[s.id]]; if (says) { const e = role(el('div', 'blnotyet', says), 'group', { 'aria-label': nameOf(s), style: `grid-column:${i + 1}` }); cells.push(e); high[i] = 1; } continue; }
      const cell = role(el('div', 'bllist'), 'group', { 'aria-label': `${nameOf(s)}, ${plural(list.reduce((n, l) => n + (l.members?.length ?? 1), 0), 'step')}` }); cell.dataset.list = s.id; cell.setAttribute('style', `grid-column:${i + 1}`); if (s.id === m.stage) cell.dataset.at = '1';
      // All of it when it fits, also what stands in a club.
      const roomy = list.reduce((n, l) => n + 1 + (l.members?.length ?? 0), 0) <= MOST; const key = `${row.id} ${s.id}`; const all = kept.rest.has(key) || list.length <= MOST; const show = all ? list : list.slice(-MOST);
      const ol = el('ol', 'bllines'); if (all && list.length > MOST) ol.dataset.all = '1';
      if (list.length > MOST) { const b = button('blrest', `n:${key}`, all ? 'Show less' : `${list.length - MOST} more`); b.dataset.rest = '1'; b.setAttribute('aria-expanded', String(all)); if (!all) b.title = `${list.length - MOST} older`; b.addEventListener('click', () => { if (all) kept.rest.delete(key), kept.tops.delete(key); else kept.rest.add(key); redo(d, b.dataset.key); }); cell.append(b); }
      const put = (l, inner) => {
        const club = l.members && !inner; const id = `${row.id} ${l.key}`; const shut = club && !(kept.clubs.get(id) ?? roomy); const b = button('blstep', `s:${id}`, point(document, l.role != null ? { role: l.role, state: l.state } : { kind: l.kind, tone: l.tone }, l.state === 'running'), el('span', 'bltext', l.word ? el('span', 'blw', l.word) : null, l.word && l.note ? ' ' : null, l.note ? el('span', 'blnote', l.note) : null), time(l.at));
        b.dataset.step = l.role ?? l.kind ?? ''; b.title = [l.word, l.full || l.note, l.at == null ? '' : stamp(l.at)].filter(Boolean).join('\n'); b.setAttribute('tabindex', '-1'); if (club) b.setAttribute('aria-expanded', String(!shut));
        b.addEventListener('click', () => { if (club) { kept.clubs.set(id, shut); redo(d, b.dataset.key); } else opts.onOpen?.(row, l.spot ?? s.id); });
        const li = el('li', '', b); li.dataset.tall = l.key.startsWith('stage:') ? 'words' : 'time'; if (inner) li.dataset.inner = '1'; else li.dataset.line = '1'; ol.append(li); if (club && !shut) for (const x of l.members) put(x, true);
      };
      for (const l of show) put(l, false); cell.append(ol); cells.push(cell); drawnLists.push({ i, ol, first: list.length > MOST ? 1 : 0 });
    }
    // A line that stays in its column is up to three lines high: its text takes two, its time goes under them. A line may run on over the
    // next columns where their lists have surely ended, so the lists are measured from the right. A list that scrolls keeps to the free columns.
    const wide = (i, y) => { let w = 1; while (w < WIDE && i + w < own.length && (high[i + w] ?? 0) <= y) w++; return w; };
    for (const { i, ol, first } of drawnLists.toReversed()) {
      if (ol.dataset.all) { const w = wide(i, 0); ol.style.setProperty('--w', String(w)); if (w > 1) ol.dataset.wide = '1'; high[i] = first + SCROLLS; continue; }
      high[i] = first; [...ol.children].forEach((li, y) => { const w = wide(i, y + first); li.style.setProperty('--w', String(w)); high[i] += w > 1 ? 1 : 3; if (w > 1) delete li.dataset.tall; });
    }
    const lanes = role(el('div', 'blsteps', nine, el('div', 'bllists', ...cells)), 'cell', { 'aria-colindex': 2, 'aria-colspan': 7 }); lanes.setAttribute('style', `--n:${own.length}`);
    const n = role(el('div', 'blmore', el('div', 'blinner', role(el('div', 'blfacts', ...facts), 'cell', { 'aria-colindex': 1 }), lanes)), 'row'); role(n.children[0], 'presentation'); n.dataset.moreOf = row.id; n.dataset.cat = d.n.dataset.cat; n.id = `bl-${row.id}`; if (fresh) n.dataset.fresh = '1';
    n.addEventListener('click', (ev) => ev.stopPropagation()); const first = n.querySelector('[data-step]') ?? n.querySelector('[data-rest]'); first?.setAttribute('tabindex', '0'); return n;
  };
  // The long lists that are open: each stands where it was, one that has just opened at its newest.
  const longLists = (d) => [...d.more?.querySelectorAll('[data-list]') ?? []].map((c) => [`${d.row.id} ${c.dataset.list}`, c.querySelector('ol')]).filter(([, ol]) => ol.dataset.all);
  const standLists = (d) => { for (const [id, ol] of longLists(d)) ol.scrollTop = kept.tops.get(id) ?? ol.scrollHeight ?? 0; };
  // Draw the steps again where they are: the place of the long lists and the focused step stay.
  const redo = (d, focus = null) => {
    if (!d.more) return; const a = document.activeElement; const key = focus ?? (a && d.more.contains(a) ? a.dataset.key : null);
    for (const [id, ol] of longLists(d)) kept.tops.set(id, ol.scrollTop ?? 0);
    const next = drawMore(d, false); if (!d.more.parentNode) { d.more = next; return; } /* its group is folded: fill() places it */ d.more.parentNode.insertBefore(next, d.more); d.more.remove(); d.more = next;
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
  const stopAt = (d) => { for (const x of byId.values()) for (const b of [x.name, x.go]) b.setAttribute('tabindex', x === d ? '0' : '-1'); if (d) kept.stop = d.row.id; };

  // The heads, with how many branches stand there now; then the groups
  const box = el('div', 'bllanes'); box.dataset.testid = 'stages-view'; box.dataset.by = byAction ? 'action' : 'project'; const table = role(el('div', 'bltable'), 'table', { 'aria-label': 'Branches by step', 'aria-colcount': 8 }); box.append(table); kept.box = box;
  const branches = (n) => (n === 1 ? '1 branch' : `${n} branches`); const groups = [];
  // Delta 2026-12-31 (T-0402, D21): by project a project holds its open rows; one Finished group after the last project holds the done ones, newest first.
  if (byAction) groups.push(...groupsOf(rows, now)); else { for (const row of rows.filter((x) => endedOf(x) == null)) { const last = groups.at(-1); if (last?.label === row.repo) last.rows.push(row); else groups.push({ label: row.repo, rows: [row] }); } const fin = rows.filter((x) => endedOf(x) != null && !archivedOnly(x)).sort((a, b) => lastAt(b) - lastAt(a)); if (fin.length) groups.push({ ...GROUPS.find((x) => x.id === 'finished'), rows: fin }); const tags = rows.filter(archivedOnly); if (tags.length) groups.push({ id: 'archived', label: 'Archived only', tip: 'Branches that exist only as an archive tag', tags: true, rows: tags }); } // R25: by project the archive-tag rows stand once, at the end (not per project)
  // Delta 2026-12-30 (T-0397, R19): a group shows its newest FINISHED rows (30); the rest stands behind "n more finished", which opens them in place and stays open over a new drawing.
  for (const g of groups) {
    g.total = g.tags || g.id === 'archived' ? opts.archived ?? g.rows.length : g.rows.length; g.all = g.rows; g.key = g.id ?? g.label; const done = g.rows.filter((r) => endedOf(r) != null); // C5: the number of Archived only is the desk's, when no pick cuts the rows
    if (done.length > FINISHED && !kept.wide.has(g.key) && (!byAction || g.id === 'finished' || g.id === 'archived')) { const keep = new Set([...done].sort((a, b) => lastAt(b) - lastAt(a)).slice(0, FINISHED)); g.rest = done.filter((r) => !keep.has(r)); g.rows = g.rows.filter((r) => endedOf(r) == null || keep.has(r)); }
  }
  /* by project only the last group, Archived only, has a fold: the same head and the same kept key as in the rows by action */
  const shut = (g) => Boolean(g.id) && folded.has(g.id); const heads = COLS.map((id, i) => { const n = role(el('div', 'blcol', STEPS[id].name), 'columnheader', { 'aria-colindex': i + 3 }); n.title = STEPS[id].tip; return n; });
  const inSight = () => { drawn = groups.flatMap((g) => (shut(g) ? [] : g.ds)); };
  // The rows of a folded group are drawn when it opens.
  const fill = (g) => { g.ds ??= g.rows.map(drawRow); for (const d of g.ds) { g.body.append(d.n); if (d.more) g.body.append(d.more); } if (g.restLine) g.body.append(g.restLine); };
  const openRest = (g) => { kept.wide.add(g.key); const extra = g.rest; g.rest = []; g.rows = [...g.rows, ...extra]; g.restLine?.remove(); g.restLine = null; if (g.ds) { const more = extra.map(drawRow); g.ds.push(...more); const at = (d) => g.all.indexOf(d.row); g.ds.sort((a, b) => at(a) - at(b)); for (const d of g.ds) { g.body.append(d.n); if (d.more) g.body.append(d.more); } inSight(); more[0]?.name.focus({ preventScroll: true }); } }; // C7: the rows opened by "more" stand where the next drawing puts them
  for (const g of groups) {
    const count = el('span', 'blcount', String(g.total)); let line;
    if (g.id) {
      line = button('blgroup', `g:${g.id}`, svg('blchevron', '0 0 24 24', 'M9 6l6 6-6 6'), el('span', 'bllabel', g.label), ' ', count); line.dataset.group = g.id; line.title = g.tip; line.setAttribute('aria-expanded', String(!shut(g))); g.head = line;
      line.addEventListener('click', () => {
        const on = !shut(g); if (on) folded.add(g.id); else folded.delete(g.id); line.setAttribute('aria-expanded', String(!on)); if (on) { for (const d of g.ds ?? []) { d.n.remove(); d.more?.remove(); } g.restLine?.remove(); } else { fill(g); for (const d of g.ds) standLists(d); }
        inSight(); if (!drawn.some((d) => d.row.id === kept.stop)) stopAt(drawn[0]); else stopAt(byId.get(kept.stop)); box.mark(box.shown ?? null); opts.onFold?.(g.id, on);
      });
    } else line = el('div', 'blgroup', square(g.label), el('span', 'bllabel', g.label), ' ', count);
    g.body = role(el('div', 'blbody', role(el('div', 'blgroupline', role(el('div', '', line), 'rowheader', { 'aria-colspan': 8 })), 'row')), 'rowgroup', { 'aria-label': `${g.label}, ${branches(g.total)}` });
    if (g.rest?.length) { const b = button('blmorefin', `m:${g.key}`, g.id === 'archived' ? `${g.rest.length} more` : `${g.rest.length} more finished`); b.addEventListener('click', () => openRest(g)); g.restLine = role(el('div', 'blgroupline blmorefinline', role(el('div', '', b), 'rowheader', { 'aria-colspan': 8 })), 'row'); }
    if (!shut(g)) fill(g);
  }
  inSight();
  table.append(role(el('div', 'blheads', role(el('div', 'blcorner', 'Branch'), 'columnheader', { 'aria-colindex': 1 }), role(el('div', 'blwhere', 'Where it is and what is next'), 'columnheader', { 'aria-colindex': 2 }), ...heads, role(el('div', 'blend', el('span', 'blsaid', 'Open')), 'columnheader', { 'aria-colindex': 8 })), 'row'), ...groups.map((g) => g.body));
  stopAt(drawn.find((d) => d.row.id === kept.stop) ?? drawn[0]);

  // Keys: Up and Down go from branch to branch, Right opens a row and then goes to its steps, Left closes it; Enter and Space are the button's own.
  box.addEventListener('focusin', (ev) => { const d = drawn.find((x) => x.name === ev.target || x.go === ev.target); if (d) { stopAt(d); return; } const own = drawn.find((x) => x.more?.contains(ev.target)); if (own && ev.target.dataset?.key) hold(ev.target, own.more); });
  box.addEventListener('keydown', (ev) => {
    if (ev.altKey || ev.ctrlKey || ev.metaKey) return; const t = ev.target; const g = groups.find((x) => x.head && x.head.contains(t));
    if (g) { const to = ev.key === 'ArrowDown' ? drawn.find((x) => groups.findIndex((y) => y.ds?.includes(x)) >= groups.indexOf(g)) : null; if (to) { ev.preventDefault?.(); ev.stopPropagation?.(); stopAt(to); to.name.focus({ preventScroll: true }); to.name.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); } else if (ev.key === (shut(g) ? 'ArrowRight' : 'ArrowLeft')) { ev.preventDefault?.(); g.head.click(); } return; }
    const d = drawn.find((x) => x.n.contains(t) || x.more?.contains(t)); if (!d) return; const inside = d.more?.contains(t); const eat = () => { ev.preventDefault?.(); ev.stopPropagation?.(); };
    if (ev.key === 'Escape') { if (!d.more || box.dataset.window) return; eat(); fold(d); stopAt(d); d.name.focus({ preventScroll: true }); return; } // with a window open Esc is the window's
    const go = (b) => { if (!b) return; eat(); b.focus({ preventScroll: true }); b.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); };
    if (inside) {
      const lists = [...d.more.querySelectorAll('[data-list]')].map((c) => [...c.querySelectorAll('button')]); const x = lists.findIndex((l) => l.includes(t)); if (x < 0) return; const y = lists[x].indexOf(t); const near = (l) => l?.[Math.min(y, l.length - 1)];
      if (ev.key === 'ArrowUp' && !y) { stopAt(d); go(d.name); return; }
      const to = { ArrowDown: lists[x][y + 1], ArrowUp: lists[x][y - 1], ArrowRight: near(lists[x + 1]), ArrowLeft: near(lists[x - 1]), Home: lists[x][0], End: lists[x].at(-1) }[ev.key]; if (to) { hold(to, d.more); go(to); } else if (ev.key.startsWith('Arrow')) eat(); return;
    }
    const i = drawn.indexOf(d); if (ev.key === 'ArrowRight') { if (d.row.state === 'gone') return; if (!d.more) { eat(); unfold(d, true); } else go(d.more.querySelector('[data-step]')); return; } if (ev.key === 'ArrowLeft') { if (d.more) { eat(); fold(d); } return; }
    const to = { ArrowDown: drawn[i + 1], ArrowUp: drawn[i - 1], Home: drawn[0], End: drawn.at(-1) }[ev.key]; if (to) { stopAt(to); go(to.name); }
  });

  // A new drawing stands where the last one stood, before it is painted.
  const settle = () => { box.scrollTop = kept.top; box.scrollLeft = kept.left; for (const d of drawn) standLists(d); aside(); }; const aside = () => { if (box.scrollLeft > 0) box.dataset.aside = '1'; else delete box.dataset.aside; };
  let ready = false; box.addEventListener('scroll', () => { aside(); if (ready && box.isConnected !== false) { kept.top = box.scrollTop; kept.left = box.scrollLeft; } });
  box.addEventListener('scroll', (ev) => { if (!ready || ev.target === box) return; for (const d of drawn) for (const [id, ol] of longLists(d)) if (ol === ev.target) kept.tops.set(id, ol.scrollTop); }, true); // a scroll inside does not come up by itself
  Promise.resolve().then(() => { settle(); ready = true; });
  box.mark = (id) => { box.shown = id; if (id) box.dataset.window = '1'; else delete box.dataset.window; for (const d of byId.values()) if (d.row.id === id) d.n.dataset.current = '1'; else delete d.n.dataset.current; };
  box.mark(opts.current ?? null); return box;
}

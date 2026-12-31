// Delta 2026-12-22 (T-0208): the Branches page. The project tags (branch-tags.js) and the categories (branch-cats.js), the dial of
// all branches (branch-dial.js), the same branches as rows of stages (branch-lanes.js), with zoom and pan (branch-zoom.js) and the legend in its corner (branch-legend.js), a detail window on the left (branch-detail.js) and a slot on the right. Owner 12-22: "where the branches are and what state they are in, where are they stuck".
// Delta 2026-12-23 (T-0223): a merged branch that waits for the deploy is in sight like one in work; a complete one stays in sight while the desk says `recent`
// (24 hours, counted there), then only "Finished n" shows it. Owner 12-23: "should disapper in next 24 hrs".
// Delta 2026-12-24 (T-0235): on the circle the chip "Done (48 h)" replaces "Finished n", off at first; Stages keeps its own. A tick of the circle opens its run.
// The hover card starts with the description of the branch, and the rows of Stages have the same card. Owner 12-24: "I should be able to toggle see and unsee them".
// Delta 2026-12-25 (T-0277): the third view is removed. Two views stay, Stages and Dial; a kept choice of the removed one opens the Dial.
// Delta 2026-12-30 (T-0397, owner 12-30 "on dev desk I need to abeable to see the last 7 days branche s"): one window switch (Today, 7 days, 30 days, All; 7 days at first) replaces Show quiet, Show older, Finished n and Done (48 h). The page asks `?window=`; rows and done are one set (inWindow), Stages and the Dial show it; a gone row (deleted or archived) is grey with its date.
// Delta 2026-12-31 (T-0402, D20, D21): the window is one drop-down (1, 2, 3, 7, 14, 30 days, All; a kept `today` opens as 1 day) and a toggle "Show done" (off at first, kept) hides the finished branches and their numbers; Stages and the Dial draw the same set.
// Every text goes in with textContent. Nothing here writes to the desk; the chosen tag and category and the favourites are kept in this browser.

import { doneInto, drawDial, kindMark, KINDS, kindOf, lastAt, shotWords } from './branch-dial.js';
import { DIAL_RINGS } from './branch-rings.js';
import { drawLanes, plainOf } from './branch-lanes.js';
import { archivedOnly, ciLess, endedOf, GROUPS, isComplete, KEY_LINES, KEY_SIGNS, milestonesOf, missedOf, pointsOf, sentenceOf, signOf, STAGE_NAMES, STEPS, whenWords } from './branch-progress.js';
import { attachZoom } from './branch-zoom.js';
import { drawTags } from './branch-tags.js';
import { drawCats, KIND_WORDS } from './branch-cats.js';
import { EVENT_KINDS, keyOf, point as pointMark, roundWord, STEP_ROLES, stepCount } from './branch-graph.js';
import { countWords, drawLegend, foldTitle, legendBox, RUN_NAMES, runCount, runMark, runTitle, SHAPE_WORDS } from './branch-legend.js';
import { drawDetail } from './branch-detail.js';
import { originLegend, wordsFor } from './branch-origin.js'; // Delta 2026-12-26 (T-0297): the ring of where each branch was pulled from; 12-29 (T-0392): the legend has one line per source

const KEY = 'desk-branches';
const READING_MS = 5000;
const SVG = 'http://www.w3.org/2000/svg';
const STATES = { here: 'here now', bad: 'failed', stuck: 'waiting 2 h+', run: 'running', check: 'finished', ahead: 'not reached yet' }; // what the marks on a line say
const VIEWS = [['stages', 'Stages'], ['dial', 'Dial']]; // the same branches as rows, as a circle
const GONE = { yard: 'dial' }; // a view that is no longer there opens the circle
const FOLDED = ['base', 'archived']; // the groups of the Stages view that start folded; Delta 2026-12-30 (T-0397, R15): Quiet is in sight, the window already limits it
// Delta 2026-12-31 (T-0402, D20): the window is one drop-down: 1, 2, 3, 7, 14, 30 days and All (7 first); "1 day" is the last 24 hours. A kept `today` of the old buttons opens as 1 day.
export const WINDOWS = Object.freeze([['1', '1 day'], ['2', '2 days'], ['3', '3 days'], ['7', '7 days'], ['14', '14 days'], ['30', '30 days'], ['all', 'All']]); // the id is also the value of ?window=
export const DEFAULT_WINDOW = '7'; export const DIAL_UNFINISHED = 150; export const DIAL_ALL = 90; // R19: the newest unfinished on the circle, the total while finished ones are added, the finished rows of Stages before "n more finished"
// The events in plain words, for the legend and the card; what is not here has its word in EVENT_KINDS.
const EVENTS = { cut: 'started', pull: 'took in', pr: 'pull request', passed: 'tests passed', failed: 'tests failed', cancelled: 'tests cancelled', running: 'tests running' };
const eventWord = (k) => (Object.hasOwn(EVENTS, k) ? EVENTS[k] : EVENT_KINDS[k].word);
const CARD = 8; // lines of a clubbed point in the card
const NEAR = 8; // px on the screen: this near to a point is on it
const LETTERS = 1.5; // from this zoom on the steps show their letter
const PICKS = { open: ['Being built', 'Work goes on, or a check is running'], closed: ['Closed', 'Branches whose pull request was closed without a merge'], missing: ['', 'Branches without the pictures they owe'], about: ['', 'Branches with a short name or without a description'] }; // a state of the row; missing: fewer pictures than features
const missing = (row) => row.shots?.state === 'missing' && row.state !== 'merged';
const NAMELESS = 'name or description missing'; const RESTS = 250; // ms a pointer stands on a name of Stages before its card comes

const two = (n) => String(n).padStart(2, '0');
const clock = (ms) => { if (ms == null) return ''; const d = new Date(ms); return `${two(d.getHours())}:${two(d.getMinutes())}`; };
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const stamp = (ms) => { if (ms == null) return ''; const d = new Date(ms); return `${d.getDate()} ${MONTH[d.getMonth()]} ${clock(ms)}`; };

export function fmtSince(at, now) {
  if (at == null || now == null) return '';
  const m = Math.floor((now - at) / 60000);
  if (m < 1) return 'now';
  return m < 60 ? `${m} m` : m < 2880 ? `${Math.floor(m / 60)} h` : `${Math.floor(m / 1440)} d`;
}
// first: the view of a person who never chose one. Before 12-22 the page kept "dial" with every press on a tag, so a kept "dial" counts
// only with viewPicked; a kept "stages" was always a choice.
export function readStore(storage, first = 'dial') {
  const out = { v: 1, fav: [], tag: null, cat: null, fold: false, win: DEFAULT_WINDOW, view: first, viewPicked: false, by: 'action', folds: {} }; // tag: the chosen project, cat: the chosen category; null = All; fold: the legend is folded; win: the window of the branches (WINDOWS), bad or missing = 7 (T-0397; the old keys done and done48 are ignored); view: dial or stages; by: how the rows are grouped, action or project; folds: group -> folded, as the person left it
  try {
    const s = JSON.parse(storage?.getItem(KEY) ?? 'null');
    if (s?.v === 1) {
      if (Array.isArray(s.fav)) out.fav = [...new Set(s.fav.filter((x) => typeof x === 'string'))]; if (typeof s.tag === 'string') out.tag = s.tag; if (KINDS.includes(s.cat)) out.cat = s.cat; out.fold = s.fold === true; if (s.showDone === true) out.showDone = true; { const w = s.win === 'today' ? '1' : s.win; if (typeof w === 'string' && WINDOWS.some(([id]) => id === w)) out.win = w; }
      const view = s.viewPicked === true && typeof s.view === 'string' && Object.hasOwn(GONE, s.view) ? GONE[s.view] : s.view; // Delta 2026-12-25 (T-0277): a kept choice of the removed view
      if (view === 'stages' || (view === 'dial' && s.viewPicked === true)) { out.view = view; out.viewPicked = true; } if (s.by === 'project') out.by = 'project';
      for (const [id, on] of Object.entries(s.folds ?? {})) if (typeof on === 'boolean' && GROUPS.some((g) => g.id === id)) out.folds[id] = on;
    }
  } catch { /* storage blocked or a bad value: start clean */ }
  return out;
}
export function writeStore(storage, value) { try { storage?.setItem(KEY, JSON.stringify(value.viewPicked ? value : { ...value, view: undefined })); } catch { /* works, not kept */ } }

// One question per row: the same id with the same key gets the answer it had. A failure is not kept; an answer that says something
// was not read is asked again, once a minute at most.
export function keepLast(ask, clock = Date.now) {
  let last = null;
  const get = (id, key) => {
    if (last?.id !== id || last.key !== key || (last.partial && clock() - last.at >= 60_000)) {
      const mine = last = { id, key, at: clock(), partial: false, answer: Promise.resolve(ask(id)) };
      mine.answer.then((v) => { mine.value = v; mine.partial = Boolean(v?.unread?.length); }, () => { if (last === mine) last = null; });
    }
    return last.answer;
  };
  get.known = (id) => (last?.id === id ? last.value : null) ?? null; get.forget = () => { last = null; }; return get;
}

// One point of a branch on the dial, as the card says it. trail.git: [kind, second, x]; trail.steps: [role, second, ms, state, model, who] (who: the agent's name, only when the desk has one).
// events: what the window knows of the branch, when it is open.
const span = (ms) => { const m = Math.round(ms / 60000); return m < 1 ? 'under 1 m' : m < 60 ? `${m} m` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} m` : ''}`; };
const big = (word) => word[0].toUpperCase() + word.slice(1);
// inside: the places in the trail that a fold stands for; what the answer left out is of a kind nobody knows here.
export function pointWords(trail, { lane, i, kind, count = 0, inside = [] }, now, events = []) {
  if (count > 0) { const what = lane === 'work' ? 'agent step' : inside.length === count && inside.every((n) => trail?.git?.[n]?.[0] === 'commit') ? 'commit' : 'point'; return { word: `${count} older ${what}${count === 1 ? '' : 's'}`, at: null, note: '', mark: { kind: 'commit' } }; }
  const q = (lane === 'work' ? trail?.steps : trail?.git)?.[i]; const at = q?.[1] == null ? null : q[1] * 1000;
  if (lane === 'work') {
    const [role = kind, , ms, state, model, who] = q ?? []; const long = state === 'running' ? now - at : ms; const known = Object.hasOwn(STEP_ROLES, role ?? '') ? STEP_ROLES[role].word : big(String(role || 'step'));
    return { word: known, at, note: [who, state, model, at != null && long != null && long >= 0 ? span(long) : ''].filter(Boolean).join(', '), mark: { role, state } }; // Δ 2026-12-29 (T-0389): the agent's name first
  }
  const x = q?.[2]; const e = at == null ? null : events.find((v) => v.kind === kind && Math.floor(v.at / 1000) === q[1]); const mark = { kind, result: x }; const look = EVENT_KINDS[keyOf(mark)].word;
  const word = kind === 'ci' ? `${STEPS.ci.name} ${look}` : kind === 'pr' ? `${STEPS.pr.name}${x != null ? ` #${x}` : ''}` : Object.hasOwn(EVENT_KINDS, kind) ? big(eventWord(kind)) : big(String(kind || 'point'));
  return { word, at, note: e ? [e.run?.name, e.subject || e.note || e.pr?.title].filter(Boolean).join(', ') : '', mark };
}

// A point of the dial or the rows, as the card says it: point is one of pointsOf(row) (branch-progress.js). One event reads as itself;
// several as a heading and a line each, the newest first.
const many = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
export function clubWords(row, point, now, events = []) {
  const one = (e) => pointWords(row.trail, { lane: point.lane, i: e.i, kind: e.kind }, now, events); const cell = row.cells?.[point.stage]; const count = (kind) => point.items.filter((e) => e.kind === kind).length;
  if (point.n === 1 && point.items.length === 1) return { ...one(point.items[0]), lines: [], more: 0 };
  const pulls = count('pull') + count('rebase'); const pushes = count('push'); const pr = point.items.findLast((e) => e.kind === 'pr'); const steps = point.lane === 'work';
  const word = steps ? `${point.fold ? `${point.fold} rounds of agent work` : roundWord(point.items.map((e) => e.kind))}, ${stepCount(point.n)}` : point.kind === 'commit' || point.kind === 'pull' ? big([point.n - pulls > 0 ? many(point.n - pulls, 'commit') : '', pulls ? `took in ${pulls}` : ''].filter(Boolean).join(', '))
    : point.kind === 'pr' ? [`${STEPS.pr.name} ${pr?.x ? `#${pr.x}` : plainOf(cell?.word ?? '')}`.trim(), pushes ? many(pushes, 'push').replace(/pushs$/, 'pushes') : ''].filter(Boolean).join(', ') : point.kind === 'push' ? many(point.n, 'push').replace(/pushs$/, 'pushes')
    : point.kind === 'ci' ? [`${STEPS.ci.name} ${EVENT_KINDS[keyOf({ kind: 'ci', result: point.result })].word}`, point.items.length > 1 ? many(point.n, 'run') : ''].filter(Boolean).join(', ') : point.kind === 'merge' ? `Merged${row.doneIn ? ` into ${row.doneIn}` : ''}` : point.kind === 'deploy' ? STEPS.live.name : cell?.word ? plainOf(cell.word) : big(point.kind);
  const newest = point.items.toReversed(); const lines = point.items.length > 1 ? newest.slice(0, CARD).map(one) : [];
  return { word, at: point.at, note: point.items.length ? '' : cell?.note ?? '', mark: steps ? { role: point.role, state: point.state } : { kind: point.kind, result: point.result }, lines, more: point.items.length ? point.n - Math.max(1, lines.length) : 0 };
}

const maker = (document) => {
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const svg = (tag, attrs) => { const n = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; };
  const icon = (cls, ...ds) => { const s = svg('svg', { class: cls, viewBox: '0 0 24 24', 'aria-hidden': 'true' }); for (const d of ds) s.append(svg('path', { d })); return s; };
  // One mark per tone: colour and shape together. Merge and camera are Lucide drawings.
  const mark = (tone) => {
    const g = el('span', 'brg'); g.dataset.g = tone; g.setAttribute('aria-hidden', 'true');
    if (tone === 'camera') g.append(icon('brcamsign', 'M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z', 'M12 10a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'));
    if (tone === 'funnel') g.append(icon('brmerge', 'M22 3H2l8 9.46V19l4 2v-8.54L22 3z')); // a filter
    if (tone === 'check') g.append(icon('brmerge', 'M4 12.5l5.5 5.5L20 6.5'));
    if (tone === 'closed' || tone === 'clear') g.append(icon('brmerge', 'M6 6l12 12', 'M18 6L6 18'));
    if (tone === 'merge') g.append(icon('brmerge', 'M18 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', 'M6 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', 'M6 21V9a9 9 0 0 0 9 9'));
    return g;
  };
  return { el, mark };
};

export function mountBranches({ document, root, tab, count, api, shot, watching = () => true, storage, win = globalThis, openTicket, side = null, firstView = 'dial', address = null }) {
  // Delta 2026-12-29 (T-0326): address = the tab's part of the address (nav.for('branches'), public/address.js); null in unit tests. A person's press writes it;
  // NAV's own opening and shutting (byNav) and hide(), a redraw and a poll write nothing. The id is the row id, never the name.
  let byNav = 0; let first = null; // first: the read that show() gave
  const { el, mark } = maker(document);
  const button = (cls, text, key) => { const b = el('button', cls, text); b.setAttribute('type', 'button'); if (key) b.dataset.key = key; return b; };
  const later = (f, ms) => { const t = (win?.setTimeout ?? globalThis.setTimeout).call(win ?? globalThis, f, ms); t?.unref?.(); return t; };
  const cancel = (t) => (win?.clearTimeout ?? globalThis.clearTimeout).call(win ?? globalThis, t);

  const kept = readStore(storage, firstView);
  // Delta 2026-12-25 (T-0277): a kept choice of a view that is gone is written back at once as the view it opens now; nothing else of the store changes.
  try { const was = JSON.parse(storage?.getItem(KEY) ?? 'null'); if (was?.v === 1 && was.viewPicked === true && typeof was.view === 'string' && Object.hasOwn(GONE, was.view)) writeStore(storage, kept); } catch { /* storage blocked or a bad value: nothing to write back */ }
  // Delta 2026-12-30 (T-0397, R22): a kept store with a bad window is written back clean at once (a store that only lacks win, or holds an old key, is left as it is; the old keys are ignored); a person who never kept anything leaves nothing.
  try { const was = JSON.parse(storage?.getItem(KEY) ?? 'null'); if (was?.v === 1 && (was.win !== undefined && was.win !== kept.win)) writeStore(storage, kept); } catch { /* storage blocked or a bad value: nothing to write back */ }
  let view = null; let drawnKey = null; let shown = false; let paused = false; let timer = null; let inflight = null;
  let err = false; let goodAt = null; let note = ''; let drawn = new Set();
  let only = null; /* action: what a person must do; else a state of the row, or missing */ let idle = false; let winOnce = null; let pending = false; // one row state; the empty projects too; winOnce: a window that only this opening uses (an id of NAV that is not in the kept window reads All once, never saved)
  let moved = new Set(); const stood = new Map(); let size = ''; let given = false; // what moved since the last answer; the drawn space; focus the page gave back
  let moving = false; let zoomed = false; let follow = null; let keyed = false; let seat = null; let look = ''; let pressed = null; // the picture moves, by zoom; the name whose card comes when it stands again; the keys chose the lit one; where the pointer rests; the picture, and the one the legend was pressed in
  let open = null; let waiting = false; // open: { id, stage, from, detail }

  // The frame stays; only its insides are drawn again.
  root.className = `${root.className} branches`.trim();
  const views = el('div', 'brviews'); const wins = el('div', 'brwins'); const tags = el('div', 'brtagrow'); const cats = el('div', 'brcatrow'); const pick = el('div', 'brpicks'); const top = el('div', 'brtop'); top.append(views, wins, tags, pick);
  const bar = el('div', 'brbar'); const chips = el('div', 'brchips'); const live = el('span', 'brupdated'); live.setAttribute('aria-live', 'polite');
  const chip = button('brmorechip', null, 'x:fin'); chip.hidden = true; chip.addEventListener('click', () => { setView('stages'); }); // R19: on the circle, "n more finished" opens Stages; it stands in the bar, never over a name
  const trouble = el('span', 'brtrouble'); const cut = el('span', 'brcut'); cut.hidden = true; const attn = el('span', 'brattn'); attn.hidden = true; tab?.append(attn); // cut: "400 newest shown, n more are older"; attn: the mark in the tab, what needs a person, all dates (R14)
  // More: what is not needed every day. It stays the same node, so it stays open over a new drawing.
  const more = el('details', 'brmore'); const moreHead = el('summary', 'brmorehead', 'More'); moreHead.dataset.key = 'x:more'; const moreBox = el('div', 'brmorebox'); const picks = el('div', 'brmorepart'); more.append(moreHead, moreBox);
  const byBtn = button('link', 'Group by project', 'x:by'); const idleBtn = button('link', null, 'x:idle'); moreBox.append(byBtn, idleBtn, picks, chips);
  bar.append(cats, live, chip, cut, trouble, more);
  // Under 1500 px both head rows share one line (branches.css, data-narrow): the categories stand in More, and its button names a chosen one.
  const narrow = () => win?.matchMedia?.('(max-width: 1499px)')?.matches === true;
  const place = () => { const on = narrow(); if (on) { root.dataset.narrow = '1'; if (!moreBox.contains(cats)) moreBox.prepend(cats); } else { delete root.dataset.narrow; if (cats.parentNode !== bar) bar.prepend(cats); } howCats.hidden = !on; moreHead.textContent = on && kept.cat ? `More: ${KIND_WORDS[kept.cat]}` : 'More'; };
  // The key line of all views. What must stay the longest stands first: the signs, the sentence of the view, then the categories, when their tags are in More.
  const how = el('div', 'brhow'); const howLine = el('span', 'brhowline'); const howRings = el('span', 'brhowrings', `Rings: ${DIAL_RINGS.slice(0, 4).map((q) => `${q.n} ${q.name}`).join(', ')}`); howRings.hidden = true; const howCats = el('span', 'brhowcats'); const keyItem = (cls, sign, word) => { const k = el('span', cls); k.append(sign, el('span', '', word)); return k; };
  how.append(...KEY_SIGNS.map(([sign, word]) => keyItem('brhowkey', mark(sign), word)), howLine, howRings, howCats);
  const body = el('div', 'brbody'); const scroller = el('div', 'brscroll'); scroller.dataset.testid = 'scrollport'; const rowsBox = el('div', 'brrows'); rowsBox.hidden = true; body.append(scroller, rowsBox); const empty = el('p', 'brempty');
  const card = el('div', 'brcard'); card.setAttribute('role', 'tooltip'); card.hidden = true;
  const head = el('div', 'brhead'); head.append(top, bar); root.append(head, how, body, card); place();
  const zoom = attachZoom(scroller, { document, win, onMove, covered });
  const lift = (px) => { if (px) legend.style.setProperty('bottom', `${12 + px}px`); else legend.style.removeProperty('bottom'); }; // 12: branch-legend.css
  // The legend names what is on the dial now: the states of the newest points, the kinds of event, the steps.
  let legend = null; let listed = null;
  const drawKeys = (items) => {
    const now = items.map(([key]) => key).join(); if (now === listed) return; listed = now; const marks = new Map(items.map(([key, , make]) => [key, make]));
    const next = drawLegend({ folded: kept.fold }, { document, mark: (key) => marks.get(key)(), items, onFold: (on) => { kept.fold = on; pressed = look; lift(0); writeStore(storage, kept); } });
    if (legend) legend.remove(); legend = next; scroller.append(legend);
  };
  // The ring of origins (branch-origin.js): only the signs that are on the dial now.
  const originKeys = (rows, dial) => originLegend(document, dial); // Delta 2026-12-29 (T-0392): one line per source on the circle, with its swatch
  const keysOf = (rows, dial) => {
    // Only what is drawn has a line: the kinds of the points, and the runs by the shape of their marks.
    const has = new Set([...dial.querySelectorAll('[data-kind]')].filter((n) => !n.classList.contains('brtick') || n.dataset.kind !== 'ci').map((n) => n.dataset.kind)); const shapes = new Set([...dial.querySelectorAll('.brtick')].map((n) => n.dataset.shape));
    const states = new Set(['here']); const cats = new Set(); const kinds = new Set(); const roles = new Set();
    for (const row of rows) {
      const m = milestonesOf(row, view.now); cats.add(kindOf(row)); if (STATES[m.sign]) states.add(m.sign); if (has.has('next') && m.list.some((q) => q.state === 'ahead')) states.add('ahead');
      for (const q of pointsOf(row)) if (q.lane === 'work') roles.add(q.role); else if (has.has(q.kind)) kinds.add(keyOf({ kind: q.kind, result: q.result }));
    }
    const result = { passed: 'success', failed: 'failure', cancelled: 'cancelled', running: 'running' };
    return [...Object.keys(STATES).filter((k) => states.has(k)).map((k) => [k, STATES[k], () => mark(k)]), ...KINDS.filter((k) => cats.has(k)).map((k) => [`k:${k}`, KIND_WORDS[k], () => kindMark(document, k, `--bc-${k}`)]),
      ...Object.keys(EVENT_KINDS).filter((k) => kinds.has(k)).map((k) => [`g:${k}`, eventWord(k), () => pointMark(document, result[k] ? { kind: 'ci', result: result[k] } : { kind: k })]),
      ...Object.keys(STEP_ROLES).filter((k) => roles.has(k)).map((k) => [`s:${k}`, STEP_ROLES[k].word, () => pointMark(document, { role: k, state: 'done' }, false, true)]),
      ...Object.keys(SHAPE_WORDS).filter((k) => shapes.has(k)).map((k) => [`r:${k}`, SHAPE_WORDS[k], () => runMark(document, k)]), ...originKeys(rows, dial)];
  };
  drawKeys([]); legend.hidden = true;

  const repos = () => {
    const list = view?.repos ?? []; const by = new Map(list.map((r) => [r.name, r]));
    return [...kept.fav.filter((n) => by.has(n)).map((n) => by.get(n)), ...list.filter((r) => !kept.fav.includes(r.name))];
  };
  const chosen = () => view?.repos?.find((r) => r.name === kept.tag) ?? null; // a project that is gone reads as All
  const scope = () => (chosen() ? [chosen()] : repos());
  // Delta 2026-12-30 (T-0397, R16): one set. `rows` and `done` of the answer are the branches of the window; an id stands once, the finished copy (done) first.
  const listOf = (r) => { const once = new Set(); return [...(r.done ?? []), ...r.rows].filter((x) => !once.has(x.id) && once.add(x.id)); };
  const inWindow = () => (view?.repos ?? []).flatMap(listOf);
  const mainOf = (r) => listOf(r).filter((x) => !archivedOnly(x)); // Delta 2026-12-30 (T-0397, R25): the tab, the tags, the categories and the picks leave the archive-tag rows out
  const hue = (name) => { const i = view.repos.findIndex((r) => r.name === name); return view.repos[i]?.hue ?? Math.max(0, i); };
  // What the views draw: every branch of the window; a pick shows its rows alone. Inside a project the categories stand side by side, the newest movement first.
  const inGroup = (x, r, id) => sentenceOf(whole(x, r), view.now).group === id;
  const one = (k, x, r) => (k === 'missing' ? missing(x) : k === 'about' ? Boolean(x.about?.missing) : k === 'action' ? inGroup(x, r, 'action') : k === 'open' ? inGroup(x, r, 'building') : x.state === k); // the picks: action and open are groups of the Stages view
  const fits = (x, r) => (only ? one(only, x, r) : true);
  const inOrder = (rows) => rows.sort((a, b) => KINDS.indexOf(kindOf(a)) - KINDS.indexOf(kindOf(b)) || lastAt(b) - lastAt(a));
  const ofKind = (x) => !kept.cat || kindOf(x) === kept.cat;
  const grouped = () => inRows() && kept.by === 'action'; // the rows by what to do next
  // The number of a project: what the desk counted for the window (it counts the rows it cut too); a pick counts its own rows. An older desk sends no count: its rows.
  // Delta 2026-12-31 (T-0402, D21): done = endedOf != null. With "Show done" off the numbers leave the done rows out; T - D, since the desk counts the rows it cut too. A pick counts its own visible rows; "Closed" stays whole.
  const isDone = (x) => endedOf(x) != null; const counted = (x) => kept.showDone === true || !isDone(x) || only === 'closed'; // counted: a row the numbers hold
  const doneOf = (r) => r.counts?.window?.done ?? mainOf(r).filter(isDone).length; const sentDone = (r) => mainOf(r).filter(isDone).length;
  const total = (r) => (r.counts?.window?.total == null ? mainOf(r).filter(counted).length : kept.showDone ? r.counts.window.total : Math.max(0, r.counts.window.total - doneOf(r)));
  const showing = (r) => (only ? mainOf(r).filter((x) => fits(x, r) && counted(x)).length : total(r));
  const moreOf = (r) => { const m = r.counts?.window?.more ?? 0; return kept.showDone ? m : Math.max(0, m - (doneOf(r) - sentDone(r))); }; // off: the desk cuts archive-only rows first, then done ones, open ones last, so the open rows cut = more - the done rows cut
  // What a drawing and a sentence need to know of the project: its name, and whether it has CI at all.
  const plain = new Map(); const whole = (row, repo) => { if (!plain.has(repo)) plain.set(repo, ciLess([...repo.rows, ...(repo.done ?? [])].filter((x) => x.state !== 'gone'))); return { ...row, repo: repo.name, ...(plain.get(repo) ? { noCi: true } : {}) }; };
  const picked = () => scope().flatMap((r) => inOrder(listOf(r).filter((x) => fits(x, r) && ofKind(x) && (counted(x) || x.id === open?.id))).map((x) => ({ ...whole(x, r), pale: x.state === 'quiet' })));
  const findRow = (id) => { for (const r of view?.repos ?? []) { const row = r.done?.find((x) => x.id === id) ?? r.rows.find((x) => x.id === id); if (row) return { row: whole(row, r), repo: r }; } return null; };
  const byKey = (key) => { for (const n of root.querySelectorAll('[data-key]')) if (n.dataset.key === key) return n; return null; };

  // Page bar
  const drawBar = () => {
    const kids = [];
    for (const m of view?.machines ?? []) kids.push(el('span', 'brchip', m.at == null ? (m.note ?? `${m.label}: not reporting`) : `${m.label} ${clock(m.at)}`));
    chips.replaceChildren(...kids);
    const text = note || (pending ? 'Reading' : err ? (goodAt ? `Not updated since ${clock(goodAt)}` : 'Not read') : paused ? 'Paused' : goodAt ? `Updated ${clock(goodAt)}` : 'Reading');
    if (live.textContent !== text) live.textContent = text;
    live.title = ['Last read', ...(view?.machines ?? []).map((m) => (m.at == null ? m.note ?? `${m.label}: not reporting` : `${m.label} ${clock(m.at)}`))].join('. ');
    if (err) live.dataset.bad = '1'; else delete live.dataset.bad;
    if (!view?.repos) return;
    const count = (list, f) => list.reduce((k, r) => k + f(r), 0); const sc = scope(); const set = (b, text) => { if (b.textContent !== text) b.textContent = text; };
    const cutN = count(sc, moreOf); cut.hidden = !cutN; if (cutN) set(cut, `${count(sc, (r) => mainOf(r).filter((x) => kept.showDone || !isDone(x)).length)} newest shown, ${cutN} more are older`);
    place(); byBtn.hidden = !inRows(); byBtn.setAttribute('aria-pressed', String(kept.by === 'project')); warn(sc);
  };
  // Delta 2026-12-30 (T-0397, R14, R16): the tab counts the branches of the window (the desk counts the rows it cut too); the mark in it is what needs a person, all dates, and does not move with the window.
  const drawCount = () => {
    const list = view?.repos ?? []; const n = list.reduce((k, r) => k + total(r), 0); const need = list.reduce((k, r) => k + (r.counts?.red ?? 0) + (r.counts?.stuck ?? 0) + (r.counts?.open ?? 0), 0);
    if (count) count.textContent = list.length ? String(n) : '';
    attn.hidden = !need || shown; if (need) { const text = `${need} open, waiting or failed, moved in the last ${view.windowDays ?? 7} days`; attn.dataset.n = String(need); attn.title = text; attn.setAttribute('aria-label', text); } else { delete attn.dataset.n; attn.removeAttribute('title'); attn.removeAttribute('aria-label'); }
  };

  // What was not read, or is old, in a project
  const troubles = (r) => {
    const out = []; const rd = r.read ?? {}; const has = (s) => !(r.na ?? []).includes(s); const off = (what, x) => out.push({ what: `${what} not read`, at: x.at ?? null, why: x.why, unread: true });
    if (rd.git && !rd.git.ok) off('git', rd.git);
    if (rd.gh && !rd.gh.ok && has('pr')) off('GitHub', rd.gh);
    if (rd.remote && !rd.remote.ok && has('pushed')) off('remote', rd.remote);
    if (rd.deploy && !rd.deploy.ok && has('deployed')) off('deploy', rd.deploy);
    if (rd.base?.behindRemote) out.push({ what: `local ${String(rd.base.ref).split('/').pop()} is older than GitHub` });
    return out;
  };
  // One group per kind, with its projects; of several times the oldest. It takes the room the chips leave (branches.css); under
  // 160 px it is a sign with a count. The whole text is always in the tooltip.
  const LEAST = 160;
  function warn(list) {
    const groups = new Map(); let unread = 0;
    for (const r of list) for (const x of troubles(r)) {
      const key = `${x.what}|${x.unread && x.at == null}`; const g = groups.get(key) ?? { ...x, whys: new Set(), names: [] }; groups.set(key, g);
      g.names.push(r.name); if (x.at < g.at) g.at = x.at; if (x.why && x.why !== 'not read yet') g.whys.add(x.why); if (x.unread) unread++;
    }
    const text = [...groups.values()].map((g) => `${g.what}${!g.unread ? '' : g.at == null ? ' yet' : ` since ${clock(g.at)}`}${g.whys.size ? ` (${[...g.whys].join(', ')})` : ''}: ${g.names.join(', ')}`).join('; ');
    trouble.title = text; delete trouble.dataset.short; trouble.textContent = text;
    if (trouble.clientWidth < LEAST && trouble.scrollWidth > trouble.clientWidth) { trouble.dataset.short = '1'; trouble.replaceChildren(mark('stuck'), unread ? `${unread} not read` : 'older'); }
  }

  // First row: the tags, a button for the projects without an active branch, the filters
  const drawTop = () => {
    // One button for what a person must do; the picks that few need are under More.
    const has = (k) => scope().reduce((sum, r) => sum + listOf(r).filter((x) => x.state !== 'merged' && x.state !== 'gone' && one(k, x, r) && ofKind(x)).length, 0);
    const picker = (k, title, ...kids) => { const b = button('brpick', null, `c:${k}`); b.dataset.count = k; b.dataset.state = k; b.title = k === 'action' ? (only === k ? 'Show all' : 'Show only these') : title; b.setAttribute('aria-pressed', String(only === k)); b.append(...kids); return b; };
    const needs = (n) => { const word = el('span'); word.append('Needs action ', el('span', 'brpickn', String(n))); return picker('action', '', mark('funnel'), word, ...(only === 'action' ? [mark('clear')] : [])); };
    const todo = has('action'); if (!todo && only === 'action') only = null;
    pick.replaceChildren(...(todo ? [needs(todo)] : []));
    picks.replaceChildren(...Object.entries(PICKS).flatMap(([k, [word, title]]) => { const c = has(k); if (!c) { if (only === k) only = null; return []; } return [k === 'missing' ? picker(k, title, mark('camera'), el('span', '', `Screenshots missing ${c}`)) : k === 'about' ? picker(k, title, el('span', '', `Name or description missing ${c}`)) : picker(k, title, el('span', '', `${word} ${c}`))]; }));
    const now = chosen()?.name ?? null; const list = repos(); const still = (r) => !showing(r) && !kept.fav.includes(r.name) && r.name !== now; const rest = list.filter(still).length; // idle: nothing in the window
    const row = drawTags({ repos: list.filter((r) => idle || !still(r)).map((r) => ({ name: r.name, hue: hue(r.name), count: showing(r) })), total: list.reduce((k, r) => k + showing(r), 0), chosen: now, fav: kept.fav },
      { document, onPick: setTag, onFav: (names) => { kept.fav = [...names]; writeStore(storage, kept); draw(); } });
    showN.textContent = String(scope().reduce((k, r) => k + doneOf(r), 0)); showBtn.setAttribute('aria-pressed', String(kept.showDone === true));
    idleBtn.hidden = !rest; idleBtn.textContent = idle ? 'Hide idle projects' : `Idle projects ${rest}`;
    tags.replaceChildren(row);
    const counts = Object.fromEntries(KINDS.map((k) => [k, 0])); for (const r of scope()) for (const x of mainOf(r)) if (fits(x, r) && counted(x)) counts[kindOf(x)]++; // the rows sent; with a pick, the pick
    cats.replaceChildren(drawCats({ counts, keep: [], chosen: kept.cat, colour: (k) => `--bc-${k}` }, { document, onPick: setCat })); // the colour of the wedge, the name and the legend
    const says = (n) => (only ? `${n} shown` : many(n, 'branch').replace(/branchs$/, 'branches')); for (const [box, key, n] of [[row, 't', list.reduce((k, r) => k + showing(r), 0)], [cats, 'k', Object.values(counts).reduce((x, y) => x + y, 0)]]) { const b = [...box.querySelectorAll('[data-key]')].find((x) => x.dataset.key === key); if (b) b.title = says(n); }
    howCats.replaceChildren(...KINDS.filter((k) => counts[k]).map((k) => keyItem('brhowcat', kindMark(document, k, `--bc-${k}`), KIND_WORDS[k])));
  };

  const space = () => { const r = scroller.getBoundingClientRect?.() ?? {}; return [Math.max(320, Math.floor((r.width || 960) - covered()) - 2), Math.max(320, Math.floor(r.height || 960) - 1)]; };
  const inRows = () => kept.view === 'stages'; const inDial = () => kept.view === 'dial'; const spread = new Set(); // the rows that are open in the Stages view
  const say = (text, button2 = null) => { chip.hidden = true; if (button2) empty.replaceChildren(text, ' ', button2); else empty.textContent = text; legend.hidden = true; zoom.place(null); if (inRows()) rowsBox.replaceChildren(empty); else scroller.prepend(empty); };
  // The switch between the views. The arrows choose, like in every such row.
  const viewBtns = VIEWS.map(([id, word]) => { const b = button('brview', word, `v:${id}`); b.setAttribute('role', 'radio'); b.addEventListener('click', () => setView(id)); return b; });
  views.setAttribute('role', 'radiogroup'); views.setAttribute('aria-label', 'View'); views.append(...viewBtns);
  views.addEventListener('keydown', (ev) => { const by = ['ArrowRight', 'ArrowDown'].includes(ev.key) ? 1 : ['ArrowLeft', 'ArrowUp'].includes(ev.key) ? -1 : 0; const i = viewBtns.indexOf(ev.target); if (!by || i < 0 || ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey) return; ev.preventDefault(); const to = (i + by + VIEWS.length) % VIEWS.length; setView(VIEWS[to][0]); viewBtns[to].focus(); });
  const showView = () => { VIEWS.forEach(([id], i) => { const on = kept.view === id; viewBtns[i].setAttribute('aria-checked', String(on)); viewBtns[i].setAttribute('tabindex', on ? '0' : '-1'); }); root.dataset.view = kept.view; howLine.textContent = KEY_LINES[kept.view]; scroller.hidden = inRows(); rowsBox.hidden = !inRows(); };
  function setView(id) { kept.viewPicked = true; if (kept.view === id) { writeStore(storage, kept); return; } hideCard(); kept.view = id; writeStore(storage, kept); if (id !== 'stages') rowsBox.replaceChildren(); if (id !== 'dial') { zoom.place(null); legend.hidden = true; } showView(); draw(); }
  showView();
  // Delta 2026-12-30 (T-0397, R21): the window switch, built like the switch of the views (radiogroup, arrows, one tab stop). A press asks the desk again; the page keeps the last answer until the new one is in.
  const windowId = () => winOnce ?? kept.win;
  // Delta 2026-12-31 (T-0402, D20, D21): the window is a native select (as public/activity.js); "Show done" is a toggle that is kept in the browser and asks for nothing.
  const winSel = el('select', 'brwinsel'); winSel.dataset.key = 'x:win'; winSel.setAttribute('aria-label', 'Time window'); for (const [id, word] of WINDOWS) { const o = el('option', '', word); o.value = id; winSel.append(o); }
  winSel.addEventListener('change', () => { setWin(winSel.value); });
  const showBtn = button('brshow', null, 'x:showdone'); const showN = el('span', 'brshown', '0'); showBtn.append('Show done ', showN); showBtn.setAttribute('aria-pressed', 'false');
  showBtn.addEventListener('click', () => setShowDone(!kept.showDone));
  wins.append(winSel, showBtn);
  const showWin = () => { winSel.value = windowId(); };
  function setShowDone(on) { if (on) kept.showDone = true; else delete kept.showDone; writeStore(storage, kept); drawCount(); draw(); }
  function setWin(id) { // M3: a press on the window that is chosen reads again when the last read failed or answered another window
    if (windowId() === id && winOnce == null && !err && (view?.window?.id == null || String(view.window.id) === id)) return undefined; winOnce = null; kept.win = id; writeStore(storage, kept); showWin(); root.dataset.window = id; pending = true; drawBar(); return refresh(); }
  showWin(); root.dataset.window = windowId();
  // The folds that are kept, and what a press opens on top of them: a pick opens every group.
  // Only for that press: a head the person folds meanwhile is in shutNow (group -> was it folded before the press).
  const folded = new Set(GROUPS.map((g) => g.id).filter((id) => kept.folds[id] ?? FOLDED.includes(id))); const shutNow = new Map(); let goTo = null; // goTo: 'top' or a group: where the list stands after the press
  const lifted = () => Boolean(only);
  const foldsNow = () => new Set([...folded].filter((id) => !lifted(id) || shutNow.has(id)));
  const asked = (to) => { shutNow.clear(); goTo = inRows() ? to : null; };
  const onFold = (id, on) => { const before = shutNow.get(id) === true; if (on) shutNow.set(id, folded.has(id)); else shutNow.delete(id); const keep = on || (lifted(id) && before); kept.folds[id] = keep; if (keep) folded.add(id); else folded.delete(id); writeStore(storage, kept); };
  const travel = (list) => { const to = goTo; goTo = null; if (to === 'top') { list.scrollTop = 0; return; } const line = to && [...list.querySelectorAll('.blgroup')].find((x) => x.dataset.group === to); if (line) list.scrollTop += line.getBoundingClientRect().top - list.getBoundingClientRect().top - (list.querySelector('.blheads')?.getBoundingClientRect().height ?? 0); };
  let said = ''; const saying = (rows) => rows.map((x) => sentenceOf(x, view.now).text).join('\n');
  // What a screen reader says of a row; the eye gets the card. The rows of a folded group are drawn when it opens.
  const tellAbout = (list) => { for (const n of list.querySelectorAll('[data-lane-row]')) { const a = findRow(n.dataset.laneRow)?.row.about; const text = a?.text || (a?.missing ? NAMELESS : ''); if (text) n.setAttribute('aria-description', text); } };
  const drawRows = (rows) => {
    said = saying(rows);
    const list = drawLanes(view, rows, { span: windowId(), archived: only || kept.cat || !kept.showDone ? null : scope().reduce((n, r) => (n == null || r.counts?.window?.archived == null ? null : n + r.counts.window.archived), 0), document, win, hue, open: spread, current: open?.id, events, groupBy: kept.by, folded: foldsNow(), onFold: (id, on) => { onFold(id, on); tellAbout(list); }, onOpen: (row, event) => openPanel(row.id, event ?? null, document.activeElement?.dataset?.key ?? `b:${row.id}`) });
    tellAbout(list); empty.remove(); rowsBox.replaceChildren(list); lastEvents.tidy(); if (goTo) Promise.resolve().then(() => travel(list)); // after the list took its old place
  };
  // Delta 2026-12-30 (T-0397, R19): the circle holds the newest unfinished branches (up to DIAL_UNFINISHED) and the newest finished ones while the whole count stays within DIAL_ALL; the chip says how many are left out and opens Stages, which holds them all.
  const dialSet = (rows, keepId = null) => { // C6: the branch that is open stands on the circle, whatever the limits say
    const newest = (a, b) => lastAt(b) - lastAt(a); const live = rows.filter((x) => endedOf(x) == null); const done = rows.filter((x) => endedOf(x) != null);
    const keepLive = live.length > DIAL_UNFINISHED ? new Set([...live].sort(newest).slice(0, DIAL_UNFINISHED)) : null; const room = Math.max(0, DIAL_ALL - (keepLive ? keepLive.size : live.length)); const keepDone = new Set([...done].sort(newest).slice(0, room));
    const shown = rows.filter((x) => x.id === keepId || (endedOf(x) == null ? !keepLive || keepLive.has(x) : keepDone.has(x))); const out = new Set(shown); return { shown, left: rows.length - shown.length, finished: rows.filter((x) => endedOf(x) != null && !out.has(x)).length };
  };
  const drawBody = () => {
    if (!view?.repos?.length) { for (const n of [tags, cats, pick, picks, howCats]) n.replaceChildren(); for (const n of [byBtn, idleBtn]) n.hidden = true; say(view && !view.reading && goodAt ? 'No projects are set up' : err ? 'The branches could not be read' : 'Reading the branches'); return; }
    drawTop(); const rows = picked(); const one = chosen()?.name ?? null; const [width, height] = space(); size = `${width}x${height}`;
    if (!rows.length) { if (!kept.showDone && scope().some((r) => sentDone(r))) { const b = button('brshowhint', 'Show done', 'x:showdone2'); b.addEventListener('click', () => setShowDone(true)); say('No open branch in this time window.', b); } else say('No active branch here'); return; }
    howRings.hidden = true; if (inRows()) { chip.hidden = true; drawRows(rows); for (const x of rows) drawn.add(x.id); moved = new Set(); return; }
    const { shown: drawnRows, left, finished } = dialSet(rows.filter((x) => !archivedOnly(x)), open?.id ?? null); if (!drawnRows.length) { say('No active branch here'); return; } /* R25: the circle does not draw them, its chip does not count them */ const dial = drawDial(view, drawnRows, { document, width, height, zoom: one, hue, moved, animate: (row) => !drawn.has(row.id), open: open?.id });
    for (const x of drawnRows) drawn.add(x.id); moved = new Set(); empty.remove();
    if (left) { chip.textContent = `${left} more${finished === left ? ' finished' : ''}`; chip.title = 'Open Stages: it holds them all'; chip.hidden = false; } else chip.hidden = true;
    const key = [one, kept.cat, only, windowId()].join('|'); look = `${key} ${size}`; zoom.place(dial, { key }); near(); dress(dial); drawKeys(keysOf(drawnRows, dial)); legend.hidden = false; fitLegend(true); howRings.hidden = ![...dial.querySelectorAll('.brringname')].some((n) => /^\d$/.test(n.textContent.trim())); // Delta 2026-12-30 (T-0397): a full circle has room for the numbers alone, so the line above says what they mean
  };
  // The legend never lies over a name: then it folds to its button, also after a pan. A press on the button wins, in that picture.
  // A new drawing also lifts a folded button off a name; a pan does not, so it does not jump under the hand.
  const fitLegend = (drawn = false) => {
    if (legend.hidden || pressed === look) return; const v = scroller.getBoundingClientRect(); const left = v.left + (scroller.clientLeft || 0); const y = v.top + (scroller.clientTop || 0);
    const names = [...scroller.querySelectorAll('[data-row]')].map((n) => n.getBoundingClientRect()); const height = scroller.clientHeight || v.height;
    if (drawn) { // the zoom buttons also stand clear of the names
      const box = zoom.controls; box.style.removeProperty('bottom'); const z = box.getBoundingClientRect(); const over = (up) => names.some((q) => q.left < z.right && q.right > z.left && q.top < z.bottom - up && q.bottom > z.top - up); let up = 0;
      while (up < height / 2 && over(up)) up += 6; if (up && up < height / 2) box.style.setProperty('bottom', `${Math.round(v.bottom - z.bottom + up)}px`);
    }
    const free = (folded, up = 0) => { const b = legendBox({ width: scroller.clientWidth || v.width, height: height - up, count: listed ? listed.split(',').length : 0, folded }); return !names.some((q) => q.left - left < b.right && q.right - left > b.left && q.top - y < b.bottom && q.bottom - y > b.top); };
    const folded = kept.fold || !free(false); legend.fold(folded); if (!folded) lift(0);
    else if (drawn) { let up = 0; while (up < height / 2 && !free(true, up)) up += 6; lift(up < height / 2 ? up : 0); }
  };
  const near = () => { spots = null; const k = zoom.scale(); if (k < 0.99) scroller.style.setProperty('--gl', `${(1 / k).toFixed(2)}px`); else scroller.style.setProperty('--gl', '0px'); if (zoom.scale() >= LETTERS) scroller.dataset.near = '1'; else delete scroller.dataset.near; };
  const reveal = (id) => shown && !inRows() && zoom.reveal(byKey(`b:${id}`));
  const focusBack = (n) => { if (!n) return; given = true; n.focus({ preventScroll: true }); given = false; }; // given back by the page: it lights nothing

  // Draw again; keep the zoom, the place, the open window and the focused control.
  const draw = () => {
    if (tags.querySelector('[data-dragging]')) { waiting = true; return; }
    root.style.setProperty('--br-over', `${Math.round(covered())}px`); // the zoom buttons stand beside the window that lies over the dial
    const a = document.activeElement; const focusKey = a && (body.contains(a) && !open?.detail.el.contains(a) && !slot.contains(a) || top.contains(a) || cats.contains(a) || more.contains(a)) ? a.dataset?.key : null;
    hideCard(); drawBody();
    if (focusKey) focusBack(byKey(focusKey) ?? (/^[fr]:/.test(focusKey) ? byKey(`b:${focusKey.split(':')[1]}`) : null)); // a mark that is not drawn any more leaves the focus to the name of its branch
    if (open) { if (findRow(open.id)) { fillDetail(); fillSide(); } else { note = 'The open branch left the list'; closePanel(false, 'replace'); } }
    if (!inRows() && zoom.first()) zoom.reveal(byKey(/^b:/.test(focusKey ?? '') ? focusKey : open ? `b:${open.id}` : ''), false); // a first view starts in the middle: the branch in hand stays in sight
    drawBar();
  };
  const refit = () => { if (shown && view && !inRows() && space().join('x') !== size) draw(); }; // another space, another circle

  // Node card
  function hideCard() { cancelLane(); card.hidden = true; lit = null; pickOut(null); follow = null; keyed = false; heat(null); }
  // The card goes while the picture moves. When it stands again, the name the keys chose gets it back.
  function onMove(why) {
    near();
    if (why !== 'end') { moving = true; zoomed = why === 'zoom'; const id = follow; hideCard(); if (why === 'reveal' && id) { follow = id; keyed = true; heat(id); } return; }
    moving = false; const b = follow && byKey(`b:${follow}`); if (b && document.activeElement === b) { showCard(b); heat(b.dataset.row); } follow = null; fitLegend();
    if (zoomed && !b) { const n = [...scroller.querySelectorAll(':hover')].at(-1); if (n) point({ target: n }); } zoomed = false; // the wheel stops on a branch: it lights without another movement
  }
  // The keys chose a name: bring it into view, then light it.
  const choose = (b) => { walk = null; keyed = true; follow = b.dataset.row; if (zoom.reveal(b)) return; heat(follow); if (!moving) showCard(b); };
  const idOf = (n) => n?.closest?.('[data-row]')?.dataset.row ?? n?.closest?.('[data-spoke]')?.dataset.spoke ?? null;
  // A spoke and its name light together, the rest fades.
  function heat(id) {
    const dial = scroller.querySelector('.brdial'); if (!dial || (dial.dataset.hot ?? null) === id) return; if (id) dial.dataset.hot = id; else delete dial.dataset.hot;
    dial.classList.toggle('hv', Boolean(id)); for (const n of [...dial.querySelectorAll('[data-spoke]'), ...dial.querySelectorAll('[data-row]')]) n.classList.toggle('hot', id != null && (n.dataset.spoke ?? n.dataset.row) === id);
    // Delta 2026-12-26 (T-0297): the ring of origins: the arc and the mark of this branch light, and the spoke and name of the branch it was pulled from.
    const from = id == null ? null : [...dial.querySelectorAll('[data-origin]')].find((n) => n.dataset.origin === id && n.dataset.from)?.dataset.from ?? null;
    for (const n of dial.querySelectorAll('[data-origin]')) n.classList.toggle('hot', id != null && n.dataset.origin === id);
    for (const n of [...dial.querySelectorAll('[data-spoke]'), ...dial.querySelectorAll('[data-row]')]) n.classList.toggle('kin', from != null && (n.dataset.spoke ?? n.dataset.row) === from);
  }
  // The ticks of the runs (branch-dial.js: data-run, data-fold). They get a key, so the focus finds them again in a new drawing; no stop for Tab, like every point.
  const isTick = (n) => n?.closest?.('[data-run], [data-fold]') ?? null; const tickKey = (id, n) => (n.dataset.fold ? `f:${id}:${n.dataset.fold}` : `r:${id}:${n.dataset.run}`);
  const dress = (dial) => { for (const g of dial.querySelectorAll('[data-spoke]')) for (const n of g.querySelectorAll('[data-run], [data-fold]')) { const said = tickWords(g.dataset.spoke, n); n.dataset.key = tickKey(g.dataset.spoke, n); n.setAttribute('tabindex', '-1'); n.setAttribute('role', 'button'); if (said) n.setAttribute('aria-label', said); } };
  // Delta 2026-12-25 (T-0246): a proof that runs grows silent while the picture stands: its mark says so in the words of the window, with no new drawing.
  const redress = () => { for (const g of scroller.querySelectorAll('[data-spoke]')) for (const n of g.querySelectorAll('[data-run]')) {
    const row = findRow(g.dataset.spoke)?.row; const q = row && runOf(row, n.dataset.run); if (q?.kind !== 'proof' || q.result !== 'running') continue;
    const said = runTitle(q, view.now); n.setAttribute('aria-label', said); const title = [...n.children].find((x) => x.tagName.toLowerCase() === 'title'); if (title) title.textContent = said;
  } };
  const runOf = (row, key) => { const [kind] = String(key).split(':'); const own = row.runs?.[kind]?.find((q) => q.key === key); const full = lastEvents.known(row.id)?.runs?.[kind]?.find((q) => q.key === key); return own ? { ...(full?.result === own.result ? full : {}), ...own } : full ?? null; };
  const tickWords = (id, n) => { const row = findRow(id)?.row; if (!row) return ''; if (n.dataset.fold) return foldTitle(n.dataset.fold, runCount(row, n.dataset.fold)); const q = runOf(row, n.dataset.run); return q ? runTitle(q, view.now) : ''; };
  // The points of one branch as they stand on the screen now: { el, lane: 'git' | 'work', kind, i (the place of its newest event in its trail), point (of pointsOf; null for a run), node, run: its key, fold: 'proof' | 'ci' (the mark stands for several), x, y }.
  let lit = null; let spots = null; let walk = null; // spots: { id, list } until the picture moves; walk: { id, n }, the point the keys are on, the newest = 0
  const spotsOf = (id) => {
    if (spots?.id === id) return spots.list; const home = [...scroller.querySelectorAll('[data-spoke]')].find((n) => n.dataset.spoke === id); const row = findRow(id)?.row; const points = row ? pointsOf(row) : [];
    const list = (home ? [...home.querySelectorAll('[data-lane], [data-run], [data-fold]')] : []).filter((n) => n.dataset.kind || n.dataset.run || n.dataset.fold).flatMap((n) => {
      if (n.dataset.run || n.dataset.fold) { const b = n.getBoundingClientRect(); return [{ el: n, lane: 'git', kind: 'run', i: null, point: null, node: n.dataset.node ?? n.dataset.fold, run: n.dataset.run ?? null, fold: n.dataset.fold ?? null, x: b.left + b.width / 2, y: b.top + b.height / 2 }]; }
      const lane = n.dataset.lane === 'work' ? 'work' : 'git'; const i = n.dataset.i == null || n.dataset.i === '' ? null : Number(n.dataset.i); const point = points.find((q) => q.lane === lane && (i == null ? q.i == null && q.kind === n.dataset.kind : q.i === i)); if (!point) return [];
      const b = n.getBoundingClientRect(); return [{ el: n, lane, kind: n.dataset.kind, i, point, node: n.dataset.node ?? point.stage, x: b.left + b.width / 2, y: b.top + b.height / 2 }];
    });
    spots = { id, list }; return list;
  };
  // The points are small: the nearest one within 8 px is meant.
  const spotAt = (id, ev) => {
    if (ev.target.closest?.('[data-row]')) return null; const own = isTick(ev.target) ?? ev.target.closest?.('[data-lane]'); let best = spotsOf(id).find((q) => q.el === own) ?? null; if (best || ev.clientX == null) return best;
    let least = NEAR; for (const q of spotsOf(id)) { const d = Math.hypot(q.x - ev.clientX, q.y - ev.clientY); if (d <= least) { least = d; best = q; } } return best;
  };
  // Where the window opens for a point: at its newest event; without one in the trail at its stage.
  const toOpen = (id, q) => {
    if (!q) return null; const trail = findRow(id)?.row.trail; const list = (q.lane === 'work' ? trail?.steps : trail?.git) ?? [];
    return q.i != null && list[q.i] ? { lane: q.lane, kind: list[q.i][0], i: q.i } : q.node ?? null;
  };
  const originAny = () => (view?.repos ?? []).some((q) => [...(q.rows ?? []), ...(q.done ?? [])].some((x) => x.origin != null)); // an older server sends none: then nothing is said
  const showCard = (node, spot = null, at = null, id = idOf(node)) => { // at: the pointer; id: given for a row of Stages, which carries another sign
    const found = id && findRow(id); if (!found) return; const { row, repo } = found;
    const kids = [el('div', 'brcardn', row.branch), ...(row.about?.text ? [el('div', 'brcarda', row.about.text)] : []), ...(row.about?.missing ? [el('div', 'brcardm', NAMELESS)] : []), el('div', '', `${repo.name}, ${KIND_WORDS[kindOf(row)]}${row.title && row.title !== row.branch ? `: ${row.title}` : ''}`)]; const line = (cls, text) => { if (text) kids.push(el('div', cls, text)); };
    const when = (at) => (at == null ? '' : `${stamp(at)}, ${fmtSince(at, view.now)}`); { const said = row.state === 'gone' ? '' : whenWords(row); if (said) kids.push(el('div', 'brcardwhen', said)); } const head = el('div', 'brcardh'); { const said = wordsFor(row, { any: originAny(), trunk: milestonesOf(row, view.now).trunk }); if (said) kids.push(el('div', 'brcardo', said)); } kids.push(head);
    if (spot?.fold) { head.append(runMark(document, 'fold'), el('b', '', tickWords(id, spot.el))); }
    else if (spot?.run) { const q = runOf(row, spot.run); head.append(runMark(document, q?.result), el('b', '', q ? runTitle(q, view.now) : 'not read')); if (q?.failed > 0) line('', many(q.failed, 'red')); }
    else if (spot) {
      const w = clubWords(row, spot.point, view.now, lastEvents.known(id)?.events); head.append(pointMark(document, w.mark), el('b', '', w.word)); line('', when(w.at)); line('', w.note);
      for (const q of w.lines) { const li = el('div', 'brcardi'); li.append(pointMark(document, q.mark), el('span', 'brcardt', [q.word, q.note.replace(/^done(, |$)/, '')].filter(Boolean).join(', ')), el('span', 'brcardw', q.at == null ? '' : stamp(q.at))); kids.push(li); }
      if (w.more > 0) line('', `and ${w.more} more`);
    } else {
      // Where it is, then one line for each milestone: what is done, what is still ahead.
      const m = milestonesOf(row, view.now); const w = sentenceOf(row, view.now); const say = el('span', 'brcardsay'); say.append(el('span', '', w.next ? `${w.state}. Next: ` : w.state)); if (w.next) say.append(el('b', '', w.next)); head.append(mark(signOf(w)), say); if (row.doneAt != null) line('', `${doneInto(row, view.now)}, ${fmtSince(row.doneAt, view.now)}`);
      const all = [...m.list]; const last = row.cells.main; if (w.id === 'main-only') all.push({ name: STAGE_NAMES.main, state: 'done', tone: last.tone, word: last.word, at: last.at });
      for (const q of all) { const li = el('div', 'brcardi'); li.dataset.state = q.state; const miss = m.done ? missedOf(q) : null; li.append(mark(m.done ? 'check' : q.state === 'ahead' || q.state === 'skipped' ? 'ahead' : q.state === 'here' && m.sign !== 'dot' ? m.sign : q.tone === 'na' ? 'none' : q.tone), el('span', 'brcardt', `${q.name ?? STEPS[q.id].name}: ${miss ?? (q.state === 'ahead' ? 'not yet' : q.state === 'skipped' ? 'not done' : q.state === 'unread' ? 'not read' : q.tone === 'na' ? 'done' : plainOf(q.word))}`), el('span', 'brcardw', q.at == null || q.state === 'ahead' || miss ? '' : fmtSince(q.at, view.now))); kids.push(li); }
      if (inDial()) for (const kind of Object.keys(RUN_NAMES)) { const c = runCount(row, kind); if (c.n) line('', `${RUN_NAMES[kind]}: ${countWords(c)}`); } // the ticks keep the history, the words beside the name say only what is true now
    }
    if (row.shots?.need) { const text = shotWords(row.shots); if (text) kids.push(el('div', missing(row) ? 'brcards' : '', text)); }
    card.replaceChildren(...kids); card.hidden = false;
    putCard(id, spot ? spot.el : inRows() ? node : byKey(`b:${id}`) ?? node, spot ? null : at);
  };
  // Beside the pointer, or beside the point or the name. Of the places round it the one that covers least: never the marker of this branch, never main, always inside the area.
  const putCard = (id, node, at) => {
    card.style.setProperty('left', '0px'); card.style.setProperty('top', '0px'); // its full width: near the right edge it would be measured narrower
    const own = node.getBoundingClientRect(); const r = at ? { left: at.x, right: at.x, top: at.y, bottom: at.y } : own; const { width: w, height: h } = card.getBoundingClientRect(); const v = (inRows() ? rowsBox : scroller).getBoundingClientRect(); const line = inRows() ? node.closest('[data-lane-row]') : null;
    const area = { left: v.left + 8, top: v.top + 8, right: Math.min(v.right - covered(), document.documentElement?.clientWidth ?? 1920) - 8, bottom: Math.min(v.bottom, document.documentElement?.clientHeight ?? 1080) - 8 };
    const spoke = [...scroller.querySelectorAll('[data-spoke]')].find((n) => n.dataset.spoke === id); const boxOf = (n) => n?.getBoundingClientRect(); const keep = [[boxOf(spoke?.querySelector('[data-now]')), 1000], [boxOf(scroller.querySelector('[data-hub] circle')), 100], [boxOf(line), 1000] /* the row in Stages */, [own, 1]].filter(([q]) => q);
    let best = null; for (const gap of [16, 60, 120, 200, 300]) for (const x of [r.right + gap, r.left - gap - w, (r.left + r.right - w) / 2]) for (const y of [r.bottom + gap, r.top - gap - h, (r.top + r.bottom - h) / 2]) {
      const left = Math.max(area.left, Math.min(x, area.right - w)); const top = Math.max(area.top, Math.min(y, area.bottom - h)); if (at && left < at.x && left + w > at.x && top < at.y && top + h > at.y) continue;
      const cost = keep.reduce((sum, [q, much]) => sum + much * Math.max(0, Math.min(left + w, q.right + 4) - Math.max(left, q.left - 4)) * Math.max(0, Math.min(top + h, q.bottom + 4) - Math.max(top, q.top - 4)), gap / 1000); if (!best || cost < best.cost) best = { cost, left, top };
    }
    const { left, top } = best ?? { left: area.left, top: area.top }; card.style.setProperty('left', `${left}px`); card.style.setProperty('top', `${top}px`);
  };

  // Left window: branch-detail.js draws it, this page docks it
  const fillDetail = (more) => open.detail.update(findRow(open.id).row, more);
  const markOpen = () => {
    for (const b of root.querySelectorAll('[data-row]')) { const on = b.dataset.row === open?.id; if (on) b.dataset.open = '1'; else delete b.dataset.open; b.setAttribute('aria-expanded', String(on)); }
    rowsBox.children[0]?.mark?.(open?.id ?? null);
    for (const g of root.querySelectorAll('[data-spoke]')) if (g.dataset.spoke === open?.id) g.dataset.open = '1'; else delete g.dataset.open;
  };
  // The right side belongs to whoever offers it: side(row, element) is called when a branch opens, after every redraw and
  // for another branch, always with the same element, so a chat keeps its draft. false = no slot. The page puts nothing in it.
  const slot = el('div', 'brside');
  const closeSide = () => { slot.remove(); delete root.dataset.side; };
  // In a smaller window the slot lies over the dial (branch-dial.css): this many px of it are hidden.
  function covered() { if (!body.contains(slot)) return 0; const a = scroller.getBoundingClientRect(); const b = slot.getBoundingClientRect(); const px = Math.max(0, a.right - b.left); return px < a.width * 0.8 ? px : 0; } // hidden as good as whole: then nothing fits, and it stays as it is
  const fillSide = () => { if (!side || !open) return; if (side(findRow(open.id).row, slot) === false) { closeSide(); refit(); return; } if (!body.contains(slot)) body.append(slot); root.dataset.side = 'open'; };
  // The points of a branch for the flight to the window and back: of a clubbed one its newest events, all from its middle.
  const FLOCK = 6;
  const dotsOf = (id) => {
    spots = null; const trail = findRow(id)?.row.trail; const out = [];
    const cells = inRows() ? [...rowsBox.querySelectorAll('[data-lane-row]')].find((n) => n.dataset.laneRow === id) : null; // in the rows they come from their stage
    const seat = (q) => { const stage = q.kind === 'push' ? 'pushed' : q.stage; const n = [...(cells?.querySelectorAll('[data-stage]') ?? [])].find((c) => c.dataset.stage === stage)?.querySelector('svg'); const b = n?.getBoundingClientRect(); return b ? [{ lane: q.lane, point: q, x: b.left + b.width / 2, y: b.top + b.height / 2 }] : []; };
    for (const q of cells ? pointsOf(findRow(id).row).flatMap(seat) : inRows() ? [] : spotsOf(id)) for (const e of q.point?.items.slice(-FLOCK) ?? []) { const kind = (q.lane === 'work' ? trail?.steps : trail?.git)?.[e.i]?.[0]; if (kind != null) out.push({ lane: q.lane, kind, i: e.i, x: q.x, y: q.y, fold: q.point.n > 1 }); }
    return out;
  };
  // What happened on a branch, for the graph in the window: asked when it opens and again only when its row changed.
  // Each open row keeps its own answer.
  const keeps = new Map(); const lastEvents = (id, key) => { if (!keeps.has(id)) keeps.set(id, keepLast((x) => api('GET', `/api/branches/events?id=${encodeURIComponent(x)}`))); return keeps.get(id)(id, key); };
  lastEvents.known = (id) => keeps.get(id)?.known(id) ?? null; lastEvents.tidy = () => { for (const id of keeps.keys()) if (id !== open?.id && !(inRows() && spread.has(id))) keeps.delete(id); };
  const events = (id) => lastEvents(id, (() => { const row = findRow(id)?.row ?? { cells: {} }; return JSON.stringify([calm(row), row.runs]); })());
  const repoOf = (r) => ({ name: r.name, hue: hue(r.name) });
  const readRun = (id, key) => api('GET', `/api/branches/run?id=${encodeURIComponent(id)}&key=${encodeURIComponent(key)}`);
  // run: { band, key } when a tick opened it (key null: the list of its runs), else null.
  const openPanel = (id, stage, from, run = null) => {
    if (findRow(id)?.row.state === 'gone') return; // Delta 2026-12-30 (T-0397, R10): a deleted or archived row has no window
    const changed = open?.id !== id;
    if (open?.id === id) { open.stage = stage; open.from = from; fillDetail(stage ? { at: stage } : {}); open.detail.showRun?.(run); }
    else {
      const { row, repo } = findRow(id); note = '';
      if (open) { Object.assign(open, { id, stage, from }); open.detail.update(row, { repo: repoOf(repo), at: stage, now: view.now }); open.detail.showRun?.(run); }
      else {
        leaving?.(false); const mine = open = { id, stage, from, detail: null };
        mine.detail = drawDetail(row, { document, win, repo: repoOf(repo), stages: view.stages, at: stage, now: view.now, shots: view.shots !== false, shot, openTicket, from: () => dotsOf(mine.id), events, run, readRun, onClose: () => closePanel() });
        body.insertBefore(mine.detail.el, scroller); root.dataset.panel = 'open';
      }
      fillSide();
    }
    hideCard(); markOpen(); drawBar(); if (shown && ((inDial() && !byKey(`b:${id}`)) || (changed && isDone(findRow(id).row) && !counted(findRow(id).row)))) draw(); /* C6: the open branch stands on the circle; D21: a link to a done branch draws it while its window is open */ refit(); reveal(id); const box = open.detail.el; (box.querySelector('[tabindex="-1"]') ?? box.querySelector('button') ?? box).focus({ preventScroll: true });
    if (stage) box.querySelector('[data-at]')?.scrollIntoView?.({ block: 'nearest' });
    if (changed && !byNav) address?.set([id]); // another stage or run of the same branch is no new place
  };
  const openTick = (id, q) => openPanel(id, null, tickKey(id, q.el), q.fold ? { band: q.fold, key: null } : { band: q.run.split(':')[0], key: q.run });
  // The window goes out of view first, then the dial takes the space. The keys are back on the name at once. leaving(settle) ends
  // a way out early: another branch opens, or the page goes.
  let leaving = null;
  // write: what the address hears. 'push' = shut by hand (Esc, X, the background, a second press); 'replace' = the row left the list, or Done went off; null = hide().
  function closePanel(back = true, write = back ? 'push' : null) {
    if (!open) { if (!back) leaving?.(false); return; } const { from, id, detail } = open; const was = findRow(id)?.row; open = null; lastEvents.tidy(); markOpen(); hideCard(); if (shown && was && isDone(was) && !counted(was)) draw(); // D21: the done row that only its window showed leaves with it
    if (write && !byNav) address?.set([], write === 'replace' ? { replace: true } : {});
    const focus = () => focusBack(byKey(from) ?? byKey(`b:${id}`) ?? byKey(chosen() ? `t:${chosen().name}` : 't')); if (back) focus();
    let guard = null; const end = (settle = true) => {
      if (leaving !== end) return; leaving = null; if (guard != null) cancel(guard); detail.destroy(); detail.el.remove(); closeSide(); delete root.dataset.panel; if (!settle) return;
      refit(); reveal(id); const a = document.activeElement; if (back && (!a || a === document.body || (a.dataset?.key === `b:${id}` && byKey(from)))) focus(); // it was not drawn before: the name, or a mark that only the circle of the full width has. Who went on to something else keeps it
    };
    leaving = end; if (!back || !detail.leave) { end(); return; }
    detail.el.setAttribute('inert', ''); guard = later(end, 600); Promise.resolve(detail.leave()).then(() => end(), () => end());
  }

  // Reading
  const stop = () => { if (timer != null) cancel(timer); timer = null; };
  const arm = () => { stop(); if (shown && !paused) timer = later(tick, view?.reading ? READING_MS : Number(view?.refreshMs) > 0 ? Number(view.refreshMs) : 60000); };
  const still = (on) => { if (on) root.dataset.still = '1'; else delete root.dataset.still; }; // no motion while nobody looks
  const pause = () => { if (paused) return; paused = true; still(true); stop(); drawBar(); };
  function tick() { timer = null; if (!shown) return undefined; if (!watching()) { pause(); return undefined; } return refresh(); }
  // Read times alone change only the bar and the open window, so the circle and an open card stay. A running step only grows older. They also stand in the notes
  // ("not read since 10:02") and as the time of a deployed or an unread cell.
  const cellOf = (id, c) => ({ ...c, at: id === 'deployed' || c.tone === 'unknown' ? 0 : c.at, note: c.note?.replace(/(\d{1,2} \w{3} )?\d{2}:\d{2}/g, '') });
  const quietRun = (q) => (q.result === 'running' && q.kind === 'proof' ? { ...q, at: 0 } : q); // a proof that runs has the last change of its files as its time
  const calm = (x) => ({ ...x, ...(x.runs ? { runs: { ...x.runs, proof: (x.runs.proof ?? []).map(quietRun) } } : {}), ...(x.trail?.steps ? { trail: { ...x.trail, steps: x.trail.steps.map(([role, at, ms, state]) => [role, at, state === 'running' ? 0 : ms, state]) } } : {}), cells: Object.fromEntries(Object.entries(x.cells).map(([id, c]) => [id, cellOf(id, c)])) });
  const steady = (v) => ({ ...v, now: 0, reading: false, machines: null, repos: v.repos?.map(({ read, ...r }) => ({ ...r, rows: r.rows.map(calm), done: r.done?.map(calm) })) });
  const accept = (v) => {
    for (const r of v.repos ?? []) for (const x of r.rows) { if (stood.has(x.id) && stood.get(x.id) !== x.at) moved.add(x.id); stood.set(x.id, x.at); }
    view = v; plain.clear(); err = false; goodAt = v.now ?? Date.now(); drawCount();
    const key = JSON.stringify(steady(v));
    if (!shown) { drawnKey = null; return; }
    if (key === drawnKey && !(inRows() && v.repos && said !== saying(picked()))) { // the rows say how long: they follow the clock
       if (!inRows()) redress(); if (open && findRow(open.id)) fillDetail({ now: view.now }); /* one clock for the mark and the window */ drawBar(); return; }
    drawnKey = key; draw();
  };
  // Delta 2026-12-30 (T-0397, R20): one question, `?window=<id>`. An answer of another window than the chosen one is dropped; a press while a read runs ends with the pressed window.
  const fetchView = (id) => api('GET', `/api/branches?window=${encodeURIComponent(id)}`);
  function refresh() {
    if (inflight) return inflight;
    inflight = (async () => {
      let again = false; let asked = windowId();
      try {
        asked = windowId(); const v = await fetchView(asked); again = asked !== windowId();
        if (!again && !(v?.window?.id != null && String(v.window.id) !== asked)) { note = ''; pending = false; accept(v); }
      }
      catch (e) { again = asked !== windowId(); err = true; if (!view) drawBody(); drawBar(); } // M3: a press while this read failed is read again
      finally { inflight = null; if (!again) pending = false; }
      if (shown && !watching()) pause();
      if (again && shown && !paused) return refresh();
      arm(); return undefined;
    })();
    return inflight;
  }
  const regain = () => { if (!shown) return; if (!watching()) { pause(); return; } if (paused) { paused = false; still(false); drawBar(); refresh(); } };
  document.addEventListener?.('visibilitychange', regain); win?.addEventListener?.('focus', regain); win?.addEventListener?.('blur', regain);

  // Controls
  const setTag = (name) => { const to = name || null; if ((chosen()?.name ?? null) === to) return undefined; kept.tag = to; writeStore(storage, kept); draw(); return undefined; };
  function setCat(kind) { kept.cat = kind; writeStore(storage, kept); draw(); }
  const press = (ev) => {
    const b = ev.target.closest?.('[data-key]'); if (b?.dataset.count) { only = only === b.dataset.count ? null : b.dataset.count; asked('top'); draw(); }
    else if (b?.dataset.key === 'x:idle') { idle = !idle; drawTop(); }
    else if (b?.dataset.key === 'x:by') { kept.by = kept.by === 'project' ? 'action' : 'project'; writeStore(storage, kept); draw(); }
  };
  top.addEventListener('click', press); moreBox.addEventListener('click', press);
  // Esc and a press outside close More, and only More.
  more.addEventListener('keydown', (ev) => { if (ev.key !== 'Escape' || !more.open) return; ev.preventDefault(); ev.stopPropagation(); more.open = false; moreHead.focus(); });
  document.addEventListener?.('pointerdown', (ev) => { if (more.open && !more.contains(ev.target)) more.open = false; }, true);
  top.addEventListener('dragend', () => { if (waiting) { waiting = false; draw(); } });
  // A press that began on a button or in a window and is let go over the dial is no click on the background.
  let began = null; root.addEventListener('pointerdown', (ev) => { began = ev.target; }, true);
  scroller.addEventListener('click', (ev) => {
    const t = ev.target; const id = idOf(t);
    if (id) { const typed = !(ev.detail > 0); const picked = typed && walk?.id === id && keyed && t.closest('[data-row]') ? spotsNewest(id)[walk.n] : spotAt(id, ev); if (picked?.run || picked?.fold) { openTick(id, picked); return undefined; } const stage = toOpen(id, picked); if (!picked && open?.id === id) closePanel(); else openPanel(id, stage ?? null, `b:${id}`); return undefined; }
    if (zoom.controls.contains(t) || legend.contains(t) || (began && (zoom.controls.contains(began) || legend.contains(began) || slot.contains(began) || began.closest?.('[role="dialog"]')))) return undefined;
    if (t.closest?.('[data-hub]')) return setTag('');
    return open ? closePanel() : undefined; // the background, the band too, is Esc
  });

  const point = (ev) => {
    if (given || moving) return; const id = idOf(ev.target); if (!id) return; const q = spotAt(id, ev); const on = q ? `${id} ${q.lane} ${q.i} ${q.kind} ${q.fold ?? q.run ?? ''}` : id; if (on === lit && !card.hidden) return;
    showCard(q?.el ?? ev.target.closest('[data-spoke]') ?? ev.target.closest('[data-row]'), q, ev.clientX == null || ev.target.closest('[data-row]') ? null : { x: ev.clientX, y: ev.clientY }); heat(id); lit = on;
  };
  // A picture that moves under a resting pointer sends the same signs as a pointer that moves: they light nothing.
  const rests = (ev) => { const now = ev.clientX == null ? null : `${ev.clientX} ${ev.clientY}`; const same = now != null && now === seat; seat = now ?? seat; return same; };
  // A mouse that moves ends the walk of the keys.
  scroller.addEventListener('pointermove', (ev) => { if (rests(ev)) return; if (walk) { walk = null; hideCard(); } if (idOf(ev.target)) point(ev); }); scroller.addEventListener('pointerover', (ev) => { if (!rests(ev)) point(ev); });
  scroller.addEventListener('focusin', (ev) => { const b = ev.target.closest?.('[data-row]'); if (b && !given && b.matches?.(':focus-visible')) choose(b); else point(ev); });
  scroller.addEventListener('pointerout', (ev) => { const id = idOf(ev.target); if (id && idOf(ev.relatedTarget) !== id && !(keyed && rests(ev))) hideCard(); });
  scroller.addEventListener('focusout', hideCard);
  // Keys: the arrows walk round the rim. Enter and Space are the button's own.
  // On the name of the open branch Left and Right go along its points, the newest first; Enter opens the window there.
  const spotsNewest = (id) => { const trail = findRow(id)?.row.trail; const row = findRow(id)?.row; const runs = (kind) => row?.runs?.[kind] ?? []; const ranAt = (q) => { const r = q.run ? runOf(row, q.run) : null; return r ? (r.result === 'running' ? Infinity : r.at ?? r.startedAt ?? 0) / 1000 : ((runs(q.fold ?? q.node)[0]?.at ?? 0) - 1) / 1000; }; // a fold holds what is older than the ticks
    const when = (q) => (q.run || q.fold ? ranAt(q) : (q.lane === 'work' ? trail?.steps : trail?.git)?.[q.i]?.[1] ?? (q.point.at ?? 0) / 1000); return [...spotsOf(id)].sort((a, b) => (when(a) === when(b) ? 0 : when(b) - when(a)) || (b.i ?? -1) - (a.i ?? -1)); };
  const pickOut = (n) => { for (const q of scroller.querySelectorAll('[data-picked]')) delete q.dataset.picked; if (n) n.dataset.picked = '1'; };
  const step = (b, by) => {
    const id = idOf(b); const list = spotsNewest(id); if (!list.length) return false; const n = walk?.id === id ? Math.max(0, Math.min(list.length - 1, walk.n + by)) : 0;
    hideCard(); zoom.reveal(list[n].el, false); near(); walk = { id, n }; const q = spotsNewest(id)[n]; keyed = true; follow = null; heat(id); showCard(q.el, q); pickOut(q.el); return true;
  };
  scroller.addEventListener('keydown', (ev) => {
    // On a tick, where the focus comes back to: Enter and Space open it, Left and Right go along the runs of its branch, the newest first.
    const tick = isTick(ev.target); if (tick && !ev.altKey && !ev.ctrlKey && !ev.metaKey) {
      const id = idOf(tick); const list = spotsNewest(id).filter((q) => q.run || q.fold); const i = list.findIndex((q) => q.el === tick); if (i < 0) return;
      if (['Enter', ' '].includes(ev.key)) { ev.preventDefault?.(); openTick(id, list[i]); return; }
      const to = list[i + ({ ArrowRight: 1, ArrowLeft: -1 }[ev.key] ?? 0)]; if (!['ArrowLeft', 'ArrowRight'].includes(ev.key)) return; ev.preventDefault?.(); if (!to) return;
      hideCard(); given = true; to.el.focus({ preventScroll: true }); given = false; zoom.reveal(to.el, false); near(); const q = spotsOf(id).find((x) => x.el === to.el); keyed = true; heat(id); showCard(q.el, q); return;
    }
    const mine = ev.target.closest?.('[data-row]'); if (mine && open?.id === mine.dataset.row && !ev.altKey && !ev.ctrlKey && !ev.metaKey && ['ArrowLeft', 'ArrowRight'].includes(ev.key) && step(mine, ev.key === 'ArrowRight' ? 1 : -1)) { ev.preventDefault?.(); return; }
    if (ev.altKey || ev.ctrlKey || ev.metaKey || !ev.target.closest?.('[data-row]')) return; const list = [...scroller.querySelectorAll('[data-row]')]; const i = list.findIndex((b) => b.dataset.row === ev.target.closest('[data-row]').dataset.row);
    const to = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: -1 }[ev.key]; if (to === undefined) return;
    ev.preventDefault?.(); hideCard(); const b = list.at(to % list.length); given = true; b.focus({ preventScroll: true }); given = false; choose(b);
  });
  // The card of a row of Stages: when the pointer rests on the name of the branch, or the row has the focus of the keys.
  let lane = null; // { node, id, timer }: the card that is about to come
  function cancelLane() { if (lane) cancel(lane.timer); lane = null; }
  const laneSoon = (node) => {
    const id = node.closest('[data-lane-row]')?.dataset.laneRow; if (!id || !findRow(id) || (lit === `lane ${id}` && !card.hidden) || lane?.node === node) return; cancelLane();
    lane = { node, id, timer: later(() => { lane = null; if (!shown || !inRows() || !rowsBox.contains(node)) return; showCard(node, null, null, id); lit = `lane ${id}`; }, RESTS) };
  };
  const nameOf = (n) => n?.closest?.('.blname') ?? null;
  rowsBox.addEventListener('pointerover', (ev) => { const n = nameOf(ev.target); if (n) laneSoon(n); });
  rowsBox.addEventListener('pointerout', (ev) => { const n = nameOf(ev.target); if (n && nameOf(ev.relatedTarget) !== n) hideCard(); });
  rowsBox.addEventListener('focusin', (ev) => { const row = ev.target.closest?.('[data-lane-row]'); if (row && !given && ev.target.matches?.(':focus-visible') !== false) laneSoon(row.querySelector('.blname') ?? row); });
  rowsBox.addEventListener('focusout', () => hideCard()); rowsBox.addEventListener('pointerdown', () => hideCard(), true);
  rowsBox.addEventListener('keydown', (ev) => { if (['Escape', 'Enter', ' '].includes(ev.key)) hideCard(); }, true); // the key itself goes on, as before
  rowsBox.addEventListener('scroll', () => { const next = lane?.node; hideCard(); if (next) laneSoon(next); }, true); // the keys scroll a row into view: its card waits for that
  const onKey = (ev) => {
    if (ev.key !== 'Escape' || !shown || ev.defaultPrevented) return;
    if (!card.hidden) { hideCard(); if (!open || !open.detail.el.contains(ev.target)) return; }
    const t = ev.target; if (open && (t === document || t === document.body || root.contains(t))) { ev.preventDefault?.(); closePanel(); }
  };
  document.addEventListener?.('keydown', onKey);

  // The header can wrap on a small window, so the page measures where it starts.
  const fit = () => { const y = Math.round(root.getBoundingClientRect?.().top ?? 0); if (y > 0) root.style.setProperty('--br-top', `${y}px`); };
  win?.addEventListener?.('resize', () => { place(); fit(); refit(); });
  // The chat beside the circle opens, folds and is dragged without a resize of the browser window: the circle takes the room that is left.
  if (win?.ResizeObserver) new win.ResizeObserver(() => refit()).observe(slot);

  return {
    show() {
      if (shown) return inflight ?? Promise.resolve();
      shown = true; attn.hidden = true; paused = !watching(); still(paused); fit(); drawnKey = null; draw();
      first = paused ? Promise.resolve() : refresh(); return first;
    },
    // NAV asks for a place. [] = the list, the window shut. [id] = that branch's window once the first list is in; false when the row is not in the list for this person.
    async open(parts) {
      if (!parts.length) { if (open) { byNav += 1; try { closePanel(true, null); } finally { byNav -= 1; } } return true; }
      const id = parts[0]; if (!view?.repos) await (first ?? inflight ?? refresh()); else if (!findRow(id) && !inflight && paused) await refresh();
      else if (inflight && !findRow(id)) await inflight;
      // Delta 2026-12-30 (T-0397, R20): an id that is not in the window of the page reads All, once, and the window is not kept.
      if (!findRow(id) && windowId() !== 'all') { winOnce = 'all'; showWin(); root.dataset.window = 'all'; if (inflight) await inflight; await refresh(); }
      const found = findRow(id); // C1: a deleted or archived branch has no window: a note says so; M4: the window of this opening goes, the kept one is read again
      if (!found || found.row.state === 'gone') {
        const why = found ? `That branch is ${found.row.gone === 'archived' ? 'archived' : 'deleted'}. ${whenWords(found.row).replace(/^./, (c) => c.toUpperCase())}` : 'That branch is no longer in the list';
        if (winOnce) { winOnce = null; showWin(); root.dataset.window = windowId(); if (inflight) await inflight; await refresh(); }
        note = why; if (open) { byNav += 1; try { closePanel(false, null); } finally { byNav -= 1; } } drawBar(); return false;
      }
      if (open?.id === id) return true;
      byNav += 1; try { openPanel(id, null, `b:${id}`); } finally { byNav -= 1; } return true;
    },
    hide() { shown = false; winOnce = null; showWin(); root.dataset.window = windowId(); attn.hidden = !attn.dataset.n; paused = false; stop(); hideCard(); more.open = false; closePanel(false); },
    // One look at the kept answer at page load: is the page on, and the number for the tab. It never starts a read.
    async prime() {
      try { const v = await api('GET', `/api/branches?peek=1&window=${encodeURIComponent(windowId())}`); const on = v?.enabled === true; if (tab) tab.hidden = !on; if (on && !shown) { view = v; if (v.repos?.length) goodAt = v.now ?? null; drawCount(); } }
      catch { /* the tab stays as it is */ }
    },
  };
}

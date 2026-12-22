// Delta 2026-12-22 (T-0208): the Branches page. The project tags (branch-tags.js) and the categories (branch-cats.js), the dial of
// all branches (branch-dial.js) with zoom and pan (branch-zoom.js) and the legend in its corner (branch-legend.js), a detail window on the left (branch-detail.js) and a slot on the right. Owner 12-22: "where the branches are and what state they are in, where are they stuck".
// Every text goes in with textContent. Nothing here writes to the desk; the chosen tag and category and the favourites are kept in this browser.

import { drawDial, KINDS, kindOf, markOf, shotWords, tint } from './branch-dial.js';
import { attachZoom } from './branch-zoom.js';
import { drawTags } from './branch-tags.js';
import { drawCats, KIND_WORDS } from './branch-cats.js';
import { drawLegend, legendBox } from './branch-legend.js';
import { drawDetail } from './branch-detail.js';

const KEY = 'desk-branches';
const READING_MS = 5000;
const SVG = 'http://www.w3.org/2000/svg';
const LEGEND = [['good', 'done'], ['run', 'in progress'], ['bad', 'red'], ['stuck', 'stuck'], ['info', 'note'], ['unknown', 'not read'], ['merge', 'merged']];
const FILTERS = [['red', 'bad'], ['stuck', 'stuck'], ['open'], ['quiet'], ['closed'], ['merged'], ['missing']]; // a state of the row; missing: fewer screenshots than features
const missing = (row) => row.shots?.state === 'missing';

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
export function readStore(storage) {
  const out = { v: 1, fav: [], tag: null, cat: null, fold: false }; // tag: the chosen project, cat: the chosen category; null = All; fold: the legend is folded
  try {
    const s = JSON.parse(storage?.getItem(KEY) ?? 'null');
    if (s?.v === 1) { if (Array.isArray(s.fav)) out.fav = [...new Set(s.fav.filter((x) => typeof x === 'string'))]; if (typeof s.tag === 'string') out.tag = s.tag; if (KINDS.includes(s.cat)) out.cat = s.cat; out.fold = s.fold === true; }
  } catch { /* storage blocked or a bad value: start clean */ }
  return out;
}
export function writeStore(storage, value) { try { storage?.setItem(KEY, JSON.stringify(value)); } catch { /* works, not kept */ } }

const maker = (document) => {
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const svg = (tag, attrs) => { const n = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; };
  const icon = (cls, ...ds) => { const s = svg('svg', { class: cls, viewBox: '0 0 24 24', 'aria-hidden': 'true' }); for (const d of ds) s.append(svg('path', { d })); return s; };
  // One mark per tone: colour and shape together. Merge and camera are Lucide drawings.
  const mark = (tone) => {
    const g = el('span', 'brg'); g.dataset.g = tone; g.setAttribute('aria-hidden', 'true');
    if (tone === 'camera') g.append(icon('brcam', 'M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z', 'M12 10a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'));
    if (tone === 'merge') g.append(icon('brmerge', 'M18 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', 'M6 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', 'M6 21V9a9 9 0 0 0 9 9'));
    return g;
  };
  return { el, mark };
};

export function mountBranches({ document, root, tab, count, api, shot, watching = () => true, storage, win = globalThis, openTicket, side = null }) {
  const { el, mark } = maker(document);
  const button = (cls, text, key) => { const b = el('button', cls, text); b.setAttribute('type', 'button'); if (key) b.dataset.key = key; return b; };
  const later = (f, ms) => { const t = (win?.setTimeout ?? globalThis.setTimeout).call(win ?? globalThis, f, ms); t?.unref?.(); return t; };
  const cancel = (t) => (win?.clearTimeout ?? globalThis.clearTimeout).call(win ?? globalThis, t);

  const kept = readStore(storage);
  let view = null; let drawnKey = null; let shown = false; let paused = false; let timer = null; let inflight = null;
  let err = false; let goodAt = null; let note = ''; let drawn = new Set();
  let only = null; let quiet = false; let older = false; let idle = false; // one row state; the quiet, the hidden branches, the empty projects too
  let moved = new Set(); const stood = new Map(); let size = ''; let given = false; // what moved since the last answer; the drawn space; focus the page gave back
  let moving = false; let zoomed = false; let follow = null; let keyed = false; let seat = null; let look = ''; let pressed = null; // the picture moves, by zoom; the name whose card comes when it stands again; the keys chose the lit one; where the pointer rests; the picture, and the one the legend was pressed in
  let open = null; let waiting = false; // open: { id, stage, from, detail }

  // The frame stays; only its insides are drawn again.
  root.className = `${root.className} branches`.trim();
  const tags = el('div', 'brtagrow'); const cats = el('div', 'brcatrow'); const pick = el('div', 'brpicks'); const top = el('div', 'brtop'); top.append(tags, pick);
  const bar = el('div', 'brbar'); const chips = el('div', 'brchips'); const live = el('span', 'brupdated'); live.setAttribute('aria-live', 'polite');
  const quietBtn = button('link', null, 'x:quiet'); const olderBtn = button('link', null, 'x:older'); const trouble = el('span', 'brtrouble');
  bar.append(cats, chips, live, quietBtn, olderBtn, trouble);
  const body = el('div', 'brbody'); const scroller = el('div', 'brscroll'); scroller.dataset.testid = 'scrollport'; body.append(scroller); const empty = el('p', 'brempty');
  const card = el('div', 'brcard'); card.setAttribute('role', 'tooltip'); card.hidden = true;
  root.append(top, bar, body, card);
  const zoom = attachZoom(scroller, { document, win, onMove, covered });
  const legend = drawLegend({ folded: kept.fold }, { document, mark, items: LEGEND, onFold: (on) => { kept.fold = on; pressed = look; writeStore(storage, kept); } }); legend.hidden = true; scroller.append(legend);

  const repos = () => {
    const list = view?.repos ?? []; const by = new Map(list.map((r) => [r.name, r]));
    return [...kept.fav.filter((n) => by.has(n)).map((n) => by.get(n)), ...list.filter((r) => !kept.fav.includes(r.name))];
  };
  const chosen = () => view?.repos?.find((r) => r.name === kept.tag) ?? null; // a project that is gone reads as All
  const scope = () => (chosen() ? [chosen()] : repos());
  const active = (r) => r.rows.filter((x) => x.state !== 'quiet' && !x.older).length;
  const hiddenOf = (r) => { const h = r.counts?.hidden ?? {}; return (h.merged ?? 0) + (h.old ?? 0) + (h.nocommits ?? 0); };
  const hue = (name) => { const i = view.repos.findIndex((r) => r.name === name); return view.repos[i]?.hue ?? Math.max(0, i); };
  // What the dial draws: the active branches, plus the quiet and the hidden ones when asked for; a filter shows its rows alone.
  // Inside a project the categories stand side by side, the newest movement first.
  const fits = (x) => (x.older && !older ? false : only === 'missing' ? missing(x) : only ? x.state === only : x.older || x.state !== 'quiet' || quiet);
  const inOrder = (rows) => rows.sort((a, b) => KINDS.indexOf(kindOf(a)) - KINDS.indexOf(kindOf(b)) || (b.movedAt ?? 0) - (a.movedAt ?? 0));
  const ofKind = (x) => !kept.cat || kindOf(x) === kept.cat;
  const picked = () => scope().flatMap((r) => inOrder(r.rows.filter((x) => fits(x) && ofKind(x))).map((x) => ({ ...x, repo: r.name, pale: Boolean(x.older) || x.state === 'quiet' })));
  const findRow = (id) => { for (const r of view?.repos ?? []) { const row = r.rows.find((x) => x.id === id); if (row) return { row, repo: r }; } return null; };
  const byKey = (key) => { for (const n of root.querySelectorAll('[data-key]')) if (n.dataset.key === key) return n; return null; };
  const labelOf = (id) => view?.stages?.find((s) => s.id === id)?.label ?? id;

  // Page bar
  const drawBar = () => {
    const kids = [];
    for (const m of view?.machines ?? []) kids.push(el('span', 'brchip', m.at == null ? (m.note ?? `${m.label}: not reporting`) : `${m.label} ${clock(m.at)}`));
    chips.replaceChildren(...kids);
    const text = note || (err ? (goodAt ? `Not updated since ${clock(goodAt)}` : 'Not read') : paused ? 'Paused' : goodAt ? `Updated ${clock(goodAt)}` : 'Reading');
    if (live.textContent !== text) live.textContent = text;
    if (err) live.dataset.bad = '1'; else delete live.dataset.bad;
    if (!view?.repos) return;
    const count = (list, f) => list.reduce((k, r) => k + f(r), 0); const sc = scope(); const set = (b, text) => { if (b.textContent !== text) b.textContent = text; };
    const nq = count(sc, (r) => r.rows.filter((x) => x.state === 'quiet' && !x.older).length); const no = count(sc, hiddenOf);
    quietBtn.hidden = !nq; olderBtn.hidden = !no; set(quietBtn, `${quiet ? 'Hide' : 'Show'} quiet ${nq}`); set(olderBtn, `${older ? 'Hide' : 'Show'} older ${no}`);
    const h = (k) => count(sc, (r) => r.counts?.hidden?.[k] ?? 0); const skipped = count(sc, (r) => r.counts?.skipped ?? 0);
    olderBtn.title = `${h('merged')} merged, ${h('old')} older than ${view.windowDays ?? 7} days, ${h('nocommits')} no commits${skipped ? `, ${skipped} skipped for a bad name` : ''}`;
    const bad = sc.flatMap((r) => troubles(r).map((t) => `${r.name}: ${t}`)).join('; '); set(trouble, bad); trouble.title = bad;
  };
  const drawCount = () => {
    if (!count) return;
    const list = view?.repos ?? [];
    count.textContent = list.length ? String(list.reduce((n, r) => n + (r.counts.red ?? 0) + (r.counts.stuck ?? 0) + (r.counts.open ?? 0), 0)) : '';
  };

  // Project heading
  const troubles = (r) => {
    const out = []; const rd = r.read ?? {}; const has = (s) => !(r.na ?? []).includes(s);
    const off = (what, x) => out.push(`${what} not read${x.at == null ? ' yet' : ` since ${clock(x.at)}`}${x.why ? ` (${x.why})` : ''}`);
    if (rd.git && !rd.git.ok) { if (rd.git.at == null) out.push('not readable'); else off('git', rd.git); }
    if (rd.gh && !rd.gh.ok && has('pr')) off('GitHub', rd.gh);
    if (rd.remote && !rd.remote.ok && has('pushed')) off('remote', rd.remote);
    if (rd.deploy && !rd.deploy.ok && has('deployed')) off('deploy', rd.deploy);
    if (rd.base?.behindRemote) out.push(`local ${String(rd.base.ref).split('/').pop()} is older than GitHub`);
    return out;
  };

  // First row: the tags, a button for the projects without an active branch, the filters
  const drawTop = () => {
    const now = chosen()?.name ?? null; const list = repos(); const still = (r) => !active(r) && !kept.fav.includes(r.name) && r.name !== now; const rest = list.filter(still).length;
    const row = drawTags({ repos: list.filter((r) => idle || !still(r)).map((r) => ({ name: r.name, hue: hue(r.name), count: active(r) })), total: list.reduce((k, r) => k + active(r), 0), chosen: now, fav: kept.fav },
      { document, onPick: setTag, onFav: (names) => { kept.fav = [...names]; writeStore(storage, kept); draw(); } });
    tags.replaceChildren(row, ...(rest ? [button('link', idle ? 'Hide idle' : `${rest} idle`, 'x:idle')] : []));
    pick.replaceChildren(...FILTERS.flatMap(([k, tone]) => { const c = scope().reduce((sum, r) => sum + r.rows.filter((x) => (k === 'missing' ? missing(x) : x.state === k) && (!x.older || older) && ofKind(x)).length, 0); if (!c) { if (only === k) only = null; return []; } const b = button('brpick', null, `c:${k}`); b.dataset.count = k; b.dataset.state = k; b.setAttribute('aria-pressed', String(only === k)); if (tone) b.append(mark(tone)); if (k === 'missing') { b.append(mark('camera')); b.title = 'Branches with fewer screenshots than features'; } b.append(el('span', '', k === 'missing' ? `${c} ${c === 1 ? 'screenshot' : 'screenshots'} missing` : `${c} ${k}`)); return [b]; }));
    const one = chosen(); const counts = Object.fromEntries(KINDS.map((k) => [k, 0])); for (const r of scope()) for (const x of r.rows) if (fits(x)) counts[kindOf(x)]++;
    cats.replaceChildren(drawCats({ counts, chosen: kept.cat, colour: (k) => (one ? tint(hue(one.name), k) : `--bk-${k}`) }, { document, onPick: setCat })); // no hue of their own on All
  };

  const space = () => { const r = scroller.getBoundingClientRect?.() ?? {}; return [Math.max(320, Math.floor(r.width || 960) - 2), Math.max(320, Math.floor(r.height || 960) - 1)]; };
  const say = (text) => { empty.textContent = text; legend.hidden = true; zoom.place(null); scroller.prepend(empty); };
  const drawBody = () => {
    if (!view?.repos?.length) { for (const n of [tags, cats, pick]) n.replaceChildren(); say(view && !view.reading && goodAt ? 'No projects are set up' : err ? 'The branches could not be read' : 'Reading the branches'); return; }
    drawTop(); const rows = picked(); const one = chosen()?.name ?? null; const [width, height] = space(); size = `${width}x${height}`;
    if (!rows.length) { say('No active branch here'); return; }
    const dial = drawDial(view, rows, { document, width, height, zoom: one, hue, moved, animate: (row) => !drawn.has(row.id), open: open?.id });
    for (const x of rows) drawn.add(x.id); moved = new Set(); empty.remove();
    const key = [one, kept.cat, only, quiet, older].join('|'); look = `${key} ${size}`; zoom.place(dial, { key }); legend.hidden = false; fitLegend();
  };
  // The legend never lies over a name in the first view: then it folds to its button. A press on the button wins, in that picture.
  const fitLegend = () => {
    if (!zoom.first() || pressed === look) return; const v = scroller.getBoundingClientRect(); const left = v.left + (scroller.clientLeft || 0); const y = v.top + (scroller.clientTop || 0);
    const b = legendBox({ width: scroller.clientWidth || v.width, height: scroller.clientHeight || v.height, count: LEGEND.length });
    const meets = (n) => { const q = n.getBoundingClientRect(); return q.left - left < b.right && q.right - left > b.left && q.top - y < b.bottom && q.bottom - y > b.top; };
    legend.fold(kept.fold || [...scroller.querySelectorAll('[data-row]')].some(meets));
  };
  const reveal = (id) => shown && zoom.reveal(byKey(`b:${id}`));
  const focusBack = (n) => { if (!n) return; given = true; n.focus({ preventScroll: true }); given = false; }; // given back by the page: it lights nothing

  // Draw again; keep the zoom, the place, the open window and the focused control.
  const draw = () => {
    if (tags.querySelector('[data-dragging]')) { waiting = true; return; }
    const a = document.activeElement; const focusKey = a && (scroller.contains(a) || top.contains(a) || cats.contains(a)) ? a.dataset?.key : null;
    hideCard(); drawBody();
    if (focusKey) focusBack(byKey(focusKey));
    if (open) { if (findRow(open.id)) { fillDetail(); fillSide(); } else { note = 'The open branch left the list'; closePanel(false); } }
    if (zoom.first()) zoom.reveal(byKey(/^b:/.test(focusKey ?? '') ? focusKey : open ? `b:${open.id}` : ''), false); // a first view starts in the middle: the branch in hand stays in sight
    drawBar();
  };
  const refit = () => { if (shown && view && space().join('x') !== size) draw(); }; // another space, another circle

  // Node card
  function hideCard() { card.hidden = true; follow = null; keyed = false; heat(null); }
  // The card goes while the picture moves. When it stands again, the name the keys chose gets it back.
  function onMove(why) {
    if (why !== 'end') { moving = true; zoomed = why === 'zoom'; const id = follow; hideCard(); if (why === 'reveal' && id) { follow = id; keyed = true; heat(id); } return; }
    moving = false; const b = follow && byKey(`b:${follow}`); if (b && document.activeElement === b) { showCard(b); heat(b.dataset.row); } follow = null;
    if (zoomed && !b) { const n = [...scroller.querySelectorAll(':hover')].at(-1); if (n) point({ target: n }); } zoomed = false; // the wheel stops on a branch: it lights without another movement
  }
  // The keys chose a name: bring it into view, then light it.
  const choose = (b) => { keyed = true; follow = b.dataset.row; if (zoom.reveal(b)) return; heat(follow); if (!moving) showCard(b); };
  const idOf = (n) => n?.closest?.('[data-row]')?.dataset.row ?? n?.closest?.('[data-spoke]')?.dataset.spoke ?? null;
  // A spoke and its name light together, the rest fades.
  function heat(id) {
    const dial = scroller.querySelector('.brdial'); if (!dial || (dial.dataset.hot ?? null) === id) return; if (id) dial.dataset.hot = id; else delete dial.dataset.hot;
    dial.classList.toggle('hv', Boolean(id)); for (const n of [...dial.querySelectorAll('[data-spoke]'), ...dial.querySelectorAll('[data-row]')]) n.classList.toggle('hot', id != null && (n.dataset.spoke ?? n.dataset.row) === id);
  }
  const showCard = (node) => {
    const id = idOf(node); const found = id && findRow(id); if (!found) return; const { row, repo } = found;
    const s = node.dataset.node ?? [...scroller.querySelectorAll('[data-spoke]')].find((g) => g.dataset.spoke === id)?.querySelector('[data-now]')?.dataset.node ?? 'local';
    const c = row.cells[s]; const head = el('div', 'brcardh'); head.append(mark(markOf(row, s)), el('b', '', labelOf(s)), el('span', 'brw', c.word));
    const kids = [el('div', 'brcardn', row.branch), el('div', '', `${repo.name}, ${KIND_WORDS[kindOf(row)]}${row.title && row.title !== row.branch ? `: ${row.title}` : ''}`), head]; if (c.at != null) kids.push(el('div', '', `${stamp(c.at)}, ${fmtSince(c.at, view.now)}`)); if (row.stuck?.stage === s) kids.push(el('div', 'brcards', row.stuck.word)); if (c.note) kids.push(el('div', '', c.note));
    if (row.shots?.need) { const text = shotWords(row.shots); if (text) kids.push(el('div', missing(row) ? 'brcards' : '', text)); }
    card.replaceChildren(...kids); card.hidden = false;
    const r = node.getBoundingClientRect(); const k = card.getBoundingClientRect(); const vw = document.documentElement?.clientWidth ?? 1920; const vh = document.documentElement?.clientHeight ?? 1080;
    const left = Math.max(8, Math.min(r.left + r.width / 2 - k.width / 2, vw - k.width - 8)); const below = r.bottom + 20; const topY = below + k.height > vh - 8 ? r.top - k.height - 6 : below;
    card.style.setProperty('left', `${left}px`); card.style.setProperty('top', `${topY}px`);
  };

  // Left window: branch-detail.js draws it, this page docks it
  const fillDetail = () => { open.detail.update(findRow(open.id).row); for (const n of open.detail.el.querySelectorAll('[data-stage]')) if (n.dataset.stage === open.stage) n.dataset.at = '1'; else delete n.dataset.at; };
  const markOpen = () => {
    for (const b of root.querySelectorAll('[data-row]')) { const on = b.dataset.row === open?.id; if (on) b.dataset.open = '1'; else delete b.dataset.open; b.setAttribute('aria-expanded', String(on)); }
    for (const g of root.querySelectorAll('[data-spoke]')) if (g.dataset.spoke === open?.id) g.dataset.open = '1'; else delete g.dataset.open;
  };
  // The right side belongs to whoever offers it: side(row, element) is called when a branch opens, after every redraw and
  // for another branch, always with the same element, so a chat keeps its draft. false = no slot. The page puts nothing in it.
  const slot = el('div', 'brside');
  const closeSide = () => { slot.remove(); delete root.dataset.side; };
  // In a smaller window the slot lies over the dial (branch-dial.css): this many px of it are hidden.
  function covered() { if (!body.contains(slot)) return 0; const a = scroller.getBoundingClientRect(); const b = slot.getBoundingClientRect(); return Math.max(0, a.right - b.left); }
  const fillSide = () => { if (!side || !open) return; if (side(findRow(open.id).row, slot) === false) { closeSide(); refit(); return; } if (!body.contains(slot)) body.append(slot); root.dataset.side = 'open'; };
  // The dots of a spoke as they stand on the screen now: they fly to the line in the window, and back.
  const dotsOf = (id) => { const g = [...scroller.querySelectorAll('[data-spoke]')].find((n) => n.dataset.spoke === id); return g ? [...g.querySelectorAll('[data-node]')].map((n) => { const b = n.getBoundingClientRect(); return { stage: n.dataset.node, x: b.left + b.width / 2, y: b.top + b.height / 2 }; }) : []; };
  const repoOf = (r) => ({ name: r.name, hue: hue(r.name) });
  const openPanel = (id, stage, from) => {
    if (open?.id === id) { open.stage = stage; open.from = from; fillDetail(); }
    else {
      const { row, repo } = findRow(id); note = '';
      if (open) { Object.assign(open, { id, stage, from }); open.detail.update(row, { repo: repoOf(repo), at: stage, now: view.now }); }
      else {
        leaving?.(false); const mine = open = { id, stage, from, detail: null };
        mine.detail = drawDetail(row, { document, win, repo: repoOf(repo), stages: view.stages, at: stage, now: view.now, shots: view.shots !== false, shot, openTicket, from: () => dotsOf(mine.id), onClose: () => closePanel() });
        body.insertBefore(mine.detail.el, scroller); root.dataset.panel = 'open';
      }
      fillSide();
    }
    hideCard(); markOpen(); drawBar(); refit(); reveal(id); const box = open.detail.el; (box.querySelector('[tabindex="-1"]') ?? box.querySelector('button') ?? box).focus({ preventScroll: true });
    if (stage) box.querySelector('[data-at]')?.scrollIntoView?.({ block: 'nearest' });
  };
  // The window goes out of view first, then the dial takes the space. The keys are back on the name at once. leaving(settle) ends
  // a way out early: another branch opens, or the page goes.
  let leaving = null;
  function closePanel(back = true) {
    if (!open) { if (!back) leaving?.(false); return; } const { from, id, detail } = open; open = null; markOpen(); hideCard();
    const focus = () => focusBack(byKey(from) ?? byKey(`b:${id}`) ?? byKey(chosen() ? `t:${chosen().name}` : 't')); if (back) focus();
    let guard = null; const end = (settle = true) => {
      if (leaving !== end) return; leaving = null; if (guard != null) cancel(guard); detail.destroy(); detail.el.remove(); closeSide(); delete root.dataset.panel; if (!settle) return;
      refit(); reveal(id); if (back && (!document.activeElement || document.activeElement === document.body)) focus(); // its name was not drawn before
    };
    leaving = end; if (!back || !detail.leave) { end(); return; }
    detail.el.setAttribute('inert', ''); guard = later(end, 600); Promise.resolve(detail.leave()).then(() => end(), () => end());
  }

  // Reading
  const stop = () => { if (timer != null) cancel(timer); timer = null; };
  const arm = () => { stop(); if (shown && !paused) timer = later(tick, view?.reading ? READING_MS : Number(view?.refreshMs) > 0 ? Number(view.refreshMs) : 60000); };
  const still = (on) => { if (on) root.dataset.still = '1'; else delete root.dataset.still; }; // no motion while nobody looks
  const pause = () => { if (paused) return; paused = true; still(true); stop(); drawBar(); };
  function tick() { timer = null; if (!shown) return undefined; if (!watching()) { pause(); return undefined; } return refresh(view?.reading === true); }
  // Read times alone change only the bar and the open window, so the circle and an open card stay. They also stand in the notes
  // ("not read since 10:02") and as the time of a deployed or an unread cell.
  const cellOf = (id, c) => ({ ...c, at: id === 'deployed' || c.tone === 'unknown' ? 0 : c.at, note: c.note?.replace(/(\d{1,2} \w{3} )?\d{2}:\d{2}/g, '') });
  const steady = (v) => ({ ...v, now: 0, reading: false, machines: null, repos: v.repos?.map(({ read, ...r }) => ({ ...r, rows: r.rows.map((x) => ({ ...x, cells: Object.fromEntries(Object.entries(x.cells).map(([id, c]) => [id, cellOf(id, c)])) })) })) });
  const accept = (v) => {
    for (const r of v.repos ?? []) for (const x of r.rows) { if (stood.has(x.id) && stood.get(x.id) !== x.at) moved.add(x.id); stood.set(x.id, x.at); }
    view = v; err = false; goodAt = v.now ?? Date.now(); drawCount();
    const key = JSON.stringify(steady(v));
    if (!shown) { drawnKey = null; return; }
    if (key === drawnKey) { if (open && findRow(open.id)) fillDetail(); drawBar(); return; }
    drawnKey = key; draw();
  };
  const wanted = () => (older ? scope().filter(hiddenOf).map((r) => r.name) : []); const kin = new Map(); // project -> its hidden rows, as last read
  const fetchView = async (quick) => { // quick: the 5 s loop while the desk reads; it takes the hidden rows it has
    const out = await api('GET', '/api/branches');
    for (const n of wanted()) { // the hidden rows of a project come with its own question; they are marked, so they can go again
      if (!quick || !kin.has(n)) kin.set(n, (await api('GET', `/api/branches?repo=${encodeURIComponent(n)}&all=1`)).repos.find((x) => x.name === n)?.rows ?? []);
      const mine = out.repos.find((x) => x.name === n); if (!mine) continue;
      const known = new Set(mine.rows.map((x) => x.id)); mine.rows = [...mine.rows, ...kin.get(n).filter((x) => !known.has(x.id)).map((x) => ({ ...x, older: true }))];
    }
    return out;
  };
  function refresh(quick = false) {
    if (inflight) return inflight;
    inflight = (async () => {
      let again = false; const asked = wanted().join('\n');
      try { const v = await fetchView(quick); again = older && wanted().join('\n') !== asked && Boolean(view); if (!again) { note = ''; accept(v); } }
      catch (e) { err = true; if (e?.code === 'bad_query') older = false; if (!view) drawBody(); drawBar(); }
      finally { inflight = null; }
      if (shown && !watching()) pause();
      if (again && shown && !paused) return refresh();
      arm(); return undefined;
    })();
    return inflight;
  }
  const regain = () => { if (!shown) return; if (!watching()) { pause(); return; } if (paused) { paused = false; still(false); drawBar(); refresh(); } };
  document.addEventListener?.('visibilitychange', regain); win?.addEventListener?.('focus', regain); win?.addEventListener?.('blur', regain);

  // Controls
  const setTag = (name) => { const to = name || null; if ((chosen()?.name ?? null) === to) return undefined; kept.tag = to; only = null; writeStore(storage, kept); draw(); return older ? refresh() : undefined; };
  function setCat(kind) { kept.cat = kind; writeStore(storage, kept); draw(); }
  top.addEventListener('click', (ev) => {
    const b = ev.target.closest?.('[data-key]'); if (b?.dataset.count) { only = only === b.dataset.count ? null : b.dataset.count; draw(); }
    else if (b?.dataset.key === 'x:idle') { idle = !idle; drawTop(); byKey('x:idle')?.focus(); }
  });
  top.addEventListener('dragend', () => { if (waiting) { waiting = false; draw(); } });
  quietBtn.addEventListener('click', () => { quiet = !quiet; draw(); });
  olderBtn.addEventListener('click', () => { older = !older; if (older) { drawnKey = null; return refresh(); } draw(); return undefined; });
  scroller.addEventListener('click', (ev) => {
    const t = ev.target; const id = idOf(t);
    if (id) { const stage = t.closest('[data-node]')?.dataset.node; if (!stage && open?.id === id) closePanel(); else openPanel(id, stage ?? null, `b:${id}`); return undefined; }
    if (zoom.controls.contains(t) || legend.contains(t)) return undefined;
    if (t.closest?.('[data-hub]')) return setTag('');
    if (open) return closePanel(); // the background, a sector too, is Esc
    const sector = t.closest?.('[data-sector]')?.dataset.sector; return sector != null && !chosen() ? setTag(sector) : undefined;
  });

  const point = (ev) => { if (given || moving) return; const id = idOf(ev.target); if (!id) return; showCard(ev.target.closest('[data-node]') ?? ev.target.closest('[data-spoke]') ?? ev.target.closest('[data-row]')); heat(id); };
  // A picture that moves under a resting pointer sends the same signs as a pointer that moves: they do not take the light from a name the keys chose.
  const rests = (ev) => { const now = ev.clientX == null ? null : `${ev.clientX} ${ev.clientY}`; const same = now != null && now === seat; seat = now ?? seat; return same; };
  scroller.addEventListener('pointermove', rests); scroller.addEventListener('pointerover', (ev) => { if (!rests(ev) || !keyed) point(ev); });
  scroller.addEventListener('focusin', (ev) => { const b = ev.target.closest?.('[data-row]'); if (b && !given && b.matches?.(':focus-visible')) choose(b); else point(ev); });
  scroller.addEventListener('pointerout', (ev) => { if (idOf(ev.target) && !(keyed && rests(ev))) hideCard(); });
  scroller.addEventListener('focusout', hideCard);
  // Keys: the arrows walk round the rim. Enter and Space are the button's own.
  scroller.addEventListener('keydown', (ev) => {
    if (ev.altKey || ev.ctrlKey || ev.metaKey || !ev.target.closest?.('[data-row]')) return; const list = [...scroller.querySelectorAll('[data-row]')]; const i = list.findIndex((b) => b.dataset.row === ev.target.closest('[data-row]').dataset.row);
    const to = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: -1 }[ev.key]; if (to === undefined) return;
    ev.preventDefault?.(); hideCard(); const b = list.at(to % list.length); given = true; b.focus({ preventScroll: true }); given = false; choose(b);
  });
  const onKey = (ev) => {
    if (ev.key !== 'Escape' || !shown || ev.defaultPrevented) return;
    if (!card.hidden) { hideCard(); if (!open || !open.detail.el.contains(ev.target)) return; }
    const t = ev.target; if (open && (t === document || t === document.body || root.contains(t))) { ev.preventDefault?.(); closePanel(); }
  };
  document.addEventListener?.('keydown', onKey);

  // The header can wrap on a small window, so the page measures where it starts.
  const fit = () => { const y = Math.round(root.getBoundingClientRect?.().top ?? 0); if (y > 0) root.style.setProperty('--br-top', `${y}px`); };
  win?.addEventListener?.('resize', () => { fit(); refit(); });

  return {
    show() {
      if (shown) return inflight ?? Promise.resolve();
      shown = true; paused = !watching(); still(paused); fit(); drawnKey = null; draw();
      return paused ? Promise.resolve() : refresh();
    },
    hide() { shown = false; paused = false; stop(); hideCard(); closePanel(false); },
    // One look at the kept answer at page load: is the page on, and the number for the tab. It never starts a read.
    async prime() {
      try { const v = await api('GET', '/api/branches?peek=1'); const on = v?.enabled === true; if (tab) tab.hidden = !on; if (on && !shown) { view = v; if (v.repos?.length) goodAt = v.now ?? null; drawCount(); } }
      catch { /* the tab stays as it is */ }
    },
  };
}

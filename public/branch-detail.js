// Delta 2026-12-22 (T-0208 round 2): the left window of the Branches page: one branch, its newest screenshot and its nine stages in time.
// Round 3: the category in words, how many screenshots there are of how many needed, a step through them, every feature ticket.
// The life of the branch stands in it as a git graph (branch-graph.js); the dots fly in from the dial and back (motion below).
// Owner 12-22: "when clicked in a branch that shouls be shown in details in liner way with mobing in and out f vew animation".
// Owner 12-22: "sho left sub window for branch details awith latest progress and ss".
// Drawing only: branches.js opens and closes it and puts it on the page. Every text goes in with textContent.

import { catColour, kindMark, kindOf, shotWords, tint } from './branch-dial.js';
import { breaks, drawGraph, point, safeUrl, stamp } from './branch-graph.js';
import { sentenceOf, signOf } from './branch-progress.js';
import { KIND_WORDS } from './branch-cats.js';

const SVG = 'http://www.w3.org/2000/svg';
const MACHINE = { qserver: 'QServer', mac: 'Mac', github: 'Only on GitHub' };
const CAMERA = ['M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z', 'M12 10a3 3 0 1 0 0 6 3 3 0 0 0 0-6z']; // Lucide camera
const NEWER = 'M15 18l-6-6 6-6'; const OLDER = 'M9 18l6-6-6-6'; const UNREAD = 'The screenshot could not be read';
const IN = 250; const OUT = 240; const FLY = 240; const ALL = 450; const WORDS = 150; const MOST = 60; // ms: the frame in, all of the way out, one dot, all dots, the words after them; how many dots fly

// What the desk counted; null while it has not counted, or may not say.
const counted = (row) => (row.shots && row.shots.state !== 'unknown' && Number.isInteger(row.shots.have) ? row.shots : null);

// opts: document, win (default: the browser's own), repo (its answer entry; a plain name has no colour), stages, at (the clicked stage), now, shots (false = the desk has none), shot(id, n) (the n-th screenshot, 0 = the newest, with x-shot-total; past the end = 404), openTicket(key), onClose,
//   events(id): a promise of the life of the branch ({ events, base, whole, unread }), asked when it opens and when its row changes; until then its nine stages stand.
//   from(): the dots of this branch on the dial now, in client px (read at the start of each movement): [{ lane: 'git' | 'work', kind, i, x, y, fold }], i = the place in row.trail; a folded one has
//     the x, y of its fold. The line is found by kind and second, never by i in the events. Also { stage, x, y } for the nine stages.
//   at: { lane, kind, i } opens at that point (its detail shows), a stage id marks its line; slide: false = the frame stands at once.
// update(row, more): more may carry a new repo, at, now, stages, shots or from. A new `at` is scrolled into view; a refresh never scrolls. Another row: its dots fly in, the frame stays.
// leave(): the way out; the promise ends when it is over, at once without motion. The page then calls destroy(), which also ends everything at any time.
export function drawDetail(row, opts) {
  const document = opts.document ?? globalThis.document; const win = opts.win ?? globalThis; const URLS = win.URL ?? globalThis.URL;
  const el = (tag, cls, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; n.append(...kids.filter((k) => k != null && k !== '')); return n; };
  const button = (cls, text) => { const b = el('button', cls, text); b.setAttribute('type', 'button'); return b; };
  const icon = (cls, ...paths) => { const s = document.createElementNS(SVG, 'svg'); s.setAttribute('class', cls); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); for (const d of paths) { const p = document.createElementNS(SVG, 'path'); p.setAttribute('d', d); s.append(p); } return s; };
  const mark = (tone) => {
    const g = el('span', 'brg'); g.dataset.g = tone; g.setAttribute('aria-hidden', 'true');
    if (tone === 'merge') g.append(icon('brmerge', 'M18 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', 'M6 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', 'M6 21V9a9 9 0 0 0 9 9'));
    return g;
  };
  const link = (text, url, key) => {
    const u = safeUrl(url); if (!u) return el('span', '', text);
    const a = el('a', '', text); a.setAttribute('href', u); a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener noreferrer'); a.dataset.key = key; return a;
  };

  let o = { ...opts }; let clock = Date.now(); let drawnKey = null; let gone = false;
  let large = null; // { layer, from, key, draw } while the picture is open large
  const repo = () => (typeof o.repo === 'string' ? { name: o.repo } : o.repo);
  const now = () => o.now + (Date.now() - clock);

  const root = el('aside', 'bdwin'); root.setAttribute('id', 'brPanel'); root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Branch detail');
  const title = el('h2', 'bdtitle'); title.setAttribute('tabindex', '-1');
  const shut = button('x', 'Close'); shut.addEventListener('click', () => o.onClose?.());
  const meta = el('div', 'bdmeta'); const what = el('p', 'bdwhat'); const sayLine = el('p', 'bdsay'); const shot = el('div', 'bdshot'); const info = el('div', 'bdinfo');
  const scroller = el('div', 'bdscroll', meta, what, shot, info); scroller.setAttribute('tabindex', '0'); scroller.setAttribute('role', 'region'); scroller.setAttribute('aria-label', 'Progress and links');
  const graph = drawGraph({ document, win, now: () => now() }); const links = el('div', 'bdfacts'); info.append(el('div', 'bdinfoh', el('h3', '', 'Latest progress'), graph.note), graph.el, graph.legend, el('h3', '', 'Links'), links);
  root.append(el('div', 'bdhead', title, shut), sayLine, scroller);
  root.addEventListener('keydown', (ev) => { if (ev.key !== 'Escape' || ev.defaultPrevented) return; ev.preventDefault(); o.onClose?.(); });

  // Head
  const drawHead = () => {
    // The whole name, the type and the date paler; it breaks after "/", "-" and "_".
    const [, pale, strong] = /^((?:[\w.-]+\/)*(?:\d{4}-\d{2}-\d{2}-)?)(.+)$/s.exec(row.branch) ?? [null, '', row.branch];
    const parts = (text) => breaks(document, text); title.replaceChildren(...(pale ? [el('span', 'bdpale', ...parts(pale)), el('wbr')] : []), el('span', '', ...parts(strong)));
    const { name, hue } = repo(); const project = el('span', 'bdproj', name); if (hue != null) project.setAttribute('style', `--t:var(${tint(hue)})`);
    const id = kindOf(row); const kind = el('span', 'bdkind', kindMark(document, id, catColour(id)), KIND_WORDS[id]);
    // Where the branch is and what is next, in the words of the Stages row (branch-progress.js).
    const s = sentenceOf(row, now()); const at = s.next ? s.text.lastIndexOf(s.next) : -1; sayLine.replaceChildren(mark(signOf(s)), at < 0 ? el('span', '', s.text) : el('span', '', s.text.slice(0, at), el('b', 'bdsaynext', s.next), s.text.slice(at + s.next.length)));
    sayLine.dataset.tone = s.tone; sayLine.dataset.case = s.id; if (s.cannot) sayLine.title = s.cannot; else sayLine.removeAttribute('title');
    meta.replaceChildren(...[project, kind, el('span', 'bdwhere', (row.machines ?? []).map((m) => MACHINE[m] ?? m).join(', '))].filter(Boolean));
    what.textContent = row.title ?? row.subject ?? ''; what.hidden = !what.textContent;
  };

  const fact = (name, ...kids) => el('div', 'bdfact', el('span', 'bdkey', name), el('div', '', ...kids));
  const ranWord = (c) => ({ green: 'passed', red: 'failed' }[c.word] ?? c.word);
  const none = (text) => el('span', 'bdnone', text);
  // The life of the branch: its nine stages until the desk answers, then the events. An answer in mid-flight waits for the dots.
  let life = null; let asked = null; let lifeKey = null; let late = false; let waits = false; // waits: a question is open; life: the last answer for this row; asked: the last question
  const drawGraphNow = () => { graph.list.setAttribute('style', `--t:var(${catColour(kindOf(row))})`); graph.set({ row, stages: o.stages, events: life?.events ?? null, base: life?.base, whole: life?.whole, unread: life?.unread, at: o.at }); };
  const look = () => { graph.measure(); graph.toEnd(); if (o.at) graph.el.querySelector('[data-at]')?.scrollIntoView?.({ block: 'nearest' }); };
  const showLife = () => { late = false; const held = graph.el.contains(document.activeElement); drawGraphNow(); look(); if (held) (graph.el.querySelector('[tabindex="0"]') ?? title).focus({ preventScroll: true }); };
  // New events for a graph on show: the line that has the focus keeps it, also when its detail or a link in it had it.
  const moreLife = () => {
    const held = graph.el.contains(document.activeElement) ? document.activeElement.closest('li')?.querySelector('[data-key]')?.dataset.key ?? '' : null; finish(); drawGraphNow();
    if (held != null) ([...graph.el.querySelectorAll('[data-key]')].find((n) => n.dataset.key === held) ?? title).focus({ preventScroll: true });
  };
  const same = (a, b) => JSON.stringify([a.events, a.base, a.whole, a.unread]) === JSON.stringify([b.events, b.base, b.whole, b.unread]);
  // What of a row says that its life went on; the times of a read do not.
  const keyOfLife = () => JSON.stringify([row.id, row.tip, row.state, row.at, row.doneAt, row.complete, row.completeAt, row.pr?.number, row.pr?.state, ...Object.entries(row.cells).map(([id, c]) => [c.tone, c.word, c.url, id === 'deployed' || c.tone === 'unknown' ? 0 : c.at])]);
  const askLife = async () => {
    if (typeof o.events !== 'function') return; const key = keyOfLife(); if (key === lifeKey && (waits || !life?.unread?.length)) return; // while a source is not read, each refresh asks again
    lifeKey = key; const mine = asked = {}; waits = true;
    try {
      const v = await o.events(row.id); if (asked !== mine || gone || going || !Array.isArray(v?.events)) return;
      const before = life; life = v; if (before) { if (!same(before, v)) moreLife(); } else if (flight) late = true; else showLife();
    } catch { if (asked === mine) lifeKey = null; } // the graph on show stays; the next change asks again
    finally { if (asked === mine) waits = false; }
  };
  const drawInfo = () => {
    const held = document.activeElement; const key = held && info.contains(held) ? held.dataset.key ?? '' : null;
    drawGraphNow(); links.replaceChildren(); const pr = row.pr; const ci = row.cells.ci;
    links.append(fact('Pull request', ...(pr ? [link(`#${pr.number}`, pr.url, 'pr'), ` ${[pr.draft ? 'draft' : pr.state, pr.base && `into ${pr.base}`].filter(Boolean).join(', ')}`, pr.title && pr.title !== row.title ? el('div', '', pr.title) : null] : [none('No pull request')])));
    const ran = ci && !['na', 'none'].includes(ci.tone);
    links.append(fact('CI tests', ran ? link(ci.url ? `${ranWord(ci)}, open the run` : ranWord(ci), ci.url, 'ci') : none(ci?.s === 'past' ? 'Not read after a merge' : ci?.tone === 'na' ? 'No CI in this project' : 'No CI run')));
    const keys = [...new Set([row.ticket?.key, ...(row.features ?? [])].filter(Boolean))]; // its own ticket first, then the other features on it
    const tickets = keys.map((k) => { const b = button('link bdticket', k); b.dataset.key = `ticket:${k}`; b.addEventListener('click', () => o.openTicket?.(k)); return b; });
    links.append(fact(keys.length > 1 ? 'Tickets' : 'Ticket', keys.length ? el('div', 'bdtickets', ...tickets) : none('No ticket')));
    const sha = row.tip ? el('span', 'bdmono', String(row.tip).slice(0, 8)) : none('No commit'); if (row.tip) sha.title = row.tip;
    links.append(fact('Last commit', sha, ` ${[row.by, stamp(row.tipAt)].filter(Boolean).join(', ')}`, row.subject ? el('div', '', row.subject) : null));

    if (key != null) ([...info.querySelectorAll('[data-key]')].find((n) => n.dataset.key === key) ?? title).focus({ preventScroll: true });
  };
  const draw = () => {
    const key = JSON.stringify([row, repo().name, repo().hue, o.at, Math.floor(now() / 60000)]); if (key === drawnKey) return; // nothing new: a text selection stays
    finish(); // the dots that fly belong to the old list
    drawnKey = key; const { scrollTop } = scroller; drawHead(); drawTally(); drawInfo(); scroller.scrollTop = scrollTop;
  };
  // The page puts the window in after this call, so look one step later; and once more when the picture has its height, unless the reader scrolled.
  let placed; // where the last look left the scroller
  const showStage = () => { if (o.at) queueMicrotask(() => { if (gone) return; root.querySelector('[data-at]')?.scrollIntoView?.({ block: 'nearest' }); placed = scroller.scrollTop ?? null; }); };
  const settle = () => { if (o.at && (scroller.scrollTop ?? null) === placed) showStage(); };

  // Pictures, newest first, one in memory at a time
  let at = 0; let on = null; // the asked one; the one on show: { n, url, label }
  let all = 1; let asking = null; let none404 = false; let trouble = ''; // all: how many there are, as the last answer said
  const tally = el('p', 'bdtally'); const frame = el('div', 'bdframe'); const said = el('span', 'bdsaid');
  const step = (by) => { const n = at + by; if (n < 0 || n >= all) return; at = n; load(); };
  const pager = () => {
    const make = (name, path, by) => { const b = button('bdstep', icon('bdchev', path)); b.setAttribute('aria-label', name); b.title = name; b.addEventListener('click', () => step(by)); return b; };
    const newer = make('Newer screenshot', NEWER, -1); const older = make('Older screenshot', OLDER, 1); const where = el('span', 'bdof'); where.setAttribute('aria-live', 'polite');
    const box = el('span', 'bdpager', newer, where, older); box.addEventListener('click', (ev) => ev.stopPropagation()); // the large picture closes on a click
    // Not `disabled`: a button that ends the list keeps the focus.
    return { box, draw() { box.hidden = o.shots === false || all < 2; const text = `${at + 1} of ${all}`; if (where.textContent !== text) where.textContent = text; newer.setAttribute('aria-disabled', String(at === 0)); older.setAttribute('aria-disabled', String(at + 1 >= all)); } };
  };
  const small = pager(); const caption = el('div', 'bdshotat', said, small.box); shot.append(tally, frame, caption);
  const img = el('img'); const openBtn = button('bdpic', img); openBtn.title = 'Open large'; openBtn.setAttribute('aria-label', 'Open the screenshot large'); openBtn.addEventListener('click', () => openLarge());
  const drawTally = () => { const c = counted(row); tally.hidden = !c; drawNone(); if (!c) { tally.replaceChildren(); return; } tally.dataset.state = c.state; tally.replaceChildren(...(c.state === 'missing' ? [icon('brcamera', ...CAMERA)] : []), c.state === 'none_needed' ? 'Screenshots: none needed' : shotWords(c)); };
  // None needed and none there: the line alone, no box; also while the desk still looks.
  const drawNone = () => { const none = counted(row)?.state === 'none_needed' && !on && o.shots !== false && (none404 || !!asking); if (none) shot.dataset.none = '1'; else delete shot.dataset.none; frame.hidden = none; if (none) caption.hidden = true; };
  const words = () => [on?.label, on && trouble].filter(Boolean).join('. ');
  const drawShot = () => { said.textContent = words(); small.draw(); caption.hidden = !on && small.box.hidden; drawNone(); if (asking && on) frame.dataset.busy = '1'; else delete frame.dataset.busy; large?.draw(); };

  const closeLarge = () => { if (!large) return; const { layer, from, key } = large; large = null; document.removeEventListener('keydown', key, true); layer.remove(); if (root.contains(from)) from.focus({ preventScroll: true }); };
  const openLarge = () => {
    if (large || !on) return;
    const big = el('img'); const text = el('span'); const pages = pager(); const close = button('x', 'Close');
    const layer = el('div', 'bdlarge', el('div', 'bdlargebar', text, pages.box, close), big); layer.setAttribute('role', 'dialog'); layer.setAttribute('aria-modal', 'true'); layer.setAttribute('aria-label', 'Screenshot');
    const key = (ev) => {
      const by = ev.altKey || ev.ctrlKey || ev.metaKey ? 0 : { ArrowLeft: -1, ArrowRight: 1 }[ev.key] ?? 0;
      if (ev.key === 'Tab') { const stops = pages.box.hidden ? [close] : [...pages.box.querySelectorAll('button'), close]; const i = stops.indexOf(document.activeElement); ev.preventDefault(); stops[ev.shiftKey ? (i > 0 ? i - 1 : stops.length - 1) : (i + 1) % stops.length].focus(); }
      if (!by && ev.key !== 'Escape') return; ev.preventDefault(); ev.stopPropagation(); if (by) step(by); else closeLarge();
    };
    const draw = () => { if (on && big.getAttribute('src') !== on.url) { big.setAttribute('src', on.url); big.setAttribute('alt', `Screenshot ${on.n + 1}, large`); } text.textContent = words(); pages.draw(); if (asking) layer.dataset.busy = '1'; else delete layer.dataset.busy; };
    layer.addEventListener('click', closeLarge); document.addEventListener('keydown', key, true); // before the page's own keys, wherever the focus is
    large = { layer, from: openBtn, key, draw }; draw(); root.append(layer); close.focus({ preventScroll: true });
  };
  const free = () => { closeLarge(); if (on) URLS.revokeObjectURL(on.url); on = null; img.removeAttribute('src'); };
  const say = (text) => { free(); frame.replaceChildren(el('p', 'bdnoshot', text)); drawShot(); settle(); };
  img.addEventListener('error', () => { if (on && img.getAttribute('src') === on.url) say(UNREAD); });

  // Asks for number `at`. The picture on show stays until the new one is there; an answer that is not the last asked one is dropped.
  async function load() {
    const mine = {}; asking = mine; trouble = ''; none404 = false;
    if (o.shots === false) { asking = null; say('Screenshots are off'); return; }
    if (!on) frame.replaceChildren(el('div', 'bdpic bdwait', 'Loading the screenshot'));
    drawShot(); let cut = Infinity;
    try {
      let res = await o.shot(row.id, at); if (asking !== mine) return;
      while (at > 0 && res?.status === 404) { // a file went away: the list ends before it
        all = cut = at; at -= 1; if (on?.n === at) { asking = null; drawShot(); return; }
        drawShot(); res = await o.shot(row.id, at); if (asking !== mine) return;
      }
      if (res?.ok) {
        const blob = await res.blob(); if (asking !== mine) return;
        const name = String(res.headers.get('x-shot-name') ?? '').replace(/\.\w{3,4}$/, ''); const time = Date.parse(res.headers.get('x-shot-at') ?? ''); const when = Number.isNaN(time) ? '' : stamp(time);
        all = Math.max(at + 1, Math.min(cut, Number(res.headers.get('x-shot-total')) || 0)); const what = at ? 'Saved screenshot' : 'Newest saved screenshot'; const first = !on; if (on) URLS.revokeObjectURL(on.url);
        on = { n: at, url: URLS.createObjectURL(blob), label: [what, name === 'screenshot' ? '' : name, when].filter(Boolean).join(', ') }; asking = null;
        img.setAttribute('alt', `${what} of this branch`); img.setAttribute('src', on.url); if (first) frame.replaceChildren(openBtn);
        drawShot(); if (first) settle(); return;
      }
      if (res?.status === 404 || res?.status === 403) { asking = null; none404 = true; say('No screenshot saved'); return; }
    } catch { if (asking !== mine) return; }
    asking = null; if (!on) { say(UNREAD); return; }
    at = on.n; trouble = UNREAD; drawShot();
  }
  const restart = () => { asking = null; free(); at = 0; all = 1; load(); };
  // The count of the same branch changed: a new file is the newest one now. Who looks at an older one is left alone.
  const recount = (before) => {
    const was = before?.have ?? null; const is = counted(row)?.have ?? null; if (was === is) return;
    if (at === 0 && !large && !asking && is != null && (was == null ? none404 && is > 0 : is > was)) load();
  };

  // Motion: transform and opacity only, by the page's own animations, so an end at any moment leaves the plain window behind.
  // The dots fly in a layer over the page (the window would cut them); the real ones wait unseen. A timer ends it all: a hidden page sends no end events.
  let flight = null; let going = null; // { layer, anims, timer, flyers, top }; the promise of leave()
  const wait = (f, ms) => (win.setTimeout ?? globalThis.setTimeout).call(win, f, ms); const unwait = (t) => (win.clearTimeout ?? globalThis.clearTimeout).call(win, t);
  const moves = () => typeof root.animate === 'function' && root.parentNode && document.visibilityState !== 'hidden' && !win.matchMedia?.('(prefers-reduced-motion: reduce)').matches && !root.closest('[data-still]');
  const finish = () => { if (!flight) return; const { layer, anims, timer } = flight; flight = null; unwait(timer); for (const a of anims) a.cancel(); layer.remove(); if (late && !gone && !going) showLife(); };
  const centre = (n) => { const b = n.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; };
// The dots of this branch on the dial: { lane, kind, i, x, y }, or { stage, x, y }. The newest MOST fly.
  const places = () => { let list = []; try { list = o.from?.() ?? []; } catch { /* the dial is between two drawings: the dots just appear */ } return list.filter((d) => Number.isFinite(d.x) && Number.isFinite(d.y)).slice(-MOST).map((d) => ({ ...d, id: d.stage ?? `${d.lane}:${d.i}` })); };
  // Where each stage lands: on its point, or at the edge of the graph when that point is out of view (then it fades).
  const lines = () => { const view = graph.el.getBoundingClientRect(); return graph.lines().map((d) => { const home = centre(d.mine); const y = Math.max(view.top + 4, Math.min(view.bottom - 4, home.y)); return { ...d, home: { x: home.x, y }, seen: Math.abs(y - home.y) < 1 }; }); };
  const landings = (all, spots) => spots.flatMap((spot) => { const line = spot.stage != null ? all.find((d) => d.stages.includes(spot.stage)) : all.find((d) => d.d === graph.lineOf(spot)); return line ? [{ ...line, id: spot.id, spot }] : []; }).sort((a, b) => all.findIndex((d) => d.d === a.d) - all.findIndex((d) => d.d === b.d));
  const start = (ms, done) => { const f = { layer: el('div', 'bdfly'), anims: [], flyers: new Map(), top: scroller.scrollTop }; f.layer.setAttribute('aria-hidden', 'true'); root.parentNode.append(f.layer); f.timer = wait(done, ms); flight = f; return f; };
  const play = (f, n, frames, duration, delay = 0, easing = 'cubic-bezier(.2,.8,.4,1)') => f.anims.push(n.animate(frames, { duration, delay, easing, fill: 'both' }));
  const flyer = (f, { id, r, home }) => { const n = point(document, r.step ? { role: r.role, state: r.state } : r); n.dataset.dot = id; n.style.setProperty('left', `${home.x - 10}px`); n.style.setProperty('top', `${home.y - 10}px`); f.layer.append(n); f.flyers.set(id, n); return n; };
  const shift = (from, to, scale) => `translate(${(from.x - to.x).toFixed(1)}px,${(from.y - to.y).toFixed(1)}px) scale(${scale})`;
  const spoken = (li) => [...li.querySelectorAll('.bdtext'), ...li.querySelectorAll('.bdtime')];

  const enter = (slide) => {
    finish(); if (gone || going || !moves()) return;
    look(); const from = places(); const all = lines(); const flying = landings(all, from); const pause = Math.min(30, (ALL - FLY) / Math.max(1, flying.length - 1));
    const landed = flying.length ? FLY + pause * (flying.length - 1) : 0; const f = start(landed + WORDS + 20, finish);
    if (slide) play(f, root, [{ transform: 'translateX(45%)', opacity: 0 }, { transform: 'none', opacity: 1 }], IN);
    flying.forEach((d, i) => play(f, flyer(f, d), [{ transform: shift(d.spot, d.home, 0.7), opacity: 1 }, { transform: 'none', opacity: d.seen ? 1 : 0 }], FLY, i * pause));
    for (const d of all) {
      if (!d.seen) continue; const lands = flying.some((x) => x.mine === d.mine);
      play(f, d.mine, lands ? [{ opacity: 0 }, { opacity: 0, offset: 0.999 }, { opacity: 1 }] : [{ opacity: 0 }, { opacity: 1 }], lands ? landed : WORDS, lands ? 0 : landed, 'linear');
      for (const n of spoken(d.li)) play(f, n, [{ opacity: 0 }, { opacity: 1 }], WORDS, landed);
    }
    if (graph.lanes()) play(f, graph.lanes(), [{ transform: 'scaleY(0)', opacity: 0 }, { transform: 'none', opacity: 1 }], 200, Math.max(0, landed - 200)); // from the top
  };
  const leave = () => {
    if (going) return going; let end; going = new Promise((ok) => { end = ok; }); going.end = end;
    closeLarge();
    if (gone || !moves()) { finish(); end(); return going; }
    // From where everything is now, also in the middle of the way in.
    const now9 = new Map([...(flight?.flyers ?? [])].map(([stage, n]) => [stage, centre(n)])); const { transform, opacity } = win.getComputedStyle?.(root) ?? { transform: 'none', opacity: 1 }; finish();
    const to = places(); const all = lines(); graph.quiet(); const f = start(OUT, end); root.style.setProperty('pointer-events', 'none'); // the last frame stays until destroy()
    play(f, root, [{ transform, opacity }, { transform: 'translateX(45%)', opacity: 0 }], OUT - 20, 0, 'cubic-bezier(.5,0,.8,.4)');
    const flying = landings(all, to); const pause = 40 / Math.max(1, flying.length - 1);
    flying.forEach((d, i) => { play(f, flyer(f, d), [{ transform: now9.has(d.id) ? shift(now9.get(d.id), d.home, 1) : 'none', opacity: d.seen ? 1 : 0 }, { transform: shift(d.spot, d.home, 0.7), opacity: 1 }], OUT - 60, (flying.length - 1 - i) * pause); play(f, d.mine, [{ opacity: 0 }, { opacity: 0 }], 1); });
    if (graph.lanes()) play(f, graph.lanes(), [{ opacity: 1 }, { opacity: 0 }], 120);
    for (const d of all) if (d.seen) for (const n of spoken(d.li)) play(f, n, [{ opacity: 1 }, { opacity: 0 }], 80);
    return going;
  };
  scroller.addEventListener('scroll', () => { if (flight && !going && Math.abs(scroller.scrollTop - flight.top) > 1) finish(); }); // the dots would miss their places

  const pointAt = () => { if (o.at && typeof o.at === 'object') graph.openAt(o.at); };
  draw(); pointAt(); load(); showStage(); askLife(); queueMicrotask(() => { enter(o.slide !== false); }); // after the page has put it in
  return {
    el: root, leave,
    update(next, more = {}) {
      if (gone || going) return;
      const other = next.id !== row.id; const before = counted(row); if (more.now != null) clock = Date.now();
      o = { ...o, ...(other ? { at: null } : {}), ...more }; row = next; if (other) { life = null; asked = null; lifeKey = null; late = false; waits = false; graph.clear(); } draw(); if (more.at) pointAt(); askLife();
      if (other) { scroller.scrollTop = 0; restart(); } else recount(before);
      if (more.at) showStage();
      if (other) queueMicrotask(() => { enter(false); });
    },
    destroy() { if (gone) return; gone = true; asking = null; asked = null; finish(); graph.destroy(); going?.end(); free(); root.remove(); },
  };
}

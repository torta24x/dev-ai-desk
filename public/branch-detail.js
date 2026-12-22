// Delta 2026-12-22 (T-0208 round 2): the left window of the Branches page: one branch, its newest screenshot and its nine stages in time.
// Round 3: the category in words, how many screenshots there are of how many needed, a step through them, every feature ticket.
// Owner 12-22: "sho left sub window for branch details awith latest progress and ss".
// Drawing only: branches.js opens and closes it and puts it on the page. Every text goes in with textContent.

import { kindMark, kindOf, markOf, shotWords, tint } from './branch-dial.js';
import { KIND_WORDS } from './branch-cats.js';

const SVG = 'http://www.w3.org/2000/svg';
const MACHINE = { qserver: 'QServer', mac: 'Mac', github: 'Only on GitHub' };
const STATE = { red: ['Red', 'bad'], stuck: ['Stuck', 'stuck'], open: ['Open', 'run'], quiet: ['Quiet', 'info'], merged: ['Merged', 'merge'], closed: ['Closed', 'na'], nocommits: ['No commits', 'none'] };
const MOVES = new Set(['good', 'run', 'bad', 'info']); // the tones of a stage where something happened
const CAMERA = ['M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z', 'M12 10a3 3 0 1 0 0 6 3 3 0 0 0 0-6z']; // Lucide camera
const NEWER = 'M15 18l-6-6 6-6'; const OLDER = 'M9 18l6-6-6-6'; const UNREAD = 'The screenshot could not be read';
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const two = (n) => String(n).padStart(2, '0');
const stamp = (ms) => { if (ms == null) return ''; const d = new Date(ms); return `${d.getDate()} ${MONTH[d.getMonth()]} ${two(d.getHours())}:${two(d.getMinutes())}`; };
const since = (at, now) => { const m = Math.floor((now - at) / 60000); return m < 1 ? 'now' : m < 60 ? `${m} m` : m < 2880 ? `${Math.floor(m / 60)} h` : `${Math.floor(m / 1440)} d`; };
const ago = (at, now) => { const s = since(at, now); return s === 'now' ? s : `${s} ago`; };
const safeUrl = (u) => (typeof u === 'string' && u.startsWith('https://github.com/') ? u : null);

// What the desk counted; null while it has not counted, or may not say.
const counted = (row) => (row.shots && row.shots.state !== 'unknown' && Number.isInteger(row.shots.have) ? row.shots : null);

// The stage that moved last; of two at the same time, the later one. Deployed holds the time of the read, not of the deploy.
function newest(row, stages) {
  let best = null;
  for (const { id } of stages) { const c = row.cells[id]; if (id !== 'deployed' && MOVES.has(c.tone) && c.at != null && (!best || c.at >= best.at)) best = { id, at: c.at }; }
  return best?.id ?? null;
}

// opts: document, win (default: the browser's own), repo (its answer entry; a plain name has no colour), stages, at (the clicked stage), now, shots (false = the desk has none), shot(id, n) (the n-th screenshot, 0 = the newest, with x-shot-total; past the end = 404), openTicket(key), onClose.
// update(row, more): more may carry a new repo, at, now, stages or shots. A new `at` is scrolled into view; a refresh never scrolls.
export function drawDetail(row, opts) {
  const document = opts.document ?? globalThis.document; const URLS = opts.win?.URL ?? globalThis.URL;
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
  const meta = el('div', 'bdmeta'); const what = el('p', 'bdwhat'); const shot = el('div', 'bdshot'); const info = el('div', 'bdinfo');
  const scroller = el('div', 'bdscroll', meta, what, shot, info); scroller.setAttribute('tabindex', '0'); scroller.setAttribute('role', 'region'); scroller.setAttribute('aria-label', 'Progress and links');
  root.append(el('div', 'bdhead', title, shut), scroller);
  root.addEventListener('keydown', (ev) => { if (ev.key !== 'Escape' || ev.defaultPrevented) return; ev.preventDefault(); o.onClose?.(); });

  // Head
  const drawHead = () => {
    title.textContent = row.branch;
    const { name, hue } = repo(); const project = el('span', 'bdproj', name); if (hue != null) project.setAttribute('style', `--t:var(${tint(hue, 'feature')})`);
    const id = kindOf(row); const kind = el('span', 'bdkind', kindMark(document, id, hue == null ? `--bk-${id}` : tint(hue, id)), KIND_WORDS[id]);
    const [word, tone] = STATE[row.state] ?? [row.state, 'none'];
    const state = el('span', 'bdstate', mark(tone), row.stuck?.word ?? [word, row.movedAt == null ? '' : since(row.movedAt, now())].join(' ').trim()); state.dataset.state = row.state;
    meta.replaceChildren(...[project, kind, state, el('span', 'bdwhere', (row.machines ?? []).map((m) => MACHINE[m] ?? m).join(', '))].filter(Boolean));
    what.textContent = row.title ?? row.subject ?? ''; what.hidden = !what.textContent;
  };

  // Latest progress: the nine stages, one line of time
  const drawStage = (s, last) => {
    const c = row.cells[s.id]; const li = el('li', MOVES.has(c.tone) ? '' : 'bdoff'); li.dataset.stage = s.id; li.dataset.tone = c.tone;
    if (row.stuck?.stage === s.id) li.dataset.stuck = '1';
    if (o.at === s.id) li.dataset.at = '1';
    const text = el('div', 'bdtext', !MOVES.has(c.tone) && c.note?.startsWith(c.word) ? null : el('span', 'bdword', c.word), c.note ? el('span', 'bdnote', c.note) : null);
    const read = s.id === 'deployed' || c.tone === 'unknown'; // the time says when it was read, not when it moved
    const time = el('div', 'bdtime');
    if (c.at != null && c.tone !== 'na') time.append(el('span', '', `${read ? 'read ' : ''}${stamp(c.at)}`), read ? '' : el('span', 'bdago', ago(c.at, now())));
    if (last === s.id) { li.dataset.newest = '1'; time.append(el('span', 'bdnew', 'Newest')); }
    li.append(mark(markOf(row, s.id)), el('span', 'bdlabel', s.label), text, time); return li;
  };
  const fact = (name, ...kids) => el('div', 'bdfact', el('span', 'bdkey', name), el('div', '', ...kids));
  const none = (text) => el('span', 'bdnone', text);
  const drawInfo = () => {
    const held = document.activeElement; const key = held && info.contains(held) ? held.dataset.key ?? '' : null;
    const last = newest(row, o.stages); const list = el('ol', 'bdline', ...o.stages.map((s) => drawStage(s, last)));

    const links = el('div', 'bdfacts'); const pr = row.pr; const ci = row.cells.ci;
    links.append(fact('PR', ...(pr ? [link(`#${pr.number}`, pr.url, 'pr'), ` ${[pr.draft ? 'draft' : pr.state, pr.base && `into ${pr.base}`].filter(Boolean).join(', ')}`, pr.title && pr.title !== row.title ? el('div', '', pr.title) : null] : [none('No pull request')])));
    const ran = ci && !['na', 'none'].includes(ci.tone);
    links.append(fact('CI run', ran ? link(ci.url ? `${ci.word}, open the run` : ci.word, ci.url, 'ci') : none(ci?.s === 'past' ? 'Not read after a merge' : ci?.tone === 'na' ? 'No CI in this project' : 'No CI run')));
    const keys = [...new Set([row.ticket?.key, ...(row.features ?? [])].filter(Boolean))]; // its own ticket first, then the other features on it
    const tickets = keys.map((k) => { const b = button('link bdticket', k); b.dataset.key = `ticket:${k}`; b.addEventListener('click', () => o.openTicket?.(k)); return b; });
    links.append(fact(keys.length > 1 ? 'Tickets' : 'Ticket', keys.length ? el('div', 'bdtickets', ...tickets) : none('No ticket')));
    const sha = row.tip ? el('span', 'bdmono', String(row.tip).slice(0, 8)) : none('No commit'); if (row.tip) sha.title = row.tip;
    links.append(fact('Last commit', sha, ` ${[row.by, stamp(row.tipAt)].filter(Boolean).join(', ')}`, row.subject ? el('div', '', row.subject) : null));

    info.replaceChildren(el('h3', '', 'Latest progress'), list, el('h3', '', 'Links'), links);
    if (key != null) ([...info.querySelectorAll('[data-key]')].find((n) => n.dataset.key === key) ?? title).focus({ preventScroll: true });
  };
  const draw = () => {
    const key = JSON.stringify([row, repo().name, repo().hue, o.at, Math.floor(now() / 60000)]); if (key === drawnKey) return; // nothing new: a text selection stays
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
  const drawTally = () => { const c = counted(row); tally.hidden = !c; if (!c) { tally.replaceChildren(); return; } tally.dataset.state = c.state; tally.replaceChildren(...(c.state === 'missing' ? [icon('brcamera', ...CAMERA)] : []), c.state === 'none_needed' ? 'Screenshots: none needed' : shotWords(c)); };
  const words = () => [on?.label, on && trouble].filter(Boolean).join('. ');
  const drawShot = () => { said.textContent = words(); small.draw(); caption.hidden = !on && small.box.hidden; if (asking && on) frame.dataset.busy = '1'; else delete frame.dataset.busy; large?.draw(); };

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
        const name = String(res.headers.get('x-shot-name') ?? '').replace(/\.\w{3,4}$/, ''); const time = Date.parse(res.headers.get('x-shot-at') ?? ''); const when = Number.isNaN(time) ? '' : `${stamp(time)}, ${ago(time, now())}`;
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

  draw(); load(); showStage();
  return {
    el: root,
    update(next, more = {}) {
      if (gone) return;
      const other = next.id !== row.id; const before = counted(row); if (more.now != null) clock = Date.now();
      o = { ...o, ...(other ? { at: null } : {}), ...more }; row = next; draw();
      if (other) { scroller.scrollTop = 0; restart(); } else recount(before);
      if (more.at) showStage();
    },
    destroy() { if (gone) return; gone = true; asking = null; free(); root.remove(); },
  };
}

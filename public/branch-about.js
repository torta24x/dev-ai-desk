// Delta 2026-12-24 (T-0240): what a branch is for, in one place: the rule (moved from src/branch-stages.mjs, T-0235) and the one
// card that shows it at each branch name of the desk. A list only marks the name with data-branch. Nothing touches the page at import.
export const ABOUT_MAX = 300, NAME_MIN = 50, NAMELESS = 'name or description missing';

// ---- the rule ----
const MARKS = /[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g;
// Control and bidi marks go, runs of white space become one space, then the cut.
export function cleanText(s, max = 200) {
  const text = String(s ?? '').replace(/[\t\r\n]+/g, ' ')
    .replace(MARKS, '').trim();
  return [...text].slice(0, max).join('');
}

const isMap = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v), aboutText = (v) => (typeof v === 'string' && cleanText(v, ABOUT_MAX)) || null;
// tickets = the board list, or ticketIndex(list) when many branches are matched against one board.
export function ticketIndex(tickets) {
  if (tickets?.byBranch) return tickets;
  const byBranch = new Map(), byKey = new Map(), allBy = new Map(), described = new Map(); // allBy: branch -> every ticket that names it; described: branch -> { ticket, text }, its own texts in the branchDescriptions maps
  for (const t of tickets ?? []) {
    if (!t?.key) continue;
    byKey.set(t.key, t);
    if (isMap(t.fields?.branchDescriptions)) for (const [b, v] of Object.entries(t.fields.branchDescriptions)) if (aboutText(v)) described.set(b, [...(described.get(b) ?? []), { ticket: t, text: aboutText(v) }]);
    for (const b of String(t.branch ?? '').split(/[\s,+]+/)) if (b && b !== '-') {
      if (!byBranch.has(b)) byBranch.set(b, t);
      allBy.set(b, [...(allBy.get(b) ?? []), t]);
    }
  }
  return { byBranch, byKey, allBy, described };
}
export const namedIn = (branch, ix) => [...String(branch).matchAll(/(?:^|[/_-])t-?(\d{3,4})(?=$|[/_-])/gi)].map((m) => ix.byKey.get(`T-${m[1].padStart(4, '0')}`)).filter(Boolean);
// Each project has a main, so no ticket is about one: a base branch takes no text and owes none. bases = more names that the config calls a base.
export const isBase = (name, bases = []) => /^(main|master|dev|develop|trunk|HEAD)$/.test(name) || bases.includes(name);
// T-0150 of this board is not the t150 of another project. A project is written in many ways ("AC ERP", "ac_erp", a folder, owner/name), so the last part counts,
// letters and figures only. Two known projects must agree; one that nobody named is no reason to refuse.
export const repoKey = (v) => (typeof v === 'string' ? v.trim().replace(/\/+$/, '').split('/').at(-1).replace(/^personal-/i, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '') : '');
export const agrees = (repos) => { const keys = [repos].flat().map(repoKey).filter(Boolean); return (t) => !keys.length || !repoKey(t.repo) || keys.includes(repoKey(t.repo)); };
// Delta 2026-12-25 (T-0246): the test of a link: is the ticket one of ANOTHER configured project. own = the names of the branch's project, all = those of every
// project. Tickets also carry words that name no project ("qserver", "none"): those are not foreign, so their links stay.
export const foreignTo = (own, all) => { const keys = (v) => new Set([v ?? []].flat().map(repoKey).filter(Boolean)), mine = keys(own), known = keys(all); return (t) => { const k = repoKey(t.repo); return known.has(k) && !mine.has(k); }; };
// The first text: the branch's own entry in a branchDescriptions map, the branchDescription of a ticket whose branch field is this branch, then that of a ticket its
// name names. A ticket with a map has one text for each branch, so its single text may be about another one. repos = the name, or the names, of the branch's project.
export function aboutOf(branch, tickets, owes = true, repos = null) {
  if (isBase(branch)) return { text: null, missing: null };
  const ix = ticketIndex(tickets), ours = agrees(repos), pick = (list) => { for (const t of list) { const v = ours(t) && aboutText(t.fields?.branchDescription); if (v) return v; } return null; };
  const text = ix.described?.get(branch)?.find((d) => ours(d.ticket))?.text ?? pick(ix.allBy.get(branch) ?? []) ?? pick(namedIn(branch, ix).filter((t) => !isMap(t.fields?.branchDescriptions)));
  const short = [...branch].length < NAME_MIN;
  return { text, missing: !owes ? null : short && !text ? 'both' : short ? 'name' : !text ? 'description' : null };
}

// The branch names in a ticket's Branch field, in their order; prose has none.
export function branchNames(value) {
  const parts = typeof value === 'string' ? value.split(/[\s,+]+/).filter(Boolean) : [];
  return parts.every((p) => /^[A-Za-z0-9._/@-]+$/.test(p)) ? parts.filter((p) => p.includes('/') || isBase(p)) : [];
}
const ENDED = new Set(['done', 'duplicate']); // the last two of STATUSES in src/store.mjs
// The rule of the lists: null = no card. A list does not know "complete", so a branch owes nothing when every ticket that holds it has ended.
// tickets = the board list, or ticketIndex(list). repo = the project of the row the name stands in, null = not known.
export function aboutFor(branch, tickets, repo = null, bases = []) {
  if (!(Array.isArray(tickets) ? tickets.length : tickets?.byBranch)) return null;
  const ix = ticketIndex(tickets), name = typeof branch === 'string' ? branch.trim() : '';
  if (!name || name === '-' || /\s/.test(name) || isBase(name, bases)) return null;
  const holders = [...(ix.allBy.get(name) ?? []), ...namedIn(name, ix)].filter(agrees(repo));
  const a = aboutOf(name, ix, !(holders.length && holders.every((t) => ENDED.has(t.status))), repo);
  return a.text || a.missing ? a : null;
}
// The masks of src/branches-api.mjs, which the browser cannot import: BAB-T1 holds them equal.
const TOKEN_TEXT = /(?<![A-Za-z0-9])(?:gh[opsur]_|github_pat_|sk-ant-)[\w-]{4,}/g, EMAIL_TEXT = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const PATH_TEXT = /https:\/\/[^\s"'`<>)]+|\/(?:home|Users|root)\/[^\s"'`)]*|(?<![\w./:-])(?:~|\/(?:tmp|var|etc|opt|mnt|srv))\/[^\s"'`)]*/g;
export function maskAbout(text, guest) {
  const out = String(text ?? '').replace(TOKEN_TEXT, '[token]').replace(PATH_TEXT, (m) => (m.startsWith('https://') ? m : '[path]'));
  return guest ? out.replace(EMAIL_TEXT, '[email]') : out;
}

// ---- the card ----
const MARKED = new WeakMap(); // node -> the { text, missing } it shows, whatever the board says
export function markAbout(node, about) { if (about) MARKED.set(node, about); else MARKED.delete(node); }

const ID = 'branch-about', TICK = 400, // with SETTLE: a name that is gone closes its card within 500 ms
  SETTLE = 100, // ms for a page that is drawn again to come to rest under a still pointer
  FOLLOWS = 300, // ms after a focus in which a scroll is the one that brings the name into the window
  GAP = 6, EDGE = 8, NAME = '[data-branch]', ROW = '[data-branch-row]';
const nameAt = (node) => node?.closest?.(NAME) ?? null;
const nameOf = (node) => node?.dataset?.branch ?? '';
// What the keyboard points at: a name, or the first name of the marked row that has the focus.
const focusName = (node) => { const at = node?.closest?.(`${NAME},${ROW}`); return at ? nameAt(at) === at ? at : at.querySelector(NAME) : null; };
const inField = (node) => /^(input|textarea|select)$/i.test(node?.tagName ?? '') || (node?.isContentEditable ?? Boolean(node?.closest?.('[contenteditable]')));

export function mountBranchAbout({ document: doc, win = doc.defaultView, tickets, guest = () => false, bases = () => [], openMs = 300, pointAt = (x, y) => doc.elementFromPoint?.(x, y) }) {
  let el = null, now = null, wait = null, beat = null; // now = the open card { node, name, focus (the focused element, null = opened by the pointer), about, fresh (a timer: the focus is that young), rolled (the page scrolled since, the pointer did not move), others (the hover cards of the pages that were open) }; wait = { node, timer }
  let lastX = 0, lastY = 0, over = null /* the name the pointer is on */, rest = null, moving = false, seen = null, index = null, described = null, titles = [];
  const alive = (n) => (n.isConnected ?? doc.body.contains(n)) && n.getClientRects?.().length !== 0; // in the page and drawn
  const same = (n, name) => Boolean(n) && nameOf(n) === name;

  const board = () => { const list = typeof tickets === 'function' ? tickets() : tickets; if (!Array.isArray(list) || !list.length) return null; if (list !== seen) { index = ticketIndex(list); seen = list; } return index; };
  const aboutAt = (node) => MARKED.get(node) ?? aboutFor(nameOf(node), board(), node.dataset.branchRepo, bases());
  const factsOf = (node) => (node.dataset.branchFacts ?? '').split('\n').filter((s) => s.trim());
  const says = (node, about) => Boolean(about?.text || about?.missing || factsOf(node).length);

  // The browser's own tooltip would stand beside the card, so the titles go while it is open. A title the page writes meanwhile is the one that comes back.
  function strip() {
    const kept = (node, kind, text) => { const old = titles.find((x) => x.node === node && x.kind === kind); if (old) old.text = text; else titles.push({ node, kind, text }); };
    for (const n of new Set([now.node, now.node.closest(ROW)])) {
      if (n?.getAttribute('title')) { kept(n, 'attr', n.getAttribute('title')); n.removeAttribute('title'); }
      if (n?.title) { kept(n, 'prop', n.title); n.title = ''; }
    }
    for (const n of now.node.children) if (/^title$/i.test(n.tagName) && n.textContent) { kept(n, 'svg', n.textContent); n.textContent = ''; }
  }
  function restore() {
    for (const { node, kind, text } of titles) {
      if (kind === 'attr') { if (!node.getAttribute('title')) node.setAttribute('title', text); }
      else if (kind === 'prop') { if (!node.title) node.title = text; }
      else if (!node.textContent) node.textContent = text;
    }
    titles = [];
  }
  function describe(node) {
    if (described?.node === node) return;
    if (described) { if (described.old === null) described.node.removeAttribute('aria-describedby'); else described.node.setAttribute('aria-describedby', described.old); }
    described = node && { node, old: node.getAttribute('aria-describedby') };
    node?.setAttribute('aria-describedby', ID);
  }

  function fill() {
    const { node, name, about } = now, lines = [['bacardn', name], ...factsOf(node).map((s) => ['bacardf', s])];
    if (about?.text) lines.push(['bacarda', maskAbout(about.text, typeof guest === 'function' ? guest() : guest)]);
    if (about?.missing) lines.push(['bacardm', NAMELESS]);
    const key = JSON.stringify(lines); if (key === now.key) return;
    now.key = key;
    el.replaceChildren(...lines.map(([cls, text]) => { const d = doc.createElement('div'); d.className = cls; d.textContent = text; return d; }));
  }
  // Under the name, over it when the window ends; with room on neither side, the larger one.
  function place() {
    const put = (x, y) => { el.style.setProperty('left', `${x}px`); el.style.setProperty('top', `${y}px`); };
    put(0, 0); // measured with the whole width free; a parent that holds fixed boxes moves the zero point
    const a = now.node.getBoundingClientRect(), c = el.getBoundingClientRect(), w = win.innerWidth, h = win.innerHeight;
    const below = a.bottom + GAP, above = a.top - GAP - c.height;
    const under = below + c.height <= h - EDGE || (above < EDGE && h - a.bottom >= a.top);
    put(Math.round(Math.max(EDGE, Math.min(a.left, w - EDGE - c.width)) - c.left), Math.round((under ? below : above) - c.top));
  }
  function draw() {
    const home = now.node.closest('dialog[open]') ?? doc.body; // a modal dialog is over everything on the body
    if (el.parentNode !== home) home.append(el);
    strip(); describe(now.focus ?? now.node); fill(); place();
  }

  const move = (ev) => { lastX = ev.clientX; lastY = ev.clientY; if (now && ev.type === 'pointermove') now.rolled = false; };
  function follow() { // the pointer is followed only while a card is open or waits
    const want = Boolean(now || wait); if (want === moving) return;
    moving = want; if (want) doc.addEventListener('pointermove', move, true); else doc.removeEventListener('pointermove', move, true);
  }
  function calm() { if (wait) clearTimeout(wait.timer); wait = null; follow(); }
  function shut() {
    if (now) { clearInterval(beat); clearTimeout(now.fresh); clearTimeout(rest); rest = null; win.removeEventListener('keydown', onKey, true); el.hidden = true; restore(); describe(null); now = null; }
    follow();
  }
  const close = () => { calm(); shut(); };
  function open(node, focus) {
    const about = aboutAt(node); if (!says(node, about)) return;
    close();
    if (!el) { el = doc.createElement('div'); el.className = 'bacard'; el.id = ID; el.setAttribute('id', ID); el.setAttribute('role', 'tooltip'); }
    now = { node, name: nameOf(node), focus, about, others: otherCards() }; el.hidden = false; draw();
    win.addEventListener('keydown', onKey, true); beat = setInterval(tick, TICK); follow();
    if (focus) { const mine = now; mine.fresh = setTimeout(() => { mine.fresh = null; }, FOLLOWS); }
  }
  // The list was drawn again: the card goes on at the new node of the same name.
  function adopt(node, focus) { restore(); now.node = node; now.focus = focus; now.about = aboutAt(node); if (says(node, now.about)) draw(); else shut(); }
  // Rows can stand elsewhere for a frame when a list is drawn again (tables.js gives a new header its buttons one frame later). So what comes under
  // a pointer that did not move closes nothing at once: the next frame puts the card right, and only what is there after SETTLE counts.
  function settle() {
    if (rest) return;
    const mine = rest = setTimeout(() => { rest = null; const node = find(); if (node) hold(node); else { shut(); begin(nameAt(pointAt(lastX, lastY))); } }, SETTLE);
    win.requestAnimationFrame?.(() => { if (rest !== mine) return; const node = find(); if (node) hold(node); });
  }
  const find = () => { const node = nameAt(pointAt(lastX, lastY)); return same(node, now.name) && alive(node) ? node : null; };
  const hold = (node) => { over = node; if (node === now.node) draw(); else adopt(node, null); };
  const otherCards = () => [...doc.querySelectorAll('.fhover,.brcard')].filter((c) => !c.hidden && alive(c));
  function tick() {
    const others = otherCards(); if (others.some((c) => !now.others.includes(c))) return shut(); // one that opened later wins
    now.others = others;
    if (!now.focus) { const node = find(); return node ? hold(node) : settle(); } // also when the browser did not say that the pointer left
    if (alive(now.node) && same(now.node, now.name)) return draw();
    const focus = doc.activeElement, node = focusName(focus);
    if (same(node, now.name) && alive(node)) adopt(node, focus); else shut();
  }
  function onKey(ev) {
    if (ev.key !== 'Escape') return;
    const ours = !ev.isComposing && (now.focus || !inField(ev.target)); // a pointer card over a field leaves the field its own Esc
    close();
    if (ours) { ev.preventDefault(); ev.stopImmediatePropagation(); }
  }

  const still = (ev) => Boolean(now) && !now.focus && Math.abs(ev.clientX - lastX) < 1 && Math.abs(ev.clientY - lastY) < 1; // the page moved, not the pointer; a move has parts of a pixel, over and out may not
  function begin(node) {
    if (!node) return;
    const own = { node }; own.timer = setTimeout(() => { if (wait !== own) return; calm(); if (alive(own.node)) open(own.node, null); }, openMs);
    wait = own; follow();
  }

  doc.addEventListener('pointerover', (ev) => {
    const slid = still(ev); move(ev); over = nameAt(ev.target); if (now?.rolled) return; // names go by under a still pointer
    const node = nameAt(ev.target);
    if (now) {
      if (node === now.node) return;
      if (node && same(node, now.name) && !alive(now.node)) { adopt(node, now.focus && node); if (slid && now) settle(); return; }
      if (slid) return settle();
      if (node || !now.focus || otherCards().length) shut();
    }
    if (wait) { if (node === wait.node) return; if (node && same(node, nameOf(wait.node)) && !alive(wait.node)) { wait.node = node; return; } calm(); }
    begin(node);
  });
  doc.addEventListener('pointerout', (ev) => {
    const node = nameAt(ev.target); if (!node || (ev.relatedTarget && node.contains(ev.relatedTarget))) return;
    if (!alive(node)) { if (node === now?.node && !now.focus) settle(); return; } // the list is being drawn again
    if (node === over) over = null;
    if (now?.rolled) return;
    if (node === wait?.node) calm();
    if (node === now?.node) { if (ev.relatedTarget && still(ev)) settle(); else shut(); } // no relatedTarget: it left the window
  });
  doc.addEventListener('focusin', (ev) => {
    const node = focusName(ev.target);
    if (!node || ev.target.matches?.(':focus-visible') === false || otherCards().length) return; // the focus of a press is not the keyboard
    open(node, ev.target);
  });
  doc.addEventListener('focusout', (ev) => {
    if (!now || !(now.focus || now.node.contains(ev.target))) return;
    // A list that is drawn again takes the focus away with the old node, to nowhere. While the pointer is on the name, the card is the pointer's.
    if (!ev.relatedTarget && over === now.node) { clearTimeout(now.fresh); Object.assign(now, { focus: null, fresh: null, rolled: false }); settle(); } else shut();
  });
  doc.addEventListener('pointerdown', close, true);
  // Only a scroll of what the name stands in moves it: a chat or a log elsewhere follows its own new lines.
  doc.addEventListener('scroll', (ev) => {
    const moves = (node) => ev.target === doc || Boolean(ev.target?.contains?.(node));
    if (wait && moves(wait.node)) calm();
    if (!now) return;
    if (!alive(now.node)) { if (!now.focus) settle(); return; } // the list is being drawn again: the check decides
    if (!moves(now.node)) return;
    if (now.fresh) { now.rolled = true; place(); } else shut(); // Tab scrolls the page to the name: the card goes along
  }, true);
  return { close };
}

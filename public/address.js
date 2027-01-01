// Delta 2026-12-29 (T-0326, owner "every tab every card need to have its own URL ... going back and forth should be very much
// permissible"): the one closed list of the desk's addresses, and the one place that reads and writes the address of the page.
// No DOM and no global at import: the server reads the same list (server.mjs, signin.mjs, signin-roles.mjs). A new address = one row
// in SHAPES. Two rules keep it closed: read() takes a path of the list only, and write() gives a path of the list only.
import { ID_RE, KEY_RE } from './tabs.js';

const TICKET = 'T-[0-9]{1,9}';
const TICKET_RE = new RegExp(`^${TICKET}$`);
const NOT_DOTS = '(?!(?:\\.|%2[Ee]){1,2}$)'; // '.' and '..' as the last piece: a browser takes them out of a path, so they name nothing
const inner = (re) => re.source.slice(1, -1); // of a rule that is anchored at both ends
const ITEM = `${NOT_DOTS}(?:%(?![01]|7[Ff])[0-9A-Fa-f]{2}|[A-Za-z0-9._~-]){1,360}`; // free text, encoded; never a control sign
const ITEM_MAX = 120, NEXT_MAX = 400;

// view -> what may stand after it. A piece in ( ) is a part. Every rule is of the whole rest of the path.
const SHAPES = {
  board: [''],
  activity: ['', '/([A-Za-z0-9][A-Za-z0-9_-]{0,63})'],
  machines: [''],
  branches: ['', '/([0-9a-f]{16})'],
  ci: ['', `/(${inner(ID_RE)})`, `/(${inner(ID_RE)})/(${NOT_DOTS}${inner(KEY_RE)})`],
  deploy: ['', `/(${ITEM})`],
  reports: [''],
  docs: ['', '/(map|uml|flows|graphs)', '/(map)/(p_[0-9a-f]{12})', '/(uml|flows)/([a-z0-9]{1,20})', '/(file|near)/(f_[0-9a-f]{12})', '/(graphs)/([a-z][a-z0-9-]{0,30})', '/(atlas)', '/(atlas)/([a-z0-9][a-z0-9-]{0,39})'], // D23 (T-0404): the Atlas tree
  handover: [''],
  usage: [''],
  'my-time': [''], // T-0429
  accounts: [''],
  settings: ['/(connectors|modules)'], // 2027-01-01 (T-0425)
  m: ['/([a-z][a-z0-9-]{0,30})'], // 2027-01-01 (T-0425): the tab of a new module, by the name of its view
};
const FIRST = { settings: ['connectors'] }; // a view whose first screen has a name of its own
export const VIEWS = Object.freeze(Object.keys(SHAPES));
const RULES = VIEWS.flatMap((view) => SHAPES[view].map((rest) => ({ view, re: new RegExp(`^/${view}${rest}$`) })));
const TICKET_PATH = new RegExp(`^/board/(${TICKET})$`);
// Every path of the list but '/'. Its groups hold nothing for a reader: read() has the parts.
export const PAGE_RE = new RegExp(`^(?:${[`/board/${TICKET}`, ...RULES.map((r) => inner(r.re))].join('|')})$`);
export const isPage = (pathname) => typeof pathname === 'string' && PAGE_RE.test(pathname);

const encode = (text) => encodeURIComponent(text).replace(/[!*'()]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
const decode = (text) => { try { const t = decodeURIComponent(text); return /\p{Cc}/u.test(t) ? null : t; } catch { return null; } };
const isTicket = (key) => typeof key === 'string' && TICKET_RE.test(key);

// The path of a view and its parts, or null when the list has none. Raw parts in, encoded path out.
function pathOf(view, parts) {
  if (!VIEWS.includes(view) || !Array.isArray(parts) || !parts.every((p) => typeof p === 'string' && p)) return null;
  // A CI job may be named '.' or '..' (KEY_RE): it is never written, its run is.
  const use = view === 'ci' && parts.length === 2 && /^\.{1,2}$/.test(parts[1]) ? parts.slice(0, 1) : parts;
  if (view === 'deploy' && use.some((p) => [...p].length > ITEM_MAX)) return null;
  let path; try { path = `/${[view, ...use.map(encode)].join('/')}`; } catch { return null; } // half of a sign pair cannot be encoded
  return (view !== 'board' || !use.length) && read(path) ? path : null;
}

// -> { view, parts, ticket } or null: the path is not on the list. A query key other than ticket is not looked at.
export function read(pathname, search = '') {
  if (!isPage(pathname)) return null;
  const card = TICKET_PATH.exec(pathname);
  if (card) return { view: 'board', parts: [], ticket: card[1] };
  for (const { view, re } of RULES) {
    const m = re.exec(pathname); if (!m) continue;
    const parts = m.slice(1).map(decode);
    if (parts.includes(null) || (view === 'deploy' && parts.some((p) => [...p].length > ITEM_MAX))) return null;
    const ticket = view === 'accounts' ? null : new URLSearchParams(search ?? '').get('ticket');
    return { view, parts, ticket: isTicket(ticket) ? ticket : null };
  }
  return null;
}

// Always a path of the list, or '/' for a view that has none. Parts that are not on the list give the first screen of the view.
export function write({ view, parts = [], ticket = null } = {}) {
  if (!VIEWS.includes(view)) return '/';
  const path = pathOf(view, parts) ?? `/${[view, ...(FIRST[view] ?? [])].join('/')}`;
  if (!isPage(path)) return '/'; // 2027-01-01 (T-0425): a view with no first screen of its own
  if (view === 'accounts' || !isTicket(ticket)) return path;
  return view === 'board' ? `/board/${ticket}` : `${path}?ticket=${ticket}`;
}

const OLD = { board: 'board', activity: 'activity', machines: 'machines', system: 'machines', branches: 'branches', reports: 'reports', handover: 'handover', ci: 'ci', deploy: 'deploy', docs: 'docs' };
// A link of before the addresses (#ci/run1/job2, #deploy=T-0072, #docs=map/p_...) -> its place, or null.
export function fromHash(hash) {
  const text = String(hash ?? '').replace(/^#/, '');
  const place = (view, parts = []) => { const path = pathOf(view, parts); return path ? read(path) : null; };
  if (Object.hasOwn(OLD, text)) return place(OLD[text]);
  const [, view, rest] = /^(ci)\/(.+)$/.exec(text) ?? /^(deploy|docs)=(.*)$/.exec(text) ?? [];
  if (!view) return null;
  if (!rest) return place(view);
  const key = view === 'deploy' ? decode(rest) : null;
  return view === 'deploy' ? (key === null ? null : place(view, [key])) : place(view, rest.split('/'));
}

// Where a sign-in may lead back to. The answer is built again from the list and is never the text that came in: another site,
// a scheme, a double slash, a backslash and an encoded form of these all give '/'.
export function safeNext(text) {
  if (typeof text !== 'string' || text.length > NEXT_MAX) return '/';
  const [, path, query = ''] = new RegExp(`^([^?#\\\\\\s]+)(\\?ticket=${TICKET})?$`).exec(text) ?? [];
  const place = path === undefined ? null : read(path, query);
  if (!place || (query && (path === '/accounts' || TICKET_PATH.test(path)))) return '/';
  return write(place);
}

// The sign-in page of an address. Only a path of the list is named in it.
export function loginFor(pathname, search = '') {
  const place = read(pathname, search), next = place ? safeNext(write(place)) : '/';
  return next === '/' ? '/login' : `/login?next=${encodeURIComponent(next)}`;
}

/* ---- the address of the open page ---- */
const NOWHERE = Object.freeze({ view: null, parts: Object.freeze([]), ticket: null }); // '/': no view of the list
const readText = (text) => { const i = text.indexOf('?'); return i < 0 ? read(text) : read(text.slice(0, i), text.slice(i)); };
const startsWith = (long, short) => short.length < long.length && short.every((p, i) => p === long[i]);

// views: { <view>: { can() -> boolean or a Promise of it, open?(parts), shut?() } }.
// ticket: { open(key) -> Promise 'open' | 'unknown' | 'kept' | 'failed', close() -> Promise<boolean>, current() -> key or null }.
export function mountAddress({ window: win, views = {}, ticket }) {
  const { location: loc, history: hist } = win;
  const step = () => { const i = hist.state?.desk; return Number.isInteger(i) ? i : null; };
  const now = () => `${loc.pathname}${loc.search ?? ''}${loc.hash ?? ''}`;
  const current = () => ticket.current() ?? null;
  // The place that the address bar names. At the load an old # link counts at '/' (or a path that is not on the list) and inside
  // its own view; in the open page it was just pressed, so it counts always.
  const named = (pressed = false) => {
    const path = read(loc.pathname, loc.search ?? ''), old = fromHash(loc.hash);
    return old && (pressed || !path || old.view === path.view) ? { ...old, ticket: old.ticket ?? path?.ticket ?? null } : path;
  };

  // Read once, before anything of the page can write: the first draw of the cards must not wipe a link.
  const kept = named();
  let at = kept ?? NOWHERE; // the place of the address
  let url = kept ? write(kept) : '/';
  let index = step() ?? 0;
  let screen = { view: at.view, parts: at.parts }; // the place last named by the page, also when nothing was written
  let started = false;
  let frame = null; // C2: while a view change is under way only the last place is kept
  let ours = false; // true while NAV itself calls a view or the ticket: a move that starts in that call is a part of the opening
  let stray = null; // a ticket that was still being read when the person went on
  let skip = false; // the next popstate is the answer to our own history.go
  let turn = 0, queue = Promise.resolve(), followed = null; // followed: the address that is being opened now

  function put(text, replace) {
    if (replace) hist.replaceState({ desk: index }, '', text);
    else { index += 1; hist.pushState({ desk: index }, '', text); }
    url = text; at = readText(text) ?? NOWHERE;
  }
  function commit({ view, parts }, replace) {
    if (!started && kept) return; // the boot of a link: start() opens it
    const text = write({ view, parts, ticket: current() });
    if (text !== url) put(text, replace || !started || text === '/');
    else if (!started && step() === null) put(text, true);
  }
  function note(view, parts = [], { replace = false } = {}) {
    screen = { view, parts: Array.isArray(parts) ? [...parts] : [] };
    if (frame) frame.last = screen; else commit(screen, replace);
  }

  const inside = (fn) => { const was = ours; ours = true; try { return fn(); } finally { ours = was; } };
  const newFrame = (more = {}) => ({ opening: false, replace: false, last: null, back: false, dead: false, pressed: false, lost: null, depth: 0, ...more });
  // Delta 2026-12-29 (T-0326 rework): a press while an address is still being opened ends that opening. Its entry stays as it was asked
  // for, its late answers write nothing, and the press is a move of its own.
  function endOpening() {
    const f = frame, place = f.first ?? named(true);
    turn += 1; f.dead = f.pressed = true; stray = f.reading ?? null; frame = null;
    if (!f.first) index = step() ?? index + 1;
    at = place ?? NOWHERE; url = place ? write(place) : '/';
    if (url !== now() || step() === null) put(url, true);
    return place?.view ?? null;
  }
  // The outermost frame writes once. opening: NAV follows the address, so what is on screen replaces it when it differs.
  async function move(fn, { replace = false } = {}) {
    if (frame?.opening && !ours) { const lost = endOpening(); frame = newFrame({ replace, lost }); }
    frame ??= newFrame({ replace: replace || !started });
    return hold(frame, fn);
  }
  async function hold(f, fn) {
    f.depth += 1;
    try { return await fn(); } finally {
      f.depth -= 1;
      if (f.depth === 0 && !f.dead) {
        frame = null;
        if (f.back) { /* the address goes back to the place that stayed */ }
        else if (!f.opening) { if (f.last) commit(f.last, f.replace); }
        else { const text = write({ ...(f.last ?? screen), ticket: current() }); if (text !== now() || step() === null) put(text, true); else { url = text; at = readText(text) ?? NOWHERE; } }
      }
    }
  }

  const can = async (view) => Object.hasOwn(views, view) && (await (views[view].can?.() ?? true)) === true;
  const show = async (view, parts) => {
    if (!views[view]?.open) return parts.length === 0;
    try { return (await inside(() => views[view].open(parts))) !== false; } catch { return false; }
  };
  // Opens a view; a closed one gives the Board, a place that is not there the first screen of its view (C4).
  async function openView(view, parts, still = () => true) {
    let to = { view, parts };
    if (!(await can(view))) to = { view: 'board', parts: [] };
    if (!still()) return;
    frame.last = null; // what the closing view said is over
    if (!(await show(to.view, to.parts)) && to.parts.length) {
      if (!still()) return;
      frame.last = null; to = { view: to.view, parts: [] }; await show(to.view, to.parts);
    }
    if (!still()) return;
    // A tab that names its first screen on the way to the asked one has not picked a place of its own.
    const said = frame.last;
    if (!said || (said.view === to.view && startsWith(to.parts, said.parts))) { screen = to; frame.last = to; }
  }

  // The person stays (unsaved words): the address goes back to the place that is still open.
  function goBack(old) {
    turn += 1; if (frame) frame.back = true;
    const here = step(); ({ index, url, at } = old);
    if (here === null) put(old.url, false);
    else if (here !== old.index) { skip = true; hist.go(old.index - here); }
    else if (now() !== old.url) put(old.url, true);
  }

  const openTicket = async (key) => { try { return await inside(() => ticket.open(key)); } catch { return 'failed'; } };
  // One order for Back, Forward, an old # link and the first load. The frame opens at once, so nothing is written over the new
  // address while an earlier order ends; a later order ends an earlier one at its next step.
  const follow = (first = null) => {
    const mine = ++turn, still = () => mine === turn;
    const run = async () => {
      if (!still()) return;
      const old = { index, url, at }, from = screen.view;
      const to = first ?? named(true);
      if (!first && loc.hash && !fromHash(loc.hash) && (!to || write(to) === url)) { index = step() ?? index + 1; frame.last = screen; return; } // an unknown # word is dropped
      const want = to ?? { view: 'board', parts: [], ticket: null };
      if (current() !== null && current() !== want.ticket && !(await inside(() => ticket.close()))) { if (!first && !f.pressed) goBack(old); return; }
      if (!still()) return;
      if (!first) index = step() ?? index + 1; // an entry of an old file has no number: it came after ours
      at = want; url = write(want); screen = { view: want.view, parts: want.parts };
      if (from !== want.view) inside(() => views[from]?.shut?.());
      await openView(want.view, want.parts, still);
      if (!still() || !want.ticket || current() === want.ticket) return;
      f.reading = want.ticket;
      const word = await openTicket(want.ticket);
      if (f.pressed) { // the person went on: the late panel shuts again, and the address does not hear of it
        if (stray === want.ticket) { if (current() === stray) { try { await ticket.close(); } catch { /* it stays open */ } } stray = null; }
      } else if (word === 'kept' && !first && still()) goBack(old);
    };
    followed = now();
    // A view change that was still under way has written nothing: the later step wins.
    if (frame) frame.dead = true;
    const f = frame = newFrame({ opening: true, first });
    return hold(f, () => {
      const done = queue.then(run); queue = done.catch(() => {});
      return done;
    }).finally(() => { if (still()) followed = null; });
  };

  // A person's move to a place of the list: a link, or another part of the desk that names it. asked: the ticket of a link.
  const visit = (view, parts, asked, o) => move(async () => {
    const from = screen.view;
    turn += 1; const mine = turn, still = () => mine === turn;
    if (from !== view) inside(() => views[from]?.shut?.());
    if (asked && asked === stray) stray = null; // the person wants that ticket after all
    await openView(view, [...parts], still);
    if (still() && asked && asked !== current()) await openTicket(asked);
  }, o);

  const here = () => {
    const p = frame?.last; if (!p) return { view: at.view, parts: [...at.parts], ticket: at.ticket };
    const place = readText(write({ ...p, ticket: current() })); return place ?? { ...NOWHERE, parts: [] };
  };
  const nav = {
    here, note, move,
    go: (view, parts = [], o = {}) => visit(view, parts, null, o),
    ticket: () => { if (stray === null || current() !== stray) note(screen.view, screen.parts); },
    href: (view, parts = []) => pathOf(view, parts),
    for: (view) => ({
      // Outside a view change only the tab on screen has a place: a late word of a hidden one is not an address.
      set: (parts, o) => { if (screen.view === view || (frame && frame.lost !== view)) note(view, parts, o); },
      get: () => { const h = here(); return h.view === view ? h.parts : []; },
      href: (parts) => pathOf(view, parts),
    }),
    async start() {
      if (kept) { const opened = follow(kept); started = true; await opened; return; }
      started = true;
      if (!frame && (step() === null || now() !== url)) put(url, true); // each entry carries its number
    },
  };

  win.addEventListener('popstate', () => {
    if (skip) { skip = false; if (step() === index) return; }
    if (started) follow().catch(() => {});
  });
  // A browser says popstate first for a new # too: that one is not opened twice.
  win.addEventListener('hashchange', () => { if (started && loc.hash && now() !== followed) follow().catch(() => {}); });
  // A plain left click on a link of the list is a move inside the page; every other click stays the browser's.
  (win.document ?? win).addEventListener('click', (ev) => {
    if (ev.defaultPrevented || ev.button !== 0 || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey) return;
    const a = ev.target?.closest?.('a[href]'); if (!a) return;
    const has = (name) => (a.hasAttribute ? a.hasAttribute(name) : a.getAttribute?.(name) != null);
    if (has('target') || has('download')) return;
    let to; try { to = new URL(a.getAttribute('href'), loc.href ?? `${loc.origin}${loc.pathname}`); } catch { return; }
    if (to.origin !== loc.origin || to.hash) return;
    const place = read(to.pathname, to.search); if (!place) return;
    ev.preventDefault(); visit(place.view, place.parts, place.ticket, {}).catch(() => {});
  });
  return nav;
}

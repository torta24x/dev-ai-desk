// The header's tab strip (T-0112): Board, Activity, CI. Board and Activity select and focus the existing dual card
// (dual.js), so the narrow card, [ and ] and the saved focus keep working and move the active tab with them; CI hides
// the two cards and shows the CI view (ci.js) full width. The address hash names the view: #board, #activity, #ci,
// #ci/<runId>, #ci/<runId>/<jobKey>. The CI tab stays hidden until GET /api/ci/runs answers 200 (404 = off on this board).

import { HIDDEN } from './viewer.js';

// Copies of src/ci-schema.mjs ID_RE and KEY_RE (the page cannot import src/); DCI-T15 pins that both agree.
export const ID_RE = /^[a-z0-9][a-z0-9._-]{0,99}$/;
export const KEY_RE = /^[A-Za-z0-9._-]{1,120}$/;

const TABS = ['board', 'activity', 'ci'];

// '#ci/<id>/<key>' -> { tab: 'ci', id, job }. An id or key that fails its rule means the runs list, never a request.
export function parseHash(hash) {
  const parts = String(hash ?? '').replace(/^#/, '').split('/');
  const tab = TABS.includes(parts[0]) ? parts[0] : null;
  if (tab !== 'ci') return { tab };
  const [, id, job, ...rest] = parts;
  if (!id || rest.length || !ID_RE.test(id) || (job !== undefined && !KEY_RE.test(job))) return { tab };
  return job === undefined ? { tab, id } : { tab, id, job };
}

export function hashFor({ tab, id, job } = {}) {
  if (tab !== 'ci') return tab ? `#${tab}` : '';
  if (!id || !ID_RE.test(id)) return '#ci';
  return job && KEY_RE.test(job) ? `#ci/${id}/${job}` : `#ci/${id}`;
}

// nav: the <nav role="tablist"> holding three <button role="tab" data-tab>; cardsRoot: #cards; ciRoot: #ciMain.
// dual: mountDual's handle (focused(), focus(id)); ci: createCi's handle; api: only used when ci has no available().
// window: where 'hashchange' fires (the browser's window by default). storage: unused, the saved focus lives in dual.js.
// document and storage are accepted from callers and not used here.
// keys: false = the nav is a shared row whose arrow keys and tabindex another module owns (Δ 2026-12-16 ship: one tab bar).
// move(fn): the page's frame for one view change (public/address.js); without it fn just runs (Delta 2026-12-29, T-0326).
export function wireTabs({ nav, cardsRoot, ciRoot, dual = null, ci = null, location = null, api = null, onSelect = null, keys = true, move = (fn) => fn(), window: win = globalThis.window ?? null }) {
  const buttons = new Map(TABS.map((t) => [t, nav.querySelector(`[data-tab="${t}"]`)]));
  const ciBtn = buttons.get('ci');
  if (ciBtn) ciBtn.hidden = true;
  let active = null; let ciOn = false; let pending = null; let rendered = false;

  function paint() {
    for (const [t, b] of buttons) {
      if (!b) continue;
      const on = t === active;
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      if (keys) b.setAttribute('tabindex', on ? '0' : '-1');
      b.classList.toggle('on', on);
    }
  }
  const setHash = (h) => {
    if (!location || (location.hash ?? '') === h) return;
    location.hash = h;
  };

  function showCards() { if (cardsRoot) cardsRoot.hidden = false; if (ciRoot) ciRoot.hidden = true; ci?.hide?.(); }
  function showCi(route) {
    if (cardsRoot) cardsRoot.hidden = true;
    if (ciRoot) ciRoot.hidden = false;
    if (ci && !rendered) { ci.render(ciRoot); rendered = true; }
    ci?.show(route);
  }

  // Select a tab; route = { id?, job? } for CI. Board and Activity also focus that card.
  const select = (tab, route = {}, opts = {}) => move(() => selectNow(tab, route, opts));
  async function selectNow(tab, route, { hash = true } = {}) {
    if (!TABS.includes(tab)) return false;
    if (tab === 'ci') {
      if (!ciOn) { pending = route; return false; }
      active = 'ci'; paint(); showCi(route);
      if (hash) setHash(hashFor({ tab: 'ci', ...route }));
      onSelect?.('ci', route);
      return true;
    }
    active = tab; paint(); showCards();
    if (hash) setHash(`#${tab}`);
    onSelect?.(tab);
    if (dual && dual.focused?.() !== tab) await dual.focus(tab);
    return true;
  }

  // dual.js calls this after every focus change (click on the narrow card, [ and ], saved focus on load). At the T-0112
  // rebase over T-0043 r2 this hook is replaced by a listener on dual.js's dual:front event (fired from paint()).
  // While CI is shown the cards are hidden (and cards.js keeps [ and ] off them), so the tab stays on CI.
  function onFocus(id) {
    if (id !== 'board' && id !== 'activity') return;
    if (active === 'ci') return;
    active = id; paint();
  }

  // The address bar decides: a hash naming a tab selects it; no hash leaves the dual card's own focus.
  function sync() {
    const r = parseHash(location?.hash);
    if (r.tab === 'ci') return select('ci', { id: r.id, job: r.job }, { hash: false });
    if (r.tab) return select(r.tab, {}, { hash: false });
    if (active === 'ci') return select(dual?.focused?.() ?? 'board', {}, { hash: false });
    return Promise.resolve(false);
  }

  const tabOf = (ev) => { const b = ev.target?.closest?.('[data-tab]'); return b && nav.contains(b) && !b.hidden ? b : null; };
  const onClick = (ev) => { const b = tabOf(ev); if (!b) return; ev.preventDefault?.(); select(b.dataset.tab); };
  const visible = () => TABS.filter((t) => buttons.get(t) && !buttons.get(t).hidden);
  const onKey = (ev) => {
    const b = tabOf(ev); if (!b) return;
    const list = visible(); const i = list.indexOf(b.dataset.tab);
    let to = null;
    if (ev.key === 'ArrowRight') to = list[(i + 1) % list.length];
    else if (ev.key === 'ArrowLeft') to = list[(i - 1 + list.length) % list.length];
    else if (ev.key === 'Home') to = list[0];
    else if (ev.key === 'End') to = list[list.length - 1];
    else if (ev.key === 'Enter' || ev.key === ' ') to = b.dataset.tab;
    if (!to) return;
    ev.preventDefault?.();
    buttons.get(to).focus?.();
    select(to);
  };
  nav.addEventListener('click', onClick);
  if (keys) nav.addEventListener('keydown', onKey);
  const onHash = () => { sync(); };
  win?.addEventListener?.('hashchange', onHash);

  active = dual?.focused?.() ?? 'board';
  paint();
  const first = parseHash(location?.hash);
  if (first.tab === 'board' || first.tab === 'activity') select(first.tab, {}, { hash: false });
  if (first.tab === 'ci') pending = { id: first.id, job: first.job };

  // Probe once: 200 shows the CI tab (and opens it when the address asked for it); 404 or any failure keeps it hidden.
  const probe = ci?.available ? ci.available() : api ? Promise.resolve(api('/api/ci/runs')).then((r) => r?.status === 200 && r?.body?.enabled !== false) : false;
  // Δ 2026-12-31 (T-0220): a failed or "not yet" probe (null) is not a no: it changes nothing, and tabAsks asks again and tells ci(on).
  const ready = Promise.resolve(probe).catch(() => null).then(async (ok) => {
    if (ok === null || ok === undefined) return ciOn;
    ciOn = ok === true;
    if (ciBtn) ciBtn.hidden = !ciOn;
    if (ciOn && pending) { const r = pending; pending = null; await select('ci', r, { hash: false }); }
    else if (!ciOn && first.tab === 'ci') { pending = null; await select(dual?.focused?.() ?? 'board', {}, { hash: false }); }
    return ciOn;
  });

  // Δ 2026-12-15 (r14 integrate T-0112 + T-0122): another tab row (tabs.js mountTabs: System, Trial usage) took the page.
  // view 'board' | 'activity' marks that tab; anything else marks none. A shown CI view is closed and its hash dropped.
  function leave(view) {
    const wasCi = active === 'ci';
    active = view === 'board' || view === 'activity' ? view : null; paint();
    if (wasCi) { if (ciRoot) ciRoot.hidden = true; ci?.hide?.(); setHash(''); }
  }

  return {
    select: (tab, route) => select(tab, route),
    leave,
    onFocus,
    current: () => active,
    sync,
    ready,
    // Δ 2026-12-31 (T-0220): a late yes or no of the CI probe: the button only, nothing is selected.
    ci(on) { ciOn = on === true; if (ciBtn) ciBtn.hidden = !ciOn; if (!ciOn && active === 'ci') return select(dual?.focused?.() ?? 'board', {}, { hash: false }); return undefined; },
    destroy() { nav.removeEventListener('click', onClick); nav.removeEventListener('keydown', onKey); win?.removeEventListener?.('hashchange', onHash); },
  };
}

// Δ 2026-12-13 (T-0122): the tab row on top: Board, Activity, System, Trial usage. One selected at a time.
// Board and Activity are the two cards (dual.js); System and Trial usage take the page under the tabs.
// restore: false = the address names a place, so the kept tab is not opened. move(fn): the page's frame for one view change (Delta 2026-12-29, T-0326).
export function mountTabs({ document, storage, dual, usage, system, Observer = globalThis.MutationObserver, restore = true, move = (fn) => fn() }) {
  const $ = (id) => document.getElementById(id);
  const TAB = { board: 'deskTab', activity: 'flowTab', system: 'sysTab', usage: 'usageTab' };
  let cur = null; let touched = false; // touched: a tab was shown by a press or an address since the load (T-0220)
  const extra = new Map(); // Δ 2026-12-16 (T-0072): more pages under the tabs (Deploy), added with add(view, { tab, main, page })
  const isPage = (v) => v === 'system' || v === 'usage' || extra.has(v);
  const handle = { onShow: null }; // onShow(view): set by the page so the CI tab row hears every show() (r14 integrate)
  const mark = (view) => { for (const [v, id] of Object.entries(TAB)) { const b = $(id); if (!b) continue; const on = v === view; b.setAttribute('aria-selected', String(on)); b.setAttribute('aria-pressed', String(on)); } };
  const save = (v) => { try { storage?.setItem('desk-tab', isPage(v) ? v : 'desk'); } catch { /* storage may be blocked */ } };
  // The frame ends when the view is on the screen; what a page still reads after that is no part of the move.
  async function show(view) {
    touched = true;
    let reads = null;
    await move(async () => { reads = swap(view); if (!isPage(view)) await reads; });
    await reads;
  }
  async function swap(view) {
    const leaving = cur; cur = view;
    if (leaving === 'system' && view !== 'system') system.hide();
    if (leaving === 'usage' && view !== 'usage') usage.hide();
    if (extra.has(leaving) && view !== leaving) extra.get(leaving).page.hide();
    $('cards').hidden = isPage(view);
    $('usageMain').hidden = view !== 'usage'; $('systemMain').hidden = view !== 'system';
    for (const [v, x] of extra) { const m = $(x.main); if (m) m.hidden = view !== v; }
    mark(view); save(view); handle.onShow?.(view);
    if (view === 'system') system.show(); else if (view === 'usage') usage.show(); else if (extra.has(view)) await extra.get(view).page.show(); else await dual.focus(view);
    if (cur === view && (view === 'board' || view === 'activity')) mark(view);
  }
  for (const [v, id] of Object.entries(TAB)) { const b = $(id); if (b) b.onclick = () => show(v); }
  let stored = null; if (restore) try { stored = storage?.getItem('desk-tab') ?? null; } catch { /* ignore */ }
  if (stored === 'usage' || stored === 'system') show(stored);
  else { cur = dual.focused(); mark(cur); }
  const noted = cur; // the tab on screen when the load ended
  if (Observer) {
    const obs = new Observer(() => { if (isPage(cur)) return; const f = dual.focused(); if (f !== cur) { cur = f; mark(f); } });
    for (const c of document.querySelectorAll('#cards .dcard')) obs.observe(c, { attributes: true, attributeFilter: ['class'] });
  }
  // Δ 2026-12-15 (r14 integrate T-0112 + T-0122): the CI view (wireTabs) took the page: close System / Trial usage, mark none.
  function leave() {
    if (cur === 'system') system.hide(); if (cur === 'usage') usage.hide(); if (extra.has(cur)) extra.get(cur).page.hide();
    $('usageMain').hidden = true; $('systemMain').hidden = true;
    for (const x of extra.values()) { const m = $(x.main); if (m) m.hidden = true; }
    cur = null; mark(null); save('desk');
  }
  // Δ 2026-12-16 (T-0072): a page of its own under the tabs, the same rules as System. A stored view opens it now.
  function add(view, { tab, main, page }) {
    extra.set(view, { main, page }); TAB[view] = tab;
    const b = $(tab); if (b) b.onclick = () => show(view);
    // Δ 2026-12-16 (T-0128): a stored view whose tab is hidden (Prompts while off) is not restored; the board stays.
    if (stored === view && !(b && b.hidden)) return show(view);
    mark(cur); return Promise.resolve();
  }
  // 2027-01-01 (T-0425): the page of a new module goes with its module. The page on the screen is left first (the caller shows the Board).
  function drop(view) { extra.delete(view); delete TAB[view]; }
  // Δ 2026-12-31 (T-0220): the kept tab comes back after a late yes, only when nothing was shown or pressed since the load.
  const first = noted;
  async function restoreView(view) {
    if (!restore || touched || stored !== view || !extra.has(view) || cur !== first) return false;
    const b = $(TAB[view]); if (b && b.hidden) return false;
    await show(view); return true;
  }
  return Object.assign(handle, { show, current: () => cur, leave, add, drop, restore: restoreView });
}

// T-0449: Ship, one tab for Deploy, Reports and Docs. The three keep their ids, pages and addresses; they stand in a strip under the header.
// A sub-tab shows when it is there, its module is on, and a view user may see it (viewer.js hides by a CSS rule, so the list is read here).
const SHIP = [['deploy', 'depTab'], ['reports', 'repTab'], ['docs', 'docsTab']];
export function mountShip({ document, storage = null, Observer = globalThis.MutationObserver }) {
  const $ = (id) => document.getElementById(id), root = document.documentElement;
  const tab = $('shipTab'), strip = $('shipStrip'), subs = SHIP.map(([view, id]) => ({ view, b: $(id) })).filter((x) => x.b);
  const closed = (b) => root?.getAttribute?.('data-viewer') === 'view' && HIDDEN.some((s) => s === `#${b.getAttribute('id')}` || b.matches?.(s) === true);
  const shows = ({ b }) => !b.hidden && !b.classList.contains('modoff') && !closed(b);
  const isOpen = ({ b }) => b.getAttribute('aria-selected') === 'true';
  const put = (n, k, v) => { if (n.getAttribute(k) !== v) n.setAttribute(k, v); };
  let kept = null; try { kept = storage?.getItem('desk-ship') ?? null; } catch { /* storage may be blocked */ }
  function sync() {
    const now = subs.find(isOpen) ?? null, on = String(Boolean(now));
    tab.hidden = !subs.some(shows); strip.hidden = !now; put(tab, 'aria-selected', on); put(tab, 'aria-pressed', on);
    for (const x of subs) put(x.b, 'tabindex', x === now ? '0' : '-1');
    if (now && now.view !== kept) { kept = now.view; try { storage?.setItem('desk-ship', kept); } catch { /* this visit only */ } }
  }
  const onPress = () => { if (subs.some(isOpen)) return undefined; const there = subs.filter(shows); return (there.find((x) => x.view === kept) ?? there[0])?.b.click(); };
  // A ring of its own: the arrows move among the sub-tabs that show, a press opens one.
  const onKey = (ev) => {
    const list = subs.filter(shows).map((x) => x.b), i = list.indexOf(ev.target), n = list.length; if (i < 0) return;
    const to = { ArrowRight: (i + 1) % n, ArrowLeft: (i - 1 + n) % n, Home: 0, End: n - 1 }[ev.key]; if (to === undefined) return;
    ev.preventDefault?.(); list[to].focus();
  };
  tab.addEventListener('click', onPress); strip.addEventListener('keydown', onKey);
  const eye = Observer ? new Observer(sync) : null;
  if (eye) { for (const { b } of subs) eye.observe(b, { attributes: true, attributeFilter: ['aria-selected', 'hidden', 'class'] }); if (root) eye.observe(root, { attributes: true, attributeFilter: ['data-viewer'] }); }
  sync();
  return { sync, destroy() { eye?.disconnect(); tab.removeEventListener('click', onPress); strip.removeEventListener('keydown', onKey); } };
}

// Delta 2026-12-29 (T-0336): the side tabs. Owner 12-29 "once I click on activity, activity shows up, and then there should be another
// tab on the right side saying, let's say, branches ... It just need to be saying activity". Left = the tab before the open one in the
// ring, right = the one after; none at an end and none on a view outside the ring. The name only: no count, no title.
// ring(): the names of the tabs that are on, in order ('board' or { view, label }); current(): the open view; go(view); busy(): the page has a window of its own open.
const LABELS = { board: 'Board', activity: 'Activity', branches: 'Branches', ci: 'CI' };
const writes = (t) => Boolean(t) && (/^(INPUT|TEXTAREA|SELECT)$/i.test(t.tagName ?? '') || t.isContentEditable === true);
export function mountStrips({ document, ring, current, go, busy = () => false, Resize = globalThis.ResizeObserver }) {
  const body = document.body, head = document.querySelector('header');
  const make = (id, side) => { const b = document.createElement('button'); b.setAttribute('id', id); b.setAttribute('type', 'button'); b.className = 'sidetab'; b.hidden = true; b.addEventListener('click', () => step(side)); return b; };
  const left = make('stripL', -1), right = make('stripR', 1);
  const all = [...body.children], next = all[all.indexOf(head) + 1] ?? null; // right after the header
  body.insertBefore(left, next); body.insertBefore(right, next);
  const list = () => (typeof ring === 'function' ? ring() : ring).map((x) => (typeof x === 'string' ? { view: x, label: LABELS[x] ?? x } : { label: LABELS[x.view] ?? x.view, ...x }));
  const beside = (side) => { const all = list(), i = all.findIndex((x) => x.view === current()); return i < 0 ? null : all[i + side] ?? null; };
  function step(side) { const to = beside(side); return to ? go(to.view) : undefined; }
  function draw() {
    for (const [b, side, mark] of [[left, -1, 'data-strip-l'], [right, 1, 'data-strip-r']]) {
      const to = beside(side), held = document.activeElement === b;
      b.hidden = !to;
      if (!to && held) head?.querySelector('[aria-selected="true"]')?.focus?.(); // the ring ends here: the keyboard goes on from the top tab of the open view
      if (to) { if (b.textContent !== to.label) b.textContent = to.label; b.dataset.view = to.view; body.setAttribute(mark, ''); } else { delete b.dataset.view; body.removeAttribute(mark); }
    }
  }
  // A window over the page keeps the keys to itself; so does the box of a CI log.
  const covered = () => [...document.querySelectorAll('dialog')].some((d) => d.open) || [...document.querySelectorAll('.menu')].some((m) => m.classList.contains('floating')) || shown(document.getElementById('brPanel')) || Boolean(document.activeElement?.closest?.('.cilog, .cilogbox'));
  const onKey = (ev) => {
    const side = ev.key === '[' ? -1 : ev.key === ']' ? 1 : 0;
    if (!side || ev.ctrlKey || ev.metaKey || ev.altKey || writes(ev.target) || busy() || covered()) return;
    ev.preventDefault?.(); return step(side);
  };
  document.addEventListener('keydown', onKey);
  const measure = () => { const h = head?.getBoundingClientRect?.().height; if (h > 0) document.documentElement?.style?.setProperty?.('--head-h', `${Math.round(h)}px`); };
  const sizes = Resize && head ? new Resize(measure) : null; sizes?.observe(head);
  measure(); draw();
  return { draw, destroy() { sizes?.disconnect(); document.removeEventListener('keydown', onKey); left.remove(); right.remove(); for (const m of ['data-strip-l', 'data-strip-r']) body.removeAttribute(m); } };
}
// On the screen: in the page, and neither it nor a box around it hidden.
function shown(el) { if (!el) return false; for (let n = el; n; n = n.parentNode) if (n.hidden === true) return false; return true; }

// Δ 2026-12-31 (T-0220, Seen twice in December: a page opened just after a restart lacked the Branches and CI tabs, and /branches opened the Board):
// the tabs that the server answers for each ask once, wait on nobody, and ask again until a real yes or no. One place owns the rules.
// An answer: a result, or an error of status 403 or 404 (the server said no). Not known: a network fault, 408, 429, 5xx, bad JSON, a null result, or no word in 10 s.
// What a fetch answer says: 408, 429 and 5xx are not known; a 200 whose body is not JSON is not known; the rest (200, 401, 403, 404 ...) is an answer.
export const judgeFetch = async (res) => {
  const st = res?.status; if (st === 408 || st === 429 || st >= 500) return 'unknown';
  if (res?.ok && typeof res.clone === 'function') { try { await res.clone().json(); } catch { return 'unknown'; } }
  return 'answer';
};
export const peeks = {
  fetch: (path, o) => peeks.branches(o?.method ?? 'GET', path) || peeks.docs(o?.method ?? 'GET', path),
  branches: (method, path) => method === 'GET' && String(path).startsWith('/api/branches?peek=1'),
  docs: (method, path) => method === 'GET' && String(path).startsWith('/api/docs?peek=1'),
};
const GAPS = [1000, 2000, 4000, 8000]; const BEAT = 10_000; const LIMIT = 120_000; const SLOW = 10_000;
// later(fn, ms) -> handle, cancel(handle), now() -> ms, out() -> true once the sign-in is lost.
export function tabAsks({ later, cancel, now, out = () => false, win = null }) {
  const list = new Map(); const pending = new Set(); let turn = 0; let cur = null; let startAt = 0; let started = false;
  const known = (err) => err?.status === 403 || err?.status === 404;

  // Wraps fn: a call that match(...args) accepts is one ask of the entry that is priming now. Other calls pass straight through.
  // judge(result) may say 'answer' or 'unknown' for a result (a fetch answer is judged by its status and its body); without it a null result is not known.
  function watch(fn, match, judge = null) {
    return function watched(...args) {
      const e = cur; if (!e || !match(...args)) return fn.apply(this, args);
      const mine = turn, ask = e.ask;
      const note = (o) => { if (mine === turn && e.ask === ask && e.outcome === null) e.outcome = o; };
      return new Promise((resolve, reject) => {
        let over = false; let timer = null;
        const end = () => { over = true; cancel(timer); pending.delete(stop); };
        function stop(err) { if (over) return; end(); note('unknown'); reject(err); }
        pending.add(stop); timer = later(() => stop(new Error('no answer in 10 s')), SLOW);
        let p; try { p = Promise.resolve(fn.apply(this, args)); } catch (err) { p = Promise.reject(err); }
        p.then(async (v) => { let o = v === null || v === undefined ? 'unknown' : 'answer'; if (judge && o === 'answer') { try { o = await judge(v); } catch { o = 'unknown'; } } if (over) return; end(); note(o); resolve(v); },
          (err) => { if (over) return; end(); note(known(err) ? 'answer' : 'unknown'); reject(err); });
      });
    };
  }
  const begin = (e) => { e.done = false; e.ended = false; e.tries = 0; e.outcome = null; e.waiters = []; cancel(e.timer); e.timer = null; e.firstP = new Promise((r) => { e.firstEnd = r; }); };
  const finish = (e) => { e.ended = true; cancel(e.timer); e.timer = null; const w = e.waiters; e.waiters = []; for (const r of w) r(); e.firstEnd(); };
  function retry(e, mine) {
    e.firstEnd();
    const gap = GAPS[e.tries] ?? BEAT; e.tries += 1;
    if (out() || now() - startAt + gap > LIMIT) { finish(e); return; }
    e.timer = later(() => { e.timer = null; if (mine !== turn || e.ended) return; if (out()) { finish(e); return; } run(e); }, gap);
  }
  async function run(e) {
    const mine = turn; e.ask += 1; const ask = e.ask; e.outcome = null; let p;
    cur = e; try { p = e.prime(); } finally { cur = null; }
    let ret; try { ret = await p; } catch { /* the module hides its tab itself */ }
    if (mine !== turn || e.ended || ask !== e.ask) return;
    // A prime that made no watched ask has nothing to ask again: what it left on the tab stands.
    if (e.outcome === 'answer' || e.outcome === null) {
      e.done = true; const yes = typeof ret === 'boolean' ? ret : Boolean(e.tab) && e.tab.hidden === false;
      try { e.onAnswer?.(yes); } catch { /* a late draw is not an ask */ }
      finish(e);
    } else retry(e, mine);
  }
  // A press or Back ends the wait of an address that is still waiting; the asking goes on.
  const release = () => { for (const e of list.values()) { const w = e.waiters; e.waiters = []; for (const r of w) r(); } };
  for (const name of ['popstate', 'hashchange']) win?.addEventListener?.(name, release);
  const api = {
    watch,
    add(name, { prime, tab = null, onAnswer = null, early = true }) { const e = { name, prime, tab, onAnswer, early, ask: 0, timer: null }; begin(e); list.set(name, e); },
    start() { started = true; startAt = now(); for (const e of list.values()) run(e); },
    // Ends at a yes, a no, a lost sign-in, the limit, or release().
    settled(name) { const e = list.get(name); if (!e || e.ended) return Promise.resolve(); return new Promise((r) => e.waiters.push(r)); },
    // A press ends the waits of now. The asking goes on.
    release,
    // Every first ask has ended, or ms is over. A name added with early: false (CI: the tab strip waits for it by itself) is not waited on here.
    first(ms) { return new Promise((res) => { const t = later(res, ms); Promise.all([...list.values()].filter((e) => e.early).map((e) => e.firstP)).then(() => { cancel(t); res(); }); }); },
    // 2027-01-01 (T-0425): one tab asks again (its module went on or off); the others keep their answer. The later ask answers.
    one(name) { const e = list.get(name); if (!started || !e) return; const w = e.waiters; begin(e); e.waiters = w; startAt = now(); run(e); },
    // Another person: the old answers and timers go, the tabs hide, all is asked anew.
    again() {
      if (!started) return;
      turn += 1; for (const stop of [...pending]) stop(new Error('another person'));
      for (const e of list.values()) { const w = e.waiters; begin(e); for (const r of w) r(); if (e.tab) e.tab.hidden = true; }
      startAt = now(); for (const e of list.values()) run(e);
    },
  };
  return api;
}

// The Docs tab (T-0241): the page round the map of the md files, round the chain flows and round the diagrams (Δ 2026-12-25, T-0252). It joins the parts; it draws neither.
// Δ 2026-12-24 (T-0241): new file. Owner 12-24 "I want you to add doc section in dev desk with UML like diagram for all MD file and links".
//   mountDocs({ document, root, tab, count, api, watching, storage, win }) -> { prime, show, hide, open(tail), shown(view) }
// The peek says if the tab is there; the map and the flows are asked for only while the page is shown. The state object is owned here,
// the layouts and drawings read it. A file is asked for by its id. The search text stays in this page: not in the address, in storage or
// in a request. All text goes in as text.
import { attachZoom } from './branch-zoom.js';
import { FLOW_LABELS, isFlow } from './chainflow.js';
import * as docsBox from './docs-box.js';
import { drawFlow } from './docs-flow.js';
import { layoutFlow } from './docs-flow-layout.js';
import { mountGraphs } from './docs-graphs.js';
import { drawMap } from './docs-map.js';
import { CAP, layoutHomes, layoutNear, layoutPackage, wayTo } from './docs-map-layout.js';
import { mountPanel } from './docs-panel.js';

const POLL_MS = 60_000; // when the peek does not say how often
const READING_MS = 1000, READING_MAX = 30;
const REVEAL_MS = 300; // longer than a double click: nothing moves between its two clicks
const ROWS = 8; // of the search list
const CLOSED = { address: 'Docs is at the local address of this desk.', owner: 'Docs is open to an owner of this desk only.' };
const LEFT = { notIncluded: 'not in the patterns of the home', tooBig: 'too big, not all links read', unreadable: 'could not be read', symlinkOut: 'link that leaves its home, or a hard link', backup: 'backup copy', limit: 'over the file limit',
  skippedFolders: 'folder that is never entered', notFile: 'not a plain file', rootMissing: 'home folder not found', examples: 'path with an example mark', memoryMarkOutside: 'memory mark in a home that is not memory' };
const TAIL = /^(?:(map)\/(p_[0-9a-f]{12})|(file|near)\/(f_[0-9a-f]{12})|flows(?:\/([a-z0-9]{1,20}))?|graphs(?:\/([a-z][a-z0-9-]{0,30}))?)$/;
const number = (n) => Number(n ?? 0).toLocaleString('en-US');
const flowName = (f) => (isFlow(f) ? FLOW_LABELS[f].button ?? FLOW_LABELS[f].word : '');

export function mountDocs({ document, root, tab, count, api, watching = () => true, storage = null, win = globalThis, box = docsBox }) {
  // storage: only the key of the map is kept there (docs-map.js), open or folded
  const later = (f, ms) => { const t = (win?.setTimeout ?? globalThis.setTimeout)(f, ms); t?.unref?.(); return t; };
  const cancel = (t) => { if (t != null) (win?.clearTimeout ?? globalThis.clearTimeout)(t); };
  const el = (tag, cls, id, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (id) n.dataset.testid = id; if (text !== undefined) n.textContent = text; return n; };
  const button = (cls, id, text, act) => { const b = el('button', cls, id, text); b.setAttribute('type', 'button'); if (act) b.addEventListener('click', act); return b; };

  const state = { view: 'homes', pkg: null, file: null, bands: {}, shown: {}, groups: {}, off: [], q: '', flow: null, graph: null };
  const onMap = () => state.view !== 'flows' && state.view !== 'graphs'; // homes, package, near
  let graphs = null, showing = false; // Δ 2026-12-25 (T-0252): the diagrams; showing = they were asked to show, so a new draw only fits them
  let centre = null; // the file in the middle of the neighbours view; state.file is the picked one
  let mapView = 'homes'; // the view that the Map segment goes back to
  let peek = null, map = null, flows = null, err = null, at = null; // at = Map: file id -> index
  let flowsErr = null, visible = false, ui = null, drawn = null, pending = null, note = '';
  let drawnAs = null; // which view of which map stands on the stage
  let about = null; // { id, detail } the last file read, for the names of what the middle file does not find
  let poll = null, quick = null, wait = null, busy = null, turn = 0, opened = null, askedAt = 0;
  let hits = null, active = 0, listOpen = false; // hits = ids in the order of the list, null without a search

  /* ---- the model ---- */
  const col = (name) => map.fileCols.indexOf(name);
  const fileAt = (id) => { const i = id == null ? undefined : at?.get(id); return i === undefined ? null : Object.fromEntries(map.fileCols.map((c, k) => [c, map.files[i][k]])); };
  const pkgAt = (id) => map?.packages.findIndex((p) => p.id === id) ?? -1;
  const homeOf = (id) => { const i = pkgAt(id); return i < 0 ? -1 : map.packages[i].home; };
  const rootPkg = (home) => map.packages.find((p) => p.home === home && p.path === '')?.id ?? map.packages.find((p) => p.home === home)?.id ?? null;
  const homeOfFile = (id) => { const f = fileAt(id); return f ? map.packages[f.pkg].home : -1; };
  const inSight = () => map.homes.reduce((n, h) => n + (state.off.includes(h.id) ? 0 : h.files), 0);

  /* ---- the frame, made at the first show ---- */
  function frame() {
    if (ui) return ui;
    const bar = el('div', 'docsbar'); const seg = el('div', 'docsseg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'View');
    const toMap = button('', 'docs-seg-map', 'Map', () => { if (!onMap()) go(mapView); });
    const toFlows = button('', 'docs-seg-flows', 'Flows', () => { if (state.view !== 'flows') go('flows'); });
    const toGraphs = button('', 'docs-seg-graphs', 'Diagrams', () => { if (state.view !== 'graphs') go('graphs'); }); toGraphs.hidden = true; seg.append(toMap, toFlows, toGraphs);
    const crumb = el('nav', 'docscrumb', 'docs-crumb'); crumb.setAttribute('aria-label', 'Where you are');
    const chips = el('div', 'docschips'); chips.setAttribute('role', 'group'); chips.setAttribute('aria-label', 'Homes');
    const find = el('div', 'docsfind'); const search = el('input', 'docssearch', 'docs-search'); search.setAttribute('type', 'search'); search.setAttribute('placeholder', 'Search files');
    for (const [k, v] of [['aria-label', 'Search files'], ['role', 'combobox'], ['aria-expanded', 'false'], ['aria-controls', 'docsList'], ['aria-autocomplete', 'list'], ['autocomplete', 'off'], ['spellcheck', 'false']]) search.setAttribute(k, v);
    const match = el('span', 'docsmatch', 'docs-match'); const list = el('ul', 'docslist', 'docs-search-list'); list.setAttribute('id', 'docsList'); list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Files found'); list.hidden = true;
    find.append(match, search, list); bar.append(seg, crumb, chips, find);
    const body = el('div', 'docsbody'); const stage = el('div', 'docsstage', 'docs-stage'); const says = el('p', 'docssays'); says.hidden = true; const flow = el('div', 'docsflow'); flow.hidden = true; const diagrams = el('div', 'docsdiagrams'); diagrams.hidden = true; body.append(stage, flow, diagrams, says);
    const status = el('div', 'docsstatus', 'docs-status'); const key = el('span', 'docskey'); const files = el('span', '', 'docs-status-count'); const left = button('docslink', 'docs-status-left', '', showLeft); const more = button('docslink', 'docs-status-more', '', () => { if (state.shown.links) delete state.shown.links; else state.shown.links = Infinity; draw(); });
    const extra = el('span', 'docsnote'); status.append(key, ' ', files, ' ', left, ' ', more, ' ', extra); // the spaces are for a reader of the plain text
    const live = el('div', 'docslive', 'docs-live'); live.setAttribute('aria-live', 'polite');
    root.replaceChildren(bar, body, status, live);
    ui = { bar, toMap, toFlows, toGraphs, crumb, chips, find, search, match, list, body, stage, flow, diagrams, says, status, key, files, left, more, extra, live };
    ui.panel = mountPanel({ document, host: body, overlay: overlay(), onPick: goTo, onNear: near, onReload: reload, onClose: closed });
    ui.zoom = attachZoom(stage, { document, win, covered, takes: (ev) => ['Escape', 'n', 'N', '/', 'Backspace'].includes(ev.key) });
    graphs = mountGraphs({ document, win, host: diagrams, api, box, covered, onList: listing, onFile: (id) => source({ id }), onAway: () => shut(), onAddress: (id) => { state.graph = id; if (state.view === 'graphs') address(); },
      onNote: (text) => { note = text; bars(); tell(text); }, onChange: ({ on, count: n }) => { if (state.view === 'graphs' && !on && n === 0) go(mapView); else if (ui) bars(); } });
    // After the listeners of the zoom: the click that ends a drag never comes here.
    for (const n of [stage, flow, diagrams]) n.addEventListener('click', (ev) => { if (!ev.defaultPrevented && panelOpen() && !ev.target.closest?.('button') && !ev.target.closest?.('input') && !ev.target.closest?.('details') && !ev.target.closest?.('[data-testid="uml-box"]')) ui.panel.close(); });
    search.addEventListener('input', () => { seek(search.value); }); search.addEventListener('focus', () => { if (hits?.length && !listOpen && state.q) list_(true); });
    search.addEventListener('keydown', typed); find.addEventListener('focusout', (ev) => { if (!find.contains(ev.relatedTarget)) list_(false); });
    return ui;
  }
  // The rule of the desk for windows, with this page as the place that does not close the panel: a drag of the map or a chip keeps it.
  const overlay = () => { const D = win?.DeskOverlay ?? globalThis.DeskOverlay; return D ? { ...D, open: (n, o) => D.open(n, { ...o, anchor: root }) } : null; };
  const panelOpen = () => Boolean(ui && opened);
  const covered = () => { if (!panelOpen()) return 0; const p = ui.panel.el.getBoundingClientRect?.(); const s = (state.view === 'graphs' ? ui.diagrams : ui.stage).getBoundingClientRect?.(); return p?.width > 0 && s ? Math.max(0, Math.round(s.right - p.left)) : 0; };

  const closedPage = (text) => { if (ui) { putAway(); clear(); ui.zoom.destroy(); graphs.destroy(); } ui = graphs = null; showing = false; root.dataset.state = 'off'; delete root.dataset.view; const p = el('p', 'docsclosed', 'docs-closed', text); root.replaceChildren(p); };
  const say = (word, text) => { root.dataset.state = word; ui.says.hidden = !text; ui.says.textContent = text ?? ''; if (text) { clear(); ui.zoom.place(null); } };
  const clear = () => { drawn?.destroy?.(); drawn = null; drawnAs = null; };

  /* ---- drawing ---- */
  const room = () => { const b = ui.stage.getBoundingClientRect?.() ?? {}; return { w: Math.max(320, ui.stage.clientWidth || b.width || 0), h: Math.max(240, ui.stage.clientHeight || b.height || 0) }; };
  // The parts are drawn again, so the focus goes to the part that took the place of the one that had it.
  const nameOf = (n) => (n?.dataset && ui.body.contains(n) ? ['testid', 'id', 'key', 'pkg', 'side', 'flow', 'role', 'variant'].map((k) => n.dataset[k] ?? '').join('|') : null);
  function draw() {
    if (!visible || !ui) return;
    cancel(wait); wait = null; bars(); ui.stage.hidden = !onMap(); ui.flow.hidden = state.view !== 'flows'; ui.diagrams.hidden = state.view !== 'graphs';
    if (state.view === 'graphs') { say('ready'); ui.more.hidden = true; if (showing) graphs.resized(); else { showing = true; graphs.show(state.graph); } return; }
    if (state.view === 'flows') return drawFlows();
    const why = err ?? peek?.failed; if (why && !map) return say('failed', `The files could not be read (${why}).`); // failed: the code of a scan that broke
    if (!map) return say('reading', 'Reading the files');
    if (!map.homes.length) return say('nohomes', 'No homes configured. Set docs.homes in the config of this desk.');
    say('ready'); const { w, h } = room(); const near_ = state.view === 'near'; const file = fileAt(state.file) ? state.file : null; const seen = { ...state, file };
    const layout = near_ ? layoutNear(map, { ...seen, file: centre }, { w: w - covered(), h, detail: about?.id === centre ? about.detail : null }) : state.view === 'package' ? layoutPackage(map, seen, { w, h }) : layoutHomes(map, seen, { w, h });
    ui.more.hidden = state.view !== 'homes' || !(layout.moreLinks > 0 || state.shown.links); ui.more.textContent = state.shown.links ? 'fewer home links' : `${number(layout.moreLinks)} more home links`;
    const key = `${state.view}:${near_ ? centre : state.pkg ?? ''}`; const as = `${key} ${map.stamp}`; const matches = hits && new Set(hits);
    if (drawnAs === as && drawn?.update?.(layout, { state: seen, matches })) return; // the boxes stay, only the marks and the lines are new
    place(layout, key, (box) => drawMap(box, layout, { document, map, state: seen, matches, storage, keyHost: ui.key, onPick: pick, onOpen: open_, onNear: near, onBand: flip('bands'), onMore: (k) => { state.shown[k] = (state.shown[k] ?? CAP) + CAP; draw(); }, onGroup: flip('groups'), onStub: open_ })); drawnAs = as;
  }
  const flip = (what) => (key) => { if (state[what][key]) delete state[what][key]; else state[what][key] = true; draw(); };
  function place(layout, key, paint) {
    const had = nameOf(document.activeElement); const box = el('div', 'docsbox'); box.style.setProperty('width', `${Math.ceil(layout.w)}px`); box.style.setProperty('height', `${Math.ceil(layout.h)}px`); box.dataset.top = '1'; box.dataset.wheel = 'pan';
    clear(); ui.zoom.place(box, { key }); const fit_ = [...ui.zoom.controls.children].find((b) => b.dataset.zoom === 'fit'); if (fit_) { fit_.title = 'Show the whole map'; fit_.setAttribute('aria-label', fit_.title); } drawn = paint(box) ?? null;
    refocus(ui.stage, had);
  }
  const refocus = (where, had) => { if (had && !document.activeElement?.closest?.('[data-testid="docs-panel"]')) [...where.querySelectorAll('button')].find((b) => nameOf(b) === had)?.focus?.({ preventScroll: true }); };
  function drawFlows() {
    if (!flows) return say(flowsErr ? 'failed' : 'reading', flowsErr ? `The flows could not be read (${flowsErr}).` : 'Reading the flows');
    say('ready'); ui.more.hidden = true; const flow = shownFlow(); const w = Math.max(320, ui.flow.clientWidth || ui.flow.getBoundingClientRect?.().width || 0);
    const had = nameOf(document.activeElement); clear(); const layout = layoutFlow(flows, flow, { w });
    drawn = drawFlow(ui.flow, layout, { document, model: flows, flow, inForce: flows.inForce, onLevel: (f) => { state.flow = f; address(); draw(); }, onSource: source, onList: lists }) ?? null; refocus(ui.flow, had);
  }
  const shownFlow = () => { const has = (f) => flows.levels.some((l) => l.flow === f); return has(state.flow) ? state.flow : has(flows.inForce?.flow) ? flows.inForce.flow : flows.levels[0]?.flow ?? null; };
  // The picked box is marked by its state alone; no layout, so nothing moves under a double click.
  function mark() { for (const b of ui.stage.querySelectorAll('[data-testid="docs-file"],[data-testid="docs-near-row"]')) if (b.dataset.id) b.setAttribute('aria-pressed', String(b.dataset.id === state.file)); }

  function bars() {
    root.dataset.view = state.view; for (const [b, on] of [[ui.toMap, onMap()], [ui.toFlows, state.view === 'flows'], [ui.toGraphs, state.view === 'graphs']]) b.setAttribute('aria-pressed', String(on));
    const g = graphs.state(); ui.toGraphs.hidden = !g.on && state.view !== 'graphs'; ui.toGraphs.textContent = g.count ? `Diagrams ${number(g.count)}` : 'Diagrams';
    const word = flowName(flows?.inForce?.found ? flows.inForce.flow : null); ui.toFlows.textContent = word ? `Flows ${word}` : 'Flows';
    for (const n of [ui.crumb, ui.chips, ui.find]) n.hidden = !onMap() || !map;
    if (!map) { ui.files.textContent = ''; ui.left.hidden = ui.more.hidden = true; ui.extra.textContent = note; return; }
    const step = (text, to, now) => { const b = button('docsstep', null, text, () => (to === 'homes' ? go('homes') : go('package'))); if (to) b.dataset.to = to; if (now) b.setAttribute('aria-current', 'page'); return b; };
    const home = map.homes[homeOf(state.pkg)]; const steps = [step('Docs', 'homes', state.view === 'homes')];
    if (home && state.view !== 'homes') steps.push(step(home.label, state.pkg, state.view === 'package')); if (state.view === 'near') steps.push(el('span', 'docsstep', null, fileAt(centre)?.name ?? ''));
    const on = ui.crumb.contains(document.activeElement); ui.crumb.replaceChildren(...steps.flatMap((s, i) => (i ? [el('span', 'docssep', null, '/'), s] : [s]))); if (on) steps.findLast((s) => s.dataset.to)?.focus?.({ preventScroll: true });
    const cut = state.off.length > 0; const all = map.files.length;
    const chips = map.homes.map((h) => { const b = button('docschip', 'docs-chip', `${h.label} ${number(h.files)}${cut ? ` of ${number(all)}` : ''}`, () => toggle(h.id)); b.dataset.home = h.id; b.setAttribute('aria-pressed', String(!state.off.includes(h.id))); return b; });
    const had = ui.chips.contains(document.activeElement) ? document.activeElement.dataset.home : null; ui.chips.replaceChildren(...chips); if (had) chips.find((b) => b.dataset.home === had)?.focus?.({ preventScroll: true });
    const t = new Date(map.at); const two = (n) => String(n).padStart(2, '0');
    ui.files.textContent = `${cut ? `${number(inSight())} of ${number(all)}` : number(all)} files, ${number(map.links.length)} links, read ${two(t.getHours())}:${two(t.getMinutes())}`;
    const out = left(); const n = out.reduce((s, r) => s + r.n, 0); ui.left.hidden = !n; ui.left.textContent = `${number(n)} left out`;
    ui.extra.textContent = [map.partial ? 'partial: a limit was reached' : '', err ? `not read again (${err})` : '', note].filter(Boolean).join(', ');
  }
  const left = () => map.homes.flatMap((h) => Object.entries(h.leftOut ?? {}).filter(([, n]) => n > 0).map(([why, n]) => ({ home: h.label, why: LEFT[why] ?? why, n })));
  const tell = (text) => { ui.live.textContent = text; };

  /* ---- moving about ---- */
  function go(view, { pkg = state.pkg, redraw = true } = {}) {
    if (view === 'package' && homeOf(pkg) < 0) view = 'homes';
    const was = state.view; if (was === 'graphs' && view !== was) away(); state.view = view; if (onMap()) mapView = view; note = ''; list_(false);
    if (view === 'homes') state.pkg = null; else if (onMap()) state.pkg = pkg;
    if (!onMap() || was === 'flows' || was === 'graphs' || view === 'homes') shut();
    address(); if (redraw) draw();
    if (view === 'package' && map) { const h = map.homes[homeOf(state.pkg)]; tell(`${h.label}, ${number(h.files)} files`); } else tell(view === 'homes' ? 'All homes' : view === 'flows' ? 'Flows' : view === 'graphs' ? 'Diagrams' : `Neighbours of ${fileAt(centre)?.name ?? ''}`);
  }
  const away = () => { showing = false; graphs?.hide(); graphs?.closed(); };
  function open_(pkg) { const home = homeOf(pkg); if (home < 0) return; shut(); show_(home); go('package', { pkg: rootPkg(home) }); }
  const show_ = (home) => { const id = map.homes[home].id; state.off = state.off.filter((x) => x !== id); };
  function toggle(home) {
    state.off = state.off.includes(home) ? state.off.filter((x) => x !== home) : [...state.off, home];
    if (state.view === 'package' && state.off.includes(map.homes[homeOf(state.pkg)]?.id)) return go('homes'); draw();
  }
  function near(id) {
    if (!fileAt(id)) return; cancel(wait); wait = null; const same = state.view === 'near' && centre === id; if (same) return;
    centre = id; state.file = panelOpen() ? id : null; state.groups = {}; show_(homeOfFile(id)); go('near', { pkg: rootPkg(homeOfFile(id)) });
    if (panelOpen() && opened.id !== id) read(id); else if (about?.id !== id && opened?.id !== id) learn(id);
  }
  function pick(id) {
    if (!fileAt(id)) return; state.file = id; note = ''; mark(); address(); read(id);
    cancel(wait); wait = later(() => { wait = null; if (state.file !== id || !visible) return; draw(); reveal(id); }, REVEAL_MS);
  }
  // Without the panel nobody asks for the file; its missing links have their names in it.
  async function learn(id) { try { const detail = await api('GET', `/api/docs/file?id=${id}`); if (centre === id && visible) { about = { id, detail }; if (state.view === 'near') draw(); } } catch { /* the rows say how many, without a name */ } }
  const reveal = (id) => { const b = drawn?.box?.(id); if (b) ui.zoom.reveal(b); return Boolean(b); };
  // From the panel, the search list, the address: the way to a file, wherever it is.
  function goTo(id) {
    if (state.view === 'graphs') return source({ id }); // read beside the diagram
    if (!fileAt(id)) return; if (state.view === 'near') { pick(id); return; }
    const same = state.view === 'package' && homeOf(state.pkg) === homeOfFile(id); Object.assign(state, wayTo(map, state, id)); if (same) address(); else go('package', { redraw: false });
    read(id); draw(); reveal(id);
  }
  function back() { if (state.view === 'near') { const id = centre; go('package', { redraw: false }); if (fileAt(id)) { const file = panelOpen() ? state.file : null; Object.assign(state, wayTo(map, state, id), { file }); address(); } draw(); reveal(id); return true; } if (state.view === 'package') { go('homes'); return true; } return false; }

  /* ---- the panel ---- */
  async function read(id) {
    const mine = ++turn; const file = fileAt(id); if (!file) return; opened = { id, rev: file.rev }; ui.panel.open(file, null, map);
    try { const got = await api('GET', `/api/docs/file?id=${id}`); if (mine !== turn || !visible) return; opened = { id, rev: got.rev }; about = { id, detail: got }; ui.panel.open(file, got, map); if (state.view === 'near' && centre === id) draw(); }
    catch (e) { if (mine !== turn || !visible) return; if (e?.code === 'not_found') ui.panel.gone(); else ui.panel.open(file, { error: e?.code ?? 'failed' }, map); }
  }
  const reload = (id) => read(id);
  // By Esc, the button or the background: nothing is picked any more. The page itself closes it through shut(), which says so before.
  function closed() { if (!opened) return; turn++; const was = opened; opened = null; if (was.id) { state.file = null; address(); } if (state.view === 'graphs') return graphs.closed(); if (state.view === 'flows') return; draw();
    const on = document.activeElement; if (was.id && (!on || on === document.body)) drawn?.box?.(was.id)?.focus?.({ preventScroll: true }); }
  function putAway() { const was = opened; opened = null; turn++; if (was) ui.panel.close(); }
  function shut() { state.file = null; if (ui) putAway(); }
  function listing(title, rows) { turn++; state.file = null; mark(); opened = { id: null }; ui.panel.list(title, rows); }
  function showLeft() { listing('Left out', left().map((r) => `${r.home}: ${number(r.n)} ${r.why}`)); }

  /* ---- reading ---- */
  const stop = () => { cancel(poll); cancel(wait); poll = wait = null; };
  const arm = () => { cancel(poll); poll = visible ? later(tick, Number(peek?.refreshMs) > 0 ? Number(peek.refreshMs) : POLL_MS) : null; };
  async function tick() { poll = null; if (!visible) return; if (watching()) await look(); arm(); }
  const taking = (p) => { const on = p?.on === true; peek = on ? p : { on: false, why: p?.why ?? null }; if (tab) tab.hidden = !on; if (count) count.textContent = on && Number.isInteger(p.count) ? String(p.count) : ''; return on; };
  // While the first scan runs: each second, 30 times at most.
  function hurry(left_ = READING_MAX) { cancel(quick); quick = left_ > 0 ? later(async () => { quick = null; await look(); if (waits()) hurry(left_ - 1); }, READING_MS) : null; }
  const waits = () => peek?.on === true && (peek.reading === true && peek.count == null || (visible && !err && !map));
  async function look() {
    let p = null; askedAt = Date.now(); try { p = await api('GET', '/api/docs?peek=1'); } catch { if (visible) { await graphs?.poll(); return; } /* the open diagram says that it is old; not visible = no tab */ }
    const was = peek?.on; if (!taking(p)) { if (visible) wipe(); return; } if (!visible) return; if (!was) frame();
    if (peek.stamp !== map?.stamp || !map) await load(); else await Promise.all([flowsIn(), graphs.poll()]);
  }
  function wipe() { map = flows = at = about = centre = state.graph = null; hits = null; state.file = state.pkg = null; state.view = mapView = 'homes'; closedPage(CLOSED[peek?.why] ?? 'Docs is off on this desk.'); }
  async function flowsIn() { try { const f = await api('GET', '/api/docs/flows'); if (f?.failed) throw { code: f.failed }; flowsErr = null; const same = JSON.stringify({ ...f, at: 0 }) === JSON.stringify({ ...flows, at: 0 }); if (f?.levels && !same) { flows = f; if (visible && ui) { if (state.view === 'flows') draw(); else bars(); } } } catch (e) { flowsErr = String(e?.code ?? 'failed'); if (!flows && visible && ui && state.view === 'flows') draw(); } }
  function load() {
    busy ??= (async () => {
      try {
        const [m] = await Promise.all([api('GET', `/api/docs/map${map ? `?have=${map.stamp}` : ''}`), flowsIn(), graphs.poll()]);
        if (!visible || !ui) return; err = null; if (m?.reading) { if (!map) draw(); return; } if (!m?.same) accept(m); else bars();
      } catch (e) { err = String(e?.code ?? 'failed'); if (visible && ui) { if (map) bars(); else draw(); } }
      finally { busy = null; }
    })();
    return busy;
  }
  function accept(m) {
    map = m; at = new Map(m.files.map((f, i) => [f[0], i])); state.off = state.off.filter((id) => m.homes.some((h) => h.id === id));
    if (state.view === 'near' && !at.has(centre)) { note = 'This file is no longer there'; state.view = mapView = homeOf(state.pkg) < 0 ? 'homes' : 'package'; }
    if (state.view === 'package' && homeOf(state.pkg) < 0) { state.view = mapView = 'homes'; state.pkg = null; }
    if (state.q) hits = found(state.q); if (listOpen) list_(true); const tail = pending; pending = null;
    if (tail) apply(tail); else draw(); matchLine();
    if (opened?.id) { const now = fileAt(opened.id); if (!now) ui.panel.gone(); else if (now.rev !== opened.rev) ui.panel.changed(); }
  }

  /* ---- the search ---- */
  // Every word stands somewhere in the name, the path or the purpose; a number is a whole start: 7 finds 7 and 70, not 17.
  const holds = (text, w) => { for (let i = text.indexOf(w); i >= 0; i = text.indexOf(w, i + 1)) if (!/\d/.test(w[0]) || !/\d/.test(text[i - 1] ?? '')) return true; return false; };
  const found = (q) => { const words = q.toLowerCase().split(/\s+/).filter(Boolean); if (!words.length) return null; const [n, p, u] = ['name', 'path', 'purpose'].map(col);
    const rank = (f) => { const name = String(f[n]).toLowerCase(); return words.every((w) => holds(name, w)) ? 0 : 1; };
    return map.files.filter((f) => { const all = `${f[n]}\n${f[p]}\n${f[u] ?? ''}`.toLowerCase(); return words.every((w) => holds(all, w)); }).map((f, i) => [rank(f), i, f[0]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]); };
  function seek(q) { if (!map) return; state.q = q; hits = found(q); active = 0; list_(true); matchLine(); draw(); }
  function matchLine() { const text = hits ? `${number(hits.length)} of ${number(map.files.length)}` : ''; if (ui.match.textContent !== text) { ui.match.textContent = text; if (text) tell(`${text} match`); } }
  function list_(open) {
    if (!ui) return; listOpen = open && Boolean(hits?.length); ui.list.hidden = !listOpen; ui.search.setAttribute('aria-expanded', String(listOpen)); if (!listOpen) { ui.list.replaceChildren(); ui.search.removeAttribute('aria-activedescendant'); return; }
    const rows = hits.slice(0, ROWS).map((id, i) => { const f = fileAt(id); const li = el('li', '', 'docs-search-row'); li.dataset.id = id; li.setAttribute('role', 'option'); li.setAttribute('id', `docsHit${i}`); li.append(el('span', 'docshit', null, f.name), el('span', 'docswhere', null, `${map.homes[map.packages[f.pkg].home].label}, ${f.path}`));
      li.addEventListener('mousedown', (ev) => ev.preventDefault()); li.addEventListener('click', () => take(i)); return li; });
    if (hits.length > ROWS) { const more = el('li', 'docsmore', null, `${number(hits.length - ROWS)} more`); more.setAttribute('role', 'presentation'); rows.push(more); } ui.list.replaceChildren(...rows); light();
  }
  function light() { [...ui.list.querySelectorAll('[data-testid="docs-search-row"]')].forEach((li, i) => li.setAttribute('aria-selected', String(i === active))); ui.search.setAttribute('aria-activedescendant', `docsHit${active}`); }
  function take(i) { const id = hits?.[i]; if (!id) return; list_(false); if (state.view === 'near') { state.view = mapView = 'package'; } goTo(id); drawn?.box?.(id)?.focus?.({ preventScroll: true }); }
  function typed(ev) {
    const n = Math.min(ROWS, hits?.length ?? 0);
    if (ev.key === 'Escape') { if (listOpen) { ev.preventDefault(); ev.stopPropagation(); list_(false); } return; }
    if (ev.key === 'Tab') { list_(false); return; } if (ev.isComposing) return;
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { if (!n) return; ev.preventDefault(); if (!listOpen) list_(true); else { active = (active + (ev.key === 'ArrowDown' ? 1 : n - 1)) % n; light(); } }
    else if (ev.key === 'Enter' && listOpen) { ev.preventDefault(); take(active); }
  }

  /* ---- keys of the page ---- */
  // overlay.js hears Esc first and closes the panel; what is left is the neighbours view and then the open package.
  document.addEventListener?.('keydown', (ev) => {
    if (!visible || !ui || ev.defaultPrevented || ev.ctrlKey || ev.metaKey || ev.altKey) return; const t = ev.target; const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(String(t?.tagName).toUpperCase());
    if (t && t !== document && t !== document.body && !root.contains(t)) return;
    if (ev.key === 'Escape') { if (panelOpen()) { ev.preventDefault?.(); ui.panel.close(); } else if (onMap() && back()) ev.preventDefault?.(); return; } if (typing) return;
    if (ev.key === '/' && map && onMap()) { ev.preventDefault?.(); ui.search.focus(); ui.search.select?.(); }
    else if (ev.key === 'Backspace' && onMap()) { if (back()) ev.preventDefault?.(); }
    else if ((ev.key === 'n' || ev.key === 'N') && map && onMap()) { const id = (ui.stage.contains(t) && t.closest?.('[data-id]')?.dataset.id) || state.file; if (fileAt(id)) { ev.preventDefault?.(); near(id); } }
  });
  const regain = () => { if (visible && watching() && Date.now() - askedAt >= POLL_MS) look().then(arm); };
  document.addEventListener?.('visibilitychange', regain); win?.addEventListener?.('focus', regain);
  let sized = null; const fit = () => { const y = Math.round(root.getBoundingClientRect?.().top ?? 0); if (y > 0) root.style.setProperty('--docs-top', `${y}px`); };
  win?.addEventListener?.('resize', () => { if (!visible) return; cancel(sized); sized = later(() => { sized = null; if (visible) { fit(); draw(); } }, 80); });

  /* ---- the flows ---- */
  function source(src) { const id = src?.id; if (!fileAt(id)) { note = `${src?.name ?? 'The source'} is not in the map`; bars(); tell(note); return; } state.file = id; read(id); }
  const levelName = (f) => flows.levels.find((l) => l.flow === f)?.label ?? f; const sourceName = (key) => flows.sources.find((x) => x.key === key)?.name ?? key;
  const FINDING = {
    'in-force-text': (f) => `${sourceName(f.where?.key)} line ${f.where?.line}: names ${levelName(f.says)} in force, the word file says ${f.wordFile ? levelName(f.wordFile) : 'no level'}${f.dated ? ' (from dated history lines)' : ''}`,
    'desk-table': (f) => `${levelName(f.flow)}, ${[f.role, f.variant].filter(Boolean).join(' ')}: the skill says ${f.skill ?? 'nothing'}, the table of this desk ${f.desk ?? 'nothing'}`,
    order: (f) => `${f.role} needs ${f.needs}: ${f.edgeTable}`,
  };
  function lists(what) { if (what === 'findings') listing('Differences', flows.findings.map((f) => FINDING[f.kind]?.(f) ?? f.kind)); else if (what === 'notDrawn') listing('Not drawn', flows.notDrawn); else if (what === 'notCompared') listing('Not compared', flows.notCompared); }

  /* ---- the address: ids only ---- */
  const tailOf = () => (state.view === 'flows' ? `flows${state.flow ? `/${state.flow}` : ''}` : state.view === 'graphs' ? `graphs${state.graph ? `/${state.graph}` : ''}` : state.view === 'near' ? `near/${centre}` : state.view === 'package' ? (state.file ? `file/${state.file}` : `map/${state.pkg}`) : '');
  const setHash = (h) => { const L = win?.location; if (!L || (L.hash ?? '') === h) return; try { win.history.replaceState(null, '', h || L.pathname + L.search); } catch { /* the address is no part of the page */ } };
  function address() { if (visible) { const t = tailOf(); setHash(t ? `#docs=${t}` : '#docs'); } }
  function apply(tail) {
    const m = TAIL.exec(tail); shut(); note = '';
    if (!m && !tail) return go('homes');
    if (m && tail.startsWith('flows')) { state.flow = isFlow(m[5]) ? m[5] : null; return go('flows'); }
    const g = graphs.state(); if (m && tail.startsWith('graphs') && (g.on || g.count === null)) { state.graph = m[6] ?? null; if (state.view === 'graphs') away(); return go('graphs'); } // null: not known yet, the view says what it finds
    if (m?.[1] && homeOf(m[2]) >= 0) return open_(m[2]);
    if (m?.[3] === 'file' && fileAt(m[4])) return goTo(m[4]); if (m?.[3] === 'near' && fileAt(m[4])) return near(m[4]);
    go('homes'); note = 'What the address names is no longer there'; bars(); tell(note);
  }

  return {
    async prime() { let p = null; try { p = await api('GET', '/api/docs?peek=1'); } catch { /* hidden */ } const on = taking(p); if (!on && visible) wipe(); else if (on && visible && !ui) await enter(); if (waits()) hurry(); },
    show() { if (visible) return busy ?? Promise.resolve(); visible = true; return enter(); },
    hide() { visible = false; stop(); if (ui) { list_(false); putAway(); away(); } },
    // true = there is something to show: the page, or the one line of the public address
    open(tail = '') { if (peek?.on !== true) return peek?.why === 'address'; if (visible && map) apply(tail); else pending = tail; return true; },
    shown(view) { const mine = /^#docs(?:=|$)/.test(win?.location?.hash ?? ''); if (view === 'docs') { if (!mine) setHash('#docs'); } else if (mine) setHash(''); },
  };
  async function enter() {
    if (peek?.on !== true) { closedPage(CLOSED[peek?.why] ?? 'Docs is off on this desk.'); return; }
    frame(); fit(); draw(); await load(); if (map && !pending) address(); if (state.file && !panelOpen()) read(state.file); if (waits()) hurry(); arm();
  }
}

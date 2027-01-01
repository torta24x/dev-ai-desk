// The Docs tab (T-0241): the page round the map of the md files, round the chain flows and round the diagrams (Δ 2026-12-25, T-0252). It joins the parts; it draws neither.
// Δ 2026-12-24 (T-0241): new file. Owner 12-24 "I want you to add doc section in dev desk with UML like diagram for all MD file and links".
// Δ 2026-12-25 (T-0251): the map in the look of a system map. Owner 12-25 "even improvis ethe doc with better view to undersntad relation better
//   use [one app] uml diagram stup". docs-map-place.js says where each box stands, docs-box.js draws; this page holds the picks, the filters and the gestures.
// Delta 2026-12-29 (T-0330): Docs opens on Agent levels, a simple graph of the four levels; the UML drawing is one press away (Full diagram), the Map is second.
//   Owner 12-29 "I think documentation needs an update. So we have the advanced L1, L2, L3 versions of things that is not reflected anywhere. I need it to be like
//   a graph format. Like how we have created a deployment graph, the similar way it has to be there with slight level of animation. Think it from a customer
//   user perspective, it is very difficult."
//   mountDocs({ document, root, tab, count, api, watching, storage, win, onAddress }) -> { prime, show, hide, open(tail), shown(view) }
//   onAddress(tail, { replace }): the place inside Docs; replace = the page picked it itself. Given: no hash and no history is written here. open(tail) -> true, or false when it is not there.
// The peek says if the tab is there; the map and the flows are asked for only while the page is shown. The state object is owned here,
// the layouts and drawings read it. A file is asked for by its id. The search text stays in this page: not in the address, in storage or
// in a request. All text goes in as text.
import { attachZoom } from './branch-zoom.js';
import { canSetFlow, isFlow } from './chainflow.js';
import * as docsBox from './docs-box.js';
import { drawFlow, drawLevels, LEVEL_WORDS, unsaidOf } from './docs-flow.js';
import { layoutFlow, layoutLevels } from './docs-flow-layout.js';
import { mountGraphs } from './docs-graphs.js';
import { CAP, FILE_KINDS, hopsOf, layoutHomes, layoutNear, layoutPackage, LINK_LOOK, lookOf, readMap, ringIn, wayTo } from './docs-map-place.js';
import { copyPath, itemsFor, openMenu } from './docs-menu.js';
import { mountPanel } from './docs-panel.js';
import { mountTree, TREE_HOME } from './docs-tree.js'; // D23 (T-0404, 2026-12-31): Atlas, a tree of MD files with the picked one as a page

const POLL_MS = 60_000; // when the peek does not say how often
const READING_MS = 1000, READING_MAX = 30;
const STEP_MS = 500; // longer than a double click: nothing moves between its two clicks, and a new panel lets the second one through
const POINT_MS = 120; // the pointer rests this long on a box before its own lines come, as in docs-box.js
const KEY = 'docs-map-key';
const GONE = 'This file is no longer there', UNREAD = 'The file could not be read';
const ROWS = 8; // of the search list
const CLOSED = { address: 'Docs is at the local address of this desk.', owner: 'Docs is open to an owner of this desk only.' };
const LEFT = { notIncluded: 'not in the patterns of the home', tooBig: 'too big, not all links read', unreadable: 'could not be read', symlinkOut: 'link that leaves its home, or a hard link', backup: 'backup copy', limit: 'over the file limit',
  skippedFolders: 'folder that is never entered', notFile: 'not a plain file', rootMissing: 'home folder not found', examples: 'path with an example mark', memoryMarkOutside: 'memory mark in a home that is not memory' };
const TAIL = /^(?:(map)\/(p_[0-9a-f]{12})|(file|near)\/(f_[0-9a-f]{12})|flows(?:\/([a-z0-9]{1,20}))?|graphs(?:\/([a-z][a-z0-9-]{0,30}))?|map|atlas(?:\/[a-z0-9][a-z0-9-]{0,39})?|uml(?:\/([a-z0-9]{1,20}))?)$/;
const AT_ONCE = /^(?:map|(?:flows|uml)(?:\/.*)?)?$/; // a place that needs no map
const TALL = 880; // px of window: from here the table of the levels starts open
const W = LEVEL_WORDS;
const COPY_PROMPT = 'Copy install prompt';
const number = (n) => Number(n ?? 0).toLocaleString('en-US');

export function mountDocs({ document, root, tab, count, api, watching = () => true, storage = null, win = globalThis, box = docsBox, onAddress = null }) {
  // storage: only the key of the lines is kept there, open or folded
  const later = (f, ms) => { const t = (win?.setTimeout ?? globalThis.setTimeout)(f, ms); t?.unref?.(); return t; };
  const cancel = (t) => { if (t != null) (win?.clearTimeout ?? globalThis.clearTimeout)(t); };
  const el = (tag, cls, id, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (id) n.dataset.testid = id; if (text !== undefined) n.textContent = text; return n; };
  const button = (cls, id, text, act) => { const b = el('button', cls, id, text); b.setAttribute('type', 'button'); if (act) b.addEventListener('click', act); return b; };

  const state = { view: 'flows', pkg: null, sub: null, file: null, shown: {}, off: [], kinds: [], only: null, onlySub: null, q: '', flow: null, graph: null, leaf: null }; // leaf: the page of the Atlas tree; off, kinds: what the chips hide; only, onlySub: the one folder on show, or the one subfolder in it
  const LEVELS = ['flows', 'uml'], onLevels = () => LEVELS.includes(state.view); // flows = Agent levels, uml = the full diagram of one level
  const onMap = () => !onLevels() && !['graphs', 'atlas'].includes(state.view); // homes, package, near
  let lv = null, fresh = true; // lv = the drawing of the levels and its zoom; fresh = the view was just opened, so the path plays once
  let own = 0, chosen = false; // own > 0: the page picks the place itself; chosen: a person presses in the diagrams
  const byPage = (f) => { own++; try { return f(); } finally { own--; } };
  let tree = null; const treeFiles = () => (map ? readMap(map).files.filter((f) => map.homes[f.home].id === TREE_HOME).map((f) => fileAt(f.id)) : []);
  let graphs = null, showing = false; // Δ 2026-12-25 (T-0252): the diagrams; showing = they were asked to show, so a new draw only fits them
  let centre = null; // the file in the middle of the neighbours view; state.file is the picked one
  let mapView = 'homes'; // the view that the Map segment goes back to
  let peek = null, map = null, flows = null, err = null, at = null; // at = Map: file id -> index
  let flowsErr = null, visible = false, ui = null, drawn = null, pending = null, note = '';
  let drawnAs = null, placedAs = null, zoomKey = null, layout = null; // what the boxes on the stage were placed from, and where they stand
  let nearW = null; // the width that the neighbours view was placed for: a panel that comes over it moves no box. null = the whole stage
  let asking = null, learning = null; // the one timer of a file that is asked for again; learning: the middle file that is asked for without a panel
  let keys = false, onlyFrom = null, menuAt = null; // keys: the last thing used was the keyboard; onlyFrom: the box whose menu left one folder; menuAt: the box of the open menu
  let first = null, menu = null, passing = null, pointed = null, pointing = null; // first: the box of the first click; pointed: the box under the pointer or the focus
  let mid = null; // { id, detail } of the middle file, for the names of what it does not find; the panel may show another file
  let poll = null, quick = null, wait = null, busy = null, turn = 0, opened = null, askedAt = 0;
  let copyBack = null; // the clock that puts the words of the copy button back
  let hits = null, active = 0, listOpen = false; // hits = ids in the order of the list, null without a search

  /* ---- the model ---- */
  const col = (name) => map.fileCols.indexOf(name);
  const fileAt = (id) => { const i = id == null ? undefined : at?.get(id); return i === undefined ? null : Object.fromEntries(map.fileCols.map((c, k) => [c, map.files[i][k]])); };
  const rowOf = (id) => (id == null || !map ? undefined : readMap(map).file.get(id)); // the file with its home, its folder and its kind
  const pkgAt = (id) => map?.packages.findIndex((p) => p.id === id) ?? -1;
  const homeOf = (id) => { const i = pkgAt(id); return i < 0 ? -1 : map.packages[i].home; };
  const groupOf = (f) => map.packages[f.pkg].id;
  const under = (f, pkg, sub) => groupOf(f) === pkg && (!sub || f.path.startsWith(`${sub}/`));
  const inOnly = (f) => !state.only || under(f, state.only, state.onlySub);
  const noOnly = () => { state.only = state.onlySub = null; };
  const inSight = (f) => Boolean(f) && !state.off.includes(map.homes[f.home].id) && !state.kinds.includes(f.fkind) && inOnly(f);
  const filtered = () => Boolean(state.off.length || state.kinds.length || state.only);
  // The open folder and those round it, from the group to the inside: { id, name, sub }. The id is the one of its box.
  function wayIn(pkg, sub) {
    const p = map.packages[pkgAt(pkg)]; if (!p) return []; const steps = [{ id: pkg, name: p.path || map.homes[p.home].label, sub: null }]; if (!sub) return steps;
    const from = p.path && sub.startsWith(`${p.path}/`) ? p.path.length + 1 : 0; const parts = sub.slice(from).split('/');
    parts.forEach((name, i) => { const below = parts.slice(0, i + 1).join('/'); steps.push({ id: `${pkg}/${below}`, name, sub: sub.slice(0, from) + below }); }); return steps;
  }

  /* ---- the frame, made at the first show ---- */
  const drafts = new Map(), save = (body) => api('POST', '/api/docs/save', body); // D27 (T-0408): what is typed in a file and not saved
  globalThis.addEventListener?.('beforeunload', (ev) => { if (drafts.size) ev.preventDefault(); });
  function frame() {
    if (ui) return ui;
    const bar = el('div', 'docsbar'); const seg = el('div', 'docsseg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'View');
    const toFlows = button('', 'docs-seg-flows', W.page.view, () => { if (state.view !== 'flows') go('flows'); });
    const toMap = button('', 'docs-seg-map', W.page.map, () => { if (!onMap()) { go(mapView, { sub: state.sub }); if (state.view === 'near') known(centre); } });
    const toGraphs = button('', 'docs-seg-graphs', W.page.graphs, () => { if (state.view !== 'graphs') go('graphs'); }); toGraphs.hidden = true;
    const toAtlas = button('', 'docs-seg-atlas', 'Atlas', () => { if (state.view !== 'atlas') go('atlas'); }); toAtlas.hidden = true; seg.append(toFlows, toMap, toGraphs, toAtlas);
    const swap = button('docsswap', 'docs-diagram-toggle', '', () => go(state.view === 'uml' ? 'flows' : 'uml'));
    const crumb = el('nav', 'docscrumb', 'docs-crumb'); crumb.setAttribute('aria-label', 'Where you are');
    const chips = el('div', 'docschips'); chips.setAttribute('role', 'group'); chips.setAttribute('aria-label', 'Homes');
    const find = el('div', 'docsfind'); const search = el('input', 'docssearch', 'docs-search'); search.setAttribute('type', 'search'); search.setAttribute('placeholder', 'Search files');
    for (const [k, v] of [['aria-label', 'Search files'], ['role', 'combobox'], ['aria-expanded', 'false'], ['aria-controls', 'docsList'], ['aria-autocomplete', 'list'], ['autocomplete', 'off'], ['spellcheck', 'false']]) search.setAttribute(k, v);
    const only = el('span', 'docsonly', 'docs-only'); only.hidden = true;
    const match = el('span', 'docsmatch', 'docs-match'); const list = el('ul', 'docslist', 'docs-search-list'); list.setAttribute('id', 'docsList'); list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Files found'); list.hidden = true;
    const copyIt = button('docsswap', 'docs-copy-install', COPY_PROMPT, () => copyPrompt(copyIt)); find.append(match, search, list); bar.append(seg, crumb, only, chips, find, swap, copyIt);
    const body = el('div', 'docsbody'); const stage = el('div', 'docsstage', 'docs-stage'); const says = el('p', 'docssays'); says.hidden = true; const flow = el('div', 'docsflow'); flow.hidden = true; const levels = el('div', 'docslevels'); levels.hidden = true; const diagrams = el('div', 'docsdiagrams'); diagrams.hidden = true; body.append(stage, levels, flow, diagrams, says);
    const status = el('div', 'docsstatus', 'docs-status'); const key = el('span', 'docskey'); const files = el('span', '', 'docs-status-count'); const left = button('docslink', 'docs-status-left', '', showLeft);
    const [hops, way, lines] = ['hops', 'way', 'lines'].map((x) => el('span', '', `docs-status-${x}`)); const kinds = el('div', 'docskinds'); kinds.setAttribute('role', 'group'); kinds.setAttribute('aria-label', 'Kinds of files');
    const extra = el('span', 'docsnote'), slow = el('span', 'docsnote', 'docs-status-reading'); slow.hidden = true; for (const n of [key, files, left, slow, hops, way, lines, extra, kinds]) status.append(n, ' '); legend(key); // the spaces are for a reader of the plain text
    const live = el('div', 'docslive', 'docs-live'); live.setAttribute('aria-live', 'polite');
    root.replaceChildren(bar, body, status, live);
    const atlas = el('div', 'docstree', 'docs-tree'); atlas.hidden = true; body.append(atlas); tree = mountTree({ document, host: atlas, copy: toClipboard, save, drafts, onAddress: (name) => { state.leaf = name; address(); }, ask: (id, alive) => ask(id, () => alive() && visible && state.view === 'atlas'), names: () => api('GET', '/api/docs/names'), rename: (role, name) => api('POST', '/api/docs/names', { role, name }) });
    ui = { atlas, toAtlas, bar, toMap, toFlows, toGraphs, swap, copyIt, crumb, only, chips, find, search, match, list, body, stage, levels, flow, diagrams, says, status, key, files, left, hops, way, lines, kinds, extra, slow, live };
    ui.panel = mountPanel({ document, host: body, overlay: overlay(), onPick: goTo, onNear: near, onReload: reload, onClose: closed, copy: toClipboard, save, drafts, onSaved: (file) => { tree?.took(file); if (opened?.id === file.id) opened = { id: file.id, rev: file.rev, was: fileAt(file.id)?.rev, detail: file }; } });
    ui.zoom = attachZoom(stage, { document, win, covered, onMove: (why) => { if (why === 'pan' || why === 'zoom') still(); }, // the reader moves the picture: the step does not take it away
      takes: (ev) => ['Escape', 'n', 'N', '/', 'Backspace'].includes(ev.key) });
    graphs = mountGraphs({ document, win, host: diagrams, api, box, covered, onList: listing, onFile: (id) => source({ id }), onAway: () => shut(), onAddress: (id) => { state.graph = id; if (state.view === 'graphs') { if (chosen) address(); else byPage(address); } },
      onNote: (text) => { note = text; bars(); tell(text); }, onChange: ({ on, count: n }) => { if (state.view === 'graphs' && !on && n === 0) byPage(() => go(mapView)); else if (ui) bars(); } });
    // After the listeners of the zoom: the click that ends a drag never comes here.
    diagrams.addEventListener('click', () => { chosen = true; later(() => { chosen = false; }, 0); }, true);
    // The wheel over the graph scrolls the page of the levels while it can; at its end, and with Ctrl, it is the zoom's.
    levels.addEventListener('wheel', (ev) => { const down = ev.deltaY > 0, can = down ? levels.scrollTop + levels.clientHeight < levels.scrollHeight - 1 : ev.deltaY < 0 && levels.scrollTop > 0; if (can && !ev.ctrlKey) ev.stopPropagation(); }, true);
    for (const n of [stage, levels, flow, diagrams]) n.addEventListener('click', (ev) => { if (!ev.defaultPrevented && !(ev.detail > 1) && panelOpen() && !ev.target.closest?.('button') && !ev.target.closest?.('input') && !ev.target.closest?.('details') && !ev.target.closest?.('[data-testid="uml-box"]')) ui.panel.close(); });
    for (const type of ['pointerover', 'focusin']) stage.addEventListener(type, (ev) => point(boxOf(ev.target)));
    stage.addEventListener('focusin', (ev) => { const id = boxOf(ev.target); if (keys && id) reveal(id); });
    for (const type of ['pointerout', 'focusout']) stage.addEventListener(type, (ev) => { if (!ev.relatedTarget || !stage.contains(ev.relatedTarget)) point(null); });
    search.addEventListener('input', () => { seek(search.value); }); search.addEventListener('focus', () => { if (hits?.length && !listOpen && state.q) { list_(true); draw(); } });
    search.addEventListener('keydown', typed); find.addEventListener('focusout', (ev) => { if (!find.contains(ev.relatedTarget)) list_(false); });
    return ui;
  }
  // The rule of the desk for windows, with this page as the place that does not close the panel: a drag of the map or a chip keeps it.
  const overlay = () => { const D = win?.DeskOverlay ?? globalThis.DeskOverlay; return D ? { ...D, open: (n, o) => D.open(n, { ...o, anchor: root }) } : null; };
  const panelOpen = () => Boolean(ui && opened);
  const covered = () => { if (!panelOpen()) return 0; const p = ui.panel.el.getBoundingClientRect?.(); const s = (state.view === 'graphs' ? ui.diagrams : state.view === 'flows' ? ui.levels : ui.stage).getBoundingClientRect?.(); return p?.width > 0 && s ? Math.max(0, Math.round(s.right - p.left)) : 0; };

  const closedPage = (text) => { if (ui) { putAway(); clear(); dropLevels(); ui.zoom.destroy(); graphs.destroy(); } ui = graphs = null; showing = false; root.dataset.state = 'off'; delete root.dataset.view; const p = el('p', 'docsclosed', 'docs-closed', text); root.replaceChildren(p); };
  const say = (word, text) => { root.dataset.state = word; ui.says.hidden = !text; ui.says.textContent = text ?? ''; if (text) { clear(); ui.zoom.place(null); } };
  const clear = (keep = false) => { if (!keep) menu?.close(); drawn?.destroy?.(); drawn = drawnAs = layout = null; cancel(pointing); pointing = pointed = null; };

  /* ---- drawing ---- */
  const room = () => { const b = ui.stage.getBoundingClientRect?.() ?? {}; return { w: Math.max(320, ui.stage.clientWidth || b.width || 0), h: Math.max(240, ui.stage.clientHeight || b.height || 0) }; };
  const boxOf = (n) => n?.closest?.('[data-testid="uml-box"]')?.dataset.id ?? null;
  const focusBox = (id) => drawn?.box(id)?.querySelector('[data-testid="uml-head"]')?.focus?.({ preventScroll: true });
  // The parts are drawn again, so the focus goes to the part that took the place of the one that had it.
  const nameOf = (n) => (n?.dataset && ui.body.contains(n) ? ['testid', 'id', 'key', 'pkg', 'side', 'flow', 'role', 'variant'].map((k) => n.dataset[k] ?? '').join('|') : null);
  function draw() {
    if (!visible || !ui) return;
    bars(); ui.stage.hidden = !onMap(); ui.levels.hidden = state.view !== 'flows'; ui.flow.hidden = state.view !== 'uml'; ui.diagrams.hidden = state.view !== 'graphs'; ui.atlas.hidden = state.view !== 'atlas';
    if (state.view === 'atlas') { const files = treeFiles(); if (!files.length) return say(err && !map ? 'failed' : 'reading', err && !map ? `The files could not be read (${err}).` : 'Reading the files'); say('ready'); words(); if (!tree.show(files, state.leaf)) { note = 'What the address names is no longer there'; bars(); tell(note); } state.leaf = tree.name(); return; }
    if (state.view === 'graphs') { say('ready'); words(); if (showing) graphs.resized(); else { showing = true; graphs.show(state.graph); } return; }
    if (state.view === 'flows') return showLevels(); if (state.view === 'uml') return drawFlows();
    const why = err ?? peek?.failed; if (why && !map) return say('failed', `The files could not be read (${why}).`); // failed: the code of a scan that broke
    if (!map) return say('reading', 'Reading the files');
    if (!map.homes.length) return say('nohomes', 'No homes configured. Set docs.homes in the config of this desk.');
    const near_ = state.view === 'near'; const { w: wide, h } = room(); const w = near_ ? nearW ?? wide : wide; const detail = near_ && mid?.id === centre ? mid.detail : null;
    if (!near_ && !readMap(map).files.some((f) => inSight(f) && (state.view === 'homes' || under(f, state.pkg, state.sub)))) { say('ready', filtered() ? 'No file fits the chips' : 'No files found'); return words(); }
    say('ready'); const key = [state.view, near_ ? centre : state.pkg, near_ ? null : state.sub, w, h].join(':');
    const as = JSON.stringify([key, map.stamp, state.off, state.kinds, state.only, state.onlySub, state.shown, detail?.rev ?? null]);
    if (drawn && drawnAs === as) { drawn.update(lines(), looks()); return words(); } // the boxes stay, only the marks and the lines are new
    const seen = { ...state, file: near_ ? centre : null }; const next = near_ ? layoutNear(map, seen, { w, h, detail }) : state.view === 'package' ? layoutPackage(map, seen, { w, h }) : layoutHomes(map, seen, { w, h });
    const again = layout && zoomKey === zoomOf(key); // new data or another filter in the same view
    if (again && placedAs === key && stands(next)) { layout = next; drawn.update(lines(), looks()); } else { place(next, zoomOf(key)); if (again && picked()) reveal(picked()); }
    drawnAs = as; placedAs = key; words();
  }
  const zoomOf = (key) => key.split(':').slice(0, 3).join(':'); // without the size of the window
  const stands = (next) => next.w === layout.w && next.h === layout.h && next.boxes.length === layout.boxes.length && next.boxes.every((b, i) => { const o = layout.boxes[i]; return b.id === o.id && b.x === o.x && b.y === o.y && b.w === o.w && b.h === o.h; });
  function place(next, key) {
    const on = document.activeElement, had = ui.stage.contains(on) ? boxOf(on) : null; const host = el('div', 'docsbox'); host.style.setProperty('width', `${Math.ceil(next.w)}px`); host.style.setProperty('height', `${Math.ceil(next.h)}px`);
    for (const [k, v] of Object.entries(next.first ?? {})) host.dataset[k] = String(v); // data-fit, data-cx, data-cy: the first view
    clear(zoomKey === key && next.boxes.some((b) => b.id === menuAt)); layout = next; zoomKey = key; ui.zoom.place(host, { key }); const fit_ = [...ui.zoom.controls.children].find((b) => b.dataset.zoom === 'fit'); if (fit_) { fit_.title = 'Show the whole map'; fit_.setAttribute('aria-label', fit_.title); }
    drawn = docsBox.drawBoxes(host, lines(), { document, maxRows: Infinity, hueOf: (b) => b.hue, sigilOf: (b) => b.sigil ?? '', lookOf, ...looks(), onPick, onOpen, onMenu }); if (had) focusBox(had);
  }
  // The first box of the open folder, or the middle file: where the keyboard goes on when the box it was on is gone.
  function focusFirst() { if (!layout) return; const top = layout.frames?.[0]?.y ?? -Infinity; focusBox(state.view === 'near' ? centre : (layout.boxes.find((b) => state.view === 'homes' || b.y > top) ?? layout.boxes[0])?.id); }
  const focusOn = (id) => (id && drawn?.box(id) ? focusBox(id) : focusFirst());
  const picked = () => (fileAt(state.file) ? state.file : null);
  // The lines at rest, and those of the one box that is picked, pointed at or has the focus.
  function lines() { const id = picked() ?? pointed; return id ? { ...layout, edges: [...layout.edges, ...layout.rest.filter((e) => e.from === id || e.to === id)] } : layout; }
  const ring = (id) => hopsOf(map, state, id);
  // With nothing picked, the open search list rings what it found, or the closed folder that holds it.
  function looks() {
    const id = picked(); if (id) return { picked: id, hops: ring(id) }; const one = new Set(listOpen ? hits.map(holder).filter(Boolean) : []);
    return { picked: null, hops: one.size ? { one, two: new Set(), badges: new Map() } : null };
  }
  function holder(id) {
    if (layout.boxes.some((b) => b.id === id)) return id; const f = rowOf(id); if (!f || !inSight(f)) return null;
    return layout.boxes.filter((b) => b.type === 'folder' && under(f, b.pkg, b.sub)).sort((a, b) => (b.sub ?? '').length - (a.sub ?? '').length)[0]?.id ?? null;
  }
  function point(id) { cancel(pointing); pointing = later(() => { pointing = null; if (id === pointed || !drawn || !visible) return; pointed = id; if (!picked()) drawn.update(lines(), looks()); }, POINT_MS); }
  const put = (n, text) => { n.textContent = n.title = text; }; // the line may be cut short, the title never
  // The words of the status line on the lines, the pick and the way back.
  function words() {
    const L = onMap() ? layout : null, id = picked(), said = []; const n = (x, one, many = `${one}s`) => `${number(x)} ${x === 1 ? one : many}`;
    if (L?.view === 'homes' && L.lines.all) said.push(L.lines.drawn < L.lines.all ? `${number(L.lines.drawn)} of ${number(L.lines.all)} folder links, point at a folder to see its own` : `${number(L.lines.all)} of ${n(L.lines.all, 'folder link')}`);
    if (L?.view === 'package' && !id && L.inside > 0 && !L.edges.length) said.push(`${n(L.inside, 'link')}: click a file to see its lines`);
    if (L?.moreFolders > 0) said.push(`${number(L.moreFolders)} more ${L.moreFolders === 1 ? 'folder' : 'folders'}`); if (L?.moreFiles > 0) said.push(`${number(L.moreFiles)} more ${L.moreFiles === 1 ? 'file' : 'files'}`);
    put(ui.lines, said.join(', ')); const c = L && id ? ring(id).count : null; ui.hops.textContent = [c ? `1 hop ${number(c.one)}, 2 hops ${number(c.two)}` : '', L ? outsideOf(id ?? (L.view === 'near' ? centre : null)) : ''].filter(Boolean).join(', '); aside();
    put(ui.way, L?.view === 'near' ? `Neighbours of ${rowOf(centre).name}, Esc: back to ${wayIn(groupOf(rowOf(centre)), null)[0].name}` : '');
  }
  const refocus = (where, had) => { if (had && !document.activeElement?.closest?.('[data-testid="docs-panel"]')) [...where.querySelectorAll('button')].find((b) => nameOf(b) === had)?.focus?.({ preventScroll: true }); };
  const noLevels = () => say(flowsErr ? 'failed' : 'reading', flowsErr ? W.faults.failed.replace('{code}', flowsErr) : W.faults.reading);
  function dropLevels() { lv?.zoom?.destroy(); lv?.d.destroy(); lv = null; }
  // Agent levels. The boxes stay: another level, new data and a refresh change their words only; another width gives another form.
  function showLevels() {
    if (!flows) return noLevels(); say('ready'); words(); const flow = shownFlow(), w = Math.max(320, ui.levels.clientWidth || ui.levels.getBoundingClientRect?.().width || 0), as = JSON.stringify(layoutLevels(flows, { w })), had = nameOf(document.activeElement);
    if (lv && lv.as !== as) dropLevels();
    if (!lv) {
      const d = drawLevels(ui.levels, { document, model: flows, flow, w, tall: (win?.innerHeight ?? 0) >= TALL, onLevel: (f) => { state.flow = f; address(); fresh = true; draw(); }, onStep, onSource: source, onList: lists });
      const zoom = d.layout.mode === 'graph' ? attachZoom(d.stage, { document, win, covered, takes: (ev) => ev.key === 'Escape' }) : null; lv = { d, zoom, as, model: flows, flow, w }; stand_(); if (opened?.step) d.pick(opened.step); refocus(ui.levels, had);
    }
    if (lv.model !== flows) { lv.model = flows; lv.d.update(flows); if (opened?.step) ui.panel.list(lv.d.titleOf(opened.step), stepRows(opened.step)); refocus(ui.levels, had); }
    if (lv.w !== w) { lv.w = w; lv.d.size(w); stand_(); }
    if (fresh || lv.flow !== flow) { lv.flow = flow; lv.d.show(flow, { play: fresh }); if (fresh) tell(`${W.page.view}, ${lv.d.summary()}`); fresh = false; }
  }
  function stand_() { if (!lv.zoom) return; lv.zoom.place(lv.d.canvas, { key: 'levels' }); const b = [...lv.zoom.controls.children].find((n) => n.dataset.zoom === 'fit'); if (b) { b.title = 'Show the whole graph'; b.setAttribute('aria-label', b.title); } }
  const stepRows = (id) => lv.d.rowsOf(id).map((r) => (r.id && !fileAt(r.id) ? { ...r, id: null } : r)); // a source that is not in the map cannot be opened
  function onStep(id) { listing(lv.d.titleOf(id), stepRows(id)); opened.step = id; lv.d.pick(id); lv.zoom?.reveal(lv.d.node(id)); }
  function drawFlows() {
    if (!flows) return noLevels();
    say('ready'); words(); const flow = shownFlow(); const w = Math.max(320, ui.flow.clientWidth || ui.flow.getBoundingClientRect?.().width || 0);
    const had = nameOf(document.activeElement); clear(); const layout = layoutFlow(flows, flow, { w });
    drawn = drawFlow(ui.flow, layout, { document, model: flows, flow, inForce: flows.inForce, onLevel: (f) => { state.flow = f; address(); draw(); }, onSource: source, onList: lists }) ?? null; refocus(ui.flow, had);
  }
  const canShow = (f) => flows.levels.some((l) => l.flow === f && (state.view === 'uml' || !l.retired)); // a retired level stands in the full diagram only
  const shownFlow = () => { const has = canShow; return has(state.flow) ? state.flow : has(flows.inForce?.flow) ? flows.inForce.flow : flows.levels[0]?.flow ?? null; };
  function bars() {
    root.dataset.view = state.view; for (const [b, on] of [[ui.toMap, onMap()], [ui.toFlows, onLevels()], [ui.toGraphs, state.view === 'graphs'], [ui.toAtlas, state.view === 'atlas']]) b.setAttribute('aria-pressed', String(on));
    const g = graphs.state(); ui.toGraphs.hidden = !g.on && state.view !== 'graphs'; ui.toGraphs.textContent = g.count ? `Diagrams ${number(g.count)}` : 'Diagrams';
    ui.toAtlas.hidden = !treeFiles().length && state.view !== 'atlas'; ui.swap.hidden = !onLevels(); ui.swap.textContent = state.view === 'uml' ? W.page.simple : W.page.full;
    ui.copyIt.style.setProperty('margin-left', ui.swap.hidden ? 'auto' : '0'); // one of the two takes the free space of the row
    for (const n of [ui.crumb, ui.chips, ui.find, ui.key, ui.kinds]) n.hidden = !onMap() || !map; ui.only.hidden = !onMap() || !map || !state.only;
    if (!map) { ui.files.textContent = ''; ui.left.hidden = true; ui.extra.textContent = note; return; }
    const step = (text, to, act, now) => { const b = button('docsstep', null, text, act); b.dataset.to = to; if (now) b.setAttribute('aria-current', 'page'); return b; }; const plain = (text) => el('span', 'docsstep', null, text);
    const near_ = state.view === 'near'; const steps = [step('Docs', 'homes', () => go('homes'), state.view === 'homes')];
    if (near_ || state.view === 'package') {
      const way = wayIn(state.pkg, state.sub), home = map.homes[homeOf(state.pkg)]; if (home && way[0].name !== home.label) steps.push(plain(home.label));
      way.forEach((s, i) => steps.push(step(s.name, s.id, () => go('package', { sub: s.sub }), !near_ && i === way.length - 1))); if (near_) steps.push(plain(rowOf(centre)?.name ?? ''));
    }
    const on = ui.crumb.contains(document.activeElement); ui.crumb.replaceChildren(...steps.flatMap((s, i) => (i ? [el('span', 'docssep', null, '/'), s] : [s]))); if (on) steps.findLast((s) => s.dataset.to)?.focus?.({ preventScroll: true });
    if (!ui.only.hidden) ui.only.replaceChildren(`Only: ${wayIn(state.only, state.onlySub).at(-1)?.name ?? ''}`, ' ', button('docslink', 'docs-only-all', 'Show all', () => { noOnly(); draw(); focusOn(picked() ?? onlyFrom); }));
    const files = readMap(map).files, all = files.length; const seen = files.filter(inSight).length;
    // Delta 2026-12-25 (T-0246): a home without files takes no room here; one whose folder is missing stays in "left out"
    chips(ui.chips, 'home', map.homes.filter((h) => h.files > 0).map((h) => ({ id: h.id, on: !state.off.includes(h.id), words: [`${h.label} ${number(h.files)}`], act: () => toggle('off', h.id) })), 'docschip', 'docs-chip');
    const of = new Map(); for (const f of files) of.set(f.fkind, (of.get(f.fkind) ?? 0) + 1);
    chips(ui.kinds, 'kind', FILE_KINDS.filter((k) => of.get(k.kind)).map((k) => ({ id: k.kind, on: !state.kinds.includes(k.kind), words: [el('span', 'docskindsigil', null, k.sigil), ` ${k.kind} ${number(of.get(k.kind))}`], act: () => toggle('kinds', k.kind) })), 'docskind', 'docs-kind');
    const t = new Date(map.at); const two = (n) => String(n).padStart(2, '0');
    ui.files.textContent = `${filtered() ? `${number(seen)} of ${number(all)}` : number(all)} files, ${number(map.links.length)} links, read ${two(t.getHours())}:${two(t.getMinutes())}`;
    const out = left(); const n = out.reduce((s, r) => s + r.n, 0); ui.left.hidden = !n; ui.left.textContent = `${number(n)} left out`;
    ui.extra.textContent = [map.partial ? 'partial: a limit was reached' : '', err ? `not read again (${err})` : '', note].filter(Boolean).join(', ');
  }
  function chips(where, what, list, cls, id) {
    const had = where.contains(document.activeElement) ? document.activeElement.dataset[what] : null; const made = list.map((c) => { const b = button(cls, id, undefined, c.act); b.dataset[what] = c.id; b.setAttribute('aria-pressed', String(c.on)); b.append(...c.words); return b; });
    where.replaceChildren(...made); if (had) made.find((b) => b.dataset[what] === had)?.focus?.({ preventScroll: true });
  }
  // The key: one line for each kind of link, then how a box can look. Folded at first; the choice of the reader is kept.
  function legend(host) {
    const svg = (tag, attrs) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) if (v != null) n.setAttribute(k, String(v)); return n; };
    const kept = () => { try { return storage?.getItem(KEY) === '1'; } catch { return false; } }; const list = el('div', 'docskey-list', 'docs-key-list');
    const row = (sample, word, says) => { const n = el('div', 'docskey-row'); n.append(sample, el('span', 'docskey-word', null, word), el('span', 'docskey-says', null, says)); list.append(n); return n; };
    for (const [kind, look] of Object.entries(LINK_LOOK)) {
      const s = svg('svg', { class: 'docskey-art', width: 56, height: 14, viewBox: '0 0 56 14', 'aria-hidden': 'true' }), ink = `var(--${look.tone})`, full = look.head === 'filled';
      s.append(svg('path', { class: 'docskey-line', d: 'M2 7 L54 7', fill: 'none', stroke: ink, 'stroke-width': 1.5, 'stroke-dasharray': look.dash }), svg('path', { class: 'docskey-tip', d: `M45 3 L54 7 L45 11${full ? ' Z' : ''}`, fill: full ? ink : 'none', stroke: ink, 'stroke-width': 1.5 })); row(s, kind, look.says).dataset.kind = kind;
    }
    for (const [look, word, says] of [['picked', 'picked', 'the open file'], ['one', 'linked', 'one step from it'], ['lost', 'not found', 'no file, or more than one'], ['match', 'found', 'fits the search'], ['hidden', '[hidden]', 'may hold a secret']]) { const s = el('span', 'docskey-box'); s.dataset.look = look; row(s, word, says); }
    const b = button('docskey-btn', 'docs-key', 'Key', () => { show(list.hidden); try { storage?.setItem(KEY, list.hidden ? '0' : '1'); } catch { /* not kept */ } }); const show = (open) => { list.hidden = !open; b.setAttribute('aria-expanded', String(open)); }; show(kept()); host.append(list, b);
  }
  const left = () => map.homes.flatMap((h) => Object.entries(h.leftOut ?? {}).filter(([, n]) => n > 0).map(([why, n]) => ({ home: h.label, why: LEFT[why] ?? why, n })));
  const tell = (text) => { ui.live.textContent = text; };

  /* ---- moving about ---- */
  function go(view, { pkg = state.pkg, sub = null, redraw = true } = {}) { // without redraw the caller writes the address
    const lost = view === 'near' && !fileAt(centre); if (lost) view = 'package'; // it went while another view was on show
    if (view === 'package' && homeOf(pkg) < 0) view = 'homes'; still(); list_(false); if (learning) drop();
    const was = state.view; if (was === 'graphs' && view !== was) away(); if (was === 'atlas' && view !== was) tree.hide(); if (view === 'flows') { if (was !== view) fresh = true; if (!canSetFlow(state.flow)) state.flow = null; } // the simple graph holds no retired level: the one it shows is the one the full diagram opens
    state.view = view; if (onMap()) mapView = view; note = lost ? GONE : '';
    if (view === 'homes') { state.pkg = state.sub = null; noOnly(); } else if (onMap()) { state.pkg = pkg; state.sub = sub; }
    if (view === 'package' && state.only && !(pkg === state.only && (!state.onlySub || sub === state.onlySub || sub?.startsWith(`${state.onlySub}/`)))) noOnly(); // out of the one folder: all is on show again
    if (!onMap() || LEVELS.includes(was) || was === 'graphs' || was === 'atlas' || view === 'homes') shut();
    if (redraw) { address(); draw(); }
    if (lost) tell(note); else if (view === 'package' && map) tell(`${wayIn(pkg, sub).at(-1).name}, ${number(readMap(map).files.filter((f) => under(f, pkg, sub)).length)} files`); else if (view === 'uml') tell(W.page.full); else if (view === 'flows') { if (!flows) tell(W.page.view); } else tell(view === 'homes' ? 'All folders' : view === 'graphs' ? 'Diagrams' : `Neighbours of ${fileAt(centre)?.name ?? ''}`);
  }
  const away = () => { showing = false; graphs?.hide(); graphs?.closed(); };
  function open_(pkg, sub = null) { const home = homeOf(pkg); if (home < 0) return; shut(); allow({ home }); go('package', { pkg, sub }); }
  function onlyThis(pkg, sub, from) { shut(); allow({ home: homeOf(pkg) }); state.only = pkg; state.onlySub = sub; onlyFrom = from; go('package', { pkg, sub }); focusOn(from); }
  // What the reader asks for by name comes back into sight.
  function allow({ home, fkind = null, id = null }) { const h = map.homes[home].id; state.off = state.off.filter((x) => x !== h); if (fkind) state.kinds = state.kinds.filter((x) => x !== fkind); if (id && !inOnly(rowOf(id))) noOnly(); }
  function toggle(what, id) {
    state[what] = state[what].includes(id) ? state[what].filter((x) => x !== id) : [...state[what], id]; if (picked() && !inSight(rowOf(state.file))) shut();
    if ((state.view === 'package' && state.off.includes(map.homes[homeOf(state.pkg)]?.id)) || (state.view === 'near' && !inSight(rowOf(centre)))) return go('homes'); draw();
  }
  function near(id) {
    const f = rowOf(id); if (!f) return; still(); const w = ui.stage.hidden ? null : room().w - covered(); if (state.view === 'near' && centre === id) { if (w !== (nearW ?? room().w)) { nearW = w; draw(); } return; }
    if (opened?.id === id && opened.detail) mid = { id, detail: opened.detail }; centre = id; nearW = w; state.file = panelOpen() ? id : null; allow(f); go('near', { pkg: groupOf(f), sub: state.pkg === groupOf(f) && under(f, state.pkg, state.sub) ? state.sub : null }); if (!panelOpen()) focusBox(id);
    if (panelOpen() && opened.id !== id) read(id); else known(id);
  }
  // Without the panel nobody asks for the file; its missing links have their names in it.
  function known(id) { if (!fileAt(id) || opened?.busy || (opened?.id === id && !opened.detail) || learning?.id === id) return; if (mid?.id !== id || mid.detail.rev !== fileAt(id).rev) learn(id); }
  async function learn(id) {
    drop(); const mine = learning = { id };
    try { const detail = await ask(id, () => learning === mine && centre === id && visible && state.view === 'near'); if (detail) { mid = { id, detail }; draw(); } }
    catch (e) { if (e?.slow && learning === mine) slowly(UNREAD, () => known(centre)); /* else the box says how many, without a name */ }
    finally { if (learning === mine) learning = null; }
  }

  /* ---- the gestures ---- */
  // A click with detail over 1 is the second one of a double click: it does nothing, wherever it falls. detail 0 is Enter.
  function onPick(id, _row, ev) {
    const n = ev?.detail ?? 1; if (n > 1) return; first = id; const b = layout.boxes.find((x) => x.id === id);
    if (b.type === 'folder') { open_(b.pkg, b.sub ?? null); if (n === 0) focusFirst(); }
    else if (b.type === 'more') { const was = new Set(layout.boxes.map((x) => x.id)); state.shown = { ...state.shown, [b.key]: (state.shown[b.key] ?? CAP) + CAP }; draw(); if (n === 0) focusOn(layout?.boxes.find((x) => x.type === 'file' && !was.has(x.id))?.id); }
    else if (n === 0 && panelOpen() && state.file === id) text(id); else { focusBox(id); pick(b.type === 'lost' ? centre : id, { now: n === 0 }); } // a click on a row leaves the focus on the box: Enter, N and the menu key go on from it
  }
  function onOpen(id, row) { if (id === first && fileAt(id)) text(id, row == null ? null : Number(row)); }
  function text(id, head = null) { pick(id, { stay: true, tab: 'text', head }); }
  // At once: the pick, its rings and lines, and the panel. After the step the neighbours come into view; now = without the step, stay = not at all.
  function pick(id, { now = false, stay = false, tab = null, head = null } = {}) {
    if (!fileAt(id)) return; still(); const had = panelOpen(); state.file = id; note = ''; address(); read(id, { tab, head }); draw(); if (stay) return;
    if (now) return gather(id); if (!had) through(); soon(id);
  }
  const still = () => { cancel(wait); wait = null; };
  function soon(id) { still(); wait = later(() => { wait = null; gather(id); }, STEP_MS); }
  // The panel that this click opened may lie over the box: until the step is over a click goes through it to the box (docs.css).
  function through() { cancel(passing); ui.panel.el.dataset.through = 'true'; passing = later(solid, STEP_MS); }
  function solid() { cancel(passing); passing = null; if (ui) delete ui.panel.el.dataset.through; }
  // All neighbours stand whole in the part of the stage that no panel hides, or in a closed folder: the picture stays. Else the file goes to the middle.
  function gather(id) {
    if (!visible || state.file !== id || !drawn || !['package', 'near'].includes(state.view)) return; reveal(id);
    const closed_ = new Set(layout.boxes.filter((b) => b.type === 'folder').map((b) => b.id)); if (ringIn(layout, [...ring(id).one].filter((x) => !closed_.has(x)), inView())) return;
    if (state.view === 'package' || id === centre || others(id)) byPage(() => near(id)); // the page goes on by itself: the pick has its own place in the history
  }
  // A neighbour that is linked with the middle file alone has nothing more to show.
  const others = (id) => { const f = rowOf(id), v = readMap(map); return [...f.to.map((l) => v.files[l.to]), ...f.by.map((l) => v.files[l.from])].some((o) => o.id !== centre && o.id !== id && inSight(o)); };
  // The free part of the stage in the px of the drawing. The style says where the picture will stand, also while it is still on its way there.
  function inView() {
    const m = /translate\((-?[\d.]+)px, (-?[\d.]+)px\) scale\(([\d.]+)\)/.exec(ui.stage.querySelector('.brzbox')?.style.getPropertyValue('transform') ?? ''); const [x, y, k] = m ? m.slice(1).map(Number) : [0, 0, 1];
    const { w, h } = room(); return { x: (-x - 1) / k, y: (-y - 1) / k, w: (w - covered() + 2) / k, h: (h + 2) / k };
  }
  const reveal = (id) => { const b = drawn?.box(id); if (b) ui.zoom.reveal(b); return Boolean(b); };
  // From the panel, the search list, the address: the way to a file, wherever it is, and then the same step as after a click.
  function goTo(id) {
    if (!onMap()) return source({ id }); // read beside the diagram
    if (!fileAt(id)) return; if (state.view === 'near') { if (drawn?.box(id)) return pick(id); state.file = id; read(id); return near(id); }
    lead(id, id); read(id); draw(); reveal(id); soon(id);
  }
  // The folder in which the file has a box, open. A filter that hides the file goes.
  function lead(id, file) { const to = wayTo(map, state, id); Object.assign(state, { shown: to.shown, off: to.off, kinds: to.kinds, only: to.only, onlySub: to.only ? to.onlySub ?? null : null }); go('package', { pkg: to.pkg, sub: to.sub ?? null, redraw: false }); state.file = file; address(); }
  function back() {
    if (state.view === 'near') { const id = centre, open = panelOpen(); lead(id, open ? id : null); if (open && opened.id !== id) read(id); draw(); reveal(id); if (!open) focusBox(id); return true; }
    if (state.view !== 'package') return false; const way = wayIn(state.pkg, state.sub), from = way.at(-1).id; shut(); if (way.length > 1) go('package', { sub: way.at(-2).sub }); else go('homes'); focusBox(from); return true;
  }
  function onMenu(id, x, y) {
    const b = layout.boxes.find((n) => n.id === id), f = rowOf(id); still(); const [pkg, sub] = f ? [groupOf(f), under(f, state.pkg, state.sub) ? state.sub : null] : [b.pkg, b.sub ?? null];
    const copied = (said) => { note = said; if (visible && ui) { bars(); tell(said); } };
    const back = drawn.box(id)?.querySelector('[data-testid="uml-head"]'); const mine = openMenu({ document, host: ui.body, at: { x, y }, overlay: win?.DeskOverlay ?? globalThis.DeskOverlay, back, onClose: () => { if (menu === mine) menu = menuAt = null; if (!ui?.stage.contains(back)) focusBox(id); }, // drawn again under the menu
      items: itemsFor(b.type, { open: () => (f ? text(id) : open_(pkg, sub)), copy: () => copyPath(win?.navigator?.clipboard, f.path).then(copied), only: () => onlyThis(pkg, sub, id) }) }); menu = mine; menuAt = mine ? id : null;
  }

  // The File tab copies the text: the clipboard when the page has it, else the old way (plain http has no clipboard, as chat.js does).
  async function toClipboard(text) {
    try { await win.navigator.clipboard.writeText(text); return true; } catch { /* plain http: the old way below */ }
    const t = document.createElement('textarea'); t.value = text; t.setAttribute('aria-hidden', 'true'); t.style.setProperty('position', 'fixed'); t.style.setProperty('left', '-9999px'); document.body.append(t); t.select?.();
    let done = false; try { done = document.execCommand('copy') === true; } catch { /* the button says so */ }
    t.remove(); return done;
  }
  // 2027-01-01 (T-0425): the install prompt for somebody else. One text: the file at the root of the repo, by the route that the Connectors page asks too.
  async function copyPrompt(b) {
    let done = false; try { const { text } = await api('GET', '/api/connectors/prompt'); done = typeof text === 'string' && text !== '' && await toClipboard(text); } catch { /* the button says so */ }
    b.textContent = done ? 'Copied' : 'Not copied'; if (ui) tell(done ? 'Install prompt copied' : 'The install prompt was not copied'); cancel(copyBack); copyBack = later(() => { b.textContent = COPY_PROMPT; }, 2000);
  }
  /* ---- the panel ---- */
  function onPanel(file, detail, how) { ui.panel.open(file, detail, map, how); aside(); }
  // "Only this folder": the panel counts all relations of its file, so it says how many of them the map leaves out. They are counted as its tab does: files out and files in.
  function outsideOf(id) { const f = onMap() && state.only ? rowOf(id) : null; if (!f) return ''; const v = readMap(map), away = (list, end) => new Set(list.map((l) => l[end]).filter((i) => !inOnly(v.files[i]))).size; const n = away(f.to, 'to') + away(f.by, 'from'); return n ? `${number(n)} outside this folder` : ''; }
  function aside() {
    for (const n of ui.panel.el.querySelectorAll('[data-testid="docs-panel-outside"]')) n.remove(); const text = opened?.id ? outsideOf(opened.id) : ''; if (!text) return;
    [...ui.panel.el.querySelectorAll('[data-testid="docs-panel-pane"]')].find((n) => n.dataset.pane === 'links')?.prepend(el('p', 'docs-panel-facts', 'docs-panel-outside', text));
  }
  async function read(id, how) {
    const file = fileAt(id); if (!file) return; if (opened?.id === id && (opened.detail || opened.busy) && !opened.old) return onPanel(file, opened.detail, how);
    drop(); const mine = ++turn; opened = { id, rev: file.rev, detail: null, busy: true }; onPanel(file, null, how); const alive = () => mine === turn && visible;
    try { const got = await ask(id, alive); if (!got) return; opened = { id, rev: got.rev, detail: got }; if (centre === id) mid = { id, detail: got }; onPanel(file, got); if (state.view === 'near' && centre === id) draw(); }
    catch (e) { if (!alive()) return; opened.busy = false; if (e?.code === 'not_found') ui.panel.gone(); else onPanel(file, { error: e?.code ?? 'failed' }); if (e?.slow) return slowly(UNREAD, () => read(id)); }
    if (state.view === 'near' && centre !== id) known(centre); // its own question gave way to this one
  }
  // One file. While the server still reads the files it is asked again each second, READING_MAX times in all; null = nobody waits for it any more.
  async function ask(id, alive) {
    for (let n = 1; ; n++) {
      const got = await api('GET', `/api/docs/file?id=${id}`); if (!alive()) return null; if (!got?.reading) { slowly(''); return got; }
      if (got.failed || n >= READING_MAX) throw { code: got.failed ?? 'reading', slow: true }; slowly('Still reading the files');
      await new Promise((go_) => { cancel(asking); asking = later(go_, READING_MS); }); if (!alive()) return null;
    }
  }
  function drop() { cancel(asking); asking = learning = null; slowly(''); }
  function slowly(text, again = null) { if (!ui) return; ui.slow.replaceChildren(...(text ? [text] : []), ...(again ? [' ', button('docslink', 'docs-status-again', 'Try again', again)] : [])); ui.slow.hidden = !text; if (text) tell(text); }
  const reload = (id) => { if (opened) opened.old = true; return read(id); };
  // By Esc, the button or the background: nothing is picked any more. The page itself closes it through shut(), which says so before.
  function closed() {
    if (!opened) return; turn++; still(); solid(); drop(); const was = opened; opened = null; if (was.id) { state.file = null; address(); } if (state.view === 'graphs') return graphs.closed(); if (state.view === 'uml') return;
    if (state.view === 'flows') { lv?.d.pick(null); const on = document.activeElement; if (was.step && (!on || on === document.body)) lv?.d.node(was.step)?.focus({ preventScroll: true }); return; } if (state.view === 'near') nearW = null; draw(); if (state.view === 'near') known(centre);
    const on = document.activeElement; if (was.id && (!on || on === document.body)) focusBox(was.id);
  }
  function putAway() { const was = opened; opened = null; lv?.d.pick(null); turn++; still(); solid(); drop(); menu?.close(); if (was) { nearW = null; ui.panel.close(); } }
  function shut() { state.file = null; if (ui) putAway(); }
  function listing(title, rows) { turn++; still(); solid(); drop(); state.file = null; opened = { id: null }; ui.panel.list(title, rows); if (onMap()) draw(); }
  function showLeft() { listing('Left out', left().map((r) => `${r.home}: ${number(r.n)} ${r.why}`)); }

  /* ---- reading ---- */
  const stop = () => { cancel(poll); poll = null; still(); };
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
  function wipe() { map = flows = at = mid = centre = state.graph = null; hits = null; state.file = state.pkg = state.sub = null; noOnly(); mapView = 'homes'; state.view = 'flows'; state.flow = null; fresh = true; closedPage(CLOSED[peek?.why] ?? 'Docs is off on this desk.'); }
  async function flowsIn() { try { const f = await api('GET', '/api/docs/flows'); if (f?.failed) throw { code: f.failed }; flowsErr = null; const same = JSON.stringify({ ...f, at: 0 }) === JSON.stringify({ ...flows, at: 0 }); if (f?.levels && !same) { flows = f; if (visible && ui) { if (onLevels()) draw(); else bars(); } } } catch (e) { flowsErr = String(e?.code ?? 'failed'); if (!flows && visible && ui && onLevels()) draw(); } }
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
    const lost = state.view === 'near' && !at.has(centre); if (state.only && !readMap(m).files.some(inOnly)) noOnly(); if (state.sub && !readMap(m).files.some((f) => under(f, state.pkg, state.sub))) state.sub = null;
    if (lost) { note = GONE; if (state.file === centre) state.file = null; state.view = mapView = homeOf(state.pkg) < 0 ? 'homes' : 'package'; }
    if (state.view === 'atlas' && !treeFiles().length) { tree.hide(); state.view = mapView = 'homes'; note = GONE; }
    if (state.view === 'package' && homeOf(state.pkg) < 0) { state.view = mapView = 'homes'; state.pkg = state.sub = null; }
    if (state.q) hits = found(state.q); if (listOpen) list_(true); const tail = pending; pending = null;
    if (tail !== null) byPage(() => apply(tail)); else { if (lost) byPage(address); draw(); if (state.view === 'near') known(centre); } matchLine(); if (lost && tail === null) tell(GONE);
    if (opened?.id) { const now = fileAt(opened.id); if (!now) ui.panel.gone(); else if (opened.busy) opened.rev = now.rev; else if (now.rev !== opened.rev && now.rev !== opened.was) { opened.old = true; ui.panel.changed(); } }
  }

  /* ---- the search ---- */
  // Every word stands somewhere in the name, the path or the purpose; a number is a whole start: 7 finds 7 and 70, not 17.
  const holds = (text, w) => { for (let i = text.indexOf(w); i >= 0; i = text.indexOf(w, i + 1)) if (!/\d/.test(w[0]) || !/\d/.test(text[i - 1] ?? '')) return true; return false; };
  const found = (q) => { const words = q.toLowerCase().split(/\s+/).filter(Boolean); if (!words.length) return null; const [n, p, u] = ['name', 'path', 'purpose'].map(col);
    const rank = (f) => { const name = String(f[n]).toLowerCase(); return words.every((w) => holds(name, w)) ? 0 : 1; };
    return map.files.filter((f) => { const all = `${f[n]}\n${f[p]}\n${f[u] ?? ''}`.toLowerCase(); return words.every((w) => holds(all, w)); }).map((f, i) => [rank(f), i, f[0]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]); };
  function seek(q) { if (!map) return; still(); state.q = q; hits = found(q); active = 0; list_(true); matchLine(); draw(); }
  function matchLine() { const text = hits ? `${number(hits.length)} of ${number(map.files.length)}` : ''; if (ui.match.textContent !== text) { ui.match.textContent = text; if (text) tell(`${text} match`); } }
  function list_(open) {
    if (!ui) return; const was = listOpen; listOpen = open && Boolean(hits?.length); ui.list.hidden = !listOpen; ui.search.setAttribute('aria-expanded', String(listOpen)); if (!listOpen) { ui.list.replaceChildren(); ui.search.removeAttribute('aria-activedescendant'); if (was && drawn && !picked()) drawn.update(null, looks()); return; }
    const rows = hits.slice(0, ROWS).map((id, i) => { const f = fileAt(id); const li = el('li', '', 'docs-search-row'); li.dataset.id = id; li.setAttribute('role', 'option'); li.setAttribute('id', `docsHit${i}`); li.append(el('span', 'docshit', null, f.name), el('span', 'docswhere', null, `${map.homes[map.packages[f.pkg].home].label}, ${f.path}`));
      li.addEventListener('mousedown', (ev) => ev.preventDefault()); li.addEventListener('click', () => take(i)); return li; });
    if (hits.length > ROWS) { const more = el('li', 'docsmore', null, `${number(hits.length - ROWS)} more`); more.setAttribute('role', 'presentation'); rows.push(more); } ui.list.replaceChildren(...rows); light();
  }
  function light() { [...ui.list.querySelectorAll('[data-testid="docs-search-row"]')].forEach((li, i) => li.setAttribute('aria-selected', String(i === active))); ui.search.setAttribute('aria-activedescendant', `docsHit${active}`); }
  function take(i) { const id = hits?.[i]; if (!id) return; list_(false); if (state.view === 'near') { state.view = mapView = 'package'; } goTo(id); focusBox(id); }
  function typed(ev) {
    const n = Math.min(ROWS, hits?.length ?? 0);
    if (ev.key === 'Escape') { if (listOpen) { ev.preventDefault(); ev.stopPropagation(); list_(false); } return; }
    if (ev.key === 'Tab') { list_(false); return; } if (ev.isComposing) return;
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { if (!n) return; ev.preventDefault(); if (!listOpen) list_(true); else { active = (active + (ev.key === 'ArrowDown' ? 1 : n - 1)) % n; light(); } }
    else if (ev.key === 'Enter' && listOpen) { ev.preventDefault(); take(active); }
  }

  /* ---- keys of the page ---- */
  document.addEventListener?.('keydown', () => { keys = true; }, true); document.addEventListener?.('pointerdown', () => { keys = false; }, true); // of the document: Tab comes in from outside
  // overlay.js hears Esc first and closes the panel; what is left is the neighbours view, then the open subfolder and its group.
  document.addEventListener?.('keydown', (ev) => {
    if (!visible || !ui || ev.defaultPrevented || ev.ctrlKey || ev.metaKey || ev.altKey) return; const t = ev.target; const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(String(t?.tagName).toUpperCase());
    if (t && t !== document && t !== document.body && !root.contains(t)) return;
    if (ev.key === 'Escape') { if (panelOpen()) { ev.preventDefault?.(); ui.panel.close(); } else if (onMap() && back()) ev.preventDefault?.(); return; } if (typing) return;
    if (ev.key === '/' && map && onMap()) { ev.preventDefault?.(); ui.search.focus(); ui.search.select?.(); }
    else if (ev.key === 'Backspace' && onMap()) { if (back()) ev.preventDefault?.(); }
    else if ((ev.key === 'n' || ev.key === 'N') && map && onMap()) { const id = (ui.stage.contains(t) && boxOf(t)) || state.file; if (fileAt(id)) { ev.preventDefault?.(); near(id); } }
  });
  const regain = () => { if (visible && watching() && Date.now() - askedAt >= POLL_MS) look().then(arm); };
  document.addEventListener?.('visibilitychange', regain); win?.addEventListener?.('focus', regain);
  let sized = null; const fit = () => { const y = Math.round(root.getBoundingClientRect?.().top ?? 0); if (y > 0) root.style.setProperty('--docs-top', `${y}px`); };
  win?.addEventListener?.('resize', () => { if (!visible) return; cancel(sized); sized = later(() => { sized = null; if (visible) { fit(); if (state.view === 'near' && panelOpen()) nearW = room().w - covered(); draw(); } }, 80); });

  /* ---- the flows ---- */
  function source(src) { const id = src?.id; if (!fileAt(id)) { note = `${src?.name ?? 'The source'} is not in the map`; bars(); tell(note); return; } state.file = id; read(id); }
  const levelName = (f) => flows.levels.find((l) => l.flow === f)?.label ?? f; const sourceName = (key) => flows.sources.find((x) => x.key === key)?.name ?? key;
  const FINDING = {
    'in-force-text': (f) => `${sourceName(f.where?.key)} line ${f.where?.line}: names ${levelName(f.says)} in force, the word file says ${f.wordFile ? levelName(f.wordFile) : 'no level'}${f.dated ? ' (from dated history lines)' : ''}`,
    'desk-table': (f) => `${levelName(f.flow)}, ${[f.role, f.variant].filter(Boolean).join(' ')}: the skill says ${f.skill ?? 'nothing'}, the table of this desk ${f.desk ?? 'nothing'}`,
    order: (f) => `${f.role} needs ${f.needs}: ${f.edgeTable}`,
  };
  function lists(what) { if (what === 'findings') listing('Differences', flows.findings.filter((f) => state.view === 'uml' || f.kind === 'in-force-text').map((f) => FINDING[f.kind]?.(f) ?? f.kind)); else if (what === 'unsaid') listing(W.sources.missingTitle, unsaidOf(flows).map((u) => u.text)); else if (what === 'notDrawn') listing('Not drawn', flows.notDrawn); else if (what === 'notCompared') listing('Not compared', flows.notCompared); }

  /* ---- the address: ids only ---- */
  const tailOf = () => (state.view === 'atlas' ? `atlas${state.leaf ? `/${state.leaf}` : ''}` : onLevels() ? `${state.view}${state.flow && (!flows || canShow(state.flow)) ? `/${state.flow}` : ''}` : state.view === 'graphs' ? `graphs${state.graph ? `/${state.graph}` : ''}` : state.view === 'near' ? `near/${centre}` : state.view === 'package' ? (state.file ? `file/${state.file}` : `map/${state.pkg}`) : 'map');
  const setHash = (h) => { const L = win?.location; if (!L || (L.hash ?? '') === h) return; try { win.history.replaceState(null, '', h || L.pathname + L.search); } catch { /* the address is no part of the page */ } };
  function address() { if (!visible) return; const t = tailOf(); if (onAddress) onAddress(t, { replace: own > 0 }); else setHash(`#docs=${t}`); }
  // true, or false when the place is not there: then the Map stands there and says so.
  function apply(tail) {
    const m = TAIL.exec(tail), [word] = tail.split('/'); shut(); note = '';
    if (!tail || (m && LEVELS.includes(word))) { const f = m?.[5] ?? m?.[7]; state.flow = isFlow(f) ? f : null; go(state.flow && !canSetFlow(f) ? 'uml' : word || 'flows'); return true; } // a kept address of a retired level: its full diagram
    if (tail === 'map') { go('homes'); return true; }
    if (m && word === 'atlas' && treeFiles().length) { state.leaf = tail.split('/')[1] ?? null; go('atlas'); return true; }
    const g = graphs.state(); if (m && word === 'graphs' && (g.on || g.count === null)) { state.graph = m[6] ?? null; if (state.view === 'graphs') away(); go('graphs'); return true; } // null: not known yet, the view says what it finds
    if (m?.[1] && homeOf(m[2]) >= 0) { open_(m[2]); return true; }
    if (m?.[3] === 'file' && fileAt(m[4])) { if (!onMap() || state.view === 'near') { if (state.view === 'graphs') away(); state.view = mapView = 'package'; } goTo(m[4]); return true; } if (m?.[3] === 'near' && fileAt(m[4])) { near(m[4]); return true; }
    go('homes'); note = 'What the address names is no longer there'; bars(); tell(note); return false;
  }
  // A place on the map waits for the map; the page says so, and not the levels.
  function waitFor(tail) { pending = tail; if (state.view === 'graphs') away(); shut(); state.view = mapView = 'homes'; draw(); }

  return {
    async prime() { let p = null; try { p = await api('GET', '/api/docs?peek=1'); } catch { /* hidden */ } const on = taking(p); if (!on && visible) wipe(); else if (on && visible && !ui) await enter(); if (waits()) hurry(); },
    show() { if (visible) return busy ?? Promise.resolve(); visible = true; return enter(); },
    hide() { visible = false; tree?.hide(); stop(); cancel(pointing); if (ui) { list_(false); putAway(); away(); } fresh = true; },
    // true = there is something to show: the page, or the one line of the public address
    away: () => peek?.why === 'address', // T-0326: no tab here, but the page says where Docs is
    open(tail = '') { if (peek?.on !== true) return peek?.why === 'address'; if (visible && ui && (map || AT_ONCE.test(tail))) { pending = null; return byPage(() => apply(tail)); } if (visible && ui) waitFor(tail); else pending = tail; return true; },
    shown(view) { if (onAddress) return; const mine = /^#docs(?:=|$)/.test(win?.location?.hash ?? ''); if (view === 'docs') { if (!mine) setHash('#docs'); } else if (mine) setHash(''); },
  };
  async function enter() {
    if (peek?.on !== true) { closedPage(CLOSED[peek?.why] ?? 'Docs is off on this desk.'); return; }
    frame(); fit(); const tail = pending; if (tail !== null && AT_ONCE.test(tail)) { pending = null; byPage(() => apply(tail)); } else if (tail !== null) waitFor(tail); else { draw(); if (onLevels()) byPage(address); }
    await load(); if (map && pending === null) byPage(address); if (state.file && !panelOpen()) read(state.file); else if (map && state.view === 'near') known(centre); if (waits()) hurry(); arm();
  }
}

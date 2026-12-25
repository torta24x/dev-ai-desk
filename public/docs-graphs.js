// Δ 2026-12-25 (T-0252): the Diagrams page of the Docs tab: a list on the left, one diagram on the stage: the way from prompt to handoff, the loops, the harness.
// Owner 12-25 "and more such loop , harness ... need to bvisble there". It draws no box itself: `box` is docs-box.js, handed in by docs.js.
//   mountGraphs({ document, win, host, api, box, layout, covered, onList, onFile, onAddress, onAway, onNote, onChange })
//     -> { show(id or null), hide(), poll(), closed(), resized(), state(), destroy() }
// onList(title, rows) fills the panel of the page; onFile(id) opens a file in place; onAway() = another diagram comes, so that panel goes; closed() = that panel was closed.
// A job that runs and does nothing must be seen at once: a box with such a mark, also in a row that is cut, gets data-check.
// All text goes in as text.
import { attachZoom } from './branch-zoom.js';
import { layoutGraph } from './docs-graphs-layout.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const READING_MS = 1000, READING_MAX = 30;
const CHECK = new Set(['gone', 'unproven', 'unread', 'trouble', 'late', 'nocron', 'notwired']); // as counted by src/docs-graphs.mjs
const checks = (x) => CHECK.has(x.mark?.code) || x.mark?.due === true; // due: no log where one is expected
const STILL = new Set(['off', 'planned', 'elsewhere', 'session']); // nothing of these runs by itself here
const LOST = 'What the address names is no longer there', LAST = 'time of its log, not a proof of success';
const same = (a, b) => JSON.stringify({ ...a, at: 0 }) === JSON.stringify({ ...b, at: 0 });
const sigil = (b) => { const w = b.title.split(/[^\p{L}\p{N}]+/u).filter(Boolean); return (w.length > 1 ? w[0][0] + w[1][0] : (w[0] ?? '').slice(0, 2)).toUpperCase(); };

export function mountGraphs({ document, win = globalThis, host, api, box, layout = layoutGraph, covered = () => 0, onList = () => {}, onFile = () => {}, onAddress = () => {}, onAway = () => {}, onNote = () => {}, onChange = () => {} }) {
  const later = (f, ms) => { const t = (win?.setTimeout ?? globalThis.setTimeout)(f, ms); t?.unref?.(); return t; };
  const cancel = (t) => { if (t != null) (win?.clearTimeout ?? globalThis.clearTimeout)(t); };
  const el = (tag, id, text) => { const n = document.createElement(tag); n.className = id; n.dataset.testid = id; if (text !== undefined) n.textContent = text; return n; };

  let list = null, on = false, id = null, graph = null; // graph = what stands on the stage
  let visible = false, turn = 0, retry = null, tries = 0; // turn: an answer to an older question is dropped
  let seenAt = null, behind = null, missed = null; // the time of the last good scan; a code: the desk could not scan again; the page could not ask again
  let quiet = false, pressing = false; // the focus moves by a redraw or under the pointer: the picture stays
  let canvas = null, drawn = null, placed = null, picked = null, width = 0, ui = null;

  function frame() {
    if (ui) return;
    const nav = el('nav', 'graphs-list'); nav.setAttribute('aria-label', 'Diagrams'); const notes = el('p', 'graphs-notes'); notes.hidden = true;
    const stage = el('div', 'graphs-stage'); const says = el('p', 'graphs-says'); says.setAttribute('role', 'status'); says.hidden = true;
    const main = el('div', 'graphs-main'); main.append(notes, stage, says); host.classList.add('graphs'); host.replaceChildren(nav, main);
    ui = { nav, notes, stage, says, zoom: attachZoom(stage, { document, win, covered, takes: (ev) => ['Escape', 'n', 'N', '/', 'Backspace'].includes(ev.key) }) };
    for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'click']) stage.addEventListener(type, () => { pressing = type === 'pointerdown'; }, true);
    stage.addEventListener('focusin', (ev) => { if (!quiet && !pressing) bring(ev.target.closest('[data-testid="uml-box"]')); });
    if (list) items(); // a poll while hidden has read it before there was a place for it
  }

  /* ---- the list and the lines round the stage ---- */
  function items() {
    const had = ui.nav.contains(document.activeElement) ? document.activeElement.dataset.id : null;
    const buttons = (list ?? []).map((g) => {
      const b = el('button', 'graphs-item'); b.setAttribute('type', 'button'); b.dataset.id = g.id; const name = el('span', 'graphs-name', g.title); name.title = g.title; b.append(name);
      if (!g.failed) b.append(' ', el('span', 'graphs-count', String(g.boxes)));
      if (g.failed) b.append(' ', el('span', 'graphs-failed', 'could not be read')); else if (g.marks + late() > 0) b.append(' ', el('span', 'graphs-check', `${g.marks + late()} to check`));
      b.addEventListener('click', () => { choose(g.id); }); return b;
    });
    ui.nav.replaceChildren(...buttons); press(); if (had) buttons.find((b) => b.dataset.id === had)?.focus({ preventScroll: true });
  }
  const press = () => { for (const b of ui.nav.children) b.setAttribute('aria-pressed', String(b.dataset.id === id)); };
  const stale = () => missed ?? behind, late = () => (stale() ? 1 : 0); // what stands here can be old: that is one more to check
  function checked() { const d = new Date(seenAt), clock = [d.getHours(), d.getMinutes()].map((n) => String(n).padStart(2, '0')).join(':'); return `checked ${d.toDateString() === new Date().toDateString() ? '' : `${d.getDate()} ${MONTHS[d.getMonth()]} `}${clock}`; }
  const noteOf = (t, look) => { const n = el('span', 'graphs-note', t); n.title = t; if (look) n.dataset.check = '1'; return n; };
  function notes() {
    const all = graph?.notes ?? [], isLost = (t) => t.startsWith('not found: '), lost = all.filter(isLost), plain = all.filter((t) => !isLost(t)); // a step that is gone comes first: src/docs-graphs.mjs counts it
    const parts = [...(seenAt ? [el('span', 'graphs-checked', checked())] : []), ...(stale() ? [el('span', 'graphs-stale', `not read again (${stale()})`)] : []), ...lost.map((t) => noteOf(t, true)), ...plain.map((t) => noteOf(t, false))];
    ui.notes.replaceChildren(...parts); ui.notes.hidden = !parts.length;
  }
  function say(text) { ui.says.textContent = text; ui.says.hidden = !text; if (text) { clear(); notes(); } }
  function clear() { drawn?.destroy(); drawn = canvas = placed = graph = picked = null; ui.zoom.place(null); }

  /* ---- the drawing ---- */
  const room = () => Math.max(320, ui.stage.clientWidth || ui.stage.getBoundingClientRect().width || 0);
  function options() {
    const at = new Map(); graph.place?.forEach((band, b, all) => band.forEach((stack, c) => stack.forEach((x) => at.set(x, all.length > 1 ? b : c)))); // one colour for a band, or for a column where there is one band
    return { document, maxRows: placed.maxRows ?? 5, // the layout counted the heights with it
      toneOf: (b) => (at.get(b.id) ?? 7) % 8, sigilOf: sigil, picked, dim: null, onPick: pick, onMenu: (x) => pick(x), onOpen: (x) => { const f = boxAt(x)?.file?.id; if (f) onFile(f); } };
  }
  const boxAt = (x) => graph?.boxes.find((b) => b.id === x) ?? null;
  const bring = (n) => { if (n && canvas) ui.zoom.reveal(n); };
  const still = (act) => { const was = quiet; quiet = true; try { act(); } finally { quiet = was; } };
  // Same key: the reader's place stays, inside the space that is free now.
  function stand() { ui.zoom.place(canvas, { key: graph.id }); const fit = [...ui.zoom.controls.children].find((b) => b.dataset.zoom === 'fit'); if (fit) { fit.title = 'Show the whole diagram'; fit.setAttribute('aria-label', fit.title); } }
  const headOf = (x) => { const n = drawn?.box(x); return n?.querySelector('.uml-head') ?? n ?? null; };
  function draw(next) {
    const fresh = !drawn || graph?.id !== next.id; let to;
    try { width = room(); to = layout(next, { w: width, BOX: box.BOX, heightOf: box.heightOf, rowY: box.rowY }); } catch { return say('This diagram could not be read (layout)'); }
    if (fresh) clear(); graph = next; placed = to; if (!boxAt(picked)) picked = null; say('');
    const had = canvas?.contains(document.activeElement) ? document.activeElement.closest('[data-testid="uml-box"]')?.dataset.id : null;
    if (fresh) { canvas = el('div', 'graphs-canvas'); canvas.dataset.top = '1'; canvas.dataset.wheel = 'pan'; }
    const size = [placed.w, placed.h].map((n) => `${Math.ceil(n)}px`).join(' '), grown = canvas.dataset.size !== size;
    if (grown) { canvas.dataset.size = size; const [w, h] = size.split(' '); canvas.style.setProperty('width', w); canvas.style.setProperty('height', h); }
    if (fresh) drawn = box.drawBoxes(canvas, placed, options()); else still(() => drawn.update(placed, options()));
    if (grown) stand();
    for (const h of canvas.querySelectorAll('[data-testid="graphs-head"]')) h.remove();
    for (const h of placed.heads ?? []) { const n = el('div', 'graphs-head', h.text); n.title = h.text; for (const [k, v] of [['left', h.x], ['top', h.y], ['width', h.w]]) if (Number.isFinite(v)) n.style.setProperty(k, `${v}px`); canvas.append(n); }
    dress(); notes(); if (had && !canvas.contains(document.activeElement)) still(() => headOf(had)?.focus({ preventScroll: true }));
  }
  // What the drawer does not know: which boxes need a look, and which lines run by themselves. Each update makes the lines new.
  function dress() {
    for (const b of graph.boxes) { const n = drawn.box(b.id)?.closest('[data-testid="uml-box"]'); if (!n) continue; if ([b, ...b.rows].some(checks)) n.dataset.check = '1'; else delete n.dataset.check; }
    const runs = graph.kind === 'process' || graph.kind === 'loops', stands = (x) => { const b = boxAt(x); return !b || STILL.has(b.mark?.code) || [b, ...b.rows].some((r) => checks(r) || r.mark?.code === 'nolog'); };
    for (const g of canvas.querySelectorAll('.uml-edge')) { const [from, to, back, code] = ['from', 'to', 'back', 'mark'].map((k) => g.dataset[k] ?? g.getAttribute(`data-${k}`)); if (CHECK.has(code)) g.dataset.check = '1'; else delete g.dataset.check; if (runs && !code && (back !== 'true' || from === to) && !stands(from) && !stands(to)) g.dataset.run = '1'; else delete g.dataset.run; }
  }
  const again = () => { still(() => drawn.update(placed, options())); dress(); };

  /* ---- one box, in the panel of the page ---- */
  function pick(x, rowId = null) {
    const b = boxAt(x); if (!b) return; picked = x; again();
    const rows = rowId ? [...b.rows].sort((p, q) => (q.id === rowId) - (p.id === rowId)) : b.rows; onList(b.title, [...(b.mark ? [b.mark.text] : []), ...rows.map((r) => rowOf(r, b.file)), ...(b.file ? [{ text: b.file.name, note: lineOf(b.file), id: b.file.id }] : []), ...graph.edges.flatMap((e) => edgeOf(e, x))]);
    bring(drawn.box(x)?.closest('[data-testid="uml-box"]')); // the panel is open now and can lie over it
  }
  const lineOf = (f) => (f?.line ? `line ${f.line}` : ''), join = (...parts) => parts.filter(Boolean).join(', ');
  const yearOf = (t) => { const y = new Date(t).getFullYear(); return y === new Date().getFullYear() ? '' : `in ${y}`; }; // the row says day and time only
  const rowOf = (r, of) => ({ text: r.text || r.mark?.text || r.id, note: join(r.text && r.mark?.text, r.note, r.t ? join(yearOf(r.t), LAST) : '', ...(r.file && (r.file.name !== of?.name || r.file.line !== of?.line) ? [r.file.name, lineOf(r.file)] : [])), id: r.file?.id ?? null });
  function edgeOf(e, x) {
    if (e.from !== x && e.to !== x) return []; const note = join(e.label, e.mark?.text); if (e.from === e.to) return [{ text: 'Starts again', note }];
    return [{ text: e.from === x ? `To ${boxAt(e.to)?.title ?? e.to}` : `From ${boxAt(e.from)?.title ?? e.from}`, note }];
  }

  /* ---- reading ---- */
  const ask = async (path) => { try { return [await api('GET', path), null]; } catch (e) { return [null, String(e?.code ?? 'failed')]; } };
  const askList = async () => { const [l, code] = await ask('/api/docs/graphs'); return [l, code ?? l.failed ?? null]; }; // failed: the folder itself could not be read
  const askGraph = (x) => ask(`/api/docs/graph?id=${encodeURIComponent(x)}`);
  const state = () => ({ on, count: list?.length ?? null, id });
  function wait(act) { cancel(retry); retry = tries++ < READING_MAX ? later(() => { retry = null; if (visible) act(); }, READING_MS) : null; }
  function accept(l) {
    const next = l.on === false ? [] : l.list ?? [], was = stale(); seenAt = l.at ?? seenAt; behind = l.stale ?? null; missed = null; const news = !list || on !== (l.on !== false) || JSON.stringify(next) !== JSON.stringify(list); on = l.on !== false;
    if (news) list = next; if (ui) { if (news || !was !== !stale()) items(); notes(); } if (news) onChange(state());
  }
  const failed = (g, code) => { if (code || g.failed) say(`This diagram could not be read (${code ?? g.failed})`); return Boolean(code || g.failed); };
  // The old picture stays when a new look at it fails: the line above the stage says so.
  const old = (code) => { missed = code; items(); notes(); };

  async function show(want = null) {
    visible = true; cancel(retry); retry = null; frame(); const mine = ++turn; if (!list) say('Reading the diagrams');
    const [l, code] = await askList(); if (mine === turn) await settle(l, code, want, mine);
  }
  async function settle(l, code, want, mine) {
    if (code) { if (drawn) old(code); else say(`The diagrams could not be read (${code})`); return; }
    if (l.reading) { if (!drawn) say('Reading the diagrams'); wait(() => show(want)); return; } accept(l);
    if (!list.length) { id = null; say('No diagrams in the folder of docs.graphs'); return; }
    const known = (x) => list.some((g) => g.id === x); if (want && !known(want)) onNote(LOST);
    await open(known(want) ? want : !want && known(id) ? id : list[0].id, mine);
  }
  async function open(next, mine) {
    if (id !== null && id !== next) onAway(); id = next; press(); onAddress(id); const [g, code] = await askGraph(id); if (mine !== turn) return;
    if (g?.reading) { if (graph?.id !== id) say('Reading the diagrams'); wait(() => choose(id)); return; } tries = 0; if (code && graph?.id === id) return old(code); if (failed(g, code)) return;
    if (graph?.id !== id || !same(g, graph) || width !== room()) draw(g); else notes();
  }
  const choose = (x) => open(x, ++turn);
  async function poll() {
    const mine = turn; const [l, code] = await askList(); if (mine !== turn) return;
    if (!visible) { if (!code && !l.reading) accept(l); return; }
    if (code || l.reading || !drawn || !(l.list ?? []).some((g) => g.id === id)) return settle(l, code, id, mine);
    accept(l); const [g, why] = await askGraph(id); if (mine !== turn) return; if (why) return old(why); if (g.reading) return;
    if (!failed(g, null) && !same(g, graph)) draw(g);
  }

  return {
    show, poll, state,
    hide() { visible = false; turn++; cancel(retry); retry = null; tries = 0; },
    closed() { const was = picked; if (!was || !drawn) return; picked = null; again(); if (!visible) return; stand(); if (!document.activeElement || document.activeElement === document.body) still(() => headOf(was)?.focus({ preventScroll: true })); },
    resized() { if (visible && graph && width !== room()) draw(graph); },
    destroy() { visible = false; turn++; cancel(retry); if (!ui) return; clear(); ui.zoom.destroy(); ui = null; host.replaceChildren(); host.classList.remove('graphs'); },
  };
}

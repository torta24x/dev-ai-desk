// Δ 2026-12-24 (T-0241): the side panel of the Docs page: one file (its links out and in, its text, read only) or a plain list.
// It holds no data of its own and asks for nothing: the page (docs.js) hands it the row of the map, the answer of /api/docs/file and the map.
// Every text goes in as text. The class of each part is its data-testid.
// open(file, detail, map): file = a row of map.files, or its id; detail = the file answer, null while it is read, { error } when it could not be.
//   The same file again keeps the open lists and the place in the text; the "Changed on disk" bar goes only with another detail.
// changed(), gone(): the bar over the file on show. list(title, rows): rows = texts or { text, note, id }; one with an id opens that file.
// Δ 2026-12-25 (T-0251): two tabs at the top, Relations and Text, and the heading that holds each link: a relation is read without the text.
// open(file, detail, map, { tab, head }): tab = 'links' or 'text'; none given: the same file keeps its tab, another one starts on Relations.
//   head = the number of a heading: the text starts there; it waits for the answer that has the headings. A map or an answer without headings works too.
// close(): as Esc and the button do; onClose is called once for each closing.
// D26 (T-0407): the tabs follow the kind of file. An MD file: Preview, File, Relations; any other: Relations, File. The key of the File tab stays `text`; Preview is `view`.
//   mountPanel({ ..., copy(text) -> Promise<boolean> }). open(..., { tab, head }): none given = the same file keeps its tab, else the last tab that was pressed (or reached by an arrow) if the file has it, else Preview for MD, else Relations.
//   A jump to a line, a double click and { tab } open a tab without changing that choice.
import { drawMd } from './docs-md.js';
import { mountEditor } from './docs-edit.js'; // D27 (T-0408)
import { copyButton, lineEls } from './docs-file.js';

const FIRST = 400; // lines shown before "Show all"
const WHY = { missing: 'missing', ambiguous: 'ambiguous', outside: 'outside', notHere: 'not found here' };
const number = (n) => Number(n).toLocaleString('en-US');
const size = (b) => (b < 1024 ? `${b} bytes` : b < 1048576 ? `${Math.round(b / 1024)} KB` : `${(b / 1048576).toFixed(1)} MB`);
const day = (ms) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const many = (n, word) => `${number(n)} ${word}${n === 1 ? '' : 's'}`;

export function mountPanel({ document, host, overlay = null, onPick = () => {}, onNear = () => {}, onReload = () => {}, onClose = () => {}, copy = async () => false, save = null, drafts = new Map(), onSaved = () => {} }) { // save(body), drafts, onSaved(file): see docs-edit.js; no save = no Side by side
  let now = null; // { id, detail, map, tab, head, tops, open: { out, in }, all, line, mark } of the file on show; null = a list, or nothing
  let parts = {}, chosen = null; // chosen = the tab that was pressed last, kept from file to file
  const make = (tag, part, ...kids) => { const n = document.createElement(tag); if (part) { n.className = part; n.dataset.testid = part; } n.append(...kids.filter((k) => k !== null && k !== '')); return n; };
  const span = (cls, text) => { const n = document.createElement('span'); n.className = cls; n.textContent = text; return n; };
  const button = (part, text, act) => { const b = make('button', part, text); b.setAttribute('type', 'button'); b.addEventListener('click', act); return b; };

  const el = make('aside', 'docs-panel'); el.hidden = true; host.append(el);
  const hide = () => { el.hidden = true; el.replaceChildren(); now = null; parts = {}; delete el.dataset.id; delete el.dataset.wide; mark(null); onClose(); };
  const close = () => { if (el.hidden) return; if (overlay?.isOpen(el)) overlay.close(el); else hide(); };
  function stand() { el.hidden = false; if (overlay && !overlay.isOpen(el)) overlay.open(el, { close: hide, anchor: host }); } // the host is the stage: a drag on it closes nothing
  function mark(what) {
    delete el.dataset.changed; delete el.dataset.gone; if (now) now.mark = what;
    if (what) el.dataset[what] = 'true';
    if (!parts.bar) return;
    parts.bar.hidden = !what;
    parts.bar.replaceChildren(...(what === 'changed' ? [span('docs-panel-say', 'Changed on disk'), button('docs-panel-reload', 'Reload', () => onReload(now.id))] : what === 'gone' ? [span('docs-panel-say', 'This file is no longer there')] : []));
  }

  // A row of the map by the names of its columns.
  const rowAt = (map, i) => Object.fromEntries(map.fileCols.map((c, k) => [c, map.files[i][k]]));
  const homeOf = (map, f) => map.homes[map.packages[f.pkg].home];
  const indexOf = (map, id) => map.files.findIndex((f) => f[0] === id);
  // One entry for each file: every kind of link to it, how many times, and the headings that hold the links (of the file they stand in).
  function linked(map, at, side) {
    const [mine, other] = side === 'out' ? ['from', 'to'] : ['to', 'from'], col = Object.fromEntries(map.linkCols.map((c, k) => [c, k])), found = new Map();
    for (const l of map.links) {
      if (l[col[mine]] !== at) continue; const i = l[col[other]], one = found.get(i) ?? { kinds: new Set(), n: 0, heads: new Set() }; found.set(i, one);
      one.kinds.add(l[col.kind]); one.n += l[col.n]; for (const [from] of l[col.at] ?? []) if (from) one.heads.add(from);
    }
    return [...found].map(([i, x]) => {
      const texts = new Map((map.heads?.[side === 'out' ? at : i] ?? []).slice(1).map(([n, , text]) => [n, text]));
      return { f: rowAt(map, i), n: x.n, kinds: [...x.kinds].sort((a, b) => a - b).map((k) => map.kinds[k]), under: [...new Set([...x.heads].sort((a, b) => a - b).map((n) => texts.get(n)).filter(Boolean))].join(', ') };
    });
  }
  function linkRow(side, { id, kind, why, words, name, note }, act) {
    const b = button('docs-panel-row', '', act); b.dataset.side = side; b.dataset.kind = kind; if (id) b.dataset.id = id; if (why) b.dataset.why = why;
    b.append(span('docs-panel-kind', words), ' ', span('docs-panel-name', name), ' ', span('docs-panel-note', note)); return b;
  }
  function fileRow(map, side, { f, kinds, n = 1, under = '' }, why) {
    const row = linkRow(side, { id: f.id, kind: kinds[0], why, words: kinds.join(', '), name: f.name, note: homeOf(map, f).label }, () => onPick(f.id));
    if (n > 1) row.append(' ', make('span', 'docs-panel-times', `${number(n)} times`));
    if (under) { const u = make('span', 'docs-panel-under', `under ${under}`); u.title = under; row.append(' ', u); }
    return row;
  }
  function deadRows(map, u) {
    const times = u.n > 1 ? `, ${u.n} times` : '';
    const row = linkRow('out', { kind: u.kind, why: u.why, words: u.kind, name: u.want, note: `${WHY[u.why] ?? u.why}, line ${u.line}${times}${u.note ? `, ${u.note}` : ''}` }, () => showLine(u.line));
    const could = (u.candidates ?? []).map((id) => indexOf(map, id)).filter((i) => i >= 0).map((i) => { const r = fileRow(map, 'out', { f: rowAt(map, i), kinds: [u.kind] }, u.why); r.classList.add('docs-panel-could'); return r; });
    return [row, ...could];
  }
  function fold(side, label, count, rows, more = '') {
    const list = make('div', null); list.className = 'docs-panel-rows'; const b = button(`docs-panel-${side}`, `${label}${more}`, () => { now.open[side] = !now.open[side]; draw(); });
    const draw = () => { const open = now.open[side] && count > 0; b.setAttribute('aria-expanded', String(open)); list.hidden = !open; list.replaceChildren(...(open ? rows() : [])); };
    draw(); return [b, list];
  }

  // jump: where the marked line comes to stand, 'start' or 'center'; null = nothing moves.
  function drawText(jump = null) {
    const { detail, line, all } = now, box = parts.text; let left = 0;
    if (!detail || detail.error) box.textContent = detail ? 'The text of this file could not be read' : 'Reading';
    else {
      const lines = detail.text.split('\n'), shown = all || lines.length <= FIRST ? lines : lines.slice(0, FIRST); left = lines.length - shown.length;
      lit(line);
      const hit = line && line <= shown.length ? line : null; box.replaceChildren(...lineEls(document, shown, { md: now.md, mark: hit }));
      if (hit && jump) box.querySelector('mark')?.scrollIntoView?.({ block: jump });
      if (left) parts.more.replaceChildren(button('docs-panel-all', detail.cut ? `Show all ${many(lines.length, 'line')} that were read` : `Show all ${many(lines.length, 'line')}`, () => { now.all = true; drawText(); }));
    }
    if (!left) parts.more.replaceChildren();
  }
  function showLine(line, jump = 'center') { if (!now?.detail?.text) return; now.line = line; if (line > FIRST) now.all = true; show('text'); drawText(jump); }

  // The headings of the file, level 3 further in. Nobody can go to one that stands past the text that was read.
  function tree({ heads, text }) {
    const lines = text.split('\n').length;
    parts.heads = heads.map(([n, level, line, words]) => {
      const b = button('docs-panel-heading', words || `Heading ${n}`, () => showLine(line, 'start')); b.dataset.n = String(n); b.dataset.level = String(level); b.dataset.line = String(line); b.disabled = line > lines; return b;
    });
    const nav = make('nav', 'docs-panel-tree', ...parts.heads); nav.setAttribute('aria-label', 'Headings'); return nav;
  }
  const lit = (line) => { for (const b of parts.heads ?? []) if (Number(b.dataset.line) === line) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); };

  /* ---- the tabs; each keeps its own place ---- */
  const isMd = (f) => /\.md$/i.test(f.name), tabsOf = (md) => (md ? ['view', ...(save ? ['both'] : []), 'text', 'links'] : ['links', 'text']);
  const keep = () => { if (now && parts.scroll) now.tops[now.tab] = parts.scroll[now.tab].scrollTop ?? 0; };
  function preview() { // drawn when it is first shown, and again when the answer is another
    const box = parts.scroll.view, d = now.detail; if (box.dataset.for === String(d?.rev ?? '') && box.dataset.done) return; box.dataset.for = String(d?.rev ?? '');
    if (!d || d.error || typeof d.text !== 'string') { box.textContent = d ? 'The text of this file could not be read' : 'Reading'; delete box.dataset.done; return; }
    box.dataset.done = 'true'; box.replaceChildren(drawMd(document, d.text));
  }
  // D27: Preview and File side by side, in a wide panel. It is made when it is first shown; what is typed is kept in drafts.
  function edit() {
    const box = parts.scroll.both, d = now.detail; if (parts.edit) return; if (!d || d.error || typeof d.text !== 'string') { box.textContent = d ? 'The text of this file could not be read' : 'Reading'; return; }
    const mine = now; parts.edit = mountEditor({ document, file: d, draw: (text) => drawMd(document, text), save, copy, drafts, onSaved: (file) => { onSaved(file); if (now === mine) { now.detail = file; now.stale = true; } } }); box.replaceChildren(parts.edit.el);
  }
  function show(tab, fresh = false) {
    if (now.stale && tab !== 'both') { now.stale = false; return open(now.id, now.detail, now.map, { tab }); } // the other tabs are drawn again from what was saved
    if (tab === 'both') { el.dataset.wide = 'true'; edit(); parts.edit?.sync(); } else delete el.dataset.wide;
    const TABS = now.tabs, turned = parts.panes[tab].hidden; if (turned) keep(); now.tab = tab; if (tab === 'view') preview();
    for (const t of TABS) { const on = t === tab; parts.tabs[t].setAttribute('aria-selected', String(on)); parts.tabs[t].setAttribute('tabindex', on ? '0' : '-1'); parts.panes[t].hidden = !on; }
    if (turned || fresh) parts.scroll[tab].scrollTop = now.tops[tab];
  }
  function tabs(words) {
    const TABS = now.tabs;
    parts.tabs = Object.fromEntries(TABS.map((t) => {
      const b = button('docs-panel-tab', words[t], () => { chosen = t; show(t); }); b.dataset.tab = t; b.setAttribute('role', 'tab'); b.setAttribute('id', `docsPanelTab-${t}`); b.setAttribute('aria-controls', `docsPanelPane-${t}`);
      b.addEventListener('keydown', (ev) => { if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return; ev.preventDefault(); const to = TABS[(TABS.indexOf(t) + (ev.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length]; chosen = to; show(to); parts.tabs[to].focus(); }); return [t, b];
    }));
    const row = make('div', null, ...TABS.map((t) => parts.tabs[t])); row.className = 'docs-panel-tablist'; row.setAttribute('role', 'tablist'); return make('div', 'docs-panel-tabs', row, shutter());
  }
  function pane(tab, ...kids) { const p = make('div', 'docs-panel-pane', ...kids); p.dataset.pane = tab; p.setAttribute('role', 'tabpanel'); p.setAttribute('id', `docsPanelPane-${tab}`); p.setAttribute('aria-labelledby', `docsPanelTab-${tab}`); return p; }
  const shutter = () => { const b = button('docs-panel-close', 'Close', close); b.title = 'Close (Esc)'; return b; };

  function head(title, ...rest) {
    const name = make('h2', null, title); name.className = 'docs-panel-title'; name.setAttribute('tabindex', '-1'); parts.title = name;
    return make('header', 'docs-panel-head', name, ...rest);
  }
  // Rebuilt with the focus inside: it goes to the new title, not to the start of the page.
  function rebuilt(draw) { const had = !el.hidden && el.contains(document.activeElement); draw(); stand(); if (had) parts.title.focus(); }

  function open(file, detail, map, { tab = null, head: want = null } = {}) {
    const id = Array.isArray(file) ? file[0] : file?.id ?? file, at = indexOf(map, id); if (at < 0) return;
    const f = rowAt(map, at), home = homeOf(map, f), was = now?.id === id ? now : null; if (was) keep();
    rebuilt(() => {
      const tabs_ = tabsOf(isMd(f)), start = tabs_.includes(chosen) ? chosen : tabs_[0];
      now = { id, detail, map, md: isMd(f), tabs: tabs_, tab: tab ?? (want ? 'text' : was?.tab ?? start), head: want ?? (tab ? null : was?.head ?? null), tops: was?.tops ?? { links: 0, text: 0, view: 0, both: 0 }, open: was?.open ?? { out: true, in: true }, all: was?.all ?? false, line: was?.line ?? null, mark: was?.detail === detail ? was?.mark ?? null : null };
      const kept = now.mark; parts = {}; el.dataset.id = id; el.setAttribute('aria-label', `File ${f.name}`);
      const kind = span('docs-panel-stereo', `«${home.kind}»`);
      const facts = [`${home.label} / ${f.path}`, [many(detail?.lines ?? f.lines, 'line'), size(detail?.bytes ?? f.bytes), detail?.mtime ? day(detail.mtime) : ''].filter(Boolean).join(', ')].map((t) => { const p = document.createElement('p'); p.className = 'docs-panel-facts'; p.textContent = t; return p; });
      const top = head('', button('docs-panel-near', 'Neighbours', () => onNear(id)), ...facts); parts.title.append(kind, ' ', f.name);
      const out = linked(map, at, 'out'), into = linked(map, at, 'in'), dead = detail?.unresolved ?? [];
      parts.bar = make('div', null); parts.bar.className = 'docs-panel-bar'; parts.bar.setAttribute('role', 'status');
      parts.text = make('pre', 'docs-panel-text'); parts.more = make('div', null); parts.more.className = 'docs-panel-more';
      const notes = [detail?.cut ? make('p', 'docs-panel-cut', `Cut at ${size(detail.shownBytes)} of ${size(detail.bytes)}`) : null, detail?.secretColumns ? make('p', 'docs-panel-secret', 'Secret columns are hidden') : null];
      const links = pane('links', ...fold('out', `Out ${out.length}`, out.length + dead.length, () => [...out.map((x) => fileRow(map, 'out', x)), ...dead.flatMap((u) => deadRows(map, u))], dead.length ? `, ${dead.length} not in the map` : ''), ...fold('in', `In ${into.length}`, into.length, () => into.map((x) => fileRow(map, 'in', x))), detail?.linksCut ? make('p', 'docs-panel-links', 'Not all links read') : null);
      const read = make('div', null, ...notes, parts.text, parts.more); read.className = 'docs-panel-read';
      const dup = typeof detail?.text === 'string' ? copyButton(document, detail.text, { copy }) : null; if (dup) dup.classList.add('docs-panel-copy');
      const text = pane('text', dup, detail?.heads?.length && detail.text ? tree(detail) : null, read);
      const view = make('div', 'docs-panel-view'); view.classList.add('docs-panel-read'); const seePane = pane('view', view);
      const twin = make('div', 'docs-panel-both'), twinPane = pane('both', twin);
      parts.panes = { links, text, view: seePane, both: twinPane }; parts.scroll = { links, text: read, view, both: twin };
      const live = now.tabs.map((t) => parts.panes[t]);
      el.replaceChildren(tabs({ links: `Relations ${number(out.length + into.length)}`, text: 'File', view: 'Preview', both: 'Side by side' }), top, parts.bar, ...live); mark(kept); drawText();
    });
    show(now.tab, true); if (!detail || now.head === null) return; // the heading waits for the answer
    const to = detail.heads?.find(([n]) => n === now.head)?.[2]; now.head = null; if (to) showLine(to, 'start');
  }

  function list(title, rows) {
    rebuilt(() => {
      now = null; parts = {}; delete el.dataset.id; delete el.dataset.wide; mark(null); el.setAttribute('aria-label', title);
      const items = rows.map((r) => {
        const { text, note = '', id = null } = typeof r === 'object' ? r : { text: String(r) }; const words = [span('docs-panel-name', text), note ? ' ' : '', note ? span('docs-panel-note', note) : ''];
        if (!id) return make('li', 'docs-panel-item', ...words);
        const b = button(null, '', () => onPick(id)); b.append(...words.filter(Boolean)); return make('li', 'docs-panel-item', b);
      });
      const body = make('div', null, make('ul', 'docs-panel-list', ...items)); body.className = 'docs-panel-body'; el.replaceChildren(head(title, shutter()), body);
    });
  }

  return { el, open, list, close, changed: () => { if (now) mark('changed'); }, gone: () => { if (now) mark('gone'); } };
}

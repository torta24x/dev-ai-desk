// Δ 2026-12-24 (T-0241): the side panel of the Docs page: one file (its links out and in, its text, read only) or a plain list.
// It holds no data of its own and asks for nothing: the page (docs.js) hands it the row of the map, the answer of /api/docs/file and the map.
// Every text goes in as text. The class of each part is its data-testid.
// open(file, detail, map): file = a row of map.files, or its id; detail = the file answer, null while it is read, { error } when it could not be.
//   The same file again keeps the open lists and the place in the text; the "Changed on disk" bar goes only with another detail.
// changed(), gone(): the bar over the file on show. list(title, rows): rows = texts or { text, note, id }; one with an id opens that file.
// close(): as Esc and the button do; onClose is called once for each closing.

const FIRST = 400; // lines shown before "Show all"
const WHY = { missing: 'missing', ambiguous: 'ambiguous', outside: 'outside', notHere: 'not found here' };
const number = (n) => Number(n).toLocaleString('en-US');
const size = (b) => (b < 1024 ? `${b} bytes` : b < 1048576 ? `${Math.round(b / 1024)} KB` : `${(b / 1048576).toFixed(1)} MB`);
const day = (ms) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const many = (n, word) => `${number(n)} ${word}${n === 1 ? '' : 's'}`;

export function mountPanel({ document, host, overlay = null, onPick = () => {}, onNear = () => {}, onReload = () => {}, onClose = () => {} }) {
  let now = null; // { id, detail, map, open: { out, in }, all, line, mark } of the file on show; null = a list, or nothing
  let parts = {};
  const make = (tag, part, ...kids) => { const n = document.createElement(tag); if (part) { n.className = part; n.dataset.testid = part; } n.append(...kids.filter((k) => k !== null && k !== '')); return n; };
  const span = (cls, text) => { const n = document.createElement('span'); n.className = cls; n.textContent = text; return n; };
  const button = (part, text, act) => { const b = make('button', part, text); b.setAttribute('type', 'button'); b.addEventListener('click', act); return b; };

  const el = make('aside', 'docs-panel'); el.hidden = true; host.append(el);
  const hide = () => { el.hidden = true; el.replaceChildren(); now = null; parts = {}; delete el.dataset.id; mark(null); onClose(); };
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
  function linked(map, at, side) { // one entry for each file, with every kind of link to it
    const [mine, other] = side === 'out' ? ['from', 'to'] : ['to', 'from'], col = Object.fromEntries(map.linkCols.map((c, k) => [c, k])), found = new Map();
    for (const l of map.links) if (l[col[mine]] === at) found.set(l[col[other]], [...(found.get(l[col[other]]) ?? []), l[col.kind]]);
    return [...found].map(([i, kinds]) => ({ f: rowAt(map, i), kinds: [...new Set(kinds)].sort((a, b) => a - b).map((k) => map.kinds[k]) }));
  }
  function linkRow(side, { id, kind, why, words, name, note }, act) {
    const b = button('docs-panel-row', '', act); b.dataset.side = side; b.dataset.kind = kind; if (id) b.dataset.id = id; if (why) b.dataset.why = why;
    b.append(span('docs-panel-kind', words), ' ', span('docs-panel-name', name), ' ', span('docs-panel-note', note)); return b;
  }
  const fileRow = (map, side, { f, kinds }, why) => linkRow(side, { id: f.id, kind: kinds[0], why, words: kinds.join(', '), name: f.name, note: homeOf(map, f).label }, () => onPick(f.id));
  function deadRows(map, u) {
    const times = u.n > 1 ? `, ${u.n} times` : '';
    const row = linkRow('out', { kind: u.kind, why: u.why, words: u.kind, name: u.want, note: `${WHY[u.why] ?? u.why}, line ${u.line}${times}${u.note ? `, ${u.note}` : ''}` }, () => showLine(u.line));
    const could = (u.candidates ?? []).map((id) => indexOf(map, id)).filter((i) => i >= 0).map((i) => { const r = fileRow(map, 'out', { f: rowAt(map, i), kinds: [u.kind] }, u.why); r.classList.add('docs-panel-could'); return r; });
    return [row, ...could];
  }
  function fold(side, label, rows, more = '') {
    const list = make('div', null); list.className = 'docs-panel-rows'; const b = button(`docs-panel-${side}`, `${label}${more}`, () => { now.open[side] = !now.open[side]; draw(); });
    const draw = () => { const open = now.open[side]; b.setAttribute('aria-expanded', String(open)); list.hidden = !open; list.replaceChildren(...(open ? rows() : [])); };
    draw(); return [b, list];
  }

  function drawText() {
    const { detail, line, all } = now, box = parts.text; let left = 0;
    if (!detail || detail.error) box.textContent = detail ? 'The text of this file could not be read' : 'Reading';
    else {
      const lines = detail.text.split('\n'), shown = all || lines.length <= FIRST ? lines : lines.slice(0, FIRST); left = lines.length - shown.length;
      if (line && line <= shown.length) {
        const hit = document.createElement('mark'); hit.textContent = shown[line - 1];
        const before = shown.slice(0, line - 1).join('\n'), after = shown.slice(line).join('\n');
        box.replaceChildren(document.createTextNode(line > 1 ? `${before}\n` : ''), hit, document.createTextNode(line < shown.length ? `\n${after}` : ''));
        hit.scrollIntoView?.({ block: 'center' });
      } else box.textContent = shown.join('\n');
      if (left) parts.more.replaceChildren(button('docs-panel-all', detail.cut ? `Show all ${many(lines.length, 'line')} that were read` : `Show all ${many(lines.length, 'line')}`, () => { now.all = true; drawText(); }));
    }
    if (!left) parts.more.replaceChildren();
  }
  function showLine(line) { if (!now?.detail?.text) return; now.line = line; if (line > FIRST) now.all = true; drawText(); }

  function head(title, ...rest) {
    const name = make('h2', null, title); name.className = 'docs-panel-title'; name.setAttribute('tabindex', '-1'); parts.title = name;
    const shut = button('docs-panel-close', 'Close', close); shut.title = 'Close (Esc)';
    return make('header', 'docs-panel-head', name, ...rest, shut);
  }
  // Rebuilt with the focus inside: it goes to the new title, not to the start of the page.
  function rebuilt(draw) { const had = !el.hidden && el.contains(document.activeElement); draw(); stand(); if (had) parts.title.focus(); }

  function open(file, detail, map) {
    const id = Array.isArray(file) ? file[0] : file?.id ?? file, at = indexOf(map, id); if (at < 0) return;
    const f = rowAt(map, at), home = homeOf(map, f), same = now?.id === id, top = same ? parts.body.scrollTop : 0, keep = same && now.detail === detail ? now.mark : null;
    rebuilt(() => {
      now = { id, detail, map, open: same ? now.open : { out: false, in: false }, all: same && now.all, line: same ? now.line : null, mark: keep };
      parts = {}; el.dataset.id = id; el.setAttribute('aria-label', `File ${f.name}`);
      const kind = span('docs-panel-stereo', `«${home.kind}»`);
      const facts = [`${home.label} / ${f.path}`, [many(detail?.lines ?? f.lines, 'line'), size(detail?.bytes ?? f.bytes), detail?.mtime ? day(detail.mtime) : ''].filter(Boolean).join(', ')].map((t) => { const p = document.createElement('p'); p.className = 'docs-panel-facts'; p.textContent = t; return p; });
      const top2 = head('', button('docs-panel-near', 'Neighbours', () => onNear(id)), ...facts); parts.title.append(kind, ' ', f.name);
      const out = linked(map, at, 'out'), into = linked(map, at, 'in'), dead = detail?.unresolved ?? [];
      parts.bar = make('div', null); parts.bar.className = 'docs-panel-bar'; parts.bar.setAttribute('role', 'status');
      parts.text = make('pre', 'docs-panel-text'); parts.more = make('div', null); parts.more.className = 'docs-panel-more';
      const notes = [detail?.cut ? make('p', 'docs-panel-cut', `Cut at ${size(detail.shownBytes)} of ${size(detail.bytes)}`) : null, detail?.linksCut ? make('p', 'docs-panel-links', 'Not all links read') : null, detail?.secretColumns ? make('p', 'docs-panel-secret', 'Secret columns are hidden') : null].filter(Boolean);
      parts.body = make('div', null, ...fold('out', `Out ${out.length}`, () => [...out.map((x) => fileRow(map, 'out', x)), ...dead.flatMap((u) => deadRows(map, u))], dead.length ? `, ${dead.length} not in the map` : ''),
        ...fold('in', `In ${into.length}`, () => into.map((x) => fileRow(map, 'in', x))), ...notes, parts.text, parts.more);
      parts.body.className = 'docs-panel-body';
      el.replaceChildren(top2, parts.bar, parts.body); mark(keep); drawText();
    });
    parts.body.scrollTop = top;
  }

  function list(title, rows) {
    rebuilt(() => {
      now = null; parts = {}; delete el.dataset.id; mark(null); el.setAttribute('aria-label', title);
      const items = rows.map((r) => {
        const { text, note = '', id = null } = typeof r === 'object' ? r : { text: String(r) }; const words = [span('docs-panel-name', text), note ? ' ' : '', note ? span('docs-panel-note', note) : ''];
        if (!id) return make('li', 'docs-panel-item', ...words);
        const b = button(null, '', () => onPick(id)); b.append(...words.filter(Boolean)); return make('li', 'docs-panel-item', b);
      });
      const body = make('div', null, make('ul', 'docs-panel-list', ...items)); body.className = 'docs-panel-body'; el.replaceChildren(head(title), body);
    });
  }

  return { el, open, list, close, changed: () => { if (now) mark('changed'); }, gone: () => { if (now) mark('gone'); } };
}

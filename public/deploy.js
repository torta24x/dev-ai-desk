// Deployment architecture (T-0072): two linked graphs, Development above Deployment, in one plain SVG. Zoom and pan
// with the wheel, a pinch, a drag or the buttons; a click on a node focuses it and opens its side panel; a double click
// zooms in there and a right click zooms back out (owner 11-20). Live markers come from GET /api/pipeline, which reads
// the state file the release loop writes (scripts/pipeline-state.mjs); nothing here is typed by hand.
// A plain script (no build step): the page and the tests both read DeskDeploy. Text is placed with textContent.
(function (root) {
  const SVG = 'http://www.w3.org/2000/svg';
  const NODE_W = 170, NODE_H = 60, GX = 215, GY = 125, BAND_TOP = 52, BAND_PAD = 34, BAND_GAP = 90, PAD = 30;
  const ZOOM_MIN = 0.2, ZOOM_MAX = 4;
  const STATE_WORDS = ['waiting', 'running', 'green', 'red', 'held', 'done'];

  // Pixel boxes for every node, a band per graph, and the links that join the graphs (a node's jump).
  function layout(graphs) {
    const nodes = new Map(); const bands = []; let y = PAD; let width = 0;
    for (const g of graphs) {
      const maxCol = Math.max(...g.nodes.map((n) => n.col)); const maxRow = Math.max(...g.nodes.map((n) => n.row));
      const w = maxCol * GX + NODE_W + 2 * BAND_PAD; const h = BAND_TOP + maxRow * GY + NODE_H + 2 * BAND_PAD;
      bands.push({ id: g.id, title: g.title, note: g.note ?? '', x: PAD, y, w, h });
      for (const n of g.nodes) nodes.set(n.id, { ...n, graph: g.id, x: PAD + BAND_PAD + n.col * GX, y: y + BAND_TOP + BAND_PAD + n.row * GY, w: NODE_W, h: NODE_H });
      width = Math.max(width, w); y += h + BAND_GAP;
    }
    const links = graphs.flatMap((g) => g.nodes.filter((n) => n.jump).map((n) => ({ from: n.id, to: n.jump })));
    return { nodes, bands, links, size: { w: width + 2 * PAD, h: y - BAND_GAP + PAD } };
  }

  const clampK = (k) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, k));
  // screen = world * k + (x, y). The world point under (px, py) stays there.
  function zoomAt(v, factor, px, py) {
    const k = clampK(v.k * factor); const f = k / v.k;
    return { x: px - (px - v.x) * f, y: py - (py - v.y) * f, k };
  }
  function fitView(box, width, height, pad = 20) {
    const k = clampK(Math.min((width - 2 * pad) / box.w, (height - 2 * pad) / box.h));
    return { x: (width - box.w * k) / 2 - box.x * k, y: (height - box.h * k) / 2 - box.y * k, k };
  }
  // Markers keep the order they were first seen in until the page reloads (owner: stable order).
  function orderer() {
    const seen = new Map(); const id = (i) => i.item + '\u0000' + i.chunk;
    return (items) => { for (const i of items) if (!seen.has(id(i))) seen.set(id(i), seen.size);
      return [...items].sort((a, b) => seen.get(id(a)) - seen.get(id(b))); };
  }
  const mid = (b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
  // An edge between two boxes: straight between neighbours, an arc round anything it would cross.
  function edgePath(a, b, e = {}) {
    const ac = mid(a), bc = mid(b); const dx = bc.x - ac.x, dy = bc.y - ac.y;
    if (e.back) { const y = Math.max(a.y + a.h, b.y + b.h) + 46; return `M${ac.x} ${a.y + a.h} C${ac.x} ${y} ${bc.x} ${y} ${bc.x} ${b.y + b.h}`; }
    if (e.cross || e.link) { // between the two graphs: leave one box upward or downward and enter the other
      const down = dy > 0; const p1 = { x: ac.x, y: down ? a.y + a.h : a.y }; const p2 = { x: bc.x, y: down ? b.y : b.y + b.h }; const sway = down ? 70 : -70;
      return `M${p1.x} ${p1.y} C${p1.x} ${p1.y + sway} ${p2.x} ${p2.y - sway} ${p2.x} ${p2.y}`;
    }
    if (Math.abs(dx) > GX * 1.2) { // would run through the boxes between: go over the top, or under the bottom
      const over = a.y <= b.y && Math.abs(dy) < GY; const y = over ? Math.min(a.y, b.y) - 44 : Math.max(a.y + a.h, b.y + b.h) + 44;
      const ay = over ? a.y : a.y + a.h; const by = over ? b.y : b.y + b.h;
      return `M${ac.x} ${ay} C${ac.x} ${y} ${bc.x} ${y} ${bc.x} ${by}`;
    }
    if (Math.abs(dx) >= Math.abs(dy)) { const x1 = dx > 0 ? a.x + a.w : a.x; const x2 = dx > 0 ? b.x : b.x + b.w; const xm = (x1 + x2) / 2; return `M${x1} ${ac.y} C${xm} ${ac.y} ${xm} ${bc.y} ${x2} ${bc.y}`; }
    const y1 = dy > 0 ? a.y + a.h : a.y; const y2 = dy > 0 ? b.y : b.y + b.h; return `M${ac.x} ${y1} L${bc.x} ${y2}`;
  }
  const n3 = (v) => { const r = Math.round(v * 1000) / 1000; return String(Object.is(r, -0) ? 0 : r); };
  const ago = (iso, now) => { const sec = Math.max(0, Math.round((now - Date.parse(iso)) / 1000)); if (!Number.isFinite(sec)) return '';
    return sec < 90 ? `${sec}s` : sec < 5400 ? `${Math.round(sec / 60)}m` : sec < 172800 ? `${Math.round(sec / 3600)}h` : `${Math.round(sec / 86400)}d`; };
  const web = (u) => /^https?:\/\//i.test(String(u));

  function mount({ document, api, openTicket = () => {}, schedule = (fn, ms) => { const id = setInterval(fn, ms); return () => clearInterval(id); }, now = () => Date.now(), refreshMs = 10000, overlay = root.DeskOverlay }) {
    const h = (tag, props = {}, ...kids) => { const n = document.createElement(tag); const { dataset, ...rest } = props; Object.assign(n, rest); if (dataset) Object.assign(n.dataset, dataset); for (const k of kids) if (k !== '' && k != null) n.append(k); return n; };
    const s = (tag, attrs = {}, ...kids) => { const n = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs)) { if (k.startsWith('data-')) n.dataset[k.slice(5)] = String(v); else n.setAttribute(k, String(v)); } for (const k of kids) if (k != null && k !== '') n.append(k); return n; };
    const sText = (attrs, words) => { const t = s('text', attrs); t.textContent = words; return t; };
    const sTitle = (words) => { const t = s('title'); t.textContent = words; return t; };
    const on = (n, type, fn) => n.addEventListener(type, fn);

    let data = null; let L = null; let view = { x: 0, y: 0, k: 1 }; let focus = null; let picked = new Set(); let panelFor = null; let note = '';
    const undo = []; const order = orderer();
    const status = h('div', { className: 'dstatus', role: 'status' });
    const world = s('g', { class: 'dworld' });
    const svg = s('svg', { class: 'dsvg', role: 'img', 'aria-label': 'Development and deployment graphs' }, world);
    const stage = h('div', { className: 'dstage g-page', tabIndex: 0, title: 'Wheel or pinch to zoom, drag to move. Click a step for details, double click to zoom in, right click to zoom out.' }, svg);
    const panel = h('aside', { className: 'dpanel', dataset: { role: 'deploy-panel' } }); panel.hidden = true;
    const panelBody = h('div', { className: 'dpbody' }); panel.append(panelBody); // Δ 2026-12-22 (T-0218): a refresh redraws the text, never the frame with its handles
    const button = (text, title, fn) => { const b = h('button', { type: 'button', className: 'dbtn', textContent: text, title }); on(b, 'click', fn); return b; };
    const size = () => { const r = stage.getBoundingClientRect(); return { w: r.width || 1000, h: r.height || 600, left: r.left || 0, top: r.top || 0 }; };
    const centre = () => { const z = size(); return [z.w / 2, z.h / 2]; };
    const legend = h('div', { className: 'dlegend' }, ...STATE_WORDS.map((k) => h('span', { className: 'dkey s-' + k, textContent: k })));
    const tools = h('div', { className: 'dtools' },
      button('−', 'Zoom out', () => setView(zoomAt(view, 0.8, ...centre()))), button('+', 'Zoom in', () => setView(zoomAt(view, 1.25, ...centre()))),
      button('Fit', 'Fit both graphs on screen', () => fit()),
      button('Development', 'Show the Development graph', () => fit('development')), button('Deployment', 'Show the Deployment graph', () => fit('deployment')));
    const el = h('section', { className: 'deployseg', ariaLabel: 'Deployment architecture' },
      h('div', { className: 'dhead' }, h('h2', { textContent: 'Deployment architecture' }), tools, legend, status), stage, panel);

    function setView(v) { view = v; world.setAttribute('transform', `translate(${n3(v.x)} ${n3(v.y)}) scale(${n3(v.k)})`); }
    function fit(bandId = null) {
      if (!L) return; const b = bandId ? L.bands.find((x) => x.id === bandId) : { x: 0, y: 0, w: L.size.w, h: L.size.h }; const z = size();
      undo.length = 0; setView(fitView(b, z.w, z.h));
    }
    function centreOn(id) {
      const b = L.nodes.get(id); if (!b) return; const z = size(); const k = Math.max(view.k, 0.8); const c = mid(b);
      setView({ x: z.w / 2 - c.x * k, y: z.h / 2 - c.y * k, k });
    }

    function draw() {
      const v = data; L = layout(v.graphs); const red = v.red ?? { nodes: [], edges: [] };
      const items = order(v.items ?? []); const at = new Map(); for (const i of items) { if (!at.has(i.node)) at.set(i.node, []); at.get(i.node).push(i); }
      const bands = L.bands.map((b) => s('g', { class: 'dband', 'data-band': b.id },
        s('rect', { x: b.x, y: b.y, width: b.w, height: b.h, rx: 14 }),
        sText({ x: b.x + 18, y: b.y + 30, class: 'dbandtitle' }, b.title), sText({ x: b.x + 30 + b.title.length * 12.5, y: b.y + 30, class: 'dbandnote' }, b.note)));
      const defs = s('defs', {}, ...[['dar', 'darrow'], ['darr', 'darrow red']].map(([id, cls]) => s('marker', { id, viewBox: '0 0 10 10', refX: 9, refY: 5, markerUnits: 'userSpaceOnUse', markerWidth: 11, markerHeight: 11, orient: 'auto-start-reverse' }, s('path', { d: 'M0 0 L10 5 L0 10 z', class: cls }))));
      const edges = v.graphs.flatMap((g) => g.edges).map((e) => {
        const key = `${e.from}>${e.to}`; const live = red.edges.includes(key);
        const p = s('path', { d: edgePath(L.nodes.get(e.from), L.nodes.get(e.to), e), class: 'dedge' + (e.red ? ' red' : '') + (e.back ? ' back' : '') + (live ? ' redpath' : ''), 'marker-end': `url(#${e.red ? 'darr' : 'dar'})`, 'data-edge': key });
        if (e.label) p.append(sTitle(e.label));
        return p;
      });
      const links = L.links.map((l) => s('path', { d: edgePath(L.nodes.get(l.from), L.nodes.get(l.to), { link: true }), class: 'dedge link', 'marker-end': 'url(#dar)', 'data-link': `${l.from}>${l.to}` }));
      const nodes = [...L.nodes.values()].map((b) => {
        const here = at.get(b.id) ?? [];
        const g = s('g', { class: 'dnode o-' + b.owner + (b.red ? ' fixloop' : '') + (red.nodes.includes(b.id) ? ' red' : '') + (focus === b.id ? ' focus' : '') + (here.length ? ' busy' : ''), 'data-node': b.id, tabindex: 0, role: 'button', 'aria-label': b.label },
          s('rect', { x: b.x, y: b.y, width: b.w, height: b.h, rx: 9 }),
          sText({ x: b.x + 12, y: b.y + 25, class: 'dlabel' }, b.label), sText({ x: b.x + 12, y: b.y + 45, class: 'downer' }, b.owner + (here.length ? ` · ${here.length} here` : '')));
        on(g, 'click', (ev) => { ev.stopPropagation?.(); if (dragged) return; select(b.id); });
        on(g, 'keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault?.(); select(b.id); } });
        if (b.jump) {
          const target = L.nodes.get(b.jump); const graph = v.graphs.find((x) => x.id === target.graph);
          const j = s('g', { class: 'djump', 'data-jump': b.jump, role: 'button', tabindex: 0, 'aria-label': `Go to ${graph.title}` },
            s('rect', { x: b.x + b.w - 30, y: b.y + 6, width: 24, height: 24, rx: 6 }), sText({ x: b.x + b.w - 24, y: b.y + 23, class: 'djumpword' }, '→'), sTitle(`Go to ${graph.title}: ${target.label}`));
          on(j, 'click', (ev) => { ev.stopPropagation?.(); if (dragged) return; jumpTo(b.jump); });
          g.append(j);
        }
        return g;
      });
      const marks = [];
      for (const [node, list] of at) {
        const b = L.nodes.get(node); let x = b.x; let y = b.y + b.h + 6; let row = 0;
        for (const i of list) {
          const word = (i.chunk && i.chunk !== 'all' ? `${i.item} · ${i.chunk}` : i.item).slice(0, 26); const w = Math.round(word.length * 6.6 + 24);
          if (x + w > b.x + b.w + 30 && x > b.x) { row += 1; x = b.x; y += 21; }
          if (row > 2) break;
          const facts = [`${i.item} (${i.chunk})`, `${i.state} for ${ago(i.since, now())}`, i.branch && `branch ${i.branch}`, i.sha && `sha ${i.sha}`].filter(Boolean).join('\n');
          const m = s('g', { class: 'dmark s-' + i.state + (picked.has(i.item) ? ' hl' : ''), 'data-item': i.item, 'data-chunk': i.chunk, 'data-at': node, role: 'button', tabindex: 0 },
            s('rect', { x, y, width: w, height: 18, rx: 9 }), s('circle', { cx: x + 9, cy: y + 9, r: 4 }), sText({ x: x + 17, y: y + 13, class: 'dmarkword' }, word),
            sTitle(facts));
          // Delta 2026-12-24 (T-0240): the branch name is marked, so the page can show what it is for. Set here, not through s(): a browser refuses dataset['branch-facts'].
          if (i.branch) Object.assign(m.dataset, { branch: i.branch, branchFacts: facts });
          on(m, 'click', (ev) => { ev.stopPropagation?.(); if (dragged) return; picked = new Set([i.item]); select(node); });
          marks.push(m); x += w + 4;
        }
      }
      world.replaceChildren(defs, ...bands, ...links, ...edges, ...nodes, ...marks);
      setView(view);
      const n = (v.items ?? []).length;
      status.textContent = note || (v.error ? `State file unreadable: ${v.error}` : v.missing ? 'No state file yet: the release loop writes it (scripts/pipeline-state.mjs)'
        : v.graphs.every((g) => g.nodes.every((x) => x.does === undefined)) ? 'Items in the pipeline: -' // Delta 2026-12-25 (T-0256): a guest is not told, which is not 0
        : `${n} item${n === 1 ? '' : 's'} in the pipeline${red.nodes.length ? `, ${red.nodes.length} red` : ''}${v.updatedAt ? `, updated ${ago(v.updatedAt, now())} ago` : ''}`);
      if (panelFor && !panel.hidden) fillPanel(panelFor);
    }

    // Click focus: the node is picked out and its panel opens. The panel closes on Esc or a click outside it.
    // Only the classes change, so the node under the pointer stays the same element and a double click still lands.
    function restyle() {
      for (const n of world.querySelectorAll('[data-node]')) n.classList.toggle('focus', n.dataset.node === focus);
      for (const m of world.querySelectorAll('[data-item]')) m.classList.toggle('hl', picked.has(m.dataset.item));
    }
    function select(id) {
      focus = id; restyle(); fillPanel(id); panel.hidden = false;
      overlay?.open(panel, { close: () => { panel.hidden = true; panelFor = null; } });
    }
    function jumpTo(id) { picked = new Set(); select(id); centreOn(id); }

    function fillPanel(id) {
      const place = panelFor === id ? panelBody.scrollTop : 0; // Δ 2026-12-22 (T-0218): the same step keeps its scroll place over a refresh
      panelFor = id; const b = L.nodes.get(id); const graph = data.graphs.find((g) => g.id === b.graph);
      const items = order(data.items ?? []).filter((i) => i.node === id); const runs = (data.runs ?? {})[id] ?? [];
      const row = (label, value) => (value === undefined || value === null || value === '' ? [] : [h('dt', { textContent: label }), h('dd', {}, value)]); // Delta 2026-12-25 (T-0256): a guest's step has no text of its own: no empty rows
      const linkTo = (name, url) => (web(url) ? (() => { const a = h('a', { target: '_blank', rel: 'noopener noreferrer', textContent: name }); a.setAttribute('href', url); return a; })() : h('span', { className: 'dpath', title: url, textContent: `${name}: ${url}` }));
      const allLinks = [...Object.entries(b.links ?? {}), ...items.flatMap((i) => Object.entries(i.links ?? {}))];
      const close = h('button', { type: 'button', className: 'dbtn', textContent: 'Close', ariaLabel: 'Close panel' });
      on(close, 'click', () => (overlay ? overlay.close(panel) : (panel.hidden = true)));
      const branchSpan = (name) => { const x = h('span', { dataset: { branch: name }, textContent: name }); x.setAttribute('tabindex', '0'); return x; }; // T-0240
      const nowHere = items.length ? h('ul', { className: 'ditems' }, ...items.map((i) => {
        const t = i.ticket ? h('button', { type: 'button', className: 'link dticket', textContent: i.ticket, title: 'Open ' + i.ticket }) : '';
        if (t) on(t, 'click', async () => { await overlay?.close(panel); openTicket(i.ticket); });
        return h('li', { className: picked.has(i.item) ? 'hl' : '' }, h('b', { textContent: i.item }), ` · ${i.chunk} `, h('span', { className: 'dpill s-' + i.state, textContent: i.state }), ` for ${ago(i.since, now())} `, t,
          i.branch || i.sha ? h('div', { className: 'dpath' }, i.branch ? branchSpan(i.branch) : '', i.branch && i.sha ? ` @ ${i.sha}` : i.sha ?? '') : '');
      })) : h('div', { className: 'muted', textContent: 'Nothing here now.' });
      const runList = runs.length ? h('ol', { className: 'druns' }, ...runs.map((r) => h('li', {}, h('span', { className: 'muted', textContent: new Date(r.at).toLocaleString() }), ` ${r.item} · ${r.chunk} `, h('span', { className: 'dpill s-' + r.state, textContent: r.state }))))
        : h('div', { className: 'muted', textContent: 'No runs recorded yet.' });
      let go = '';
      if (b.jump) { go = h('button', { type: 'button', className: 'dbtn go', textContent: `Go to ${data.graphs.find((g) => g.id === L.nodes.get(b.jump).graph).title}` }); on(go, 'click', () => jumpTo(b.jump)); }
      panelBody.replaceChildren(
        h('header', { className: 'dphead' }, h('div', {}, h('div', { className: 'muted', textContent: graph.title }), h('h3', { textContent: b.label })), close),
        h('dl', {}, ...row('What it does', b.does), ...row('Owner', b.owner), ...row('Inputs', b.inputs), ...row('Outputs', b.outputs), ...row('Command or file', b.command && h('code', { textContent: b.command }))),
        go, ...(b.does === undefined ? [] : [h('h4', { textContent: 'Now here' }), nowHere, h('h4', { textContent: 'Last 5 runs' }), runList,
        h('h4', { textContent: 'Links' }), allLinks.length ? h('div', { className: 'dlinks' }, ...allLinks.map(([k, u]) => linkTo(k, u))) : h('div', { className: 'muted', textContent: 'None yet.' })]));
      panelBody.scrollTop = place;
    }

    // Zoom and pan: wheel, double click (in), right click (back out), drag with one pointer, pinch with two.
    const pt = (ev) => { const z = size(); return [ev.clientX - z.left, ev.clientY - z.top]; };
    on(stage, 'wheel', (ev) => { ev.preventDefault?.(); setView(zoomAt(view, Math.exp(-(ev.deltaY || 0) * 0.0015), ...pt(ev))); });
    on(stage, 'dblclick', (ev) => { ev.preventDefault?.(); undo.push(view); setView(zoomAt(view, 2, ...pt(ev))); });
    on(stage, 'contextmenu', (ev) => { ev.preventDefault?.(); setView(undo.length ? undo.pop() : zoomAt(view, 0.5, ...pt(ev))); });
    const pointers = new Map(); let dragged = false; let moved = 0;
    const gap = () => { const [a, b] = [...pointers.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
    on(stage, 'pointerdown', (ev) => { pointers.set(ev.pointerId, pt(ev)); if (pointers.size === 1) { moved = 0; dragged = false; } });
    on(stage, 'pointermove', (ev) => {
      const was = pointers.get(ev.pointerId); if (!was) return; const p = pt(ev);
      if (pointers.size === 1) { moved += Math.hypot(p[0] - was[0], p[1] - was[1]); if (moved > 4) dragged = true; pointers.set(ev.pointerId, p); setView({ ...view, x: view.x + p[0] - was[0], y: view.y + p[1] - was[1] }); return; }
      const before = gap(); pointers.set(ev.pointerId, p); const after = gap(); dragged = true;
      const [a, b] = [...pointers.values()]; if (before > 0) setView(zoomAt(view, after / before, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2));
    });
    const lift = (ev) => { pointers.delete(ev.pointerId); if (!pointers.size) setTimeout(() => { dragged = false; }, 0); };
    on(stage, 'pointerup', lift); on(stage, 'pointercancel', lift);

    let fitted = false;
    async function load() {
      let v; try { v = await api('GET', '/api/pipeline'); } catch (e) { status.textContent = 'Could not read the pipeline: ' + e.message; return; }
      data = v; note = ''; draw(); if (!fitted) { fitted = true; fit(); }
    }
    // Open on an item: a ticket key, item name or branch. Its node is focused and its marker picked out.
    async function show(key) {
      await load(); if (!data) return;
      const hits = (data.items ?? []).filter((i) => [i.ticket, i.item, i.branch].includes(key));
      if (!hits.length) { picked = new Set(); note = `${key} is not in the pipeline now`; draw(); return; }
      picked = new Set(hits.map((i) => i.item)); select(hits[0].node); centreOn(hits[0].node);
    }
    let stop = null;
    return { el, load, show, fit, focused: () => focus, view: () => ({ ...view }),
      start() { fitted = false; if (!stop) stop = schedule(() => load(), refreshMs); return load(); },
      stopPolling() { stop?.(); stop = null; },
      destroy() { stop?.(); stop = null; overlay?.forget(panel); } };
  }
  root.DeskDeploy = { mount, layout, zoomAt, fitView, orderer, edgePath, ZOOM_MIN, ZOOM_MAX };
})(globalThis);

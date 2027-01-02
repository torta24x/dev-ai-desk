// Delta 2026-12-30 (T-0396, owner "slightly more spacious, isolated, so that things are readable"): the roomy card of the Board.
// Compact stays DeskPanel.tile (panel.js is not touched); this file builds the second card, reads and saves the per-person look
// (density and Card fields), patches the agent id on cards that stand, and wires the Card fields menu and the density buttons.
// A plain script (no build step): the page and the tests both read globalThis.DeskCard. DOM by createElement and textContent only.
(function (root) {
  const FIELDS = Object.freeze([['type', 'Type'], ['repo', 'Repo'], ['priority', 'Priority'], ['branch', 'Branch'], ['agent', 'Agent'], ['age', 'Age'], ['test', 'Test result'], ['shots', 'Shots']]
    .map(([key, label]) => Object.freeze({ key, label })));
  const NAMES = FIELDS.map((f) => f.key);
  const GUEST_NO = ['test', 'shots']; // a guest's board answer does not carry these
  const DEFAULTS = Object.freeze({ density: 'comfortable', fields: Object.freeze(['type', 'repo', 'priority', 'agent', 'age']) });
  const DENSITIES = ['comfortable', 'compact'];
  const panel = () => root.DeskPanel; // read when called, never at load

  // ---- the person's look ----
  const keyFor = (viewer) => `desk-board:${viewer || 'anyone'}`;
  const plain = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
  function load(storage, viewer, { guest = false } = {}) {
    let raw = null; try { raw = storage?.getItem?.(keyFor(viewer)) ?? null; } catch { raw = null; }
    let s = null; try { s = raw == null ? null : JSON.parse(raw); } catch { s = null; }
    if (!plain(s)) s = {};
    const density = DENSITIES.includes(s.density) ? s.density : DEFAULTS.density;
    let fields = Array.isArray(s.fields) ? [...new Set(s.fields.filter((k) => NAMES.includes(k)))] : [...DEFAULTS.fields];
    if (guest) fields = fields.filter((k) => !GUEST_NO.includes(k));
    return { density, fields };
  }
  function save(storage, viewer, s) {
    try { storage?.setItem?.(keyFor(viewer), JSON.stringify({ density: s.density, fields: s.fields })); } catch { /* the pick then lives for this page only */ }
  }

  // ---- what the card says ----
  const PRIORITY = new Map(Object.entries({ p0: ['highest', 'Highest'], urgent: ['highest', 'Highest'], p1: ['high', 'High'], high: ['high', 'High'], p2: ['medium', 'Medium'], normal: ['medium', 'Medium'], medium: ['medium', 'Medium'], p3: ['low', 'Low'], low: ['low', 'Low'] })); // a Map: a word such as "constructor" is no key
  function priorityOf(word) {
    const stored = typeof word === 'string' || typeof word === 'number' ? String(word).trim() : ''; const hit = PRIORITY.get(stored.toLowerCase());
    return hit ? { level: hit[0], label: hit[1], stored } : { level: null, label: stored, stored };
  }
  const TYPES = new Map(Object.entries({ feature: 'feature', bug: 'bug', 'bug fix': 'bug', bugfix: 'bug', fix: 'bug', doc: 'docs', docs: 'docs', chore: 'chore' }));
  const typeOf = (t) => {
    for (const w of [t?.fields?.taskType, t?.category]) { const k = typeof w === 'string' ? w.trim().toLowerCase() : ''; if (TYPES.has(k)) return TYPES.get(k); }
    return null;
  };
  // The flow answer is { nodes, edges, ... }: a live agent is a node with a ticket, state active, and a name that is not away.
  function agentsOf(flow) {
    const out = new Map(); const seen = new Set();
    for (const n of Array.isArray(flow?.nodes) ? flow.nodes : []) {
      if (!n || !n.agentId || !n.ticket || n.state !== 'active' || !n.who?.id || n.who.away || seen.has(n.agentId)) continue;
      seen.add(n.agentId); const list = out.get(n.ticket) ?? []; list.push({ id: String(n.who.id), name: n.who.name == null ? '' : String(n.who.name) }); out.set(n.ticket, list);
    }
    for (const list of out.values()) list.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    return out;
  }
  // "D4", "D4 +1" while an agent runs on the ticket; "You" when the next move is the owner's; nothing for running 0.
  function avatarOf(t, v, agents) {
    const ids = v.running > 0 ? [...(agents?.get?.(t.key) ?? [])].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)) : [];
    if (ids.length) return { text: ids.length > 1 ? `${ids[0].id} +${ids.length - 1}` : ids[0].id, title: ids.map((a) => (a.name && a.name !== a.id ? `${a.id} ${a.name}` : a.id)).join(', '), you: false };
    return v.blocked || t.status === 'waiting_owner' ? { text: 'You', title: 'Next move is yours', you: true } : null;
  }
  const repoOf = (t) => {
    const s = typeof t?.repo === 'string' ? t.repo.trim() : ''; if (!s || s.toLowerCase() === 'none') return null;
    let h = 0; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) % 997;
    return { name: s, tone: h % 6 };
  };
  const PIC = /\.(png|jpe?g|webp)$/i;
  function view(t, { now = Date.now(), guest = false, column = '', agents = null, decide = null } = {}) {
    const D = panel(); const v = D.tileView(t, now, guest, decide);
    const status = [];
    if (v.blocked) status.push({ kind: 'blocked', text: v.blockTitle, title: v.blockTitle });
    else if (t.status === 'waiting_owner') status.push({ kind: 'waiting', text: 'Waiting on you', title: 'Waiting on you' });
    if (v.auto) status.push({ kind: 'auto', text: v.auto.reason, title: v.auto.title, hold: v.auto.hold });
    const testing = guest ? null : D.testingOf(t);
    const list = guest ? null : D.shotList(t);
    const shots = list ? list.served.length + list.inline.length + list.named.filter((x) => PIC.test(String(x.text ?? '').trim())).length : 0;
    return { ...v, foreign: column && t.status !== column ? v.state : '', type: typeOf(t), repo: repoOf(t), priority: priorityOf(t.priority).label ? priorityOf(t.priority) : null,
      avatar: avatarOf(t, v, agents), status, test: testing ? { head: testing.head, tone: testing.tone, state: testing.state } : null, shots };
  }

  // ---- the node ----
  const mk = (document) => (tag, props = {}, ...kids) => { const n = document.createElement(tag); Object.assign(n, props); for (const k of kids) if (k !== '' && k != null) n.append(k); return n; };
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const SAID = new Set();
  // One bad ticket never takes the Board down: a card that cannot be built is a plain one with the key and the name as text.
  function card(document, t, opts = {}) {
    try { return build(document, t, opts); } catch (e) {
      const key = String(t?.key ?? ''); if (!SAID.has(key)) { SAID.add(key); try { console.error(`board card ${key}`); } catch { /* no console */ } } // once per ticket; the ticket's text is never logged
      const read = (f) => { try { return f(); } catch { return undefined; } };
      const blocked = Boolean(read(() => t.fields.blocker)); const you = !blocked && read(() => t.status) === 'waiting_owner';
      const el = mk(document); const n = el('div', { className: 'card' + (blocked ? ' blocked' : you ? ' you' : ''), tabIndex: 0, role: 'button', title: 'Not all details could be drawn' },
        el('div', { className: 'jrow jhead' }, el('span', { className: 'ctitle jtitle', textContent: read(() => (typeof t.name === 'string' ? t.name : '')) ?? '' })), el('div', { className: 'jrow jfoot' }, el('span', { className: 'id', textContent: key })));
      n.dataset.key = key; n.setAttribute('aria-label', key); return n;
    }
  }
  function build(document, t, opts = {}) {
    const { now = Date.now(), column = '', agents = null, branchHover = false, branchNames = () => [] } = opts; const guest = Boolean(typeof opts.guest === 'function' ? opts.guest() : opts.guest);
    const fields = Array.isArray(opts.fields) ? opts.fields : [...DEFAULTS.fields]; const has = (k) => fields.includes(k) && !(guest && GUEST_NO.includes(k));
    const v = view(t, { now, guest, column, agents, decide: opts.decide }); const el = mk(document);
    const chips = [];
    const chip = (cls, text, title, data) => { const c = el('span', { className: `jchip ${cls}`, textContent: text, title }); for (const [k, x] of Object.entries(data ?? {})) c.dataset[k] = x; return c; };
    if (v.foreign) chips.push(chip('cstate jforeign', v.foreign, v.foreign));
    if (v.pause) chips.push(chip('jpause', 'Pause requested', 'Pause requested'));
    if (has('type') && v.type) chips.push(chip('jtype', cap(v.type), `Type: ${v.type}`, { type: v.type }));
    if (has('repo') && v.repo) chips.push(chip('jrepo', v.repo.name, `Repo: ${v.repo.name}`, { tone: String(v.repo.tone) }));
    if (has('priority') && v.priority?.label) chips.push(chip('jprio', v.priority.label, `Priority: ${v.priority.stored}`, v.priority.level ? { level: v.priority.level } : {}));
    if (has('test') && v.test) chips.push(chip('jtest', v.test.head, v.test.head, { tone: v.test.tone || 'none' }));
    if (has('shots') && v.shots > 0) chips.push(chip('jshots', String(v.shots), `${v.shots} picture${v.shots === 1 ? '' : 's'}`));
    const branch = has('branch') && v.branch ? el('span', { className: 'cbranch', textContent: v.branch.short, title: v.branch.full }) : '';
    if (branch && branchHover) { const names = branchNames(v.branch.full) ?? []; if (names.length === 1 && names[0] === v.branch.full) branch.dataset.branch = v.branch.full; }
    const lines = v.status.map((s) => {
      if (s.kind === 'blocked') { const m = el('span', { className: 'cmark', title: s.title }); m.dataset.mark = 'blocked'; return el('div', { className: 'jstat jblocked', title: s.title }, m, el('span', { className: 'jtext', textContent: s.text })); }
      if (s.kind === 'waiting') return el('div', { className: 'jstat jwait', title: s.title }, el('span', { className: 'jwaiticon' }), el('span', { className: 'jtext', textContent: s.text }));
      return el('div', { className: 'jstat jauto' }, el('span', { className: 'cauto' + (s.hold ? ' hold' : ''), textContent: s.text, title: s.title }));
    });
    // Delta 2027-01-02 (T-0450): the way to the decision page, the last status line
    const mark = panel().decideMark?.(document, v.decide, t.key); if (mark) lines.push(el('div', { className: 'jstat jdecide' }, mark));
    const right = [];
    if (v.running) right.push(el('span', { className: 'crun', textContent: `running ${v.running}`, title: `${v.running} running` }));
    if (has('agent')) { const a = v.avatar; right.push(el('span', { className: 'jwho' + (a?.you ? ' you' : ''), textContent: a ? a.text : '', title: a ? a.title : '', hidden: !a })); }
    if (has('age') && v.age) right.push(el('span', { className: 'cage', textContent: v.age.text, title: v.age.title }));
    const node = el('div', { className: 'card' + (v.blocked ? ' blocked' : t.status === 'waiting_owner' ? ' you' : '') + (v.running ? ' running' : ''), tabIndex: 0, role: 'button', title: 'Click to open. Hover or press Space for a quick look.' },
      v.title ? el('div', { className: 'jrow jhead' }, el('span', { className: 'ctitle jtitle', textContent: v.title, title: v.title })) : '',
      chips.length ? el('div', { className: 'jrow jchips' }, ...chips) : '',
      branch ? el('div', { className: 'jrow jbranch' }, branch) : '',
      lines.length ? el('div', { className: 'jrow jstatus' }, ...lines) : '',
      el('div', { className: 'jrow jfoot' }, el('span', { className: 'id', textContent: v.key }), right.length ? el('span', { className: 'jright' }, ...right) : ''));
    node.dataset.key = t.key; node.setAttribute('aria-label', v.label); return node;
  }

  // The agent id arrives a little after the board does: only the small slot of each card is written, and only where the value differs.
  function patchAgents(board, tickets, agents, { now = Date.now(), guest = false } = {}) {
    const byKey = new Map((tickets ?? []).map((t) => [t.key, t])); let changed = 0;
    for (const c of board?.querySelectorAll?.('.card') ?? []) {
      const t = byKey.get(c.dataset?.key); const slot = c.querySelector?.('.jwho'); if (!t || !slot) continue;
      let a; try { a = avatarOf(t, panel().tileView(t, now, guest), agents); } catch { continue; } const text = a ? a.text : '', title = a ? a.title : '', cls = 'jwho' + (a?.you ? ' you' : ''), hide = !a;
      let hit = false;
      if (slot.textContent !== text) { slot.textContent = text; hit = true; }
      if (slot.title !== title) { slot.title = title; hit = true; }
      if (slot.className !== cls) { slot.className = cls; hit = true; }
      if (Boolean(slot.hidden) !== hide) { slot.hidden = hide; hit = true; }
      if (hit) changed++;
    }
    return changed;
  }

  // ---- the bar: the Card fields menu and the density buttons ----
  function mountBar(document, bar, { get, set, guest = false, redraw = () => {} }) {
    const win = document.defaultView ?? root; const el = mk(document);
    const isGuest = () => Boolean(typeof guest === 'function' ? guest() : guest); // the page may hand a function: the person can switch with "I am"
    const find = (id) => bar.querySelector?.(`[id="${id}"]`) ?? null;
    let btn = find('fieldsBtn');
    if (!btn) { btn = el('button', { textContent: 'Card fields' }); btn.setAttribute('id', 'fieldsBtn'); btn.setAttribute('type', 'button'); const after = find('filtBtn'); if (after?.parentNode === bar && after.nextSibling) bar.insertBefore(btn, after.nextSibling); else bar.append(btn); }
    btn.setAttribute('aria-haspopup', 'menu'); btn.setAttribute('aria-expanded', 'false');
    let seg = find('densSeg');
    if (!seg) {
      seg = el('span'); seg.setAttribute('id', 'densSeg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Density');
      seg.append(...[['comfortable', 'Comfortable'], ['compact', 'Compact']].map(([d, w]) => { const b = el('button', { textContent: w }); b.setAttribute('type', 'button'); b.dataset.density = d; return b; }));
      bar.insertBefore(seg, btn.nextSibling ?? null);
    }
    const dens = () => [...(seg.querySelectorAll?.('button') ?? [])];
    let menu = null; let rows = [];
    const names = () => NAMES.filter((k) => !(isGuest() && GUEST_NO.includes(k)));
    const closeMenu = () => {
      if (!menu) return; const m = menu; menu = null; rows = []; const back = m.contains(document.activeElement);
      root.DeskOverlay?.forget?.(m); m.remove(); btn.setAttribute('aria-expanded', 'false'); if (back) btn.focus();
    };
    const tick = (row, key) => {
      const s = get(); const on = s.fields.includes(key);
      set({ ...s, fields: NAMES.filter((k) => (k === key ? !on : s.fields.includes(k))) }); row.setAttribute('aria-checked', String(!on)); redraw();
    };
    const openMenu = () => {
      if (menu || btn.disabled) return;
      menu = document.createElement('div'); menu.className = 'menu floating jmenu'; menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', 'Card fields'); menu.setAttribute('id', 'fieldsMenu');
      const keys = names();
      rows = keys.map((key) => {
        const r = document.createElement('button'); r.setAttribute('type', 'button'); r.setAttribute('role', 'menuitemcheckbox'); r.setAttribute('tabindex', '-1'); r.dataset.field = key;
        r.setAttribute('aria-checked', String(get().fields.includes(key))); r.textContent = FIELDS.find((f) => f.key === key).label;
        r.addEventListener('click', () => tick(r, key)); return r;
      });
      menu.addEventListener('keydown', (ev) => {
        if (ev.key === 'Tab') { closeMenu(); return; }
        if (ev.key === 'Escape') { ev.preventDefault?.(); ev.stopPropagation?.(); closeMenu(); return; }
        const i = rows.indexOf(rows.includes(ev.target) ? ev.target : document.activeElement);
        if (ev.key === ' ' || ev.key === 'Enter') { ev.preventDefault?.(); if (i >= 0) tick(rows[i], keys[i]); return; }
        const to = { ArrowDown: (i + 1) % rows.length, ArrowUp: (i <= 0 ? rows.length : i) - 1, Home: 0, End: rows.length - 1 }[ev.key];
        if (to === undefined) return; ev.preventDefault?.(); rows[to].focus();
      });
      menu.addEventListener('keyup', (ev) => { if (ev.key === ' ') ev.preventDefault?.(); }); // a button would click on the key coming up
      menu.append(...rows); document.body.append(menu);
      const r = btn.getBoundingClientRect(), wide = menu.getBoundingClientRect().width;
      menu.style.setProperty('top', `${r.bottom + 4}px`); menu.style.setProperty('left', `${Math.max(8, Math.min(r.left, (win.innerWidth || 1920) - wide - 8))}px`);
      root.DeskOverlay?.open?.(menu, { close: closeMenu, anchor: btn });
      btn.setAttribute('aria-expanded', 'true'); rows[0]?.focus();
    };
    btn.addEventListener('click', () => { if (menu) closeMenu(); else openMenu(); });
    btn.addEventListener('keydown', (ev) => { if (ev.key === 'ArrowDown' && !menu) { ev.preventDefault?.(); openMenu(); } });
    for (const b of dens()) b.addEventListener('click', () => { const d = b.dataset.density; const s = get(); if (s.density === d) return; set({ ...s, density: d }); sync(); redraw(); });
    function sync() {
      const s = get(); const compact = s.density === 'compact';
      for (const b of dens()) b.setAttribute('aria-pressed', String(b.dataset.density === s.density));
      if (compact) { btn.disabled = true; btn.setAttribute('disabled', ''); btn.title = 'Comfortable only'; closeMenu(); } else { btn.disabled = false; btn.removeAttribute('disabled'); btn.title = ''; }
      for (const r of rows) r.setAttribute('aria-checked', String(s.fields.includes(r.dataset.field)));
    }
    sync();
    return { sync };
  }

  root.DeskCard = { FIELDS, DEFAULTS, keyFor, load, save, priorityOf, typeOf, agentsOf, avatarOf, view, card, patchAgents, mountBar };
})(globalThis);

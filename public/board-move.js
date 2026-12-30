// Delta 2026-12-30 (T-0396, owner: "When moving a board or task, author should have the animation"): the slide of a Board card.
// A plain script (no build step): the page calls DeskMove through globalThis and works with it missing. No timer, no request, no scroll,
// no class. plan() reads the old boxes before a draw; play() reads the new ones after it and starts Web Animations (fill none: each one
// ends by itself). A browser without animate or matchMedia, reduced motion, a hidden tab, or a board not on screen gives null: a plain draw.
(function (root) {
  const EASE = 'cubic-bezier(.2,.8,.4,1)', FADE_MS = 150, NEAR = 32;
  const finite = (n) => Number.isFinite(n);
  const box = (r) => (r ? { left: r.left, top: r.top, width: r.width, height: r.height } : null);
  const meets = (b, w) => b.left < w.right && b.left + b.width > w.left && b.top < w.bottom && b.top + b.height > w.top;
  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

  function create({ win, document, ms = 180, cap = 12 } = {}) {
    let running = [];
    const cancel = () => { const list = running; running = []; for (const a of list) { try { a.cancel(); } catch { /* already over */ } } };
    const can = () => {
      try {
        if (!win || !document || document.hidden) return false;
        if (typeof win.matchMedia !== 'function' || win.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
        return typeof win.Element?.prototype?.animate === 'function';
      } catch { return false; }
    };
    const cards = (board) => { const out = []; for (const col of Array.from(board?.children ?? [])) { const list = Array.from(col.children ?? []).filter((c) => c.dataset?.key); out.push({ col, status: col.dataset?.status, list }); } return out; };
    const windowOf = (board) => {
      const s = board.closest?.('.dbody')?.getBoundingClientRect?.();
      return s && finite(s.top) ? { top: s.top, bottom: s.bottom, left: s.left, right: s.right } : { top: 0, bottom: win.innerHeight, left: 0, right: win.innerWidth };
    };

    // plan: dataset first. A mover = a drawn card whose column differs from nextCols. A key not in nextCols is left out.
    function plan(board, nextCols, letGo) {
      try {
        if (!board || typeof nextCols?.get !== 'function' || !can()) return null;
        const cols = cards(board); const movers = []; const touched = new Set();
        for (const c of cols) for (const el of c.list) { const to = nextCols.get(el.dataset.key); if (to !== undefined && to !== c.status) { movers.push(el); touched.add(c.status); touched.add(to); } }
        if (!movers.length || movers.length > cap) return null;
        const keys = new Set(movers.map((m) => m.dataset.key));
        const boxes = new Map(); const rd = (el) => { const k = el.dataset.key; if (!boxes.has(k)) boxes.set(k, box(el.getBoundingClientRect())); return boxes.get(k); };
        for (const m of movers) rd(m);
        if (![...boxes.values()].some((b) => b && (b.width > 0 || b.height > 0))) return null; // Activity is in front: all boxes are 0
        // the neighbours: the cards of a touched column that are in the window, from the mover down. Both kinds of column are searched for
        // their first card in sight (about log2 reads), one card before it; a column a card only leaves starts no higher than its first mover. Forward until the window ends.
        const win = windowOf(board); const to = new Set(movers.map((m) => nextCols.get(m.dataset.key)));
        for (const c of cols) {
          if (!touched.has(c.status)) continue;
          let lo = 0, hi = c.list.length; while (lo < hi) { const mid = (lo + hi) >> 1; const b = rd(c.list[mid]); if (b && b.top + b.height <= win.top) lo = mid + 1; else hi = mid; }
          let i = Math.max(0, lo - 1); if (!to.has(c.status)) i = Math.max(i, c.list.findIndex((el) => keys.has(el.dataset.key))); // cards above a mover that leaves do not move
          let n = 0; for (; i < c.list.length && n < NEAR; i++) { const el = c.list[i]; if (keys.has(el.dataset.key)) continue; const had = boxes.has(el.dataset.key); const b = rd(el); if (!had) n++; if (b && b.top >= win.bottom) break; }
        }
        if (letGo && keys.has(letGo.key) && finite(letGo.left) && finite(letGo.top)) { const b = boxes.get(letGo.key); if (b) boxes.set(letGo.key, { ...b, left: letGo.left, top: letGo.top }); }
        return { boxes, movers: keys, win };
      } catch { return null; }
    }

    // play: all reads first, then all animate calls. Returns how many animations started.
    function play(board, rec) {
      if (!rec || !can()) return 0;
      try {
        const fresh = new Map(); const nodes = new Map();
        for (const c of cards(board)) for (const el of c.list) { const k = el.dataset.key; if (rec.boxes.has(k)) nodes.set(k, el); }
        for (const [k, el] of nodes) fresh.set(k, box(el.getBoundingClientRect()));
        const todo = [];
        for (const [k, el] of nodes) {
          const o = rec.boxes.get(k); const n = fresh.get(k); if (!o || !n) continue;
          const dx = o.left - n.left, dy = o.top - n.top;
          if (!rec.movers.has(k)) { if (Math.abs(dy) >= 1 && (meets(o, rec.win) || meets(n, rec.win))) todo.push([el, [{ transform: `translate(0px, ${dy}px)` }, { transform: 'translate(0px, 0px)' }], ms]); continue; }
          const oIn = meets(o, rec.win), nIn = meets(n, rec.win);
          if (!oIn && !nIn) continue;
          if (!oIn) { todo.push([el, [{ opacity: 0 }, { opacity: 1 }], FADE_MS]); continue; }
          if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
          let ex = 0, ey = 0;
          if (!nIn) { ex = clamp(n.left, rec.win.left - n.width, rec.win.right + n.width) - n.left; ey = clamp(n.top, rec.win.top - n.height, rec.win.bottom + n.height) - n.top; }
          todo.push([el, [{ transform: `translate(${dx}px, ${dy}px)`, zIndex: 2 }, { transform: `translate(${ex}px, ${ey}px)`, zIndex: 2 }], ms]);
        }
        for (const [el, kf, dur] of todo) {
          const a = el.animate(kf, { duration: dur, easing: EASE }); if (a) running.push(a);
        }
        return todo.length;
      } catch { return 0; }
    }
    return { plan, play, cancel };
  }
  root.DeskMove = { create };
})(globalThis);

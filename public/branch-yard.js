// Delta 2026-12-23 (T-0208, 3D view, W2b): the 3D view of the Branches page: every branch is a carriage on its own level track in a rail yard.
// Owner 12-22: "redo teh dev desk branxh as more 3d and more understndable"; "use more meuted color for backround".
// branch-yard-plan.js says where everything stands, branch-yard-solids.js draws the solids; here they come together with the text (HTML, level with its
// track), and a carriage eases from the place it had before a refresh. branch-progress.js alone says what a branch is; the words are those of Stages.
// Drawing only: branches.js listens for clicks and keys and keeps the choices, branch-zoom.js moves the picture. Text goes in with textContent.
import { KIND_WORDS } from './branch-cats.js';
import { kindMark, kindOf } from './branch-dial.js';
import { KEY_SHAPES } from './branch-progress.js';
import { yardLayout } from './branch-yard-plan.js';
import { yardParts } from './branch-yard-solids.js';

const SVG = 'http://www.w3.org/2000/svg';
const TAU = 220; const SNAP = 0.5; const LONGEST = 50; // ms and px: how fast a carriage follows, when it stands, the most time one frame may count for
const FADE = 200; // ms: gate and lamp, when the carriage has arrived
// The signs before the sentence, as in Stages (branch-lanes.js); the check is for what is finished.
const SIGNS = { check: 'M-5 .4L-1.6 3.8L5.2 -3.6', bad: 'M-4.6 -4.6H4.6V4.6H-4.6Z', stuck: 'M0 -5.6L5.6 4.4H-5.6Z', run: 'M0 -4A4 4 0 1 1 0 4A4 4 0 1 1 0 -4Z', dot: 'M0 -4A4 4 0 1 1 0 4A4 4 0 1 1 0 -4Z' };
const TONES = { bad: 'bad', stuck: 'stuck', run: 'run', good: 'check' };
const CAMERA = ['M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z', 'M12 10a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'];
const RUNS = new WeakMap(); // kept places -> stop the loop of the drawing before
const KEY = 40; // px under the platforms for the key
// The page takes the yard away: the carriages of the yard with these kept places stop where they are.
export const stopYard = (kept) => { RUNS.get(kept)?.(); };

// view: { now }; rows: as drawDial takes them. opts: { document, win, width, height, hue(project), open: the id in the window, groupBy: 'project' | 'action',
//   folded: the Set of the folded platforms, onFold(key, folded): the page keeps it and draws again, finished: the number of "Finished n",
//   kept: Map id -> place on the track as a share of its length. This file writes the places; the page keeps the Map and drops the rows that are gone. }
// Gives the box. The label of a row has data-key "b:<id>", the head of a platform "g:<id>" (the group; ":2" and on for its next parts, which fold with it).
export function drawYard(view, rows, opts = {}) {
  const document = opts.document ?? globalThis.document; const win = opts.win ?? globalThis; const clock = globalThis.performance; const began = clock.now(); const kept = opts.kept ?? new Map(); stopYard(kept);
  const lay = yardLayout(rows, { width: opts.width, height: opts.height, now: view.now ?? Date.now(), groupBy: opts.groupBy ?? 'action', folded: opts.folded ?? new Set(), finished: opts.finished ?? null }); const parts = yardParts(document, lay);
  const still = win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true || typeof win.requestAnimationFrame !== 'function';
  const el = (tag, cls, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; n.append(...kids.filter((x) => x != null && x !== '')); return n; };
  const s = (tag, attrs, ...kids) => { const n = document.createElementNS(SVG, tag); for (const [a, v] of Object.entries(attrs)) n.setAttribute(a, String(v)); n.append(...kids); return n; };
  const icon = (cls, box, ...ds) => s('svg', { class: cls, viewBox: box, 'aria-hidden': 'true' }, ...ds.map((d) => s('path', { d })));
  const place = (n, spot) => { for (const side of ['left', 'top', 'width', 'height']) if (spot[side] != null) n.style.setProperty(side, `${spot[side]}px`); return n; };
  const button = (cls, key, ...kids) => { const b = el('button', cls, ...kids); b.setAttribute('type', 'button'); b.dataset.key = key; return b; };
  const hue = (project) => `var(--bh${(((opts.hue?.(project) ?? 0) % 8) + 8) % 8})`; const byAction = (opts.groupBy ?? 'action') === 'action';
  // A name stays on one line. When it is too long its middle goes ("..." by the style), so its end stands apart: the last 12 letters or so, from a "/", "-" or "_" where one is near. The full name stays in the page.
  const nameOf = (text) => {
    const all = String(text); let end = ''; if (all.length > 24) end = [12, 13, 11, 14, 10, 15, 9, 16, 8].map((n) => all.slice(-n)).find((w) => /[/_-]/.test(all.at(-w.length - 1)) && !/^[/_-]/.test(w)) ?? all.slice(-12);
    const n = el('span', 'byname', el('span', 'bynamestart', all.slice(0, all.length - end.length)), end ? el('span', 'bynameend', end) : null); n.title = all; return n;
  };

  const labelOf = (t) => {
    const { row, say } = t; const kind = kindOf(row); const mark = el('span', 'bykind', kindMark(document, kind, `--bc-${kind}`)); mark.title = KIND_WORDS[kind]; const sign = say.tone === 'good' && say.next ? 'dot' : TONES[say.tone];
    const lacks = row.shots?.state === 'missing' && row.state !== 'merged'; const pictures = !lacks ? '' : row.shots.have > 0 ? `${row.shots.have} of ${row.shots.need} screenshots` : 'No screenshot yet'; let camera = null; if (lacks) { camera = el('span', 'bycam', icon('byicon', '0 0 24 24', ...CAMERA)); camera.title = pictures; }
    const project = byAction ? el('span', 'byproj2', row.repo) : null; project?.style.setProperty('--p', hue(row.repo));
    const line = el('span', 'bysay', sign ? icon('bytone', '-9 -9 18 18', SIGNS[sign]) : null, el('span', 'bystate', say.next ? `${say.state}. ` : say.text), say.next ? el('span', 'bynext', 'Next: ', el('b', '', say.next)) : null); line.dataset.tone = String(say.tone ?? 'none'); line.dataset.sign = sign ?? 'none'; line.title = say.cannot ?? say.text;
    const b = place(button('bylabel', `b:${t.id}`, el('span', 'byno', String(t.n)), el('span', 'bytext', el('span', 'byline', mark, nameOf(row.branch), camera, project), line)), t.label);
    b.dataset.row = t.id; b.setAttribute('aria-label', [t.n, row.branch, say.text, byAction ? row.repo : '', pictures].filter(Boolean).join(', ')); return b;
  };
  const headOf = (p) => {
    const kids = [el('span', 'byheadname', p.label), ' ', p.part ? el('span', 'byheadpart', `${p.part[0]} to ${p.part[1]} of ${p.part[2]}`) : el('span', 'byheadcount', String(p.count))]; const b = p.folds ? button('byhead', `g:${p.id}`, ...kids) : el('div', 'byhead', ...kids); if (p.tip) b.title = p.tip; b.style.setProperty('top', `${p.top}px`);
    if (!p.folds) { b.dataset.key = `g:${p.id}`; b.setAttribute('role', 'heading'); b.setAttribute('aria-level', '3'); return b; } b.setAttribute('aria-expanded', String(!p.folded));
    b.addEventListener('click', (ev) => { ev.stopPropagation(); /* the page takes a press beside a row as "close the window" */ b.focus({ preventScroll: true }); opts.onFold?.(p.key, !p.folded); }); return b;
  };

  // The boards of the stations belong to the platform, not to a branch: they stand behind its first step, outside every row. A press on them is a press on the ground.
  const boardsOf = (p, t) => { const g = parts.head(p); g.setAttribute('transform', `translate(${t.origin[0]} ${t.origin[1]})`); g.dataset.group = t.say.group; return g; };

  // The rows: the solids of one branch in one group, so that a press anywhere on its track is a press on the branch.
  const svg = s('svg', { class: 'bysvg', width: lay.width, height: lay.height, viewBox: `0 0 ${lay.width} ${lay.height}`, preserveAspectRatio: 'xMinYMin' /* the box is taller with a key under it: a track stays beside its name */, 'aria-hidden': 'true' }); if (parts.defs) svg.append(parts.defs);
  const box = el('div', 'byard iso', svg); place(box, { width: lay.width, height: lay.height }); const cars = []; const pairs = new Map(); let shown = 0;
  for (const p of lay.platforms) {
    box.append(headOf(p)); if (p.folded) continue; const list = el('ul', 'bylabels'); list.setAttribute('role', 'list'); list.setAttribute('aria-label', p.part ? `${p.label}, ${p.part[0]} to ${p.part[1]} of ${p.part[2]}` : p.label);
    p.tracks.forEach((t, i) => {
      const g = s('g', { transform: `translate(${t.origin[0]} ${t.origin[1]})` }); g.style.setProperty('--p', hue(t.row.repo)); const car = parts.carriage(t); const signal = parts.signal(t); const hit = parts.hit(t); hit.setAttribute('y', (t.label.top - t.origin[1]).toFixed(1)); hit.setAttribute('height', t.label.height); // one band with its label
      if (!i) svg.append(boardsOf(p, t)); g.append(...[parts.step(p, t), car, signal, hit].filter(Boolean)); svg.append(g);
      Object.assign(g.dataset, { spoke: t.id, group: t.say.group, sign: t.mark.sign ?? 'none', at: t.mark.at ?? 'none' }); if (t.state.tone === 'pale') g.dataset.pale = '1';
      const label = labelOf(t); if (t.state.tone === 'pale') label.dataset.pale = '1'; const li = el('li', '', label); li.setAttribute('role', 'listitem'); list.append(li); if (opts.open === t.id) for (const n of [g, label]) n.dataset.open = '1'; pairs.set(t.id, [g, label]); shown++;
      const spot = t.state.word ? parts.word(t) : null; let word = null; if (spot) { word = place(el('span', 'byword', t.state.word), spot); word.setAttribute('aria-hidden', 'true'); /* the label says it */ word.style.setProperty('pointer-events', 'none'); box.append(word); }
      if (car) cars.push({ id: t.id, g, car, late: [signal, word].filter(Boolean), to: t.px.x, share: t.state.x });
    });
    box.append(list);
  }

  // The key: what the shapes on the tracks mean, those that are drawn now and no other. Under the platforms, so it never lies over a row.
  const drawn = new Set(lay.platforms.flatMap((p) => p.tracks.flatMap((t) => t.state.marks.map((q) => q.kind)))); const shapes = Object.keys(KEY_SHAPES).filter((kind) => drawn.has(kind));
  if (shapes.length) {
    const key = place(el('div', 'bykey', ...shapes.map((kind) => { const n = el('span', 'bykeyitem', s('svg', { class: 'bykeyshape', viewBox: '-28 -21 82 23', 'aria-hidden': 'true' }, parts.shape(kind)), el('span', '', KEY_SHAPES[kind])); n.dataset.shape = kind; return n; })), { left: lay.X0, top: lay.height });
    box.append(key); box.style.setProperty('height', `${lay.height + KEY}px`);
  }

  // The carriages. Each starts at its kept place; its gate, lamp and word come when it stands.
  const put = (c) => c.car.setAttribute('transform', `translate(${Math.round(c.x * 10) / 10} 0)`);
  const stand = (c) => { c.x = c.to; put(c); kept.set(c.id, c.share); if (c.g.dataset.rolling) { delete c.g.dataset.rolling; for (const n of c.late) n.style.setProperty('opacity', '1'); } };
  let going = []; let frame = null; let last = null;
  for (const c of cars) {
    const was = kept.get(c.id); c.x = still || !Number.isFinite(was) ? c.to : Math.min(lay.L, Math.max(0, was * lay.L)); if (Math.abs(c.to - c.x) < SNAP) { stand(c); continue; }
    put(c); c.g.dataset.rolling = '1'; for (const n of c.late) { n.style.setProperty('opacity', '0'); n.style.setProperty('transition', `opacity ${FADE}ms`); } going.push(c);
  }
  const tick = (now) => {
    const dt = last == null ? 16 : Math.min(LONGEST, now - last); last = now;
    if (!box.closest('[data-moving]')) { const part = 1 - Math.exp(-dt / TAU); going = going.filter((c) => { c.x += (c.to - c.x) * part; if (Math.abs(c.to - c.x) < SNAP) { stand(c); return false; } put(c); kept.set(c.id, c.x / lay.L); return true; }); } // a zoom or a drag has the frames for itself
    frame = going.length ? win.requestAnimationFrame(tick) : null;
  };
  if (going.length) frame = win.requestAnimationFrame(tick);
  RUNS.set(kept, () => { going = []; if (frame != null) win.cancelAnimationFrame?.(frame); frame = null; });

  // The track and its label light together, under the pointer and with the focus.
  const hot = { over: null, focus: null }; const light = (why, id) => { if (hot[why] === id) return; const old = hot[why]; hot[why] = id; for (const n of pairs.get(old) ?? []) if (hot.over !== old && hot.focus !== old) delete n.dataset.hot; for (const n of pairs.get(id) ?? []) n.dataset.hot = '1'; };
  const idAt = (n) => n?.closest?.('[data-row]')?.dataset.row ?? n?.closest?.('[data-spoke]')?.dataset.spoke ?? null;
  box.addEventListener('focusin', () => light('over', null)); // the keys take the light
  box.light = (id) => light('over', id); // the page gives it back to a pointer that moves again inside its row
  for (const [type, why, on] of [['pointerover', 'over', true], ['pointerleave', 'over', false], ['focusin', 'focus', true], ['focusout', 'focus', false]]) box.addEventListener(type, (ev) => light(why, on ? idAt(ev.target) : null));

  if (still) box.dataset.still = '1'; Object.assign(box.dataset, { testid: 'yard-view', top: '1', wheel: 'pan', count: String(shown), drawMs: (clock.now() - began).toFixed(1) }); return box;
}

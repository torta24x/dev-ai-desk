// Delta 2026-12-23 (T-0208, 3D view, W2a): the solids of the rail yard. One camera for all: screen = [x + 0.40 d, -0.342 d - 0.940 z],
// x along the track, d away from the reader, z up. The anatomy kit makes the faces; a plan is sheared before it goes in (ob.ring), so a front face is a true rectangle.
//
// ---- how branch-yard.js uses it (contract for W2b) ----
// const parts = yardParts(document, lay);   svg.append(parts.defs) first; defs fills itself while the parts are made (equal parts are drawn once, then <use>).
// EVERY part is drawn at the origin of its own step: [0, 0] = front left corner of the top face. Put one row in one group:
//   <g data-spoke=id transform="translate(track.origin)" style="--p:var(--bh3)">   (--p = the colour of the project; no --p, no square)
//     parts.step(platform, track)   g.bystep: step, hall floor, station lines, marks, beam, buffer stop
//     parts.carriage(track)         g.bycar at x 0: YOU set transform="translate(x 0)", x = track.state.x * lay.L; null for a base branch
//     parts.signal(track)           g.bysignal: gate and lamp at their place, fade it by style.opacity; null when there is neither
//     parts.hit(track)              rect.byhit: the whole band of the row, transparent
//   </g>
// parts.head(platform) g.byboards: posts and boards, in the frame of the first track, drawn BEFORE that row and outside every g[data-spoke]: a press on a board is no press on a branch.
// parts.shape(kind) -> <use> of an early piece, a cover (unread) or a gap in the rail (skipped), at the origin: for the key under the platforms.
// parts.word(track) -> { left, top } of the word beside the lamp, px in the yard (left edge, middle line), or null. HTML: span.byword
// parts.solid(paths, { tone, crease, lit, mat, inner }) -> g.iso-solid in the order of the kit.
// Classes styled in branch-yard.css: .byard .bysvg .bylabels(ul) li .bylabel(button) > .byno .bykind .byname .bycam, .bysay > svg.bytone + text + b, .byproj2(project name);
//   .byword; .byhead(button, a platform) > .byheadname .byheadcount .byheadpart; .bykey > .bykeyitem. On g[data-spoke]: data-open, data-hot (hover or focus), data-pale.
import * as k from './anatomy-iso-kit.mjs';
import { kindOf } from './branch-dial.js';
import { AT, CAMERA, PART, placesOf } from './branch-yard-plan.js';

const SVG = 'http://www.w3.org/2000/svg';
const LEAN = CAMERA.ax; const P = { origin: [0, 0], scale: 1 / Math.sqrt(1.6), azimuth: CAMERA.azimuth, elevation: CAMERA.elevation }; // one unit = one px along the track
const flat = (x, d) => [x + LEAN * d, -d];
const box4 = (x0, x1, d0, d1) => [flat(x0, d0), flat(x1, d0), flat(x1, d1), flat(x0, d1)];

export const ob = {
  // The plan of a box, sheared for the camera; r rounds the four upright edges, so all four tones of the kit show.
  ring: (x0, x1, d0, d1, r = 0, steps = 3) => (r ? k.ringOf({ x: x0, y: d0, w: x1 - x0, d: d1 - d0, r }, steps).map(([x, d]) => flat(x, d)) : box4(x0, x1, d0, d1)),
  box: (x0, x1, d0, d1, z, h, { r = 0, steps = 3, bevel = 0 } = {}) => k.extrude(ob.ring(x0, x1, d0, d1, r, steps), z, h, P, { bevel }),
  post: (x, d, r, z, h, steps = 8) => k.extrude(k.circleRing(x, d, r, steps).map(([a, b]) => flat(a, b)), z, h, P),
  at: (x, d, z = 0) => k.iso([...flat(x, d), z], P),
  line: (points, closed = false) => k.pathOf(points.map(([x, d, z = 0]) => ob.at(x, d, z)), closed),
  // A round thing on a front face: a wheel, a hub
  disc: (x, d, z, r, steps = 16) => ob.line(Array.from({ length: steps }, (_, i) => { const a = i * 2 * Math.PI / steps; return [x + r * Math.cos(a), d, z + r * Math.sin(a) / 0.94]; }), true),
};

// ---- the measures come from PART (branch-yard-plan.js); here only what is inside a part. Nothing reaches the front edge of the step behind. ----
const CAR = { half: PART.carriage.w / 2, d0: PART.carriage.dep[0], d1: PART.carriage.dep[1], floor: PART.carriage.z + 1, roof: PART.carriage.z + PART.carriage.h - 3.6, top: PART.carriage.z + PART.carriage.h };
const LAMP = { half: PART.head.w / 2, z: PART.head.z, h: PART.head.h };
const EVERY = PART.sleeper.every; const [S0, S1] = PART.sleeper.dep; const EDGE = PART.step.over; const FREE = PART.skipped.w / 2;
const BEAM = { d0: PART.beam.dep[0], d1: PART.beam.dep[1], h: PART.beam.h };
const LENS = { // each lamp its own shape, 12 px
  red: 'M-6 -6H6V6H-6Z', amber: 'M0 -7.2L7.4 5.8H-7.4Z', green: 'M6.6 0A6.6 6.6 0 1 1 -6.6 0A6.6 6.6 0 1 1 6.6 0Z', ring: 'M5.2 0A5.2 5.2 0 1 1 -5.2 0A5.2 5.2 0 1 1 5.2 0Z', off: 'M6.6 0A6.6 6.6 0 1 1 -6.6 0A6.6 6.6 0 1 1 6.6 0Z', ask: 'M0 -7L7 0L0 7L-7 0Z',
};
const GLYPH = { green: 'M-3 .2L-.9 2.4L3.1 -2', off: 'M-2.4 -2.4L2.4 2.4M2.4 -2.4L-2.4 2.4', ask: 'M-1.7 -1.6A1.75 1.75 0 1 1 0 .5V1.1M0 3V3.1' };
const HALL_AT = ['merged', 'live']; // these two stand on every platform: the hall
const words = (name, count) => (count > 0 ? `${name}  ${count}` : name);

export function yardParts(document, lay) {
  const L = lay.L; const R = lay.step.riser; const D = lay.step.depth; const hallX = L * AT.merged - PART.hall.before;
  const el = (tag, attrs = {}, ...kids) => { const n = document.createElementNS(SVG, tag); for (const [key, v] of Object.entries(attrs)) if (v != null) n.setAttribute(key, String(v)); n.append(...kids.filter(Boolean)); return n; };
  const path = (cls, d, tone) => { const n = el('path', { class: cls, d }); if (tone) n.dataset.tone = tone; return n; };
  const line = (d, tone = 'lo', cls = '') => path(`iso-line${cls ? ` ${cls}` : ''}`, d, tone);
  const text = (cls, x, y, words) => { const n = el('text', { class: cls, x: x.toFixed(1), y: y.toFixed(1) }); n.textContent = String(words); return n; };

  // The kit's own order: fill, shades, top, crease, bevel, inner lines, edge.
  const solid = (paths, { tone = 'hi', crease = 'faint', lit = false, mat = null, inner = [] } = {}) => {
    const g = el('g', { class: 'iso-solid' }); if (lit) g.dataset.lit = ''; if (mat) g.dataset.mat = mat;
    g.append(path('iso-fill', paths.fill)); paths.shades.forEach((d, i) => { if (d) { const n = path('iso-shade', d); n.dataset.shade = String(i); g.append(n); } });
    g.append(path('iso-top', paths.top)); if (crease !== 'none' && paths.crease) g.append(line(paths.crease, crease, 'iso-crease')); if (crease !== 'none' && paths.bevel) g.append(line(paths.bevel, crease, 'iso-bevel'));
    g.append(...inner, line(paths.outline, tone, 'iso-edge')); return g;
  };

  // Equal parts are drawn once.
  const defs = el('defs'); const made = new Set();
  const use = (key, build, cls) => { const id = `by-${key}`; if (!made.has(id)) { made.add(id); defs.append(el('g', { id }, ...build())); } return el('use', { href: `#${id}`, class: cls }); };

  const stepOf = (odd) => () => {
    const g = solid(ob.box(-EDGE, L + EDGE, 0, D, -R, R), { tone: 'lo', crease: 'lit', mat: odd ? 'step1' : 'step0' });
    return [g, path('byhall', ob.line([[hallX, 0], [L + EDGE, 0], [L + EDGE, D], [hallX, D]], true)),
      path('byshade', ob.line([[-EDGE, D - 9], [L + EDGE, D - 9], [L + EDGE, D], [-EDGE, D]], true)), // the foot of the step behind
      line(ob.line([[-EDGE, 0, -3], [L + EDGE, 0, -3], [L + EDGE, D, -3]]), 'faint', 'bycope'), line(ob.line([[hallX, 0], [hallX, D]]), 'lo')];
  };
  const linesOf = (ids) => () => [line(ids.map((id) => ob.line([[L * AT[id], D, 0], [L * AT[id], 0, 0], [L * AT[id], 0, -R]])).join(''), 'lo', 'bystation')];

  const beam = (x0, x1) => { // laid track: an iron beam, bright along its top edges, a joint every 96
    const joints = []; for (let x = 96; x < x1 - 4; x += 96) if (x > x0 + 4) joints.push(ob.line([[x, BEAM.d0, 0], [x, BEAM.d0, BEAM.h], [x, BEAM.d1, BEAM.h]]));
    return solid(ob.box(x0, x1, BEAM.d0, BEAM.d1, 0, BEAM.h), { tone: 'hi', crease: 'lit', mat: 'iron', inner: joints.length ? [line(joints.join(''), 'hi', 'byjoint')] : [] });
  };
  const sleepers = (x0, x1, w) => { let top = ''; for (let x = Math.ceil((x0 - 6) / EVERY) * EVERY + 6; x + w <= x1; x += EVERY) top += ob.line([[x, S0], [x + w, S0], [x + w, S1], [x, S1]], true); return top; };
  const buffer = (x) => solid(ob.box(x - PART.buffer.w, x, S0, S1, 0, PART.buffer.h, { r: 1.5, steps: 2 }), { tone: 'mid', mat: 'light', inner: [line(ob.line([[x, 18, 6], [x, 42, 6]]), 'mid')] });

  const trackOf = ({ base, laid, to, gaps }) => () => {
    if (base) return [line(PART.rails.dep.map((d) => ob.line([[0, d], [L, d]])).join(''), 'hi', 'byrail'), buffer(0), buffer(L + PART.buffer.w)];
    const out = [path('bysleep', sleepers(4, laid, 4))];
    let x = 0; for (const gap of [...gaps, laid + FREE]) { if (gap - FREE - x > 4) out.push(beam(x, gap - FREE)); x = gap + FREE; }
    out.push(buffer(0)); if (to != null) out.push(buffer(to + PART.buffer.w)); return out;
  };

  const SHAPES = {
    early: () => use('early', () => [beam(-PART.early.w / 2, PART.early.w / 2)], 'byearly'),
    unread: () => use('unread', () => [line(ob.line([[-PART.unread.w / 2, S0], [PART.unread.w / 2, S0], [PART.unread.w / 2, S1], [-PART.unread.w / 2, S1]], true), 'mid', 'byunread'), text('byask', ob.at(0, 30)[0], ob.at(0, 30)[1] + 4, '?')], 'byearly'),
    skipped: () => use('gap', () => [path('bysleep', sleepers(-34, 34, 4)), beam(-34, 6 - FREE), beam(FREE - 6, 34)]), // only for the key: on a track the gap is a part of its beam
  };
  const shape = (kind) => SHAPES[kind]();

  const step = (platform, track) => {
    const s = track.state; const g = el('g', { class: 'bystep' }); const odd = (track.n - 1) % 2;
    const ids = Object.keys(AT).filter((id) => platform.has.includes(id) || HALL_AT.includes(id));
    g.append(use(`step${odd}`, stepOf(odd)), use(`lines-${ids.join('-')}`, linesOf(ids)));
    const px = track.px ?? placesOf(s, L); const { laid, end: to, gate } = px; const from = s.word && px.word != null ? px.word + s.word.length * 7.2 + 4 : gate == null ? laid + 8 : gate + 14; // free ground under the word
    const gaps = s.marks.filter((q) => q.kind === 'skipped').map((q) => Math.round(L * q.x)).filter((x) => x < laid);
    const stop = s.ends ? to : null; const ahead = s.base ? '' : sleepers(from, to, 2);
    if (ahead) g.append(path('byahead', ahead)); // the way to go: marks on the ground, no track yet
    g.append(use(s.base ? 'base' : ['track', laid, stop, ...gaps].join('-'), trackOf({ base: s.base, laid, to: stop, gaps })));
    for (const q of s.marks) {
      const x = Math.round(L * q.x); if (q.kind === 'skipped') continue;
      const mark = shape(q.kind);
      mark.setAttribute('transform', `translate(${x} 0)`); g.append(mark);
    }
    if (s.base) { const [x, y] = ob.at(51, 4, 6.5); g.append(use('plate', () => [solid(ob.box(20, 82, 4, 7, 0, 14, { r: 1 }), { tone: 'mid', mat: 'light' })]), text('byplate', x, y + 4, 'Base')); }
    return g;
  };

  const head = (platform) => {
    const g = el('g', { class: 'byboards' });
    for (const { id, name } of lay.stations) {
      if (!platform.has.includes(id) && !HALL_AT.includes(id)) continue;
      const say = words(name, platform.here?.[id] ?? 0); const half = Math.round(Math.max(64, say.length * 6.7 + 20) / 2); const [x, y] = ob.at(0, D - 3, 40);
      const board = el('g', { class: 'byboard', transform: `translate(${(L * AT[id]).toFixed(1)} 0)` }, use(`board${half}`, () => [solid(ob.post(0, D - 1.5, 1.4, 0, 30), { tone: 'mid', mat: 'iron', crease: 'none' }), solid(ob.box(-half, half, D - 3, D, 30, 20, { r: 1.4, steps: 2 }), { tone: 'mid', mat: 'light' })]), text('bystationname', x, y + 4.3, say));
      board.dataset.station = id; if ((platform.here?.[id] ?? 0) > 0) board.dataset.here = ''; g.append(board);
    }
    return g;
  };

  const carOf = () => {
    const { half, floor, roof, top, d0, d1 } = CAR; const face = d0 + 1; const back = d1 - 1; const wheels = [-23, -13, 13, 23];
    return [
      path('byshade', ob.line([[-half, 11], [half + 8, 11], [half + 5, d1], [-half, d1]], true)),
      path('bywheel', wheels.map((x) => ob.disc(x, d0 + 3, 3.4, 3.4)).join('')), path('bywheel bywheelface', wheels.map((x) => ob.disc(x, d0, 3.4, 3.4)).join('')), path('byhub', wheels.map((x) => ob.disc(x, d0, 3.4, 1.1, 8)).join('')),
      solid(ob.box(half - 1, half + 5, 27, 31, 3.5, 3, { r: 1, steps: 2 }), { tone: 'hi', mat: 'iron' }), // the coupling
      solid(ob.box(-half + 1.5, half - 1.5, face + 1, back - 1, floor - 2.5, 2.5), { tone: 'hi', mat: 'dark', crease: 'none' }), // the underframe
      solid(ob.box(-half + 1, half - 1, face, back, floor, roof - floor, { r: 2.5 }), { tone: 'hi', mat: 'car', inner: [
        line([-17, 17].map((x) => ob.line([[x, face, floor], [x, face, roof]])).join('') + ob.line([[half - 1, 30, floor], [half - 1, 30, roof]]), 'lo', 'byseam'),
        line([10.5, 13.5, 16.5].map((z) => ob.line([[20.5, face, z], [26, face, z]])).join(''), 'mid', 'byseam')] }),
      solid(ob.box(-half, half, d0, d1, roof, top - roof, { r: 3 }), { tone: 'hi', mat: 'roof', crease: 'lo' }),
    ];
  };
  const carriage = (track) => {
    const s = track.state; if (s.base) return null;
    const g = el('g', { class: 'bycar', style: `--k:var(--bc-${kindOf(track.row)})` }, use('car', carOf)); g.dataset.tone = s.tone ?? 'hi';
    const [x, y] = ob.at(0, CAR.d0 + 1, (CAR.floor + CAR.roof) / 2); g.append(text('byn', x, y + 4.2, track.n)); const [px, py] = ob.at(-23.5, CAR.d0 + 1, (CAR.floor + CAR.roof) / 2); g.append(el('rect', { class: 'byproj', x: (px - 3).toFixed(1), y: (py - 3).toFixed(1), width: 6, height: 6, rx: 1 })); return g;
  };

  const gateOf = () => { const h = PART.gate.h; const face = 5;
    return [path('byshade', ob.line([[2, 5], [16, 5], [16, 58], [2, 58]], true)),
      solid(ob.box(0, 6, 52, 58, 0, h, { r: 1.2, steps: 2 }), { tone: 'hi', mat: 'iron' }),
      solid(ob.box(1, face, 11, 53, 2, h - 4), { tone: 'hi', mat: 'iron', inner: [line([6, 10, 14].map((z) => ob.line([[face, 11, z], [face, 53, z]])).join(''), 'hi', 'byseam')] }),
      solid(ob.box(-0.5, 6.5, 6, 12, 0, h, { r: 1.2, steps: 2 }), { tone: 'hi', mat: 'iron' })]; };
  const lampOf = (lamp) => () => { const [x, y] = ob.at(0, 1, LAMP.z + LAMP.h / 2); const at = `translate(${x.toFixed(1)} ${y.toFixed(1)})`; const lens = el('path', { class: 'bylens', d: LENS[lamp], transform: at }); lens.dataset.lamp = lamp; const glyph = GLYPH[lamp] ? el('path', { class: 'byglyph', d: GLYPH[lamp], transform: at }) : null;
    return [solid(ob.post(0, 4, 4, 0, 1.6), { tone: 'mid', mat: 'iron' }), solid(ob.post(0, 4, 1.6, 1.6, LAMP.z - 1.6), { tone: 'mid', mat: 'iron', crease: 'none' }),
      solid(ob.box(-LAMP.half, LAMP.half, 1, 7, LAMP.z, LAMP.h, { r: 2, steps: 3 }), { tone: 'mid', mat: 'light', crease: 'lo' }), lens, glyph].filter(Boolean); };
  const signal = (track) => {
    const s = track.state; if (!s.gate && !s.lamp) return null; const px = track.px ?? placesOf(s, L); const g = el('g', { class: 'bysignal' });
    const put = (n, at) => { n.setAttribute('transform', `translate(${at} 0)`); g.append(n); };
    if (s.gate) put(use('gate', gateOf), px.gate); if (s.lamp) { put(use(`lamp-${s.lamp}`, lampOf(s.lamp), 'bylamp'), px.lamp); g.dataset.lamp = s.lamp; } return g;
  };
  const word = (track) => { const px = track.px ?? placesOf(track.state, L); if (!track.state.word || px.word == null) return null; const [x, y] = ob.at(px.word, 1, 10); return { left: track.origin[0] + x, top: track.origin[1] + y }; };
  const hit = () => el('rect', { class: 'byhit', x: -EDGE, y: -lay.step.pitch, width: L + 2 * EDGE + LEAN * D, height: lay.step.pitch }); // the band of its label
  return { defs, step, head, carriage, signal, hit, word, shape, solid };
}

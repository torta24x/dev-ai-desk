// BRN-T58 [sev:high] Dev Desk T-0208 3D: the audit of the rail yard, on the drawing itself (public/branch-yard.js, branch-yard-solids.js, branch-yard-plan.js).
// Owner words (2026-12-22 17:25, verbatim): "install /anotomy skill from gitub adn redo teh dev desk branxh as more 3d and more understndable after playwrie change have been done"
// Owner words (2026-12-22 17:27, verbatim): "use more meuted color for backround"
// BRN-T58 s1 nothing hidden: no carriage, number, gate, lens, station board, mark or buffer stop has a later solid over it, on pages of 5 to 90 rows and with one row of every kind.
// BRN-T58 s2 no text over text, and no word over a lamp, a gate or a carriage.
// BRN-T58 s3 every solid stays inside its own step, and stands on what is under it; steps follow each other without a gap; nothing leaves the picture.
// BRN-T58 s4 sleepers, station lines and the track end on an edge; the gate stands after the carriage and the lamp after the gate; what stands further on is free of the lamp; a closed branch has a buffer stop, an open one a way ahead.
// BRN-T58 s5 painted from the back to the front, the boards of a platform before its first row and outside of it. s6 at most 1000 SVG elements for 30 rows and 2000 for 90 (lead, 12-23: the limit is for speed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { markerOf, milestonesOf } from '../public/branch-progress.js';
import { htmlBox, inside, over, paintOf, unite, wordsOf, yardOf } from './brn-yard-read.mjs';
import { NOT_FINISHED, shapes } from './brn-shapes.mjs';
import { EVERY_NOW, NOW, yardKinds, yardRows } from './brn-yard-rows.mjs';

// The measures of the plan (section 3 and rule 4 of the check), written down once more.
const LEAN = 0.4; const UP = 0.342; const HIGH = 0.94; const DEEP = 64; const RISER = 19; const PITCH = UP * DEEP + HIGH * RISER; const LAST = 8; const AIR = 6;
const collect = () => { const faults = new Map(); let n = 0; return { say: (what, more) => { n++; if (!faults.has(what)) faults.set(what, `${what}: ${more}`); }, none: (text) => assert.equal(faults.size, 0, `${text}: ${n} faults of ${faults.size} kinds, one of each:\n${[...faults.values()].slice(0, 14).join('\n')}`) }; };
const chunks = (rows, n) => Array.from({ length: Math.ceil(rows.length / n) }, (_, i) => rows.slice(i * n, i * n + n));

let pages = null; // [{ what, box, paint, rows: Map id -> { row, track } }]
function drawnPages() {
  if (pages) return pages; const list = [5, 19, 25, 30, 90].flatMap((n) => [['action', 1886, 900], ['project', 1886, 900], ['action', 1332, 590]].map(([by, w, h]) => [`${n} rows by ${by} at ${w}`, yardRows(n), { now: NOW, groupBy: by, width: w, height: h }]));
  chunks(yardKinds().rows, 60).forEach((rows, i) => { for (const width of [1886, 1332]) list.push([`kinds ${i} at ${width}`, rows, { now: EVERY_NOW, width }]); }); for (const width of [1886, 1332]) list.push([`the shapes of the real rows at ${width}`, [...shapes(), ...Object.entries(NOT_FINISHED())].map(([, r], i) => ({ ...r, id: (0x580000 + i).toString(16).padStart(16, '0') })), { now: NOW, width }]);
  pages = list.map(([what, rows, opts]) => { const box = yardOf(rows, opts); return { what, now: opts.now, box, lay: box.lay, paint: paintOf(box), tracks: new Map(box.lay.platforms.flatMap((p) => p.tracks.map((t) => [t.id, t]))) }; }); return pages;
}
const of = (paint, id, part) => paint.filter((s) => s.id === id && s.part === part); const isLens = (s) => /\bbylens\b/.test(s.cls); const isGate = (s) => s.ref === 'by-gate' && s.solid; const isPlate = (s) => s.solid;
const openOf = (page) => page.lay.platforms.filter((p) => p.tracks.length); const boardCount = (page) => openOf(page).reduce((n, p) => n + p.has.length, 0); // so many boards must be on the page, one set for each open platform
const namesOf = (page) => page.paint.filter((s) => /\bbystationname\b/.test(s.cls)); const haveBoards = () => { let n = 0; for (const page of drawnPages()) { assert.ok(boardCount(page) > 0 && namesOf(page).length === boardCount(page), `${page.what}: ${namesOf(page).length} boards for ${boardCount(page)}`); n += boardCount(page); } return n; };
const at = (page, id) => `${page.what}, ${page.tracks.get(id)?.row.branch ?? id}`;

// Points all over a shape that a person must see; a later shape that fills and has one of them inside hides it there.
const dots = (s) => { const [x0, y0, x1, y1] = s.box; const out = []; for (let i = 0; i < 9; i++) for (let j = 0; j < 7; j++) { const p = [x0 + (x1 - x0) * (i + 0.5) / 9, y0 + (y1 - y0) * (j + 0.5) / 7]; if (s.polys.some((q) => inside(p, q))) out.push(p); } return out; };
const LET = { carriage: 0.12, gate: 0.4 }; // the gate stands close behind the carriage and the lamp in front of the gate: so much of them may be behind; of all else nothing
test('BRN-T58 s1 nothing that a person must see is hidden behind something', () => {
  const boards = haveBoards(); const bad = collect(); const seen = { carriage: 0, front: 0, number: 0, gate: 0, lens: 0, board: 0, mark: 0, stop: 0, plate: 0 }; const most = { carriage: 0, gate: 0 };
  for (const page of drawnPages()) {
    const groups = new Map(); page.paint.forEach((s, i) => { // what must be seen, solid for solid; a carriage and a gate are some solids together
      const what = isLens(s) ? 'lens' : /\bbyn\b/.test(s.cls) ? 'number' : s.mat === 'car' && s.shade === '2' ? 'front' : s.part === 'bycar' && s.cls === 'iso-fill' ? 'carriage' : isGate(s) && s.cls === 'iso-fill' ? 'gate' : /\bbystationname\b/.test(s.cls) || (s.part === 'byboards' && s.mat === 'light' && s.shade === '2') ? 'board' : /\bbyearly\b/.test(s.mark ?? '') && (s.cls === 'iso-fill' || /\bby(unread|ask)\b/.test(s.cls)) ? 'mark' : s.part === 'bystep' && s.mat === 'light' && s.cls === 'iso-fill' ? (/plate/.test(s.ref) ? 'plate' : 'stop') : null; if (!what) return;
      const key = ['carriage', 'gate'].includes(what) ? `${what} ${s.id}` : i; const g = groups.get(key) ?? { what, id: s.id, solid: s.solid, station: s.station, list: [] }; g.list.push(s); g.last = i; groups.set(key, g); });
    for (const g of groups.values()) {
      seen[g.what]++; const box = unite(g.list); const own = (q) => q.id === g.id && (['carriage', 'front'].includes(g.what) ? q.part === 'bycar' : g.what === 'gate' ? isGate(q) : g.what === 'board' ? q.station === g.station && q.solid === g.solid : g.solid != null && q.solid === g.solid);
      const after = page.paint.slice(g.last + 1).filter((q) => q.fills && over(box, q.box) && !own(q) && !(g.what === 'stop' && q.ref === 'by-plate') /* the plate of a base branch leans on its buffer stop */); if (!after.length) continue; const all = g.list.flatMap(dots); const by = after.find((q) => all.some((p) => q.polys.some((r) => inside(p, r)))); const share = all.filter((p) => after.some((q) => q.polys.some((r) => inside(p, r)))).length / all.length;
      if (g.what in most) most[g.what] = Math.max(most[g.what], share); if (share > (LET[g.what] ?? 0)) bad.say(`a ${g.what} is hidden by ${by.part} ${by.ref ?? ''}`, `${(100 * share).toFixed(0)}% of it, ${at(page, g.id)}`);
    }
  }
  console.log(`most that is hidden: carriage ${(100 * most.carriage).toFixed(0)}%, gate ${(100 * most.gate).toFixed(0)}%`); assert.ok(seen.carriage > 600 && seen.front > 600 && seen.number > 600 && seen.gate > 200 && seen.lens > 300 && seen.board === 2 * boards /* its front and its name */ && seen.mark > 10 && seen.stop > 600 && seen.plate > 5, JSON.stringify(seen)); bad.none('hidden');
});

test('BRN-T58 s2 no text over text, no word over a lamp, a gate or a carriage', () => {
  haveBoards(); const bad = collect(); for (const page of drawnPages()) {
    const labels = [...page.box.querySelectorAll('[data-row]')].map((n) => ({ id: n.dataset.row, box: htmlBox(n) })); const words = wordsOf(page.box); const texts = page.paint.filter((s) => s.text); const heads = [...page.box.querySelectorAll('.byhead')].map((n) => { const y = parseFloat(n.style.getPropertyValue('top')); return { id: n.dataset.key, box: [12, y, 260, y + 24] }; });
    const written = [...labels.map((x) => ['label', x]), ...heads.map((x) => ['head', x]), ...words.map((x) => [`the word "${x.text}"`, x]), ...texts.map((x) => [`"${x.text}"`, x])];
    for (let i = 0; i < written.length; i++) for (let j = i + 1; j < written.length; j++) { const [a, p] = written[i]; const [b, q] = written[j]; if (over(p.box, q.box, 0.5)) bad.say(`${a.replace(/\d+/g, 'N')} over ${b.replace(/\d+/g, 'N')}`, `${at(page, p.id ?? q.id)}: ${p.box.map(Math.round)} and ${q.box.map(Math.round)}`); }
    const things = page.paint.filter((s) => (isLens(s) || (s.cls === 'iso-fill' && ['bycar', 'bysignal', 'byboards'].includes(s.part)))); for (const w of words) for (const s of things) if (over(w.box, s.box, 0.5)) bad.say(`a word over ${s.part}`, `${at(page, s.id)}: "${w.text}"`);
    for (const w of words) for (const s of page.paint) if (/\bbyearly\b/.test(s.mark ?? '') && over(w.box, s.box, 0.5)) bad.say(`a word over ${/unread/.test(s.ref) ? 'a cover' : 'an early piece'}`, `${at(page, s.id)}: "${w.text}"`); for (const l of labels) if (l.box[2] > page.lay.X0 - LAST) bad.say('a label runs into its track', at(page, l.id)); for (const w of words) if (w.box[2] > page.lay.width) bad.say('a word leaves the yard', `${at(page)}: ${w.text}`);
    for (const s of page.paint.filter((x) => /\bbystationname\b/.test(x.cls))) { const b = unite(page.paint.filter((q) => q.part === 'byboards' && q.id === s.id && q.station === s.station && /\biso-shade\b/.test(q.cls) && q.shade === '2')); if (!b || s.box[0] < b[0] || s.box[2] > b[2] || s.box[1] < b[1] - 1 || s.box[3] > b[3] + 1) bad.say('a station name is wider than its board', `${at(page, s.id)}: "${s.text}" ${s.box.map(Math.round)} on ${b?.map(Math.round)}`); }
  }
  bad.none('text');
});

test('BRN-T58 s3 every solid stays inside its step and stands on what is under it, nothing leaves the picture', () => {
  haveBoards(); const bad = collect(); for (const page of drawnPages()) {
    openOf(page).forEach((p, i) => { // the boards of a platform stand on the back edge of its first step
      const [ox, oy] = p.tracks[0].origin; const set = page.paint.filter((s) => s.id === `boards ${i}`); const say = (what, more) => bad.say(what, `${page.what}, ${p.key}: ${more}`); const stations = [...new Set(set.map((s) => s.station))]; if (stations.join() !== p.has.join()) say('the boards are not those of the platform', `${stations} for ${p.has}`);
      for (const station of stations) { const post = unite(set.filter((s) => s.station === station)); const at = page.lay.stations.find((s) => s.id === station).x + LEAN * (DEEP - 1.5); if (Math.abs(post[3] - oy + UP * (DEEP - 1.5)) > 2.5) say('a board does not stand at the back edge', (post[3] - oy).toFixed(1)); if (Math.abs((post[0] + post[2]) / 2 - at) > 2) say('a board does not stand at its station', `${station}: ${((post[0] + post[2]) / 2).toFixed(0)} for ${at.toFixed(0)}`); if (post[1] < p.top - 1 || post[0] < ox || post[2] > page.lay.width) say('a board leaves its platform', post.map(Math.round)); }
    });
    const { L } = page.lay; for (const [id, t] of page.tracks) {
      const [ox, oy] = t.origin; const say = (what, more) => bad.say(what, `${at(page, id)}: ${more}`); const mine = page.paint.filter((s) => s.id === id); if (!mine.length) { say('a row without a step', ''); continue; }
      for (const s of mine) {
        const [x0, y0, x1, y1] = [s.box[0] - ox, s.box[1] - oy, s.box[2] - ox, s.box[3] - oy]; if (s.part === 'byhit') { const car = unite(of(mine, id, 'bycar')); if (Math.abs(y1 - y0 - PITCH) > 0.6 || Math.abs(s.box[1] - t.label.top) > 0.6 || x0 > 0 || x1 < L || (car && (car[1] < s.box[1] - 0.6 || car[3] > s.box[3] + 0.6))) say('the band for the mouse is not that of its label and carriage', `${y0.toFixed(1)} to ${y1.toFixed(1)}, x ${x0.toFixed(0)} to ${x1.toFixed(0)}`); continue; } const step = /^by-(step|lines)/.test(s.ref ?? '');
        if (y0 < -PITCH + 0.2) say(`${s.part} ${s.ref ?? ''} reaches over the front edge of the step behind`, `${(-y0).toFixed(1)} px, a row has ${PITCH.toFixed(1)}`); if (y1 > (step ? HIGH * RISER : 0) + 0.4) say(`${s.part} ${s.ref ?? ''} hangs under its step`, `${y1.toFixed(1)}`);
        // Its place on the floor: from the left end of the step to the right end, which leans away with the depth.
        if (x0 < -LAST - 0.6 || x1 > L + LAST + LEAN * DEEP + 0.6) say(`${s.part} ${s.ref ?? ''} ${s.cls} stands beside its step`, `${x0.toFixed(0)} to ${x1.toFixed(0)} of ${L}`); if (s.box[0] < 0 || s.box[1] < 0 || s.box[2] > page.lay.width + 0.5 || s.box[3] > page.lay.height + 0.5) say(`${s.part} is outside of the picture`, s.box.map(Math.round));
      }
      // What it stands on: the lowest line of a gate, a lamp and a post is on the floor of the step, in front of its back edge.
      for (const [what, list] of [['the gate', mine.filter((s) => isGate(s))], ['the lamp', mine.filter((s) => /^by-lamp/.test(s.ref ?? '') && isPlate(s))], ['the carriage', of(mine, id, 'bycar').filter((s) => s.solid || /bywheel/.test(s.cls))]]) { const b = unite(list); if (b && !(b[3] - oy <= 0.4 && b[3] - oy >= -UP * 20)) say(`${what} does not stand on the floor`, `its foot is at ${(b[3] - oy).toFixed(1)}`); }
    }
    for (const p of page.lay.platforms) p.tracks.forEach((t, i) => { if (i && Math.abs(t.origin[1] - p.tracks[i - 1].origin[1] - PITCH) > 0.05) bad.say('a gap between two steps', `${page.what}: ${(t.origin[1] - p.tracks[i - 1].origin[1]).toFixed(2)} for ${PITCH.toFixed(2)}`); });
  }
  bad.none('inside its step');
});

test('BRN-T58 s4 lines end on an edge; carriage, gate, lamp and the end of the track follow each other', () => {
  const bad = collect(); const met = { closed: 0, open: 0, base: 0 }; for (const page of drawnPages()) for (const [id, t] of page.tracks) {
    const [ox, oy] = t.origin; const { L } = page.lay; const say = (what, more = '') => bad.say(what, `${at(page, id)}: ${more}`); const mine = page.paint.filter((s) => s.id === id); const k = markerOf(t.row, page.now); const edge = (y) => [-UP * DEEP, 0, HIGH * RISER].some((e) => Math.abs(y - oy - e) < 0.3);
    const lines = mine.filter((s) => /\bbystation\b/.test(s.cls)); if (!lines.length) say('no station line'); for (const s of lines) { if (s.polys.length !== page.lay.platforms.find((p) => p.tracks.includes(t)).has.length) say('another number of station lines', s.polys.length); for (const q of s.polys) if (!edge(q[0][1]) || !edge(q.at(-1)[1]) || Math.abs(q.at(-1)[1] - oy - HIGH * RISER) > 0.3 || Math.abs(q[0][1] - oy + UP * DEEP) > 0.3) say('a station line that does not end on an edge', q.map((x) => x.map(Math.round)).join(' ')); }
    const ahead = mine.filter((s) => /\bbyahead\b/.test(s.cls)); const under = mine.filter((s) => /\bbysleep\b/.test(s.cls)); for (const s of [...ahead, ...under]) for (const q of s.polys) { const ys = q.map((p) => p[1] - oy); if (Math.abs(Math.max(...ys) + UP * 16) > 0.3 || Math.abs(Math.min(...ys) + UP * 44) > 0.3) say('a sleeper that does not end at the side of the track', ys.map(Math.round).join()); }
    const car = unite(of(mine, id, 'bycar').filter((s) => s.solid)); const buffers = mine.filter((s) => s.part === 'bystep' && s.mat === 'light' && s.cls === 'iso-fill' && !/plate/.test(s.ref)); if (k.at == null) { met.base++; if (car || ahead.length || under.length || of(mine, id, 'bysignal').length || mine.some((s) => s.part === 'bystep' && s.mat === 'iron')) say('a base branch is not two bare rails'); const rail = unite(mine.filter((s) => /\bbyrail\b/.test(s.cls))); if (!rail || rail[2] - ox < L) say('the rails do not go all the way', rail?.[2] - ox); if (!mine.some((s) => s.text === 'Base')) say('a base branch does not say Base'); continue; }
    if (!car) { say('no carriage'); continue; } const beam = unite(mine.filter((s) => s.part === 'bystep' && s.mat === 'iron' && !/early/.test(s.ref))); if (!beam) say('no laid beam'); else if (beam[2] > car[2] + 2 || beam[2] < car[0] + 20 || beam[0] - ox > 20) say('the beam does not go from the start to the carriage', `${beam.map(Math.round)}, carriage ${car.map(Math.round)}`);
    const gate = unite(mine.filter((s) => isGate(s) && s.cls === 'iso-fill')); const lens = mine.find(isLens); const shut = ['bad', 'stuck', 'closed'].includes(k.sign); if (Boolean(gate) !== shut) say(`a gate for the sign ${k.sign}`, gate); const foot = car[2] - LEAN * 28; if (gate && (gate[0] < foot - 1 || gate[0] > car[2] + 24)) say('the gate does not stand right after the carriage', `${gate[0].toFixed(0)}, ${car[2].toFixed(0)}`); if (gate && lens && lens.box[0] < gate[0] + 6) say('the lamp stands before the gate', `${lens.box[0].toFixed(0)}, ${gate[0].toFixed(0)}`);
    // What stands further on along the same track (an early piece, a cover, the end of a closed track) stands free of the lamp and the gate, with air between them: they do not read as one thing.
    const signal = unite(of(mine, id, 'bysignal').filter((s) => s.solid)); const solo = new Map(); for (const s of mine) { const key = /\bbyearly\b/.test(s.mark ?? '') ? `${/unread/.test(s.ref) ? 'a cover' : 'an early piece'} ${Math.round(s.box[0] / 60)}` : buffers.some((b) => b.solid === s.solid) && s.box[0] > car[0] ? 'the end of the track' : null; if (key) solo.set(key, [...(solo.get(key) ?? []), s]); }
    const last = signal ?? car; for (const [what, list] of solo) { const b = unite(list); if (b[0] < last[2] + AIR && b[2] > car[0]) say(`${what.replace(/ \d+$/, '')} stands behind the lamp, or touches it`, `${(b[0] - last[2]).toFixed(0)} px free, at least ${AIR}`); }
    if (t.row.state === 'closed') { met.closed++; if (ahead.some((s) => s.box[2] - ox > L * 0.51) || buffers.length !== 2 || !(buffers[1].box[0] > car[2])) say('a closed branch has no end of the track after it', `${buffers.length} buffer stops`); }
    else if (milestonesOf(t.row, page.now).id !== 'live') { met.open++; const way = unite(ahead); if (!way || way[2] - ox < L - 24) say('no way ahead of an open branch', way && way[2] - ox); if (way && way[0] < car[0]) say('the way ahead starts before the carriage'); if (way && way[2] - ox > L + LEAN * 44 + 2) say('sleepers behind the end of the track'); if (buffers.length !== 1) say('buffer stops of an open branch', buffers.length); }
  }
  assert.ok(met.closed > 3 && met.open > 500 && met.base > 5, JSON.stringify(met)); bad.none('lines and order');
});

test('BRN-T58 s5 painted from the back to the front, and the boards just before the first row of their platform, in a row: step, carriage, gate and lamp, band', () => {
  haveBoards(); const bad = collect(); for (const page of drawnPages()) {
    const ids = [...new Set(page.paint.map((s) => s.id))]; const rows = openOf(page).flatMap((p) => p.tracks.map((t) => t.id)); const want = openOf(page).flatMap((p, i) => [`boards ${i}`, ...p.tracks.map((t) => t.id)]); if (ids.join() !== want.join()) bad.say('the rows are not painted from the back', page.what); if (page.paint.some((s) => s.inRow)) bad.say('boards inside a branch: a press on them would open it', page.what); const order = ['bystep', 'bycar', 'bysignal', 'byhit'];
    for (const id of rows) { const parts = page.paint.filter((s) => s.id === id).map((s) => order.indexOf(s.part)); if (parts.some((x, i) => x < 0 || (i && x < parts[i - 1]))) bad.say('the parts of a row', `${at(page, id)}: ${[...new Set(parts)].map((i) => order[i])}`); }
  }
  bad.none('order');
});
test('BRN-T58 s6 at most 1000 SVG elements for 30 rows, 2000 for 90', () => {
  for (const [n, most] of [[19, 900], [30, 1000], [90, 2000]]) { const svg = [...yardOf(yardRows(n), { now: NOW }).querySelectorAll('svg')].find((x) => (x.getAttribute('class') ?? '').includes('bysvg')); let count = 1; const walk = (x) => { for (const c of x.children) { count++; walk(c); } }; walk(svg); console.log(`${n} rows: ${count} SVG elements`); assert.ok(count <= most, `${n} rows have ${count} elements`); }
});

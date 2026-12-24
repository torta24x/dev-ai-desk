// BRN-T59 [sev:high] Dev Desk T-0208 3D: the rail yard says the same as Stages about every branch the desk can make (public/branch-yard-plan.js, branch-yard.js, beside branch-lanes.js).
// Owner words (2026-12-22 17:25, verbatim): "install /anotomy skill from gitub adn redo teh dev desk branxh as more 3d and more understndable after playwrie change have been done"
// Owner words (2026-12-22 17:27, verbatim): "use more meuted color for backround"
// BRN-T59 s1 all 60 thousand rows: the carriage stands at the station of the marker (half way when a person must review or merge); gate and lamp exactly when the row waits or failed, red or amber as its sentence (lead, 12-23); nothing unmerged as far as the hall.
// BRN-T59 s2 one of every kind on platforms, at 1920 and at 1366 px: the group of the sentence, every row once, the count on the board = the carriages in that column, the lenses add up.
// BRN-T59 s3 one of every kind drawn twice: Stages and the yard have the same group, sentence, sign and step, and one number on the label and on the carriage.
// BRN-T59 s4 every row is drawn once, by group and by project; a folded platform draws none; of a usual row no word is cut, of a long one only the middle.
// Changed 12-23 (T-0223, owner 09:25: "should show all green"): green in the hall is for a complete branch; one that waits for the deploy stands there with no gate and no colour.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GROUPS, markerOf, milestonesOf, sentenceOf } from '../public/branch-progress.js';
import { drawLanes } from '../public/branch-lanes.js';
import { trackState, yardLayout } from '../public/branch-yard-plan.js';
import { NOW as PAGE_NOW, STAGES } from './brn-shapes.mjs';
import { readYard, yardOf } from './brn-yard-read.mjs';
import { EVERY_NOW as NOW, yardKinds, yardRows } from './brn-yard-rows.mjs';
import { makeDocument } from './fake-dom.mjs';

// From the plan, sections 4 and 5, written down once more: not read from the code.
const STATION = { build: 0.07, pr: 0.29, ci: 0.51, merged: 0.75, live: 0.92 }; const HALL = 46; const HALF_CARRIAGE = 30;
const LAMP = { bad: 'red', stuck: 'amber', check: 'green', run: 'ring', closed: 'off', dot: null }; const SHUT = ['bad', 'stuck', 'closed'];
const near = (a, b, by = 0.002) => Number.isFinite(a) && Math.abs(a - b) <= by; const clean = (n) => (n?.textContent ?? '').replace(/[\s​]+/g, ' ').trim();
const collect = () => { const faults = new Map(); let n = 0; return { say: (what, row, more = '') => { n++; if (!faults.has(what)) faults.set(what, `${what}: ${more} (${row.branch}, ${row.state}; ${Object.entries(row.cells).map(([k, c]) => `${k} ${c.s}`).join(', ')})`); }, none: (text) => assert.equal(faults.size, 0, `${text}: ${n} faults of ${faults.size} kinds, one of each:\n${[...faults.values()].slice(0, 12).join('\n')}`) }; };
const placeOf = (k) => (k.between ? (STATION[k.at] + STATION[k.next]) / 2 : STATION[k.at]);

test('BRN-T59 s1 every branch the desk can make: carriage, gate, lamp and word follow the marker', () => {
  const bad = collect(); const met = new Map(); const { n } = yardKinds((row) => {
    const t = trackState(row, NOW); const k = markerOf(row, NOW); const s = sentenceOf(row, NOW); const say = (what, more) => bad.say(what, row, more); met.set(k.sign, (met.get(k.sign) ?? 0) + 1);
    if (k.at == null) { if (!t.base || t.gate || t.lamp || t.word || t.laid) say('a base branch is laid, or has a gate or a lamp', JSON.stringify(t)); return; } if (t.base) say('a branch drawn as a base', '');
    if (!near(t.x, placeOf(k))) say(`the carriage is not at ${k.between ? `half way to ${k.next}` : k.at}`, `${t.x} for ${placeOf(k)}`);
    if (Boolean(t.gate) !== SHUT.includes(k.sign)) say(`a gate for the sign ${k.sign}`, JSON.stringify(t.gate)); if (t.gate && !(t.gate.x >= t.x)) say('the gate stands before the carriage', `${t.gate.x} for ${t.x}`);
    const lamp = LAMP[k.sign] ?? (s.tone === 'unknown' ? 'ask' : null); if ((t.lamp ?? null) !== lamp) say(`the lamp of ${k.sign}, ${s.tone}`, `${t.lamp} for ${lamp}`);
    if (s.group === 'action' && t.lamp !== { bad: 'red', stuck: 'amber' }[s.tone]) say(`the lamp and the sign of the label differ (${s.id})`, `${t.lamp} for ${s.tone}`); if (['red', 'amber'].includes(t.lamp) !== (s.group === 'action')) say('red or amber, and nobody is asked; or the other way round', `${t.lamp}, ${s.group}: ${s.text}`); if ((t.word ?? null) !== (k.word ?? null)) say('the word after the lamp', `${t.word} for ${k.word}`);
    if (t.laid > t.x + HALF_CARRIAGE / 620 + 0.001) say('laid further than the carriage', `${t.laid} for ${t.x}`); if (row.state !== 'merged') { if (t.x >= STATION.merged || t.laid >= STATION.merged || t.lamp === 'green') say('not merged, but in the hall or green', JSON.stringify(t)); } else if (t.x < STATION.merged) say('merged, but not in the hall', JSON.stringify(t)); else if (row.complete === false ? t.gate || ![null, 'ask'].includes(t.lamp ?? null) : t.lamp !== 'green' || t.marks.length) say('a waiting row with a gate or a colour, or a complete one that is not all green', JSON.stringify(t));
  });
  assert.ok(n > 50_000 && ['bad', 'stuck', 'check', 'run', 'closed', 'dot', null].every((x) => met.has(x)), `${n} rows, ${[...met].join('; ')}`); bad.none('the track');
});

const chunks = (rows, n) => Array.from({ length: Math.ceil(rows.length / n) }, (_, i) => rows.slice(i * n, i * n + n));
test('BRN-T59 s2 on platforms: the group of the sentence, every row once, the boards and the lenses add up', () => {
  const bad = collect(); for (const [width, height] of [[1886, 900], [1332, 590]]) for (const rows of chunks(yardKinds().rows, 30)) {
    const lay = yardLayout(rows, { width, height, now: NOW, groupBy: 'action', folded: new Set(), finished: 3 }); const seen = new Map(); const at = `${width} px`; const L = lay.L; const lens = { red: 0, amber: 0 };
    const order = lay.platforms.map((p) => GROUPS.findIndex((g) => g.id === p.key)); if (order.some((x, i) => x < 0 || (i && x < order[i - 1]))) bad.say('the order of the platforms', rows[0], lay.platforms.map((p) => p.key).join());
    for (const p of lay.platforms) {
      const here = {}; for (const t of p.tracks) {
        const { row } = t; const k = markerOf(row, NOW); const s = sentenceOf(row, NOW); const say = (what, more) => bad.say(`${at}: ${what}`, row, more); seen.set(t.id, (seen.get(t.id) ?? 0) + 1); if (k.sign === 'bad') lens.red++; if (k.sign === 'stuck') lens.amber++;
        if (p.key !== s.group) say('another platform than its sentence', `${p.key} for ${s.group}`); if (t.say.text !== s.text || t.mark.sign !== k.sign || t.id !== row.id) say('another sentence or marker', `${t.say.text} / ${s.text}`); if (k.at == null) continue; if (!k.between) here[k.at] = (here[k.at] ?? 0) + 1;
        if (row.state !== 'merged' && t.state.x * L + HALF_CARRIAGE > STATION.merged * L - HALL) say('a carriage on the floor of the hall that is not merged', `${(t.state.x * L).toFixed(0)} of ${L}`); if (row.state === 'merged' && t.state.x * L - HALF_CARRIAGE < STATION.merged * L - HALL) say('a merged carriage that is not whole in the hall', `${t.state.x * L}`);
      }
      const said = Object.fromEntries(Object.entries(p.here).filter(([, n]) => n)); if (JSON.stringify(Object.entries(said).sort()) !== JSON.stringify(Object.entries(here).sort())) bad.say(`${at}: a board counts what does not stand in its column`, p.tracks[0].row, `${JSON.stringify(said)} for ${JSON.stringify(here)}`);
      const own = GROUPS.find((g) => g.id === p.key); if (own && p.label !== own.label) bad.say(`${at}: the name of a platform`, p.tracks[0].row, `${p.label} for ${own.label}`); if (new Set(p.tracks.map((t) => t.n)).size !== p.tracks.length || p.tracks.some((t, i) => i && t.n !== p.tracks[i - 1].n + 1)) bad.say(`${at}: the numbers of the tracks`, p.tracks[0].row, p.tracks.map((t) => t.n).join());
      for (const id of p.tracks.flatMap((t) => milestonesOf(t.row, NOW).list.map((m) => m.id))) if (!p.has.includes(id)) bad.say(`${at}: a station that a row has is not there`, p.tracks[0].row, id);
    }
    for (const row of rows) if (seen.get(row.id) !== 1) bad.say(`${at}: not once`, row, `${seen.get(row.id) ?? 0} times`); if (seen.size !== rows.length || lay.counts.branches !== rows.length) bad.say(`${at}: the number of branches`, rows[0], `${seen.size}, ${lay.counts.branches} for ${rows.length}`); if (lay.counts.red !== lens.red || lay.counts.amber !== lens.amber) bad.say(`${at}: the lenses`, rows[0], `${JSON.stringify(lay.counts)} for ${JSON.stringify(lens)}`);
  }
  bad.none('platforms');
});

// ---- the two drawings, read from the page ----
const stagesOf = (rows, now) => { const document = makeDocument(); const before = globalThis.document; globalThis.document = document; try { const box = drawLanes({ stages: STAGES, now }, rows, { document, hue: () => 0, open: new Set(), events: async () => null, onOpen() {}, groupBy: 'action', folded: new Set() }); return new Map(box.querySelectorAll('[data-lane-row]').map((n) => { const mark = n.querySelector('.blhere'); const cell = mark?.closest('.blcell'); return [n.dataset.laneRow, { group: n.dataset.group, text: clean(n.querySelector('.blsay')), next: clean(n.querySelector('.blnext')), lead: n.querySelector('.blsay').dataset.sign, sign: mark?.dataset.here ?? null, step: cell?.dataset.step ?? null, gate: 'gate' in (cell?.dataset ?? {}), word: mark ? clean(cell.querySelector('.blword')) : '' }]; })); } finally { globalThis.document = before; } };
test('BRN-T59 s3 one of every kind in both views: the same group, sentence, sign and step, one number', () => {
  const bad = collect(); const met = new Set(); let n = 0; for (const rows of chunks(yardKinds().rows, 30)) {
    const a = stagesOf(rows, NOW); const y = readYard(yardOf(rows, { now: NOW })); for (const row of rows) {
      const s = a.get(row.id); const t = y.tracks.get(row.id); const say = (what, more) => bad.say(what, row, more); if (!t) { say('not in the yard', ''); continue; } n++; met.add(s.text.replace(/\d+/g, 'N'));
      if (t.group !== s.group) say('the group', `${t.group} for ${s.group}`); if (!t.label.includes(s.text)) say('the sentence on the label', `"${t.label}" for "${s.text}"`); if (s.next && t.bold !== s.next) say('the bold next step', `"${t.bold}" for "${s.next}"`); if ((t.sign ?? null) !== s.sign) say('the sign', `${t.sign} for ${s.sign}`); if (t.lead !== s.lead) say('the sign before the sentence', `${t.lead} for ${s.lead}`);
      if (!t.aria.includes(s.text) || !t.aria.includes(row.branch) || !t.aria.includes(row.repo) || !new RegExp(`(^|\\D)${t.number}(\\D|$)`).test(t.aria)) say('what a reader aloud says', t.aria);
      const car = t.carriage; if (!s.step) { if (car) say('a carriage on a base branch', ''); continue; } if (!car) { say('no carriage', ''); continue; }
      if (car.number !== t.number || !/^\d+$/.test(t.number)) say('the number on the label and on the carriage', `"${t.number}" and "${car.number}"`); const want = s.gate ? (STATION[s.step] + STATION.ci) / 2 : STATION[s.step]; if (Math.abs(car.x - y.X0 - want * y.L) > 1.5) say(`the carriage does not stand ${s.gate ? 'before' : 'at'} ${s.step}`, `${(car.x - y.X0).toFixed(0)} of ${y.L}, want ${(want * y.L).toFixed(0)}`);
      if ((t.lamp ?? null) !== (LAMP[s.sign] ?? (sentenceOf(row, NOW).tone === 'unknown' ? 'ask' : null)) || t.gate !== SHUT.includes(s.sign)) say('the lamp and the gate that are drawn', `${t.lamp}, ${t.gate ? 'gate' : 'no gate'} for ${s.sign}`); const word = markerOf(row, NOW).word ?? ''; if (t.word !== word || (word && s.word !== word)) say('the word after the lamp', `"${t.word}" in the yard, "${s.word}" in Stages, for "${word}"`);
    }
  }
  assert.ok(n > 300 && met.size > 40, `${n} rows, ${met.size} sentences`); bad.none('Stages and the yard');
});

// IBM Plex Sans, from its font file: the width of the letters 32 to 126 in thousandths of the size.
const PLEX = { 400: [236, 284, 419, 713, 598, 927, 694, 242, 335, 335, 450, 600, 272, 399, 272, 383, 600, 600, 600, 600, 600, 600, 600, 600, 600, 600, 292, 292, 600, 600, 600, 477, 891, 641, 653, 621, 671, 583, 559, 695, 707, 400, 510, 634, 501, 812, 707, 708, 606, 708, 640, 581, 572, 678, 609, 891, 613, 593, 580, 317, 383, 317, 600, 565, 600, 534, 580, 503, 580, 549, 324, 528, 568, 250, 250, 527, 272, 873, 568, 560, 580, 580, 367, 487, 351, 568, 492, 768, 507, 499, 464, 343, 314, 343, 600], 600: [236, 309, 471, 656, 600, 960, 713, 260, 337, 337, 556, 600, 299, 402, 299, 437, 600, 600, 600, 600, 600, 600, 600, 600, 600, 600, 319, 319, 600, 600, 600, 493, 899, 672, 663, 642, 689, 600, 577, 712, 719, 423, 545, 678, 521, 817, 719, 712, 641, 712, 664, 611, 580, 689, 638, 949, 655, 632, 599, 329, 437, 329, 600, 559, 600, 559, 600, 513, 600, 558, 350, 545, 588, 275, 275, 562, 294, 888, 588, 563, 600, 600, 393, 499, 374, 588, 524, 819, 544, 524, 502, 363, 376, 363, 600] }; const wide = (text, size, weight) => [...String(text)].reduce((n, c) => n + (PLEX[weight][c.charCodeAt(0) - 32] ?? 1000), 0) * size / 1000;
const MAY = ['.bynamestart', '.bystate', '.byproj2']; // lead, 12-23: only these three may be shortened; the end of a name and the next step never
test('BRN-T59 s4 every row is drawn once, a folded platform draws none, no word is cut', () => {
  for (const by of ['action', 'project']) for (const n of [5, 19, 90]) {
    const rows = yardRows(n); const y = readYard(yardOf(rows, { now: PAGE_NOW, groupBy: by })); assert.deepEqual(y.order.toSorted(), rows.map((r) => r.id).toSorted(), `${n} rows by ${by}: the tracks`); assert.deepEqual(y.labels.toSorted(), rows.map((r) => r.id).toSorted(), `${n} rows by ${by}: the labels`);
    for (const row of rows) { const t = y.tracks.get(row.id); const s = sentenceOf(row, PAGE_NOW); assert.ok(t.label.includes(row.branch) && t.label.includes(s.text), `${t.label} has not all of "${row.branch}" and "${s.text}"`); assert.doesNotMatch(t.label + t.word, /…|\.\.\./); }
  }
  const rows = yardRows(90); const y = readYard(yardOf(rows, { now: PAGE_NOW, folded: new Set(['quiet', 'base']) })); assert.equal(y.order.length, 32); assert.deepEqual(y.heads.filter((h) => !h.open).map((h) => [h.key, h.count]), [['quiet', 57], ['base', 1]], 'folded, with their number');
  const css = readFileSync(new URL('../public/branch-yard.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''); const cut = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, , rule]) => /ellipsis|line-clamp/.test(rule)).map(([, who]) => who.trim().replace(/^\.byard /, '')); assert.deepEqual(cut.toSorted(), MAY.toSorted(), 'what may be shortened with dots');
  const usual = yardRows(19); const box = yardOf(usual, { now: PAGE_NOW }); for (const b of box.querySelectorAll('[data-row]')) { // the box is 420 px: 4 px at its right side, 16 for the number, 8 between
    const row = usual.find((x) => x.id === b.dataset.row); const q = (sel) => clean(b.querySelector(sel)); assert.equal(b.querySelector('.byname').title, row.branch, 'the whole name in the tooltip'); assert.equal(q('.bynamestart') + q('.bynameend'), row.branch); assert.equal(q('.bynext'), `${sentenceOf(row, PAGE_NOW).next ? `Next: ${sentenceOf(row, PAGE_NOW).next}` : ''}`);
    const room = parseFloat(b.style.getPropertyValue('width')) - 28; const project = 12 + wide(q('.byproj2'), 11, 400); const name = 14 + 6 + wide(row.branch, 13, 600) + 6 + project + (b.querySelector('.bycam') ? 20 : 0); const say = 19 + wide(clean(b.querySelector('.bystate')), 12, 400) + 4 + wide('Next: ', 12, 400) + wide(q('b'), 12, 600);
    assert.ok(name <= room && project <= room * 0.35 && say <= room, `${row.branch}: the name line ${name.toFixed(0)}, the sentence ${say.toFixed(0)}, room ${room}: nothing of the usual rows is shortened at 1920`);
  }
});

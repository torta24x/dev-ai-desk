// BRN-T49 [sev:high] Dev Desk T-0208 clarity round 2: Stages, Dial and window say the same about each branch, and the tags add up (public/branch-progress.js, branch-lanes.js, branch-dial.js, branch-detail.js, branches.js).
// Owner words (2026-12-22 15:05, verbatim): "the completed branch and incompleted branch seems to be same ... it just is not comprehensible in terms of where we are for that particular branch ... still the clarity is missing"
// Owner words (2026-12-22 16:20, verbatim): "the curretn dev desk barch UI is more confusion , use playwrite to agive acces sto a agent haiku withjout any context ... then you improvide on it 2 tmes"
// BRN-T49 s1 every branch the desk can make: the marker follows its sentence; amber or red never stands at CI tests that passed, but for commits that CI never saw, a review that asks for changes and a local check that failed.
// Changed 12-23 (lead; that round was of the third view, deleted by the owner on 12-25, T-0277: 'Simply delete the 3D version of branches'; the rule stays): in "Needs action" the marker has the sign of its sentence, red or amber, in every row; what runs has the ring in every row.
// BRN-T49 s2 one of each kind of them, and the shapes of the real rows, drawn three times: the same place, sign, words and numbers in Stages, on the Dial and in the window.
// BRN-T49 s3 nothing that is not merged looks finished, in any of the three. s4 in the drawings: no triangle and no square over the word "passed", and none at a CI point that passed.
// BRN-T49 s5 the project tags and the category tags each add up to All, and All is what is drawn: both views, with and without Finished, "Needs action" and the quiet rows. s6 the same inside one project and one category.
// Changed 12-23 (T-0223, owner 09:25): "no need for main , as most will be merged to dev , barnches that are merged to dev adn deokoyed on aws should show all green and should disapper in next 24 hrs": only a complete branch has the check and looks finished; one that waits for the deploy is solid to Merged and no further, and counts as not finished; the complete ones of the last day are always in sight, "Finished n" adds the ten others.
// Changed 12-24 (T-0235), owner: "the representation seems the other way around ... we start off with the feature branch on top, and as we move towards center, we're progressing towards deploying to AWS": the Dial is read from the rim inward: which band holds the marker, how far in the solid line comes (s2, s3, s4),
//   and that is also what dialOf says; a person who is next after CI passed has the triangle at the inner edge of the band GitHub CI, beside the passed run. Its switch is the chip "Done (48 h)" (s5, s6).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ciLess, dialOf as standsAt, markerOf, milestonesOf, sentenceOf, shortOf } from '../public/branch-progress.js';
import { drawLanes } from '../public/branch-lanes.js';
import { drawDial } from '../public/branch-dial.js';
import { drawDetail } from '../public/branch-detail.js';
import { everyBranch, NOW as EVERY_NOW, rowFor } from './brn-every.mjs';
import { crowdOf, NOT_FINISHED, NOW, pageOf, shapes, spokeOf, STAGES, viewOf } from './brn-shapes.mjs';
import { bandOf, discOf } from './brn-turned.mjs'; // the bands of the plan, written there as numbers and not read from the code
import { makeDocument } from './fake-dom.mjs';

const clean = (n) => (n?.textContent ?? '').replace(/\s+/g, ' ').trim(); const digits = (t) => String(t ?? '').match(/\d+/g) ?? []; const shapeOf = (t) => String(t ?? '').replace(/\d+/g, 'N');
const alarm = (sign) => sign === 'stuck' || sign === 'bad'; const merged = (row) => row.state === 'merged' && row.complete !== false; const waits = (row) => row.state === 'merged' && row.complete === false;
// CI passed and nothing else at that step says no: the newest commits are pushed, no reviewer asked for changes, and the local check did not fail.
// The last one is a ruling (lead, 12-22): then the marker stays at CI tests with "fix, run again"; half way to Merged is only for review, merge and mark ready.
const passed = (row) => row.cells.ci?.s === 'green' && row.cells.pushed?.s !== 'behind' && row.cells.review?.s !== 'changes' && row.cells.proof?.s !== 'failed';
const collect = () => { const faults = new Map(); let n = 0; return { say: (what, row, more = '') => { n++; if (!faults.has(what)) faults.set(what, `${what}: ${more} (${row.branch}, ${row.state}; ${Object.entries(row.cells).map(([k, c]) => `${k} ${c.s}`).join(', ')})`); }, none: (text) => assert.equal(faults.size, 0, `${text}: ${n} faults of ${faults.size} kinds, one of each:\n${[...faults.values()].slice(0, 12).join('\n')}`) }; };

// The clocks of the two sources differ: every row is drawn at the time it was made for.
// In "Needs action" a person sees at the marker that he is asked, from the first minute on: the triangle with its word, or the red sign at the step that failed.
// The only exception: a base branch has no steps, so no marker; the triangle stands at its sentence (base-behind).
let kinds = null; const noMarker = new Set();
function oneOfEach() { // one row of every kind that a person can tell apart: its sentence, its marker and what each step of it is
  if (kinds) return kinds; const out = new Map(); let n = 0; const bad = collect();
  for (const [project, facts, repo, read] of everyBranch()) {
    const row = { ...rowFor(facts, repo, read), repo: project }; if (project === 'NO_CI' || project === 'LAMP') row.noCi = true; n++;
    const m = milestonesOf(row, EVERY_NOW); const s = sentenceOf(row, EVERY_NOW); const k = markerOf(row, EVERY_NOW);
    if (k.tip !== s.text) bad.say('the tooltip is not the sentence', row, `"${k.tip}" for "${s.text}"`); if (k.at !== m.id || k.sign !== m.sign) bad.say('the marker is not the milestone', row, JSON.stringify(k));
    if (k.word != null && (k.word !== s.do || !alarm(k.sign) || !k.word || k.word.length > 17)) bad.say('the word under the marker', row, JSON.stringify(k)); if (k.sign === 'stuck' && s.next && !k.word) bad.say(`a triangle that does not say what to do (${s.id})`, row, `"${s.text}"`); if (k.word && !s.next) bad.say(`a word, but nothing to do (${s.id})`, row, k.word);
    for (const d of digits(k.word)) if (!digits(s.text).includes(d)) bad.say('a number that the sentence does not have', row, `${k.word} / ${s.text}`);
    if (k.between && !(k.at === 'ci' && k.sign === 'stuck' && passed(row) && !merged(row) && m.list[m.here + 1]?.id === k.next)) bad.say('half way, but CI did not pass, or it is not a person who is waited for', row, JSON.stringify(k)); if (!k.between && k.next != null) bad.say('a next step without half a way', row, JSON.stringify(k));
    if (k.at === 'ci' && alarm(k.sign) && !k.between && passed(row)) bad.say(`${k.sign} at CI tests, which passed (${s.id})`, row, JSON.stringify(k)); if ((k.sign === 'check') !== merged(row) && !m.trunk) bad.say('a check on what is not merged, or none on what is', row, `${k.sign}`);
    if (s.group === 'action' && m.trunk) noMarker.add(s.id); else if (s.group === 'action' && !(alarm(k.sign) && k.word) && !(k.sign === 'bad' && m.list[m.here].tone === 'bad')) bad.say(`needs action, but the marker does not show it (${s.id})`, row, JSON.stringify(k)); if (k.sign === 'stuck' && s.group !== 'action') bad.say(`a triangle outside "Needs action" (${s.id})`, row, s.text);
    if (s.group === 'action' && !m.trunk && (k.sign !== s.tone || !alarm(s.tone))) bad.say(`the sign of the marker is not that of the sentence (${s.id})`, row, `${k.sign} for ${s.tone}`); if (s.tone === 'run' && k.sign !== 'run') bad.say(`one state, two signs (${s.id})`, row, `${k.sign}: "${s.text}"`);
    const key = JSON.stringify([s.id, shapeOf(s.text), k.at, k.between, k.next, k.sign, shapeOf(k.word), m.list.map((q) => [q.id, q.state, q.tone === 'bad'])]); if (!out.has(key)) out.set(key, { ...row, id: (0x490000 + out.size).toString(16).padStart(16, '0'), branch: `${row.branch}-${out.size}` });
  }
  kinds = { rows: [...out.values()], n, bad }; return kinds;
}
test('BRN-T49 s1 every branch the desk can make: the marker, its word and its tooltip follow the sentence', () => { const { rows, n, bad } = oneOfEach(); console.log(`${n} branches, ${rows.length} kinds`); assert.ok(n > 50_000 && rows.length > 60, `${n} branches, ${rows.length} kinds`); bad.none('the marker'); assert.deepEqual([...noMarker], ['base-behind'], 'the exceptions'); });

// ---- what each of the three drawings says, read from the page and not from the code ----
const SIGN = { done: 'check', here: 'dot' }; // the names of the Dial for the signs of the Stages rows
function stagesSays(box, row) {
  const n = box.querySelectorAll('[data-lane-row]').find((x) => x.dataset.laneRow === row.id); assert.ok(n, `the row of ${row.branch}`); const marks = n.querySelectorAll('.blhere'); const cell = marks[0]?.closest('.blcell'); const gate = Boolean(marks[0]) && ('gate' in marks[0].dataset || 'gate' in cell.dataset);
  return { n, marks: marks.length, step: cell?.dataset.step ?? null, gate, sign: marks[0]?.dataset.here ?? null, word: cell ? clean(cell.querySelector('.blword')) : '', text: clean(n.querySelector('.blsay')), lead: n.querySelector('.blsay').dataset.sign, tip: marks[0]?.title || cell?.title || '', cell: (id) => n.querySelectorAll('.blcell').find((c) => c.dataset.step === id) };
}
// T-0235 (12-24), owner: "the representation seems the other way around. So the representation should have been that we start off with the feature branch on top, and as we move towards center, we're progressing towards deploying to AWS. So the center part would be, let's say, deployed. Before that would be dev"
const INWARD = ['branch', 'proof', 'ci', 'merged', 'live']; const went = (c) => ['good', 'run', 'bad', 'info'].includes(c?.tone);
// The ring a branch must stand on, by its cells alone: complete = the centre, merged = the band before it, else as far in as its newest commits have a run.
const ringFor = (row) => (merged(row) ? 'live' : waits(row) ? 'merged' : went(row.cells.ci) ? 'ci' : went(row.cells.proof) && row.cells.proof.s !== 'older' ? 'proof' : 'branch');
const RINGS = { build: ['branch', 'proof'], pr: ['branch', 'proof'], ci: ['ci'], merged: ['merged'], live: ['live'] }; // the rings that say the same as a step of Stages
function dialSays(box, row) {
  const [cx, cy] = [Number(box.dataset.cx), Number(box.dataset.cy)]; const R = Number(box.dataset.r) - 22; const g = spokeOf(box, row.id); assert.ok(g, `the line of ${row.branch}`); const name = box.querySelectorAll('[data-row]').find((x) => x.dataset.row === row.id); const far = (p) => { const [x, y] = /translate\((\S+) (\S+?)\)/.exec(p.getAttribute('transform')).slice(1).map(Number); return Math.hypot(x - cx, y - cy); };
  const points = g.querySelectorAll('[data-kind]').filter((p) => p.dataset.lane && p.getAttribute('transform')); const marks = points.filter((p) => 'now' in p.dataset); const ring = marks[0] ? bandOf(far(marks[0]), R) : null; const wedge = box.querySelectorAll('[data-wedge]').find((x) => x.dataset.wedge === row.id);
  const ends = (list) => Math.min(R, ...list.flatMap((p) => (p.getAttribute('d').match(/[ML]\s*(-?[\d.]+) (-?[\d.]+)/g) ?? []).map((q) => { const [x, y] = q.slice(1).trim().split(' ').map(Number); return Math.hypot(x - cx, y - cy); })));
  return { g, R, far, points, marks: marks.length, ring, sign: marks[0] ? SIGN[marks[0].dataset.g] ?? marks[0].dataset.g : null, short: clean(name.querySelector('.brsay')), quiet: 'done' in name.querySelector('.brsay').dataset, label: name.getAttribute('aria-label'), solid: ends(g.querySelectorAll('.brway')), full: ends((wedge?.querySelectorAll('path') ?? []).filter((p) => p.dataset.part === 'done')), checks: g.querySelectorAll('.brcheck').length };
}
async function windowSays(row, now) {
  const document = makeDocument(); const before = globalThis.document; globalThis.document = document; try { const d = drawDetail(row, { document, win: { URL, setTimeout, clearTimeout }, repo: { name: row.repo, hue: 0 }, stages: STAGES, now, shots: false, openTicket() {}, onClose() {} }); document.body.append(d.el); await Promise.resolve(); const say = d.el.querySelector('.bdsay'); const out = { text: clean(say), tone: say.dataset.tone, case: say.dataset.case, sign: say.querySelector('.brg').dataset.g, ahead: d.el.querySelectorAll('li').filter((x) => x.dataset.way === 'ahead').map(clean).join(' '), done: d.el.querySelectorAll('li').filter((x) => x.dataset.way === 'done').map((x) => x.dataset.stage).filter(Boolean) }; d.destroy(); return out; } finally { globalThis.document = before; }
}
const drawIn = async (draw, rows, now, opts) => { const document = makeDocument(); const before = globalThis.document; globalThis.document = document; try { const box = draw({ ...viewOf(rows), now }, rows, { document, width: 1888, height: 960, hue: () => 0, ...opts }); document.body.append(box); return box; } finally { globalThis.document = before; } };
let drawn = null;
async function thrice() { // [{ row, now, stages, dial, window }]; 30 branches to a circle, so that each stands on its own ring
  if (drawn) return drawn; const own = [...shapes(), ...Object.entries(NOT_FINISHED())].map(([, r], i) => ({ ...r, id: (0x480000 + i).toString(16).padStart(16, '0') })); const out = [];
  for (const [list, now] of [[own, NOW], [oneOfEach().rows, EVERY_NOW]]) for (let i = 0; i < list.length; i += 30) {
    const rows = list.slice(i, i + 30).sort((a, b) => a.repo.localeCompare(b.repo)); const lanes = await drawIn(drawLanes, rows, now, { open: new Set(), events: async () => null, onOpen() {}, groupBy: 'action', folded: new Set() }); const dial = await drawIn(drawDial, rows, now);
    for (const row of rows) out.push({ row, now, stages: stagesSays(lanes, row), dial: dialSays(dial, row), window: await windowSays(row, now) });
  }
  drawn = out; return out;
}

// T-0235 (12-24), owner: "the representation seems the other way around. So the representation should have been that we start off with the feature branch on top, and as we move towards center, we're progressing towards deploying to AWS. So the center part would be, let's say, deployed. Before that would be dev"
test('BRN-T49 s2 Stages, Dial and window: the same place, sign, words and numbers', async () => {
  const bad = collect(); const met = new Set(); let half = 0; for (const { row, now, stages: a, dial: b, window: w } of await thrice()) {
    const k = markerOf(row, now); const s = sentenceOf(row, now); const trunk = k.at == null; met.add(s.id); if (k.between) half++; const say = (what, more) => bad.say(what, row, more);
    if (a.marks !== (trunk ? 0 : 1) || b.marks !== (trunk ? 0 : 1)) say('markers', `${a.marks} in Stages, ${b.marks} on the Dial`); if (a.text !== s.text || w.text !== s.text || !(merged(row) || b.label.includes(s.text))) say('the sentence', `${a.text} / ${b.label} / ${w.text}`); if (w.case !== s.id || w.tone !== s.tone) say('the window has another case', `${w.case} ${w.tone}`); if (b.short !== shortOf(row, now).text) say('the words beside the name', `${b.short} for ${shortOf(row, now).text}`); if (trunk) continue;
    const want = k.between ? { step: k.next, gate: true } : { step: k.at, gate: false }; if (a.step !== want.step || a.gate !== want.gate) say('the place in Stages', `${a.step} ${a.gate} for ${JSON.stringify(want)}`); const ring = ringFor(row); if (b.ring !== ring || standsAt(row, now).ring !== ring) say('the place on the Dial', `${b.ring}, dialOf ${standsAt(row, now).ring}, want ${ring}`); if (!merged(row) && !RINGS[k.at].includes(b.ring) && !(k.at === 'ci' && !went(row.cells.ci)) /* only a review: Stages has it at CI tests, the band of the runs has none */ && !(['build', 'pr'].includes(k.at) && b.ring === 'ci' && milestonesOf(row, now).list.find((q) => q.id === 'ci')?.state === 'early')) say('Stages and the Dial at two places', `${k.at} in Stages, ${b.ring} on the Dial`); const ran = k.sign === 'dot' && ['proof', 'ci'].includes(b.ring) && row.cells[b.ring].tone === 'good'; /* nothing to do and its last run passed: the marker is that run */ if (a.sign !== k.sign || b.sign !== (ran ? 'good' : k.sign) || (standsAt(row, now).sign !== k.sign)) say('the sign', `${a.sign} in Stages, ${b.sign} on the Dial, ${k.sign}`);
    if (k.word && a.word !== k.word) say(`the word under the triangle (${s.id})`, `"${a.word}" for "${k.word}"`); if (!a.tip.includes(s.text)) say('the tooltip of the marker', `"${a.tip}" for "${s.text}"`); for (const d of alarm(k.sign) ? digits(a.word) : []) if (!digits(s.text).includes(d)) say('a number that the sentence does not have', `"${a.word}" for "${s.text}"`);
  }
  assert.ok(met.size >= 30 && half >= 3, `${met.size} sentences, ${half} times half way`); bad.none('the three drawings');
});
// T-0235 (12-24), owner: "the representation seems the other way around. So the representation should have been that we start off with the feature branch on top, and as we move towards center, we're progressing towards deploying to AWS. So the center part would be, let's say, deployed. Before that would be dev"
test('BRN-T49 s3 nothing that is not merged looks finished', async () => {
  const bad = collect(); let n = 0; for (const { row, now, stages: a, dial: b, window: w } of await thrice()) {
    const say = (what, more = '') => bad.say(what, row, more); const m = milestonesOf(row, now); const fill = ['merged', 'live'].filter((id) => ['in', 'out'].some((h) => a.cell(id)?.dataset[h] === 'done')); const edge = 0.36 * b.R; const disc = discOf(b.R); // where the band Merged begins; the centre
    if (merged(row)) { if (a.sign !== 'check' || b.checks !== 1 || !('done' in b.g.dataset) || Math.abs(b.solid - disc) > 1.5 || Math.abs(b.full - disc) > 1.5) say('merged, but it does not look so', `${a.sign}, ${b.checks} checks, solid to ${b.solid.toFixed(0)}, filled to ${b.full.toFixed(0)}, the centre is ${disc.toFixed(0)}`); continue; } n++;
    if (waits(row)) { // merged and not deployed: solid as far as Merged, no check, nothing to do
      if (a.sign !== 'dot' || a.step !== 'merged' || b.sign !== 'dot' || b.checks || w.sign === 'merge' || 'done' in a.n.dataset || 'done' in b.g.dataset || a.cell('merged').dataset.out === 'done' || ['in', 'out'].some((h) => a.cell('live')?.dataset[h] === 'done') || b.solid > edge || b.solid < disc + 2 || Math.abs(b.solid - b.full) > 1.5) say('waiting, but it does not look so', `${a.sign} at ${a.step}, ${b.checks} checks, ${b.solid.toFixed(0)} between ${edge.toFixed(0)} and ${disc.toFixed(0)}`); continue;
    }
    if (a.sign === 'check' || a.lead === 'check' || 'done' in a.n.dataset) say('Stages: a check or the look of a finished row', `${a.sign} ${a.lead}`); if (fill.length) say('Stages: the line or the ground is done at a step that comes later', fill.join()); if (a.cell('merged')?.dataset.state === 'done') say('Stages: Merged is done');
    if (b.checks || 'done' in b.g.dataset || b.quiet) say('Dial: a check, or the words of a finished one', `${b.checks}, ${b.short}`); if (m.id && (b.solid < edge + 2 || b.full < edge + 2)) say('Dial: solid or filled as far as Merged', `${b.solid.toFixed(0)}, ${b.full.toFixed(0)}, Merged begins at ${edge.toFixed(0)}`);
    if (w.sign === 'merge') say('window: the merge sign before the sentence', w.text); if (/^Merged \d/.test(b.short)) say('Dial: "Merged" with a date', b.short); if (['dev', 'main'].some((id) => w.done.includes(id) && !['merged', 'moved', 'info'].includes(row.cells[id].s))) say('window: a merge that did not happen', w.done.join());
  }
  assert.ok(n > 60, `${n} not merged`); bad.none('finished or not');
});
// T-0235 (12-24), owner: "the representation seems the other way around. So the representation should have been that we start off with the feature branch on top, and as we move towards center, we're progressing towards deploying to AWS. So the center part would be, let's say, deployed. Before that would be dev"
test('BRN-T49 s4 no triangle and no square over "passed", and none at a CI point that passed', async () => {
  const bad = collect(); let n = 0; for (const { row, now, stages: a, dial: b } of await thrice()) {
    const say = (what, more = '') => bad.say(what, row, more); const k = markerOf(row, now); if (alarm(a.sign) && /passed/i.test(a.word)) say(`Stages: ${a.sign} over "passed"`, a.word); if (k.at !== 'ci' || !passed(row) || merged(row)) continue; n++; const ci = a.cell('ci');
    if (!/^passed$/.test(clean(ci.querySelector('.blword')))) say('Stages: CI passed, but the word under it is another', clean(ci.querySelector('.blword'))); if (ci.dataset.tone === 'bad') say('Stages: the red of a failure at CI tests that passed'); if (ci.querySelectorAll('.blhere').some((x) => alarm(x.dataset.here))) say('Stages: an alarm at CI tests that passed');
    if (k.between && ci.dataset.out !== 'done') say('Stages: the line stops before the marker', ci.dataset.out); if (k.between && a.cell(k.next).dataset.out === 'done') say('Stages: the line goes on after the marker');
    const ring = b.points.filter((p) => bandOf(b.far(p), b.R) === 'ci'); const runs = ring.filter((p) => p.dataset.kind === 'ci'); const mark = b.points.find((p) => 'now' in p.dataset); if (runs.length !== 1) say('Dial: not one point for the run that passed', ring.map((p) => p.dataset.kind).join()); if (runs.some((p) => alarm(p.dataset.g) || (p.dataset.shape ?? 'passed') !== 'passed')) say('Dial: an alarm at the run that passed'); if (ring.some((p) => p !== mark && alarm(p.dataset.g))) say('Dial: an alarm that is not the marker');
    if (k.between && (!mark || mark === runs[0] || mark.dataset.g !== 'stuck' || !(b.far(mark) < b.far(runs[0])))) say('Dial: the person who is next does not stand further in than the run that passed'); if (alarm(mark?.dataset.g) && !k.between) say('Dial: an alarm, but no person is next', mark.dataset.g); if (Math.abs(b.solid - b.far(mark)) > 1.5) say('Dial: the solid line does not end at the marker', b.solid.toFixed(0));
  }
  assert.ok(n >= 3, `${n} with CI passed`); bad.none('alarms');
});

// ---- the tags ----
const fresh = () => { const rows = [...crowdOf(34), ...shapes().map(([, r]) => r).filter((r) => r.want.trunk), ...Object.values(NOT_FINISHED())]; const last = shapes().find(([k]) => k === 'mergedNoPr')[1]; return [...rows, { ...last, repo: 'attic', branch: 'docs/only-finished' }].map((r, i) => ({ ...r, id: (0x470000 + i).toString(16).padStart(16, '0'), ...(merged(r) && i % 3 === 0 ? { recent: false, completeAt: NOW - 30 * 3600_000 - i } : {}) /* the last day and before it */ })).sort((a, b) => a.repo.localeCompare(b.repo)); }; // "attic" has nothing but one finished branch
const over = (r) => merged(r) || r.state === 'closed';
async function board() {
  const rows = fresh(); const g = await pageOf(rows, { 'desk-branches': JSON.stringify({ v: 1, fav: [], view: 'stages', viewPicked: true, folds: { quiet: false, base: false } }) }); const n = (x) => Number(clean(x)); const all = (sel) => g.root.querySelectorAll(sel); const less = new Map([...new Set(rows.map((r) => r.repo))].map((p) => [p, ciLess(rows.filter((r) => r.repo === p))]));
  const press = async (k) => { const b = g.key(k); assert.ok(b, `the button ${k}`); await b.click(); await g.wait(); };
  const tags = () => { const t = Object.fromEntries(all('.brtagpick').map((x) => [x.dataset.tag, n(x.querySelector('.brtagcount'))])); const c = Object.fromEntries(all('.brcat').map((x) => [x.dataset.cat, n(x.querySelector('.brcatcount'))])); const sum = (o) => Object.entries(o).filter(([k]) => k).reduce((a, [, v]) => a + v, 0); return { all: t[''], projects: sum(t), cats: c[''], kinds: sum(c), t, c }; };
  // What stands on the page, the finished ones apart: rows in Stages, lines on the Dial.
  const there = () => { const ids = g.root.dataset.view === 'dial' ? g.dial() : g.rows(); const own = ids.map((id) => rows.find((r) => r.id === id)); return { open: own.filter((r) => !over(r)).length, done: own.filter(over).length }; };
  return { ...g, rows, press, tags, there, is: (k) => g.key(k)?.getAttribute('aria-pressed') === 'true', action: (r) => sentenceOf(less.get(r.repo) ? { ...r, noCi: true } : r, NOW).group === 'action' };
}
const want = (g, { quiet = false, action = false, tag = null, cat = null } = {}) => g.rows.filter((r) => !over(r) && (action ? g.action(r) : quiet || r.state !== 'quiet') && (!tag || r.repo === tag) && (!cat || r.kind === cat)).length;
// T-0235 (12-24), owner: "whatever has been done branches, right, for the past 48 hours or 28 hours, I should be able to toggle see and unsee them. Right now there's no option to unsee them, so I'm not able to see exactly which branches are actually pending."
test('BRN-T49 s5 the parts add up to All, and All is what is drawn', async () => {
  const g = await board(); const wrong = []; const fresh = g.rows.filter((r) => merged(r) && r.recent).length; const old = Math.min(10, g.rows.filter(over).length - fresh); const done = fresh + old; assert.ok(fresh >= 3 && old >= 3, `${fresh} of the last day, ${old} older`); assert.ok(done >= 5 && want(g, { quiet: true }) > want(g), 'finished and quiet ones are there'); const seen = {}; const lately = g.rows.filter(merged).length; const key = (view) => (view === 'dial' ? 'x:done48' : 'x:done'); assert.ok(lately > fresh + 2 && g.rows.some((r) => r.state === 'closed'), `${lately} complete, all in the last 48 h`);
  for (const view of ['stages', 'dial']) for (const quiet of [false, true]) for (const action of [false, true]) for (const finished of [false, true]) {
    await g.press(`v:${view}`); if (quiet !== /^Hide/.test(clean(g.key('x:quiet')))) await g.press('x:quiet'); if (g.is('c:action')) await g.press('c:action'); if (g.is(key(view)) !== finished) await g.press(key(view)); if (action) await g.press('c:action');
    const t = g.tags(); const all = want(g, { quiet, action }); const at = `${view}, ${quiet ? 'quiet' : 'no quiet'}, ${action ? 'needs action' : 'no filter'}, finished ${finished ? 'on' : 'off'}`; const now = g.there(); seen[at] = t;
    if (t.all !== all || t.projects !== all || t.cats !== all || t.kinds !== all) wrong.push(`${at}: All ${t.all}, projects ${t.projects}, All of the categories ${t.cats}, categories ${t.kinds}, want ${all}`); if (now.open !== all) wrong.push(`${at}: ${now.open} drawn, All says ${t.all}`);
    const dial = view === 'dial'; const chip = g.key(key(view)); if (!chip) { wrong.push(`${at}: no Finished tag`); continue; } if (dial && g.key('x:done')) wrong.push(`${at}: two switches`); if (Number((dial ? /^Done \(48 h\) (\d+)$/ : /^Finished (\d+)$/).exec(clean(chip))?.[1]) !== (dial ? lately : done)) wrong.push(`${at}: ${clean(chip)}, want ${dial ? lately : done}`); if (now.done !== (action ? 0 : dial ? (finished ? lately : 0) : finished ? done : fresh)) wrong.push(`${at}: ${now.done} finished ones drawn`);
    if (view === 'dial' && finished && !action && !('attic' in t.t)) wrong.push(`${at}: the project with only finished branches has lines and no tag`);
  }
  assert.deepEqual(wrong, []);
});
test('BRN-T49 s6 inside one project and one category: the project tag, All of the categories and the drawing say the same', async () => {
  const g = await board(); const wrong = []; for (const view of ['stages', 'dial']) { await g.press(`v:${view}`); const chip = view === 'dial' ? 'x:done48' : 'x:done'; if (!g.is(chip)) await g.press(chip);
    for (const tag of [...new Set(g.rows.map((r) => r.repo))].filter((p) => p !== 'attic')) { await g.press(`t:${tag}`); const t = g.tags(); const all = want(g, { tag }); const at = `${view}, ${tag}`; if (t.t[tag] !== all || t.cats !== all || t.kinds !== all || t.all !== want(g)) wrong.push(`${at}: tag ${t.t[tag]}, All of the categories ${t.cats}, categories ${t.kinds}, want ${all}; All ${t.all}, want ${want(g)}`); if (g.there().open !== all) wrong.push(`${at}: ${g.there().open} drawn for ${all}`); }
    await g.press('t'); for (const cat of ['feature', 'docs']) { await g.press(`k:${cat}`); const t = g.tags(); const all = want(g, { cat }); if (t.c[cat] !== all || t.cats !== want(g) || t.kinds !== want(g) || t.projects !== t.all) wrong.push(`${view}, ${cat}: ${t.c[cat]}, want ${all}; All ${t.cats} and ${t.kinds}, want ${want(g)}; projects ${t.projects} of ${t.all}`); if (g.there().open !== all) wrong.push(`${view}, ${cat}: ${g.there().open} drawn for ${all}`); await g.press(`k:${cat}`); }
  }
  assert.deepEqual(wrong, []);
});

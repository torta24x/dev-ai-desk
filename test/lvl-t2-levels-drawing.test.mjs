// LVL-T2 [sev:high] Dev Desk T-0330: the first view of Docs as it is drawn: the way of an ask, the four levels, the key, Compare, the words and the sources (public/docs-flow.js, docs-flow.css).
// Owner words (2026-12-29, verbatim): "I think documentation needs an update. So we have the advanced L1, L2, L3 versions of things that is not reflected anywhere. I need it to be like a graph format. Like how we have created a deployment graph, the similar way it has to be there with slight level of animation. Think it from a customer user perspective, it is very difficult."
// LVL-T2 s1 the first screen: levels, the one in use, the line that says who does what (its model names are the key), the band, 11 steps and 2 caps; the step names are those of the Flow graph (this was to be LVL-T6; cut C3). s2 no code word on it.
// LVL-T2 s3 each step says in 2 to 5 words what it does, and its model in words. s4 a level press changes words and colours only. s5 Compare. s6 the words, in full. s7 what could not be read. s8 the motion starts when it should.
// LVL-T2 s9 the css: once, 5 s at most, nothing under reduced motion, tokens only, contrast. s10 the list of a phone: no motion there (cut C1). s11 the side panel of a step.
// Rework of 2026-12-29 (newcomer read, 6 of 10): LVL-T2 s12 a line under the level buttons says who does what at the level on show; near them it says that a press only shows. s13 the way after a fix: its start has a mark, no line crosses it; no line runs under a label.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hoverRows } from '../public/chainflow.js';
import { cuts, drawnLine, labelBox } from './doc-geo.mjs';
import { CHAIN_EDGES } from './fixtures/docs/chain.mjs';
import { contrast, makeSheets, pageSheets, sheetText } from './fixtures/docs/css.mjs';
import { COUNT, data, draw, every, folds, has, later, model, NAMES, PAGE, SET, STEPS, TABLE, text, wanted, wantedNames, whoDoes, words } from './lvl-lib.mjs';

const cap = (w) => `${w[0].toUpperCase()}${w.slice(1)}`; const summary = (d) => text(d.querySelector('summary')); const cells = (p) => p.all('docs-step').map((n) => [data(n, 'role'), later({ role: data(n, 'role'), variant: data(n, 'variant') }), n]);
const said = (p) => STEPS.map(([r, a]) => { const n = p.step(r, a); assert.ok(n, `a box for ${r}`); return n; });

test('LVL-T2 s1 the first screen: four levels, the one in use, who does what, the band, every step', () => {
  const p = draw(); const bar = p.one('docs-levelbar'); assert.ok(bar, 'the switch'); const b = p.all('docs-level'); assert.deepEqual(b.map((n) => data(n, 'flow')), SET, 'no retired level'); b.forEach((n, i) => assert.ok(text(n).includes(NAMES[i]), text(n))); assert.deepEqual(b.map((n) => n.getAttribute('aria-pressed')), ['false', 'false', 'true', 'false']);
  assert.deepEqual(b.map((n) => data(n, 'inuse') === '1'), [false, false, true, false]); assert.equal(p.all('docs-inuse').length, 1); assert.ok(b[2].contains(p.one('docs-inuse'))); assert.equal(text(p.one('docs-inuse')), 'in use');
  const screen = words(p.host); assert.match(screen, /^Level\b/, 'the row starts with the word Level'); assert.deepEqual(whoDoes(words(p.one('docs-level-says'))), wanted('advanced2')); assert.ok(screen.includes('The names with a coloured dot are AI models. The level sets which model does each step.'), 'the note of the band'); assert.ok(text(p.one('docs-band')).includes('From your ask to finished work') || screen.includes('From your ask to finished work'));
  const names = p.all('docs-key-model'); assert.deepEqual(names.map((n) => [data(n, 'model'), data(n, 'n')]), wantedNames('advanced2')); for (const n of names) { const m = data(n, 'model'); assert.ok(p.one('docs-level-says').contains(n)); assert.equal(text(n), cap(m)); assert.equal(n.title, `${cap(m)} does ${COUNT.advanced2[m]} of 11 steps at Advanced L2`); }
  assert.equal(p.all('docs-step').length, 11); assert.ok(p.all('docs-step').every((n) => n.tagName === 'BUTTON')); assert.deepEqual(p.all('docs-cap').map((n) => [data(n, 'at'), /Your ask/.test(text(n)), /Done/.test(text(n))]), [['start', true, false], ['end', false, true]]); said(p).forEach((n, i) => assert.ok(text(n).startsWith(STEPS[i][2]), text(n)));
});
test('LVL-T2 s1 one set of step names in the desk: each is the one of the Flow graph; a role it does not know keeps its own word', () => {
  has(PAGE, 'stepWord'); const stage = (role) => hoverRows({ id: `s:${role}`, kind: 'stage', loop: { role }, stage: {} }, { nodes: [], edges: [] }, { now: 0 }).find((r) => r.k === 'Who')?.v; const roles = [...new Set(CHAIN_EDGES.flatMap((e) => [e.from, e.to]))].filter((r) => r !== 'start' && r !== 'end'); assert.equal(roles.length, 10);
  for (const r of roles) { assert.ok(stage(r), `the Flow graph names ${r}`); assert.equal(PAGE.stepWord(r, r === 'plan' ? 'r1' : null), stage(r)); } assert.equal(PAGE.stepWord('plan', 'r2+'), `${stage('plan')} again`); assert.equal(PAGE.stepWord('sweep', null), 'sweep');
});
test('LVL-T2 s1 the labels on the arrows say why the work goes back', () => {
  const p = draw(); assert.deepEqual(p.all('docs-arrow-label').map(text).sort(), ['after a fix', 'change the plan', 'needs a fix', 'needs facts', 'tests failed']); assert.equal(new Set(p.all('docs-arrow').map((a) => [data(a, 'from'), data(a, 'to'), data(a, 'kind')].join())).size, 17);
});

test('LVL-T2 s2 no code word stands outside the closed folds, on any level', () => {
  for (const flow of SET) { const p = draw({ flow, tall: false }); assert.ok(p.all('docs-step').length === 11, 'something is drawn'); const all = words(p.host); for (const re of [/\br\d/, /r2\+/, /\brk\b/, /\bdiffer/i, /in force/i, /[[\]]/, /\.md\b/, /\blines? \d/i, /could not be read/i]) assert.doesNotMatch(all, re, `${flow}: ${all}`); }
});

test('LVL-T2 s3 each step says what it does and its model in words, on every level, and to a screen reader', () => {
  for (const flow of SET) { const p = draw({ flow }); said(p).forEach((n, i) => { const want = TABLE[flow][i]; const name = STEPS[i][2]; assert.equal(text(n).toLowerCase(), `${name} ${shortOf(name)} ${want}`.toLowerCase(), `${flow} ${name}`); assert.ok(text(n).endsWith(want)); assert.equal(n.getAttribute('aria-label').toLowerCase(), `${name}, ${shortOf(name)}, ${want}`.toLowerCase()); }); }
});
test('LVL-T2 s3 the short line: 2 to 5 words in each of the 11 boxes, the first sentence of the panel; none in the compact form', () => {
  for (const w of [1872, 1720, 390]) { const p = draw({ w }); said(p).forEach((n, i) => { const got = every(n).filter((x) => data(x, 'testid') === 'docs-step-does'); assert.equal(got.length, 1, `${STEPS[i][2]} at ${w}`); const line = text(got[0]), k = line.split(' ').length; assert.ok(k >= 2 && k <= 5, `${k} words: ${line}`); const box = p.view.layout.boxes.find((b) => b.role === STEPS[i][0] && later(b) === STEPS[i][1]); assert.equal(line.toLowerCase(), p.view.rowsOf(box.id).find((r) => r.text === 'What it does').note.split('.')[0].toLowerCase()); }); assert.ok(!p.all('docs-cap').some((c) => /\b(start|end)$/.test(text(c)))); }
  const c = draw({ w: 1318 }); assert.equal(c.all('docs-step-does').length, 0); said(c).forEach((n, i) => assert.equal(n.getAttribute('aria-label'), `${STEPS[i][2]}, ${TABLE.advanced2[i]}`)); assert.equal(c.view.rowsOf(c.view.layout.boxes.find((b) => b.role === 'build').id)[0].note, DOES.Build, 'the panel says it');
});

test('LVL-T2 s4 another level: the same boxes at the same places; words, colours and counts are new', async () => {
  const p = draw(); const before = said(p), spots = () => said(p).map((n) => ['--x', '--y', '--w', '--h', 'left', 'top', 'width', 'height', 'transform'].map((k) => n.style.getPropertyValue(k)).join()); const was = spots(), look = () => said(p).map((n) => `${n.className} ${data(n, 'model')}`); const colours = look(); assert.ok(new Set(was).size === 11, 'each box has a place');
  await p.press(p.all('docs-level')[0]); assert.deepEqual(p.calls, [['level', 'medium']], 'a press says the level and does nothing more'); p.view.show('medium', { play: true }); assert.ok(said(p).every((n, i) => n === before[i]), 'the boxes are the same nodes'); assert.deepEqual(spots(), was); said(p).forEach((n, i) => assert.ok(text(n).includes(TABLE.medium[i]), text(n))); assert.notDeepEqual(look(), colours); assert.equal(data(p.root(), 'flow'), 'medium');
  assert.deepEqual(whoDoes(words(p.one('docs-level-says'))), wanted('medium')); assert.deepEqual(p.all('docs-key-model').map((n) => [data(n, 'model'), data(n, 'n')]), wantedNames('medium')); assert.deepEqual(p.all('docs-level').map((n) => n.getAttribute('aria-pressed')), ['true', 'false', 'false', 'false']); assert.deepEqual(p.all('docs-level').map((n) => data(n, 'inuse') === '1'), [false, false, true, false], 'the level in use stays marked'); assert.equal(p.calls.length, 1);
});

const compare = (p) => { const d = p.one('docs-compare'); assert.ok(d && d.tagName === 'DETAILS', 'the fold Compare'); return d; };
test('LVL-T2 s5 Compare: a row for each step, a column for each level, marked where it differs from the level before', () => {
  const p = draw(), d = compare(p); assert.equal(summary(d), 'Compare the levels'); const cell = (flow, r, a) => p.all('docs-compare-cell').filter((c) => data(c, 'flow') === flow && data(c, 'role') === r && later({ role: r, variant: data(c, 'variant') }) === a);
  assert.equal(p.all('docs-compare-cell').length, 44); const marks = Object.fromEntries(SET.map((f) => [f, []])); for (const f of SET) STEPS.forEach(([r, a, name], i) => { const got = cell(f, r, a); assert.equal(got.length, 1, `${f} ${name}`); assert.equal(text(got[0]), TABLE[f][i]); if (data(got[0], 'changed')) marks[f].push(name); });
  assert.deepEqual(marks, { medium: [], advanced: ['Plan again', 'Check', 'Fact finding', 'Build', 'Test writing', 'Test run', 'Rework'], advanced2: ['Fact finding', 'Review', 'Final review'], advanced3: ['Rewrite', 'Build', 'Test writing', 'Test run', 'Rework'] });
  const label = cell('advanced2', 'review', false)[0].getAttribute('aria-label') ?? ''; assert.match(label, /changed from Advanced L1$/); const rows = d.querySelectorAll('tr').map((r) => text([...r.children][0])); assert.deepEqual(rows, ['Step', ...STEPS.map((s) => s[2]), 'Steps on Fable']); assert.deepEqual(p.all('docs-compare-count').map((c) => [data(c, 'flow'), text(c)]), [['medium', '1'], ['advanced', '3'], ['advanced2', '6'], ['advanced3', '11']]);
  const head = [...d.querySelectorAll('tr')[0].children].map(text); assert.match(head[3], /Advanced L2.*in use/); assert.ok(!/in use/.test(head[2]));
});
test('LVL-T2 s5 Compare starts open in a high window, closed in a low one and in the list', () => { assert.equal(folds(compare(draw({ tall: true }))), false); assert.equal(folds(compare(draw({ tall: false }))), true); assert.equal(folds(compare(draw({ w: 390, tall: true }))), true); });

// typed from the final texts of 2026-12-29; the first sentence is the short line in the box, the rest stands in the panel and here
const DOES = { 'Your ask': 'What you ask for, in your own words.', Rewrite: 'Makes your ask clear. Your own words stay in it.', Plan: 'Plans the work. It reads the code and writes the instructions for the build.', 'Plan again': 'Improves the plan. This comes after a weak plan or a failed test.', Check: 'Finds gaps in the plan. A second agent checks the plan. It sends a weak plan back.', 'Fact finding': 'Looks up missing facts. It answers a question of the check from the code.', Build: 'Writes the code.',
  'Test writing': 'Writes the tests. This runs at the same time as the build.', 'Test run': 'Runs the tests. A failed test sends the work back to the plan.', Review: 'Looks for faults. It reads the change.', 'Final review': 'Reads everything again. It says done or fix.', Rework: 'Fixes what was found. The faults come from the final review.', Done: 'The work is done and handed to you.' };
const shortOf = (name) => DOES[name].split('.')[0].toLowerCase();
const MEANS = { Level: 'A level sets which AI model does each step. One level is in use at a time.', 'AI model': 'A program that reads and writes text and code. Here:', Agent: 'One run of an AI model on one step.', Effort: 'How long the model may think.', 'Sent back': 'A step found a fault. The work goes to an earlier step.' };
test('LVL-T2 s6 every word of the page has its meaning in the word list, a press away', () => {
  const p = draw(), d = p.one('docs-words'); assert.equal(d?.tagName, 'DETAILS'); assert.equal(folds(d), true, 'closed at first'); assert.equal(summary(d), 'What the words mean'); const all = text(d); for (const [w, t] of Object.entries({ ...MEANS, ...DOES })) { assert.ok(all.includes(t), `${w}: ${t}`); assert.ok(every(d).some((n) => text(n) === w), `the word ${w}`); }
  for (const m of ['Fable', 'Opus', 'Sonnet', 'Haiku']) assert.ok(new RegExp(`Here:[^.]*${m}`).test(all), m); assert.ok(all.includes('A higher level gives more steps to Fable.')); const flat = draw({ m: model({ cells: { 'review/advanced3': 'opus', 'plan1/advanced3': 'opus', 'plan2/advanced3': 'opus', 'check/advanced3': 'opus', 'build/advanced3': 'opus', 'context/advanced3': 'opus' } }) }); assert.ok(!text(flat.one('docs-words')).includes('A higher level gives more steps'), 'not said when it is not true');
});

const fault = (p) => p.all('docs-levels-fault');
test('LVL-T2 s7 the skill of today: nothing is wrong on the first screen; the sources say which arrow has no sentence', () => {
  const p = draw(); assert.equal(fault(p).length, 0); const d = p.one('docs-levels-sources'); assert.equal(d?.tagName, 'DETAILS'); assert.equal(folds(d), true); assert.equal(summary(d), 'Where this comes from'); const u = p.all('docs-unsaid'); assert.equal(u.length, 1); assert.ok(d.contains(u[0])); assert.deepEqual([data(u[0], 'from'), data(u[0], 'to')], ['run', 'review']);
  assert.equal(text(u[0]), 'No sentence in the skill file for this arrow: Test run to Review, when the tests pass. The arrow comes from the list of this desk.'); const all = text(d); assert.match(all, /Models: SKILL\.md lines \d+ to \d+/); assert.match(all, /Steps and arrows: the list of this desk/); assert.match(all, /Level in use: the level file/); assert.match(all, /Read at \d\d:\d\d/);
  assert.match(all, /Not shown here: exceptions for single tickets, and the switch that takes one model out of use\.$/, 'the last line of the fold');
});
test('LVL-T2 s7 no table: said at once, large, over the graph; no box has a model', () => {
  const p = draw({ m: model({ table: false }) }); assert.equal(fault(p).length, 1); assert.ok(words(p.host).includes('The model table could not be read. No model is shown.')); assert.ok(words(p.host).includes('The skill file has no table of steps.')); const order = every(p.host); assert.ok(order.indexOf(fault(p)[0]) < order.indexOf(p.one('docs-levels-stage')), 'over the stage');
  const s = p.all('docs-step'); assert.ok(s.length >= 10, `${s.length} steps`); for (const n of s) { assert.ok(data(n, 'unread'), text(n)); assert.match(text(n), /not known$/); assert.ok(!data(n, 'model')); } assert.ok(p.all('docs-compare-count').every((c) => !/[1-9]/.test(text(c))), 'nothing is counted');
});
test('LVL-T2 s7 one level without a column is said at that level only; Compare says not known there', () => {
  const m = () => model({ heads: { advanced2: null } }); const bad = draw({ m: m(), flow: 'advanced2' }); assert.equal(fault(bad).length, 1); assert.ok(words(bad.host).includes('The skill file has no column for this level.')); assert.ok(bad.all('docs-compare-cell').filter((c) => data(c, 'flow') === 'advanced2').every((c) => /not known/.test(text(c))));
  const good = draw({ m: m(), flow: 'medium' }); assert.equal(fault(good).length, 0); assert.ok(good.all('docs-step').every((n) => !/not known/.test(text(n)))); good.view.show('advanced2'); assert.equal(fault(good).length, 1); good.view.show('medium'); assert.equal(fault(good).length, 0);
});
test('LVL-T2 s7 one cell that cannot be read is one box; a level word that cannot be read marks no level', () => {
  const p = draw({ m: model({ cells: { 'run/advanced2': 'see below' } }) }); assert.equal(fault(p).length, 0); assert.deepEqual(p.all('docs-step').filter((n) => /not known/.test(text(n))).map((n) => data(n, 'role')), ['run']); assert.deepEqual(p.all('docs-key-model').map((k) => data(k, 'model')), ['opus', 'fable'], 'a model without a step is not named');
  const q = draw({ m: model({ force: null }), flow: 'medium' }); assert.equal(q.all('docs-inuse').length, 0); assert.ok(q.all('docs-level').every((n) => data(n, 'inuse') !== '1')); assert.equal(text(q.one('docs-level-unread')), 'Level in use: not known'); assert.equal(draw().one('docs-level-unread'), null);
});
test('LVL-T2 s7 words out of a file stay text', () => { const bad = '<img src=x onerror=alert(1)>', m = model(); m.levels[0].label = bad; m.sources[0].name = bad; const p = draw({ m }); assert.ok(text(p.host).includes(bad)); assert.ok(!every(p.host).some((n) => /^(img|script)$/i.test(n.tagName) || Object.hasOwn(n, 'innerHTML'))); });

test('LVL-T2 s8 the motion starts for a new view, a picked level and Play; never for new data', async () => {
  const p = draw(); p.view.show('advanced2', { play: true }); const n = p.plays(), r = p.run(); assert.ok(n >= 1 && ['a', 'b'].includes(r), `${n} ${r}`); p.view.show('advanced', { play: true }); assert.deepEqual([p.plays(), p.run() !== r], [n + 1, true]); const now = p.run();
  p.view.update(model({ cells: { 'run/advanced': 'haiku' } })); assert.match(text(p.step('run')), /Haiku/, 'the new cell is there'); assert.deepEqual([p.plays(), p.run()], [n + 1, now], 'new data moves nothing'); p.view.show('advanced2'); assert.equal(p.plays(), n + 1, 'show without play moves nothing');
  const b = p.one('docs-play'); assert.equal(text(b), 'Play'); assert.equal(b.title, 'Play the path again'); await p.press(b); assert.deepEqual([p.plays(), p.run() !== now], [n + 2, true]); assert.equal(p.all('docs-dot').length, 1, 'one dot'); assert.ok(p.one('docs-levels-canvas').contains(p.one('docs-dot')));
});

/* ---- s9: the style sheet, read as a browser with and without reduced motion ---- */
const block = (css, re) => { const out = []; let rest = css; for (let m; (m = re.exec(rest));) { let i = m.index + m[0].length, deep = 1; const from = i; for (; deep; i++) deep += rest[i] === '{' ? 1 : rest[i] === '}' ? -1 : 0; out.push(rest.slice(from, i - 1)); rest = rest.slice(0, m.index) + rest.slice(i); } return [rest, out.join('\n')]; };
const REDUCE = /@media[^{]*prefers-reduced-motion:\s*reduce[^{]*\{/, FREE = /@media[^{]*prefers-reduced-motion:\s*no-preference[^{]*\{/;
const asSeen = (reduced) => pageSheets().map((css) => { const [a, r] = block(css, REDUCE); const [b, f] = block(a, FREE); return `${b}\n${reduced ? r : f}`; });
test('LVL-T2 s9 nothing runs twice and all is still after 5 seconds', () => {
  const css = sheetText('docs-flow.css'), p = draw(); const vars = new Map(); for (const n of every(p.host)) for (const k of ['--i', '--at', '--step', '--n', '--delay']) { const v = n.style.getPropertyValue(k); if (v !== '') vars.set(k, [...(vars.get(k) ?? []), v]); }
  const [free] = block(css, REDUCE); const rules = [...free.matchAll(/([^{}]*)\{([^{}]*)\}/g)].filter(([, s, b]) => /\.lv/.test(s) && /animation/.test(b)); assert.ok(rules.length > 0, 'the levels have a motion'); assert.doesNotMatch(rules.map((r) => r[2]).join(), /infinite|alternate/);
  const secs = (v) => { const known = v.replace(/var\((--[\w-]+)(?:,[^)]*)?\)/g, (_, k) => { const own = vars.get(k) ?? [...css.matchAll(new RegExp(`${k}:\\s*([^;}]+)`, 'g'))].map((m) => m[1]); assert.ok(own.length, `the value of ${k}`); return String(Math.max(...own.map((x) => (/ms$/.test(x) ? parseFloat(x) / 1000 : parseFloat(x))))); }).replace(/([\d.]+)ms/g, (_, x) => x / 1000).replace(/([\d.])s\b/g, '$1').replace(/calc/g, ''); assert.match(known, /^[\d.()+*/ -]+$/, v); return Number(new Function(`return ${known}`)()); };
  for (const [, sel, body] of rules) for (const [, prop, value] of body.matchAll(/(animation[\w-]*):\s*([^;}]+)/g)) {
    if (prop === 'animation-iteration-count') assert.equal(value.trim(), '1', sel); if (prop !== 'animation' || value.trim() === 'none') continue;
    for (const one of value.split(/,(?![^(]*\))/)) { const times = one.match(/calc\((?:[^()]|\([^()]*\))*\)|(?<![\w.-])[\d.]+m?s\b|var\(--[\w-]*(?:delay|at|dur|time|run)[\w-]*\)/g) ?? []; assert.ok(times.length, `${sel}: ${one}`); const total = times.reduce((s, t) => s + secs(t), 0); assert.ok(total <= 5.0001, `${sel}: ${total} s`); for (const n of one.replace(/\([^)]*\)/g, '').match(/(?<=\s)\d+(?=\s|$)/g) ?? []) assert.equal(n, '1', `${sel} runs ${n} times`); }
  }
});
test('LVL-T2 s9 reduced motion: no dot, no Play, no pulse and no fade; every fact stays', () => {
  const p = draw(), sheets = makeSheets(asSeen(true)), free = makeSheets(asSeen(false)); assert.ok(p.one('docs-dot') && p.one('docs-play'), 'the dot and Play are drawn'); assert.equal(sheets.get(p.one('docs-dot'), 'display'), 'none'); assert.equal(sheets.get(p.one('docs-play'), 'display'), 'none'); assert.notEqual(free.get(p.one('docs-dot'), 'display'), 'none'); assert.notEqual(free.get(p.one('docs-play'), 'display'), 'none');
  for (const n of [...p.all('docs-step'), ...p.all('docs-cap')]) for (const x of [n, ...every(n)]) { const a = sheets.raw(x, 'animation') ?? sheets.raw(x, 'animation-name'); assert.ok(a === null || a === 'none', `${text(x)}: ${a}`); assert.notEqual(sheets.get(x, 'display'), 'none'); }
});
test('LVL-T2 s9 the levels take their colours from the tokens of the desk', () => { const rules = [...sheetText('docs-flow.css').matchAll(/([^{}]*)\{([^{}]*)\}/g)].filter(([, s]) => /\.lv/.test(s)); assert.ok(rules.length > 10, `${rules.length} rules`); for (const [, s, b] of rules) assert.doesNotMatch(b, /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i, s); });
test('LVL-T2 s9 the words are readable by day and by night: contrast 4.5 or more', () => {
  for (const theme of ['dark', 'light']) {
    const p = draw({ theme }), sheets = makeSheets(asSeen(false)); assert.ok(p.one('docs-play'), 'Play is drawn'); const ground = (n) => { for (let x = n; x?.tagName; x = x.parentNode) { const c = sheets.get(x, 'background-color'); if (c && !/transparent|^none/.test(c)) return c; } return sheets.custom(n, '--bg'); };
    const bad = []; const leaves = [...p.all('docs-step'), ...p.all('docs-cap'), ...p.all('docs-level'), ...p.all('docs-key-model'), ...p.all('docs-compare-cell'), p.one('docs-play')].flatMap((n) => { const k = every(n).filter((x) => !x.children.length && text(x)); return k.length ? k : [n]; }); assert.ok(leaves.length > 60);
    for (const n of leaves) { const c = sheets.get(n, 'color'), g = ground(n); assert.ok(c && g, `${theme}: a colour for ${text(n)}: ${c} on ${g}`); const k = contrast(c, g); if (k < 4.5) bad.push(`${text(n)} ${k.toFixed(2)}`); } assert.deepEqual([...new Set(bad)], [], theme);
  }
});

test('LVL-T2 s10 a phone gets the steps as a list, in the order of the work, without motion', async () => {
  const p = draw({ w: 390 }); assert.equal(data(p.root(), 'mode'), 'list'); const l = p.one('docs-steps-list'); assert.ok(l); const cards = every(l).filter((n) => ['docs-step', 'docs-cap'].includes(data(n, 'testid'))); const order = ['Your ask', 'Rewrite', 'Plan', 'Plan again', 'Check', 'Fact finding', 'Build', 'Test writing', 'Test run', 'Review', 'Final review', 'Rework', 'Done']; assert.equal(cards.length, 13); cards.forEach((n, i) => assert.ok(text(n).startsWith(order[i]), text(n)));
  assert.deepEqual(cards.filter((n) => /if sent back/.test(text(n))).map((n) => data(n, 'role')), ['plan', 'context', 'rework']); assert.deepEqual(cards.filter((n) => /with Build/.test(text(n))).map((n) => data(n, 'role')), ['test']); cards.filter((n) => data(n, 'testid') === 'docs-step').forEach((n) => assert.ok(text(n).includes(TABLE.advanced2[STEPS.findIndex(([r, a]) => r === data(n, 'role') && a === later({ role: r, variant: data(n, 'variant') }))]), text(n)));
  assert.deepEqual([p.one('docs-dot'), p.one('docs-play'), p.one('docs-levels-canvas')], [null, null, null], 'no dot, no Play, no graph'); await p.press(cards[4]); assert.equal(p.calls[0]?.[0], 'step');
});

const rows = (p, role, again = false) => { assert.ok(p.view.layout?.boxes, 'the drawing hands out its layout'); const id = p.view.layout.boxes.find((b) => b.role === role && later(b) === again || b.at === role).id; return p.view.rowsOf(id).map((r) => `${r.text}|${r.note ?? ''}`.replace(/\s+/g, ' ')); };
test('LVL-T2 s11 the panel of a step: what it does, each level, what is next, what is sent back, the limit, the source', () => {
  const p = draw(), c = rows(p, 'check'), all = c.join('\n'); assert.match(c[0], /What it does.*Finds gaps in the plan\. A second agent checks the plan\. It sends a weak plan back\./); assert.match(all, /^Medium\|Opus$/m); assert.match(all, /^Advanced L1\|Fable$/m); assert.match(all, /Advanced L2[^\n]*in use/); assert.match(all, /Next[^\n]*Build and Test writing, when the plan is ready/); assert.match(all, /Sent back[^\n]*Plan again, when the plan must change\. Fact finding, when facts are missing\./);
  assert.ok(all.includes('After 4 rounds without a ready plan the owner decides.')); assert.ok(all.includes('The check must be 85 of 100 sure or more.')); assert.match(all, /Source[^\n]*SKILL\.md line \d+/); assert.ok(rows(p, 'final').join().includes('After 6 rounds without all clear the owner decides.')); const run = rows(p, 'run').join('\n'); assert.match(run, /Next[^\n]*Review, when the tests pass/); assert.match(run, /Final review, after a fix/); assert.match(run, /Sent back[^\n]*Plan again, when a test fails/);
  assert.ok(!rows(p, 'build').some((r) => /^(Sent back|Limit)/.test(r)), 'no empty row'); assert.deepEqual(rows(p, 'start').length, 1); assert.match(rows(p, 'start')[0], /What it is.*What you ask for, in your own words\./); const src = p.view.rowsOf(p.view.layout.boxes.find((b) => b.role === 'check').id).find((r) => /Source/.test(r.text)); assert.equal(src.id, 'f_000000000005', 'a press opens the file');
});

test('LVL-T2 s12 a line under the buttons says who does what at the level on show, and follows it', async () => {
  for (const w of [1872, 390]) {
    const p = draw({ w }), line = () => { const n = p.one('docs-level-says'); assert.ok(n, 'the line docs-level-says'); return words(n); }; const order = every(p.host); line(); assert.ok(order.indexOf(p.one('docs-level-says')) > order.indexOf(p.one('docs-levelbar')) && order.indexOf(p.one('docs-level-says')) < order.indexOf(p.one('docs-levels-stage')), 'between the buttons and the graph');
    for (const [i, flow] of SET.entries()) { p.view.show(flow); assert.deepEqual(whoDoes(line()), wanted(flow), `${flow}: ${line()}`); assert.deepEqual(p.all('docs-key-model').map((n) => [data(n, 'model'), data(n, 'n')]), wantedNames(flow)); assert.ok(line().includes(NAMES[i]), 'it names the level'); }
    p.view.show('advanced2'); p.view.update(model({ cells: { 'run/advanced2': 'haiku' } })); assert.deepEqual(whoDoes(line()), [...wanted('advanced2').filter(([m]) => m !== 'Sonnet'), ['Haiku', ['Test run']]], 'new data, new words; a model without a step is not named');
  }
});
test('LVL-T2 s12 the line says nothing about a step or a table that could not be read', () => {
  const p = draw({ m: model({ cells: { 'run/advanced2': 'see below' } }) }); const n = p.one('docs-level-says'); assert.ok(n, 'the line docs-level-says'); assert.ok(!whoDoes(words(n)).flat(2).includes('Test run'), words(n)); assert.deepEqual(whoDoes(words(n)), wanted('advanced2').filter(([m]) => m !== 'Sonnet')); assert.match(words(n), /Test run[^.]*not known|not known[^.]*Test run/i, 'it says which step is not known'); const none = draw({ m: model({ table: false }) }).one('docs-level-says'); assert.ok(!none || !/ does /.test(words(none)));
});
test('LVL-T2 s12 near the buttons it says that a press only shows a level here', () => {
  for (const w of [1872, 390]) { const p = draw({ w }), n = p.one('docs-level-hint'); assert.ok(n, 'the words docs-level-hint'); assert.match(words(n), /\bshows?\b/); assert.match(words(n), /\bonly\b|\bnot\b/); const order = every(p.host); assert.ok(order.indexOf(n) < order.indexOf(p.one('docs-levels-stage')), 'near the buttons, over the graph'); assert.ok(n.closest('[data-testid="docs-levels"]') && words(p.host).includes(words(n)), 'in sight, not only in a title'); }
});

const FORMS = [1872, 1720, 1318, 1270]; const lineOfArrow = (g) => drawnLine(g);
const crossed = (P, Q) => P.slice(1).some((b, i) => Q.slice(1).some((d, k) => { const a = P[i], c = Q[k]; const side = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])); return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0; }));
test('LVL-T2 s13 the way after a fix: a mark at its start, its own place on both boxes, no line across it', () => {
  for (const w of FORMS) { const p = draw({ w }), all = p.all('docs-arrow'), g = all.find((a) => data(a, 'kind') === 'after'), pts = lineOfArrow(g); assert.ok(pts.length > 1); const start = every(g).find((n) => n.tagName.toLowerCase() === 'circle'); assert.ok(start, `a round mark at the start, at ${w}`); assert.ok(Math.hypot(Number(start.getAttribute('cx')) - pts[0][0], Number(start.getAttribute('cy')) - pts[0][1]) <= 6, 'the mark is where the line starts');
    const others = all.filter((a) => a !== g).map(lineOfArrow); for (const end of [pts[0], pts.at(-1)]) for (const o of others) for (const e of [o[0], o.at(-1)]) assert.ok(Math.hypot(e[0] - end[0], e[1] - end[1]) >= 20, `another arrow ends ${Math.hypot(e[0] - end[0], e[1] - end[1]).toFixed(0)} px away at ${w}`); assert.equal(others.filter((o) => crossed(pts, o)).length, 0, `lines across it at ${w}`); }
});
test('LVL-T2 s13 no line runs under a label', () => {
  for (const w of FORMS) { const p = draw({ w }), arrows = p.all('docs-arrow').map(lineOfArrow), bad = []; const labels = p.all('docs-arrow-label'); assert.equal(labels.length, 5); for (const n of labels) { const b = labelBox(n, [], 12); for (const pts of arrows) pts.slice(1).forEach((q, i) => { if (cuts(pts[i], q, b, 0.5)) bad.push(text(n)); }); } assert.deepEqual([...new Set(bad)], [], `at ${w}`); }
});

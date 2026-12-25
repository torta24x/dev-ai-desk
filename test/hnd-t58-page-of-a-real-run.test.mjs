// HND-T58 [sev:high] Dev Desk T-0247: the handover page of a real run, in every state: what happens, what it waits for, the one next step.
// Owner words (2026-12-24, verbatim): "once ready let us know exactly the process to follow to change the account, and then goes on to starting everything back"
// HND-T58 s1 every state of the contract: three sentences, the right figures and accounts, the phase, no code word.
// HND-T58 s2 every stop has its words, its fix, and a button to go on. s3 a stopped engine is said, with Continue; a wait that ends by itself is not put on the owner.
// HND-T58 s4 each button is one order with the passcode; the field is empty after it. s5 no passcode, a wrong one, a refusal. s6 the sessions with their own buttons.
// HND-T58 s7 the end: Hand back on a closed run only. s8 the history over runs there and back. s9 a real run off says so. s10 polling, and what is typed stays.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CODES, END_STATES, PHASES, SIDE_STATES, STATES, say } from '../src/handover-contract.mjs';
import { ownerCard } from '../src/handover-orders.mjs';
import { answer, data, handoverWorld, PASSED, RUN1, RUN2, RUN3, runRow, session, viewOf } from './fixtures/handover-desk.mjs';

const P = await import('../public/handover.js'); const PASS = 'a made-up passcode 1234', AT = '2026-12-24T17:45:00.000Z';
const NAMES = ['crane', 'quay', 'lamp']; const VARS = { from: 'harbour', to: 'meadow', run: RUN2, dir: `/made/up/handover/${RUN2}`, n: 3, names: ['quay'] };
const stopOf = (code, owner = true, more = {}) => ({ ...say(code, { ...VARS, ...more }), names: ['quay'], owner, at: AT });
const prog = (name, state, more = {}) => ({ name, state, code: null, words: null, fix: null, packet: 'own', parkedAt: null, startedAt: null, marker: null, prefix: null, actions: [], ...more });
const strip = (state) => { const at = PHASES.findIndex((p) => p.states.includes(state)); return PHASES.map(({ n, name, label }, i) => ({ n, name, label, state: i < at ? 'done' : i === at ? 'now' : 'next' })); };
const realOf = (state, { run = {}, options = {}, ...more } = {}) => viewOf(runRow(RUN2, { kind: 'real', state, result: state === 'CLOSED' ? 'PASS' : null, closedAt: END_STATES.includes(state) ? AT : null, ...run }), {
  alive: !END_STATES.includes(state), phases: strip(state), sessions: NAMES.map((n) => session(n)), checks: [], waiting: null, step: null, actions: [], progress: NAMES.map((n) => prog(n, 'waits')),
  options: { fromAtLimit: false, parkLast: [], ending: null, actualFrom: 'harbour', actualTo: 'meadow', asLive: false, endLive: END_STATES.includes(state) ? { slot: options.actualTo ?? (state === 'CLOSED' ? 'meadow' : 'harbour'), verified: true, code: null } : null, ...options }, ...more });
const listOf = (views, more = {}) => answer(views, { real: true, ...more });

/** The world of the fixture, with the orders of a real run. w.orders = [address, body]; w.post = an Error, a value or a function. */
async function world(t, views, { post = null, real = true, runs = {} } = {}) {
  const orders = [], ctl = { post }; const load = { mountHandover: (o) => P.mountHandover({ ...o, api: async (method, path, body) => {
    if (method !== 'POST' || path === '/api/handover/dry-run') return o.api(method, path, body);
    orders.push([path, body]); const a = typeof ctl.post === 'function' ? await ctl.post(path, body) : ctl.post; if (a instanceof Error) throw a; return a ?? runRow(RUN2, { kind: 'real', closedAt: null }); } }) };
  const w = await handoverWorld(t, load, { list: listOf(views, { real }), runs }); Object.assign(w, { orders, ctl, now: (id) => w.one(`handover-${id}`)?.textContent ?? '', act: (a) => w.one(`handover-act-${a}`),
    buttons: () => (w.one('handover-now')?.querySelectorAll('button') ?? []).filter((b) => !b.hidden).map((b) => b.textContent), type: (text) => { w.one('handover-passcode').value = text; },
    see: async (list, more = {}) => { w.state.list = listOf(list, { real, ...more }); await w.page.show(); await w.settle(); } }); await w.open(); return w;
}
const plain = (text, why) => assert.ok(!/\bnull\b|undefined|NaN|\[object|\{|\}|\b[a-z]+_[a-z_]+\b|\b[A-Z]{3,}_[A-Z_]+\b/.test(text), `${why}: "${text}"`);

// The words that must be there, by state. Figures are of three sessions; written from plan.md section 1 and 4.
const DID = { parkedAt: AT }, UP = { ...DID, startedAt: AT };
const SEEN = {
  DRAFT: [/look/i, /nothing is changed/i], PREFLIGHT: [/look/i, /nothing is changed/i], SNAPSHOT: [/look/i, /nothing is changed/i], HELD: [/other programs/i], PAUSING: [/notes/i, /1 of 3/], PACKETS_OK: [/notes/i, /\b3\b/],
  PARKING: [/ending/i, /1 of 3/], PARK_STUCK: [/ending/i, /1 of 3/], PARKED: [/3 sessions have ended/, /saving.*harbour/i], FROM_SAVED: [/3 sessions have ended/, /harbour is saved/], READY: [/3 sessions have ended/, /harbour is saved/],
  TO_DEAD: [/meadow.*not work/], SWITCHING: [/from harbour to meadow/], SWITCH_FAILED: [/harbour to meadow/], SWITCHED: [/meadow now/], RESUMING: [/under meadow/, /1 of 3/], VERIFYING: [/checking/i, /1 of 3/],
  CLOSED: [/done/i, /3 sessions work under meadow/], ABORTED: [/before any session was ended/, /still harbour/], BACKED_OUT: [/backed out/i, /under harbour again/],
};
const PROGRESS = { PAUSING: [prog('crane', 'ready'), prog('quay', 'told'), prog('lamp', 'waits')], PARKING: [prog('crane', 'parked', DID), prog('quay', 'ready'), prog('lamp', 'ready')], RESUMING: [prog('crane', 'started', UP), prog('quay', 'parked', DID), prog('lamp', 'parked', DID)],
  VERIFYING: [prog('crane', 'back', { ...UP, marker: true, prefix: true }), prog('quay', 'started', UP), prog('lamp', 'started', UP)] }; PROGRESS.PARK_STUCK = PROGRESS.PARKING;

test('HND-T58 s1 every state says what happens, what it waits for and what the owner does', async (t) => {
  assert.deepEqual(Object.keys(SEEN).sort(), [...new Set([...STATES, ...SIDE_STATES])].sort(), 'a state without words here');
  const w = await world(t, [realOf('DRAFT')]);
  for (const [state, want] of Object.entries(SEEN)) {
    await w.see([realOf(state, { ...(PROGRESS[state] ? { progress: PROGRESS[state] } : {}) })]); const [what, waits, you] = ['what', 'waits', 'you'].map(w.now);
    for (const re of want) assert.match(what, re, state); for (const [k, text] of Object.entries({ what, waits, you })) { assert.match(text, /^[A-Z].*\.$/, `${state} ${k}: "${text}"`); plain(text, `${state} ${k}`); }
    assert.match(waits, /^Nothing\.$/, `${state} waits for nobody`); assert.equal(w.all('handover-now').length, 1); if (['ABORTED', 'BACKED_OUT'].includes(state)) continue; const phases = w.phases(), at = phases.indexOf('now'); assert.equal(phases.filter((x) => x === 'now').length, 1, state); assert.ok(PHASES[at].states.includes(state), `${state} stands in ${PHASES[at].label}`);
  } assert.equal(w.now('not-on'), '', 'it does not say that it is off');
});
test('HND-T58 s1 the limit start sends no message, and a changed account is the one that is named', async (t) => {
  const w = await world(t, [realOf('PAUSING', { options: { fromAtLimit: true }, progress: PROGRESS.PAUSING })]); assert.match(w.now('what'), /no message is sent/i); assert.ok(!/asking/i.test(w.now('what')));
  await w.see([realOf('CLOSED', { options: { actualTo: 'forest' } })]); assert.match(w.now('what'), /under forest/); await w.see([realOf('READY', { options: { actualFrom: 'river' } })]); assert.match(w.now('what'), /river is saved/);
  await w.see([realOf('PAUSING', { options: { ending: 'abort' }, progress: PROGRESS.PAUSING })]); assert.match(w.now('what'), /told to go on/); assert.match(w.now('what'), /account stays/i); await w.see([realOf('RESUMING', { options: { ending: 'back_out' }, progress: PROGRESS.VERIFYING })]); assert.match(w.now('what'), /under harbour.*1 of 3/);
});

const STOPS = Object.keys(CODES).filter((c) => c !== 'ok');
test('HND-T58 s2 every stop of the contract has its words, its fix and a button to go on', async (t) => {
  const w = await world(t, [realOf('PARKING')]); assert.ok(STOPS.length > 70, 'the codes are there');
  for (const code of STOPS) {
    const s = stopOf(code); await w.see([realOf('PARK_STUCK', { alive: false, waiting: s, actions: ['continue', 'back_out'] })]); const wait = w.now('wait'), low = wait.toLowerCase();
    assert.ok(low.includes(s.words.toLowerCase()), `${code}: words in "${wait}"`); assert.ok(low.includes(s.fix.toLowerCase()), `${code}: fix in "${wait}"`); assert.ok(!wait.includes(code) || !code.includes('_'), `${code}: the code itself is no word for the owner`); assert.ok(!/goes on by itself/i.test(w.now('you')), `${code}: it does not go on by itself`);
    assert.ok(!/engine has stopped/i.test(w.now('what')), `${code}: a wait for the owner is no broken engine`); assert.ok(w.act('continue') && !w.act('continue').disabled, code); assert.ok(w.act('back_out'), code); assert.ok(!/\bnull\b|undefined|NaN|\[object/.test(wait), wait);
  }
});
test('HND-T58 s2 after the fix the owner reads how to go on: the step of the engine and the page name the button', async (t) => {
  const w = await world(t, [realOf('PARKING')]); const mute = [];
  for (const code of STOPS) { const waiting = stopOf(code), v = realOf('PARK_STUCK', { alive: false, waiting, actions: ['continue', 'back_out'] }); v.step = ownerCard({ row: v.run, f: { waiting }, sessions: v.sessions, checks: [] }); await w.see([v]); if (!/continue/i.test(`${w.now('you')} ${w.now('owner-step')}`)) mute.push(code); }
  assert.deepEqual(mute, [], 'these tell the fix, and not that the owner must press Continue');
});
test('HND-T58 s2 ready to switch: the step of the engine word for word, and the button of that name', async (t) => {
  const step = { title: 'Ready to switch', lines: ['1. All 3 sessions are parked; harbour is saved.', '2. Press Switch and continue.'] }; const w = await world(t, [realOf('READY', { alive: false, waiting: stopOf('owner_continue'), step, actions: ['continue', 'back_out'] })]);
  const shown = w.now('owner-step'); for (const x of [step.title, ...step.lines]) assert.ok(shown.includes(x), x); assert.deepEqual(w.buttons(), ['Switch and continue', 'Back out']); assert.match(w.now('you'), /Switch and continue/); assert.match(w.result().text, /waits for you/);
});

test('HND-T58 s3 the engine stopped: said, with Continue, in each open state; a wait for the owner is not that', async (t) => {
  const w = await world(t, [realOf('PARKING')]);
  for (const state of [...STATES, ...SIDE_STATES].filter((s) => !END_STATES.includes(s))) { await w.see([realOf(state, { alive: false })]); assert.match(w.now('what'), /engine has stopped/i, state); assert.match(w.now('you'), /Continue/, state); assert.deepEqual(w.buttons(), ['Continue'], state); assert.equal(data(w.one('handover-now'), 'level'), 'FAIL'); assert.match(w.result().text, /stopped/); }
  w.type(PASS); await w.press(w.act('continue')); assert.deepEqual(w.orders, [[`/api/handover/${RUN2}/continue`, { passcode: PASS }]]);
  await w.see([realOf('PARKING', { alive: false, waiting: stopOf('exit_slow', false) })]); assert.match(w.now('what'), /engine has stopped/i, 'also with an old wait');
});
test('HND-T58 s3 a wait that ends by itself is not put on the owner', async (t) => { const w = await world(t, [realOf('PAUSING', { waiting: stopOf('packet_missing', false), actions: ['abort'], progress: PROGRESS.PAUSING })]); assert.match(w.now('waits'), /no packet yet: quay/i); assert.match(w.now('you'), /goes on by itself/); assert.deepEqual(w.buttons(), ['Abort']); assert.match(w.result().text, /goes on/); });

const ORDERS = [['continue', 'READY', 'continue', {}], ['continue_as_live', 'TO_DEAD', 'continue', { asLive: true }], ['abort', 'PAUSING', 'abort', {}], ['back_out', 'PARKING', 'back-out', {}], ['back', 'CLOSED', 'back', { fromAtLimit: false }], ['accept_all', 'VERIFYING', 'accept-all', {}], ['close', 'PAUSING', 'close', {}]];
test('HND-T58 s4 each button is one order, with the passcode in the body, and the field is empty after it', async (t) => {
  for (const [action, state, path, body] of ORDERS) await t.test(action, async (s) => {
    let free; const w = await world(s, [realOf(state, { actions: [action] })], { post: () => new Promise((r) => { free = r; }) }); assert.deepEqual(w.orders, [], 'opening it orders nothing'); w.type(PASS); const b = w.act(action); w.document.fire(b, 'click'); w.document.fire(b, 'click'); await w.settle();
    assert.equal(w.one('handover-passcode').value, '', 'the field is empty before the answer'); assert.equal(w.act(action).disabled, true); w.type(PASS); await w.force(w.act(action)); assert.deepEqual(w.orders, [[`/api/handover/${RUN2}/${path}`, { ...body, passcode: PASS }]], 'a double press is one order');
    const reads = w.asked('GET').length; const next = realOf('RESUMING', { progress: PROGRESS.RESUMING, run: { beatAt: '2026-12-24T17:50:00.000Z' }, actions: ['back_out'] });
    if (state === 'CLOSED') w.state.list = listOf([next]); free(null); await w.settle(); // Hand back is a new run, there at once assert.ok(w.asked('GET').length > reads, 'then it looks again');
    if (state !== 'CLOSED') { assert.match(w.now('what'), /order is written down/, 'the old words do not stand as if nothing was pressed'); assert.equal(w.act(action), null, 'nor the button'); }
    w.state.list = listOf([next]); await w.tick(2100); await w.tick(10_000); assert.ok(w.act('back_out') && !w.act('back_out').disabled, 'the buttons of the next state are free'); assert.ok(!w.calls.some((c) => JSON.stringify(c).includes(PASS)), 'in no other question'); assert.ok(!w.root.textContent.includes(PASS));
  });
});
test('HND-T58 s4 Start sends the choices, and waits for all of them', async (t) => {
  const w = await world(t, []); assert.match(w.now('what'), /no handover is open/i); const start = () => w.one('handover-start'); assert.equal(start().disabled, true, 'no account chosen'); w.type(PASS); await w.force(start()); assert.deepEqual(w.orders, []); await w.pick('to', 'meadow'); assert.equal(start().disabled, false);
  w.type(PASS); await w.press(start()); assert.deepEqual(w.orders, [['/api/handover/start', { from: 'harbour', to: 'meadow', flowAfter: 'advanced2', fromAtLimit: false, passcode: PASS }]]); w.one('handover-at-limit').checked = true; w.type(PASS); await w.press(start()); assert.equal(w.orders[1][1].fromAtLimit, true);
  for (const state of ['PAUSING', 'READY']) { await w.see([realOf(state)]); assert.equal(w.all('handover-start').length, 0, 'not while one is open'); }
});
test('HND-T58 s5 no passcode: nothing is sent, and the page says what to type; a wrong one and a refusal show their fix, and the button is free', async (t) => {
  const w = await world(t, [realOf('READY', { alive: false, waiting: stopOf('owner_continue'), actions: ['continue'] })]); await w.press(w.act('continue')); assert.deepEqual(w.orders, []); assert.match(w.alert(), /passcode/); assert.equal(w.document.activeElement, w.one('handover-passcode'));
  for (const [code, words, fix] of [['bad_passcode', 'wrong passcode', 'type it again'], ['locked', 'too many wrong passcodes', 'wait 15 minutes, then try again'], ['too_late', say('too_late', VARS).words, say('too_late', VARS).fix]]) { w.ctl.post = Object.assign(new Error(words), { code, reason: fix }); w.type('some wrong words'); await w.press(w.act('continue')); assert.ok(w.alert().includes(words) && w.alert().includes(fix), w.alert()); assert.equal(w.act('continue').disabled, false); assert.equal(w.one('handover-passcode').value, ''); assert.ok(!w.root.textContent.includes('some wrong words')); await w.tick(12_000); assert.ok(w.alert().includes(words), 'it stays until the next press'); }
  w.ctl.post = null; w.type(PASS); await w.press(w.act('continue')); assert.equal(w.alert(), '');
});
test('HND-T58 s6 each session with its state, its trouble, and its own buttons', async (t) => {
  const bad = say('packet_refused', { ...VARS }); const rows = [prog('crane', 'ready'), prog('quay', 'told', { ...bad, level: undefined, actions: ['snapshot_only', 'send_again'], packet: null }), prog('lamp', 'back', { ...UP, marker: true, prefix: true, packet: 'desk' })]; const w = await world(t, [realOf('PAUSING', { alive: false, waiting: stopOf('packet_refused'), actions: ['continue', 'abort'], progress: rows })]); const got = w.rows('handover-progress');
  assert.deepEqual(got.map((r) => r[0]), NAMES); const cell = got[1].at(-1); assert.ok(cell.includes(bad.words) && cell.includes(bad.fix), cell); assert.ok(got[2].includes('whole') && got[2].includes('by the desk') && got[0].includes('its own')); for (const r of got.flat()) plain(r, 'a cell');
  const its = w.one('handover-progress').querySelectorAll('button'); assert.deepEqual(its.map((b) => [data(b, 'name'), data(b, 'act')]), [['quay', 'snapshot_only'], ['quay', 'send_again']]); w.type(PASS); await w.press(its[0]); assert.deepEqual(w.orders, [[`/api/handover/${RUN2}/session`, { name: 'quay', action: 'snapshot_only', passcode: PASS }]]);
  await w.see([realOf('VERIFYING', { progress: [prog('crane', 'started', { ...UP, marker: true, prefix: false, code: 'transcript_changed' })] })]); assert.ok(w.rows('handover-progress')[0].includes('changed'), 'a conversation that changed is not called whole');
});

test('HND-T58 s7 Hand back stands on a closed run only, and says where to', async (t) => {
  const w = await world(t, [realOf('CLOSED', { actions: ['back'] })]); assert.ok(w.act('back')); assert.equal(w.act('back').textContent, 'Hand back'); assert.match(w.now('you'), /back to harbour/); assert.equal(w.one('handover-owner-step'), null); w.type(PASS); await w.press(w.act('back')); assert.equal(w.orders[0][0], `/api/handover/${RUN2}/back`);
  for (const state of ['ABORTED', 'BACKED_OUT']) { await w.see([realOf(state)]); assert.equal(w.act('back'), null, state); assert.ok(!/Hand back/.test(w.now('you')), state); assert.ok(w.one('handover-start'), `${state}: a new one can begin`); }
  await w.see([realOf('CLOSED', { actions: [] })]); assert.equal(w.act('back'), null, 'an old one that was handed back already'); assert.ok(!/Hand back/.test(w.now('you'))); await w.see([PASSED()]); assert.equal(w.act('back'), null, 'a dry run');
});
test('HND-T58 s7 the proof of the switch: who is live, and when Anthropic was asked', async (t) => {
  const w = await world(t, [realOf('CLOSED', { options: { liveAt: AT, actualTo: 'forest' } })]); const d = new Date(AT), at = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; assert.ok(w.one('handover-now').textContent.includes(`Live account: forest, asked Anthropic at ${at}`), w.one('handover-now').textContent);
  for (const state of ['PAUSING', 'READY', 'TO_DEAD']) { await w.see([realOf(state)]); assert.ok(!/Live account/.test(w.text()), `${state}: nobody asked yet`); }
});
test('HND-T58 s8 the history over runs there and back: newest first, each with its accounts and its end', async (t) => {
  const there = realOf('CLOSED', { run: { id: RUN1, createdAt: '2026-12-24T15:30:00.000Z' } }), back = realOf('CLOSED', { run: { id: RUN2, from: 'meadow', to: 'harbour', backOf: RUN1, createdAt: '2026-12-24T16:30:00.000Z' }, options: { actualFrom: 'meadow', actualTo: 'harbour' }, actions: ['back'] }); const again = realOf('PAUSING', { run: { id: RUN3, createdAt: '2026-12-24T17:30:00.000Z' }, actions: ['abort'], progress: PROGRESS.PAUSING }); const dry = viewOf(runRow('H-20261224-200000-dddd', { result: 'FAIL' }));
  const w = await world(t, [again, back, there, dry], { runs: { [RUN1]: { ...there, card: null }, [RUN2]: { ...back, card: null } } }); await w.go('history'); const rows = w.rows('handover-history'); assert.deepEqual(rows.map((r) => r[0]), [RUN3, RUN2, RUN1, 'H-20261224-200000-dddd']);
  for (const [i, a, b] of [[0, 'harbour', 'meadow'], [1, 'meadow', 'harbour'], [2, 'harbour', 'meadow']]) { const at = rows[i].indexOf(a); assert.equal(rows[i][at + 1], b, `row ${i}: ${rows[i]}`); } assert.ok(!/^PASS$|Done/.test(rows[0].at(-1)), 'the open one has no end'); assert.match(rows[1].at(-1), /Done/); assert.match(rows[3].at(-1), /FAIL/); assert.ok(rows.slice(0, 3).every((r) => r[1] !== rows[3][1]), 'a dry run is told apart'); assert.match(w.tabOf('history').textContent, /4/);
  await w.press(w.runButton(RUN2)); assert.equal(w.runButton(RUN2).getAttribute('aria-current'), 'true'); await w.go('sessions'); assert.match(w.now('what'), /notes/i, 'the panel stays with the open run'); assert.equal(w.act('back'), null, 'no second run beside it'); w.type(PASS); await w.press(w.act('abort')); assert.equal(w.orders[0][0], `/api/handover/${RUN3}/abort`, 'the order goes to the open run, not to the one that is looked at');
});

test('HND-T58 s9 a real run that is off says so, and offers no order and no passcode', async (t) => {
  for (const views of [[], [PASSED()]]) { const w = await world(t.mock.timers.reset() ?? t, views, { real: false }); assert.match(w.now('not-on'), /not switched on yet/); assert.equal(w.one('handover-now'), null); for (const id of ['start', 'passcode']) assert.equal(w.one(`handover-${id}`), null, id); await w.pick('to', 'meadow'); assert.equal(w.dry().disabled, false, 'a dry run is still there'); }
});
test('HND-T58 s9 on: it does not say that it is off', async (t) => { const w = await world(t, [PASSED()]); assert.equal(w.one('handover-not-on'), null); assert.ok(w.one('handover-start')); assert.ok(w.one('handover-passcode')); assert.equal(w.one('handover-passcode').getAttribute('type'), 'password'); });
test('HND-T58 s10 it follows an open run by itself, also when a shell went on, and what is typed stays', async (t) => {
  const w = await world(t, [realOf('READY', { alive: false, waiting: stopOf('owner_continue'), actions: ['continue'] })]); w.type('half a pass'); w.one('handover-passcode').focus(); w.state.list = listOf([realOf('RESUMING', { progress: PROGRESS.RESUMING, actions: ['back_out'] })]); await w.tick(12_000); assert.match(w.now('what'), /starting the sessions/i); assert.equal(w.one('handover-passcode').value, 'half a pass'); assert.equal(w.document.activeElement, w.one('handover-passcode'));
  w.state.list = listOf([realOf('CLOSED', { actions: ['back'] })]); await w.tick(2100); assert.match(w.now('what'), /^Done/); assert.ok(w.act('back')); const n = w.calls.length; await w.tick(60_000); assert.equal(w.calls.length, n, 'a closed run is not asked for again'); w.page.hide(); assert.equal(w.one('handover-passcode').value, '', 'leaving the page empties the field');
});
test('HND-T58 s10 the end of the run stays on the page, also when a dry run was made while it was open', async (t) => {
  const dry = PASSED(), w = await world(t, [realOf('RESUMING', { progress: PROGRESS.RESUMING })]); const end = realOf('CLOSED', { run: { result: 'WARN' }, options: { notBack: [{ name: 'quay', lines: ['claude --resume made-up'] }] } });
  w.state.runs[RUN2] = end; w.state.list = listOf([dry, end]); await w.tick(2100); assert.match(w.now('what'), /not open: quay/, 'the newer dry run does not take the end away'); assert.ok(w.one('handover-owner-step').textContent.includes('claude --resume made-up'));
});
test('HND-T58 s6 the row of a session that is not open at the end says so, live and under History; the others work', async (t) => {
  const up = { ...UP, marker: true, prefix: true }, progress = [prog('crane', 'back', up), prog('quay', 'back', up), prog('lamp', 'started', { ...UP, code: 'marker_missing', words: 'old words', fix: 'then continue' })];
  const end = (state) => realOf(state, { progress, run: { result: 'WARN' }, options: { startedAgain: [], notBack: [{ name: 'quay', lines: ['claude --resume made-up'], unsure: false }, { name: 'lamp', lines: ['ps -C claude'], unsure: true }] } }), rows = (w) => w.rows('handover-progress').map((r) => [r[1], r.at(-1)]);
  const want = (where) => [['works again', ''], ['not open', `Start by hand, lines ${where}.`], ['not proven open', `Look first, lines ${where}.`]];
  const w = await world(t, [realOf('VERIFYING', { progress })]); assert.equal(rows(w)[1][0], 'works again', 'while the run goes on nothing is known of an end'); w.state.list = listOf([end('CLOSED')]); await w.tick(2100); assert.deepEqual(rows(w), want('above'), 'the end comes by itself');
  for (const state of ['BACKED_OUT', 'ABORTED']) { await w.see([end(state)]); assert.deepEqual(rows(w), want('above'), state); }
  const old = end('CLOSED'), newer = realOf('PAUSING', { progress: PROGRESS.PAUSING, run: { id: RUN3 } }), h = await world({ after: t.after.bind(t), mock: { timers: { enable() {}, tick() {} } } }, [newer, old], { runs: { [RUN2]: old } });
  await h.go('history'); await h.press(h.runButton(RUN2)); await h.go('sessions'); assert.match(h.now('what'), /notes/, 'the panel keeps to the open run'); assert.deepEqual(rows(h), want('under By hand'), 'so the lines are not above');
});
test('HND-T58 s7 what is not open at the end: never Done, and each line stands alone with its own Copy', async (t) => {
  const LINES = ["systemd-run --user --scope tmux new-session -d -s quay -c /made/up 'exec bash -l'", 'tmux attach -t =quay', 'cd /made/up && claude --resume made-up'], copied = []; Object.defineProperty(globalThis.navigator, 'clipboard', { configurable: true, value: { writeText: async (x) => { copied.push(x); } } }); t.after(() => { delete globalThis.navigator.clipboard; });
  for (const state of ['CLOSED', 'BACKED_OUT', 'ABORTED']) {
    copied.length = 0; const w = await world(t, [realOf(state, { run: { result: 'WARN' }, options: { startedAgain: [], notBack: [{ name: 'quay', lines: LINES }, { name: 'lamp', lines: LINES.slice(1) }] } })]); assert.match(w.now('what'), /not open: quay, lamp/); assert.ok(!/\bdone\b/i.test(`${w.one('handover-now').textContent} ${w.result().text}`), state); assert.equal(w.result().level, 'FAIL');
    const rows = w.one('handover-owner-step').querySelectorAll('[data-testid="handover-line"]'); assert.deepEqual(rows.map((r) => r.querySelectorAll('code')[0].textContent), [...LINES, ...LINES.slice(1)]); const b = rows[1].querySelectorAll('button')[0]; assert.match(b.getAttribute('aria-label'), /Copy line 2 of quay/); await w.press(b); assert.deepEqual(copied, [LINES[1]], 'the line and nothing else'); assert.equal(b.textContent, 'Copied');
    await w.see([realOf(state, { run: { result: 'WARN' }, options: { startedAgain: [], notBack: [{ name: 'quay', lines: LINES }, { name: 'lamp', lines: LINES.slice(1) }] } })]); assert.equal(w.one('handover-owner-step').querySelectorAll('button')[1], b, 'the same answer again does not take the button away');
    await w.go('history'); assert.notEqual(w.rows('handover-history')[0].at(-1), 'Done'); t.mock.timers.reset();
  }
  const w = await world(t, [realOf('CLOSED', { run: { result: 'PASS' }, options: { notBack: [] } })]); assert.match(w.now('what'), /^Done/); await w.go('history'); assert.equal(w.rows('handover-history')[0].at(-1), 'Done'); assert.ok(!w.one('handover-owner-step'));
});

// HND-T72 [sev:high] Dev Desk T-0247: at each moment of a run: what happens, what it waits for, the one next thing for the owner.
// Owner words (2026-12-24, verbatim): "once ready let us know exactly the process to follow to change the account"
// HND-T72 s1 every state of the contract has three full sentences, with no code word, null or undefined in them.
// HND-T72 s2 ready to switch names the button; the shell and the page use the same words. s3 a stopped engine is said, with Continue.
// HND-T72 s4 a wait that ends by itself is not put on the owner. s5 the end: done, aborted, backed out, and Hand back only when it is possible. s6 who is live, with the time it was asked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { END_STATES, SIDE_STATES, STATES, say } from '../src/handover-contract.mjs';
import { ACT, actionsOf, continueWord, liveLine, nowOf, stepLines } from '../public/handover-now.js';

const p = (name, state, more = {}) => ({ name, state, parkedAt: null, startedAt: null, ...more });
const view = (state, more = {}) => ({ run: { id: 'H-20261224-230000-abcd', kind: 'real', from: 'harbour', to: 'meadow', state, failed: null, closedAt: END_STATES.includes(state) ? '2026-12-24T18:00:00.000Z' : null }, alive: true, actions: [], waiting: null,
  options: { fromAtLimit: false, ending: null, actualFrom: 'harbour', actualTo: 'meadow', endLive: END_STATES.includes(state) ? { slot: state === 'CLOSED' ? 'meadow' : 'harbour', verified: true, code: null } : null }, progress: [p('crane', 'ready', { parkedAt: '2026-12-24T18:00:00.000Z' }), p('quay', 'told')], ...more });
const waiting = (code, owner, vars = {}) => ({ ...say(code, vars), owner, names: [] });

test('HND-T72 s1 every state has its three sentences', () => {
  for (const s of [...STATES, ...SIDE_STATES]) for (const alive of [true, false]) { const n = nowOf(view(s, { alive })); for (const k of ['what', 'waits', 'you']) { assert.match(n[k], /^[A-Z].*\.$/, `${s} ${k}: ${n[k]}`); assert.ok(!/null|undefined|_|\{|The run is at/.test(n[k]), `${s} ${k}: ${n[k]}`); } }
  assert.match(nowOf(view('PAUSING')).what, /1 of 2 ready/); assert.match(nowOf(view('PARKING')).what, /1 of 2 ended/);
});
test('HND-T72 s2 ready to switch: the one next thing is the button', () => {
  const v = view('READY', { alive: false, waiting: waiting('owner_continue', true, { n: 2, from: 'harbour' }), actions: ['continue', 'back_out'] }), n = nowOf(v);
  assert.equal(continueWord(v), 'Switch and continue'); assert.match(n.you, /^Press Switch and continue, or run .*\/bin\/handover\.mjs continue\.$/); assert.equal(n.stopped, false); assert.match(n.what, /2 sessions have ended and harbour is saved/); assert.match(n.waits, /^You\. All 2 sessions are parked/);
});
test('HND-T72 s3 a stopped engine is said, with Continue', () => { const v = view('PARKING', { alive: false, actions: ['back_out'] }), n = nowOf(v); assert.equal(n.stopped, true); assert.match(n.what, /engine has stopped/); assert.match(n.you, /Press Continue/); assert.deepEqual(actionsOf(v), ['continue', 'back_out']); });
test('HND-T72 s4 a wait that ends by itself', () => { const n = nowOf(view('PAUSING', { waiting: waiting('packet_missing', false, { names: ['quay'] }) })); assert.match(n.waits, /no packet yet: quay/i); assert.match(n.you, /goes on by itself/); assert.equal(n.level, 'wait'); });
test('HND-T72 s5 the end', () => {
  assert.match(nowOf(view('CLOSED', { actions: ['back'] })).you, /Hand back/); assert.ok(!/Hand back/.test(nowOf(view('CLOSED')).you)); assert.match(nowOf(view('ABORTED')).what, /still harbour/); assert.match(nowOf(view('BACKED_OUT')).what, /under harbour again/);
});
test('HND-T72 s6 who is live is said only when Anthropic was asked', () => {
  const v = view('SWITCHED'); assert.equal(liveLine(v), null); assert.equal(liveLine(null), null); v.options.liveAt = new Date(2026, 11, 25, 9, 5).toISOString(); assert.equal(liveLine(v), 'Live account: meadow, asked Anthropic at 09:05');
});
test('HND-T72 s3 the command has whole paths, or is not there', () => {
  const v = view('PARKING', { alive: false, cli: 'DESK_HOME=/made/up /made/up/node /made/up/bin/handover.mjs' });
  assert.match(nowOf(v).you, /^Press Continue, or run DESK_HOME=\/made\/up \/made\/up\/node \/made\/up\/bin\/handover\.mjs continue\. It looks/); delete v.cli; assert.match(nowOf(v).you, /^Press Continue\. It looks/);
});
test('HND-T72 s5 an aborted run says "before any session was ended" only when that is true', () => {
  const aborted = (more = {}, o = {}) => { const v = view('ABORTED', { progress: [p('crane', 'cancelled'), p('quay', 'cancelled')], ...more }); Object.assign(v.options, { startedAgain: [], notBack: [], ...o }); return v; };
  const plain = nowOf(aborted()); assert.match(plain.what, /before any session was ended/); assert.equal(stepLines(aborted()), null);
  const again = nowOf(aborted({}, { startedAgain: ['crane'] })); assert.ok(!/before any session/.test(again.what)); assert.match(again.what, /started again: crane\./); assert.match(again.what, /account is still harbour/);
  const v = aborted({}, { startedAgain: ['crane'], notBack: [{ name: 'quay', lines: ['tmux attach -t =quay', 'claude --resume made-up'] }] }), lost = nowOf(v);
  assert.match(lost.what, /not open: quay\./); assert.match(lost.you, /by hand/); assert.equal(lost.level, 'bad'); const step = stepLines(v); assert.match(step.title, /by hand/i); assert.deepEqual(step.lines.slice(-3), ['quay', '1. tmux attach -t =quay', '2. claude --resume made-up']); assert.deepEqual(step.sessions.map(({ name, lines }) => ({ name, lines })), v.options.notBack);
  const parked = nowOf(aborted({ progress: [p('crane', 'parked', { parkedAt: '2026-12-24T18:00:00.000Z' }), p('quay', 'cancelled')] })); assert.ok(!/before any session/.test(parked.what)); assert.match(parked.what, /had ended: crane\./); assert.match(parked.you, /Look at/);
  const closed = nowOf(aborted({ checks: [{ code: 'closed_by_order', level: 'WARN' }] })); assert.match(closed.what, /closed by your order/); assert.ok(!/before any session/.test(closed.what), 'it does not know that');
  const twice = aborted({ checks: [{ code: 'closed_by_order' }] }, { notBack: [{ name: 'quay', lines: ['tmux attach -t =quay', 'claude --resume made-up'] }] }); assert.match(nowOf(twice).what, /not open: quay\..*closed by your order/);
  for (const n of [again, lost, parked, closed]) for (const k of ['what', 'waits', 'you']) assert.match(n[k], /^[A-Z].*\.$/, n[k]);
});
test('HND-T72 s2 the step of an open run, from the page and from the engine alike', () => { const step = { title: 'Do this', lines: ['one'] }; assert.deepEqual(stepLines(view('READY', { step })), step); assert.deepEqual(stepLines(view('READY', { card: step })), step); assert.equal(stepLines(view('CLOSED', { step })), null); });
test('HND-T72 s2 the new orders have their words', () => { assert.equal(ACT.accept_all, 'All of them are fine'); assert.equal(ACT.close, 'Close this run'); });
test('HND-T72 s5 "Done" and "work" only when every session is open', () => {
  const end = (state, names, more = {}) => { const v = view(state, { actions: ['back'], ...more }); v.options.notBack = names.map((name) => ({ name, lines: ['claude --resume made-up'] })); return v; };
  for (const [state, where] of [['CLOSED', 'meadow'], ['BACKED_OUT', 'harbour']]) {
    const one = nowOf(end(state, ['quay'])); assert.match(one.what, new RegExp(`^Ended, 1 session is not open: quay\\. The other one works under ${where}\\.$`)); assert.equal(one.level, 'bad'); assert.match(one.you, /lines below/);
    const all = nowOf(end(state, ['crane', 'quay'])); assert.equal(all.what, `Ended, 2 sessions are not open: crane, quay. The live account is ${where}.`);
    for (const n of [one, all]) assert.ok(!/\bDone\b|sessions work|Backed out/.test(n.what), n.what); assert.equal(stepLines(end(state, ['quay'])).sessions.length, 1);
  }
  assert.match(nowOf(end('CLOSED', [])).what, /^Done\. All 2 sessions work/); assert.match(nowOf(end('BACKED_OUT', [])).what, /^Backed out/);
});
test('HND-T72 s5 one that may be open is not called closed, and the look comes first', () => {
  const v = view('CLOSED'); v.options.notBack = [{ name: 'quay', lines: ['ps -C claude -o pid,args'], unsure: true }]; const n = nowOf(v), step = stepLines(v); assert.match(n.what, /not proven open: quay\./); assert.ok(!/\bDone\b|are not open|is not open/.test(n.what)); assert.ok(step.lines.some((l) => /quay.*look first/i.test(l)), step.lines.join('|')); assert.ok(step.lines.includes('1. ps -C claude -o pid,args'));
});
test('HND-T72 s5 the account is named as Anthropic said it at the end, never from the record of the start', () => {
  const at = (state, endLive, more = {}) => { const v = view(state, more); Object.assign(v.options, { notBack: [], startedAgain: [], endLive, names: { 'before-desk-1': 'a*** at orchard.example' } }); return nowOf(v); };
  for (const state of ['ABORTED', 'BACKED_OUT', 'CLOSED']) {
    const other = at(state, { slot: 'forest', verified: true }); assert.match(other.what, /live account is forest\./); assert.ok(!/(?:still|under) (?:harbour|meadow)/.test(other.what), other.what);
    assert.match(at(state, { slot: 'before-desk-1', verified: true }).what, /live account is before-desk-1 \(a\*\*\* at orchard\.example\)\./); assert.match(at(state, { slot: null, verified: true }).what, /an account that is not saved/);
    for (const x of [{ slot: 'harbour', verified: false, code: 'token_expired' }, null, undefined]) { const n = at(state, x); assert.match(n.what, /not proven who is signed in/, `${state} ${JSON.stringify(x)}`); assert.ok(!/(?:still|under) (?:harbour|meadow)/.test(n.what), n.what); }
    const none = at(state, { slot: null, verified: false }, { checks: [{ code: 'nobody_live', words: 'no working account is live', fix: 'in a shell: claude /login, sign in' }] }); assert.match(none.what, /No working account is live\./); assert.match(none.you, /^In a shell: claude \/login, sign in\./); assert.equal(none.level, 'bad');
  }
  for (const state of ['ABORTED', 'BACKED_OUT']) assert.match(at(state, { slot: 'harbour', verified: true }, { checks: [{ code: 'from_put_back' }] }).what, /harbour was put back from its saved copy/);
});

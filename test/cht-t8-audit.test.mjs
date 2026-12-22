// CHT-T8 [sev:high] Dev Desk T-0210: one audit line for each try.
// Owner words (Q11 b): "every signed-in person may send, one audit line per prompt: who, when, session, text"
// CHT-T8 s1 a sent prompt: who, when, session name, text and how it ended, in one line.
// CHT-T8 s2 a refused try: size and reason; its text is nowhere, not in the store and not on the console.
// CHT-T8 s3 Stop, pick, switch and cancel leave a line too, also when refused.
// CHT-T8 s4 the Prompts tab's lines and the chat's lines do not mix; 200 lines at most; secrets masked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PASS, nonce, sendDesk } from './fixtures/chat/send-desk.mjs';
import { PRIVATE } from './fixtures/chat/rows.mjs';

test('CHT-T8 s1 a prompt is one line', async (t) => {
  const x = await sendDesk(t); const n = nonce(); await x.put({ nonce: n }); await x.put({ nonce: n }); await x.settle(); x.later(1000); await x.round(2); const l = x.log.audit(50).filter((a) => a.action === 'chat_send'); assert.equal(l.length, 1, 'a repeat adds none'); assert.deepEqual({ who: l[0].who, id: l[0].id, session: l[0].session, chars: l[0].chars, result: l[0].result, text: l[0].text }, { who: 'owner1', id: 'P-0001', session: 'one', chars: 11, result: 'confirmed', text: 'open the PR' }); assert.equal(l[0].at, '2026-12-20T09:00:00.000Z');
});
test('CHT-T8 s2 a refused try keeps size and reason only', async (t) => {
  const lines = []; const real = {}; for (const k of ['log', 'warn', 'error', 'info']) { real[k] = console[k]; console[k] = (...a) => lines.push(a.join(' ')); } t.after(() => Object.assign(console, real));
  const x = await sendDesk(t); const text = 'VERY-PRIVATE-WORDS'; await x.refused({ text, passcode: 'WRONG-PASSCODE' }); await x.refused({ text: text.repeat(500) }); x.log.setSend(false, 'owner1'); await x.refused({ text }); const l = x.log.audit(50).filter((a) => a.action === 'chat_send'); assert.deepEqual(l.map((a) => [a.reason, a.chars, a.result, a.text, a.id]).reverse(), [['bad_passcode', 18, 'refused', null, null], ['too_long', 9000, 'refused', null, null], ['send_off', 18, 'refused', null, null]]);
  await x.log.setSend(true, 'owner1'); await x.put({ text }); await x.settle(); assert.ok(!lines.join('\n').includes(text), 'console'); const y = await sendDesk(t); await y.refused({ text, passcode: 'WRONG-PASSCODE' }); assert.doesNotMatch(readFileSync(y.file).toString('latin1'), /VERY-PRIVATE|WRONG-PASSCODE/, 'nowhere in the store file');
});
test('CHT-T8 s3 the other actions', async (t) => {
  const x = await sendDesk(t); x.w.file.status = 'busy'; const say = async (p) => { try { await p(); } catch { /* the line is what counts */ } }; const last = () => { const a = x.log.audit(1)[0]; return [a.action, a.who, a.reason]; }; await say(() => x.send.stop({ who: 'guest1', session: x.session, askPasscode: false })); assert.deepEqual(last(), ['chat_stop', 'guest1', 'owner_only']); await say(() => x.send.stop({ who: 'owner1', session: x.session, askPasscode: false })); assert.deepEqual(last(), ['chat_stop', 'owner1', 'not_busy'], 'busy by its file but not on screen');
  await say(() => x.send.setSwitch({ who: 'guest1', to: 'off', askPasscode: false })); assert.deepEqual(last(), ['chat_switch', 'guest1', 'owner_only']); const p = await x.put(); x.send.cancel({ who: 'owner1', id: p.id }); assert.deepEqual(last().slice(0, 2), ['chat_cancel', 'owner1']); await x.send.setSwitch({ who: 'owner1', to: 'off', passcode: PASS('owner1'), askPasscode: true }); assert.deepEqual(last(), ['chat_switch', 'owner1', 'off']); await x.send.setSwitch({ who: 'owner1', to: 'on', passcode: PASS('owner1'), askPasscode: true }); assert.deepEqual(last(), ['chat_switch', 'owner1', 'on']);
});
test('CHT-T8 s4 whose lines, how many, masked', async (t) => {
  const x = await sendDesk(t); x.sql("INSERT INTO prompt_audit (at, who, action, target, thread, chars, delivered, reason) VALUES ('2026-12-20T08:00:00Z', 'owner1', 'sent', 'manager', 'P-0500', 3, 0, 'TAB-LINE') RETURNING at"); await x.put({ text: `use ${PRIVATE.token}` }); await x.settle(); const s = JSON.stringify(x.log.audit(200)); assert.doesNotMatch(s, /TAB-LINE|Abcd1234/); for (let i = 0; i < 210; i++) x.log.note('owner1', 'chat_stop', { reason: 'not_busy' }); assert.equal(x.log.audit(200).length, 200); assert.equal(x.log.audit(100000).length, 200); assert.equal(x.log.audit(3).length, 3);
});

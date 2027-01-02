// OWM-T5 [sev:critical] Dev Desk T-0447 slice 2 (R8): a secret in an owner's message never comes out of read() or maskText (src/chat-read.mjs).
// Owner words (brief-2 line 3, words 1, verbatim): "In the dev desk, we have the activity. In activity, the start is owner as, right? Rather than owner as, it should be the repo. Name, right, in a very short box. A repo name and then the following content. And if possible, we can have all the repo name as one. So for example, there are 10 chains working on the same repo. It should have one box as repo and then spanning into all 10 chain first prompt and then all the successive messages in front of it."
// §1 through read() and through maskText: a made-up password after "password:", a gh token, and https links with /reset/<token>, ?reset=<token>, &reset=<token>, /reset#<token> (token of 43 letters) never come out. Mutant: RESET_TEXT removed from maskText.
// §2 "#reset=<token>" comes out as maskText of main gives it today ("[hidden]" kept). Mutant: RESET_TEXT with a "[token]" rewrite that also takes "#reset=".
// §3 a plain path with a folder named reset, "?reset=true" and a reset word of 10 letters stay as they are. Mutant: the https part of RESET_TEXT dropped (the path case must catch it: src/reset/readme turns into a token).
// §4 "<b>" arrives as those 3 letters, through read() and maskText. Mutant: the text escaped or stripped.
// §5 maskedTo(text, max) is the chat page's mask: { text, cut }, cut at max; a text of 2x max and one word with no end. Mutant: maskedTo replaced by cutText (the password comes out).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { maskText, maskedTo } from '../src/chat-read.mjs';
import { NOW, HOUR, TICKETS, TOKEN43, GH_TOKEN, PASSWORD, block, put, iso, openReader } from './helpers/owm.mjs';

const DAY = '2027-01-02';
const H = 'https://docs.example.test/app';
const LEAKS = [[`password: ${PASSWORD} and more`, PASSWORD], [`the key ${GH_TOKEN} was pasted`, GH_TOKEN],
  [`open ${H}/reset/${TOKEN43} now`, TOKEN43], [`open ${H}/x?reset=${TOKEN43} now`, TOKEN43], [`open ${H}/x?a=1&reset=${TOKEN43} now`, TOKEN43], [`open ${H}/x/reset#${TOKEN43} now`, TOKEN43],
  [`open ${H}/a/b/c/reset/${TOKEN43}`, TOKEN43], [`"${H}/reset/${TOKEN43}"`, TOKEN43], [`(${H}/reset/${TOKEN43})`, TOKEN43],
  // review 2027-01-02: the ways other sites write it
  [`open ${H}/reset-password/${TOKEN43} now`, TOKEN43], [`open ${H}/password_reset/${TOKEN43} now`, TOKEN43], [`open ${H}/password-reset?reset_password=${TOKEN43} now`, TOKEN43], [`open ${H}/reset/confirm/MQ/${TOKEN43} now`, TOKEN43]];
const viaRead = async (t, texts) => { const { ow, dir } = await openReader(t); put(dir, DAY, ...texts.map((x, i) => block({ uuid: `mask-uuid-${i}x`, at: iso(NOW - 2 * HOUR + i * 60_000), text: `T-0447 ${x}` }))); await ow.refresh(); return (await ow.read('T-0447', TICKETS)).messages.map((m) => m.text); };

test('OWM-T5 §1 a password, a gh token and the four reset shapes never come out', async (t) => {
  const out = await viaRead(t, LEAKS.map(([x]) => x));
  for (const [i, [input, secret]] of LEAKS.entries()) {
    assert.ok(!maskText(input).includes(secret), `maskText lets through: ${input.replace(secret, '<SECRET>')} -> ${maskText(input).replace(secret, '<SECRET>')}`);
    assert.ok(!out[i].includes(secret), `read() lets through: ${input.replace(secret, '<SECRET>')}`);
    assert.ok(!maskedTo(input, 4000).text.includes(secret), `maskedTo lets through: ${input.replace(secret, '<SECRET>')}`);
  }
});

test('OWM-T5 §2 "#reset=<token>" comes out as today: [hidden]', async (t) => {
  const input = `see #reset=${TOKEN43} for it`;
  assert.equal(maskText(input), 'see #reset=[hidden] for it'); assert.deepEqual(await viaRead(t, [input]), ['T-0447 see #reset=[hidden] for it']);
});

test('OWM-T5 §3 a path with a folder named reset, ?reset=true and a reset word of 10 letters stay as they are', async (t) => {
  const keep = ['open src/reset/readme now', `see ${H}/a?reset=true ok`, `see ${H}/reset/abcdefghij ok`, `see ${H}/reset/abcdefghijklmno ok`, 'the reset button and the reset page', 'a path /api/auth/reset/word stays', 'open src/reset/a-long-file-name-of-a-page.txt now', 'see docs/reset/abcdefghijklmnopqrstuvwxyz ok'];
  for (const x of keep) assert.equal(maskText(x), x, x);
  assert.deepEqual(await viaRead(t, keep), keep.map((x) => `T-0447 ${x}`));
});

test('OWM-T5 §4 "<b>" arrives as those 3 letters', async (t) => {
  assert.equal(maskText('a <b>bold</b> word'), 'a <b>bold</b> word');
  const [one] = await viaRead(t, ['a <b>bold</b> word']); assert.equal(one, 'T-0447 a <b>bold</b> word');
});

test('OWM-T5 §5 maskedTo is the chat mask: cut at max, a password is hidden', () => {
  const r = maskedTo(`password: ${PASSWORD} ${'word '.repeat(50)}`, 40); assert.equal(r.cut, true); assert.ok(r.text.length <= 40); assert.ok(!r.text.includes(PASSWORD));
  const s = maskedTo('a short one', 40); assert.deepEqual(s, { text: 'a short one', cut: false });
  const none = maskedTo('x'.repeat(200), 10); assert.equal(none.cut, true); assert.ok(none.text.length <= 10);
  const whole = maskedTo(`${'w '.repeat(30)}password: ${PASSWORD}`, 20); assert.ok(!whole.text.includes(PASSWORD));
});

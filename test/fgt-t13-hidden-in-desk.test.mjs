// FGT-T13 [sev:high] Dev Desk T-0437: the desk's own text masks never show a reset link.
// Owner words (verbatim): "Forgot the password , please add forgot password option on the page and enable that I will reset and login"
// §1 redact turns `/login#reset=<signs>` and the `%23reset%3D` form into [hidden]; a shorter run of signs is no token and stays
// §2 maskText (the chat, session and activity texts) shows no token of a link, in a sentence, in a table cell and in a quoted line
// Mutant: take the pattern out of redact.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const TOKEN = 'Xy9-_'.repeat(8) + 'abc';
const { redact } = await import('../src/collector.mjs'); const { maskText } = await import('../src/chat-read.mjs');

test('FGT-T13 s1 redact hides the token of a link, in both spellings', () => {
  assert.equal(redact(`https://desk.example/login#reset=${TOKEN}`), 'https://desk.example/login#reset=[hidden]');
  assert.equal(redact(`https://desk.example/login%23reset%3D${TOKEN}`), 'https://desk.example/login%23reset%3D[hidden]');
  assert.equal(redact(`open it: https://desk.example/login#reset=${TOKEN}, then sign in`), 'open it: https://desk.example/login#reset=[hidden], then sign in');
  assert.equal(redact(`a#reset=${TOKEN} and b#reset=${TOKEN}`), 'a#reset=[hidden] and b#reset=[hidden]');
  assert.equal(redact('https://desk.example/login#reset=short'), 'https://desk.example/login#reset=short', 'under 16 signs is no token');
  assert.equal(redact('https://desk.example/login'), 'https://desk.example/login');
  assert.ok(!redact(`x #reset=${TOKEN.slice(0, 16)}`).includes(TOKEN.slice(0, 16)), 'from 16 signs it is hidden');
});
test('FGT-T13 s2 maskText shows no token of a reset link', () => {
  for (const text of [`send the link https://desk.example/login#reset=${TOKEN} now`, `| name | link |\n|---|---|\n| owner1 | https://desk.example/login#reset=${TOKEN} |`, `> https://desk.example/login%23reset%3D${TOKEN}`,
    `{"link":"https://desk.example/login#reset=${TOKEN}","minutes":15}`]) { const out = maskText(text); assert.ok(!out.includes(TOKEN), `token left in: ${out}`); assert.ok(!out.includes(TOKEN.slice(0, 20)), 'no part of it'); }
});
// §3 (lead, after T1 review) a transcript line with a reset link shows no token in the chat answers: rows, the session list, the history and the audit, on both listeners, owner and guest.
test('FGT-T13 s3 a transcript with a reset link: no token in any answer of the chat readers', async (t) => {
  const { typed, said, title, used, result } = await import('./fixtures/chat/rows.mjs'); const { ROW, chatDesk } = await import('./fixtures/chat/chat-desk.mjs');
  const link = `https://desk.example/login#reset=${TOKEN}`, enc = `https://desk.example/login%23reset%3D${TOKEN}`, text = `open ${link} and ${enc}`;
  const x = await chatDesk(t, { chat: { publicOn: true, publicAccess: 'not_required' }, rows: [title(text), typed(text), said(text), used('a', 'Bash', { command: `echo ${link}`, description: `send ${link}` }), result('a', link)] });
  assert.equal((await x.call('local', 'owner1', 'POST', '/api/chat/send', x.body({ text }))).status, 202); await x.tick(); await x.tick();
  for (const side of ['local', 'public']) for (const who of ['owner1', 'guest1']) for (const p of [`sessions?row=${ROW.open}`, `rows?row=${ROW.open}&session=${x.ref}`, `history?row=${ROW.open}`, ...(who === 'owner1' ? ['audit'] : [])]) {
    const r = await x.call(side, who, 'GET', `/api/chat/${p}`); assert.equal(r.status, 200, p); assert.ok(!r.text.includes(TOKEN) && !r.text.includes(TOKEN.slice(0, 20)), `${side} ${who} ${p}: the token is in the answer`); }
});

// S8 (lead): the mask takes other spellings of the link, also with line breaks, and is quick on a long run of them.
test('FGT-T13 s4 the mask takes other spellings', () => {
  const k = 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-AbCdE';
  for (const x of [`#reset=${k}`, `%23reset%3D${k}`, `%23reset=${k}`, `#reset%3d${k}`, `&#35;reset=${k}`, `&#x23;reset&#61;${k}`, `&num;reset&equals;${k}`, `%2523reset%253D${k}`, `#reset=\n${k}`, `#reset=\r\n  ${k}`, `#reset=\`${k}\``, `#reset=\\n${k}`, `#RESET=${k}`]) {
    const r = redact(`a ${x} b`); assert.ok(!r.includes('GhIjKl') && r.includes('[hidden]') && r.endsWith(' b'), r); }
  assert.equal(redact('#reset=no'), '#reset=no'); const t = performance.now(); redact('#reset=\n'.repeat(20000)); assert.ok(performance.now() - t < 10_000, 'no slow run');
});

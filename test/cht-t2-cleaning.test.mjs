// CHT-T2 [sev:critical] Dev Desk T-0210: a prompt reaches the pane as plain words and never as a key, a command or an option.
// Owner words (verbatim): "add option to prompt from there to take action"
// CHT-T2 s1 what is cut out of a text and what stays.
// CHT-T2 s2 the header: one fixed shape; no name or id can bring ";", a leading "-" or a space into it.
// CHT-T2 s3 on every recorded call: no text in any argument, header and body in one buffer by stdin, one paste.
// CHT-T2 s4 a body with a control character is refused before tmux is asked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, simPane } from './fixtures/chat/pane-sim.mjs';

test('CHT-T2 s1 control, bidi and hidden characters are cut, line ends are one kind, words stay', async () => {
  const { cleanText } = await load('src/chat-pane.mjs');
  for (const [name, from, to] of [['ESC', 'a\x1bb', 'ab'], ['end-of-paste mark', 'a\x1b[201~rm', 'a[201~rm'], ['8-bit CSI', 'a\x9b201~b', 'a201~b'], ['NUL, bell, backspace, delete', 'a\x00\x07\x08\x7fb', 'ab'], ['ctrl-c, ctrl-d', 'a\x03\x04b', 'ab'], ['CRLF', 'a\r\nb', 'a\nb'], ['CR', 'a\rb', 'a\nb'], ['line and paragraph separators', 'a\u2028b\u2029c', 'a\nb\nc'], ['tab', 'a\tb', 'a  b'], ['bidi', 'a\u202e\u2066b\u200f', 'ab'], ['zero width', 'a\u200bb\ufeff\u2060', 'ab'], ['many line ends', 'a\n\n\n\n\n\nb', 'a\n\n\nb'], ['three line ends', 'a\n\n\nb', 'a\n\n\nb'], ['many CRLF', 'a\r\n\r\n\r\n\r\n\r\nb', 'a\n\n\nb'], ['hidden between line ends', 'a\n\n\u200b\n\nb', 'a\n\n\nb'],
    ['Hindi, emoji, the prompt sign, wide signs', '\u0928\u092e\u0938\u094d\u0924\u0947 \u{1f680} \u276f \uff01\uff0f', '\u0928\u092e\u0938\u094d\u0924\u0947 \u{1f680} \u276f \uff01\uff0f'], ['command signs', '!ls\n/clear\n#x; $(id) `id` -x', '!ls\n/clear\n#x; $(id) `id` -x']]) assert.equal(cleanText(from), to, name);
  let all = ''; for (let i = 0; i < 0x2100; i++) all += String.fromCharCode(i); assert.doesNotMatch(cleanText(all), /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069]/);
});
test('CHT-T2 s2 the header has one shape; a name or id that could mean anything else is refused', async () => {
  const { headerFor } = await load('src/chat-pane.mjs'); assert.equal(headerFor('owner1', 'P-0007'), 'From the desk, owner1, P-0007:');
  for (const who of ['a;b', 'a b', '', 'x'.repeat(41), 'a\nb', '\u0928', "a'b", 'a$b', 'a:b', undefined, null && '']) if (who !== undefined && who !== null) assert.throws(() => headerFor(who, 'P-0007'), `name ${JSON.stringify(who)}`);
  for (const id of ['7', 'P-1', 'P-0007;x', 'P-0007\n', '-P-0007', '']) assert.throws(() => headerFor('owner1', id), `id ${id}`); assert.ok(!headerFor('-x', 'P-0007').startsWith('-'), 'a name that starts with "-" does not start the line');
});
test('CHT-T2 s3 text is in no argument; one buffer by stdin and one paste with -p -r -d; the only key is Enter', async (t) => {
  const x = await simPane(t); const bodies = ['\n!rm -rf made-up', '\n/clear', '\n# note', '\n; kill-server', '\n-x --help', '\n$(id) `id` "q" \'q\' \\', '\n\u0928\u092e\u0938\u094d\u0924\u0947 \u276f 1. Yes'];
  for (const body of bodies) {
    const y = await simPane(t); const r = await y.send(body); assert.equal(r.state, 'sent', JSON.stringify(r)); const load1 = y.calls.filter((c) => c.args[0] === 'load-buffer'); assert.equal(load1.length, 1); assert.equal(load1[0].input, 'From the desk, owner1, P-0007:' + body, 'header and body are one stdin text'); assert.deepEqual(load1[0].args, ['load-buffer', '-b', 'desk-P-0007', '-']);
    for (const c of y.calls) for (const a of c.args) { assert.ok(!a.includes('From the desk') && !a.includes(body.trim()), `text in an argument: ${a}`); assert.ok(/^(?:[a-z]+-[a-z]+|-[a-zA-Z]|%\d+|desk-P-\d+|-|Enter|Escape|(?:#\{\w+\}|[|:.])+)$/.test(a), `an argument outside the short list: ${a}`); }
    const p = y.calls.find((c) => c.args[0] === 'paste-buffer').args; for (const o of ['-p', '-r', '-d']) assert.ok(p.includes(o), `paste ${o}`); assert.equal(p[p.indexOf('-t') + 1], '%7'); assert.deepEqual([y.pastes(), y.pressed()], [1, ['Enter']]);
  }
  assert.deepEqual(x.calls, [], 'opening the pane module asks tmux nothing');
});
test('CHT-T2 s4 a body that was not cleaned, or a wrong header, is refused with no tmux call', async (t) => {
  const x = await simPane(t); for (const body of ['\na\x1b[201~b', '\na\rb', '\na\x9bb', '\na\x00', '\na\tb', 'no line end first', '', 7, null]) await assert.rejects(async () => x.pane.deliver(x.session, { id: 'P-0007', header: 'From the desk, owner1, P-0007:', body }), `body ${JSON.stringify(body)}`);
  for (const [id, header] of [['P-0007', 'From the desk, owner1, P-0008:'], ['P-0007;x', 'From the desk, owner1, P-0007;x:'], ['P-0007', '!ls'], ['P-0007', 'From the desk, a;b, P-0007:'], ['P-0007', '']]) await assert.rejects(async () => x.pane.deliver(x.session, { id, header, body: '\nx' }), header); assert.deepEqual(x.calls, []);
});

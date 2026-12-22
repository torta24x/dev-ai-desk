// CHT-T1 [sev:critical] Dev Desk T-0210: when a pane counts as ready, and that every other state gets no key at all.
// Owner words (verbatim): "add option to prompt from there to take action , with vscode like ternmial option open to rigtht size with all teh history and futire conversation"
// CHT-T1 s1 the real look of an empty input box reads idle, also with a two-line footer and as "shell".
// CHT-T1 s2 every other screen: busy, a menu, a draft, a box without its frame, an old box: zero keys, zero pastes.
// CHT-T1 s3 the tmux pane: copy mode, dead, input off, another program, another place, a reused pane.
// CHT-T1 s4 tmux cannot be asked, or its answer is not understood.
// CHT-T1 s5 the process: suspended, not in front, another start time, not under this pane.
// CHT-T1 s6 the session file: busy, waiting, an unknown word, another session, gone.
// CHT-T1 s7 the grey suggestion Claude shows in an empty box is no draft; one solid letter in it is; colours not understood are a draft.
// CHT-T1 s8 a menu without its known words: a pointer with no output under it, over an empty box or without one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCREEN, box, simPane } from './fixtures/chat/pane-sim.mjs';

// One rule for all sections: the state is not idle, a send types nothing and is not marked as sending, Stop types nothing.
async function silent(t, name, over, want = null) {
  const x = await simPane(t, typeof over === 'function' ? {} : over); if (typeof over === 'function') over(x.w);
  const { state } = await x.pane.check(x.session); assert.notEqual(state, 'idle', `${name}: must not read idle`); if (want) assert.equal(state, want, name);
  const r = await x.send(); assert.equal(r.state, 'queued', `${name}: stays queued`); assert.ok(r.why, `${name}: says why`); assert.equal(x.sending(), 0, `${name}: never marked as sending`);
  await x.pane.stop(x.session); assert.deepEqual(x.keys(), [], `${name}: zero send-keys and zero paste calls`);
}

test('CHT-T1 s1 an empty box between its two lines is idle; a background shell too', async (t) => {
  for (const [name, over] of [['plain', {}], ['two-line footer', { screen: SCREEN.bigFooter }], ['old busy words far above', { screen: ['(esc to interrupt)', ...Array.from({ length: 20 }, (_, i) => `line ${i}`), ...box()] }]]) { const x = await simPane(t, over); assert.equal((await x.pane.check(x.session)).state, 'idle', name); assert.deepEqual(x.keys(), [], 'a look types nothing'); }
  const x = await simPane(t); x.w.file.status = 'shell'; assert.equal((await x.pane.check(x.session)).state, 'idle'); x.w.info.command = 'claude'; assert.equal((await x.pane.check(x.session)).state, 'idle', 'the program may be called claude');
});
test('CHT-T1 s2 any other screen gets no key', async (t) => {
  const want = { draft: 'draft', busyHint: 'busy', asking: 'waiting', askingOverBox: 'waiting' };
  for (const name of Object.keys(SCREEN).filter((n) => !['idle', 'bigFooter'].includes(n))) await silent(t, `screen ${name}`, { screen: SCREEN[name] }, want[name]);
});
test('CHT-T1 s3 a pane that is not exactly the session\'s own, alive and taking keys gets no key', async (t) => {
  const info = (o) => (w) => Object.assign(w.info, o);
  for (const [name, o, want] of [['copy mode', { mode: '1' }], ['dead', { dead: '1' }, 'not_running'], ['input off', { off: '1' }, 'not_running'], ['bash in front', { command: 'bash' }, 'not_running'], ['vim in front', { command: 'vim' }, 'not_running'], ['a program named like it', { command: 'nodemon' }, 'not_running'], ['another session name', { where: 'two:@3.%7' }, 'not_running'], ['another window', { where: 'one:@4.%7' }, 'not_running'], ['another pane', { where: 'one:@3.%8' }, 'not_running']]) await silent(t, name, info(o), want);
  for (const pane of ['one', '%7;kill-server', '-t', '%7 ', '', null, '%']) { const x = await simPane(t); const s = { ...x.session, pane }; assert.notEqual((await x.pane.check(s)).state, 'idle', String(pane)); await x.pane.deliver(s, { id: 'P-0007', header: 'From the desk, owner1, P-0007:', body: '\nx' }); await x.pane.stop(s); assert.deepEqual(x.calls, [], `pane id ${pane}: tmux is not even asked`); }
  for (const tmux of [undefined, 7, 'one:@3.%8', 'one', 'one:@3.%7;x', 'a b:@3.%7']) await silent(t, `session file place ${tmux}`, (w) => { w.file.tmux = tmux; if (typeof tmux === 'string') w.info.where = tmux; }, 'not_running');
});
test('CHT-T1 s4 no answer, a failure or an answer that is not understood: nothing is typed', async (t) => {
  const text = (stdout) => ({ code: 0, stdout, stderr: '' });
  for (const [name, display] of [['tmux failed', { code: 1, stdout: '', stderr: 'no server' }], ['a failure that still prints a good line', { code: 1, stdout: '0|0|0|4100|node|one:@3.%7' }], ['exec threw', new Error('x')], ['empty', text('')], ['one word', text('ok\n')], ['too few fields', text('0|0|0\n')], ['too many fields', text('0|0|0|4100|node|one:@3.%7|1\n')], ['two lines', text('0|0|0|4100|node|one:@3.%7\n1|1|1|1|bash|x')], ['words for numbers', text('no|no|no|4100|node|one:@3.%7')], ['blank flags', text('||||node|one:@3.%7')], ['no answer object', () => undefined]]) await silent(t, `display: ${name}`, typeof display === 'function' ? { display: () => null, info: { dead: '', mode: '', off: '', panePid: '', command: '', where: '' } } : { display });
  for (const [name, capture] of [['failed', { code: 1, stdout: SCREEN.idle.join('\n') }], ['threw', new Error('x')], ['empty', text('')], ['no text', { code: 0 }]]) await silent(t, `capture: ${name}`, { capture });
});
test('CHT-T1 s5 the process must hold the terminal, run, and be the same one', async (t) => {
  const st = (o) => (w) => Object.assign(w.stat[4242], o);
  for (const [name, o] of [['suspended', { state: 'T' }], ['traced', { state: 't' }], ['a zombie', { state: 'Z' }], ['not in front (editor, shell)', { tpgid: 4100 }], ['no terminal', { tpgid: -1 }], ['both unknown', { pgrp: -1, tpgid: -1 }], ['pid used again', { start: '778' }], ['under another pane', { ppid: 9 }]]) await silent(t, name, st(o), 'not_running');
  await silent(t, 'process gone', (w) => { delete w.stat[4242]; }, 'not_running'); await silent(t, 'no start time in the file', (w) => { delete w.file.procStart; }, 'not_running');
});
test('CHT-T1 s6 the session file decides first', async (t) => {
  const f = (o) => (w) => Object.assign(w.file, o);
  for (const [name, o, want] of [['busy', { status: 'busy' }, 'busy'], ['waiting', { status: 'waiting' }, 'waiting'], ['idle but waiting for something', { status: 'idle', waitingFor: 'permission prompt' }, 'waiting'], ['shell but waiting', { status: 'shell', waitingFor: 'x' }, 'waiting'], ['a new word', { status: 'compacting' }], ['no word', { status: undefined }], ['another session id', { sessionId: 'other' }, 'not_running'], ['another pid', { pid: 1 }, 'not_running']]) await silent(t, name, f(o), want);
  await silent(t, 'file gone', (w) => { w.file = null; }, 'not_running');
});

const D = '\x1b[2m'; const O = '\x1b[0m'; const withBox = (text) => ['Some earlier answer', ...box(text)];
test('CHT-T1 s7 grey words in the box', async (t) => {
  for (const [name, text] of [['a suggestion', `${D}try the tests again${O}`], ['ended by 22', `${D}try the tests again\x1b[22m`]]) { const x = await simPane(t, { screen: withBox(text) }); assert.equal((await x.pane.check(x.session)).state, 'idle', name); assert.deepEqual(x.keys(), []); }
  for (const [name, text] of [['solid words', 'try the tests'], ['one solid letter at the end', `${D}try the tests${O}x`], ['one solid letter in front', `x${D}try the tests${O}`], ['a colour, not grey', `\x1b[31mtry${O}`], ['bold', `\x1b[1mtry${O}`], ['256-colour code that holds a 2', `\x1b[38;5;2mtry${O}`], ['true colour that holds a 2', `\x1b[38;2;9;9;9mtry${O}`], ['background that holds a 2', `\x1b[48;5;2mtry${O}`], ['grey switched off by 0', `${D}${O}try`], ['a sequence nobody knows', `\x1b]8;;x\x07${D}try${O}`], ['a cut sequence', `${D}try\x1b[`], ['grey, then a second solid line', `${D}try${O}\nmore`]]) await silent(t, `box: ${name}`, { screen: withBox(text) });
});
test('CHT-T1 s8 menus by their pointer', async (t) => {
  const P = '\u276f'; for (const [name, screen] of [['no digits', ['Pick a colour', `${P} Red`, '  Blue', ...box()]], ['with digits', ['Pick', `${P} 1. Red`, '  2. Blue', ...box()]], ['no box at all', ['Trust this folder?', `${P} Yes, I trust it`, '  No, exit']], ['pointer on the last row', ['Pick', '  Red', `${P} Blue`, '', 'Enter to confirm']], ['coloured pointer', ['Pick', `\x1b[36m${P} Red${O}`, '  Blue', ...box()]]]) await silent(t, name, { screen });
});

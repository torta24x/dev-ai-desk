// PRM-T13 [sev:high] Dev Desk T-0213: the grey hint in Claude's empty input box is no draft; real text is.
// Owner words: none (clear-out of 31 Dec 2026, ticket T-0213).
// §1 grey hint only (new frame, old frame, hint on row 2) and an empty box are idle; deliver() types its one line, then Enter.
// §2 normal text, or normal text then grey, is a draft: nothing typed.
// §3 hint text without colour codes, or with a non-colour code, is a draft.
// §4 busy and asking screens with colour codes are busy; a failed capture is missing.
// §5 nine odd box shapes are drafts: nothing typed.
// §6 the capture call is exactly capture-pane -p -e -t; readScreen is one function in both files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { promptDesk } from './fixtures/prompt-desk.mjs';
import { fakeExec } from './fixtures/fake-pane.mjs';

const S = await import('../src/sessions.mjs');
const CHAT = await import('../src/chat-pane.mjs');
const CFG = JSON.parse(readFileSync(new URL('../config.example.json', import.meta.url), 'utf8'));
const LINE = CFG.prompt.inputLine;
const PANE = 'desk-pane-1';
const R = '─'.repeat(40);
const g = (s) => `\x1b[2m${s}\x1b[0m`;
const fresh = (rows, footer = '  ? for shortcuts', head = 'Earlier output line') => [head, R, ...rows, R, footer].join('\n');
const oldBox = (rows, footer = '  ? for shortcuts') => ['Earlier output line', '╭' + '─'.repeat(38) + '╮', ...rows, '╰' + '─'.repeat(38) + '╯', footer].join('\n');
const side = (inner, w = 38) => '│' + inner + ' '.repeat(Math.max(0, w - inner.replace(/\x1b\[[0-9;]*m/g, '').length)) + '│';
const state = (screen) => S.paneState(fakeExec({ [PANE]: screen }), PANE, LINE);
const sent = async (t, screen) => {
  const d = await promptDesk(t, { screens: { [PANE]: screen, 'desk-pane-2': screen }, prompt: { inputLine: LINE } }); const me = await d.as('owner');
  assert.equal((await me('POST', '/api/prompts', { target: 'manager', text: 'hello' })).status, 201);
  await d.prompts.deliver(); return d.exec.sent().map((c) => c.args);
};

test('PRM-T13 §1 a grey hint alone, or an empty box, is idle; deliver() types the one line and Enter', async (t) => {
  const idle = {
    newHint: fresh(['❯ ' + g('Try "fix the bug"')]),
    oldHint: oldBox([side(' > ' + g('Try "fix the bug"'))]),
    hintRow2: fresh(['❯ ' + g('Try a long hint that'), g('  goes on in grey')]),
    empty: fresh(['❯ ']),
    oldEmpty: oldBox([side(' > ')]),
  };
  for (const [name, s] of Object.entries(idle)) assert.equal(await state(s), 'idle', name);
  const out = await sent(t, idle.newHint);
  assert.equal(out.length, 2); assert.equal(out[0][3], '-l'); assert.match(out[0][4], /^Desk prompt P-0001: /); assert.equal(out[1][3], 'Enter');
});

test('PRM-T13 §2 normal text, or normal text then grey, is a draft: nothing typed', async (t) => {
  const text = fresh(['❯ half typed']), mixed = fresh(['❯ half ' + g('and a hint')]), old = oldBox([side(' > half typed')]);
  for (const s of [text, mixed, old]) assert.equal(await state(s), 'draft');
  assert.deepEqual(await sent(t, mixed), []);
});

test('PRM-T13 §3 a hint with no colour codes, or with a non-colour code, is a draft', async (t) => {
  const plain = fresh(['❯ Try "fix the bug"']), odd = fresh(['❯ \x1b[?25l' + g('Try "fix the bug"')]);
  assert.equal(await state(plain), 'draft'); assert.equal(await state(odd), 'draft');
  assert.deepEqual(await sent(t, plain), []);
});

test('PRM-T13 §4 busy and asking screens with colour codes are busy; a failed capture is missing', async () => {
  const busy = fresh(['❯ ' + g('hint')], '  ? for shortcuts', '\x1b[33m✻ Working... (12s, esc to interrupt)\x1b[0m');
  const asking = fresh(['❯ ' + g('hint')], '  ? for shortcuts', '\x1b[1mDo you want to proceed?\x1b[0m');
  assert.equal(await state(busy), 'busy'); assert.equal(await state(asking), 'busy');
  assert.equal(await S.paneState(fakeExec({}), PANE, LINE), 'missing');
});

test('PRM-T13 §5 odd box shapes are drafts: nothing typed', async (t) => {
  const H = g('hint'), typedLine = '─'.repeat(12);
  const cases = {
    a: fresh(['❯ ', '  text on row 2']),
    b: fresh(['❯ text', '>']),
    bOld: oldBox([side(' > text'), side(' >')]),
    c1: fresh(['|']),
    c2: fresh(['❯ ' + H, '|']),
    d: fresh(['❯ ', '  ' + typedLine, '  text']),
    e: fresh(['❯ text', '  ' + typedLine, '  >']),
    f: fresh(['❯ ', '', '']),
    g: fresh(['❯ ! ls'], '  ? for shortcuts', '>'),
    h: ['❯ ' + H, R, '  ? for shortcuts'].join('\n'),
    i: [R, '❯ ' + H, R, '$ git com'].join('\n'),
    j: fresh(['❯ ' + H], '  Enter to confirm'),
  };
  for (const [name, s] of Object.entries(cases)) assert.equal(await state(s), 'draft', name);
  for (const s of [cases.a, cases.d, cases.i]) assert.deepEqual(await sent(t, s), []);
});

test('PRM-T13 §6 the capture call is exactly capture-pane -p -e -t; readScreen is one function in both files', async () => {
  const ex = fakeExec({ [PANE]: fresh(['❯ ' + g('hint')]) }); await S.paneState(ex, PANE, LINE);
  assert.deepEqual(ex.calls.map((c) => [c.cmd, c.args]), [['tmux', ['capture-pane', '-p', '-e', '-t', PANE]]]);
  const P = await import('../src/pane-screen.mjs');
  assert.equal(CHAT.readScreen, P.readScreen);
});

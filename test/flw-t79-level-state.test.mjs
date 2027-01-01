// FLW-T79 [sev:high] Dev Desk T-0206: the file state of the levels (src/chain-flow.mjs): word file, outbox, log, leftover fable.
// Owner words (2026-12-22 08:30, verbatim): "Dev Desk flow switch: Fable-only with timer : not needed , insted lets ahev 3 level
// in advance from current advance to 3rd level with fable only and then deploy"
// §1 set of each of the four words: word file, outbox, one log line; the same word again logs nothing.
// §2 fable and unknown words are refused, nothing written.
// §3 a leftover fable, with any until, becomes advanced: never medium, one log line, a second call adds none.
// §4 an until file beside a level word goes away.
// §5 current() carries no until and no time left.
// §6 a level can be pinned, fable cannot; the Mac word matches at a level.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, statSync, readdirSync, utimesSync, rmSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import * as CF from '../src/chain-flow.mjs';

// the real word file of this account (userInfo ignores HOME): bytes, mtime and the until file must not move
const REAL_WORD = join(userInfo().homedir, '.claude', 'hooks', 'chain-flow');
const realState = () => ({ word: existsSync(REAL_WORD) ? readFileSync(REAL_WORD, 'utf8') : null, mtime: existsSync(REAL_WORD) ? statSync(REAL_WORD).mtimeMs : null, until: existsSync(REAL_WORD + '-until') });
const REAL_BEFORE = realState();

const NOW = Date.parse('2026-12-22T09:00:00Z'), S = NOW / 1000, MIN = 60_000;
const read = (f) => readFileSync(f, 'utf8');
const maybe = (f) => (existsSync(f) ? read(f) : null);
const lines = (f) => (maybe(f) ?? '').split('\n').filter(Boolean).map((l) => JSON.parse(l));
function box(t, { word = 'advanced', until = null, last = 'advanced' } = {}) {
  const d = mkdtempSync(join(tmpdir(), 'flw79-')); t.after(() => rmSync(d, { recursive: true, force: true }));
  const b = { d, file: join(d, 'chain-flow'), untilFile: join(d, 'chain-flow-until'), logFile: join(d, 'log.jsonl'), outbox: join(d, 'inbox', 'chain-flow') };
  writeFileSync(b.file, word + '\n'); utimesSync(b.file, new Date(NOW - 10 * MIN), new Date(NOW - 10 * MIN));
  if (until != null) writeFileSync(b.untilFile, until);
  if (last) writeFileSync(b.logFile, JSON.stringify({ at: NOW - 60 * MIN, flow: last, by: 'owner' }) + '\n');
  b.files = () => [b.file, b.untilFile, b.outbox, b.logFile].map(maybe);
  return b;
}
const open = (b, extra = {}) => CF.openChainFlow({ file: b.file, logFile: b.logFile, outboxFile: b.outbox, now: () => NOW, ...extra });

test('FLW-T79 §1 each word lands in the word file, the outbox and one log line', (t) => {
  const b = box(t); const cf = open(b); cf.current();
  let n = 1;
  for (const w of ['advanced2', 'advanced3', 'medium', 'advanced']) {
    writeFileSync(b.untilFile, `${S + 3600}\n`);
    const c = cf.set(w, 'owner');
    assert.equal(c.flow, w); assert.equal(c.source, 'file');
    assert.equal(read(b.file), `${w}\n`); assert.equal(read(b.outbox), `${w}\n`); assert.equal(existsSync(b.untilFile), false, `${w} clears an until`);
    assert.deepEqual(CF.readFlowWord(b.file), { flow: w, found: true });
    assert.equal(lines(b.logFile).length, ++n, `${w}: one line`);
    assert.deepEqual(lines(b.logFile).at(-1), { at: NOW, flow: w, by: 'owner' });
    cf.set(w, 'owner'); cf.current();
    assert.equal(lines(b.logFile).length, n, `${w} again: no line`);
  }
  assert.ok(readdirSync(b.d).every((f) => !f.endsWith('.part')));
});

test('FLW-T79 §2 fable and unknown words are refused with nothing written', (t) => {
  const b = box(t, { word: 'advanced2', last: 'advanced2' }); const cf = open(b); cf.current();
  const before = b.files();
  for (const w of ['fable', 'advanced4', 'ADVANCED2', '', null, undefined]) {
    assert.throws(() => cf.set(w, 'owner', { hours: 6 }), (e) => e.code === 'bad_query' && /medium, advanced, advanced2, advanced3$/.test(e.message), String(w));
  }
  assert.deepEqual(b.files(), before);
});

test('FLW-T79 §3 a leftover fable becomes advanced, never medium, logged once', (t) => {
  const untils = { future: `${S + 3600}\n`, past: `${S - 3600}\n`, missing: null, garbage: 'soon\n', empty: '' };
  for (const [name, until] of Object.entries(untils)) {
    for (const last of ['fable', 'medium', null]) {
      const b = box(t, { word: 'fable', until, last }); writeFileSync(join(b.d, 'x'), ''); mkdirSync(join(b.d, 'inbox')); writeFileSync(b.outbox, `fable ${S + 3600}\n`);
      const was = lines(b.logFile).length; const cf = open(b);
      const c = cf.current(); const say = `${name} until, log ended ${last}`;
      assert.equal(c.flow, 'advanced', say); assert.equal(c.source, 'file', say);
      assert.equal(read(b.file), 'advanced\n', say); assert.equal(existsSync(b.untilFile), false, say); assert.equal(read(b.outbox), 'advanced\n', say);
      assert.equal(lines(b.logFile).length, was + 1, `${say}: one new line`);
      assert.deepEqual(lines(b.logFile).at(-1), { at: NOW, flow: 'advanced', by: 'fable retired' }, say);
      cf.current(); assert.equal(cf.flowAt(NOW), 'advanced', say); assert.equal(cf.fileWord(), 'advanced', say); open(b).current();
      assert.equal(lines(b.logFile).length, was + 1, `${say}: a second call logs nothing`);
      assert.ok(lines(b.logFile).slice(was).every((e) => e.flow !== 'medium'), `${say}: medium is never logged`);
    }
  }
  const same = box(t, { word: 'fable', until: `${S + 60}\n`, last: 'advanced' });
  assert.equal(open(same).current().flow, 'advanced'); assert.equal(lines(same.logFile).length, 1, 'the log already says advanced: no line');
  const over = box(t, { word: 'fable', until: `${S + 60}\n`, last: 'fable' });
  assert.equal(open(over).set('advanced3', 'owner').flow, 'advanced3', 'a press over a leftover fable wins');
});

test('FLW-T79 §4 an until file beside a level word is removed, past, future or garbage', (t) => {
  for (const word of ['advanced2', 'advanced', 'medium']) for (const until of [`${S + 3600}\n`, `${S - 3600}\n`, 'soon\n']) {
    const b = box(t, { word, until, last: word }); assert.equal(open(b).current().flow, word);
    assert.equal(existsSync(b.untilFile), false, `${word} ${until}`); assert.equal(read(b.file), `${word}\n`); assert.equal(lines(b.logFile).length, 1);
  }
});

test('FLW-T79 §5 the flow in force carries no time', (t) => {
  for (const word of ['medium', 'advanced', 'advanced2', 'advanced3', 'fable']) {
    const c = open(box(t, { word, until: `${S + 3600}\n` })).current();
    assert.deepEqual(Object.keys(c).sort(), ['flow', 'since', 'source'], word);
  }
});

test('FLW-T79 §6 a pinned level holds, a pinned fable is ignored; the Mac word is synced at a level', (t) => {
  const b = box(t); const cf = open(b, { pinned: 'advanced2' });
  assert.deepEqual(cf.current(), { flow: 'advanced2', source: 'config', since: null }); assert.equal(cf.flowAt(NOW), 'advanced2');
  assert.throws(() => cf.set('medium', 'owner'), (e) => e.code === 'flow_pinned'); assert.equal(read(b.file), 'advanced\n');
  const f = box(t, { word: 'medium', last: 'medium' }); const cp = open(f, { pinned: 'fable' });
  assert.equal(cp.current().flow, 'medium'); assert.equal(cp.current().source, 'file');
  const inbox = join(b.d, 'in'); mkdirSync(inbox); writeFileSync(join(inbox, 'mac.json'), '{"chainFlow":"advanced3","agents":[]}'); utimesSync(join(inbox, 'mac.json'), new Date(NOW), new Date(NOW));
  const m = open(b, { inboxDir: inbox, other: 'mac' /* T-0425: the machine of flow.machines */ }); assert.equal(m.mac().synced, false); m.set('advanced3', 'owner');
  assert.equal(m.mac().flow, 'advanced3'); assert.equal(m.mac().synced, true);
});

test('FLW-T79 last: the real ~/.claude/hooks/chain-flow is untouched and no chain-flow-until appeared', () => {
  assert.deepEqual(realState(), REAL_BEFORE);
});

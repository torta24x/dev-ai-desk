// FLW-T82 [sev:high] Dev Desk T-0206: the Mac reporter takes the level words and no longer the timed fable line (src/mac-reporter.mjs).
// Owner words (2026-12-22 08:30, verbatim): "Dev Desk flow switch: Fable-only with timer : not needed , insted lets ahev 3 level
// in advance from current advance to 3rd level with fable only and then deploy"
// §1 applyFlow writes each of the four words once and removes an until file.
// §2 fable, fable <epoch>, unknown words and shell text are ignored: nothing written, nothing removed.
// §3 snapshot reports the local level; a local fable, whatever its until, reports advanced.
// §4 parseReply takes the level words; "fable <epoch>" is no flow line. From the ssh reply to the word file.
// §5 the 25 h window is gone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, statSync, utimesSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join, dirname } from 'node:path';
import * as R from '../src/mac-reporter.mjs';

// the real word file of this account (userInfo ignores HOME): bytes, mtime and the until file must not move
const REAL_WORD = join(userInfo().homedir, '.claude', 'hooks', 'chain-flow');
const realState = () => ({ word: existsSync(REAL_WORD) ? readFileSync(REAL_WORD, 'utf8') : null, mtime: existsSync(REAL_WORD) ? statSync(REAL_WORD).mtimeMs : null, until: existsSync(REAL_WORD + '-until') });
const REAL_BEFORE = realState();

const FOUR = ['medium', 'advanced', 'advanced2', 'advanced3'];
const read = (f) => readFileSync(f, 'utf8');
const SOON = Math.floor(Date.now() / 1000) + 3600;
function place(t, word = null) {
  const home = mkdtempSync(join(tmpdir(), 'flw82-')); t.after(() => rmSync(home, { recursive: true, force: true }));
  const file = join(home, '.claude', 'hooks', 'chain-flow'); mkdirSync(dirname(file), { recursive: true }); if (word) writeFileSync(file, word + '\n');
  return { home, file, until: file + '-until' };
}

test('FLW-T82 §1 each word is written once and an until file goes away', (t) => {
  const { file, until } = place(t, 'fable');
  for (const w of [...FOUR, 'advanced']) {
    writeFileSync(until, `${SOON}\n`);
    assert.equal(R.applyFlow(` ${w}\n`, file), 'written', w); assert.equal(read(file), `${w}\n`); assert.equal(existsSync(until), false, w);
    const old = new Date(Date.now() - 3_600_000); utimesSync(file, old, old); const at = statSync(file).mtimeMs;
    writeFileSync(until, `${SOON}\n`);
    assert.equal(R.applyFlow(w, file), 'same', w); assert.equal(statSync(file).mtimeMs, at, `${w}: not rewritten`); assert.equal(existsSync(until), false, `${w}: until gone on same`);
  }
  assert.deepEqual(readdirSync(dirname(file)), ['chain-flow'], 'no .part left');
});

test('FLW-T82 §2 anything else is ignored and writes nothing', (t) => {
  const { file, until } = place(t, 'advanced2'); writeFileSync(until, 'keep\n');
  for (const w of ['fable', 'fable 1797889811', `fable ${SOON}`, 'advanced4', 'advanced1', 'ADVANCED2', 'advanced2 x', 'advanced3; rm -rf x', '$(touch x)', 'medium\nadvanced', '', null, undefined]) {
    assert.equal(R.applyFlow(w, file), 'ignored', JSON.stringify(w)); assert.equal(read(file), 'advanced2\n'); assert.equal(read(until), 'keep\n');
  }
  assert.deepEqual(readdirSync(dirname(file)).sort(), ['chain-flow', 'chain-flow-until']);
});

test('FLW-T82 §3 snapshot reports the level in force on the Mac; a local fable reads as advanced', async (t) => {
  const { home, file, until } = place(t); const said = async () => (await R.snapshot(home, { flowFile: file })).chainFlow;
  for (const w of FOUR) { writeFileSync(file, w + '\n'); assert.equal(await said(), w); }
  writeFileSync(file, 'advanced4\n'); assert.equal(await said(), null);
  writeFileSync(file, 'fable\n');
  for (const u of [null, `${SOON}\n`, `${SOON - 7200}\n`, 'soon\n', '']) { if (u != null) writeFileSync(until, u); assert.equal(await said(), 'advanced', `until ${u}`); }
});

test('FLW-T82 §4 the ssh reply carries a level; the old timed line is no flow', (t) => {
  for (const w of FOUR) assert.deepEqual(R.parseReply(`${w}\nwatching\n`), { flow: w, watching: true });
  for (const bad of ['fable', 'fable 1797889811', `fable ${SOON}`, 'advanced4', 'advanced2 x', 'advanced 2']) assert.deepEqual(R.parseReply(`${bad}\nwatching\n`), { flow: null, watching: true }, bad);
  assert.equal(R.parseReply('watching\nadvanced3\nmedium\n').flow, 'advanced3', 'first flow line wins');
  const { file } = place(t, 'advanced');
  assert.equal(R.applyFlow(R.parseReply('advanced3\nwatching\n').flow, file), 'written'); assert.equal(read(file), 'advanced3\n');
  assert.equal(R.applyFlow(R.parseReply(`fable ${SOON}\n`).flow, file), 'ignored'); assert.equal(read(file), 'advanced3\n');
});

test('FLW-T82 §5 no time window left', () => { assert.equal('FABLE_MAX_AHEAD_S' in R, false); });

test('FLW-T82 last: the real ~/.claude/hooks/chain-flow is untouched and no chain-flow-until appeared', () => {
  assert.deepEqual(realState(), REAL_BEFORE);
});

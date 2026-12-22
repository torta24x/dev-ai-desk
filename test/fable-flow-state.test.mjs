// FLW-T73 [sev:high] Dev Desk T-0172: the file state of the timed fable flow (src/chain-flow.mjs).
// Owner words (2026-12-21 21:20, verbatim): "6 hours, everything will be running via Fable only. ... Make this as a setting in
// dev desk in front of advanced, and deploy it for all changes. Again, after 6 hours, we will go back to advanced mode."
// §1 readFlowWord accepts fable; garbage still medium.
// Δ 2026-12-22 (T-0206): §2 to §6 (set with hours, timer, sync) are gone, FLW-T79 holds the state now. Owner: "Fable-only with timer : not needed , insted lets ahev 3 level in advance from current advance to 3rd level with fable only".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, statSync, utimesSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import * as CF from '../src/chain-flow.mjs';

const NOW = Date.parse('2026-12-21T16:00:00Z');
const MIN = 60_000;
const tmp = () => mkdtempSync(join(tmpdir(), 'fab-'));
const setMtime = (f, ms) => utimesSync(f, new Date(ms), new Date(ms));
const REAL_WORD = join(userInfo().homedir, '.claude', 'hooks', 'chain-flow');
const realState = () => ({ word: existsSync(REAL_WORD) ? readFileSync(REAL_WORD, 'utf8') : null, mtime: existsSync(REAL_WORD) ? statSync(REAL_WORD).mtimeMs : null, until: existsSync(REAL_WORD + '-until') });
const REAL_BEFORE = realState();

function box({ word = 'fable', until = null, mtime = NOW - 10 * MIN } = {}) {
  const d = tmp(); const file = join(d, 'chain-flow'), logFile = join(d, 'log.jsonl'), outbox = join(d, 'inbox', 'chain-flow');
  if (word != null) { writeFileSync(file, word + '\n'); setMtime(file, mtime); }
  if (until != null) writeFileSync(file + '-until', `${until}\n`);
  return { d, file, untilFile: file + '-until', logFile, outbox };
}

test('FLW-T73 §1 readFlowWord accepts fable', () => {
  const b = box({ word: 'fable' });
  assert.deepEqual(CF.readFlowWord(b.file), { flow: 'fable', found: true });
  writeFileSync(b.file, ' FABLE \n'); assert.deepEqual(CF.readFlowWord(b.file), { flow: 'fable', found: true });
  writeFileSync(b.file, 'fable 1797889811\n'); assert.deepEqual(CF.readFlowWord(b.file), { flow: 'medium', found: false });
  writeFileSync(b.file, 'fast'); assert.deepEqual(CF.readFlowWord(b.file), { flow: 'medium', found: false });
});

// Δ 2026-12-22 (T-0206): the tests above write only temp files; the real word file must not move (userInfo ignores HOME)
test('FLW-T73 last: the real ~/.claude/hooks/chain-flow is untouched and no chain-flow-until appeared', () => { assert.deepEqual(realState(), REAL_BEFORE); });

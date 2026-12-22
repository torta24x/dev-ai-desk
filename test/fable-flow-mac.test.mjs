// FLW-T77 [sev:high] Dev Desk T-0172: the Mac reporter takes the timed flow line "fable <epoch>".
// Owner words (2026-12-21, verbatim): "6 hours, everything will be running via Fable only. Every testing, development, prompting, everything will be Fable only. Make this as a setting in dev desk in front of advanced, and deploy it for all changes. Again, after 6 hours, we will go back to advanced mode."
// §4 applyFlow medium/advanced removes the until file, also on "same" (word mtime unchanged).
// §7 pushCommand string byte-equal to main ab40417.
// Δ 2026-12-22 (T-0206): §1 to §3, §5, §6, §8 and §9 (the "fable <epoch>" line) are gone, FLW-T82 holds the Mac words now. Owner: "Fable-only with timer : not needed , insted lets ahev 3 level in advance from current advance to 3rd level with fable only".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, statSync, utimesSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join, dirname } from 'node:path';
import * as R from '../src/mac-reporter.mjs'; // namespace: a missing export fails its own test, not the file
const { applyFlow, pushCommand } = R;

const REAL_WORD = join(userInfo().homedir, '.claude', 'hooks', 'chain-flow');
const realState = () => ({ word: existsSync(REAL_WORD) ? readFileSync(REAL_WORD, 'utf8') : null, mtime: existsSync(REAL_WORD) ? statSync(REAL_WORD).mtimeMs : null, until: existsSync(REAL_WORD + '-until') });
const REAL_BEFORE = realState();

const NOW_S = 1_800_000_000; // fixed clock, epoch seconds
const now = () => NOW_S * 1000;
const read = (f) => readFileSync(f, 'utf8');
const place = () => {
  const file = join(mkdtempSync(join(tmpdir(), 'flw77-')), 'mac', '.claude', 'hooks', 'chain-flow');
  return { file, until: file + '-until' };
};

test('FLW-T77 §4 medium/advanced remove the until file, also when the word is the same', () => {
  const { file, until } = place();
  mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, 'advanced\n'); writeFileSync(until, `${NOW_S + 60}\n`);
  const old = new Date(Date.now() - 3_600_000); utimesSync(file, old, old);
  const at = statSync(file).mtimeMs;
  assert.equal(applyFlow('advanced', file, { now }), 'same');
  assert.equal(existsSync(until), false); assert.equal(statSync(file).mtimeMs, at);
  writeFileSync(until, `${NOW_S + 60}\n`);
  assert.equal(applyFlow('medium', file, { now }), 'written');
  assert.equal(read(file), 'medium\n'); assert.equal(existsSync(until), false);
});

test('FLW-T77 §7 pushCommand byte-equal to main ab40417', () => {
  assert.equal(pushCommand('in/box', 'mac'),
    'mkdir -p in/box && cat > in/box/mac.json.part && mv in/box/mac.json.part in/box/mac.json; rc=$?; cat in/box/chain-flow 2>/dev/null; exit $rc');
});

// Δ 2026-12-22 (T-0206): the tests above write only temp files; the real word file must not move (userInfo ignores HOME)
test('FLW-T77 last: the real ~/.claude/hooks/chain-flow is untouched and no chain-flow-until appeared', () => { assert.deepEqual(realState(), REAL_BEFORE); });

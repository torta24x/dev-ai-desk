// FLW-T77 [sev:high] Dev Desk T-0172: the Mac reporter takes the timed flow line "fable <epoch>".
// Owner words (2026-12-21, verbatim): "6 hours, everything will be running via Fable only. Every testing, development, prompting, everything will be Fable only. Make this as a setting in dev desk in front of advanced, and deploy it for all changes. Again, after 6 hours, we will go back to advanced mode."
// §1 applyFlow "fable <epoch>": until file first (canonical "<epoch>\n"), then word "fable\n"; both equal = same; new until only = written.
// §2 applyFlow window: epoch == now ignored; now + 25 h (FABLE_MAX_AHEAD_S) taken; one second more ignored.
// §3 applyFlow refuses: bare fable, extra words, double space, short or long digits, shell text; nothing written.
// §4 applyFlow medium/advanced removes the until file, also on "same" (word mtime unchanged).
// §5 write order: word path is a folder, so the word write fails; the until file is there and no .part is left.
// §6 readWord via snapshot: fable with a future until = fable; past, missing or garbage until = advanced.
// §7 pushCommand string byte-equal to main ab40417.
// §8 parseReply takes "fable <epoch>" (9-11 digits) as the flow line; bare, short, long or glued fable lines are not a flow.
// §9 seam: parseReply output fed to applyFlow writes fable + until under a scratch home (/tmp/claude-1000/t0158-seam).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, statSync, utimesSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import * as R from '../src/mac-reporter.mjs'; // namespace: a missing export fails its own test, not the file
const { applyFlow, pushCommand, snapshot } = R;

const NOW_S = 1_800_000_000; // fixed clock, epoch seconds
const now = () => NOW_S * 1000;
const read = (f) => readFileSync(f, 'utf8');
const place = () => {
  const file = join(mkdtempSync(join(tmpdir(), 'flw77-')), 'mac', '.claude', 'hooks', 'chain-flow');
  return { file, until: file + '-until' };
};

test('FLW-T77 §1 fable <epoch>: until file then word, canonical bytes; same when both equal; new until writes only the until', () => {
  const { file, until } = place();
  mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, 'advanced\n');
  const e = NOW_S + 6 * 3600;
  assert.equal(applyFlow(`fable ${e}`, file, { now }), 'written');
  assert.equal(read(until), `${e}\n`); assert.equal(read(file), 'fable\n');
  const old = new Date(Date.now() - 3_600_000); utimesSync(file, old, old); utimesSync(until, old, old);
  const wordAt = statSync(file).mtimeMs, untilAt = statSync(until).mtimeMs;
  assert.equal(applyFlow(` fable ${e}\n`, file, { now }), 'same');
  assert.equal(statSync(file).mtimeMs, wordAt); assert.equal(statSync(until).mtimeMs, untilAt);
  assert.equal(applyFlow(`fable ${e + 60}`, file, { now }), 'written');
  assert.equal(read(until), `${e + 60}\n`); assert.equal(statSync(file).mtimeMs, wordAt);
  assert.deepEqual(readdirSync(dirname(file)).filter((n) => n.endsWith('.part')), []);
});

test('FLW-T77 §2 window: now ignored, now + 25 h taken, one second more ignored', () => {
  assert.equal(R.FABLE_MAX_AHEAD_S, 25 * 3600);
  const FABLE_MAX_AHEAD_S = R.FABLE_MAX_AHEAD_S;
  for (const [e, want] of [[NOW_S, 'ignored'], [NOW_S - 100, 'ignored'], [NOW_S + FABLE_MAX_AHEAD_S + 1, 'ignored'], [NOW_S + FABLE_MAX_AHEAD_S, 'written']]) {
    const { file, until } = place();
    assert.equal(applyFlow(`fable ${e}`, file, { now }), want, String(e));
    assert.equal(existsSync(until), want === 'written'); assert.equal(existsSync(file), want === 'written');
  }
});

test('FLW-T77 §3 refusals write nothing', () => {
  const { file, until } = place();
  mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, 'advanced\n');
  const e = NOW_S + 3600;
  for (const w of ['fable', `fable ${e} x`, `fable  ${e}`, 'fable 12345678', 'fable 123456789012', `fable ${e};rm -rf x`,
    'advanced; rm -rf x', `fable\t${e}`, `fable ${e}\nmedium`, `FABLE ${e}`, 'fast', '', null]) {
    assert.equal(applyFlow(w, file, { now }), 'ignored', JSON.stringify(w));
    assert.equal(read(file), 'advanced\n'); assert.equal(existsSync(until), false);
  }
});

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

test('FLW-T77 §5 write order: the until file lands before the word; a failed word write leaves the word and no .part', () => {
  const { file, until } = place();
  mkdirSync(file, { recursive: true }); // the word path is a folder: the word write must fail
  const e = NOW_S + 3600;
  assert.throws(() => applyFlow(`fable ${e}`, file, { now }));
  assert.equal(read(until), `${e}\n`);
  assert.ok(statSync(file).isDirectory());
  assert.deepEqual(readdirSync(dirname(file)).filter((n) => n.endsWith('.part')), []);
});

test('FLW-T77 §6 snapshot chainFlow: fable only with a future until; past, missing or garbage until reads advanced', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'flw77-'));
  const flowFile = join(dir, 'cf'), until = flowFile + '-until';
  writeFileSync(flowFile, 'fable\n');
  const future = Math.floor(Date.now() / 1000) + 3600;
  writeFileSync(until, `${future}\n`);
  assert.equal((await snapshot(dir, { flowFile })).chainFlow, 'fable');
  writeFileSync(until, `${Math.floor(Date.now() / 1000) - 5}\n`);
  assert.equal((await snapshot(dir, { flowFile })).chainFlow, 'advanced');
  writeFileSync(until, 'soon\n');
  assert.equal((await snapshot(dir, { flowFile })).chainFlow, 'advanced');
  writeFileSync(until, '9e9\n'); // a number only in Number(): not plain digits
  assert.equal((await snapshot(dir, { flowFile })).chainFlow, 'advanced');
  writeFileSync(until, `${future} x\n`);
  assert.equal((await snapshot(dir, { flowFile })).chainFlow, 'advanced');
  writeFileSync(flowFile, 'medium\n'); writeFileSync(until, `${future}\n`);
  assert.equal((await snapshot(dir, { flowFile })).chainFlow, 'medium');
  writeFileSync(flowFile, 'fable\n'); writeFileSync(until, '');
  assert.equal((await snapshot(dir, { flowFile })).chainFlow, 'advanced');
  const { rmSync } = await import('node:fs'); rmSync(until);
  assert.equal((await snapshot(dir, { flowFile })).chainFlow, 'advanced');
});

test('FLW-T77 §7 pushCommand byte-equal to main ab40417', () => {
  assert.equal(pushCommand('in/box', 'mac'),
    'mkdir -p in/box && cat > in/box/mac.json.part && mv in/box/mac.json.part in/box/mac.json; rc=$?; cat in/box/chain-flow 2>/dev/null; exit $rc');
});

test('FLW-T77 §8 parseReply takes the fable <epoch> line as the flow', () => {
  const e = NOW_S + 3600;
  assert.deepEqual(R.parseReply(`fable ${e}\nwatching\n`), { flow: `fable ${e}`, watching: true });
  assert.deepEqual(R.parseReply(` fable ${e} \n`), { flow: `fable ${e}`, watching: false });
  assert.deepEqual(R.parseReply('fable 123456789\n'), { flow: 'fable 123456789', watching: false }); // 9 digits
  assert.deepEqual(R.parseReply('fable 12345678901\n'), { flow: 'fable 12345678901', watching: false }); // 11 digits
  for (const bad of ['fable', 'fable 12345678', 'fable 123456789012', 'fable  1800003600', 'fable 1800003600 x', 'fable1800003600'])
    assert.deepEqual(R.parseReply(`${bad}\nwatching\n`), { flow: null, watching: true }, bad);
  assert.deepEqual(R.parseReply(`watching\nfable ${e}\nmedium\n`), { flow: `fable ${e}`, watching: true }, 'first flow line wins');
});

test('FLW-T77 §9 seam: the ssh reply through parseReply and applyFlow writes fable and the until on the Mac', () => {
  const root = '/tmp/claude-1000/t0158-seam'; mkdirSync(root, { recursive: true });
  const home = mkdtempSync(join(root, 'home-'));
  const file = join(home, '.claude', 'hooks', 'chain-flow');
  mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, 'advanced\n');
  const e = NOW_S + 6 * 3600;
  const { flow } = R.parseReply(`fable ${e}\nwatching\n`);
  assert.equal(applyFlow(flow, file, { now }), 'written');
  assert.equal(read(file), 'fable\n'); assert.equal(read(file + '-until'), `${e}\n`);
});

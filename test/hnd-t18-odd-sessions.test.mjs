// HND-T18 (T-0247; check section 3: root_claude): sessions that cannot be parked as they are, folders with spaces and quotes, and a
// secret in the start flags. Seam: openSnapshot().take(), then checks(), on a made-up box.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { makeBox, calmBox, accounts, leaks, PLANTED, U } from './fixtures/handover/box.mjs';
import { openSnapshot } from '../src/handover-snapshot.mjs';

const look = async (b) => { const S = openSnapshot({ box: b.box, config: b.config, scan: b.scan }); const snap = await S.take(); return { snap, codes: S.checks({ snapshot: snap, accounts: accounts(), from: 'north', to: 'south' }).filter((c) => c.level === 'FAIL').map((c) => c.code), row: (n) => snap.sessions.find((r) => r.name === n) }; };

for (const [i, name] of ['two  spaces', "a 'single' one", 'a "double" one', 'dollar $HOME `x` ; echo', '-dash \\ back'].entries()) test(`HND-T18 §1.${i + 1} a folder called ${name}`, async () => {
  const b = makeBox(); const cwd = join(b.home, name); const sha = await b.repo(cwd, 'odd'); b.claude('alder', { id: U(1), cwd }); const { row, codes } = await look(b); b.end();
  assert.equal(row('alder').cwd, cwd); assert.equal(row('alder').branch, 'odd'); assert.ok(sha.startsWith(row('alder').sha)); assert.equal(row('alder').model, 'claude-opus-5-5'); assert.deepEqual(codes, []); assert.deepEqual(b.refused, []);
});
test('HND-T18 §2 flags with spaces, quotes and an empty value stay whole', async () => {
  const b = makeBox(); const args = ['--name', "Bee's  \"hive\"", '--append-system-prompt', '', '--add-dir', '/a b']; b.claude('alder', { id: U(1), args }); const { row } = await look(b); b.end(); assert.deepEqual(row('alder').args, args);
});
test('HND-T18 §3 Claude is the first program of its window: root_claude', async () => {
  const b = await calmBox(); b.claude('quince', { id: U(3), root: true }); const { row, codes } = await look(b); b.end();
  assert.equal(row('quince').why, 'root_claude'); assert.equal(row('quince').sessionId, U(3)); assert.equal(row('alder').why, null); assert.deepEqual(codes, ['root_claude']);
});
test('HND-T18 §4 a second Claude in one pane: two_claudes', async () => {
  const b = await calmBox(); const c = b.claude('quince', { id: U(3) }); b.proc(c.pane.pid, ['/opt/node/bin/claude', '--resume', U(4)], { stat: 'Sl+' }); const { row, codes } = await look(b); b.end();
  assert.equal(row('quince').why, 'two_claudes'); assert.deepEqual(codes, ['two_claudes']);
});
test('HND-T18 §5 no saved conversation: no_session. Two without an id in one folder: ambiguous_session. An older id: stale_id', async () => {
  const b = makeBox(); const at = (n) => join(b.home, n);
  b.claude('one', { id: U(1), cwd: at('a'), noFile: true, resume: false, talk: false });
  for (const [n, k] of [['two', 2], ['three', 3]]) b.claude(n, { id: U(k), cwd: at('b'), noFile: true, resume: false });
  b.claude('four', { id: U(4), cwd: at('c'), noFile: true }); b.transcript(at('c'), U(5), undefined, 1);
  const { row, codes } = await look(b); b.end();
  assert.deepEqual(['one', 'two', 'three', 'four'].map((n) => row(n).why), ['no_session', 'ambiguous_session', 'ambiguous_session', 'stale_id']);
  assert.equal(row('two').sessionId, null); assert.deepEqual([...new Set(codes)].sort(), ['ambiguous_session', 'no_session', 'stale_id']);
});
for (const [i, args] of [['--settings', JSON.stringify({ env: { KEY: PLANTED.token } })], ['--api-key=' + PLANTED.token], ['--append-system-prompt', 'write to ' + PLANTED.email], ['--mcp-config', '{"headers":{"Authorization":"Bearer abcdefgh12345678abcdefgh"}}']].entries())
  test(`HND-T18 §6.${i + 1} a secret in the flags (${args[0].slice(0, 12)}): nothing of the flags is written down, args_hidden`, async () => {
    const b = await calmBox(); b.claude('quince', { id: U(3), args: ['--model', 'opus', ...args] }); const { snap, row, codes } = await look(b); b.end();
    assert.equal(row('quince').why, 'args_hidden'); assert.deepEqual(row('quince').args, []); assert.deepEqual(codes, ['args_hidden']); assert.deepEqual(leaks(snap), []); assert.ok(!JSON.stringify(snap).includes('abcdefgh12345678'));
  });
test('HND-T18 §7 a leftover session file whose process number now belongs to another Claude is not believed', async () => {
  const b = makeBox(); b.claude('alder', { id: U(1), sf: { sessionId: U(9), procStart: '1' } }); const { row } = await look(b); b.end(); assert.equal(row('alder').sessionId, U(1));
});
test('HND-T18 §8 no Claude at all: no_sessions', async () => { const b = makeBox(); b.pane('spare'); const { snap, codes } = await look(b); b.end(); assert.deepEqual(snap.sessions, []); assert.deepEqual(codes, ['no_sessions']); });

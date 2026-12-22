// FRZ-T1 [sev:high] Dev Desk T-0215: the desk answers while the session logs are read.
// Owner words: none (a session finding: the desk froze up to 89 s after each restart).
// §1 48 MB of logs: GET /api/board is sent during the first scan, answers under 1 s, and the event loop is never held over 100 ms.
// Three pairs of windows, a quiet one and then one with a scan. A pair counts when its quiet window stayed at 50 ms or
// under; one pair that counts and holds is a pass. No pair counts = skip (NOT a pass). 100 and 1000 never move.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { join } from 'node:path';
import { tmpRoot, cleanUp, bigTree, readerModule, deskWith, nap } from './helpers/frz-fixture.mjs';

after(cleanUp);
const MAX_BLOCK = 100, MAX_ANSWER = 1000, CALM = 50;

async function longestBlock(fn) {
  const h = monitorEventLoopDelay({ resolution: 10 }); h.enable(); await nap(30); h.reset(); await nap(30); // the tool skips its first tick after a reset
  const value = await fn(); await nap(40); h.disable(); return { ms: h.max / 1e6, value };
}

test('FRZ-T1 §1 the board answers during the first scan and no block is over 100 ms', async (t) => {
  const root = tmpRoot(); const dir = join(root, 'logs'); const big = bigTree(root); const mod = await readerModule();
  const warm = await deskWith(); await warm.get('/api/board'); await warm.close(); // modules and fetch loaded before a window starts
  const tries = [];
  for (let i = 0; i < 3; i++) {
    big.touch();
    const quiet = await longestBlock(() => nap(1000));
    const busy = await longestBlock(async () => {
      const activityReader = mod?.createActivityReader({ dir, repos: null }) ?? null;
      const d = await deskWith({ activityDir: dir, ...(activityReader ? { activityReader } : {}) });
      try {
        const first = await d.get('/api/board'); await activityReader?.ready(); const full = await d.get('/api/activity');
        return { first, full };
      } finally { await activityReader?.stop(); await d.close(); }
    });
    const { first, full } = busy.value; const one = { quiet: Math.round(quiet.ms), block: Math.round(busy.ms), answer: Math.round(first.ms), reading: first.body.activity.reading === true };
    tries.push(one); t.diagnostic(JSON.stringify(one));
    assert.equal(first.status, 200); assert.equal(full.body.summary.sessions, 6, 'the scan really read the six logs');
    if (one.quiet <= CALM && one.block <= MAX_BLOCK && one.answer < MAX_ANSWER && one.reading) return;
  }
  const counted = tries.filter((x) => x.quiet <= CALM);
  if (!counted.length) return t.skip(`NOT RUN: this machine was too busy, quiet windows held ${tries.map((x) => x.quiet).join(', ')} ms`);
  assert.fail(`longest block over ${MAX_BLOCK} ms, or an answer over ${MAX_ANSWER} ms, or not sent during the scan: ${JSON.stringify(counted)}`);
});

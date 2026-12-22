// FLW-T85 (T-0206 review) [sev:high] The documented key paths.chainFlowFile holds the flow word; without it a test desk changed the real word.
// §1 paths.chainFlowFile is used, the home file stays · §2 the legacy key wins · §3 no key: the file in the home folder
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDeskChainFlow } from '../src/chainflow-api.mjs';

function setup(t) {
  const d = mkdtempSync(join(tmpdir(), 'desk-flw85-')); t.after(() => rmSync(d, { recursive: true, force: true }));
  const hooks = join(d, 'home', '.claude', 'hooks'); for (const p of [hooks, join(d, 'data'), join(d, 'inbox')]) mkdirSync(p, { recursive: true });
  const f = { home: join(hooks, 'chain-flow'), a: join(d, 'a'), b: join(d, 'b') }; for (const p of Object.values(f)) writeFileSync(p, 'medium\n');
  return { f, read: (k) => readFileSync(f[k], 'utf8').trim(), open: (config) => openDeskChainFlow({ config, home: join(d, 'home'), dataDir: join(d, 'data'), inboxDir: join(d, 'inbox') }) };
}
test('§1 paths.chainFlowFile holds the word; the home file is not touched', (t) => {
  const s = setup(t); s.open({ paths: { chainFlowFile: s.f.a } }).set('advanced2', 'owner');
  assert.deepEqual([s.read('a'), s.read('home')], ['advanced2', 'medium']);
});
test('§2 the legacy key wins over it', (t) => {
  const s = setup(t); s.open({ chainFlowFile: s.f.b, paths: { chainFlowFile: s.f.a } }).set('advanced', 'owner');
  assert.deepEqual([s.read('a'), s.read('b'), s.read('home')], ['medium', 'advanced', 'medium']);
});
test('§3 no key: the file in the home folder', (t) => {
  const s = setup(t); s.open({}).set('advanced3', 'owner'); assert.deepEqual([s.read('home'), s.read('a')], ['advanced3', 'medium']);
});

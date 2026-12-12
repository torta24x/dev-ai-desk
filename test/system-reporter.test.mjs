// FLW-T48 [sev:high] Dev Desk T-0122 W1: the Mac reporter carries system numbers and the board's inbox reader ignores them.
// Owner words (2026-12-13): "It need to also carry ... the system information like queue server, htop information every 30 seconds, Mac htop information every 30 seconds."
// FLW-T48 a  snapshot with a sampler has system; without one no key.
// FLW-T48 b  size guard: prompts are dropped first, system stays whole.
// FLW-T48 c  readInbox guard (green at base): a mac.json with system lists the same agents, no new machine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { snapshot } from '../src/mac-reporter.mjs';
import { readInbox } from '../src/collector.mjs';

const NOW = Date.parse('2026-12-03T10:00:00Z');
const LEAD = '22222222-aaaa-4bbb-8ccc-000000000002', OLD = '33333333-aaaa-4bbb-8ccc-000000000003';
const line = (o) => JSON.stringify(o) + '\n';
const touch = (p, ageS) => { const t = new Date(NOW - ageS * 1000); utimesSync(p, t, t); };
const SYS = { at: NOW, cpu: 12.3, cores: 8, mem: { used: 8e9, total: 16e9 }, load: [1.1, 2.2, 3.3], top: [{ pid: 7, cpu: 9.9, mem: 1.2, cmd: 'tool' }, { pid: 8, cpu: 1, mem: 0.1, cmd: 'other' }] };

function folder() {
  const root = mkdtempSync(join(tmpdir(), 'sys-rep-')), projects = join(root, 'projects'), proj = join(projects, '-Users-someone-code-App');
  mkdirSync(proj, { recursive: true });
  const cwd = '/Users/someone/code/App';
  writeFileSync(join(proj, `${LEAD}.jsonl`),
    line({ type: 'user', cwd, timestamp: '2026-12-03T09:50:00Z', message: { role: 'user', content: 'Do the live thing' } })
    + line({ type: 'assistant', cwd, timestamp: '2026-12-03T09:59:30Z', message: { id: 'm1', model: 'claude-opus-5-5', content: [{ type: 'text', text: 'ok' }], usage: { input_tokens: 5, output_tokens: 5 } } }));
  writeFileSync(join(proj, `${OLD}.jsonl`),
    line({ type: 'user', cwd, timestamp: '2026-12-03T08:00:00Z', message: { role: 'user', content: 'Old work with a longer prompt text ' + 'y'.repeat(300) } })
    + line({ type: 'assistant', cwd, timestamp: '2026-12-03T09:00:00Z', message: { id: 'o1', model: 'claude-sonnet-5-5', content: [{ type: 'text', text: 'Done' }], usage: { input_tokens: 1, output_tokens: 1 } } }));
  touch(join(proj, `${LEAD}.jsonl`), 20); touch(join(proj, `${OLD}.jsonl`), 3600);
  return projects;
}

test('FLW-T48 a snapshot: a sampler adds system with cpu, mem {used,total}, three loads, top[]; no sampler means no system key', async () => {
  const projects = folder();
  const s = await snapshot(projects, { now: NOW, sampler: { sample: async () => SYS } });
  assert.deepEqual(s.system, SYS);
  assert.equal(typeof s.system.cpu, 'number');
  assert.deepEqual(Object.keys(s.system.mem).sort(), ['total', 'used']);
  assert.equal(s.system.load.length, 3);
  assert.ok(Array.isArray(s.system.top) && s.system.top.length === 2);
  const bare = await snapshot(projects, { now: NOW });
  assert.equal('system' in bare, false);
  assert.ok(bare.agents.length >= 1);
});

test('FLW-T48 b snapshot size guard: a tiny maxBytes drops prompts, system is still whole', async () => {
  const projects = folder();
  const s = await snapshot(projects, { now: NOW, maxBytes: 1, sampler: { sample: async () => SYS } });
  assert.ok(s.dropped > 0, 'prompts were dropped');
  assert.deepEqual(s.system, SYS);
  assert.ok(JSON.parse(JSON.stringify(s)).system.top.length === 2);
});

test('FLW-T48 c readInbox guard: a mac.json with system lists exactly the same agents as without, and only the machine mac', () => {
  const agent = { id: 'a1', session: 's1', kind: 'lead', project: 'App', model: 'claude-opus-5-5', title: 'Title', ask: 'x', prompt: 'x', state: 'active', started: 1, last: 2, machine: 'mac' };
  const put = (withSystem) => {
    const dir = mkdtempSync(join(tmpdir(), 'sys-inbox-'));
    writeFileSync(join(dir, 'mac.json'), JSON.stringify({ machine: 'mac', at: Date.now(), agents: [agent], ...(withSystem ? { system: SYS } : {}) }));
    return dir;
  };
  const a = readInbox(put(true)), b = readInbox(put(false));
  assert.equal(a.agents.length, 1);
  assert.deepEqual(a.agents, b.agents);
  assert.deepEqual(a.warnings.map((w) => w.replace(/\S*sys-inbox-\w+/, '')), b.warnings.map((w) => w.replace(/\S*sys-inbox-\w+/, '')));
  assert.deepEqual([...new Set(a.agents.map((x) => x.machine))], ['mac']);
});

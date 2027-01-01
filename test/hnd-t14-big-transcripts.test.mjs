// HND-T14 (T-0247): a conversation file can be hundreds of MB. The look reads a small part and lets the desk go on meanwhile.
// Seam: openSnapshot().take(); bytes are counted by the kernel (rchar of this process). The files are sparse: no disk is used.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { calmBox, U } from './fixtures/handover/box.mjs';
import { openSnapshot } from '../src/handover-snapshot.mjs';

const MB = 1024 * 1024; const rchar = () => Number(/rchar: (\d+)/.exec(readFileSync('/proc/self/io', 'utf8'))[1]);
const b = await calmBox(); test.after(() => b.end());
const cwd = join(b.home, 'code', 'orchard'); const main = join(b.folderOf(cwd), `${U(1)}.jsonl`);
b.agent(cwd, U(1), { agent: 'a3333333333333333', description: 'sort the seeds', running: true });
b.sparse(main, 300 * MB, b.asked() + b.said('claude-old-1'), '\n' + b.said('claude-new-2') + b.asked() + '{"type":"assistant","message":{"mod');
b.sparse(join(b.folderOf(cwd), U(1), 'subagents', 'agent-a3333333333333333.jsonl'), 300 * MB, b.asked(), '\n' + b.used('Bash', { command: 'ls' }));

test('HND-T14 §1 two files of 300 MB: under 24 MB read, the last model found, the size told, other work goes on', async () => {
  let turns = 0; let on = true; const spin = () => { if (on) { turns++; setImmediate(spin); } }; setImmediate(spin);
  const from = rchar(); const snap = await openSnapshot({ box: b.box, config: b.config, scan: b.scan }).take().finally(() => { on = false; }); const read = rchar() - from - 300 * MB; // 1 January 2027: grep reads the conversation once for its older crons (HND-T95 s2), in a process of its own; the kernel adds it here. This process still reads a small part only.
  const r = snap.sessions.find((x) => x.name === 'alder');
  assert.ok(read < 24 * MB, `${Math.round(read / MB)} MB read`); assert.ok(turns >= 10, `${turns} turns`);
  assert.equal(r.transcript.bytes, 300 * MB); assert.equal(r.model, 'claude-new-2'); assert.equal(r.agents.length, 1);
});

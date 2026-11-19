// Seam: scanActivity(dir, now) - reads Claude session logs (one folder per project, one .jsonl per session,
// subagents in <session>/subagents/) and answers: who is working where, on which branch, with how many tokens.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scanActivity } from '../src/activity.mjs';

const NOW = Date.parse('2026-11-18T12:00:00Z');
const at = (min) => new Date(NOW - min * 60_000).toISOString();
const turn = (id, model, inT, outT, min, extra = {}) => JSON.stringify({ type: 'assistant', timestamp: at(min), sessionId: extra.sessionId ?? 's1',
  cwd: extra.cwd ?? '/home/person/code/AC_ERP', gitBranch: extra.branch ?? 'feature/t-0001-x', isSidechain: Boolean(extra.side),
  message: { id, model, usage: { input_tokens: inT, output_tokens: outT, cache_read_input_tokens: 1000, cache_creation_input_tokens: 10 } } });
const user = (min) => JSON.stringify({ type: 'user', timestamp: at(min), sessionId: 's1', cwd: '/home/person/code/AC_ERP', gitBranch: 'feature/t-0001-x', message: { role: 'user', content: 'hi' } });

function logs() {
  const dir = mkdtempSync(join(tmpdir(), 'desk-act-'));
  const p = join(dir, '-home-person-code-AC-ERP'); mkdirSync(join(p, 's1', 'subagents'), { recursive: true });
  writeFileSync(join(p, 's1.jsonl'), [user(40), turn('m1', 'claude-opus-5-5', 100, 50, 39), turn('m1', 'claude-opus-5-5', 100, 50, 39), 'not json', turn('m2', 'claude-opus-5-5', 200, 70, 2)].join('\n') + '\n');
  writeFileSync(join(p, 's1', 'subagents', 'agent-a1.jsonl'), turn('m3', 'claude-sonnet-5-5', 30, 20, 1, { side: true }) + '\n');
  const q = join(dir, '-home-person-code-personal-my-llm'); mkdirSync(q);
  writeFileSync(join(q, 's2.jsonl'), turn('m9', 'claude-opus-5-5', 5, 5, 300, { sessionId: 's2', cwd: '/home/person/code/personal/my_llm', branch: 'main' }) + '\n');
  return dir;
}

test('tokens are summed per session and model, each reply counted once, broken lines skipped', () => {
  const a = scanActivity(logs(), { now: NOW });
  const s1 = a.sessions.find((s) => s.id === 's1');
  assert.deepEqual(s1.tokens['claude-opus-5-5'], { input: 300, output: 120, cacheRead: 2000, cacheWrite: 20 });
  assert.deepEqual(s1.tokens['claude-sonnet-5-5'], { input: 30, output: 20, cacheRead: 1000, cacheWrite: 10 });
  assert.deepEqual([s1.repo, s1.branch, s1.subagents], ['AC_ERP', 'feature/t-0001-x', 1]);
});

test('a session is running when it wrote in the last few minutes, and its subagents count as agents', () => {
  const a = scanActivity(logs(), { now: NOW, activeMinutes: 5 });
  assert.deepEqual(a.sessions.map((s) => [s.id, s.running]), [['s1', true], ['s2', false]]);
  assert.deepEqual(a.summary.agentsRunning, 2);
  assert.equal(a.summary.sessions, 2);
});

test('totals count fresh tokens (input, output, cache writes); cheap cache reads are shown apart', () => {
  const a = scanActivity(logs(), { now: NOW });
  assert.deepEqual(a.summary.byRepo, { AC_ERP: 440 + 60, my_llm: 20 });
  assert.equal(a.summary.cacheRead, 4000);
  assert.equal(a.summary.byModel['claude-sonnet-5-5'], 60);
});

test('a ticket gets the tokens of every session that worked on its branch', () => {
  const a = scanActivity(logs(), { now: NOW });
  assert.equal(a.byBranch['feature/t-0001-x'].total, 500);
  assert.equal(a.byBranch['feature/none'], undefined);
});

test('a board for one company sees only the sessions of its own repo folders', () => {
  const a = scanActivity(logs(), { now: NOW, repos: ['/home/person/code/personal'] });
  assert.deepEqual(a.sessions.map((s) => s.id), ['s2']);
  assert.deepEqual(a.summary.byRepo, { my_llm: 20 });
  assert.equal(scanActivity(logs(), { now: NOW, repos: ['/home/person/code/AG'] }).sessions.length, 0); // a prefix of a name is not its folder
});

test('a log that disappears while the folder is read is skipped, not a crash', () => {
  const dir = logs(); const p = join(dir, '-home-person-code-AC-ERP');
  symlinkSync(join(p, 'gone.jsonl.deleted'), join(p, 'gone.jsonl'));               // listed, but stat finds nothing
  symlinkSync(join(p, 'gone-sub.deleted'), join(p, 's1', 'subagents', 'agent-gone.jsonl'));
  symlinkSync(join(dir, 'gone-project.deleted'), join(dir, '-home-person-code-gone'));
  const a = scanActivity(dir, { now: NOW });
  assert.deepEqual(a.sessions.map((s) => s.id).sort(), ['s1', 's2']);
  assert.equal(a.sessions.find((s) => s.id === 's1').subagents, 1);
});

test('a plain file where a session folder would be is not read as one', () => {
  const dir = logs(); writeFileSync(join(dir, '-home-person-code-personal-my-llm', 's2'), 'not a folder');
  assert.deepEqual(scanActivity(dir, { now: NOW }).sessions.map((s) => s.id).sort(), ['s1', 's2']);
});

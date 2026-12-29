// DCI-T92 [sev:medium] Dev Desk T-0329: the one line that says how old the GitHub rows are, and why they may be old.
// Owner words (29 Dec, D4, verbatim): "If we can pull Git CI here, that will be much more easier for us to see things"
// s1 the words of each state (plan 4.5). s2 a reader hears a change; the line stands in the summary line. s3 a guest gets no line. s4 the raw error of gh is never in it.
// Mutant: `paused` is written as `read n min ago` -> s1 red.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { page, settle, until } from './ci-page-rig.mjs';
import { GITHUB, LIST } from './fixtures/ci-shape/shape.mjs';

const WANT = { ok: 'GitHub read 2 min ago', reading: 'GitHub: reading', slow: 'GitHub slowed: 1,640 calls left, read 4 min ago', low: 'GitHub paused: limit low, rows from 11:35, next read 12:30', spent: 'GitHub paused: 300 of 300 calls this hour, rows from 11:35, next read 12:30', failed: 'GitHub not read: timeout, rows from 11:35', off: 'GitHub off' };
const top = (s) => s.one('[data-ci="summary"]');
test('DCI-T92 s1 s2 the words', async () => { const was = process.env.TZ; process.env.TZ = 'UTC'; try { for (const [name, want] of Object.entries(WANT)) { const s = await page({ list: () => ({ ...LIST, github: GITHUB[name] }) }).list(); assert.ok(top(s).textContent.endsWith(want), `${name}: ${top(s).textContent}`); assert.equal(top(s).getAttribute('aria-live'), 'polite'); s.done(); } } finally { process.env.TZ = was; } });
test('DCI-T92 s1 the line follows the next answer', async () => { let name = 'ok'; const s = await page({ list: () => ({ ...LIST, github: GITHUB[name] }) }).list(); name = 'low'; await s.fire(10000); await until(() => /GitHub paused/.test(top(s).textContent)); assert.ok(s.rows().length > 5, 'the rows stay'); await settle(); s.done(); });
test('DCI-T92 s3 no line for a guest', async () => { for (const github of [undefined, null]) { const s = await page({ list: () => ({ ...LIST, github, load: null, threads: null, loadLimit: null, skipped: null, timings: null, runs: LIST.runs.filter((r) => r.origin === 'local') }) }).list(); assert.doesNotMatch(top(s).textContent, /GitHub/); s.done(); } });

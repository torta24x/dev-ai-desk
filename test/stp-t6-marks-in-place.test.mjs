// STP-T6 [sev:med] Dev Desk T-0245: the marks are in the desk, each with a fixed name.
// Owner words: none (a session finding).
// §1 each step name is in its file · §2 a name is fixed text: never a ticket, branch, path or text of a person
// §3 startLoopLag gets no scan any more, and no line says "scan running" · §4 on a running desk an answer has its mark
// §2 looks only at files that import stop-marks, and at the collector: other files have a step() or note() of their own.
// Re-pin 12-29 (T-0389): step('flow list') stands 3 times in flowapi.mjs, not 2: the third measures the read of the agent names (listNames(db), one row for each named agent, 9,000 in a big desk) that the kept list takes with the rows. Plan names-plan-r2.md section 5 asks for it inside a step so that a slow read shows in the line as its own slice (NAM-T4 s3 holds it under 100 ms). Without the mark that read would be the one unmeasured turn of the refresh. The earlier ask holds: every long step of the desk is marked in place.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startText } from './helpers/start-text.mjs'; // 2027-01-01 (T-0425): the start lies in server.mjs and in the modules
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SRC, deskWith } from './helpers/frz-fixture.mjs';

const text = (f) => readFileSync(join(SRC, f), 'utf8'), files = readdirSync(SRC, { recursive: true }).filter((f) => f.endsWith('.mjs'));
const PLACES = { 'flowapi.mjs': [['flow build', 2], ['flow list', 3]], 'branches.mjs': [['branches build', 1], ['branches view', 1], ['branches save', 1]],
  'server.mjs': [['auto-move', 1], ['send', 1], ['board text', 1], ['board tag', 1]], 'the start': [['ticket list', 1], ['chain flow', 1], ['after round', 1]] };

for (const [file, names] of Object.entries(PLACES)) test(`STP-T6 §1 ${file} has its marks`, () => {
  for (const [name, times] of names) assert.equal((file === 'the start' ? startText() : text(file)).split(`step('${name}', `).length - 1, times, `step('${name}', ...) in ${file}`);
});
test('STP-T6 §1 collector.mjs has its marks, and the server hands it the note', () => {
  const c = text('collector.mjs'); for (const part of ['note?.(`collect ${phaseName}`, ', "note('last part', ", "note('checkpoint', "]) assert.equal(c.split(part).length - 1, 1, part);
  assert.match(startText(), /collect\(\{[^\n]*\bnote\b[^\n]*\}\)/);
});
test('STP-T6 §2 each name is fixed text of small letters', () => {
  const users = files.filter((f) => /from '\.{1,2}\/(?:\.\.\/)?stop-marks\.mjs'/.test(text(f))).sort(); for (const f of ['branches.mjs', 'flowapi.mjs', 'loop-lag.mjs', 'server.mjs']) assert.ok(users.includes(f), `${f} imports the marks`);
  let calls = 0;
  for (const f of [...users, 'collector.mjs']) for (const [, name] of text(f).replace(/^\s*\/\/.*$/gm, '').matchAll(/(?<![\w$])(?:step|note)(?:\?\.)?\(\s*([^,)]*)/g)) {
    calls++; assert.ok(/^'[a-z][a-z -]{1,23}'$/.test(name) || (f === 'collector.mjs' && name === '`collect ${phaseName}`'), `${f}: the name ${name} is not fixed text`);
  }
  assert.ok(calls >= 15, `${calls} calls seen`);
});
test('STP-T6 §3 no scan in the line any more', () => {
  for (const f of files) assert.doesNotMatch(text(f), /scan running|scanRunning/, f); assert.match(text('server.mjs'), /startLoopLag\(\{ log: console\.error \}\)/);
});
test('STP-T6 §4 an answer of a running desk has its mark, and is the same with the marks off', async (t) => {
  let m; try { m = await import('../src/stop-marks.mjs'); } catch (e) { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; assert.fail('src/stop-marks.mjs is there'); }
  const tickets = Array.from({ length: 150 }, (_, i) => ({ name: `zz job number ${i} ${'word'.repeat(2000 + (i % 7))}${i * 7919}` })), desk = await deskWith({}, { tickets }); t.after(desk.close); t.after(m.marksOff);
  m.marksOff(); const off = await desk.get('/api/board'); assert.deepEqual(m.takeMarks(), []); m.marksOn(); const on = await desk.get('/api/board');
  assert.equal(off.status, 200); assert.equal(on.status, 200); assert.ok(off.text.length > 20_000, `${off.text.length} letters`); assert.equal(on.text, off.text); assert.equal(on.etag, off.etag); assert.ok(m.takeMarks().some(([name]) => name === 'board text'));
});

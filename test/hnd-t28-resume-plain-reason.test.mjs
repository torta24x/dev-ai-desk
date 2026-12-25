// HND-T28 (T-0247) [sev:high] The start of a session is refused with the reason that is true.
// Lead's words: "when the shell line is empty but the keys give a plain reason ... the owner would look for text that is not there"
// §1 an empty line and a plain reason of the keys = that reason, nothing typed · §2 text on the line stays start_unknown
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openResume } from '../src/handover-resume.mjs';
import { resumeBox, row, say, tell } from './fixtures/handover/resume-box.mjs';

const started = async (w, s, look) => { const keys = w.keys(), typed = []; const shell = keys.shell;
  keys.shell = (p) => ({ ...shell(p), look: async () => ({ front: 'bash', empty: true, mode: false, code: null, ...look }), type: async (l) => { typed.push(l); return { sent: true, code: null }; } });
  return { ...(await tell(() => openResume({ box: w.box, keys, config: w.config, say, sleep: w.box.sleep }).start(s).act())), typed }; };
for (const [code, more] of [['no_client', {}], ['pane_copy_mode', { mode: true }], ['pane_locked', {}]]) test(`HND-T28 §1 ${code} is said as it is`, async (t) => {
  const w = resumeBox(t), s = row(w.b, 'alder', 1), r = await started(w, s, { code, ...more }); assert.equal(r.code, code, r.text); assert.match(r.text, /alder/); assert.deepEqual(r.typed, []);
});
test('HND-T28 §2 text on the line: not known, whatever else is wrong', async (t) => {
  const w = resumeBox(t), s = row(w.b, 'alder', 1); for (const code of ['shell_not_empty', 'no_client']) { const r = await started(w, s, { empty: false, code }); assert.equal(r.code, 'start_unknown', r.text); assert.deepEqual(r.typed, []); }
});

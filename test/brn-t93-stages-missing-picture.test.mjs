// BRN-T93 [sev:med] Dev Desk T-0246 part A: a row of Stages names the picture that is missing, in the words of the circle, the card and the window (public/branch-lanes.js).
// Owner words: none. Point 4 of the ticket: the lead named this later change on 12-24 (T-0236).
// BRN-T93 s1 the result picture alone is missing. s2 the flowchart and the result picture, and the flowchart alone.
// BRN-T93 s3 PIN (green before T-0246): screenshots keep the count. s4 PIN: no `lack` from an older server keeps the count.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shotWords } from '../public/branch-dial.js';
import { lanesOf, SHAPES } from './brn-shapes.mjs';

const words = (n) => n?.textContent.replace(/[\s​]+/g, ' ').trim() ?? null; const logic = (...lack) => ({ need: 2, have: 2 - lack.length, state: lack.length ? 'missing' : 'ok', want: 'logic', lack });
// What the row says: the words beside the camera, their tooltip and the name for a reader.
async function lane(shots) { const row = { ...SHAPES().local, shots }; const box = await lanesOf([row], { groupBy: 'action', folded: new Set() }); const n = box.querySelector('.blshots'); return { text: words(n), tip: n?.title ?? null, label: box.querySelector('.blname').getAttribute('aria-label') }; }
async function says(shots, text) { const x = await lane(shots); assert.equal(x.text, text); assert.equal(x.tip, text[0].toUpperCase() + text.slice(1), 'the tooltip'); assert.ok(x.label.endsWith(`, ${text}`), `for a reader: ${x.label}`); }

test('BRN-T93 s1 only the result picture is missing', async () => { const s = logic('result'); assert.equal(shotWords(s), 'Screenshots missing: the result picture', 'the words of the other places'); await says(s, shotWords(s)); });
test('BRN-T93 s2 the flowchart and the result picture, and the flowchart alone', async () => { await says(logic('flowchart', 'result'), 'Screenshots missing: the flowchart and the result picture'); await says(logic('result', 'flowchart'), shotWords(logic('flowchart', 'result'))); await says(logic('flowchart'), 'Screenshots missing: the flowchart'); });
test('BRN-T93 s3 PIN screenshots: the count, as before', async () => { const s = (need, have) => ({ need, have, state: 'missing', want: 'screens', lack: ['screenshot'] }); await says(s(2, 1), '1 of 2 screenshots'); await says(s(3, 0), 'no screenshot yet'); assert.equal((await lane(logic())).text, null, 'nothing when it has all'); });
test('BRN-T93 s4 PIN an answer without lack: the count, as before', async () => { for (const s of [{ need: 2, have: 1, state: 'missing', want: 'logic' }, { need: 2, have: 1, state: 'missing', want: 'logic', lack: null }, { need: 2, have: 1, state: 'missing' }]) await says(s, '1 of 2 screenshots'); });

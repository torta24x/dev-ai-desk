// LVL-T4 [sev:mid] Dev Desk T-0330: the UML drawing of T-0241 ("Full diagram") says an arrow without a sentence in its source line, not as a fault on top (public/docs-flow.js).
// Owner words (2026-12-29, verbatim): "I think documentation needs an update ... Think it from a customer user perspective, it is very difficult."
// LVL-T4 s1 the skill of today: nothing on top, one button in the source line that opens the list. s2 a missing table still stands on top. s3 a skill that says every arrow has no such button.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { byId, data, text } from './doc-geo.mjs';
import { makeDocument } from './fake-dom.mjs';
import { flowModel as read } from './fixtures/docs/chain.mjs';
import { LIB, model, PAGE } from './lvl-lib.mjs';

function full(m, flow = 'advanced2') { const document = makeDocument(), host = document.createElement('div'); document.body.append(host); const calls = []; PAGE.drawFlow(host, LIB.layoutFlow(m, flow, { w: 1872 }), { document, model: m, flow, inForce: m.inForce, onLevel() {}, onSource() {}, onList: (x) => calls.push(x) }); return { document, host, calls, all: (id) => byId(host, id) }; }

test('LVL-T4 s1 an arrow without a sentence is one button in the source line, not a fault on top', async () => {
  const p = full(model()); assert.deepEqual(p.all('docs-flow-unread').map((n) => data(n, 'what')), []); const b = p.all('docs-unsaid'); assert.equal(b.length, 1); assert.equal(b[0].tagName, 'BUTTON'); assert.equal(text(b[0]), '1 arrow without a sentence'); assert.ok(p.all('docs-sources')[0].contains(b[0])); await p.document.fire(b[0], 'click'); assert.deepEqual(p.calls, ['unsaid']);
  const m = model(); m.unread.push({ what: 'said', guard: 'red', key: 'skill', why: 'line not found' }); assert.equal(text(full(m).all('docs-unsaid')[0]), '2 arrows without a sentence');
});
test('LVL-T4 s2 what else could not be read still stands on top', () => { const p = full(model({ table: false })); assert.deepEqual(p.all('docs-flow-unread').map((n) => data(n, 'what')), ['models']); const m = model(); m.unread.push({ what: 'order', key: 'guard', why: 'no rules' }); assert.deepEqual(full(m).all('docs-flow-unread').map((n) => data(n, 'what')), ['order']); });
test('LVL-T4 s3 a skill that says every arrow has no such button; the drawing is the same', () => { const p = full(read()); assert.equal(p.all('docs-unsaid').length, 0); assert.equal(p.all('docs-step').length, 11); assert.ok(p.all('docs-lane').length >= 3); });

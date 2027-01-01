// INS-T5 [sev:medium] Dev Desk T-0425: one install text, and the copy button of the Docs page gives exactly that text.
// Owner words (2027-01-01, verbatim): "I want a prompt that can be given to any LLM ... For anyone to just copy that, paste it into their LLM chat session"
// INS-T5 s1 docs.js asks the route and holds no copy of the text. s2 the button: its place, its words, what lands in the clipboard, "Copied" for 2 s.
// INS-T5 s3 a text that does not come, or a clipboard that refuses: the button says so and can be pressed again.
// The bytes of the route and the button of the Connectors page are D1's part (CON-T2 and the page walk of T1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { docsWorld } from './fixtures/docs/page.mjs';

const ROOT = join(import.meta.dirname, '..'), read = (f) => readFileSync(join(ROOT, f), 'utf8');
const M = await import('../public/docs.js'); const ROUTE = '/api/connectors/prompt', PROMPT = read('INSTALL-PROMPT.md');
// The page with an api that also knows the route of the prompt.
async function page(t, answer, more = {}) {
  const asked = []; const load = { mountDocs: (o) => M.mountDocs({ ...o, api: async (method, path, body) => { if (path !== ROUTE) return o.api(method, path, body); asked.push(method); return answer(); } }) };
  const w = await docsWorld(t, load, more); await w.open(null); return { w, asked, button: () => w.seen('docs-copy-install')[0] ?? null };
}

test('INS-T5 s1 docs.js asks the route and holds no copy of the text', () => {
  const src = read('public/docs.js'); assert.ok(src.includes(`'${ROUTE}'`), 'it asks the route'); assert.match(src, /docs-copy-install/);
  for (const l of PROMPT.split('\n').map((x) => x.trim()).filter((x) => x.length > 24)) assert.ok(!src.includes(l), `a line of the prompt in docs.js: ${l.slice(0, 60)}`);
  for (const word of ['INSTALL-PROMPT', 'git clone', 'install.mjs', 'passcode.mjs']) assert.ok(!src.includes(word), word);
});

test('INS-T5 s2 the button at the right end copies the file byte for byte and says Copied for 2 s', async (t) => {
  const { w, asked, button } = await page(t, () => ({ text: PROMPT })); const b = button(); assert.ok(b, 'there when Docs opens'); assert.equal(b.textContent, 'Copy install prompt'); assert.equal(b.tagName, 'BUTTON');
  const bar = b.parentNode; assert.equal(bar.children[bar.children.length - 1], b, 'the last one of the head row'); assert.deepEqual(asked, [], 'asked only when pressed');
  assert.equal(b.style.getPropertyValue('margin-left'), '0', 'beside the button of the diagram, which takes the free space');
  await w.press(b); assert.deepEqual(asked, ['GET']); assert.deepEqual(w.copied, [PROMPT]); assert.equal(b.textContent, 'Copied'); assert.match(w.one('docs-live').textContent, /copied/i);
  await w.tick(1900); assert.equal(b.textContent, 'Copied'); await w.tick(200); assert.equal(b.textContent, 'Copy install prompt');
  await w.press(w.one('docs-seg-map')); assert.ok(button(), 'on the map too'); assert.equal(b.style.getPropertyValue('margin-left'), 'auto', 'alone at the right end');
});

test('INS-T5 s3 what fails is said, and the next press works', async (t) => {
  let bad = true; const { w, button } = await page(t, () => { if (bad) throw Object.assign(new Error('not_found'), { status: 404 }); return { text: PROMPT }; }); const b = button();
  await w.press(b); assert.equal(b.textContent, 'Not copied'); assert.deepEqual(w.copied, []); bad = false; await w.tick(2100); assert.equal(b.textContent, 'Copy install prompt');
  w.state.clipboard = false; await w.press(b); assert.equal(b.textContent, 'Not copied'); await w.tick(2100); w.state.clipboard = true;
  await w.press(b); assert.deepEqual(w.copied, [PROMPT]);
});

test('INS-T5 s3 an answer with no text is not a copy', async (t) => {
  for (const [name, body] of [['no key', {}], ['empty', { text: '' }], ['a number', { text: 7 }]]) await t.test(name, async (s) => { const { w, button } = await page(s, () => body); await w.press(button()); assert.equal(button().textContent, 'Not copied'); assert.deepEqual(w.copied, []); });
});

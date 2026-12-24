// TST-T2 [sev:high] Dev Desk: a node of the fake page (fake-dom.mjs) prints in a few lines, so a red test ends at once.
// A failing assert.equal on a node printed the whole linked tree: tens of GB, and QServer stood still for 19 minutes (2026-12-23).
// §1 a failing equal and a failing deepEqual on a tree of 3000 nodes: under 1 s, under 20 KB · §2 two nodes are never equal, one is equal to itself · §3 no link is in the keys of a node or of the page
// §1 runs in a process of its own with little memory and a hard end, so that a red here cannot run away either.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import loose from 'node:assert';
import { spawnSync } from 'node:child_process';
import { makeDocument } from './fake-dom.mjs';

const CHILD = `
import strict from 'node:assert/strict'; import loose from 'node:assert'; import { makeDocument } from ${JSON.stringify(new URL('./fake-dom.mjs', import.meta.url).href)};
const doc = makeDocument(); let made = 0; let row = [doc.body]; while (made < 3000) { const next = []; for (const p of row) for (let i = 0; i < 6 && made < 3000; i++) { const n = doc.createElement(i % 2 ? 'div' : 'button'); n.className = 'a b'; n.dataset.i = String(made++); n.textContent = 'x'; n.addEventListener('click', () => p); p.append(n); next.push(n); } row = next; }
const [a, b] = doc.body.querySelectorAll('div'); const out = [];
for (const f of [() => strict.equal(a, null), () => strict.deepEqual(a, b), () => loose.deepEqual(a, b), () => strict.equal(doc.body, a), () => strict.equal(doc, null)]) { const from = performance.now(); let size = null; try { f(); } catch (e) { size = String(e.message).length; } out.push([size, Math.round(performance.now() - from)]); }
console.log(JSON.stringify(out));`;
test('TST-T2 §1 a failing comparison of nodes ends in under 1 s with a short message', () => {
  const r = spawnSync(process.execPath, ['--max-old-space-size=512', '--input-type=module', '-e', CHILD], { timeout: 20_000, killSignal: 'SIGKILL', encoding: 'utf8', env: { ...process.env, NODE_OPTIONS: '' } });
  assert.ok(r.status === 0, `the child ended with ${r.signal ?? r.status}`); const out = JSON.parse(r.stdout); assert.equal(out.length, 5); for (const [i, [size, ms]] of out.entries()) { assert.ok(size > 0, `${i}: it did not throw`); assert.ok(size < 20_000, `${i}: a message of ${size}`); assert.ok(ms < 1000, `${i}: ${ms} ms`); }
});
test('TST-T2 §2 two nodes or two pages are never equal, also when they look the same; each is equal to itself', () => {
  const doc = makeDocument(); const [a, b] = [doc.createElement('p'), doc.createElement('p')]; for (const how of [assert, loose]) { how.deepEqual(a, a); how.notDeepEqual(a, b); how.deepEqual(doc, doc); how.notDeepEqual(doc, makeDocument()); }
});
test('TST-T2 §3 the keys of a node and of the page hold no node and no function', () => {
  const doc = makeDocument(); const p = doc.createElement('p'); doc.body.append(p); p.append(doc.createElementNS('http://www.w3.org/2000/svg', 'svg')); p.addEventListener('click', () => {}); p.focus(); p.remove(); doc.body.append(p);
  for (const n of [doc, p, doc.body, p.children[0]]) for (const k of Object.keys(n)) assert.ok(typeof n[k] !== 'function' && !(n[k] && typeof n[k] === 'object' && k !== 'dataset'), k); assert.ok(p.parentNode === doc.body && p.ownerDocument === doc && doc.activeElement === p);
});

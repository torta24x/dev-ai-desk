// BRN-T13 [sev:high] Dev Desk T-0208 round 3: zoom and pan of the dial (public/branch-zoom.js, branch-zoom.css, its wiring in branches.js).
// Owner words (2026-12-22 11:00, verbatim): "update the branch UI / 1. make the branch name horizontal / 2. Make the circle larger / 3. make graph zoom ina dn out and pan"
// BRN-T13 s1 first view: the whole drawing, but never under 92% (names of 12 px stay 11 px, addendum 8 point 10); then main in the middle.
// BRN-T13 s2 wheel and pinch zoom at the pointer.
// BRN-T13 s3 the buttons +, - and Fit; the percent; a click on it is 100%.
// BRN-T13 s4 the keys + - 0.
// BRN-T13 s5 limits: 4 at most; 0.3 at least, or fit when that is smaller.
// BRN-T13 s6 a drag pans; under 4 px it stays a click.
// BRN-T13 s7 the same key keeps zoom and middle, also in another space; another key starts again.
// BRN-T13 s8 reveal brings a name into view and moves nothing that is in view.
// BRN-T13 s9 destroy leaves nothing behind. s10 reduced motion and the files.
// BRN-T13 s11 on the page: refresh, tag, window, focus, click after a drag.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeDocument } from './fake-dom.mjs';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'); const text = (f) => { try { return readFileSync(join(ROOT, f), 'utf8'); } catch { return ''; } };
let Z = null; let P = null; let missing = ''; try { Z = await import('../public/branch-zoom.js'); P = await import('../public/branches.js'); } catch (e) { missing = e.message; }
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a}, wanted ${b}`);
const num = '(-?[\\d.]+(?:e-?\\d+)?)';

// Where a point of the drawing is on the screen, read from the transform that is really set on the drawing.
function transformOf(box, stop) {
  let k = 1; let x = 0; let y = 0;
  for (let n = box; n && n !== stop.parentNode; n = n.parentNode) {
    const s = n.style?.transform || n.style?.getPropertyValue?.('transform') || ''; if (!s) continue;
    const m = new RegExp(`matrix\\(${num}, *0, *0, *${num}, *${num}, *${num}\\)`).exec(s); const t = m ? [null, m[3], m[4]] : new RegExp(`translate(?:3d)?\\(\\s*${num}(?:px)?\\s*,\\s*${num}`).exec(s); const z = m ? [null, m[1]] : new RegExp(`scale\\(\\s*${num}`).exec(s);
    const kk = z ? Number(z[1]) : 1; const [tx, ty] = t ? [Number(t[1]), Number(t[2])] : [0, 0]; x = tx + kk * x; y = ty + kk * y; k *= kk;
  }
  return { k, x, y };
}
const L = 40; const T = 120; // where the view stands in the window
function rig(t, { w = 1000, h = 600 } = {}) {
  assert.ok(Z, `public/branch-zoom.js loads: ${missing}`); const document = makeDocument(); const before = globalThis.document; globalThis.document = document; t.after(() => { globalThis.document = before; });
  const heard = []; const win = { addEventListener: (type, fn) => heard.push({ type, fn }), removeEventListener: (type, fn) => { const i = heard.findIndex((x) => x.type === type && x.fn === fn); if (i >= 0) heard.splice(i, 1); }, setTimeout, clearTimeout, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) };
  const g = { document, win, heard, w, h, moves: [], clicks: [] }; const view = g.view = document.createElement('div'); g.held = []; g.passive = []; view.setPointerCapture = (id) => g.held.push(id); const listen = view.addEventListener; view.addEventListener = (type, fn, opt) => { g.passive.push([type, opt?.passive]); listen(type, fn, opt); }; view.releasePointerCapture = () => {}; view.hasPointerCapture = () => false; document.body.append(view);
  view.getBoundingClientRect = () => ({ left: L, top: T, x: L, y: T, right: L + g.w, bottom: T + g.h, width: g.w, height: g.h }); Object.defineProperties(view, { clientWidth: { get: () => g.w }, clientHeight: { get: () => g.h }, offsetWidth: { get: () => g.w }, offsetHeight: { get: () => g.h } });
  g.z = Z.attachZoom(view, { document, win, onMove: (why) => g.moves.push(why) }); view.addEventListener('click', (ev) => { g.clicks.push(ev.target); });
  g.box = ({ w: bw = 1000, h: bh = 600, r = 250, fs = 12 } = {}) => { const b = document.createElement('div'); b.className = 'brdial'; b.style.setProperty('width', `${bw}px`); b.style.setProperty('height', `${bh}px`); Object.assign(b.dataset, { cx: String(bw / 2), cy: String(bh / 2), r: String(r), fs: String(fs) }); b.size = [bw, bh]; b.getBoundingClientRect = () => { const m = transformOf(b, view); return { left: L + m.x, top: T + m.y, x: L + m.x, y: T + m.y, right: L + m.x + bw * m.k, bottom: T + m.y + bh * m.k, width: bw * m.k, height: bh * m.k }; }; Object.defineProperties(b, { offsetWidth: { value: bw }, offsetHeight: { value: bh } }); return b; };
  g.place = (b, key = 'all') => { g.now = b; if (!view.contains(b)) view.append(b); g.z.place(b, { key }); if (!view.contains(b)) view.append(b); return b; };
  g.t = () => transformOf(g.now, view); g.at = (x, y) => { const m = g.t(); return [m.x + m.k * x, m.y + m.k * y]; }; g.under = (x, y) => { const m = g.t(); return [(x - m.x) / m.k, (y - m.y) / m.k]; }; // both in px of the view
  g.main = () => g.at(Number(g.now.dataset.cx), Number(g.now.dataset.cy)); g.fire = async (n, type, init = {}) => { const ev = await document.fire(n, type, { button: 0, buttons: 1, pointerId: 1, pointerType: 'mouse', isPrimary: true, deltaMode: 0, deltaX: 0, deltaY: 0, ...init }); if (!['click', 'wheel', 'keydown'].includes(type)) for (const x of heard.filter((q) => q.type === type)) x.fn(ev); return ev; };
  g.wheel = (x, y, deltaY, more = {}) => g.fire(view, 'wheel', { clientX: L + x, clientY: T + y, deltaY, ...more });
  g.drag = async (n, [x, y], [dx, dy], more = {}) => { await g.fire(n, 'pointerdown', { clientX: x, clientY: y, ...more }); for (const s of [0.3, 0.7, 1]) await g.fire(n, 'pointermove', { clientX: x + dx * s, clientY: y + dy * s, ...more }); const up = g.fire(n, 'pointerup', { clientX: x + dx, clientY: y + dy, buttons: 0, ...more }); /* a browser sends the click in the same task */ const click = g.fire(n, 'click', { clientX: x + dx, clientY: y + dy, buttons: 0 }); await up; return click; };
  g.button = (re) => [...g.z.controls.querySelectorAll('button')].find((b) => re.test(b.textContent.trim())); return g;
}

test('BRN-T13 s1 the first view shows the whole drawing with its middle in the middle', (t) => {
  const g = rig(t); for (const [w, h] of [[1000, 600], [1080, 640], [900, 640]]) { const b = g.box({ w, h }); g.place(b, `${w}`); const [x0, y0] = g.at(0, 0); const [x1, y1] = g.at(w, h); assert.ok(x0 >= -1 && y0 >= -1 && x1 <= 1001 && y1 <= 601, `${w}x${h}: ${[x0, y0, x1, y1]}`); near(g.main()[0], 500, 1, 'main'); near(g.main()[1], 300, 1, 'main'); near(g.z.scale(), g.t().k, 0.001, 'scale() says what is drawn'); }
});
test('BRN-T13 s1 a drawing that is far larger is not made unreadable: it is never under 92%, main stands in the middle', (t) => {
  const g = rig(t); for (const fs of [12, 11]) { g.place(g.box({ w: 5000, h: 5000, r: 2200, fs }), `f${fs}`); near(g.t().k, 0.92, 0.001, `names of ${fs} px`); near(g.main()[0], 500, 1, 'main'); near(g.main()[1], 300, 1, 'main'); }
});
test('BRN-T13 s2 the wheel zooms in and out and what is under the pointer stays under it; the page does not scroll', async (t) => {
  const g = rig(t); g.place(g.box()); for (const [x, y, d] of [[200, 150, -120], [700, 480, -120], [700, 480, 120], [20, 20, -300], [500, 300, 60]]) { const k = g.z.scale(); const p = g.under(x, y); const ev = await g.wheel(x, y, d); assert.ok(d < 0 ? g.z.scale() > k : g.z.scale() < k, `${d}: ${k} to ${g.z.scale()}`); const [ax, ay] = g.at(...p); near(ax, x, 0.6, 'x under the pointer'); near(ay, y, 0.6, 'y under the pointer'); assert.equal(ev.defaultPrevented, true); }
  const k = g.z.scale(); const p = g.under(300, 300); await g.wheel(300, 300, -8, { ctrlKey: true }); assert.ok(g.z.scale() > k, 'a pinch on a touchpad is a wheel with ctrl'); near(g.at(...p)[0], 300, 0.6, 'pinch'); assert.deepEqual(g.passive.filter(([type]) => type === 'wheel'), [['wheel', false]], 'not passive, or the browser zooms the page'); assert.ok(g.moves.length > 0, 'the page is told');
});
test('BRN-T13 s2 by(factor, x, y) is the same for the page: around a point, or around the middle', (t) => {
  const g = rig(t); g.place(g.box()); const k = g.z.scale(); const mid = g.under(500, 300); g.z.by(2); near(g.z.scale(), 2 * k, 0.01, 'twice'); near(g.at(...mid)[0], 500, 0.6, 'the middle stays'); near(g.at(...mid)[1], 300, 0.6, 'the middle stays');
});
test('BRN-T13 s3 the buttons +, - and Fit, and a percent that gives 100% on a click; all have a name', async (t) => {
  const g = rig(t); g.place(g.box({ w: 1080, h: 640 })); const fit = g.t(); const says = () => g.button(/%$/).textContent.trim(); const b = (re) => { const x = g.button(re); assert.ok(x, `${re} is there`); return x; }; assert.equal(says(), `${Math.round(fit.k * 100)}%`);
  const mid = g.under(500, 300); await b(/^\+$/).click(); const one = g.z.scale(); assert.ok(one > fit.k * 1.05); near(g.at(...mid)[0], 500, 0.6, 'around the middle'); assert.equal(says(), `${Math.round(one * 100)}%`); await b(/^[-−]$/).click(); near(g.z.scale(), fit.k, 0.01, 'back'); await b(/^\+$/).click(); await b(/%$/).click(); near(g.z.scale(), 1, 0.001, '100%'); assert.equal(says(), '100%');
  await g.drag(g.view, [300, 300], [150, 90]); await b(/^fit$/i).click(); const back = g.t(); for (const k of ['k', 'x', 'y']) near(back[k], fit[k], 0.6, `fit ${k}`); for (const x of g.z.controls.querySelectorAll('button')) { assert.equal(x.getAttribute('type'), 'button'); assert.ok((x.getAttribute('aria-label') || x.title || x.textContent).trim().length > 1, `"${x.textContent}" has a name for a reader`); }
});
test('BRN-T13 s4 the keys + = - 0 on the dial; with Ctrl they stay the browser\'s own', async (t) => {
  const g = rig(t); g.place(g.box()); const k = g.z.scale(); const press = (key, more = {}) => g.fire(g.view, 'keydown', { key, ...more }); await press('+'); const up = g.z.scale(); assert.ok(up > k); await press('-'); near(g.z.scale(), k, 0.01, '-'); await press('+'); await press('+'); await press('0'); near(g.z.scale(), k, 0.001, '0 is fit'); await press('='); assert.ok(g.z.scale() > k, '= is + without Shift'); await press('0'); for (const mod of ['ctrlKey', 'metaKey', 'altKey']) for (const key of ['+', '=', '-', '0']) { const ev = await press(key, { [mod]: true }); assert.equal(ev.defaultPrevented, false, `${mod} ${key}`); near(g.z.scale(), k, 0.001, `${mod} ${key}`); } const out = g.document.createElement('input'); g.document.body.append(out); const ev = await g.fire(out, 'keydown', { key: '-' }); assert.equal(ev.defaultPrevented, false, 'typing elsewhere'); near(g.z.scale(), k, 0.001, 'typing elsewhere'); await press('a'); near(g.z.scale(), k, 0.001, 'other keys do nothing');
});
test('BRN-T13 s5 never over 4; never under 0.3, or under fit when that is smaller', async (t) => {
  const g = rig(t); g.place(g.box()); for (let i = 0; i < 60; i++) await g.wheel(400, 300, -300); near(g.z.scale(), 4, 0.001, 'most'); const p = g.t(); await g.wheel(10, 10, -300); assert.deepEqual(g.t(), p, 'at the end nothing slips'); for (let i = 0; i < 90; i++) await g.wheel(400, 300, 300); near(g.z.scale(), 0.3, 0.001, 'least');
  g.place(g.box({ w: 6000, h: 6000, r: 2800 }), 'huge'); for (let i = 0; i < 90; i++) await g.wheel(400, 300, 300); near(g.z.scale(), 0.1, 0.01, 'the whole of a huge drawing can be seen'); const out = g.t(); assert.ok(Number.isFinite(out.x + out.y + out.k)); for (const f of [0, -1, NaN, Infinity]) g.z.by(f, 10, 10); assert.ok(Number.isFinite(g.t().k) && g.t().k > 0, 'a strange factor breaks nothing');
});
test('BRN-T13 s6 a drag moves the drawing with the hand, on empty ground, on a spoke and on a name; the click after it goes nowhere', async (t) => {
  const g = rig(t); const b = g.box({ w: 3000, h: 2000 }); const name = g.document.createElement('button'); name.dataset.row = 'a'; b.append(name); g.place(b); for (const n of [g.view, b, name]) { const a = g.t(); const seen = g.clicks.length; await g.drag(n, [500, 400], [60, -35]); const z = g.t(); near(z.x - a.x, 60, 0.6, 'x'); near(z.y - a.y, -35, 0.6, 'y'); near(z.k, a.k, 1e-9, 'the zoom stays'); assert.equal(g.clicks.length, seen, 'no click'); }
  await g.fire(name, 'click'); assert.equal(g.clicks.length, 1, 'the next click is a click again');
});
test('BRN-T13 s6 a press that moves under 4 px is a click and moves nothing; only the main button drags', async (t) => {
  const g = rig(t); const b = g.box({ w: 3000, h: 2000 }); g.place(b); const a = g.t(); await g.drag(b, [500, 400], [2, 2]); assert.deepEqual(g.t(), a); assert.equal(g.clicks.length, 1); assert.deepEqual(g.held, [], 'the pointer is not taken for a click'); await g.fire(b, 'pointerdown', { button: 2, buttons: 2, clientX: 500, clientY: 400 }); await g.fire(b, 'pointermove', { buttons: 2, clientX: 600, clientY: 500 }); await g.fire(b, 'pointerup', { button: 2, buttons: 0, clientX: 600, clientY: 500 }); assert.deepEqual(g.t(), a, 'the right button');
  await g.fire(b, 'pointerdown', { clientX: 500, clientY: 400 }); await g.fire(b, 'pointermove', { clientX: 540, clientY: 400 }); await g.fire(b, 'pointercancel', { buttons: 0 }); const c = g.t(); await g.fire(b, 'pointermove', { buttons: 0, clientX: 900, clientY: 400 }); assert.deepEqual(g.t(), c, 'after a cancel the hand is off');
});
test('BRN-T13 s6 the drawing cannot be lost: after any drag a part of it is still in view', async (t) => {
  const g = rig(t); const b = g.box(); g.place(b); for (const d of [[9000, 0], [-18000, 0], [0, 9000], [0, -18000]]) { await g.drag(b, [500, 400], d); const [x0, y0] = g.at(0, 0); const [x1, y1] = g.at(...b.size); assert.ok(x1 > 0 && x0 < g.w && y1 > 0 && y0 < g.h, `${d}: ${[x0, y0, x1, y1].map(Math.round)}`); }
});
test('BRN-T13 s7 a new drawing with the same key keeps the zoom and the place; another key starts with its first view', async (t) => {
  const g = rig(t); g.place(g.box({ w: 2000, h: 1500 })); await g.wheel(300, 200, -240); await g.drag(g.view, [500, 400], [80, 40]); const a = g.t(); const main = g.main(); g.place(g.box({ w: 2000, h: 1500 })); for (const k of ['k', 'x', 'y']) near(g.t()[k], a[k], 0.6, `the same ${k}`);
  g.place(g.box({ w: 2600, h: 1900 })); near(g.t().k, a.k, 1e-6, 'the zoom'); near(g.main()[0], main[0], 1, 'main stays where it was'); near(g.main()[1], main[1], 1, 'main stays where it was'); g.place(g.box(), 'beta'); near(g.main()[0], 500, 1, 'middle'); near(g.t().k, 1, 0.15, 'first view');
});
test('BRN-T13 s7 another space (a window opens, the browser is resized) keeps the zoom and the point in the middle', async (t) => {
  const g = rig(t); g.place(g.box({ w: 2000, h: 1500 })); await g.wheel(300, 200, -240); await g.drag(g.view, [500, 400], [80, 40]); const k = g.t().k; const mid = g.under(500, 300); g.w = 700; g.h = 500; g.place(g.box({ w: 2000, h: 1500 })); near(g.t().k, k, 1e-6, 'the zoom'); const now = g.under(350, 250); near(now[0], mid[0], 1, 'x in the middle'); near(now[1], mid[1], 1, 'y in the middle');
});
test('BRN-T13 s7 reset() is the first view again', async (t) => { const g = rig(t); g.place(g.box({ w: 1080, h: 640 })); const a = g.t(); await g.wheel(100, 100, -500); await g.drag(g.view, [500, 400], [80, 40]); g.z.reset(); for (const k of ['k', 'x', 'y']) near(g.t()[k], a[k], 0.6, k); });
test('BRN-T13 s8 reveal brings a name fully into view and keeps the zoom; one that is in view moves nothing', (t) => {
  const g = rig(t); const b = g.box({ w: 4000, h: 3000 }); const name = (x, y) => { const n = g.document.createElement('button'); n.getBoundingClientRect = () => { const [ax, ay] = g.at(x, y); const { k } = g.t(); return { left: L + ax, top: T + ay, right: L + ax + 160 * k, bottom: T + ay + 18 * k, width: 160 * k, height: 18 * k, x: L + ax, y: T + ay }; }; b.append(n); return n; }; const list = [name(20, 20), name(3800, 60), name(3700, 2950), name(30, 2900)]; const inside = name(2000, 1500); g.place(b);
  const a = g.t(); g.z.reveal(inside); assert.deepEqual(g.t(), a); for (const n of list) { g.z.reveal(n); const r = n.getBoundingClientRect(); assert.ok(r.left >= L - 0.5 && r.right <= L + g.w + 0.5 && r.top >= T - 0.5 && r.bottom <= T + g.h + 0.5, JSON.stringify(r)); near(g.t().k, a.k, 1e-9, 'the zoom'); } g.z.reveal(null); g.z.reveal(undefined);
});
test('BRN-T13 s9 destroy takes every listener away, twice is once, and nothing throws after it or before a drawing', async (t) => {
  const bare = rig(t); bare.z.reset(); bare.z.by(2); await bare.wheel(10, 10, -100); bare.z.destroy(); const g = rig(t); const plain = g.document.createElement('div'); const own = plain.listeners.length; g.place(g.box()); const a = g.t(); g.z.destroy(); g.z.destroy(); const left = [...g.view.listeners.filter((l) => l.type !== 'click'), ...g.document.listeners, ...g.heard]; assert.deepEqual(left.map((l) => l.type), [], 'listeners left'); assert.equal(own, 0); await g.wheel(200, 100, -200); await g.drag(g.view, [500, 400], [90, 0]); assert.ok(Math.abs(g.t().k - a.k) < 1e-9); assert.equal(g.clicks.length, 1, 'a click passes');
});
test('BRN-T13 s10 the files: one place for motion that reduced motion stops, colours from the theme, no scroll box, served', async (t) => {
  const js = text('public/branch-zoom.js'); const css = text('public/branch-zoom.css').replace(/\/\*[\s\S]*?\*\//g, ''); assert.ok(js && css, 'both files are there'); assert.doesNotMatch(js, /innerHTML|insertAdjacentHTML|outerHTML|document\.write|\beval\(|localStorage|setInterval/); assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b(?![\w-])|rgba?\(|hsla?\(|prefers-color-scheme/i);
  if (/transition|animation/.test(css)) assert.match(css, /prefers-reduced-motion:\s*(reduce|no-preference)/); if (/scrollTo|scrollBy|behavior:\s*'smooth'|requestAnimationFrame/.test(js)) assert.match(js, /prefers-reduced-motion/); const all = css + text('public/branches.css'); assert.match(all, /overflow:\s*clip/, 'nothing in it scrolls'); assert.match(all, /touch-action:\s*none/, 'a pinch is ours'); assert.match(text('public/index.html') + text('public/branches.css'), /branch-zoom\.css/);
  const server = createDeskServer(openStore(':memory:', { users: ['owner1'], owners: ['owner1'], agents: [], maxBuilding: 8, similarAt: 0.5, models: {} })); await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); }); for (const [f, type] of [['/branch-zoom.js', 'text/javascript'], ['/branch-zoom.css', 'text/css']]) { const res = await fetch(`http://127.0.0.1:${server.address().port}${f}`, { headers: { 'x-desk-user': 'owner1' } }); assert.equal(res.status, 200, f); assert.ok(res.headers.get('content-type').startsWith(type), f); }
});

// ---- on the page ----
const H = 3600_000; const NOW = 1_900_000_000_000; const settle = () => new Promise((r) => setTimeout(r, 10)); const ok = { ok: true, at: NOW, why: null };
const STAGES = [['local', 'Local'], ['proof', 'Local CI'], ['pushed', 'Pushed'], ['pr', 'PR'], ['ci', 'GitHub CI'], ['review', 'Review'], ['dev', 'dev'], ['deployed', 'Deployed'], ['main', 'main']].map(([id, label]) => ({ id, label }));
const row = (n, more = {}) => ({ id: n.toString(16).padStart(16, '0'), branch: `work/made-up-${n}`, kind: ['feature', 'fix', 'ci'][n % 3], machines: ['qserver'], tip: 'a'.repeat(40), tipAt: NOW - H, by: 'Test Person', subject: 's', title: `title ${n}`, ticket: null, features: [], shots: null, ahead: 1, worktree: 'none', pr: null, state: 'open', at: 'local', movedAt: NOW - n, stuck: null, cells: Object.fromEntries(STAGES.map((s, i) => [s.id, { s: i ? 'none' : 'x', word: i ? 'none' : 'at it', tone: i ? 'none' : 'good', at: i ? null : NOW - H, note: 'n' }])), ...more });
const project = (name, hue, rows) => ({ name, hue, collapsed: false, private: true, na: [], read: { git: ok, remote: ok, gh: ok, base: { ref: 'gh/dev', sha: '1f', fetchedAt: null, behindRemote: false }, deploy: { ...ok, sha: null, source: null } }, counts: { total: rows.length, local: rows.length, githubOnly: 0, skipped: 0, shown: rows.length, red: 0, stuck: 0, open: rows.length, quiet: 0, closed: 0, merged: 0, hidden: { merged: 0, old: 0, nocommits: 0 } }, rows });
const VIEW = () => ({ enabled: true, now: NOW, refreshMs: 60000, stuckMs: 2 * H, windowDays: 7, reading: false, shots: true, stages: STAGES, machines: [], repos: [project('alpha', 0, Array.from({ length: 9 }, (_, i) => row(i + 1))), project('beta', 1, Array.from({ length: 4 }, (_, i) => row(i + 101)))] });
async function mounted(t) {
  assert.ok(P && Z, `the page files load: ${missing}`); const document = makeDocument(); const before = globalThis.document; globalThis.document = document; t.after(() => { globalThis.document = before; }); const g = { document, view: VIEW(), timers: [], heard: [], kept: {}, w: 1500, h: 900 }; const add = (tag) => { const n = document.createElement(tag); document.body.append(n); return n; }; const root = g.root = add('main'); const tab = add('button'); const count = add('span');
  const win = { setTimeout: (fn, ms) => { const x = { fn, ms, live: true }; g.timers.push(x); return x; }, clearTimeout: (x) => { if (x) x.live = false; }, addEventListener: (type, fn) => g.heard.push({ type, fn }), removeEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) }; const make = document.createElement; document.createElement = (x) => { const n = make(x); n.setPointerCapture = () => {}; n.releasePointerCapture = () => {}; const plain = n.getBoundingClientRect;
    n.getBoundingClientRect = () => { const dial = n.classList.contains('brdial'); if (!dial && !n.dataset.row) return plain(); const px = (k) => parseFloat(n.style.getPropertyValue(k)); const { k, x, y } = g.t(); const [l, w, h] = dial ? [0, px('width'), px('height')] : ['left' in n.dataset ? px('left') - 100 : px('left'), 100, 18]; const top = dial ? 0 : px('top') - 9; return { left: x + k * l, top: y + k * top, x: x + k * l, y: y + k * top, right: x + k * (l + w), bottom: y + k * (top + h), width: k * w, height: k * h }; }; return n; };
  g.page = P.mountBranches({ document, root, tab, count, win, watching: () => true, storage: { getItem: (k) => g.kept[k] ?? null, setItem: (k, v) => { g.kept[k] = v; } }, openTicket() {}, api: async () => structuredClone(g.view), shot: async () => new Response('{}', { status: 404 }) });
  g.port = root.querySelectorAll('[data-testid]').find((x) => x.dataset.testid === 'scrollport'); g.port.getBoundingClientRect = () => ({ left: 0, top: 0, x: 0, y: 0, right: g.w, bottom: g.h, width: g.w, height: g.h }); Object.defineProperties(g.port, { clientWidth: { get: () => g.w }, clientHeight: { get: () => g.h } });
  g.t = () => transformOf(root.querySelector('.brdial'), g.port); g.fire = async (n, type, init = {}) => { const ev = await document.fire(n, type, { button: 0, buttons: 1, pointerId: 1, pointerType: 'mouse', isPrimary: true, deltaMode: 0, deltaX: 0, deltaY: 0, clientX: 300, clientY: 300, ...init }); if (/^pointer/.test(type)) for (const x of g.heard.filter((q) => q.type === type)) x.fn(ev); return ev; };
  g.names = () => root.querySelectorAll('[data-row]'); g.panel = () => root.querySelectorAll('[role="dialog"]').find((x) => !x.hidden) ?? null; g.tick = async () => { for (const x of g.timers.filter((y) => y.live && y.ms >= 5000)) { x.live = false; x.fn(); } await settle(); }; await g.page.show(); await settle(); return g;
}
test('BRN-T13 s11 a refresh that draws again keeps zoom and place; another tag starts with its own first view', async (t) => {
  const g = await mounted(t); await g.fire(g.port, 'wheel', { deltaY: -400 }); const a = g.t(); const old = g.root.querySelector('.brdial'); g.view.repos[0].rows[0].title = 'new'; await g.tick(); assert.notEqual(g.root.querySelector('.brdial'), old, 'drawn again'); for (const k of ['k', 'x', 'y']) near(g.t()[k], a[k], 1, k); const zoomed = a.k; await g.root.querySelectorAll('.brtagpick').find((x) => x.dataset.key === 't:beta').click(); await settle(); assert.ok(g.t().k < zoomed, 'first view'); const d = g.root.querySelector('.brdial').dataset; near(g.t().x + g.t().k * Number(d.cx), g.w / 2, 2, 'main in the middle');
});
test('BRN-T13 s11 a drag that starts on a name opens nothing; a click does; an opened window keeps the zoom', async (t) => {
  const g = await mounted(t); const n = g.names()[2]; await g.fire(n, 'pointerdown', {}); await g.fire(n, 'pointermove', { clientX: 380, clientY: 330 }); const up = g.fire(n, 'pointerup', { clientX: 380, clientY: 330, buttons: 0 }); await Promise.all([up, g.fire(n, 'click')]); await settle(); assert.equal(g.panel(), null); await g.fire(g.port, 'wheel', { deltaY: -400 }); const { k } = g.t(); g.w = 1000; await g.fire(g.names()[2], 'click'); await settle(); assert.ok(g.panel(), 'the window'); near(g.t().k, k, 1e-6, 'the zoom'); assert.ok(g.root.querySelectorAll('button').some((b) => b.textContent.trim() === `${Math.round(k * 100)}%`), 'the percent is on the page');
});
const inView = (g, n) => { const r = n.getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= g.w && r.bottom <= g.h; };
test('BRN-T13 s11 the arrow keys on an enlarged circle bring each name into view, lit, and its card comes when the picture stands', async (t) => {
  const g = await mounted(t); for (let i = 0; i < 4; i++) await g.fire(g.port, 'wheel', { deltaY: -400, clientX: 750, clientY: 450 }); const { k } = g.t(); const list = g.names(); list[0].focus(); const card = g.root.querySelector('.brcard'); let shifted = 0;
  for (let i = 0; i < list.length; i++) { const was = g.t(); const a = g.document.activeElement; await g.fire(a, 'keydown', { key: 'ArrowRight' }); const n = g.document.activeElement; assert.notEqual(n, a); if (JSON.stringify(g.t()) !== JSON.stringify(was)) shifted++; assert.ok(inView(g, n), `${n.dataset.row} is in view`); near(g.t().k, k, 1e-9, 'the zoom'); for (const x of g.timers.filter((q) => q.live && q.ms < 5000)) { x.live = false; x.fn(); } await settle(); assert.equal(g.root.querySelectorAll('.hot').length, 2, 'the name and its spoke'); assert.equal(card.hidden, false, 'the card'); } assert.ok(shifted > 1, 'it had to move'); await g.fire(g.port, 'wheel', { deltaY: 200 }); assert.equal(card.hidden, true, 'a zoom takes the card away'); assert.equal(g.root.querySelectorAll('.hot').length, 0);
});
test('BRN-T13 s11 a window that opens or closes leaves the zoom alone and shows the chosen name; the tags stand outside the view', async (t) => {
  const g = await mounted(t); for (let i = 0; i < 4; i++) await g.fire(g.port, 'wheel', { deltaY: -400, clientX: 750, clientY: 450 }); const { k } = g.t(); const far = g.names().find((n) => !inView(g, n)); assert.ok(far); const id = far.dataset.row; const now = () => g.names().find((n) => n.dataset.row === id); g.w = 1000; await g.fire(far, 'click'); await settle(); assert.ok(g.panel()); assert.ok(inView(g, now()), 'the chosen name'); near(g.t().k, k, 1e-6, 'open'); g.w = 1500; await g.fire(g.panel(), 'keydown', { key: 'Escape' }); await settle(); assert.equal(g.panel(), null); assert.ok(inView(g, now()), 'after it closes'); near(g.t().k, k, 1e-6, 'closed'); assert.ok(!g.port.contains(g.root.querySelector('.brtagpick')), 'the tags do not move away');
});
test('BRN-T13 s11 a smaller browser window keeps main in the middle while nobody has moved the picture', async (t) => {
  const g = await mounted(t); const main = () => { const d = g.root.querySelector('.brdial').dataset; const { k, x, y } = g.t(); return [x + k * Number(d.cx), y + k * Number(d.cy)]; }; for (const [w, h] of [[1500, 900], [1100, 500], [1800, 1000]]) { g.w = w; g.h = h; for (const x of g.heard.filter((q) => q.type === 'resize')) x.fn({ type: 'resize' }); await settle(); near(main()[0], w / 2, 1.5, `${w} x`); near(main()[1], h / 2, 1.5, `${h} y`); }
});
test('BRN-T13 s11 newer read times of deploy and GitHub draw nothing again', async (t) => {
  const g = await mounted(t); const c = g.view.repos[0].rows[0].cells.deployed; Object.assign(c, { s: 'live', word: 'live', tone: 'good', at: NOW, note: 'live at 1f1f1f1f, read 08:01' }); await g.tick(); const dial = g.root.querySelector('.brdial'); c.at = NOW + 60000; await g.tick(); assert.ok(g.root.querySelector('.brdial') === dial, 'the same drawing');
});
test('BRN-T13 s12 a revealed name does not take the first view away: the next drawing of the same key fits again', (t) => {
  for (const fit of [false, true]) {
    const g = rig(t, { w: 1000, h: 600 }); if (fit) { g.place(g.box({ w: 1000, h: 600 })); g.z.reset(); } else g.place(g.box({ w: 1000, h: 600 })); const a = g.t();
    const low = g.document.createElement('button'); low.getBoundingClientRect = () => { const [ax, ay] = g.at(300, 590); return { left: L + ax, top: T + ay, right: L + ax + 160, bottom: T + ay + 18, width: 160, height: 18, x: L + ax, y: T + ay }; }; g.now.append(low);
    assert.equal(g.z.reveal(low), true, 'a name that is cut comes into view'); assert.notDeepEqual(g.t(), a); g.place(g.box({ w: 1000, h: 600 })); assert.deepEqual(g.t(), a, fit ? 'after Fit' : 'first view');
  }
});
test('BRN-T13 s12 a name that is wholly in view stays where it is, also low down, unless the buttons hide it', (t) => {
  const g = rig(t, { w: 1000, h: 600 }); g.place(g.box({ w: 1000, h: 600 })); const a = g.t(); g.z.controls.getBoundingClientRect = () => ({ left: L + 850, top: T + 555, right: L + 990, bottom: T + 590, width: 140, height: 35, x: L + 850, y: T + 555 });
  const at = (x, y) => { const n = g.document.createElement('button'); n.getBoundingClientRect = () => { const [ax, ay] = g.at(x, y); return { left: L + ax, top: T + ay, right: L + ax + 160, bottom: T + ay + 18, width: 160, height: 18, x: L + ax, y: T + ay }; }; g.now.append(n); return n; };
  assert.equal(g.z.reveal(at(300, 578)), false); assert.equal(g.z.reveal(at(2, 300)), false); assert.deepEqual(g.t(), a); assert.equal(g.z.reveal(at(800, 565)), true, 'under the buttons');
});

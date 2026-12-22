// BRN-T10 [sev:high] Dev Desk T-0208 round 2: the tags on top of the Branches page (public/branch-tags.js, branch-tags.css).
// Owner words (2026-12-22 10:00, verbatim): "ass tag on top to select the repor and make teh circlar large if too macny brnaches / then add all tage to show all at once with color sections"
// Owner words (2026-12-22, verbatim): "order by most active and have option to add fav and order them"
// BRN-T10 s1 All first, then a tag per project with its colour, name and count; one is chosen.
// BRN-T10 s2 a click or a key chooses; null is All.
// BRN-T10 s3 a star puts a project first, in the owner's own order; onFav gets the new list of names.
// BRN-T10 s4 Alt+Left, Alt+Right and a drag change the order of the starred ones only.
// BRN-T10 s5 hostile names are only text; __proto__ is a plain name; strange input does not throw.
// BRN-T10 s6 the file holds no choice of its own, no markup and no colour literal; it is served.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeDocument } from './fake-dom.mjs';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'); const text = (f) => { try { return readFileSync(join(ROOT, f), 'utf8'); } catch { return ''; } }; let T = null; let missing = ''; try { T = await import('../public/branch-tags.js'); } catch (e) { missing = e.message; }
const REPOS = () => [{ name: 'alpha', hue: 0, count: 23 }, { name: 'beta', hue: 1, count: 12 }, { name: 'gamma', hue: 2, count: 2 }, { name: 'delta', hue: 3, count: 1 }];
// The page draws the tags again after each choice; this small page does the same.
function page(t, start = {}) {
  assert.ok(T, `public/branch-tags.js loads: ${missing}`); const document = makeDocument(); const before = globalThis.document; globalThis.document = document; t.after(() => { globalThis.document = before; }); const g = { document, state: { repos: REPOS(), total: 38, chosen: null, fav: [], ...start }, picks: [], favs: [], el: null };
  g.draw = () => { g.el?.remove(); g.el = T.drawTags({ document, ...g.state }, { document, onPick: (n) => { g.picks.push(n); g.state.chosen = n; g.draw(); }, onFav: (list) => { g.favs.push(list); g.state.fav = list; g.draw(); } }); document.body.append(g.el); }; g.draw();
  g.tags = () => g.el.querySelectorAll('.brtagpick'); g.nameOf = (x) => x.dataset.key.slice(2) || null; g.tag = (n) => g.tags().find((x) => g.nameOf(x) === n); g.words = () => g.tags().map((x) => ['.brtagname', '.brtagcount'].map((k) => x.querySelector(k)?.textContent.trim()).join(' ')); g.order = () => g.tags().slice(1).map(g.nameOf); g.star = (n) => g.el.querySelectorAll('button').find((b) => b.getAttribute('aria-label') === `Favourite ${n}`); g.on = () => g.tags().map((x, i) => (x.getAttribute('aria-pressed') === 'true' ? i : null)).filter((x) => x !== null); g.key = (n, key, more = { altKey: true }) => document.fire(g.tag(n), 'keydown', { key, ...more });
  g.drag = async (from, to) => { const dataTransfer = { setData() {}, getData: () => from }; for (const [n, type] of [[from, 'dragstart'], [to, 'dragover'], [to, 'drop'], [from, 'dragend']]) { const at = g.tag(n); if (at) await document.fire(at, type, { dataTransfer }); } }; return g;
}

test('BRN-T10 s1 All with the total, then each project with its count in the given order; exactly one is chosen', (t) => {
  const g = page(t); assert.deepEqual(g.words(), ['All 38', 'alpha 23', 'beta 12', 'gamma 2', 'delta 1']); assert.deepEqual(g.on(), [0]); assert.deepEqual(page(t, { chosen: 'gamma' }).on(), [3]); assert.deepEqual(page(t, { chosen: 'gone' }).on().length <= 1, true); for (const x of g.tags()) assert.equal(x.tagName, 'BUTTON'); assert.equal(g.tags().flatMap((x) => x.querySelectorAll('button')).length, 0, 'no button inside a button');
});
test('BRN-T10 s1 each project tag carries the colour of its project beside the name, never the name alone in colour', (t) => {
  const g = page(t); const styles = (n) => [g.tag(n), ...['span', 'i', 'svg'].flatMap((k) => g.tag(n).querySelectorAll(k))].map((x) => `${x.getAttribute('style') ?? ''}${x.style.getPropertyValue('--t')}`).join(' '); for (const [i, r] of REPOS().entries()) assert.match(styles(r.name), new RegExp(`--bh${i}\\)`), r.name); assert.doesNotMatch(g.tags()[0].getAttribute('style') ?? '', /--bh\d/, 'All has no project colour'); g.state.repos.reverse(); g.draw(); assert.match(styles('alpha'), /--bh0\)/, 'the colour goes with the project, not with the place');
});
test('BRN-T10 s2 a click chooses a project; All gives null; the star does not choose', async (t) => {
  const g = page(t); await g.tag('beta').click(); assert.deepEqual(g.picks, ['beta']); assert.deepEqual(g.on(), [2]); await g.tags()[0].click(); assert.deepEqual(g.picks, ['beta', null]); assert.deepEqual(g.on(), [0]); await g.star('gamma').click(); assert.equal(g.picks.length, 2); assert.deepEqual(g.words()[0], 'All 38');
});
test('BRN-T10 s3 a star puts a project after All in the order of the stars; the second click takes it away', async (t) => {
  const g = page(t); assert.equal(g.star('gamma').getAttribute('aria-pressed'), 'false'); await g.star('gamma').click(); assert.deepEqual(g.favs, [['gamma']]); assert.deepEqual(g.order(), ['gamma', 'alpha', 'beta', 'delta']); assert.equal(g.star('gamma').getAttribute('aria-pressed'), 'true'); await g.star('beta').click(); assert.deepEqual(g.favs.at(-1), ['gamma', 'beta']); assert.deepEqual(g.order(), ['gamma', 'beta', 'alpha', 'delta']); await g.star('gamma').click(); assert.deepEqual(g.favs.at(-1), ['beta']); assert.deepEqual(g.order(), ['beta', 'alpha', 'gamma', 'delta']);
});
test('BRN-T10 s2 one Tab stop: the arrows walk the tags and come round', async (t) => {
  const g = page(t, { chosen: 'beta' }); const stops = () => g.tags().filter((x) => x.getAttribute('tabindex') !== '-1').map(g.nameOf); assert.deepEqual(stops(), ['beta'], 'the chosen one'); const seen = []; g.tag('beta').focus(); for (let i = 0; i < 5; i++) { await g.document.fire(g.document.activeElement, 'keydown', { key: 'ArrowRight' }); seen.push(g.nameOf(g.document.activeElement)); } assert.deepEqual(seen, ['gamma', 'delta', null, 'alpha', 'beta']); await g.document.fire(g.document.activeElement, 'keydown', { key: 'ArrowLeft' }); assert.equal(g.nameOf(g.document.activeElement), 'alpha'); assert.equal(g.picks.length, 0, 'walking chooses nothing');
});
test('BRN-T10 s3 the lists that come in are not changed; a star of a project that is gone is kept but not drawn', async (t) => {
  const fav = Object.freeze(['gone', 'delta']); const repos = Object.freeze(REPOS().map(Object.freeze)); const g = page(t, { fav, repos }); assert.deepEqual(g.order(), ['delta', 'alpha', 'beta', 'gamma']); await g.star('alpha').click(); assert.deepEqual(g.favs.at(-1).filter((n) => n !== 'gone'), ['delta', 'alpha']); assert.ok(g.favs.at(-1).includes('gone'), 'it may come back'); assert.deepEqual([...fav], ['gone', 'delta']);
});
test('BRN-T10 s4 Alt+Left and Alt+Right move a starred tag one place and keep the focus on it', async (t) => {
  const g = page(t, { fav: ['alpha', 'beta', 'gamma'] }); g.tag('gamma').focus(); await g.key('gamma', 'ArrowLeft'); assert.deepEqual(g.favs.at(-1), ['alpha', 'gamma', 'beta']); await g.key('alpha', 'ArrowRight'); assert.deepEqual(g.favs.at(-1), ['gamma', 'alpha', 'beta']); const n = g.favs.length; await g.key('gamma', 'ArrowLeft'); await g.key('beta', 'ArrowRight'); await g.key('delta', 'ArrowLeft'); await g.key('beta', 'ArrowLeft', {}); assert.deepEqual(g.order(), ['gamma', 'alpha', 'beta', 'delta'], 'the ends, a tag without a star and no Alt change nothing'); for (const list of g.favs.slice(n)) assert.deepEqual(list, ['gamma', 'alpha', 'beta']);
});
test('BRN-T10 s4 a drag moves a starred tag to the place of another starred one, in both directions', async (t) => {
  const g = page(t, { fav: ['alpha', 'beta', 'gamma'] }); await g.drag('gamma', 'alpha'); assert.deepEqual(g.order(), ['gamma', 'alpha', 'beta', 'delta']); await g.drag('gamma', 'beta'); assert.deepEqual(g.order(), ['alpha', 'beta', 'gamma', 'delta']); await g.drag('delta', 'alpha'); await g.drag('alpha', 'delta'); await g.drag('beta', 'beta'); assert.deepEqual(g.order(), ['alpha', 'beta', 'gamma', 'delta'], 'only between stars'); assert.equal(g.picks.length, 0, 'a drag chooses nothing');
});
test('BRN-T10 s5 hostile names are only text; __proto__ and constructor are plain names', async (t) => {
  const names = ['<img src=x onerror=alert(1)>', '__proto__', 'constructor', '"><b>x', ' ']; const g = page(t, { repos: names.map((name, i) => ({ name, hue: i, count: i })), total: 10, fav: ['__proto__'] }); await g.star('constructor').click(); assert.deepEqual(g.favs.at(-1), ['__proto__', 'constructor']); assert.deepEqual(g.order().slice(0, 2), ['__proto__', 'constructor']); await g.tag('__proto__').click(); assert.deepEqual(g.picks, ['__proto__']); for (const k of ['img', 'b']) assert.equal(g.el.querySelectorAll(k).filter((x) => /alert|x$/.test(x.textContent) || x.hasAttribute('onerror')).length, 0, k);
  for (const odd of [{ repos: [], total: 0 }, { repos: [{ name: 'a', hue: null, count: 0 }], total: 0 }, { repos: [{ name: 'a', hue: 'red;x', count: 1 }], total: 1, fav: ['a', 'a'] }]) { const x = page(t, odd); assert.match(x.words()[0], /^All \d+$/); assert.doesNotMatch(x.el.querySelectorAll('span').concat(x.el.querySelectorAll('button')).map((k) => `${k.getAttribute('style') ?? ''}${k.style.getPropertyValue('--t')}`).join(), /red;x|null|NaN/); assert.equal(new Set(x.order()).size, x.order().length, 'a name once'); }
});
test('BRN-T10 s6 the files: no markup from text, nothing stored here, colours from the theme, served with their types', async (t) => {
  const js = text('public/branch-tags.js'); const css = text('public/branch-tags.css').replace(/\/\*[\s\S]*?\*\//g, ''); assert.ok(js && css, 'both files are there'); assert.doesNotMatch(js, /innerHTML|insertAdjacentHTML|outerHTML|document\.write|\beval\(|localStorage|setInterval|requestAnimationFrame/); assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b(?![\w-])|rgba?\(|hsla?\(|prefers-color-scheme/i); assert.match(css, /flex-wrap:\s*wrap/, 'they go to a second row when they do not fit'); assert.match(text('public/index.html') + text('public/branches.css'), /branch-tags\.css/);
  const server = createDeskServer(openStore(':memory:', { users: ['owner1'], owners: ['owner1'], agents: [], maxBuilding: 8, similarAt: 0.5, models: {} })); await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); }); for (const [f, type] of [['/branch-tags.js', 'text/javascript'], ['/branch-tags.css', 'text/css']]) { const res = await fetch(`http://127.0.0.1:${server.address().port}${f}`, { headers: { 'x-desk-user': 'owner1' } }); assert.equal(res.status, 200, f); assert.ok(res.headers.get('content-type').startsWith(type), f); }
});

// BRN-T55 [sev:med] The 3D view of the Branches page (T-0208): what is drawn over the solids, and what moves.
// Owner 12-22: "redo teh dev desk branxh as more 3d and more understndable"; "use more meuted color for backround".
// §1 lists, labels and heads: text level with its track, the same number on the label and on the carriage, words for a screen reader.
// §2 the hit area is the row over its whole length; the open row says so; no word lies in the way of the pointer.
// §3 a carriage eases from the place it had; the others stand; the gate waits for it; the loop stops.
// §4 reduced motion; a zoom or a drag pauses the loop, a wheel scroll does not; a new drawing takes over in mid-way.
// §5 one drawing under 150 ms, one refresh of 30 rows under 100 ms (median of 5; wide on purpose, the browser step measures the real 50 ms).
import assert from 'node:assert/strict';
import test from 'node:test';
import { crowdOf, NOW, SHAPES, viewOf } from './brn-shapes.mjs';
import { makeDocument } from './fake-dom.mjs';
import * as Y from '../public/branch-yard.js';
import { yardLayout } from '../public/branch-yard-plan.js';
const { drawYard } = Y;
import { sentenceOf } from '../public/branch-progress.js';

const SIZE = { width: 1886, height: 900 };
const all = (box, sel) => [...box.querySelectorAll(sel)];
const spoke = (box, id) => all(box, '[data-spoke]').find((n) => n.dataset.spoke === id);
const label = (box, id) => all(box, '[data-row]').find((n) => n.dataset.row === id);
const car = (box, id) => spoke(box, id).querySelector('.bycar');
const shift = (n) => Number(/translate\((-?[\d.]+)/.exec(n.getAttribute('transform') ?? '')?.[1]);
// A clock that runs only when the test says so.
function clock({ still = false } = {}) {
  let q = []; let t = 1000; let n = 0;
  return { win: { requestAnimationFrame: (f) => { q.push([++n, f]); return n; }, cancelAnimationFrame: (id) => { q = q.filter(([i]) => i !== id); }, matchMedia: (m) => ({ matches: still && /reduce/.test(m) }) }, waits: () => q.length, run(ms) { for (const end = t + ms; t < end;) { t += 16; const now = q; q = []; for (const [, f] of now) f(t); } } };
}
const draw = (rows, opts = {}) => { const document = opts.document ?? makeDocument(); const view = document.createElement('div'); const box = drawYard(viewOf(rows), rows, { document, win: clock().win, hue: () => 2, groupBy: 'action', folded: new Set(), ...SIZE, ...opts }); view.append(box); document.body.append(view); return Object.assign(box, { view, doc: document }); };
const some = () => { const s = SHAPES(); return [s.red, s.green, s.running, s.local, s.pushedOnly, s.trunk]; };
const layOf = (rows, opts = {}) => yardLayout(rows, { ...SIZE, now: NOW, groupBy: 'action', folded: new Set(), ...opts });
const tracks = (lay) => lay.platforms.flatMap((p) => p.tracks);

test('BRN-T55 §1 the box carries what the zoom needs, the picture is hidden from a screen reader and the lists are not', () => {
  const rows = some(); const box = draw(rows); const lay = layOf(rows);
  assert.ok(box.classList.contains('byard') && box.classList.contains('iso')); assert.equal(box.dataset.top, '1'); assert.equal(box.dataset.wheel, 'pan');
  assert.equal(parseFloat(box.style.getPropertyValue('width')), lay.width); assert.equal(parseFloat(box.style.getPropertyValue('height')), lay.height);
  assert.equal(box.dataset.count, String(rows.length)); assert.ok(Number(box.dataset.drawMs) >= 0);
  assert.equal(all(box, 'svg').find((s) => s.classList.contains('bysvg')).getAttribute('aria-hidden'), 'true');
  const lists = all(box, 'ul'); assert.equal(lists.length, lay.platforms.length); for (const ul of lists) { assert.equal(ul.getAttribute('role'), 'list'); assert.ok(ul.getAttribute('aria-label')); }
  for (const li of all(box, 'li')) { assert.equal(li.getAttribute('role'), 'listitem'); assert.equal(li.children[0].tagName, 'BUTTON'); }
  assert.equal(all(box, 'li').length, rows.length);
});

test('BRN-T55 §1 a label says number, name and sentence as Stages does, level with its track; the carriage has the same number', () => {
  const rows = some(); const box = draw(rows); let cars = 0;
  for (const t of tracks(layOf(rows))) {
    const b = label(box, t.id); const say = sentenceOf(t.row, NOW); assert.equal(b.dataset.key, `b:${t.id}`); assert.equal(b.getAttribute('type'), 'button');
    assert.equal(b.querySelector('.byno').textContent, String(t.n)); assert.equal(b.querySelector('.byname').textContent, t.row.branch); assert.equal(b.querySelector('.bysay').textContent, say.text);
    assert.equal(b.querySelector('.bysay').querySelector('b')?.textContent ?? null, say.next);
    for (const part of [String(t.n), t.row.branch, say.text, t.row.repo]) assert.ok(b.getAttribute('aria-label').includes(part), `${part} is said`);
    for (const side of ['left', 'top', 'width', 'height']) assert.equal(parseFloat(b.style.getPropertyValue(side)), t.label[side], side);
    if (t.state.base) assert.ok(!car(box, t.id), 'a base branch has no carriage'); else { cars++; assert.equal(car(box, t.id).querySelector('text').textContent, String(t.n)); }
  }
  assert.ok(cars >= 5);
});

test('BRN-T55 §1 a label is two lines at every width: a long name gives way in its middle, a sentence before "Next:", and the full words stay in the page', async () => {
  const { readFileSync } = await import('node:fs'); const css = readFileSync(new URL('../public/branch-yard.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*\}/g, '');
  const rule = (sel) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].split(',').map((q) => q.trim()).includes(`.byard ${sel}`)).map((m) => m[2]).join(';'); const has = (sel, ...want) => { for (const w of want) assert.ok(rule(sel).includes(w), `${sel} has ${w}: ${rule(sel)}`); };
  const names = ['feature/2026-12-22-t0908-a-long-made-up-name-for-a-page-of-shelves', `work/${'x'.repeat(70)}`, 'main', 'work/t0905-s3-deps', 'a-b-c-d-e-f-g-h-i-j-k-l-m-n-o-p-q-r']; const want = ['of-shelves', 'x'.repeat(12), '', '', 'l-m-n-o-p-q-r'];
  names.forEach((branch, i) => {
    const r = SHAPES().red; r.branch = branch; r.shots = { state: 'missing', have: 0, need: 1 }; const b = label(draw([r]), r.id); const n = b.querySelector('.byname'); const say = sentenceOf(r, NOW);
    assert.equal(n.textContent, branch); assert.equal(n.title, branch); assert.ok(b.getAttribute('aria-label').includes(branch)); assert.equal(n.querySelectorAll('wbr').length, 0); assert.equal(n.querySelector('.bynameend')?.textContent ?? '', want[i], branch); assert.equal(n.querySelector('.bynamestart').textContent + want[i], branch);
    assert.equal(b.querySelector('.bystate').textContent + b.querySelector('.bynext').textContent, say.text); assert.equal(b.querySelector('.bynext').textContent, `Next: ${say.next}`); assert.equal(b.querySelector('.bysay').title, say.cannot ?? say.text); assert.ok(b.querySelector('.byline').querySelector('.bycam'));
  });
  has('button.bylabel', 'white-space:nowrap'); has('.bytext', 'flex:1', 'min-width:0'); has('.byname', 'display:flex', 'min-width:0', 'overflow:hidden'); assert.doesNotMatch(css, /overflow-wrap|word-break/);
  for (const sel of ['.bynamestart', '.bystate']) has(sel, 'min-width:0', 'overflow:hidden', 'text-overflow:ellipsis', 'white-space:pre'); for (const sel of ['.bynameend', '.bynext', '.bycam', '.bykind']) has(sel, 'flex:none');
  has('.byproj2', 'max-width:', 'text-overflow:ellipsis');
});

// The sheet, rule by rule, against a page with one row of every kind. A <use> hands on inherited values only: a selector is matched where the part is drawn, inside <defs>, so an ancestor of the <use> in it makes a rule that never applies.
const sheetOf = async () => { const { readFileSync } = await import('node:fs'); return readFileSync(new URL('../public/branch-yard.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*\}/g, '').replace(/@media[^{]*\{/g, '').replace(/\}\s*\}/g, '}'); };
const chainOf = (n) => { const out = []; for (let x = n; x?.tagName; x = x.parentNode) out.unshift(x); return out; };
const fits = (n, part) => [...part.matchAll(/\.([\w-]+)|\[([\w-]+)(?:="([^"]*)")?\]|^([a-z][\w-]*)/g)].every(([, c, k, v, tag]) => (c ? n.classList.contains(c) : tag ? n.tagName.toLowerCase() === tag : (() => { const got = k.startsWith('data-') ? n.dataset[k.slice(5).replace(/-(\w)/g, (_, q) => q.toUpperCase())] : n.getAttribute(k); return got != null && (v === undefined || String(got) === v); })()));
const reaches = (chain, parts, i = parts.length - 1, j = chain.length - 1) => { if (j < 0 || !fits(chain[j], parts[i])) return false; if (!i) return true; if (parts[i - 1] === '>') return reaches(chain, parts, i - 2, j - 1); for (let q = j - 1; q >= 0; q--) if (reaches(chain, parts, i - 1, q)) return true; return false; };
const partsOf = (sel) => sel.trim().replace(/::?[\w-]+(\([^)]*\))?/g, '').replace(/\s*>\s*/g, ' > ').split(/\s+/).filter(Boolean);

test('BRN-T55 §1 no rule waits for an ancestor of a <use>: what is drawn in <defs> is styled there, the rest comes in by inheritance', async () => {
  const { EVERY_NOW, yardKinds } = await import('./brn-yard-rows.mjs'); const { rows } = yardKinds(); const css = await sheetOf(); const document = makeDocument(); const host = document.createElement('div');
  const box = drawYard({ ...viewOf(rows), now: EVERY_NOW }, rows, { document, win: clock().win, hue: () => 2, groupBy: 'action', folded: new Set(), ...SIZE, open: rows[0].id }); host.append(box); box.dataset.still = '1'; for (const n of [all(box, '[data-spoke]')[0], all(box, '[data-row]')[0]]) n.dataset.hot = '1';
  const tree = all(box, 'svg').find((n) => n.classList.contains('bysvg')); const nodes = [...tree.querySelectorAll('g'), ...['path', 'text', 'rect', 'use'].flatMap((t) => [...tree.querySelectorAll(t)])].map(chainOf); const inDefs = nodes.filter((c) => c.some((n) => n.tagName === 'defs')); assert.ok(inDefs.length > 100);
  const dead = [...css.matchAll(/([^{}]+)\{[^{}]*\}/g)].flatMap((m) => m[1].split(/,(?![^(]*\))/)).filter((sel) => { const parts = partsOf(sel); if (parts.length < 2) return false; const last = parts.at(-1); return inDefs.some((c) => fits(c.at(-1), last)) && !nodes.some((c) => reaches(c, parts)); }).map((x) => x.trim());
  assert.deepEqual(dead, [], 'rules that reach nothing');
  // the edge of a carriage: asked for where it is drawn, given by the group that holds the <use>
  for (const mat of ['car', 'roof']) assert.match(css, new RegExp(`\\[data-mat="${mat}"\\] > \\.iso-edge[^{}]*\\{stroke:var\\(--by-edge\\)`)); assert.match(css, /\[data-mat="dark"\] > \.iso-edge\{stroke:var\(--by-dark\)/);
  for (const tone of ['pale', 'faint']) { assert.match(css, new RegExp(`\\.bycar\\[data-tone="${tone}"\\]\\{[^{}]*--by-edge:`)); assert.ok(all(box, '.bycar').some((n) => n.dataset.tone === tone), `a ${tone} carriage`); } assert.doesNotMatch(css, /\[data-mat[^{}]*\{[^{}]*--by-edge:/, 'nothing inside <defs> sets it again');
});

test('BRN-T55 §2 the station boards belong to the platform: outside every row, painted before the first one; the pointer on them lights nothing and a press on them is a press on the ground', async () => {
  const rows = some(); const box = draw(rows); const boards = all(box, '.byboards'); assert.ok(boards.length >= 1); assert.equal(boards.length, layOf(rows).platforms.filter((p) => !p.folded).length);
  const svg = all(box, 'svg').find((n) => n.classList.contains('bysvg')); const kids = [...svg.children]; const pressed = []; box.view.addEventListener('click', (ev) => { pressed.push(ev.target.closest('[data-row]')?.dataset.row ?? ev.target.closest('[data-spoke]')?.dataset.spoke ?? 'ground'); });
  for (const g of boards) {
    assert.ok(!g.closest('[data-spoke]'), 'outside every row'); const next = kids[kids.indexOf(g) + 1]; assert.equal(next.dataset.group, g.dataset.group, 'just before the first row of its platform'); assert.equal(g.getAttribute('transform'), next.getAttribute('transform')); assert.equal(next.querySelectorAll('.byboard').length, 0);
    for (const board of g.querySelectorAll('.byboard')) { await box.doc.fire(board.querySelector('text'), 'pointerover'); await box.doc.fire(board.querySelector('text'), 'click'); }
  }
  assert.equal(all(box, '[data-hot]').length, 0); assert.ok(pressed.length && pressed.every((x) => x === 'ground'), pressed.join()); await box.doc.fire(all(box, '.byhit')[0], 'click'); assert.notEqual(pressed.at(-1), 'ground', 'on a track it is that branch');
});
test('BRN-T55 §2 the keys take the light from the pointer, and a pointer that moves takes it back', async () => {
  const box = draw(some()); const [a, b] = all(box, '[data-row]'); const lit = () => [...new Set(all(box, '[data-hot]').map((n) => n.dataset.row ?? n.dataset.spoke))]; await box.doc.fire(a, 'pointerover'); assert.deepEqual(lit(), [a.dataset.row]); await box.doc.fire(b, 'focusin'); assert.deepEqual(lit(), [b.dataset.row]); box.light(a.dataset.row); assert.ok(lit().includes(a.dataset.row));
});
test('BRN-T55 §3 stopYard ends the loop of the yard with these places, and says nothing about a yard that is not there', () => {
  assert.equal(typeof Y.stopYard, 'function'); Y.stopYard(new Map()); const kept = new Map(); const time = clock(); const rows = some(); draw(rows, { kept, win: time.win }); for (const id of kept.keys()) kept.set(id, 0); draw(rows, { kept, win: time.win }); assert.equal(time.waits(), 1); Y.stopYard(kept); assert.equal(time.waits(), 0);
});

test('BRN-T55 §1 a rule for a part that is drawn once and used again needs nothing outside that part: in a browser a rule that names the yard never reaches it, and the part is black', async () => {
  const { EVERY_NOW, yardKinds } = await import('./brn-yard-rows.mjs'); const { rows } = yardKinds(); const css = await sheetOf(); const box = drawYard({ ...viewOf(rows), now: EVERY_NOW }, rows, { document: makeDocument(), win: clock().win, hue: () => 2, groupBy: 'action', folded: new Set(), ...SIZE }); const under = (n) => [n, ...[...n.children].flatMap(under)]; const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(([, sels]) => sels.split(/,(?![^(]*\))/).map((q) => ({ sel: q.trim(), parts: partsOf(q) }))).filter((r) => r.parts.length && r.sel !== '.byard .bysvg text' /* the words on the boards and carriages; .byask says it all for itself */);
  const parts = all(box, 'defs').flatMap((d) => [...d.children]); assert.ok(parts.length >= 10, `${parts.length} parts`); const lost = new Map(); let seen = 0;
  for (const part of parts) for (const n of under(part)) {
    const page = chainOf(n); const own = page.slice(page.indexOf(part)); seen++;
    for (const r of rules) if (reaches(page, r.parts) && !reaches(own, r.parts)) lost.set(r.sel, part.getAttribute('id'));
  }
  assert.ok(seen > 60, `${seen} shapes`); assert.deepEqual([...lost].map(([rule, id]) => `${rule} in ${id}`), [], 'rules that never reach their part');
});

test('BRN-T55 §1 the picture starts at the top left of its box, with a key under it too: a track that is centred in a taller box stands 20 px below its name', async () => {
  const { EVERY_NOW, yardKinds } = await import('./brn-yard-rows.mjs'); const { rows } = yardKinds(); const box = drawYard({ ...viewOf(rows), now: EVERY_NOW }, rows, { document: makeDocument(), win: clock().win, hue: () => 2, groupBy: 'action', folded: new Set(), ...SIZE });
  const svg = all(box, 'svg').find((n) => n.classList.contains('bysvg')); assert.ok(all(box, '.bykey').length === 1, 'a key'); assert.ok(parseFloat(box.style.getPropertyValue('height')) > Number(svg.getAttribute('height')) + 10, 'the box is taller than the picture'); assert.equal(svg.getAttribute('preserveAspectRatio'), 'xMinYMin');
  const css = await sheetOf(); const own = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].trim() === '.byard .bysvg').map((m) => m[2]).join(';'); assert.match(own, /overflow:hidden/, 'nothing makes the view wider than the yard');
});
test('BRN-T55 §1 beside an open window at 1920 the yard fits: the view is 1308 wide there', async () => { const { yardLayout } = await import('../public/branch-yard-plan.js'); const { EVERY_NOW, yardKinds } = await import('./brn-yard-rows.mjs'); const { rows } = yardKinds(); assert.ok(yardLayout(rows, { width: 1308, now: EVERY_NOW }).width <= 1308, `${yardLayout(rows, { width: 1308, now: EVERY_NOW }).width}`); });

test('BRN-T55 §1 the yard leaves its place to the zoom box', async () => { const css = await sheetOf(); for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) if (m[1].split(',').some((q) => /^\.(iso\.)?byard$/.test(q.trim()))) assert.doesNotMatch(m[2], /(^|[;{\s])(position|left|top|margin|transform)\s*:/, m[1]); });

test('BRN-T55 §1 text is text: a name that looks like markup makes no element', () => {
  const r = SHAPES().red; r.branch = '<img src=x onerror=1>'; const box = draw([r]); assert.equal(all(box, 'img').length, 0); assert.equal(label(box, r.id).querySelector('.byname').textContent, r.branch);
});

test('BRN-T55 §1 the head of a platform is a button with its count and its fold; a folded one has no list', () => {
  const rows = some(); const calls = []; const box = draw(rows, { onFold: (key, on) => calls.push([key, on]) }); const lay = layOf(rows);
  const heads = all(box, '[aria-expanded]'); assert.equal(heads.length, lay.platforms.length);
  heads.forEach((b, i) => { const p = lay.platforms[i]; assert.equal(b.tagName, 'BUTTON'); assert.equal(b.dataset.key, `g:${p.key}`); assert.equal(b.getAttribute('aria-expanded'), 'true'); assert.ok(b.textContent.includes(p.label) && b.textContent.includes(String(p.count))); });
  let through = 0; box.view.addEventListener('click', () => { through++; }); heads[0].click(); assert.deepEqual(calls, [[lay.platforms[0].key, true]]); assert.equal(through, 0, 'the page would close its window on it');
  const shut = draw(rows, { folded: new Set([lay.platforms[0].key]), onFold: (key, on) => calls.push([key, on]) }); const head = all(shut, '[aria-expanded]')[0]; assert.equal(head.getAttribute('aria-expanded'), 'false');
  assert.equal(all(shut, '[data-row]').length, rows.length - lay.platforms[0].tracks.length); head.click(); assert.deepEqual(calls[1], [lay.platforms[0].key, false]);
});

test('BRN-T55 §1 by project the heads fold nothing: they are headings, not buttons', () => {
  const rows = some(); const box = draw(rows, { groupBy: 'project' }); assert.equal(all(box, '[aria-expanded]').length, 0); const heads = all(box, '.byhead'); assert.deepEqual(heads.map((h) => h.querySelector('.byheadname').textContent), layOf(rows, { groupBy: 'project' }).platforms.map((p) => p.label));
  for (const h of heads) { assert.equal(h.getAttribute('role'), 'heading'); assert.equal(h.tagName, 'DIV'); } assert.equal(all(box, '.byproj2').length, 0, 'the head names the project');
});

test('BRN-T55 §1 a group in two parts: each head and each control has a key of its own, both fold the group', () => {
  const rows = crowdOf(60); const calls = []; const box = draw(rows, { onFold: (key) => calls.push(key) }); const lay = layOf(rows); const parts = lay.platforms.filter((p) => p.part); assert.ok(parts.length >= 2);
  const keys = all(box, '[data-key]').map((n) => n.dataset.key); assert.equal(new Set(keys).size, keys.length); const second = parts.find((p) => p.part[0] > 1); const head = all(box, '[aria-expanded]')[lay.platforms.indexOf(second)];
  assert.ok(head.textContent.includes(`${second.part[0]} to ${second.part[1]} of ${second.part[2]}`)); head.click(); assert.deepEqual(calls, [second.key]);
});

test('BRN-T55 §2 the pointer and the focus light a track and its label together', async () => {
  const rows = some(); const box = draw(rows); const [a, b] = rows; const lit = () => rows.filter((r) => spoke(box, r.id).dataset.hot && label(box, r.id).dataset.hot).map((r) => r.id);
  await box.doc.fire(spoke(box, a.id).querySelector('.byhit'), 'pointerover'); assert.deepEqual(lit(), [a.id]); await box.doc.fire(label(box, b.id), 'focusin'); assert.deepEqual(lit(), [b.id], 'one row, the one of the keys (12-23: it was both)');
  await box.doc.fire(box, 'pointerleave'); assert.deepEqual(lit(), [b.id]); await box.doc.fire(label(box, b.id), 'focusout'); assert.deepEqual(lit(), []); assert.equal(all(box, '[data-hot]').length, 0);
});

test('BRN-T55 §2 each row can be pressed over its whole track, the open one is marked, words let the pointer through', () => {
  const rows = some(); const box = draw(rows, { open: rows[0].id }); const lay = layOf(rows);
  for (const t of tracks(lay)) {
    const g = spoke(box, t.id); const hit = g.querySelector('.byhit'); assert.ok(hit, 'a hit area'); assert.ok(Number(hit.getAttribute('width')) >= lay.L, 'as long as the track'); assert.ok(Math.abs(Number(hit.getAttribute('height')) - t.label.height) < 0.1, 'as high as the row'); assert.ok(Math.abs(t.origin[1] + Number(hit.getAttribute('y')) - t.label.top) < 0.1, 'the band of its label');
    assert.equal(g.dataset.group, sentenceOf(t.row, NOW).group); assert.equal(g.dataset.open ?? null, t.id === rows[0].id ? '1' : null); assert.equal(label(box, t.id).dataset.open ?? null, t.id === rows[0].id ? '1' : null);
  }
  const words = all(box, '.byword'); assert.ok(words.length); for (const w of words) { assert.equal(w.style.getPropertyValue('pointer-events'), 'none'); assert.equal(w.getAttribute('aria-hidden'), 'true'); }
});

test('BRN-T55 §3 a moved carriage starts where it was and eases to its place; the others stand; the loop ends', () => {
  const rows = some(); const c = clock(); const lay = layOf(rows); const t = tracks(lay).find((x) => x.id === rows[0].id); const other = tracks(lay).find((x) => x.id === rows[1].id);
  const kept = new Map([[t.id, 0.07], [other.id, other.state.x]]); const box = draw(rows, { win: c.win, kept });
  const at = () => shift(car(box, t.id)); const end = t.px.x; const from = 0.07 * lay.L; const stands = shift(car(box, other.id));
  const off = stands - other.px.x; // what the parts put before x = 0 of the carriage
  assert.ok(Math.abs(at() - off - from) < 0.6, 'starts at the old place'); assert.equal(spoke(box, t.id).dataset.rolling, '1'); assert.equal(spoke(box, other.id).dataset.rolling ?? null, null);
  let last = at(); for (let i = 0; i < 10; i++) { c.run(16); assert.ok(at() >= last, 'never back'); last = at(); }
  assert.ok(last > from + off + 50 && last < end + off - 5, 'on its way after 160 ms'); assert.ok(Math.abs(kept.get(t.id) - (last - off) / lay.L) < 0.002, 'the place is kept on the way');
  c.run(2500); assert.ok(Math.abs(at() - off - end) < 0.06); assert.equal(shift(car(box, other.id)), stands); assert.equal(spoke(box, t.id).dataset.rolling ?? null, null); assert.equal(c.waits(), 0, 'no frame is asked for any more'); assert.equal(kept.get(t.id), t.state.x);
});

test('BRN-T55 §3 a first drawing without kept places stands still at once', () => {
  const c = clock(); const rows = some(); const kept = new Map(); draw(rows, { win: c.win, kept }); assert.equal(c.waits(), 0); assert.ok(kept.size >= 5);
});

test('BRN-T55 §4 reduced motion: at the place in the same call', () => {
  const c = clock({ still: true }); const rows = some(); const t = tracks(layOf(rows))[0]; const box = draw(rows, { win: c.win, kept: new Map([[t.id, 0.07]]) }); const same = draw(rows);
  assert.equal(c.waits(), 0); assert.equal(shift(car(box, t.id)), shift(car(same, t.id))); assert.equal(box.dataset.still, '1'); assert.equal(same.dataset.still ?? null, null);
});

test('BRN-T55 §4 a zoom or a drag pauses the loop, and it goes on from there', () => {
  const c = clock(); const rows = some(); const t = tracks(layOf(rows)).find((x) => x.id === rows[0].id); const box = draw(rows, { win: c.win, kept: new Map([[t.id, 0.07]]) }); const at = () => shift(car(box, t.id));
  c.run(64); const was = at(); box.view.dataset.moving = '1'; c.run(500); assert.equal(at(), was); delete box.view.dataset.moving; c.run(32); assert.ok(at() > was); assert.ok(at() < was + 200, 'no jump over the pause');
  c.run(2500); assert.equal(c.waits(), 0);
});

test('BRN-T55 §4 a refresh on the way takes the carriage over from where it is; the old drawing stops', () => {
  const c = clock(); const rows = some(); const t = tracks(layOf(rows)).find((x) => x.id === rows[0].id); const kept = new Map([[t.id, 0.07]]); const one = draw(rows, { win: c.win, kept });
  c.run(96); const was = shift(car(one, t.id)); const two = draw(rows, { win: c.win, kept }); assert.ok(Math.abs(shift(car(two, t.id)) - was) < 0.6); assert.equal(c.waits(), 1, 'one loop'); c.run(200); assert.equal(shift(car(one, t.id)), was); assert.ok(shift(car(two, t.id)) > was);
});

test('BRN-T55 §5 the time of one drawing and of one refresh', () => {
  const time = (n, kept) => { const rows = crowdOf(n); const document = makeDocument(); const a = process.cpuUsage(); drawYard(viewOf(rows), rows, { document, win: clock().win, hue: () => 1, groupBy: 'action', folded: new Set(), kept, ...SIZE }); const c = process.cpuUsage(a); return (c.user + c.system) / 1000; }; // Delta 2026-12-25 (T-0254): CPU time, not the clock: the full run shares 6 cores among all files
  const median = (list) => list.sort((a, b) => a - b)[Math.floor(list.length / 2)]; const out = {};
  for (const n of [30, 90]) { const kept = new Map(); out[n] = { first: median(Array.from({ length: 5 }, () => time(n, new Map()))), again: 0 }; time(n, kept); out[n].again = median(Array.from({ length: 5 }, () => time(n, kept))); }
  console.log(JSON.stringify(out, (k, v) => (typeof v === 'number' ? Math.round(v * 10) / 10 : v))); assert.ok(out[30].first < 150, `${out[30].first} ms`); assert.ok(out[30].again < 100, `${out[30].again} ms`);
});

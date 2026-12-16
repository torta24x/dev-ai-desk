// DDI-T1 DDI-T2 DDI-T12 DDI-T13 [sev:medium] Dev Desk T-0099 (ported from b38d4a3) + T-0094 W2: a card that is not running reads as a translucent white sheet, not bold white.
// Owner words (2026-12-06, verbatim, T-0099): "in the dev desk, the inactive one should be translucent, and white, right? Not bold white."
// DDI-T12 (T-0094) flow.css carries no dead g opacity rule for ended, pending or skipped cards; the grayscale stays.
// DDI-T13 (T-0094) the faded title over the bare stage stays at least 4.5:1 in light and dark.
// Owner words (2026-12-06, verbatim): "in the dev desk, the inactive one should be translucent, and white, right? Not bold white."
// DDI-T1 public/flow.css: the fade lives on the card's parts (the g's fade-in animation holds the g's opacity at 1, so a g
//   opacity rule is dead with motion and alive without it: two looks), from three tokens declared once; running, Done, ask,
//   ticket and next cards never read a token; blocked, focus and search-match borders come back to full; title and grey
//   lines stay legible in both themes (page tokens in public/index.html).
// DDI-T2 drawFlow: the classes those rules hang on (active, ended, s-pending, s-skipped) are on the right cards.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeDocument } from './fake-dom.mjs';
import * as F from '../public/flow.js';

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const CSS = readFileSync(join(PUBLIC, 'flow.css'), 'utf8');
const HTML = readFileSync(join(PUBLIC, 'index.html'), 'utf8');

// every innermost rule: { sels: [selector, ...], body, media } (an @media block's own rules carry its condition)
function rules(css) {
  const src = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = []; let media = null; let depth = 0; let i = 0;
  while (i < src.length) {
    const open = src.indexOf('{', i); if (open < 0) break;
    const head = src.slice(i, open).replace(/^[\s}]+/, '').trim();
    const close = src.indexOf('}', open); const nextOpen = src.indexOf('{', open + 1);
    if (head.startsWith('@media') && nextOpen >= 0 && nextOpen < close) { media = head; depth = 1; i = open + 1; continue; }
    const body = src.slice(open + 1, close);
    if (!head.startsWith('@keyframes')) out.push({ sels: head.split(',').map((s) => s.trim()), body, media });
    else { const end = src.indexOf('}}', open); i = end + 2; continue; }
    i = close + 1;
    if (depth && /^\s*}/.test(src.slice(i))) { depth = 0; media = null; i = src.indexOf('}', i) + 1; }
  }
  return out;
}
const RULES = rules(CSS);
const ruleOf = (sel) => { const r = RULES.filter((x) => !x.media && x.sels.includes(sel)); assert.equal(r.length, 1, `exactly one rule names ${sel} (found ${r.length})`); return r[0].body; };
const decl = (body, prop) => { const m = new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`).exec(body); return m ? m[1].trim() : null; };
const IDLE = '.act:not(.pastlive)';

test('DDI-T1 the three fade tokens are declared once, on .act, and every rule that reads one starts .act:not(.pastlive)', () => {
  for (const t of ['--idle-fill', '--idle-line', '--idle-ink']) {
    const decls = RULES.filter((r) => decl(r.body, t) != null);
    assert.equal(decls.length, 1, `${t} declared once (found ${decls.length})`);
    assert.deepEqual(decls[0].sels, ['.act'], `${t} is declared on .act`);
  }
  const readers = RULES.filter((r) => /var\(--idle-/.test(r.body));
  assert.ok(readers.length >= 4, 'the fade rules read the tokens');
  for (const r of readers) for (const s of r.sels) assert.ok(s.startsWith(IDLE + ' '), `${s} reads a fade token without ${IDLE}`);
  // running cards, the lit Done card, ask, ticket and next cards never fade
  for (const r of readers) for (const s of r.sels) assert.doesNotMatch(s, /\.(active|s-done|k-ask|k-ticket|k-next|k-fold)\b/, `${s} fades a card that stays solid`);
});

test('DDI-T1 no rule sets an opacity below 1 on the g of an ended, pending or skipped card (dead with motion, alive without it)', () => {
  const gOfInactive = (s) => { const last = s.split(/\s+/).at(-1); return /^\.fnode\b/.test(last) && /\.(ended|s-pending|s-skipped)\b/.test(last); };
  const hits = RULES.filter((r) => r.sels.some(gOfInactive)).filter((r) => { const o = decl(r.body, 'opacity'); return o != null && Number(o) < 1; });
  assert.deepEqual(hits.map((r) => r.sels.join(',')), []);
  assert.match(ruleOf(`${IDLE} .fnode.ended`), /grayscale\(1\)/, 'ended agents stay grey (owner 12-04, F6)');
});

test('DDI-T1 an ended agent card: translucent face and border, softer title, not bold, softer grey lines', () => {
  const box = ruleOf(`${IDLE} .fnode.ended .fbox`);
  assert.equal(decl(box, 'fill-opacity'), 'var(--idle-fill)'); assert.equal(decl(box, 'stroke-opacity'), 'var(--idle-line)');
  assert.equal(decl(box, 'fill'), null, 'the face stays var(--node) from the base rule: white in light, the dark card colour in dark');
  const t1 = ruleOf(`${IDLE} .fnode.ended .ft1`);
  assert.equal(decl(t1, 'fill-opacity'), 'var(--idle-ink)'); assert.equal(decl(t1, 'font-weight'), '500', 'not bold (F3)');
  for (const s of ['.ft2', '.ft3', '.freview']) assert.equal(decl(ruleOf(`${IDLE} .fnode.ended ${s}`), 'fill-opacity'), '.8', s);
  for (const s of ['.fstrip', '.badge']) assert.equal(decl(ruleOf(`${IDLE} .fnode.ended ${s}`), 'fill-opacity'), 'var(--idle-line)', s);
});

test('DDI-T1 pending and skipped steps: a translucent white face (not an empty outline), the dashed border kept, skipped words full strength', () => {
  for (const st of ['s-pending', 's-skipped']) {
    const box = ruleOf(`${IDLE} .fnode.k-stage.${st} .fbox`);
    assert.equal(decl(box, 'fill'), 'var(--node)', `${st} face`); assert.equal(decl(box, 'fill-opacity'), 'var(--idle-fill)', `${st} face alpha`);
    assert.equal(decl(box, 'stroke-opacity'), 'var(--idle-line)', `${st} border alpha`); assert.equal(decl(box, 'stroke-dasharray'), null, `${st} keeps the dashes`);
    assert.equal(decl(ruleOf(`${IDLE} .fnode.k-stage.${st} .ft1`), 'fill-opacity'), 'var(--idle-ink)');
  }
  assert.match(ruleOf('.fnode.k-stage .fbox'), /stroke-dasharray:5 4/, 'the base step border stays dashed');
  assert.match(ruleOf('.fnode.k-stage.s-skipped .ft1'), /line-through/);
  assert.equal(decl(ruleOf(`${IDLE} .fnode.k-stage.s-skipped .fsword`), 'fill-opacity'), '1', 'SKIPPED BY stays full');
});

test('DDI-T1 blocked, focus and search-match borders and the BLOCKED sign come back to full strength on a faded card', () => {
  const full = RULES.filter((r) => decl(r.body, 'stroke-opacity') === '1').flatMap((r) => r.sels);
  for (const s of [`${IDLE} .fnode.blocked .fbox`, `${IDLE} .fnode.focus .fbox`, `${IDLE} .fnode:focus-visible .fbox`, `${IDLE} .fnode.match .fbox`])
    assert.ok(full.includes(s), `${s} restores stroke-opacity:1`);
  for (const s of ['.fwarn', '.fwarnmark', '.fblocked']) assert.ok(!RULES.some((r) => /var\(--idle-|fill-opacity/.test(r.body) && r.sels.some((x) => x.endsWith(s))), `${s} is never faded`);
});

// ---- legibility, from the page tokens ----
const hex = (h) => { h = h.replace('#', ''); if (h.length === 3) h = [...h].map((c) => c + c).join(''); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); };
const mix = (top, a, under) => top.map((c, i) => c * a + under[i] * (1 - a));
const lum = (c) => { const l = c.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2]; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const tok = (src, name) => { const m = new RegExp(`${name}:(#[0-9a-f]{6}|#[0-9a-f]{3})(?![0-9a-f])`, 'i').exec(src); assert.ok(m, `token ${name}`); return m[1]; };

test('DDI-T1 legibility in both themes: the faded title is at least 4.5:1 and the grey lines at least 3:1 over the faded face', () => {
  const act = ruleOf('.act');
  const a = { fill: Number(decl(act, '--idle-fill')), ink: Number(decl(act, '--idle-ink')) };
  assert.ok(a.fill > 0 && a.fill < 1 && a.ink > 0 && a.ink < 1, 'the face and title alphas are fractions: translucent, not solid');
  const [lightRoot, darkRoot] = [HTML.split('@media (prefers-color-scheme:dark)')[0], HTML.split('@media (prefers-color-scheme:dark)')[1]];
  const darkAct = RULES.find((r) => r.media?.includes('prefers-color-scheme:dark') && r.sels.includes('.act')).body;
  for (const [theme, page, card] of [['light', lightRoot, act], ['dark', darkRoot, darkAct]]) {
    const face = mix(hex(tok(card, '--node')), a.fill, hex(tok(card, '--stage')));
    const title = mix(hex(tok(page, '--ink')), a.ink, face);
    const grey = mix(hex(tok(page, '--muted')), 0.8, face);
    assert.ok(contrast(title, face) >= 4.5, `${theme} title ${contrast(title, face).toFixed(2)}:1`);
    assert.ok(contrast(grey, face) >= 3, `${theme} grey lines ${contrast(grey, face).toFixed(2)}:1`);
  }
});

// ---- DDI-T2 ----
test('DDI-T2 drawFlow puts the classes the fade hangs on: running active, ended agent ended, pending and skipped steps', () => {
  const doc = makeDocument(); const svg = doc.createElementNS(F.SVG, 'svg');
  const G = { nodes: [{ id: 'ask', kind: 'ask', label: 'ZZ probe T-0099', ticket: 'T-9099' }, { id: 'tk', kind: 'ticket', label: 'T-9099', ticket: 'T-9099' },
    { id: 'L', kind: 'lead', label: 'lead', model: 'claude-opus-5-5', colour: 'green', state: 'active', ticket: 'T-9099' },
    { id: 'E', kind: 'helper', label: 'ended', model: 'claude-sonnet-5-5', colour: 'blue', state: 'ended', ticket: 'T-9099' },
    { id: 'B', kind: 'helper', label: 'blocked', model: 'claude-sonnet-5-5', colour: 'blue', state: 'ended', blocked: true, ticket: 'T-9099' },
    { id: 'P', kind: 'stage', ticket: 'T-9099', loop: { role: 'test', round: null }, stage: { state: 'pending' }, label: 'test: pending' },
    { id: 'S', kind: 'stage', ticket: 'T-9099', loop: { role: 'run', round: 1 }, stage: { state: 'skipped', by: 'lead' }, label: 'run: skipped' }],
  edges: [['ask', 'tk'], ['tk', 'L'], ['L', 'E'], ['L', 'B'], ['L', 'P'], ['P', 'S']].map(([from, to]) => ({ from, to })) };
  F.drawFlow(svg, F.layoutFlow(G), { document: doc });
  const cls = (id) => svg.querySelectorAll('[data-node]').find((g) => g.dataset.node === id).getAttribute('class').split(/\s+/);
  assert.ok(cls('L').includes('active') && !cls('L').includes('ended'), 'running card');
  assert.ok(cls('E').includes('ended') && !cls('E').includes('active'), 'ended agent');
  assert.ok(cls('B').includes('ended') && cls('B').includes('blocked'), 'ended and blocked');
  assert.ok(cls('P').includes('k-stage') && cls('P').includes('s-pending'), 'pending step');
  assert.ok(cls('S').includes('k-stage') && cls('S').includes('s-skipped'), 'skipped step');
  for (const id of ['ask', 'tk']) assert.ok(!cls(id).includes('ended') && !cls(id).includes('active'), `${id} carries no state class (F2)`);
});

// ---- DDI-T12 / DDI-T13 (T-0094 W2) ----
test('DDI-T12 flow.css has no ".fnode.ended{opacity", no ".s-pending{opacity", and no opacity inside the ".act:not(.pastlive) .fnode.ended" rule; grayscale stays', () => {
  assert.doesNotMatch(CSS, /\.fnode\.ended\s*\{\s*opacity/, 'dead .fnode.ended opacity rule');
  assert.doesNotMatch(CSS, /\.s-pending\s*\{\s*opacity/, 'dead .s-pending opacity rule');
  assert.doesNotMatch(ruleOf(`${IDLE} .fnode.ended`), /(^|;)\s*opacity\s*:/, 'no opacity beside the grayscale');
  assert.match(ruleOf(`${IDLE} .fnode.ended`), /grayscale\(1\)/);
});

test('DDI-T13 the faded title over the bare stage is at least 4.5:1 in light and dark (title ink at --idle-ink over the stage)', () => {
  const act = ruleOf('.act');
  const ink = Number(decl(act, '--idle-ink')); assert.ok(ink > 0 && ink < 1, '--idle-ink is a fraction');
  const [lightRoot, darkRoot] = HTML.split('@media (prefers-color-scheme:dark)');
  const darkAct = RULES.find((r) => r.media?.includes('prefers-color-scheme:dark') && r.sels.includes('.act')).body;
  for (const [theme, page, card] of [['light', lightRoot, act], ['dark', darkRoot, darkAct]]) {
    const stage = hex(tok(card.includes('--stage') ? card : act, '--stage'));
    const title = mix(hex(tok(page, '--ink')), ink, stage);
    assert.ok(contrast(title, stage) >= 4.5, `${theme} ${contrast(title, stage).toFixed(2)}:1`);
  }
});

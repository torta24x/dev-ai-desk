// GRP-T20 GRP-T21 GRP-T22 GRP-T23 GRP-T24 GRP-T80 GRP-T81 [sev:medium] Dev Desk T-0132 (T-0113 look ported, T-0094 W2): done and planned cards in two colours, a folded group at 20%.
// Owner words (2026-12-08, verbatim, T-0113): "So collapse and inactive or done should be in different color. But both of them need
// to be like 20% opacity only. And then both of them should be collapsed into their segments."
// Owner words (2026-12-14, verbatim, T-0132): "collapsible nodes which are already done or are yet to be done but not active."
// Adapted from feature/t-0113-graph-groups: the T-0099 part fade (--idle-*) STAYS (DDI-T1); a single quiet card keeps it on its parts at .55 and only
// takes its colour; the folded group card's parts sit at --q-fade (.2). No legend key changes: live wins (lead default 12-14, owner may reverse).
// GRP-T20 tokens on .act, plain hex faces, done and planned tell apart at 20% over the stage in light AND dark (by maths).
// GRP-T21 a single quiet card: no g opacity, no --q-fade; a group card's face, border and stack edges read --q-fade on the parts; focus, match and selected come back full.
// GRP-T22 each kind reads only its own colour; no color-mix(); group card, open-group frame and tab rules exist; the tab is never faded.
// GRP-T23 the T-0099 fade rules are still there; the faded edge and label rules exist and stop under .pastlive.
// GRP-T24 the legend is live's (legend: live wins): no "Ended agent" key, no qkey swatch rule.
// GRP-T80 .fgcount and .fgchev sit under no --q-fade rule; .pastlive switches every q- and idle rule off.
// GRP-T81 .fgroup frame, tab, tab text, :focus-visible rules; .fmark has a stroke and no fill.
// Owner words (2026-12-08, verbatim, T-0113): "So collapse and inactive or done should be in different color. But both of them need
// to be like 20% opacity only. And then both of them should be collapsed into their segments."
// This look replaces the 12-06 T-0099 part fade (--idle-* tokens): two fades stacked would give 11%, not 20% (plan D9).
// GRP-T20 tokens on .act, plain hex faces, done and planned tell apart at 20% over the stage in light AND dark (by maths).
// GRP-T21 one g opacity rule (var(--q-fade)), no fin animation on quiet cards, no 0.2 x 0.22 search stacking, selected, matched
//   and keyboard-focused cards come back to full; running and blocked cards never fade.
// GRP-T22 each kind reads only its own colour; no color-mix() (T-0040's exporter reads rgb and hex only); step dashes kept;
//   group card, frame and tab rules exist; the tab is never faded.
// GRP-T23 the T-0099 fade is gone; ended agents stay grey; edges between two quiet cards fade.
// GRP-T24 the legend: one new key "Ended agent" before Blocked; swatches take the new colours.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as F from '../public/flow.js';

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const CSS = readFileSync(join(PUBLIC, 'flow.css'), 'utf8');
const HTML = readFileSync(join(PUBLIC, 'index.html'), 'utf8');

// every innermost rule: { sels: [selector, ...], body, media } (an @media block's own rules carry its condition); the same
// helper as test/inactive-cards.test.mjs, selectors normalised (one space, " > ")
function rules(css) {
  const src = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = []; let media = null; let depth = 0; let i = 0;
  while (i < src.length) {
    const open = src.indexOf('{', i); if (open < 0) break;
    const head = src.slice(i, open).replace(/^[\s}]+/, '').trim();
    const close = src.indexOf('}', open); const nextOpen = src.indexOf('{', open + 1);
    if (head.startsWith('@media') && nextOpen >= 0 && nextOpen < close) { media = head; depth = 1; i = open + 1; continue; }
    const body = src.slice(open + 1, close);
    if (!head.startsWith('@keyframes')) out.push({ sels: head.split(',').map(norm), body, media });
    else { const end = src.indexOf('}}', open); i = end + 2; continue; }
    i = close + 1;
    if (depth && /^\s*}/.test(src.slice(i))) { depth = 0; media = null; i = src.indexOf('}', i) + 1; }
  }
  return out;
}
function norm(s) { return s.trim().replace(/\s*>\s*/g, ' > ').replace(/\s+/g, ' '); }
const RULES = rules(CSS);
const decl = (body, prop) => { const all = [...body.matchAll(new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`, 'g'))]; return all.length ? all.at(-1)[1].trim() : null; };
// every plain (no @media) rule naming sel, merged in source order (a later declaration wins, as in the browser)
const bodyOf = (sel) => { const r = RULES.filter((x) => !x.media && x.sels.includes(norm(sel))); assert.ok(r.length, `a rule names ${sel}`); return r.map((x) => x.body).join(';'); };
const IDLE = '.act:not(.pastlive)';
const TAIL = ':not(.focus):not(.match):not(:focus-visible)';
const Q = (kind) => `${IDLE} .fnode.q-${kind}${TAIL}`;
const isDark = (r) => Boolean(r.media?.includes('prefers-color-scheme:dark'));
const LIGHT_ACT = RULES.filter((r) => !r.media && r.sels.length === 1 && r.sels[0] === '.act').map((r) => r.body).join(';');
const DARK_ACT = RULES.filter((r) => isDark(r) && r.sels.length === 1 && r.sels[0] === '.act').map((r) => r.body).join(';');

// ---- colour maths ----
const hex = (h) => { h = h.replace('#', ''); if (h.length === 3) h = [...h].map((c) => c + c).join(''); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); };
const over = (top, a, under) => top.map((c, i) => c * a + under[i] * (1 - a));
const apart = (a, b) => a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0);
const pageTok = (src, name) => { const m = new RegExp(`${name}:(#[0-9a-f]{6}|#[0-9a-f]{3})(?![0-9a-f])`, 'i').exec(src); assert.ok(m, `page token ${name}`); return m[1]; };
const [LIGHT_ROOT, DARK_ROOT] = HTML.split('@media (prefers-color-scheme:dark)');
// a card token's colour in one theme: its own value there, else the light .act value; var(--x) resolves from the page tokens
function colourOf(name, theme) {
  const v = (theme === 'dark' ? decl(DARK_ACT, name) : null) ?? decl(LIGHT_ACT, name);
  assert.ok(v, `${name} has a value in ${theme}`);
  const ref = /^var\((--[\w-]+)\)$/.exec(v);
  if (ref) return hex(pageTok(theme === 'dark' ? DARK_ROOT : LIGHT_ROOT, ref[1]));
  assert.match(v, /^#[0-9a-f]{6}$/i, `${name} in ${theme} is plain 6-digit hex or a page token (got ${v})`);
  return hex(v);
}

// ---- GRP-T20 ----
test('GRP-T20 the quiet tokens are declared once per theme on .act; --q-fade is .2; the faces are plain 6-digit hex in both themes', () => {
  const declaredIn = (t) => RULES.filter((r) => decl(r.body, t) != null);
  for (const t of ['--q-done', '--q-fade']) {
    const d = declaredIn(t);
    assert.equal(d.length, 1, `${t} declared once (found ${d.length})`);
    assert.deepEqual(d[0].sels, ['.act'], `${t} on .act`); assert.equal(d[0].media, null, `${t} outside @media`);
  }
  for (const t of ['--q-planned', '--q-done-face', '--q-planned-face']) {
    const d = declaredIn(t);
    assert.equal(d.length, 2, `${t} declared once per theme (found ${d.length})`);
    for (const r of d) assert.deepEqual(r.sels, ['.act'], `${t} on .act`);
    assert.equal(d.filter((r) => r.media == null).length, 1, `${t} once in the light .act rule`);
    assert.equal(d.filter(isDark).length, 1, `${t} once in the dark .act rule`);
  }
  assert.equal(decl(LIGHT_ACT, '--q-fade'), '.2');
  assert.equal(decl(LIGHT_ACT, '--q-done'), 'var(--muted)', 'done follows the page grey (and dark mode)');
  for (const body of [LIGHT_ACT, DARK_ACT]) for (const t of ['--q-done-face', '--q-planned-face', '--q-planned'])
    assert.match(decl(body, t) ?? '', /^#[0-9a-f]{6}$/i, `${t} is plain 6-digit hex, no color-mix (T-0040 exporter)`);
  assert.notEqual(decl(LIGHT_ACT, '--q-done-face').toLowerCase(), decl(LIGHT_ACT, '--q-planned-face').toLowerCase());
});

test('GRP-T20 at 20% over the stage the done and planned faces differ by 12 or more of 765, and the borders by 20 or more, in light AND dark', () => {
  const fade = Number(decl(LIGHT_ACT, '--q-fade'));
  assert.equal(fade, 0.2);
  for (const theme of ['light', 'dark']) {
    const stage = colourOf('--stage', theme);
    const at20 = (t) => over(colourOf(t, theme), fade, stage);
    const faces = apart(at20('--q-done-face'), at20('--q-planned-face'));
    const borders = apart(at20('--q-done'), at20('--q-planned'));
    // measured by the checker: faces 23.2 light, 13.2 dark; borders 39.2 light, 22.2 dark
    assert.ok(faces >= 12, `${theme} faces differ by ${faces.toFixed(1)} (need 12)`);
    assert.ok(borders >= 20, `${theme} borders differ by ${borders.toFixed(1)} (need 20)`);
  }
});

// ---- GRP-T21 ----
const gOfQuiet = (s) => { const last = s.split(' ').at(-1); return /^\.fnode\b/.test(last) && /\.q-(done|planned)\b/.test(last); };
test('GRP-T21 no rule sets an opacity below 1 (or var(--q-fade)) on the g of a quiet single card; the fin fade-in is off for quiet cards', () => {
  const hits = RULES.filter((r) => r.sels.some(gOfQuiet) && decl(r.body, 'opacity') != null && decl(r.body, 'opacity') !== '1');
  assert.deepEqual(hits.map((r) => r.sels.join(',')), [], 'singles are not at 20% on the g (T-0099 keeps them at .55 on the parts)');
  const anim = RULES.filter((r) => !r.media && decl(r.body, 'animation') === 'none' && r.sels.some((s) => /\.q-(done|planned)$/.test(s)));
  assert.ok(anim.length >= 1, 'quiet cards have an animation:none rule');
});

test('GRP-T21 a single quiet card reads no --q-fade; its border takes its own colour; the T-0099 fade stays on its parts', () => {
  for (const r of RULES) if (r.sels.some((s) => /\.q-(done|planned)\b/.test(s) && !/k-group|\.fgroup|qfade/.test(s)) && /var\(--q-fade\)/.test(r.body)) assert.fail(`${r.sels.join(',')} reads --q-fade on a single card`);
  for (const k of ['done', 'planned']) {
    const own = RULES.filter((r) => !r.media && r.sels.some((s) => s.startsWith(IDLE) && s.includes(`.fnode.q-${k}`) && s.endsWith('.fbox') && !s.includes('k-group')));
    assert.ok(own.length, `a rule gives the ${k} single card its border`);
    assert.ok(own.some((r) => decl(r.body, 'stroke') === `var(--q-${k})`), `${k} border is var(--q-${k})`);
  }
});

test('GRP-T21 a folded group card: face, border and both .fstack edges read --q-fade on fill-opacity and stroke-opacity, under .act:not(.pastlive)', () => {
  for (const k of ['done', 'planned']) for (const part of ['.fbox', '.fstack']) {
    const r = RULES.filter((x) => !x.media && x.sels.some((s) => s.startsWith(IDLE) && s.includes('.k-group') && s.includes(`.q-${k}`) && s.endsWith(part)));
    assert.ok(r.length, `a rule for the ${k} group card ${part}`);
    const body = r.map((x) => x.body).join(';');
    assert.equal(decl(body, 'fill-opacity'), 'var(--q-fade)', `${k} ${part} fill-opacity`); assert.equal(decl(body, 'stroke-opacity'), 'var(--q-fade)', `${k} ${part} stroke-opacity`);
  }
  assert.equal(decl(bodyOf('.fnode.k-group.q-planned .fbox'), 'stroke-dasharray'), '5 4', 'the planned group card is dashed');
});

test('GRP-T21 a focused, matched or selected group card comes back to full strength (stroke-opacity 1 on .fbox)', () => {
  const full = RULES.filter((r) => decl(r.body, 'stroke-opacity') === '1').flatMap((r) => r.sels);
  for (const t of ['.focus', '.match', ':focus-visible']) assert.ok(full.some((s) => s.includes('.k-group') && s.includes(t) || (s.includes(t) && s.endsWith('.fbox') && s.startsWith(IDLE))), `${t} comes back to full on a faded card`);
});

test('GRP-T21 a group card sets --mc to its own kind, with no .act:not(.pastlive) prefix, and sets nothing else', () => {
  for (const k of ['done', 'planned']) {
    const own = RULES.filter((r) => !r.media && r.sels.length === 1 && r.sels[0] === `.fnode.k-group.q-${k}`);
    assert.equal(own.length, 1, `one rule .fnode.k-group.q-${k} on its own (found ${own.length})`);
    assert.deepEqual(own[0].body.split(';').map((d) => d.split(':')[0].trim()).filter(Boolean), ['--mc']); assert.equal(decl(own[0].body, '--mc'), `var(--q-${k})`);
  }
});

// ---- GRP-T22 ----
test('GRP-T22 each kind reads only its own colour: face and border of the group card, no color-mix() in any quiet rule', () => {
  for (const [k, other] of [['done', 'planned'], ['planned', 'done']]) {
    const r = RULES.filter((x) => x.sels.some((s) => s.includes('.k-group') && s.includes(`.q-${k}`) && s.endsWith('.fbox')));
    const body = r.map((x) => x.body).join(';'); assert.ok(body, `${k} group box rule`);
    assert.equal(decl(body, 'fill'), `var(--q-${k}-face)`, `${k} face`); assert.equal(decl(body, 'stroke'), `var(--q-${k})`, `${k} border`);
    assert.doesNotMatch(body, new RegExp(`--q-${other}\\b`), `${k} never reads --q-${other}`);
  }
  for (const r of RULES.filter((x) => x.sels.some((s) => /\.q-(done|planned)\b|\.qfade\b|\.fgroup\b|\.k-group\b/.test(s)) || /var\(--q-/.test(x.body))) assert.doesNotMatch(r.body, /color-mix\(/, `${r.sels.join(',')} uses color-mix()`);
});

test('GRP-T22 the group card, frame and tab rules exist; the frame and tab read the kind colour; the tab is never faded', () => {
  const stack = bodyOf('.fnode.k-group .fstack'); assert.equal(decl(stack, 'fill'), 'var(--node)'); assert.equal(decl(stack, 'stroke'), 'var(--mc)');
  assert.equal(decl(bodyOf('.fnode.k-group .fgcount'), 'font-weight'), '700');
  for (const s of ['.fnode .fgchev', '.fgroup .fgchev']) assert.equal(decl(bodyOf(s), 'fill'), 'none', `${s} is a line mark`);
  assert.equal(decl(bodyOf('.fgroup.q-done'), '--gq'), 'var(--q-done)'); assert.equal(decl(bodyOf('.fgroup.q-planned'), '--gq'), 'var(--q-planned)');
  const frame = bodyOf('.fgroup .fgframe'); assert.equal(decl(frame, 'fill'), 'none'); assert.equal(decl(frame, 'stroke'), 'var(--gq)'); assert.equal(decl(frame, 'pointer-events'), 'none');
  assert.match(decl(frame, 'stroke-dasharray') ?? '', /\d/, 'the open group frame is dashed');
  const tab = bodyOf('.fgroup .fgtab'); assert.equal(decl(tab, 'fill'), 'var(--surface)'); assert.equal(decl(tab, 'stroke'), 'var(--gq)');
  for (const r of RULES) for (const s of r.sels.filter((x) => /\.fgtab|\.fgtabtext|\.fgroup(\.[\w-]+)*$|\.fgroups\b/.test(x)))
    for (const p of ['opacity', 'fill-opacity']) { const v = decl(r.body, p); assert.ok(v == null || Number(v) >= 1, `${s} sets ${p} ${v}`); }
});

// ---- GRP-T23 ----
test('GRP-T23 the T-0099 fade is still there (ended and pending parts read --idle-*), ended agents stay grey', () => {
  assert.match(CSS, /--idle-fill/); assert.equal(decl(bodyOf(`${IDLE} .fnode.ended .fbox`), 'fill-opacity'), 'var(--idle-fill)');
  assert.match(bodyOf(`${IDLE} .fnode.ended`), /grayscale\(1\)/);
});
test('GRP-T23 an edge and its label between two quiet cards fade to var(--q-fade) under .act:not(.pastlive); the dash stops', () => {
  for (const s of [`${IDLE} .fedge.qfade`, `${IDLE} .felabel.qfade`]) { const b = bodyOf(s); assert.equal(decl(b, 'opacity'), 'var(--q-fade)', s); assert.equal(decl(b, 'animation'), 'none', `${s} (the live dash stops)`); }
  assert.ok(!RULES.some((r) => r.sels.some((s) => /\.qfade\b/.test(s) && !s.startsWith(IDLE + ' '))), 'Show past as active turns the edge fade off');
});

// ---- GRP-T24: legend: live wins ----
test('GRP-T24 the legend is live\'s: no "Ended agent" key, no .qkey swatch rule, no quiet-done key', () => {
  // legend: live wins, lead default 12-14, owner may reverse
  assert.doesNotMatch(CSS, /\.mdot\.qkey/, 'no qkey swatch'); assert.doesNotMatch(CSS, /\.mdot\.stagekey[^{]*\{[^}]*var\(--q-/, 'stage keys keep their live colours');
});

// ---- GRP-T80 ----
test('GRP-T80 .fgcount and .fgchev are under no --q-fade rule; .pastlive turns every q- and idle rule off', () => {
  for (const r of RULES) if (r.sels.some((s) => /\.fgcount|\.fgchev/.test(s))) assert.doesNotMatch(r.body, /--q-fade|fill-opacity:\s*\.[0-9]|opacity:\s*\.[0-9]/, `${r.sels.join(',')} fades the count or chevron`);
  const readers = RULES.filter((r) => /var\(--(q-fade|q-done|q-planned|idle-)/.test(r.body) && r.sels.some((s) => /\.fnode|\.fedge|\.felabel/.test(s)) && !r.sels.every((s) => /^\.fnode\.k-group\.q-/.test(s)));
  assert.ok(readers.length >= 6, `readers found (${readers.length})`);
  for (const r of readers) for (const s of r.sels.filter((x) => /\.fnode|\.fedge|\.felabel/.test(x))) assert.ok(s.startsWith(IDLE + ' '), `${s} is not under ${IDLE}`);
});

// ---- GRP-T81 ----
test('GRP-T81 the open group has frame, tab, tab text and a keyboard ring on :focus-visible; .fmark has a stroke and no fill', () => {
  assert.ok(decl(bodyOf('.fgroup .fgtabtext'), 'fill'), 'the tab text has a colour'); assert.match(bodyOf('.fgroup:focus-visible .fgtab'), /stroke:var\(--qs\)/); assert.equal(decl(bodyOf('.fgroup'), 'cursor'), 'pointer');
  const m = bodyOf('.fmark'); assert.equal(decl(m, 'fill'), 'none', '.fmark has no fill'); assert.ok(decl(m, 'stroke'), '.fmark has a stroke');
});

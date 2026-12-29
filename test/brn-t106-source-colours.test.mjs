// BRN-T106 [sev:high] Dev Desk T-0392 (D16): the colours of the source band are readable, told apart and never a repo, category or status colour (public/branch-dial.css, tokens --bo-*).
// Owner words (2026-12-29, verbatim): "what branch have been just pulled from, right? Main, dev, any other feature branch, that should be clearly highlighted".
// Plan dial-plan-r1.md section 4 (the floors of its table), A9, A10 of the brief: no hue is free, so main, dev and six tints stand in lightness tiers of their own, and each has its word.
// Pages: night #101418, day #fbfcfd, warm #f7f1e6; day and warm read the light side of light-dark(), night the dark side. Status and brand colours are those of public/theme.css.
// BRN-T106 s1 every floor of the table of section 4 in three themes: main and dev and every tint 4.5 against the page; main and dev 2.0 apart in luminance; dev 0.10 from good, warn, critical, brand; every source 0.08 from every status,
//   repo and category colour; two sources 0.05 apart; the repo band (full colour, page-coloured name) 4.5 against the page; "not known" outline 3.0 and word 4.5.
// BRN-T106 s2 only --bo-* tokens are added; none equals a --bh*, --bc-* or status value; no colour literal in any rule of the band, the names and the chip.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CSS, THEME, INK, colourOf, contrast, dist, pageRgb, rgbOf, themeRgb, tokens } from './brn-band.mjs';

const THEMES = ['night', 'day', 'warm']; const css = CSS(); const bo = tokens('bo-', css); const SRC = ['--bo-main', '--bo-dev', ...[1, 2, 3, 4, 5, 6].map((i) => `--bo-t${i}`)]; const TINTS = SRC.slice(2);
const solid = (tok) => Object.fromEntries(Object.entries(tok).filter(([, v]) => { try { rgbOf(v.day, 'day'); rgbOf(v.night, 'night'); return !/\//.test(v.raw); } catch { return false; } }));
const bh = solid(tokens('bh', css)); const bc = Object.fromEntries(Object.entries(solid(tokens('bc-', css))).filter(([n]) => /^--bc-(feature|docs|fix|ci|design|other)$/.test(n))); // the six category colours (--bc-line and the tints with an alpha are no category)
const rgb = (tok, name, theme) => { assert.ok(tok[name], `${name} is declared in branch-dial.css`); return colourOf(tok[name], theme); };
const status = (theme) => ['good', 'warn', 'critical', 'brand'].map((k) => [k, themeRgb(theme, k)]);

test('BRN-T106 s1 the tokens exist: main, dev and six tints', () => { for (const n of SRC) assert.ok(bo[n], `${n} is declared in branch-dial.css`); assert.equal(bo['--bo-main'].raw, 'var(--text)', 'main is the text colour'); assert.equal(Object.keys(bh).length, 8, 'the eight repo hues are read'); assert.equal(Object.keys(bc).length, 6, 'the six category colours are read'); });
for (const theme of THEMES) {
  test(`BRN-T106 s1 ${theme}: main, dev and every tint read against the page; main and dev are told apart in grey`, () => {
    const page = pageRgb(theme); for (const n of SRC) assert.ok(contrast(rgb(bo, n, theme), page) >= 4.5, `${n} against the page: ${contrast(rgb(bo, n, theme), page).toFixed(2)}`);
    assert.ok(contrast(rgb(bo, '--bo-main', theme), rgb(bo, '--bo-dev', theme)) >= 2.0, `main against dev in luminance: ${contrast(rgb(bo, '--bo-main', theme), rgb(bo, '--bo-dev', theme)).toFixed(2)}`);
  });
  test(`BRN-T106 s1 ${theme}: no source is a status, repo or category colour, and no two sources are alike`, () => {
    const dev = rgb(bo, '--bo-dev', theme); for (const [k, c] of status(theme)) assert.ok(dist(dev, c) >= 0.10, `dev to ${k}: ${dist(dev, c).toFixed(3)}`);
    for (const n of SRC) { const c = rgb(bo, n, theme); for (const [k, s] of status(theme)) assert.ok(dist(c, s) >= 0.08, `${n} to ${k}: ${dist(c, s).toFixed(3)}`); for (const [m, t] of [...Object.entries(bh), ...Object.entries(bc)]) assert.ok(dist(c, colourOf(t, theme)) >= 0.08, `${n} to ${m}: ${dist(c, colourOf(t, theme)).toFixed(3)}`); }
    for (let i = 0; i < SRC.length; i++) for (let j = i + 1; j < SRC.length; j++) assert.ok(dist(rgb(bo, SRC[i], theme), rgb(bo, SRC[j], theme)) >= 0.05, `${SRC[i]} and ${SRC[j]}: ${dist(rgb(bo, SRC[i], theme), rgb(bo, SRC[j], theme)).toFixed(3)}`);
  });
  test(`BRN-T106 s1 ${theme}: the repo band in its full colour holds the page-coloured name; "not known" reads`, () => {
    const page = pageRgb(theme); for (const [n, t] of Object.entries(bh)) assert.ok(contrast(colourOf(t, theme), page) >= 4.5, `${n} against the page: ${contrast(colourOf(t, theme), page).toFixed(2)}`);
    assert.ok(contrast(themeRgb(theme, 'strong'), page) >= 3.0, 'the dotted outline'); assert.ok(contrast(themeRgb(theme, 'muted'), page) >= 4.5, 'the word "not known"'); assert.ok(contrast(rgbOf(INK[theme], theme), page) >= 4.5, 'the text colour (main)');
  });
}

test('BRN-T106 s2 only --bo-* tokens are added; no source equals a --bh*, --bc-* or status value in any theme', () => {
  assert.ok(Object.keys(bo).every((n) => /^--bo-(main|dev|t[1-6])$/.test(n)), `only the eight: ${Object.keys(bo)}`);
  for (const theme of THEMES) for (const n of TINTS.concat('--bo-dev')) { const c = rgb(bo, n, theme); for (const [m, t] of [...Object.entries(bh), ...Object.entries(bc)]) assert.ok(dist(c, colourOf(t, theme)) > 0.001, `${n} is ${m} in ${theme}`); for (const [k, s] of status(theme)) assert.ok(dist(c, s) > 0.001, `${n} is ${k}`); }
  assert.doesNotMatch(css.match(/--bo-dev\s*:[^;]+;/)?.[0] ?? '', /var\(--status/, 'dev is no status colour'); for (const n of SRC.slice(1)) assert.doesNotMatch(bo[n]?.raw ?? '', /var\(--(status|bh|bc)/, n);
});
test('BRN-T106 s2 no colour literal in any rule of the band, the names, the chip or the centre name', () => {
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => /brorg|brrepochip|brbandname|brhubrepo|brrim/.test(m[1]));
  assert.ok(rules.length >= 5, 'the css has rules for them');
  for (const [, sel, body] of rules) { assert.doesNotMatch(body, /#[0-9a-fA-F]{3,8}\b/, `${sel.trim()}: a hex colour`); assert.doesNotMatch(body, /\b(rgb|rgba|hsl|oklch|oklab)\(/, `${sel.trim()}: a colour function`); assert.doesNotMatch(body, /\b(?:white|black|red|green|blue|gray|grey)\b/, `${sel.trim()}: a colour word`); }
});
test('BRN-T106 s2 each kind of segment is painted by the tokens of this ticket and the words stand on them in the page colour', () => {
  const body = (re) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => re.test(m[1])).map((m) => m[2]).join(';');
  assert.match(body(/brorgseg\[data-src="main"\]/), /var\(--bo-main\)/); assert.match(body(/brorgseg\[data-src="dev"\]/), /var\(--bo-dev\)/); assert.match(body(/brorgseg\[data-src="branch"\]/), /var\(--bo-t\)/);
  assert.match(body(/brorgseg\[data-sure="guessed"\]/), /fill:\s*var\(--g-pg\)/); assert.match(body(/brorgseg\[data-sure="guessed"\]/), /stroke-dasharray:\s*4 3/); assert.match(body(/brorgseg\[data-src="none"\]/), /stroke-dasharray:\s*1 3/);
});

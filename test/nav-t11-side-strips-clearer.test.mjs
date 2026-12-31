// NAV-T11 [sev:mid] Dev Desk T-0402 (D22): the strips at the screen edges are bigger, tinted and edged.
// Owner words (2026-12-31, verbatim): "CI and activities on left and right side should have a slightly bigger text ... slight color variation, so that it is visible that there are these columns"
// NAV-T11 s1 the css of .sidetab holds the tint, edge, 17 px size, weight 600; no hex colour.
// NAV-T11 s2 --text on the tint reaches contrast 4.5 in dark, light and warm.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const DIR = new URL('../public/', import.meta.url), strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');
const ui = strip(readFileSync(new URL('ui.css', DIR), 'utf8')), theme = strip(readFileSync(new URL('theme.css', DIR), 'utf8'));
const rule = (sel) => ui.split('}').map((b) => b.split('{')).filter(([s, b]) => b !== undefined && s.trim() === sel).map(([, b]) => b).join(';');

test('NAV-T11 s1 .sidetab css', () => {
  assert.match(ui, /--strip-tint:\s*color-mix\(in srgb,\s*var\(--brand\) 14%,\s*var\(--surface\)\)/);
  assert.match(ui, /--strip-tint-hover:\s*color-mix\(in srgb,\s*var\(--brand\) 24%,\s*var\(--surface\)\)/);
  const base = rule('.sidetab'); assert.match(base, /background:\s*var\(--strip-tint\)/); assert.match(base, /border:\s*1px solid var\(--border-strong\)/);
  assert.match(base, /font-size:\s*var\(--fs-lg\)/); assert.match(base, /font-weight:\s*600/); assert.match(base, /color:\s*var\(--text\)/);
  assert.match(rule('.sidetab:hover'), /--strip-tint-hover/); assert.match(rule('.sidetab:hover'), /border-color:\s*var\(--brand\)/); assert.match(rule('.sidetab:active'), /--sel-tint/);
  const all = ['.sidetab', '.sidetab:hover', '.sidetab:active'].map(rule).join(';'); assert.doesNotMatch(all, /#[0-9a-fA-F]{3,8}\b/); assert.doesNotMatch(ui, /\[data-theme[^\]]*\]\s*\.sidetab/);
});

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255), lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const lum = (rgb) => 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
const mix = (a, b, pa) => a.map((v, i) => v * pa + b[i] * (1 - pa));
test('NAV-T11 s2 contrast of --text on the tint', () => {
  const blocks = { dark: /:root,\s*:root\[data-theme="dark"\]\s*\{([^}]*)\}/, light: /:root\[data-theme="light"\]\s*\{([^}]*)\}/, warm: /:root\[data-theme="warm"\]\s*\{([^}]*)\}/ };
  for (const [name, re] of Object.entries(blocks)) {
    const b = theme.match(re)?.[1]; assert.ok(b, name); const v = (k) => b.match(new RegExp(`--${k}:\\s*(#[0-9a-fA-F]{6})`))[1];
    const hi = mix(hex(v('brand')), hex(v('surface')), 0.24), lo = mix(hex(v('brand')), hex(v('surface')), 0.14);
    for (const t of [hi, lo]) { const a = lum(hex(v('text'))), c = lum(t), r = (Math.max(a, c) + 0.05) / (Math.min(a, c) + 0.05); assert.ok(r >= 4.5, `${name} ${r.toFixed(2)}`); }
  }
});

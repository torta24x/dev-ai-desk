// SHIP-T08 [sev:med] Dev Desk ship 12-16: the r14 flow chip ("Flow: Medium", T-0122) stays readable under T-0120 ui.css.
// Owner words (12-16): "Compplete all pending task for dev desk from the baord , quick , mass agents , ci and deploy".
// §1 The chip is span.fswlabel.fswchip. ui.css (loaded after flowswitch.css) sets #flowSw .fswlabel colour to the muted
//    text, so the chip drew grey #a3abb6 on violet #a79cff (about 1.1:1, measured in the 1920 preview).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const PUB = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');
const ui = strip(readFileSync(join(PUB, 'ui.css'), 'utf8'));
const theme = strip(readFileSync(join(PUB, 'theme.css'), 'utf8'));
const decl = (body, prop) => new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`).exec(body)?.[1]?.trim();
const rules = [...ui.matchAll(/([^{}]+)\{([^}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2], at: m.index }));
const lum = (hex) => { const v = hex.replace('#', '').match(/../g).map((h) => parseInt(h, 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const tokenIn = (block, name) => new RegExp(`${name}\\s*:\\s*(#[0-9a-fA-F]{6})`).exec(block)?.[1];
const blocks = [...theme.matchAll(/([^{}]+)\{([^}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));

test('SHIP-T08 §1 ui.css colours #flowSw .fswchip after .fswlabel, with a pair that passes 4.5:1 in both themes', () => {
  // Δ 2027-01-02 (T-0449, C5): the chip is the one button [data-flow-chip] ("`<button ... data-flow-chip ...>`"); its rule names #flowSw and data-flow-chip. Same contrast question.
  const chipSel = (s) => s.includes('#flowSw') && (s.includes('.fswchip') || s.includes('data-flow-chip')) && /* C5 names no class: the button keeps .fswchip */ !s.includes(':hover');
  const label = rules.filter((r) => r.sel.split(',').some((s) => s.trim() === '#flowSw .fswlabel')).at(-1);
  const chip = rules.filter((r) => r.sel.split(',').some((s) => chipSel(s.trim())) && /color\s*:/.test(r.body)).at(-1);
  assert.ok(chip, 'a #flowSw [data-flow-chip] rule with a colour in ui.css');
  assert.ok(!label || chip.at > label.at, 'chip rule after the label rule');
  const fg = /^var\((--[\w-]+)\)$/.exec(decl(chip.body, 'color') ?? '')?.[1];
  const bg = /^var\((--[\w-]+)\)$/.exec(decl(chip.body, 'background') ?? decl(chip.body, 'background-color') ?? '')?.[1];
  assert.ok(fg && bg, 'colour and background are tokens');
  const alias = (b, n) => tokenIn(b, n) ?? (n === '--mac' ? tokenIn(b, '--violet') : undefined);
  for (const sel of [':root', ':root[data-theme="light"]']) {
    const b = blocks.filter((x) => x.sel.split(',').map((s) => s.trim()).includes(sel)).map((x) => x.body).join(';');
    const f = alias(b, fg), k = alias(b, bg);
    assert.ok(f && k, `${sel} defines ${fg} and ${bg}`);
    assert.ok(ratio(f, k) >= 4.5, `${sel}: ${f} on ${k} = ${ratio(f, k).toFixed(2)}`);
  }
});

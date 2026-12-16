// DSK-T01 DSK-T02 [sev:high] Dev Desk T-0120: public/theme.css, the dark and light token sets (contrast, names, scale, legacy aliases, scope).
// Plan: scratch/desk-land/t0120-plan-r1.md sections 1.1-1.5 and 1.9; corrections C11, C22 in t0120-check-r1.md.
// DSK-T01 WCAG 2.x contrast of text, UI and model-badge pairs, both themes. DSK-T02 token names, scale, aliases, per-theme re-sets, no stray selector.
// Seam: public/theme.css read as text; public/dual.css, flow.css, chainflow.css, usage.css read as text for the custom properties they set.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(join(ROOT, f), 'utf8');
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');

// ---------- helpers ----------
// Parse `selector-list { --a: v; b: c }` blocks. Returns [{ sels: [..], decls: Map }]. Nested blocks (@media) are not understood on purpose: a test below forbids @media.
const parseBlocks = (css) => {
  const out = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(stripComments(css)))) {
    const sels = m[1].split(',').map((s) => s.trim().replace(/\s+/g, ' ')).filter(Boolean);
    const decls = new Map();
    for (const d of m[2].split(';')) {
      const i = d.indexOf(':');
      if (i < 0) continue;
      const k = d.slice(0, i).trim();
      if (k) decls.set(k, d.slice(i + 1).trim());
    }
    out.push({ sels, decls });
  }
  return out;
};
// Merge the declarations of every block whose selector list contains exactly this selector.
const blockFor = (blocks, sel) => {
  const map = new Map();
  for (const b of blocks) if (b.sels.includes(sel)) for (const [k, v] of b.decls) map.set(k, v);
  return map;
};
const resolve = (val, vars, depth = 0) => {
  if (depth > 8) return val;
  return val.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*([^)]*))?\)/g, (_, name, fb) => {
    if (vars.has(name)) return resolve(vars.get(name), vars, depth + 1);
    return fb !== undefined ? resolve(fb.trim(), vars, depth + 1) : `var(${name})`;
  });
};
const parseColor = (str) => {
  const s = str.trim();
  let m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s);
  if (m) {
    let h = m[1];
    if (h.length === 3) h = [...h].map((c) => c + c).join('');
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: 1 };
  }
  m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(s);
  if (m) return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] };
  return null;
};
const over = (fg, bg) => ({
  r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a), a: 1,
});
const lum = ({ r, g, b }) => {
  const f = (c) => { const x = c / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const contrast = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

// ---------- the file ----------
const THEME = read('public/theme.css');
const blocks = parseBlocks(THEME);
const DARK_SEL = ':root, :root[data-theme="dark"]'.split(',').map((s) => s.trim());
const darkBlock = () => {
  const map = new Map();
  for (const b of blocks) if (DARK_SEL.every((s) => b.sels.includes(s))) for (const [k, v] of b.decls) map.set(k, v);
  return map;
};
const lightOnly = () => blockFor(blocks, ':root[data-theme="light"]');
const themes = () => {
  const dark = darkBlock();
  assert.ok(dark.size > 0, 'theme.css has a ":root, :root[data-theme=\\"dark\\"]" block');
  const light = new Map([...dark, ...lightOnly()]);
  assert.ok(lightOnly().size > 0, 'theme.css has a ":root[data-theme=\\"light\\"]" block');
  const dualD = blockFor(blocks, 'html .dual'), dualL = blockFor(blocks, 'html[data-theme="light"] .dual');
  const actD = blockFor(blocks, 'html .act'), actL = blockFor(blocks, 'html[data-theme="light"] .act');
  return {
    dark: { vars: new Map([...dark, ...dualD, ...actD]), dual: dualD, act: actD },
    light: { vars: new Map([...light, ...dualD, ...dualL, ...actD, ...actL]), dual: dualL, act: actL },
  };
};
const colorOf = (vars, name, over_) => {
  const raw = vars.get(name);
  assert.ok(raw !== undefined, `token ${name} is defined`);
  const c = parseColor(resolve(raw, vars));
  assert.ok(c, `token ${name} resolves to a colour (got "${raw}")`);
  return c;
};
// color-mix(in srgb, var(--brand) P%, transparent) = brand at alpha P over the surface.
const tintOver = (vars, surface) => {
  const raw = vars.get('--sel-tint');
  assert.ok(raw, 'token --sel-tint is defined');
  const m = /color-mix\(\s*in srgb\s*,\s*(.+?)\s+(\d+(?:\.\d+)?)%\s*,\s*transparent\s*\)/.exec(raw);
  assert.ok(m, `--sel-tint is color-mix(in srgb, <colour> P%, transparent) (got "${raw}")`);
  const base = parseColor(resolve(m[1], vars));
  assert.ok(base, `--sel-tint colour resolves (got "${m[1]}")`);
  return over({ ...base, a: +m[2] / 100 }, surface);
};

test('DSK-T01 contrast: text, UI and model-badge pairs pass WCAG in dark and light', () => {
  const T = themes();
  const SURF = ['--bg', '--surface', '--surface-2', '--surface-raised'];
  const TEXT = ['--text', '--text-muted', '--brand', '--violet', '--status-good', '--status-warn', '--status-critical', '--m-fable', '--m-opus', '--m-other', '--m-haiku'];
  const UI = ['--border-strong', '--focus-ring'];
  const rows = [], fails = [];
  const check = (theme, fgName, bgName, fg, bg, need) => {
    const ratio = contrast(fg, bg);
    rows.push({ theme, token: fgName, surface: bgName, ratio: +ratio.toFixed(2), need });
    if (ratio < need) fails.push(`${theme} ${fgName} on ${bgName}: ${ratio.toFixed(2)} needed ${need}`);
  };
  for (const [theme, t] of Object.entries(T)) {
    const v = t.vars;
    const surf = Object.fromEntries(SURF.map((s) => [s, colorOf(v, s)]));
    for (const tok of TEXT) for (const s of SURF) check(theme, tok, s, colorOf(v, tok), surf[s], 4.5);
    const ink = colorOf(v, '--brand-ink');
    check(theme, '--brand-ink', '--brand', ink, colorOf(v, '--brand'), 4.5);
    for (const m of ['--m-fable', '--m-opus', '--m-other', '--m-haiku']) {
      const fromDual = t.dual.get(m) ?? v.get(m);
      const mc = parseColor(resolve(fromDual, v));
      assert.ok(mc, `${theme} ${m} resolves (got "${fromDual}")`);
      check(theme, '--brand-ink', m, ink, mc, 4.5);
    }
    for (const base of ['--surface', '--surface-2']) {
      const sel = tintOver(v, surf[base]);
      for (const tok of ['--text', '--text-muted']) check(theme, tok, `--sel-tint over ${base}`, colorOf(v, tok), sel, 4.5);
    }
    for (const tok of UI) for (const s of SURF) check(theme, tok, s, colorOf(v, tok), surf[s], 3.0);
    const edge = t.act.get('--edge');
    assert.ok(edge, `${theme}: --edge is set on the .act block`);
    check(theme, '--edge', '--stage', parseColor(resolve(edge, v)), parseColor(resolve(t.act.get('--stage'), v)), 3.0);
  }
  console.log('DSK-T01 contrast table (theme | token | surface | ratio | needed)');
  for (const r of rows) console.log(`  ${r.theme.padEnd(5)} ${r.token.padEnd(18)} ${r.surface.padEnd(26)} ${String(r.ratio).padStart(6)}  >= ${r.need}`);
  assert.deepEqual(fails, [], `contrast failures:\n${fails.join('\n')}`);
});

// ---------- DSK-T02 ----------
const COLOUR_NAMES = ['--bg', '--surface', '--surface-2', '--surface-raised', '--border', '--border-strong', '--text', '--text-muted',
  '--brand', '--brand-ink', '--focus-ring', '--violet', '--status-good', '--status-warn', '--status-critical', '--sel-tint', '--hover-tint', '--scrim'];
const TOKEN_NAMES = [...COLOUR_NAMES, '--font-sans', '--font-mono', '--elev-1', '--elev-2', '--elev-3',
  '--fs-xs', '--fs-sm', '--fs-row', '--fs-base', '--fs-lg', '--fs-title',
  '--sp-1', '--sp-2', '--sp-3', '--sp-4', '--sp-5', '--sp-6', '--sp-8', '--radius-sm', '--radius', '--radius-lg',
  '--ctl', '--ctl-sm', '--row', '--t-fast', '--t-base', '--t-slow', '--ease'];

test('DSK-T02 names: every plan token is defined in dark; light defines the same colour names', () => {
  const dark = darkBlock();
  const missing = TOKEN_NAMES.filter((n) => !dark.has(n));
  assert.deepEqual(missing, [], `dark block misses: ${missing.join(' ')}`);
  const light = lightOnly();
  const missingL = COLOUR_NAMES.filter((n) => !light.has(n));
  assert.deepEqual(missingL, [], `light block misses colour names: ${missingL.join(' ')}`);
  for (const n of ['--elev-1', '--elev-2', '--elev-3']) assert.ok(light.has(n), `light block sets ${n}`);
});

test('DSK-T02 legacy aliases are var() of the new names', () => {
  const dark = darkBlock();
  const alias = { '--line': '--border', '--ink': '--text', '--muted': '--text-muted', '--qs': '--brand', '--mac': '--violet',
    '--star': '--status-warn', '--warn': '--status-critical', '--f': '--font-sans', '--m': '--font-mono' };
  for (const [old, now] of Object.entries(alias)) {
    assert.ok(dark.has(old), `legacy alias ${old} present`);
    assert.match(dark.get(old), new RegExp(`^var\\(\\s*${now}\\s*\\)$`), `${old} is var(${now}), got "${dark.get(old)}"`);
  }
});

test('DSK-T02 sizes, scale, spacing, radius, motion, color-scheme', () => {
  const d = darkBlock();
  const eq = (name, want) => assert.equal((d.get(name) ?? '').replace(/\s+/g, ' ').trim(), want, `${name} is ${want}`);
  eq('--ctl', '32px'); eq('--ctl-sm', '28px'); eq('--row', '40px');
  const fs = { xs: 10, sm: 11, row: 12, base: 13, lg: 15, title: 18 };
  for (const [k, n] of Object.entries(fs)) eq(`--fs-${k}`, `calc(${n}px + var(--fs-bump))`);
  const sp = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32 };
  for (const [k, n] of Object.entries(sp)) eq(`--sp-${k}`, `${n}px`);
  eq('--radius-sm', '4px'); eq('--radius', '6px'); eq('--radius-lg', '10px');
  eq('--t-fast', '100ms'); eq('--t-base', '150ms'); eq('--t-slow', '200ms');
  assert.equal(d.get('color-scheme'), 'dark', 'dark block has color-scheme: dark');
  assert.equal(lightOnly().get('color-scheme'), 'light', 'light block has color-scheme: light');
  const defined = blocks.some((b) => [...b.decls.keys()].includes('--fs-bump'));
  assert.equal(defined, false, '--fs-bump is NOT defined in theme.css (index.html owns it)');
});

// Custom properties the old files set on .dual / .act / .usage (read from their text, so a new one is caught).
// Layout numbers such as --dual-gap are not theme tokens: only colour values (hex, rgb, rgba, var) must be re-set per theme.
const isColourValue = (v) => /^(#[0-9a-f]{3,8}|rgba?\(|var\()/i.test(v.trim());
const oldProps = () => {
  const want = { dual: new Set(), act: new Set(), usage: new Set() };
  for (const f of ['public/dual.css', 'public/flow.css', 'public/chainflow.css', 'public/usage.css']) {
    const css = stripComments(read(f)).replace(/@media[^{]*\{([^{}]*\{[^{}]*\})\s*\}/g, '$1');
    for (const b of parseBlocks(css)) {
      for (const sel of b.sels) {
        const cls = ['dual', 'act', 'usage'].find((c) => sel === `.${c}`);
        if (!cls) continue;
        for (const [k, v] of b.decls) if (k.startsWith('--') && isColourValue(v)) want[cls].add(k);
      }
    }
  }
  return want;
};

test('DSK-T02 every custom property of .dual / .act / .usage is re-set per theme', () => {
  const want = oldProps();
  for (const c of ['dual', 'act', 'usage']) assert.ok(want[c].size > 0, `found custom properties on .${c} in the old css`);
  for (const [c, props] of Object.entries(want)) {
    const dk = blockFor(blocks, `html .${c}`), lt = blockFor(blocks, `html[data-theme="light"] .${c}`);
    for (const p of props) {
      assert.ok(dk.has(p), `theme.css re-sets ${p} under "html .${c}"`);
      assert.ok(lt.has(p), `theme.css re-sets ${p} under "html[data-theme=\\"light\\"] .${c}"`);
    }
  }
});

test('DSK-T02 theme.css holds no selector outside the allowed list and no @media', () => {
  assert.ok(!/@media/.test(stripComments(THEME)), 'no @media in theme.css');
  const allowed = new Set([':root', ':root[data-theme="dark"]', ':root[data-theme="light"]', ':root[data-theme="warm"]',
    // Δ 2026-12-16 (ship): sysmain = the r14 System page scope (T-0122/T-0134), pinned per theme by SHIP-T07
    ...['dual', 'act', 'usage', 'sysmain'].flatMap((c) => [`html .${c}`, `html[data-theme="light"] .${c}`, `html[data-theme="warm"] .${c}`])]);
  const bad = blocks.flatMap((b) => b.sels).filter((s) => !allowed.has(s));
  assert.deepEqual(bad, [], `selectors not allowed in theme.css: ${bad.join(' | ')}`);
  assert.ok(blocks.length >= 3, 'theme.css has its blocks');
});

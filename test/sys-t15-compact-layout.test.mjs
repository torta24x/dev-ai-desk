// SYS-T15 [sev:med] Dev Desk T-0171: compact Machines layout pins (public/system.css, sysusage.css, sysusage.js, index.html text).
// Owner words (2026-12-21, verbatim): "use public ip only for qserver information transmission, make this as a service on
// mac to check and send at lower frequency lets say 1 min with manual refresh option on dev desk, also make the qserver
// and mac system information 50% smaller in height and 30% by width to accommodate account usage information to the right"
// Δ 2026-12-21 (T-0171, owner: "50% smaller in height and 30% by width to accommodate account usage information to the right"):
// plan r1 section 4.4 + check r1 A1. The geometry itself (px at 1920x1080) is SYS-T16 in the e2e; these are the CSS pins.
// SYS-T15 a --sys-pane-h declared once, inside clamp() with a vh share; --sys-slot-h gone.
// SYS-T15 b .sysmain.syscompact grid of thirds: machines two, usage one; .sysslots display contents; usage slot column 3 rows 2-3; tokens column 1 row 3.
// Δ 2026-12-22 (T-0171 join with T-0218: the start layout stands on the edges of the 12-column card grid, so the first drag moves no card):
//            old: 70fr / 30fr and a 32px strip row; new: three equal columns (67 / 33) and a 28px strip row.
// SYS-T15 c .sysprocwrap overflow auto, min-height 4 rows (not 9); cores 6 columns x 14 px.
// SYS-T15 d no width media rule; every font size on --fs-bump (system.css and sysusage.css).
// SYS-T15 e sysusage.js USAGE_REFRESH_MS still 10000 (A1); system.css has no --sys-slot-h.
// SYS-T15 f index.html: mountSystem gets onRefresh wired to sysUsage.refresh(); one watching function still.
// SYS-T15 g every class placed in the grid: .sysstrip, .syserr span both columns; .sysgrid column 1 row 2,
//            two equal panes; grid rows 28px, var(--sys-pane-h), 1fr, auto.
// SYS-T15 h (review r1 finding 3) .sysoff (desk off, or no machines) sits where the panes go: row 2, columns 1 and 2,
//            not auto-placed to row 4 under the tokens card. Δ 2026-12-22 (T-0171 r1): .sysoff left g's span list.
// Red before: system.css has no .syscompact, no --sys-pane-h and still --sys-slot-h; index.html has no onRefresh.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const CSS = read('public/system.css').replace(/\/\*[\s\S]*?\*\//g, '');
const UCSS = read('public/sysusage.css').replace(/\/\*[\s\S]*?\*\//g, '');
const HTML = read('public/index.html');
const one = (s) => String(s).replace(/\s+/g, ' ');
const norm = (v) => String(v).trim().replace(/\s+/g, ' ').replace(/\s*,\s*/g, ',').replace(/\(\s+/g, '(').replace(/\s+\)/g, ')');

// The rules of a sheet outside @media (the dark-scheme rule only swaps colours), in source order.
// Each rule: { sels: [selector...], decls: Map(prop -> value), order }.
function rules(css) {
  const out = []; let order = 0;
  const flatCss = css.replace(/@(?:media|container)[^{]*\{((?:[^{}]*\{[^{}]*\})*)[^{}]*\}/g, ''); // drop @media and @container blocks
  for (const m of flatCss.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sels = m[1].split(',').map((s) => s.trim()).filter(Boolean);
    const decls = new Map();
    for (const d of m[2].split(';')) { const i = d.indexOf(':'); if (i > 0) decls.set(d.slice(0, i).trim().toLowerCase(), d.slice(i + 1).trim()); }
    out.push({ sels, decls, order: order++ });
  }
  return out;
}
const spec = (sel) => (sel.match(/#/g) ?? []).length * 100 + (sel.replace(/::[\w-]+/g, '').match(/[.[]|:(?!:)/g) ?? []).length * 10 + (sel.match(/(^|[\s>+~])[a-z]+/gi) ?? []).length;
// The value the cascade gives prop on an element of class cls (the last compound of the selector names .cls), ignoring
// :hover / :focus / :disabled selectors and [hidden] guards. Highest specificity wins, then the later rule.
function computed(css, cls, prop) {
  let best = null;
  for (const r of rules(css)) {
    if (!r.decls.has(prop)) continue;
    for (const sel of r.sels) {
      if (/:(hover|focus|focus-visible|active|disabled)\b|\[hidden\]/.test(sel)) continue; // state rules and the [hidden] guard
      const last = sel.split(/[\s>+~]+/).filter(Boolean).at(-1) ?? '';
      if (!new RegExp(`\\.${cls}(?![\\w-])`).test(last)) continue;
      const s = spec(sel);
      if (!best || s > best.s || (s === best.s && r.order >= best.order)) best = { s, order: r.order, v: r.decls.get(prop), sel };
    }
  }
  return best?.v == null ? null : norm(best.v);
}
// The compact root: a selector whose last compound holds both .sysmain and .syscompact (or .syscompact alone).
const rootVal = (prop) => computed(CSS, 'syscompact', prop);
// Split a grid track list at its top-level spaces.
const tracks = (v) => { const out = []; let depth = 0; let cur = ''; for (const ch of String(v ?? '')) { if (ch === '(') depth += 1; if (ch === ')') depth -= 1; if (ch === ' ' && depth === 0) { if (cur) out.push(cur); cur = ''; } else cur += ch; } if (cur) out.push(cur); return out; };
const expand = (v) => { const m = /^repeat\((\d+),(.+)\)$/.exec(norm(v ?? '')); return m ? Array.from({ length: Number(m[1]) }, () => m[2]) : tracks(norm(v ?? '')); };
// "1 / -1" spans every column of the grid.
const spansBoth = (v) => /^1\/-1$/.test(String(v ?? '').replace(/\s+/g, ''));
const startOf = (v) => Number(/^(\d+)/.exec(String(v ?? '').trim())?.[1] ?? NaN);
const pxOf = (v) => { const s = String(v ?? '').replace(/\s+/g, ''); let m;
  if ((m = /^(\d+(?:\.\d+)?)px$/.exec(s))) return Number(m[1]);
  if ((m = /^calc\((\d+(?:\.\d+)?)px\*(\d+(?:\.\d+)?)\)$/.exec(s))) return Number(m[1]) * Number(m[2]);
  if ((m = /^calc\((\d+(?:\.\d+)?)\*(\d+(?:\.\d+)?)px\)$/.exec(s))) return Number(m[1]) * Number(m[2]);
  return NaN; };

// ---- a ----
test('SYS-T15 a system.css: --sys-pane-h declared once, a clamp() with a vh share; --sys-slot-h gone', () => {
  const decl = [...CSS.matchAll(/--sys-pane-h\s*:\s*([^;}]+)/g)];
  assert.equal(decl.length, 1, '--sys-pane-h declared exactly once');
  assert.match(decl[0][1].trim(), /^clamp\([^,]+,[^,]*\d+(\.\d+)?vh[^,]*,[^,]+\)$/, `clamp(min, <n>vh, max): ${decl[0][1]}`);
  assert.ok(/var\(--sys-pane-h\)/.test(CSS), '--sys-pane-h is used');
  assert.doesNotMatch(CSS, /--sys-slot-h/, 'no --sys-slot-h left (declared or used)');
});

// ---- b ----
test('SYS-T15 b .sysmain.syscompact is a grid of thirds; .sysslots display contents; usage slot column 3 rows 2-3; tokens slot column 1 row 3', () => {
  assert.ok(/\.sysmain\.syscompact|\.syscompact\.sysmain/.test(CSS), 'a .sysmain.syscompact rule');
  assert.equal(rootVal('display'), 'grid', 'compact root display grid');
  assert.deepEqual(expand(rootVal('grid-template-columns')), ['minmax(0,1fr)', 'minmax(0,1fr)', 'minmax(0,1fr)'], `columns: ${rootVal('grid-template-columns')}`);
  const gap = rootVal('gap') ?? rootVal('column-gap'); assert.ok(gap && /\b16px\b/.test(gap), `gap 16px: ${gap}`);
  assert.equal(computed(CSS, 'sysslots', 'display'), 'contents', '.sysslots display contents');
  const u = { col: computed(CSS, 'sysslot-usage', 'grid-column'), row: computed(CSS, 'sysslot-usage', 'grid-row') };
  assert.equal(startOf(u.col), 3, `usage slot in column 3: ${u.col}`);
  assert.match(String(u.row).replace(/\s+/g, ''), /^2\/(4|span2)$/, `usage slot rows 2 to 3 (full height on the right): ${u.row}`);
  const t = { col: computed(CSS, 'sysslot-tokens', 'grid-column'), row: computed(CSS, 'sysslot-tokens', 'grid-row') };
  assert.equal(startOf(t.col), 1, `tokens slot in column 1: ${t.col}`);
  assert.equal(startOf(t.row), 3, `tokens slot in row 3, under the panes: ${t.row}`);
  assert.ok(!/span/.test(String(t.row)), 'tokens slot is one row');
});

// ---- c ----
test('SYS-T15 c .sysprocwrap scrolls inside with min-height 4 rows (was 9); cores 6 columns of 14 px rows', () => {
  const ov = computed(CSS, 'sysprocwrap', 'overflow') ?? computed(CSS, 'sysprocwrap', 'overflow-y');
  assert.equal(ov, 'auto', `.sysprocwrap overflow auto: ${ov}`);
  // Row height = the last height given to the table cells (".sysprocs td" in any selector list).
  const cellH = [...CSS.matchAll(/([^{}]*\.sysprocs[^{}]*\btd\b[^{}]*)\{([^}]*)\}/g)].map((m) => /(?:^|;)\s*height\s*:\s*([^;}]+)/.exec(m[2])?.[1]).filter(Boolean);
  const rowH = pxOf(cellH.at(-1));
  assert.ok(rowH > 0, `table row height in px: ${cellH.at(-1)}`);
  const mh = computed(CSS, 'sysprocwrap', 'min-height');
  assert.equal(pxOf(mh), 4 * rowH, `min-height = 4 rows of ${rowH}px: ${mh}`);
  assert.notEqual(pxOf(mh), 9 * rowH, 'not the old 9 rows');
  const cols = expand(computed(CSS, 'syscores', 'grid-template-columns'));
  assert.equal(cols.length, 6, `cores in 6 columns: ${computed(CSS, 'syscores', 'grid-template-columns')}`);
  const coreH = pxOf(computed(CSS, 'syscore', 'height')); const autoRows = pxOf(computed(CSS, 'syscores', 'grid-auto-rows'));
  assert.ok(coreH === 14 || autoRows === 14, `core rows 14px: .syscore height ${coreH}, .syscores grid-auto-rows ${autoRows}`);
  assert.ok(!(coreH > 14), `no core row taller than 14px: ${coreH}`);
});

// ---- d ----
test('SYS-T15 d system.css and sysusage.css: no width media rule, every font size calc(<n>px + var(--fs-bump))', () => {
  for (const [name, css] of [['system.css', CSS], ['sysusage.css', UCSS]]) {
    assert.doesNotMatch(css, /@media[^{]*\b(max|min)-width/, `${name}: no width media rule`);
    const sizes = [...css.matchAll(/font-size\s*:\s*([^;}]+)/g)].map((m) => m[1].trim());
    assert.ok(sizes.length > 0, `${name} has font sizes`);
    for (const v of sizes) assert.match(v, /^calc\(\s*\d+(\.\d+)?px\s*\+\s*var\(--fs-bump\)\s*\)$/, `${name} font-size ${v}`);
  }
});

// ---- e ----
test('SYS-T15 e sysusage.js USAGE_REFRESH_MS is still 10000 (check r1 A1: only the Mac push goes to 60 s); no --sys-slot-h', async () => {
  const U = await import('../public/sysusage.js');
  assert.equal(U.USAGE_REFRESH_MS, 10000);
  assert.equal(read('public/system.css').split('--sys-slot-h').length - 1, 0, 'system.css has no --sys-slot-h');
});

// ---- f ----
test('SYS-T15 f index.html: mountSystem gets onRefresh that calls sysUsage.refresh(); one watching function; watching and win still passed', () => {
  const H = one(HTML);
  const call = /const sysPage = mountSystem\(\{([\s\S]*?)\}\);/.exec(H)?.[1] ?? '';
  assert.ok(call, 'const sysPage = mountSystem({ ... });');
  // Inline arrow, or a named function (keeps ")" out of the call text that TBR-T2 and SYS-T8 s10 pin).
  const named = /\bonRefresh\s*:\s*([A-Za-z_$][\w$]*)\s*[,}]/.exec(call)?.[1];
  const wired = /\bonRefresh\s*:\s*\([^)]*\)\s*=>\s*sysUsage\.refresh\(\)/.test(call)
    || (named && new RegExp(`(const|let|function) ${named.replace(/\$/g, '\\$')}\\s*=?\\s*\\([^)]*\\)\\s*(=>)?\\s*\\{?\\s*(return )?sysUsage\\.refresh\\(\\)`).test(H));
  assert.ok(wired, `onRefresh wired to sysUsage.refresh(): ${call}`);
  assert.match(call, /\bwatching\b/, 'watching passed'); assert.match(call, /\bwin: window\b/, 'win passed');
  assert.equal(H.split('const watching = ').length - 1, 1, 'exactly one watching function');
  assert.match(H, /const sysUsage = mountSysUsage\(/, 'sysUsage still made');
});

// ---- g ----
test('SYS-T15 g every grid child placed: strip and error span both columns; .sysgrid column 1 row 2 with two equal panes; rows 28px, pane, 1fr, auto', () => {
  // Δ 2026-12-22 (T-0171 review r1 finding 3): .sysoff moved to SYS-T15 h (row 2, column 1); it no longer spans.
  for (const c of ['sysstrip', 'syserr']) {
    const v = computed(CSS, c, 'grid-column');
    assert.ok(spansBoth(v), `.${c} spans both columns: ${v}`);
  }
  assert.equal(startOf(computed(CSS, 'sysgrid', 'grid-column')), 1, `.sysgrid column 1: ${computed(CSS, 'sysgrid', 'grid-column')}`);
  assert.equal(startOf(computed(CSS, 'sysgrid', 'grid-row')), 2, `.sysgrid row 2: ${computed(CSS, 'sysgrid', 'grid-row')}`);
  const cols = expand(computed(CSS, 'sysgrid', 'grid-template-columns'));
  assert.equal(cols.length, 2, `.sysgrid two columns: ${computed(CSS, 'sysgrid', 'grid-template-columns')}`);
  assert.equal(cols[0], cols[1], 'two equal panes');
  assert.ok(!/auto-(fit|fill)/.test(cols.join(' ')), 'no auto-fit: the two panes never wrap');
  const rows = tracks(rootVal('grid-template-rows'));
  assert.equal(rows.length, 4, `four rows: ${rootVal('grid-template-rows')}`);
  assert.equal(rows[0], '28px', 'strip row 28px, as in the card grid');
  // Δ 2026-12-22 (T-0171 review r2): old = the row was one --sys-pane-h, so a third machine halved every card.
  assert.equal(rows[1], 'max-content', 'the row grows with the rows of cards'); assert.equal(computed(CSS, 'sysgrid', 'grid-auto-rows'), 'var(--sys-pane-h)', 'each row of cards is one pane high');
  assert.match(rows[2], /1fr/, 'rest row 1fr');
  assert.equal(rows[3], 'auto', 'error row auto');
});

// ---- h ----
// Δ 2026-12-22 (T-0171 review r1 finding 3, owner: "50% smaller in height and 30% by width to accommodate account usage
// information to the right"): the off / no-machines text takes the panes' cell, so the usage card keeps the right column.
test('SYS-T15 h .sysoff (off or no machines) sits in row 2, columns 1 and 2: the panes cell, not auto-placed under the tokens card', () => {
  const col = computed(CSS, 'sysoff', 'grid-column'); const row = computed(CSS, 'sysoff', 'grid-row');
  assert.equal(startOf(row), 2, `.sysoff grid-row 2: ${row}`);
  assert.ok(!/span|\/\s*(-1|[3-9])/.test(String(row)), `.sysoff one row only: ${row}`);
  assert.match(String(col).replace(/\s+/g, ''), /^1\/(3|span2)$/, `.sysoff beside the usage card (never all columns): ${col}`);
});

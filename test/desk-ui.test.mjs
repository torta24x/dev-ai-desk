// T-0120 Dev Desk redesign: hygiene, tab and copy-hiding laws of public/ui.css and public/ui-views.css.
// Pure text tests: no DOM, no browser. A missing css file fails each test (red before the builders land).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const pub = (f) => fileURLToPath(new URL(`../public/${f}`, import.meta.url));
const load = (f) => readFileSync(pub(f), 'utf8');

const strip = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');

// rules(css) -> [{selector, body, inMedia}] ; inMedia is false, 'reduced' (prefers-reduced-motion block) or 'media'.
function rules(css, inMedia = false) {
  const src = inMedia ? css : strip(css);
  const out = [];
  let i = 0;
  while (i < src.length) {
    const open = src.indexOf('{', i);
    if (open < 0) break;
    const prelude = src.slice(i, open).trim();
    let depth = 1, j = open + 1;
    while (j < src.length && depth > 0) {
      if (src[j] === '{') depth++;
      else if (src[j] === '}') depth--;
      j++;
    }
    const body = src.slice(open + 1, j - 1);
    if (prelude.startsWith('@media')) {
      out.push(...rules(body, /prefers-reduced-motion/.test(prelude) ? 'reduced' : 'media'));
    } else if (prelude.startsWith('@')) {
      // @keyframes, @font-face, @supports: not style rules
    } else {
      out.push({ selector: prelude.replace(/\s+/g, ' '), body, inMedia });
    }
    i = j;
  }
  return out;
}

const decls = (body) =>
  body.split(';').map((d) => d.trim()).filter(Boolean).map((d) => {
    const k = d.indexOf(':');
    return k < 0 ? null : { prop: d.slice(0, k).trim().toLowerCase(), value: d.slice(k + 1).trim() };
  }).filter(Boolean);

const FILES = ['ui.css', 'ui-views.css'];
const each = (fn) => {
  for (const f of FILES) {
    const rs = rules(load(f));
    assert.ok(rs.length > 0, `${f} has no rules`);
    fn(f, rs);
  }
};
const selectors = (r) => r.selector.split(',').map((s) => s.trim());
const normSel = (s) => s.replace(/\s+/g, ' ').trim();

test('DSK-T03 no colour literal, no prefers-color-scheme', () => {
  each((f, rs) => {
    const raw = strip(load(f));
    for (const r of rs) for (const d of decls(r.body)) {
      assert.ok(!/(^|[^\w-])#[0-9a-fA-F]{3,8}\b/.test(d.value), `${f}: hex in ${r.selector} ${d.prop}`);
      assert.ok(!/\b(rgb|rgba|hsl|hsla)\(/i.test(d.value), `${f}: colour fn in ${r.selector} ${d.prop}`);
    }
    assert.ok(!/prefers-color-scheme/.test(raw), `${f}: prefers-color-scheme`);
  });
});

test('DSK-T03 font shorthand only font:inherit, font-size only var(--fs-*) or inherit', () => {
  each((f, rs) => {
    for (const r of rs) for (const d of decls(r.body)) {
      if (d.prop === 'font') assert.equal(d.value.replace(/\s*!important/, ''), 'inherit', `${f}: ${r.selector} font shorthand`);
      if (d.prop === 'font-size') assert.ok(/^(var\(--fs-[\w-]+\)|inherit)\s*(!important)?$/.test(d.value), `${f}: ${r.selector} font-size ${d.value}`);
    }
  });
});

const CTL_NAMES = ['.zbtn', '.fchip', '.chip', '.crumb', '.x', '.link', '.pill', '.go', '.urefresh', '.ffail', '.mok', '.mno', '#themeBtn', '#filtBtn', '#newBtn', '#outBtn'];
const namesControl = (sel) => {
  if (/checkbox|radio|textarea/.test(sel)) return false;
  if (/(^|[^\w-])(button|select|input)\b/.test(sel)) return true;
  return CTL_NAMES.some((n) => new RegExp(`${n.replace(/[.#]/g, '\\$&')}(?![\\w-])`).test(sel));
};
test('DSK-T03 control heights are tokens', () => {
  each((f, rs) => {
    for (const r of rs) {
      if (!namesControl(r.selector)) continue;
      for (const d of decls(r.body)) {
        if (d.prop !== 'height' && d.prop !== 'min-height') continue;
        assert.ok(/^(var\(--(ctl|ctl-sm|row)\)|auto)\s*(!important)?$/.test(d.value), `${f}: ${r.selector} ${d.prop}:${d.value}`);
      }
    }
  });
});

test('DSK-T03 motion times are var(--t-*)', () => {
  each((f, rs) => {
    for (const r of rs) {
      if (r.inMedia === 'reduced') continue;
      for (const d of decls(r.body)) {
        if (!['transition', 'transition-duration', 'animation', 'animation-duration'].includes(d.prop)) continue;
        if (/^none\b/.test(d.value)) continue;
        const stripped = d.value.replace(/var\(--t-[\w-]+\)/g, '');
        assert.ok(!/(^|[^\w.-])-?\.?\d*\.?\d+m?s\b/.test(stripped), `${f}: ${r.selector} ${d.prop}:${d.value}`);
        if (d.prop.endsWith('duration')) assert.ok(/var\(--t-/.test(d.value), `${f}: ${r.selector} ${d.prop}:${d.value}`);
      }
    }
  });
});

const SP_OK = new Set(['0', '1px', '2px', '4px', '6px', '8px', '12px', '16px', '20px', '24px', '32px', 'auto']);
const spOk = (tok) => {
  const t = tok.replace(/\s*!important/, '').replace(/^-/, '');
  if (SP_OK.has(t)) return true;
  if (/^var\(--sp-[\w-]+\)$/.test(t)) return true;
  if (/^calc\(/.test(t) && /var\(--sp-/.test(t)) return true;
  return false;
};
const splitTop = (v) => {
  const out = []; let depth = 0, cur = '';
  for (const c of v) {
    if (c === '(') depth++;
    if (c === ')') depth--;
    if (/\s/.test(c) && depth === 0) { if (cur) out.push(cur); cur = ''; } else cur += c;
  }
  if (cur) out.push(cur);
  return out;
};
test('DSK-T03 spacing tokens on the grid', () => {
  const props = /^(padding|margin|gap|row-gap|column-gap)(-(top|right|bottom|left|inline|block)(-(start|end))?)?$/;
  each((f, rs) => {
    for (const r of rs) for (const d of decls(r.body)) {
      if (!props.test(d.prop)) continue;
      for (const tok of splitTop(d.value.replace(/\s*!important/, ''))) assert.ok(spOk(tok), `${f}: ${r.selector} ${d.prop}:${d.value} (${tok})`);
    }
  });
});

test('DSK-T03 ui.css [hidden] first rule, focus ring, reduced motion, header scoping', () => {
  const rs = rules(load('ui.css'));
  assert.equal(rs[0].selector, '[hidden]');
  assert.match(rs[0].body.replace(/\s+/g, ''), /^display:none!important;?$/);
  const focus = rs.find((r) => /:focus-visible/.test(r.selector) && /2px solid var\(--focus-ring\)/.test(r.body));
  assert.ok(focus, ':focus-visible with 2px solid var(--focus-ring)');
  assert.ok(rs.some((r) => r.inMedia === 'reduced'), 'prefers-reduced-motion block');
  for (const r of rs) for (const s of selectors(r)) assert.ok(!/^header\b/.test(s), `bare header selector: ${s}`);
});

test('DSK-T03 no selector in both files', () => {
  const a = new Set(), b = new Set();
  for (const r of rules(load('ui.css'))) for (const s of selectors(r)) a.add(normSel(s));
  for (const r of rules(load('ui-views.css'))) for (const s of selectors(r)) b.add(normSel(s));
  const both = [...a].filter((s) => b.has(s));
  assert.deepEqual(both, []);
});

test('DSK-T04 one .tabs button rule and one selected rule', () => {
  const rs = rules(load('ui.css'));
  const tb = rs.filter((r) => r.selector === '.tabs button');
  assert.equal(tb.length, 1, 'exactly one .tabs button rule');
  const props = decls(tb[0].body).map((d) => d.prop);
  for (const p of ['height', 'padding', 'border-radius', 'font-size']) assert.ok(props.includes(p), `.tabs button sets ${p}`);
  const sel = rs.filter((r) => {
    const s = selectors(r).map(normSel);
    return s.length === 2 && s.includes('.tabs button[aria-selected="true"]') && s.includes('.tabs button[data-open="true"]');
  });
  assert.equal(sel.length, 1, 'exactly one selected rule');
  assert.equal(rs.filter((r) => selectors(r).length === 1 && normSel(r.selector) === '.tabs button[aria-selected="true"]').length, 0);
});

test('DSK-T04 retired ids gone, .tabs bare, flow switch segmented', () => {
  for (const f of FILES) {
    const css = strip(load(f));
    for (const id of ['#deskTab', '#usageTab', '#actBtn', '#accBtn']) assert.ok(!css.includes(id), `${f} mentions ${id}`);
  }
  const rs = rules(load('ui.css'));
  const tabs = rs.filter((r) => selectors(r).some((s) => s === '.tabs'));
  assert.ok(tabs.length >= 1, '.tabs rule exists');
  for (const r of tabs) for (const d of decls(r.body)) {
    if (d.prop.startsWith('border') && !/(radius)/.test(d.prop)) assert.match(d.value, /^(none|0)\b/, `.tabs ${d.prop}`);
    if (d.prop === 'background' || d.prop === 'background-color') assert.match(d.value, /^(none|0|transparent)\b/, `.tabs ${d.prop}`);
  }
  const fs = rs.filter((r) => selectors(r).some((s) => normSel(s) === '#flowSw button'));
  assert.ok(fs.length >= 1, '#flowSw button rule');
  assert.ok(fs.some((r) => decls(r.body).some((d) => d.prop === 'height' && d.value === 'var(--ctl-sm)')), '#flowSw button height var(--ctl-sm)');
  assert.ok(rs.some((r) => selectors(r).some((s) => normSel(s) === '#flowSw button[aria-pressed="true"]')), '#flowSw pressed rule');
});

const hides = (rs, sel) => rs.some((r) => selectors(r).some((s) => normSel(s) === sel) && decls(r.body).some((d) => d.prop === 'display' && /^none\b/.test(d.value)));
test('DSK-T05 copy lines hidden in ui.css', () => {
  const rs = rules(load('ui.css'));
  for (const sel of ['#dlgBody > h3 + .path', 'form.new .row > .path', '.usage .uevery', '.sheet p.muted', '[data-role="asks"] > .muted']) {
    assert.ok(hides(rs, sel), `ui.css hides ${sel}`);
  }
});

test('DSK-T05 .urefresh pushed right, owned by ui.css only', () => {
  const rs = rules(load('ui.css'));
  const u = rs.filter((r) => selectors(r).some((s) => /\.urefresh\b/.test(s)));
  assert.ok(u.some((r) => decls(r.body).some((d) => d.prop === 'margin-left' && d.value.replace(/\s*!important/, '') === 'auto')), '.urefresh margin-left:auto');
  const views = strip(load('ui-views.css'));
  assert.ok(!/\.urefresh\b/.test(views), 'ui-views.css mentions .urefresh');
  assert.ok(!/\.uevery\b/.test(views), 'ui-views.css mentions .uevery');
});

test('DSK-T06 hover changes background for primary, secondary and quiet buttons', () => {
  const rs = rules(load('ui.css'));
  const hov = (sel) => rs.filter((r) => selectors(r).some((s) => normSel(s) === sel) && decls(r.body).some((d) => (d.prop === 'background' || d.prop === 'background-color') && d.value !== 'var(--brand)' && d.value !== 'transparent'));
  assert.ok(hov('button.go:hover').length, 'button.go:hover changes background off var(--brand)');
  assert.ok(hov('#newBtn:hover').length || hov('button.go:hover').length, '#newBtn hover covered');
  assert.ok(hov('button:hover').length, 'secondary button:hover background');
  assert.ok(hov('button.link:hover').length, 'quiet button.link:hover background');
  const t = rs.find((r) => selectors(r).some((s) => normSel(s) === 'button') && decls(r.body).some((d) => d.prop === 'transition'));
  assert.ok(t && /background-color var\(--t-base\)/.test(decls(t.body).find((d) => d.prop === 'transition').value), 'button transitions background');
});

const lastDecl = (rs, sel, prop) => { let v = null; for (const r of rs) if (selectors(r).some((s) => normSel(s) === sel)) for (const d of decls(r.body)) if (d.prop === prop) v = d.value; return v; };

test('DSK-T06 .act .unum and .path sit on the type scale tokens', () => {
  const rs = rules(load('ui-views.css'));
  assert.match(lastDecl(rs, '.act .unum', 'font-size') ?? '', /^var\(--fs-(xs|sm|row|base|lg|title)\)$/, '.act .unum font-size token');
  assert.match(lastDecl(rs, 'body .path', 'font-size') ?? '', /^var\(--fs-(xs|sm|row|base|lg|title)\)$/, 'body .path font-size token');
});

test('DSK-T06 activity options bar is one row, no row gap', () => {
  const rs = rules(load('ui-views.css'));
  assert.equal(lastDecl(rs, '.ftoolbar', 'flex-direction'), 'row', '.ftoolbar row');
  assert.equal(lastDecl(rs, '.ftoolbar', 'flex-wrap'), 'wrap', '.ftoolbar wraps only when it must');
  assert.equal(lastDecl(rs, '.ftline', 'display'), 'contents', '.ftline lines dissolve into the one row');
});

test('DSK-T06 activity options bar has no vertical padding, rows gap on tokens', () => {
  const rs = rules(load('ui-views.css'));
  assert.match(lastDecl(rs, '.ftoolbar', 'padding') ?? '', /^0 var\(--sp-3\)$/, '.ftoolbar padding 0 var(--sp-3)');
  assert.match(lastDecl(rs, '.ftoolbar', 'gap') ?? '', /^var\(--sp-\d\) var\(--sp-\d\)$/, '.ftoolbar gap on tokens');
});

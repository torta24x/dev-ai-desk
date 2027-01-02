// TOP-T1 [sev:high] Dev Desk T-0449 slice 1: the top bar in public/index.html, in reading order.
// Owner words (2027-01-02, verbatim): "we can take the top bar and probably squeeze it a little bit, so I think deployment, uh, report, and doc can be merged into one with subtabs. Accounts can be moved to right side, the thing of modes should be on the same button ... Do not need a refresh button. We can remove the refresh button as well. A timer setting accounts can be on the right hand corner."
// Contract C1: "DOM order = reading order". "Left: #title; nav.tabs[aria-label="Views"] = Board, Activity, Machines, Branches, CI, Ship, Handover, then the tabs of new modules; Prompts and Threads keep their hidden places. Then nav.tabs[aria-label="Tools"] = Trial usage."
// Contract C1: "span.spacer, then .hright with, in this order: #count, #upd, #flowSw, label "I am" + #me, #mtTab, #setBtn, #accBtn, #themeSw, #newBtn, #outBtn."
// Contract C1: "#mtTab, #setBtn, #accBtn move with their ids ... They are no longer children of a .tabs nav". "Gone from the page: #layoutReset, #layoutMenu, #themeDay, #themeNight, #themeWarm, the 4 level buttons in the bar."
// Contract C1: "`mountModuleTabs` call in index.html: `before: null`". C3: the Ship button and strip.
// TOP-T1 s1 left side: title, Views (order), Tools. s2 right side order. s3 the three buttons are outside every .tabs nav, with their attributes.
// TOP-T1 s4 icon and word in each of the five buttons. s5 what is gone. s6 before: null. s7 the Ship button and strip.
// Mutant: Accounts left in the Views nav (s2, s3 red).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HTML, header, all, byId, textOf, inside, isTabs } from './helpers/top-html.mjs';

const head = header(); const ids = (n) => n.kids.map((k) => k.attrs.id ?? k.attrs.class ?? k.tag);
const views = () => all(head).find((n) => isTabs(n) && n.attrs['aria-label'] === 'Views');
const tools = () => all(head).find((n) => isTabs(n) && n.attrs['aria-label'] === 'Tools');
const hright = () => all(head).find((n) => n.tag === 'span' && /\bhright\b/.test(n.attrs.class ?? ''));

test('TOP-T1 s1 the left side: #title, the Views nav, then the Tools nav with Trial usage only', () => {
  const top = head.kids.map((k) => k.attrs.id ?? (k.attrs['aria-label'] ? `nav:${k.attrs['aria-label']}` : k.attrs.class ?? k.tag));
  assert.deepEqual(top.slice(0, 3), ['title', 'nav:Views', 'nav:Tools'], 'title, Views, Tools lead the header');
  assert.ok(views() && tools(), 'both navs are there');
  const v = views().kids.map((b) => b.attrs.id).filter((i) => !['actBtn', 'promptTab'].includes(i));
  assert.deepEqual(v, ['deskTab', 'flowTab', 'sysTab', 'brTab', 'ciTab', 'shipTab', 'hoTab'], 'Views: Board, Activity, Machines, Branches, CI, Ship, Handover');
  for (const id of ['actBtn', 'promptTab']) { const b = byId(head, id); assert.ok(b && b.attrs.hidden !== undefined && inside(b, (x) => x === views()), `${id} keeps its hidden place in Views`); }
  assert.deepEqual(tools().kids.map((b) => b.attrs.id), ['usageTab'], 'Tools holds Trial usage only');
});

test('TOP-T1 s2 the right side: spacer, then .hright in the order of C1', () => {
  const i = head.kids.findIndex((k) => /\bspacer\b/.test(k.attrs.class ?? '')); const j = head.kids.findIndex((k) => /\bhright\b/.test(k.attrs.class ?? ''));
  assert.ok(i > 0 && j === i + 1, `span.spacer (${i}) is right before .hright (${j})`);
  assert.equal(head.kids.length, j + 1, 'nothing after .hright');
  // #themeSw is made by shell.js at run time (TOP-T5 holds its place); if the markup has it, it stands between Accounts and New ticket
  const order = hright().kids.map((k) => (k.tag === 'label' ? 'label' : k.attrs.id)).filter((x) => x !== 'themeSw');
  assert.deepEqual(order, ['count', 'upd', 'flowSw', 'label', 'mtTab', 'setBtn', 'accBtn', 'newBtn', 'outBtn']);
  const all10 = hright().kids.map((k) => k.attrs.id); if (all10.includes('themeSw')) assert.equal(all10.indexOf('themeSw'), all10.indexOf('newBtn') - 1, '#themeSw right before #newBtn');
  const lab = hright().kids.find((k) => k.tag === 'label'); assert.match(textOf(lab).replace(/\s+/g, ' ').trim(), /^I am$/); assert.equal(lab.kids.find((k) => k.tag === 'select')?.attrs.id, 'me');
});

test('TOP-T1 s3 #mtTab, #setBtn, #accBtn are in .hright, in no .tabs nav, and keep id, data-mod, data-testid and hidden', () => {
  for (const [id, mod, tid, hid] of [['mtTab', 'mytime', 'my-time-tab', true], ['setBtn', undefined, 'settings-tab', true], ['accBtn', 'claude', undefined, false]]) {
    const b = byId(head, id); assert.ok(b, `#${id} is on the page`);
    assert.ok(!inside(b, isTabs), `#${id} is in no .tabs nav`); assert.ok(inside(b, (x) => /\bhright\b/.test(x.attrs.class ?? '')), `#${id} is in .hright`);
    assert.equal(b.attrs['data-mod'], mod, `${id} data-mod`); assert.equal(b.attrs['data-testid'], tid, `${id} data-testid`); assert.equal(b.attrs.hidden !== undefined, hid, `${id} hidden`);
  }
  assert.ok(byId(head, 'mtN'), 'the My time count span keeps its id'); assert.equal(byId(head, 'mtTab').tag, 'button'); assert.equal(byId(head, 'accBtn').tag, 'button');
  for (const n of all(head)) if (isTabs(n)) for (const x of all(n)) assert.ok(!['mtTab', 'setBtn', 'accBtn'].includes(x.attrs.id), `${x.attrs.id} inside ${n.attrs['aria-label']}`);
});

test('TOP-T1 s4 mtTab, setBtn, accBtn, newBtn, outBtn: an aria-hidden svg and span.w with the word; the word stays in the text', () => {
  const words = { mtTab: /^My time\b/, setBtn: /^Settings$/, accBtn: /^Accounts$/, newBtn: /^New ticket$/, outBtn: /^Sign out$/ };
  for (const [id, re] of Object.entries(words)) {
    const b = byId(head, id); assert.ok(b, `#${id}`);
    const svg = b.kids.filter((k) => k.tag === 'svg'); assert.equal(svg.length, 1, `#${id} one svg`); assert.equal(svg[0].attrs['aria-hidden'], 'true', `#${id} svg aria-hidden`);
    const w = b.kids.filter((k) => k.tag === 'span' && /\bw\b/.test(k.attrs.class ?? '')); assert.equal(w.length, 1, `#${id} one span.w`);
    assert.match(textOf(w[0]).trim(), re, `#${id} span.w holds the word`);
    assert.match(textOf(b).replace(/\s+/g, ' ').trim(), re, `#${id} textContent reads as today`);
  }
  assert.equal(byId(head, 'mtTab').kids.some((k) => k.attrs.id === 'mtN'), true, 'the count stays inside My time');
});

test('TOP-T1 s5 gone from the page: layoutReset, layoutMenu, themeDay, themeNight, themeWarm and the level buttons of the bar', () => {
  for (const id of ['layoutReset', 'layoutMenu', 'themeDay', 'themeNight', 'themeWarm']) assert.ok(!HTML.includes(`id="${id}"`), `${id} is gone`);
  assert.ok(!all(head).some((n) => n.attrs['data-flow'] !== undefined), 'no level button is drawn in the markup of the bar');
  assert.ok(byId(head, 'flowSw')?.attrs['data-change'] !== undefined, '#flowSw keeps data-change');
  assert.ok(byId(head, 'themeSw') === null || byId(head, 'themeSw').kids.length === 0, 'the theme group is made by shell.js, not written in the markup with buttons');
});

test('TOP-T1 s6 the mountModuleTabs call has before: null', () => {
  const call = /mountModuleTabs\(\{[^\n]*/.exec(HTML)?.[0]; assert.ok(call, 'the call is in index.html');
  assert.match(call, /before:\s*null/); assert.ok(!/before:\s*document\.getElementById\('accBtn'\)/.test(call), 'not accBtn');
});

test('TOP-T1 s7 the Ship button stands where Deploy stood; its strip follows the header; #depTab, #repTab, #docsTab moved into the strip', () => {
  const b = byId(head, 'shipTab'); assert.ok(b, '#shipTab'); assert.equal(b.tag, 'button'); assert.equal(b.attrs['data-testid'], 'ship-tab');
  assert.equal(b.attrs['aria-selected'], 'false'); assert.equal(b.attrs['aria-pressed'], 'false'); assert.ok(b.attrs.hidden !== undefined, 'hidden until a sub-tab shows');
  assert.equal(textOf(b).trim(), 'Ship', 'no number in it');
  const kids = views().kids.map((k) => k.attrs.id); assert.equal(kids[kids.indexOf('ciTab') + 1], 'shipTab', 'right after CI, where Deploy stood');
  for (const id of ['depTab', 'repTab', 'docsTab']) assert.ok(!byId(head, id), `${id} is no longer in the header`);
  const after = HTML.slice(HTML.indexOf('</header>') + 9); const strip = /^\s*(?:<!--[\s\S]*?-->\s*)*<nav\b([^>]*)>([\s\S]*?)<\/nav>/.exec(after);
  assert.ok(strip, 'a nav right after </header>'); assert.match(strip[1], /id="shipStrip"/); assert.match(strip[1], /class="tabs"/); assert.match(strip[1], /aria-label="Ship"/); assert.match(strip[1], /data-testid="ship-strip"/); assert.match(strip[1], /\bhidden\b/);
  assert.ok(after.indexOf('id="shipStrip"') < after.indexOf('id="mtBar"'), 'before #mtBar');
  const inner = parse2(strip[2]); assert.deepEqual(inner.map((x) => x.id), ['depTab', 'repTab', 'docsTab']);
  const want = { depTab: ['deploy', 'deploy-tab'], repTab: ['reports', 'reports-tab'], docsTab: ['docs', 'docs-tab'] };
  for (const x of inner) { assert.equal(x.mod, want[x.id][0], `${x.id} data-mod`); assert.equal(x.tid, want[x.id][1], `${x.id} data-testid`); }
  assert.match(strip[2], /id="repN"/); assert.match(strip[2], /id="docsN"/); assert.match(strip[2], /id="depTab"[^>]*title="Deployment architecture/);
});
function parse2(s) { return [...s.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<button\b([^>]*)>/g)].map((m) => ({ id: /\bid="([^"]*)"/.exec(m[1])?.[1], mod: /data-mod="([^"]*)"/.exec(m[1])?.[1], tid: /data-testid="([^"]*)"/.exec(m[1])?.[1] })); }

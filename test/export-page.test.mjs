// Seam: the Activity card's "Export image" button (public/activity.js with public/flowexport.js, T-0040 on main): one
// button in the graph's corner, disabled with its reason when there is nothing to draw, one download per tap, the whole
// graph as drawn (F2 a) named by the ticket only when every drawn box belongs to it, and a status line of its own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeDocument } from './fake-dom.mjs';
import { createActivity } from '../public/activity.js';
import { openChain } from './helpers/grid.mjs'; // T-0447: All chains is a grid

const NOW = new Date(2026, 10, 22, 21, 50).getTime();
const TIME = '2026-11-22-2150';
const SCALED = /Scaled down to fit this browser(?:&#39;|')s image size limit/;

// chains as the collector emits them: every node of a ticket chain carries the ticket, a plain session's nodes carry null
const chain = (t, { lead = 'L', state = 'active', label = 'export it' } = {}) => ({
  nodes: [{ id: `ask:${t ?? lead}`, kind: 'ask', ticket: t, label }, ...(t ? [{ id: `ticket:${t}`, kind: 'ticket', ticket: t, label: `${t} Export` }] : []),
    { id: lead, kind: 'lead', ticket: t, agentId: lead, label: `builder ${lead}`, colour: 'green', model: 'claude-opus-5-5', state },
    { id: `next:${t ?? lead}`, kind: 'next', ticket: t, label: state === 'active' ? 'running' : 'ended' }],
  edges: t ? [{ from: `ask:${t}`, to: `ticket:${t}` }, { from: `ticket:${t}`, to: lead }, { from: lead, to: `next:${t}` }]
    : [{ from: `ask:${lead}`, to: lead }, { from: lead, to: `next:${lead}` }] });
const flowOf = (...chains) => ({ nodes: chains.flatMap((c) => c.nodes), edges: chains.flatMap((c) => c.edges), summary: {} });
const LIVE = flowOf(chain('T-0007'));
const EMPTY = { nodes: [], edges: [], summary: {} };
// one chain of a lead and 110 helpers: about 604 x 10400, past the 2x side limit (exportScale under 2) before any render
function huge() {
  const x = chain('T-1000');
  for (let k = 0; k < 110; k++) { x.nodes.push({ id: `H${k}`, kind: 'helper', ticket: 'T-1000', label: 'helper', colour: 'blue', model: 'claude-sonnet-5', state: 'active' }); x.edges.push({ from: 'L', to: `H${k}` }); }
  return flowOf(x);
}
// legend keys' computed paint, by class (the stub stands in for the page's stylesheet: fake-dom has no cascade)
const KEY_PAINT = [
  ['m-fable', { 'background-color': 'rgb(232, 121, 40)' }], ['m-opus', { 'background-color': 'rgb(46, 160, 67)' }],
  ['blockedkey', { 'background-color': 'rgba(0, 0, 0, 0)', 'border-top-style': 'dashed', 'border-top-color': 'rgb(200, 60, 60)', 'border-top-width': '2px' }],
  ['pend', { 'background-color': 'rgba(0, 0, 0, 0)', 'border-top-style': 'dashed', 'border-top-color': 'rgb(120, 120, 120)', 'border-top-width': '1.5px' }],
  ['skip', { 'background-color': 'rgba(0, 0, 0, 0)', 'border-top-style': 'dotted', 'border-top-color': 'rgb(120, 120, 120)', 'border-top-width': '1.5px' }],
  ['done', { 'background-color': 'rgb(230, 245, 230)', 'border-top-style': 'solid', 'border-top-color': 'rgb(46, 160, 67)', 'border-top-width': '1.5px' }],
  ['rework', { 'background-color': 'rgba(0, 0, 0, 0)', 'border-top-style': 'dashed', 'border-top-color': 'rgb(46, 160, 67)', 'border-top-width': '2px' }],
  ['clear', { 'background-color': 'rgba(0, 0, 0, 0)', 'border-top-style': 'solid', 'border-top-color': 'rgb(232, 121, 40)', 'border-top-width': '2px' }],
  ['m-other', { 'background-color': 'rgb(60, 110, 220)' }],
];

// the browser objects the export uses: computed style, Image, canvas (made through the document), URL.
// ctl: drawable (false: every canvas reads back empty), failFirst (only the first canvas is empty), slow (image and
// PNG take a while), download (false: a browser with no a[download]).
function page({ flow = LIVE, ...opts } = {}) {
  const ctl = { flow, drawable: true, failFirst: false, slow: false, download: true, ...opts };
  const doc = makeDocument(); const saved = []; const shown = []; const styled = []; const revoked = []; const made = doc.createElement; const madeNS = doc.createElementNS;
  let canvases = 0;
  // fake-dom has no firstElementChild; the page reads the legend key through it
  const element = (n) => { Object.defineProperty(n, 'firstElementChild', { get: () => n.kids.find((k) => k.tagName !== '#TEXT') ?? null }); return n; };
  doc.createElementNS = (ns, t) => element(madeNS(ns, t));
  doc.createElement = (t) => {
    const n = element(made(t));
    if (t === 'a' && ctl.download) { n.download = ''; n.click = () => saved.push(n.download); }
    if (t === 'canvas') {
      const draw = ctl.drawable && !(ctl.failFirst && canvases++ === 0);
      Object.assign(n, { getContext: () => ({ drawImage: () => {}, getImageData: () => ({ data: [1, 1, 1, draw ? 255 : 0] }) }),
        toBlob: (cb) => setTimeout(() => cb({ type: 'image/png' }), ctl.slow ? 30 : 0) });
    }
    return n;
  };
  const p = { doc, ctl, saved, shown, styled, revoked };
  // grey under "pastlive" off, colour on: a re-read of the page's style after the tap would show in the xml
  ctl.style = (el) => {
    styled.push(el);
    const cls = String(el?.getAttribute?.('class') ?? '');
    const key = KEY_PAINT.find(([c]) => cls.split(/\s+/).includes(c))?.[1] ?? {};
    const past = p.el?.querySelector('.act')?.classList.contains('pastlive');
    const base = { 'background-color': 'rgb(255, 255, 255)', 'font-size': '13px', fill: past ? 'rgb(9, 9, 9)' : 'rgb(1, 2, 3)', opacity: '1', 'border-top-style': 'none', 'border-top-width': '0px' };
    const all = { ...base, ...key };
    return { getPropertyValue: (prop) => all[prop] ?? '' };
  };
  class Image { set src(v) { shown.push(decodeURIComponent(String(v).replace(/^data:image\/svg\+xml;charset=utf-8,/, ''))); setTimeout(() => this.onload(), ctl.slow ? 20 : 0); } }
  const browser = { getComputedStyle: (el) => ctl.style(el), Image, URL: { createObjectURL: () => `blob:${revoked.length}-${Math.random()}`, revokeObjectURL: (u) => revoked.push({ u, status: p.status()?.textContent ?? null }) } };
  const api = async (path) => (path === '/api/flow' || path.startsWith('/api/flow?') ? ctl.flow : path === '/api/flow/usage' ? null : []);
  p.a = createActivity({ document: doc, api, openPanel: () => true, now: () => NOW, schedule: () => () => {}, overlay: null, browser });
  p.el = doc.createElement('div'); doc.body.append(p.el);
  p.status = () => p.el.querySelectorAll('[id="fexp-status"]')[0] ?? null;
  p.ready = p.a.render(p.el);
  return p;
}
const button = (el) => el.querySelectorAll('button').find((b) => b.textContent === 'Export image');
const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const tap = async (p, ms = 30) => { await p.doc.fire(button(p.el), 'click'); await settle(ms); };
const showAll = async (p) => { await p.doc.fire(p.el.querySelectorAll('[data-show="all"]')[0], 'click'); await settle(5); };
const titleOf = (xml) => /<text[^>]*>(Flow[^<]*)<\/text>/.exec(xml)?.[1] ?? null;

test('EXP-T5 one Export image button sits in the graph\'s corner; disabled with a reason while the graph is empty; one download per tap, a second tap while it runs does nothing', async () => {
  const e = page({ flow: EMPTY }); await e.ready;
  const all = e.el.querySelectorAll('button').filter((b) => b.textContent === 'Export image');
  assert.equal(all.length, 1); const b = all[0];
  assert.equal(b.getAttribute('type'), 'button'); assert.ok(b.parentNode.classList.contains('fstage'));
  assert.equal(b.disabled, true); assert.match(b.title, /nothing to export/i);
  await tap(e); assert.deepEqual(e.saved, []); assert.equal(e.shown.length, 0);
  e.a.destroy();

  const p = page({ slow: true }); await p.ready;
  assert.equal(button(p.el).disabled, false);
  await Promise.all([p.doc.fire(button(p.el), 'click'), p.doc.fire(button(p.el), 'click')]); await settle(80);
  assert.deepEqual(p.saved, [`T-0007-${TIME}.png`]); assert.equal(p.shown.length, 1, 'one render');
  p.a.destroy();
});

test('EXP-T6 the legend goes to the image as plain values: eleven items in order (r14 legend: four models, T-0119 wrong-model key), shape by key class, paint read from each span\'s first element child at the tap', async () => {
  const p = page({ slow: true }); await p.ready;
  const spans = [...p.el.querySelectorAll('.flegend')[0].children]; const keys = spans.map((s) => s.firstElementChild);
  assert.equal(keys.length, 11); // Δ 2026-12-16 (ship): r14 legend has 4 model groups (T-0119) and the Wrong model key assert.ok(keys.every(Boolean));
  p.styled.length = 0;
  const run = p.doc.fire(button(p.el), 'click');
  // the tap's synchronous part is over: from here a legend element styled again, or kept in an item, would throw
  const atTap = new Set(p.styled); const style = p.ctl.style;
  p.ctl.style = (el) => { if (keys.includes(el) || spans.includes(el)) throw new Error('legend element read after the tap'); return style(el); };
  await run; await settle(80);
  for (const [i, k] of keys.entries()) assert.ok(atTap.has(k), `key ${i} (${k.getAttribute('class')}) styled at the tap`);
  assert.deepEqual(p.saved, [`T-0007-${TIME}.png`], 'the export went through');
  const xml = p.shown[0]; assert.ok(xml);
  const LABELS = ['Fable', 'Opus', 'Sonnet', 'Haiku', 'Pending step', 'Skipped step', 'Rework: back to Opus', 'Final clear', 'Done', 'Wrong model for flow', 'Blocked'];
  const SHAPES = ['dot', 'dot', 'dot', 'dot', 'box', 'box', 'line', 'line', 'box', 'dot', 'dot'];
  let at = xml.indexOf(`>${TIME.slice(0, 10)} 21:50<`); assert.ok(at > 0, 'time line');
  const got = []; const fills = [];
  for (const l of LABELS) {
    const end = xml.indexOf(`>${l}</text>`, at); assert.ok(end > 0, `label ${l} after the one before it`);
    const seg = xml.slice(at, end); const tags = [...seg.matchAll(/<(circle|rect|line)\b([^>]*)>/g)];
    const last = tags.at(-1); got.push(last ? { circle: 'dot', rect: 'box', line: 'line' }[last[1]] : null);
    fills.push(last?.[2] ?? ''); at = end + l.length;
  }
  assert.deepEqual(got, SHAPES);
  assert.match(fills[0], /rgb\(232, 121, 40\)/, 'Fable dot painted from its own key');
  assert.match(fills[1], /rgb\(46, 160, 67\)/, 'Opus dot painted from its own key');
  assert.match(fills[7], /rgb\(232, 121, 40\)/, 'Final clear line painted from the .edgekey.clear key');
  p.a.destroy();
});

test('EXP-T7t name and title: the ticket only when every drawn box belongs to it; two tickets or a chain with no ticket give flow-live; focus never narrows it', async () => {
  const cases = [
    ['one ticket, Show: Active (an ended second ticket is not drawn)', flowOf(chain('T-0007'), chain('T-0009', { lead: 'M', state: 'ended' })), false, 'T-0007', 'Flow: T-0007'],
    ['the same under Show: All draws both tickets', flowOf(chain('T-0007'), chain('T-0009', { lead: 'M', state: 'ended' })), true, 'flow-live', 'Flow, all'],
    ['Show: All, every box on one ticket (one chain ended)', flowOf(chain('T-0007'), { nodes: [{ id: 'M', kind: 'lead', ticket: 'T-0007', agentId: 'M', label: 'old builder', colour: 'green', model: 'claude-opus-5-5', state: 'ended' }], edges: [{ from: 'ticket:T-0007', to: 'M' }] }), true, 'T-0007', 'Flow: T-0007'],
    ['two tickets, Show: Active', flowOf(chain('T-0007'), chain('T-0009', { lead: 'M' })), false, 'flow-live', 'Flow, live'],
    ['a ticket chain and a plain session, Show: Active', flowOf(chain('T-0007'), chain(null, { lead: 'S' })), false, 'flow-live', 'Flow, live'],
    ['a ticket chain and a plain session, Show: All', flowOf(chain('T-0007'), chain(null, { lead: 'S', state: 'ended' })), true, 'flow-live', 'Flow, all'],
  ];
  for (const [what, flow, all, base, title] of cases) {
    const p = page({ flow }); await p.ready; if (all) await showAll(p);
    await tap(p);
    assert.deepEqual(p.saved, [`${base}-${TIME}.png`], what); assert.equal(titleOf(p.shown[0]), title, what);
    p.a.destroy();
  }
  const f = page({ flow: flowOf(chain('T-0007'), chain('T-0009', { lead: 'M' })) }); await f.ready;
  await f.doc.fire(f.el.querySelectorAll('[data-node="L"]')[0], 'click'); await settle(5);
  await tap(f);
  assert.deepEqual(f.saved, [`flow-live-${TIME}.png`], 'a focused box on one of two chains still names flow-live');
  f.a.destroy();
});

test('EXP-T8p a graph past the 2x limit before any render is drawn once, with the scaled-down note in it', async () => {
  const p = page({ flow: huge() }); await p.ready;
  await openChain(p, 'ask:T-1000'); // T-0447: 110 helpers are one cell of the grid; the big picture is the one-chain graph
  await tap(p, 120);
  assert.equal(p.shown.length, 1, 'renderPng called once');
  assert.match(p.shown[0], SCALED);
  assert.deepEqual(p.saved, [`T-1000-${TIME}.png`]);
  p.a.destroy();
});

test('EXP-T9p what the image shows is fixed at the tap: a refresh and a pastlive toggle during the render, and a second smaller render, change nothing', async () => {
  const p = page({ slow: true, failFirst: true }); await p.ready;
  const run = p.doc.fire(button(p.el), 'click');
  await settle(5);
  p.ctl.flow = flowOf(chain('T-0009', { lead: 'M', label: 'other chain' }));
  await p.a.refresh();
  const past = p.el.querySelectorAll('[data-past-active]')[0]; past.checked = true; await p.doc.fire(past, 'change');
  await run; await settle(150);
  assert.ok(p.el.querySelector('.act').classList.contains('pastlive'), 'the toggle took effect on the page');
  assert.equal(p.shown.length, 2, 'the first canvas came back empty: drawn again, smaller, with the note');
  for (const xml of p.shown) {
    assert.ok(xml.includes('export it') && !xml.includes('other chain'), 'the graph as it was at the tap');
    assert.ok(xml.includes('rgb(1, 2, 3)') && !xml.includes('rgb(9, 9, 9)'), 'the paint as it was at the tap');
    assert.equal(titleOf(xml), 'Flow: T-0007');
  }
  assert.doesNotMatch(p.shown[0], SCALED); assert.match(p.shown[1], SCALED);
  assert.deepEqual(p.saved, [`T-0007-${TIME}.png`]);
  p.a.destroy();
});

test('EXP-T10p the export status line: its own element after .err; refresh leaves it; each tap revokes the kept link, then empties it; a busy tap changes neither', async () => {
  const p = page({ drawable: false }); await p.ready;
  const act = p.el.querySelector('.act'); const st = p.status();
  assert.ok(st, '#fexp-status exists'); assert.ok(st.classList.contains('fexpmsg')); assert.equal(st.getAttribute('role'), 'status');
  const kids = [...act.children]; assert.equal(kids.indexOf(st), kids.indexOf(act.querySelector('.err')) + 1, 'right after .err');
  await tap(p);
  assert.deepEqual(p.saved, []);
  assert.equal(st.textContent, 'Image not saved: The image could not be drawn in this browser.');
  assert.equal(act.querySelector('.err').textContent, '', 'the refresh line is not used');
  await p.a.refresh(); await settle(5);
  assert.equal(st.textContent, 'Image not saved: The image could not be drawn in this browser.', 'refresh() does not blank it');
  // next tap: emptied at once, and a clean full-size export leaves it empty
  p.ctl.drawable = true; p.ctl.slow = true;
  const run = p.doc.fire(button(p.el), 'click');
  assert.equal(st.textContent, '', 'emptied at the start of the tap');
  await run; await settle(80);
  assert.deepEqual(p.saved, [`T-0007-${TIME}.png`]); assert.equal(st.textContent, '');
  p.a.destroy();

  // a browser with no a[download]: the Open image link stays until the next tap revokes it, then the line empties
  const q = page({ download: false, slow: true }); await q.ready;
  await tap(q, 80);
  const link = q.status().querySelectorAll('a')[0]; assert.ok(link, 'Open image link'); assert.equal(link.textContent, 'Open image');
  assert.equal(q.revoked.length, 0, 'not revoked while it is the link on screen');
  const next = q.doc.fire(button(q.el), 'click');
  assert.equal(q.revoked.length, 1, 'revoked at the start of the next tap');
  assert.equal(q.revoked[0].u, link.href); assert.match(q.revoked[0].status, /Open image/, 'revoked before the line was emptied');
  assert.equal(q.status().textContent, '');
  await q.doc.fire(button(q.el), 'click'); // ignored: an export is running
  assert.equal(q.revoked.length, 1, 'a busy tap revokes nothing'); assert.equal(q.status().textContent, '', 'a busy tap writes nothing');
  await next; await settle(80);
  assert.equal(q.shown.length, 2, 'two accepted taps, two renders');
  const second = q.status().querySelectorAll('a')[0]; assert.ok(second);
  q.a.destroy();
  assert.equal(q.revoked.length, 2, 'torn down: the last link revoked'); assert.equal(q.revoked[1].u, second.href);
});

test('EXP-T11 the disabled button points at the visible reason; enabled, it points nowhere', async () => {
  const p = page({ flow: EMPTY }); await p.ready;
  const b = button(p.el);
  assert.equal(b.disabled, true); assert.equal(b.getAttribute('aria-describedby'), 'fempty-why');
  const why = p.el.querySelectorAll('[id="fempty-why"]')[0];
  assert.ok(why?.classList.contains('fempty')); assert.equal(why.hidden, false); assert.equal(why.textContent, 'No agent is running now.');
  p.ctl.flow = LIVE; await p.a.refresh(); await settle(5);
  assert.equal(b.disabled, false); assert.equal(b.hasAttribute('aria-describedby'), false);
  p.ctl.flow = EMPTY; await p.a.refresh(); await settle(5);
  assert.equal(b.disabled, true); assert.equal(b.getAttribute('aria-describedby'), 'fempty-why');
  p.a.destroy();
});

const CSS = () => readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'flow.css'), 'utf8');
const rule = (css, sel) => new RegExp(`(?:^|[}\\s])${sel.replace(/\./g, '\\.')}\\{([^}]*)\\}`).exec(css)?.[1] ?? '';
test('EXP-T12 the button keeps its corner and sits above .fempty, so the disabled button and its reason both show', () => {
  const css = CSS(); const btn = rule(css, '.fexpbtn'); const fe = rule(css, '.fempty');
  assert.match(btn, /position:absolute/); assert.match(btn, /left:12px/); assert.match(btn, /bottom:calc\(12px \+ var\(--fold, ?0px\)\)/);
  assert.match(btn, /font:[^;]*calc\([\d.]+px \+ var\(--fs-bump\)\)/);
  const z = (r) => Number(/z-index:(-?\d+)/.exec(r)?.[1] ?? 0);
  assert.ok(/z-index:\d+/.test(btn), 'the button has its own z-index'); assert.ok(z(btn) > z(fe), `.fexpbtn z ${z(btn)} above .fempty z ${z(fe)}`);
});

test('EXP-T13 the export module and the new CSS have no raw px text size; flowexport.js is in both font-size lists', () => {
  const dir = dirname(fileURLToPath(import.meta.url));
  for (const f of ['flow.test.mjs', 'page.test.mjs']) {
    const src = readFileSync(join(dir, f), 'utf8');
    const list = [...src.matchAll(/for \(const f of \[([^\]]*)\]\) \{\n\s*const src = readFileSync\(join\(PUBLIC, f\)/g)].map((m) => m[1]);
    assert.ok(list.some((l) => l.includes("'flowexport.js'")), `${f} font-size list holds flowexport.js`);
  }
  const css = CSS();
  for (const sel of ['.fexpbtn', '.fexpmsg', '.fxprobe']) {
    const r = rule(css, sel); assert.ok(sel === '.fxprobe' || r, `${sel} rule present`);
    const raw = [...r.matchAll(/font(?:-size)?\s*:\s*([^;}]+)/g)].map((m) => m[1].trim()).filter((v) => /^[\d.]+(px|em|rem)\b|\s[\d.]+(px|em|rem)\s/.test(v) && !/calc\(/.test(v));
    assert.deepEqual(raw, [], `${sel} has a text size not driven by --fs-bump`);
  }
  const mod = readFileSync(join(dir, '..', 'public', 'flowexport.js'), 'utf8');
  assert.deepEqual([...mod.matchAll(/font(?:-size)?\s*:\s*([^;}'"`$]+)/g)].map((m) => m[1].trim()).filter((v) => /^[\d.]+(px|em|rem)\b/.test(v)), []);
});

test('EXP-T1 the export module is served on the local listener, and on the public one to a signed-in person only (no cookie: 302 to /login); no header blocks data: or blob: images', async (t) => {
  const { openStore } = await import('../src/store.mjs'); const { createDeskServer } = await import('../src/server.mjs'); const { openPasscodes } = await import('../src/auth.mjs');
  const { mkdtempSync } = await import('node:fs'); const { tmpdir } = await import('node:os');
  const CONFIG = { users: ['owner', 'manager'], owners: ['owner'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {} };
  const passcodes = openPasscodes(join(mkdtempSync(join(tmpdir(), 'desk-pass-')), 'passcodes.json')); passcodes.set('owner', 'correct horse battery');
  for (const publicMode of [false, true]) {
    const server = createDeskServer(openStore(':memory:', CONFIG), { publicMode, passcodes });
    await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
    const base = `http://127.0.0.1:${server.address().port}`; let cookie = '';
    if (publicMode) {
      const out = await fetch(base + '/flowexport.js', { redirect: 'manual' });
      assert.equal(out.status, 302, 'public, no cookie'); assert.equal(out.headers.get('location'), '/login');
      cookie = (await fetch(base + '/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user: 'owner', passcode: 'correct horse battery' }) })).headers.get('set-cookie').split(';')[0];
    }
    for (const path of ['/flowexport.js', '/activity.js', '/']) {
      const r = await fetch(base + path, { headers: { cookie }, redirect: 'manual' });
      assert.equal(r.status, 200, `${path} public=${publicMode}`);
      assert.equal(r.headers.get('content-security-policy'), null); assert.equal(r.headers.get('content-security-policy-report-only'), null);
      if (path === '/flowexport.js') { assert.match(r.headers.get('content-type'), /^text\/javascript/); assert.match(await r.text(), /export async function renderPng/); }
      else await r.arrayBuffer();
    }
  }
});

// EXP-T10p-geo (from the W2 builder's red): a written #fexp-status never moves .fstage. fake-dom has no layout, so the
// CSS is read: in flow, the line adds no height and cancels the .act flex gap it brings; or it is out of flow.
test('EXP-T10p-geo a written #fexp-status adds no height between .err and .fstage', () => {
  const css = CSS();
  const rules = (sel) => [...css.matchAll(new RegExp(`(?:^|[}\\s])${sel.replace(/\./g, '\\.')}\\{([^}]*)\\}`, 'gm'))].map((m) => m[1]).join(';');
  const gap = Number(/(?:^|;)\s*gap:(\d+)px/.exec(rules('.act'))?.[1]);
  assert.ok(Number.isFinite(gap), '.act has a px gap');
  const msg = rules('.fexpmsg'); assert.ok(msg, '.fexpmsg rule present');
  if (/position:(absolute|fixed)/.test(msg)) return;
  assert.match(msg, /(?:^|;)height:0(px)?(;|$)/, 'height 0');
  assert.match(msg, /overflow:visible/);
  assert.equal(Number(/margin-bottom:(-?\d+)px/.exec(msg)?.[1]), -gap, 'cancels the .act gap');
  assert.doesNotMatch(msg, /(?:^|;)(padding|padding-top|padding-bottom|border|min-height):(?!0)/, 'no box that adds height');
});

// EXP-T-phone (runner red C, 390 px): the sticky options bar (629 px tall there) covered the Export image button. Up to
// 700 px wide (the breakpoint T-0043 uses for the same bar) .ftoolbar is static, so the button is reachable.
test('EXP-T-phone up to 700 px wide the options bar is static, so it cannot cover the Export image button', () => {
  const css = CSS();
  const blocks = [...css.matchAll(/@media\s*\(\s*max-width:\s*(\d+)px\s*\)\s*\{((?:[^{}]*\{[^{}]*\})*[^{}]*)\}/g)].map((m) => ({ max: Number(m[1]), body: m[2] }));
  const phone = blocks.filter((b) => b.max >= 700).flatMap((b) => [...b.body.matchAll(/(?:^|[}\s,])\.ftoolbar\s*\{([^}]*)\}/g)].map((m) => ({ max: b.max, rule: m[1] })));
  assert.ok(phone.length, `a max-width >= 700px rule for .ftoolbar (found ${JSON.stringify(blocks.map((b) => b.max))})`);
  assert.ok(phone.some((p) => /(?:^|;)\s*position:\s*static/.test(p.rule)), `.ftoolbar position:static on phones (${JSON.stringify(phone)})`);
  assert.ok(!phone.some((p) => /(?:^|;)\s*position:\s*(sticky|fixed)/.test(p.rule)), 'no sticky or fixed .ftoolbar on phones');
});

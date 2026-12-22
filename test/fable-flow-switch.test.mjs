// FLW-T75 [sev:high] Dev Desk T-0172: the switch gets a third button "Fable" with an hours field and a countdown.
// Owner words (2026-12-21, verbatim): "6 hours, everything will be running via Fable only. Every testing, development, prompting, everything will be Fable only. Make this as a setting in dev desk in front of advanced, and deploy it for all changes. Again, after 6 hours, we will go back to advanced mode."
// FLW-T75 §1 order Medium, Advanced, Fable, then the hours box, then the Mac word.
// FLW-T75 §2 a click on Fable opens a number field (min, max, value from answer.hours) + Start; one POST { flow, hours }.
// FLW-T75 §3 Enter in the field starts; Esc closes it and puts focus back on Fable; out of range = no POST, status names the range.
// FLW-T75 §4 Medium or Advanced closes the field; canSwitch false or no hours in the answer: Fable disabled, field never opens.
// FLW-T75 §5 the chip counts down "Flow: Fable 5h 12m" from leftMs; at 0 it reads Advanced and refreshes once; destroy stops both timers.
// FLW-T75 §7 in fable, Medium or Advanced first asks "End Fable early?" (Yes / No, inline); Yes = one POST, No or Esc = none, focus back.
// FLW-T75 §6 flowswitch.css: field width in em, font sizes on var(--fs-bump).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeDocument } from './fake-dom.mjs';
import { mountFlowSwitch } from '../public/flowswitch.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const settle = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); };
const H = 3_600_000, M = 60_000;
const HOURS = { min: 1, max: 24, default: 6 };
const MODELS = { medium: { build: 'sonnet' }, advanced: { build: 'opus' }, fable: { build: 'fable' } };
const ANSWER = { flow: 'advanced', canSwitch: true, pinned: false, until: null, leftMs: null, hours: HOURS, models: MODELS, mac: { flow: null } };

function mount(first, { post = null } = {}) {
  const document = makeDocument(); const el = document.createElement('span'); document.body.append(el);
  const calls = []; const state = { get: first };
  const clock = { t: 1_000_000 };
  const call = async (method, path, body) => {
    calls.push([method, path, body]);
    if (method === 'GET') return state.get;
    state.get = post ? post(body) : { ...state.get, flow: body.flow }; return state.get;
  };
  const scheduled = []; const ticks = []; const stops = { schedule: 0, tick: 0 };
  const schedule = (fn, ms) => { scheduled.push({ fn, ms }); return () => { stops.schedule++; }; };
  const tick = (fn, ms) => { const t = { fn, ms, live: true }; ticks.push(t); return () => { t.live = false; stops.tick++; }; };
  const sw = mountFlowSwitch({ document, el, call, schedule, tick, now: () => clock.t });
  const btn = (f) => el.querySelector(`[data-flow="${f}"]`);
  const box = () => el.querySelector('.fswhours');
  const input = () => el.querySelector('input');
  const start = () => [...el.querySelectorAll('button')].find((b) => b.textContent === 'Start');
  const chip = () => el.querySelector('.fswchip');
  const status = () => el.querySelector('[role="status"]');
  const ask = () => el.querySelector('.fswconfirm');
  const yes = () => [...ask().querySelectorAll('button')].find((b) => b.textContent === 'Yes');
  const no = () => [...ask().querySelectorAll('button')].find((b) => b.textContent === 'No');
  const posts = () => calls.filter((c) => c[0] === 'POST');
  const gets = () => calls.filter((c) => c[0] === 'GET');
  const live = () => ticks.filter((t) => t.live);
  const key = (k) => document.fire(input(), 'keydown', { key: k });
  return { ask, yes, no, document, el, state, clock, calls, scheduled, ticks, stops, sw, btn, box, input, start, chip, status, posts, gets, live, key };
}
const fableAnswer = (leftMs) => ({ ...ANSWER, flow: 'fable', until: 1_797_889_811, leftMs });

test('FLW-T75 §1 three buttons in the order Medium, Advanced, Fable, then the hours box, then the Mac word', async () => {
  const m = mount(ANSWER); await settle();
  const kids = [...m.el.children];
  assert.deepEqual(kids.filter((k) => k.dataset.flow).map((k) => [k.dataset.flow, k.textContent]), [['medium', 'Medium'], ['advanced', 'Advanced'], ['fable', 'Fable']]);
  const i = (n) => kids.indexOf(n);
  assert.ok(i(m.btn('advanced')) === i(m.btn('fable')) - 1, 'Fable sits right after Advanced');
  assert.ok(i(m.box()) === i(m.btn('fable')) + 1 && i(m.status()) === kids.length - 1, 'hours box right after Fable, Mac word last'); // the §7 ask sits between them
  assert.equal(m.box().hidden, true, 'the field is closed at start');
  assert.equal(m.btn('fable').getAttribute('aria-pressed'), 'false');
  assert.equal(m.scheduled.length, 1, 'schedule called once'); assert.equal(m.ticks.length, 0, 'no countdown outside fable');
});

test('FLW-T75 §2 a click on Fable opens the field with min, max and value from the answer; Start posts once', async () => {
  const m = mount(ANSWER, { post: (b) => ({ ...fableAnswer(b.hours * H), hours: HOURS }) }); await settle();
  await m.btn('fable').click(); await settle();
  assert.equal(m.box().hidden, false); assert.equal(m.posts().length, 0, 'opening the field posts nothing');
  assert.equal(String(m.input().min), '1'); assert.equal(String(m.input().max), '24'); assert.equal(String(m.input().value), '6');
  assert.equal(m.input().type, 'number');
  assert.equal(m.document.activeElement, m.input(), 'focus moves to the field');
  assert.equal(m.btn('fable').getAttribute('aria-expanded'), 'true');
  await m.start().click(); await settle();
  assert.deepEqual(m.posts(), [['POST', '/api/chainflow', { flow: 'fable', hours: 6 }]]);
  assert.equal(m.box().hidden, true, 'the field closes after Start');
  assert.equal(m.btn('fable').getAttribute('aria-pressed'), 'true'); assert.equal(m.btn('advanced').getAttribute('aria-pressed'), 'false');
  assert.equal(m.chip().textContent, 'Flow: Fable 6h 0m'); assert.equal(m.chip().dataset.flowNow, 'fable');
  assert.ok(m.chip().title.includes('build fable'), m.chip().title);
});

test('FLW-T75 §2 hours come from the answer (no typed numbers) and a pressed Fable restarts the timer', async () => {
  const m = mount({ ...fableAnswer(2 * H), hours: { min: 2, max: 9, default: 3 } }); await settle();
  await m.btn('fable').click(); await settle();
  assert.equal(String(m.input().min), '2'); assert.equal(String(m.input().max), '9'); assert.equal(String(m.input().value), '3');
  m.input().value = '4'; await m.start().click(); await settle();
  assert.deepEqual(m.posts(), [['POST', '/api/chainflow', { flow: 'fable', hours: 4 }]]);
});

test('FLW-T75 §3 Enter starts, Esc closes and gives focus back to Fable; out of range posts nothing and names the range', async () => {
  const m = mount(ANSWER); await settle();
  await m.btn('fable').click(); await settle();
  await m.key('Escape'); await settle();
  assert.equal(m.box().hidden, true); assert.equal(m.document.activeElement, m.btn('fable'));
  assert.equal(m.btn('fable').getAttribute('aria-expanded'), 'false');
  for (const bad of ['0', '25', '', 'x', '-3']) {
    await m.btn('fable').click(); await settle();
    m.input().value = bad; await m.key('Enter'); await settle();
    assert.equal(m.posts().length, 0, `no POST for ${JSON.stringify(bad)}`);
    assert.equal(m.status().textContent, '1 to 24 h', `range shown for ${JSON.stringify(bad)}`);
    assert.equal(m.box().hidden, false, 'field stays open to fix the value');
  }
  m.input().value = '12'; await m.key('Enter'); await settle();
  assert.deepEqual(m.posts(), [['POST', '/api/chainflow', { flow: 'fable', hours: 12 }]]);
  await m.key('Tab'); assert.equal(m.posts().length, 1, 'other keys do nothing');
});

test('FLW-T75 §4 Medium or Advanced closes the field and posts as before; canSwitch false or no hours keeps Fable shut', async () => {
  const m = mount(ANSWER); await settle();
  await m.btn('fable').click(); await settle();
  await m.btn('medium').click(); await settle();
  assert.equal(m.box().hidden, true);
  assert.deepEqual(m.posts(), [['POST', '/api/chainflow', { flow: 'medium' }]]);
  await m.btn('fable').click(); await settle();
  await m.btn('medium').click(); await settle();
  assert.equal(m.box().hidden, true, 'the pressed button still closes the field'); assert.equal(m.posts().length, 1);

  const ro = mount({ ...ANSWER, canSwitch: false }); await settle();
  for (const f of ['medium', 'advanced', 'fable']) assert.equal(ro.btn(f).disabled, true, `${f} disabled`);
  await ro.btn('fable').click(); await settle();
  assert.equal(ro.box().hidden, true); assert.equal(ro.posts().length, 0);

  const old = mount({ ...ANSWER, hours: undefined }); await settle();
  assert.equal(old.btn('fable').disabled, true, 'old server: no hours, Fable off');
  assert.equal(old.btn('medium').disabled, false);
  await old.btn('fable').click(); await settle(); assert.equal(old.box().hidden, true);
});

test('FLW-T75 §5 the chip counts down from leftMs on its own timer: 5h 12m, then minutes, then <1m', async () => {
  const m = mount(fableAnswer(5 * H + 12 * M + 30_000)); await settle();
  assert.equal(m.chip().textContent, 'Flow: Fable 5h 12m');
  assert.equal(m.live().length, 1); assert.equal(m.live()[0].ms, 1000); assert.equal(m.scheduled.length, 1);
  m.clock.t += 5 * H; m.live()[0].fn();
  assert.equal(m.chip().textContent, 'Flow: Fable 12m');
  m.clock.t += 12 * M; m.live()[0].fn();
  assert.equal(m.chip().textContent, 'Flow: Fable <1m');
});

test('FLW-T75 §5 at 0 the chip reads Advanced with Advanced pressed, one GET, no reload; a server still on fable is drawn', async () => {
  const m = mount(fableAnswer(90_000)); await settle();
  m.state.get = ANSWER; const getsBefore = m.gets().length;
  m.clock.t += 90_000; m.live()[0].fn();
  assert.equal(m.chip().textContent, 'Flow: Advanced');
  assert.equal(m.btn('advanced').getAttribute('aria-pressed'), 'true'); assert.equal(m.btn('fable').getAttribute('aria-pressed'), 'false');
  assert.equal(m.live().length, 0, 'countdown stopped');
  await settle();
  assert.equal(m.gets().length, getsBefore + 1, 'refresh once'); assert.equal(m.posts().length, 0);

  const s = mount(fableAnswer(1000)); await settle();
  s.state.get = fableAnswer(3 * H); s.clock.t += 1000; s.live()[0].fn(); await settle();
  assert.equal(s.chip().textContent, 'Flow: Fable 3h 0m', 'server answer wins');
  assert.equal(s.live().length, 1, 'one countdown, not two');
});

test('FLW-T75 §5 the countdown runs only in fable; leaving fable or destroy stops it, destroy stops both timers', async () => {
  const m = mount(fableAnswer(2 * H)); await settle();
  await m.btn('advanced').click(); await settle(); await m.yes().click(); await settle();
  assert.equal(m.live().length, 0, 'stopped on Advanced'); assert.equal(m.chip().textContent, 'Flow: Advanced');
  const d = mount(fableAnswer(2 * H)); await settle();
  d.sw.destroy();
  assert.equal(d.live().length, 0); assert.equal(d.stops.schedule, 1); assert.equal(d.stops.tick, 1);
  const z = mount(fableAnswer(0)); await settle();
  assert.equal(z.live().length, 0, 'no countdown when nothing is left');
});

test('FLW-T75 §6 flowswitch.css: the field width is in em and every font size rides on var(--fs-bump)', () => {
  const css = readFileSync(join(ROOT, 'public/flowswitch.css'), 'utf8');
  const i = css.indexOf('.fswhours input'); assert.ok(i >= 0, 'css has .fswhours input');
  const rule = css.slice(css.indexOf('{', i), css.indexOf('}', i));
  assert.match(rule, /width\s*:\s*[\d.]+em/); assert.match(rule, /font-size\s*:[^;}]*var\(--fs-bump\)/);
  assert.match(css, /\.fswhours\[hidden\]\s*\{\s*display\s*:\s*none/);
  for (const v of [...css.matchAll(/font-size\s*:\s*([^;}]+)/g)].map((x) => x[1])) assert.match(v, /var\(--fs-bump\)/, `font size ${v}`);
});

test('FLW-T75 §7 in fable, Medium or Advanced first asks "End Fable early?"; No and Esc send nothing, Yes posts once', async () => {
  const m = mount(fableAnswer(4 * H)); await settle();
  assert.equal(m.ask().hidden, true, 'not asked at start');
  const kids = [...m.el.children]; assert.ok(kids.indexOf(m.ask()) > kids.indexOf(m.box()) && kids.indexOf(m.ask()) < kids.indexOf(m.status()), 'ask sits before the Mac word');
  await m.btn('advanced').click(); await settle();
  assert.equal(m.ask().hidden, false); assert.ok(m.ask().textContent.includes('End Fable early?'), m.ask().textContent);
  assert.equal(m.posts().length, 0, 'no POST before Yes');
  assert.equal(m.document.activeElement, m.no(), 'focus on No, the safe answer');
  await m.no().click(); await settle();
  assert.equal(m.ask().hidden, true); assert.equal(m.posts().length, 0, 'none after No');
  assert.equal(m.document.activeElement, m.btn('advanced'), 'focus back on the pressed button');
  await m.btn('medium').click(); await settle();
  await m.document.fire(m.no(), 'keydown', { key: 'Escape' }); await settle();
  assert.equal(m.ask().hidden, true); assert.equal(m.posts().length, 0, 'Esc = No');
  assert.equal(m.document.activeElement, m.btn('medium'));
  await m.btn('medium').click(); await settle();
  await m.yes().click(); await settle();
  assert.deepEqual(m.posts(), [['POST', '/api/chainflow', { flow: 'medium' }]], 'one POST after Yes, for the button pressed');
  assert.equal(m.ask().hidden, true); assert.equal(m.chip().textContent, 'Flow: Medium');
  await m.btn('advanced').click(); await settle();
  assert.equal(m.ask().hidden, true, 'not asked when the flow is not fable'); assert.equal(m.posts().length, 2);
  const f = mount(fableAnswer(4 * H)); await settle();
  await f.btn('fable').click(); await settle(); assert.equal(f.ask().hidden, true, 'Fable itself never asks');
  await f.btn('advanced').click(); await settle(); assert.equal(f.box().hidden, true, 'asking closes the hours field');
});

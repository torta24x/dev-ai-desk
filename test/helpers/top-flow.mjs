// Helper of TOP-T6, T7 (T-0449): public/flowswitch.js on test/helpers/bab-dom.mjs with the real public/overlay.js.
// Not a test: the CI glob is test/**/*.test.mjs.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { browserPage } from './bab-dom.mjs';
import { mountFlowSwitch } from '../../public/flowswitch.js';
import { stageModels } from '../../src/chain-flow.mjs';
import { PINNED_SITE } from '../fixtures/pins.mjs';

export const MODELS = { medium: stageModels('medium'), advanced: stageModels('advanced'), advanced2: stageModels('advanced2'), advanced3: stageModels('advanced3') };
export const ANSWER = { flow: 'advanced', canSwitch: true, pinned: false, mac: { flow: null }, models: MODELS };
export const settle = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)); };

export async function flowBox({ first = ANSWER, onLevels = undefined, canLevels = undefined, hold = false } = {}) {
  globalThis.DeskSite = PINNED_SITE;
  const p = browserPage({ width: 1366, height: 768 }); const el = p.el('span', { id: 'flowSw' }); p.body.append(el);
  const ctx = vm.createContext({ document: p.doc }); vm.runInContext(readFileSync(new URL('../../public/overlay.js', import.meta.url), 'utf8'), ctx); const overlay = ctx.DeskOverlay;
  const calls = []; const state = { get: first, fail: null, waits: [] };
  const call = async (method, path, body) => {
    calls.push([method, path, body]); if (method === 'GET') { if (state.get === null) throw new Error('the desk does not answer'); return state.get; }
    if (hold) await new Promise((r) => state.waits.push(r));
    if (state.fail) throw new Error(state.fail); state.get = { ...state.get, flow: body.flow }; return state.get;
  };
  const extra = {}; if (onLevels !== undefined) extra.onLevels = onLevels; if (canLevels !== undefined) extra.canLevels = canLevels;
  const sw = mountFlowSwitch({ document: p.doc, el, call, schedule: () => () => {}, overlay, ...extra });
  await settle();
  const $ = {
    btn: () => el.querySelector('button[data-flow-chip]'), chip: () => el.querySelector('[data-flow-chip]'), menu: () => p.doc.getElementById('flowMenu'),
    rows: () => ($.menu() ? $.menu().querySelectorAll('button[data-flow]') : []), status: () => $.menu()?.querySelector('[data-flow-mac]') ?? el.querySelector('[data-flow-mac]'), levels: () => $.menu()?.querySelector('[data-testid="top-flow-levels"]'),
    posts: () => calls.filter((c) => c[0] === 'POST'),
    // a key as a browser sends it: keydown, and for Enter and Space on a button the click that follows unless the page stopped it
    key: async (target, k) => { const ev = p.fire(target, 'keydown', { key: k }); await Promise.all(ev.waits); if ((k === 'Enter' || k === ' ') && target.tagName.toUpperCase() === 'BUTTON' && !ev.defaultPrevented) await p.doc.fire(target, 'click', { button: 0 }); await settle(); return ev; },
    click: async (n) => { await p.doc.fire(n, 'click', { button: 0 }); await settle(); },
  };
  return { p, el, calls, state, sw, overlay, ...$ };
}

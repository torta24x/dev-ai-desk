// GVW-T10 [sev:high] Dev Desk T-0256: the page parts a guest and an owner see: deploy, machines, sessions, activity.
// Lead (not owner words): "a guest gets nothing of private projects and no folder path, command or machine address, in any answer." What is not told is
// drawn as a dash or left out, never as 0 or "none yet"; the page of an owner reads as before. A fake page, no browser (the browser: e2e/guest-view-page.mjs).
// GVW-T10 s1 deploy, guest: the status is a dash, a step has its owner and no empty rows.
// GVW-T10 s2 machines: a guest has no Refresh and reads a dash where a number is not told; an owner reads 0.
// GVW-T10 s3 sessions: a guest with none reads one line; an owner reads the counts; still reading says so.
// GVW-T10 s4 activity, the machine word: an owner reads QServer as before, a guest nothing.
// GVW-T10 s5 activity, usage of nothing: 0 for an owner, a dash for a guest.
// GVW-T10 s6 activity, agent panel: Folder and Files for an owner, gone for a guest.
// GVW-T10 s7 deploy, owner with an empty state file: 0 items, as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PINNED_SITE } from './fixtures/pins.mjs'; // T-0425: this test holds what OUR desk shows
import { readFileSync } from 'node:fs';
import { makeDocument } from './fake-dom.mjs';
import { GRAPHS } from '../src/pipeline.mjs';
import { guestPipeline } from '../src/guest-misc.mjs';
globalThis.DeskSite = PINNED_SITE; // as index.html does with the board answer of our desk

const doc = makeDocument(); globalThis.document = doc; await import('../public/overlay.js'); await import('../public/deploy.js');
const { mountSystem } = await import('../public/system.js');

test('GVW-T10 s1 deploy, guest: the status is a dash, a step has its owner and no empty rows', async () => {
  const seg = globalThis.DeskDeploy.mount({ document: doc, api: async () => guestPipeline({ graphs: GRAPHS, states: [] }), schedule: () => () => {} }); doc.body.append(seg.el); await seg.load();
  assert.equal(seg.el.querySelectorAll('.dstatus')[0].textContent, 'Items in the pipeline: -');
  seg.el.querySelectorAll('[data-node]')[0].click(); const p = seg.el.querySelectorAll('.dpanel')[0].textContent;
  assert.match(p, /Owner/); assert.doesNotMatch(p, /undefined|What it does|Inputs|Outputs|Command|Now here|None yet/);
});

test('GVW-T10 s2 machines: a guest has no Refresh and reads a dash where a number is not told; an owner reads 0', async () => {
  for (const can of [true, false]) { const root = doc.createElement('div'); doc.body.append(root); const m = mountSystem({ document: doc, root, watching: () => true, schedule: () => () => {}, ageSchedule: () => () => {}, ...(can ? {} : { canRefresh: () => false }),
    api: async () => ({ refreshMs: 10000, now: 1e9, machines: [{ name: 'Machine 1', state: 'live', local: true, at: 1e9 }], pending: { total: can ? 0 : null, ci: null, tickets: [], ticketN: can ? 0 : null } }) }); await m.show(); m.hide?.();
    assert.equal(root.querySelectorAll('.sysrefresh')[0].hidden === true, !can); assert.match(root.textContent, can ? /Pending 0.*Held by load 0/ : /Pending -.*Held by load -/); }
});

test('GVW-T10 s3 sessions: a guest with none reads one line; an owner reads the counts; still reading says so', () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8'); const from = html.indexOf('const NO_OPEN_SESSION'); assert.ok(from > 0); const src = html.slice(from, html.indexOf('\n}', html.indexOf('function sessionsView(a)')) + 2);
  const make = new Function('el', 'isGuest', 'fmt', 'when', 'sortCell', 'readNote', 'bigNote', `${src}; return sessionsView;`); const v = (g) => make((t, p = {}, ...k) => [p.textContent, ...k].flat(9).join(' '), () => g, String, String, String, () => '', () => '');
  const zero = { summary: { sessions: 0, agentsRunning: 0, total: 0, cacheRead: 0, byRepo: {}, byModel: {} }, sessions: [] };
  assert.deepEqual(v(true)({ summary: null, sessions: [] }), ['No open project has sessions']); assert.deepEqual(v(true)(zero), ['No open project has sessions']); assert.deepEqual(v(true)({ reading: true, summary: null, sessions: [] }), ['Reading the session logs']); assert.equal(v(false)(zero).length, 4);
});
const { createActivity } = await import('../public/activity.js'); const F = await import('../public/flow.js');
const card = async (guest, more = {}) => { const el = doc.createElement('div'); doc.body.append(el); const a1 = { id: 'A1', kind: 'lead', name: 'zz lead', state: 'active', model: 'm', colour: 'green', ...more };
  const usage = { plan: null, byModel: {}, bySource: {}, total: 0, cacheRead: 0, agents: 0, sessions: 0, since: null, lastActivity: null };
  const a = createActivity({ document: doc, browser: { DeskBoard: { card: { isGuest: () => guest } } }, api: async (p) => (p.startsWith('/api/flow/agents/') ? { ...a1, prompt: 'x' } : p.startsWith('/api/flow/agents') ? [a1] : p.startsWith('/api/flow/tasks') ? [] : p === '/api/flow/usage' ? usage : { nodes: [], edges: [], summary: {} }),
    openPanel: async () => true, overlay: null, schedule: () => () => {}, now: () => 0 }); await a.render(el); await a.openAgent('A1'); 
  return { mach: el.querySelectorAll('.fmach').map((n) => n.textContent), usage: el.querySelectorAll('.fusage')[0].textContent, el, a }; };

test('GVW-T10 s4 activity, the machine word: an owner reads QServer as before, a guest nothing', async () => {
  assert.equal(F.machineLabel(undefined), 'QServer'); assert.deepEqual((await card(false)).mach, ['QServer']); assert.deepEqual((await card(true)).mach, []); assert.deepEqual((await card(true, { machine: 'mac' })).mach, ['Mac']);
});

test('GVW-T10 s5 activity, usage of nothing: 0 for an owner, a dash for a guest', async () => { assert.match((await card(false)).usage, /0 agents in 0 sessions/); assert.doesNotMatch((await card(true)).usage, /0 agents/); });

test('GVW-T10 s6 activity, agent panel: Folder and Files for an owner, gone for a guest', async () => {
  for (const guest of [false, true]) { let panel; const el = doc.createElement('div'); doc.body.append(el);
    const a = createActivity({ document: doc, browser: { DeskBoard: { card: { isGuest: () => guest } } }, api: async (p) => { if (p.startsWith('/api/flow/agents/')) return { id: 'A1', name: 'n', state: 'ended' }; if (p.startsWith('/api/flow/agents') || p.startsWith('/api/flow/tasks')) return []; if (p === '/api/flow/usage') return { byModel: {}, bySource: {} }; return { nodes: [], edges: [], summary: {} }; }, openPanel: async (x) => { panel = x; return true; }, overlay: null, schedule: () => () => {}, now: () => 0 });
    await a.render(el); await a.openAgent('A1'); assert.equal(/Folder/.test(panel.textContent) && /No files touched/.test(panel.textContent), !guest, `guest ${guest}`); }
});

test('GVW-T10 s7 deploy, owner with an empty state file: 0 items, as before', async () => {
  const seg = globalThis.DeskDeploy.mount({ document: doc, api: async () => ({ graphs: GRAPHS, states: [], items: [], runs: {}, red: { nodes: [], edges: [] }, updatedAt: null }), schedule: () => () => {} }); doc.body.append(seg.el); await seg.load();
  assert.equal(seg.el.querySelectorAll('.dstatus')[0].textContent, '0 items in the pipeline');
});

// Seam: public/panel.js, the left side panel, driven through a small stand-in for the page's DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
// Nodes with children, text, values, listeners and bubbling: what the panel uses and no more.
function dom() {
  const listeners = {};
  const make = (tag) => {
    const n = { tagName: tag.toUpperCase(), children: [], parent: null, dataset: {}, style: {}, className: '', value: '', hidden: false, disabled: false, own: {},
      append(...kids) { for (const k of kids) { if (k === '' || k == null) continue; const c = typeof k === 'object' ? k : text(String(k)); c.parent = n; n.children.push(c); } },
      replaceChildren(...kids) { n.children = []; n.append(...kids); },
      remove() { if (n.parent) n.parent.children = n.parent.children.filter((c) => c !== n); n.parent = null; },
      contains(x) { for (let y = x; y; y = y.parent) if (y === n) return true; return false; },
      addEventListener(type, fn) { (n.own[type] ??= []).push(fn); },
      focus() {}, select() {}, setAttribute(k, v) { n[k] = v; }, getAttribute(k) { return n[k]; },
      get textContent() { return n.children.map((c) => c.textContent).join(''); },
      set textContent(v) { n.children = []; if (v !== '' && v != null) n.append(String(v)); },
    };
    return n;
  };
  const text = (s) => ({ textContent: s, children: [], parent: null });
  const document = { createElement: make, body: make('body'), addEventListener: (type, fn) => (listeners[type] ??= []).push(fn) };
  const fire = async (target, type, extra = {}) => {
    const ev = { type, target, key: extra.key, stopped: false, stopPropagation() { ev.stopped = true; }, preventDefault() {} };
    for (let x = target; x && !ev.stopped; x = x.parent) { for (const fn of x.own?.[type] ?? []) await fn(ev); if (x['on' + type]) await x['on' + type](ev); }
    if (!ev.stopped) for (const fn of listeners[type] ?? []) await fn(ev);
    await new Promise((r) => setTimeout(r, 0));
  };
  return { document, fire };
}
const all = (n, pred, out = []) => { if (pred(n)) out.push(n); for (const c of n.children ?? []) all(c, pred, out); return out; };
const one = (n, pred) => all(n, pred)[0];
const MOVES = { inbox: ['ready', 'duplicate'], ready: ['building', 'inbox'], building: ['review', 'ready'], review: ['building', 'waiting_owner'], waiting_owner: ['done', 'building'], done: [], duplicate: [] };
const TICKET = { key: 'T-0007', name: 'Slab pieces', status: 'review', priority: 'normal', version: 'R1', category: 'Estimation', feature: 'Slabs', repo: 'AC_ERP',
  agent: 'builder-1', model: 'opus', branch: 'feature/t-0007', finalBranch: null, ownerWords: 'read slabs\nfrom the drawing', prompt: 'Build it test first.',
  acceptance: 'tests green', fields: { blocker: { what: 'needs DWG sample', evidence: 'no file', solution: 'send one', word: 'sample sent' }, checks: 'gate 57 pass', commits: ['abc123'] },
  claims: ['src/a.js'], history: [{ at: '2026-11-20T10:00:00Z', who: 'manager', action: 'moved', detail: { from: 'building', to: 'review' } }] };

function panel({ owner = false, answers = {}, confirm = () => false } = {}) {
  const { document, fire } = dom(); const box = { document, confirm }; const calls = [];
  vm.runInNewContext(readFileSync(join(DIR, 'overlay.js'), 'utf8'), box);
  vm.runInNewContext(readFileSync(join(DIR, 'panel.js'), 'utf8'), box);
  const api = async (method, path, body) => { calls.push([method, path, JSON.parse(JSON.stringify(body ?? null))]); const a = answers[`${method} ${path}`];
    if (a instanceof Error) throw a; return a ?? { ...TICKET, ...(body?.to ? { status: body.to } : {}) }; };
  const p = box.DeskPanel.create({ document, api, moves: MOVES, isOwner: () => owner, onChange: () => {}, confirm: (q) => box.confirm(q) });
  document.body.append(p.el);
  return { p, el: p.el, calls, fire, document, overlay: box.DeskOverlay };
}
const field = (el, key) => one(el, (n) => n.dataset?.field === key);

test('the panel shows the ticket as a header, a fields grid and cards, read-only where the viewer may not edit', async () => {
  const { p, el } = panel();
  p.open(TICKET);
  assert.match(el.className, /open/);
  const text = el.textContent;
  for (const s of ['T-0007', 'Slab pieces', 'Testing, review', 'Owner words', 'read slabs', 'Prompt', 'Acceptance', 'needs DWG sample', 'Say: sample sent', 'gate 57 pass', 'src/a.js', 'manager', 'Building to Testing, review'])
    assert.ok(text.includes(s), `missing ${s}`);
  for (const k of ['version', 'category', 'feature', 'repo', 'agent', 'model', 'branch']) assert.equal(field(el, k).dataset.editable, 'yes', k);
  for (const k of ['finalBranch', 'pr']) assert.equal(field(el, k).dataset.editable, 'no', k);
  const owner = panel({ owner: true }); owner.p.open(TICKET);
  assert.equal(field(owner.el, 'pr').dataset.editable, 'yes');
});

test('the status menu offers only the moves the store allows, and a refusal shows in the panel', async () => {
  const { p, el, fire, calls } = panel({ answers: { 'POST /api/tickets/T-0007/move': new Error('T-0007 needs fields.review before it waits on the owner') } });
  p.open(TICKET);
  await fire(one(el, (n) => n.dataset?.role === 'status'), 'click');
  const menu = one(el, (n) => n.dataset?.role === 'moves');
  assert.deepEqual(menu.children.map((b) => b.textContent), ['Building', 'Waiting on you']);
  await fire(menu.children[1], 'click');
  assert.deepEqual(calls.at(-1), ['POST', '/api/tickets/T-0007/move', { to: 'waiting_owner' }]);
  assert.match(one(el, (n) => n.dataset?.role === 'error-status').textContent, /needs fields.review/);
});

test('an inline edit saves through the API in the shape the store wants, and a refusal shows beside the field', async () => {
  const { p, el, fire, calls } = panel({ owner: true, answers: { 'PATCH /api/tickets/T-0007': new Error('only an owner sets fields.pr, not manager') } });
  p.open(TICKET);
  await fire(one(field(el, 'pr'), (n) => n.dataset?.role === 'value'), 'click');
  const input = one(field(el, 'pr'), (n) => n.tagName === 'INPUT'); input.value = 'https://github.com/x/y/pull/9';
  await fire(input, 'keydown', { key: 'Enter' });
  assert.deepEqual(calls.at(-1), ['PATCH', '/api/tickets/T-0007', { fields: { pr: 'https://github.com/x/y/pull/9' } }]);
  assert.match(one(field(el, 'pr'), (n) => n.dataset?.role === 'error').textContent, /only an owner/);
  const ok = panel({ owner: true }); ok.p.open(TICKET);
  for (const [k, patch] of [['finalBranch', { finalBranch: 'dev' }], ['agent', { agent: 'dev' }], ['feature', { feature: 'dev' }]]) {
    await ok.fire(one(field(ok.el, k), (n) => n.dataset?.role === 'value'), 'click');
    const i = one(field(ok.el, k), (n) => n.tagName === 'INPUT'); i.value = 'dev'; await ok.fire(i, 'keydown', { key: 'Enter' });
    assert.deepEqual(ok.calls.at(-1), ['PATCH', '/api/tickets/T-0007', patch]);
  }
});

test('closing with an unsaved edit saves it first, and asks before dropping one the store refused', async () => {
  const good = panel(); good.p.open(TICKET);
  await good.fire(one(field(good.el, 'agent'), (n) => n.dataset?.role === 'value'), 'click');
  one(field(good.el, 'agent'), (n) => n.tagName === 'INPUT').value = 'builder-9';
  await good.fire(good.document.body, 'mousedown');
  assert.deepEqual(good.calls.at(-1), ['PATCH', '/api/tickets/T-0007', { agent: 'builder-9' }]);
  assert.doesNotMatch(good.el.className, /open/);

  let asked = 0; const bad = panel({ answers: { 'PATCH /api/tickets/T-0007': new Error('agent must be some text') }, confirm: () => { asked++; return false; } });
  bad.p.open(TICKET);
  await bad.fire(one(field(bad.el, 'agent'), (n) => n.dataset?.role === 'value'), 'click');
  one(field(bad.el, 'agent'), (n) => n.tagName === 'INPUT').value = ' ';
  await bad.fire(bad.document.body, 'keydown', { key: 'Escape' });
  assert.equal(asked, 1); assert.match(bad.el.className, /open/);
});

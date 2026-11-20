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
    if (a instanceof Error) throw a; if (a && typeof a.then === 'function') return a; return a ?? { ...TICKET, ...(body?.to ? { status: body.to } : {}) }; };
  const p = box.DeskPanel.create({ document, api, moves: MOVES, isOwner: () => owner, onChange: () => {}, confirm: (q) => box.confirm(q) });
  document.body.append(p.el);
  return { p, el: p.el, calls, fire, document, overlay: box.DeskOverlay, setAnswer: (k, v) => { answers[k] = v; } };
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

const NOW = Date.parse('2026-11-20T12:00:00Z');
const loadPanel = () => { const { document } = dom(); const box = { document }; vm.runInNewContext(readFileSync(join(DIR, 'overlay.js'), 'utf8'), box); vm.runInNewContext(readFileSync(join(DIR, 'panel.js'), 'utf8'), box); return { P: box.DeskPanel, document }; };

test('a card says what it is, where it is, whose move is next, and how old it is, in plain words', () => {
  const { P } = loadPanel(); const card = (o) => JSON.parse(JSON.stringify(P.cardView({ ...TICKET, createdAt: '2026-11-17T12:00:00Z', ...o }, NOW)));
  assert.deepEqual(card({}), { key: 'T-0007', title: 'Slab pieces', status: 'Testing, review', next: 'Next: you, say "sample sent"', model: 'opus',
    blocker: 'Blocked: needs DWG sample', eta: '', age: '3 days old', where: 'Estimation / Slabs' });
  const free = { fields: {} };
  assert.equal(card({ ...free, status: 'building' }).next, 'Next: builder-1');
  assert.equal(card({ ...free, status: 'waiting_owner' }).next, 'Next: you');
  assert.equal(card({ ...free, status: 'inbox', agent: null }).next, 'Next: manager');
  assert.equal(card({ ...free, status: 'done' }).next, '');
  assert.equal(card({ ...free, fields: { eta: '2026-11-21' }, createdAt: '2026-11-20T09:00:00Z' }).age, '3 hours old');
  assert.equal(card({ ...free, fields: { eta: '2026-11-21' } }).eta, 'ETA 2026-11-21');
});

test('the quick look shows the first line of the owner words, a short prompt, the blocker and the last three history lines', () => {
  const { P, document } = loadPanel();
  const hist = ['created', 'updated', 'claimed', 'moved'].map((action, i) => ({ at: `2026-11-20T0${i}:00:00Z`, who: i === 3 ? 'builder-1' : 'manager', action, detail: action === 'moved' ? { from: 'building', to: 'review' } : {} }));
  const look = P.quickLook(document, { ...TICKET, prompt: 'x'.repeat(400), history: hist });
  const text = look.textContent;
  assert.ok(text.includes('read slabs') && !text.includes('from the drawing'), 'owner words: first line only');
  assert.ok(text.includes('x'.repeat(150)) && !text.includes('x'.repeat(200)), 'prompt: a summary');
  assert.ok(text.includes('needs DWG sample'));
  assert.ok(text.includes('Building to Testing, review') && text.includes('claimed') && text.includes('updated') && !text.includes('created'));
});

test('Close while a refused save is still on its way still asks before dropping the edit', async () => {
  let release; const slow = new Promise((r) => (release = r)); let asked = 0;
  const p = panel({ confirm: () => { asked++; return false; } });
  p.p.open(TICKET);
  await p.fire(one(field(p.el, 'version'), (n) => n.dataset?.role === 'value'), 'click');
  const input = one(field(p.el, 'version'), (n) => n.tagName === 'INPUT'); input.value = '';
  p.setAnswer('PATCH /api/tickets/T-0007', slow.then(() => { throw new Error('version is required'); }));
  const blur = p.fire(input, 'blur');                                             // pressing Close blurs the input first
  const closing = p.fire(one(p.el, (n) => n.textContent === 'Close' && n.tagName === 'BUTTON'), 'click');
  release(); await blur; await closing;
  assert.equal(asked, 1); assert.match(p.el.className, /open/);
});

test('opening another ticket keeps a refused edit when the owner says so, and a late answer never mixes tickets', async () => {
  const p = panel({ confirm: () => false, answers: { 'PATCH /api/tickets/T-0007': new Error('agent must be some text') } });
  p.p.open(TICKET);
  await p.fire(one(field(p.el, 'agent'), (n) => n.dataset?.role === 'value'), 'click');
  one(field(p.el, 'agent'), (n) => n.tagName === 'INPUT').value = ' x';
  await p.p.open({ ...TICKET, key: 'T-0008', name: 'Other' });
  assert.equal(p.p.ticket.key, 'T-0007');
  let release; p.setAnswer('PATCH /api/tickets/T-0007', new Promise((r) => (release = r)).then(() => ({ ...TICKET, name: 'Late' })));
  const saving = p.fire(one(field(p.el, 'agent'), (n) => n.tagName === 'INPUT'), 'keydown', { key: 'Enter' });
  await new Promise((r) => setTimeout(r, 0));
  release(); await saving;
  assert.equal(p.p.ticket.key, 'T-0007');
});

test('the status menu never offers Repeat, which needs the original ticket', async () => {
  const { p, el, fire } = panel(); p.open({ ...TICKET, status: 'inbox', fields: {} });
  await fire(one(el, (n) => n.dataset?.role === 'status'), 'click');
  assert.deepEqual(one(el, (n) => n.dataset?.role === 'moves').children.map((b) => b.textContent), ['Ready']);
});

test('the panel shows the proof and cost the owner decides on', () => {
  const { p, el } = panel();
  p.open({ ...TICKET, duplicateOf: 'T-0002', receivedFrom: 'owner', receivedVia: 'phone', createdAt: '2026-11-19T10:00:00Z', startedAt: '2026-11-19T11:00:00Z', endedAt: null,
    fields: { ...TICKET.fields, screenshots: ['https://x.example/a.png'], tokens: { opus: 1200 }, artifact: 'https://claude.ai/artifact/abc', retries: 2, sensitive: true, machine: 'QServer', account: 'work' } });
  const text = el.textContent;
  for (const s of ['Repeats T-0002', 'owner', 'phone', 'QServer', 'work', 'opus', '1200', 'https://claude.ai/artifact/abc', 'Retries', '2', 'second checker'])
    assert.ok(text.includes(s), `missing ${s}`);
  assert.ok(all(el, (n) => n.tagName === 'IMG' && n.src === 'https://x.example/a.png').length === 1, 'screenshot not shown');
});

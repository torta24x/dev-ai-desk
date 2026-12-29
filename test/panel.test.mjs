// Seam: public/panel.js, the left side panel, driven through a small stand-in for the page's DOM.
// Re-pinned 2026-12-29 (T-0324): structure only. The fields stand in six categories, most important first (owner: "The hierarchy in which we follow top to down has to be most important to
//   least important"); an owner field that is empty is not shown to others; the blocker of the quick look stands before the owner line; proof and cost, the pause file and the prompts of
//   moves are each in their category. A ticket with no asks opens the new-ask box by "+ Ask" (one press added in "asks review"). Every other edit, ask, refusal, move and pause test is as it was.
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
const MOVES = { inbox: ['ready', 'duplicate'], ready: ['building', 'inbox'], building: ['review', 'ready', 'paused'], paused: ['building', 'ready'], review: ['building', 'waiting_owner'], waiting_owner: ['done', 'building'], done: [], duplicate: [] };
const TICKET = { key: 'T-0007', name: 'Slab pieces', status: 'review', priority: 'normal', version: 'R1', category: 'Estimation', feature: 'Slabs', repo: 'AC_ERP',
  agent: 'builder-1', model: 'opus', branch: 'feature/t-0007', finalBranch: null, ownerWords: 'read slabs\nfrom the drawing', prompt: 'Build it test first.',
  acceptance: 'tests green', fields: { blocker: { what: 'needs DWG sample', evidence: 'no file', solution: 'send one', word: 'sample sent' }, checks: 'gate 57 pass', commits: ['abc123'] },
  claims: ['src/a.js'], history: [{ at: '2026-11-20T10:00:00Z', who: 'manager', action: 'moved', detail: { from: 'building', to: 'review' } }] };

function panel({ owner = false, answers = {}, confirm = () => false } = {}) {
  const { document, fire } = dom(); const box = { document, confirm }; const calls = [];
  vm.runInNewContext(readFileSync(join(DIR, 'overlay.js'), 'utf8'), box);
  vm.runInNewContext(readFileSync(join(DIR, 'panel.js'), 'utf8'), box);
  const api = async (method, path, body) => { calls.push([method, path, JSON.parse(JSON.stringify(body ?? null))]); const a = answers[`${method} ${path}`];
    if (a instanceof Error) throw a; if (typeof a === 'function') return a(body); if (a && typeof a.then === 'function') return a; return a ?? { ...TICKET, ...(body?.to ? { status: body.to } : {}) }; };
  const pauses = [];
  const p = box.DeskPanel.create({ document, api, moves: MOVES, isOwner: () => owner, onChange: () => {}, confirm: (q) => box.confirm(q), requestPause: (t) => pauses.push(t.key) });
  document.body.append(p.el);
  return { p, el: p.el, calls, fire, document, pauses, overlay: box.DeskOverlay, setAnswer: (k, v) => { answers[k] = v; } };
}
const field = (el, key) => one(el, (n) => n.dataset?.field === key);

test('the panel shows the ticket as a header, a fields grid and cards, read-only where the viewer may not edit', async () => {
  const { p, el } = panel();
  p.open({ ...TICKET, finalBranch: 'dev', fields: { ...TICKET.fields, pr: 'none yet' } });
  assert.match(el.className, /open/);
  const text = el.textContent;
  for (const s of ['T-0007', 'Slab pieces', 'Testing, review', 'Needs you', 'Status', 'What', 'Result', 'Work', 'History', 'read slabs', 'Prompt', 'Acceptance', 'needs DWG sample', 'Say: sample sent', 'gate 57 pass', 'src/a.js', 'manager', 'Building to Testing, review'])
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
    blocker: 'Blocked: needs DWG sample', eta: '', age: '3 days old', pause: '', where: 'Estimation / Slabs', summary: 'read slabs' }); // Δ 2026-12-13 (T-0122): contract key summary, lead-approved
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
  assert.ok(text.includes('needs DWG sample') && text.indexOf('needs DWG sample') < text.indexOf('read slabs'), 'the blocker comes before the owner line');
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
  for (const s of ['Repeats T-0002', 'owner', 'phone', 'QServer', 'work', 'opus: 1200', 'https://claude.ai/artifact/abc', 'Retries', '2', 'second checker'])
    assert.ok(text.includes(s), `missing ${s}`);
  assert.ok(all(el, (n) => n.tagName === 'IMG' && n.src === 'https://x.example/a.png').length === 1, 'screenshot not shown');
  const cat = (id) => one(el, (n) => n.dataset?.cat === id).textContent;
  for (const [id, words] of Object.entries({ status: ['Repeats T-0002', 'second checker'], work: ['QServer', 'work', 'opus: 1200', 'Retries'], result: ['https://claude.ai/artifact/abc', 'gate 57 pass'], history: ['owner', 'phone'] })) for (const s of words) assert.ok(cat(id).includes(s), `${s} is not under ${id}`);
});

test('a paused card and a card waiting to pause say so plainly', () => {
  const { P } = loadPanel(); const card = (o) => JSON.parse(JSON.stringify(P.cardView({ ...TICKET, createdAt: '2026-11-20T11:00:00Z', fields: {}, ...o }, NOW)));
  assert.deepEqual([card({ status: 'paused' }).status, card({ status: 'paused' }).next], ['Paused', 'Next: manager, resume or back to Ready']);
  const asked = card({ status: 'building', fields: { pauseRequested: { by: 'owner', at: '2026-11-20T11:30:00Z' } } });
  assert.deepEqual([asked.pause, asked.next], ['Pause requested', 'Next: manager, save the work and pause']);
});

test('the Move to menu lists every column with the store\'s answer, and only allowed ones can be picked', async () => {
  const { P, document } = loadPanel(); const picked = [];
  const where = { inbox: { ok: false, reason: 'Not a next step' }, ready: { ok: true }, building: { ok: false, reason: 'Already here' }, paused: { ok: false, reason: 'Pause file not saved', code: 'no_pause_file' },
    review: { ok: true }, waiting_owner: { ok: false, reason: 'Not a next step' }, done: { ok: false, reason: 'Not a next step' }, duplicate: { ok: false, reason: 'Not a next step' } };
  const menu = P.moveMenu(document, { ...TICKET, status: 'building' }, where, (to) => picked.push(to));
  const items = menu.children.filter((c) => c.tagName === 'BUTTON');
  assert.deepEqual(items.map((b) => [b.textContent, b.disabled]), [['Inbox: Not a next step', true], ['Ready', false], ['Paused: ask the manager to pause', false],
    ['Testing, review', false], ['Waiting on you: Not a next step', true], ['Done: Not a next step', true]]);
  for (const b of items) if (b.onclick) await b.onclick();
  assert.deepEqual(picked, ['ready', 'paused', 'review']);
});

test('the Pause sheet says exactly what will happen before anything is asked', async () => {
  const { P, document } = loadPanel(); const seen = [];
  const row = { from: 'building', to: 'paused', label: 'Pause', shows: 'The manager asks the agent to save its work to data/pause/{key}-<time>.md, then stops it. Nothing is deleted.' };
  const sheet = P.pauseSheet(document, TICKET, row, { confirm: () => seen.push('confirm'), cancel: () => seen.push('cancel') });
  assert.match(sheet.textContent, /Pause T-0007/); assert.match(sheet.textContent, /data\/pause\/T-0007-<time>\.md/); assert.match(sheet.textContent, /Nothing is deleted/);
  const buttons = all(sheet, (n) => n.tagName === 'BUTTON');
  assert.deepEqual(buttons.map((b) => b.textContent), ['Ask the manager to pause', 'Cancel']);
  await buttons[0].onclick(); await buttons[1].onclick(); assert.deepEqual(seen, ['confirm', 'cancel']);
});

test('the panel shows the pause file link, a pending pause, and each move\'s action and prompt in the history', () => {
  const { p, el } = panel();
  p.open({ ...TICKET, status: 'paused', fields: { pauseFile: 'data/pause/T-0007-20261120.md', pauseRequested: { by: 'owner', at: '2026-11-20T11:00:00Z' } },
    history: [{ at: '2026-11-20T11:05:00Z', who: 'manager', action: 'moved', detail: { from: 'building', to: 'paused', action: 'Pause', prompt: 'Pause T-0007 now. Save to data/pause/...' } }] });
  const text = el.textContent;
  for (const s of ['Pause file', 'data/pause/T-0007-20261120.md', 'Pause requested by owner', 'Pause:', 'Building to Paused', 'Pause T-0007 now.']) assert.ok(text.includes(s), `missing ${s}`);
  const cat = (id) => one(el, (n) => n.dataset?.cat === id).textContent; assert.ok(cat('status').includes('data/pause/T-0007-20261120.md') && cat('status').includes('Pause requested by owner')); assert.ok(cat('history').includes('Pause T-0007 now.'));
});

test('Paused in the status menu asks for a pause through the sheet instead of moving', async () => {
  const { p, el, fire, calls, pauses } = panel(); p.open({ ...TICKET, status: 'building', fields: {} });
  await fire(one(el, (n) => n.dataset?.role === 'status'), 'click');
  const item = one(el, (n) => n.dataset?.role === 'moves').children.find((b) => b.textContent === 'Paused');
  calls.length = 0; await fire(item, 'click');
  assert.deepEqual([pauses, calls], [['T-0007'], []]);
});

test('review: a blocked ticket shows the owner\'s word first, even when paused; the last pause file stays visible', () => {
  const { P } = loadPanel();
  const v = JSON.parse(JSON.stringify(P.cardView({ ...TICKET, status: 'paused', createdAt: '2026-11-20T11:00:00Z' }, NOW)));
  assert.equal(v.next, 'Next: you, say "sample sent"');
  const { p, el } = panel(); p.open({ ...TICKET, status: 'building', fields: { lastPauseFile: 'data/pause/T-0007-1.md' } });
  assert.ok(el.textContent.includes('Last pause file') && el.textContent.includes('data/pause/T-0007-1.md'));
});

test('review: the Move to menu offers a pause request by the refusal code, not its wording', () => {
  const { P, document } = loadPanel();
  const where = { inbox: { ok: false, code: 'bad_move', reason: 'x' }, ready: { ok: true }, paused: { ok: false, code: 'no_pause_file', reason: 'Save work first' },
    review: { ok: true }, waiting_owner: { ok: false, code: 'bad_move', reason: 'x' }, done: { ok: false, code: 'bad_move', reason: 'x' } };
  const menu = P.moveMenu(document, { ...TICKET, status: 'building' }, where, () => {});
  assert.ok(menu.children.some((b) => b.textContent === 'Paused: ask the manager to pause' && !b.disabled));
});

test('the panel lists the sub-asks as T-00xx.n and edits them through the API, refusals inline', async () => {
  const asks = [{ n: 1, item: 'Chips', who: 'agent', state: 'doing', note: '' }, { n: 3, item: 'Panel', who: 'owner', state: 'stuck', note: 'needs a word' }];
  const p = panel(); p.setAnswer('PATCH /api/tickets/T-0007', (body) => ({ ...TICKET, fields: { ...body.fields } })); p.p.open({ ...TICKET, fields: { asks } });
  const card = one(p.el, (n) => n.dataset?.role === 'asks');
  for (const s of ['T-0007.1', 'Chips', 'T-0007.3', 'needs a word']) assert.ok(card.textContent.includes(s) || all(card, (n) => n.value === s).length, `missing ${s}`);
  const state = one(card, (n) => n.dataset?.ask === '1' && n.dataset?.part === 'state'); state.value = 'done';
  await p.fire(state, 'change');
  assert.deepEqual(p.calls.at(-1), ['PATCH', '/api/tickets/T-0007', { fields: { asks: [{ ...asks[0], state: 'done' }, asks[1]] }, asksBase: 0 }]);
  const card2 = one(p.el, (n) => n.dataset?.role === 'asks');
  const add = one(card2, (n) => n.dataset?.part === 'new-item'); add.value = 'Quick look';
  await p.fire(one(card2, (n) => n.textContent === 'Add ask' && n.tagName === 'BUTTON'), 'click');
  assert.deepEqual(p.calls.at(-1)[2].fields.asks.at(-1), { n: 4, item: 'Quick look', who: 'agent', state: 'next', note: '' });
  p.setAnswer('PATCH /api/tickets/T-0007', new Error('fields.asks item must be some text, at most 200 characters'));
  const item = one(one(p.el, (n) => n.dataset?.role === 'asks'), (n) => n.dataset?.ask === '1' && n.dataset?.part === 'item'); item.value = '';
  await p.fire(item, 'change');
  assert.match(one(p.el, (n) => n.dataset?.role === 'asks-error').textContent, /item must be some text/);
});

test('asks review: quick edits build on each other, a late answer never lands on another ticket, and closing waits and asks', async () => {
  const asks = [{ n: 1, item: 'Chips', who: 'agent', state: 'doing', note: '' }];
  let release; const gate = new Promise((r) => (release = r));
  const p = panel({ confirm: () => false });
  p.setAnswer('PATCH /api/tickets/T-0007', (body) => gate.then(() => ({ ...TICKET, fields: { ...body.fields } })));
  p.p.open({ ...TICKET, fields: { asks } });
  const card = one(p.el, (n) => n.dataset?.role === 'asks');
  const item = one(card, (n) => n.dataset?.ask === '1' && n.dataset?.part === 'item'); item.value = 'Chips with counts';
  const first = p.fire(item, 'change');
  one(card, (n) => n.dataset?.part === 'new-item').value = 'Quick look';
  const second = p.fire(one(card, (n) => n.textContent === 'Add ask' && n.tagName === 'BUTTON'), 'click');
  release(); await first; await second; await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(p.calls.at(-1)[2].fields.asks.map((a) => a.item), ['Chips with counts', 'Quick look']);

  let late; const slow = new Promise((r) => (late = r));
  p.setAnswer('PATCH /api/tickets/T-0007', () => slow.then(() => ({ ...TICKET, name: 'Late T-0007', fields: { asks } })));
  const st = one(one(p.el, (n) => n.dataset?.role === 'asks'), (n) => n.dataset?.ask === '1' && n.dataset?.part === 'state'); st.value = 'done';
  const saving = p.fire(st, 'change');
  const opening = p.p.open({ ...TICKET, key: 'T-0009', name: 'Other', fields: {} });
  late(); await saving; await opening;
  assert.equal(p.p.ticket.key, 'T-0009'); assert.doesNotMatch(p.el.textContent, /Late T-0007/);

  p.setAnswer('PATCH /api/tickets/T-0009', new Error('fields.asks item must be some text, at most 200 characters'));
  await p.fire(one(p.el, (n) => n.tagName === 'BUTTON' && n.textContent === '+ Ask'), 'click'); // T-0324: this ticket has no asks, so the box opens by a press; what the test holds is unchanged
  one(one(p.el, (n) => n.dataset?.role === 'asks'), (n) => n.dataset?.part === 'new-item').value = ' ';
  await p.fire(one(one(p.el, (n) => n.dataset?.role === 'asks'), (n) => n.textContent === 'Add ask' && n.tagName === 'BUTTON'), 'click');
  await p.fire(p.document.body, 'keydown', { key: 'Escape' });
  assert.match(p.el.className, /open/); // the refused ask was not dropped without asking
});

test('round 10: asks are saved from the version the panel loaded, and a stale one reloads the ticket and says so', async () => {
  const asks = [{ n: 1, item: 'Chips', who: 'agent', state: 'doing', note: '' }];
  const p = panel(); const stale = Object.assign(new Error('T-0007\'s asks changed since you loaded it'), { reason: 'Asks changed, reload' });
  p.setAnswer('PATCH /api/tickets/T-0007', stale);
  p.setAnswer('GET /api/tickets/T-0007', { ...TICKET, fields: { asksRev: 3, asks: [{ ...asks[0], state: 'done' }] } });
  p.p.open({ ...TICKET, fields: { asksRev: 2, asks } });
  const st = one(one(p.el, (n) => n.dataset?.role === 'asks'), (n) => n.dataset?.ask === '1' && n.dataset?.part === 'state'); st.value = 'stuck';
  await p.fire(st, 'change'); await new Promise((r) => setTimeout(r, 10));
  assert.equal(p.calls.find(([m]) => m === 'PATCH')[2].asksBase, 2);
  assert.deepEqual(p.calls.at(-1).slice(0, 2), ['GET', '/api/tickets/T-0007']);
  assert.equal(one(one(p.el, (n) => n.dataset?.role === 'asks'), (n) => n.dataset?.ask === '1' && n.dataset?.part === 'state').value, 'done');
  assert.match(one(p.el, (n) => n.dataset?.role === 'asks-error').textContent, /changed.*reloaded/i);
});

test('round 10 review: a late field answer never rolls back the asks the panel already saved', async () => {
  let release; const gate = new Promise((r) => (release = r));
  const p = panel(); p.p.open({ ...TICKET, fields: { asksRev: 1, asks: [{ n: 1, item: 'A', who: 'agent', state: 'next', note: '' }] } });
  p.setAnswer('PATCH /api/tickets/T-0007', (body) => (body.fields?.asks ? { ...TICKET, fields: { asksRev: 2, asks: body.fields.asks } } : gate.then(() => ({ ...TICKET, agent: 'b9', fields: { asksRev: 1, asks: [{ n: 1, item: 'A', who: 'agent', state: 'next', note: '' }] } }))));
  await p.fire(one(field(p.el, 'agent'), (n) => n.dataset?.role === 'value'), 'click');
  one(field(p.el, 'agent'), (n) => n.tagName === 'INPUT').value = 'b9';
  const fieldSave = p.fire(one(field(p.el, 'agent'), (n) => n.tagName === 'INPUT'), 'keydown', { key: 'Enter' });
  const st = one(one(p.el, (n) => n.dataset?.role === 'asks'), (n) => n.dataset?.ask === '1' && n.dataset?.part === 'state'); st.value = 'done';
  await p.fire(st, 'change'); release(); await fieldSave;
  assert.deepEqual([p.p.ticket.fields.asksRev, p.p.ticket.fields.asks[0].state, p.p.ticket.agent], [2, 'done', 'b9']);
});

test('DG-P1 a ticket panel has a "Where in the pipeline" link that opens the deploy graph on that ticket (T-0072)', async () => {
  const { document } = dom(); const box = { document }; const shown = [];
  vm.runInNewContext(readFileSync(join(DIR, 'overlay.js'), 'utf8'), box); vm.runInNewContext(readFileSync(join(DIR, 'panel.js'), 'utf8'), box);
  const p = box.DeskPanel.create({ document, api: async () => TICKET, moves: MOVES, isOwner: () => false, showInGraph: (key) => shown.push(key) });
  document.body.append(p.el); p.open(TICKET);
  const link = one(p.el, (n) => n.dataset?.role === 'pipeline');
  assert.equal(link.textContent, 'Where in the pipeline'); await link.onclick();
  assert.deepEqual(shown, ['T-0007']);
  const plain = box.DeskPanel.create({ document, api: async () => TICKET, moves: MOVES, isOwner: () => false }); plain.open(TICKET);
  assert.equal(one(plain.el, (n) => n.dataset?.role === 'pipeline'), undefined); // no graph on the page, no link
});

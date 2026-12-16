// FLW-T54 [sev:high] Dev Desk T-0122: less text in the tickets (A7): a one-line summary, four folded cards, no lost words.
// Owner words (2026-12-13, verbatim): "Also reduce the text overall in the tickets"
// Design words (owner 12-12): "put chunks in front of the user, not everything ... the 70% is where the person should be working ... the tab has to be on top"
// FLW-T54 summaryOf: fields.summary wins, else the first non-empty line of the owner words, whitespace collapsed, 90 chars at most (87 + ...), empty gives ''.
// FLW-T54 cardView.summary: dropped when it equals the title or the title starts with it; kept when it only starts with the title; kept when the title is empty or null.
// FLW-T54 panel: first child of .pbody is the summary; four closed details (owner, prompt, acceptance, history) with a summary line; open state kept for the same ticket, cleared for another; every word kept; quickLook unchanged.
// Seams: DeskPanel.summaryOf, DeskPanel.cardView, DeskPanel.create (public/panel.js) driven through a stand-in DOM copied from test/panel.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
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

function load() {
  const { document, fire } = dom(); const box = { document, confirm: () => false };
  vm.runInNewContext(readFileSync(join(DIR, 'overlay.js'), 'utf8'), box);
  vm.runInNewContext(readFileSync(join(DIR, 'panel.js'), 'utf8'), box);
  return { box, document, fire, P: box.DeskPanel };
}
function panel() {
  const { box, document, fire, P } = load(); const calls = [];
  const api = async (method, path, body) => { calls.push([method, path, body ?? null]); return { ...TICKET, ...(body ?? {}) }; };
  const p = P.create({ document, api, moves: MOVES, isOwner: () => false, onChange: () => {}, confirm: () => false, requestPause: () => {} });
  document.body.append(p.el);
  return { p, el: p.el, fire, document, calls };
}
const body = (el) => one(el, (n) => n.className === 'pbody');
const folds = (el) => all(el, (n) => n.tagName === 'DETAILS' && n.dataset?.fold);
const field = (el, key) => one(el, (n) => n.dataset?.field === key);

test('FLW-T54 summaryOf: fields.summary wins, else the first non-empty owner line, whitespace collapsed', () => {
  const { P } = load();
  assert.equal(typeof P.summaryOf, 'function', 'DeskPanel.summaryOf is exported');
  assert.equal(P.summaryOf({ fields: { summary: 'From the field' }, ownerWords: 'other words' }), 'From the field');
  assert.equal(P.summaryOf({ fields: { summary: '' }, ownerWords: '\n\n  read   slabs\tfrom\n the drawing' }), 'read slabs from');
  assert.equal(P.summaryOf({ fields: {}, ownerWords: '   \n  second  line  here ' }), 'second line here');
  assert.equal(P.summaryOf({ fields: {}, ownerWords: '' }), '');
  assert.equal(P.summaryOf({ fields: {}, ownerWords: null }), '');
  assert.equal(P.summaryOf({}), '');
});

test('FLW-T54 summaryOf: 90 chars stay whole, 91 become 87 chars plus three dots', () => {
  const { P } = load();
  const s90 = 'a'.repeat(90), s91 = 'a'.repeat(91);
  assert.equal(P.summaryOf({ fields: {}, ownerWords: s90 }), s90);
  const cut = P.summaryOf({ fields: {}, ownerWords: s91 });
  assert.equal(cut.length, 90); assert.equal(cut, 'a'.repeat(87) + '...');
  assert.equal(P.summaryOf({ fields: {}, ownerWords: 'b'.repeat(86) + ' ' + 'c'.repeat(20) }), 'b'.repeat(86) + '...', 'trimEnd before the dots');
});

test('FLW-T54 cardView.summary: dropped when it repeats the title, kept otherwise, never dropped by an empty title', () => {
  const { P } = load(); const v = (o) => P.cardView({ ...TICKET, createdAt: '2026-11-17T12:00:00Z', ...o }, Date.parse('2026-11-20T12:00:00Z')).summary;
  assert.equal(v({}), 'read slabs', 'a plain summary shows');
  assert.equal(v({ name: 'READ SLABS', ownerWords: 'read slabs' }), '', 'equal to the title in another case');
  assert.equal(v({ name: 'Read slabs from the drawing', ownerWords: 'read slabs' }), '', 'the title starts with it');
  assert.equal(v({ name: 'Read slabs from the drawing...', ownerWords: 'Read slabs from the drawing' }), '', 'trailing dots on the title are ignored');
  assert.equal(v({ name: 'Fix', ownerWords: 'Fix the login 500' }), 'Fix the login 500', 'longer than the title: kept');
  assert.equal(v({ name: null, ownerWords: 'Fix the login 500' }), 'Fix the login 500', 'null title: kept');
  assert.equal(v({ name: '', ownerWords: 'Fix the login 500' }), 'Fix the login 500', 'empty title: kept');
  assert.equal(v({ name: 'Slab', ownerWords: '' }), '', 'nothing to say gives an empty string');
});

test('FLW-T54 panel: the summary is the first child of .pbody; four closed folds follow in order with their title as the summary line', () => {
  const { p, el } = panel(); p.open(TICKET);
  const b = body(el); assert.ok(b, '.pbody');
  const first = b.children[0]; assert.equal(first.dataset?.role, 'summary', 'first child is the summary'); assert.equal(first.textContent, 'read slabs');
  const f = folds(el); assert.deepEqual(f.map((d) => d.dataset.fold), ['owner', 'prompt', 'acceptance', 'history']);
  assert.ok(f.every((d) => !d.open), 'all closed');
  assert.deepEqual(f.map((d) => d.children[0].tagName + ':' + d.children[0].textContent), ['SUMMARY:Owner words', 'SUMMARY:Prompt', 'SUMMARY:Acceptance', 'SUMMARY:History']);
  const h4 = all(el, (n) => n.tagName === 'H4').map((n) => n.textContent);
  for (const w of ['Owner words', 'Prompt', 'Acceptance', 'History']) assert.ok(!h4.includes(w), `no h4 ${w}`);
  const order = [...b.children].map((c) => c.dataset?.fold ?? c.dataset?.role ?? c.className); // card order unchanged: owner, asks, prompt, acceptance ... history last
  assert.ok(order.indexOf('owner') < order.indexOf('asks') && order.indexOf('asks') < order.indexOf('prompt') && order.indexOf('prompt') < order.indexOf('acceptance'), `order ${order}`);
  assert.equal(order.at(-1), 'history');
});

test('FLW-T54 panel: a ticket with no words leaves the summary line out', () => {
  const { p, el } = panel(); p.open({ ...TICKET, ownerWords: '', fields: {} });
  assert.ok(!one(body(el), (n) => n.dataset?.role === 'summary'), 'no summary node');
});

test('FLW-T54 panel: an opened fold stays open when the same ticket redraws, and every fold closes when another ticket opens', async () => {
  const { p, el, fire } = panel(); p.open(TICKET);
  const prompt = folds(el).find((d) => d.dataset.fold === 'prompt'); prompt.open = true; await fire(prompt, 'toggle');
  await fire(one(field(el, 'agent'), (n) => n.dataset?.role === 'value'), 'click');
  const input = one(field(el, 'agent'), (n) => n.tagName === 'INPUT'); input.value = 'builder-9'; await fire(input, 'keydown', { key: 'Enter' });
  const again = folds(el); assert.equal(again.length, 4, 'redrawn');
  assert.deepEqual(again.map((d) => !!d.open), [false, true, false, false], 'the prompt fold is still open after the redraw');
  await p.open({ ...TICKET, key: 'T-0008', name: 'Other' });
  assert.ok(folds(el).every((d) => !d.open), 'all closed for another ticket');
  const back = folds(el).find((d) => d.dataset.fold === 'prompt'); back.open = false; await fire(back, 'toggle');
  assert.ok(folds(el).every((d) => !d.open), 'still closed');
});

test('FLW-T54 panel: every word the panel held before is still in its text, and the quick look is unchanged', () => {
  const { p, el, document, P } = (() => { const x = panel(); return { ...x, P: load().P }; })(); p.open(TICKET);
  const text = el.textContent;
  for (const s of ['T-0007', 'Slab pieces', 'Testing, review', 'Owner words', 'read slabs', 'Prompt', 'Acceptance', 'needs DWG sample', 'Say: sample sent', 'gate 57 pass', 'src/a.js', 'manager', 'Building to Testing, review'])
    assert.ok(text.includes(s), `missing ${s}`);
  const look = P.quickLook(document, TICKET).textContent;
  assert.equal(look, 'T-0007 Slab piecesread slabsBuild it test first.Blocked: needs DWG sample. Say: sample sentmanager Building to Testing, review');
});

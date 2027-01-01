// NAV-T8 [sev:high] Dev Desk T-0335, T-0331, T-0333: the filters stand in their tab; Prompts and Threads are off, one word of the config brings each back.
// Owner words (2026-12-29, verbatim): "board need to have its own filter. Activity need to have its own filter rather than filter as a top tab." and "Remove the prompt for now, the prompt tab, as we are intending to have prompt for chat" and "We don't need threads for now ... inactive and archive it. We can activate it again when required."
// NAV-T8 s1 the Filters button is in the Board, not in the header. s2 picks kept from before: the same picks, "Filters 1". s3 nothing hides the bar of Activity.
// NAV-T8 s4 off: neither button after the load, another person, a new board; no read of the prompts; no word about them. s5 switched on: both, with their counts, as before.
// NAV-T8 s6 what the board answer carries. s7 with the tab off a prompt is sent, listed, read, answered and delivered as before, by the desk command too. s8 the config page says what goes out of sight.
// Mutants: prompt.js mounted before the board says on (s4); the tab hidden by prompt.enabled (s7); the server reads `tabs` (s7).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadPrompts, promptDesk } from './fixtures/prompt-desk.mjs';
import { openDesk } from './helpers/nav-page.mjs';

const shell = async (t, w) => { const { mountShell } = await import('../public/shell.js'); const s = mountShell({ document: w.doc, storage: { getItem: (k) => w.kept.get(k) ?? null, setItem: (k, v) => w.kept.set(k, v) }, root: w.doc.documentElement, board: w.B.card, filters: w.win.DeskFilters, overlay: w.win.DeskOverlay, observe: () => null, watch: null, win: w.win, panes: null, tables: null }); t.after(() => s.destroy()); await w.settle(); return s; };
// what a person reads on the page: the text of every node that is on the screen
const words = (w) => { const out = []; const walk = (n) => { if (n.tagName === '#TEXT') { out.push(n.textContent); return; } if (n.hidden || w.win.getComputedStyle(n).display === 'none') return; if (n.kids.length) n.kids.forEach(walk); else out.push(n.textContent); for (const k of ['title', 'aria-label', 'placeholder']) if (n.getAttribute(k)) out.push(n.getAttribute(k)); }; walk(w.doc.body); return out.join(' '); };
const prompts = (w) => w.asked.filter((a) => a.includes('/api/prompts'));
const other = async (w, name = 'owner2') => { w.$('me').value = name; w.p.fire(w.$('me'), 'change'); await w.settle(); };

test('NAV-T8 s1 the Filters button stands in the first line of the Board and opens the Board\'s sheet', async (t) => {
  const w = await openDesk(t, '/board'); const b = w.$('filtBtn'); assert.ok(b.closest('#boardMain'), 'in the Board'); assert.equal(b.closest('header'), null, 'not in the header'); assert.equal(w.doc.querySelectorAll('[id="filtBtn"]').length, 1); await shell(t, w);
  assert.equal(b.textContent, 'Filters'); assert.equal(b.getAttribute('aria-controls'), 'filters'); assert.equal(w.$('filters').hidden, true); await w.press('filtBtn'); assert.deepEqual([w.$('filters').hidden, b.getAttribute('aria-expanded')], [false, 'true']); assert.equal(w.$('filters').querySelectorAll('.fsec').length, 6, 'the six groups'); await w.press('filtBtn'); assert.deepEqual([w.$('filters').hidden, b.getAttribute('aria-expanded')], [true, 'false']);
});
test('NAV-T8 s2 picks kept from before this release hold: no Done card, "Filters 1", the same key', async (t) => {
  const w = await openDesk(t, '/board', { storage: { 'desk-filters:owner1': '{"status":["done"]}' } }); assert.ok(w.$('filtBtn').closest('#boardMain'), 'the button in the Board'); await shell(t, w); const cards = () => w.doc.querySelectorAll('.card').map((c) => c.querySelector('.id').textContent); assert.deepEqual(cards(), ['T-7', 'T-9']); assert.equal(w.$('filtBtn').textContent.trim(), 'Filters 1'); assert.equal(w.$('boardN').textContent, '2');
  await w.press('filtBtn'); await w.press(w.doc.querySelector('[data-chip="status:done"]')); assert.deepEqual(cards(), ['T-7', 'T-9', 'T-8']); assert.equal(w.kept.get('desk-filters:owner1'), '{}');
});
test('NAV-T8 s3 the bar of Activity is always there: no button of the page hides it', async (t) => {
  const w = await openDesk(t, '/activity'); const bar = w.p.el('div', { id: 'factbar' }); w.$('cards').append(bar); w.$('cards').dataset.front = 'activity'; w.p.fire(w.$('cards'), 'dual:front'); await shell(t, w); await w.$('filtBtn').click(); await w.settle(); assert.equal(bar.hidden, false, 'the Filters button hid the bar of Activity'); assert.equal(w.$('filtBtn').getAttribute('aria-controls'), 'filters'); assert.ok(!/factbar/.test(readFileSync(new URL('../public/index.html', import.meta.url), 'utf8')));
});
test('NAV-T8 s4 off without a word in the config: no button, no read, no text, after the load, another person and 12 seconds', async (t) => {
  for (const config of [{}, { tabs: {} }, { tabs: { prompts: false, threads: false } }, { tabs: { prompts: 'true', threads: 1 } }]) { const w = await openDesk(t, '/board', { config, late: 5 }); const s = await shell(t, w); const off = (when) => { for (const id of ['promptTab', 'actBtn']) assert.equal(w.visible(id), false, `${id} ${when}, ${JSON.stringify(config)}`); assert.deepEqual(prompts(w), [], when); assert.doesNotMatch(words(w), /threads|archived|prompts/i, when); };
    off('after the load'); await other(w); off('with another person'); const n = w.asked.length; w.clock.pass(12000); await w.settle(); s.refresh(); assert.ok(w.asked.length > n, 'the board was asked again'); off('after 12 seconds'); assert.ok(!w.calls.includes('prompt mounted')); assert.ok(!w.doc.querySelectorAll('.tabs').some((bar) => bar.children && [...bar.children].some((b) => !b.hidden && ['promptTab', 'actBtn'].includes(b.getAttribute('id')))), 'the arrow keys pass them over'); assert.deepEqual(w.errors, []); }
});
test('NAV-T8 s5 one word brings each back as it was, each by itself', async (t) => {
  let w = await openDesk(t, '/board', { config: { tabs: { prompts: true, threads: true } } }); assert.equal(w.doc.querySelector('header').querySelector('[id="filtBtn"]'), null); await shell(t, w); assert.equal(w.visible('promptTab'), true); assert.equal(w.visible('actBtn'), true); assert.match(w.$('actBtn').textContent, /^Threads \d+$/); assert.match(w.$('promptTab').textContent.trim(), /^Prompts 0$/); assert.ok(prompts(w).length > 0);
  await w.press('actBtn'); assert.equal(w.$('dlg').open, true); assert.match(w.$('dlgBody').textContent, /Threads.*OPEN THREADS.*LATEST SESSIONS/); w.$('dlg').close(); await w.press('promptTab'); assert.deepEqual([w.shown(), w.bar.here], ['prompt', '/']); await w.press('repTab'); assert.equal(w.bar.here, '/reports'); assert.deepEqual(w.errors, []);
  w = await openDesk(t, '/board', { config: { tabs: { threads: true } } }); assert.deepEqual([w.visible('promptTab'), w.visible('actBtn'), prompts(w).length], [false, true, 0]); w = await openDesk(t, '/board', { config: { tabs: { prompts: true } } }); assert.deepEqual([w.visible('promptTab'), w.visible('actBtn')], [true, false]);
});
// T-0425: the answer also holds site (BCF-T1 s9); here the config's own keys count.
const ownKeys = async () => { const f = (await import('../src/board-config.mjs')).boardConfig; return (c) => { const { site, ...rest } = f(c); return rest; }; };
test('NAV-T8 s6 the board answer carries the two words when the config has them, nothing else under that key, and no key without them', async () => {
  const boardConfig = await ownKeys(); assert.deepEqual(boardConfig({ tabs: { prompts: true, threads: false, zz: 'private', path: { a: 1 } } }), { tabs: { prompts: true, threads: false } }); assert.deepEqual(boardConfig({ tabs: { prompts: { a: 1 }, threads: ['x'] } }), { tabs: {} }); for (const c of [{ title: 'x' }, { title: 'x', tabs: undefined }, { title: 'x', tabs: 'all' }, { title: 'x', tabs: [true] }]) assert.deepEqual(boardConfig(c), { title: 'x' });
  const example = JSON.parse(readFileSync(new URL('../config.example.json', import.meta.url), 'utf8')); assert.equal('tabs' in example, false, 'off in the example');
});
test('NAV-T8 s7 with the tab off the prompts work as before: sent, delivered, listed, read and answered, by the desk command', async (t) => {
  const boardConfig = await ownKeys(); assert.deepEqual(boardConfig({ tabs: { prompts: false } }), { tabs: { prompts: false } }, 'the word is known'); await loadPrompts();
  for (const tabs of [{ prompts: false, threads: false }, undefined]) { const d = await promptDesk(t, { configExtra: tabs ? { tabs } : {} }); const me = await d.as('owner'); const cli = (...args) => new Promise((ok) => { const c = spawn(process.execPath, ['--no-warnings', fileURLToPath(new URL('../src/cli.mjs', import.meta.url)), ...args], { env: { PATH: process.env.PATH, HOME: d.dir, DESK_URL: `http://127.0.0.1:${d.port}`, DESK_USER: 'manager', DESK_HOME: d.dir }, stdio: ['ignore', 'pipe', 'pipe'] }); let out = ''; c.stdout.on('data', (x) => (out += x)); c.on('exit', (code) => ok({ code, out })); });
    const sent = await me('POST', '/api/prompts', { target: 'manager', text: 'made up words for the manager' }); assert.equal(sent.status, 201); await d.prompts.deliver(); assert.equal((await me('GET', '/api/prompts/P-0001')).json.messages[0].state, 'delivered', 'the timer\'s work'); assert.ok(d.exec.calls.length > 0);
    const list = await cli('prompts'); assert.equal(list.code, 0, list.out); assert.deepEqual(JSON.parse(list.out).map((x) => x.id), ['P-0001']); const one = await cli('prompt', 'P-0001'); assert.match(one.out, /made up words for the manager/); const r = await cli('reply', 'P-0001', 'made', 'up', 'answer'); assert.equal(r.code, 0, r.out); assert.equal((await me('GET', '/api/prompts/P-0001')).json.messages[1].text, 'made up answer'); assert.deepEqual(JSON.parse((await cli('prompts')).out), [], 'answered'); assert.equal((await me('GET', '/api/prompts')).json.on, true); }
});
test('NAV-T8 s8 the config page says how to switch them on and what is out of sight while they are off', () => {
  const doc = readFileSync(new URL('../docs/config.md', import.meta.url), 'utf8'); const part = /\n## tabs\n([\s\S]*?)(?=\n## )/.exec(doc)?.[1] ?? ''; assert.ok(part, 'a part about tabs'); for (const x of [/latest sessions/i, /\bcount\b/i, /desk prompts/, /desk prompt/, /desk reply/, /Machines/]) assert.match(part, x); assert.match(doc, /tabs\.prompts/); assert.match(doc, /tabs\.threads/); assert.match(doc, /focused no longer sets a width/i);
});

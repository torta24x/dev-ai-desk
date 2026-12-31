// REP-T13 [sev:critical] Dev Desk T-0412 B2: the Reports page gets a Reports and an Archive tab, a state line, and Pause, Play, Run now, Archive, Restore for an owner (public/reports.js, reports.css, the call in index.html).
// Owner words (voice 2026-12-31, verbatim): "I would want it to run on Q server, and it should not end until being explicitly asked for. Or rather ... the dev desk report section should have a reports and then a pause and play button to it, so that if I pause it, it should stop reproducing them, also need to have archive as an option as a tab, so I can move any report to archive if ... I am not using it for long enough."
// REP-T13 s1 rows without the new keys: no tab, no button, no state line, 5 heads, no POST. s2 owner rows: tabs Reports 3 and Archive 1, count 3, file order.
// REP-T13 s3 the buttons of each kind. s4 the state line: Running, Paused, Ok, Failed with its note, none for a link; markup stays text.
// REP-T13 s5 Last run and Next as D Mon HH:MM; no Next when paused. s6 a press: one POST, one GET, the state from the server (pause, play, run, archive, restore).
// REP-T13 s7 a second press while one waits sends nothing. s8 a refused press: Could not save in that card, kept over the GET, nothing else changes.
// REP-T13 s9 an empty tab keeps the bar and says so. s10 the clock: asked once with 30000, GET only while open and owner, a failed one leaves the page, a waiting button stays disabled.
// REP-T13 s11 no timer in reports.js; index.html hands over schedule. s12 the focus stays on the same button. s13 Cards and List both hold s3 and s4. s14 reports.css.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeDocument } from './fake-dom.mjs';
import { mountReports } from '../public/reports.js';

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '..', 'public'); const text = (f) => readFileSync(join(PUBLIC, f), 'utf8');
const base = (id, more = {}) => ({ id, name: `Report ${id}`, what: `What ${id} shows`, url: `https://example.test/${id}`, schedule: 'every day 07:00', lastPublished: '2026-12-22', share: 'owner', ...more });
const own = (id, more = {}) => base(id, { runs: true, paused: false, archived: false, running: false, lastRun: null, lastResult: null, note: null, next: null, ...more });
const OWNER = () => [own('a'), own('b', { paused: true }), own('c', { runs: false }), own('z', { archived: true })];
const MS = new Date(2026, 11, 31, 9, 37).getTime(), NEXT = new Date(2027, 0, 1, 3, 23).getTime();
const settle = () => new Promise((r) => setTimeout(r, 5));

// The made-up api acts like the server: a switch changes the rows, and one can be refused or held back.
function mount(rows = OWNER(), extra = {}) {
  const document = makeDocument(); const root = document.createElement('main'); const count = document.createElement('span'); document.body.append(root, count);
  const calls = [], state = { rows, refuse: new Set(), hold: null, down: false };
  const api = async (method, path, body) => {
    calls.push([method, path, body]);
    if (method === 'GET') { if (state.down) throw new Error('down'); return { reports: structuredClone(state.rows) }; }
    if (state.hold) await state.hold; if (state.refuse.has(body.id)) throw new Error('refused');
    const r = state.rows.find((x) => x.id === body.id); const a = body.action;
    if (a === 'pause') r.paused = true; if (a === 'play') r.paused = false; if (a === 'archive') r.archived = true; if (a === 'restore') r.archived = false; if (a === 'run') r.running = true;
    return { id: r.id, paused: r.paused, archived: r.archived, runNow: a === 'run' };
  };
  const beats = []; const schedule = (fn, ms) => beats.push([fn, ms]);
  const page = mountReports({ document, root, count, api, ...(extra.noSchedule ? {} : { schedule }), ...extra.opts });
  const all = (sel, from = root) => [...from.querySelectorAll(sel)];
  const cards = () => all('.repcard'), trs = () => all('tr').filter((n) => n.dataset.report), items = () => (cards().length ? cards() : trs());
  const tabs = () => all('[data-tab]').map((b) => [b.dataset.tab, b.textContent, b.getAttribute('aria-pressed')]);
  const acts = (n) => all('[data-act]', n).map((b) => b.dataset.act), by = (id) => items().find((n) => n.dataset.report === id);
  const btn = (id, act) => all('[data-act]', by(id)).find((b) => b.dataset.act === act);
  const posts = () => calls.filter((c) => c[0] === 'POST'), gets = () => calls.filter((c) => c[0] === 'GET');
  const hit = async (b) => { assert.ok(b, 'the button is there'); await document.fire(b, 'click'); await settle(); };
  const open = async () => { await page.show(); await settle(); };
  const view = async (v) => hit(all(`[data-view="${v}"]`)[0]);
  const tab = async (t) => hit(all(`[data-tab="${t}"]`)[0]);
  return { document, root, count, calls, state, page, all, cards, trs, items, tabs, acts, by, btn, posts, gets, hit, open, view, tab, beats };
}
const heads = (w) => w.all('th').map((h) => h.textContent);

test('REP-T13 s1 rows without the new keys draw as before: no tab, no button, no state line, 5 heads, no POST', async () => {
  const w = mount([base('a'), base('b')]); await w.open();
  assert.equal(w.all('[data-tab]').length + w.all('[data-act]').length + w.all('.repstate').length + w.all('.reps-fail').length, 0); assert.equal(w.count.textContent, '2'); assert.equal(w.cards().length, 2);
  await w.view('list'); assert.deepEqual(heads(w), ['Name', 'What', 'Schedule', 'Last published', 'Shared']); assert.equal(w.all('[data-act]').length, 0); assert.equal(w.posts().length, 0);
});

test('REP-T13 s2 owner rows: Reports 3 and Archive 1, the count is 3, the Reports tab shows 3 in file order', async () => {
  const w = mount(); await w.open();
  assert.deepEqual(w.tabs(), [['live', 'Reports 3', 'true'], ['archive', 'Archive 1', 'false']]); assert.equal(w.count.textContent, '3'); assert.deepEqual(w.items().map((n) => n.dataset.report), ['a', 'b', 'c']);
  assert.equal(w.root.children[0].classList.contains('repsbar'), true, 'the bar is the first row'); await w.tab('archive'); assert.deepEqual(w.items().map((n) => n.dataset.report), ['z']); assert.deepEqual(w.tabs()[1], ['archive', 'Archive 1', 'true']);
  const bar = w.root.children[0]; await w.tab('live'); assert.equal(w.root.children[0], bar, 'the bar stays in place'); assert.equal(w.count.textContent, '3');
  await w.tab('archive'); await w.open(); assert.equal(w.tabs()[0][2], 'true', 'the page opens on Reports each time');
  const p = mount(); await p.page.prime(); await settle(); assert.equal(p.count.textContent, '3', 'the count by prime() leaves out the archive');
});

test('REP-T13 s3 buttons for each kind of row', async () => {
  const w = mount(); await w.open();
  assert.deepEqual(w.acts(w.by('a')), ['pause', 'run', 'archive']); assert.deepEqual(w.acts(w.by('b')), ['play', 'run', 'archive']); assert.deepEqual(w.acts(w.by('c')), ['archive']);
  assert.deepEqual(w.all('[data-act]', w.by('a')).map((b) => [b.tagName, b.getAttribute('type'), b.textContent]), [['BUTTON', 'button', 'Pause'], ['BUTTON', 'button', 'Run now'], ['BUTTON', 'button', 'Archive']]);
  assert.equal(w.btn('b', 'play').textContent, 'Play'); assert.equal(w.all('.repacts', w.by('a')).length, 1);
  await w.tab('archive'); assert.deepEqual(w.acts(w.by('z')), ['restore']); assert.equal(w.btn('z', 'restore').textContent, 'Restore');
  assert.equal(w.all('[title]', w.root).filter((n) => n.tagName === 'BUTTON' && n.title).length, 0, 'no title on a button');
});

test('REP-T13 s4 the state line: Running, Paused, Ok, Failed with its note, none for a link; running beats paused; markup stays text', async () => {
  const rows = [own('r', { running: true, paused: true }), own('p', { paused: true }), own('k', { lastResult: 'ok' }), own('f', { lastResult: 'failed', note: 'no <b>disk</b>' }), own('g', { lastResult: 'failed' }), own('n'), own('l', { runs: false, lastResult: 'failed' })];
  const w = mount(rows); await w.open(); const st = (id) => { const s = w.all('.repstate', w.by(id)); return s.length ? [s[0].dataset.state, s[0].textContent] : null; };
  assert.deepEqual(st('r'), ['running', 'Running']); assert.deepEqual(st('p'), ['paused', 'Paused']); assert.deepEqual(st('k'), ['ok', 'Ok']); assert.deepEqual(st('f'), ['failed', 'Failed: no <b>disk</b>']); assert.deepEqual(st('g'), ['failed', 'Failed']); assert.equal(st('n')[0], 'none'); assert.equal(st('l'), null);
  assert.equal(w.btn('r', 'run').disabled, true, 'Run now waits while it runs'); assert.equal(!!w.btn('p', 'run').disabled, false); assert.equal(w.all('b', w.root).length, 0);
  assert.equal(w.all('.repstate', w.by('r')).length, 1);
});

test('REP-T13 s5 Last run and Next as D Mon HH:MM, only when set; no Next when paused', async () => {
  const w = mount([own('a', { lastRun: MS, next: NEXT, lastResult: 'ok' }), own('b', { paused: true, lastRun: MS, next: NEXT }), own('c', { lastResult: 'ok' }), own('l', { runs: false, next: NEXT, lastRun: MS })]); await w.open();
  const t = (id) => w.by(id).textContent; assert.match(t('a'), /Last run 31 Dec 09:37/); assert.match(t('a'), /Next 1 Jan 03:23/); assert.match(t('b'), /Last run 31 Dec 09:37/); assert.ok(!/Next/.test(t('b'))); assert.ok(!/Last run|Next/.test(t('c'))); assert.ok(!/Last run|Next/.test(t('l')));
  await w.view('list'); assert.deepEqual(w.all('td', w.by('a')).slice(5, 8).map((n) => n.textContent), ['Ok', '31 Dec 09:37', '1 Jan 03:23']); assert.equal(w.all('td', w.by('b'))[7].textContent, '-');
});

test('REP-T13 s6 a press: one POST with the id and action, one GET, then the state from the server', async () => {
  const w = mount(); await w.open(); let g = w.gets().length;
  const press = async (id, act) => { const p = w.posts().length; await w.hit(w.btn(id, act)); assert.equal(w.posts().length, p + 1, `${act}: one POST`); assert.deepEqual(w.posts().at(-1), ['POST', '/api/reports/switch', { id, action: act }]); assert.equal(w.gets().length, ++g, `${act}: one GET`); };
  await press('a', 'pause'); assert.equal(w.btn('a', 'play').textContent, 'Play'); assert.equal(w.by('a').querySelector('.repstate').textContent, 'Paused');
  await press('a', 'play'); assert.equal(w.btn('a', 'pause').textContent, 'Pause');
  await press('a', 'run'); assert.equal(w.by('a').querySelector('.repstate').textContent, 'Running'); assert.equal(w.btn('a', 'run').disabled, true);
  await press('c', 'archive'); assert.deepEqual(w.items().map((n) => n.dataset.report), ['a', 'b']); assert.deepEqual(w.tabs().map((t) => t[1]), ['Reports 2', 'Archive 2']); assert.equal(w.count.textContent, '2');
  await w.tab('archive'); await press('z', 'restore'); assert.deepEqual(w.tabs().map((t) => t[1]), ['Reports 3', 'Archive 1']);
  await w.tab('archive'); await press('c', 'restore'); await w.tab('live'); assert.equal(w.btn('b', 'play').textContent, 'Play'); assert.deepEqual(w.items().map((n) => n.dataset.report), ['a', 'b', 'c', 'z']);
  await w.tab('live'); await press('b', 'archive'); await w.tab('archive'); await press('b', 'restore'); await w.tab('live'); assert.equal(w.by('b').querySelector('.repstate').textContent, 'Paused', 'back, paused as before');
});

test('REP-T13 s7 a second press while the first waits sends nothing', async () => {
  const w = mount(); await w.open(); let go; w.state.hold = new Promise((r) => { go = r; }); const b = w.btn('a', 'pause'); const first = w.document.fire(b, 'click'); await settle();
  assert.equal(w.btn('a', 'pause').disabled, true); await w.document.fire(b, 'click'); await w.document.fire(w.btn('a', 'pause'), 'click'); await settle(); assert.equal(w.posts().length, 1); assert.equal(w.btn('b', 'play').disabled || false, false, 'another report stays live');
  go(); await first; await settle(); assert.equal(w.posts().length, 1); assert.equal(w.btn('a', 'play').disabled || false, false);
});

test('REP-T13 s8 a refused press: Could not save in that card, kept over the GET, buttons live, one GET, no other card changed', async () => {
  const w = mount(); await w.open(); w.state.refuse.add('a'); const g = w.gets().length; await w.hit(w.btn('a', 'pause'));
  const f = w.all('.reps-fail', w.by('a')); assert.equal(f.length, 1); assert.equal(f[0].textContent, 'Could not save'); assert.equal(f[0].getAttribute('role'), 'status'); assert.equal(w.all('.reps-fail').length, 1, 'only in that card');
  assert.equal(w.gets().length, g + 1); assert.equal(w.btn('a', 'pause').disabled || false, false); assert.equal(w.btn('a', 'pause').textContent, 'Pause'); assert.equal(w.by('b').querySelector('.repstate').textContent, 'Paused');
  await w.open(); assert.equal(w.all('.reps-fail').length, 1, 'outlives a redraw'); w.state.refuse.clear(); await w.hit(w.btn('a', 'pause')); assert.equal(w.all('.reps-fail').length, 0, 'gone at the next press');
  await w.view('list'); w.state.refuse.add('b'); await w.hit(w.btn('b', 'play')); assert.equal(w.all('.reps-fail', w.by('b')).length, 1, 'also in a list row');
});

test('REP-T13 s9 an empty tab keeps the bar and says so', async () => {
  const w = mount([own('a'), own('b')]); await w.open(); await w.tab('archive'); assert.equal(w.root.children[0].classList.contains('repsbar'), true); assert.equal(w.all('.reps-empty')[0].textContent, 'Nothing archived'); assert.equal(w.items().length, 0);
  const v = mount([own('z', { archived: true })]); await v.open(); assert.equal(v.all('.reps-empty')[0].textContent, 'No reports yet'); assert.equal(v.count.textContent, '0'); assert.deepEqual(v.tabs().map((t) => t[1]), ['Reports 0', 'Archive 1']); assert.equal(v.root.children[0].classList.contains('repsbar'), true);
});

test('REP-T13 s10 the clock: once, 30000, GET only while open and owner; a failed one leaves the rows; a waiting button stays disabled; no schedule, no throw', async () => {
  const w = mount(); assert.equal(w.beats.length, 1); assert.equal(w.beats[0][1], 30000); const beat = w.beats[0][0];
  await beat(); await settle(); assert.equal(w.gets().length, 0, 'shut: nothing'); await w.open(); const g = w.gets().length; await beat(); await settle(); assert.equal(w.gets().length, g + 1);
  w.state.rows[0].lastResult = 'ok'; await beat(); await settle(); assert.equal(w.by('a').querySelector('.repstate').textContent, 'Ok');
  w.state.down = true; await beat(); await settle(); assert.equal(w.items().length, 3); assert.equal(w.count.textContent, '3'); w.state.down = false;
  let go; w.state.hold = new Promise((r) => { go = r; }); const pressing = w.document.fire(w.btn('a', 'pause'), 'click'); await settle(); await beat(); await settle(); assert.equal(w.btn('a', 'pause').disabled, true, 'redrawn by the clock, still waiting'); go(); await pressing; await settle();
  w.page.hide(); const h = w.gets().length; await beat(); await settle(); assert.equal(w.gets().length, h);
  const guest = mount([base('a'), base('b')]); await guest.open(); const gg = guest.gets().length; await guest.beats[0][0](); await settle(); assert.equal(guest.gets().length, gg, 'not owner: no request from the clock');
  const none = mount(OWNER(), { noSchedule: true }); await none.open(); assert.equal(none.beats.length, 0); assert.equal(none.cards().length, 3);
});

test('REP-T13 s11 no timer in reports.js; index.html hands over schedule, storage and who', () => {
  const js = text('reports.js'); assert.ok(!/setInterval|setTimeout/.test(js)); const html = text('index.html'); const call = /^const reports = mountReports\(\{(.*?)\}\);/m.exec(html)?.[1] ?? ''; assert.ok(call);
  assert.match(call, /\bschedule:\s*beatSchedule\b/); assert.match(call, /(?:^|,)\s*storage\s*(?:,|$)/); assert.match(call, /\bwho:\s*\(\)\s*=>\s*meSel\(\)\.value/);
});

test('REP-T13 s12 after the redraw of a press the focus is on the same button of the same report', async () => {
  const w = mount(); await w.open(); const b = w.btn('a', 'pause'); b.focus(); await w.hit(b); const now = w.document.activeElement;
  assert.ok(now && now.dataset.act === 'play' && now.dataset.report === 'a', `focus on ${now?.dataset?.act}`); assert.notEqual(now, b);
  w.btn('b', 'run').focus(); await w.hit(w.btn('b', 'run')); assert.equal(w.document.activeElement.dataset.report, 'b'); assert.equal(w.document.activeElement.dataset.act, 'run');
  const out = w.document.createElement('input'); w.document.body.append(out); out.focus(); await w.hit(w.btn('a', 'play')); assert.equal(w.document.activeElement, out, 'a focus elsewhere is left');
});

test('REP-T13 s13 Cards and List both hold the buttons and the state; the list has 4 more heads', async () => {
  const w = mount([own('a', { lastResult: 'failed', note: 'x' }), own('b', { paused: true }), own('c', { runs: false })]); await w.open();
  for (const v of ['cards', 'list']) { await w.view(v); assert.equal(w.items().length, 3, v); assert.deepEqual([w.acts(w.by('a')), w.acts(w.by('b')), w.acts(w.by('c'))], [['pause', 'run', 'archive'], ['play', 'run', 'archive'], ['archive']], v); assert.equal(w.by('a').querySelector('.repstate').textContent, 'Failed: x', v); assert.equal(w.by('c').querySelector('.repstate'), null, v); }
  assert.deepEqual(heads(w), ['Name', 'What', 'Schedule', 'Last published', 'Shared', 'State', 'Last run', 'Next', '']);
});

test('REP-T13 s14 reports.css: the buttons sit above the card link; no colour of its own; no px for space; no media query', () => {
  const css = text('reports.css').replace(/\/\*[\s\S]*?\*\//g, ''); const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ on: m[1].split(',').map((s) => s.trim()), says: m[2] }));
  const of = (sel) => rules.filter((r) => r.on.includes(sel)).map((r) => r.says).join(';'); assert.match(of('.repacts'), /position:\s*relative/); assert.match(of('.repacts'), /z-index:\s*1\b/); assert.match(of('.repacts button'), /height:\s*var\(--ctl\)/);
  assert.ok(rules.some((r) => r.on.some((s) => /repstate/.test(s))), 'a rule for the state line'); assert.ok(!/@media/.test(css)); assert.ok(!/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i.test(css)); assert.ok(!/(?:padding|margin|gap|font-size|line-height|height)[^;}]*\dpx/.test(css));
  for (const v of css.match(/var\(--[\w-]+\)/g)) assert.match(v, /--(sp-\d+|fs-[\w]+|ctl|radius(-\w+)?|border(-strong)?|surface(-2)?|text(-muted)?|sel-tint|status-(good|warn|critical)|brand|font-sans|elev-1|hover-tint)\b/, v);
});

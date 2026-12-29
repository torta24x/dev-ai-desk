// REP-T4 [sev:high] Dev Desk T-0205: the Reports tab (public/reports.js, reports.css and its place in index.html).
// Owner words (2026-12-22, verbatim): "add thsi URL to dev desk , with other report based cron jobn URL in repot section on dev desk"
// Δ 2026-12-29 (T-0332): this file holds the list view; the page now opens as cards (REP-T7), so mount() keeps the list for the reader.
//   Owner words (2026-12-29, verbatim): "Let's have reports at card view rather than list view ... Give an option to convert it into card view to list view."
// REP-T4 s1 the count is in the tab before anyone opens it, from one GET; the page stays empty.
// REP-T4 s2 the table: 5 head cells, one row per report, nothing but the name in the Name cell.
// REP-T4 s3 a link opens in a new tab; the page checks the address again itself.
// REP-T4 s4 names and texts are text, never markup.
// REP-T4 s5 no reports, a failed call, and back again. s6 the page rule for addresses is the server rule.
// REP-T4 s7 the tab, the pane, the files and the wiring in index.html. s8 the tab row shows and hides the page.
// REP-T4 s9 reports.css: only the desk's own spacing, type and colours.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeDocument } from './fake-dom.mjs';
import { mountTabs } from '../public/tabs.js';

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '..', 'public'); const text = (f) => { try { return readFileSync(join(PUBLIC, f), 'utf8'); } catch { return ''; } };
const P = await import('../public/reports.js').catch((e) => ({ missing: e.message })); const R = await import('../src/reports.mjs').catch(() => null);
const row = (id, more = {}) => ({ id, name: `Report ${id}`, what: `What ${id} shows`, url: `https://example.test/${id}`, schedule: 'every day 07:00', lastPublished: '2026-12-22', share: 'owner', ...more });
const LIST = () => [row('a'), row('b', { share: 'public', url: null }), row('c', { what: null, schedule: null, lastPublished: null, share: null })];
const KEPT = { getItem: (k) => (k === 'desk-reports-view:anyone' ? 'list' : null), setItem() {} }; // Δ 2026-12-29 (T-0332): the reader chose the list
const settle = () => new Promise((r) => setTimeout(r, 5));

function mount(reports = LIST()) {
  assert.equal(P.missing, undefined, 'public/reports.js exists and loads');
  const document = makeDocument(); const root = document.createElement('main'); const count = document.createElement('span'); document.body.append(root, count);
  const calls = []; const state = { reports }; const api = async (...a) => { calls.push(a.slice(0, 2)); if (state.reports instanceof Error) throw state.reports; return { reports: state.reports }; };
  const page = P.mountReports({ document, root, count, api, storage: KEPT }); const all = (sel, from = root) => [...from.querySelectorAll(sel)];
  const rows = () => all('[data-report]'); const cells = (r) => all('td', r); const nodes = (n) => [...n.children].filter((k) => k.tagName !== '#TEXT').flatMap((k) => [k, ...nodes(k)]);
  return { document, root, count, calls, state, page, all, rows, cells, nodes };
}

test('REP-T4 s1 prime() writes the count from one GET and draws nothing', async () => {
  const w = mount(); await w.page.prime(); await settle();
  assert.equal(w.count.textContent, '3'); assert.equal(w.root.children.length, 0); assert.equal(w.root.textContent, ''); assert.deepEqual(w.calls, [['GET', '/api/reports']]);
});

test('REP-T4 s2 show() asks again and draws 5 head cells and one row per report', async () => {
  const w = mount(); await w.page.prime(); w.state.reports = [...LIST(), row('d')]; await w.page.show(); await settle();
  assert.equal(w.calls.length, 2); assert.equal(w.count.textContent, '4');
  const table = w.all('[data-testid="reports-table"]'); assert.equal(table.length, 1); assert.equal(table[0].tagName, 'TABLE'); assert.ok(table[0].classList.contains('reps'));
  assert.deepEqual(w.all('th').map((h) => h.textContent), ['Name', 'What', 'Schedule', 'Last published', 'Shared']);
  assert.deepEqual(w.rows().map((r) => [r.tagName, r.dataset.report]), ['a', 'b', 'c', 'd'].map((x) => ['TR', x])); assert.equal(w.all('tr').length, 5, 'one line per report and the head');
  assert.deepEqual(w.rows().slice(0, 3).map((r) => w.cells(r).map((c) => c.textContent)), [['Report a', 'What a shows', 'every day 07:00', '2026-12-22', 'Owner'], ['Report b', 'What b shows', 'every day 07:00', '2026-12-22', 'Public'], ['Report c', '-', '-', '-', '-']]);
  for (const r of w.rows()) assert.equal(w.nodes(w.cells(r)[0]).length, 1, 'only the name in the Name cell');
  const what = w.cells(w.rows()[0])[1]; assert.ok([what, ...w.nodes(what)].some((n) => (n.title || n.getAttribute('title')) === 'What a shows'), 'the full text on hover');
  // Δ 2026-12-29 (T-0332): was "no text around the table"; the switch of the two views stands above it now.
  assert.equal(w.root.textContent.replace(table[0].textContent, ''), 'CardsList', 'only the switch beside the table');
  await w.page.show(); await settle(); assert.equal(w.all('[data-testid="reports-table"]').length, 1, 'drawn once after a second show'); w.page.hide(); const n = w.calls.length; await settle(); assert.equal(w.calls.length, n);
});

test('REP-T4 s3 a good address is a link in a new tab; a bad one from the server is plain text', async () => {
  const w = mount([row('a', { url: 'HTTPS://EXAMPLE.TEST/a' }), row('b', { url: null }), row('c', { url: 'javascript:alert(1)' }), row('d', { url: 'https://u@example.com/' })]); await w.page.show(); await settle();
  const links = w.all('a'); assert.equal(links.length, 1); const [a] = links;
  assert.equal(a.textContent, 'Report a'); assert.equal(a.getAttribute('href'), 'https://example.test/a', 'the checked address, not the raw one'); assert.equal(a.getAttribute('target'), '_blank'); assert.equal(a.getAttribute('rel'), 'noopener noreferrer');
  for (const r of w.rows().slice(1)) { const [name] = w.cells(r); assert.equal(w.nodes(name)[0].tagName, 'SPAN'); assert.equal(name.textContent, `Report ${r.dataset.report}`); }
});

test('REP-T4 s4 markup in a name or a text stays text', async () => {
  const evil = '<b>x</b><img src=x onerror=alert(1)>'; const w = mount([row('a', { name: evil, what: evil, schedule: evil }), row('b', { name: evil, url: null })]); await w.page.show(); await settle();
  assert.deepEqual(w.cells(w.rows()[0]).slice(0, 3).map((c) => c.textContent), [evil, evil, evil]); assert.equal(w.cells(w.rows()[1])[0].textContent, evil); assert.equal(w.all('b').length + w.all('img').length, 0);
  assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write/.test(text('reports.js')));
});

test('REP-T4 s5 no reports, a failed call, and back again', async () => {
  const w = mount([]); await w.page.show(); await settle();
  assert.equal(w.root.textContent, 'No reports yet'); assert.equal(w.all('p').length, 1); assert.ok(w.all('p')[0].classList.contains('reps-empty')); assert.equal(w.all('table').length, 0); assert.equal(w.count.textContent, '0');
  w.state.reports = LIST(); await w.page.show(); await settle(); assert.equal(w.rows().length, 3);
  w.state.reports = new Error('down'); await w.page.show(); await settle(); assert.equal(w.root.textContent, 'Could not load reports'); assert.equal(w.count.textContent, ''); assert.equal(w.all('table').length, 0);
  w.state.reports = [row('z')]; await w.page.show(); await settle(); assert.equal(w.rows().length, 1); assert.equal(w.count.textContent, '1'); assert.ok(!w.root.textContent.includes('Could not'));
  const f = mount(new Error('down')); await f.page.prime(); await settle(); assert.equal(f.count.textContent, ''); // a failed prime never throws
});

// The same table as REP-T1 s4.
const CASES = ['https://example.test/a', 'http://example.test/a?b=1#c', 'HTTPS://EXAMPLE.TEST/a', `https://example.test/${'a'.repeat(479)}`, 'javascript:alert(1)', 'JAVASCRIPT:alert(1)', '\tjavascript:alert(1)', 'data:text/html,x', 'file:///etc/hosts', 'vbscript:x', 'blob:https://example.test/x', 'ftp://example.test/a', '//example.test/a', '/a', 'example.test/a', 'https://', '', ' https://example.test', 'https://example.test\n', 'https://example.test/a b', 'https://example.test/\u0000a', 'https://example.test/\u009fa', 'https://example.test/\u200ba', 'https://example.test/\u202ea', 'https://example.test/\u2066a',
  'https://user:pass@example.com/', 'https://u@example.com/', `https://example.test/${'a'.repeat(480)}`, 7, null, undefined, {}, ['https://example.test/a']];
test('REP-T4 s6 the page and the server agree on every address', () => {
  assert.equal(P.missing, undefined, 'public/reports.js exists and loads'); assert.ok(R, 'src/reports.mjs exists and loads');
  for (const u of CASES) assert.equal(P.safeUrl(u), R.safeUrl(u), JSON.stringify(u));
  assert.deepEqual(CASES.map((u) => P.safeUrl(u)).filter(Boolean).length, 4);
});

const HTML = text('index.html');
test('REP-T4 s7 index.html: the tab after Prompts and before Threads, no number typed, no hint', () => {
  const nav = /<nav class="tabs" aria-label="Views">([\s\S]*?)<\/nav>/.exec(HTML)?.[1] ?? ''; const ids = [...nav.matchAll(/<button[^>]*\sid="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(ids.includes('repTab'), 'repTab is in the Views row'); assert.equal(ids[ids.indexOf('repTab') - 1], 'promptTab');
  // Δ 2026-12-24 (T-0241): the Docs tab stands between Reports and Threads (lead's ruling for T-0241; owner 12-24 "I want you to add doc section in dev desk").
  // Was: the id after repTab is actBtn (T-0205). Reports still comes after Prompts and before Threads.
  assert.equal(ids[ids.indexOf('repTab') + 1], 'docsTab'); assert.equal(ids[ids.indexOf('docsTab') + 1], 'actBtn');
  const [whole, label] = /<button[^>]*id="repTab"[^>]*>([\s\S]*?)<\/button>/.exec(nav); assert.match(whole, /data-testid="reports-tab"/); assert.match(label, /^Reports\s*<span[^>]*id="repN"[^>]*><\/span>$/); assert.ok(!/\btitle=|\bhidden\b/.test(whole)); assert.ok(!/\d/.test(label));
});

test('REP-T4 s7 index.html: the pane, the files and the wiring', () => {
  const main = /<main[^>]*id="reportsMain"[^>]*>/.exec(HTML)?.[0] ?? ''; assert.match(main, /class="g-page"/); assert.match(main, /\bhidden\b/); assert.match(main, /data-testid="reports-main"/);
  assert.match(HTML, /<link rel="stylesheet" href="\/reports\.css">/); assert.match(HTML, /^import \{ mountReports \} from '\/reports\.js'/m);
  assert.match(/^const onPage = .*/m.exec(HTML)?.[0] ?? '', /'reports'/); assert.match(HTML, /^\s*reports\.prime\(\);/m); assert.match(HTML, /^\s*pages\.add\('reports', \{ tab: 'repTab', main: 'reportsMain', page: reports \}\)/m);
});

test('REP-T4 s8 the tab opens the page and hides the others; it is kept; leave() closes it', async () => {
  const world = async (stored) => {
    const w = mount(); w.root.setAttribute('id', 'reportsMain'); w.root.hidden = true; const els = { reportsMain: w.root };
    for (const [tag, id] of [['button', 'deskTab'], ['button', 'flowTab'], ['button', 'sysTab'], ['button', 'usageTab'], ['button', 'repTab'], ['div', 'cards'], ['main', 'usageMain'], ['main', 'systemMain']]) { els[id] = w.document.createElement(tag); els[id].setAttribute('id', id); els[id].hidden = /Main$/.test(id); w.document.body.append(els[id]); }
    const kept = new Map(stored ? [['desk-tab', stored]] : []); const none = { show() {}, hide() {} };
    const t = mountTabs({ document: w.document, storage: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) }, dual: { focus: async () => {}, focused: () => 'board' }, usage: none, system: none, Observer: undefined });
    await t.add('reports', { tab: 'repTab', main: 'reportsMain', page: w.page }); await settle(); return { ...w, els, kept, t };
  };
  const w = await world(); assert.equal(w.els.reportsMain.hidden, true); assert.equal(w.calls.length, 0);
  await w.els.repTab.onclick(); assert.equal(w.els.reportsMain.hidden, false); assert.equal(w.els.cards.hidden, true); assert.equal(w.els.repTab.getAttribute('aria-selected'), 'true'); assert.equal(w.kept.get('desk-tab'), 'reports'); assert.equal(w.rows().length, 3);
  await w.t.show('system'); assert.equal(w.els.reportsMain.hidden, true); await w.t.show('reports'); w.t.leave(); assert.equal(w.els.reportsMain.hidden, true); assert.equal(w.t.current(), null);
  const back = await world('reports'); assert.equal(back.t.current(), 'reports'); assert.equal(back.els.reportsMain.hidden, false); assert.equal(back.rows().length, 3);
});

test('REP-T4 s9 reports.css uses the desk tokens only and keeps each report on one line', () => {
  const css = text('reports.css').replace(/\/\*[\s\S]*?\*\//g, ''); assert.ok(css.trim(), 'public/reports.css exists');
  assert.ok(!/#[0-9a-f]{3,8}\b(?![^{}]*\{)|rgba?\(|hsla?\(/i.test(css), 'no colour of its own'); assert.ok(!/@media/.test(css)); assert.ok(!/(?:padding|margin|gap|font-size|line-height)[^;}]*\dpx/.test(css), 'no px for spacing or type');
  assert.match(css, /white-space:\s*nowrap/); assert.match(css, /text-overflow:\s*ellipsis/); assert.match(css, /max-width:\s*clamp\(/);
});

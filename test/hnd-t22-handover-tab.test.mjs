// HND-T22 [sev:high] Dev Desk T-0247: the place of the handover page in the desk: its button, its files, its address, and when it is not there.
// Owner words (2026-12-24, verbatim): "initiate it either via dev desk or otherwise"
// HND-T22 s1 the button in the Views row: hidden, no number typed; its pane. s2 the files are loaded and are on the list of the server.
// HND-T22 s3 #handover opens it; prime() before the first pages.add and again for another person. s4 shown to an owner only.
// HND-T22 s5 not an owner, public (404), off or down: no button, no question, nothing of a run. s6 the style file: tokens only, so day and night both hold.
// HND-T22 s7 the page files name no other machine and one POST only.
// Delta 2026-12-29 (T-0326, owner 12-29 "almost every tab every card need to have its own URL"): s3 the address is /handover, written by address.js, so the page itself writes none; an old #handover link: NAV-T1 s5, NAV-T5 s4, s5. The ask of 12-24 "initiate it either via dev desk or otherwise" holds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { answer, handoverWorld } from './fixtures/handover-desk.mjs';

const ROOT = join(import.meta.dirname, '..'); const text = (f) => { try { return readFileSync(join(ROOT, f), 'utf8'); } catch { return ''; } }; const HTML = text('public/index.html'), JS = text('public/handover.js'), CSS = text('public/handover.css');
const P = await import('../public/handover.js').catch((e) => ({ missing: e.message })); const world = (t, o) => { assert.equal(P.missing, undefined, 'public/handover.js exists and loads'); return handoverWorld(t, P, o); };

const TAB = /pages\.add\('handover', \{ tab: '(\w+)', main: 'handoverMain'/.exec(HTML)?.[1] ?? 'none'; // the id of the button, as index.html names it

test('HND-T22 s1 index.html: the button, hidden, no number typed, and the pane', () => {
  const nav = /<nav class="tabs" aria-label="Views">([\s\S]*?)<\/nav>/.exec(HTML)?.[1] ?? ''; const b = new RegExp(`<button[^>]*id="${TAB}"[^>]*>[\\s\\S]*?</button>`).exec(nav)?.[0] ?? ''; assert.ok(b, 'the button of pages.add is in the Views row'); const open = /^<button[^>]*>/.exec(b)[0]; assert.match(open, /\shidden\b/); assert.match(open, /aria-selected="false"/); assert.match(b, />Handover\b[^\d]*<\/button>$/);
  const main = /<main[^>]*id="handoverMain"[^>]*>/.exec(HTML)?.[0] ?? ''; assert.match(main, /g-page/); assert.match(main, /\shidden\b/);
});
test('HND-T22 s2 the page loads its files and the server hands them out', () => {
  assert.match(HTML, /<link rel="stylesheet" href="\/handover\.css">/); assert.match(HTML, /import \{ mountHandover \} from '\/handover\.js'/); const server = text('src/server.mjs'); for (const [f, type] of [['handover.js', 'javascript'], ['handover.css', 'css']]) { assert.ok(existsSync(join(ROOT, 'public', f)), f); assert.ok(server.includes(`'/${f}': 'text/${type}'`), `${f} is in ASSETS`); }
});
test('HND-T22 s3 index.html: the address, the page, and prime before the first pages.add', () => {
  assert.match(HTML, /handover: page\('handover', 'hoTab'\)/, 'the address /handover'); assert.ok(!/openHandover|#handover/.test(HTML), 'no # rule of its own'); assert.notEqual(TAB, 'none'); assert.match(HTML, new RegExp(`mountHandover\\([^\\n]*getElementById\\('${TAB}'\\)`)); assert.match(/^const onPage = .*/m.exec(HTML)?.[0] ?? '', /'handover'/); const prime = HTML.indexOf("asks.add('handover', { prime: () => handover.prime()"); assert.ok(prime > 0, 'T-0220: asks.add(handover)'); assert.ok(HTML.indexOf('await asks.first(') < HTML.search(/^\s*pages\.add\(/m), 'the first look comes before the first add; a late yes restores by pages.restore'); assert.match(HTML, /pages\?\.restore\('handover'\)/); assert.match(HTML, /getElementById\('me'\)\.addEventListener\('change'[^\n]*asks\.again\(\)/); assert.match(HTML, /mountHandover\([^\n]*\/api\/board[^\n]*handover\?\.on === true/, 'the board says whether it is there, so nobody else asks a closed route');
});

test('HND-T22 s4 an owner sees the button; before the answer it is hidden, and nothing is read until it is opened', async (t) => { const w = await world(t); assert.equal(w.tab.hidden, true); await w.prime(); assert.equal(w.tab.hidden, false); assert.deepEqual(w.calls, []); });
test('HND-T22 s5 no owner, the public address and a desk that is down: no button, no throw, no question', async (t) => {
  for (const [why, there] of [['no word on the board', false], ['another word', 'yes'], ['down', new Error('down')]]) await t.test(why, async (s) => { const w = await world(s, { there }); await w.prime(); assert.equal(w.tab.hidden, true); assert.equal(w.page.there(), false); await w.page.show(); await w.tick(60_000); assert.deepEqual(w.calls, [], 'a closed route is not asked'); assert.match(w.root.textContent, /owner/); assert.equal(w.all('handover-dry').length, 0); });
});
test('HND-T22 s5 another person is picked while it is open: the button and all that was read go', async (t) => { const w = await world(t); await w.open(); assert.match(w.text(), /crane/); w.state.there = false; await w.prime(); assert.equal(w.tab.hidden, true); assert.ok(!/crane|harbour|H-2026/.test(w.root.textContent)); assert.equal(w.all('handover-dry').length, 0); });
test('HND-T22 s5 an answer that comes after the person changed is dropped', async (t) => { const w = await world(t); await w.prime(); let free; w.state.list = new Promise((r) => { free = r; }); w.root.hidden = false; const p = w.page.show(); await w.settle(); w.state.there = false; await w.prime(); free(answer()); await p; await w.settle(); assert.ok(!/crane/.test(w.root.textContent)); });
test('HND-T22 s3 the page writes no address: that is address.js', async (t) => { const w = await world(t); await w.open(); assert.equal(w.location.hash, '', 'opened'); w.page.hide(); assert.equal(w.location.hash, ''); w.location.hash = '#docs'; await w.open(); assert.equal(w.location.hash, '#docs', 'the address of another page is not touched'); });

test('HND-T22 s6 handover.css: colours, sizes and spaces by token only', () => {
  assert.ok(CSS, 'public/handover.css'); const rules = CSS.replace(/\/\*[\s\S]*?\*\//g, ' '); const inside = [...rules.matchAll(/\{([^{}]*)\}/g)].map((m) => m[1]).join(';'); assert.ok(inside.length > 500); assert.deepEqual(inside.match(/#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(|\boklch\(/gi) ?? [], [], 'a colour that is no token has no night'); assert.deepEqual([...rules.matchAll(/font-size:\s*([^;}]+)/g)].map((m) => m[1]).filter((v) => !/var\(/.test(v)), []); assert.ok(!/!important/.test(rules)); assert.ok(!/@media[^{]*prefers-color-scheme/.test(rules), 'the theme button decides');
  const known = new Set([...['theme.css', 'ui.css', 'ui-views.css', 'grid.css'].map((f) => text(`public/${f}`)), HTML, CSS].join('\n').match(/--[\w-]+(?=\s*:)/g)); assert.deepEqual([...new Set([...rules.matchAll(/var\((--[\w-]+)\)/g)].map((m) => m[1]))].filter((v) => !known.has(v)), [], 'a token that nobody declares');
});
test('HND-T22 s7 the page files name no other machine, write no HTML and send from two places only', () => { assert.ok(JS); const js = JS.replace(/^\s*\/\/.*$/gm, ''); assert.deepEqual(`${js}${CSS}`.match(/https?:\/\/[^\s'"`)]+/g) ?? [], []); assert.ok(!/innerHTML|insertAdjacentHTML|outerHTML|document\.write/.test(js)); assert.ok(!/\bfetch\(|WebSocket|sendBeacon|EventSource/.test(js), 'only through api()'); assert.equal((js.match(/'(?:POST|PUT|PATCH|DELETE)'/g) ?? []).length, 2, 'the dry run, and order() for a real run (Δ 2026-12-25, T-0247 part 5)'); assert.ok(!/\/(start|continue|back|abort|park|switch|use|restart-sessions)['"`]/.test(js)); });

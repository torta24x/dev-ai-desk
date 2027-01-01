// BCF-T3 [sev:critical] Dev Desk T-0194: every config key a page reads is in the board answer (public/ against the allow list; no browser).
// T-0193 check, no owner words: "/api/board still sends access.emails, loginCommand, usage.envFile to every signed-in person".
// Lead ruling (forks A to E): users stays, one list for owner and guest, repos is not sent, two side finds are own tickets, own branch from main.
// BCF-T3 s1 the config reads of all files in public/, by name, and the two places that pass the config on whole.
// BCF-T3 s2 each key a page reads is sent, nested fields too. s3 the Pause sheet shows the config's own words.
// BCF-T3 s4 the card split, "n of cap" and the owner check get their values.
// Delta 2026-12-29 (T-0331, T-0333, owner "Remove the prompt for now, the prompt tab" and "archive it. We can activate it again when required"): tabs joins the keys
// (s1, s2). It holds two on or off words and nothing else, so the ask of T-0194 holds: s2 checks that only true and false of it go out.
// T-0425 (plan 4b, board-config.mjs): one new key, site: what the machines are called, the zone and the language. index.html hands it to the page files as DeskSite.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { makeDocument } from './fake-dom.mjs';
import { mountDual, splitFor } from '../public/dual.js';
import { pageHtml } from './helpers/clk-page.mjs';

// Delta 2026-12-29 (T-0328, owner "the whole dashboard need to refresh at a specific rate"): one more key, config.clock (the rate). The rule of T-0194 is as before.
// index.html is read as the page of this checkout: with the clock's hunks while they are not in the file yet.
const INDEX = await pageHtml();
const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const FIX = 'add it to src/board-config.mjs or drop the read';
// read, never sent: dead branch index.html:342, fork C (it needs an object; the config key is a list)
const NEVER_SENT = ['repos'];
const load = async () => (await import('../src/board-config.mjs')).boardConfig; // in each case, so a missing file fails it by name
const CONFIG = () => ({ title: 'Made-up Desk', maxBuilding: 8, users: ['own1', 'guest1', 'manager'], owners: ['own1'], agents: ['manager'], repos: ['made-up'],
  dual: { focused: 0.8, refreshMs: 12345, animateMs: 250 }, tabs: { prompts: false, threads: true }, clock: { rateMs: 15000 },
  transitions: [{ from: 'inbox', to: 'ready', label: 'Ready', shows: 'The prompt is checked.', prompt: '{prompt}' }, { from: 'building', to: 'paused', label: 'Pause', shows: 'The agent saves {key} and stops.', prompt: 'Pause {key}' }] });
// The page files, read at run time so a new file is scanned too; whole-line comments and comment blocks are taken out, lines stay lines.
const pages = () => readdirSync(PUBLIC, { recursive: true }).map(String).filter((f) => /\.(m?js|html)$/.test(f)).sort().map((file) => ({ file,
  code: (file === 'index.html' ? INDEX : readFileSync(join(PUBLIC, file), 'utf8')).replace(/^[ \t]*(?:\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->)/gm, (c) => c.replace(/[^\n]/g, '')).split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n') }));
const reads = (code, re) => [...new Set([...code.matchAll(re)].map((m) => m[1]))].sort();
const topReads = (all) => reads(all.map((p) => p.code).join('\n'), /\bdata\??\.config\??\.(\w+)/g);
// Every use of the word config in the pages today that is no plain read of a key. Each is taken out once; what is left over is a new way to the
// config (a destructure, config['x'], another name, a second place that passes it on whole) and is refused, in every file.
const USES = ['let data = { tickets: [], config: { users: [], maxBuilding: 0 } };', 'B.card.config()?.tabs?.prompts === true', 'card: { config: () => data.config, ', 'const config = board.config() ?? {};', 'config: dualConfig, ',
  'function splitFor(config = {})', 'mountDual({ root, cards, config = {}, ', 'const split = splitFor(config);', "(inForce.source === 'config' ? 'config' : 'word file')",
  "(model.inForce.source === 'config' ? S.config : S.file)"];
// the word in a text for people; a new such text goes here
const TEXTS = ['set usage.envFile in config.json.', 'Set docs.homes in the config of this desk.', "'Set in config'", 'window set in config.flow`', "config: 'the config'", '(config key docs.flows.skill)', "'from config.json'", "'config.json has branches.enabled false: set it to true, then start again'", "'config.json has this already, and it wins'",
  // 2027-01-01 (T-0425): Settings > Modules: where a value comes from, a word of the answer and not a read
  "f.required && f.from !== 'config.json'", "f.from === 'config.json' ? 'div'", "f.from === 'config.json' ||", "f.from === 'config.json' ? `from config.json: ", "f.from !== 'config.json' && !isBig"];

test('BCF-T3 s1 the pages read these config keys and no other', () => {
  const all = pages(); assert.ok(all.length > 40 && all.some((p) => p.file === 'index.html'), 'the pages are found');
  assert.deepEqual(topReads(all), ['clock', 'maxBuilding', 'owners', 'repos', 'site', 'tabs', 'title', 'transitions'], FIX);
  // a comment behind code goes too, but only when no quote follows, so a text with // in it hides nothing
  const left = all.map(({ file, code }) => ({ file, code: code.replace(/\s\/\/\s[^'"`\n]*$/gm, '') }));
  const takeOut = (use) => { const p = left.find(({ code }) => code.includes(use)); if (p) p.code = p.code.replace(use, () => ''); return Boolean(p); };
  TEXTS.forEach(takeOut); for (const use of USES) assert.ok(takeOut(use), `changed or gone: put the new wording in USES of this test, or take it off: ${use}`);
  const plain = /(?<![\w.$])config\??\.(\w+)/g;
  assert.deepEqual(left.flatMap(({ file, code }) => reads(code, plain).map((k) => `${file}: config.${k}`)), ['cards.js: config.dual', 'dual.js: config.animateMs', 'dual.js: config.focused', 'dual.js: config.refreshMs'], FIX);
  const more = left.flatMap(({ file, code }) => code.replace(/\bdata\??\.config\??\.\w+/g, '').replace(plain, '').split('\n').filter((l) => /\bconfig\b/.test(l)).map((l) => `${file}: ${l.trim().slice(0, 120)}`));
  assert.deepEqual(more, [], `New use of the word config. Reads a desk setting: use data.config.<key> and add the key to src/board-config.mjs. Text for people: add it to TEXTS in this test. Another thing named config: rename it, or add the line to USES. Comment: put it on its own line. Never add a key to board-config.mjs only to make this test green.`);
});

test('BCF-T3 s2 every key a page reads is in the answer, the nested ones too', async () => {
  const boardConfig = await load(); const answer = boardConfig(CONFIG());
  for (const k of [...topReads(pages()), 'dual']) assert.equal(k in answer, !NEVER_SENT.includes(k), `${k}: ${FIX}`);
  for (const k of ['focused', 'refreshMs', 'animateMs']) assert.ok(k in answer.dual, `dual.${k}`);
  assert.deepEqual(answer.tabs, { prompts: false, threads: true }); const odd = boardConfig({ ...CONFIG(), tabs: { prompts: 'zz private text', threads: 7, path: '/zz/made/up' } }).tabs ?? {}; assert.deepEqual(Object.entries(odd).filter(([, v]) => typeof v !== 'boolean'), [], 'tabs sends true or false only, never a text');
  assert.deepEqual(answer.clock, { rateMs: 15000 }); // T-0328
  for (const r of answer.transitions) for (const k of ['from', 'to', 'shows']) assert.ok(k in r, `a row's ${k}`);
});

test('BCF-T3 s3 the Pause sheet shows the words of the config', async () => {
  const boardConfig = await load(); const document = makeDocument(); const box = { document };
  for (const f of ['overlay.js', 'panel.js']) vm.runInNewContext(readFileSync(join(PUBLIC, f), 'utf8'), box);
  const row = (boardConfig(CONFIG()).transitions || []).find((r) => r.from === 'building' && r.to === 'paused'); // as index.html finds it
  const sheet = box.DeskPanel.pauseSheet(document, { key: 'T-0007', name: 'Made-up ask' }, row, { confirm() {}, cancel() {} });
  assert.match(sheet.textContent, /The agent saves T-0007 and stops\./);
});

test('BCF-T3 s4 the card split, the cap and the owner check get the values of the config', async () => {
  const boardConfig = await load(); const answer = boardConfig(CONFIG());
  assert.deepEqual(splitFor(answer.dual), { focused: 0.8, narrow: 0.2 });
  const document = makeDocument(); const root = document.createElement('div'); const every = [];
  const card = (id) => ({ id, title: id, render() {}, mini() {} });
  mountDual({ root, document, overlay: null, cards: [card('board'), card('activity')], config: answer.dual, schedule: (fn, ms) => { every.push(ms); return () => {}; } });
  assert.deepEqual([every, root.style.getPropertyValue('--dual-ms'), ...[...root.children].map((c) => c.style.getPropertyValue('--share'))], [[12345], '250ms', '0.8', '0.2']);
  assert.equal(answer.maxBuilding, 8); assert.ok(answer.owners.includes('own1') && !answer.owners.includes('guest1'));
});

// DCI-T91 [sev:medium] Dev Desk T-0329: every state of a run, a job and a step has one word and one icon, in one table for both sources.
// Owner words (29 Dec, D4, verbatim): "It need to have the same design pattern, the same information pattern as well."
// s1 the table has every state of the server, each with a word of its own. s2 unknown reads Unknown, and so does a word that nobody knows; never the icon or colour of a pass. s3 each icon is a mask of its own in ci.css, 16 px, in the colour of its state; no script draws one (R1).
// s4 on the page an icon is hidden from a reader and the word stands beside it. s5 the turning ring stands still when the reader asked for less motion.
// Mutant: STATE_VIEW.unknown points at the tick -> s2 red.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as words from '../public/ci-log.js';
import { VIEW_STATES } from '../src/ci-view.mjs';
import { page } from './ci-page-rig.mjs';
import { ANY_STATE } from './fixtures/ci-shape/shape.mjs';

const css = readFileSync(new URL('../public/ci.css', import.meta.url), 'utf8').replace(/\\\n/g, ''); const WORD = { passed: 'Passed', failed: 'Failed', running: 'Running', queued: 'Queued', skipped: 'Skipped', cancelled: 'Cancelled', pending: 'Pending', warned: 'Warned', unknown: 'Unknown' };
const maskOf = (cls) => new RegExp(`\\.ciicon\\.${cls}\\s*\\{[^}]*url\\("([^"]+)"\\)`).exec(css)?.[1] ?? null; const classOf = (state) => words.iconOf(state).split(/\s+/).filter((c) => c !== 'ciicon');
test('DCI-T91 s1 every state is in the table', () => { assert.deepEqual([...VIEW_STATES].sort(), [...ANY_STATE].sort()); assert.ok(words.STATE_VIEW, 'the table'); assert.deepEqual(Object.keys(words.STATE_VIEW).sort(), [...VIEW_STATES].sort()); for (const s of VIEW_STATES) assert.equal(words.stateLabel(s), WORD[s], s); });
test('DCI-T91 s2 unknown is never a pass', () => { for (const s of ['unknown', 'a_new_word', null, undefined, '', 'constructor', '__proto__']) { assert.equal(words.stateLabel(s), 'Unknown', String(s)); assert.equal(words.iconOf(s), words.iconOf('unknown'), String(s)); } assert.notEqual(words.iconOf('unknown'), words.iconOf('passed')); });
test('DCI-T91 s3 one mask for each state', () => {
  const masks = VIEW_STATES.map((s) => { const c = classOf(s); assert.equal(c.length, 1, s); const m = maskOf(c[0]); assert.ok(m, `ci.css draws ${s}`); assert.match(m, /^data:image\/svg\+xml/); return m; }); assert.equal(new Set(masks).size, VIEW_STATES.length, 'nine different pictures'); const rule = /(?:^|\n|\})\s*\.ciicon\s*\{([^}]*)\}/.exec(css)?.[1] ?? ''; assert.match(rule, /width:16px/); assert.match(rule, /height:16px/); assert.match(rule, /background:currentColor/); for (const f of ['ci.js', 'ci-list.js', 'ci-log.js']) assert.doesNotMatch(readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8'), /createElementNS|<svg/, f);
  const colour = (s) => new RegExp(`\\.ci \\.${s}(?=[,{\\s])[^{]*\\{--sc:var\\(--([\\w]+)\\)`).exec(css)?.[1] ?? null; assert.ok(colour('passed')); assert.notEqual(colour('unknown'), colour('passed')); assert.equal(colour('unknown'), colour('skipped'), 'grey');
});
test('DCI-T91 s4 an icon and its word on the page', async () => { const s = await page().list(); await s.pick('Status', ''); const icons = s.all('.ciicon'); assert.ok(icons.length >= 11); for (const n of icons) assert.equal(n.getAttribute('aria-hidden'), 'true'); for (const r of s.rows()) assert.ok(r.children[0].textContent.includes(WORD[r.dataset.state]), r.dataset.run); s.done(); const u = await page().open('gh-harbour-7001-2'); for (const st of u.all('[data-step]')) assert.ok(st.textContent.includes(WORD[st.dataset.state])); u.done(); });
test('DCI-T91 s5 less motion', () => { assert.match(css, /prefers-reduced-motion:\s*reduce\)[^@]*\.ciicon\.running\s*\{[^}]*animation:\s*none/); });

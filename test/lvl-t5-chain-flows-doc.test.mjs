// LVL-T5 [sev:mid] Dev Desk T-0330: docs/chain-flows.md says the same as the page, and nothing private.
// Owner words (2026-12-29, verbatim): "I think documentation needs an update. So we have the advanced L1, L2, L3 versions of things that is not reflected anywhere."
// LVL-T5 s1 every sentence on a step and every condition stands in the file, word for word. s2 plain ASCII; no model name, home path, address or mail. s3 its links lead somewhere.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { DEFAULT_LEGEND } from '../public/chainflow.js';
import { PAGE } from './lvl-lib.mjs';

const FILE = new URL('../docs/chain-flows.md', import.meta.url); const md = readFileSync(FILE, 'utf8'), flat = md.replace(/\s+/g, ' ');
const leaves = (x) => (typeof x === 'string' ? [x] : typeof x === 'function' ? [] : Object.values(x ?? {}).flatMap(leaves));
test('LVL-T5 s1 the file holds each sentence of the page on the steps, and each condition', () => {
  const steps = leaves(PAGE.LEVEL_WORDS?.steps), when = leaves(PAGE.LEVEL_WORDS?.when).filter((w) => !/[{}]/.test(w)); assert.ok(steps.length >= 13, `${steps.length} sentences on steps`); assert.ok(when.length >= 7, `${when.length} conditions`); for (const s of [...steps, ...when]) assert.ok(flat.includes(s.trim()), `not in the file: ${s}`);
  for (const w of ['The models of each level are read from the skill file. This page does not repeat them.', 'docs.flows.skill', 'docs.flows.guard', 'docs.flows.rules', 'Full diagram']) assert.ok(flat.includes(w), w);
});
test('LVL-T5 s2 plain and nothing private', () => { assert.ok(md.length > 1500, `${md.length} signs`); assert.ok(!/[^\x00-\x7f]/.test(md), 'ASCII'); for (const m of DEFAULT_LEGEND.flatMap((l) => l.models)) assert.ok(!new RegExp(`\\b${m}\\b`, 'i').test(md), `names the model ${m}`); assert.doesNotMatch(md, /@|\/home\/|\/Users\/|~\/|\b\d{1,3}(\.\d{1,3}){3}\b/); });
test('LVL-T5 s3 its links lead to a file', () => { for (const [, to] of md.matchAll(/\]\(([^)#]+)(?:#[^)]*)?\)/g)) if (!/^https?:/.test(to)) assert.ok(existsSync(new URL(to, FILE)), to); });

// HND-T59 [sev:high] Dev Desk T-0247: the texts that the owner follows: each step says where, what to press, and how to see that it worked.
// Owner words (2026-12-24, verbatim): "once ready let us know exactly the process to follow to change the account"
// HND-T59 s1 each stop: where, what to do, how to see that it worked, how to go on. s2 every button that a text names is on its page.
// HND-T59 s3 every command that a text names is one that the shell knows. s4 the sign-in again fits the Accounts page while a run is open.
// HND-T59 s5 the card of an open run gives no way that the desk refuses. s6 a whole run there: no token, address or transcript text in any text of it.
// HND-T59 s7 the words of the page before, at and after the end.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CODES, say } from '../src/handover-contract.mjs';
import { cardText } from '../src/handover-card.mjs';
import { ownerCard } from '../src/handover-orders.mjs';
import { ownerWord } from '../src/handover-words.mjs';
import { ACT, continueWord, nowOf, SESSION_ACT } from '../public/handover-now.js';
import { child, CLI, cliBox, sessionRow, snapshotOf, walk } from './hnd-engine-box.mjs';
import { makeWorld } from './fixtures/handover/world-box.mjs';
import { leaks } from './fixtures/handover/box.mjs';

const RUN = 'H-20261224-230000-abcd', DIR = `/made/up/handover/${RUN}`, SESSIONS = [sessionRow('crane', 1), sessionRow('quay', 2)];
const row = (more = {}) => ({ id: RUN, kind: 'real', from: 'harbour', to: 'meadow', flowBefore: 'advanced2', flowAfter: 'advanced3', startedBy: 'owner1', door: 'page', state: 'PARK_STUCK', failed: null, closedAt: null, dir: DIR, createdAt: '2026-12-24T18:00:00.000Z', ...more });
const waitFor = (code) => ({ ...say(code, { from: 'harbour', to: 'meadow', n: 2, names: ['crane'], run: RUN, dir: DIR }), names: ['crane'], owner: true });
const stepOf = (code) => ownerCard({ row: row(), f: { waiting: waitFor(code) }, sessions: SESSIONS, checks: [] });
const textOf = (c) => [c.title, ...c.lines].join('\n');
const STOPS = Object.keys(CODES).filter((c) => c !== 'ok'), SIGN_IN = ['to_dead', 'switch_failed'], BY_HAND = ['no_way_back', 'as_live_unproven', 'save_failed', 'live_older'];
const cardOf = (code, more = {}) => cardText({ run: row(more), snapshot: snapshotOf(SESSIONS), checks: [], cli: 'node /made/up/bin/handover.mjs', page: 'http://127.0.0.1:4780/ (tab Handover)', now: code ? stepOf(code) : null });
const publicText = (f) => readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8');

// Where to go, what to do there, and what shows that it worked.
const WHERE = /\bpage\b|\bshell\b|\bbrowser\b/i, PROOF = /\bproof\b|wait until|check it|you see|it shows|\bshows\b|then the page says/i;
test('HND-T59 s1 ready to switch: where, what to press, the proof, and the way out', () => {
  const c = stepOf('owner_continue'), t = textOf(c); assert.match(t, WHERE); assert.match(t, /Press Switch and continue/); assert.match(t, /handover\.mjs continue/); assert.match(t, PROOF); assert.match(t, /Live account: meadow, asked Anthropic at/); assert.match(t, /harbour is saved/); assert.match(t, /Back out/); assert.match(t, /All 2 sessions/);
});
test('HND-T59 s1 a sign-in again, and a sign-in by hand: where, what, the proof, and how to go on', () => {
  const missing = []; for (const code of [...SIGN_IN, ...BY_HAND]) { const t = textOf(stepOf(code)); for (const [what, re] of [['where', WHERE], ['what to press or type', /\bpress\b|\btype\b/i], ['how to see that it worked', PROOF], ['how to go on', /handover\.mjs continue/]]) if (!re.test(t)) missing.push(`${code}: ${what}`); }
  assert.deepEqual(missing, []);
});
test('HND-T59 s1 every other stop: the trouble, the fix, the session, how to go on, and what shows that it worked', () => {
  const missing = new Set(); for (const code of STOPS.filter((c) => ![...SIGN_IN, ...BY_HAND, 'owner_continue'].includes(c))) { const w = waitFor(code), t = textOf(stepOf(code)); assert.ok(t.includes(w.words) && t.includes(w.fix), code); assert.match(t, /press Continue/i, code); assert.ok(!/\bnull\b|undefined|\{|\.\./.test(t.replace(DIR, '')), `${code}: ${t}`); if (!PROOF.test(t.replace(w.words, '').replace(w.fix, ''))) missing.add('the step after Continue does not say how to see that it worked'); }
  assert.deepEqual([...missing], []);
});
test('HND-T59 s1 nothing to do = no step', () => { assert.equal(ownerCard({ row: row({ closedAt: 'x' }), f: { waiting: waitFor('to_dead') }, sessions: SESSIONS, checks: [] }), null); assert.equal(ownerCard({ row: row(), f: { waiting: { ...waitFor('packet_missing'), owner: false } }, sessions: SESSIONS, checks: [] }), null); assert.equal(ownerCard({ row: row(), f: {}, sessions: SESSIONS, checks: [] }), null); });

// "press X": X must start with a button of the Handover page, a button of the Accounts page, or a key.
const accountsButtons = [...publicText('accounts.js').matchAll(/el\('button', \{[^}]*?textContent: '([^']+)'/g)].map((m) => m[1]);
const KNOWN = [...Object.values(ACT), ...Object.values(SESSION_ACT), 'Switch and continue', 'Start', 'Dry run', ...accountsButtons, 'Escape', 'Enter', 'q in that', 'it', 'no permission'];
const unknownPresses = (text) => [...text.matchAll(/\bpress(?:es)? (?!it\b)([^\n]{2,60})/gi)].map((m) => m[1]).filter((x) => !KNOWN.some((k) => x.startsWith(k)));
test('HND-T59 s2 every button that a text names exists', () => {
  assert.ok(accountsButtons.includes('Add account') && accountsButtons.includes('Save account'), String(accountsButtons)); assert.equal(continueWord({ waiting: { code: 'owner_continue' } }), 'Switch and continue'); assert.deepEqual(unknownPresses('Press Launch now.'), ['Launch now.'], 'the check itself sees one');
  const bad = new Set(); for (const code of STOPS) for (const x of unknownPresses(textOf(stepOf(code)))) bad.add(`${code}: press ${x}`); for (const x of unknownPresses(cardOf(null))) bad.add(`the card: press ${x}`); assert.deepEqual([...bad], [], 'no page has such a button');
});
test('HND-T59 s2 the card names the buttons of the Accounts page as they stand there', () => { const t = cardOf(null), m = /Accounts page, ([^.\n]+)/g; const bad = [...t.matchAll(m)].map((x) => x[1]).filter((x) => !accountsButtons.some((k) => x.startsWith(k))); assert.deepEqual(bad, []); });

test('HND-T59 s3 every command that a text names is known to the shell', async (t) => {
  const said = new Set(), take = (text) => { for (const m of text.matchAll(/(?:\bhandover|handover\.mjs) ((?:start|status|card|doctor|continue|abort|back-out|back|session)\b(?: --[a-z-]+)*)/g)) said.add(m[1].replace(/ --(?:from|to|flow-after)$/, '')); }; // an option with its value: the values come below
  for (const code of STOPS) { take(textOf(stepOf(code))); const c = say(code); take(c.fix); } take(cardOf('owner_continue')); take(ownerWord({ run: RUN, from: 'a', to: 'b', flowAfter: 'advanced', startedBy: 'owner1', at: '2026-12-24T18:00:00.000Z', door: 'page' }));
  for (const want of ['continue', 'continue --as-live', 'status', 'back-out', 'abort']) assert.ok(said.has(want), `${want} is named somewhere: ${[...said]}`); const b = cliBox(t);
  for (const cmd of said) { const more = cmd.startsWith('start') ? ['--from', 'alpha', '--to', 'beta', '--flow-after', 'advanced3'] : []; const r = await child(CLI, [...cmd.split(' '), ...more], { env: b.env, cwd: b.top }); assert.ok(!/^usage:|Unknown option/m.test(r.err), `handover ${cmd}: ${r.err}`); }
});

test('HND-T59 s4 the sign-in again: Save account must not also switch, because the desk refuses that while a run is open', () => {
  const js = publicText('accounts.js'), ticked = /accUseNow'[^}]*checked: true/.test(js); // the box "Use now" beside Add account
  for (const code of SIGN_IN) { const t = textOf(stepOf(code)); assert.match(t, /Add account/); assert.match(t, /Save account/, `${code}: the code alone does nothing until Save account is pressed`); if (ticked) assert.match(t, /Use now/, `${code}: the box is ticked, so Save account answers "an account handover is open; nothing was changed" though the sign-in is saved`); }
});
test('HND-T59 s5 the card of an open run gives no way that the desk refuses', () => {
  const open = cardOf('no_way_back'); const at = open.indexOf('CHANGE THE ACCOUNT BY HAND'), part = open.slice(at, open.indexOf('SIGN IN AGAIN', at)); assert.ok(at > 0);
  if (/Accounts page/.test(part)) assert.match(part, /refuse|not while|only after|first (?:abort|back out)/i, 'the desk answers 409 handover_open to a switch on the Accounts page while the run is open');
});
test('HND-T59 s5 the card says what stands now, for each stop, and at the end', () => {
  for (const code of ['owner_continue', 'to_dead', 'pane_draft']) { const t = cardOf(code); for (const line of [stepOf(code).title, ...stepOf(code).lines]) assert.ok(t.includes(line), `${code}: ${line}`); } assert.match(cardOf(null, { closedAt: '2026-12-24T19:00:00.000Z', state: 'CLOSED' }), /this run has ended/); assert.match(cardOf(null), /the engine works/); for (const x of ['continue --as-live', 'back-out', 'abort', 'resume-by-hand.sh']) assert.ok(cardOf(null).includes(x), x);
});

const SECRET = /\b(?:ref-)?tok-[a-z]+-\d|sk-ant-|[\w.+-]+@[\w-]+\.[a-z]{2,}|\*\*\*@/i;
test('HND-T59 s6 a whole run to Ready and to its end: no token, address or transcript text in what the owner gets', async (t) => {
  const w = await makeWorld(t); const seen = async (v, when) => {
    const { step: _s, ...rest } = v; const files = walk(v.run.dir).filter((p) => !/\/packets\/|\/prompts\//.test(p)).flatMap((p) => { try { return [[p, readFileSync(p, 'utf8')]]; } catch { return []; } }); assert.ok(files.some(([p]) => p.endsWith('CARD.txt')) && files.some(([p]) => p.endsWith('log.txt')) && files.some(([p]) => p.endsWith('OWNER-WORD.md')), `${when}: the papers are there`);
    for (const [name, text] of [['the record', JSON.stringify(rest)], ['the three sentences', JSON.stringify(nowOf(v))], ...files]) { assert.doesNotMatch(text, SECRET, `${when}: ${name}`); assert.deepEqual(leaks(text), [], `${when}: ${name}`); }
  };
  assert.ok(SECRET.test(w.liveToken()), 'the check knows a sign-in of this world'); const a = await w.start(); assert.equal(a.waiting?.code, 'owner_continue', JSON.stringify(a.checks.filter((c) => c.level === 'FAIL'))); await seen(a, 'at Ready'); assert.ok(readFileSync(join(a.run.dir, 'CARD.txt'), 'utf8').includes('Press Switch and continue'), 'the card on the disk is the one of now');
  const z = await w.continue(); assert.equal(z.run.state, 'CLOSED', JSON.stringify(z.waiting)); await seen(z, 'at the end'); assert.match(readFileSync(join(z.run.dir, 'CARD.txt'), 'utf8'), /this run has ended \(CLOSED\)/);
});
test('HND-T59 s7 the end says what is so now and what can be done', () => {
  const v = (state, actions = []) => ({ run: row({ state, closedAt: '2026-12-24T19:00:00.000Z' }), alive: false, progress: SESSIONS, actions, waiting: null, options: { actualFrom: 'harbour', actualTo: 'meadow', ending: null, notBack: [], endLive: { slot: state === 'CLOSED' ? 'meadow' : 'harbour', verified: true, code: null } } });
  const done = nowOf(v('CLOSED', ['back'])); assert.match(done.what, /2 sessions work under meadow/); assert.match(done.you, /press Hand back/); assert.match(nowOf(v('BACKED_OUT')).what, /under harbour again/); assert.match(nowOf(v('ABORTED')).what, /still harbour/); for (const s of ['CLOSED', 'BACKED_OUT', 'ABORTED']) assert.doesNotMatch(JSON.stringify(nowOf(v(s))), /null|undefined|_/);
});

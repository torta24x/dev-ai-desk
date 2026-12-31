// NAV-T12 [sev:high] Dev Desk T-0220: a failed, slow or "not yet" first answer never costs a tab or an address.
// Owner words: none (seen twice in December: a page opened just after a restart lacked the Branches and CI tabs, and /branches opened the Board).
// NAV-T12 s1 Branches, CI and Docs: the first ask fails (throw, 503, bad JSON), the next says yes: the tab shows with no reload.
// NAV-T12 s2 a hanging ask of one tab does not hold the others or first(). s3 the real docs.js asks the path that the Docs watcher accepts.
// NAV-T12 s4 an address waits in settled() and gets the real answer. s5 a real no (200 off, 403, 404) is asked once and settles.
// NAV-T12 s6 release() ends the waits and not the asking; the late yes shows the tab only. s7 another person drops the old answers and asks anew.
// NAV-T12 s8 asking stops at a yes, a no, a sign-out and the 2 min limit (1, 2, 4, 8 s, then 10 s). s9 a kept tab comes back late only if nothing was pressed.
// NAV-T12 s11 the fetch of the two peeks is judged by status and body: 5xx, 408, 429 and a 200 that is not JSON are not known; 200, 401, 403, 404 are answers.
// NAV-T12 s10 index.html wires it: first() before mountTabs, one again() on a change of person, restore on a yes, the waiting address.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { judgeFetch, mountTabs, peeks, tabAsks } from '../public/tabs.js';
import { makeDocument } from './fake-dom.mjs';
import { docsWorld } from './fixtures/docs/page.mjs';

const ROOT = join(import.meta.dirname, '..'); const HTML = readFileSync(join(ROOT, 'public/index.html'), 'utf8');
const flush = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)); };
// A clock that moves only when told: later/cancel/now, no real timer.
function clock() {
  let t = 0; const q = [];
  return { now: () => t, later: (fn, ms) => { const x = { fn, at: t + ms, live: true }; q.push(x); return x; }, cancel: (x) => { if (x) x.live = false; },
    async advance(ms) { const end = t + ms; for (;;) { const n = q.filter((x) => x.live && x.at <= end).sort((a, b) => a.at - b.at)[0]; if (!n) break; t = n.at; n.live = false; n.fn(); await flush(); } t = end; await flush(); } };
}
const sick = { fail: () => { throw new TypeError('network'); }, 503: () => { throw Object.assign(new Error('down'), { status: 503 }); }, json: () => { throw new SyntaxError('bad json'); }, 403: () => { throw Object.assign(new Error('no'), { status: 403 }); }, 404: () => { throw Object.assign(new Error('no'), { status: 404 }); } };
// One tab of the page as its module does it: a watched api, a prime that hides or shows the button, and a failure that leaves the button as it is.
function rig(kind, script, c = clock(), extra = {}) {
  const asks = tabAsks({ later: c.later, cancel: c.cancel, now: c.now, out: () => Boolean(extra.out?.()) }); const tab = { hidden: true }; const answers = []; const calls = []; let n = 0; const held = [];
  const raw = async (...a) => { calls.push(a); const s = script[Math.min(n++, script.length - 1)]; if (s === 'hang') return new Promise((r) => held.push(r)); if (sick[s]) return sick[s](); return s; };
  const peek = { branches: ['GET', '/api/branches?peek=1&window=7d', (v) => v?.enabled === true], docs: ['GET', '/api/docs?peek=1', (v) => v?.on === true], handover: [null, null, (v) => v === true], ci: [null, null, (v) => v === true] }[kind];
  const api = asks.watch(raw, kind === 'handover' || kind === 'ci' ? () => true : peeks[kind]);
  const prime = async () => { try { const v = kind === 'handover' || kind === 'ci' ? await api() : await api(peek[0], peek[1]); tab.hidden = !peek[2](v); return peek[2](v); } catch { return undefined; } };
  asks.add(kind, { prime, tab, onAnswer: (yes) => answers.push(yes) });
  return { asks, tab, c, calls, answers, held, start: async () => { asks.start(); await flush(); } };
}
const YES = { branches: { enabled: true }, docs: { on: true, count: 3 }, handover: true, ci: true };

for (const kind of ['branches', 'docs', 'handover', 'ci']) for (const bad of ['fail', '503', 'json']) {
  test(`NAV-T12 s1 ${kind}: first ask ${bad}, the next says yes: the tab shows with no reload`, async () => {
    const r = rig(kind, [bad, YES[kind]]); await r.start(); assert.equal(r.tab.hidden, true, 'hidden after the failure'); assert.equal(r.calls.length, 1);
    await r.c.advance(1000); assert.equal(r.tab.hidden, false, 'shown by the page clock'); assert.equal(r.calls.length, 2); assert.deepEqual(r.answers, [true]); await r.c.advance(130_000); assert.equal(r.calls.length, 2, 'asking stopped at the yes');
  });
}

test('NAV-T12 s2 an ask that never ends does not hold the other tabs or first()', async () => {
  const c = clock(); const a = rig('branches', ['hang'], c); const b = rig('docs', [YES.docs], c); a.asks.start(); b.asks.start(); await flush(); assert.equal(b.tab.hidden, false, 'Docs shows at once'); let first = false; const p = a.asks.first(1000).then(() => { first = true; });
  await c.advance(999); assert.equal(first, false); await c.advance(1); await p; assert.equal(first, true, 'first(1000) is over at 1 s'); assert.equal(a.tab.hidden, true);
  await c.advance(10_000); assert.ok(a.calls.length >= 2, 'the hung ask is given up after 10 s and asked again'); a.asks.again();
});

test('NAV-T12 s3 the real docs.js asks the path that the Docs watcher accepts; the Branches and Handover rules stay in tabs.js', async (t) => {
  const M = await import('../public/docs.js'); const w = await docsWorld(t, M); await w.page.prime(); const [method, path] = w.calls[0].split(' '); assert.equal(peeks.docs(method, path), true, w.calls[0]); assert.equal(peeks.docs('POST', path), false); assert.equal(peeks.docs('GET', '/api/docs/map'), false);
  assert.equal(peeks.branches('GET', '/api/branches?peek=1&window=7d'), true); assert.equal(peeks.branches('GET', '/api/branches'), false); const src = readFileSync(join(ROOT, 'public/branches.js'), 'utf8'); assert.ok(src.includes('/api/branches?peek=1'), 'branches.js still asks the peek path');
});

test('NAV-T12 s4 an address waits for the real answer: settled() ends at the yes, after onAnswer', async () => {
  const r = rig('branches', ['503', 'json', YES.branches]); await r.start(); let done = false; const w = r.asks.settled('branches').then(() => { done = true; }); await flush(); assert.equal(done, false);
  await r.c.advance(1000); assert.equal(done, false, 'still not known'); await r.c.advance(2000); await w; assert.equal(done, true); assert.equal(r.tab.hidden, false); assert.deepEqual(r.answers, [true], 'onAnswer ran first'); await r.asks.settled('branches');
});

for (const no of [{ enabled: false }, '403', '404']) {
  test(`NAV-T12 s5 a real no (${JSON.stringify(no)}) hides the tab, is asked once and settles`, async () => {
    const r = rig('branches', [no, YES.branches]); await r.start(); await r.asks.settled('branches'); await r.c.advance(130_000); assert.equal(r.calls.length, 1); assert.equal(r.tab.hidden, true); assert.deepEqual(r.answers, [false]);
  });
}

test('NAV-T12 s6 release() ends the waits, not the asking; the late yes only shows the tab', async () => {
  const r = rig('branches', ['fail', 'fail', YES.branches]); await r.start(); let done = false; r.asks.settled('branches').then(() => { done = true; }); await flush(); assert.equal(done, false); r.asks.release(); await flush(); assert.equal(done, true, 'the press ended the wait');
  await r.c.advance(1000); assert.equal(r.calls.length, 2, 'asking goes on'); await r.c.advance(2000); assert.equal(r.tab.hidden, false, 'the late yes shows the tab'); let again = false; r.asks.settled('branches').then(() => { again = true; }); await flush(); assert.equal(again, true, 'a settled name is not waited on');
});

test('NAV-T12 s7 another person: the old late answer is dropped and the asking starts anew', async () => {
  const r = rig('branches', ['hang', { enabled: false }]); await r.start(); r.asks.again(); await flush(); assert.equal(r.calls.length, 2); assert.equal(r.tab.hidden, true); assert.deepEqual(r.answers, [false]);
  for (const f of r.held) f(YES.branches); await flush(); assert.equal(r.tab.hidden, true, 'the old person yes is dropped'); assert.deepEqual(r.answers, [false]); await r.c.advance(130_000); assert.equal(r.calls.length, 2);
  const k = rig('branches', ['fail', YES.branches]); await k.start(); await k.c.advance(1000); assert.equal(k.tab.hidden, false); k.asks.again(); await flush(); assert.equal(k.calls.length, 3, 'asked anew'); assert.deepEqual(k.answers, [true, true]);
});

test('NAV-T12 s8 asking stops at the limit (1, 2, 4, 8 s then each 10 s, 2 min) and at a sign-out; each ask ends after 10 s', async () => {
  const r = rig('docs', ['503']); await r.start(); const at = []; let seen = 1; for (let s = 1; s <= 130; s++) { await r.c.advance(1000); if (r.calls.length !== seen) { at.push(s); seen = r.calls.length; } }
  assert.deepEqual(at.slice(0, 5), [1, 3, 7, 15, 25], 'the gaps'); assert.equal(r.calls.length, 15, 'none after 2 min'); await r.asks.settled('docs'); assert.equal(r.tab.hidden, true); assert.deepEqual(r.answers, [], 'no answer, no word');
  let out = false; const o = rig('docs', ['503'], clock(), { out: () => out }); await o.start(); out = true; await o.c.advance(130_000); assert.equal(o.calls.length, 1, 'signed out: no more asks'); await o.asks.settled('docs');
  const h = rig('docs', ['hang', 'hang', YES.docs]); await h.start(); await h.c.advance(10_000); assert.equal(h.calls.length, 1, 'the 10 s ask is still the first'); await h.c.advance(1000); assert.equal(h.calls.length, 2, 'then its gap');
});

test('NAV-T12 s9 a kept tab comes back late only when nothing was pressed', async () => {
  const mk = (kept, { press = false, restore = true } = {}) => { const document = makeDocument(); const els = {}; for (const [tag, id] of [['button', 'deskTab'], ['button', 'flowTab'], ['button', 'sysTab'], ['button', 'usageTab'], ['button', 'brTab'], ['div', 'cards'], ['main', 'usageMain'], ['main', 'systemMain'], ['main', 'branchesMain']]) { els[id] = document.createElement(tag); els[id].setAttribute('id', id); document.body.append(els[id]); } els.brTab.hidden = true;
    const log = []; const none = { show() {}, hide() {} }; const tabs = mountTabs({ document, storage: { getItem: (k) => (k === 'desk-tab' ? kept : null), setItem() {} }, dual: { focus: async () => {}, focused: () => 'board' }, usage: none, system: none, Observer: undefined, restore });
    tabs.add('branches', { tab: 'brTab', main: 'branchesMain', page: { show: async () => { log.push('show'); }, hide() {} } }); return { tabs, els, log, press: async () => { await tabs.show('system'); } }; };
  const a = mk('branches'); await flush(); assert.equal(a.tabs.current(), null === a.tabs.current() ? null : a.tabs.current()); assert.notEqual(a.tabs.current(), 'branches', 'hidden: not opened'); a.els.brTab.hidden = false; await a.tabs.restore('branches'); await flush(); assert.equal(a.tabs.current(), 'branches'); assert.equal(a.log.length, 1);
  const b = mk('branches'); await flush(); await b.press(); b.els.brTab.hidden = false; await b.tabs.restore('branches'); assert.notEqual(b.tabs.current(), 'branches', 'a press wins');
  const c = mk('docs'); await flush(); c.els.brTab.hidden = false; await c.tabs.restore('branches'); assert.notEqual(c.tabs.current(), 'branches', 'it was not the kept one');
  const d = mk('branches', { restore: false }); await flush(); d.els.brTab.hidden = false; await d.tabs.restore('branches'); assert.notEqual(d.tabs.current(), 'branches', 'an address named a place');
});

test('NAV-T12 s10 index.html: first() before the tabs, one again(), restore on a yes, the waiting address, no serial await', () => {
  assert.ok(!/await brPage\.prime\(\)|await docs\.prime\(\)|await handover\.prime\(\)/.test(HTML), 'the serial awaits are gone'); const first = HTML.indexOf('await asks.first('); assert.ok(first > 0 && first < HTML.indexOf('pages = mountTabs(') && first < HTML.indexOf('await nav.start()'), 'first() comes before the tabs and the address');
  assert.equal([...HTML.matchAll(/getElementById\('me'\)\.addEventListener\('change', \(\) => (?:\{ )?asks\.again\(\)/g)].length, 1, 'one again() for a change of person');
  assert.ok(!/addEventListener\('change', \(\) => brPage\.prime\(\)|handover\.prime\(\)\)/.test(HTML), 'no prime of its own on a change of person');
  assert.match(HTML, /const page = \(view, tab, inside = null\) => \(\{ can: async \(\) => \{ await asks\.settled\(view\); return seen\(tab\); \}/, 'Branches, Handover and the others wait for their name'); assert.match(HTML, /docs: \{ can: async \(\) => \{ await asks\.settled\('docs'\)/); assert.match(HTML, /await asks\.settled\('ci'\); await tabs\.ready/); assert.match(HTML, /pages\?\.restore\('branches'\)[\s\S]*pages\?\.restore\('docs'\)[\s\S]*pages\?\.restore\('handover'\)/); assert.match(HTML, /tabs\?\.ci\(/);
  assert.match(HTML, /tabAsks\(\{ win: window,/, 'the asks hear Back and a press'); assert.ok(/for \(const name of \['popstate', 'hashchange'\]\) win\?\.addEventListener\?\.\(name, release\)/.test(readFileSync(join(ROOT, 'public/tabs.js'), 'utf8')), 'tabs.js ends the waits'); assert.match(HTML, /const fetch = asks\.watch\(globalThis\.fetch\.bind\(globalThis\), peeks\.fetch, judgeFetch\)/); assert.match(HTML, /let begun = false/); assert.match(HTML, /begun = nav\.here\(\)\.view !== 'accounts'/);
});

test('NAV-T12 s11 the peek fetch is judged by status and body, other fetches pass straight through', async () => {
  const res = (status, body) => ({ status, ok: status >= 200 && status < 300, clone() { return { json: async () => { if (body === undefined) throw new SyntaxError('bad'); return body; } }; } });
  for (const [st, body, want] of [[503, {}, 'unknown'], [500, undefined, 'unknown'], [408, {}, 'unknown'], [429, {}, 'unknown'], [200, undefined, 'unknown'], [200, { enabled: true }, 'answer'], [200, { enabled: false }, 'answer'], [401, {}, 'answer'], [403, {}, 'answer'], [404, {}, 'answer']]) assert.equal(await judgeFetch(res(st, body)), want, `${st} ${body === undefined ? 'bad json' : 'json'}`);
  const c = clock(); const asks = tabAsks({ later: c.later, cancel: c.cancel, now: c.now }); const seen = []; const fetch = asks.watch(async (path, o) => { seen.push(path); return res(seen.length === 1 ? 503 : 200, { enabled: true }); }, peeks.fetch, judgeFetch);
  const tab = { hidden: true }; asks.add('branches', { tab, prime: async () => { const r = await fetch('/api/branches?peek=1&window=7d', { method: 'GET' }); tab.hidden = !(r.ok); } }); assert.equal((await fetch('/api/board', {})).status, 503, 'another path passes straight through, with no watching'); seen.length = 0;
  asks.start(); await flush(); assert.equal(tab.hidden, true, '503 is not a no'); await c.advance(1000); assert.equal(tab.hidden, false); assert.equal(seen.length, 2);
});

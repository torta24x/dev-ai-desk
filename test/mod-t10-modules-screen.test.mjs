// MOD-T10 [sev:high] Dev Desk T-0425: Settings > Modules, drawn from a made-up answer of GET /api/modules on a fake page.
// Owner words (1 Jan 2027, verbatim): "every outside link of the desk is a module behind one interface; connect and disconnect on the page"
// s1 each state has its word, its reason and its fix; each row has the buttons of its state and no other; no line of description
// s2 the fields open on a click: a value of the file says "from config.json" and its key and cannot be typed over; a page value can
// s3 a secret shows "set" or "not set"; what is typed goes into one request and is then nowhere in the page
// s4 connect, disconnect, delete data ask for the passcode; the tick "and those that need it"; held, needs, a start that fails
// s5 "takes effect at the next start"; fixed has no Disconnect; many opens the Connectors list; found waits for Connect; the test sends what is typed
// s6 no answer of the route (not this place, not an owner): the Connectors page of today stands alone
// Dev Desk T-0448 (changed ask; owner words verbatim: "connect and have a sub window and a sub window that keeps the process sequential. Rather than showing it like this. And even if you want to show it like this after it has been connected, I would want it to be side by side, not one on the left corner and the other on the right corner. That doesn't make a lot of sense. It's very difficult to correlate whether a module has been linked or not."):
//   s1 the word is the C9 line (connected, not connected, fails, connecting), the raw state moves to data-state; s2 Connect goes through the steps, an empty required box stays in the window at fields (it opened the row);
//   s4 "Connect Claude accounts first" is read at the about step with no Next and 0 POST, a start that fails is read in the window; s5 a next-start module ends with data-result next;
//   s7 mod-next shows only when no choice is kept (C9: the word says the kept choice). s3, s6 and s8 are as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { browserPage } from './helpers/bab-dom.mjs';
import { mountModules } from '../public/modules.js';

const mod = (kind, label, state, more = {}) => ({ kind, label, about: `About ${label}`, state, reason: null, fix: null, status: state === 'on' ? { ok: true } : null, needs: [], uses: [], neededBy: [], live: true, fixed: false, instances: 'one', found: false, tabs: [], jobs: [], data: [], fields: [], secrets: [], ...more });
const ANSWER = () => ({ fresh: false, modules: [
  mod('sessions', 'Sessions', 'on', { neededBy: ['chat', 'handover'], data: ['sessions-kept'] }),
  mod('ci', 'CI', 'off', { found: true, data: ['ci-kept'], fields: [{ key: 'runsDir', label: 'Runs folder', type: 'path', required: true, configKey: 'ci.runsDir', value: '/srv/made-up/runs', from: 'config.json' }, { key: 'repo', label: 'Repo', type: 'text', required: false, configKey: 'ci.repo', value: 'someone/app', from: 'page' }, { key: 'keep', label: 'Keep days', type: 'number', value: 14, from: 'fallback' }] }),
  mod('chat', 'Chat', 'failed', { needs: ['sessions'], reason: 'the key cannot be read', fix: 'set the key again', secrets: [{ key: 'chatKey', label: 'Chat key', set: true }, { key: 'hook', label: 'Hook', set: false }] }),
  mod('handover', 'Handover', 'off', { needs: ['sessions', 'claude'] }),
  mod('claude', 'Claude accounts', 'starting'),
  mod('system', 'Machines', 'on', { status: { ok: false, why: 'one machine does not answer', fix: 'look at its key' } }),
  mod('public', 'Public address', 'off', { live: false, instances: 'many' }),
  mod('signin', 'Sign-in', 'on', { fixed: true }),
  mod('deploy', 'Deploy', 'off', { fields: [{ key: 'stateFile', label: 'State file', type: 'path', required: true, value: null, from: 'fallback' }] }),
] });
const settle = async (n = 6) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };
const refusal = (body, status = 409) => Object.assign(new Error(body.message ?? body.code), { code: body.error ?? body.code, status, body });

async function open({ answer = ANSWER(), replies = {}, owner = true } = {}) {
  const p = browserPage({ width: 1920, height: 1080 }), sent = [], calls = [], addresses = []; const root = p.el('main', { id: 'setMain' }), box = p.el('div'); p.body.append(root); root.append(box);
  const made = p.doc.createElement; Object.defineProperty(p.doc, 'createElement', { value: (tag) => { const n = made.call(p.doc, tag); if (tag === 'dialog') Object.assign(n, { showModal() { n.open = true; }, close() { n.open = false; } }); return n; } });
  const api = async (method, path, body) => { sent.push({ method, path, body: body === undefined ? undefined : structuredClone(body) }); if (method === 'GET') { if (answer === null) throw refusal({ error: 'not_found' }, 404); return structuredClone(answer); } const r = replies[path]; const out = typeof r === 'function' ? r(body) : r; if (out instanceof Error) throw out; return out ?? { ok: true, state: 'on', again: false }; };
  const connectors = { show() { calls.push('connectors show'); }, hide() { calls.push('connectors hide'); }, count: () => 3 };
  const m = mountModules({ document: p.doc, root, connectors, connectorsBox: box, api, isOwner: () => owner, address: { set: (parts) => addresses.push(parts.join('/')) }, later: () => 0, win: p.win });
  await m.prime().catch(() => {}); await m.page.show(); await settle();
  const q = (sel, from = root) => from.querySelector(sel), id = (x) => `[data-testid="${x}"]`; const row = (kind) => q(`.modrow[data-kind="${kind}"]`);
  const has = (kind, x) => q(id(x), row(kind)); const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : null);
  const press = async (n) => { assert.ok(n, 'the button is there'); p.press(n); await settle(); };
  const type = (n, v) => { n.value = v; p.fire(n, 'input'); };
  const pass = async (word = 'made up words') => { type(q(id('con-pass')), word); await press(q(id('con-save'))); };
  return { p, m, root, box, sent, calls, addresses, q, id, row, has, text, press, type, pass, posts: () => sent.filter((c) => c.method === 'POST') };
}

test('MOD-T10 s1 the word, the reason, the fix and the buttons of each state', async () => {
  const d = await open(); const word = (k) => d.text(d.has(k, 'mod-state'));
  assert.deepEqual(d.root.querySelectorAll('.modrow').map((r) => r.getAttribute('data-kind')), ANSWER().modules.map((m) => m.kind), 'one row per module, in the order of the answer');
  assert.deepEqual(['sessions', 'ci', 'chat', 'handover', 'claude', 'system', 'signin'].map((k) => d.has(k, 'mod-state').getAttribute('data-state')), ['on', 'found', 'failed', 'off', 'starting', 'on', 'on'], 'the raw state is data-state');
  assert.deepEqual(['sessions', 'ci', 'chat', 'claude', 'system', 'signin'].map(word), ['connected', 'not connected', 'fails', 'connecting', 'fails', 'connected'], 'T-0448 C9: the word');
  assert.deepEqual(['sessions', 'ci', 'chat', 'handover', 'claude', 'system'].map((k) => d.has(k, 'mod-state').getAttribute('data-tone')), ['ok', 'found', 'bad', 'none', 'run', 'warn']);
  assert.match(d.text(d.has('chat', 'mod-why')), /the key cannot be read/); assert.match(d.text(d.has('chat', 'mod-fix')), /Set the key again/); assert.match(d.text(d.has('system', 'mod-why')), /one machine does not answer/); assert.equal(d.has('sessions', 'mod-why'), null);
  const buttons = (k) => ['mod-connect', 'mod-test', 'mod-disconnect'].filter((x) => d.has(k, x)).map((x) => x.slice(4)).join(' ');
  assert.deepEqual(['sessions', 'ci', 'chat', 'claude', 'signin'].map(buttons), ['test disconnect', 'connect test', 'connect test disconnect', 'test', 'test']);
  assert.match(d.text(d.has('handover', 'mod-needs')), /needs Claude accounts/, 'only the need that is not on is named'); assert.equal(d.has('chat', 'mod-needs'), null);
  assert.ok(!d.root.textContent.includes('About '), 'no description while the rows are closed'); for (const b of d.root.querySelectorAll('button')) assert.ok(d.text(b).length <= 24, `a short label: ${d.text(b)}`);
});
test('MOD-T10 s2 fields open on a click; the value of the file wins and says so', async () => {
  const d = await open(); assert.equal(d.has('ci', 'mod-body'), null); await d.press(d.has('ci', 'mod-open')); assert.equal(d.has('ci', 'mod-open').getAttribute('aria-expanded'), 'true');
  const file = d.has('ci', 'mod-f-runsDir'), page = d.has('ci', 'mod-f-repo'); assert.match(d.text(file), /\/srv\/made-up\/runs/); assert.match(d.text(file), /from config\.json: ci\.runsDir/); assert.equal(file.querySelector('input'), null, 'not typed over here');
  assert.equal(page.querySelector('input').value, 'someone/app'); d.type(page.querySelector('input'), 'someone/other'); await d.press(d.has('ci', 'mod-connect')); assert.equal(d.posts().length, 0, 'nothing is sent before the passcode');
  assert.equal(d.q(d.id('walk-step')).getAttribute('data-step'), 'about', 'T-0448: Connect opens the steps'); await d.press(d.q(d.id('walk-next'))); assert.equal(d.q(d.id('con-f-repo')).value, 'someone/other', 'the walk starts from what the row holds'); await d.press(d.q(d.id('walk-next'))); assert.equal(d.posts().length, 0, 'Next sends nothing'); await d.pass();
  assert.deepEqual(d.posts(), [{ method: 'POST', path: '/api/modules/ci/connect', body: { passcode: 'made up words', values: { repo: 'someone/other' } } }, { method: 'POST', path: '/api/modules/ci/test', body: {} }]); await d.press(d.q(d.id('con-cancel')));
  await d.press(d.has('deploy', 'mod-connect')); assert.equal(d.q(d.id('walk-step')).getAttribute('data-step'), 'about'); await d.press(d.q(d.id('walk-next'))); await d.press(d.q(d.id('walk-next'))); assert.ok(d.q(d.id('con-dlg')), 'T-0448: a field that must be filled stays in the window, at fields'); assert.equal(d.q(d.id('walk-step')).getAttribute('data-step'), 'fields'); assert.match(d.text(d.q(d.id('con-fault'))), /State file is missing/); assert.equal(d.p.doc.activeElement, d.q(d.id('con-f-stateFile'))); assert.equal(d.has('deploy', 'mod-body'), null, 'the row is not opened');
});
test('MOD-T10 s3 a secret is set or not set, and a typed one is in one request and then nowhere', async () => {
  const mark = ['zz', 'mark-', 'qwertyuiop'].join(''); const d = await open({ replies: { '/api/modules/chat/secret': { ok: true, set: true } } }); await d.press(d.has('chat', 'mod-open'));
  assert.match(d.text(d.has('chat', 'mod-s-chatKey')), /Chat key set/); assert.match(d.text(d.has('chat', 'mod-s-hook')), /Hook not set/);
  const box = d.has('chat', 'mod-s-hook').querySelector('input'); assert.equal(box.type, 'password'); d.type(box, mark); await d.press(d.has('chat', 'mod-set-hook'));
  const inPage = () => { const hits = []; const walk = (n) => { if (`${n.value ?? ''} ${n.textContent ?? ''} ${[...(n.attributes?.values?.() ?? [])].join(' ')}`.includes(mark)) hits.push(n.tagName); for (const k of n.kids ?? []) walk(k); }; walk(d.p.body); return hits; };
  assert.deepEqual(inPage(), [], 'the box is empty at the press'); await d.pass();
  assert.deepEqual(d.posts(), [{ method: 'POST', path: '/api/modules/chat/secret', body: { passcode: 'made up words', key: 'hook', value: mark } }]); assert.deepEqual(inPage(), []);
  d.type(d.has('chat', 'mod-s-hook').querySelector('input'), mark); await d.press(d.has('chat', 'mod-set-hook')); await d.press(d.q(d.id('con-cancel'))); assert.deepEqual(inPage(), []); assert.equal(d.posts().length, 1, 'a cancel sends nothing');
  await d.press(d.has('chat', 'mod-drop-chatKey')); await d.pass(); assert.deepEqual(d.posts().at(-1).body, { passcode: 'made up words', key: 'chatKey', value: '' }, 'taken out'); assert.equal(d.has('chat', 'mod-drop-hook'), null);
});
test('MOD-T10 s4 disconnect names who needs it; the tick takes them along; held and a failed start say what to do', async () => {
  const d = await open({ replies: { '/api/modules/sessions/disconnect': (b) => (b.withDependents ? { ok: true, stopped: ['chat', 'handover', 'sessions'], again: false } : refusal({ ok: false, code: 'needed_by', neededBy: ['chat'] })), '/api/modules/system/disconnect': () => refusal({ ok: false, code: 'held' }), '/api/modules/chat/connect': { ok: false, code: 'start_failed', reason: 'the key cannot be read' }, '/api/modules/handover/connect': () => refusal({ error: 'needs_off', needs: ['claude'] }) } });
  await d.press(d.has('sessions', 'mod-disconnect')); const dlg = () => d.q(d.id('con-dlg')); assert.match(d.text(dlg()), /Chat/); assert.ok(!/Handover/.test(d.text(dlg())), 'one that is off already is not named'); assert.match(d.text(dlg()), /and those that need it/); await d.pass();
  assert.match(d.text(d.q(d.id('con-fault'))), /Chat needs it/); const tick = d.q(d.id('mod-with')); tick.checked = true; await d.pass(); assert.equal(dlg(), null);
  assert.deepEqual(d.posts().map((c) => c.body), [{ passcode: 'made up words' }, { passcode: 'made up words', withDependents: true }]);
  await d.press(d.has('system', 'mod-disconnect')); assert.ok(!/those that need it/.test(d.text(dlg()))); await d.pass(); assert.match(d.text(d.q(d.id('con-fault'))), /Finish or stop the handover run first/); await d.press(d.q(d.id('con-cancel')));
  const posted = d.posts().length; await d.press(d.has('handover', 'mod-connect')); assert.equal(d.q(d.id('walk-step')).getAttribute('data-step'), 'about'); assert.match(d.text(dlg()), /Connect Claude accounts first/, 'T-0448: read at the about step'); assert.equal(d.q(d.id('walk-next')), null, 'no Next'); assert.equal(d.posts().length, posted, '0 POST'); await d.press(d.q(d.id('con-cancel')));
  const gets = d.sent.filter((c) => c.method === 'GET').length; await d.press(d.has('chat', 'mod-connect')); await d.press(d.q(d.id('walk-next'))); assert.equal(d.q(d.id('walk-step')).getAttribute('data-step'), 'secret'); await d.press(d.q(d.id('walk-next'))); await d.pass(); assert.ok(dlg(), 'T-0448: a start that fails is read in the window'); assert.equal(d.q(d.id('walk-result')).getAttribute('data-result'), 'fails'); assert.match(d.text(d.q(d.id('walk-why'))), /the key cannot be read/); assert.equal(d.posts().at(-1).path, '/api/modules/chat/connect', 'nothing after the failed start');
  await d.press(d.q(d.id('con-cancel'))); assert.equal(dlg(), null); assert.ok(d.sent.filter((c) => c.method === 'GET').length > gets, 'the list is read again after a change');
  await d.press(d.has('ci', 'mod-open')); await d.press(d.has('ci', 'mod-delete')); assert.match(d.text(dlg()), /ci-kept/); await d.pass(); assert.deepEqual(d.posts().at(-1), { method: 'POST', path: '/api/modules/ci/delete-data', body: { passcode: 'made up words' } }); await d.press(d.has('sessions', 'mod-open')); assert.equal(d.has('sessions', 'mod-delete'), null, 'only while off, and only where there is data');
});
test('MOD-T10 s5 the next start, a setting, many, and the test', async () => {
  const d = await open({ replies: { '/api/modules/ci/test': { ok: false, why: 'the folder is not there', fix: 'make the folder' }, '/api/modules/sessions/test': { ok: true } } });
  assert.match(d.text(d.has('public', 'mod-next')), /takes effect at the next start/); for (const k of ['ci', 'system']) assert.equal(d.has(k, 'mod-next'), null); assert.equal(d.has('signin', 'mod-disconnect'), null);
  await d.press(d.has('ci', 'mod-open')); d.type(d.has('ci', 'mod-f-keep').querySelector('input'), '30'); await d.press(d.has('ci', 'mod-test')); assert.deepEqual(d.posts(), [{ method: 'POST', path: '/api/modules/ci/test', body: { values: { keep: 30 } } }], 'only what is typed, and no passcode for a test');
  assert.match(d.text(d.has('ci', 'mod-why')), /the folder is not there/); assert.match(d.text(d.has('ci', 'mod-fix')), /Make the folder/); assert.equal(d.has('ci', 'mod-f-keep').querySelector('input').value, '30', 'what was typed stays'); await d.press(d.has('sessions', 'mod-test')); assert.match(d.text(d.has('sessions', 'mod-tested')), /works/);
  await d.press(d.has('public', 'mod-connect')); await d.pass(); assert.equal(d.q(d.id('walk-result')).getAttribute('data-result'), 'next', 'T-0448 C8'); assert.match(d.text(d.q(d.id('walk-result'))), /Takes effect at the next start/i); await d.press(d.q(d.id('con-cancel')));
  assert.ok(d.has('public', 'mod-disconnect') && !d.has('public', 'mod-connect'), 'the choice is kept for the next start and can be taken back'); assert.equal(d.text(d.has('public', 'mod-state')), 'connects at the next start');
  await d.press(d.has('public', 'mod-many')); assert.equal(d.calls.at(-1), 'connectors show'); assert.equal(d.addresses.at(-1), 'connectors'); assert.equal(d.box.hidden, false); assert.equal(await d.m.page.open(['modules']), true); await settle(); assert.equal(d.box.hidden, true); assert.equal(d.addresses.at(-1), 'modules');
  assert.equal(await d.m.page.open(['made-up']), false);
});
test('MOD-T10 s6 no answer: the Connectors page of today, with no strip above it', async () => {
  for (const o of [{ answer: null }, { owner: false }]) { const d = await open(o); assert.equal(d.root.querySelectorAll('.modrow').length, 0); assert.equal(d.q(d.id('set-seg')).hidden, true); assert.equal(d.box.hidden, false); assert.ok(d.calls.includes('connectors show')); assert.equal(await d.m.page.open(['modules']), false); if (o.owner === false) assert.equal(d.sent.length, 0); }
});
test('MOD-T10 s7 after a reload the row still says what the next start brings (want)', async () => {
  const at = async (state, want, live = false) => { const d = await open({ answer: { fresh: false, modules: [mod('public', 'Public address', state, { live, want })] } }); return [['mod-connect', 'mod-disconnect'].filter((x) => d.has('public', x)).map((x) => x.slice(4)).join(' '), d.has('public', 'mod-next')?.className ?? null]; };
  assert.deepEqual(await at('on', false), ['connect', null], 'T-0448 C9: a kept choice shows no mod-next'); assert.deepEqual(await at('off', true), ['disconnect', null]); assert.deepEqual(await at('on', true), ['disconnect', 'modnote']); assert.deepEqual(await at('off', false), ['connect', 'modnote']);
  assert.deepEqual(await at('failed', true), ['connect disconnect', 'modnote']); assert.deepEqual(await at('off', true, true), ['connect', null], 'a live one waits for what it needs');
});
test('MOD-T10 s8 an off row shows its reason', async () => {
  const d = await open({ answer: { fresh: false, modules: [mod('repos', 'Repos', 'off', { reason: 'config.json says no' }), mod('docs', 'Docs', 'off')] } }); assert.equal(d.text(d.has('repos', 'mod-hint')), 'config.json says no'); assert.equal(d.has('docs', 'mod-hint'), null);
});

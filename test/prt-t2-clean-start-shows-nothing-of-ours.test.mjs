// PRT-T2 [sev:high] Dev Desk T-0425: a clean desk shows nothing of ours.
// Owner words (lead, 1 Jan 2027, verbatim): "Test: a clean Linux user or container with nothing of ours follows the prompt to a running desk with 0 connectors".
// §1 the small config of the installer (plan 5b), an empty HOME, no connector: every GET route answers, and no answer holds a word of plan 4e
// §2 every page file that the desk serves holds none of those words (public/handover.js is on the allow list: T-0247 dry run in flight, verdict R9)
// §3 no Deploy tab and no Trial usage tab: GET /api/pipeline and /api/usage say off; the page starts with both tabs hidden
// §4 the sign-in page shows the title of the config, not the name of a board of ours
// Red first: today the answers and page files hold the words (for example Maple in login.html, QServer in flow.js, Asia/Kolkata in usage answers).
import { hostname } from 'node:os';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { startConnectorDesk, ROOT } from './fixtures/connectors-desk.mjs';
import { ROUTES } from './sgn-t2-routes.mjs';

export const SMALL = { title: 'Dev-orch', port: 4780, users: ['owner', 'manager'], owners: ['owner'], agents: ['manager'], maxBuilding: 8, similarAt: 0.25, models: {} };
const WORDS = [/QServer/i, /Qserver_IP/i, /Maple/, /AC_ERP/, /AC ERP/, /my-ops/, /ag-ci-replay/, /Asia\/Kolkata/, /en-IN/, /\bAWS\b/, /agerp/i, /ac-erp/i, /com\.maple/, /dev\.erp\.example\.com/,
  /['"`]mac['"`]/, /['"`]Mac['"`]/, /['"`]\.claude['"`]/, /['"`]\.claude-accounts['"`]/];
const ALLOWED_FILES = new Set(['handover.js']); // R9: a change to those files is on its way; their words stand on the allow list of PRT-T1
// The name and the disks of the machine that runs the test are its own, not ours; "mac" is the name of a key that no page shows (T-0425, lead's ruling at the merge).
const own = (text) => text.replaceAll(hostname(), '<host>').replace(/"mount":"[^"]*"/g, '"mount":"<disk>"').replace('"mac":{"flow"', '"<other>":{"flow"');
const found = (raw) => ((text) => WORDS.filter((re) => re.test(text)).map(String))(own(raw));
const desk = async (t) => { const d = await startConnectorDesk({ people: ['owner'], withPublic: false, fakes: false, config: { ...SMALL, users: SMALL.users, emails: undefined, maxBuilding: 8 } }); t.after(() => d.stop()); return d; };

test('PRT-T2 §1: every GET route answers with none of the words', async (t) => {
  const d = await desk(t); const gets = [...new Set(ROUTES.filter((r) => r.method === 'GET' && r.doors !== 'public').map((r) => r.path))]; const bad = [];
  for (const p of gets) { const r = await d.get(p, { who: 'owner' }); const w = found(r.text); if (w.length) bad.push(`${p}: ${w.join(' ')}`); }
  assert.deepEqual(bad, [], `words of ours in the answers:\n${bad.join('\n')}`); assert.ok(gets.length > 40, `${gets.length} routes were asked`);
  const lines = d.out().split('\n').filter((l) => found(l).length); assert.deepEqual(lines, [], 'the start lines hold a word of ours');
});

test('PRT-T2 §2: every served page file holds none of the words', async (t) => {
  const d = await desk(t); const bad = []; let served = 0;
  for (const f of readdirSync(join(ROOT, 'public')).filter((n) => /\.(js|css|html|svg|txt)$/.test(n))) { const r = await d.get(`/${f}`, { who: 'owner' }); if (r.status !== 200) continue; served++; if (ALLOWED_FILES.has(f)) continue; const w = found(r.text); if (w.length) bad.push(`${f}: ${w.join(' ')}`); }
  assert.ok(served > 30, `${served} page files are served`); assert.deepEqual(bad, [], `words of ours in page files:\n${bad.join('\n')}`);
  const login = await d.get('/login', { who: null }); assert.deepEqual(found(login.text), []);
});

test('PRT-T2 §3: no Deploy tab and no Trial usage tab on a clean desk', async (t) => {
  const d = await desk(t); const pipe = await d.get('/api/pipeline', { who: 'owner' }); assert.equal(pipe.status, 200); assert.deepEqual(pipe.json, { off: true }, 'no graph file named: the Deploy tab has nothing to show');
  const use = await d.get('/api/usage', { who: 'owner' }); assert.equal(use.status, 200); assert.equal(use.json?.off, true, `usage: ${use.text.slice(0, 120)}`);
  const html = readFileSync(join(ROOT, 'public/index.html'), 'utf8'); const tag = (id) => new RegExp(`<[a-z]+[^>]*id="${id}"[^>]*>`).exec(html)?.[0] ?? '';
  for (const id of ['usageTab', 'depTab']) assert.match(tag(id), /\bhidden\b/, `#${id} starts hidden`);
});

test('PRT-T2 §4: the sign-in page carries the title of the config', async (t) => {
  const d = await startConnectorDesk({ people: ['owner'], withPublic: false, fakes: false, signIn: true, config: { ...SMALL, title: 'Scratch Desk' } }); t.after(() => d.stop());
  const r = await d.get('/login', { who: null }); assert.equal(r.status, 200); assert.match(r.text, /Scratch Desk/); assert.ok(!/Maple/.test(r.text)); assert.ok(!/\{\{(title|tagline)\}\}/.test(r.text), 'the placeholder is replaced');
  const esc = await startConnectorDesk({ people: ['owner'], withPublic: false, fakes: false, signIn: true, config: { ...SMALL, title: '<b>x</b> & "y"' } }); t.after(() => esc.stop());
  const e = await esc.get('/login', { who: null }); assert.ok(!e.text.includes('<b>x</b>') && e.text.includes('&lt;b&gt;x&lt;/b&gt;'), 'the title is escaped');
});

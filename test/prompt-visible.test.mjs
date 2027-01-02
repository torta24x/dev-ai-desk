// DDN-T23 DDN-T24 DDN-T25 DDN-T26 [sev:high] Dev Desk T-0105: every agent's prompt reaches the board whole and shows on its node.
// Owner words (2026-12-06, verbatim): "prompts in dev desk nodes are not visibale , if they are ther but not visible then make
// them suraface to UI else identify the gap and fix this"
// DDN-T23 snapshot() (src/mac-reporter.mjs): the Mac sends the whole prompt, masked, home folders as ~, IDE blocks gone, cut at PROMPT_MAX; title and ask stay 100; a size guard drops the oldest ended prompts first; --days and --max-bytes.
// DDN-T24 readInbox + collect + getAgent + flowRoute: the board stores a remote prompt whole, masks it again, cuts it, keeps an old ask-only snapshot working, never shrinks a stored prompt, never links a ticket from it (not even over the ticket a row earns by name); list rows carry no prompt, the agent page carries it with promptCut.
// DDN-T25 parse (src/collector.mjs): a skill or workflow helper whose prompt is an isMeta record gets that prompt; reminders and a lead's isMeta records are never the prompt.
// DDN-T26 buildFlow + layoutFlow/drawFlow + the Activity card: agent nodes carry ask and promptChars (never the prompt), the card shows a PROMPT pill and a hover line, a click on the pill opens the panel at once, the panel leads with the whole prompt and its size.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, readdirSync, readFileSync, mkdtempSync, mkdirSync, writeFileSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { makeDocument } from './fake-dom.mjs';
import { snapshot } from '../src/mac-reporter.mjs';
import * as K from '../src/collector.mjs';
import { flowRoute } from '../src/flowapi.mjs';
import * as F from '../public/flow.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const MAX = 20000; // the contract's PROMPT_MAX; DDN-T23 checks the export says the same
const line = (o) => JSON.stringify(o) + '\n';

// ---------------- DDN-T23: the Mac snapshot carries the whole prompt ----------------
const NOW = Date.parse('2026-12-03T10:00:00Z');
const touchAt = (p, now, ageS) => { const t = new Date(now - ageS * 1000); utimesSync(p, t, t); };
const LEAD = '22222222-aaaa-4bbb-8ccc-000000000002';
const HELP = 'a9000000000000009';
const LINE1 = 'Fix the login page for me@example.com with token=sk-abcdefghijklmnop123 in /Users/me/code/AC_ERP/src/a.ts ' + 'x'.repeat(200);
const LINE2 = 'second line: also read /home/bob/notes.txt and keep the ' + 'y'.repeat(300);
const LINE3 = 'third line ends here END3';
const LEAD_PROMPT = `<ide_opened_file>The user opened the file /Users/me/.ssh/config in the IDE.</ide_opened_file>\n${LINE1}\n${LINE2}\n${LINE3}`;

function macFolder({ now = NOW, extra = [] } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'desk-pv-mac-'));
  const projects = join(root, 'projects'), proj = join(projects, '-Users-me-code-AC-ERP');
  mkdirSync(join(proj, LEAD, 'subagents'), { recursive: true });
  const cwd = '/Users/me/code/AC_ERP';
  const iso = (ageS) => new Date(now - ageS * 1000).toISOString();
  writeFileSync(join(proj, `${LEAD}.jsonl`),
    line({ type: 'user', cwd, timestamp: iso(600), message: { role: 'user', content: LEAD_PROMPT } })
    + line({ type: 'assistant', cwd, timestamp: iso(30), message: { id: 'm1', model: 'claude-opus-5-5', content: [{ type: 'text', text: 'ok' }], usage: { input_tokens: 1, output_tokens: 1 } } })
    + line({ type: 'ai-title', aiTitle: 'Login page fix' }));
  writeFileSync(join(proj, LEAD, 'subagents', `agent-${HELP}.jsonl`),
    line({ type: 'user', cwd, timestamp: iso(500), message: { role: 'user', content: 'Q'.repeat(30000) } })
    + line({ type: 'assistant', cwd, timestamp: iso(10), message: { id: 'h1', model: 'claude-fable-1', content: [{ type: 'text', text: 'Looking' }], usage: { input_tokens: 1, output_tokens: 1 } } }));
  writeFileSync(join(proj, LEAD, 'subagents', `agent-${HELP}.meta.json`), JSON.stringify({ description: 'diff reviewer' }));
  touchAt(join(proj, `${LEAD}.jsonl`), now, 20); touchAt(join(proj, LEAD, 'subagents', `agent-${HELP}.jsonl`), now, 10);
  // extra ended leads: [id, ageS, promptChars]
  for (const [id, ageS, n] of extra) {
    writeFileSync(join(proj, `${id}.jsonl`),
      line({ type: 'user', cwd, timestamp: iso(ageS + 60), message: { role: 'user', content: `ended ${id}\n` + 'e'.repeat(n) } })
      + line({ type: 'assistant', cwd, timestamp: iso(ageS), message: { id: `x${id}`, model: 'claude-sonnet-5-5', content: [{ type: 'text', text: 'Done' }], usage: { input_tokens: 1, output_tokens: 1 } } }));
    touchAt(join(proj, `${id}.jsonl`), now, ageS);
  }
  return { root, projects, proj };
}

test('DDN-T23 the Mac snapshot sends the whole prompt, masked, ~ for home folders, IDE blocks gone, cut at PROMPT_MAX; title and ask stay 100', async () => {
  assert.equal(K.PROMPT_MAX, MAX, 'collector.mjs exports PROMPT_MAX, the one number both sides cut at');
  const s = await snapshot(macFolder().projects, { now: NOW });
  const lead = s.agents.find((a) => a.id === LEAD);
  assert.equal(typeof lead.prompt, 'string', 'the lead carries prompt');
  const lines = lead.prompt.split('\n');
  assert.equal(lines.length, 3, `all three lines kept, the IDE block gone (${lines.length})`);
  assert.ok(lead.prompt.length > 500, `whole prompt, ${lead.prompt.length} chars`);
  assert.ok(lead.prompt.endsWith('END3'), 'the last line arrives');
  assert.doesNotMatch(lead.prompt, /ide_opened_file|\.ssh\/config/, 'the IDE block is removed');
  assert.doesNotMatch(lead.prompt, /me@example\.com|sk-abcdefghijklmnop123/, 'secrets and emails masked');
  assert.match(lead.prompt, /\[email\]/); assert.match(lead.prompt, /\[secret\]/);
  assert.doesNotMatch(lead.prompt, /\/Users\/me|\/home\/bob/, 'no home folder path');
  assert.match(lead.prompt, /~\/code\/AC_ERP\/src\/a\.ts/); assert.match(lead.prompt, /~\/notes\.txt/);
  assert.ok(lead.title.length <= 100 && lead.ask.length <= 100, 'title and ask still 100 at most');
  assert.doesNotMatch(lead.ask, /second line/);
  const h = s.agents.find((a) => a.id === HELP);
  assert.equal(h.prompt.length, MAX, `a 30000-char prompt is cut to ${MAX}`);
  const body = JSON.stringify(s);
  assert.doesNotMatch(body, /\/Users\/me|\/home\/bob|sk-abcdefghijklmnop123|me@example\.com|\.ssh/, 'nothing raw in the whole snapshot');
});

test('DDN-T23 size guard: over maxBytes the oldest ended agents lose prompt (keep ask) first; active ones keep theirs', async () => {
  const E1 = '55555555-aaaa-4bbb-8ccc-000000000001', E2 = '55555555-aaaa-4bbb-8ccc-000000000002', E3 = '55555555-aaaa-4bbb-8ccc-000000000003';
  const f = macFolder({ extra: [[E1, 7200, 5000], [E2, 5400, 5000], [E3, 3600, 5000]] });
  const full = await snapshot(f.projects, { now: NOW, maxBytes: 1e9 });
  for (const id of [E1, E2, E3]) assert.ok(full.agents.find((a) => a.id === id).prompt?.length > 5000, `${id} carries its prompt under a big limit`);
  const size = Buffer.byteLength(JSON.stringify(full));
  const s = await snapshot(f.projects, { now: NOW, maxBytes: size - 2000 });
  const by = (id) => s.agents.find((a) => a.id === id);
  assert.ok(Buffer.byteLength(JSON.stringify(s)) <= size - 2000, 'the snapshot fits');
  assert.equal(by(E1).prompt ?? null, null, 'the oldest ended agent lost its prompt');
  assert.match(by(E1).ask, /^ended /, 'and kept its ask');
  assert.ok(by(E2).prompt?.length > 5000 && by(E3).prompt?.length > 5000, 'newer ended agents keep theirs: only as many as needed are dropped');
  assert.ok(by(LEAD).prompt?.length > 500 && by(HELP).prompt?.length === MAX, 'active agents keep theirs');
  const tight = await snapshot(f.projects, { now: NOW, maxBytes: 1000 });
  for (const id of [E1, E2, E3]) assert.equal(tight.agents.find((a) => a.id === id).prompt ?? null, null, `${id}: every ended prompt goes before an active one`);
  assert.ok(tight.agents.find((a) => a.id === LEAD).prompt?.length > 500, 'an active prompt is never dropped');
});

test('DDN-T23 command line: --days widens the window for a backfill, --max-bytes reaches the size guard', () => {
  const real = Date.now(); const OLD = '66666666-aaaa-4bbb-8ccc-000000000001';
  const f = macFolder({ now: real, extra: [[OLD, 10 * 86400, 3000]] });
  const run = (...args) => {
    const r = spawnSync(process.execPath, ['--no-warnings', join(ROOT, 'src', 'mac-reporter.mjs'), '--print', '--projects', f.projects, '--tasks', join(f.root, 'none'), ...args], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout);
  };
  assert.equal(run().agents.some((a) => a.id === OLD), false, 'default: the last day only');
  const wide = run('--days', '30');
  assert.ok(wide.agents.find((a) => a.id === OLD)?.prompt?.length > 3000, '--days 30 brings a 10-day-old transcript with its prompt');
  const small = run('--days', '30', '--max-bytes', '2000');
  assert.equal(small.agents.find((a) => a.id === OLD).prompt ?? null, null, '--max-bytes drops the ended prompt');
});

// ---------------- DDN-T24: the board stores the remote prompt whole ----------------
const NOW2 = Date.parse('2026-12-06T12:00:00Z');
const ML = 'mlead0001', MH = 'mhelp0002', MO = 'mold00003';
const REMOTE_PROMPT = 'Build the prompt view please\nT-0042 is only mentioned here, it is not my ticket\nkey sk-abcdefghijklmnop123 and bob@example.com in /Users/me/code/x.ts\n' + 'p'.repeat(400);
const remote = (over = {}) => ({ machine: 'mac', at: NOW2, agents: [
  { id: ML, session: ML, parent: null, kind: 'lead', project: 'AC_ERP', model: 'claude-opus-5-5', title: 'mac lead title', ask: 'Build the prompt view please', prompt: REMOTE_PROMPT, state: 'active', started: NOW2 - 60e3, last: NOW2 - 5e3, machine: 'mac', ...over[ML] },
  { id: MH, session: ML, parent: ML, kind: 'helper', project: 'AC_ERP', model: 'claude-fable-1', title: 'long one', ask: 'L'.repeat(100), prompt: 'L'.repeat(30000), state: 'active', started: NOW2 - 50e3, last: NOW2 - 4e3, machine: 'mac' },
  { id: MO, session: MO, parent: null, kind: 'lead', project: 'AC_ERP', model: 'claude-sonnet-5-5', title: 'old reporter', ask: 'only the ask line from an old reporter', state: 'active', started: NOW2 - 40e3, last: NOW2 - 3e3, machine: 'mac' },
] });
// Δ 2026-12-07 (T-0105 r3): the board's tickets are a parameter so a test can give a row a ticket it earns by name.
function inboxBoard(boardTickets = [{ key: 'T-0042' }]) {
  const root = mkdtempSync(join(tmpdir(), 'desk-pv-inbox-'));
  const projects = join(root, 'projects'); mkdirSync(projects);
  const inbox = join(root, 'inbox'); mkdirSync(inbox);
  const db = new DatabaseSync(':memory:');
  const put = (snap) => { writeFileSync(join(inbox, 'mac.json'), JSON.stringify(snap)); touchAt(join(inbox, 'mac.json'), NOW2, 20); };
  const run = () => K.collect({ db, claudeProjectsDir: projects, procRoot: join(root, 'proc'), now: NOW2, config: {}, runGit: async () => null, inboxDir: inbox, boardTickets });
  return { db, put, run };
}

test('DDN-T24 the board stores a remote prompt whole, masks it again (secrets, emails, home folders), cuts it at PROMPT_MAX', async () => {
  const b = inboxBoard(); b.put(remote()); await b.run();
  const p = K.getAgent(b.db, `mac-${ML}`).prompt;
  assert.ok(p.length > 100, `stored whole, ${p.length} chars`);
  assert.equal(p.split('\n').length, 4, 'every line kept');
  assert.match(p, /T-0042 is only mentioned here/);
  assert.doesNotMatch(p, /sk-abcdefghijklmnop123|bob@example\.com/, 'a raw secret put straight into the inbox is masked on this side');
  assert.doesNotMatch(p, /\/Users\/me/, 'a raw home folder in the inbox is stored as ~');
  assert.match(p, /~\/code\/x\.ts/);
  assert.equal(K.getAgent(b.db, `mac-${MH}`).prompt.length, MAX, 'over PROMPT_MAX is cut');
  assert.equal(K.getAgent(b.db, `mac-${MO}`).prompt, 'only the ask line from an old reporter', 'an old ask-only snapshot still stores its line');
  assert.equal(K.getAgent(b.db, `mac-${ML}`).name, 'mac lead title');
});

test('DDN-T24 an ask-only snapshot after a full one never shrinks the stored prompt; a ticket inside the prompt is not the row ticket', async () => {
  const b = inboxBoard(); b.put(remote()); await b.run();
  const before = K.getAgent(b.db, `mac-${ML}`).prompt;
  assert.equal(K.getAgent(b.db, `mac-${ML}`).ticket ?? null, null, 'T-0042 inside the stored prompt does not link the row');
  const { prompt, ...askOnly } = remote().agents[0];
  b.put({ ...remote(), agents: [askOnly, ...remote().agents.slice(1)] }); await b.run();
  assert.equal(K.getAgent(b.db, `mac-${ML}`).prompt, before, 'the stored prompt stays whole');
  b.put(remote({ [ML]: { prompt: 'a new prompt\nline two' } })); await b.run();
  assert.equal(K.getAgent(b.db, `mac-${ML}`).prompt, 'a new prompt\nline two', 'a row that carries prompt replaces it');
  assert.equal(K.getAgent(b.db, `mac-${ML}`).ticket ?? null, null, 'nor after later runs');
});

// Δ 2026-12-07 (T-0105 r3): kills mutant "T24 ticket from prompt" (collector line 319 reading the prompt beats the by-name fallback).
test('DDN-T24 a Mac agent named as a ticket\'s agent keeps that ticket; a key its prompt mentions never replaces it', async () => {
  const b = inboxBoard([{ key: 'T-0042' }, { key: 'T-0077', agent: 'mac lead title' }]); b.put(remote()); await b.run();
  assert.equal(K.getAgent(b.db, `mac-${ML}`).ticket, 'T-0077', 'by name only: T-0042 sits in its prompt and is not its ticket');
});

test('DDN-T24 the API: list rows carry no prompt; the agent page carries it with promptCut', async () => {
  const b = inboxBoard(); b.put(remote()); await b.run();
  const flow = { db: b.db, config: {}, now: () => NOW2 };
  const rows = flowRoute(flow, '/api/flow/agents', new URLSearchParams('state=all'));
  assert.ok(rows.length >= 3);
  for (const r of rows) assert.equal('prompt' in r, false, `${r.id}: no prompt in a list row`);
  const one = flowRoute(flow, `/api/flow/agents/mac-${ML}`, new URLSearchParams());
  assert.equal(one.prompt.split('\n').length, 4); assert.equal(one.promptCut ?? false, false, 'a short prompt is not cut (promptCut false or absent)');
  const cut = flowRoute(flow, `/api/flow/agents/mac-${MH}`, new URLSearchParams());
  assert.equal(cut.prompt.length, MAX); assert.equal(cut.promptCut, true, 'a prompt at the cap says so');
});

// ---------------- DDN-T25: skill and workflow helpers keep their prompt ----------------
const FIX = join(HERE, 'fixtures', 'prompt-visible', 'projects');
const SESSION = 'aaaaaaaa-1111-4222-8333-000000000001';
const NOW3 = Date.parse('2026-12-06T12:00:00Z');
function fixtureCopy() {
  const root = mkdtempSync(join(tmpdir(), 'desk-pv-fix-'));
  const projects = join(root, 'projects'); cpSync(FIX, projects, { recursive: true });
  for (const f of readdirSync(projects, { recursive: true })) if (String(f).endsWith('.jsonl')) touchAt(join(projects, String(f)), NOW3, 600);
  return { root, projects };
}

test('DDN-T25 a skill helper whose prompt is an isMeta record gets it; its later reminder does not replace it', async () => {
  const { agents } = await K.parse(fixtureCopy().projects, NOW3);
  const by = (id) => agents.find((a) => a.id === id);
  assert.equal(by('askill00000000001').prompt, 'Review target: ~/code/my-ops/worktrees/x a1..b2\n\n## Turn 1 - read\nOne tool call: read the unified diff.');
  assert.equal(by('aflow000000000002').prompt, 'Workflow task: build the thing\nstep two of the task', 'a reminder first is skipped, the task text after it is the prompt');
  assert.equal(by('aonly000000000003').prompt, null, 'a reminder alone is never a prompt');
});

test('DDN-T25 a lead keeps skipping its isMeta records; a normal helper is unchanged', async () => {
  const { agents } = await K.parse(fixtureCopy().projects, NOW3);
  const by = (id) => agents.find((a) => a.id === id);
  assert.equal(by(SESSION).prompt, 'Lead real ask line one\nline two of the lead ask', 'the caveat (isMeta, not a helper record) is not the lead prompt');
  assert.equal(by('anorm000000000004').prompt, '\n\n   \n' + 'Z'.repeat(300) + '\nsecond line of the normal helper', 'a late isMeta text never replaces a known prompt');
});

// ---------------- DDN-T26: nodes, cards and the panel ----------------
test('DDN-T26 buildFlow: agent nodes carry ask (first non-blank line, 160 max) and promptChars, never the prompt', async () => {
  const db = new DatabaseSync(':memory:'); const f = fixtureCopy();
  await K.collect({ db, claudeProjectsDir: f.projects, procRoot: join(f.root, 'proc'), now: NOW3, config: {}, runGit: async () => null });
  const flow = flowRoute({ db, config: {}, now: () => NOW3 }, '/api/flow', new URLSearchParams('window=2h'));
  const node = (id) => flow.nodes.find((n) => n.id === id);
  for (const n of flow.nodes) assert.equal('prompt' in n, false, `${n.id}: no full prompt in the graph payload`);
  assert.equal(node(SESSION).ask, 'Lead real ask line one');
  assert.equal(node(SESSION).promptChars, 'Lead real ask line one\nline two of the lead ask'.length);
  assert.equal(node('anorm000000000004').ask, 'Z'.repeat(160), 'first non-blank line, cut to 160');
  assert.equal(node('anorm000000000004').promptChars, ('\n\n   \n' + 'Z'.repeat(300) + '\nsecond line of the normal helper').length);
  assert.match(node('askill00000000001').ask, /^Review target:/);
  assert.equal(node('aonly000000000003').promptChars ?? 0, 0, 'no prompt: 0 or absent (DDN-T12 keeps no-prompt nodes as on main)');
});

const card = (id, extra = {}) => ({ id, kind: 'helper', ticket: 'T-0105', agentId: id, colour: 'green', model: 'claude-opus-5-5', state: 'active', blocked: false,
  label: 'a long helper title that will need cutting to fit beside the pill on the card', doing: 'Edit public/flow.js', ...extra });
const translate = (el) => { const m = /translate\(\s*([-\d.]+)[ ,]+([-\d.]+)\s*\)/.exec(el?.getAttribute?.('transform') ?? ''); return m ? [Number(m[1]), Number(m[2])] : [0, 0]; };
function drawn(nodes) {
  const doc = makeDocument(); const svg = doc.createElementNS(F.SVG, 'svg');
  const L = F.layoutFlow({ nodes, edges: [] }); F.drawFlow(svg, L, { document: doc });
  const g = (id) => svg.querySelectorAll('[data-node]').find((x) => x.dataset.node === id);
  return { doc, svg, L, g };
}

test('DDN-T26 the card: a PROMPT pill inside the card, clear of the title, and a hover line with the ask; no prompt or an old payload draws as before', () => {
  const ASK = 'Build the prompt pill for T-0105';
  const { L, g } = drawn([card('P', { ask: ASK, promptChars: 1234 }), card('N', { ask: null, promptChars: 0 }), card('O'),
    card('R', { ask: ASK, promptChars: 99, loop: { role: 'final', round: 1 }, reviews: ['a one', 'b two'] })]);
  for (const n of L.nodes) assert.ok(n.w >= 256 && n.h >= 76, `${n.id}: card still 256 x 76 at least`);
  const n = L.nodes.find((x) => x.id === 'P');
  const pills = g('P').querySelectorAll('[data-prompt]');
  assert.equal(pills.length, 1, 'one pill');
  const pill = pills[0];
  assert.ok(pill.classList.contains('fpmark'));
  assert.match(pill.textContent, /\bPROMPT\b/);
  const rect = pill.tagName === 'rect' ? pill : pill.querySelector('rect');
  assert.ok(rect, 'the pill has a box');
  const [tx, ty] = translate(pill); const num = (k) => Number(rect.getAttribute(k));
  const px = tx + num('x'), py = ty + num('y');
  assert.ok(px >= 0 && px + num('width') <= n.w && py >= 0 && py + num('height') <= n.h, `pill ${px},${py} ${num('width')}x${num('height')} inside ${n.w}x${n.h}`);
  assert.ok(px > n.w / 2 && py < n.h / 2, 'top right corner');
  const title = g('P').querySelector('.ft1');
  assert.ok(14 + title.textContent.length * 9 <= px, `title (${title.textContent.length} chars) ends before the pill at ${px}`);
  const hover = g('P').querySelectorAll('title');
  assert.equal(hover.length, 1, 'one hover title');
  assert.match(hover[0].textContent, new RegExp(`Prompt: ${ASK}`));
  assert.match(hover[0].textContent, /Edit public\/flow\.js/, 'the hover keeps the doing line');
  for (const id of ['N', 'O']) {
    assert.equal(g(id).querySelectorAll('[data-prompt]').length, 0, `${id}: no pill`);
    assert.equal(g(id).querySelectorAll('title').length, 0, `${id}: no hover title, as before`);
  }
  assert.equal(g('O').querySelector('.ft1').textContent, g('N').querySelector('.ft1').textContent, 'an old payload draws the title as before');
  const rh = g('R').querySelectorAll('title');
  assert.equal(rh.length, 1, 'the final card keeps one title element');
  assert.match(rh[0].textContent, new RegExp(`Prompt: ${ASK}`), 'with the prompt line appended');
});

test('DDN-T26 a redraw that learns of a prompt adds the pill (promptChars and ask are in the redraw signature)', () => {
  const doc = makeDocument(); const svg = doc.createElementNS(F.SVG, 'svg');
  F.drawFlow(svg, F.layoutFlow({ nodes: [card('P', { ask: 'first', promptChars: 0 })], edges: [] }), { document: doc });
  const g = () => svg.querySelectorAll('[data-node]')[0];
  assert.equal(g().querySelectorAll('[data-prompt]').length, 0);
  F.drawFlow(svg, F.layoutFlow({ nodes: [card('P', { ask: 'first', promptChars: 40 })], edges: [] }), { document: doc });
  assert.equal(g().querySelectorAll('[data-prompt]').length, 1, 'promptChars change redraws');
  F.drawFlow(svg, F.layoutFlow({ nodes: [card('P', { ask: 'second ask', promptChars: 40 })], edges: [] }), { document: doc });
  assert.match(g().querySelector('title').textContent, /Prompt: second ask/, 'an ask change redraws');
});

test('DDN-T26 flow.css: the prompt box in the panel is taller than the result box', () => {
  const css = readFileSync(join(ROOT, 'public', 'flow.css'), 'utf8');
  assert.match(css, /max-height:\s*min\(\s*60vh\s*,\s*640px\s*\)/);
  assert.match(css, /\.fpmark/, 'the pill has its style');
});

// The Activity card, mounted as test/cards.test.mjs does.
const doc = makeDocument();
globalThis.document = doc;
const { wireCards } = await import('../public/cards.js');
const { openChain } = await import('./helpers/grid.mjs'); // T-0447: All chains is a grid; the pill is on a card of the one-chain graph
const PROMPT = 'You are the builder.\n' + 'w'.repeat(1200) + '\nlast line';
const AGENTS = [
  { id: 'L1', session: 's1', kind: 'lead', name: 'manager', model: 'claude-opus-5-5', colour: 'green', state: 'active', doing: 'Bash desk', started: NOW3 - 3600e3, last: NOW3 - 5e3, ticket: 'T-0105' },
  { id: 'H1', session: 's1', parent: 'L1', kind: 'helper', name: 'builder', model: 'claude-opus-5-5', colour: 'green', state: 'active', doing: 'Edit x', started: NOW3 - 600e3, last: NOW3 - 2e3, ticket: 'T-0105' },
  { id: 'H2', session: 's1', parent: 'L1', kind: 'helper', name: 'cut one', model: 'claude-fable-1', colour: 'orange', state: 'active', doing: 'Read y', started: NOW3 - 500e3, last: NOW3 - 2e3, ticket: 'T-0105' },
  { id: 'H3', session: 's1', parent: 'L1', kind: 'helper', name: 'no prompt', model: 'claude-sonnet-5-5', colour: 'blue', state: 'active', doing: 'Read z', started: NOW3 - 400e3, last: NOW3 - 2e3, ticket: 'T-0105' },
];
const FULL = {
  L1: { ...AGENTS[0], prompt: 'lead prompt', promptCut: false },
  H1: { ...AGENTS[1], prompt: PROMPT, promptCut: false, files: [], tokens: {} },
  H2: { ...AGENTS[2], prompt: 'c'.repeat(MAX), promptCut: true, files: [], tokens: {} },
  H3: { ...AGENTS[3], prompt: null, files: [], tokens: {} },
};
const FLOW = { nodes: [{ id: 'ask:T-0105', kind: 'ask', label: 'prompts', ticket: 'T-0105' }, { id: 'ticket:T-0105', kind: 'ticket', label: 'T-0105' },
  ...AGENTS.map((a) => ({ id: a.id, kind: a.kind, label: a.name, model: a.model, colour: a.colour, state: a.state, blocked: false, doing: a.doing, agentId: a.id,
    ...(FULL[a.id].prompt ? { ask: FULL[a.id].prompt.split('\n')[0].slice(0, 160), promptChars: FULL[a.id].prompt.length } : { promptChars: 0 }) })),
  { id: 'next:T-0105', kind: 'next', label: 'running' }],
edges: [['ask:T-0105', 'ticket:T-0105'], ['ticket:T-0105', 'L1'], ['L1', 'H1'], ['L1', 'H2'], ['L1', 'H3'], ['H1', 'next:T-0105'], ['H2', 'next:T-0105'], ['H3', 'next:T-0105']].map(([from, to]) => ({ from, to })),
summary: { active: 4, chains: 1, blocked: 0, tokens: 0, models: [], needYou: 0 } };
function setup() {
  const root = doc.createElement('div'); doc.body.append(root);
  const filters = doc.createElement('section'); filters.className = 'filters'; const main = doc.createElement('main'); doc.body.append(filters, main);
  const api = async (path) => {
    if (path === '/api/flow' || path.startsWith('/api/flow?')) return FLOW;
    const one = /^\/api\/flow\/agents\/(.+)$/.exec(path); if (one) return FULL[decodeURIComponent(one[1])] ?? null;
    if (path.startsWith('/api/flow/agents')) return AGENTS; if (path.startsWith('/api/flow/tasks')) return [];
    if (path === '/api/flow/usage') return { byModel: {}, bySource: {}, total: 0, cacheRead: 0, agents: 0, sessions: 0 };
    throw new Error('no ' + path);
  };
  const board = { config: () => ({ dual: { focused: 0.2 } }), tickets: () => [], cols: [['inbox', 'Inbox']], viewer: () => 'owner', busy: () => false, parts: [filters, main], render: () => {} };
  const cards = wireCards({ document: doc, root, board, api, storage: null, now: () => NOW3, schedule: () => () => {} });
  const cardEl = [...root.children].find((c) => c.dataset.card === 'activity');
  const find = (sel) => cardEl.querySelectorAll(sel);
  const node = (id) => find('[data-node]').find((n) => n.dataset.node === id);
  const panels = () => cardEl.querySelectorAll('.apanel');
  const close = async () => { await doc.fire(doc.body, 'keydown', { key: 'Escape' }); await settle(); };
  return { cards, find, node, panels, close, el: cardEl, doc, done: () => { cards.destroy(); root.remove(); filters.remove(); main.remove(); } };
}
const settle = (ms = 10) => new Promise((r) => setTimeout(r, ms));

test('DDN-T26 a click on the PROMPT pill opens the panel at once; a click elsewhere on the card still waits for the double click window', async () => {
  const p = setup(); await p.cards.dual.focus('activity'); await settle();
  await openChain(p, 'ask:T-0105'); // T-0447
  const pill = p.node('H1').querySelectorAll('[data-prompt]')[0];
  assert.ok(pill, 'the live card shows the pill');
  await doc.fire(pill, 'click', { detail: 1 }); await settle(20);
  assert.equal(p.panels().length, 1, 'the panel is open without the 240 ms wait');
  assert.equal(p.panels()[0].querySelectorAll('pre')[0].textContent, PROMPT);
  await p.close(); assert.equal(p.panels().length, 0);
  const body = p.node('H1').querySelector('.ft2');
  await doc.fire(body, 'click', { detail: 1 }); await settle(20);
  assert.equal(p.panels().length, 0, 'a click elsewhere waits, as before');
  await settle(300);
  assert.equal(p.panels().length, 1, 'then opens the panel');
  await p.close();
  p.done();
});

test('DDN-T26 the panel leads with the whole prompt and its size; the cut line only at the cap; the no-prompt wording', async () => {
  const p = setup(); await p.cards.dual.focus('activity'); await settle();
  await openChain(p, 'ask:T-0105'); // T-0447
  const open = async (id) => { await doc.fire(p.node(id).querySelectorAll('[data-prompt]')[0] ?? p.node(id), 'click', { detail: 1 }); await settle(300); return p.panels()[0]; };
  const first = (panel) => panel.querySelector('.pbody').querySelectorAll('.asec')[0];
  let panel = await open('H1');
  const sec = first(panel);
  assert.match(sec.querySelector('.plabel').textContent, /^Prompt it was given \((1,?\d{3}) characters\)$/);
  assert.match(sec.querySelector('.plabel').textContent, new RegExp(`${String(PROMPT.length).replace(/^(\d)/, '$1,?')} characters`), `size ${PROMPT.length}`);
  assert.equal(sec.querySelector('pre').textContent, PROMPT, 'the whole prompt');
  assert.ok(sec.querySelector('pre').classList.contains('fprompt'));
  assert.ok(sec.querySelectorAll('button').some((b) => b.textContent === 'Copy'), 'Copy stays');
  assert.doesNotMatch(panel.textContent, /Cut at 20,000 characters\./, 'no cut line under the cap');
  await p.close();
  panel = await open('H2');
  assert.match(first(panel).textContent, /Cut at 20,000 characters\./, 'the cut line at the cap');
  await p.close();
  panel = await open('H3');
  assert.match(first(panel).querySelector('.plabel').textContent, /^Prompt it was given/);
  assert.match(first(panel).textContent, /No prompt found in this agent's transcript\./);
  assert.doesNotMatch(panel.textContent, /Not kept for this task\./);
  await p.close();
  p.done();
});

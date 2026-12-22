// BMV-T16 [sev:high] Dev Desk T-0214: the card says it is running, and in red why it did not move.
// Owner words (2026-12-22, verbatim): "major ambigity , there are 18 agnt running in activity but in barod there is only 1 task in review , are we failing to add task while wortking /retro"
// BMV-T16 s1 the running chip and class. s2 the red line, only with a running agent; after a merge always; grey for a hold.
// BMV-T16 s3 the figure on the Board and on Activity, from the server's words. s4 the reason is text, never markup.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { rig, serve, PROOF } from './fixtures/bmv/desk.mjs';
import { makeDocument } from './fake-dom.mjs';
import { createDeskServer } from '../src/server.mjs';

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '..', 'public'); const SCRIPT = /<script>([\s\S]*?)<\/script>/.exec(readFileSync(join(PUBLIC, 'index.html'), 'utf8'))[1]; const markup = [];
function node(tag) { // as the other board page tests draw it: a plain tree; a write of markup is noted
  const own = { tag, value: '', options: [], open: false, textContent: '', kids: [], dataset: {}, style: {}, className: '', replaceChildren(...k) { own.kids.splice(0, own.kids.length, ...k); if (tag === 'select') { own.options = k; own.value = k[0]?.value ?? ''; } }, append(...k) { own.kids.push(...k); } }; own.children = own.kids;
  return new Proxy(own, { get: (t, k) => (k in t ? t[k] : k === 'insertAdjacentHTML' ? (...a) => markup.push(a) : () => {}), set: (t, k, v) => { if (k === 'innerHTML' || k === 'outerHTML') markup.push(v); t[k] = v; return true; } });
}
async function page(t, g) {
  const base = await serve(t, createDeskServer(g.store, { flow: { db: g.db, config: g.cfg, status: () => ({}) } })); const byId = new Map();
  const ctx = { location: { href: '/' }, console, setInterval: () => 0, setTimeout, clearTimeout, localStorage: { getItem: () => null, setItem: () => {} }, fetch: (p, o = {}) => fetch(base + p, o), document: { createElement: (tag) => node(tag), body: node('body'), addEventListener: () => {}, getElementById: (id) => byId.get(id) ?? byId.set(id, node(id === 'me' ? 'select' : 'div')).get(id) } }; vm.createContext(ctx);
  for (const f of ['filters.js', 'overlay.js', 'panel.js', 'condget.js']) vm.runInContext(readFileSync(join(PUBLIC, f), 'utf8'), ctx); vm.runInContext(SCRIPT, ctx); for (let i = 0; !byId.get('count')?.textContent; i++) { if (i === 200) throw new Error('no board'); await new Promise((r) => setTimeout(r, 20)); }
  const p = { base, byId, card: (key) => { const c = walk(byId.get('board'), (n) => cls(n, 'card')).find((x) => textOf(x).includes(key)); assert.ok(c, `a card for ${key}`); return c; }, red: (key) => walk(p.card(key), (n) => cls(n, 'cauto')) }; return p;
}
const walk = (n, pred, out = []) => { if (n && typeof n === 'object') { if (pred(n)) out.push(n); for (const k of n.kids ?? []) walk(k, pred, out); } return out; }; const textOf = (n) => (typeof n !== 'object' ? String(n) : (n.textContent || '') + (n.kids ?? []).map(textOf).join('')); const cls = (n, c) => String(n.className ?? '').split(/\s+/).includes(c);

test('BMV-T16 s1 s2 chips and red lines on the cards', async (t) => {
  const g = await rig(t, { merged: [], auto: { since: '2020-01-01T00:00:00Z' } }); const moved = g.ticket(); const noPrompt = g.ticket({ prompt: null }); const plain = g.ticket({ prompt: null }); const quiet = g.ticket({ prompt: null }); const held = g.ticket(); const review = g.at('building');
  g.agent(`build ${moved}`, { branch: 'work/a' }); g.agent(`test ${moved}`); g.agent(`build ${noPrompt}`, { branch: 'work/b' }); const q = g.agent(`build ${quiet}`, { branch: 'work/c' }); g.agent(`build ${held}`, { branch: 'work/d' }); g.merged.push(g.pr(g.get(review).branch)); g.round(); g.store.move(held, 'ready', 'pat'); g.round(); g.setAgent(q, 'ended'); g.round(); assert.ok(g.mark(quiet), 'the mark is still stored');
  const p = await page(t, g); const run = (k) => walk(p.card(k), (n) => cls(n, 'crun')).map((n) => n.textContent); assert.ok(cls(p.card(moved), 'running')); assert.deepEqual(run(moved), ['running 2']); assert.deepEqual(p.red(moved), []);
  assert.equal(p.red(noPrompt).length, 1); const red = p.red(noPrompt)[0]; assert.equal(red.textContent, 'Needs a prompt'); assert.match(red.title, /^Needs a prompt, since \d\d:\d\d$/); assert.ok(!cls(red, 'hold')); assert.ok(!/undefined|Invalid/.test(red.title));
  for (const k of [plain, quiet]) { assert.deepEqual(p.red(k), []); assert.ok(!cls(p.card(k), 'running')); assert.deepEqual(run(k), []); }
  assert.equal(p.red(held)[0].textContent, 'Moved back by pat'); assert.ok(cls(p.red(held)[0], 'hold')); assert.equal(p.red(review)[0].textContent, 'Proof not recorded'); assert.ok(!cls(p.card(review), 'running')); assert.equal(PROOF.checks.length > 0, true);
});
test('BMV-T16 s3 the Board shows the figure; running cards are as many as its tickets, Done included', async (t) => {
  const g = await rig(t); const a = g.ticket(); const d = g.at('done'); g.agent(`plan ${a}`); g.agent(`run ${d}`); g.agent('loose'); const p = await page(t, g); assert.equal(textOf(p.byId.get('figure')), '3 agents on 2 tickets, 1 with no ticket'); assert.equal(walk(p.byId.get('board'), (n) => cls(n, 'running')).length, 2);
});
test('BMV-T16 s3 Activity shows the same words, also with a repo picked', async () => {
  const { createActivity } = await import('../public/activity.js'); const text = '7 agents on 3 tickets, 2 with no ticket'; const asked = []; const FLOW = { nodes: [], edges: [], repos: [{ name: 'beta', agents: 1, tickets: 1 }, { name: 'alpha', agents: 1, tickets: 1 }], summary: { active: 7, figure: { agents: 7, tickets: 3, none: 2, byTicket: {}, text }, chains: 0, blocked: 0, needYou: 0, ids: { active: [], blocked: [], models: {}, chains: [], needYou: [] }, counts: { all: 7, active: 7, ended: 0 } }, windows: [{ key: '2h', label: '2 hours' }], window: '2h', newest: null };
  const doc = makeDocument(); const el = doc.createElement('div'); doc.body.append(el); const a = createActivity({ document: doc, api: async (p) => { asked.push(p); return p === '/api/flow' || p.startsWith('/api/flow?') ? FLOW : p === '/api/flow/usage' ? null : []; }, now: () => 0, schedule: () => () => {}, overlay: null }); await a.render(el);
  const shown = () => el.querySelectorAll('.figure').map((n) => n.textContent); assert.deepEqual(shown(), [text]); const chip = el.querySelectorAll('button').find((b) => /^beta/.test(b.textContent)); assert.ok(chip, 'a repo chip'); await chip.click(); await new Promise((r) => setTimeout(r, 20)); assert.deepEqual(shown(), [text]); a.destroy?.();
});
test('BMV-T16 s4 the reason is placed as text', async (t) => {
  const g = await rig(t); const key = g.ticket(); g.agent(`review ${key}`); const evil = '<img src=x onerror=alert(1)>'; g.store.autoNote(key, { code: 'x', reason: evil, to: 'ready' }, 'auto'); markup.length = 0; const p = await page(t, g); assert.equal(p.red(key)[0].textContent, evil); assert.deepEqual(markup, []); assert.deepEqual(p.red(key)[0].kids, []);
});
test('BMV-T16 s2 a mark is drawn only in the status it was refused in', async (t) => {
  const g = await rig(t); const at = {}; for (const [s, to, shown] of [['inbox', 'ready', true], ['ready', 'building', true], ['building', 'building', false], ['building', 'ready', false], ['building', 'waiting_owner', false], ['building', 'review', true], ['ready', 'review', false], ['review', 'review', false], ['review', 'waiting_owner', true], ['waiting_owner', 'waiting_owner', false], ['done', 'waiting_owner', false]]) { const k = s === 'inbox' ? g.ticket() : g.at(s); at[k] = [s, to, shown]; g.agent(`review ${k}`); g.store.autoNote(k, { code: 'x', reason: 'Some reason', to }, 'auto'); }
  const p = await page(t, g); for (const [k, [s, to, shown]] of Object.entries(at)) assert.equal(p.red(k).length, shown ? 1 : 0, `${s}, refused on the way to ${to}`);
});
test('BMV-T16 s5 the Prompt fold names the agent a prompt was copied from, until somebody else writes the prompt', async (t) => {
  const g = await rig(t); const key = g.ticket({ prompt: null }); g.agent(`plan ${key} r1 <b>x</b>`, { state: 'ended', prompt: 'Planned' }); g.agent(`build ${key}`, { branch: 'work/a' }); g.round(); assert.equal(g.get(key).prompt, 'Planned');
  const doc = makeDocument(); const box = { document: doc, confirm: () => false }; for (const f of ['overlay.js', 'panel.js']) vm.runInNewContext(readFileSync(join(PUBLIC, f), 'utf8'), box);
  const from = (k) => { const p = box.DeskPanel.create({ document: doc, api: async () => ({}), moves: {}, isOwner: () => false }); p.open(JSON.parse(JSON.stringify(g.get(k)))); const n = p.el.querySelectorAll('.pfrom'); for (const x of n) assert.equal(x.closest('[data-fold]')?.dataset.fold, 'prompt'); return n.map((x) => x.textContent); };
  assert.deepEqual(from(key), [`Prompt from plan ${key} r1 <b>x</b>`]); assert.deepEqual(from(g.ticket()), [], 'a prompt of its own'); g.store.update(key, { name: 'Another name' }, 'pat'); assert.equal(from(key).length, 1, 'another field'); g.store.update(key, { prompt: 'Rewritten' }, 'manager'); assert.deepEqual(from(key), []);
});

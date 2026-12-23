// CHT-T19 [sev:high] Dev Desk T-0208 clarity round 1: the chat beside a branch starts closed and opens on a press (public/chat.js, public/index.html).
// Owner words (2026-12-22 16:20, verbatim): "the curretn dev desk barch UI is more confusion , use playwrite to agive acces sto a agent haiku withjout any context and tehn ask him to share its understanding and easy of use , then you improvide on it 2 tmes"
// CHT-T19 s1 never chosen: a strip that says "Chat with the session" (clarity 2, was "Chat"), and nothing is asked. s2 a press opens it, a second one closes it; both are kept.
// CHT-T19 s3 what the person chose before wins; without startFolded it opens as before; a blocked storage works. s4 the page asks for it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeDocument } from './fake-dom.mjs';
import { mountChat } from '../public/chat.js';

const KEY = 'desk-chat-folded'; const ROW = { id: '1'.repeat(16), branch: 'work/a', ticket: 'T-0001' }; const settle = () => new Promise((r) => setTimeout(r, 5));
async function rig(stored = {}, opts = { startFolded: true }, storage = null) {
  const document = makeDocument(); const kept = { ...stored }; const timers = []; const calls = []; const win = { localStorage: storage ?? { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; }, removeItem() {} }, setTimeout: (fn, ms) => { const x = { fn, ms, live: true }; timers.push(x); return x; }, clearTimeout: (x) => { if (x) x.live = false; }, navigator: {} };
  const session = { ref: '1'.repeat(16), name: 'session 1', state: 'idle', at: 1, tied: true, picked: false }; const api = async (method, path) => { calls.push(path); if (path.startsWith('/api/chat/rows')) return { session: { ...session, title: 'Made up' }, reset: false, before: '1:0', after: '1:1', more: false, rows: [], sends: [] }; if (path.startsWith('/api/chat/history')) return { count: 0, more: false, items: [] }; return { on: true, send: 'on', proof: { ok: true, claude: '2' }, pollMs: 1500, viewer: { who: 'owner1', owner: true, passcode: true, maxChars: 100 }, row: ROW, mode: 'one', sessions: [session] }; };
  const chat = mountChat({ document, api, board: async () => ({ chat: { on: true, send: true } }), win, visible: () => true, ...opts }); await chat.prime(); const slot = document.createElement('div'); slot.isConnected = true; document.body.append(slot); const answer = chat.side(ROW, slot); await settle();
  const by = (id) => slot.querySelectorAll('[data-testid]').find((x) => x.dataset.testid === id) ?? null; const seen = (id) => { let n = by(id); if (!n) return false; for (; n && n !== document; n = n.parentNode) if (n.hidden) return false; return true; };
  return { answer, kept, calls, slot, by, seen, folded: () => 'folded' in by('chat-panel').dataset, press: async (id) => { await by(id).click(); await settle(); }, tick: async () => { for (const x of timers.filter((q) => q.live)) { x.live = false; x.fn(); } await settle(); } };
}
test('CHT-T19 s1 nobody chose yet: a strip that says "Chat with the session", and the server is asked nothing', async () => {
  const g = await rig(); assert.notEqual(g.answer, false, 'the strip has its slot'); assert.equal(g.folded(), true); assert.equal(g.seen('chat-show'), true); assert.equal(g.by('chat-show').textContent.trim(), 'Chat with the session'); assert.equal(g.by('chat-show').title, "Chat of this branch's session"); assert.equal(g.seen('chat-composer') && !g.folded(), false); for (let i = 0; i < 3; i++) await g.tick(); assert.deepEqual(g.calls, []); assert.deepEqual(g.kept, {}, 'showing it folded is no choice of the person');
});
test('CHT-T19 s2 a press opens it and asks; closing keeps "1", opening keeps "0"', async () => {
  const g = await rig(); await g.press('chat-show'); assert.equal(g.folded(), false); assert.ok(g.calls.length > 0, 'now it asks'); assert.equal(g.kept[KEY], '0'); const again = await rig(g.kept); assert.equal(again.folded(), false, 'the next visit opens it'); assert.ok(again.calls.length > 0); await g.press('chat-hide'); assert.equal(g.folded(), true); assert.equal(g.kept[KEY], '1'); assert.equal((await rig(g.kept)).folded(), true);
});
test('CHT-T19 s3 a stored "0" opens it and "1" folds it, whatever the page starts with', async () => { for (const startFolded of [true, false]) { assert.equal((await rig({ [KEY]: '0' }, { startFolded })).folded(), false, `0, ${startFolded}`); assert.equal((await rig({ [KEY]: '1' }, { startFolded })).folded(), true, `1, ${startFolded}`); } assert.equal((await rig({}, {})).folded(), false, 'a page that says nothing: open, as before'); });
test('CHT-T19 s3 a browser that blocks its storage: it starts folded and a press still works', async () => { const no = () => { throw new Error('blocked'); }; const g = await rig({}, { startFolded: true }, { getItem: no, setItem: no, removeItem: no }); assert.equal(g.folded(), true); await g.press('chat-show'); assert.equal(g.folded(), false); });
test('CHT-T19 s4 the desk page starts the chat folded', () => { const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8'); assert.match(/mountChat\(\{[^\n]*\}\)/.exec(html)?.[0] ?? '', /\bstartFolded: true\b/); });

// The sender with its real store and reader, a made-up pane and a clock the test moves (T-0210, CHT-T4, T6, T8).
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { load, paneSim } from './pane-sim.mjs';
import { ID, lines, said, typed } from './rows.mjs';
export const nap = (ms) => new Promise((r) => setTimeout(r, ms));
export const TMUX = 'tmux 3.0a'; export const PASS = (who) => `pass for ${who} 1234`; let n = 0; export const nonce = () => `made-up-nonce-${String(++n).padStart(6, '0')}`;
export const CONFIG = () => JSON.parse(readFileSync(new URL('../../../config.example.json', import.meta.url), 'utf8')).chat;

export async function sendDesk(t, { chat = {}, proof = {}, on = true, tmux = TMUX, pane = {}, answers = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'cht-send-')); t.after(() => rmSync(dir, { recursive: true, force: true })); mkdirSync(join(dir, 'p')); const file = join(dir, 'desk.sqlite'); const proofFile = join(dir, 'chat-paste-proof.json'); let at = Date.parse('2026-12-20T09:00:00Z'); const now = () => at;
  const setProof = (o) => (o === null ? rmSync(proofFile, { force: true }) : writeFileSync(proofFile, typeof o === 'string' ? o : JSON.stringify({ ok: true, mode: 'claude', tmux: TMUX, claudeVersion: '2.1.329', at: 'x', cases: {}, ...o }))); setProof(proof);
  let flying = 0; const watched = (pane) => { const count = (fn) => async (...a) => { flying++; try { return await fn(...a); } finally { flying--; } }; return { check: pane.check, deliver: count(pane.deliver), stop: count(pane.stop) }; };
  const cur = { d: null }; const settle = async () => { await nap(5); await cur.d.send.tick(); while (flying) await nap(5); }; // one round of the sender, and no delivery is under way (its own timer is set to an hour)
  const S = await load('src/chat-send.mjs'); const P = await load('src/chat-pane.mjs'); const { openChatLog } = await load('src/chat-log.mjs'); const { openChatReader } = await load('src/chat-read.mjs');
  const c = { ...CONFIG(), deliverMs: 3_600_000, ...chat }; const sim = paneSim(t, { sessionId: ID(1), ...pane }); sim.w.file.sessionId = ID(1); const chatFile = join(dir, 'p', `${ID(1)}.jsonl`); writeFileSync(chatFile, lines(typed('older'), said('older answer')));
  const add = (...r) => appendFileSync(chatFile, lines(...r)); if (answers) sim.w.onEnter = (text) => add(typed(text));
  const session = { ref: 'r'.repeat(16), sessionId: ID(1), pid: 4242, pane: '%7', name: 'one', state: 'idle' }; const world = { session, tmux }; const row = { id: '1'.repeat(16), repo: 'alpha', branch: 'work/a', ticket: 'T-0001' }; const open = [];
  const start = async () => { // a desk start: everything new but the files
    const reader = openChatReader({ projectsDir: dir, limits: c, now }); const log = openChatLog({ file, reader, keepDays: c.keepDays, now }); const send = S.openChatSend({ c, owners: ['owner1'], pane: watched(P.openChatPane(sim.options)), reader, log, passcodes: { check: (who, p) => p === PASS(who) }, proofFile, tmuxVersion: async () => { if (world.tmux instanceof Error) throw world.tmux; return world.tmux; }, findSession: () => world.session, now, held: () => world.held ?? null }); await send.ready; const d = { reader, log, send, close: () => { send.close(); try { log.close(); } catch { /* closed */ } } }; open.push(d); return d;
  };
  t.after(() => open.forEach((d) => d.close())); const first = await start(); cur.d = first; if (on) first.log.setSend(true, 'owner1');
  const x = { dir, file, c, sim, row, world, session, add, setProof, start, ID: ID(1), get log() { return cur.d.log; }, get send() { return cur.d.send; }, now, later: (ms) => { at += ms; }, keys: sim.keys, w: sim.w,
    restart: async () => { cur.d.close(); cur.d = await start(); return cur.d; },
    // the sender starts itself after a send: that first round is waited for here
    put: async (o = {}) => { const r = await cur.d.send.submit({ who: 'owner1', session: world.session, row, text: 'open the PR', nonce: nonce(), passcode: PASS(o.who ?? 'owner1'), askPasscode: true, ...o }); return r; },
    settle, refused: async (o) => { try { await x.put(o); } catch (e) { return e.code; } return null; },
    round: async (count = 1) => { for (let i = 0; i < count; i++) await settle(); }, stateOf: (id) => { const r = cur.d.log.sends(ID(1)).find((s) => s.id === id); return r?.state; }, whyOf: (id) => cur.d.log.sends(ID(1)).find((s) => s.id === id)?.why,
    sql: (q, ...a) => { const db = new DatabaseSync(file); try { return db.prepare(q).all(...a).map((r) => ({ ...r })); } finally { db.close(); } } };
  return x;
}

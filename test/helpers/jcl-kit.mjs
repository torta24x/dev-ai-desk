// Helper of JCL-T1 to JCL-T7 (T-0393, Close and Reopen for an answered junior issue). No test in here. Every ticket is made up.
// Owner words (2026-12-29, verbatim): "add a close path for answered junior issues"
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../../src/store.mjs';

export const PAUSE_DIR = join(mkdtempSync(join(tmpdir(), 'jcl-pause-')), 'pause'); mkdirSync(PAUSE_DIR);
let n = 0;
export const pf = (key) => { const stamp = `p${++n}`; writeFileSync(join(PAUSE_DIR, `${key}-${stamp}.md`), '# saved work\n'); return `data/pause/${key}-${stamp}.md`; };
// owner is the owner. lead and pat are people. manager, builder-1 and auto are agents. both is an owner and an agent. zed is no user.
export const CONFIG = (over = {}) => ({ users: ['owner', 'lead', 'pat', 'manager', 'builder-1', 'auto', 'both'], owners: ['owner', 'both'], agents: ['manager', 'builder-1', 'auto', 'both'],
  closers: [], maxBuilding: 8, similarAt: 0.5, models: {}, pauseDir: PAUSE_DIR, ...over });
export const fresh = (over = {}) => openStore(':memory:', CONFIG(over));
export const OPEN_COLUMNS = ['inbox', 'ready', 'building', 'paused', 'review', 'waiting_owner'];
export const refusal = (code, reason) => (e) => { assert.equal(e?.code, code, `code: ${e?.code} ${e?.message}`); assert.equal(e.reason, reason, `reason: ${e.reason}`); return true; };

const dropUndefined = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
// A junior issue: category Junior issue, with its objective and its blocker. fields: more fields; over: more of the ticket.
export const junior = (s, fields = {}, over = {}) => s.createTicket({ version: 'V', category: 'Junior issue', feature: 'F', name: 'Lamp is dim', ownerWords: 'The lamp is dim', prompt: 'Check the lamp.',
  fields: dropUndefined({ objective: 'Find why the lamp is dim', blocker: 'No access to the room', ...fields }), ...over }, 'owner');
// A normal ticket of the same shape in the category Rooms.
export const normal = (s, fields = {}, over = {}) => s.createTicket({ version: 'V', category: 'Rooms', feature: 'F', name: 'Lamp shelf', ownerWords: 'A shelf', prompt: 'Build the shelf.',
  fields: { objective: 'Find why the lamp is dim', blocker: 'No access to the room', ...fields }, ...over }, 'owner');

// Walks a ticket to a column by the rules of today (the manager moves it).
export function at(s, key, status, { pr = false, by = 'manager', agent = 'builder-1', owner = 'owner' } = {}) {
  s.update(key, { prompt: 'Build it test first.', agent, model: 'opus', branch: 'feature/jcl-made-up', fields: { repeatCheck: 'clear' } }, by);
  const walk = { inbox: [], ready: ['ready'], building: ['ready', 'building'], paused: ['ready', 'building', 'paused'], review: ['ready', 'building', 'review'],
    waiting_owner: ['ready', 'building', 'review', 'waiting_owner'], done: ['ready', 'building', 'review', 'waiting_owner', 'done'] }[status];
  assert.ok(walk, `no walk to ${status}`);
  for (const to of walk) {
    if (to === 'paused') s.update(key, { fields: { pauseRequested: true, pauseFile: pf(key) } }, by);
    if (to === 'waiting_owner') s.update(key, { fields: { checks: 'gate green', review: 'none left', commits: ['abc1234'], snippet: 'x' } }, by);
    if (to === 'done' || (to === 'waiting_owner' && pr)) s.update(key, { finalBranch: 'feature/jcl-made-up', fields: { pr: 42 } }, owner);
    s.move(key, to, to === 'done' ? owner : by);
  }
  return s.get(key);
}
// The ticket as the desk tells it, less what a move changes by its own rule.
export const rows = (s, key) => { const t = s.get(key); return { ...t, history: t.history.length, claims: [...t.claims] }; };
export const moved = (s, key) => s.get(key).history.filter((h) => h.action === 'moved');
export const json = (v) => JSON.parse(JSON.stringify(v));

// A call that must not pass: it throws, and the ticket is as it was (same updatedAt, same history).
export function refused(s, key, who, to, check, extra = {}) {
  const before = rows(s, key);
  assert.throws(() => s.move(key, to, who, extra), check, `${who} ${before.status} -> ${to}`);
  assert.deepEqual(rows(s, key), before, 'a refused move writes nothing');
}
export const need = (mod, ...names) => { for (const k of names) assert.ok(mod[k] !== undefined, `no export: ${k}`); return mod; };

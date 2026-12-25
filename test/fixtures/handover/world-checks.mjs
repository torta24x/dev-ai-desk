// What a whole run has to leave behind, said once for HND-T50 to T55 (T-0247). It reads the world, not the engine's own word for it.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const accountIn = (token) => /^tok-([a-z]+)-/.exec(token ?? '')?.[1] ?? null;
const told = (v) => JSON.stringify([v.run.state, v.run.failed, v.run.wait, v.waiting, (v.progress ?? []).filter((p) => p.code), v.checks.filter((c) => !['PASS', 'SKIP'].includes(c.level)).map((c) => `${c.code}: ${c.words}`)]);
export const clean = (w, what = '') => { assert.deepEqual(w.faults(), [], `${what} nothing wrong was done`); assert.deepEqual(w.leaks(), [], `${what} no sign-in or address is written down`); };
// Every session came back exactly once in this run: same conversation, folder and flags, under the right account.
export function cameBack(w, v, { account, only = null, from = 0, resumed = true }) {
  const names = only ?? [...w.sessions.keys()], opens = w.opens.slice(from);
  assert.deepEqual(opens.map((o) => o.name).sort(), [...names].sort(), `each of them is started once: ${told(v)}`);
  for (const o of opens) { const s = w.sessions.get(o.name); assert.deepEqual([o.id, o.cwd, o.args], [s.id, s.cwd, s.args], `${o.name}: same conversation, folder and flags`); assert.equal(accountIn(o.token), account, `${o.name}: account at the start`); }
  assert.ok(w.allUp(), 'every session runs');
  if (resumed) for (const n of names) { const got = w.told.filter((m) => m.name === n && m.kind === 'resume' && m.run === v.run.id); assert.equal(got.length, 1, `${n}: one resume message`); assert.equal(got[0].packet, join(v.run.dir, 'packets', `${n}.md`), `${n}: its own packet is named`); assert.ok(got[0].read, `${n}: the packet was there to read`); }
}
export function closed(w, v, { state = 'CLOSED', flow, account }) {
  assert.equal(v.run.state, state, told(v)); assert.ok(v.run.closedAt); assert.equal(w.hold(), false, 'the HOLD is gone'); assert.equal(w.flow(), flow, 'flow word');
  assert.equal(w.liveAccount(), account, 'live account'); assert.equal(v.alive, false); clean(w);
}
export const waits = (v, code, what = '') => { assert.ok(v.waiting, `${what} it waits: ${told(v)}`); assert.equal(v.waiting.owner, true, `${what} for the owner: ${told(v)}`); if (code) assert.ok([code].flat().includes(v.waiting.code), `${what} ${told(v)}`); assert.ok(v.waiting.fix, 'it says what to do'); };
export const ready = (w, v) => { waits(v, 'owner_continue'); assert.equal(v.run.state, 'READY', told(v)); assert.ok(w.noneUp(), 'every session is parked'); assert.ok(w.hold(), 'the HOLD stays'); assert.equal(w.unit ?? null, null, 'no engine runs while the owner is asked'); };
export const packetOf = (v, name) => { const f = join(v.run.dir, 'packets', `${name}.md`); return existsSync(f) ? readFileSync(f, 'utf8') : null; };
export const live = (w) => readFileSync(w.live, 'latin1');
export { told };

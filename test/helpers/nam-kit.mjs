// Helpers of NAM-T2 to NAM-T6 (T-0389). Made-up data only. Reads the names the way the plan gives them: listNames(db) and the table flow_name.
import assert from 'node:assert/strict';
import { world, macAgent, macFile, NOW } from './pse-fixture.mjs';
import { plant, EXPECT, TICKET_OF } from '../fixtures/nam/tree.mjs';

export const hasTable = (db) => db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='flow_name'").get() != null;
// The first assertion of every collector test: the table is there and the reader is exported. A missing table is the red.
export function needNames(w) {
  assert.equal(typeof w.nu.listNames, 'function', 'collector.mjs exports listNames');
  assert.ok(hasTable(w.dbs[1]), 'the table flow_name exists after a round');
}
export const idOf = (n) => `${n.letter}${n.n}`;
export const namesOf = (w) => new Map([...w.nu.listNames(w.dbs[1])].map(([id, n]) => [id, idOf(n)]));
export const tableRows = (db) => db.prepare('SELECT id, ticket, letter, n, role FROM flow_name ORDER BY ticket, letter, n').all();
export async function tree(t, { onDisk = false, live = [] } = {}) {
  const w = await world(t, { empty: true, onDisk }); plant(w, { live }); await w.collectNew(); return w;
}
export const sameNames = (w, want = EXPECT, label = '') => {
  const got = namesOf(w);
  for (const [id, name] of Object.entries(want)) assert.equal(got.get(id), name, `${label} ${id} should be ${name}`.trim());
};
// A counting window on a handle: every statement text that was run, and the transaction a flow_name insert sat in.
export function spy(real) {
  const log = [];
  const stmt = (sql, st) => new Proxy(st, { get(s, k) { const v = s[k]; if (typeof v !== 'function') return v; return (...a) => { if (k === 'run' || k === 'all' || k === 'get') log.push(sql); return v.apply(s, a); }; } });
  const db = new Proxy(real, { get(d, k) { if (k === 'exec') return (sql) => { log.push(sql); return d.exec(sql); }; if (k === 'prepare') return (sql) => stmt(sql, d.prepare(sql)); const v = d[k]; return typeof v === 'function' ? v.bind(d) : v; } });
  return { db, log, writesToNames: () => log.filter((s) => /\b(INSERT|UPDATE|DELETE)\b[^;]*\bflow_name\b/i.test(s)) };
}
export const mac = (id, desc, started, more = {}) => macAgent(id, { name: desc, title: desc, started, last: started + 1000, state: 'ended', ...more });
export { macFile, NOW, TICKET_OF, EXPECT };

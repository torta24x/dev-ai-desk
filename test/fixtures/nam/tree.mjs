// Made-up tree for NAM-T2 to NAM-T6 (T-0389): the agents of two tickets, written as chat files, read by the real collector.
// Every id, description and path is invented. Ids are chosen so that the order of the ids differs from the order of the starts.
import { user, said, title, NOW, S, MIN, HOUR, ticket } from '../../helpers/pse-fixture.mjs';

export const T0 = NOW - 3 * HOUR; // the start of the first agent
export const LEAD = '55555555-zzzz-4bbb-8ccc-00000000aaaa';
export const LEAD_FILE = `-work-nam/${LEAD}.jsonl`;
// [id, description, start offset in ms after T0, model]. The ids run backwards on purpose (zb9 starts first).
const OPUS = 'claude-opus-zz', SONNET = 'claude-sonnet-zz', HAIKU = 'claude-haiku-zz', FABLE = 'claude-fable-zz';
export const ROWS = [
  // T-0326
  ['zr1', 'rewrite T-0326: made-up brief', 5000, FABLE], ['zq1', 'plan T-0326 r1: made-up plan', 6000, FABLE], ['zq2', 'check T-0326 r1: made-up check', 7000, SONNET], ['zq3', 'build T-0326: W1 made-up page', 8000, SONNET],
  // T-0108
  ['zc1', 'context T-0108 r1: gather made-up facts', 1000, OPUS], ['zp1', 'plan T-0108 r1: first made-up plan', 2000, FABLE], ['zk1', 'check T-0108 r1: first made-up check', 3000, FABLE],
  ['zb9', 'build T-0108: W1 made-up amend', 10000, SONNET], ['zb5', 'build T-0108: W2 amend', 10030, SONNET], ['zb1', 'build T-0108: W3 made-up page', 10060, SONNET],
  ['zd3', 'build T-0108: W4 made-up list', 20000, SONNET], ['zd1', 'build T-0108: W5 made-up form', 21000, SONNET], ['zd8', 'build T-0108: W6 made-up menu', 22000, SONNET],
  ['zd2', 'build T-0108: W7 made-up card', 23000, SONNET], ['zd7', 'build T-0108: W8 made-up chart', 24000, SONNET], ['zd4', 'build T-0108: W9 made-up export', 25000, SONNET],
  ['zw1', 'rework T-0108 r1: shortclose 403 bound PO', 40000, SONNET],
  ['zp3', 'plan T-0108 r3: third made-up plan', 50000, FABLE], ['zp4', 'plan T-0108 r4: fourth made-up plan', 60000, FABLE],
  ['zt7', 'test T-0108: W1 made-up server tests', 70000, SONNET], ['zt6', 'test T-0108: W2 made-up page tests', 71000, SONNET], ['zt5', 'test T-0108: W3 made-up form tests', 72000, SONNET],
  ['zt4', 'test T-0108: W4 made-up list tests', 73000, SONNET], ['zt9', 'test T-0108: W5 made-up menu tests', 74000, SONNET], ['zt2', 'test T-0108: W6 made-up chart tests', 74000, SONNET], // equal start: by id
  ['zu1', 'run T-0108 r1: server vitest', 80000, HAIKU],
  ['zv3', 'review T-0108: made-up security', 90000, OPUS], ['zv2', 'review T-0108: made-up standards', 91000, OPUS], ['zv1', 'review T-0108: made-up bugs', 92000, OPUS],
  ['zf1', 'final T-0108 r1: ship-all made-up', 100000, OPUS],
  // plain helpers: no name, today's words
  ['zo1', 'ops: tidy made-up notes', 3000, SONNET], ['zo2', 'explore: map the made-up code', 3500, SONNET], ['zo3', 'run T-0248 r3b: made-up suite', 4000, HAIKU],
  ['zo4', 'build T-205: made-up short ticket', 4500, SONNET], ['zo5', 'build T-0999: ticket the board does not know', 4800, SONNET],
];
// expected names by id, from the order of the starts
export const EXPECT = {
  zr1: 'W1', zq1: 'P1', zq2: 'C1', zq3: 'D1', zc1: 'X1', zp1: 'P1', zk1: 'C1', zb9: 'D1', zb5: 'D2', zb1: 'D3', zd3: 'D4', zd1: 'D5', zd8: 'D6', zd2: 'D7', zd7: 'D8', zd4: 'D9', zw1: 'D10',
  zp3: 'P2', zp4: 'P3', zt7: 'T1', zt6: 'T2', zt5: 'T3', zt4: 'T4', zt2: 'T5', zt9: 'T6', zu1: 'T7', zv3: 'R1', zv2: 'R2', zv1: 'R3', zf1: 'R4',
};
export const TICKET_OF = (id) => (/T-0326/.test(ROWS.find((r) => r[0] === id)?.[1] ?? '') ? 'T-0326' : 'T-0108');
export const NO_NAME = ['zo1', 'zo2', 'zo3', 'zo4', 'zo5'];
export const board = () => [ticket('T-0108', { name: 'made-up amend job' }), ticket('T-0326', { name: 'made-up names job' })];

// Writes the lead and every row as helpers of it. `ended`: mtime 20 min old; `live`: ids whose file is fresh.
export function plant(w, { rows = ROWS, live = [] } = {}) {
  const o = { cwd: '/work/nam', branch: 'feature/zz-nam' };
  w.write(LEAD_FILE, [title('made-up lead'), user('do the made-up job', T0, o), said('nl1', T0 + S, { ...o, text: 'planning the made-up job' })], NOW - 45 * MIN);
  for (const [id, desc, off, model] of rows) plantOne(w, id, desc, off, model, live.includes(id));
  w.tickets = board();
}
export function plantOne(w, id, desc, off, model, live = false) {
  const o = { cwd: '/work/nam', branch: 'feature/zz-nam' }, p = `-work-nam/${LEAD}/subagents/agent-${id}.jsonl`;
  w.write(p, [user(`${desc} please`, T0 + off, o), said(`m-${id}`, T0 + off + 10, { ...o, model, text: 'working on the made-up part' })], live ? NOW - 5 * S : NOW - 45 * MIN);
  w.meta(p, { name: desc, description: desc }, live ? NOW - 5 * S : NOW - 45 * MIN);
}
export { OPUS, SONNET, HAIKU, FABLE };

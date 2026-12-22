// CHT-T9 [sev:high] Dev Desk T-0210: what reading a chat costs: bytes and read calls, never a time.
// Owner words (verbatim): "with all teh history and futire conversation"
// CHT-T9 s1 a 134 MB file: the first view reads 1 MB when that holds enough rows, 4 MB at most, never the whole file.
// CHT-T9 s2 a line of 1.3 MB is read, a line over 2 MB is stepped over, and the rows around both still show.
// CHT-T9 s3 following: the same size = no read; growth = only the new bytes; a half line waits; shrunk or replaced = start again.
// CHT-T9 s4 two viewers at once = one read; within a second the kept answer serves; nobody asks = no read and no timer.
// CHT-T9 s5 paging back is bounded and gives every row once, with the same id; a tool row is sent again when its result comes.
// CHT-T9 s6 only an exact session id opens a file; a wrong cursor is refused.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fsp from 'node:fs/promises';
import { appendFileSync, closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, renameSync, rmSync, truncateSync, writeFileSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { load } from './fixtures/chat/pane-sim.mjs';
import { ID, lines, result, said, typed, used } from './fixtures/chat/rows.mjs';

const MB = 1048576; const LIMITS = { firstBytes: MB, maxBytes: 4 * MB, maxRows: 400 }; const OWNER = { isOwner: true };
const all = () => Number(/rchar: (\d+)/.exec(readFileSync('/proc/self/io', 'utf8'))[1]); // every byte this process reads, by any call
async function reader(t, { limits = LIMITS } = {}) {
  const { openChatReader } = await load('src/chat-read.mjs'); const dir = mkdtempSync(join(tmpdir(), 'cht-t9-')); t.after(() => rmSync(dir, { recursive: true, force: true })); const folder = join(dir, 'a-project'); mkdirSync(folder);
  const use = { reads: 0, bytes: 0, opens: 0, stats: 0 }; let at = 1_000_000;
  const io = { stat: (...a) => { use.stats++; return fsp.stat(...a); }, readdir: fsp.readdir, open: async (...a) => { use.opens++; const h = await fsp.open(...a); return { stat: () => h.stat(), close: () => h.close(), read: async (...b) => { const r = await h.read(...b); use.reads++; use.bytes += r.bytesRead; return r; } }; } };
  const r = openChatReader({ projectsDir: dir, limits, io, now: () => at });
  const spent = async (fn) => { const a = { ...use }; const r0 = all(); const v = await fn(); return { v, reads: use.reads - a.reads, bytes: use.bytes - a.bytes, opens: use.opens - a.opens, stats: use.stats - a.stats, any: all() - r0 }; };
  return { r, dir, folder, file: join(folder, `${ID(1)}.jsonl`), use, spent, later: (ms = 1500) => { at += ms; } };
}
const texts = (v) => v.rows.filter((x) => x.kind === 'user').map((x) => x.text);
const many = (n, pad = 0, from = 0) => Array.from({ length: n }, (_, i) => typed(`msg ${from + i} ` + 'y'.repeat(pad)));

test('CHT-T9 s1 a 134 MB file opens with one bounded read from its end', async (t) => {
  const x = await reader(t); const sparse = (tail) => { const fd = openSync(x.file, 'w'); writeSync(fd, 'NEVER-READ-HEAD\n', 0); writeSync(fd, '\n' + tail, 134 * MB - Buffer.byteLength(tail)); closeSync(fd); };
  sparse(lines(many(200, 6000))); const a = await x.spent(() => x.r.first(ID(1), OWNER)); assert.ok(a.bytes <= MB, `${a.bytes} bytes`); assert.ok(a.any < 1.5 * MB, `${a.any} bytes by any call`); assert.equal(a.opens, 1); assert.ok(a.v.rows.length >= 30); assert.match(texts(a.v).at(-1), /^msg 199 /); assert.equal(a.v.more, true);
  const y = await reader(t); x.file = y.file; sparse(lines(many(3))); const b = await y.spent(() => y.r.first(ID(1), OWNER)); assert.ok(b.bytes > MB && b.bytes <= 4 * MB, `few rows: reads on, up to 4 MB (${b.bytes})`); assert.ok(b.any < 4.5 * MB); assert.deepEqual(texts(b.v).map((s) => s.trim()), ['msg 0', 'msg 1', 'msg 2']);
  const z = await reader(t); writeFileSync(z.file, lines(many(900))); const c = await z.r.first(ID(1), OWNER); assert.equal(c.rows.length, 400, 'at most 400 rows'); assert.match(texts(c).at(-1), /899/); assert.equal(c.more, true);
});
test('CHT-T9 s2 long lines', async (t) => { // a tool result stands twice in its line, so n is about the length of the line
  const x = await reader(t); const long = (id, n) => [used(id, 'Read', { file_path: '/x/a.txt' }), result(id, 'z'.repeat(Math.round(n / 2)))]; writeFileSync(x.file, lines(typed('before'), long('t1', 1.3 * MB), typed('between'), long('t2', 2.2 * MB), typed('after')));
  const v = await x.r.first(ID(1), OWNER); assert.ok(texts(v).includes('after')); assert.ok(texts(v).includes('between')); const tools = v.rows.filter((r) => r.kind === 'tool'); assert.ok(tools.every((r) => r.ok === null || r.ok === true)); assert.equal(tools.find((r) => r.ok)?.size, Math.round(0.65 * MB)); assert.ok(JSON.stringify(v).length < 100_000, 'the long text itself is not in the answer');
  writeFileSync(join(x.folder, `${ID(2)}.jsonl`), lines(typed('old'), long('t3', 6 * MB)) + lines(typed('new'))); const w = await x.spent(() => x.r.first(ID(2), OWNER)); assert.deepEqual(texts(w.v), ['new']); assert.ok(w.bytes <= 4 * MB); const back = await x.r.before(ID(2), w.v.before, OWNER); const more = back.rows.length ? back : await x.r.before(ID(2), back.before, OWNER); assert.ok(texts(more).includes('old') || Number(more.before.split(':')[1]) < Number(w.v.before.split(':')[1]), 'paging back gets past a line that fills the window');
});
test('CHT-T9 s3 following reads only what is new', async (t) => {
  const x = await reader(t); writeFileSync(x.file, lines(many(50, 1000))); const a = await x.r.first(ID(1), OWNER); x.later();
  const same = await x.spent(() => x.r.after(ID(1), a.after, OWNER)); assert.deepEqual([same.reads, same.v.rows.length, same.v.reset, same.v.after], [0, 0, false, a.after]); assert.equal(same.stats, 1, 'one stat');
  const add = lines(said('fresh answer')); appendFileSync(x.file, add); x.later(); const g = await x.spent(() => x.r.after(ID(1), a.after, OWNER)); assert.equal(g.bytes, Buffer.byteLength(add), 'only the new bytes'); assert.deepEqual(g.v.rows.map((r) => r.md), ['fresh answer']);
  const next = lines(typed('caf\u00e9 \u{1f680} done')); const cut = Buffer.from(next).indexOf(Buffer.from('\u{1f680}')) + 2; appendFileSync(x.file, Buffer.from(next).subarray(0, cut)); x.later(); const h = await x.r.after(ID(1), g.v.after, OWNER); assert.deepEqual(h.rows, [], 'half a line waits'); assert.equal(h.after, g.v.after, 'and the cursor stays in front of it'); appendFileSync(x.file, Buffer.from(next).subarray(cut)); x.later(); const k = await x.r.after(ID(1), h.after, OWNER); assert.deepEqual(texts(k), ['caf\u00e9 \u{1f680} done'], 'whole, also when a sign was cut in two');
  truncateSync(x.file, 0); appendFileSync(x.file, lines(typed('shorter'))); x.later(); const s = await x.r.after(ID(1), k.after, OWNER); assert.equal(s.reset, true); assert.deepEqual(texts(s), ['shorter']);
  writeFileSync(x.file + '.new', lines(many(80, 2000, 500))); renameSync(x.file + '.new', x.file); x.later(); const n = await x.r.after(ID(1), s.after, OWNER); assert.equal(n.reset, true, 'another file under the same name'); assert.match(texts(n).at(-1), /msg 579/);
});
test('CHT-T9 s4 one reader for all viewers, and none for nobody', async (t) => {
  const x = await reader(t); writeFileSync(x.file, lines(many(60))); const a = await x.spent(() => Promise.all([1, 2, 3].map(() => x.r.first(ID(1), OWNER)))); assert.equal(a.opens, 1, 'three at once, one read'); assert.deepEqual(a.v[1], a.v[0]);
  x.later(500); appendFileSync(x.file, lines(typed('soon'))); const b = await x.spent(() => x.r.first(ID(1), { isOwner: false })); assert.equal(b.reads + b.stats, 0, 'within a second the kept answer serves'); x.later(600); assert.equal(texts(await x.r.first(ID(1), OWNER)).at(-1), 'soon');
  const before = { ...x.use }; const timers = process.getActiveResourcesInfo().filter((n) => n === 'Timeout').length; await new Promise((r) => setTimeout(r, 300)); assert.deepEqual(x.use, before, 'no request, no read'); const y = await reader(t); assert.equal(process.getActiveResourcesInfo().filter((n) => n === 'Timeout').length, timers, 'opening it starts no timer'); assert.deepEqual(y.use, { reads: 0, bytes: 0, opens: 0, stats: 0 });
});
test('CHT-T9 s5 paging back: bounded, every row once, ids stay', async (t) => {
  const x = await reader(t, { limits: { firstBytes: 20_000, maxBytes: 80_000, maxRows: 400 } }); writeFileSync(x.file, lines(many(300, 200))); let v = await x.r.first(ID(1), OWNER); let got = v.rows; let n = 0;
  while (v.more && n++ < 50) { const c = v.before; const s = await x.spent(() => x.r.before(ID(1), c, OWNER)); assert.ok(s.bytes <= 80_000, `${s.bytes}`); v = s.v; got = [...v.rows, ...got]; } assert.deepEqual(got.map((r) => Number(/msg (\d+)/.exec(r.text)[1])), Array.from({ length: 300 }, (_, i) => i)); assert.equal(new Set(got.map((r) => r.id)).size, 300); for (const r of got) assert.match(r.id, /^\d+-\d+$/);
  const y = await reader(t); writeFileSync(y.file, lines(typed('go'), used('t1', 'Bash', { command: 'ls', description: 'List files' }))); const a = await y.r.first(ID(1), OWNER); const tool = a.rows.at(-1); assert.deepEqual([tool.kind, tool.ok, tool.summary], ['tool', null, 'List files']); appendFileSync(y.file, lines(result('t1', 'four'))); y.later(); const b = await y.r.after(ID(1), a.after, OWNER); assert.deepEqual(b.rows.map((r) => [r.id, r.ok, r.size]), [[tool.id, true, 4]], 'the same row again, now with its result'); const c = await y.r.after(ID(1), b.after, OWNER); assert.deepEqual(c.rows, [], 'and not a third time');
});
test('CHT-T9 s6 ids and cursors are checked', async (t) => {
  const x = await reader(t); writeFileSync(x.file, lines(typed('one'))); writeFileSync(join(x.dir, 'outside.jsonl'), lines(typed('OUTSIDE'))); for (const id of ['../outside', 'outside', '', null, `${ID(1)}/..`, ID(1) + '\0', ID(9), '*']) await assert.rejects(async () => x.r.first(id, OWNER), (e) => e.code === 'not_found', String(id));
  for (const c of ['x', '1', '1:', '-1:0', '1:-1', '1:1:1', '1.5:0', ' 1:1', '1:' + '9'.repeat(30), null, {}]) for (const verb of ['after', 'before']) await assert.rejects(async () => x.r[verb](ID(1), c, OWNER), (e) => e.code === 'bad_query', `${verb} ${c}`);
});

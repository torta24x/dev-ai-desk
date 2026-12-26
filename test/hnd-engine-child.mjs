// Helper of HND-T2 and HND-T4: one job in its own process, so that two can race and one can be killed.
//   race <file> <id> <goFile>        waits for goFile, then makes a real run; prints ok or the refusal code
//   step <file> <run> <where>        one journal step; ends itself with SIGKILL at <where>: before, mid, after
//   dry  <dir> <where>               a whole dry run; ends itself with SIGKILL at <where>: take, saved, checks, or a file name (half written)
import { appendFileSync, existsSync, writeFileSync } from 'node:fs';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { StatementSync } from 'node:sqlite';
const [job, a, b, c] = process.argv.slice(2);
const die = () => { process.kill(process.pid, 'SIGKILL'); for (;;) { /* the signal is on its way */ } };

if (job === 'race') {
  const { openHandoverStore } = await import('../src/handover-store.mjs');
  const s = openHandoverStore({ file: a, now: Date.now }); writeFileSync(`${c}.${b}`, '');
  while (!existsSync(c)) { /* start together */ }
  try { s.createRun({ id: b, kind: 'real', from: 'alpha', to: 'beta', flowBefore: null, flowAfter: 'advanced3', startedBy: 'owner', door: 'cli', state: 'DRAFT', dir: `/made/up/${b}`, contract: 1, engineSha: null, backOf: null }); console.log('ok'); } catch (e) { console.log(e.code ?? e.message); }
  s.end();
}
if (job === 'step') {
  const { openHandoverStore, openJournal } = await import('../src/handover-store.mjs').then(async (m) => ({ openHandoverStore: m.openHandoverStore, openJournal: m.openJournal ?? (await import('../src/handover.mjs')).openJournal }));
  const real = openHandoverStore({ file: a, now: Date.now });
  const store = { ...real, note: (row) => { if (c === 'before' && row.what === 'done') return real.note(row); if (c === 'after' && row.what === 'done') die(); const v = real.note(row); return v; } };
  const j = openJournal({ store, run: b });
  await j.step({ phase: 1, step: 'write', session: 'one', probe: async () => 'not_done', act: async () => { if (c === 'before') die(); appendFileSync(`${a}.acts`, 'x'); if (c === 'mid') die(); } });
}
if (job === 'dry') {
  const { ASK, engine, parts } = await import('./hnd-engine-box.mjs');
  const p = parts(a); const s = p.opts.snapshot;
  if (['take', 'checks', 'manifest'].includes(b)) s[b] = die;
  else if (b === 'saved') { const was = StatementSync.prototype.run; StatementSync.prototype.run = function (...x) { if (x.includes('look') && x.includes('done')) die(); return was.apply(this, x); }; } // the look is kept, its "done" is not
  else { const was = fs.writeFileSync; fs.writeFileSync = (f, text, ...x) => { if (String(f).startsWith(join(a, 'runs')) && String(f).includes(b)) { was(f, String(text).slice(0, 20), ...x); die(); } return was(f, text, ...x); }; } // half of the file is written
  syncBuiltinESMExports();
  const e = await engine(p.opts); const run = await e.begin(ASK); console.log(run.id); await e.run(run.id); e.end();
}

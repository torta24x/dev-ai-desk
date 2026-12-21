// FLW-T73 [sev:high] Dev Desk T-0172: the file state of the timed fable flow (src/chain-flow.mjs).
// Owner words (2026-12-21 21:20, verbatim): "6 hours, everything will be running via Fable only. ... Make this as a setting in
// dev desk in front of advanced, and deploy it for all changes. Again, after 6 hours, we will go back to advanced mode."
// §1 readFlowWord accepts fable; garbage still medium.
// §2 fable + future until = fable with until and leftMs; outbox "fable <until>"; one file log line with until.
// §3 fable + past, missing or bad until = advanced: word file, until file gone, outbox, timer log line.
// §4 set('fable', by, { hours }): order, files, log, restart; set of another flow clears until; bad hours refused, nothing written.
// §5 reconcile with a non-fable word deletes only a past until; a pinned fable is ignored; flowAt reads advanced after until.
// §6 mac(): fable synced on match with the flow in force.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, readdirSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as CF from '../src/chain-flow.mjs';

const NOW = Date.parse('2026-12-21T16:00:00Z');
const S = Math.floor(NOW / 1000);
const MIN = 60_000;
const tmp = () => mkdtempSync(join(tmpdir(), 'fab-'));
const setMtime = (f, ms) => utimesSync(f, new Date(ms), new Date(ms));
const read = (f) => readFileSync(f, 'utf8');
const lines = (f) => read(f).split('\n').filter(Boolean).map((l) => JSON.parse(l));
const noPart = (d) => readdirSync(d).every((n) => !n.endsWith('.part'));

function box({ word = 'fable', until = null, mtime = NOW - 10 * MIN } = {}) {
  const d = tmp(); const file = join(d, 'chain-flow'), logFile = join(d, 'log.jsonl'), outbox = join(d, 'inbox', 'chain-flow');
  if (word != null) { writeFileSync(file, word + '\n'); setMtime(file, mtime); }
  if (until != null) writeFileSync(file + '-until', `${until}\n`);
  return { d, file, untilFile: file + '-until', logFile, outbox };
}
const open = (b, extra = {}) => CF.openChainFlow({ file: b.file, logFile: b.logFile, outboxFile: b.outbox, now: () => NOW, ...extra });

test('FLW-T73 §1 readFlowWord accepts fable', () => {
  const b = box({ word: 'fable' });
  assert.deepEqual(CF.readFlowWord(b.file), { flow: 'fable', found: true });
  writeFileSync(b.file, ' FABLE \n'); assert.deepEqual(CF.readFlowWord(b.file), { flow: 'fable', found: true });
  writeFileSync(b.file, 'fable 1797889811\n'); assert.deepEqual(CF.readFlowWord(b.file), { flow: 'medium', found: false });
  writeFileSync(b.file, 'fast'); assert.deepEqual(CF.readFlowWord(b.file), { flow: 'medium', found: false });
});

test('FLW-T73 §2 fable with a future until is in force', () => {
  const until = S + 3600; const mt = NOW - 10 * MIN;
  const b = box({ until, mtime: mt });
  const cf = open(b);
  assert.deepEqual(cf.current(), { flow: 'fable', source: 'file', since: mt, until, leftMs: until * 1000 - NOW });
  assert.deepEqual(lines(b.logFile), [{ at: mt, flow: 'fable', by: 'file', until }]);
  assert.equal(read(b.outbox), `fable ${until}\n`);
  cf.current(); cf.current();
  assert.equal(lines(b.logFile).length, 1, 'no second line');
  assert.equal(read(b.file), 'fable\n'); assert.equal(read(b.untilFile), `${until}\n`);
  assert.equal(cf.flowAt(NOW), 'fable');
  assert.equal(cf.flowAt(until * 1000 - 1), 'fable');
  assert.equal(cf.flowAt(until * 1000), 'advanced', 'after until reads advanced');
  assert.equal(cf.fileWord(), 'fable');
});

test('FLW-T73 §3 an expired, missing or bad until turns fable into advanced (timer)', () => {
  const until = S - 600;
  const b = box({ until, mtime: NOW - 60 * MIN });
  const cf = open(b);
  const c = cf.current();
  assert.deepEqual(c, { flow: 'advanced', source: 'file', since: until * 1000 });
  assert.equal(read(b.file), 'advanced\n');
  assert.equal(existsSync(b.untilFile), false, 'until file gone');
  assert.equal(read(b.outbox), 'advanced\n');
  assert.deepEqual(lines(b.logFile).at(-1), { at: until * 1000, flow: 'advanced', by: 'timer' });
  const n = lines(b.logFile).length; cf.current();
  assert.equal(lines(b.logFile).length, n, 'one timer line only');
  assert.equal(noPart(b.d), true); assert.equal(noPart(join(b.d, 'inbox')), true);
  // until == now: expired
  const e = box({ until: NOW / 1000 });
  assert.equal(open(e).current().flow, 'advanced');
  for (const bad of [null, 'abc', '']) {
    const x = box({ until: bad });
    if (bad === '') writeFileSync(x.untilFile, '');
    const cx = open(x);
    assert.equal(cx.current().flow, 'advanced', `until ${bad}`);
    assert.equal(read(x.file), 'advanced\n');
    assert.equal(existsSync(x.untilFile), false);
    assert.deepEqual(lines(x.logFile).at(-1), { at: NOW, flow: 'advanced', by: 'timer' });
  }
});

test('FLW-T73 §4 set fable with hours; restart; another flow clears until; bad hours write nothing', () => {
  const b = box({ word: 'advanced', mtime: NOW - 60 * MIN });
  let t = NOW;
  const cf = open(b, { now: () => t });
  const r = cf.set('fable', 'owner', { hours: 2 });
  const until = Math.floor(NOW / 1000 + 7200);
  assert.deepEqual(r, { flow: 'fable', source: 'file', since: NOW, until, leftMs: until * 1000 - NOW });
  assert.equal(read(b.untilFile), `${until}\n`);
  assert.equal(read(b.file), 'fable\n');
  assert.equal(read(b.outbox), `fable ${until}\n`);
  assert.deepEqual(lines(b.logFile).at(-1), { at: NOW, flow: 'fable', by: 'owner', until });
  assert.equal(noPart(b.d), true);
  // restart: same flow, new until, new line
  t = NOW + 5 * MIN;
  const r2 = cf.set('fable', 'owner', { hours: 1.5 });
  const until2 = Math.floor(t / 1000 + 5400);
  assert.equal(r2.until, until2);
  assert.deepEqual(lines(b.logFile).at(-1), { at: t, flow: 'fable', by: 'owner', until: until2 });
  assert.equal(read(b.outbox), `fable ${until2}\n`);
  const n = lines(b.logFile).length; cf.current();
  assert.equal(lines(b.logFile).length, n, 'current after set adds nothing');
  // bad hours: nothing written
  const snap = () => [read(b.file), read(b.untilFile), read(b.outbox), read(b.logFile)];
  const before = snap();
  for (const hours of [undefined, 0, -1, 25, 24.01, 0.99, '6', NaN, Infinity, null]) {
    assert.throws(() => cf.set('fable', 'owner', { hours }), (e) => e.code === 'bad_query', `hours ${hours}`);
  }
  assert.throws(() => cf.set('fable', 'owner'), (e) => e.code === 'bad_query', 'no options');
  assert.deepEqual(snap(), before);
  // edges accepted
  assert.equal(cf.set('fable', 'owner', { hours: 24 }).until, Math.floor(t / 1000 + 86400));
  assert.equal(cf.set('fable', 'owner', { hours: 1 }).until, Math.floor(t / 1000 + 3600));
  // another flow clears until
  t = NOW + 10 * MIN;
  const a = cf.set('advanced', 'owner');
  assert.deepEqual(a, { flow: 'advanced', source: 'file', since: t });
  assert.equal(existsSync(b.untilFile), false);
  assert.equal(read(b.outbox), 'advanced\n');
  assert.deepEqual(lines(b.logFile).at(-1), { at: t, flow: 'advanced', by: 'owner' });
  cf.set('fable', 'owner', { hours: 6 });
  cf.set('medium', 'owner', { hours: 6 });
  assert.equal(existsSync(b.untilFile), false, 'medium clears until; hours ignored');
  assert.equal(read(b.file), 'medium\n');
});

test('FLW-T73 §5 non-fable reconcile keeps a future until; pinned fable ignored; pinned refuses fable', () => {
  const past = box({ word: 'advanced', until: S - 5 });
  open(past).current();
  assert.equal(existsSync(past.untilFile), false, 'past until beside advanced is deleted');
  const fut = box({ word: 'advanced', until: S + 100 });
  open(fut).current();
  assert.equal(read(fut.untilFile), `${S + 100}\n`, 'future until stays (hand switch writes until first)');
  const junk = box({ word: 'medium', until: 'abc' });
  open(junk).current();
  assert.equal(read(junk.untilFile), 'abc\n', 'unreadable until stays');
  // pinned fable is ignored
  const p = box({ word: 'medium' });
  const cp = open(p, { pinned: 'fable' });
  assert.equal(cp.current().source, 'file');
  cp.set('advanced', 'owner');
  // pinned medium refuses fable, nothing written
  const q = box({ word: 'medium' });
  const cq = open(q, { pinned: 'medium' });
  assert.throws(() => cq.set('fable', 'owner', { hours: 6 }), (e) => e.code === 'flow_pinned');
  assert.equal(read(q.file), 'medium\n'); assert.equal(existsSync(q.untilFile), false);
  // custom untilFile option
  const c = box({ word: 'fable' }); const uf = join(c.d, 'other-until'); writeFileSync(uf, `${S + 60}\n`);
  assert.equal(open(c, { untilFile: uf }).current().until, S + 60);
});

test('FLW-T73 §6 mac(): fable synced when it matches the flow in force', () => {
  const until = S + 3600;
  const b = box({ until });
  const inbox = join(b.d, 'in'); mkdirSync(inbox);
  writeFileSync(join(inbox, 'mac.json'), '{"chainFlow":"fable","agents":[]}'); setMtime(join(inbox, 'mac.json'), NOW);
  const cf = open(b, { inboxDir: inbox });
  const m = cf.mac(); assert.equal(m.flow, 'fable'); assert.equal(m.synced, true);
  const x = box({ until: S - 1 });
  const ix = join(x.d, 'in'); mkdirSync(ix);
  writeFileSync(join(ix, 'mac.json'), '{"chainFlow":"fable","agents":[]}'); setMtime(join(ix, 'mac.json'), NOW);
  const mx = open(x, { inboxDir: ix }).mac();
  assert.equal(mx.flow, 'fable'); assert.equal(mx.synced, false, 'fable expired: the flow in force is advanced');
});

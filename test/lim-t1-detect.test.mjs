// LIM-T1 [sev:high] Dev Desk T-0248 step 1 (Detect): classify pane or agent-result text, and the usage figures.
// Owner words (2026-12-24, verbatim): "As soon as you hit the limit, let me know. I'll ... reset the account for this."
// Proves (PLAN 5.1 + check-r1 C3, C4): every fixture of test/fixtures/limit-panes.json gets its kind, strong, scope,
// busy and stopped; each of the 12 cc-watchdog STOP_RE phrases gets a kind; talk about limits, a warning and a busy
// pane are never a stop; only the last 15 non-blank lines count; the newest line of the winning kind is kept;
// fromUsage and usageFigures read GET /api/system/usage (third source, no pane text).
// Seam: the exports of src/limit-detect.mjs only. Pure; no tmux, no file, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { classify, fromUsage, usageFigures, WATCHDOG_STOP_RE } from '../src/limit-detect.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const FIX = JSON.parse(readFileSync(join(HERE, 'fixtures', 'limit-panes.json'), 'utf8'));
const NOW = Date.parse(FIX.now);
const P = Object.fromEntries(FIX.panes.map((p) => [p.id, p]));
const run = (p) => classify(p.text, { now: NOW, tz: p.tz ?? null });

for (const p of FIX.panes) {
  test(`LIM-T1 ${p.id} (${p.source}) kind ${p.expect.kind}, stopped ${p.expect.stopped}`, () => {
    const r = run(p);
    for (const k of ['kind', 'strong', 'scope', 'busy', 'stopped', 'line']) {
      if (k in p.expect) assert.equal(r[k], p.expect[k], `${p.id} ${k}`);
    }
  });
}

for (const s of FIX.phrases) {
  test(`LIM-T1 ${s.id} STOP_RE phrase "${s.phrase}" -> ${s.kind}`, () => {
    // The phrase is in the line (case-insensitive), so the watchdog would see it too.
    assert.ok(new RegExp(s.phrase, 'i').test(s.text), `${s.id} text holds the phrase`);
    assert.equal(classify(s.text, { now: NOW }).kind, s.kind);
  });
}

test('LIM-T1 the 12 phrase cases cover every alternative of WATCHDOG_STOP_RE', () => {
  const alts = WATCHDOG_STOP_RE.split('|');
  assert.equal(alts.length, 12);
  assert.deepEqual(FIX.phrases.map((s) => s.phrase).sort(), [...alts].sort());
});

test('LIM-T1 FINDING 1 fixed (T-0249): the watchdog STOP_RE now sees the real line, classify too', () => {
  assert.equal(new RegExp(WATCHDOG_STOP_RE, 'i').test(P.P01.text), true);
  assert.equal(run(P.P01).stopped, true);
});

test('LIM-T1 result has every field of the contract', () => {
  const r = run(P.P13);
  for (const k of ['kind', 'strong', 'scope', 'line', 'busy', 'stopped', 'resetText', 'resetTz', 'resetsAt']) {
    assert.ok(k in r, `field ${k}`);
  }
});

test('LIM-T1 only the last 15 non-blank lines count', () => {
  const normal = Array.from({ length: 15 }, (_, i) => `  ⎿  step ${i + 1} done`);
  const out = classify([P.P01.text, ...normal].join('\n'), { now: NOW });
  assert.equal(out.kind, 'none', 'limit line 16th from the end: not seen');
  assert.equal(out.stopped, false);
  const blanks = normal.slice(1).flatMap((l) => [l, '', '   ']);
  const inWindow = classify([P.P01.text, ...blanks].join('\n'), { now: NOW });
  assert.equal(inWindow.kind, 'usage-limit', 'limit line 15th non-blank line from the end: seen (blank lines skipped)');
  assert.equal(inWindow.stopped, true);
});

test('LIM-T1 the newest line of the winning kind is kept, trimmed, max 200 characters', () => {
  const older = "You've hit your limit · resets 5am";
  const r = classify(`${older}\n   ${P.P01.text}   \n`, { now: NOW });
  assert.equal(r.line, P.P01.text);
  const long = `${P.P01.text} ${'x'.repeat(300)}`;
  const l = classify(long, { now: NOW });
  assert.equal(l.kind, 'usage-limit');
  assert.ok(l.line.length <= 200, `line length ${l.line.length}`);
});

test('LIM-T1 precedence: usage-limit beats expiry, rate-limit and other in one screen', () => {
  const r = classify([P.P07.text, P.P12.text, P.P02.text, P.P10.text].join('\n'), { now: NOW });
  assert.equal(r.kind, 'usage-limit');
  const e = classify([P.P07.text, P.P12.text, P.P10.text].join('\n'), { now: NOW });
  assert.equal(e.kind, 'expiry');
  const rl = classify([P.P10.text, P.P07.text].join('\n'), { now: NOW });
  assert.equal(rl.kind, 'rate-limit');
});

test('LIM-T1 a strong hit beats a weak one of a higher kind', () => {
  // P14 is weak usage-limit talk; P07 is a strong rate limit. The stop is the rate limit.
  const r = classify([P.P07.text, P.P14.text].join('\n'), { now: NOW });
  assert.equal(r.strong, true);
  assert.equal(r.kind, 'rate-limit');
  assert.equal(r.stopped, true);
});

test('LIM-T1 empty, null and blank text are none', () => {
  for (const t of ['', '   \n\n', null, undefined]) {
    const r = classify(t, { now: NOW });
    assert.equal(r.kind, 'none', JSON.stringify(t));
    assert.equal(r.stopped, false);
  }
});

// Third source (C4 names three: pane, agent result, usage figures).
const AT = Date.parse('2026-12-24T17:59:00Z');
const R5 = Date.parse('2026-12-24T20:00:00Z');
const R7 = Date.parse('2026-12-29T00:00:00Z');
const row = (machine, five, week, extra = {}) => ({ label: `acct-${machine}`, machine,
  fiveHour: { pct: five, resetsAt: R5 }, week: { pct: week, resetsAt: R7 }, at: AT, note: null, ...extra });
const view = (...accounts) => ({ now: NOW, limitPct: 91, accounts, top: [], macShare: null });

test('LIM-T1 fromUsage: 5 h window full -> usage-limit, scope account, window 5h', () => {
  const r = fromUsage(view(row('qserver', 100, 64)), { machine: 'qserver' });
  assert.deepEqual({ kind: r.kind, scope: r.scope, window: r.window, pct: r.pct, resetsAt: r.resetsAt },
    { kind: 'usage-limit', scope: 'account', window: '5h', pct: 100, resetsAt: R5 });
});

test('LIM-T1 fromUsage: 7 d window full -> window 7d', () => {
  const r = fromUsage(view(row('qserver', 40, 100)), { machine: 'qserver' });
  assert.equal(r.window, '7d');
  assert.equal(r.pct, 100);
  assert.equal(r.resetsAt, R7);
});

test('LIM-T1 fromUsage: under full is null; fullPct lowers the bar', () => {
  assert.equal(fromUsage(view(row('qserver', 97, 64)), { machine: 'qserver' }), null);
  assert.equal(fromUsage(view(row('qserver', 97, 64)), { machine: 'qserver', fullPct: 95 })?.window, '5h');
});

test('LIM-T1 fromUsage: a stale row and another machine are not used', () => {
  assert.equal(fromUsage(view(row('qserver', 100, 100, { stale: true })), { machine: 'qserver' }), null);
  assert.equal(fromUsage(view(row('mac', 100, 100)), { machine: 'qserver' }), null);
  assert.equal(fromUsage(view(row('mac', 100, 50), row('qserver', 10, 10)), { machine: 'qserver' }), null);
  assert.equal(fromUsage(view(row('qserver', 100, 50, { stale: true }), row('qserver', 10, 10)), { machine: 'qserver' }), null);
});

test('LIM-T1 fromUsage: no view, no accounts -> null', () => {
  assert.equal(fromUsage(null), null);
  assert.equal(fromUsage({}), null);
  assert.equal(fromUsage(view()), null);
});

test('LIM-T1 usageFigures: the machine row as numbers', () => {
  assert.deepEqual(usageFigures(view(row('mac', 5, 6), row('qserver', 97, 64)), 'qserver'),
    { fiveHourPct: 97, weekPct: 64, fiveHourResetsAt: R5, weekResetsAt: R7, at: AT, note: null });
});

test('LIM-T1 usageFigures: no row for the machine -> every figure null', () => {
  const f = usageFigures(view(row('mac', 5, 6)), 'qserver');
  for (const k of ['fiveHourPct', 'weekPct', 'fiveHourResetsAt', 'weekResetsAt', 'at']) assert.equal(f[k], null, k);
});

// SYS-T18 [sev:high] Dev Desk T-0171 TW1: the Mac reporter checks every 10 s, pushes system numbers every 60 s, pushes at once on
// a desk Refresh stamp, and talks to one host only (the public address alias).
// Owner words (2026-12-21, verbatim): "use public ip only for qserver information transmission, make this as a service on mac to
// check and send at lower frequency lets say 1 min with manual refresh option on dev desk, also make the qserver and mac
// system information 50% smaller in height and 30% by width to accommodate account usage information to the right"
// Owner words (2026-12-22): the Mac reporter sends to QServer over the PUBLIC IP only (ssh alias Qserver_IP); no LAN address and
// no LAN fallback anywhere.
// SYS-T18 a  parseArgs defaults: every 60000, sysEvery 10000 (the check), sysPush 60000, watchPush false, no host of its own (T-0425);
//            --every 5 = 10000; --sys-push 3 = sysEvery; runLoops' own default every = 60 s.
// SYS-T18 b  host only: sshRunner(host, { spawn }) argv = [...SSH_ARGS, host, command], one spawn; no LAN address, no .local,
//            one host literal in the reporter, its script, doc and plist example.
// SYS-T18 c  refreshCheck, checkCommand, pushCommand(refresh) exact shell, run under real sh in a tmp folder: no stamp, digits,
//            letters, 20 digits (cut to 16), a space, an inbox name with a space and a ";".
// SYS-T18 d  parseReply: "refresh <1-16 digits>" gives a Number; with no such line the object is exactly { flow, watching }.
// SYS-T18 e  nobody watching, no stamp: a .sys push at start, then one each 60 s; payload-free checks every 10 s between.
// SYS-T18 f  a stamp is served within one tick and only once; a push reply WITHOUT a refresh line still marks the stamp the check
//            saw as served (A3); the stamp read comes before "cat >" in the push string.
// SYS-T18 g  a failed push changes nothing (next tick pushes again; the stamp stays unserved); one error text is logged once.
// SYS-T18 h  watching without --watch-push gives no extra push; with watchPush true every tick pushes (the T-0158 rule).
// SYS-T18 i  samplerGapMs(60000) >= 150000; a darwin sampler built with it does not restart on a 61 s gap and carries net.
// SYS-T18 j  Mac payload (A3 of plan r1 section 1): raw sampler output and cleanSystem output; no "/Users/", no argument text.
// SYS-T18 k  parseArgs --sys-push 3 with --sys-every 10 gives sysPush 10000; --watch-push gives true.
// Δ 2026-12-21 (T-0171 review r1, findings 2, 5, 7 and security 2):
// SYS-T18 l  watchPush true and a viewer: a failed push (ssh error or a sampler throw) sets watching false, so the next tick is
//            ONE check, not a push with no check (the T-0158 rule watching = !r.err && reply.watching).
// SYS-T18 m  a refresh-due push that fails while the checks work: one failed line per outage text, no flip-flop between
//            "back" and "failed" each tick; a back line only after a good PUSH.
// SYS-T18 n  scripts/mac-reporter-update.sh step 5 asks ssh -G for the host the reporter uses (here the one of the old reporter, T-0425), not only $1,
//            and warns or fails when that host resolves into 10/8, 172.16/12 or 192.168/16; no address literal in the file.
//
// Seam (plan r1 section 4.1 + check r1 A3; prompt p1): runLoops({ ssh, now, sleep, sampler, snapshot, opts, log }) -> { stop, state };
// opts { machine, inbox, every, sysEvery, sysPush, watchPush }. The fake desk answers like the real commands.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import * as R from '../src/mac-reporter.mjs';
import { createSampler, cleanSystem } from '../src/system.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const fx = (n) => readFileSync(join(HERE, 'fixtures', n), 'utf8');
const START = Date.parse('2026-12-21T10:00:00Z');
const INBOX = 'in/box';
const STAMP = 1766312345678;
// The shell text of prompt p1 step 2 and check r1 section 3 (box and machine plain, so unquoted).
const REFRESH = `r=$(head -c 16 in/box/refresh-mac 2>/dev/null); case "$r" in ''|*[!0-9]*) ;; *) echo; echo "refresh $r";; esac`;
const READ = 'r=$(head -c 16 in/box/refresh-mac 2>/dev/null)';
const CHECK = `w=$(head -c 12 ${INBOX}/watching 2>/dev/null); case "$w" in ''|*[!0-9]*) w=30;; esac; [ $(( $(date +%s) - $(stat -c %Y ${INBOX}/watching 2>/dev/null || echo 0) )) -lt "$w" ] && { echo; echo watching; }`;
const fn = (name) => { assert.equal(typeof R[name], 'function', `${name} exported`); return R[name]; };

// ---- fakes ----
const flush = async () => { for (let i = 0; i < 40; i++) await new Promise((r) => setImmediate(r)); };
function fakeClock(start) {
  let t = start; const timers = [];
  return {
    now: () => t,
    sleep: (ms) => new Promise((r) => { timers.push({ at: t + Math.max(0, Number(ms) || 0), r }); }),
    async advance(ms) {
      const end = t + ms;
      await flush();
      for (;;) {
        timers.sort((a, b) => a.at - b.at);
        if (!timers.length || timers[0].at > end) break;
        const next = timers.shift(); t = next.at; next.r(); await flush();
      }
      t = end; await flush();
    },
  };
}

// The QServer side: answers as the real commands would. stamp = content of <inbox>/refresh-mac (null = no file).
// echo false = the push reply carries no refresh line (A3). down = every sys-loop call fails with that text.
function fakeDesk(clock) {
  const st = { flow: 'medium', watching: false, stamp: null, echo: true, down: null, failPushes: 0, calls: [] };
  const checkCmd = typeof R.checkCommand === 'function' ? R.checkCommand(INBOX, 'mac') : '\0none';
  const watchCmd = typeof R.watchCommand === 'function' ? R.watchCommand(INBOX) : '\0none';
  st.ssh = (command, { input } = {}) => {
    const c = String(command);
    const kind = c === checkCmd ? 'check' : c === watchCmd ? 'watch' : c.includes(`${INBOX}/mac.sys`) ? 'push' : c.includes(`${INBOX}/mac.json`) ? 'agents' : 'other';
    st.calls.push({ kind, command: c, input: input == null ? null : String(input), at: clock.now() });
    if (kind !== 'agents' && kind !== 'other') {
      if (st.down) return Promise.resolve({ err: st.down, out: '' });
      if (kind === 'push' && st.failPushes > 0) { st.failPushes--; return Promise.resolve({ err: 'ssh exit 255: Connection reset by peer', out: '' }); }
    }
    let out = st.flow ? `${st.flow}\n` : '';
    if (kind !== 'agents' && st.watching) out += '\nwatching\n';
    if ((kind === 'check' || (kind === 'push' && st.echo)) && st.stamp != null) out += `\nrefresh ${st.stamp}\n`;
    return Promise.resolve({ err: null, out });
  };
  st.of = (k) => st.calls.filter((x) => x.kind === k);
  st.at = (k) => st.of(k).map((x) => x.at - START);
  return st;
}

function rig({ sysPush = 60_000, watchPush = false, opts = {} } = {}) {
  const clock = fakeClock(START);
  const desk = fakeDesk(clock);
  const logs = [], samples = { n: 0, throwAt: new Set() };
  // Δ 2026-12-21 (T-0171 review r1): samples.throwAt holds fake times (ms after START) where the sample throws once.
  const sampler = { sample: async () => { samples.n++; const t = clock.now() - START; if (samples.throwAt.delete(t)) throw new Error('sampler failed'); return { at: clock.now(), cpu: 1, cores: 1, mem: { used: 1, total: 2 }, load: [0, 0, 0], top: [] }; } };
  const h = R.runLoops({ ssh: desk.ssh, now: clock.now, sleep: clock.sleep, sampler,
    snapshot: async () => ({ machine: 'mac', at: clock.now(), agents: [] }), readUsage: async () => [],
    opts: { machine: 'mac', inbox: INBOX, every: 60_000, sysEvery: 10_000, sysPush, watchPush, flowFile: null, ...opts },
    log: (...m) => logs.push(m.join(' ')) });
  return { clock, desk, logs, samples, h };
}

// A Mac for the sampler: the T-0158 fixtures (test/fixtures/system/, test/fixtures/reporter/), invented values.
function macExec() {
  let net = 0;
  return async (file, args = []) => {
    const a = args.join(' ');
    let text;
    if (file === 'ps' && a.includes('rss,state,time,user')) text = fx('system/ps-mac-wide.txt');
    else if (file === 'ps') text = fx('system/ps-mac.txt');
    else if (file === 'vm_stat') text = fx('reporter/vm_stat.txt');
    else if (file === 'sysctl' && a.includes('vm.swapusage')) text = fx('system/swapusage.txt');
    else if (file === 'memory_pressure') text = fx('reporter/memory_pressure.txt');
    else if (file === 'df') text = fx('reporter/df-k.txt');
    else if (file === 'netstat') text = fx(`reporter/netstat-ib-${(net++ % 2) + 1}.txt`);
    else throw new Error(`no such command on the fake Mac: ${file}`);
    return { stdout: text, stderr: '' };
  };
}
function macOs() {
  let tick = 0;
  return {
    cpus: () => { tick++; return Array.from({ length: 8 }, (_, i) => ({ model: 'm', speed: 1, times: { user: (100 + i) * tick, nice: 0, sys: 50 * tick, idle: 300 * tick, irq: 0 } })); },
    totalmem: () => 17179869184, freemem: () => 4294967296, loadavg: () => [2.5, 2.25, 2], uptime: () => 93784,
  };
}

// ---- a ----
test('SYS-T18 a parseArgs defaults: every 60 s, check 10 s, push 60 s, no watch push, no host of its own; floors hold', () => {
  const o = R.parseArgs([]);
  assert.equal(o.every, 60_000, 'agents every 60 s (was 30 s)');
  assert.equal(o.sysEvery, 10_000, 'the check period');
  assert.equal(o.sysPush, 60_000, 'the .sys push period');
  assert.equal(o.watchPush, false);
  assert.equal(R.parseArgs([], { env: {} }).host, null, '2027-01-01 (T-0425): the host is given, MOD-T73 holds the order');
  assert.equal(R.parseArgs(['--every', '5']).every, 10_000, 'floor 10 s');
  assert.equal(R.parseArgs(['--sys-push', '3']).sysPush, R.parseArgs([]).sysEvery, 'never under the check period');
  assert.equal(R.parseArgs(['--sys-push', '90']).sysPush, 90_000);
});

test('SYS-T18 a runLoops with no every in opts pushes agents every 60 s', async () => {
  const clock = fakeClock(START);
  const desk = fakeDesk(clock);
  const h = R.runLoops({ ssh: desk.ssh, now: clock.now, sleep: clock.sleep, sampler: null,
    snapshot: async () => ({ machine: 'mac', at: clock.now(), agents: [] }), opts: { machine: 'mac', inbox: INBOX, sysEvery: 0, flowFile: null } });
  await clock.advance(125_000);
  h.stop();
  assert.deepEqual(desk.at('agents'), [0, 60_000, 120_000]);
});

// ---- b ----
test('SYS-T18 b sshRunner spawns ssh once with [...SSH_ARGS, host, command]: one host, no second address', async () => {
  // A fake ssh on PATH, so a runner that ignores the injected spawn never reaches a real host.
  const bin = mkdtempSync(join(tmpdir(), 'sys-t12-ssh-'));
  writeFileSync(join(bin, 'ssh'), '#!/bin/sh\ncat >/dev/null\nexit 0\n');
  chmodSync(join(bin, 'ssh'), 0o755);
  const path = process.env.PATH;
  process.env.PATH = `${bin}:${path}`;
  const spawns = [];
  let fed = null;
  const spawn = (file, argv) => {
    spawns.push({ file, argv });
    const p = new EventEmitter();
    p.stdout = new EventEmitter(); p.stderr = new EventEmitter();
    p.stdin = { on() {}, end(x) { fed = String(x); setImmediate(() => { p.stdout.emit('data', 'medium\n'); p.emit('close', 0); }); } };
    p.kill = () => {};
    return p;
  };
  try {
    const run = R.sshRunner('Qserver_IP', { spawn });
    const r = await run('true', { input: '{"a":1}' });
    assert.equal(spawns.length, 1, 'one spawn, no retry on another host');
    assert.equal(spawns[0].file, 'ssh');
    assert.deepEqual(spawns[0].argv, [...R.SSH_ARGS, 'Qserver_IP', 'true']);
    assert.equal(fed, '{"a":1}');
    assert.deepEqual(r, { err: null, out: 'medium\n' });
  } finally { process.env.PATH = path; }
});

test('SYS-T18 b no LAN address, no .local name and one host literal in the reporter, its update script, doc and plist', () => {
  const LAN = /\b192\.168\.\d{1,3}\.\d{1,3}\b|\b10\.\d{1,3}\.\d{1,3}\.\d{1,3}\b|\b172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}\b/;
  const files = ['src/mac-reporter.mjs', 'scripts/mac-reporter-update.sh', 'docs/remote-machines.md', 'examples/launchd/dev-ai-desk-reporter.plist.example'];
  for (const f of files) assert.doesNotMatch(readFileSync(join(ROOT, f), 'utf8'), LAN, `${f}: LAN address`);
  for (const f of files.slice(0, 2)) assert.doesNotMatch(readFileSync(join(ROOT, f), 'utf8'), /[\w-]\.local\b/, `${f}: .local name`);
  const src = readFileSync(join(ROOT, 'src/mac-reporter.mjs'), 'utf8');
  assert.equal(src.match(/given\('host'\)/g)?.length ?? 0, 1, 'one read of the host'); // 2027-01-01 (T-0425): no default of its own
});

// ---- c ----
test('SYS-T18 c refreshCheck and checkCommand are the exact shell; pushCommand reads the stamp first and keeps its old forms', () => {
  assert.equal(fn('refreshCheck')(INBOX, 'mac'), REFRESH);
  assert.equal(fn('checkCommand')(INBOX, 'mac'), `cat in/box/chain-flow 2>/dev/null; ${CHECK}; ${REFRESH}; exit 0`);
  assert.equal(R.pushCommand(INBOX, 'mac'),
    'mkdir -p in/box && cat > in/box/mac.json.part && mv in/box/mac.json.part in/box/mac.json; rc=$?; cat in/box/chain-flow 2>/dev/null; exit $rc', 'FLW-T19 string');
  assert.doesNotMatch(R.pushCommand(INBOX, 'mac', { watch: true, ext: 'sys' }), /refresh/, 'the T-0158 form has no stamp read');
  const p = R.pushCommand(INBOX, 'mac', { watch: true, ext: 'sys', refresh: true });
  assert.ok(p.startsWith(`${READ}; `), `the stamp read is the first thing: ${p}`);
  assert.ok(p.indexOf(READ) < p.indexOf('mkdir -p') && p.indexOf(READ) < p.indexOf('cat > in/box/mac.sys.part'), 'read before the write');
  const print = 'case "$r" in';
  assert.ok(p.indexOf(CHECK) >= 0 && p.indexOf(print) > p.indexOf(CHECK), 'the print comes after CHECK');
  assert.ok(p.endsWith('exit $rc'));
});

test('SYS-T18 c under real sh: only an all-digit stamp prints, 20 digits are cut to 16, odd inbox names run nothing extra', () => {
  const refreshCheck = fn('refreshCheck'), checkCommand = fn('checkCommand');
  const root = mkdtempSync(join(tmpdir(), 'sys-t12-sh-'));
  const sh = (cmd, input = '') => spawnSync('sh', ['-c', cmd], { cwd: root, encoding: 'utf8', input });
  const box = join(root, 'in', 'box');
  mkdirSync(box, { recursive: true });
  const stamp = (s) => writeFileSync(join(box, 'refresh-mac'), s);
  const out = () => { const r = sh(refreshCheck(INBOX, 'mac')); assert.equal(r.status, 0, r.stderr); return r.stdout; };
  assert.equal(out(), '', 'no stamp file: no line');
  stamp(String(STAMP)); assert.equal(out(), `\nrefresh ${STAMP}\n`, 'digits');
  stamp(`${STAMP}\n`); assert.equal(out(), `\nrefresh ${STAMP}\n`, 'one line as the desk writes it');
  stamp('17663abc'); assert.equal(out(), '', 'letters');
  stamp('12345678901234567890'); assert.equal(out(), '\nrefresh 1234567890123456\n', '20 digits cut to 16');
  stamp('17663 12345'); assert.equal(out(), '', 'a space');
  stamp(''); assert.equal(out(), '', 'empty');

  // checkCommand writes nothing; it answers flow word, then the stamp.
  writeFileSync(join(box, 'chain-flow'), 'medium\n');
  stamp(String(STAMP));
  const before = readdirSync(box).sort();
  const c = sh(checkCommand(INBOX, 'mac'));
  assert.equal(c.status, 0, c.stderr);
  assert.equal(c.stdout, `medium\n\nrefresh ${STAMP}\n`);
  assert.deepEqual(readdirSync(box).sort(), before, 'the check writes nothing');
  assert.deepEqual(R.parseReply(c.stdout), { flow: 'medium', watching: false, refresh: STAMP });

  // the refresh push writes the file and echoes the stamp it read before the write
  const p = sh(R.pushCommand(INBOX, 'mac', { watch: true, ext: 'sys', refresh: true }), '{"s":1}');
  assert.equal(p.status, 0, p.stderr);
  assert.equal(readFileSync(join(box, 'mac.sys'), 'utf8'), '{"s":1}');
  assert.equal(p.stdout, `medium\n\nrefresh ${STAMP}\n`);

  // an inbox name with a space and a ; is one folder; nothing else runs
  const odd = 'in box;touch PWNED';
  mkdirSync(join(root, odd));
  writeFileSync(join(root, odd, 'refresh-mac'), '42');
  for (const cmd of [refreshCheck(odd, 'mac'), checkCommand(odd, 'mac')]) {
    const r = sh(cmd);
    assert.equal(r.status, 0, r.stderr);
    assert.ok(r.stdout.endsWith('\nrefresh 42\n'), `the stamp in the odd folder is read: ${JSON.stringify(r.stdout)}`);
  }
  const q = sh(R.pushCommand(odd, 'mac', { watch: true, ext: 'sys', refresh: true }), '{"q":1}');
  assert.equal(q.status, 0, q.stderr);
  assert.ok(q.stdout.endsWith('\nrefresh 42\n'));
  assert.deepEqual(readdirSync(root).sort(), ['in', odd].sort(), 'nothing extra ran in the folder');
  assert.deepEqual(readdirSync(join(root, odd)).sort(), ['mac.sys', 'refresh-mac']);
});

// ---- d ----
test('SYS-T18 d parseReply: a refresh line gives a Number; no such line gives exactly { flow, watching }', () => {
  assert.deepEqual(R.parseReply(`medium\n\nrefresh ${STAMP}\n`), { flow: 'medium', watching: false, refresh: STAMP });
  assert.deepEqual(R.parseReply(`advanced\n\nwatching\n\nrefresh 5\n`), { flow: 'advanced', watching: true, refresh: 5 });
  assert.deepEqual(R.parseReply('refresh 1234567890123456'), { flow: null, watching: false, refresh: 1234567890123456 });
  for (const bad of ['medium\n', 'medium\n\nwatching\n', 'refresh 12345678901234567\n', 'refresh abc\n', 'refresh \n', 'xrefresh 5\n', 'refresh 5x\n', 'refresh -5\n']) {
    const r = R.parseReply(bad);
    assert.deepEqual(Object.keys(r).sort(), ['flow', 'watching'], `no refresh key for ${JSON.stringify(bad)}`);
  }
  assert.equal(typeof R.parseReply('refresh 7').refresh, 'number');
});

// ---- e ----
test('SYS-T18 e nobody watching, no stamp: a .sys push at start, then one each 60 s; payload-free checks every 10 s between', async () => {
  const r = rig();
  await r.clock.advance(125_000);
  r.h.stop();
  assert.deepEqual(r.desk.at('push'), [0, 60_000, 120_000], 'first push at once, then each 60 s');
  assert.deepEqual(r.desk.at('check'), [10, 20, 30, 40, 50, 70, 80, 90, 100, 110].map((s) => s * 1000), 'one check on each other tick');
  assert.equal(r.desk.of('watch').length, 0, 'the checks are checkCommand, not the T-0158 watchCommand');
  assert.ok(r.desk.of('check').every((c) => c.input == null || c.input === ''), 'checks carry no payload');
  assert.equal(r.samples.n, 3, 'a sample only for a push');
  for (const c of r.desk.of('push')) {
    assert.equal(c.command, R.pushCommand(INBOX, 'mac', { watch: true, ext: 'sys', refresh: true }));
    assert.deepEqual(Object.keys(JSON.parse(c.input)).sort(), ['at', 'machine', 'system', 'usage']);
  }
  assert.equal(r.h.state().lastPushAt, START + 120_000);
});

// ---- f ----
test('SYS-T18 f a new stamp is pushed within one tick and only once; a newer stamp pushes again', async () => {
  const r = rig();
  await r.clock.advance(25_000);
  r.desk.stamp = STAMP;
  await r.clock.advance(60_000); // to 85 s
  assert.deepEqual(r.desk.at('push'), [0, 30_000], 'the tick after the stamp pushes, later ticks do not');
  const push = r.desk.of('push')[1].command;
  assert.ok(push.indexOf('refresh-mac') >= 0 && push.indexOf('refresh-mac') < push.indexOf('cat >'), 'the stamp read comes before "cat >"');
  assert.equal(r.h.state().served, STAMP);
  r.desk.stamp = STAMP + 1;
  await r.clock.advance(10_000); // to 95 s; tick at 90: also due by time (30 + 60)
  r.desk.stamp = STAMP + 2; // at 95 s, before the tick it targets
  await r.clock.advance(10_000); // to 105 s; tick at 100: due only by the newer stamp
  r.h.stop();
  assert.deepEqual(r.desk.at('push'), [0, 30_000, 90_000, 100_000]);
  assert.equal(r.h.state().served, STAMP + 2);
});

test('SYS-T18 f (A3) a push reply WITHOUT a refresh line still serves the stamp its check saw: the next 5 ticks push nothing', async () => {
  const r = rig();
  r.desk.echo = false;
  await r.clock.advance(25_000);
  r.desk.stamp = STAMP;
  await r.clock.advance(5_000); // tick at 30: check sees the stamp, push answers with no refresh line
  assert.deepEqual(r.desk.at('push'), [0, 30_000]);
  assert.equal(r.h.state().served, STAMP, 'served = the stamp the check saw');
  await r.clock.advance(50_000); // ticks 40, 50, 60, 70, 80
  r.h.stop();
  assert.deepEqual(r.desk.at('push'), [0, 30_000], 'no push in the next 5 ticks');
  assert.deepEqual(r.desk.at('check').filter((t) => t > 30_000), [40_000, 50_000, 60_000, 70_000, 80_000]);
});

// ---- g ----
test('SYS-T18 g a failed push changes nothing: the next tick pushes again, the stamp stays unserved, one error text is logged once', async () => {
  const r = rig();
  await r.clock.advance(55_000);
  const down = 'ssh exit 255: connect to host Qserver_IP port 22: Network is unreachable';
  r.desk.down = down;
  await r.clock.advance(30_000); // ticks 60, 70, 80 fail
  r.desk.down = null;
  await r.clock.advance(5_000); // tick at 90 succeeds
  assert.deepEqual(r.desk.at('push'), [0, 60_000, 70_000, 80_000, 90_000], 'each tick after a failed push is a push, not a check');
  assert.equal(r.h.state().lastPushAt, START + 90_000);
  assert.equal(r.logs.filter((l) => l.includes('Network is unreachable')).length, 1, `logged once: ${JSON.stringify(r.logs)}`);

  r.desk.stamp = STAMP;
  r.desk.failPushes = 1;
  await r.clock.advance(10_000); // tick 100: check sees the stamp, the push fails
  assert.notEqual(r.h.state().served, STAMP, 'a failed push serves nothing');
  await r.clock.advance(10_000); // tick 110: the check still sees it, the push goes through
  assert.equal(r.h.state().served, STAMP);
  await r.clock.advance(30_000); // ticks 120, 130, 140
  r.h.stop();
  assert.deepEqual(r.desk.at('push').filter((t) => t > 90_000), [100_000, 110_000]);
});

// ---- h ----
test('SYS-T18 h a watcher without --watch-push adds no push; with watchPush true every tick pushes (SYS-T7 c rule)', async () => {
  const a = rig();
  a.desk.watching = true;
  await a.clock.advance(65_000);
  a.h.stop();
  assert.deepEqual(a.desk.at('push'), [0, 60_000], 'watching alone pushes nothing extra');

  const b = rig({ watchPush: true });
  b.desk.watching = true;
  await b.clock.advance(65_000);
  b.h.stop();
  const at = b.desk.at('push');
  assert.ok(at.length >= 6, `pushes while watched: ${at}`);
  assert.ok(at.slice(1).every((t, i) => t - at[i] === 10_000), `one push each tick: ${at}`);
});

// ---- i ----
test('SYS-T18 i samplerGapMs keeps a 60 s push inside the gap; a darwin sampler with it does not restart and carries net', async () => {
  const gap = fn('samplerGapMs');
  assert.ok(gap(60_000) >= 150_000, `gap ${gap(60_000)}`);
  assert.equal(gap(100_000), 250_000, '2.5 x the push period above the floor');
  const run = async (maxGapMs) => {
    let t = START; const waits = [];
    const s = createSampler({ platform: 'darwin', exec: macExec(), os: macOs(), now: () => t, wait: async (ms) => { waits.push(ms); }, maxGapMs });
    await s.sample(); t += 61_000;
    return { waits, second: await s.sample() };
  };
  const ok = await run(gap(60_000));
  assert.deepEqual(ok.waits, [500], 'the second sample does not wait 500 ms again');
  assert.ok(ok.second.net && ok.second.net.rx >= 0 && ok.second.net.tx >= 0, 'the second sample carries net');
  const old = await run(60_000); // why: the T-0158 default restarts on a 61 s gap
  assert.deepEqual(old.waits, [500, 500]);
});

// ---- j ----
test('SYS-T18 j Mac payload: raw sampler output and cleanSystem output hold the numbers, no "/Users/", no argument text', async () => {
  let t = START;
  const sampler = createSampler({ platform: 'darwin', exec: macExec(), os: macOs(), now: () => t, wait: async () => {}, maxGapMs: 150_000 });
  await sampler.sample(); t += 10_000;
  const p = await R.onePayload({ machine: 'mac', printSys: true, sampler, readUsage: async () => [], now: () => t });
  const raw = p.system;
  const rawText = JSON.stringify(raw);
  assert.doesNotMatch(rawText, /\/Users\//, 'raw: no home path');
  assert.doesNotMatch(rawText, /zzzsecret|--api-key/, 'raw: no argument text');
  const cmds = [...(raw.top ?? []), ...(raw.procs ?? [])].map((x) => x.cmd);
  assert.ok(cmds.length >= 4, `raw rows: ${cmds.length}`);
  for (const c of cmds) assert.doesNotMatch(c, /\s-|=|\//, `raw cmd is a name only: ${c}`);

  const s = cleanSystem(raw, { topN: 10 });
  assert.equal(typeof s.cpu, 'number');
  assert.equal(s.mem.total, 17179869184);
  assert.ok(s.mem.used > 0 && s.mem.used <= s.mem.total);
  assert.deepEqual(s.load, [2.5, 2.25, 2]);
  assert.ok(s.swap && s.swap.total > 0, 'swap');
  assert.ok(s.disk?.some((d) => d.mount === '/'), 'disk row /');
  assert.equal(s.uptime, 93784);
  assert.equal(s.perCore.length, s.cores);
  assert.equal(s.cores, 8);
  assert.ok(s.top.length >= 1 && s.top.length <= 10);
  assert.ok(s.top.every((x, i) => i === 0 || s.top[i - 1].cpu >= x.cpu), 'top sorted by cpu');
  const text = JSON.stringify(s);
  assert.doesNotMatch(text, /\/Users\/|zzzsecret|--api-key/);

  // Mac has no /proc: a procRoot that does not exist changes nothing
  const one = async (extra) => {
    let u = START;
    const x = createSampler({ platform: 'darwin', exec: macExec(), os: macOs(), now: () => u, wait: async () => {}, maxGapMs: 150_000, ...extra });
    await x.sample(); u += 10_000; return x.sample();
  };
  assert.deepEqual(await one({ procRoot: join(tmpdir(), 'sys-t12-no-proc-here') }), await one({}));
});

// ---- k ----
test('SYS-T18 k --sys-push 3 with --sys-every 10 gives sysPush 10000; --watch-push gives true', () => {
  const o = R.parseArgs(['--sys-push', '3', '--sys-every', '10']);
  assert.equal(o.sysEvery, 10_000);
  assert.equal(o.sysPush, 10_000);
  assert.equal(R.parseArgs(['--watch-push']).watchPush, true);
  assert.equal(R.parseArgs(['--sys-every', '20', '--sys-push', '45']).sysPush, 45_000);
});

// ---- l (review r1, finding 2) ----
test('SYS-T18 l watchPush and a viewer: a failed push (ssh error) sets watching false; the next ticks are checks, not pushes', async () => {
  const r = rig({ watchPush: true });
  r.desk.watching = true;
  await r.clock.advance(5_000); // push at 0 answers "watching"
  r.desk.down = 'ssh exit 255: Network is unreachable';
  await r.clock.advance(30_000); // ticks 10 (push fails), 20, 30
  r.desk.down = null;
  r.h.stop();
  assert.deepEqual(r.desk.at('push'), [0, 10_000], `one failed push, then no push without a check: ${r.desk.at('push')}`);
  assert.deepEqual(r.desk.at('check'), [20_000, 30_000], 'the ticks after the failure are checks');
  assert.equal(r.h.state().watching, false);
});

test('SYS-T18 l watchPush and a viewer: a sampler throw also sets watching false; the next tick checks before it pushes', async () => {
  const r = rig({ watchPush: true });
  r.desk.watching = true;
  r.samples.throwAt.add(10_000);
  await r.clock.advance(25_000); // push at 0; tick 10: the sample throws; tick 20
  r.h.stop();
  assert.deepEqual(r.desk.at('check'), [20_000], `a check at 20 s: ${r.desk.at('check')}`);
  assert.deepEqual(r.desk.at('push'), [0, 20_000], 'the check said watching, so tick 20 pushes after it');
});

// ---- m (review r1, finding 5) ----
test('SYS-T18 m a refresh push that keeps failing while checks work logs one failed line, no back/failed flip each tick', async () => {
  const r = rig();
  await r.clock.advance(25_000);
  const sysLines = (from) => r.logs.slice(from).filter((l) => !/agents/.test(l));
  const before = r.logs.length;
  r.desk.stamp = STAMP;
  r.desk.failPushes = 4;
  await r.clock.advance(40_000); // ticks 30, 40, 50 (check ok, push fails), 60 (due by time, push fails)
  assert.deepEqual(r.desk.at('push').filter((t) => t > 0), [30_000, 40_000, 50_000, 60_000]);
  const during = sysLines(before);
  assert.equal(during.length, 1, `one line for one outage: ${JSON.stringify(during)}`);
  assert.match(during[0], /Connection reset/);
  const mark = r.logs.length;
  await r.clock.advance(30_000); // tick 70: good push; ticks 80, 90: checks
  r.h.stop();
  assert.equal(r.h.state().served, STAMP);
  assert.ok(sysLines(mark).length <= 1, `at most one back line after the good push: ${JSON.stringify(sysLines(mark))}`);
});

// ---- n (review r1, finding 7 + security 2) ----
const UPD_FILES = ['src/mac-reporter.mjs', 'src/collector.mjs', 'src/flow-chain.mjs', 'src/chain-flow.mjs', 'src/system.mjs', 'src/claude-usage-read.mjs', 'src/repos.mjs', 'public/chainflow.js', 'src/stage.mjs', 'src/connectors-contract.mjs']; // T-0425: ten; FLW-T58 f holds the list against the imports
function updateRun(hostname) {
  const root = mkdtempSync(join(tmpdir(), 'sys-t12-upd-'));
  const bin = join(root, 'bin'), remote = join(root, 'remote'), work = join(root, 'work'), tmpd = join(root, 'tmpd');
  for (const d of [bin, remote, work, tmpd, join(work, 'src'), join(work, 'public')]) mkdirSync(d, { recursive: true });
  for (const f of UPD_FILES) {
    const base = f.split('/').pop();
    writeFileSync(join(remote, base), f === 'src/mac-reporter.mjs' ? 'console.log(JSON.stringify({system:{mem:{total:1}}}));\n' : `// new ${f}\n`);
    writeFileSync(join(work, f), f === 'src/mac-reporter.mjs' ? "console.log('{}') // host: opt('host', 'old-desk'),\n" : `// old ${f}\n`);
  }
  writeFileSync(join(bin, 'scp'), '#!/usr/bin/env bash\nsrc="${2#*:}"; cp "$REMOTE/$(basename "$src")" "${3}"\n');
  // ssh stub: logs its argv; -G prints a config with the hostname the test gives (never a real lookup)
  writeFileSync(join(bin, 'ssh'), '#!/usr/bin/env bash\necho "$@" >> "$SSH_LOG"\nif [ "$1" = "-G" ]; then echo "user someone"; echo "hostname $FAKE_HN"; echo "port 22"; fi\nexit 0\n');
  for (const b of ['scp', 'ssh']) chmodSync(join(bin, b), 0o755);
  const sshLog = join(root, 'ssh.log');
  const r = spawnSync('bash', [join(ROOT, 'scripts', 'mac-reporter-update.sh'), 'h', 'd'], { cwd: work, encoding: 'utf8',
    env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, REMOTE: remote, SSH_LOG: sshLog, FAKE_HN: hostname, TMPDIR: tmpd } });
  let ssh = ''; try { ssh = readFileSync(sshLog, 'utf8'); } catch { /* never called */ }
  return { status: r.status, text: `${r.stdout}\n${r.stderr}`, ssh };
}
const ip = (...p) => p.join('.'); // built here, so no address literal sits in any file
const WARN = /warn|private|\bLAN\b/i;

test('SYS-T18 n the update script asks ssh -G for the host the reporter uses, not only $1', () => {
  const r = updateRun(ip(203, 0, 113, 7));
  assert.equal(r.status, 0, r.text);
  assert.match(r.ssh, /^-G old-desk\b/m, `ssh -G calls: ${JSON.stringify(r.ssh)}`);
});

test('SYS-T18 n the update script warns or fails on a 10/8, 172.16/12 or 192.168/16 hostname and stays quiet on a public one', () => {
  for (const hn of [ip(10, 1, 2, 3), ip(172, 16, 0, 9), ip(172, 31, 255, 1), ip(192, 168, 50, 9)]) {
    const r = updateRun(hn);
    assert.ok(r.status !== 0 || WARN.test(r.text), `no warning for ${hn}: ${r.text}`);
  }
  for (const hn of [ip(203, 0, 113, 7), ip(172, 32, 0, 9), ip(11, 1, 2, 3)]) {
    const r = updateRun(hn);
    assert.equal(r.status, 0, r.text);
    assert.doesNotMatch(r.text, WARN, `a public address gives no warning: ${hn}`);
  }
  const text = readFileSync(join(ROOT, 'scripts', 'mac-reporter-update.sh'), 'utf8');
  assert.doesNotMatch(text, /\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/, 'no address literal in the script');
});

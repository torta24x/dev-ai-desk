// SYS-T7 [sev:high] Dev Desk T-0158 W3: the Mac reporter sends system numbers only while a viewer watches the desk.
// Owner words (2026-12-21): "dev desk upgrade for mac , qserver status like htop , btop , pending"
// Owner words (2026-12-21): "refresh rate should be 10s only when someone is watching the page also disaply current accpunt usage (claude)and details what has consume max token ,every 10s"
// SYS-T7 a  pushCommand default is byte-identical to today; the watch form holds CHECK and the .sys dest; watchCommand exact, no cat >; CHECK runs in bash.
// SYS-T7 b  parseReply: word + watching; word with no final newline + watching; empty flow file + watching; word only; the loop writes the word.
// SYS-T7 c  runLoops (fake ssh, fake clock): no sys push while not watching; pushes while watching; stops after; hung watch and .sys ssh killed at 20 s; agents push alive at 60 s not killed.
// SYS-T7 d  the sys payload has no agents, no prompt, no token-like text, no command arguments; the agents payload has no system while the loop is on.
// SYS-T7 e  --sys-every 0: no watch loop, system back in the agents payload.
// SYS-T7 f  --accounts unset: no file, keychain or reader touch, usage []; set: one read per 60 s, failure = not readable, rows pass through.
// SYS-T7 g  onePayload: --print carries system.mem.total > 0 with default flags; --once carries no system; --print-sys is one sys payload.
// SYS-T7 h  (fix r1) inbox and machine are single-quoted in every remote command when not plain; a space and a ; in the path run nothing extra.
// SYS-T7 i  (fix r1, C1) CHECK reads the window from the flag file; empty or not digits = 30.
// SYS-T7 j  (fix r1) readUsage never blocks the sys push: pushes go on with the last known rows; one read in flight.
// SYS-T7 k  (fix r1) two accounts with no distinct keychain item: only the first reads the default item; the rest say not readable.
// SYS-T7 l  (fix r1) one kill mechanism: the kill timer ends with the call; sshRunner never kills on its own; stop() ends the loops at once.
// Δ 2026-12-21 (T-0171, owner: "use public ip only for qserver information transmission, make this as a service on mac to check and
// send at lower frequency lets say 1 min with manual refresh option on dev desk"): re-pins in c, f, j (watchPush opt-in, one push
// at start, checkCommand is the idle check). The new cadence itself is pinned in SYS-T18.
//
// Seam this file pins (plan r3 section 8 W3 leaves the shapes open; these match the W3 builder's exports):
// - runLoops({ ssh, now, sleep, sampler, snapshot, readUsage, opts, log }) -> { stop() }.
//   opts (parseArgs shape, times in ms): { machine, inbox, every, sysEvery (0 = off), flowFile }.
// - ssh(command, { input, killMs, signal }) -> Promise of { err, out }. The kill comes from runLoops (signal);
//   the fake also honours a timeoutMs if the runner ever passes one.
// - snapshot(extra): system is in the result only when extra.sampler is given (the real snapshot rule).
// - makeReadUsage({ accounts, keychain, readFile, exists, load, now, usageMs }) and parseAccounts(text, home).
// - onePayload(opts) with opts { print | once | printSys, sysEvery, projectsDir, tasksDir, flowFile, machine, sampler }.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, utimesSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { chmodSync, readdirSync } from 'node:fs';
import * as R from '../src/mac-reporter.mjs';
import { createSampler } from '../src/system.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const fx = (n) => readFileSync(join(HERE, 'fixtures', n), 'utf8');
const START = Date.parse('2026-12-21T10:00:00Z');
const INBOX = 'in/box';
// Δ 2026-12-21 (T-0158 fix r1, C1): the window in seconds is the CONTENT of <inbox>/watching; empty or not digits = 30.
const CHECK = `w=$(head -c 12 ${INBOX}/watching 2>/dev/null); case "$w" in ''|*[!0-9]*) w=30;; esac; [ $(( $(date +%s) - $(stat -c %Y ${INBOX}/watching 2>/dev/null || echo 0) )) -lt "$w" ] && { echo; echo watching; }`;
const TOKENISH = /sk-ant-|bearer\s|accesstoken|refreshtoken|"token"|oauth/i;
const SECRET_PROMPT = 'Fix the bill page sk-ant-oat01-FAKEFAKEFAKE please';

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

// The QServer side as the reporter sees it: answers like the real commands, records every call with fake times.
function fakeDesk(clock, { watching = false, flow = 'medium' } = {}) {
  const st = { watching, flow, hang: null, calls: [] };
  const watchCmd = typeof R.watchCommand === 'function' ? R.watchCommand(INBOX) : '\0none';
  // Δ 2026-12-21 (T-0171, owner: "use public ip only for qserver information transmission, make this as a service on mac to check and send at lower frequency lets say 1 min with manual refresh option on dev desk"): the idle check is now checkCommand (watch mark + refresh stamp);
  // old: only watchCommand counted as 'watch'; new: checkCommand counts as 'watch' too.
  const checkCmd = typeof R.checkCommand === 'function' ? R.checkCommand(INBOX, 'mac') : '\0none';
  st.ssh = (a, b) => {
    const o = typeof a === 'string' ? { ...(b ?? {}), command: a } : { ...(a ?? {}) };
    const command = String(o.command ?? o.cmd ?? '');
    const kind = command === watchCmd || command === checkCmd ? 'watch' : command.includes(`${INBOX}/mac.sys`) ? 'sys' : command.includes(`${INBOX}/mac.json`) ? 'agents' : 'other';
    const raw = o.input ?? o.stdin ?? null;
    const call = { kind, command, input: raw == null ? null : String(raw), startedAt: clock.now(), endedAt: null, killedAt: null };
    st.calls.push(call);
    return new Promise((resolve) => {
      const finish = (res) => { if (call.endedAt != null) return; call.endedAt = clock.now(); resolve(res); };
      const kill = () => { if (call.endedAt != null) return; call.killedAt = clock.now(); finish({ code: null, status: null, out: '', stdout: '', flow: '', err: 'ssh killed', stderr: 'killed', killed: true }); };
      if (o.signal) { if (o.signal.aborted) return kill(); o.signal.addEventListener('abort', kill, { once: true }); }
      const tmo = Number(o.timeoutMs ?? o.timeout);
      if (tmo > 0) clock.sleep(tmo).then(kill);
      if (st.hang === kind) { st.hang = null; return; } // this one never answers by itself
      const wordPart = st.flow == null ? '' : `${st.flow}\n`;
      const out = kind === 'other' ? '' : wordPart + (st.watching && kind !== 'agents' ? '\nwatching\n' : '');
      finish({ code: 0, status: 0, out, stdout: out, flow: out, err: null, stderr: '' });
    });
  };
  st.of = (kind) => st.calls.filter((c) => c.kind === kind);
  st.payloads = (kind) => st.of(kind).filter((c) => c.input != null).map((c) => JSON.parse(c.input));
  return st;
}

// A Mac for the sampler: documented command formats, invented values (test/fixtures/reporter/, ps from test/fixtures/system/).
function macSampler(clock, counter = { n: 0 }) {
  let net = 0;
  const exec = async (file, args = []) => {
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
  let tick = 0;
  const os = {
    cpus: () => { tick++; return Array.from({ length: 8 }, () => ({ model: 'm', speed: 1, times: { user: 100 * tick, nice: 0, sys: 50 * tick, idle: 300 * tick, irq: 0 } })); },
    totalmem: () => 17179869184, freemem: () => 4294967296, loadavg: () => [2.5, 2.25, 2], uptime: () => 93784,
  };
  const inner = createSampler({ platform: 'darwin', exec, os, now: clock.now, wait: async () => {} });
  return { sample: async () => { counter.n++; return inner.sample(); } };
}

function fakeSnapshot(clock) {
  return async (a, b) => {
    const o = (b ?? (a && typeof a === 'object' ? a : null)) ?? {};
    const snap = { machine: o.machine ?? 'mac', at: clock.now(), chainFlow: null,
      agents: [{ id: 'a1', session: 's1', kind: 'lead', project: 'App', model: 'claude-opus-5-5', title: 'Bills', ask: 'Fix the bill page', prompt: SECRET_PROMPT, state: 'active', started: 1, last: 2, machine: 'mac' }] };
    if (o.sampler) snap.system = await o.sampler.sample();
    return snap;
  };
}

// Δ 2026-12-21 (T-0171, owner: "use public ip only for qserver information transmission, make this as a service on mac to check and send at lower frequency lets say 1 min with manual refresh option on dev desk"): watchPush opt-in.
// old: a watcher always gave a push each tick; new: only with --watch-push (watchPush true), default false.
function rig({ watching = false, sysEvery = 10, usageRows = [], flow = 'medium', watchPush = false } = {}) {
  const clock = fakeClock(START);
  const desk = fakeDesk(clock, { watching, flow });
  const samples = { n: 0 }, usageCalls = [];
  const dir = mkdtempSync(join(tmpdir(), 'sys-t7-'));
  const flowFile = join(dir, 'hooks', 'chain-flow');
  const ROW = { label: 'Mac company', machine: 'mac', fiveHour: { pct: 12, resetsAt: START + 3_600_000 }, week: { pct: 40, resetsAt: null }, at: START, note: null };
  const readUsage = async (...args) => { usageCalls.push({ at: clock.now(), args }); return usageRows === 'row' ? [ROW] : usageRows; };
  const logs = [];
  const opts = { machine: 'mac', host: 'h', inbox: INBOX, every: 30_000, sysEvery: sysEvery * 1000, watchPush, flowFile, projectsDir: dir, tasksDir: dir };
  let handle;
  return {
    clock, desk, samples, usageCalls, ROW, flowFile, logs,
    start() {
      handle = R.runLoops({ ssh: desk.ssh, now: clock.now, sleep: clock.sleep, sampler: macSampler(clock, samples), snapshot: fakeSnapshot(clock),
        readUsage, opts, log: (...m) => logs.push(m.join(' ')) });
      Promise.resolve(handle).catch(() => {});
    },
    stop() { try { handle?.stop?.(); } catch { /* none */ } },
  };
}

// ---- a ----
test('SYS-T7 a pushCommand default is byte-identical to today; the watch form adds CHECK before exit $rc and writes .sys', () => {
  assert.equal(R.pushCommand(INBOX, 'mac'),
    'mkdir -p in/box && cat > in/box/mac.json.part && mv in/box/mac.json.part in/box/mac.json; rc=$?; cat in/box/chain-flow 2>/dev/null; exit $rc');
  const w = R.pushCommand(INBOX, 'mac', { watch: true, ext: 'sys' });
  for (const piece of ['mkdir -p in/box', 'cat > in/box/mac.sys.part', 'mv in/box/mac.sys.part in/box/mac.sys', 'cat in/box/chain-flow 2>/dev/null', CHECK]) assert.ok(w.includes(piece), piece);
  assert.ok(w.endsWith('exit $rc'), w);
  assert.ok(w.indexOf(CHECK) < w.lastIndexOf('exit $rc'));
  assert.ok(!w.includes('mac.json'), 'the sys push never touches mac.json');
});

test('SYS-T7 a watchCommand is payload-free and exact', () => {
  assert.equal(typeof R.watchCommand, 'function', 'watchCommand exported');
  const c = R.watchCommand(INBOX);
  assert.equal(c, `cat in/box/chain-flow 2>/dev/null; ${CHECK}; exit 0`);
  assert.ok(!c.includes('cat >'), 'reads only');
});

test('SYS-T7 a CHECK in bash: a fresh watching file prints watching after the flow word; an old or missing one prints only the word', () => {
  assert.equal(typeof R.watchCommand, 'function', 'watchCommand exported');
  const root = mkdtempSync(join(tmpdir(), 'sys-t7-check-'));
  const box = join(root, 'in', 'box');
  mkdirSync(box, { recursive: true });
  writeFileSync(join(box, 'chain-flow'), 'advanced'); // no final newline, as an editor may leave it
  const sh = () => spawnSync('bash', ['-c', R.watchCommand('in/box')], { cwd: root, encoding: 'utf8' });
  let r = sh();
  assert.equal(r.status, 0); assert.equal(r.stdout, 'advanced');
  writeFileSync(join(box, 'watching'), '');
  r = sh();
  assert.equal(r.status, 0); assert.equal(r.stdout, 'advanced\nwatching\n');
  const old = new Date(Date.now() - 60_000); utimesSync(join(box, 'watching'), old, old);
  r = sh();
  assert.equal(r.status, 0); assert.equal(r.stdout, 'advanced');
});

// ---- b ----
test('SYS-T7 b parseReply reads the flow word and the watching line on separate lines', () => {
  assert.equal(typeof R.parseReply, 'function', 'parseReply exported');
  assert.deepEqual(R.parseReply('medium\n\nwatching\n'), { flow: 'medium', watching: true });
  assert.deepEqual(R.parseReply('advanced\nwatching\n'), { flow: 'advanced', watching: true }); // word file with no final newline
  assert.deepEqual(R.parseReply('\nwatching\n'), { flow: null, watching: true }); // empty flow file
  assert.deepEqual(R.parseReply('medium\n'), { flow: 'medium', watching: false });
  assert.deepEqual(R.parseReply('advanced'), { flow: 'advanced', watching: false });
  assert.deepEqual(R.parseReply(''), { flow: null, watching: false });
  assert.deepEqual(R.parseReply('advancedwatching\n'), { flow: null, watching: false }, 'glued text is neither');
  assert.deepEqual(R.parseReply('fast\nwatching now\n'), { flow: null, watching: false }, 'only exact lines count');
  assert.deepEqual(R.parseReply('watching\nmedium\n'), { flow: 'medium', watching: true }, 'order free');
});

test('SYS-T7 b the watch loop writes the word through parseReply when the reply also says watching', async () => {
  const r = rig({ watching: true, flow: 'advanced' });
  r.start();
  await r.clock.advance(15_000);
  r.stop();
  assert.ok(existsSync(r.flowFile), 'flow file written');
  assert.equal(readFileSync(r.flowFile, 'utf8'), 'advanced\n');
});

// ---- c ----
// Δ 2026-12-21 (T-0171, owner: "use public ip only for qserver information transmission, make this as a service on mac to check and send at lower frequency lets say 1 min with manual refresh option on dev desk"):
// runs with watchPush true (the T-0158 rule is now opt-in). The first .sys push at start is unconditional:
// old: 0 sys pushes and 0 samples in the first 35 s without a viewer; new: exactly 1 (at start) and 1 sample.
// old: gaps over every sys push; new: gaps over the pushes made after the viewer came (the start push is 40 s before them).
test('SYS-T7 c no sys push while nobody watches; pushes every tick while watching; stops after a reply without watching', async () => {
  const r = rig({ watching: false, watchPush: true });
  r.start();
  await r.clock.advance(35_000);
  assert.equal(r.desk.of('sys').length, 1, 'no sys push without a viewer, past the one at start (T-0171)');
  assert.equal(r.desk.of('sys')[0].startedAt, START, 'the one push is the start push');
  assert.ok(r.desk.of('watch').length >= 3, `watch checks: ${r.desk.of('watch').length}`);
  assert.ok(r.desk.of('watch').every((c) => c.input == null || c.input === ''), 'the watch check carries no payload');
  assert.equal(r.samples.n, 1, 'no system sample without a viewer, past the start push (T-0171)');

  r.desk.watching = true;
  const cameAt = r.clock.now();
  await r.clock.advance(30_000);
  const watched = r.desk.of('sys').filter((c) => c.startedAt > cameAt);
  const during = watched.length;
  assert.ok(during >= 2, `sys pushes while watching: ${during}`);
  const gaps = watched.slice(1).map((c, i) => c.startedAt - watched[i].startedAt);
  assert.ok(gaps.every((g) => g >= 5_000 && g <= 10_000), `sys push gaps ${gaps}`);

  r.desk.watching = false;
  await r.clock.advance(10_000); // one reply without watching
  const after = r.desk.of('sys').length, watchesBefore = r.desk.of('watch').length;
  await r.clock.advance(40_000);
  r.stop();
  assert.equal(r.desk.of('sys').length, after, 'no more sys pushes after the viewer left');
  assert.ok(r.desk.of('watch').length >= watchesBefore + 3, 'back to the payload-free check');
});

test('SYS-T7 c a hung watch ssh is killed at 20 s, nothing else starts meanwhile, and the next tick runs', async () => {
  const r = rig({ watching: false });
  r.desk.hang = 'watch';
  r.start();
  // Δ 2026-12-21 (T-0171, owner: "use public ip only for qserver information transmission, make this as a service on mac to check and send at lower frequency lets say 1 min with manual refresh option on dev desk"): the first tick is now the
  // unconditional .sys push, so the first check starts at 10 s and its kill comes at 30 s. old: advance 25_000; new: 35_000.
  await r.clock.advance(35_000);
  const [hung] = r.desk.of('watch');
  assert.ok(hung, 'a watch call started');
  assert.equal(hung.killedAt, hung.startedAt + 20_000, `killed at ${hung.killedAt - START}`);
  assert.equal(r.desk.of('watch').filter((c) => c !== hung && c.startedAt < hung.killedAt).length, 0, 'one ssh in flight per loop');
  await r.clock.advance(15_000);
  r.stop();
  assert.ok(r.desk.of('watch').some((c) => c.startedAt > hung.killedAt && c.endedAt != null && c.killedAt == null), 'next tick ran and answered');
});

test('SYS-T7 c a hung .sys push is killed at 20 s', async () => {
  const r = rig({ watching: true });
  r.desk.hang = 'sys';
  r.start();
  await r.clock.advance(45_000);
  r.stop();
  const [hung] = r.desk.of('sys');
  assert.ok(hung, 'a sys push started');
  assert.equal(hung.killedAt, hung.startedAt + 20_000);
  assert.ok(r.desk.of('sys').some((c) => c.startedAt >= hung.killedAt), 'a later sys push ran');
});

test('SYS-T7 c an agents push still alive at 60 s is not killed (120 s for up to 8 MB); the watch loop goes on meanwhile', async () => {
  const r = rig({ watching: false });
  r.desk.hang = 'agents';
  r.start();
  await r.clock.advance(60_000);
  const [hung] = r.desk.of('agents');
  assert.ok(hung, 'an agents push started');
  assert.equal(hung.killedAt, null, 'not killed at 60 s');
  assert.equal(hung.endedAt, null);
  assert.equal(r.desk.of('agents').length, 1, 'no second agents push while one is in flight');
  assert.ok(r.desk.of('watch').length >= 4, 'the watch loop is not held by the agents loop');
  await r.clock.advance(65_000);
  r.stop();
  assert.equal(hung.killedAt, hung.startedAt + 120_000, `killed at ${hung.killedAt == null ? 'never' : hung.killedAt - hung.startedAt}`);
});

// ---- d ----
test('SYS-T7 d the sys payload is { machine, at, system, usage }: no agents, no prompt, no token text, no command arguments', async () => {
  const r = rig({ watching: true });
  r.start();
  await r.clock.advance(25_000);
  r.stop();
  const sys = r.desk.payloads('sys');
  assert.ok(sys.length >= 1, 'a sys payload was sent');
  for (const p of sys) {
    assert.deepEqual(Object.keys(p).sort(), ['at', 'machine', 'system', 'usage']);
    assert.equal(p.machine, 'mac');
    assert.equal(typeof p.at, 'number');
    assert.ok(p.system && p.system.mem.total === 17179869184, 'numbers from the sampler');
    assert.deepEqual(p.usage, []);
    const text = JSON.stringify(p);
    assert.doesNotMatch(text, /"agents"|"prompt"|bill page/);
    assert.doesNotMatch(text, TOKENISH);
    assert.doesNotMatch(text, /zzzsecret|--api-key|\/Users\//, 'command names only');
  }
});

test('SYS-T7 d the agents payload has no system while the sys loop is on', async () => {
  const r = rig({ watching: true });
  r.start();
  await r.clock.advance(35_000);
  r.stop();
  const agents = r.desk.payloads('agents');
  assert.ok(agents.length >= 1, 'agents pushed');
  for (const p of agents) {
    assert.equal('system' in p, false);
    assert.ok(Array.isArray(p.agents) && p.agents.length === 1);
  }
});

// ---- e ----
test('SYS-T7 e --sys-every 0 turns the watch loop off and puts system back into mac.json', async () => {
  const r = rig({ watching: true, sysEvery: 0 });
  r.start();
  await r.clock.advance(65_000);
  r.stop();
  assert.equal(r.desk.of('watch').length, 0, 'no watch check');
  assert.equal(r.desk.of('sys').length, 0, 'no sys push');
  const agents = r.desk.payloads('agents');
  assert.ok(agents.length >= 2, `agents pushes every 30 s: ${agents.length}`);
  for (const p of agents) assert.ok(p.system && p.system.mem.total === 17179869184, 'system in the agents payload');
});

// ---- f ----
function usageSpies(clock, { keychainFails = false } = {}) {
  const seen = { exists: [], readFile: [], keychain: [], load: 0, read: [] };
  const deps = {
    now: clock.now,
    exists: (f) => { seen.exists.push(f); return false; },
    readFile: (f) => { seen.readFile.push(f); throw new Error('no file'); },
    keychain: async (item) => { seen.keychain.push(item); if (keychainFails) throw new Error('keychain'); return JSON.stringify({ claudeAiOauth: { accessToken: 'sk-ant-oat01-FAKEFAKE', refreshToken: 'sk-ant-ort01-FAKE', expiresAt: START + 3_600_000 } }); },
    load: async () => { seen.load++; return { readAccountUsage: async (o) => { seen.read.push(o); return { label: o.label, machine: o.machine, fiveHour: { pct: 12, resetsAt: null }, week: null, at: clock.now(), note: null }; } }; },
  };
  return { seen, deps };
}

test('SYS-T7 f --accounts unset: no file, keychain or reader touch; the reader answers []', async () => {
  assert.equal(typeof R.parseAccounts, 'function', 'parseAccounts exported');
  assert.equal(typeof R.makeReadUsage, 'function', 'makeReadUsage exported');
  assert.deepEqual(R.parseAccounts(undefined), []);
  assert.deepEqual(R.parseAccounts(''), []);
  assert.deepEqual(R.parseArgs([]).accounts, [], 'default none');
  const clock = fakeClock(START);
  const { seen, deps } = usageSpies(clock);
  const read = R.makeReadUsage({ ...deps, accounts: R.parseAccounts(undefined) });
  assert.deepEqual(await read(), []);
  assert.deepEqual(await read(), []);
  assert.deepEqual(seen, { exists: [], readFile: [], keychain: [], load: 0, read: [] });
});

test('SYS-T7 f --accounts set: one read per 60 s per account, a failed keychain read is "not readable", no token in the rows', async () => {
  const accounts = R.parseAccounts('Mac company=~/.claude', '/h');
  assert.deepEqual(accounts.map((a) => [a.label, a.dir]), [['Mac company', '/h/.claude']]);
  const clock = fakeClock(START);
  const { seen, deps } = usageSpies(clock);
  const read = R.makeReadUsage({ ...deps, accounts, machine: 'mac' });
  const rows = await read();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].label, 'Mac company'); assert.equal(rows[0].note, null);
  assert.deepEqual(seen.exists, [join('/h/.claude', '.credentials.json')], 'the file is looked for first');
  assert.equal(seen.keychain.length, 1, 'then one keychain read');
  assert.equal(seen.read.length, 1);
  assert.equal(seen.read[0].oauth?.accessToken, 'sk-ant-oat01-FAKEFAKE', 'the reader gets the sign-in in memory');
  await clock.advance(30_000); await read();
  assert.equal(seen.keychain.length, 1, 'cached inside 60 s');
  await clock.advance(31_000); await read();
  assert.equal(seen.keychain.length, 2, 'read again after 60 s');
  assert.doesNotMatch(JSON.stringify(rows), TOKENISH);

  const bad = usageSpies(clock, { keychainFails: true });
  const failRows = await R.makeReadUsage({ ...bad.deps, accounts, machine: 'mac' })();
  assert.deepEqual(failRows.map((r) => [r.label, r.note, r.fiveHour, r.week]), [['Mac company', 'not readable', null, null]]);
  assert.equal(bad.seen.read.length, 0);
});

test('SYS-T7 f the sys payload carries exactly what the reader answers', async () => {
  // Δ 2026-12-21 (T-0171, owner: "use public ip only for qserver information transmission, make this as a service on mac to check and send at lower frequency lets say 1 min with manual refresh option on dev desk"): old: a watcher gave a push
  // each tick; new: only with watchPush true (rig default false), so this case opts in. Assertions unchanged.
  const r = rig({ watching: true, usageRows: 'row', watchPush: true });
  r.start();
  await r.clock.advance(25_000);
  r.stop();
  const sys = r.desk.payloads('sys');
  assert.ok(sys.length >= 2);
  // Δ 2026-12-21 (fix r1): the read runs beside the push, so the first push may carry [] (no rows known yet).
  assert.ok(sys[0].usage.length === 0 || JSON.stringify(sys[0].usage) === JSON.stringify([r.ROW]));
  for (const p of sys.slice(1)) assert.deepEqual(p.usage, [r.ROW]);
});

// ---- g ----
test('SYS-T7 g onePayload: --print carries system with default flags; --once carries none; --print-sys is one sys payload', async () => {
  assert.equal(typeof R.onePayload, 'function', 'onePayload exported');
  const clock = fakeClock(START);
  const dir = mkdtempSync(join(tmpdir(), 'sys-t7-one-'));
  const base = { machine: 'mac', projectsDir: dir, tasksDir: dir, flowFile: join(dir, 'missing') };
  const printed = await R.onePayload({ ...base, print: true, sampler: macSampler(clock) });
  assert.ok(printed.system && printed.system.mem.total > 0, 'the update script check (system.mem.total) holds');
  assert.ok(Array.isArray(printed.agents));
  const once = await R.onePayload({ ...base, once: true, sampler: macSampler(clock) });
  assert.equal('system' in once, false, 'the agents loop payload has no system while the sys loop is on');
  assert.ok(Array.isArray(once.agents));
  const onceOff = await R.onePayload({ ...base, once: true, sysEvery: 0, sampler: macSampler(clock) });
  assert.ok(onceOff.system && onceOff.system.mem.total > 0, '--once --sys-every 0 carries system');
  const sys = await R.onePayload({ ...base, printSys: true, sampler: macSampler(clock) });
  assert.deepEqual(Object.keys(sys).sort(), ['at', 'machine', 'system', 'usage']);
  assert.deepEqual(sys.usage, []);
});

// ---- h (fix r1) ----
test('SYS-T7 h plain paths stay unquoted; a path with a space, a ; and a quote is single-quoted and runs nothing extra', () => {
  for (const c of [R.pushCommand(INBOX, 'mac'), R.pushCommand(INBOX, 'mac', { watch: true, ext: 'sys' }), R.watchCommand(INBOX)]) {
    assert.doesNotMatch(c.replace(/''\|/g, ''), /'/, `no quote for plain paths: ${c}`);
  }
  const root = mkdtempSync(join(tmpdir(), 'sys-t7-q-'));
  const inbox = "in box/x;touch PWNED", machine = "ma'c;touch PWNED2";
  const sh = (cmd, input = '') => spawnSync('bash', ['-c', cmd], { cwd: root, encoding: 'utf8', input });
  let r = sh(R.pushCommand(inbox, machine), '{"a":1}');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(readFileSync(join(root, inbox, `${machine}.json`), 'utf8'), '{"a":1}');
  writeFileSync(join(root, inbox, 'chain-flow'), 'medium\n');
  writeFileSync(join(root, inbox, 'watching'), '30\n');
  r = sh(R.pushCommand(inbox, machine, { watch: true, ext: 'sys' }), '{"b":2}');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(readFileSync(join(root, inbox, `${machine}.sys`), 'utf8'), '{"b":2}');
  assert.equal(r.stdout, 'medium\n\nwatching\n');
  r = sh(R.watchCommand(inbox));
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, 'medium\n\nwatching\n', 'a space in the path still reads the watching file');
  assert.deepEqual(readdirSync(root), ['in box'], 'nothing extra ran in the folder');
  assert.deepEqual(readdirSync(join(root, 'in box')), ['x;touch PWNED']);
  assert.deepEqual(readdirSync(join(root, inbox)).sort(), ['chain-flow', `${machine}.json`, `${machine}.sys`, 'watching'].sort());
});

// ---- i (fix r1, C1) ----
test('SYS-T7 i CHECK uses the window written in the flag file; empty or not digits falls back to 30', () => {
  const root = mkdtempSync(join(tmpdir(), 'sys-t7-win-'));
  const box = join(root, 'in', 'box');
  mkdirSync(box, { recursive: true });
  const flag = join(box, 'watching');
  const at = (content, ageS) => {
    writeFileSync(flag, content);
    const t = new Date(Date.now() - ageS * 1000); utimesSync(flag, t, t);
    const r = spawnSync('bash', ['-c', R.watchCommand('in/box')], { cwd: root, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.includes('watching');
  };
  assert.equal(at('60\n', 45), true, 'window 60: 45 s old still watching');
  assert.equal(at('60', 75), false, 'window 60: 75 s old is not');
  assert.equal(at('', 20), true, 'empty = 30');
  assert.equal(at('', 45), false, 'empty = 30, 45 s old is not');
  assert.equal(at('abc; rm -rf x\n', 20), true, 'not digits = 30');
  assert.equal(at('abc', 45), false);
  assert.equal(at('35\n', 32), true, 'window 35 from the desk');
});

// ---- j (fix r1) ----
test('SYS-T7 j a usage read that never answers does not hold the sys push; one read in flight; late rows go out on the next push', async () => {
  const clock = fakeClock(START);
  const desk = fakeDesk(clock, { watching: true });
  let calls = 0, release = null;
  const ROW = { label: 'Mac company', machine: 'mac', fiveHour: { pct: 5, resetsAt: null }, week: null, at: START, note: null };
  const readUsage = () => { calls++; return new Promise((r) => { release = () => r([ROW]); }); };
  const h = R.runLoops({ ssh: desk.ssh, now: clock.now, sleep: clock.sleep, sampler: macSampler(clock), snapshot: fakeSnapshot(clock), readUsage,
    // Δ 2026-12-21 (T-0171, owner: "use public ip only for qserver information transmission, make this as a service on mac to check and send at lower frequency lets say 1 min with manual refresh option on dev desk"): old opts had no watchPush (a
    // watcher gave a push each tick); new: watchPush true opts in to that rule. Assertions unchanged.
    opts: { machine: 'mac', inbox: INBOX, every: 30_000, sysEvery: 10_000, watchPush: true } });
  await clock.advance(35_000);
  const before = desk.payloads('sys');
  assert.ok(before.length >= 3, `sys pushes go on: ${before.length}`);
  for (const p of before) assert.deepEqual(p.usage, [], 'no rows known yet');
  assert.equal(calls, 1, 'one read in flight');
  release();
  await clock.advance(10_000);
  h.stop();
  const last = desk.payloads('sys').at(-1);
  assert.deepEqual(last.usage, [ROW], 'the last known rows go out');
});

// ---- k (fix r1) ----
test('SYS-T7 k two accounts without a distinct keychain item: the second says not readable, never the first one\'s numbers', async () => {
  const clock = fakeClock(START);
  const two = R.parseAccounts('Mac company=~/.claude,Mac personal=~/.claude-other', '/h');
  let s = usageSpies(clock);
  let rows = await R.makeReadUsage({ ...s.deps, accounts: two, machine: 'mac' })();
  assert.deepEqual(rows.map((r) => [r.label, r.note]), [['Mac company', null], ['Mac personal', 'not readable']]);
  assert.equal(s.seen.keychain.length, 1, 'one keychain read only');
  assert.equal(s.seen.read.length, 1);

  s = usageSpies(clock);
  const same = R.parseAccounts('A=~/.a=Item X,B=~/.b=Item X', '/h');
  rows = await R.makeReadUsage({ ...s.deps, accounts: same, machine: 'mac' })();
  assert.deepEqual(rows.map((r) => [r.label, r.note]), [['A', null], ['B', 'not readable']], 'a repeated item is not distinct');
  assert.deepEqual(s.seen.keychain, ['Item X']);

  s = usageSpies(clock);
  const distinct = R.parseAccounts('A=~/.a,B=~/.b=Item B', '/h');
  rows = await R.makeReadUsage({ ...s.deps, accounts: distinct, machine: 'mac' })();
  assert.deepEqual(rows.map((r) => [r.label, r.note]), [['A', null], ['B', null]]);
  assert.equal(s.seen.keychain.length, 2);
  assert.equal(s.seen.keychain[1], 'Item B');
  assert.notEqual(s.seen.keychain[0], 'Item B');
});

// ---- l (fix r1) ----
test('SYS-T7 l the kill timer of each ssh call is cleared when the call ends', async () => {
  const clock = fakeClock(START);
  const desk = fakeDesk(clock, { watching: true });
  const kills = [];
  const sleep = (ms, signal) => { if (ms === R.SYS_KILL_MS || ms === R.AGENTS_KILL_MS) kills.push(signal); return clock.sleep(ms); };
  const h = R.runLoops({ ssh: desk.ssh, now: clock.now, sleep, sampler: macSampler(clock), snapshot: fakeSnapshot(clock),
    opts: { machine: 'mac', inbox: INBOX, every: 30_000, sysEvery: 10_000 } });
  await clock.advance(25_000);
  h.stop();
  assert.ok(kills.length >= 3, `kill timers: ${kills.length}`);
  assert.ok(kills.every((sig) => sig && sig.aborted), 'each kill timer is told to stop once its call ended');
});

test('SYS-T7 l the default sleep stops its timer on abort; stop() ends both loops at once with no timer left', async () => {
  const timers = () => process.getActiveResourcesInfo().filter((x) => x === 'Timeout').length;
  const base = timers();
  const ac = new AbortController();
  const p = R.sleep(600_000, ac.signal);
  assert.equal(timers(), base + 1);
  ac.abort(); await p;
  assert.equal(timers(), base, 'the timer is gone');

  const ssh = async () => ({ err: null, out: 'medium\n' });
  const h = R.runLoops({ ssh, sampler: { sample: async () => null }, snapshot: async () => ({ machine: 'mac', at: 1, agents: [] }),
    opts: { machine: 'mac', inbox: INBOX, every: 600_000, sysEvery: 600_000 } });
  await new Promise((r) => setImmediate(r)); await new Promise((r) => setTimeout(r, 20));
  h.stop();
  const ended = await Promise.race([h.done.then(() => true), new Promise((r) => setTimeout(() => r(false), 2000).unref())]);
  assert.equal(ended, true, 'done resolves at once after stop()');
  await new Promise((r) => setImmediate(r));
  assert.equal(timers(), base, 'no kill or loop timer left behind');
});

test('SYS-T7 l sshRunner never kills on its own timer; only the abort signal stops the call', async () => {
  const bin = mkdtempSync(join(tmpdir(), 'sys-t7-ssh-'));
  writeFileSync(join(bin, 'ssh'), '#!/usr/bin/env bash\ncat >/dev/null\nsleep 0.4\necho medium\n');
  chmodSync(join(bin, 'ssh'), 0o755);
  const path = process.env.PATH;
  process.env.PATH = `${bin}:${path}`;
  try {
    const run = R.sshRunner('h');
    const ok = await run('x', { input: 'y', killMs: 50 });
    assert.equal(ok.err, null, `not killed by a timer: ${ok.err}`);
    assert.equal(ok.out, 'medium\n');
    const ac = new AbortController();
    const p = run('x', { input: 'y', killMs: 50, signal: ac.signal });
    setTimeout(() => ac.abort(), 50);
    const stopped = await p;
    assert.ok(stopped.err, 'the abort stops it');
  } finally { process.env.PATH = path; }
});

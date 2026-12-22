// SYS-T20 [sev:high] Dev Desk T-0171: the Mac and the desk are updated at different times; each old side works with the new other side.
// Owner words (2026-12-21, verbatim): "make this as a service on mac to check and send at lower frequency lets say 1 min with manual refresh option on dev desk"
// The Mac runs the reporter of 2026-12-22 14:57 today. OLD_PUSH and OLD_CHECK are its two command texts, kept here word for word.
// §1 the old reporter with the new desk: it knows no refresh stamp, but its next push while a viewer watches answers the ask; its reply has no strange line
// §2 the new reporter with the old desk (no stamp is ever written): checks and pushes work, the flow word is read, the payload has the old four keys
// §3 on the old desk (a numbers file is old after 30 s) --watch-push keeps the Mac live; with 150000 the 60 s push alone does
// §4 the four flow words of T-0206 and the refresh line come out of one reply
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import * as R from '../src/mac-reporter.mjs';
import { openSystem } from '../src/system-api.mjs';

const CHECK = `w=$(head -c 12 inbox/watching 2>/dev/null); case "$w" in ''|*[!0-9]*) w=30;; esac; [ $(( $(date +%s) - $(stat -c %Y inbox/watching 2>/dev/null || echo 0) )) -lt "$w" ] && { echo; echo watching; }`;
const OLD_PUSH = `mkdir -p inbox && cat > inbox/mac.sys.part && mv inbox/mac.sys.part inbox/mac.sys; rc=$?; cat inbox/chain-flow 2>/dev/null; ${CHECK}; exit $rc`;
const OLD_CHECK = `cat inbox/chain-flow 2>/dev/null; ${CHECK}; exit 0`;
const pause = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const SYS = (at) => ({ at, cpu: 7.5, cores: 4, mem: { used: 1e9, total: 8e9 }, load: [0.5, 0.6, 0.7], top: [{ pid: 1, cpu: 4, mem: 1, cmd: 'p' }] });
function box(t, system = {}) {
  const root = mkdtempSync(join(tmpdir(), 'sys-t20-')); const inbox = join(root, 'inbox'); mkdirSync(inbox); writeFileSync(join(inbox, 'chain-flow'), 'advanced2\n'); t.after(() => rmSync(root, { recursive: true, force: true })); let skew = 0;
  const desk = openSystem({ config: { system: { name: 'qs1', refreshMs: 10000, staleMs: 90000, sysStaleMs: 150000, refreshWaitMs: 45000, machines: ['mac'], ...system } }, inboxDir: inbox, now: () => Date.now() + skew, sampler: { sample: async () => null } });
  const sh = (command, input = '') => { const r = spawnSync('sh', ['-c', command], { cwd: root, input, encoding: 'utf8' }); return { err: r.status === 0 ? null : `exit ${r.status} ${r.stderr}`, out: String(r.stdout).slice(0, 256) }; };
  return { root, inbox, desk, sh, later: (ms) => { skew = ms; }, mac: () => desk.view().machines.find((m) => m.name === 'mac') };
}

test('SYS-T20 §1 old reporter, new desk: Refresh waits, the next push of the old reporter answers it', async (t) => {
  const b = box(t); const push = () => b.sh(OLD_PUSH, JSON.stringify({ machine: 'mac', at: Date.now(), system: SYS(Date.now()), usage: [] }));
  assert.equal(push().err, null); assert.equal(b.mac().state, 'live'); await b.desk.watch(); await pause(); await b.desk.refresh('mac'); assert.equal(b.mac().refresh?.pending, true); await pause();
  const check = b.sh(OLD_CHECK); assert.deepEqual(check, { err: null, out: 'advanced2\n\nwatching\n' }, 'the check of the old reporter reads what it always read'); assert.equal(b.mac().refresh?.pending, true, 'a check is no answer');
  assert.equal(push().out, 'advanced2\n\nwatching\n'); assert.equal('refresh' in b.mac(), false, 'answered'); assert.equal(b.mac().cpu, 7.5); assert.equal(R.pushCommand('inbox', 'mac', { watch: true, ext: 'sys' }), OLD_PUSH, 'the text without refresh is the old one');
});

function loops(b, extra = {}) {
  let tick = null; let at = Date.now(); const calls = []; const root = b.root;
  const sleep = (ms, signal) => new Promise((resolve) => { signal?.addEventListener('abort', resolve, { once: true }); if (ms === 10_000) tick = () => { at += ms; resolve(); }; });
  const h = R.runLoops({ ssh: async (command, { input = '' } = {}) => { calls.push({ command, input }); return b.sh(command, input); }, now: () => at, sleep, sampler: { sample: async () => SYS(at) }, snapshot: async () => ({ machine: 'mac', at, agents: [] }), readUsage: async () => [],
    opts: { machine: 'mac', inbox: 'inbox', every: 60_000, sysEvery: 10_000, sysPush: 60_000, flowFile: join(root, 'mac-flow'), ...extra } });
  const flush = async () => { for (let i = 0; i < 60; i++) await new Promise((r) => setImmediate(r)); };
  return { h, calls, sys: () => calls.filter((c) => c.command.includes('mac.sys.part')), start: flush, step: async () => { const f = tick; tick = null; assert.ok(f, 'the loop sleeps between ticks'); f(); await flush(); } };
}
test('SYS-T20 §2 new reporter, old desk: no stamp is ever there; nothing fails and the old desk gets what it reads', async (t) => {
  const b = box(t); const r = loops(b); t.after(() => r.h.stop()); await r.start(); for (let i = 0; i < 6; i++) await r.step();
  assert.equal(r.sys().length, 2, 'at the start and after 60 s'); assert.ok(r.calls.every((c) => b.sh(c.command, c.input).err === null)); assert.equal(readFileSync(join(b.root, 'mac-flow'), 'utf8').trim(), 'advanced2', 'the flow word of the desk is on the Mac');
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(join(b.inbox, 'mac.sys'), 'utf8'))), ['machine', 'at', 'system', 'usage']); assert.equal(existsSync(join(b.inbox, 'refresh-mac')), false); assert.ok(readdirSync(b.inbox).every((f) => !f.endsWith('.part')));
});

test('SYS-T20 §3 a desk that calls 30 s old: --watch-push keeps the Mac live; at 150000 the 60 s push is enough', async (t) => {
  const old = box(t, { sysStaleMs: 30000 }); await old.desk.watch(); const r = loops(old, { watchPush: true }); t.after(() => r.h.stop()); await r.start(); for (let i = 0; i < 3; i++) await r.step();
  assert.equal(r.sys().length, 4, 'a push each 10 s while a viewer watches'); assert.equal(old.mac().state, 'live'); old.later(59_000); assert.equal(old.mac().state, 'offline', 'why the desk value goes to 150000 first'); assert.equal(old.mac().cpu, 7.5, 'its last numbers stay');
  const now = box(t); const q = loops(now); t.after(() => q.h.stop()); await q.start(); now.later(75_000); assert.equal(now.mac().state, 'live');
});

test('SYS-T20 §4 each flow word and the refresh line of one reply', () => {
  for (const w of ['medium', 'advanced', 'advanced2', 'advanced3']) assert.deepEqual(R.parseReply(`${w}\n\nwatching\n\nrefresh 42\n`), { flow: w, watching: true, refresh: 42 });
  assert.deepEqual(R.parseReply('fable 1797888655\n\nrefresh 42\n'), { flow: null, watching: false, refresh: 42 });
});

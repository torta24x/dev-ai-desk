// Seam: src/sessions.mjs, the tmux session restarter, with a fake exec (in-memory tmux and process table). T-0118, ids ACS-T20..T33.
// Real files only in temp dirs (transcripts, session files); no real tmux, ps or process is touched.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, utimesSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as ACC from '../src/accounts.mjs';
import { openRestarter } from '../src/sessions.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLAUDE = '/home/x/.nvm/versions/node/v22/bin/claude';
const U = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const ALLCALLS = []; // every call of every fake in this file, for ACS-T25

// Minimal shell word split: single quotes only, and '\'' joins, as the restarter types them.
function shellSplit(s) {
  const out = []; let cur = null; let q = false;
  for (const ch of s) {
    if (q) { if (ch === "'") q = false; else cur += ch; continue; }
    if (ch === "'") { q = true; cur ??= ''; } else if (ch === '\\') { cur = (cur ?? '') + ''; } else if (/\s/.test(ch)) { if (cur !== null) out.push(cur); cur = null; } else cur = (cur ?? '') + ch;
  }
  if (cur !== null) out.push(cur); return out;
}
const unslash = (s) => s.replaceAll("'\\''", "'\\''"); // the escape is read by shellSplit below

function world() {
  const dir = mkdtempSync(join(tmpdir(), 'desk-acs-sess-'));
  const projectsDir = join(dir, 'projects'); const sessionsDir = join(dir, 'sessions'); mkdirSync(projectsDir); mkdirSync(sessionsDir);
  const procs = new Map(); const panes = new Map(); const calls = []; let next = 1000; const flags = { listFail: false, gate: null };
  const w = { dir, projectsDir, sessionsDir, procs, panes, calls, flags };
  const proc = (ppid, argv, cwd, stat = 'Ss') => { const p = { pid: next++, ppid, stat, argv, cwd }; procs.set(p.pid, p); return p; };
  w.proc = proc;
  w.addPane = (id, { session = `s${id.slice(1)}`, cwd = '/home/x/code/AC_ERP', claude = null, argv0 = CLAUDE, root = false, text = '', stat = 'Sl+', extra = [], opts = {} } = {}) => {
    const pane = { id, session, window: '0.0', cwd, text, typed: '', ...opts }; panes.set(id, pane);
    let claudeProc = null;
    if (root) { claudeProc = proc(1, [argv0, ...(claude ?? [])], cwd, stat); pane.pid = claudeProc.pid; pane.cmd = 'claude'; }
    else { const sh = proc(1, ['-bash'], cwd); pane.pid = sh.pid; pane.cmd = claude ? 'claude' : 'bash'; if (claude) claudeProc = proc(sh.pid, [argv0, ...claude], cwd, stat); }
    for (const e of extra) proc(pane.pid, e.argv, cwd, e.stat ?? 'Sl+');
    return { pane, claudeProc };
  };
  w.transcript = (cwd, id, ageSec) => {
    const folder = join(projectsDir, cwd.replace(/[^A-Za-z0-9]/g, '-')); mkdirSync(folder, { recursive: true });
    const f = join(folder, `${id}.jsonl`); writeFileSync(f, '{}\n'); const t = Date.now() / 1000 - ageSec; utimesSync(f, t, t);
  };
  w.sessionFile = (pid, obj) => writeFileSync(join(sessionsDir, `${pid}.json`), JSON.stringify(obj));
  const under = (root) => { const kids = []; const walk = (pid) => { for (const p of procs.values()) if (p.ppid === pid) { kids.push(p); walk(p.pid); } }; walk(root); return kids; };
  const claudeIn = (pane) => [procs.get(pane.pid), ...under(pane.pid)].filter((p) => p && /claude/.test(p.argv[0] ?? '') && !/Z|T/.test(p.stat) && p.ppid !== 1 || (p && p.pid === pane.pid && /claude/.test(p.argv[0])));
  const startClaude = (pane, tokens) => {
    const sh = procs.get(pane.pid); if (!sh || pane.noStart) return;
    proc(sh.pid, [CLAUDE, ...tokens.slice(1)], pane.cwd, 'Sl+');
  };
  w.exec = async (cmd, args) => {
    const call = [cmd, ...args]; calls.push(call); ALLCALLS.push(call);
    if (cmd === 'tmux' && args[0] === 'list-panes' && flags.gate) await flags.gate;
    if (cmd === 'tmux') {
      const [sub, ...r] = args;
      if (sub === 'list-panes') {
        if (flags.listFail) return { code: 1, stdout: '', stderr: 'no server running' };
        return { code: 0, stdout: [...panes.values()].map((p) => [p.id, p.session, p.window, p.pid, p.cmd].join('\t')).join('\n') + '\n', stderr: '' };
      }
      if (sub === 'capture-pane') return { code: 0, stdout: panes.get(r[r.indexOf('-t') + 1])?.text ?? '', stderr: '' };
      if (sub === 'display-message') { const pane = panes.get(r[r.indexOf('-t') + 1]); return pane ? { code: 0, stdout: `${pane.dead ?? 0}|${pane.mode ?? 0}|0\n`, stderr: '' } : { code: 1, stdout: '', stderr: "can't find pane" }; } // Δ 2026-12-31 (T-0212)
      if (sub === 'send-keys') {
        const pane = panes.get(r[1]); const keys = r.slice(2);
        if (keys[0] === '-l') { pane.typed += keys[1]; return { code: 0, stdout: '', stderr: '' }; }
        if (keys[0] === 'Escape') { if (!pane.sticky) pane.text = pane.text.replace(/esc to interrupt/gi, ''); return { code: 0, stdout: '', stderr: '' }; }
        if (keys[0] === 'C-u') { pane.typed = ''; return { code: 0, stdout: '', stderr: '' }; }
        if (keys[0] === 'Enter') {
          const line = pane.typed; pane.typed = '';
          if (line === '/exit') {
            const live = under(pane.pid).filter((p) => /claude/.test(p.argv[0]) && !p.stat.includes('T'));
            if (pane.neverExit) return { code: 0, stdout: '', stderr: '' };
            if (pane.bgPrompt) { pane.text = pane.bgNoDigit ? 'Move to background and exit' : '  1. Exit\n  2. Move to background and exit'; pane.awaiting = !pane.bgNoDigit; return { code: 0, stdout: '', stderr: '' }; }
            for (const p of live) procs.delete(p.pid);
          } else if (/^\d$/.test(line) && pane.awaiting) {
            for (const p of under(pane.pid)) if (/claude/.test(p.argv[0])) p.ppid = 1; // still alive, moved to the background
            pane.awaiting = false; pane.text = '';
          } else if (line.startsWith('claude ')) startClaude(pane, shellSplit(line));
          return { code: 0, stdout: '', stderr: '' };
        }
      }
      if (sub === 'respawn-pane') {
        const pane = panes.get(r[r.indexOf('-t') + 1]); const cmdline = r[r.length - 1];
        if (pane.respawnFail) return { code: 1, stdout: '', stderr: "can't find pane" };
        if (pane.respawnSamePid) return { code: 0, stdout: '', stderr: '' };
        const outer = shellSplit(cmdline); const inner = outer[2].replace(/; exec bash -l$/, '');
        for (const p of [procs.get(pane.pid), ...under(pane.pid)]) if (p) procs.delete(p.pid);
        const sh = proc(1, ['bash', '-l'], pane.cwd); pane.pid = sh.pid; pane.cmd = 'claude';
        if (!pane.noStart) proc(sh.pid, [CLAUDE, ...shellSplit(inner).slice(1)], pane.cwd, 'Sl+');
        return { code: 0, stdout: '', stderr: '' };
      }
      return { code: 1, stdout: '', stderr: `unhandled tmux ${sub}` };
    }
    if (cmd === 'ps') return { code: 0, stdout: [...procs.values()].map((p) => `${p.pid} ${p.ppid} ${p.stat} ${p.argv.join(' ')}`).join('\n') + '\n', stderr: '' };
    if (cmd === 'cat' && /cmdline$/.test(args[0])) { const p = procs.get(Number(/\/proc\/(\d+)\/cmdline/.exec(args[0])?.[1])); return p ? { code: 0, stdout: p.argv.join('\0') + '\0', stderr: '' } : { code: 1, stdout: '', stderr: 'gone' }; }
    if (cmd === 'cat' && /\/proc\/\d+\/stat$/.test(args[0])) { const p = procs.get(Number(/\/proc\/(\d+)\/stat/.exec(args[0])[1])); return p ? { code: 0, stdout: `${p.pid} (claude) S ${p.ppid} ${'0 '.repeat(17)}${p.start ?? 5000 + p.pid} 0 0\n`, stderr: '' } : { code: 1, stdout: '', stderr: 'gone' }; }
    if (cmd === 'readlink') { const p = procs.get(Number(/\/proc\/(\d+)\/cwd/.exec(args[0])?.[1])); return p ? { code: 0, stdout: p.cwd + '\n', stderr: '' } : { code: 1, stdout: '', stderr: 'gone' }; }
    return { code: 127, stdout: '', stderr: 'unknown' };
  };
  w.restarter = (o = {}) => openRestarter({ exec: w.exec, projectsDir, sessionsDir, pollMs: 1, busyWaitMs: 20, exitWaitMs: 20, startWaitMs: 20, sleep: async () => {}, ...o });
  w.sendKeys = (pane) => calls.filter((c) => c[0] === 'tmux' && c[1] === 'send-keys' && c[3] === pane).map((c) => c.slice(4));
  w.anySend = () => calls.filter((c) => c[0] === 'tmux' && (c[1] === 'send-keys' || c[1] === 'respawn-pane'));
  return w;
}
const row = (r, pane) => r.sessions.find((s) => s.pane === pane);
const find = (scan, pane) => scan.panes.find((p) => p.pane === pane);
const ARGS = ['--remote-control', 'x', '--permission-mode', 'auto'];
const typedResume = (id, args = ARGS) => `claude --resume ${id}` + args.map((a) => ` '${a}'`).join('');

test('ACS-T20 scan lists only real Claude panes and reads their id and args', async () => {
  const w = world(); const id = U(1);
  w.transcript('/home/x/code/AC_ERP', id, 5);
  w.addPane('%1', { claude: ['--resume', id, ...ARGS] });
  w.addPane('%2', { extra: [{ argv: ['npm', 'run', 'dev'] }] });
  w.addPane('%3', { claude: ['bg-pty-host'] });
  w.addPane('%4', { claude: ['bg-spare'] });
  w.addPane('%5', { claude: ['daemon'], argv0: '/home/x/.nvm/versions/node/v22/bin/claude.exe' });
  w.transcript('/home/x/code/other', U(2), 5);
  w.addPane('%6', { cwd: '/home/x/code/other', claude: ['--resume', U(2)], argv0: '/home/x/.nvm/versions/node/v22/bin/claude.exe' });
  const scan = await w.restarter().scan();
  assert.deepEqual(scan.panes.map((p) => p.pane).sort(), ['%1', '%6']);
  const p = find(scan, '%1');
  assert.deepEqual([p.sessionId, p.args, p.rootIsClaude, p.why], [id, ARGS, false, null]);
  assert.deepEqual([find(scan, '%6').sessionId, find(scan, '%6').why], [U(2), null]);
});

test('ACS-T21 without a sessions folder the id comes from the transcripts, and says so when it cannot', async () => {
  // no argv id: newest transcript, skipping ids another claude holds, stopped ones included
  let w = world(); const cwd = '/home/x/code/AC_ERP';
  w.transcript(cwd, U(1), 100); w.transcript(cwd, U(2), 50); w.transcript(cwd, U(3), 10); w.transcript(cwd, U(4), 1);
  w.addPane('%1', { claude: [] });
  w.addPane('%2', { claude: ['--resume', U(3)] });
  w.addPane('%3', { extra: [{ argv: [CLAUDE, '--resume', U(4)], stat: 'Tl' }] });
  let scan = await w.restarter({ sessionsDir: null }).scan();
  assert.deepEqual([find(scan, '%1').sessionId, find(scan, '%1').why], [U(2), null]);
  // two id-less panes in one cwd
  w = world(); w.transcript(cwd, U(1), 5); w.addPane('%1', { claude: [] }); w.addPane('%2', { claude: [] });
  scan = await w.restarter({ sessionsDir: null }).scan();
  assert.deepEqual(scan.panes.map((p) => [p.sessionId, p.why]), [[null, 'ambiguous_session'], [null, 'ambiguous_session']]);
  // empty folder
  w = world(); mkdirSync(join(w.projectsDir, '-home-x-code-AC-ERP')); w.addPane('%1', { claude: [] });
  scan = await w.restarter({ sessionsDir: null }).scan();
  assert.deepEqual([find(scan, '%1').sessionId, find(scan, '%1').why], [null, 'no_session']);
  // argv id: newest is its own transcript
  w = world(); w.transcript(cwd, U(5), 50); w.transcript(cwd, U(6), 5); w.addPane('%1', { claude: ['--resume', U(6)] });
  scan = await w.restarter({ sessionsDir: null }).scan();
  assert.deepEqual([find(scan, '%1').sessionId, find(scan, '%1').why], [U(6), null]);
  // a newer other transcript: stale
  w = world(); w.transcript(cwd, U(5), 50); w.transcript(cwd, U(6), 5); w.addPane('%1', { claude: ['--resume', U(5)] });
  scan = await w.restarter({ sessionsDir: null }).scan();
  assert.deepEqual([find(scan, '%1').sessionId, find(scan, '%1').why], [U(5), 'stale_id']);
  // a newer transcript held by another claude does not make it stale
  w = world(); w.transcript(cwd, U(5), 50); w.transcript(cwd, U(6), 5); w.addPane('%1', { claude: ['--resume', U(5)] }); w.addPane('%2', { claude: ['--resume', U(6)] });
  scan = await w.restarter({ sessionsDir: null }).scan();
  assert.deepEqual([find(scan, '%1').sessionId, find(scan, '%1').why], [U(5), null]);
  // no transcript of its own
  w = world(); w.transcript(cwd, U(6), 5); w.addPane('%1', { claude: ['--resume', U(5)] });
  scan = await w.restarter({ sessionsDir: null }).scan();
  assert.deepEqual([find(scan, '%1').sessionId, find(scan, '%1').why], [U(5), 'no_session']);
});

test('ACS-T33 a sessions file is the truth when it names the right process', async () => {
  const cwd = '/home/x/code/AC_ERP';
  let w = world(); w.transcript(cwd, U(9), 1);
  const a = w.addPane('%1', { claude: [] }); const b = w.addPane('%2', { claude: [] });
  w.sessionFile(a.claudeProc.pid, { pid: a.claudeProc.pid, sessionId: U(1) }); w.sessionFile(b.claudeProc.pid, { pid: b.claudeProc.pid, sessionId: U(2) });
  let scan = await w.restarter().scan();
  assert.deepEqual([find(scan, '%1').sessionId, find(scan, '%1').why, find(scan, '%2').sessionId, find(scan, '%2').why], [U(1), null, U(2), null]);
  // an argv-id claude whose transcript is not the newest: the file id wins, no stale_id
  w = world(); w.transcript(cwd, U(3), 50); w.transcript(cwd, U(4), 5);
  const c = w.addPane('%1', { claude: ['--resume', U(3)] }); w.sessionFile(c.claudeProc.pid, { pid: c.claudeProc.pid, sessionId: U(4) });
  scan = await w.restarter().scan();
  assert.deepEqual([find(scan, '%1').sessionId, find(scan, '%1').why], [U(4), null]);
  // a wrong pid, or an id that is not a UUID, is ignored and the fallback applies
  w = world(); w.transcript('/home/x/code/p1', U(7), 5); w.transcript('/home/x/code/p2', U(8), 5);
  const d = w.addPane('%1', { cwd: '/home/x/code/p1', claude: [] }); const e = w.addPane('%2', { cwd: '/home/x/code/p2', claude: [] });
  w.sessionFile(d.claudeProc.pid, { pid: d.claudeProc.pid + 1, sessionId: U(1) }); w.sessionFile(e.claudeProc.pid, { pid: e.claudeProc.pid, sessionId: 'not-a-uuid' });
  scan = await w.restarter().scan();
  assert.deepEqual([find(scan, '%1').sessionId, find(scan, '%2').sessionId], [U(7), U(8)]);
  // status busy in the file, clean screen
  w = world(); w.transcript(cwd, U(1), 5); const f = w.addPane('%1', { claude: ['--resume', U(1)], text: 'all quiet\n' });
  w.sessionFile(f.claudeProc.pid, { pid: f.claudeProc.pid, sessionId: U(1), status: 'busy' });
  scan = await w.restarter().scan();
  assert.equal(find(scan, '%1').busy, true);
});

test('ACS-T32 a stopped sibling is ignored, two live claudes are refused', async () => {
  const cwd = '/home/x/code/AC_ERP'; let w = world(); w.transcript(cwd, U(1), 5);
  w.addPane('%1', { claude: ['--resume', U(1), ...ARGS], extra: [{ argv: [CLAUDE], stat: 'Tl' }] });
  const live = [...w.procs.values()].find((p) => p.argv.includes('--resume'));
  const scan = await w.restarter().scan();
  assert.equal(scan.panes.length, 1);
  assert.deepEqual([scan.panes[0].claudePid, scan.panes[0].sessionId, scan.panes[0].why], [live.pid, U(1), null]);
  const r = await w.restarter().restart();
  assert.equal(row(r, '%1').result, 'restarted');
  const typed = w.sendKeys('%1').filter((k) => k[0] === '-l' && k[1].startsWith('claude'));
  assert.deepEqual(typed, [['-l', typedResume(U(1))]]);
  w = world(); w.transcript(cwd, U(1), 5); w.transcript(cwd, U(2), 6);
  w.addPane('%1', { claude: ['--resume', U(1)], extra: [{ argv: [CLAUDE, '--resume', U(2)] }] });
  const r2 = await w.restarter().restart();
  assert.deepEqual([row(r2, '%1').result, row(r2, '%1').why], ['failed', 'two_claudes']);
  assert.deepEqual(w.anySend(), []);
});

test('ACS-T22 busy is read from the last lines of the screen only', async () => {
  const w = world(); w.transcript('/home/x/code/a', U(1), 5); w.transcript('/home/x/code/b', U(2), 5);
  w.addPane('%1', { cwd: '/home/x/code/a', claude: ['--resume', U(1)], text: 'working...\n(esc to interrupt)\n' });
  w.addPane('%2', { cwd: '/home/x/code/b', claude: ['--resume', U(2)], text: 'esc to interrupt\n' + 'line\n'.repeat(40) });
  const scan = await w.restarter().scan();
  assert.deepEqual([find(scan, '%1').busy, find(scan, '%2').busy], [true, false]);
});

test('ACS-T23 a shell pane is restarted by typing /exit and a resume line', async () => {
  const w = world(); w.transcript('/home/x/code/AC_ERP', U(1), 5);
  w.addPane('%1', { claude: ['--resume', U(1), ...ARGS] });
  const r = await w.restarter().restart();
  assert.equal(row(r, '%1').result, 'restarted');
  assert.deepEqual(w.sendKeys('%1'), [['C-u'], ['-l', '/exit'], ['Enter'], ['-l', `claude --resume ${U(1)} '--remote-control' 'x' '--permission-mode' 'auto'`], ['Enter']]);
  assert.equal(w.calls.some((c) => c.includes('respawn-pane')), false);
  assert.equal((await w.restarter().scan()).panes.length, 1);
  assert.equal(w.panes.has('%1'), true);
});

test('ACS-T24 a pane whose root is claude is respawned in place, never told /exit', async () => {
  const w = world(); w.transcript('/home/x/code/AC_ERP', U(1), 5);
  w.addPane('%1', { root: true, claude: ['--resume', U(1), '--remote-control', 'x'] });
  const r = await w.restarter().restart();
  assert.equal(row(r, '%1').result, 'restarted');
  const respawns = w.calls.filter((c) => c[1] === 'respawn-pane').map((c) => c.filter((a, i, all) => a !== '-c' && all[i - 1] !== '-c'));
  assert.deepEqual(respawns, [['tmux', 'respawn-pane', '-k', '-t', '%1', `bash -lc 'claude --resume ${U(1)} '\\''--remote-control'\\'' '\\''x'\\''; exec bash -l'`]]);
  assert.deepEqual(w.sendKeys('%1'), []);
  assert.equal(w.panes.has('%1'), true);
});

test('ACS-T26 a busy pane is skipped; force interrupts it first, and a pane that stays busy is left alone', async () => {
  const mk = (extra = {}) => { const w = world(); w.transcript('/home/x/code/AC_ERP', U(1), 5); w.addPane('%1', { claude: ['--resume', U(1), ...ARGS], text: 'esc to interrupt\n', opts: extra }); return w; };
  let w = mk(); let r = await w.restarter().restart();
  assert.deepEqual([row(r, '%1').result, r.counts.skipped_busy], ['skipped_busy', 1]);
  assert.deepEqual(w.sendKeys('%1'), []);
  w = mk(); r = await w.restarter().restart({ force: true });
  assert.equal(row(r, '%1').result, 'restarted');
  assert.deepEqual(w.sendKeys('%1'), [['Escape'], ['C-u'], ['-l', '/exit'], ['Enter'], ['-l', typedResume(U(1))], ['Enter']]);
  const firstEsc = w.calls.findIndex((c) => c[1] === 'send-keys'); const cu = w.calls.findIndex((c) => c[4] === 'C-u');
  assert.equal(w.calls.slice(firstEsc + 1, cu).some((c) => c[1] === 'capture-pane'), true);
  w = mk({ sticky: true }); r = await w.restarter().restart({ force: true });
  assert.deepEqual([row(r, '%1').result, row(r, '%1').why], ['failed', 'still_busy']);
  assert.equal(w.sendKeys('%1').some((k) => k[1] === '/exit'), false);
});

test('ACS-T27 a dry run sends nothing and says what would happen', async () => {
  const w = world(); const cwd = '/home/x/code/AC_ERP'; w.transcript(cwd, U(1), 5);
  w.addPane('%1', { claude: ['--resume', U(1)] });
  w.transcript('/home/x/code/b', U(2), 5); w.addPane('%2', { cwd: '/home/x/code/b', claude: ['--resume', U(2)], text: 'esc to interrupt\n' });
  w.addPane('%3', { cwd: '/home/x/code/c', claude: [] });
  const r = await w.restarter().restart({ dryRun: true });
  assert.deepEqual(w.anySend(), []);
  assert.deepEqual([r.dryRun, row(r, '%1').result, row(r, '%2').result, row(r, '%3').result], [true, 'restarted', 'skipped_busy', 'failed']);
  assert.deepEqual(r.counts, { restarted: 1, skipped_busy: 1, failed: 1 });
});

test('ACS-T28 one pane failing does not stop the others, and unsafe panes are never touched', async () => {
  const w = world(); const mkp = (pane, cwd, id, opts, extra = {}) => { w.transcript(cwd, id, 5); w.addPane(pane, { cwd, claude: ['--resume', id], opts, ...extra }); };
  mkp('%1', '/home/x/code/h', U(1), {});
  mkp('%2', '/home/x/code/n', U(2), { neverExit: true });
  mkp('%3', '/home/x/code/s', U(3), { noStart: true });
  w.transcript('/home/x/code/amb', U(4), 5); w.addPane('%4', { cwd: '/home/x/code/amb', claude: [] }); w.addPane('%5', { cwd: '/home/x/code/amb', claude: [] });
  w.transcript('/home/x/code/st', U(6), 50); w.transcript('/home/x/code/st', U(7), 5); w.addPane('%6', { cwd: '/home/x/code/st', claude: ['--resume', U(6)] });
  const r = await w.restarter().restart({ force: true });
  assert.deepEqual([row(r, '%1').result, row(r, '%2').why, row(r, '%3').why], ['restarted', 'exit_timeout', 'not_started']);
  assert.deepEqual([row(r, '%4').why, row(r, '%5').why, row(r, '%6').why], ['ambiguous_session', 'ambiguous_session', 'stale_id']);
  for (const p of ['%4', '%5', '%6']) assert.deepEqual([p, row(r, p).result, w.sendKeys(p)], [p, 'failed', []]);
  assert.equal(w.sendKeys('%2').some((k) => k[1]?.startsWith('claude')), false); // no resume typed after an exit that never came
  assert.deepEqual(r.counts, { restarted: 1, skipped_busy: 0, failed: 5 });
});

test('ACS-T29 the move-to-background prompt after /exit is answered once, or the pane is left', async () => {
  let w = world(); w.transcript('/home/x/code/AC_ERP', U(1), 5);
  const { claudeProc } = w.addPane('%1', { claude: ['--resume', U(1), ...ARGS], opts: { bgPrompt: true } });
  let r = await w.restarter().restart();
  assert.equal(row(r, '%1').result, 'restarted');
  assert.deepEqual(w.sendKeys('%1').filter((k) => k[0] === '-l' && /^\d$/.test(k[1])), [['-l', '2']]);
  assert.equal(w.sendKeys('%1').filter((k, i, a) => k[0] === 'Enter' && a[i - 1]?.[1] === '2').length, 1);
  assert.equal(w.procs.get(claudeProc.pid)?.ppid, 1);
  w = world(); w.transcript('/home/x/code/AC_ERP', U(1), 5);
  w.addPane('%1', { claude: ['--resume', U(1)], opts: { bgPrompt: true, bgNoDigit: true } });
  r = await w.restarter().restart();
  assert.deepEqual([row(r, '%1').result, row(r, '%1').why], ['failed', 'exit_prompt']);
  assert.deepEqual(w.sendKeys('%1'), [['C-u'], ['-l', '/exit'], ['Enter']]);
});

test('ACS-T30 panes limits the run, args come back quoted, and resume flags are stripped', async () => {
  const w = world(); w.transcript('/home/x/code/a', U(1), 5); w.transcript('/home/x/code/b', U(2), 5);
  w.addPane('%1', { cwd: '/home/x/code/a', claude: ['--resume', U(1)] });
  w.addPane('%2', { cwd: '/home/x/code/b', claude: ['--resume', U(2), '--append-system-prompt', "it's ok"] });
  const r = await w.restarter().restart({ panes: ['%2'] });
  assert.deepEqual(r.sessions.map((s) => s.pane), ['%2']);
  assert.deepEqual(w.sendKeys('%1'), []);
  assert.equal(w.sendKeys('%2').some((k) => k[1] === `claude --resume ${U(2)} '--append-system-prompt' 'it'\\''s ok'`), true);
  const w2 = world(); w2.transcript('/home/x/code/a', U(1), 5); w2.transcript('/home/x/code/b', U(2), 5); w2.transcript('/home/x/code/c', U(3), 5);
  w2.addPane('%1', { cwd: '/home/x/code/a', claude: ['--fork-session', '--continue', '-c', `--resume=${U(1)}`, '--model', 'opus'] });
  w2.addPane('%2', { cwd: '/home/x/code/b', claude: ['--session-id', U(2), '--remote-control', 'x'] });
  w2.addPane('%3', { cwd: '/home/x/code/c', claude: ['-c', '--resume', U(3)] });
  const scan = await w2.restarter().scan();
  assert.deepEqual([find(scan, '%1').args, find(scan, '%2').args, find(scan, '%3').args], [['--model', 'opus'], ['--remote-control', 'x'], []]);
});

test('ACS-T31 one restart at a time, and no tmux is a clear refusal', async () => {
  const w = world(); w.transcript('/home/x/code/AC_ERP', U(1), 5); w.addPane('%1', { claude: ['--resume', U(1)] });
  let open; w.flags.gate = new Promise((r) => { open = r; });
  const rs = w.restarter();
  const first = rs.restart();
  await assert.rejects(rs.restart(), (e) => e.code === 'restart_running' && e.reason === ACC.FIX.restart_running());
  open(); w.flags.gate = null;
  assert.equal(row(await first, '%1').result, 'restarted');
  assert.equal(Array.isArray((await rs.restart()).sessions), true);
  w.flags.listFail = true;
  await assert.rejects(rs.scan(), (e) => e.code === 'no_tmux' && e.reason === ACC.FIX.no_tmux());
  await assert.rejects(rs.restart(), (e) => e.code === 'no_tmux' && e.reason === ACC.FIX.no_tmux());
});

test('ACS-T25 nothing is ever killed: no kill call in any run, no kill word in the source', async () => {
  assert.equal(ALLCALLS.length > 20, true);
  const bad = /^(kill|kill-session|kill-pane|kill-window|kill-server)$/;
  assert.deepEqual(ALLCALLS.filter((c) => c.some((a) => bad.test(a))), []);
  const src = readFileSync(join(ROOT, 'src', 'sessions.mjs'), 'utf8');
  for (const word of ['kill-session', 'kill-pane', 'kill-window', 'kill-server']) assert.equal(src.includes(word), false, word);
});

test('ACS-T40 a respawn that fails, or leaves the pane pid unchanged, is a failed row', async () => {
  const mk = (opts) => { const w = world(); w.transcript('/home/x/code/AC_ERP', U(1), 5); w.addPane('%1', { root: true, claude: ['--resume', U(1), '--model', 'x'], opts }); return w; };
  let w = mk({ respawnFail: true }); let r = await w.restarter().restart();
  assert.deepEqual([row(r, '%1').result, row(r, '%1').why, r.counts.restarted], ['failed', 'respawn_failed', 0]);
  w = mk({ respawnSamePid: true }); r = await w.restarter().restart();
  assert.deepEqual([row(r, '%1').result, r.counts.restarted], ['failed', 0]);
  assert.equal(typeof row(r, '%1').why, 'string');
});

test('ACS-T41 a permission dialog, or a session file that is not idle, counts as busy', async () => {
  const cwd = '/home/x/code/AC_ERP';
  let w = world(); w.transcript(cwd, U(1), 5);
  w.addPane('%1', { claude: ['--resume', U(1)], text: 'Edit file x\n Do you want to proceed?\n 1. Yes\n 2. No\n Esc to cancel\n' });
  let r = await w.restarter().restart();
  assert.deepEqual([row(r, '%1').result, r.counts.skipped_busy], ['skipped_busy', 1]);
  assert.deepEqual(w.anySend(), []);
  w = world(); w.transcript(cwd, U(1), 5); const a = w.addPane('%1', { claude: ['--resume', U(1)], text: 'quiet\n' });
  w.sessionFile(a.claudeProc.pid, { pid: a.claudeProc.pid, sessionId: U(1), status: 'waiting' });
  assert.equal((await w.restarter().scan()).panes[0].busy, true);
  w = world(); w.transcript(cwd, U(1), 5); const b = w.addPane('%1', { claude: ['--resume', U(1)], text: 'quiet\n' });
  w.sessionFile(b.claudeProc.pid, { pid: b.claudeProc.pid, sessionId: U(1), status: 'idle' });
  assert.equal((await w.restarter().scan()).panes[0].busy, false);
});

test('ACS-T43 a leftover sessions file is trusted only when its procStart matches the process', async () => {
  const cwd = '/home/x/code/AC_ERP'; const mk = (procStart) => {
    const w = world(); w.transcript(cwd, U(2), 5); w.transcript(cwd, U(1), 50);
    const a = w.addPane('%1', { claude: [] }); a.claudeProc.start = 777;
    w.sessionFile(a.claudeProc.pid, { pid: a.claudeProc.pid, sessionId: U(1), procStart }); return w;
  };
  let scan = await mk('777').restarter().scan();
  assert.deepEqual([find(scan, '%1').sessionId, find(scan, '%1').why], [U(1), null]);
  scan = await mk('999').restarter().scan();
  assert.deepEqual([find(scan, '%1').sessionId, find(scan, '%1').why], [U(2), null]); // file ignored, newest transcript rule
});

test('ACS-T44 the respawn starts in the pane working folder', async () => {
  const w = world(); w.transcript('/home/x/code/other', U(1), 5);
  w.addPane('%1', { cwd: '/home/x/code/other', root: true, claude: ['--resume', U(1)] });
  await w.restarter().restart();
  const c = w.calls.find((x) => x[1] === 'respawn-pane'); const i = c.indexOf('-c');
  assert.equal(i > 0 && c[i + 1] === '/home/x/code/other' && i < c.length - 1, true);
});

// Delta 2026-12-25 (T-0247): a handover that opens while a restart is under way. The door asks before; this is the look right before the first key.
test('ACS-T45 no key into a pane once a handover holds the sessions; a session that was told to exit is still brought back', async () => {
  const mk = (o = {}) => { const w = world(); w.transcript('/home/x/code/AC_ERP', U(1), 5); w.addPane('%1', { claude: ['--resume', U(1), ...ARGS], ...o }); return w; };
  for (const o of [{}, { root: true }]) { const w = mk(o); const r = await w.restarter({ held: () => 'H-20261224-230000-abcd' }).restart(); assert.deepEqual([row(r, '%1').result, row(r, '%1').why], ['failed', 'handover_open']); assert.deepEqual(w.anySend(), []); }
  let w = mk({ text: 'esc to interrupt\n' }); let r = await w.restarter({ held: () => (w.sendKeys('%1').length ? 'H-20261224-230000-abcd' : null) }).restart({ force: true });
  assert.deepEqual([row(r, '%1').why, w.sendKeys('%1')], ['handover_open', [['Escape']]], 'it opened while the turn was ending');
  w = mk(); r = await w.restarter({ held: () => (w.sendKeys('%1').some((k) => k[1] === '/exit') ? 'H-20261224-230000-abcd' : null) }).restart(); assert.equal(row(r, '%1').result, 'restarted', 'never left without its Claude');
});

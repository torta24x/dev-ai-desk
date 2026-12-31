import './helpers/no-real-home.mjs';
// ACS-T54 [sev:critical] Dev Desk T-0212: no key goes to a tmux pane that is in a mode (scroll), dead, or not known.
// Owner words: none (ticket T-0212: on tmux 3.0a a key to a pane in copy mode, with no client attached, ends the whole tmux server).
// §1 restart: a pane in a mode, dead or unknown gets 0 send-keys and 0 respawn-pane, row failed with a code; another pane still restarts.
// §2 a mode that starts between two keys stops the next key; a root-claude pane gets no respawn, also with force.
// §3 each send-keys and respawn-pane has a display-message for the same pane as the tmux call right before it.
// §4 typeLine: mode before = nothing sent, false; mode after the text = no Enter, false; idle = text, Enter, true. A prompt then stays queued.
// §5 a dry run sends no key and looks at nothing.
// §6 the accounts page shows words for the three new codes and the old code as it is.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as SESS from '../src/sessions.mjs';
const { openRestarter, typeLine } = SESS;
import { fakeExec, SCREENS } from './fixtures/fake-pane.mjs';
import { promptDesk } from './fixtures/prompt-desk.mjs';
import { harness, refusal } from './helpers/accounts-page-harness.mjs';

const CLAUDE = '/srv/x/bin/claude';
const CWD = '/srv/x/code';
const U = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const ARGS = ['--remote-control', 'x'];

// A small fake tmux with a process table. A pane has: dead, mode (0|1), modeAt (mode starts once this many send-keys went to it), answer (a raw look answer).
function world() {
  const dir = mkdtempSync(join(tmpdir(), 'desk-acs54-'));
  const projectsDir = join(dir, 'projects'); const sessionsDir = join(dir, 'sessions'); mkdirSync(projectsDir); mkdirSync(sessionsDir);
  const procs = new Map(); const panes = new Map(); const calls = []; let next = 1000;
  const w = { calls, panes };
  const proc = (ppid, argv, stat = 'Ss') => { const p = { pid: next++, ppid, stat, argv, cwd: CWD }; procs.set(p.pid, p); return p; };
  const under = (root) => { const kids = []; const walk = (pid) => { for (const p of procs.values()) if (p.ppid === pid) { kids.push(p); walk(p.pid); } }; walk(root); return kids; };
  w.add = (id, { claude, root = false, text = '', ...opts } = {}) => {
    const pane = { id, text, typed: '', dead: 0, mode: 0, keys: 0, ...opts }; panes.set(id, pane);
    if (root) { const c = proc(1, [CLAUDE, ...claude], 'Sl+'); pane.pid = c.pid; pane.cmd = 'claude'; } else { const sh = proc(1, ['-bash']); pane.pid = sh.pid; pane.cmd = 'claude'; proc(sh.pid, [CLAUDE, ...claude], 'Sl+'); }
    const f = join(projectsDir, CWD.replace(/[^A-Za-z0-9]/g, '-')); mkdirSync(f, { recursive: true }); writeFileSync(join(f, `${claude[1]}.jsonl`), '{}\n');
    return pane;
  };
  w.exec = async (cmd, args) => {
    calls.push([cmd, ...args]);
    if (cmd === 'tmux') {
      const [sub, ...r] = args; const pane = panes.get(r[r.indexOf('-t') + 1]);
      if (sub === 'list-panes') return { code: 0, stdout: [...panes.values()].map((p) => [p.id, `s${p.id.slice(1)}`, '0.0', p.pid, p.cmd].join('\t')).join('\n') + '\n', stderr: '' };
      if (sub === 'capture-pane') return { code: 0, stdout: pane?.text ?? '', stderr: '' };
      if (sub === 'display-message') {
        if (!pane) return { code: 1, stdout: '', stderr: "can't find pane" };
        if (pane.throws) throw new Error('boom');
        return { code: pane.lookCode ?? 0, stdout: pane.answer ?? `${pane.dead}|${pane.mode}|0\n`, stderr: '' };
      }
      if (sub === 'send-keys') {
        pane.keys++; if (pane.modeAt && pane.keys >= pane.modeAt) pane.mode = 1;
        const keys = r.slice(2);
        if (keys[0] === '-l') { pane.typed += keys[1]; return { code: 0, stdout: '', stderr: '' }; }
        if (keys[0] === 'Escape') { pane.text = pane.text.replace(/esc to interrupt/gi, ''); return { code: 0, stdout: '', stderr: '' }; }
        if (keys[0] === 'C-u') { pane.typed = ''; return { code: 0, stdout: '', stderr: '' }; }
        if (keys[0] === 'Enter') {
          const line = pane.typed; pane.typed = '';
          if (line === '/exit') {
            if (pane.bgPrompt) { pane.text = '  1. Exit\n  2. Move to background and exit'; pane.awaiting = true; return { code: 0, stdout: '', stderr: '' }; }
            for (const p of under(pane.pid)) if (/claude/.test(p.argv[0])) procs.delete(p.pid);
          } else if (/^\d$/.test(line) && pane.awaiting) { for (const p of under(pane.pid)) if (/claude/.test(p.argv[0])) procs.delete(p.pid); pane.awaiting = false; pane.text = ''; }
          else if (line.startsWith('claude ')) proc(pane.pid, [CLAUDE, ...line.split(' ').slice(1)], 'Sl+');
        }
        return { code: 0, stdout: '', stderr: '' };
      }
      if (sub === 'respawn-pane') {
        for (const p of [procs.get(pane.pid), ...under(pane.pid)]) if (p) procs.delete(p.pid);
        const sh = proc(1, ['bash', '-l']); pane.pid = sh.pid; proc(sh.pid, [CLAUDE, '--resume', U(1), ...ARGS], 'Sl+');
        return { code: 0, stdout: '', stderr: '' };
      }
      return { code: 1, stdout: '', stderr: 'unhandled' };
    }
    if (cmd === 'ps') return { code: 0, stdout: [...procs.values()].map((p) => `${p.pid} ${p.ppid} ${p.stat} ${p.argv.join(' ')}`).join('\n') + '\n', stderr: '' };
    if (cmd === 'cat' && /cmdline$/.test(args[0])) { const p = procs.get(Number(/\/proc\/(\d+)\//.exec(args[0])?.[1])); return p ? { code: 0, stdout: p.argv.join('\0') + '\0', stderr: '' } : { code: 1, stdout: '', stderr: 'gone' }; }
    if (cmd === 'cat' && /\/stat$/.test(args[0])) { const p = procs.get(Number(/\/proc\/(\d+)\//.exec(args[0])[1])); return p ? { code: 0, stdout: `${p.pid} (claude) S ${p.ppid} ${'0 '.repeat(17)}${5000 + p.pid} 0 0\n`, stderr: '' } : { code: 1, stdout: '', stderr: 'gone' }; }
    if (cmd === 'readlink') return { code: 0, stdout: CWD + '\n', stderr: '' };
    return { code: 127, stdout: '', stderr: 'unknown' };
  };
  w.restarter = (o = {}) => openRestarter({ exec: w.exec, projectsDir, sessionsDir, pollMs: 1, busyWaitMs: 20, exitWaitMs: 20, startWaitMs: 20, sleep: async () => {}, ...o });
  w.sends = (id) => calls.filter((c) => c[0] === 'tmux' && c[1] === 'send-keys' && c[3] === id).map((c) => c.slice(4));
  w.anySend = (id) => calls.filter((c) => c[0] === 'tmux' && (c[1] === 'send-keys' || c[1] === 'respawn-pane') && c[3] === id);
  return w;
}
const mk = (opts = {}, extra = {}) => { const w = world(); w.add('%1', { claude: ['--resume', U(1), ...ARGS], ...opts }); w.add('%2', { claude: ['--resume', U(2), ...ARGS], ...extra }); return w; };
const row = (r, pane) => r.sessions.find((s) => s.pane === pane);

test('ACS-T54 §1 a pane in a mode, dead or unknown gets no key and no respawn; the other pane restarts', async () => {
  const cases = [[{ mode: 1 }, 'pane_copy_mode'], [{ dead: 1 }, 'pane_dead'], [{ answer: 'what\n' }, 'pane_unknown'], [{ lookCode: 1, answer: '' }, 'pane_unknown'], [{ throws: true }, 'pane_unknown'], [{ answer: '0|0|1\n' }, 'pane_unknown']];
  for (const root of [false, true]) for (const [o, why] of cases) {
    const w = mk({ ...o, root }); const r = await w.restarter().restart();
    assert.deepEqual([row(r, '%1').result, row(r, '%1').why], ['failed', why], JSON.stringify(o));
    assert.deepEqual(w.anySend('%1'), [], 'no key, no respawn'); assert.equal(row(r, '%2').result, 'restarted');
  }
});

test('ACS-T54 §2 a mode that starts between two keys stops the next key, with the same why', async () => {
  const steps = [['after C-u', { modeAt: 1 }, 1], ['after /exit', { modeAt: 2 }, 2], ['before the resume line', { modeAt: 3 }, 3], ['after the menu digit', { modeAt: 4, bgPrompt: true }, 4]];
  for (const [name, o, n] of steps) {
    const w = mk(o); const r = await w.restarter().restart();
    assert.deepEqual([row(r, '%1').result, row(r, '%1').why], ['failed', 'pane_copy_mode'], name);
    assert.equal(w.sends('%1').length, n, `${name}: no key after the mode started`);
  }
  const w = mk({ modeAt: 1, text: 'working (esc to interrupt)' }); const r = await w.restarter().restart({ force: true });
  assert.deepEqual([row(r, '%1').result, row(r, '%1').why], ['failed', 'pane_copy_mode'], 'after Escape');
  assert.deepEqual(w.sends('%1'), [['Escape']]);
  for (const force of [false, true]) { const x = mk({ mode: 1, root: true, text: force ? 'working (esc to interrupt)' : '' }); const y = await x.restarter().restart({ force }); assert.equal(row(y, '%1').result, 'failed'); assert.deepEqual(x.anySend('%1'), []); }
});

test('ACS-T54 §3 each send-keys and respawn-pane has a look at the same pane right before it', async () => {
  for (const o of [{}, { bgPrompt: true }, { root: true }, { text: 'x (esc to interrupt)' }]) {
    const w = mk(o); await w.restarter().restart({ force: true });
    let seen = 0;
    for (const id of ['%1', '%2']) {
      const mine = w.calls.filter((c) => c[0] === 'tmux' && c[c.indexOf('-t') + 1] === id);
      mine.forEach((c, i) => { if (c[1] === 'send-keys' || c[1] === 'respawn-pane') { seen++; assert.equal(mine[i - 1]?.[1], 'display-message', `${JSON.stringify(o)} ${id}: ${c.join(' ')}`); } });
    }
    assert.ok(seen >= 6);
  }
});

test('ACS-T54 §4 typeLine looks before the text and before Enter; a prompt stays queued when it says false', async (t) => {
  const line = 'Desk prompt P-0001: run "desk prompt P-0001", answer with "desk reply P-0001"';
  const a = fakeExec({}); a.modes = { x: '0|1|0' }; assert.equal(await typeLine(a, 'x', line), false); assert.deepEqual(a.sent(), []);
  const b = fakeExec({}); b.modes = { x: ['0|0|0', '0|1|0'] }; assert.equal(await typeLine(b, 'x', line), false);
  assert.deepEqual(b.sent().map((c) => c.args), [['send-keys', '-t', 'x', '-l', line]]);
  const c = fakeExec({}); assert.equal(await typeLine(c, 'x', line), true);
  assert.deepEqual(c.sent().map((x) => x.args), [['send-keys', '-t', 'x', '-l', line], ['send-keys', '-t', 'x', 'Enter']]);
  const d = await promptDesk(t); const me = await d.as('owner'); await me('POST', '/api/prompts', { target: 'manager', text: 'hello' });
  d.exec.modes = { 'desk-pane-1': '0|1|0' }; await d.prompts.deliver();
  assert.deepEqual((await me('GET', '/api/prompts/P-0001')).json.messages.map((m) => m.state), ['queued']);
  assert.ok(!d.audit().some((r) => r.action === 'delivered'));
  assert.equal(d.exec.sent().length, 0);
  assert.equal(await SESS.paneTakesKeys(fakeExec({}), 'x'), true);
});

test('ACS-T54 §5 a dry run sends no key and looks at nothing', async () => {
  const w = mk({ text: 'x (esc to interrupt)' }); const r = await w.restarter().restart({ dryRun: true, force: true });
  assert.equal(r.sessions.length, 2);
  assert.ok(!w.calls.some((c) => c[1] === 'send-keys' || c[1] === 'display-message' || c[1] === 'respawn-pane'));
});

test('ACS-T54 §6 the accounts page words the three new codes and keeps an old code as it is', async () => {
  const { accountsPage } = await import('../public/accounts.js');
  const LIVE = { verified: false, email: null, masked: null, plan: null, slot: null, problem: { code: 'profile_failed', message: 'M', fix: 'F' } };
  const sessions = ['pane_copy_mode', 'pane_dead', 'pane_unknown', 'exit_timeout'].map((why, i) => ({ session: `s${i}`, pane: `%${i}`, result: 'failed', why }));
  const h = harness({ 'GET /api/accounts': [{ name: 'a', plan: 'Max 5x', email: 'masked', active: true }], 'GET /api/accounts/live': LIVE,
    'GET /api/accounts/sessions': { panes: [{ pane: '%0', session: 's0', busy: false }] }, 'POST /api/accounts/restart-sessions': { dryRun: false, counts: { restarted: 0, skipped_busy: 0, failed: 4 }, sessions } });
  await accountsPage(h);
  await h.click(h.$('accRestart'));
  const why = h.$('accRestartResult').querySelectorAll('tr').filter((r) => r.querySelectorAll('td').length).map((r) => r.querySelectorAll('td')[3].textContent);
  assert.deepEqual(why, ['The pane is in scroll mode. Press q in it, then restart again.', 'The program in this pane has ended. Open a new session.',
    'The pane could not be checked, so no key was sent. Look at it, then restart again.', 'exit_timeout']);
  void refusal;
});

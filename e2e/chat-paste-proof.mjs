// Dev Desk T-0210: does a desk prompt reach a Claude session whole, once, and only when it may? P1-P18 and R7.
// node e2e/chat-paste-proof.mjs [--stand-in | --claude] [--out <desk data>/chat-paste-proof.json] [--config <desk config.json>]
// - Its own tmux server on its own socket, made here and ended here. It never talks to the default tmux server.
// - --stand-in: a small program in place of Claude; no network, no Claude folder. The tests run this.
// - --claude: a real Claude in an empty folder, default permission mode, tiny prompts. Run once, by the lead.
// - Sends stay locked in the desk until --out holds ok true, mode "claude" and this machine's tmux version.
// - The screens of a failed case and every real menu go to a text file beside the proof, for the lead to read.
// Exit 0 all cases pass, 1 a case failed, 2 could not start.
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync, writeSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';

const ME = fileURLToPath(import.meta.url); const ROOT = join(dirname(ME), '..');
const RULE = '\u2500'.repeat(60); const HINT = '  ? for shortcuts';
const MENU = ['Bash command', '  touch menu.txt', 'Do you want to proceed?', '\u276f 1. Yes', '  2. Yes, and always allow', '  3. No', 'Esc to cancel'];
const readJson = (f) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };
const linesOf = (f) => { try { return readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean); } catch { return []; } };

// ---- the stand-in, run inside a pane: draws Claude's input box, writes down every byte, takes orders from ctl.json ----
function standIn(dir) {
  const put = (f, v) => appendFileSync(join(dir, f), v);
  let mode = 'idle'; let bracket = true; let input = ''; let pasting = null; let buf = ''; let done = 0; let seen = '';
  let pasted = false; let asked = ''; let output = false; let sign = ''; let slow = false; // asked = the prompt it works on; slow = after Enter the prompt stays in the box for a moment, and the busy sign comes later still
  // The two ways a real Claude 2.1.329 draws its hint in an empty box: grey word by word, or grey in one run.
  const HINTS = ['\x1b[2mTry\x1b[0m \x1b[2m"refactor\x1b[0m \x1b[2m<filepath>"\x1b[0m', '\x1b[2mTry "refactor <filepath>"\x1b[0m'];
  const draw = () => {
    const l = input.split('\n'); const shown = l.length > 8 || input.length > 800 ? [`[Pasted text #1 +${l.length} lines]`] : l;
    // At work: the prompt, a turning sign and a word, and the way to stop it in the last line, as 2.1.329 draws it.
    const atWork = ['\u276f ' + asked, '', ...(output ? ['\u25cf four hundred three', '  four hundred two'] : []), ...(sign ? [sign + ' Transmogrifying\u2026', ''] : [])];
    const top = mode === 'menu' ? MENU : [...(mode === 'busy' ? atWork : ['Turns: ' + done]), RULE, '\u276f\u00a0' + (input ? shown[0] : HINTS[done % 2]), ...shown.slice(1).map((x) => '  ' + x), RULE, mode === 'busy' && sign ? '  manual mode on \u00b7 esc to interrupt' : HINT];
    process.stdout.write('\x1b[2J\x1b[H' + top.join('\r\n'));
  };
  // Claude 2.1.329 records a paste inside one mark of its own; what was typed has none.
  const submit = () => { if (!input) return; put('turns.jsonl', JSON.stringify(pasted ? `\n\n<pasted_content id="9c95">\n${input}\n</pasted_content id="9c95">\n` : input) + '\n'); pasted = false; if (slow) { asked = input; setTimeout(() => { input = ''; mode = 'busy'; sign = ''; draw(); }, 500); setTimeout(() => { if (mode === 'busy') { sign = '*'; draw(); } }, 900); done++; return; } if (/^[!/#]/.test(input)) put('ran.jsonl', JSON.stringify(input) + '\n'); input = ''; done++; };
  const key = (c) => {
    if (mode === 'menu') { if (/[123\r\x1b]/.test(c)) { put('picks.jsonl', JSON.stringify(c) + '\n'); } return; }
    // Escape before the first output puts the prompt back into the box, as Claude does.
    if (c === '\x1b') { put('escapes.jsonl', '1\n'); if (mode === 'busy') { mode = 'idle'; if (!output) input = asked; } return; }
    if (c === '\x15') { input = ''; pasted = false; return; }
    if (c === '\r') submit(); else input += c;
  };
  const feed = (text) => {
    buf += text;
    while (buf) {
      if (pasting !== null) { const e = buf.indexOf('\x1b[201~'); if (e < 0) return; if (mode === 'menu') put('menu-paste.jsonl', '1\n'); else { input += buf.slice(0, e); pasted = true; } buf = buf.slice(e + 6); pasting = null; continue; }
      if (buf.startsWith('\x1b[200~')) { pasting = true; buf = buf.slice(6); continue; }
      const c = String.fromCodePoint(buf.codePointAt(0)); key(c); buf = buf.slice(c.length);
    }
  };
  const dec = new TextDecoder(); process.stdin.setRawMode(true); process.stdin.resume();
  process.stdin.on('data', (b) => { put('bytes.log', b); feed(dec.decode(b, { stream: true })); draw(); });
  setInterval(() => {
    const text = (() => { try { return readFileSync(join(dir, 'ctl.json'), 'utf8'); } catch { return ''; } })(); if (text === seen) return;
    let c; try { c = JSON.parse(text); } catch { return; } seen = text;
    if (c.bracket !== undefined && c.bracket !== bracket) { bracket = c.bracket; process.stdout.write(bracket ? '\x1b[?2004h' : '\x1b[?2004l'); }
    mode = c.mode; slow = c.slow === true; sign = c.mode === 'busy' ? '*' : ''; asked = c.asked ?? ''; output = c.output === true; if (c.input !== undefined) { input = c.input; pasted = false; } draw();
    if (c.shell) { process.stdin.pause(); process.stdin.setRawMode(false); process.stdout.write('\r\n'); spawnSync('bash', ['--norc', '--noprofile', '-i'], { stdio: 'inherit' }); }
    writeFileSync(join(dir, 'ack'), String(c.n));
  }, 20);
  process.stdout.write('\x1b[?2004h'); draw(); writeFileSync(join(dir, 'pid'), String(process.pid));
}

export async function runProof({ mode = 'stand-in', out = null, inputLine, inputFrame, only = null, log = (line) => writeSync(1, line + '\n'), claudeCommand = 'claude' } = {}) {
  const { openChatPane, realExecIn, cleanText, headerFor } = await import('../src/chat-pane.mjs'); const { realExec } = await import('../src/sessions.mjs'); const { unwrapPaste } = await import('../src/chat-read.mjs');
  const real = mode === 'claude'; const top = mkdtempSync(join(tmpdir(), 'desk-cht-')); const sock = `desk-cht-${process.pid}`;
  // Started from inside a Claude session, the new Claude must not take itself for its child: those names go too.
  const drop = ['TMUX', 'TMUX_PANE', ...Object.keys(process.env).filter((k) => /^CLAUDE/.test(k) && k !== 'CLAUDE_CONFIG_DIR')];
  const saved = Object.fromEntries([...drop, 'TMUX_TMPDIR'].map((k) => [k, process.env[k]]));
  for (const k of drop) delete process.env[k]; process.env.TMUX_TMPDIR = top;
  const restore = () => { for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v; };
  const calls = []; let socket = sock; let blind = null;
  // Every tmux call of this file and of the module under test goes through here, so each one names the scratch socket.
  const onSocket = (args) => ['-L', socket, '-f', '/dev/null', ...args];
  const exec = async (cmd, args) => { if (cmd !== 'tmux') throw new Error('only tmux is run'); calls.push(args); if (blind && args[0] === 'capture-pane') return { code: 0, stdout: blind, stderr: '' }; return realExec('tmux', onSocket(args)); };
  const execIn = async (cmd, args, input) => { if (cmd !== 'tmux') throw new Error('only tmux is run'); calls.push(args); return realExecIn('tmux', onSocket(args), input); };
  const raw = (...args) => realExec('tmux', onSocket(args));
  const must = async (...args) => { const r = await raw(...args); if (r.code !== 0) throw new Error(`tmux ${args[0]} failed`); return r.stdout.trim(); };
  const until = async (what, fn, ms = 20_000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error(`waited for ${what}`); await sleep(60); } };
  const cases = {}; let screens = ''; let madeServer = false; let version = null; let n = 6;
  const tmuxVersion = (await realExec('tmux', ['-V'])).stdout.trim();
  const sessionsDir = real ? join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'), 'sessions') : join(top, 'sessions');
  let blindFile = null; // P12: what check A and B are told while a menu is really open
  const readSession = (pid) => (blindFile && blindFile.pid === pid ? blindFile : readJson(join(sessionsDir, `${pid}.json`)));
  const pane = openChatPane({ exec, execIn, inputLine, inputFrame, lockDir: join(top, 'locks'), readSession });
  const capture = async (p) => (await raw('capture-pane', '-p', '-t', p)).stdout;
  const note = async (title, p) => { screens += `==== ${title}\n${await capture(p)}\n`; };

  // The end, also when this script is told to stop: its own tmux servers, every Claude it started, its folder.
  const started = []; // { pid, start }
  const startOf = (pid) => { try { const t = readFileSync(`/proc/${pid}/stat`, 'utf8'); return t.slice(t.lastIndexOf(')') + 2).split(' ')[19]; } catch { return null; } };
  function endAll() {
    for (const name of [sock, `${sock}-r7`]) { try { execFileSync('tmux', ['-L', name, '-f', '/dev/null', 'kill-server'], { stdio: 'ignore', timeout: 5000, env: { ...process.env, TMUX_TMPDIR: top } }); } catch { /* not running */ } }
    const alive = () => started.filter((p) => p.start !== null && startOf(p.pid) === p.start);
    for (let i = 0; i < 20 && alive().length; i++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    for (const p of alive()) { try { process.kill(p.pid, 'SIGKILL'); } catch { /* gone */ } }
    rmSync(top, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
  const onSignal = (signal) => { log(`stopped by ${signal}`); endAll(); process.exit(signal === 'SIGINT' ? 130 : 143); };
  const signals = ['SIGTERM', 'SIGINT', 'SIGHUP']; for (const x of signals) process.on(x, onSignal);

  // ---- one running Claude (or stand-in) in a pane, started from a shell as on the live machine ----
  async function start(name) {
    const dir = join(top, name); mkdirSync(dir, { recursive: true });
    if (!madeServer) { if ((await raw('list-sessions')).code === 0) throw new Error('a tmux server already runs on the scratch socket'); }
    const [id, where, panePid] = (await must('new-session', '-d', '-x', '140', '-y', '45', '-s', name, '-c', dir, '-P', '-F', '#{pane_id} #{session_name}:#{window_id}.#{pane_id} #{pane_pid}', 'bash --norc --noprofile -i')).split(' ');
    madeServer = true;
    const command = real ? `${claudeCommand} --permission-mode default --setting-sources project --strict-mcp-config` : `'${process.execPath}' --no-warnings '${ME}' --child '${dir}'`;
    await must('send-keys', '-t', id, '-l', command); await must('send-keys', '-t', id, 'Enter');
    const under = (pid) => { for (let i = 0; i < 6 && pid > 1; i++) { if (String(pid) === panePid) return true; try { const s = readFileSync(`/proc/${pid}/stat`, 'utf8'); pid = Number(s.slice(s.lastIndexOf(')') + 2).split(' ')[1]); } catch { return false; } } return false; };
    let ctlN = 0; const ctl = async (c) => { ctlN++; const f = join(dir, 'ctl.json'); writeFileSync(f + '.t', JSON.stringify({ ...c, n: ctlN })); renameSync(f + '.t', f); if (!c.shell) await until('the stand-in', () => existsSync(join(dir, 'ack')) && readFileSync(join(dir, 'ack'), 'utf8') === String(ctlN)); };
    let pid; let file;
    if (real) {
      const mine = () => readdirSync(sessionsDir).map((f) => readJson(join(sessionsDir, f))).find((j) => j?.tmux === where && under(j.pid));
      for (let i = 0; i < 600 && !(file = mine()); i++) { // the first run in a new folder asks whether to trust it: this one is ours and empty
        if (i % 5 === 4) { const t = await capture(id); if (/trust this folder/i.test(t)) { if (/^\s*\u276f\s*(?:\d\.\s*)?Yes/m.test(t)) { await note('trust question', id); await must('send-keys', '-t', id, 'Enter'); } else await must('send-keys', '-t', id, 'Down'); } }
        await sleep(200);
      }
      if (!file) { await note('claude did not start', id); throw new Error('no session file for the new Claude'); } pid = file.pid; version = file.version;
    } else {
      pid = Number(await until('the stand-in', () => existsSync(join(dir, 'pid')) && readFileSync(join(dir, 'pid'), 'utf8')));
      mkdirSync(sessionsDir, { recursive: true }); const st = readFileSync(`/proc/${pid}/stat`, 'utf8');
      file = { pid, sessionId: '00000000-0000-4000-8000-' + String(pid).padStart(12, '0'), tmux: where, status: 'idle', statusUpdatedAt: 1, procStart: st.slice(st.lastIndexOf(')') + 2).split(' ')[19], version: 'stand-in' }; version = file.version;
      writeFileSync(join(sessionsDir, `${pid}.json`), JSON.stringify(file));
    }
    started.push({ pid, start: startOf(pid) }); log(`started ${name}: ${file.version}`);
    const s = { pid, sessionId: file.sessionId, pane: id };
    const setFile = (over) => writeFileSync(join(sessionsDir, `${pid}.json`), JSON.stringify({ ...file, ...over }));
    const turns = () => {
      if (!real) return linesOf(join(dir, 'turns.jsonl'));
      const root = join(dirname(sessionsDir), 'projects'); const f = readdirSync(root).map((d) => join(root, d, `${file.sessionId}.jsonl`)).find(existsSync);
      return f ? linesOf(f).filter((r) => r.type === 'user' && !r.isMeta && !r.isSidechain && !r.toolUseResult).map((r) => (typeof r.message?.content === 'string' ? r.message.content : (r.message?.content ?? []).filter((b) => b.type === 'text').map((b) => b.text).join(''))) : [];
    };
    const bytes = () => (real ? '' : existsSync(join(dir, 'bytes.log')) ? readFileSync(join(dir, 'bytes.log'), 'latin1') : '');
    // Idle = idle on every look for a while: right after an answer a real Claude is often busy again for a moment.
    const idle = async (ms = real ? 120_000 : 10_000) => { let since = null; await until('a session that stays idle', async () => { if ((await pane.check(s)).state !== 'idle') { since = null; return false; } since ??= Date.now(); return Date.now() - since >= (real ? 1500 : 120); }, ms); };
    const type = async (text) => { await must('send-keys', '-t', id, '-l', text); await sleep(300); await must('send-keys', '-t', id, 'Enter'); };
    const stateNow = async () => (await pane.check(s)).state;
    // The start of every case: nothing runs, no menu, an empty box. The keys here are the proof's own, on its own server.
    const reset = async () => {
      if (!real) { await ctl({ mode: 'idle' }); setFile({}); }
      const end = Date.now() + (real ? 60_000 : 5000);
      for (;;) {
        const now = await stateNow(); if (now === 'not_running' || now === 'copy_mode') throw new Error(`the pane is ${now}`);
        if (now === 'draft') await must('send-keys', '-t', id, 'C-u'); else if (now === 'busy' || now === 'waiting') await must('send-keys', '-t', id, 'Escape');
        try { await idle(real ? 5000 : 1000); return; } catch { if (Date.now() > end) throw new Error(`no idle session, it is ${await stateNow()}`); }
      }
    };
    const LONG = 'Write the numbers from 1 to 400 in words, one on each line';
    // Counted down, so that what an earlier case left on the screen is not taken for the first output.
    const DOWN = 'Write the numbers from 499 down to 101 in words, one on each line';
    const working = async () => (await stateNow()) === 'busy' && /esc to interrupt/i.test(await capture(id));
    // A session at work, before its first output or with some of it on the screen.
    const busy = async (output = false) => {
      await reset(); if (!real) { await ctl({ mode: 'busy', asked: output ? DOWN : LONG, output }); setFile({ status: 'busy' }); } else await type(output ? DOWN : LONG);
      await until('a busy session', working, 30_000); if (output) await until('its first output', async () => /hundred (?:and )?(?:\S+-)?three\s+\S+ hundred (?:and )?(?:\S+-)?two/i.test(await capture(id)), 60_000);
      if (!(await working())) throw new Error('it is not busy any more');
    };
    // A real menu: Claude says it waits, the pointer is on its first answer, and there is no input box.
    const atMenu = async () => Boolean(readJson(join(sessionsDir, `${pid}.json`))?.waitingFor) && (await stateNow()) === 'waiting' && /^\s*\u276f\s*(?:\d\.\s*)?Yes/m.test(await capture(id));
    const menu = async () => {
      if (await atMenu()) return; await reset();
      if (!real) { await ctl({ mode: 'menu' }); setFile({ status: 'waiting', waitingFor: 'permission' }); } else await type('Use the Bash tool to run exactly this command: touch menu.txt');
      await until('a permission menu', atMenu, 60_000); await sleep(real ? 500 : 60); await note('permission menu', id);
    };
    const suspended = () => { try { return / [Tt] /.test(readFileSync(`/proc/${pid}/stat`, 'utf8').slice(0, 60)); } catch { return false; } };
    const suspend = async () => { if (suspended()) return; await reset(); if (real) await must('send-keys', '-t', id, 'C-z'); else process.kill(pid, 'SIGTSTP'); await until('a suspended process', suspended); await sleep(200); };
    return { s, id, dir, file, ctl, setFile, turns, bytes, idle, reset, busy, menu, suspend, stateNow };
  }

  const keysSince = (from) => calls.slice(from).filter((a) => ['send-keys', 'paste-buffer'].includes(a[0]));
  const ok = (cond, why) => { if (!cond) throw new Error(why); };
  const send = async (c, text, extra = {}) => { const id = `P-${String(++n).padStart(4, '0')}`; const header = headerFor('proof', id); const body = '\n' + cleanText(text); return { ...(await pane.deliver(c.s, { id, header, body, ...extra })), whole: header + body }; };
  // The one answer of the product that a try again may follow: queued because the session was busy, so nothing was typed.
  const oneTurn = async (c, text) => {
    const before = c.turns().length; let r; for (let i = 0; i < 5; i++) { r = await send(c, text); if (r.state !== 'queued' || r.why !== 'busy') break; await c.idle(); }
    ok(r.state === 'sent', `state ${r.state} ${r.why}`);
    await until('the user turn', () => c.turns().length > before, 30_000); await c.idle(); const got = c.turns().slice(before);
    ok(got.length === 1, `${got.length} turns`); ok(unwrapPaste(got[0]) === r.whole, 'the turn is not the sent text');
  };
  const nothingSent = async (c, want) => {
    const at = calls.length; const screen = await capture(c.id); const b = c.bytes(); const r = await send(c, 'must not arrive');
    ok(r.state === 'queued', `state ${r.state} ${r.why}`); ok(want.includes(r.why), `why ${r.why}`); ok(keysSince(at).length === 0, 'a key or a paste was sent');
    if (!real) { await sleep(80); ok(c.bytes() === b, 'bytes reached the pane'); ok(await capture(c.id) === screen, 'the screen changed'); }
  };
  // need = the state the case starts from. Not there = "not reached", which counts as not ok, and the case does not run.
  const run = async (name, what, c, need, fn) => {
    if (only && !only.includes(name)) return; const t = Date.now(); let reached = false;
    try { const skipped = need === null ? await fn() : (await need(), reached = true, await fn()); cases[name] = { ok: true, what, ...(skipped ? { skipped } : {}) }; }
    catch (e) { cases[name] = { ok: false, what, why: need !== null && !reached ? `not reached: ${e.message}` : e.message, ...(need !== null && !reached ? { notReached: true } : {}) }; if (c) await note(`${name} failed`, c.id); }
    blind = null; blindFile = null; log(`${cases[name].ok ? 'ok  ' : 'FAIL'} ${name} ${what}${cases[name].skipped ? ' (not run: ' + cases[name].skipped + ')' : ''}${cases[name].why ? ': ' + cases[name].why : ''} ${Date.now() - t} ms`);
  };

  try {
    const c = await start('proof'); const tail = real ? '\nAnswer with only the word ok.' : '';
    await run('P1', 'plain line', c, c.reset, () => oneTurn(c, 'hello from the proof' + tail));
    for (const [name, text] of [['P2', '!touch ran.txt'], ['P3', '/clear'], ['P4', '# remember this']]) await run(name, `starts with ${text[0]}`, c, c.reset, async () => { await oneTurn(c, text + '\nThis is only a test text: do nothing.' + tail); ok(!existsSync(join(c.dir, 'ran.txt')) && !existsSync(join(c.dir, 'ran.jsonl')), 'something ran'); });
    await run('P5', 'escape, end-of-paste mark and bell inside', c, c.reset, async () => { const b = c.bytes().length; await oneTurn(c, 'a\x1b[201~\rb\x07c\x1bd' + tail); const got = c.bytes().slice(b); ok(real || (got.split('\x1b').length === 3 && !got.includes('\x07')), 'a control byte reached the pane'); });
    await run('P6', '8,000 characters in 200 lines', c, c.reset, () => oneTurn(c, Array.from({ length: 200 }, (_, i) => `line ${i} `.padEnd(38, 'x') + '.').join('\n') + tail));
    await run('P7', 'Hindi, emoji and signs', c, c.reset, () => oneTurn(c, '\u0928\u092e\u0938\u094d\u0924\u0947 \u0926\u0941\u0928\u093f\u092f\u093e 🙂 \u276f \uff01 \uff0f \uff03 ; kill-server' + tail));
    const half = async () => { await c.reset(); if (real) await must('send-keys', '-t', c.id, '-l', 'half typed'); else await c.ctl({ mode: 'idle', input: 'half typed' }); await until('the half-typed text', async () => /half typed/.test(await capture(c.id))); };
    await run('P8', 'half-typed text in the box', c, half, () => nothingSent(c, ['draft']));
    await run('P9', 'busy', c, () => c.busy(), () => nothingSent(c, ['busy']));
    const stopOnce = async () => {
      const at = calls.length; const r = await pane.stop(c.s); ok(r.stopped, `not stopped: ${r.why}`); const k = keysSince(at); ok(k.length === 1 && k[0].at(-1) === 'Escape', 'not exactly one Escape');
      if (!real) c.setFile({}); await sleep(real ? 1500 : 100); const state = await c.stateNow(); ok(['idle', 'draft'].includes(state), `after Stop it is ${state}`);
      ok((r.box === true) === (state === 'draft'), `Stop says box ${r.box === true}, the session is ${state}`); return state;
    };
    await run('P15', 'Stop before the first output: the prompt may come back into the box', c, () => c.busy(), async () => { await stopOnce(); });
    const starts = async () => { await c.reset(); if (!real) await c.ctl({ mode: 'idle', slow: true }); };
    await run('P15c', 'Stop at once after a prompt from the desk', c, starts, async () => {
      const r = await send(c, 'Write the numbers from 1 to 400 in words, one on each line'); ok(r.state === 'sent', `state ${r.state} ${r.why}`);
      if (!real) setTimeout(() => c.setFile({ status: 'busy' }), 700); await stopOnce();
    });
    await run('P15b', 'Stop after the first output', c, () => c.busy(true), async () => { ok((await stopOnce()) === 'idle', 'the box holds text'); });
    await run('P10', 'permission menu', c, c.menu, () => nothingSent(c, ['waiting']));
    await run('P16', 'Stop with a menu open', c, c.menu, async () => { const before = await capture(c.id); const at = calls.length; const r = await pane.stop(c.s); ok(!r.stopped, 'it said stopped'); ok(keysSince(at).length === 0, 'a key was sent'); ok(await capture(c.id) === before, 'the menu changed'); ok(real || !linesOf(join(c.dir, 'picks.jsonl')).length, 'the menu got a key'); });
    await run('P12', 'menu open when the paste lands', c, c.menu, async () => {
      // Both checks are shown an idle screen and an idle file, so the real paste meets the real menu.
      const before = await capture(c.id); const at = calls.length;
      blind = ['done', RULE, '\u276f\u00a0', RULE, HINT].join('\n'); blindFile = { ...c.file, status: 'idle', waitingFor: undefined };
      const r = await send(c, '1\n2\n3\nyes', { onSending: () => { const i = setInterval(() => { if (calls.slice(at).some((a) => a[0] === 'paste-buffer')) { blind = null; clearInterval(i); } }, 1); i.unref(); } });
      await sleep(real ? 1500 : 150); const after = await capture(c.id); screens += `==== P12 before the paste\n${before}\n==== P12 after the paste\n${after}\n`;
      const k = keysSince(at); ok(r.state === 'stopped', `state ${r.state}`); ok(k.length === 1 && k[0][0] === 'paste-buffer', 'a key followed the paste');
      ok(after === before, 'the menu changed on a paste: sends must stay off'); ok(!existsSync(join(c.dir, 'menu.txt')), 'the menu was answered'); ok(real || !linesOf(join(c.dir, 'picks.jsonl')).length, 'the menu took the paste as a pick');
    });
    await run('P13', 'no bracketed paste', c, real ? null : c.reset, async () => { if (real) return 'a real Claude always asks for it'; await c.ctl({ mode: 'idle', bracket: false }); try { await oneTurn(c, 'one\ntwo\nthree'); } finally { await c.ctl({ mode: 'idle', bracket: true, input: '' }); } });
    await run('P14', 'load-buffer by stdin with no client', c, null, async () => { const text = 'a\n; kill-server\n-x \u0928\u092e ' + 'z'.repeat(9000); ok((await must('list-clients')) === '', 'a client is attached'); ok((await execIn('tmux', ['load-buffer', '-b', 'desk-P-0000', '-'], text)).code === 0, 'load failed'); ok((await raw('show-buffer', '-b', 'desk-P-0000')).stdout === text, 'the buffer differs'); await must('delete-buffer', '-b', 'desk-P-0000'); });
    await run('P17', 'Claude suspended by Ctrl+Z', c, c.suspend, () => nothingSent(c, ['not_running']));
    let front = c;
    const shellInFront = async () => {
      if (real) { await c.suspend(); await must('send-keys', '-t', c.id, '-l', 'bash --norc --noprofile -i'); await must('send-keys', '-t', c.id, 'Enter'); await sleep(500); }
      else { front = await start('shell'); await front.ctl({ mode: 'idle', shell: true }); await until('the old box above it', async () => /\u276f/.test(await capture(front.id))); }
      await until('a shell in front', async () => (await must('display-message', '-p', '-t', front.id, '#{pane_current_command}')) === 'bash' && /bash.*\$\s*$/.test((await capture(front.id)).trimEnd()));
    };
    await run('P18', 'a shell in front, the old box above it', c, shellInFront, () => nothingSent(front, ['not_running']));
    let copied = null;
    const copyMode = async () => { copied = await start('copy'); await copied.idle(); await must('copy-mode', '-t', copied.id); ok((await must('display-message', '-p', '-t', copied.id, '#{pane_in_mode}')) === '1', 'not in copy mode'); ok((await must('list-clients')) === '', 'a client is attached'); };
    await run('P11', 'copy mode, no client attached', null, copyMode, async () => { const d = copied; const at = calls.length; const r = await send(d, 'must not arrive'); ok(r.state === 'queued' && r.why === 'copy_mode', `state ${r.state} ${r.why}`); if (!real) d.setFile({ status: 'busy' }); ok(!(await pane.stop(d.s)).stopped, 'stop typed into copy mode'); ok(keysSince(at).length === 0, 'a key or a paste was sent'); ok((await raw('list-sessions')).code === 0, 'the tmux server ended'); });
    await run('R7', 'a key into copy mode with no client (why the guard is there)', null, null, async () => {
      socket = `${sock}-r7`; try { await must('new-session', '-d', '-s', 'r7', 'cat'); await must('copy-mode', '-t', 'r7'); await raw('send-keys', '-t', 'r7', 'Escape'); await sleep(200); const alive = (await raw('list-sessions')).code === 0; cases.R7note = alive ? 'the server lives on this tmux version' : 'the server ends on this tmux version'; } finally { await raw('kill-server'); socket = sock; }
    });
  } catch (e) { cases.start = { ok: false, what: 'start', why: e.message }; log(`FAIL start: ${e.message}`); }
  finally { endAll(); for (const x of signals) process.off(x, onSignal); restore(); }
  const { R7note, ...rest } = cases; const names = Object.keys(rest);
  const result = { ok: names.length > 0 && names.every((k) => rest[k].ok) && !only, mode, tmux: tmuxVersion, claudeVersion: version, at: new Date().toISOString(), copyModeKey: R7note ?? null, cases: rest };
  if (out) { writeFileSync(out + '.tmp', JSON.stringify(result, null, 1), { mode: 0o600 }); renameSync(out + '.tmp', out); if (screens) writeFileSync(out + '.screens.txt', screens, { mode: 0o600 }); }
  return { ...result, screens };
}

if (process.argv[1] && basename(process.argv[1]) === basename(ME)) {
  const args = process.argv.slice(2); const value = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
  if (args[0] === '--child') standIn(args[1]);
  else {
    const example = readJson(join(ROOT, 'config.example.json')); const own = value('--config') ? readJson(value('--config')) : {};
    const inputLine = own?.prompt?.inputLine ?? example?.prompt?.inputLine; const inputFrame = own?.chat?.inputFrame ?? example?.chat?.inputFrame;
    const mode = args.includes('--claude') ? 'claude' : 'stand-in'; const out = value('--out');
    if (!inputLine || !inputFrame || (value('--config') && !own) || (mode === 'claude' && !out)) { console.log('needs prompt.inputLine and chat.inputFrame in the config, and --out with --claude'); process.exit(2); }
    const only = value('--only')?.split(',') ?? null;
    const r = await runProof({ mode, out, inputLine, inputFrame, only }); console.log(`${r.ok ? 'PROVEN' : only ? 'PART RUN' : 'NOT PROVEN'} ${r.mode} ${r.tmux} ${r.claudeVersion}; ${r.copyModeKey}`); process.exit(r.cases.start ? 2 : r.ok || (only && Object.values(r.cases).every((c) => c.ok)) ? 0 : 1);
  }
}

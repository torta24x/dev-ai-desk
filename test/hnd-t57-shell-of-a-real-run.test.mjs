// HND-T57 [sev:critical] Dev Desk T-0247: the shell door of a real handover: a person at a terminal, his passcode, and the words of the page.
// Owner words (2026-12-24, verbatim): "we can initiate it either via dev desk or otherwise"
// HND-T57 s1 no terminal = refused, for each order, also with the passcode in a pipe or in the environment. Looking needs no terminal.
// HND-T57 s2 the right passcode at a terminal: one order, one service. The passcode is not shown, and is in no argument, output, log, file or process list.
// HND-T57 s3 a wrong one, five of them (counted together with the page), and a person who gives up: nothing is ordered.
// HND-T57 s4 the exit codes: 0 fine, 2 wrong use, 3 fails, 4 it waits for you. s5 the same words as the page. s6 off = not even the question.
import { cliOf } from '../src/handover-cli.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openPasscodes } from '../src/auth.mjs';
import { openDoor } from '../src/handover-door.mjs';
import { CONTRACT, say } from '../src/handover-contract.mjs';
import { openHandoverStore } from '../src/handover-store.mjs';
import { cliBox, CLI, modeOf, sessionRow, snapshotOf, walk, cleanEnv } from './hnd-engine-box.mjs';
import { answer, handoverWorld } from './fixtures/handover-desk.mjs';

const PASS = 'a made-up passcode 1234 zebra', WRONG = 'wrong giraffe passcode 77', RUN = 'H-20261224-230000-abcd';
const START = ['start', '--from', 'alpha', '--to', 'beta', '--flow-after', 'advanced3'];

// A real terminal for one command. It types when the question stands, and looks at the arguments of every process of this user until the end.
const PTY = `
import json, os, pty, select, signal, sys, time
o = json.loads(sys.stdin.readline()); pid, fd = pty.fork()
if pid == 0:
    os.chdir(o['cwd']); os.execvpe(o['argv'][0], o['argv'], o['env'])
out = b''; typed = False; seen = []; end = time.time() + o['sec']
def look():
    for p in os.listdir('/proc'):
        if p.isdigit():
            try:
                with open('/proc/' + p + '/cmdline', 'rb') as f:
                    if o['hunt'].encode() in f.read(): seen.append(p)
            except OSError: pass
while True:
    r, _, _ = select.select([fd], [], [], 0.05)
    if r:
        try: b = os.read(fd, 65536)
        except OSError: b = b''
        if not b: break
        out += b
    if typed: look()
    if not typed and o['type'] is not None and b'Desk passcode' in out:
        time.sleep(0.2); os.write(fd, o['type'].encode()); typed = True
    if time.time() > end: os.kill(pid, signal.SIGKILL); break
code = os.waitstatus_to_exitcode(os.waitpid(pid, 0)[1]) if hasattr(os, 'waitstatus_to_exitcode') else (lambda s: os.WEXITSTATUS(s) if os.WIFEXITED(s) else -os.WTERMSIG(s))(os.waitpid(pid, 0)[1])
print(json.dumps({'code': code, 'out': out.decode('utf8', 'replace').replace('\\r\\n', '\\n'), 'typed': typed, 'seen': seen}))
`;
function world(t, { on = true, owners = ['owner'] } = {}) {
  const b = cliBox(t), config = JSON.parse(readFileSync(join(b.deskHome, 'config.json'), 'utf8')); Object.assign(config, { users: ['owner', 'other'], owners }); Object.assign(config.handover, { send: on, park: on, beatSec: 1, beatStaleSec: 3 }); writeFileSync(join(b.deskHome, 'config.json'), JSON.stringify(config));
  const codes = join(b.deskHome, 'passcodes.json'); openPasscodes(codes).set('owner', PASS); const helper = join(b.top, 'terminal-helper.py'); writeFileSync(helper, PTY);
  const run = (cmd, args, input, env = b.env) => new Promise((r) => { const p = spawn(cmd, args, { env, cwd: b.top, stdio: ['pipe', 'pipe', 'pipe'] }); let out = '', err = ''; p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (err += d)); p.stdin.on('error', () => {}); p.stdin.end(input); p.on('close', (code) => r({ code, out, err, all: out + err })); });
  const w = { ...b, store: () => openHandoverStore({ file: b.file }), services: () => b.calls().filter((c) => c.cmd === 'systemd-run'), keys: () => b.calls().filter((c) => c.cmd === 'tmux' && /send-keys|paste-buffer|load-buffer|kill|respawn|new-/.test(c.args[0])),
    pipe: (args, input = '', env = {}) => run(process.execPath, ['--no-warnings', CLI, ...args], input, { ...b.env, ...env }),
    // text = what the person types (with its Enter); null = the question is not expected
    terminal: async (args, text, { hunt = PASS, sec = 60 } = {}) => { const r = await run('python3', [helper], `${JSON.stringify({ argv: [process.execPath, '--no-warnings', CLI, ...args], env: b.env, cwd: b.top, type: text, hunt, sec })}\n`, cleanEnv()); assert.equal(r.code, 0, r.err); return JSON.parse(r.out); },
    orders: () => { const s = w.store(); try { return { runs: s.runs({ limit: 9 }), pending: s.runs({ limit: 9 }).filter((r) => s.pending(r.id)).length }; } finally { s.end(); } } };
  // An open run, made as the engine leaves it when it waits for the owner. The journal says which sessions have ended.
  w.open = ({ id = RUN, state = 'READY', waiting = 'owner_continue', owner = true, live = false, close = null, ended = ['one', 'two'], names = [], createdAt = new Date().toISOString() } = {}) => {
    const s = w.store(); s.createRun({ id, kind: 'real', from: 'alpha', to: 'beta', flowBefore: 'advanced2', flowAfter: 'advanced3', startedBy: 'owner', door: 'cli', dir: join(b.runsDir, id), contract: CONTRACT, createdAt }, { data: { fromAtLimit: false, parkLast: [] } });
    const mine = s.take(id, 'made-up-engine', '2000'); mine.putLook({ snapshot: snapshotOf([sessionRow('one', 1), sessionRow('two', 2)]), checks: [] }); mine.patch({ state }); for (const n of ['one', 'two']) mine.put(n, { packet: 'own' });
    for (const session of ended) for (const what of ['intent', 'done']) mine.note({ run: id, phase: 4, session, step: 'exit', what });
    if (waiting) { const v = { ...say(waiting, { from: 'alpha', to: 'beta', n: 2, names, run: id, dir: join(b.runsDir, id) }), names, owner, at: new Date().toISOString() }; mine.put(null, { waiting: v, stopped: owner }); mine.patch({ wait: waiting }); }
    if (close) mine.close(close); else if (!live) mine.leave(); s.end(); return id;
  };
  w.nothing = (why) => { assert.deepEqual(w.services(), [], `${why}: a service was started`); assert.deepEqual(w.keys(), [], `${why}: keys`); assert.equal(w.orders().pending, 0, `${why}: an order was written down`); };
  return w;
}
const ORDERS = [['continue'], ['continue', '--as-live'], ['abort'], ['back-out'], ['back'], ['session', 'one', '--accept'], [...START], [...START, '--from-at-limit']];

test('HND-T57 s1 without a terminal every order is refused, with the passcode in a pipe or in the environment too', async (t) => {
  const w = world(t); w.open(); const runs = w.orders().runs.length;
  for (const args of ORDERS) for (const [why, input, env] of [['a script', '', {}], ['a pipe', `${PASS}\n`, {}], ['the environment', '', { DESK_PASSCODE: PASS, PASSCODE: PASS, HANDOVER_PASSCODE: PASS }]]) { const r = await w.pipe(args, input, env); assert.equal(r.code, 2, `${args} by ${why}: ${r.all}`); assert.match(r.err, /terminal/); assert.match(r.err, /fix: /); assert.ok(!r.all.includes(PASS)); }
  w.nothing('no terminal'); assert.equal(w.orders().runs.length, runs, 'no new run');
});
test('HND-T57 s1 a passcode as an argument is wrong use, is not taken, and is not said again', async (t) => {
  const w = world(t); w.open(); for (const args of [['continue', '--passcode', PASS], ['continue', `--passcode=${PASS}`], ['continue', RUN, PASS], ['continue', '--as', 'owner', RUN, PASS]]) { const r = await w.terminal(args, `${PASS}\r`, { hunt: 'never there' }); assert.equal(r.code, 2, r.out); assert.equal(r.typed, false, 'it asks nothing'); assert.ok(!r.out.includes(PASS), `it shows it: ${r.out}`); } w.nothing('as an argument');
});
test('HND-T57 s1 looking needs no terminal and no passcode', async (t) => { const w = world(t); w.open(); for (const args of [['status'], ['status', RUN], ['doctor']]) { const r = await w.pipe(args); assert.ok([0, 3, 4].includes(r.code), `${args}: ${r.code} ${r.all}`); assert.ok(!/terminal|passcode/i.test(r.err), r.err); } const r = await w.pipe([...START, '--dry-run']); assert.ok([0, 3].includes(r.code), r.all); assert.match(r.out, /dry run/); w.nothing('looking'); });

const everywhere = (w) => walk(w.top).filter((p) => { try { return readFileSync(p).includes(PASS); } catch { return false; /* a folder */ } });
test('HND-T57 s2 start at a terminal: one run, one service, and the passcode is nowhere', async (t) => {
  const w = world(t); const r = await w.terminal(START, `${PASS}\r`); assert.equal(r.typed, true, r.out); const { runs } = w.orders(); assert.equal(runs.length, 1, r.out); assert.deepEqual([runs[0].kind, runs[0].from, runs[0].to, runs[0].flowAfter, runs[0].startedBy, runs[0].door], ['real', 'alpha', 'beta', 'advanced3', 'owner', 'cli']);
  const [one, ...more] = w.services(); assert.equal(more.length, 0); assert.ok(one.args.includes('--unit=desk-handover')); assert.ok(one.args.includes(runs[0].id)); assert.match(r.out, /alpha to beta/, 'it says before the question what it does'); assert.ok(r.out.indexOf('alpha to beta') < r.out.indexOf('Desk passcode'));
  assert.ok(!r.out.includes(PASS) && !r.out.includes('zebra'), 'the terminal shows it'); assert.ok(!JSON.stringify(w.calls()).includes(PASS), 'an argument of a program'); assert.deepEqual(r.seen, [], 'the process list'); assert.deepEqual(everywhere(w), [], 'a file'); assert.deepEqual(w.keys(), []);
  assert.equal(r.code, 3, 'the service here never works: that is said, with its exit code'); assert.match(r.out, /engine has stopped/i);
});
test('HND-T57 s2 each order goes in once, by its owner, and the passcode is nowhere', async (t) => {
  for (const [args, open, what] of [[['continue'], {}, 'continue'], [['continue', '--as-live'], { state: 'TO_DEAD', waiting: 'to_dead' }, 'continue'], [['abort'], { state: 'PAUSING', waiting: 'packet_refused', ended: [] }, 'abort'], [['back-out'], {}, 'back_out']]) await t.test(args.join(' '), async (s) => {
    const w = world(s); w.open(open); const r = await w.terminal(args, `${PASS}\r`); assert.equal(w.services().length, 1, r.out); const { DatabaseSync } = await import('node:sqlite'); const db = new DatabaseSync(w.file, { readOnly: true }); const all = db.prepare('SELECT run, what, args, by_whom, door FROM handover_orders').all().map((o) => ({ ...o })); db.close();
    assert.deepEqual(all, [{ run: RUN, what, args: JSON.stringify(what === 'continue' ? { asLive: args.includes('--as-live') } : {}), by_whom: 'owner', door: 'cli' }]); assert.ok(!r.out.includes(PASS)); assert.deepEqual(r.seen, []); assert.deepEqual(everywhere(w), []);
  });
});

test('HND-T57 s3 a wrong passcode, or a person who gives up, orders nothing', async (t) => {
  const w = world(t); w.open(); const bad = await w.terminal(['continue'], `${WRONG}\r`, { hunt: WRONG }); assert.equal(bad.code, 3, bad.out); assert.match(bad.out, /wrong passcode/); assert.match(bad.out, /fix: /); assert.ok(!bad.out.includes('giraffe')); assert.deepEqual(bad.seen, []);
  for (const [why, keys] of [['Ctrl-C', '\x03'], ['Ctrl-D', '\x04'], ['half a passcode, then Ctrl-C', 'a made-up\x03'], ['only Enter', '\r']]) { const r = await w.terminal(['continue'], keys); assert.notEqual(r.code, 0, why); assert.ok(!/order is written|Starting/i.test(r.out), `${why}: ${r.out}`); } w.nothing('no right passcode'); assert.ok(!readFileSync(join(w.deskHome, 'handover-tries.log'), 'utf8').includes('giraffe')); assert.equal(modeOf(join(w.deskHome, 'handover-tries.log')), '600');
});
test('HND-T57 s3 a slip that is taken back with Backspace or Ctrl-U does not count', async (t) => { const w = world(t); w.open(); const r = await w.terminal(['continue'], `nonsense\x15${PASS}x\x7f\r`); assert.equal(w.services().length, 1, r.out); });
test('HND-T57 s3 wrong tries at the page close the shell too', async (t) => {
  const w = world(t); w.open(); const page = openDoor({ passcodes: openPasscodes(join(w.deskHome, 'passcodes.json')), owners: ['owner'], file: join(w.deskHome, 'handover-tries.log') }); for (let i = 0; i < 5; i++) assert.throws(() => page.pass('owner', WRONG)); const r = await w.terminal(['continue'], `${PASS}\r`); assert.equal(r.code, 3); assert.match(r.out, /15 minutes/); w.nothing('locked');
});
test('HND-T57 s3 who is no owner, and a desk with two owners', async (t) => {
  const w = world(t, { owners: ['owner', 'second'] }); w.open(); const who = await w.terminal(['continue'], null); assert.equal(who.code, 2, who.out); assert.match(who.out, /--as/); const no = await w.terminal(['continue', '--as', 'other'], `${PASS}\r`); assert.equal(no.code, 3, no.out); assert.match(no.out, /only an owner/); w.nothing('not named'); await w.terminal(['continue', '--as', 'owner'], `${PASS}\r`); assert.equal(w.services().length, 1);
});

test('HND-T57 s4 the exit codes', async (t) => {
  const code = async (args, open) => { const w = world(t); if (open) w.open(open); const r = await w.pipe(args); return [r.code, r.all]; };
  const is = async (want, args, open) => { const [got, text] = await code(args, open); assert.equal(got, want, `${args.join(' ')} ${JSON.stringify(open ?? {})}: ${text}`); };
  await is(0, ['status']); await is(4, ['status'], {}); await is(4, ['status', RUN], { state: 'PARK_STUCK', waiting: 'pane_draft', names: ['one'] }); await is(3, ['status'], { state: 'PARKING', waiting: null }); await is(0, ['status'], { state: 'PARKING', waiting: null, live: true }); await is(0, ['status'], { state: 'VERIFYING', waiting: null, close: 'CLOSED' }); await is(3, ['status', 'H-20200101-000000-0000']);
  for (const args of [[], ['frobnicate'], ['continue', 'a', 'b'], ['session', 'one'], ['session', '--accept'], ['session', 'one', '--accept', '--send-again'], ['status', '--as-live'], ['abort', '--force'], ['start', '--as-live'], ['doctor', RUN]]) await is(2, args, {});
});
test('HND-T57 s4 an order that is not possible now is refused before a service starts', async (t) => {
  for (const [args, open, words] of [[['abort'], {}, /cannot be aborted/], [['back'], {}, /cannot be done now/], [['session', 'nobody', '--accept'], {}, /cannot be done now/]]) { const w = world(t); w.open(open); const r = await w.terminal(args, `${PASS}\r`); assert.equal(r.code, 3, `${args}: ${r.out}`); assert.match(r.out, words); assert.match(r.out, /fix: /); w.nothing(args.join(' ')); }
  const w = world(t); const r = await w.terminal(['continue'], null); assert.equal(r.code, 3, r.out); assert.match(r.out, /no such run/); w.nothing('no run');
});

test('HND-T57 s5 the shell says the same words as the page', async (t) => {
  const P = await import('../public/handover.js'); const CASES = [{}, { state: 'PARK_STUCK', waiting: 'pane_draft', names: ['one'], ended: ['two'] }, { state: 'TO_DEAD', waiting: 'to_dead' }, { state: 'PAUSING', waiting: 'packet_missing', owner: false, live: true, ended: [], names: ['one'] }, { state: 'PARKING', waiting: null, ended: ['one'] }, { state: 'VERIFYING', waiting: null, close: 'CLOSED' }, { state: 'PAUSING', waiting: null, close: 'ABORTED', ended: [] }];
  for (const [i, open] of CASES.entries()) await t.test(JSON.stringify(open), async (s) => {
    const w = world(s); w.open(open); const { openFromEnv } = await import('../src/handover-run.mjs'); const e = await openFromEnv({ env: w.env }); const v = e.view(RUN); e.end(); const shell = (await w.pipe(['status'])).out;
    const page = await handoverWorld(s, P, { list: answer([JSON.parse(JSON.stringify({ ...v, step: v.card }))], { real: true }) }); await page.open(); const flat = shell.replace(/\s+/g, ' '); assert.ok(v.run.id === RUN && i >= 0);
    for (const id of ['what', 'waits', 'you']) { const text = page.one(`handover-${id}`).textContent; assert.ok(text.length > 3 && flat.includes(text), `${id} "${text}" is not in: ${shell}`); }
    if (open.state === 'PARKING') assert.ok(/ \S*\/bin\/handover\.mjs$/.test(v.cli) && page.one('handover-you').textContent.includes(`${v.cli} continue`), 'the command has whole paths');
    if (v.card && !v.run.closedAt) for (const line of [v.card.title, ...v.card.lines]) { assert.ok(flat.includes(line), `the shell: ${line}`); assert.ok(page.one('handover-owner-step').textContent.includes(line), `the page: ${line}`); }
    const COMMAND = Object.fromEntries(Object.entries({ continue: 'continue', abort: 'abort', back_out: 'back-out', back: 'back', continue_as_live: 'continue --as-live', accept_all: 'accept-all', close: 'close' }).map(([k, x]) => [k, `${cliOf(w.env)} ${x}`])); const buttons = page.root.querySelectorAll('button').map((b) => b.dataset.testid).filter((x) => x?.startsWith('handover-act-')).map((x) => x.slice('handover-act-'.length));
    const typed = /You can type: (.*)/.exec(shell)?.[1].split(' | ') ?? []; assert.deepEqual(typed, buttons.map((x) => COMMAND[x]), 'what can be typed is what can be pressed');
  });
});

test('HND-T57 s6 off: a real start is refused before any question, and the open run can still be looked at', async (t) => {
  const w = world(t, { on: false }); const r = await w.terminal(START, null); assert.equal(r.code, 3, r.out); assert.match(r.out, /not switched on yet/); assert.ok(!/Desk passcode/.test(r.out)); w.nothing('off'); assert.equal(w.orders().runs.length, 0); w.open(); assert.equal((await w.pipe(['status'])).code, 4); const c = await w.terminal(['continue'], `${PASS}\r`); assert.equal(c.code, 3, c.out); w.nothing('off, continue');
});
// The end as the engine leaves it: both have answered, then the record says who is not open.
function endOf(w, state, notBack) {
  const s = w.store(), mine = s.take(RUN, 'made-up-end', '2999'); for (const session of ['one', 'two']) { for (const what of ['intent', 'done']) mine.note({ run: RUN, phase: 6, session, step: 'start', what }); mine.put(session, { marker: true, prefix: true, code: session === 'two' && notBack.length ? 'marker_missing' : null }); }
  mine.put(null, { waiting: null, notBack, endLive: { slot: state === 'CLOSED' ? 'beta' : 'alpha', verified: true, code: null } }); if (state === 'CLOSED') mine.patch({ result: notBack.length ? 'WARN' : 'PASS' }); mine.close(state); s.end();
}
const LINE = 'cd /a && claude --resume made-up', DOWN = [{ name: 'two', lines: [LINE], unsure: false }], MAYBE = [{ name: 'two', lines: ['ps -C claude'], unsure: true }];
const rowOf = (out, name) => out.split('\n').find((l) => l.startsWith(`${name} `)) ?? '';
test('HND-T57 s5 the table of an ended run: who is not open is not said to work, in the words of the page', async (t) => {
  const P = await import('../public/handover.js'), { openFromEnv } = await import('../src/handover-run.mjs');
  for (const state of ['CLOSED', 'BACKED_OUT', 'ABORTED']) for (const [notBack, word, hint] of [[DOWN, 'not open', '  two: Start by hand, lines above.'], [MAYBE, 'not proven open', '  two: Look first, lines above.'], [[], 'works again', null]]) await t.test(`${state}, ${word}`, async (c) => {
    const w = world(c); w.open({ state: 'VERIFYING' }); endOf(w, state, notBack); const { out } = await w.pipe(['status']), lines = out.split('\n'); assert.match(rowOf(out, 'one'), /^one +works again /, out); assert.match(rowOf(out, 'two'), new RegExp(`^two +${word} `), out);
    if (hint) { assert.ok(lines.includes(hint), out); assert.ok(lines.findIndex((l) => l.includes(`1. ${notBack[0].lines[0]}`)) < lines.indexOf(hint), 'the lines really stand above'); assert.equal(lines.slice(lines.indexOf(rowOf(out, 'two'))).filter((l) => /^ +two: /.test(l)).length, 1, 'under the table no older advice beside it'); } else assert.ok(!/lines above/.test(out));
    const e = await openFromEnv({ env: w.env }), v = e.view(RUN); e.end(); const page = await handoverWorld(c, P, { list: answer([JSON.parse(JSON.stringify(v))], { real: true }) }); await page.open(); assert.deepEqual(page.rows('handover-progress').map((r) => r[1]), ['works again', word], 'the page');
  });
});
test('HND-T57 s5 what is shown while the run goes on: at its end too, and no "lines above" before they stand there', async (t) => {
  const w = world(t); w.open({ state: 'VERIFYING' }); const shown = w.terminal(['continue'], `${PASS}\r`); for (let i = 0; i < 200 && !w.orders().pending; i++) await new Promise((r) => setTimeout(r, 50)); endOf(w, 'CLOSED', DOWN);
  const { out } = await shown, lines = out.split('\n'), first = lines.findIndex((l) => l === '  two: not open'); assert.ok(first >= 0, out); assert.ok(!lines.some((l) => /^ +two: works again/.test(l)), out); const hint = lines.findIndex((l) => /lines above/.test(l)); assert.ok(hint > lines.findIndex((l) => l.includes(`1. ${LINE}`)), out);
});
test('HND-T57 s5 a run that has ended and left one closed: the shell shows its lines, each by itself', async (t) => {
  const w = world(t), lines = ['tmux attach -t =two', 'cd /a && claude --resume 00000002-0000-4000-8000-000000000000']; w.open({ state: 'VERIFYING' }); const s = w.store(), mine = s.take(RUN, 'made-up-end', '2999'); mine.put(null, { notBack: [{ name: 'two', lines, unsure: false }], endLive: { slot: 'beta', verified: true, code: null } }); mine.close('CLOSED'); s.end();
  const r = await w.pipe(['status']); assert.match(r.out, /1 session is not open: two/); for (const l of lines) assert.ok(r.out.split('\n').some((x) => x.trim().replace(/^\d+\. /, '') === l), `${l} is not a line of its own: ${r.out}`);
});

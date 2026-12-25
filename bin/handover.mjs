#!/usr/bin/env node
// handover: account handover from a shell (T-0247). Works with the desk down and with no Claude session.
//   node bin/handover.mjs start --dry-run --from <account> --to <account> --flow-after <word>   look at everything, change nothing
//   node bin/handover.mjs status [run]     what happens now, what it waits for, what you do next
//   node bin/handover.mjs card [run]       what to do by hand
//   node bin/handover.mjs doctor           is this machine fit for a run
// An order of a real run asks for the desk passcode in the terminal: never an argument, never shown, never written down.
//   node bin/handover.mjs start --from <account> --to <account> --flow-after <word> [--from-at-limit] [--park-last a,b]
//   node bin/handover.mjs continue [run] [--as-live] | abort [run] | back-out [run] | back [run] [--from-at-limit]
//   node bin/handover.mjs accept-all [run] | close [run]     take all sessions as they are ; close a run that another version began
//   node bin/handover.mjs session <name> --snapshot-only | --send-again | --accept   [--run <run>]
// The run is a service of its own: Ctrl-C ends the showing, not the run.
// Exit: 0 fine, 2 wrong use, 3 something fails, 4 it waits for you.
// Δ 2026-12-25 (T-0247): the orders of a real run.
import { userInfo } from 'node:os';
import { parseArgs } from 'node:util';
import { DeskError } from '../src/store.mjs';
import { EXIT, refuse } from '../src/handover-contract.mjs';
import { localTime } from '../src/handover-card.mjs';
import { cliOf } from '../src/handover-cli.mjs';
import { openFromEnv } from '../src/handover-run.mjs';
import { askSecret, needTerminal } from '../src/handover-ask.mjs';
import { actionsOf, engineStopped, isOpen, liveLine, markOf, nowOf, ORDER_IN, stateOf, stepLines } from '../public/handover-now.js';

const LOOK = `${cliOf()} start --dry-run --from <account> --to <account> --flow-after <word>`;
const USAGE = `usage: ${cliOf()} and one of
  start --dry-run --from <account> --to <account> --flow-after <word>
  status [run] | card [run] | doctor
  start --from <account> --to <account> --flow-after <word> [--from-at-limit] [--park-last a,b]
  continue [run] [--as-live] | abort [run] | back-out [run] | accept-all [run] | close [run] | back [run] [--from-at-limit]
  session <name> --snapshot-only | --send-again | --accept [--run <run>]
  --as <owner> when this desk has more than one owner`;
const print = (s) => process.stdout.write(`${s}\n`);
const checkLine = (c) => `  ${c.level.padEnd(4)} ${c.about}: ${c.words}${c.level === 'PASS' ? '' : `\n       fix: ${c.fix}`}`;
const LOOK_MS = 2000;
const row = (cells, wide) => cells.map((c, i) => String(c ?? '-').padEnd(wide[i])).join('  ').trimEnd();

// ---- a real run
const CLI = cliOf(), WORD = { continue: 'continue', continue_as_live: 'continue --as-live', accept_all: 'accept-all', abort: 'abort', back_out: 'back-out', close: 'close', back: 'back' };
const COMMAND = Object.fromEntries(Object.entries(WORD).map(([k, w]) => [k, `${CLI} ${w}`]));
const SESSION_FLAG = { snapshot_only: '--snapshot-only', send_again: '--send-again', accept: '--accept' };
const saying = (n) => `Now:        ${n.what}\nWaits for:  ${n.waits}\nYou:        ${n.you}`;
const stepOf = (v) => { const s = stepLines(v); return s ? [s.title, ...s.lines].filter(Boolean).map((l) => `  ${l}`).join('\n') : ''; }; // also at the end: who is not open, with his lines
// Printed under the step of the owner, so at an end the lines to type do stand above it.
const sessionLines = (v) => (v.progress ?? []).flatMap((p) => [...(stateOf(v, p).todo ? [`  ${p.name}: ${stateOf(v, p).todo}, lines above.`] : p.words ? [`  ${p.name}: ${p.words}. ${p.fix ?? ''}`.trimEnd()] : []), ...(p.actions ?? []).map((a) => `    ${CLI} session ${p.name} ${SESSION_FLAG[a] ?? a}`)]);
function showReal(v) {
  const r = v.run; print(`${r.id}  handover  ${localTime(r.createdAt)}  ${r.from} to ${r.to}  ${r.state}`); print(saying(nowOf(v)));
  if (liveLine(v)) print(liveLine(v));
  if (stepOf(v)) print(stepOf(v));
  const time = (at) => (at ? localTime(at).slice(-5) : '-'), yes = (x, a, b) => (x === true ? a : x === false ? b : '-');
  const list = (v.progress ?? []).map((p) => [p.name, stateOf(v, p).word, { own: 'its own', desk: 'by the desk' }[p.packet] ?? '-', time(p.parkedAt), time(p.startedAt), yes(p.marker, 'yes', 'not yet'), yes(p.prefix, 'whole', 'changed')]);
  const head = ['session', 'state', 'notes', 'ended', 'started', 'answered', 'conversation'], wide = head.map((h, i) => Math.max(h.length, ...list.map((l) => l[i].length)));
  if (list.length) { print(row(head, wide)); for (const l of list) print(row(l, wide)); }
  for (const l of sessionLines(v)) print(l);
  for (const c of v.checks) if (c.level !== 'PASS') print(checkLine(c));
  const can = actionsOf(v).map((a) => COMMAND[a] ?? a); if (can.length) print(`You can type: ${can.join(' | ')}`);
  print(`folder: ${r.dir}`);
}
const isStopped = (v) => v.run.failed || v.options?.notBack?.length > 0 || v.run.state === 'ABORTED';
const exitOf = (v, order = null) => (v.run.closedAt ? (isStopped(v) && order !== 'abort' ? EXIT.fail : EXIT.ok) : v.waiting?.owner ? EXIT.owner : engineStopped(v) ? EXIT.fail : EXIT.ok);
// Shows each change until the run ends or waits for the owner. mark = the record before the order: until it changes, the engine has not begun.
async function follow(id, { order, mark }) {
  const begun = Date.now(); let said = '', told = new Map();
  for (;;) {
    const v = engine.view(id), early = markOf(v) === mark && Date.now() - begun < engine.staleMs, text = saying(early ? ORDER_IN : nowOf(v));
    if (text !== said) { print(`${localTime(Date.now(), true)}\n${text}`); said = text; }
    if (!early) for (const p of v.progress ?? []) { const { word, todo } = stateOf(v, p), now = [word, !todo && p.words && `${p.words}. ${p.fix ?? ''}`].filter(Boolean).join(': '); if (told.get(p.name) !== now) { told.set(p.name, now); print(`  ${p.name}: ${now}`); } }
    if (!early && (v.run.closedAt || v.waiting?.owner || (engineStopped(v) && Date.now() - begun > engine.staleMs))) { print(''); showReal(v); return exitOf(v, order); }
    await new Promise((r) => setTimeout(r, LOOK_MS));
  }
}
const newest = (want) => engine.history().find((r) => r.kind === 'real' && want(r))?.id ?? null;
const openId = () => newest((r) => !r.closedAt);
// The gate, then the order. Nothing of the run changes before the passcode is right.
async function order(name, run, fn, about = null) {
  needTerminal(); const who = o.as ?? (engine.owners.length === 1 ? engine.owners[0] : null);
  if (!who) throw new DeskError('bad_request', 'this desk has more than one owner', `add --as and your name: ${engine.owners.join(', ')}`);
  const v = run ? engine.view(run) : null; if (run && !v) return none();
  print(about ?? `${v.run.id}\n${saying(nowOf(v))}\nYour order: ${name}`);
  const passcode = await askSecret(`Desk passcode of ${who}: `); if (passcode === null) { print('Nothing was done.'); return EXIT.usage; }
  engine.door.pass(who, passcode); const mark = markOf(v), r = await fn({ by: who, door: 'cli' });
  return follow(r.id, { order: name, mark });
}
const needRun = (run) => { if (!run) throw refuse('no_run'); return run; };

function show(v) {
  if (v.run.kind === 'real') return showReal(v);
  const r = v.run; const list = v.sessions.map((s) => [s.name, s.dialog ? 'waits for you' : s.status, s.agents.length, s.children.length, s.branch, s.sessionId, s.why ?? 'ok']);
  const head = ['session', 'now', 'helpers', 'programs', 'branch', 'conversation', 'check']; const wide = head.map((h, i) => Math.max(h.length, ...list.map((l) => String(l[i] ?? '-').length)));
  print(`${r.id}  ${r.kind === 'dry' ? 'dry run' : 'run'}  ${localTime(r.createdAt)}  ${r.from} to ${r.to}  ${r.closedAt ? r.state : v.alive ? `${r.state}, running` : `${r.state}, the engine has stopped`}  result ${r.result ?? '-'}`);
  if (list.length) { print(row(head, wide)); for (const l of list) print(row(l, wide)); }
  if (v.snapshot) print(`${list.length} Claude sessions; ${v.snapshot.others.length} others stay untouched: ${v.snapshot.others.map((o) => o.name).join(', ') || 'none'}`);
  for (const c of v.checks) print(checkLine(c));
  return print(`folder: ${r.dir}`);
}

let args; try { args = parseArgs({ allowPositionals: true, options: { from: { type: 'string' }, to: { type: 'string' }, 'flow-after': { type: 'string' }, 'dry-run': { type: 'boolean' },
  'from-at-limit': { type: 'boolean' }, 'park-last': { type: 'string' }, 'as-live': { type: 'boolean' }, 'snapshot-only': { type: 'boolean' }, 'send-again': { type: 'boolean' }, accept: { type: 'boolean' }, run: { type: 'string' }, as: { type: 'string' } } }); }
catch (e) { console.error(`${e.message}\n${USAGE}`); process.exit(EXIT.usage); }
const [cmd, id = null, ...more] = args.positionals; const o = args.values; let engine = null;
const none = () => { print(`There is no such run. Look first: ${LOOK}`); return EXIT.fail; };
const commands = {
  async start() {
    const ask = { from: o.from, to: o.to, flowAfter: o['flow-after'] };
    if (o['dry-run']) { const v = await engine.run(engine.begin({ ...ask, dryRun: true, startedBy: userInfo().username, door: 'cli' }).id); show(v); return v.run.result === 'FAIL' ? EXIT.fail : EXIT.ok; }
    const missing = Object.entries({ from: o.from, to: o.to, 'flow after': o['flow-after'] }).filter(([, v]) => !v).map(([k]) => k); if (missing.length) throw refuse('bad_request', { names: missing });
    const parkLast = o['park-last']?.split(',').map((x) => x.trim()).filter(Boolean);
    return order('start', null, ({ by, door }) => engine.launch(engine.begin({ ...ask, dryRun: false, startedBy: by, door, fromAtLimit: o['from-at-limit'] === true, ...(parkLast?.length ? { parkLast } : {}) }).id),
      `This moves every Claude session of this machine from ${o.from} to ${o.to}.\nEach one ${o['from-at-limit'] ? 'gets its notes from the desk' : 'is asked to write its notes'} and is then ended. Then it waits: the account changes only when you say "continue".`);
  },
  continue: () => { const run = needRun(id ?? openId()); return order('continue', run, (by) => engine.continue(run, { ...by, asLive: o['as-live'] === true })); },
  abort: () => { const run = needRun(id ?? openId()); return order('abort', run, (by) => engine.abort(run, by)); },
  'back-out': () => { const run = needRun(id ?? openId()); return order('back-out', run, (by) => engine.backOut(run, by)); },
  'accept-all': () => { const run = needRun(id ?? openId()); return order('accept-all', run, (by) => engine.acceptAll(run, by)); },
  close: () => { const run = needRun(id ?? openId()); return order('close', run, (by) => engine.close(run, by)); },
  back: () => { const run = needRun(id ?? newest(() => true)); return order('back', run, (by) => engine.back(run, { ...by, fromAtLimit: o['from-at-limit'] === true })); },
  session: () => { const run = needRun(o.run ?? openId()); return order(`session ${id} ${SESSION_FLAG[picked[0]]}`, run, (by) => engine.session(run, { name: id, action: picked[0], ...by })); },
  status() { const v = engine.view(id ?? openId()); if (!v && !id) { print('No run yet.'); return EXIT.ok; } if (!v) return none(); show(v); return isOpen(v) ? exitOf(v) : EXIT.ok; },
  card() { const t = engine.card(id ?? openId()); if (t === null) return none(); print(t); return EXIT.ok; },
  async doctor() { const list = await engine.doctor(); for (const c of list) print(checkLine(c)); return list.some((c) => c.level === 'FAIL') ? EXIT.fail : EXIT.ok; },
};
// Which options go with which word. Anything else is wrong use, and what was typed is not repeated.
const START = ['from', 'to', 'flow-after', 'dry-run', 'from-at-limit', 'park-last', 'as'];
const TAKES = { start: START, status: [], card: [], doctor: [], continue: ['as-live', 'as'], abort: ['as'], 'back-out': ['as'], 'accept-all': ['as'], close: ['as'], back: ['from-at-limit', 'as'], session: ['snapshot-only', 'send-again', 'accept', 'run', 'as'] };
const picked = Object.entries(SESSION_FLAG).filter(([, flag]) => o[flag.slice(2)]).map(([a]) => a);
const wrongUse = !Object.hasOwn(commands, cmd ?? '') || more.length || (id && ['start', 'doctor'].includes(cmd)) || Object.keys(o).some((k) => !TAKES[cmd].includes(k)) || (cmd === 'session' && (!id || picked.length !== 1));
if (wrongUse) { console.error(USAGE); process.exit(EXIT.usage); }
try {
  engine = await openFromEnv({ onLine: (l) => print(l) }); if (cmd === 'start' && !o['dry-run'] && !engine.real) throw refuse('not_switched_on');
  process.exitCode = await commands[cmd]();
}
catch (e) { // the text of an unknown error may quote a file: its name and place are enough
  console.error(e.reason ? `${e.code}: ${e.message}\nfix: ${e.reason}` : `broken: ${e.code ?? e.name}${/\n\s+at .*/.exec(e.stack ?? '')?.[0] ?? ''}`); process.exitCode = ['bad_request', 'no_desk', 'bad_config', 'needs_terminal'].includes(e.code) ? EXIT.usage : EXIT.fail; }
finally { engine?.end(); }

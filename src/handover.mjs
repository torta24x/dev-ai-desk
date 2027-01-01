// Account handover (T-0247): the one engine. The CLI and the desk's API both call only this, and it needs neither the desk
// nor a Claude session. A dry run looks, closes itself, and sends, stops, starts and switches nothing. A real run begins only when
// config.send and config.park are both true; its states are in handover-steps.mjs. See src/handover-contract.mjs.
import { randomBytes } from 'node:crypto';
import { accessSync, appendFileSync, chmodSync, constants, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { notListed } from './accounts.mjs';
import { dayWords, daysLeftWords, endState, timeWords } from '../public/accounts-ends.js';
import { canSetFlow, SET_FLOWS } from '../public/chainflow.js';
import { cardText, localTime, quote, resumeScript, sessionsTsv } from './handover-card.mjs';
import { CONTRACT, FILES, LEVELS, NAME, PHASES, STEPS, UNIT, mask, refuse, say } from './handover-contract.mjs';
import { PLACES, cliOf } from './handover-cli.mjs';
import { openHolds } from './handover-holds.mjs';
import { readStat, windowShape } from './handover-keys.mjs';
import { wrapped } from './proc-stat.mjs';
import { openOrders, ownerCard, progressOf } from './handover-orders.mjs';
import { signinChecks } from './handover-signin.mjs';
import { FOLDER } from './modules/claude/folder.mjs';
import { DEFAULTS, drive, openReal, openTools, paperNames } from './handover-steps.mjs';
import { openHandoverStore, openJournal } from './handover-store.mjs';
import { setupChecks } from './handover-setup.mjs';
import { livingOf, notOpen, typeLine } from './handover-window.mjs';
import { ownerWord } from './handover-words.mjs';
import { realExec } from './sessions.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const MUST_SEE = /^(?:proof lock|process|sessions|crontab|script |tmux clients)/; // a real run does not begin blind to these
const UNIT_TRIES = 20, UNIT_WAIT_MS = 500; // the unit of an engine that is just ending
const RUNNER = join(HERE, 'handover-run.mjs');
const ENV = PLACES; // the desk's own places, handed on to the service
const tilde = (p, home) => (p === '~' ? home : String(p).startsWith('~/') ? join(home, p.slice(2)) : p);
const homely = (v, home) => (typeof v === 'string' ? tilde(v, home) : Array.isArray(v) ? v.map((x) => homely(x, home)) : v);

// 2027-01-01 (T-0247): systemd-run and systemctl find the user services by XDG_RUNTIME_DIR. A desk that started in tmux at boot has none, so the Dry run button could not start its engine.
export function serviceEnv(env = process.env, uid = process.getuid?.(), there = existsSync) {
  const dir = `/run/user/${uid}`; return env.XDG_RUNTIME_DIR || uid === undefined || !there(`${dir}/bus`) ? { ...env } : { ...env, XDG_RUNTIME_DIR: dir };
}
const SERVICES = new Set(['systemd-run', 'systemctl']);
// claudeDir: the Claude folder of the desk; none given = the one of Claude Code in this home.
export function realBox({ home, config, exec: run = realExec, claudeDir = join(home, FOLDER) }) {
  const exec = (cmd, args) => (SERVICES.has(cmd) ? run(cmd, args, { env: serviceEnv() }) : run(cmd, args));
  return { exec, home, claudeDir, procDir: '/proc', runsDir: tilde(config.runsDir, home), now: Date.now, load: () => loadavg()[0],
    crontab: async () => { const r = await exec('crontab', ['-l']); if (r.code === 0) return r.stdout;
      if (/no crontab for/i.test(r.stderr)) return ''; throw new Error('crontab: not read'); } };
}

// The last net under the readers: a sign-in token or an e-mail never reaches the store, a file or an answer.
const isName = (v) => typeof v === 'string' && NAME.test(v);
const hidden = (v) => { if (typeof v === 'string') return mask(v);
  if (Array.isArray(v)) return v.map(hidden); return v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, hidden(x)])) : v; };
// Flags with a hidden part would start a wrong session, so they are dropped and named, never written half.
const cleanSession = (s) => { const c = hidden(s); return JSON.stringify(c.args) === JSON.stringify(s.args) ? c : { ...c, args: [], argsHidden: true, why: s.why ?? 'args_hidden' }; };
const cleanSnapshot = (s) => ({ ...hidden({ ...s, sessions: [] }), sessions: s.sessions.map(cleanSession) });

export function openHandover({ file, config: raw, box, accounts = null, scan, flowWord = () => null, env = process.env, sha = null, launchExec = box.exec, snapshot: opened = null, onLine = () => {}, page = null,
  setFlow = null, tools = {}, sleep = box.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms))) }) {
  const config = { ...DEFAULTS, ...homely(raw, box.home) }; const store = openHandoverStore({ file, now: box.now });
  const readers = async () => { const m = await import('./handover-snapshot.mjs'); return { page: m.snapshotPage, ...(opened ?? m.openSnapshot({ box, config, scan })) }; };
  const cli = cliOf(env);
  const on = () => config.send === true && config.park === true;
  const holds = tools.holds ?? openHolds({ runsDir: box.runsDir, openRun: () => store.openRun()?.id ?? null });
  const cutoff = () => new Date(box.now() - config.beatStaleSec * 1000).toISOString();

  // ---- files: folder 0700, files 0600, each written whole or not at all
  const put = (path, text) => { const tmp = `${path}.part`; writeFileSync(tmp, text, { mode: 0o600 }); chmodSync(tmp, 0o600); renameSync(tmp, path); };
  const folder = (path) => { mkdirSync(path, { recursive: true, mode: 0o700 }); chmodSync(path, 0o700); };
  const line = (row, text) => { onLine(text); const log = join(row.dir, FILES.log); try { appendFileSync(log, `${localTime(box.now(), true)} ${text}\n`, { mode: 0o600 }); chmodSync(log, 0o600); } catch { /* the store has it too */ } };

  // What these parts say when they break may quote a file, so it goes no further.
  const slotNames = () => { try { return accounts ? accounts.list().map((a) => a.name) : []; } catch { return []; } };
  // 2027-01-01 (T-0431): the program that renews a saved sign-in is a Claude, but no stray: it is left out of the look. Any other Claude stays one.
  const renewals = () => { try { return accounts?.renewals?.() ?? []; } catch { return []; } };
  const takeLook = async (read) => { const before = renewals(), s = await read.take(), pids = new Set([...before, ...renewals()].flatMap((x) => x.pids)); return cleanSnapshot(pids.size ? { ...s, strays: s.strays.filter((x) => !pids.has(x.pid)) } : s); };
  const rowOf = (name) => { try { return accounts?.list?.().find((a) => a.name === name) ?? null; } catch { return null; } };
  const flow = () => { try { return flowWord(); } catch { return null; } };
  async function whoIsLive() {
    if (!accounts) return { slots: [], live: null };
    const slots = slotNames();
    try { const l = await accounts.liveNow({ fresh: true }); return { slots: [...slots, ...(l.hidden ?? [])], live: { slot: l.slot, verified: l.verified, code: l.problem?.code ?? null, checkedAt: l.checkedAt, ...(l.problem?.refused === true ? { refused: true, current: l.current ?? null } : {}) } }; }
    catch { return { slots, live: null }; }
  }

  function begin({ from, to, flowAfter, startedBy, door, dryRun, fromAtLimit = false, parkLast = null, words = null, backOf = null }) {
    const real = dryRun === false; if (dryRun !== true && !(real && on())) throw refuse('not_switched_on');
    const wrong = [[isName(from), 'from'], [isName(to), 'to'], [canSetFlow(flowAfter), `flow after (${SET_FLOWS.join(', ')})`], [real ? /^[A-Za-z0-9_.-]{1,40}$/.test(startedBy ?? '') : typeof startedBy === 'string' && startedBy, 'who starts it'],
      [parkLast === null || (Array.isArray(parkLast) && parkLast.every((n) => typeof n === 'string')), 'park last'], [words === null || typeof words === 'string', 'words'],
      [['cli', 'page'].includes(door), 'door']].filter(([ok]) => !ok).map(([, name]) => name);
    if (wrong.length) throw refuse('bad_request', { names: wrong });
    // Δ 2026-12-29 (T-0334): a new run goes between listed names; the way back of a run may lead to a hidden one, so the checks know those too (whoIsLive).
    if (backOf === null) { const names = slotNames(), odd = [from, to].filter((n) => !names.includes(n)); let all = []; if (odd.length) try { all = accounts?.allNames?.() ?? []; } catch { /* the checks say it */ }
      const off = odd.find((n) => all.includes(n)); if (off) throw notListed(off, names); }
    const d = new Date(box.now()); const two = (n) => String(n).padStart(2, '0');
    const id = `H-${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}-${randomBytes(2).toString('hex')}`;
    const data = real ? { fromAtLimit: fromAtLimit === true, parkLast: parkLast ?? config.parkLast, words: words && mask(words) } : null;
    return store.createRun({ id, kind: real ? 'real' : 'dry', backOf, from, to, flowBefore: flow(), flowAfter, startedBy, door, dir: join(box.runsDir, id), contract: CONTRACT, engineSha: typeof sha === 'string' ? sha : null }, { quick: door === 'page', data });
  }

  // A real run that waits for the owner has no engine and no beat.
  const alive = (r) => !r.closedAt && (r.beatAt ?? (r.kind === 'dry' || r.state === 'DRAFT' ? r.createdAt : '')) >= cutoff();
  // Behind the name of a slot that the desk made itself ("before-desk-2026...") the owner reads whose it is, masked. On the page and in the
  // shell only: the files of a run and its log keep the plain name. The form has no address in it that a mask would take for one.
  const namesOf = () => { try { return Object.fromEntries((accounts?.list() ?? []).filter((a) => a.name.startsWith('before-desk-')).map((a) => [a.name, a.email ? a.email.replace('@', ' at ') : 'address not known'])); } catch { return {}; } };
  const readable = (names) => { const all = Object.entries(names), text = (t) => all.reduce((x, [n, who]) => x.replace(new RegExp(`(?<!the name )(?<![\\w-])${n}(?![\\w-])`, 'g'), `${n} (${who})`), t);
    const deep = (v) => (typeof v === 'string' ? text(v) : Array.isArray(v) ? v.map(deep) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, ['words', 'fix', 'title', 'lines'].includes(k) ? deep(x) : x])) : v); return all.length ? deep : (v) => v; };
  const upNow = (s) => Boolean(livingOf(box, s));
  function view(id = null, { files = false } = {}) { // files = for the papers of the run
    const row = id ? store.run(id) : store.runs({ limit: 1 })[0]; if (!row) return null;
    const { snapshot, checks } = store.look(row.id) ?? {}; const { sessions = [], ...rest } = snapshot ?? {};
    const at = row.kind === 'dry' ? 0 : PHASES.findIndex((p) => p.states.includes(row.state));
    const names = files || row.kind !== 'real' ? {} : namesOf(), shown = readable(names), f = store.facts(row.id), steps = store.steps(row.id), waits = !row.closedAt && f.waiting ? f.waiting : null;
    const bad = row.failed || row.result === 'FAIL' || (waits ? waits.owner && waits.level === 'FAIL' : !row.closedAt && !alive(row));
    const phases = PHASES.map(({ n, name, label }, i) => ({ n, name, label, state: i > at ? 'next' : i < at ? 'done' : bad ? 'fail' : row.closedAt ? 'done' : 'now' }));
    return { run: row, cli, phases, alive: alive(row), sessions, snapshot: snapshot ? rest : null, checks: shown(checks ?? []), steps,
      options: { fromAtLimit: f.fromAtLimit === true, parkLast: f.parkLast ?? [], ending: f.ending ?? null, actualFrom: f.actualFrom ?? row.from, actualTo: f.actualTo ?? row.to, asLive: f.usedLive === true, liveAt: f.liveAt ? new Date(f.liveAt).toISOString() : null, startedAgain: f.startedAgain ?? [], notBack: f.notBack ?? [], endLive: f.endLive ?? null, names },
      waiting: shown(waits), card: shown(ownerCard({ toEnds: waits?.code === 'owner_continue' ? readyUntil(f.actualTo ?? row.to) : null, row, f, sessions, checks: checks ?? [], cli })), actions: row.kind === 'real' ? orders.actions(row, alive(row)) : [],
      progress: row.kind !== 'real' ? [] : progressOf({ row, f, steps, sessions, own: (n) => store.facts(row.id, n), up: upNow }).map((p) => { if (!p.code) return p; const s = sessions.find((x) => x.name === p.name), w = say(p.code, { from: row.from, to: row.to, names: p.name, dir: row.dir, cli, line: typeLine(s), session: p.name.split(':')[0] }); return { ...p, words: w.words, fix: w.fix }; }) };
  }

  const readyUntil = (name) => { const a = rowOf(name); return a?.renew && a.renew.state !== 'off' && a.accessEndsAt ? timeWords(a.accessEndsAt) : null; }; // while the run holds, nothing renews it
  const worst = (checks) => { const top = Math.max(0, ...checks.map((c) => LEVELS.indexOf(c.level))); return top >= LEVELS.indexOf('WAIT') ? LEVELS[top] : 'PASS'; };
  const wordOf = (c) => `${c.level} ${c.code}: ${c.words}. Fix: ${c.fix}`;

  async function write(row, read) {
    const { snapshot, checks } = store.look(row.id); const manifest = await read.manifest();
    for (const sub of [FILES.snapshot, FILES.sums]) folder(join(row.dir, sub));
    const files = paperNames(snapshot.sessions);
    for (const s of snapshot.sessions) put(join(row.dir, FILES.snapshot, `${files.get(s.name)}.md`), hidden(read.page(s, snapshot)));
    put(join(row.dir, FILES.sums, 'manifest.json'), JSON.stringify(manifest, null, 1));
    put(join(row.dir, FILES.sessions), sessionsTsv(snapshot.sessions));
    put(join(row.dir, FILES.resume), resumeScript({ run: row, snapshot, parkLast: store.facts(row.id).parkLast ?? config.parkLast, projects: join(box.claudeDir, 'projects') }));
    if (row.kind === 'real') put(join(row.dir, FILES.word), ownerWord({ run: row.id, from: row.from, to: row.to, flowAfter: row.flowAfter, startedBy: row.startedBy, at: row.createdAt, door: row.door, words: store.facts(row.id).words ?? null }));
    papers(row.id); // last: run.json says the folder is whole
  }
  // The card and the mirror of the record: written again at each stop and at the end.
  function papers(id) {
    const v = view(id, { files: true }), { snapshot, checks } = store.look(id) ?? {}; if (!snapshot || !existsSync(v.run.dir)) return;
    put(join(v.run.dir, FILES.card), cardText({ run: v.run, snapshot, checks: checks ?? [], cli, page, now: v.card, hold: join(box.runsDir, FILES.hold), notBack: v.options.notBack })); put(join(v.run.dir, FILES.run), JSON.stringify(v, null, 1));
  }

  const countsOf = (s) => ({ sessions: s.sessions.length, agents: s.sessions.reduce((n, x) => n + x.agents.length, 0), others: s.others.length, strays: s.strays.length, typers: s.typers.length });
  // A wrapped window closes with its Claude. The engine makes a new one when its tmux session had no other window; else it would ask the owner in the middle, so it is said now.
  async function alone(s) {
    if (!wrapped(s.claudePid, (pid) => readStat(box.procDir, pid))) return true;
    const r = await box.exec('tmux', ['list-panes', '-s', '-t', `=${s.name.split(':')[0]}:`, '-F', '#{pane_id}']).catch(() => null); return r?.code === 0 && String(r.stdout).trim().split('\n').length === 1;
  }
  // The checks of the look, and one of the keys: a window in which nothing can be typed is named here, before anything is held.
  async function checksOf(read, snapshot, row) {
    const all = await read.checks({ snapshot, accounts: { ...await whoIsLive(), renewing: renewals().map((x) => x.name) }, from: row.from, to: row.to }), odd = []; for (const s of snapshot.sessions) if (!s.why && (windowShape(box.procDir, s.claudePid) || await alone(s) === false)) odd.push(s.name); all.push(...setupChecks(config).filter((c) => row.kind === 'dry' || !c.words.includes('proofLock'))); // a real run says that one itself, as a refusal
    return hidden(odd.length ? [...all.filter((c) => !(c.about === 'sessions' && c.level === 'PASS')), { ...say('window_shape', { names: odd }), about: 'sessions' }] : all);
  }
  // 2027-01-01: a dry run asks too whether the saved sign-in of the other account works. The question renews no sign-in and switches nothing.
  async function askTo(row, checks) {
    if (typeof accounts?.probeSlot !== 'function' || !checks.some((c) => c.code === 'to_not_proven')) return checks; let p; try { p = await accounts.probeSlot(row.to); } catch { return checks; }
    // 2027-01-01 (T-0431): the day its sign-in ends, read from the file; nothing is renewed here.
    const end = p?.signInEndsAt ?? null, { code, daysLeft } = endState({ signedIn: true, signInEndsAt: end }), ends = end ? `its sign-in ends ${dayWords(end)}` : 'the end of its sign-in is not known';
    const gone = p?.code === 'used_up'; // 2027-01-01 (T-0431): a renewal broke off, and nobody can say whether the saved tokens still count
    const why = gone ? 'it may be used up' : code === 'ended' ? `its sign-in ended ${dayWords(end)}` : p?.code !== 'token_expired' ? p?.code ?? 'no answer' : end ? `its access part ended; the sign-in itself ends ${dayWords(end)}` : 'its access part ended';
    const told = (k, names, at) => say(k, { from: row.from, to: row.to, names: [names], ...(at ? { at } : {}) });
    const renew = rowOf(row.to)?.renew, on = Boolean(renew) && renew.state !== 'off'; // with the renewal on, a date is a promise: until then the desk keeps it ready
    const c = p?.code === 'renewing' ? told('renewing', '')
      : p?.verified ? (code === 'soon' || code === 'ended' ? told('to_ends_soon', on && code === 'soon' ? `is ready until ${dayWords(end)}, ${daysLeftWords(daysLeft)}` : `works now; ${ends}, ${daysLeftWords(daysLeft)}`) : on ? told('to_ready', end ? ` until ${dayWords(end)}` : '; the end of its sign-in is not known') : told('to_works', ends))
      : on && code !== 'ended' && renew.state !== 'stopped' && p?.code === 'token_expired' ? told('to_renew_failed', renew.reason ?? 'its access part ended', renew.nextAt ? timeWords(renew.nextAt) : null)
      : { ...told('to_dead', why), fix: code === 'ended' || gone ? `press Sign in again on the row of ${row.to} on the Accounts page` : `sign in to ${row.to} again on the Accounts page, a few hours before the real run at most` };
    return checks.map((x) => (x.code === 'to_not_proven' ? { ...c, about: x.about } : x));
  }
  // Safe to run twice: each finished step is taken from the store. Ends with a closed row, whatever happens.
  async function run(id) {
    let row = store.run(id); if (!row) throw refuse('no_run');
    if (row.kind === 'real') return runReal(row);
    if (row.closedAt) return view(id);
    const owner = randomBytes(8).toString('hex'), mine = store.take(id, owner, cutoff());
    const beat = setInterval(() => { try { mine.beat(); } catch { /* the next one */ } }, config.beatSec * 1000);
    const journal = openJournal({ store, run: id, owner }); const phase = PHASES[0].n;
    try {
      if (row.contract !== CONTRACT) throw refuse('engine_changed', { dir: row.dir });
      try { folder(box.runsDir); folder(row.dir); } catch { throw refuse('no_folder', { dir: box.runsDir }); }
      line(row, `RUN ${id} dry run from ${row.from} to ${row.to}`);
      const read = await readers(); mine.patch({ state: 'PREFLIGHT', ...(typeof sha === 'function' ? { engineSha: await sha() } : {}) });
      await journal.step({ phase, step: STEPS.LOOK, probe: () => (store.look(id)?.snapshot ? 'done' : 'not_done'), act: async () => {
        const snapshot = await takeLook(read); mine.putLook({ snapshot });
        mine.patch({ counts: countsOf(snapshot) });
      } });
      await journal.step({ phase, step: STEPS.CHECK, probe: () => (store.look(id)?.checks ? 'done' : 'not_done'), act: async () => {
        const { snapshot } = store.look(id); mine.putLook({ checks: await askTo(row, await checksOf(read, snapshot, row)) });
      } });
      const { checks } = store.look(id); row = mine.patch({ state: 'SNAPSHOT', result: worst(checks) });
      await journal.step({ phase, step: STEPS.WRITE, probe: () => (existsSync(join(row.dir, FILES.run)) ? 'done' : 'not_done'), act: () => write(row, read) });
      for (const c of checks) if (c.level !== 'PASS') line(row, `  ${wordOf(c)}`);
      line(row, `PHASE 1 LOOK ${row.result}`); mine.close('CLOSED');
      put(join(row.dir, FILES.run), JSON.stringify(view(id), null, 1));
    } catch (e) {
      if (e?.code === 'run_taken') throw e; // another engine has it now: nothing more is written here
      const known = typeof e?.code === 'string' && e.reason; const why = known ? e.code : 'step_failed'; // the text of an unknown error may quote a file: only its name is kept
      const c = known ? { ...say(why), words: e.message, fix: e.reason } : say(why, { names: e?.code ?? e?.name ?? 'error', dir: row.dir });
      mine.putLook({ checks: [...(store.look(id)?.checks ?? []), { ...c, about: 'engine' }] });
      mine.patch({ result: 'FAIL', failed: why }); mine.close('ABORTED'); line(row, `PHASE 1 LOOK ${wordOf(c)}`);
    } finally { clearInterval(beat); }
    return view(id);
  }

  // ---- a real run
  // Phase 1 of a real run: the look of a dry run, and what only a real one asks. Nothing outside is touched when it fails.
  async function lookReal(r, read) {
    let row = r.row(); const { id } = row, second = row.state === 'PREFLIGHT', phase = PHASES[0].n, journal = openJournal({ store, run: id, owner: r.owner }), known = () => store.look(id);
    if (row.state !== 'SNAPSHOT') {
      line(row, `RUN ${id} from ${row.from} to ${row.to}${row.backOf ? `, hands back ${row.backOf}` : ''}`); r.mine.patch({ state: 'PREFLIGHT', ...(typeof sha === 'function' ? { engineSha: await sha() } : {}) });
      await journal.step({ phase, step: STEPS.LOOK, probe: () => (known()?.snapshot ? 'done' : 'not_done'), act: async () => {
        const snapshot = await takeLook(read); r.mine.putLook({ snapshot }); r.mine.patch({ counts: countsOf(snapshot) }); } });
      await journal.step({ phase, step: STEPS.CHECK, probe: () => (known()?.checks ? 'done' : 'not_done'), act: async () => {
        const { snapshot } = known(), blind = snapshot.notLooked.some((n) => MUST_SEE.test(n)), must = ['typer_unheld', 'live_unknown', ...(blind ? ['not_looked'] : [])];
        const checks = (await checksOf(read, snapshot, row)).filter((c) => !['to_not_proven', 'renewing'].includes(c.code)).map((c) => (must.includes(c.code) ? { ...c, level: 'FAIL' } : c));
        const add = (about, code, names = []) => checks.push({ ...say(code, { from: row.from, to: row.to, names, run: names, dir: row.dir }), about });
        if (r.unset) add('config', 'not_set_up', [r.unset]); if (!config.proofLock || !existsSync(dirname(config.proofLock))) { const at = checks.findIndex((c) => c.about === 'proof'), c = { ...say('proof_not_set'), about: 'proof' }; if (at >= 0) checks.splice(at, 1); checks.unshift(c); } if (!setFlow) add('flow', 'not_set_up', ['the flow word']);
        const by = holds.heldBy(); if (by !== null && by !== id) if (by !== 'unknown') add('hold', 'hold_taken', [by]); // one that names no run is written again as ours
        if (second && !snapshot.sessions.length) add('sessions', 'stopped_before_look');
        checks.push(...await signinChecks({ accounts, row, config, clear: !checks.some((c) => c.level === 'FAIL') })); r.mine.putLook({ checks }); } });
      const { checks } = known(); row = r.mine.patch({ state: 'SNAPSHOT', result: worst(checks) });
    }
    const { checks } = known(), no = checks.find((c) => c.level === 'FAIL' || c.code === 'live_expiring');
    await journal.step({ phase, step: STEPS.WRITE, probe: () => (existsSync(join(row.dir, FILES.run)) ? 'done' : 'not_done'), act: () => write(row, read) });
    if (!no) return true;
    for (const c of checks) if (c.level !== 'PASS') line(row, `  ${wordOf(c)}`);
    r.mine.patch({ result: 'FAIL', failed: no.code }); r.mine.close('ABORTED'); line(row, `PHASE 1 LOOK FAIL ${no.code}`); papers(id); return false;
  }
  async function runReal(row) {
    const { id } = row;
    if (row.closedAt) { holds.release(id); return view(id); } // cut off between its end and the hold
    if (!on()) throw refuse('not_switched_on');
    const owner = randomBytes(8).toString('hex'), mine = store.take(id, owner, cutoff());
    const beat = setInterval(() => { try { mine.beat(); } catch { /* the next one */ } }, config.beatSec * 1000);
    try {
      let made = null, unset = null; try { made = openTools({ box, config, run: row, given: tools, sleep }); } catch (e) { unset = String(e.message).replace(/^handover config: /, '').slice(0, 120); }
      const read = await readers(), r = openReal({ id, cli, owner, store, mine, box, config, accounts, flowWord: flow, setFlow, tools: { ...made, holds }, unset, sleep, put: (path, text) => put(path, text), folder, line,
        read: async () => read, papers: () => papers(id), manifest: () => JSON.parse(readFileSync(join(row.dir, FILES.sums, 'manifest.json'), 'utf8')) });
      if (row.contract !== CONTRACT) { r.wait('engine_changed', [], { owner: true }); mine.leave(); return view(id); }
      try { folder(box.runsDir); folder(row.dir); } catch { throw refuse('no_folder', { dir: box.runsDir }); }
      holds.doctor(); await drive(r, () => lookReal(r, read));
    } finally { clearInterval(beat); }
    return view(id);
  }

  // Its own user service: not a child of the desk, of tmux or of a Claude session, so none of them can end it.
  async function launch(id) {
    const row = store.run(id); if (!row) throw refuse('no_run');
    const set = { LC_ALL: 'C.UTF-8' /* without UTF-8 tmux writes the tabs of its lists as _, and the engine sees no session (1 Jan 2027) */, HOME: box.home, PATH: [dirname(process.execPath), env.PATH].filter(Boolean).join(':'), ...Object.fromEntries(ENV.filter((k) => env[k]).map((k) => [k, env[k]])) };
    const start = () => launchExec('systemd-run', ['--user', `--unit=${UNIT[row.kind]}`, '--collect', '-p', 'Restart=on-failure', '-p', 'RestartSec=15', '-p', 'StartLimitIntervalSec=300', '-p', 'StartLimitBurst=5',
      ...Object.entries(set).map(([k, v]) => `--setenv=${k}=${v}`), process.execPath, '--no-warnings', RUNNER, id]);
    let r = await start(); const taken = () => r.code !== 0 && /already (?:exists|loaded)/i.test(`${r.stderr}${r.stdout}`);
    if (row.kind === 'real') {
      // The unit is there: it works on this run, or it is just ending. The order is written down, so only an engine is missing.
      for (let i = 0; taken() && i < UNIT_TRIES && !store.run(id).closedAt && !alive({ ...store.run(id), state: '' }); i++) { await sleep(UNIT_WAIT_MS); r = await start(); }
      if (r.code === 0 || (taken() && alive({ ...store.run(id), state: '' }))) return store.run(id);
      if (row.state !== 'DRAFT') throw refuse('launch_failed'); // the sessions may be parked: the run stays open, continue tries again
    } else if (taken()) { store.patch(id, { result: 'FAIL', failed: 'run_open' }); store.close(id, 'ABORTED'); throw refuse('run_open', { run: 'another dry run' }); }
    if (r.code !== 0) { store.patch(id, { result: 'FAIL', failed: 'launch_failed' }); store.putLook(id, { checks: [{ ...say('launch_failed'), about: 'engine' }] }); store.close(id, 'ABORTED'); throw refuse('launch_failed'); }
    return store.run(id);
  }

  async function doctor() {
    const out = []; const add = (about, code, vars) => out.push({ ...say(code, vars), about });
    const t = await box.exec('tmux', ['list-clients', '-F', '#{client_pid}']); add('tmux', t.code !== 0 ? 'no_tmux' : t.stdout.trim() ? 'ok' : 'no_client');
    const s = await box.exec('systemctl', ['--user', 'is-system-running']); add('service', /running|degraded/.test(s.stdout) ? 'ok' : 'no_service');
    let near = box.runsDir; while (!existsSync(near) && dirname(near) !== near) near = dirname(near);
    let writable = true; try { accessSync(near, constants.W_OK); } catch { writable = false; } add('folder', writable ? 'ok' : 'no_folder', { dir: box.runsDir });
    const { slots, live } = await whoIsLive(); add('accounts', slots.length ? 'ok' : 'no_account', { names: 'any' }); add('live', live?.verified ? 'ok' : 'live_unknown', { names: live?.code ?? 'no answer' });
    const open = store.openRun(); add('runs', open ? 'run_open' : 'ok', { run: open?.id });
    const h = holds.doctor(); add('hold', h.code, { run: h.removed ?? h.held ?? open?.id, hold: join(box.runsDir, FILES.hold) });
    return [...out, ...setupChecks(config)];
  }

  // By the owner's order, without an engine: nothing is done with the sessions, but the hold goes and the record says who is not open.
  async function closeRun(row, { by, door }) {
    const { id } = row, mine = store.take(id, randomBytes(8).toString('hex'), cutoff()), sessions = (store.look(id)?.snapshot?.sessions ?? []).map((s) => ({ ...s, ...store.facts(id, s.name).window }));
    const out = await notOpen(box, sessions, row.dir), { live } = await whoIsLive(), f = store.facts(id), from = f.actualFrom ?? row.from, add = [{ ...say('closed_by_order', { names: `${by} (${door})` }), about: 'run' }];
    if (out.length) add.push({ ...say('not_back', { names: out.map((x) => x.name), dir: row.dir }), about: 'sessions' }); if (live?.code === 'no_account') add.push({ ...say('nobody_live', { from, names: 'nobody is signed in' }), about: 'accounts' });
    else if (live?.refused) { let both = accounts.liveIs(from); if (!both) both = (await accounts.probeSlot(from).catch(() => null))?.refused === true; add.push({ ...say(both ? 'nobody_live' : 'live_refused', { from, names: both ? 'Anthropic refuses the live sign-in, and the saved one too' : live.current ?? from }), about: 'accounts' }); }
    if (!holds.release(id) && holds.heldBy() !== null) add.push({ ...say('hold_unknown', { hold: join(box.runsDir, FILES.hold), cli }), about: 'hold' }); // while the run is open: only then is one that names nobody its own
    mine.put(null, { notBack: out, waiting: null, endLive: { slot: live?.slot ?? null, verified: live?.verified === true, code: live ? live.code : 'no answer' } }); mine.putLook({ checks: [...(store.look(id)?.checks ?? []), ...add] });
    mine.close('ABORTED'); line(row, `RUN ${id} ABORTED, closed by ${by} (${door})`); papers(id); return store.run(id);
  }
  const orders = openOrders({ store, cutoff, on, launch, begin, closeRun, up: upNow });
  return { begin, continue: orders.continue, abort: orders.abort, backOut: orders.backOut, acceptAll: orders.acceptAll, close: orders.close, session: orders.session, back: orders.back, held: holds.heldBy, staleMs: config.beatStaleSec * 1000, run, launch, view, doctor,
    history: () => store.runs({ limit: config.historyMax }),
    card: (id = null) => { const v = view(id); if (!v) return null; try { return readFileSync(join(v.run.dir, FILES.card), 'utf8'); } catch { return null; } },
    choices: async () => ({ slots: slotNames(), live: (accounts && (await accounts.liveNow().catch(() => null))?.slot) || null, flow: flow(), flows: SET_FLOWS }),
    end: () => store.end() };
}

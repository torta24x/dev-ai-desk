// T-0248 desk door (B4): live scan, stop register, save, switch and resume for the Limits panel.
// Owner words (2026-12-24): "As soon as you hit the limit, let me know. I'll ... reset the account for this."
// Every method answers { status, body }. A GET (view) writes nothing. No token, email or sign-in path in any answer.
// The switch itself is switchAccount of limits-api.mjs (the one call site of the account switch, check-r1 C10).
import { chmodSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { classify, usageFigures } from './limit-detect.mjs';
import { POLICY, buildRecord, gateCheck, nextStep, ownerMessage, stopKey, ticketBlocker, validateRecord } from './limit-process.mjs';
import { limitsRoute, switchAccount } from './limits-api.mjs';
import { DeskError } from './store.mjs';
import { cliOf } from './handover-cli.mjs';
import { RUN_ID } from './handover-contract.mjs';

export const SCAN_FLOOR_MS = 30_000;
const MAX_PANES = 80;
const PANE = /^%\d+$/;
const ID = /^LS-\d{8}-\d{4}-[0-9a-f]{4}$/;
const LIVE_STATES = ['saved', 'told', 'switch_asked', 'switched'];
const RESET_STATES = ['saved', 'told', 'switch_asked'];
const TICKET_STATES = ['building', 'testing', 'review'];
const RESULT_OF = { restarted: 'running', skipped_busy: 'skipped_busy', failed: 'failed' };
const FIX = {
  no_stop: 'No stopped session on this machine. Nothing to save.',
  not_found: 'No stop record with that id. Reload the Limits card.',
  not_ready: 'Switch the account first, or wait for the reset time.',
  no_tmux: 'Restart is off on this desk. Resume the sessions by hand.',
  no_panes: 'The record holds no tmux pane. Resume the sessions by hand.',
  busy: 'Another switch or resume runs now. Wait, then try again.',
  switch_failed: 'Nothing is known to be switched. Open Accounts on the desk and check the live account.',
  restart_failed: 'The restart did not run. Check the sessions on the Machines tab.',
  bad_record: 'The record did not pass its check. Nothing was written.',
  no_accounts: 'Accounts are off on this desk. Nothing was switched.',
};
// The fix line goes in both fix and message: the page's deskApi shows message only.
const failBody = (error, fix) => ({ error, fix, message: fix });
const refuse = (status, code) => ({ status, body: failBody(code, FIX[code]) });
const short = (v, n) => (v == null ? null : String(v).slice(0, n));
// Same words as refuseHeld of accounts-api.mjs: while a handover run is open, only that run changes who is live.
const refuseHeld = (run) => { if (run) throw new DeskError('handover_open', `an account handover is open${RUN_ID.test(run) ? ` (${run})` : ', but its run could not be read'}; nothing was changed`,
  `Look at the Handover tab at the local address of the desk, or type ${cliOf()} status in a shell. Finish or stop that run first.`); };
const heldNow = (held) => { try { refuseHeld(held()); return null; } catch (e) { return e; } };
const deskAnswer = (e) => ({ status: 409, body: { error: e.code, message: e.message, reason: e.reason } });
const codeOf = (e) => (typeof e?.code === 'string' && /^[a-z_]{1,40}$/.test(e.code) ? e.code : null);

// dir: the register folder (`~` allowed). exec(cmd, args) -> { code, stdout } (tmux, git, crontab -l: reads only).
export function createLimits({ dir, exec, restarter = null, accounts = null, usageView = null, tickets = () => [], setTicket = null,
  held = () => null, now = Date.now, scanMs = SCAN_FLOOR_MS, machine = 'Desk', home = process.env.HOME ?? '', env = process.env, tz = null } = {}) {
  if (typeof dir !== 'string' || !dir) throw new Error('limits: dir is required');
  const folder = dir === '~' || dir.startsWith('~/') ? join(home, dir.slice(1)) : dir;
  const every = Math.max(SCAN_FLOOR_MS, Number(scanMs) || 0);
  let cache = null; let inflight = null; let busy = false;

  // ---- live scan: at most once per `every`, one in flight, only when someone asks
  async function scan() {
    const lp = await exec('tmux', ['list-panes', '-a', '-F', '#{pane_id}\t#{session_name}\t#{pane_current_path}\t#{pane_current_command}']);
    if (lp?.code !== 0) return { at: now(), hits: [], tmux: false };
    const hits = [];
    for (const line of String(lp.stdout ?? '').split('\n').slice(0, MAX_PANES)) {
      const [pane, session, path, command] = line.split('\t');
      if (!PANE.test(pane ?? '')) continue;
      const cap = await exec('tmux', ['capture-pane', '-p', '-J', '-t', pane]);
      if (cap?.code !== 0) continue;
      const c = classify(String(cap.stdout ?? ''), { now: now(), tz });
      if (c.kind === 'none') continue;
      hits.push({ ...c, session: short(session, 60), pane, dir: path || null, paneCommand: short(command, 30) });
    }
    return { at: now(), hits, tmux: true };
  }
  function live({ fresh = false } = {}) {
    if (!fresh && cache && now() - cache.at < every) return Promise.resolve(cache);
    if (inflight) return inflight;
    inflight = scan().then((r) => { cache = r; return r; }).finally(() => { inflight = null; });
    return inflight;
  }

  // ---- register: one JSON file per stop, written to a temp name then renamed, mode 600
  function records() {
    let names = []; try { names = readdirSync(folder).filter((n) => ID.test(n.replace(/\.json$/, '')) && n.endsWith('.json')); } catch { return []; }
    const out = [];
    for (const n of names) { try { const r = JSON.parse(readFileSync(join(folder, n), 'utf8')); if (r && ID.test(r.id ?? '')) out.push(r); } catch { /* a half file: skipped */ } }
    return out.sort((a, b) => (b.detectedAt ?? 0) - (a.detectedAt ?? 0));
  }
  // The record Resume acts on. The newest live record N, unless N is not resume-ready and an older live resume-ready record
  // shares a pane with it: then N holds that pane again (another session stopped too, or the same line was seen again) and the older one stays the target.
  // Shares = a pane the older one can still restart: one that runs already is not held by it. A newer stop on other panes is its own stop: N. Same test as resume() for "resume-ready".
  const resumable = (r, at) => r.state === 'switched' || (RESET_STATES.includes(r.state) && Number.isFinite(r.resetsAt) && at >= r.resetsAt);
  const runs = (r) => new Set((r.resume?.results ?? []).filter((x) => x?.result === 'running').map((x) => x.pane)); // resume() leaves these alone
  const panesOf = (r) => { const done = runs(r); return new Set((r.sessions ?? []).map((s) => s.pane).filter((p) => PANE.test(p ?? '') && !done.has(p))); };
  const viewRecord = (at) => {
    const live = records().filter((r) => LIVE_STATES.includes(r.state)); const n = live[0] ?? null;
    if (!n || resumable(n, at)) return n;
    const mine = panesOf(n);
    return live.slice(1).find((r) => resumable(r, at) && [...panesOf(r)].some((p) => mine.has(p))) ?? n;
  };
  const readRecord = (id) => (typeof id === 'string' && ID.test(id) ? records().find((r) => r.id === id) ?? null : null);
  function write(rec) {
    if (validateRecord(rec).length) return false;
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    const file = join(folder, `${rec.id}.json`); const tmp = join(folder, `.${rec.id}.${randomUUID().slice(0, 8)}.tmp`);
    writeFileSync(tmp, JSON.stringify(rec, null, 2), { mode: 0o600 }); chmodSync(tmp, 0o600); renameSync(tmp, file);
    return true;
  }
  const note = (rec, step, text) => { rec.log.push({ at: now(), step, note: String(text).slice(0, 100) }); };

  // ---- what a page may see
  const accountNames = () => {
    try { const l = accounts?.list?.() ?? []; return { slots: l.map((a) => a?.name).filter((n) => /^[A-Za-z0-9_-]{1,40}$/.test(n ?? '')), current: accounts?.currentName?.() ?? l.find((a) => a?.active)?.name ?? null }; } // Δ 2026-12-29 (T-0334): the live one can have a hidden name
    catch { return { slots: [], current: null }; }
  };
  const figures = () => { try { return usageFigures(usageView?.() ?? null, machine); } catch { return null; } };
  const hitView = (h, rec) => ({ session: h.session, pane: h.pane, ticket: rec?.sessions?.find((s) => s.pane === h.pane)?.ticket ?? null, kind: h.kind, strong: h.strong, stopped: h.stopped, scope: h.scope ?? null,
    line: short(h.line, 200), resetText: h.resetText ?? null, resetsAt: h.resetsAt ?? null });
  const recordView = (r) => r && {
    id: r.id, state: r.state, kind: r.kind, scope: r.scope, detectedAt: r.detectedAt, resetText: r.resetText, resetTz: r.resetTz, resetsAt: r.resetsAt,
    usage: r.usage, account: r.account, switch: r.switch, resume: r.resume,
    sessions: (r.sessions ?? []).map((s) => ({ session: s.session, pane: s.pane, branch: s.branch, ticket: s.ticket, line: s.line, state: s.state })),
  };
  const messageOf = (r) => { try { return r ? ownerMessage(r, null) : null; } catch { return null; } };
  const pointer = (rec, s, state = rec.state) => ({ id: rec.id, session: s.session, kind: rec.kind, scope: rec.scope, resetsAt: rec.resetsAt, state, at: now() });

  // GET /api/limits. isOwner false = counts and step only.
  async function view({ isOwner = false, canSwitch = false } = {}) {
    const l = await live(); const rec = viewRecord(now());
    const stopped = l.hits.filter((h) => h.stopped).length;
    const { step, label } = nextStep(rec, l.hits, now());
    if (!isOwner) return { status: 200, body: { now: now(), stopped, step, next: label, canSwitch: false } };
    const owner = accountNames(); // slot names and the current one, for the Switch select (names only)
    return { status: 200, body: { now: now(), usage: figures(), sessions: l.hits.map((h) => hitView(h, rec)), stopped, record: recordView(rec), message: messageOf(rec),
      step, next: label, canSwitch: Boolean(canSwitch), tmux: l.tmux, slots: owner.slots, current: owner.current } };
  }

  // Git facts of a session folder, and the ticket whose branch it is.
  async function facts(h) {
    if (typeof h.dir !== 'string' || !h.dir.startsWith('/')) return { ...h, branch: null, head: null, dirty: null, ticket: null };
    const git = async (...a) => { const r = await exec('git', ['-C', h.dir, ...a]); return r?.code === 0 ? String(r.stdout ?? '') : null; };
    const branch = (await git('branch', '--show-current'))?.trim() || null;
    const head = (await git('rev-parse', '--short', 'HEAD'))?.trim() || null;
    const st = await git('status', '--porcelain');
    let ticket = null;
    try { ticket = branch ? (tickets() ?? []).find((t) => TICKET_STATES.includes(t?.status) && t?.branch === branch)?.key ?? null : null; } catch { ticket = null; }
    return { ...h, branch: short(branch, 120), head: short(head, 40), dirty: st === null ? null : st.split('\n').filter(Boolean).length, ticket, sessionId: null, agents: [] };
  }

  // POST /api/limits/save: step 3 for the live hits. Register file first, then tickets, then the message.
  // isOwner false = { saved, id, stopped, step } only: the same figures view() gives a non-owner.
  async function save({ who = null, isOwner = false } = {}) {
    const l = await live({ fresh: true });
    const stopped = l.hits.filter((h) => h.stopped && POLICY.tellKinds.includes(h.kind));
    if (!stopped.length) return refuse(409, 'no_stop');
    const hits = await Promise.all(stopped.map(facts));
    const key = stopKey(hits);
    const rec = buildRecord({ machine, slot: accountNames().current, hits, usage: figures(), now: now(), home });
    // Two legs: the key holds no date, so a record is stale only when its reset has passed AND this stop names another
    // reset. A null resetsAt never goes stale; a stop that still names the same reset stays the same record.
    // An undated text ("resets 5am") always parses to the next such time: it names a new stop only when that time is within 12 h.
    const dated = /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2}\b|\b\d{1,2}[/-]\d{1,2}\b/i.test(rec.resetText ?? ''); // a month name: \"resets 5:30am\" names no day
    const stale = (r) => Number.isFinite(r.resetsAt) && r.resetsAt <= now() && rec.resetsAt !== r.resetsAt && (dated || !(rec.resetsAt - now() > 12 * 3600_000));
    const same = records().find((r) => r.key === key && LIVE_STATES.includes(r.state) && !stale(r));
    const brief = (saved, r) => ({ saved, id: r.id, stopped: l.hits.filter((h) => h.stopped).length, step: nextStep(r, l.hits, now()).step });
    if (same) return { status: 200, body: isOwner === true ? { saved: false, record: recordView(same), message: messageOf(same) } : brief(false, same) }; // tell once per key
    if (!write(rec)) return refuse(500, 'bad_record');
    let later = false;
    for (const s of rec.sessions) {
      if (!s.ticket || !setTicket) continue;
      try { await setTicket(s.ticket, { fields: { limitStop: pointer(rec, s), blocker: ticketBlocker(rec, s) } }, who); }
      catch (e) { note(rec, 3, `ticket ${s.ticket} not written: ${codeOf(e) ?? 'error'}`); later = true; }
    }
    if (later) write(rec);
    return { status: 201, body: isOwner === true ? { saved: true, record: recordView(rec), message: messageOf(rec) } : brief(true, rec) };
  }

  // POST /api/limits/switch: the route has already checked public listener + signed-in owner + own page.
  async function switchTo({ stop, slot } = {}) {
    if (typeof accounts?.list !== 'function') return refuse(409, 'no_accounts');
    const open = heldNow(held); if (open) return deskAnswer(open);
    if (busy) return refuse(409, 'busy');
    busy = true;
    try {
      const rec = readRecord(stop);
      const { slots, current } = accountNames();
      let cron = ''; try { const c = await exec('crontab', ['-l']); cron = c?.code === 0 ? String(c.stdout ?? '') : ''; } catch { cron = ''; }
      const g = gateCheck(rec, { door: 'desk', slot: typeof slot === 'string' ? slot : null, now: now(), slots, current, env, crontab: cron });
      if (!g.ok) return { status: 409, body: failBody(g.code, g.fix) };
      const prior = { gate: rec.gate, sw: rec.switch };
      rec.gate = { ...rec.gate, usedAt: now(), door: 'desk' }; rec.state = 'switch_asked'; note(rec, 4, `switch asked on the desk: ${current ?? '-'} to ${g.slot}`);
      if (!write(rec)) return refuse(500, 'bad_record');
      let r;
      try { r = await switchAccount(accounts, g.slot, { guard: () => refuseHeld(held()) }); }
      catch (e) {
        // A refused switch changed nothing: the record stays switch_asked (an open state for the gate), and the gate and
        // switch go back to what they were before this try, so the owner can press Switch again. The try is kept in the log as a code only.
        rec.gate = prior.gate; rec.switch = prior.sw;
        note(rec, 4, `switch refused: ${codeOf(e) ?? 'switch_failed'}; retry allowed`); write(rec);
        if (e instanceof DeskError) return deskAnswer(e);
        return { status: 409, body: failBody(codeOf(e) ?? 'switch_failed', FIX.switch_failed) };
      }
      // The switch stands whether or not Anthropic confirmed it; a doubt is kept as a code only (never an email or a message).
      rec.switch = { from: current, to: g.slot, at: now(), door: 'desk', verified: r?.verified === true, problem: r?.verified === true ? null : codeOf(r?.problem) ?? 'not_verified' };
      rec.state = 'switched'; note(rec, 4, `switched to ${g.slot}${rec.switch.verified ? '' : ' (not verified)'}`);
      write(rec);
      return { status: 200, body: { switched: true, record: recordView(rec) } };
    } finally { busy = false; }
  }

  // POST /api/limits/resume: restart only the panes of the record; a busy pane is skipped, never forced.
  async function resume({ stop, dryRun = false, who = null } = {}) {
    const open = heldNow(held); if (open) return deskAnswer(open);
    const rec = readRecord(stop);
    if (!rec) return refuse(409, 'not_found');
    const resetPassed = RESET_STATES.includes(rec.state) && Number.isFinite(rec.resetsAt) && now() >= rec.resetsAt;
    if (rec.state !== 'switched' && !resetPassed) return refuse(409, 'not_ready');
    if (!restarter) return refuse(409, 'no_tmux');
    const panes = [...panesOf(rec)]; // a second Resume leaves the panes that run
    if (!panes.length) return refuse(409, 'no_panes');
    if (busy) return refuse(409, 'busy');
    busy = true;
    try {
      let r;
      const again = heldNow(held); if (again) return deskAnswer(again); // asked again under the lock
      try { r = await restarter.restart({ panes, force: false, dryRun: dryRun === true }); }
      catch (e) { return { status: 409, body: failBody(codeOf(e) ?? 'restart_failed', FIX.restart_failed) }; }
      const results = (r?.sessions ?? []).filter((s) => panes.includes(s?.pane))
        .map((s) => ({ session: short(s.session, 60), pane: s.pane, result: RESULT_OF[s.result] ?? 'failed', why: short(s.why, 80) }));
      if (dryRun === true) return { status: 200, body: { dryRun: true, results } };
      const was = (rec.resume?.results ?? []).filter((x) => x?.result === 'running' && !results.some((y) => y.pane === x.pane));
      rec.resume = { at: now(), results: [...was, ...results] };
      if (rec.resume.results.length && rec.resume.results.every((x) => x.result === 'running')) rec.state = 'resumed';
      note(rec, 5, `resume: ${results.filter((x) => x.result === 'running').length} of ${results.length} running`);
      write(rec);
      for (const s of rec.sessions) {
        if (!s.ticket || !setTicket || !results.some((x) => x.pane === s.pane && x.result === 'running')) continue;
        try { await setTicket(s.ticket, { fields: { blocker: null, limitStop: pointer(rec, s, 'resumed') } }, who); } catch { /* the record keeps the result */ }
      }
      return { status: 200, body: { resumed: true, results, record: recordView(rec) } };
    } finally { busy = false; }
  }

  const core = { view, save, switchTo, resume, live };
  return { ...core, route: (req) => limitsRoute(core, req) };
}

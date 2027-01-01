// Account handover (T-0247): what the states of a real run share: how one ends early, and the proofs that nothing runs, who is
// live, and what each conversation was at rest. A proof looks at the world again each time.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FILES, STEPS } from './handover-contract.mjs';
import { isSignIn, lives, processes } from './handover-keys.mjs';
import { openAnywhere } from './handover-window.mjs';

export class Orders extends Error {} // the owner asked for something: go back to the frame
export class Stop extends Error { constructor(code, names, more) { super(code); Object.assign(this, { stop: code, names, more }); } }
export const stop = (code, names = [], more = {}) => new Stop(code, [names].flat().filter(Boolean).map(String), more);

// The session of the record whose conversation this Claude has; its own file wins over its command line.
function ours(r, p) {
  let own = null; try { const f = JSON.parse(readFileSync(join(r.box.claudeDir, 'sessions', `${p.pid}.json`), 'utf8')); if (lives(r.box.procDir, p.pid, f.procStart)) own = f.sessionId; } catch { /* its command line, then */ }
  return r.sessions.find((x) => x.sessionId && (own ? own === x.sessionId : p.ids.includes(x.sessionId.toLowerCase()))) ?? null;
}
// Who is it? Its tmux session and window, when it is in one; a sign-in that nobody finished is said as that.
async function nameOf(r, left) {
  const all = await processes(r.box), t = await r.box.exec('tmux', ['list-panes', '-a', '-F', '#{pane_pid}|#{session_name}|#{window_index}']).catch(() => null);
  const panes = new Map(String(t?.code === 0 ? t.stdout : '').split('\n').filter(Boolean).map((l) => { const [pid, ...rest] = l.split('|'), window = rest.pop(); return [Number(pid), { session: rest.join('|'), window }]; }));
  return left.map((p) => {
    if (isSignIn(all?.get(p.pid)?.tokens)) return `${p.pid}, an unfinished sign-in (claude auth login): finish it, or cancel it where it was begun`;
    const seen = new Set(); let up = p.pid; while (up && !panes.has(up) && !seen.has(up)) { seen.add(up); up = all?.get(up)?.ppid; }
    const w = panes.get(up), own = ours(r, all?.get(p.pid) ?? { pid: p.pid, ids: [] }), who = own ? `${p.pid}, our session ${own.name}, started by hand` : `${p.pid}`; return w ? `${who} in tmux session ${w.session}, window ${w.window}` : `${who} under ${p.parent}`;
  });
}
export async function zeroClaude(r) {
  for (const from = r.box.now(); ;) {
    // 2027-01-01 (T-0431): the program that renews the saved sign-in is waited for, never ended; what it left is filed here.
    const own = () => r.accounts?.renewals?.() ?? [], before = own(), z = await r.tools.park.zeroClaude(); if (z.none) { if (own().length) await r.accounts.settleRenewals(); r.goOn(); return; }
    const pids = new Set([...before, ...own()].flatMap((x) => x.pids)), left = z.left.filter((p) => !pids.has(p.pid)), renewing = !z.unknown && !left.length, late = r.box.now() - from >= r.config.strayWaitMin * 60_000;
    if (renewing) { if (late) throw stop('renewing'); r.wait('renewing'); await r.nap(); continue; }
    const names = z.unknown ? ['the list of programs cannot be read'] : await nameOf(r, left);
    if (late) throw stop('stray_claude', names);
    r.wait('stray_claude', names); await r.nap();
  }
}
// Its Claude has ended, and nobody has the conversation open: it ended by itself, or the whole machine had stopped.
export async function ended(r, s) { return !r.living(s) && await r.tools.park.park(s).probe() === 'done' && await openAnywhere(r.box, s) === false; }
// No key goes into tmux 3.0a while no client is attached, so the keeper must be there before the first start. And tmux itself: the engine
// never begins a server, it would end with the engine's own service.
export async function keeper(r) {
  for (const from = r.box.now(); ;) {
    const c = await r.box.exec('tmux', ['list-clients', '-F', '#{client_tty}']).catch(() => null); if (c?.code === 0 && String(c.stdout).trim()) { r.goOn(); return; }
    const code = await r.tools.windows.server() ? 'no_client' : 'no_tmux_server';
    if (r.box.now() - from >= r.config.strayWaitMin * 60_000) throw stop(code); r.wait(code); await r.nap();
  }
}
// refused = Anthropic says no (401) to this very sign-in, with the mark of the last switch (current); any other trouble is no answer.
export const whoIsLive = async (r) => { try { const l = await r.accounts.liveNow({ fresh: true }); return { slot: l.slot ?? null, verified: l.verified === true, code: l.problem?.code ?? null, ...(l.problem?.refused === true ? { refused: true, current: l.current ?? null } : {}) }; } catch { return { slot: null, verified: false, code: 'live_unknown' }; } };

// Our conversations that are open once more outside the windows of this look: [{ name, pid }]. null = the programs cannot be listed.
export async function outside(r, now) {
  const all = await processes(r.box); if (!all) return null; const windows = new Set(now.sessions.map((s) => s.claudePid)), out = [];
  for (const p of all.values()) {
    if (p.kind !== 'claude' || windows.has(p.pid)) continue;
    let up = p; const seen = new Set(); while ((up = all.get(up.ppid)) && !seen.has(up.pid) && !windows.has(up.pid)) seen.add(up.pid); if (up && windows.has(up.pid)) continue; // a helper process of a Claude of ours
    const s = ours(r, p); if (s) out.push({ name: s.name, pid: p.pid });
  }
  return out;
}

// Size and sum of each conversation at rest. again = where to look for the answer from now on; the first sum stays the proof.
export async function sumsOf(r, { only = r.sessions, again = false } = {}) {
  const none = [], cut = [], okay = r.facts().cutOk ?? [];
  for (const s of only) {
    const f = r.facts(s.name);
    if (!f.sums) { let v; try { v = await r.tools.verify.sums(s, { cutOk: okay.includes(s.name) }); } catch (e) { if (e?.code !== 'transcript_cut') throw e; cut.push(s.name); continue; } if (!v) { none.push(s.name); continue; } r.keep(s.name, { sums: v, from: v.bytes }); r.put(join(r.row().dir, FILES.sums, `${r.files().get(s.name)}.json`), JSON.stringify(v)); }
    else if (again && r.last(STEPS.PROMPT, s.name) && !(r.living(s) && f.marker && f.prefix)) r.again(STEPS.PROMPT, s.name); // one that works already is left alone
    r.mine.beat();
  }
  if (none.length) throw stop('sums_missing', none); if (cut.length) throw stop('transcript_cut', cut);
  const was = r.sessions.filter((s) => r.facts(s.name).sums?.cut).map((s) => s.name); if (was.length) r.check('transcript_cut', was, 'sessions', 'WARN'); // the record keeps it
}

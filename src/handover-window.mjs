// Account handover (T-0247): the window a parked session starts in. After a stop of the whole machine tmux has none of the recorded ones, so
// the engine makes a plain shell in a tmux session of the same name and folder, and the start line is typed there as in any other.
// Never: a tmux server (it would die with the engine), a second session of a name that is there, a window for a conversation that is open.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { quote } from './handover-cli.mjs';
import { FILES, STEPS, refuse } from './handover-contract.mjs';
import { lives, processes } from './handover-keys.mjs';
import { openState } from './handover-open.mjs';
import { startLine } from './handover-resume.mjs';

const SHELL = /^-?(?:ba|z|da|k|fi)?sh$/, LOOKS = 40, LOOK_MS = 500, FORMAT = '#{pane_id}|#{pane_pid}';
export const PLAIN = 'exec bash -l'; // as one word: the default shell of the server may be another one, and what tmux names must be the shell itself
const tmuxName = (s) => s.name.split(':')[0];
// What a person types to make the window himself; the start line goes into it.
const makeLine = (s) => `systemd-run --user --scope tmux new-session -d -s ${quote(tmuxName(s))} -c ${quote(s.cwd)} ${quote(PLAIN)}`;
export const typeLine = (s) => { try { return startLine({ ...s, args: s.args ?? [] }); } catch { return 'its line in resume-by-hand.sh'; } };

// The row of a session as it runs now, by the session files: another process after its start, perhaps another window. null = none, or more than one.
export function livingOf(box, s) {
  const dir = join(box.claudeDir, 'sessions'), hits = []; let files; try { files = readdirSync(dir); } catch { return null; }
  for (const f of files.filter((x) => /^\d+\.json$/.test(x))) {
    let j; try { j = JSON.parse(readFileSync(join(dir, f), 'utf8')); } catch { continue; }
    if (j?.sessionId !== s.sessionId || j.procStart == null || !lives(box.procDir, j.pid, String(j.procStart))) continue;
    const pane = /\.(%\d+)$/.exec(j.tmux ?? '')?.[1] ?? s.pane, same = j.pid === s.claudePid || pane === s.pane;
    hits.push({ ...s, claudePid: j.pid, procStart: String(j.procStart), pane, panePid: same ? s.panePid : undefined });
  }
  return hits.length === 1 ? hits[0] : null;
}
// Is this conversation open anywhere on the machine, or about to be? null = not to be told.
export async function openAnywhere(box, s) { const { state } = await openState(box, s); return state === 'unknown' ? null : state !== 'none'; }

// ---------------------------------------------------------------- the end of a run: who is not open, and what a person types for him
const LOOK = 'ps -C claude,claude.exe -o pid,tty,args';
const ask = async (box, ...a) => { try { const r = await box.exec('tmux', a); return r?.code === 0 ? String(r.stdout ?? '').trimEnd() : null; } catch { return null; } };
const isIts = async (box, s) => { const [pane, pid, ...name] = (await ask(box, 'display-message', '-p', '-t', s.pane, '#{pane_id}|#{pane_pid}|#{session_name}'))?.split('|') ?? []; return Boolean(s.pane) && pane === s.pane && Number(pid) === s.panePid && name.join('|') === tmuxName(s); };
// Δ 2026-12-25 (T-0247 rework6 F1): its window can hold a Claude with another conversation (after /clear); the start line would go into that one's box.
// Does a Claude, or a shell that is about to be one, run under the pane of the record? A line typed in that window goes into its box. Not to be told = yes.
async function busyPane(box, s) {
  if (!s.panePid) return false; const all = await processes(box); if (!all) return true;
  for (const p of all.values()) { if (!p.kind) continue; const seen = new Set(); for (let up = p; up && !seen.has(up.pid); up = all.get(up.ppid)) { if (up.pid === s.panePid) return true; seen.add(up.pid); } }
  return false;
}
// -> [{ name, lines, unsure }] ; lines = one command each, typed in this order as they stand: the window (when there is none), the way into it, the start.
// unsure = something runs that may have this conversation: then only the look, because open twice is worse than closed.
export async function notOpen(box, sessions, dir) {
  const out = [], made = new Set();
  for (const s of sessions) {
    const { state } = await openState(box, s); if (state === 'one' || state === 'two') continue;
    if (state === 'unknown') { out.push({ name: s.name, unsure: true, lines: [LOOK] }); continue; }
    const start = s.sessionId && s.cwd && !s.cwd.includes('[hidden]') ? typeLine(s) : null; if (!start) { out.push({ name: s.name, unsure: false, lines: [`less ${quote(join(dir, FILES.resume))}`] }); continue; }
    const name = tmuxName(s), lines = [], there = made.has(name) || await ask(box, 'has-session', '-t', `=${name}`) !== null;
    if (!there) lines.push(makeLine(s)); else if (made.has(name) || (s.name !== name && !(await isIts(box, s)))) lines.push(`tmux new-window -t ${quote(`=${name}:`)} -c ${quote(s.cwd)} ${quote(PLAIN)}`); // it becomes the window that the attach shows
    if (!lines.length && await busyPane(box, s)) { out.push({ name: s.name, unsure: true, lines: [LOOK] }); continue; } // no new window: the attach shows the old one
    if (!there) made.add(name); out.push({ name: s.name, unsure: false, lines: [...lines, `tmux attach -t ${quote(lines.length || s.name === name ? `=${name}` : `=${s.name}`)}`, start] });
  }
  return out;
}

export function openWindows({ box, keys, config, sleep }) {
  const tmux = async (...a) => { try { return (await box.exec('tmux', a)) ?? { code: 1 }; } catch { return { code: 1 }; } };
  const server = async () => (await tmux('list-sessions', '-F', '#{session_name}')).code === 0;
  async function right(s) {
    const r = await tmux('display-message', '-p', '-t', s.pane, '#{pane_id}|#{pane_pid}|#{session_name}'), [pane, pid, ...name] = r.code === 0 ? String(r.stdout).trimEnd().split('|') : [];
    return pane === s.pane && Number(pid) === s.panePid && name.join('|') === tmuxName(s);
  }
  const plain = async (w) => { let v; try { v = await keys.shell(w).look(); } catch { return false; } return SHELL.test(v?.front ?? '') && v.empty === true && v.mode === false && !v.code; };
  const parse = (r) => { const m = /^(%\d+)\|(\d+)$/m.exec(r.code === 0 ? String(r.stdout).trim() : ''); return m && { pane: m[1], panePid: Number(m[2]) }; };

  // -> the row with the window it has now. Throws window_taken or window_failed with the words for this one session.
  async function windowFor(r, s) {
    if (await right(s) || await openAnywhere(box, s) !== false) return s; // open, or not to be told: the start looks again and says it
    const no = (code) => refuse(code, { names: s.name, line: typeLine(s), session: tmuxName(s) }), name = tmuxName(s), at = `=${name}:`;
    if ((await tmux('has-session', '-t', `=${name}`)).code === 0) {
      const panes = await tmux('list-panes', '-s', '-t', at, '-F', FORMAT), list = panes.code === 0 ? String(panes.stdout).trim().split('\n') : [], one = list.length === 1 && parse({ code: 0, stdout: list[0] });
      if (one && await plain(one)) return take(r, s, one); // opened by hand, or made just before a stop
      if (!(s.name.includes(':') && (r.facts().madeSessions ?? []).includes(name))) throw no('window_taken');
      return make(r, s, no, 'new-window', '-d', '-P', '-F', FORMAT, '-t', at);
    }
    const row = await make(r, s, no, 'new-session', '-d', '-P', '-F', FORMAT, '-s', name);
    r.keep(null, { madeSessions: [...(r.facts().madeSessions ?? []), name] });
    for (const [k, v] of Object.entries(config.windowOptions ?? {})) await tmux('set-option', '-t', at, k, String(v).replaceAll('{cwd}', s.cwd));
    return row;
  }
  async function make(r, s, no, ...words) {
    r.note(STEPS.WINDOW, s.name, 'intent'); const w = parse(await tmux(...words, '-c', s.cwd, PLAIN)); if (!w) { r.note(STEPS.WINDOW, s.name, 'fail', 'window_failed'); throw no('window_failed'); }
    for (let i = 0; i < LOOKS && !(await plain(w)); i++) await sleep(LOOK_MS); // its start-up files run first
    r.note(STEPS.WINDOW, s.name, 'done'); r.line(r.row(), `  ${s.name}: a new window`); return take(r, s, w);
  }
  const take = (r, s, w) => { r.keep(s.name, { window: w }); return { ...s, ...w }; };
  return { server, windowFor };
}

// Account handover (T-0247): one session leaves its Claude, and the proof that no Claude is left at all.
// One way only: what ended here comes back by the resume. Every key goes through handover-keys.mjs; nothing here sends a
// signal. Any stop throws with its own code and state PARK_STUCK, and the session stays as it is.
import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { DeskError } from './store.mjs';
import { say as contractSay } from './handover-contract.mjs';
import { lives, processes } from './handover-keys.mjs';

const ZERO_GAP_SEC = 10;

export function openPark({ box, keys, config = {}, say = contractSay, parkedLine = null, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  function stuck(code, name) {
    let w; try { w = say(code, { names: [name] }); } catch { w = { words: `the session could not be parked (${code}): ${name}`, fix: 'look at that session yourself, then retry or back out' }; }
    return Object.assign(new DeskError(code, w.words, w.fix), { state: 'PARK_STUCK', session: name });
  }

  function park(session) {
    // Gone = no process with that pid and that start time. Without a start time only an empty pid is a proof.
    const probe = async () => { const l = lives(box.procDir, session.claudePid, session.procStart); return l === false ? 'done' : l ? 'not_done' : 'unknown'; };
    // resting = the ids of the helpers that the idle proof saw at rest: only they may end with it.
    async function act({ resting = [] } = {}) {
      const hand = keys.claude(session); let r = await hand.exit(); if (r.state === 'menu') r = await hand.pick({ resting: resting.length });
      if (r.state !== 'gone') throw stuck(r.code ?? 'exit_slow', session.name);
      if ((await probe()) !== 'done') throw stuck('exit_slow', session.name);
      if (!parkedLine) return { line: null }; if (!/^#/.test(parkedLine)) return { line: 'line_refused' }; // only a comment: the shell runs what it gets
      // A note for whoever looks at the pane. The session is parked with or without it.
      let line; try { line = (await keys.shell(session).type(parkedLine)).code; } catch { line = 'key_failed'; }
      return { line };
    }
    // Our own /exit, typed by a run that was killed before its Enter? act() then only presses that Enter.
    const typed = async () => { try { return await keys.claude(session).exitTyped(); } catch { return false; } };
    return { probe, act, typed };
  }

  // Every Claude of this machine, and every shell line that is about to become one: by the process list, and by the session files whose process still runs. null = not readable.
  async function claudes() {
    const all = await processes(box); if (!all) return null;
    const pids = new Set([...all.values()].filter((p) => p.kind).map((p) => p.pid)), dir = join(box.claudeDir, 'sessions');
    let files; try { files = readdirSync(dir); } catch (e) { if (e.code !== 'ENOENT') return null; files = []; }
    for (const f of files.filter((x) => /^\d+\.json$/.test(x))) {
      let j; try { j = JSON.parse(readFileSync(join(dir, f), 'utf8')); } catch { continue; }
      if (j?.procStart != null && lives(box.procDir, Number(f.slice(0, -5)), j.procStart)) pids.add(Number(f.slice(0, -5)));
    }
    const parent = (pid) => basename(all.get(all.get(pid)?.ppid)?.tokens[0] ?? '').replace(/^-/, '').slice(0, 40) || 'unknown';
    return [...pids].sort((a, b) => a - b).map((pid) => ({ pid, parent: parent(pid) }));
  }
  // Two looks with a pause between them; only two empty ones are a proof.
  async function zeroClaude() {
    for (let i = 0; i < 2; i++) {
      if (i) await sleep((config.zeroGapSec ?? ZERO_GAP_SEC) * 1000);
      const left = await claudes(); if (!left || left.length) return { none: false, left: left ?? [], unknown: !left };
    }
    return { none: true, left: [], unknown: false };
  }

  function order(sessions, parkLast = config.parkLast ?? []) {
    const last = (s) => parkLast.indexOf(s.name), kids = (s) => s.children?.length ?? 0;
    return [...sessions].sort((a, b) => last(a) - last(b) || kids(a) - kids(b) || a.name.localeCompare(b.name));
  }
  return { park, zeroClaude, order };
}

// Account handover (T-0247): the HOLD file. While <runsDir>/HOLD is there, nothing else may type into the sessions or start
// Claude: cc-watchdog, the 07:00 line and the my_llm start at boot look for it first (scripts/handover-holds-install.mjs),
// and the desk refuses its own account doors. It belongs to a run, not to a process: a crash or a reboot leaves it, and only the engine (release) or
// doctor, when that run is not open, takes it away. In doubt it stays: a hold too long costs time, a hold too short costs a conversation.
import { randomBytes } from 'node:crypto';
import { chmodSync, closeSync, fsyncSync, linkSync, mkdirSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cliOf } from './handover-cli.mjs';
import { FILES, RUN_ID, refuse } from './handover-contract.mjs';
import { DeskError } from './store.mjs';

export const HOLD_FILE = FILES.hold;
const taken = (run) => new DeskError('hold_taken', `the hold belongs to another run: ${run}`, `finish or stop that run, then run ${cliOf()} doctor`);

// openRun() -> the id of the open real run, or null. It may throw (the store is busy): then nothing is taken away.
export function openHolds({ runsDir, openRun = () => { throw new Error('no store'); } }) {
  const file = join(runsDir, HOLD_FILE);
  const drop = (f) => { try { unlinkSync(f); } catch { /* gone */ } };
  const toDisk = (path) => { const fd = openSync(path, 'r'); try { fsyncSync(fd); } finally { closeSync(fd); } };

  // null = no hold ; 'unknown' = something is there and does not name a run: it holds all the same
  function read(f) {
    let text; try { text = readFileSync(f, 'utf8'); } catch (e) { return e.code === 'ENOENT' ? null : 'unknown'; }
    return RUN_ID.test(text.trim()) ? text.trim() : 'unknown';
  }
  const heldBy = () => read(file);

  const mine = (runId) => { try { return openRun() === runId; } catch { return false; } };
  // Δ 2026-12-25 (T-0247): it is there and names no run (empty, cut off). Only one run can be open, so it is the one of that run: written again.
  function again(part, runId) { try { if (!mine(runId)) throw new Error('not its run'); renameSync(part, file); } catch { throw refuse('hold_unknown', { hold: file }); } }
  // Written whole beside it, then linked: the name appears with its full text, and only for the first of two processes.
  function hold(runId) {
    if (!RUN_ID.test(runId ?? '')) throw refuse('no_run');
    mkdirSync(runsDir, { recursive: true, mode: 0o700 });
    const part = `${file}.${randomBytes(6).toString('hex')}.part`;
    try {
      writeFileSync(part, `${runId}\n`, { flag: 'wx', mode: 0o600 }); toDisk(part);
      try { linkSync(part, file); } catch (e) { if (e.code !== 'EEXIST') throw e; const by = heldBy(); if (by === 'unknown') again(part, runId); else if (by !== runId) throw taken(by ?? 'just gone'); else chmodSync(file, 0o600); }
    } finally { drop(part); }
    toDisk(runsDir); return runId;
  }

  // Moved aside, then looked at: another process may have put a new hold there since this one was read.
  function take(runId) {
    if (heldBy() !== runId) return false;
    const aside = `${file}.${randomBytes(6).toString('hex')}.old`;
    try { renameSync(file, aside); } catch (e) { if (e.code === 'ENOENT') return false; throw e; }
    const right = read(aside) === runId; if (!right) try { linkSync(aside, file); } catch { /* a newer one is there */ }
    drop(aside); toDisk(runsDir); return right;
  }
  // true = this run holds no more. The hold of another run stays, and without a run id nothing is let go: false.
  const release = (runId) => RUN_ID.test(runId ?? '') && (take(runId) || heldBy() === null || (heldBy() === 'unknown' && mine(runId) && broken()));
  const broken = () => { try { unlinkSync(file); toDisk(runsDir); return true; } catch { return false; } }; // of the run that ends now

  // -> { held, removed, code }. The hold is read before the runs: a run is recorded before it takes the hold, so its hold is never taken for an old one.
  function doctor() {
    const held = heldBy(), say = (code, removed = null) => ({ held: heldBy(), removed, code });
    let open; try { open = openRun() ?? null; } catch { return say(held ? 'hold_unknown' : 'ok'); }
    if (held === null) return say(open ? 'hold_missing' : 'ok');
    if (held === open) return say('ok');
    if (held === 'unknown' && open) return say('hold_unknown'); // it may be the hold of the open run: a person looks at it
    return take(held) ? say('hold_removed', held) : say('ok');
  }
  return { hold, release, heldBy, doctor };
}

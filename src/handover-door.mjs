// Account handover (T-0247): who may press. One gate for the page and the shell: an owner, with his own desk passcode.
// Δ 2026-12-25 (T-0247): new file. The check is openPasscodes().check, the limit is the one of the sign-in: 5 wrong ones close it for
// 15 minutes. The wrong tries are kept in a small file (time and name only), so the page and the shell count together and a new
// process does not start at zero. passcodes.json is only read. A passcode goes into check() and nowhere else.
import { appendFileSync, chmodSync, readFileSync } from 'node:fs';
import { DeskError } from './store.mjs';

const TRIES = 5, LOCK_MS = 15 * 60_000;
const SAY = {
  owner_only: ['only an owner starts or steers a handover', 'choose an owner of this desk'],
  bad_passcode: ['wrong passcode', `type it again; after ${TRIES} wrong ones the door is closed for 15 minutes`],
  locked: ['too many wrong passcodes', 'wait 15 minutes, then try again'],
  tries_unknown: ['the file with the wrong tries cannot be used', 'make handover-tries.log in the data folder of the desk a plain file that you can write'],
};

// 2027-01-01 (T-0425): say = the words of another door with the same rule (the connectors).
export function openDoor({ passcodes, owners, file, now = Date.now, say = SAY }) {
  const no = (code) => { throw new DeskError(code, ...say[code]); };
  const memory = []; // only without a file
  const wrong = (who) => {
    if (!file) return memory.filter((l) => l.who === who && now() - l.at < LOCK_MS).length;
    let text; try { text = readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return 0; return no('tries_unknown'); }
    return text.split('\n').filter((l) => { const [at, name] = l.split(' '); const age = now() - Date.parse(at); return name === who && age >= 0 && age < LOCK_MS; }).length;
  };
  return {
    // Returns nothing when the person may go on; else throws the refusal. Nothing waits in here, so tries sent together are each counted.
    pass(who, passcode) {
      if (!owners.includes(who)) no('owner_only');
      if (typeof passcode !== 'string' || !passcode) throw new DeskError('bad_passcode', 'the desk passcode is missing', 'type your desk passcode'); // no guess: not counted
      if (wrong(who) >= TRIES) no('locked');
      if (passcodes?.check(who, passcode) === true) return;
      if (!file) memory.push({ who, at: now() }); else try { appendFileSync(file, `${new Date(now()).toISOString()} ${who}\n`, { mode: 0o600 }); chmodSync(file, 0o600); } catch { no('tries_unknown'); }
      no('bad_passcode');
    },
  };
}

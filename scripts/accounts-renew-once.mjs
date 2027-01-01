#!/usr/bin/env node
// 2027-01-01 (T-0431): one renewal by hand of a saved Claude sign-in that is NOT live, before accounts.renew.enabled is set to true.
//   node scripts/accounts-renew-once.mjs <name> --look             what is there; writes nothing
//   node scripts/accounts-renew-once.mjs <name> --keep             keeps a copy of the saved sign-in and its notes
//   node scripts/accounts-renew-once.mjs <name> --keep --go        the same, then one real renewal, filed
//   node scripts/accounts-renew-once.mjs <name> --settle           files what a run that was cut off left behind
//   node scripts/accounts-renew-once.mjs <name> --restore <kept>   puts a kept copy back (the one it replaces goes to the history)
//   node scripts/accounts-renew-once.mjs --kept                    lists the kept copies with their age
//   node scripts/accounts-renew-once.mjs --kept --remove-older <days>   removes the kept copies of that age and older
// Two more words, for a person who knows: --other-desk-known with --go (another desk runs with this home, and nobody presses Use there now);
// --used-up-copy with --restore (the copy is older than the last renewal, so its tokens are most likely worth nothing).
// It reads the config of the desk (DESK_CONFIG, or DESK_HOME/config.json) and works beside a desk that runs. It prints codes, dates, counts,
// yes or no; never what a file holds, never the text of an unknown error. Exit: 0 = done, 1 = not done, 2 = wrong words on the line.
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { onlyOf, openAccounts } from '../src/accounts.mjs';
import { envOf, oldClaudesOf, otherDesks, renewOf, startProgram } from '../src/accounts-renew.mjs';
import { openHolds } from '../src/handover-holds.mjs';
import { claudeSite, runsDirOf } from '../src/handover-places.mjs';
import { realExec } from '../src/sessions.mjs';
import { DeskError } from '../src/store.mjs';

const say = (k, v) => console.log(`${k}: ${v}`), codeIs = (c) => say('code', c), yes = (v) => (v === null || v === undefined ? 'not known' : v ? 'yes' : 'no');
const USAGE = 'usage: accounts-renew-once.mjs <name> --look | --keep [--go] | --settle | --restore <kept folder> [--used-up-copy]\n       accounts-renew-once.mjs --kept [--remove-older <days>]; --go takes --other-desk-known';

function wanted(argv) {
  if (argv[0] === '--kept') { const days = argv[2]; return argv.length === 1 ? { kept: true, days: null } : argv.length === 3 && argv[1] === '--remove-older' && /^\d+$/.test(days) ? { kept: true, days: Number(days) } : null; }
  const word = (w) => { const at = argv.indexOf(w); if (at < 0) return false; argv.splice(at, 1); return true; }; argv = [...argv]; const deskKnown = word('--other-desk-known'), usedUp = word('--used-up-copy');
  const [name, ...rest] = argv, at = rest.indexOf('--restore'), from = at >= 0 ? rest.splice(at, 2)[1] : null, flags = new Set(rest), known = ['--look', '--keep', '--go', '--settle'];
  const odd = !name || name.startsWith('-') || rest.some((f) => !known.includes(f)) || (at >= 0 && (!from || flags.size)) || (usedUp && at < 0) || (deskKnown && !flags.has('--go')) || (at < 0 && !flags.size) || (flags.has('--go') && !flags.has('--keep')) || (flags.size > 1 && !(flags.size === 2 && flags.has('--go')));
  return odd ? null : { name, from, deskKnown, usedUp, look: flags.has('--look'), keep: flags.has('--keep'), go: flags.has('--go'), settle: flags.has('--settle') };
}
// The flags of the program were read from one version; a much older one may not know them. It gets an empty home for this question.
function versionOf(cfg) {
  const dir = mkdtempSync(join(tmpdir(), 'renew-version-'));
  return new Promise((done) => { execFile(cfg.command[0], [...cfg.command.slice(1), '--version'], { env: envOf(process.env, dir), cwd: dir, timeout: 20_000 }, (e, out) => { rmSync(dir, { recursive: true, force: true }); done(e ? null : /\d+\.\d+\.\d+/.exec(String(out))?.[0] ?? null); }); });
}

async function main(w) {
  const env = process.env, root = join(dirname(fileURLToPath(import.meta.url)), '..'), file = env.DESK_CONFIG || join(env.DESK_HOME || root, 'config.json'), home = env.HOME || homedir(), { name } = w;
  let config, example; try { config = JSON.parse(readFileSync(file, 'utf8')); example = JSON.parse(readFileSync(join(root, 'config.example.json'), 'utf8')); } catch { throw new DeskError('bad_config', 'the config of the desk cannot be read', 'Set DESK_CONFIG or DESK_HOME as the desk has it.'); }
  const data = env.DESK_HOME || join(root, 'data'), site = claudeSite({ desk: config, data, home, root, env }), slotsDir = site.accountsDir; if (!existsSync(slotsDir)) throw new DeskError('no_account', 'there is no accounts folder', 'Sign in on the Accounts page first.');
  const cfg = renewOf(config), runsDir = runsDirOf({ desk: config, example, data, home }), oldClaudes = oldClaudesOf({ box: { exec: realExec, procDir: '/proc' }, cfg, liveDir: site.claudeDir });
  // enabled and everyHours: this is the one renewal that a person asks for. The rest after a switch and the pauses after a failure hold here too.
  const accounts = openAccounts({ slotsDir, only: onlyOf(config), liveFile: site.credentialsFile, profileUrl: 'https://api.anthropic.com/api/oauth/profile',
    renew: { ...cfg, enabled: true, everyHours: 0 }, starter: startProgram, held: openHolds({ runsDir }).heldBy, oldClaudes });
  if (w.kept) {
    if (w.days !== null) { const gone = await accounts.removeKept(w.days); say('removed', gone.length); for (const f of gone) console.log(`  ${f}`); }
    const all = accounts.kept(); say('kept folders', all.length); for (const k of all) console.log(`  ${k.folder}, ${k.days} days`); return 0;
  }
  const hand = accounts.byHand(name), before = hand.look(), dates = (x) => { say('access part ends', x.accessEndsAt ?? 'not known'); say('sign-in ends', x.signInEndsAt ?? 'not known'); };
  const same = async () => { const p = await accounts.probeSlot(name); return p.verified ? 'yes' : ['mismatch', 'from_mismatch'].includes(p.code) ? 'no' : `no answer (${p.code})`; };
  const settle = async () => { const all = await accounts.settleRenewals({ wait: (cfg.timeoutSec + 15) * 1000 }); for (const r of all) say('filed', `${r.name} ${r.code} ${r.seconds}s`); return all; };

  // The same check as the desk has. And another desk with this home: an older one does not know the mark, so its Use button must not be pressed during a renewal.
  let others = []; if (w.look || w.go) {
    say('program', cfg.command[0]); renewOf({ ...config, accounts: { ...config.accounts, renew: { ...config.accounts?.renew, enabled: true } } });
    const port = Number(env.DESK_PORT || config.port || 4780); others = otherDesks({ home, self: process.pid }).filter((d) => !d.ports.includes(port));
    if (!others.length) say('another desk with this home', 'none'); for (const d of others) say('another desk with this home', `pid ${d.pid}, port ${d.ports.join(' ') || 'not known'}`);
    if (w.go && others.length && !w.deskKnown) throw new DeskError('other_desk', 'another desk runs with this home; nothing was changed', 'An older desk does not know that a sign-in is being renewed. When nobody presses Use there now, add the word --other-desk-known.');
  }
  if (w.look) {
    say('name', name); say('in the list of the desk', yes(before.listed)); say('signed in', yes(before.signedIn)); say('live', yes(before.live)); dates(before); say('mark of a renewal', before.mark ? 'there' : 'none');
    say('Claude programs older than the last switch', await oldClaudes(before.leftAt) ?? 'not known'); say('version of the program', await versionOf(cfg) ?? 'not known'); return 0;
  }
  if (w.settle) { if (!before.mark) { say('mark of a renewal', 'none'); return 0; } await settle(); const left = hand.look().mark; say('mark of a renewal', left ? 'there' : 'none'); dates(hand.look()); return left ? 1 : 0; }
  if (w.from) { await hand.restore(w.from, { usedUp: w.usedUp }); say('put back', 'yes'); say('same account', await same()); dates(hand.look()); return 0; }
  const kept = await hand.keep(); say('kept', 'yes'); say('kept folder', kept); if (!w.go) return 0;
  const n = await oldClaudes(before.leftAt); if (n !== 0) { say('Claude programs older than the last switch', n ?? 'not known'); codeIs('old_sessions'); return 1; }
  const s = await accounts.startRenewal(name); if (s.code !== 'started') { say('code', s.code); return 1; }
  const mine = (await settle()).find((r) => r.name === name), after = hand.look(); say('code', mine?.code ?? 'still running, use --settle later'); say('seconds', mine?.seconds ?? 'not known');
  say('tokens changed', yes(after.slotHash !== before.slotHash)); say('before, access part ends', before.accessEndsAt ?? 'not known'); say('before, sign-in ends', before.signInEndsAt ?? 'not known'); dates(after);
  say('same account', await same()); say('live file unchanged', yes(after.liveHash === before.liveHash)); say('mark of a renewal', after.mark ? 'there' : 'none'); return mine?.code === 'renewed' ? 0 : 1;
}
const w = wanted(process.argv.slice(2)); if (!w) { console.error(USAGE); process.exit(2); }
try { process.exitCode = await main(w); } catch (e) {
  const known = e instanceof DeskError; say('code', known ? e.code : 'error'); if (known) { console.error(e.message); if (e.reason) console.error(`Fix: ${e.reason}`); } process.exitCode = 1; // the text of another error may quote a file
}

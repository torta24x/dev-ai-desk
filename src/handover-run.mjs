// Account handover (T-0247): opens the engine from the environment, for the CLI and for the service that launch() starts.
//   node src/handover-run.mjs <run-id>    does that run and ends. Exit 0 = the outcome is in the record, good or bad.
// It reads the same config and board file as the desk (DESK_HOME, DESK_CONFIG, DESK_DB) and does not need the desk.
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { onlyOf, openAccounts } from './accounts.mjs';
import { renewConfig, renewOf } from './accounts-renew.mjs';
import { openPasscodes } from './auth.mjs';
import { readFlowWord } from './chain-flow.mjs';
import { openDeskChainFlow } from './chainflow-api.mjs';
import { realBox, openHandover } from './handover.mjs';
import { RUN_ID } from './handover-contract.mjs';
import { openDoor } from './handover-door.mjs';
import { openHolds } from './handover-holds.mjs';
import { claudeSite, pageOf, runsDirOf } from './handover-places.mjs';
import { openRestarter, realExec } from './sessions.mjs';
import { DeskError } from './store.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
// The text of a parse error quotes the file, so only the name of the file is said.
const read = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { throw new DeskError('bad_config', `cannot read ${file}`, 'make it readable, valid JSON'); } };
const clearEnv = (env) => Object.fromEntries(Object.entries(env).filter(([, v]) => v)); // set but empty = not set

export async function openFromEnv({ env: raw = process.env, exec = realExec, onLine } = {}) {
  const env = clearEnv(raw); const data = env.DESK_HOME ?? join(ROOT, 'data');
  const file = env.DESK_DB ?? join(data, 'desk.sqlite'), configFile = env.DESK_CONFIG ?? join(env.DESK_HOME ?? ROOT, 'config.json');
  if (!existsSync(configFile) || !existsSync(dirname(file))) throw new DeskError('no_desk', 'the data of the desk was not found', 'set DESK_HOME (the folder of desk.sqlite) and DESK_CONFIG (config.json) and try again');
  const desk = read(configFile), example = read(join(ROOT, 'config.example.json'));
  // What the engine needs to read and type into a pane is set once, in the blocks of the desk that own it.
  const part = (block, key) => desk[block]?.[key] ?? example[block]?.[key];
  const config = { ...example.handover, ...desk.handover, inputLine: part('prompt', 'inputLine'), inputFrame: part('chat', 'inputFrame'), lockDir: part('chat', 'lockDir') };
  // 2027-01-01 (T-0425): the folders of the desk (config, Claude connector, Modules page), and its tab: on or off on the page beats the file.
  const home = env.HOME ?? homedir(), site = claudeSite({ desk, data, home, root: ROOT, env }); config.runsDir = runsDirOf({ desk, example, data, home });
  const box = realBox({ home, config, exec, claudeDir: site.claudeDir }), slotsDir = site.accountsDir, tab = (pageOf(data, 'handover').on ?? config.enabled === true) ? `http://${desk.host ?? '127.0.0.1'}:${desk.port ?? 4780}/` : null;
  // A folder that cannot be read is no reason to break: the checks then say that there is no account, and a real run does not begin.
  // Δ 2026-12-29 (T-0334): a bad list of names (accounts.only) stops a new run only: one that is open must be able to end.
  let only = null, badList = null; try { only = onlyOf(desk); } catch (e) { badList = e; }
  // 2027-01-01 (T-0431): the engine files a renewal that has ended and never starts or ends one: no starter. On or off is the word of the Modules page too.
  // A bad value = the words of a renewal that is off.
  let renew = null; try { renew = renewOf(renewConfig(desk, pageOf(data, 'claude').values)); } catch { /* the start of the desk says it */ }
  let accounts = null; if (existsSync(slotsDir)) try { accounts = openAccounts({ slotsDir, only, renew, held: openHolds({ runsDir: box.runsDir }).heldBy, liveFile: site.credentialsFile, profileUrl: 'https://api.anthropic.com/api/oauth/profile' }); } catch { /* said by the checks */ }
  const { scan } = openRestarter({ exec, projectsDir: site.projectsDir, sessionsDir: site.sessionsDir });
  const flowFile = desk.chainFlowFile ?? desk.paths?.chainFlowFile ?? join(box.claudeDir, 'hooks', 'chain-flow');
  const sha = async () => (await exec('git', ['-C', ROOT, 'rev-parse', 'HEAD'])).stdout.trim() || null; // asked by a run only
  const setFlow = (word) => openDeskChainFlow({ config: desk, home, dataDir: data, inboxDir: desk.flow?.inboxDir ?? join(data, 'inbox') }).set(word, 'handover'); // the same file, log and outbox as the switch of the desk
  const engine = openHandover({ file, config, box, accounts, scan, env, sha, onLine, setFlow, flowWord: () => { const w = readFlowWord(flowFile); return w.found ? w.flow : null; },
    page: tab && `${tab} (tab Handover)` }); // no tab, no address on the card
  const owners = Array.isArray(desk.owners) ? desk.owners : [], triesFile = join(data, 'handover-tries.log'); // one count of wrong passcodes for the page and the shell
  return Object.assign(engine, { ...(badList ? { begin: () => { throw badList; } } : {}), real: config.send === true && config.park === true, owners, triesFile, tab, runsDir: box.runsDir,
    door: openDoor({ passcodes: openPasscodes(join(data, 'passcodes.json')), owners, file: triesFile }),
    held: engine.held ?? openHolds({ runsDir: box.runsDir }).heldBy });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const id = process.argv[2]; if (!RUN_ID.test(id ?? '')) { console.error('usage: handover-run.mjs <run-id>'); process.exit(2); }
  const engine = await openFromEnv({ onLine: (l) => console.log(l) }); const end = Date.now() + 1.5 * engine.staleMs;
  // Started again after a crash: the beat of the dead engine must get stale first. A live one keeps the run.
  for (;;) try { await engine.run(id); break; } catch (e) { if (e.code !== 'run_taken') throw e; if (Date.now() > end) { console.log(e.message); break; } await new Promise((r) => setTimeout(r, engine.staleMs / 12)); }
  engine.end();
}

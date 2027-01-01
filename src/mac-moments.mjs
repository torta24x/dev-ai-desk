#!/usr/bin/env node
// T-0429 (My time): the times of your own messages on another machine, sent to the desk's inbox over ssh.
//   node src/mac-moments.mjs --host <ssh host> --inbox <folder there> [--machine <name>] [--projects <dir>[,<dir>]] [--every 60] [--once] [--print] [--relay-starts a,b]
// What goes out: a time, a hash of the line id, a hash of the session id, the repo name and the ticket number of each message of the last
// 48 hours. Never a text, a title or a path. Nothing is written on this machine. --print shows it and sends nothing.
import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { homedir, hostname } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { pushCommand, sleep, sshRunner } from './mac-reporter.mjs';
import { repoName, repoOfCwd } from './repos.mjs';
import { DEFAULTS, HOUR, MACHINE_RE, MIN, MOMENTS_FILE_MAX, MOMENTS_MAX, OTHER_KEEP_H, REPO_SENT_RE } from './time-contract.mjs';
import { listTranscripts, readStep } from './time-read.mjs';

const KEEP_MS = OTHER_KEEP_H * HOUR, STEP = 8 << 20, KILL_MS = 60_000; // at most 8 MB a second
const h16 = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16);

// Cursors and moments live in memory: a new start reads the changed files of the last 48 hours again, the desk takes each moment once.
export function openMoments({ projects, machine, relayStarts = DEFAULTS.relayStarts, home = homedir(), now = Date.now, wait = sleep, stepBytes = STEP }) {
  const places = new Map(), kept = new Map();
  const repoOf = (cwd) => { if (!cwd || cwd === home) return null; const name = repoOfCwd(cwd) ?? repoName(cwd); return name && REPO_SENT_RE.test(name) ? name : null; }; // the home folder is named after its user: no repo
  async function look(endAt = Infinity) { // stops early at endAt; the rest waits for the next look
    const from = now() - KEEP_MS, list = (await listTranscripts(projects)).filter((f) => f.mtimeMs >= from).sort((a, b) => b.mtimeMs - a.mtimeMs);
    for (const f of list) for (;;) {
      const p = places.get(f.file) ?? { pos: 0, skip: 0 }; if (p.size === f.size && p.ino === f.ino) break;
      const t = Date.now(); let got; try { got = await readStep({ file: f.file, cursor: p, budget: stepBytes, relayStarts }); } catch { break; }
      for (const l of got.lines) if (!l.relayStart && l.at >= from && l.at <= now() + MIN) {
        const id = h16(l.uuid ?? `${l.sessionId}\0${l.at}`); if (!kept.has(id)) kept.set(id, { id, at: l.at, kind: 'message', session: l.sessionId ? h16(l.sessionId) : null, repo: repoOf(l.cwd), ticket: l.ticket });
      }
      places.set(f.file, { ...got.cursor, size: got.left ? null : f.size }); if (Date.now() >= endAt) return; if (!got.left) break;
      await wait(Math.max(0, 1000 * got.bytes / STEP - (Date.now() - t)));
    }
  }
  function payload() {
    for (const [id, m] of kept) if (m.at < now() - KEEP_MS) kept.delete(id);
    let moments = [...kept.values()].sort((a, b) => a.at - b.at).slice(-MOMENTS_MAX), json; // too much: the oldest go
    while ((json = JSON.stringify({ machine, at: now(), moments })).length > MOMENTS_FILE_MAX) moments = moments.slice(Math.ceil(moments.length / 10));
    return json;
  }
  return { look, payload };
}

async function main(argv) {
  const use = 'usage: mac-moments.mjs --host <ssh host> --inbox <folder there> [--machine <name>] [--projects <dir>[,<dir>]] [--every 60] [--once] [--print] [--relay-starts a,b]';
  const str = { type: 'string' }, yes = { type: 'boolean' }; let o;
  try { o = parseArgs({ args: argv, options: { host: str, inbox: str, machine: str, projects: str, every: str, 'relay-starts': str, once: yes, print: yes } }).values; } catch { console.error(use); return 2; }
  const machine = o.machine ?? (hostname().split('.')[0].toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 20) || 'laptop'), every = Math.max(20, Number(o.every ?? 60) || 60) * 1000, list = (s) => s.split(',').filter(Boolean);
  if (!MACHINE_RE.test(machine) || (!o.print && !(o.host && o.inbox))) { console.error(use); return 2; }
  const m = openMoments({ machine, projects: list(o.projects ?? '~/.claude/projects').map((d) => d.replace(/^~(?=\/|$)/, homedir())), ...(o['relay-starts'] === undefined ? {} : { relayStarts: list(o['relay-starts']) }) });
  if (o.print) { await m.look(); process.stdout.write(`${m.payload()}\n`); return 0; }
  const ssh = sshRunner(o.host); let was;
  for (;;) {
    const t = Date.now(); let word = 'sent';
    try { await m.look(o.once ? Infinity : t + every / 2); const r = await ssh(pushCommand(o.inbox, machine, { ext: 'moments' }), { input: m.payload(), signal: AbortSignal.timeout(KILL_MS) }); if (r.err) word = 'not sent: ssh failed'; } catch { word = 'not sent: reading failed'; }
    if (word !== was) console.error(`my time: ${word}`); was = word; // fixed words: no host, path or text
    if (o.once) return word === 'sent' ? 0 : 1;
    await sleep(Math.max(1000, every - (Date.now() - t)));
  }
}
const mine = () => { try { return import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href; } catch { return false; } };
if (mine()) process.exitCode = await main(process.argv.slice(2));

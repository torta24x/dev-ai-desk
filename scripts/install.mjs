#!/usr/bin/env node
// The installer (T-0425): looks at this machine, writes a small config.json once, makes the data folder, and says what is next.
//   node scripts/install.mjs [--port <n>] [--owner <name>] [--home <folder>]
// Each line starts with one word: OK, MISSING (optional), SKIP (there already), STOP (fix this, run it again) or NEXT. Exit 0 = ready, 1 = a STOP line.
// It may run twice. It never asks for more rights, never installs a program, never changes a file that is there, and never starts the desk.
// It reads no Claude folder and no repo. It writes only in the home of the desk: --home, else DESK_HOME, else this folder. It talks to nobody but 127.0.0.1.
// The imports and the words of this file are for an old Node too: a person with one must see the STOP line, not a syntax error.
import { execFile } from 'node:child_process';
import { accessSync, constants, existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { get } from 'node:http';
import { createServer } from 'node:net';
import { homedir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(import.meta.url), '..', '..');
const PORT = 4780, TRIES = 50;
const isPort = (v) => Number.isInteger(v) && v >= 1 && v <= 65535;
const isName = (v) => /^[A-Za-z][A-Za-z0-9._-]{0,39}$/.test(v) && !['manager', 'auto'].includes(v); // those two are agents of the desk, not a person
const there = (file) => { try { lstatSync(file); return true; } catch { return false; } }; // a link that leads to nothing is there too
const quoted = (v) => (/^[A-Za-z0-9_./-]+$/.test(v) ? v : `'${v.replace(/'/g, "'\\''")}'`);

// The desk keeps its board in node:sqlite, which is there without a flag from 22.13 and from 23.4.
export function nodeLine(version) {
  const [major, minor] = version.split('.').map(Number); const good = major > 23 || (major === 23 && minor >= 4) || (major === 22 && minor >= 13);
  return good ? `OK node v${version}` : `STOP node v${version} is too old: install Node 22.13 or higher from https://nodejs.org`;
}

// The same places as src/server.mjs: with a home of its own the data lies in that folder itself, else in data/ beside the code.
export function places({ root = ROOT, home = null, env = process.env } = {}) {
  const given = home || env.DESK_HOME || null; const dir = given ? resolve(given === '~' || given.startsWith('~/') ? join(env.HOME || homedir(), given.slice(1)) : given) : root;
  return { home: dir, config: join(dir, 'config.json'), data: given ? dir : join(dir, 'data'), own: Boolean(given) };
}

// Only what the start reads without a default; everything else comes in on the Connectors page. Never a copy of the long sample file.
export function smallConfig({ title, port, owner, claude = false, platform = process.platform }) {
  const login = platform === 'darwin' ? ['script', '-q', '/dev/null', 'claude', 'auth', 'login'] : ['script', '-qfc', 'claude auth login', '/dev/null'];
  return { title, port, users: [owner, 'manager'], owners: [owner], agents: ['manager'], maxBuilding: 8, similarAt: 0.25, models: {}, ...(claude ? { loginCommand: login } : {}) };
}

// filePort = the port in config.json. Another one reaches the start by DESK_PORT, because a config that is there is never changed.
export function nextLines({ own, home, port, filePort, owner, runs = false, always = false }) {
  const at = own ? `DESK_HOME=${quoted(home)} ` : '', by = port !== filePort || always ? `DESK_PORT=${port} ` : '';
  return [...(runs ? [] : [`NEXT ${by}${at}npm start`]), `NEXT ${at}node src/passcode.mjs ${quoted(owner)}`, `NEXT open http://127.0.0.1:${port}/settings/connectors`];
}

function readArgs(argv) {
  const out = {}, names = ['--port', '--owner', '--home'], usage = 'use: node scripts/install.mjs [--port <number>] [--owner <name>] [--home <folder>]';
  for (let i = 0; i < argv.length; i++) {
    const cut = argv[i].startsWith('--') ? argv[i].indexOf('=') : -1, name = cut > 0 ? argv[i].slice(0, cut) : argv[i];
    if (!names.includes(name)) return { stop: `STOP ${name} is not known here: ${usage}` };
    const value = cut > 0 ? argv[i].slice(cut + 1) : argv[++i]; if (!value) return { stop: `STOP ${name} needs a value: ${usage}` };
    out[name.slice(2)] = value;
  }
  if (out.port !== undefined && !(/^\d{1,5}$/.test(out.port) && isPort(Number(out.port)))) return { stop: 'STOP --port wants a number from 1 to 65535' };
  if (out.owner !== undefined && !isName(out.owner)) return { stop: 'STOP --owner wants a name of letters, digits, dot, dash and _ that starts with a letter, and not manager or auto' };
  return out;
}

const onPath = (tool, env) => { for (const dir of (env.PATH || '').split(delimiter)) { if (!dir) continue; const file = join(dir, tool); try { accessSync(file, constants.X_OK); if (statSync(file).isFile()) return file; } catch { /* not in this one */ } } return null; };
// The first line that a tool says about itself; null = it is not there or it does not run. ssh answers on the second stream.
const versionOf = (tool, flag, env) => new Promise((done) => {
  const file = onPath(tool, env); if (!file) return done(null);
  const child = execFile(file, [flag], { timeout: 10_000, env: { ...env, GH_NO_UPDATE_NOTIFIER: '1' } }, (e, out, err) => done(e ? null : (`${out}\n${err}`.trim().split('\n')[0] || 'found').slice(0, 80)));
  if (child.stdin) child.stdin.end();
});
const OPTIONAL = [['gh', '--version', 'no pull requests and no CI'], ['tmux', '-V', 'no prompts to agents'], ['claude', null, 'no Accounts page'], ['ssh', '-V', 'no Server connector']];

// -> null when the port can be taken, else the code of the refusal.
const taken = (port) => new Promise((done) => { const s = createServer(); s.once('error', (e) => done(e.code || 'error')); s.listen(port, '127.0.0.1', () => s.close(() => done(null))); });
async function nextFree(port) { for (let p = port + 1; p <= Math.min(port + TRIES, 65535); p++) if (!(await taken(p))) return p; return null; }
// Is it a desk that answers there? Its first page, or the way to its sign-in page.
const deskAt = (port) => new Promise((done) => {
  const req = get({ host: '127.0.0.1', port, path: '/', timeout: 3000 }, (res) => {
    if (res.statusCode === 302) { res.resume(); return done(/^\/login\b/.test(res.headers.location || '')); }
    let text = ''; res.setEncoding('utf8'); res.on('data', (c) => { if (text.length < 20_000) text += c; }); res.on('end', () => done(res.statusCode === 200 && /<h1 id="title">/.test(text))); res.on('error', () => done(false));
  });
  req.on('timeout', () => req.destroy()); req.on('error', () => done(false)); req.on('close', () => done(false));
});

// -> the exit code. Nothing is written before the first three checks are good.
export async function install({ argv = [], env = process.env, root = ROOT, version = process.versions.node, platform = process.platform, say = console.log } = {}) {
  const args = readArgs(argv); if (args.stop) { say(args.stop); return 1; }
  let stopped = false; const line = (text) => { if (text.startsWith('STOP ')) stopped = true; say(text); };

  if (platform === 'win32') line('STOP this is not tried on Windows: install WSL with Ubuntu and run this inside it');
  line(nodeLine(version));
  const git = await versionOf('git', '--version', env); line(git ? `OK ${git}` : 'STOP git is missing: install git, see https://git-scm.com/downloads');
  let mine = false; try { mine = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).name === 'dev-ai-desk' && existsSync(join(root, 'src', 'server.mjs')); } catch { /* not the folder */ }
  line(mine ? `OK folder ${root}` : 'STOP run this inside the dev-ai-desk folder');
  const at = places({ root, home: args.home, env });
  if (env.DESK_CONFIG && resolve(env.DESK_CONFIG) !== at.config) line('STOP DESK_CONFIG names the config of another desk: run "unset DESK_CONFIG", then run this again');
  if (stopped) return 1;

  const trial = join(at.home, `.install-${process.pid}.tmp`);
  try { mkdirSync(at.home, { recursive: true, mode: 0o700 }); writeFileSync(trial, '', { flag: 'wx' }); rmSync(trial); line(`OK can write ${at.home}`); }
  catch { line(`STOP cannot write to ${at.home}: choose another folder with --home`); return 1; }

  const had = there(at.config); let old = null;
  if (had) {
    let text; try { text = readFileSync(at.config, 'utf8'); } catch (e) { line(`STOP ${at.config} is there but cannot be read (${e.code || 'error'})`); return 1; }
    try { old = JSON.parse(text); } catch { /* said below */ }
    if (!old || typeof old !== 'object' || Array.isArray(old)) { line(`STOP ${at.config} is not valid JSON: repair it, or move it to another place, then run this again`); return 1; }
  }
  const filePort = had ? (isPort(old.port) ? old.port : PORT) : null, asked = args.port || env.DESK_PORT;
  const port = isPort(Number(asked)) ? Number(asked) : filePort || PORT;
  const why = await taken(port), runs = Boolean(why && had && await deskAt(port));
  if (runs) line(`OK a desk runs on port ${port} already`);
  else if (why) { const free = await nextFree(Math.max(port, 1023)); line(`STOP port ${port} ${why === 'EADDRINUSE' ? 'is in use' : `cannot be used (${why})`}: run again with --port ${free || PORT}`); return 1; }
  else line(`OK port ${port} is free`);

  try { mkdirSync(at.data, { recursive: true, mode: 0o700 }); const open = statSync(at.data).mode & 0o077; line(`OK data folder ${at.data}${open ? ` (others on this machine can look into it; to close it: chmod 700 ${quoted(at.data)})` : ''}`); }
  catch (e) { line(`STOP cannot make the data folder ${at.data} (${e.code || 'error'})`); return 1; }
  // 2027-01-01 (T-0425): a new desk says so in modules.json: it connects nothing before a person presses Connect. This comes before config.json,
  // so an install that breaks off here is still a new one at the next run. A desk with a config or with tickets is no new one: nothing is written.
  const fresh = !had && !there(join(at.data, 'desk.sqlite'));
  if (fresh) {
    const file = join(at.data, 'modules.json');
    try { if (there(file)) JSON.parse(readFileSync(file, 'utf8')); else writeFileSync(file, `${JSON.stringify({ version: 1, fresh: true, modules: {} })}\n`, { flag: 'wx', mode: 0o600 }); }
    catch (e) { line(`STOP ${file} cannot be used (${e.code || 'not valid JSON'}): move it to another place, then run this again`); return 1; }
  }

  // not at the top of this file: an old Node cannot read that one, and its person must see the STOP line above
  const { PRODUCT } = await import('../src/connectors-contract.mjs'), claude = Boolean(onPath('claude', env)); let owner = args.owner || 'owner';
  if (had) { line(`SKIP ${at.config} is there, not changed`); if (Array.isArray(old.owners) && typeof old.owners[0] === 'string') owner = old.owners[0]; }
  else {
    // 'wx': when somebody made the file in the meantime, theirs stays.
    try { writeFileSync(at.config, `${JSON.stringify(smallConfig({ title: PRODUCT, port, owner, claude, platform }), null, 2)}\n`, { flag: 'wx', mode: 0o600 }); line(`OK wrote ${at.config}${fresh ? ' (a new desk: nothing is connected until you press Connect)' : ''}`); }
    catch (e) { line(`STOP cannot write ${at.config} (${e.code || 'error'})`); return 1; }
  }

  for (const [tool, flag, lack] of OPTIONAL) {
    const found = flag ? await versionOf(tool, flag, env) : claude ? 'found' : null;
    line(found ? `OK ${found.startsWith(tool) ? found : `${tool} ${found}`}` : `MISSING ${tool} (optional): without it the desk has ${lack}`);
  }
  for (const l of nextLines({ own: at.own, home: at.home, port, filePort: had ? filePort : port, owner, runs, always: Boolean(env.DESK_PORT) })) line(l);
  return 0;
}

const started = () => { try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } };
if (started()) install({ argv: process.argv.slice(2) }).then((code) => { process.exitCode = code; });

// INS-T2 [sev:high] Dev Desk T-0425: scripts/install.mjs looks at the machine, writes a small config once, and says what is next.
// Owner words (2027-01-01, verbatim): "it will install and set up the complete DevDesk for them and whatever are the blockers or requirement to connections, right, that can be done"
// Owner words (2027-01-01, verbatim): "the dev desk is, in my opinion, very hardly connect, like in hard way connected to our Q server, our Mac, our login IDs"
// INS-T2 s1 an old Node, no git: STOP and nothing is written. s2 a port in use: STOP with the next free one. s3 no write rights: STOP.
// INS-T2 s4 a fresh folder: the small config, the lines, the NEXT lines. s5 twice: SKIP, and the bytes of the config stay. s6 optional tools are only named.
// INS-T2 s7 another port beside a config that is there; a DESK_CONFIG of another desk. s8 wrong arguments.
// INS-T2 s9 the small config starts a real desk that takes a ticket; the installer then knows that it runs. s10 the source: no more rights, nothing leaves the machine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..'), SCRIPT = join(ROOT, 'scripts', 'install.mjs');
const M = await import('../scripts/install.mjs').catch((e) => ({ missing: e.message }));
const here = () => assert.equal(M.missing, undefined, 'scripts/install.mjs exists and loads');
const listen = (port = 0) => new Promise((ok, no) => { const s = createServer().once('error', no).listen(port, '127.0.0.1', () => ok(s)); });
const freePort = async () => { const s = await listen(); const { port } = s.address(); await new Promise((r) => s.close(r)); return port; };
// A made-up machine: its own HOME, its own folder for the desk, and a PATH with only the tools that the test names.
function machine({ tools = ['git'] } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'ins-t2-')), bin = join(dir, 'bin'), home = join(dir, 'home'), desk = join(dir, 'my desk'); for (const d of [bin, home]) mkdirSync(d);
  const says = { git: 'git version 2.43.0', gh: 'gh version 2.63.0 (2024-11-27)', tmux: 'tmux 3.4', claude: '2.0.1 (Claude Code)', ssh: 'OpenSSH_9.6p1' };
  for (const t of tools) { const f = join(bin, t); writeFileSync(f, `#!/bin/sh\necho "$0 $*" >> "${dir}/calls"\necho "${says[t]}"${t === 'ssh' ? ' >&2' : ''}\n`); chmodSync(f, 0o755); }
  return { dir, desk, home, file: join(desk, 'config.json'), env: { PATH: bin, HOME: home, TMPDIR: dir } };
}
const run = (m, args, env = {}) => new Promise((done) => execFile(process.execPath, [SCRIPT, '--home', m.desk, ...args], { env: { ...m.env, ...env }, cwd: m.dir, timeout: 60_000 }, (e, out, err) => done({ code: e ? e.code ?? 'killed' : 0, out, err, lines: out.trim().split('\n') })));
const line = (r, re) => r.lines.find((l) => re.test(l)) ?? assert.fail(`no line ${re} in:\n${r.out}${r.err}`);

test('INS-T2 s1 an old Node or no git: STOP, and nothing is written', async () => {
  here(); for (const v of ['20.11.0', '18.0.0', '22.12.0', '23.3.0']) { const l = M.nodeLine(v); assert.match(l, /^STOP node v/); assert.ok(l.includes(v)); assert.match(l, /22\.13 or higher from https:\/\/nodejs\.org/); }
  for (const v of ['22.13.0', '22.23.2', '23.4.0', '24.1.0']) assert.equal(M.nodeLine(v), `OK node v${v}`);
  const m = machine({ tools: [] }), r = await run(m, ['--port', String(await freePort())]); assert.equal(r.code, 1); line(r, /^STOP git is missing: /); assert.equal(existsSync(m.desk), false); assert.ok(!r.out.includes('NEXT'));
  const said = []; const code = await M.install({ argv: ['--home', m.desk], env: m.env, version: '20.1.0', say: (l) => said.push(l) }); assert.equal(code, 1); assert.match(said.join('\n'), /^STOP node v20\.1\.0/m); assert.equal(existsSync(m.desk), false);
});

test('INS-T2 s2 a port in use: STOP, and the line names the next free one', async (t) => {
  here(); const busy = await listen(); t.after(() => busy.close()); const { port } = busy.address(); const m = machine(), r = await run(m, ['--port', String(port)]);
  assert.equal(r.code, 1); const l = line(r, /^STOP port/), next = Number(/--port (\d+)/.exec(l)?.[1]); assert.ok(l.startsWith(`STOP port ${port} is in use: run again with `), l); assert.ok(next > port && next <= port + 50);
  assert.ok(!existsSync(m.file), 'no config with a port that does not work'); assert.ok(!r.out.includes('NEXT'));
  const again = await run(m, ['--port', String(next)]); assert.equal(again.code, 0, again.out); assert.equal(JSON.parse(readFileSync(m.file, 'utf8')).port, next);
});

test('INS-T2 s3 no write rights: STOP, and the line says how to go on', { skip: process.getuid?.() === 0 && 'root may write everywhere' }, async () => {
  here(); const m = machine(), shut = join(m.dir, 'shut'); mkdirSync(shut); chmodSync(shut, 0o500);
  for (const desk of [shut, join(shut, 'inside')]) { const r = await run({ ...m, desk }, ['--port', String(await freePort())]); assert.equal(r.code, 1); assert.equal(line(r, /^STOP cannot/), `STOP cannot write to ${desk}: choose another folder with --home`); assert.equal(r.lines.at(-1), line(r, /^STOP/), 'it ends there'); }
  chmodSync(shut, 0o700); assert.deepEqual(readdirSync(shut), []);
});

test('INS-T2 s4 a fresh folder: one small config, a closed data folder, and what comes next', async () => {
  here(); const m = machine(), port = await freePort(), r = await run(m, ['--port', String(port)]); assert.equal(r.code, 0, r.out + r.err);
  for (const l of r.lines) assert.match(l, /^(?:OK|MISSING|SKIP|STOP|NEXT) /, 'each line starts with one word');
  assert.deepEqual(JSON.parse(readFileSync(m.file, 'utf8')), { title: 'Dev Desk', port, users: ['owner', 'manager'], owners: ['owner'], agents: ['manager'], maxBuilding: 8, similarAt: 0.25, models: {} });
  assert.deepEqual(readdirSync(m.desk).sort(), ['config.json', 'modules.json'], 'no try file is left'); assert.deepEqual(readdirSync(m.home), [], 'nothing in the home folder of the person'); assert.equal(statSync(m.desk).mode & 0o777, 0o700);
  line(r, /^OK wrote .*config\.json/); line(r, new RegExp(`^OK port ${port} is free`)); line(r, /^OK git version 2\.43\.0/);
  const next = r.lines.filter((l) => l.startsWith('NEXT ')); assert.deepEqual(next, [`NEXT DESK_HOME='${m.desk}' npm start`, `NEXT DESK_HOME='${m.desk}' node src/passcode.mjs owner`, `NEXT open http://127.0.0.1:${port}/settings/connectors`]);
  const named = machine(); await run(named, ['--owner', 'someone', '--port', String(port)]); const c = JSON.parse(readFileSync(named.file, 'utf8')); assert.deepEqual([c.users, c.owners], [['someone', 'manager'], ['someone']]);
});

test('INS-T2 s4 without --home the desk lives beside the code, and the NEXT lines are the plain ones', () => {
  here(); assert.deepEqual(M.places({ root: '/srv/dev-ai-desk', env: {} }), { home: '/srv/dev-ai-desk', config: '/srv/dev-ai-desk/config.json', data: '/srv/dev-ai-desk/data', own: false });
  assert.deepEqual(M.nextLines({ own: false, home: '/srv/dev-ai-desk', port: 4780, filePort: 4780, owner: 'owner' }), ['NEXT npm start', 'NEXT node src/passcode.mjs owner', 'NEXT open http://127.0.0.1:4780/settings/connectors']);
});

test('INS-T2 s5 twice: the same lines but SKIP; a config that is there keeps its bytes', async () => {
  here(); const m = machine(), port = await freePort(), args = ['--port', String(port)]; const one = await run(m, args), was = readFileSync(m.file), at = statSync(m.file).mtimeMs; const two = await run(m, args);
  assert.equal(two.code, 0); assert.ok(readFileSync(m.file).equals(was)); assert.equal(statSync(m.file).mtimeMs, at); assert.equal(line(two, /^SKIP/), `SKIP ${m.file} is there, not changed`);
  assert.deepEqual(two.lines.filter((l) => !/config\.json/.test(l)), one.lines.filter((l) => !/config\.json/.test(l)));
  const odd = machine(), text = `{"port":${port},"users":["someone"],"owners":["someone"],  "x":1}`; mkdirSync(odd.desk); writeFileSync(odd.file, text); const r = await run(odd, ['--owner', 'other']); assert.equal(r.code, 0, r.out); assert.equal(readFileSync(odd.file, 'utf8'), text);
  line(r, new RegExp(`^OK port ${port}`)); assert.match(r.out, /passcode\.mjs someone/, 'the owner of the config that is there, not the one of the argument');
  const broken = machine(); mkdirSync(broken.desk); writeFileSync(broken.file, '{ "port": '); const b = await run(broken, ['--port', String(port)]); assert.equal(b.code, 1); line(b, /^STOP .*config\.json .*not valid JSON/); assert.equal(readFileSync(broken.file, 'utf8'), '{ "port": ');
  const link = machine(); mkdirSync(link.desk); symlinkSync(join(link.dir, 'nowhere.json'), link.file); const l = await run(link, ['--port', String(port)]); assert.equal(l.code, 1, 'a link to nothing is not written through'); assert.ok(!existsSync(join(link.dir, 'nowhere.json')));
});

test('INS-T2 s6 gh, tmux, claude and ssh are optional: named, with what the desk then lacks', async () => {
  here(); const port = String(await freePort()); const none = await run(machine(), ['--port', port]); assert.equal(none.code, 0);
  for (const [tool, lack] of [['gh', /no pull requests/], ['tmux', /no prompts to agents/], ['claude', /no Accounts page/], ['ssh', /no Server connector/]]) assert.match(line(none, new RegExp(`^MISSING ${tool} \\(optional\\)`)), lack);
  const m = machine({ tools: ['git', 'gh', 'tmux', 'claude', 'ssh'] }), all = await run(m, ['--port', port]); assert.ok(!all.out.includes('MISSING'), all.out); for (const re of [/^OK gh version 2\.63/, /^OK tmux 3\.4/, /^OK claude/, /^OK ssh OpenSSH_9/]) line(all, re);
  const calls = readFileSync(join(m.dir, 'calls'), 'utf8'); assert.doesNotMatch(calls, /claude/, 'claude is looked for, never run: it is the program of the person'); assert.match(calls, /tmux -V/); assert.match(calls, /ssh -V/);
  const c = JSON.parse(readFileSync(m.file, 'utf8')); assert.ok(Array.isArray(c.loginCommand) && c.loginCommand.join(' ').includes('claude')); assert.equal(M.smallConfig({ port: 1, owner: 'owner', claude: true, platform: 'darwin' }).loginCommand.join(' '), 'script -q /dev/null claude auth login');
  const example = JSON.parse(readFileSync(join(ROOT, 'config.example.json'), 'utf8')); assert.deepEqual(M.smallConfig({ port: 1, owner: 'owner', claude: true, platform: 'linux' }).loginCommand, example.loginCommand);
});

test('INS-T2 s7 another port beside a config that is there, and a DESK_CONFIG of another desk', async (t) => {
  here(); const busy = await listen(); t.after(() => busy.close()); const taken = busy.address().port, m = machine(), text = JSON.stringify({ port: taken, users: ['owner'], owners: ['owner'] }); mkdirSync(m.desk); writeFileSync(m.file, text);
  const r = await run(m, []); assert.equal(r.code, 1); const next = /--port (\d+)/.exec(line(r, /^STOP port/))[1];
  const again = await run(m, ['--port', next]); assert.equal(again.code, 0, again.out); assert.equal(readFileSync(m.file, 'utf8'), text, 'not changed'); line(again, new RegExp(`^NEXT DESK_PORT=${next} DESK_HOME='.*' npm start$`)); line(again, new RegExp(`:${next}/settings/connectors$`));
  const other = machine(), x = await run(other, ['--port', next], { DESK_CONFIG: join(other.dir, 'other.json') }); assert.equal(x.code, 1); line(x, /^STOP DESK_CONFIG .*unset DESK_CONFIG/); assert.ok(!existsSync(other.desk));
});

test('INS-T2 s8 wrong arguments: one STOP line, nothing written', async () => {
  here(); for (const args of [['--port', 'abc'], ['--port', '0'], ['--port', '70000'], ['--port'], ['--owner', '../x'], ['--owner', 'manager'], ['--owner', 'auto'], ['--nope'], ['extra']]) { const m = machine(), r = await run(m, args); assert.equal(r.code, 1, args.join(' ')); assert.equal(r.lines.length, 1); assert.match(r.lines[0], /^STOP /); assert.ok(!existsSync(m.desk)); }
});

test('INS-T2 s9 a real desk starts on exactly this config and takes a ticket', async (t) => {
  here(); const m = machine(), port = await freePort(); assert.equal((await run(m, ['--port', String(port)])).code, 0);
  const env = { ...m.env, PATH: `${m.env.PATH}:/usr/bin:/bin`, DESK_HOME: m.desk, DESK_CONFIG: m.file, DESK_PORT: String(port), DESK_KEY_DIR: join(m.dir, 'keys') };
  const child = spawn(process.execPath, ['--no-warnings', join(ROOT, 'src', 'server.mjs')], { env, cwd: m.dir }); const gone = new Promise((r) => child.on('exit', r)); t.after(async () => { child.kill(); await gone; });
  let out = ''; const up = await new Promise((done) => { const timer = setTimeout(() => done(false), 30_000); for (const s of [child.stdout, child.stderr]) s.on('data', (c) => { out += c; if (out.includes(`Dev Desk on http://127.0.0.1:${port}`)) { clearTimeout(timer); done(true); } }); child.on('exit', () => { clearTimeout(timer); done(false); }); });
  assert.ok(up, out); const at = `http://127.0.0.1:${port}`, headers = { 'x-desk-user': 'owner', 'content-type': 'application/json' };
  assert.equal((await fetch(`${at}/`)).status, 200, 'step A5 of the prompt'); const board = await (await fetch(`${at}/api/board`, { headers })).json(); assert.deepEqual(board.tickets, []);
  const made = await fetch(`${at}/api/tickets`, { method: 'POST', headers, body: JSON.stringify({ ownerWords: 'Make the button blue', name: 'Blue button' }) }); assert.equal(made.status, 201, await made.clone().text()); const { key } = await made.json();
  assert.equal((await fetch(`${at}/api/similar?q=blue%20button`, { headers })).status, 200, 'similarAt has a value'); const moves = await fetch(`${at}/api/tickets/${key}/moves`, { headers }); assert.equal(moves.status, 200);
  const again = await run(m, []); assert.equal(again.code, 0, again.out); line(again, new RegExp(`^OK a desk runs on port ${port} already$`));
});

test('INS-T2 s10 the source: no more rights, no package manager, nothing leaves the machine', () => {
  const src = existsSync(SCRIPT) ? readFileSync(SCRIPT, 'utf8') : assert.fail('no installer'); assert.doesNotMatch(src, /sudo/i); assert.doesNotMatch(src, /\bfetch\(|node:https|node:dns|node:tls|shell: true|\bexec\(/);
  assert.doesNotMatch(src, /\b(?:apt|apt-get|brew|dnf|yum|npm) (?:install|i)\b/); assert.doesNotMatch(src, /config\.example/, 'the small config is no copy of the example');
  const names = [...src.matchAll(/host: '([^']+)'|https?:\/\/([a-z0-9.-]+)/gi)].map((x) => x[1] ?? x[2]); assert.deepEqual([...new Set(names)].sort(), ['127.0.0.1', 'git-scm.com', 'nodejs.org'], 'this machine, and two names in the words');
});

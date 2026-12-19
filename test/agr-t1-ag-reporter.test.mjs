// AGR-T1 [sev:critical] T-0143: the AG server reporter, one bundled Node file (dist/ag-reporter.mjs) that runs on Windows.
// Owner 12-19: "missing tally dahshbaord agents running on ag server , no need to ahev acess but still the data need to be visbale her".
// Seam: the bundled file run as a child process (node dist/ag-reporter.mjs ...), against a Windows-shaped Claude folder,
// pushing into a real createDeskServer public listener with openInbox.
// §1 --project sends only the Tally dashboard folder's agents; the Mac privacy rule: no whole prompt, no system, no flow word
// §2 Windows user paths are masked in titles and asks
// §3 the token comes from an env var or a file, never a command argument; --hash prints its sha256, never the token
// §4 a send lands in the desk inbox as ag-server.json; no output line ever holds the token
// §5 the bundle is fresh (rebuilt = committed) and imports nothing but node: modules (parse/snapshot reused, no 2nd parser)
// §7 plain http only to a real LAN IP (not a look-alike name); a redirect is a failure and the token never follows it
// §8 a link to the file (junction, symlink) still runs it
// §6 without --project it refuses to run, so no other work on that server leaves it; plain http only to a LAN address
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';
import { openInbox } from '../src/inbox-api.mjs';
import { openPasscodes } from '../src/auth.mjs';
import { bundle } from '../scripts/bundle-reporter.mjs';
import { inboxUrl } from '../src/ag-reporter.mjs';
import { createServer } from 'node:http';
import { symlinkSync } from 'node:fs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BUNDLE = join(ROOT, 'dist', 'ag-reporter.mjs');
const TOKEN = 'agr-test-token-' + 'z'.repeat(40);
const TALLY = 'D:\\Tally Dashboard - Test';
const line = (o) => JSON.stringify(o) + '\n';
const iso = (agoS) => new Date(Date.now() - agoS * 1000).toISOString();

// A Windows-shaped Claude folder: one live agent in the Tally folder, one in another folder that must never leave.
function winFolder() {
  const root = mkdtempSync(join(tmpdir(), 'agr-t1-'));
  const projects = join(root, 'projects');
  const lead = (dir, session, cwd, ask, title, model) => {
    mkdirSync(join(projects, dir), { recursive: true });
    writeFileSync(join(projects, dir, `${session}.jsonl`),
      line({ type: 'user', cwd, timestamp: iso(60), message: { role: 'user', content: ask } })
      + line({ type: 'assistant', cwd, timestamp: iso(5), message: { id: 'm-' + session, model, content: [{ type: 'text', text: 'Working' }], usage: { input_tokens: 1, output_tokens: 1 } } })
      + line({ type: 'ai-title', aiTitle: title }));
  };
  lead('D--Tally-Dashboard---Test', '44444444-aaaa-4bbb-8ccc-000000000004', TALLY,
    'Open C:\\Users\\Bob Smith\\Desktop\\ledger.xlsx and fix the sync\nsecond line never sent', 'Sync fix for c:/users/bob/notes', 'claude-opus-5-5');
  lead('C--Users-Bob-payroll', '55555555-aaaa-4bbb-8ccc-000000000005', 'C:\\Users\\Bob\\payroll', 'Payroll secret work', 'Payroll', 'claude-sonnet-5-5');
  return { root, projects };
}

function run(args, { env = {}, input = null } = {}) {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, ['--no-warnings', BUNDLE, ...args], { env: { PATH: process.env.PATH, ...env }, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '', err = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { err += d; });
    p.on('close', (code) => resolve({ code, out, err })); if (input) p.stdin.end(input); else p.stdin.end();
  });
}

test('AGR-T1 §1 --project sends only the Tally folder, with the Mac privacy rule', async () => {
  const f = winFolder();
  const r = await run(['--print', '--projects', f.projects, '--project', TALLY]);
  assert.equal(r.code, 0, r.err);
  const s = JSON.parse(r.out);
  assert.deepEqual(Object.keys(s).sort(), ['agents', 'at', 'machine']);
  assert.equal(s.machine, 'ag-server');
  assert.equal(s.agents.length, 1);
  const a = s.agents[0];
  assert.equal(a.project, 'Tally Dashboard - Test');
  assert.deepEqual(Object.keys(a).sort(), ['ask', 'id', 'kind', 'last', 'machine', 'model', 'parent', 'project', 'session', 'started', 'state', 'title']);
  assert.equal(a.state, 'active'); assert.equal(a.model, 'claude-opus-5-5');
  assert.doesNotMatch(r.out, /Payroll|payroll|second line/);
  // the folder name alone matches too, any case
  const byName = JSON.parse((await run(['--print', '--projects', f.projects, '--project', 'tally dashboard - test'])).out);
  assert.equal(byName.agents.length, 1);
});

test('AGR-T1 §2 Windows user paths are masked in titles and asks', async () => {
  const f = winFolder();
  const a = JSON.parse((await run(['--print', '--projects', f.projects, '--project', TALLY])).out).agents[0];
  assert.doesNotMatch(a.ask, /Bob/i); assert.match(a.ask, /^Open ~\\Desktop\\ledger\.xlsx and fix the sync$/);
  assert.doesNotMatch(a.title, /bob/i); assert.match(a.title, /~\/notes/);
});

test('AGR-T1 §3 the token never comes from a command argument; --hash prints only its sha256', async () => {
  const f = winFolder();
  const bad = await run(['--once', '--url', 'http://127.0.0.1:9', '--projects', f.projects, '--project', TALLY, '--token', TOKEN]);
  assert.notEqual(bad.code, 0); assert.doesNotMatch(bad.out + bad.err, new RegExp(TOKEN));
  assert.match(bad.err, /never a command argument.*AG_REPORTER_TOKEN/);
  const fromEnv = await run(['--hash'], { env: { AG_REPORTER_TOKEN: TOKEN } });
  assert.equal(fromEnv.out.trim(), createHash('sha256').update(TOKEN).digest('hex'));
  assert.doesNotMatch(fromEnv.out + fromEnv.err, new RegExp(TOKEN));
  const file = join(f.root, 'token.txt'); writeFileSync(file, TOKEN + '\r\n'); // Notepad adds a line end
  const fromFile = await run(['--hash', '--token-file', file]);
  assert.equal(fromFile.out.trim(), fromEnv.out.trim());
  const none = await run(['--hash']);
  assert.notEqual(none.code, 0);
});

test('AGR-T1 §4 a send lands in the desk inbox as ag-server.json; no output holds the token', async (t) => {
  const f = winFolder(); const dir = mkdtempSync(join(tmpdir(), 'agr-t1-inbox-'));
  const inbox = openInbox({ dir, hashes: { 'ag-server': createHash('sha256').update(TOKEN).digest('hex') } });
  const server = createDeskServer(openStore(':memory:', { users: ['owner'], owners: ['owner'], maxBuilding: 8, similarAt: 0.5, models: {} }),
    { publicMode: true, passcodes: openPasscodes(join(dir, 'passcodes.json')), inbox });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => new Promise((r) => server.close(r)));
  const url = `http://127.0.0.1:${server.address().port}`;
  const r = await run(['--once', '--url', url, '--projects', f.projects, '--project', TALLY], { env: { AG_REPORTER_TOKEN: TOKEN } });
  assert.equal(r.code, 0, r.err);
  assert.doesNotMatch(r.out + r.err, new RegExp(TOKEN));
  const got = JSON.parse(readFileSync(join(dir, 'ag-server.json'), 'utf8'));
  assert.deepEqual(got.agents.map((a) => a.project), ['Tally Dashboard - Test']);
  const wrong = await run(['--once', '--url', url, '--projects', f.projects, '--project', TALLY], { env: { AG_REPORTER_TOKEN: 'wrong-' + TOKEN } });
  assert.notEqual(wrong.code, 0); assert.match(wrong.err, /401/);
});

test('AGR-T1 §5 the committed bundle is fresh and imports only node: modules', async () => {
  assert.ok(existsSync(BUNDLE), 'run node scripts/bundle-reporter.mjs');
  const committed = readFileSync(BUNDLE, 'utf8');
  assert.equal(await bundle(), committed, 'dist/ag-reporter.mjs is stale: run node scripts/bundle-reporter.mjs');
  const imports = [...committed.matchAll(/^import .* from '([^']+)';$/gm)].map((m) => m[1]);
  assert.ok(imports.length > 0); assert.ok(imports.every((m) => m.startsWith('node:')), imports.join(', '));
  assert.doesNotMatch(committed, /from '\.\.?\//);
  assert.match(committed, /async function parse\(/); // the board's own parser, bundled once
  assert.equal(committed.match(/async function parse\(/g).length, 1);
});

test('AGR-T1 §6 without --project the reporter refuses to run', async () => {
  const f = winFolder();
  const r = await run(['--print', '--projects', f.projects]);
  assert.notEqual(r.code, 0); assert.match(r.err, /--project/);
  assert.equal(r.out, '');
  // plain http only to a LAN address: the token never crosses the internet in the clear
  const open = await run(['--once', '--url', 'http://desk.example.com', '--projects', f.projects, '--project', TALLY], { env: { AG_REPORTER_TOKEN: TOKEN } });
  assert.notEqual(open.code, 0); assert.match(open.err, /https/);
});

test('AGR-T1 §7 http only to a real LAN IP; a redirect fails and the token never follows it', async (t) => {
  assert.match(inboxUrl('http://192.168.1.50:4800', 'ag-server'), /^http:\/\/192\.168\.1\.50:4800\/api\/inbox\/ag-server$/);
  assert.match(inboxUrl('https://desk.example.com/', 'ag-server'), /^https:/);
  for (const u of ['http://10.evil.example.com', 'http://192.168.attacker.net', 'http://127.0.0.1.nip.io']) assert.throws(() => inboxUrl(u, 'ag-server'), /https/, u);
  let leaked = false;
  const other = createServer((req, res) => { if (req.headers.authorization) leaked = true; res.writeHead(204); res.end(); });
  await new Promise((r) => other.listen(0, '127.0.0.1', r)); t.after(() => new Promise((r) => other.close(r)));
  const hop = createServer((req, res) => { res.writeHead(307, { location: `http://localhost:${other.address().port}/api/inbox/ag-server` }); res.end(); });
  await new Promise((r) => hop.listen(0, '127.0.0.1', r)); t.after(() => new Promise((r) => hop.close(r)));
  const f = winFolder();
  const r = await run(['--once', '--url', `http://127.0.0.1:${hop.address().port}`, '--projects', f.projects, '--project', TALLY], { env: { AG_REPORTER_TOKEN: TOKEN } });
  assert.notEqual(r.code, 0); assert.equal(leaked, false);
});

test('AGR-T1 §8 a link to the file still runs it', async () => {
  const f = winFolder(); const link = join(f.root, 'linked-reporter.mjs'); symlinkSync(BUNDLE, link);
  const r = await new Promise((resolve) => { const p = spawn(process.execPath, ['--no-warnings', link, '--hash'], { env: { PATH: process.env.PATH, AG_REPORTER_TOKEN: TOKEN } });
    let out = ''; p.stdout.on('data', (d) => { out += d; }); p.on('close', (code) => resolve({ code, out })); });
  assert.equal(r.code, 0); assert.equal(r.out.trim(), createHash('sha256').update(TOKEN).digest('hex'));
});

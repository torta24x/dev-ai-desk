// ACS-T68 [sev:critical] Dev Desk T-0431 part B: scripts/accounts-renew-once.mjs, a person's first renewal, over a made-up home and the stand-in program.
// Owner words (2027-01-01, verbatim): signing the second account in again a few hours before every switch "will not be ideally a good idea. So I want a better fix for that."
// §1 look, keep, go, restore (refused after a renewal, done with the second word), settle; no secret is printed. §2 the program must be an absolute path, and it is named. §3 another desk with the same home: told, refused, and done with the second word. §4 kept folders: listed, removed by age.
import { guardEnv } from './helpers/no-real-home.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { tokenIn } from './helpers/accounts-two-box.mjs';
import { answers, configure, freePort, start } from './helpers/desk-two.mjs';
import { ANTHROPIC, FAKE, renewBox } from './helpers/renew-box.mjs';

const SCRIPT = new URL('../scripts/accounts-renew-once.mjs', import.meta.url).pathname;
async function box(t, more = {}) {
  const e = await renewBox(t), top = join(e.dir, 'person'), home = join(top, 'home'), desk = join(top, 'desk'), bin = join(top, 'bin'), claude = join(bin, 'made-up-claude'); for (const d of [join(home, '.claude'), desk, bin]) mkdirSync(d, { recursive: true });
  cpSync(e.slots, join(home, '.claude-accounts'), { recursive: true, preserveTimestamps: true }); cpSync(e.live, join(home, '.claude', '.credentials.json')); for (const c of ['tmux', 'git', 'docker', 'crontab', 'gh']) writeFileSync(join(bin, c), '#!/bin/sh\nexit 1\n', { mode: 0o755 }); writeFileSync(join(bin, 'ps'), '#!/bin/sh\necho "1 0 S init"\n', { mode: 0o755 });
  writeFileSync(claude, `#!/bin/sh\n[ "$1" = --version ] && echo 9.9.1 && exit 0\nexec ${process.execPath} ${FAKE} --plan ${e.planFile} "$@"\n`, { mode: 0o755 }); const pre = join(top, 'pre.mjs'); writeFileSync(pre, `const f = globalThis.fetch; globalThis.fetch = (u, o) => f(String(u).startsWith(${JSON.stringify(ANTHROPIC)}) ? ${JSON.stringify(e.profile.url)} : u, o);`);
  const env = guardEnv({ PATH: `${bin}:${dirname(process.execPath)}:/usr/bin:/bin`, HOME: home, DESK_HOME: desk, TMPDIR: top }); env.NODE_OPTIONS += ` --import ${pathToFileURL(pre).href}`; const out = [], port = await freePort();
  writeFileSync(join(desk, 'config.json'), JSON.stringify({ port, accounts: { only: ['a', 'b'], renew: { command: [claude], ...more } }, handover: { runsDir: join(top, 'runs') } }));
  const go = (...a) => new Promise((r) => { const c = spawn(process.execPath, ['--no-warnings', SCRIPT, ...a], { env, stdio: ['ignore', 'pipe', 'pipe'] }); let text = ''; for (const s of [c.stdout, c.stderr]) s.on('data', (d) => { text += d; }); c.on('close', (code) => { out.push(text); r({ code, text }); }); });
  return { e, top, home, desk, claude, out, go, slot: join(home, '.claude-accounts', 'b.json'), renewDir: join(home, '.claude-accounts', '.renew') };
}
const has = (r, ...lines) => { for (const l of lines) assert.ok(r.text.includes(l), `${l} in ${r.text}`); };

test('ACS-T68 §1 look, keep, go, restore, settle', async (t) => {
  const b = await box(t); let r = await b.go('b', '--look'); assert.equal(r.code, 0, r.text); has(r, 'live: no', 'mark of a renewal: none', 'version of the program: 9.9.1', `program: ${b.claude}`, 'older than the last switch: 0', 'another desk with this home: none'); assert.equal(existsSync(b.renewDir), false); for (const a of [['b'], ['b', '--go'], ['--look']]) assert.equal((await b.go(...a)).code, 2, a.join(' '));
  r = await b.go('b', '--keep', '--go'); assert.equal(r.code, 0, r.text); has(r, 'code: renewed', 'tokens changed: yes', 'same account: yes', 'live file unchanged: yes', 'mark of a renewal: none'); const kept = /kept folder: (\S+)/.exec(r.text)[1], fresh = tokenIn(b.slot); assert.equal(fresh, 'tok-b-r1');
  r = await b.go('b', '--restore', kept); assert.equal(r.code, 1); has(r, 'code: used_up', '--used-up-copy'); assert.equal(tokenIn(b.slot), fresh); r = await b.go('b', '--restore', kept, '--used-up-copy'); assert.equal(r.code, 0, r.text); assert.equal(tokenIn(b.slot), 'tok-b-slot');
  r = await b.go('a', '--keep', '--go'); assert.equal(r.code, 1); has(r, 'code: live'); assert.equal((await b.go('b', '--settle')).code, 0); assert.doesNotMatch(b.out.join(''), /tok-|ref-|@/);
});
test('ACS-T68 §2 a program that is no absolute path: refused, and nothing is written', async (t) => {
  const b = await box(t, { command: ['claude'] }); for (const a of [['--look'], ['--keep', '--go']]) { const r = await b.go('b', ...a); assert.equal(r.code, 1, r.text); has(r, 'code: renew_command', 'program: claude'); } assert.equal(existsSync(b.renewDir), false); assert.equal(existsSync(join(b.home, '.claude-accounts', '.renew-keep')), false); assert.equal(b.e.runs(), 0);
});
test('ACS-T68 §3 another desk with this home: told, refused, done with the second word; the desk of this config is not another one', async (t) => {
  const b = await box(t); const second = { deskHome: join(b.top, 'desk2'), port: null, env: null }; mkdirSync(second.deskHome); second.env = guardEnv({ PATH: [join(b.top, 'bin'), dirname(process.execPath), '/usr/bin', '/bin'].join(':'), HOME: b.home, TMPDIR: b.top, DESK_HOME: second.deskHome, DESK_CONFIG: join(second.deskHome, 'config.json'), DESK_DB: join(second.deskHome, 'desk.sqlite') }); await configure(second, {}); const d = start(t, second); await answers(d, `http://127.0.0.1:${second.port}/api/accounts`, { 'x-desk-user': 'owner1' });
  const line = `another desk with this home: pid ${d.child.pid}, port ${second.port}`; let r = await b.go('b', '--look'); assert.equal(r.code, 0); has(r, line); r = await b.go('b', '--keep', '--go'); assert.equal(r.code, 1); has(r, line, 'code: other_desk', '--other-desk-known'); assert.equal(b.e.runs(), 0);
  r = await b.go('b', '--keep', '--go', '--other-desk-known'); assert.equal(r.code, 0, r.text); has(r, line, 'code: renewed'); assert.equal(b.out.join('').includes(second.deskHome), false);
  writeFileSync(join(b.desk, 'config.json'), JSON.stringify({ port: second.port, accounts: { renew: { command: [b.claude] } } })); has(await b.go('b', '--look'), 'another desk with this home: none');
});
test('ACS-T68 §4 the kept folders: listed, and removed by age', async (t) => {
  const b = await box(t); const kept = /kept folder: (\S+)/.exec((await b.go('b', '--keep')).text)[1]; has(await b.go('--kept'), kept, '0 days'); assert.equal((await b.go('--kept', '--remove-older')).code, 2); has(await b.go('--kept', '--remove-older', '7'), 'removed: 0'); const r = await b.go('--kept', '--remove-older', '0'); assert.equal(r.code, 0); has(r, `removed: 1`); assert.equal(existsSync(join(b.home, '.claude-accounts', '.renew-keep', kept)), false);
});

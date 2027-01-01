// MOD-T74 [sev:critical] Dev Desk T-0425: the updater copies what the reporter imports, and a reporter of today goes on with its old start line.
// Owner words (2027-01-01, verbatim): "anyone can start using it"
// s1 the list of the script is the list of the imports · s2 the defaults that stood in the old file are kept in data/reporter.json, and the old start line sends to the same place
// s3 a second update keeps the file · s4 a failed check leaves the old files and no data/reporter.json · s5 with no host anywhere the script says so
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), SH = join(ROOT, 'scripts/mac-reporter-update.sh');
const list = () => /^files="([^"]+)"$/m.exec(readFileSync(SH, 'utf8'))[1].split(' ');
function needs(file, seen = new Set()) {
  if (seen.has(file)) return seen; seen.add(file);
  for (const m of readFileSync(join(ROOT, file), 'utf8').matchAll(/^\s*(?:import|export)\b[^'"\n]*['"](\.[^'"]+)['"]|\bimport\(\s*['"](\.[^'"]+)['"]/gm)) needs(join(dirname(file), m[1] ?? m[2]), seen);
  return seen;
}
// The three names as they stood in the reporter before T-0425, with made-up values.
const OLD = "const o = { machine: opt('machine', 'old-box'), host: opt('host', 'old-desk'), inbox: opt('inbox', 'some/old/inbox') };\n";
function rig(old = OLD) {
  const top = mkdtempSync(join(tmpdir(), 'mod-t74-')), bin = join(top, 'bin'), work = join(top, 'work'), log = join(top, 'ssh.log'); for (const d of [bin, join(work, 'src'), join(top, 'tmp')]) mkdirSync(d, { recursive: true });
  const put = (name, text) => { writeFileSync(join(bin, name), `#!/usr/bin/env bash\n${text}\n`); chmodSync(join(bin, name), 0o755); };
  put('scp', 'src="${2#*:}"; cp "$REMOTE/${src#d/}" "$3"'); put('ssh', 'if [ "$1" = "-G" ]; then echo "hostname $2.example.com"; exit 0; fi\necho "$@" >> "$SSH_LOG"; cat > /dev/null'); put('launchctl', 'exit 0');
  writeFileSync(join(work, 'src/mac-reporter.mjs'), old);
  const env = { PATH: `${bin}:${process.env.PATH}`, HOME: top, TMPDIR: join(top, 'tmp'), SSH_LOG: log };
  return { work, saved: join(work, 'data/reporter.json'), update: (remote = ROOT, more = []) => spawnSync('bash', [SH, 'h', 'd', ...more], { cwd: work, encoding: 'utf8', timeout: 60_000, env: { ...env, REMOTE: remote } }),
    start: (args) => { const r = spawnSync(process.execPath, ['--no-warnings', 'src/mac-reporter.mjs', '--tasks', join(top, 'none'), ...args], { cwd: work, encoding: 'utf8', timeout: 60_000, env }); return { ...r, asked: existsSync(log) ? readFileSync(log, 'utf8') : '' }; } };
}
test('MOD-T74 s1 the list', () => { assert.deepEqual(list().sort(), [...needs('src/mac-reporter.mjs')].sort()); });
test('MOD-T74 s2 s3 the old start line after the update', () => {
  const r = rig(), u = r.update(); assert.equal(u.status, 0, u.stderr); assert.deepEqual(JSON.parse(readFileSync(r.saved, 'utf8')), { machine: 'old-box', host: 'old-desk', inbox: 'some/old/inbox' }); assert.match(u.stdout, /reporter host old-desk resolves to: old-desk\.example\.com/);
  const s = r.start(['--once', '--every', '60']); assert.equal(s.status, 0, s.stderr); assert.match(s.asked, /old-desk mkdir -p some\/old\/inbox && cat > some\/old\/inbox\/old-box\.json\.part/);
  const text = readFileSync(r.saved, 'utf8'), again = r.update(); assert.equal(again.status, 0, again.stderr); assert.equal(readFileSync(r.saved, 'utf8'), text); assert.match(again.stdout, /reporter host old-desk /);
});
test('MOD-T74 s4 a failed check', () => {
  const r = rig(), remote = mkdtempSync(join(tmpdir(), 'mod-t74-bad-')); for (const f of list()) { mkdirSync(join(remote, dirname(f)), { recursive: true }); writeFileSync(join(remote, f), 'console.log("{}");\n'); }
  assert.equal(r.update(remote).status, 1); assert.equal(readFileSync(join(r.work, 'src/mac-reporter.mjs'), 'utf8'), OLD); assert.equal(existsSync(r.saved), false);
});
test('MOD-T74 s5 no host', () => { const r = rig('// nothing\n'), u = r.update(); assert.equal(u.status, 0, u.stderr); assert.match(u.stderr, /no host.*--host/); assert.equal(existsSync(r.saved), false); });

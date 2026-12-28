// SRV-T2 [sev:critical] Dev Desk T-0275: an address that cannot be read gets an answer; the desk goes on.
// Found by the security review of T-0269 (25 Dec 2026), not owner words: "GET // HTTP/1.1 ... with publicMode and nobody signed in ended the process: exit 1".
// SRV-T2 s1 on both listeners, nobody signed in: each malformed request line gets 400, and the next normal request is answered.
// SRV-T2 s2 in a process of its own: after all of them the process is still there (a test runner would hide the end of a process).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';

const CONFIG = { users: ['owner1'], owners: ['owner1'], agents: [], maxBuilding: 8, similarAt: 0.5, models: {} };
const BAD = ['//', '///', '//?a=1', 'http://', 'http://[', '//:80', '//a:99999/', '/\\'];
const NOT_AN_ADDRESS = BAD.filter((a) => { try { new URL(a, 'http://desk'); return false; } catch { return true; } });
// a raw socket: fetch and http.request repair the address before they send it
const ask = (port, target, method = 'GET') => new Promise((ok, no) => {
  const s = net.connect(port, '127.0.0.1', () => s.write(`${method} ${target} HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nConnection: close\r\n\r\n`)); let text = '';
  s.on('data', (d) => { text += d; }); s.on('end', () => ok(Number(/^HTTP\/1\.1 (\d+)/.exec(text)?.[1] ?? 0))); s.on('error', no); s.setTimeout(4000, () => { s.destroy(); ok(-1); });
});

test('SRV-T2 s1 a malformed address gets 400 and the next request is answered, on both listeners', async (t) => {
  assert.ok(NOT_AN_ADDRESS.length >= 4, 'the list holds addresses that cannot be read'); const lost = []; const heard = (e) => lost.push(e.message); process.on('unhandledRejection', heard); t.after(() => process.off('unhandledRejection', heard));
  for (const publicMode of [false, true]) {
    const server = createDeskServer(openStore(':memory:', CONFIG), { publicMode }).listen(0, '127.0.0.1'); await once(server, 'listening'); t.after(() => server.close()); const { port } = server.address();
    for (const method of ['GET', 'POST', 'HEAD']) for (const target of NOT_AN_ADDRESS) assert.equal(await ask(port, target, method), 400, `${publicMode ? 'public' : 'local'} ${method} ${target}`);
    assert.equal(await ask(port, publicMode ? '/login' : '/'), 200, 'the desk goes on');
  }
  assert.deepEqual(lost, []);
});

test('SRV-T2 s2 the process is still there', async (t) => {
  const code = `import { openStore } from ${JSON.stringify(new URL('../src/store.mjs', import.meta.url).href)}; import { createDeskServer } from ${JSON.stringify(new URL('../src/server.mjs', import.meta.url).href)};
    const s = createDeskServer(openStore(':memory:', ${JSON.stringify(CONFIG)}), { publicMode: true }).listen(0, '127.0.0.1', () => console.log(s.address().port));`;
  const child = spawn(process.execPath, ['--no-warnings', '--input-type=module', '-e', code], { stdio: ['ignore', 'pipe', 'ignore'] }); t.after(() => child.kill()); const port = Number(String((await once(child.stdout, 'data'))[0]));
  for (const target of NOT_AN_ADDRESS) await ask(port, target).catch(() => 0);
  assert.equal(await ask(port, '/login').catch(() => 'gone'), 200); assert.equal(child.exitCode, null);
});

// CON-T24 [sev:critical] Dev Desk T-0425: a public port that cannot be used never takes the desk down, and a folder of config.repos may start with ~.
// The lead's ruling (1 Jan 2027, verbatim): "The public listener logs one line and the local desk goes on; The local port in use keeps ending the start, with a plain line."
// s1 the public port is in use: one line, the local desk answers, the Connectors page too · s2 a Public connector with the port of the desk itself: the next start holds, Test says so
// s3 a port that is no port: the same · s4 the local port is in use: exit 1 and one plain line, no stack
// s5 config.repos with "~/my-app/": the sessions of that folder show, others do not · s6 a repo connector beside a list: the page asks for a start, and after it Activity has the folder
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { usageFromConfig } from '../src/server.mjs';
import { startConnectorDesk } from './fixtures/connectors-desk.mjs';

const hold = async (t, port) => { const s = createServer(); await new Promise((ok, no) => { s.on('error', no); s.listen(port, '127.0.0.1', ok); }); t.after(() => s.close()); };
const reconfig = (d, more) => writeFileSync(d.configFile, JSON.stringify({ ...JSON.parse(readFileSync(d.configFile, 'utf8')), ...more }));
const offLines = (d) => d.out().split('\n').filter((l) => /public listener/.test(l));
const until = async (fn, ms = 20000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 300)); } return false; };
const lives = async (d) => { await new Promise((r) => setTimeout(r, 500)); assert.equal(d.child.exitCode, null, `the desk ended: ${d.out()}`); assert.equal((await d.get('/api/board')).status, 200); assert.equal((await d.list()).status, 200, 'the page that can fix it'); };

test('CON-T24 s1 the public port is in use', async (t) => {
  const d = await startConnectorDesk({ startIt: false }); t.after(() => d.stop()); await hold(t, d.P); await d.start(); await lives(d);
  const said = offLines(d); assert.equal(said.length, 1, d.out()); assert.match(said[0], new RegExp(`${d.P}.*in use`)); assert.doesNotMatch(d.out(), /\n\s+at /);
});
test('CON-T24 s2 the port of the desk itself, by a connector', async (t) => {
  const d = await startConnectorDesk({ withPublic: false }); t.after(() => d.stop());
  const a = await d.add({ kind: 'public', name: 'desk', url: 'https://desk.example.com', port: d.L }); assert.equal(a.status, 200); const r = await d.test(a.json.connectors[0].id); assert.equal(r.json.test.why, "port is the desk's own"); assert.ok(r.json.test.fix);
  await d.restart(); await lives(d); const said = offLines(d); assert.equal(said.length, 1, d.out()); assert.match(said[0], /desk's own/);
});
test('CON-T24 s3 a port that is no port', async (t) => {
  const d = await startConnectorDesk({ config: { public: { port: 70000, host: '127.0.0.1' } } }); t.after(() => d.stop()); await lives(d); assert.equal(offLines(d).length, 1, d.out());
});
test('CON-T24 s4 the local port is in use', async (t) => {
  const d = await startConnectorDesk({ startIt: false, withPublic: false }); t.after(() => d.stop()); await hold(t, d.L); const r = await d.run('src/server.mjs'); assert.equal(r.status, 1);
  assert.match(r.out, new RegExp(`^Dev-orch cannot start: port ${d.L} .*in use.*EADDRINUSE`, 'm')); assert.doesNotMatch(r.out, /\n\s+at |Unhandled/);
});

function session(d, id, folder) {
  const cwd = join(d.home, folder), dir = join(d.home, '.claude', 'projects', `-${folder}`), at = new Date().toISOString(); mkdirSync(cwd, { recursive: true }); mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${id}.jsonl`), `${JSON.stringify({ type: 'assistant', cwd, timestamp: at, requestId: `r-${id}`, message: { id: `m-${id}`, role: 'assistant', model: 'claude-made-up', usage: { input_tokens: 5, output_tokens: 5 }, content: [] } })}\n`);
}
const ids = async (d) => ((await d.get('/api/activity')).json?.sessions ?? []).map((s) => s.id).sort();
test('CON-T24 s5 a folder with ~ and a slash at its end', async (t) => {
  const d = await startConnectorDesk({ startIt: false, withPublic: false, config: { repos: ['~/my-app/'] } }); t.after(() => d.stop()); session(d, 'mine', 'my-app'); session(d, 'theirs', 'other-app'); await d.start();
  await until(async () => (await ids(d)).length > 0); assert.deepEqual(await ids(d), ['mine']);
  let got = null; await usageFromConfig({ repos: ['~/my-app/', '/srv/b'], system: { claudeUsage: true } }, { home: '/home/someone', load: async () => ({ createClaudeUsage: (o) => { got = o; return {}; } }) }); assert.deepEqual(got.repos, ['/home/someone/my-app', '/srv/b']);
});
test('CON-T24 s6 a repo connector beside a list of folders', async (t) => {
  const d = await startConnectorDesk({ startIt: false, withPublic: false, config: { repos: ['~/my-app'] } }); t.after(() => d.stop()); session(d, 'mine', 'my-app'); session(d, 'second', 'other-app'); await d.start();
  const a = await d.add({ kind: 'repo', name: 'other', path: '~/other-app' }); assert.equal(a.status, 200); assert.equal(a.json.restart, true, 'Activity has the old list until a start');
  await d.restart(); assert.equal((await d.list()).json.restart, false); await until(async () => (await ids(d)).length > 1); assert.deepEqual(await ids(d), ['mine', 'second']);
});

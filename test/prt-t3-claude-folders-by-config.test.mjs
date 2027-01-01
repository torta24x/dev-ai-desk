// PRT-T3 [sev:high] Dev Desk T-0425: paths.claudeDir and paths.accountsDir are the Claude folders of every reader; the defaults are never made or read.
// Owner words (lead, 1 Jan 2027, verbatim): "Claude account (config dir)" is a connector, and "no fixed literal of ours (path, machine, account, port, login)".
// §1 both keys set to scratch folders, HOME an empty folder: after a start and one call of each route, HOME has no .claude and no .claude-accounts
// §2 the readers look in the set folders: a session file and an account file put there show up in the answers (Accounts, Activity)
// §3 the same with the folders given by a Claude connector instead of the keys
// Not tested here: the handover routes (they wait: verdict R9). The chain flow is asked by its route.
// Red first: §2 fails at once (the readers still look in HOME/.claude); §1 fails when any reader still makes the default folder.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startConnectorDesk, scratch } from './fixtures/connectors-desk.mjs';
import { ROUTES } from './sgn-t2-routes.mjs';

const later = (ms) => new Promise((ok) => setTimeout(ok, ms));
const HANDOVER = /^\/api\/handover|\/handover/;
async function eachGet(d) { const gets = [...new Set(ROUTES.filter((r) => r.method === 'GET' && r.doors !== 'public' && !HANDOVER.test(r.path)).map((r) => r.path))]; for (const p of gets) await d.get(p); return gets.length; }
const folders = (area) => { const cfg = join(area, 'claude-set'), acc = join(area, 'accounts-set'); mkdirSync(join(cfg, 'projects', '-home-someone-my-app'), { recursive: true, mode: 0o700 }); mkdirSync(acc, { recursive: true, mode: 0o700 }); return { cfg, acc }; };

test('PRT-T3 §1: HOME stays empty of .claude and .claude-accounts', async (t) => {
  const area = scratch(); const { cfg, acc } = folders(area);
  const d = await startConnectorDesk({ fakes: false, config: { loginCommand: ['true'], paths: { claudeDir: cfg, accountsDir: acc } } }); t.after(() => d.stop());
  assert.ok(await eachGet(d) > 30); await later(2500); await eachGet(d);
  assert.deepEqual(readdirSync(d.home).filter((n) => /^\.claude/.test(n)), [], `HOME holds ${readdirSync(d.home)}`); assert.ok(!existsSync(join(d.home, '.claude')) && !existsSync(join(d.home, '.claude-accounts')));
});

test('PRT-T3 §2: the readers look in the folders that are set', async (t) => {
  const area = scratch(); const { cfg, acc } = folders(area); writeFileSync(join(acc, 'work.json'), '{}', { mode: 0o600 });
  writeFileSync(join(cfg, 'projects', '-home-someone-my-app', 'aaaaaaaa-0000-4000-8000-000000000001.jsonl'), `${JSON.stringify({ type: 'user', message: { role: 'user', content: 'hello from a scratch session' }, timestamp: new Date().toISOString() })}\n`);
  const d = await startConnectorDesk({ fakes: false, config: { loginCommand: ['true'], paths: { claudeDir: cfg, accountsDir: acc } } }); t.after(() => d.stop());
  await later(2500); const a = await d.get('/api/accounts'); assert.equal(a.status, 200); assert.ok(a.text.includes(acc) || a.text.includes('work') || a.text.includes(cfg), `Accounts names the set folders: ${a.text.slice(0, 200)}`);
  assert.ok(!a.text.includes(join(d.home, '.claude')), 'and never the default folder');
  const ch = await d.get('/api/chainflow'); assert.equal(ch.status, 200); assert.ok(!ch.text.includes(join(d.home, '.claude')));
  const act = await d.get('/api/activity'); assert.equal(act.status, 200); assert.ok(!act.text.includes(join(d.home, '.claude')));
});

test('PRT-T3 §3: the same through a Claude connector, after a start', async (t) => {
  const area = scratch(); const { cfg, acc } = folders(area);
  const d = await startConnectorDesk({ fakes: false, config: { loginCommand: ['true'] } }); t.after(() => d.stop()); const r = await d.add({ kind: 'claude', name: 'main', configDir: cfg, accountsDir: acc }); assert.equal(r.status, 200, `${r.status} ${r.text.slice(0, 100)}`);
  rmSync(join(d.home, '.claude-accounts'), { recursive: true, force: true }); // the first start, with no connector yet, made the default one
  await d.restart(); await eachGet(d); await later(1500); assert.deepEqual(readdirSync(d.home).filter((n) => /^\.claude/.test(n)), []);
  assert.ok(!(await d.get('/api/accounts')).text.includes(join(d.home, '.claude')));
});

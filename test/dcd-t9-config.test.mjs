// DCD-T9 [sev:high] Dev Desk T-0450: the config key decisions: { pagesFile?, hosts }: defaults, refusals, the docs, the example file and the board config.
// Owner words (2027-01-02, verbatim): "when the ticket says it's blocked, it should have its artifact page inside the ticket itself so that I can click on the ticket go to the artifact page and make the required decision done that, and also waiting should be on that."
// DCD-T9 s1 the defaults: hosts ["claude.ai"], no pagesFile; good values stay. s2 each bad value is refused with bad_config.
// DCD-T9 s3 docs/config.md names decisions.pagesFile and decisions.hosts; config.example.json holds hosts and no path. s4 the board config holds no decisions (the function and the wire).
// Planted faults and the assert that catches each one:
//  drop the hosts default                           -> s1 (decisions.hosts is ["claude.ai"] for a config with no decisions and for one with only pagesFile)
//  let another key through                          -> s2 "another key"
//  accept a relative pagesFile                      -> s2 "pagesFile: relative"
//  put decisions into the board's config            -> s4
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { boardConfig } from '../src/board-config.mjs';
import { createDeskServer } from '../src/server.mjs';
import { openStore } from '../src/store.mjs';
import { loadConfig } from '../src/config.mjs';
import { ROOT, clean, json } from './helpers/dcd-kit.mjs';
import { CONFIG } from './helpers/jcl-kit.mjs';

clean();
const conf = async (t, extra) => {
  const dir = mkdtempSync(join(tmpdir(), 'dcd-cfg-')); t.after(() => rmSync(dir, { recursive: true, force: true })); const file = join(dir, 'config.json');
  writeFileSync(file, JSON.stringify({ title: 'Made-up Desk', ...(extra === undefined ? {} : { decisions: extra }) })); return loadConfig({ env: { DESK_CONFIG: file }, home: dir });
};
const names = (n) => Array.from({ length: n }, (_, i) => `host${i + 1}.example.test`);

test('DCD-T9 s1 defaults and good values', async (t) => {
  assert.deepEqual(json((await conf(t)).config.decisions), { hosts: ['claude.ai'] }, 'no decisions key: the default, no pagesFile');
  assert.deepEqual(json((await conf(t, { pagesFile: '/made-up/pages.json' })).config.decisions), { pagesFile: '/made-up/pages.json', hosts: ['claude.ai'] }, 'only a path: the default hosts');
  assert.deepEqual(json((await conf(t, { hosts: ['claude.ai'] })).config.decisions), { hosts: ['claude.ai'] });
  assert.deepEqual(json((await conf(t, { pagesFile: '/made-up/pages.json', hosts: ['art.example.test', 'claude.ai'] })).config.decisions), { pagesFile: '/made-up/pages.json', hosts: ['art.example.test', 'claude.ai'] });
  assert.equal((await conf(t, { hosts: names(20) })).config.decisions.hosts.length, 20, '20 host names are good');
});

test('DCD-T9 s2 each bad value is refused with bad_config', async (t) => {
  const bad = { 'a text': 'claude.ai', 'a list': [], 'null': null, 'a number': 5, 'another key': { hosts: ['claude.ai'], other: 1 }, 'the old key': { hosts: ['claude.ai'], file: '/made-up/x' }, 'pagesFile: relative': { pagesFile: 'relative/pages.json', hosts: ['claude.ai'] },
    'pagesFile: tilde': { pagesFile: '~/pages.json', hosts: ['claude.ai'] }, 'pagesFile: empty': { pagesFile: '', hosts: ['claude.ai'] }, 'pagesFile: a number': { pagesFile: 5, hosts: ['claude.ai'] }, 'pagesFile: a list': { pagesFile: ['/x'], hosts: ['claude.ai'] },
    'hosts: a text': { hosts: 'claude.ai' }, 'hosts: none': { hosts: [] }, 'hosts: 21': { hosts: names(21) }, 'hosts: capitals': { hosts: ['Claude.AI'] }, 'hosts: a number': { hosts: [5] }, 'hosts: a path': { hosts: ['claude.ai/artifact'] },
    'hosts: a space': { hosts: ['claude .ai'] }, 'hosts: a port': { hosts: ['claude.ai:443'] }, 'hosts: empty text': { hosts: [''] }, 'hosts: null': { hosts: null } };
  for (const [what, v] of Object.entries(bad)) await assert.rejects(conf(t, v), (e) => { assert.equal(e?.code, 'bad_config', `${what}: ${e?.code} ${e?.message}`); return true; }, what);
});

test('DCD-T9 s3 docs/config.md names both keys; config.example.json holds hosts and no path', () => {
  const doc = readFileSync(join(ROOT, 'docs', 'config.md'), 'utf8'); assert.ok(doc.includes('decisions.pagesFile'), 'docs name decisions.pagesFile'); assert.ok(doc.includes('decisions.hosts'), 'docs name decisions.hosts');
  const text = readFileSync(join(ROOT, 'config.example.json'), 'utf8'); const ex = JSON.parse(text); assert.deepEqual(ex.decisions, { hosts: ['claude.ai'] }); assert.ok(!text.includes('pagesFile'), 'no path in the example');
});

test('DCD-T9 s4 the board config holds no decisions: the function and the wire', async (t) => {
  const cfg = { ...CONFIG(), decisions: { pagesFile: '/made-up/zzpagesfile.json', hosts: ['claude.ai'] } };
  const out = boardConfig(cfg); assert.ok(!('decisions' in out), 'boardConfig'); assert.ok(!JSON.stringify(out).includes('zzpagesfile'));
  const store = openStore(':memory:', cfg); const server = createDeskServer(store); await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const res = await fetch(`http://127.0.0.1:${server.address().port}/api/board`, { headers: { 'x-desk-user': 'owner' } }); const body = await res.text(); assert.equal(res.status, 200, body.slice(0, 100));
  assert.ok(!('decisions' in (JSON.parse(body).config ?? {}))); assert.ok(!body.includes('zzpagesfile'), 'no path of the register on the wire');
});

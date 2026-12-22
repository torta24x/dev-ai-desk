// Fixture for T-0218 (WIN-T5, WIN-T6): one layout file behind a local and a public listener on 127.0.0.1, port 0. Its folder is removed after the test.
// The module under test is loaded at call time, so a missing src/layout-api.mjs fails the test, not the file.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../../src/store.mjs';
import { createDeskServer } from '../../src/server.mjs';
import { openPasscodes } from '../../src/auth.mjs';
import { send, PASS } from './prompt-desk.mjs';

export const CONFIG = { users: ['owner1', 'person2', 'agent1'], owners: ['owner1'], agents: ['agent1'], maxBuilding: 8, similarAt: 0.5, models: {} };
export const JSON_TYPE = { 'content-type': 'application/json' };
const listen = async (t, server) => { await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); }); return server.address().port; };

export async function layoutDesk(t) {
  let L; try { L = await import('../../src/layout-api.mjs'); } catch (e) { throw new Error(`src/layout-api.mjs must exist and load: ${e.message}`); }
  const dir = mkdtempSync(join(tmpdir(), 'desk-win-')); t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'layout.sqlite'); const store = openStore(':memory:', CONFIG);
  const passcodes = openPasscodes(join(dir, 'passcodes.json')); for (const u of ['owner1', 'person2']) passcodes.set(u, PASS(u));
  const start = async () => {
    const layouts = L.openLayouts({ file, config: CONFIG }); t.after(() => { try { layouts.close(); } catch { /* closed by the test */ } });
    const local = await listen(t, createDeskServer(store, { layouts })), open = await listen(t, createDeskServer(store, { layouts, publicMode: true, passcodes }));
    const call = (port, method, body, headers, path = '/api/layout') => send(port, { method, path, body, headers });
    return { layouts, local, open,
      get: (who, path) => call(local, 'GET', null, { 'x-desk-user': who }, path),
      post: (who, body, headers = {}, path) => call(local, 'POST', body, { ...JSON_TYPE, 'x-desk-user': who, ...headers }, path),
      // the public listener: cookie = a signed-in person, null = nobody
      pub: (cookie, method, body = null, headers = {}) => call(open, method, body, { ...JSON_TYPE, ...(cookie ? { cookie } : {}), ...headers }),
      login: async (user) => (await send(open, { method: 'POST', path: '/login', headers: JSON_TYPE, body: { user, passcode: PASS(user) } })).headers['set-cookie'][0].split(';')[0] };
  };
  return { ...(await start()), file, dir, start };
}

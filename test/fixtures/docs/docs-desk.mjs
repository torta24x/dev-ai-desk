// A scratch desk with the Docs tab on both listeners, port 0, 127.0.0.1 (T-0241). Its HOME is a made-up folder named "marlowe".
//   docsDesk(t, { docs, owners, access, big, flows, home, config, parts, wire }) -> { call(side, user, method, path, headers), root, close, ... }
//   docs: keys over the block of makeHomes; null = the tab is off. owners: default ['owner1']; guest1 is a person, agent1 an agent.
//   access: true = the public listener stands behind Access (made-up tokens). home = a made-up home made before (from homeOf + makeHomes).
//   parts: more options of openDocs (workerFile, backoffMs, fileMs ...). wire: more options of the public listener (a wrong wiring).
//   bind = the address the local listener really stands on.
//   call: side local | public; user null = nobody; the answer is { status, headers, text, json }. A header set to undefined is left out.
//   ready() waits for the first scan; map() reads it; said = every console line and every log line of the docs while the desk lived.
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openPasscodes } from '../../../src/auth.mjs';
import { createDeskServer } from '../../../src/server.mjs';
import { openStore } from '../../../src/store.mjs';
import { AUD, TEAM, claims, countingFetch, jwks, sign } from '../fake-access.mjs';
import { send } from '../prompt-desk.mjs';
import { load, makeHomes, readMap } from './homes.mjs';

export const PASS = (u) => `pass for ${u} 1234`;
export const ROUTES = ['/api/docs/map', '/api/docs/file?id=f_0123456789ab', '/api/docs/flows'];
const mail = (u) => `${u}${'@'}example.test`;

export async function docsDesk(t, { docs = {}, owners = ['owner1'], access = false, big = false, flows = {}, home = null, config = {}, parts = {}, wire = {}, bind = '127.0.0.1' } = {}) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), 'doc-desk-'))); const data = join(top, 'data'); mkdirSync(data);
  const root = home?.root ?? join(top, 'marlowe'); if (!home) mkdirSync(root); const made = home ?? makeHomes(root, { big, flows });
  const example = JSON.parse(readFileSync(new URL('../../../config.example.json', import.meta.url), 'utf8'));
  const cfg = { users: ['owner1', 'guest1', 'agent1'], owners, agents: ['agent1'], maxBuilding: 8, similarAt: 0.5, models: {}, ...config, ...(docs ? { docs: { ...made.docs, ...docs } } : {}) };
  const said = []; const real = {}; for (const k of ['log', 'warn', 'error']) { real[k] = console[k]; console[k] = (...a) => { said.push(a.map((x) => x?.stack ?? String(x)).join(' ')); }; }
  let store, obj = null; const servers = []; let closed = false;
  const close = async () => { if (closed) return; closed = true; Object.assign(console, real); servers.forEach((s) => { s.closeAllConnections(); s.close(); }); await obj?.close(); store?.close(); rmSync(top, { recursive: true, force: true }); };
  t.after(close);
  store = openStore(join(data, 'desk.sqlite'), cfg); const passcodes = openPasscodes(join(data, 'passcodes.json')); for (const u of ['owner1', 'guest1']) passcodes.set(u, PASS(u));
  let word = 'advanced2'; const chainFlow = { current: () => (word ? { flow: word, source: 'file' } : { flow: 'medium', source: 'default' }) };
  if (docs) try { obj = (await load('docs-api.mjs', 'openDocs')).openDocs({ config: cfg, example, home: root, chainFlow, log: (...a) => said.push(a.join(' ')), ...parts }); } catch (e) { await close(); throw e; }
  const gate = access ? (await import('../../../src/access.mjs')).openAccess({ teamDomain: TEAM, aud: AUD, emails: { [mail('owner1')]: 'owner1', [mail('guest1')]: 'guest1' }, fetchJson: countingFetch(() => jwks('k1')) }) : null;
  const ports = {};
  for (const side of ['local', 'public']) { const s = createDeskServer(store, side === 'local' ? { passcodes, docs: obj } : { publicMode: true, passcodes, access: gate, docsThere: Boolean(obj), ...(typeof wire === 'function' ? wire(obj) : wire) }); await new Promise((r) => s.listen(0, side === 'local' ? bind : '127.0.0.1', r)); servers.push(s); ports[side] = s.address().port; }
  const token = (who) => (gate && who ? { 'cf-access-jwt-assertion': sign(claims({ email: mail(who) })) } : {}); const cookies = {};
  const cookie = async (who) => (cookies[who] ??= ((await send(ports.public, { method: 'POST', path: '/login', headers: { 'content-type': 'application/json', ...token(who) }, body: { user: who, passcode: PASS(who) } })).headers['set-cookie']?.[0] ?? '').split(';')[0]);
  const call = async (side, who, method, path, headers = {}) => { const h = { ...(who ? (side === 'public' ? { cookie: await cookie(who), ...token(who) } : { 'x-desk-user': who }) : {}), ...headers }; for (const k of Object.keys(h)) if (h[k] === undefined) delete h[k]; return send(ports[side], { method, path, headers: h }); };
  const ready = async (path = '/api/docs?peek=1') => { for (let i = 0; i < 400; i++) { const r = await call('local', owners[0], 'GET', path); if (r.json?.count != null) return r.json; await new Promise((ok) => setTimeout(ok, 50)); } throw new Error('the first scan did not end in 20 s'); };
  return { call, root, close, ready, map: async () => { await ready(); return readMap((await call('local', owners[0], 'GET', '/api/docs/map')).text); }, expect: made.expect, docs: obj, said, ports, token, cookie, setWord: (w) => { word = w; }, top };
}

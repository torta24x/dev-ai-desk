// Helper of APP-T1 to APP-T6 (T-0446): four made-up desks, a raw request that can set Host, and the manifest the contract asks for.
// Not a test file (the name does not end in .test.mjs). Every name here is made up; no call goes to the live desk.
import { request } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { doorsDesk } from '../fixtures/signin-doors.mjs';
import { signInConfig } from '../fixtures/signin-desk.mjs';

export const ROOT = join(import.meta.dirname, '..', '..');
export const PUB = join(ROOT, 'public');
export const PATHS = ['/app.webmanifest', '/app-180.png', '/app-192.png', '/app-512.png', '/app-maskable-512.png'];
export const ICON_FILES = { '/app-180.png': 'apple-touch-icon.png', '/app-192.png': 'app-192.png', '/app-512.png': 'app-512.png', '/app-maskable-512.png': 'app-maskable-512.png' };
export const KINDS = ['local-off', 'public-off', 'local-on', 'public-on'];
const BASE = { users: ['owner1', 'viewer1'], owners: ['owner1'], agents: [], maxBuilding: 8, similarAt: 0.5, models: {} };

// The manifest of C3 for a title. The test writes the whole object; the desk must answer with nothing more and nothing less.
export const manifestOf = (title) => ({ name: title, short_name: title, id: '/', scope: '/', start_url: '/board', display: 'standalone', background_color: '#0e131a', theme_color: '#0e131a',
  icons: [{ src: '/app-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' }, { src: '/app-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: '/app-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }] });

// One request over the wire. headers may set Host. -> { status, headers, body: Buffer, text }
export const hit = (port, method, path, headers = {}) => new Promise((ok, no) => {
  const q = request({ agent: false, host: '127.0.0.1', port, method, path, headers }, (r) => {
    const parts = []; r.on('data', (d) => parts.push(d));
    r.on('end', () => { const body = Buffer.concat(parts); ok({ status: r.statusCode, headers: r.headers, body, text: body.toString('utf8') }); }); });
  q.on('error', (e) => no(new Error(`${method} ${path}: ${e.message}`))); q.end();
});

// The four desks on free ports: sign-in off (as favicon.test.mjs builds them) and sign-in on (as signin-doors.mjs wires them).
// title: a config title (undefined = none). access: the `access` option of createDeskServer, for the public doors.
// -> { 'local-off': { port, store, get(path, headers), ask(method, path, headers) }, 'public-off', 'local-on', 'public-on' }
export async function fourDesks(t, { title, access = null } = {}) {
  const { createDeskServer } = await import('../../src/server.mjs'); const { openStore } = await import('../../src/store.mjs'); const { openPasscodes } = await import('../../src/auth.mjs');
  const config = { ...BASE, ...(title === undefined ? {} : { title }) };
  const folder = mkdtempSync(join(tmpdir(), 'app-kit-')); t.after(() => rmSync(folder, { recursive: true, force: true }));
  const passcodes = openPasscodes(join(folder, 'passcodes.json')); passcodes.set('owner1', 'made up words of owner1');
  const made = [];
  const listen = async (server) => { await new Promise((r) => server.listen(0, '127.0.0.1', r)); made.push(server); return server.address().port; };
  t.after(() => { for (const s of made) { s.closeAllConnections(); s.close(); } });
  const storeOff = openStore(':memory:', config);
  const off = { 'local-off': createDeskServer(storeOff), 'public-off': createDeskServer(openStore(':memory:', config), { publicMode: true, passcodes, ...(access ? { access } : {}) }) };
  const on = await doorsDesk(t, { config: signInConfig({ ...(title === undefined ? {} : { title }) }), more: access ? { access } : {} });
  const out = {};
  const wrap = (port, store) => ({ port, store, ask: (method, path, headers = {}) => hit(port, method, path, headers), get: (path, headers = {}) => hit(port, 'GET', path, headers) });
  out['local-off'] = wrap(await listen(off['local-off']), storeOff);
  out['public-off'] = wrap(await listen(off['public-off']), null);
  out['local-on'] = wrap(on.port.local, on.store); out['public-on'] = wrap(on.port.public, on.store);
  out.on = on;
  return out;
}

// The title that a test writes for a kind of case. The first is "none": the desk must name the product constant.
export const TITLES = [['none', undefined], ['plain', 'Quiet Harbour Desk'], ['odd', 'Q"uo<te> & Café Bar']];
export const sizeOfPng = (buf) => ({ w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) });

// 2027-01-02 (T-0446): what a phone or a computer asks for when it installs the desk as an app: the manifest and the icons.
// Everybody who passes the door gets them, signed in or not: a closed list of exact addresses, and nothing of the board is in them.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { siteOf } from './connectors-contract.mjs';

const MANIFEST = '/app.webmanifest', GROUND = '#0e131a';
// The address and its file. The name of the file comes from here, never from the request.
const ICON_FILES = new Map([
  ['/app-180.png', 'apple-touch-icon.png'],
  ['/app-192.png', 'app-192.png'],
  ['/app-512.png', 'app-512.png'],
  ['/app-maskable-512.png', 'app-maskable-512.png'],
]);
export const APP_PATHS = Object.freeze([MANIFEST, ...ICON_FILES.keys()]);

const icon = (src, size, purpose) => ({ src, sizes: `${size}x${size}`, type: 'image/png', purpose });
const manifestOf = (title) => ({
  name: title, short_name: title, id: '/', scope: '/', start_url: '/board', display: 'standalone', background_color: GROUND, theme_color: GROUND,
  icons: [icon('/app-192.png', 192, 'any'), icon('/app-512.png', 512, 'any'), icon('/app-maskable-512.png', 512, 'maskable')],
});

export function openApp({ config, publicDir }) {
  const kept = new Map(); // the bytes of each icon, from its first use on
  const answer = (res, status, type, body) => {
    res.writeHead(status, { 'content-type': type, 'content-length': body.length, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
    res.end(body);
  };
  const bytesOf = async (path) => {
    if (!kept.has(path)) kept.set(path, await readFile(join(publicDir, ICON_FILES.get(path))));
    return kept.get(path);
  };
  return {
    has: (method, path) => method === 'GET' && APP_PATHS.includes(path),
    async write(_req, res, path) {
      // The title is read at each request: it can change while the desk runs.
      if (path === MANIFEST) return answer(res, 200, 'application/manifest+json; charset=utf-8', Buffer.from(JSON.stringify(manifestOf(siteOf(config).title))));
      let bytes = null;
      try { bytes = await bytesOf(path); } catch { /* the file is gone: a 404, and the next ask looks again */ }
      return bytes ? answer(res, 200, 'image/png', bytes) : answer(res, 404, 'application/json', Buffer.from('{"error":"not_found"}'));
    },
  };
}

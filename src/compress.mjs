// Δ 2026-12-06 (T-0099): what goes on the wire. Answers over 1 KB are gzipped when the request accepts it, and the polled
// reads carry an ETag so a page that sends it back (public/condget.js) gets a bodiless 304 when nothing changed.
// cache-control stays no-store: the browser keeps nothing on disk; the page keeps the last answer in memory only.
import { gzip, gzipSync } from 'node:zlib';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';

const MIN_GZIP = 1024;
// The reads the page polls. /api/flow's at (the answer's own clock) and collector (the last run's status) move on every
// answer without the graph changing, so they are left out of its hash; nothing in the others moves by itself.
const TAGGED = new Set(['/api/board', '/api/flow', '/api/flow/agents', '/api/flow/tasks', '/api/flow/usage']);
const UNHASHED = { '/api/flow': ['at', 'collector'] };

// accept-encoding names gzip, without q=0.
const accepts = (req) => String(req?.headers?.['accept-encoding'] ?? '').split(',').some((part) => {
  const [name, ...params] = part.split(';').map((s) => s.trim().toLowerCase());
  const q = params.find((p) => p.startsWith('q='));
  return name === 'gzip' && !(q && Number(q.slice(2)) === 0);
});

// ETag of a JSON answer, or null when this answer gets none (not a polled read, not a GET, not a 200).
export function etagFor(req, status, body) {
  if (status !== 200 || req?.method !== 'GET') return null;
  const path = new URL(req.url, 'http://desk').pathname; if (!TAGGED.has(path)) return null;
  let hashed = body;
  if (UNHASHED[path] && body && typeof body === 'object' && !Array.isArray(body)) {
    hashed = { ...body }; for (const k of UNHASHED[path]) delete hashed[k];
  }
  return tagOf(JSON.stringify(hashed));
}
// The tag of an answer that is text already. Delta 2026-12-29 (T-0237): the board makes its text once, for the tag and for the wire.
export const tagOf = (text) => `W/"${createHash('sha1').update(text).digest('base64url')}"`;

// If-None-Match names this ETag (weak comparison, as for a GET).
export function unchanged(req, etag) {
  const sent = String(req?.headers?.['if-none-match'] ?? ''); if (!etag || !sent) return false;
  const bare = (e) => e.trim().replace(/^W\//, '');
  return sent.split(',').some((e) => e.trim() === '*' || bare(e) === bare(etag));
}

// Writes the answer: gzipped when accepted and worth it; vary always names accept-encoding.
export function writeAnswer(req, res, status, headers, body) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body), 'utf8');
  const out = { ...headers, vary: 'accept-encoding' };
  if (buf.length >= MIN_GZIP && accepts(req)) {
    res.writeHead(status, { ...out, 'content-encoding': 'gzip' }); return res.end(gzipSync(buf));
  }
  res.writeHead(status, out); return res.end(buf);
}
// Δ 2026-12-24 (T-0237): the same answer, packed off the main thread: a long one must not hold the desk.
const gzipLater = promisify(gzip);
export async function writeAnswerLater(req, res, status, headers, body) {
  const buf = Buffer.from(String(body), 'utf8');
  if (buf.length < MIN_GZIP || !accepts(req)) return writeAnswer(req, res, status, headers, buf);
  const packed = await gzipLater(buf); res.writeHead(status, { ...headers, vary: 'accept-encoding', 'content-encoding': 'gzip' }); return res.end(packed);
}

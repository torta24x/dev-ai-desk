// The secrets of the connectors (T-0425), sealed at rest: AES-256-GCM, a new nonce for each seal. The key is a file of its own, outside the repo
// and outside the data folder. withSecret() is the only way out of a value: it goes to one function and nothing here keeps it.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { closeSync, existsSync, fsyncSync, linkSync, lstatSync, mkdirSync, openSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { DeskError } from './store.mjs';

export const MAX_BYTES = 4096;
const BLOCK = 256, KEY_BYTES = 32, NONCE = 12, TAG = 16;
const b64 = (b) => b.toString('base64url'), bytesOf = (t) => (/^[A-Za-z0-9_-]+$/.test(t) ? Buffer.from(t, 'base64url') : Buffer.alloc(0));
const aad = (desk, id, field) => Buffer.from(`dev-desk|v1|${desk}|${id}|${field}`, 'utf8');
export const keyDirOf = (env = process.env, home = env.HOME) => resolve(env.DESK_KEY_DIR || join(home ?? '', '.config', 'dev-desk', 'connector-keys'));

// Padded to whole blocks of 256, so the file does not show the length of the value.
export function seal(key, { desk, id, field }, value, random = randomBytes) {
  const raw = Buffer.from(value, 'utf8'), plain = Buffer.alloc(Math.ceil((raw.length + 2) / BLOCK) * BLOCK), nonce = random(NONCE);
  plain.writeUInt16BE(raw.length, 0); raw.copy(plain, 2);
  const c = createCipheriv('aes-256-gcm', key, nonce, { authTagLength: TAG }); c.setAAD(aad(desk, id, field));
  const text = Buffer.concat([c.update(plain), c.final()]); plain.fill(0); raw.fill(0);
  return `v1.${b64(nonce)}.${b64(text)}.${b64(c.getAuthTag())}`;
}
// -> the value, or null. Why it does not open is not said.
export function unseal(key, { desk, id, field }, sealed) {
  try {
    const parts = String(sealed).split('.'); if (parts.length !== 4 || parts[0] !== 'v1') return null;
    const [nonce, text, tag] = parts.slice(1).map(bytesOf); if (nonce.length !== NONCE || tag.length !== TAG || !text.length || text.length % BLOCK) return null;
    if ([nonce, text, tag].some((b, i) => b64(b) !== parts[i + 1])) return null; // one spelling only
    const d = createDecipheriv('aes-256-gcm', key, nonce, { authTagLength: TAG }); d.setAAD(aad(desk, id, field)); d.setAuthTag(tag);
    const plain = Buffer.concat([d.update(text), d.final()]), n = plain.readUInt16BE(0);
    if (n < 1 || n > MAX_BYTES || n + 2 > plain.length || plain.subarray(n + 2).some((b) => b !== 0)) return null;
    const value = plain.subarray(2, n + 2).toString('utf8'); plain.fill(0); return value;
  } catch { return null; }
}

// Where a path really lies, also when its last pieces are not there yet.
function realOf(path) { let at = resolve(path); const rest = []; while (!existsSync(at) && dirname(at) !== at) { rest.unshift(basename(at)); at = dirname(at); } return join(realpathSync(at), ...rest); }
const inside = (path, folder) => path === folder || path.startsWith(folder.endsWith(sep) ? folder : folder + sep);

// rows: what the store gives: desk() -> the id of this desk, entry(id, field) -> { store, sealed, lost } or null,
// put(id, field, entry or null, { lostOthers }) saves (lostOthers: no other sealed text of this desk can be opened any more).
// keychain: not used today (ruling R14); every secret says store "file".
export function openSecrets({ rows, keyDir, dataDir, root, random = randomBytes, keychain = null, now = Date.now } = {}) {
  void keychain;
  const me = process.getuid?.() ?? null, fileOf = () => join(keyDir, rows.desk());
  const unsafe = (path, mode) => { throw new DeskError('key_unsafe', 'the key file of the connectors can be read or changed by others', `chmod ${mode} ${path}`); };
  function checkPlace() {
    const here = realOf(keyDir);
    if ([root, dataDir].some((d) => d && inside(here, realOf(d)))) throw new DeskError('key_place', 'the key folder lies inside the repo or the data folder of the desk', 'Give DESK_KEY_DIR a folder outside both, then start the desk again');
  }
  // -> 32 bytes, or null when there is no key file. Never repaired here.
  function readKey() {
    checkPlace(); const file = fileOf(); let st; try { st = lstatSync(file); } catch (e) { if (e.code === 'ENOENT') return null; return unsafe(file, '600'); }
    const dir = lstatSync(keyDir); if (!dir.isDirectory() || (me !== null && dir.uid !== me) || (dir.mode & 0o022)) unsafe(keyDir, '700');
    if (!st.isFile() || (me !== null && st.uid !== me) || (st.mode & 0o077) || st.size !== KEY_BYTES) unsafe(file, '600');
    const key = readFileSync(file); if (key.length !== KEY_BYTES) unsafe(file, '600'); return key;
  }
  // Written aside, then linked to its name: a link never takes the place of a file, so two desks at once make one key.
  function makeKey() {
    mkdirSync(keyDir, { recursive: true, mode: 0o700 }); const file = fileOf(), aside = `${file}.${process.pid}.tmp`;
    try { rmSync(aside, { force: true }); const fd = openSync(aside, 'wx', 0o600); try { writeFileSync(fd, random(KEY_BYTES)); fsyncSync(fd); } finally { closeSync(fd); } linkSync(aside, file); }
    catch (e) { if (e.code !== 'EEXIST') throw new DeskError('not_saved', 'the key file of the connectors cannot be made', `Make ${keyDir} a folder that only this user can write`); }
    finally { rmSync(aside, { force: true }); }
    const key = readKey(); if (!key) throw new DeskError('not_saved', 'the key file of the connectors cannot be made'); return key;
  }
  const open = (id, field) => {
    const e = rows.entry(id, field); if (!e || e.lost === true || typeof e.sealed !== 'string') return null;
    const key = readKey(); return key ? unseal(key, { desk: rows.desk(), id, field }, e.sealed) : null;
  };
  return {
    set(id, field, value) {
      if (typeof value !== 'string' || !value || value.includes('\0') || Buffer.byteLength(value, 'utf8') > MAX_BYTES || !value.isWellFormed()) throw new DeskError('bad_secret', 'the value is empty, too long, or holds a sign that cannot be kept', `At most ${MAX_BYTES} bytes`);
      let key = readKey(); const fresh = !key; if (fresh) key = makeKey();
      rows.put(id, field, { store: 'file', sealed: seal(key, { desk: rows.desk(), id, field }, value, random), at: new Date(now()).toISOString() }, { lostOthers: fresh });
    },
    drop(id, field) { if (rows.entry(id, field)) rows.put(id, field, null, {}); },
    // 'set', 'not set' or 'again' (it must be entered again: the key is gone, or the text was changed or copied).
    state(id, field) { if (!rows.entry(id, field)) return 'not set'; try { return open(id, field) === null ? 'again' : 'set'; } catch { return 'again'; } },
    withSecret(id, field, use) {
      if (!rows.entry(id, field)) throw new DeskError('not_set', 'this secret is not set');
      const value = open(id, field); if (value === null) throw new DeskError('again', 'this secret must be entered again'); return use(value);
    },
  };
}

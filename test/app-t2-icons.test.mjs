// APP-T2 [sev:high] the icons of the installed app: the files, the script that draws them, the answers (T-0446)
// Owner words (voice, 2 January 2027): "like an internal app that can open? Prefer to have an internal app rather than having a dedicated page, but anything works fine in public and private URL both."
// §1 the 4 addresses: 200, 5 headers of C4, body = the file; /app-180.png = apple-touch-icon.png; the width in IHDR is the name.
// §2 ICONS of the script = C5, frozen; the import writes nothing; run as a program it writes the 3 files.
// §3 the 3 new files read with our own reader: signature, chunk order, every CRC, IHDR, filter 0; pixels equal pixels(size, scale) of the script.
// §4 the picture: maskable edge white and the mark present; 192 and 512 have the left disc at the middle and white corners.
// §5 png(size, rgb) of the script reads back to the same pixels (never compared by file bytes: deflate differs between machines).
// Mutants: 192 and 512 swapped in the table; a colour changed in the script and no rebuild; scale 0.62 to 0.9; colour type 6.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { crc32, inflateSync } from 'node:zlib';
import { fourDesks, ICON_FILES, PUB, ROOT, sizeOfPng } from './helpers/app-kit.mjs';

const SCRIPT = join(ROOT, 'scripts', 'make-app-icons.mjs');
const NEW = [['app-192.png', 192, 1], ['app-512.png', 512, 1], ['app-maskable-512.png', 512, 0.62]];
const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const script = async () => { assert.ok(existsSync(SCRIPT), 'scripts/make-app-icons.mjs must exist'); return import(pathToFileURL(SCRIPT).href); };

// Our own reader. -> { w, h, rgb, chunks }
function readPng(buf, at) {
  assert.ok(buf.subarray(0, 8).equals(SIG), `${at}: signature`);
  const chunks = []; let p = 8;
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), type = buf.toString('latin1', p + 4, p + 8), data = buf.subarray(p + 8, p + 8 + len), crc = buf.readUInt32BE(p + 8 + len);
    assert.equal(crc, crc32(buf.subarray(p + 4, p + 8 + len)), `${at}: CRC of ${type}`);
    chunks.push({ type, data }); p += 12 + len;
  }
  assert.equal(p, buf.length, `${at}: no byte after the last chunk`);
  const names = chunks.map((c) => c.type);
  assert.equal(names[0], 'IHDR', `${at}: IHDR first`); assert.equal(names.at(-1), 'IEND', `${at}: IEND last`);
  const mid = names.slice(1, -1); assert.ok(mid.length >= 1 && mid.every((n) => n === 'IDAT'), `${at}: only IDAT between IHDR and IEND, got ${names.join(',')}`);
  assert.equal(chunks.at(-1).data.length, 0, `${at}: IEND is empty`);
  const h = chunks[0].data; assert.equal(h.length, 13, `${at}: IHDR length`);
  const w = h.readUInt32BE(0), ht = h.readUInt32BE(4);
  assert.deepEqual([...h.subarray(8)], [8, 2, 0, 0, 0], `${at}: depth 8, colour type 2, 0, 0, not interlaced`);
  const raw = inflateSync(Buffer.concat(chunks.filter((c) => c.type === 'IDAT').map((c) => c.data)));
  assert.equal(raw.length, ht * (1 + w * 3), `${at}: data length`);
  const rgb = Buffer.alloc(w * ht * 3);
  for (let y = 0; y < ht; y++) { assert.equal(raw[y * (1 + w * 3)], 0, `${at}: filter byte of row ${y}`); raw.copy(rgb, y * w * 3, y * (1 + w * 3) + 1, (y + 1) * (1 + w * 3)); }
  return { w, h: ht, rgb, chunks };
}
const px = (rgb, size, x, y) => rgb.subarray((y * size + x) * 3, (y * size + x) * 3 + 3).toString('hex');
const BLUE = '0969dd', WHITE = 'ffffff';

test('APP-T2 s1 the four icon addresses answer with the files', async (t) => {
  const desks = await fourDesks(t);
  for (const [path, file] of Object.entries(ICON_FILES)) {
    const disk = readFileSync(join(PUB, file));
    for (const kind of ['local-off', 'public-on']) {
      const r = await desks[kind].get(path);
      assert.equal(r.status, 200, `${kind} ${path}: status`);
      assert.equal(r.headers['content-type'], 'image/png', `${path}: type`);
      assert.equal(r.headers['content-length'], String(disk.length), `${path}: length`);
      assert.equal(r.headers['cache-control'], 'no-store'); assert.equal(r.headers['x-content-type-options'], 'nosniff');
      assert.ok(r.body.equals(disk), `${kind} ${path}: body is public/${file}`);
    }
    const w = Number(/(\d+)/.exec(path.replace('maskable-', ''))[1]);
    assert.deepEqual(sizeOfPng(disk), { w, h: w }, `${file}: its width is the name`);
  }
  assert.ok((await desks['local-off'].get('/app-180.png')).body.equals(readFileSync(join(PUB, 'apple-touch-icon.png'))), '/app-180.png = apple-touch-icon.png');
});

test('APP-T2 s2 the script: ICONS, import without effect, run as a program', async (t) => {
  const before = NEW.map(([f]) => (existsSync(join(PUB, f)) ? statSync(join(PUB, f)).mtimeMs : null));
  const M = await script();
  assert.deepEqual(M.ICONS, [{ file: 'app-192.png', size: 192, scale: 1 }, { file: 'app-512.png', size: 512, scale: 1 }, { file: 'app-maskable-512.png', size: 512, scale: 0.62 }]);
  assert.ok(Object.isFrozen(M.ICONS), 'ICONS is frozen');
  assert.deepEqual(NEW.map(([f]) => (existsSync(join(PUB, f)) ? statSync(join(PUB, f)).mtimeMs : null)), before, 'the import wrote nothing');
  // A copy in a scratch folder: import and run there, so the files of this tree stay as they are.
  const dir = mkdtempSync(join(tmpdir(), 'app-icons-')); t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'scripts')); mkdirSync(join(dir, 'public')); copyFileSync(SCRIPT, join(dir, 'scripts', 'make-app-icons.mjs'));
  await import(`${pathToFileURL(join(dir, 'scripts', 'make-app-icons.mjs')).href}?import-only`);
  assert.deepEqual(readdirSync(join(dir, 'public')), [], 'importing the copy wrote nothing');
  const run = spawnSync(process.execPath, [join(dir, 'scripts', 'make-app-icons.mjs')], { cwd: dir, encoding: 'utf8' });
  assert.equal(run.status, 0, `run as a program: ${run.stderr}`);
  assert.deepEqual(readdirSync(join(dir, 'public')).sort(), NEW.map(([f]) => f).sort(), 'it wrote the 3 files into public/');
  for (const [f, size, scale] of NEW) assert.ok(readPng(readFileSync(join(dir, 'public', f)), `made ${f}`).rgb.equals(M.pixels(size, scale)), `made ${f}: the pixels of the script`);
});

for (const [file, size, scale] of NEW) {
  test(`APP-T2 s3 ${file} is a real PNG and shows pixels(${size}, ${scale})`, async () => {
    const M = await script();
    assert.ok(existsSync(join(PUB, file)), `public/${file} must exist`);
    const img = readPng(readFileSync(join(PUB, file)), file);
    assert.deepEqual([img.w, img.h], [size, size], `${file}: size`);
    const want = M.pixels(size, scale);
    assert.equal(want.length, size * size * 3, 'pixels() is size*size*3 bytes');
    assert.ok(img.rgb.equals(want), `${file}: the pixels equal pixels(${size}, ${scale}) of the script`);
  });
}

test('APP-T2 s4 the picture: maskable edge, mark, left disc, corners', async () => {
  const mask = readPng(readFileSync(join(PUB, 'app-maskable-512.png')), 'maskable').rgb;
  let blue = 0;
  for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) {
    const c = px(mask, 512, x, y); if (c === BLUE) blue++;
    if (Math.hypot(x + 0.5 - 256, y + 0.5 - 256) > 0.4 * 512) assert.equal(c, WHITE, `maskable (${x},${y}) is outside the safe ring and must be white`);
  }
  assert.ok(blue > 0, 'the maskable icon shows the mark in #0969dd');
  for (const [file, size] of [['app-192.png', 192], ['app-512.png', 512]]) {
    const rgb = readPng(readFileSync(join(PUB, file)), file).rgb;
    assert.equal(px(rgb, size, Math.floor(size * 9 / 32), Math.floor(size * 16 / 32)), BLUE, `${file}: middle of the left disc`);
    for (const [x, y] of [[0, 0], [size - 1, 0], [0, size - 1], [size - 1, size - 1]]) assert.equal(px(rgb, size, x, y), WHITE, `${file}: corner ${x},${y}`);
  }
});

test('APP-T2 s5 png() of the script reads back to the same pixels', async () => {
  const M = await script();
  for (const [size, scale] of [[64, 1], [64, 0.62]]) {
    const rgb = M.pixels(size, scale); const img = readPng(M.png(size, rgb), `png(${size})`);
    assert.deepEqual([img.w, img.h], [size, size]); assert.ok(img.rgb.equals(rgb), `png(${size}, ${scale}) keeps every pixel`);
  }
});

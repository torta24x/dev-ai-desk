// 2027-01-02 (T-0446): draws the icons of the installed app: the mark of public/favicon.svg in its light colours, on a full white square
// (the phone cuts the corners itself). The maskable one is smaller, so that a round cut takes nothing away.
// Run: node scripts/make-app-icons.mjs. It writes the files of ICONS into public/. An import does nothing.
import { realpathSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';

export const ICONS = Object.freeze([
  Object.freeze({ file: 'app-192.png', size: 192, scale: 1 }),
  Object.freeze({ file: 'app-512.png', size: 512, scale: 1 }),
  Object.freeze({ file: 'app-maskable-512.png', size: 512, scale: 0.62 }),
]);

// The mark, on the 32 grid of the svg.
const GRID = 32, MIDDLE = 16, SAMPLES = 4;
const WHITE = [0xff, 0xff, 0xff], BLUE = [0x09, 0x69, 0xdd];
const ROOT = [9, 16], RINGS = [[23, 8.5], [23, 23.5]];
const LINE_HALF = 1.5, DISC_R = 5.5, RING_IN = 2.5, RING_OUT = 5.5;

const toLine = (x, y, [ax, ay], [bx, by]) => {
  const dx = bx - ax, dy = by - ay, t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
};
// The colour of one point: what is drawn last is asked first.
function colourAt(x, y) {
  for (const [cx, cy] of RINGS) {
    const r = Math.hypot(x - cx, y - cy);
    if (r <= RING_OUT) return r >= RING_IN ? BLUE : WHITE;
  }
  if (Math.hypot(x - ROOT[0], y - ROOT[1]) <= DISC_R) return BLUE;
  return RINGS.some((end) => toLine(x, y, ROOT, end) <= LINE_HALF) ? BLUE : WHITE;
}

export function pixels(size, scale) {
  const out = Buffer.alloc(size * size * 3), all = SAMPLES * SAMPLES;
  const at = (pixel, sample) => ((pixel + (sample + 0.5) / SAMPLES) * GRID / size - MIDDLE) / scale + MIDDLE;
  for (let py = 0, o = 0; py < size; py++) for (let px = 0; px < size; px++, o += 3) {
    const sum = [0, 0, 0];
    for (let sy = 0; sy < SAMPLES; sy++) for (let sx = 0; sx < SAMPLES; sx++) {
      const c = colourAt(at(px, sx), at(py, sy));
      for (let i = 0; i < 3; i++) sum[i] += c[i];
    }
    for (let i = 0; i < 3; i++) out[o + i] = Math.round(sum[i] / all);
  }
  return out;
}

const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]), out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
};
export function png(size, rgb) {
  const head = Buffer.alloc(13); // width, height, depth 8, colour type 2 (RGB), then 0, 0, 0
  head.writeUInt32BE(size, 0); head.writeUInt32BE(size, 4); head[8] = 8; head[9] = 2;
  const row = size * 3, raw = Buffer.alloc((row + 1) * size); // the first byte of each row is its filter: 0
  for (let y = 0; y < size; y++) rgb.copy(raw, y * (row + 1) + 1, y * row, (y + 1) * row);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const asProgram = () => { try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } };
if (asProgram()) {
  const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
  for (const { file, size, scale } of ICONS) { writeFileSync(join(dir, file), png(size, pixels(size, scale))); console.log(`public/${file}`); }
}

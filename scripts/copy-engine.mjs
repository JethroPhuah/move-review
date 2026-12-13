// Copies the Stockfish engine (lite, single-threaded WASM build) into public/engine
// and draws the extension icons as PNG files, so the build needs no extra tools.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'node_modules', 'stockfish', 'bin');
const dest = path.join(root, 'public', 'engine');
fs.mkdirSync(dest, { recursive: true });
for (const f of ['stockfish-19-lite-single.js', 'stockfish-19-lite-single.wasm']) {
  fs.copyFileSync(path.join(src, f), path.join(dest, f));
}
fs.copyFileSync(path.join(root, 'node_modules', 'stockfish', 'Copying.txt'), path.join(dest, 'STOCKFISH-LICENSE.txt'));

// ---- tiny PNG writer ----
const crcTable = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, pixel) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = pixel(x / size, y / size, size);
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; raw[o + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
// Icon: rounded green tile with a 2x2 board and a teal "brilliant" dot.
function icon(u, v) {
  const r = 0.18;
  const cx = Math.min(Math.max(u, r), 1 - r);
  const cy = Math.min(Math.max(v, r), 1 - r);
  if ((u - cx) ** 2 + (v - cy) ** 2 > r * r) return [0, 0, 0, 0];
  const inBoard = u > 0.16 && u < 0.84 && v > 0.16 && v < 0.84;
  const dot = (u - 0.74) ** 2 + (v - 0.74) ** 2 < 0.2 ** 2;
  if (dot) {
    const ring = (u - 0.74) ** 2 + (v - 0.74) ** 2 > 0.16 ** 2;
    return ring ? [255, 255, 255, 255] : [27, 172, 166, 255];
  }
  if (inBoard) {
    const light = (Math.floor((u - 0.16) / 0.34) + Math.floor((v - 0.16) / 0.34)) % 2 === 0;
    return light ? [235, 236, 208, 255] : [119, 149, 86, 255];
  }
  return [49, 46, 43, 255];
}
const iconDir = path.join(root, 'public', 'icons');
fs.mkdirSync(iconDir, { recursive: true });
for (const s of [16, 32, 48, 128, 180, 192, 512]) fs.writeFileSync(path.join(iconDir, `icon-${s}.png`), png(s, icon));
// Full-bleed version for phones that crop icons into circles or rounded squares.
function maskable(u, v) {
  const p = icon(0.1 + u * 0.8, 0.1 + v * 0.8);
  return p[3] === 0 ? [49, 46, 43, 255] : p;
}
fs.writeFileSync(path.join(iconDir, 'icon-maskable-512.png'), png(512, maskable));
console.log('engine and icons ready');

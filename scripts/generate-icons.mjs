import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(__dirname, '../public/icons');
fs.mkdirSync(outDir, { recursive: true });

// CRC32 table for valid PNG chunks
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function distToSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const c1 = vx * wx + vy * wy;
  if (c1 <= 0) return Math.hypot(px - ax, py - ay);
  const c2 = vx * vx + vy * vy;
  if (c2 <= c1) return Math.hypot(px - bx, py - by);
  const b = c1 / c2;
  return Math.hypot(px - (ax + b * vx), py - (ay + b * vy));
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function renderIcon(size) {
  const buf = Buffer.alloc(size * size * 4);
  const samples = 4; // 4x4 supersampling for smooth anti-aliasing

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let rAcc = 0;
      let gAcc = 0;
      let bAcc = 0;
      let aAcc = 0;

      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const u = (x + (sx + 0.5) / samples) / size; // 0..1
          const v = (y + (sy + 0.5) / samples) / size; // 0..1

          // Classic rounded square card in Google Blue (#4285f4) with subtle deeper bottom flap
          const margin = 0.06;
          const rad = 0.18;
          const qx = Math.abs(u - 0.5) - (0.5 - margin - rad);
          const qy = Math.abs(v - 0.5) - (0.5 - margin - rad);
          const sd = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rad;

          if (sd > 0) continue;

          // Base classic Inbox blue (#4285f4)
          let r = 66;
          let g = 133;
          let b = 244;

          // Subtle darker bottom envelope fold (#3367d6)
          const foldLine = 0.36 + Math.abs(u - 0.5) * 0.48;
          if (v > foldLine) {
            r = 51;
            g = 103;
            b = 214;
          }

          // Crisp white check mark (Google Inbox signature)
          const d1 = distToSegment(u, v, 0.27, 0.53, 0.43, 0.69);
          const d2 = distToSegment(u, v, 0.43, 0.69, 0.74, 0.35);
          const checkDist = Math.min(d1, d2);
          const stroke = 0.068;

          if (checkDist <= stroke) {
            r = 255;
            g = 255;
            b = 255;
          } else if (checkDist <= stroke + 0.025 && v > 0.45) {
            // Subtle shadow under check mark
            r = Math.round(r * 0.85);
            g = Math.round(g * 0.85);
            b = Math.round(b * 0.85);
          }

          rAcc += r;
          gAcc += g;
          bAcc += b;
          aAcc += 255;
        }
      }

      const n = samples * samples;
      const idx = (y * size + x) * 4;
      const a = Math.round(aAcc / n);
      if (a > 0) {
        buf[idx] = clamp(Math.round(rAcc / (aAcc / 255)), 0, 255);
        buf[idx + 1] = clamp(Math.round(gAcc / (aAcc / 255)), 0, 255);
        buf[idx + 2] = clamp(Math.round(bAcc / (aAcc / 255)), 0, 255);
        buf[idx + 3] = a;
      }
    }
  }
  return encodePng(size, size, buf);
}

for (const size of [16, 48, 128]) {
  fs.writeFileSync(path.join(outDir, `icon${size}.png`), renderIcon(size));
}
console.log('[Inbox Classic] Generated icons: 16, 48, 128');

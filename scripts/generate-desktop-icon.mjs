import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

/**
 * Generates a crisp 512x512 PNG of the blue Alokasi app icon (white rounded square
 * with the #119EFF / #53B9FF geometric mark) using pure Node.js (zero native deps),
 * ready for `npx @tauri-apps/cli icon src-tauri/icons/app-icon.png`.
 */

const SIZE = 512;
const outPath = path.join(process.cwd(), "src-tauri", "icons", "app-icon.png");

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function pointInRoundedRect(x, y, size, radius) {
  const cx = Math.max(radius, Math.min(size - radius, x));
  const cy = Math.max(radius, Math.min(size - radius, y));
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= radius * radius;
}

// Rotated rectangle helper in normalized 0..24 logo coordinates
function inBlueBar(u, v, centerU, centerV, halfLen, halfThick) {
  // 45-degree rotated coordinates
  const du = u - centerU;
  const dv = v - centerV;
  const rotX = (du + dv) * Math.SQRT1_2;
  const rotY = (-du + dv) * Math.SQRT1_2;
  return Math.abs(rotX) <= halfLen && Math.abs(rotY) <= halfThick;
}

const raw = Buffer.alloc(SIZE * (1 + SIZE * 4));
const cornerR = 112;

for (let y = 0; y < SIZE; y++) {
  const rowStart = y * (1 + SIZE * 4);
  raw[rowStart] = 0; // filter type None
  for (let x = 0; x < SIZE; x++) {
    const px = rowStart + 1 + x * 4;
    if (!pointInRoundedRect(x + 0.5, y + 0.5, SIZE, cornerR)) {
      raw[px] = 0;
      raw[px + 1] = 0;
      raw[px + 2] = 0;
      raw[px + 3] = 0;
      continue;
    }

    // White rounded background
    let r = 255;
    let g = 255;
    let b = 255;

    // Map pixel to 0..24 icon space centered with padding
    const pad = 96;
    const u = ((x - pad) / (SIZE - pad * 2)) * 24;
    const v = ((y - pad) / (SIZE - pad * 2)) * 24;

    if (u >= 0 && u <= 24 && v >= 0 && v <= 24) {
      // Lower-left deeper blue (#119EFF) bar + lead
      const inDarkMain = inBlueBar(u, v, 9.45, 14.55, 10.75, 2.62);
      const inDarkLead = inBlueBar(u, v, 4.9, 19.1, 4.4, 2.62);
      // Upper-right lighter blue (#53B9FF) bar + lead
      const inLightMain = inBlueBar(u, v, 14.55, 9.45, 10.75, 2.62);
      const inLightLead = inBlueBar(u, v, 19.1, 4.9, 4.4, 2.62);

      if (inDarkMain || inDarkLead) {
        r = 0x11;
        g = 0x9e;
        b = 0xff;
      } else if (inLightMain || inLightLead) {
        r = 0x53;
        g = 0xb9;
        b = 0xff;
      }
    }

    raw[px] = r;
    raw[px + 1] = g;
    raw[px + 2] = b;
    raw[px + 3] = 255;
  }
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0);
ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // RGBA
ihdr[10] = 0;
ihdr[11] = 0;
ihdr[12] = 0;

const idat = zlib.deflateSync(raw, { level: 9 });
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  makeChunk("IHDR", ihdr),
  makeChunk("IDAT", idat),
  makeChunk("IEND", Buffer.alloc(0)),
]);

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, png);
console.log(`[generate-desktop-icon] Wrote ${outPath} (${png.length} bytes)`);

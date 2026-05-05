"use strict";

/**
 * Generates simple solid-color PNG icons with a single letter "S" rendered
 * by drawing pixels manually (no external deps). Produces 16x16, 48x48, 128x128.
 *
 * Run once with: node generate-icons.cjs
 */

const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

// Brand color (indigo) and white text.
const BG = [79, 70, 229]; // #4F46E5
const FG = [255, 255, 255];

// Simple 5x7 pixel font for the letter "S".
// Each row is 5 bits, top to bottom.
const FONT_S = [
  0b01111,
  0b10000,
  0b10000,
  0b01110,
  0b00001,
  0b00001,
  0b11110,
];

function makeImage(size) {
  const w = size;
  const h = size;
  const pixels = new Uint8ClampedArray(w * h * 4);

  // Fill background.
  for (let i = 0; i < w * h; i++) {
    pixels[i * 4 + 0] = BG[0];
    pixels[i * 4 + 1] = BG[1];
    pixels[i * 4 + 2] = BG[2];
    pixels[i * 4 + 3] = 255;
  }

  // Draw a centered "S" scaled to roughly 60% of the canvas.
  const fontW = 5;
  const fontH = 7;
  const scale = Math.max(1, Math.floor((size * 0.6) / fontH));
  const drawW = fontW * scale;
  const drawH = fontH * scale;
  const offX = Math.floor((w - drawW) / 2);
  const offY = Math.floor((h - drawH) / 2);

  for (let row = 0; row < fontH; row++) {
    const bits = FONT_S[row];
    for (let col = 0; col < fontW; col++) {
      const on = (bits >> (fontW - 1 - col)) & 1;
      if (!on) continue;
      for (let dy = 0; dy < scale; dy++) {
        for (let dx = 0; dx < scale; dx++) {
          const x = offX + col * scale + dx;
          const y = offY + row * scale + dy;
          if (x < 0 || y < 0 || x >= w || y >= h) continue;
          const idx = (y * w + x) * 4;
          pixels[idx + 0] = FG[0];
          pixels[idx + 1] = FG[1];
          pixels[idx + 2] = FG[2];
          pixels[idx + 3] = 255;
        }
      }
    }
  }

  return encodePng(pixels, w, h);
}

function encodePng(pixels, w, h) {
  // Build raw bytes with filter byte 0 per row.
  const rowBytes = w * 4;
  const raw = Buffer.alloc((rowBytes + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (rowBytes + 1)] = 0; // filter: None
    Buffer.from(pixels.buffer, pixels.byteOffset + y * rowBytes, rowBytes).copy(
      raw,
      y * (rowBytes + 1) + 1,
    );
  }
  const compressed = zlib.deflateSync(raw);

  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    sig,
    chunk("IHDR", ihdr),
    chunk("IDAT", compressed),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])) >>> 0, 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

const outDir = __dirname;
for (const size of [16, 48, 128]) {
  const png = makeImage(size);
  fs.writeFileSync(path.join(outDir, `icon${size}.png`), png);
  console.log(`wrote icon${size}.png (${png.length} bytes)`);
}

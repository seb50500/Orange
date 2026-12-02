const zlib = require('zlib');
const fs = require('fs');

function crc32(buf) {
  let table = crc32.table;
  if (!table) {
    table = crc32.table = [];
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) crc = table[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function png(size, pixelFn) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = pixelFn(x, y, size);
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; raw[o + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

function insideRoundedRect(x, y, s, radius, inset = 0) {
  const min = inset, max = s - inset;
  if (x < min || x >= max || y < min || y >= max) return false;
  const cx = Math.max(min + radius, Math.min(x, max - 1 - radius));
  const cy = Math.max(min + radius, Math.min(y, max - 1 - radius));
  return (x - cx) ** 2 + (y - cy) ** 2 <= radius * radius || (x >= min + radius && x < max - radius) || (y >= min + radius && y < max - radius);
}

function icon(size) {
  return png(size, (x, y, s) => {
    const u = s / 512;
    if (!insideRoundedRect(x, y, s, 96 * u)) return [0, 0, 0, 0];
    const white = [255, 255, 255, 255];
    const teal = [15, 118, 110, 255];
    // couvercle de caisse
    const lidTop = 150 * u, lidBottom = 200 * u;
    if (y >= lidTop && y < lidBottom && x >= 116 * u && x < 396 * u) return white;
    // corps de caisse
    const bodyTop = 216 * u, bodyBottom = 380 * u;
    if (x >= 130 * u && x < 382 * u && y >= bodyTop && y < bodyBottom) {
      // fente verticale centrale
      if (x >= 240 * u && x < 272 * u && y >= bodyTop && y < 280 * u) return teal;
      return white;
    }
    // sangle horizontale
    if (x >= 116 * u && x < 396 * u && y >= 300 * u && y < 330 * u) return white;
    return teal;
  });
}

fs.writeFileSync('public/icons/icon-192.png', icon(192));
fs.writeFileSync('public/icons/icon-512.png', icon(512));
console.log('Icônes générées.');

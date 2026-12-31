// Gera os ícones PWA (PNG + SVG) com o símbolo do LinesFit (halter de linhas), sem dependências.
// Uso: node scripts/gen-icons.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');
mkdirSync(out, { recursive: true });

// Mesmo desenho do BrandMark (32×32), antes de girar -45°
const LINES = [[5, 13.6, 5, 18.4], [9.7, 9.8, 9.7, 22.2], [22.3, 9.8, 22.3, 22.2], [27, 13.6, 27, 18.4], [9.7, 16, 22.3, 16]];
const D = LINES.map(([x1, y1, x2, y2]) => `M${x1} ${y1}L${x2} ${y2}`).join('');
const FROM = [139, 124, 255], TO = [79, 220, 255], BG = [11, 18, 32];

function distLine(px, py, [x1, y1, x2, y2]) {
  const dx = x2 - x1, dy = y2 - y1;
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x1 + t * dx - px, y1 + t * dy - py);
}
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

function render(size, { maskable = false } = {}) {
  const px = new Uint8Array(size * size * 4);
  const pad = maskable ? 0.1 : 0; // zona segura para maskable
  const SS = 3;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let acc = [0, 0, 0], alpha = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const fx = (x + (sx + 0.5) / SS) / size, fy = (y + (sy + 0.5) / SS) / size;
        // fundo: maskable = sangria total; normal = quadrado arredondado
        let inBg = true;
        if (!maskable) {
          const r = 0.25, cx = Math.min(Math.max(fx, r), 1 - r), cy = Math.min(Math.max(fy, r), 1 - r);
          inBg = Math.hypot(fx - cx, fy - cy) <= r;
        }
        if (!inBg) continue;
        const u = (fx - pad) / (1 - 2 * pad) * 32 - 16, v = (fy - pad) / (1 - 2 * pad) * 32 - 16;
        const x0 = 16 + (u - v) * Math.SQRT1_2, y0 = 16 + (u + v) * Math.SQRT1_2; // desfaz o giro
        const on = LINES.some((l) => distLine(x0, y0, l) <= 1.5);
        const c = on ? mix(FROM, TO, Math.max(0, Math.min(1, (x0 - 5) / 22))) : BG;
        acc = acc.map((a, i) => a + c[i]);
        alpha += 1;
      }
      const n = SS * SS;
      const o = (y * size + x) * 4;
      if (alpha) { px[o] = acc[0] / alpha; px[o + 1] = acc[1] / alpha; px[o + 2] = acc[2] / alpha; }
      px[o + 3] = Math.round((alpha / n) * 255);
    }
  }
  return png(size, px);
}

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, rgba) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    Buffer.from(rgba.buffer, y * size * 4, size * 4).copy(raw, y * (size * 4 + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

writeFileSync(join(out, 'icon-192.png'), render(192));
writeFileSync(join(out, 'icon-512.png'), render(512));
writeFileSync(join(out, 'icon-maskable-512.png'), render(512, { maskable: true }));
writeFileSync(join(out, 'apple-touch-icon.png'), render(180, { maskable: true }));
writeFileSync(join(out, 'icon.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="5" y1="16" x2="27" y2="16"><stop offset="0" stop-color="#8B7CFF"/><stop offset="1" stop-color="#4FDCFF"/></linearGradient></defs><rect width="32" height="32" rx="8" fill="#0B1220"/><path transform="rotate(-45 16 16)" d="${D}" fill="none" stroke="url(#g)" stroke-width="3" stroke-linecap="round"/></svg>\n`);
console.log('ícones gerados em', out);

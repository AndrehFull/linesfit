// Gera os ícones PWA (PNG + SVG) com o símbolo de linhas do LinesFit, sem dependências.
// Uso: node scripts/gen-icons.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');
mkdirSync(out, { recursive: true });

const cubic = (p0, p1, p2, p3, n = 24) => Array.from({ length: n + 1 }, (_, i) => {
  const t = i / n, u = 1 - t;
  return [0, 1].map((k) => u * u * u * p0[k] + 3 * u * u * t * p1[k] + 3 * u * t * t * p2[k] + t * t * t * p3[k]);
});
// Caminhos no espaço 32×32 (mesmos do BrandMark)
const main = [...cubic([6, 22], [10, 22], [11, 17], [15, 17]), ...cubic([15, 17], [19, 17], [19, 20], [26, 9]).slice(1)];
const second = [...cubic([6, 26], [10, 26], [12, 23], [16, 23]), ...cubic([16, 23], [21, 23], [21, 24], [26, 19]).slice(1)];

function distSeg(px, py, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  const x = a[0] + t * dx - px, y = a[1] + t * dy - py;
  return { d: Math.hypot(x, y), t };
}
function distPath(px, py, pts) {
  let best = Infinity, along = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const r = distSeg(px, py, pts[i], pts[i + 1]);
    if (r.d < best) { best = r.d; along = (i + r.t) / (pts.length - 1); }
  }
  return { d: best, along };
}
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const over = (dst, src, a) => dst.map((v, i) => v * (1 - a) + src[i] * a);

function render(size, { maskable = false } = {}) {
  const px = new Uint8Array(size * size * 4);
  const pad = maskable ? 0.2 : 0.06; // zona segura para maskable
  const SS = 3;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let acc = [0, 0, 0], alpha = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const fx = (x + (sx + 0.5) / SS) / size, fy = (y + (sy + 0.5) / SS) / size;
        // fundo: maskable = sangria total; normal = quadrado arredondado
        let inBg = true;
        if (!maskable) {
          const r = 0.22, cx = Math.min(Math.max(fx, r), 1 - r), cy = Math.min(Math.max(fy, r), 1 - r);
          inBg = Math.hypot(fx - cx, fy - cy) <= r;
        }
        if (!inBg) continue;
        let c = mix([5, 7, 13], [12, 20, 38], Math.hypot(fx - 0.7, fy - 0.2));
        // glow
        const u = (fx - pad) / (1 - 2 * pad) * 32, v = (fy - pad) / (1 - 2 * pad) * 32;
        const m = distPath(u, v, main), s2 = distPath(u, v, second);
        const glow = Math.exp(-((m.d / 3.2) ** 2)) * 0.35;
        c = over(c, [61, 224, 255], glow);
        if (s2.d < 0.8) c = over(c, [61, 224, 255], 0.45);
        if (m.d < 1.25) c = over(c, mix([139, 124, 255], [61, 224, 255], m.along), 1);
        if (Math.hypot(u - 26, v - 9) < 2.3) c = [61, 224, 255];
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
writeFileSync(join(out, 'icon.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><defs><linearGradient id="g" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#8B7CFF"/><stop offset="1" stop-color="#3DE0FF"/></linearGradient></defs><rect width="32" height="32" rx="7" fill="#05070D"/><path d="M6 26c4 0 6-3 10-3s5 1 10-4" fill="none" stroke="#3DE0FF" stroke-opacity=".45" stroke-width="1.6" stroke-linecap="round"/><path d="M6 22c4 0 5-5 9-5s4 3 11-8" fill="none" stroke="url(#g)" stroke-width="2.4" stroke-linecap="round"/><circle cx="26" cy="9" r="2.2" fill="#3DE0FF"/></svg>\n`);
console.log('ícones gerados em', out);

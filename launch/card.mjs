// The picture for one of the pigeon's coins: the picture it chose and the name it typed, in its own computer's pixels.
import { createHash } from 'node:crypto';
import { crc32, deflateSync } from 'node:zlib';
import { glyph, widthOf } from '../core/font.js';
import { PALETTE } from '../core/desktop.js';
import { PICTURES } from '../core/pictures.js';

const BACK = ['#04412f', '#bd5420', '#1d4e89', '#6b2d5c', '#8a6d1f', '#0f6b6b', '#7a2e2e', '#34406b'], rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const N = 96, SCALE = 8; // drawn 96 pixels square, saved at 768

export function card(name, picture) {
  const back = rgb(BACK[createHash('sha256').update(name).digest()[0] % BACK.length]), px = new Uint8Array(N * N * 3), put = (x, y, c) => { if (x >= 0 && y >= 0 && x < N && y < N) px.set(c, (y * N + x) * 3); };
  for (let i = 0; i < N * N; i += 1) px.set(back, i * 3);
  const art = PICTURES[picture].px, own = picture === 0, x0 = (N - 60) >> 1; // its own picture sits straight on the colour, photographs keep their frame
  for (let y = 0; y < 60; y += 1) for (let x = 0; x < 60; x += 1) { const c = art[y * 60 + x]; if (!(own && c !== 1)) put(x0 + x, 8 + y, rgb(PALETTE[c])); }
  const s = widthOf(name, 2) <= N - 8 ? 2 : 1, y0 = s === 2 ? 75 : 79; let x = (N - widthOf(name, s)) >> 1;
  for (const ch of name) { const g = glyph(ch); g.forEach((col, i) => { for (let j = 0; j < 8; j += 1) if ((col >> j) & 1) for (let a = 0; a < s; a += 1) for (let b = 0; b < s; b += 1) put(x + i * s + a, y0 + j * s + b, rgb('#f7f6f0')); }); x += (g.length + 1) * s; }
  const W = N * SCALE, raw = Buffer.alloc((W * 3 + 1) * W);
  for (let y = 0; y < W; y += 1) for (let i = 0; i < W; i += 1) { const k = (((y / SCALE) | 0) * N + ((i / SCALE) | 0)) * 3, o = y * (W * 3 + 1) + 1 + i * 3; raw[o] = px[k]; raw[o + 1] = px[k + 1]; raw[o + 2] = px[k + 2]; }
  const word = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0); return b; }, chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type), data]); return Buffer.concat([word(data.length), body, word(crc32(body))]); };
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', Buffer.concat([word(W), word(W), Buffer.from([8, 2, 0, 0, 0])])), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

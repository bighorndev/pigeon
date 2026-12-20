// What the pigeon sees and how it chooses. Two small networks read pixels: one reads the whole screen and the place that
// last changed, the other reads the patch around a shape. Their match is one number: how much grain it expects for
// pecking that shape now.
import { W, H, LIGHT } from './desktop.js';
import { exp, sha256 } from './num.js';

export const VIEW = 30 * 20 + 48 * 10, PATCH = 18 * 14 + 2, JOIN = 32;
export const SIZES = { screen1: [VIEW, 64], screen2: [64, JOIN], shape1: [PATCH, 48], shape2: [48, JOIN], habit: [2, 1] };

const BLANK = LIGHT[1]; // white paper counts as nothing to see, so marks on it stand out
const grey = (px, x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : LIGHT[px[y * W + x]]);
const pair = (px, x, y) => (grey(px, x, y) + grey(px, x + 1, y) + grey(px, x, y + 1) + grey(px, x + 1, y + 1)) / 4;
/** The screen at a glance (12-pixel squares), and a sharper look at wherever it last changed. */
export function look(px, at, out = new Float64Array(VIEW)) {
  let n = 0;
  for (let j = 0; j < 20; j += 1) for (let i = 0; i < 30; i += 1) {
    let s = 0;
    for (let y = 0; y < 12; y += 2) for (let x = 0; x < 12; x += 2) s += LIGHT[px[(j * 12 + y) * W + i * 12 + x]];
    out[n] = (s / 36 - BLANK) * 1.5; n += 1;
  }
  const x0 = (Math.floor(at.x) - 48) & ~1, y0 = (Math.floor(at.y) - 10) & ~1; // even, so letters always fall on the same grid
  for (let j = 0; j < 10; j += 1) for (let i = 0; i < 48; i += 1) { out[n] = (pair(px, x0 + i * 2, y0 + j * 2) - BLANK) * 1.5; n += 1; }
  return out;
}
/** The pixels around one shape, and where on the screen it is. */
export function glance(px, shape, out = new Float64Array(PATCH)) {
  const x0 = Math.floor(shape.x) - 19, y0 = Math.floor(shape.y) - 15; let n = 0;
  for (let j = 0; j < 14; j += 1) for (let i = 0; i < 18; i += 1) { out[n] = (pair(px, x0 + i * 2, y0 + j * 2) - BLANK) * 1.5; n += 1; }
  out[n] = shape.x / W - 0.5; out[n + 1] = shape.y / H - 0.5;
  return out;
}
/** The middle of the part of the screen that changed, or null. */
export function changed(before, after) {
  let x0 = W, x1 = -1, y0 = H, y1 = -1;
  for (let y = 0; y < H; y += 1) for (let x = 0, r = y * W; x < W; x += 1) if (before[r + x] !== after[r + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return x1 < 0 ? null : { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
}

/** Which inputs are not zero. Most of a screen is blank, and skipping a zero changes nothing in the sum. */
export function marks(x) { const at = new Int32Array(x.length); let n = 0; for (let i = 0; i < x.length; i += 1) if (x[i] !== 0) { at[n] = i; n += 1; } return at.subarray(0, n); }
export const LEAK = 0.1; // a unit below zero still passes a tenth, so none of them can go dead
/** One dense layer: weights row by row, then biases. */
export function dense(w, [nIn, nOut], x, relu, on = marks(x)) {
  const y = new Float64Array(nOut), n = on.length;
  for (let o = 0; o < nOut; o += 1) { let s = w[nIn * nOut + o]; const r = o * nIn; for (let k = 0; k < n; k += 1) s += w[r + on[k]] * x[on[k]]; y[o] = relu && s < 0 ? s * LEAK : s; }
  return y;
}
const bytes = (b64) => { if (typeof atob !== 'function') return new Int8Array(Buffer.from(b64, 'base64')); const s = atob(b64), v = new Int8Array(s.length); for (let i = 0; i < s.length; i += 1) v[i] = (s.charCodeAt(i) << 24) >> 24; return v; };
export class Brain {
  constructor(layers) { this.w = layers; this.seen = new Map(); }
  /** Weights are kept as signed bytes with one scale per layer. */
  static load(file) {
    const b = new Brain(Object.fromEntries(Object.entries(file.layers).map(([k, l]) => [k, Float64Array.from(bytes(l.data), (n) => n * l.scale)])));
    b.hash = sha256(Object.entries(file.layers).map(([k, l]) => `${k}:${l.scale}:${l.data}`).join('|'));
    return b;
  }
  screen(view) { const h = dense(this.w.screen1, SIZES.screen1, view, true); return { h, out: dense(this.w.screen2, SIZES.screen2, h, false) }; }
  shape(patch) { const h = dense(this.w.shape1, SIZES.shape1, patch, true); return { h, out: dense(this.w.shape2, SIZES.shape2, h, false) }; }
  /** Grain expected from each shape. `stale`: how often it was pecked lately for nothing. `far`: 0 here, 1 a screen away. */
  judge(px, at, shapes, stale, far) {
    const s = this.screen(look(px, at)), each = shapes.map((q) => this.shape(glance(px, q))), [a, b, c] = this.w.habit;
    const worth = each.map((e, i) => { let v = c + a * stale[i] + b * far[i]; for (let k = 0; k < JOIN; k += 1) v += s.out[k] * e.out[k]; return v; });
    return { s, each, worth };
  }
}
/** Chances in proportion to exp(worth / heat). */
export function odds(worth, heat) {
  let top = -1e9; for (const v of worth) if (v > top) top = v;
  const p = worth.map((v) => exp((v - top) / heat)); let sum = 0; for (const v of p) sum += v;
  return p.map((v) => v / sum);
}

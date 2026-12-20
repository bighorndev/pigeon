// Arithmetic that gives the same bits in every browser and in Node. Math.sin, Math.exp and friends may differ between
// engines, and one different bit would send the replayed pigeon somewhere else, so only + - * / and sqrt are used here.
export const PI = 3.141592653589793;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const ease = (t) => t * t * (3 - 2 * t);
export const hyp = (x, y) => Math.sqrt(x * x + y * y);

/** An angle into -PI..PI. */
export function wrap(a) { while (a > PI) a -= 2 * PI; while (a <= -PI) a += 2 * PI; return a; }
export function sin(a) {
  let x = wrap(a);
  if (x > PI / 2) x = PI - x; else if (x < -PI / 2) x = -PI - x;
  const s = x * x;
  return x * (1 + s * (-1 / 6 + s * (1 / 120 + s * (-1 / 5040 + s * (1 / 362880 - s / 39916800)))));
}
export const cos = (a) => sin(a + PI / 2);
export function atan2(y, x) {
  if (x === 0 && y === 0) return 0;
  const ax = x < 0 ? -x : x, ay = y < 0 ? -y : y, big = ax > ay ? ax : ay, small = ax > ay ? ay : ax;
  let t = small / big, k = 0;
  if (t > 0.41421356237309503) { t = (t - 1) / (t + 1); k = PI / 4; } // keeps the series short
  const s = t * t;
  let r = k + t * (1 + s * (-1 / 3 + s * (1 / 5 + s * (-1 / 7 + s * (1 / 9 + s * (-1 / 11 + s * (1 / 13 - s / 15)))))));
  if (ay > ax) r = PI / 2 - r;
  if (x < 0) r = PI - r;
  return y < 0 ? -r : r;
}
export function exp(x) {
  if (x < -40) return 0;
  let k = 0, v = x;
  while (v > 0.5 || v < -0.5) { v *= 0.5; k += 1; }
  let r = 1 + v * (1 + v * (1 / 2 + v * (1 / 6 + v * (1 / 24 + v * (1 / 120 + v * (1 / 720 + v / 5040))))));
  while (k > 0) { r *= r; k -= 1; }
  return r;
}

/* ------------------------------------------------------------------ SHA-256, the same everywhere and without waiting */
const K = new Uint32Array(64);
{ // the constants are the cube roots of the first 64 primes
  const cubeRootBits = (p) => { const t = BigInt(p) << 96n; let lo = 0n, hi = 1n << 40n; while (lo < hi) { const m = (lo + hi + 1n) >> 1n; if (m * m * m <= t) lo = m; else hi = m - 1n; } return Number(lo & 0xffffffffn); };
  for (let n = 2, i = 0; i < 64; n += 1) { let prime = true; for (let d = 2; d * d <= n; d += 1) if (n % d === 0) { prime = false; break; } if (prime) { K[i] = cubeRootBits(n); i += 1; } }
}
const enc = new TextEncoder();
const rot = (x, n) => (x >>> n) | (x << (32 - n));
export function sha256(input) {
  const m = typeof input === 'string' ? enc.encode(input) : input;
  const h = Uint32Array.of(0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19);
  const len = ((m.length + 9 + 63) >> 6) << 6, b = new Uint8Array(len), v = new DataView(b.buffer), w = new Uint32Array(64);
  b.set(m); b[m.length] = 0x80;
  v.setUint32(len - 8, Math.floor(m.length / 0x20000000)); v.setUint32(len - 4, (m.length << 3) >>> 0);
  for (let o = 0; o < len; o += 64) {
    for (let i = 0; i < 16; i += 1) w[i] = v.getUint32(o + i * 4);
    for (let i = 16; i < 64; i += 1) { const x = w[i - 15], y = w[i - 2]; w[i] = w[i - 16] + (rot(x, 7) ^ rot(x, 18) ^ (x >>> 3)) + w[i - 7] + (rot(y, 17) ^ rot(y, 19) ^ (y >>> 10)); }
    let [a, c, d, e, f, g, j, k] = h;
    for (let i = 0; i < 64; i += 1) {
      const t1 = (k + (rot(f, 6) ^ rot(f, 11) ^ rot(f, 25)) + ((f & g) ^ (~f & j)) + K[i] + w[i]) | 0;
      const t2 = ((rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & c) ^ (a & d) ^ (c & d))) | 0;
      k = j; j = g; g = f; f = (e + t1) | 0; e = d; d = c; c = a; a = (t1 + t2) | 0;
    }
    h[0] += a; h[1] += c; h[2] += d; h[3] += e; h[4] += f; h[5] += g; h[6] += j; h[7] += k;
  }
  return Array.from(h, (x) => x.toString(16).padStart(8, '0')).join('');
}

/** Random numbers from a string (sfc32), the same list for the same string. */
export function chance(seed) {
  const h = sha256(seed);
  let [a, b, c, d] = [0, 8, 16, 24].map((i) => parseInt(h.slice(i, i + 8), 16) | 0);
  const next = () => { const t = (((a + b) | 0) + d) | 0; d = (d + 1) | 0; a = b ^ (b >>> 9); b = (c + (c << 3)) | 0; c = (c << 21) | (c >>> 11); c = (c + t) | 0; return (t >>> 0) / 4294967296; };
  for (let i = 0; i < 12; i += 1) next();
  return { next, range: (lo, hi) => lo + (hi - lo) * next(), bell: () => { let s = 0; for (let i = 0; i < 12; i += 1) s += next(); return s - 6; } };
}

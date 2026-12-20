// Teaches the pigeon by shaping, the way B. F. Skinner taught real ones: it pecks, and grain comes when a peck brought
// the launch one step closer. Nobody tells it what a button, a letter or a wallet is. The networks learn one thing: the
// grain to expect from pecking a shape, given the pixels they can see.
// Practice is in trials. A screen is held still while it tries 16 different things there, each with grain or nothing.
// Then one of its own pecks that did something is kept, and the next trial starts from the screen that made.
//   node train/train.mjs [--pecks 400000] [--rate 0.002] [--to data]     writes brain.json and training.json
import os from 'node:os';
import { mkdirSync, writeFileSync } from 'node:fs';
import { Brain, LEAK, SIZES, JOIN, glance, look, marks } from '../core/brain.js';
import { NAME, W, answered, left, peck } from '../core/desktop.js';
import { chance, hyp } from '../core/num.js';
import { HEAT } from '../core/world.js';
import { CAP, Sitting } from './sitting.mjs';

os.setPriority(19); // leave the computer to whoever is using it
const opt = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const PECKS = Number(opt('pecks', 400_000)), TRIES = 16, RATE = Number(opt('rate', 0.002)), TO = new URL(`../${opt('to', 'data')}/`, import.meta.url);
mkdirSync(TO, { recursive: true });
const luck = chance('train-1'), bell = luck.bell;
const layers = Object.fromEntries(Object.entries(SIZES).map(([k, [i, o]]) => {
  const n = i * o + (k === 'habit' ? 1 : o), w = new Float64Array(n);
  if (k !== 'habit') for (let j = 0; j < i * o; j += 1) w[j] = bell() * Math.sqrt((k.endsWith('1') ? 2 : 0.6) / i);
  return [k, w];
}));
layers.habit[0] = -0.9; // not learned: a peck that did nothing makes that spot less interesting until the screen changes
const brain = new Brain(layers);

/* ---------------------------------------------------------------- learning: one squared error, Adam, plain loops */
const m = {}, v = {}, g = {}; let step = 0;
for (const k in layers) { m[k] = new Float64Array(layers[k].length); v[k] = new Float64Array(layers[k].length); g[k] = new Float64Array(layers[k].length); }
function back(k, x, dy, on = marks(x)) { // gradient of one dense layer; returns the gradient at its input
  const [nIn, nOut] = SIZES[k], w = layers[k], gw = g[k], dx = new Float64Array(nIn);
  for (let o = 0; o < nOut; o += 1) { const d = dy[o]; if (!d) continue; const r = o * nIn; gw[nIn * nOut + o] += d; if (k.endsWith('1')) for (let n = 0; n < on.length; n += 1) gw[r + on[n]] += d * x[on[n]]; else for (let i = 0; i < nIn; i += 1) { gw[r + i] += d * x[i]; dx[i] += d * w[r + i]; } }
  return dx;
}
function learn(batch, rate) { // a batch of trials: the screen is read once, and every try on it counts
  for (const k in g) g[k].fill(0);
  const total = batch.reduce((a, e) => a + e.tries.length, 0), [, b, c] = layers.habit; let loss = 0;
  for (const e of batch) {
    const on = marks(e.view), s = brain.screen(e.view), ds = new Float64Array(JOIN); e.off = 0;
    for (const q of e.tries) {
      const z = brain.shape(q.patch); let y = c + b * q.far; for (let i = 0; i < JOIN; i += 1) y += s.out[i] * z.out[i];
      const d = (y - q.r) * (q.r ? 4 : 1) / total; loss += (y - q.r) ** 2 / total; e.off = Math.max(e.off, Math.abs(y - q.r));
      g.habit[1] += d * q.far; g.habit[2] += d;
      for (let i = 0; i < JOIN; i += 1) ds[i] += d * z.out[i];
      const dq = back('shape2', z.h, s.out.map((o) => o * d)); back('shape1', q.patch, dq.map((o, i) => (z.h[i] > 0 ? o : o * LEAK)));
    }
    const dh = back('screen2', s.h, ds); back('screen1', e.view, dh.map((o, i) => (s.h[i] > 0 ? o : o * LEAK)), on);
  }
  step += 1;
  const c1 = 1 - 0.9 ** step, c2 = 1 - 0.999 ** step;
  for (const k in layers) { const w = layers[k], gw = g[k], mk = m[k], vk = v[k], size = rate * (k === 'screen1' ? 0.12 : k === 'shape1' ? 0.3 : 1); // smaller steps where hundreds of inputs move together
    for (let i = 0; i < w.length; i += 1) { mk[i] = 0.9 * mk[i] + 0.1 * gw[i]; vk[i] = 0.999 * vk[i] + 0.001 * gw[i] * gw[i]; w[i] -= size * (mk[i] / c1) / (Math.sqrt(vk[i] / c2) + 1e-8); } }
  return loss;
}

/* ---------------------------------------------------------------- one sitting at the computer */
/** Muddles to start from, so it also learns to get out of them. */
function muddle() {
  if (luck.next() < 0.15) return {};
  const any = (n) => Math.floor(luck.next() * n), letters = 'QWERTYUIOPASDFGHJKLZXCVBNM';
  let name = NAME.slice(0, luck.next() < 0.3 ? 6 : any(6)); if (luck.next() < 0.1) for (let i = any(2); i >= 0; i -= 1) name += letters[any(26)];
  const typing = luck.next() < 0.6, d = { app: ['browser', 'browser', 'browser', 'browser', 'notes', 'wallet', 'crumbs', 'bin', null][any(9)], page: ['launch', 'launch', 'launch', 'launch', 'home', 'news', 'sky', 'bread'][any(8)], name, picture: luck.next() < 0.5 ? 0 : any(4) - 1 };
  if (d.app !== 'browser' || d.page !== 'launch') return { ...d, notes: luck.next() < 0.5 ? 'COO' : '' };
  if (typing) return { ...d, typing }; if (name && luck.next() < 0.8) d.ticker = name;
  const k = luck.next(); if (k < 0.15) return { ...d, picker: true }; if (k < 0.5 && d.ticker && d.picture >= 0) return { ...d, box: { kind: 'sign' } };
  if (k < 0.56) return { ...d, box: { kind: 'error', lines: ['The coin has no name yet.'] } };
  return d;
}
/** Pecks from an empty desktop to a launched coin (capped), over a few tries. */
function test(mind, tries, name) { const out = []; for (let i = 0; i < tries; i += 1) { const s = new Sitting({}, chance(`test-${name}-${i}`)); while (!s.desk.coin && s.pecks < CAP) s.peck(mind, HEAT); out.push(s.pecks); } return out.sort((a, b) => a - b); }
const middle = (a) => a[a.length >> 1];

/** The weights as signed bytes, one scale per layer. */
const pack = () => ({ layers: Object.fromEntries(Object.entries(layers).map(([k, w]) => { let top = 0; for (const x of w) top = Math.max(top, Math.abs(x)); const scale = Number((top / 127).toPrecision(8)); return [k, { scale, data: Buffer.from(Int8Array.from(w, (x) => Math.round(x / scale))).toString('base64') }]; })) });

/** One trial: this screen, 16 different pecks, grain or nothing for each. Then on to the screen one of them made. */
function trial(sit, heat) {
  const { scr, beak, at } = sit, shapes = scr.shapes, far = shapes.map((s) => hyp(s.x - beak.x, s.y - beak.y) / W), worth = brain.judge(scr.px, at, shapes, shapes.map(() => 0), far).worth;
  const order = worth.map((v, i) => [v / heat - Math.log(-Math.log(luck.next() || 1e-12)), i]).sort((a, b) => b[0] - a[0]).slice(0, TRIES).map((p) => p[1]); // the softmax, drawn without repeats
  const before = left(sit.desk), e = { view: look(scr.px, at), tries: [] }; let next = null;
  for (const k of order) {
    const s = shapes[k], x = s.x + luck.range(-0.12, 0.12) * s.w + bell() * 2.4, y = s.y + luck.range(-0.12, 0.12) * s.h + bell() * 2.4, out = peck(sit.desk, scr, x, y);
    const r = out.did && left(out.s) < before ? 1 : 0; grain += r; e.tries.push({ patch: glance(scr.px, s), far: far[k], r });
    if (out.did && !next) next = { desk: out.sign ? answered(out.s, { ok: true, mint: 'x' }) : out.s, x, y };
  }
  if (next) sit.go(next.desk, next.x, next.y);
  return { e, over: !next || !!sit.desk.coin };
}
/** It goes over its surprises more than its certainties: of three old trials, the one it got most wrong. */
const pick = () => { let best = null; for (let i = 0; i < 3; i += 1) { const e = store[Math.floor(luck.next() * store.length)]; if (!best || (e.off ?? 2) > (best.off ?? 2)) best = e; } return best; };
const curve = [], store = [], ROUNDS = Math.ceil(PECKS / TRIES); let sitting = new Sitting({}, luck), length = 0, loss = 0, grain = 0, at = performance.now();
for (let n = 1; n <= ROUNDS; n += 1) {
  const done = n / ROUNDS, { e, over } = trial(sitting, 0.4 * (1 - done) ** 2 + 0.14);
  store.push(e); if (store.length > 4000) store.shift(); length += 1;
  if (over || length >= 10) { sitting = new Sitting(muddle(), luck); length = 0; }
  if (n > 30) loss = loss * 0.99 + 0.01 * learn(Array.from({ length: 8 }, pick), done < 0.6 ? RATE : RATE * (1 - done) / 0.4 + 0.00005);
  if (n % Math.floor(ROUNDS / 16) === 0) { const r = test(brain, 7, n); curve.push({ pecks: n * TRIES, grain, median: middle(r), worst: r.at(-1), finished: r.filter((x) => x < CAP).length / r.length }); writeFileSync(new URL('brain-wip.json', TO), JSON.stringify(pack())); console.log(`${n * TRIES} pecks  loss ${loss.toFixed(4)}  pecks to launch: middle ${middle(r)}, worst ${r.at(-1)}  (${((performance.now() - at) / 1000).toFixed(0)} s)`); }
}

/* ---------------------------------------------------------------- saved as signed bytes, then tested as saved */
const file = pack();
const saved = Brain.load(file), last = test(saved, 60, 'final');
console.log(`saved brain ${saved.hash.slice(0, 16)}: middle ${middle(last)} pecks to launch, best ${last[0]}, worst ${last.at(-1)}`);
writeFileSync(new URL('brain.json', TO), JSON.stringify(file));
writeFileSync(new URL('training.json', TO), JSON.stringify({ pecks: PECKS, grain, brain: saved.hash, weights: Object.values(layers).reduce((n, w) => n + w.length, 0), curve, final: { tries: last.length, best: last[0], median: middle(last), worst: last.at(-1) } }, null, 1));

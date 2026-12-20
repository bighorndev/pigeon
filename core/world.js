// One pigeon, one computer, one log. Give it a seed and the same brain and it lives the same life every time, which is
// what lets anyone replay a run and check it. The only things from outside are the answers the chain gives.
import { H, NAME, OWN, Screen, W, answered, draw, fresh, left, peck } from './desktop.js';
import { changed, odds } from './brain.js';
import { Bird } from './bird.js';
import { chance, clamp, hyp, sha256 } from './num.js';

export const HZ = 60, VERSION = 'pigeon-1', HEAT = 0.17;
const round = (v) => Math.round(v * 10) / 10;

export class World {
  /** `free`: after the launch, when there is nothing left to earn and it just potters about. */
  constructor({ brain, seed, desk = {}, free = false, heat = free ? 0.55 : HEAT, answers = [] }) {
    Object.assign(this, { brain, seed, free, heat, t: 0, n: 0, events: [], waiting: false, thought: null, marks: [], past: [] });
    this.answers = new Map(answers.map((a) => [a.t, a]));
    this.luck = chance(seed);
    this.desk = fresh(desk); this.scr = draw(this.desk); this.old = this.scr.px.slice();
    this.at = { x: W / 2, y: H / 2 }; // where the screen last changed
    this.missed = []; // pecks that did nothing since it last changed
    this.bird = free ? new Bird(this.luck.range(20, 100), this.luck.range(25, 60), this.luck.range(-3, 3)) : new Bird();
    this.hash = sha256(`${VERSION}|${seed}|${brain.hash}|${heat}`);
    this.start = this.hash;
  }
  log(e, line) { this.hash = sha256(`${this.hash}|${line}`); this.events.push({ ...e, t: this.t, hash: this.hash }); }
  show(desk) {
    this.desk = desk; this.old.set(this.scr.px); draw(desk, this.scr);
    const c = changed(this.old, this.scr.px);
    if (c) { this.at = c; this.missed = []; }
    this.drawn = (this.drawn || 0) + 1;
  }
  /** The chain's answer to a signature: { ok, mint, signature, slot, why }. */
  answer(a) {
    this.waiting = false;
    this.log({ kind: 'chain', ...a }, `chain|${this.t}|${a.ok ? `${a.mint}|${a.signature}` : a.why}`);
    this.show(answered(this.desk, a));
  }
  choose() {
    const { luck, bird } = this, beak = bird.beak();
    if (this.waiting || luck.next() < (this.free ? 0.12 : 0.04)) { // a look around, no peck
      const x = clamp(beak.x + luck.range(-90, 90), 20, W - 20), y = clamp(beak.y + luck.range(-60, 60), 20, H - 10);
      this.thought = null; bird.seek({ x, y }, null, Math.floor(luck.range(24, 70))); return;
    }
    const shapes = this.scr.shapes;
    const stale = shapes.map((s) => Math.min(3, this.missed.filter((m) => Math.abs(m.x - s.x) <= s.w / 2 + 2 && Math.abs(m.y - s.y) <= s.h / 2 + 2).length) / 3);
    const far = shapes.map((s) => hyp(s.x - beak.x, s.y - beak.y) / W);
    const seen = this.brain.judge(this.scr.px, this.at, shapes, stale, far);
    if (this.free) seen.worth = seen.worth.map((v, i) => v * 0.6 - 0.35 * this.past.filter((p) => p === shapes[i].label).length); // it gets bored of things
    const p = odds(seen.worth, this.heat);
    let r = luck.next(), k = 0; while (k < p.length - 1 && r >= p[k]) { r -= p[k]; k += 1; }
    const s = shapes[k], aim = { x: s.x + luck.range(-0.12, 0.12) * s.w, y: s.y + luck.range(-0.12, 0.12) * s.h };
    const spread = luck.next() < 0.04 ? 13 : 2.4; // beaks are not mice: some scatter on every peck, and the odd slip
    const hit = { x: round(aim.x + luck.bell() * spread), y: round(aim.y + luck.bell() * spread) };
    this.thought = { t: this.t, shapes: shapes.map((q, i) => ({ x: q.x, y: q.y, w: q.w, h: q.h, label: q.label, odds: p[i] })), pick: k, screen: seen.s.h, join: seen.s.out, eye: seen.each[k].h, match: seen.each[k].out, at: { ...this.at }, drawn: this.drawn || 0 };
    this.past.push(s.label); if (this.past.length > 14) this.past.shift();
    bird.seek(aim, hit, Math.floor(luck.range(this.free ? 22 : 14, this.free ? 75 : 40)));
  }
  contact() {
    const { x, y } = this.bird.hit, px = round(x * 3), py = round(y * 3), before = left(this.desk);
    const r = peck(this.desk, this.scr, px, py);
    this.n += 1;
    this.log({ kind: 'peck', n: this.n, x: px, y: py, on: r.on, did: r.did, ...(r.sign ? { sign: true } : {}) }, `peck|${this.n}|${this.t}|${px.toFixed(1)}|${py.toFixed(1)}|${r.on}|${r.did || 'nothing'}`);
    this.marks.push({ x: px, y: py, t: this.t, did: !!r.did }); if (this.marks.length > 24) this.marks.shift();
    if (r.did) this.show(r.s); else this.missed.push({ x: px, y: py });
    this.grain = before - left(this.desk);
    if (r.sign) { this.waiting = true; this.onsign?.({ t: this.t, n: this.n, hash: this.hash, name: r.s.name, ticker: r.s.ticker, picture: r.s.picture }); }
  }
  /** One sixtieth of a second. */
  tick() {
    this.t += 1;
    const a = this.answers.get(this.t); if (a && this.waiting) this.answer(a);
    const did = this.bird.tick();
    if (did === 'contact') this.contact(); else if (did === 'ready') this.choose();
  }
  get launched() { return !!this.desk.coin; }
  get formRight() { return this.desk.ticker === NAME && this.desk.picture === OWN; }
}

/** The world a saved run starts from. */
export const again = (run, brain) => new World({ brain, seed: run.seed, desk: { test: run.test, ...(run.any ? { any: true } : {}) }, answers: run.answers, ...(run.heat ? { heat: run.heat } : {}) });
/** Run a saved run again from its seed and compare every peck and every hash with what was saved. */
export function verify(run, brain) {
  const w = again(run, brain);
  const bad = (why) => ({ ok: false, why, pecks: w.n });
  if (brain.hash !== run.brain) return bad('The brain is not the one the run used.');
  if (w.start !== run.start) return bad('The run does not start from its seed.');
  let i = 0;
  while (w.t < run.ticks) {
    w.tick();
    for (; i < w.events.length; i += 1) { const a = w.events[i], b = run.events[i]; if (!b || a.hash !== b.hash || a.t !== b.t || a.x !== b.x || a.y !== b.y || a.did !== b.did) return bad(`Entry ${i + 1} is different.`); }
  }
  return i === run.events.length && w.hash === run.hash ? { ok: true, pecks: w.n, entries: i, hash: w.hash } : bad('The log has a different end.');
}

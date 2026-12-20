// One sitting at the computer, without the walking: look, choose, peck, and note whether grain came.
import { changed, glance, look, odds } from '../core/brain.js';
import { H, W, answered, draw, fresh, left, peck } from '../core/desktop.js';
import { hyp } from '../core/num.js';

export const CAP = 200; // a test stops here and counts as not finished
export class Sitting {
  constructor(desk, rng) { this.rng = rng; this.desk = fresh(desk); this.scr = draw(this.desk); this.old = this.scr.px.slice(); this.at = { x: W / 2, y: H / 2 }; this.missed = []; this.beak = { x: 90, y: 180 }; this.pecks = 0; if (desk.page) this.at = changed(draw(prior(this.desk, rng)).px, this.scr.px) || this.at; }
  /** On to the next screen, with the eye on what changed. */
  go(desk, x, y) { this.beak = { x, y }; this.desk = desk; this.old.set(this.scr.px); draw(desk, this.scr); const c = changed(this.old, this.scr.px); if (c) { this.at = c; this.missed = []; } }
  peck(mind, heat) {
    const { rng, scr, beak } = this, shapes = scr.shapes;
    const stale = shapes.map((s) => Math.min(3, this.missed.filter((q) => Math.abs(q.x - s.x) <= s.w / 2 + 2 && Math.abs(q.y - s.y) <= s.h / 2 + 2).length) / 3), far = shapes.map((s) => hyp(s.x - beak.x, s.y - beak.y) / W);
    const p = odds(mind.judge(scr.px, this.at, shapes, stale, far).worth, heat);
    let r = rng.next(), k = 0; while (k < p.length - 1 && r >= p[k]) { r -= p[k]; k += 1; }
    const s = shapes[k], e = { view: look(scr.px, this.at), patch: glance(scr.px, s), stale: stale[k], far: far[k], label: s.label }, spread = rng.next() < 0.04 ? 13 : 2.4;
    const x = s.x + rng.range(-0.12, 0.12) * s.w + rng.bell() * spread, y = s.y + rng.range(-0.12, 0.12) * s.h + rng.bell() * spread;
    const before = left(this.desk), out = peck(this.desk, scr, x, y);
    this.pecks += 1; this.beak = { x, y };
    if (out.did) this.go(out.sign ? answered(out.s, { ok: true, mint: 'x' }) : out.s, x, y); else this.missed.push({ x, y });
    e.r = before > left(this.desk) ? 1 : 0; // grain or no grain, never a punishment
    return e;
  }
}
/** The screen as it was one peck before a state, so the eye starts where something just changed. */
const prior = (d, rng) => (d.box ? { ...d, box: null } : d.picker ? { ...d, picker: false } : d.typing ? (d.name ? { ...d, name: d.name.slice(0, -1) } : { ...d, typing: false }) : d.app === 'browser' && d.page === 'launch' && d.name ? (d.picture >= 0 && rng.next() < 0.5 ? { ...d, picker: true, picture: -1 } : { ...d, typing: true, ticker: '' }) : { ...d, app: null });

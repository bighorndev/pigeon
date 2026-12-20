// The pigeon's body, in centimetres on a 120 x 80 cm screen lying flat. It walks the way pigeons do (the head stays
// still over the ground, then jumps forward), stops to look, and strikes with its beak. 60 steps a second.
import { atan2, clamp, cos, ease, hyp, lerp, sin, wrap } from './num.js';

export const CM = 3; // screen pixels in a centimetre
const REACH = 12.5, REST = 8.6;

export class Bird {
  constructor(x = 22, y = 66, heading = -0.5) {
    Object.assign(this, { x, y, heading, speed: 0, gait: 0, neck: REST, thrust: false, down: 0, lean: 0, mode: 'look', wait: 70, aim: null, hit: null, stand: null, gaze: 0 });
  }
  /** Go to a point (screen pixels) and peck at `hit`, or only walk there when `hit` is null. */
  seek(aim, hit, pause) {
    const tx = aim.x / CM, ty = aim.y / CM, dx = tx - this.x, dy = ty - this.y, d = hyp(dx, dy);
    const near = d < REACH * 0.8, ux = near ? cos(this.heading) : dx / d, uy = near ? sin(this.heading) : dy / d;
    this.aim = { x: tx, y: ty }; this.hit = hit && { x: hit.x / CM, y: hit.y / CM };
    const far = hit ? REACH : 0;
    this.stand = { x: clamp(tx - ux * far, -11, 131), y: clamp(ty - uy * far, -6, 90) };
    this.pause = pause; this.mode = 'walk'; this.wait = 900;
  }
  /** Where the beak is over the screen, in pixels. */
  beak() {
    const r = this.neck + 3.4, x = this.x + cos(this.heading) * r, y = this.y + sin(this.heading) * r, k = this.hit ? ease(this.down) : 0;
    return { x: lerp(x, this.hit ? this.hit.x : x, k) * CM, y: lerp(y, this.hit ? this.hit.y : y, k) * CM };
  }
  /** One sixtieth of a second. Returns 'contact' when the beak lands, 'ready' when it has finished looking. */
  tick() {
    const dt = 1 / 60;
    this.wait -= 1;
    if (this.mode === 'walk') {
      const dx = this.stand.x - this.x, dy = this.stand.y - this.y, d = hyp(dx, dy);
      const ax = this.aim.x - this.x, ay = this.aim.y - this.y, face = hyp(ax, ay) > 3 ? atan2(ay, ax) : this.heading;
      const back = d < 15 && dx * cos(face) + dy * sin(face) < 0; // a step or two backwards, still facing the target
      const turn = wrap((d > 5 && !back ? atan2(dy, dx) : face) - this.heading);
      this.heading = wrap(this.heading + clamp(turn, -0.085, 0.085));
      const want = d < 0.4 ? 0 : clamp(d * 4.5, 5, 36) * (turn > 1 || turn < -1 ? 0.25 : 1);
      this.speed += clamp(want - this.speed, -2.4, 1.3);
      if (d > 0.01) { const go = this.speed * dt < d ? this.speed * dt : d; this.x += (dx / d) * go; this.y += (dy / d) * go; this.gait += go / 8.5; this.neck -= (back ? -0.5 : 1) * go * (this.thrust ? -2.4 : 1); }
      if (this.neck < 6.4) this.thrust = true; else if (this.neck > 10.8) this.thrust = false;
      this.neck = clamp(this.neck, 6, 11.2);
      if ((d < 0.5 && turn < 0.05 && turn > -0.05) || this.wait < 0) { this.speed = 0; this.mode = this.hit ? 'aim' : 'look'; this.wait = this.pause; }
      return null;
    }
    this.speed = 0; this.thrust = false; this.neck += (REST - this.neck) * 0.12;
    if (this.mode === 'aim') { this.lean += (0.3 - this.lean) * 0.12; this.down = this.lean * 0.5; if (this.wait <= 0) { this.mode = 'strike'; this.wait = 7; } return null; }
    if (this.mode === 'strike') { this.down = 1 - (1 - this.lean * 0.5) * (this.wait / 7) * (this.wait / 7); if (this.wait <= 0) { this.down = 1; this.mode = 'rise'; this.wait = 11; return 'contact'; } return null; }
    this.lean *= 0.9;
    if (this.mode === 'rise') { this.down = this.wait / 11; if (this.wait <= 0) { this.down = 0; this.hit = null; this.mode = 'look'; this.wait = this.pause; } return null; }
    this.down *= 0.8;
    return this.wait <= 0 ? 'ready' : null;
  }
}

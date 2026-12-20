// Where does the brain hesitate? The chance it gives the right shape at each step of a perfect launch.
import { readFileSync } from 'node:fs';
import { Brain, changed, odds } from '../core/brain.js';
import { answered, draw, fresh, left, peck } from '../core/desktop.js';
import { HEAT } from '../core/world.js';
export function probe(brain, heat = HEAT) {
  let s = fresh(), scr = draw(s), at = { x: 180, y: 120 }, beak = { x: 90, y: 180 }; const out = [];
  while (!s.coin && out.length < 40) {
    const far = scr.shapes.map((q) => Math.hypot(q.x - beak.x, q.y - beak.y) / 360), j = brain.judge(scr.px, at, scr.shapes, scr.shapes.map(() => 0), far), p = odds(j.worth, heat);
    let good = -1; scr.shapes.forEach((q, i) => { const r = peck(s, scr, q.x, q.y); if (r.did && left(r.s) < left(s) && good < 0) good = i; });
    const top = p.indexOf(Math.max(...p)); out.push({ want: scr.shapes[good].label, p: p[good], top: scr.shapes[top].label, worth: j.worth[good], best: j.worth[top] });
    const g = scr.shapes[good], r = peck(s, scr, g.x, g.y), old = scr.px.slice(); s = r.sign ? answered(r.s, { ok: true, mint: 'x' }) : r.s; draw(s, scr); at = changed(old, scr.px) || at; beak = g;
  }
  return out;
}
if (process.argv[1]?.endsWith('probe.mjs')) for (const r of probe(Brain.load(JSON.parse(readFileSync(new URL('../data/brain.json', import.meta.url)))))) console.log(`${(r.p * 100).toFixed(1).padStart(5)}%  ${r.want.padEnd(28)} worth ${r.worth.toFixed(2)}   first choice: ${r.top} ${r.best.toFixed(2)}`);

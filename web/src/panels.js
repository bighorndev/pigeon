// The readouts: the two eyes, the options, the cumulative record and the learning curve. All drawn from real values.
import { H, W } from '../../core/desktop.js';
import { HZ } from '../../core/world.js';

const NS = 'http://www.w3.org/2000/svg', node = (tag, at) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, v); return e; };
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** Hidden units as dots, outputs as bars either side of a line. */
export function tower(dotsEl, barsEl, hidden) {
  const cols = hidden === 64 ? 16 : 12, gap = hidden === 64 ? 4 : 4, dots = Array.from({ length: hidden }, (_, i) => node('circle', { cx: (i % cols) * gap + 2, cy: Math.floor(i / cols) * 8 + 4, r: 1.35 }));
  dotsEl.replaceChildren(...dots); barsEl.replaceChildren(node('path', { d: 'M0 24h192', stroke: 'var(--line)', 'stroke-width': 1, 'vector-effect': 'non-scaling-stroke' }));
  const bars = Array.from({ length: 32 }, (_, i) => { const b = node('rect', { x: i * 6 + 1, width: 4, y: 24, height: 0 }); barsEl.append(b); return b; });
  return (h, out) => {
    const top = Math.max(1e-6, ...h), most = Math.max(1e-6, ...out.map(Math.abs));
    dots.forEach((d, i) => { const v = Math.max(0, h[i] / top); d.setAttribute('r', (0.85 + 1.0 * Math.sqrt(v)).toFixed(2)); d.setAttribute('opacity', (0.34 + 0.66 * v).toFixed(2)); });
    bars.forEach((b, i) => { const v = (out[i] / most) * 22; b.setAttribute('y', v > 0 ? 24 - v : 24); b.setAttribute('height', Math.abs(v)); b.setAttribute('fill', v > 0 ? 'var(--ink)' : 'var(--accent)'); });
  };
}

/** The five likeliest pecks, as the pixels the pigeon was weighing up. */
export function options(list, world, colours) {
  const { shapes, pick } = world.thought, px = world.scr.px, best = shapes.map((s, i) => ({ ...s, i })).sort((a, b) => b.odds - a.odds || a.i - b.i), top = best.slice(0, 5);
  if (!top.some((s) => s.i === pick)) top[4] = best.find((s) => s.i === pick); // an unlikely choice still shows
  while (list.children.length < 5) { const li = document.createElement('li'), c = document.createElement('canvas'); c.width = 36; c.height = 28; li.append(c, document.createElement('b'), document.createElement('span')); list.append(li); }
  [...list.children].forEach((li, k) => {
    const s = top[k]; li.hidden = !s; if (!s) return;
    const x = li.firstChild.getContext('2d'), im = x.createImageData(36, 28), o = new Uint32Array(im.data.buffer), x0 = Math.floor(s.x) - 19, y0 = Math.floor(s.y) - 15;
    for (let j = 0; j < 28; j += 1) for (let i = 0; i < 36; i += 1) { const a = x0 + i, b = y0 + j; o[j * 36 + i] = a < 0 || b < 0 || a >= W || b >= H ? 0xff10231c : colours[px[b * W + a]]; }
    x.putImageData(im, 0, 0); li.className = s.i === pick ? 'pick' : ''; li.children[1].textContent = `${s.odds >= 0.0995 ? Math.round(s.odds * 100) : (s.odds * 100).toFixed(1)}%`; li.children[2].textContent = s.label.replace(/^the /, ''); li.title = s.label; li.style.setProperty('--odds', s.odds.toFixed(4));
  });
}

/** A Skinner-style record: time along, one step up per peck, a slash for each that worked. */
export function record(canvas, world, rate) {
  const w = canvas.clientWidth, h = canvas.clientHeight, k = Math.min(2, devicePixelRatio); if (!w) return;
  if (canvas.width !== Math.round(w * k)) { canvas.width = Math.round(w * k); canvas.height = Math.round(h * k); }
  const x = canvas.getContext('2d'), span = Math.max(45 * HZ, Math.min(world.t * 1.04, world.free ? 120 * HZ : Infinity)), from = Math.max(0, world.t - span * 0.97), list = world.events.filter((e) => e.kind === 'peck'), inView = list.filter((e) => e.t >= from), base = list.length - inView.length, rise = Math.min(11, (h - 26) / Math.max(8, inView.length));
  x.setTransform(k, 0, 0, k, 0, 0); x.clearRect(0, 0, w, h); x.lineWidth = 1; x.strokeStyle = css('--line'); x.beginPath(); for (let t = Math.ceil(from / (10 * HZ)) * 10 * HZ; t < from + span; t += 10 * HZ) { const a = Math.round(((t - from) / span) * w) + 0.5; x.moveTo(a, 0); x.lineTo(a, h); } x.stroke();
  let y = h - 12, at = 0; x.strokeStyle = css('--ink'); x.lineWidth = 1.6; x.lineJoin = 'round'; x.beginPath(); x.moveTo(0, y); const slashes = [];
  for (const e of inView) { at = ((e.t - from) / span) * w; x.lineTo(at, y); y -= rise; x.lineTo(at, y); if (e.did) slashes.push([at, y]); }
  x.lineTo(((world.t - from) / span) * w, y); x.stroke(); x.strokeStyle = css('--accent'); x.beginPath(); for (const [a, b] of slashes) { x.moveTo(a, b); x.lineTo(a + 5, b + 7); } x.stroke();
  const recent = list.filter((e) => e.t > world.t - 60 * HZ).length; rate.textContent = list.length ? `${Math.round(recent / Math.min(1, world.t / (60 * HZ)))} a minute` : ''; void base;
}

/** Pecks needed to launch against pecks of practice. */
export function curve(svg, training) {
  const pts = training.curve.filter((p) => p.pecks >= 500), L = 46, R = 626, T = 18, B = 222, most = training.pecks, X = (v) => L + (v / most) * (R - L), Y = (v) => B - (Math.log(v / 11) / Math.log(200 / 11)) * (B - T), out = [];
  for (const v of [14, 25, 50, 100, 200]) { out.push(node('path', { d: `M${L} ${Y(v)}H${R}`, stroke: 'var(--line)', 'stroke-width': 1 })); const t = node('text', { x: L - 8, y: Y(v) + 4, 'text-anchor': 'end' }); t.textContent = v === 200 ? '200+' : v; out.push(t); }
  for (const v of [0, 0.25, 0.5, 0.75, 1]) { const t = node('text', { x: X(v * most), y: B + 22, 'text-anchor': v === 0 ? 'start' : v === 1 ? 'end' : 'middle' }); t.textContent = v ? `${Math.round((v * most) / 1000)}k` : '0 practice pecks'; out.push(t); }
  out.push(node('path', { d: pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.pecks).toFixed(1)} ${Y(Math.min(200, p.median)).toFixed(1)}`).join(''), stroke: 'var(--accent)', 'stroke-width': 2.2 }));
  pts.forEach((p) => out.push(node('circle', { cx: X(p.pecks), cy: Y(Math.min(200, p.median)), r: 3, fill: 'var(--accent)', stroke: 'none' }))); svg.replaceChildren(...out);
}

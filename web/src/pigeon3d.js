// A rock pigeon built in code, feather by feather. Centimetres; x forward, y up, z to its right.
import * as THREE from 'three';

const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);
const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = (t) => t * t * (3 - 2 * t);
let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const tone = (hex, d = 0.05) => { const c = new THREE.Color(hex), k = 1 + (rnd() - 0.5) * 2 * d; return c.multiplyScalar(k); };

/** Body, from the breast to the root of the tail: [x, y of the middle, half width, half height]. */
const BODY = [[9.5, 14.6, 0.2, 0.2], [9, 14.5, 1.8, 2], [7.6, 14.1, 3.5, 3.8], [5, 13.5, 4.75, 5], [1.5, 12.9, 5.25, 5.45], [-2, 12.2, 4.95, 5], [-5.5, 11.5, 3.9, 3.9], [-8.5, 10.9, 2.75, 2.6], [-11, 10.5, 1.75, 1.5], [-13, 10.2, 0.8, 0.5]];
const curveOf = (k) => new THREE.CatmullRomCurve3(BODY.map((b, i) => V(b[k], i, 0)), false, 'centripetal');
const CX = curveOf(0), CY = curveOf(1), CW = curveOf(2), CH = curveOf(3);
function bodyAt(t, a) { // t 0..1 nose to tail, a: angle round it, 0 at the top, positive to its right
  const x = CX.getPoint(t).x, y = CY.getPoint(t).x, w = Math.max(0.05, CW.getPoint(t).x), h = Math.max(0.05, CH.getPoint(t).x), s = Math.sin(a), c = Math.cos(a);
  return V(x, y + c * h * (c < 0 ? 1.03 : 0.97), s * w);
}
function frameAt(f, t, a) {
  const p = f(t, a), e = 0.004, dt = f(Math.min(1, t + e), a).sub(f(Math.max(0, t - e), a)), da = f(t, a + e).sub(f(t, a - e));
  const n = da.clone().cross(dt).normalize(); return { p, n, flow: dt.normalize() };
}

/** One feather, root at 0, lying along -x, 1 long and 1 wide, a little cupped. `band` darkens the end. */
function featherGeometry({ round = 0.5, cup = 0.1, droop = 0.06, segs = 6, band = 0, edge = 1.12 } = {}) {
  const pos = [], col = [], uv = [], ix = [];
  for (let i = 0; i <= segs; i += 1) {
    const u = i / segs, w = 0.5 * Math.pow(Math.sin(Math.PI * clamp(0.14 + u * 0.86 * (1 - 0.02), 0, 1) ** (1 + round)), 0.55) * (u > 0.97 ? 0.35 : 1);
    for (let j = -1; j <= 1; j += 1) {
      pos.push(-u, -droop * u * u - cup * j * j * 0.5 + 0.02, j * w);
      const k = (band && u > 1 - band ? 0.3 : 1) * (j ? edge : 0.9) * lerp(0.72, 1, u); col.push(k, k, k); uv.push(u, (j + 1) / 2);
    }
    if (i) { const a = (i - 1) * 3, b = i * 3; for (let j = 0; j < 2; j += 1) ix.push(a + j, a + j + 1, b + j, b + j, a + j + 1, b + j + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(ix); g.computeVertexNormals(); return g;
}
/** Feather cloth: barbs drawn in the shader, and for the neck the green and purple that move as it turns. */
function cloth({ sheen = 0, rough = 0.82 } = {}) {
  const mat = new THREE.MeshStandardMaterial({ roughness: rough, metalness: 0, side: THREE.DoubleSide, vertexColors: true });
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vFu;' + (sheen ? ' varying float vSheen; attribute float sheen;' : '')).replace('#include <begin_vertex>', '#include <begin_vertex>\nvFu = uv;' + (sheen ? ' vSheen = sheen;' : ''));
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vFu;' + (sheen ? ' varying float vSheen;' : ''))
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float side = abs(vFu.y - .5) * 2.;
        float barb = sin((vFu.x * 1.0 - side * .28) * 150.) * .5 + .5;
        diffuseColor.rgb *= mix(.9, 1.05, barb) * (1. - .25 * smoothstep(.1, .0, side));
        ${sheen ? `float nv = clamp(dot(normalize(normal), normalize(vViewPosition)), 0., 1.);
        vec3 gloss = mix(vec3(.46,.10,.42), vec3(.02,.40,.24), smoothstep(.38, .74, nv + (vSheen - .5) * .5));
        gloss = mix(gloss, vec3(.05,.46,.38), smoothstep(.86, 1., nv));
        diffuseColor.rgb = mix(diffuseColor.rgb, gloss * (.75 + .5 * nv), ${sheen.toFixed(2)} * smoothstep(0., .5, vSheen));` : ''}`);
  };
  mat.customProgramCacheKey = () => `feather${sheen}`;
  return mat;
}

class Plumage { // a set of one kind of feather
  constructor(geometry, material) { this.geometry = geometry; this.material = material; this.list = []; }
  add(p, n, flow, length, width, colour, lift = 0.1) { this.list.push({ p, n, flow, length, width, colour, lift }); return this; }
  matrix(f, out = new THREE.Matrix4()) {
    const x = f.flow.clone().multiplyScalar(-1), y = f.n.clone().sub(x.clone().multiplyScalar(f.n.dot(x))).normalize();
    x.applyAxisAngle(x.clone().cross(y), -f.lift); const z = x.clone().cross(y).normalize(); y.copy(z).cross(x);
    return out.makeBasis(x.multiplyScalar(f.length), y.multiplyScalar(f.width), z.multiplyScalar(f.width)).setPosition(f.p);
  }
  mesh() {
    const m = new THREE.InstancedMesh(this.geometry, this.material, this.list.length), mx = new THREE.Matrix4();
    this.list.forEach((f, i) => { m.setMatrixAt(i, this.matrix(f, mx)); m.setColorAt(i, f.colour); });
    m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; return m;
  }
}
function tube(points, radii, colour, { sides = 10, flat = 1, rough = 0.6 } = {}) {
  const curve = new THREE.CatmullRomCurve3(points), n = 18, g = new THREE.TubeGeometry(curve, n, 1, sides), p = g.attributes.position, c = V(0, 0);
  for (let i = 0; i <= n; i += 1) { curve.getPointAt(i / n, c); const k = (i / n) * (radii.length - 1), r = lerp(radii[Math.floor(k)], radii[Math.min(radii.length - 1, Math.floor(k) + 1)], k % 1); for (let j = 0; j <= sides; j += 1) { const o = i * (sides + 1) + j; p.setXYZ(o, c.x + (p.getX(o) - c.x) * r, c.y + (p.getY(o) - c.y) * r * flat, c.z + (p.getZ(o) - c.z) * r); } }
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: colour, roughness: rough })); m.castShadow = true; return m;
}

const GREY = '#8d99a8', PALE = '#aab4c0', SLATE = '#56626f', BAR = '#1d2126', FLIGHT = '#4a535f', PINK = '#d9564a', BREAST = '#7f8798';

export function makePigeon() {
  seed = 7;
  const root = new THREE.Group(), body = new THREE.Group(), head = new THREE.Group(); root.add(body, head);
  const small = featherGeometry({ round: 0.25 }), long = featherGeometry({ round: 0.9, cup: 0.12, segs: 8, edge: 1.06 }), tailF = featherGeometry({ round: 0.15, segs: 12, band: 0.2, cup: 0.05, droop: 0.02, edge: 1.04 });
  const plain = cloth(), gloss = cloth({ sheen: 0.8, rough: 0.5 });

  /* ------------------------------------------------ the body under the feathers, then rows of them from tail to breast */
  const skin = new THREE.BufferGeometry(), sp = [], si = [], R = 28, N = 30;
  for (let i = 0; i <= N; i += 1) for (let j = 0; j <= R; j += 1) { const p = bodyAt(i / N, (j / R) * Math.PI * 2); sp.push(p.x, p.y, p.z); if (i && j) { const a = (i - 1) * (R + 1) + j - 1, b = a + R + 1; si.push(a, b, a + 1, b, b + 1, a + 1); } }
  skin.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); skin.setIndex(si); skin.computeVertexNormals();
  const under = new THREE.Mesh(skin, new THREE.MeshStandardMaterial({ color: '#6c7684', roughness: 1, side: THREE.DoubleSide })); under.castShadow = true; body.add(under);
  const coat = new Plumage(small, plain);
  for (let i = 0; i < 27; i += 1) {
    const t = lerp(0.985, 0.05, i / 26), girth = CW.getPoint(t).x + CH.getPoint(t).x, count = Math.max(5, Math.round(girth * 3.1));
    for (let j = 0; j < count; j += 1) {
      const a = ((j + (i % 2) / 2 + (rnd() - 0.5) * 0.3) / count) * Math.PI * 2, f = frameAt(bodyAt, t, a), low = Math.cos(a) < -0.2;
      const c = t < 0.42 ? tone(new THREE.Color(BREAST).lerp(new THREE.Color('#8a7c90'), clamp(1 - t * 2.6, 0, 1))) : low ? tone('#97a2af') : t > 0.72 ? tone('#a9b3bd') : tone(GREY);
      if (t < 0.4) { const d = V(-0.35, -1, 0); d.addScaledVector(f.n, -d.dot(f.n)); if (d.lengthSq() > 1e-3) f.flow.lerp(d.normalize(), clamp(1.15 - t * 2.6, 0, 1)).normalize(); } // down the front, not round its tip
      coat.add(f.p, f.n, f.flow, t < 0.3 ? 2.1 : lerp(2.5, 3, rnd()), t < 0.3 ? 1.75 : 2.1, c, 0.09);
    }
  }
  body.add(coat.mesh());

  /* ------------------------------------------------ folded wings: scales at the shoulder, two bars, then the long feathers */
  const widthAt = (x) => { let lo = 0, hi = 1; for (let i = 0; i < 18; i += 1) { const m = (lo + hi) / 2; if (CX.getPoint(m).x > x) lo = m; else hi = m; } return { w: CW.getPoint(lo).x, h: CH.getPoint(lo).x, y: CY.getPoint(lo).x }; };
  const wingAt = (side) => (u, v) => {
    const x = lerp(6.6, -18.5, u), top = lerp(17.3, 10.9, u ** 1.25) + 0.9 * Math.sin(Math.PI * clamp(u * 1.2, 0, 1)), span = lerp(6.4, 0.7, u ** 1.5) * (u < 0.14 ? lerp(0.45, 1, u / 0.14) : 1), y = top - v * span;
    const b = widthAt(Math.max(x, -9)), k = clamp((y - b.y) / Math.max(0.3, b.h), -0.97, 0.97), hug = b.w * Math.sqrt(1 - k * k), z = (x < -9 ? lerp(hug, 0.9, clamp((-9 - x) / 8, 0, 1)) : hug) + lerp(0.35, 0.75, Math.sin(Math.PI * clamp(u * 1.4, 0, 1)));
    return V(x, y, side * z);
  };
  for (const side of [1, -1]) {
    const w = wingAt(side), scales = new Plumage(small, plain), quills = new Plumage(long, plain);
    const at = (u, v) => { const e = 0.01, p = w(u, v), du = w(u + e, v).sub(w(u - e, v)), dv = w(u, v + e).sub(w(u, v - e)); const n = dv.clone().cross(du).normalize(); if (n.z * side < 0) n.negate(); return { p, n, flow: du.add(dv.multiplyScalar(0.16)).normalize() }; };
    for (let i = 0; i < 7; i += 1) { const k = i / 6, f = at(lerp(0.5, 0.6, k), lerp(0.98, 0.5, k)); f.p.addScaledVector(f.n, 0.04 * i); quills.add(f.p, f.n, f.flow, lerp(10.2, 8.6, k), 1.9, tone(k < 0.6 ? '#39404a' : FLIGHT, 0.08), 0.0); }
    for (let i = 0; i < 9; i += 1) { const k = i / 8, f = at(lerp(0.4, 0.46, k), lerp(0.96, 0.1, k)); f.p.addScaledVector(f.n, 0.24 + 0.03 * i); quills.add(f.p, f.n, f.flow, lerp(6.6, 8.2, k), 2, tone('#8793a1'), 0.02); }
    const rows = [[0.455, BAR, 3.4], [0.415, PALE, 3.6], [0.37, PALE, 3.5], [0.318, BAR, 3.2], [0.28, PALE, 3.4], [0.235, PALE, 3.2], [0.19, PALE, 3], [0.145, PALE, 2.9], [0.1, GREY, 2.7], [0.058, GREY, 2.6], [0.02, GREY, 2.4]];
    rows.forEach(([u, colour, length], i) => { const n = i < 5 ? 11 : i < 8 ? 9 : 7; for (let j = 0; j < n; j += 1) { const v = (j + (i % 2) * 0.5) / (n - 0.5), f = at(u + 0.02 * Math.sin(v * 3) + (v - 0.5) * 0.03, clamp(v, 0, 1)); f.p.addScaledVector(f.n, 0.42 + i * 0.02); scales.add(f.p, f.n, f.flow, length, colour === BAR ? 1.9 : 1.75, colour === BAR ? tone(colour, 0.1) : tone(colour), 0.07); } });
    body.add(quills.mesh(), scales.mesh());
  }
  const tail = new Plumage(tailF, plain);
  for (let i = 0; i < 12; i += 1) { const k = (i - 5.5) / 5.5, d = V(-1, -0.13, k * 0.17).normalize(); tail.add(V(-10.5, 10.7 - Math.abs(k) * 0.35, k * 0.95), V(0, 1, k * 0.25).normalize(), d, 12.2 - Math.abs(k) * 0.5, 2.2, tone('#8c97a4'), 0); }
  body.add(tail.mesh());

  /* ------------------------------------------------ head */
  const skull = (t, a) => { const u = t * Math.PI, x = Math.cos(u) * 2.15 - 0.1, r = Math.sin(u); return V(x, Math.cos(a) * r * (1.72 - 0.12 * x) + 0.12 * (2 - x) * 0.4, Math.sin(a) * r * 1.42); };
  const cap = new Plumage(small, plain);
  for (let i = 0; i < 15; i += 1) { const t = lerp(0.96, 0.07, i / 14), n = Math.max(5, Math.round(Math.sin(t * Math.PI) * 22)); for (let j = 0; j < n; j += 1) { const a = ((j + (i % 2) / 2) / n) * Math.PI * 2, f = frameAt(skull, t, a); if (f.n.dot(f.p) < 0) f.n.negate(); cap.add(f.p, f.n, f.flow, 1.05, 0.95, tone(SLATE, 0.07), 0.1); } }
  head.add(cap.mesh());
  const inner = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshStandardMaterial({ color: '#4c5763', roughness: 1 })); inner.scale.set(2, 1.6, 1.3); head.add(inner);
  head.add(tube([V(1.5, -0.12), V(2.5, -0.18), V(3.3, -0.36), V(3.72, -0.78)], [0.62, 0.5, 0.36, 0.06], '#3a3b40', { flat: 0.85, rough: 0.42 }));
  head.add(tube([V(1.5, -0.45), V(2.4, -0.55), V(3.35, -0.72)], [0.46, 0.34, 0.08], '#2d2e33', { flat: 0.7, rough: 0.5 }));
  for (const s of [1, -1]) {
    const cere = new THREE.Mesh(new THREE.SphereGeometry(0.4, 14, 10), new THREE.MeshStandardMaterial({ color: '#eceae3', roughness: 0.9 })); cere.scale.set(1.35, 0.72, 0.72); cere.position.set(2.12, 0.3, s * 0.2); cere.rotation.z = -0.24; head.add(cere);
    const eye = new THREE.Group(); eye.position.set(0.78, 0.36, s * 1.34); eye.rotation.y = s * 0.3;
    const ring = new THREE.Mesh(new THREE.SphereGeometry(0.62, 18, 12), new THREE.MeshStandardMaterial({ color: '#aeb5bb', roughness: 0.9 })); ring.scale.z = 0.5;
    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.52, 20, 14), new THREE.MeshStandardMaterial({ color: '#ff6a1e', roughness: 0.12, emissive: '#b33600', emissiveIntensity: 0.35 })); iris.scale.z = 0.62; iris.position.z = s * 0.08;
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 12), new THREE.MeshStandardMaterial({ color: '#050505', roughness: 0.05 })); pupil.scale.z = 0.6; pupil.position.z = s * 0.33;
    eye.add(ring, iris, pupil); eye.name = 'eye'; head.add(eye);
  }

  /* ------------------------------------------------ neck: recomputed every frame between the shoulders and the head */
  const ringN = 21, aroundN = 24, neckList = [];
  for (let i = 0; i < ringN; i += 1) for (let j = 0; j < aroundN; j += 1) neckList.push({ t: i / (ringN - 1), a: ((j + (i % 2) / 2) / aroundN) * Math.PI * 2, k: rnd() });
  neckList.sort((p, q) => p.t - q.t);
  const neckF = small.clone(); neckF.setAttribute('sheen', new THREE.InstancedBufferAttribute(Float32Array.from(neckList, (f) => clamp(1.25 - Math.abs(f.t - 0.3) * 1.75, 0, 1) * (0.8 + f.k * 0.3)), 1));
  const neck = new THREE.InstancedMesh(neckF, gloss, neckList.length); neck.castShadow = true; neck.receiveShadow = true; neck.frustumCulled = false;
  neckList.forEach((f, i) => neck.setColorAt(i, new THREE.Color(SLATE).lerp(new THREE.Color('#5d6473'), 1 - f.t).multiplyScalar(0.92 + f.k * 0.16)));
  const coreG = new THREE.CylinderGeometry(1, 1, 1, 16, 14, true), core = new THREE.Mesh(coreG, new THREE.MeshStandardMaterial({ color: '#3f4a52', roughness: 1, side: THREE.DoubleSide })); core.frustumCulled = false;
  root.add(neck, core);

  /* ------------------------------------------------ legs */
  const legs = [1, -1].map((s) => {
    const g = new THREE.Group(), foot = new THREE.Group(), shin = tube([V(0, 0), V(0, 0.5), V(0, 1)], [0.36, 0.3, 0.38], PINK, { rough: 0.7 }), thigh = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), new THREE.MeshStandardMaterial({ color: '#8b95a3', roughness: 1 })); thigh.castShadow = true;
    const toe = (a, l, r = 0.27) => { foot.add(tube([V(0, 0.42), V(Math.cos(a) * l * 0.45, 0.36, Math.sin(a) * l * 0.45), V(Math.cos(a) * l, 0.16, Math.sin(a) * l)], [r * 1.15, r, r * 0.72], PINK, { rough: 0.7 })); foot.add(tube([V(Math.cos(a) * l * 0.95, 0.2, Math.sin(a) * l * 0.95), V(Math.cos(a) * l * 1.12, 0.17, Math.sin(a) * l * 1.12), V(Math.cos(a) * l * 1.24, 0.02, Math.sin(a) * l * 1.24)], [0.17, 0.12, 0.02], '#2b2a2c')); };
    toe(0, 3.1); toe(0.62, 2.6); toe(-0.62, 2.6); toe(Math.PI - s * 0.15, 1.5, 0.24);
    g.add(foot, shin, thigh); root.add(g); return { s, foot, shin, thigh };
  });

  /* ------------------------------------------------ pose */
  const tmp = V(0, 0), up = V(0, 1), mx = new THREE.Matrix4(), q = new THREE.Quaternion(), bez = new THREE.CubicBezierCurve3(V(0, 0), V(0, 0), V(0, 0), V(0, 0));
  const hip = V(0, 9.4);
  /**
   * down: 0 standing, 1 beak on the glass at `reach` in front. neckX: how far forward the head is held.
   * feet: two { x, y, z } in body space. look: head turn. rise: 0..1 how upright it stands.
   */
  function pose({ down = 0, reach = 12.5, neckX = 8.6, feet = [V(0.4, 0, 2.3), V(0.4, 0, -2.3)], look = 0, nod = 0, rise = 0, bob = 0 }) {
    const d = ease(clamp(down, 0, 1)), tilt = lerp(0.2 + rise * 0.3, -0.62, d);
    body.rotation.z = tilt; body.position.set(hip.x, hip.y - d * 0.7 + bob, 0).sub(tmp.set(hip.x, hip.y, 0).applyAxisAngle(V(0, 0, 1), tilt));
    const inBody = (p) => p.applyAxisAngle(V(0, 0, 1), tilt).add(body.position);
    const pitch = lerp(nod, -1.16, d), tip = V(3.72, -0.78).applyAxisAngle(V(0, 0, 1), pitch), stand = V(neckX + 0.6 - rise * 1.4, 23.4 + rise * 2.2 + bob * 0.4), low = V(reach, 0.05).sub(tip);
    const arc = Math.sin(Math.PI * d) * 1.6; head.position.set(lerp(stand.x, low.x, d) + arc, lerp(stand.y, low.y, d ** 1.15), 0);
    head.rotation.set(0, 0, 0); head.rotateY(look * (1 - d)); head.rotateZ(pitch);
    const base = inBody(V(3.4, 14.9)), far = inBody(V(6.2, 18.9)), hd = V(-0.75, -0.35).applyAxisAngle(V(0, 0, 1), pitch).add(head.position), back = V(-1.5, -3).applyAxisAngle(V(0, 0, 1), pitch * 0.75).add(head.position);
    bez.v0.copy(base); bez.v1.copy(far); bez.v2.copy(back); bez.v3.copy(hd);
    const rad = (t) => lerp(3.95, 1.6, Math.pow(t, 0.8)), cp = coreG.attributes.position;
    for (let i = 0; i <= 14; i += 1) { const t = i / 14, c = bez.getPoint(t), tan = bez.getTangent(t), n = V(-tan.y, tan.x); for (let j = 0; j <= 16; j += 1) { const a = (j / 16) * Math.PI * 2, r = rad(t) * 0.94, o = i * 17 + j; cp.setXYZ(o, c.x + n.x * Math.cos(a) * r, c.y + n.y * Math.cos(a) * r, Math.sin(a) * r * 0.97); } }
    cp.needsUpdate = true; coreG.computeVertexNormals();
    neckList.forEach((f, i) => {
      const t = lerp(0.16, 1, f.t), c = bez.getPoint(t), tan = bez.getTangent(t), n = V(-tan.y, tan.x).multiplyScalar(Math.cos(f.a)); n.z = Math.sin(f.a) * 0.97;
      const r = rad(t), slope = (rad(Math.max(0, t - 0.03)) - r) / 0.03 / 9, flow = tan.clone().multiplyScalar(-1).addScaledVector(n, clamp(slope, -0.2, 0.6)).normalize();
      neck.setMatrixAt(i, coat.matrix({ p: c.addScaledVector(n, r), n, flow, length: lerp(2.5, 1.45, f.t), width: lerp(1.75, 1.1, f.t), lift: 0.06 }, mx));
    });
    neck.instanceMatrix.needsUpdate = true;
    legs.forEach((l, i) => {
      const f = feet[i], knee = inBody(V(-1.4, 8.3, l.s * 2.5)); l.foot.position.copy(f); l.foot.rotation.z = -clamp(f.y * 0.28, 0, 0.9);
      const top = knee.lerp(V(f.x - 0.4, f.y + 5.6, f.z), 0.35), from = V(f.x, f.y + 0.35, f.z), dir = top.clone().sub(from), len = dir.length(); l.shin.position.copy(from); l.shin.quaternion.copy(q.setFromUnitVectors(up, dir.normalize())); l.shin.scale.set(1, len, 1);
      l.thigh.position.copy(top).addScaledVector(dir, 0.9); l.thigh.quaternion.copy(q); l.thigh.scale.set(1.15, 2.5, 1.05);
    });
  }
  pose({});
  return { root, pose, head, parts: { body, neck, legs } };
}

/** Points scattered over the pigeon as it stands now: positions, normals and what they are on. */
export function scatter(bird, count) {
  bird.root.updateMatrixWorld(true);
  const tris = [], a = V(0, 0), b = V(0, 0), c = V(0, 0), m = new THREE.Matrix4(), inst = new THREE.Matrix4(); let total = 0;
  bird.root.traverse((o) => {
    if (!o.isMesh) return;
    let kind = 0; for (let p = o; p; p = p.parent) if (p.name === 'eye') kind = 2;
    if (o === bird.parts.neck) kind = 1; if (bird.parts.legs.some((l) => l.shin === o || l.foot === o.parent)) kind = 3;
    const g = o.geometry, ix = g.index, pos = g.attributes.position, n = o.isInstancedMesh ? o.count : 1, weight = kind === 2 ? 5 : kind === 3 ? 2 : 1;
    for (let k = 0; k < n; k += 1) {
      if (o.isInstancedMesh) { o.getMatrixAt(k, inst); m.multiplyMatrices(o.matrixWorld, inst); } else m.copy(o.matrixWorld);
      for (let i = 0; i < ix.count; i += 3) { a.fromBufferAttribute(pos, ix.getX(i)).applyMatrix4(m); b.fromBufferAttribute(pos, ix.getX(i + 1)).applyMatrix4(m); c.fromBufferAttribute(pos, ix.getX(i + 2)).applyMatrix4(m); const nn = b.clone().sub(a).cross(c.clone().sub(a)), area = nn.length() / 2; if (!(area > 1e-6)) continue; total += area * weight; tris.push([total, a.clone(), b.clone(), c.clone(), nn.normalize(), kind]); }
    }
  });
  const P = new Float32Array(count * 3), N = new Float32Array(count * 3), K = new Float32Array(count); let s2 = 99; const r = () => { s2 = (s2 * 16807) % 2147483647; return s2 / 2147483647; };
  for (let i = 0; i < count; i += 1) {
    const t = r() * total; let lo = 0, hi = tris.length - 1; while (lo < hi) { const mid = (lo + hi) >> 1; if (tris[mid][0] < t) lo = mid + 1; else hi = mid; }
    const [, p0, p1, p2, n, kind] = tris[lo]; let u = r(), v = r(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
    for (const [j, ax] of ['x', 'y', 'z'].entries()) { P[i * 3 + j] = p0[ax] + (p1[ax] - p0[ax]) * u + (p2[ax] - p0[ax]) * v; N[i * 3 + j] = n[ax]; } K[i] = kind;
  }
  return { P, N, K };
}

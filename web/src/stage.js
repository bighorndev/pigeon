// The pigeon standing on its screen, lit from below by whatever is on it.
import * as THREE from 'three';

const CM = 3, lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = (t) => t * t * (3 - 2 * t);
const near = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };

export function stage(box, bird, screen) {
  const r = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  r.setPixelRatio(Math.min(box.clientWidth > 900 ? 1.5 : 2, devicePixelRatio)); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.12; box.append(r.domElement);
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#02291d'); scene.fog = new THREE.Fog('#02291d', 110, 215);
  const big = document.createElement('canvas'); big.width = screen.width * 4; big.height = screen.height * 4; const bx = big.getContext('2d'); bx.imageSmoothingEnabled = false;
  const tex = new THREE.CanvasTexture(big); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = r.capabilities.getMaxAnisotropy(); tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
  const flat = (w, d, mat, y) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.rotation.x = -Math.PI / 2; m.position.set(60, y, 40); return m; };
  const glass = flat(120, 80, new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, color: '#e6e6e2' }), 0); scene.add(glass);
  const shade = flat(240, 200, new THREE.ShadowMaterial({ opacity: 0.4 }), 0.03); shade.receiveShadow = true; scene.add(shade);
  const rimBox = new THREE.Mesh(new THREE.BoxGeometry(126, 3, 86), new THREE.MeshStandardMaterial({ color: '#0b1512', roughness: 0.45, metalness: 0.2 })); rimBox.position.set(60, -1.56, 40); scene.add(rimBox);
  scene.add(flat(900, 900, new THREE.MeshStandardMaterial({ color: '#043626', roughness: 1 }), -3.1));
  scene.add(new THREE.HemisphereLight('#a9d8c4', '#f1f3ea', 1.75)); // the floor is a screen, so a lot of the light comes up
  const key = new THREE.DirectionalLight('#fff0dc', 2.5); key.castShadow = true; Object.assign(key.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 10, far: 130 }); key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0015; key.shadow.normalBias = 0.1; key.shadow.radius = 5; scene.add(key, key.target);
  const back = new THREE.DirectionalLight('#bff5dc', 1.5); scene.add(back, back.target);
  scene.add(bird.root);

  const cam = new THREE.PerspectiveCamera(30, 1.5, 1, 400), eye = new THREE.Vector3(60, 12, 40), want = new THREE.Vector3(); let turn = 0, drag = null, seen = true, dirty = true, yaw = 0, glanceY = 0, glanceTo = 0, nextGlance = 0, time = 0, kept = 0;
  const feet = [1, -1].map((s) => ({ s, at: new THREE.Vector3(), from: new THREE.Vector3(), to: new THREE.Vector3(), k: 1, yaw: 0 }));
  const fit = () => { const w = box.clientWidth, h = box.clientHeight; if (!w || !h) return; r.setSize(w, h, false); cam.aspect = w / h; if (w > 900) cam.setViewOffset(w, h, w * 0.135, -h * 0.13, w, h); else cam.setViewOffset(w, h, 0, -h * 0.1, w, h); cam.updateProjectionMatrix(); }; // on a wide page its computer sits to the right, so the pigeon stands left
  new ResizeObserver(fit).observe(box); fit(); new IntersectionObserver(([e]) => { seen = e.isIntersecting; }, { rootMargin: '80px' }).observe(box);
  box.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, turn }; box.setPointerCapture?.(e.pointerId); });
  box.addEventListener('pointermove', (e) => { if (drag) turn = drag.turn - (e.clientX - drag.x) * 0.008; });
  for (const t of ['pointerup', 'pointercancel']) box.addEventListener(t, () => { drag = null; });

  const ideal = (f, b, lead, out) => { const c = Math.cos(b.heading), s = Math.sin(b.heading), side = 2.2 * f.s; return out.set(b.x + c * (0.3 + lead) - s * side, 0, b.y + s * (0.3 + lead) + c * side); };
  return {
    jump() { kept = 0; },
    draw(world, dt, fresh) {
      if (fresh) dirty = true; if (!seen) return;
      if (dirty) { bx.drawImage(screen, 0, 0, big.width, big.height); tex.needsUpdate = true; dirty = false; }
      const b = world.bird; time += dt;
      if (!kept) { for (const f of feet) { ideal(f, b, 0, f.at); f.k = 1; } yaw = b.heading; eye.set(b.x, 11, b.y); }
      /* feet stay put until the body has moved on, then step */
      for (const f of feet) {
        const other = feet[f.s > 0 ? 1 : 0], lead = clamp(b.speed * 0.115, 0, 4.2); ideal(f, b, 0, want);
        if (f.k >= 1 && other.k >= 1 && want.distanceTo(f.at) > (b.speed > 2 ? 2.6 : 1.1)) { f.from.copy(f.at); f.k = 0; }
        if (f.k < 1) { f.k = Math.min(1, f.k + dt / (b.speed > 12 ? 0.13 : 0.19)); ideal(f, b, lead, f.to); const k = ease(f.k); f.at.lerpVectors(f.from, f.to, k); f.at.y = Math.sin(Math.PI * f.k) * 2; }
      }
      const reach = b.hit ? Math.hypot(b.hit.x - b.x, b.hit.y - b.y) : 12.5, aimYaw = b.hit ? b.heading + near(b.heading, Math.atan2(b.hit.y - b.y, b.hit.x - b.x)) * ease(clamp(b.down * 1.6, 0, 1)) : b.heading;
      yaw += near(yaw, aimYaw) * Math.min(1, dt * 22);
      if (time > nextGlance) { nextGlance = time + 0.5 + Math.random() * 1.6; glanceTo = b.mode === 'walk' ? (Math.random() - 0.5) * 0.35 : (Math.random() - 0.5) * 1.3; } // the head turns in quick jerks
      glanceY += ((b.mode === 'aim' || b.mode === 'strike' ? 0 : glanceTo) - glanceY) * Math.min(1, dt * 16);
      bird.root.position.set(b.x, 0, b.y); bird.root.rotation.y = -yaw; const c = Math.cos(yaw), s = Math.sin(yaw);
      bird.pose({ down: clamp(b.down, 0, 1), reach, neckX: b.neck, look: -glanceY, nod: b.mode === 'aim' ? -0.35 * ease(clamp(b.lean * 3, 0, 1)) : b.mode === 'look' ? -0.22 : -0.05, bob: b.mode === 'walk' ? Math.abs(Math.sin(b.gait * Math.PI)) * 0.35 : Math.sin(time * 2.1) * 0.05, feet: feet.map((f) => { const dx = f.at.x - b.x, dz = f.at.z - b.y; return new THREE.Vector3(dx * c + dz * s, f.at.y, -dx * s + dz * c); }) });
      /* the camera keeps the pigeon and what it is going for in view */
      want.set(clamp(b.aim ? lerp(b.x, b.aim.x, 0.35) : b.x, 14, 106), 9.5, clamp(b.aim ? lerp(b.y, b.aim.y, 0.3) : b.y, 6, 80)); eye.lerp(want, kept ? 1 - Math.exp(-dt * 2.2) : 1); kept += 1;
      const a = 0.32 + turn + Math.sin(time * 0.11) * 0.05, dist = cam.aspect < 1.3 ? 92 : 114; cam.position.set(eye.x + Math.sin(a) * dist * 0.86, 33, eye.z + Math.cos(a) * dist * 0.86); cam.lookAt(eye.x, 8.5, eye.z);
      key.position.set(eye.x - 22, 58, eye.z + 30); key.target.position.copy(eye); back.position.set(eye.x + 30, 30, eye.z - 46); back.target.position.copy(eye);
      r.render(scene, cam);
    },
  };
}

// Penampil Liebherr R 9800. Model, tekstur, medan, dan langit dibuat oleh Python + NumPy (lihat ../build.py, ../scene.py).
import * as T from 'three';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { OrbitControls } from './vendor/OrbitControls.js';

const $ = i => document.getElementById(i), stage = $('stage'), canvas = $('c');
const small = Math.min(screen.width, screen.height) < 700;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------------------------------------------------------------- renderer dan cahaya
const R = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
R.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 2));
R.toneMapping = T.ACESFilmicToneMapping;
R.toneMappingExposure = .92;
R.shadowMap.enabled = true;
R.shadowMap.type = T.PCFShadowMap;
R.shadowMap.autoUpdate = false;
const scene = new T.Scene(), cam = new T.PerspectiveCamera(34, 1, .3, 900);
scene.fog = new T.Fog('#b9c6cf', 120, 520);
const SUN0 = new T.Vector3(.50, .60, -.62).normalize(), sunDir = SUN0.clone(), UP = new T.Vector3(0, 1, 0);
const sun = new T.DirectionalLight('#fff0d8', 3.7);
sun.castShadow = true;
sun.shadow.mapSize.setScalar(small ? 2048 : 4096);
Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 24, bottom: -22, near: 5, far: 140 });
sun.shadow.bias = -.0002;
sun.shadow.normalBias = .035;
sun.shadow.radius = 1.4;
sun.position.copy(sunDir).multiplyScalar(70);
sun.target.position.set(2, 4, 0);
scene.add(sun, sun.target);
const bounce = new T.DirectionalLight('#e9d6bb', .55);   // cahaya pantul dari dinding pit
scene.add(bounce);
const torch = new T.PointLight('#fff3df', 0, 12, 1.2);   // senter pemeriksa untuk melihat ke dalam bucket
scene.add(torch);

const orbit = new OrbitControls(cam, canvas);
Object.assign(orbit, { enableDamping: !calm, dampingFactor: .08, minDistance: .3, maxDistance: 85, maxPolarAngle: 1.62, zoomSpeed: .8 });
let dirty = 1;
const redraw = () => { dirty = 1; };
orbit.addEventListener('change', () => redraw());

// ---------------------------------------------------------------- kinematika (sama dengan rig.py)
let PV, N = {}, hoses = [], lampMat, amberMat, laddDeg;
const pose = { swing: 0, boom: 0, stick: 0, bucket: 0, ladder: 0 };
const rad = d => d * Math.PI / 180;
const turn = (p, o, q, a) => { const c = Math.cos(a), s = Math.sin(a), x = p[0] - o[0], y = p[1] - o[1]; return [q[0] + c * x - s * y, q[1] + s * x + c * y]; };
const ang = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]), dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const Z = new T.Vector3(0, 0, 1), q0 = new T.Quaternion();

function applyPose() {
  const P = PV, tb = rad(pose.boom), ts = tb + rad(pose.stick), tk = ts + rad(pose.bucket);
  const B = turn(P.stick, P.boom, P.boom, tb), onB = p => turn(p, P.boom, P.boom, tb), onS = p => turn(p, P.stick, B, ts);
  const J = onS(P.bucket), H = onS(P.rocker), K = turn(P.bucket_link, P.bucket, J, tk);
  const rl = dist(P.rocker, P.link), ll = dist(P.link, P.bucket_link), D = dist(H, K);
  const s0 = Math.sign((P.bucket_link[0] - P.rocker[0]) * (P.link[1] - P.rocker[1]) - (P.bucket_link[1] - P.rocker[1]) * (P.link[0] - P.rocker[0]));
  const a = (rl * rl - ll * ll + D * D) / (2 * D), h = Math.sqrt(Math.max(rl * rl - a * a, 0)), ux = (K[0] - H[0]) / D, uy = (K[1] - H[1]) / D;
  const L = [H[0] + ux * a - s0 * uy * h, H[1] + uy * a + s0 * ux * h];
  const rk = ang(H, L) - ang(P.rocker, P.link), lk = ang(L, K) - ang(P.link, P.bucket_link);
  const rot = (n, d) => N[n].quaternion.setFromAxisAngle(Z, d);
  N.upper.rotation.y = rad(pose.swing);
  rot('boom', tb); rot('stick', ts - tb); rot('bucket', tk - ts); rot('rocker', rk - ts); rot('link', lk - rk);
  const onR = p => turn(p, P.rocker, H, rk);
  const cyl = (n, a0, b0, a1, b1, pa, pb) => {
    const d = ang(a1, b1) - ang(a0, b0);
    for (const t of 'LR') {
      const x = N[`${n}_barrel_${t}`], y = N[`${n}_rod_${t}`];
      x.quaternion.setFromAxisAngle(Z, d - pa).multiply(x.userData.q0);
      y.quaternion.setFromAxisAngle(Z, d - pb).multiply(y.userData.q0);
    }
  };
  cyl('boomcyl', P.boomcyl_up, P.boomcyl_lo, onB(P.boomcyl_up), P.boomcyl_lo, tb, 0);
  cyl('stickcyl', P.stickcyl_a, P.stickcyl_b, onB(P.stickcyl_a), onS(P.stickcyl_b), tb, ts);
  cyl('bucketcyl', P.bucketcyl_a, P.bucketcyl_b, onS(P.bucketcyl_a), onR(P.bucketcyl_b), ts, rk);
  N.ladder.quaternion.setFromAxisAngle(Z, rad((laddDeg.turun - laddDeg.terlipat) * pose.ladder / 100)).multiply(N.ladder.userData.q0);
  root.updateMatrixWorld(true);
  bendHoses();
  carryCamera();
  R.shadowMap.needsUpdate = true;
  redraw();
}

// slang: batang elastis dengan panjang tetap (sama dengan settle() di hydraulics.py).
// Semua slang berada dalam satu geometri; hanya slang yang ujungnya bergerak yang dihitung ulang.
const HN = 26, HS = 10, ITER = 30, inv = new T.Matrix4(), v = () => new T.Vector3();
const X = new Float64Array(HN * 3), D = new Float64Array(HN * 3), B0 = new Float64Array(HN * 6);
function settle(a, da, b, db, L) {
  const n2 = HN * 2, d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); L = Math.max(L, 1.02 * d);
  let lo = .02, hi = 9, len = 0;
  const bez = m => { len = 0; for (let i = 0; i < n2; i++) { const u = i / (n2 - 1), w = 1 - u, k0 = w * w * w, k1 = 3 * u * w * w, k2 = 3 * u * u * w, k3 = u * u * u; for (let c = 0; c < 3; c++) B0[i * 3 + c] = k0 * a[c] + k1 * (a[c] + da[c] * m / 3) + k2 * (b[c] + db[c] * m / 3) + k3 * b[c]; if (i) len += Math.hypot(B0[i * 3] - B0[i * 3 - 3], B0[i * 3 + 1] - B0[i * 3 - 2], B0[i * 3 + 2] - B0[i * 3 - 1]); } };
  for (let k = 0; k < 20; k++) { const m = (lo + hi) / 2; bez(m); len < L ? lo = m : hi = m; }
  // sebar titik merata
  let acc = 0, j = 0; const all = len;
  for (let i = 0; i < HN; i++) {
    const want = all * i / (HN - 1);
    for (;;) { const s = j * 3, l = Math.hypot(B0[s + 3] - B0[s], B0[s + 4] - B0[s + 1], B0[s + 5] - B0[s + 2]); if (acc + l >= want || j >= n2 - 2) { const t = l ? Math.min(1, (want - acc) / l) : 0; for (let c = 0; c < 3; c++) X[i * 3 + c] = B0[s + c] + (B0[s + 3 + c] - B0[s + c]) * t; break; } acc += l; j++; }
  }
  const h = L / (HN - 1), g = -.00042 * L * L, E = (HN - 1) * 3;
  const pin = () => { for (let c = 0; c < 3; c++) { X[c] = a[c]; X[3 + c] = a[c] + da[c] * h; X[E + c] = b[c]; X[E - 3 + c] = b[c] + db[c] * h; } };
  for (let k = 0; k < ITER; k++) {
    for (let i = 6; i < E - 3; i++) D[i] = X[i - 6] - 4 * X[i - 3] + 6 * X[i] - 4 * X[i + 3] + X[i + 6];
    for (let i = 6; i < E - 3; i++) X[i] += -.1 * D[i] + (i % 3 === 1 ? g : 0);
    for (let r = 0; r < 3; r++) {
      pin(); D.fill(0);
      for (let i = 0; i < E; i += 3) { const x = X[i + 3] - X[i], y = X[i + 4] - X[i + 1], z = X[i + 5] - X[i + 2], f = .5 * (1 - h / Math.max(Math.hypot(x, y, z), 1e-9)); D[i] += x * f; D[i + 1] += y * f; D[i + 2] += z * f; D[i + 3] -= x * f; D[i + 4] -= y * f; D[i + 5] -= z * f; }
      for (let i = 0; i < E + 3; i++) X[i] += D[i];
    }
  }
  pin();
}
let hoseGeo;
function bendHoses(all) {
  inv.copy(N.upper.matrixWorld).invert();
  const m = new T.Matrix4(), t = v(), e = v(), f = v(), n = v(), P = hoseGeo.attributes.position.array, Q = hoseGeo.attributes.normal.array; let hit = 0;
  for (const h of hoses) {
    m.multiplyMatrices(inv, h.a.o.matrixWorld); h.A.copy(h.a.p).applyMatrix4(m); h.dA.copy(h.a.d).transformDirection(m);
    m.multiplyMatrices(inv, h.b.o.matrixWorld); h.B.copy(h.b.p).applyMatrix4(m); h.dB.copy(h.b.d).transformDirection(m);
    const key = [...h.A, ...h.B, ...h.dA, ...h.dB]; if (!all && h.key && key.every((k, i) => Math.abs(k - h.key[i]) < 2e-5)) continue;
    h.key = key; hit = 1; settle([...h.A], [...h.dA], [...h.B], [...h.dB], h.L);
    let o = h.o; e.set(0, 0, 1);
    for (let i = 0; i < HN; i++) {
      const p = Math.max(i - 1, 0) * 3, q = Math.min(i + 1, HN - 1) * 3; t.set(X[q] - X[p], X[q + 1] - X[p + 1], X[q + 2] - X[p + 2]).normalize();
      e.addScaledVector(t, -e.dot(t)).normalize(); f.crossVectors(t, e);
      for (let j = 0; j <= HS; j++) {
        const w = j / HS * 2 * Math.PI; n.copy(e).multiplyScalar(Math.cos(w)).addScaledVector(f, Math.sin(w));
        for (const [c, k] of [[0, 'x'], [1, 'y'], [2, 'z']]) { P[o + c] = X[i * 3 + c] + n[k] * h.r; Q[o + c] = n[k]; } o += 3;
      }
    }
  }
  if (hit) hoseGeo.attributes.position.needsUpdate = hoseGeo.attributes.normal.needsUpdate = true;
}
function makeHoses() {
  const list = [...N.slang.children], per = HN * (HS + 1), nV = list.length * per, uv = new Float32Array(nV * 2), ix = []; let mat;
  list.forEach((o, k) => {
    const u = o.userData, end = e => ({ o: N[e.simpul], p: new T.Vector3(...e.p), d: new T.Vector3(...e.d) }), at = k * per; mat = o.material; o.geometry.dispose(); N.slang.remove(o);
    hoses.push({ name: o.name, a: end(u.a), b: end(u.b), L: u.panjang, r: u.r, o: at * 3, A: v(), B: v(), dA: v(), dB: v() });
    for (let i = 0; i < HN; i++) for (let j = 0; j <= HS; j++) { const q = (at + i * (HS + 1) + j) * 2; uv[q] = j / HS + k * .37; uv[q + 1] = i / (HN - 1) * u.panjang / 1.6 + k * .271; }
    for (let i = 0; i < HN - 1; i++) for (let j = 0; j < HS; j++) { const q = at + i * (HS + 1) + j; ix.push(q, q + 1, q + HS + 1, q + 1, q + HS + 2, q + HS + 1); }
  });
  hoseGeo = new T.BufferGeometry(); hoseGeo.setAttribute('position', new T.BufferAttribute(new Float32Array(nV * 3), 3).setUsage(T.DynamicDrawUsage)); hoseGeo.setAttribute('normal', new T.BufferAttribute(new Float32Array(nV * 3), 3).setUsage(T.DynamicDrawUsage)); hoseGeo.setAttribute('uv', new T.BufferAttribute(uv, 2)); hoseGeo.setIndex(ix);
  const me = new T.Mesh(hoseGeo, mat); me.castShadow = me.receiveShadow = true; me.frustumCulled = false; N.slang.add(me);
}

// ---------------------------------------------------------------- material: detail mikro triplanar dan pantulan kaca
let mikro;
function addMicro(m, S, amp, tint, rough) {
  m.onBeforeCompile = s => {
    s.uniforms.uMikro = { value: mikro };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP; varying vec3 vON;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOP = position; vON = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D uMikro; uniform mat3 normalMatrix; varying vec3 vOP; varying vec3 vON; vec3 mkG; float mkT;
      void mikroEval(float S, float k) {
        vec3 w = pow(abs(vON), vec3(4.)); w /= max(dot(w, vec3(1.)), 1e-4);
        vec3 a = texture2D(uMikro, vOP.zy * S).rgb - .5, b = texture2D(uMikro, vOP.xz * S + .37).rgb - .5, c = texture2D(uMikro, vOP.xy * S + .71).rgb - .5;
        mkG += k * (w.x * vec3(0., a.y, a.x) + w.y * vec3(b.x, 0., b.y) + w.z * vec3(c.x, c.y, 0.)); mkT += k * (w.x * a.z + w.y * b.z + w.z * c.z);
      }`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n mkG = vec3(0.); mkT = 0.; mikroEval(${S.toFixed(3)}, 1.); mikroEval(${(S * .23).toFixed(3)}, .7); diffuseColor.rgb *= 1. + mkT * ${tint.toFixed(3)};`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n roughnessFactor = clamp(roughnessFactor + mkT * ${rough.toFixed(3)}, .04, 1.);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n normal = normalize(normal - normalMatrix * mkG * ${amp.toFixed(3)});`);
  };
  m.customProgramCacheKey = () => ['mikro', S, amp, tint, rough].join();
}
function clearGlass(m) {      // pantulan tetap kuat walau kacanya bening
  m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `vec3 sp = min(reflectedLight.directSpecular, vec3(.12)) + reflectedLight.indirectSpecular; float ra = diffuseColor.a + max(sp.r, max(sp.g, sp.b)) * (1. - diffuseColor.a); ra = clamp(ra, 0., 1.);
    outgoingLight = ((reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) * diffuseColor.a + sp) / max(ra, 1e-3); diffuseColor.a = ra;\n#include <opaque_fragment>`); };
  m.depthWrite = false; m.side = T.FrontSide;
}

// ---------------------------------------------------------------- muatan bucket dan batu yang jatuh saat menuang
let load, amount = 0, wantLoad = true, drops, dropMat;
const pv = v(), EN = new T.Vector3(.905, .425, 0), GRAV = 9.8, ROCKS = 190, rocks = [];
function setLoad(a) { amount = a; if (!load) return; load.visible = wantLoad && a > .02; load.position.copy(EN).multiplyScalar(-(1 - a) * 1.75); }
const en = new T.Vector3();
function tip(dt) {            // muatan tumpah sendiri kalau mulut bucket terlalu miring
  if (!load || cyc !== null || move || amount <= .02) return false;
  en.copy(EN).transformDirection(N.bucket.matrixWorld); const cap = Math.min(1, Math.max(0, (en.y - .34) / .40)); if (amount <= cap) return false;
  setLoad(Math.max(cap, amount - dt * .7)); R.shadowMap.needsUpdate = true; redraw(); return true;
}
function makeDrops() {
  const g = new T.IcosahedronGeometry(1, 1), p = g.attributes.position, c = new Float32Array(p.count * 3).fill(1), t = v();
  for (let i = 0; i < p.count; i++) { t.fromBufferAttribute(p, i); const k = .72 + .5 * Math.abs(Math.sin(t.x * 3.1 + t.y * 5.3 + t.z * 2.7)); p.setXYZ(i, t.x * k, t.y * k * .8, t.z * k); }
  g.computeVertexNormals(); g.setAttribute('color', new T.BufferAttribute(c, 3)); drops = new T.InstancedMesh(g, dropMat, ROCKS); drops.castShadow = drops.receiveShadow = true; drops.frustumCulled = false; drops.count = 0; scene.add(drops);
}
function spill(dt, on) {
  if (!drops) return;
  if (on && wantLoad) for (let k = 0; k < 3 && rocks.length < ROCKS; k++) { const p = v().set(-1.9 + Math.random() * .6, 3.0 + Math.random() * .9, (Math.random() - .5) * 4).applyMatrix4(N.bucket.matrixWorld); rocks.push({ p, u: v().set((Math.random() - .5) * 1.4, -1 - Math.random() * 1.5, (Math.random() - .5) * 1.4), s: .05 + .30 * Math.random() ** 3, q: new T.Quaternion().random(), w: new T.Vector3().randomDirection(), z: Math.random() * .7 }); }
  if (!rocks.length || rocks.every(r => r.done)) return;
  const m = new T.Matrix4(), dq = new T.Quaternion();
  rocks.forEach((r, i) => { if (r.p.y > r.z + r.s * .4) { r.u.y -= GRAV * dt; r.p.addScaledVector(r.u, dt); r.q.premultiply(dq.setFromAxisAngle(r.w, dt * 4)); if (r.p.y < r.z + r.s * .4) r.p.y = r.z + r.s * .4; } else r.done = true; drops.setMatrixAt(i, m.compose(r.p, r.q, pv.setScalar(r.s))); });
  drops.count = rocks.length; drops.instanceMatrix.needsUpdate = true; redraw();
}

// ---------------------------------------------------------------- muat berkas
let root, worker;
const got = {}, bar = $('bar'), msg = $('msg');
const tick = n => e => { got[n] = e.loaded; const mb = Object.values(got).reduce((a, b) => a + b, 0) / 1e6; msg.textContent = `Memuat model, ${mb.toFixed(1).replace('.', ',')} MB diterima`; bar.style.width = Math.min(98, mb / TOTAL_MB * 100) + '%'; };
const TOTAL_MB = 46;
const loader = new GLTFLoader();

const atlas = new Set();
async function start() {
  resize();
  const sky = await new T.TextureLoader().loadAsync('./model/sky.jpg');
  sky.mapping = T.EquirectangularReflectionMapping; sky.colorSpace = T.SRGBColorSpace;
  scene.background = sky;
  const pm = new T.PMREMGenerator(R); scene.environment = pm.fromEquirectangular(sky).texture; scene.environmentIntensity = 1.75; pm.dispose();
  setView('utama', true);
  loop();
  mikro = await new T.TextureLoader().loadAsync('./model/mikro.png'); mikro.wrapS = mikro.wrapT = T.RepeatWrapping; mikro.anisotropy = 8;
  const [land, gl] = await Promise.all([loader.loadAsync('./model/scene.glb', tick('scene')), loader.loadAsync('./model/liebherr-r9800.glb', tick('model'))]);
  land.scene.traverse(o => { if (!o.isMesh) return; o.receiveShadow = true; o.castShadow = o.name !== 'medan'; if (o.parent?.name === 'muatan') load = o.parent; if (o.material.normalMap) o.material.map.anisotropy = o.material.normalMap.anisotropy = 8; if (o.name === 'pekerja') worker = o; if (o.name === 'bayangan_kontak') { o.castShadow = o.receiveShadow = false; o.material.polygonOffset = true; o.material.polygonOffsetFactor = -2; o.renderOrder = 1; } if (o.name === 'medan') addMicro(o.material, .9, .5, .5, .1); if (o.material.name === 'batu') dropMat = o.material; });
  scene.add(land.scene);
  root = gl.scene.getObjectByName('Liebherr_R9800'); PV = root.userData.engsel_xz; laddDeg = root.userData.tangga_deg;
  gl.scene.traverse(o => {
    N[o.name] = o; o.userData.q0 = o.quaternion.clone();
    if (!o.isMesh) return;
    const m = o.material; o.receiveShadow = true; o.castShadow = !m.transparent; o.frustumCulled = false;
    for (const k of ['map', 'normalMap', 'roughnessMap']) if (m[k]) m[k].anisotropy = 8;
    if (/^R9800_/.test(m.name)) { addMicro(m, m.name === 'R9800_track' ? 1.7 : 2.3, .42, .30, .34); atlas.add(m); }
    if (m.name === 'kaca') { clearGlass(m); o.renderOrder = 3; } if (m.name === 'debu_kaca') { m.depthWrite = false; o.renderOrder = 4; } if (m.name === 'label') { m.polygonOffset = true; m.polygonOffsetFactor = -1; m.map.anisotropy = 8; }
    if (m.name === 'lampu_kerja') lampMat = m; if (m.name === 'lampu_putar') amberMat = m;
  });
  if (small) for (const m of atlas) for (const k of ['map', 'normalMap']) { const t = m[k]; if (t.image.width > 2048) { t.image = await createImageBitmap(t.image, { resizeWidth: 2048, resizeHeight: 2048, resizeQuality: 'high' }); t.needsUpdate = true; } }
  // pad track menjadi instance: 82 gambar -> 8
  for (const nm of ['track_kiri', 'track_kanan']) {
    const g = N[nm], by = new Map();
    for (const c of [...g.children]) { c.updateMatrix(); (by.get(c.geometry) || by.set(c.geometry, []).get(c.geometry)).push(c); g.remove(c); }
    for (const [geo, l] of by) { const im = new T.InstancedMesh(geo, l[0].material, l.length); l.forEach((c, i) => im.setMatrixAt(i, c.matrix)); im.castShadow = im.receiveShadow = true; im.frustumCulled = false; g.add(im); }
  }
  makeHoses();
  scene.add(gl.scene);
  N.bucket.add(load); makeDrops(); makeLamps(); makeDims(); setNight(false);
  setPose('angkat', true);
  $('wait').remove();
  window.ready = 1;
}

// ---------------------------------------------------------------- malam
const lamps = [];
function makeLamps() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, '#ffffff'); g.addColorStop(.08, '#fff6df99'); g.addColorStop(.3, '#fff6df26'); g.addColorStop(1, '#fff6df00'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const tex = new T.CanvasTexture(c), P = PV.boom;
  // [simpul, x, tinggi, kiri, arah x, y, kiri, spot?]
  for (const [n, X, Y, L, dx, dy, dl, spot] of [
    ['boom', 9.15, 7.3, 1.2, 1, -1.1, .2, 1], ['boom', 9.15, 7.3, -1.2, 1, -1.1, -.2, 0], ['upper', 3.45, 7.02, -3.36, 1, -.35, -.25, 1], ['upper', 3.45, 4.24, -3.36, 1, -.3, 0, 0],
    ['upper', 2.55, 4.22, 3.35, 1, -.3, .1, 0], ['upper', 3.0, 9.96, 2.95, 1, -.45, 0, 0], ['upper', 3.0, 9.96, 3.85, 1, -.45, 0, 1], ['upper', .75, 7.4, 5.25, .1, -1, .9, 1],
    ['upper', -7.52, 7.0, 4.0, 0, -1, .8, 1], ['upper', 2.95, 8.9, 6.4, 1, -.35, .15, 0], ['upper', 2.95, 9.22, 5.44, 1, -.3, .1, 0], ['upper', -1.1, 8.2, -3.8, .2, -.6, -1, 1]]) {
    const o = n === 'boom' ? P : [0, 0], at = new T.Vector3(X - o[0], Y - o[1], -L), d = new T.Vector3(dx, dy, -dl).normalize();
    const s = new T.Sprite(new T.SpriteMaterial({ map: tex, blending: T.AdditiveBlending, depthWrite: false, transparent: true })); s.scale.setScalar(2.2); s.position.copy(at).addScaledVector(d, .12); s.visible = false; N[n].add(s); lamps.push(s);
    if (spot) { const l = new T.SpotLight('#f4f1e6', 900, 60, .75, .8, 1.7); l.position.copy(at); l.target.position.copy(at).addScaledVector(d, 10); l.visible = false; N[n].add(l, l.target); lamps.push(l); }
  }
}
const sunA = v(), sunB = v();
let night = false, dome;
function setSun(deg) {        // putar matahari beserta langitnya
  const a = rad(deg); sunDir.copy(SUN0).applyAxisAngle(UP, a); scene.backgroundRotation.y = scene.environmentRotation.y = a; bounce.position.set(-sunDir.x, .35, -sunDir.z).multiplyScalar(50);
  sunA.crossVectors(sunDir, UP).normalize(); sunB.crossVectors(sunDir, sunA); R.shadowMap.needsUpdate = true; redraw();
}
function setNight(on) {
  night = on; 
  sun.color.set(on ? '#8fa9d8' : '#fff0d8'); sun.intensity = on ? .55 : 3.7;
  scene.environmentIntensity = on ? .2 : 1.75; scene.backgroundIntensity = on ? .035 : 1;
  scene.fog.color.set(on ? '#07090d' : '#b9c6cf');
  lampMat.emissive.set(on ? '#fffbe9' : '#1a1a17'); lampMat.emissiveIntensity = on ? 9 : .5;
  amberMat.emissiveIntensity = on ? 6 : 1;
  if (!dome) { dome = new T.PointLight('#ffe9c4', 0, 4.5, 1.6); dome.position.set(.94, 9.55, -3.42); N.upper.add(dome); }
  dome.intensity = on ? 5 : 2.2; bounce.intensity = on ? 0 : .55;
  lamps.forEach(l => { l.visible = on; });
  R.shadowMap.needsUpdate = true; redraw(3);
}

// ---------------------------------------------------------------- garis dimensi (x maju, tinggi, kiri)
const DIM = [
  ['X', 23910, [-8.585, .04, 9.6], [15.321, .04, 9.6], [[-8.585, 4.1, 0], [15.321, 6.13, 0]]], ['U', 10846, [-5.423, .04, 6.6], [5.423, .04, 6.6], [[-5.423, 1.4, 4.2], [5.423, 1.4, 4.2]]],
  ['C', 10350, [5.4, 0, 5.9], [5.4, 10.35, 5.9], [null, [2.9, 10.35, 4.26]]], ['H3', 10960, [-9.6, 0, 6.0], [-9.6, 10.95, 6.0], [null, [-6.4, 10.95, 4.6]]], ['P', 3261, [-6.6, 0, 4.9], [-6.6, 3.26, 4.9], [null, [-1.8, 3.26, 4.1]]],
  ['B', 8330, [7.4, .04, -4.165], [7.4, .04, 4.165], [[5.3, .4, -4.165], [5.3, .4, 4.165]]], ['N', 1630, [6.3, .04, -4.165], [6.3, .04, -2.535], [[5.3, .4, -4.165], [5.3, .4, -2.535]]],
  ['BOOM', 11750, 'boom', 'stick', null], ['STICK', 5000, 'stick', 'bucket', null], ['D', 8585, [-8.585, 11.6, 0], [0, 11.6, 0], [[-8.585, 7.4, 0], [0, 10.4, 0]]], ['W', 9835, [17.4, 0, 1.6], [17.4, 9.83, 1.6], [null, [7.3, 9.83, .95]]]];
const LAB = { X: 'Panjang total', U: 'Panjang track', C: 'Tinggi kabin', H3: 'Tangga terlipat', P: 'Tinggi track', B: 'Lebar undercarriage', N: 'Lebar pad', BOOM: 'Mono boom', STICK: 'Stick', D: 'Radius ekor', W: 'Tinggi boom' };
const dimG = new T.Group(), tags = [];
function makeDims() {
  const V3 = p => new T.Vector3(p[0], p[1], -p[2]), mat = new T.LineBasicMaterial({ color: '#15181a', depthTest: false }), cone = new T.ConeGeometry(.09, .34, 10), cm = new T.MeshBasicMaterial({ color: '#15181a', depthTest: false });
  for (const [k, mm, a, b, ext] of DIM) {
    const at = n => typeof n === 'string' ? V3([...PV[n], 1.75]) : V3(n), A = at(a), B = at(b), d = B.clone().sub(A).normalize(), g = new T.Group(), pt = [A, B];
    for (const [p, s] of [[A, -1], [B, 1]]) { const c = new T.Mesh(cone, cm); c.renderOrder = 9; c.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.clone().multiplyScalar(s)); c.position.copy(p).addScaledVector(d, -s * .17); g.add(c); }
    if (ext) [A, B].forEach((p, i) => ext[i] && pt.push(p, V3(ext[i])));
    const l = new T.LineSegments(new T.BufferGeometry().setFromPoints(pt), mat), e = document.createElement('span');
    l.renderOrder = 9; g.add(l); dimG.add(g);
    e.textContent = `${LAB[k]} ${mm.toLocaleString('id-ID')} mm`; e.hidden = true; $('tags').append(e); tags.push({ e, A, B, g });
  }
  dimG.visible = false; scene.add(dimG);
}
const pa = v(), pb = v();
function placeTags() {
  const w = stage.clientWidth, h = stage.clientHeight, used = [];
  for (const t of tags) {
    pa.copy(t.A).project(cam); pb.copy(t.B).project(cam);
    const len = Math.hypot((pa.x - pb.x) * w, (pa.y - pb.y) * h) / 2, x = ((pa.x + pb.x) / 4 + .5) * w, y = (-(pa.y + pb.y) / 4 + .5) * h;
    let ok = dimG.visible && pa.z < 1 && pb.z < 1 && len > 46 && x > 70 && x < w - 70 && y > 16 && y < h - 16;
    if (ok) { t.e.hidden = false; const W = t.w ||= t.e.offsetWidth, r = [x - W / 2, y - 14, x + W / 2, y + 14]; if (used.some(u => r[0] < u[2] + 4 && r[2] > u[0] - 4 && r[1] < u[3] + 3 && r[3] > u[1] - 3)) ok = false; else used.push(r); }
    t.e.hidden = !ok; t.g.visible = ok; if (ok) t.e.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)`;
  }
}
function setDims(on) {
  if (on) { stopCycle(); setPose('dimensi'); setView('samping'); }
  dimG.visible = on; press('shows', 'Garis dimensi', on); redraw(3);
}

// ---------------------------------------------------------------- kamera
const VIEWS = {
  utama: ['Utama', [23.6, 23.0, 5.0], [4.2, .3, 5.9]], samping: ['Kiri', [3.6, 39, 6.4], [3.6, 0, 5.3]], kanan: ['Kanan', [10, -33, 6.5], [3.6, 0, 5.7]], depan: ['Depan', [34, 7, 5], [1, .4, 5.1]], belakang: ['Belakang', [-22, 10.5, 7.6], [-2.2, .2, 5.4]],
  gigi: ['Gigi bucket', 'bucket', [-2.75, 4.9, 7.29], [-0.98, 0.9, 3.83]], dalam: ['Dalam bucket', 'bucket', [0.83, 2.3, 5.73], [-1.56, -0.5, 0.89]], operator: ['Kursi operator', 'in', [.60, 3.42, 8.98], [.92, 3.41, 8.90], 64], kabin: ['Interior kabin', 'in', [1.93, 2.60, 9.52], [1.65, 2.83, 9.31], 66],
  apar: ['Tabung pemadam', [-10.9, 3.6, 9.3], [-7.95, 1.75, 8.15]], mesin: ['Dek mesin', [-9.6, -6.2, 11.2], [-4.6, -1.2, 8.3]], slang: ['Slang', [14.2, 11.6, 10.6], [8.3, .8, 9.7]], track: ['Track', [-9.6, 7.6, 2.6], [-3.0, 3.2, 1.5]] };
let inside = false, swing0 = 0;
function carryCamera() {      // kamera di dalam kabin ikut berayun bersama mesin
  if (inside && pose.swing !== swing0) { const a = rad(pose.swing - swing0), y = v().set(0, 1, 0); cam.position.applyAxisAngle(y, a); orbit.target.applyAxisAngle(y, a); }
  swing0 = pose.swing;
}
function lens(on, fov) { inside = on; orbit.maxDistance = on ? .8 : 85; orbit.minDistance = on ? .05 : .3; orbit.maxPolarAngle = on ? 3.0 : 1.62; orbit.enablePan = !on; orbit.rotateSpeed = on ? -.35 : 1; cam.fov = fov || 34; cam.updateProjectionMatrix(); if (worker) worker.visible = !on && wantWorker; }
let wantWorker = true;
let fly = null;
function setView(k, now) {
  const [, p, t, x, fov] = VIEWS[k], w = stage.clientWidth / stage.clientHeight, V = q => new T.Vector3(q[0], q[2], -q[1]); let P, G;
  if (p === 'in') { P = V(t); G = V(x); if (N.upper) { P.applyMatrix4(N.upper.matrixWorld); G.applyMatrix4(N.upper.matrixWorld); } lens(true, fov); now = true; }
  else { if (inside) now = true; lens(false); if (p === 'bucket') { P = V(t).applyMatrix4(N.bucket.matrixWorld); G = V(x).applyMatrix4(N.bucket.matrixWorld); } else { P = V(p); G = V(t); if (['apar', 'mesin', 'slang'].includes(k) && N.upper) { const y = v().set(0, 1, 0); P.applyAxisAngle(y, rad(pose.swing)); G.applyAxisAngle(y, rad(pose.swing)); } } }
  torch.intensity = k === 'dalam' ? 16 : 0;
  if (k in SUNV && $('s-sun')) { $('s-sun').value = SUNV[k]; $('s-sun').oninput(); }
  const wide = { utama: 1.45, samping: 1.5, depan: 1, kanan: 1.3, belakang: 1.3 }[k]; if (wide && w < wide) P.sub(G).multiplyScalar(Math.min(wide / w, 78 / P.length())).add(G);
  if (now || calm) { cam.position.copy(P); orbit.target.copy(G); fly = null; orbit.update(); } else fly = { a: cam.position.clone(), b: P, c: orbit.target.clone(), d: G, t: 0 };
  redraw();
}
// klik dua kali: dekati titik yang ditunjuk
const ray = new T.Raycaster();
canvas.addEventListener('dblclick', e => {
  if (!root || inside) return; const r = canvas.getBoundingClientRect(); ray.setFromCamera(new T.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), cam);
  const h = ray.intersectObjects([root], true).find(q => q.object.visible && q.object.type !== 'Sprite'); if (!h) return;
  const d = cam.position.distanceTo(h.point), n = Math.max(.9, d * .38); fly = { a: cam.position.clone(), b: h.point.clone().add(cam.position.clone().sub(h.point).setLength(n)), c: orbit.target.clone(), d: h.point, t: 0 }; redraw();
});

// ---------------------------------------------------------------- pose, siklus, kendali
const POSE = { dimensi: ['Seperti brosur', { swing: 0, boom: 0, stick: 0, bucket: 0 }], gali: ['Menggali', { swing: 0, boom: 12, stick: 60, bucket: 78 }], angkat: ['Mengangkat', { swing: 0, boom: 23, stick: 21, bucket: -7 }], tuang: ['Menuang', { swing: 0, boom: 28, stick: 55, bucket: 76 }] };
const SL = [['swing', 'Ayun', -180, 180, '°'], ['boom', 'Boom', -12, 34, '°'], ['stick', 'Stick', -4, 66, '°'], ['bucket', 'Bucket', -8, 84, '°'], ['ladder', 'Tangga', 0, 100, '%']];
const SUNV = { utama: 0, samping: 0, depan: 0, kanan: -130, belakang: 82, apar: 82, mesin: 172, gigi: 15, dalam: 40, slang: 0, track: 40 };
const FILL = [[0, 0], [2.2, .12], [4.2, .75], [6, 1], [12.3, 1], [13.1, .5], [13.9, .06], [14.4, 0], [19.4, 0]];
const CYC = [[0, 0, 12, 60, 78], [2.2, 0, 11, 50, 62], [4.2, 0, 13, 36, 34], [6, 0, 15, 22, 4], [7.6, 0, 22, 20, -4], [11, 82, 28, 36, 2], [12.2, 90, 28, 44, 20], [13.8, 90, 28, 56, 76], [15, 88, 27, 56, 74], [18.6, 0, 16, 60, 78], [19.4, 0, 12, 60, 78]];
let move = null, cyc = null;
const ease = t => t * t * (3 - 2 * t);
function setPose(k, now) {
  stopCycle(); const to = POSE[k][1]; if (k !== 'dimensi') setDimsOff();
  setLoad(k === 'angkat' ? 1 : 0); rocks.length = 0; if (drops) drops.count = 0;
  if (now || calm) { Object.assign(pose, to); applyPose(); move = null; } else move = { a: { ...pose }, b: to, t: 0 };
  press('poses', POSE[k][0]); sync();
}
function setDimsOff() { if (dimG.visible) { dimG.visible = false; press('shows', 'Garis dimensi', false); redraw(3); } }
function stopCycle() { if (cyc !== null) { cyc = null; press('poses', null); } }
function press(box, name, on = true) { for (const b of $(box).children) { if (box === 'poses') b.setAttribute('aria-pressed', b.textContent === name); else if (b.textContent === name) b.setAttribute('aria-pressed', on); } }
function sync() { for (const [k, , , , u] of SL) { const i = $('s-' + k); i.value = pose[k]; $('o-' + k).textContent = Math.round(pose[k]) + u; } }
const btn = (box, t, f, p) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.id = box + '-' + t.toLowerCase().replace(/\W+/g, '-'); if (p !== undefined) b.setAttribute('aria-pressed', p); b.onclick = () => root && f(b); $(box).append(b); };
for (const k in POSE) btn('poses', POSE[k][0], () => setPose(k), false);
btn('poses', 'Siklus gali', () => { if (cyc !== null) return stopCycle(); setDimsOff(); move = null; pose.ladder = 0; cyc = 0; press('poses', 'Siklus gali'); redraw(); }, false);
for (const k in VIEWS) btn(['utama', 'samping', 'kanan', 'depan', 'belakang'].includes(k) ? 'views' : 'near', VIEWS[k][0], () => { if (k === 'dalam') { stopCycle(); setLoad(0); } setView(k); });
btn('shows', 'Garis dimensi', () => setDims(!dimG.visible), false);
btn('shows', 'Malam', b => { setNight(!night); b.setAttribute('aria-pressed', night); }, false);
btn('shows', 'Muatan batu', b => { wantLoad = !wantLoad; b.setAttribute('aria-pressed', wantLoad); setLoad(amount); R.shadowMap.needsUpdate = true; redraw(3); }, true);
btn('shows', 'Pekerja 1,80 m', b => { wantWorker = !wantWorker; worker.visible = wantWorker && !inside; b.setAttribute('aria-pressed', wantWorker); R.shadowMap.needsUpdate = true; redraw(3); }, true);
for (const [k, n, a, b, u] of SL) {
  const l = document.createElement('label'); l.innerHTML = `<span>${n}</span><input type="range" id="s-${k}" min="${a}" max="${b}" step=".5" value="0"><output id="o-${k}">0${u}</output>`; $('sliders').append(l);
  l.querySelector('input').oninput = e => { if (!root) return; stopCycle(); setDimsOff(); move = null; pose[k] = +e.target.value; press('poses', null); applyPose(); sync(); };
}
{ const l = document.createElement('label'); l.innerHTML = '<span>Matahari</span><input type="range" id="s-sun" min="-180" max="180" step="1" value="0"><output id="o-sun">0°</output>'; $('sun').append(l); $('s-sun').oninput = () => { setSun(+$('s-sun').value); $('o-sun').textContent = $('s-sun').value + '°'; }; setSun(0); }
fetch('./model/dimensi.json').then(r => r.json()).then(rows => {
  for (const r of rows) { const tr = document.createElement('tr'), a = document.createElement('td'), s = document.createElement('small'); a.textContent = r.k.length > 2 ? '' : r.k; s.textContent = r.nama; a.append(s); tr.append(a); for (const v of [r.resmi, r.model]) { const td = document.createElement('td'); td.textContent = v.toLocaleString('id-ID'); tr.append(td); } $('dims').append(tr); }
});

// ---------------------------------------------------------------- putaran gambar: hanya saat ada yang berubah
function resize() { const w = stage.clientWidth, h = stage.clientHeight; R.setSize(w, h, false); const q = R.getDrawingBufferSize(new T.Vector2()); one.setSize(q.x, q.y); sum.setSize(q.x, q.y); cam.aspect = w / h; cam.updateProjectionMatrix(); redraw(3); }
new ResizeObserver(resize).observe(stage);
let last = 0;
function step(dt) {
  if (move) { move.t = Math.min(1, move.t + dt / 1.8); const e = ease(move.t); for (const k in move.b) pose[k] = move.a[k] + (move.b[k] - move.a[k]) * e; applyPose(); sync(); if (move.t === 1) move = null; }
  if (cyc !== null) {
    cyc = (cyc + dt) % CYC.at(-1)[0]; let i = 0; while (CYC[i + 1][0] <= cyc) i++;
    const a = CYC[i], b = CYC[i + 1], at = j => CYC[Math.max(0, Math.min(CYC.length - 1, j))], u = (cyc - a[0]) / (b[0] - a[0]);
    ['swing', 'boom', 'stick', 'bucket'].forEach((k, n) => { const c = n + 1, h = b[0] - a[0], m0 = i ? (b[c] - at(i - 1)[c]) / (b[0] - at(i - 1)[0]) * h : 0, m1 = i + 2 < CYC.length ? (at(i + 2)[c] - a[c]) / (at(i + 2)[0] - a[0]) * h : 0, u2 = u * u, u3 = u2 * u;
      const lo = Math.min(a[c], b[c]) - 2, hi = Math.max(a[c], b[c]) + 2; pose[k] = Math.min(hi, Math.max(lo, (2 * u3 - 3 * u2 + 1) * a[c] + (u3 - 2 * u2 + u) * m0 + (3 * u2 - 2 * u3) * b[c] + (u3 - u2) * m1)); });
    let j = 0; while (FILL[j + 1][0] <= cyc) j++; const f = FILL[j], g = FILL[j + 1]; setLoad(f[1] + (g[1] - f[1]) * (cyc - f[0]) / (g[0] - f[0]));
    if (cyc < .4) { rocks.length = 0; drops.count = 0; }
    applyPose(); sync(); spill(dt, cyc > 12.35 && cyc < 14.2);
  }
  if (cyc === null) spill(dt, tip(dt));
  if (fly) { fly.t = Math.min(1, fly.t + dt / 1.2); const e = ease(fly.t); cam.position.lerpVectors(fly.a, fly.b, e); orbit.target.lerpVectors(fly.c, fly.d, e); redraw(); if (fly.t === 1) fly = null; }
}
canvas.addEventListener('pointerdown', () => { fly = null; });
canvas.addEventListener('wheel', () => { fly = null; }, { passive: true });
// Render progresif: selama diam, tiap bingkai digeser sub-piksel dan matahari digeser sedikit, lalu dirata-rata.
// Hasilnya tepi halus dan bayangan lunak tanpa pola titik.
const HALF = { type: T.HalfFloatType, magFilter: T.LinearFilter, minFilter: T.LinearFilter }, one = new T.WebGLRenderTarget(4, 4, { ...HALF, samples: 4 }), sum = new T.WebGLRenderTarget(4, 4, { ...HALF, depthBuffer: false });
const flat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), VS = 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const blend = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ uniforms: { t: { value: one.texture }, k: { value: 1 } }, vertexShader: VS, fragmentShader: 'varying vec2 u; uniform sampler2D t; uniform float k; void main(){ gl_FragColor = vec4(min(texture2D(t, u).rgb, vec3(14.)), k); }', transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
const show = new T.Mesh(blend.geometry, new T.ShaderMaterial({ uniforms: { t: { value: sum.texture } }, vertexShader: VS, fragmentShader: 'varying vec2 u; uniform sampler2D t; void main(){ vec3 c = texture2D(t, u).rgb; vec2 d = u - .5; c *= 1. - .34 * dot(d, d); gl_FragColor = vec4(c, 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}', depthTest: false, depthWrite: false }));
const blendS = new T.Scene().add(blend), showS = new T.Scene().add(show);
const MAX = small ? 10 : 30, halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
let count = 0;
function sample() {
  torch.position.copy(cam.position);
  const w = one.width, h = one.height, i = count;
  cam.near = inside ? .03 : Math.min(.3, orbit.getDistance() * .06); cam.updateProjectionMatrix();
  if (i) { cam.setViewOffset(w, h, halton(i, 2) - .5, halton(i, 3) - .5, w, h); const r = Math.sqrt(halton(i, 5)) * .0085, a = halton(i, 7) * 6.283; sun.position.copy(sunDir).addScaledVector(sunA, r * Math.cos(a)).addScaledVector(sunB, r * Math.sin(a)).multiplyScalar(70); if (!small || i % 2) R.shadowMap.needsUpdate = true; }
  else { cam.clearViewOffset(); sun.position.copy(sunDir).multiplyScalar(70); cam.updateMatrixWorld(); placeTags(); }
  R.setRenderTarget(one); R.render(scene, cam);
  blend.material.uniforms.k.value = 1 / (i + 1); const c = R.autoClear; R.autoClear = i === 0; R.setRenderTarget(sum); R.render(blendS, flat); R.autoClear = c;
  R.setRenderTarget(null); R.render(showS, flat); cam.clearViewOffset(); count++;
}
function draw(n = 1) { count = 0; for (let i = 0; i < n; i++) sample(); }
function loop(t = 0) {
  requestAnimationFrame(loop); const dt = Math.min(.05, (t - last) / 1000 || 0); last = t; if (root) step(dt); orbit.update();
  if (window.hold) return;
  if (dirty) { dirty = 0; if (count > 1) R.shadowMap.needsUpdate = true; draw(); } else if (root && count < MAX) sample();
}

// ---------------------------------------------------------------- unduh berkas model
(async () => {
  const dl = window.claude?.use ? await window.claude.use('downloads') : { save: async ({ filename, data }) => { const a = document.createElement('a'); a.href = URL.createObjectURL(data); a.download = filename; a.click(); } };
  if (!dl) return;
  $('get').hidden = false;
  $('unduh').onclick = async () => {
    const say = t => { $('kabar').textContent = t; };
    try { say('Menyiapkan berkas'); const data = await (await fetch('./model/liebherr-r9800.glb')).blob(); await dl.save({ filename: 'liebherr-r9800.glb', data }); say('Berkas dikirim ke peramban.'); } catch { say('Unduhan dibatalkan atau tidak diizinkan di sini.'); }
  };
})();

// untuk pengambilan gambar otomatis
window.R9 = { T, N, step, rocks, state: () => ({ amount, shown: load.visible, cyc, night, inside, tags: tags.filter(t => !t.e.hidden).length }), setSun, setLoad, spill, lens, scene, sun, R, hoses, geo: () => hoseGeo, setPose, setView, setNight, setDims, pose, applyPose, sync, cam, orbit, draw, seek: s => { cyc = s; step(0); cyc = null; } };
start().catch(e => { console.error(e); msg.textContent = 'Model gagal dimuat. Muat ulang halaman untuk mencoba lagi.'; });

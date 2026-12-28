// Penampil Liebherr R 9800. Model dan medan dibuat oleh Python + NumPy (../build.py, ../scene.py); bahan dan langit dari pindaian foto CC0 (../scan.py).
import * as T from 'three';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { OrbitControls } from './vendor/OrbitControls.js';
import { muatBahan, lapis, bagi } from './bahan.js';
import { Medan, GambarBatu, GambarMuatan } from './medan.js';
import { Kemudi, Track, bacaStik } from './kemudi.js';
import { Dunia } from './dunia.js';
import { Kerikil } from './kerikil.js';
import { siklus } from './operator.js';
import { CFG } from './config.js';

const $ = i => document.getElementById(i), stage = $('stage'), canvas = $('c');
const small = Math.min(screen.width, screen.height) < 700;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------------------------------------------------------------- renderer dan cahaya
const R = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
R.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 2));
R.toneMapping = T.ACESFilmicToneMapping;
R.toneMappingExposure = .44;
R.shadowMap.enabled = true;
R.shadowMap.type = T.PCFShadowMap;
R.shadowMap.autoUpdate = false;
const scene = new T.Scene(), cam = new T.PerspectiveCamera(34, 1, .3, 900);
scene.fog = new T.FogExp2('#b4bfca', CFG.look.haze);
const SUN0 = new T.Vector3(.554, .742, .378).normalize(), SUNA = 85, sunDir = SUN0.clone(), UP = new T.Vector3(0, 1, 0);
const SIANG = CFG.look.sun, sun = new T.DirectionalLight('#fff1de', SIANG);
sun.castShadow = true;
sun.shadow.mapSize.setScalar(small ? 2048 : 4096);
Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 24, bottom: -22, near: 5, far: 330 });
sun.shadow.bias = -.00009;
sun.shadow.normalBias = .03;
sun.shadow.radius = 1.4;
sun.position.copy(sunDir).multiplyScalar(70);
sun.target.position.set(2, 4, 0);
scene.add(sun, sun.target);
const bounce = new T.DirectionalLight('#e9d6bb', 1.0);   // cahaya pantul dari dinding pit
scene.add(bounce);
const torch = new T.PointLight('#fff3df', 0, 12, 1.2);   // senter pemeriksa untuk melihat ke dalam bucket
scene.add(torch);

const orbit = new OrbitControls(cam, canvas);
Object.assign(orbit, { enableDamping: !calm, dampingFactor: .08, minDistance: .3, maxDistance: 85, maxPolarAngle: 1.62, zoomSpeed: .8 });
let dirty = 1;
const redraw = () => { dirty = 1; };
orbit.addEventListener('change', () => redraw());

// ---------------------------------------------------------------- kinematika (sama dengan rig.py)
let PV, N = {}, hoses = [], laddDeg;
const pose = { swing: 0, boom: 0, stick: 0, bucket: 0, ladder: 0 };   // dipakai bersama dengan dunia.js
const rad = d => d * Math.PI / 180;
const ang = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
let rantai, dunia; const poseS = {};
const Z = new T.Vector3(0, 0, 1), q0 = new T.Quaternion(), aS = new T.Vector3();

function applyPose(pose_ = pose) {
  const pose = pose_, P = PV, { tb, ts, tk, rk, lk, onB, onS, onR } = rantai.hitung(pose);
  const rot = (n, d) => N[n].quaternion.setFromAxisAngle(Z, d);
  N.upper.rotation.y = rad(pose.swing);
  rot('boom', tb); rot('stick', ts - tb); rot('bucket', tk - ts); rot('rocker', rk - ts); rot('link', lk - rk);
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
  if (hoses.some(h => !h.key) || ['swing', 'boom', 'stick', 'bucket', 'ladder'].some(k => poseS[k] !== pose[k])) { Object.assign(poseS, pose); bendHoses(); }
  carryCamera(pose);
  R.shadowMap.needsUpdate = true;
  redraw();
}

// slang: batang elastis dengan panjang tetap (sama dengan settle() di hydraulics.py).
// Semua slang berada dalam satu geometri; hanya slang yang ujungnya bergerak yang dihitung ulang.
const HN = 26, HS = 10, ITER = 30, inv = new T.Matrix4(), v = () => new T.Vector3();
const X = new Float64Array(HN * 3), D = new Float64Array(HN * 3), B0 = new Float64Array(HN * 6);
const pjg = (x, y, z) => Math.sqrt(x * x + y * y + z * z);          // Math.hypot jauh lebih lambat; di sini dipakai ribuan kali per bingkai
function settle(a, da, b, db, L) {
  const n2 = HN * 2, d = pjg(a[0] - b[0], a[1] - b[1], a[2] - b[2]); L = Math.max(L, 1.02 * d);
  let lo = .02, hi = 9, len = 0;
  const bez = m => { len = 0; for (let i = 0; i < n2; i++) { const u = i / (n2 - 1), w = 1 - u, k0 = w * w * w, k1 = 3 * u * w * w, k2 = 3 * u * u * w, k3 = u * u * u; const e = k0 + k1, f = k2 + k3, g = k1 * m / 3, y = k2 * m / 3, o = i * 3; B0[o] = e * a[0] + g * da[0] + f * b[0] + y * db[0]; B0[o + 1] = e * a[1] + g * da[1] + f * b[1] + y * db[1]; B0[o + 2] = e * a[2] + g * da[2] + f * b[2] + y * db[2]; if (i) len += pjg(B0[i * 3] - B0[i * 3 - 3], B0[i * 3 + 1] - B0[i * 3 - 2], B0[i * 3 + 2] - B0[i * 3 - 1]); } };
  for (let k = 0; k < 14; k++) { const m = (lo + hi) / 2; bez(m); len < L ? lo = m : hi = m; }
  // sebar titik merata
  let acc = 0, j = 0; const all = len;
  for (let i = 0; i < HN; i++) {
    const want = all * i / (HN - 1);
    for (;;) { const s = j * 3, l = pjg(B0[s + 3] - B0[s], B0[s + 4] - B0[s + 1], B0[s + 5] - B0[s + 2]); if (acc + l >= want || j >= n2 - 2) { const t = l ? Math.min(1, (want - acc) / l) : 0; for (let c = 0; c < 3; c++) X[i * 3 + c] = B0[s + c] + (B0[s + 3 + c] - B0[s + c]) * t; break; } acc += l; j++; }
  }
  const h = L / (HN - 1), g = -.00042 * L * L, E = (HN - 1) * 3;
  const pin = () => { for (let c = 0; c < 3; c++) { X[c] = a[c]; X[3 + c] = a[c] + da[c] * h; X[E + c] = b[c]; X[E - 3 + c] = b[c] + db[c] * h; } };
  for (let k = 0; k < ITER; k++) {
    for (let i = 6; i < E - 3; i++) D[i] = X[i - 6] - 4 * X[i - 3] + 6 * X[i] - 4 * X[i + 3] + X[i + 6];
    for (let i = 6; i < E - 3; i++) X[i] += -.1 * D[i] + (i % 3 === 1 ? g : 0);
    for (let r = 0; r < 3; r++) {
      pin(); D.fill(0);
      for (let i = 0; i < E; i += 3) { const x = X[i + 3] - X[i], y = X[i + 4] - X[i + 1], z = X[i + 5] - X[i + 2], f = .5 * (1 - h / Math.max(pjg(x, y, z), 1e-9)); D[i] += x * f; D[i + 1] += y * f; D[i + 2] += z * f; D[i + 3] -= x * f; D[i + 4] -= y * f; D[i + 5] -= z * f; }
      for (let i = 0; i < E + 3; i++) X[i] += D[i];
    }
  }
  pin();
}
let hoseGeo, gilirS = 0; const CS = Array.from({ length: HS + 1 }, (_, j) => Math.cos(j / HS * 2 * Math.PI)), SN = Array.from({ length: HS + 1 }, (_, j) => Math.sin(j / HS * 2 * Math.PI));
function bendHoses(all) {
  inv.copy(N.upper.matrixWorld).invert();
  gilirS++; const m = new T.Matrix4(), P = hoseGeo.attributes.position.array, Q = hoseGeo.attributes.normal.array; let hit = 0;
  for (const h of hoses) {
    m.multiplyMatrices(inv, h.a.o.matrixWorld); h.A.copy(h.a.p).applyMatrix4(m); h.dA.copy(h.a.d).transformDirection(m);
    m.multiplyMatrices(inv, h.b.o.matrixWorld); h.B.copy(h.b.p).applyMatrix4(m); h.dB.copy(h.b.d).transformDirection(m);
    const key = [...h.A, ...h.B, ...h.dA, ...h.dB]; if (!all && h.key && key.every((k, i) => Math.abs(k - h.key[i]) < 2e-5)) continue;
    // saat bergerak, bentuk eksaknya dihitung bergiliran tiap dua bingkai; di sela itu lengkungnya digeser mengikuti kedua ujungnya
    if (!all && h.X && (kemudi?.on || cyc) && (gilirS + h.o) & 1) { const A = h.E, a = [h.A.x - A[0], h.A.y - A[1], h.A.z - A[2]], b = [h.B.x - A[3], h.B.y - A[4], h.B.z - A[5]]; if (Math.max(...a.map(Math.abs), ...b.map(Math.abs)) < .25) { for (let i = 0; i < HN; i++) { const w = i / (HN - 1); for (let c = 0; c < 3; c++) X[i * 3 + c] = h.X[i * 3 + c] + a[c] * (1 - w) + b[c] * w; } h.key = null; } else { h.key = key; settle([...h.A], [...h.dA], [...h.B], [...h.dB], h.L); } }
    else { h.key = key; settle([...h.A], [...h.dA], [...h.B], [...h.dB], h.L); (h.X ||= new Float64Array(HN * 3)).set(X); h.E = [...h.A, ...h.B]; }
    hit = 1; let o = h.o, ex = 0, ey = 0, ez = 1; const r = h.r;
    for (let i = 0; i < HN; i++) {
      const p = Math.max(i - 1, 0) * 3, q = Math.min(i + 1, HN - 1) * 3, I = i * 3; let tx = X[q] - X[p], ty = X[q + 1] - X[p + 1], tz = X[q + 2] - X[p + 2], l = 1 / pjg(tx, ty, tz); tx *= l; ty *= l; tz *= l;
      l = ex * tx + ey * ty + ez * tz; ex -= tx * l; ey -= ty * l; ez -= tz * l; l = 1 / pjg(ex, ey, ez); ex *= l; ey *= l; ez *= l; const fx = ty * ez - tz * ey, fy = tz * ex - tx * ez, fz = tx * ey - ty * ex;
      for (let j = 0; j <= HS; j++) { const c = CS[j], d = SN[j], x = ex * c + fx * d, y = ey * c + fy * d, z = ez * c + fz * d; P[o] = X[I] + x * r; P[o + 1] = X[I + 1] + y * r; P[o + 2] = X[I + 2] + z * r; Q[o] = x; Q[o + 1] = y; Q[o + 2] = z; o += 3; }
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

// ---------------------------------------------------------------- pantulan kaca
function clearGlass(m) {      // pantulan tetap kuat walau kacanya bening
  m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `vec3 sp = min(reflectedLight.directSpecular, vec3(.10)) + reflectedLight.indirectSpecular; float ra = diffuseColor.a + max(sp.r, max(sp.g, sp.b)) * (1. - diffuseColor.a); ra = clamp(ra, 0., 1.);
    outgoingLight = ((reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) * diffuseColor.a + sp) / max(ra, 1e-3); diffuseColor.a = ra;\n#include <opaque_fragment>`); };
  m.depthWrite = false; m.side = T.FrontSide;
}

// ---------------------------------------------------------------- fisika: langkah tetap 1/60 s, gambar dihaluskan di antara dua langkah
let nb = 0; const lampMats = new Set(), amberMats = new Set(), layar = {};
let wantLoad = true, GB, GM, sisa = 0, bangun = 0, msFisika = 0;
const lama = { pose: {}, p: [0, 0, 0], q: [0, 0, 0, 1] }, tampil = { ...pose }, faseG = [0, 0], qa = new T.Quaternion(), qb = new T.Quaternion();
function simpanLama(awal) { Object.assign(lama.pose, pose); lama.p = [...dunia.mesin.p]; lama.q = [...dunia.mesin.q]; if (awal) { sisa = 0; gambarkan(1); } }
function fisika(dt, m) {
  const H = CFG.clock.step, t = performance.now(); sisa = Math.min(sisa + dt, H * CFG.clock.maxSteps); let n = 0;
  while (sisa > H - 1e-6) { simpanLama(); dunia.langkah(H, typeof m === 'function' ? m() : m); GB.sentuh(dunia); sisa = Math.max(0, sisa - H); n++; }
  if (n) msFisika += (( performance.now() - t) / n - msFisika) * .1; gambarkan(sisa / H); return n;
}
function gambarkan(a) {                // letak badan dan pose di antara langkah lalu dan langkah kini
  const M = dunia.mesin, r = root; r.position.set(...lama.p).lerp(aS.set(...M.p), a); r.quaternion.copy(qa.set(...lama.q)).slerp(qb.set(...M.q), a);
  for (const k in pose) tampil[k] = pose[k]; if (dunia.pakaiHidrolik && a < 1) for (const k of ['swing', 'boom', 'stick', 'bucket']) { let d = pose[k] - lama.pose[k]; if (k === 'swing') d = (d + 540) % 360 - 180; tampil[k] = lama.pose[k] + d * a; }
  for (const s of [0, 1]) { const d = dunia.fase[s] - faseG[s]; if (d) { faseG[s] = dunia.fase[s]; track.maju(s, d); } } applyPose(tampil);
}
function isiBak(f) { dunia.isiPenuh(wantLoad ? f : 0); bangun = 30; }

// ---------------------------------------------------------------- muat berkas
let root, worker;
const got = {}, bar = $('bar'), msg = $('msg');
const tick = n => e => { got[n] = e.loaded; const mb = Object.values(got).reduce((a, b) => a + b, 0) / 1e6; msg.textContent = `Memuat model, ${mb.toFixed(0)} dari sekitar ${TOTAL_MB} MB`; bar.style.width = Math.min(98, mb / TOTAL_MB * 100) + '%'; };
const TOTAL_MB = 85, medan = new Medan(R, CFG); let kemudi, track, tuas = {};
const loader = new GLTFLoader();

const atlas = new Set();
async function start() {
  resize();
  const info = await (await fetch('./model/langit.json')).json(); await langit(info);
  setView('utama', true);
  loop();
  const [land, gl, ats, kab, , kontak] = await Promise.all([loader.loadAsync('./model/scene.glb', tick('scene')), loader.loadAsync('./model/liebherr-r9800.glb', tick('model')), loader.loadAsync('./model/atas.glb', tick('atas')), loader.loadAsync('./model/kabin.glb', tick('kabin')),
    muatBahan(small, () => { nb += 1.7; tick('bahan')({ loaded: nb * 1e6 }); }), new T.TextureLoader().loadAsync('./model/kontak.png'), medan.muat()]);
  kontak.flipY = false; kontak.needsUpdate = true; bagi.uKontak.value = kontak; const batu = { bongkah: [], batu: [], kerikil: [], gugus: [] };
  land.scene.traverse(o => { if (!o.isMesh) return; const m = /^(bongkah|batu|kerikil|gugus)_/.exec(o.name); if (m) batu[m[1]].push(o.geometry); if (o.name === 'pekerja') { worker = o; o.castShadow = o.receiveShadow = true; } });
  worker.removeFromParent(); scene.add(worker); worker.position.y += medan.tinggi(9.2, -6.9);
  root = gl.scene.getObjectByName('Liebherr_R9800'); PV = root.userData.engsel_xz; dunia = new Dunia(CFG, PV, medan.bumi, CFG.stones.pool.low); dunia.pose = pose; dunia.pakaiHidrolik = false; rantai = dunia.rantai; laddDeg = root.userData.tangga_deg;
  const rumah = gl.scene.getObjectByName('upper'); for (const q of [ats, kab]) for (const o of [...q.scene.children[0].children]) rumah.add(o);
  const topeng = {}; gl.scene.traverse(o => {
    N[o.name] ??= o; o.userData.q0 = o.quaternion.clone();
    if (!o.isMesh) return;
    const m = o.material; o.receiveShadow = true; o.castShadow = !m.transparent; o.frustumCulled = false;
    for (const k of ['map', 'normalMap', 'roughnessMap']) if (m[k]) m[k].anisotropy = 8;
    if (/^R9800_/.test(m.name)) {
      const n = o.geometry.attributes.normal; o.geometry.setAttribute('kelas', new T.InterleavedBufferAttribute(n.data, 1, 3, false));       // bita ke-4 normal = kelas bahan
      if (!topeng[m.name]) { const t = topeng[m.name] = new T.TextureLoader().load(`./model/topeng/${m.name}.jpg`, () => redraw(3)); t.flipY = false; t.anisotropy = 4; lapis(m, t); atlas.add(m); }
    }
    if (m.name === 'kaca') { clearGlass(m); o.renderOrder = 3; } if (m.name === 'debu_kaca') { m.depthWrite = false; o.renderOrder = 4; } if (m.name === 'label') { m.polygonOffset = true; m.polygonOffsetFactor = -1; m.map.anisotropy = 8; }
    if (m.name === 'lampu_kerja') lampMats.add(m); if (m.name === 'lampu_putar') amberMats.add(m); if (/^layar/.test(m.name)) { m.emissiveIntensity = .9; layar[m.name] = m; }
  });
  if (small) for (const m of atlas) for (const k of ['map']) { const t = m[k]; if (t.image.width > 2048) { t.image = await createImageBitmap(t.image, { resizeWidth: 2048, resizeHeight: 2048, resizeQuality: 'high' }); t.needsUpdate = true; } }
  // pad track menjadi instance: 82 gambar -> 8; urutan disimpan supaya track bisa berjalan
  const peta = [], im = [];
  for (const nm of ['track_kiri', 'track_kanan']) {
    const g = N[nm], by = new Map(), urut = [], semua = [];
    for (const c of [...g.children]) { c.updateMatrix(); (by.get(c.geometry) || by.set(c.geometry, []).get(c.geometry)).push(c); g.remove(c); }
    for (const [geo, l] of by) { const im = new T.InstancedMesh(geo, l[0].material, l.length); l.forEach((c, i) => { im.setMatrixAt(i, c.matrix); urut[+c.name.slice(-2) - 1] = [im, i]; }); im.castShadow = im.receiveShadow = true; im.frustumCulled = false; g.add(im); semua.push(im); }
    peta.push(urut); im.push(semua);
  }
  track = new Track(N, root.userData.lintasan, im[0], im[1]); track.peta = peta; dunia.rit = track.P / 41;
  pasangLayar();
  makeHoses();
  scene.add(gl.scene);
  GB = new GambarBatu(scene, [...batu.batu, ...batu.gugus], batu.bongkah, batu.kerikil, medan, CFG); GM = new GambarMuatan(N.bucket, dunia.bak, batu.batu[2], GB);
  Object.assign(pose, POSE.angkat[1]); for (let i = 0; i < 90; i++) { dunia.mesin.titikBerat(pose, rantai.hitung(pose), 86); dunia.mesin.langkah(CFG.clock.step, 0, 0); }
  siapkanKemudi(); makeLamps(); makeDims(); terapMutu(mutu); medan.langit(4096, sunDir, 0, 0); terang0 = medan.terang(0, 0)[0]; setNight(false);
  setPose('angkat', true); fisika(.05);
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
let dl = null;
async function langit(info) {        // langit HDR asli: kubah untuk mata, peta 16 bit untuk penerangan
  const b = await createImageBitmap(await (await fetch('./model/cahaya.png')).blob(), { colorSpaceConversion: 'none' }), c = document.createElement('canvas'), w = b.width, h = b.height / 2; c.width = w; c.height = h * 2; const x = c.getContext('2d'); x.drawImage(b, 0, 0);
  const d = x.getImageData(0, 0, w, h * 2).data, [lo, hi] = info.log2, f = new Uint16Array(w * h * 4), K = w * h * 4;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const a = (j * w + i) * 4, o = ((h - 1 - j) * w + i) * 4; for (let k = 0; k < 3; k++) f[o + k] = T.DataUtils.toHalfFloat(2 ** (lo + (hi - lo) * (d[a + k] * 256 + d[K + a + k]) / 65535)); f[o + 3] = 15360; }
  const e = new T.DataTexture(f, w, h, T.RGBAFormat, T.HalfFloatType); e.mapping = T.EquirectangularReflectionMapping; e.minFilter = e.magFilter = T.LinearFilter; e.wrapS = T.RepeatWrapping; e.needsUpdate = true;
  const pm = new T.PMREMGenerator(R); scene.environment = pm.fromEquirectangular(e).texture; pm.dispose(); scene.environmentIntensity = 1;
  const t = await new T.TextureLoader().loadAsync('./model/langit.jpg'); t.colorSpace = T.SRGBColorSpace; t.minFilter = T.LinearFilter; t.generateMipmaps = false; t.wrapS = T.RepeatWrapping;
  dl = new T.Mesh(new T.SphereGeometry(400, 64, 48), new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, depthTest: false, uniforms: { t: { value: t }, k: { value: 1 }, tinggi: { value: info.tinggi }, kabut: { value: new T.Color() } }, vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.); gl_Position = p.xyww; }',
    fragmentShader: 'varying vec3 d; uniform sampler2D t; uniform float k, tinggi; uniform vec3 kabut; void main(){ vec3 q = normalize(d); vec2 u = vec2(atan(q.z, q.x) / 6.2831853 + .5, 1. - (.5 - asin(clamp(q.y, -1., 1.)) / 3.14159265) / tinggi); vec3 c = texture2D(t, vec2(u.x, max(u.y, .012))).rgb; c = min(c / max(1. - c, .03), 14.) * k; gl_FragColor = vec4(mix(c, kabut, .85 * smoothstep(.16, -.01, q.y)), 1.); }' }));
  dl.renderOrder = -10; dl.frustumCulled = false; scene.add(dl);
}
function setSun(deg) {        // putar matahari beserta langitnya
  const a = rad(deg + SUNA); sunDir.copy(SUN0).applyAxisAngle(UP, a); scene.environmentRotation.y = a; if (dl) dl.rotation.y = a; bounce.position.set(-sunDir.x, .35, -sunDir.z).multiplyScalar(50); if (window.ready) medan.langit(4096, sunDir, root.position.x, root.position.z);
  sunA.crossVectors(sunDir, UP).normalize(); sunB.crossVectors(sunDir, sunA); R.shadowMap.needsUpdate = true; redraw();
}
function setNight(on) {
  night = on;
  sun.color.set(on ? '#8fa9d8' : '#fff1de'); sun.intensity = on ? .16 : SIANG; terangi(1);
  if (dl) { dl.material.uniforms.k.value = on ? .012 : 1; }
  scene.fog.color.set(on ? '#05070b' : '#b4bfca').multiplyScalar(on ? .6 : 1.25); dl?.material.uniforms.kabut.value.copy(scene.fog.color);
  if (!dome) { dome = new T.PointLight('#fff2dc', 0, 4.5, 1.6); dome.position.set(.94, 9.62, -3.42); N.upper.add(dome); }
  dome.intensity = on ? 3.0 : 2.0; if (kemudi) kemudi.debu.m.material.uniforms.terang.value = on ? .10 : 1; lampu(on); R.shadowMap.needsUpdate = true; redraw(3);
}
// di dasar pit yang dalam langit yang terlihat menyempit: cahaya langit, pantulan, dan kabut ikut meredup; mata sedikit menyesuaikan
let terang0 = 1, visM = 1, menyala = false;
function terangi(k = .08) { if (!root) return; const v = Math.min(1, medan.terang(root.position.x, root.position.z)[0] / terang0); visM += (v - visM) * k; bagi.uLg.value.w = visM * terang0; scene.environmentIntensity = (night ? .035 : 1) * visM * CFG.look.sky; bounce.intensity = night ? 0 : visM; R.toneMappingExposure = .44 * (1 + .5 * (1 - visM)); if (menyala && !night) for (const l of lamps) if (l.isSpotLight) l.intensity = 800 + 1800 * visM; }
function lampu(on) {
  menyala = on; lampMats.forEach(m => { m.emissive.set(on ? '#fffbe9' : '#1a1a17'); m.emissiveIntensity = on ? 16 : .5; }); amberMats.forEach(m => { m.emissiveIntensity = on ? 8 : 1; });
  lamps.forEach(l => { l.visible = on; if (l.isSpotLight) l.intensity = (night ? 1500 : 800 + 1800 * visM); }); redraw(3);
}

// ---------------------------------------------------------------- layar hidup di kabin: panel mesin dan dua kamera
let papanCv, papanTx, rt = [], kamera = [], giliran = 0;
function pasangLayar() {
  papanCv = document.createElement('canvas'); papanCv.width = 1120; papanCv.height = 840; papanTx = new T.CanvasTexture(papanCv); papanTx.colorSpace = T.SRGBColorSpace; papanTx.flipY = false; papanTx.anisotropy = 8; gambarPapan();
  const m = layar.layar_scr1; m.emissiveMap = papanTx; m.needsUpdate = true;
  for (const [i, n, p, a, fov] of [[0, 'layar_scr2', [-8.42, 7.35, 0], [-20, .5, 0], 74], [1, 'layar_scr3', [2.9, 7.6, 3.85], [9, 0, 9], 78]]) {
    const t = rt[i] = new T.WebGLRenderTarget(448, 268, { samples: 2, type: T.HalfFloatType }); t.texture.repeat.set(1, -1); t.texture.offset.set(0, 1); t.texture.wrapT = T.RepeatWrapping; const c = kamera[i] = new T.PerspectiveCamera(fov, 448 / 268, .2, 500); c.position.set(...p); N.upper.add(c); c.lookAt(N.upper.localToWorld(new T.Vector3(...a))); layar[n].emissiveMap = t.texture; layar[n].emissiveIntensity = .55; layar[n].needsUpdate = true;
  }
}
function gambarPapan() {
  const c = papanCv.getContext('2d'), k = kemudi, rpm = k?.on ? k.rpm : 900, b = k?.beban || 0, W = '#eceff1'; c.setTransform(2, 0, 0, 2, 0, 0); c.fillStyle = '#07080b'; c.fillRect(0, 0, 560, 420); c.lineCap = 'butt'; c.textAlign = 'center'; const tx = (t, x, y, s, w = W, al = 'center') => { c.fillStyle = w; c.textAlign = al; c.font = `600 ${s}px Archivo,Arial`; c.fillText(t, x, y); }, arc = (x, y, r, a, z, w, l) => { c.strokeStyle = w; c.lineWidth = l; c.beginPath(); c.arc(x, y, r, a, z); c.stroke(); }, jrm = (x, y, r, a, l) => { c.strokeStyle = W; c.lineWidth = l; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); c.stroke(); };
  const d = new Date(); tx(d.toTimeString().slice(0, 5), 280, 36, 25); arc(32, 27, 14, 0, 7, W, 2.2); tx('P', 32, 33, 17); const amount = Math.min(1, dunia.muatan()); tx(`${Math.round(dunia.bak.ton())} t`, 540, 35, 20, amount > .97 ? '#ffc53d' : W, 'right'); c.fillStyle = W; c.fillRect(10, 52, 540, 1.6);
  const P = Math.PI; [[80, 148, .42 + .1 * b, '°C', 82 + 6 * b], [205, 112, .62, 'FUEL %', 62], [332, 112, .46 + .12 * b, 'HYD °C', 61 + 9 * b], [480, 148, .40 + .1 * b, '°C', 84 + 5 * b]].forEach(([x, y, v, t, n], i) => { i === 1 ? (arc(x, y, 52, P, P * 1.15, '#e2372f', 5), arc(x, y, 52, P * 1.15, 2 * P, '#79c936', 5)) : (arc(x, y, 52, P, P * 1.5, '#3f8cf0', 5), arc(x, y, 52, P * 1.5, P * 1.85, '#79c936', 5), arc(x, y, 52, P * 1.85, 2 * P, '#e2372f', 5)); jrm(x, y, 44, P + P * v, 2.4); tx(Math.round(n), x, y + 20, 17); tx(t, x, y + 35, 10.5, '#aeb6bd'); });
  [[190, '1'], [370, '2']].forEach(([x, n], i) => { arc(x, 252, 76, 0, 7, W, 1.8); for (let q = 0; q <= 20; q++) { const a = P * .85 + q / 20 * P * 1.3, r = q % 5 ? 70 : 64; c.strokeStyle = q > 18 ? '#e2372f' : W; c.lineWidth = 1.8; c.beginPath(); c.moveTo(x + Math.cos(a) * r, 252 + Math.sin(a) * r); c.lineTo(x + Math.cos(a) * 76, 252 + Math.sin(a) * 76); c.stroke(); if (!(q % 5)) tx(q * 100, x + Math.cos(a) * 49, 256 + Math.sin(a) * 49, 11); } jrm(x, 252, 62, P * .85 + (rpm + i * 6) / 2000 * P * 1.3, 3); c.fillStyle = W; c.beginPath(); c.arc(x, 252, 5, 0, 7); c.fill(); tx('n/min', x, 288, 10, '#aeb6bd'); tx(n, x, 310, 18); });
  const batang = (x, v, t, w) => { c.fillStyle = '#1d232b'; c.fillRect(x, 190, 16, 130); c.fillStyle = w; c.fillRect(x, 320 - 130 * v, 16, 130 * v); tx(t, x + 8, 336, 10, '#aeb6bd'); }; batang(48, k?.alir || .04, 'POMPA', '#3f8cf0'); batang(496, amount, 'MUAT', amount > .97 ? '#ffc53d' : '#79c936');
  ['HOME', 'ALARM', 'SERVIS', 'INFO', 'MODE', 'KAMERA', 'LAMPU', 'BISU'].forEach((t, i) => { const x = 12 + 67.5 * i; c.fillStyle = i ? '#1c2431' : '#33445c'; c.fillRect(x, 366, 62, 42); tx(t, x + 31, 391, 11.5); }); tx(`BOOM ${Math.round(pose.boom)}°   STICK ${Math.round(pose.stick)}°   BUCKET ${Math.round(pose.bucket)}°   AYUN ${Math.round(pose.swing)}°`, 280, 355, 12, '#c8cfd5');
  papanTx.needsUpdate = true;
}
function layarHidup() {
  if (!rt.length) return; gambarPapan(); const i = giliran++ % 2, g = N.kabin.visible, n = R.shadowMap.needsUpdate; R.shadowMap.needsUpdate = false; layar['layar_scr' + (i + 2)].emissiveMap = null; R.setRenderTarget(rt[i]); R.clear(); R.render(scene, kamera[i]); R.setRenderTarget(null); layar['layar_scr' + (i + 2)].emissiveMap = rt[i].texture; R.shadowMap.needsUpdate = n;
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
  gigi: ['Gigi bucket', 'bucket', [-2.75, 4.9, 7.29], [-0.98, 0.9, 3.83]], dalam: ['Dalam bucket', 'bucket', [0.83, 2.3, 5.73], [-1.56, -0.5, 0.89]], operator: ['Kursi operator', 'in', [.62, 3.42, 8.98], [.92, 3.40, 8.885], 66], kabin: ['Interior kabin', 'in', [1.96, 3.98, 9.50], [1.72, 3.75, 9.30], 70], meja: ['Meja tombol', 'in', [.86, 3.30, 8.98], [1.04, 2.99, 8.60], 46], kursi: ['Belakang kursi', 'in', [.02, 3.95, 9.28], [.32, 3.66, 9.04], 72],
  apar: ['Tabung pemadam', [-10.9, 3.6, 9.3], [-7.95, 1.75, 8.15]], mesin: ['Dek mesin', [-9.6, -6.2, 11.2], [-4.6, -1.2, 8.3]], slang: ['Slang', [14.2, 11.6, 10.6], [8.3, .8, 9.7]], track: ['Track', [-9.6, 7.6, 2.6], [-3.0, 3.2, 1.5]] };
let inside = false, swing0 = 0;
function carryCamera(pose) {  // kamera di dalam kabin ikut berayun bersama mesin
  if (inside && !kemudi?.on && pose.swing !== swing0) { const a = rad(pose.swing - swing0), y = v().set(0, 1, 0); for (const q of [cam.position, orbit.target]) root.localToWorld(root.worldToLocal(q).applyAxisAngle(y, a)); }
  swing0 = pose.swing;
}
// isi kabin (150 ribu segitiga) tak terlihat dari kamera luar saat mengemudi
function isiKabin() { const k = N.kabin; if (!k) return; const luar = !inside; k.visible = !(luar && kemudi?.on && CFG.quality[mutu].hideCab); k.traverse(o => { if (o.isMesh && !o.material.transparent) o.castShadow = !luar; }); }
function lens(on, fov) { inside = on; isiKabin(); orbit.maxDistance = on ? .8 : 85; orbit.minDistance = on ? .05 : .3; orbit.maxPolarAngle = on ? 3.0 : 1.62; orbit.enablePan = !on; orbit.rotateSpeed = on ? -.35 : 1; cam.fov = fov || 34; cam.updateProjectionMatrix(); if (worker) worker.visible = !on && wantWorker; }
let wantWorker = true;
let fly = null;
function setView(k, now) {
  const [, p, t, x, fov] = VIEWS[k], w = stage.clientWidth / stage.clientHeight, V = q => new T.Vector3(q[0], q[2], -q[1]); let P, G;
  if (p === 'in') { P = V(t); G = V(x); if (N.upper) { P.applyMatrix4(N.upper.matrixWorld); G.applyMatrix4(N.upper.matrixWorld); } lens(true, fov); now = true; }
  else { if (inside) now = true; lens(false); if (p === 'bucket') { P = V(t).applyMatrix4(N.bucket.matrixWorld); G = V(x).applyMatrix4(N.bucket.matrixWorld); } else { P = V(p); G = V(t); if (root) { if (['apar', 'mesin', 'slang'].includes(k)) { const y = v().set(0, 1, 0); P.applyAxisAngle(y, rad(pose.swing)); G.applyAxisAngle(y, rad(pose.swing)); } P.applyMatrix4(root.matrixWorld); G.applyMatrix4(root.matrixWorld); } } }
  torch.intensity = k === 'dalam' ? 26 : 0;
  if (k in SUNV && $('s-sun')) { $('s-sun').value = SUNV[k]; $('s-sun').oninput(); }
  if (!inside && root) P.y = Math.max(P.y, medan.tinggi(P.x, P.z) + .8);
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

// ---------------------------------------------------------------- mode kemudi
function siapkanKemudi() {
  for (const k of ['tuas_kiri', 'tuas_kanan', 'pedal_kiri', 'pedal_kanan']) tuas[k] = N[k];
  kemudi = new Kemudi({ canvas, scene, cam, orbit, N, root, pose, medan, track, dunia, kecil: small, redraw, fisika, simpanLama, panelUji, pulih: () => { medan.perbarui(1024); GB.L.forEach(o => { o.hilang = 0; }); GB.dudukkan(true); },
    lensa: on => { lens(on, on ? 72 : 46); if (worker) worker.visible = false; }, lampu: () => lampu(!menyala), malam: () => setNight(!night),
    tuas: m => { const s = (n, x, z) => { tuas[n].rotation.x += (x - tuas[n].rotation.x) * .3; tuas[n].rotation.z += (z - tuas[n].rotation.z) * .3; }; s('tuas_kiri', -m.swing * .26, -m.stick * .26); s('tuas_kanan', m.bucket * .26, m.boom * .26); s('pedal_kiri', 0, -m.kiri * .2); s('pedal_kanan', 0, -m.kanan * .2); },
    siapkan: () => { stopCycle(); move = fly = null; dunia.bak.beku = false; setDimsOff(); orbit.enabled = false; lens(false, 46); if (worker) worker.visible = false; torch.intensity = 0; dunia.isiPenuh(0); dunia.kunci = false; dunia.pakaiHidrolik = true; for (const k in dunia.v) dunia.v[k] = 0; $('s-sun').value = -165; $('s-sun').oninput(); terapTampilan(); simpanLama(true); },
    selesai: () => { orbit.enabled = true; cam.up.set(0, 1, 0); skala = 1; dunia.pakaiHidrolik = false; for (const k in dunia.v) dunia.v[k] = 0; bangun = 60; terapTampilan(); lens(false); sync(); setView('utama', true); } });
  $('kemudikan').disabled = false; $('kemudikan').onclick = () => kemudi.mulai(); $('keluar').onclick = () => kemudi.berhenti(); $('bantuan').onclick = () => kemudi.aksi('options'); $('bisu').onclick = e => { kemudi.bisu = !kemudi.bisu; e.currentTarget.setAttribute('aria-pressed', !kemudi.bisu); }; $('penuh').onclick = () => { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.().catch(() => {}); };
  $('gkam').onclick = () => kemudi.aksi('segitiga');
}
function cekStik() { const g = bacaStik(), e = $('stik'); const t = g?.galat ? 'Peramban ini memblokir stik di halaman ini. Papan ketik tetap bisa dipakai.' : g ? `${/dualsense|054c|ps5/i.test(g.id) ? 'Stik PS5' : 'Stik'} tersambung. Tekan ✕ atau tombol Kemudikan.` : 'Sambungkan stik PS5 lewat USB atau Bluetooth, lalu tekan satu tombolnya. Tanpa stik, papan ketik juga bisa.'; if (e.textContent !== t) e.textContent = t; const x = g && !g.galat && g.b.silang > .5; if (x && !cekStik.x && root && !kemudi?.on && window.ready) kemudi.mulai(); cekStik.x = x; }

// ---------------------------------------------------------------- pose, siklus, kendali
const POSE = { dimensi: ['Seperti brosur', { swing: 0, boom: 0, stick: 0, bucket: 0 }], gali: ['Menggali', { swing: 0, boom: 12, stick: 60, bucket: 78 }], angkat: ['Mengangkat', { swing: 0, boom: 23, stick: 21, bucket: 12 }], tuang: ['Menuang', { swing: 0, boom: 28, stick: 55, bucket: 112 }] };
const SL = [['swing', 'Ayun', -180, 180, '°'], ['boom', 'Boom', ...CFG.limits.boom, '°'], ['stick', 'Stick', ...CFG.limits.stick, '°'], ['bucket', 'Bucket', ...CFG.limits.bucket, '°'], ['ladder', 'Tangga', 0, 100, '%']];
const SUNV = { utama: 0, samping: 0, depan: 0, kanan: -130, belakang: 82, apar: 82, mesin: 172, gigi: 15, dalam: 40, slang: 0, track: 40, operator: -20, kabin: -95, meja: -110, kursi: -20 };
let move = null, cyc = null;
const ease = t => t * t * (3 - 2 * t);
function setPose(k, now) {
  stopCycle(); dunia.bak.beku = false; const to = POSE[k][1], dim = k === 'dimensi', D = dunia; if (!dim) setDimsOff();
  // garis dimensi diukur dari tanah datar yang utuh; pose lain memakai fisika yang sama dengan mode kemudi
  if (dim && (D.bumi.simpan.size || D.dituang || Math.hypot(...D.mesin.p) > .3)) { D.ulang(true); GB.L.forEach(o => { o.hilang = 0; }); GB.dudukkan(true); } if (dim) D.mesin.letak(0, 0, 0, 0); D.kunci = dim; isiBak(k === 'angkat' || k === 'tuang' ? 1 : 0); simpanLama(true);
  if (now || calm || (dim && D.bak.kotak(D.M)[4] < 1.5)) { Object.assign(pose, to); D.Mp = null; D.bak.vp = null; D.tanam(); applyPose(); move = null; } else { D.bak.beku = true; move = { a: { ...pose }, b: to, t: 0, k }; }          // muatan ikut diam sampai bucket hampir tiba
  press('poses', POSE[k][0]); sync();
}
function setDimsOff() { if (dimG.visible) { dimG.visible = false; press('shows', 'Garis dimensi', false); redraw(3); } }
function stopCycle() { if (cyc !== null) { cyc = null; dunia.pakaiHidrolik = false; for (const k in dunia.v) dunia.v[k] = 0; bangun = 60; press('poses', null); } }
function press(box, name, on = true) { for (const b of $(box).children) { if (box === 'poses') b.setAttribute('aria-pressed', b.textContent === name); else if (b.textContent === name) b.setAttribute('aria-pressed', on); } }
function sync() { for (const [k, , , , u] of SL) { const i = $('s-' + k); i.value = pose[k]; $('o-' + k).textContent = Math.round(pose[k]) + u; } }
const btn = (box, t, f, p) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.id = box + '-' + t.toLowerCase().replace(/\W+/g, '-'); if (p !== undefined) b.setAttribute('aria-pressed', p); b.onclick = () => root && f(b); $(box).append(b); };
for (const k in POSE) btn('poses', POSE[k][0], () => setPose(k), false);
btn('poses', 'Siklus gali', () => { if (cyc !== null) return stopCycle(); setDimsOff(); move = null; dunia.bak.beku = false; pose.ladder = 0; dunia.kunci = false; dunia.pakaiHidrolik = true; cyc = siklus(dunia); press('poses', 'Siklus gali'); redraw(); }, false);
for (const k in VIEWS) btn(['utama', 'samping', 'kanan', 'depan', 'belakang'].includes(k) ? 'views' : 'near', VIEWS[k][0], () => { if (k === 'dalam') { stopCycle(); isiBak(0); } setView(k); });
btn('shows', 'Garis dimensi', () => setDims(!dimG.visible), false);
btn('shows', 'Malam', b => { setNight(!night); b.setAttribute('aria-pressed', night); }, false);
btn('shows', 'Muatan batu', b => { wantLoad = !wantLoad; b.setAttribute('aria-pressed', wantLoad); isiBak(1); redraw(3); }, true);
btn('shows', 'Pekerja 1,80 m', b => { wantWorker = !wantWorker; worker.visible = wantWorker && !inside; b.setAttribute('aria-pressed', wantWorker); R.shadowMap.needsUpdate = true; redraw(3); }, true);
for (const [k, n, a, b, u] of SL) {
  const l = document.createElement('label'); l.innerHTML = `<span>${n}</span><input type="range" id="s-${k}" min="${a}" max="${b}" step=".5" value="0"><output id="o-${k}">0${u}</output>`; $('sliders').append(l);
  l.querySelector('input').oninput = e => { if (!root) return; stopCycle(); setDimsOff(); move = null; dunia.bak.beku = false; pose[k] = +e.target.value; bangun = 60; dunia.kunci = false; press('poses', null); applyPose(); sync(); };
}
{ const l = document.createElement('label'); l.innerHTML = '<span>Matahari</span><input type="range" id="s-sun" min="-180" max="180" step="1" value="0"><output id="o-sun">0°</output>'; $('sun').append(l); $('s-sun').oninput = () => { setSun(+$('s-sun').value); $('o-sun').textContent = $('s-sun').value + '°'; }; setSun(0); }
// ---------------------------------------------------------------- mutu gambar dan panel uji
let mutu = small ? 'low' : 'medium'; try { const m = localStorage.getItem('r9800-mutu'); if (m in CFG.quality) mutu = m; } catch { /* penyimpanan diblokir */ }
const NAMA = { low: 'Rendah', medium: 'Sedang', high: 'Tinggi' };
for (const k in NAMA) btn('mutu', NAMA[k], () => { mutu = k; try { localStorage.setItem('r9800-mutu', k); } catch { /* penyimpanan diblokir */ } terapMutu(k); }, k === mutu);
function terapMutu(k) {
  const D = dunia, lamaB = D.batu; for (let i = 0; i < lamaB.n; i++) if (lamaB.st[i] === 1) lamaB.tidur(i); if (lamaB.utang > 0) D.bumi.tabur(D.gigi[0], D.gigi[2], lamaB.utang, 0, .4);
  D.batu = new Kerikil(CFG, CFG.stones.pool[CFG.quality[k].stones], D.bumi); medan.bangun(scene, k); medan.fokus(root.position.x, root.position.z); GB.pasang(D.batu, k); terapTampilan(); for (const b of $('mutu').children) b.setAttribute('aria-pressed', b.textContent === NAMA[k]); bangun = 5; redraw();
}
function terapTampilan() {             // mode kemudi memakai pilihan mutu; gambar diam selalu halus
  const q = CFG.quality[mutu], kem = kemudi?.on, n = kem ? q.shadow : small ? 2048 : 4096; if (sun.shadow.mapSize.x !== n) { sun.shadow.mapSize.setScalar(n); sun.shadow.map?.dispose(); sun.shadow.map = null; } const s = kem ? q.samples : 4; if (one.samples !== s) { one.samples = s; one.dispose(); } R.shadowMap.needsUpdate = true; isiKabin(); terapSkala();
}
let fps = 0, tU = 0; const infoG = { calls: 0, triangles: 0 };
function panelUji() { const e = $('uji'); e.hidden = !e.hidden; tU = 0; }
function isiUji() {
  if ($('uji').hidden || performance.now() < tU) return; tU = performance.now() + 250; const D = dunia, n = D.neraca(), f = (v, d = 1) => v.toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d }), i = infoG;
  $('u-isi').innerHTML = [['FPS', f(fps, 0)], ['Fisika', f(msFisika, 2) + ' ms per langkah'], ['Batu bergerak / diam', `${D.batu.aktif} / ${D.batu.diam}`], ['Sudut bucket', f(pose.bucket) + '°'], ['Muatan', `${f(D.bak.gembur())} m³, ${f(D.bak.ton())} t`], ['Kedalaman gigi', f(D.dasarGali) + ' m'], ['Kedalaman mesin', f(D.bumi.dasar.asli(D.mesin.p[0], D.mesin.p[2]) - D.mesin.p[1]) + ' m'], ['Kemiringan mesin', f(D.mesin.miring) + '°'],
    ['Tanah terambil bersih', f(-n.tanah, 2) + ' m³'], ['Di bucket / di udara', `${f(n.muat, 2)} / ${f(n.udara, 2)} m³`], ['Diangkut truk', f(n.diangkut, 2) + ' m³'], ['Selisih neraca', f(n.selisih, 5) + ' m³'], ['Tanah aktif', `${D.bumi.hidup} dari 1024 petak, ${D.bumi.simpan.size} tersimpan`], ['Gambar', `${i.calls} panggilan, ${f(i.triangles / 1e6, 2)} juta segitiga`]].map(([a, b]) => `<tr><th scope="row">${a}</th><td>${b}</td></tr>`).join('');
}
$('u-lubang').onclick = () => { stopCycle(); const D = dunia, d = +$('u-dalam').value || 0; D.lubangUji(d); medan.perbarui(1024); medan.jauhUlang(); GB.dudukkan(true); simpanLama(true); kemudi.cp.set(0, 0, 0); medan.langit(4096, sunDir, root.position.x, root.position.z); terangi(1); bangun = 60; if (!kemudi.on) setView('utama', true); redraw(); };
$('u-angkut').onclick = () => { dunia.angkut(); bangun = 10; redraw(); }; $('u-tutup').onclick = panelUji;
btn('shows', 'Panel uji', b => { panelUji(); b.setAttribute('aria-pressed', !$('uji').hidden); }, false);
fetch('./model/dimensi.json').then(r => r.json()).then(rows => {
  for (const r of rows) { const tr = document.createElement('tr'), a = document.createElement('td'), s = document.createElement('small'); a.textContent = r.k.length > 2 ? '' : r.k; s.textContent = r.nama; a.append(s); tr.append(a); for (const v of [r.resmi, r.model]) { const td = document.createElement('td'); td.textContent = v.toLocaleString('id-ID'); tr.append(td); } $('dims').append(tr); }
});

// ---------------------------------------------------------------- putaran gambar: hanya saat ada yang berubah
function resize() { const w = stage.clientWidth, h = stage.clientHeight; R.setSize(w, h, false); const q = R.getDrawingBufferSize(new T.Vector2()); one.setSize(q.x, q.y); sum.setSize(q.x, q.y); cam.aspect = w / h; cam.updateProjectionMatrix(); redraw(3); }
new ResizeObserver(resize).observe(stage);
let last = 0;
function step(dt) {
  if (move) { move.t = Math.min(1, move.t + dt / 1.8); const e = ease(move.t); for (const k in move.b) pose[k] = move.a[k] + (move.b[k] - move.a[k]) * e; applyPose(); sync(); if (move.t > (move.k === 'tuang' ? .35 : .97)) dunia.bak.beku = false; if (move.t === 1) move = null; }
  const D = dunia; if (kemudi.on) kemudi.langkah(dt);
  else { if (move || cyc) bangun = 60; if (bangun > 0 || D.sibuk) { bangun--; fisika(dt, cyc ? () => cyc.next().value : undefined); if (cyc || (D.mesin.diam <= 30 && !D.kunci)) { sync(); redraw(); } if (D.batu.aktif || D.bak.gerak) redraw(); } kemudi.langkah(dt); }
  // kirim yang berubah ke kartu grafis
  const p = root.position; if (medan.perbarui(kemudi.on ? 16 : 48)) { R.shadowMap.needsUpdate = true; if (GB.dudukkan()) redraw(); redraw(); } if (D.batu.ganti) { GB.gambar(sisa, cam.position, aS.set(0, 0, 0)); R.shadowMap.needsUpdate = true; redraw(); } GM.perbarui(.85); medan.fokus(p.x + (kemudi.on || cyc ? Math.cos(kemudi.yaw + rad(pose.swing)) * 9 : 0), p.z - (kemudi.on || cyc ? Math.sin(kemudi.yaw + rad(pose.swing)) * 9 : 0));
  if (kemudi.on || cyc || D.bumi.hidup) { medan.langit(64, sunDir, p.x, p.z); terangi(); } isiUji();
  if (fly) { fly.t = Math.min(1, fly.t + dt / 1.2); const e = ease(fly.t); cam.position.lerpVectors(fly.a, fly.b, e); orbit.target.lerpVectors(fly.c, fly.d, e); redraw(); if (fly.t === 1) fly = null; }
}
canvas.addEventListener('pointerdown', () => { fly = null; });
canvas.addEventListener('wheel', () => { fly = null; }, { passive: true });
// Render progresif: selama diam, tiap bingkai digeser sub-piksel dan matahari digeser sedikit, lalu dirata-rata.
// Hasilnya tepi halus dan bayangan lunak tanpa pola titik.
const HALF = { type: T.HalfFloatType, magFilter: T.LinearFilter, minFilter: T.LinearFilter }, one = new T.WebGLRenderTarget(4, 4, { ...HALF, samples: 4 }), sum = new T.WebGLRenderTarget(4, 4, { ...HALF, depthBuffer: false });
const flat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), VS = 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const blend = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ uniforms: { t: { value: one.texture }, k: { value: 1 } }, vertexShader: VS, fragmentShader: 'varying vec2 u; uniform sampler2D t; uniform float k; void main(){ gl_FragColor = vec4(min(texture2D(t, u).rgb, vec3(14.)), k); }', transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
const show = new T.Mesh(blend.geometry, new T.ShaderMaterial({ uniforms: { t: { value: sum.texture } }, vertexShader: VS, fragmentShader: 'varying vec2 u; uniform sampler2D t; void main(){ vec3 c = texture2D(t, u).rgb; vec2 d = u - .5; c *= 1. - .30 * dot(d, d); gl_FragColor = vec4(c, 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n vec3 g = gl_FragColor.rgb; gl_FragColor.rgb = mix(vec3(dot(g, vec3(.3, .59, .11))), g, .93); }', depthTest: false, depthWrite: false }));
const blendS = new T.Scene().add(blend), showS = new T.Scene().add(show);
const MAX = small ? 10 : 30, halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
let count = 0; const alasS = () => sun.target.position, SP = v();
// kotak bayangan mengikuti mesin, dibulatkan ke piksel petanya supaya tepi bayangan tak merayap; sumbernya makin jauh bila pit makin dalam
let jarakS = 260;
function arahkan() { const t = sun.target.position.set(root.position.x + 2, root.position.y + 4, root.position.z), s = 52 / sun.shadow.mapSize.x, a = t.dot(sunA), b = t.dot(sunB); t.addScaledVector(sunA, Math.round(a / s) * s - a).addScaledVector(sunB, Math.round(b / s) * s - b); sun.target.updateMatrixWorld(); const d = 260 + 1.5 * Math.max(0, medan.dasar.asli(root.position.x, root.position.z) - root.position.y); if (Math.abs(d - jarakS) > 20) { jarakS = d; sun.shadow.camera.far = d + 70; sun.shadow.bias = -.029 / (d + 65); sun.shadow.camera.updateProjectionMatrix(); } }
function sample() {
  torch.position.copy(cam.position); if (root) { bagi.uMesin.value.copy(root.matrixWorld).invert(); bagi.uMesinP.value.copy(root.position); if (!count) arahkan(); GB?.gambar(sisa, cam.position, cam.getWorldDirection(SP)); }
  const w = one.width, h = one.height, i = count;
  cam.near = inside ? .03 : kemudi?.on ? .3 : Math.min(.3, orbit.getDistance() * .06); cam.updateProjectionMatrix();
  if (i) { cam.setViewOffset(w, h, halton(i, 2) - .5, halton(i, 3) - .5, w, h); const r = Math.sqrt(halton(i, 5)) * .0085, a = halton(i, 7) * 6.283; sun.position.copy(sunDir).addScaledVector(sunA, r * Math.cos(a)).addScaledVector(sunB, r * Math.sin(a)).multiplyScalar(jarakS).add(alasS()); if (!small || i % 2) R.shadowMap.needsUpdate = true; }
  else { cam.clearViewOffset(); sun.position.copy(sunDir).multiplyScalar(jarakS).add(alasS()); cam.updateMatrixWorld(); placeTags(); }
  R.setRenderTarget(one); R.render(scene, cam); infoG.calls = R.info.render.calls; infoG.triangles = R.info.render.triangles;
  blend.material.uniforms.k.value = 1 / (i + 1); const c = R.autoClear; R.autoClear = i === 0; R.setRenderTarget(sum); R.render(blendS, flat); R.autoClear = c;
  R.setRenderTarget(null); R.render(showS, flat); cam.clearViewOffset(); count++;
}
function draw(n = 1) { count = 0; for (let i = 0; i < n; i++) sample(); }
// resolusi menyesuaikan diri saat mengemudi supaya gerak tetap lancar
let skala = 1, rataMs = 16, tunggu = 0, bingkai = 0;
function terapSkala() { R.setPixelRatio(Math.min(devicePixelRatio, kemudi?.on ? CFG.quality[mutu].pixelRatio : small ? 1.5 : 2) * skala); resize(); }
function atur(ms) { rataMs += (ms - rataMs) * .06; if (--tunggu > 0) return; const p = R.getPixelRatio(); if (rataMs > 25 && p > .6) { skala *= .82; tunggu = 45; terapSkala(); } else if (rataMs < 13 && skala < 1) { skala = Math.min(1, skala * 1.12); tunggu = 150; terapSkala(); } }
function loop(t = 0) {
  requestAnimationFrame(loop); const ms = t - last, dt = Math.min(.05, ms / 1000 || 0); last = t; bingkai++; if (ms > 0 && ms < 2000) fps += (1000 / ms - fps) * .05; if (root && window.ready && !window.hold) step(dt); if (!kemudi?.on) { orbit.update(); if (bingkai % 12 === 0) cekStik(); }
  if (window.hold) return;
  if (kemudi?.on) { if (CFG.quality[mutu].shadowEvery > 1 && bingkai % CFG.quality[mutu].shadowEvery) R.shadowMap.needsUpdate = false; dirty = 0; if (ms < 3000) atur(Math.min(ms, 120)); if (inside && bingkai % 5 === 0) layarHidup(); draw(); return; }
  if (dirty) { dirty = 0; if (count > 1) R.shadowMap.needsUpdate = true; if (inside && window.ready) { layarHidup(); layarHidup(); } draw(); } else if (root && count < MAX) sample();
}

// ---------------------------------------------------------------- unduh berkas model
(async () => {
  const dl = window.claude?.use ? await window.claude.use('downloads') : { save: async ({ filename, data }) => { const a = document.createElement('a'); a.href = URL.createObjectURL(data); a.download = filename; a.click(); } };
  if (!dl) return;
  $('get').hidden = false;
  $('unduh').onclick = async () => {
    const say = t => { $('kabar').textContent = t; };
    try { say('Menggabungkan berkas model'); const data = new Blob([await gabung(['liebherr-r9800', 'atas', 'kabin'])], { type: 'model/gltf-binary' }); await dl.save({ filename: 'liebherr-r9800.glb', data }); say(`Berkas ${Math.round(data.size / 1e6)} MB dikirim ke peramban.`); } catch (e) { console.warn(e); say('Unduhan dibatalkan atau tidak diizinkan di sini.'); }
  };
})();

// satukan tiga berkas GLB menjadi satu model utuh: isi rumah atas dan kabin digantung ke simpul `upper`
async function gabung(nama) {
  const J = [], B = []; let off = 0;
  for (const n of nama) { const b = await (await fetch(`./model/${n}.glb`)).arrayBuffer(), d = new DataView(b), l = d.getUint32(12, true); J.push(JSON.parse(new TextDecoder().decode(new Uint8Array(b, 20, l)))); const bin = new Uint8Array(b, 28 + l); B.push(bin); }
  const a = J[0], K = ['bufferViews', 'accessors', 'images', 'samplers', 'textures', 'materials', 'meshes', 'nodes']; off = B[0].length;
  for (let i = 1; i < J.length; i++) {
    const q = J[i], o = Object.fromEntries(K.map(k => [k, (a[k] ||= []).length])), tx = t => { if (t) t.index += o.textures; };
    q.bufferViews.forEach(v => { v.byteOffset = (v.byteOffset || 0) + off; }); q.accessors.forEach(v => { v.bufferView += o.bufferViews; }); q.images?.forEach(v => { v.bufferView += o.bufferViews; }); q.textures?.forEach(v => { v.source += o.images; if (v.sampler !== undefined) v.sampler += o.samplers; });
    q.materials.forEach(m => { const p = m.pbrMetallicRoughness || {}; [p.baseColorTexture, p.metallicRoughnessTexture, m.normalTexture, m.occlusionTexture, m.emissiveTexture].forEach(tx); });
    q.meshes.forEach(m => m.primitives.forEach(p => { for (const k in p.attributes) p.attributes[k] += o.accessors; p.indices += o.accessors; p.material += o.materials; })); q.nodes.forEach(n => { if (n.mesh !== undefined) n.mesh += o.meshes; if (n.children) n.children = n.children.map(c => c + o.nodes); });
    const akar = q.scenes[0].nodes.map(c => c + o.nodes); K.forEach(k => a[k].push(...(q[k] || []))); (a.nodes.find(n => n.name === 'upper').children ||= []).push(...akar); off += B[i].length;
  }
  a.buffers = [{ byteLength: off }]; let t = JSON.stringify(a); const e = new TextEncoder().encode(t), pad = (4 - e.length % 4) % 4, H = new ArrayBuffer(20), h = new DataView(H); [0x46546C67, 2, 28 + e.length + pad + off, e.length + pad, 0x4E4F534A].forEach((v, i) => h.setUint32(i * 4, v, true)); const c = new ArrayBuffer(8), k = new DataView(c); k.setUint32(0, off, true); k.setUint32(4, 0x004E4942, true);
  return new Blob([H, e, ' '.repeat(pad), c, ...B]);
}

// untuk pengambilan gambar otomatis
window.R9 = { T, N, CFG, get rantai() { return rantai; }, get dunia() { return dunia; }, get GB() { return GB; }, get GM() { return GM; }, cek: cekStik, atur, medan, gabung, get kemudi() { return kemudi; }, get track() { return track; }, layarHidup, lampu, ukuran: () => [one.width, one.height, skala], step, fisika, terapMutu: k => { mutu = k; terapMutu(k); }, terangi, visM: () => visM, state: () => ({ amount: dunia.muatan(), shown: GM.m.visible, cyc: cyc ? 1 : null, night, inside, tags: tags.filter(t => !t.e.hidden).length }), setSun, isiBak, lens, scene, sun, R, hoses, geo: () => hoseGeo, setPose, setView, setNight, setDims, pose, applyPose, sync, cam, orbit, draw };
start().catch(e => { console.error(e); msg.textContent = 'Model gagal dimuat. Muat ulang halaman untuk mencoba lagi.'; });

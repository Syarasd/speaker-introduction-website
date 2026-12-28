// Mode kemudi: stik PS5 (Gamepad API) atau papan ketik, hidrolik berinersia, track berjalan, bucket yang benar-benar menggali medan.
import * as T from 'three';
import { CFG } from './config.js';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), rad = d => d * Math.PI / 180, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), $ = i => document.getElementById(i);
// batas pose dan kecepatan. Ayun 3,6 rpm dan jalan 2,6 km/jam = angka brosur; silinder diperkirakan dari waktu siklus kelas 800 ton.
const BATAS = CFG.limits, HID = CFG.hydraulics, LAJU = HID.speed, PERCEPAT = HID.accel, JALAN = 2.6 / 3.6, LEBAR = 6.7, KAP = 47.5, MASSA = 86;

// ---------------------------------------------------------------- stik
const TOMBOL = { silang: 0, bulat: 1, kotak: 2, segitiga: 3, l1: 4, r1: 5, l2: 6, r2: 7, create: 8, options: 9, l3: 10, r3: 11, atas: 12, bawah: 13, kiri: 14, kanan: 15, ps: 16, pad: 17 };
export function bacaStik() {
  let g = null; try { for (const q of navigator.getGamepads?.() || []) if (q && q.connected && q.axes.length >= 2 && (!g || /dualsense|054c|wireless controller|ps5/i.test(q.id))) g = q; } catch { return { galat: true }; }
  if (!g) return null;
  const t = i => g.buttons[i]?.value || 0, a = i => g.axes[i] || 0, o = { id: g.id, pad: g, b: {} };
  if (g.mapping === 'standard' || g.axes.length <= 4) { o.lx = a(0); o.ly = a(1); o.rx = a(2); o.ry = a(3); for (const k in TOMBOL) o.b[k] = t(TOMBOL[k]); }
  else {                               // peramban tanpa pemetaan baku: urutan mentah DualSense
    const linux = g.buttons.length <= 13, B = linux ? { silang: 0, bulat: 1, segitiga: 2, kotak: 3, l1: 4, r1: 5, create: 8, options: 9, ps: 10, l3: 11, r3: 12 } : { kotak: 0, silang: 1, bulat: 2, segitiga: 3, l1: 4, r1: 5, create: 8, options: 9, l3: 10, r3: 11, ps: 12, pad: 13 };
    for (const k in B) o.b[k] = t(B[k]); const X = linux ? [0, 1, 3, 4, 2, 5] : [0, 1, 2, 5, 3, 4]; [o.lx, o.ly, o.rx, o.ry] = X.slice(0, 4).map(a); o.b.l2 = a(X[4]) ? (a(X[4]) + 1) / 2 : 0; o.b.r2 = a(X[5]) ? (a(X[5]) + 1) / 2 : 0;
    const hx = a(6), hy = a(7); if (g.axes.length === 8) { o.b.kiri = +(hx < -.5); o.b.kanan = +(hx > .5); o.b.atas = +(hy < -.5); o.b.bawah = +(hy > .5); }
    else { const h = a(9), k = h > 1.1 ? -1 : Math.round((h + 1) * 3.5); o.b.atas = +[7, 0, 1].includes(k); o.b.kanan = +[1, 2, 3].includes(k); o.b.bawah = +[3, 4, 5].includes(k); o.b.kiri = +[5, 6, 7].includes(k); }
  }
  return o;
}
const mati = (v, z = .10) => { const m = Math.abs(v); return m < z ? 0 : Math.sign(v) * Math.pow((m - z) / (1 - z), 1.6); };   // zona mati + respons halus di tengah

// ---------------------------------------------------------------- suara: mesin diesel ganda, pompa hidrolik, ayunan, track, galian, klakson
class Suara {
  constructor() {
    const A = this.a = new (window.AudioContext || window.webkitAudioContext)(), o = this.out = A.createGain(); o.gain.value = 0; const k = A.createDynamicsCompressor(); o.connect(k).connect(A.destination);
    const n = A.createBuffer(1, A.sampleRate * 2, A.sampleRate), d = n.getChannelData(0); let b = 0; for (let i = 0; i < d.length; i++) { b = .97 * b + .03 * (Math.random() * 2 - 1); d[i] = b * 6; }
    const der = (jenis, f, q, g = 0) => { const s = A.createBufferSource(); s.buffer = n; s.loop = true; const F = A.createBiquadFilter(); F.type = jenis; F.frequency.value = f; F.Q.value = q; const G = A.createGain(); G.gain.value = g; s.connect(F).connect(G).connect(o); s.start(0, Math.random()); return { f: F.frequency, g: G.gain }; };
    const osc = (jenis, f, tuju) => { const s = A.createOscillator(); s.type = jenis; s.frequency.value = f; const G = A.createGain(); s.connect(G).connect(tuju); s.start(); return { f: s.frequency, g: G.gain }; };
    const lp = this.lp = A.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420; lp.connect(o);
    this.m = [[.5, .30, 'sawtooth'], [1, .22, 'sawtooth'], [1.013, .20, 'sawtooth'], [2, .10, 'square'], [4.02, .05, 'sawtooth']].map(([r, g, t]) => { const q = osc(t, 45 * r, lp); q.g.value = g; q.r = r; return q; });
    this.napas = der('lowpass', 160, .7, .5); this.turbo = osc('sine', 1900, o); this.turbo.g.value = 0; this.pompa = osc('triangle', 520, o); this.pompa.g.value = 0; this.pompa2 = osc('sine', 1040, o); this.pompa2.g.value = 0;
    this.ayun = osc('triangle', 300, o); this.ayun.g.value = 0; this.track = der('bandpass', 900, 3); this.derit = der('bandpass', 2300, 14); this.gali = der('lowpass', 240, .8); this.kerikil = der('highpass', 1800, .6);
    const h = A.createGain(); h.gain.value = 0; h.connect(o); this.klakson = h.gain; [311, 392, 466].forEach(f => { osc('sawtooth', f, h).g.value = .12; }); this.bip = osc('square', 1250, o); this.bip.g.value = 0; this.t = 0;
  }
  atur(s, dt) {
    const A = this.a.currentTime, set = (p, v, c = .06) => p.setTargetAtTime(v, A, c), f = s.rpm / 60 * 1.0 * 1.6; this.t += dt;
    set(this.out.gain, s.on ? (s.dalam ? .26 : .5) : 0, .15); set(this.lp.frequency, (s.dalam ? 210 : 460) + s.beban * 380); this.m.forEach(q => set(q.f, f * q.r)); set(this.napas.g, .35 + s.beban * .5);
    set(this.turbo.f, 1500 + s.beban * 1500, .5); set(this.turbo.g, .004 + s.beban * .012, .3); const p = s.alir; set(this.pompa.f, 380 + 260 * p, .12); set(this.pompa.g, p * .045); set(this.pompa2.f, 760 + 520 * p, .12); set(this.pompa2.g, p * .016);
    set(this.ayun.f, 120 + 420 * s.ayun, .1); set(this.ayun.g, s.ayun * .035); set(this.track.g, s.jalan * (.25 + .35 * Math.max(0, Math.sin(this.t * 9)))); set(this.derit.g, s.jalan * .35 * Math.max(0, Math.sin(this.t * 3.1) * Math.sin(this.t * 7.7))); set(this.gali.g, s.gali * 1.6, .04); set(this.kerikil.g, s.gali * .10 + s.tumpah * .16, .05);
    set(this.klakson, s.klakson ? .9 : 0, .012); set(this.bip.g, s.jalan > .02 && Math.sin(this.t * 6.28) > 0 ? .012 : 0, .005);
  }
}

// ---------------------------------------------------------------- debu dan asap
class Debu {
  constructor(scene, n) {
    this.n = n; this.p = Array.from({ length: n }, () => ({ u: 9, L: 1, x: V(), v: V(), r: 1, a: 0, w: 0 })); this.i = 0; const g = new T.BufferGeometry(), f = (k, s) => { const a = new T.BufferAttribute(new Float32Array(n * s), s); a.setUsage(T.DynamicDrawUsage); g.setAttribute(k, a); return a.array; };
    this.X = f('position', 3); this.D = f('d', 4);
    this.m = new T.Points(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { h: { value: 900 }, terang: { value: 1 } }, vertexShader: 'attribute vec4 d; varying vec4 vd; uniform float h; void main(){ vd = d; vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_PointSize = min(d.x * h * projectionMatrix[1][1] / max(-p.z, .5), 700.) * step(.001, d.y); }',
      fragmentShader: 'varying vec4 vd; uniform float terang; float a(vec2 p){ return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); } float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(a(i), a(i + vec2(1, 0)), f.x), mix(a(i + vec2(0, 1)), a(i + vec2(1, 1)), f.x), f.y); } void main(){ vec2 q = gl_PointCoord - .5; float r = length(q) * 2.; float k = n(q * 4. + vd.z * 17.) * .6 + n(q * 9. + vd.z * 31.) * .4; float al = vd.y * smoothstep(1., .15, r + (k - .5) * .9); if (al < .004) discard; vec3 c = mix(vec3(.62, .53, .42) * 1.5, vec3(.045), vd.w); gl_FragColor = vec4(c * terang * (.75 + .5 * k - q.y * .4), al); }' }));
    this.m.frustumCulled = false; this.m.renderOrder = 5; scene.add(this.m);
  }
  semprot(x, v, r, a, L = 3, w = 0) { const q = this.p[this.i++ % this.n]; q.u = 0; q.L = L * (.7 + .6 * Math.random()); q.x.copy(x); q.v.copy(v); q.r = r * (.7 + .6 * Math.random()); q.a = a; q.w = w; q.s = Math.random(); }
  langkah(dt) { let hidup = false; this.p.forEach((q, i) => { let a = 0, r = 0; if (q.u < q.L) { q.u += dt; const k = q.u / q.L; q.v.multiplyScalar(1 - dt * .9); q.v.x += dt * .35; q.x.addScaledVector(q.v, dt); a = q.a * Math.min(1, k * 7) * (1 - k) ** 1.4; r = q.r * (1 + 2.6 * k); hidup = true; } this.X.set([q.x.x, q.x.y, q.x.z], i * 3); this.D.set([r, a, q.s || 0, q.w], i * 4); }); const g = this.m.geometry.attributes; g.position.needsUpdate = g.d.needsUpdate = true; return hidup; }
}

// ---------------------------------------------------------------- track: pad mengikuti lintasan pin
export class Track {
  constructor(N, info, padL, padR) { this.t = info.titik; this.P = info.panjang; this.n = this.t.length / 2 - 1; this.k = 41; this.fase = [0, 0]; this.im = [padL, padR]; this.N = N; this.m = new T.Matrix4(); this.R = 1.407 - .168; }
  titik(s) { const u = ((s % this.P + this.P) % this.P) / this.P * this.n, i = Math.min(u | 0, this.n - 1), f = u - i, t = this.t; return [t[i * 2] + (t[i * 2 + 2] - t[i * 2]) * f, t[i * 2 + 1] + (t[i * 2 + 3] - t[i * 2 + 1]) * f]; }
  maju(sisi, d) {                      // bagian bawah track diam di tanah: pin bergeser mundur terhadap rangka saat mesin maju
    this.fase[sisi] -= d; const { m } = this, z = sisi ? 3.35 : -3.35, h = this.P / this.k;
    for (let i = 0; i < this.k; i++) { const s = i * h + this.fase[sisi], a = this.titik(s), b = this.titik(s + h), l = Math.hypot(b[0] - a[0], b[1] - a[1]), c = (b[0] - a[0]) / l, e = (b[1] - a[1]) / l;
      m.set(c, e, 0, (a[0] + b[0]) / 2, e, -c, 0, (a[1] + b[1]) / 2, 0, 0, -1, z, 0, 0, 0, 1); const [im, k] = this.peta[sisi][i]; im.setMatrixAt(k, m); }
    this.im[sisi].forEach(q => { q.instanceMatrix.needsUpdate = true; }); const n = sisi ? 'kanan' : 'kiri'; this.N['roda_' + n].rotation.z = this.N['idler_' + n].rotation.z = this.fase[sisi] / this.R;
  }
}

const PROFIL = [[-.70, 4.47], [-1.30, 3.86], [-2.24, 3.12], [-2.89, 2.48], [-3.37, 1.67], [-3.42, .80], [-3.25, -.02], [-2.62, -.71], [-1.61, -.94]], TITIK = [];
PROFIL.forEach((p, i) => { const q = PROFIL[i + 1]; if (!q) return; const n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / .22); for (let k = 0; k < n; k++) TITIK.push([p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n]); });
const KUNCI = { KeyA: ['swing', 1], KeyD: ['swing', -1], KeyW: ['stick', 1], KeyS: ['stick', -1], ArrowUp: ['boom', -1], ArrowDown: ['boom', 1], ArrowLeft: ['bucket', -1], ArrowRight: ['bucket', 1], KeyQ: ['kiri', 1], KeyZ: ['kiri', -1], KeyE: ['kanan', 1], KeyC: ['kanan', -1], KeyJ: ['lx', -1], KeyL: ['lx', 1], KeyI: ['ly', -1], KeyK: ['ly', 1] };
const KAMERA = [['kejar', 'Belakang'], ['kabin', 'Kabin'], ['bucket', 'Bucket'], ['samping', 'Samping']];

export class Kemudi {
  constructor(c) {
    Object.assign(this, { c, on: false, v: { swing: 0, boom: 0, stick: 0, bucket: 0, kiri: 0, kanan: 0 }, yaw: 0, x: V(), n: V(0, 1, 0), kam: 0, az: 0, el: 0, jauh: 1, tekan: {}, tuts: new Set(), rpm: 700, beban: 0, gali: 0, tahan: 0, goyang: 0, turbo: false, rasa: 0, cp: V(), ct: V(), jejak: [0, 0], antre: [], tumpah: 0, ton: 0, trip: 0, tG: 0 });
    this.debu = new Debu(c.scene, c.kecil ? 120 : 320); this.tip0 = V(); this.bentuk();
    addEventListener('keydown', e => { if (!this.on || e.target.matches?.('input,textarea') || e.ctrlKey || e.metaKey) return; if (e.code in KUNCI || ['Space', 'Tab'].includes(e.code)) e.preventDefault(); if (!e.repeat) { this.tuts.add(e.code); this.aksi({ KeyV: 'segitiga', KeyH: 'bulatT', KeyF: 'silang', KeyG: 'kotak', KeyN: 'pad', KeyR: 'create', ShiftLeft: 'l3', Slash: 'options', F1: 'options', Escape: 'keluar' }[e.code]); } });
    addEventListener('keyup', e => this.tuts.delete(e.code)); addEventListener('blur', () => this.tuts.clear());
  }
  bentuk() {
    $('daftar').innerHTML = [['L kiri ←→', 'Ayun kiri / kanan', 'A D'], ['L atas ↑↓', 'Stick keluar / masuk', 'W S'], ['R atas ↑↓', 'Boom turun / naik', '↑ ↓'], ['R kiri ←→', 'Bucket gulung / buka', '← →'], ['L2 dan R2', 'Track kiri dan kanan maju', 'Q E'], ['+ L1 / R1', 'Tahan: track itu mundur', 'Z C'], ['Tombol arah', 'Putar kamera', 'J L I K'], ['△', 'Ganti kamera', 'V'], ['○', 'Klakson', 'H'], ['✕', 'Lampu kerja', 'F'], ['□', 'Tangga akses naik / turun', 'G'], ['L3', 'Jalan cepat (4x)', 'Shift'], ['R3', 'Luruskan kamera', ''], ['Touchpad', 'Siang / malam', 'N'], ['Create', 'Kembali ke awal, medan pulih', 'R'], ['Options', 'Tampilkan daftar ini', '/']]
      .map(([a, b, k]) => `<tr><th scope="row">${a.replace('L kiri', 'Stik kiri').replace('L atas', 'Stik kiri').replace('R atas', 'Stik kanan').replace('R kiri', 'Stik kanan')}</th><td>${b}</td><td>${k ? `<kbd>${k}</kbd>` : ''}</td></tr>`).join('');
  }
  mulai() {
    const c = this.c; if (this.on) return; this.on = true; document.body.classList.add('kemudi'); c.siapkan(); this.kam = 0; this.az = this.el = 0; this.cp.set(0, 0, 0); this.lepasTekan = true;
    try { this.suara ||= new Suara(); this.suara.a.resume(); } catch { this.suara = null; }
    $('panduan').hidden = false; this.sembunyi = 9; this.tip0.set(0, 0, 0); this.tG = 0; c.canvas.focus?.(); this.papan();
  }
  berhenti() { if (!this.on) return; this.on = false; document.body.classList.remove('kemudi'); for (const k in this.v) this.v[k] = 0; this.suara?.atur({ on: false, rpm: 700, beban: 0, alir: 0, ayun: 0, jalan: 0, gali: 0, tumpah: 0 }, 0); this.c.selesai(); }
  aksi(k) {
    if (!k || !this.on) return; const c = this.c;
    if (k === 'segitiga') { this.kam = (this.kam + 1) % KAMERA.length; this.az = this.el = 0; this.cp.set(0, 0, 0); c.lensa(KAMERA[this.kam][0] === 'kabin'); } if (k === 'silang') c.lampu(); if (k === 'pad') c.malam(); if (k === 'kotak') this.tangga = this.c.pose.ladder > 50 ? 0 : 100;
    if (k === 'l3') this.turbo = !this.turbo; if (k === 'r3') { this.az = this.el = 0; this.jauh = 1; } if (k === 'options') { $('panduan').hidden = !$('panduan').hidden; this.sembunyi = 0; } if (k === 'create') this.ulang(); if (k === 'keluar') this.berhenti();
  }
  ulang() { this.x.set(0, 0, 0); this.yaw = 0; this.n.set(0, 1, 0); for (const k in this.v) this.v[k] = 0; Object.assign(this.c.pose, { swing: 0, boom: 23, stick: 21, bucket: -7, ladder: 0 }); this.c.medan.pulihkan(); this.c.isi(0); this.antre.length = 0; this.cp.set(0, 0, 0); this.trip = 0; this.ton = 0; this.tempatkan(); this.c.applyPose(); }
  getar(k, l) { if (performance.now() < (this.gt || 0)) return; this.gt = performance.now() + 90; const p = this.stik?.pad; try { p?.vibrationActuator?.playEffect?.('dual-rumble', { duration: 130, strongMagnitude: clamp(k, 0, 1), weakMagnitude: clamp(l, 0, 1) })?.catch?.(() => {}); } catch { /* tak didukung */ } }
  masukan() {
    const m = { swing: 0, boom: 0, stick: 0, bucket: 0, kiri: 0, kanan: 0, lx: 0, ly: 0 }, s = this.stik = this.uji || bacaStik(); this.klakson = this.tuts.has('KeyH');
    if (s && !s.galat) { const b = s.b; m.swing = -mati(s.lx); m.stick = -mati(s.ly); m.bucket = mati(s.rx); m.boom = mati(s.ry); m.kiri = mati(b.l2, .05) * (b.l1 > .5 ? -1 : 1); m.kanan = mati(b.r2, .05) * (b.r1 > .5 ? -1 : 1); m.lx = (b.kanan || 0) - (b.kiri || 0); m.ly = (b.bawah || 0) - (b.atas || 0); this.klakson ||= b.bulat > .5;
      for (const k of ['segitiga', 'silang', 'kotak', 'l3', 'r3', 'options', 'create', 'pad']) { const t = b[k] > .5; if (t && !this.tekan[k] && !this.lepasTekan) this.aksi(k); this.tekan[k] = t; } this.lepasTekan = false; }
    for (const k of this.tuts) if (KUNCI[k]) { const [a, d] = KUNCI[k]; m[a] = clamp(m[a] + d, -1, 1); } return m;
  }
  // tinggi, kemiringan, dan jejak badan mesin di atas medan
  dasar(x, z, yaw) { const c = Math.cos(yaw), s = Math.sin(yaw), M = this.c.medan; let a = 0, b = 0, d = 0, xx = 0, zz = 0, n = 0; const P = []; for (const q of [-3.35, 3.35]) for (const w of [-.55, .55]) for (let i = -4; i <= 4; i++) { const u = i * 1.05, t = q + w, h = M.tinggi(x + c * u + s * t, z - s * u + c * t); a += h; b += h * u; d += h * t; xx += u * u; zz += t * t; n++; P.push([u, t, h]); } a /= n; b /= xx; d /= zz; let up = 0, r = 0; for (const [u, t, h] of P) { const e = h - (a + b * u + d * t); up = Math.max(up, e); r += Math.abs(e); } return { a: a + Math.min(up, .5) * .25, b, d, up, r: r / n }; }
  tempatkan(dt = 0) { const g = this.dasar(this.x.x, this.x.z, this.yaw), k = dt ? 1 - Math.exp(-dt * 5) : 1; this.x.y += (g.a - this.x.y) * k; const n = V(-g.b, 1, -g.d).normalize(); this.n.lerp(n, k).normalize(); const r = this.c.root; r.position.copy(this.x); r.quaternion.setFromUnitVectors(V(0, 1, 0), this.n); r.quaternion.premultiply(new T.Quaternion().setFromAxisAngle(V(0, 1, 0), this.yaw)); r.updateMatrixWorld(true); this.c.medan.geser(this.x.x, this.x.z); return g; }
  cetak(sisi) {                        // cetakan pad: tanah memadat, rusuk melintang tersisa
    const M = this.c.medan, r = this.c.root.matrixWorld, p = V(), z0 = sisi ? 3.35 : -3.35, rit = this.c.track.P / 41, f = ((this.c.track.fase[sisi] % rit) + rit) % rit; let q0 = null;
    for (let u = -4.3; u <= 4.3; u += .115) for (let w = -.78; w <= .78; w += .115) { p.set(u, 0, z0 + w).applyMatrix4(r); const q = M.sel(p.x, p.z); if (q < 0) continue; const k = ((u - f) % rit + rit) % rit / rit, rusuk = k < .16 ? .055 : 0, h = p.y - .012 + rusuk; M.H[q] = h; M.L[q] = Math.min(M.L[q], 0) * .5 - .5 + (rusuk ? .35 : 0); M.tandai(q, 1); q0 = q; }
    for (const b of M.batu) if (b.s && b.tekan < 1) { const dx = b.x - this.x.x, dz = b.z - this.x.z; if (dx * dx + dz * dz > 40) continue; const c = Math.cos(this.yaw), s = Math.sin(this.yaw), u = c * dx - s * dz, t = s * dx + c * dz; if (Math.abs(u) < 5 && Math.abs(Math.abs(t) - 3.35) < .95) { b.tekan = 1.1; } } return q0;
  }
  // bucket: tuas dilunakkan, kecepatan piston tetap (sudutnya mengikuti linkage), lebih lambat saat mengangkat beban, bantalan di kedua ujung
  lajuBucket(tuas, isi, alir, dt) {
    this.tuasB = (this.tuasB || 0) + (tuas - (this.tuasB || 0)) * (1 - Math.exp(-HID.bucketJerk * dt)); if (!tuas && Math.abs(this.tuasB) < .01) this.tuasB = 0;
    const p = this.c.pose, [a, b] = BATAS.bucket, s = this.tuasB > 0 ? b - p.bucket : p.bucket - a, u = clamp(s / HID.bucketSoftStop, 0, 1), henti = s <= 1e-3 ? 0 : HID.bucketCreep + (1 - HID.bucketCreep) * u * u * (3 - 2 * u);
    return this.tuasB * Math.min(LAJU.bucket, HID.bucketCylinderSpeed / Math.max(this.c.rantai.laju(p), 1e-4)) * alir * henti * (this.tuasB < 0 ? 1 - HID.bucketLoadSlow * isi : 1);
  }
  langkah(dt) {
    const c = this.c, { pose, medan: M, N } = c; if (!this.on) { if (this.debu.langkah(dt)) c.redraw(); if (this.antre.length || M.sisa > 0) this.tanahJatuh(dt); return; }
    const m = this.masukan(), v = this.v, isi = c.muatan(); if (this.sembunyi > 0 && (this.sembunyi -= dt) <= 0) $('panduan').hidden = true;
    // ---- hidrolik: aliran pompa terbagi, percepatan terbatas, bantalan di ujung langkah, tertahan tanah
    const minta = ['boom', 'stick', 'bucket'].reduce((a, k) => a + Math.abs(m[k]), 0), bagiAlir = Math.min(1, 1.9 / Math.max(minta, 1e-3)), berat = isi * .28, tahan = 1 / (1 + this.tahan * 1.5); let gerak = false;
    const lama = { ...pose };
    for (const k of ['swing', 'boom', 'stick', 'bucket']) {
      let t = m[k] * LAJU[k] * (k === 'swing' ? 1 - .3 * isi : bagiAlir * tahan); if (k === 'boom') t *= t > 0 ? 1 - berat : 1.15;
      if (k === 'bucket') t = this.lajuBucket(m.bucket, isi, bagiAlir * tahan, dt);
      else if (BATAS[k]) { const [a, b] = BATAS[k], s = t > 0 ? b - pose[k] : pose[k] - a; t *= clamp(s / 3.5, 0, 1); }
      const rem = Math.sign(t - v[k]) !== Math.sign(v[k]), A = PERCEPAT[k] * (rem ? 1.5 : 1) * dt; const s0 = v[k]; v[k] += clamp(t - v[k], -A, A); if (Math.abs(v[k]) < 1e-3 && !t) v[k] = 0;
      if (k !== 'swing' && Math.abs(s0) > LAJU[k] * .5 && !t && m[k] === 0) this.goyang = Math.max(this.goyang, .25);
      if (v[k]) { pose[k] += v[k] * dt; if (BATAS[k]) { const p = clamp(pose[k], ...BATAS[k]); if (p !== pose[k]) { v[k] = 0; pose[k] = p; } } else pose[k] = (pose[k] + 540) % 360 - 180; gerak = true; }
    }
    if (this.tangga !== undefined) { const d = this.tangga - pose.ladder; pose.ladder += clamp(d, -dt * 22, dt * 22); gerak = true; if (Math.abs(d) < .5) this.tangga = undefined; }
    // ---- jalan
    const maks = JALAN * (this.turbo ? 4 : 1); for (const k of ['kiri', 'kanan']) { const t = m[k] * maks * (pose.ladder > 3 ? 0 : 1); v[k] += clamp(t - v[k], -dt * maks * 1.4, dt * maks * 1.4); if (Math.abs(v[k]) < 1e-4) v[k] = 0; } if (pose.ladder > 3 && (m.kiri || m.kanan)) this.pesan('Naikkan tangga dulu (□)');
    let jalan = Math.abs(v.kiri) + Math.abs(v.kanan);
    if (jalan) {
      const f = (v.kiri + v.kanan) / 2 * dt, w = (v.kanan - v.kiri) / LEBAR * dt, y1 = this.yaw + w, x1 = this.x.x + Math.cos(this.yaw) * f, z1 = this.x.z - Math.sin(this.yaw) * f, g = this.dasar(x1, z1, y1), g0 = this.dasar(this.x.x, this.x.z, this.yaw), miring = q => Math.hypot(q.b, q.d) + q.up * .30;
      if ((miring(g) > .30 && miring(g) > miring(g0)) || Math.max(Math.abs(x1), Math.abs(z1)) > 50.5) { v.kiri = v.kanan = 0; jalan = 0; this.getar(.6, .2); this.pesan(Math.max(Math.abs(x1), Math.abs(z1)) > 50.5 ? 'Batas area kerja' : 'Terlalu curam untuk track'); }
      else { this.yaw = y1; this.x.x = x1; this.x.z = z1; c.track.maju(0, v.kiri * dt); c.track.maju(1, v.kanan * dt); this.jejak[0] += Math.abs(v.kiri) * dt; this.jejak[1] += Math.abs(v.kanan) * dt; if (this.jejak[0] + this.jejak[1] > .22) { this.jejak = [0, 0]; this.cetak(0); this.cetak(1); } if (Math.random() < jalan * dt * 9) { const s = Math.random() < .5 ? -1 : 1, p = V((Math.random() < .5 ? -1 : 1) * 4.6, .3, s * 3.35).applyMatrix4(c.root.matrixWorld); this.debu.semprot(p, V((Math.random() - .5) * .8, .5, (Math.random() - .5) * .8), 1.3, .16, 4); } }
    }
    this.tempatkan(dt);
    if (gerak || jalan) c.applyPose();
    if (gerak && this.tabrak()) { Object.assign(pose, lama); for (const k of ['swing', 'boom', 'stick', 'bucket']) v[k] = 0; c.applyPose(); this.getar(.9, .5); this.goyang = 1; this.pesan('Bucket hampir mengenai mesin'); }
    this.menggali(dt); this.menuang(dt); this.tanahJatuh(dt); this.asap(dt);
    if (this.debu.langkah(dt)) c.redraw();
    // ---- mesin, tuas, suara, getaran
    const alir = clamp((Math.abs(v.boom) / LAJU.boom + Math.abs(v.stick) / LAJU.stick + Math.abs(v.bucket) / LAJU.bucket) / 1.9, 0, 1), ay = Math.abs(v.swing) / LAJU.swing, jl = jalan / 2 / maks, beban = clamp(alir * .55 + ay * .25 + jl * .5 + this.tahan * .5 + (m.boom > 0 ? isi * .2 : 0), 0, 1), aktif = minta + Math.abs(m.swing) + Math.abs(m.kiri) + Math.abs(m.kanan) > .02;
    this.diam = aktif ? 0 : (this.diam || 0) + dt; this.beban += (beban - this.beban) * Math.min(1, dt * 3); this.rpm += ((this.diam > 4 ? 900 : 1800 - 190 * this.beban) - this.rpm) * Math.min(1, dt * 1.6); this.alir = alir;
    c.tuas(m); this.goyang = Math.max(0, this.goyang - dt * 1.8);
    if (this.gali > .02) this.getar(this.gali, this.gali * .7); else if (jl > .05) this.getar(.10 + .16 * jl, .12 * jl); else if (this.tumpah > .05) this.getar(.1, .35); else if (this.goyang > .2) this.getar(this.goyang * .4, .1);
    this.suara?.atur({ on: !this.bisu, rpm: this.rpm, beban: this.beban, alir, ayun: ay, jalan: jl, gali: this.gali, tumpah: this.tumpah, klakson: this.klakson, dalam: KAMERA[this.kam][0] === 'kabin' }, dt);
    this.kamera(dt, m); this.hud(dt); c.redraw();
  }
  tabrak() { const r = V(), i = new T.Matrix4().copy(this.c.root.matrixWorld).invert().multiply(this.c.N.bucket.matrixWorld), u = new T.Matrix4().copy(this.c.N.upper.matrixWorld).invert().multiply(this.c.N.bucket.matrixWorld); for (const k of [0, 1, 3, 5, 7]) for (const z of [-2.3, 0, 2.3]) { r.set(PROFIL[k][0], PROFIL[k][1], z).applyMatrix4(i); if (r.y < 3.35 && r.y > -.2 && Math.abs(r.x) < 5.6 && Math.abs(r.z) < 4.4) return true; r.set(PROFIL[k][0], PROFIL[k][1], z).applyMatrix4(u); if (r.y > 3.6 && r.y < 9.9 && r.x < 3.3) return true; } return false; }
  menggali(dt, tanpaIsi) {
    const { medan: M, N } = this.c, w = N.bucket.matrixWorld, tip = V(-.7, 4.47, 0).applyMatrix4(w), vt = V().subVectors(tip, this.tip0), ada = this.tip0.lengthSq() > 0; this.tip0.copy(tip); let vol = 0, masuk = 0; const p = V();
    if (ada && vt.length() < 3) {
      const arah = V(.606, .795, 0).transformDirection(w), mulut = V(.905, .425, 0).transformDirection(w), majuT = vt.dot(arah) + vt.dot(mulut) * .7;
      for (let i = 0; i < TITIK.length; i++) for (let z = -2.34; z <= 2.35; z += .234) { p.set(TITIK[i][0], TITIK[i][1], z).applyMatrix4(w); const q = M.potong(p.x, p.y, p.z); vol += q; if (i < 9) masuk += q; }
      if (vol > 0) {
        const isi = this.c.muatan(), ruang = (1 - isi) * KAP / 1.25, ambil = tanpaIsi ? vol : majuT > 0 ? Math.min(vol, ruang) : 0; if (ambil > 0 && !tanpaIsi) this.c.isi(isi + ambil * 1.25 / KAP);
        const sisa = (vol - ambil) * .9; if (sisa > .001) { const n = 4; for (let k = 0; k < n; k++) { p.set(-.2, 4.9 + Math.random() * .5, (Math.random() - .5) * 5).applyMatrix4(w); M.timbun(p.x, p.z, sisa / n, .9); } }
        if (Math.random() < vol * 2.5) { p.set(-.5, 4.6, (Math.random() - .5) * 4.4).applyMatrix4(w); p.y = Math.max(p.y, M.tinggi(p.x, p.z)) + .2; this.debu.semprot(p, V((Math.random() - .5) * 1.4, .9, (Math.random() - .5) * 1.4), 1.6, .20, 3.4); }
        if (Math.random() < vol * .8) { p.set(-.2, 4.9, (Math.random() - .5) * 5.2).applyMatrix4(w); M.batuBaru(p.x + (Math.random() - .5), p.z + (Math.random() - .5), .08 + .35 * Math.random() ** 2); }
      }
    }
    const laju = vol / Math.max(dt, .004); this.tahan += (Math.min(laju / 9, 3) - this.tahan) * Math.min(1, dt * 7); this.gali += (clamp(laju / 7, 0, 1) - this.gali) * Math.min(1, dt * 10); if (this.gali > .3) this.goyang = Math.max(this.goyang, this.gali * .45);
  }
  jatuhkan(d) {                        // sebagian muatan (0..1) jatuh dari mulut bucket: batu, debu, lalu gundukan di medan
    const c = this.c, w = c.N.bucket.matrixWorld, p = V(); if (d <= 0) return;
    for (let k = 0; k < 2; k++) { p.set(-1.5 + Math.random() * .9, 3.6 + Math.random() * .8, (Math.random() - .5) * 4.2).applyMatrix4(w); const h = c.medan.tinggi(p.x, p.z), jatuh = Math.sqrt(Math.max(p.y - h, .05) / 4.9); this.antre.push({ t: jatuh, x: p.x, z: p.z, v: d * KAP * .55 }); if (k && this.on) c.batuJatuh(p, h); if (Math.random() < .5) this.debu.semprot(V(p.x, h + .6, p.z), V((Math.random() - .5) * 3.2, .8, (Math.random() - .5) * 3.2), 2.4, .24, 4.6); }
  }
  menuang(dt) {                        // muatan keluar menurut kemiringan mulut bucket
    const c = this.c, isi = c.muatan(), w = c.N.bucket.matrixWorld, y = V(.905, .425, 0).transformDirection(w).y, batas = clamp((y - .32) / .26, 0, 1); let t = 0;
    if (isi > batas + .004) { const d = Math.min(isi - batas, dt * .75); c.isi(isi - d); t = d / dt; this.jatuhkan(d); this.ton += d * MASSA; }
    this.tumpah += (t - this.tumpah) * Math.min(1, dt * 8);
  }
  tanahJatuh(dt) { const M = this.c.medan; for (let i = this.antre.length - 1; i >= 0; i--) { const a = this.antre[i]; if ((a.t -= dt) <= 0) { M.timbun(a.x, a.z, a.v, .95); if (Math.random() < .12) M.batuBaru(a.x + (Math.random() - .5) * 1.6, a.z + (Math.random() - .5) * 1.6, .10 + .5 * Math.random() ** 2.4); this.antre.splice(i, 1); } } M.longsor(2); if (M.perbarui()) { this.c.bayang(); this.c.redraw(); } }
  asap(dt) { const u = this.c.N.upper.matrixWorld, k = this.beban; this.ta = (this.ta || 0) + dt * (2 + 9 * k); while (this.ta > 1) { this.ta--; for (const x of [-5.25, -7.68]) this.debu.semprot(V(x, 9.62, -.30).applyMatrix4(u), V(-1.1, 1.9 + k, 0).transformDirection(u).multiplyScalar(2.6 + 2 * k), .42, .035 + .10 * k * k, 1.6, .85); } }
  kamera(dt, m) {
    const { cam, orbit, N, root } = this.c, jenis = KAMERA[this.kam][0]; this.az += m.lx * dt * 75; this.el = clamp(this.el + m.ly * dt * 45, -50, 60); const ay = this.yaw + rad(this.c.pose.swing), P = V(), G = V(), g = this.goyang * .02 + this.gali * .015, k = this.cp.lengthSq() ? 1 - Math.exp(-dt * (jenis === 'kabin' ? 14 : 4.5)) : 1, r = () => (Math.random() - .5) * g;
    if (jenis === 'kabin') { P.set(.62, 8.98, -3.42).applyMatrix4(N.upper.matrixWorld); const a = rad(-this.az), e = rad(-this.el - 11); G.set(.62 + Math.cos(e) * Math.cos(a), 8.98 + Math.sin(e), -3.42 + Math.cos(e) * Math.sin(a)).applyMatrix4(N.upper.matrixWorld); P.y += r() * .25; this.cp.copy(P); this.ct.copy(G); }
    else {
      const a = ay + rad(-this.az), arah = (u, y, w) => V(Math.cos(a) * u + Math.sin(a) * w, y, -Math.sin(a) * u + Math.cos(a) * w);
      if (jenis === 'kejar') { P.copy(this.x).add(arah(-17 * this.jauh, 19 + this.el * .32, 15.5)); G.copy(this.x).add(V(Math.cos(ay) * 9.5, 3.4, -Math.sin(ay) * 9.5)); }
      else if (jenis === 'samping') { P.copy(this.x).add(arah(9, 6.8 + this.el * .3, -31 * this.jauh)); G.copy(this.x).add(V(Math.cos(ay) * 6.5, 4.4, -Math.sin(ay) * 6.5)); }
      else { G.set(-1.2, 1.8, 0).applyMatrix4(N.bucket.matrixWorld); P.copy(G).add(arah(5.5, 4.2 + this.el * .15, -11.5)); }
      P.y = Math.max(P.y, this.c.medan.tinggi(P.x, P.z) + 1.6); this.cp.lerp(P, k); this.ct.lerp(G, k); }
    cam.position.set(this.cp.x + r(), this.cp.y + r(), this.cp.z + r()); orbit.target.copy(this.ct); cam.up.set(0, 1, 0); if (jenis === 'kabin') cam.up.set(0, 1, 0).applyQuaternion(root.quaternion); cam.lookAt(this.ct);
  }
  pesan(t) { this.psn = t; this.tp = 2.2; }
  papan() { const s = this.stik, t = s && !s.galat ? (/dualsense|054c|ps5/i.test(s.id) ? 'Stik PS5 tersambung' : 'Stik tersambung') : 'Papan ketik. Stik PS5: tekan satu tombol'; if ($('h-stik').textContent !== t) $('h-stik').textContent = t; }
  hud(dt) {
    this.tp = Math.max(0, (this.tp || 0) - dt); this.tG -= dt; if (this.tG > 0) return; this.tG = .1; const f = (v, d = 0) => v.toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d }), c = this.c, tip = this.tip0, h = tip.y - c.medan.tinggi(tip.x, tip.z);
    $('h-ton').textContent = f(c.muatan() * MASSA); $('h-isi').style.width = c.muatan() * 100 + '%'; $('h-rpm').textContent = f(Math.round(this.rpm / 10) * 10); $('h-laju').textContent = f((Math.abs(this.v.kiri) + Math.abs(this.v.kanan)) * 1.8, 1); $('h-gigi').textContent = f(tip.y - this.x.y, 1); $('h-pindah').textContent = f(this.ton);
    $('h-kam').textContent = KAMERA[this.kam][1]; $('h-psn').textContent = this.tp > 0 ? this.psn : this.turbo ? 'Jalan cepat 4x' : ''; this.papan(); this.dekat = h;
  }
}

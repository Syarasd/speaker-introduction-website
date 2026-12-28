// Mode kemudi: stik PS5 (Gamepad API) atau papan ketik, hidrolik berinersia, track berjalan, bucket yang benar-benar menggali medan.
import * as T from 'three';
import { CFG } from './config.js';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), rad = d => d * Math.PI / 180, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), $ = i => document.getElementById(i);
// Semua batas, kecepatan, dan gaya ada di config.js; fisikanya di dunia.js. Berkas ini hanya masukan, suara, debu, kamera, dan papan angka.
const HID = CFG.hydraulics, LAJU = HID.speed, KM = CFG.machine;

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
const mati = (v = 0, z = .10) => { const m = Math.abs(v); return m < z ? 0 : Math.sign(v) * Math.pow((m - z) / (1 - z), 1.6); };   // zona mati + respons halus di tengah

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
    const h = A.createGain(); h.gain.value = 0; h.connect(o); this.klakson = h.gain;
    // letupan batu beradu: denyut acak pendek, disaring dua nada (kerikil dan bongkah)
    const L = Math.floor(A.sampleRate * 2.7), kb = A.createBuffer(1, L, A.sampleRate), e = kb.getChannelData(0); for (let k = 0; k < 520; k++) { const at = Math.random() * L | 0, p = 30 + Math.random() ** 3 * 900 | 0, g = .15 + .85 * Math.random() ** 4; for (let i = 0; i < p * 4 && at + i < L; i++) e[at + i] += g * Math.exp(-i / p) * (Math.random() * 2 - 1); } const klik = (f, q) => { const s = A.createBufferSource(); s.buffer = kb; s.loop = true; const F = A.createBiquadFilter(); F.type = 'bandpass'; F.frequency.value = f; F.Q.value = q; const G = A.createGain(); G.gain.value = 0; s.connect(F).connect(G).connect(o); s.start(0, Math.random() * 2); return G.gain; }; this.butir = klik(2600, .7); this.bongkah = klik(420, .8); this.gesek = der('bandpass', 760, 1.2); [311, 392, 466].forEach(f => { osc('sawtooth', f, h).g.value = .12; }); this.bip = osc('square', 1250, o); this.bip.g.value = 0; this.t = 0;
  }
  atur(s, dt) {
    const A = this.a.currentTime, set = (p, v, c = .06) => p.setTargetAtTime(v, A, c), f = s.rpm / 60 * 1.0 * 1.6; this.t += dt;
    set(this.out.gain, s.on ? (s.dalam ? .26 : .5) : 0, .15); set(this.lp.frequency, (s.dalam ? 210 : 460) + s.beban * 380); this.m.forEach(q => set(q.f, f * q.r)); set(this.napas.g, .35 + s.beban * .5);
    set(this.turbo.f, 1500 + s.beban * 1500, .5); set(this.turbo.g, .004 + s.beban * .012, .3); const p = s.alir; set(this.pompa.f, 380 + 260 * p, .12); set(this.pompa.g, p * .045); set(this.pompa2.f, 760 + 520 * p, .12); set(this.pompa2.g, p * .016);
    set(this.ayun.f, 120 + 420 * s.ayun, .1); set(this.ayun.g, s.ayun * .035); set(this.track.g, s.jalan * (.25 + .35 * Math.max(0, Math.sin(this.t * 9)))); set(this.derit.g, s.jalan * .35 * Math.max(0, Math.sin(this.t * 3.1) * Math.sin(this.t * 7.7))); set(this.gali.g, s.gali * 1.6, .04); set(this.kerikil.g, s.gali * .05 + s.tumpah * .12, .05); set(this.butir, s.gali * .9 + s.tumpah * 1.3 + s.jatuh * 1.1, .05); set(this.bongkah, s.gali * 1.1 + s.jatuh * 1.5, .05); set(this.gesek.g, s.gesek * .55, .06);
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
  maju(sisi, d) { if (!d) return;       // bagian bawah track diam di tanah: pin bergeser mundur terhadap rangka saat mesin maju
    this.fase[sisi] -= d; const { m } = this, z = sisi ? 3.35 : -3.35, h = this.P / this.k;
    for (let i = 0; i < this.k; i++) { const s = i * h + this.fase[sisi], a = this.titik(s), b = this.titik(s + h), l = Math.hypot(b[0] - a[0], b[1] - a[1]), c = (b[0] - a[0]) / l, e = (b[1] - a[1]) / l;
      m.set(c, e, 0, (a[0] + b[0]) / 2, e, -c, 0, (a[1] + b[1]) / 2, 0, 0, -1, z, 0, 0, 0, 1); const [im, k] = this.peta[sisi][i]; im.setMatrixAt(k, m); }
    this.im[sisi].forEach(q => { q.instanceMatrix.needsUpdate = true; }); const n = sisi ? 'kanan' : 'kiri'; this.N['roda_' + n].rotation.z = this.N['idler_' + n].rotation.z = this.fase[sisi] / this.R;
  }
}

const KUNCI = { KeyA: ['swing', 1], KeyD: ['swing', -1], KeyW: ['stick', 1], KeyS: ['stick', -1], ArrowUp: ['boom', -1], ArrowDown: ['boom', 1], ArrowLeft: ['bucket', -1], ArrowRight: ['bucket', 1], KeyQ: ['kiri', 1], KeyZ: ['kiri', -1], KeyE: ['kanan', 1], KeyC: ['kanan', -1], KeyJ: ['lx', -1], KeyL: ['lx', 1], KeyI: ['ly', -1], KeyK: ['ly', 1] };
const KAMERA = [['kejar', 'Belakang'], ['kabin', 'Kabin'], ['bucket', 'Bucket'], ['samping', 'Samping']];

export class Kemudi {
  constructor(c) {
    Object.assign(this, { c, on: false, yaw: 0, x: V(), n: V(0, 1, 0), kam: 0, az: 0, el: 0, jauh: 1, tekan: {}, tuts: new Set(), rpm: 700, beban: 0, gali: 0, tahan: 0, goyang: 0, turbo: false, cp: V(), ct: V(), tumpah: 0, tp: 0, tG: 0 });
    this.debu = new Debu(c.scene, c.kecil ? 120 : 320); this.bentuk();
    addEventListener('keydown', e => { if (!this.on || e.target.matches?.('input,textarea') || e.ctrlKey || e.metaKey) return; if (e.code in KUNCI || ['Space', 'Tab', 'F3'].includes(e.code)) e.preventDefault(); if (!e.repeat) { this.tuts.add(e.code); this.aksi({ KeyV: 'segitiga', KeyH: 'bulatT', KeyF: 'silang', KeyG: 'kotak', KeyN: 'pad', KeyR: 'create', ShiftLeft: 'l3', Slash: 'options', F1: 'options', Escape: 'keluar', F3: 'uji', Backquote: 'uji' }[e.code]); } });
    addEventListener('keyup', e => this.tuts.delete(e.code)); addEventListener('blur', () => this.tuts.clear());
  }
  bentuk() {
    $('daftar').innerHTML = [['L kiri ←→', 'Ayun kiri / kanan', 'A D'], ['L atas ↑↓', 'Stick keluar / masuk', 'W S'], ['R atas ↑↓', 'Boom turun / naik', '↑ ↓'], ['R kiri ←→', 'Bucket gulung / buka', '← →'], ['L2 dan R2', 'Track kiri dan kanan maju', 'Q E'], ['+ L1 / R1', 'Tahan: track itu mundur', 'Z C'], ['Tombol arah', 'Putar kamera', 'J L I K'], ['△', 'Ganti kamera', 'V'], ['○', 'Klakson', 'H'], ['✕', 'Lampu kerja', 'F'], ['□', 'Tangga akses naik / turun', 'G'], ['L3', 'Jalan cepat (4x)', 'Shift'], ['R3', 'Luruskan kamera', ''], ['Touchpad', 'Siang / malam', 'N'], ['Create', 'Kembali ke awal, medan pulih', 'R'], ['Options', 'Tampilkan daftar ini', '/'], ['', 'Panel uji: FPS, batu, neraca material', 'F3']]
      .map(([a, b, k]) => `<tr><th scope="row">${a.replace('L kiri', 'Stik kiri').replace('L atas', 'Stik kiri').replace('R atas', 'Stik kanan').replace('R kiri', 'Stik kanan')}</th><td>${b}</td><td>${k ? `<kbd>${k}</kbd>` : ''}</td></tr>`).join('');
  }
  mulai() {
    const c = this.c; if (this.on) return; this.on = true; document.body.classList.add('kemudi'); c.siapkan(); this.kam = 0; this.az = this.el = 0; this.cp.set(0, 0, 0); this.lepasTekan = true;
    try { this.suara ||= new Suara(); this.suara.a.resume(); } catch { this.suara = null; }
    $('panduan').hidden = false; this.sembunyi = 9; this.tG = 0; c.canvas.focus?.(); this.papan();
  }
  berhenti() { if (!this.on) return; this.on = false; document.body.classList.remove('kemudi'); this.suara?.atur({ on: false, rpm: 700, beban: 0, alir: 0, ayun: 0, jalan: 0, gali: 0, tumpah: 0, jatuh: 0, gesek: 0 }, 0); this.c.selesai(); }
  aksi(k) {
    if (!k || !this.on) return; const c = this.c;
    if (k === 'segitiga') { this.kam = (this.kam + 1) % KAMERA.length; this.az = this.el = 0; this.cp.set(0, 0, 0); c.lensa(KAMERA[this.kam][0] === 'kabin'); } if (k === 'silang') c.lampu(); if (k === 'pad') c.malam(); if (k === 'kotak') this.tangga = this.c.pose.ladder > 50 ? 0 : 100;
    if (k === 'l3') this.turbo = !this.turbo; if (k === 'r3') { this.az = this.el = 0; this.jauh = 1; } if (k === 'options') { $('panduan').hidden = !$('panduan').hidden; this.sembunyi = 0; } if (k === 'create') this.ulang(); if (k === 'keluar') this.berhenti(); if (k === 'uji') c.panelUji();
  }
  ulang() { const D = this.c.dunia; Object.assign(D.pose, { swing: 0, boom: 23, stick: 21, bucket: 12, ladder: 0 }); this.tangga = undefined; D.ulang(true); this.c.simpanLama(true); this.cp.set(0, 0, 0); this.tempatkan(); this.c.pulih(); }
  getar(k, l) { if (performance.now() < (this.gt || 0)) return; this.gt = performance.now() + 90; const p = this.stik?.pad; try { p?.vibrationActuator?.playEffect?.('dual-rumble', { duration: 130, strongMagnitude: clamp(k, 0, 1), weakMagnitude: clamp(l, 0, 1) })?.catch?.(() => {}); } catch { /* tak didukung */ } }
  masukan() {
    const m = { swing: 0, boom: 0, stick: 0, bucket: 0, kiri: 0, kanan: 0, lx: 0, ly: 0 }, s = this.stik = this.uji || bacaStik(); this.klakson = this.tuts.has('KeyH');
    if (s && !s.galat) { const b = s.b; m.swing = -mati(s.lx); m.stick = -mati(s.ly); m.bucket = mati(s.rx); m.boom = mati(s.ry); m.kiri = mati(b.l2, .05) * (b.l1 > .5 ? -1 : 1); m.kanan = mati(b.r2, .05) * (b.r1 > .5 ? -1 : 1); m.lx = (b.kanan || 0) - (b.kiri || 0); m.ly = (b.bawah || 0) - (b.atas || 0); this.klakson ||= b.bulat > .5;
      for (const k of ['segitiga', 'silang', 'kotak', 'l3', 'r3', 'options', 'create', 'pad']) { const t = b[k] > .5; if (t && !this.tekan[k] && !this.lepasTekan) this.aksi(k); this.tekan[k] = t; } this.lepasTekan = false; }
    for (const k of this.tuts) if (KUNCI[k]) { const [a, d] = KUNCI[k]; m[a] = clamp(m[a] + d, -1, 1); } return m;
  }
  // letak badan yang digambar, sudah dihaluskan di antara dua langkah fisika
  tempatkan() { const r = this.c.root; this.x.copy(r.position); const f = V(1, 0, 0).applyQuaternion(r.quaternion); this.yaw = Math.atan2(-f.z, f.x); this.n.set(0, 1, 0).applyQuaternion(r.quaternion); }
  langkah(dt) {
    const c = this.c, D = c.dunia, { pose } = c; if (!this.on) { this.debuTanah(dt, D); if (this.debu.langkah(dt)) c.redraw(); return; }
    const m = this.masukan(), v = D.v, isi = Math.min(1, D.muatan()); if (this.sembunyi > 0 && (this.sembunyi -= dt) <= 0) $('panduan').hidden = true; D.turbo = this.turbo;
    if (this.tangga !== undefined) { const d = this.tangga - pose.ladder; pose.ladder += clamp(d, -dt * 22, dt * 22); if (Math.abs(d) < .5) this.tangga = undefined; } if (pose.ladder > 3 && (m.kiri || m.kanan)) this.pesan('Naikkan tangga dulu (□)');
    c.fisika(dt, m); this.gali = D.gali; this.tumpah = D.tumpah; this.goyang = D.goyang; this.tempatkan();
    if (D.pesan === 'badan') { this.getar(.9, .5); this.pesan('Bucket hampir mengenai mesin'); } D.pesan = null; if (D.mesin.miring > 24 && this.tp <= 0) this.pesan(D.mesin.miring > 60 ? 'Mesin terguling. Tekan Create atau R untuk kembali ke awal' : 'Awas, mesin sangat miring');
    this.debuTanah(dt, D); this.asap(dt); if (this.debu.langkah(dt)) c.redraw();
    // ---- mesin, tuas, suara, getaran
    const minta = Math.abs(m.boom) + Math.abs(m.stick) + Math.abs(m.bucket), alir = D.alir || 0, ay = Math.abs(v.swing) / LAJU.swing, maks = KM.speed * (this.turbo ? KM.fast : 1), jl = (Math.abs(v.kiri) + Math.abs(v.kanan)) / 2 / maks, tahan = Math.min(1, D.macet || 0), beban = clamp(alir * .55 + ay * .25 + jl * (.4 + .5 * Math.min(1, D.mesin.miring / 15)) + tahan * .6 + (m.boom > 0 ? isi * .2 : 0), 0, 1), aktif = minta + Math.abs(m.swing) + Math.abs(m.kiri) + Math.abs(m.kanan) > .02;
    this.diam = aktif ? 0 : (this.diam || 0) + dt; this.beban += (beban - this.beban) * Math.min(1, dt * 3); this.rpm += ((this.diam > 4 ? 900 : 1800 - 190 * this.beban - 60 * tahan) - this.rpm) * Math.min(1, dt * 1.6); this.alir = alir; c.tuas(m);
    const kena = clamp(D.batu.kena / 14, 0, 1); this.jatuh = (this.jatuh || 0) + (kena - (this.jatuh || 0)) * Math.min(1, dt * (kena > (this.jatuh || 0) ? 14 : 4)); const gesek = clamp(D.bak.vol.dorong * 60 / 5, 0, 1);
    if (tahan > .85) this.getar(.35, .15); else if (this.gali > .02) this.getar(this.gali, this.gali * .7); else if (jl > .05) this.getar(.10 + .16 * jl, .12 * jl); else if (this.tumpah > .05) this.getar(.1, .35); else if (this.goyang > .2) this.getar(this.goyang * .4, .1);
    this.suara?.atur({ on: !this.bisu, rpm: this.rpm, beban: this.beban, alir, ayun: ay, jalan: jl, gali: this.gali, tumpah: this.tumpah, jatuh: this.jatuh, gesek, klakson: this.klakson, dalam: KAMERA[this.kam][0] === 'kabin' }, dt);
    this.kamera(dt, m); this.hud(dt); c.redraw();
  }
  // debu halus menurut kuatnya benturan dan keringnya tanah: galian, batu jatuh, track. Tanah lembap dari dalam nyaris tak berdebu
  debuTanah(dt, D) {
    const r = Math.random, B = D.bumi, kering = q => .16 + .84 * (1 - B.F[q] / 255) * (B.L[q] < 90 ? 1 : .45), p = V(); let n;
    const gerus = clamp((D.bak.vol.gali + D.bak.vol.dorong) * 60 / 9, 0, 1); if (gerus > .05 && r() < gerus * dt * 9) { const g = D.gigi, q = B.sel(g[0], g[2]), k = kering(q); p.set(g[0] + (r() - .5) * 4, Math.max(g[1], B.H[q]) + .25, g[2] + (r() - .5) * 4); this.debu.semprot(p, V((r() - .5) * 1.2, .5 + .5 * gerus, (r() - .5) * 1.2), 1.3, (.17 * k * gerus + .02) * CFG.dust, 3.2); }
    const J = D.batu.dampak; if (D.batu.kena && J[3] > 0) { n = clamp(D.batu.kena / 16, 0, 1) * clamp(J[3] / 9, .1, 1); if (r() < n * dt * 26) { const k = kering(B.sel(J[0], J[2])); p.set(J[0], J[1] + .4, J[2]); this.debu.semprot(p, V((r() - .5) * 2.6 * n, .5 + .7 * n, (r() - .5) * 2.6 * n), 1.7 + n, (.05 + .16 * n) * (.45 + .55 * k) * CFG.dust, 4.4); } J[3] = 0; }
    const jl = Math.abs(D.laju || 0) + 2 * Math.abs(D.mesin.w[1]); if (this.on && jl > .08 && r() < Math.min(jl, 3) * dt * 4) { const s = r() < .5 ? -1 : 1; p.set((r() < .5 ? -1 : 1) * 4.6, .3, s * 3.35).applyMatrix4(this.c.root.matrixWorld); this.debu.semprot(p, V((r() - .5) * .8, .4, (r() - .5) * .8), 1.3, .17 * CFG.dust * kering(B.sel(p.x, p.z)) * Math.min(1, .4 + jl), 4); }
  }
  asap(dt) { const u = this.c.N.upper.matrixWorld, k = this.beban; this.ta = (this.ta || 0) + dt * (2 + 9 * k); while (this.ta > 1) { this.ta--; for (const x of [-5.25, -7.68]) this.debu.semprot(V(x, 9.62, -.30).applyMatrix4(u), V(-1.1, 1.9 + k, 0).transformDirection(u).multiplyScalar(2.6 + 2 * k), .42, .035 + .10 * k * k, 1.6, .85); } }
  kamera(dt, m) {
    const { cam, orbit, N, root } = this.c, jenis = KAMERA[this.kam][0]; this.az += m.lx * dt * 75; this.el = clamp(this.el + m.ly * dt * 45, -50, 60); const ay = this.yaw + rad(this.c.pose.swing), P = V(), G = V(), g = this.goyang * .02 + this.gali * .015, k = this.cp.lengthSq() ? 1 - Math.exp(-dt * (jenis === 'kabin' ? 14 : 4.5)) : 1, r = () => (Math.random() - .5) * g;
    if (jenis === 'kabin') { P.set(.62, 8.98, -3.42).applyMatrix4(N.upper.matrixWorld); const a = rad(-this.az), e = rad(-this.el - 11); G.set(.62 + Math.cos(e) * Math.cos(a), 8.98 + Math.sin(e), -3.42 + Math.cos(e) * Math.sin(a)).applyMatrix4(N.upper.matrixWorld); P.y += r() * .25; this.cp.copy(P); this.ct.copy(G); }
    else {
      const a = ay + rad(-this.az), arah = (u, y, w) => V(Math.cos(a) * u + Math.sin(a) * w, y, -Math.sin(a) * u + Math.cos(a) * w);
      if (jenis === 'kejar') { P.copy(this.x).add(arah(-17 * this.jauh, 19 + this.el * .32, 15.5)); G.copy(this.x).add(V(Math.cos(ay) * 9.5, 3.4, -Math.sin(ay) * 9.5)); }
      else if (jenis === 'samping') { P.copy(this.x).add(arah(9, 6.8 + this.el * .3, -31 * this.jauh)); G.copy(this.x).add(V(Math.cos(ay) * 6.5, 4.4, -Math.sin(ay) * 6.5)); }
      else { G.set(-1.2, 1.8, 0).applyMatrix4(N.bucket.matrixWorld); P.copy(G).add(arah(5.5, 4.2 + this.el * .15, -11.5)); }
      const M = this.c.medan, d = V().subVectors(P, G), L = d.length(); let t = 1; for (let i = 3; i <= 16; i++) { const u = i / 16; if (M.tinggi(G.x + d.x * u, G.z + d.z * u) + .9 > G.y + d.y * u) { t = Math.max((i - 1) / 16, Math.min(1, 9 / L)); break; } } P.copy(G).addScaledVector(d, t); P.y = Math.max(P.y, M.tinggi(P.x, P.z) + 1.6); this.cp.lerp(P, k); this.ct.lerp(G, k); }
    cam.position.set(this.cp.x + r(), this.cp.y + r(), this.cp.z + r()); orbit.target.copy(this.ct); cam.up.set(0, 1, 0); if (jenis === 'kabin') cam.up.set(0, 1, 0).applyQuaternion(root.quaternion); cam.lookAt(this.ct);
  }
  pesan(t) { this.psn = t; this.tp = 2.2; }
  papan() { const s = this.stik, t = s && !s.galat ? (/dualsense|054c|ps5/i.test(s.id) ? 'Stik PS5 tersambung' : 'Stik tersambung') : 'Papan ketik. Stik PS5: tekan satu tombol'; if ($('h-stik').textContent !== t) $('h-stik').textContent = t; }
  hud(dt) {
    this.tp = Math.max(0, (this.tp || 0) - dt); this.tG -= dt; if (this.tG > 0) return; this.tG = .1; const f = (v, d = 0) => v.toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d }), D = this.c.dunia, x = Math.min(1, D.muatan());
    $('h-ton').textContent = f(D.bak.ton()); $('h-isi').style.width = x * 100 + '%'; $('h-rpm').textContent = f(Math.round(this.rpm / 10) * 10); $('h-laju').textContent = f(Math.abs(D.laju || 0) * 3.6, 1); $('h-gigi').textContent = f(Math.abs(D.dasarGali), 1); const nm = D.dasarGali > .05 ? 'Kedalaman gigi' : 'Tinggi gigi'; if ($('h-gigi-n').textContent !== nm) $('h-gigi-n').textContent = nm; $('h-pindah').textContent = f(D.dipindah);
    $('h-kam').textContent = KAMERA[this.kam][1]; $('h-psn').textContent = this.tp > 0 ? this.psn : D.macet > .92 && this.gali < .1 ? 'Hidrolik tertahan tanah: gulung bucket atau angkat boom' : this.turbo ? 'Jalan cepat 4x' : ''; this.papan();
  }
}

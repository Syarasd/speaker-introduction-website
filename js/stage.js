// Renderer, compositor, environments and camera rig.
import * as THREE from 'three';
import { PHOTO, TABLE_Y } from './photo.js';
import { ROOM } from './room.js';

const DEG = Math.PI / 180;
export const srgb = (hex) => { const n = parseInt(hex.slice(1), 16); return new THREE.Vector3((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };
export const lin = (hex) => { const c = srgb(hex); const f = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return new THREE.Vector3(f(c.x), f(c.y), f(c.z)); };

/* ---------- environments: painted by direction, blended per material ---------- */

const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
// A soft-edged rectangle of light. az is measured from the front (+Z) toward +X, in degrees.
const box = (az, el, a0, e0, wa, we, s) => {
  let d = az - a0; d = ((d + 540) % 360) - 180;
  return (1 - smooth(wa - s, wa + s, Math.abs(d))) * (1 - smooth(we - s, we + s, Math.abs(el - e0)));
};
const add = (o, c, k) => { o[0] += c[0] * k; o[1] += c[1] * k; o[2] += c[2] * k; };
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// Studio light for a colour world: the world's colour all around, two soft boxes, a dark horizon line.
const studio = (c, { key = 7, fill = 1.6, top = 2.2, floor = 0.75, kaz = -72, warm = [1, 0.96, 0.9] } = {}) => (az, el) => {
  const o = mixc([c[0] * floor, c[1] * floor, c[2] * floor], [c[0] * 0.9, c[1] * 0.9, c[2] * 0.9], smooth(-12, 18, el));
  add(o, warm, key * box(az, el, kaz, 26, 26, 30, 7));
  add(o, warm, fill * box(az, el, 96, 18, 13, 44, 6));
  add(o, warm, top * smooth(62, 84, el));
  const h = 1 - 0.62 * Math.exp(-(((el + 3) / 7) ** 2)); o[0] *= h; o[1] *= h; o[2] *= h;
  return o;
};

export const ENVS = {
  // The room in the photo. Not painted by hand: solved from what the metal in the photo reflects.
  day: (() => {
    const b = Uint8Array.from(atob(ROOM), (c) => c.charCodeAt(0)), W = 48, H = 24;
    const at = (i, j, c) => { const v = b[(Math.min(H - 1, Math.max(0, j)) * W + ((i % W) + W) % W) * 3 + c] / 255; return v * v * 3.2; };
    return (az, el) => {
      const x = (az / 360 + 0.5) * W - 0.5, y = (el / 180 + 0.5) * H - 0.5, i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j;
      return [0, 1, 2].map((c) => (at(i, j, c) * (1 - u) + at(i + 1, j, c) * u) * (1 - v) + (at(i, j + 1, c) * (1 - u) + at(i + 1, j + 1, c) * u) * v);
    };
  })(),
  // Inside the cabinet: black, a coal of amber above, a sliver of light on each side.
  inside: (az, el) => {
    const o = [0.010, 0.0085, 0.0075];
    add(o, [1, 0.56, 0.22], 1.9 * smooth(38, 86, el));
    add(o, [1, 0.80, 0.58], 5.0 * box(az, el, -78, 14, 8, 46, 5));
    add(o, [1, 0.62, 0.34], 3.0 * box(az, el, 104, 8, 6, 40, 5));
    add(o, [0.62, 0.74, 1], 0.8 * box(az, el, 180, 10, 16, 30, 10));
    add(o, [1, 0.50, 0.18], 0.16 * smooth(-20, -80, el));
    return o;
  },
  char: studio([0.050, 0.047, 0.041], { key: 4.6, fill: 1.5, top: 1.5, floor: 0.6, kaz: -80 }),
  olive: studio([0.115, 0.150, 0.045], { key: 4.4, fill: 1.5, top: 1.7, floor: 0.9 }),
  nickel: studio([0.42, 0.35, 0.26], { key: 4.6, fill: 1.6, top: 2.4, floor: 1 }),
  glass: (az, el) => {
    const o = [0.012, 0.010, 0.009];
    add(o, [1, 0.93, 0.84], 2.6 * box(az, el, -150, 58, 30, 9, 4) * (1 - 0.9 * box(az, el, -150, 58, 1.6, 20, 1)));
    add(o, [1, 0.62, 0.30], 0.30 * smooth(70, 88, el));
    add(o, [1, 0.72, 0.42], 0.55 * box(az, el, 70, 10, 24, 14, 10));
    return o;
  },
  cognac: studio([0.35, 0.095, 0.018], { key: 4.8, fill: 1.8, top: 1.8, floor: 0.7, warm: [1, 0.92, 0.82] }),
  // Blue hour: the window has gone blue, a lamp is on to the right.
  dusk: (az, el) => {
    let o = mixc([0.020, 0.021, 0.027], [0.030, 0.027, 0.028], smooth(-5, 40, el));
    o = mixc([0.040, 0.034, 0.032], o, smooth(-9, -2, el));
    add(o, [0.30, 0.52, 1.0], 1.15 * box(az, el, -90, 22, 30, 27, 6) * (1 - 0.8 * box(az, el, -98, 20, 2.6, 60, 1.4)));
    add(o, [1, 0.52, 0.20], 3.1 * box(az, el, 128, 22, 17, 16, 9));
    add(o, [1, 0.50, 0.20], 0.22 * box(az, el, 120, -30, 50, 34, 24));
    return o;
  },
};

function paintEnv(pm, fn) {
  const W = 256, H = 128, d = new Float32Array(W * H * 4);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const phi = ((i + 0.5) / W - 0.5) * 2 * Math.PI, lat = ((j + 0.5) / H - 0.5) * Math.PI;
    const x = Math.cos(phi) * Math.cos(lat), z = Math.sin(phi) * Math.cos(lat);
    const c = fn(Math.atan2(x, z) / DEG, lat / DEG), k = (j * W + i) * 4;
    d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2]; d[k + 3] = 1;
  }
  const t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat, THREE.FloatType);
  t.mapping = THREE.EquirectangularReflectionMapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.wrapS = THREE.RepeatWrapping; t.needsUpdate = true;
  const rt = pm.fromEquirectangular(t); t.dispose(); return rt.texture;
}

// Every physical material reads two environments and mixes them, so worlds can cross-fade.
export const G = {
  envMapB: { value: null }, envMix: { value: 0 },
  uTime: { value: 0 }, uLow: { value: 0 }, uMid: { value: 0 }, uHigh: { value: 0 }, uSunSpec: { value: 1 }, uCube: { value: 0 },
};
// Grazing light on brushed metal divides zero by zero in the stock shader, which leaves black specks along the edges.
THREE.ShaderChunk.lights_physical_pars_fragment = THREE.ShaderChunk.lights_physical_pars_fragment.replace(/float v = 0\.5 \/ \( gv \+ gl \);/, 'float v = 0.5 / max( gv + gl, 1e-5 );');
THREE.ShaderChunk.envmap_physical_pars_fragment = /* glsl */`
#ifdef USE_ENVMAP
  #ifndef ENV_K
    #define ENV_K 1.
  #endif
  uniform sampler2D envMapB; uniform float envMix;
  vec3 env2(vec3 d, float r){
    vec3 a = textureCubeUV(envMap, d, r).rgb;
    if (envMix > .002) a = mix(a, textureCubeUV(envMapB, d, r).rgb, envMix);
    return a * envMapIntensity * ENV_K;
  }
  #ifndef ENV_HOOK
    #define ENV_HOOK(c, d, r) c
  #endif
  vec3 getIBLIrradiance(const in vec3 normal){ return PI * env2(inverseTransformDirection(normal, viewMatrix), 1.); }
  vec3 getIBLRadiance(const in vec3 viewDir, const in vec3 normal, const in float roughness){
    vec3 r = reflect(-viewDir, normal);
    r = inverseTransformDirection(normalize(mix(r, normal, pow4(roughness))), viewMatrix);
    return ENV_HOOK(env2(r, roughness), r, roughness);
  }
  #ifdef USE_ANISOTROPY
    // Brushed metal: five reflections fanned across the grooves, instead of one bent normal.
    vec3 getIBLAnisotropyRadiance(const in vec3 viewDir, const in vec3 normal, const in float roughness, const in vec3 bitangent, const in float anisotropy){
      vec3 T = normalize(cross(normal, bitangent)), c = vec3(0.);
      float w = 0., s = anisotropy * .30;
      for (int i = -2; i <= 2; i++){
        float k = float(i), g = exp(-k * k * .28);
        c += getIBLRadiance(viewDir, normalize(normal + T * k * s), roughness) * g; w += g;
      }
      return c / w;
    }
  #endif
#endif`;

/* ---------- compositor ---------- */

const quadVert = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const pass = (frag, uniforms, extra = {}) => new THREE.ShaderMaterial({ vertexShader: quadVert, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, ...extra });

const COMPOSITE = /* glsl */`
varying vec2 vUv;
uniform sampler2D tScene, tBloom, tEcho;
uniform vec2 uRes, uWc;
uniform vec3 uA1, uA2, uB1, uB2, uCam, uSunA, uSunB, uC, uShadeC;
uniform vec4 uAp, uBp, uShade;            // x: opacity, y: floor, z: light pool, w: rings
uniform float uWipe, uWarp, uTime, uExposure, uEcho, uPd, uBloomK, uGround, uBody, uFlood;
uniform mat4 uInv;
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec3 enc(vec3 c){ return mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
vec3 dec(vec3 c){ return mix(c / 12.92, pow((max(c, 0.) + .055) / 1.055, vec3(2.4)), step(.04045, c)); }
vec3 tone(vec3 c){
  c *= uExposure; float p = max(c.r, max(c.g, c.b)); if (p < .70) return c;
  float d = .30, n = 1. - d * d / (p + d - .70); c *= n / p;
  return mix(c, vec3(n), 1. - 1. / (.12 * (p - n) + 1.));
}
// Light so strong that it fills the frame, as when you push through the cloth.
vec3 flood(vec2 px){ float r = length(px - .5 * uRes) / length(uRes); return vec3(1., .52, .17) * uFlood * uFlood * (7.5 * exp(-r * r * 9.) * uFlood + 1.5); }
float echo(float r){ return texture2D(tEcho, vec2(clamp(r, 0., 1.), .5)).r; }
// One colour world: a seamless sweep, the speaker's shadow on it, and rings of sound crossing the floor.
vec4 world(vec3 rd, vec3 c1, vec3 c2, vec4 p, vec3 sun){
  float up = smoothstep(-.55, .42, rd.y);
  vec3 c = mix(c2, c1, up);
  float a = p.x;
  if (p.y > .001 && rd.y < -.0005) {
    float t = (${TABLE_Y.toFixed(3)} - uCam.y) / rd.y; vec3 q = uCam + rd * t; float r = length(q.xz - uC.xz);
    float near = exp(-r * r * .045);
    vec3 f = mix(c, c2 * 1.04, .5 * near) * (1. + p.z * exp(-r * r * .10));
    vec3 o = uC - q; float b = dot(o, sun), bb = max(b, 0.), dd = length(o - sun * b);
    float sh = (1. - smoothstep(1. - .055 * bb - .02, 1. + .055 * bb + .02, dd)) * smoothstep(-.35, .25, b);
    float nl = o.y / max(length(o), 1e-3), ao = nl / max(dot(o, o), 1.);
    float foot = exp(-pow(max(r - .46, 0.) * 7., 1.2)) * .75;
    f *= mix(1., .46, sh * uBody) * (1. - .55 * ao * uBody) * (1. - foot * uBody);
    // A swell running through the floor: its slope catches the light on one side and loses it on the other.
    float e0 = echo((r - .5) * .115), e1 = echo((r - .36) * .115), way = dot(normalize(q.xz - uC.xz + 1e-4), normalize(sun.xz + 1e-4));
    float fade = smoothstep(.6, 1.5, r) * exp(-r * .13), sl = clamp((e1 - e0) * 1.5, -.7, .7);
    f *= 1. + p.w * uEcho * fade * (sl * (.18 * sign(sl) + .62 * way) + e0 * .09);
    c = mix(c, f, p.y * smoothstep(0., .05, -rd.y));
  }
  // On the photo's own table only the contact shadow is ours.
  if (uGround > .001 && a < .999 && rd.y < -.0005) {
    float t = (${TABLE_Y.toFixed(3)} - uCam.y) / rd.y; float r = length((uCam + rd * t).xz - uC.xz);
    float k = uGround * (.80 * exp(-pow(max(r - .485, 0.) * 13., 1.1)) + .16 * exp(-max(r - .5, 0.) * 3.2));
    c = mix(vec3(.105, .070, .042), c, a); a = max(a, k * (1. - a) + a);
  }
  return vec4(c, a);
}
void main(){
  vec2 px = vUv * uRes; vec2 dc = px - uWc; float dist = length(dc), diag = length(uRes);
  float R = uWipe * diag * 1.12, band = diag * .055;
  float front = exp(-pow((dist - R) / band, 2.)) * step(.0005, uWipe) * step(uWipe, .9995);
  vec2 off = dc / max(dist, 1.) * front * uWarp * diag / uRes;
  vec2 uv = vUv - off * .020;
  vec4 s = texture2D(tScene, uv); vec3 bl = texture2D(tBloom, uv).rgb * uBloomK;
  vec4 h = uInv * vec4(uv * 2. - 1., 1., 1.); vec3 rd = normalize(h.xyz / h.w - uCam);
  float m = 1. - smoothstep(R - 1.5 * uPd, R + 1.5 * uPd, dist);
  vec4 w;
  if (m <= 0.) w = world(rd, uA1, uA2, uAp, uSunA);
  else if (m >= 1.) w = world(rd, uB1, uB2, uBp, uSunB);
  else w = mix(world(rd, uA1, uA2, uAp, uSunA), world(rd, uB1, uB2, uBp, uSunB), m);
  w.rgb *= 1. + front * .22;
  float g = (hash(px + fract(uTime) * 61.) - .5) * .011;
  float ia = 1. - s.a;
  if (w.a > .999) { gl_FragColor = vec4(max(mix(enc(tone(s.rgb + bl + dec(w.rgb) * ia + flood(px))), uShadeC, uShade.x * smoothstep(uShade.y, uShade.z, uShade.w > .5 ? vUv.y : vUv.x)) + g, 0.), 1.); return; }
  // Over the photo the canvas is transparent: solid things carry alpha, light is simply added.
  vec3 fg = s.a > .004 ? (enc(tone(s.rgb / s.a + bl)) + g) * s.a : vec3(0.);
  vec3 lit = 1. - exp(-enc(bl + (s.a > .004 ? vec3(0.) : s.rgb)) * .85);
  gl_FragColor = vec4(max(fg + ia * (w.rgb * w.a + lit * (1. - .5 * w.a) + front * .10 * vec3(1., .86, .66)), 0.), s.a + ia * w.a);
}`;

export class Stage {
  constructor(canvas) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, powerPreference: 'high-performance' });
    r.setClearColor(0, 0); r.autoClear = true; r.info.autoReset = true;
    r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.shadowMap.autoUpdate = false;
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(); this.camera.matrixAutoUpdate = false;
    this.w = this.h = 1; this.pr = 1; this.quality = 1;

    const pm = new THREE.PMREMGenerator(r); this.env = {};
    for (const k in ENVS) this.env[k] = paintEnv(pm, ENVS[k]);
    pm.dispose();
    this.scene.environment = this.env.day; G.envMapB.value = this.env.day;

    this.sun = new THREE.DirectionalLight(0xffffff, 0); this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1536, 1536); this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.012; this.sun.shadow.radius = 3.2;
    Object.assign(this.sun.shadow.camera, { left: -1.7, right: 1.7, top: 1.9, bottom: -1.5, near: 1, far: 12 });
    this.sun.target.position.set(0, 0.15, 0); this.scene.add(this.sun, this.sun.target);

    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false;
    this.flat = new THREE.Scene(); this.flat.add(this.quad); this.ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.echo = new THREE.DataTexture(new Float32Array(256 * 4), 256, 1, THREE.RGBAFormat, THREE.FloatType);
    this.echo.magFilter = this.echo.minFilter = THREE.LinearFilter; this.echo.needsUpdate = true;

    const opt = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, depthBuffer: true });
    this.mips = Array.from({ length: 5 }, () => new THREE.WebGLRenderTarget(4, 4, opt));
    this.ups = Array.from({ length: 4 }, () => new THREE.WebGLRenderTarget(4, 4, opt));
    this.down = pass(`varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float first;
      vec3 S(vec2 o){ vec3 c = texture2D(t, vUv + o * px).rgb; return first > .5 ? min(c, vec3(12.)) : c; }
      void main(){ vec3 c = S(vec2(0.)) * .25;
        c += (S(vec2(-1.,-1.)) + S(vec2(1.,-1.)) + S(vec2(-1.,1.)) + S(vec2(1.,1.))) * .125;
        c += (S(vec2(-2.,0.)) + S(vec2(2.,0.)) + S(vec2(0.,2.)) + S(vec2(0.,-2.))) * .0625;
        if (first > .5) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(.95, 2.4, l); }
        gl_FragColor = vec4(c, 1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
    this.up = pass(`varying vec2 vUv; uniform sampler2D t, b; uniform vec2 px; uniform float k;
      void main(){ vec3 c = texture2D(t, vUv).rgb * .25;
        c += (texture2D(t, vUv + vec2(-1.,0.)*px).rgb + texture2D(t, vUv + vec2(1.,0.)*px).rgb + texture2D(t, vUv + vec2(0.,1.)*px).rgb + texture2D(t, vUv + vec2(0.,-1.)*px).rgb) * .125;
        c += (texture2D(t, vUv + vec2(-1.,-1.)*px).rgb + texture2D(t, vUv + vec2(1.,1.)*px).rgb + texture2D(t, vUv + vec2(-1.,1.)*px).rgb + texture2D(t, vUv + vec2(1.,-1.)*px).rgb) * .0625;
        gl_FragColor = vec4(texture2D(b, vUv).rgb + c * k, 1.); }`, { t: { value: null }, b: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } });
    const v3 = () => ({ value: new THREE.Vector3() }), v4 = () => ({ value: new THREE.Vector4() }), f = (v) => ({ value: v });
    this.u = {
      tScene: f(this.rt.texture), tBloom: f(null), tEcho: f(this.echo), uRes: { value: new THREE.Vector2() }, uWc: { value: new THREE.Vector2() },
      uA1: v3(), uA2: v3(), uB1: v3(), uB2: v3(), uCam: v3(), uSunA: v3(), uSunB: v3(), uC: v3(), uAp: v4(), uBp: v4(), uShade: v4(), uShadeC: v3(),
      uWipe: f(0), uWarp: f(1), uTime: f(0), uExposure: f(1), uEcho: f(0), uPd: f(1), uBloomK: f(0.13), uGround: f(0), uBody: f(1), uFlood: f(0), uInv: { value: new THREE.Matrix4() },
    };
    this.comp = pass(COMPOSITE, this.u, { blending: THREE.NoBlending });
  }

  resize(w, h) {
    this.w = w; this.h = h;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    // Keep the pixel count sane on big or dense screens; quality moves with measured frame time.
    const cap = Math.sqrt(3.2e6 / (w * h));
    this.pr = Math.max(0.6, Math.min(dpr, cap) * this.quality);
    this.renderer.setPixelRatio(this.pr); this.renderer.setSize(w, h, false);
    const W = Math.round(w * this.pr), H = Math.round(h * this.pr);
    this.rt.setSize(W, H); let a = W, b = H;
    this.mips.forEach((m, i) => { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); m.setSize(a, b); if (this.ups[i]) this.ups[i].setSize(a, b); });
    this.u.uRes.value.set(W, H); this.u.uPd.value = this.pr;
  }

  // A pose: orbit around a target, focal length in CSS pixels, and where on screen the target sits.
  look(p) {
    const c = this.camera, az = p.az * DEG, el = p.el * DEG, w = this.w, h = this.h;
    const n = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    const pos = n.clone().multiplyScalar(p.dist).add(new THREE.Vector3(p.tx, p.ty, p.tz));
    const rt = new THREE.Vector3(Math.cos(az), 0, -Math.sin(az)), up = new THREE.Vector3().crossVectors(n, rt);
    const ro = (p.roll || 0) * DEG, cs = Math.cos(ro), sn = Math.sin(ro);
    const R = rt.clone().multiplyScalar(cs).addScaledVector(up, sn), U = up.clone().multiplyScalar(cs).addScaledVector(rt, -sn);
    c.matrix.makeBasis(R, U, n).setPosition(pos); c.matrixWorld.copy(c.matrix); c.matrixWorldInverse.copy(c.matrix).invert(); c.position.copy(pos);
    const off = pos.length(), near = off > 2.6 ? ((off - 2.4) * 0.8 + 0.05) * (p.pond > 0 ? 0.3 : 1) : Math.max(0.0012, (off - 1) * 0.22), far = 90;   // the pool runs right under the camera
    c.near = near; c.far = far;
    c.projectionMatrix.set(2 * p.f / w, 0, 1 - 2 * p.sx / w, 0, 0, 2 * p.f / h, 2 * p.sy / h - 1, 0, 0, 0, -(far + near) / (far - near), -2 * far * near / (far - near), 0, 0, -1, 0);
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    this.u.uCam.value.copy(pos);
    this.u.uInv.value.copy(c.matrixWorld).multiply(c.projectionMatrixInverse);
  }

  // Project a world point to CSS pixels.
  toScreen(v, out = { x: 0, y: 0, z: 0 }) {
    const q = _v.copy(v).applyMatrix4(this.camera.matrixWorldInverse); const z = -q.z; q.applyMatrix4(this.camera.projectionMatrix);
    out.x = (q.x * 0.5 + 0.5) * this.w; out.y = (0.5 - q.y * 0.5) * this.h; out.z = z; return out;
  }

  // Where the line of sight through a screen point meets the level y = h.
  onLevel(x, y, h) {
    const o = this.camera.position, d = new THREE.Vector3(x / this.w * 2 - 1, 1 - y / this.h * 2, 0.5).applyMatrix4(this.u.uInv.value).sub(o); if (Math.abs(d.y) < 1e-6) return null;
    const t = (h - o.y) / d.y; return t > 0 ? o.clone().addScaledVector(d, t) : null;
  }

  // The scene as a mirror lying at height `level` shows it: same framing, upside down, cut off at the surface.
  mirror(level, hide) {
    const r = this.renderer, W = Math.max(4, this.rt.width >> 1), H = Math.max(4, this.rt.height >> 1), m = this.mcam ||= Object.assign(new THREE.PerspectiveCamera(), { matrixAutoUpdate: false });
    this.mir ||= new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 2, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); if (this.mir.width !== W || this.mir.height !== H) this.mir.setSize(W, H);
    const e = this.camera.matrix.elements, pm = m.projectionMatrix.copy(this.camera.projectionMatrix), q = pm.elements; q[9] *= -1;
    m.matrix.makeBasis(new THREE.Vector3(e[0], -e[1], e[2]), new THREE.Vector3(-e[4], e[5], -e[6]), new THREE.Vector3(e[8], -e[9], e[10])).setPosition(e[12], 2 * level - e[13], e[14]);
    m.matrixWorld.copy(m.matrix); m.matrixWorldInverse.copy(m.matrix).invert(); m.position.setFromMatrixPosition(m.matrix); (this.mvp ||= new THREE.Matrix4()).multiplyMatrices(pm, m.matrixWorldInverse);
    // The near plane becomes the surface itself (Lengyel's oblique frustum), so nothing below it is drawn.
    const pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), -level).applyMatrix4(m.matrixWorldInverse), c = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant);
    c.multiplyScalar(2 / c.dot(new THREE.Vector4((Math.sign(c.x) + q[8]) / q[0], (Math.sign(c.y) + q[9]) / q[5], -1, (1 + q[10]) / q[14]))); q[2] = c.x; q[6] = c.y; q[10] = c.z + 1; q[14] = c.w; m.projectionMatrixInverse.copy(pm).invert();
    const was = hide.visible; hide.visible = false; r.setRenderTarget(this.mir); r.clear(); r.render(this.scene, m); hide.visible = was;
  }

  blit(mat, target) { this.quad.material = mat; this.renderer.setRenderTarget(target); this.renderer.render(this.flat, this.ortho); }

  render() {
    const r = this.renderer;
    r.setRenderTarget(this.rt); r.clear(); r.render(this.scene, this.camera);
    let src = this.rt;
    this.mips.forEach((m, i) => { this.down.uniforms.t.value = src.texture; this.down.uniforms.px.value.set(1 / src.width, 1 / src.height); this.down.uniforms.first.value = i ? 0 : 1; this.blit(this.down, m); src = m; });
    let low = this.mips[4];
    for (let i = 3; i >= 0; i--) { const u = this.up.uniforms; u.t.value = low.texture; u.b.value = this.mips[i].texture; u.px.value.set(1.2 / low.width, 1.2 / low.height); u.k.value = 1.15; this.blit(this.up, this.ups[i]); low = this.ups[i]; }
    this.u.tBloom.value = low.texture;
    this.blit(this.comp, null);
  }
}
const _v = new THREE.Vector3();

// The pose that reproduces the photo, for a picture drawn at scale s with its corner at (ox, oy).
export const photoPose = (s, ox, oy) => ({ az: PHOTO.az, el: PHOTO.el, roll: PHOTO.roll, dist: PHOTO.dist, tx: 0, ty: 0, tz: 0, f: PHOTO.f * s, sx: PHOTO.x * s + ox, sy: PHOTO.y * s + oy });

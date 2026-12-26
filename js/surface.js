// Materials. Everything the speaker is made of is computed, not photographed.
import * as THREE from 'three';
import { G, lin } from './stage.js';
import { NAME, LINE } from './wordmark.js';

const col = (hex) => { const v = lin(hex); return new THREE.Color(v.x, v.y, v.z); };

// Ball to box: every point slides out along its own ray until it lies on a cube with slightly rounded edges.
const CUBE = /* glsl */`uniform float uCube;
vec3 boxed(vec3 p){ vec3 a = pow(abs(p) + 1e-4, vec3(14.)); return mix(p, p * (length(p) / pow(a.x + a.y + a.z, 1. / 14.)) * .87, uCube); }
`;
const CUBE_N = /* glsl */`
if (uCube > .001) { vec3 t1 = normalize(cross(objectNormal, abs(objectNormal.y) < .9 ? vec3(0., 1., 0.) : vec3(1., 0., 0.))), t2 = cross(objectNormal, t1), c0 = boxed(position);
  objectNormal = normalize(cross(boxed(position + t1 * .004) - c0, boxed(position + t2 * .004) - c0)); }
`;

/* A physical material with places to add GLSL. `vP` is the object-space position. */
export function pbr(params, { key = '', pars = '', vert = '', vpars = '', color = '', rough = '', normal = '', emis = '', aniso = '', end = '', defs = '', uniforms = {}, box = false } = {}) {
  // three ignores a material's own envMapIntensity when the scene supplies the environment, so it travels as a define.
  const { envMapIntensity: ek, ...rest } = params; if (ek !== undefined && ek !== 1) defs = `#define ENV_K ${ek.toFixed(3)}\n` + defs;
  const m = new THREE.MeshPhysicalMaterial(rest);
  m.userData.u = uniforms;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, G, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vP; varying vec2 vQ;\n${box ? CUBE : ''}${vpars}`)
      .replace('#include <beginnormal_vertex>', box ? `#include <beginnormal_vertex>\n${CUBE_N}` : '#include <beginnormal_vertex>')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvP = position; vQ = uv;\n${box ? 'transformed = boxed(position);' : ''}${vert}`);
    s.fragmentShader = defs + s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vP; varying vec2 vQ; uniform mat3 normalMatrix; uniform float uTime, uLow, uMid, uHigh;\nuniform float uSunSpec;\n#define NZ(v) ((v) * inversesqrt(max(dot(v, v), 1e-12)))\nfloat fade(float x, float a, float b){ return 1. - smoothstep(a, b, x); }\n${pars}`)
      .replace('#include <map_fragment>', color)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = roughness;\n${rough}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${normal}`)
      .replace('#include <emissivemap_fragment>', emis)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\n${aniso}`)
      .replace('#include <opaque_fragment>', `${end}\n#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => key + defs + box;
  return m;
}

/* ---------- baked tiles ---------- */

const NOISE = /* glsl */`
float h1(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2 h2(vec2 p){ return vec2(h1(p), h1(p + 17.17)); }
float vn(vec2 p, float w){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  float a = h1(mod(i, w)), b = h1(mod(i + vec2(1., 0.), w)), c = h1(mod(i + vec2(0., 1.), w)), d = h1(mod(i + 1., w));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }`;

// Plain weave, 32 threads to a tile. The same formulas shape the baked cloth and the real threads seen up close,
// so one can take over from the other without a seam. Family 0 runs across, family 1 runs up.
export const WEAVE = 32, PITCH = 0.0124;
export const YARN = /* glsl */`
float nh(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(nh(i), nh(i + vec2(1., 0.)), f.x), mix(nh(i + vec2(0., 1.)), nh(i + 1.), f.x), f.y); }
float hh(float x){ return fract(sin(x * 91.7) * 437.58); }
float girth(float al, float id, float w){ return (.93 + .14 * hh(id * 3.1 + w * 17.) + .05 * sin(al * 2.35619 + id)) * (w < .5 ? .92 : .84); }
float stray(float al, float id, float w){ return (hh(id + w * 50.) - .5) * .12 * sin(al * .785398 + id * 3.); }
float rise(float al, float id, float w){ float s = cos(3.14159265 * (al - .5)) * (mod(id, 2.) > .5 ? 1. : -1.); return w < .5 ? .30 * s : -.26 * s - .10; }
float deep(float h){ return smoothstep(-.66, .40, h); }
// Three plies twisted together, each a bundle of fibres. q: along the thread and round it; w: how wide a pixel is, in cells.
vec3 yarn(vec2 q, float w, float k){
  float arcl = q.y * 2.5, wob = (ns(vec2(q.x * 1.1 + k * 7., q.y * 4.)) - .5) * .5; vec2 r = vec2(q.x * .79 + arcl * .61, arcl * .79 - q.x * .61 + wob * .35);
  float ply = abs(fract(q.y * 3. - q.x * .75 + wob * .30 + k * .31) - .5) * 2.; ply = sqrt(max(1. - ply * ply, 0.));
  vec2 o = vec2(k * 13.7, k * 5.3);
  float a = ns(vec2(r.x * 1.3, r.y * 11.) + o), b = ns(vec2(r.x * 2.6, r.y * 31.) + o * 2.), c = ns(vec2(r.x * 6., r.y * 84.) + o * 3.);
  float fa = 1. - smoothstep(.03, .11, w), fb = 1. - smoothstep(.010, .040, w), fc = 1. - smoothstep(.0035, .014, w);
  a = mix(.5, a, fa); b = mix(.5, b, fb); c = mix(.5, c, fc);
  return vec3(ply * .55 + a * .30 + b * .17 + c * .07, ply, a * .42 + b * .36 + c * .22); }
float shade(vec3 y, float id, float w){ return (w < .5 ? .84 : .40) * (.81 + .32 * nh(vec2(id, w) + 3.)) * (.30 + .80 * y.y) * (.34 + 1.22 * y.z); }`;
const WEAVE_GLSL = /* glsl */`
varying vec2 vUv; ${YARN}
const float N = ${WEAVE}., W = N / RES;
// Height of one family of threads under p, and where on the thread we are: along, round, which.
vec4 strand(vec2 p, float w){
  float al = mod(w < .5 ? p.x : p.y, N), ac = w < .5 ? p.y : p.x, row = floor(ac), id = mod(row, N), fat = girth(al, id, w), a = (ac - row - .5 - stray(al, id, w)) / (.455 * fat);
  if (abs(a) >= 1.) return vec4(-1.4, al, .25, id);
  return vec4(rise(al, id, w) + .385 * fat * sqrt(1. - a * a), al, acos(w < .5 ? -a : a) / 6.2831853, id);
}
float relief(vec2 p){ vec4 a = strand(p, 0.), b = strand(p, 1.); float w = step(a.x, b.x); a = mix(a, b, w); return a.x + yarn(a.yz, W, a.w + w * 40.).x * .12; }
void main(){
  vec2 p = vUv * N, e = vec2(W, 0.); vec4 a = strand(p, 0.), b = strand(p, 1.); float w = step(a.x, b.x); a = mix(a, b, w);
  vec2 sl = clamp(vec2(relief(p + e.xy) - relief(p - e.xy), relief(p + e.yx) - relief(p - e.yx)) / (2. * e.x), -2.6, 2.6);
  vec3 n = normalize(vec3(-sl * .86, 1.));
  gl_FragColor = vec4(n.xy * .5 + .5, a.x < -1. ? 0. : clamp(shade(yarn(a.yz, W, a.w + w * 40.), a.w, w) / 1.25, 0., 1.), deep(a.x));
}`;
// Leather grain: soft cells with pores. RG normal, B height, A blotch.
const LEATHER_GLSL = /* glsl */`
varying vec2 vUv; ${NOISE}
float cells(vec2 p, float w){ vec2 i = floor(p), f = fract(p); float a = 9., b = 9.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(float(x), float(y)); vec2 r = g + h2(mod(i + g, w)) * .92 - f; float d = dot(r, r); if (d < a) { b = a; a = d; } else if (d < b) b = d; }
  return sqrt(b) - sqrt(a); }
float grain(vec2 u){
  float a = smoothstep(0., .34, cells(u * 30. + vn(u * 12., 12.) * .7, 30.)), b = smoothstep(0., .4, cells(u * 64., 64.));
  return a * .62 + b * .26 + vn(u * 22., 22.) * .22 - .5 * smoothstep(.88, .97, vn(u * 90., 90.));
}
void main(){ float e = 1. / 1024.; float z = grain(vUv);
  float dx = grain(fract(vUv + vec2(e, 0.))) - grain(fract(vUv - vec2(e, 0.))), dy = grain(fract(vUv + vec2(0., e))) - grain(fract(vUv - vec2(0., e)));
  vec3 n = normalize(vec3(-dx, -dy, .62)); gl_FragColor = vec4(n.xy * .5 + .5, clamp(z, 0., 1.), vn(vUv * 6., 6.) * .6 + vn(vUv * 14., 14.) * .4); }`;

export const T = {}, CLOTH_K = 1.25;
export function bake(stage) {
  const r = stage.renderer, aniso = Math.min(8, r.capabilities.getMaxAnisotropy());
  const make = (frag, size) => { frag = `#define RES ${size}.\n` + frag;
    const rt = new THREE.WebGLRenderTarget(size, size, { type: THREE.UnsignedByteType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: aniso });
    const m = new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: '#define PI 3.14159265\n' + frag, depthTest: false });
    stage.blit(m, rt); m.dispose(); return rt.texture;
  };
  T.weave = make(WEAVE_GLSL, stage.small ? 1024 : 2048); T.leather = make(LEATHER_GLSL, 1024);
  const n = 256, d = new Uint8Array(n * n * 4); let s = 7; for (let i = 0; i < d.length; i++) { s = (s * 16807) % 2147483647; d[i] = s & 255; }
  T.noise = new THREE.DataTexture(d, n, n); Object.assign(T.noise, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: aniso, needsUpdate: true });
  T.logo = logo(aniso); T.icons = icons(aniso);
}

const canvasTex = (w, h, draw, aniso) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, w, h); draw(g); const t = new THREE.CanvasTexture(c); t.anisotropy = aniso; t.colorSpace = THREE.NoColorSpace; return t; };

// The engraving. R is the cut, G a wider soft copy used for the bevel.
function logo(aniso) {
  const W = 2048, H = 896;                                   // spans 0.56 x 0.245 on the band
  const put = (g, p, cx, base, width) => { const k = width / p.w; g.save(); g.translate(cx - width / 2, base); g.scale(k, k); g.fill(new Path2D(p.d)); g.restore(); };
  const S = W / 0.56, y = (v) => (0.1395 - v) * S;
  const all = (g) => { put(g, NAME, W / 2, y(0.0075), 0.498 * S); put(g, LINE, W / 2 + 0.006 * S, y(-0.0465), 0.289 * S); };
  return canvasTex(W, H, (g) => {
    g.globalCompositeOperation = 'lighter';
    g.filter = 'blur(5px)'; g.fillStyle = '#0f0'; all(g);
    g.filter = 'blur(.7px)'; g.fillStyle = '#f00'; all(g); g.filter = 'none';
  }, aniso);
}

// What is printed under the glass. R white marks, G the two amber dots, B a wide halo for the pressed key.
export const KEYS = { play: [0, 0], prev: [-0.345, 0], next: [0.345, 0], power: [0, -0.355], repeat: [0, 0.335] };
function icons(aniso) {
  const S = 2048, k = S / 1.0, X = (v) => (v + 0.5) * k;
  return canvasTex(S, S, (g) => {
    g.globalCompositeOperation = 'lighter'; g.lineJoin = g.lineCap = 'round';
    const poly = (p) => { g.beginPath(); p.forEach(([a, b], i) => (i ? g.lineTo(X(a), X(b)) : g.moveTo(X(a), X(b)))); g.closePath(); g.fill(); g.stroke(); };
    g.fillStyle = g.strokeStyle = '#f00'; g.lineWidth = 0.005 * k;
    poly([[-0.088, -0.046], [-0.012, 0], [-0.088, 0.046]]);
    for (const x of [0.028, 0.068]) { g.beginPath(); g.roundRect(X(x), X(-0.046), 0.0165 * k, 0.092 * k, 4); g.fill(); }
    for (const [s, cx] of [[-1, -0.345], [1, 0.345]]) { for (const o of [-0.026, 0.012]) poly([[cx + s * o, -0.0235], [cx + s * (o + 0.036), 0], [cx + s * o, 0.0235]]); g.beginPath(); g.roundRect(X(cx + s * 0.051) - 0.0035 * k, X(-0.0245), 0.007 * k, 0.049 * k, 3); g.fill(); }
    g.lineWidth = 0.0085 * k; g.beginPath(); g.arc(X(0), X(-0.355), 0.034 * k, -0.27 * Math.PI, 1.27 * Math.PI); g.stroke(); g.beginPath(); g.moveTo(X(0), X(-0.398)); g.lineTo(X(0), X(-0.358)); g.stroke();
    g.beginPath(); g.roundRect(X(-0.05), X(0.3115), 0.10 * k, 0.047 * k, 0.0235 * k); g.stroke();
    const dot = (a, b, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(X(a), X(b), r * k, 0, 7); g.fill(); };
    dot(-0.244, 0.244, 0.0088, '#d00'); dot(0.244, -0.244, 0.0088, '#d00'); dot(-0.244, -0.244, 0.0105, '#0f0'); dot(0.244, 0.244, 0.0105, '#0f0');
  }, aniso);
}

/* ---------- materials ---------- */

const STREAK = /* glsl */`
uniform sampler2D tNoise;
// Brushing: long, thin scratches. x runs along the groove, y across it.
vec2 streak(vec2 p){
  vec2 w = fwidth(p); float a = 0., b = 0., k = 0.;
  float f1 = fade(w.y * 90., .35, 1.4), f2 = fade(w.y * 260., .35, 1.4), f3 = fade(w.y * 24., .5, 2.);
  a += (texture2D(tNoise, vec2(p.x * 1.3 / 256., p.y * 90. / 256.)).r - .5) * f1;
  a += (texture2D(tNoise, vec2(p.x * 3.1 / 256. + .37, p.y * 260. / 256.)).g - .5) * f2 * .8;
  b += (texture2D(tNoise, vec2(p.x * .5 / 256. + .11, p.y * 24. / 256.)).b - .5) * f3;
  return vec2(a, b);
}`;
// The strap is close enough to be seen in the metal and the glass beneath it.
export const STRAP_SEEN = { uStrapIn: { value: new THREE.Vector3() }, uStrapOut: { value: new THREE.Vector3() }, uObj: { value: new THREE.Matrix4() }, uStrapOn: { value: 1 } };
const SEE_STRAP = /* glsl */`
uniform vec3 uStrapIn, uStrapOut; uniform mat4 uObj; uniform float uStrapOn;
vec3 seeStrap(vec3 c, vec3 rw, float rough){
  vec3 r = (uObj * vec4(rw, 0.)).xyz, o = vec3(vP.x, vP.y - .55, vP.z);
  vec2 k = vec2(1. / .735, 1. / .872); vec2 q = o.xy * k, d = r.xy * k;
  float a = dot(d, d), b = dot(q, d), cc = dot(q, q) - 1., h = b * b - a * cc;
  if (h < 0.) return c;
  float t = (-b + sqrt(h)) / a; if (t < .02) return c;
  float z = o.z + r.z * t, y = o.y + r.y * t, soft = .012 + rough * t * .8 + rough * .10;
  float m = (1. - smoothstep(.115 - soft, .115 + soft, abs(z))) * smoothstep(.0, .12, y);
  return mix(c, uStrapIn * STRAP_K, m * uStrapOn);
}`;

// A window is a broad light: let it die away before the true terminator instead of cutting off at the shadow map's edge.
const SOFT_SUN = (n, w) => `
#if NUM_DIR_LIGHTS > 0
  outgoingLight -= (reflectedLight.directDiffuse + reflectedLight.directSpecular) * (1. - smoothstep(.0, ${w}, dot(${n}, directionalLights[0].direction)));
#endif
`;
const METAL = '#bbad9b';
const SMIN = 'float smin(float a, float b, float k){ float h = clamp(.5 + .5 * (b - a) / k, 0., 1.); return mix(b, a, h) - k * h * (1. - h); }';
export function materials() {
  const M = {}, noise = { tNoise: { value: T.noise } };
  const brushed = (key, axis, extra = {}, p = {}) => pbr({ color: col(METAL), metalness: 1, roughness: 0.27, anisotropy: 0.92, ...p }, {
    key: 'brushed' + key, box: key !== 'pin', uniforms: { ...noise, ...(extra.uniforms || {}) }, defs: extra.defs || '',
    pars: `${STREAK}\n${extra.pars || ''}`,
    color: `${axis === 'y' ? 'float gA = atan(vP.x, vP.z), gB = length(vP.xz) > .55 && abs(vP.y) < .7 ? vP.y : length(vP.xz); vec3 gO = NZ(vec3(vP.z, 0., -vP.x));'
      : 'float gA = atan(vP.z, vP.y), gB = length(vP.yz); vec3 gO = NZ(vec3(0., -vP.z, vP.y));'}
      vec2 st = streak(vec2(gA, gB)); ${extra.color || ''}
      diffuseColor.rgb *= 1. + st.x * .17 + st.y * .05;`,
    rough: `roughnessFactor = clamp(roughnessFactor + st.x * .13 + st.y * .07, .08, 1.); ${extra.rough || ''}`,
    normal: `vec3 gV = NZ(normalMatrix * gO); vec3 mV = NZ(cross(normal, gV)); normal = normalize(normal + mV * (st.x * .070 + st.y * .010)); ${extra.normal || ''}`,
    aniso: `material.anisotropyT = mV; material.anisotropyB = gV; ${extra.aniso || ''}`,
    emis: extra.emis || '', end: `outgoingLight -= reflectedLight.directSpecular * (1. - uSunSpec); ${extra.end || ''}`,
  });

  /* cloth */
  M.uCloth = { tWeave: { value: T.weave }, uLit: { value: 0 }, uDoor: { value: new THREE.Vector3(0, 0, 0) }, uGlow: { value: new THREE.Vector3(1, 0.5, 0.18) } };
  M.cloth = pbr({ color: 0xffffff, roughness: 0.80, metalness: 0, specularIntensity: 0.35, sheen: 1, sheenRoughness: 0.5, sheenColor: col('#1d1d1b'), alphaToCoverage: true, side: THREE.DoubleSide, envMapIntensity: 0.27 }, {
    key: 'cloth', box: true, uniforms: M.uCloth, defs: `#define CLOTH_K ${CLOTH_K.toFixed(2)}\n`,
    pars: `uniform sampler2D tWeave; uniform float uLit; uniform vec3 uGlow, uDoor; ${SMIN}`,
    color: `vec3 P = normalize(vP), Q = vec3(P.z < 0. ? -P.x : P.x, P.y, abs(P.z));
      float rx = acos(clamp(abs(P.x), 0., 1.));
      float cut = smin(rx - .688, max(abs(P.z) - .137, .32 - P.y), .06);
      cut = smin(cut, .7290 - P.y, .07);
      float ce = cut / max(fwidth(cut), 1e-5) + .5; if (ce <= 0.) discard; diffuseColor.a = clamp(ce, 0., 1.);
      float rl = length(Q.xy), th = acos(clamp(Q.z, 0., 1.)); vec2 cs = rl > 1e-4 ? Q.xy / rl : vec2(1., 0.);
      vec2 wu = cs * th / ${(PITCH * WEAVE).toFixed(5)};
      if (P.z > 0. && uDoor.z > 0. && distance(wu * ${WEAVE}., uDoor.xy) < uDoor.z) discard;
      vec4 wv = texture2D(tWeave, wu); vec4 wl = texture2D(tWeave, wu * .173 + .31);
      float gapAO = wv.a;
      diffuseColor.rgb = vec3(.198, .192, .176) * (wv.b * 1.25 * CLOTH_K) * (.86 + .55 * wl.b) * mix(.08, 1., gapAO);
      float seam = min(cut, min(abs(P.y - .1415), abs(P.y + .1075)) + .001);
      diffuseColor.rgb *= mix(.06, 1., smoothstep(.0, .020, seam));`,
    rough: '',
    normal: `vec3 eT = vec3(cs * Q.z, -rl), eF = vec3(-cs.y, cs.x, 0.);
      vec3 tO = cs.x * eT - cs.y * eF, bO = cs.y * eT + cs.x * eF; if (P.z < 0.) { tO.xz = -tO.xz; bO.xz = -bO.xz; }
      vec2 wn = wv.rg * 2. - 1.; vec3 n0 = normal;
      normal = normalize(n0 * sqrt(max(1. - dot(wn, wn), .10)) + NZ(normalMatrix * tO) * wn.x + NZ(normalMatrix * bO) * wn.y);`,
    emis: `float gap = 1. - smoothstep(.0, .55, wv.a);
      totalEmissiveRadiance += uGlow * uLit * (gap * 1.6 + .02);`,
    end: `${SOFT_SUN('n0', '.34')} outgoingLight *= mix(1., .35 + .65 * gapAO, .85); if (!gl_FrontFacing) outgoingLight *= .18;`,
  });

  /* metals */
  M.belt = brushed('belt', 'y', {
    uniforms: { tLogo: { value: T.logo } }, pars: 'uniform sampler2D tLogo;',
    color: `if (abs(vP.x) > .7695) discard; diffuseColor.rgb *= mix(.10, 1., smoothstep(.7695, .7655, abs(vP.x))); vec2 lu = vec2((gA - .0733) / .56 + .5, (vP.y - .1395) / .245 + 1.); vec3 lg = vec3(0.);
      if (vP.z > 0. && lu.x > 0. && lu.x < 1. && lu.y > 0. && lu.y < 1.) lg = texture2D(tLogo, lu).rgb;
      diffuseColor.rgb *= mix(vec3(1.), vec3(.115, .085, .060), lg.r) * (1. - .16 * lg.g * (1. - lg.r));`,
    rough: 'roughnessFactor = mix(roughnessFactor, .62, lg.r);',
    normal: `vec2 lgd = vec2(dFdx(lg.g), dFdy(lg.g)); vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
      vec3 gr = cross(sy, normal) * lgd.x + cross(normal, sx) * lgd.y; float dt = dot(sx, cross(sy, normal));
      normal = normalize(normal + clamp(gr / (abs(dt) + 1e-9) * .0011, -.32, .32) * (1. - lg.r * .7));`,
  });
  M.ring = brushed('ring', 'x');
  const seen = { uniforms: STRAP_SEEN, defs: '#define STRAP_K 2.\n#define ENV_HOOK(c, d, r) seeStrap(c, d, r)\nvec3 seeStrap(vec3 c, vec3 d, float r);\n', pars: SEE_STRAP };
  M.shoulder = brushed('shoulder', 'y', seen, { roughness: 0.25 });
  M.foot = brushed('foot', 'y', { color: 'diffuseColor.rgb *= .55 + .45 * smoothstep(-.868, -.76, vP.y);' }, { color: col('#a3937d'), roughness: 0.34 });
  M.disc = brushed('disc', 'x', {
    color: `float dr = length(vP.yz); float gr = sin(dr * 420.) * fade(fwidth(dr) * 420., .8, 2.6);`,
    normal: 'normal = normalize(normal + mV * gr * .035);',
  }, { roughness: 0.21, anisotropy: 0.97 });
  M.pin = brushed('pin', 'y', { color: 'diffuseColor.rgb *= 1.55; float dr = length(vP.xz); float gr = sin(dr * 1500.) * fade(fwidth(dr) * 1500., .8, 2.6);', normal: 'normal = normalize(normal + mV * gr * .04);' }, { color: col('#c4a466'), roughness: 0.30, anisotropy: 0.90 });

  // The perforated plate. Dots sit on the grid measured in the photo: four columns, one row every 2.89 degrees.
  M.uPlate = { uAir: { value: 0 } };
  M.plate = brushed('plate', 'x', {
    uniforms: M.uPlate, pars: 'uniform float uAir;',
    color: `float pr = degrees(acos(clamp(normalize(vP).x, -1., 1.))), pf = degrees(atan(vP.z, vP.y)); float ap = abs(pf);
      vec2 pg; float inA = step(18.6, ap) * step(ap, 76.6), inB = step(99.9, ap);
      pg = vec2((pr - 30.47) / 1.607, inA > .5 ? (75.2 - ap) / 2.886 : (ap - 101.4) / 2.911);
      vec2 pc = floor(pg + .5), pd = pg - pc; float okc = step(-.5, pc.x) * step(pc.x, 3.5) * max(inA * step(-.5, pc.y) * step(pc.y, 19.5), inB * step(-.5, pc.y));
      float pw = min(fwidth(pr) / 1.607, 2.), dd = length(pd), hole = okc * (1. - smoothstep(.315 - pw * .7, .315 + pw * .7, dd));
      float rim = okc * smoothstep(.44, .33, dd) * (1. - hole) * fade(pw, .10, .4);
      float dots = okc * mix(hole, .31, smoothstep(.35, .9, pw));
      diffuseColor.rgb *= mix(1., .020, dots) * mix(.06, 1., smoothstep(39.30, 39.08, pr) * smoothstep(28.84, 29.02, pr));`,
    rough: 'roughnessFactor = mix(roughnessFactor, .9, dots);',
    normal: `float sg = sign(dot(mV, normalMatrix * vec3(-1., 0., 0.)));
      normal = normalize(normal + (mV * pd.x * sg + gV * pd.y) * rim * 1.5);`,
    emis: `totalEmissiveRadiance += vec3(1., .62, .26) * dots * uAir * (.55 + .9 * smoothstep(.3, .0, dd));`,
  });
  // The saddle under the strap, cut from the same sphere, with a bright turned edge.
  M.saddle = pbr({ color: col(METAL), metalness: 1, roughness: 0.30, anisotropy: 0.85, alphaToCoverage: true }, {
    key: 'saddle', box: true, uniforms: { ...noise, ...STRAP_SEEN }, defs: '',
    pars: `${STREAK} ${SMIN}
      float sdSaddle(vec3 p){ vec3 P = normalize(p); float d = max(abs(P.z) - .137, .32 - P.y); d = smin(d, acos(clamp(P.x, -1., 1.)) - .492, .05); return smin(d, .7290 - P.y, .07); }`,
    color: `float sd = sdSaddle(vP); float se = -sd / max(fwidth(sd), 1e-5) + .5; if (se <= 0. || vP.y > .7290) discard; diffuseColor.a = clamp(se, 0., 1.);
      vec3 gO = vec3(0., 0., 1.); vec2 st = streak(vec2(vP.z * .5, atan(vP.y, vP.x))); diffuseColor.rgb *= 1. + st.x * .16 + st.y * .1;`,
    rough: 'roughnessFactor += st.x * .12;',
    normal: `vec3 g = vec3(sdSaddle(vP + vec3(.002, 0., 0.)) - sd, sdSaddle(vP + vec3(0., .002, 0.)) - sd, sdSaddle(vP + vec3(0., 0., .002)) - sd) / .002;
      vec3 gV = NZ(normalMatrix * NZ(vec3(-vP.y, vP.x, 0.))), mV = NZ(cross(normal, gV)); normal = normalize(normal + mV * st.x * .08);
      normal = normalize(normal + NZ(normalMatrix * (g + 1e-5)) * smoothstep(-.0125, -.0015, sd) * 1.15);`,
    aniso: 'material.anisotropyT = mV; material.anisotropyB = gV;',
    end: 'outgoingLight -= reflectedLight.directSpecular * (1. - uSunSpec);',
  });

  /* glass, light, rubber */
  M.uGlass = { tIcons: { value: T.icons }, uOn: { value: 1 }, uKey: { value: new THREE.Vector4(9, 9, 0, 0) }, ...STRAP_SEEN };
  M.glass = pbr({ color: col('#070605'), metalness: 0, roughness: 0.6, clearcoat: 0.42, clearcoatRoughness: 0.03, specularIntensity: 0.0 }, {
    key: 'glass', box: true, uniforms: M.uGlass, defs: seen.defs.replace('STRAP_K 2.', 'STRAP_K .8'),
    pars: `${SEE_STRAP} uniform sampler2D tIcons; uniform float uOn; uniform vec4 uKey;`, color: '',
    emis: `vec2 iu = vec2(vP.x + .5, .5 - vP.z); vec3 ic = texture2D(tIcons, iu).rgb;
      float press = uKey.w * exp(-dot(vP.xz - uKey.xy, vP.xz - uKey.xy) * 260.), hov = uKey.z * smoothstep(.095, .03, length(vP.xz - uKey.xy));
      totalEmissiveRadiance += vec3(1., .95, .87) * ic.r * (.55 + .9 * hov + 2. * press) * mix(.10, 1., uOn) + vec3(1., .60, .24) * ic.g * 1.7 * mix(.05, 1., uOn);
      totalEmissiveRadiance += vec3(1., .55, .2) * (press * .5 + hov * .010) * mix(.2, 1., uOn);`,
  });
  // The rim light. uVol sweeps it like a dial, uHot marks its leading end.
  M.uLight = { uVol: { value: 1 }, uDial: { value: 0 }, uPow: { value: 1 }, uHot: { value: 0 } };
  M.light = new THREE.ShaderMaterial({
    uniforms: { ...M.uLight, uCube: G.uCube }, vertexShader: CUBE + 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(boxed(position), 1.); }',
    fragmentShader: `varying vec3 vP; uniform float uVol, uDial, uPow, uHot;
      void main(){ float a = atan(vP.x, -vP.z) / 6.2831853; a = a < 0. ? a + 1. : a; float r = length(vP.xz);
        float on = 1. - smoothstep(uVol - .004, uVol + .004, a), tip = exp(-pow((a - uVol) * 70., 2.)) * uHot;
        float k = mix(1., mix(.10, 1.1, on) + tip * 2., uDial), prof = .72 + .42 * smoothstep(.523, .500, r);
        vec3 c = mix(vec3(1., .60, .27), vec3(1., .77, .47), smoothstep(.485, .515, r));
        gl_FragColor = vec4(c * k * prof * uPow, 1.); }`,
  });
  M.rubber = pbr({ color: col('#0b0a0a'), roughness: 0.86, metalness: 0, specularIntensity: 0.35, envMapIntensity: 0.30 }, { key: 'rubber', box: true });
  M.black = pbr({ color: col('#050404'), roughness: 1, metalness: 0, specularIntensity: 0.1, envMapIntensity: 0.12, side: THREE.DoubleSide }, { key: 'rubber', box: true });

  /* leather */
  M.uLeather = { tLeather: { value: T.leather }, uAge: { value: 0 }, uLen: { value: 1 }, uGrain: { value: 1 } };
  M.leather = pbr({ color: col('#a15c30'), roughness: 0.56, metalness: 0, specularIntensity: 0.5, clearcoat: 0.07, clearcoatRoughness: 0.42, envMapIntensity: 0.86 }, {
    key: 'leather', uniforms: M.uLeather,
    pars: 'uniform sampler2D tLeather; uniform float uAge, uLen, uGrain;',
    // vQ.x runs around the strap (-1..1 on the outer face, then the edge, the inner face and the other edge), vQ.y along it in speaker radii
    color: `vec2 lq = vec2(vQ.x * .115, vQ.y); vec4 le = texture2D(tLeather, lq * 5.2); vec4 lb = texture2D(tLeather, lq * .43 + .2);
      float face = step(abs(vQ.x), 1.) + step(1.49, vQ.x) * step(vQ.x, 3.49);
      float en = min(vQ.y, uLen - vQ.y), rr = length(vec2(max(.115 - en, 0.), vP.z)) / .115;          // 0 on the centre line, 1 at the rolled edge
      float rim = mix(1., smoothstep(.88, 1.0, rr), face), hand = exp(-pow((vQ.y - uLen * .5) / (uLen * .20), 2.));
      float groove = exp(-pow((rr - .80) / .030, 2.)) * face;
      float inner = step(1.2, vQ.x) * step(vQ.x, 3.7), near = length(vP) - 1.;
      float ao = mix(1., .50 + .50 * smoothstep(.0, .55, near), inner) * mix(1., .55 + .45 * smoothstep(-.01, .05, near), step(1., vQ.x));
      vec3 lc = diffuseColor.rgb * (.86 + .24 * lb.a) * (.90 + .16 * le.b);
      lc *= mix(vec3(1.), vec3(.96, .86, .78), rim * .6); lc *= (1. - .30 * groove) * ao;
      vec3 old = lc * mix(vec3(.62, .44, .34), vec3(.34, .19, .12), clamp(hand * .75 + rim * .5 + (lb.a - .5) * .7, 0., 1.));
      diffuseColor.rgb = mix(lc, old, uAge);`,
    rough: 'roughnessFactor = mix(roughnessFactor + (.5 - le.b) * .16, .36 - hand * .10 + (.5 - le.b) * .20, uAge);',
    end: `${SOFT_SUN('normalize(vNormal) * faceDirection', '.30')}`,
    normal: `vec2 ln = (le.rg * 2. - 1.) * .55 * uGrain * mix(1., .72, uAge * hand) * mix(.35, 1., face); vec3 zV = NZ(normalMatrix * vec3(0., 0., 1.)), lV = NZ(cross(normal, zV));
      float gd = (rr - .80) / .030; ln.x += sign(vP.z) * gd * groove * .40;
      normal = normalize(normal + zV * ln.x + lV * ln.y);`,
  });
  M.uThread = { uAge: M.uLeather.uAge };
  M.thread = pbr({ color: col('#cda07a'), roughness: 0.85, metalness: 0, specularIntensity: 0.4 }, {
    key: 'thread', uniforms: M.uThread, pars: 'uniform float uAge;',
    color: 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42, .27, .13), uAge * .75) * (.84 + .16 * sin(vP.y * 1500. + vP.x * 420.));',
  });
  M.hole = new THREE.MeshBasicMaterial({ color: 0x2a1108 });
  return M;
}
export { col };

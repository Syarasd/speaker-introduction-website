// Camera, light, water, sky, plates and the final print. Everything is a pure function of the scene state,
// so any moment of the film can be drawn on its own: live in a browser or frame by frame into a video file.
import * as THREE from 'three';
import { NOISE, ENGRAVE, AIR, LIGHTS } from './glsl.js';

export const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const ease = (t) => { t = clamp(t); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
export const rgb = (hex, k = 1) => { const n = parseInt(hex.slice(1), 16), f = (v) => { v /= 255; return (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4) * k; }; return V3(f(n >> 16), f((n >> 8) & 255), f(n & 255)); };

// One set of uniforms shared by every material: the weather and the light of the current shot.
export const U = {
  uTime: { value: 0 }, uRes: { value: new THREE.Vector2(1920, 1080) }, uMirror: { value: 0 }, uEye: { value: V3() }, uRight: { value: V3(1, 0, 0) }, uFwd: { value: V3(0, 0, -1) },
  uAir: { value: new THREE.Vector4(0.012, 0.03, 3, 1) }, uAirCol: { value: V3(0.02, 0.035, 0.03) }, uGlowCol: { value: V3(0.1, 0.14, 0.12) }, uGlowDir: { value: V3(0, 0.1, -1).normalize() },
  uMoonDir: { value: V3(0, 0.4, -1).normalize() }, uMoonCol: { value: V3(0.5, 0.62, 0.55) }, uAmb: { value: V3(0.02, 0.03, 0.028) },
  uLampPos: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 0, 0)) }, uLampCol: { value: [0, 1, 2, 3].map(() => V3()) }, uFlashDir: { value: V3(0, 0.1, 1).normalize() }, uFlashCol: { value: V3() },
  uFillDir: { value: V3(-0.55, 0.45, 0.7).normalize() }, uFillCol: { value: V3(0.12, 0.16, 0.14) },
  uDay: { value: 0 }, uLineK: { value: 1 }, uPxM: { value: 1500 },
};

// A boat far away is lit by its own lamp. Every set of lamps is known here, so that the mirror image can flip them all.
export const LAMPS = new Set([U.uLampPos.value]);
export const ownLamps = () => { const p = { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 0, 0)) }, c = { value: [0, 1, 2, 3].map(() => V3()) }; LAMPS.add(p.value); return { uLampPos: p, uLampCol: c }; };

// How light becomes ink. E is the light that reaches the eye, c1 and c2 the direction of the cuts.
// At night the paper is black and light is cut into it; by day (uDay) shadow is cut into pale paper.
export const INK = /* glsl */`
uniform float uDay, uLineK;
vec3 ink(vec3 E, float c1, float c2){
  float m = max(max(E.r, E.g), E.b), L = 1. - exp(-m * 1.55); vec3 hue = E / max(m, 1e-4);
  float k = mix(L, cut(L, c1, c2), uLineK);
  vec3 night = hue * (k * mix(.30, 1.02, L) + L * L * .22);
  vec3 paper = vec3(.80, .765, .66), black = vec3(.035, .034, .036); vec3 day = mix(black, paper, clamp(k * .9 + L * .16, 0., 1.)) * mix(vec3(1.), hue, .35);
  return mix(night, day, uDay);
}
// The same, for cuts that were baked into a picture: far = 1 where they have become too fine to see.
vec3 inkLod(vec3 E, float c1, float c2, float far){
  float m = max(max(E.r, E.g), E.b), L = 1. - exp(-m * 1.55); vec3 hue = E / max(m, 1e-4);
  float k = mix(L, mix(cut(L, c1, c2), L, far * .85), uLineK);
  vec3 night = hue * (k * mix(.30, 1.02, L) + L * L * .22);
  vec3 paper = vec3(.80, .765, .66), black = vec3(.035, .034, .036); vec3 day = mix(black, paper, clamp(k * .9 + L * .16, 0., 1.)) * mix(vec3(1.), hue, .35);
  return mix(night, day, uDay);
}`;
const CLIP = `if (uMirror > .5 && vW.y > .02) discard;`;

/* ---------- plates: the flat half of the world ---------- */
// Plates cut a clean edge (alpha to coverage) and write depth, so they stand among solid things and are drawn near first.
// deep: 1 lets every pixel keep its own depth, so that a figure sits inside a boat and not in front of it.
export function plateMaterial(p, o = {}) {
  const m = new THREE.ShaderMaterial({ transparent: !!o.soft, depthWrite: !o.soft, alphaToCoverage: !o.soft, side: THREE.DoubleSide, defines: { ...(o.deep ? { DEEP: 1 } : {}), ...(o.blur ? { BLUR: 1 } : {}) }, uniforms: { ...U, tN: { value: p.N }, tH: { value: p.H }, uSize: { value: new THREE.Vector4(p.x, p.y, p.w, p.h) }, uTx: { value: new THREE.Vector2(p.W || 1024, p.Hp || 1024) }, uSway: { value: o.sway ?? 0.02 }, uTint: { value: o.tint ?? V3(1, 1, 1) }, uBias: { value: o.bias ?? 0 }, uRelief: { value: o.relief ?? 0.6 }, uFade: { value: 1 }, uBlank: { value: o.blank ?? 0 }, uSelf: { value: o.self ?? 0 }, uWrap: { value: o.wrap ?? 0.35 }, uSlope: { value: o.slope ?? 0 }, uOnly: { value: o.only ?? 0 } },
    vertexShader: /* glsl */`attribute vec4 iP; attribute vec4 iQ; uniform vec4 uSize; uniform vec3 uRight, uFwd, uEye; uniform float uTime, uSway, uMirror; varying vec2 u; varying vec3 vW, vR, vF; varying vec4 vQ;
    void main(){ u = uv; vQ = iQ; vec2 q = uSize.xy + uv * uSize.zw; float s = iP.w; q *= s; float top = max(q.y, 0.) / (uSize.w * s); q.x += sin(uTime * .7 + iQ.w * 40. + q.y * .25) * uSway * top * top * uSize.w * s * .5;
      vec3 c = iP.xyz, L0 = c; c = (modelMatrix * vec4(L0, 1.)).xyz; vec3 R = normalize(mix(uRight, normalize(vec3(-(c.z - uEye.z), 0., c.x - uEye.x) * sign(dot(vec3(-(c.z - uEye.z), 0., c.x - uEye.x), uRight) + 1e-5)), iQ.z)); vR = R * iQ.x; vF = vec3(R.z, 0., -R.x); if (dot(vF, uEye - c) < 0.) vF = -vF;
      vec4 w = modelMatrix * vec4(L0 + vec3(0., q.y, 0.), 1.); w.xyz += vR * q.x; vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */`precision highp float; uniform sampler2D tN, tH; uniform vec3 uEye, uAmb, uTint, uFillDir, uFillCol; uniform vec2 uTx; uniform float uMirror, uBias, uRelief, uFade, uBlank, uWrap, uSlope, uOnly, uSelf; varying vec2 u; varying vec3 vW, vR, vF; varying vec4 vQ; ${ENGRAVE}${AIR}${LIGHTS}${INK}
    #ifdef DEEP
    uniform mat4 projectionMatrix;
    #endif
    void main(){ ${CLIP} if (uOnly > .5 && (uOnly > 1.5) != (uMirror > .5)) discard; vec4 a = texture2D(tN, u, uBias);
    #ifndef BLUR
      if (a.a < .3) discard; a.a = clamp((a.a - .5) / max(fwidth(a.a), 1e-3) + .5, 0., 1.);
    #endif
      vec4 b = texture2D(tH, u, uBias);
      vec2 q = a.xy * 2. - 1.; vec3 n = vR * q.x + vec3(0., uMirror > .5 ? -1. : 1., 0.) * q.y + vF * sqrt(max(0., 1. - dot(q, q)));
      vec3 P = vW + vF * (b.w - .5) * uRelief * vQ.y; float sh = a.z * b.z * min(vQ.y, 1.);
    #ifdef DEEP
      vec4 cp = projectionMatrix * viewMatrix * vec4(P, 1.); gl_FragDepth = clamp(cp.z / cp.w * .5 + .5, 0., 1.);
    #endif
      vec3 back = uMoonCol * (pow(max(dot(n, uMoonDir), 0.), 1.25) * 1.5 + max(dot(n, vec3(0., uMirror > .5 ? -1. : 1., 0.)), 0.) * .10);
      vec3 E = (back + lampLight(P, n, uWrap) + uFlashCol * max(dot(n, uFlashDir) * .8 + .2, 0.) + uFillCol * max(dot(n, vec3(uFillDir.x, uMirror > .5 ? -uFillDir.y : uFillDir.y, uFillDir.z)), 0.) + uAmb * (.7 + .3 * n.y)) * sh * uTint;
      vec2 tx = fwidth(u) * uTx; vec3 c = inkLod(E, b.x, b.y, smoothstep(1.7, 4.2, max(tx.x, tx.y))); c = mix(c, (vec3(max(max(E.r, E.g), E.b)) + uSelf * b.z) * uTint, uBlank);
      vec3 W = vec3(vW.x, abs(vW.y), vW.z); float f = airAmount(W, uEye); c = mix(c, airColour(W, uEye), f);
      gl_FragColor = vec4(c, a.a * uFade); }` });
  m.userData.plate = p; return m;
}
// Stand a plate in the world. face: 0 keeps it parallel to the picture, 1 turns it toward the lens.
export function stand(mat, x, y, z, { s = 1, flip = 1, shade = 1, face = 0, seed = Math.abs(Math.sin(x * 12.9 + z * 78.2)) } = {}) {
  const g = new THREE.InstancedBufferGeometry(), p = mat.userData.plate, A = new THREE.InstancedBufferAttribute(new Float32Array([x, y, z, s]), 4), B = new THREE.InstancedBufferAttribute(new Float32Array([flip, shade, face, seed]), 4);
  if (p && p.uv) { g.setAttribute('position', p.pos); g.setAttribute('uv', p.uv); g.setIndex(p.idx); } else { g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2)); g.setIndex([0, 1, 2, 0, 2, 3]); }
  g.setAttribute('iP', A); g.setAttribute('iQ', B); g.instanceCount = 1;
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.userData.at = V3(x, y, z); m.userData.set = (nx, ny, nz, ns = s, nf = flip, nsh = shade, nface = face) => { A.setXYZW(0, nx, ny, nz, ns); B.setXYZW(0, nf, nsh, nface, seed); A.needsUpdate = B.needsUpdate = true; m.userData.at.set(nx, ny, nz); }; return m;
}

/* ---------- solids: the 3D half ---------- */
// Cuts follow slices through the object, the way an engraver wraps lines around a form.
export function solidMaterial(o = {}) {
  return new THREE.ShaderMaterial({ side: o.side ?? THREE.DoubleSide, transparent: !!o.transparent, uniforms: { ...U, uCol: { value: o.col ?? V3(0.8, 0.8, 0.8) }, uDir1: { value: (o.dir ?? V3(0, 1, 0.25)).clone().normalize() }, uDir2: { value: (o.dir2 ?? V3(1, 0.3, 0)).clone().normalize() }, uLine: { value: o.line ?? 26 }, uGloss: { value: o.gloss ?? 0 }, uGrain: { value: o.grain ?? 0.5 }, uGlow: { value: o.glow ?? V3() }, uRim: { value: o.rim ?? 1 }, uUseUv: { value: o.uvLine ?? 0 }, uSeam: { value: o.seam ?? 0 }, uUvM: { value: o.uvUnit ?? 1 }, uFade: { value: 1 } },
    vertexShader: /* glsl */`varying vec3 vW, vN, vO; varying vec2 vUv; varying vec3 vC;
    #ifdef USE_INSTANCING_COLOR
    #endif
    void main(){ vUv = uv; vec4 o = vec4(position, 1.); vec3 n = normal; 
    #ifdef USE_INSTANCING
      vO = position + vec3(instanceMatrix[3][0], 0., instanceMatrix[3][2]); o = instanceMatrix * o; n = mat3(instanceMatrix) * n;
    #else
      vO = position;
    #endif
    #ifdef USE_COLOR
      vC = color;
    #else
      vC = vec3(1.);
    #endif
      vec4 w = modelMatrix * o; vW = w.xyz; vN = normalize(mat3(modelMatrix) * n); gl_Position = projectionMatrix * viewMatrix * w; }`,
    vertexColors: !!o.vertexColors,
    fragmentShader: /* glsl */`precision highp float; uniform vec3 uEye, uAmb, uCol, uDir1, uDir2, uGlow, uFillDir, uFillCol; uniform float uPxM, uUvM, uMirror, uLine, uGloss, uGrain, uRim, uUseUv, uSeam, uFade; varying vec3 vW, vN, vO, vC; varying vec2 vUv; ${NOISE}${ENGRAVE}${AIR}${LIGHTS}${INK}
    void main(){ ${CLIP} vec3 n = normalize(vN), v = normalize(uEye - vW); if (dot(n, v) < 0.) n = -n;
      vec3 o = vO; float g = vnoise(vec2(dot(o, uDir2) * 3., dot(o, uDir1) * 22.)); float alb = mix(1., .55 + .9 * g, uGrain); vec3 up = vec3(0., uMirror > .5 ? -1. : 1., 0.);
      vec3 h = normalize(uMoonDir + v); float rim = pow(1. - max(dot(n, v), 0.), 3.) * max(dot(n, uMoonDir) + .35, 0.) * uRim;
      vec3 E = uMoonCol * (max(dot(n, uMoonDir), 0.) * .75 + rim * 1.3 + pow(max(dot(n, h), 0.), 60.) * uGloss * 3. + max(dot(n, up), 0.) * .12) + lampLight(vW, n, .12) + uFlashCol * max(dot(n, uFlashDir) * .85 + .15, 0.) + uFillCol * max(dot(n, vec3(uFillDir.x, uMirror > .5 ? -uFillDir.y : uFillDir.y, uFillDir.z)), 0.) + uAmb * (.7 + .3 * dot(n, up));
      if (uGloss > 0.) for (int i = 0; i < 4; i++) { if (uLampPos[i].w <= 0.) continue; vec3 l = uLampPos[i].xyz - vW; float r = length(l); E += uLampCol[i] * uLampPos[i].w / (uLampPos[i].w * .25 + r * r) * pow(max(dot(n, normalize(l / r + v)), 0.), 40.) * uGloss * 2.5; }
      E *= uCol * vC * alb; float wob = (vnoise(o.xz * 2.3 + o.y) - .5) * .9;
      float a1 = uUseUv > .5 ? vUv.y : dot(o, uDir1), a2 = uUseUv > .5 ? vUv.x : dot(o, uDir2); float dist = distance(uEye, vW), lv = log2(clamp(uPxM * uUvM / max(dist, .05) / (uLine * 7.), .03, 16.)), l0 = floor(lv), lf = smoothstep(.25, .75, lv - l0); float f0 = uLine * exp2(l0), f1 = f0 * 2.;
      if (uSeam > 0.) E *= smoothstep(0., .09, tri(vUv.y * uSeam + .5)) * .9 + .1;
      vec3 c = mix(ink(E, tri(a1 * f0 + wob), tri(a2 * f0 * .8 + wob)), ink(E, tri(a1 * f1 + wob), tri(a2 * f1 * .8 + wob)), lf) + uGlow; vec3 W = vec3(vW.x, abs(vW.y), vW.z); c = mix(c, airColour(W, uEye), airAmount(W, uEye)); gl_FragColor = vec4(c, uFade); }` });
}

/* ---------- sky ---------- */
export function makeSky() {
  const m = new THREE.ShaderMaterial({ depthWrite: false, depthTest: false, uniforms: { ...U, uTop: { value: V3(0.004, 0.008, 0.008) }, uHor: { value: V3(0.05, 0.08, 0.07) }, uMoon: { value: new THREE.Vector4(0, 0.2, -1, 0.045) }, uMoonB: { value: 1 }, uCloud: { value: new THREE.Vector4(0.5, 0.6, 0, 0) }, uStars: { value: 0.3 }, uInv: { value: new THREE.Matrix4() }, uSkyLines: { value: 1 }, uHaze: { value: 0 } },
    vertexShader: `uniform mat4 uInv; varying vec3 vD; void main(){ gl_Position = vec4(position.xy, 1., 1.); vec4 a = uInv * vec4(position.xy, 1., 1.); vD = a.xyz / a.w; }`,
    fragmentShader: /* glsl */`precision highp float; varying vec3 vD; uniform vec3 uTop, uHor, uEye; uniform vec4 uMoon, uCloud; uniform float uMoonB, uTime, uStars, uMirror, uSkyLines, uHaze; uniform vec2 uRes; ${NOISE}${ENGRAVE}${AIR}${INK}
    void main(){ vec3 d = normalize(vD - uEye); if (uMirror > .5) d.y = -d.y; float y = max(d.y, 0.); vec3 c = mix(uHor, uTop, pow(clamp(y * 1.7, 0., 1.), .55));
      vec3 M = normalize(uMoon.xyz); float cs = dot(d, M), an = acos(clamp(cs, -1., 1.)); 
      vec2 q = vec2(atan(d.x, -d.z) * 2.2, y * 5.5); float cl = fbm(q * vec2(1.1, 1.6) + vec2(uTime * .008 + uCloud.z, 0.)) * .65 + fbm(q * vec2(3.4, 5.) - vec2(uTime * .012, 2.)) * .35; cl = smoothstep(1. - uCloud.x, 1.35 - uCloud.x * .6, cl);
      float halo = exp(-an * 5.) * .8 + exp(-an * 18.) * 1.1; float lit = halo * (.5 + cl * 1.6) + cl * uCloud.y * .12;
      vec3 mc = vec3(.86, .97, .88) * uMoonB; vec3 E = c + mc * lit * .36;
      float disc = smoothstep(uMoon.w * 1.03, uMoon.w * .97, an); vec2 mp = vec2(d.x - M.x, d.y - M.y) / uMoon.w; float mare = fbm(mp * 1.7 + 3.) * .5 + .5 * fbm(mp * 4. + 1.);
      float L = max(max(E.r, E.g), E.b); float sp = 7.; float yy = gl_FragCoord.y * 1080. / uRes.y; float c1 = tri(yy / sp + (cl - .5) * 1.6 + (vnoise(vec2(gl_FragCoord.x * 1080. / uRes.y * .012, yy * .02)) - .5) * 1.2);
      float k = cut(min(1., L * 1.7), c1, 0.); E = mix(E, E * (.80 + .62 * k), uSkyLines);
      E = mix(E, mc * (.92 - .50 * smoothstep(.40, .62, mare) - .10 * tri(yy / 5. + mare * 3.)) * (1. - cl * .55), disc);
      vec2 sg = floor(q * 60.); float st = step(.9965, h21(sg)) * smoothstep(.35, .0, length(fract(q * 60.) - .5)); E += st * uStars * (1. - cl) * smoothstep(.05, .3, y) * (1. - disc) * (1. - min(halo * 2., 1.));
      E = mix(E, airColour(uEye + d, uEye), uHaze * exp(-y * 5.));
      E = mix(E, vec3(.80, .765, .66) * (.80 + .2 * k) , uDay);
      gl_FragColor = vec4(E, 1.); }` });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); const s = new THREE.Mesh(g, m); s.frustumCulled = false; s.renderOrder = -1000; return s;
}

/* ---------- water ---------- */
export function makeWater(size = 600) {
  const m = new THREE.ShaderMaterial({ uniforms: { ...U, tR: { value: null }, uRip: { value: 0.5 }, uDeep: { value: V3(0.002, 0.005, 0.005) }, uFlow: { value: new THREE.Vector2(0, 0.12) }, uDrops: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, -1, 0)) }, uSheen: { value: 1 }, uWLines: { value: 1 } },
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */`precision highp float; varying vec3 vW; uniform sampler2D tR; uniform vec2 uRes, uFlow; uniform vec3 uEye, uDeep; uniform float uTime, uRip, uSheen, uWLines; uniform vec4 uDrops[8]; ${NOISE}${ENGRAVE}${AIR}${LIGHTS}${INK}
    vec2 grad(vec2 p){ float e = .11, a = vnoise(p); return vec2(vnoise(p + vec2(e, 0.)) - a, vnoise(p + vec2(0., e)) - a) / e; }
    void main(){ vec2 s = gl_FragCoord.xy / uRes; vec3 v = uEye - vW; float d = length(v); v /= d; vec2 q = vW.xz - uFlow * uTime;
      float fade = 1. / (1. + d * .045); vec2 g = grad(q * vec2(.55, .9) + uTime * .11) * .55 + grad(q * vec2(1.5, 2.3) - uTime * vec2(.17, -.13)) * .33 * fade + grad(q * vec2(4.2, 6.1) + uTime * .3) * .16 * fade * fade; g *= uRip;
      for (int i = 0; i < 8; i++) { vec4 D = uDrops[i]; if (D.w <= 0. || D.z < 0.) continue; vec2 r = vW.xz - D.xy; float l = length(r), R = D.z * .75, w = l - R; g += r / max(l, .05) * sin(w * 16.) * exp(-w * w * 5.) * D.w * exp(-D.z * .8) * smoothstep(0., .2, l); }
      vec2 o = vec2(g.x * .055, g.y * .16) * clamp(6. / d + .25, .25, 1.4); vec2 ru = clamp(s + o, vec2(.002), vec2(.998)); vec3 R = texture2D(tR, ru).rgb * .62 + texture2D(tR, clamp(s + o * 1.9 + vec2(0., .004), vec2(.002), vec2(.998))).rgb * .38;
      float fr = mix(.22, .92, pow(1. - max(v.y, 0.), 3.5)); float mr = max(max(R.r, R.g), R.b); R *= 1. / (1. + mr * .85); float chop = smoothstep(-.28, .42, g.y + (vnoise(q * vec2(1.1, 5.)) - .5) * .9); R *= mix(1., .25 + 1.05 * chop, smoothstep(.12, .5, mr)); vec3 E = R * fr * uSheen + uDeep;
      vec3 n = normalize(vec3(-g.x * .5, 1., -g.y * .5)); vec3 h = normalize(uMoonDir + v); E += uMoonCol * pow(max(dot(n, h), 0.), 420.) * .22; for (int i = 0; i < 4; i++) { if (uLampPos[i].w <= 0.) continue; vec3 l = uLampPos[i].xyz - vW; float r = length(l); E += uLampCol[i] * uLampPos[i].w / (uLampPos[i].w * .25 + r * r) * (pow(max(dot(n, normalize(l / r + v)), 0.), 90.) * .9 + .012); }
      E += uFlashCol * .05 * fr;
      float hz = max(uEye.y, .05) * 1080. / d; float ph = 46. * log(1. + hz / 120. * 1.6) ; float c1 = tri(ph + g.y * 1.9 + g.x * .7 + (vnoise(vec2(vW.x * 1.3, vW.z * .5)) - .5) * .9);
      float L = 1. - exp(-max(max(E.r, E.g), E.b) * 1.5); float k = cut(min(1., L * 1.15), c1, 0.); vec3 c = mix(E, E * (.42 + 1.15 * k), uWLines * .85);
      c = mix(c, mix(vec3(.80, .765, .66) * .93, vec3(.12, .115, .11), clamp((1. - L * 1.25) * (1. - k) , 0., 1.)), uDay);
      c = mix(c, airColour(vW, uEye), airAmount(vW, uEye)); gl_FragColor = vec4(c, 1.); }` });
  m.uniforms.uDay = { value: 0 }; const p = new THREE.Mesh(new THREE.PlaneGeometry(size, size), m); p.rotation.x = -Math.PI / 2; p.renderOrder = -500; return p;
}

/* ---------- mist ---------- */
export function mistMaterial(o = {}) {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...U, uDen: { value: o.density ?? 0.5 }, uScale: { value: o.scale ?? 0.06 }, uSpeed: { value: o.speed ?? 0.3 }, uGain: { value: o.gain ?? 1 }, uSeed: { value: o.seed ?? 0 } },
    vertexShader: `attribute vec4 iP; attribute vec4 iQ; uniform vec3 uRight; varying vec2 u; varying vec3 vW; varying float vX; void main(){ u = uv; vec2 q = vec2((uv.x - .5) * iQ.x, uv.y * iQ.y); vec4 w = modelMatrix * vec4(iP.xyz + vec3(0., q.y, 0.), 1.); w.xyz += uRight * q.x; vX = q.x + iP.w * 100.; vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */`precision highp float; varying vec2 u; varying vec3 vW; varying float vX; uniform vec3 uEye; uniform float uTime, uDen, uScale, uSpeed, uGain, uSeed, uMirror; ${NOISE}${AIR}${LIGHTS}
    void main(){ ${CLIP} float n = fbm(vec2(vX * uScale + uTime * uSpeed * uScale + uSeed, u.y * 2.2 - uTime * .015)); float a = smoothstep(.32, .85, n) * smoothstep(0., .16, u.x) * smoothstep(1., .84, u.x) * pow(1. - u.y, 1.35) * smoothstep(-.02, .10, u.y + .06) * uDen; a *= smoothstep(1.5, 7., distance(vW, uEye));
      vec3 c = airColour(vec3(vW.x, abs(vW.y), vW.z), uEye) * uGain + lampLight(vW, normalize(uEye - vW), .9) * .10 + uFlashCol * .30; gl_FragColor = vec4(c, a); }` });
}
export function mist(mat, x, y, z, w, h) { const g = new THREE.BufferGeometry(), rep = (v) => new THREE.BufferAttribute(new Float32Array(Array.from({ length: 4 }, () => v).flat()), 4); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2)); g.setAttribute('iP', rep([x, y, z, Math.abs(Math.sin(x * 3.1 + z * 7.7))])); g.setAttribute('iQ', rep([w, h, 0, 0])); g.setIndex([0, 1, 2, 0, 2, 3]); const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.userData.at = V3(x, y, z); return m; }

/* ---------- a flame and the air it lights ---------- */
export function glowMaterial() {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...U, uC: { value: V3(1, 0.6, 0.25) }, uK: { value: new THREE.Vector4(0.05, 1, 1, 0) } },
    vertexShader: `uniform vec4 uK; varying vec2 q; varying vec3 vW; void main(){ q = position.xy * 2.; vec4 w = modelMatrix * vec4(0., 0., 0., 1.); vW = w.xyz; vec4 e = viewMatrix * w; e.xy += position.xy * 2. * uK.y; gl_Position = projectionMatrix * e; }`,
    fragmentShader: /* glsl */`precision highp float; varying vec2 q; varying vec3 vW; uniform vec3 uC, uEye; uniform vec4 uK; ${AIR} void main(){ float r = length(q); if (r > 1.) discard; float a = pow(1. - r, 3.) * .55 + exp(-r * r * 60.) * .8; float f = airAmount(vec3(vW.x, abs(vW.y), vW.z), uEye); gl_FragColor = vec4(uC * a * uK.z * (1. - f * .6), 1.); }` });
}
export const glow = (mat) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat); m.frustumCulled = false; m.renderOrder = 50; return m; };

/* ---------- the press: from light to print ---------- */
const FSQ = (() => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); return g; })();
const pass = (frag, uniforms) => { const m = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms, vertexShader: 'varying vec2 u; void main(){ u = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'precision highp float; varying vec2 u;' + frag }); const q = new THREE.Mesh(FSQ, m); q.frustumCulled = false; const s = new THREE.Scene(); s.add(q); return { s, m }; };

export class Press {
  constructor(canvas, w, h, { samples = 4, mirrorScale = 0.5 } = {}) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' }); this.gl.setPixelRatio(1); this.gl.setSize(w, h, false); this.gl.outputColorSpace = THREE.LinearSRGBColorSpace; this.gl.autoClear = false; this.gl.info.autoReset = false;
    this.w = w; this.h = h; const o = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true };
    this.main = new THREE.WebGLRenderTarget(w, h, { ...o, samples }); this.mir = new THREE.WebGLRenderTarget(Math.round(w * mirrorScale), Math.round(h * mirrorScale), { ...o }); this.cam1 = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.bl = []; let bw = w >> 1, bh = h >> 1; for (let i = 0; i < 5; i++) { this.bl.push(new THREE.WebGLRenderTarget(bw, bh, { ...o, depthBuffer: false })); bw = Math.max(2, bw >> 1); bh = Math.max(2, bh >> 1); }
    this.down = pass(`uniform sampler2D t; uniform vec2 px; uniform float first; void main(){ vec3 c = texture2D(t, u).rgb * .25; for (int i = 0; i < 4; i++) { vec2 o = vec2(float(i & 1) * 2. - 1., float(i >> 1) * 2. - 1.); c += texture2D(t, u + o * px).rgb * .1875; } if (first > .5) { float m = max(max(c.r, c.g), c.b); c *= smoothstep(.55, 1.9, m); c = min(c, vec3(6.)); } gl_FragColor = vec4(c, 1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
    this.up = pass(`uniform sampler2D t; uniform vec2 px; void main(){ vec3 c = vec3(0.); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { float w = (x == 0 ? 2. : 1.) * (y == 0 ? 2. : 1.); c += texture2D(t, u + vec2(x, y) * px).rgb * w; } gl_FragColor = vec4(c / 16., 1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() } }); this.up.m.blending = THREE.AdditiveBlending; this.up.m.transparent = true;
    this.fin = pass(/* glsl */`uniform sampler2D t, tB, tT; uniform vec2 uRes; uniform float uFrame, uBloom, uExp, uVig, uGrain, uFadeK, uText, uSat, uDayK, uBurn; uniform vec3 uLift, uGainC, uFadeC; ${NOISE}
      vec3 film(vec3 x){ x = max(x, 0.); return (x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14); }
      void main(){ vec2 q = u - .5; float r2 = dot(q * vec2(1., .82), q * vec2(1., .82)); vec2 ca = q * r2 * .0045;
        vec3 c = vec3(texture2D(t, u + ca).r, texture2D(t, u).g, texture2D(t, u - ca).b); vec3 b = texture2D(tB, u).rgb; c += b * uBloom;
        c *= uExp; c *= mix(1., smoothstep(.62, .06, r2), uVig); c = c * uGainC + uLift * (1. - min(c, 1.)); float g = dot(c, vec3(.3, .59, .11)); c = mix(vec3(g), c, uSat); c = film(c * .9); float lum = dot(c, vec3(.3, .59, .11)); c = mix(c, c * mix(vec3(.93, 1.02, 1.03), vec3(1.05, 1., .90), smoothstep(.10, .62, lum)), .8);
        c = pow(clamp(c, 0., 1.), vec3(1. / 2.2)); vec2 px = u * uRes * (1080. / uRes.y);
        float fib = fbm2(px * vec2(.035, .33)) * .5 + fbm2(px * vec2(.31, .04) + 9.) * .5 - .5; float gr = h21(floor(px * .75) + floor(uFrame * .5) * 7.13) - .5; float mid = smoothstep(.0, .35, g) ;
        c += (gr * .055 * uGrain) * (.35 + .65 * mid) + fib * .05 * mid * uGrain; 
        c = mix(uFadeC, c, uFadeK); vec4 T = texture2D(tT, u); c = c * (1. - T.a * uText) + T.rgb * uText; gl_FragColor = vec4(c, 1.); }`,
      { t: { value: this.main.texture }, tB: { value: this.bl[0].texture }, tT: { value: null }, uRes: { value: new THREE.Vector2(w, h) }, uFrame: { value: 0 }, uBloom: { value: 0.55 }, uExp: { value: 1 }, uVig: { value: 0.85 }, uGrain: { value: 1 }, uFadeK: { value: 1 }, uFadeC: { value: V3() }, uText: { value: 1 }, uSat: { value: 1 }, uDayK: { value: 0 }, uBurn: { value: 0 }, uLift: { value: V3(0.004, 0.007, 0.0065) }, uGainC: { value: V3(1, 1, 1) } });
    U.uRes.value.set(w, h); this.vp = new THREE.Matrix4();
  }
  mirror(k) { const w = Math.round(this.w * k), h = Math.round(this.h * k); if (this.mir.width !== w) this.mir.setSize(w, h); }
  // root holds everything that has a reflection; the sky and the water stand outside it.
  // userData.only: 1 stands above the water and has no reflection, 2 is there in the reflection alone.
  draw(scene, root, cam, { sky, water, text }) {
    const only = []; root.traverse((o) => { if (o.userData.only) only.push([o, o.visible]); }); const side = (k) => only.forEach(([o, v]) => { o.visible = v && o.userData.only === k; });
    const gl = this.gl; cam.updateMatrixWorld(); cam.updateProjectionMatrix(); const e = cam.matrixWorld.elements; U.uEye.value.setFromMatrixPosition(cam.matrixWorld); U.uFwd.value.set(-e[8], -e[9], -e[10]).normalize(); U.uRight.value.set(e[10], 0, -e[8]).normalize(); U.uPxM.value = cam.projectionMatrix.elements[5] * 540;
    this.vp.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse); if (sky) sky.material.uniforms.uInv.value.copy(this.vp);
    if (water && water.visible) { const w = water.visible; water.visible = false; U.uMirror.value = 1; root.scale.y = -1; const flipY = (v) => { v.y = -v.y; }; const turn = [U.uMoonDir.value, U.uFlashDir.value, U.uGlowDir.value]; for (const l of LAMPS) turn.push(...l); turn.forEach(flipY); root.updateMatrixWorld(true); U.uRes.value.set(this.mir.width, this.mir.height); gl.setRenderTarget(this.mir); gl.clear(); side(2); const back = water.userData.below?.(U); gl.render(scene, cam); back?.(); turn.forEach(flipY); root.scale.y = 1; root.updateMatrixWorld(true); U.uMirror.value = 0; water.visible = w; water.material.uniforms.tR.value = this.mir.texture; U.uRes.value.set(this.w, this.h); }
    gl.setRenderTarget(this.main); gl.clear(); side(1); gl.render(scene, cam); only.forEach(([o, v]) => { o.visible = v; });
    let src = this.main; this.bl.forEach((b, i) => { this.down.m.uniforms.t.value = src.texture; this.down.m.uniforms.px.value.set(1 / src.width, 1 / src.height); this.down.m.uniforms.first.value = i ? 0 : 1; gl.setRenderTarget(b); gl.render(this.down.s, this.cam1); src = b; });
    for (let i = this.bl.length - 1; i > 0; i--) { this.up.m.uniforms.t.value = this.bl[i].texture; this.up.m.uniforms.px.value.set(1 / this.bl[i].width, 1 / this.bl[i].height); gl.setRenderTarget(this.bl[i - 1]); gl.render(this.up.s, this.cam1); }
    this.fin.m.uniforms.tT.value = text || this.blank(); gl.setRenderTarget(null); gl.render(this.fin.s, this.cam1);
  }
  blank() { return this._b || (this._b = (() => { const t = new THREE.DataTexture(new Uint8Array(4), 1, 1); t.needsUpdate = true; return t; })()); }
}

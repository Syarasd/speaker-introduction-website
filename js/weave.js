// The cloth as real thread: a patch of weave on exactly the same lattice as the texture, which parts to let the camera through.
import * as THREE from 'three';
import { pbr, col, PITCH, YARN, CLOTH_K } from './surface.js';

const CELL = [-21, 31];                                    // the corner between four threads that we pass through
const map = (u, v) => { const x = u * PITCH, y = v * PITCH, t = Math.hypot(x, y) || 1e-6, s = Math.sin(t) / t; return new THREE.Vector3(x * s, y * s, Math.cos(t)); };
export const DOOR = map(CELL[0], CELL[1]);

export function buildWeave(small) {
  const n = small ? 22 : 30, L = small ? 260 : 420, rad = small ? 8 : 13, P = PITCH.toFixed(5);
  // One thread: x along it in cells from the door (finest where the camera ends up), y the angle round it.
  const pos = [], idx = [];
  for (let i = 0; i <= L; i++) { const s = i / L * 2 - 1, x = n * Math.sign(s) * (0.25 * Math.abs(s) + 0.75 * Math.abs(s) ** 2.2); for (let j = 0; j <= rad; j++) pos.push(x, (j / rad) * Math.PI * 2, 0); }
  for (let i = 0; i < L; i++) for (let j = 0; j < rad; j++) { const a = i * (rad + 1) + j, b = a + 1, c = a + rad + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).fill(0.577), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.setIndex(idx);
  // nearest threads first, so that far ones can be left out once they are off screen
  const id = []; for (let k = 0; k < n; k++) for (const o of [0, 1]) id.push(k, o, -k - 1, o);
  g.setAttribute('aT', new THREE.InstancedBufferAttribute(new Float32Array(id), 2)); const all = g.instanceCount = id.length / 2;

  const u = { uPart: { value: 0 }, uGlow: { value: 0 }, uHum: { value: 0 }, uCell: { value: new THREE.Vector2(...CELL) }, uR: { value: n } };
  const m = pbr({ color: 0xffffff, roughness: 0.80, metalness: 0, specularIntensity: 0.35, sheen: 1, sheenRoughness: 0.5, sheenColor: col('#1d1d1b'), side: THREE.DoubleSide, envMapIntensity: 0.27 }, {
    key: 'threads', uniforms: u,
    vpars: `attribute vec2 aT; uniform vec2 uCell; uniform float uPart, uHum, uTime, uR; varying vec4 vT; varying vec3 vOut, vTg; varying float vR; ${YARN}
      vec3 onBall(vec2 c){ vec2 p = c * ${P}; float t = max(length(p), 1e-6); float s = sin(t) / t; return vec3(p * s, cos(t)); }
      // Centre line of a thread, in cells from the door. It parts around the opening like grass.
      vec3 line(float l, vec2 t, float id){
        float d = t.x + .5, al = mod(l + (t.y < .5 ? uCell.x : uCell.y), 32.), sg = d < 0. ? -1. : 1.;
        float push = uPart * exp(-d * d * .10) * exp(-l * l * .085) * (1.9 / (1. + .35 * abs(d))) + uHum * .05 * exp(-l * l * .02) * sin(uTime * 26. + t.x * 1.7 + t.y * 2.);
        float ac = d + stray(al, id, t.y) + sg * push; vec2 c = t.y < .5 ? vec2(l, ac) : vec2(ac, l);
        return onBall(c + uCell) * (1. + (rise(al, id, t.y) - .22) * ${P}); }`,
    vert: `float id = mod(aT.x + (aT.y < .5 ? uCell.y : uCell.x), 32.); vec3 A = line(position.x - .02, aT, id), B = line(position.x + .02, aT, id); vec3 tg = normalize(B - A), up = normalize(A), side = normalize(cross(tg, up)); up = cross(side, tg); A = (A + B) * .5;
      float fat = girth(mod(position.x + (aT.y < .5 ? uCell.x : uCell.y), 32.), id, aT.y), ca = cos(position.y), sa = sin(position.y);
      vec3 nn = normalize(side * ca * .8 + up * sa); vec3 q = A + (side * ca * .455 + up * sa * .385) * fat * ${P};
      transformed = q; vP = q; vT = vec4(position.x, position.y, id, aT.y); vOut = up; vTg = tg; vR = length(vec2(position.x, aT.x)) / uR;
      objectNormal = nn; vNormal = normalize(normalMatrix * nn);`,
    pars: `varying vec4 vT; varying vec3 vOut, vTg; varying float vR; uniform float uGlow, uHum; uniform vec2 uCell; ${YARN}`,
    color: `if (vR > 1.) discard; vec2 yq = vec2(mod(vT.x + (vT.w < .5 ? uCell.x : uCell.y), 32.), vT.y / 6.2831853); float yk = vT.z + vT.w * 40., yw = fwidth(vT.x) + fwidth(vT.y) * .4;
      vec3 y0 = yarn(yq, yw, yk); float gapAO = deep((length(vP) - 1.) / ${P} + .22);
      diffuseColor.rgb = vec3(.198, .192, .176) * shade(y0, vT.z, vT.w) * ${CLOTH_K.toFixed(2)} * mix(.08, 1., gapAO);`,
    normal: `float e1 = max(.006, yw * .7), e2 = max(.003, yw * .3); float hx = yarn(yq + vec2(e1, 0.), yw, yk).x - yarn(yq - vec2(e1, 0.), yw, yk).x, hy = yarn(yq + vec2(0., e2), yw, yk).x - yarn(yq - vec2(0., e2), yw, yk).x;
      vec3 tV = normalize(normalMatrix * vTg), bV = normalize(cross(normal, tV)); normal = normalize(normal - tV * clamp(hx / (2. * e1) * .11, -.9, .9) + bV * clamp(hy / (2. * e2 * 2.5) * .14, -.9, .9));`,
    // Light from inside grazes the inner face of every thread and catches in the loose fibres
    emis: `vec3 wn = inverseTransformDirection(normal, viewMatrix), wg = inverseTransformDirection(normalize(vNormal), viewMatrix); float inw = clamp(-dot(wn, vOut) * .62 - dot(wg, vOut) * .30 + .26, 0., 1.), rimv = pow(1. - abs(dot(normalize(vNormal), normalize(vViewPosition))), 3.);
      totalEmissiveRadiance += (vec3(1., .47, .15) * inw * inw * 1.1 + vec3(1., .62, .28) * rimv * .16) * uGlow * (.30 + .70 * y0.y) * (.45 + 1.1 * y0.z);`,
    end: 'outgoingLight *= mix(1., .35 + .65 * gapAO, .85 * (1. - uGlow * .6));',
  });
  m.onBeforeCompile = ((f) => (s, r) => { f(s, r); s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0., 0., 1.);').replace('#include <defaultnormal_vertex>', 'vec3 transformedNormal = normalMatrix * objectNormal;'); })(m.onBeforeCompile);
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = false; mesh.visible = false;
  return { mesh, u, reach: n, keep(cells) { g.instanceCount = Math.min(all, Math.ceil(cells + 3) * 4); } };
}

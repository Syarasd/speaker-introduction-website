// An espresso, to prove a point about balance.
import * as THREE from 'three';
import { pbr, col } from './surface.js';
import { revolve } from './speaker.js';

export function buildCup() {
  const root = new THREE.Group(), cup = new THREE.Group(), u = { uRip: { value: 0 } };
  const clay = pbr({ color: col('#ece2d0'), roughness: 0.36, metalness: 0, clearcoat: 0.55, clearcoatRoughness: 0.10, side: THREE.DoubleSide, envMapIntensity: 1.05 }, {
    key: 'clay', color: 'diffuseColor.rgb *= .97 + .03 * sin(vP.y * 90.);' });
  const coffee = pbr({ color: 0xffffff, roughness: 0.16, metalness: 0, clearcoat: 0.8, clearcoatRoughness: 0.05 }, {
    key: 'coffee', uniforms: u,
    pars: `uniform float uRip;
      float ch(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float cn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(ch(i), ch(i + vec2(1., 0.)), f.x), mix(ch(i + vec2(0., 1.)), ch(i + 1.), f.x), f.y); }`,
    color: `float cr = length(vP.xz), ca = atan(vP.z, vP.x); vec2 sw = vec2(ca * 1.6 + cr * 17., cr * 26.);
      float cm = cn(sw) * .55 + cn(vP.xz * 46. + 9.) * .30 + cn(vP.xz * 130.) * .22;
      diffuseColor.rgb = mix(vec3(.075, .026, .008), vec3(.40, .185, .060), smoothstep(.36, .74, cm + smoothstep(.20, .288, cr) * .42));`,
    // Rings that stand still in the cup, the way a shaken liquid does
    normal: `float k1 = 62., w1 = cos(uTime * 34.), w2 = sin(uTime * 21.); float sl = (sin(cr * k1) * w1 + .6 * sin(cr * 31. + 1.) * w2) * uRip;
      normal = normalize(normal + normalize(normalMatrix * vec3(vP.x, 0., vP.z) + 1e-5) * sl * .34);`,
  });
  const put = (g, m, p) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; p.add(o); return o; };
  const round = (pts, n = 5) => new THREE.SplineCurve(pts.map(([a, b]) => new THREE.Vector2(a, b))).getPoints(pts.length * n).map((v) => [Math.max(0, v.x), v.y]);
  put(revolve([[0.0, 0.004], [0.21, 0.004], ...round([[0.23, 0.0], [0.27, 0.018], [0.42, 0.048], [0.565, 0.092], [0.612, 0.116], [0.606, 0.125], [0.555, 0.108], [0.42, 0.068], [0.27, 0.038], [0.215, 0.030]]), [0, 0.030]], { segs: 120 }), clay, root);
  put(revolve([[0, 0.034], [0.150, 0.034], ...round([[0.158, 0.036], [0.176, 0.060], [0.224, 0.125], [0.268, 0.235], [0.295, 0.370], [0.309, 0.505], [0.313, 0.556], [0.306, 0.566], [0.296, 0.556], [0.286, 0.480], [0.268, 0.350], [0.230, 0.205], [0.150, 0.110]]), [0, 0.095]], { segs: 120 }), clay, cup);
  put(revolve([[0.2905, 0.478], [0, 0.478]], { segs: 72 }), coffee, cup);
  const path = new THREE.CatmullRomCurve3([[0.283, 0.455], [0.36, 0.478], [0.452, 0.452], [0.478, 0.360], [0.432, 0.262], [0.340, 0.212], [0.245, 0.200]].map(([x, y]) => new THREE.Vector3(x, y, 0)));
  const tube = new THREE.TubeGeometry(path, 60, 0.030, 14); { const a = tube.attributes.position; for (let i = 0; i < a.count; i++) a.setZ(i, a.getZ(i) * 1.5); tube.computeVertexNormals(); }
  put(tube, clay, cup); cup.rotation.y = -0.75; root.add(cup);
  root.visible = false; return { root, cup, u };
}

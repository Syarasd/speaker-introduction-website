// What is behind the cloth: a dark frame, a driver behind the cloth, and the motors that move the two side discs.
import * as THREE from 'three';
import { pbr, col } from './surface.js';
import { revolve, arc } from './speaker.js';

const R2D = Math.PI / 180;

export function buildCore(sp, small) {
  const root = new THREE.Group(), { M } = sp, u = { uCoal: { value: 0 }, uFire: { value: 0 } };
  const seg = small ? 72 : 128;
  const black = pbr({ color: col('#17130f'), roughness: 0.42, metalness: 0.85 }, { key: 'anod' });
  const paper = pbr({ color: col('#191614'), roughness: 0.9, metalness: 0, side: THREE.DoubleSide }, {
    key: 'cone', uniforms: u, pars: 'uniform float uFire;',
    color: 'float cr = length(vP.yz); diffuseColor.rgb *= .8 + .35 * sin(cr * 260.) * fade(fwidth(cr) * 260., .8, 2.4);',
    emis: 'totalEmissiveRadiance += vec3(1., .42, .12) * uFire * .05;',
  });
  const copper = pbr({ color: col('#d98a55'), roughness: 0.32, metalness: 1 }, {
    key: 'coil', uniforms: u, pars: 'uniform float uFire;',
    normal: 'float wx = vP.x * 420.; normal = normalize(normal + normalize(normalMatrix * vec3(1., 0., 0.)) * cos(wx) * .55 * fade(fwidth(wx), 1., 3.));',
    emis: 'totalEmissiveRadiance += vec3(1., .36, .08) * uFire * .7;',
  });
  const brass = M.ring;
  const put = (g, m, parent, cast = true) => { const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; o.frustumCulled = false; parent.add(o); return o; };
  const X = { axis: 'x', segs: seg };

  /* a driver, drawn along +X with its cone facing +X; r is the radius of the frame */
  const driver = (r, deep, withCone) => {
    const g = new THREE.Group(), s = (a) => a.map(([p, x]) => [p * r, x * r]);
    const mover = new THREE.Group(); g.add(mover);
    put(revolve(s([[0.88, 0.00], [0.90, 0.035], [1.0, 0.035], [1.0, -0.02], [0.93, -0.05]]).reverse(), X), brass, g);                           // front ring
    if (withCone) {
      put(revolve(s([[0.70, -0.02], ...Array.from({ length: 11 }, (_, i) => { const t = Math.PI * i / 10; return [0.80 - 0.10 * Math.cos(t), -0.02 + 0.075 * Math.sin(t)]; }), [0.90, -0.02]]).reverse(), X), M.rubber, mover);
      put(revolve(s([[0.70, -0.02], [0.62, -0.07], [0.46, -0.17], [0.30, -0.27], [0.20, -0.33]]).reverse(), X), paper, mover);
      put(revolve(s([[0.20, -0.33], [0.17, -0.16], [0.13, -0.09], [0.07, -0.055], [0, -0.045]]).reverse(), X), M.ring, g);                    // phase plug
    }
    put(revolve(s([[0.27, -0.30], [0.27, -0.58]]).reverse(), X), copper, mover);                                                               // voice coil
    // basket legs
    const leg = new THREE.BoxGeometry(0.075 * r, 0.50 * r * deep, 0.10 * r), legs = new THREE.InstancedMesh(leg, black, 8), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * Math.PI * 2, y = 0.74 * r; e.set(a, 0, 0); q.setFromEuler(e); const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -0.95); const v = new THREE.Vector3(-0.26 * r * deep - 0.03 * r, y, 0).applyQuaternion(q); m4.compose(v, q.clone().multiply(tilt), new THREE.Vector3(1, 1, 1)); legs.setMatrixAt(i, m4); }
    legs.castShadow = true; legs.frustumCulled = false; g.add(legs);
    // magnet: two steel plates around a black ring
    const b = -0.46 * deep;
    put(revolve(s([[0.27, b], [0.56, b], [0.58, b - 0.015], [0.58, b - 0.075], [0.56, b - 0.09], [0.27, b - 0.09]]).reverse(), X), brass, g);
    put(revolve(s([[0.30, b - 0.09], [0.66, b - 0.09], [0.69, b - 0.12], [0.69, b - 0.30], [0.66, b - 0.33], [0.30, b - 0.33]]).reverse(), X), black, g);
    put(revolve(s([[0.27, b - 0.33], [0.56, b - 0.33], [0.58, b - 0.345], [0.58, b - 0.42], [0.55, b - 0.44], [0.12, b - 0.44], [0.0, b - 0.44]]).reverse(), X), brass, g);
    return { g, mover };
  };

  const right = driver(0.40, 1.0, false), left = driver(0.40, 1.0, false), front = driver(0.44, 0.95, true);
  const dr = new THREE.Group(), dl = new THREE.Group(), df = new THREE.Group();
  right.g.position.x = 0.80; dr.add(right.g); left.g.position.x = 0.80; dl.rotation.y = Math.PI; dl.add(left.g);
  front.g.position.x = 0.80; df.rotation.y = -Math.PI / 2; df.add(front.g); root.add(dr, dl, df);

  /* the frame that carries the cloth: ribs like a globe */
  const ribs = new THREE.Group(); root.add(ribs);
  const rib = revolve([...arc(0.945, 36, -40, 30), ...arc(0.915, -40, 36, 30), [0.945 * Math.cos(36 * R2D), 0.945 * Math.sin(36 * R2D)]], { segs: 2, from: -0.013, to: 0.013 });
  for (let i = 0; i < 24; i++) { const a = (i + 0.5) / 24 * Math.PI * 2, near = Math.abs(Math.sin(a)); if (near > 0.80) continue; const o = put(rib, black, ribs); o.rotation.y = a; }
  for (const lat of [34, -38, 9, -9]) put(revolve([...arc(0.950, lat + 1.3, lat - 1.3, 2), ...arc(0.905, lat - 1.3, lat + 1.3, 2), arc(0.950, lat + 1.3, lat, 1)[0]], { segs: seg }), black, ribs);

  /* the coal: a soft light in the middle of everything */
  const coal = new THREE.PointLight(0xff8a3a, 0, 3.4, 1.7);
  const glowM = new THREE.ShaderMaterial({ uniforms: u, transparent: true, premultipliedAlpha: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 q; void main(){ q = position.xy; vec4 c = modelViewMatrix * vec4(0., 0., 0., 1.); c.xy += position.xy * 1.7; gl_Position = projectionMatrix * c; }',
    fragmentShader: 'varying vec2 q; uniform float uCoal; void main(){ float r = length(q); float a = .62 * exp(-r * r * 13.) + .30 * exp(-r * r * 4.2) - .0045; gl_FragColor = vec4(vec3(1., .43, .12) * max(a, 0.) * uCoal, 0.); }' });
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), glowM); glow.frustumCulled = false; glow.renderOrder = 5; root.add(glow);

  root.visible = false;
  return { root, u, coal, glow, right, left, front, dr, dl, df, ribs };
}

/* Wavefronts: thin circles that leave the metal, the cloth and the discs, each at its own pitch. */
export function buildWaves() {
  const N = 26, g = new THREE.RingGeometry(1, 1.0001, 200, 1), root = new THREE.Group(); root.visible = false;
  const ig = new THREE.InstancedBufferGeometry(); ig.index = g.index; ig.setAttribute('position', g.attributes.position); const k = []; 
  // voice, side, index
  const add = (v, side, n) => { for (let i = 0; i < n; i++) k.push(v, side, i); };
  add(0, 1, 7); add(0, -1, 7); add(1, 0, N); add(2, 1, 30); add(2, -1, 30);
  ig.setAttribute('aK', new THREE.InstancedBufferAttribute(new Float32Array(k), 3)); ig.instanceCount = k.length / 3;
  const u = { uT: { value: 0 }, uAmt: { value: new THREE.Vector3() }, uPull: { value: 0 }, tEcho: { value: null } };
  const m = new THREE.ShaderMaterial({ uniforms: u, transparent: true, premultipliedAlpha: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: `attribute vec3 aK; uniform float uT, uPull; uniform vec3 uAmt; uniform sampler2D tEcho; varying float a;
      void main(){ float v = aK.x, len = v < .5 ? .52 : (v < 1.5 ? .150 : .046), n = v < .5 ? 7. : (v < 1.5 ? ${N}. : 30.);
        float sp = v < .5 ? .55 : (v < 1.5 ? .30 : .16); float d = mod(aK.z * len + uT * sp, n * len), f = d / (n * len);
        float ang = atan(position.y, position.x), rr = length(position.xy) > 1.00005 ? 1. : 0.;
        vec3 p; vec3 c = vec3(cos(ang), sin(ang), 0.); float base = v < .5 ? .356 : (v < 1.5 ? .44 : .56);
        // a spreading cap: the circle grows and its plane moves off
        float open = v < .5 ? .62 : (v < 1.5 ? .55 : .70); float rad = base + d * open, off = (v < .5 ? .93 + uPull * .62 : (v < 1.5 ? .98 : .86 + uPull * .24)) + d * .80;
        float w = (v < .5 ? .0085 : (v < 1.5 ? .0042 : .0022)) * (1. + f); float r2 = rad + (rr - .5) * w;
        if (v > .5 && v < 1.5) p = vec3(c.x * r2, c.y * r2, off); else p = vec3(aK.y * off, c.y * r2, c.x * r2);
        // each circle is as bright as the sound was when it left
        vec3 ec = texture2D(tEcho, vec2(clamp(d / 3.4, 0., 1.), .5)).rgb; float amt = v < .5 ? uAmt.x * ec.r : (v < 1.5 ? uAmt.y * ec.g : uAmt.z * ec.b);
        a = amt * smoothstep(0., .05, f) * pow(1. - f, 1.3) * (v < .5 ? 1.5 : (v < 1.5 ? 1.0 : .85));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }`,
    fragmentShader: 'varying float a; void main(){ gl_FragColor = vec4(vec3(1., .56, .20) * a, 0.); }' });
  const mesh = new THREE.Mesh(ig, m); mesh.frustumCulled = false; mesh.renderOrder = 6; root.add(mesh);
  return { root, u };
}

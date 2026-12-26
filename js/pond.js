// A pool of liquid metal that really carries waves: the wave equation, solved on a grid, with the speaker standing in it.
import * as THREE from 'three';
import { G } from './stage.js';
import { pbr, col } from './surface.js';

export const SPAN = 9.6, LEVEL = -0.17;
const SHAPE = /* glsl */`
float solid(vec2 p){ vec2 q = pow(abs(p) + 1e-4, vec2(14.)); return mix(length(p) - .985, pow(q.x + q.y, 1. / 14.) - .87, uCube); }`;

export function buildPond(stage, small) {
  const N = small ? 256 : 400, r = stage.renderer, full = r.extensions.has('EXT_color_buffer_float') && r.extensions.has('OES_texture_float_linear');
  const rt = () => new THREE.WebGLRenderTarget(N, N, { type: full ? THREE.FloatType : THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  let a = rt(), b = rt();
  const s = { t: { value: null }, uCube: G.uCube, uPush: { value: 0 }, uDrop: { value: new THREE.Vector4(0, 0, 0, 1) } };
  const step = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms: s,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `precision highp float; varying vec2 vUv; uniform sampler2D t; uniform float uCube, uPush; uniform vec4 uDrop; ${SHAPE}
      const float S = ${SPAN.toFixed(2)}, N = ${N}.;
      // A wall hands the wave straight back: the slope across it is zero.
      float at(vec2 uv, float own){ return solid((uv - .5) * S) < 0. ? own : texture2D(t, uv).r; }
      void main(){ vec2 p = (vUv - .5) * S, e = vec2(1. / N, 0.); vec2 v = texture2D(t, vUv).rg; if (solid(p) < 0.) { gl_FragColor = vec4(0.); return; }
        float lap = at(vUv + e.xy, v.r) + at(vUv - e.xy, v.r) + at(vUv + e.yx, v.r) + at(vUv - e.yx, v.r) - 4. * v.r;
        float edge = max(abs(vUv.x - .5), abs(vUv.y - .5)), damp = .0016 + .10 * pow(smoothstep(.36, .5, edge), 2.);
        float n = v.r + (v.r - v.g) * (1. - damp) + .235 * lap;
        n += uPush * exp(-dot(p - vec2(0., 1.02), p - vec2(0., 1.02)) * 46.);
        n += uDrop.z * exp(-dot(p - uDrop.xy, p - uDrop.xy) * uDrop.w);
        gl_FragColor = vec4(clamp(n * .9996, -4., 4.), v.r, 0., 1.); }` });

  const u = { tWave: { value: null }, tMir: { value: null }, uMir: { value: new THREE.Matrix4() }, uWipeAt: { value: new THREE.Vector4(0, 0, 0, 0) }, uCalm: { value: new THREE.Vector4(0, 0, 1, 1) } };
  const m = pbr({ color: col('#efe2cd'), roughness: 0.10, metalness: 1 }, {
    key: 'pond', uniforms: u,
    defs: '#define ENV_HOOK(c, d, r) seen(d)\nvec3 seen(vec3 d);\n',
    pars: `uniform sampler2D tWave, tMir; uniform mat4 uMir; uniform float uCube; uniform vec4 uWipeAt, uCalm; float calm = 0.; ${SHAPE}      // calm: how close we are to the words
      // Slope of the surface through a cubic spline, so that reflections stay smooth between the points of the grid.
      vec2 slope(vec2 uv){ vec2 p = uv * ${N}. - .5, i = floor(p), f = p - i, g = 1. - f, s = vec2(0.); ivec2 o = ivec2(i) - 1; vec2 w[4], d[4];
        w[0] = g * g * g / 6.; w[1] = (4. - 6. * f * f + 3. * f * f * f) / 6.; w[2] = (4. - 6. * g * g + 3. * g * g * g) / 6.; w[3] = f * f * f / 6.;
        d[0] = -g * g * .5; d[1] = (3. * f * f - 4. * f) * .5; d[2] = -(3. * g * g - 4. * g) * .5; d[3] = f * f * .5;
        for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) { float v = texelFetch(tWave, o + ivec2(x, y), 0).r; s += v * vec2(d[x].x * w[y].y, w[x].x * d[y].y); } return s; }
      float pane(vec2 q, vec2 h, float s){ vec2 a = smoothstep(h + s, h - s, abs(q)); return a.x * a.y; }
      // Above the pool: a pale ceiling with a skylight in it, darker walls all round.
      vec3 roof(vec3 p, vec3 d){
        float up = max(d.y, .03); vec2 q = p.xz + d.xz / up * 9.; q -= vec2(3.6, -2.9); q = mat2(.956, -.292, .292, .956) * q; vec2 fq = fwidth(q); float so = min(max(fq.x, fq.y) * .8, 3.);   // soften what is squeezed together
        vec3 c = mix(vec3(.115, .080, .050), vec3(.60, .475, .335), smoothstep(.12, .74, d.y)); c *= 1. - .20 * smoothstep(2., 11., length(q));
        vec2 g = abs(fract(q / vec2(2.3, 2.9) + .5) - .5) * vec2(2.3, 2.9);                       // to the nearest glazing bar, from the middle of a pane
        float w = pane(q, vec2(3.36, 4.26), .10 + so), bar = (1. - (1. - smoothstep(.98 - so, 1.09 + so, g.x)) * (1. - smoothstep(1.28 - so, 1.39 + so, g.y))) * (1. - smoothstep(.25, 1.1, so) * .8);
        return mix(c, mix(vec3(2.5, 2.18, 1.74), c * .42, bar), w) + vec3(.55, .44, .30) * exp(-max(length(max(abs(q) - vec2(3.3, 4.2), 0.)), 0.) * 1.1) * (1. - w); }
      // Follow the reflected ray to the speaker, then look that point up in the mirror picture.
      vec3 seen(vec3 d){ d = normalize(vec3(d.x, max(d.y, .04), d.z)); vec3 c = roof(vP, d); float b = dot(vP, d), h = b * b - dot(vP, vP) + 1., t1 = h > 0. ? -b - sqrt(h) : -b;
        vec3 i = 1. / (abs(d) + 1e-5) * sign(d + 1e-7), n = i * vP, k = abs(i) * .87, a = -n - k, z = -n + k; float tn = max(max(a.x, a.y), a.z), tf = min(min(z.x, z.y), z.z), t2 = tn < tf && tn > 0. ? tn : -b;
        vec4 q = uMir * vec4(vP + d * max(mix(t1, t2, uCube), .001), 1.); vec2 s = q.xy / q.w * .5 + .5; vec4 r = texture2D(tMir, s); r *= step(0., s.x) * step(s.x, 1.) * step(0., s.y) * step(s.y, 1.);
        return c * (1. - r.a) + mix(r.rgb, c * r.a, calm * .72); }`,
    color: `if (uWipeAt.w > .5) { float rr = distance(gl_FragCoord.xy, uWipeAt.xy); if (uWipeAt.w < 1.5 ? rr > uWipeAt.z : rr < uWipeAt.z) discard; }
      vec2 pu = vP.xz / ${SPAN.toFixed(2)} + .5; float ed = max(abs(pu.x - .5), abs(pu.y - .5)), in1 = 1. - smoothstep(.40, .49, ed); vec2 sl = in1 > 0. ? slope(pu) * 2.5 : vec2(0.);
      calm = smoothstep(uCalm.y, uCalm.x, uCalm.w > .5 ? gl_FragCoord.y : gl_FragCoord.x); float sdw = solid(vP.xz); sl *= in1 * smoothstep(.0, .10, sdw) * mix(1., uCalm.z, calm) * 1.7;`,
    normal: `vec3 wn = normalize(vec3(-sl.x, 1., -sl.y)); normal = normalize((viewMatrix * vec4(wn, 0.)).xyz);`,
    end: 'outgoingLight *= 1. - .55 * exp(-max(sdw, 0.) * 9.);',
  });
  const g = new THREE.PlaneGeometry(90, 90); g.rotateX(-Math.PI / 2); g.translate(0, LEVEL, 0);
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.visible = false;
  let phase = 0, quiet = 1, env = 0, ring = 0;
  return { mesh, u, s,
    drop(x, z, k = 1) { s.uDrop.value.set(x, z, -0.55 * k, 60); quiet = 0; },
    get alive() { return quiet < 9; },
    // One frame. `beat` sets off a short train of ripples at the front of the speaker, `hum` a steady one.
    run(dt, beat, hum) {
      if (beat > 0.02) { if (env < 0.12) ring = 0; env = Math.max(env, beat); }
      quiet = env > 0.01 || hum > 0.01 ? 0 : quiet + dt; const n = Math.min(8, Math.max(2, Math.round(dt * 60 * (small ? 3 : 5))));
      for (let i = 0; i < n; i++) { phase += 0.21; ring += 0.17; env *= 0.981; s.uPush.value = env * 0.115 * Math.sin(ring) + hum * 0.055 * Math.sin(phase); s.t.value = a.texture; stage.blit(step, b); [a, b] = [b, a]; s.uDrop.value.z = 0; }
      u.tWave.value = a.texture;
    } };
}

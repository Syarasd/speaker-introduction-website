// Renders to an HDR buffer, adds screen-space ambient occlusion (soft contact shadows) and tone-maps to the screen.
import * as THREE from 'three';
const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
export class Pipeline {
  constructor(renderer, scene, camera) {
    this.r = renderer; this.scene = scene; this.camera = camera; this.ao = true;
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.qs = new THREE.Scene(); this.qs.add(this.quad); this.qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.main = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }); this.main.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.occ = new THREE.WebGLRenderTarget(4, 4, { type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    this.aoMat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { tD: { value: null }, iP: { value: new THREE.Matrix4() }, P: { value: new THREE.Matrix4() }, res: { value: new THREE.Vector2() } }, vertexShader: VS, fragmentShader: `
      uniform sampler2D tD; uniform mat4 iP, P; uniform vec2 res; varying vec2 vUv;
      vec3 pos(vec2 u) { float d = texture2D(tD, u).x; vec4 p = iP * vec4(vec3(u, d) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
      void main() { vec3 p = pos(vUv); if (-p.z > 330.0) { gl_FragColor = vec4(1.0); return; } vec2 e = 1.0 / res;
        vec3 l = pos(vUv - vec2(e.x, 0.0)), r = pos(vUv + vec2(e.x, 0.0)), b = pos(vUv - vec2(0.0, e.y)), t = pos(vUv + vec2(0.0, e.y));
        vec3 dx = abs(r.z - p.z) < abs(p.z - l.z) ? r - p : p - l, dy = abs(t.z - p.z) < abs(p.z - b.z) ? t - p : p - b; vec3 n = normalize(cross(dx, dy));
        float a0 = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831, occ = 0.0;
        for (int s = 0; s < 2; s++) { float R = s == 0 ? 0.45 : 2.0; float px = R * P[1][1] / -p.z * 0.5; px = min(px, 0.12); float sum = 0.0;
          for (int i = 0; i < 9; i++) { float k = (float(i) + 0.5) / 9.0, a = a0 + float(i) * 2.39996; vec2 o = vec2(cos(a), sin(a)) * sqrt(k) * px; o.x *= res.y / res.x; vec3 v = pos(vUv + o) - p; float d2 = dot(v, v), nv = dot(v, n) / sqrt(d2 + 1e-5); sum += max(0.0, nv - 0.09 - 0.0012 * -p.z) * smoothstep(R * R * 1.6, R * R * 0.2, d2); }
          occ += sum / 9.0 * (s == 0 ? 0.9 : 1.15); }
        gl_FragColor = vec4(vec3(clamp(1.0 - occ * 1.35, 0.0, 1.0)), 1.0); }` });
    this.out = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { tC: { value: null }, tA: { value: null }, tD: { value: null }, e: { value: new THREE.Vector2() }, k: { value: 1 }, near: { value: 0.1 }, far: { value: 100 } }, vertexShader: VS, fragmentShader: `
      uniform sampler2D tC, tA, tD; uniform vec2 e; uniform float k, near, far; varying vec2 vUv; float z(vec2 u) { float d = texture2D(tD, u).x; return near * far / (far - d * (far - near)); }
      void main() { vec4 c = texture2D(tC, vUv); if (k > 0.0) { float z0 = z(vUv), s = 0.0, w = 0.0; for (int j = -2; j <= 1; j++) for (int i = -2; i <= 1; i++) { vec2 u = vUv + (vec2(float(i), float(j)) + 0.5) * e; float q = max(0.0, 1.0 - abs(z(u) - z0) / (0.03 * z0 + 0.1)) + 0.001; s += texture2D(tA, u).r * q; w += q; } float a = mix(1.0, s / w, k); c.rgb *= mix(vec3(a), vec3(1.0), 0.0) ; }
        gl_FragColor = vec4(c.rgb, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
  }
  setSize(w, h) { const p = this.r.getPixelRatio(), W = Math.max(2, Math.floor(w * p)), H2 = Math.max(2, Math.floor(h * p)); this.main.setSize(W, H2); this.occ.setSize(Math.ceil(W * this.scale), Math.ceil(H2 * this.scale)); }
  scale = 0.5;
  render() {
    const { r, camera: c } = this; r.setRenderTarget(this.main); r.render(this.scene, c); this.load = { ...r.info.render };
    if (this.ao) { const u = this.aoMat.uniforms; u.tD.value = this.main.depthTexture; u.iP.value.copy(c.projectionMatrixInverse); u.P.value.copy(c.projectionMatrix); u.res.value.set(this.occ.width, this.occ.height); this.quad.material = this.aoMat; r.setRenderTarget(this.occ); r.render(this.qs, this.qc); }
    const o = this.out.uniforms; o.tC.value = this.main.texture; o.tA.value = this.occ.texture; o.tD.value = this.main.depthTexture; o.e.value.set(1 / this.occ.width, 1 / this.occ.height); o.k.value = this.ao ? 1 : 0; o.near.value = c.near; o.far.value = c.far; this.quad.material = this.out; r.setRenderTarget(null); r.render(this.qs, this.qc);
  }
}

// Bahan dari pindaian foto (CC0, lihat ../scan.py): detail milimeter untuk mesin, dan tanah/batu untuk medan.
import * as T from 'three';

const LAP = ['paint', 'rust', 'steel', 'dirt', 'rubber', 'leather', 'plastic', 'fabric', 'tread', 'speckle'], TAN = ['dirt', 'trail', 'gravel', 'wall', 'rock'];
const U = { uDC: { value: null }, uDN: { value: null }, uRata: { value: [] } }, G = {};
export const bagi = { uTinggi: { value: null }, uKontak: { value: null }, uMesin: { value: new T.Matrix4() }, uGeser: { value: new T.Vector2() } };

export async function muatBahan(kecil, maju) {
  const info = await (await fetch('./model/detail/info.json')).json(), n = kecil ? 512 : 1024;
  U.uRata.value = LAP.map(k => new T.Vector3(...info['m_' + k].rata));
  const gambar = async f => createImageBitmap(await (await fetch(`./model/detail/${f}.jpg`)).blob(), { colorSpaceConversion: 'none' });
  const susun = async (t, srgb) => {
    const data = new Uint8Array(n * n * 4 * LAP.length), c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d', { willReadFrequently: true });
    const im = await Promise.all(LAP.map(k => gambar(`m_${k}_${t}`))); im.forEach((b, i) => { x.drawImage(b, 0, 0, n, n); data.set(x.getImageData(0, 0, n, n).data, i * n * n * 4); b.close(); });
    const a = new T.DataArrayTexture(data, n, n, LAP.length); Object.assign(a, { format: T.RGBAFormat, wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, generateMipmaps: true, anisotropy: 8, colorSpace: srgb ? T.SRGBColorSpace : T.NoColorSpace, needsUpdate: true }); maju?.(); return a;
  };
  const datar = async (k, t, srgb) => { const a = new T.Texture(await gambar(`g_${k}_${t}`)); Object.assign(a, { flipY: false, wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, minFilter: T.LinearMipmapLinearFilter, anisotropy: 8, colorSpace: srgb ? T.SRGBColorSpace : T.NoColorSpace, needsUpdate: true }); maju?.(); return a; };
  [U.uDC.value, U.uDN.value] = await Promise.all([susun('c', true), susun('n', false)]);
  await Promise.all(TAN.flatMap((k, i) => [datar(k, 'c', true).then(t => { G['gC' + i] = { value: t }; }), datar(k, 'n', false).then(t => { G['gN' + i] = { value: t }; })]));
}

// ---------------------------------------------------------------- mesin: lapisan cat, karat, baja, tanah, karet, kulit, plastik, kain, bordes, bintik
export function lapis(m, topeng) {
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, { uTop: { value: topeng } });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute float kelas; varying vec3 vOP; varying vec3 vON; flat varying int vK;
      #ifdef USE_INSTANCING\nvarying mat3 vIM;\n#endif`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n vOP = position; vON = normal; vK = int(kelas + .5);
      #ifdef USE_INSTANCING\n vIM = mat3(instanceMatrix); vOP += vec3(float(gl_InstanceID % 7) * .37, 0., float(gl_InstanceID % 5) * .53);\n#endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      precision highp sampler2DArray; uniform sampler2DArray uDC, uDN; uniform sampler2D uTop; uniform vec3 uRata[10]; uniform mat3 normalMatrix;
      varying vec3 vOP; varying vec3 vON; flat varying int vK;
      #ifdef USE_INSTANCING\n varying mat3 vIM;\n#endif
      const float TS[10] = float[10](1.6, .7, 1.0, 1.0, .5, .30, .42, .26, .56, .40), AM[10] = float[10](.75, 1., .55, .9, .8, 1., 1., 1., .8, 1.), GN[10] = float[10](.55, 1., .6, 1., .7, .9, .45, .8, 1.5, .25), RA[10] = float[10](.18, .2, .3, .1, .15, .25, .2, .05, .3, .1);
      vec3 LW, Lx, Ly, LG; float LR, LMt;
      void sisi(int L, vec2 u, vec2 a, vec2 b, float w, vec3 A, vec3 B, inout vec3 c, inout vec3 g, inout float h) {
        vec3 n = textureGrad(uDN, vec3(u, float(L)), a, b).rgb; c += w * textureGrad(uDC, vec3(u, float(L)), a, b).rgb; h += w * n.b; vec2 q = (n.rg - .5) * 3.; g += w * (q.x * A + q.y * B); }
      void ambil(int L, float S, out vec3 c, out vec3 g, out float h) {
        c = vec3(0.); g = vec3(0.); h = 0.; vec3 p = vOP / S, a = Lx / S, b = Ly / S;
        if (LW.x > 0.) sisi(L, vec2(p.z, -p.y), vec2(a.z, -a.y), vec2(b.z, -b.y), LW.x, vec3(0., 0., 1.), vec3(0., 1., 0.), c, g, h);
        if (LW.y > 0.) sisi(L, p.xz + .37, a.xz, b.xz, LW.y, vec3(1., 0., 0.), vec3(0., 0., -1.), c, g, h);
        if (LW.z > 0.) sisi(L, vec2(p.x, -p.y) + .71, vec2(a.x, -a.y), vec2(b.x, -b.y), LW.z, vec3(1., 0., 0.), vec3(0., 1., 0.), c, g, h); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
      LG = vec3(0.); LR = 0.; LMt = -1.; float LChip = 0.;
      if (vK < 10) {
        Lx = dFdx(vOP); Ly = dFdy(vOP); LW = pow(abs(normalize(vON)), vec3(5.)); LW = max(LW / (LW.x + LW.y + LW.z) - .06, 0.); LW /= LW.x + LW.y + LW.z;
        vec3 m = texture2D(uTop, vMapUv).rgb, c0, g0, c1 = uRata[3], g1 = vec3(0.), c2, g2; float h0, h1 = .5, h2;
        ambil(vK, TS[vK], c0, g0, h0); if (m.g > .03) ambil(3, 1.0, c1, g1, h1);
        float d = clamp(m.g + (dot(c1, vec3(.3, .59, .11)) / dot(uRata[3], vec3(.3, .59, .11)) - 1.) * .38 * smoothstep(0., .4, m.g) * (1. - smoothstep(.75, 1., m.g)), 0., 1.);
        vec3 B = diffuseColor.rgb, L = mix(vec3(.138, .127, .117), vec3(.117, .0395, .0176), m.b);
        B = mix(clamp((B - m.r * L) / max(1. - m.r, .2), 0., 1.), B, smoothstep(.55, .8, m.r));
        B *= mix(vec3(1.), c0 / uRata[vK], AM[vK] * (1. - d * .8));
        B = mix(B, vec3(.36, .29, .215), max(d - m.g, 0.) * .5); B *= mix(vec3(1.), c1 / uRata[3], d * .95);
        LG = g0 * GN[vK] * (1. - d * .85) + g1 * d * .9; LR = (.5 - h0) * RA[vK] * (1. - d);
        if (m.r > .02) { ambil(1, .7, c2, g2, h2); LChip = smoothstep(h2 * .85, h2 * .85 + .13, m.r); B = mix(B, L * mix(vec3(1.), c2 / uRata[1], .9), LChip); LG = mix(LG, g2 * .8, LChip); LMt = .75 * (1. - m.b); }
        diffuseColor.rgb = B;
      }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = clamp(mix(roughnessFactor + LR, .74, LChip * .8), .04, 1.);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n if (LMt >= 0.) metalnessFactor = mix(metalnessFactor, LMt, LChip);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      #ifdef USE_INSTANCING\n LG = vIM * LG;\n#endif
      normal = normalize(normal + normalMatrix * LG);`);
  };
  m.customProgramCacheKey = () => 'lapis';
}

// ---------------------------------------------------------------- tanah: jenis = lantai | dinding | batu | muatan
const PARS = `uniform sampler2D gC0, gN0, gC1, gN1, gC2, gN2, gC3, gN3, gC4, gN4; uniform mat3 normalMatrix; varying vec3 vWP; varying vec3 vWN; vec3 tG, tC; float tR;
  void satu(sampler2D C, sampler2D N, vec2 u, float w, vec3 A, vec3 B, inout vec3 c, inout vec3 g, inout float h) { vec3 n = texture2D(N, u).rgb; vec2 q = (n.rg - .5) * 3.; c += w * texture2D(C, u).rgb; g += w * (q.x * A + q.y * B); h += w * n.b; }
  void rata(sampler2D C, sampler2D N, vec2 p, float S, float t, out vec3 c, out vec3 g, out float h) { float k = cos(t), s = sin(t); vec2 u = vec2(k * p.x + s * p.y, -s * p.x + k * p.y) / S; c = vec3(0.); g = vec3(0.); h = 0.; satu(C, N, u, 1., vec3(k, 0., s), vec3(s, 0., -k), c, g, h); }
  void tiga(sampler2D C, sampler2D N, vec3 p, vec3 n, float S, out vec3 c, out vec3 g, out float h) { vec3 w = pow(abs(n), vec3(5.)); w /= w.x + w.y + w.z; c = vec3(0.); g = vec3(0.); h = 0.; p /= S;
    satu(C, N, vec2(p.z, -p.y), w.x, vec3(0., 0., 1.), vec3(0., 1., 0.), c, g, h); satu(C, N, p.xz, w.y, vec3(1., 0., 0.), vec3(0., 0., -1.), c, g, h); satu(C, N, vec2(p.x, -p.y), w.z, vec3(1., 0., 0.), vec3(0., 1., 0.), c, g, h); }
  float bobot(float ha, float hb, float t) { return smoothstep(-.18, .18, hb * .8 - ha * .8 + (t - .5) * 2.2); }   // campuran menurut tinggi butir
  vec3 pudar(vec3 c, float k) { return mix(vec3(dot(c, vec3(.3, .59, .11))) * vec3(1.05, 1., .93), c, k); }
  void lantai(vec2 p, float lepas) {
    vec3 a, b, ga, gb; float ha, hb; float n1 = texture2D(gN0, p / 47.).b, n2 = texture2D(gN0, p.yx / 19. + .3).b, n3 = texture2D(gN1, p / 83. + .6).b;
    rata(gC0, gN0, p, 3.1, 0., a, ga, ha); rata(gC0, gN0, p, 5.3, .9, b, gb, hb); float w = smoothstep(.35, .65, n1); a = mix(a, b, w); ga = mix(ga, gb, w); ha = mix(ha, hb, w);
    rata(gC1, gN1, p, 2.9, .4, b, gb, hb); b = pudar(b, .55) * .92; float L = max(lepas, 0.); w = bobot(ha, hb, .16 + .34 * smoothstep(.25, .95, n2) + .85 * L); a = mix(a, b, w); ga = mix(ga, gb * 1.15, w); ha = mix(ha, hb, w);
    rata(gC2, gN2, p, 2.3, .15, b, gb, hb); w = bobot(ha, hb, .06 + .34 * smoothstep(.35, .95, n3) * (1. - L)); a = mix(a, b * vec3(1.5, 1.33, 1.12), w); ga = mix(ga, gb, w);
    a *= .90 + .20 * n2; a *= mix(1., .74 + .2 * n1, L); a = mix(a, a * 1.16 + .012, max(-lepas, 0.)); ga *= 1. - .55 * max(-lepas, 0.);
    tC = pudar(a, .72) * vec3(1.10, 1.05, 1.0); tG = ga; tR = .94 - .10 * max(-lepas, 0.); }`;

export function tanah(m, jenis, opt = {}) {
  const I = jenis === 'batu';
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, G, bagi);
    let v = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN;' + (jenis === 'lantai' ? 'uniform sampler2D uTinggi; uniform vec2 uGeser; float hg(vec2 p) { return texture2D(uTinggi, p / 128. + .5).r; }' : '') + (I ? 'varying mat3 vIM;' : ''));
    if (jenis === 'lantai') v = v.replace('#include <beginnormal_vertex>', 'vec2 gp = position.xz + uGeser; float e = .25; vec3 objectNormal = normalize(vec3(hg(gp - vec2(e, 0.)) - hg(gp + vec2(e, 0.)), 2. * e, hg(gp - vec2(0., e)) - hg(gp + vec2(0., e))));').replace('#include <begin_vertex>', 'vec3 transformed = vec3(gp.x, hg(gp), gp.y); vWP = transformed; vWN = objectNormal;');
    else v = v.replace('#include <begin_vertex>', `#include <begin_vertex>\n vWP = position; vWN = normal;${I ? ' vIM = mat3(instanceMatrix); vWP += float(gl_InstanceID) * .73;' : ''}`);
    s.vertexShader = v;
    const isi = {
      lantai: `vec4 t0 = texture2D(uTinggi, vWP.xz / 128. + .5); lantai(vWP.xz, t0.g); float q = .11;
        vec3 nn = normalize(vec3(texture2D(uTinggi, (vWP.xz - vec2(q, 0.)) / 128. + .5).r - texture2D(uTinggi, (vWP.xz + vec2(q, 0.)) / 128. + .5).r, 2. * q, texture2D(uTinggi, (vWP.xz - vec2(0., q)) / 128. + .5).r - texture2D(uTinggi, (vWP.xz + vec2(0., q)) / 128. + .5).r));
        if (nn.y < .86) { vec3 a, g; float h; tiga(gC1, gN1, vWP, nn, 2.9, a, g, h); float w = smoothstep(.86, .66, nn.y); tC = mix(tC, pudar(a, .5) * .80, w); tG = mix(tG, g, w); }
        tN = nn; vec4 mp = uMesin * vec4(vWP, 1.); vec2 ku = vec2(mp.x / 26. + .5, mp.z / 20. + .5); if (ku.x > 0. && ku.x < 1. && ku.y > 0. && ku.y < 1.) kontak = 1. - texture2D(uKontak, ku).a * smoothstep(1.2, .3, abs(mp.y));`,
      dinding: `vec3 a, g, b, gb; float h, hb; vec3 nn = normalize(vWN); tN = nn; tiga(gC3, gN3, vWP, nn, 11., a, g, h); tiga(gC3, gN3, vWP + 3.7, nn, 3.4, b, gb, hb); a = pudar(a, .42) * 1.15; a *= mix(vec3(1.), pudar(b, .3) / .16, .55); g = g * 1.3 + gb * .8;
        lantai(vWP.xz, .35); float w = smoothstep(.72, .93, nn.y + (h - .5) * .25); tC = mix(a * vColor.rgb * 1.75, tC * mix(vec3(1.), vColor.rgb * 1.15, .5), w); tG = mix(g, tG, w);`,
      batu: `vec3 a, g, b, gb; float h, hb; vec3 nn = normalize(vWN); tN = nn; tiga(gC4, gN4, vWP, nn, 2.2, a, g, h); tiga(gC3, gN3, vWP, nn, 1.7, b, gb, hb); tC = pudar(mix(a * .80, b * 1.25, .4), .5); tG = g * 1.1 + gb * .6; tR = .88;`,
      muatan: `vec3 a, g; float h; vec3 nn = normalize(vWN); tN = nn; tiga(gC1, gN1, vWP, nn, 2.4, a, g, h); tC = pudar(a, .5) * .78; tG = g * 1.2; tR = .95;`
    }[jenis];
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + (jenis === 'lantai' ? 'uniform sampler2D uTinggi, uKontak; uniform mat4 uMesin;' : '') + (I ? 'varying mat3 vIM;' : '') + PARS)
      .replace('#include <map_fragment>', `vec3 tN; float kontak = 1.; tR = .95; ${isi} diffuseColor.rgb = tC * ${(opt.terang || 1).toFixed(2)};`).replace('#include <color_fragment>', '')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = tR;')
      .replace('#include <normal_fragment_maps>', `normal = normalize(normalMatrix * ${I ? '(vIM * ' : '('}normalize(tN + tG * ${(opt.kasar || 1).toFixed(2)})));`)
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= kontak; reflectedLight.directDiffuse *= .55 + .45 * kontak;');
  };
  m.customProgramCacheKey = () => 'tanah' + jenis + JSON.stringify(opt);
  return m;
}
export function bayangLantai() {        // bayangan jatuh dari gundukan tanah
  const d = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking });
  d.onBeforeCompile = s => { Object.assign(s.uniforms, bagi); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform sampler2D uTinggi; uniform vec2 uGeser;').replace('#include <begin_vertex>', 'vec2 gp = position.xz + uGeser; vec3 transformed = vec3(gp.x, texture2D(uTinggi, gp / 128. + .5).r - .03, gp.y);'); };
  return d;
}

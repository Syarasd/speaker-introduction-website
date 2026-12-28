// Bahan dari pindaian foto (CC0, lihat ../scan.py): detail milimeter untuk mesin, dan tanah/batu untuk medan.
import * as T from 'three';

const LAP = ['paint', 'rust', 'steel', 'dirt', 'rubber', 'leather', 'plastic', 'fabric', 'tread', 'speckle'], TAN = ['dirt', 'trail', 'gravel', 'wall', 'rock'];
const U = { uDC: { value: null }, uDN: { value: null }, uRata: { value: [] } }, G = {};

export async function muatBahan(kecil, maju) {
  const info = await (await fetch('./model/detail/info.json')).json(), n = kecil ? 512 : 1024;
  RT.push(...TAN.map(k => new T.Vector3(...info['g_' + k].rata))); U.uRata.value = LAP.map(k => new T.Vector3(...info['m_' + k].rata));
  const gambar = async f => createImageBitmap(await (await fetch(`./model/detail/${f}.jpg`)).blob(), { colorSpaceConversion: 'none' });
  const susun = async (t, srgb) => {
    const data = new Uint8Array(n * n * 4 * LAP.length), c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d', { willReadFrequently: true });
    const im = await Promise.all(LAP.map(k => gambar(`m_${k}_${t}`))); im.forEach((b, i) => { x.drawImage(b, 0, 0, n, n); data.set(x.getImageData(0, 0, n, n).data, i * n * n * 4); b.close(); });
    const a = new T.DataArrayTexture(data, n, n, LAP.length); Object.assign(a, { format: T.RGBAFormat, wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, generateMipmaps: true, anisotropy: 8, colorSpace: srgb ? T.SRGBColorSpace : T.NoColorSpace, needsUpdate: true }); maju?.(); return a;
  };
  // lima pindaian tanah menjadi dua larik tekstur: banyak kartu grafis hanya mengizinkan 16 tekstur per shader
  const larik = async (t, srgb) => {
    const m = kecil ? 1024 : 2048, data = new Uint8Array(m * m * 4 * TAN.length), c = document.createElement('canvas'); c.width = c.height = m; const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high';
    for (let i = 0; i < TAN.length; i++) { const b = await gambar(`g_${TAN[i]}_${t}`); x.drawImage(b, 0, 0, m, m); data.set(x.getImageData(0, 0, m, m).data, i * m * m * 4); b.close(); maju?.(); }
    const a = new T.DataArrayTexture(data, m, m, TAN.length); Object.assign(a, { format: T.RGBAFormat, wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, generateMipmaps: true, anisotropy: 8, colorSpace: srgb ? T.SRGBColorSpace : T.NoColorSpace, needsUpdate: true }); a.onUpdate = () => { a.image.data = null; a.onUpdate = null; }; return a;
  };
  [U.uDC.value, U.uDN.value] = await Promise.all([susun('c', true), susun('n', false)]);
  const [gc, gn] = await Promise.all([larik('c', true), larik('n', false)]); G.uGC = { value: gc }; G.uGN = { value: gn };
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

// ---------------------------------------------------------------- tanah: jenis = medan | batu | serak | muatan. Satu palet lapisan untuk semuanya.
export const bagi = {
  tA: { value: null }, tB: { value: null }, tA1: { value: null }, tB1: { value: null }, tA2: { value: null }, tB2: { value: null }, uJ1: { value: new T.Vector4(0, 0, 1, 0) }, uWin: { value: new T.Vector2() }, uPusat: { value: new T.Vector2() }, uDekat: { value: new T.Vector3(0, 0, 128) },
  uKontak: { value: null }, uMesin: { value: new T.Matrix4() }, uLangit: { value: null }, uLg: { value: new T.Vector4(0, 0, 256, 1) }, uLap: { value: [] }, uMata: { value: new T.Vector3() }, uSerak: { value: new T.Vector4() }, uSisa: { value: 0 },
};
// tinggi dan sifat tanah: jendela dekat 12,5 cm (berputar), peta 1 m, peta 8 m; dipadu mulus menurut jarak
const AMBIL = `
  uniform highp sampler2D tA, tB, tA1, tB1, tA2, tB2; uniform vec4 uJ1; uniform vec2 uWin;
  vec2 dA(vec2 p) { vec2 u = p * 8., f = floor(u), w = u - f; ivec2 i = ivec2(f) & 1023, j = (i + 1) & 1023; return mix(mix(texelFetch(tA, i, 0).rg, texelFetch(tA, ivec2(j.x, i.y), 0).rg, w.x), mix(texelFetch(tA, ivec2(i.x, j.y), 0).rg, texelFetch(tA, j, 0).rg, w.x), w.y); }
  vec2 jA(highp sampler2D t, vec2 c, float s, vec2 p) { vec2 u = clamp((p - c) / s + 256., 0., 510.99), f = floor(u), w = u - f; ivec2 i = ivec2(f), j = i + 1; return mix(mix(texelFetch(t, i, 0).rg, texelFetch(t, ivec2(j.x, i.y), 0).rg, w.x), mix(texelFetch(t, ivec2(i.x, j.y), 0).rg, texelFetch(t, j, 0).rg, w.x), w.y); }
  float kb(vec2 p) { vec2 d = abs(p - uWin); return smoothstep(50., 58., max(d.x, d.y)); }
  float kj(vec2 p) { vec2 d = abs(p - uJ1.xy); return smoothstep(215., 245., max(d.x, d.y)); }
  vec2 tanahA(vec2 p) { float b = kb(p); vec2 a = vec2(0.); if (b < 1.) a = dA(p); if (b > 0.) { float k = kj(p); vec2 j = vec2(0.); if (k < 1.) j = jA(tA1, uJ1.xy, uJ1.z, p); if (k > 0.) j = mix(j, jA(tA2, vec2(0.), 8., p), k); a = mix(a, j, b); } return a; }
  vec4 tanahB(vec2 p, float b) { b = max(b, kb(p)); vec4 a = vec4(0.); if (b < 1.) a = textureLod(tB, (p * 8. + .5) / 1024., 0.); if (b > 0.) { float k = kj(p); vec4 j = vec4(0.); if (k < 1.) j = textureLod(tB1, ((p - uJ1.xy) / uJ1.z + 256.5) / 512., 0.); if (k > 0.) j = mix(j, textureLod(tB2, (p / 8. + 256.5) / 512., 0.), k); a = mix(a, j, b); } return a; }`;
const WARNA = `
  precision highp sampler2DArray; uniform sampler2DArray uGC, uGN; uniform vec3 uRt[5]; uniform vec3 uLap[6]; vec3 tG, tC; float tR;
  void satu(int L, vec2 u, float w, vec3 A, vec3 B, inout vec3 c, inout vec3 g, inout float h) { vec3 v = vec3(u, float(L)), n = texture(uGN, v).rgb; vec2 q = (n.rg - .5) * 3.; c += w * texture(uGC, v).rgb; g += w * (q.x * A + q.y * B); h += w * n.b; }
  void rata(int L, vec2 p, float S, float t, vec3 m, out vec3 c, out vec3 g, out float h) { float k = cos(t), s = sin(t); vec2 u = vec2(k * p.x + s * p.y, -s * p.x + k * p.y) / S; c = vec3(0.); g = vec3(0.); h = 0.; satu(L, u, 1., vec3(k, 0., s), vec3(s, 0., -k), c, g, h); c /= m; }
  void tiga(int L, vec3 p, vec3 n, float S, vec3 m, out vec3 c, out vec3 g, out float h) { vec3 w = pow(abs(n), vec3(5.)); w = max(w / (w.x + w.y + w.z) - .04, 0.); w /= w.x + w.y + w.z; c = vec3(0.); g = vec3(0.); h = 0.; p /= S;
    satu(L, vec2(p.z, -p.y), w.x, vec3(0., 0., 1.), vec3(0., 1., 0.), c, g, h); satu(L, p.xz, w.y, vec3(1., 0., 0.), vec3(0., 0., -1.), c, g, h); satu(L, vec2(p.x, -p.y), w.z, vec3(1., 0., 0.), vec3(0., 1., 0.), c, g, h); c /= m; }
  float bobot(float ha, float hb, float t) { return smoothstep(-.18, .18, hb * .8 - ha * .8 + (t - .5) * 2.2); }
  vec3 abu(vec3 c, float k) { return mix(vec3(dot(c, vec3(.3, .59, .11))), c, k); }
  // warna dasar per lapisan; batuan dalam berlapis menurut ketinggian dengan tiga derau tak sebanding sehingga tak pernah berulang
  vec3 lapisan(float l, vec3 p) {
    vec3 c = mix(uLap[0], uLap[1], smoothstep(0., 1., l)); c = mix(c, uLap[2], smoothstep(1., 2., l)); float k = smoothstep(2., 3., l);
    if (k > 0.) { float w = p.y + 1.7 * (textureLod(uGN, vec3(p.xz / 61., 0.), 3.).b - .5) + p.x * .045; float a = textureLod(uGN, vec3(vec2(w * .0173 + p.z * .0007, w * .0061 + .3), 0.), 2.).b, b = textureLod(uGN, vec3(vec2(w * .0531 + .7, p.x * .0009 + w * .0117), 1.), 2.).b, d = textureLod(uGN, vec3(vec2(w * .171, w * .0239 + p.z * .002), 2.), 1.).b; vec3 r = mix(uLap[3], uLap[4], smoothstep(.35, .7, a)); r = mix(r, uLap[5], smoothstep(.55, .82, b) * .8); r *= .84 + .32 * d; c = mix(c, r, k); }
    return c; }
  vec3 basah(vec3 c, float s) { return mix(c, abu(c, 1.18) * .50, s); }`;

export function tanah(m, jenis, opt = {}) {
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, G, bagi, { uRt: { value: RT } }, opt); let v = s.vertexShader, f = s.fragmentShader, tambahV = 'varying vec3 vWP; varying vec3 vWN; varying vec4 vT;', isiV = '';
    if (jenis === 'medan') {
      tambahV += AMBIL + 'uniform vec2 uPusat; attribute vec2 tepi; uniform float uSisa; uniform vec3 uDekat;';
      v = v.replace('#include <beginnormal_vertex>', 'vec2 gp = position.xz + uPusat; float gh = tanahA(gp).r; if (tepi.x + tepi.y > 0.) gh = .5 * (tanahA(gp + tepi).r + tanahA(gp - tepi).r); vec4 gb = tanahB(gp, 0.); vec3 objectNormal = normalize(vec3(-gb.x, 1., -gb.y));').replace('#include <begin_vertex>', 'if (uSisa > 0.) { vec2 sd = abs(gp - uDekat.xy); gh -= 3. * (1. - smoothstep(-9., 3., max(sd.x, sd.y) - uDekat.z)); } vec3 transformed = vec3(gp.x, gh - position.y, gp.y); vWP = transformed; vWN = objectNormal; vT = vec4(0.);');
    } else if (jenis === 'batu') {
      tambahV += 'attribute vec4 iP, iQ, iT; varying mat3 vIM; vec3 qr(vec4 q, vec3 a) { return a + 2. * cross(q.xyz, cross(q.xyz, a) + q.w * a); }';
      v = v.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = qr(iQ, normal);').replace('#include <begin_vertex>', 'vec3 sk = vec3(1. + .30 * sin(iT.z * 37.), .74 + .22 * sin(iT.z * 91.), 1.); vec3 transformed = iP.xyz + qr(iQ, position * iP.w * sk); vWP = position * iP.w * sk + iT.z * 7.3; vWN = normal; vIM = mat3(qr(iQ, vec3(1., 0., 0.)), qr(iQ, vec3(0., 1., 0.)), qr(iQ, vec3(0., 0., 1.))); vT = vec4(iT.xy, iP.y, iP.w); vPos = iP.xyz;'); tambahV += 'varying vec3 vPos;';
    } else if (jenis === 'serak') {
      tambahV += AMBIL + `uniform vec4 uSerak; varying mat3 vIM; varying vec3 vPos; vec3 qr(vec4 q, vec3 a) { return a + 2. * cross(q.xyz, cross(q.xyz, a) + q.w * a); } vec4 acak(vec2 c) { vec4 q = fract(sin(vec4(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)), dot(c, vec2(419.2, 371.9)), dot(c, vec2(73.7, 157.1)))) * 43758.5453); return q; }`;
      v = v.replace('#include <beginnormal_vertex>', `float g = uSerak.z, sisi = uSerak.w; vec2 sel = floor(uSerak.xy / g) + vec2(mod(float(gl_InstanceID), sisi), floor(float(gl_InstanceID) / sisi)) - floor(sisi * .5); vec4 ac = acak(mod(sel, 4096.)), ad = acak(mod(sel, 4096.) + 57.3); vec2 gp = (sel + ac.xy) * g; vec2 ga = tanahA(gp); vec4 gb = tanahB(gp, 0.); float jr = length(gp - uSerak.xy) / (g * sisi * .5);
        float uk = (.022 + .10 * ad.x * ad.x * ad.x) * smoothstep(1., .72, jr) * step(ac.z, .55 + .45 * max(gb.z, 0.) + .4 * min(gb.z, 0.)) * step(length(gb.xy), 2.2); vec4 q = normalize(vec4(ac.zw, ad.yz) - .5 + 1e-4); vec3 objectNormal = qr(q, normal);`)
        .replace('#include <begin_vertex>', 'vec3 sk = vec3(1., .72, .9) * uk; vPos = vec3(gp.x, ga.r + uk * .22, gp.y); vec3 transformed = vPos + qr(q, position * sk); vWP = position * sk * 1.6 + ad.w * 9.; vWN = normal; vIM = mat3(qr(q, vec3(1., 0., 0.)), qr(q, vec3(0., 1., 0.)), qr(q, vec3(0., 0., 1.))); vT = vec4(ga.g, gb.w, vPos.y, uk);');
    } else v = v.replace('#include <begin_vertex>', '#include <begin_vertex>\n vWP = position; vWN = normal; vT = vec4(sifat, 0., 0.); vPos = (modelMatrix * vec4(position, 1.)).xyz;').replace('#include <common>', '#include <common>\nattribute vec2 sifat; varying vec3 vPos;');
    s.vertexShader = v.replace('#include <common>', '#include <common>\n' + tambahV);
    const isi = {
      medan: `vec2 xz = vWP.xz; float jm = distance(cameraPosition, vWP), lod = smoothstep(55., 150., jm); if (uSisa > 0.) { vec2 sd = abs(xz - uDekat.xy); if (max(sd.x, sd.y) < uDekat.z - 16.) discard; }          // jaring jauh menyelinap di bawah tepi jaring dekat, jadi tak ada celah
        vec4 gb = tanahB(xz, lod); float lap = tanahA(xz).g; vec3 nn = normalize(vec3(-gb.x, 1., -gb.y)); tN = nn; float lepas = max(gb.z, 0.), padat = max(-gb.z, 0.), segar = gb.w;
        vec3 tBesar = vec3(0.); float n1 = texture(uGN, vec3(xz / 47., 0.)).b, n2 = texture(uGN, vec3(xz.yx / 19. + .3, 0.)).b, n3 = texture(uGN, vec3(xz / 83. + .6, 1.)).b; vec3 a, b, ga, gd; float ha, hb;
        // kerikil: dua pindaian pada skala nyata, masing-masing dua putaran, dipadu menurut tinggi butir
        rata(2, xz, 2.3, .15, uRt[2], a, ga, ha); rata(2, xz, 3.7, 1.3, uRt[2], b, gd, hb); float w = smoothstep(.3, .7, n1); a = mix(a, b, w); ga = mix(ga, gd, w); ha = mix(ha, hb, w); a = abu(a, .55);
        rata(1, xz, 2.9, .4, uRt[1], b, gd, hb); w = bobot(ha, hb, .20 + .42 * smoothstep(.3, .8, n2) + .30 * lepas - .45 * padat); a = mix(a, abu(b, .75), w); ga = mix(ga, gd * 1.15, w); ha = mix(ha, hb, w);
        rata(0, xz, 3.1, .9, uRt[0], b, gd, hb); float halus = clamp(.12 + .30 * smoothstep(.45, .9, n3) + .75 * padat + .40 * smoothstep(1.2, 2., lap) * (1. - smoothstep(2.2, 2.8, lap)) - .5 * lepas, 0., 1.); w = bobot(ha, hb, halus); a = mix(a, b, w); ga = mix(ga, gd * .9, w); ha = mix(ha, hb, w);
        // dari jauh butir halus rata, jadi bongkah kasar 0,3-1 m mengambil alih supaya tumpukan tak tampak seperti pasir
        float jauhW = smoothstep(10., 42., jm) * (1. - smoothstep(170., 340., jm)); if (jauhW > 0.) { vec3 c, gc; float hc; rata(2, xz, 13.7, .7, uRt[2], c, gc, hc); vec3 c2, gc2; float hc2; rata(1, xz, 21.3, 2.1, uRt[1], c2, gc2, hc2); float wk = jauhW * (1. - .7 * padat); a *= mix(vec3(1.), abu(c, .3) * mix(vec3(1.), abu(c2, .3), .6), wk * .75); tBesar = (gc * 1.1 + gc2 * .8) * wk; }
        ga *= 1. - .45 * padat; float curam = smoothstep(.88, .70, nn.y), batuan = smoothstep(2.2, 2.9, lap) * (1. - lepas);
        if (curam > 0. || batuan > 0.) { vec3 c, gc, d, ge; float hc, hd; tiga(3, vWP, nn, 7.5, uRt[3], c, gc, hc); tiga(3, vWP + 3.7, nn, 2.6, uRt[3], d, ge, hd); c = abu(c, .35) * mix(vec3(1.), abu(d, .3), .6); gc = gc * 1.2 + ge * .8; vec3 e, gf; float he; tiga(1, vWP, nn, 2.9, uRt[1], e, gf, he); e = mix(abu(e, .7), c, batuan); gf = mix(gf * 1.2, gc, batuan); float k = max(curam, batuan * .85); a = mix(a, e, k); ga = mix(ga, gf, k); tBesar *= 1. - k; if (jauhW > 0. && k > .1) { vec3 c3, g3; float h3; tiga(3, vWP, nn, 24., uRt[3], c3, g3, h3); a *= mix(vec3(1.), abu(c3, .4), .8 * jauhW * k); tBesar += g3 * 1.3 * jauhW * k; } }
        vec3 dasarW = lapisan(lap, vWP); a = mix(a, a * a * .5 + .5 * a, .2); tC = dasarW * a * (.86 + .28 * n2) * (1. + .10 * (n1 - .5)); tC = mix(tC, tC * 1.10 + .008, padat * (1. - segar)); segar = clamp(segar + .22 * smoothstep(.75, .35, ha) * segar, 0., 1.); tC = basah(tC, segar * .92);
        tR = mix(.96, .74, segar) - .06 * padat; float ld = smoothstep(18., 90., jm); tG = ga * (1. - .75 * ld) + tBesar;
        vec4 mp = uMesin * vec4(vWP, 1.); vec2 ku = vec2(mp.x / 26. + .5, mp.z / 20. + .5); if (ku.x > 0. && ku.x < 1. && ku.y > 0. && ku.y < 1.) kontak = 1. - texture2D(uKontak, ku).a * smoothstep(1.2, .3, abs(mp.y)); posisi = vWP;`,
      batu: `vec3 a, g, b, gb2; float h, hb; vec3 nn = normalize(vWN); tN = nn; float S = max(vT.w * 2.4, .35); tiga(4, vWP, nn, S * 1.4, uRt[4], a, g, h); tiga(3, vWP, nn, S, uRt[3], b, gb2, hb); posisi = vPos; vec3 c = lapisan(min(vT.x, 2.95), vPos); float ac = fract(sin(dot(vWP, vec3(0.)) + vT.w * 913.7) * 437.5); tC = c * mix(abu(a, .5), abu(b, .35), .5) * (1.0 + .50 * fract(vT.w * 71.3)); tC = basah(tC, clamp(vT.y, 0., 1.) * .8); tG = g * .8 + gb2 * .5; tR = mix(.93, .72, vT.y);`,
      serak: `vec3 nn = normalize(vWN); tN = nn; vec3 a, g; float h; tiga(4, vWP * 3., nn, .8, uRt[4], a, g, h); posisi = vPos; tC = lapisan(min(vT.x, 2.95), vPos) * abu(a, .5) * (1.02 + .62 * fract(vT.w * 531.7)); tC = basah(tC, clamp(vT.y, 0., 1.) * .8); tG = g * .5; tR = mix(.94, .74, vT.y);`,
      muatan: `vec3 a, g, b, gd; float h, hb; vec3 nn = normalize(vWN); tN = nn; tiga(1, vWP, nn, 2.4, uRt[1], a, g, h); tiga(2, vWP + .7, nn, 1.9, uRt[2], b, gd, hb); float w = bobot(h, hb, .35); a = mix(abu(a, .75), abu(b, .55), w); g = mix(g * 1.2, gd, w); posisi = vPos; tC = lapisan(min(vT.x, 2.95), vPos) * a; tC = basah(tC, vT.y * .92); tG = g * 1.2; tR = mix(.96, .74, vT.y);`,
    }[jenis === 'bongkah' ? 'batu' : jenis], putar = jenis === 'batu' || jenis === 'serak';
    f = f.replace('#include <common>', '#include <common>\nuniform mat3 normalMatrix; varying vec3 vWP; varying vec3 vWN; varying vec4 vT;' + (putar ? 'varying mat3 vIM;' : '') + (jenis === 'medan' ? AMBIL + 'uniform sampler2D uKontak; uniform mat4 uMesin; uniform vec3 uDekat; uniform float uSisa;' : 'varying vec3 vPos;') + 'uniform sampler2D uLangit; uniform vec4 uLg;' + WARNA)
      .replace('#include <map_fragment>', `vec3 tN, posisi; float kontak = 1.; tR = .95; ${isi} diffuseColor.rgb = tC;`).replace('#include <color_fragment>', '')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = tR;')
      .replace('#include <normal_fragment_maps>', `normal = normalize(normalMatrix * ${putar ? '(vIM * ' : jenis === 'muatan' ? '(' : '('}normalize(tN + tG)));`)
      .replace('#include <aomap_fragment>', `vec4 lg = texture2D(uLangit, clamp((posisi.xz - uLg.xy) / uLg.z + .5, .004, .996)); float lv = lg.r / uLg.w; reflectedLight.indirectDiffuse *= kontak * lv; reflectedLight.indirectSpecular *= kontak * lv; vec2 jb = abs((uMesinP - posisi).xz); float lj = smoothstep(17., 25., max(jb.x, jb.y)); float sm = mix(1., smoothstep(.15, .85, lg.g), lj); reflectedLight.directDiffuse *= (.55 + .45 * kontak) * sm; reflectedLight.directSpecular *= sm;`).replace('uniform vec4 uLg;', 'uniform vec4 uLg; uniform vec3 uMesinP;');
    s.fragmentShader = f;
  };
  m.customProgramCacheKey = () => 'tanah2' + jenis;
  return m;
}
bagi.uMesinP = { value: new T.Vector3() };
const RT = [];
// bahan kedalaman untuk bayangan: geometri yang sama dengan yang terlihat
export function bayang(jenis, opt = {}) {
  const d = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking });
  d.onBeforeCompile = s => {
    Object.assign(s.uniforms, bagi, opt); let v = s.vertexShader; if (jenis === 'medan') v = v.replace('#include <common>', '#include <common>\n' + AMBIL + 'uniform vec2 uPusat; attribute vec2 tepi;').replace('#include <begin_vertex>', 'vec2 gp = position.xz + uPusat; float gh = tanahA(gp).r; if (tepi.x + tepi.y > 0.) gh = .5 * (tanahA(gp + tepi).r + tanahA(gp - tepi).r); vec3 transformed = vec3(gp.x, gh - position.y - .02, gp.y);');
    else v = v.replace('#include <common>', '#include <common>\nattribute vec4 iP, iQ, iT; vec3 qr(vec4 q, vec3 a) { return a + 2. * cross(q.xyz, cross(q.xyz, a) + q.w * a); }').replace('#include <begin_vertex>', 'vec3 sk = vec3(1. + .30 * sin(iT.z * 37.), .74 + .22 * sin(iT.z * 91.), 1.); vec3 transformed = iP.xyz + qr(iQ, position * iP.w * sk);'); s.vertexShader = v; };
  d.customProgramCacheKey = () => 'bayang2' + jenis; return d;
}

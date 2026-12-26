// The people. Each one is modelled as a solid (a signed distance field), looked at from one side,
// and pressed into a relief plate that later catches the light of the lantern.
import * as THREE from 'three';
import { NOISE } from './glsl.js';
import { plateTarget, trim } from './plants.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

const SHAPES = /* glsl */`
float sph(vec3 p, float r){ return length(p) - r; }
float ell(vec3 p, vec3 r){ float a = length(p / r), b = length(p / (r * r)); return a * (a - 1.) / max(b, 1e-4); }
float cap(vec3 p, vec3 a, vec3 b, float r){ vec3 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0., 1.)) - r; }
float cone(vec3 p, vec3 a, vec3 b, float r1, float r2){ vec3 q = p - a, d = b - a; float t = clamp(dot(q, d) / dot(d, d), 0., 1.); return (length(q - d * t) - mix(r1, r2, t)) * .96; }
float box(vec3 p, vec3 b, float r){ vec3 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.) - r; }
float smin(float a, float b, float k){ float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
float smax(float a, float b, float k){ return -smin(-a, -b, k); }
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float seg2(vec2 p, vec2 a, vec2 b){ vec2 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0., 1.)); }
float bez2(vec2 p, vec2 a, vec2 b, vec2 c){ float m = 9.; vec2 o = a; for (int i = 1; i <= 7; i++) { float t = float(i) / 7.; vec2 q = mix(mix(a, b, t), mix(b, c, t), t); m = min(m, seg2(p, o, q)); o = q; } return m; }
float gro(float d, float w){ return exp(-d * d / (w * w)); }
void add(inout vec2 h, float d, float m){ if (d < h.x) h = vec2(d, m); }
`;

// A head, in units of ten centimetres, looking along +z. Materials: 1 skin, 6 cloth, 7 hair, 8 eye, 9 white hair, 10 mouth.
const HEAD = /* glsl */`
uniform vec4 uFace;   // smile, eye opening, gaze x, gaze y
uniform vec4 uWho;    // age, headcloth, beard, hair
vec2 head(vec3 p){
  float bound = length(p - vec3(0., .1, 0.)) - 2.3; if (bound > .5) return vec2(bound, 1.);
  vec3 q = vec3(abs(p.x), p.yz); float smile = uFace.x, age = uWho.x;
  float d = ell(p - vec3(0., .45, -.15), vec3(.78, .85, .97));
  d = smin(d, ell(p - vec3(0., -.25, .16), vec3(.62, .95, .70)), .25);
  d = smin(d, ell(p - vec3(0., -.80, .20), vec3(.50, .33, .55)), .2);
  d = smin(d, ell(q - vec3(.40, -.62, -.02), vec3(.18, .26, .28)), .18);
  d = smin(d, sph(p - vec3(0., -1.04, .60), .185), .20);
  d = smax(d, -ell(q - vec3(.90, .30, .52), vec3(.24, .30, .34)), .20);
  d = smin(d, ell(q - vec3(.45, -.21 + smile * .03, .54), vec3(.20, .13 + smile * .03, .20)), .15);
  d = smax(d, -ell(q - vec3(.60, -.62, .60), vec3(.20, .28, .22) * mix(.6, 1.05, age)), .16);
  d = smin(d, cap(q, vec3(.09, .17, .83), vec3(.48, .17, .64), .075), .12);
  d = smax(d, -ell(q - vec3(.32, .0, .93), vec3(.21, .135, .19)), .10);
  // nose
  d = smin(d, cone(p, vec3(0., .12, .82), vec3(0., -.31, 1.05), .055, .095), .10);
  d = smin(d, sph(p - vec3(0., -.33, 1.04), .115), .06);
  d = smin(d, ell(q - vec3(.135, -.38, .93), vec3(.085, .072, .11)), .05);
  d = smax(d, -ell(q - vec3(.07, -.455, .99), vec3(.045, .032, .07)), .03);
  // the muzzle, and lips along a curve that smiles
  float w = .27 + .06 * smile, u = clamp(q.x / w, 0., 1.6), yc = -.665 + smile * .085 * u * u - .02, zl = .955 - 1.15 * p.x * p.x;
  d = smin(d, ell(p - vec3(0., -.66, .66), vec3(.33, .22, .25)), .14);
  float t = sqrt(max(1. - u * u, 0.)), dy = p.y - yc;
  float lipU = length(vec2(dy - .04, (p.z - zl) * .85)) - .052 * t, lipL = length(vec2(dy + .05, (p.z - zl + .015) * .85)) - .064 * t;
  if (q.x < w + .05) d = smin(d, min(lipU, lipL), .05);
  d += .035 * gro(dy, .016) * smoothstep(w + .03, w - .05, q.x) * step(.4, p.z);
  // lids over eyes
  vec3 ec = vec3(.32, .0, .625); vec3 e = q - ec; float ew = clamp(e.x / .165, -1.2, 1.2), op = uFace.y;
  float up = (.075 * op + .008) * (1. - ew * ew) + .012 * ew - .010 - smile * .008, lo = -(.055 * op * (1. - smile * .45) + .004) * (1. - ew * ew) - .006;
  float lid = sph(e, .197); lid = smax(lid, -max(max(e.y - up, lo - e.y), .30 - p.z), .014); d = smin(d, lid, .035);
  // age
  if (age > 0. && p.z > -.2) { float c = 0.;
    c += .026 * gro(bez2(q.xy, vec2(.165, -.33), vec2(.36 + .05 * smile, -.44), vec2(.385 + .05 * smile, -.74)), .034) * (1. + smile * .8);
    c += .012 * gro(bez2(q.xy, vec2(.52, -.34), vec2(.60, -.56), vec2(.50, -.86)), .026) * (.5 + smile);
    c += .013 * gro(seg2(q.xy, vec2(.33, -.80), vec2(.31, -1.0)), .028);
    c += .012 * gro(q.x - .065 - .03 * (p.y - .1), .020) * smoothstep(.02, .10, p.y) * smoothstep(.34, .22, p.y);
    float rr = length((q.xy - vec2(.32, -.02)) * vec2(.92, 1.1)); if (p.y < -.03) c += (.015 * gro(rr - .205, .020) + .012 * gro(rr - .265, .020) + .008 * gro(rr - .32, .018)) * smoothstep(.04, -.05, p.y);
    vec2 cf = q.xy - vec2(.50, .0); float ca = atan(cf.y, max(cf.x, .001)), cr = length(cf); c += .014 * (1. + smile) * smoothstep(.70, .98, cos(ca * 9.5 + .4)) * smoothstep(.02, .07, cr) * smoothstep(.32, .12, cr) * step(0., cf.x);
    for (int i = 0; i < 3; i++) { float yy = .31 + .10 * float(i) + .025 * cos(p.x * 6. + float(i) * 1.7) - .05 * q.x * q.x; c += .010 * gro(p.y - yy, .017) * smoothstep(.62, .35, q.x); }
    c += (vnoise3(p * vec3(17., 13., 17.)) - .5) * .016; d += c * age; }
  // ears
  vec3 er = q - vec3(.80, -.06, -.12); er.xz *= rot(.35); float ear = ell(er, vec3(.075, .25, .16)); ear = smax(ear, -ell(er - vec3(.07, .02, .01), vec3(.05, .17, .10)), .04); d = smin(d, ear, .05);
  vec2 h = vec2(d, 1.);
  // neck
  float nk = cone(p, vec3(0., -.70, -.24), vec3(0., -2.1, -.52), .385, .46); nk = smin(nk, cap(q, vec3(.52, -.5, -.18), vec3(.09, -1.72, .0), .080), .13); nk = smin(nk, sph(p - vec3(0., -1.36, .10), .085), .15); add(h, smin(h.x, nk, .14), 1.);
  // eye
  float eye = sph(e, .172); if (eye < h.x) { vec3 g = normalize(vec3((p.x > 0. ? uFace.z : -uFace.z), uFace.w, 1.)); vec3 en = normalize(e); float ir = dot(en, g); vec3 gl = normalize(g + vec3(p.x > 0. ? -.16 : .16, .17, 0.)); h = vec2(eye, dot(en, gl) > .9955 ? 8.1 : (ir > .945 ? 8.6 : (ir > .90 ? 8.4 : 8.))); }
  if (uWho.w > .5) { float hr = ell(p - vec3(0., .50, -.20), vec3(.84, .88, 1.02)); hr = smax(hr, -(p.y - .30 - .5 * smoothstep(.1, .9, p.z) + 1.0 * smoothstep(.15, -.35, p.z)), .08); hr += (vnoise(vec2(atan(p.x, p.z) * 22., p.y * 2.)) - .5) * .03; add(h, hr, 7.); }
  if (uWho.y > .5) { // a wound headcloth with a raised fold
    vec3 c = p - vec3(0., .50, -.16); float cl = ell(c, vec3(.90, .74, 1.08)); float edge = p.y - .33 + .10 * p.z - .06 * p.x; cl = smax(cl, -edge, .05);
    float ang = atan(c.x, c.z), ring = length(vec2(length(c.xz * vec2(1.17, 1.)) - 1.0, p.y - .40 + .10 * p.z - .06 * p.x)) - .105 - .022 * sin(ang * 7. + (p.y) * 16.); cl = smin(cl, ring, .06);
    vec3 k = p - vec3(.30, .92, .42); k.xy *= rot(-.95); k.yz *= rot(-.42); float pk = ell(k, vec3(.40, .62, .14)); cl = smin(cl, pk + .012 * sin(k.x * 22. + k.y * 5.), .12); k = p - vec3(.02, .98, .20); k.xy *= rot(-.42); k.yz *= rot(-.55); pk = ell(k, vec3(.44, .44, .13)); cl = smin(cl, pk + .012 * sin(k.x * 22. + k.y * 5.), .12);
    vec3 kn = p - vec3(-.86, .30, -.42); cl = smin(cl, ell(kn, vec3(.13, .15, .16)), .06); cl = min(cl, cone(p, vec3(-.90, .24, -.46), vec3(-1.02, -.42, -.58), .09, .045)); cl = min(cl, cone(p, vec3(-.86, .24, -.52), vec3(-.80, -.30, -.80), .08, .04));
    cl += .012 * sin(c.y * 26. + ang * 3. + 3. * vnoise3(p * 2.5)); add(h, cl, 6.); }
  if (uWho.z > .5) { float s = sin(p.x * 95. + p.y * 6. + 4. * vnoise(p.xy * 6.)) * .012 + (vnoise(vec2(p.x * 40., p.y * 3.)) - .5) * .06; float br = cone(p, vec3(0., -1.10, .66), vec3(.02, -1.78, .80), .175, .015) + s; add(h, br, 9.);
    float mu = cap(q, vec3(.06, -.545, 1.00), vec3(.36, -.70, .80), .035) + s * .6; add(h, mu, 9.); }
  if (uWho.x > .5) { float eb = cap(q, vec3(.12, .205, .90), vec3(.46, .235, .70), .042) + (vnoise(vec2(q.x * 50. - p.y * 60., 1.)) - .5) * .045; add(h, eb, 9.); }
  return h;
}`;

// A seated body from joints that were worked out beforehand. Metres, facing +z.
const BODY = /* glsl */`
uniform vec3 J[16]; uniform mat3 uHead; uniform vec4 uHat; uniform vec4 uCloth; uniform vec3 uPA, uPB; uniform vec4 uPad;
// uHat: radius, height, tilt, on   uCloth: seed, sarong checks, sleeve length, bare   uPad: blade length, blade width, handle, on
float folds(vec3 p){ float n = vnoise3(p * 6. + uCloth.x * 9.); return (sin(p.y * 46. + p.x * 24. + n * 9. + uCloth.x * 6.) * .5 + sin(p.z * 38. - p.y * 21. + n * 7.) * .5) * .0042 + (n - .5) * .018; }
float limb(vec3 p, int a, int b, float r1, float r2){ return cone(p, J[a], J[b], r1, r2); }
float hand(vec3 p, vec3 c, vec3 ax){ vec3 a = normalize(ax), q = p - c; float t = dot(q, a); vec3 r = q - a * t; float d = length(vec2(length(r) - .030, max(abs(t) - .036, 0.))) - .0165; float n = sin(clamp(t, -.045, .045) * 150.) * .0035; return d + n; }
vec2 map(vec3 p){
  vec2 h = vec2(1e4, 0.); float f = folds(p);
  vec3 X = normalize(J[4] - J[7]); vec3 q = p; float sx = dot(p - J[1], X); vec3 s = p - X * sx * .30;
  float t = cone(s, J[0], J[1], .150, .150); t = smin(t, sph(p - J[4], .078), .13); t = smin(t, sph(p - J[7], .078), .13); t = smin(t, cone(p, J[1], J[2], .13, .062), .08);
  float cut = uCloth.z; vec3 eL = mix(J[5], J[6], cut), eR = mix(J[8], J[9], cut);
  float sl = smin(cone(p, J[4], J[5], .070, .060), cone(p, J[5], eL, .062, .066), .05), sr = smin(cone(p, J[7], J[8], .070, .060), cone(p, J[8], eR, .062, .066), .05);
  float sk = min(cone(p, J[4], J[5], .05, .038), cone(p, J[7], J[8], .05, .038)); sk = min(sk, min(cone(p, J[5], J[6], .038, .026), cone(p, J[8], J[9], .038, .026)));
  if (uCloth.w > .5) { float b = cone(s, J[0], J[1], .115, .128); b = smin(b, min(sph(p - J[4], .060), sph(p - J[7], .060)), .10); b = smin(b, cone(p, J[1], J[2], .10, .05), .07); b = smin(b, sk, .05);
    float sp = abs(dot(p - J[1], X)); b += .010 * gro(sp, .016) * step(0., -dot(p - J[1], cross(X, normalize(J[1] - J[0])))) ; add(h, b, 1.); }
  else { t = smin(t, min(sl, sr), .055) + f; add(h, t, 2.); add(h, sk, 1.); }
  // sarong over the lap
  float l = smin(limb(p, 10, 11, .100, .078), limb(p, 13, 14, .100, .078), .10); l = smin(l, sph(s - J[0], .155), .09); l = smin(l, min(cone(p, J[11], mix(J[11], J[12], .72), .078, .074), cone(p, J[14], mix(J[14], J[15], .72), .078, .074)), .07); add(h, l + f * 1.2, 3.);
  add(h, min(min(limb(p, 11, 12, .045, .032), limb(p, 14, 15, .045, .032)), min(ell(p - J[12] - vec3(0., -.02, .06), vec3(.042, .032, .11)), ell(p - J[15] - vec3(0., -.02, .06), vec3(.042, .032, .11)))), 1.);
  add(h, hand(p, J[6], uPad.w > .5 ? uPB - uPA : J[6] - J[5]), 1.); add(h, hand(p, J[9], uPad.w > .5 ? uPB - uPA : J[9] - J[8]), 1.);
  vec2 hd = head(uHead * (p - J[3]) * 10. / 1.02); add(h, hd.x * .102, hd.y);
  if (uHat.w > .5) { vec3 o = uHead * (p - J[3]) - vec3(0., .085, .005); o.yz *= rot(uHat.z); float r = length(o.xz), y = uHat.y * pow(max(1. - r / uHat.x, 0.), 1.12); float ht = max(abs(o.y - y) * .80 - .006, r - uHat.x); ht = min(ht, length(vec2(r - uHat.x, o.y)) - .010); ht = min(ht, sph(o - vec3(0., uHat.y + .006, 0.), .017)); add(h, ht, 4.); }
  if (uPad.w > .5) { vec3 d = normalize(uPB - uPA); float sh = cap(p, uPA, uPB, .0155); vec3 b = p - (uPB + d * uPad.x * .42); vec3 bx = normalize(cross(d, vec3(0., 0., 1.))), bz = cross(bx, d); vec3 k = vec3(dot(b, bx), dot(b, d), dot(b, bz)); float w = uPad.y * (1. - .45 * pow(abs(k.y / (uPad.x * .5) - .2), 2.2)); sh = smin(sh, ell(k, vec3(max(w, .02), uPad.x * .52, .016)), .02); if (uPad.z > .5) sh = min(sh, cap(p, uPA - bx * .055, uPA + bx * .055, .017)); add(h, sh, 5.); }
  return h;
}`;

// Pak Long from the chest up, in units of ten centimetres. uArm: 0 rests, 1 a finger to the lips.
const BUST = /* glsl */`
uniform mat3 uHead; uniform vec3 uNeck; uniform float uArm, uBreath;
float shush(vec3 p, out float sleeve){ // a right hand with its back to us; origin at the knuckle of the index finger
  float d = cone(p, vec3(0.), vec3(.015, .40, -.02), .098, .088); d = smin(d, cone(p, vec3(.015, .40, -.02), vec3(.0, .80, -.05), .088, .066), .03); d -= .010 * gro(p.y - .40, .05) + .006 * gro(p.y - .62, .04);
  vec3 b = p - vec3(-.34, -.50, -.02); b.xy *= rot(-.10); float m = box(b, vec3(.40, .50, .15), .14); for (int i = 0; i < 4; i++) { float x = -.235 * float(i); vec3 k = vec3(x, i == 0 ? -.02 : (i == 1 ? .02 : (i == 2 ? -.05 : -.16)), .02); m = smin(m, sph(p - k, .118), .10); m = smin(m, cap(p, k + vec3(.0, -.05, .06), vec3(-.30 + x * .35, -.85, .06), .030), .06); if (i > 0) m = smin(m, cap(p, k, k + vec3(0., -.04, -.42), .108), .04); }
  d = smin(d, m, .07); d = smin(d, cone(p, vec3(.12, -.72, -.10), vec3(.20, -.28, -.24), .13, .10), .10); d = smin(d, cone(p, vec3(.20, -.28, -.24), vec3(.02, -.05, -.40), .10, .08), .06);
  d = smin(d, cone(p, vec3(-.30, -.90, -.02), vec3(-.10, -1.75, .10), .25, .24), .16); d += (vnoise3(p * 14.) - .5) * .014 + .010 * gro(abs(p.y - .43), .018) + .008 * gro(abs(p.y - .37), .016);
  sleeve = cone(p, vec3(-.08, -1.72, .10), vec3(.55, -3.9, -.2), .42, .62) + .03 * sin(p.y * 9. + 3. * vnoise3(p * 2.)); return d; }
vec2 map(vec3 P){
  vec2 h = head(uHead * P); vec3 p = P - vec3(0., .50, 0.);
  float n = vnoise3(p * .9), f = (sin(p.y * 5.2 + p.x * 3. + n * 8.) + sin(p.x * 6.1 - p.y * 2.4 + n * 6.)) * .035 + (n - .5) * .16;
  vec3 q = vec3(abs(p.x), p.yz); float t = ell(p - vec3(0., -4.3, -.75), vec3(1.75, 2.2 + uBreath * .05, 1.15)); t = smin(t, cone(q, vec3(.35, -2.15, -.55), vec3(1.95, -2.75, -.75), .42, .62), .55); t = smin(t, cone(q, vec3(1.95, -2.75, -.75), vec3(2.35, -5.5, -.4), .60, .52), .4);
  float col = length(p.xz - vec2(0., -.42)) - .66 - .12 * smoothstep(-2.1, -1.8, p.y); t = smax(t, -max(col, -(p.y + 2.35)), .06); t = smax(t, -max(abs(p.x) - .045 - .02 * n, max(-p.z, -(p.y + 3.35))), .05); add(h, t + f, 2.);
  add(h, ell(p - vec3(0., -3.4, -.8), vec3(1.2, 1.6, .85)), 1.);
  if (uArm > .5) { vec3 o = P - vec3(.0, -1.34, 1.36); o.xz *= rot(.16); o.xy *= rot(-.05); float sl; float hd = shush(o, sl); add(h, hd, 1.); add(h, sl, 2.); }
  return h;
}`;

// The boy's fist around a slow-burning match. Units of ten centimetres.
const FIST = /* glsl */`
uniform float uArm;
vec2 map(vec3 p){
  vec2 h = vec2(1e4, 0.); float st = cap(p, vec3(-2.6, .35, .12), vec3(1.2, -.18, 0.), .062) + .010 * sin(p.x * 40. + p.y * 60.); add(h, st, 5.);
  float cord = length(vec2(length(p.yz - vec2(mix(.35, -.18, (p.x + 2.6) / 3.8), mix(.12, 0., (p.x + 2.6) / 3.8))) - .075, mod(p.x * 1. + atan(p.y - .3, p.z - .1) * .032, .20) - .10)) - .032; cord = max(cord, max(p.x + 1.35, -p.x - 2.72)); add(h, cord, 9.); add(h, cone(p, vec3(-2.6, .35, .12), vec3(-2.98, .50, .10), .085, .05) + (vnoise3(p * 16.) - .5) * .05, 9.);
  float d = box(p - vec3(.36, -.12, -.28), vec3(.42, .42, .20), .19); vec3 a = normalize(vec3(3.8, -.53, -.12));
  for (int i = 0; i < 4; i++) { float x = -.30 + .235 * float(i); vec3 c = vec3(-2.6, .35, .12) + a * (2.62 + x + .30); float r = i == 3 ? .088 : .105; vec3 k0 = c + vec3(.02, .36, -.14), k1 = c + vec3(-.01, .27, .22), k2 = c + vec3(-.02, -.06, .24), k3 = c + vec3(0., -.17, .06);
    float g = cone(p, k0, k1, r * 1.10, r * 1.02); g = smin(g, cone(p, k1, k2, r * 1.02, r * .94), .035); g = smin(g, cone(p, k2, k3, r * .94, r * .86), .03); g -= .012 * gro(length(p - k1), .10); d = smin(d, g, .030); }
  d = smin(d, cone(p, vec3(.20, -.46, -.10), vec3(-.30, -.30, .18), .15, .125), .10); d = smin(d, cone(p, vec3(-.30, -.30, .18), vec3(-.62, -.02, .27), .118, .088), .04);
  d = smin(d, cone(p, vec3(.75, -.18, -.30), vec3(2.3, -.62, -.42), .29, .30), .22); d += (vnoise3(p * 11.) - .5) * .014; add(h, d, 1.);
  float n = vnoise3(p * 2.2); add(h, cone(p, vec3(1.75, -.46, -.38), vec3(5.2, -1.6, -.7), .46, .75) + .05 * sin(p.x * 8. + n * 6.) + (n - .5) * .12, 2.);
  return h;
}`;

// People of today, standing with their backs to us. Metres, facing +z.
const CROWD = /* glsl */`
uniform vec4 uKind; // head: 0 hair, 1 a peci, 2 a headscarf; arms: 0 hang, 1 lift a phone, 2 folded; seed; a child on the shoulders
float back(vec3 p, float r1, float r2){ return cone(vec3(p.x * .70, p.yz), vec3(0., .92, 0.), vec3(0., 1.28, -.015), r1, r2); }
vec2 map(vec3 p){
  vec2 h = vec2(1e4, 0.); float s = uKind.z, scarf = step(1.5, uKind.x), n = vnoise3(p * 5. + s * 9.); vec3 q = vec3(abs(p.x), p.yz);
  float f = (sin(p.y * 27. + p.x * 25. + n * 9. + s * 6.) * .5 + sin(p.x * 44. - p.y * 12. + n * 8.) * .5) * .0052 + (n - .5) * .022, drop = sin(p.x * 58. + n * 6.) * .006 * smoothstep(1.0, .5, p.y);
  float t = back(p, .112, .116); t = smin(t, cap(q, vec3(0., 1.365, -.012), vec3(.160, 1.338, -.006), .060), .10); t = smin(t, cone(vec3(p.x * .74, p.yz), vec3(0., .98, 0.), vec3(0., mix(.52, .18, scarf), .0), .116, mix(.140, .205, scarf)), .10); t += f + drop;
  if (scarf < .5) { float leg = min(cone(p, vec3(.085, .75, 0.), vec3(.095, .02, 0.), .085, .062), cone(p, vec3(-.085, .75, 0.), vec3(-.095, .02, 0.), .085, .062)); add(h, leg + f, 3.); }
  // arms
  vec3 S = vec3(.176, 1.335, -.004), E = vec3(.232, 1.075, -.045), H = vec3(.214, .845, .045); if (uKind.y > .5) { E = vec3(.285, 1.375, .165); H = vec3(.088, 1.735, .215); } if (uKind.y > 1.5) { E = vec3(.262, 1.10, .015); H = vec3(.03, 1.13, .19); }
  float a = smin(cone(q, S, E, .056, .047), cone(q, E, mix(E, H, .88), .047, .040), .03) + f * .8; t = smin(t, a, .045); add(h, t, 2.); add(h, smin(cone(q, mix(E, H, .8), H, .026, .024), ell(q - H - normalize(H - E) * .045, vec3(.030, .046, .034)), .02), 1.);
  if (uKind.y > .5 && uKind.y < 1.5) add(h, box(p - vec3(0., 1.790, .225), vec3(.088, .046, .006), .005), 7.);
  // neck and head
  vec3 c = p - vec3(0., 1.590, .010); c.xy *= rot((fract(s * 5.7) - .5) * .16); c.xz *= rot((fract(s * 3.1) - .5) * .7); add(h, cone(p, vec3(0., 1.35, -.018), vec3(0., 1.52, .0), .058, .049), 1.);
  if (scarf > .5) { float d = ell(c - vec3(0., .012, -.004), vec3(.093, .122, .112)); float e = cone(vec3(p.x * .80, p.yz), vec3(0., 1.52, -.010), vec3(0., 1.225, -.045), .070, .148); d = smin(d, e, .085); float an = atan(p.x, -p.z + .02); d += (sin(an * 9. + p.y * 21. + n * 6.) * .5 + sin(p.y * 46. - an * 5. + n * 5.) * .5) * .0050 * smoothstep(1.66, 1.48, p.y) + (n - .5) * .014; add(h, d, 6.); }
  else { float d = ell(c, vec3(.076, .110, .094)); add(h, d, c.y < -.055 + .04 * smoothstep(-.03, .05, c.z) ? 1. : 7.); add(h, ell(vec3(abs(c.x), c.yz) - vec3(.078, -.010, .010), vec3(.012, .032, .020)), 1.);
    if (uKind.x > .5) { vec3 k = c - vec3(0., .082, -.002); k.yz *= rot(.12); float r = length(k.xz * vec2(1.10, .94)) - mix(.088, .080, clamp(k.y / .09 + .5, 0., 1.)); add(h, max(r, abs(k.y) - .047) - .004, 7.2); } }
  if (uKind.w > .5) { vec3 o = p - vec3(.0, 1.60, -.055); float b = cone(vec3(o.x * .82, o.yz), vec3(0., .06, 0.), vec3(0., .33, .01), .088, .072) + f * .7; b = smin(b, min(cone(vec3(abs(o.x), o.yz), vec3(.085, .335, .01), vec3(.150, .20, .06), .036, .030), cone(vec3(abs(o.x), o.yz), vec3(.150, .20, .06), vec3(.070, .13, .12), .030, .024)), .03); add(h, b, 3.); add(h, ell(o - vec3(.0, .505, .012), vec3(.068, .086, .078)), 7.); vec3 k = o - vec3(0., .565, .008); add(h, max(length(k.xz) - .070, abs(k.y) - .032) - .003, 6.); }
  return h;
}`;

const MAIN = /* glsl */`
layout(location = 0) out vec4 oN; layout(location = 1) out vec4 oH; in vec2 u; uniform vec4 uRect; uniform mat3 uView; uniform float uLine, uDepth, uFar, uUnit; uniform vec2 uWeave;
float tri(float x){ return abs(fract(x) * 2. - 1.); }
vec3 nrm(vec3 p, float e){ vec2 k = vec2(1., -1.); return normalize(k.xyy * map(p + k.xyy * e).x + k.yyx * map(p + k.yyx * e).x + k.yxy * map(p + k.yxy * e).x + k.xxx * map(p + k.xxx * e).x); }
void main(){
  vec2 s = uRect.xy + u * uRect.zw; float px = uRect.z / float(textureSize(uDummy, 0).x + 1) ; vec3 ro = uView * vec3(s, uDepth), rd = uView * vec3(0., 0., -1.); float t = 0., near = 1e4; vec2 h; float eps = uPx * .45; bool hit = false;
  for (int i = 0; i < 110; i++) { h = map(ro + rd * t); near = min(near, h.x); if (h.x < eps) { hit = true; break; } t += h.x * .86; if (t > uFar) break; }
  if (!hit) { if (near > uPx) discard; oN = vec4(.5, .5, 0., 0.); oH = vec4(0.); if (near > uPx * .5) discard; }
  vec3 p = ro + rd * t, n = nrm(p, uPx * .9); float m = h.y;
  float ao = 0., k = 1.; for (int i = 1; i <= 5; i++) { float d = uUnit * .035 * float(i * i); ao += max(d - map(p + n * d).x, 0.) * k / (uUnit * .5); k *= .72; } ao = clamp(1. - ao * 1.35, 0., 1.);
  float alb = .6, L = uLine, wob = (vnoise3(p / uUnit * 3.) - .5) * 1.3, c1, c2; vec3 o = p;
  c1 = tri(dot(o, normalize(vec3(.12, 1., .42))) * L + wob); c2 = tri(dot(o, normalize(vec3(1., -.35, .3))) * L * .82 + wob);
  if (m < 1.5) { alb = .62 + .12 * (vnoise3(p / uUnit * 14.) - .5); }
  else if (m < 2.5) { alb = mix(.24, .50, uWeave.x); if (uWeave.y < -.5) alb = mix(.13, .42, step(.80, fract(p.x * 2.3 + p.z * .5 + (vnoise3(p) - .5) * .5))); c1 = tri(dot(o, normalize(vec3(.35, 1., -.28))) * L + wob * 1.4); }
  else if (m < 3.5) { vec2 g = vec2(dot(o, normalize(vec3(1., .1, .5))), dot(o, normalize(vec3(.1, 1., .6)))) / uUnit; float ck = step(.5, fract(g.x * 1.6)) * .5 + step(.5, fract(g.y * 1.6)) * .5; alb = mix(.42, mix(.16, .66, ck), uWeave.y); c1 = tri(dot(o, normalize(vec3(1., .5, .2))) * L + wob); }
  else if (m < 4.5) { vec3 q = uHatM * (p - uHatC); float r = length(q.xz), a = atan(q.x, q.z); c1 = tri(r * L * .8); c2 = tri(a * 28.); alb = .66 * mix(.72, 1., step(.5, fract(r * L * .1 + step(.5, fract(a * 4.456)) * .5))) * mix(1., .55, smoothstep(.004, .0, abs(r - uHatR * .82) - .006)); }
  else if (m < 5.5) { alb = .50; c1 = tri(dot(o, normalize(vec3(.9, .1, .4))) * L * .7 + wob * 2.); }
  else if (m < 6.5) { alb = mix(.42, .80, step(.62, fract(dot(o, normalize(vec3(.7, 1., .2))) / uUnit * 2.6))); c1 = tri(dot(o, normalize(vec3(.6, 1., .3))) * L + wob); }
  else if (m < 7.5) { alb = .10; c1 = tri(atan(p.x, p.z) * 14. + wob); }
  else if (m < 8.9) { alb = m > 8.5 ? .01 : (m > 8.3 ? .16 : (m > 8.05 ? 3. : .80)); c1 = m > 8.3 ? 0. : 1.; c2 = 0.; if (m > 8.3 && m < 8.5) c1 = tri(atan(p.y, p.x) * 9.); }
  else if (m < 9.5) { alb = .86; c1 = tri(p.x * L * .8 + p.y * L * .22 + wob * 2.); }
  vec3 v = transpose(uView) * n; float z = dot(transpose(uView)[2], p); z = (transpose(uView) * p).z;
  oN = vec4(v.xy * .5 + .5, ao, hit ? 1. : clamp(1. - near / uPx, 0., 1.)); oH = vec4(c1, c2, alb, clamp(.5 + z / uRel, 0., 1.));
}`;

const quad = (() => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); return g; })(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const material = (kind) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: Object.fromEntries(['uFace', 'uWho', 'J', 'uHead', 'uHat', 'uCloth', 'uPA', 'uPB', 'uPad', 'uNeck', 'uArm', 'uBreath', 'uRect', 'uView', 'uLine', 'uDepth', 'uFar', 'uUnit', 'uWeave', 'uPx', 'uHatM', 'uHatC', 'uHatR', 'uRel', 'uKind'].map((k) => [k, { value: null }])),
  vertexShader: 'out vec2 u; void main(){ u = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: `precision highp float; uniform float uPx, uHatR, uRel; uniform mat3 uHatM; uniform vec3 uHatC; ${NOISE}${SHAPES}${kind === 'fist' || kind === 'crowd' ? '' : HEAD}${{ body: BODY, bust: BUST, fist: FIST, crowd: CROWD }[kind]}${MAIN.replace(' float px = uRect.z / float(textureSize(uDummy, 0).x + 1) ;', '')}` });
const mats = {};

// Press a figure into a plate. rect: [left, bottom, width, height] in metres, ppm: pixels per metre.
// yaw: where the lens stands around the figure (0 in front of the face, +90° at its left hand), pitch: how high.
export function press(gl, kind, set, { rect, ppm, yaw = 0, pitch = 0, rel = 1.2, unit = 1, line = 1 }) {
  const m = mats[kind] || (mats[kind] = material(kind)), U = m.uniforms, k = unit, W = Math.min(4096, Math.round(rect[2] * ppm)), H = Math.min(4096, Math.round(rect[3] * ppm)), rt = plateTarget(W, H, 0);
  Object.values(U).forEach((q) => { q.value = null; }); const id = new THREE.Matrix3(); const d = { uFace: new THREE.Vector4(0, 1, 0, 0), uWho: new THREE.Vector4(0, 0, 0, 0), J: Array.from({ length: 16 }, () => V(0, 0, 0)), uHead: id, uHat: new THREE.Vector4(0.34, 0.17, 0, 0), uCloth: new THREE.Vector4(0, 1, 0.7, 0), uPA: V(0, 0, 0), uPB: V(0, 1, 0), uPad: new THREE.Vector4(0.5, 0.08, 1, 0), uNeck: V(0, 0, 0), uArm: 0, uBreath: 0, uWeave: new THREE.Vector2(0.5, 1), uHatM: id, uHatC: V(0, 0, 0), uHatR: 0.34, uKind: new THREE.Vector4(0, 0, 0, 0), ...set };
  for (const [n, v] of Object.entries(d)) if (U[n]) U[n].value = v;
  const R = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationY(yaw).multiply(new THREE.Matrix4().makeRotationX(-pitch)));
  U.uView.value = R; U.uRect.value = new THREE.Vector4(rect[0] * k, rect[1] * k, rect[2] * k, rect[3] * k); U.uPx.value = k / ppm; U.uLine.value = ppm / 7.5 / k * line; U.uDepth.value = 1.6 * k; U.uFar.value = 3.4 * k; U.uUnit.value = 0.1 * k; U.uRel.value = rel * k;
  const mesh = new THREE.Mesh(quad, m), sc = new THREE.Scene(); mesh.frustumCulled = false; sc.add(mesh); const old = gl.getRenderTarget(), cc = gl.getClearColor(new THREE.Color()), ca = gl.getClearAlpha(); gl.setClearColor(0x000000, 0); gl.setRenderTarget(rt); gl.clear(); gl.render(sc, cam); gl.setRenderTarget(old); gl.setClearColor(cc, ca);
  return trim(gl, { N: rt.textures[0], H: rt.textures[1], rt, x: rect[0], y: rect[1], w: rect[2], h: rect[3], W, Hp: H, name: kind, rel });
}

/* ---------- skeletons ---------- */
const mix = (a, b, t) => a.clone().lerp(b, t);
// Two bones from a to b; the joint falls toward `pole`.
function bend(a, b, l1, l2, pole) { const d = b.clone().sub(a); let L = d.length(); const max = (l1 + l2) * 0.995; if (L > max) { d.multiplyScalar(max / L); L = max; } const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)), u = d.clone().normalize(), p = pole.clone().sub(u.clone().multiplyScalar(pole.dot(u))).normalize(); return [a.clone().add(u.multiplyScalar(x)).add(p.multiplyScalar(h)), a.clone().add(d)]; }
const headMatrix = (yaw, pitch, roll) => new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ'))).transpose();

// lean, twist, bow: the back and the head. hands: targets in figure space (left hand is +x).
export function body({ lean = 0.2, twist = 0, side = 0, bow = 0.3, look = 0, roll = 0, handL = [0.16, 0.14, 0.4], handR = [-0.16, 0.14, 0.4], kneel = false, size = 1, hat = 1, who = [0.2, 0, 0, 0], face = [0, 0.8, 0, 0], seed = 0, checks = 1, sleeve = 0.7, bare = 0, paddle = null, tone = 0.5, hatTilt = 0.08 }) {
  const pel = V(0, 0.10, 0), up = V(Math.sin(side) * 0.6, Math.cos(lean), Math.sin(lean)).normalize(), ch = pel.clone().add(up.clone().multiplyScalar(0.39 * size)), ax = V(Math.cos(twist), 0, -Math.sin(twist)), nk = ch.clone().add(up.clone().multiplyScalar(0.115)).add(V(0, 0.01, 0.012));
  const hp = lean * 0.35 + bow, hd = nk.clone().add(V(Math.sin(side) * 0.05, Math.cos(hp) * 0.125, Math.sin(hp) * 0.125 + 0.018));
  const sL = ch.clone().add(ax.clone().multiplyScalar(0.175 * size)).add(V(0, 0.045, 0)), sR = ch.clone().add(ax.clone().multiplyScalar(-0.175 * size)).add(V(0, 0.045, 0));
  const [eL, hL] = bend(sL, V(...handL), 0.27 * size, 0.25 * size, V(0.55, -1, -0.45)), [eR, hR] = bend(sR, V(...handR), 0.27 * size, 0.25 * size, V(-0.55, -1, -0.45));
  const hipL = V(0.085, 0.085, 0.03), hipR = V(-0.085, 0.085, 0.03), kL = V(kneel ? 0.13 : 0.15, kneel ? 0.02 : 0.10, 0.40 * size), kR = V(kneel ? -0.13 : -0.15, kneel ? 0.02 : 0.10, 0.40 * size), fL = V(0.13, -0.29, 0.34), fR = V(-0.13, -0.29, 0.30); if (kneel) { fL.set(0.14, -0.04, -0.05); fR.set(-0.14, -0.04, -0.05); }
  const M = headMatrix(look, hp, roll); const s = { J: [pel, ch, nk, hd, sL, eL, hL, sR, eR, hR, hipL, kL, fL, hipR, kR, fR], uHead: M, uWho: new THREE.Vector4(...who), uFace: new THREE.Vector4(...face), uHat: new THREE.Vector4(0.33, 0.165, hatTilt, hat), uCloth: new THREE.Vector4(seed, checks, sleeve, bare), uWeave: new THREE.Vector2(tone, checks) };
  const T = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationX(-hatTilt)); s.uHatM = T.clone().multiply(M); s.uHatC = hd.clone(); s.uHatR = 0.33;
  if (paddle) { s.uPA = V(...paddle.a); s.uPB = V(...paddle.b); s.uPad = new THREE.Vector4(paddle.len ?? 0.5, paddle.wide ?? 0.085, paddle.grip ?? 1, 1); }
  return s;
}

// One stroke of the paddle, 0..1. side: +1 paddles on the left. The blade is in the water during the first half.
export function stroke(ph, side = 1, o = {}) {
  const a = ph * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), low = [side * 0.40, 0.20 - 0.10 * s, 0.32 + 0.27 * c], top = [side * 0.12, 0.66 + 0.035 * s, 0.33 + 0.07 * c];
  const d = V(low[0] - top[0], low[1] - top[1], low[2] - top[2]).normalize(), end = [low[0] + d.x * 0.42, low[1] + d.y * 0.42, low[2] + d.z * 0.42], hi = [top[0] - d.x * 0.05, top[1] - d.y * 0.05, top[2] - d.z * 0.05];
  return body({ lean: 0.24 + 0.15 * c, twist: side * (0.10 - 0.18 * c), side: side * 0.06, bow: 0.34 + 0.05 * s, handL: side > 0 ? low : top, handR: side > 0 ? top : low, paddle: { a: hi, b: end, len: 0.52, wide: 0.088 }, ...o });
}
// Nobody moves: the paddle lies across the knees.
export const still = (o = {}) => { const k = o.side ?? 1; return body({ lean: 0.17, bow: 0.52, handL: [0.23, 0.225, 0.36], handR: [-0.23, 0.245, 0.33], paddle: { a: [-0.62 * k, 0.27, 0.31], b: [0.62 * k, 0.20, 0.37], len: 0.5, wide: 0.088 }, ...o, side: 0 }); };
export const PAKLONG = { hat: 0, who: [1, 1, 1, 0], tone: 0.15, checks: 0.55, seed: 3.3, sleeve: 0.78 };
export const bust = ({ yaw = 0, pitch = 0, roll = 0, smile = 0, eyes = 0.75, gaze = [0, 0], arm = 0, breath = 0 } = {}) => ({ uHead: headMatrix(yaw, pitch, roll), uFace: new THREE.Vector4(smile, eyes, gaze[0], gaze[1]), uWho: new THREE.Vector4(1, 1, 1, 0), uArm: arm, uBreath: breath, uWeave: new THREE.Vector2(0.15, -1) });
// Someone of today, seen from behind; turn: how far the lens stands to the side.
export const today = (gl, { head = 0, arms = 0, seed = 0, child = 0, tone = 0.3, turn = 0, ppm = 560 } = {}) => press(gl, 'crowd', { uKind: new THREE.Vector4(head, arms, seed, child), uWeave: new THREE.Vector2(tone, tone > 0.6 ? 0 : 1) }, { rect: [-0.46, -0.03, 0.92, child ? 2.30 : 1.92], ppm, yaw: Math.PI + turn, rel: 1.0 });

// Shader text shared by everything that is drawn in the film.
// The look is a night-time engraving: light is not a tone but a width of line.

export const NOISE = /* glsl */`
float h11(float n){ return fract(sin(n * 127.1) * 43758.5453); }
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2  h22(vec2 p){ float n = h21(p); return vec2(n, h21(p + n + 17.3)); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h21(i), h21(i + vec2(1,0)), f.x), mix(h21(i + vec2(0,1)), h21(i + vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(17.1, 9.2); a *= .5; } return s; }
float fbm2(vec2 p){ float a = .6, s = 0.; for (int i = 0; i < 2; i++) { s += a * vnoise(p); p = p * 2.13 + vec2(11.7, 5.2); a *= .5; } return s; }
float h31(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float vnoise3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }
`;

// tri(): a triangle wave, 1 in the middle of a cut and 0 between two cuts.
// cut(): how much of this pixel the burin has cleared for a surface as bright as L.
//   c1 runs across the form, c2 crosses it. Where cuts are thinner than a pixel the result is the plain tone L.
export const ENGRAVE = /* glsl */`
float tri(float x){ return abs(fract(x) * 2. - 1.); }
float cut(float L, float c1, float c2){
  L = clamp(L, 0., 1.);
  float w1 = max(fwidth(c1), 1e-4), w2 = max(fwidth(c2), 1e-4);
  float a = smoothstep(1. - L * 1.25 - w1, 1. - L * 1.25 + w1, c1);
  float L2 = clamp((L - .42) * 1.7, 0., 1.);
  float b = smoothstep(1. - L2 - w2, 1. - L2 + w2, c2);
  float k = max(a, b * step(.001, L2));
  float f = smoothstep(.45, 1.1, max(w1, w2 * .6));
  return mix(k, L, f);
}
`;

// Air: distance and closeness to the water both thicken it. Returns how much of a point is lost.
export const AIR = /* glsl */`
uniform vec4 uAir;      // density by distance, density near the water, height of the low mist, brightness gain toward the glow
uniform vec3 uAirCol, uGlowCol, uGlowDir;
float airAmount(vec3 p, vec3 eye){
  float d = distance(p, eye);
  float low = exp(-max(p.y, 0.) / max(uAir.z, .01));
  return 1. - exp(-d * (uAir.x + uAir.y * low));
}
vec3 airColour(vec3 p, vec3 eye){
  vec3 v = normalize(p - eye);
  float g = pow(max(dot(v, uGlowDir), 0.), 6.);
  return uAirCol + uGlowCol * g * uAir.w;
}
`;

// Lights that move: up to four small flames, one broad flash and the moon.
export const LIGHTS = /* glsl */`
uniform vec3 uMoonDir, uMoonCol;
uniform vec4 uLampPos[4];   // xyz, reach
uniform vec3 uLampCol[4];
uniform vec3 uFlashDir, uFlashCol;
vec3 lampLight(vec3 p, vec3 n, float wrap){
  vec3 s = vec3(0.);
  for (int i = 0; i < 4; i++) {
    vec3 d = uLampPos[i].xyz - p; float r = length(d);
    if (uLampPos[i].w <= 0.) continue;
    float a = uLampPos[i].w / (uLampPos[i].w * .25 + r * r);
    s += uLampCol[i] * a * max((dot(n, d / max(r, 1e-3)) + wrap) / (1. + wrap), 0.);
  }
  return s;
}
`;

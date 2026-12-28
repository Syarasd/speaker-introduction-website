// Pixel-art renderer core: maths, noise, palette ramps, G-buffer, lighting, primitives, pixel fonts.
// Everything is drawn on a 480x270 grid, lit in palette ramps, ordered-dithered and quantised to one
// master palette. ffmpeg then scales 4x with nearest neighbour, so every art pixel is exactly 4x4.
#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <functional>
#include <string>
#include <vector>

constexpr int W = 480, H = 270, NPX = W * H;
constexpr float PI = 3.14159265f, TAU = 6.2831853f;

struct V2 { float x = 0, y = 0; };
struct V3 { float x = 0, y = 0, z = 0; };
inline V2 operator+(V2 a, V2 b) { return {a.x + b.x, a.y + b.y}; }
inline V2 operator-(V2 a, V2 b) { return {a.x - b.x, a.y - b.y}; }
inline V2 operator*(V2 a, float s) { return {a.x * s, a.y * s}; }
inline float dot(V2 a, V2 b) { return a.x * b.x + a.y * b.y; }
inline float len(V2 a) { return std::sqrt(dot(a, a)); }
inline V2 norm(V2 a) { float l = len(a); return l > 1e-9f ? a * (1 / l) : V2{1, 0}; }
inline V3 operator+(V3 a, V3 b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
inline V3 operator-(V3 a, V3 b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
inline V3 operator-(V3 a) { return {-a.x, -a.y, -a.z}; }
inline V3 operator*(V3 a, float s) { return {a.x * s, a.y * s, a.z * s}; }
inline V3 operator*(V3 a, V3 b) { return {a.x * b.x, a.y * b.y, a.z * b.z}; }
inline V3& operator+=(V3& a, V3 b) { a = a + b; return a; }
inline float dot(V3 a, V3 b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
inline float len(V3 a) { return std::sqrt(dot(a, a)); }
inline V3 norm(V3 a) { float l = len(a); return l > 1e-9f ? a * (1 / l) : V3{0, 1, 0}; }
inline V3 cross(V3 a, V3 b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
inline float clampf(float x, float a, float b) { return x < a ? a : x > b ? b : x; }
inline float sat(float x) { return clampf(x, 0, 1); }
inline float mix(float a, float b, float t) { return a + (b - a) * t; }
inline V3 mix(V3 a, V3 b, float t) { return a + (b - a) * t; }
inline V2 mix(V2 a, V2 b, float t) { return a + (b - a) * t; }
inline float smooth(float a, float b, float x) { float t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); }
inline float lin(float a, float b, float x) { return sat((x - a) / (b - a)); }
inline float eio(float t) { t = sat(t); return t * t * t * (t * (6 * t - 15) + 10); }
inline float eout(float t) { t = 1 - sat(t); return 1 - t * t * t; }
inline float ein(float t) { t = sat(t); return t * t * t; }
inline float fract(float x) { return x - std::floor(x); }
inline float mod(float a, float b) { return a - b * std::floor(a / b); }
inline float gauss(float x) { return std::exp(-x * x); }
inline V3 rotX(V3 p, float a) { float c = cosf(a), s = sinf(a); return {p.x, c * p.y - s * p.z, s * p.y + c * p.z}; }
inline V3 rotY(V3 p, float a) { float c = cosf(a), s = sinf(a); return {c * p.x + s * p.z, p.y, -s * p.x + c * p.z}; }
inline V3 rotZ(V3 p, float a) { float c = cosf(a), s = sinf(a); return {c * p.x - s * p.y, s * p.x + c * p.y, p.z}; }
inline V2 rot(V2 p, float a) { float c = cosf(a), s = sinf(a); return {c * p.x - s * p.y, s * p.x + c * p.y}; }

// ---- hashing and noise --------------------------------------------------------------------------
inline uint32_t hu(uint32_t x) { x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; x ^= x >> 16; return x; }
inline float h1(int a) { return (hu(uint32_t(a) * 747796405u + 2891336453u) & 0xffffff) / 16777216.0f; }
inline float h2(int a, int b) { return (hu(uint32_t(a) * 73856093u ^ hu(uint32_t(b) * 19349663u + 77u)) & 0xffffff) / 16777216.0f; }
inline float h3(int a, int b, int c) { return h2(int(hu(uint32_t(a) + 17u * uint32_t(c))), b); }
inline float vn2(float x, float y) {
  int ix = (int)std::floor(x), iy = (int)std::floor(y);
  float fx = x - ix, fy = y - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  return mix(mix(h2(ix, iy), h2(ix + 1, iy), fx), mix(h2(ix, iy + 1), h2(ix + 1, iy + 1), fx), fy);
}
inline float fbm2(float x, float y, int o = 3) {
  float a = .5f, s = 0, n = 0;
  for (int i = 0; i < o; i++) { s += a * vn2(x, y); n += a; a *= .5f; x = x * 2.03f + 17.1f; y = y * 2.03f + 9.7f; }
  return s / n;
}
inline float vn3(float x, float y, float z) {
  int ix = (int)std::floor(x), iy = (int)std::floor(y), iz = (int)std::floor(z);
  float fx = x - ix, fy = y - iy, fz = z - iz;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  auto h = [&](int a, int b, int c) { return h3(ix + a, iy + b, iz + c); };
  return mix(mix(mix(h(0, 0, 0), h(1, 0, 0), fx), mix(h(0, 1, 0), h(1, 1, 0), fx), fy),
             mix(mix(h(0, 0, 1), h(1, 0, 1), fx), mix(h(0, 1, 1), h(1, 1, 1), fx), fy), fz);
}
// Voronoi with jitter: returns F1, F2, cell id and vector to the nearest site.
struct Vor { float f1, f2; int cx, cy; V2 d; float edge; };
inline Vor voronoi(float x, float y, float jit = .8f, int seed = 0) {
  int ix = (int)std::floor(x), iy = (int)std::floor(y);
  Vor v{9, 9, 0, 0, {0, 0}, 0}; V2 d2{0, 0};
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    int cx = ix + i, cy = iy + j;
    V2 s{cx + .5f + jit * (h3(cx, cy, seed) - .5f), cy + .5f + jit * (h3(cx, cy, seed + 91) - .5f)};
    V2 d{x - s.x, y - s.y}; float l = dot(d, d);
    if (l < v.f1) { v.f2 = v.f1; d2 = v.d; v.f1 = l; v.cx = cx; v.cy = cy; v.d = d; }
    else if (l < v.f2) { v.f2 = l; d2 = d; }
  }
  v.edge = v.f2 < 9 ? (v.f2 - v.f1) / (2 * std::max(1e-4f, len(d2 - v.d))) : 1; // true distance to bisector
  v.f1 = std::sqrt(v.f1); v.f2 = std::sqrt(v.f2);
  return v;
}

// ---- palette ------------------------------------------------------------------------------------
enum Mat : uint8_t { BLOOD, HERO, VESSEL, MUSCLE, BONE, CYAN, PURPLE, FIRE, NERVE, SKIN, STEEL, FAT, PLATE, DARK, JACKET, LUNG, NMAT };
constexpr int RN = 8;
inline V3 hexc(uint32_t h) { return {((h >> 16) & 255) / 255.f, ((h >> 8) & 255) / 255.f, (h & 255) / 255.f}; }
static const uint32_t RAMP_HEX[NMAT][RN] = {
  {0x12051a, 0x2e0a24, 0x560d2b, 0x82132f, 0xae1d33, 0xd8353a, 0xf4604a, 0xffa07c}, // BLOOD
  {0x2e0a24, 0x560d2b, 0xae1d33, 0xd8353a, 0xf4604a, 0xff8a5c, 0xffc07a, 0xfff0c0}, // HERO
  {0x12051a, 0x2a0c33, 0x4b1546, 0x762353, 0xa4355f, 0xcf5570, 0xee8488, 0xffc0ae}, // VESSEL
  {0x180717, 0x380e21, 0x621928, 0x90292c, 0xbd4331, 0xe06b3c, 0xf59a55, 0xffcf8a}, // MUSCLE
  {0x1f1230, 0x43304c, 0x6f5560, 0x9c7f74, 0xc7ab8e, 0xe6d3ae, 0xf7ecd0, 0xfffdf0}, // BONE
  {0x061226, 0x0a2747, 0x0d4a74, 0x1178a2, 0x19aecb, 0x45dfe6, 0x9ffaf0, 0xe8fffb}, // CYAN
  {0x090511, 0x150925, 0x230f3b, 0x381a56, 0x552a75, 0x7a4195, 0xa766b5, 0xd79ad2}, // PURPLE
  {0x2a0a12, 0x5e1a10, 0x9c3510, 0xd65a12, 0xfb8c1e, 0xffbe3a, 0xffe678, 0xfffbd0}, // FIRE
  {0x0b0a1e, 0x171a3f, 0x26306b, 0x3b4f9c, 0x5a7bc8, 0x86aee6, 0xb9dcf8, 0xeefaff}, // NERVE
  {0x24101f, 0x4e222d, 0x7e4039, 0xb0694e, 0xd6936a, 0xefbd8e, 0xfbdcb3, 0xfff2d8}, // SKIN
  {0x06070e, 0x0f121e, 0x1b2132, 0x2d364b, 0x49556c, 0x6d7c91, 0x9eafbc, 0xdbe6e8}, // STEEL
  {0x24101f, 0x543022, 0x8a5a2c, 0xbd883e, 0xe2b75c, 0xf5da88, 0xfff0bf, 0xfffbe8}, // FAT
  {0x1b1029, 0x3c2950, 0x634a78, 0x8d71a0, 0xb79cc3, 0xd8c3de, 0xf0e4f2, 0xffffff}, // PLATE
  {0x05030a, 0x090511, 0x0d0818, 0x120b20, 0x180f2a, 0x201437, 0x2a1b46, 0x382559}, // DARK
  {0x2a1016, 0x5a2414, 0x8f4212, 0xc86a14, 0xf09a22, 0xffc648, 0xffe48a, 0xfff8d6}, // JACKET
  {0x1c0a20, 0x3d1734, 0x662a48, 0x944659, 0xc06a6c, 0xe09684, 0xf6c6a8, 0xffead2}, // LUNG
};
static V3 RAMP[NMAT][RN];
static V3 PAL[256]; static int PALN = 0;
static std::vector<uint8_t> LUT;
constexpr int LN = 64;
inline V3 oklab(V3 c) {
  auto l = [](float v) { return v <= .04045f ? v / 12.92f : powf((v + .055f) / 1.055f, 2.4f); };
  float r = l(c.x), g = l(c.y), b = l(c.z);
  float L = cbrtf(.4122214708f * r + .5363325363f * g + .0514459929f * b);
  float M = cbrtf(.2119034982f * r + .6806995451f * g + .1073969566f * b);
  float S = cbrtf(.0883024619f * r + .2817188376f * g + .6299787005f * b);
  return {.2104542553f * L + .7936177850f * M - .0040720468f * S, 1.9779984951f * L - 2.4285922050f * M + .4505937099f * S,
          .0259040371f * L + .7827717662f * M - .8086757660f * S};
}
inline void initPalette() {
  auto add = [&](V3 c) { for (int i = 0; i < PALN; i++) if (len(PAL[i] - c) < 1e-4f) return; PAL[PALN++] = c; };
  add({0, 0, 0}); add({1, 1, 1});
  for (int m = 0; m < NMAT; m++) for (int i = 0; i < RN; i++) { RAMP[m][i] = hexc(RAMP_HEX[m][i]); add(RAMP[m][i]); }
  std::vector<V3> lab(PALN); for (int i = 0; i < PALN; i++) lab[i] = oklab(PAL[i]);
  LUT.resize(LN * LN * LN);
  for (int r = 0; r < LN; r++) for (int g = 0; g < LN; g++) for (int b = 0; b < LN; b++) {
    V3 c = oklab({(r + .5f) / LN, (g + .5f) / LN, (b + .5f) / LN}); float bd = 1e9; int bi = 0;
    for (int i = 0; i < PALN; i++) { V3 d = lab[i] - c; float q = d.x * d.x * 1.0f + 1.3f * (d.y * d.y + d.z * d.z); if (q < bd) bd = q, bi = i; }
    LUT[(r * LN + g) * LN + b] = (uint8_t)bi;
  }
}
static const uint8_t BAYER[8][8] = {
  {0, 32, 8, 40, 2, 34, 10, 42}, {48, 16, 56, 24, 50, 18, 58, 26}, {12, 44, 4, 36, 14, 46, 6, 38}, {60, 28, 52, 20, 62, 30, 54, 22},
  {3, 35, 11, 43, 1, 33, 9, 41}, {51, 19, 59, 27, 49, 17, 57, 25}, {15, 47, 7, 39, 13, 45, 5, 37}, {63, 31, 55, 23, 61, 29, 53, 21}};
inline float bayer(int x, int y) { return (BAYER[y & 7][x & 7] + .5f) / 64.f; }
inline float bayer4(int x, int y) { static const uint8_t b[4][4] = {{0, 8, 2, 10}, {12, 4, 14, 6}, {3, 11, 1, 9}, {15, 7, 13, 5}}; return (b[y & 3][x & 3] + .5f) / 16.f; }
inline V3 ramp(int m, float s, int x, int y, float dith = .55f) {
  int i = (int)std::floor(s * (RN - 1) + .5f + (bayer4(x, y) - .5f) * dith);
  return RAMP[m][i < 0 ? 0 : i >= RN ? RN - 1 : i];
}

// ---- camera -------------------------------------------------------------------------------------
struct Cam {
  V3 o, f, r, u; float foc = 300;
  V3 ray(float px, float py) const { return norm(f * foc + r * (px + .5f - W * .5f) + u * (H * .5f - py - .5f)); }
  // returns depth along f; <=0 means behind
  float proj(V3 p, float& sx, float& sy) const { sx = sy = -999;
    V3 d = p - o; float z = dot(d, f); if (z < 1e-4f) return z;
    sx = W * .5f + dot(d, r) * foc / z; sy = H * .5f - dot(d, u) * foc / z; return z;
  }
};
inline Cam lookAt(V3 o, V3 t, float fovDeg, float roll = 0, V3 up = {0, 1, 0}) {
  Cam c; c.o = o; c.f = norm(t - o); c.r = norm(cross(c.f, up)); c.u = cross(c.r, c.f);
  if (roll != 0) { V3 r = c.r * cosf(roll) + c.u * sinf(roll), u = c.u * cosf(roll) - c.r * sinf(roll); c.r = r; c.u = u; }
  c.foc = (H * .5f) / tanf(fovDeg * PI / 360); return c;
}

// ---- frame + deferred lighting ------------------------------------------------------------------
struct PL { V3 p; float r, i; V3 c; int skip = -1; }; // skip: object-id decade that this light ignores
struct Light {
  V3 key = norm(V3{-.45f, .8f, .5f}); float amb = .16f, kd = .72f, spec = .35f;
  float rim = .25f; V3 rimCol = {.55f, .2f, .75f};
  V3 fog = hexc(0x150925); float f0 = 1e8f, f1 = 2e8f; float ao = .5f, aoR = 5, aoZ = .6f; float outline = 1, oz = .12f; float dith = .55f;
  std::vector<PL> pl;
};
struct Frame {
  std::vector<float> z, tint, em, vt; std::vector<V3> n, p, col, glow; std::vector<uint8_t> mat; std::vector<int> obj; V3 eye;
  Frame() : z(NPX), tint(NPX), em(NPX), vt(NPX), n(NPX), p(NPX), col(NPX), glow(NPX), mat(NPX), obj(NPX) { clear({0, 0, 0}); }
  void clear(V3 c) { std::fill(col.begin(), col.end(), c); std::fill(glow.begin(), glow.end(), V3{}); clearG(); }
  void clearG() { std::fill(z.begin(), z.end(), 1e9f); }
  inline void put(int i, float zz, V3 nn, V3 pp, int m, int o, float t = 1, float e = 0) {
    if (zz >= z[i]) return; z[i] = zz; n[i] = nn; p[i] = pp; mat[i] = (uint8_t)m; obj[i] = o; tint[i] = t; em[i] = e;
  }
  // Light every covered pixel, pick a ramp colour, darken silhouettes, apply depth fog.
  void resolve(const Light& L) {
    static thread_local std::vector<float> zz; zz = z;
    static const int ox[8] = {1, -1, 0, 0, 1, -1, 1, -1}, oy[8] = {0, 0, 1, -1, 1, 1, -1, -1};
    for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) {
      int i = y * W + x; if (zz[i] > 1e8f) continue;
      V3 N = n[i], P = p[i], V = norm(eye - P);
      float nl = dot(N, L.key), s = L.amb + L.kd * sat(nl * .75f + .25f);
      V3 add{};
      for (auto& q : L.pl) { if (q.skip >= 0 && obj[i] / 10 == q.skip) continue;
        V3 d = q.p - P; float r = len(d); if (r > q.r) continue; float a = 1 - r / q.r; a *= a;
        float k = a * q.i * sat(dot(N, d * (1 / std::max(r, 1e-4f))) * .7f + .3f); s += k * .5f; add += q.c * (k * .55f);
      }
      if (L.ao > 0) {
        float occ = 0; int cnt = 0;
        for (int k = 0; k < 8; k++) {
          int X = x + int(ox[k] * L.aoR), Y = y + int(oy[k] * L.aoR); if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
          float dz = zz[i] - zz[Y * W + X]; cnt++; if (dz > .02f * L.aoZ) occ += sat(dz / L.aoZ) * (dz < L.aoZ * 4 ? 1 : L.aoZ * 4 / dz);
        }
        if (cnt) s *= 1 - L.ao * occ / cnt;
      }
      if (L.spec > 0) { V3 h = norm(L.key + V); float sp = sat(dot(N, h)); sp = powf(sp, 24); if (sp > .5f) s += L.spec * (sp > .82f ? 1.f : .5f); }
      s *= tint[i];
      if (L.outline > 0) {
        for (int k = 0; k < 4; k++) {
          int X = x + ox[k], Y = y + oy[k]; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; int j = Y * W + X;
          if (zz[j] > zz[i] + L.oz && (obj[j] != obj[i] || zz[j] > zz[i] + L.oz * 6)) { s *= 1 - .8f * L.outline; break; }
        }
      }
      float fr = 1 - sat(dot(N, V)); fr = fr * fr * fr * L.rim;
      float fg = sat((zz[i] - L.f0) / (L.f1 - L.f0));
      s = s * (1 - .55f * fg) + em[i];
      V3 c = ramp(mat[i], s, x, y, L.dith);
      c = c + L.rimCol * fr + add;
      col[i] = mix(c, L.fog, fg * (1 - sat(em[i])));
      if (em[i] > .45f) glow[i] += RAMP[mat[i]][5] * ((em[i] - .35f) * .9f * (1 - .7f * fg));
    }
    clearG();
  }
};

// ---- glow, 2D sprites, post ----------------------------------------------------------------------
inline void addGlow(Frame& F, float cx, float cy, float r, V3 c, float k = 1) {
  int x0 = std::max(0, int(cx - r)), x1 = std::min(W - 1, int(cx + r)), y0 = std::max(0, int(cy - r)), y1 = std::min(H - 1, int(cy + r));
  for (int y = y0; y <= y1; y++) for (int x = x0; x <= x1; x++) {
    float d = std::sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy)) / r; if (d >= 1) continue; float a = (1 - d); F.col[y * W + x] += c * (a * a * k);
  }
}
inline void px(Frame& F, int x, int y, V3 c) { if (x >= 0 && y >= 0 && x < W && y < H) F.col[y * W + x] = c; }
inline void pxAdd(Frame& F, int x, int y, V3 c) { if (x >= 0 && y >= 0 && x < W && y < H) F.col[y * W + x] += c; }
inline void line(Frame& F, float x0, float y0, float x1, float y1, V3 c, bool add = false) {
  int n = (int)std::max(std::fabs(x1 - x0), std::fabs(y1 - y0)) + 1; if (n > 2000) return;
  for (int i = 0; i <= n; i++) { float t = i / (float)n; int x = (int)std::floor(mix(x0, x1, t)), y = (int)std::floor(mix(y0, y1, t)); add ? pxAdd(F, x, y, c) : px(F, x, y, c); }
}
inline void rect(Frame& F, int x0, int y0, int x1, int y1, V3 c, float a = 1) {
  for (int y = std::max(0, y0); y < std::min(H, y1); y++) for (int x = std::max(0, x0); x < std::min(W, x1); x++) F.col[y * W + x] = mix(F.col[y * W + x], c, a);
}
// small shaded ball in screen space
inline void ball(Frame& F, float cx, float cy, float r, int m, float s0 = .35f, float s1 = 1.f, bool outl = true) {
  int R = (int)std::ceil(r + 1);
  int X = (int)std::floor(cx), Y = (int)std::floor(cy);
  for (int y = -R; y <= R; y++) for (int x = -R; x <= R; x++) {
    float d = std::sqrt(float(x * x + y * y)); if (d > r + (outl ? .9f : 0.f)) continue;
    if (d > r) { px(F, X + x, Y + y, RAMP[m][0]); continue; }
    float s = s0 + (s1 - s0) * sat(.75f - (x + y * 1.3f) / (r * 3.2f + .8f) - .25f * d / (r + .01f)); px(F, X + x, Y + y, RAMP[m][(int)clampf(s * 7 + .5f, 0, 7)]);
  }
}
// bloom from the glow buffer (emissive pixels), kept coarse so it dithers into rings
inline void bloom(Frame& F, float k = 1) {
  constexpr int S = 3, w = W / S, h = H / S; static thread_local std::vector<V3> a, b; a.assign(w * h, V3{}); b.assign(w * h, V3{});
  for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) a[(y / S) * w + x / S] += F.glow[y * W + x] * (1.f / (S * S));
  for (int it = 0; it < 2; it++) {
    for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) { V3 s{}; for (int d = -4; d <= 4; d++) { int X = clampf(x + d, 0, w - 1); s += a[y * w + X] * ((5 - std::abs(d)) / 25.f); } b[y * w + x] = s; }
    for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) { V3 s{}; for (int d = -4; d <= 4; d++) { int Y = clampf(y + d, 0, h - 1); s += b[Y * w + x] * ((5 - std::abs(d)) / 25.f); } a[y * w + x] = s; }
  }
  for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) {
    float fx = (x + .5f) / S - .5f, fy = (y + .5f) / S - .5f; int ix = clampf(std::floor(fx), 0, w - 2), iy = clampf(std::floor(fy), 0, h - 2); fx = sat(fx - ix); fy = sat(fy - iy);
    V3 g = mix(mix(a[iy * w + ix], a[iy * w + ix + 1], fx), mix(a[(iy + 1) * w + ix], a[(iy + 1) * w + ix + 1], fx), fy);
    F.col[y * W + x] += g * k;
  }
}
inline void vignette(Frame& F, float k, float r0 = .62f) {
  for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) { float dx = (x - W * .5f) / (W * .5f), dy = (y - H * .5f) / (H * .5f); float d = std::sqrt(dx * dx * .8f + dy * dy * .7f); float a = 1 - k * smooth(r0, 1.25f, d); F.col[y * W + x] = F.col[y * W + x] * a; }
}
inline void quantise(const Frame& F, uint8_t* out, float dith = .06f) {
  for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) {
    V3 c = F.col[y * W + x]; float lum = .3f * c.x + .6f * c.y + .1f * c.z; float o = (bayer(x, y) - .5f) * dith * (.35f + 1.1f * sat(lum));
    auto q = [&](float v) { int i = int((v + o) * LN); return i < 0 ? 0 : i >= LN ? LN - 1 : i; };
    V3 p = PAL[LUT[(q(c.x) * LN + q(c.y)) * LN + q(c.z)]]; int i = (y * W + x) * 3;
    out[i] = uint8_t(p.x * 255 + .5f); out[i + 1] = uint8_t(p.y * 255 + .5f); out[i + 2] = uint8_t(p.z * 255 + .5f);
  }
}

// ---- SDF helpers ----------------------------------------------------------------------------------
inline float smin(float a, float b, float k) { float h = sat(.5f + .5f * (b - a) / k); return mix(b, a, h) - k * h * (1 - h); }
inline float smax(float a, float b, float k) { return -smin(-a, -b, k); }
inline float sdCap(V3 p, V3 a, V3 b, float r) { V3 pa = p - a, ba = b - a; float h = sat(dot(pa, ba) / dot(ba, ba)); return len(pa - ba * h) - r; }
inline float sdCone(V3 p, V3 a, V3 b, float r1, float r2) { V3 pa = p - a, ba = b - a; float h = sat(dot(pa, ba) / dot(ba, ba)); return (len(pa - ba * h) - mix(r1, r2, h)) * .95f; }
inline float sdEll(V3 p, V3 r) { V3 q{p.x / r.x, p.y / r.y, p.z / r.z}; float k0 = len(q); V3 g{q.x / r.x, q.y / r.y, q.z / r.z}; float k1 = len(g); return k1 < 1e-6f ? -std::min(r.x, std::min(r.y, r.z)) : k0 * (k0 - 1) / k1; }
inline float sdBox(V3 p, V3 b, float r = 0) { V3 q{std::fabs(p.x) - b.x + r, std::fabs(p.y) - b.y + r, std::fabs(p.z) - b.z + r}; V3 m{std::max(q.x, 0.f), std::max(q.y, 0.f), std::max(q.z, 0.f)}; return len(m) + std::min(std::max(q.x, std::max(q.y, q.z)), 0.f) - r; }
inline float sdSeg(V2 p, V2 a, V2 b, float* t = nullptr) { V2 pa = p - a, ba = b - a; float h = sat(dot(pa, ba) / std::max(1e-9f, dot(ba, ba))); if (t) *t = h; return len(pa - ba * h); }

struct Surf { int mat = PURPLE; float tint = 1, em = 0; int obj = 0; };
// Generic ray-march of a scene SDF. dist(p) -> float, surf(p) -> Surf
template <class D, class S>
void march(Frame& F, const Cam& c, D dist, S surf, float t0, float t1, int steps = 90, float relax = .85f, float eps = .0025f, int x0 = 0, int y0 = 0, int x1 = W, int y1 = H) {
  F.eye = c.o;
  for (int y = y0; y < y1; y++) for (int x = x0; x < x1; x++) {
    int i = y * W + x; V3 rd = c.ray(x, y); float t = t0, tm = std::min(t1, F.z[i]); bool hit = false;
    for (int k = 0; k < steps && t < tm; k++) { float d = dist(c.o + rd * t); if (d < eps * (1 + t * .4f)) { hit = true; break; } t += d * relax; }
    if (!hit) continue;
    V3 P = c.o + rd * t; float e = eps * 1.5f * (1 + t * .3f);
    V3 n = V3{1, -1, -1} * dist(P + V3{e, -e, -e}) + V3{-1, -1, 1} * dist(P + V3{-e, -e, e}) + V3{-1, 1, -1} * dist(P + V3{-e, e, -e}) + V3{1, 1, 1} * dist(P + V3{e, e, e});
    Surf s = surf(P); F.put(i, t, norm(n), P, s.mat, s.obj, s.tint, s.em);
  }
}
// Screen-space bounds of a sphere. returns false when invisible
inline bool bounds(const Cam& c, V3 p, float r, int& x0, int& y0, int& x1, int& y1) {
  V3 d = p - c.o; float z = dot(d, c.f); if (z < -r) return false;
  if (z < r * 1.05f) { if (len(d) > r * 1.05f && z <= 0) return false; x0 = y0 = 0; x1 = W; y1 = H; return true; }
  float q = 1 / (z * z - r * r), dd = dot(d, d); float sx = W * .5f + dot(d, c.r) * c.foc * z * q, sy = H * .5f - dot(d, c.u) * c.foc * z * q, R = c.foc * r * std::sqrt(std::max(0.f, dd - r * r)) * q + 1.5f; if (R > 3000) { x0 = y0 = 0; x1 = W; y1 = H; return true; }
  x0 = std::max(0.f, sx - R); x1 = std::min<float>(W, sx + R + 1); y0 = std::max(0.f, sy - R); y1 = std::min<float>(H, sy + R + 1); return x0 < x1 && y0 < y1;
}
template <class D, class S>
void marchObj(Frame& F, const Cam& c, V3 p, float r, D dist, S surf, int steps = 40, float relax = .9f, float eps = .002f) {
  int x0, y0, x1, y1; if (!bounds(c, p, r, x0, y0, x1, y1)) return; float d = len(p - c.o);
  march(F, c, dist, surf, std::max(.01f, d - r * 1.05f), d + r * 1.05f, steps, relax, eps, x0, y0, x1, y1);
}
inline void sphere(Frame& F, const Cam& c, V3 p, float r, int m, int obj, float tint = 1, float em = 0) {
  int x0, y0, x1, y1; if (!bounds(c, p, r, x0, y0, x1, y1)) return; F.eye = c.o; V3 oc = c.o - p; float cc = dot(oc, oc) - r * r; if (cc < 0) return;
  for (int y = y0; y < y1; y++) for (int x = x0; x < x1; x++) { V3 rd = c.ray(x, y); float b = dot(oc, rd), h = b * b - cc; if (h < 0) continue; float t = -b - std::sqrt(h); if (t < 0) continue; V3 P = c.o + rd * t; F.put(y * W + x, t, (P - p) * (1 / r), P, m, obj, tint, em); }
}
inline void ellipsoid(Frame& F, const Cam& c, V3 p, V3 r, V3 ax, int m, int obj, float tint = 1, float em = 0) {
  // ax: direction of the local y axis
  V3 Y = norm(ax), X = norm(cross(std::fabs(Y.y) < .9f ? V3{0, 1, 0} : V3{1, 0, 0}, Y)), Z = cross(X, Y); float R = std::max(r.x, std::max(r.y, r.z));
  int x0, y0, x1, y1; if (!bounds(c, p, R, x0, y0, x1, y1)) return; F.eye = c.o; V3 oc = c.o - p; V3 o{dot(oc, X) / r.x, dot(oc, Y) / r.y, dot(oc, Z) / r.z}; float cc = dot(o, o) - 1; if (cc < 0) return;
  for (int y = y0; y < y1; y++) for (int x = x0; x < x1; x++) {
    V3 rd = c.ray(x, y), d{dot(rd, X) / r.x, dot(rd, Y) / r.y, dot(rd, Z) / r.z}; float a = dot(d, d), b = dot(o, d), h = b * b - a * cc; if (h < 0) continue; float t = (-b - std::sqrt(h)) / a; if (t < 0) continue;
    V3 q = o + d * t; V3 n = norm(X * (q.x / r.x) + Y * (q.y / r.y) + Z * (q.z / r.z)); F.put(y * W + x, t, n, c.o + rd * t, m, obj, tint, em);
  }
}
inline void capsule(Frame& F, const Cam& c, V3 a, V3 b, float r, int m, int obj, float tint = 1, float em = 0) {
  V3 mid = (a + b) * .5f; float R = len(b - a) * .5f + r; int x0, y0, x1, y1; if (!bounds(c, mid, R, x0, y0, x1, y1)) return; F.eye = c.o;
  float sxa, sya, sxb, syb; float za = c.proj(a, sxa, sya), zb = c.proj(b, sxb, syb);
  if (za > r * 2 && zb > r * 2) { float pr = c.foc * r / std::max(.05f, std::min(za, zb) - r) + 2; x0 = std::max(x0, int(std::min(sxa, sxb) - pr)); x1 = std::min(x1, int(std::max(sxa, sxb) + pr) + 1); y0 = std::max(y0, int(std::min(sya, syb) - pr)); y1 = std::min(y1, int(std::max(sya, syb) + pr) + 1); }
  V3 ba = b - a, oa = c.o - a; float baba = dot(ba, ba), baoa = dot(ba, oa), oaoa = dot(oa, oa);
  for (int y = y0; y < y1; y++) for (int x = x0; x < x1; x++) {
    V3 rd = c.ray(x, y); float bard = dot(ba, rd), rdoa = dot(rd, oa); float A = baba - bard * bard, B = baba * rdoa - baoa * bard, C = baba * oaoa - baoa * baoa - r * r * baba, h = B * B - A * C; if (h < 0) continue;
    float t = (-B - std::sqrt(h)) / A, yy = baoa + t * bard;
    if (!(yy > 0 && yy < baba)) { V3 oc = yy <= 0 ? oa : c.o - b; float b2 = dot(rd, oc), c2 = dot(oc, oc) - r * r, h2 = b2 * b2 - c2; if (h2 < 0) continue; t = -b2 - std::sqrt(h2); }
    if (t < 0) continue; V3 P = c.o + rd * t, pa = P - a; float hh = sat(dot(pa, ba) / baba); F.put(y * W + x, t, (pa - ba * hh) * (1 / r), P, m, obj, tint, em);
  }
}
// Biconcave red blood cell (Evans-Fung profile), optional parachute bend. ax = disc axis.
inline void rbc(Frame& F, const Cam& c, V3 p, V3 ax, float R, float bend, int m, int obj, float tint = 1, float em = 0) {
  V3 Y = norm(ax), X = norm(cross(std::fabs(Y.y) < .9f ? V3{0, 1, 0} : V3{1, 0, 0}, Y)), Z = cross(X, Y);
  float B = R * (1.06f + std::fabs(bend) * .5f); int x0, y0, x1, y1; if (!bounds(c, p, B, x0, y0, x1, y1)) return; F.eye = c.o;
  V3 oc = c.o - p; V3 o{dot(oc, X) / R, dot(oc, Y) / R, dot(oc, Z) / R}; float BB = B / R, cc = dot(o, o) - BB * BB;
  auto f = [&](V3 q) { float r2 = q.x * q.x + q.z * q.z, w = .2072f + 2.0026f * r2 - 1.1228f * r2 * r2; if (r2 > 1.3f) w = .7f; float yy = q.y - bend * (r2 - .4f); return yy * yy - .25f * (1 - r2) * w * w; };
  for (int y = y0; y < y1; y++) for (int x = x0; x < x1; x++) {
    V3 rd = c.ray(x, y), d{dot(rd, X), dot(rd, Y), dot(rd, Z)}; float b = dot(o, d), h = b * b - cc; if (h < 0) continue; h = std::sqrt(h);
    float ta = std::max(0.f, -b - h), tb = -b + h; if (tb < 0) continue; const int N = 26; float dt = (tb - ta) / N, t = ta, pf = f(o + d * ta); bool hit = pf < 0; float th = ta;
    for (int k = 1; k <= N && !hit; k++) { t = ta + dt * k; float v = f(o + d * t); if (v < 0) { float lo = t - dt, hi = t; for (int q = 0; q < 5; q++) { float md = (lo + hi) * .5f; if (f(o + d * md) < 0) hi = md; else lo = md; } th = hi; hit = true; } }
    if (!hit) continue; V3 q = o + d * th; const float e = .02f; V3 g{f(q + V3{e, 0, 0}) - f(q - V3{e, 0, 0}), f(q + V3{0, e, 0}) - f(q - V3{0, e, 0}), f(q + V3{0, 0, e}) - f(q - V3{0, 0, e})}; g = norm(g);
    F.put(y * W + x, th * R, X * g.x + Y * g.y + Z * g.z, c.o + rd * (th * R), m, obj, tint, em);
  }
}
// O2 molecule: two bonded cyan balls, drawn in world space over resolved colour
inline void o2(Frame& F, const Cam& c, V3 p, float r, float ang, float bright = 1, const std::vector<float>* zb = nullptr, int m = CYAN) {
  float sx, sy; float z = c.proj(p, sx, sy); if (z < .05f || sx < -20 || sy < -20 || sx > W + 20 || sy > H + 20) return; if (zb) { int X = clampf(sx, 0, W - 1), Y = clampf(sy, 0, H - 1); if ((*zb)[Y * W + X] < z * .985f) return; }
  float R = clampf(c.foc * r / z, .8f, 7); float dx = cosf(ang) * R * .95f, dy = sinf(ang) * R * .95f; addGlow(F, sx, sy, R * 4.5f + 2, RAMP[m][4], .38f * bright);
  float s0 = .3f * bright, s1 = 1.05f * bright; ball(F, sx - dx, sy - dy, R, m, s0, s1); ball(F, sx + dx, sy + dy, R, m, s0, s1);
}

// ---- pixel fonts ------------------------------------------------------------------------------------
static const uint8_t FONT5[95][5] = {
  {0,0,0,0,0},{0,0,0x5F,0,0},{0,7,0,7,0},{0x14,0x7F,0x14,0x7F,0x14},{0x24,0x2A,0x7F,0x2A,0x12},{0x23,0x13,8,0x64,0x62},{0x36,0x49,0x56,0x20,0x50},{0,0,7,0,0},{0,0x1C,0x22,0x41,0},{0,0x41,0x22,0x1C,0},{0x2A,0x1C,0x7F,0x1C,0x2A},{8,8,0x3E,8,8},{0,0x80,0x60,0,0},{8,8,8,8,8},{0,0,0x60,0x60,0},{0x20,0x10,8,4,2},
  {0x3E,0x51,0x49,0x45,0x3E},{0,0x42,0x7F,0x40,0},{0x72,0x49,0x49,0x49,0x46},{0x21,0x41,0x49,0x4D,0x33},{0x18,0x14,0x12,0x7F,0x10},{0x27,0x45,0x45,0x45,0x39},{0x3C,0x4A,0x49,0x49,0x31},{0x41,0x21,0x11,9,7},{0x36,0x49,0x49,0x49,0x36},{0x46,0x49,0x49,0x29,0x1E},{0,0,0x14,0,0},{0,0x40,0x34,0,0},{0,8,0x14,0x22,0x41},{0x14,0x14,0x14,0x14,0x14},{0,0x41,0x22,0x14,8},{2,1,0x59,9,6},
  {0x3E,0x41,0x5D,0x59,0x4E},{0x7C,0x12,0x11,0x12,0x7C},{0x7F,0x49,0x49,0x49,0x36},{0x3E,0x41,0x41,0x41,0x22},{0x7F,0x41,0x41,0x41,0x3E},{0x7F,0x49,0x49,0x49,0x41},{0x7F,9,9,9,1},{0x3E,0x41,0x41,0x51,0x73},{0x7F,8,8,8,0x7F},{0,0x41,0x7F,0x41,0},{0x20,0x40,0x41,0x3F,1},{0x7F,8,0x14,0x22,0x41},{0x7F,0x40,0x40,0x40,0x40},{0x7F,2,0x1C,2,0x7F},{0x7F,4,8,0x10,0x7F},{0x3E,0x41,0x41,0x41,0x3E},
  {0x7F,9,9,9,6},{0x3E,0x41,0x51,0x21,0x5E},{0x7F,9,0x19,0x29,0x46},{0x26,0x49,0x49,0x49,0x32},{1,1,0x7F,1,1},{0x3F,0x40,0x40,0x40,0x3F},{0x1F,0x20,0x40,0x20,0x1F},{0x3F,0x40,0x38,0x40,0x3F},{0x63,0x14,8,0x14,0x63},{3,4,0x78,4,3},{0x61,0x51,0x49,0x45,0x43},{0,0x7F,0x41,0x41,0},{2,4,8,0x10,0x20},{0,0x41,0x41,0x7F,0},{4,2,1,2,4},{0x40,0x40,0x40,0x40,0x40},
  {0,3,7,8,0},{0x20,0x54,0x54,0x54,0x78},{0x7F,0x48,0x44,0x44,0x38},{0x38,0x44,0x44,0x44,0x28},{0x38,0x44,0x44,0x48,0x7F},{0x38,0x54,0x54,0x54,0x18},{0,8,0x7E,9,2},{0x18,0xA4,0xA4,0xA4,0x7C},{0x7F,8,4,4,0x78},{0,0x44,0x7D,0x40,0},{0x40,0x80,0x84,0x7D,0},{0x7F,0x10,0x28,0x44,0},{0,0x41,0x7F,0x40,0},{0x7C,4,0x18,4,0x78},{0x7C,8,4,4,0x78},{0x38,0x44,0x44,0x44,0x38},
  {0xFC,0x24,0x24,0x24,0x18},{0x18,0x24,0x24,0x18,0xFC},{0x7C,8,4,4,8},{0x48,0x54,0x54,0x54,0x24},{4,4,0x3F,0x44,0x24},{0x3C,0x40,0x40,0x20,0x7C},{0x1C,0x20,0x40,0x20,0x1C},{0x3C,0x40,0x30,0x40,0x3C},{0x44,0x28,0x10,0x28,0x44},{0x4C,0x90,0x90,0x90,0x7C},{0x44,0x64,0x54,0x4C,0x44},{0,8,0x36,0x41,0},{0,0,0x77,0,0},{0,0x41,0x36,8,0},{2,1,2,4,2}};
struct Glyph { int w; uint8_t c[8]; };
// decodes one UTF-8 character of the few we use, advances i
inline Glyph glyph(const std::string& s, size_t& i) {
  unsigned char ch = s[i]; Glyph g{}; 
  if (ch == 0xE2 && i + 2 < s.size()) { unsigned char e = s[i + 2]; i += 3; if (e == 0x94) { g.w = 8; for (int k = 0; k < 8; k++) g.c[k] = 8; return g; } g.w = 2; g.c[0] = 7; return g; }
  if (ch == 0xC2 && i + 1 < s.size()) { i += 2; g.w = 2; g.c[0] = g.c[1] = 0x18; return g; }
  i++; if (ch == ' ') { g.w = 3; return g; } if (ch < 33 || ch > 126) { g.w = 3; return g; }
  const uint8_t* f = FONT5[ch - 32]; int a = 0, b = 4; while (a < 4 && !f[a]) a++; while (b > a && !f[b]) b--; g.w = b - a + 1; for (int k = 0; k < g.w; k++) g.c[k] = f[a + k]; if (ch == '\'') { g.w = 1; g.c[0] = 7; } return g;
}
inline int textW(const std::string& s, int k) { int w = 0; for (size_t i = 0; i < s.size();) { Glyph g = glyph(s, i); w += (g.w + 1) * k; } return w - k; }
// Draw one glyph at 1x or at 2x (Scale2x smoothing, so diagonals stay on the native pixel grid)
inline void drawGlyph(Frame& F, const Glyph& g, int x, int y, int k, V3 c, float a = 1) {
  auto on = [&](int cx, int cy) { return cx >= 0 && cx < g.w && cy >= 0 && cy < 8 && (g.c[cx] >> cy & 1); };
  auto P = [&](int X, int Y) { if (X >= 0 && Y >= 0 && X < W && Y < H) { V3& d = F.col[Y * W + X]; d = a >= 1 ? c : mix(d, c, a); } };
  for (int cy = 0; cy < 8; cy++) for (int cx = -1; cx <= g.w; cx++) {
    if (k == 1) { if (on(cx, cy)) P(x + cx, y + cy); continue; }
    if (k == 2) {
      bool e = on(cx, cy), b = on(cx, cy - 1), d = on(cx - 1, cy), f = on(cx + 1, cy), h = on(cx, cy + 1); bool q[4] = {e, e, e, e};
      if (b != h && d != f) { q[0] = d == b ? d : e; q[1] = b == f ? f : e; q[2] = d == h ? d : e; q[3] = h == f ? f : e; }
      if (e) { for (int t = 0; t < 4; t++) q[t] = q[t] || true; }
      if (q[0]) P(x + cx * 2, y + cy * 2); if (q[1]) P(x + cx * 2 + 1, y + cy * 2); if (q[2]) P(x + cx * 2, y + cy * 2 + 1); if (q[3]) P(x + cx * 2 + 1, y + cy * 2 + 1); continue;
    }
    if (on(cx, cy)) for (int j = 0; j < k; j++) for (int i = 0; i < k; i++) P(x + cx * k + i, y + cy * k + j);
  }
}
inline void text(Frame& F, const std::string& s, int x, int y, int k, V3 c, V3 sh = {0, 0, 0}, bool shadow = true, float a = 1) {
  for (int pass = shadow ? 0 : 1; pass < 2; pass++) { int X = x; for (size_t i = 0; i < s.size();) { Glyph g = glyph(s, i);
    if (pass == 0) { for (int oy = -1; oy <= 1; oy++) for (int ox = -1; ox <= 1; ox++) if (ox || oy) drawGlyph(F, g, X + ox, y + oy, k, sh, a); drawGlyph(F, g, X + 1, y + k + 1, k, sh, a); }
    else drawGlyph(F, g, X, y, k, c, a); X += (g.w + 1) * k; } }
}

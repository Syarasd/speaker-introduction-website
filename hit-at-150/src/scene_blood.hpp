// The living bloodstream: arteriole -> capillary, muscle fibres and a myelinated axon beside it.
// Used for the opening (healthy) and again for the shock scene (dim, sparse), so the hero cell
// really does come back to the same place.
#pragma once
#include "core.hpp"
#include "timeline.hpp"
#include "scene_leg.hpp"

inline float heartEnv(int f, float ff) { // 0..1 bump after each beat
  static const Ev hb = heartBeats(); float e = 0;
  for (int b : hb) { float s = (ff - b) / FPS; if (s >= 0 && s < 1) e = std::max(e, expf(-7 * s) * smooth(0, .05f, s) * 1.25f); float s2 = s - dub(b) / float(FPS); if (s2 >= 0 && s2 < 1) e = std::max(e, .55f * expf(-9 * s2) * smooth(0, .04f, s2) * 1.2f); }
  return e;
}
// hero position along the vessel, integrated once
struct HeroPath {
  std::vector<float> x; static constexpr int SUB = 4; static constexpr float T0 = -3;
  HeroPath() { float v = 0, p = -3 * 5.0f; for (int i = 0; i < 24 * SUB * 100; i++) { float t = T0 + i / float(FPS * SUB); x.push_back(p); float hp = heartEnv(0, t * FPS);
      float base = t < 20 ? mix(5.2f, 2.7f, smooth(3.4f, 4.9f, t)) * (.72f + .75f * hp) : (t > 58 ? mix(2.0f, .55f, smooth(66.0f, 69.5f, t)) * (.6f + .9f * hp) : 0); v = base; p += v / (FPS * SUB); } }
  float at(float t) const { float i = (t - T0) * FPS * SUB; int k = clampf(i, 0, x.size() - 2); return mix(x[k], x[k + 1], sat(i - k)); }
};
inline const HeroPath& hero() { static HeroPath h; return h; }
inline V2 axisAt(float x) { return {.55f * sinf(x * .17f) + .3f * sinf(x * .37f + 1), .5f * sinf(x * .13f + 2)}; }
inline V3 onAxis(float x) { V2 a = axisAt(x); return {x, a.x, a.y}; }

struct BloodOpt { float health = 1; bool shock = false; };

inline void sceneBlood(Frame& F, float t, int f, BloodOpt opt = {}) {
  const float T = opt.shock ? t : t; float hx = hero().at(T); static const float x0 = hero().at(3.2f) + 4, x1 = x0 + 8;
  auto RR = [&](float x) { return mix(3.4f, 1.38f, smooth(x0, x1, x)); };
  float hb = heartEnv(f, t * FPS); float dim = 1 - opt.health;
  // --- camera: chase from behind, then swing to the side as the vessel narrows
  float sw = opt.shock ? 1 : eio(lin(3.3f, 5.1f, t)); V3 hp = onAxis(hx); float hr = opt.shock ? 0 : .35f * sinf(t * 1.1f); hp.y += hr * (1 - sw) * 1.6f; hp.z += (1 - sw) * .5f * cosf(t * .9f);
  float phi = mix(0, PI * .5f, sw), rad = mix(4.3f, 10.4f, sw); if (!opt.shock && t > 7.6f) rad += 26 * ein(lin(7.6f, 8.5f, t)) ;
  if (opt.shock) rad = mix(9.6f, 6.4f, eio(lin(65.5f, 69.8f, t)));
  V3 tgt = hp + V3{mix(3.2f, .9f, sw), mix(0, .25f, sw), 0}; V3 cp = hp + V3{-cosf(phi) * rad, mix(.55f, .9f, sw), sinf(phi) * rad};
  if (sw < 1) { V2 a = axisAt(cp.x); float lat = mix(0, 1, sw); cp.y = mix(a.x + .5f + .3f * sinf(t * .8f), cp.y, lat); cp.z = mix(a.y - .4f, cp.z, lat); }
  Cam c = lookAt(cp, tgt, mix(74, 52, sw), (1 - sw) * .16f * sinf(t * .7f));
  F.clear(mix(hexc(0x2e0a24), hexc(0x150925), sw));
  // background tissue haze, parallax
  if (t > 3.1f) for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) { V3 rd = c.ray(x, y); if (!opt.shock && rd.z > .02f) { float q = std::min(40.f, (7.5f - c.o.z) / rd.z); V3 P = c.o + rd * q; float w = P.y * .42f + .3f + .06f * sinf(P.x * .5f); float u = fract(w); float fade = sat(1.15f - q / 34); float st = fract(P.x * 1.35f + h1(int(std::floor(w)) + 9)); F.col[y * W + x] = ramp(u < .06f ? PURPLE : MUSCLE, u < .06f ? .1f : (.12f + .34f * sinf(u * PI)) * (st < .1f ? .6f : st < .5f ? 1.f : .84f) * fade, x, y, .8f); continue; } float k = std::min(26.f, (-9 - c.o.z) / std::min(-.05f, rd.z)); V3 P = c.o + rd * k; float n = fbm2(P.x * .35f, P.y * .5f, 3), n2 = fbm2(P.x * .9f + 9, P.y * 1.6f + 4, 2); F.col[y * W + x] = ramp(PURPLE, (.12f + .42f * n * n + (n2 > .62f ? .1f : 0)) * mix(1, .5f, dim), x, y, 1.0f); }
  float cut = opt.shock ? .15f : mix(4.6f, .12f, eio(lin(3.2f, 4.5f, t))); V2 cd = norm(V2{.18f, 1});
  float con = 0; { float s = mod(t, 1.0f); con = smooth(0, .16f, s) * (1 - smooth(.22f, .75f, s)); con *= opt.health; }
  const float mcx = opt.shock ? hx : hero().at(6.4f);
  struct Fib { float y, z, r; }; static const Fib fib[] = {{3.55f, -.4f, 1.55f}, {4.0f, -3.9f, 1.7f}, {6.7f, -2.0f, 1.7f}, {-4.9f, -3.6f, 1.6f}, {.2f, -5.8f, 1.6f}, {-7.0f, -1.2f, 1.5f}, {7.4f, -5.6f, 1.8f}};
  const float axY = -3.35f, axZ = .2f, NODE = 4.4f;
  auto fibd = [&](V3 p, int& bi) { float d = 1e9; for (int i = 0; i < 7; i++) { float of = RR(p.x) - 1.38f, yy = fib[i].y + .18f * sinf(p.x * .21f + i * 2.f) + (fib[i].y > .5f ? of : fib[i].y < -.5f ? -of : 0), zz = fib[i].z - (fib[i].z < -3 ? of : 0); float cc = con * smooth(0, 1, .75f + .25f * sinf(i * 1.7f)); float dy = p.y - yy, dz = p.z - zz, r = std::sqrt(dy * dy + dz * dz); float R = fib[i].r * (1 + .1f * cc); float q = r - R; if (q < .3f) q += .035f * sinf(atan2f(dy, dz) * 9); if (q < d) d = q, bi = i; } return d; };
  auto axd = [&](V3 p, int& nd, float& u) { float yy = axY + .22f * sinf(p.x * .19f + .7f) - (RR(p.x) - 1.38f), dy = p.y - yy, dz = p.z - axZ, r = std::sqrt(dy * dy + dz * dz); nd = (int)std::floor(p.x / NODE + .5f); u = std::fabs(p.x / NODE - nd); float R = .24f + .46f * smooth(.06f, .13f, u); return (r - R) * .8f; };
  float bulk = 0;
  auto wall = [&](V3 p, float& inner) { V2 a = axisAt(p.x); float dy = p.y - a.x, dz = p.z - a.y, r = std::sqrt(dy * dy + dz * dz), R = RR(p.x) * (1 + .035f * hb * sinf(p.x * .5f - t * 5) + .03f * hb);
    if (std::fabs(r - R) < .8f) { float cs = 3.1f; float ang = atan2f(dy, dz) / TAU * 5; int row = (int)std::floor(ang + .5f); float xx = p.x / cs + .5f * (row & 1) + h1(row) * .3f; float du = (fract(xx) - .5f) * cs, da = (ang - row) * R * 1.25f; bulk = expf(-(du * du * 2.2f + da * da * 5)); R -= .17f * bulk; } else bulk = 0;
    inner = r - R; float th = .3f; float d = std::max(R - r, r - (R + th)); return std::max(d, (dy * cd.x + dz * cd.y) - cut - (sw < 1 ? std::max(0.f, p.x - hx - 2.5f) * 1.3f * (1 - sw) : 0.f)) * .82f; };
  float inn;
  auto dist = [&](V3 p) { float d = wall(p, inn); if (sw > 0 || opt.shock) { int a; float u; d = std::min(d, fibd(p, a)); d = std::min(d, axd(p, a, u)); } return d; };
  auto surf = [&](V3 p) { Surf s; float dw = wall(p, inn); float bk = bulk; int fi = 0, nd = 0; float u; float df = fibd(p, fi), da = axd(p, nd, u);
    if (dw < df && dw < da) { V2 a = axisAt(p.x); float cc = ((p.y - a.x) * cd.x + (p.z - a.y) * cd.y); s.mat = VESSEL; s.obj = 1;
      if (cc > cut + (sw < 1 ? std::max(0.f, p.x - hx - 2.5f) * 1.3f * (1 - sw) : 0.f) - .03f) { s.mat = VESSEL; s.tint = 1.35f; float r = inn; s.em = .12f; if (r > .2f) { s.tint = .8f; } }
      else { s.tint = .92f + .35f * smooth(.3f, .8f, bk) ; float cs = 3.1f; float ang = atan2f(p.y - a.x, p.z - a.y) / TAU * 5; int row = (int)std::floor(ang + .5f); float xx = fract(p.x / cs + .5f * (row & 1) + h1(row) * .3f); float ed = std::min(std::min(xx, 1 - xx) * cs, (.5f - std::fabs(ang - row)) * RR(p.x) * 1.25f + .1f * sinf(p.x * 3)); if (ed < .09f) s.tint *= .55f; if (bk > .72f) s.mat = PURPLE, s.tint *= 1.15f; }
    } else if (df < da) { s.mat = MUSCLE; s.obj = 10 + fi; float cc = con; float X = (p.x - mcx) / (1 - .17f * cc) + mcx; float b = fract(X / .74f + fi * .31f); s.tint = b < .07f ? .6f : b < .42f ? 1.08f : b < .5f ? .98f : b < .9f ? .86f : 1.08f; s.tint *= mix(1.f, 1.18f, cc); s.em = .16f * cc; float nx = p.x * .16f + fi * 3.1f; float ny = atan2f(p.y - fib[fi].y, p.z - fib[fi].z) * .8f; Vor v = voronoi(nx, ny + 7, .8f, fi); if (len(V2{v.d.x * 3.2f, v.d.y}) < .22f) { s.mat = PURPLE; s.tint = 1.05f; } }
    else { s.obj = 40; s.mat = PLATE; s.tint = u > .11f ? .82f + .1f * sinf(u * 40) : 1; if (u < .1f) { s.mat = CYAN; float e = 0; if (!opt.shock || t < 66.5f) for (int L = f - f % 12 - 36; L <= f; L += 12) { int nn = (int)std::floor((hx - 9) / NODE) ; float k = (t * FPS - L) / 3.f - (nd - nn); if (k >= 0) e = std::max(e, expf(-k * 1.1f)); } s.em = .95f * e * opt.health + (dim > 0 ? .1f * e : 0); s.tint = .55f + .5f * e; } }
    return s; };
  march(F, c, dist, surf, .03f, 60, sw > .5f ? 100 : 85, .88f, .004f);
  // --- cells
  V3 hero3 = onAxis(hx); { hero3.y += hr * (1 - sw) * 1.6f; hero3.z += (1 - sw) * .5f * cosf(t * .9f); }
  float hbend = mix(.12f, .42f, smooth(x0, x1, hx)); float tum = (1 - smooth(x0 - 3, x1, hx)); V3 hax = norm(V3{1, .8f * tum * sinf(t * .9f + .5f) - .25f, .75f * tum * cosf(t * .75f) + .18f}); if (opt.shock) hax = norm(V3{.75f, .35f * sinf(t * .8f), .7f + .3f * sinf(t * .55f)});
  rbc(F, c, hero3, hax, 1.05f, -hbend, HERO, 100, .8f, .0f);
  std::vector<V3> cellP; cellP.push_back(hero3);
  float gap = opt.shock ? 3.1f : 1.28f; int nah = opt.shock ? 3 : 9;
  for (int k = -3; k <= nah; k++) { if (k == 0) continue; if (!opt.shock && k < 0 && k > -2 && t < 4.5f) continue; if (opt.shock && (k == 1 || k == -1)) continue; float x = opt.shock ? hx + k * 5.2f : hero().at(T + k * gap); if (!opt.shock && k < 0 && x > hx - 7 && t < 5) continue; V3 p = onAxis(x); float w = 1 - smooth(x0, x1, x); p.y += w * 1.5f * sinf(k * 2.4f + t * .3f); p.z += w * 1.5f * cosf(k * 3.7f + t * .4f);
    V3 ax = norm(V3{1, .9f * w * sinf(k * 1.9f + t * .8f) + .22f * sinf(k * 5.f + t), .9f * w * cosf(k * 2.9f + t * .7f) + .2f}); rbc(F, c, p, ax, 1.0f, -mix(.05f, .42f, 1 - w), BLOOD, 101 + k + 5, opt.shock ? .7f : 1.f); cellP.push_back(p); }
  if (!opt.shock) for (int i = 0; i < 64; i++) { // arteriole crowd, each with its own speed and tumble
    float rho = .35f + .6f * std::sqrt(h2(i, 1)), th = h2(i, 2) * TAU + t * .25f * (h2(i, 3) - .5f), vr = 1.25f - .8f * rho * rho; float span = 46, x = mod(h2(i, 4) * span + hx * (vr - .85f) * 1.0f, span) + hx - 9; if (x > x0 - 1 || std::fabs(x - hx) < .1f) continue; if (x < hx - 2.6f && x > hx - 9) { if (rho < .8f) continue; }
    float R = 3.4f - 1.02f; V2 a = axisAt(x); V3 p{x, a.x + sinf(th) * rho * R * 1.02f, a.y + cosf(th) * rho * R * 1.02f}; if (len(p - hero3) < 2.0f) { V3 d = norm(p - hero3); p = hero3 + d * 2.0f; }
    V3 ax{sinf(i * 1.3f + t * (.6f + h2(i, 5))), cosf(i * 2.1f + t * .7f), sinf(i * 3.3f + t * .5f)}; if (i % 11 == 0) { ellipsoid(F, c, p, {.36f, .16f, .36f}, ax, PLATE, 200 + i, .9f); continue; }
    rbc(F, c, p, ax, .98f, .1f, BLOOD, 200 + i, .97f); }
  Light L; L.key = norm(mix(V3{-.5f, .7f, .35f}, V3{-.35f, .85f, .6f}, sw)); L.amb = .2f * mix(1, .3f, dim); L.kd = .74f * mix(1, .32f, dim); L.spec = .4f * (1 - dim); L.rimCol = mix(V3{.7f, .18f, .3f}, V3{.35f, .25f, .8f}, sw); L.rim = .5f * mix(1, .6f, dim); L.fog = mix(hexc(0x2e0a24), hexc(0x150925), sw); L.f0 = mix(5.5f, 12, sw); L.f1 = mix(27, 24 + (rad - 10) * 1.6f, sw); if (rad > 11 && !opt.shock) { L.f0 += rad - 10.4f; L.f1 += rad - 10.4f; } L.ao = .55f; L.aoZ = .7f; L.oz = .25f;
  L.pl.push_back({hero3 + V3{.3f, .6f, .8f}, 4.5f, .8f * mix(1, .7f, dim), {.45f, .18f, .08f}});
  std::vector<float> zb = F.z; F.resolve(L);
  // --- plasma specks drifting, never static
  for (int i = 0; i < 90; i++) { float vr = .6f + .7f * h2(i, 21), span = 30, x = mod(h2(i, 22) * span + hx * (vr - 1), span) + hx - 8, th = h2(i, 23) * TAU, rh = std::sqrt(h2(i, 24)) * .92f * RR(x); V2 a = axisAt(x); V3 p{x, a.x + sinf(th) * rh, a.y + cosf(th) * rh}; float sx, sy, z = c.proj(p, sx, sy); if (z < .5f || sx < 0 || sy < 0 || sx >= W || sy >= H) continue; int j = int(sy) * W + int(sx); if (zb[j] < z) continue; F.col[j] = RAMP[i % 3 ? VESSEL : FAT][z < 7 ? 6 : 5] * mix(1, .6f, dim); if (z < 4) px(F, sx + 1, sy, F.col[j]); }
  { float sx, sy, z = c.proj(hero3, sx, sy); if (z > .3f) addGlow(F, sx, sy, c.foc * 2.1f / z, RAMP[FIRE][4], .26f * mix(1, .8f, dim)); }
  // --- oxygen riding on the cells
  float gl = expf(-3 * since(o2Glint(), f));
  for (size_t k = 0; k < cellP.size(); k++) { if (sw < .6f && k > 2) break; int n = opt.shock ? (k == 0 ? 1 : 1) : 4; for (int j = 0; j < n; j++) { float a = j * TAU / 4 + t * .8f + k, r = .62f + .06f * sinf(t * 3 + j); V3 p = cellP[k] + V3{-.05f + .12f * sinf(t * 2 + j), sinf(a) * r, cosf(a) * r}; if (sw < .3f) p = cellP[k] + V3{-.35f, sinf(a) * r, cosf(a) * r}; { float ox, oy, oz = c.proj(p, ox, oy); if (k && oz > .3f && ox >= 0 && oy >= 0 && ox < W && oy < H && zb[int(oy) * W + int(ox)] < oz - .8f) continue; } o2(F, c, p, sw < .3f ? .085f : .1f, a * 2, (k == 0 ? .75f + .5f * gl : .7f) * mix(1, .6f, dim), sw < .6f && k ? &zb : nullptr); } }
  // --- oxygen transfers: leave the cell, cross the wall, land in the muscle on the beat
  auto ev = opt.shock ? o2Shock() : o2Capillary(); int k = 0; for (int e : ev) { k++; float s = (t * FPS - e) / 11.f + 1; if (s < 0 || s > 2.4f) continue; float te = e / float(FPS); float bx = hero().at(te) + (opt.shock ? .3f : -3.4f + 7.5f * h2(k, 3)); V3 A = onAxis(bx - .5f) + V3{0, .8f, .6f}; bool up = k % 4 != 2; int fj = up ? 0 : 3; V3 B{bx + .9f * (h2(k, 5) - .5f), up ? fib[0].y - fib[0].r * .8f : axY + 1.0f, up ? fib[0].z + fib[0].r * .72f : 1.0f}; (void)fj;
    if (s <= 1) { float q = eio(s); V3 p = mix(A, B, q) + V3{sinf(s * 9 + k) * .16f, 0, sinf(s * PI) * .9f}; o2(F, c, p, .15f, s * 5 + k, 1.15f); }
    else { float sx, sy, z = c.proj(B, sx, sy); if (z > 0) { float r = (s - 1) * 13; float a = 1 - (s - 1) / 1.4f; addGlow(F, sx, sy, 26, RAMP[CYAN][5], .55f * a); for (int i = 0; i < 10; i++) { float g = i * TAU / 10 + k; px(F, sx + cosf(g) * r, sy + sinf(g) * r, RAMP[CYAN][a > .5f ? 6 : 4]); } } } }
  if (opt.shock) for (auto& q : F.col) q = q * (1 - .5f * dim);
  { float sx, sy; if (!opt.shock) { c.proj(hero3, sx, sy); label(F, sx, sy, 176, 34, "RED BLOOD CELL", t, 5.1f, 6.5f, BLOOD); V3 p{hx + 3.2f, 2.9f, .9f}; c.proj(p, sx, sy); label(F, sx, sy, 372, 24, "MUSCLE FIBER", t, 5.6f, 7.5f, FIRE); c.proj({hx + 2.6f, axY, 1.0f}, sx, sy); label(F, sx, sy, 372, 188, "NERVE FIBER", t, 6.0f, 7.6f, CYAN); } else { c.proj(hero3, sx, sy); label(F, sx, sy, 330, 40, "THE SAME RED BLOOD CELL", t, 66.0f, 68.4f, FIRE); } }
}

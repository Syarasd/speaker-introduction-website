// The outside world: tissue pull-back, the crossing, the car, and (at the end) the ambulance.
#pragma once
#include "core.hpp"
#include "timeline.hpp"

constexpr float VCAR = 41.6667f, TC = 11.5f, DFREEZE = .35f; // 150 km/h; the freeze is about 8 ms before contact
struct Road { float ts = 0; float carX = 90, carZ = -.62f; bool car = true, ped = true, amb = false; float ambX = 80; float hit = 0; float rainStreak = 1; float turn = 0; float lightsOn = 1; float dark = 0; int flash = 0; float ground = 1; };

inline float sdPoly(V2 p, const V2* v, int n) {
  float d = dot(p - v[0], p - v[0]), s = 1;
  for (int i = 0, j = n - 1; i < n; j = i, i++) { V2 e = v[j] - v[i], w = p - v[i]; V2 b = w - e * sat(dot(w, e) / dot(e, e)); d = std::min(d, dot(b, b)); bool c1 = p.y >= v[i].y, c2 = p.y < v[j].y, c3 = e.x * w.y > e.y * w.x; if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s; }
  return s * std::sqrt(d);
}
inline float extr(float d2, float z, float h, float r) { V2 w{d2 + r, std::fabs(z) - h + r}; return std::min(std::max(w.x, w.y), 0.f) + len(V2{std::max(w.x, 0.f), std::max(w.y, 0.f)}) - r; }

// ---- car (nose at local x = 0, body extends to +x)
inline float carD(V3 p, int& part) {
  float bb = sdBox(p - V3{2.2f, .75f, 0}, {2.35f, .85f, 1.05f}); if (bb > .6f) { part = 0; return bb; }
  static const V2 body[] = {{.02f, .28f}, {-.02f, .5f}, {.05f, .72f}, {.35f, .86f}, {1.25f, .98f}, {3.7f, 1.02f}, {4.3f, .96f}, {4.4f, .6f}, {4.32f, .28f}};
  static const V2 cab[] = {{1.12f, .92f}, {1.95f, 1.4f}, {2.5f, 1.47f}, {3.2f, 1.42f}, {3.95f, .96f}};
  float taper = .06f * smooth(.6f, 0, p.x); float d = extr(sdPoly({p.x, p.y}, body, 9), p.z, .9f - taper, .09f); part = 1;
  for (float wx : {.86f, 3.45f}) { float cut = len(V2{p.x - wx, p.y - .34f}) - .41f; float side = .62f - std::fabs(p.z); d = std::max(d, -std::max(cut, side)); }
  float dc = extr(sdPoly({p.x, p.y}, cab, 5), p.z, .78f - .22f * sat((p.y - .95f) / .5f), .07f); if (dc < d) d = dc, part = 2;
  for (float wx : {.86f, 3.45f}) { V3 q = p - V3{wx, .34f, p.z > 0 ? .8f : -.8f}; float r = len(V2{q.x, q.y}); float dw = std::max(r - .34f, std::fabs(q.z) - .11f); if (dw < d) d = dw, part = 3; }
  return d;
}
inline Surf carS(V3 p, int part) {
  Surf s; s.obj = 60 + part; if (part == 3) { float wx = p.x < 2 ? .86f : 3.45f; float r = len(V2{p.x - wx, p.y - .34f}); s.mat = STEEL; s.tint = r < .2f ? 1.2f : .35f; return s; }
  s.mat = BLOOD; s.tint = 1.02f; bool front = p.x < .16f;
  if (part == 2) { bool pillar = std::fabs(p.x - 2.55f) < .05f || p.y > 1.38f; if (!pillar) { s.mat = NERVE; s.tint = .55f; } }
  else if (front) { float az = std::fabs(p.z); if (p.y > .56f && p.y < .76f && az > .46f && az < .84f) { s.mat = FAT; float hx = (az - .65f) / .19f, hy = (p.y - .66f) / .1f, hr = hx * hx + hy * hy; s.em = hr < .5f ? 1 : .55f; s.tint = 1; if (hr > .85f) { s.em = 0; s.mat = STEEL; } } else if (p.y > .52f && p.y < .68f && az < .42f) { s.mat = STEEL; s.tint = fract(p.y * 22) < .5f ? .4f : .9f; } else if (p.y < .5f) { s.mat = STEEL; s.tint = p.y < .36f ? .5f : (p.y > .44f ? 1.25f : 1.0f); } }
  else { if (std::fabs(p.x - 1.35f) < .015f || std::fabs(p.x - 2.55f) < .015f || std::fabs(p.x - 3.45f) < .01f) s.tint = .5f; if (p.y < .5f && (p.x < .5f || p.y < .36f)) { s.mat = STEEL; s.tint = p.y < .36f ? .5f : (p.y > .44f ? 1.25f : 1.0f); } if (p.x > 4.2f && p.y > .7f) s.em = .5f; }
  return s;
}
// ---- ambulance
inline float ambD(V3 p, int& part) {
  float bb = sdBox(p - V3{2.9f, 1.3f, 0}, {3.2f, 1.6f, 1.25f}); if (bb > .8f) { part = 0; return bb; }
  static const V2 nose[] = {{0, .35f}, {.0f, .95f}, {.55f, 1.15f}, {1.15f, 1.95f}, {2.1f, 2.05f}, {2.1f, .35f}}; float d = extr(sdPoly({p.x, p.y}, nose, 6), p.z, 1.0f, .1f); part = 1; float b = sdBox(p - V3{3.95f, 1.5f, 0}, {1.95f, 1.15f, 1.1f}, .08f); if (b < d) d = b, part = 2;
  float l = sdBox(p - V3{1.55f, 2.14f, 0}, {.16f, .1f, .8f}, .04f); if (l < d) d = l, part = 4; float l2 = sdBox(p - V3{2.12f, 2.72f, 0}, {.1f, .08f, .95f}, .03f); if (l2 < d) d = l2, part = 4;
  for (float wx : {1.0f, 4.7f}) { V3 q = p - V3{wx, .38f, p.z > 0 ? .9f : -.9f}; float dw = std::max(len(V2{q.x, q.y}) - .38f, std::fabs(q.z) - .14f); if (dw < d) d = dw, part = 3; } return d;
}
inline Surf ambS(V3 p, int part, int flash) {
  Surf s; s.obj = 70 + part; if (part == 3) { s.mat = STEEL; s.tint = .4f; return s; } if (part == 4) { bool L = p.z < 0; bool on = (flash == 1 && L) || (flash == 2 && !L); s.mat = L ? BLOOD : CYAN; s.em = on ? 1.f : .1f; return s; }
  s.mat = STEEL; s.tint = 1.35f; if (part == 1) { float az = std::fabs(p.z); if (p.y > 1.2f && p.y < 1.9f && az < .9f) { s.mat = NERVE; s.tint = .5f; } if (p.y > .68f && p.y < .9f && az > .55f && az < .92f && p.x < .4f) { s.mat = FAT; s.em = 1; } if (p.y < .6f) { s.tint = .7f; } }
  if (p.y > 1.02f && p.y < 1.2f && (part == 2 || p.x > .5f)) { s.mat = BLOOD; s.tint = 1.2f; } if (part == 2 && p.x < 2.2f) { float cx = std::fabs(p.z), cy = std::fabs(p.y - 2.3f); if ((cx < .08f && cy < .24f) || (cy < .08f && cx < .24f)) { s.mat = BLOOD; s.tint = 1.3f; } }
  return s;
}
// ---- pedestrian. faces +z, subject's left is +x (the side the car comes from)
struct Pose { V3 hipL, hipR, kneeL, kneeR, ankL, ankR, elL, elR, haL, haR, shL, shR, head, chest, pelv; float yaw; };
inline V3 ik(V3 a, V3 b, float l1, float l2, V3 fwd) { V3 d = b - a; float L = std::min(len(d), l1 + l2 - .001f); V3 n = norm(d); float x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = std::sqrt(std::max(0.f, l1 * l1 - x * x)); V3 f = norm(fwd - n * dot(fwd, n)); return a + n * x + f * h; }
inline Pose pedPose(const Road& r) {
  Pose q; float z0 = -(TC - r.ts) * 1.25f, ph = r.ts * TAU * .92f + 1.05f; float st = .27f, bob = .015f * cosf(ph * 2); V3 o{0, bob, z0}; float h = r.hit;
  q.pelv = o + V3{-.02f * h, .95f, 0}; q.chest = o + V3{0, 1.27f, .02f}; q.head = o + V3{0, 1.645f, .03f}; q.yaw = r.turn * 1.15f;
  auto foot = [&](float p) { return V2{st * cosf(p), .09f * std::max(0.f, -sinf(p))}; }; V2 fl = foot(ph), fr = foot(ph + PI); q.hipL = o + V3{.095f, .9f, 0}; q.hipR = o + V3{-.095f, .9f, 0};
  q.ankL = V3{.1f, .09f + fl.y, z0 + fl.x} + V3{-.16f * h, .02f * h, 0}; q.ankR = V3{-.1f, .09f + fr.y, z0 + fr.x}; q.kneeL = ik(q.hipL, q.ankL, .43f, .42f, {0, 0, 1}) + V3{-.13f * h, 0, 0}; q.kneeR = ik(q.hipR, q.ankR, .43f, .42f, {0, 0, 1});
  q.shL = o + V3{.19f, 1.41f, 0}; q.shR = o + V3{-.19f, 1.41f, 0}; float sw = .5f * cosf(ph); auto arm = [&](V3 s, float a, float side, V3& el, V3& ha) { el = s + V3{side * .05f, -.27f * cosf(a), -.27f * sinf(a)}; ha = el + V3{side * .01f, -.25f * cosf(a - .35f), -.25f * sinf(a - .35f) + .02f}; };
  arm(q.shL, sw, 1, q.elL, q.haL); arm(q.shR, -sw, -1, q.elR, q.haR); if (r.turn > 0) { V3 e{.27f, 1.2f, z0 + .16f}, hh{.36f, 1.42f, z0 + .22f}; float k = eio(r.turn); q.elL = mix(q.elL, e, k); q.haL = mix(q.haL, hh, k); } return q;
}
inline float pedD(V3 p, const Pose& q, int& part) {
  V3 c = q.pelv; float bb = sdBox(p - V3{c.x, .9f, c.z}, {.42f, .92f, .45f}); if (bb > .35f) { part = 0; return bb; }
  float d = 1e9; auto U = [&](float v, int k) { if (v < d) d = v, part = k; };
  float tor = smin(sdEll(p - q.chest, {.185f, .24f, .125f}), sdEll(p - q.pelv - V3{0, .06f, 0}, {.175f, .2f, .13f}), .09f); { V3 e = p - q.pelv; float k = sat((q.chest.y - p.y) / .45f); float rx = mix(.165f, .172f, k), rz = mix(.115f, .135f, k); float el = (std::sqrt(e.x * e.x / (rx * rx) + e.z * e.z / (rz * rz)) - 1) * rz; float hem = std::max(el, std::max(-(e.y + .13f), e.y - .25f)); tor = smin(std::max(tor, -(e.y + .13f)), hem, .03f); } tor = smin(tor, sdCap(p, q.shL + V3{-.04f, 0, 0}, q.shR + V3{.04f, 0, 0}, .065f), .06f); tor += .006f * sinf(p.y * 60 + sinf(p.x * 20)) * (p.y < 1.15f); U(tor, 1);
  U(std::min(sdCone(p, q.shL, q.elL, .062f, .052f), sdCone(p, q.elL, q.haL, .052f, .042f)), 2); U(std::min(sdCone(p, q.shR, q.elR, .062f, .052f), sdCone(p, q.elR, q.haR, .052f, .042f)), 3);
  auto hand = [&](V3 h, V3 e) { V3 dir = norm(h - e); return smin(sdCap(p, h, h + dir * .06f, .034f), sdCap(p, h + dir * .05f, h + dir * .11f, .022f), .02f); }; U(hand(q.haL, q.elL), 4); U(hand(q.haR, q.elR), 4);
  U(sdCone(p, q.hipL, q.kneeL, .088f, .062f), 5); U(sdCone(p, q.kneeL, q.ankL, .062f, .046f), 5); U(sdCone(p, q.hipR, q.kneeR, .088f, .062f), 6); U(sdCone(p, q.kneeR, q.ankR, .062f, .046f), 6);
  auto shoe = [&](V3 a) { return sdEll(p - a - V3{0, -.045f, .06f}, {.05f, .045f, .14f}); }; U(shoe(q.ankL), 7); U(shoe(q.ankR), 7);
  V3 hp = rotY(p - q.head, -q.yaw); U(sdCap(p, q.head + V3{0, -.2f, -.03f}, q.head + V3{0, -.08f, -.01f}, .052f), 8); float hd = smin(sdEll(hp, {.078f, .1f, .095f}), sdEll(hp - V3{0, -.065f, .025f}, {.052f, .055f, .06f}), .04f); hd = smin(hd, sdEll(hp - V3{0, -.01f, .1f}, {.013f, .022f, .02f}), .015f); U(hd, 9);
  float hair = sdEll(hp - V3{0, .022f, -.018f}, {.092f, .105f, .1f}); hair = std::max(hair, -(hp.y + .02f - hp.z * .0f + (hp.z > .03f ? -.055f : .06f))); hair += .006f * sinf(hp.x * 90 + hp.y * 30); U(hair, 10); return d * .85f;
}
inline Surf pedS(V3 p, const Pose& q, int part) {
  Surf s; s.obj = 80 + part; switch (part) { case 1: case 2: case 3: s.mat = JACKET; s.tint = .95f; if (part == 1 && std::fabs(p.x) < .008f && p.z > q.chest.z) s.tint = .5f; if (part == 1 && p.y > 1.4f && p.z > 0) s.tint = .8f; break; case 4: case 8: s.mat = SKIN; break; case 5: case 6: s.mat = NERVE; s.tint = .62f; break; case 7: s.mat = BONE; s.tint = p.y < .03f ? .7f : 1; break;
    case 9: { s.mat = SKIN; V3 h = rotY(p - q.head, -q.yaw); if (h.z > .06f && std::fabs(std::fabs(h.x) - .032f) < .011f && std::fabs(h.y - .004f) < .008f) s.mat = DARK, s.tint = .2f; if (h.z > .05f && std::fabs(h.y + .058f) < .005f && std::fabs(h.x) < .02f) s.tint = .6f; break; } case 10: s.mat = PURPLE; s.tint = .75f; break; } return s;
}
// ---- street, facades, sky as one ray function
inline V3 city(V3 o, V3 rd, int x, int y, float dark) {
  auto face = [&](float zp, float hmin, float hvar, int seed, float dim, V3& out) { if (rd.z * zp <= 0) return false; float t = (zp - o.z) / rd.z; if (t < 0 || t > 400) return false; float u = o.x + rd.x * t, v = o.y + rd.y * t; float bw = 7.5f; int b = (int)std::floor(u / bw + seed * .37f); float h = hmin + hvar * h2(b, seed + (zp > 0)); if (v > h || v < 0) return false; float lu = fract(u / bw + seed * .37f) * bw; float fog = sat(t / 130);
    float s = .12f + .1f * h2(b, seed + 9); if (lu < .25f || lu > bw - .1f) s *= .5f; int wx = (int)std::floor(lu / 1.25f), wy = (int)std::floor(v / 1.7f); float fx = fract(lu / 1.25f), fy = fract(v / 1.7f); int m = PURPLE; float e = 0; if (v > h - .35f) s += .12f;
    if (wy >= 1 && fx > .25f && fx < .75f && fy > .28f && fy < .78f && wx < 6 && lu > .3f) { float r = h3(b * 13 + wx, wy, seed + 3 + (zp > 0)); if (r < .3f) { m = r < .06f ? CYAN : FIRE; e = .45f + .9f * r; s = e * dim; } else { m = NERVE; s = .16f; } if (std::fabs(fx - .5f) < .03f) s *= .6f; }
    if (wy == 0) { bool shop = h2(b, seed + 44) < .5f; if (shop && lu > .8f && lu < bw - .8f && v > .5f && v < 1.5f + .8f) { m = b & 1 ? FIRE : CYAN; s = .36f * dim; if (fract(lu * .8f) < .06f) s = .1f; } else s *= .7f; }
    V3 c = ramp(m, s * (1 - .3f * dark), x, y, .5f); out = mix(c, hexc(0x230f3b), fog * .8f); return true; };
  V3 c; if (face(8, 7, 7, 1, 1, c) || face(-8, 7, 8, 2, 1, c)) return c; if (face(22, 16, 14, 5, .7f, c) || face(-22, 15, 16, 6, .7f, c)) return mix(c, hexc(0x230f3b), .5f);
  float h = sat(rd.y * 1.6f); V3 sky = mix(hexc(0x562353), hexc(0x0d0818), std::sqrt(h)); float cl = fbm2(rd.x / (rd.y + .25f) * 1.6f + 3, rd.z / (rd.y + .25f) * 1.6f, 3); sky = mix(sky, hexc(0x381a56), smooth(.5f, .75f, cl) * .6f * (1 - h)); if (h2(int(rd.x * 260), int(rd.y * 260 + rd.z * 77)) > .9965f && cl < .5f && h > .15f) sky = RAMP[NERVE][5]; return sky * (1 - .35f * dark);
}
inline void sceneRoad(Frame& F, const Cam& c, const Road& r, float t) {
  Pose q = pedPose(r); F.clear({0, 0, 0}); F.eye = c.o; const float gy = 0;
  auto ground = [&](V3 P, float tt, int x, int y, V3 rd) -> V3 { bool walk = std::fabs(P.z) > 4.2f; float n = vn2(P.x * 9, P.z * 9) * .5f + .5f * vn2(P.x * 31, P.z * 31); float s = walk ? .34f : .2f; s += (n - .5f) * .12f; int m = STEEL; if (walk) { if (fract(P.x * .8f) < .03f || fract(P.z * 1.2f) < .04f) s *= .6f; if (std::fabs(P.z) < 4.4f) s = .5f; }
    else { if (std::fabs(P.x) < 1.7f && fract(P.z / 1.1f + .23f) < .52f && std::fabs(P.z) < 4) s = .66f + (n - .5f) * .2f; else if (std::fabs(P.z) < .07f && fract(P.x / 6) < .5f && std::fabs(P.x) > 3) s = .55f; }
    float fall = 1; for (int k = 0; k < 2; k++) (void)k; { float lx = mod(P.x + 9, 18) - 9, lz = std::fabs(P.z) - 4.6f; float d2 = lx * lx + lz * lz; s *= .62f + .85f / (1 + d2 * .12f); }
    if (r.car && r.lightsOn > 0) { float dx = r.carX - P.x; if (dx > 0) { float dz = std::fabs(P.z - r.carZ) - .2f; float cone = sat(1 - (dz - .5f) / (1.0f + dx * .22f)); s += .5f * cone * expf(-dx * .055f) * (1 - expf(-dx * 2)); } } if (r.amb) { float dx = r.ambX - P.x; if (dx > 0) { float cone = sat(1 - (std::fabs(P.z) - .5f) / (1.2f + dx * .2f)); s += .4f * cone * expf(-dx * .05f); } }
    { float ax = P.x - q.pelv.x, az = P.z - q.pelv.z; if (r.ped) s *= 1 - .55f * expf(-(ax * ax * 6 + az * az * 5)); if (r.car) { float bx = P.x - r.carX; if (bx > .1f && bx < 4.4f && std::fabs(P.z - r.carZ) < .95f) s *= .3f; } }
    V3 col = ramp(m, s, x, y, .7f); float wet = walk ? .25f : .5f; V3 rr{rd.x + .05f * (vn2(P.x * 6, P.z * 2.2f) - .5f), std::fabs(rd.y) + .015f, rd.z + .05f * (vn2(P.x * 6 + 40, P.z * 2.2f) - .5f)}; float fr = powf(1 - std::fabs(rd.y), 5) * .85f + .08f; float pud = smooth(.42f, .6f, fbm2(P.x * .5f + 2, P.z * .7f, 2)); V3 ref = city(P, norm(rr), x, y, r.dark); col += ref * (fr * wet * (.5f + pud));
    float fog = sat(tt / 140); col = mix(col, hexc(0x230f3b), fog); return col * (1 - .3f * r.dark); };
  for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) { V3 rd = c.ray(x, y); int i = y * W + x; if (rd.y < -.0005f) { float tt = (gy - c.o.y) / rd.y; V3 P = c.o + rd * tt; if (std::fabs(P.z) < 8) { F.col[i] = ground(P, tt, x, y, rd); continue; } } F.col[i] = city(c.o, rd, x, y, r.dark); }
  int part = 0; 
  if (r.ped) marchObj(F, c, V3{q.pelv.x, .95f, q.pelv.z}, 1.15f, [&](V3 p) { int k; return pedD(p, q, k); }, [&](V3 p) { pedD(p, q, part); return pedS(p, q, part); }, 90, .9f, .0012f);
  if (r.car) { V3 o{r.carX, 0, r.carZ}; marchObj(F, c, o + V3{2.2f, .75f, 0}, 2.75f, [&](V3 p) { int k; return carD(p - o, k); }, [&](V3 p) { carD(p - o, part); return carS(p - o, part); }, 90, .92f, .002f); }
  if (r.amb) { V3 o{r.ambX, 0, 0}; marchObj(F, c, o + V3{2.9f, 1.3f, 0}, 3.6f, [&](V3 p) { int k; return ambD(p - o, k); }, [&](V3 p) { ambD(p - o, part); return ambS(p - o, part, r.flash); }, 90, .9f, .003f); }
  for (int k = -3; k < 8; k++) for (float zz : {-4.7f, 4.7f}) { V3 b{k * 18.f + 9, 0, zz}; if (len(b - c.o) < 2) continue; capsule(F, c, b, b + V3{0, 5, 0}, .06f, STEEL, 300 + k, .6f); capsule(F, c, b + V3{0, 5, 0}, b + V3{0, 5.2f, zz > 0 ? -1.1f : 1.1f}, .035f, STEEL, 300 + k, .3f); }
  Light L; L.key = norm(V3{-.3f, .8f, .5f}); L.amb = .13f; L.kd = .42f; L.spec = .25f; L.rim = .55f; L.rimCol = {.3f, .25f, .75f}; L.fog = hexc(0x230f3b); L.f0 = 12; L.f1 = 150; L.ao = .4f; L.aoZ = .15f; L.oz = .06f; L.pl.push_back({{0, 4.6f, 3.2f}, 9, .85f, {.32f, .2f, .06f}});
  if (r.car) { float I = sat(1.3f - r.carX / 70); float b = r.carX < 1 ? .62f : 1; L.pl.push_back({{r.carX - .1f, .7f, .65f + r.carZ}, r.carX + 7, 1.25f * I * b, V3{.5f, .42f, .2f} * b, 6}); L.pl.push_back({{r.carX - .1f, .7f, -.65f + r.carZ}, r.carX + 7, .8f * I * b, V3{.4f, .32f, .15f} * b, 6}); }
  std::vector<float> zb = F.z; F.resolve(L);
  // lamp heads, headlight flares
  auto vis = [&](float sx, float sy, float z) { return sx >= 0 && sy >= 0 && sx < W && sy < H && zb[int(sy) * W + int(sx)] > z - .7f; };
  for (int k = -3; k < 8; k++) for (float zz : {-4.7f, 4.7f}) { V3 b{k * 18.f + 9, 5.1f, zz > 0 ? zz - 1.1f : zz + 1.1f}; float sx, sy, z = c.proj(b, sx, sy); if (z < 1) continue; float R = clampf(160 / z, 4, 60); if (sx < -60 || sx > W + 60) continue; addGlow(F, sx, sy, R, RAMP[FIRE][4], .55f * sat(1.2f - z / 160)); if (vis(sx, sy, z)) ball(F, sx, sy, clampf(24 / z, .6f, 4), FAT, .9f, 1.1f, false); }
  auto flare = [&](V3 p, float pw, const V3& col) { float sx, sy, z = c.proj(p, sx, sy); if (pw < .65f && r.car) { if (z > .4f && p.z > r.carZ) addGlow(F, sx, sy, 46, col, .45f); return; } if (z < .6f || !vis(sx, sy, z)) return; float R = clampf(520 / (z + 4), 14, 80) * pw; addGlow(F, sx, sy, R, col, .85f); addGlow(F, sx, sy, R * .35f, {1, .95f, .8f}, .9f); for (int k = -(int)(R * 1.6f); k < R * 1.6f; k++) pxAdd(F, sx + k, sy, col * (.5f * (1 - std::fabs(k) / (R * 1.6f)))); for (int k = 0; k < R * 1.4f; k++) for (int j = -1; j <= 1; j++) if (bayer4(int(sx) + j, int(sy) + k) > k / (R * 1.4f)) pxAdd(F, sx + j * 2, sy + 1.45f / z * c.foc * .85f + k * .5f, col * .16f); };
  if (r.car && c.o.x < r.carX) { flare({r.carX - .05f, .66f, .65f + r.carZ}, r.carX < 1 ? .6f : 1, RAMP[FAT][5]); flare({r.carX - .05f, .66f, -.65f + r.carZ}, r.carX < 1 ? .6f : 1, RAMP[FAT][5]); }
  if (r.amb && c.o.x < r.ambX) { flare({r.ambX - .05f, .8f, .72f}, .7f, RAMP[FAT][5]); flare({r.ambX - .05f, .8f, -.72f}, .7f, RAMP[FAT][5]); if (r.flash) { V3 p{r.ambX + 1.5f, 2.2f, r.flash == 1 ? -.5f : .5f}; float sx, sy, z = c.proj(p, sx, sy); V3 col = r.flash == 1 ? RAMP[BLOOD][5] : RAMP[CYAN][4]; addGlow(F, sx, sy, clampf(2600 / z, 40, 130), col, .75f); for (int k = 0; k < 90; k++) for (int j = -2; j <= 2; j++) if (bayer4(int(sx) + j * 2, int(sy) + k) > k / 95.f) pxAdd(F, sx + j * 2, sy + 2.2f / z * c.foc + k, col * .2f); } }
  // rain: streaks in motion, hanging beads when time stops
  for (int i = 0; i < 210; i++) { V3 b{(h2(i, 1) - .5f) * 9, 0, (h2(i, 3) - .5f) * 7}; V3 ctr = c.o + c.f * 3.4f; float X = mod(b.x - ctr.x, 9) - 4.5f + ctr.x, Z = mod(b.z - ctr.z, 7) - 3.5f + ctr.z, Y = mod(h2(i, 2) * 4 - r.ts * 7.5f, 4); V3 p{X, Y, Z}; float sx, sy, sx2, sy2, z = c.proj(p, sx, sy); if (z < .35f || !(sx > 0 && sy > 0 && sx < W && sy < H) || zb[int(sy) * W + int(sx)] < z) continue; float ln = .22f * r.rainStreak + .012f; c.proj(p + V3{0, ln, 0}, sx2, sy2); bool lit = r.car && r.carX - X < 25 && std::fabs(Z) < 2.2f; V3 col = RAMP[lit ? FAT : NERVE][z < 3 ? (lit ? 6 : 5) : (lit ? 5 : 4)]; if (r.rainStreak < .2f) { px(F, sx, sy, RAMP[NERVE][7]); px(F, sx, sy - 1, col); if (z < 2.4f) { px(F, sx + 1, sy, col); px(F, sx, sy + 1, col); px(F, sx - 1, sy, RAMP[NERVE][3]); } } else line(F, sx, sy, sx2, sy2, col * (lit ? .8f : .7f)); }
}

// ---- pull-back through tissue: each layer is a plane with an organic opening that shrinks behind us
inline V3 tissueLayer(int k, float u, float v, int x, int y, float& hole) {
  float a = atan2f(v, u), r = std::sqrt(u * u + v * v); hole = r - (1 + .16f * sinf(a * 3 + k) + .1f * sinf(a * 7 + k * 2) + .05f * sinf(a * 13)); float s = .5f; int m = PURPLE;
  switch (k) {
    case 0: { float w = v * 3 + .25f * sinf(u * 1.7f + k); float fb = fract(w); s = .38f + .4f * sinf(fb * PI) * (fract(u * 7) < .5f ? 1.f : .82f); if (fb < .1f) { m = VESSEL; s = .22f; } else m = MUSCLE; if ((int)std::floor(w) % 4 == 0) { m = BLOOD; s = .45f + .3f * sinf(fb * PI) * (fract(u * 4) < .5f); } break; }
    case 1: { Vor q = voronoi(u * 1.9f, v * 1.9f, .75f, 5); s = .92f - q.f1 * .85f - .25f * (q.d.x + q.d.y); m = FAT; if (q.edge < .06f) { m = q.edge < .028f ? BLOOD : VESSEL; s = .48f; } else if (len(q.d - V2{-.16f, -.16f}) < .08f) s = 1; break; }
    case 2: { float w = fbm2(u * 2.2f, v * 2.2f, 3); float l = sinf((v * 9 + w * 11 + sinf(u * 2.6f) * 1.5f)); m = VESSEL; s = .48f + .17f * l + .18f * (w - .5f); float cp = std::fabs(fract(u * .55f + .22f * sinf(v * 3)) - .5f); if (cp > .46f) { m = BLOOD; s = .62f; } if (cp > .44f && cp <= .46f) s = .15f; Vor q = voronoi(u * .9f, v * .9f, .6f, 8); if (q.f1 < .16f) { m = SKIN; s = .8f - q.f1 * 3; if (q.f1 < .05f) { m = DARK; s = .1f; } } break; }
    case 3: { Vor q = voronoi(u * 3.6f, v * 3.6f, .7f, 9); m = SKIN; s = .5f + .3f * h3(q.cx, q.cy, 1) - .25f * (q.d.x + q.d.y); if (q.edge < .055f) s = .18f; else if (q.f1 < .17f) { m = PURPLE; s = .62f; } break; }
    default: { Vor q = voronoi(u * 3 + v * .6f, v * 3.4f, .55f, 12), q2 = voronoi(u * 9, v * 9, .7f, 13); m = SKIN; s = .69f - .1f * (q.d.x + q.d.y); if (q.edge < .05f) s = .5f; if (q2.edge < .05f) s -= .07f; if (q.f1 < .05f) s = .3f; break; }
  }
  if (hole < .16f && hole > 0) s *= .55f + hole * 2.8f; if (hole > .16f && hole < .24f) s += .12f; return ramp(m, s, x, y, .5f);
}
inline void tissuePullback(Frame& F, float t) { // draws over whatever is already in F, from the outside in
  float D = expf((t - 8.12f) * 8.9f); for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) { float ux = (x - W * .5f + .5f) / 150, uy = (y - H * .5f + .5f) / 150; float an = .5f * (t - 8.1f); V2 p = rot({ux, uy}, an);
    for (int k = 4; k >= 0; k--) { float G = powf(6.4f, k) * 1.9f; float sc = D / G; float hole; if (sc < .05f) continue; V3 c = tissueLayer(k, p.x * sc, p.y * sc, x, y, hole); if (hole > 0) { float dep = clampf(1.12f - .2f * std::max(0.f, logf(sc)), .3f, 1); if (sc > 7) c = mix(c, RAMP[k == 1 || k > 2 ? SKIN : VESSEL][2], sat((sc - 7) / 14)); F.col[y * W + x] = c * dep; break; } } }
  for (int i = 0; i < 40; i++) { float a = h2(i, 7) * TAU, q = fract(h2(i, 8) + t * 2.6f), r0 = 60 + 230 * (1 - q), r1 = r0 + 26 * (1 - q) + 6; line(F, W * .5f + cosf(a) * r0, H * .5f + sinf(a) * r0, W * .5f + cosf(a) * r1, H * .5f + sinf(a) * r1, RAMP[NERVE][5] * .22f, true); }
}
// ---- arcade HUD: speed + distance
inline void hud(Frame& F, float t, float dist, float a) {
  auto seg = [&](int x, int y, char ch, int s, V3 on, V3 off) { static const uint8_t S[10] = {0x3F, 6, 0x5B, 0x4F, 0x66, 0x6D, 0x7D, 7, 0x7F, 0x6F}; uint8_t m = ch >= '0' && ch <= '9' ? S[ch - '0'] : 0; int w = 5 * s, h = 9 * s, th = s; auto R = [&](int k, int x0, int y0, int x1, int y1) { rect(F, x + x0, y + y0, x + x1, y + y1, m >> k & 1 ? on : off, m >> k & 1 ? 1 : .5f); };
    R(0, th, 0, w - th, th); R(1, w - th, th, w, h / 2); R(2, w - th, h / 2 + 1, w, h - th); R(3, th, h - th, w - th, h); R(4, 0, h / 2 + 1, th, h - th); R(5, 0, th, th, h / 2); R(6, th, h / 2 - th / 2, w - th, h / 2 - th / 2 + th); };
  int X = 14, Y = 12; rect(F, X - 6, Y - 5, X + 92, Y + 37, {0, 0, 0}, .55f * a); for (int i = 0; i < 98; i++) { px(F, X - 6 + i, Y - 6, RAMP[CYAN][3]); px(F, X - 6 + i, Y + 37, RAMP[CYAN][3]); } text(F, "SPEED", X, Y - 2, 1, RAMP[CYAN][5], {0, 0, 0}, false);
  const char* sp = "150"; for (int i = 0; i < 3; i++) seg(X + i * 18, Y + 9, sp[i], 2, RAMP[FIRE][5], RAMP[FIRE][0]); text(F, "KM/H", X + 57, Y + 20, 1, RAMP[FIRE][6], {0, 0, 0}, false); for (int i = 0; i < 16; i++) { V3 c = RAMP[i < 8 ? CYAN : i < 12 ? FIRE : BLOOD][5]; rect(F, X + i * 5, Y + 31, X + i * 5 + 4, Y + 34, c); }
  int X2 = W - 112; rect(F, X2 - 6, Y - 5, X2 + 104, Y + 37, {0, 0, 0}, .55f * a); for (int i = 0; i < 110; i++) { px(F, X2 - 6 + i, Y - 6, RAMP[CYAN][3]); px(F, X2 - 6 + i, Y + 37, RAMP[CYAN][3]); } text(F, "DISTANCE", X2, Y - 2, 1, RAMP[CYAN][5], {0, 0, 0}, false); char b[16]; snprintf(b, 16, "%04.1f", dist); int xx = X2; V3 on = dist < 5 ? RAMP[BLOOD][5] : RAMP[CYAN][5], off = RAMP[CYAN][0];
  for (char* p = b; *p; p++) { if (*p == '.') { rect(F, xx - 5, Y + 25, xx - 2, Y + 28, on); xx += 1; continue; } seg(xx, Y + 9, *p, 2, on, off); xx += 18; } text(F, "M", X2 + 60, Y + 20, 1, on, {0, 0, 0}, false); int n = clampf(dist / 90 * 20, 0, 20); for (int i = 0; i < 20; i++) rect(F, X2 + i * 5, Y + 31, X2 + i * 5 + 4, Y + 34, i < n ? on : RAMP[STEEL][2]);
}
inline void sceneApproach(Frame& F, float t, int f) {
  Road r; r.ts = std::min(t, TC); r.carX = DFREEZE + .1f + VCAR * (TC - r.ts); r.turn = eio(lin(10.65f, 11.1f, t)); r.rainStreak = t < TC ? 1 : 0; Pose q = pedPose(r); Cam c;
  if (t < 10) { float k = lin(9.0f, 10.0f, t); float d = .16f * powf(30, eout(k * 1.02f)); V3 tg = mix(q.haR + V3{0, -.05f, 0}, V3{.9f, 1.05f, q.pelv.z}, smooth(.1f, .75f, k)); c = lookAt(tg + V3{-.35f * k * d * .5f, .06f * d * k, d}, tg, 46, .12f * (1 - eout(k))); }
  else if (t < TC) { float k = lin(10, TC, t); V3 o = mix(V3{-3.3f, 1.25f, 2.1f}, V3{-2.5f, .72f, 1.75f}, eio(k)); c = lookAt(o, mix(V3{8, 1.15f, -1.1f}, V3{6, .95f, -.7f}, k), mix(50, 56, k), .05f * sinf(k * 3)); }
  else { float k = lin(TC, 12, t); c = lookAt(V3{.5f - .22f * k, .62f - .08f * k, 2.0f - .55f * k}, V3{.26f, .6f, 0}, 50, -.05f + .05f * k); }
  sceneRoad(F, c, r, t); hud(F, t, t < TC ? r.carX - .1f : DFREEZE, 1);
}
// contact, extreme slow motion, camera moves into the lower leg
inline void sceneContact(Frame& F, float t) {
  Road r; r.ts = TC; float s = t - 12; r.hit = .35f * eout(s * 2.2f) + .65f * lin(0, 1.6f, s); r.carX = .162f - .13f * r.hit; r.turn = 1; r.rainStreak = 0; Pose q = pedPose(r); float k = ein(lin(.1f, 1.05f, s)) * .5f + .5f * eio(lin(0, 1.05f, s)); V3 leg = mix(q.kneeL, q.ankL, .3f); V3 tg = mix(V3{.3f, .56f, 0}, leg, eio(k * 1.4f)); float d = mix(1.25f, .22f, k); float sh = expf(-s * 7) * .012f; tg.x += sh * sinf(t * 90); tg.y += sh * cosf(t * 73);
  Cam c = lookAt(tg + V3{.07f * (1 - k), .02f, d}, tg, 50); sceneRoad(F, c, r, t); float ring = 14 + s * 230; { float sx0, sy0; if (s < .35f && c.proj({r.carX, .5f, q.kneeL.z}, sx0, sy0) > 0) { float a = 1 - s / .35f; addGlow(F, sx0, sy0, 150 * (.55f + .45f * a), RAMP[FIRE][5], .95f * a * a); addGlow(F, sx0, sy0, 60 * a, {1, 1, .9f}, a); } } float sx, sy; c.proj({r.carX, .5f, q.kneeL.z}, sx, sy);
  if (s < .6f) for (int i = 0; i < 260; i++) { float a = i * TAU / 260; float rr = ring + 3 * sinf(a * 9); pxAdd(F, sx + cosf(a) * (rr + 1), sy + sinf(a) * (rr + 1), RAMP[FIRE][6] * (.9f * (1 - s / .6f))); pxAdd(F, sx + cosf(a) * rr, sy + sinf(a) * rr, RAMP[FIRE][5] * (.9f * (1 - s / .6f))); pxAdd(F, sx + cosf(a) * rr * .8f, sy + sinf(a) * rr * .8f, RAMP[FIRE][3] * (.7f * (1 - s / .6f))); }
  for (int i = 0; i < 46; i++) { float a = h2(i, 5) * TAU, v = 30 + 90 * h2(i, 6); float rr = v * eout(s * .9f) ; float X = sx + cosf(a) * rr, Y = sy + sinf(a) * rr * .8f + s * s * 14; float l = 1 - s; if (l < 0) continue; px(F, X, Y, RAMP[i & 1 ? FAT : STEEL][5]); if (i % 3 == 0) px(F, X + 1, Y, RAMP[STEEL][4]); }
}

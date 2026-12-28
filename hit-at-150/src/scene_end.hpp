// The outcome: zoom out from the last tissue to a dark anatomical silhouette, then the empty road.
#pragma once
#include "body.hpp"
#include "scene_heart.hpp"
inline void sceneSilhouette(Frame& F, float t) {
  Beat b = beatAt(t); float k = eio(lin(81.9f, 85.2f, t)); float life = 1 - eio(lin(82.8f, 85.7f, t)); BodyOpt o; o.t = t; o.beat = b.ven * .8f; o.life = life; o.dim = mix(.2f, .8f, life); o.skinGlow = mix(.62f, .95f, life); o.breath = .3f; V3 kid{.058f, 1.07f, -.02f}; V3 tg = mix(kid, V3{0, .93f, 0}, eio(lin(81.9f, 84.3f, t))); float r = .22f * powf(13.2f, k); float an = mix(.6f, .0f, k); Cam c = lookAt(tg + V3{sinf(an) * r, .06f * r, cosf(an) * r}, tg, 40, .1f * (1 - k)); holoBack(F, c, t, mix(.3f, 1, life)); Light L = bodyLight(); L.amb = mix(.05f, .16f, life); L.kd = mix(.16f, .5f, life); L.rimCol = L.rimCol * mix(.35f, .8f, life); L.pl.push_back({{.022f, 1.255f, .13f}, .3f, 1.1f * b.ven * life + .15f * life, V3{.6f, .12f, .1f} * life}); drawBody(F, c, o, L);
  float sx, sy, z = c.proj({.03f, 1.255f, .08f}, sx, sy); if (z > 0) { float g = clampf(34 / z, 12, 90); addGlow(F, sx, sy, g, RAMP[BLOOD][5], (.25f + .6f * b.ven) * life); }
  for (int i = 0; i < 16; i++) { float q = fract(h2(i, 1) + t * .22f); if (h2(i, 2) > life * 1.1f) continue; V3 p{.012f * sinf(i * 2.f), mix(1.66f, .95f, q), -.05f}; if (c.proj(p, sx, sy) > 0) addGlow(F, sx, sy, 7, RAMP[CYAN][5], .5f * life); } }
inline void sceneAmbulance(Frame& F, float t) {
  Road r; r.car = false; r.ped = false; r.amb = true; r.ts = t; float u = t - 85; r.ambX = 66 - 10.5f * u; r.dark = .45f; r.rainStreak = 1; float ph = mod(t - 85, 1.0f); r.flash = ph < .3f ? 1 : (ph > .5f && ph < .8f) ? 2 : 0; Cam c = lookAt(V3{-3.6f - .1f * u, .62f + .03f * u, 1.5f}, V3{9, 1.02f, -.2f}, 40 - .8f * u); sceneRoad(F, c, r, t); }

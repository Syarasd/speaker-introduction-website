// Scene order, transitions, captions and post.
#pragma once
#include <memory>
#include "scene_blood.hpp"
#include "scene_road.hpp"
#include "scene_leg.hpp"
#include "body.hpp"
#include "scene_bleed.hpp"
#include "scene_brain.hpp"
#include "scene_lung.hpp"
#include "scene_heart.hpp"
#include "scene_cell.hpp"
#include "scene_end.hpp"
inline void warmup() { hero(); boneWorld(); bleedSim(); plugSlots(); headSim(); net(); lung(); }
inline void dissolve(Frame& A, const Frame& B, float k) { for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) if (bayer(x, y) < k) A.col[y * W + x] = B.col[y * W + x]; }

// ---- captions: letters drop in one by one, key words are tinted, a soft dark band keeps them readable -------------
inline bool isKey(const char* key, const std::string& w) { std::string k = std::string(" ") + key + " "; return k.find(" " + w + " ") != std::string::npos; }
inline void captionLine(Frame& F, const std::string& s, int y, float age, float left, const char* key, int idx0, V3 kc) {
  int w = textW(s, 2), x = (W - w) / 2; float a = sat(left * 5); int n = idx0; std::vector<bool> kk(s.size(), false); for (size_t i = 0; i < s.size();) { size_t e = s.find(' ', i); if (e == std::string::npos) e = s.size(); if (isKey(key, s.substr(i, e - i))) for (size_t j = i; j < e; j++) kk[j] = true; i = e + 1; }
  for (int pass = 0; pass < 2; pass++) { int X = x; n = idx0; for (size_t i = 0; i < s.size();) { size_t i0 = i; Glyph g = glyph(s, i); float q = (age - n * .008f) / .16f; n++; if (q > 0) { int dy = int(std::round(-7 * (1 - eout(q)))); V3 c = kk[i0] ? kc : V3{1, 1, 1}; if (q < 1.4f) c = mix(RAMP[CYAN][6], c, sat(q - .4f)); float al = a * sat(q * 1.6f);
        if (pass == 0) { for (int oy = -2; oy <= 2; oy++) for (int ox = -2; ox <= 2; ox++) if (std::abs(ox) + std::abs(oy) < 4) drawGlyph(F, g, X + ox, y + dy + oy, 2, {.02f, .01f, .05f}, al * .9f); drawGlyph(F, g, X, y + dy + 3, 2, {.02f, .01f, .05f}, al); } else drawGlyph(F, g, X, y + dy, 2, c, al); }
      X += (g.w + 1) * 2; } } }
inline void captions(Frame& F, float t) {
  auto band = [&](int y0, int y1, float a) { for (int y = std::max(0, y0); y < std::min(H, y1); y++) { float e = std::min(sat((y - y0) / 14.f), sat((y1 - y) / 14.f)); for (int x = 0; x < W; x++) F.col[y * W + x] = mix(F.col[y * W + x], V3{.03f, .015f, .06f}, a * e * .62f); } };
  if (t < 3.9f) { float a = sat(t * 1.6f) * sat((3.85f - t) * 3); band(84, 190, a); captionLine(F, "WHAT HAPPENS INSIDE YOUR BODY", 102, t - .35f, 3.75f - t, "INSIDE YOUR BODY", 0, RAMP[FIRE][6]); captionLine(F, "WHEN HIT BY A CAR", 126, t - .35f, 3.75f - t, "", 29, RAMP[FIRE][6]); captionLine(F, "AT 150 KM/H?", 150, t - .35f, 3.75f - t, "150 KM/H?", 46, RAMP[BLOOD][6]); }
  for (auto& c : CAPTIONS) { if (t < c.a || t > c.b) continue; float a = sat((t - c.a) * 5) * sat((c.b - t) * 5); band(204, 274, a); std::string l1 = c.l1; captionLine(F, l1, *c.l2 ? 218 : 232, t - c.a, c.b - t, c.key, 0, t > 82 ? RAMP[BLOOD][6] : RAMP[FIRE][6]); captionLine(F, c.l2, 240, t - c.a, c.b - t, c.key, l1.size(), t > 82 ? RAMP[BLOOD][6] : RAMP[FIRE][6]); }
  if (t > 12.5f && t < 16.6f) { float a = sat((t - 12.5f) * 4) * sat((16.6f - t) * 4); const char* s = "ONE PLAUSIBLE SCENARIO. INJURIES VARY. TIME IS COMPRESSED."; int w = textW(s, 1); rect(F, W / 2 - w / 2 - 6, 7, W / 2 + w / 2 + 6, 20, {.02f, .01f, .06f}, .72f * a); text(F, s, W / 2 - w / 2, 10, 1, RAMP[NERVE][6], {0, 0, 0}, false, a); }
  if (t > 82.6f && t < 85.6f) { float a = sat((t - 82.6f) * 4) * sat((85.6f - t) * 4); const char* s = "ONE POSSIBLE OUTCOME"; int w = textW(s, 1); text(F, s, W / 2 - w / 2, 10, 1, RAMP[NERVE][5], {0, 0, 0}, true, a); }
}
inline void renderFrame(Frame& F, int f, uint8_t* out) {
  static thread_local std::unique_ptr<Frame> Gp; if (!Gp) Gp = std::make_unique<Frame>(); Frame& G = *Gp; G.clear({0, 0, 0}); F.clear({0, 0, 0}); // frames are reused by worker threads: never inherit glow
  float t = f / float(FPS);
  auto cross = [&](float a, float b, auto fa, auto fb) { if (t < a) { fa(F); } else if (t >= b) { fb(F); } else { fa(F); fb(G); dissolve(F, G, (t - a) / (b - a)); } };
  if (t < 9.0f) { sceneBlood(F, t, f); bloom(F, .9f); if (t > 8.1f) tissuePullback(F, t); }
  else if (t < 12) { sceneApproach(F, t, f); bloom(F, .9f); if (t < 9.17f) { tissuePullback(G, t); for (int i = 0; i < NPX; i++) if (bayer(i % W, i / W) > lin(9.0f, 9.17f, t)) F.col[i] = G.col[i]; } }
  else if (t < 13.5f) cross(12.8f, 13.1f, [&](Frame& X) { sceneContact(X, t); bloom(X, .9f); }, [&](Frame& X) { sceneLeg(X, t, f); });
  else if (t < 17) cross(16.2f, 16.5f, [&](Frame& X) { sceneLeg(X, t, f); }, [&](Frame& X) { sceneBone(X, t, f); });
  else if (t < 21.9f) cross(20.45f, 20.7f, [&](Frame& X) { sceneBone(X, t, f); }, [&](Frame& X) { sceneFlight(X, t, 20.4f, 30); bloom(X, .9f); });
  else if (t < 25.5f) { if (t < 25.0f) cross(21.9f, 22.15f, [&](Frame& X) { sceneFlight(X, t, 20.4f, 30); bloom(X, .9f); }, [&](Frame& X) { sceneTorso(X, t, true); bloom(X, .9f); }); else { sceneTorso(F, t, true); sceneTorso(G, t, false); dissolve(F, G, (t - 25.0f) * 2); bloom(F, .9f); } }
  else if (t < 27.0f) cross(25.6f, 25.9f, [&](Frame& X) { sceneTorso(X, t, false); bloom(X, .9f); }, [&](Frame& X) { sceneSpleen(X, t, f); bloom(X, .9f); });
  else if (t < 28.0f) cross(27.7f, 27.95f, [&](Frame& X) { sceneSpleen(X, t, f); bloom(X, .9f); }, [&](Frame& X) { sceneBreach(X, t, f); bloom(X, .9f); });
  else if (t < 35) cross(33.75f, 34.05f, [&](Frame& X) { sceneBreach(X, t, f); bloom(X, .9f); }, [&](Frame& X) { sceneNeck(X, t); bloom(X, .9f); });
  else if (t < 37) cross(35.55f, 35.8f, [&](Frame& X) { sceneNeck(X, t); bloom(X, .9f); }, [&](Frame& X) { sceneCoronal(X, t, f); });
  else if (t < 45) cross(38.65f, 38.95f, [&](Frame& X) { sceneCoronal(X, t, f); }, [&](Frame& X) { sceneNeurons(X, t, f); bloom(X, .9f); });
  else if (t < 47) { if (t < 46.6f) cross(45.75f, 46.05f, [&](Frame& X) { sceneNeurons(X, t, f); bloom(X, .9f); }, [&](Frame& X) { sceneChest(X, t, true); bloom(X, .9f); }); else { sceneChest(F, t, true); sceneChest(G, t, false); dissolve(F, G, (t - 46.6f) * 2.6f); bloom(F, .9f); } }
  else if (t < 57.8f) { if (t < 50) cross(47.65f, 47.95f, [&](Frame& X) { sceneChest(X, t, false); bloom(X, .9f); }, [&](Frame& X) { sceneAlveoli(X, t, f); bloom(X, .9f); }); else cross(57.45f, 57.7f, [&](Frame& X) { sceneAlveoli(X, t, f); bloom(X, .9f); }, [&](Frame& X) { sceneFlight(X, t, 57.4f, 26, .85f, 3); bloom(X, .9f); }); }
  else if (t < 60) cross(58.0f, 58.25f, [&](Frame& X) { sceneFlight(X, t, 57.4f, 26, .85f, 3); bloom(X, .9f); }, [&](Frame& X) { sceneHeart(X, t, f); bloom(X, .9f); });
  else if (t < 67) cross(65.55f, 65.85f, [&](Frame& X) { sceneHeart(X, t, f); bloom(X, .9f); }, [&](Frame& X) { sceneBlood(X, t, f, {mix(.6f, .1f, lin(65.5f, 69.6f, t)), true}); bloom(X, .9f); });
  else if (t < 72) cross(69.75f, 70.1f, [&](Frame& X) { sceneBlood(X, t, f, {mix(.6f, .1f, lin(65.5f, 69.6f, t)), true}); bloom(X, .9f); }, [&](Frame& X) { sceneMito(X, t, f); bloom(X, .9f); });
  else if (t < 77) cross(74.9f, 75.2f, [&](Frame& X) { sceneMito(X, t, f); bloom(X, .9f); }, [&](Frame& X) { scenePump(X, t, f); bloom(X, .9f); });
  else if (t < 78.5f) { cross(77.45f, 77.65f, [&](Frame& X) { scenePump(X, t, f); bloom(X, .9f); }, [&](Frame& X) { sceneNeurons(X, t, f, .05f + .9f * lin(77.5f, 79, t)); bloom(X, .9f); }); }
  else if (t < 80) cross(78.95f, 79.15f, [&](Frame& X) { sceneNeurons(X, t, f, .05f + .9f * lin(77.5f, 79, t)); bloom(X, .9f); }, [&](Frame& X) { sceneMyocard(X, t); });
  else if (t < 81.5f) cross(80.45f, 80.65f, [&](Frame& X) { sceneMyocard(X, t); }, [&](Frame& X) { sceneKidney(X, t); });
  else if (t < 84) cross(81.95f, 82.35f, [&](Frame& X) { sceneKidney(X, t); }, [&](Frame& X) { sceneSilhouette(X, t); bloom(X, .9f); });
  else cross(85.2f, 85.9f, [&](Frame& X) { sceneSilhouette(X, t); bloom(X, .9f); }, [&](Frame& X) { sceneAmbulance(X, t); bloom(X, .9f); });
  tissueTag(F, "BRAIN TISSUE", t, 77.6f, 78.95f); tissueTag(F, "HEART MUSCLE", t, 79.1f, 80.45f); tissueTag(F, "KIDNEY TUBULES", t, 80.6f, 81.9f);
  vignette(F, t < 86 ? .5f : .75f);
  if (t > 88.9f) { float k = 1 - lin(88.9f, 89.7f, t); for (auto& c : F.col) c = c * k; }   // picture goes first, words a moment later
  captions(F, t);
  if (t < .4f) { float k = lin(0, .4f, t + .04f); for (auto& c : F.col) c = c * k; }
  if (f >= TOTAL - 6) for (auto& c : F.col) c = {0, 0, 0};
  quantise(F, out);
}

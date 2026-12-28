// Single source of truth for timing. The renderer and the synthesiser both include this file, so a
// crack that is drawn on frame N is also heard on frame N.
// 24 fps, 120 BPM: 1 beat = 12 frames, 1/8 = 6 frames, 1/16 = 3 frames, 1 bar = 48 frames = 2 s.
#pragma once
#include <string>
#include <vector>
constexpr int FPS = 24, TOTAL = 2160, BEAT = 12, BAR = 48;
constexpr double DUR = 90.0;
constexpr int sec(double s) { return int(s * FPS + .5); }

// Scene boundaries in frames; all of them are bar lines.
constexpr int S1 = 0, S2 = sec(8), S3 = sec(12), S4 = sec(22), S5 = sec(34), S6 = sec(46), S7 = sec(58), S8 = sec(70), S9 = sec(82);
constexpr int FREEZE = sec(11.5), MUSIC_END = sec(86);

struct Caption { double a, b; const char* l1; const char* l2; const char* key; }; // key = words tinted
static const std::vector<Caption> CAPTIONS = {
  {3.95, 7.95, "Every second, your body", "works to keep you alive.", "alive."},
  {8.3, 12.0, "150 KM/H \xE2\x80\x94 41.7 METERS PER SECOND", "", "150"},
  {15.5, 21.7, "Extreme force overwhelms the", "strength of bone and tissue.", "bone tissue."},
  {25.0, 33.6, "Damaged blood vessels can cause", "massive internal bleeding.", "bleeding."},
  {36.0, 45.6, "Rapid acceleration can damage", "the brain's delicate connections.", "connections."},
  {51.0, 57.7, "Injured lungs struggle to", "deliver oxygen to the blood.", "oxygen"},
  {61.0, 69.6, "Severe blood loss reduces", "oxygen delivery to vital organs.", "oxygen"},
  {73.0, 81.5, "Without enough oxygen, cells lose", "the energy needed to survive.", "energy"},
  {82.3, 86.05, "At 150 km/h, a pedestrian", "impact can be fatal.", "fatal."},
  {86.1, 89.75, "Slow down.", "A life depends on it.", "life"},
};

// ---- event lists (frame numbers) -------------------------------------------------------------------
using Ev = std::vector<int>;
// 1. successful oxygen transfers: chime + cyan hop
inline Ev o2Capillary() { Ev e; for (int f = sec(4.5); f <= sec(7.75); f += 6) { e.push_back(f); if ((f / 6) % 4 == 3) e.push_back(f + 3); } return e; }
inline Ev o2Lung() { Ev e; for (int f = sec(48.5); f < sec(51); f += 6) { e.push_back(f); if ((f / 6) % 4 == 1) e.push_back(f + 3); } 
  for (double s : {51.0, 51.25, 51.75, 52.0, 52.5, 53.25, 54.0, 55.0, 56.25}) e.push_back(sec(s)); return e; }
inline Ev o2Shock() { return {sec(66.5), sec(67.5), sec(69.0)}; }
// 2. healthy glints of oxygen riding in the bloodstream
inline Ev o2Glint() { Ev e; for (int f = 12; f < sec(4.25); f += 12) e.push_back(f); return e; }
// 3. bone. Each entry is one visible advance of a crack.
inline Ev crackLeg() { return {sec(13.75), sec(14), sec(14.25), sec(14.375), sec(14.5), sec(14.75), sec(14.875), sec(15.0), sec(15.25), sec(15.375), sec(15.5), sec(15.75)}; }
inline Ev crackMicro() { Ev e; int t = sec(16.5); static const int gaps[] = {6, 3, 3, 6, 6, 3, 3, 3, 9, 6, 3, 3, 6, 6, 6, 3, 3, 6, 6}; for (int g : gaps) { e.push_back(t); t += g; } return e; } // 16.5 -> ~20.2
constexpr int CANAL_TEAR = sec(19.0);
constexpr int VESSEL_TEAR_LEG = sec(15.5);
// 4. bleeding
inline Ev spleenTear() { return {sec(26.0), sec(26.25), sec(26.5), sec(26.75), sec(27.0)}; }
constexpr int BREACH = sec(28.0);
inline Ev plateletStick() { Ev e; for (int f = sec(28.75); f < sec(31.0); f += 3) if ((f / 3) % 4 != 1) e.push_back(f); return e; }
constexpr int PLUG_FAIL = sec(32.0);
// 5. brain
inline Ev brainHit() { return {sec(36.5), sec(37.0), sec(37.5)}; }          // coup, contrecoup, settle
inline Ev neuronFire() { Ev e; for (int f = sec(39.0); f < sec(42); f += 3) e.push_back(f); for (int f = sec(42); f < sec(43.5); f += 3) if (f % 12 != 3 && f % 24 != 9) e.push_back(f); for (int k : {0, 6, 9, 21, 24, 39}) e.push_back(sec(43.5) + k); return e; }
inline Ev axonBreak() { return {sec(42.0), sec(42.5), sec(42.75), sec(43.0), sec(43.375), sec(43.5), sec(44.0), sec(44.25), sec(45.0)}; }
// 6. lungs
constexpr int LUNG_HIT = sec(51.0);
inline Ev alveoliFlood() { return {sec(51.5), sec(52.0), sec(53.0), sec(54.0), sec(55.0), sec(56.0)}; }
// 7. heartbeats for the whole film ("lub" frames; "dub" follows)
inline Ev heartBeats() {
  Ev e; for (int f = 0; f < sec(11.4); f += 24) e.push_back(f);                                  // calm, 60 bpm
  for (int f = sec(23); f < sec(34); f += 12) e.push_back(f);                                    // urgent, 120 bpm
  int f = sec(58); for (int k = 0; k < 4; k++) { e.push_back(f); f += 18; }                       // 80 bpm
  for (int k = 0; k < 4; k++) { e.push_back(f); f += 15; } while (f < sec(63.5)) { e.push_back(f); f += 12; } while (f < sec(69.9)) { e.push_back(f); f += 9; }
  for (int k : {0, 9, 24, 33, 57, 81, 90, 129, 177, 189, 243}) e.push_back(sec(70) + k);         // failing
  e.push_back(sec(82)); e.push_back(sec(83.5)); e.push_back(sec(85.0)); return e; }
inline int dub(int f) { return f < sec(12) ? 8 : f < sec(58) ? 5 : f < sec(63) ? 5 : 4; }
// 8. ATP made by the mitochondrion, then the pumps
inline Ev atpMade() { Ev e; for (double s : {71.0, 71.25, 71.5, 71.75, 72.0, 72.25, 72.75, 73.0, 73.5, 74.0, 74.75}) e.push_back(sec(s)); return e; }
inline Ev pumpCycle() { Ev e; for (double s : {75.5, 75.75, 76.0, 76.5, 77.25}) e.push_back(sec(s)); return e; }

inline float since(const Ev& e, int f) { int b = -100000; for (int x : e) if (x <= f && x > b) b = x; return (f - b) / float(FPS); }       // seconds since latest
inline int countTo(const Ev& e, int f) { int n = 0; for (int x : e) if (x <= f) n++; return n; }

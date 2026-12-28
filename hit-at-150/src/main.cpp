// film sheet <cols> <out.ppm> f1 f2 ...   |  film raw <start> <end>  > rgb24
#include <thread>
#include <atomic>
#include <mutex>
#include <condition_variable>
#include "core.hpp"
#include "timeline.hpp"
#include "film.hpp"
int main(int argc, char** argv) {
  initPalette(); int nt = std::max(1u, std::thread::hardware_concurrency()); std::string m = argc > 1 ? argv[1] : "";
  if (m == "sheet") {
    int cols = atoi(argv[2]); std::vector<int> fs; for (int i = 4; i < argc; i++) { int a, b, s; if (sscanf(argv[i], "%d-%d/%d", &a, &b, &s) == 3) for (; a <= b; a += s) fs.push_back(a); else fs.push_back(atoi(argv[i])); }
    int n = fs.size(), rows = (n + cols - 1) / cols; std::vector<uint8_t> im(cols * W * rows * H * 3); std::atomic<int> nx{0}; std::vector<std::thread> th; warmup();
    for (int t = 0; t < nt; t++) th.emplace_back([&] { auto F = std::make_unique<Frame>(); std::vector<uint8_t> o(NPX * 3); for (int k; (k = nx++) < n;) { renderFrame(*F, fs[k], o.data()); int cx = k % cols, cy = k / cols; for (int y = 0; y < H; y++) memcpy(&im[((cy * H + y) * cols * W + cx * W) * 3], &o[y * W * 3], W * 3); } });
    for (auto& t : th) t.join(); FILE* fp = fopen(argv[3], "wb"); fprintf(fp, "P6 %d %d 255\n", cols * W, rows * H); fwrite(im.data(), 1, im.size(), fp); fclose(fp); return 0;
  }
  if (m == "raw") {
    int a = atoi(argv[2]), b = atoi(argv[3]); warmup(); std::atomic<int> nx{a}; int wr = a; std::mutex mu; std::condition_variable cv; std::vector<std::thread> th;
    for (int t = 0; t < nt; t++) th.emplace_back([&] { auto F = std::make_unique<Frame>(); std::vector<uint8_t> o(NPX * 3); for (int k; (k = nx++) < b;) { renderFrame(*F, k, o.data()); std::unique_lock<std::mutex> l(mu); cv.wait(l, [&] { return wr == k; }); fwrite(o.data(), 1, o.size(), stdout); wr++; if (wr % 48 == 0) fprintf(stderr, "frame %d/%d\n", wr, b); cv.notify_all(); } });
    for (auto& t : th) t.join(); return 0;
  }
  if (m == "events") { // for verify.py: every frame on which something is both seen and heard
    auto P = [](const char* n, const Ev& e) { printf("%s", n); for (int f : e) printf(" %d", f); printf("\n"); };
    P("impact", {sec(12)}); P("crackLeg", crackLeg()); P("crackMicro", crackMicro()); P("spleenTear", spleenTear()); P("breach", {BREACH, PLUG_FAIL}); P("platelet", plateletStick()); P("brainHit", brainHit()); P("neuronFire", neuronFire()); P("axonBreak", axonBreak()); P("lungHit", {LUNG_HIT}); P("o2Capillary", o2Capillary()); P("o2Lung", o2Lung()); P("o2Shock", o2Shock()); P("heart", heartBeats()); P("atp", atpMade());
    for (auto& c : CAPTIONS) { size_t n = 0; for (std::string s : {std::string(c.l1), std::string(c.l2)}) n += s.size(); printf("caption %.3f %.3f\n", c.a + n * .008 + .16, c.b - .2); } return 0; }
  fprintf(stderr, "usage: film sheet cols out.ppm frames... | film raw a b\n"); return 1;
}

#!/usr/bin/env python3
"""Checks the finished MP4 against the brief. usage: verify.py film.mp4   (needs numpy, ffmpeg, build/film)"""
import json, subprocess as sp, sys, os
import numpy as np
from concurrent.futures import ThreadPoolExecutor
f = sys.argv[1]; here = os.path.dirname(os.path.abspath(__file__)); ok = True
def check(name, good, info=""):
    global ok; ok &= bool(good); print(("PASS " if good else "FAIL ") + name + (f"  [{info}]" if info != "" else ""))
pr = json.loads(sp.run(["ffprobe", "-v", "error", "-count_packets", "-show_streams", "-show_format", "-of", "json", f], capture_output=True, text=True).stdout)
v = next(s for s in pr["streams"] if s["codec_type"] == "video"); a = next(s for s in pr["streams"] if s["codec_type"] == "audio")
check("1920x1080", (v["width"], v["height"]) == (1920, 1080)); check("24 fps constant", v["r_frame_rate"] == "24/1" == v["avg_frame_rate"]); check("2160 frames", int(v["nb_read_packets"]) == 2160, v["nb_read_packets"])
check("video 90.000 s", abs(float(v["duration"]) - 90) < 5e-4, v["duration"]); check("audio 90.000 s", abs(float(a["duration"]) - 90) < 5e-3, a["duration"]); check("container 90.000 s", abs(float(pr["format"]["duration"]) - 90) < 5e-3, pr["format"]["duration"])
def video():  # luma at the native art resolution, plus a full-size test of the pixel grid
    raw = sp.run(["ffmpeg", "-v", "error", "-i", f, "-vf", "crop=1920:1080,scale=480:270:flags=neighbor,format=gray", "-f", "rawvideo", "-"], capture_output=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(-1, 270, 480)
def audio(): return np.frombuffer(sp.run(["ffmpeg", "-v", "error", "-i", f, "-f", "f32le", "-ar", "48000", "-ac", "2", "-"], capture_output=True).stdout, np.float32).reshape(-1, 2)
def grid(t):
    im = np.frombuffer(sp.run(["ffmpeg", "-v", "error", "-ss", str(t), "-i", f, "-frames:v", "1", "-vf", "format=gray", "-f", "rawvideo", "-"], capture_output=True).stdout, np.uint8).reshape(270, 4, 480, 4).astype(float)
    return float(im.std(axis=(1, 3)).mean())
with ThreadPoolExecutor(4) as ex:
    fv, fa = ex.submit(video), ex.submit(audio); g = list(ex.map(grid, [2, 14.5, 41, 63, 72])); Y, x = fv.result(), fa.result()
check("decoded frames", len(Y) == 2160, len(Y)); check("crisp 4x4 pixel blocks", max(g) < 2.5, "mean spread inside a block, of 255: " + ", ".join(f"{q:.2f}" for q in g))
d = np.abs(np.diff(Y.astype(np.int16), axis=0)); moved = (d > 6).mean((1, 2)); end = int(89.7 * 24)
check("no static frames", (moved[:end - 24] > .001).all(), f"least-moving frame changes {100 * moved[:end - 24].min():.2f}% of pixels, median {100 * np.median(moved[:end - 24]):.0f}%"); check("last frame fully black", Y[-1].max() <= 17, Y[-1].max())
# WCAG-style general flash: opposing luminance swings of >=10% over >=25% of the picture, at most 3 pairs in any second
L = ((np.clip(Y.astype(np.float32) - 16, 0, 219) / 219) ** 2.2)[:, ::3, ::3]; area = np.zeros(2160, int); st = np.zeros(L.shape[1:], np.int8); ref = L[0].copy(); worst = 0; ev = []
for i in range(1, 2160):
    up = (L[i] - ref > .1) & (np.minimum(L[i], ref) < .8); dn = (ref - L[i] > .1) & (np.minimum(L[i], ref) < .8); fu, fd = (up & (st <= 0)).mean(), (dn & (st >= 0)).mean()
    if fu > .25: ev.append((i, 1))
    if fd > .25: ev.append((i, -1))
    st[up] = 1; st[dn] = -1; ref = np.where(up | dn, L[i], np.where(st > 0, np.maximum(ref, L[i]), np.minimum(ref, L[i])))
for i, _ in ev: worst = max(worst, sum(1 for j, _ in ev if i <= j < i + 24))
check("no rapid flashing", worst <= 6, f"most large luminance swings in one second: {worst} (limit 6 = 3 flashes)")
m = np.abs(x).max(1); sr = 48000; db = lambda q: 20 * np.log10(q + 1e-9)
check("complete silence 11.51-11.99 s", m[int(11.51 * sr):int(11.99 * sr)].max() < 2e-4, f"{db(m[int(11.51*sr):int(11.99*sr)].max()):.0f} dB peak"); check("peak below 0 dBFS", m.max() < 1, f"{db(m.max()):.1f} dB")
lo = np.sqrt((x[int(86.05 * sr):] ** 2).mean()); mid = np.sqrt((x[int(60 * sr):int(64 * sr)] ** 2).mean()); check("music gone after 86 s (only faint rain/siren)", db(lo) < db(mid) - 15, f"{db(lo):.0f} dB vs {db(mid):.0f} dB")
E = [l.split() for l in sp.run([here + "/build/film", "events"], capture_output=True, text=True).stdout.splitlines()]; ev = {e[0]: list(map(int, e[1:])) for e in E if e[0] != "caption"}
y = x.mean(1); hf = np.diff(y, prepend=0); n = 120; e = np.sqrt((hf[:len(hf) // n * n].reshape(-1, n) ** 2).mean(1)); flux = np.maximum(0, np.log(e[2:] + 1e-4) - np.log(e[:-2] + 1e-4)); tt = (np.arange(len(flux)) + 2) * n / sr
for k in ["impact", "crackLeg", "crackMicro", "spleenTear", "breach", "platelet", "brainHit", "neuronFire", "axonBreak", "lungHit", "o2Capillary", "o2Lung", "heart"]:
    fr = [q for q in ev[k] if k != "heart" or q < 240]; off = [];
    for q in fr: w = np.abs(tt - q / 24) < 1.5 / 24; off.append((tt[w][flux[w].argmax()] - q / 24) * 24)
    off = np.array(off); inside = np.mean(np.abs(off) < 1); check(f"sync {k}", inside >= .8, f"{len(fr)} events, {100*inside:.0f}% of audio onsets within 1 frame, median {np.median(off):+.2f} frame")
all_on = all(q % 3 == 0 for k in ev if k not in ("heart", "neuronFire") for q in ev[k]); check("events sit on the 1/16 grid", all_on)
for c in E:
    if c[0] == "caption": h = float(c[2]) - float(c[1]); check(f"caption fully readable from {float(c[1]):.2f} s", h >= 2.995, f"{h:.2f} s")
print("ALL PASS" if ok else "SOME CHECKS FAILED"); sys.exit(not ok)

"""The sound of the film, built from the same script as the pictures (film/script.js).
   python3 sound/mix.py [--out out/sound.wav] [--stems 1]
One rule runs through all of it: when she is far she is loud, when she is near she is soft, and when she is here
there is nothing to hear at all."""
import hashlib
import inspect
import json
import os
import subprocess
import sys

import numpy as np
import soundfile as sf
from scipy.ndimage import maximum_filter1d, uniform_filter1d

from synth import *

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
arg = lambda k, d: sys.argv[sys.argv.index('--' + k) + 1] if '--' + k in sys.argv else d
JS = "import * as s from '%s/film/script.js'; console.log(JSON.stringify({L: s.LINES, C: s.CUE, K: s.CUTS, E: s.END}))" % ROOT
script = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', JS]))
LINES, CUE, CUTS, END = script['L'], script['C'], dict(script['K']), script['E']
N = int(END * SR)
R = np.random.default_rng(1771)
bus = {k: np.zeros((2, N), np.float32) for k in ('voice', 'night', 'fx', 'her', 'music', 'today')}


# ---------- desk ----------
def pan(x, p):
    a = (np.clip(p, -1, 1) + 1) * np.pi / 4
    return np.stack([x * np.cos(a), x * np.sin(a)]) * 1.189


def put(name, x, t, level=None, p=0.0, wet=0.0, ir=None, dry=1.0, a=0.0, b=0.0):
    """Lay a sound on the timeline. level: its loudest tenth of a second, in dBFS."""
    if level is not None:
        x = loud(x, level)
    if a or b:
        x = fade(x, a, b)
    x = pan(x, p) if x.ndim == 1 else x
    y = x * dry
    if wet:
        z = through(x, ir) * wet
        z[:, :x.shape[1]] += y
        y = z
    i = max(0, int(round(t * SR)))
    m = min(y.shape[1], N - i)
    if m > 0:
        bus[name][:, i:i + m] += y[:, :m]


def ear(x, t, level, side=1):
    """So near that only one ear hears it properly."""
    x = loud(x, level)
    x = x + 0.38 * filt(x, 146, 735)
    far = np.pad(filt(x, None, 900), (int(0.00065 * SR), 0))[:len(x)] * db(-13)
    put('her', np.stack([far, x] if side > 0 else [x, far]), t, None, wet=0.11, ir=NEAR)


def bed(name, make, level=-20):
    """A piece of night that can go round and round. Costly, so it is kept in out/cache."""
    def used(c):
        return set(c.co_names).union(*[used(k) for k in c.co_consts if inspect.iscode(k)])
    src = (inspect.getsource(make) + ''.join(inspect.getsource(globals()[k]) for k in sorted(used(make.__code__)) if inspect.isfunction(globals().get(k)))).encode()
    f = os.path.join(ROOT, 'out', 'cache', f'{name}-{hashlib.md5(src).hexdigest()[:10]}.npy')
    if not os.path.exists(f):
        os.makedirs(os.path.dirname(f), exist_ok=True)
        x = np.atleast_2d(make(np.random.default_rng(len(name) * 97 + ord(name[0]))))
        k = int(0.6 * SR)
        w = np.linspace(0, np.pi / 2, k)
        y = x[:, :-k].copy()
        y[:, :k] = y[:, :k] * np.sin(w) + x[:, -k:] * np.cos(w)
        np.save(f, loud(y, level).astype(np.float32))
    return np.load(f)


def ride(name, x, points):
    """Play a bed under a fader: [(time, dB), ...]. Below -90 is off."""
    t, v = zip(*points)
    for i in range(0, N, SR):
        j = np.arange(i, min(N, i + SR))
        g = np.interp(j / SR, t, v)
        if g.max() > -90:
            bus[name][:, i:i + len(j)] += (x[:, j % x.shape[1]] * np.where(g > -90, db(g), 0)).astype(np.float32)


def call(x, t, level, p, ir, low, wet):
    """She laughs, and the forest answers in time."""
    x = pan(loud(x, level), p)
    y = through(filt(x, low, None), ir) * wet
    y[:, :x.shape[1]] += x
    put('her', y, t)


def between(a, b):
    return slice(int(a * SR), int(b * SR))


q = np.random.default_rng(5)
NEAR = space(q, 0.5, 0.45, 0.25, 0, (), 0, 6000)
FOREST = space(q, 3.4, 2.6, 0.9, 0.03, [(0.21, 0.42, -0.6, 2600), (0.36, 0.32, 0.7, 1900), (0.61, 0.25, -0.3, 1500), (0.97, 0.17, 0.5, 1100), (1.45, 0.11, -0.7, 900)], 0.04, 5500)
VALLEY = space(q, 4.6, 3.2, 1.0, 0.05, [(0.31, 0.30, -0.8, 1500), (0.55, 0.18, 0.8, 1000)], 0.06, 3500)
ANSWER = answer(np.random.default_rng(3), 0.33, 0.9, 0.03, 0.5, 0.5, 0.5, 3000, 0.83)
ANSWER2 = answer(np.random.default_rng(3), 0.34, 0.7, 0.035, 0.5, 0.45, 0.5, 2400, 0.8)
SQUARE = space(q, 1.9, 1.5, 0.6, 0.02, [(0.13, 0.4, -0.7, 3000), (0.24, 0.3, 0.6, 2200)], 0.02, 6000)

# ---------- the narrator ----------
take = {}
for k in 'abc':
    raw = subprocess.check_output(['ffmpeg', '-v', 'error', '-i', f'{HERE}/narasi/{k}.mp3', '-ar', str(SR), '-ac', '1', '-f', 'f32le', '-'])
    x = filt(np.frombuffer(raw, np.float32).astype(float), 72, None)
    x = x + 0.22 * filt(x, 2600, 6500, 1) - 0.12 * filt(x, 220, 420, 1)
    e = np.sqrt(uniform_filter1d(x ** 2, int(0.03 * SR)))
    voiced = np.sqrt(np.mean(x[e > db(-38)] ** 2))
    x = x / voiced * db(-20)
    e = 20 * np.log10(np.sqrt(uniform_filter1d(x ** 2, int(0.025 * SR))) + 1e-6)
    cut = uniform_filter1d(np.maximum(0, e + 21) * 0.55, int(0.04 * SR))
    take[k] = x * db(-cut) * db(3.2)
SPEECH = np.concatenate([take[k] for k in 'abc'])


def lufs(x):
    y = lfilter([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585], x)
    y = uniform_filter1d(lfilter([1, -2, 1], [1, -1.99004745483398, 0.99007225036621], y) ** 2, int(0.1 * SR))
    return -0.691 + 10 * np.log10(2 * np.mean(y[y > y.max() * 0.03]))


for l in LINES:
    x = take[l['take']][between(max(0, l['from'] - 0.05), l['to'] + 0.06)]
    x = fade(x, 0.03, 0.07)
    x = x * db(np.clip(0.75 * ((-24.5 if l.get('soft') else -18.5) - lufs(x)), -3, 8))
    near = l['id'] in ('pelan', 'n8', 'ketujuh', 'tidur', 'apaapa')
    put('voice', x, l['at'] - min(0.05, l['from']), None, wet=0.035 if near else 0.07, ir=NEAR)

# ---------- the night ----------
crickets = bed('cricket', lambda r: chorus(r, 13, 12))
few = bed('few', lambda r: chorus(r, 11, 4, 4550, 0.12))
water = bed('water', lambda r: np.stack([river(r, 15 * SR), river(r, 15 * SR)]))
laps = bed('lap', lambda r: lapping(r, 16))
frogs = bed('frogs', lambda r: (lambda x: through(x, FOREST)[:, :19 * SR] * 0.8 + x * 0.25)(np.stack([frog(r, 19) + 0.25 * frog(r, 19, (380, 1020), 27, 2.6), frog(r, 19, (300, 860), 22, 3.4) + 0.2 * frog(r, 19)])))
STOP = 0.05
hush, l1, l2, out = CUE['hush'], CUE['laugh1'], CUE['laugh2'], 200.75
ride('night', crickets, [(0, -99), (2.0, -99), (4.8, -19), (15.2, -17), (16.0, -22), (hush, -21), (hush + STOP, -99), (24.0, -99), (25.4, -16), (36, -17), (l1, -15), (l1 + 0.22, -99), (59, -99), (64, -40), (68, -34), (68.4, -99), (168.9, -99), (171.6, -16), (174.35, -15), (174.4, -99), (190.0, -99), (192.5, -20), (196.6, -18), (out - 0.30, -17), (out - 0.25, -99), (END, -99)])
ride('night', few, [(0, -99), (68.2, -99), (69.4, -19), (l2, -18), (l2 + 0.18, -99), (81.5, -99), (84, -34), (87, -34), (89.2, -99), (END, -99)])
ride('night', frogs, [(0, -99), (23.8, -99), (25.5, -20), (l1, -17), (l1 + 0.1, -99), (190, -99), (193, -27), (199.0, -27), (199.4, -99), (END, -99)])
ride('night', water, [(0, -99), (1.5, -60), (5, -22), (15.2, -22), (16.0, -27), (hush, -27), (hush + 0.12, -40), (18.8, -44), (19.0, -99), (23.8, -99), (24.8, -20), (33.5, -20), (36.8, -22), (l1, -22), (l1 + 0.3, -30), (56.2, -30), (57.6, -20), (68.2, -22), (l2, -23), (79.4, -21), (89.6, -26), (92, -31), (119.6, -33), (120.3, -46), (123.0, -46), (124.0, -34), (132.2, -36), (136, -99), (148.2, -99), (150.5, -24), (158.5, -22), (158.6, -99), (159.2, -26), (168.4, -26), (172, -22), (174.35, -20), (174.4, -34), (189.4, -40), (190.5, -26), (196, -20), (out, -21), (out + 0.10, -99), (205.8, -99), (207.4, -26), (209.6, -28), (210.9, -99)])
ride('night', laps, [(0, -99), (23.8, -99), (33.6, -40), (34, -15), (48, -15), (l1, -14), (l1 + 0.3, -22), (56.2, -22), (57.6, -12), (61.2, -20), (68.2, -14), (79.4, -14), (89.6, -13), (101.6, -16), (119.6, -18), (120.3, -99), (123.0, -99), (124.0, -22), (129.6, -20), (132.2, -99), (148.2, -99), (151, -17), (158.5, -15), (158.6, -99), (206, -99), (207, -26), (210.8, -99), (END, -99)])

# ---------- paddles ----------
def oars(t0, t1, rate, level, near=True):
    k = int(np.ceil(t0 * rate - 0.05))
    while (k + 0.05) / rate < t1:
        t = (k + 0.05) / rate
        for j, p in enumerate((-0.55, 0.5, -0.2) if near else (-0.3, 0.35)):
            put('fx', stroke(R), max(0, t + R.normal(0, 0.035)), level - 3 * j, p, 0.30, NEAR)
        if near:
            put('fx', creaking(R.uniform(0.25, 0.5), R), t + R.uniform(0.1, 0.3), level - 20, R.uniform(-0.5, 0.5), 0.35, NEAR)
        k += 1


for i in range(5):
    oars(24.6 + i * 0.32, 33.4, 0.40, -37 - i, False)
oars(33.8, 36.7, 0.42, -34)
oars(36.9, 48.1, 0.42, -31)
oars(48.3, l1, 0.42, -34)
oars(57.7, CUE['freeze'] - 0.2, 0.42, -32)
oars(68.8, 73.5, 0.36, -38, False)
oars(73.7, l2 + 0.3, 0.36, -34)
oars(79.6, 81.3, 0.36, -33)
for t in np.concatenate([np.arange(5.0, 17, 3.31), np.arange(37.4, 48, 2.99), np.arange(62.0, 68, 2.99)]):
    put('fx', squeak(R, R.uniform(0.18, 0.32)), t + R.normal(0, 0.08), -47, R.uniform(-0.2, 0.5), 0.5, NEAR)

# 1, 2. Put your headphones on. The rule.
put('music', gong(94, R, 5, 6), 0.75, -33, 0, 0.5, FOREST)
for c in CUE['paddle']:
    put('fx', stroke(R, 1.3), c + 0.32, -25, 0.30, 0.30, NEAR)
    for j in range(3):
        put('fx', drip(R), c + 1.75 + j * R.uniform(0.28, 0.45), -40 - 3 * j, 0.3, 0.4, NEAR)
ear(inhale(1.0, R, 900, 2100), hush + 0.55, -41)

# 3. The title does what it says.
for t, g in zip(CUE['titleBeats'][:-1], (0, -7, -13, -18.5, -24, -29.5, -35)):
    x = loud(drum(52, R, 0.55, 1.3), 0)
    x = np.pad(x, (0, 4 * SR - len(x))) + loud(gong(94, R, 4, 4), -7) + (loud(cannon(R, 0.6, 0.5, 4), -4) if g > -10 else 0)
    x = filt(x, 38, None) * np.exp(-tt(4) / (0.60 if g == 0 else 0.42))
    put('music', x, t, -11.5 + g, 0, 0.35, SQUARE)
i = between(CUE['titleBeats'][-1] - 0.02, 23.8)                       # the last beat is silence
bus['music'][:, i] *= np.exp(-np.arange(i.stop - i.start) / SR / 0.05)
bus['music'][:, i.stop:i.stop + 5 * SR] *= 0

# ---------- gambus ----------
NOTE = {n: 440 * 2 ** ((k - 69) / 12) for n, k in dict(D2=38, A2=45, D3=50, Eb3=51, E3=52, Fs3=54, G3=55, A3=57, Bb3=58, B3=59, C4=60, D4=62, Eb4=63, E4=64, Fs4=66, G4=67, A4=69, B4=71, D5=74).items()}


def gambus(t0, score, level, p=0.15, wet=0.22, ir=None):
    for t, n, *g in score:
        put('music', pluck(NOTE[n], R, 3.2, 0.42), t0 + t + R.normal(0, 0.008), level + (g[0] if g else 0), p, wet, ir if ir is not None else FOREST)


# 4, 5. Fourteen boats
put('music', gong(94, R, 7, 9), 23.9, -27, 0, 0.45, FOREST)
put('music', swell(11, R, (73.4, 110, 146.8), 0.3), 23.8, -34, 0, 0.3, FOREST, a=0.6, b=2.0)
gambus(24.9, [(0, 'A3'), (0.95, 'Bb3'), (1.25, 'A3', -2), (1.62, 'G3', -2), (2.10, 'Fs3'), (2.85, 'Eb3', -1), (3.2, 'D3'), (3.2, 'D2', -3)], -27)
gambus(30.0, [(0, 'D3', -2), (0.45, 'Fs3', -2), (0.9, 'G3', -1), (1.35, 'A3'), (2.2, 'C4'), (2.5, 'Bb3', -2), (2.8, 'A3', -1), (3.3, 'Fs3', -2)], -28)
for t in np.arange(27.625, 33.4, 2.5):
    put('music', drum(84, R, 0.22, 0.6), t, -34, -0.2, 0.4, FOREST)
    put('music', drum(84, R, 0.18, 0.5), t + 0.42, -39, -0.2, 0.4, FOREST)
put('music', gong(125, R, 5, 6), 33.65, -28, 0.2, 0.4, FOREST)
gambus(34.0, [(0, 'D3'), (0, 'A2', -3), (1.0, 'Eb3', -2), (1.5, 'D3', -2)], -29)
# 6, 7
gambus(37.0, [(0, 'D2'), (2.38, 'A2', -3)], -29)
gambus(41.3, [(0, 'D2'), (2.0, 'Eb3', -4), (2.5, 'D3', -4)], -30)
put('music', swell(4.4, R, (73.4, 110), 0.75), 44.2, -37, 0, 0.3, FOREST)
put('fx', creaking(0.7, R), 45.8, -45, -0.3, 0.4, NEAR)

# ---------- 8. The first night: loud, therefore far ----------
r = np.random.default_rng(8)
call(laugh(r, FAR, (0, 0.33, 0.66), 4), l1, -14.5, 0.25, ANSWER, 375, 0.27)
call(laugh(r, FAR, (0, 0.33), 5, 568 * 1.13), CUE['laugh1b'], -15.5, 0.55, ANSWER, 375, 0.27)
ear_in = inhale(0.42, R, 1200, 2600)
put('her', ear_in, CUE['laugh1b'] - 0.36, -30, 0.45, 0.8, FOREST, 0.6)
put('fx', flock(R), l1 + 0.25, -31, 0, 0.3, FOREST)
put('music', swell(6.5, R, (55, 58.3, 110, 116.5), 0.10), l1 + 0.02, -27, 0, 0.5, FOREST)
i = between(55.7, 60)
bus['her'][:, i] *= np.interp(np.arange(i.stop - i.start) / SR, (0, 0.5, 2.2), (1, 0.30, 0.2))
# 9. Everybody stops.
z = CUE['freeze']
put('fx', cloth(R, 0.5), z + 0.72, -36, 0.1, 0.3, NEAR)
for i in range(4):
    for j in range(3):
        t = z + 0.3 + i * 0.21 + 0.5 + j * 1.7
        if t < 61.1:
            put('fx', drip(R), t, -33 - R.uniform(0, 4), (0.5, -0.5)[i % 2] * 0.8, 0.5, NEAR)
# 10. Only one of them smiles.
put('music', cluster(2.4, R, 466, 7, 0.55), CUE['smile'] - 0.2, -39, 0, 0.6, FOREST)
put('fx', creaking(0.6, R), 65.3, -48, -0.2, 0.5, NEAR)
put('music', gong(94, R, 6, 7), 67.3, -31, 0, 0.5, FOREST)

# ---------- 11, 12. The second night: half as loud ----------
gambus(68.7, [(0, 'A3'), (1.6, 'Bb3', -1), (3.0, 'A3', -2), (3.0, 'D3', -5)], -30, 0.1, 0.45)
put('night', kedasih(R), 70.6, -41, -0.7, 0.9, FOREST, 0.4)
call(laugh(np.random.default_rng(8), NEARER, (0, 0.34, 0.68), 2), l2, -22, 0.15, ANSWER2, 586, 0.687)
put('music', swell(4.0, R, (55, 58.3, 110), 0.2), l2 + 0.1, -33, 0, 0.5, FOREST)

# ---------- 13. The empty boat ----------
for t, g in ((81.9, -44), (83.2, -41), (84.9, -38), (86.4, -40), (88.0, -42)):          # its lamp, or a child, a long way off
    put('fx', squeak(R, R.uniform(0.24, 0.36)), t, g, -0.45, 0.3, FOREST, 0.8)
put('fx', knock(R, 128, 0.09, 0.5), 85.15, -25, -0.3, 0.5, NEAR)
put('fx', knock(R, 150, 0.07, 0.4), 85.62, -31, -0.35, 0.5, NEAR)
put('fx', creaking(1.2, R, 0.9), 85.2, -42, -0.3, 0.5, NEAR)
put('fx', stroke(R, 0.7), 85.3, -36, -0.4, 0.4, NEAR)
put('music', cluster(7.0, R, 554, 9, 0.93), 81.6, -36, 0, 0.5, FOREST)
put('music', swell(7.6, R, (55, 58.3, 110), 0.9), 81.2, -34, 0, 0.3, FOREST)
i = between(88.62, 95)                                                # "Orangnya tidak ada." and the strings stop
bus['music'][:, i] *= np.exp(-np.arange(i.stop - i.start) / SR / 0.10)

# ---------- 14. The third night: nothing ----------
for t, p in ((90.9, 0.5), (94.9, -0.6), (97.3, 0.3), (100.6, -0.3)):
    put('fx', drip(R), t, -41, p, 0.8, NEAR)

# ---------- 15. Seven of us ----------
def beats(t0, t1, b0, b1, g0, g1, p=0.0):
    t = t0
    while t < t1:
        u = (t - t0) / (t1 - t0)
        put('fx', heart(R), t, g0 + (g1 - g0) * u, p, 0.12, NEAR)
        t += 60 / (b0 + (b1 - b0) * u)


at = {l['id']: l['at'] for l in LINES}
beats(104.2, 119.7, 54, 96, -36, -25)
for i in range(1, 6):
    t = at[f'n{i}']
    put('fx', cloth(R, 0.35), t - 0.22, -39, 0.25 if i % 2 else -0.25, 0.4, NEAR)
    if i % 2:
        put('fx', creaking(R.uniform(0.3, 0.5), R), t + 0.75, -47, R.uniform(-0.4, 0.4), 0.4, NEAR)
put('music', swell(9.5, R, (36.7, 73.4, 77.8, 110), 0.85), 113.4, -32, 0, 0.3, FOREST)
i = between(119.9, 125)
bus['music'][:, i] *= np.exp(-np.arange(i.stop - i.start) / SR / 0.12)
for t in (120.10, 120.17, 120.26):                                    # the lamp shivers
    put('fx', ember(0.16, R), t, -33, -0.3, 0.3, NEAR)
put('music', cluster(1.35, R, 1244, 7, 0.97), 121.65, -40, 0, 0.2, FOREST)
i = between(123.0, 129)
bus['music'][:, i] *= np.exp(-np.arange(i.stop - i.start) / SR / 0.02)

# ---------- 16, 17. Do not turn round ----------
sh = CUE['shoulder']
beats(123.5, sh - 0.3, 88, 92, -35, -33)
ear(inhale(1.05, R, 850, 2100), 124.95, -39)
ear(inhale(1.35, R, 1900, 700)[::-1], 126.7, -38)
put('fx', cloth(R, 0.4), 126.2, -36, -0.1, 0.3, NEAR)
put('fx', cloth(R, 0.3), sh - 0.03, -31, 0.45, 0.3, NEAR)
put('fx', drum(74, R, 0.16, 0.3), sh, -24, 0.4, 0.2, NEAR)
for j in range(4):
    put('fx', knock(R, 1250 + 120 * j, 0.008, 0.6), sh + 0.05 + j * 0.055, -37, 0.5, 0.3, NEAR)
put('music', cluster(1.5, R, 740, 9, 0.06), sh, -33, 0.2, 0.5, FOREST)
beats(129.7, 136.0, 96, 138, -30, -22)
put('music', swell(6.2, R, (36.7, 55, 73.4, 77.8, 110), 0.985), 129.9, -23, 0, 0.2, FOREST)

# ---------- 18. The match ----------
touch, B = CUE['touch'], CUE['boom']
put('fx', ember(touch - 132.25, R), 132.25, -33, 0.15, 0.2, NEAR)
x = fuse(B[0] - touch, R)
put('fx', x * smooth(0, 0.04, np.linspace(0, 1, len(x))) * db(np.linspace(-7, 0, len(x))), touch, -19, 0.0, 0.25, NEAR)
i = between(B[0] - 0.045, B[0])                                       # the breath before it
for k in ('music', 'fx', 'night'):
    bus[k][:, i] *= np.linspace(1, 0, i.stop - i.start) ** 2
    bus[k][:, i.stop:i.stop + 3 * SR] = 0

# ---------- 19. Every shot is quieter than the one before ----------
for t, g, lp, d in zip(B[:4], (0, -9, -17.5, -26), (None, 2200, 800, 340), (0.80, 0.62, 0.52, 0.50)):
    x = cannon(R, 1.2, 1.0 if g == 0 else 0.6, 5.5)
    x = (filt(x, None, lp) if lp else x) * np.exp(-tt(5.5) / d)
    put('fx', filt(x, 30, None), t, -7.5 + g, 0, 0.30, VALLEY)
n = int((CUE['faceEnd'] - B[0]) * SR)
t = np.arange(n) / SR
ring = (np.sin(TAU * 4120 * t) + 0.5 * np.sin(TAU * 4131 * t) + 0.35 * np.sin(TAU * 6240 * t)) * np.interp(t, (0, 0.3, 2.4, 8.3, 8.6, n / SR), (0, 0.6, 0.45, 0.9, 1.0, 1.0))
put('fx', np.stack([ring, ring * 0.8]), B[0], -39)
i = between(B[4], CUE['faceEnd'])                                     # she laughs and there is no sound
bus['fx'][:, i] *= np.interp(np.arange(i.stop - i.start) / SR, (0, 0.35), (1, 0.55))
for k in ('fx', 'music', 'night'):
    bus[k][:, between(CUE['faceEnd'], CUTS['subuh'])] = 0
ear(laugh(np.random.default_rng(7), BESIDE, (0,)), CUE['hi'], -28)

# ---------- 20. The seat at the back ----------
put('music', swell(9.5, R, (73.4, 110, 146.8, 155.6), 0.45), 148.4, -36, 0, 0.5, FOREST)
for j, t in enumerate(np.arange(149.5, 158.2, 2.03)):
    put('fx', creaking(R.uniform(0.7, 1.2), R, 0.9 if j % 2 else 1.05), t, -44, -0.35, 0.5, NEAR)
put('night', kedasih(R, 6), 151.6, -42, 0.7, 0.9, FOREST, 0.35)
gambus(152.5, [(0, 'D3', -2), (0, 'D2'), (1.9, 'Eb3', -3)], -32, -0.1, 0.4)
put('music', gong(94, R, 6, 7), 156.7, -28, 0, 0.5, FOREST)
i = between(158.55, 160)
for k in ('music', 'fx', 'night'):
    bus[k][:, i] *= np.exp(-np.arange(i.stop - i.start) / SR / 0.04)

# ---------- 21. The paper city ----------
hit = 161.45
put('fx', whoosh(hit - 158.95, R, 260, 1500, 0.72) * np.linspace(0.4, 1, int((hit - 158.95) * SR)), 158.95, -27, 0.3, 0.2, NEAR)
put('fx', drum(58, R, 0.3, 1.2), hit, -17, -0.4, 0.3, SQUARE)
put('fx', cannon(R, 0.3, 0.2, 2), hit, -24, -0.4, 0.2, SQUARE)
for j in range(11):
    put('fx', paper(R, R.uniform(0.3, 0.6), 0.25), 161.5 + 2.4 * (j / 11) ** 0.9, -30 - R.uniform(0, 5), R.uniform(-0.8, 0.8), 0.25, NEAR)
pops = [(162.02, -20, -0.45), (162.50, -23, -0.1), (162.98, -20, 0.5)] + [(164.0 + 0.23 * k, -27 - (k % 3), (-0.8, 0.1, 0.8, -0.3, 0.6, -0.6, 0.3)[k]) for k in range(7)] + [(164.7 + 0.26 * k, -32, (-1) ** k * 0.6) for k in range(5)]
for t, g, p in pops:
    put('fx', paper(R, 0.30 if g > -24 else 0.34, 1 if g > -24 else 0.3), t, g, p, 0.25, NEAR)
    if g > -28:
        put('fx', knock(R, 180 if g > -24 else 300, 0.05, 0.8), t + 0.30, g - 4, p, 0.3, NEAR)
for k in range(9):
    put('fx', knock(R, 260 + 18 * k, 0.035, 1.4), 167.1 + 0.22 + k * 0.055, -23, -0.7 + 1.4 * k / 8, 0.25, NEAR)
put('fx', cloth(R, 0.45), 168.0, -27, 0.1, 0.25, NEAR)
# a tune for a town: gambus and rebana, then the river turns it over
u = 0.24
keep, bus['music'] = bus['music'], np.zeros((2, N), np.float32)
tune = 'D4 . E4 Fs4 A4 . Fs4 . G4 . Fs4 E4 D4 . E4 . Fs4 . A4 . B4 A4 Fs4 E4 D4 . Fs4 E4 D4 . A3 .'.split()
gambus(0.0, [(i * u, n, (0, -2.5, -1, -2.5)[i % 4]) for i, n in enumerate(tune) if n != '.'], -25, 0.2, 0.18, SQUARE)
gambus(0.0, [(i * u * 4, n, -2) for i, n in enumerate('D3 A2 G3 A2 D3 A2 D3 A2'.split())], -29, 0.2, 0.18, SQUARE)
for i in range(32):
    g = {0: 0, 3: -4, 4: -7, 6: -3, 7: -8}.get(i % 8)
    if g is not None:
        put('music', drum(82 if i % 8 in (0, 6) else 190, R, 0.16, 0.9), i * u, -27 + g, -0.25, 0.22, SQUARE)
song, bus['music'] = bus['music'][:, :11 * SR].copy(), keep
m0, roll = 162.02, CUE['roll']
tm = np.arange(int(10.4 * SR)) / SR
speed = np.interp(tm, (0, roll - m0, roll - m0 + 3.2, 10.4), (1, 1, 0.22, 0.12))
pos = np.cumsum(speed)
song = np.stack([np.interp(pos, np.arange(song.shape[1]), song[c], right=0) for c in range(2)]) * db(-4.5) * np.interp(tm, (0, roll - m0 + 1.6, roll - m0 + 3.5), (1, 1, 0))
put('music', song, m0)
put('music', whoosh(3.5, R, 70, 700, 0.8), roll - 0.1, -25, 0, 0.3, VALLEY)
put('music', swell(3.4, R, (36.7, 55, 73.4, 77.8, 110), 0.97), roll, -24, 0, 0.3, FOREST)
put('music', gong(94, R, 7, 8), roll + 3.25, -19, 0, 0.45, FOREST)
put('music', drum(46, R, 0.7, 1.0), roll + 3.25, -16, 0, 0.4, FOREST)
i = between(174.36, 183)
bus['music'][:, i] *= np.exp(-np.arange(i.stop - i.start) / SR / 0.05)

# ---------- 22. Tonight ----------
d = 15.4
people = loud(bed('people', lambda r: crowd(r, 16, SPEECH))[:, :int(d * SR)].astype(float), -29)
put('today', people, 174.35, None, 0, 0.12, SQUARE, a=0.8, b=0.4)
cheer = loud(bed('cheer', lambda r: crowd(r, 4, SPEECH, 26))[:, :int(3.4 * SR)].astype(float), -23) * np.interp(np.arange(int(3.4 * SR)) / SR, (0, 0.35, 1.0, 3.4), (0, 1, 0.8, 0))
put('today', cheer, CUE['log'][0] + 0.45, None, 0, 0.12, SQUARE)
for b in np.arange(174.75, 187.6, 2.4):
    for t, g in ((0, 0), (0.6, -2), (1.2, -1), (1.5, -4), (1.8, -1)):
        put('today', drum(66, R, 0.34, 1.0), b + t, -28 + g, -0.55, 0.5, SQUARE)
    for t in (0.3, 0.9, 1.35, 1.65, 2.1, 2.25):
        put('today', knock(R, 640, 0.03, 0.8), b + t, -39, 0.6, 0.5, SQUARE)
for t, p in zip(CUE['fire'], (-0.6, 0.5, -0.1, 0.7)):                 # eighty metres away: the light comes first
    put('today', firework(R), t + 0.23, -25, p, 0.5, SQUARE)
    x = filt(R.standard_normal(int(0.55 * SR)), 900, 3200) * np.linspace(0.2, 1, int(0.55 * SR)) ** 2
    put('today', x, t - 0.62, -42, p, 0.5, SQUARE, a=0.1, b=0.05)
for t, g, p in ((CUE['log'][0], -10, -0.3), (CUE['log'][1], -11, 0.0)):
    put('today', filt(cannon(R, 1.3, 0.5, 5.5), 30, None) * np.exp(-tt(5.5) / 0.9), t, g, p, 0.35, VALLEY)
s = between(185.8, 190.6)                                             # she is standing among them, and the feast goes a long way off
n = s.stop - s.start
t = 185.8 + np.arange(n) / SR
w = smooth(186.05, 187.3, t)
dull = np.stack([filt(bus['today'][c], None, 420)[s] for c in range(2)])
bus['today'][:, s] = (bus['today'][:, s] * (1 - w) + dull * w * 0.42) * (1 - smooth(188.8, 189.7, t))
bus['today'][:, s.stop:] = 0
beats(187.0, 189.5, 60, 60, -31, -30)
put('music', cluster(3.6, R, 466, 9, 0.8), 186.1, -37, 0.2, 0.5, FOREST)

# ---------- 23. The rule again ----------
for t in np.arange(191.0, 200, 4.19):
    put('fx', squeak(R, 0.28), t, -46, 0.15, 0.5, NEAR)
for t in np.arange(200.2, 200.7, 0.105):
    put('fx', ember(0.10, R), t, -35, 0.1, 0.3, NEAR)
put('fx', filt(R.standard_normal(int(0.22 * SR)), 500, 3500) * np.exp(-np.linspace(0, 6, int(0.22 * SR))), out - 0.03, -36, 0.1, 0.3, NEAR)
low = filt(pink(int(2.75 * SR), R), 45, 260) * np.interp(np.arange(int(2.75 * SR)) / SR, (0, 0.8, 2.75), (0, 1, 1.6))
put('music', low, out, -35)                                           # under the water the lamp still burns
i = between(203.45, 206)
for k in ('music', 'fx', 'night'):
    bus[k][:, i] = 0
ear(laugh(np.random.default_rng(7), BESIDE, (0, 0.235, 0.47)), CUE['lastHi'], -25.5)

# 24.
put('music', gong(94, R, 6, 5.2), 206.1, -30, 0, 0.5, FOREST)
gambus(206.6, [(0, 'A3', -1), (0.95, 'Bb3', -2), (1.35, 'A3', -3), (2.1, 'D3', -1)], -30, 0.1, 0.4)

# ---------- balance ----------
v = np.sqrt(np.maximum(uniform_filter1d(np.mean(bus['voice'].astype(float) ** 2, 0), int(0.18 * SR)), 0))
talk = uniform_filter1d(np.clip((20 * np.log10(v + 1e-6) + 46) / 14, 0, 1), int(0.30 * SR)).astype(np.float32)
mix = bus['voice'] + bus['her']
for k, g in {'night': 5.0, 'music': 8.0, 'fx': 4.0, 'today': 10.0}.items():
    bus[k] *= db(-g * talk)
    mix += bus[k]
gain = np.float32(db(float(arg('gain', 4.0))))
mix = np.stack([filt(mix[c], 26, None).astype(np.float32) for c in range(2)]) * gain
mix[:, -int(0.35 * SR):] *= np.linspace(1, 0, int(0.35 * SR))
# a limiter that sees the peak coming
top = db(-3.0)
need = np.minimum(1, top / np.maximum(np.max(np.abs(mix), 0), 1e-9))
g = uniform_filter1d(-maximum_filter1d(-need, int(0.060 * SR)), int(0.050 * SR))
mix = np.clip(mix * g, -top, top)
out_file = os.path.join(ROOT, arg('out', 'out/sound.wav'))
os.makedirs(os.path.dirname(out_file), exist_ok=True)
sf.write(out_file, mix.T, SR, 'PCM_24')
if '--stems' in sys.argv:
    for k in bus:
        sf.write(out_file.replace('.wav', f'_{k}.wav'), bus[k].T * gain, SR, 'PCM_16')
print(out_file, f'{N / SR:.2f} s', f'peak {20 * np.log10(np.abs(mix).max()):.1f} dBFS', f'limiter at most {20 * np.log10(g.min()):.1f} dB')

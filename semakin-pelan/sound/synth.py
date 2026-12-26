"""The instruments of the film: every sound except the narrator, made from noise, sines and filters.
Mono unless a function says otherwise, 48 kHz. The settings of the laugh, the crickets, the water, the heart, the gong
and the drum were found by a random search against a sound classifier, so that each is taken for the real thing."""
import numpy as np
from scipy.signal import butter, sosfilt, lfilter, oaconvolve, resample_poly

SR = 48000
TAU = 2 * np.pi
db = lambda x: 10 ** (x / 20)
tt = lambda d: np.arange(int(round(d * SR))) / SR


# ---------- tools ----------
def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def filt(x, lo=None, hi=None, order=2, sr=SR):
    if lo and hi:
        sos = butter(order, [lo, min(hi, sr * 0.49)], 'bandpass', fs=sr, output='sos')
    elif lo:
        sos = butter(order, lo, 'highpass', fs=sr, output='sos')
    else:
        sos = butter(order, hi, 'lowpass', fs=sr, output='sos')
    return sosfilt(sos, x)


def reso(x, f, bw):
    """A resonator with a gain of one at its peak."""
    r = np.exp(-np.pi * bw / SR)
    c = 2 * r * np.cos(TAU * f / SR)
    g = (1 - r) * np.sqrt(1 - 2 * r * np.cos(2 * TAU * f / SR) + r * r)
    return lfilter([g], [1, -c, r * r], x)


def pink(n, r):
    return lfilter([0.049922035, -0.095993537, 0.050612699, -0.004408786], [1, -2.494956002, 2.017265875, -0.522189400], r.standard_normal(n)) * 4


def wander(n, r, rate, lo=0.0, hi=1.0):
    """A value that drifts between lo and hi, about `rate` turns a second."""
    k = max(4, int(n / SR * rate) + 4)
    p = r.uniform(0, 1, k)
    x = np.linspace(0, k - 1.001, n)
    i = x.astype(int)
    f = x - i
    f = f * f * (3 - 2 * f)
    return lo + (hi - lo) * (p[i] * (1 - f) + p[i + 1] * f)


def peak(x, level=0.0):
    m = np.max(np.abs(x))
    return x * (db(level) / m) if m > 0 else x


def loud(x, level):
    """Set the level of the loudest 100 ms (RMS)."""
    y = x if x.ndim == 1 else np.sqrt(np.mean(x ** 2, 0))
    k = min(len(y), int(0.1 * SR))
    e = np.sqrt(np.max(np.convolve(y ** 2, np.ones(k) / k, 'valid')[::64]))
    return x * (db(level) / e) if e > 0 else x


def fade(x, a=0.005, b=0.01):
    n = x.shape[-1]
    w = np.ones(n)
    na, nb = min(n, int(a * SR)), min(n, int(b * SR))
    if na:
        w[:na] = np.sin(np.linspace(0, np.pi / 2, na)) ** 2
    if nb:
        w[-nb:] *= np.cos(np.linspace(0, np.pi / 2, nb)) ** 2
    return x * w


def add(dst, x, t):
    """Mix x into dst, t seconds from its start. Both mono."""
    i = int(round(t * SR))
    if i < 0:
        x, i = x[-i:], 0
    n = min(len(x), len(dst) - i)
    if n > 0:
        dst[i:i + n] += x[:n]
    return dst


# ---------- places ----------
def space(r, dur, rt_low, rt_high, pre=0.0, echoes=(), start=0.0, top=9000):
    """A stereo impulse response of unit energy. rt: seconds until lows and highs have dropped by 60 dB."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros((2, n))
    edges = [60, 250, 700, 1800, min(4200, top * 0.75), top]
    for c in range(2):
        for i in range(5):
            rt = rt_low + (rt_high - rt_low) * i / 4
            out[c] += filt(r.standard_normal(n), edges[i], edges[i + 1]) * 10 ** (-3 * t / rt) * [1.1, 1, 0.9, 0.7, 0.45][i]
        out[c] *= smooth(start, start + 0.05, t) if start else 1
    out /= np.sqrt(np.sum(out ** 2) / 2)
    for time, gain, pan, cut in echoes:
        m = int(0.09 * SR)
        e = filt(r.standard_normal(m) * np.exp(-np.arange(m) / SR / 0.018), 90, cut)
        e *= gain / np.sqrt(np.sum(e ** 2))
        a = (pan + 1) * np.pi / 4
        add(out[0], e * np.cos(a) * 1.4, time)
        add(out[1], e * np.sin(a) * 1.4, time)
    return np.pad(out, ((0, 0), (int(pre * SR), 0)))


def answer(r, step, rt=1.35, pre=0.024, wet=0.462, first=0.579, less=0.464, cut=3800, dull=0.843):
    """A forest whose echoes come back in time with the voice, so that every breath of a laugh stays a breath."""
    x = space(r, rt * 1.3, rt, rt * 0.5, pre, (), 0.02, 6500) * wet
    y = np.zeros((2, max(x.shape[1], int((step * 10 + 0.2) * SR))))
    y[:, :x.shape[1]] = x
    m = int(0.03 * SR)
    for i in range(5):
        e = filt(r.standard_normal(m) * np.exp(-np.arange(m) / SR / 0.004), 150, cut * dull ** i)
        e *= first * less ** i / np.sqrt(np.sum(e ** 2))
        a = ((-1) ** i * 0.7 + 1) * np.pi / 4
        add(y[0], e * np.cos(a) * 1.4, step * 2 * (i + 1))
        add(y[1], e * np.sin(a) * 1.4, step * 2 * (i + 1))
    return y


def through(x, ir):
    """x, mono or stereo, heard in a place. Stereo, with room for the tail."""
    x = np.atleast_2d(x)
    if len(x) == 1:
        x = np.vstack([x, x])
    return np.stack([oaconvolve(x[c], ir[c]) for c in range(2)])


# ---------- her ----------
MOUTH = {'e': np.array([600, 2250, 2950, 4250, 5400.]), 'i': np.array([380, 2650, 3350, 4400, 5600.])}
THROAT = dict(jit=0.0134, shim=0.052, sub=0.261, mix=0.904, size=1.17, bw=1.13, att=0.0146)
FAR = {**THROAT, **dict(f0=568, drop=0.67, fade=0.214, long=0.136, gap=0.319, step=0.175, duty=0.71, quick=0.897, fall=0.200, rise=0.272, h=0.135, dec=0.602, oq=0.811, tilt=1870, asp=0.438, i=0.422)}
NEARER = {**THROAT, **dict(f0=574, drop=0.865, fade=0.222, long=0.190, gap=0.250, step=0.180, duty=0.607, quick=0.896, fall=0.189, rise=0.276, h=0.167, dec=0.489, oq=0.755, tilt=2150, asp=0.470, i=0.499)}
BESIDE = dict(f0=562, drop=0.82, fade=0.471, long=0.181, gap=0.235, step=0.235, duty=0.7, quick=1.0, fall=0.373, rise=0.233, h=0.131, att=0.0206, dec=0.55, jit=0.0172, shim=0.144, sub=0.145, oq=0.618, tilt=1360, asp=0.953, mix=0.567, i=0.386, size=1.24, bw=1.05)


def _formant(x, f, bw, sr):
    r = np.exp(-np.pi * bw / sr)
    c = 2 * r * np.cos(TAU * f / sr)
    return lfilter([1 - c + r * r], [1, -c, r * r], x)


def voice(calls, r, P, tail=0.35):
    """A throat and a mouth. calls: [start, length, pitch, loudness], one for every 'hi'."""
    sr = SR * 2
    n = int((calls[-1][0] + calls[-1][1] + tail) * sr)
    t = np.arange(n) / sr
    f0, av, ah = np.full(n, float(calls[0][2])), np.zeros(n), np.zeros(n)
    for a, d, p, g in calls:
        i0, i1 = int(a * sr), min(n, int((a + d + 0.08) * sr))
        s = t[i0:i1] - a
        u = s / d
        on = P['h'] * d
        f0[i0:] = p
        f0[i0:i1] = p * (1 + P['rise'] * np.exp(-((u - 0.32) / 0.22) ** 2) - P['fall'] * np.clip(u - 0.35, 0, 1.2))
        av[i0:i1] += g * smooth(on * 0.7, on * 0.7 + P['att'], s) * np.exp(-np.clip(s - on, 0, 9) / (P['dec'] * d)) * (1 - smooth(d * 0.86, d * 1.02, s))
        ah[i0:i1] += g * smooth(0, 0.012, s) * (np.exp(-np.clip(s - on * 0.8, 0, 9) / (0.35 * d)) * 0.9 + 0.10) * (1 - smooth(d * 0.9, d + 0.07, s))
    jit = filt(r.standard_normal(n), None, 45, 1, sr)
    f0 = f0 * (1 + P['jit'] * jit / (np.std(jit) + 1e-9))
    k = int(0.003 * sr)
    f0 = np.convolve(np.pad(f0, (k, k), 'edge'), np.ones(2 * k + 1) / (2 * k + 1), 'valid')
    ph = np.cumsum(f0) / sr
    cyc = np.floor(ph).astype(int)
    fr, oq = ph - cyc, P['oq']
    x = np.where(fr < oq, 2 * fr / oq - 3 * (fr / oq) ** 2, 0) * (1 + P['shim'] * r.standard_normal(cyc[-1] + 2))[cyc] * (1 - P['sub'] * (cyc % 2))
    flow = np.where(fr < oq, (fr / oq) ** 2 * (1 - fr / oq) * 6.75, 0)
    wind = r.standard_normal(n)
    wind = wind - 0.6 * np.concatenate([[0], wind[:-1]])
    src = filt(x, None, P['tilt'], 1, sr) * av + P['asp'] * wind * (ah * 0.5 + av * flow * 0.5 * P['mix'])
    F = (MOUTH['e'] + (MOUTH['i'] - MOUTH['e']) * P['i']) * P['size']
    for f, b in zip(F, (90, 130, 190, 280, 420)):
        src = _formant(src, f, b * P['bw'], sr)
    return peak(filt(resample_poly(np.diff(src, prepend=0), 1, 2), 150, None))


def laugh(r, P, accents, quick=0, f0=None):
    """Long breaths at the given times, then a short run that falls away. One line per breath: start, length, pitch, loudness."""
    f0, out, k, t, n = f0 or P['f0'], [], 0, 0, max(1, len(accents) + quick - 1)
    for a in accents:
        out.append([a, P['long'] * r.uniform(0.95, 1.05), f0 * P['drop'] ** (k / n) * r.uniform(0.98, 1.02), (1 - P['fade'] * k / n) * r.uniform(0.9, 1.05)])
        k, t = k + 1, a
    t += P['gap']
    for _ in range(quick):
        out.append([t, P['step'] * P['duty'], f0 * P['drop'] ** (k / n) * r.uniform(0.98, 1.02), (1 - P['fade'] * k / n) * r.uniform(0.85, 1.05) * P['quick']])
        t += P['step'] * r.uniform(0.95, 1.07)
        k += 1
    return voice(out, r, P)


def inhale(d, r, f0=1500, f1=3000):
    n = int(d * SR)
    s = np.linspace(0, 1, n)
    x = r.standard_normal(n)
    return peak(filt((reso(x, f0, 500) * (1 - s) + reso(x, f1, 700) * s) * np.sin(np.pi * s ** 0.8) ** 1.4, 500, 9000))


# ---------- gunpowder ----------
def cannon(r, big=1.0, crack=1.0, dur=5.0):
    t = tt(dur)
    n = len(t)
    f = 31 + 88 * np.exp(-t / 0.050) + 26 * np.exp(-t / 0.26)
    body = np.sin(TAU * np.cumsum(f) / SR) * np.exp(-t / 0.42) + 0.6 * np.sin(TAU * 38 * t + 0.6) * np.exp(-t / 0.95)
    blast = filt(r.standard_normal(n), 40, 420) * np.exp(-t / 0.24) * 2.4 + filt(r.standard_normal(n), 300, 1800) * np.exp(-t / 0.075) * 1.6
    snap = filt(r.standard_normal(n), 1200, 9000) * np.exp(-t / 0.013) * 2.2 * crack
    roll = filt(r.standard_normal(n), 35, 190) * np.exp(-t / 1.35) * smooth(0.05, 0.5, t) * wander(n, r, 5, 0.35, 1) * 1.5 * big
    return np.tanh((body * 1.7 + blast + snap + roll) * 1.25) * smooth(0, 0.0012, t) * (1 - smooth(dur - 0.6, dur, t))


def fuse(d, r):
    n = int(d * SR)
    c = np.zeros(n)
    for _ in range(int(d * 85)):
        m = int(r.uniform(0.0008, 0.004) * SR)
        add(c, r.standard_normal(m) * np.exp(-np.linspace(0, 5, m)) * r.uniform(0.3, 1.6) ** 2, r.uniform(0, d))
    return np.tanh(filt(r.standard_normal(n), 2600, 12000) * wander(n, r, 28, 0.35, 1.0) * 0.55 + filt(c, 1500, 14000) * 0.8)


def ember(d, r):
    """A slow match: a breath of heat and now and then a tick."""
    n = int(d * SR)
    y = filt(r.standard_normal(n), 1800, 7000) * wander(n, r, 7, 0.1, 1) * 0.10
    for _ in range(int(d * 9)):
        m = int(r.uniform(0.0006, 0.002) * SR)
        add(y, r.standard_normal(m) * np.exp(-np.linspace(0, 5, m)) * r.uniform(0.1, 1) ** 2, r.uniform(0, d))
    return y


def firework(r):
    t = tt(2.4)
    n = len(t)
    b = filt(r.standard_normal(n), 60, 480) * np.exp(-t / 0.16) * 1.4 + np.sin(TAU * (48 * t + 3.2 * (1 - np.exp(-t / 0.05)))) * np.exp(-t / 0.2) * 0.8
    c = np.zeros(n)
    for _ in range(170):
        m = int(r.uniform(0.002, 0.009) * SR)
        add(c, filt(r.standard_normal(m + 60), 1200, 7000)[:m] * np.exp(-np.linspace(0, 6, m)) * r.uniform(0.2, 1), 0.18 + r.gamma(2.2, 0.24))
    return b + 0.30 * c


# ---------- water ----------
def bubble(f, rise=0.0, g=1.0):
    """A bubble rings like this (van den Doel 2005)."""
    rad = 3.0 / f
    d = 0.13 / rad + 0.0072 * rad ** -1.5
    t = np.arange(int(5.5 / d * SR)) / SR
    return g * np.sin(TAU * f * (t + rise * d * t * t / 2)) * np.exp(-d * t)


def drops(r, dur, n, f0=738, f1=3930, tilt=0.4, when=None):
    y = np.zeros(int((dur + 0.25) * SR))
    at = when(n) if when else r.uniform(0, dur, n)
    for a in at:
        q = f0 * (f1 / f0) ** r.uniform()
        add(y, bubble(q, 0.1 if r.uniform() < 0.3 else 0.0, r.uniform(0.15, 1) ** 2 * (f0 / q) ** tilt), a)
    return y


def river(r, n, rate=55):
    d = n / SR
    return filt(r.standard_normal(n), 268, 3090) * wander(n, r, 28, 0.729, 1) * wander(n, r, 0.7, 0.55, 1) * 0.172 + drops(r, d, int(d * rate))[:n] * 0.159 + filt(pink(n, r), 60, 400) * 0.02


def stroke(r, size=1.0):
    """A paddle slides in, pulls, comes out, drips. River water, shaped by the hand."""
    n = int(2.9 * SR)
    t = np.arange(n) / SR
    e = smooth(0, 0.03, t) * np.exp(-t / 0.16) + 0.62 * smooth(0.06, 0.35, t) * (1 - smooth(0.70, 1.05, t)) + 0.50 * smooth(1.00, 1.05, t) * np.exp(-np.clip(t - 1.02, 0, 9) / 0.2) * (t > 1.0)
    y = filt(r.standard_normal(n), 240, 3400) * wander(n, r, 46, 0.735, 1) * e * 0.30
    add(y, drops(r, 0.6, int(40 * size), 460, 3000, 0.5, lambda k: r.gamma(1.6, 0.12, k)) * 0.20, 0.01)
    add(y, drops(r, 0.8, int(36 * size), 520, 2600, 0.5) * 0.14, 0.18)
    add(y, drops(r, 1.3, 20, 900, 4600, 0.3, lambda k: r.gamma(1.8, 0.26, k)) * 0.16, 1.10)
    return y


def lapping(r, d):
    """Small waves against the planks. Stereo."""
    y = np.zeros((2, int(d * SR)))
    t0 = 0.1
    while t0 < d - 1.4:
        m = int(r.uniform(0.65, 1.3) * SR)
        g = r.uniform(0.3, 1)
        x = filt(r.standard_normal(m + 400), 262, 1920 * r.uniform(0.7, 1.3))[400:] * wander(m, r, 46, 0.735, 1) * np.sin(np.pi * np.linspace(0, 1, m) ** 0.82) ** 2.09 * g
        for _ in range(int(13 * r.uniform(0.5, 1.5))):
            add(x, bubble(706 * (2720 / 706) ** r.uniform(), 0.1, r.uniform(0.1, 1) ** 2 * 0.091 * g), r.uniform() ** 0.7 * m / SR)
        a = r.uniform(0.3, 1.27)
        add(y[0], x * np.cos(a), t0)
        add(y[1], x * np.sin(a), t0)
        t0 += 0.75 * r.uniform(0.5, 1.6)
    return y


def drip(r):
    y = np.zeros(int(0.5 * SR))
    m = int(0.004 * SR)
    add(y, filt(r.standard_normal(m + 200), 1500, 9000)[200:] * np.exp(-np.linspace(0, 5, m)) * 0.037, 0)
    f, t = 587 * r.uniform(0.85, 1.25), tt(0.3)
    add(y, np.sin(TAU * f * (t + 3.8 * t * t)) * np.exp(-t / 0.018) * smooth(0, 0.001, t), 0.018)
    if r.uniform() < 0.4:
        add(y, bubble(f * r.uniform(1.3, 3.0), 0.1, r.uniform(0.1, 0.4)), r.uniform(0.02, 0.07))
    return y


# ---------- wood, cloth, paper ----------
def creaking(d, r, low=1.0, f0=35.9, f1=81.7, jit=0.185, ran=0.744, back=0.99, m0=427, mr=1.55, ms=4.84, bw=0.060, mt=0.582, wob=0.09, wr=13.6, air=0.091, a=0.97, b=1.29, gd=0.31, gr=5.2):
    """Wood on wood sticks and slips. Every slip knocks on the plank, which rings a little."""
    n = int(d * SR)
    s = np.linspace(0, 1, n)
    f = low * f0 * (f1 / f0) ** (s if r.uniform() < 0.6 else 1 - s) * (1 + wob * wander(n, r, wr, -1, 1))
    slip = np.flatnonzero(np.diff(np.floor(np.cumsum(f) / SR)) > 0)
    x = np.zeros(n + 8)
    for i in slip:
        j = int(np.clip(i + r.normal(0, jit) * SR / f[i], 0, n - 1))
        g = r.uniform(1 - ran, 1)
        x[j] += g
        x[j + 1] -= g * back
    x = x[:n]
    k = r.uniform(0.93, 1.08) * low ** 0.3
    y = filt(x, 3000, None) * air
    for m in range(6):
        q = m0 * mr ** m * (1 + 0.07 * np.sin(m * 5 + ms))
        y += reso(x, min(q * k, 15000), q * bw) * mt ** m
    return peak(y * np.sin(np.pi * s ** a) ** b * wander(n, r, gr, 1 - gd, 1))


def squeak(r, d=0.24):
    """The ring of the lantern turns on its hook."""
    x = creaking(d, r, r.uniform(0.92, 1.1), 917, 733, 0.029, 0.523, 0.518, 1820, 1.3, 4.04, 0.0882, 1.04, 0.046, 25.8, 0.098, 0.637, 0.713, 0.47, 9.4)
    k = 3 * np.sqrt(np.mean(x ** 2))
    return np.tanh(x / k)


def knock(r, f=230, d=0.06, hard=1.0):
    """A hull, touched."""
    t = tt(0.6)
    y = sum(np.sin(TAU * f * q * t + q) * np.exp(-t / (d / q ** 0.5)) * g for q, g in ((1, 1), (1.62, 0.7), (2.41, 0.5), (3.3, 0.35), (4.7, 0.2)))
    return peak((y + filt(r.standard_normal(len(t)), 300, 4500) * np.exp(-t / 0.006) * 1.4 * hard) * smooth(0, 0.0006, t))


def paper(r, d=0.24, snap=1.0):
    """A sheet unfolds and snaps upright."""
    n = int(d * SR)
    s = np.linspace(0, 1, n)
    x = np.zeros(n + int(0.35 * SR))
    for _ in range(int(d * 420)):
        a = r.uniform() ** 0.6
        m = int(r.uniform(0.0008, 0.006) * SR)
        add(x, filt(r.standard_normal(m + 100), 1100, 9000)[100:] * np.exp(-np.linspace(0, 5, m)) * r.uniform(0.1, 1) ** 2 * (0.3 + a), a * d)
    x[:n] += filt(r.standard_normal(n), 500, 5000) * s ** 2 * wander(n, r, 60, 0.2, 1) * 0.35
    m = int(0.10 * SR)
    k = np.arange(m) / SR
    return add(x, (filt(r.standard_normal(m), 240, 5200) * np.exp(-k / 0.012) * 1.4 + np.sin(TAU * 190 * k) * np.exp(-k / 0.022) * 0.6) * snap, d)


def cloth(r, d=0.5):
    n = int(d * SR)
    s = np.linspace(0, 1, n)
    return peak(filt(r.standard_normal(n), 700, 5200) * np.sin(np.pi * s ** 0.7) ** 1.5 * wander(n, r, 45, 0.1, 1) ** 1.6)


def whoosh(d, r, lo=180, hi=1600, at=0.6):
    """Something large goes by."""
    n = int(d * SR)
    s = np.linspace(0, 1, n)
    x = r.standard_normal(n)
    e = np.where(s < at, (s / at) ** 2.2, np.clip((1 - s) / (1 - at), 0, 1) ** 1.6)
    return (filt(x, lo, lo * 4) * (1 - e) + filt(x, lo * 2, hi * 2) * e * 0.8) * e


# ---------- the forest ----------
def chorus(r, d, n=13, f=5390, spread=0.20):
    """Crickets, near and far. Stereo."""
    m = int(d * SR)
    out = np.zeros((2, m))
    for _ in range(n):
        far = r.uniform() ** 1.1
        q = f * (1 + r.uniform(-1, 1) * spread)
        rate = 45.6 * r.uniform(0.85, 1.15)
        k = int(r.integers(6, 9))
        gap = k / rate * 1.31 * r.uniform(0.8, 1.3)
        L = int(0.421 / rate * SR)
        s = np.arange(L) / SR
        e = np.sin(np.pi * np.arange(L) / L) ** 1.67
        y = np.zeros(m)
        t0 = r.uniform(0, gap)
        while t0 < d - 0.4:
            for j in range(k):
                h = q * (1 + r.normal(0, 0.0037))
                add(y, (np.sin(TAU * (h * s - 2250 * s * s)) + 0.289 * np.sin(TAU * 2 * h * s) + 0.087 * np.sin(TAU * 3 * h * s)) * e * r.uniform(0.8, 1), t0 + j / rate)
            t0 += max(k / rate, gap) * r.uniform(0.9, 1.12)
        a = r.uniform(0.08, np.pi / 2 - 0.08)
        g = 0.1 + 0.6 * (1 - far) ** 2
        out[0] += y * g * np.cos(a)
        out[1] += np.roll(y, int(r.integers(0, 30))) * g * np.sin(a)
    for c in range(2):
        out[c] += filt(r.standard_normal(m), 5350, 16000) * 0.0056 + filt(r.standard_normal(m), 300, 2500) * 0.036
    return out


def frog(r, d, f=(430, 1150), rate=31, every=1.9):
    y = np.zeros(int(d * SR))
    t0 = r.uniform(0.1, 1)
    while t0 < d - 1:
        ln = r.uniform(0.24, 0.42)
        n = int(ln * SR)
        s = np.arange(n) / SR
        x = np.zeros(n)
        x[(np.arange(0, ln - 0.01, 1 / rate) * SR).astype(int)] = 1
        z = reso(x, f[0] * r.uniform(0.97, 1.03), 70) + 0.5 * reso(x, f[1], 110)
        add(y, z * np.sin(np.pi * s / ln) ** 0.6, t0)
        t0 += every * r.uniform(0.6, 1.7) + (r.uniform(2, 6) if r.uniform() < 0.2 else 0)
    return peak(y)


def loop(x, n):
    """Repeat a piece of night with overlaps until it fills n samples."""
    m, k = x.shape[-1], int(0.5 * SR)
    w = np.ones(m)
    w[:k] = np.sin(np.linspace(0, np.pi / 2, k))
    w[-k:] = np.cos(np.linspace(0, np.pi / 2, k))
    y = np.zeros(x.shape[:-1] + (n + m,))
    i = 0
    while i < n:
        y[..., i:i + m] += x * w
        i += m - k
    return y[..., :n]


def flock(r, d=2.8, n=19):
    """Everything in the tree leaves at once. Stereo."""
    out = np.zeros((2, int(d * SR)))
    for _ in range(n):
        b0 = t0 = r.gamma(1.6, 0.14)
        rate, life = 8.2 * r.uniform(0.8, 1.25), r.uniform(0.6, 1.7)
        a0, a1 = r.uniform(0.3, 1.4), r.uniform(0.0, np.pi / 2)
        m = int(0.41 / rate * SR)
        e = np.sin(np.pi * np.linspace(0, 1, m) ** 0.95) ** 2.2
        while t0 < min(d - 0.12, b0 + life):
            u = (t0 - b0) / life
            x = filt(r.standard_normal(m + 400), 415, 1300)[400:] * e * np.exp(-u * 1.2) * r.uniform(0.6, 1)
            a = a0 + (a1 - a0) * u
            add(out[0], x * np.cos(a), t0)
            add(out[1], x * np.sin(a), t0)
            t0 += r.uniform(0.95, 1.05) / rate
    return out


def kedasih(r, n=7):
    """The plaintive cuckoo. Heard at night it is said to announce a death."""
    y = np.zeros(int(5.2 * SR))
    t0 = 0.0
    for i in range(n):
        d = 0.30 - 0.018 * i
        t = tt(d)
        f = (1180 + 95 * i) * (1 + 0.20 * smooth(0, 0.6, t / d) - 0.10 * smooth(0.6, 1, t / d)) * (1 + 0.004 * wander(len(t), r, 60, -1, 1))
        p = TAU * np.cumsum(f) / SR
        add(y, (np.sin(p) + 0.10 * np.sin(2 * p) + 0.02 * r.standard_normal(len(t))) * np.sin(np.pi * t / d) ** 0.6 * (0.6 + 0.4 * i / n), t0)
        t0 += d + 0.20 - 0.018 * i
    return y


def crowd(r, d, speech, voices=49, kids=0.25):
    """A crowd made of one voice: everybody says other words, at another pitch, in another place. Stereo."""
    e = np.sqrt(np.convolve(speech ** 2, np.ones(2400) / 2400, 'same'))
    speech = speech[e > db(-40)]
    bank = [np.interp(np.arange(0, len(speech) - 1, k), np.arange(len(speech)), speech) for k in (0.86, 0.93, 1.0, 1.1, 1.36, 1.5, 1.66, 1.84)]
    n = int(d * SR)
    rows = np.zeros((3, 2, n))
    for _ in range(voices):
        b = bank[int(r.integers(4, 8) if r.uniform() < kids else r.integers(0, 4))]
        z = min(2, int(r.uniform() ** 0.83 * 3))
        t0, a, g = r.uniform(-1, 0), r.uniform(0.1, np.pi / 2 - 0.1), r.uniform(0.4, 1)
        while t0 < d - 0.2:
            m = int(r.uniform(0.5, 2.2) * SR)
            i = int(r.integers(0, len(b) - m - 1))
            y = fade(b[i:i + m], 0.04, 0.06) * g
            add(rows[z, 0], y * np.cos(a), t0)
            add(rows[z, 1], y * np.sin(a), t0)
            t0 += m / SR + r.uniform(0, 0.29)
    return sum(np.stack([filt(rows[z, c], 390, (9000, 6200, 3300)[z]) for c in range(2)]) * (1, 0.65, 0.72)[z] for z in range(3))


# ---------- body ----------
def heart(r):
    y = np.zeros(int(0.8 * SR))
    for t0, g, f, d in ((0, 1, 58, 0.050), (0.30, 0.78, 66, 0.040)):
        t = tt(0.32)
        x = np.sin(TAU * (f * t + 2.2 * (1 - np.exp(-t / 0.012)))) * np.exp(-t / d) + filt(r.standard_normal(len(t)), 60, 170) * np.exp(-t / (d * 0.7)) * 0.8 + np.sin(TAU * f * 1.9 * t) * np.exp(-t / (d * 0.7)) * 0.45
        add(y, np.tanh(x * 1.6) * smooth(0, 0.014, t) * g, t0)
    return filt(y, 28, 380, 3)


# ---------- skins, bronze, gut ----------
def drum(f=59.4, r=None, d=0.39, skin=1.0, bend=1.0, roll=1.5):
    """A big skin on a hollow trunk, with enough middle to be heard on a telephone."""
    t = tt(1.9)
    p = TAU * np.cumsum(f * (1 + bend * np.exp(-t / 0.023))) / SR
    y = sum(q ** -roll * np.sin(p * q + q * 2) * np.exp(-t / (d * q ** -1.09)) for q in (1, 1.594, 2.136, 2.296, 2.653, 2.918, 3.5, 4.06, 5.1))
    y += filt(r.standard_normal(len(t)), 152, 940) * np.exp(-t / 0.045) * skin + filt(r.standard_normal(len(t)), 900, 5000) * np.exp(-t / 0.008) * skin * 0.6
    return np.tanh(y * 0.7) * smooth(0, 0.0006, t)


def gong(f=189, r=None, d=4.06, dur=9.0, strike=2.1):
    t = tt(dur)
    y = np.zeros(len(t))
    for i in range(18):
        q = 1 + i * 0.481 + 0.02 * i * i + (r.normal(0, 0.05) if i else 0)
        y += (1 / q) ** 0.678 * np.sin(TAU * f * q * t + r.uniform(0, 6)) * np.exp(-t / (d * (1 / q) ** 0.984)) * (1 - 0.451 * np.exp(-t / (0.01 + 0.07 * min(q, 9)))) * (1 + 0.235 * np.sin(TAU * r.uniform(0.5, 3) * t))
    y += strike * filt(r.standard_normal(len(t)), 309, 2472) * np.exp(-t / 0.03)
    y += 0.9 * np.sin(TAU * f / 2.01 * t) * np.exp(-t / (d * 1.2))
    return np.tanh(y * 0.5) * smooth(0, 0.002, t) * (1 - smooth(dur - 1.5, dur, t))


def pluck(f, r, d=3.0, bright=0.5):
    """A gut string plucked twice at once: the double courses of a gambus."""
    n = int(d * SR)
    out = np.zeros(n)
    for det, delay, g in ((1.0, 0, 1), (1.0035, 0.007, 0.8)):
        p = SR / (f * det) - 0.5
        m = int(p)
        fr = p - m
        e = filt(r.uniform(-1, 1, m + 400), None, 1500 + 6500 * bright, 1)[400:400 + m]
        e -= e.mean()
        x = np.zeros(n)
        x[:m] = e - 0.85 * np.roll(e, int(m * 0.18))
        c = 10 ** (-3 / (f * det * (2.2 if f < 200 else 1.6)))
        h = 0.5 * (1 - bright * 0.4)
        a = np.zeros(m + 3)
        a[0] = 1
        a[m:m + 3] = -c * np.convolve([1 - fr, fr], [1 - h, h])
        add(out, lfilter([1], a, x) * g, delay)
    body = out + 0.8 * reso(out, 190, 60) + 0.5 * reso(out, 410, 90)
    return peak(fade(filt(body, 70, None), 0.001, 0.4))


def swell(d, r, f=(36.7, 55.2, 73.6, 110.3, 146.9), up=0.8):
    """Low strings that lean in."""
    t = tt(d)
    y = np.zeros(len(t))
    for q in f:
        for det in (-0.35, 0.0, 0.41):
            p = TAU * (q + det) * t + r.uniform(0, 6)
            y += (np.sin(p) + 0.34 * np.sin(2 * p) + 0.20 * np.sin(3 * p) + 0.12 * np.sin(5 * p)) * min(1, q / 75) / (1 + q / 90)
    return peak(y * smooth(0, d * up, t) * (1 - smooth(d * up + (d - d * up) * 0.2, d, t)))


def cluster(d, r, base=622, n=9, up=0.85):
    """Many thin voices a little apart, for the back of the neck. Stereo."""
    t = tt(d)
    y = np.zeros((2, len(t)))
    for i in range(n):
        f = base * 2 ** ((i - n / 2) * 0.42 / 12) * (1 + 0.004 * np.sin(TAU * r.uniform(0.07, 0.2) * t + r.uniform(0, 6)))
        p = TAU * np.cumsum(f) / SR
        v = (np.sin(p) + 0.35 * np.sin(2 * p) + 0.18 * np.sin(3 * p)) * (0.7 + 0.3 * np.sin(TAU * r.uniform(4.6, 6.8) * t))
        a = r.uniform(0.15, 1.42)
        y += np.stack([np.cos(a) * v, np.sin(a) * v])
    return peak(y * smooth(0, d * up, t) * (1 - smooth(d * up + 0.02, d, t)))

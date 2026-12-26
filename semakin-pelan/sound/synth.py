"""Every sound of the film except the narrator, made from noise, sines and filters. Mono float arrays at 48 kHz."""
import numpy as np
from scipy.signal import butter, sosfilt, lfilter, oaconvolve

SR = 48000
TAU = 2 * np.pi
db = lambda x: 10 ** (x / 20)
tt = lambda d: np.arange(int(round(d * SR))) / SR


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def filt(x, lo=None, hi=None, order=2):
    if lo and hi:
        sos = butter(order, [lo, hi], 'bandpass', fs=SR, output='sos')
    elif lo:
        sos = butter(order, lo, 'highpass', fs=SR, output='sos')
    else:
        sos = butter(order, hi, 'lowpass', fs=SR, output='sos')
    return sosfilt(sos, x)


def reso(x, f, bw):
    """Two-pole resonator with a gain of one at its peak."""
    r = np.exp(-np.pi * bw / SR)
    c = 2 * r * np.cos(TAU * f / SR)
    g = (1 - r) * np.sqrt(1 - 2 * r * np.cos(2 * TAU * f / SR) + r * r)
    return lfilter([g], [1, -c, r * r], x)


def pink(n, r):
    b = [0.049922035, -0.095993537, 0.050612699, -0.004408786]
    a = [1, -2.494956002, 2.017265875, -0.522189400]
    return lfilter(b, a, r.standard_normal(n)) * 4


def wander(n, r, rate, lo=0.0, hi=1.0):
    """A value that drifts slowly between lo and hi, about `rate` turns a second."""
    k = max(4, int(n / SR * rate) + 4)
    p = r.uniform(0, 1, k)
    x = np.linspace(0, k - 1.001, n)
    i = x.astype(int)
    f = x - i
    f = f * f * (3 - 2 * f)
    return lo + (hi - lo) * (p[i] * (1 - f) + p[i + 1] * f)


def peak(x, level):
    m = np.max(np.abs(x))
    return x * (db(level) / m) if m > 0 else x


def rms(x, level):
    m = np.sqrt(np.mean(x ** 2))
    return x * (db(level) / m) if m > 0 else x


def fade(x, a=0.005, b=0.01):
    x = x.copy()
    na, nb = min(len(x), int(a * SR)), min(len(x), int(b * SR))
    if na:
        x[:na] *= np.linspace(0, 1, na)
    if nb:
        x[-nb:] *= np.linspace(1, 0, nb)
    return x


def add(dst, x, t):
    i = int(round(t * SR))
    if i < 0:
        x, i = x[-i:], 0
    n = min(len(x), len(dst) - i)
    if n > 0:
        dst[i:i + n] += x[:n]
    return dst


# ---------- spaces ----------
def space(r, dur, rt_low, rt_high, pre=0.0, echoes=(), diffuse=1.0, start=0.0, top=9000):
    """A stereo impulse response. rt: seconds until the tail has dropped by 60 dB, for lows and for highs."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros((2, n))
    edges = [60, 250, 700, 1800, 4200, top]
    for c in range(2):
        for i in range(5):
            rt = rt_low + (rt_high - rt_low) * i / 4
            out[c] += filt(r.standard_normal(n), edges[i], edges[i + 1]) * 10 ** (-3 * t / rt) * [1.1, 1, 0.9, 0.7, 0.45][i]
        out[c] *= smooth(start, start + 0.05, t) * diffuse
    out /= np.sqrt(np.sum(out ** 2) / 2) + 1e-9
    out *= diffuse
    for time, gain, pan, cut in echoes:
        m = int(0.09 * SR)
        e = filt(r.standard_normal(m) * np.exp(-np.arange(m) / SR / 0.018), 90, cut)
        e *= gain / np.sqrt(np.sum(e ** 2))
        for c, g in enumerate((np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4))):
            add(out[c], e * g * 1.4, time)
    p = int(pre * SR)
    return np.pad(out, ((0, 0), (p, 0)))


def through(x, ir):
    """x: mono or stereo, returned in stereo with the tail cut to the length of x."""
    x = np.atleast_2d(x)
    if len(x) == 1:
        x = np.vstack([x, x])
    return np.stack([oaconvolve(x[c], ir[c])[:x.shape[1]] for c in range(2)])


# ---------- her ----------
VOWEL_I = [(390, 70, 1.0), (2750, 130, 0.62), (3450, 190, 0.50), (4450, 260, 0.26), (5600, 420, 0.10)]
VOWEL_IH = [(520, 90, 1.0), (2250, 150, 0.45), (3100, 200, 0.36), (4200, 300, 0.18), (5400, 420, 0.07)]


def shape_at(f, formants):
    """How strongly a mouth passes a frequency."""
    s = np.zeros_like(f, dtype=float)
    for c, bw, g in formants:
        s += g / np.sqrt(1 + ((f - c) / (bw * 0.9 + 0.012 * c)) ** 2)
    return s


def breath(n, r, formants, low=900):
    x = r.standard_normal(n)
    y = sum(reso(x, c, bw * 2.4) * g * (0.35 if c < 1000 else 1.0) for c, bw, g in formants)
    return filt(y, low, None)


def laugh(notes, r, whisper=0.0, rough=0.10, vibr=0.0, air=0.35, formants=VOWEL_I, tail=0.25):
    """notes: [time, length, pitch in Hz, loudness, glide]. One 'hi' for every note.
    whisper 0: a full voice, 1: breath alone."""
    dur = max(a + b for a, b, *_ in notes) + tail
    n = int(dur * SR)
    t = np.arange(n) / SR
    voice, wind, f0 = np.zeros(n), np.zeros(n), np.full(n, float(notes[0][2]))
    for a, d, p, g, gl in notes:
        i0, i1 = int(a * SR), min(n, int((a + d + 0.05) * SR))
        s = (t[i0:i1] - a) / d
        f0[i0:] = p
        f0[i0:i1] = p * (1 + gl * (0.10 * np.exp(-s * 9) - 0.16 * np.clip(s, 0, 1.2) ** 1.5) - 0.10 * np.exp(-s * 22))
        h = min(0.055, d * 0.42)                       # the h before the vowel
        voice[i0:i1] += g * smooth(h * 0.55, h * 0.55 + 0.022, t[i0:i1] - a) * (1 - smooth(d * 0.62, d, t[i0:i1] - a)) * (1 - 0.25 * np.clip(s, 0, 1))
        wind[i0:i1] += g * (smooth(0, 0.016, t[i0:i1] - a) * (1 - 0.72 * smooth(h * 0.7, h * 1.5, t[i0:i1] - a)) * (1 - smooth(d * 0.70, d + 0.045, t[i0:i1] - a)))
    k = int(0.004 * SR)
    f0 = np.convolve(np.pad(f0, (k, k), 'edge'), np.ones(2 * k + 1) / (2 * k + 1), 'valid')
    jit = filt(r.standard_normal(n), None, 38, 1)
    f0 = f0 * (1 + 0.010 * jit / (np.std(jit) + 1e-9)) * (1 + vibr * np.sin(TAU * 6.1 * t))
    ph = TAU * np.cumsum(f0) / SR
    y = np.zeros(n)
    sh = 1 + 0.12 * filt(r.standard_normal(n), None, 60, 1) / 0.05 * 0.35
    for q in range(1, 25):
        f = q * f0
        if f.min() > 15000:
            break
        amp = q ** -1.05 * shape_at(f, formants) * (f < 16000)
        y += amp * np.sin(ph * q + 0.4 * q * q)
    if rough:                                           # a second voice an octave down, barely there
        for q in (0.5, 1.5, 2.5, 3.5):
            y += rough * q ** -0.7 * shape_at(q * f0, formants) * np.sin(ph * q + q)
    y *= voice * sh
    w = breath(n, r, formants) * wind
    y /= np.max(np.abs(y)) + 1e-9
    w /= np.max(np.abs(w)) + 1e-9
    return (1 - whisper) * y + (air + (1 - air) * whisper) * w


def cackle(start, n, r, p0=930, p1=560, rate0=6.9, rate1=5.2, g0=1.0, g1=0.35, glide=1.0):
    """A run of n short breaths, falling and slowing."""
    out, t = [], start
    for i in range(n):
        u = i / max(1, n - 1)
        rate = rate0 + (rate1 - rate0) * u
        d = 1 / rate
        p = p0 * (p1 / p0) ** (u ** 1.15) * (1 + 0.035 * r.uniform(-1, 1)) * (1.04 if i % 2 else 1.0)
        out.append([t, d * 0.80, p, (g0 + (g1 - g0) * u) * r.uniform(0.88, 1.05), glide])
        t += d * r.uniform(0.95, 1.05)
    return out, t


def inhale(d, r, f0=1500, f1=3000):
    n = int(d * SR)
    s = np.linspace(0, 1, n)
    x = r.standard_normal(n)
    a, b = reso(x, f0, 500), reso(x, f1, 700)
    return filt((a * (1 - s) + b * s) * np.sin(np.pi * s ** 0.8) ** 1.4, 500, 9000)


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
    x = filt(r.standard_normal(n), 2600, 12000) * wander(n, r, 28, 0.35, 1.0)
    c = np.zeros(n)
    for _ in range(int(d * 85)):
        m = int(r.uniform(0.0008, 0.004) * SR)
        add(c, r.standard_normal(m) * np.exp(-np.linspace(0, 5, m)) * r.uniform(0.3, 2.2) ** 2, r.uniform(0, d))
    return x * 0.55 + filt(c, 1500, 14000)


def firework(r):
    t = tt(2.4)
    n = len(t)
    b = filt(r.standard_normal(n), 60, 380) * np.exp(-t / 0.16) + np.sin(TAU * (48 * t + 3.2 * (1 - np.exp(-t / 0.05)))) * np.exp(-t / 0.2) * 0.8
    c = np.zeros(n)
    for _ in range(170):
        m = int(r.uniform(0.002, 0.009) * SR)
        add(c, filt(r.standard_normal(m + 60), 1200, 7000)[:m] * np.exp(-np.linspace(0, 6, m)) * r.uniform(0.2, 1), 0.18 + r.gamma(2.2, 0.24))
    return b + 0.30 * c[:n]


# ---------- water and wood ----------
def bubble(f, d, r, up=0.5):
    t = tt(d * 5)
    return np.sin(TAU * (f * t + f * up * t * t / (2 * d * 5) * 0.6)) * np.exp(-t / d) * smooth(0, 0.0015, t)


def drip(r):
    y = np.zeros(int(0.35 * SR))
    add(y, bubble(r.uniform(850, 2100), r.uniform(0.012, 0.030), r, r.uniform(0.3, 1.2)), 0.004)
    m = int(0.01 * SR)
    add(y, filt(r.standard_normal(m + 200), 2500, 9000)[:m] * np.exp(-np.linspace(0, 6, m)) * 0.35, 0)
    return y


def stroke(r, creak=0.4, size=1.0):
    """A paddle goes in, pulls, comes out, drips."""
    y = np.zeros(int(2.7 * SR))
    n = int(0.22 * SR)
    add(y, filt(r.standard_normal(n), 500, 5200) * np.exp(-np.arange(n) / SR / 0.045) * 0.5 * size, 0.0)
    for _ in range(5):
        add(y, bubble(r.uniform(190, 620), r.uniform(0.022, 0.050), r, 1.2) * r.uniform(0.3, 0.8) * size, r.uniform(0.0, 0.12))
    d = 0.95
    n = int(d * SR)
    s = np.linspace(0, 1, n)
    add(y, filt(r.standard_normal(n), 180, 1300) * np.sin(np.pi * s ** 0.8) ** 1.5 * wander(n, r, 11, 0.4, 1) * 0.42 * size, 0.10)
    for _ in range(16):
        add(y, bubble(r.uniform(260, 980), r.uniform(0.010, 0.032), r, 0.9) * r.uniform(0.05, 0.28) * size, r.uniform(0.15, 1.05))
    n = int(0.4 * SR)
    add(y, filt(r.standard_normal(n), 900, 6500) * np.exp(-np.arange(n) / SR / 0.09) * 0.16 * size, 1.08)
    for _ in range(9):
        add(y, drip(r) * r.uniform(0.05, 0.26) * size, 1.15 + r.gamma(1.6, 0.26))
    if creak:
        add(y, creaking(r.uniform(0.35, 0.6), r) * creak * 0.55, r.uniform(0.1, 0.35))
    return y


def creaking(d, r, lo=55, hi=130, f=(310, 640, 1180, 2100)):
    """Wood on wood: small slips that excite the board."""
    n = int(d * SR)
    s = np.linspace(0, 1, n)
    rate = lo + (hi - lo) * (0.5 + 0.5 * np.sin(np.pi * (s * r.uniform(0.7, 1.4) + r.uniform(-0.2, 0.2)))) + 18 * filt(r.standard_normal(n), None, 12, 1) / 0.02 * 0.1
    ph = np.cumsum(np.clip(rate, 20, 400)) / SR
    x = np.zeros(n)
    x[1:][np.floor(ph[1:]) > np.floor(ph[:-1])] = 1
    x *= r.uniform(0.6, 1.4, n)
    k = r.uniform(0.9, 1.12)
    y = sum(reso(x, q * k, 45 + q * 0.05) * g for q, g in zip(f, (1, 0.8, 0.5, 0.22)))
    return peak(y * np.sin(np.pi * s) ** 0.8, 0)


def knock(r, f=420, d=0.05, hard=1.0):
    t = tt(0.4)
    y = sum(np.sin(TAU * f * q * t + q) * np.exp(-t / (d / q ** 0.6)) * g for q, g in ((1, 1), (1.62, 0.6), (2.71, 0.35), (4.1, 0.18)))
    m = int(0.004 * SR)
    y[:m] += r.standard_normal(m) * np.linspace(1, 0, m) * 0.6 * hard
    return y * smooth(0, 0.0006, t)


def drum(f=62, r=None, d=0.38, skin=0.5, bend=0.7):
    """A big skin on a hollow trunk."""
    t = tt(1.8)
    p = TAU * np.cumsum(f * (1 + bend * np.exp(-t / 0.028))) / SR
    y = np.sin(p) * np.exp(-t / d) + 0.42 * np.sin(p * 1.59 + 1) * np.exp(-t / (d * 0.42)) + 0.22 * np.sin(p * 2.30) * np.exp(-t / (d * 0.28))
    return np.tanh((y + filt(r.standard_normal(len(t)), 250, 3200) * np.exp(-t / 0.014) * skin) * 1.3)


def gong(f=78, r=None, d=6.5, dur=9.0, strike=0.3):
    t = tt(dur)
    y = np.zeros(len(t))
    for q, g, k in ((1, 1, 1), (1.006, 0.7, 1), (1.49, 0.32, 0.62), (2.02, 0.42, 0.55), (2.47, 0.20, 0.42), (2.98, 0.17, 0.36), (3.63, 0.12, 0.28), (4.51, 0.08, 0.22), (5.4, 0.05, 0.18)):
        y += g * np.sin(TAU * f * q * t + r.uniform(0, 6)) * np.exp(-t / (d * k * 0.5)) * (1 - 0.6 * np.exp(-t / (0.05 + 0.05 * q)))
    return (y + strike * filt(r.standard_normal(len(t)), 80, 700) * np.exp(-t / 0.035)) * smooth(0, 0.004, t) * (1 - smooth(dur - 1.5, dur, t))


def pluck(f, r, d=2.6, bright=0.45):
    """A gut string, plucked twice at once: the double courses of a gambus."""
    n = int(d * SR)
    out = np.zeros(n)
    for det, delay, g in ((1.0, 0, 1), (1.0035, 0.007, 0.8)):
        p = SR / (f * det) - 0.5
        m = int(p)
        fr = p - m
        e = filt(r.uniform(-1, 1, m + 400), None, 1500 + 6500 * bright, 1)[400:400 + m]
        e -= e.mean()
        k = int(m * 0.18)
        e = e - 0.85 * np.roll(e, k)
        x = np.zeros(n)
        x[:m] = e
        # string loop: y[n] = x[n] + c (a y[n-m] + b y[n-m-1])
        c = 10 ** (-3 / (f * det * (1.9 if f < 200 else 1.35)))
        a = np.zeros(m + 3)
        a[0] = 1
        h = 0.5 * (1 - bright * 0.4)
        w = np.convolve([1 - fr, fr], [1 - h, h])
        a[m:m + 3] = -c * w
        add(out, lfilter([1], a, x) * g, delay)
    body = out + 0.8 * reso(out, 190, 60) + 0.5 * reso(out, 410, 90)
    return fade(filt(body, 70, None), 0.001, 0.3)


# ---------- the night ----------
def loop(x, n):
    """Repeat x with overlaps until it fills n samples."""
    m, k = len(x), int(0.4 * SR)
    w = np.ones(m)
    w[:k] = np.sin(np.linspace(0, np.pi / 2, k))
    w[-k:] = np.cos(np.linspace(0, np.pi / 2, k))
    y, i = np.zeros(n + m), 0
    while i < n:
        y[i:i + m] += x * w
        i += m - k
    return y[:n]


def cricket(r, d, f=4300, pulses=4, every=0.5):
    y = np.zeros(int(d * SR))
    t0 = 0.1
    while t0 < d - 0.3:
        for i in range(pulses):
            m = int(0.015 * SR)
            s = np.arange(m) / SR
            add(y, np.sin(TAU * f * (1 + r.uniform(-0.004, 0.004)) * s) * np.sin(np.pi * np.arange(m) / m) ** 0.8 * (0.6 + 0.4 * i / pulses), t0 + i * 0.0215)
        t0 += every * r.uniform(0.86, 1.2) + (r.uniform(0.6, 2.0) if r.uniform() < 0.10 else 0)
    return y


def trill(r, d, f=3050, rate=38):
    n = int(d * SR)
    t = np.arange(n) / SR
    a = np.clip(np.sin(TAU * rate * t + 0.3 * np.sin(t)), 0, 1) ** 0.7
    return np.sin(TAU * f * t + 3 * np.sin(TAU * 0.13 * t)) * a * wander(n, r, 0.25, 0.25, 1.0)


def katydid(r, d, lo=6800, hi=9400):
    n = int(d * SR)
    t = np.arange(n) / SR
    return filt(r.standard_normal(n), lo, hi) * np.clip(np.sin(TAU * 23 * t), 0, 1) * smooth(0.45, 0.6, wander(n, r, 0.55))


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
    return y


def nightjar(r, d):
    """Like somebody knocking on a hollow log."""
    y = np.zeros(int(d * SR))
    t0 = 0.4
    while t0 < d - 8:
        for i in range(r.integers(5, 12)):
            t = tt(0.16)
            add(y, (np.sin(TAU * (760 * t - 420 * t * t)) + 0.35 * np.sin(TAU * 1510 * t)) * np.exp(-t / 0.026) * smooth(0, 0.004, t), t0)
            t0 += 0.61
        t0 += r.uniform(3.5, 7)
    return y


def river(r, n):
    x = filt(pink(n, r), 70, 650) * wander(n, r, 0.35, 0.5, 1.0) + 0.35 * filt(r.standard_normal(n), 400, 2600) * wander(n, r, 1.6, 0.05, 0.6) ** 2 * 0.5
    return x


def lapping(r, d, every=1.1):
    y = np.zeros(int(d * SR))
    t0 = 0.2
    while t0 < d - 1:
        m = int(r.uniform(0.14, 0.32) * SR)
        s = np.linspace(0, 1, m)
        add(y, filt(r.standard_normal(m), 220, 1500) * np.sin(np.pi * s ** 0.6) ** 2 * r.uniform(0.2, 0.8), t0)
        for _ in range(r.integers(1, 5)):
            add(y, bubble(r.uniform(280, 900), r.uniform(0.014, 0.034), r, 0.9) * r.uniform(0.08, 0.4), t0 + r.uniform(0.02, 0.35))
        t0 += every * r.uniform(0.4, 1.9)
    return y


def wings(r, d=1.8):
    """One bird that leaves in a hurry."""
    y = np.zeros(int(d * SR))
    rate, t0 = r.uniform(9, 15), 0.0
    while t0 < d - 0.1:
        m = int(0.055 * SR)
        s = np.linspace(0, 1, m)
        add(y, filt(r.standard_normal(m), 180, 2400) * np.sin(np.pi * s ** 0.6) ** 1.6, t0)
        t0 += r.uniform(0.92, 1.08) / rate
    return y * np.exp(-np.linspace(0, 2.6, len(y)))


def chirp(r, f0, f1, d):
    t = tt(d)
    f = f0 + (f1 - f0) * (t / d)
    return np.sin(TAU * np.cumsum(f) / SR) * np.sin(np.pi * t / d) ** 0.8


def murmur(r, d, voices=26):
    """A crowd that talks about nothing."""
    n = int(d * SR)
    V = [(730, 1090, 2440), (530, 1840, 2480), (300, 870, 2240), (270, 2290, 3010), (570, 840, 2410), (500, 1500, 2500)]
    out = np.zeros((2, n))
    for _ in range(voices):
        f = r.choice([r.uniform(95, 150), r.uniform(180, 260)])
        f0 = f * (1 + 0.16 * (wander(n, r, 1.6) - 0.5) + 0.05 * (wander(n, r, 5) - 0.5))
        ph = np.cumsum(f0) / SR
        saw = 2 * (ph % 1) - 1
        syl = np.clip(wander(n, r, r.uniform(4.0, 6.0)) * 1.6 - 0.35, 0, 1) * smooth(0.38, 0.52, wander(n, r, 0.45))
        y = np.zeros(n)
        for v in r.permutation(6)[:3]:
            w = np.clip(wander(n, r, 3.2) * 2 - 0.6, 0, 1)
            y += (reso(saw, V[v][0], 90) + 0.5 * reso(saw, V[v][1], 120) + 0.22 * reso(saw, V[v][2], 170)) * w
        y = y * syl + filt(r.standard_normal(n), 2500, 7000) * 0.004 * syl
        p, g = r.uniform(0, np.pi / 2), r.uniform(0.3, 1.0)
        out += np.stack([np.cos(p) * y, np.sin(p) * y]) * g
    return out


def paper(r, d=0.24):
    n = int(d * SR)
    s = np.linspace(0, 1, n)
    x = filt(r.standard_normal(n), 600, 7500) * (s ** 2.2) * wander(n, r, 90, 0.3, 1)
    y = np.zeros(n + int(0.3 * SR))
    add(y, x * 0.5, 0)
    add(y, knock(r, r.uniform(240, 360), 0.035, 1.6) * 0.8, d)
    return y


def heart(r, soft=1.0):
    y = np.zeros(int(0.7 * SR))
    for t0, g, f in ((0, 1, 52), (0.24, 0.62, 60)):
        t = tt(0.3)
        add(y, np.sin(TAU * (f * t + 1.1 * (1 - np.exp(-t / 0.02)))) * np.exp(-t / 0.065) * smooth(0, 0.008, t) * g, t0)
    return filt(y, None, 190)


def swell(d, r, f=(36.7, 55.2, 73.6, 110.3), up=0.8):
    """Low strings that lean in."""
    t = tt(d)
    y = np.zeros(len(t))
    for q in f:
        for det in (-0.35, 0.0, 0.41):
            y += np.sin(TAU * (q + det) * t + r.uniform(0, 6)) / (1 + q / 60)
            y += 0.16 * np.sin(TAU * (q + det) * 2 * t + r.uniform(0, 6)) / (1 + q / 60)
    return y * smooth(0, d * up, t) * (1 - smooth(d * up + (d - d * up) * 0.2, d, t))


def cluster(d, r, base=622, n=9):
    """Many thin voices a little apart, for the back of the neck."""
    t = tt(d)
    y = np.zeros((2, len(t)))
    for i in range(n):
        f = base * 2 ** ((i - n / 2) * 0.42 / 12) * (1 + 0.004 * np.sin(TAU * r.uniform(0.07, 0.2) * t + r.uniform(0, 6)))
        ph = TAU * np.cumsum(f) / SR
        v = (np.sin(ph) + 0.35 * np.sin(2 * ph) + 0.18 * np.sin(3 * ph)) * (0.7 + 0.3 * np.sin(TAU * r.uniform(4.6, 6.8) * t))
        p = r.uniform(0.15, 1.42)
        y += np.stack([np.cos(p) * v, np.sin(p) * v])
    return y / n

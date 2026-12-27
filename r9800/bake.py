"""Atlas UV, rasterisasi, ambient occlusion, dan pengecatan prosedural — semuanya NumPy."""
from concurrent.futures import ThreadPoolExecutor

import numpy as np

from .mesh import MATS, MID, unit
from . import scan

THREADS = 4
# kerapatan tekstur relatif per material
DENS = dict(white=.95, steel=.95, tooth=.95, ugrey=.85, cyl=.9, chrome=.8, black=.75, redtape=.75, cast=.6, dark=.62, louvre=.62, grate=.6,
            inside=.18, padsteel=1.0, pin=.7, glass=.2, seat=.5, tan=.3, rubber=.5, lamp=.7, green=.4, zinc=.7, trim=.75, leather=.85, plastic=.85, soil=.75, brass=.8, weld=.55, speckle=.6, tread=.6, fabric=.8, alu=.9, net=.5)


# ------------------------------------------------------------------ pengemasan chart
def pack(m, size, ppm, pad=3, natlas=2):
    """Letakkan semua chart ke atlas. Mengembalikan uv piksel (n,3,2), nomor atlas per segitiga, ppm nyata."""
    cu, ci = np.unique(m.C, return_inverse=True)
    nc = len(cu)
    dm = np.array([DENS.get(n, .6) for n in MATS])
    sc = np.zeros(nc)
    np.maximum.at(sc, ci, m.D * dm[m.M])
    UV = m.UV.copy()
    # putar chart besar ke kotak pembatas minimum
    order = np.argsort(ci, kind="stable")
    st = np.searchsorted(ci[order], np.arange(nc + 1))
    rotA = np.zeros(nc)
    for c in range(nc):
        t = order[st[c]:st[c + 1]]
        q = UV[t].reshape(-1, 2)
        e = np.ptp(q, 0)
        best, ba = e[0] * e[1], 0.0
        if best * sc[c] ** 2 > .02:
            for a in np.radians(np.arange(3, 90, 3)):
                cs, sn = np.cos(a), np.sin(a)
                x, y = q[:, 0] * cs - q[:, 1] * sn, q[:, 0] * sn + q[:, 1] * cs
                ar = np.ptp(x) * np.ptp(y)
                if ar < best * .97:
                    best, ba = ar, a
        cs, sn = np.cos(ba), np.sin(ba)
        x, y = q[:, 0] * cs - q[:, 1] * sn, q[:, 0] * sn + q[:, 1] * cs
        if np.ptp(y) > np.ptp(x):
            x, y = -y, x
            ba += np.pi / 2
        rotA[c] = ba
        UV[t] = np.stack([x - x.min(), y - y.min()], 1).reshape(-1, 3, 2)
    ext = np.zeros((nc, 2))
    np.maximum.at(ext, ci, UV.max(1))

    def layout(p):
        """pengemasan garis langit dalam baris; None bila tidak muat"""
        wh = np.ceil(np.minimum(ext * (sc * p)[:, None], size - 2 * pad - 2)).astype(int) + 1 + 2 * pad
        o = np.lexsort((-wh[:, 0], -wh[:, 1]))
        pos = np.zeros((nc, 3), int)
        shelves = []        # [atlas, y, tinggi, x]
        ay = [0] * natlas
        open_ = []
        for c in o:
            w, h = wh[c]
            hit = None
            for s in open_:
                if s[3] + w <= size and h <= s[2]:
                    hit = s
                    break
            if hit is None:
                k = next((i for i in range(natlas) if ay[i] + h <= size), None)
                if k is None:
                    return None
                hit = [k, ay[k], h, 0]
                ay[k] += h
                open_.append(hit)
            pos[c] = (hit[0], hit[3], hit[1])
            hit[3] += w
            open_ = [s for s in open_ if size - s[3] > 2 * pad + 3]
        return pos
    lo, hi = ppm * .05, ppm * 1.8
    best = None
    for _ in range(13):
        p = (lo + hi) / 2
        L = layout(p)
        if L is None:
            hi = p
        else:
            lo, best = p, (p, L)
    p, pos = best
    used = (np.ceil(ext * (sc * p)[:, None]) + 1 + 2 * pad).prod(1).sum() / (natlas * size * size)
    pack.info = f'isi {used:.0%}'
    lim = (size - 2 * pad - 2) / np.maximum(ext.max(1), 1e-9)
    s = np.minimum(sc * p, lim)
    px = UV * s[ci][:, None, None] + pos[ci][:, None, 1:] + pad + .5
    return px, pos[ci, 0], s[ci], p


# ------------------------------------------------------------------ rasterisasi
def raster(px, H, W):
    """Peta segitiga per texel + barisentrik (b1, b2)."""
    tid = np.full(H * W, -1, np.int32)
    B1, B2 = np.zeros(H * W, np.float32), np.zeros(H * W, np.float32)
    lo = np.floor(px.min(1) - .5).astype(int)
    hi = np.ceil(px.max(1) + .5).astype(int)
    lo = np.maximum(lo, 0)
    hi = np.minimum(hi, [W - 1, H - 1])
    wh = hi - lo + 1
    cl = np.ceil(np.log2(np.maximum(wh, 1))).astype(int)
    key = cl[:, 0] * 32 + cl[:, 1]
    a, b, c = px[:, 0], px[:, 1], px[:, 2]
    det = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])
    good = np.abs(det) > 1e-7
    for k in np.unique(key[good]):
        idx = np.nonzero((key == k) & good)[0]
        kw, kh = 1 << (k // 32), 1 << (k % 32)
        step = max(1, 6_000_000 // (kw * kh))
        for i in range(0, len(idx), step):
            t = idx[i:i + step]
            kw2, kh2 = int(wh[t, 0].max()), int(wh[t, 1].max())
            X = lo[t, 0][:, None, None] + np.arange(kw2)[None, None, :]
            Y = lo[t, 1][:, None, None] + np.arange(kh2)[None, :, None]
            fx, fy = X + .5 - a[t, 0][:, None, None], Y + .5 - a[t, 1][:, None, None]
            d = 1 / det[t][:, None, None]
            u = (fx * (c[t, 1] - a[t, 1])[:, None, None] - fy * (c[t, 0] - a[t, 0])[:, None, None]) * d
            v = (fy * (b[t, 0] - a[t, 0])[:, None, None] - fx * (b[t, 1] - a[t, 1])[:, None, None]) * d
            ins = (u >= -1e-4) & (v >= -1e-4) & (u + v <= 1 + 1e-4) & (X < W) & (Y < H)
            n, yy, xx = np.nonzero(ins)
            p = (lo[t, 1][n] + yy) * W + lo[t, 0][n] + xx
            tid[p] = t[n]
            B1[p] = u[ins]
            B2[p] = v[ins]
    return tid, B1, B2


# ------------------------------------------------------------------ noise
_rng = np.random.default_rng(9800)
_T = _rng.random((64, 64, 64), dtype=np.float32).ravel()


def noise(P, f, seed=0):
    """Noise nilai trilinear 0..1; f skalar atau (fx, fy, fz) siklus per meter."""
    q = P * np.asarray(f, np.float32) + np.float32(seed * 7.31 + 100)
    i = np.floor(q).astype(np.int32)
    t = q - i
    t = t * t * (3 - 2 * t)
    x0, y0, z0 = (i[:, 0] & 63) << 12, (i[:, 1] & 63) << 6, i[:, 2] & 63
    x1, y1, z1 = ((i[:, 0] + 1) & 63) << 12, ((i[:, 1] + 1) & 63) << 6, (i[:, 2] + 1) & 63
    tx, ty, tz = t[:, 0], t[:, 1], t[:, 2]
    g = lambda a, b: _T[a | b | z0] * (1 - tz) + _T[a | b | z1] * tz
    return ((g(x0, y0) * (1 - ty) + g(x0, y1) * ty) * (1 - tx) + (g(x1, y0) * (1 - ty) + g(x1, y1) * ty) * tx).astype(np.float32)


def fbm(P, f, o=4, seed=0, g=.5):
    r, a, s = 0, 1.0, 0.0
    f = np.asarray(f, np.float32)
    for k in range(o):
        r = r + a * noise(P, f * 2.03 ** k, seed + k)
        s += a
        a *= g
    return r / s


def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# ------------------------------------------------------------------ ambient occlusion
def occluder_points(tris, spacing=.0165):
    e = np.cross(tris[:, 1] - tris[:, 0], tris[:, 2] - tris[:, 0])
    A = np.linalg.norm(e, axis=1) / 2
    n = np.maximum(1, np.ceil(A / spacing ** 2)).astype(int)
    t = np.repeat(np.arange(len(tris)), n)
    r = _rng.random((len(t), 2)).astype(np.float32)
    f = r.sum(1) > 1
    r[f] = 1 - r[f]
    T = tris.astype(np.float32)
    return (T[t, 0] + (T[t, 1] - T[t, 0]) * r[:, :1] + (T[t, 2] - T[t, 0]) * r[:, 1:]).astype(np.float32)


def sphere_dirs(n):
    i = np.arange(n) + .5
    z = 1 - 2 * i / n
    a = np.pi * (1 + 5 ** .5) * i
    r = np.sqrt(1 - z * z)
    return np.c_[r * np.cos(a), r * np.sin(a), z]


class Depth:
    """Peta kedalaman penghalang dari banyak arah; dibuat sekali, dibagi ke semua proses lewat memori bersama."""

    def __init__(self, occ, ndir=128, res=1700, procs=1, bias=.045, near=(1.0, 14.0, .45)):
        """bias = toleransi (m); near = (jarak mulai bocor, rentang, batas) untuk penghalang jauh."""
        import mmap
        self.bias, self.near = bias, near
        self.c = (occ.min(0) + occ.max(0)) / 2
        O = (occ - self.c).astype(np.float32)
        R = np.sqrt((O ** 2).sum(1).max()) * 1.002
        self.res, self.k, self.dirs = res, res / (2 * R), sphere_dirs(ndir)
        self.Z = np.frombuffer(mmap.mmap(-1, ndir * res * res * 4), np.float32).reshape(ndir, res * res)
        self.O = O
        if procs > 1:
            import multiprocessing as mp
            global _D
            _D = self
            with mp.get_context("fork").Pool(procs) as p:
                p.map(_fill, range(ndir), chunksize=4)
        else:
            for i in range(ndir):
                self.fill(i)
        del self.O

    def frame(self, i):
        d = self.dirs[i]
        a = unit(np.cross(d, [0, 0, 1.] if abs(d[2]) < .9 else [1., 0, 0]))
        return np.stack([a * self.k, np.cross(d, a) * self.k, d], 1).astype(np.float32)

    def fill(self, i):
        q = self.O @ self.frame(i)
        ix = (q[:, 1] + self.res / 2).astype(np.int32) * self.res + (q[:, 0] + self.res / 2).astype(np.int32)
        self.Z[i] = -1e9
        np.maximum.at(self.Z[i], ix, q[:, 2])


_D = None


def _fill(i):
    _D.fill(i)


def ambient(D, P, N, bias=None, floor=True, strict=False):
    """Fraksi langit terlihat berbobot kosinus. D: Depth."""
    res = D.res
    bias = D.bias if bias is None else bias
    n0, n1, cap = D.near
    acc, wsum = np.zeros(len(P)), np.zeros(len(P))
    Q = (P + N * D.bias * .27 - D.c).astype(np.float32)

    def one(i):
        d = D.dirs[i]
        cs = N @ d.astype(np.float32)
        f = np.nonzero(cs > .02)[0]
        q = Q[f] @ D.frame(i)
        ix = np.clip((q[:, 1] + res / 2).astype(np.int32), 0, res - 1) * res + np.clip((q[:, 0] + res / 2).astype(np.int32), 0, res - 1)
        dz = D.Z[i][ix] - q[:, 2]
        # penghalang dekat menutup penuh, yang jauh sebagian (cahaya pantul)
        vis = (dz < bias).astype(np.float32) if strict else np.where(dz < bias, 1.0, np.clip((dz - n0) / n1, 0, cap)).astype(np.float32)
        w = cs[f]
        if floor and d[2] < 0:
            w = w * .55
        return f, w * vis, w
    with ThreadPoolExecutor(THREADS) as ex:
        for f, v, w in ex.map(one, range(len(D.dirs))):
            acc[f] += v
            wsum[f] += w
    return (acc / np.maximum(wsum, 1e-6)).astype(np.float32)


# ------------------------------------------------------------------ pengecatan
RGB = lambda *a: np.array(a, np.float32) / 255
DUST = RGB(171, 156, 134)
SOIL = RGB(122, 103, 82)
GRIME = RGB(72, 63, 54)
RUST = RGB(118, 70, 42)
BASE = dict(white=((221, 219, 211), .40, 0), louvre=((209, 208, 201), .45, 0), dark=((58, 62, 66), .52, 0), ugrey=((72, 77, 82), .50, 0), cyl=((68, 73, 79), .34, 0),
            chrome=((206, 208, 211), .13, 1), rubber=((27, 27, 28), .68, 0), steel=((76, 74, 71), .50, .55), tooth=((168, 166, 158), .55, .15),
            cast=((58, 59, 60), .58, .25), orange=((226, 128, 22), .45, 0), red=((176, 22, 20), .34, 0), blue=((34, 48, 122), .42, 0), amber=((255, 134, 10), .25, 0),
            lamp=((248, 248, 240), .16, 0), yellow=((226, 184, 34), .55, 0), black=((24, 24, 25), .46, 0), inside=((26, 26, 27), .85, 0), grate=((70, 73, 76), .60, .3),
            glass=((60, 90, 86), .05, 0), pin=((116, 117, 117), .42, .6), redtape=((168, 24, 32), .42, 0), padsteel=((98, 93, 87), .56, .32), mirror=((196, 202, 208), .06, 1),
            seat=((34, 34, 36), .85, 0), green=((18, 140, 66), .45, 0), tan=((150, 144, 132), .85, 0), zinc=((158, 157, 151), .40, .7), trim=((188, 193, 189), .62, 0), leather=((40, 41, 44), .56, 0), plastic=((46, 49, 52), .60, 0),
            soil=((128, 109, 88), .96, 0), brass=((176, 132, 62), .34, .85), weld=((104, 99, 93), .52, .45),
            speckle=((208, 207, 201), .50, 0), tread=((96, 99, 102), .42, .75), fabric=((52, 53, 56), .92, 0), alu=((150, 154, 157), .42, .35), net=((22, 22, 23), .8, 0))
# kelas bahan untuk detail pindaian di penampil (urutan scan.LAYERS)
_K = dict(paint='white louvre dark ugrey cyl orange red blue yellow black redtape green tan alu', steel='steel tooth padsteel cast pin zinc weld brass grate', dirt='soil', rubber='rubber', leather='leather',
          plastic='plastic trim inside', fabric='seat fabric net', tread='tread', speckle='speckle')
KELAS = np.full(len(MATS), 15, np.int8)                      # 15 = mulus, tanpa detail (krom, kaca, lampu)
for _k, _v in _K.items():
    for _n in _v.split():
        KELAS[MID[_n]] = scan.LAYERS.index(_k)


def mix(a, b, t):
    return a + (b - a) * t[:, None]


def lmix(a, b, t):
    """campur dalam ruang linear: penampil memisahkan lagi lapisan karat dengan rumus yang sama"""
    return scan.srgb(mix(scan.lin(a), np.broadcast_to(scan.lin(b), a.shape), t)).astype(np.float32)


CHIP = RGB(104, 100, 96)          # baja telanjang di gompalan
RUSTC = RGB(96, 56, 36)
CLEAN = ("trim", "leather", "plastic", "seat", "speckle", "tread", "fabric", "alu", "net")


def horiz(P, N):
    """Koordinat mendatar sepanjang dinding (meter) untuk lelehan."""
    t = np.stack([-N[:, 1], N[:, 0]], 1)
    n = np.linalg.norm(t, axis=1, keepdims=True)
    t = np.where(n > 1e-3, t / np.maximum(n, 1e-3), np.float32([1, 0]))
    k = np.rint(np.arctan2(t[:, 1], t[:, 0]) / (np.pi / 8)) * (np.pi / 8)            # arah dibulatkan agar dinding datar tak bergeser
    return (P[:, 0] * np.cos(k) + P[:, 1] * np.sin(k)).astype(np.float32)


def shade(mat, P, N, ao, W, dz, ed, kind, tx=.008):
    """Warna sRGB, kasar, logam, tinggi (m), topeng (gompal/karat, tanah, bagian karat) untuk satu material di titik P.

    dz = jarak ke tepi atas chart, ed = jarak ke tepi chart, tx = ukuran texel (m), kind = 0 atas, 1 undercarriage, 2 attachment, 3 pad, 4 dalam kabin.
    Pola keausan diambil dari pindaian foto (scan.py), bukan noise.
    """
    n = len(P)
    base, r0, m0 = BASE[mat]
    col = np.tile(RGB(*base), (n, 1))
    rough, metal, h = np.full(n, r0, np.float32), np.full(n, m0, np.float32), np.zeros(n, np.float32)
    mk = np.zeros((n, 3), np.float32)
    up, vert = np.clip(N[:, 2], 0, 1), 1 - np.abs(N[:, 2])
    occl = 1 - ao
    F = lambda name, tile, seed=0: scan.tri(name, P, N, tile, tx, seed)
    B = lambda c: np.broadcast_to(c, col.shape)
    done = lambda: (np.clip(col, 0, 1), np.clip(rough, .05, 1), np.clip(metal, 0, 1), h, np.clip(mk, 0, 1))
    if mat in ("lamp", "mirror", "amber"):
        d = .22 * F("wash.a", .5)
        col, rough = mix(col, B(DUST), d), rough + .4 * d
        return done()
    if mat == "inside":
        col = col * (.6 + .6 * ao[:, None])
        return done()

    painted = mat in ("white", "louvre", "dark", "ugrey", "cyl", "orange", "red", "blue", "yellow", "black", "redtape", "tooth", "green", "tan", "grate")
    if mat in CLEAN or (kind == 4 and painted):                                           # dalam kabin: dipakai tiap hari, debu halus, sidik jari, sudut aus
        fg, ws, st = F("finger.a", .55, 3), F("wash.a", .8, 5), F("steel", 1.3, 7)
        nook = sstep(.35, .92, occl)
        d = .05 + .16 * ws + up ** 3 * (.10 + .20 * st) + nook * (.22 + .25 * st)
        if mat == "tread":                                     # lantai: tanah terinjak
            path = sstep(.35, .8, F("dirt.h", 1.1, 2))
            d = .16 + .34 * path + .35 * nook
            mk[:, 1] = np.clip(d * 1.1, 0, .85)
        elif mat in ("speckle", "alu"):
            low = sstep(8.7, 7.9, P[:, 2])
            d = d * .75 + low * (.10 + .30 * sstep(.4, .9, st))
            chip = sstep(.90, .97, F("rustpatch.warm", .5, 9) * .55 + .45 * np.clip(W * 1.2, 0, 1)) * .8
            mk[:, 0], mk[:, 2] = chip, .25
        elif mat in ("leather", "seat", "fabric") or painted:
            d = d * .7
        d = np.clip(d, 0, .72)
        col = col * (.95 + .10 * st)[:, None]
        col = mix(col, B(DUST * .84), d * (.62 if mat in ("speckle", "alu", "trim", "tread") else .42))
        rub = np.clip(W * .9, 0, 1) * sstep(.35, .8, st)
        if mat in ("plastic", "trim", "black"):
            col = mix(col, B(RGB(126, 124, 120)), rub * .35)
        if mat == "leather":
            wear = sstep(.35, .85, F("steel", 2.1, 11))
            rough = rough - .16 * wear * (1 - d)
        rough = rough + .30 * d - .12 * fg * (mat in ("plastic", "alu", "trim"))
        if mk[:, 0].any():
            col = lmix(col, mix(np.tile(CHIP, (n, 1)), B(RUSTC), mk[:, 2]), mk[:, 0])
            metal = metal + mk[:, 0] * .4
        return done()

    st, big = F("steel", 2.6), F("steel", 9.0, 4)
    dirt = F("dirt.h", 1.5, 1)
    ws = F("wash.a", 1.6, 2)
    sp = F("specks.a", .9, 3)
    low = np.clip(1 - P[:, 2] / 9.5, 0, 1)
    tone = DUST * (.86 + .28 * F("dirt", 1.0, 5))[:, None] * (1 + .10 * (big - .5))[:, None]           # debu dengan butir tanah asli
    mud = SOIL * (.70 + .62 * F("dirt", .9, 6))[:, None]
    if mat == "soil":
        col = mix(mud, tone, sstep(.35, .85, dirt) * .7)
        mk[:, 1] = 1
        h += (dirt - .5) * .02
        return done()
    if mat == "weld":
        rp = .5 + .5 * np.sin((P[:, 0] + P[:, 1] + P[:, 2]) * 2 * np.pi / .013 + st * 3)
        col = col * (.75 + .4 * rp)[:, None]
        rs = sstep(.45, .85, F("rustpatch.warm", .7, 1)) * .75
        col = lmix(col, RUSTC, rs)
        mk[:, 0], mk[:, 2] = rs, 1
        mk[:, 1] = np.clip(.16 + .5 * sstep(.3, .9, occl) + .2 * dirt, 0, .75) * (1 if kind else .6)
        col = mix(col, mud if kind else tone, mk[:, 1])
        rough, metal, h = rough + .3 * mk[:, 1], metal * .6, h + rp * .0012
        return done()

    if painted:
        light = mat in ("white", "louvre", "tooth", "yellow", "orange")
        col = col * (.955 + .06 * st + .05 * (big - .5))[:, None]
        # lelehan air hujan nyata turun dari tepi atas panel
        u = horiz(P, N)
        v = lambda L: np.clip(dz / L, 0, .985)
        lk = scan.at(scan.pyr("leak.a")[1], u / 2.3 + .13, v(2.6))
        lk2 = scan.at(scan.pyr("leak2.a")[0], u / 1.15 + .41, v(1.2))
        dr = np.clip(scan.at(scan.pyr("drip.h")[0], u / 1.3 + .27, dz / 2.1) - .58, 0, 1) * 2.4 * np.exp(-dz / 4)
        indoor = 1 - .93 * ((kind == 0) & (P[:, 0] > -.20) & (P[:, 0] < 2.34) & (P[:, 1] > 2.45) & (P[:, 1] < 4.425) & (P[:, 2] > 7.84) & (P[:, 2] < 9.875))      # sisi dalam cangkang kabin tetap bersih
        zone = sstep(.30, .75, scan.at(scan.pyr("steel")[4], u / 7.0, dz * 0 + .37))                     # tak semua bagian sama kotornya
        streak = vert * (lk * (.22 + .50 * zone) + lk2 * .28 + dr * .26 * zone) * indoor
        film = (.07 + (.11 + .30 * low) * (.70 + .50 * ws) * (.72 + .42 * st + .30 * (big - .5)) + .20 * sp * (.35 + .65 * low)) * indoor
        flat_ = up ** 3 * (.36 + .36 * dirt) * indoor
        cav = sstep(.24, .80, occl) * (.34 + .18 * st + .16 * dirt) * indoor
        spl = sstep(.60, .90, F("trail.h", 1.6, 8)) * sstep(5.4, 3.3, P[:, 2]) * (.30 + .5 * dirt) * indoor
        if mat == "louvre":
            cav, film, streak = cav * .45, film * .85, streak * .55
        if kind == 1:
            film = film + .10 + .30 * sstep(3.2, .4, P[:, 2]) * (.4 + dirt)
            flat_ = up ** 2 * (.58 + .36 * dirt)
            streak, spl = streak * .6, sstep(.50, .92, F("trail.h", 2.2, 9)) * .62
        if mat in ("dark", "cyl", "black", "grate"):
            film, flat_, streak = film * .85, flat_ * .85, streak * .32
        col = mix(col, tone, np.clip(film * (.62 if light else .42 if mat == "black" else .70), 0, .8))
        rs = sstep(.55, .95, scan.at(scan.pyr("rustpatch.warm")[3], u / 3.1, dz / 9.0)) if mat == "white" else 0 * u
        col = mix(col, mix(np.tile(GRIME, (n, 1)), B(RUST * 1.12), rs * .75), np.clip(streak * (.90 if light else .5), 0, .82))
        col = mix(col, mud, np.clip(spl, 0, .85))
        col = mix(col, tone * .95, np.clip(flat_, 0, .88))
        col = mix(col, mud * .86 if kind == 1 else B(GRIME), np.clip(cav * .74, 0, .85))
        dt = np.clip(film + flat_ + cav + spl, 0, 1) * (.55 if mat == "black" else 1)
        rough = rough + (.88 - rough) * np.clip(dt + streak * .5, 0, 1) * .9
        # cat gompal: rusuk tajam dulu, lalu bintik; bentuknya dari pindaian cat terkelupas
        edge = np.clip(W * 1.0 + sstep(.030, .004, ed) * .55, 0, 1)
        den = ((.004 if kind == 0 else .010) + edge * (.26 if kind else .13) + .016 * sstep(.6, .95, big) * (kind != 0)) * indoor
        if mat in ("tan", "red", "blue", "redtape", "black", "green"):
            den = den * .30
        f = F("rustpatch.warm", .85, 11) * .72 + F("chips.h", .6, 12) * .28
        q = .885 - den * .95                                   # campuran dua peringkat: ekor atas lebih tipis
        chip = np.clip(sstep(q - .03, q + .03, f) + .85 * F("chips.chip", 2.7, 13) * sstep(.70, .97, big) * (.7 if kind else .3) * indoor * (mat in ("white", "ugrey", "dark", "cyl", "yellow", "orange")), 0, 1)
        halo = sstep(q - .20, q, f) * (1 - chip) * .20 * light * indoor
        col = mix(col, B(RUST * 1.15), halo)
        rf = np.clip(sstep(.25, .75, F("rust", .5, 14)) + .25, 0, 1)
        col = lmix(col, mix(np.tile(CHIP, (n, 1)), B(RUSTC), rf), chip)
        mk[:, 0], mk[:, 1], mk[:, 2] = chip, np.clip(dt * .9 + streak * .15, 0, .95), rf
        metal = metal + chip * (1 - rf) * .55
        rough = rough + (.62 - rough) * chip
        h -= chip * .00045
        h += (st - .5) * .00045 + dt * (dirt - .5) * .0016     # kerak debu
        if mat in ("white", "ugrey") and kind != 0:
            h += (F("dirt.h", 3.4, 15) - .5) * .0014
        if mat == "tooth" and kind == 2:                       # gigi: cat tersisa di sela, baja terpoles di muka yang menggali
            g1 = scan.at(scan.pyr("scratch.a")[1], P[:, 1] / .5, (P[:, 0] + P[:, 2]) / .9)
            g1 = np.clip(g1 * 1.6, 0, 1)
            tipz = sstep(4.95, 5.75, P[:, 2] - .3 * (1 - (P[:, 1] / 2.3) ** 2) * .8)
            pol = np.clip(tipz * 1.1 + .55 * edge + .5 * sstep(.45, .85, st) * sstep(.3, .8, ao) - .35 * sstep(.35, .9, occl), 0, 1)
            bright = mix(np.tile(RGB(118, 115, 110), (n, 1)), B(RGB(172, 169, 163)), np.clip(.35 * st + .8 * g1, 0, 1))
            rs2 = sstep(.62, .92, F("rustpatch.warm", 1.1, 16)) * (1 - pol) * .8
            col = mix(col * .74, bright, pol)
            col = lmix(col, RUSTC, rs2)
            soil = np.clip(sstep(.25, .8, occl) * (.35 + .5 * dirt), 0, .85)
            col = mix(col, mud, soil)
            metal = np.clip(metal * (1 - pol) + pol * .85, 0, 1) * (1 - soil)
            rough = rough * (1 - pol) + pol * (.46 - .22 * g1) + soil * .4
            mk[:, 0], mk[:, 1], mk[:, 2] = rs2, soil, 1
            h -= g1 * pol * .0007
        if mat == "grate":                                     # pelat lubang antislip
            q2 = np.abs(((P[:, 0] * 16) % 1) - .5) + np.abs(((P[:, 1] * 16) % 1) - .5)
            hole = sstep(.36, .30, q2) * (N[:, 2] > .6)
            col = col * (1 - .78 * hole[:, None])
            mk[:, 1] *= 1 - hole
            h -= hole * .004
        return done()

    if mat in ("steel", "padsteel", "cast"):
        side = np.abs(N[:, 1]) > .6                            # pelat samping: gores melengkung mengikuti ayunan bucket
        rr, th = np.hypot(P[:, 0] - 10.0, P[:, 2] - 1.4), np.arctan2(P[:, 2] - 1.4, P[:, 0] - 10.0) * 3
        if mat == "steel":
            su, sv = np.where(side, th, P[:, 0] + P[:, 2]), np.where(side, rr, P[:, 1])
        else:
            su, sv = P[:, 1], P[:, 0] + P[:, 2]
        scr = np.clip(scan.at(scan.pyr("scratch.a")[1], su / 1.9, sv / 1.0) * 1.3 + scan.at(scan.pyr("scratch.a")[0], su / .8 + .3, sv / .43) * .8, 0, 1)
        m1, m2 = F("steel", 1.05, 21), F("steel", 3.7, 22)
        clump = F("dirt.h", 2.1, 23)
        expo = sstep(.35, .85, ao)
        wear = np.clip(W * .75 + sstep(.05, .005, ed) * .35, 0, 1) * (.45 + .8 * m1)
        if mat == "steel" and kind == 2:
            belly = sstep(3.4, 1.4, P[:, 2]) * .22 + .25 * sstep(.45, .85, m2)
            pol = np.clip(expo * (.12 + belly + scr * .75) * (.45 + m1) + wear, 0, 1)
        elif mat == "padsteel":
            face = sstep(.09, .155, P[:, 2]) * (N[:, 2] > .3)
            pol = np.clip(face * (.18 + .70 * m1 * m2 + .4 * scr) + wear * .6, 0, 1)
        else:
            pol = np.clip(wear * .7 + scr * .15 * expo, 0, 1)
        bright = RGB(158, 155, 149) if mat != "cast" else RGB(122, 121, 118)
        col = mix(col * (.70 + .55 * m1)[:, None], B(bright), pol * .66)
        rough = rough + (.32 - rough) * pol * .8
        metal = np.clip(metal + pol * (.42 if mat != "padsteel" else .30), 0, 1)
        rust = sstep(.62, .93, F("rustpatch.warm", 1.4, 24)) * (1 - pol * .9) * (.72 if mat != "cast" else .55)
        col = lmix(col, RUSTC, rust)
        soil = sstep(.20, .75, occl) * (.30 + .70 * clump) + sstep(.55, .92, clump) * .42 + up ** 2 * .22 * (kind != 3)
        if mat == "padsteel":
            soil = soil * .85 + sstep(.10, .02, P[:, 2]) * .40 + sstep(.45, .85, clump) * (1 - pol * .7) * .30
        soil = np.clip(soil, 0, .92)
        col = mix(col, mix(mud, tone, sstep(.25, .8, m2)), soil)
        mk[:, 0], mk[:, 1], mk[:, 2] = rust * (1 - soil * .8), soil, 1
        rough = rough + (.94 - rough) * np.clip(soil * 1.1 + rust * .7, 0, 1)
        metal = metal * (1 - soil) * (1 - rust * .8)
        h += (m1 - .5) * (.0022 if mat != "cast" else .0014) + (clump - .5) * .005 * (mat == "padsteel") - scr * .0006 + soil * (dirt - .3) * .004
        return done()

    # krom, pin, karet, seng, kuningan, kaca
    d = np.clip(.05 + .30 * sstep(.45, .95, st) + .55 * sstep(.35, .9, occl) + up ** 3 * .28, 0, .82)
    if mat == "chrome":
        d = sp * .10
        rough = rough + .05 * ws
    if mat == "rubber":
        d = np.clip(.14 + .30 * ws + up * .40 + .32 * sstep(.35, .9, occl), 0, .75) * (.45 if kind == 4 else 1)
    if mat in ("pin", "zinc"):
        ru = sstep(.60, .92, F("rustpatch.warm", .7, 31)) * (.75 if mat == "pin" else .45) * (.2 if kind == 4 else 1)
        col = lmix(col, RUSTC, ru)
        mk[:, 0], mk[:, 2] = ru, 1
        rough, metal = rough + ru * .3, metal * (1 - ru)
    if kind == 4:
        d = d * .5
    col = mix(col, tone * .92, d)
    mk[:, 1] = d
    rough = rough + (.9 - rough) * d
    metal = metal * (1 - d)
    return done()


# ------------------------------------------------------------------ satu atlas
def dilate(img, mask, it=5):
    """Isi texel kosong dari tetangga terisi agar mip tidak bocor."""
    img, mask = img.copy(), mask.copy()
    for _ in range(it):
        for ax, sh in ((0, 1), (0, -1), (1, 1), (1, -1)):
            m2 = np.roll(mask, sh, ax)
            f = m2 & ~mask
            img[f] = np.roll(img, sh, ax)[f]
            mask |= f
    return img, mask


def bake_atlas(m, sel, px, ppm, size, D, kind, log=print):
    """Panggang basecolor, normal, dan ORM untuk segitiga `sel`."""
    T = np.nonzero(sel)[0]
    tid, b1, b2 = raster(px[T], size, size)
    cov = np.nonzero(tid >= 0)[0]
    t = T[tid[cov]]
    u, v = b1[cov], b2[cov]
    log(f"  texel terisi {len(cov) / size / size:.1%}")

    def lerp(A, w):
        out = np.empty((len(t),) + A.shape[2:], w)            # bertahap: indeks float64 utuh memakan gigabyte
        for i in range(0, len(t), 1_000_000):
            q, a, b = t[i:i + 1_000_000], u[i:i + 1_000_000], v[i:i + 1_000_000]
            s = (slice(None),) + (None,) * (A.ndim - 2)
            out[i:i + 1_000_000] = A[q, 0] * (1 - a - b)[s] + A[q, 1] * a[s] + A[q, 2] * b[s]
        return out
    P = lerp(m.P, np.float32)
    N = unit(lerp(m.N, np.float32)).astype(np.float32)
    W = lerp(m.W, np.float32)
    # AO pada satu dari empat texel, lalu sebarkan dan haluskan di dalam chart
    yy, xx = (k.astype(np.int32) for k in np.divmod(cov, size))
    q = ((yy & 1) == 0) & ((xx & 1) == 0)
    ao_s = ambient(D, P[q], N[q])
    S2 = size // 2
    A = np.zeros((S2, S2), np.float32)
    Wt = np.zeros((S2, S2), np.float32)
    A[yy[q] // 2, xx[q] // 2] = ao_s
    Wt[yy[q] // 2, xx[q] // 2] = 1
    num, den = np.zeros_like(A), np.zeros_like(A)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            w = (2 - abs(dy)) * (2 - abs(dx))
            num += w * np.roll(A * Wt, (dy, dx), (0, 1))
            den += w * np.roll(Wt, (dy, dx), (0, 1))
    A = np.where(den > 0, num / np.maximum(den, 1e-6), 1)
    # interpolasi bilinear ke resolusi penuh
    fy, fx = yy * np.float32(.5), xx * np.float32(.5)
    y0, x0 = fy.astype(np.int32), fx.astype(np.int32)
    y1, x1 = np.minimum(y0 + 1, S2 - 1), np.minimum(x0 + 1, S2 - 1)
    ty, tx = (fy - y0).astype(np.float32), (fx - x0).astype(np.float32)
    dn = np.where(den > 0, 1, 1e-4).astype(np.float32)
    ws = [((1 - ty) * (1 - tx), y0, x0), ((1 - ty) * tx, y0, x1), (ty * (1 - tx), y1, x0), (ty * tx, y1, x1)]
    ao = sum(w * dn[a, b] * A[a, b] for w, a, b in ws) / np.maximum(sum(w * dn[a, b] for w, a, b in ws), 1e-6)
    ao = ao.astype(np.float32)
    # jarak ke tepi chart (dalam piksel, maks 10)
    chart_id = np.full(size * size, -1, np.int64)
    chart_id[cov] = m.C[t]
    ci = chart_id.reshape(size, size)
    core = ci >= 0
    for ax, sh in ((0, 1), (0, -1), (1, 1), (1, -1)):
        core &= np.roll(ci, sh, ax) == ci
    dist = core.astype(np.uint8)
    cur = core
    for k in range(9):
        c2 = cur.copy()
        for ax, sh in ((0, 1), (0, -1), (1, 1), (1, -1)):
            c2 &= np.roll(cur, sh, ax)
        cur = c2
        dist += cur
    ed = dist.reshape(-1)[cov].astype(np.float32) / ppm[t].astype(np.float32)
    # jarak ke tepi atas chart
    cu, inv = np.unique(m.C[T], return_inverse=True)
    top = np.full(len(cu), -1e9)
    np.maximum.at(top, inv, m.P[T][:, :, 2].max(1))
    zt = np.zeros(len(m.C), np.float32)
    zt[T] = top[inv]
    dz = np.maximum(zt[t] - P[:, 2], 0).astype(np.float32)

    col = np.zeros((len(cov), 3), np.float32)
    rough, metal, h = (np.zeros(len(cov), np.float32) for _ in range(3))
    mask3 = np.zeros((len(cov), 3), np.float32)
    M, K = m.M[t], kind[t]
    tx = float(1 / np.median(ppm[t]))
    jobs = []
    for a in np.unique(M):
        for k in np.unique(K[M == a]):
            f = np.nonzero((M == a) & (K == k))[0]
            for i in range(0, len(f), 400_000):
                jobs.append((MATS[a], int(k), f[i:i + 400_000]))

    def run(j):
        name, k, f = j
        return f, shade(name, P[f], N[f], ao[f], W[f], dz[f], ed[f], k, tx)
    with ThreadPoolExecutor(THREADS) as ex:
        for f, (c, r, mt, hh, mm) in ex.map(run, jobs):
            col[f], rough[f], metal[f], h[f], mask3[f] = c, r, mt, hh, mm
    # sedikit AO dipanggang ke albedo supaya sela tetap gelap di penampil tanpa IBL
    col *= (.80 + .20 * ao)[:, None]

    # peta normal dari medan tinggi
    Hm = np.zeros(size * size, np.float32)
    Hm[cov] = h
    Hm = Hm.reshape(size, size)
    ok = core
    dx = (np.roll(Hm, -1, 1) - np.roll(Hm, 1, 1)) / 2
    dy = (np.roll(Hm, -1, 0) - np.roll(Hm, 1, 0)) / 2
    s = np.zeros(size * size, np.float32)
    s[cov] = ppm[t]
    s = s.reshape(size, size) * ok
    nx, ny = -dx * s, dy * s
    nn = np.stack([nx, ny, np.ones_like(nx)], -1)
    nn /= np.linalg.norm(nn, axis=-1, keepdims=True)
    mask = (ci >= 0)

    def full(a, c):
        o = np.zeros((size * size, c), np.float32)
        o[cov] = a.reshape(len(cov), c)
        return o.reshape(size, size, c)
    base = full(col, 3)
    orm = full(np.stack([.16 + .84 * ao, rough, metal], 1), 3)       # lantai AO: cahaya pantul di sela tak pernah nol
    base, _ = dilate(base, mask)
    orm, _ = dilate(orm, mask)
    msk, _ = dilate(full(mask3, 3), mask)
    base[~_] = base[mask].mean(0)
    orm[~_] = (1, .6, 0)
    u8 = lambda a: np.clip(np.rint(a * 255), 0, 255).astype(np.uint8)
    return u8(base), u8(nn * .5 + .5), u8(orm), half(u8(msk))


def half(img):
    a = img.astype(np.float32)
    return np.rint((a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4).astype(np.uint8)


def sample_points(m, spacing, least=4):
    """Titik acak + normal + indeks segitiga."""
    A = np.linalg.norm(np.cross(m.P[:, 1] - m.P[:, 0], m.P[:, 2] - m.P[:, 0]), axis=1) / 2
    n = np.maximum(least, np.ceil(A / spacing ** 2)).astype(int)
    t = np.repeat(np.arange(len(m)), n)
    r = _rng.random((len(t), 2))
    f = r.sum(1) > 1
    r[f] = 1 - r[f]
    r = r * .96 + .013
    w = np.c_[1 - r.sum(1), r]
    return (m.P[t] * w[..., None]).sum(1), unit((m.N[t] * w[..., None]).sum(1)), t


def chart_visibility(m, D, spacing=.12):
    """AO maksimum per segitiga dan rata-rata per chart."""
    P, N, t = sample_points(m, spacing)
    a = ambient(D, P.astype(np.float32), N.astype(np.float32), .05, floor=False, strict=True)
    tm = np.zeros(len(m))
    np.maximum.at(tm, t, a)
    _, ci = np.unique(m.C, return_inverse=True)
    s = np.bincount(ci[t], a)
    return tm, (s / np.bincount(ci[t]))[ci]

"""Atlas UV, rasterisasi, ambient occlusion, dan pengecatan prosedural — semuanya NumPy."""
from concurrent.futures import ThreadPoolExecutor

import numpy as np

from .mesh import MATS, MID, unit

THREADS = 4
# kerapatan tekstur relatif per material
DENS = dict(white=.95, steel=.95, tooth=.95, ugrey=.85, cyl=.9, chrome=.8, black=.75, redtape=.75, cast=.6, dark=.62, louvre=.62, grate=.6,
            inside=.18, padsteel=1.0, pin=.7, glass=.2, seat=.5, tan=.3, rubber=.5, lamp=.7, green=.4, zinc=.7, trim=.75, leather=.85, plastic=.85, soil=.75, brass=.8, weld=.55)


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

    def __init__(self, occ, ndir=128, res=1700, procs=1):
        import mmap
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


def ambient(D, P, N, bias=.045, floor=True, strict=False):
    """Fraksi langit terlihat berbobot kosinus. D: Depth."""
    res = D.res
    acc, wsum = np.zeros(len(P)), np.zeros(len(P))
    Q = (P + N * .012 - D.c).astype(np.float32)

    def one(i):
        d = D.dirs[i]
        cs = N @ d.astype(np.float32)
        f = np.nonzero(cs > .02)[0]
        q = Q[f] @ D.frame(i)
        ix = np.clip((q[:, 1] + res / 2).astype(np.int32), 0, res - 1) * res + np.clip((q[:, 0] + res / 2).astype(np.int32), 0, res - 1)
        dz = D.Z[i][ix] - q[:, 2]
        # penghalang dekat menutup penuh, yang jauh sebagian (cahaya pantul)
        vis = (dz < bias).astype(np.float32) if strict else np.where(dz < bias, 1.0, np.clip((dz - 1.0) / 14, 0, .45)).astype(np.float32)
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
            soil=((128, 109, 88), .96, 0), brass=((176, 132, 62), .34, .85), weld=((104, 99, 93), .52, .45))


def mix(a, b, t):
    return a + (b - a) * t[:, None]


def shade(mat, P, N, ao, W, dz, ed, kind):
    """Warna sRGB, roughness, metal, tinggi (m) untuk satu material pada titik-titik P.

    dz = jarak ke tepi atas chart, ed = jarak ke tepi chart, kind = 0 atas, 1 undercarriage, 2 attachment, 3 pad.
    """
    n = len(P)
    base, r0, m0 = BASE[mat]
    col = np.tile(RGB(*base), (n, 1))
    rough = np.full(n, r0, np.float32)
    metal = np.full(n, m0, np.float32)
    h = np.zeros(n, np.float32)
    up = np.clip(N[:, 2], 0, 1)
    vert = 1 - np.abs(N[:, 2])
    occl = 1 - ao
    big = fbm(P, .55, 3, 1)
    med = fbm(P, 3.1, 4, 5)
    fine = fbm(P, 27., 3, 9)
    col = col * (1 + (big - .5)[:, None] * .10 + (fine - .5)[:, None] * .05)
    low = np.clip(1 - P[:, 2] / 9.5, 0, 1)
    if mat in ("lamp", "mirror", "amber"):
        d = .10 * med
        return mix(col, np.broadcast_to(DUST, col.shape), d), rough + .1 * d, metal, h
    if mat == "inside":
        return col * (.6 + .6 * ao[:, None]), rough, metal, h

    if mat in ("trim", "leather", "plastic", "seat"):          # dalam kabin: bersih, debu tipis di muka datar dan sela
        d = np.clip(.05 + .10 * med + .22 * up ** 3 * sstep(.35, .7, med) + .35 * sstep(.45, .95, occl), 0, .6) * (.7 if mat == "trim" else 1)
        rub = np.clip(W * .5, 0, 1) * sstep(.45, .7, fbm(P, 30., 3, 61)) * (.35 if mat != "leather" else .12)
        col = mix(col * (.94 + .12 * fine[:, None]), np.broadcast_to(DUST * .82, col.shape), d * (.45 if mat != "trim" else .6))
        col = mix(col, np.broadcast_to(RGB(120, 118, 114), col.shape), rub)
        if mat == "leather":
            rough = rough + (noise(P, 9., 77) - .5) * .22                       # kilap di bagian yang sering diduduki
            h += (fbm(P, 60., 2, 78) - .5) * .0009
        return np.clip(col, 0, 1), np.clip(rough + .25 * d, .05, 1), metal, h
    if mat == "soil":
        cl = fbm(P, 11., 5, 171, .6)
        col = np.tile(SOIL, (n, 1)) * (.62 + .85 * cl)[:, None]
        col = mix(col, np.broadcast_to(DUST * .98, col.shape), sstep(.45, .75, med) * .5)
        return np.clip(col, 0, 1), rough, metal, h + (cl - .5) * .02
    if mat == "weld":                                          # manik las: riak, warna panas, terak
        rp = .5 + .5 * np.sin((P[:, 0] + P[:, 1] + P[:, 2]) * 2 * np.pi / .013 + fine * 3)
        col = col * (.75 + .4 * rp)[:, None]
        col = mix(col, np.broadcast_to(RGB(78, 74, 88), col.shape), sstep(.5, .75, med) * .35)
        col = mix(col, np.broadcast_to(RUST * .95, col.shape), sstep(.48, .70, fbm(P, 9., 4, 181)) * .55)
        col = mix(col, np.broadcast_to(SOIL if kind else DUST * .9, col.shape), np.clip(.16 + .45 * sstep(.3, .9, occl) + .2 * med, 0, .75) * (1 if P[:, 2].mean() < 5 or kind else .6))
        return np.clip(col, 0, 1), np.clip(rough + .25 * med, .05, 1), metal * .6, h + rp * .0012
    painted = mat in ("white", "louvre", "dark", "ugrey", "cyl", "orange", "red", "blue", "yellow", "black", "redtape", "tooth", "green", "tan", "grate")
    if painted:
        # lelehan kotoran turun dari tepi atas panel
        Ph = P * np.float32([1, 1, .055])
        sl = (np.abs(N[:, 2]) > .12) & (np.abs(N[:, 2]) < .93)          # bidang miring: buang komponen searah lereng
        if sl.any():
            nh = N[sl, :2] / np.maximum(np.linalg.norm(N[sl, :2], axis=1, keepdims=True), 1e-6)
            Ph[sl, :2] -= nh * (P[sl, :2] * nh).sum(1, keepdims=True)
        s1 = sstep(.50, .84, fbm(Ph, 9.0, 2, 21))
        s2 = sstep(.60, .86, noise(Ph * np.float32([1, 1, .64]), 26., 31))
        fall = np.exp(-dz / 1.15)
        long = np.exp(-dz / 3.2)
        streak = vert * (s1 * fall * .50 + s2 * long * .34) * (.55 + .9 * big)
        # film debu: lebih tebal di bawah, di permukaan datar, dan tak merata
        film = .10 + .26 * sstep(.35, .75, med) * (.35 + low) + .10 * low
        flat = up ** 3 * (.34 + .40 * med)
        cav = sstep(.24, .80, occl) * (.32 + .30 * med + .14 * fine)
        # percikan tanah dekat bawah
        spl = sstep(.56, .74, fbm(P, 21., 3, 41)) * sstep(.42, .66, med) * sstep(5.2, 3.4, P[:, 2]) * .38
        if mat == "louvre":
            cav, film, streak = cav * .42, film * .8, streak * .6
        if kind == 1:
            film = film + .16 + .22 * sstep(3.2, .4, P[:, 2])
            flat = up ** 2 * (.62 + .30 * med)
            streak = streak * .7
            spl = sstep(.44, .72, fbm(P, 3.2, 5, 41, .62)) * .50
        if mat in ("dark", "cyl", "black", "grate"):
            film, flat, streak = film * .75, flat * .8, streak * .35
        col = mix(col, np.broadcast_to(DUST, col.shape), np.clip(film * (.55 if mat in ("white", "louvre") else .72), 0, .8))
        col = mix(col, np.broadcast_to(GRIME, col.shape), np.clip(streak * (.92 if mat in ("white", "louvre", "tooth") else .55), 0, .8))
        col = mix(col, np.broadcast_to(SOIL, col.shape), np.clip(spl, 0, .8))
        col = mix(col, np.broadcast_to(DUST * .93, col.shape), np.clip(flat, 0, .85))
        col = mix(col, np.broadcast_to(GRIME if kind != 1 else SOIL * .8, col.shape), np.clip(cav * .72, 0, .85))
        dirt = np.clip(film + flat + cav + streak * .6 + spl, 0, 1)
        rough = rough + (.86 - rough) * dirt * .85
        # cat gompal di rusuk dan bintik karat
        edge = np.clip(W * 1.0 + sstep(.030, .004, ed) * .55, 0, 1)
        chip = edge * sstep(.55, .70, fbm(P, 19., 3, 61)) * (.9 if kind else .55)
        spot = sstep(.795, .83, fbm(P, 11., 3, 71)) * .85 * (1 if kind else .6)
        chip = np.clip(chip + spot, 0, 1)
        if mat in ("tan", "red", "blue", "redtape", "black", "green"):
            chip = chip * .25
        steel = mix(np.tile(RGB(112, 110, 106), (n, 1)), np.broadcast_to(RUST, col.shape), sstep(.40, .62, fbm(P, 33., 2, 81)))
        col = mix(col, steel, chip)
        metal = metal + chip * .35
        rough = rough + (.62 - rough) * chip
        h -= chip * .00035
        # kulit jeruk cat + gelombang pelat tipis
        h += (fine - .5) * .00022 + (med - .5) * .0009
        if mat in ("white", "ugrey") and kind != 0:
            h += (fbm(P, 9., 2, 15) - .5) * .0010
        if mat == "tooth" and kind == 2:      # gigi dan pelindung: cat tersisa di sela, baja terpoles di muka yang menggali
            g1 = sstep(.40, .75, fbm(P * np.float32([1.6, 22, 1.6]), 1., 3, 191))
            tipz = sstep(4.95, 5.75, P[:, 2] - .3 * (1 - (P[:, 1] / 2.3) ** 2) * .8)
            pol = np.clip(tipz * 1.15 + .55 * edge + .40 * g1 * sstep(.3, .8, ao) - .35 * sstep(.35, .9, occl), 0, 1)
            bright = mix(np.tile(RGB(128, 125, 120), (n, 1)), np.broadcast_to(RGB(170, 167, 161), col.shape), g1)
            col = mix(col * .74, bright, pol)
            col = mix(col, np.broadcast_to(RUST, col.shape), sstep(.56, .74, fbm(P, 8., 4, 195)) * (1 - pol) * .45)
            col = mix(col, np.broadcast_to(SOIL, col.shape), np.clip(sstep(.25, .8, occl) * .75, 0, .8))
            metal = np.clip(metal + pol * .65, 0, 1)
            rough = rough + (.32 + .22 * g1 - rough) * pol
            h -= g1 * pol * .0006
        if mat == "grate":     # pelat lubang antislip
            u = np.abs(((P[:, 0] * 16) % 1) - .5) + np.abs(((P[:, 1] * 16) % 1) - .5)
            hole = sstep(.36, .30, u) * (N[:, 2] > .6)
            col = col * (1 - .72 * hole[:, None])
            h -= hole * .004
        return np.clip(col, 0, 1), np.clip(rough, .05, 1), np.clip(metal, 0, 1), h

    if mat in ("steel", "padsteel", "cast"):
        # goresan searah gerak galian (bidang xz) dan lintasan pad
        side = np.abs(N[:, 1]) > .6                # pelat samping: gores melengkung mengikuti ayunan bucket
        if mat == "steel":
            rr = np.hypot(P[:, 0] - 10.0, P[:, 2] - 1.4)
            th = np.arctan2(P[:, 2] - 1.4, P[:, 0] - 10.0) * 3
            ang = np.where(side[:, None], np.stack([rr * 24, th * 1.1, P[:, 1]], 1), P * np.float32([1.3, 24, 1.3])).astype(np.float32)
        else:
            ang = (P * np.float32([26, 20, 26])).astype(np.float32)
        scr = sstep(.58, .90, noise(ang, 1., 91)) * .75 + sstep(.64, .94, noise(ang * np.float32([2.3, 2.3 if mat != "steel" else 1.6, 1]), 1., 95)) * .65
        pit = fbm(P, 24., 4, 101)
        clump = fbm(P, 2.4, 6, 111, .66)
        expo = sstep(.35, .85, ao)
        wear = np.clip(W * .75 + sstep(.05, .005, ed) * .35, 0, 1) * (.45 + .8 * clump)
        if mat == "steel" and kind == 2:
            belly = sstep(3.4, 1.4, P[:, 2]) * .15 + .25 * sstep(.45, .7, big)
            pol = np.clip(expo * (.26 + belly + scr * .75) * (.5 + clump) + wear, 0, 1)
        elif mat == "padsteel":
            face = sstep(.09, .155, P[:, 2]) * (N[:, 2] > .3)     # muka luar yang bergesek dengan tanah
            pol = np.clip(face * (.35 + .55 * clump + .4 * scr) + wear * .6, 0, 1)
        else:
            pol = np.clip(wear * .7 + scr * .15 * expo, 0, 1)
        bright = RGB(150, 146, 139) if mat != "cast" else RGB(120, 119, 116)
        col = mix(col, np.broadcast_to(bright, col.shape), pol * .62)
        rough = rough + (.30 - rough) * pol * .75
        metal = np.clip(metal + pol * (.4 if mat != "padsteel" else .22), 0, 1)
        rust = sstep(.52, .76, fbm(P, 3.7, 5, 121, .62)) * (1 - pol) * (.26 if mat != "cast" else .20)
        col = mix(col, np.broadcast_to(RUST * .92, col.shape), rust)
        soil = sstep(.20, .75, occl) * (.35 + .75 * clump) + sstep(.48, .74, clump) * .34 + up ** 2 * .22 * (kind != 3)
        if mat == "padsteel":
            soil = soil * .8 + sstep(.10, .02, P[:, 2]) * .35 + sstep(.54, .66, clump) * (1 - pol * .7) * .25
        soil = np.clip(soil, 0, .88)
        tone = mix(np.tile(SOIL * .86, (n, 1)), np.broadcast_to(DUST * .92, col.shape), sstep(.3, .7, fbm(P, 2.3, 3, 131)))
        col = mix(col, tone, soil)
        rough = rough + (.93 - rough) * np.clip(soil * 1.15 + rust * .6, 0, 1)
        metal = metal * (1 - soil)
        col = col * (.86 + .28 * pit)[:, None]
        h += (pit - .5) * (.0028 if mat != "cast" else .0016) + (clump - .5) * .004 * (mat == "padsteel") - scr * .0005 + soil * .0010 * fine
        return np.clip(col, 0, 1), np.clip(rough, .05, 1), np.clip(metal, 0, 1), h

    # chrome, pin, rubber, glass
    d = np.clip(.05 + .30 * sstep(.5, .8, med) * (mat != "chrome") + .55 * sstep(.35, .9, occl) * (mat != "chrome") + up ** 3 * .25 * (mat != "chrome"), 0, .8)
    if mat == "chrome":
        d = sstep(.62, .85, fbm(P * [1, 1, 1], 5., 3, 141)) * .10
        rough = rough + .06 * med
    if mat == "rubber":
        d = np.clip(.16 + .30 * med + up * .38 + .30 * sstep(.35, .9, occl), 0, .72)
    if mat == "pin":
        ru = sstep(.52, .7, fbm(P, 13., 3, 151)) * .45
        col = mix(col, np.broadcast_to(RUST, col.shape), ru)
        rough = rough + ru * .3
        metal = metal * (1 - ru)
    col = mix(col, np.broadcast_to(DUST * .9, col.shape), d)
    rough = rough + (.9 - rough) * d
    metal = metal * (1 - d)
    return np.clip(col, 0, 1), np.clip(rough, .05, 1), np.clip(metal, 0, 1), h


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
        s = (slice(None),) + (None,) * (A.ndim - 2)
        return (A[t, 0] * (1 - u - v)[s] + A[t, 1] * u[s] + A[t, 2] * v[s]).astype(w)
    P = lerp(m.P, np.float32)
    N = unit(lerp(m.N, np.float32)).astype(np.float32)
    W = lerp(m.W, np.float32)
    # AO pada satu dari empat texel, lalu sebarkan dan haluskan di dalam chart
    yy, xx = np.divmod(cov, size)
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
    fy, fx = yy / 2, xx / 2
    y0, x0 = fy.astype(int), fx.astype(int)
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
    M, K = m.M[t], kind[t]
    jobs = []
    for a in np.unique(M):
        for k in np.unique(K[M == a]):
            f = np.nonzero((M == a) & (K == k))[0]
            for i in range(0, len(f), 400_000):
                jobs.append((MATS[a], int(k), f[i:i + 400_000]))

    def run(j):
        name, k, f = j
        return f, shade(name, P[f], N[f], ao[f], W[f], dz[f], ed[f], k)
    with ThreadPoolExecutor(THREADS) as ex:
        for f, (c, r, mt, hh) in ex.map(run, jobs):
            col[f], rough[f], metal[f], h[f] = c, r, mt, hh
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
    base[~_] = base[mask].mean(0)
    orm[~_] = (1, .6, 0)
    u8 = lambda a: np.clip(np.rint(a * 255), 0, 255).astype(np.uint8)
    return u8(base), u8(nn * .5 + .5), u8(orm)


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

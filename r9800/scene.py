"""Tambang kerikil 1 km untuk penampil: lantai, dinding berjenjang, jalan angkut, tumpukan kerikil, dan bentuk batu.

python3 -m r9800.scene. Peta 1 m ini hanya keadaan awal; penampil menambah rincian 12,5 cm dan menyimpan galian tanpa batas kedalaman."""
import os
import sys

import numpy as np

from .bake import fbm, noise, sstep
from .imgio import GLB, png_bytes
from .mesh import unit

C3 = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float)
rng = np.random.default_rng(76)


# ------------------------------------------------------------------ peta tambang 1 km
MN = 1024                                  # sel 1 m; pusat peta = titik awal mesin
LO, HI = -20.0, 130.0                      # rentang tinggi tersimpan (16 bit, 2,3 mm). Galian tidak dibatasi peta ini
HEAPS = [  # tumpukan kerikil gembur: x, z, tinggi, panjang, arah (rad)
    (27, 15, 6.6, 13, -.55), (66, -52, 11, 6, .3), (88, -30, 8.5, 0, 0), (-64, 66, 12.5, 14, 1.1), (-98, 30, 9, 0, 0), (38, 92, 10, 10, -.4), (46, 62, 12, 8, .9), (-40, -96, 9.5, 12, .2), (-14, 118, 7, 0, 0)]
ROAD = [(-46, -23, 0), (-6, -21, 0), (34, -16, 0), (62, 2, .2), (84, 24, .8), (112, 76, 2.5), (108, 122, 6.5), (62, 160, 12.5), (-10, 176, 20), (-86, 164, 28), (-150, 118, 36.5), (-188, 40, 45), (-200, -40, 53), (-232, -120, 58), (-300, -210, 60), (-420, -300, 61), (-560, -380, 61)]
ROAD2 = [(34, -16, 0), (30, -60, .1), (4, -112, .6), (-52, -132, 1.0)]


def _polyline(X, Z, pts):
    """Jarak datar ke garis patah dan tinggi garis di titik terdekat."""
    p = np.array(pts, np.float32)
    # haluskan dengan Catmull-Rom
    q = np.concatenate([2 * p[:1] - p[1:2], p, 2 * p[-1:] - p[-2:-1]])
    c = []
    for i in range(1, len(q) - 2):
        t = np.linspace(0, 1, 10, endpoint=False)[:, None]
        A, B, C, D = q[i - 1], q[i], q[i + 1], q[i + 2]
        c.append(.5 * (2 * B + (C - A) * t + (2 * A - 5 * B + 4 * C - D) * t ** 2 + (3 * B - A - 3 * C + D) * t ** 3))
    c = np.concatenate(c + [p[-1:]])
    best, h, side = np.full(X.shape, 1e9, np.float32), np.zeros(X.shape, np.float32), np.zeros(X.shape, np.float32)
    for a, b in zip(c[:-1], c[1:]):
        d = b[:2] - a[:2]
        L = max(float(d @ d), 1e-6)
        x0, x1, z0, z1 = min(a[0], b[0]) - 70, max(a[0], b[0]) + 70, min(a[1], b[1]) - 70, max(a[1], b[1]) + 70
        i0, i1, j0, j1 = (int(np.clip(v + MN / 2, 0, MN)) for v in (x0, x1, z0, z1))
        if i1 <= i0 or j1 <= j0:
            continue
        s = np.s_[j0:j1, i0:i1]
        t = np.clip(((X[s] - a[0]) * d[0] + (Z[s] - a[1]) * d[1]) / L, 0, 1)
        e = np.hypot(X[s] - a[0] - d[0] * t, Z[s] - a[1] - d[1] * t)
        f = e < best[s]
        best[s] = np.where(f, e, best[s])
        h[s] = np.where(f, a[2] + (b[2] - a[2]) * t, h[s])
        side[s] = np.where(f, np.sign((X[s] - a[0]) * d[1] - (Z[s] - a[1]) * d[0]), side[s])
    return best, h, side


def quarry():
    """Tinggi (m), tebal kerikil gembur (m), kekerasan awal (m setara kedalaman), kekasaran 0..1. Baris = z glTF, kolom = x."""
    t = np.arange(MN, dtype=np.float32) - MN / 2
    X, Z = np.meshgrid(t, t)
    P = np.stack([X, Z, 0 * X], -1).reshape(-1, 3)
    f = lambda k, o, s, g=.5: (fbm(P, k, o, s, g).reshape(X.shape) - .5).astype(np.float32)
    R, A = np.hypot(X, Z), np.arctan2(Z, X)
    pad = sstep(13, 26, R)
    n1, n2, n3 = f(.012, 4, 401), f(.045, 4, 402), f(.16, 4, 403)
    floor = pad * (n1 * 5.0 + n2 * 2.2 + n3 * .55)
    # dinding berjenjang: muka 13 m, teras 15-22 m; garis tebing berkelok, alur erosi, kaki longsoran
    rim = 150 + 62 * f(.0045, 3, 410) * 2 + 20 * np.cos(A - 2.2) + 12 * np.sin(3 * A + .7)
    d = R - rim + 10 * f(.03, 4, 411) + 6.0 * f(.09, 5, 412, .6) + 2.6 * f(.29, 3, 420, .6)
    face, bench = 13.0, 30.0
    k = d / bench
    lev = np.floor(k)
    fr = k - lev
    st = sstep(.0, .26 + .05 * f(.05, 2, 414), fr) * .93 + .07 * sstep(-.1, .55, fr)
    zz = np.where(d > 0, (lev + st) * face, 0)
    top = 58 + 10 * f(.006, 3, 415)
    zz = np.minimum(zz, top)
    wall = sstep(.02, .06, fr) * sstep(.34, .24, fr) * (d > 0) * (zz < top - .5)
    zz = zz + sstep(0, 10, d) * (n2 * 2.4 + n3 * 1.1)
    talus = np.where((d > -7) & (zz < top - 1), np.maximum(0, 3.6 * (1 - np.abs(np.where(fr > .5, fr - 1, fr) * bench + 1.5) / 6.5)) * (.45 + 1.6 * np.maximum(f(.06, 3, 416) + .25, 0)), 0)
    talus *= (np.where(fr > .5, fr - 1, fr) * bench < 5)
    h = floor * (1 - sstep(0, 12, d)) + zz
    # dataran atas bergelombang dan timbunan sisa galian di kejauhan
    rise = np.minimum((lev + st) * face * (d > 0), 90) - top                 # seberapa jauh garis tebing sudah terlewati
    out = sstep(0, 26, rise)
    h += out * (n1 * 16 + n2 * 4 + 14 * np.maximum(f(.0035, 3, 417), 0))
    for cx, cz, r, ht in ((330, 250, 110, 26), (-330, 210, 90, 20), (250, -330, 120, 30), (-120, -400, 85, 18)):
        e = np.hypot(X - cx, (Z - cz) * 1.25) + 90 * n1 + 26 * n2
        h += np.clip((r - e) * .72, 0, ht) + (e < r - ht) * n3 * 1.2
    hard = np.where(d > 0, 20.0, 0) * sstep(0, 3, d)
    rough = .35 + .45 * wall + .2 * sstep(170, 260, R)
    loose = talus.astype(np.float32)
    # jalan angkut: dipadatkan, tanggul pengaman di sisi luar, bekas roda dicetak penampil
    for pts, w in ((ROAD, 13.0), (ROAD2, 9.0)):
        e, hr, side = _polyline(X, Z, pts)
        q = sstep(w + 1.5, w - 1.5, e)
        near0 = 1 - sstep(24, 12, R)
        cut = sstep(w + 26, w, e)
        base = hr + (h - hr) * (1 - cut)
        lim = np.maximum(e - w, 0) * 1.05
        h = np.where(e < w + 60, np.clip(h, hr - lim * .9, hr + lim * 1.6), h) * 1
        h = h * (1 - q) + (hr + n3 * .16) * q
        berm = 1.9 * np.exp(-((e - w - 2.2) / 1.7) ** 2) * (hr > 1.2) * (1 + 1.2 * n3) + .55 * np.exp(-((e - w - 1.4) / 1.1) ** 2) * (hr <= 1.2) * near0 * np.maximum(0, 1 + 2 * n2)
        loose = loose * (1 - q) + np.maximum(berm, 0)
        hard = np.where(q > .5, np.maximum(hard, 2.0), hard)
        rough = rough * (1 - q) + .10 * q
    # tumpukan kerikil: kerucut dan punggungan dengan lereng sudut diam, puncak membulat
    for i, (cx, cz, ht, L, a) in enumerate(HEAPS):
        c, s_ = np.cos(a), np.sin(a)
        u, v = (X - cx) * c + (Z - cz) * s_, -(X - cx) * s_ + (Z - cz) * c
        e = np.hypot(np.maximum(np.abs(u) - L, 0), v) * (1 + .16 * f(.05, 2, 430 + i) * 2)
        q = ht - e * .735 + n3 * 1.0 + .6 * f(.3, 2, 450 + i)
        q = np.where(q > ht - 1.2, ht - 1.2 + 1.2 * np.tanh((q - ht + 1.2) / 1.2), q)
        loose = np.maximum(loose, np.clip(q, 0, None))
    loose *= sstep(9, 15, R)
    rough = np.where(loose > .2, .75, rough)
    h = h * pad + 0 * h
    return h.astype(np.float32), loose.astype(np.float32), hard.astype(np.float32), rough.astype(np.float32)


def pack_quarry(outdir):
    h, l, k, r = quarry()
    q = np.rint(np.clip((h - LO) / (HI - LO), 0, 1) * 65535).astype(np.uint16)
    u8 = lambda a: np.rint(np.clip(a, 0, 1) * 255).astype(np.uint8)
    # empat bidang ditumpuk: tinggi atas, tinggi bawah, gembur (0-16 m, akar supaya tipis tetap halus), keras (4 bit) + kasar (4 bit)
    img = np.concatenate([(q >> 8).astype(np.uint8), (q & 255).astype(np.uint8), u8(np.sqrt(l / 16)), (np.rint(np.clip(k / 2, 0, 15)).astype(np.uint8) << 4) | np.rint(np.clip(r, 0, 1) * 15).astype(np.uint8)])
    open(os.path.join(outdir, "tambang.png"), "wb").write(png_bytes(np.repeat(img[..., None], 3, 2)))
    return h, l


def rock(seed, sub=2):
    """Bongkah bersudut: ikosahedron terbagi, dipotong bidang acak."""
    g = np.random.default_rng(seed)
    t = (1 + 5 ** .5) / 2
    V = unit(np.array([(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t), (0, -1, -t), (0, 1, -t), (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)]))
    F = np.array([(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9),
                  (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)])
    T = V[F]
    for _ in range(sub):
        a, b, c = T[:, 0], T[:, 1], T[:, 2]
        ab, bc, ca = unit(a + b), unit(b + c), unit(c + a)
        T = np.concatenate([np.stack(q, 1) for q in ((a, ab, ca), (b, bc, ab), (c, ca, bc), (ab, bc, ca))])
    Q = T.reshape(-1, 3)
    for _ in range(9):
        n, h = unit(g.normal(size=3)), .55 + .35 * g.random()
        o = Q @ n - h
        Q = Q - np.where(o > 0, o, 0)[:, None] * n
    Q = Q * (.7 + .6 * g.random(3))
    T = Q.reshape(-1, 3, 3)
    N = unit(np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]))
    ok = np.isfinite(N).all(1) & (np.linalg.norm(N, axis=1) > .5)
    T, N = T[ok], N[ok]
    ax = np.abs(N).argmax(1)
    uv = np.stack([np.where((ax == 0)[:, None], T[:, :, 1], T[:, :, 0]), np.where((ax == 2)[:, None], T[:, :, 1], T[:, :, 2])], -1)
    return T, np.repeat(N[:, None], 3, 1), uv * .45


def stone(k, sub):
    """Satu batu pecah bersudut, radius rata-rata 1; sub = kehalusan (0: 20 segitiga, 1: 80, 2: 320)."""
    T, N, uv = rock(k, sub)
    Q = T.reshape(-1, 3)
    if sub:
        d = (fbm(Q.astype(np.float32), 2.4, 4, 300 + k, .6) - .5)[:, None]
        Q = Q * (1 + .34 * d)
    Q = Q / np.linalg.norm(Q, axis=1).mean()
    T = Q.reshape(-1, 3, 3)
    fn = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0])
    ok = np.linalg.norm(fn, axis=1) > 1e-9
    T, fn = T[ok], fn[ok]
    fu = np.repeat(unit(fn), 3, 0)
    if sub < 1:
        return T.reshape(-1, 3), fu
    _, inv = np.unique(np.rint(T.reshape(-1, 3) * 1e4).astype(np.int64), axis=0, return_inverse=True)
    inv = inv.ravel()
    vn = np.zeros((inv.max() + 1, 3))
    np.add.at(vn, inv, np.repeat(fn, 3, 0))
    n = unit(vn)[inv]
    n = np.where(((n * fu).sum(1) > .94)[:, None], n, unit(n * .15 + fu))                    # rusuk tajam tetap tajam
    return T.reshape(-1, 3), n


def person(p=(9.2, 6.9), yaw=200):
    """Pekerja 1,80 m berhelm dan rompi sebagai pembanding skala."""
    from .mesh import cat, lathe, rot, tube
    z = (0, 0, 1)
    parts = []

    def add(m, rgb):
        parts.append((m, rgb))
    navy, org, skin, boot, white, refl = (.10, .12, .20), (.95, .36, .07), (.62, .42, .31), (.10, .08, .07), (.93, .93, .90), (.88, .90, .80)
    for s in (-1, 1):
        add(tube([(0, s * .10, .10), (.01, s * .105, .50), (0, s * .09, .92)], .082, 12, "seat"), navy)
        add(lathe([(0, 0), (.055, .0), (.062, .03), (.055, .11), (0, .12)], (.05, s * .10, 0), z, 12, "seat"), boot)
        add(tube([(-.02, s * .10, .055), (.13, s * .10, .05)], .05, 10, "seat"), boot)
        add(tube([(0, s * .20, 1.44), (.02, s * .27, 1.18), (.12, s * .25, .93)], .050, 10, "seat", bend=.08), org)
        add(tube([(.12, s * .25, .93), (.16, s * .245, .86)], .038, 8, "seat"), skin)
    add(lathe([(0, .88), (.13, .88), (.155, .95), (.15, 1.10), (.175, 1.32), (.165, 1.44), (.09, 1.51), (0, 1.52)], (0, 0, 0), z, 20, "seat"), org)
    add(lathe([(.158, 1.02), (.168, 1.03), (.171, 1.08), (.162, 1.09)], (0, 0, 0), z, 20, "seat"), refl)
    add(lathe([(.178, 1.26), (.184, 1.27), (.184, 1.32), (.176, 1.33)], (0, 0, 0), z, 20, "seat"), refl)
    add(tube([(0, 0, 1.48), (.01, 0, 1.58)], .052, 10, "seat"), skin)
    add(lathe([(0, 1.545), (.06, 1.56), (.088, 1.63), (.09, 1.69), (.06, 1.75), (0, 1.77)], (.01, 0, 0), z, 16, "seat"), skin)
    add(lathe([(.135, 1.675), (.135, 1.685), (.112, 1.70), (.108, 1.74), (.075, 1.785), (0, 1.80)], (.01, 0, 0), z, 18, "seat"), white)
    A = rot(z, yaw) @ np.diag([.80, 1.08, 1])
    P, N, C = [], [], []
    for m, rgb in parts:
        m = m.xf(A, (p[0], p[1], 0))
        P.append(m.P.reshape(-1, 3)), N.append(m.N.reshape(-1, 3)), C.append(np.tile(rgb, (len(m) * 3, 1)))
    return np.concatenate(P), np.concatenate(N), np.concatenate(C)


def contact(n=(260, 200)):
    """Bayangan kontak mesin di tanah: peta alfa 26 x 20 m dari ambient occlusion."""
    from . import bake, undercarriage
    from .spec import TRACK_Y
    u, pad, fr, _ = undercarriage.build()
    P = [bake.occluder_points(m.P, .05) for m, _ in u.values()] + [bake.occluder_points(pad.xf(A, c + np.array([0, s * TRACK_Y, 0])).P, .05) for s in (1, -1) for A, c in fr]
    hx, hy = np.meshgrid(np.arange(-8.3, 2.9, .05), np.arange(-3.7, 3.7, .05))
    P.append(np.c_[hx.ravel(), hy.ravel(), np.full(hx.size, 3.9)].astype(np.float32))                  # perut struktur atas
    x, y = np.meshgrid(np.linspace(-13, 13, n[0]), np.linspace(10, -10, n[1]))
    Q = np.c_[x.ravel(), y.ravel(), np.full(x.size, .012)].astype(np.float32)
    D = bake.Depth(np.concatenate(P), 96, 700)
    a = bake.ambient(D, Q, np.tile(np.float32([0, 0, 1]), (len(Q), 1)), .03).reshape(n[1], n[0])
    for _ in range(2):
        a = (a + np.roll(a, 1, 0) + np.roll(a, -1, 0) + np.roll(a, 1, 1) + np.roll(a, -1, 1)) / 5
    e = np.minimum.reduce([x + 13, 13 - x, y + 10, 10 - y]) / 2.5
    al = np.clip((1 - a) * .88, 0, 1) * np.clip(e, 0, 1)
    return np.concatenate([np.full((*a.shape, 3), (30, 25, 21), np.uint8), np.rint(al * 255).astype(np.uint8)[..., None]], -1)


def main(outdir=None):
    outdir = outdir or os.path.join(os.path.dirname(__file__), "web", "model")
    os.makedirs(outdir, exist_ok=True)
    pack_quarry(outdir)
    open(os.path.join(outdir, "kontak.png"), "wb").write(png_bytes(contact()))
    g = GLB("r9800.scene (Python + NumPy)")
    plain = lambda n, c, r=.95: g.add("materials", dict(name=n, pbrMetallicRoughness=dict(baseColorFactor=[*c, 1], metallicFactor=0, roughnessFactor=r)))
    mrock = plain("batu", (.5, .46, .41))
    kids = []

    def mesh(name, P, N, mat, C=None, I=None, swap=C3):
        at = dict(POSITION=g.accessor((P @ swap.T).astype("<f4"), "VEC3", minmax=True), NORMAL=g.accessor((N @ swap.T).astype("<f4"), "VEC3"))
        if C is not None:
            at["COLOR_0"] = g.accessor(np.c_[np.clip(np.rint(C * 255), 0, 255), np.full(len(C), 255)].astype(np.uint8), "VEC4", normalized=True)
        pr = dict(attributes=at, material=mat)
        if I is not None:
            pr["indices"] = g.accessor(I.astype("<u4").ravel(), "SCALAR", 34963)
        return pr

    def add(name, prims):
        kids.append(g.add("nodes", dict(name=name, mesh=g.add("meshes", dict(name=name, primitives=prims)))))
    # tiga kehalusan: bongkah, batu terbang/lepas, dan kerikil serak; lalu gugus = segenggam kerikil yang jatuh bersama
    for k in range(4):
        rg, L = np.random.default_rng(70 + k), []
        for j in range(7):
            P, nn = stone(20 + (k + j) % 6, 0)
            c = unit(rg.normal(size=(1, 3)))[0] * rg.uniform(.35, 1.45) * [1, .7, 1]
            L.append((P * rg.uniform(.28, .72) + c, nn))
        P, nn = np.concatenate([a for a, _ in L]), np.concatenate([b for _, b in L])
        _, i0, inv = np.unique(np.rint(np.c_[P, nn] * 1e4).astype(np.int64), axis=0, return_index=True, return_inverse=True)
        add(f"gugus_{k}", [mesh("batu", P[i0], nn[i0], mrock, I=inv.ravel())])
    for name, sub, n in (("bongkah", 2, 4), ("batu", 1, 4), ("kerikil", 0, 4)):
        for k in range(n):
            P, nn = stone(k + (20 if sub == 0 else 0), sub)
            _, i0, inv = np.unique(np.rint(np.c_[P, nn] * 1e4).astype(np.int64), axis=0, return_index=True, return_inverse=True)
            add(f"{name}_{k}", [mesh("batu", P[i0], nn[i0], mrock, I=inv.ravel())])
    P, NN, CC = person()
    lin = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
    add("pekerja", [mesh("pekerja", P, NN, plain("pekerja", (1, 1, 1), .8), lin(CC))])
    g.j["scenes"][0]["nodes"] = kids
    p = os.path.join(outdir, "scene.glb")
    g.save(p)
    print(f"{p}: {os.path.getsize(p) / 1e6:.1f} MB, tambang.png {os.path.getsize(os.path.join(outdir, 'tambang.png')) / 1e6:.2f} MB")


if __name__ == "__main__":
    main(*sys.argv[1:2])

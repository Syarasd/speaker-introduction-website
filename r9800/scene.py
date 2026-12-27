"""Latar tambang terbuka untuk penampil: lantai yang bisa digali (peta tinggi), dinding berjenjang, bongkah batu, muatan.

python3 -m r9800.scene. Bahan permukaannya pindaian foto dari scan.py."""
import os
import sys

import numpy as np

from .bake import fbm, noise, sstep
from .imgio import GLB, png_bytes
from .mesh import unit

C3 = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float)
rng = np.random.default_rng(76)


# ------------------------------------------------------------------ lantai pit yang bisa digali
HN, HS = 1024, 128.0                       # texel dan sisi (m): 12,5 cm per texel
LO, HI = -9.0, 13.0                        # rentang tinggi tersimpan
BANK = np.array([26.0, -15.0])             # tumpukan batu ledakan di kanan depan mesin


def floor_height(x, y):
    """Tinggi lantai (m) dan kelonggaran tanah 0..1; x maju, y kiri."""
    x, y = np.asarray(x, np.float32), np.asarray(y, np.float32)
    P = np.stack([x, y, 0 * x], -1).reshape(-1, 3)
    f = lambda k, o, s, g=.5: fbm(P, k, o, s, g).reshape(x.shape) - .5
    R = np.hypot(x, y)
    pad = sstep(11, 22, R)                                     # dudukan mesin rata
    z = pad * (f(.045, 3, 210) * 1.5 + f(.21, 3, 220) * .34) + f(1.3, 4, 230, .6) * (.05 + .10 * pad)
    # jalur roda truk tambang: dua alur lebar dengan bibir
    for (px, py, dx, dy), s in (((-6, 19, .97, .24), 1), ((34, 6, .35, .94), 2)):
        d = np.abs((x - px) * -dy + (y - py) * dx + 5 * f(.02, 2, 240 + s))
        for c in (2.6, 5.4):
            z -= .16 * np.exp(-((d - c) / .55) ** 2) * pad
            z += .07 * np.exp(-((d - c - 1.0) / .35) ** 2) * pad
    # tumpukan batu ledakan
    q = np.stack([x, y], -1) - BANK
    c, s_ = np.cos(.55), np.sin(.55)
    u, v = q[..., 0] * c + q[..., 1] * s_, -q[..., 0] * s_ + q[..., 1] * c
    e = 1 - np.sqrt((u / 14.0) ** 2 + (v / 8.0) ** 2 + 1e-6) + .34 * f(.12, 3, 250) + .10 * f(.7, 3, 251)
    b = np.clip(e, 0, 1)
    bank = 6.4 * b ** .85 * (1 + .30 * f(.35, 4, 252)) + .55 * f(1.6, 4, 253, .6) * sstep(0, .2, b)
    loose = sstep(.0, .10, b)
    # tanggul pengaman di tepi
    berm = 1.7 * np.exp(-((np.maximum(np.abs(x), np.abs(y)) - 57 - 2.5 * f(.05, 2, 260)) / 2.4) ** 2) * (1 + 1.1 * f(.5, 3, 261))
    loose = np.maximum(loose, sstep(.25, .9, berm))
    return z + bank + berm, loose


def pack_height(outdir):
    t = (np.arange(HN) + .5) / HN * HS - HS / 2
    X, Z = np.meshgrid(t, t)                                   # kolom = x glTF, baris = z glTF (= -y mesin)
    h, l = floor_height(X, -Z)
    q = np.rint(np.clip((h - LO) / (HI - LO), 0, 1) * 65535).astype(np.uint16)
    img = np.concatenate([(q >> 8).astype(np.uint8), (q & 255).astype(np.uint8), np.rint(l * 255).astype(np.uint8)])
    open(os.path.join(outdir, "medan.png"), "wb").write(png_bytes(np.repeat(img[..., None], 3, 2)))


# ------------------------------------------------------------------ dinding pit
def terrain():
    """Medan luar: dari tepi lantai sampai dinding berjenjang."""
    nt = 360
    r = np.r_[np.linspace(56, 100, 23), np.geomspace(102, 420, 130)]
    a = np.linspace(0, 2 * np.pi, nt + 1)
    R, A = np.meshgrid(r, a, indexing="ij")
    x, y = R * np.cos(A), R * np.sin(A)
    P = np.stack([x, y, np.zeros_like(x)], -1).reshape(-1, 3).astype(np.float32)
    F_ = lambda k, o, s, g=.5: fbm(P, k, o, s, g).reshape(R.shape) - .5
    w = F_(.010, 3, 200) * 70 + 24 * np.cos(A - 2.5) + 12 * np.sin(3 * A)
    start = np.maximum(116 + w, 94)
    d = R - start + 7 * F_(.06, 4, 205) + 2.6 * F_(.3, 3, 206)
    bench, face = 30.0, 15.0
    k = d / bench
    lev = np.floor(k)
    fr = k - lev
    talus = .16 * sstep(-.16, .10, fr) * (fr < .10) + 0                              # kaki longsoran
    zz = np.where(d > 0, (lev + sstep(.02, .24, fr)) * face, 0)
    zz = np.minimum(zz, face * (4.4 + 1.3 * np.sin(A + 1)))
    h0, _ = floor_height(np.clip(x, -63, 63), np.clip(y, -63, 63))
    sq = np.maximum(np.abs(x), np.abs(y))
    flat = h0 * sstep(80, 64, sq) + (F_(.045, 3, 210) * 1.5) * sstep(64, 80, sq)
    n1, n2 = F_(.05, 4, 211), F_(.33, 4, 221)
    st = sstep(0, 14, d)
    z = zz * (1 + .10 * n1 * st) + flat * (1 - st) + st * (n1 * 3.0 + n2 * 1.8) - .45 * sstep(63.6, 62.5, sq)       # terselip di bawah lantai yang bisa digali
    X = np.stack([x, y, z], -1)
    du, dv = np.gradient(X, axis=0), np.gradient(X, axis=1)
    dv[:, 0] = dv[:, -1] = X[:, 1] - X[:, -2]
    N = np.cross(du, dv)
    N[N[..., 2] < 0] *= -1
    N = unit(N + [0, 0, 1e-9])
    # lapisan batuan: pucat, jingga, abu, cokelat seperti foto tambang; alfa warna = kelonggaran
    b = noise(np.stack([x * .006, y * .006, z * .30 + n1 * 1.6], -1).reshape(-1, 3).astype(np.float32), 1.0, 231).reshape(R.shape)
    pal = np.array([(.92, .86, .78), (.74, .60, .47), (.60, .56, .52), (.98, .93, .86), (.80, .66, .52)])
    t = np.clip(b, 0, .9999) * (len(pal) - 1)
    i = t.astype(int)
    f = sstep(.25, .75, t - i)[..., None]
    lay = pal[i] * (1 - f) + pal[i + 1] * f
    steep = sstep(.95, .70, N[..., 2])[..., None]
    col = np.array([.86, .84, .80]) * (1 - steep) + lay * steep
    F = []
    I, J = np.meshgrid(np.arange(len(r) - 1), np.arange(nt), indexing="ij")
    q = lambda i, j: (i * (nt + 1) + j).ravel()
    F = np.concatenate([np.stack([q(I, J), q(I + 1, J), q(I + 1, J + 1)], 1), np.stack([q(I, J), q(I + 1, J + 1), q(I, J + 1)], 1)])
    return X.reshape(-1, 3), N.reshape(-1, 3), np.stack([x, y], -1).reshape(-1, 2), col.reshape(-1, 3), F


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


def rock_library():
    """Delapan bongkah bersudut (~1 m); disebar dan didudukkan penampil di atas medan."""
    out = []
    for k in range(8):
        T, N, uv = rock(k, 2)
        # permukaan pecah: geser titik menurut noise supaya rusuk tak lurus sempurna
        Q = T.reshape(-1, 3)
        d = (fbm(Q.astype(np.float32), 2.4, 4, 300 + k, .6) - .5)[:, None]
        Q = Q * (1 + .34 * d)
        T = Q.reshape(-1, 3, 3)
        fn = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0])
        ok = np.linalg.norm(fn, axis=1) > 1e-9
        T, fn = T[ok], fn[ok]
        key = np.rint(T.reshape(-1, 3) * 1e4).astype(np.int64)
        _, inv = np.unique(key, axis=0, return_inverse=True)
        inv = inv.ravel()
        fu = np.repeat(unit(fn), 3, 0)
        vn = np.zeros((inv.max() + 1, 3))
        np.add.at(vn, inv, np.repeat(fn, 3, 0))
        n = unit(vn)[inv]
        n = np.where(((n * fu).sum(1) > .955)[:, None], n, unit(n * .15 + fu))                    # rusuk tajam tetap tajam
        out.append((T.reshape(-1, 3), n))
    return out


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
    pack_height(outdir)
    open(os.path.join(outdir, "kontak.png"), "wb").write(png_bytes(contact()))
    g = GLB("r9800.scene (Python + NumPy)")
    plain = lambda n, c, r=.95: g.add("materials", dict(name=n, pbrMetallicRoughness=dict(baseColorFactor=[*c, 1], metallicFactor=0, roughnessFactor=r)))
    wall, mrock, mload = plain("dinding", (1, 1, 1)), plain("batu", (.5, .46, .41)), plain("tanah", (.42, .36, .29))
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
    X, N, _, col, F = terrain()
    add("medan", [mesh("medan", X, N, wall, col, F)])
    for k, (P, n) in enumerate(rock_library()):
        _, i0, inv = np.unique(np.rint(np.c_[P, n] * 1e4).astype(np.int64), axis=0, return_index=True, return_inverse=True)
        add(f"batu_{k}", [mesh("batu", P[i0], n[i0], mrock, I=inv.ravel())])
    # muatan bucket: koordinat relatif terhadap pin bucket supaya bisa digantungkan ke simpul `bucket`
    from .bucket import load
    from .spec import PV
    prims = []
    for (P, NN, U, CC, I), mt in zip(load(), (mload, mrock)):
        prims.append(mesh("muatan", P - [PV["bucket"][0], 0, PV["bucket"][1]], NN, mt, CC, I))
    add("muatan", prims)
    P, NN, CC = person()
    lin = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
    add("pekerja", [mesh("pekerja", P, NN, plain("pekerja", (1, 1, 1), .8), lin(CC))])
    g.j["scenes"][0]["nodes"] = kids
    p = os.path.join(outdir, "scene.glb")
    g.save(p)
    print(f"{p}: {os.path.getsize(p) / 1e6:.1f} MB, medan.png {os.path.getsize(os.path.join(outdir, 'medan.png')) / 1e6:.2f} MB")


if __name__ == "__main__":
    main(*sys.argv[1:2])

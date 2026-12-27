"""Latar tambang terbuka untuk penampil: medan bertingkat, bongkah batu, dan langit. python3 -m r9800.scene"""
import os
import sys

import numpy as np

from .bake import fbm, noise, sstep
from .imgio import GLB, jpeg_bytes, png_bytes
from .mesh import unit

C3 = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float)
rng = np.random.default_rng(76)


# ------------------------------------------------------------------ tekstur tanah berulang
def tile_noise(n, f, seed, o=5, g=.55):
    """fbm periodik pada torus: kisi acak berperiode f."""
    y, x = np.mgrid[0:n, 0:n].astype(np.float32) / n
    r = np.random.default_rng(seed)
    out, a, s = np.zeros((n, n), np.float32), 1.0, 0.0
    for _ in range(o):
        T = r.random((f, f), dtype=np.float32)
        u, v = x * f, y * f
        i, j = u.astype(int), v.astype(int)
        tu, tv = u - i, v - j
        tu, tv = tu * tu * (3 - 2 * tu), tv * tv * (3 - 2 * tv)
        i, j = i % f, j % f
        i1, j1 = (i + 1) % f, (j + 1) % f
        out += a * ((T[j, i] * (1 - tu) + T[j, i1] * tu) * (1 - tv) + (T[j1, i] * (1 - tu) + T[j1, i1] * tu) * tv)
        s += a
        a *= g
        f *= 2
    return out / s


def pebbles(n, count, rmin, rmax, seed):
    """Kerikil bulat pada kisi torus; mengembalikan tinggi dan nomor batu."""
    r = np.random.default_rng(seed)
    H, I = np.zeros((n, n), np.float32), np.zeros((n, n), np.int32)
    for k in range(count):
        cx, cy = r.random(2) * n
        R = rmin + (rmax - rmin) * r.random() ** 3
        e, a = .6 + .4 * r.random(), r.random() * np.pi
        m = int(R / e) + 2
        yy, xx = np.mgrid[-m:m + 1, -m:m + 1]
        u, v = xx * np.cos(a) + yy * np.sin(a), (-xx * np.sin(a) + yy * np.cos(a)) / e
        q = 1 - (np.abs(u) ** 2.6 + np.abs(v) ** 2.6) / R ** 2.6
        h = np.where(q > 0, np.clip(q, 0, 1) ** .45 * R * .55, 0)
        Y, X = (yy + int(cy)) % n, (xx + int(cx)) % n
        b = h > H[Y, X]
        H[Y, X] = np.where(b, h, H[Y, X])
        I[Y, X] = np.where(b, k + 1, I[Y, X])
    return H, I


def ground_textures(n=1024):
    H, I = pebbles(n, 3000, 1.0, 13, 3)
    d = tile_noise(n, 6, 5)
    f = tile_noise(n, 48, 6, 4, .7)
    crk = tile_noise(n, 14, 7, 6, .62)
    v = np.random.default_rng(8).random(I.max() + 1).astype(np.float32)
    base = np.array([150, 134, 114], np.float32) / 255 * (.70 + .40 * d + .34 * (crk - .3) + .30 * (f - .5))[..., None]
    tone = v[I][..., None]
    stone = np.array([132, 124, 114], np.float32) / 255 * (.66 + .62 * tone) * (1 + .16 * (f - .5))[..., None]
    w = np.clip(H / 1.6, 0, 1)[..., None]
    col = base * (1 - w) + stone * w
    # bayangan kontak di sekitar kerikil
    s = H.copy()
    for k in (1, 2, 4):
        s = (s + np.roll(s, k, 0) + np.roll(s, -k, 0) + np.roll(s, k, 1) + np.roll(s, -k, 1)) / 5
    col *= np.clip(1 - np.clip(s - H, 0, 3) * .16, .5, 1)[..., None]
    h = H * 1.1 + d * 10 + crk * 9 + f * 2.6
    dx, dy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2
    nn = unit(np.stack([-dx * .8, dy * .8, np.ones_like(dx)], -1))
    u8 = lambda a: np.clip(np.rint(a * 255), 0, 255).astype(np.uint8)
    return u8(col), u8(nn * .5 + .5)


# ------------------------------------------------------------------ medan
def terrain():
    nt = 288
    r = np.r_[np.linspace(0, 30, 31), np.geomspace(31, 330, 120)]
    a = np.linspace(0, 2 * np.pi, nt + 1)
    R, A = np.meshgrid(r, a, indexing="ij")
    x, y = R * np.cos(A), R * np.sin(A)
    P = np.stack([x, y, np.zeros_like(x)], -1).reshape(-1, 3).astype(np.float32)
    # jarak ke dinding pit tidak seragam; satu sisi terbuka jauh
    w = (fbm(P, .012, 3, 200).reshape(R.shape) - .5) * 60 + 26 * np.cos(A - 2.5) + 14 * np.sin(3 * A)
    d = R - (92 + w)
    bench, face = 26.0, 13.0
    k = d / bench
    lev = np.floor(k)
    fr = k - lev
    zz = np.where(d > 0, (lev + sstep(0, .30, fr)) * face, 0)
    zz = np.minimum(zz, face * (4.2 + 1.2 * np.sin(A + 1)))
    n1 = fbm(P, .05, 4, 210).reshape(R.shape) - .5
    n2 = fbm(P, .33, 4, 220).reshape(R.shape) - .5
    flat = sstep(16, 30, R)
    z = zz + n1 * 2.6 * flat + n2 * (.10 + .75 * flat) * sstep(6, 16, R) * .8
    # tanggul tanah rendah di belakang area kerja
    z += 2.2 * np.exp(-((R - 42 - 6 * np.sin(2 * A)) / 4.0) ** 2) * sstep(-.2, .5, np.cos(A - 2.2)) * (1 + n2)
    z = np.where(R < 14, z * 0, z)
    X = np.stack([x, y, z], -1)
    du, dv = np.gradient(X, axis=0), np.gradient(X, axis=1)
    dv[:, 0] = dv[:, -1] = X[:, 1] - X[:, -2]
    N = np.cross(du, dv)
    N[N[..., 2] < 0] *= -1
    N = unit(N + [0, 0, 1e-9])
    # lapisan batuan pada muka jenjang
    st = noise(np.stack([x * .006, y * .006, z * .42 + n1 * 1.4], -1).reshape(-1, 3).astype(np.float32), 1.0, 230).reshape(R.shape)
    steep = sstep(.93, .60, N[..., 2])[..., None]
    lay = np.array([.86, .80, .72]) * (1 - st[..., None]) + np.array([1.16, .98, .78]) * st[..., None]
    pale = np.array([1.0, .97, .93]) * (.86 + .34 * (n1 + .5))[..., None]
    col = pale * (1 - steep) + lay * steep
    ruts = 1 - .16 * sstep(.30, .0, np.abs(np.abs(y) - 3.35) - .75) * (x > -60) * (x < 9) * (.6 + n2 * 1.6)   # bekas track
    col = np.clip(col * ruts[..., None], 0, 1.25) / 1.25
    # tanah datar diproyeksikan dari atas; dinding pit memakai busur x panjang profil agar tekstur tidak tertarik
    sl = np.r_[np.zeros((1, nt + 1)), np.cumsum(np.hypot(np.diff(r)[:, None], np.diff(z, axis=0)), 0)]
    k0 = int(np.searchsorted(r, 58))
    uv = np.stack([x, y], -1) / 6.0
    uvp = np.stack([A * 100, sl], -1) / 6.0
    F = []
    I, J = np.meshgrid(np.arange(len(r) - 1), np.arange(nt), indexing="ij")
    q = lambda i, j: (i * (nt + 1) + j).ravel()
    F = np.concatenate([np.stack([q(I, J), q(I + 1, J), q(I + 1, J + 1)], 1), np.stack([q(I, J), q(I + 1, J + 1), q(I, J + 1)], 1)])
    nv = x.size
    far = F.min(1) // (nt + 1) >= k0
    F[far] += nv
    two = lambda B: np.concatenate([B.reshape(nv, -1)] * 2)
    return two(X), two(N), np.concatenate([uv.reshape(-1, 2), uvp.reshape(-1, 2)]), two(col), F, (r, z)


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


def rocks(height):
    out = []
    lib = [rock(s, 1) for s in range(12)]
    n = 520
    for k in range(n):
        near = k < 210
        R = rng.uniform(13, 34) if near else rng.uniform(34, 90)
        a = rng.uniform(0, 2 * np.pi)
        if near and abs(np.sin(a)) < .35 and np.cos(a) > 0 and R < 26:
            continue
        s = (.05 + .42 * rng.random() ** 5) if near else (.12 + 1.0 * rng.random() ** 4)
        T, N, uv = lib[rng.integers(12)]
        q = unit(rng.normal(size=4))
        w, x, y, z = q
        M = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                      [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
        p = np.array([R * np.cos(a), R * np.sin(a), height(R, a) + s * .15])
        c = np.full(T.shape, .62 + .30 * rng.random())
        out.append((T @ M.T * s + p, N @ M.T, uv * s * 2, c))
    return [np.concatenate([o[i] for o in out]) for i in range(4)]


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


def rock_textures(n=512):
    """Batu pecah: warna lapisan, urat, retak, dan muka kasar."""
    a, b, c = tile_noise(n, 4, 41, 7, .60), tile_noise(n, 9, 42, 6, .62), tile_noise(n, 60, 43, 3, .7)
    y = np.mgrid[0:n, 0:n][0] / n
    lay = .5 + .5 * np.sin((y * 5 + (a - .5) * 2.4) * 2 * np.pi)
    crack = np.exp(-(np.abs(b - .5) / .010) ** 1.2) * np.clip((a - .42) * 6, 0, 1)
    base = np.array([146, 134, 119], np.float32) * (.62 + .55 * a + .22 * (c - .5))[..., None]
    col = base * (1 - .16 * lay)[..., None] + np.array([34, 24, 12], np.float32) * (np.clip((b - .55) * 4, 0, 1) * .6)[..., None]
    col = col * (1 - .55 * crack)[..., None] + np.array([150, 138, 118]) * .22 * np.clip((tile_noise(n, 7, 44, 5) - .5) * 5, 0, 1)[..., None]
    h = a * 34 + b * 16 + c * 5 - crack * 9
    dx, dy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2
    nn = unit(np.stack([-dx * .55, dy * .55, np.ones_like(dx)], -1))
    u8 = lambda q: np.clip(np.rint(q), 0, 255).astype(np.uint8)
    return u8(col), u8((nn * .5 + .5) * 255)


def micro(n=512):
    """Tekstur mikro berulang untuk jarak dekat: RG = kemiringan, B = noda. Dipakai penampil secara triplanar."""
    a, b, c = tile_noise(n, 8, 31, 6, .62), tile_noise(n, 40, 32, 4, .7), tile_noise(n, 5, 33, 7, .66)
    r = np.random.default_rng(34)
    y, x = np.mgrid[0:n, 0:n].astype(np.float32)
    h = b * .55 + a * .35
    for _ in range(150):                      # gores halus acak
        cx, cy, t, L = r.random() * n, r.random() * n, r.normal(0, .5) + (np.pi / 2) * (r.random() < .25), r.uniform(20, 150)
        dx, dy = (x - cx + n / 2) % n - n / 2, (y - cy + n / 2) % n - n / 2
        u, v = dx * np.cos(t) + dy * np.sin(t), -dx * np.sin(t) + dy * np.cos(t)
        h -= np.exp(-(v / .8) ** 2) * np.clip(1 - (u / L) ** 2, 0, 1) * r.uniform(.04, .16)
    H, _ = pebbles(n, 1500, .7, 2.6, 35)       # bintik debu dan pasir
    h += np.minimum(H, 1.4) * .10
    gx, gy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2
    t = .5 + (c - .5) * .9 + (b - .5) * .35 + np.minimum(H, 1.2) * .10
    e = np.stack([.5 + gx * 2.6, .5 + gy * 2.6, t], -1)
    return np.clip(np.rint(e * 255), 0, 255).astype(np.uint8)


def contact(n=(260, 200)):
    """Bayangan kontak mesin di tanah: peta alfa 26 x 20 m dari ambient occlusion."""
    from . import bake, undercarriage
    from .spec import TRACK_Y
    u, pad, fr, _ = undercarriage.build()
    P = [bake.occluder_points(u.P, .05)] + [bake.occluder_points(pad.xf(A, c + np.array([0, s * TRACK_Y, 0])).P, .05) for s in (1, -1) for A, c in fr]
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


# ------------------------------------------------------------------ langit
def sky(w=2048):
    h = w // 2
    v, u = np.mgrid[0:h, 0:w].astype(np.float32)
    el, az = np.pi / 2 - (v + .5) / h * np.pi, (u + .5) / w * 2 * np.pi - np.pi
    D = np.stack([np.cos(az) * np.cos(el), np.sin(el), np.sin(az) * np.cos(el)], -1)
    s = unit(np.array([.50, .60, -.62]))
    m = D @ s
    y = np.maximum(D[..., 1], 0)
    t = (1 - y) ** 4.2
    top, hor = np.array([.27, .40, .58]), np.array([.74, .79, .82])
    col = top + (hor - top) * t[..., None]
    col += np.array([1, .93, .80]) * (np.clip(m, 0, 1)[..., None] ** 24 * .22 + np.clip(m, 0, 1)[..., None] ** 220 * .55)
    # awan kumulus pada lapisan datar
    k = 1 / (y + .22)
    Q = np.stack([D[..., 0] * k, D[..., 2] * k, np.zeros_like(k)], -1).reshape(-1, 3).astype(np.float32)
    n = fbm(Q, 1.05, 6, 300, .55).reshape(h, w)
    n2 = fbm(Q + np.float32([.07 * s[0] * 1.4, .07 * s[2] * 1.4, 0]), 1.05, 6, 300, .55).reshape(h, w)
    cov = sstep(.52, .70, n) * sstep(.03, .22, y)
    lit = np.clip(.93 + (n - n2) * 3.2, .74, 1.05)
    cloud = np.array([1., .985, .96]) * lit[..., None]
    col = col * (1 - .92 * cov[..., None]) + cloud * (.92 * cov[..., None])
    g = sstep(.0, -.05, D[..., 1])[..., None]
    col = col * (1 - g) + np.array([.55, .50, .43]) * g
    return np.clip(np.rint(col * 255), 0, 255).astype(np.uint8)


def main(outdir=None):
    outdir = outdir or os.path.join(os.path.dirname(__file__), "web", "model")
    os.makedirs(outdir, exist_ok=True)
    X, N, uv, col, F, (rr, zz) = terrain()

    def height(R, a):
        j = int(round(a / (2 * np.pi) * (zz.shape[1] - 1))) % zz.shape[1]
        return np.interp(R, rr, zz[:, j])
    T, RN, RU, RC = rocks(height)
    g = GLB("r9800.scene (Python + NumPy)")
    g.j["samplers"] = [dict(magFilter=9729, minFilter=9987, wrapS=10497, wrapT=10497)]
    b, n = ground_textures()
    tb, tn = g.texture(jpeg_bytes(b, 84), "image/jpeg", "tanah"), g.texture(jpeg_bytes(n, 80, sub=False), "image/jpeg", "tanah_normal")
    mat = g.add("materials", dict(name="tanah", pbrMetallicRoughness=dict(baseColorTexture=dict(index=tb), metallicFactor=0, roughnessFactor=.97), normalTexture=dict(index=tn, scale=.9)))
    b, n = rock_textures()
    tb, tn = g.texture(jpeg_bytes(b, 86), "image/jpeg", "batu"), g.texture(jpeg_bytes(n, 84, sub=False), "image/jpeg", "batu_normal")
    mrock = g.add("materials", dict(name="batu", pbrMetallicRoughness=dict(baseColorTexture=dict(index=tb), metallicFactor=0, roughnessFactor=.93), normalTexture=dict(index=tn, scale=1.0)))
    kids = []
    for name, (P, NN, U, CC, I) in dict(medan=(X, N, uv, col, F), batu=(T.reshape(-1, 3), RN.reshape(-1, 3), RU.reshape(-1, 2), RC.reshape(-1, 3), np.arange(len(T) * 3).reshape(-1, 3))).items():
        c8 = np.c_[np.clip(np.rint(CC * 255), 0, 255), np.full(len(CC), 255)].astype(np.uint8)
        pr = dict(attributes=dict(POSITION=g.accessor((P @ C3.T).astype("<f4"), "VEC3", minmax=True), NORMAL=g.accessor((NN @ C3.T).astype("<f4"), "VEC3"),
                                  TEXCOORD_0=g.accessor(U.astype("<f4"), "VEC2"), COLOR_0=g.accessor(c8, "VEC4", normalized=True)),
                  indices=g.accessor(I.astype("<u4").ravel(), "SCALAR", 34963), material=mrock if name == "batu" else mat)
        m = g.add("meshes", dict(name=name, primitives=[pr]))
        kids.append(g.add("nodes", dict(name=name, mesh=m)))
    # muatan bucket: koordinat relatif terhadap pin bucket supaya bisa digantungkan ke simpul `bucket`
    from .bucket import load
    from .spec import PV
    prims = []
    for (P, NN, U, CC, I), mt in zip(load(), (mat, mrock)):
        P = P - [PV["bucket"][0], 0, PV["bucket"][1]]
        c8 = np.c_[np.clip(np.rint(CC * 255), 0, 255), np.full(len(CC), 255)].astype(np.uint8)
        prims.append(dict(attributes=dict(POSITION=g.accessor((P @ C3.T).astype("<f4"), "VEC3", minmax=True), NORMAL=g.accessor((NN @ C3.T).astype("<f4"), "VEC3"),
                          TEXCOORD_0=g.accessor(U.astype("<f4"), "VEC2"), COLOR_0=g.accessor(c8, "VEC4", normalized=True)), indices=g.accessor(I.astype("<u4").ravel(), "SCALAR", 34963), material=mt))
    m = g.add("meshes", dict(name="muatan", primitives=prims))
    kids.append(g.add("nodes", dict(name="muatan", mesh=m)))
    # bayangan kontak
    tc = g.texture(png_bytes(contact()), "image/png", "bayangan_kontak")
    mc = g.add("materials", dict(name="bayangan_kontak", alphaMode="BLEND", pbrMetallicRoughness=dict(baseColorTexture=dict(index=tc), metallicFactor=0, roughnessFactor=1)))
    Q = np.array([(-13, -10, .015), (13, -10, .015), (13, 10, .015), (-13, 10, .015)], float)
    m = g.add("meshes", dict(name="bayangan_kontak", primitives=[dict(attributes=dict(POSITION=g.accessor((Q @ C3.T).astype("<f4"), "VEC3", minmax=True), NORMAL=g.accessor(np.tile(np.float32([0, 1, 0]), (4, 1)), "VEC3"),
        TEXCOORD_0=g.accessor(np.float32([(0, 1), (1, 1), (1, 0), (0, 0)]), "VEC2")), indices=g.accessor(np.array([0, 1, 2, 0, 2, 3], "<u4"), "SCALAR", 34963), material=mc)]))
    kids.append(g.add("nodes", dict(name="bayangan_kontak", mesh=m)))
    P, NN, CC = person()
    lin = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
    c8 = np.c_[np.rint(lin(CC) * 255), np.full(len(CC), 255)].astype(np.uint8)
    m2 = g.add("materials", dict(name="pekerja", pbrMetallicRoughness=dict(metallicFactor=0, roughnessFactor=.8)))
    m = g.add("meshes", dict(name="pekerja", primitives=[dict(attributes=dict(POSITION=g.accessor((P @ C3.T).astype("<f4"), "VEC3", minmax=True),
        NORMAL=g.accessor((NN @ C3.T).astype("<f4"), "VEC3"), COLOR_0=g.accessor(c8, "VEC4", normalized=True)), material=m2)]))
    kids.append(g.add("nodes", dict(name="pekerja", mesh=m)))
    g.j["scenes"][0]["nodes"] = kids
    p = os.path.join(outdir, "scene.glb")
    g.save(p)
    open(os.path.join(outdir, "mikro.png"), "wb").write(png_bytes(micro()))
    q = os.path.join(outdir, "sky.jpg")
    open(q, "wb").write(jpeg_bytes(sky(), 88))
    print(f"{p}: {os.path.getsize(p) / 1e6:.1f} MB, {q}: {os.path.getsize(q) / 1e6:.2f} MB")


if __name__ == "__main__":
    main(*sys.argv[1:2])

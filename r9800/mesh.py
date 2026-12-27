"""Kernel mesh: semua bentuk disimpan sebagai sup segitiga dengan UV dalam meter.

Setiap segitiga membawa nomor chart (pulau UV), material, faktor kerapatan tekstur dan
atribut `W` (1 di sisi tajam) yang dipakai pengecatan untuk menampilkan keausan.
"""
import itertools

import numpy as np

_cid = itertools.count(1)
MATS = ("white dark ugrey cyl chrome rubber steel tooth cast orange red blue amber lamp yellow black louvre inside "
        "grate glass pin redtape padsteel mirror seat green tan zinc trim leather plastic soil decal screen gdust brass weld speckle tread fabric alu scr1 scr2 scr3 net").split()
MID = {n: i for i, n in enumerate(MATS)}


def chart():
    return next(_cid)


class Mesh:
    __slots__ = ("P", "N", "UV", "C", "W", "M", "D")

    def __init__(self, P, N, UV, C, W=None, M=0, D=1.0):
        n = len(P)
        self.P = np.asarray(P, float).reshape(n, 3, 3)
        self.N = np.asarray(N, float).reshape(n, 3, 3)
        self.UV = np.asarray(UV, float).reshape(n, 3, 2)
        self.C = np.broadcast_to(np.asarray(C, np.int64), n).copy()
        self.W = np.zeros((n, 3)) if W is None else np.broadcast_to(np.asarray(W, float), (n, 3)).copy()
        self.M = np.broadcast_to(np.asarray(M, np.int32), n).copy()
        self.D = np.broadcast_to(np.asarray(D, float), n).copy()

    def __len__(self):
        return len(self.P)

    def copy(self):
        return Mesh(self.P.copy(), self.N.copy(), self.UV.copy(), self.C, self.W, self.M, self.D)

    def recharted(self):
        """Salinan dengan nomor chart baru supaya bagian kembar mendapat cat sendiri."""
        m = self.copy()
        u, inv = np.unique(m.C, return_inverse=True)
        m.C = np.array([chart() for _ in u], np.int64)[inv]
        return m

    def xf(self, A=None, t=(0, 0, 0)):
        """Transformasi affine; cermin ditangani dengan membalik urutan titik."""
        m = self.copy()
        if A is not None:
            A = np.asarray(A, float)
            m.P = m.P @ A.T
            m.N = m.N @ np.linalg.inv(A)
            m.N /= np.maximum(np.linalg.norm(m.N, axis=2, keepdims=True), 1e-12)
            if np.linalg.det(A) < 0:
                m.P, m.N, m.UV, m.W = (x[:, ::-1] for x in (m.P, m.N, m.UV, m.W))
        m.P = m.P + np.asarray(t, float)
        return m

    def mirror_y(self):
        m = self.recharted().xf(np.diag([1, -1, 1]))
        lab = np.isin(m.M, [MID["decal"], MID["screen"]])       # label: balik u di dalam petaknya supaya tetap terbaca
        u = m.UV[..., 0]
        u[~lab] *= -1
        for c in np.unique(m.C[lab]):
            f = m.C == c
            u[f] = u[f].min() + u[f].max() - u[f]
        return m

    def dens(self, k):
        self.D = self.D * k
        return self

    def warp(self, fn):
        self.P = fn(self.P.reshape(-1, 3)).reshape(-1, 3, 3)
        return self


def cat(*ms):
    ms = [m for m in _flat(ms) if m is not None and len(m)]
    r = Mesh.__new__(Mesh)
    for k in Mesh.__slots__:
        setattr(r, k, np.concatenate([getattr(m, k) for m in ms]))
    return r


def _flat(x):
    for i in x:
        if isinstance(i, (list, tuple)):
            yield from _flat(i)
        else:
            yield i


def unit(v):
    v = np.asarray(v, float)
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def rot(axis, deg):
    a = np.radians(deg)
    x, y, z = unit(axis)
    K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K


# ------------------------------------------------------------------ poligon 2D
def area2(P):
    x, y = np.asarray(P, float).T
    return .5 * np.sum(x * np.roll(y, -1) - y * np.roll(x, -1))


def ccw(P):
    P = np.asarray(P, float)
    return P if area2(P) > 0 else P[::-1]


def fillet(P, r, n=4):
    """Bulatkan sudut poligon tertutup; r boleh daftar per titik."""
    P = np.asarray(P, float)
    m = len(P)
    r = np.broadcast_to(np.asarray(r, float), m)
    out = []
    for i in range(m):
        a, b, c = P[i - 1], P[i], P[(i + 1) % m]
        u, v = unit(a - b), unit(c - b)
        cs = np.clip(u @ v, -1, 1)
        ang = np.arccos(cs)
        if r[i] <= 0 or ang > np.pi - .02:
            out.append(b)
            continue
        d = min(r[i] / np.tan(ang / 2), .49 * np.linalg.norm(a - b), .49 * np.linalg.norm(c - b))
        rr = d * np.tan(ang / 2)
        ctr = b + unit(u + v) * rr / np.sin(ang / 2)
        p0, p1 = b + u * d - ctr, b + v * d - ctr
        t0 = np.arctan2(p0[1], p0[0])
        dt = (np.arctan2(p1[1], p1[0]) - t0 + np.pi) % (2 * np.pi) - np.pi
        for k in range(n + 1):
            t = t0 + dt * k / n
            out.append(ctr + rr * np.array([np.cos(t), np.sin(t)]))
    return np.array(out)


def rect(x0, y0, x1, y1, r=0, n=3):
    P = np.array([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], float)
    return fillet(ccw(P), r, n) if r > 0 else ccw(P)


def circle(c, r, n=24, a0=0):
    t = np.radians(a0) + np.arange(n) * 2 * np.pi / n
    return np.c_[c[0] + r * np.cos(t), c[1] + r * np.sin(t)]


def offset(P, d):
    """Geser poligon CCW ke dalam sejauh d (miter dibatasi)."""
    e = unit(np.roll(P, -1, 0) - P)
    n = np.c_[-e[:, 1], e[:, 0]]
    a, b = np.roll(n, 1, 0), n
    m = a + b
    k = 2 / np.maximum((m * m).sum(1), .5)
    return P + m * (k * d)[:, None]


def smooth_curve(P, n):
    """Contoh ulang polyline menurut panjang busur."""
    P = np.asarray(P, float)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    t = np.linspace(0, s[-1], n)
    return np.stack([np.interp(t, s, P[:, i]) for i in range(P.shape[1])], 1)


def earclip(P, holes=()):
    """Triangulasi poligon CCW berlubang. Mengembalikan (titik, indeks)."""
    pts = [tuple(p) for p in ccw(P)]
    hs = [ccw(h)[::-1] for h in holes]
    hs.sort(key=lambda h: -h[:, 0].max())
    for h in hs:
        k = int(h[:, 0].argmax())
        q = h[k]
        A = np.array(pts)
        B = np.roll(A, -1, 0)
        best = None
        # titik terlihat terdekat: uji semua kandidat terhadap semua sisi
        HA, HB = h, np.roll(h, -1, 0)
        for i in np.argsort(((A - q) ** 2).sum(1)):
            p = A[i]
            if not _cross(p, q, A, B).any() and not _cross(p, q, HA, HB).any():
                a, c = A[i - 1], A[(i + 1) % len(A)]
                if _incone(a, p, c, q):
                    best = i
                    break
        assert best is not None, "lubang tidak bisa dijembatani"
        ring = [tuple(x) for x in np.roll(h, -k, 0)]
        pts = pts[:best + 1] + ring + [ring[0], pts[best]] + pts[best + 1:]
    V = np.array(pts)
    idx = list(range(len(V)))
    tri = []
    guard = 0
    while len(idx) > 3 and guard < 20000:
        n = len(idx)
        I = np.array(idx)
        A, B, C = V[np.roll(I, 1)], V[I], V[np.roll(I, -1)]
        cr = (B[:, 0] - A[:, 0]) * (C[:, 1] - A[:, 1]) - (B[:, 1] - A[:, 1]) * (C[:, 0] - A[:, 0])
        ang = cr / np.maximum(np.linalg.norm(B - A, axis=1) * np.linalg.norm(C - B, axis=1), 1e-15)
        reflex = V[I[cr <= 1e-12]]
        done = False
        for i in np.argsort(-ang):
            if cr[i] <= 1e-14:
                break
            a, b, c = A[i], B[i], C[i]
            if len(reflex):
                d1 = (b[0] - a[0]) * (reflex[:, 1] - a[1]) - (b[1] - a[1]) * (reflex[:, 0] - a[0])
                d2 = (c[0] - b[0]) * (reflex[:, 1] - b[1]) - (c[1] - b[1]) * (reflex[:, 0] - b[0])
                d3 = (a[0] - c[0]) * (reflex[:, 1] - c[1]) - (a[1] - c[1]) * (reflex[:, 0] - c[0])
                ins = (d1 >= -1e-12) & (d2 >= -1e-12) & (d3 >= -1e-12)
                same = ((np.abs(reflex - a).sum(1) < 1e-9) | (np.abs(reflex - b).sum(1) < 1e-9)
                        | (np.abs(reflex - c).sum(1) < 1e-9))
                if (ins & ~same).any():
                    continue
            tri.append((idx[i - 1], idx[i], idx[(i + 1) % n]))
            idx.pop(i)
            done = True
            break
        if not done:  # segitiga gepeng: buang titik yang nyaris segaris
            i = int(np.argmin(np.abs(cr)))
            idx.pop(i)
        guard += 1
    if len(idx) == 3:
        tri.append(tuple(idx))
    return V, np.array(tri, int).reshape(-1, 3)


def _cross(p, q, A, B):
    d = q - p
    e = B - A
    den = d[0] * e[:, 1] - d[1] * e[:, 0]
    den = np.where(np.abs(den) < 1e-15, 1e-15, den)
    w = A - p
    t = (w[:, 0] * e[:, 1] - w[:, 1] * e[:, 0]) / den
    u = (w[:, 0] * d[1] - w[:, 1] * d[0]) / den
    return (t > 1e-7) & (t < 1 - 1e-7) & (u > -1e-9) & (u < 1 + 1e-9)


def _incone(a, p, c, q):
    f = lambda u, v, w: (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0])
    if f(a, p, c) >= 0:
        return f(p, q, a) > 0 and f(p, c, q) > 0
    return not (f(p, q, c) >= 0 and f(p, a, q) >= 0)


# ------------------------------------------------------------------ kerangka bidang
FR = {  # kolom: arah a, arah b, arah c (dalam sumbu mesin); a x b = c atau dibalik otomatis
    "xz": np.array([[1, 0, 0], [0, 0, 1], [0, 1, 0]], float).T,  # poligon tampak samping, ekstrusi y
    "yz": np.array([[0, 1, 0], [0, 0, 1], [1, 0, 0]], float).T,  # poligon tampak depan, ekstrusi x
    "xy": np.array([[1, 0, 0], [0, 1, 0], [0, 0, 1]], float).T,  # denah, ekstrusi z
}


def prism(poly, h0, h1, frame="xz", bevel=0.0, holes=(), mat="white", smooth=38, dens=1.0, caps=(True, True),
          capdens=(1, 1), sides=True, sidemat=None):
    """Pelat ekstrusi dengan sisi di-chamfer; normal chamfer diinterpolasi sehingga tampak membulat."""
    F = FR[frame] if isinstance(frame, str) else np.asarray(frame, float)
    flip = np.linalg.det(F) < 0
    m = MID[mat]
    sm = MID[sidemat] if sidemat else m
    if h1 < h0:
        h0, h1 = h1, h0
    rings = [ccw(poly)] + [ccw(h)[::-1] for h in holes]
    b = min(bevel, .45 * (h1 - h0))
    ins = [offset(r, b) if b > 0 else r for r in rings]
    out = []

    def emit(P, N, UV, C, W, mm, d):
        P = np.asarray(P, float) @ F.T
        N = np.asarray(N, float) @ F.T
        UV = np.asarray(UV, float)
        W = np.zeros(P.shape[:2]) if W is None else np.asarray(W, float)
        if flip:
            P, N, UV, W = P[:, ::-1], N[:, ::-1], UV[:, ::-1], W[:, ::-1]
        out.append(Mesh(P, N, UV, C, W, mm, d))

    V, T = earclip(ins[0], ins[1:])
    capc = []
    for s, h, use, cd in ((1, h1, caps[1], capdens[1]), (-1, h0, caps[0], capdens[0])):
        c = chart()
        capc.append(c)
        if not use:
            continue
        TT = T if s > 0 else T[:, ::-1]
        P3 = np.c_[V, np.full(len(V), h)][TT]
        N3 = np.broadcast_to([0, 0, s], P3.shape)
        emit(P3, N3, V[TT] * [s, 1], c, None, m, dens * cd)
    for r, q in zip(rings, ins):
        n = len(r)
        e = np.roll(r, -1, 0) - r
        L = np.linalg.norm(e, axis=1)
        en = np.c_[e[:, 1], -e[:, 0]] / np.maximum(L, 1e-12)[:, None]
        prv = np.roll(en, 1, 0)
        cosang = (prv * en).sum(1)
        soft = cosang > np.cos(np.radians(smooth))
        vn = unit(prv * np.roll(L, 1)[:, None] + en * L[:, None])
        n0 = np.where(soft[:, None], vn, en)
        n1 = np.where(np.roll(soft, -1)[:, None], np.roll(vn, -1, 0), en)
        R1, Q1 = np.roll(r, -1, 0), np.roll(q, -1, 0)
        keep = L > 1e-9
        z = lambda A, h: np.c_[A, np.full(len(A), h)]
        if b > 0:
            for s, h, hb, use, c, cd in ((1, h1, h1 - b, caps[1], capc[0], capdens[1]),
                                         (-1, h0, h0 + b, caps[0], capc[1], capdens[0])):
                if not use:
                    continue
                cn = np.tile([0, 0, s], (n, 1)).astype(float)
                out2 = r + (r - q) * .41
                out21 = np.roll(out2, -1, 0)
                a, bb, cc, dd = z(q, h), z(r, hb), z(R1, hb), z(Q1, h)
                na, nb, nc = cn, np.c_[n0, np.zeros(n)], np.c_[n1, np.zeros(n)]
                t1 = [np.stack([a, bb, cc], 1), np.stack([na, nb, nc], 1), np.stack([q, out2, out21], 1), [.5, 1, 1]]
                t2 = [np.stack([a, cc, dd], 1), np.stack([na, nc, na], 1), np.stack([q, out21, Q1], 1), [.5, 1, .5]]
                for PP, NN, UU, WW in (t1, t2):
                    PP, NN, UU = PP[keep], NN[keep], UU[keep]
                    WW = np.tile(WW, (len(PP), 1))
                    if s < 0:
                        PP, NN, UU, WW = PP[:, ::-1], NN[:, ::-1], UU[:, ::-1], WW[:, ::-1]
                    emit(PP, NN, UU * [s, 1], c, WW, m, dens * cd)
        if not sides:
            continue
        lo, hi = h0 + (b if caps[0] else 0), h1 - (b if caps[1] else 0)
        # potong chart di sudut tajam
        start = int(np.argmin(soft)) if not soft.all() else 0
        cid = np.zeros(n, np.int64)
        U0 = np.zeros(n)
        cur = chart()
        acc = 0.0
        for k in range(n):
            i = (start + k) % n
            if k and (not soft[i] or acc > 9):
                cur = chart()
                acc = 0.0
            cid[i] = cur
            U0[i] = acc
            acc += L[i]
        A, B_, C_, D_ = z(r, lo), z(R1, lo), z(R1, hi), z(r, hi)
        na, nb = np.c_[n0, np.zeros(n)], np.c_[n1, np.zeros(n)]
        ua, ub = np.c_[U0, np.full(n, lo)], np.c_[U0 + L, np.full(n, lo)]
        uc, ud = np.c_[U0 + L, np.full(n, hi)], np.c_[U0, np.full(n, hi)]
        for PP, NN, UU in ((np.stack([A, B_, C_], 1), np.stack([na, nb, nb], 1), np.stack([ua, ub, uc], 1)),
                           (np.stack([A, C_, D_], 1), np.stack([na, nb, na], 1), np.stack([ua, uc, ud], 1))):
            k3 = keep
            PP, NN, UU = PP[k3] @ F.T, NN[k3] @ F.T, UU[k3]
            if flip:
                PP, NN, UU = PP[:, ::-1], NN[:, ::-1], UU[:, ::-1]
            out.append(Mesh(PP, NN, UU, cid[k3], None, sm, dens))
    return cat(out)


def box(x0, x1, y0, y1, z0, z1, bevel=.01, mat="white", dens=1.0, r=None):
    """Kotak dengan semua rusuk di-chamfer."""
    x0, x1 = sorted((x0, x1))
    y0, y1 = sorted((y0, y1))
    z0, z1 = sorted((z0, z1))
    d = [x1 - x0, y1 - y0, z1 - z0]
    b = min(bevel, .45 * min(d))
    if bevel <= 0:
        P = rect(x0, z0, x1, z1)
        return prism(P, y0, y1, "xz", 0, mat=mat, dens=dens)
    if d[1] <= min(d[0], d[2]):
        return prism(rect(x0, z0, x1, z1, r or b, 1 if r is None else 4), y0, y1, "xz", b, mat=mat, dens=dens)
    if d[0] <= d[2]:
        return prism(rect(y0, z0, y1, z1, r or b, 1 if r is None else 4), x0, x1, "yz", b, mat=mat, dens=dens)
    return prism(rect(x0, y0, x1, y1, r or b, 1 if r is None else 4), z0, z1, "xy", b, mat=mat, dens=dens)


def frame_from(axis, up=(0, 0, 1)):
    c = unit(axis)
    u = np.asarray(up, float)
    if abs(c @ unit(u)) > .95:
        u = np.array([1., 0, 0]) if abs(c[0]) < .9 else np.array([0, 1., 0])
    a = unit(np.cross(u, c))
    return np.stack([a, np.cross(c, a), c], 1)


def lathe(prof, center=(0, 0, 0), axis=(0, 1, 0), seg=32, mat="cast", dens=1.0, smooth=40, mats=None, arc=360, a0=0):
    """Benda putar. prof: [(r, h), ...] urut sehingga normal ke kanan arah jalan (h naik = luar)."""
    prof = np.asarray(prof, float)
    F = frame_from(axis)
    closed = arc >= 360
    th = np.radians(a0) + np.radians(arc) * np.arange(seg + 1) / seg
    cs, sn = np.cos(th), np.sin(th)
    d = np.diff(prof, axis=0)
    L = np.linalg.norm(d, axis=1)
    en = np.c_[d[:, 1], -d[:, 0]] / np.maximum(L, 1e-12)[:, None]
    out = []
    i = 0
    n = len(d)
    soft = np.r_[False, (en[1:] * en[:-1]).sum(1) > np.cos(np.radians(smooth)), False]
    vn = np.zeros((n + 1, 2))
    vn[1:-1] = unit(en[:-1] * L[:-1, None] + en[1:] * L[1:, None])
    while i < n:
        j = i + 1
        while j < n and soft[j]:
            j += 1
        c = chart()
        flat = np.abs(en[i:j, 1]).min() > .8
        rm = max(prof[i:j + 1, 0].mean(), 1e-6)
        v = 0.0
        for k in range(i, j):
            (r0, h0), (r1, h1) = prof[k], prof[k + 1]
            na = vn[k] if (k > i) else en[k]
            nb = vn[k + 1] if (k + 1 < j) else en[k]
            m = MID[mats[k]] if mats else MID[mat]
            a, b = slice(0, seg), slice(1, seg + 1)

            def pt(r, h, s):
                return np.c_[r * cs[s], r * sn[s], np.full(seg, h)]

            def nr(q, s):
                return np.c_[q[0] * cs[s], q[0] * sn[s], np.full(seg, q[1])]

            def uv(r, vv, s):
                if flat:
                    sg = np.sign(en[k, 1])
                    return np.c_[r * cs[s] * sg, r * sn[s]]
                return np.c_[th[s] * rm, np.full(seg, vv)]

            quad = [(pt(r0, h0, a), nr(na, a), uv(r0, v, a)), (pt(r0, h0, b), nr(na, b), uv(r0, v, b)),
                    (pt(r1, h1, b), nr(nb, b), uv(r1, v + L[k], b)), (pt(r1, h1, a), nr(nb, a), uv(r1, v + L[k], a))]
            for t in ((0, 1, 2), (0, 2, 3)):
                if (t == (0, 1, 2) and r0 < 1e-9) or (t == (0, 2, 3) and r1 < 1e-9):
                    continue
                P = np.stack([quad[q][0] for q in t], 1)
                N = np.stack([quad[q][1] for q in t], 1)
                U = np.stack([quad[q][2] for q in t], 1)
                out.append(Mesh(P @ F.T, N @ F.T, U, c, None, m, dens))
            v += L[k]
        i = j
    return cat(out).xf(t=center)


def cyl(p0, p1, r, seg=20, mat="cast", bevel=.006, dens=1.0, r1=None, caps=True):
    """Silinder bertutup dari p0 ke p1."""
    p0, p1 = np.asarray(p0, float), np.asarray(p1, float)
    H = np.linalg.norm(p1 - p0)
    r1 = r if r1 is None else r1
    b = min(bevel, .45 * H, .45 * r)
    pr = [(0, 0), (r - b, 0), (r, b), (r1, H - b), (r1 - b, H), (0, H)] if caps else [(r, 0), (r1, H)]
    return lathe(pr, p0, p1 - p0, seg, mat, dens, smooth=60 if caps else 40)


def tube(path, r, seg=8, mat="dark", closed=False, caps=True, dens=1.0, bend=0.0, nb=4):
    """Sapuan lingkaran sepanjang polyline 3D; bend = radius tekukan."""
    P = np.asarray(path, float)
    if bend > 0:
        P = fillet3(P, bend, nb)
    keep = np.r_[True, np.linalg.norm(np.diff(P, axis=0), axis=1) > 1e-6]
    P = P[keep]
    n = len(P)
    if closed:
        P = np.concatenate([P, P[:1]])
        n += 1
    d = unit(np.diff(P, axis=0))
    t = unit(np.concatenate([d[:1], d[:-1] + d[1:], d[-1:]]))
    if closed:
        t[0] = t[-1] = unit(d[0] + d[-1])
    a = frame_from(t[0])[:, 0]
    A = [a]
    for i in range(1, n):  # angkut paralel dengan rotasi minimal
        u, v = t[i - 1], t[i]
        k = np.cross(u, v)
        c = u @ v
        a = A[-1]
        if np.linalg.norm(k) > 1e-9 and c > -.999:
            a = a * c + np.cross(k, a) + k * (k @ a) / (1 + c)
        A.append(unit(a - (a @ v) * v))
    A = np.array(A)
    B = np.cross(t, A)
    th = 2 * np.pi * np.arange(seg + 1) / seg
    ring = A[:, None] * np.cos(th)[None, :, None] + B[:, None] * np.sin(th)[None, :, None]
    # miter: regangkan cincin di sudut supaya diameter pipa tetap
    dd = np.concatenate([d[:1] * 0, d[1:] - d[:-1], d[:1] * 0])
    if closed:
        dd[0] = dd[-1] = d[0] - d[-1]
    half = np.linalg.norm(dd, axis=1) / 2
    e = unit(dd)
    st = np.minimum(1 / np.sqrt(np.maximum(1 - half ** 2, .2)), 1.6) - 1
    X = P[:, None] + r * (ring + (ring * e[:, None]).sum(-1, keepdims=True) * e[:, None] * st[:, None, None])
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    UV = np.stack(np.broadcast_arrays(th[None, :] * r, s[:, None]), -1)
    m = grid(X, ring, UV, mat, dens, split=8.0)
    if caps and not closed:
        for i, sg in ((0, -1), (-1, 1)):
            m = cat(m, _disc(P[i], t[i] * sg, r, seg, mat, dens))
    return m


def _disc(c, n, r, seg, mat, dens=1.0):
    F = frame_from(n)
    th = 2 * np.pi * np.arange(seg) / seg
    R = np.c_[np.cos(th), np.sin(th), np.zeros(seg)] * r
    R1 = np.roll(R, -1, 0)
    P = np.stack([np.zeros_like(R), R, R1], 1)
    N = np.broadcast_to([0, 0, 1.], P.shape)
    return Mesh(P @ F.T + np.asarray(c), N @ F.T, P[:, :, :2], chart(), None, MID[mat], dens)


def fillet3(P, r, n=4):
    out = [P[0]]
    r = np.broadcast_to(np.asarray(r, float), len(P))
    for i in range(1, len(P) - 1):
        a, b, c = P[i - 1], P[i], P[i + 1]
        u, v = a - b, c - b
        lu, lv = np.linalg.norm(u), np.linalg.norm(v)
        u, v = u / lu, v / lv
        ang = np.arccos(np.clip(u @ v, -1, 1))
        if ang > np.pi - .02:
            out.append(b)
            continue
        d = min(r[i] / np.tan(ang / 2), .48 * lu, .48 * lv)
        p0, p1 = b + u * d, b + v * d
        for k in range(n + 1):
            s = k / n
            # busur lingkaran didekati Bezier rasional
            w = np.sin(ang / 2)
            den = (1 - s) ** 2 + 2 * s * (1 - s) * w + s * s
            out.append(((1 - s) ** 2 * p0 + 2 * s * (1 - s) * w * b + s * s * p1) / den)
    out.append(P[-1])
    return np.array(out)


def grid(X, N, UV, mat, dens=1.0, split=None, wear=None):
    """Kisi (nu, nv, 3) menjadi mesh; normal ke arah N."""
    nu, nv = X.shape[:2]
    q = lambda A: (A[:-1, :-1], A[1:, :-1], A[1:, 1:], A[:-1, 1:])
    p, m, u = q(X), q(N), q(UV)
    f = np.cross(p[1] - p[0], p[3] - p[0])
    sgn = np.sign((f * (m[0] + m[1] + m[2] + m[3])).sum(-1).sum())
    o = ((0, 1, 2), (0, 2, 3)) if sgn >= 0 else ((0, 2, 1), (0, 3, 2))
    c = np.full((nu - 1, nv - 1), chart(), np.int64)
    if split:
        s = UV[:-1, 0, 1]
        k = ((s - s[0]) // split).astype(int)
        for z in range(1, k.max() + 1):
            c[k == z] = chart()
    out = []
    for t in o:
        w = None
        if wear is not None:
            ww = q(wear)
            w = np.stack([ww[i] for i in t], 2).reshape(-1, 3)
        out.append(Mesh(np.stack([p[i] for i in t], 2).reshape(-1, 3, 3), np.stack([m[i] for i in t], 2).reshape(-1, 3, 3),
                        np.stack([u[i] for i in t], 2).reshape(-1, 3, 2), c.reshape(-1), w, MID[mat], dens))
    r = cat(out)
    e = np.cross(r.P[:, 1] - r.P[:, 0], r.P[:, 2] - r.P[:, 0])
    ok = np.linalg.norm(e, axis=1) > 1e-10
    return take(r, ok)


def take(m, ok):
    r = Mesh.__new__(Mesh)
    for k in Mesh.__slots__:
        setattr(r, k, getattr(m, k)[ok])
    return r


def surf(X, mat, dens=1.0, flip=False, split=None):
    """Permukaan halus dari kisi titik; normal dan UV dihitung sendiri."""
    X = np.asarray(X, float)
    du, dv = np.gradient(X, axis=0), np.gradient(X, axis=1)
    N = unit(np.cross(du, dv))
    if flip:
        N = -N
    lu = np.linalg.norm(np.diff(X, axis=0), axis=2).mean(1)
    lv = np.linalg.norm(np.diff(X, axis=1), axis=2).mean(0)
    U = np.r_[0, np.cumsum(lu)]
    V = np.r_[0, np.cumsum(lv)]
    UV = np.stack(np.meshgrid(V, U), -1)
    return grid(X, N, UV, mat, dens, split)


def girder(top, bot, w, mat="white", bevel=.02, dens=1.0, ends=(True, True), wear=True):
    """Balok kotak las: kurva atas/bawah (n,2) di bidang xz dan setengah lebar w(n)."""
    top, bot = np.asarray(top, float), np.asarray(bot, float)
    n = len(top)
    w = np.broadcast_to(np.asarray(w, float), n)
    d = unit(top - bot)
    b = bevel
    out = []
    V3 = lambda q, y: np.c_[q[:, 0], y, q[:, 1]]
    ti, bi = top - d * b, bot + d * b
    # sisi kiri/kanan: chart planar
    sl = lambda A: np.r_[0, np.cumsum(np.linalg.norm(np.diff(A, axis=0), axis=1))]
    for s in (1, -1):
        X = np.stack([V3(bi, s * w), V3(ti, s * w)], 1)
        slope = np.gradient(w, (top + bot)[:, 0] / 2 + 1e-9 * np.arange(n))
        N0 = unit(np.c_[-slope, np.full(n, s * 1.0), np.zeros(n)] * [s, 1, 1])
        N = np.stack([N0, N0], 1)
        UV = np.stack([bi * [s, 1], ti * [s, 1]], 1)
        out.append(grid(X, N, UV, mat, dens))
    for A, sg in ((top, 1), (bot, -1)):
        t = unit(np.gradient(A, axis=0))
        nn = np.c_[-t[:, 1], np.zeros(n), t[:, 0]]
        if ((nn[:, [0, 2]] * d).sum(1) * sg).sum() < 0:
            nn = -nn
        u = sl(A)
        wi = w - b
        X = np.stack([V3(A, -wi), V3(A, wi)], 1)
        out.append(grid(X, np.stack([nn, nn], 1), np.stack([np.c_[-wi, u], np.c_[wi, u]], 1), mat, dens, split=9.0))
        inn = A - d * b * sg
        for s in (1, -1):
            X = np.stack([V3(A, s * wi), V3(inn, s * w)], 1)
            sn = np.tile([0, s, 0.], (n, 1))
            m = grid(X, np.stack([nn, sn], 1), np.stack([np.c_[np.zeros(n), u], np.c_[np.full(n, 1.41 * b), u]], 1), mat,
                     dens, split=9.0, wear=np.ones((n, 2)))
            out.append(m)
    for e, k, k2 in ((0, 0, 1), (1, -1, -2)):
        if ends[e]:
            a, c = top[k], bot[k]
            if np.linalg.norm(a - c) < .03:
                continue
            nrm = unit((top[k] + bot[k]) - (top[k2] + bot[k2]))
            F = np.stack([[0, 1, 0], [unit(a - c)[0], 0, unit(a - c)[1]], [nrm[0], 0, nrm[1]]], 1)
            H = np.linalg.norm(a - c)
            org = np.array([c[0], 0, c[1]])
            out.append(prism(rect(-w[k], 0, w[k], H, .01, 1), -.02, 0, F, 0, mat=mat, dens=dens, caps=(False, True),
                             sides=False).xf(t=org))
    return cat(out)


def bolts(center, axis, R, n, r=.022, h=.02, mat="pin", a0=0, seg=6, dens=.6):
    """Lingkaran kepala baut heksagon."""
    F = frame_from(axis)
    out = []
    base = lathe([(r, 0), (r, h * .8), (r * .8, h), (0, h)], (0, 0, 0), (0, 0, 1), seg, mat, dens, smooth=1)
    for k in range(n):
        t = np.radians(a0) + 2 * np.pi * k / n
        c = F @ np.array([R * np.cos(t), R * np.sin(t), 0])
        out.append(base.recharted().xf(F, np.asarray(center) + c))
    return cat(out)

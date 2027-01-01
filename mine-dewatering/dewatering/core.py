"""Mesh core: numpy geometry with real-scale UVs, turned into Blender meshes at the end.

Everything is in metres. A Part is plain data (vertices, quads/tris, UVs in metres,
material id, UV island id, smoothing angle), so parts can be moved, mirrored, arrayed and
joined cheaply. `to_mesh` packs the islands, computes weighted normals and builds the
bpy mesh. No modifiers, no shader nodes.
"""
import math
from functools import lru_cache

import bpy                                              # first: makes mathutils importable
import numpy as np
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt

TAU = 2.0 * math.pi
EPS = 1e-9

# --------------------------------------------------------------------------- materials
_MATS = []
_MAT_ID = {}


def mat_id(name):
    """Global id of a material slot name."""
    if name not in _MAT_ID:
        _MAT_ID[name] = len(_MATS)
        _MATS.append(name)
    return _MAT_ID[name]


def mat_name(i):
    return _MATS[i]


# --------------------------------------------------------------------------- part
class Part:
    """V (n,3) | F (m,4) with -1 as 4th index for triangles | UV (m,4,2) metres |
    M material id | I island id | A smoothing angle in degrees."""

    __slots__ = ("V", "F", "UV", "M", "I", "A")

    def __init__(self, V, F, UV, M, I, A):
        self.V = np.asarray(V, float).reshape(-1, 3)
        self.F = np.asarray(F, np.int64).reshape(-1, 4)
        self.UV = np.asarray(UV, float).reshape(-1, 4, 2)
        m = len(self.F)
        self.M = np.broadcast_to(np.asarray(M, np.int32), (m,)).copy()
        self.I = np.broadcast_to(np.asarray(I, np.int64), (m,)).copy()
        self.A = np.broadcast_to(np.asarray(A, float), (m,)).copy()

    # -- copies and transforms (all return new parts) ------------------------------
    def copy(self):
        return Part(self.V.copy(), self.F.copy(), self.UV.copy(), self.M, self.I, self.A)

    def move(self, x=0.0, y=0.0, z=0.0):
        p = self.copy()
        p.V += (x, y, z)
        return p

    def xf(self, R=None, t=(0, 0, 0)):
        p = self.copy()
        if R is not None:
            p.V = p.V @ np.asarray(R, float).T
        p.V += t
        return p

    def rx(self, deg):
        return self.xf(rot_x(deg))

    def ry(self, deg):
        return self.xf(rot_y(deg))

    def rz(self, deg):
        return self.xf(rot_z(deg))

    def flip(self):
        """Reverse the winding."""
        p = self.copy()
        tri = p.F[:, 3] < 0
        f, uv = p.F.copy(), p.UV.copy()
        q = ~tri
        f[q] = p.F[q][:, [0, 3, 2, 1]]
        uv[q] = p.UV[q][:, [0, 3, 2, 1]]
        f[tri] = p.F[tri][:, [0, 2, 1, 3]]
        uv[tri] = p.UV[tri][:, [0, 2, 1, 3]]
        p.F, p.UV = f, uv
        return p

    def mirror(self, axis):
        p = self.copy()
        p.V[:, "xyz".index(axis)] *= -1
        p.UV[:, :, 0] *= -1
        return p.flip()

    def scale(self, s):
        p = self.copy()
        p.V *= s
        p.UV *= s
        return p

    def paint(self, mat):
        p = self.copy()
        p.M[:] = mat_id(mat)
        return p

    def smooth(self, deg):
        p = self.copy()
        p.A[:] = deg
        return p

    def __add__(self, other):
        return join([self, other])

    # -- measurements --------------------------------------------------------------
    def bounds(self):
        return self.V.min(0), self.V.max(0)

    def tris(self):
        return int(len(self.F) + (self.F[:, 3] >= 0).sum())

    def volume(self):
        t = triangles(self.F)
        a, b, c = self.V[t[:, 0]], self.V[t[:, 1]], self.V[t[:, 2]]
        return float(np.einsum("ij,ij->", a, np.cross(b, c)) / 6.0)

    def outward(self):
        """For closed shells: make the normals point outwards."""
        return self if self.volume() >= 0 else self.flip()


def triangles(F):
    q = F[:, 3] >= 0
    return np.vstack([F[:, :3], F[q][:, [0, 2, 3]]])


def join(parts):
    parts = [p for p in flatten(parts) if p is not None and len(p.F)]
    if not parts:
        return Part(np.zeros((0, 3)), np.zeros((0, 4)), np.zeros((0, 4, 2)), 0, 0, 30)
    V, F, I = [], [], []
    nv = ni = 0
    for p in parts:
        f = p.F.copy()
        f[f >= 0] += nv
        V.append(p.V)
        F.append(f)
        I.append(p.I + ni)
        nv += len(p.V)
        ni += int(p.I.max()) + 1
    return Part(np.vstack(V), np.vstack(F), np.vstack([p.UV for p in parts]),
                np.concatenate([p.M for p in parts]), np.concatenate(I),
                np.concatenate([p.A for p in parts]))


def flatten(x):
    if isinstance(x, Part) or x is None:
        return [x]
    out = []
    for y in x:
        out.extend(flatten(y))
    return out


# --------------------------------------------------------------------------- matrices
def rot_x(d):
    c, s = math.cos(math.radians(d)), math.sin(math.radians(d))
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])


def rot_y(d):
    c, s = math.cos(math.radians(d)), math.sin(math.radians(d))
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])


def rot_z(d):
    c, s = math.cos(math.radians(d)), math.sin(math.radians(d))
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])


def unit(v):
    v = np.asarray(v, float)
    return v / max(np.linalg.norm(v), 1e-15)


def frame_x(direction, up=(0, 0, 1)):
    """Rotation whose local +X points along `direction`, local +Z as close to `up` as possible."""
    x = unit(direction)
    up = np.asarray(up, float)
    if abs(np.dot(x, up)) > 0.999:
        up = np.array([0.0, 1.0, 0.0]) if abs(x[1]) < 0.9 else np.array([1.0, 0.0, 0.0])
    y = unit(np.cross(up, x))
    z = np.cross(x, y)
    return np.array([x, y, z]).T


def aim(part, p0, direction, up=(0, 0, 1)):
    """Place a part modelled along +X so that its origin sits at p0 looking along direction."""
    return part.xf(frame_x(direction, up), p0)


def polar(part, n, axis="x", start=0.0, span=360.0):
    """n copies turned about an axis."""
    R = {"x": rot_x, "y": rot_y, "z": rot_z}[axis]
    return join([part.xf(R(start + span * i / n)) for i in range(n)])


# --------------------------------------------------------------------------- triangulation
def _inside(q, loop):
    """Even-odd point in polygon test."""
    c = False
    for (x0, y0), (x1, y1) in zip(loop, loop[1:] + loop[:1]):
        if (y0 > q[1]) != (y1 > q[1]) and q[0] < (x1 - x0) * (q[1] - y0) / (y1 - y0) + x0:
            c = not c
    return c


def _tess(outer, holes=()):
    """Constrained Delaunay fill, so collinear outlines never give sliver or missing faces."""
    loops = [[(float(x), float(y)) for x, y in lp] for lp in (outer, *holes)]
    pts = [q for lp in loops for q in lp]
    edges, k = [], 0
    for lp in loops:
        edges += [(k + i, k + (i + 1) % len(lp)) for i in range(len(lp))]
        k += len(lp)
    V, _, F, ov, _, _ = delaunay_2d_cdt([Vector(q) for q in pts], edges, [], 0, 1e-7)
    if len(V) != len(pts):
        raise ValueError("outline crosses itself or repeats a point")
    out = []
    for t in F:
        c = tuple(sum(V[i][a] for i in t) / 3.0 for a in (0, 1))
        if _inside(c, loops[0]) and not any(_inside(c, h) for h in loops[1:]):
            out.append(tuple(ov[i][0] for i in t))
    return out


def _orient2(P, tris):
    out = []
    for a, b, c in tris:
        ar = (P[b][0] - P[a][0]) * (P[c][1] - P[a][1]) - (P[c][0] - P[a][0]) * (P[b][1] - P[a][1])
        if abs(ar) < 1e-14:
            continue
        out.append((a, b, c) if ar > 0 else (a, c, b))
    return out


def _pair_quads(P, tris):
    """Greedy tri-to-quad pairing: keeps caps mostly quads."""
    edge = {}
    for k, t in enumerate(tris):
        for i in range(3):
            a, b = t[i], t[(i + 1) % 3]
            edge.setdefault((min(a, b), max(a, b)), []).append((k, t[(i + 2) % 3], a, b))
    cand = []
    for (a, b), use in edge.items():
        if len(use) != 2:
            continue
        (k1, o1, p, q), (k2, o2, _, _) = use
        quad = (o1, p, o2, q)                      # ccw when both tris are ccw
        worst = 0.0
        ok = True
        for i in range(4):
            u = np.subtract(P[quad[i - 1]], P[quad[i]])
            v = np.subtract(P[quad[(i + 1) % 4]], P[quad[i]])
            cr = v[0] * u[1] - v[1] * u[0]
            lu, lv = np.hypot(*u), np.hypot(*v)
            if cr <= 1e-3 * lu * lv:
                ok = False
                break
            worst = max(worst, abs(float(np.dot(u, v)) / (lu * lv)))
        if ok:
            cand.append((worst, k1, k2, quad))
    cand.sort(key=lambda c: round(c[0], 6))         # rounded: ties must not depend on last-digit noise
    used, faces = set(), []
    for _, k1, k2, quad in cand:
        if k1 in used or k2 in used:
            continue
        used |= {k1, k2}
        faces.append(quad)
    faces += [(*t, -1) for k, t in enumerate(tris) if k not in used]
    return faces


@lru_cache(maxsize=4096)
def _fill_cached(outer, holes):
    P = [p for lp in (outer, *holes) for p in lp]
    return tuple(_pair_quads(P, _orient2(P, _tess(outer, holes))))


def fill(outer, holes=()):
    """Quads/tris filling a 2D polygon with holes; indices over outer + holes, ccw."""
    key = tuple((round(float(x), 7), round(float(y), 7)) for x, y in outer)
    hk = tuple(tuple((round(float(x), 7), round(float(y), 7)) for x, y in h) for h in holes)
    return np.array(_fill_cached(key, hk), np.int64)


def area2(P):
    P = np.asarray(P, float)
    x, y = P[:, 0], P[:, 1]
    return 0.5 * float(np.sum(x * np.roll(y, -1) - np.roll(x, -1) * y))


def circle2(r, n, cx=0.0, cy=0.0, a0=0.0):
    a = a0 + TAU * np.arange(n) / n
    return np.stack([cx + r * np.cos(a), cy + r * np.sin(a)], 1)


def rect2(w, h, r=0.0, n=3, cx=0.0, cy=0.0):
    """Rectangle outline, optionally with rounded corners (ccw)."""
    if r <= 0:
        return np.array([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]) + (cx, cy)
    pts = []
    for (sx, sy, a) in ((1, -1, -90), (1, 1, 0), (-1, 1, 90), (-1, -1, 180)):
        for i in range(n + 1):
            t = math.radians(a + 90.0 * i / n)
            pts.append((sx * (w / 2 - r) + r * math.cos(t), sy * (h / 2 - r) + r * math.sin(t)))
    return np.array(pts) + (cx, cy)


def round_poly(P, r, n=3):
    """Fillet the corners of a 2D polygon. r may be a number or one radius per corner."""
    P = np.asarray(P, float)
    rr = np.broadcast_to(np.asarray(r, float), (len(P),))
    out = []
    for i, p in enumerate(P):
        a, b = P[i - 1], P[(i + 1) % len(P)]
        ri = rr[i]
        if ri <= 0:
            out.append(p)
            continue
        u, v = unit(a - p), unit(b - p)
        ang = math.acos(max(-1.0, min(1.0, float(u @ v))))
        if ang > math.pi - 1e-3:
            out.append(p)
            continue
        d = min(ri / math.tan(ang / 2), 0.49 * np.linalg.norm(a - p), 0.49 * np.linalg.norm(b - p))
        rad = d * math.tan(ang / 2)
        c = p + unit(u + v) * (rad / math.sin(ang / 2))
        s, e = p + u * d - c, p + v * d - c
        a0, a1 = math.atan2(s[1], s[0]), math.atan2(e[1], e[0])
        da = (a1 - a0 + math.pi) % TAU - math.pi
        for k in range(n + 1):
            t = a0 + da * k / n
            out.append(c + rad * np.array([math.cos(t), math.sin(t)]))
    return np.array(out)


def inset2(P, d):
    """Mitre offset of a ccw polygon inwards by d."""
    P = np.asarray(P, float)
    a, b = np.roll(P, 1, 0), np.roll(P, -1, 0)
    e1, e2 = P - a, b - P
    e1 /= np.maximum(np.linalg.norm(e1, axis=1, keepdims=True), EPS)
    e2 /= np.maximum(np.linalg.norm(e2, axis=1, keepdims=True), EPS)
    n1 = np.stack([-e1[:, 1], e1[:, 0]], 1)
    n2 = np.stack([-e2[:, 1], e2[:, 0]], 1)
    m = n1 + n2
    k = np.maximum(1.0 + np.einsum("ij,ij->i", n1, n2), 0.35)
    return P + m * (d / k)[:, None]


# --------------------------------------------------------------------------- grids
def grid(P, U, V, mat, smooth=40.0, close_i=False):
    """Quads over a point lattice P[i, j]; U, V are UV coordinates in metres with the same
    lattice shape (when close_i, U and V need one extra row)."""
    P = np.asarray(P, float)
    ni, nj = P.shape[:2]
    idx = np.arange(ni * nj).reshape(ni, nj)
    if close_i:
        idx = np.vstack([idx, idx[:1]])
    a, b, c, d = idx[:-1, :-1], idx[1:, :-1], idx[1:, 1:], idx[:-1, 1:]
    F = np.stack([a, b, c, d], -1).reshape(-1, 4)
    W = np.stack([np.broadcast_to(U, idx.shape), np.broadcast_to(V, idx.shape)], -1)
    UV = np.stack([W[:-1, :-1], W[1:, :-1], W[1:, 1:], W[:-1, 1:]], -2).reshape(-1, 4, 2)
    return Part(P.reshape(-1, 3), F, UV, mat_id(mat), 0, smooth)


def weld(part, tol=1e-6):
    """Merge coincident vertices and drop collapsed faces (UVs are kept per corner)."""
    key = np.round(part.V / tol).astype(np.int64)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    inv = np.asarray(inv).reshape(-1)
    F = part.F.copy()
    F[F >= 0] = inv[F[F >= 0]]
    return collapse(Part(part.V[first], F, part.UV, part.M, part.I, part.A))


def collapse(part):
    """Quads with a repeated corner become triangles; triangles with one disappear."""
    F, UV = part.F.copy(), part.UV.copy()
    q = F[:, 3] >= 0
    for i in range(4):
        j = (i + 1) % 4
        hit = np.where(q & (F[:, i] == F[:, j]))[0]
        if len(hit):
            order = [k for k in range(4) if k != j]
            F[hit, :3] = F[hit][:, order]
            UV[hit, :3] = UV[hit][:, order]
            F[hit, 3] = -1
            q = F[:, 3] >= 0
    bad = (F[:, 0] == F[:, 1]) | (F[:, 1] == F[:, 2]) | (F[:, 0] == F[:, 2])
    bad |= (F[:, 3] >= 0) & ((F[:, 3] == F[:, 1]) | (F[:, 3] == F[:, 0]) | (F[:, 3] == F[:, 2]))
    k = ~bad
    return Part(part.V, F[k], UV[k], part.M[k], part.I[k], part.A[k])


# --------------------------------------------------------------------------- solids
def box(L, W, H, b=0.0, mat="M_Painted_Steel", at=(0, 0, 0)):
    """Box centred on `at` with optional chamfer b. The UV strip wraps around the long axis."""
    return _box(round(L, 6), round(W, 6), round(H, 6), round(b, 6), mat).move(*at)


@lru_cache(maxsize=8192)
def _box(L, W, H, b, mat):
    dims = (L, W, H)
    ax = max(range(3), key=lambda i: dims[i])
    l, w, h = dims[ax], dims[(ax + 1) % 3], dims[(ax + 2) % 3]
    b = min(b, 0.45 * w, 0.45 * h, 0.45 * l)
    if b <= 0:
        sec = np.array([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]])
        rings = [(-l / 2, sec), (l / 2, sec)]
        inner = None
    else:
        a, c = w / 2, h / 2
        sec = np.array([[-a + b, -c], [a - b, -c], [a, -c + b], [a, c - b],
                        [a - b, c], [-a + b, c], [-a, c - b], [-a, -c + b]])
        rings = [(-l / 2 + b, sec), (l / 2 - b, sec)]
        inner = np.array([[-a + b, -c + b], [a - b, -c + b], [a - b, c - b], [-a + b, c - b]])
    n = len(sec)
    V = [(x, y, z) for x, s in rings for y, z in s]
    per = np.concatenate([[0], np.cumsum(np.linalg.norm(np.roll(sec, -1, 0) - sec, axis=1))])
    F, UV, I = [], [], []
    x0, x1 = rings[0][0], rings[1][0]
    for i in range(n):
        j = (i + 1) % n
        F.append((i, j, n + j, n + i))
        UV.append(((x0, per[i]), (x0, per[i + 1]), (x1, per[i + 1]), (x1, per[i])))
        I.append(0)
    for e, s in ((0, -1), (1, 1)):
        base = e * n
        if inner is None:
            f = [base + 3, base + 2, base + 1, base] if s < 0 else [base, base + 1, base + 2, base + 3]
            F.append(tuple(f))
            UV.append(tuple((s * V[k][1], V[k][2]) for k in f))
            I.append(1 + e)
            continue
        q0 = len(V)
        V += [(s * l / 2, y, z) for y, z in inner]
        g = 1.0 + 0.41421 * 1.0

        def uv(k):
            y, z = V[k][1], V[k][2]
            if k >= q0:
                return (s * y, z)
            yy = math.copysign(min(abs(y), w / 2 - b) + (abs(y) - min(abs(y), w / 2 - b)) * g, y)
            zz = math.copysign(min(abs(z), h / 2 - b) + (abs(z) - min(abs(z), h / 2 - b)) * g, z)
            return (s * yy, zz)
        fs = [(q0, q0 + 1, q0 + 2, q0 + 3)]
        sides = [(0, 1, 1, 0), (2, 3, 2, 1), (4, 5, 3, 2), (6, 7, 0, 3)]   # outer a,b / inner b,a
        for oa, ob, ib, ia in sides:
            fs.append((base + oa, base + ob, q0 + ib, q0 + ia))
        for o1, o2, c_ in ((1, 2, 1), (3, 4, 2), (5, 6, 3), (7, 0, 0)):
            fs.append((base + o1, base + o2, q0 + c_, -1))
        for f in fs:
            if s < 0:
                f = (f[0], f[2], f[1], -1) if f[3] < 0 else (f[0], f[3], f[2], f[1])
            F.append(f)
            UV.append(tuple(uv(k) if k >= 0 else (0, 0) for k in f))
            I.append(1 + e)
    V = np.array(V)
    out = np.empty_like(V)
    out[:, ax], out[:, (ax + 1) % 3], out[:, (ax + 2) % 3] = V[:, 0], V[:, 1], V[:, 2]
    return Part(out, F, UV, mat_id(mat), I, 30.0)


def boxz(L, W, H, b=0.0, mat="M_Painted_Steel", at=(0, 0, 0)):
    """Box standing on `at`."""
    return box(L, W, H, b, mat, (at[0], at[1], at[2] + H / 2))


def bar(p0, p1, w, h, b=0.0, mat="M_Painted_Steel", up=(0, 0, 1)):
    """Rectangular bar between two points."""
    p0, p1 = np.asarray(p0, float), np.asarray(p1, float)
    L = float(np.linalg.norm(p1 - p0))
    return aim(_box(round(L, 6), w, h, b, mat) if L >= max(w, h) else box(L, w, h, b, mat),
               (p0 + p1) / 2, p1 - p0, up)


def prism(outer, h, mat="M_Painted_Steel", b=0.0, holes=(), smooth=32.0, side_mat=None):
    """Extrude a 2D outline (XY) from z=0 to z=h. b chamfers the outer rim on both caps."""
    outer = np.asarray(outer, float)
    if area2(outer) < 0:
        outer = outer[::-1]
    holes = [np.asarray(q, float) for q in holes]
    holes = [q if area2(q) < 0 else q[::-1] for q in holes]
    parts = []
    b = min(b, 0.45 * h)
    cap = inset2(outer, b) if b > 0 else outer
    levels = [(0.0, cap), (b, outer), (h - b, outer), (h, cap)] if b > 0 else [(0.0, outer), (h, outer)]
    sm = side_mat or mat
    # caps
    loops = [cap] + holes
    P2 = np.vstack(loops)
    f = fill(cap, holes)
    for z, up in ((h, True), (0.0, False)):
        V = np.column_stack([P2, np.full(len(P2), z)])
        uvp = P2 if up else P2 * (-1, 1)
        g = f.copy()
        UV = np.zeros((len(f), 4, 2))
        ok = f >= 0
        UV[ok] = uvp[f[ok]]
        p = Part(V, g, UV, mat_id(mat), 0, smooth)
        parts.append(p if up else p.flip())
    # sides: one island per run between sharp corners
    for loop_levels in [levels] + [[(0.0, q), (h, q)] for q in holes]:
        base = loop_levels[1][1] if len(loop_levels) == 4 else loop_levels[0][1]
        e = np.roll(base, -1, 0) - base
        ln = np.linalg.norm(e, axis=1)
        d = e / np.maximum(ln[:, None], EPS)
        turn = np.degrees(np.arccos(np.clip(np.einsum("ij,ij->i", np.roll(d, 1, 0), d), -1, 1)))
        n = len(base)
        sharp = np.where(turn > 35)[0]
        per = float(ln.sum())
        s0 = int(sharp[0]) if len(sharp) else 0
        V, F, UV, I = [], [], [], []
        for z, lp in loop_levels:
            V += [(x, y, z) for x, y in lp]
        vz = [0.0]
        for (z0, l0), (z1, l1) in zip(loop_levels[:-1], loop_levels[1:]):
            vz.append(vz[-1] + float(np.hypot(z1 - z0, np.linalg.norm(l1[0] - l0[0]) if l1 is not l0 else 0)))
        isl, u = 0, 0.0
        for k in range(n):
            i = (s0 + k) % n
            j = (i + 1) % n
            if k and turn[i] > 35 and per > 0.6:
                isl += 1
                u = 0.0
            for a in range(len(loop_levels) - 1):
                F.append((a * n + i, a * n + j, (a + 1) * n + j, (a + 1) * n + i))
                UV.append(((u, vz[a]), (u + ln[i], vz[a]), (u + ln[i], vz[a + 1]), (u, vz[a + 1])))
                I.append(isl)
            u += ln[i]
        parts.append(Part(V, F, UV, mat_id(sm), I, smooth))
    return weld(join(parts))


def plate(outer, t, plane="xy", mat="M_Painted_Steel", b=0.0, holes=(), at=(0, 0, 0)):
    """Plate of thickness t centred on its plane. plane 'xy', 'xz' (normal y) or 'yz' (normal x)."""
    p = prism(outer, t, mat, b, holes).move(0, 0, -t / 2)
    if plane == "xz":
        p = p.rx(90)
    elif plane == "yz":
        p = p.xf(np.array([[0, 0, 1], [1, 0, 0], [0, 1, 0]], float))
    return p.move(*at)


def section(poly, L, mat="M_Painted_Steel", at=(0, 0, 0)):
    """Rolled section: 2D outline in (y, z) extruded along +X from 0 to L."""
    p = prism(poly, L, mat)
    return p.xf(np.array([[0, 0, 1], [1, 0, 0], [0, 1, 0]], float), at)


def sec_h(h, w, tw, tf):
    """H/I section outline, centred, web vertical."""
    return np.array([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, -h / 2 + tf], [tw / 2, -h / 2 + tf],
                     [tw / 2, h / 2 - tf], [w / 2, h / 2 - tf], [w / 2, h / 2], [-w / 2, h / 2],
                     [-w / 2, h / 2 - tf], [-tw / 2, h / 2 - tf], [-tw / 2, -h / 2 + tf], [-w / 2, -h / 2 + tf]])


def sec_c(h, w, tw, tf):
    """Channel outline, back at y=0, flanges towards +y."""
    return np.array([[0, -h / 2], [w, -h / 2], [w, -h / 2 + tf], [tw, -h / 2 + tf],
                     [tw, h / 2 - tf], [w, h / 2 - tf], [w, h / 2], [0, h / 2]])


def sec_l(a, b, t):
    """Angle outline with its heel at the origin."""
    return np.array([[0, 0], [a, 0], [a, t], [t, t], [t, b], [0, b]])


# --------------------------------------------------------------------------- revolved
def lathe(prof, n=32, mat="M_Painted_Steel", mats=None, smooth=40.0, a0=0.0):
    """Revolve (x, r) points about +X. A closed profile (first == last) or one that starts and
    ends on the axis gives a watertight shell with outward normals. `mats` may give one
    material per profile segment."""
    prof = [(float(x), float(r)) for x, r in prof]
    loop = prof[0] == prof[-1]
    pts = prof[:-1] if loop else prof
    k = len(pts)
    X = np.array([p[0] for p in pts])
    R = np.array([p[1] for p in pts])
    ang = a0 + TAU * np.arange(n) / n
    V, base = [], []
    for x, r in pts:
        base.append(len(V))
        if r < 1e-7:
            V.append((x, 0.0, 0.0))
        else:
            V += [(x, r * c, r * s) for c, s in zip(np.cos(ang), np.sin(ang))]
    segs = [(j, (j + 1) % k) for j in range(k if loop else k - 1)]
    dirs = [np.array([X[b] - X[a], R[b] - R[a]]) for a, b in segs]
    lens = [float(np.hypot(*d)) for d in dirs]
    flat = [abs(d[1]) > 1.43 * abs(d[0]) for d in dirs]
    i0, i1 = np.arange(n), (np.arange(n) + 1) % n
    t0, t1 = np.arange(n) / n, (np.arange(n) + 1) / n
    F, UV, MI, IS = [], [], [], []
    isl, run = -1, 0.0
    prev = None
    for s, ((a, b), L) in enumerate(zip(segs, lens)):
        if L < 1e-9 or (R[a] < 1e-7 and R[b] < 1e-7):       # nothing to revolve along the axis
            continue
        new = prev is None or flat[s] != flat[prev]
        if not new:
            c = float(dirs[s] @ dirs[prev]) / (L * lens[prev])
            new = c < 0.35
        if new:
            isl += 1
            run = R[a] if flat[s] else 0.0
        sgn = 1.0 if dirs[s][1] >= 0 else -1.0
        nxt = run + (sgn * L if flat[s] else L)
        pa, pb = R[a] < 1e-7, R[b] < 1e-7
        A0 = np.full(n, base[a]) if pa else base[a] + i0
        A1 = np.full(n, base[a]) if pa else base[a] + i1
        B0 = np.full(n, base[b]) if pb else base[b] + i0
        B1 = np.full(n, base[b]) if pb else base[b] + i1

        def uv(t, r, q):
            if flat[s]:
                return np.stack([q * np.cos(a0 + TAU * t), q * np.sin(a0 + TAU * t)], -1)
            return np.stack([np.full(n, q), (t - 0.5) * TAU * r], -1)
        ua0, ua1 = uv(t0, R[a], run), uv(t1, R[a], run)
        ub0, ub1 = uv(t0, R[b], nxt), uv(t1, R[b], nxt)
        if pa and not flat[s]:
            ua0 = uv((t0 + t1) / 2, R[b], run)
        if pb and not flat[s]:
            ub0 = uv((t0 + t1) / 2, R[a], nxt)
        if pa:
            f = np.stack([A0, B0, B1, np.full(n, -1)], -1)
            w = np.stack([ua0, ub0, ub1, ub1 * 0], -2)
        elif pb:
            f = np.stack([A0, B0, A1, np.full(n, -1)], -1)
            w = np.stack([ua0, ub0, ua1, ua1 * 0], -2)
        else:
            f = np.stack([A0, B0, B1, A1], -1)
            w = np.stack([ua0, ub0, ub1, ua1], -2)
        F.append(f)
        UV.append(w)
        MI.append(np.full(n, mat_id(mats[s] if mats else mat)))
        IS.append(np.full(n, isl))
        run = nxt
        prev = s
    p = Part(V, np.vstack(F), np.vstack(UV), np.concatenate(MI), np.concatenate(IS), smooth)
    closed = loop or (R[0] < 1e-7 and R[-1] < 1e-7)
    return p.outward() if closed else p


@lru_cache(maxsize=4096)
def _cyl(r, L, n, mat, b, smooth):
    b = min(b, 0.45 * L, 0.8 * r)
    pr = [(0, 0), (0, r - b), (b, r), (L - b, r), (L, r - b), (L, 0)] if b > 0 else \
         [(0, 0), (0, r), (L, r), (L, 0)]
    return lathe(pr, n, mat, smooth=smooth)


def cyl(r, L, n=24, mat="M_Painted_Steel", b=0.0, at=(0, 0, 0), axis="x"):
    """Solid cylinder starting at `at` and running along an axis ('x', 'y', 'z')."""
    p = _cyl(round(r, 6), round(L, 6), n, mat, round(b, 6), max(40.0, 360.0 / n + 4))
    if axis == "y":
        p = p.rz(90)
    elif axis == "z":
        p = p.ry(-90)
    return p.move(*at)


def rod(p0, p1, r, n=12, mat="M_Painted_Steel", b=0.0):
    """Solid round bar between two points."""
    p0, p1 = np.asarray(p0, float), np.asarray(p1, float)
    L = float(np.linalg.norm(p1 - p0))
    return aim(_cyl(round(r, 6), round(L, 6), n, mat, round(b, 6), max(40.0, 360.0 / n + 4)), p0, p1 - p0)


def ring(ri, ro, L, n=32, mat="M_Painted_Steel", b=0.0, x=0.0):
    """Annular collar from x to x+L."""
    b = min(b, 0.45 * L, 0.45 * (ro - ri))
    if b > 0:
        pr = [(x, ri), (x, ro - b), (x + b, ro), (x + L - b, ro), (x + L, ro - b), (x + L, ri), (x, ri)]
    else:
        pr = [(x, ri), (x, ro), (x + L, ro), (x + L, ri), (x, ri)]
    return lathe(pr, n, mat)


def sphere(r, n=16, m=8, mat="M_Painted_Steel", sx=1.0):
    t = np.linspace(0, math.pi, m + 1)
    pr = [(-sx * r * math.cos(a), r * math.sin(a)) for a in t]
    pr[0] = (-sx * r, 0.0)
    pr[-1] = (sx * r, 0.0)
    return lathe(pr, n, mat, smooth=60)


# --------------------------------------------------------------------------- paths and sweeps
def fillet(pts, R, step=12.0):
    """Polyline with circular bends of radius R (number or one per inner point)."""
    P = [np.asarray(p, float) for p in pts]
    Rs = np.broadcast_to(np.asarray(R, float), (len(P),))
    out = [P[0]]
    for i in range(1, len(P) - 1):
        u, v = unit(P[i - 1] - P[i]), unit(P[i + 1] - P[i])
        ang = math.acos(max(-1, min(1, float(u @ v))))
        turn = math.pi - ang
        if turn < 1e-4 or Rs[i] <= 0:
            out.append(P[i])
            continue
        d = min(Rs[i] * math.tan(turn / 2), 0.499 * np.linalg.norm(P[i - 1] - P[i]),
                0.499 * np.linalg.norm(P[i + 1] - P[i]))
        r = d / math.tan(turn / 2)
        c = P[i] + unit(u + v) * (r / math.cos(turn / 2))
        a, n_ = P[i] + u * d - c, max(2, int(math.ceil(math.degrees(turn) / step)))
        ax = unit(np.cross(u, v))
        for k in range(n_ + 1):
            t = -turn * k / n_
            out.append(c + a * math.cos(t) + np.cross(ax, a) * math.sin(t) + ax * float(ax @ a) * (1 - math.cos(t)))
    out.append(P[-1])
    res = [out[0]]
    for p in out[1:]:
        if np.linalg.norm(p - res[-1]) > 1e-6:
            res.append(p)
    return np.array(res)


def hermite(p0, d0, p1, d1, n=16, k=0.45, sag=0.0):
    """Smooth hose path leaving p0 along d0 and entering p1 along d1 (d1 points onwards)."""
    p0, p1 = np.asarray(p0, float), np.asarray(p1, float)
    L = float(np.linalg.norm(p1 - p0))
    a, b = p0 + unit(d0) * L * k, p1 - unit(d1) * L * k
    t = np.linspace(0, 1, n + 1)[:, None]
    P = (1 - t) ** 3 * p0 + 3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t ** 2 * b + t ** 3 * p1
    P[:, 2] -= sag * (4 * t[:, 0] * (1 - t[:, 0])) ** 1.5
    return P


def spline(pts, n=8):
    """Catmull-Rom through the points."""
    P = np.asarray(pts, float)
    Q = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    out = [P[0]]
    for i in range(1, len(Q) - 2):
        p0, p1, p2, p3 = Q[i - 1:i + 3]
        for t in np.linspace(0, 1, n + 1)[1:]:
            out.append(0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                              + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
    return np.array(out)


def frames(P):
    """Rotation-minimising frames along a polyline: tangents T, normals N, binormals B."""
    P = np.asarray(P, float)
    d = np.diff(P, axis=0)
    d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), EPS)
    T = np.vstack([d[:1], d[:-1] + d[1:], d[-1:]])
    T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), EPS)
    N = np.zeros_like(P)
    ref = np.array([0, 0, 1.0]) if abs(T[0][2]) < 0.9 else np.array([1.0, 0, 0])
    N[0] = unit(ref - T[0] * (ref @ T[0]))
    for i in range(1, len(P)):
        v = N[i - 1] - T[i] * (N[i - 1] @ T[i])
        if np.linalg.norm(v) < 1e-6:
            v = ref - T[i] * (ref @ T[i])
        N[i] = unit(v)
    return T, N, np.cross(T, N)


def arclen(P):
    return np.concatenate([[0.0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])


def tube(path, r, n=12, mat="M_Rubber_Hose", caps=True, smooth=None):
    """Round solid swept along a path. r may be a number or one radius per point."""
    P = np.asarray(path, float)
    m = len(P)
    rr = np.broadcast_to(np.asarray(r, float), (m,))
    T, N, B = frames(P)
    s = arclen(P)
    th = TAU * np.arange(n) / n
    c, sn = np.cos(th), np.sin(th)
    Q = P[None] + rr[None, :, None] * (c[:, None, None] * N[None] + sn[:, None, None] * B[None])
    t = np.arange(n + 1) / n
    U = np.broadcast_to(s[None], (n + 1, m))
    W = (t[:, None] - 0.5) * TAU * rr[None]
    sm = smooth or max(40.0, 360.0 / n + 4)
    side = grid(Q, U, W, mat, sm, close_i=True)
    out = [side]
    if caps:
        for e, sg in ((0, -1), (m - 1, 1)):
            ring2 = np.stack([rr[e] * c, rr[e] * sn], 1)
            f = fill(ring2)
            V = P[e] + ring2[:, :1] * N[e] + ring2[:, 1:] * B[e]
            uv = np.zeros((len(f), 4, 2))
            ok = f >= 0
            uv[ok] = (ring2 * (sg, 1))[f[ok]]
            p = Part(V, f, uv, mat_id(mat), 0, sm)
            out.append(p if sg > 0 else p.flip())
    return weld(join(out))


def sweep(path, sec, mat="M_Painted_Steel", smooth=35.0, up=None, caps=True):
    """Closed 2D section (y, z) swept along a path. With `up`, the section stays upright."""
    P = np.asarray(path, float)
    sec = np.asarray(sec, float)
    if area2(sec) < 0:
        sec = sec[::-1]
    n, m = len(sec), len(P)
    T, N, B = frames(P)
    if up is not None:
        upv = np.asarray(up, float)
        B = np.cross(np.broadcast_to(upv, T.shape), T)
        B /= np.maximum(np.linalg.norm(B, axis=1, keepdims=True), EPS)
        Y, Z = B, np.cross(T, B)
    else:
        Y, Z = B * -1.0, N
    k = np.ones(m)
    d = np.diff(P, axis=0)
    d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), EPS)
    if m > 2:
        cs = np.einsum("ij,ij->i", d[:-1], d[1:])
        k[1:-1] = 1.0 / np.maximum(np.sqrt((1 + cs) / 2), 0.5)
    Q = P[None] + (sec[:, 0][:, None] * k[None])[:, :, None] * Y[None] + sec[:, 1][:, None, None] * Z[None]
    s = arclen(P)
    per = np.concatenate([[0], np.cumsum(np.linalg.norm(np.roll(sec, -1, 0) - sec, axis=1))])
    side = grid(Q, np.broadcast_to(s[None], (n + 1, m)), np.broadcast_to(per[:, None], (n + 1, m)), mat, smooth,
                close_i=True)
    out = [side]
    if caps:
        f = fill(sec)
        for e, sg in ((0, -1), (m - 1, 1)):
            V = P[e] + sec[:, :1] * Y[e] + sec[:, 1:] * Z[e]
            uv = np.zeros((len(f), 4, 2))
            ok = f >= 0
            uv[ok] = (sec * (sg, 1))[f[ok]]
            p = Part(V, f, uv, mat_id(mat), 0, smooth)
            out.append(p if sg > 0 else p.flip())
    return weld(join(out)).outward()


def loft(secs, mat="M_Cast_Iron", smooth=45.0, caps=True, splits=1):
    """Skin closed loops with equal point counts. Each loop must be planar for clean caps."""
    S = np.asarray(secs, float)
    m, n = S.shape[:2]
    e = np.linalg.norm(np.roll(S, -1, 1) - S, axis=2)
    per = np.concatenate([np.zeros((m, 1)), np.cumsum(e, 1)], 1)
    Wc = per - per[:, -1:] / 2
    d = np.linalg.norm(np.diff(S, axis=0), axis=2).mean(1)
    s = np.concatenate([[0], np.cumsum(d)])
    side = grid(S.transpose(1, 0, 2), np.broadcast_to(s[None], (n + 1, m)), Wc.T, mat, smooth, close_i=True)
    if splits > 1:                                       # cut the long strip into shorter islands
        fi = np.repeat(np.arange(n), m - 1)
        side.I = fi * splits // n
        for q in range(splits):
            sel = side.I == q
            side.UV[sel, :, 1] += q * 1e-9
    out = [side]
    if caps:
        for k, sg in ((0, -1), (m - 1, 1)):
            c = S[k].mean(0)
            q = S[k] - c
            nrm = unit(np.cross(q, np.roll(q, -1, 0)).sum(0))
            x = unit(q[0] - nrm * (q[0] @ nrm))
            y = np.cross(nrm, x)
            P2 = np.stack([q @ x, q @ y], 1)
            f = fill(P2)
            uv = np.zeros((len(f), 4, 2))
            ok = f >= 0
            uv[ok] = P2[f[ok]]
            p = Part(S[k], f, uv, mat_id(mat), 0, smooth)
            out.append(p if sg > 0 else p.flip())
    return weld(join(out)).outward()


def bend(R, r, deg, n=32, seg=None, mat="M_Rusted_Steel", ri=None):
    """Pipe bend starting at the origin along +X and turning towards +Y. Inner and outer half
    are separate UV islands so the stretch stays below about 25 %. Hollow when ri is given."""
    seg = seg or max(2, int(round(deg / 7.5)))
    a = np.radians(np.linspace(0, deg, seg + 1))
    th = TAU * np.arange(n) / n

    def skin(rad, inward):
        q = R - rad * np.cos(th)                          # distance from the bend axis
        P = np.stack([np.outer(q, np.sin(a)), R - np.outer(q, np.cos(a)),
                      np.repeat((rad * np.sin(th))[:, None], seg + 1, 1)], -1)
        idx = np.arange(n * (seg + 1)).reshape(n, seg + 1)
        idx = np.vstack([idx, idx[:1]])
        F, UV, I = [], [], []
        for h in range(2):
            rows = np.arange(h * n // 2, (h + 1) * n // 2)
            # half 0 spans theta 0..pi (one side), so rotate by a quarter to split inner / outer
            rows = (rows - n // 4) % n
            mean = R - rad * np.cos(th[rows] + math.pi / n)
            Lm = float(mean.mean()) * a
            for k, i in enumerate(rows):
                v0, v1 = TAU * rad * k / n, TAU * rad * (k + 1) / n
                F.append(np.stack([idx[i, :-1], idx[i + 1, :-1], idx[i + 1, 1:], idx[i, 1:]], -1))
                UV.append(np.stack([np.stack([Lm[:-1], np.full(seg, v0)], -1), np.stack([Lm[:-1], np.full(seg, v1)], -1),
                                    np.stack([Lm[1:], np.full(seg, v1)], -1), np.stack([Lm[1:], np.full(seg, v0)], -1)], -2))
                I.append(np.full(seg, h))
        p = Part(P.reshape(-1, 3), np.vstack(F), np.vstack(UV), mat_id(mat), np.concatenate(I), 40)
        return p.flip() if inward else p
    outer = skin(r, False)
    e0, e1 = (np.array([0, 0, 0.0]), 180.0), (np.array([R * math.sin(a[-1]), R - R * math.cos(a[-1]), 0]), deg)
    if ri is None:
        disc = lathe([(0, 0), (0, r)], n, mat)
        caps = [disc.rz(180).xf(None, e0[0]), disc.rz(deg).xf(None, e1[0])]
    else:
        ann = lathe([(0, ri), (0, r)], n, mat)
        caps = [ann.rz(180).xf(None, e0[0]), ann.rz(deg).xf(None, e1[0]), skin(ri, True)]
    # lathe faces of a single flat segment look along -X or +X depending on direction: fix by test
    fixed = []
    for c, (o, d) in zip(caps[:2], (e0, e1)):
        nrm = face_normals(c)[0].mean(0)
        want = np.array([math.cos(math.radians(d)), math.sin(math.radians(d)), 0])
        fixed.append(c if nrm @ want > 0 else c.flip())
    return weld(join([outer] + fixed + caps[2:]), 1e-5).outward()


# --------------------------------------------------------------------------- fasteners
@lru_cache(maxsize=512)
def nut(af, h, mat="M_Galvanized_Steel"):
    """Hex nut or bolt head from x=0 to x=h, chamfered on the far side."""
    rc = af / math.sqrt(3)
    a = TAU * np.arange(6) / 6
    c, s = np.cos(a), np.sin(a)
    b = 0.13 * h
    rings = [(0.0, rc), (h - b, rc), (h, rc * 0.84)]
    V = [(x, r * ci, r * si) for x, r in rings for ci, si in zip(c, s)]
    F, UV, I = [], [], []
    edge = rc
    vx = [0, h - b, h - b + math.hypot(b, rc * 0.16)]
    for i in range(6):
        j = (i + 1) % 6
        for k in range(2):
            F.append((k * 6 + i, k * 6 + j, (k + 1) * 6 + j, (k + 1) * 6 + i))
            UV.append(((vx[k], i * edge), (vx[k], (i + 1) * edge), (vx[k + 1], (i + 1) * edge), (vx[k + 1], i * edge)))
            I.append(0)
    for base, r, isl, rev in ((12, rc * 0.84, 1, False), (0, rc, 2, True)):
        for q in ((0, 1, 2, 3), (0, 3, 4, 5)):
            f = tuple(base + k for k in (q[::-1] if rev else q))
            F.append(f)
            UV.append(tuple((r * c[k % 6] * (-1 if rev else 1), r * s[k % 6]) for k in f))
            I.append(isl)
    return Part(V, F, UV, mat_id(mat), I, 25).outward()


@lru_cache(maxsize=512)
def bolt(d, grip=0.0, mat="M_Galvanized_Steel", washer=True, tail=0.0):
    """Bolt head with washer on a surface at x=0, pointing +X. `tail` adds thread beyond a nut."""
    af, h = 1.5 * d, 0.65 * d
    p = []
    x = 0.0
    if washer:
        p.append(cyl(0.92 * d, 0.15 * d, 12, mat))
        x = 0.15 * d
    p.append(nut(round(af, 5), round(h, 5), mat).move(x))
    if tail > 0:
        p.append(cyl(d / 2, tail, 8, mat, 0.08 * d, at=(x + h * 0.98, 0, 0)))
    return join(p)


def bolts_ring(d, n, pcd, x=0.0, facing=1, mat="M_Galvanized_Steel", tail=0.0, start=None):
    """n bolts on a pitch circle in the plane x, heads facing +X or -X."""
    b = bolt(d, 0.0, mat, True, tail)
    if facing < 0:
        b = b.rz(180)
    b = b.move(x, pcd / 2, 0)
    return polar(b, n, "x", 180.0 / n if start is None else start)


def bolts_at(pts, d, direction, mat="M_Galvanized_Steel", tail=0.0):
    b = bolt(d, 0.0, mat, True, tail)
    R = frame_x(direction)
    return join([b.xf(R, p) for p in pts])


@lru_cache(maxsize=256)
def _bead(r, w, h, n, mat, seed, pts):
    """Weld bead around a cylinder: low half-round with an uneven surface."""
    a = np.linspace(0, math.pi, pts + 1)
    pr = [(-math.cos(t) * w / 2, r - 0.0008 + h * math.sin(t)) for t in a]
    p = lathe(pr + [pr[0]], n, mat, smooth=75)
    rng = np.random.default_rng(seed)
    jit = rng.uniform(-0.18, 0.22, (len(pr), n)) * h
    jit[0] = jit[-1] = 0
    V = p.V.copy()
    rad = np.hypot(V[:, 1], V[:, 2])
    new = rad + jit.reshape(-1)[:len(V)]
    V[:, 1] *= new / rad
    V[:, 2] *= new / rad
    p.V = V
    return p


def bead(r, w=0.012, h=0.004, n=32, mat="M_Rusted_Steel", x=0.0, seed=1, pts=4):
    return _bead(round(r, 6), w, h, n, mat, seed, pts).move(x)


def band(r, w=0.02, t=0.002, n=24, mat="M_Stainless_Steel", x=0.0, screw=True):
    """Hose clamp: band with worm-drive housing."""
    p = [ring(r - 0.001, r + t, w, n, mat, x=x - w / 2)]
    if screw:
        p.append(box(w * 1.05, 0.026, 0.013, 0.002, mat, (x, 0.004, r + t + 0.0065)))
        p.append(nut(0.008, 0.007, mat).rz(-90).move(x, -0.009, r + t + 0.0065))
    return join(p)


# --------------------------------------------------------------------------- noise
def _hash(ix, iy, iz, seed):
    h = (ix * 374761393 + iy * 668265263 + iz * 2147483647 + seed * 1274126177) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    h = ((h ^ (h >> 16)) * 2246822519) & 0xFFFFFFFF
    return (h ^ (h >> 13)) & 0xFFFFFFFF


def noise3(P, seed=0):
    """Value noise in [-1, 1] with quintic fade, vectorised."""
    P = np.asarray(P, float)
    f = np.floor(P)
    i = f.astype(np.int64)
    w = P - f
    w = w * w * w * (w * (w * 6 - 15) + 10)
    out = 0.0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                h = _hash(i[..., 0] + dx, i[..., 1] + dy, i[..., 2] + dz, seed) / 2147483647.5 - 1.0
                k = (w[..., 0] if dx else 1 - w[..., 0]) * (w[..., 1] if dy else 1 - w[..., 1]) * \
                    (w[..., 2] if dz else 1 - w[..., 2])
                out = out + h * k
    return out


def fbm(P, octaves=4, seed=0, gain=0.5, lac=2.03):
    P = np.asarray(P, float)
    a, s, n = 1.0, 0.0, 0.0
    for o in range(octaves):
        s = s + a * noise3(P * lac ** o + 17.3 * o, seed + o * 31)
        n += a
        a *= gain
    return s / n


def smoothstep(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# --------------------------------------------------------------------------- normals
def face_normals(p):
    V, F = p.V, p.F
    a, b, c = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
    d = V[np.where(F[:, 3] >= 0, F[:, 3], F[:, 2])]
    n = np.cross(c - a, d - b) * 0.5
    t = F[:, 3] < 0
    n[t] = np.cross(b[t] - a[t], c[t] - a[t]) * 0.5
    ar = np.linalg.norm(n, axis=1)
    return n / np.maximum(ar[:, None], 1e-20), ar


def corner_normals(p):
    """Area-weighted normals over faces that meet below the smoothing angle (flat panels stay
    flat and chamfers carry the shading). Returns (m, 4, 3)."""
    fn, ar = face_normals(p)
    F = p.F
    ok = F >= 0
    fi = np.repeat(np.arange(len(F))[:, None], 4, 1)[ok]
    ci = np.repeat(np.arange(4)[None], len(F), 0)[ok]
    vi = F[ok]
    order = np.argsort(vi, kind="stable")
    fi, ci, vi = fi[order], ci[order], vi[order]
    start = np.flatnonzero(np.r_[True, vi[1:] != vi[:-1]])
    cnt = np.diff(np.r_[start, len(vi)])
    out = np.zeros((len(F), 4, 3))
    cosA = np.cos(np.radians(np.minimum(p.A, 179.0)))
    for k in np.unique(cnt):
        rows = start[cnt == k][:, None] + np.arange(k)[None]
        for chunk in np.array_split(rows, max(1, len(rows) * k * k // 4_000_000 + 1)):
            f = fi[chunk]
            N = fn[f]
            dot = np.einsum("aik,ajk->aij", N, N)
            lim = np.maximum(cosA[f][:, :, None], cosA[f][:, None, :])
            w = np.where(dot >= lim - 1e-6, ar[f][:, None, :], 0.0)
            s = np.einsum("aij,ajk->aik", w, N)
            ln = np.linalg.norm(s, axis=2, keepdims=True)
            s = np.where(ln > 1e-20, s / np.maximum(ln, 1e-20), N)
            out[f, ci[chunk]] = s
    return out


# --------------------------------------------------------------------------- UV packing
def pack(part, margin):
    """Place every island at true scale without overlap. Returns UVs in metres and the extent."""
    F, UV, I = part.F, part.UV.copy(), part.I
    ok = F >= 0
    _, I = np.unique(I, return_inverse=True)
    I = np.asarray(I).reshape(-1)
    k = int(I.max()) + 1
    lo = np.full((k, 2), np.inf)
    hi = np.full((k, 2), -np.inf)
    ii = np.repeat(I[:, None], 4, 1)
    for a in range(2):
        np.minimum.at(lo[:, a], ii[ok], UV[..., a][ok])
        np.maximum.at(hi[:, a], ii[ok], UV[..., a][ok])
    size = hi - lo
    turn = size[:, 1] > size[:, 0] + 1e-6               # long side horizontal
    U2 = np.stack([UV[..., 1] - lo[ii, 1], -(UV[..., 0] - hi[ii, 0])], -1)
    U1 = UV - lo[ii]
    UV = np.where(turn[ii][..., None], U2, U1)
    wh = np.where(turn[:, None], size[:, ::-1], size) + margin
    area = float((wh[:, 0] * wh[:, 1]).sum())
    W = max(float(wh[:, 0].max()), math.sqrt(area * 1.12))
    order = np.lexsort((-wh[:, 0].round(6), -wh[:, 1].round(6)))      # rounded, as in _pair_quads
    pos = np.zeros((k, 2))
    shelves = []                                        # [y, height, used width]
    y = 0.0
    first_open = 0
    for q in order:
        w, h = wh[q]
        for s in range(first_open, len(shelves)):
            sh = shelves[s]
            if sh[2] + w <= W + 1e-9:
                pos[q] = (sh[2], sh[0])
                sh[2] += w
                break
        else:
            shelves.append([y, h, w])
            pos[q] = (0.0, y)
            y += h
        while first_open < len(shelves) and W - shelves[first_open][2] < wh[order[-1], 0] * 0.5:
            first_open += 1
        if len(shelves) - first_open > 60:
            first_open = len(shelves) - 60
    UV = UV + pos[ii] + margin / 2
    UV[~ok] = 0
    return UV, (W, y)


def cube_uv(part, smooth=None):
    """Box-projected UVs: faces grouped by dominant axis, each connected group is an island."""
    p = part.copy()
    fn, _ = face_normals(p)
    ax = np.abs(fn).argmax(1)
    sg = np.sign(fn[np.arange(len(fn)), ax])
    grp = ax * 2 + (sg > 0)
    a = np.array([1, 2, 0])[ax]
    b = np.array([2, 0, 1])[ax]
    idx = np.where(p.F >= 0, p.F, p.F[:, :1])
    P = p.V[idx]
    rows = np.arange(len(p.F))[:, None]
    u = P[rows, np.arange(4)[None], a[:, None]] * sg[:, None]
    v = P[rows, np.arange(4)[None], b[:, None]]
    p.UV = np.stack([u, v], -1)
    # connected components within a group
    parent = np.arange(len(p.F))

    def root(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i
    edges = {}
    for f, face in enumerate(p.F):
        vs = [x for x in face if x >= 0]
        for i, x in enumerate(vs):
            y = vs[(i + 1) % len(vs)]
            e = (min(x, y), max(x, y), grp[f])
            if e in edges:
                r1, r2 = root(edges[e]), root(f)
                if r1 != r2:
                    parent[r2] = r1
            else:
                edges[e] = f
    r = np.array([root(i) for i in range(len(p.F))])
    _, inv = np.unique(r, return_inverse=True)
    p.I = np.asarray(inv).reshape(-1)
    # slanted faces shrink in a box projection: rescale each island to its true area
    q = p.F[:, 3] >= 0
    d1 = p.UV[:, 2] - p.UV[:, 0]
    d2 = np.where(q[:, None], p.UV[:, 3], p.UV[:, 2]) - p.UV[:, 1]
    flat = np.abs(d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]) / 2
    e1, e2 = p.UV[:, 1] - p.UV[:, 0], p.UV[:, 2] - p.UV[:, 0]
    flat = np.where(q, flat, np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]) / 2)
    _, true = face_normals(p)
    k = np.sqrt(np.bincount(p.I, true) / np.maximum(np.bincount(p.I, flat), 1e-12))
    p.UV = p.UV * k[p.I][:, None, None]
    if smooth:
        p.A[:] = smooth
    return p


# --------------------------------------------------------------------------- blender side
def get_material(name):
    """Plain named slot: grey viewport colour, no node setup, no textures."""
    m = bpy.data.materials.get(name)
    if m is None:
        m = bpy.data.materials.new(name)
        if m.node_tree is None:                            # Blender 4: the plain default material, as 5 makes it
            m.use_nodes = True
        g = 0.56 + 0.24 * (((sum(ord(c) * (i + 3) for i, c in enumerate(name)) * 2654435761) % 997) / 997 - 0.5)
        m.diffuse_color = (g, g, g, 1.0)
        m.roughness = 0.75
        m.metallic = 0.0
    return m


def to_mesh(name, part, tile=2.0, normals=None):
    """Build the bpy mesh. UV0 = true scale (1 UV unit = `tile` metres, no overlap),
    UV1 = the same layout fitted into 0..1 for lightmaps or unique masks."""
    part = collapse(part)
    V, F = part.V, part.F
    used = np.unique(F[F >= 0])
    if len(used) != len(V):
        remap = np.full(len(V), -1)
        remap[used] = np.arange(len(used))
        F = np.where(F >= 0, remap[np.maximum(F, 0)], -1)
        part = Part(V[used], F, part.UV, part.M, part.I, part.A)
        V, F = part.V, part.F
    _, ar = face_normals(part)
    size = math.sqrt(float(ar.sum()))
    UV, (W, H) = pack(part, margin=max(0.004, size * 0.004))
    N = corner_normals(part) if normals is None else normals
    ok = F >= 0
    cnt = ok.sum(1)
    mats, mi = np.unique(part.M, return_inverse=True)
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(V))
    me.vertices.foreach_set("co", V.astype(np.float32).ravel())
    me.loops.add(int(cnt.sum()))
    me.loops.foreach_set("vertex_index", F[ok].astype(np.int32))
    me.polygons.add(len(F))
    me.polygons.foreach_set("loop_start", np.r_[0, np.cumsum(cnt)[:-1]].astype(np.int32))
    try:
        me.polygons.foreach_set("loop_total", cnt.astype(np.int32))
    except Exception:                                   # read-only in newer versions
        pass
    for m in mats:
        me.materials.append(get_material(mat_name(int(m))))
    me.polygons.foreach_set("material_index", np.asarray(mi).reshape(-1).astype(np.int32))
    me.polygons.foreach_set("use_smooth", np.ones(len(F), bool))
    for nm, uv in (("UV0_Tiling", UV / tile), ("UV1_Lightmap", UV / max(W, H, 1e-6))):
        lay = me.uv_layers.new(name=nm, do_init=False)
        lay.data.foreach_set("uv", uv[ok].astype(np.float32).ravel())
    me.uv_layers.active_index = 0
    me.update(calc_edges=True)
    if hasattr(me, "use_auto_smooth"):
        me.use_auto_smooth = True
    me.normals_split_custom_set(N[ok].astype(np.float32))
    me.update()
    return me


def hull(points):
    """Convex hull of a point cloud as a Part (collision only)."""
    import bmesh
    bm = bmesh.new()
    for p in np.asarray(points, float):
        bm.verts.new(p)
    res = bmesh.ops.convex_hull(bm, input=bm.verts)
    junk = list({g for k in ("geom_interior", "geom_unused") for g in res.get(k, []) if isinstance(g, bmesh.types.BMVert)})
    bmesh.ops.delete(bm, geom=junk, context="VERTS")
    bm.verts.index_update()
    bmesh.ops.triangulate(bm, faces=bm.faces)
    V = [v.co[:] for v in bm.verts]
    F = [(*[v.index for v in f.verts], -1) for f in bm.faces]
    bm.free()
    return Part(V, F, np.zeros((len(F), 4, 2)), 0, 0, 30).outward()

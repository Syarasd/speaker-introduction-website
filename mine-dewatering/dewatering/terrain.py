"""Open-pit terrain: three 10 m benches, a spiral access ramp, coal seams, interceptor trenches cut
into the berms, chute cuts, a channel to the sump, and the sump itself.

The pit is modelled as rings of quads that follow crest and toe lines, so every break of slope is a
real edge loop. Columns run around the pit, rows run from the surface down to the sump. Where the
ramp cuts a face, rows are clamped onto the ramp edge: the grid stays regular and only the cells on
the ramp line become triangles. The finished mesh is split into sectors for culling and Lumen.
"""
import math
from types import SimpleNamespace

import numpy as np

from . import config as C
from .core import *  # noqa: F401,F403
from .layout import COT, SIN, plan

SLOT = ("M_Overburden_Soil", "M_Interburden_Rock", "M_Coal_Seam", "M_Haul_Road_Gravel", "M_Sump_Mud")
SOIL, ROCK, COAL, ROAD, MUD = range(5)
TD = math.tan(math.radians(C.DRAIN_DEG))
DIP = np.array([0.012, 0.006])                      # seam dip, rise per metre east and north
Z = (C.Z_SURFACE, C.Z_BERM1, C.Z_BERM2, C.Z_FLOOR)
H, W, CT = C.BENCH_H, C.RAMP_W, C.DRAIN_TOE
SECTORS = ("N", "NE", "SE", "S", "SW", "NW", "Floor")


# ------------------------------------------------------------------------------ geology
def dip(xy):
    return xy[..., 0] * DIP[0] + xy[..., 1] * DIP[1]


def seams(xy):
    """Elevations that bound the materials: soil base, rider seam, seam A, top of the floor seam."""
    d = dip(xy)
    wob = 0.5 * fbm(np.stack([xy[..., 0] / 14, xy[..., 1] / 14, 0 * d], -1), 3, 5)
    return dict(soil=24.75 + wob, rid1=22.65 + d, rid0=21.95 + d, a1=17.35 + d, a0=14.75 + d, f1=4.55 + d)


def rock_type(z, xy):
    """Slot index per point of a bench face or cut."""
    s = seams(xy)
    m = np.full(np.broadcast(z, xy[..., 0]).shape, ROCK)
    m[np.broadcast_to(z > s["soil"], m.shape)] = SOIL
    for a, b in (("rid0", "rid1"), ("a0", "a1")):
        m[np.broadcast_to((z > s[a]) & (z <= s[b]), m.shape)] = COAL
    m[np.broadcast_to((z <= s["f1"]) & (z > -0.6), m.shape)] = COAL
    return m


def h1(i, j=0, seed=0):
    """Hash of two integers to 0..1."""
    i, j = np.asarray(i).astype(np.int64), np.asarray(j).astype(np.int64)
    h = (i * 374761393 + j * 668265263 + seed * 1274126177) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    h = ((h ^ (h >> 16)) * 2246822519) & 0xFFFFFFFF
    return ((h ^ (h >> 13)) & 0xFFFFFFFF) / 4294967295.0


def ridged(P, octaves, seed):
    """Sharp-crested noise, 0..1."""
    return 1.0 - 2.0 * np.abs(fbm(P, octaves, seed))


def face_relief(s, z, xy, z0, z1):
    """Horizontal relief of a bench face in metres (+ = recessed): bedded and jointed rock with
    missing blocks, finer cleated coal that sits slightly back, rilled soil."""
    P = np.stack([xy[..., 0], xy[..., 1], z], -1)
    big = 0.60 * fbm(P / (11.0, 11.0, 17.0), 2, 8)
    zz = z - dip(xy) + 0.16 * fbm(P / 4.0, 2, 3)
    bed = np.floor(zz / 1.9)                                                  # massive beds, thin partings between them
    fr = zz / 1.9 - bed
    thin = fr > 0.62
    li = bed * 4 + np.where(thin, 1 + np.floor((fr - 0.62) / 0.19), 0)
    joint = np.where(thin, 0.9 + 0.8 * h1(li, 7, 2), 1.7 + 2.2 * h1(li, 7, 2))
    cell = np.floor(s / joint + 9 * h1(li, 3, 3))
    rock = (h1(li, 0, 1) - 0.5) * 0.42 + (h1(li, cell, 4) - 0.5) * 0.52 + np.where(thin, 0.16, 0.0)
    rock += np.where(h1(li, cell, 15) > 0.90, 0.40, 0.0)
    rock += 0.20 * (0.45 - ridged(P / 1.7, 3, 6)) + big
    lc = np.floor(zz / 0.50)
    cl = np.floor(s / (0.75 + 0.5 * h1(lc, 5, 9)))
    coal = 0.22 + (h1(lc, 0, 10) - 0.5) * 0.16 + (h1(lc, cl, 11) - 0.5) * 0.34 + 0.12 * (0.4 - ridged(P / 1.2, 2, 12)) + big
    rill = np.abs(fbm(np.stack([xy[..., 0] / 2.3, xy[..., 1] / 2.3, z / 16.0], -1), 3, 13))
    dep = np.clip((z1 - z) / 5.0, 0, 1)
    soil = 0.12 + (0.14 - np.minimum(rill, 0.34)) * 2.4 * (0.30 + 0.70 * dep) + 0.12 * fbm(P / 1.6, 3, 14) + big
    t = rock_type(z, xy)
    r = np.where(t == SOIL, soil, np.where(t == COAL, coal, rock))
    return r * (0.40 + 0.60 * smoothstep(0.0, 0.7, np.minimum(z1 - z, z - z0)))


# ------------------------------------------------------------------------------ plan
def columns(L):
    """Columns around the pit, clockwise from the west end of the north wall: base point on the
    lowest toe line, outward normal, target on the block boundary, target on the sump rim."""
    a, b, r, st = C.FLOOR_A, L.toe3, C.FLOOR_R, C.TERRAIN_STEP
    hx, hy = a - r, b - r
    need = {-hx, hx}
    for xc in (L.x_ch_a, L.x_ch_b):                                           # columns that carry cut edges
        need |= {xc + q for q in (-1.35, -1.05, -0.60, -0.30, 0, 0.30, 0.60, 1.05, 1.35)}
    need |= {L.x_chan + q for q in (-1.25, -0.88, -0.80, -0.40, 0, 0.40, 0.80, 0.88, 1.25)}
    need |= {L.x_rec + q for q in (-4.1, -3.3, -2.5, -1.7, -0.85, 0, 0.85, 1.7, 2.5, 3.3, 4.1)}
    need |= {x + q for x in (L.x_r1, L.x_r2) for q in (-0.9, 0, 0.9)}
    need = sorted({round(x, 4) for x in need})
    xs = []
    for p, q in zip(need[:-1], need[1:]):
        n = max(1, int(round((q - p) / st)))
        xs += [p + (q - p) * i / n for i in range(n)]
    even = lambda length: 2 * max(1, int(round(length / st / 2)))             # noqa: E731
    nc, ne, ns = even(math.pi / 2 * (r + 24.0)), even(2 * hy), even(2 * hx)
    rows = [(x, b, 0, 1, 0, (x + hx) / (2 * hx)) for x in xs]

    def corner(cx, cy, a0, seg):
        for i in range(nc):
            t = math.radians(a0 - 90.0 * i / nc)
            rows.append((cx + r * math.cos(t), cy + r * math.sin(t), math.cos(t), math.sin(t), seg, i / nc))
    corner(hx, hy, 90, 1)
    rows += [(a, hy - 2 * hy * i / ne, 1, 0, 2, i / ne) for i in range(ne)]
    corner(hx, -hy, 0, 3)
    rows += [(hx - 2 * hx * i / ns, -b, 0, -1, 4, i / ns) for i in range(ns)]
    corner(-hx, -hy, -90, 5)
    rows += [(-a, -hy + 2 * hy * i / ne, -1, 0, 6, i / ne) for i in range(ne)]
    corner(-hx, hy, 180, 7)
    R = np.array(rows, float)
    K = SimpleNamespace(B=R[:, :2], N=R[:, 2:4], seg=R[:, 4].astype(int), t=R[:, 5], n=len(R))
    X, Y = C.BLOCK_X, C.BLOCK_Y
    ex, ey = C.SUMP_A - C.SUMP_R, C.SUMP_B - C.SUMP_R
    K.O, K.S, K.SN = np.zeros((K.n, 2)), np.zeros((K.n, 2)), np.zeros((K.n, 2))
    for i in range(K.n):
        s, t, (x, y) = K.seg[i], K.t[i], K.B[i]
        if s % 2 == 0:
            K.O[i] = {0: (x, Y), 2: (X, y), 4: (x, -Y), 6: (-X, y)}[s]
            u = np.interp(x, [-hx, L.x_chan - 1.6, L.x_chan + 1.6, hx], [C.SUMP_X - ex, L.x_chan - 1.6, L.x_chan + 1.6, C.SUMP_X + ex])
            K.S[i], K.SN[i] = {0: ((u, C.SUMP_Y + C.SUMP_B), (0, -1)), 2: ((C.SUMP_X + C.SUMP_A, C.SUMP_Y + ey - 2 * ey * t), (-1, 0)),
                               4: ((C.SUMP_X + ex - 2 * ex * t, C.SUMP_Y - C.SUMP_B), (0, 1)), 6: ((C.SUMP_X - C.SUMP_A, C.SUMP_Y - ey + 2 * ey * t), (1, 0))}[s]
            continue
        sx, sy = (1 if s in (1, 3) else -1), (1 if s in (1, 7) else -1)
        p0, p1, cn = np.array([sx * hx, sy * Y]), np.array([sx * X, sy * hy]), np.array([sx * X, sy * Y])
        if s in (3, 7):
            p0, p1 = p1, p0
        K.O[i] = p0 + (cn - p0) * t * 2 if t <= 0.5 else cn + (p1 - cn) * (t * 2 - 1)
        w = math.radians({1: 90, 3: 0, 5: -90, 7: 180}[s] - 90 * t)
        d = np.array([math.cos(w), math.sin(w)])
        K.S[i], K.SN[i] = (C.SUMP_X + sx * ex, C.SUMP_Y + sy * ey) + C.SUMP_R * d, -d
    return K


class Pit:
    """Builds the rings. Rows are stored top down; `bands` describes the strip below each row."""

    def __init__(self):
        self.L = L = plan()
        self.K = K = columns(L)
        self.n = K.n
        self.x = K.B[:, 0]
        self.north = K.seg == 0
        self.rows, self.bands, self.stitch = [], [], []
        self._rings()

    # -------------------------------------------------------------------- helpers
    def ring(self, d, z):
        """Points at offset d (outwards from the lowest toe line) and height z."""
        d = np.broadcast_to(np.asarray(d, float), (self.n,))
        return np.column_stack([self.K.B + self.K.N * d[:, None], np.broadcast_to(np.asarray(z, float), (self.n,))])

    def arc(self, d):
        """Arc length along the ring at offset d, and its closed length."""
        P = self.ring(d, 0)[:, :2]
        c = np.r_[0, np.cumsum(np.linalg.norm(np.roll(P, -1, 0) - P, axis=1))]
        return c[:-1], c[-1]

    def low(self, P, size, seed, octaves=3):
        return fbm(np.column_stack([P[:, 0] / size, P[:, 1] / size, np.full(len(P), seed * 0.37)]), octaves, seed)

    def add(self, P, v, band, slot, u):
        """Append a row; the strip between the previous row and this one is `band`."""
        self.rows.append((P, np.broadcast_to(np.asarray(v, float), (self.n,)).copy(), None))
        if band is not None:
            self.bands.append((band, slot, u))

    def route(self, P, pts, half=0.95, soft=0.8):
        """0 on the pipe route, where the ground is trimmed flat, rising to 1 away from it."""
        d = np.full(len(P), 1e9)
        for a, b in zip(pts[:-1], pts[1:]):
            a, b = np.array(a, float), np.array(b, float)
            t = np.clip(((P[:, :2] - a) @ (b - a)) / max(float((b - a) @ (b - a)), 1e-9), 0, 1)
            d = np.minimum(d, np.linalg.norm(P[:, :2] - (a + t[:, None] * (b - a)), axis=1))
        return smoothstep(half, half + soft, d)

    def window(self, seg, t0, t1):
        """Column indices of a hand-over window on one side of the pit."""
        k = np.where(self.K.seg == seg)[0]
        return k[np.argmin(np.abs(self.K.t[k] - t0))], k[np.argmin(np.abs(self.K.t[k] - t1))]

    def sigma(self, win):
        k = np.arange(self.n)
        return smoothstep(win[0], win[1], k)

    # -------------------------------------------------------------------- ring offsets, ramps, drains
    def _rings(self):
        K, L, n = self.K, self.L, self.n
        wn = np.where(self.north, 1.0, 0.0)                                    # 1 on the pipeline wall
        wn = np.where(K.seg == 1, 1 - smoothstep(0, 0.35, K.t), wn)
        wn = np.where(K.seg == 7, smoothstep(0.65, 1, K.t), wn)
        c = np.column_stack([K.B / 17.0, np.zeros(n)])
        b2 = L.b2 * wn + (1 - wn) * (9.4 + 0.9 * fbm(c + 3.3, 2, 21))
        b1 = L.b1 * wn + (1 - wn) * (9.1 + 0.9 * fbm(c + 9.1, 2, 22))
        # The ramp spirals down clockwise: surface - A (east) - berm 1 - B (south) - berm 2 - C (west) - floor.
        # Neighbouring ramps share a window: one narrows while the next widens, so the walls stay smooth.
        self.win = [self.window(1, 0.02, 0.17), self.window(2, 0.25, 0.97), self.window(4, 0.62, 0.95), self.window(7, 0.58, 0.97)]
        sg = [self.sigma(w) for w in self.win]
        width = [W * sg[i] * (1 - sg[i + 1]) for i in range(3)]
        for w in width:
            w[w < 0.06] = 0.0
        wA, wB, wC = width
        self.c3 = H * COT + wC
        self.t2 = self.c3 + b2
        self.c2 = self.t2 + H * COT + wB
        self.t1 = self.c2 + b1
        self.c1 = self.t1 + H * COT + wA
        self.b1, self.b2 = b1, b2
        self.ramp = []
        for i, (w, d) in enumerate(zip(width, (self.t1 + 9, self.t2 + 9, np.full(n, 9.0)))):
            s, _ = self.arc(d)
            s0, s1 = s[self.win[i][1]], s[self.win[i + 1][0]]
            z = np.clip(Z[i] - H * (s - s0) / (s1 - s0), Z[i + 1], Z[i])
            self.ramp.append(SimpleNamespace(w=w, z=z, s=s, s0=s0, s1=s1, grade=H / (s1 - s0),
                                             a=s[self.win[i][0]], b=s[self.win[i + 1][1]]))
        cen = [(w[0] + w[1]) // 2 for w in self.win]
        self.drain = [self._drain(self.c1 + 4.75, L.x_rec, 1.20, cen[0]), self._drain(self.t1 - CT, L.x_ch_a, C.DRAIN_DLOW, cen[1]),
                      self._drain(self.t2 - CT, L.x_ch_b, C.DRAIN_DLOW, cen[2]), self._drain(np.full(n, -CT), L.x_chan, 0.80, cen[3], 0.62)]

    def _drain(self, d, x_low, low, cross, high=C.DRAIN_D0):
        """Interceptor trench: depth grows along both arms towards the low point; filled where the
        ramp crosses it (a culvert sits there)."""
        s, tot = self.arc(d)
        k0 = int(np.argmin(np.where(self.north, np.abs(self.x - x_low), 1e9)))
        q = np.abs(s - s[k0])
        depth = high + (low - high) * (1 - np.minimum(q, tot - q) / (tot / 2))
        e = np.abs(s - s[cross])
        return SimpleNamespace(off=d, depth=depth, h=depth * smoothstep(5.75, 6.05, np.minimum(e, tot - e)), cross=cross, fall=(low - high) / (tot / 2))

    def span(self, r, a, b, soft=2.0):
        """1 between two arc positions of a ramp, softened at the ends."""
        return smoothstep(a - soft, a, r.s) * (1 - smoothstep(b, b + soft, r.s))

    def bund(self, P, q, height, seed):
        """Safety windrow profile at distance q from the crest."""
        z = float(np.interp(q, [0.35, 1.05, 1.35, 2.20], [0, 1, 1, 0]))
        return z * height * (1 + 0.28 * self.low(P, 2.2, seed)) + (0.06 * self.low(P, 0.8, seed + 1, 2) * (height > 0.5) if z > 0 else 0)

    # -------------------------------------------------------------------- natural surface
    def surface(self):
        L, K = self.L, self.K
        line = [(L.x_r2, L.crest1 - 1), (L.x_r2, L.y_out), (L.x_out, L.y_out)]
        rim = self.ring(self.c1 + 7.4, Z[0])
        edge = np.column_stack([K.O, np.full(self.n, Z[0])])
        soil = lambda P: np.full(len(P), SOIL)                                # noqa: E731
        for i in range(31):
            f = i / 30
            P = edge * (1 - f) + rim * f
            fade = smoothstep(0, 0.30, f) * (1 - smoothstep(0.80, 1.0, f) * 0.8) * self.route(P, line, 1.0, 1.5)
            P[:, 2] += fade * (0.80 * self.low(P, 26, 31) + 0.24 * self.low(P, 5.5, 32) + 0.06 * self.low(P, 1.4, 33, 2))
            P[:, 2] = self._receiving(P)
            self.add(P, 0, "surface" if i else None, soil, None)
        D = self.drain[0]
        wall = np.maximum(D.h / TD, 0.04)
        gap = np.where(self.north, smoothstep(0.55, 1.1, np.abs(self.x - L.x_r2)), 1.0) * (1 - self.span(self.ramp[0], self.ramp[0].a - 1, self.ramp[0].s0 + 6))
        u, _ = self.arc(self.c1 + 3.5)
        v, prev = np.zeros(self.n), self.rows[-1][0]
        seq = [(6.55, 0, 0), (4.75 + 0.35 + wall, 0, 0), (4.75 + 0.35 + wall / 2, 0.5, 0), (5.10, 1, 0), (4.75, 1, 1), (4.40, 1, 1), (4.75 - 0.35 - wall / 2, 0.5, 0),
               (4.75 - 0.35 - wall, 0, 0), (3.0, 0, 0)] + [(q, 0, 0) for q in (2.20, 1.75, 1.35, 1.05, 0.70, 0.35)]
        for q, deep, bed in seq:
            P = self.ring(self.c1 + q, Z[0])
            P[:, 2] += -D.h * deep + 0.035 * self.low(P, 1.1, 34, 2) * self.route(P, line)
            if np.isscalar(q) and q <= 2.2:
                P[:, 2] += self.bund(P, q, gap, 35)
            P[:, 2] = self._receiving(P)
            v = v + np.linalg.norm(P - prev, axis=1)
            self.add(P, v, "crest", (lambda P: np.full(len(P), MUD)) if bed else soil, u)
            prev = P
        return v, u

    def _receiving(self, P):
        """Receiving channel for the outfall, running to the north edge of the block."""
        L = self.L
        q = np.abs(P[:, 0] - L.x_rec)
        cut = Z[0] - C.OUT_DEPTH - 0.004 * (P[:, 1] - L.y_out) + np.maximum(0, q - L.out_bed) / C.OUT_SLOPE
        z = np.where(self.north & (q < 4.3) & (P[:, 1] > L.crest1 + 4.0), np.minimum(P[:, 2], cut), P[:, 2])
        seat = self.north & (np.abs(P[:, 1] - L.y_out) < 1.60) & (P[:, 0] > L.x_out + 0.95) & (P[:, 0] < L.x_out + 5.35)
        return np.where(seat, z - 0.20, z)                                    # room for the concrete structure

    # -------------------------------------------------------------------- bench face with its ramp
    def face(self, i, crest_off, tags, x_riser, x_chute):
        """Face i between two levels. Rows follow the seam boundaries, so slots change along edges."""
        z1, z0, R, n = Z[i], Z[i + 1], self.ramp[i], self.n
        mid = crest_off - H * COT / 2 - R.w / 2
        sm = seams(self.ring(mid, 0)[:, :2])
        arc, _ = self.arc(mid)
        cuts = [np.full(n, z1)] + [np.clip(sm[t], z0 + 0.35, z1 - 0.35) for t in tags] + [np.full(n, z0)]
        lev = [cuts[0]]
        for a, b in zip(cuts[:-1], cuts[1:]):
            m = max(1, int(round(float(np.mean(a - b)) / SIN / C.TERRAIN_ROW)))
            lev += [a + (b - a) * j / m for j in range(1, m + 1)]
        dz = float(np.mean(-np.diff(np.array(lev), axis=0)))
        mask, groove = np.ones(n), np.zeros(n)
        q = np.abs(self.x - x_riser)
        mask = np.where(self.north, smoothstep(0.75, 1.7, q), mask)            # trimmed for the pipe brackets
        if x_chute is not None:
            q = np.abs(self.x - x_chute)
            mask = np.where(self.north, mask * smoothstep(1.05, 2.0, q), mask)
            groove = np.where(self.north, 0.53 * (1 - np.clip((q - 0.60) / 0.45, 0, 1)), 0.0)

        def pt(d, z):
            P = self.ring(d, z)
            P[:, :2] += self.K.N * (face_relief(arc, P[:, 2], P[:, :2], z0, z1) * mask + groove)[:, None]
            return P
        off_o = crest_off - (z1 - R.z) * COT
        off_i = off_o - R.w
        crest, toe = pt(crest_off, lev[0]), pt(crest_off - H * COT - R.w, lev[-1])
        top, bot, none = R.z >= z1 - 1e-6, R.z <= z0 + 1e-6, R.w == 0
        eo = np.where(top[:, None], crest, np.where((bot & none)[:, None], toe, pt(off_o, R.z)))
        ei = np.where(none[:, None], eo, np.where(bot[:, None], toe, pt(off_i, R.z)))
        up, lo = [], []
        for z in lev[1:-1]:
            cl = z <= R.z + 0.38 * dz
            up.append([np.where(cl[:, None], eo, pt(crest_off - (z1 - z) * COT, z)), (z1 - np.where(cl, R.z, z)) / SIN])
            cl = z >= R.z - 0.38 * dz
            lo.append([np.where(cl[:, None], ei, pt(off_i - (R.z - z) * COT, z)), (z1 - np.where(cl, R.z, z)) / SIN])
        return SimpleNamespace(i=i, crest=crest, toe=toe, eo=eo, ei=ei, up=up, lo=lo, arc=arc, off_o=off_o, groove=groove)

    def ramp_rows(self, F):
        """Cross-section of the ramp: side drain, two wheel tracks, windrow on the open side."""
        R = self.ramp[F.i]
        open_side = smoothstep(R.s0 - 1, R.s0 + 5, R.s) * (1 - smoothstep(R.s1 - 9, R.s1 - 5, R.s))
        side = smoothstep(R.s0 + 7, R.s0 + 13, R.s) * (1 - smoothstep(R.s1 - 5, R.s1 - 2, R.s))
        u, _ = self.arc(F.off_o - R.w / 2)
        out = []
        for q in (0.30, 1.00, 1.70, 2.35, 3.05, 3.75, 4.45, 5.15, 5.85, 6.55, 7.25, 7.95, 8.80, 9.25, 9.65, 9.95, 10.65):
            cl = q >= R.w - 0.12
            P = self.ring(F.off_o - q, R.z)
            e = R.w - q                                                       # distance from the open edge
            P[:, 2] += -0.34 * side * max(0.0, 1 - abs(q - 1.0) / 0.70) - 0.018 * np.clip(e - 2.2, 0, 20) * (q > 1.7)
            P[:, 2] -= 0.05 * (abs(abs(q - 5.5) - 1.2) < 0.45) * (R.w > 9)
            P[:, 2] += np.interp(-e, [-2.20, -1.35, -1.05, -0.35], [0, 1, 1, 0]) * open_side * (1.0 + 0.25 * self.low(P, 2.2, 41))
            P[:, 2] += 0.05 * self.low(P, 1.2, 42, 2) * np.clip(e, 0, 1)
            out.append([np.where(cl[:, None], F.ei, P), np.where(cl, R.w, q)])
        return out, u

    def berm(self, F, toe_off, b, D, below, gap, line, land, trims):
        """From the toe to the next crest: scree, interceptor trench, lane, windrow. `below` is the
        face underneath, `gap` its windrow mask."""
        z0, n = Z[F.i + 1], self.n
        wall = np.maximum(D.h / TD, 0.04)
        li = CT + 0.30 + wall
        u, _ = self.arc(toe_off - b / 2)
        scree = (0.16 + 0.40 * np.maximum(0, self.low(F.toe, 3.0, 51) + 0.35)) * (1 - land)
        for x in trims:
            scree = np.where(self.north & (np.abs(self.x - x) < 1.3), 0.0, scree)
        seq = [(0.28, "scree"), (0.55, "scree"), (CT - 0.30 - wall, "lip"), (CT - 0.30 - wall / 2, "mid"), (CT - 0.30, "bed"), (CT, "bed"), (CT + 0.30, "bed"), (CT + 0.30 + wall / 2, "mid"), (li, "lip")]
        seq += [(li + (b - 2.20 - li) * f, "lane") for f in np.linspace(0, 1, 10)[1:-1]] + [(b - q, q) for q in (2.20, 1.75, 1.35, 1.05, 0.70, 0.35)]
        slot = {"scree": ROCK, "lip": ROAD, "mid": ROCK, "lane": ROAD}
        out, v, prev, bed_seen = [], np.zeros(n), F.toe, 0
        for t, kind in seq:
            shift = below.groove * (1 - kind / 2.2) if not isinstance(kind, str) else 0.0       # keep the order behind a chute notch
            P = self.ring(toe_off - t + shift, z0)
            m = self.route(P, line)
            if kind == "scree":
                P[:, 2] += scree * (1 - t / 0.55) ** 1.3
            elif kind in ("bed", "mid"):
                P[:, 2] -= D.h * (1.0 if kind == "bed" else 0.5)
            if isinstance(kind, str) and kind != "scree":                      # lane drains towards the trench, also over a culvert
                P[:, 2] -= 0.020 * np.clip(b - 2.2 - t, 0, 20) * m * ((1 - D.h / D.depth) if kind == "bed" else 1.0)
            P[:, 2] += (0.045 * self.low(P, 1.3, 52, 2) + 0.07 * self.low(P, 5.0, 54, 2)) * m
            if not isinstance(kind, str):
                P[:, 2] += self.bund(P, kind, gap, 53)
            v = v + np.linalg.norm(P - prev, axis=1)
            s_ = slot.get(kind, ROCK)
            if kind == "bed":
                s_ = MUD if bed_seen else ROCK
                bed_seen += 1
            out.append([P, v, s_])
            prev = P
        return out, u

    def chute_cut(self, arrays, toe_off, x_c, z0):
        """Open cut from the trench across the berm to the chute inlet, and its exit in the face."""
        q = np.abs(self.x - x_c)
        side = np.clip((q - 0.60) / 0.45, 0, None) * (C.DRAIN_DLOW + 0.05)
        for P in arrays:
            t = toe_off - (P[:, 1] - self.L.toe3)
            cut = z0 - C.DRAIN_DLOW - 0.04 - 0.006 * np.clip(t - CT, 0, 20) + side
            act = self.north & (q < 1.3) & (t > CT - 0.05)
            P[:, 2] = np.where(act, np.minimum(P[:, 2], cut), P[:, 2])

    def outlet_cut(self, arrays, toe_off, x_c, z0):
        """Notch below a chute, from the toe into the trench."""
        q = np.abs(self.x - x_c)
        for P in arrays:
            t = np.clip(toe_off - (P[:, 1] - self.L.toe3), 0, 9)
            cut = z0 - 0.20 - 0.40 * t + np.clip((q - 0.60) / 0.45, 0, None) * 1.2
            P[:, 2] = np.where(self.north & (q < 1.3) & (t < 1.5), np.minimum(P[:, 2], cut), P[:, 2])

    def stack(self, F, ramp, band_above, slot_above, u_above):
        """Append crest, upper face, ramp, lower face and toe as rows."""
        ramp_r, ramp_u = ramp
        z1, n, nm = Z[F.i], self.n, f"face{F.i + 1}"
        R = self.ramp[F.i]
        geo = lambda P: rock_type(P[:, 2], P[:, :2])                          # noqa: E731
        first = len(self.rows)

        def two(P, v_end, v_start, band, slot, u):                            # a row shared by two UV bands
            self.rows.append((P, np.broadcast_to(v_end, (n,)).copy(), np.broadcast_to(v_start, (n,)).copy()))
            self.bands.append((band, slot, u))
        two(F.crest, self.rows[-1][1] + np.linalg.norm(F.crest - self.rows[-1][0], axis=1), 0.0, band_above, slot_above, u_above)
        up0 = len(self.rows)
        for P, v in F.up:
            self.add(P, v, nm, geo, F.arc)
        vr = (z1 - R.z) / SIN
        two(F.eo, vr, 0.0, nm, geo, F.arc)
        for P, v in ramp_r:
            self.add(P, v, f"ramp{F.i + 1}", lambda P: np.full(len(P), ROAD), ramp_u)
        two(F.ei, R.w, vr, f"ramp{F.i + 1}", lambda P: np.full(len(P), ROCK), ramp_u)
        lo0 = len(self.rows)
        for P, v in F.lo:
            self.add(P, v, nm, geo, F.arc)
        two(F.toe, (z1 - Z[F.i + 1]) / SIN, 0.0, nm, geo, F.arc)
        # where the ring closes, the last column has its face rows in `up`, the first one in `lo`
        last = len(self.rows) - 1
        self.stitch.append((first, last, [(first, first)] + [(up0 + j, lo0 + j) for j in range(len(F.up))] + [(last, last)], nm, geo))

    # -------------------------------------------------------------------- everything above the floor
    def walls(self):
        L = self.L
        v, u = self.surface()
        F = [self.face(0, self.c1, ["soil", "rid1", "rid0"], L.x_r2, None),
             self.face(1, self.c2, ["a1", "a0"], L.x_r2, L.x_ch_a),
             self.face(2, self.c3, ["f1"], L.x_r1, L.x_ch_b)]

        def gap(i, pipe, chute):
            r = self.ramp[i]
            m = 1 - self.span(r, r.a - 1, r.s0 + 6)
            for x, hw in ((pipe, 0.55), (chute, 1.02)):
                m = np.where(self.north, m * smoothstep(hw, hw + 0.5, np.abs(self.x - x)), m)
            return m
        land = [self.span(r, r.s1 - 1, r.b + 1) for r in self.ramp]
        self.land = land
        line1 = [(L.x_r2, L.crest2 - 1), (L.x_r2, L.toe1 + 1)]
        line2 = [(L.x_r1, L.crest3 - 1), (L.x_r1, L.y_ew), (L.x_r2, L.y_ew), (L.x_r2, L.toe2 + 1)]
        B1 = self.berm(F[0], self.t1, self.b1, self.drain[1], F[1], gap(1, L.x_r2, L.x_ch_a), line1, land[0], (L.x_r2,))
        B2 = self.berm(F[1], self.t2, self.b2, self.drain[2], F[2], gap(2, L.x_r1, L.x_ch_b), line2, land[1], (L.x_r2, L.x_ch_a))
        t1, t2 = L.toe1 - L.toe3, L.toe2 - L.toe3
        for B, f, x_c, toe_off, z0 in ((B1, F[1], L.x_ch_a, t1, Z[1]), (B2, F[2], L.x_ch_b, t2, Z[2])):
            self.chute_cut([r[0] for r in B[0]] + [f.crest, f.eo, f.ei] + [r[0] for r in f.up] + [r[0] for r in f.lo], toe_off, x_c, z0)
        self.outlet_cut([F[1].toe] + [r[0] for r in B2[0][:5]], t2, L.x_ch_a, Z[2])
        R = [self.ramp_rows(f) for f in F]                                    # after the cuts, they share edge points
        self.F3 = F[2]
        rock = lambda P: np.full(len(P), ROCK)                                # noqa: E731
        self.stack(F[0], R[0], "crest", lambda P: np.full(len(P), SOIL), u)
        for P, v, s in B1[0]:
            self.add(P, v, "berm1", lambda P, s=s: np.full(len(P), s), B1[1])
        self.stack(F[1], R[1], "berm1", rock, B1[1])
        for P, v, s in B2[0]:
            self.add(P, v, "berm2", lambda P, s=s: np.full(len(P), s), B2[1])
        self.stack(F[2], R[2], "berm2", rock, B2[1])
        self.n_wall = len(self.rows)

    # -------------------------------------------------------------------- floor and sump
    def floor(self):
        """Toe drain in full resolution, then rows towards the sump with fewer and fewer columns."""
        L, K, n = self.L, self.K, self.n
        D, toe = self.drain[3], self.F3.toe
        wall = np.maximum(D.h / TD, 0.04)
        line = [(L.head_x + 1, L.head_y), (L.x_r1, L.head_y), (L.x_r1, L.toe3 + 1)]
        pads = [(L.pad[0][0] - 3.3, L.pad[1][0] + 3.3, -2.1, 9.1), (L.head_x - 0.6, L.head_x + 7.6, L.head_y - 1.3, L.head_y + 1.7)]

        def flat(P):
            m = self.route(P, line, 1.0, 1.2)
            for xa, xb, ya, yb in pads:
                d = np.hypot(np.maximum(np.maximum(xa - P[:, 0], P[:, 0] - xb), 0), np.maximum(np.maximum(ya - P[:, 1], P[:, 1] - yb), 0))
                m = np.minimum(m, smoothstep(0.1, 2.0, d))
            return m

        def channel(P):
            """Cut for the concrete-lined channel from the toe drain to the sump."""
            q = np.abs(P[:, 0] - L.x_chan)
            lip = -0.005 - C.CHANNEL_FALL * (L.y_chan_top - P[:, 1])
            cut = np.interp(q, [0.40, 0.80, 0.88, 1.25], [-0.85, -0.10, 0.0, 0.16]) + lip          # bed, side, level with the lip, ground
            act = (P[:, 1] > C.SUMP_Y + C.SUMP_B - 0.6) & (P[:, 1] < L.toe3 - 1.5) & (q < 1.3)
            return np.where(act, np.minimum(P[:, 2], cut), P[:, 2])
        scree = (0.14 + 0.34 * np.maximum(0, self.low(toe, 3.0, 61) + 0.35)) * (1 - self.land[2])
        scree = np.where(self.north & (np.minimum(np.abs(self.x - L.x_r1), np.abs(self.x - L.x_ch_b)) < 1.3), 0, scree)
        nodes = []
        for t, kind in ((0.28, "scree"), (0.55, "scree"), (CT - 0.30 - wall, "lip"), (CT - 0.30 - wall / 2, "mid"), (CT - 0.30, "bed"), (CT, "bed"), (CT + 0.30, "bed"), (CT + 0.30 + wall / 2, "mid"), (CT + 0.30 + wall, "lip")):
            P = self.ring(-t, 0.0)
            P[:, 2] += {"scree": scree * (1 - (t if np.isscalar(t) else 0) / 0.55) ** 1.3 if kind == "scree" else 0, "lip": 0, "mid": -D.h / 2, "bed": -D.h}[kind]
            P[:, 2] += 0.03 * self.low(P, 1.3, 62, 2) * flat(P)
            nodes.append([P, kind])
        self.outlet_cut([toe] + [q[0] for q in nodes[:5]], 0.0, L.x_ch_b, Z[3])
        u, _ = self.arc(-1.4)
        v, prev, beds = np.zeros(n), toe, 0
        for P, kind in nodes:
            P[:, 2] = channel(P)
            v = v + np.linalg.norm(P - prev, axis=1)
            s = {"scree": ROCK, "lip": ROAD, "mid": ROCK, "bed": MUD if beds else ROCK}[kind]
            beds += kind == "bed"
            self.add(P, v, "floordrain", lambda P, s=s: np.full(len(P), s), u)
            prev = P
        Q = prev[:, :2]
        dist = np.linalg.norm(K.S - Q, axis=1)
        open_ = smoothstep(-9.6, -7.0, K.S[:, 0]) * (1 - smoothstep(11.2, 13.4, K.S[:, 0]))
        keep = np.where(K.S[:, 1] > C.SUMP_Y + C.SUMP_B - 4.1, 1 - open_, 1.0)                     # no windrow at pumps and channel
        road, mud = (lambda P: np.full(len(P), ROAD)), (lambda P: np.full(len(P), MUD))
        track = np.array([(-34, 13), (-27, 15.5), (-19.5, 13.5), (-15, 6), (-12.5, -1.5), (-15.5, -8), (-22, -9.5), (-28.5, -4), (-29, 5), (-27, 15.5)], float)
        track = spline(np.column_stack([track, np.zeros(len(track))]), 10)[:, :2]

        def ruts(P):
            """Wheel tracks of the service vehicles between the ramp and the station."""
            d = np.full(len(P), 1e9)
            for a, b in zip(track[:-1], track[1:]):
                t = np.clip(((P[:, :2] - a) @ (b - a)) / float((b - a) @ (b - a)), 0, 1)
                d = np.minimum(d, np.linalg.norm(P[:, :2] - (a + t[:, None] * (b - a)), axis=1))
            e = np.abs(d - 1.15)
            return -0.085 * np.clip(1 - e / 0.42, 0, 1) + 0.045 * np.clip(1 - np.abs(e - 0.62) / 0.30, 0, 1)
        inner = []
        for kind, q in [("f", f) for f in np.linspace(0, 1, 43)[1:-1]] + [("d", d) for d in (1.80, 1.30, 0.95, 0.75, 0.35, 0.0)]:
            f = (dist - 1.8) * q / dist if kind == "f" else (dist - q) / dist
            P = np.column_stack([Q + (K.S - Q) * f[:, None], np.zeros(n)])
            m = flat(P)
            P[:, 2] = (0.05 * self.low(P, 1.5, 63) + 0.11 * self.low(P, 8.0, 64) + ruts(P)) * m
            if kind == "d":                                                   # low windrow around the sump, open at pumps and channel
                P[:, 2] = P[:, 2] * 0.5 + np.interp(-q, [-1.80, -0.95, -0.75, 0.0], [0, 1, 1, 0]) * 0.55 * keep * (1 + 0.3 * self.low(P, 1.8, 65))
            P[:, 2] = channel(P)
            inner.append((P, "floor", road if kind == "f" or q > 0.4 else mud))
        ts = math.tan(math.radians(C.SUMP_DEG))
        levels = np.linspace(0, C.Z_SUMP, 15)
        for above, z in zip(levels[:-1], levels[1:]):
            P = np.column_stack([K.S + K.SN * (-z / ts), np.full(n, z)])
            o = (0.24 * fbm(P / 1.6, 3, 66) + 0.34 * fbm(P / 5.0, 2, 67)) * smoothstep(0, 0.8, -z) * (1 - 0.7 * smoothstep(2.5, 5.5, -z))
            qx = np.abs(P[:, 0] - L.x_chan)
            o += np.where(self.north, 0.30 * (1 - np.clip((qx - 0.45) / 0.6, 0, 1)), 0)               # washed-out groove below the channel
            P[:, :2] -= K.SN * (o * np.clip((z - C.Z_SUMP) / 0.8, 0, 1))[:, None]
            wet = (above + z) / 2 < C.Z_WATER + 0.45
            inner.append((P, "sumpwall", mud if wet else (lambda P: np.full(len(P), ROCK))))
        edge = K.S + K.SN * (-C.Z_SUMP / ts)
        axis = np.column_stack([np.clip(edge[:, 0], C.SUMP_X - 9.5, C.SUMP_X + 9.5), np.full(n, C.SUMP_Y)])
        for f in (0.18, 0.40, 0.65):
            inner.append((np.column_stack([edge * (1 - f) + axis * f, np.full(n, C.Z_SUMP)]), "sumpfloor", mud))
        return inner

    # -------------------------------------------------------------------- skin
    def mesh(self):
        self.walls()
        inner = self.floor()
        L, K, n = self.L, self.K, self.n
        nr = len(self.rows)
        idx = np.arange(nr * n).reshape(nr, n)
        nxt = np.roll(np.arange(n), -1)
        V = [r[0] for r in self.rows]
        F, UV, MI, IS = [], [], [], []
        slots = np.array([mat_id(s) for s in SLOT])
        names = {}
        sect = np.select([K.seg == 0, (K.seg == 1) | (K.seg == 2) & (K.t < 0.4999), (K.seg == 2) | (K.seg == 3), K.seg == 4,
                          (K.seg == 5) | (K.seg == 6) & (K.t < 0.4999)], [0, 1, 2, 3, 4], 5)

        def put(f, uv, slot, band, sec):
            F.append(f)
            UV.append(uv)
            MI.append(slots[slot])
            IS.append(np.broadcast_to(names.setdefault(band, len(names)) * 16 + sec, (len(f),)))
        skip = np.zeros((nr, n), bool)
        for first, last, pairs, nm, geo in self.stitch:
            skip[first:last, n - 1] = True
        for j in range(nr - 1):
            band, slot, u = self.bands[j]
            a, b = V[j], V[j + 1]
            f = np.stack([idx[j], idx[j + 1], idx[j + 1][nxt], idx[j][nxt]], 1)
            if u is None:
                uv = np.stack([a[:, :2], b[:, :2], b[nxt][:, :2], a[nxt][:, :2]], 1)
            else:
                va = self.rows[j][2] if self.rows[j][2] is not None else self.rows[j][1]
                vb = self.rows[j + 1][1]
                u1 = np.r_[u[1:], u[-1] + np.linalg.norm(b[0, :2] - b[-1, :2])]
                uv = np.stack([np.stack([u, -va], 1), np.stack([u, -vb], 1), np.stack([u1, -vb[nxt]], 1), np.stack([u1, -va[nxt]], 1)], 1)
            k = ~skip[j]
            put(f[k], uv[k], slot((a + b + a[nxt] + b[nxt]) / 4)[k], band, (sect if j < self.n_wall - 1 else np.full(n, 6))[k])
        for first, last, pairs, nm, geo in self.stitch:                       # close the faces across the seam column
            u = self.bands[first][2]
            u0, du = u[-1], 0.42
            for (a0, b0), (a1, b1) in zip(pairs[:-1], pairs[1:]):
                P = np.array([V[a0][-1], V[a1][-1], V[b1][0], V[b0][0]])
                v = [(Z[int(nm[-1]) - 1] - p[2]) / SIN for p in P]
                put(np.array([[idx[a0, -1], idx[a1, -1], idx[b1, 0], idx[b0, 0]]]), np.array([[(u0, -v[0]), (u0, -v[1]), (u0 + du, -v[2]), (u0 + du, -v[3])]]),
                    geo(P.mean(0)[None]), nm, 5)
        VX, base = [np.vstack(V)], nr * n
        # ---- floor rows with thinned columns
        fixed = self.north & (np.abs(self.x - L.x_chan) < 1.27)
        rim = np.r_[0, np.cumsum(np.linalg.norm(np.roll(K.S, -1, 0) - K.S, axis=1))]
        c0, i0, P0, vs = np.arange(n), idx[-1], V[-1], 0.0
        last_full = None
        for r, (P, band, slot) in enumerate(inner):
            c1 = self._thin(c0, fixed) if r in (30, 50) else c0
            P1 = P[c1]
            i1 = base + np.arange(len(c1))
            base += len(c1)
            VX.append(P1)
            dv = float(np.linalg.norm(P - last_full, axis=1).mean()) if band == "sumpwall" else 0.0
            f, uv = self._join(c0, i0, P0, c1, i1, P1, rim if band == "sumpwall" else None, vs, vs + dv)
            vs += dv
            put(f, uv, slot(f), band, 6)
            c0, i0, P0, last_full = c1, i1, P1, P
        cap = fill(P0[::-1, :2])
        ids, xy = i0[::-1], P0[::-1, :2]
        ok = cap >= 0
        uv = np.zeros((len(cap), 4, 2))
        uv[ok] = xy[cap[ok]]
        put(np.where(ok, ids[np.maximum(cap, 0)], -1), uv, np.full(len(cap), MUD), "sumpfloor", 6)
        if C.TERRAIN_SKIRT:
            self._skirt(V[0], idx[0], nxt, base, VX, put, sect)
        p = Part(np.vstack(VX), np.vstack(F), np.vstack(UV), np.concatenate(MI), np.concatenate(IS), 40.0)
        self.part = weld(p, 2e-5)
        return self

    @staticmethod
    def _thin(cols, fixed):
        out, kept = [], False
        for c in cols:
            kept = fixed[c] or not kept
            if kept:
                out.append(c)
        return np.array(out)

    @staticmethod
    def _join(c0, i0, P0, c1, i1, P1, uarc, v0, v1):
        """Quads between two rings; where the inner ring skips a column, a fan of triangles."""
        n0, m = len(c0), len(c1)
        pos = {c: q for q, c in enumerate(c1)}
        sel = np.array([pos.get(c, -1) for c in c0])
        st = np.where(sel >= 0)[0]
        fs, us = [], []
        for q, s in enumerate(st):
            e = st[(q + 1) % m]
            span = (e - s) % n0 or n0
            A = [(s + r) % n0 for r in range(span + 1)]
            a, b = sel[s], sel[e]
            if span == 1:
                polys = [((0, A[0]), (1, a), (1, b), (0, A[1]))]
            else:
                h = span // 2
                polys = [((0, A[r]), (1, a), (0, A[r + 1])) for r in range(h)] + [((0, A[h]), (1, a), (1, b))] + [((0, A[r]), (1, b), (0, A[r + 1])) for r in range(h, span)]
            for pl in polys:
                ids = [(i0 if w == 0 else i1)[k] for w, k in pl]
                if uarc is None:
                    w_ = [tuple((P0 if w == 0 else P1)[k][:2]) for w, k in pl]
                else:
                    wrap = s > n0 // 2
                    w_ = []
                    for w, k in pl:
                        c = (c0 if w == 0 else c1)[k]
                        w_.append((uarc[-1] if (c == 0 and wrap) else uarc[c], -(v0 if w == 0 else v1)))
                while len(ids) < 4:
                    ids.append(-1)
                    w_.append((0, 0))
                fs.append(ids)
                us.append(w_)
        return np.array(fs), np.array(us, float)

    def _skirt(self, top, pid, nxt, base, VX, put, sect):
        """Vertical cut faces on the block edge with the strata showing."""
        sm = seams(top[:, :2])
        lev = [top[:, 2]]
        for q in ("soil", "rid1", "rid0", "a1", "a0", "f1"):
            lev.append(np.minimum(sm[q], lev[-1] - 0.02))
        lev += [np.full(self.n, -0.6), np.full(self.n, C.Z_BASE)]
        full = [lev[0]]
        for a, b in zip(lev[:-1], lev[1:]):
            m = max(1, int(round(float(np.mean(a - b)) / 2.6)))
            full += [a + (b - a) * i / m for i in range(1, m + 1)]
        o = np.r_[0, np.cumsum(np.linalg.norm(np.roll(top[:, :2], -1, 0) - top[:, :2], axis=1))]
        pz = full[0]
        for z in full[1:]:
            ids = base + np.arange(self.n)
            base += self.n
            VX.append(np.column_stack([top[:, :2], z]))
            uv = np.stack([np.stack([-o[:-1], pz], 1), np.stack([-o[1:], pz[nxt]], 1), np.stack([-o[1:], z[nxt]], 1), np.stack([-o[:-1], z], 1)], 1)
            put(np.stack([pid, pid[nxt], ids[nxt], ids], 1), uv, rock_type((pz + z) / 2, top[:, :2]), "skirt", sect)
            pid, pz = ids, z

    # -------------------------------------------------------------------- output
    def sectors(self):
        """Cut the finished mesh into sectors. Normals come from the whole mesh, so borders do not show."""
        p = self.part
        nrm = corner_normals(p)
        ck = p.I % 16
        out = []
        for c, nm in enumerate(SECTORS):
            s = ck == c
            used = np.unique(p.F[s][p.F[s] >= 0])
            rm = np.full(len(p.V), -1)
            rm[used] = np.arange(len(used))
            f = np.where(p.F[s] >= 0, rm[np.maximum(p.F[s], 0)], -1)
            out.append((f"SM_MinePit_Terrain_{nm}", Part(p.V[used], f, p.UV[s], p.M[s], p.I[s], p.A[s]), nrm[s]))
        return out

    def crossings(self):
        """Culvert positions where the ramp crosses the drains: (point, direction, invert height)."""
        out = []
        for D, z in zip(self.drain, Z):
            P = self.ring(D.off, z)
            k = D.cross
            t = P[(k + 6) % self.n] - P[k - 6]
            c = (P[(k + 14) % self.n] + P[k - 14]) / 2 * 0.5 + P[k] * 0.5      # chord of the curved trench
            out.append((np.array([c[0], c[1], z]), unit(t), z - D.depth[k]))
        return out


def build():
    return Pit().mesh()

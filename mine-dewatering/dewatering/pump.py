"""Skid-mounted, vacuum-primed diesel dewatering pump (Multiflo MF420EXHV class, unbranded).

Working space while modelling: x runs from the radiator end (0) to the suction end (6.24), +y is
the service side with control panel, walkway and discharge line, z = 0 is the underside of the
base frame. Positions follow the side elevation in the Weir brochure (7.1 mm per pixel).
`unit()` adds the heavy tow skid underneath and recentres everything.
"""
import math

import numpy as np

from . import config as C
from .asset import Asset, box_hull, disc_hull, hull
from .core import *  # noqa: F401,F403
from .pipes import G2, N, STEEL, bead, flange_end, hollow, steel_wall
from .valves import _torus, ball_valve, butterfly_part, cast_flange, check_valve_part, dial, oval, upright

PAINT, DARK, GALV, STN = "M_Painted_Steel", "M_Painted_Steel_Dark", "M_Galvanized_Steel", "M_Stainless_Steel"
IRON, BARE, ENG, CORE = "M_Cast_Iron", "M_Bare_Steel", "M_Engine_Paint", "M_Radiator_Core"
BRASS, RED, RUB, BLK, GLS, FACE = ("M_Brass_Fitting", "M_Safety_Paint", "M_Rubber_Hose", "M_Black_Plastic", "M_Glass", "M_Gauge_Face")
U = C.PUMP
L, W, HB = U["base_L"], U["base_W"], U["base_H"]
CZ = U["shaft_z"]
YS = W / 2


def yz(poly, t, x=0.0, mat=PAINT, b=0.0, holes=()):
    """Plate in the y-z plane, from x to x + t."""
    return prism(poly, t, mat, b, holes).xf(np.array([[0, 0, 1.0], [1, 0, 0], [0, 1, 0]]), (x, 0, 0)).outward()


def xz(poly, t, y=0.0, mat=PAINT, b=0.0, holes=()):
    """Plate in the x-z plane, centred on y."""
    return plate(poly, t, "xz", mat, b, holes, (0, y, 0))


def hose(pts, r, n=10, R=None, mat=RUB, ends=True, fit=GALV, step=14, smooth_path=False):
    """Hydraulic-type hose through waypoints with crimped fittings at both ends."""
    P = spline(pts, 8) if smooth_path else fillet(pts, R or 6 * r, step)
    p = [tube(P, r, n, mat)]
    if ends:
        for e, d in ((P[0], P[1] - P[0]), (P[-1], P[-2] - P[-1])):
            f = join([cyl(r * 1.28, r * 3.2, 10, fit, r * 0.15), nut(round(r * 3.0, 4), round(r * 1.1, 4), fit).move(-r * 1.0)])
            p.append(aim(f, e, d))
    return join(p)


def droop(p0, d0, p1, d1, r, sag=0.0, k=0.45, n=10, seg=18, mat=RUB, ends=True, fit=GALV):
    """Hose that leaves and enters its fittings in the given directions and hangs in between."""
    P = hermite(p0, d0, p1, d1, seg, k, sag)
    p = [tube(P, r, n, mat)]
    if ends:
        for e, d in ((P[0], d0), (P[-1], -np.asarray(d1, float))):
            f = join([cyl(r * 1.28, r * 3.2, 10, fit, r * 0.15), nut(round(r * 3.0, 4), round(r * 1.1, 4), fit).move(-r * 1.0)])
            p.append(aim(f, e, d))
    return join(p)


def belt(circles, w, h, mat=RUB, step=12):
    """Belt around pulleys: circles are (y, z, r) in the y-z plane, belt centred on x = 0."""
    pts = np.vstack([circle2(r, 72, y, z) for y, z, r in circles])
    hullp = _hull2(pts)
    d = np.linalg.norm(np.roll(hullp, -1, 0) - hullp, axis=1)
    o = hullp
    i = inset2(o, h)
    nrm = len(o)
    secs = np.stack([np.column_stack([np.full(nrm, x), q]) for x, q in ((-w / 2, i), (-w / 2, o), (w / 2, o), (w / 2, i))], 1)
    s = np.r_[0, np.cumsum(d)]
    per = np.array([0, h, h + w, 2 * h + w])
    g = grid(secs, np.broadcast_to(s[:, None], (nrm + 1, 4)), np.broadcast_to(per[None], (nrm + 1, 4)), mat, 30, close_i=True)
    q = grid(secs[:, [3, 0]], np.broadcast_to(s[:, None], (nrm + 1, 2)), np.broadcast_to(np.array([[0, w]]), (nrm + 1, 2)), mat, 30, close_i=True)
    return weld(join([g, q])).outward()


def _hull2(P):
    P = P[np.lexsort((P[:, 1], P[:, 0]))]

    def half(Q):
        h = []
        for p in Q:
            while len(h) > 1 and (h[-1][0] - h[-2][0]) * (p[1] - h[-2][1]) - (h[-1][1] - h[-2][1]) * (p[0] - h[-2][0]) <= 1e-12:
                h.pop()
            h.append(p)
        return h[:-1]
    return np.array(half(P) + half(P[::-1]))


# ==================================================================== base frame / fuel cell
def base():
    prof = [(0, 0.27), (0.42, 0), (L - 0.42, 0), (L, 0.27), (L, HB), (0, HB)]
    pk = [(1.99, 2.44), (3.78, 4.24)]
    holes = [[(a, 0.05), (b, 0.05), (b, 0.17), (a, 0.17)] for a, b in pk]
    p = [xz(prof, W, 0, DARK, 0.006, holes)]
    for s in (-1, 1):
        y = s * YS
        for a, b in pk:                                                       # fork pocket frames
            for z, h in ((0.040, 0.02), (0.180, 0.02)):
                p.append(box(b - a + 0.08, 0.016, h, 0.003, DARK, ((a + b) / 2, y + s * 0.006, z)))
            for x in (a - 0.01, b + 0.01):
                p.append(box(0.02, 0.016, 0.16, 0.003, DARK, (x - 0.01 if x < (a + b) / 2 else x + 0.01, y + s * 0.006, 0.11)))
        p.append(box(L - 0.02, 0.05, 0.05, 0.005, DARK, (L / 2, y - s * 0.012, HB - 0.020)))      # deck edge angle
        for x in (0.10, L - 0.10):                                            # tie-down bosses
            p.append(ring(0.030, 0.062, 0.022, 20, DARK, 0.003).rz(90 * s).move(x, y - s * 0.002, 0.49))
        for x in (1.05, 2.72, 3.50, 5.10):                                    # stiffener plates
            p.append(xz([(x - 0.006, 0.02), (x + 0.006, 0.02), (x + 0.006, HB - 0.05), (x - 0.006, HB - 0.05)], 0.05, y + s * 0.018, DARK))
        for x0, x1 in ((0.70, 0.98), (4.50, 4.96)):                           # clean-out covers
            cx, w = (x0 + x1) / 2, x1 - x0
            p.append(plate(rect2(w, 0.30, 0.03, 3), 0.012, "xz", DARK, 0.002, at=(cx, y + s * 0.006, 0.33)))
            for a in np.linspace(-w / 2 + 0.03, w / 2 - 0.03, 4 if w < 0.4 else 5):
                for z in (0.33 - 0.125, 0.33 + 0.125):
                    p.append(bolt(0.010, mat=GALV).rz(90 * s).move(cx + a, y + s * 0.012, z))
    for e, s in ((0.0, -1), (L, 1)):                                          # end plates: lifting / tow lugs
        for y in (-0.72, 0.72):
            lug = round_poly([(0, -0.10), (0.13, -0.10), (0.13, 0.10), (0, 0.10)], [0, 0.075, 0.075, 0], 7)
            q = plate(lug, 0.032, "xz", DARK, 0.003, holes=[circle2(0.031, 14, 0.066, 0)])
            p.append((q if s > 0 else q.rz(180)).move(e - s * 0.004, y, 0.50))
        p.append(box(0.03, 0.03, 0.02, 0.003, BRASS, (e + s * 0.01, 0.2, 0.34)))
    # fuel filler, breather and fuel level glass on the far side
    fy = -YS + 0.14
    p.append(upright(lathe([(0, 0), (0, 0.055), (0.05, 0.055), (0.05, 0.062), (0.06, 0.062), (0.06, 0)], 24, DARK), 3.62, fy, HB - 0.004))
    p.append(upright(lathe([(0, 0), (0, 0.066), (0.006, 0.070), (0.034, 0.070), (0.042, 0.060), (0.044, 0)], 24, BLK), 3.62, fy, HB + 0.056))
    p.append(box(0.10, 0.018, 0.016, 0.003, BLK, (3.62, fy, HB + 0.106)))
    p.append(tube(fillet([(3.80, fy, HB - 0.01), (3.80, fy, HB + 0.20), (3.80, fy + 0.07, HB + 0.20), (3.80, fy + 0.07, HB + 0.12)], 0.034, 20), 0.013, 10, GALV))
    gx, gy = 4.38, -YS
    p.append(box(0.06, 0.014, 0.50, 0.003, STN, (gx, gy - 0.007, 0.40)))
    p.append(cyl(0.010, 0.44, 12, GLS, axis="z", at=(gx, gy - 0.028, 0.18)))
    for z in (0.17, 0.60):
        p.append(box(0.034, 0.034, 0.034, 0.004, BRASS, (gx, gy - 0.026, z)))
    for x in (-0.022, 0.022):
        p.append(box(0.006, 0.030, 0.40, 0, STN, (gx + x, gy - 0.026, 0.385)))
    # fast-fill service points (coolant, oil, drain) with dust caps on lanyards
    for i, x in enumerate((2.86, 3.02, 3.18)):
        q = [cyl(0.034, 0.012, 20, GALV, 0.002), nut(0.056, 0.024, BRASS).move(0.012), cyl(0.024, 0.052, 18, BLK, 0.004, (0.034, 0, 0))]
        p.append(join(q).rz(-90).move(x, -YS - 0.002, 0.52))
        p.append(tube(hermite((x, -YS - 0.075, 0.505), (0, -0.4, -1), (x + 0.055, -YS - 0.006, 0.44), (0, 1, 0.2), 9, 0.8), 0.0025, 5, GALV))
    # drain valves at the low corners
    for x in (0.95, L - 0.95):
        p.append(ball_valve(0.013).ry(180).move(x, YS - 0.20, 0.008))
    return join(p)


# ==================================================================== canopy
def canopy():
    x0, x1 = 0.163, 3.465
    zf, zt = 2.442, 2.745
    t = 0.030
    top = [(YS, zf), (YS, zt - 0.03), (YS - 0.03, zt), (0.60, zt + 0.055), (0, zt + 0.075), (-0.60, zt + 0.055), (-YS + 0.03, zt), (-YS, zt - 0.03), (-YS, zf)]
    inn = [(-YS + t, zf), (-YS + t, zt - 0.05), (-0.58, zt + 0.020), (0, zt + 0.040), (0.58, zt + 0.020), (YS - t, zt - 0.05), (YS - t, zf)]
    p = [yz(top + inn, x1 - x0, x0, PAINT, 0.005)]
    face = [(YS - t, zf + 0.002), (YS - t, zt - 0.05), (0.58, zt + 0.020), (0, zt + 0.040), (-0.58, zt + 0.020), (-YS + t, zt - 0.05), (-YS + t, zf + 0.002)]
    p.append(yz(face, 0.012, x0 + 0.010, PAINT))
    p.append(yz(face, 0.012, x1 - 0.022, PAINT))
    for x in (0.95, 1.70, 2.45, 3.05):                                        # roof bows
        bow = [(YS - t, zf + 0.12), (YS - t, zt - 0.055), (0, zt + 0.036), (-YS + t, zt - 0.055), (-YS + t, zf + 0.12), (-YS + 0.10, zt - 0.11), (0, zt - 0.045), (YS - 0.10, zt - 0.11)]
        p.append(yz(bow, 0.008, x, PAINT))
    for s in (-1, 1):
        y = s * (YS - 0.013)                                                  # tucked behind the roof fascia
        # radiator bay: lower corner plate with swept foot, upper side panel
        q = [(0.20, HB), (1.37, HB), (1.12, HB + 0.05), (0.90, HB + 0.18), (0.74, HB + 0.38), (0.66, HB + 0.63), (0.20, HB + 0.63)]
        p.append(xz(q, 0.012, y, DARK, 0.002))
        p.append(xz([(0.20, HB + 0.63), (0.66, HB + 0.63), (0.66, zf + 0.02), (0.20, zf + 0.02)], 0.012, y, PAINT, 0.002))
        p.append(box(0.46, 0.022, 0.05, 0.003, PAINT, (0.43, y, HB + 0.63)))
        for x, z in ((0.26, HB + 0.12), (0.26, HB + 0.50), (0.26, HB + 0.76), (0.26, 2.32), (0.60, HB + 0.76), (0.60, 2.32)):
            p.append(bolt(0.012, mat=GALV).rz(90 * s).move(x, y + s * 0.006, z))
        # jamb of the engine bay opening with a rounded upper corner
        r = [(0.66, 1.50), (0.72, 1.50), (0.72, 2.22), (0.755, 2.33), (0.84, 2.385), (2.648, 2.385), (2.648, zf + 0.02), (0.66, zf + 0.02)]
        p.append(xz(r, 0.040, y - s * 0.010, PAINT, 0.003))
        # main column at the pump side
        col = [(2.648, HB), (3.18, HB), (3.18, zf + 0.02), (2.648, zf + 0.02)]
        p.append(xz(col, 0.012, y, PAINT, 0.002))
        for x in (2.668, 3.160):
            p.append(boxz(0.05, 0.05, zf - HB + 0.01, 0.004, PAINT, (x, y - s * 0.030, HB)))
        g = [(3.18, HB), (3.52, HB), (3.52, HB + 0.03), (3.30, HB + 0.24), (3.18, HB + 0.62)]
        p.append(xz(g, 0.014, y - s * 0.02, DARK, 0.002))
        p.append(bar((3.16, y - s * 0.05, zf + 0.06), (3.42, y - s * 0.05, zf + 0.18), 0.04, 0.05, 0.003, PAINT))
        p.append(box(0.60, 0.12, 0.014, 0.002, DARK, (2.92, y - s * 0.055, HB + 0.007)))
    p.append(box(0.06, W - 0.06, 0.12, 0.004, PAINT, (3.15, 0, zf - 0.02)))          # front header beam
    # single-point lifting eye over the centre of gravity
    eye = round_poly([(2.70, zt - 0.04), (3.05, zt - 0.04), (2.975, zt + 0.235), (2.775, zt + 0.235)], [0, 0, 0.10, 0.10], 8)
    p.append(xz(eye, 0.050, 0, PAINT, 0.004, [circle2(0.045, 18, 2.875, zt + 0.145)]))
    for s in (-1, 1):
        p.append(ring(0.045, 0.085, 0.014, 22, PAINT, 0.002).rz(90 * s).move(2.875, s * 0.024, zt + 0.145))
        p.append(xz([(2.74, zt + 0.02), (3.01, zt + 0.02), (2.875, zt + 0.02)][:2] + [(2.99, zt + 0.06), (2.76, zt + 0.06)], 0.012, s * 0.031, PAINT))
    for y in (-0.62, -0.16):                                                  # grab hoops on the roof edge
        h = fillet([(0.50, y, zt + 0.02), (0.50, y, zt + 0.34), (0.50, y + 0.36, zt + 0.34), (0.50, y + 0.36, zt + 0.02)], 0.09, 15)
        p.append(tube(h, 0.016, 12, GALV))
        for q in (0, 0.36):
            p.append(upright(cyl(0.036, 0.008, 16, GALV, 0.001), 0.50, y + q, zt + 0.048))
    for x in (0.30, 2.35):                                                    # roof corner eyes
        for s in (-1, 1):
            p.append(tube(fillet([(x - 0.035, s * 0.90, zt), (x - 0.035, s * 0.90, zt + 0.085), (x + 0.035, s * 0.90, zt + 0.085), (x + 0.035, s * 0.90, zt)], 0.034, 20), 0.009, 8, GALV))
    return join(p)


def lamp(direction, at):
    """Sealed-beam work light on a bracket."""
    q = join([lathe([(-0.050, 0), (-0.050, 0.030), (-0.030, 0.068), (0.0, 0.080), (0.022, 0.082), (0.028, 0.078), (0.028, 0.070), (0.018, 0.068), (0.018, 0)], 28, BLK),
              lathe([(0.0182, 0), (0.0182, 0.0675), (0.024, 0.066), (0.033, 0.040), (0.036, 0)], 28, GLS),
              cyl(0.013, 0.045, 12, GALV, 0.002, (-0.088, 0, 0)), box(0.008, 0.070, 0.070, 0.002, GALV, (-0.090, 0, 0)), box(0.030, 0.020, 0.022, 0.003, BLK, (-0.035, 0, -0.062))])
    return q.xf(frame_x(direction), at)


# ==================================================================== radiator, fan, end screen
def radiator():
    p = []
    w, z0, z1 = 1.78, 0.86, 2.36
    x = 0.33
    zc = (z0 + z1) / 2
    for s in (-1, 1):                                                         # side members
        p.append(section(sec_c(0.15, 0.06, 0.006, 0.006), z1 - z0 + 0.06, BLK).xf(np.array([[0, 0, -1.0], [0, s, 0], [1, 0, 0]])).outward().move(x, s * (w / 2 - 0.005), z0 - 0.03))
    p.append(box(0.17, w, 0.15, 0.030, BLK, (x, 0, z1 + 0.005)))               # top tank
    p.append(box(0.17, w, 0.15, 0.030, BLK, (x, 0, z0 - 0.075)))               # bottom tank
    for z in (z1 - 0.072, z0 + 0.002):
        p.append(box(0.19, w - 0.06, 0.014, 0.002, BLK, (x, 0, z)))
        for y in np.linspace(-w / 2 + 0.08, w / 2 - 0.08, 15):
            for s in (-1, 1):
                p.append(upright(bolt(0.008, washer=False), x + s * 0.088, y, z + 0.006))
    p.append(box(0.070, w - 0.12, z1 - z0 - 0.08, 0.0, CORE, (x, 0, zc - 0.035)))
    n = 62
    for i in range(n):                                                        # tube rows, both faces
        y = -w / 2 + 0.085 + (w - 0.17) * i / (n - 1)
        p.append(box(0.092, 0.006, z1 - z0 - 0.09, 0.0, CORE, (x, y, zc - 0.035)))
    for k in range(5):                                                        # fin packs bound the tube rows
        p.append(box(0.098, w - 0.14, 0.010, 0.0, CORE, (x, 0, z0 + 0.20 + k * 0.265)))
    p.append(upright(lathe([(0, 0), (0, 0.040), (0.028, 0.040), (0.030, 0.050), (0.052, 0.050), (0.058, 0.042), (0.060, 0)], 22, BRASS), x, 0.42, z1 + 0.075))
    # shroud: rectangular frame drawn into a ring
    R = 0.66
    zc2 = 1.60
    m = 48
    a = TAU * np.arange(m) / m + math.pi / m
    sq = []
    for t in a:
        c_, s_ = math.cos(t), math.sin(t)
        k = min((w / 2 - 0.09) / max(abs(c_), 1e-6), (0.70 if s_ > 0 else 0.68) / max(abs(s_), 1e-6))
        sq.append((k * c_, k * s_))
    sq = np.array(sq)
    circ = np.stack([R * np.cos(a), R * np.sin(a)], 1)
    rows = [(x + 0.085, sq), (x + 0.11, sq), (x + 0.20, circ * 1.03), (x + 0.235, circ), (x + 0.315, circ)]
    Q = np.stack([np.column_stack([np.full(m, xx), q[:, 0], q[:, 1] + zc2]) for xx, q in rows] +
                 [np.column_stack([np.full(m, xx), q[:, 0] * 0.992, q[:, 1] * 0.992 + zc2]) for xx, q in rows[::-1]], 1)
    per = np.r_[0, np.cumsum(np.linalg.norm(np.roll(circ, -1, 0) - circ, axis=1))]
    lw = np.r_[0, np.cumsum(np.linalg.norm(np.diff(Q, axis=1), axis=2).mean(0))]
    g = grid(Q, np.broadcast_to(per[:, None], (m + 1, 10)), np.broadcast_to(lw[None], (m + 1, 10)), BLK, 40, close_i=True)
    e = grid(Q[:, [9, 0]], np.broadcast_to(per[:, None], (m + 1, 2)), np.broadcast_to(np.array([[0, 0.006]]), (m + 1, 2)), BLK, 40, close_i=True)
    p.append(weld(join([g, e])).outward())
    # fan with eight twisted blades
    bl = []
    for r_, tw, ch in ((0.13, 46, 0.15), (0.28, 38, 0.18), (0.45, 29, 0.20), (0.625, 22, 0.19)):
        c_, s_ = math.cos(math.radians(tw)), math.sin(math.radians(tw))
        up = [(-0.5, 0.0), (-0.2, 0.020), (0.15, 0.024), (0.5, 0.004)]
        lo = [(0.5, 0.0), (0.15, 0.019), (-0.2, 0.015), (-0.5, -0.004)]
        bl.append([(u * ch * s_ + v * c_, u * ch * c_ - v * s_, r_) for u, v in up + lo])
    blade = loft(bl, ENG, 50)
    fan = join([polar(blade, 8, "x"), lathe([(-0.055, 0), (-0.055, 0.12), (-0.045, 0.145), (0.045, 0.145), (0.055, 0.12), (0.055, 0)], 28, ENG),
                polar(bolt(0.014).move(0.055, 0.085, 0), 6, "x"), cyl(0.05, 0.16, 18, BARE, 0.003, (0.05, 0, 0))])
    p.append(fan.move(x + 0.27, 0, zc2))
    # wire guard on the engine side
    gx = x + 0.345
    for r_ in (0.20, 0.30, 0.40, 0.50, 0.60, 0.685):
        p.append(_torus(r_, 0.0035, 48, 6, GALV).move(gx, 0, zc2))
    for k in range(12):
        c_, s_ = math.cos(TAU * k / 12), math.sin(TAU * k / 12)
        p.append(rod((gx + 0.004, 0.18 * c_, zc2 + 0.18 * s_), (gx + 0.004, 0.70 * c_, zc2 + 0.70 * s_), 0.004, 6, GALV))
    # louvred end screen in a bolted frame
    xs, zs0, zs1, ws = 0.185, 0.78, 2.43, 1.90
    for y in (-ws / 2, 0, ws / 2):
        p.append(boxz(0.035, 0.05, zs1 - zs0, 0.004, DARK, (xs, y, zs0)))
    for z in (zs0, (zs0 + zs1) / 2, zs1):
        p.append(box(0.029, ws - 0.01, 0.046, 0.003, DARK, (xs, 0, z)))
    for half in (-1, 1):
        for z in np.linspace(zs0 + 0.07, zs1 - 0.06, 21):
            if abs(z - (zs0 + zs1) / 2) < 0.045:
                continue
            sl = [(-0.020, -0.018), (-0.017, -0.019), (0.016, 0.018), (0.016, 0.024), (0.013, 0.024), (-0.020, -0.012)]
            b = section([(a_, b_) for a_, b_ in sl], ws / 2 - 0.05, DARK).rz(90).move(xs, half * ws / 4 - (ws / 2 - 0.05) / 2, z)
            p.append(b)
    for y in (-ws / 2, ws / 2):
        for z in np.linspace(zs0 + 0.1, zs1 - 0.1, 6):
            p.append(bolt(0.010).rz(180).move(xs - 0.0175, y, z))
    # coolant expansion bottle
    p.append(loft([oval(0.14, 0.20, 0.04, z=2.02), oval(0.15, 0.21, 0.05, z=2.04), oval(0.15, 0.21, 0.05, z=2.24), oval(0.10, 0.12, 0.04, z=2.28)], BLK).move(0.56, -0.86, 0))
    p.append(upright(cyl(0.030, 0.03, 18, BLK, 0.003), 0.56, -0.86, 2.275))
    p.append(droop((x, 0.42, z1 + 0.10), (0, -1, 0.2), (0.56, -0.84, 2.29), (0, -0.6, -1), 0.007, -0.02, 0.35, 8, 18, RUB, False))
    return join(p)


# ==================================================================== scrolls (pump and turbos)
def scroll(Rb, r0, r1, a_end, span=345.0, seg=44, n=18, tail=0.2, r_tail=None, mat=IRON, squash=1.0, ccw=False):
    """Spiral casing around the X axis. The section grows from r0 to r1 and leaves tangentially at
    the angle a_end (measured in y-z). Returns the shell, outlet centre, direction and radius."""
    sg = -1.0 if ccw else 1.0
    ph = TAU * np.arange(n) / n
    secs = []
    for s in np.linspace(0, 1, seg + 1):
        a = math.radians(a_end + sg * (1 - s) * span)
        r = math.sqrt(r0 * r0 + (r1 * r1 - r0 * r0) * s)
        er = np.array([0, math.cos(a), math.sin(a)])
        secs.append(er * (Rb + r) + r * (np.cos(ph)[:, None] * er + squash * np.sin(ph)[:, None] * np.array([1.0, 0, 0])))
    a = math.radians(a_end)
    er = np.array([0, math.cos(a), math.sin(a)])
    t = sg * np.array([0, math.sin(a), -math.cos(a)])
    rt = r_tail or r1
    c0 = er * (Rb + r1)
    for q in (0.25, 0.6, 1.0):
        r = r1 + (rt - r1) * q
        sq = squash + (1 - squash) * q
        secs.append(c0 + t * tail * q + r * (np.cos(ph)[:, None] * er + sq * np.sin(ph)[:, None] * np.array([1.0, 0, 0])))
    return loft(secs, mat, 50, splits=3), c0 + t * tail, t, rt


# ==================================================================== V12 diesel
def _bank(filler):
    """Head, valve covers, manifold and injection lines of the +y bank; mirrored for the other."""
    s = 1
    al = 30.0
    u = np.array([0, s * math.sin(math.radians(al)), math.cos(math.radians(al))])
    nv = np.array([0, s * math.cos(math.radians(al)), -math.sin(math.radians(al))])
    M = np.array([[1.0, 0, 0], nv * s, u]).T                                  # local x, outboard, up
    p = []
    O = np.array([0, 0, CZ])

    def put(q):
        return q.xf(M, O)
    p.append(put(box(1.50, 0.255, 0.130, 0.008, ENG, (1.84, 0, 0.485))))
    for k in range(6):                                                        # individual head joints and studs
        x = 1.84 + (k - 2.5) * 0.248
        p.append(put(box(0.010, 0.262, 0.118, 0.0, ENG, (x + 0.124, 0, 0.485))) if k < 5 else None)
        for dy in (-0.105, 0.105):
            for dx in (-0.085, 0.085):
                p.append(put(upright(bolt(0.012, mat=ENG, washer=False), x + dx, dy, 0.550)))
    for k in range(3):                                                        # valve covers
        x = 1.84 + (k - 1) * 0.497
        q = loft([oval(0.478, 0.225, 0.035, 4, 0.550), oval(0.478, 0.225, 0.035, 4, 0.562), oval(0.458, 0.205, 0.035, 4, 0.564),
                  oval(0.452, 0.198, 0.035, 4, 0.625), oval(0.430, 0.172, 0.035, 4, 0.652)], ENG, 30)
        p.append(put(q.move(x)))
        for dx in np.linspace(-0.17, 0.17, 5):
            p.append(put(box(0.014, 0.150, 0.010, 0.002, ENG, (x + dx, 0, 0.655))))
        for dx in (-0.228, 0, 0.228):
            for dy in (-0.106, 0.106):
                p.append(put(upright(bolt(0.008, mat=GALV, washer=False), x + dx, dy, 0.562)))
    if filler:                                                                # oil filler
        p.append(put(upright(lathe([(0, 0), (0, 0.034), (0.030, 0.034), (0.032, 0.044), (0.052, 0.044), (0.056, 0)], 20, BLK), 2.30, 0, 0.650)))
    # exhaust log with runners
    for k in range(6):
        x = 1.84 + (k - 2.5) * 0.248
        p.append(put(box(0.100, 0.012, 0.090, 0.004, STEEL, (x, 0.1335, 0.470))))
        p.append(put(tube(fillet([(x, 0.13, 0.470), (x, 0.195, 0.470), (x + 0.03, 0.235, 0.452)], 0.05, 20), 0.031, 12, STEEL)))
        for dz in (-0.032, 0.032):
            p.append(put(bolt(0.010, mat=STEEL).rz(90).move(x + (0.036 if dz > 0 else -0.036), 0.1395, 0.470 + dz)))
    lg = [(1.16, 0), (1.16, 0.045), (1.175, 0.054)]
    for k in range(5):                                                        # slip joints between the log pieces
        xj = 1.84 + (k - 2) * 0.248
        lg += [(xj - 0.03, 0.054), (xj - 0.028, 0.062), (xj + 0.028, 0.062), (xj + 0.03, 0.054)]
    lg += [(2.53, 0.054), (2.545, 0.056), (2.545, 0)]
    p.append(put(lathe(lg, 20, STEEL).move(0, 0.235, 0.452)))
    # fuel rail and injector lines on the inboard side
    p.append(put(cyl(0.012, 1.36, 10, GALV, at=(1.16, -0.145, 0.520))))
    for k in range(6):
        x = 1.84 + (k - 2.5) * 0.248
        p.append(put(nut(0.022, 0.016, GALV).ry(-90).move(x - 0.04, -0.145, 0.530)))
        p.append(put(tube(fillet([(x - 0.04, -0.145, 0.540), (x - 0.04, -0.145, 0.590), (x + 0.03, -0.128, 0.590), (x + 0.03, -0.100, 0.556)], 0.018, 25), 0.0038, 6, GALV)))
    return join(p)


def engine():
    p = []
    hp = [(0.28, -0.22), (0.34, -0.16), (0.34, 0.06), (0.335, 0.285), (0.3226, 0.2987), (0.0974, 0.4287), (0.05, 0.37)]
    poly = [(y, CZ + z) for y, z in hp] + [(-y, CZ + z) for y, z in hp[::-1]]
    p.append(yz(poly, 1.58, 1.055, ENG, 0.008))
    p += [_bank(True), _bank(False).mirror("y")]
    for s in (-1, 1):                                                         # crankcase doors, ribs, pan rail
        for k in range(6):
            x = 1.84 + (k - 2.5) * 0.248
            p.append(plate(rect2(0.185, 0.150, 0.03, 4), 0.014, "xz", ENG, 0.003, at=(x, s * 0.346, CZ - 0.055)))
            for dx, dz in ((-0.075, -0.058), (0.075, -0.058), (0.075, 0.058), (-0.075, 0.058)):
                p.append(bolt(0.009, mat=GALV, washer=False).rz(90 * s).move(x + dx, s * 0.353, CZ - 0.055 + dz))
            if k < 5:
                p.append(box(0.016, 0.030, 0.40, 0.003, ENG, (x + 0.124, s * 0.343, CZ + 0.03)))
        p.append(box(1.56, 0.050, 0.026, 0.003, ENG, (1.845, s * 0.300, CZ - 0.222)))
        for k in range(13):
            p.append(upright(bolt(0.009, mat=GALV, washer=False).rz(180), 1.11 + k * 0.122, s * 0.312, CZ - 0.235))
    pan = lambda z, a, b, x0, x1: np.column_stack([rect2(x1 - x0, 2 * b, 0.04, 3) + ((x0 + x1) / 2, 0), np.full(16, CZ + z)])   # noqa: E731
    p.append(loft([pan(-0.235, 0, 0.300, 1.07, 2.62), pan(-0.30, 0, 0.285, 1.08, 2.61), pan(-0.36, 0, 0.255, 1.12, 2.60)], ENG, 35))
    p.append(loft([pan(-0.355, 0, 0.245, 1.60, 2.58), pan(-0.48, 0, 0.225, 1.64, 2.56), pan(-0.50, 0, 0.205, 1.66, 2.54)], ENG, 35))
    p.append(nut(0.030, 0.014, BRASS).rz(90).move(2.1, 0.222, CZ - 0.455))
    # aftercooler / intake plenum in the vee
    ac = loft([np.column_stack([rect2(1.30, 0.20, 0.03, 3) + (1.84, 0), np.full(16, CZ + 0.47)]), np.column_stack([rect2(1.32, 0.235, 0.03, 3) + (1.84, 0), np.full(16, CZ + 0.52)]),
               np.column_stack([rect2(1.32, 0.235, 0.03, 3) + (1.84, 0), np.full(16, CZ + 0.735)])], ENG, 30)
    p.append(ac)
    p.append(prism(rect2(1.37, 0.285, 0.035, 3) + (1.84, 0), 0.016, ENG, 0.003).move(0, 0, CZ + 0.733))
    p.append(prism(rect2(1.37, 0.285, 0.035, 3) + (1.84, 0), 0.030, ENG, 0.006).move(0, 0, CZ + 0.751))
    for x in np.linspace(1.84 - 0.65, 1.84 + 0.65, 11):
        for y in (-0.125, 0.125):
            p.append(upright(bolt(0.009, mat=GALV, washer=False), x, y, CZ + 0.780))
    for x in np.linspace(1.84 - 0.52, 1.84 + 0.52, 6):
        p.append(box(0.016, 0.19, 0.012, 0.003, ENG, (x, 0, CZ + 0.786)))
    for x in (1.30, 2.38):                                                    # engine lifting brackets
        p.append(yz(round_poly([(-0.05, CZ + 0.78), (0.05, CZ + 0.78), (0.05, CZ + 0.90), (-0.05, CZ + 0.90)], [0, 0, 0.045, 0.045], 6), 0.014, x, GALV, 0.002, [circle2(0.022, 12, 0, CZ + 0.855)]))
    # front gear cover and accessory drive
    gc = round_poly([(-0.36, CZ - 0.24), (0.36, CZ - 0.24), (0.38, CZ + 0.10), (0.30, CZ + 0.44), (-0.30, CZ + 0.44), (-0.38, CZ + 0.10)], 0.08, 5)
    p.append(yz(gc, 0.075, 0.990, ENG, 0.012))
    per = np.r_[0, np.cumsum(np.linalg.norm(np.roll(gc, -1, 0) - gc, axis=1))]
    gq = np.vstack([inset2(gc, 0.022), inset2(gc, 0.022)[:1]])
    for k in range(20):
        t = (k + 0.5) / 20 * per[-1]
        p.append(bolt(0.009, mat=GALV, washer=False).rz(180).move(0.990, np.interp(t, per, gq[:, 0]), np.interp(t, per, gq[:, 1])))

    def pulley(r, w, n=3, mat=BLK, hub=0.045):
        pr = [(0, 0), (0, r)]
        g = w / n
        for i in range(n):
            pr += [(i * g + 0.15 * g, r), (i * g + 0.5 * g, r - 0.012), (i * g + 0.85 * g, r)]
        pr += [(w, r), (w, 0)]
        return join([lathe(pr, 36, mat, smooth=35), cyl(hub, w + 0.012, 18, mat, 0.003, (-0.012, 0, 0)), nut(0.036, 0.014, GALV).rz(180).move(-0.012)])
    fz = 1.60 - CZ
    p.append(pulley(0.175, 0.055, 3).move(0.905, 0, CZ))                       # crank damper
    p.append(cyl(0.12, 0.05, 28, BARE, 0.004, (0.95, 0, CZ)))
    p.append(pulley(0.145, 0.055, 3).move(0.905, 0, CZ + fz))                  # fan drive
    p.append(cyl(0.075, 0.045, 24, ENG, 0.004, (0.955, 0, CZ + fz)))
    p.append(cyl(0.045, 0.16, 18, BARE, 0.003, (0.760, 0, CZ + fz)))
    al = (0.455, 0.335)
    p.append(pulley(0.048, 0.028, 2, hub=0.02).move(0.872, al[0], CZ + al[1]))
    p.append(pulley(0.060, 0.030, 1, hub=0.02).move(0.872, 0.285, CZ + 0.060))
    p.append(pulley(0.150, 0.028, 2).move(0.872, 0, CZ))
    for i in range(3):
        xb = 0.905 + 0.055 * (i + 0.5) / 3
        p.append(belt([(0, CZ, 0.170), (0, CZ + fz, 0.140)], 0.013, 0.009).move(xb))
    for i in range(2):
        xb = 0.872 + 0.028 * (i + 0.5) / 2
        p.append(belt([(0, CZ, 0.145), (al[0], CZ + al[1], 0.043), (0.285, CZ + 0.060, 0.055)], 0.010, 0.008).move(xb))
    alt = lathe([(0, 0), (0, 0.055), (0.012, 0.080), (0.030, 0.088), (0.062, 0.088), (0.064, 0.082), (0.092, 0.082), (0.094, 0.088), (0.150, 0.088), (0.170, 0.078), (0.178, 0.045), (0.178, 0)], 28, ENG)
    p.append(alt.move(0.912, al[0], CZ + al[1]))
    for k in range(10):
        p.append(box(0.05, 0.004, 0.010, 0, ENG, (0.99, 0, 0.088)).rx(36 * k).move(0, al[0], CZ + al[1]))
    p.append(bar((1.02, al[0] - 0.02, CZ + al[1] - 0.10), (1.02, 0.30, CZ + 0.10), 0.05, 0.022, 0.003, ENG))
    p.append(bar((0.985, al[0] - 0.03, CZ + al[1] + 0.085), (0.985, 0.25, CZ + 0.40), 0.008, 0.032, 0.002, GALV))
    # water pump, low on the far side
    wy, wz = -0.345, CZ - 0.155
    sc, oc, od, _ = scroll(0.045, 0.018, 0.040, 90, 320, 22, 12, 0.10, mat=ENG, ccw=True)
    p.append(join([sc, cyl(0.085, 0.07, 24, ENG, 0.006, (-0.035, 0, 0))]).move(0.96, wy, wz))
    p.append(lathe([(0.88, 0), (0.88, 0.056), (0.892, 0.056), (0.894, 0.047), (0.93, 0.047), (0.93, 0)], 24, ENG).move(0, wy, wz))
    # thermostat housings at the front of the vee
    for y in (-0.10, 0.10):
        th = tube(fillet([(1.20, y, CZ + 0.70), (1.04, y, CZ + 0.70), (0.985, y * 1.2, CZ + 0.72)], 0.03, 20), 0.040, 16, ENG)
        p += [th, ring(0.038, 0.050, 0.010, 18, ENG, 0.002, x=-0.005).xf(frame_x((-1, y * 0.35, 0.3)), (0.990, y * 1.19, CZ + 0.718))]
    # flywheel housing
    fw = [(2.60, 0), (2.60, 0.30), (2.63, 0.335), (2.70, 0.345), (2.79, 0.352), (2.795, 0.372), (2.835, 0.372), (2.838, 0.366), (2.838, 0.0)]
    p.append(lathe(fw, 48, ENG).move(0, 0, CZ))
    p.append(polar(bolt(0.012).move(0, 0.3545, 0), 20, "x", 9).rz(0).move(2.838, 0, CZ))
    for k in range(10):
        p.append(box(0.15, 0.016, 0.035, 0.004, ENG, (2.715, 0, 0.352)).rx(36 * k + 18).move(0, 0, CZ))
    # starter on the service side
    st = join([lathe([(0, 0), (0, 0.045), (0.02, 0.060), (0.03, 0.066), (0.235, 0.066), (0.24, 0.070), (0.27, 0.070), (0.30, 0.052), (0.34, 0.040), (0.34, 0)], 24, BLK),
               cyl(0.036, 0.155, 18, BLK, 0.005, (0.09, 0.095, 0.02)), cyl(0.006, 0.022, 8, BRASS, 0.001, (0.070, 0.110, 0.035)), cyl(0.006, 0.022, 8, BRASS, 0.001, (0.070, 0.080, 0.005))])
    p.append(st.move(2.285, 0.355 + 0.025, CZ - 0.215))
    # oil filters with cast head
    p.append(box(0.50, 0.14, 0.085, 0.012, ENG, (1.345, 0.455, CZ - 0.005)))
    p.append(box(0.34, 0.07, 0.10, 0.008, ENG, (1.345, 0.375, CZ - 0.005)))
    for x in (1.185, 1.345, 1.505):
        cn = lathe([(0, 0), (0, 0.050), (0.012, 0.062), (0.018, 0.0625), (0.022, 0.058), (0.245, 0.058), (0.268, 0.045), (0.276, 0.020), (0.276, 0)], 24, FACE)
        p.append(cn.ry(90).move(x, 0.465, CZ - 0.047))
        p.append(upright(nut(0.026, 0.010, GALV).rz(180), x, 0.465, CZ - 0.323))
    # fuel filters with water bowls, far side
    p.append(box(0.30, 0.10, 0.060, 0.008, ENG, (1.33, -0.445, CZ + 0.055)))
    p.append(box(0.20, 0.06, 0.10, 0.006, ENG, (1.33, -0.375, CZ + 0.045)))
    for x in (1.26, 1.40):
        p.append(lathe([(0, 0), (0, 0.042), (0.008, 0.049), (0.190, 0.049), (0.196, 0.044), (0.196, 0)], 20, FACE).ry(90).move(x, -0.450, CZ + 0.026))
        p.append(lathe([(0.194, 0), (0.194, 0.040), (0.245, 0.038), (0.258, 0.022), (0.262, 0)], 20, GLS).ry(90).move(x, -0.450, CZ + 0.026))
        p.append(upright(nut(0.016, 0.014, BLK).rz(180), x, -0.450, CZ - 0.234))
    p.append(upright(cyl(0.018, 0.045, 14, BLK, 0.003), 1.33, -0.45, CZ + 0.084))   # hand primer
    p.append(upright(cyl(0.028, 0.018, 16, BLK, 0.004), 1.33, -0.45, CZ + 0.127))
    # engine control unit
    ex, ey, ez = 1.98, -0.395, CZ + 0.045
    p.append(box(0.34, 0.050, 0.24, 0.006, BLK, (ex, ey, ez)))
    for k in range(13):
        p.append(box(0.005, 0.016, 0.20, 0, BLK, (ex - 0.145 + k * 0.0242, ey - 0.032, ez)))
    for x in (-0.09, 0.09):
        p.append(box(0.085, 0.036, 0.045, 0.005, BLK, (ex + x, ey - 0.004, ez - 0.140)))
    for dx in (-0.155, 0.155):
        for dz in (-0.10, 0.10):
            p.append(cyl(0.012, 0.055, 10, RUB, 0.002).rz(90).move(ex + dx, ey + 0.02, ez + dz))
    # dipstick and filler tube
    p.append(tube(fillet([(2.08, 0.34, CZ - 0.17), (2.08, 0.415, CZ - 0.12), (2.08, 0.445, CZ + 0.16)], 0.06, 15), 0.007, 8, GALV))
    p.append(tube(fillet([(2.08, 0.445, CZ + 0.155), (2.08, 0.447, CZ + 0.20), (2.10, 0.447, CZ + 0.215), (2.08, 0.447, CZ + 0.235), (2.06, 0.447, CZ + 0.215), (2.078, 0.447, CZ + 0.196)], 0.012, 30), 0.004, 6, RED))
    # mounts: brackets, rubber pads, stands on the deck
    for x, y, yb in ((1.13, 0.43, 0.33), (2.72, 0.47, 0.34)):
        for s in (-1, 1):
            zt = CZ - (0.30 if x < 2 else 0.12)
            p.append(xz([(x - 0.07, HB), (x + 0.07, HB), (x + 0.055, zt - 0.10), (x - 0.055, zt - 0.10)], 0.012, s * (y - 0.06), DARK))
            p.append(xz([(x - 0.07, HB), (x + 0.07, HB), (x + 0.055, zt - 0.10), (x - 0.055, zt - 0.10)], 0.012, s * (y + 0.06), DARK))
            p.append(box(0.15, 0.16, 0.014, 0.002, DARK, (x, s * y, zt - 0.095)))
            p.append(box(0.20, 0.20, 0.014, 0.002, DARK, (x, s * y, HB + 0.007)))
            p.append(upright(lathe([(0, 0), (0, 0.055), (0.010, 0.060), (0.045, 0.045), (0.050, 0.045), (0.050, 0)], 20, RUB), x, s * y, zt - 0.088))
            p.append(upright(bolt(0.020, mat=GALV, tail=0.012), x, s * y, zt))
            p.append(box(0.13, abs(y - yb) + 0.10, 0.038, 0.004, ENG, (x, s * ((y + yb) / 2 + 0.005), zt - 0.019)))
            p.append(yz([(s * yb, zt), (s * (y - 0.02), zt), (s * yb, zt + 0.10)], 0.014, x - 0.045, ENG))
            p.append(yz([(s * yb, zt), (s * (y - 0.02), zt), (s * yb, zt + 0.10)], 0.014, x + 0.031, ENG))
    return join(p)


# ==================================================================== turbos, air, exhaust, coolant
def clamp_pair(path, r, pos, mat=STN):
    """T-bolt clamps square to a pipe path at the given arc positions."""
    s = arclen(path)
    T, _, _ = frames(path)
    out = []
    for q in pos:
        q = q * s[-1] if q <= 1 else q
        c = np.array([np.interp(q, s, path[:, i]) for i in range(3)])
        d = np.array([np.interp(q, s, T[:, i]) for i in range(3)])
        out.append(aim(band(r, 0.020, 0.0022, 22, mat), c, d))
    return join(out)


def air_exhaust():
    p = []
    tx, tz = 2.735, 2.005
    for s in (-1, 1):
        # turbo: turbine inboard, compressor outboard, axis along y
        ty = 0.30
        sc, oc, od, _ = scroll(0.040, 0.020, 0.044, 90, 335, 30, 14, 0.07, mat=STEEL, squash=0.85, ccw=True)     # turbine
        R = rot_z(90 * s)
        turb = join([sc, lathe([(-0.045, 0), (-0.045, 0.070), (0.045, 0.070), (0.050, 0.055), (0.050, 0)], 28, STEEL)])
        p.append(turb.xf(R).move(tx, s * (ty - 0.085), tz))
        p.append(lathe([(-0.06, 0), (-0.06, 0.050), (-0.045, 0.058), (0.045, 0.058), (0.06, 0.050), (0.06, 0)], 22, ENG).xf(R).move(tx, s * ty, tz))
        cs, oc2, od2, _ = scroll(0.055, 0.020, 0.050, 90, 335, 32, 14, 0.09, mat=BARE, squash=0.9)
        comp = join([cs, lathe([(-0.045, 0), (-0.045, 0.085), (-0.035, 0.100), (0.030, 0.100), (0.040, 0.075), (0.050, 0.062), (0.115, 0.062), (0.118, 0.066), (0.124, 0.066), (0.126, 0.060), (0.126, 0)], 32, BARE)])
        comp = comp if s > 0 else comp.mirror("y")
        p.append(comp.xf(R).move(tx, s * (ty + 0.105), tz))
        p.append(polar(bolt(0.007).move(0.030, 0.090, 0), 8, "x", 10).xf(R).move(tx, s * (ty + 0.105), tz))
        for yc in (0.045, -0.050):                                            # V-band clamps
            p.append(ring(0.058, 0.070, 0.014, 26, STN, 0.003).xf(R).move(tx, s * (ty + yc) - s * 0.007, tz))
        # exhaust manifold riser to the turbine
        rise = fillet([(2.535, s * 0.4300, CZ + 0.274), (2.66, s * 0.4300, CZ + 0.274), (2.70, s * 0.36, CZ + 0.42), (tx, s * (ty - 0.085), tz - 0.10), (tx, s * (ty - 0.085), tz - 0.03)], 0.085, 14)
        p.append(tube(rise, 0.050, 18, STEEL))
        fl = prism(rect2(0.13, 0.11, 0.02, 3), 0.012, STEEL, 0.002)
        p += [fl.move(tx, s * (ty - 0.085), tz - 0.105), fl.move(tx, s * (ty - 0.085), tz - 0.092)]
        # air cleaner under the roof
        ax, ay, az = 2.86, 0.655, 2.235
        body = [(0, 0), (0, 0.060), (0.004, 0.100), (0.012, 0.165), (0.030, 0.172), (0.060, 0.172), (0.065, 0.168), (0.20, 0.168), (0.205, 0.172), (0.225, 0.172), (0.23, 0.168),
                (0.46, 0.168), (0.465, 0.178), (0.490, 0.178), (0.495, 0.168), (0.57, 0.165), (0.60, 0.150), (0.605, 0.045), (0.605, 0)]
        p.append(lathe(body, 36, BLK).move(ax, s * ay, az))
        for a in (20, 140, 260):                                              # over-centre latches
            p.append(box(0.10, 0.022, 0.012, 0.003, STN, (0.475, 0, 0.182)).rx(a).move(ax, s * ay, az))
        p.append(nut(0.030, 0.016, BLK).move(ax + 0.605, s * ay, az))
        p.append(lathe([(0, 0), (0, 0.020), (0.05, 0.022), (0.075, 0.012), (0.078, 0)], 12, RUB).ry(90).move(ax + 0.53, s * ay, az - 0.166))   # dust valve
        for x in (ax + 0.13, ax + 0.33):                                      # cradle straps to the roof
            p.append(ring(0.1725, 0.177, 0.045, 36, GALV, x=x - 0.0225).move(0, s * ay, az))
            p.append(box(0.045, 0.06, 0.11, 0.002, GALV, (x, s * ay, az + 0.215)))
        # rubber elbow from cleaner to compressor inlet
        duct = fillet([(ax + 0.02, s * ay, az), (tx, s * ay, az), (tx, s * ay, tz), (tx, s * (ty + 0.105 + 0.085), tz)], [0, 0.10, 0.105, 0], 12)
        p.append(tube(duct, 0.071, 20, RUB))
        p.append(clamp_pair(duct, 0.071, (0.045, 0.96)))
        for q in (0.40, 0.47, 0.54):                                          # hump ribs of the elbow
            sl = arclen(duct)
            c = np.array([np.interp(q * sl[-1], sl, duct[:, i]) for i in range(3)])
            d = np.array([np.interp(q * sl[-1], sl, frames(duct)[0][:, i]) for i in range(3)])
            p.append(aim(_torus(0.072, 0.006, 24, 6, RUB), c, d))
        # charge pipe from compressor to the aftercooler
        o = np.array([tx - 0.09, s * (ty + 0.105), tz + 0.105])
        ch = fillet([o, (2.56, s * (ty + 0.105), tz + 0.105), (2.44, s * 0.28, tz + 0.06), (2.33, s * 0.20, tz + 0.03), (2.33, s * 0.11, tz + 0.03)], 0.07, 12)
        p.append(tube(ch, 0.046, 18, BARE))
        i0 = int(len(ch) * 0.30)
        p.append(tube(ch[i0:i0 + 5], 0.0535, 18, RUB))
        p.append(clamp_pair(ch[i0:i0 + 5], 0.0535, (0.12, 0.88)))
        # oil feed and drain
        p.append(tube(fillet([(tx, s * ty, tz + 0.055), (tx, s * ty, tz + 0.10), (2.52, s * ty * 0.9, tz + 0.10), (2.50, s * 0.24, CZ + 0.56)], 0.03, 18), 0.0055, 7, GALV))
        p.append(tube(fillet([(tx, s * ty, tz - 0.05), (tx + 0.02, s * ty, tz - 0.20), (2.68, s * 0.24, CZ + 0.30)], 0.06, 15), 0.014, 9, RUB))
    # common exhaust: tee between the turbines, bellows, roof collar, silencer, stack
    p.append(cyl(0.062, 0.33, 24, STEEL).rz(90).move(tx, -0.165, tz))
    p.append(saddle_up(tx, tz, 0.062, 0.078, 0.16))
    zb = tz + 0.16
    bl = [(0, 0.070), (0, 0.095), (0.012, 0.095), (0.014, 0.080)]
    for k in range(9):
        z = 0.030 + k * 0.022
        bl += [(z, 0.078), (z + 0.006, 0.094), (z + 0.014, 0.094), (z + 0.020, 0.078)]
    bl += [(0.236, 0.080), (0.238, 0.095), (0.250, 0.095), (0.250, 0.070), (0, 0.070)]
    p.append(upright(lathe(bl, 28, STEEL, smooth=50), tx, 0, zb))
    p.append(upright(cyl(0.078, 0.50, 28, STEEL), tx, 0, zb + 0.245))
    p.append(upright(lathe([(0, 0.082), (0, 0.170), (0.006, 0.170), (0.030, 0.100), (0.060, 0.095), (0.060, 0.082), (0, 0.082)], 32, STEEL), tx, 0, 2.812))
    mz = 3.045
    mf = lathe([(0, 0), (0, 0.10), (0.012, 0.150), (0.035, 0.168), (0.060, 0.172), (1.14, 0.172), (1.165, 0.168), (1.188, 0.150), (1.20, 0.10), (1.20, 0)], 36, STEEL)
    p.append(mf.move(1.66, 0, mz))
    for x in (1.66 + 0.30, 1.66 + 0.90):                                      # silencer straps and feet
        p.append(ring(0.172, 0.176, 0.05, 36, GALV, x=x - 0.025).move(0, 0, mz))
        for s in (-1, 1):
            p.append(plate([(s * 0.10, 2.800), (s * 0.24, 2.795), (s * 0.24, 2.807), (s * 0.172, 2.85), (s * 0.165, 2.97), (s * 0.10, 2.915)], 0.06, "yz", GALV, at=(x, 0, 0)))
            p.append(upright(bolt(0.012), x, s * 0.212, 2.812))
    sx = 1.86                                                                 # tail pipe with rain flap
    p.append(upright(cyl(0.080, 0.30, 26, STEEL), sx, 0, mz + 0.12))
    p.append(upright(ring(0.070, 0.086, 0.05, 26, STEEL, 0.003), sx, 0, mz + 0.36))
    p.append(lathe([(0, 0), (0, 0.092), (0.004, 0.092), (0.004, 0)], 24, STEEL).ry(-90).move(0.092, 0, 0).ry(-32).move(sx - 0.088, 0, mz + 0.335))
    p.append(cyl(0.008, 0.10, 10, GALV).rz(90).move(sx - 0.092, -0.05, mz + 0.335))
    p.append(box(0.06, 0.030, 0.012, 0.002, STEEL, (sx - 0.125, 0, mz + 0.318)))
    return join(p)


def saddle_up(x, z, r_run, r, h):
    """Short vertical branch on a horizontal pipe along y (exhaust collector)."""
    return upright(lathe([(-r_run * 0.3, 0), (-r_run * 0.3, r), (h - 0.012, r), (h - 0.012, 0.094), (h, 0.094), (h, 0)], 28, STEEL), x, 0, z)


def coolant():
    p = []
    for s in (-1, 1):                                                         # top hoses, over the fan shroud
        y = s * 0.118
        a = fillet([(1.00, y, CZ + 0.715), (0.885, y * 1.05, CZ + 0.745), (0.80, s * 0.16, 2.365), (0.43, s * 0.20, 2.365), (0.37, s * 0.20, 2.365)], [0, 0.10, 0.12, 0, 0], 12)
        p.append(tube(a, 0.043, 18, RUB))
        p.append(clamp_pair(a, 0.043, (0.06, 0.93)))
        p.append(cyl(0.050, 0.02, 18, BLK, 0.003, (0.415, s * 0.20, 2.365)))
    b = fillet([(0.36, -0.345, 0.785), (0.52, -0.345, 0.785), (0.70, -0.345, 0.98), (0.80, -0.345, CZ - 0.155), (0.91, -0.345, CZ - 0.155)], [0, 0.12, 0.25, 0.12, 0], 12)
    p.append(tube(b, 0.050, 18, RUB))                                         # bottom hose to the water pump
    p.append(clamp_pair(b, 0.050, (0.09, 0.94)))
    p.append(cyl(0.056, 0.02, 18, BLK, 0.003, (0.41, -0.345, 0.785)))
    p.append(droop((0.43, -0.60, 2.31), (1, 0, 0), (1.05, -0.28, CZ + 0.42), (0, 0.5, -1), 0.012, 0.03, 0.5, 9, 18, RUB, False))          # vent line
    p.append(ball_valve(0.011).rx(180).move(0.33, 0.62, 0.712 + 0.0))
    return join(p)


# ==================================================================== coupling and bearing frame
def driveline():
    p = []
    # flexible tyre coupling behind the flywheel
    p.append(lathe([(2.838, 0), (2.838, 0.26), (2.852, 0.265), (2.870, 0.26), (2.872, 0.17), (2.900, 0.16), (2.900, 0)], 40, BARE).move(0, 0, CZ))
    p.append(polar(bolt(0.012).move(2.870, 0.225, 0), 12, "x").move(0, 0, CZ))
    tyre = [(2.895, 0.10), (2.895, 0.185), (2.915, 0.235), (2.955, 0.262), (2.995, 0.262), (3.035, 0.235), (3.055, 0.185), (3.055, 0.10), (2.895, 0.10)]
    p.append(lathe(tyre, 40, RUB, smooth=50).move(0, 0, CZ))
    for x in (2.890, 3.050):
        p.append(ring(0.10, 0.185, 0.014, 36, BARE, 0.003, x).move(0, 0, CZ))
        p.append(polar(bolt(0.010).rz(0 if x > 3 else 180).move(x + (0.014 if x > 3 else 0), 0.155, 0), 8, "x").move(0, 0, CZ))
    p.append(cyl(0.085, 0.16, 28, BARE, 0.004, (3.06, 0, CZ)))
    pr = [(3.085, 0.05), (3.085, 0.155)] + [q for i in range(2) for q in ((3.088 + i * 0.022, 0.155), (3.098 + i * 0.022, 0.142), (3.108 + i * 0.022, 0.155))] + [(3.133, 0.155), (3.133, 0.05), (3.085, 0.05)]
    p.append(lathe(pr, 40, IRON, smooth=35).move(0, 0, CZ))                    # vacuum pump drive pulley
    p.append(cyl(0.050, 0.50, 24, BARE, at=(3.14, 0, CZ)))
    # cage guard: hoops, slats and feet, with a gap for the belts
    for x in (3.19, 3.32, 3.45):
        p.append(ring(0.300, 0.306, 0.035, 44, RED, x=x).move(0, 0, CZ))
    for k in range(26):
        a = TAU * k / 26
        p.append(box(0.295, 0.016, 0.004, 0, RED, (3.338, 0, 0.308)).rx(math.degrees(a)).move(0, 0, CZ))
    for s in (-1, 1):
        p.append(bar((3.338, s * 0.20, CZ - 0.24), (3.338, s * 0.27, HB), 0.05, 0.008, 0.001, RED, (1, 0, 0)))
        p.append(box(0.10, 0.09, 0.008, 0.001, RED, (3.338, s * 0.285, HB + 0.004)))
        p.append(upright(bolt(0.012), 3.338, s * 0.300, HB + 0.008))
    return join(p)


def bearing_frame():
    """Cast cradle and bearing barrel, outline of a 10/8 F frame: 990 wide, 705 long, 610 high."""
    p = []
    x0, x1, zb = 3.560, 4.265, CZ - 0.610
    xm = (x0 + x1) / 2
    for s in (-1, 1):
        p.append(box(0.705, 0.17, 0.040, 0.006, PAINT, (xm, s * 0.405, zb + 0.020)))
        for x in (x0 + 0.09, x1 - 0.09):
            p.append(upright(bolt(0.030, tail=0.022), x, s * 0.435, zb + 0.040))
            p.append(box(0.16, 0.14, zb - HB + 0.001, 0.002, DARK, (x, s * 0.425, (zb + HB) / 2)))
        # sloping side wall with a window
        o = [(x0 + 0.02, 0.0), (x1 - 0.02, 0.0), (x1 - 0.02, 0.50), (x1 - 0.14, 0.545), (x0 + 0.14, 0.545), (x0 + 0.02, 0.50)]
        w = round_poly([(x0 + 0.20, 0.10), (x1 - 0.20, 0.10), (x1 - 0.20, 0.36), (x0 + 0.20, 0.36)], 0.05, 4)
        wl = plate(o, 0.030, "xz", PAINT, 0.005, [w])
        wl = wl.rx(s * 18.0)
        p.append(wl.move(0, s * 0.395, zb + 0.030))
        for x in (x0 + 0.035, x1 - 0.035):
            p.append(yz([(s * 0.48, zb + 0.035), (s * 0.20, zb + 0.035), (s * 0.20, zb + 0.44), (s * 0.245, zb + 0.44)], 0.026, x - 0.013, PAINT, 0.003))
    for x in (x0 + 0.02, x1 - 0.07):                                          # end webs with saddles
        a = np.radians(np.linspace(200, 340, 11))
        arc = [(0.205 * math.cos(t), CZ + 0.205 * math.sin(t)) for t in a]
        p.append(yz([(-0.25, zb + 0.04), (0.25, zb + 0.04), (0.235, arc[-1][1])] + arc[::-1] + [(-0.235, arc[0][1])], 0.05, x, PAINT, 0.004))
    brl = [(x0 - 0.03, 0), (x0 - 0.03, 0.105), (x0 - 0.012, 0.112), (x0 - 0.010, 0.185), (x0 + 0.022, 0.190), (x0 + 0.026, 0.205), (x0 + 0.14, 0.205), (x0 + 0.16, 0.180), (x1 - 0.16, 0.180),
           (x1 - 0.14, 0.205), (x1 - 0.026, 0.205), (x1 - 0.022, 0.190), (x1 + 0.010, 0.185), (x1 + 0.012, 0.112), (x1 + 0.030, 0.105), (x1 + 0.030, 0)]
    p.append(lathe(brl, 44, PAINT).move(0, 0, CZ))
    for x, f in ((x0 - 0.010, -1), (x1 + 0.010, 1)):
        p.append(polar(bolt(0.014).rz(0 if f > 0 else 180).move(x, 0.150, 0), 8, "x", 22.5).move(0, 0, CZ))
    for x in (x0 + 0.085, x1 - 0.085):                                        # clamp straps over the barrel
        a = np.radians(np.linspace(-20, 200, 20))
        outer = [(0.232 * math.cos(t), CZ + 0.232 * math.sin(t)) for t in a]
        inner = [(0.206 * math.cos(t), CZ + 0.206 * math.sin(t)) for t in a[::-1]]
        p.append(yz(outer + inner, 0.055, x - 0.0275, PAINT, 0.003))
        for s in (-1, 1):
            p.append(box(0.06, 0.07, 0.030, 0.004, PAINT, (x, s * 0.250, CZ - 0.060)))
            p.append(upright(bolt(0.018, tail=0.014), x, s * 0.255, CZ - 0.045))
    p.append(rod((x0 + 0.17, 0.06, CZ - 0.215), (x1 - 0.17, 0.06, CZ - 0.215), 0.014, 10, GALV))         # impeller adjusting screw
    for x in (x0 + 0.24, x1 - 0.24):
        p.append(nut(0.040, 0.022, GALV).move(x, 0.06, CZ - 0.215))
    p.append(box(0.05, 0.09, 0.09, 0.005, PAINT, (xm, 0.06, CZ - 0.205)))
    for x in (x0 + 0.08, x1 - 0.08):                                          # grease nipples
        p.append(upright(join([nut(0.014, 0.008, BRASS), cyl(0.004, 0.014, 8, BRASS, 0.001, (0.008, 0, 0))]), x, 0.0, CZ + 0.231))
    # shaft, stuffing box, gland
    p.append(cyl(0.050, 0.20, 24, BARE, at=(x1 + 0.02, 0, CZ)))
    p.append(lathe([(4.335, 0.052), (4.335, 0.085), (4.350, 0.088), (4.350, 0.052), (4.335, 0.052)], 28, BRASS).move(0, 0, CZ))
    p.append(lathe([(4.362, 0), (4.362, 0.105), (4.440, 0.120), (4.440, 0)], 28, IRON).move(0, 0, CZ))
    p.append(polar(join([cyl(0.008, 0.065, 8, GALV, at=(4.315, 0.072, 0)), nut(0.021, 0.012, GALV).rz(180).move(4.335, 0.072, 0)]), 4, "x", 45).move(0, 0, CZ))
    return join(p)


# ==================================================================== pump casing
XV = 4.620               # volute centre plane


def wet_end():
    p = []
    sc, oc, od, orad = scroll(0.300, 0.048, 0.125, 90.0, 345, 56, 22, 0.28, 0.1095, IRON, 1.05)
    p.append(sc.move(XV, 0, CZ))
    zo = CZ + oc[2]
    # casing disc, suction cover, back plate
    p.append(lathe([(-0.160, 0), (-0.160, 0.300), (-0.145, 0.345), (-0.110, 0.372), (0.110, 0.372), (0.145, 0.345), (0.160, 0.300), (0.160, 0)], 52, IRON).move(XV, 0, CZ))
    p.append(lathe([(0.155, 0), (0.155, 0.318), (0.162, 0.325), (0.186, 0.325), (0.192, 0.318), (0.196, 0.215), (0.225, 0.180), (0.285, 0.160), (0.285, 0)], 52, IRON).move(XV, 0, CZ))
    p.append(polar(bolt(0.020, tail=0.014).move(XV + 0.190, 0.288, 0), 16, "x", 11.25).move(0, 0, CZ))
    p.append(lathe([(-0.155, 0), (-0.155, 0.335), (-0.162, 0.342), (-0.190, 0.342), (-0.196, 0.335), (-0.200, 0.190), (-0.215, 0.160), (-0.215, 0)], 52, IRON).move(XV, 0, CZ))
    p.append(polar(bolt(0.020, tail=0.014).rz(180).move(XV - 0.190, 0.302, 0), 16, "x", 0).move(0, 0, CZ))
    for k in range(8):                                                        # radial ribs on both covers
        p.append(box(0.050, 0.018, 0.120, 0.004, IRON, (XV + 0.208, 0, 0.225)).rx(45 * k + 22.5).move(0, 0, CZ))
        p.append(box(0.030, 0.018, 0.120, 0.004, IRON, (XV - 0.200, 0, 0.225)).rx(45 * k).move(0, 0, CZ))
    # frame adapter between back plate and cradle
    for s in (-1, 1):
        p.append(bar((4.235, s * 0.235, CZ - 0.06), (XV - 0.19, s * 0.255, CZ - 0.06), 0.060, 0.040, 0.005, PAINT))
        p.append(bar((4.235, s * 0.200, CZ - 0.36), (XV - 0.19, s * 0.215, CZ - 0.21), 0.060, 0.040, 0.005, PAINT))
    # casing feet on a deck stool
    for s in (-1, 1):
        p.append(xz([(XV - 0.13, HB + 0.014), (XV + 0.13, HB + 0.014), (XV + 0.075, CZ - 0.30), (XV - 0.075, CZ - 0.30)], 0.030, s * 0.260, IRON, 0.004))
        p.append(box(0.32, 0.20, 0.020, 0.003, IRON, (XV, s * 0.285, HB + 0.010)))
        for dx in (-0.12, 0.12):
            p.append(upright(bolt(0.020, tail=0.014), XV + dx, s * 0.335, HB + 0.020))
    p.append(nut(0.046, 0.030, BRASS).ry(90).move(XV, 0, CZ - 0.395 + 0.0))         # casing drain
    # suction spool DN250 from the tank
    z = CZ
    p.append(cast_flange(250, IRON).move(XV + 0.285 + 0.070, 0, z))
    p.append(cyl(0.142, 0.05, 32, IRON, at=(XV + 0.262, 0, z)))
    sp = XV + 0.355
    p += [flange_end(250, 32, PAINT).rz(180).move(sp, 0, z), hollow([(sp + 0.07, 0, z), (5.12, 0, z)], 0.1365, 0.1277, 32, PAINT)]
    # discharge flange DN200
    yo = oc[1]
    p.append(cast_flange(200, IRON).rz(90).move(XV, yo + 0.062, zo))
    return join(p), (XV, yo + 0.062, zo)


def discharge():
    """DN350 discharge line: expander, two bends, check valve, run along the base, butterfly valve.
    Returns the part and the end flange position."""
    _, (x, y0, z0) = wet_end_cached()
    yl, zl = U["disch_y"], U["disch_z"]
    R = C.BEND_R
    p = []
    Hh = C.FLANGE[350][9]
    M90 = rot_z(90)
    # expander DN200 -> DN350 along +y, its big end welds straight to the bend
    e = yl - R - y0
    p.append(flange_end(200, 32).rz(180).xf(M90).move(x, y0, z0))
    t = np.linspace(0, 1, 9)
    f = t * t * (3 - 2 * t)
    a0 = G2 + C.FLANGE[200][9]
    xs = a0 + 0.01 + (e - a0 - 0.02) * t
    r2, r3 = C.FLANGE[200][0] / 2, 0.1778
    ro = r2 + (r3 - r2) * f
    pr = [(a0, r2)] + list(zip(xs, ro)) + [(e, r3), (e, r3 - 0.0095)] + list(zip(xs, ro - 0.009))[::-1] + [(a0, r2 - 0.008), (a0, r2)]
    p.append(lathe(pr, N, STEEL).xf(M90).move(x, y0, z0))
    p.append(bead(r2, 0.012, 0.004, N, STEEL, a0, 2).xf(M90).move(x, y0, z0))
    p.append(bead(r3, 0.014, 0.0045, N, STEEL, e, 3).xf(M90).move(x, y0, z0))
    # upper bend: +y to -z
    b = bend(R, r3, 90, N, None, STEEL, r3 - 0.0095)
    Mu = np.array([[0.0, 0, -1.0], [1, 0, 0], [0, -1.0, 0]])                     # x->y, y->-z
    p.append(b.xf(Mu, (x, y0 + e, z0)))
    zt = z0 - R
    zb = zl + R
    zj = (zt + zb) / 2
    dn = np.array([[0, 0, 1.0], [0, 1, 0], [-1.0, 0, 0]])                       # local +x -> -z
    upz = np.array([[0, 0, -1.0], [0, 1, 0], [1.0, 0, 0]])
    for a_, f_ in ((zt, dn), (zb, upz)):                                       # vertical leg with a flanged joint
        ln = abs(a_ - zj) - Hh - G2
        p.append(flange_end().xf(f_, (x, yl, zj)))
        if ln > 0.003:
            p.append(steel_wall(ln).xf(f_, (x, yl, a_)))
        p.append(bead(r3, 0.014, 0.0045, N, STEEL, 0, 5).xf(f_, (x, yl, a_)))
        p.append(bead(r3, 0.013, 0.004, N, STEEL, ln, 6).xf(f_, (x, yl, a_)))
    # lower bend: -z to -x
    Ml = np.array([[0, -1.0, 0], [0, 0, 1.0], [-1.0, 0, 0]])                     # x->-z, y->-x
    p.append(b.xf(Ml, (x, yl, zb)))
    xe = x - R
    back = rot_z(180)
    p.append(bead(r3, 0.014, 0.0045, N, STEEL, 0, 7).move(xe, yl, zl))
    xa = xe - (Hh + G2) - 0.02
    p.append(flange_end().xf(back, (xa, yl, zl)))
    p.append(steel_wall(0.02).xf(back, (xe, yl, zl)))
    cv, cl = check_valve_part(-1)                                             # lever outwards (local -y is +y after the turn)
    p.append(cv.xf(back, (xa, yl, zl)))
    xb = xa - cl
    xend = -0.300
    bl = 0.20
    xc = xend + bl
    p.append(flange_end().move(xb, yl, zl))
    p.append(flange_end().rz(180).move(xc, yl, zl))
    p.append(steel_wall(xb - xc - 2 * (Hh + G2)).move(xc + Hh + G2, yl, zl))
    for q, sd in ((xb - Hh - G2, 8), (xc + Hh + G2, 9)):
        p.append(bead(r3, 0.014, 0.0045, N, STEEL, q, sd).move(0, yl, zl))
    bf, _ = butterfly_part(-1, 0.34)
    p.append(bf.xf(back, (xc, yl, zl)))
    # pipe hangers from the base side
    for hx in (2.55, 1.75, 0.62):
        p.append(ring(r3 + 0.0005, r3 + 0.0065, 0.060, N, GALV, x=hx - 0.03).move(0, yl, zl))
        for s in (-1, 1):
            p.append(box(0.060, 0.045, 0.008, 0.001, GALV, (hx, yl - r3 - 0.026, zl + s * 0.012)))
        p.append(upright(bolt(0.014, tail=0.008), hx, yl - r3 - 0.030, zl + 0.016))
        p.append(box(0.016, yl - r3 - 0.040 - YS, 0.070, 0.002, DARK, (hx, (yl - r3 - 0.040 + YS) / 2, zl)))
        p.append(plate([(YS, zl - 0.14), (YS + 0.02, zl - 0.14), (yl - r3 - 0.05, zl - 0.03), (YS, zl - 0.03)], 0.012, "yz", DARK, at=(hx, 0, 0)))
        p.append(box(0.10, 0.012, 0.30, 0.002, DARK, (hx, YS + 0.006, zl - 0.02)))
    # bleed valve and pressure tapping on the vertical leg
    p.append(nut(0.030, 0.016, BRASS).move(x + r3 - 0.002, yl, zt - 0.02 + 0.06))
    return join(p), (xend, yl, zl)


@lru_cache(maxsize=2)
def wet_end_cached():
    return wet_end()


@lru_cache(maxsize=2)
def discharge_cached():
    return discharge()


# ==================================================================== priming tank and vacuum pump
TX0, TX1, TW, TZ0, TZ1 = 5.098, 5.914, 0.95, 0.790, 2.430


def priming():
    p = []
    xm, lx = (TX0 + TX1) / 2, TX1 - TX0
    lv = [(0.80, 0.74, TZ0), (1.0, 0.95, TZ0 + 0.26), (1.0, 1.0, 1.90), (1.0, 1.0, 2.33), (0.86, 0.86, TZ1)]
    p.append(loft([np.column_stack([rect2(lx * a, TW * b, 0.025, 3) + (xm, 0), np.full(16, z)]) for a, b, z in lv], PAINT, 30))
    sm = prism(rect2(lx + 0.05, TW + 0.05, 0.03, 3) + (xm, 0), 0.012, PAINT, 0.002)
    p += [sm.move(0, 0, 1.888), sm.move(0, 0, 1.9012)]                          # body flange
    per = rect2(lx + 0.022, TW + 0.022)
    for i in range(4):
        a, b = per[i], per[(i + 1) % 4]
        k = 8
        for j in range(k):
            q = a + (b - a) * (j + 0.5) / k
            p.append(upright(bolt(0.009, washer=False), xm + q[0], q[1], 1.9132))
    for s in (-1, 1):                                                         # legs
        for x in (TX0 + 0.14, TX1 - 0.14):
            p.append(section(sec_c(0.13, 0.055, 0.008, 0.008), 0.44, PAINT).xf(np.array([[0, 0, -1.0], [0, s, 0], [1, 0, 0]])).outward().move(x, s * 0.365, HB + 0.010))
            p.append(box(0.18, 0.15, 0.012, 0.002, PAINT, (x, s * 0.395, HB + 0.006)))
            for dx in (-0.055, 0.055):
                p.append(upright(bolt(0.016, tail=0.01), x + dx, s * 0.435, HB + 0.012))
    # suction inlet DN350, facing the sump
    xs = 6.106
    p += [flange_end(350, N, PAINT).move(xs, 0, CZ), hollow([(TX1 - 0.02, 0, CZ), (xs - C.FLANGE[350][9] - G2, 0, CZ)], 0.1778, 0.1683, N, PAINT)]
    p.append(ring(0.1785, 0.255, 0.012, N, PAINT, 0.002, x=TX1 - 0.002).move(0, 0, CZ))
    p.append(ring(0.1370, 0.205, 0.012, 32, PAINT, 0.002, x=TX0 - 0.010).move(0, 0, CZ))
    # bolted manhole on the far side, sight glass and plate on the service side
    my = -TW / 2
    p.append(ring(0.17, 0.245, 0.030, 36, PAINT, 0.003).rz(-90).move(xm, my + 0.004, 1.48))
    p.append(lathe([(0.030, 0), (0.030, 0.245), (0.048, 0.245), (0.052, 0.235), (0.052, 0)], 36, PAINT).rz(-90).move(xm, my + 0.004, 1.48))
    p.append(polar(bolt(0.014, tail=0.008).move(0.052, 0.212, 0), 12, "x", 15).rz(-90).move(xm, my + 0.004, 1.48))
    hd = fillet([(0.05, 0, -0.08), (0.11, 0, -0.08), (0.11, 0, 0.08), (0.05, 0, 0.08)], 0.03, 20)
    p.append(tube(hd, 0.008, 8, PAINT).rz(-90).move(xm, my + 0.004, 1.48))
    sy = TW / 2
    gx = TX0 + 0.15
    p.append(cyl(0.011, 0.62, 12, GLS, axis="z", at=(gx, sy + 0.045, 1.22)))
    for z in (1.21, 1.85):
        p.append(box(0.032, 0.045, 0.036, 0.004, BRASS, (gx, sy + 0.036, z)))
        p.append(nut(0.026, 0.014, BRASS).rz(90).move(gx, sy, z))
        p.append(cyl(0.006, 0.05, 8, BRASS).move(gx - 0.06, sy + 0.045, z))
        p.append(box(0.010, 0.036, 0.010, 0.002, RED, (gx - 0.060, sy + 0.045, z)))
    for dx in (-0.018, 0.018):
        p.append(rod((gx + dx, sy + 0.062, 1.24), (gx + dx, sy + 0.062, 1.82), 0.0035, 6, STN))
    p.append(box(0.26, 0.004, 0.12, 0.001, FACE, (xm + 0.10, sy + 0.002, 2.12)))
    for dx in (-0.115, 0.115):
        for dz in (-0.045, 0.045):
            p.append(cyl(0.004, 0.003, 8, GALV).rz(90).move(xm + 0.10 + dx, sy + 0.004, 2.12 + dz))
    # top: filler cap, priming valve, filter bowl, vacuum gauge, lifting eye
    t = TZ1 - 0.002
    p.append(upright(lathe([(0, 0), (0, 0.055), (0.012, 0.055), (0.014, 0.066), (0.050, 0.070), (0.062, 0.060), (0.064, 0)], 28, BLK), xm + 0.20, -0.20, t))
    for k in range(10):
        p.append(box(0.030, 0.010, 0.006, 0.001, BLK, (0.032, 0, 0.0695)).rx(36 * k).xf(np.array([[0, 0, -1.0], [0, 1, 0], [1, 0, 0]]), (xm + 0.20, -0.20, t)))
    vx, vy = TX0 + 0.16, 0.06
    p.append(upright(lathe([(0, 0), (0, 0.085), (0.010, 0.088), (0.075, 0.088), (0.085, 0.080), (0.088, 0.03), (0.110, 0.026), (0.110, 0)], 28, IRON), vx, vy, t))
    p.append(polar(upright(bolt(0.010), 0.068, 0, 0.0), 4, "z", 45).move(vx, vy, t + 0.085))
    p.append(upright(nut(0.022, 0.014, BRASS), vx, vy, t + 0.110))
    fx, fy, fz = vx - 0.13, vy - 0.16, t + 0.045
    p.append(rod((vx - 0.06, vy - 0.06, fz), (fx, fy, fz), 0.014, 10, BRASS))
    p.append(upright(lathe([(0, 0), (0, 0.040), (0.008, 0.048), (0.050, 0.048), (0.056, 0.040), (0.058, 0)], 22, IRON), fx, fy, fz - 0.03))
    p.append(upright(lathe([(0, 0), (0.004, 0.030), (0.02, 0.042), (0.10, 0.044), (0.104, 0)], 22, GLS), fx, fy, fz - 0.132))
    p.append(upright(lathe([(0, 0), (0.003, 0.018), (0.016, 0.045), (0.060, 0.046), (0.062, 0)], 22, BLK), fx, fy, fz - 0.140))
    p.append(dial(0.075, 60, 19).rz(-50).move(vx - 0.03, vy - 0.22, t + 0.075))
    p.append(tube([(vx - 0.03, vy - 0.22, t + 0.04), (vx - 0.03, vy - 0.22, t - 0.002)], 0.006, 8, BRASS))
    p.append(tube(fillet([(xm + 0.02, 0.26, t - 0.01), (xm + 0.02, 0.26, t + 0.09), (xm + 0.12, 0.26, t + 0.09), (xm + 0.12, 0.26, t - 0.01)], 0.045, 20), 0.012, 9, PAINT))
    # level probes on the pump side, with red connector caps
    for y, z in ((0.235, 1.66), (0.34, 1.47)):
        q = join([nut(0.040, 0.016, BRASS), cyl(0.024, 0.030, 16, BRASS, 0.002, (0.016, 0, 0)), cyl(0.027, 0.045, 18, RED, 0.006, (0.040, 0, 0))])
        p.append(q.rz(180).move(TX0, y, z))
    p.append(join([nut(0.034, 0.014, BRASS), ball_valve(0.013, BRASS, RED).ry(90).move(0.012, 0, 0)]).rz(180).move(TX0, 0.33, 1.845))
    return join(p)


VX, VY = 3.110, -0.615           # vacuum pump: pulley plane and centre line


def vacuum_pump():
    """Two-cylinder belt-driven vacuum pump on the deck."""
    p = []
    zc = HB + 0.245
    bx = VX + 0.255
    p.append(loft([np.column_stack([rect2(0.34, 0.30, 0.03, 3), np.full(16, z)]) for z in (0.030, 0.06)] + [np.column_stack([rect2(0.30, 0.25, 0.04, 3), np.full(16, z)]) for z in (0.075, 0.300)], PAINT, 30).move(bx, VY, HB))
    for s in (-1, 1):
        p.append(box(0.42, 0.055, 0.032, 0.004, BARE, (bx, VY + s * 0.125, HB + 0.016)))
        for x in (-0.18, 0.18):
            p.append(upright(bolt(0.014, tail=0.01), bx + x, VY + s * 0.125, HB + 0.032))
    p.append(plate(rect2(0.20, 0.17, 0.02, 3), 0.010, "xz", PAINT, 0.002, at=(bx, VY - 0.130, HB + 0.19)))
    for dx in (-0.085, 0.085):
        for dz in (-0.07, 0.07):
            p.append(bolt(0.007).rz(-90).move(bx + dx, VY - 0.135, HB + 0.19 + dz))
    for s in (-1, 1):                                                         # finned cylinders in a shallow vee
        cy = [(0, 0), (0, 0.056)]
        for k in range(9):
            z = 0.010 + k * 0.0145
            cy += [(z, 0.056), (z, 0.080), (z + 0.005, 0.080), (z + 0.005, 0.056)]
        cy += [(0.142, 0.056), (0.142, 0.080), (0.182, 0.080), (0.190, 0.070), (0.190, 0)]
        q = upright(lathe(cy, 24, IRON))
        q = join([q] + [polar(upright(bolt(0.009), 0.062, 0, 0.190), 4, "z", 45)] + [upright(nut(0.030, 0.024, BRASS), 0, 0, 0.188)])
        p.append(q.rx(-s * 24).move(bx + s * 0.055, VY + s * 0.055, HB + 0.292))
    # pulley with six holes, belts to the coupling
    R = 0.170
    web = prism(circle2(R - 0.028, 40), 0.014, BLK, 0.002, [circle2(0.026, 14, 0.092 * math.cos(TAU * k / 6), 0.092 * math.sin(TAU * k / 6)) for k in range(6)])
    web = web.xf(np.array([[0, 0, 1.0], [1, 0, 0], [0, 1, 0]]), (-0.007, 0, 0)).outward()
    rim = [(-0.026, R - 0.030), (-0.026, R)] + [q for i in range(2) for q in ((-0.023 + i * 0.024, R), (-0.012 + i * 0.024, R - 0.013), (-0.001 + i * 0.024, R))] + [(0.026, R), (0.026, R - 0.030), (-0.026, R - 0.030)]
    p.append(join([web, lathe(rim, 44, BLK, smooth=35), cyl(0.040, 0.075, 20, BLK, 0.003, (-0.030, 0, 0)), nut(0.034, 0.014, GALV).rz(180).move(-0.030)]).move(VX, VY, zc))
    p.append(cyl(0.022, 0.12, 16, BARE, at=(VX + 0.02, VY, zc)))
    for i in (0, 1):
        p.append(belt([(VY, zc, R - 0.006), (0, CZ, 0.149)], 0.011, 0.008).move(VX - 0.012 + i * 0.024))
    # discharge hose elbow
    ex = fillet([(bx - 0.055, VY - 0.140, HB + 0.475), (bx - 0.055, VY - 0.170, HB + 0.54), (bx - 0.055, VY - 0.27, HB + 0.54), (bx - 0.055, VY - 0.27, HB + 0.14), (bx - 0.02, VY - 0.33, HB + 0.07)], 0.05, 14)
    p.append(tube(ex, 0.020, 12, PAINT))
    return join(p), (bx + 0.055, VY + 0.135, HB + 0.48)


# ==================================================================== controls and electrics
def controls():
    p = []
    x0, x1, z0, z1 = 2.130, 2.610, 1.647, 2.357
    xm, zm = (x0 + x1) / 2, (z0 + z1) / 2
    yb, yf = 0.745, 0.965
    p.append(box(x1 - x0, yf - yb, z1 - z0, 0.006, STN, (xm, (yb + yf) / 2, zm)))
    p.append(box(x1 - x0 - 0.012, 0.004, z1 - z0 - 0.012, 0, RUB, (xm, yf + 0.0018, zm)))
    p.append(box(x1 - x0 + 0.006, 0.022, z1 - z0 + 0.006, 0.005, STN, (xm, yf + 0.015, zm)))
    f = yf + 0.026
    for z in (z0 + 0.10, zm, z1 - 0.10):                                      # hinges and locks
        p.append(cyl(0.008, 0.060, 10, STN, 0.001, axis="z", at=(x0 - 0.006, yf + 0.010, z - 0.03)))
    for z in (z0 + 0.14, z1 - 0.14):
        p.append(cyl(0.016, 0.010, 16, STN, 0.002).rz(90).move(x1 - 0.030, f - 0.001, z))
        p.append(box(0.007, 0.006, 0.020, 0.001, BLK, (x1 - 0.030, f + 0.011, z)))
    hood = [(f - 0.05, z1 + 0.045), (f + 0.11, z1 - 0.005), (f + 0.11, z1 - 0.011), (f - 0.05, z1 + 0.037)]
    p.append(yz(hood, x1 - x0 + 0.05, x0 - 0.025, STN))
    # display with bezel, keys, lamps, key switch, hour meter, E-stop
    p.append(box(0.250, 0.014, 0.170, 0.006, BLK, (xm - 0.02, f + 0.006, 2.215)))
    p.append(box(0.190, 0.004, 0.110, 0.001, GLS, (xm - 0.02, f + 0.0145, 2.225)))
    for k in range(6):
        p.append(box(0.022, 0.006, 0.012, 0.002, FACE, (xm - 0.02 - 0.0875 + 0.035 * k, f + 0.015, 2.150)))
    for k, xk in enumerate((x0 + 0.075, x0 + 0.145, x0 + 0.215)):             # pilot lamps
        p.append(lathe([(0, 0), (0, 0.016), (0.008, 0.016), (0.008, 0.012), (0.018, 0.009), (0.021, 0)], 16, GLS).rz(90).move(xk, f - 0.001, 2.065))
    p.append(box(0.070, 0.010, 0.036, 0.003, BLK, (x1 - 0.120, f + 0.004, 2.065)))
    p.append(box(0.050, 0.003, 0.018, 0, GLS, (x1 - 0.120, f + 0.010, 2.065)))
    p.append(join([cyl(0.020, 0.010, 18, STN, 0.002), box(0.014, 0.005, 0.020, 0.001, BARE, (0.018, 0, 0)), box(0.020, 0.018, 0.006, 0.002, BARE, (0.034, 0, 0))]).rz(90).move(x0 + 0.090, f - 0.001, 1.955))
    for k, c in enumerate((FACE, FACE)):
        p.append(join([cyl(0.017, 0.006, 18, STN, 0.001), cyl(0.012, 0.010, 16, c, 0.002, (0.004, 0, 0))]).rz(90).move(x0 + 0.175 + 0.065 * k, f - 0.001, 1.955))
    es = join([cyl(0.045, 0.006, 26, FACE, 0.001), cyl(0.016, 0.026, 16, BLK), lathe([(0.018, 0), (0.018, 0.020), (0.022, 0.029), (0.034, 0.030), (0.044, 0.022), (0.047, 0)], 24, RED)])
    p.append(es.rz(90).move(x1 - 0.095, f - 0.001, 1.930))
    p.append(box(0.30, 0.003, 0.045, 0.001, FACE, (xm, f + 0.001, 1.835)))     # label strip, schematic pocket
    p.append(box(0.34, 0.012, 0.09, 0.003, STN, (xm, f + 0.004, 1.745)))
    for k in range(5):                                                        # cable glands below
        g = join([nut(0.030, 0.008, BLK), cyl(0.013, 0.018, 12, BLK, 0.002, (0.008, 0, 0)), nut(0.026, 0.012, BLK).move(0.020)])
        p.append(g.ry(90).move(x0 + 0.075 + 0.082 * k, 0.855, z0))
    for z in (z0 + 0.12, z1 - 0.12):                                          # brackets to the column
        p.append(box(0.10, 0.06, 0.008, 0.001, PAINT, (x1 + 0.035, 0.90, z)))
        p.append(box(0.06, 0.008, 0.07, 0.001, PAINT, (x1 + 0.02, 0.875, z)))
    # three gauges on the column: discharge pressure, suction vacuum, engine oil
    yc = YS - 0.007
    p.append(plate(rect2(0.38, 0.47, 0.03, 3), 0.005, "xz", STN, 0.001, at=(2.913, yc + 0.0025, 2.165)))
    for dx in (-0.17, 0.17):
        for dz in (-0.215, 0.215):
            p.append(bolt(0.007).rz(90).move(2.913 + dx, yc + 0.005, 2.165 + dz))
    for x, z, D, nd in ((2.913, 2.275, 0.160, 42), (2.822, 2.065, 0.100, -60), (3.004, 2.065, 0.100, 15)):
        p.append(dial(D, nd).rz(90).move(x, yc + 0.006, z))
        p.append(ring(D / 2 - 0.004, D / 2 + 0.014, 0.004, 32, STN).rz(90).move(x, yc + 0.005, z))
        p.append(box(0.07 if D < 0.15 else 0.10, 0.002, 0.014, 0, FACE, (x, yc + 0.006, z - D / 2 - 0.026)))
    p.append(es.rz(90).move(2.913, yc + 0.004, 1.800))
    p.append(box(0.13, 0.010, 0.13, 0.004, BLK, (2.913, yc + 0.001, 1.800)))
    # battery box, lid on hinges, latches, vents
    bx, by = 1.62, -0.825
    p.append(boxz(0.74, 0.27, 0.27, 0.005, PAINT, (bx, by, HB + 0.020)))
    p.append(prism(rect2(0.77, 0.30), 0.016, PAINT, 0.003).move(bx, by, HB + 0.291))
    p.append(loft([np.column_stack([rect2(0.77, 0.30), np.full(4, 0.307)]), np.column_stack([rect2(0.74, 0.27), np.full(4, 0.330)])], PAINT, 25).move(bx, by, HB))
    for dx in (-0.24, 0.24):
        p.append(cyl(0.007, 0.09, 10, GALV).move(bx + dx - 0.045, by + 0.153, HB + 0.300))
        p.append(box(0.030, 0.012, 0.075, 0.002, STN, (bx + dx, by - 0.141, HB + 0.275)))
        p.append(box(0.040, 0.020, 0.014, 0.003, STN, (bx + dx, by - 0.146, HB + 0.305)))
        p.append(boxz(0.06, 0.31, 0.020, 0.002, DARK, (bx + dx, by, HB)))
    for k in range(5):
        p.append(box(0.09, 0.006, 0.006, 0.001, PAINT, (bx, by - 0.137, HB + 0.11 + 0.018 * k)))
    # fire extinguisher on the far column
    ex, ey = 3.290, -0.905
    bod = lathe([(0, 0), (0, 0.070), (0.010, 0.082), (0.030, 0.085), (0.400, 0.085), (0.450, 0.070), (0.478, 0.035), (0.485, 0.024), (0.505, 0.024), (0.505, 0)], 30, RED)
    p.append(upright(bod, ex, ey, 1.285))
    p.append(upright(cyl(0.021, 0.035, 14, BRASS, 0.003), ex, ey, 1.785))
    p.append(box(0.115, 0.018, 0.008, 0.002, BLK, (ex + 0.020, ey, 1.842)))
    p.append(box(0.115, 0.018, 0.008, 0.002, BLK, (0.045, 0, 0)).ry(-22).move(ex - 0.02, ey, 1.826))
    p.append(cyl(0.013, 0.010, 14, FACE, 0.001).rz(-90).move(ex, ey - 0.020, 1.803))
    p.append(tube(fillet([(ex + 0.018, ey, 1.803), (ex + 0.085, ey, 1.800), (ex + 0.105, ey, 1.70), (ex + 0.100, ey, 1.42)], 0.05, 14), 0.011, 10, RUB))
    p.append(upright(lathe([(0, 0), (0, 0.022), (0.05, 0.016), (0.12, 0.012), (0.12, 0)], 14, BLK), ex + 0.100, ey, 1.32))
    for z in (1.38, 1.64):
        p.append(upright(ring(0.0853, 0.0885, 0.028, 30, STN), ex, ey, z))
        p.append(box(0.030, 0.06, 0.05, 0.002, GALV, (3.196, ey, z + 0.014)))
    p.append(box(0.012, 0.12, 0.46, 0.002, GALV, (3.187, ey, 1.52)))
    # automatic lubricator on the near column
    lx, ly, lz = 3.262, 0.905, 1.46
    p.append(box(0.12, 0.13, 0.11, 0.008, BLK, (lx, ly, lz)))
    p.append(upright(lathe([(0, 0), (0, 0.054), (0.15, 0.054), (0.152, 0.058), (0.170, 0.058), (0.178, 0.045), (0.178, 0)], 26, GLS), lx, ly, lz + 0.055))
    p.append(upright(cyl(0.050, 0.055, 24, PAINT), lx, ly, lz + 0.057))
    p.append(box(0.012, 0.16, 0.30, 0.002, GALV, (3.187, ly, lz + 0.04)))
    # lights: two over the pump end, one on each side, one at the radiator
    for s in (-1, 1):
        p.append(lamp((1, s * 0.15, -0.25), (3.525, s * 0.86, 2.560)))
        p.append(lamp((0.15, s, -0.25), (1.65, s * (YS + 0.055), 2.560)))
        p.append(droop((3.475, s * 0.86, 2.565), (-1, 0, 0.3), (3.47, s * 0.78, 2.66), (-0.6, 0, 1), 0.0045, 0.03, 0.9, 6, 8, BLK, False))
    # strobe beacon
    p.append(upright(join([cyl(0.014, 0.16, 12, GALV), lathe([(0.15, 0), (0.15, 0.060), (0.175, 0.062), (0.180, 0.056), (0.180, 0)], 26, BLK), lathe([(0.1805, 0), (0.1805, 0.053), (0.235, 0.050), (0.262, 0.032), (0.268, 0)], 26, GLS)]), 3.28, -0.72, 2.79))
    return join(p)


# ==================================================================== hoses, lines and cables
def hoses():
    """Every line starts and ends on a fitting that exists on the machine."""
    (vp, vin) = vacuum_pump_cached()
    p = []
    t = TZ1 - 0.002
    vx, vy = TX0 + 0.16, 0.06
    fx, fy, fz = vx - 0.13, vy - 0.16, t + 0.045
    # vacuum line: filter bowl on the priming tank -> vacuum pump head, over the casing
    p.append(cyl(0.013, 0.03, 10, BRASS).rz(180).move(fx - 0.040, fy, fz))
    p.append(droop((fx - 0.068, fy, fz), (-1, -0.1, 0.02), (vin[0], vin[1], vin[2] + 0.035), (0.06, 0.12, -1), 0.017, 0.10, 0.50, 12, 26, RUB, True, BRASS))
    # priming line: valve on the tank -> casing vent
    p.append(nut(0.030, 0.020, BRASS).ry(-90).move(XV - 0.10, 0.10, CZ + 0.355))
    p.append(droop((TX0 - 0.088, 0.33, 1.845), (-1, 0, -0.05), (XV - 0.10, 0.10, CZ + 0.385), (-0.15, -0.5, -1), 0.012, 0.02, 0.5, 10, 18, RUB, True, BRASS))
    # gland flushing: tank bottom -> stuffing box
    p.append(nut(0.026, 0.016, BRASS).rz(180).move(TX0 + 0.045, -0.24, 0.965))
    p.append(droop((TX0 + 0.020, -0.24, 0.965), (-1, 0, -0.2), (4.400, -0.118, CZ), (-0.1, 1, 0.15), 0.009, 0.10, 0.55, 9, 20, RUB, True, BRASS))
    # level probe cables: tank -> deck -> column -> control panel
    for k, (y, z) in enumerate(((0.235, 1.66), (0.34, 1.47))):
        d = 0.016 * k
        p.append(tube(fillet([(TX0 - 0.085, y, z), (TX0 - 0.15, y, z), (TX0 - 0.17, 0.54 + d, 1.10), (TX0 - 0.19, 0.58 + d, HB + 0.008), (4.60, 0.60 + d, HB + 0.008), (3.60, 0.80 + d, HB + 0.008),
                              (3.24, 0.93, HB + 0.008), (3.215, 0.93 + d * 0.5, HB + 0.20), (3.215, 0.93 + d * 0.5, 1.22), (3.10, 0.93, 1.40), (2.72, 0.90, 1.47), (x_gland(3 + k), 0.855, 1.50), (x_gland(3 + k), 0.855, 1.615)],
                             0.07, 14), 0.0065, 8, BLK))
    # engine harness: control panel -> block -> ECU under the sump
    p.append(tube(fillet([(x_gland(1), 0.855, 1.615), (x_gland(1), 0.855, 1.46), (2.16, 0.62, 1.22), (2.16, 0.46, CZ - 0.24), (2.34, 0.42, HB + 0.09), (2.34, -0.34, HB + 0.09), (2.20, -0.46, CZ - 0.24), (2.07, -0.400, CZ - 0.20), (2.07, -0.400, CZ - 0.115)],
                         0.09, 12), 0.016, 12, BLK))
    p.append(tube(fillet([(x_gland(2), 0.855, 1.615), (x_gland(2), 0.855, 1.44), (2.20, 0.66, 1.20), (2.00, 0.400, CZ - 0.16), (1.60, 0.380, CZ - 0.155), (1.10, 0.395, CZ - 0.155), (1.06, 0.43, CZ + 0.10), (1.07, 0.485, CZ + 0.245)],
                         0.08, 12), 0.011, 10, BLK))
    for x, z in ((1.72, CZ + 0.10), (1.96, CZ - 0.14), (1.48, CZ + 0.12)):     # sensors
        p.append(join([nut(0.020, 0.010, BRASS), cyl(0.008, 0.022, 10, BLK, 0.002, (0.010, 0, 0))]).rz(90).move(x, 0.340, z))
        p.append(droop((x, 0.370, z), (0, 1, 0), (x + 0.07, 0.384, CZ - 0.150), (0.4, 0, -1), 0.0035, 0.0, 0.5, 6, 9, BLK, False))
    p.append(tube(fillet([(1.89, -0.400, CZ - 0.115), (1.89, -0.400, CZ - 0.175), (1.55, -0.385, CZ - 0.185), (1.16, -0.385, CZ - 0.185), (1.13, -0.40, CZ + 0.18), (1.20, -0.33, CZ + 0.42), (1.30, -0.245, CZ + 0.455), (2.35, -0.245, CZ + 0.455)], 0.05, 14), 0.009, 9, BLK))
    for k in range(6):
        x = 1.84 + (k - 2.5) * 0.248
        p.append(droop((x + 0.02, -0.245, CZ + 0.460), (0.2, 0.4, 1), (x + 0.03, -0.205, CZ + 0.500), (0, 1, 0.1), 0.004, 0, 0.5, 6, 6, BLK, False))
    # battery cables: box -> starter, and earth to the block
    p.append(tube(fillet([(1.98, -0.74, HB + 0.16), (2.06, -0.72, HB + 0.16), (2.14, -0.62, HB + 0.014), (2.20, -0.30, HB + 0.014), (2.22, 0.34, HB + 0.014), (2.27, 0.56, HB + 0.10), (2.30, 0.53, CZ - 0.28), (2.352, 0.505, CZ - 0.185)], 0.06, 14), 0.011, 10, RED))
    p.append(tube(fillet([(1.98, -0.78, HB + 0.13), (2.04, -0.77, HB + 0.13), (2.10, -0.64, HB + 0.014), (2.42, -0.50, HB + 0.014), (2.52, -0.40, CZ - 0.30), (2.52, -0.325, CZ - 0.235)], 0.06, 14), 0.011, 10, BLK))
    for q in ((1.985, -0.74, HB + 0.16), (1.985, -0.78, HB + 0.13)):
        p.append(nut(0.030, 0.014, BLK).move(*q))
    # fuel: base pick-up -> filters -> rail, and return
    for x in (1.10, 1.17):
        p.append(upright(join([nut(0.034, 0.018, BRASS), cyl(0.011, 0.03, 10, BRASS, 0.001, (0.016, 0, 0))]), x, -0.64, HB))
    p.append(droop((1.10, -0.64, HB + 0.055), (0, 0, 1), (1.175, -0.455, CZ + 0.055), (1, 0.1, 0), 0.0115, 0.0, 0.5, 10, 18, RUB, True, GALV))
    p.append(droop((1.485, -0.455, CZ + 0.055), (1, -0.1, 0.1), (1.155, -0.1345, CZ + 0.523), (1, 0, 0), 0.009, 0.0, 0.9, 9, 24, RUB, True, GALV))
    p.append(droop((1.17, -0.64, HB + 0.055), (0, 0, 1), (1.155, 0.1345, CZ + 0.523), (1, 0, 0), 0.009, -0.05, 0.55, 9, 26, RUB, True, GALV))
    # crankcase breather
    p.append(droop((2.47, -0.185, CZ + 0.575), (1, -0.4, 0.3), (2.600, -0.60, HB + 0.07), (0, 0, -1), 0.019, 0.0, 0.5, 12, 22, RUB, False))
    p.append(band(0.019, 0.012, 0.0016, 16).xf(frame_x((1, -0.4, 0.3)), (2.490, -0.193, CZ + 0.581)))
    # sensing lines to the column gauges, clipped along the deck edge
    px = XV + 0.1778 + 0.014
    zt = CZ + 0.425 - C.BEND_R + 0.045
    p.append(tube(fillet([(px, U["disch_y"], zt), (px + 0.05, U["disch_y"], zt), (px + 0.05, 1.10, zt - 0.10), (px + 0.04, 0.955, HB + 0.007), (3.30, 0.955, HB + 0.007), (3.196, 0.965, HB + 0.03), (3.196, 0.965, 1.98), (3.13, 0.965, 2.18), (2.98, 0.955, 2.25)], 0.05, 14), 0.0055, 7, STN))
    p.append(tube(fillet([(TX0 - 0.002, 0.42, 2.16), (TX0 - 0.05, 0.42, 2.16), (TX0 - 0.08, 0.80, 1.60), (TX0 - 0.09, 0.970, HB + 0.007), (3.34, 0.972, HB + 0.007), (3.208, 0.965, HB + 0.05), (3.208, 0.965, 1.95), (3.10, 0.965, 2.06), (3.03, 0.955, 2.065)], 0.05, 14), 0.0055, 7, STN))
    for x in np.arange(3.55, 4.75, 0.38):
        p.append(box(0.022, 0.046, 0.004, 0.001, STN, (x, 0.963, HB + 0.0145)))
        p.append(upright(bolt(0.006, washer=False), x, 0.982, HB + 0.002))
    # grease lines: lubricator -> both bearing nipples
    down = [(3.262, 0.872, 1.410), (3.262, 0.872, HB + 0.02), (3.505, 0.72, HB + 0.02), (3.535, 0.50, HB + 0.06), (3.535, 0.285, CZ - 0.06)]
    for k, rest in enumerate(([(3.575, 0.215, CZ + 0.14), (3.640, 0.07, CZ + 0.285), (3.640, 0.0, CZ + 0.285), (3.640, 0.0, CZ + 0.250)],
                              [(3.575, 0.235, CZ + 0.05), (3.74, 0.212, CZ + 0.05), (4.09, 0.212, CZ + 0.05), (4.185, 0.215, CZ + 0.14), (4.185, 0.07, CZ + 0.285), (4.185, 0.0, CZ + 0.285), (4.185, 0.0, CZ + 0.250)])):
        sh = 0.012 * k
        p.append(tube(fillet([(x + (sh if i < 3 else 0), y, z + (sh if i >= 3 else 0)) for i, (x, y, z) in enumerate(down)] + rest, 0.03, 18), 0.0038, 6, BLK))
    return join(p)


def x_gland(k):
    return 2.130 + 0.075 + 0.082 * k


@lru_cache(maxsize=2)
def vacuum_pump_cached():
    return vacuum_pump()


# ==================================================================== heavy tow skid
SK_H = U["height_skid"] - U["height"]                                         # 416 mm


def chain(path, d=0.018, pitch=0.060, mat=BARE):
    """Round-link chain along a path; neighbouring links turned by 90 degrees."""
    s = arclen(path)
    k = int(s[-1] / pitch)
    a = np.linspace(-90, 90, 6)
    r, hl = 0.022, pitch / 2 + d / 2 - 0.022
    lp = [(hl + r * math.cos(math.radians(t)), r * math.sin(math.radians(t)), 0) for t in a] + \
         [(-hl - r * math.cos(math.radians(t)), -r * math.sin(math.radians(t)), 0) for t in a]
    lp = np.array(lp + lp[:1])
    n = 7
    m = len(lp) - 1
    T = np.roll(lp[:-1], -1, 0) - np.roll(lp[:-1], 1, 0)
    T /= np.linalg.norm(T, axis=1, keepdims=True)
    Nn = np.stack([T[:, 1], -T[:, 0], T[:, 2]], 1)
    th = TAU * np.arange(n) / n
    Q = lp[:-1][:, None] + d / 2 * (np.cos(th)[None, :, None] * Nn[:, None] + np.sin(th)[None, :, None] * np.array([0, 0, 1.0]))
    Q = np.concatenate([Q, Q[:, :1]], 1)
    u = np.r_[0, np.cumsum(np.linalg.norm(np.diff(lp, axis=0), axis=1))]
    v = np.arange(n + 1) * math.pi * d / n
    one = weld(grid(Q, np.broadcast_to(u[:, None], (m + 1, n + 1)), np.broadcast_to(v[None], (m + 1, n + 1)), mat, 60, close_i=True)).outward()
    out = []
    for i in range(k):
        q = (i + 0.5) * s[-1] / k
        c = np.array([np.interp(q, s, path[:, j]) for j in range(3)])
        e = np.array([np.interp(min(q + 0.01, s[-1]), s, path[:, j]) - np.interp(max(q - 0.01, 0), s, path[:, j]) for j in range(3)])
        out.append(one.rx(90 * (i % 2) + 8 * math.sin(i * 1.7)).xf(frame_x(e), c))
    return join(out)


def skid():
    """Dozer-proof skid: runners with wear plates, raised push bar, cheeks, lugs and tow chains."""
    p = []
    zb, wp = -SK_H, 0.025
    ys = U["skid_W"] / 2
    xf, xr = -1.790, L + 0.486
    # runner outline from the side elevation (bottom corners, slopes, both ends)
    o = [(-0.476, zb + wp), (6.055, zb + wp), (xr - 0.02, 0.285), (xr - 0.02, 0.715), (xr - 0.25, 0.715), (xr - 0.25, 0.310), (5.850, 0.0), (-0.252, 0.0),
         (-1.555, 0.985), (-1.555, 1.375), (xf + 0.02, 1.375), (xf + 0.02, 0.966)]
    for s in (-1, 1):
        p.append(xz(o, 0.20, s * (ys - 0.105), DARK, 0.008))
        p.append(box(6.53, 0.225, wp, 0.003, BARE, (2.79, s * (ys - 0.1125), zb + wp / 2)))
        for a, b in (((-0.476, zb + wp), (xf + 0.02, 0.966)), ((6.055, zb + wp), (xr - 0.02, 0.285))):
            a, b = np.array([a[0], s * (ys - 0.1125), a[1]]), np.array([b[0], s * (ys - 0.1125), b[1]])
            d = unit(b - a)
            n_ = np.array([d[2], 0, -d[0]])
            n_ = n_ if n_[2] < 0 else -n_
            p.append(bar(a + n_ * wp * 0.45, b + n_ * wp * 0.45, 0.225, wp, 0.003, BARE, up=-n_))
        # cheeks holding the base, with pins
        for c, pins in (([(-0.25, 0.0), (0.722, 0.0), (0.060, 0.674), (-0.030, 0.674), (-0.25, 0.560)], ((0.055, 0.50), (0.30, 0.16))),
                        ([(5.340, 0.0), (5.850, 0.0), (6.440, 0.300), (6.440, 0.674), (5.960, 0.674)], ((6.16, 0.50), (5.86, 0.16))),
                        ([(2.470, 0.0), (3.640, 0.0), (3.540, 0.130), (3.440, 0.190), (2.670, 0.190), (2.570, 0.130)], ((2.72, 0.11), (3.39, 0.11)))):
            p.append(xz(c, 0.030, s * (YS + 0.018), DARK, 0.004))
            for x, z in pins:
                p.append(join([cyl(0.048, 0.010, 22, DARK, 0.002), cyl(0.026, 0.030, 18, GALV, 0.004), nut(0.050, 0.012, GALV).move(0.022)]).rz(90 * s).move(x, s * (YS + 0.032), z))
        # front brace and strut
        p.append(bar((-1.56, s * (ys - 0.14), 1.25), (-0.10, s * (ys - 0.14), 0.56), 0.12, 0.14, 0.008, DARK))
        p.append(box(0.16, 0.13, 0.62, 0.006, DARK, (-0.160, s * (ys - 0.14), 0.29)))
        for x, z, h in ((-1.02, 1.03, 0.17), (xr - 0.145, 0.700, 0.20)):       # lifting lugs
            lg = round_poly([(x - 0.10, z), (x + 0.10, z), (x + 0.075, z + h), (x - 0.075, z + h)], [0, 0, 0.07, 0.07], 7)
            p.append(xz(lg, 0.035, s * (ys - 0.14), DARK, 0.004, [circle2(0.030, 14, x, z + h - 0.075)]))
    # push bar and rear bar
    p.append(box(0.224, 2 * ys, 0.419, 0.018, DARK, (xf + 0.112, 0, 1.1755)))
    p.append(box(0.014, 2 * ys - 0.16, 0.30, 0.003, BARE, (xf - 0.0035 + 0.004, 0, 1.1755)))
    p.append(box(0.250, 2 * ys, 0.438, 0.018, DARK, (xr - 0.125, 0, 0.504)))
    for x in (0.55, 2.05, 3.60, 5.25):                                        # cross beams under the base
        p.append(section(sec_h(0.20, 0.16, 0.009, 0.014), 2 * ys - 0.40, DARK).rz(90).move(x, -(ys - 0.20), -0.101))
    p.append(bar((-1.325, -(ys - 0.18), 0.68), (-1.325, ys - 0.18, 0.68), 0.10, 0.10, 0.006, DARK))
    # tow chains hanging from padeyes to a master link
    rz = 0.52
    for s in (-1, 1):
        pe = round_poly([(0, -0.065), (0.085, -0.065), (0.085, 0.065), (0, 0.065)], [0, 0.055, 0.055, 0], 6)
        p.append(plate(pe, 0.030, "xy", DARK, 0.003, [circle2(0.024, 12, 0.046, 0)]).rz(180).move(xf + 0.004, s * 0.66, 1.12))
        A, B = np.array([xf - 0.050, s * 0.66, 1.105]), np.array([xf - 0.060, s * 0.050, rz + 0.055])
        t = np.linspace(0, 1, 30)[:, None]
        q = A + (B - A) * t
        q[:, 2] -= 0.16 * (4 * t[:, 0] * (1 - t[:, 0]))
        q[:, 0] -= 0.015 * np.sin(math.pi * t[:, 0])
        p.append(chain(q))
    ml = rect2(0.15, 0.24, 0.0745, 7)
    c = np.array([xf - 0.060, 0, rz - 0.055])
    lp = np.column_stack([np.full(len(ml), c[0]), ml[:, 0] + c[1], ml[:, 1] + c[2]])
    lp = np.vstack([lp, lp[:1]])
    p.append(_closed_tube(lp, 0.014, 10, BARE))
    return join(p)


def _closed_tube(loop, r, n, mat):
    """Round bar along a closed planar loop (first point repeated at the end)."""
    P = loop[:-1]
    T = np.roll(P, -1, 0) - np.roll(P, 1, 0)
    T /= np.linalg.norm(T, axis=1, keepdims=True)
    nr = unit(np.cross(P - P.mean(0), np.roll(P, -1, 0) - P.mean(0)).sum(0))
    S = np.cross(T, nr)
    th = TAU * np.arange(n) / n
    Q = P[:, None] + r * (np.cos(th)[None, :, None] * S[:, None] + np.sin(th)[None, :, None] * nr)
    Q = np.concatenate([Q, Q[:, :1]], 1)
    m = len(P)
    u = arclen(loop)
    v = np.arange(n + 1) * TAU * r / n
    return weld(grid(Q, np.broadcast_to(u[:, None], (m + 1, n + 1)), np.broadcast_to(v[None], (m + 1, n + 1)), mat, 60, close_i=True)).outward()


# ==================================================================== service walkway (separate asset)
def grating(lx, ly, mat=GALV, pitch=0.034, h=0.030):
    """Bar grating with its top at z = 0."""
    p = []
    n = int(round(lx / pitch))
    for k in range(n + 1):
        p.append(box(0.004, ly, h, 0, mat, (-lx / 2 + lx * k / n, 0, -h / 2)))
    for k in range(int(ly / 0.10) + 1):
        y = -ly / 2 + 0.03 + (ly - 0.06) * k / max(1, int(ly / 0.10))
        p.append(cyl(0.004, lx, 6, mat, at=(-lx / 2, y, -0.005)))
    return join(p)


def walkway_part():
    """Grated platform over the discharge line with handrail and hanging steps."""
    p = []
    x0, x1, y0, y1 = 1.100, 3.100, YS + 0.030, 1.780
    p.append(grating(x1 - x0 - 0.02, y1 - y0 - 0.02).move((x0 + x1) / 2, (y0 + y1) / 2, HB))
    for a, b in (((x0, y0), (x1, y0)), ((x1, y0), (x1, y1)), ((x1, y1), (x0, y1)), ((x0, y1), (x0, y0))):
        d = np.subtract(b, a)
        q = section(sec_l(0.045, 0.045, 0.005), float(np.hypot(*d)), DARK).move(0, 0, 0)
        p.append(q.xf(rot_z(math.degrees(math.atan2(d[1], d[0]))), (*a, HB - 0.046)))
    for x in (x0 + 0.10, 2.10, x1 - 0.10):                                    # cantilever brackets on the base side
        p.append(box(0.05, y1 - YS - 0.01, 0.05, 0.004, DARK, (x, (y1 + YS) / 2, HB - 0.072)))
        p.append(box(0.14, 0.012, 0.16, 0.002, DARK, (x, YS + 0.006, HB - 0.095)))
        for dx in (-0.05, 0.05):
            for dz in (-0.05, 0.05):
                p.append(bolt(0.010).rz(90).move(x + dx, YS + 0.012, HB - 0.095 + dz))
    # handrail, open at the steps
    gap0, gap1 = x0 + 0.02, x0 + 0.66
    yr = y1 - 0.022
    zt, zm = HB + 1.05, HB + 0.56
    for a, b in ((gap1, x1 - 0.022),):
        top = fillet([(a, yr, HB - 0.04), (a, yr, zt), (b, yr, zt), (b, y0 + 0.05, zt), (b, y0 + 0.05, HB - 0.02)], 0.09, 15)
        p.append(tube(top, 0.0215, 14, RED))
        p.append(tube(fillet([(a, yr, zm), (b, yr, zm), (b, y0 + 0.05, zm)], 0.09, 15), 0.0170, 12, RED))
    p.append(cyl(0.0215, zt - HB + 0.04, 14, RED, axis="z", at=(2.43, yr, HB - 0.04)))
    p.append(cyl(0.0215, zt - HB + 0.04, 14, RED, axis="z", at=(x1 - 0.022, yr - 0.0, HB - 0.04)))
    hp = fillet([(gap0, yr, HB - 0.04), (gap0, yr, zt), (gap0, y0 + 0.05, zt), (gap0, y0 + 0.05, HB - 0.02)], 0.09, 15)
    p.append(tube(hp, 0.0215, 14, RED))
    p.append(tube([(gap0, yr, zm), (gap0, y0 + 0.05, zm)], 0.0170, 12, RED))
    for a, b in (((gap1, yr + 0.018), (x1, yr + 0.018)), ((x1 - 0.004, yr), (x1 - 0.004, y0 + 0.03)), ((gap0 - 0.016, yr), (gap0 - 0.016, y0 + 0.03))):      # kick plates
        p.append(bar((*a, HB + 0.055), (*b, HB + 0.055), 0.005, 0.10, 0, RED))
    # steps down to the pad on the outer side
    sx, sw = (gap0 + gap1) / 2, 0.56
    bot = -SK_H + 0.02
    dz = (HB - bot) / 4
    for s in (-1, 1):
        pl = [(y1, HB + 0.0), (y1 + 0.02, HB + 0.0), (y1 + 0.66, bot), (y1 + 0.55, bot), (y1, HB - 0.17)]
        p.append(plate(pl, 0.008, "yz", DARK, at=(sx + s * sw / 2, 0, 0)))
    for k in range(1, 4):
        z = HB - dz * k
        y = y1 + 0.02 + 0.64 * (HB - z) / (HB - bot) - 0.055
        p.append(grating(sw - 0.02, 0.21).move(sx, y + 0.02, z))
        for s in (-1, 1):
            p.append(bar((sx - sw / 2 + 0.005, y + 0.02 + s * 0.105, z - 0.016), (sx + sw / 2 - 0.005, y + 0.02 + s * 0.105, z - 0.016), 0.004, 0.036, 0, GALV))
    return join(p)


# ==================================================================== assets
def unit_part():
    parts = [skid(), base(), canopy(), radiator(), engine(), air_exhaust(), coolant(), driveline(), bearing_frame(),
             wet_end_cached()[0], discharge_cached()[0], priming(), vacuum_pump_cached()[0], controls(), hoses()]
    return join(parts)


def pump_asset():
    part = unit_part()
    end = discharge_cached()[1]
    ports = [((6.106, 0, CZ), (1, 0, 0)), (end, (-1, 0, 0))]
    ys = U["skid_W"] / 2
    H = [box_hull(6.50, 2 * ys, SK_H - 0.01, (2.80, 0, -SK_H)), box_hull(L, W, HB - 0.01, (L / 2, 0, 0.0)),
         box_hull(0.24, 2 * ys, 0.42, (-1.678, 0, 0.965)), box_hull(0.25, 2 * ys, 0.43, (L + 0.361, 0, 0.285)),
         box_hull(0.58, W, 1.72, (0.45, 0, HB + 0.005)), box_hull(0.55, 0.10, 1.72, (2.915, YS - 0.055, HB + 0.005)), box_hull(0.55, 0.10, 1.72, (2.915, -YS + 0.055, HB + 0.005)),
         box_hull(3.31, W, 0.38, (1.814, 0, 2.440)), box_hull(1.72, 1.02, 1.40, (1.72, 0, 0.84)), box_hull(1.22, 0.36, 0.38, (2.26, 0, 2.845)),
         box_hull(0.50, 0.25, 0.72, (2.37, 0.86, 1.645)), box_hull(1.45, 0.60, 0.95, (3.58, 0, HB + 0.005)), box_hull(0.55, 1.12, 1.17, (XV, 0, HB + 0.02)),
         box_hull(0.82, 0.95, 1.66, (5.506, 0, 0.78)), disc_hull(0.262, 5.95, 6.10).move(0, 0, CZ)]
    for s in (-1, 1):
        H.append(hull([(x, s * y, z) for y in (ys - 0.20, ys) for x, z in ((-0.30, 0.01), (-0.70, 0.01), (-1.55, 0.955), (-1.55, 1.10), (-1.35, 1.25), (-0.10, 0.60))]))
    yl, zl = U["disch_y"], U["disch_z"]
    H += [disc_hull(0.262, -0.29, 3.95).move(0, yl, zl), upright(disc_hull(0.20, 0.64, 1.72), XV, yl, 0),
          box_hull(0.42, 0.84, 0.42, (XV, 0.975, 1.56))]
    return Asset("SM_DewateringPump_01", part, "PumpStation", ports, H, note="complete unit on tow skid")


def walkway_asset():
    p = walkway_part()
    H = [box_hull(2.0, 0.74, 0.07, (2.10, (YS + 1.78) / 2 + 0.01, HB - 0.07)), box_hull(1.34, 0.05, 1.05, (2.43, 1.76, HB + 0.005)),
         hull([(x, y, z) for x in (1.16, 1.72) for y, z in ((1.79, HB - 0.02), (1.79, 0.35), (2.42, -SK_H + 0.02), (2.20, -SK_H + 0.02))])]
    return Asset("SM_PumpWalkway_Side", p, "PumpStation", hulls=H, note="bolts to the service side of SM_DewateringPump_01")

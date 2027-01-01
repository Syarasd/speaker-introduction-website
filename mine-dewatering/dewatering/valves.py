"""Valves, gauges and the station manifold. In-line parts use the same design space as the pipes:
inlet joint plane at x = 0, flow along +X."""
import math

import numpy as np

from . import config as C
from .asset import Asset, box_hull, disc_hull
from .core import *  # noqa: F401,F403
from .pipes import G2, GALV, N, RUB, STEEL, _ports, flange_end, saddle_branch, steel_wall, studs, bead, blind

IRON, RED, BARE, STN, BRASS = "M_Cast_Iron", "M_Safety_Paint", "M_Bare_Steel", "M_Stainless_Steel", "M_Brass_Fitting"
Z_UP = np.array([[0, 0, -1.0], [0, 1, 0], [1, 0, 0]])        # local +X -> +Z


def upright(p, x=0, y=0, z=0):
    """Turn a part modelled along +X so that it stands on (x, y, z)."""
    return p.xf(Z_UP, (x, y, z))


def cast_flange(dn, mat=IRON, n=None):
    """Cast flange facing +X at x = 0 with a short neck (joins a cast body)."""
    od, w, D, K, nb, d, C2, rf, N1, H = C.FLANGE[dn]
    n = n or (N if dn >= 300 else 32 if dn >= 200 else 24)
    x0, ri = -G2, od / 2 - w
    rn = od / 2 + 0.012
    pr = [(x0, ri), (x0, rf / 2), (x0 - 0.004, rf / 2), (x0 - 0.004, D / 2 - 0.002), (x0 - 0.006, D / 2),
          (x0 - C2 + 0.002, D / 2), (x0 - C2, D / 2 - 0.003), (x0 - C2, rn + 0.014), (x0 - C2 - 0.005, rn + 0.005),
          (x0 - C2 - 0.014, rn), (x0 - C2 - 0.06, rn), (x0 - C2 - 0.06, ri), (x0, ri)]
    return join([lathe(pr, n, mat), ring(ri + 0.001, K / 2 - d / 2 - 0.001, G2, n, RUB, x=-G2), studs(dn, x0 - C2)])


def handwheel(D=0.5, n=6, mat=RED):
    """Dished handwheel in the plane x = 0, hub along X."""
    R, r = D / 2, 0.034 * D
    rim = _torus(R - r, r, 36, 10, mat)
    hub = lathe([(-0.045, 0), (-0.045, 0.028), (-0.04, 0.033), (0.012, 0.036), (0.02, 0.03), (0.02, 0)], 18, mat)
    sp = tube(hermite((-0.02, 0.028, 0), (-0.25, 1, 0), (0, R - r, 0), (0.25, 1, 0), 7), np.linspace(0.013, 0.0095, 8), 8, mat)
    return join([rim, hub, polar(sp, n, "x"), nut(0.03, 0.016, GALV).move(0.02), cyl(0.010, 0.014, 10, BARE, 0.002, (0.034, 0, 0))])


def _torus(R, r, n, m, mat):
    t = TAU * np.arange(m + 1) / m
    pr = [(r * math.sin(x), R - r * math.cos(x)) for x in t]
    pr[-1] = pr[0]
    return lathe(pr, n, mat, smooth=60)


def oval(wx, wy, r, n=6, z=0.0):
    q = rect2(wx, wy, min(r, wx / 2 - 1e-4, wy / 2 - 1e-4), n)
    return np.column_stack([q, np.full(len(q), z)])


def gate_valve_part():
    """Resilient-seated gate valve, EN 558 series 15 face to face 550 mm."""
    L, c = 0.55, 0.275
    body = loft([oval(0.15, 0.30, 0.07, z=-0.245), oval(0.20, 0.38, 0.09, z=-0.215), oval(0.225, 0.43, 0.10, z=-0.10),
                 oval(0.235, 0.455, 0.11, z=0.10), oval(0.235, 0.455, 0.11, z=0.30)], IRON)
    barrel = lathe([(0.03, 0), (0.03, 0.19), (0.09, 0.190), (0.15, 0.212), (0.20, 0.222), (L - 0.20, 0.222), (L - 0.15, 0.212),
                    (L - 0.09, 0.190), (L - 0.03, 0.19), (L - 0.03, 0)], N, IRON)
    fl = lambda z, t: prism(rect2(0.315, 0.535, 0.13, 7), t, IRON, 0.004).move(c, 0, z)      # noqa: E731
    p = [cast_flange(350).rz(180), cast_flange(350).move(L), barrel, body.move(c), fl(0.297, 0.030), fl(0.331, 0.030),
         prism(rect2(0.300, 0.520, 0.12, 7), 0.0042, RUB).move(c, 0, 0.3269)]
    bon = loft([oval(0.225, 0.44, 0.10, z=0.361), oval(0.215, 0.42, 0.10, z=0.43), oval(0.18, 0.30, 0.085, z=0.50),
                oval(0.135, 0.17, 0.065, z=0.545), oval(0.128, 0.130, 0.0635, z=0.60)], IRON)
    p.append(bon.move(c))
    for s in (-1, 1):                                     # stiffening webs
        p.append(box(0.022, 0.05, 0.16, 0.004, IRON, (c, s * 0.170, 0.455)))
        p.append(box(0.30, 0.016, 0.05, 0.003, IRON, (c, s * 0.215, 0.0)))
    # bonnet bolts on the oval
    o = rect2(0.283, 0.503, 0.115, 7)
    per = np.r_[0, np.cumsum(np.linalg.norm(np.roll(o, -1, 0) - o, axis=1))]
    q = np.vstack([o, o[:1]])
    for k in range(14):
        t = (k + 0.5) / 14 * per[-1]
        x, y = np.interp(t, per, q[:, 0]), np.interp(t, per, q[:, 1])
        p.append(upright(bolt(0.016, tail=0.006), c + x, y, 0.361))
        p.append(upright(bolt(0.016, tail=0.006).rz(180), c + x, y, 0.297))
    # gland, stem and handwheel
    p.append(upright(lathe([(0, 0), (0, 0.078), (0.018, 0.078), (0.02, 0.05), (0.07, 0.046), (0.07, 0)], 24, IRON), c, 0, 0.598))
    for s in (-1, 1):
        p.append(upright(bolt(0.012, tail=0.006), c, s * 0.061, 0.616))
    p.append(upright(lathe([(0, 0), (0, 0.040), (0.012, 0.040), (0.014, 0.026), (0.03, 0.026), (0.03, 0)], 20, BRASS), c, 0, 0.667))
    p.append(upright(cyl(0.019, 0.14, 16, BARE), c, 0, 0.69))
    p.append(upright(handwheel(0.50), c, 0, 0.815))
    return join(p), L


def gate_valve():
    p, L = gate_valve_part()
    hulls = [disc_hull(0.262, 0.002, 0.066), disc_hull(0.21, 0.072, L - 0.072), disc_hull(0.262, L - 0.066, L - 0.002),
             box_hull(0.30, 0.52, 0.27, (L / 2, 0, 0.225)), box_hull(0.16, 0.18, 0.26, (L / 2, 0, 0.50)), box_hull(0.5, 0.5, 0.05, (L / 2, 0, 0.79))]
    return Asset("SM_Valve_Gate_DN350", p, "Valves", _ports(L), hulls)


def check_valve_part(lever=1):
    """Swing check valve, 800 mm face to face, bolted top cover, outside lever with counterweight."""
    L = 0.80
    prof = [(0.03, 0), (0.03, 0.19), (0.10, 0.191), (0.17, 0.215), (0.25, 0.243), (0.36, 0.252), (0.47, 0.245), (0.58, 0.215),
            (0.68, 0.191), (L - 0.03, 0.19), (L - 0.03, 0)]
    p = [cast_flange(350).rz(180), cast_flange(350).move(L), lathe(prof, N, IRON)]
    c = 0.345
    hat = loft([oval(0.37, 0.40, 0.14, z=0.10), oval(0.36, 0.39, 0.15, z=0.22), oval(0.36, 0.38, 0.15, z=0.315)], IRON)
    p.append(hat.move(c))
    cov = rect2(0.44, 0.46, 0.17, 7)
    p += [prism(cov, 0.028, IRON, 0.004).move(c, 0, 0.300), prism(cov * 0.97, 0.0042, RUB).move(c, 0, 0.3279),
          prism(cov, 0.030, IRON, 0.005).move(c, 0, 0.332)]
    dome = loft([oval(0.33, 0.35, 0.15, z=0.360), oval(0.31, 0.33, 0.145, z=0.378), oval(0.22, 0.24, 0.10, z=0.392)], IRON)
    p.append(dome.move(c))
    for a in (-45, 45):
        p.append(box(0.34, 0.016, 0.026, 0.003, IRON).rz(a).move(c, 0, 0.384))
    o = rect2(0.39, 0.41, 0.15, 7)
    per = np.r_[0, np.cumsum(np.linalg.norm(np.roll(o, -1, 0) - o, axis=1))]
    q = np.vstack([o, o[:1]])
    for k in range(12):
        t = (k + 0.5) / 12 * per[-1]
        x, y = np.interp(t, per, q[:, 0]), np.interp(t, per, q[:, 1])
        p.append(upright(bolt(0.020, tail=0.008), c + x, y, 0.362))
        p.append(upright(bolt(0.020, tail=0.006).rz(180), c + x, y, 0.300))
    eye = tube(fillet([(-0.035, 0, 0.39), (-0.035, 0, 0.455), (0.035, 0, 0.455), (0.035, 0, 0.39)], 0.034, 18), 0.009, 8, STEEL)
    p.append(eye.move(c))
    # hinge shaft, lever and weight on one side
    s = lever
    hz, hx = 0.215, 0.245
    p.append(cyl(0.045, 0.06, 18, IRON, 0.004).rz(90 * s).move(hx, s * 0.185, hz))
    p.append(cyl(0.058, 0.014, 18, IRON, 0.003).rz(90 * s).move(hx, s * 0.245, hz))
    p.append(polar(bolt(0.010).move(0, 0.045, 0), 4, "x", 45).rz(90 * s).move(hx, s * 0.259, hz))
    p.append(cyl(0.019, 0.10, 14, BARE, 0.002).rz(90 * s).move(hx, s * 0.25, hz))
    ang = -24
    arm = join([box(0.50, 0.014, 0.040, 0.003, IRON, (0.21, 0, 0)), cyl(0.036, 0.03, 18, IRON, 0.003).rz(90).move(0, -0.015, 0),
                lathe([(0.33, 0), (0.33, 0.076), (0.336, 0.082), (0.404, 0.082), (0.41, 0.076), (0.41, 0)], 28, IRON),
                nut(0.02, 0.012).rz(90).move(0.37, 0.083, 0)])
    p.append(arm.ry(ang).move(hx, s * 0.325, hz))
    # drain plug and name plate
    p.append(upright(nut(0.036, 0.03, BRASS).rz(180), 0.36, 0, -0.245))
    p.append(box(0.12, 0.003, 0.06, 0, "M_Gauge_Face", (0.36, -s * 0.2535, 0.0)))
    p += [cyl(0.003, 0.004, 8, GALV).rz(-90 * s).move(0.36 + dx, -s * 0.2545, 0) for dx in (-0.052, 0.052)]
    return join(p), L


def check_valve():
    p, L = check_valve_part()
    hulls = [disc_hull(0.262, 0.002, 0.066), disc_hull(0.24, 0.072, L - 0.072), disc_hull(0.262, L - 0.066, L - 0.002),
             box_hull(0.43, 0.45, 0.15, (0.345, 0, 0.245)), box_hull(0.50, 0.16, 0.34, (0.42, 0.33, 0.14))]
    return Asset("SM_Valve_Check_DN350", p, "Valves", _ports(L), hulls)


def butterfly_part(side=1, wheel=0.36):
    """Double-flanged butterfly valve, 200 mm long, worm gearbox with side handwheel."""
    L = 0.20
    od, w, D, K, nb, d, C2, rf, *_ = C.FLANGE[350]
    half = [(G2, 0.169), (G2, rf / 2), (G2 + 0.004, rf / 2), (G2 + 0.004, D / 2 - 0.002), (G2 + 0.006, D / 2), (G2 + 0.030, D / 2),
            (G2 + 0.032, D / 2 - 0.003), (G2 + 0.032, 0.212), (G2 + 0.040, 0.203)]
    pr = half + [(L - x, r) for x, r in reversed(half)] + [half[0]]
    p = [lathe(pr, N, IRON), ring(0.170, K / 2 - d / 2 - 0.001, G2, N, RUB), ring(0.170, K / 2 - d / 2 - 0.001, G2, N, RUB, x=L - G2)]
    one = join([cyl(0.022, 0.004, 14, GALV, at=(G2 + 0.032, 0, 0)), nut(0.036, 0.0215, GALV).move(G2 + 0.036), cyl(0.012, G2 + 0.066, 10, GALV, 0.002)])
    st = polar(one.move(0, K / 2, 0), nb, "x", 180.0 / nb)
    p += [st, st.rz(180).move(L)]
    # disc, half open
    dsc = lathe([(-0.016, 0), (-0.016, 0.10), (-0.006, 0.166), (0.006, 0.166), (0.016, 0.10), (0.016, 0)], N, STN).rz(38).move(L / 2)
    p += [dsc, upright(cyl(0.021, 0.36, 14, STN), L / 2, 0, -0.18)]
    # neck, gearbox, wheel
    p.append(loft([oval(0.11, 0.13, 0.05, z=0.195), oval(0.085, 0.095, 0.04, z=0.235), oval(0.085, 0.095, 0.04, z=0.275)], IRON).move(L / 2))
    p.append(upright(cyl(0.072, 0.018, 24, IRON, 0.003), L / 2, 0, 0.275))
    p.append(polar(upright(bolt(0.012), 0.056, 0, 0.0), 4, "z", 45).move(L / 2, 0, 0.293))
    gb = loft([oval(0.17, 0.19, 0.045, z=0.293), oval(0.18, 0.20, 0.05, z=0.305), oval(0.18, 0.20, 0.05, z=0.365), oval(0.165, 0.185, 0.045, z=0.376)], IRON)
    p.append(gb.move(L / 2, 0.01 * side))
    p.append(upright(lathe([(0, 0), (0, 0.055), (0.008, 0.055), (0.012, 0.03), (0.012, 0)], 24, "M_Gauge_Face"), L / 2, 0, 0.376))
    wx = L / 2 + 0.062
    p.append(cyl(0.030, 0.12, 18, IRON, 0.004).rz(90 * side).move(wx, side * 0.085, 0.335))
    p.append(cyl(0.013, 0.10, 12, BARE).rz(90 * side).move(wx, side * 0.20, 0.335))
    p.append(handwheel(wheel, 4).rz(90 * side).move(wx, side * 0.305, 0.335))
    return join(p), L


def butterfly_valve():
    p, L = butterfly_part()
    hulls = [disc_hull(0.262, 0.002, L - 0.002), box_hull(0.20, 0.22, 0.17, (L / 2, 0, 0.215 + 0.055)), box_hull(0.38, 0.05, 0.38, (L / 2 + 0.06, 0.305, 0.145))]
    return Asset("SM_Valve_Butterfly_DN350", p, "Valves", _ports(L), hulls)


# ------------------------------------------------------------------------------ gauges
@lru_cache(maxsize=32)
def dial(D=0.10, needle=35.0, ticks=27):
    """Gauge head facing +X, centre at the origin of the back plane."""
    R = D / 2
    p = [lathe([(-0.004, 0), (-0.004, R * 0.80), (0, R * 0.96), (0.030, R * 0.98), (0.030, R * 1.06), (0.033, R * 1.09), (0.041, R * 1.06),
                (0.041, R * 0.94), (0.034, R * 0.92), (0.034, 0)], 32, STN),
         lathe([(0.0342, 0), (0.0342, R * 0.915), (0.0348, R * 0.915), (0.0348, 0)], 32, "M_Gauge_Face"),
         lathe([(0.0385, 0), (0.0385, R * 0.935), (0.0398, R * 0.935), (0.0398, 0)], 32, "M_Glass")]
    for k in range(ticks):
        a = math.radians(-225 + 270.0 * k / (ticks - 1))
        big = k % 2 == 0
        t = box(0.0006, 0.0018 if big else 0.001, 0.15 * R if big else 0.08 * R, 0, "M_Black_Plastic", (0.0351, 0, R * (0.80 if big else 0.835)))
        p.append(t.rx(math.degrees(a) + 90))
    n = prism([(-0.0022, -0.18 * R), (0.0022, -0.18 * R), (0.0006, 0.72 * R), (-0.0006, 0.72 * R)], 0.0007, "M_Black_Plastic")
    p.append(n.xf(np.array([[0, 0, 1.0], [1, 0, 0], [0, 1, 0]])).rx(needle).move(0.0357))
    p.append(cyl(0.0045, 0.0018, 12, "M_Black_Plastic", at=(0.0355, 0, 0)))
    return join(p)


def ball_valve(r=0.011, mat=BRASS, lever=RED, open_=True):
    """Small threaded ball valve along +Z from z=0 to z=0.07, lever towards +X."""
    L = 0.07
    b = lathe([(0, 0), (0, r * 1.5), (0.012, r * 1.5), (0.014, r * 1.35), (0.020, r * 1.9), (0.035, r * 2.15), (0.050, r * 1.9), (0.056, r * 1.35),
               (0.058, r * 1.5), (L, r * 1.5), (L, 0)], 12, mat)
    p = [upright(b), cyl(r * 0.8, 0.018, 10, mat).move(r * 2.0, 0, 0.035), nut(0.013, 0.007, GALV).move(r * 2.0 + 0.018, 0, 0.035)]
    h = sweep([(0, 0, 0), (0.006, 0, 0.02), (0.012, 0, 0.035), (0.012, 0, 0.115)], rect2(0.018, 0.003), lever) if open_ else None
    p.append(h.move(r * 2.0 + 0.014, 0, 0.035) if h is not None else None)
    return join(p)


@lru_cache(maxsize=8)
def gauge_part(D=0.10, needle=35.0):
    """Gauge with isolating valve and pigtail syphon; thread at the origin, dial facing +X."""
    p = [upright(nut(0.027, 0.014, BRASS)), ball_valve().move(0, 0, 0.012)]
    a = np.linspace(0, TAU, 21)
    loop = np.stack([-0.0 + 0 * a, 0.032 - 0.032 * np.cos(a), 0.135 + 0.032 * np.sin(a)], 1)
    loop[:, 0] = np.linspace(0, 0.012, len(a))
    path = np.vstack([[0, 0, 0.08], loop, [0.012, 0, 0.19]])
    p.append(tube(path, 0.0055, 8, BRASS))
    p.append(upright(nut(0.022, 0.02, BRASS), 0.012, 0, 0.188))
    p.append(upright(cyl(0.008, 0.03, 10, BRASS), 0.012, 0, 0.205))
    p.append(dial(D, needle).move(-0.006, 0, 0.222 + D / 2))
    return join(p)


def pressure_gauge():
    p = gauge_part(0.10)
    return Asset("SM_PressureGauge_100mm", p, "Valves", hulls=[box_hull(0.06, 0.12, 0.33)], sockets=[((0, 0, 0), (0, 0, -1))])


# ------------------------------------------------------------------------------ air valve, flow meter
def air_valve_part():
    """Double-orifice air release valve on a DN80 flange (joint plane at the origin, axis +Z)."""
    prof = [(0.02, 0), (0.02, 0.055), (0.05, 0.055), (0.065, 0.085), (0.075, 0.098), (0.23, 0.098), (0.235, 0.112), (0.250, 0.112), (0.252, 0.112),
            (0.268, 0.112), (0.272, 0.10), (0.30, 0.082), (0.318, 0.045), (0.322, 0.0)]
    p = [cast_flange(80, IRON).rz(180), lathe(prof, 32, IRON)]
    p.append(polar(join([bolt(0.010, tail=0.004).move(0.268, 0.104, 0), bolt(0.010).rz(180).move(0.235, 0.104, 0)]), 8, "x", 22.5))
    p.append(lathe([(0.31, 0), (0.31, 0.028), (0.342, 0.028), (0.344, 0.074), (0.354, 0.080), (0.372, 0.062), (0.380, 0.0)], 24, IRON))
    for k in range(6):
        p.append(box(0.16, 0.010, 0.022, 0.002, IRON, (0.15, 0, 0.105)).rx(60 * k))
    p.append(nut(0.02, 0.016, BRASS).rz(90).move(0.11, 0.098, 0))
    return upright(join(p))


def air_valve_spool():
    """0.5 m steel spool with DN80 branch, isolating gate and air release valve; sits at every crest."""
    L, h = 0.5, 0.30
    Hh = C.FLANGE[350][9]
    a, b = G2 + Hh, L - G2 - Hh
    p = [flange_end().rz(180), flange_end().move(L), steel_wall(b - a, step=0.2).move(a), saddle_branch(0.1778, 80, h).move(L / 2),
         bead(0.1778, 0.014, 0.0045, N, STEEL, a, 3), bead(0.1778, 0.014, 0.0045, N, STEEL, b, 5)]
    # wafer isolating valve between branch and air valve
    t = 0.05
    wafer = [ring(0.040, 0.100, t, 28, IRON, 0.004), cyl(0.02, 0.10, 14, IRON, 0.003).rz(90).move(t / 2, 0.095, 0),
             box(0.018, 0.17, 0.006, 0.0015, RED, (t / 2, 0.20, 0.022)), nut(0.018, 0.01, GALV).rz(90).move(t / 2, 0.195, 0)]
    p += [upright(join(wafer), L / 2, 0, h), air_valve_part().move(L / 2, 0, h + t)]
    p.append(gauge_part(0.10, -20).rz(-90).move(0.145, 0, 0.1775))
    hulls = [disc_hull(0.262, 0.002, 0.066), disc_hull(0.19, 0.072, L - 0.072), disc_hull(0.262, L - 0.066, L - 0.002), box_hull(0.24, 0.24, 0.50, (L / 2, 0, 0.20))]
    return Asset("SM_PipeSpool_AirValve", join(p), "Valves", _ports(L), hulls)


def flow_meter():
    """Electromagnetic flow meter, 550 mm, with local display."""
    L = 0.55
    Hh = C.FLANGE[350][9]
    a, b = G2 + Hh, L - G2 - Hh
    hs = loft([np.column_stack([np.full(8, x), circle2(r, 8, a0=math.pi / 8)]) for x, r in
               ((0.125, 0.19), (0.135, 0.245), (L - 0.135, 0.245), (L - 0.125, 0.19))], "M_Painted_Steel", 25)
    p = [flange_end().rz(180), flange_end().move(L), steel_wall(b - a, step=0.2).move(a), hs,
         bead(0.1778, 0.014, 0.0045, N, STEEL, a, 3), bead(0.1778, 0.014, 0.0045, N, STEEL, b, 5)]
    nz = 0.226
    p.append(upright(cyl(0.03, 0.10, 18, "M_Painted_Steel", 0.003), L / 2, 0, nz))
    p.append(upright(cyl(0.048, 0.016, 18, "M_Painted_Steel", 0.003), L / 2, 0, nz + 0.09))
    hd = lathe([(-0.085, 0), (-0.085, 0.066), (-0.078, 0.072), (-0.06, 0.074), (0.055, 0.074), (0.058, 0.080), (0.085, 0.080), (0.090, 0.074), (0.090, 0.058), (0.084, 0.056), (0.084, 0)], 32, "M_Painted_Steel")
    p += [hd.rz(-90).move(L / 2, 0, nz + 0.175), box(0.07, 0.002, 0.045, 0, "M_Glass", (L / 2, -0.0850, nz + 0.180))]
    p.append(cyl(0.013, 0.04, 12, "M_Brass_Fitting", 0.002).move(L / 2 + 0.07, 0.02, nz + 0.155))
    p.append(tube(hermite((L / 2 + 0.11, 0.02, nz + 0.155), (1, 0, 0), (L / 2 + 0.11, 0.19, -0.02), (0, 0, -1), 14), 0.006, 8, "M_Black_Plastic"))
    p.append(tube(hermite((L / 2 + 0.11, 0.19, -0.02), (0, 0, -1), (L / 2 - 0.02, 0.215, -0.16), (-1, -0.3, -0.6), 8), 0.006, 8, "M_Black_Plastic"))
    hulls = [disc_hull(0.262, 0.002, 0.066), disc_hull(0.245, 0.072, L - 0.072), disc_hull(0.262, L - 0.066, L - 0.002), box_hull(0.18, 0.2, 0.25, (L / 2, 0, 0.25))]
    return Asset("SM_FlowMeter_DN350", join(p), "Valves", _ports(L), hulls)


# ------------------------------------------------------------------------------ station manifold
def manifold():
    """Skid-mounted discharge manifold for two pumps. Header along X (outlet flange at x = 0, blind
    flange at x = 7), two branches facing -Y at x = 0.5 and 6.5, each with its own gate valve.
    Header centre is LINE_H_FLOOR above the ground."""
    from .supports import _cradle_stand, saddle, strap
    DARK = "M_Painted_Steel_Dark"
    H, L = C.LINE_H_FLOOR, 7.0
    Hh = C.FLANGE[350][9]
    a, b = G2 + Hh, L - G2 - Hh
    p = [flange_end().rz(180), flange_end().move(L), steel_wall(b - a, step=0.5).move(a), blind().part.move(L),
         bead(0.1778, 0.014, 0.0045, N, STEEL, a, 3), bead(0.1778, 0.014, 0.0045, N, STEEL, b, 5), bead(0.1778, 0.014, 0.0045, N, STEEL, 3.02, 6)]
    gv, gl = gate_valve_part()
    hb = 0.5
    for x in (0.5, 6.5):
        p.append(saddle_branch(0.1778, 350, hb).rx(90).move(x))               # branch to -Y
        p.append(gv.rz(90).move(x, -hb - gl, 0))                               # flow +Y into the header
    # frame: two runners, cross beams, saddles under the header and feet under the valves
    for y in (-0.80, 0.28):
        p.append(section(sec_h(0.20, 0.20, 0.009, 0.015), L - 0.3, DARK).move(0.15, y, -H + 0.10))
        for x in (0.15, L - 0.15):                                             # end plates and tow eyes
            p.append(box(0.012, 0.20, 0.20, 0.002, DARK, (x, y, -H + 0.10)))
            s = -1 if x < 1 else 1
            p.append(plate(round_poly([(0, -0.06), (0.11, -0.06), (0.11, 0.06), (0, 0.06)], [0, 0.055, 0.055, 0], 6), 0.02, "xz", DARK,
                           holes=[circle2(0.022, 12, 0.055, 0)]).xf(np.diag([s, 1, 1]) if s > 0 else rot_z(180)).move(x, y, -H + 0.10))
    for x in (0.30, 2.1, 4.9, L - 0.30):
        p.append(section(sec_h(0.14, 0.14, 0.007, 0.012), 1.08, DARK).rz(90).move(x, -0.80, -H + 0.10))
    for x in (1.35, 3.5, 5.65):                                                # header saddles
        p.append(section(sec_h(0.14, 0.14, 0.007, 0.012), 1.08, DARK).rz(90).move(x, -0.80, -H + 0.10))
        for y in (-0.20, 0.20):
            p.append(boxz(0.09, 0.09, 0.54, 0.006, DARK, (x, y, -H + 0.17)))
            p.append(boxz(0.16, 0.14, 0.012, 0.002, DARK, (x, y, -H + 0.17)))
        p.append(box(0.20, 0.56, 0.014, 0.002, DARK, (x, 0, -0.276)))
        p += [saddle(0.20).move(x), _cradle_stand(0.269, 0.18, DARK).move(x), strap(0.05, -0.135).move(x)]
        for s in (-1, 1):
            p.append(box(0.06, 0.095, 0.010, 0.0015, GALV, (x, s * 0.224, -0.1402)))
            p.append(box(0.010, 0.080, 0.124, 0.0, DARK, (x, s * 0.222, -0.207)))
    for x in (0.5, 6.5):                                                       # valve feet
        y = -hb - gl / 2
        p.append(boxz(0.10, 0.10, H - 0.20 - 0.262, 0.006, DARK, (x, y + 0.02, -H + 0.20)))
        p.append(box(0.20, 0.26, 0.014, 0.002, DARK, (x, y, -0.2575)))
        p.append(boxz(0.20, 0.20, 0.012, 0.002, DARK, (x, y + 0.02, -H + 0.20)))
    # gauge board facing -Y with two pressure gauges and a transmitter, tubed to the header
    bx, by = 3.5, -0.46
    p.append(plate(rect2(0.86, 0.44, 0.03, 3), 0.006, "xz", STN, 0.001, at=(bx, by, 0.66)))
    for s in (-1, 1):
        p.append(bar((bx + s * 0.33, by + 0.028, -H + 0.20), (bx + s * 0.33, by + 0.028, 0.86), 0.05, 0.05, 0.004, DARK))
        p.append(box(0.14, 0.14, 0.012, 0.002, DARK, (bx + s * 0.33, by + 0.028, -H + 0.206)))
        for z in (0.50, 0.82):
            p.append(cyl(0.006, 0.006, 10, GALV, 0.001).rz(-90).move(bx + s * 0.33, by - 0.003, z))
    p.append(section(sec_h(0.10, 0.14, 0.006, 0.01), 2.8 - 0.007, DARK).move(2.1035, by + 0.028, -H + 0.15))
    for dx, nd, D in ((-0.23, 48, 0.16), (0.03, -30, 0.16)):
        p.append(dial(D, nd).rz(-90).move(bx + dx, by - 0.004, 0.70))
        p.append(ring(D / 2 - 0.004, D / 2 + 0.016, 0.005, 32, STN).rz(-90).move(bx + dx, by - 0.002, 0.70))
        p.append(polar(cyl(0.0035, 0.004, 8, GALV).move(0.004, D / 2 + 0.010, 0), 3, "x", 30).rz(-90).move(bx + dx, by - 0.002, 0.70))
        p.append(upright(nut(0.022, 0.018, BRASS), bx + dx, by + 0.020, 0.598))
        p.append(tube(fillet([(bx + dx, by + 0.020, 0.60), (bx + dx, by + 0.020, 0.44), (bx + dx * 0.5, by + 0.05, 0.36), (bx + dx * 0.5, -0.03, 0.30), (bx + dx * 0.5, 0, 0.255)],
                             0.05, 15), 0.005, 8, STN))
        p.append(upright(nut(0.027, 0.014, BRASS), bx + dx * 0.5, 0, 0.1775))
        p.append(ball_valve().move(bx + dx * 0.5, 0, 0.188))
    tr = join([cyl(0.045, 0.085, 24, "M_Painted_Steel", 0.005).rz(-90).move(0, -0.01, 0), cyl(0.040, 0.004, 24, "M_Glass").rz(-90).move(0, -0.0945, 0),
               upright(cyl(0.020, 0.07, 14, STN, 0.002), 0, -0.05, -0.105), cyl(0.012, 0.03, 12, BRASS, 0.002).move(0.042, -0.05, 0)])
    p.append(tr.move(bx + 0.28, by - 0.003, 0.71))
    p.append(tube(hermite((bx + 0.352, by - 0.053, 0.71), (1, 0, 0), (bx + 0.36, by + 0.028, 0.45), (0, 0, -1), 12), 0.006, 8, "M_Black_Plastic"))
    p.append(tube([(bx + 0.36, by + 0.028, 0.45), (bx + 0.36, by + 0.028, -H + 0.22)], 0.006, 8, "M_Black_Plastic"))
    p.append(tube(fillet([(bx + 0.28, by - 0.053, 0.61), (bx + 0.28, by - 0.053, 0.53), (bx + 0.28, by + 0.06, 0.40), (bx + 0.20, 0, 0.27), (bx + 0.20, 0, 0.18)], 0.04, 15), 0.005, 8, STN))
    # air release valve at the top, drain at the low end
    av = 4.75
    p += [saddle_branch(0.1778, 80, 0.30).move(av), air_valve_part().move(av, 0, 0.30)]
    dx = 2.55
    p.append(saddle_branch(0.1778, 80, 0.28).rx(180).move(dx))
    dv = join([cast_flange(80).rz(180), lathe([(0.02, 0), (0.02, 0.05), (0.05, 0.05), (0.07, 0.066), (0.11, 0.066), (0.13, 0.05), (0.16, 0.05), (0.16, 0.0)], 24, IRON),
               cyl(0.03, 0.10, 16, IRON, 0.003).rz(-90).move(0.09, -0.05, 0), handwheel(0.16, 4).rz(-90).move(0.09, -0.19, 0),
               cyl(0.009, 0.05, 10, BARE).rz(-90).move(0.09, -0.145, 0), lathe([(0.155, 0), (0.155, 0.056), (0.175, 0.056), (0.18, 0.046), (0.22, 0.046), (0.22, 0)], 24, BRASS)])
    p.append(dv.ry(90).move(dx, 0, -0.28))
    p.append(tube(fillet([(dx, 0, -0.49), (dx, 0, -0.735), (dx, 0.52, -0.735), (dx + 0.06, 0.80, -H + 0.048), (dx + 0.6, 1.5, -H + 0.048)], 0.16, 12), 0.046, 14, RUB))
    p.append(band(0.046, 0.016, 0.002, 20).ry(90).move(dx, 0, -0.515))
    ports = [((0, 0, 0), (-1, 0, 0)), ((0.5, -hb - gl, 0), (0, -1, 0)), ((6.5, -hb - gl, 0), (0, -1, 0))]
    hulls = [disc_hull(0.262, 0.002, L + 0.03), box_hull(L - 0.3, 0.2, 0.2, (L / 2, -0.80, -H)), box_hull(L - 0.3, 0.2, 0.2, (L / 2, 0.28, -H)),
             box_hull(0.9, 0.10, 0.45, (3.5, -0.46, 0.44)), box_hull(0.24, 0.24, 0.42, (4.75, 0, 0.28))]
    for x in (0.5, 6.5):
        hulls += [box_hull(0.52, 0.76, 0.52, (x, -0.675, -0.26)), box_hull(0.5, 0.5, 0.6, (x, -hb - gl / 2, 0.27))]
    for x in (1.35, 3.5, 5.65):
        hulls.append(box_hull(0.1, 0.5, 0.52, (x, 0, -H + 0.205)))
    return Asset("SM_ValveManifold_2x350", join(p), "PumpStation", ports, hulls)

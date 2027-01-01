"""Drainage kit: channel liners, corrugated chute, culvert, discharge outfall, rock and water."""
import math

import numpy as np

from . import config as C
from .asset import Asset, box_hull, disc_hull, hull, rock_hull
from .core import *  # noqa: F401,F403
from .pipes import G2, N, flange_end, steel_wall, bead
from .valves import upright

CON, GALV, STEEL, RUB, SAFE, BARE = ("M_Concrete_Pad", "M_Galvanized_Steel", "M_Rusted_Steel", "M_Rubber_Hose", "M_Safety_Paint", "M_Bare_Steel")
TAN = math.tan(math.radians(C.DRAIN_DEG))
D_LOW = C.DRAIN_DLOW      # trench depth at every low point, so one chute fits all benches


# ------------------------------------------------------------------------------ channel liner
def _liner(d=0.70, t=0.08, lip=0.155):
    b = C.DRAIN_B / 2
    yi = b + d / TAN
    h = t / math.sin(math.radians(C.DRAIN_DEG))
    yo = lambda z: b + (z + d) / TAN + h                                     # noqa: E731
    R_ = [(yi, 0.0), (yi + lip, 0.0), (yi + lip, -t), (yo(-t), -t), (yo(-d - t), -d - t)]
    L_ = [(-y, z) for y, z in R_[::-1]]
    return np.array([(b, -d)] + R_ + L_ + [(-b, -d)]), yi + lip


def channel(L):
    """Precast trapezoidal liner, 60 degree sides, lip level with the ground (z = 0)."""
    sec, w = _liner()
    j = 0.005
    p = prism(sec, L - 2 * j, CON, 0.010, smooth=25).xf(np.array([[0, 0, 1.0], [1, 0, 0], [0, 1, 0]]), (-L / 2 + j, 0, 0)).outward()
    q = [p]
    for x in (-L / 2 + 0.6, L / 2 - 0.6):                                      # lifting loops in the lips
        for s in (-1, 1):
            lp = fillet([(x - 0.05, s * (w - 0.07), -0.02), (x - 0.05, s * (w - 0.07), 0.045), (x + 0.05, s * (w - 0.07), 0.045), (x + 0.05, s * (w - 0.07), -0.02)], 0.03, 30)
            q.append(tube(lp, 0.006, 6, BARE))
    b, d, yi = C.DRAIN_B / 2, 0.70, C.DRAIN_B / 2 + 0.70 / TAN
    hulls = [box_hull(L - 0.01, 2 * b + 0.08, 0.078, (0, 0, -d - 0.08))]
    for s in (-1, 1):
        o = 0.0924
        pts = [(x, s * y, z) for x in (-L / 2 + j, L / 2 - j) for y, z in ((b + 0.045, -d + 0.002), (b + 0.045 + o, -d + 0.002), (yi, -0.002), (yi + o, -0.002))]
        hulls.append(hull(pts))
    nm = (f"{L:g}m").replace(".", "p")
    return Asset(f"SM_DrainChannel_Straight_{nm}", join(q), "Drainage", hulls=hulls,
                 sockets=[((-L / 2, 0, 0), (-1, 0, 0)), ((L / 2, 0, 0), (1, 0, 0))])


def channel_outlet():
    """Flared end piece with cut-off wall and sill: channel to sump or to open ground. Flow +X."""
    L = 1.5
    sec, w = _liner()
    secs = []
    for x, f in ((-L / 2 + 0.005, 0), (-L / 2 + 0.5, 0.0), (L / 2 - 0.2, 1.0)):
        s = sec.copy()
        s[:, 0] += np.sign(s[:, 0]) * 0.34 * f * (0.45 + 0.55 * np.clip((s[:, 1] + 0.78) / 0.78, 0, 1))
        secs.append(np.column_stack([np.full(len(s), x), s]))
    p = [loft(secs, CON, 25)]
    wall = [(-1.42, -1.15), (1.42, -1.15), (1.42, 0.0), (1.06, 0.0), (0.53, -0.66), (-0.53, -0.66), (-1.06, 0.0), (-1.42, 0.0)]
    p.append(prism(wall, 0.20, CON, 0.012).xf(np.array([[0, 0, 1.0], [1, 0, 0], [0, 1, 0]]), (L / 2 - 0.2, 0, 0)).outward())
    for y in (-0.22, 0.22):
        p.append(boxz(0.16, 0.18, 0.20, 0.015, CON, (L / 2 - 0.55, y, -0.705)))
    hulls = [box_hull(L - 0.21, 1.1, 0.078, (-0.1, 0, -0.78)), box_hull(0.2, 2.8, 0.45, (L / 2 - 0.1, 0, -1.13))]
    hulls += [box_hull(0.2, 0.36, 0.64, (L / 2 - 0.1, s * 1.24, -0.66)) for s in (-1, 1)]
    return Asset("SM_DrainChannel_Outlet", join(p), "Drainage", hulls=hulls, sockets=[((-L / 2, 0, 0), (-1, 0, 0))])


# ------------------------------------------------------------------------------ bench chute
def chute():
    """Half-round corrugated flume (900 mm, 125 x 26 mm corrugation) down one 10 m bench face.
    Design space: toe of the face at the origin, face rising towards +X, berm levels z = 0 and 10.
    Inlet in a concrete cut-off wall; outlet bends into the trench below."""
    H = C.BENCH_H
    k = 1.0 / math.tan(math.radians(C.FACE_DEG))
    off = 0.42 / math.sin(math.radians(C.FACE_DEG))
    zi = H - D_LOW - 0.05
    pts = [(H * k + 1.55, 0, zi + 0.04), (zi * k + off, 0, zi), (off - 0.02 * k, 0, -0.04), (-1.10, 0, -0.50)]
    path = fillet(pts, [0, 1.0, 1.0, 0], 5)
    s = arclen(path)
    r, pitch, amp, th = 0.45, 0.125, 0.013, 0.006
    m = int(s[-1] / (pitch / 4))
    S = np.linspace(0, s[-1], m + 1)
    P = np.stack([np.interp(S, s, path[:, i]) for i in range(3)], 1)
    T = np.gradient(P, axis=0)
    T /= np.linalg.norm(T, axis=1, keepdims=True)
    U = np.cross(T, (0, 1.0, 0))
    U[U[:, 2] < 0] *= -1
    a = np.radians(np.linspace(-180, 0, 15))
    wave = amp * np.sin(TAU * S / pitch)
    sec = [(-1, 0.10)] + [(math.cos(t), math.sin(t)) for t in a] + [(1, 0.10)]
    outp = []
    nu = len(sec)
    for sg in (0, 1):                                                          # inner and outer skin
        rr = r + wave + sg * th
        cols = []
        for i, (cx, cz) in enumerate(sec):
            y = rr * cx
            z = np.full(m + 1, 0.10) if i in (0, nu - 1) else rr * cz
            cols.append(P + y[:, None] * np.array([0, 1.0, 0]) + (z + r)[:, None] * U)
        outp.append(np.stack(cols))
    ins, out = outp
    Ls = np.concatenate([[0], np.cumsum(np.hypot(np.diff(S), np.diff(wave)))])
    wy = np.concatenate([[0, 0.10], 0.10 + r * np.cumsum(np.diff(a)), [0.20 + r * math.pi]])
    Ug, Vg = np.broadcast_to(Ls[None], (nu, m + 1)), np.broadcast_to(wy[:, None], (nu, m + 1))
    mat = GALV
    g_in = grid(ins, Ug, Vg, mat, 60)
    g_out = grid(out, Ug, Vg, mat, 60).flip()
    rims = []
    for i, fl in ((0, True), (nu - 1, False)):
        q = np.stack([ins[i], out[i]])
        e = grid(q, np.broadcast_to(Ls[None], (2, m + 1)), np.array([[0.0], [th]]) * np.ones((2, m + 1)), mat, 60)
        rims.append(e.flip() if fl else e)
    for j, fl in ((0, False), (m, True)):
        q = np.stack([ins[:, j], out[:, j]])
        e = grid(q, np.broadcast_to(wy[None], (2, nu)), np.array([[0.0], [th]]) * np.ones((2, nu)), mat, 60)
        rims.append(e.flip() if fl else e)
    p = [weld(join([g_in, g_out] + rims), 1e-6).outward()]
    # rolled edge bars
    for i, sg in ((0, -1), (nu - 1, 1)):
        edge = P[::4] + sg * (r + 0.008) * np.array([0, 1.0, 0]) + (0.10 + r) * U[::4]
        p.append(tube(edge, 0.014, 6, mat))
    # anchor frames with pins every ~2.1 m on the slope
    fs = [x for x in np.arange(2.6, s[-1] - 1.6, 2.08)]
    for x in fs:
        q = np.array([np.interp(x, S, P[:, i]) for i in range(3)])
        t = np.array([np.interp(x, S, T[:, i]) for i in range(3)])
        u = np.array([np.interp(x, S, U[:, i]) for i in range(3)])
        M = np.array([t, [0, 1.0, 0], u]).T
        if np.linalg.det(M) < 0:
            M[:, 1] *= -1
        rb = r + amp + th + 0.001
        arc = [(0, rb * math.cos(w), rb * math.sin(w) + r) for w in np.radians(np.linspace(-180, 0, 13))]
        bandp = sweep([(0, -rb, r + 0.12)] + arc + [(0, rb, r + 0.12)], rect2(0.006, 0.06)[:, ::1], mat, 40)
        fr = [bandp, section(sec_l(0.06, 0.06, 0.006), 1.36, mat).rz(90).move(-0.03, -0.68, r + 0.12)]
        for sg in (-1, 1):
            fr.append(box(0.16, 0.16, 0.010, 0.002, mat, (0, sg * 0.60, r - 0.015)))
            fr.append(box(0.05, 0.008, 0.13, 0.0, mat, (0, sg * 0.60, r + 0.05)))
            fr.append(rod((0.04, sg * 0.64, r + 0.06), (0.04, sg * 0.64, r - 0.35), 0.012, 8, BARE, 0.002))
            fr.append(upright(nut(0.036, 0.02, mat), 0.04, sg * 0.64, r - 0.010))
        p.append(join(fr).xf(M, q))
    # inlet cut-off wall
    x0 = H * k + 1.55
    ww = [(-1.35, zi - 0.45), (1.35, zi - 0.45), (1.35, H + 0.10), (0.56, H + 0.10)] + \
         [(0.56, zi + 0.04 + r)] + [((r + 0.03) * math.cos(t), zi + 0.04 + r + (r + 0.03) * math.sin(t)) for t in a[::-1]][0:] + \
         [(-0.56, zi + 0.04 + r), (-0.56, H + 0.10), (-1.35, H + 0.10)]
    p.append(prism(ww, 0.22, CON, 0.012).xf(np.array([[0, 0, 1.0], [1, 0, 0], [0, 1, 0]]), (x0 - 0.16, 0, 0)).outward())
    hulls = []
    for i in range(len(pts) - 1):                                              # three slabs: bed and two sides
        A, B = np.array(pts[i]), np.array(pts[i + 1])
        d = unit(B - A)
        u = np.cross(d, (0, 1.0, 0))
        u = u if u[2] > 0 else -u
        A, B = A + d * 0.03, B - d * 0.03
        hulls.append(hull([q + (0, y, 0) + u * z for q in (A, B) for y in (-0.44, 0.44) for z in (-0.02, 0.10)]))
        for sg in (-1, 1):
            hulls.append(hull([q + (0, sg * y, 0) + u * z for q in (A, B) for y in (0.44, 0.50) for z in (0.12, 0.55)]))
    return Asset("SM_DrainChute_CMP_Bench10m", join(p), "Drainage", hulls=hulls, sockets=[((x0 + 0.06, 0, zi), (1, 0, 0)), (pts[-1], (-1, 0, -0.3))])


# ------------------------------------------------------------------------------ culvert
def culvert(L=12.0):
    """Corrugated culvert DN450 with concrete headwalls. Invert at z = 0, flow along X."""
    r, pitch, amp, th, n = 0.225, 0.10, 0.008, 0.005, 24
    X = np.linspace(-L / 2 - 0.10, L / 2 + 0.10, int(L / (pitch / 4)) + 1)
    wave = amp * np.sin(TAU * X / pitch)
    sl = np.concatenate([[0], np.cumsum(np.hypot(np.diff(X), np.diff(wave)))])
    a = TAU * np.arange(n) / n
    t = np.arange(n + 1) / n
    skins = []
    for sg in (1, 0):
        rr = r + wave + sg * th
        Q = np.stack([np.broadcast_to(X[None], (n, len(X))), np.cos(a)[:, None] * rr[None], np.sin(a)[:, None] * rr[None]], -1)
        g = grid(Q, np.broadcast_to(sl[None], (n + 1, len(X))), np.broadcast_to((t * TAU * r)[:, None], (n + 1, len(X))), GALV, 60, close_i=True)
        skins.append((Q, g if sg else g.flip()))
    ends = []
    for j, fl in ((0, False), (-1, True)):
        Q = np.stack([skins[1][0][:, j], skins[0][0][:, j]], 1)
        u = np.stack([k * np.cos(TAU * t) for k in (r, r + th)], 1)
        v = np.stack([k * np.sin(TAU * t) for k in (r, r + th)], 1)
        e = grid(Q, u, v, GALV, 60, close_i=True)
        ends.append(e if not fl else e.flip())
    p = [weld(join([skins[0][1], skins[1][1]] + ends)).outward().move(0, 0, r)]
    for s in (-1, 1):
        w = np.array([(-1.45, -0.40), (1.45, -0.40), (1.45, 1.00), (0.95, 1.22), (-0.95, 1.22), (-1.45, 1.00)])
        h = prism(w, 0.22, CON, 0.015, holes=[circle2(r + amp + th + 0.004, 24, 0, r)])
        p.append(h.xf(np.array([[0, 0, 1.0], [1, 0, 0], [0, 1, 0]]), (s * L / 2 - 0.11, 0, 0)).outward())
    hulls = []
    for s in (-1, 1):
        hulls += [box_hull(0.22, 2.9, 0.38, (s * L / 2, 0, -0.40)), box_hull(0.22, 1.9, 0.72, (s * L / 2, 0, 0.49)),
                  box_hull(0.22, 1.18, 0.46, (s * L / 2, 0.85, 0.005)), box_hull(0.22, 1.18, 0.46, (s * L / 2, -0.85, 0.005))]
    return Asset("SM_Culvert_CMP450_12m", join(p), "Drainage", hulls=hulls, sockets=[((-L / 2, 0, 0), (-1, 0, 0)), ((L / 2, 0, 0), (1, 0, 0))])


# ------------------------------------------------------------------------------ outfall
OUT_DEPTH, OUT_SLOPE = C.OUT_DEPTH, C.OUT_SLOPE


def outfall():
    """Discharge outfall: headwall, wing walls, sloping apron with baffle blocks, end sill, flap
    valve and handrail. Inlet flange at x = 0, pipe axis z = 0, ground at z = -LINE_H_BERM, the
    receiving channel bed is OUT_DEPTH below ground."""
    gz = -C.LINE_H_BERM
    bed = gz - OUT_DEPTH
    Hh = C.FLANGE[350][9]
    xw, tw = 0.85, 0.30
    p = [flange_end().rz(180), steel_wall(xw + tw + 0.10 - G2 - Hh).move(G2 + Hh), bead(0.1778, 0.014, 0.0045, N, STEEL, G2 + Hh, 3)]
    # headwall (pipe passes through a hole)
    W = 1.50
    hw = [(-W, gz - 1.05), (W, gz - 1.05), (W, 0.42), (W - 0.12, 0.58), (-W + 0.12, 0.58), (-W, 0.42)]
    p.append(prism(hw, tw, CON, 0.02, holes=[circle2(0.1785, 32)]).xf(np.array([[0, 0, 1.0], [1, 0, 0], [0, 1, 0]]), (xw, 0, 0)).outward())
    p.append(ring(0.180, 0.250, 0.016, 32, STEEL, 0.002, x=xw - 0.016))
    p.append(polar(bolt(0.016).rz(180).move(xw - 0.016, 0.222, 0), 8, "x", 22.5))
    # apron: slab down the bank, then the stilling floor
    x1 = xw + tw
    zt = gz - 0.30
    run = (zt - bed) * OUT_SLOPE
    x2, x3 = x1 + run, x1 + run + 1.9
    t = 0.20
    prof = [(x1, zt), (x1, zt - 0.35), (x2 - 0.05, bed - t), (x3, bed - t - 0.0), (x3, bed - 0.55), (x3 + 0.25, bed - 0.55), (x3 + 0.25, bed + 0.16),
            (x3 + 0.10, bed + 0.20), (x3, bed), (x2, bed)]
    wid = lambda x: 1.18 + 0.42 * max(0.0, min(1.0, (x - x1) / (x3 - x1)))     # noqa: E731
    half = [np.array([(x, s * wid(x), z) for x, z in prof]) for s in (-1, 1)]
    p.append(loft(half, CON, 25))
    # wing walls standing on the slab edges, tapering with the bank
    for s in (-1, 1):
        y0 = lambda x: s * (wid(x) + 0.0)                                       # noqa: E731
        top = [(x1, gz + 0.12), (x1 + 0.25, gz + 0.12), (x2 + 0.35, bed + 0.55), (x3 + 0.25, bed + 0.45)]
        bot = [(x3 + 0.25, bed - 0.55), (x3, bed - 0.55), (x3, bed - t), (x2 - 0.05, bed - t), (x1, zt - 0.35)]
        out = top + bot
        q = [np.array([(x, y0(x) + s * d, z) for x, z in out]) for d in (0.0, 0.20)]
        p.append(loft(q, CON, 25))
    # staggered baffle blocks
    for i, (x, ys) in enumerate(((x2 + 0.45, (-0.85, 0, 0.85)), (x2 + 1.10, (-0.45, 0.45)))):
        for y in ys:
            b = [(-0.14, 0), (0.20, 0), (0.06, 0.34), (-0.14, 0.34)]
            p.append(plate([(a + x, bed - 0.004 + z) for a, z in b], 0.34, "xz", CON, 0.012, at=(0, y, 0)))
    # flap valve, slightly open
    fx = x1 + 0.10
    p.append(ring(0.170, 0.235, 0.030, N, "M_Cast_Iron", 0.003, x=fx - 0.030))
    disc = join([lathe([(0, 0), (0, 0.222), (0.018, 0.225), (0.026, 0.21), (0.034, 0.12), (0.046, 0.0)], N, "M_Cast_Iron"),
                 ring(0.168, 0.205, 0.006, N, RUB, x=-0.006)] +
                [box(0.024, 0.030, 0.33, 0.004, "M_Cast_Iron", (0.040, y, 0.10)) for y in (-0.075, 0.075)] +
                [cyl(0.020, 0.05, 14, "M_Cast_Iron", 0.002).rz(90).move(0.040, y - 0.025, 0.265) for y in (-0.075, 0.075)])
    piv = np.array([fx + 0.040, 0, 0.265])
    p.append(disc.move(-0.040, 0, -0.265).ry(-22).move(*piv))
    p.append(cyl(0.011, 0.24, 12, BARE).rz(90).move(piv[0], -0.12, piv[2]))
    for y in (-0.112, 0.112):
        p.append(plate([(fx - 0.03, 0.16), (fx, 0.16), (piv[0] + 0.022, 0.25), (piv[0] + 0.022, 0.285), (fx - 0.03, 0.285)], 0.014, "xz", "M_Cast_Iron", at=(0, y, 0)))
    # handrail on the headwall
    for y in (-1.25, 0, 1.25):
        p.append(cyl(0.024, 1.05, 14, SAFE, axis="z", at=(xw + tw / 2, y, 0.588)))
        p.append(boxz(0.12, 0.12, 0.010, 0.0015, GALV, (xw + tw / 2, y, 0.58)))
        for a, b in ((-0.042, -0.042), (0.042, 0.042), (-0.042, 0.042), (0.042, -0.042)):
            p.append(upright(bolt(0.010, tail=0.006), xw + tw / 2 + a, y + b, 0.59))
    for z in (0.588 + 0.52, 0.588 + 1.05):
        p.append(tube([(xw + tw / 2, -1.25, z), (xw + tw / 2, 0, z), (xw + tw / 2, 1.25, z)], 0.0235, 14, SAFE))
    hulls = [disc_hull(0.262, 0.002, 0.07), disc_hull(0.19, 0.075, xw - 0.005), box_hull(tw, 2 * W, 0.58 - gz + 1.05, (xw + tw / 2, 0, gz - 1.05)),
             hull([(x, y, z) for y in (-1.15, 1.15) for x, z in ((x1 + 0.005, zt), (x1 + 0.005, zt - 0.35), (x2, bed - t), (x2, bed))]),
             hull([(x, y, z) for y in (-1.3, 1.3) for x, z in ((x2 + 0.005, bed), (x2 + 0.005, bed - t), (x3 + 0.25, bed - t), (x3 + 0.25, bed))])]
    for s in (-1, 1):
        hulls.append(hull([(x, s * (wid(x) + d), z) for d in (0.01, 0.2) for x, z in ((x1 + 0.01, zt), (x1 + 0.01, gz + 0.12), (x1 + 0.25, gz + 0.12), (x2 + 0.35, bed + 0.55), (x3 + 0.25, bed + 0.45), (x3 + 0.25, bed))]))
    return Asset("SM_DischargeOutfall_Headwall", join(p), "Drainage", [((0, 0, 0), (-1, 0, 0))], hulls)


# ------------------------------------------------------------------------------ rock
def _ico(sub):
    g = (1 + 5 ** 0.5) / 2
    V = np.array([(-1, g, 0), (1, g, 0), (-1, -g, 0), (1, -g, 0), (0, -1, g), (0, 1, g), (0, -1, -g), (0, 1, -g), (g, 0, -1), (g, 0, 1), (-g, 0, -1), (-g, 0, 1)], float)
    F = np.array([(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8),
                  (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)])
    for _ in range(sub):
        e = np.sort(np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1)
        u, inv = np.unique(e, axis=0, return_inverse=True)
        inv = np.asarray(inv).reshape(-1)
        mid = V[u].mean(1)
        n, k = len(V), len(F)
        V = np.vstack([V, mid])
        a, b, c = n + inv[:k], n + inv[k:2 * k], n + inv[2 * k:]
        F = np.vstack([np.stack([F[:, 0], a, c], 1), np.stack([F[:, 1], b, a], 1), np.stack([F[:, 2], c, b], 1), np.stack([a, b, c], 1)])
    return V / np.linalg.norm(V, axis=1, keepdims=True), F


def rock(seed, size=(1, 1, 1), sub=2, mat="M_Riprap_Rock", planes=13, rough=0.016):
    """Broken rock: random fracture planes on an ellipsoid, slightly roughened."""
    rng = np.random.default_rng(seed)
    V, F = _ico(sub)
    n = rng.normal(size=(planes, 3))
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    h = rng.uniform(0.55, 0.86, planes)
    dot = V @ n.T
    rad = np.where(dot > 0.05, h / np.maximum(dot, 0.05), 1.15).min(1)
    V = V * np.minimum(rad, 1.12)[:, None]
    V += V * (fbm(V * 2.6 + seed * 7.1, 3, seed) * rough * 2)[:, None]
    V = V * np.asarray(size) / 2
    p = Part(V, np.column_stack([F, np.full(len(F), -1)]), np.zeros((len(F), 4, 2)), mat_id(mat), 0, 26)
    return cube_uv(p.outward())


def rock_asset(i, size, mat, sub=3, name=None):
    p = rock(100 + i * 13, size, sub, mat, 20)
    return Asset(name or f"SM_Rock_{'ABCDEFG'[i]}", p, "Rocks", hulls=[rock_hull(p.V)])


def patch(name, seed, L, W, n, smin, smax, mat, bias=1.6, sub=2, second=None, heap=0.0):
    """Loose rocks scattered over L x W, half sunk, as one mesh. Larger pieces rarer."""
    rng = np.random.default_rng(seed)
    shape = [(1, rng.uniform(0.65, 0.95), rng.uniform(0.5, 0.8)) for _ in range(7)]
    kinds = [[rock(seed * 31 + k, q, n_, mat) for k, q in enumerate(shape)] for n_ in (sub - 1, sub)]      # small / large pieces
    parts, placed = [], []
    tries = 0
    while len(parts) < n and tries < n * 60:
        tries += 1
        s = smin + (smax - smin) * rng.random() ** bias
        x, y = rng.uniform(-L / 2 + s / 2, L / 2 - s / 2), rng.uniform(-W / 2 + s / 2, W / 2 - s / 2)
        if any((x - a) ** 2 + (y - b) ** 2 < (0.40 * (s + q)) ** 2 for a, b, q in placed):
            continue
        placed.append((x, y, s))
        k = kinds[int(s > 0.24)][rng.integers(len(shape))].scale(s)
        if second and rng.random() < 0.3:
            k = k.paint(second)
        k = k.rx(rng.uniform(-35, 35)).ry(rng.uniform(-35, 35)).rz(rng.uniform(0, 360))
        z = heap * max(0.0, 1 - abs(y) / (W / 2)) * (0.6 + 0.4 * math.cos(3 * x))
        parts.append(k.move(x, y, 0.22 * s + z))
    p = join(parts)
    h = [hull([(x, y, z) for x in (-L * 0.45, L * 0.45) for y, z in ((-W * 0.42, 0), (W * 0.42, 0), (-W * 0.3, smax * 0.45 + heap), (W * 0.3, smax * 0.45 + heap))])]
    return Asset(name, p, "Rocks", hulls=h)


def rocks():
    return [rock_asset(0, (1.10, 0.85, 0.75), "M_Riprap_Rock"), rock_asset(1, (0.80, 0.70, 0.50), "M_Riprap_Rock"),
            rock_asset(2, (1.50, 1.05, 0.95), "M_Interburden_Rock"), rock_asset(3, (0.60, 0.45, 0.40), "M_Coal_Seam", 3, "SM_Rock_Coal_A"),
            patch("SM_RiprapPatch_3x2m", 5, 3.0, 2.0, 62, 0.16, 0.48, "M_Riprap_Rock", 1.3),
            patch("SM_RiprapPatch_2x1m", 6, 2.0, 1.1, 30, 0.14, 0.40, "M_Riprap_Rock", 1.3),
            patch("SM_ScreePatch_Rock_5m", 7, 5.0, 1.1, 85, 0.07, 0.42, "M_Interburden_Rock", 2.6),
            patch("SM_ScreePatch_Coal_5m", 8, 5.0, 1.1, 90, 0.06, 0.34, "M_Coal_Seam", 2.8)]


# ------------------------------------------------------------------------------ water
def water():
    """Flat water surface for the sump. Swap for a UE water body if wanted."""
    k = (C.Z_FLOOR - C.Z_WATER) / math.tan(math.radians(C.SUMP_DEG))
    a, b, r = C.SUMP_A - k + 0.45, C.SUMP_B - k + 0.45, C.SUMP_R - k + 0.55
    nx, ny = 30, 16
    X, Y = np.meshgrid(np.linspace(-1, 1, nx + 1), np.linspace(-1, 1, ny + 1), indexing="ij")
    x, y = X * a, Y * b                                                        # squeeze the corners onto the radius
    ex, ey = np.maximum(np.abs(x) - (a - r), 0), np.maximum(np.abs(y) - (b - r), 0)
    m = np.maximum(ex, ey)
    l_ = np.maximum(np.hypot(ex, ey), 1e-9)
    f = np.where((ex > 0) & (ey > 0), m / l_, 1.0)
    x = np.sign(x) * (np.minimum(np.abs(x), a - r) + ex * f)
    y = np.sign(y) * (np.minimum(np.abs(y), b - r) + ey * f)
    P = np.stack([x, y, np.zeros_like(x)], -1)
    g = grid(P, x, y, "M_Water_Surface", 60)
    n = face_normals(g)[0].mean(0)
    return Asset("SM_Sump_Water", g if n[2] > 0 else g.flip(), "Terrain", hulls=[], note="open sheet, no collision")

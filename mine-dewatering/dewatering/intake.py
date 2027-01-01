"""Intake side: flexible suction hose, perforated strainer and the float that carries it."""
import math

import numpy as np

from . import config as C
from .asset import Asset, box_hull, disc_hull, hull, tube_hulls
from .core import *  # noqa: F401,F403
from .pipes import G2, N, STEEL, bead, flange_end, hollow, steel_wall
from .pump import chain
from .valves import upright

STN, GALV, RUB, PE, BARE = "M_Stainless_Steel", "M_Galvanized_Steel", "M_Rubber_Hose", "M_HDPE_Pipe", "M_Bare_Steel"
SUCTION_DEG = 50.0        # slope of the suction line into the sump
HOSE_R = 1.90             # bend radius of the DN350 suction hose
HOSE_T = 0.42             # straight nipple at each end


def suction_hose():
    """Wire-reinforced DN350 suction hose with steel nipples, bent down towards the sump.
    Port 0 bolts to the pump suction (flow is towards it), port 1 to the suction pipe."""
    a = math.radians(SUCTION_DEG)
    Hh = C.FLANGE[350][9]
    d1 = np.array([math.cos(a), 0, -math.sin(a)])
    c = [np.array([HOSE_T + HOSE_R * math.sin(t), 0, -HOSE_R * (1 - math.cos(t))]) for t in np.linspace(0, a, 25)]
    e = c[-1] + d1 * HOSE_T
    ro, ri = 0.1965, 0.1785
    body = np.array([[HOSE_T - 0.24, 0, 0]] + c + [c[-1] + d1 * 0.24])
    p = [hollow(body, ro, ri, N, RUB)]
    # external wire helix
    s = arclen(body)
    T, _, _ = frames(body)
    S = np.arange(0.30, s[-1] - 0.30, 0.046 / 22)
    P = np.stack([np.interp(S, s, body[:, i]) for i in range(3)], 1)
    Tg = np.stack([np.interp(S, s, T[:, i]) for i in range(3)], 1)
    Tg /= np.linalg.norm(Tg, axis=1, keepdims=True)
    Y = np.array([0, 1.0, 0])
    U_ = np.cross(Tg, Y)
    th = TAU * (S - S[0]) / 0.046
    R = np.cos(th)[:, None] * Y + np.sin(th)[:, None] * U_
    sec = [(-0.0085, -0.002), (-0.0045, 0.0062), (0.0045, 0.0062), (0.0085, -0.002)]
    Q = np.stack([P + (ro + h) * R + w * Tg for w, h in sec])
    ln = np.r_[0, np.cumsum(np.linalg.norm(np.diff(Q[1], axis=0), axis=1))]
    per = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(np.array(sec + sec[:1]), axis=0).T))])
    k = len(S)
    g = grid(Q, np.broadcast_to(ln[None], (5, k)), np.broadcast_to(per[:, None], (5, k)), RUB, 75, close_i=True)
    g.I = np.tile(np.arange(k - 1) * 9 // (k - 1), 4)                          # shorter UV strips
    caps = []
    for j, fl in ((0, True), (k - 1, False)):
        f = np.array([[0, 1, 2, 3]])
        q = Part(Q[:, j], f, np.array(sec)[f], mat_id(RUB), 0, 75)
        caps.append(q.flip() if fl else q)
    p.append(weld(join([g] + caps), 1e-7).outward())
    # steel nipples with flanges, double band clamps
    for M, o in ((np.eye(3), np.zeros(3)), (np.array([-d1, [0, -1.0, 0], np.cross(-d1, [0, -1.0, 0])]).T, e)):
        L = HOSE_T - 0.20
        q = [flange_end().rz(180), steel_wall(L - Hh - G2).move(Hh + G2), bead(0.1778, 0.014, 0.0045, N, STEEL, Hh + G2, 4),
             band(ro, 0.030, 0.003, N, STN, HOSE_T - 0.20 + 0.060), band(ro, 0.030, 0.003, N, STN, HOSE_T - 0.20 + 0.125).rx(180)]
        p.append(join(q).xf(M, o))
    hulls = [disc_hull(0.262, 0.002, 0.066), disc_hull(0.262, 0.002, 0.066).xf(np.array([-d1, [0, -1.0, 0], np.cross(-d1, [0, -1.0, 0])]).T, e)]
    hulls += tube_hulls([np.array([0.075, 0, 0])] + c[::6] + [e - d1 * 0.075], 0.205, 5, gap=0.004)
    return Asset("SM_SuctionHose_DN350_50deg", join(p), "Intake", [((0, 0, 0), (-1, 0, 0)), (e, d1)], hulls)


def _perforated(r, x0, x1, na, hole, t, mat):
    """Perforated drum: every cell is a clean ring of eight quads around a real hole."""
    nl = int(round((x1 - x0) / (TAU * r / na)))
    cx, cy = (x1 - x0) / nl, TAU * r / na
    ang = TAU * np.arange(8) / 8
    bnd = np.array([(0.5, 0), (0.5, 0.5), (0, 0.5), (-0.5, 0.5), (-0.5, 0), (-0.5, -0.5), (0, -0.5), (0.5, -0.5)]) * (cx, cy)
    hol = hole * np.stack([np.cos(ang), np.sin(ang)], 1)
    flat = np.vstack([bnd, hol])
    F1 = np.array([[k, (k + 1) % 8, 8 + (k + 1) % 8, 8 + k] for k in range(8)])
    ci, cj = np.meshgrid(np.arange(nl), np.arange(na), indexing="ij")
    cen = np.stack([x0 + cx * (ci.ravel() + 0.5), cy * (cj.ravel() + 0.5)], 1)
    UVc = (flat[None] + cen[:, None]).reshape(-1, 2)
    F = (F1[None] + 16 * np.arange(len(cen))[:, None, None]).reshape(-1, 4)
    parts = []
    for rad, inner in ((r, False), (r - t, True)):
        a = UVc[:, 1] / r
        V = np.stack([UVc[:, 0], rad * np.cos(a), rad * np.sin(a)], 1)
        q = Part(V, F, (UVc * (1, rad / r))[F], mat_id(mat), 0, 45)
        parts.append(q.flip() if inner else q)
    # hole walls
    kk = np.arange(8)
    a = UVc[:, 1] / r
    Vo = np.stack([UVc[:, 0], r * np.cos(a), r * np.sin(a)], 1)
    Vi = np.stack([UVc[:, 0], (r - t) * np.cos(a), (r - t) * np.sin(a)], 1)
    m = len(UVc)
    base = 16 * np.arange(len(cen))[:, None]
    a0, a1 = base + 8 + kk, base + 8 + (kk + 1) % 8
    Fw = np.stack([a0, a1, a1 + m, a0 + m], -1).reshape(-1, 4)
    seg = 2 * hole * math.sin(math.pi / 8)
    uv = np.stack([np.stack([kk * seg, 0 * kk], -1), np.stack([(kk + 1) * seg, 0 * kk], -1), np.stack([(kk + 1) * seg, 0 * kk + t], -1), np.stack([kk * seg, 0 * kk + t], -1)], 1)
    UVw = np.tile(uv, (len(cen), 1, 1))
    w = Part(np.vstack([Vo, Vi]), Fw, UVw, mat_id(mat), np.repeat(np.arange(len(cen)), 8), 50)
    parts.append(w)
    # end annuli
    for x, sg in ((x0, -1), (x1, 1)):
        b = np.arange(2 * na + 1) * TAU / (2 * na)
        ring2 = np.stack([np.stack([rr * np.cos(b[:-1]), rr * np.sin(b[:-1])], 1) for rr in (r - t, r)], 1)
        Q = np.concatenate([np.full((2 * na, 2, 1), x), ring2], 2)
        u, v = (r - t / 2) * b, np.array([0, t])
        g = grid(Q, np.broadcast_to(u[:, None], (2 * na + 1, 2)), np.broadcast_to(v[None], (2 * na + 1, 2)), mat, 45, close_i=True)
        parts.append(g.flip() if sg < 0 else g)
    out = weld(join(parts), 1e-5)
    return out.outward(), len(cen) * math.pi * hole ** 2


def strainer():
    """Suction strainer: cone, perforated stainless drum, end plate, runners. Port at x = 0."""
    Hh = C.FLANGE[350][9]
    a = Hh + G2
    r, x0, x1 = 0.255, 0.34, 1.29
    drum, open_area = _perforated(r, x0, x1, 34, 0.0135, 0.005, STN)
    p = [flange_end().rz(180), drum]
    cone = [(a, 0.1778), (a + 0.03, 0.1778), (x0 - 0.02, r), (x0 + 0.030, r + 0.004), (x0 + 0.030, r + 0.0005), (x0 - 0.018, r - 0.008), (a + 0.03, 0.1683), (a, 0.1683), (a, 0.1778)]
    p.append(lathe(cone, N, STN))
    p.append(bead(0.1778, 0.014, 0.0045, N, STEEL, a, 3))
    for x in (x0 + 0.030, (x0 + x1) / 2 - 0.015, x1 - 0.060):                  # stiffening hoops
        p.append(ring(r + 0.0005, r + 0.010, 0.030, N, STN, 0.002, x))
    p.append(lathe([(x1 - 0.030, r + 0.0005), (x1 - 0.030, r + 0.012), (x1 + 0.010, r + 0.012), (x1 + 0.014, r + 0.006), (x1 + 0.022, 0.12), (x1 + 0.028, 0.0), (x1 + 0.002, 0.0), (x1 + 0.002, r + 0.0005), (x1 - 0.030, r + 0.0005)], N, STN))
    p.append(polar(bolt(0.012).move(x1 + 0.012, r - 0.045, 0), 8, "x", 22.5))
    for s in (-1, 1):                                                         # two runners keep the drum off the mud
        q = fillet([(x0 + 0.02, s * 0.150, -r + 0.03), (x0 + 0.06, s * 0.170, -r - 0.11), (x1 - 0.04, s * 0.170, -r - 0.11), (x1 + 0.00, s * 0.150, -r + 0.03)], 0.06, 15)
        p.append(tube(q, 0.014, 10, GALV))
    for x in (x0 + 0.30, x1 - 0.28):
        p.append(tube([(x, -0.170, -r - 0.11), (x, 0.170, -r - 0.11)], 0.011, 8, GALV))
    lug = round_poly([(-0.05, r + 0.006), (0.05, r + 0.006), (0.05, r + 0.105), (-0.05, r + 0.105)], [0, 0, 0.048, 0.048], 6)
    p.append(plate(lug, 0.014, "xz", STN, 0.002, [circle2(0.018, 12, 0, r + 0.062)]).move((x0 + x1) / 2, 0, 0))
    ratio = open_area / (math.pi * 0.1683 ** 2)
    hulls = [disc_hull(0.262, 0.002, 0.07), disc_hull(0.265, x0 - 0.05, x1 + 0.02)]
    return Asset("SM_IntakeStrainer_DN350", join(p), "Intake", [((0, 0, 0), (-1, 0, 0))], hulls,
                 sockets=[((0, 0, 0), (-1, 0, 0)), (((x0 + x1) / 2, 0, r + 0.062), (0, 0, 1))], note=f"open area {ratio:.1f} x pipe area")


FL_Y, FL_Z = 0.62, 0.10                                                       # float centre: spread and height above water


def float_raft():
    """Two HDPE floats with a galvanised frame; the suction line hangs between them on chains.
    Water level at z = 0, pipe passes through the origin at the suction slope (+X runs down)."""
    p = []
    Lf, rf = 2.20, 0.29
    for s in (-1, 1):
        q = lathe([(0, 0), (0, rf - 0.05), (0.015, rf - 0.02), (0.05, rf), (Lf - 0.05, rf), (Lf - 0.015, rf - 0.02), (Lf, rf - 0.05), (Lf, 0)], 36, PE)
        p.append(q.move(-Lf / 2, s * FL_Y, FL_Z))
        for x in (-Lf / 2 + 0.05, Lf / 2 - 0.05):
            p.append(ring(rf - 0.0005, rf + 0.007, 0.028, 36, PE, 0.002, x - 0.014).move(0, s * FL_Y, FL_Z))
        for x in (-0.72, 0.72):                                               # straps up to the frame
            p.append(ring(rf + 0.0005, rf + 0.0055, 0.055, 36, GALV, x=x - 0.0275).move(0, s * FL_Y, FL_Z))
            p.append(box(0.10, 0.16, 0.050, 0.004, GALV, (x, s * FL_Y, FL_Z + rf + 0.022)))
            for dy in (-0.055, 0.055):
                p.append(upright(bolt(0.012), x, s * FL_Y + dy, FL_Z + rf + 0.047))
        p.append(box(1.80, 0.06, 0.08, 0.005, GALV, (0, s * FL_Y, FL_Z + rf + 0.087)))
    zt = FL_Z + rf + 0.127 + 0.04
    for x in (-0.72, 0.72):
        p.append(box(0.08, 1.50, 0.08, 0.005, GALV, (x, 0, zt)))
        for s in (-1, 1):
            p.append(upright(bolt(0.016, tail=0.01), x, s * FL_Y, zt + 0.04))
    # A-frame over the pipe with a hoist chain to the pipe clamp
    for s in (-1, 1):
        for x in (-0.72, 0.72):
            p.append(bar((x, s * 0.44, zt + 0.03), (0, s * 0.10, zt + 0.92), 0.05, 0.05, 0.004, GALV))
    p.append(box(0.16, 0.36, 0.05, 0.005, GALV, (0, 0, zt + 0.93)))
    sl = math.radians(SUCTION_DEG)
    dn = np.array([math.cos(sl), 0, -math.sin(sl)])
    up = np.array([math.sin(sl), 0, math.cos(sl)])
    M = np.array([dn, [0, -1.0, 0], np.cross(dn, [0, -1.0, 0])]).T
    if (M @ np.array([0, 0, 1.0])) @ up < 0:
        M = np.array([dn, [0, 1.0, 0], np.cross(dn, [0, 1.0, 0])]).T
    for off in (-0.50, 0.42):                                                 # split clamps on the pipe
        c = dn * off
        q = [ring(0.1785, 0.1865, 0.07, N, GALV, x=-0.035)]
        for s in (-1, 1):
            q.append(box(0.07, 0.065, 0.010, 0.001, GALV, (0, s * 0.215, 0.011)))
            q.append(box(0.07, 0.065, 0.010, 0.001, GALV, (0, s * 0.215, -0.011)))
            q.append(upright(bolt(0.016, tail=0.012), 0, s * 0.218, 0.016))
        eye = tube(fillet([(-0.03, 0, 0.183), (-0.03, 0, 0.245), (0.03, 0, 0.245), (0.03, 0, 0.183)], 0.028, 20), 0.008, 8, GALV)
        p.append(join(q + [eye]).xf(M, c))
        top = np.array([0.0 if off < 0 else 0.0, 0, zt + 0.90])
        e = c + up * 0.240
        n = max(6, int(np.linalg.norm(top - e) / 0.05))
        p.append(chain(np.linspace(e, top, n), 0.012, 0.042))
    hulls = []
    for s in (-1, 1):
        hulls.append(disc_hull(rf, -Lf / 2, Lf / 2).move(0, s * FL_Y, FL_Z))
        hulls.append(hull([(x, s * y, z) for x, y, z in ((-0.75, 0.40, zt + 0.05), (0.75, 0.40, zt + 0.05), (0.75, 0.48, zt + 0.05), (-0.75, 0.48, zt + 0.05), (-0.03, 0.08, zt + 0.95), (0.03, 0.08, zt + 0.95), (0.03, 0.14, zt + 0.95))]))
    hulls += [box_hull(0.08, 1.5, 0.075, (x, 0, zt - 0.04)) for x in (-0.72, 0.72)]
    return Asset("SM_SuctionFloat_Raft", join(p), "Intake", hulls=hulls, sockets=[((0, 0, 0), dn)])


def staff_gauge():
    """Level staff for the sump: post on a concrete foot, graduated board, float switch on a cable."""
    p = [loft([np.column_stack([rect2(0.60, 0.60, 0.03, 2), np.zeros(12)]), np.column_stack([rect2(0.60, 0.60, 0.03, 2), np.full(12, 0.20)]), np.column_stack([rect2(0.46, 0.46, 0.03, 2), np.full(12, 0.32)])], "M_Concrete_Pad", 30)]
    H = 5.2
    p.append(boxz(0.08, 0.08, H - 0.30, 0.006, GALV, (0, 0, 0.30)))
    p.append(box(0.024, 0.20, 3.60, 0.002, "M_Gauge_Face", (0.055, 0, 3.30)))
    for k in range(37):                                                       # ten-centimetre marks
        z = 1.50 + 0.10 * k
        big = k % 5 == 0
        p.append(box(0.003, 0.12 if big else 0.07, 0.022, 0, "M_Black_Plastic", (0.0685, -0.095 + (0.06 if big else 0.035), z)))
    for z in (1.75, 3.3, 4.85):
        p.append(box(0.020, 0.10, 0.05, 0.002, GALV, (0.045, 0, z)))
    p.append(box(0.16, 0.20, 0.26, 0.008, "M_Stainless_Steel", (-0.12, 0, 4.80)))
    p.append(tube(fillet([(-0.12, 0.06, 4.68), (-0.12, 0.06, 4.55), (-0.02, 0.16, 4.50), (-0.02, 0.17, 3.55)], 0.05, 15), 0.006, 8, "M_Black_Plastic"))
    p.append(upright(lathe([(0, 0), (0.01, 0.035), (0.03, 0.050), (0.10, 0.050), (0.135, 0.022), (0.15, 0.008), (0.15, 0)], 20, "M_Black_Plastic"), -0.02, 0.17, 3.42))
    return Asset("SM_SumpLevelStaff", join(p), "Intake", hulls=[box_hull(0.6, 0.6, 0.3), box_hull(0.1, 0.2, 4.85, (0.01, 0, 0.32))])

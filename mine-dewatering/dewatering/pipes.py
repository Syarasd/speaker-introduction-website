"""Discharge pipe kit, DN350 PN16. Steel (355.6 mm) and HDPE (355 mm) share one flange, so every
piece bolts to every other piece.

Design space of an in-line part: inlet joint plane at x = 0, flow along +X, pipe axis at z = 0.
Each flanged end carries its own nuts, half of every stud and half of the gasket. Two parts put
face to face give one complete joint with nothing doubled.
"""
import math

import numpy as np

from . import config as C
from .asset import Asset, disc_hull, tube_hulls
from .core import *  # noqa: F401,F403

N = C.N_PIPE
G2 = C.GASKET / 2
STEEL, GALV, RUB, PE = "M_Rusted_Steel", "M_Galvanized_Steel", "M_Rubber_Hose", "M_HDPE_Pipe"


# ------------------------------------------------------------------------------ flanged ends
def studs(dn, back, tail=0.010):
    """Nuts, washers and half studs of one flange. `back` is the (negative) x of the flange back."""
    _, _, _, K, n, d, *_ = C.FLANGE[dn]
    nh = 0.9 * d
    one = [cyl(0.92 * d, 0.004, 14, GALV, at=(back - 0.004, 0, 0)),
           nut(round(1.5 * d, 4), round(nh, 4), GALV).rz(180).move(back - 0.004),
           cyl(d / 2, -back + 0.004 + nh + tail, 10, GALV, 0.002, at=(back - 0.004 - nh - tail, 0, 0))]
    return polar(join(one).move(0, K / 2, 0), n, "x", 180.0 / n)


def flange_end(dn=350, n=None, mat=STEEL, bolts=True):
    """Weld-neck flange facing +X with its joint plane at x = 0; the hub runs to -X."""
    od, w, D, K, nb, d, C2, rf, N1, H = C.FLANGE[dn]
    n = n or (N if dn >= 300 else 32 if dn >= 200 else 24)
    ri, ro = od / 2 - w, od / 2
    x0 = -G2
    fil = [(x0 - C2 - 0.012 * (1 - math.cos(a)), N1 / 2 + 0.012 * (1 - math.sin(a)))
           for a in np.linspace(0, math.pi / 2, 4)]
    pr = [(x0, ri), (x0, rf / 2), (x0 - 0.004, rf / 2), (x0 - 0.004, D / 2 - 0.002), (x0 - 0.006, D / 2),
          (x0 - C2 + 0.002, D / 2), (x0 - C2, D / 2 - 0.002)] + fil + \
         [(x0 - H + 0.006, ro + 0.004), (x0 - H, ro), (x0 - H, ri), (x0, ri)]
    p = [lathe(pr, n, mat), ring(ri + 0.001, K / 2 - d / 2 - 0.001, G2, n, RUB, x=-G2)]
    if bolts:
        p.append(studs(dn, x0 - C2))
    return join(p)


def steel_wall(L, dn=350, n=None, mat=STEEL, step=1.0):
    """Hollow steel tube from x=0 to x=L with evenly spaced rings."""
    od, w = C.FLANGE[dn][:2]
    n = n or (N if dn >= 300 else 32 if dn >= 200 else 24)
    return hollow([(x, 0, 0) for x in np.linspace(0, L, max(2, int(math.ceil(L / step)) + 1))], od / 2, od / 2 - w, n, mat)


def hollow(path, ro, ri, n, mat, caps=True):
    """Hollow round pipe swept along a path."""
    P = np.asarray(path, float)
    m = len(P)
    T, Nn, B = frames(P)
    s = arclen(P)
    th = TAU * np.arange(n) / n
    c, sn = np.cos(th), np.sin(th)
    t = np.arange(n + 1) / n
    out = []
    for r, inner in ((ro, False), (ri, True)):
        Q = P[None] + r * (c[:, None, None] * Nn[None] + sn[:, None, None] * B[None])
        p = grid(Q, np.broadcast_to(s[None], (n + 1, m)), np.broadcast_to(((t - 0.5) * TAU * r)[:, None], (n + 1, m)),
                 mat, 40, close_i=True)
        out.append(p.flip() if inner else p)
    if caps:
        for e, sg in ((0, -1), (m - 1, 1)):
            Q = np.stack([P[e] + r * (c[:, None] * Nn[e] + sn[:, None] * B[e]) for r in (ri, ro)], 1)
            u = np.stack([r * np.cos(TAU * t) * sg for r in (ri, ro)], 1)
            v = np.stack([r * np.sin(TAU * t) for r in (ri, ro)], 1)
            p = grid(Q, u, v, mat, 40, close_i=True)
            out.append(p.flip() if sg > 0 else p)
    return weld(join(out))


def spiral_weld(x0, x1, r, pitch=0.92, mat=STEEL, phase=0.0):
    """Raised seam of spiral-welded pipe."""
    turns = (x1 - x0) / pitch
    k = max(3, int(round(turns * 26)))
    a = np.linspace(0, TAU * turns, k + 1)
    P = np.stack([x0 + (x1 - x0) * a / a[-1], r * np.cos(a + phase), r * np.sin(a + phase)], 1)
    T = np.gradient(P, axis=0)
    T /= np.linalg.norm(T, axis=1, keepdims=True)
    R = P * (0, 1, 1) / r
    S = np.cross(T, R)
    sec = [(-0.008, -0.0015), (-0.004, 0.0022), (0.004, 0.0022), (0.008, -0.0015)]
    Q = np.stack([P + y * S + z * R for y, z in sec])
    s = arclen(P)
    per = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(np.array(sec + sec[:1]), axis=0).T))])
    n = len(sec)
    side = grid(Q, np.broadcast_to(s[None], (n + 1, k + 1)), np.broadcast_to(per[:, None], (n + 1, k + 1)), mat, 75,
                close_i=True)
    f = np.array([[0, 1, 2, 3]])
    caps = []
    for e, fl in ((0, True), (k, False)):
        uv = np.array(sec)[f]
        p = Part(Q[:, e], f, uv, mat_id(mat), 0, 75)
        caps.append(p.flip() if fl else p)
    return weld(join([side] + caps)).outward()


def hdpe_end(n=N):
    """HDPE stub end with a loose steel backing ring, joint plane at x = 0, spigot to -X."""
    ro, ri, rc = C.HDPE_OD / 2, C.HDPE_OD / 2 - C.HDPE_WALL, C.HDPE_COLLAR_OD / 2
    t, rt = C.HDPE_COLLAR_T, C.HDPE_RING_T
    x0 = -G2
    pr = [(x0, ri), (x0, rc - 0.004), (x0 - 0.004, rc), (x0 - t + 0.002, rc), (x0 - t, rc - 0.002),
          (x0 - t, ro + 0.009), (x0 - t - 0.006, ro + 0.003), (x0 - t - 0.014, ro), (x0 - 0.26, ro), (x0 - 0.26, ri), (x0, ri)]
    back = x0 - t - rt
    return join([lathe(pr, n, PE), ring(0.188, 0.260, rt, n, GALV, 0.003, x=back),
                 ring(ri + 0.001, rc - 0.004, G2, n, RUB, x=-G2), studs(350, back), fusion_bead(x0 - 0.26)])


def fusion_bead(x, n=N):
    """Double roll-back bead of a butt-fusion weld."""
    ro = C.HDPE_OD / 2
    pr = [(x - 0.014, ro - 0.001), (x - 0.0125, ro + 0.005), (x - 0.008, ro + 0.0085), (x - 0.003, ro + 0.006),
          (x, ro + 0.002), (x + 0.003, ro + 0.006), (x + 0.008, ro + 0.0085), (x + 0.0125, ro + 0.005),
          (x + 0.014, ro - 0.001), (x - 0.014, ro - 0.001)]
    return lathe(pr, n, PE, smooth=70)


# ------------------------------------------------------------------------------ parts
def _line_hulls(L, r=0.19):
    return [disc_hull(0.262, 0.002, 0.066), disc_hull(r, 0.072, L - 0.072), disc_hull(0.262, L - 0.066, L - 0.002)]


def _ports(L):
    return [((0, 0, 0), (-1, 0, 0)), ((L, 0, 0), (1, 0, 0))]


def straight_steel(L, name=None):
    H = C.FLANGE[350][9]
    a, b = G2 + H, L - G2 - H
    p = [flange_end().rz(180), flange_end().move(L), steel_wall(b - a).move(a),
         bead(0.1778, 0.014, 0.0045, N, STEEL, a, 3), bead(0.1778, 0.014, 0.0045, N, STEEL, b, 5)]
    if L >= 0.9:
        p.append(spiral_weld(a + 0.02, b - 0.02, 0.1778))
    return Asset(name or "SM_PipeSegment_Straight_Steel_" + _len(L), join(p), "Pipeline", _ports(L), _line_hulls(L))


def _len(L):
    return (f"{L:.2f}".rstrip("0").rstrip(".") + "m").replace(".", "p")


def straight_hdpe(L, name=None, bow=None):
    """bow: optional function x -> (dy, dz) that lets the line lie slightly crooked; zero value and
    slope at both ends keep the joints square."""
    a, b = G2 + 0.26, L - G2 - 0.26
    k = max(2, int(math.ceil((b - a) / (0.5 if bow else 1.0))) + 1)
    X = np.linspace(a, b, k)
    path = [(x, *(bow((x - a) / (b - a)) if bow else (0, 0))) for x in X]
    p = [hdpe_end().rz(180), hdpe_end().move(L), hollow(path, C.HDPE_OD / 2, C.HDPE_OD / 2 - C.HDPE_WALL, N, PE)]
    hulls = [disc_hull(0.262, 0.002, 0.09), disc_hull(0.262, L - 0.09, L - 0.002)]
    hulls += tube_hulls(path, 0.18, 4 if bow else 1, gap=0.004)
    a_ = Asset(name or "SM_PipeSegment_Straight_HDPE_" + _len(L), join(p), "Pipeline", _ports(L), hulls)
    if bow:                                               # centre line for placing supports under a crooked pipe
        a_.centre = lambda x: np.array([x, *bow(min(max((x - a) / (b - a), 0.0), 1.0))])
    return a_


def flex_hdpe_a():
    return straight_hdpe(12.0, "SM_PipeSegment_Flex_HDPE_12m_A",
                         lambda t: (0.34 * (1 - math.cos(TAU * t)) / 2, 0.0))


def flex_hdpe_b():
    return straight_hdpe(12.0, "SM_PipeSegment_Flex_HDPE_12m_B",
                         lambda t: (0.24 * math.sin(TAU * t) * (1 - math.cos(TAU * t)) / 2 * 1.3, 0.0))


def _turn_ports(cf, deg):
    a = math.radians(deg)
    return [((0, 0, 0), (-1, 0, 0)), ((cf + cf * math.cos(a), cf * math.sin(a), 0), (math.cos(a), math.sin(a), 0))]


def elbow_steel(deg):
    cf, R = C.ELBOW_CF[deg], C.BEND_R
    H = C.FLANGE[350][9]
    t = R * math.tan(math.radians(deg / 2))
    s = cf - t                                            # straight tangent on each side
    (_, _), (pe, de) = _turn_ports(cf, deg)
    bnd = bend(R, 0.1778, deg, N, None, STEEL, 0.1683).move(s)
    p = [bnd]
    ends = [(np.eye(3), (0, 0, 0)), (rot_z(deg + 180), pe)]
    for k, (M, o) in enumerate(ends):
        g = [flange_end().rz(180)]
        if s - H - G2 > 0.002:
            g.append(steel_wall(s - H - G2).move(H + G2))
            g.append(bead(0.1778, 0.014, 0.0045, N, STEEL, H + G2, 7 + k))
        g.append(bead(0.1778, 0.015, 0.0045, N, STEEL, s, 9 + k))
        p.append(join(g).xf(M, o))
    a = np.radians(np.linspace(0, deg, 5 if deg > 50 else 3))
    path = [(0.075, 0, 0)] + [(s + R * math.sin(x), R - R * math.cos(x), 0) for x in a] + \
           [tuple(np.subtract(pe, np.multiply(de, 0.075)))]
    hulls = tube_hulls(path, 0.19, len(path) - 1, gap=0.004)
    hulls += [disc_hull(0.262, 0.002, 0.066), disc_hull(0.262, 0.002, 0.066).xf(rot_z(deg + 180), pe)]
    nm = f"{deg:g}".replace(".", "p")
    return Asset(f"SM_PipeElbow_Steel_{nm}deg", join(p), "Pipeline", _turn_ports(cf, deg), hulls)


def elbow_hdpe_90():
    """Fabricated segment bend: five mitred pieces with fusion beads at every cut."""
    cf, deg, k = C.ELBOW_HDPE_CF, 90.0, 4
    R = 0.62
    s = cf - R
    ro, ri = C.HDPE_OD / 2, C.HDPE_OD / 2 - C.HDPE_WALL
    # mitre corners lie on the tangent polygon of the bend
    step = math.radians(deg / k)
    Rm = R / math.cos(step / 2)
    P = [np.array([0.2, 0, 0.0])]
    for i in range(k):
        a = step * (i + 0.5)
        P.append(np.array([s + Rm * math.sin(a), R - Rm * math.cos(a), 0]))
    P.append(np.array([cf, cf - 0.2, 0]))
    th = TAU * np.arange(N) / N
    rings_o, rings_i, norms = [], [], []
    d = [unit(P[i + 1] - P[i]) for i in range(len(P) - 1)]
    for i, q in enumerate(P):
        nrm = d[0] if i == 0 else d[-1] if i == len(P) - 1 else unit(d[i - 1] + d[i])
        dr = d[0] if i == 0 else d[i - 1]
        side = np.cross((0, 0, 1.0), dr)
        for r, store in ((ro, rings_o), (ri, rings_i)):
            base = q + r * (np.cos(th)[:, None] * side + np.sin(th)[:, None] * np.array([0, 0, 1.0]))
            store.append(base + dr * (((q - base) @ nrm) / (dr @ nrm))[:, None])
        norms.append(nrm)
    parts = []
    t = np.arange(N + 1) / N
    for i in range(len(P) - 1):
        m0, m1 = rings_o[i], rings_o[i + 1]
        n0, n1 = rings_i[i], rings_i[i + 1]
        for (a_, b_), r, inner in (((m0, m1), ro, False), ((n0, n1), ri, True)):
            Q = np.stack([a_, b_], 1)
            u0 = (a_ - P[i]) @ d[i]
            u1 = (b_ - P[i]) @ d[i]
            U = np.stack([np.r_[u0, u0[:1]], np.r_[u1, u1[:1]]], 1)
            V = np.broadcast_to(((t - 0.5) * TAU * r)[:, None], (N + 1, 2))
            g = grid(Q, U, V, PE, 40, close_i=True)
            parts.append(g.flip() if inner else g)
    for e, sg in ((0, -1), (len(P) - 1, 1)):
        Q = np.stack([rings_i[e], rings_o[e]], 1)
        u = np.stack([r * np.cos(TAU * t) * sg for r in (ri, ro)], 1)
        v = np.stack([r * np.sin(TAU * t) for r in (ri, ro)], 1)
        g = grid(Q, u, v, PE, 40, close_i=True)
        parts.append(g.flip() if sg > 0 else g)
    body = weld(join(parts), 1e-5).outward()
    beads = []
    for i in range(1, len(P) - 1):                        # beads follow the mitre ellipse
        c, nrm = P[i], norms[i]
        R_ = rings_o[i] - c
        rad = R_ / np.linalg.norm(R_, axis=1, keepdims=True)
        prof = [(-0.013, -0.002), (-0.008, 0.008), (-0.003, 0.006), (0, 0.002), (0.003, 0.006), (0.008, 0.008), (0.013, -0.002)]
        Q = np.stack([rings_o[i] + x * nrm + h * rad for x, h in prof], 1)
        L = np.r_[0, np.cumsum(np.linalg.norm(np.roll(rings_o[i], -1, 0) - rings_o[i], axis=1))]
        w = np.r_[0, np.cumsum([math.hypot(prof[j + 1][0] - prof[j][0], prof[j + 1][1] - prof[j][1]) for j in range(len(prof) - 1)])]
        top = grid(Q, np.broadcast_to(w[None], (N + 1, len(prof))), np.broadcast_to(L[:, None], (N + 1, len(prof))), PE, 70, close_i=True)
        bot = grid(Q[:, [0, -1]], np.broadcast_to(np.array([[0, 0.026]]), (N + 1, 2)), np.broadcast_to(L[:, None], (N + 1, 2)), PE, 70, close_i=True)
        beads.append(weld(join([top, bot.flip()])).outward())
    short = _hdpe_short_end()
    p = [body, short.rz(180), short.xf(rot_z(90), (cf, cf, 0))] + beads
    hulls = tube_hulls([tuple(np.add(q, 0)) for q in P], 0.18, len(P) - 1, gap=0.004)
    hulls += [disc_hull(0.262, 0.002, 0.09), disc_hull(0.262, 0.002, 0.09).xf(rot_z(270), (cf, cf, 0))]
    return Asset("SM_PipeElbow_HDPE_90deg", join(p), "Pipeline", _turn_ports(cf, 90), hulls)


def _hdpe_short_end():
    """Stub end cut short for the segment bend (spigot ends at -0.2)."""
    ro, ri, rc = C.HDPE_OD / 2, C.HDPE_OD / 2 - C.HDPE_WALL, C.HDPE_COLLAR_OD / 2
    t, rt, x0 = C.HDPE_COLLAR_T, C.HDPE_RING_T, -G2
    pr = [(x0, ri), (x0, rc - 0.004), (x0 - 0.004, rc), (x0 - t + 0.002, rc), (x0 - t, rc - 0.002),
          (x0 - t, ro + 0.009), (x0 - t - 0.006, ro + 0.003), (x0 - t - 0.014, ro), (-0.2, ro), (-0.2, ri), (x0, ri)]
    back = x0 - t - rt
    return join([lathe(pr, N, PE), ring(0.188, 0.260, rt, N, GALV, 0.003, x=back),
                 ring(ri + 0.001, rc - 0.004, G2, N, RUB, x=-G2), studs(350, back), fusion_bead(-0.2)])


def saddle_branch(r_run, dn, h, mat=STEEL, n=None):
    """Branch stub standing on a run pipe along X. The lower edge follows the run surface and a
    weld bead covers the joint. Axis +Z from the run axis, joint plane at z = h."""
    od, w = C.FLANGE[dn][:2]
    H = C.FLANGE[dn][9]
    r = od / 2
    n = n or (N if dn >= 300 else 24)
    th = TAU * np.arange(n) / n
    c, s = np.cos(th), np.sin(th)
    top = h - G2 - H
    low = np.sqrt(np.maximum((r_run - 0.004) ** 2 - (np.minimum(r, r_run - 0.0045) * s) ** 2, 0))
    lv = [low, np.maximum(low + 0.06, 0.35 * top + 0.65 * low), np.full(n, top)]
    Q = np.stack([np.stack([r * c, r * s, z], 1) for z in lv], 1)
    t = np.arange(n + 1) / n
    V = np.stack([np.r_[z, z[:1]] for z in lv], 1)
    side = grid(Q, np.broadcast_to(((t - 0.5) * TAU * r)[:, None], (n + 1, 3)), V, mat, 40, close_i=True)
    ri = r - w
    Qi = np.stack([np.stack([ri * c, ri * s, z], 1) for z in lv], 1)
    ins = grid(Qi, np.broadcast_to(((t - 0.5) * TAU * ri)[:, None], (n + 1, 3)), V, mat, 40, close_i=True).flip()
    ann = []
    for z, fl in ((low, False), (np.full(n, top), True)):
        q = np.stack([np.stack([ri * c, ri * s, z], 1), np.stack([r * c, r * s, z], 1)], 1)
        u = np.stack([k * np.cos(TAU * t) for k in (ri, r)], 1)
        v = np.stack([k * np.sin(TAU * t) for k in (ri, r)], 1)
        g = grid(q, u, v, mat, 40, close_i=True)
        ann.append(g.flip() if fl else g)
    shell = weld(join([side, ins] + ann)).outward()
    # fillet weld along the saddle line
    line = np.stack([r * c, r * s, np.sqrt(np.maximum(r_run ** 2 - np.minimum(r, r_run * 0.9995) ** 2 * s ** 2, 0))], 1)
    nr = line * (0, 1, 1)
    nr /= np.maximum(np.linalg.norm(nr, axis=1, keepdims=True), EPS)
    br = np.stack([c, s, np.zeros(n)], 1)
    up = np.array([0, 0, 1.0])
    prof = [line - 0.003 * br - 0.003 * nr, line + 0.016 * br - 0.002 * nr, line + 0.010 * br + 0.007 * nr,
            line + 0.003 * br + 0.014 * up, line - 0.003 * br + 0.014 * up]
    Q = np.stack(prof, 1)
    L = np.r_[0, np.cumsum(np.linalg.norm(np.roll(line, -1, 0) - line, axis=1))]
    w2 = np.array([0, 0.019, 0.030, 0.042, 0.048])
    b = grid(Q, np.broadcast_to(w2[None], (n + 1, 5)), np.broadcast_to(L[:, None], (n + 1, 5)), mat, 75, close_i=True)
    k = grid(Q[:, [0, -1]], np.broadcast_to(np.array([[0, 0.017]]), (n + 1, 2)), np.broadcast_to(L[:, None], (n + 1, 2)), mat, 75, close_i=True)
    fl = flange_end(dn, n).xf(np.array([[0, 0, -1.0], [0, 1, 0], [1, 0, 0]]), (0, 0, h))
    return join([shell, weld(join([b, k.flip()])).outward(), fl,
                 bead(r, 0.012, 0.004, n, mat, 0, 11).xf(np.array([[0, 0, -1.0], [0, 1, 0], [1, 0, 0]]), (0, 0, top))])


def tee_steel():
    L, h = 1.0, 0.5
    H = C.FLANGE[350][9]
    a, b = G2 + H, L - G2 - H
    br = saddle_branch(0.1778, 350, h).rx(-90).move(L / 2)        # branch to +Y
    p = [flange_end().rz(180), flange_end().move(L), steel_wall(b - a, step=0.28).move(a), br,
         bead(0.1778, 0.014, 0.0045, N, STEEL, a, 3), bead(0.1778, 0.014, 0.0045, N, STEEL, b, 5)]
    hulls = _line_hulls(L) + [disc_hull(0.19, 0.195, h - 0.072).rz(90).move(L / 2), disc_hull(0.262, h - 0.066, h - 0.002).rz(90).move(L / 2)]
    return Asset("SM_PipeTee_Steel_350x350", join(p), "Pipeline", _ports(L) + [((L / 2, h, 0), (0, 1, 0))], hulls)


def reducer(dn1=350, dn2=200, L=0.50):
    o1, w1 = C.FLANGE[dn1][:2]
    o2, w2 = C.FLANGE[dn2][:2]
    a, b = G2 + C.FLANGE[dn1][9], L - G2 - C.FLANGE[dn2][9]
    t = np.linspace(0, 1, 9)
    f = t * t * (3 - 2 * t)
    xs = a + 0.02 + (b - a - 0.04) * t
    ro = o1 / 2 + (o2 - o1) / 2 * f
    ri = ro - w1
    pr = [(a, o1 / 2)] + list(zip(xs, ro)) + [(b, o2 / 2)]
    inn = [(b, o2 / 2 - w2)] + list(zip(xs, ri))[::-1] + [(a, o1 / 2 - w1)]
    p = [lathe(pr + inn + [pr[0]], N, STEEL), flange_end(dn1, N).rz(180), flange_end(dn2, N).move(L),
         bead(o1 / 2, 0.014, 0.0045, N, STEEL, a, 3), bead(o2 / 2, 0.012, 0.004, N, STEEL, b, 5)]
    hulls = [disc_hull(C.FLANGE[dn1][2] / 2, 0.002, 0.066), disc_hull(0.18, 0.072, L - 0.066), disc_hull(C.FLANGE[dn2][2] / 2, L - 0.06, L - 0.002)]
    return Asset(f"SM_PipeReducer_Steel_{dn1}x{dn2}", join(p), "Pipeline", _ports(L), hulls)


def blind(dn=350):
    """Blind flange with a lifting eye; closes a header end."""
    _, _, D, K, nb, d, C2, rf, *_ = C.FLANGE[dn]
    x0, t = G2, C2
    pr = [(x0, 0), (x0, rf / 2), (x0 + 0.004, rf / 2), (x0 + 0.004, D / 2 - 0.002), (x0 + 0.006, D / 2),
          (x0 + t - 0.002, D / 2), (x0 + t, D / 2 - 0.002), (x0 + t, 0)]
    eye = tube(fillet([(x0 + t, -0.05, 0), (x0 + t + 0.07, -0.05, 0), (x0 + t + 0.07, 0.05, 0), (x0 + t, 0.05, 0)], 0.045, 15), 0.008, 8, STEEL)
    p = [lathe(pr, N, STEEL), lathe([(0, 0), (0, K / 2 - d / 2 - 0.001), (G2, K / 2 - d / 2 - 0.001), (G2, 0)], N, RUB),
         studs(dn, -G2 - C2).rz(180), eye]
    return Asset(f"SM_PipeBlindFlange_DN{dn}", join(p), "Pipeline", [((0, 0, 0), (-1, 0, 0))], [disc_hull(D / 2, 0.0, 0.07)])

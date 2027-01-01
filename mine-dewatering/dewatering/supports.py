"""Pipe supports. Design space: pipe axis along X through the origin of the saddle, ground at
z = -H. All of them take DN350 steel and dn355 HDPE."""
import math

import numpy as np

from . import config as C
from .asset import Asset, box_hull
from .core import *  # noqa: F401,F403
from .valves import upright

CON, DARK, GALV, RUB, BARE = "M_Concrete_Pad", "M_Painted_Steel_Dark", "M_Galvanized_Steel", "M_Rubber_Hose", "M_Bare_Steel"
R = 0.1778


def _arc_sheet(r0, r1, a0, a1, w, mat, n=14):
    """Curved plate around the X axis between two radii and two angles, width w along X."""
    a = np.radians(np.linspace(a0, a1, n + 1))
    prof = [(r0 * math.cos(t), r0 * math.sin(t)) for t in a] + [(r1 * math.cos(t), r1 * math.sin(t)) for t in a[::-1]]
    p = prism(prof, w, mat, smooth=40)
    return p.xf(np.array([[0, 0, 1.0], [1, 0, 0], [0, 1, 0]]), (-w / 2, 0, 0)).outward()


def saddle(w=0.26, t=0.010):
    """120 degree cradle with rubber liner (USDA / PPI guidance for plastic pipe)."""
    return join([_arc_sheet(R + 0.006, R + 0.006 + t, -152, -28, w, GALV),
                 _arc_sheet(R + 0.0005, R + 0.0055, -150, -30, w * 0.96, RUB)])


def strap(w=0.05, foot=-0.118, t=0.006):
    """Flat-bar strap over the pipe with bolted feet at height `foot`."""
    r = R + 0.002
    a0 = math.asin(max(0.0, foot) / r)
    a = np.linspace(a0, math.pi - a0, 19)
    leg = [(0, r, foot)] if foot < 0 else []
    pts = [(0, r + 0.085, foot)] + leg + [(0, r * math.cos(x), r * math.sin(x)) for x in a] + \
          [(0, -y, z) for _, y, z in leg] + [(0, -r - 0.085, foot)]
    P = np.array(pts) * (1, 1, 1)
    # outline of the bent bar in (y, z), extruded along X
    d = np.diff(P[:, 1:], axis=0)
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    nn = np.stack([-d[:, 1], d[:, 0]], 1)
    m = np.vstack([nn[:1], nn[:-1] + nn[1:], nn[-1:]])
    k = 1 + np.r_[1, np.einsum("ij,ij->i", nn[:-1], nn[1:]), 1]
    off = m / k[:, None]
    off[0], off[-1] = nn[0], nn[-1]
    out = P[:, 1:] - off * t
    poly = np.vstack([P[:, 1:], out[::-1]])
    p = prism(poly, w, GALV, smooth=40).xf(np.array([[0, 0, 1.0], [1, 0, 0], [0, 1, 0]]), (-w / 2, 0, 0)).outward()
    b = [upright(bolt(0.016, tail=0.012), 0, s * (r + 0.050), foot + 0.0062) for s in (-1, 1)]
    return join([p] + b)


def _cradle_stand(h, w=0.22, mat=GALV):
    """Gusseted pedestal between a base plate at z = -h and the cradle."""
    top = -(R + 0.010)
    g = []
    for x in (-w * 0.38, w * 0.38):
        a = np.radians(np.linspace(-146, -34, 9))
        arc = [((R + 0.012) * math.cos(t), (R + 0.012) * math.sin(t)) for t in a]
        g.append(plate([(-0.165, -h)] + [(0.165, -h)] + arc[::-1], 0.010, "yz", mat, at=(x, 0, 0)))
    g.append(box(w * 0.76, 0.010, h + top - 0.0, 0.0, mat, (0, 0, (-h + top) / 2)))
    return join(g)


def concrete_support():
    """Precast sleeper, pipe centre 0.50 m above ground."""
    H = C.LINE_H_BERM
    top = -0.232
    hb = H + top                                           # block height
    secs = [(1.16, 0.56, 0.0), (1.16, 0.56, 0.09), (1.02, 0.42, hb - 0.018), (0.985, 0.385, hb)]
    blk = loft([np.column_stack([rect2(b, a, 0.02, 2), np.full(12, z - H)]) for a, b, z in secs], CON, 30)
    p = [blk, box(0.24, 0.52, 0.012, 0.002, GALV, (0, 0, top + 0.006)), saddle(0.24), _cradle_stand(-top - 0.012, 0.22), strap(0.05, -0.135)]
    for s in (-1, 1):                                      # strap lugs on the base plate
        p.append(box(0.06, 0.095, 0.010, 0.0015, GALV, (0, s * 0.224, -0.1402)))
        p.append(box(0.010, 0.080, 0.084, 0.0, GALV, (0, s * 0.222, -0.1868)))
        for x in (-0.085, 0.085):
            p.append(upright(bolt(0.016, tail=0.018), x, s * 0.215, top + 0.012))
        lp = fillet([(-0.06, 0, -0.02), (-0.06, 0, 0.07), (0.06, 0, 0.07), (0.06, 0, -0.02)], 0.035, 20)
        p.append(tube(lp, 0.008, 8, BARE).move(0, s * 0.42, top))
    hulls = [box_hull(0.56, 1.16, hb * 0.98, (0, 0, -H)), box_hull(0.24, 0.50, 0.11, (0, 0, top + 0.004))]
    return Asset("SM_PipeSupport_Concrete_H500", join(p), "Supports", hulls=hulls, sockets=[((0, 0, 0), (1, 0, 0))])


def steel_support():
    """Welded H-frame trestle with screw jacks, pipe centre 1.00 m above ground."""
    H = C.LINE_H_FLOOR
    y0 = 0.40
    p = [saddle(0.22), strap(0.05, -0.135)]
    bt = -0.262                                            # top of the cross beam
    p.append(box(0.20, 0.54, 0.012, 0.002, DARK, (0, 0, bt + 0.006)))
    p.append(_cradle_stand(-bt - 0.012, 0.20, DARK))
    for s in (-1, 1):
        p.append(box(0.06, 0.095, 0.010, 0.0015, GALV, (0, s * 0.224, -0.1402)))
        p.append(box(0.010, 0.080, 0.110, 0.0, DARK, (0, s * 0.222, -0.1998)))
        for x in (-0.07, 0.07):
            p.append(upright(bolt(0.016, tail=0.012), x, s * 0.235, bt + 0.012))
            p.append(upright(bolt(0.016, tail=0.012).rz(180), x, s * 0.235, bt - 0.010))
    bm = section(sec_h(0.14, 0.14, 0.007, 0.012), 1.00, DARK).rz(90).move(0, -0.5, bt - 0.07)
    p.append(bm)
    for s in (-1, 1):
        y = s * y0
        zj = bt - 0.14
        # jack: collar plates, threaded bar, nuts, outer post, foot
        p.append(box(0.15, 0.15, 0.012, 0.0015, DARK, (0, y, zj - 0.006)))
        p.append(cyl(0.019, 0.24, 14, GALV, axis="z", at=(0, y, zj - 0.235)))
        p.append(upright(nut(0.055, 0.026), 0, y, zj - 0.14))
        for x in (-0.055, 0.055):
            p.append(upright(bolt(0.012, tail=0.006).rz(180), x, y, zj - 0.012))
        pt = zj - 0.14
        p.append(box(0.11, 0.11, 0.012, 0.0015, DARK, (0, y, pt - 0.006)))
        p.append(boxz(0.08, 0.08, H + pt - 0.024, 0.006, DARK, (0, y, -H + 0.012)))
        p.append(boxz(0.30, 0.26, 0.012, 0.002, DARK, (0, y, -H)))
        for a in (0, 90, 180, 270):
            p.append(plate([(0.04, 0), (0.105, 0), (0.105, 0.02), (0.05, 0.10), (0.04, 0.10)], 0.008, "xz", DARK).rz(a).move(0, y, -H + 0.012))
        for x in (-0.115, 0.115):
            p.append(upright(bolt(0.020, tail=0.02), x, y + s * 0.09, -H + 0.012))
            p.append(upright(bolt(0.020, tail=0.02), x, y - s * 0.09, -H + 0.012))
    zl = -H + 0.10
    zu = bt - 0.14 - 0.14 - 0.06
    p.append(bar((0, -y0, zl), (0, y0, zl), 0.05, 0.05, 0.004, DARK))
    p.append(bar((0.032, -y0 + 0.04, zl + 0.03), (0.032, y0 - 0.04, zu), 0.008, 0.05, 0.001, DARK))
    p.append(bar((-0.032, y0 - 0.04, zl + 0.03), (-0.032, -y0 + 0.04, zu), 0.008, 0.05, 0.001, DARK))
    hulls = [box_hull(0.14, 1.0, 0.14, (0, 0, bt - 0.14)), box_hull(0.1, 0.1, H + bt - 0.15, (0, y0, -H)), box_hull(0.1, 0.1, H + bt - 0.15, (0, -y0, -H))]
    return Asset("SM_PipeSupport_Steel_H1000", join(p), "Supports", hulls=hulls, sockets=[((0, 0, 0), (1, 0, 0))])


def face_anchor():
    """Rock-bolted bracket for the risers: base plate on the bench face, pipe axis 0.55 m out.
    Design space: rock plane at z = -FACE_OFF, pipe along X."""
    H = C.FACE_OFF
    p = [saddle(0.18), strap(0.06, -0.135)]
    bp = 0.016
    p.append(box(0.34, 0.86, bp, 0.003, GALV, (0, 0, -H + bp / 2)))
    p.append(box(0.18, 0.52, 0.012, 0.002, GALV, (0, 0, -0.246)))
    p.append(_cradle_stand(0.240, 0.18))
    for s in (-1, 1):
        p.append(box(0.07, 0.095, 0.010, 0.0015, GALV, (0, s * 0.224, -0.1402)))
        p.append(box(0.010, 0.080, 0.095, 0.0, GALV, (0, s * 0.222, -0.1925)))
        web = [(s * 0.10, -H + bp), (s * 0.36, -H + bp), (s * 0.36, -H + bp + 0.03), (s * 0.235, -0.252), (s * 0.10, -0.252)]
        p.append(plate(web, 0.012, "yz", GALV))
        p.append(plate([(-0.15, -H + bp), (0.15, -H + bp), (0.15, -H + bp + 0.03), (0.06, -0.252), (-0.06, -0.252), (-0.15, -H + bp + 0.03)],
                       0.012, "xz", GALV, at=(0, s * 0.16, 0)))
        for x in (-0.12, 0.12):                            # rock bolts with domed plates
            dome = lathe([(0, 0), (0, 0.062), (0.006, 0.062), (0.024, 0.030), (0.028, 0.022), (0.028, 0)], 16, GALV)
            p.append(upright(join([dome, nut(0.036, 0.024).move(0.026), cyl(0.011, 0.10, 10, BARE, 0.002, (0.045, 0, 0))]), x, s * 0.375, -H + bp))
    hulls = [box_hull(0.34, 0.86, 0.05, (0, 0, -H)), box_hull(0.20, 0.50, 0.24, (0, 0, -H + 0.055))]
    return Asset("SM_PipeSupport_FaceAnchor", join(p), "Supports", hulls=hulls, sockets=[((0, 0, 0), (1, 0, 0))])


def anchor_block():
    """Mass-concrete anchor for the bends at toe and crest; the pipe is half cast in and strapped.
    Pipe centre 0.50 m above ground."""
    H = C.LINE_H_BERM
    L, W = 0.90, 1.30
    zt = 0.02
    g = R + 0.010
    ang = math.asin(zt / g)
    a = np.linspace(math.pi - ang, TAU + ang, 13)
    notch = [(g * math.cos(t), g * math.sin(t)) for t in a]
    c = 0.05
    out = [(-W / 2 - 0.10, -H), (W / 2 + 0.10, -H), (W / 2 + 0.10, -H + 0.14), (W / 2, -H + 0.24), (W / 2, zt - c), (W / 2 - c, zt)] + \
        notch[::-1] + [(-W / 2 + c, zt), (-W / 2, zt - c), (-W / 2, -H + 0.24), (-W / 2 - 0.10, -H + 0.14)]
    blk = prism(out, L, CON, 0.02).xf(np.array([[0, 0, 1.0], [1, 0, 0], [0, 1, 0]]), (-L / 2, 0, 0)).outward()
    p = [blk]
    for x in (-0.27, 0.27):
        s = strap(0.08, zt + 0.007)
        p.append(s.move(x, 0, 0))
    for s in (-1, 1):
        lp = fillet([(-0.07, 0, -0.03), (-0.07, 0, 0.08), (0.07, 0, 0.08), (0.07, 0, -0.03)], 0.04, 20)
        p.append(tube(lp, 0.010, 8, BARE).move(0, s * 0.48, zt))
    hulls = [box_hull(L, 0.43, H + zt - 0.01, (0, 0.415, -H)), box_hull(L, 0.43, H + zt - 0.01, (0, -0.415, -H)), box_hull(L, 0.37, H - R - 0.02, (0, 0, -H))]
    return Asset("SM_PipeAnchorBlock_Concrete", join(p), "Supports", hulls=hulls, sockets=[((0, 0, 0), (1, 0, 0))])


def pad():
    """Pump pad: 6.0 x 10.5 m slab with chamfered edges, saw-cut joints and lifting pockets.
    Two pads side by side leave a natural expansion joint. Design space: top centre at the origin."""
    L, W, T = 6.0, 10.5, C.PAD_T
    e = 0.006                                              # half joint left open at the edge
    nx, ny = 2, 3
    gx, gy, d, w = (L - 2 * e) / nx, (W - 2 * e) / ny, 0.045, 0.008
    p = [boxz(L - 2 * e, W - 2 * e, T - d, 0.012, CON, (0, 0, -T))]
    for i in range(nx):                                    # panels standing on the base slab
        for j in range(ny):
            x, y = -L / 2 + e + gx * (i + 0.5), -W / 2 + e + gy * (j + 0.5)
            q = rect2(gx - w, gy - w)
            s = [np.column_stack([q * 1.0, np.full(4, -d - 0.002)]), np.column_stack([q, np.full(4, -0.008)]),
                 np.column_stack([inset2(q, 0.008), np.zeros(4)])]
            p.append(loft(s, CON, 30).move(x, y, 0))
    for sx in (-1, 1):                                     # cast-in lifting sockets on the long sides
        for y in (-3.4, 3.4):
            p.append(cyl(0.045, 0.006, 18, GALV, 0.001).rz(0 if sx > 0 else 180).move(sx * (L / 2 - e) - sx * 0.0005, y, -T / 2))
            p.append(cyl(0.018, 0.010, 12, BARE, 0.001).rz(0 if sx > 0 else 180).move(sx * (L / 2 - e), y, -T / 2))
    return Asset("SM_ConcretePad_Pump", join(p), "PumpStation", hulls=[box_hull(L, W, T, (0, 0, -T))], sockets=[((0, 0, 0), (0, 0, 1))])

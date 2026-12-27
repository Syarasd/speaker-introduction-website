"""Sistem pemadam api: enam tabung merah di dek belakang, saluran aktuasi, pipa pelepasan, dan nosel."""
import numpy as np

from .mesh import *
from .parts import Z, boltrow, decal, hose, suppression

DECK = 7.352
YS = (2.52, 1.92, 1.32, -.92, -1.52, -2.12)


def deck_x(y):
    """garis pusat tabung: sejajar railing yang mengikuti lengkung counterweight, celah 6 cm"""
    from .spec import OFFICIAL
    R = 12.6
    return -OFFICIAL["D"] + R - np.sqrt(R * R - y * y) + .29 + .06 + .215


def system():
    out, port = [], []
    for y in YS:
        m, p = suppression((deck_x(y), y, DECK + .045), (-1, 0, 0))
        out.append(m), port.append(p)
    # saluran aktuasi merah berantai dari tee ke tee, melengkung di atas katup
    for i in range(len(YS) - 1):
        a, b = port[i], port[i + 1]
        far = abs(YS[i] - YS[i + 1]) > 1
        # aR menghadap -y pada tabung yang diputar 180 derajat
        pa, pb = min((a["aL"], a["aR"]), key=lambda q: q[1]), max((b["aL"], b["aR"]), key=lambda q: q[1])
        out.append(hose(pa, (0, -1, .55 if not far else .15), pb, (0, 1, .55 if not far else .15), r=.0075, mat="red", slack=1.18 if not far else 1.03))
        if far:
            for t in (.33, .66):
                q = pa + (pb - pa) * t
                out.append(tube([(q[0] + .10, q[1], DECK), (q[0] + .10, q[1], q[2] - .06)], .014, 8, "dark"))
                out.append(box(q[0] - .02, q[0] + .11, q[1] - .02, q[1] + .02, q[2] - .075, q[2] - .035, .004, "dark"))
    # pilot nitrogen dan tuas manual di ujung deret
    c = np.array([deck_x(2.95) + .02, 2.90, DECK])
    out += [box(c[0] - .10, c[0] + .10, c[1] - .09, c[1] + .09, c[2] + .55, c[2] + .95, .012, "red", 1.4), decal((c[0] - .101, c[1], c[2] + .78), (0, -1, 0), Z, .15, "fire"),
            lathe([(0, 0), (.045, .0), (.048, .01), (.048, .24), (.030, .28), (.014, .29), (.014, .33)], (c[0] - .15, c[1], c[2] + .58), Z, 20, "zinc", 1.4),
            cyl((c[0] - .10, c[1] + .03, c[2] + .62), (c[0] - .135, c[1] + .03, c[2] + .62), .022, 16, "yellow", .004, 1.4), cyl((c[0] - .10, c[1] - .04, c[2] + .62), (c[0] - .118, c[1] - .04, c[2] + .62), .016, 16, "red", .003, 1.4)]
    for dx in (-.06, .06):
        out.append(tube([(c[0] + dx, c[1], c[2]), (c[0] + dx, c[1], c[2] + .56)], .016, 8, "dark"))
    p = max((port[0]["aL"], port[0]["aR"]), key=lambda q: q[1])
    out.append(hose(np.array([c[0], c[1], c[2] + .95]), (0, 0, 1), p, (0, 1, .4), r=.0075, mat="red", slack=1.12))
    # slang pelepasan tiap tabung ke pipa induk baja di belakang tabung, lalu naik ke tudung mesin
    zb = DECK + .15
    xb = [deck_x(y) + .33 for y in YS]
    for grp in ((0, 1, 2), (3, 4, 5)):
        y0, y1 = YS[grp[0]] + .22, YS[grp[-1]] - .22
        x = np.mean([xb[g] for g in grp])
        out.append(tube([(x, y0, zb), (x, y1, zb)], .026, 12, "zinc", dens=1))
        for ye, s in ((y0, 1), (y1, -1)):
            out.append(cyl((x, ye - s * .01, zb), (x, ye + s * .03, zb), .036, 8, "zinc", .004, 1))
        for y in np.linspace(y0 - .12, y1 + .12, 3):
            out += [box(x - .04, x + .04, y - .016, y + .016, DECK, zb - .02, .004, "dark"), tube([(x - .030, y, zb), (x, y, zb + .032), (x + .030, y, zb), (x + .030, y, zb - .05)], .006, 6, "zinc", bend=.02)]
        for g in grp:
            q = port[g]["out"]
            d = np.sign(q[1] - YS[g])
            t = np.array([x, YS[g] + d * .16, zb + .024])
            out.append(cyl(t - [0, 0, .024], t + [0, 0, .012], .034, 8, "zinc", .003, 1))
            out.append(hose(q, (.25, d, 0), t + [0, 0, .010], (0, 0, 1), r=.015, slack=1.22))
        # pipa naik ke atap modul mesin dengan dua nosel
        s = 1 if y0 > 0 else -1
        ym = YS[grp[1]] - .30
        xf = -7.285
        path = [(x, ym, zb), (xf - .05, ym, zb), (xf - .05, ym, 8.93), (xf + .55, ym, 8.93)] if s > 0 else [(x, ym, zb), (xf - .05, ym, zb), (xf - .05, ym, 8.86), (xf + .45, ym, 8.86)]
        out.append(tube(path, .017, 10, "zinc", bend=.07, dens=1))
        for z in (7.7, 8.2, 8.65):
            out.append(box(xf - .075, xf - .005, ym - .035, ym + .035, z - .018, z + .018, .004, "dark"))
            out.append(boltrow((xf - .076, ym - .026, z), (xf - .076, ym + .026, z), (-1, 0, 0), 2, .007, .006, False))
        e = np.array(path[-1])
        out += [cyl(e, e + [.03, 0, 0], .026, 8, "brass", .003, 1), lathe([(.012, 0), (.020, .02), (.034, .055), (.030, .055), (.012, .02)], e + [.02, 0, 0], (.5, 0, -1), 16, "red", 1.4), cyl(e + [.045, 0, -.052], e + [.052, 0, -.064], .030, 16, "black", .004, 1)]
    return cat(out)

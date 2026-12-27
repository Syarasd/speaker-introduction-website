"""Struktur atas: modul kabin, modul mesin, modul pendingin, counterweight, kabin, tangga, railing."""
import numpy as np

from .mesh import *
from .parts import (bead, beacon, boltrow, decal, decal_cyl, extinguisher, frame_out, grab, grille, hinge, hose, lamp, latch, suppression)
from . import cab as cab_
from .profiles import GLYPHS, P
from .spec import OFFICIAL, PV
from .undercarriage import text

YW = 3.75            # dinding luar modul (gambar tampak depan)
RAIL = .024


# ---------------------------------------------------------------- pembantu
def quad(p, mat, dens=1.0, n=None):
    """Segiempat datar dari 4 titik 3D berurutan (CCW dilihat dari luar)."""
    p = np.asarray(p, float)
    nn = unit(np.cross(p[1] - p[0], p[3] - p[0])) if n is None else np.asarray(n, float)
    a = unit(p[1] - p[0])
    b = np.cross(nn, a)
    uv = np.stack([(p - p[0]) @ a, (p - p[0]) @ b], 1)
    T = [[0, 1, 2], [0, 2, 3]]
    return Mesh(p[T], np.broadcast_to(nn, (2, 3, 3)), uv[T], chart(), None, MID[mat], dens)


def louvre(x0, x1, z0, z1, y, side=1, pitch=.075, depth=.055, mat="louvre", axis="x", dens=.9):
    """Panel bilah horizontal menghadap +-y (axis='x') atau +-x (axis='y')."""
    n = max(2, int(round((z1 - z0) / pitch)))
    h = (z1 - z0) / n
    out = []
    c = chart()
    v = 0.0
    prof = np.array([(-depth, 1.0), (-.006, .70), (0, .67), (0, .27), (-.010, .23), (-depth, .60)])  # (keluar, fraksi tinggi)
    L = x1 - x0
    for i in range(n):
        q = np.c_[prof[:, 0], z0 + (i + prof[:, 1]) * h]
        for k in range(len(q) - 1):
            a, b = q[k], q[k + 1]
            l = np.hypot(*(b - a))
            pts = np.array([(x0, a[0], a[1]), (x1, a[0], a[1]), (x1, b[0], b[1]), (x0, b[0], b[1])])
            nn = unit(np.array([0, b[1] - a[1], -(b[0] - a[0])]) * -1)
            uv = np.array([(0, v), (L, v), (L, v - l), (0, v - l)])
            T = np.array([[0, 2, 1], [0, 3, 2]])
            m = Mesh(pts[T], np.broadcast_to(nn, (2, 3, 3)), uv[T], c, None, MID[mat], dens if k in (0, 1, 2) else dens)
            f = np.cross(m.P[0, 1] - m.P[0, 0], m.P[0, 2] - m.P[0, 0])
            if f @ nn < 0:
                m.P, m.UV = m.P[:, ::-1], m.UV[:, ::-1]
            out.append(m)
            v -= l
    m = cat(out)
    if axis == "x":
        A = np.diag([1., 1, 1]) if side > 0 else np.diag([1., -1, 1])
        return m.xf(A, (0, y, 0))
    # sumbu y: x lokal -> y mesin, keluar -> +-x
    A = np.array([[0, side, 0], [1, 0, 0], [0, 0, 1.]])
    return m.xf(A, (y, 0, 0))


def rail(pts, r=RAIL, bend=.12, mat="dark", seg=8):
    return tube(pts, r, seg, mat, bend=bend, nb=3, dens=.7)


def railing(path, h=1.0, posts=None, mid=.5, foot=.06, spacing=1.1, ends=True, r=RAIL):
    """Railing mengikuti polyline 3D di lantai: rel atas, rel tengah, tiang ber-kaki pelat."""
    P0 = np.asarray(path, float)
    out = []
    up = np.array([0, 0, h])
    top = P0 + up
    if ends:
        a = P0[0] + (P0[1] - P0[0]) * 0
        top = np.concatenate([[a + [0, 0, h * mid]], top, [P0[-1] + [0, 0, h * mid]]])
    out.append(rail(top, r))
    out.append(rail(P0 + [0, 0, h * mid], r * .85, .06))
    seg = np.linalg.norm(np.diff(P0, axis=0), axis=1)
    for i, L in enumerate(seg):
        n = max(1, int(round(L / spacing)))
        for k in range(n + (i == len(seg) - 1)):
            q = P0[i] + (P0[i + 1] - P0[i]) * k / n
            d = unit(P0[i + 1] - P0[i])
            out.append(tube([q - [0, 0, foot], q + up], r * .9, 6, "dark", dens=.6))
            F = np.stack([d, np.cross([0, 0, 1.], d), [0, 0, 1.]], 1)
            out.append(box(-.05, .05, -.012, .012, -foot - .05, .12, .003, "dark", .6).xf(F, q))
    return cat(out)


def stairs(p0, p1, y0, y1, n, white=True, w=.30, tread=.26):
    """Tangga miring di bidang xz antara p0 (atas) dan p1 (bawah); y0..y1 lebar."""
    p0, p1 = np.array(p0, float), np.array(p1, float)
    d = unit(p1 - p0)
    nn = np.array([-d[1], d[0]])
    if nn[1] < 0:
        nn = -nn
    m = "white" if white else "dark"
    out = []
    for y, s in ((y0, 1), (y1, -1)):
        e = .055 * s
        poly = np.array([p0 + nn * .06, p1 + nn * .06, p1 - nn * (w - .06), p0 - nn * (w - .06)])
        out.append(prism(poly, y, y + .016 * s, "xz", .003, mat=m))
        for a, b in ((.06, .044), (-(w - .06), -(w - .076))):
            q = np.array([p0 + nn * a, p1 + nn * a, p1 + nn * b, p0 + nn * b])
            out.append(prism(q, y, y + e, "xz", .003, mat=m, dens=.8))
    for k in range(n):
        c = p0 + (p1 - p0) * (k + .5) / n
        out.append(box(c[0] - tread / 2, c[0] + tread / 2, min(y0, y1) + .02, max(y0, y1) - .02, c[1] - .015, c[1] + .015, .004, "grate"))
        sx = np.sign(p1[0] - p0[0])
        out.append(box(c[0] + sx * tread / 2, c[0] + sx * (tread / 2 - .04), min(y0, y1) + .02, max(y0, y1) - .02, c[1] + .010, c[1] + .020, .003, "yellow"))
    return cat(out)


def loft_flat(secs, mat, dens=1.0, caps=(True, True)):
    """Loft tersekat datar antar penampang (k, n, 3) dengan titik CCW terhadap arah maju."""
    S = np.asarray(secs, float)
    out = []
    k, n = S.shape[:2]
    for j in range(n):
        jj = (j + 1) % n
        for i in range(k - 1):
            q = [S[i, j], S[i, jj], S[i + 1, jj], S[i + 1, j]]
            if np.linalg.norm(np.cross(q[1] - q[0], q[3] - q[0])) < 1e-8 and np.linalg.norm(np.cross(q[2] - q[1], q[3] - q[2])) < 1e-8:
                continue
            nn = np.cross(q[2] - q[0], q[3] - q[1])
            out.append(quad(q, mat, dens, unit(nn)))
    r = cat(out)
    ctr = S.reshape(-1, 3).mean(0)
    # pastikan normal keluar
    bad = ((r.P.mean(1) - ctr) * r.N[:, 0]).sum(1) < 0
    if bad.mean() > .5:
        r.P, r.UV = r.P[:, ::-1].copy(), r.UV[:, ::-1].copy()
        r.N = -r.N
    for e, u in ((0, -1), (k - 1, 1)):
        if caps[0 if e == 0 else 1]:
            c = S[e]
            nrm = unit(S[-1].mean(0) - S[0].mean(0)) * u
            V = c - c.mean(0)
            F = frame_from(nrm)
            pr = prism(ccw((V @ F)[:, :2]), -.01, 0, F, 0, mat=mat, dens=dens, caps=(False, True), sides=False)
            r = cat(r, pr.xf(t=c.mean(0)))
    return r


# ---------------------------------------------------------------- rangka putar
def frame():
    out = [lathe([(1.7, 3.482), (2.12, 3.482), (2.17, 3.50), (2.17, 3.60), (2.13, 3.615), (2.13, 3.64), (2.17, 3.655), (2.17, 3.76), (2.10, 3.79)],
                 (0, 0, 0), (0, 0, 1), 80, "cast")]
    out.append(bolts((0, 0, 3.482), (0, 0, -1), 2.07, 72, .024, .03))
    # deretan baut besar melingkar yang tampak seperti gigi
    th = np.arange(96) * 2 * np.pi / 96
    base = box(-.022, .022, -.03, .02, -.045, .045, .006, "cast", .5)
    out.append(cat([base.recharted().xf(rot((0, 0, 1), np.degrees(t)) @ rot((0, 0, 1), -90), (2.01 * np.cos(t), 2.01 * np.sin(t), 3.425)) for t in th]))
    # lantai dan perut miring
    y = [(-3.72, 3.80), (-3.55, 3.735), (-2.20, 3.615), (2.20, 3.615), (3.55, 3.735), (3.72, 3.80), (3.745, 3.872), (-3.745, 3.872)]
    out.append(prism(np.array(y), -7.31, 2.30, "yz", .012, mat="white", capdens=(.6, 1)))
    out.append(prism(np.array([(-2.6, 3.735), (-2.2, 3.66), (2.2, 3.66), (2.6, 3.735), (2.6, 3.872), (-2.6, 3.872)]), 2.28, 2.95, "yz", .012, mat="white"))
    # balok bawah
    for yy in (-3.0, -2.55, 2.55, 3.0):
        out.append(box(-7.0, 2.0, yy - .05, yy + .05, 3.60 if abs(yy) < 2.8 else 3.64, 3.75, .01, "dark", .5))
    # dua pasang telinga: silinder boom (bawah) dan kaki boom (atas)
    D, B = PV["boomcyl_lo"], PV["boom"]
    a = np.radians(np.linspace(-75, 62, 14))
    lug = [(-1.55, 3.86), (2.72, 3.86)] + [(D[0] + .50 * np.cos(t), D[1] + .50 * np.sin(t)) for t in a]
    lug += [(2.30, 5.02), (1.90, 5.25), (1.62, 5.60), (1.46, 6.00), (1.40, 6.35)]
    a = np.radians(np.linspace(-10, 165, 16))
    lug += [(B[0] + .47 * np.cos(t), B[1] + .47 * np.sin(t)) for t in a] + [(.25, 6.55), (-.15, 5.95), (-.90, 5.05), (-1.55, 4.55)]
    lug = np.array(lug)
    hole = [np.array([(.0, 4.35), (1.35, 4.35), (1.30, 4.75), (.95, 5.35), (.55, 5.55), (.05, 5.0)])]
    for s in (-1, 1):
        out.append(prism(lug, s * .90, s * 1.05, "xz", .02, holes=[fillet(hole[0], .12, 3)], mat="white"))
        out.append(prism(lug, s * 1.50, s * 1.68, "xz", .02, mat="white"))
        for c in (D, B):
            out.append(cyl((c[0], s * .80, c[1]), (c[0], s * 1.80, c[1]), .17, 24, "pin", .01, .8))
            for y0, y1 in ((.84, .91), (1.67, 1.75)):
                out.append(cyl((c[0], s * y0, c[1]), (c[0], s * y1, c[1]), .33, 32, "white", .012))
            out.append(bolts((c[0], s * 1.75, c[1]), (0, s, 0), .26, 10, .022, .02))
            for y in np.linspace(1.10, 1.45, 6) if c is B else ():
                out.append(cyl((c[0], s * (y - .008), c[1]), (c[0], s * (y + .008), c[1]), .22, 20, "dark", .002, .5))
    # sekat depan di antara telinga, dengan lubang akses
    q = rect(-.90, 3.87, .90, 6.52)
    hole = fillet(np.array([(-.70, 4.62), (.70, 4.62), (.78, 5.3), (.60, 5.95), (-.60, 5.95), (-.78, 5.3)]), .18, 4)
    out.append(prism(q, 1.10, 1.16, "yz", .01, holes=[hole], mat="white"))
    out.append(box(-1.5, 1.1, -.88, .88, 3.90, 3.95, .005, "grate", .6))
    out.append(quad([(-1.4, .89, 3.9), (-1.4, -.89, 3.9), (-1.4, -.89, 6.9), (-1.4, .89, 6.9)], "inside", .4))
    # isi ruang: motor ayun dan manifold
    for x, y in ((.2, -.45), (.2, .45), (-.75, -.45), (-.75, .45)):
        out.append(lathe([(0, 1.35), (.12, 1.35), (.14, 1.3), (.14, .95), (.21, .9), (.21, .45), (.27, .42), (.27, 0)][::-1], (x, y, 3.92), (0, 0, 1), 20, "cyl", .7))
    out.append(box(-1.2, -.95, -.6, .6, 5.2, 5.9, .02, "cast", .6))
    # rel pengaman depan
    out.append(tube([(2.62, -.60, 3.95), (2.62, -.60, 5.42), (2.62, .60, 5.42), (2.62, .60, 3.95)], .035, 10, "dark", bend=.18))
    out.append(tube([(2.62, -.60, 4.95), (2.62, .60, 4.95)], .028, 8, "dark"))
    out.append(box(2.45, 2.62, -.70, .70, 4.40, 4.50, .008, "white"))
    out.append(box(1.6, 2.7, -.58, .58, 3.87, 4.00, .015, "white"))
    for s in (-1, 1):
        out.append(lamp((2.66, s * .42, 4.78), (1, 0, -.15), .24, .16, .12))
    return cat(out)


def tanks():
    """Tangki oli dan kotak hidrolik di belakang kaki boom."""
    out = [box(-2.36, -.95, -1.74, .57, 7.40, 8.84, .025, "white"), box(-2.36, -.80, .60, 1.74, 7.33, 8.84, .025, "white"),
           box(-2.36, -1.42, -1.78, 1.78, 3.87, 7.42, .01, "dark", .5)]
    out.append(quad([(-1.41, 1.76, 3.9), (-1.41, -1.76, 3.9), (-1.41, -1.76, 7.3), (-1.41, 1.76, 7.3)], "inside", .4, (1, 0, 0)))
    for y in (-1.3, -.2):
        out.append(cyl((-1.7, y, 8.84), (-1.7, y, 8.93), .26, 24, "white", .015))
        out.append(bolts((-1.7, y, 8.93), (0, 0, 1), .21, 10, .018, .015))
    out.append(box(-2.2, -1.1, .75, 1.6, 8.84, 8.90, .01, "dark", .7))
    from .hydraulics import upper_lines
    out.append(upper_lines())
    return cat(out)


# ---------------------------------------------------------------- modul kabin kiri
def cab_module():
    q = np.array([(1.80, 3.872), (3.73, 3.872), (3.75, 3.90), (3.75, 6.30), (4.33, 7.27), (4.35, 7.33), (4.35, 7.36), (1.80, 7.36)])
    out = [prism(q, -2.45, 2.31, "yz", .018, mat="white")]
    F = np.array([[-1, 0, 0], [0, 0, 1], [0, 1, 0.]]).T       # baca ke belakang, dilihat dari kiri
    # huruf persis pada koordinat gambar resmi
    for p, h in GLYPHS:
        f = lambda A: np.asarray(A) * [-1, 1]
        out.append(prism(f(p), YW, YW + .004, F, 0, holes=[f(k) for k in h], mat="black", caps=(False, True)))
    # sambungan las dan engsel panel
    for x in (-2.38, 2.24):
        out.append(box(x - .02, x + .02, YW - .005, YW + .012, 3.95, 6.25, .004, "white"))
    out.append(box(-2.36, 2.22, YW - .005, YW + .010, 6.24, 6.28, .003, "white"))
    # palka membulat pada bidang miring
    n = unit(np.array([0, .97, -.58]))
    F = frame_from(n)
    out.append(prism(rect(-.28, -.18, .28, .18, .07, 4), -.004, .010, F, .004, mat="white").xf(t=(.9, 4.05, 6.80)))
    for x in (-1.9, -1.0, -.1):
        out.append(prism(circle((0, 0), .035, 12), -.004, .05, F, .006, mat="dark").xf(t=(x, 4.18, 7.02)))
    # permukaan depan: garis panel, lampu, kotak kabel
    for y in (2.6, 3.72):
        out.append(box(2.305, 2.318, y - .012, y + .012, 3.95, 7.25, .003, "white"))
    out.append(lamp((2.44, 3.35, 4.22), (1, 0, -.08), .30, .20, .14))
    out.append(box(2.30, 2.36, 3.40, 3.52, 4.6, 4.8, .008, "dark"))
    # bingkai atas
    out.append(box(-2.46, 2.86, 1.80, 4.36, 7.36, 7.46, .01, "white", .8))
    return cat(out)


def platform():
    x0, x1, y0, y1, zt = -2.45, 2.85, 1.86, 5.08, 7.83
    out = [box(x0, x1, y0, y1, zt - .035, zt, .004, "grate")]
    for xa, xb, ya, yb in ((x0, x1, y1 - .05, y1), (x1 - .05, x1, y0, y1), (x0, x0 + .05, 4.36, y1), (x0, x1, 4.36, 4.42)):
        out.append(box(xa, xb, ya, yb, 7.455, zt + .02, .008, "dark"))
    for z in (7.455, zt - .02):
        out.append(box(x0, x1, y1 - .005, y1 + .035, z, z + .03, .005, "dark"))
    for x in np.linspace(x0 + .3, x1 - .3, 6):
        q = np.array([(4.40, 7.40), (5.04, 7.47), (5.04, 7.80), (4.40, 7.80)])
        out.append(prism(q, x - .012, x + .012, "yz", .003, mat="dark", dens=.6))
    # deretan slot pada balok luar
    for x in np.arange(-2.2, 2.7, .16):
        out.append(box(x, x + .07, y1 - .002, y1 + .004, 7.56, 7.59, 0, "black", .6))
    # railing: posisi tiang sama dengan gambar resmi
    y = y1 - .01
    for a, b in ((2.38, .01), (-.08, -2.42)):
        out.append(rail([(a, y, 8.20), (a, y, 8.69), (b, y, 8.69), (b, y, 8.20), (a, y, 8.20)][:4], RAIL))
        out.append(rail([(a, y, 8.20), (b, y, 8.20)], RAIL * .9))
    for x in (2.37, 1.40, .43, -.46, -1.33, -2.20):
        out.append(tube([(x, y, 7.72), (x, y, 8.69)], RAIL * .9, 8, "dark", dens=.7))
        q = np.array([(-.055, 7.70), (.055, 7.70), (.055, 8.02), (.10, 8.19), (-.10, 8.19), (-.055, 8.02)]) + [x, 0]
        out.append(prism(q, y + .012, y + .030, "xz", .004, mat="dark"))
    out.append(railing([(2.80, 4.95, zt), (2.80, 4.42, zt)], .86, ends=False))
    out.append(railing([(2.80, 2.42, zt), (2.80, 1.92, zt), (1.2, 1.90, zt)], .86))
    out.append(railing([(-.5, 1.90, zt), (-2.40, 1.90, zt)], .86))
    # lengan lampu dan spion di sudut depan kiri: menentukan A1 dan A2
    ya, yb = OFFICIAL["A1"] - 3.78, OFFICIAL["A2"] - 3.78
    out.append(rail([(2.72, 4.70, 7.70), (2.72, 4.70, 8.22), (2.72, 5.76, 8.22)], .024))
    out.append(rail([(2.72, 5.12, 7.78), (2.72, 5.42, 7.78), (2.72, 5.76, 8.16), (2.72, 5.76, 9.05), (2.72, 5.12, 9.05), (2.72, 5.12, 7.78)], .024, .12))
    out.append(box(2.66, 2.78, 5.68, 5.84, 8.14, 8.30, .012, "dark"))
    out.append(rail([(2.72, 5.80, 8.22), (2.78, 6.44, 8.30), (2.78, 6.44, 8.72)], .024))
    out.append(rail([(2.78, 5.76, 9.02), (2.78, 6.44, 8.72)], .018))
    out.append(lamp((2.90, ya - .17, 8.90), (1, .10, -.30), .32, .22, .16))
    out.append(lamp((2.90, 5.44, 9.22), (1, .05, -.25), .32, .22, .16))
    # spion
    F = frame_from((1, -.25, 0))
    c = np.array([2.70, yb - .125, 8.52])
    out.append(prism(rect(-.12, -.22, .12, .22, .03, 3), -.05, 0, F, .01, mat="black").xf(t=c + [0, 0, .02]))
    F2 = frame_from((-1, .25, 0))
    out.append(prism(rect(-.105, -.205, .105, .205, .025, 3), 0, .004, F2, 0, mat="mirror", caps=(False, True)).xf(t=c + [-.052, .012, .02]))
    out.append(rail([(2.78, 6.44, 8.52), (2.70, yb - .14, 8.52)], .018))
    for z, a in ((8.98, 20), (8.86, -12)):
        out.append(lamp((2.62 - .4 * (a < 0), 4.62, z), (1, .5, -.35), .26, .18, .13))
    out.append(tube([(2.55, 4.66, 7.83), (2.55, 4.66, 9.0)], .028, 8, "dark"))
    # kotak listrik dan perlengkapan di belakang kabin
    out.append(box(-1.74, -1.07, 2.02, 2.72, 8.87, 9.66, .015, "dark"))
    out.append(box(-1.78, -.98, 1.98, 2.80, 7.83, 8.87, .015, "dark"))
    out.append(box(-.92, -.30, 2.05, 2.55, 7.83, 8.70, .012, "dark"))
    for x in np.linspace(-.84, -.38, 5):
        out.append(cyl((x, 2.57, 8.02), (x, 2.57, 8.52), .035, 10, "tooth", .008, .7))
    out.append(box(-2.36, -1.86, 2.05, 2.75, 7.83, 8.68, .012, "dark"))
    out.append(beacon((-1.4, 2.35, 9.66)))
    out.append(beacon((-2.05, 2.4, 8.68)))
    out.append(extinguisher((-2.15, 4.80, 7.84), .09, .55, (0, -1, 0)))
    out.append(extinguisher((2.55, 4.42, 7.84), .10, .58, (0, 1, 0)))
    out.append(box(2.68, 2.70, 4.71, 5.03, 7.95, 8.26, .003, "green"))
    for x, sx in ((2.7015, 1), (2.6785, -1)):
        out += [decal((x, 4.87, 8.185), (0, sx, 0), (0, 0, 1), .29, "exit"), decal((x, 4.87, 8.035), (0, sx, 0), (0, 0, 1), .13, "aid")]
    # lampu bawah platform
    out.append(lamp((.75, 5.14, 7.42), (0, 1, -.9), .34, .13, .12))
    out.append(lamp((.75, 5.10, 7.27), (0, 1, -.9), .34, .13, .12))
    # klakson
    for z in (7.32, 7.20):
        out.append(lathe([(.02, 0), (.022, .22), (.04, .30), (.085, .36), (.08, .36), (.03, .28)], (2.88, 4.6, z), (1, .1, 0), 16, "tooth", .7))
    return cat(out)


def cab():
    y0, y1 = 2.42, 4.45
    out = []
    slope = lambda z: 2.16 + (z - 7.84) * (2.40 - 2.16) / (9.86 - 7.84)
    side = np.array([(-.24, 7.83), (slope(7.83), 7.83), (slope(9.88), 9.88), (-.24, 9.88)])
    win1 = fillet(np.array([(1.02, 7.98), (slope(7.98) - .10, 7.98), (slope(9.76) - .10, 9.76), (1.02, 9.76)]), .05, 3)
    win2 = fillet(np.array([(.10, 8.32), (.84, 8.32), (.90, 9.66), (.05, 9.66)]), .16, 5)
    for y, s in ((y1, 1), (y0, -1)):
        out.append(prism(side, y - .06 * s, y, "xz", .01, holes=[win1, win2], mat="white"))
        for w in (win1, win2):
            m = prism(w, y - .034 * s, y - .028 * s, "xz", 0, mat="glass", sides=False)
            out.append(m)
            out.append(cat([tube(np.c_[w[:, 0], np.full(len(w), y - .010 * s), w[:, 1]], .016, 6, "rubber", closed=True, dens=.5)]))
    # pintu: celah dan gagang
    for x in (-.02, .97):
        out.append(box(x - .008, x + .008, y1 - .004, y1 + .003, 7.9, 9.82, 0, "black", .6))
    out.append(tube([(.90, y1, 8.55), (.90, y1 + .05, 8.55), (.90, y1 + .05, 8.95), (.90, y1, 8.95)], .013, 6, "dark", bend=.03))
    # kaca depan miring dalam bingkai
    n = unit(np.array([2.02, 0, -.24]))
    a = np.array([0, 1., 0])
    b = np.cross(n, a)
    if b[2] < 0:
        b = -b
    F = np.stack([a, b, n], 1)
    org = np.array([slope(7.83), 0, 7.83])
    H = np.hypot(2.05, .2436)
    fr = rect(y0, 0, y1, H)
    wd = fillet(np.array([(y0 + .13, .10), (y1 - .13, .10), (y1 - .13, H - .08), (y0 + .13, H - .08)]), .07, 4)
    out.append(prism(fr, -.06, 0, F, .012, holes=[wd], mat="white").xf(t=org))
    out.append(prism(wd, -.03, -.022, F, 0, mat="glass", sides=False).xf(t=org))
    w3 = np.c_[wd, np.full(len(wd), -.008)] @ F.T + org
    out.append(tube(w3, .018, 6, "rubber", closed=True, dens=.5))
    out.append(box(org[0] - .02, org[0] + .03, 3.70, 3.72, 7.95, 9.8, 0, "rubber", .4).dens(.6).warp(
        lambda X: np.c_[X[:, 0] + (X[:, 2] - 7.83) * .1188 - .012, X[:, 1:]]))
    # wiper jajaran genjang: motor, dua lengan, bilah karet
    wp = lambda u, v, d=.02: org + F @ np.array([u, v, d])
    for du in (0, .055):
        out.append(tube([wp(3.34 + du, .07, .03), wp(3.02 + du * .4, 1.02, .034)], .007, 7, "black", dens=1.2))
        out.append(cyl(wp(3.34 + du, .07, -.01), wp(3.34 + du, .07, .045), .017, 14, "black", .003, 1.2))
    out.append(box(-.05, .05, -.016, .016, 0, .018, .004, "black", 1.2).xf(F, wp(3.045, 1.02, .022)))
    out.append(tube([wp(3.03, .34, .012), wp(3.025, 1.72, .012)], .006, 6, "rubber", dens=1.2))
    out.append(tube([wp(3.03, .40, .022), wp(3.032, 1.02, .034), wp(3.026, 1.66, .022)], .005, 6, "black", dens=1.2))
    out.append(tube([wp(3.34, .07, .04), wp(3.12, .50, .044), wp(3.05, .98, .044)], .004, 5, "rubber"))
    # dinding belakang
    dw = rect(2.62, 7.95, 3.42, 9.72, .08, 3)
    w1, w2 = rect(2.72, 8.90, 3.32, 9.58, .08, 3), rect(2.78, 8.05, 3.26, 8.76, .08, 3)
    out.append(prism(rect(y0, 7.83, y1, 9.88), -.24, -.18, "yz", .01, holes=[w1, w2], mat="white"))
    for w in (w1, w2):
        out.append(prism(w, -.214, -.208, "yz", 0, mat="glass", sides=False))
    out.append(tube(np.c_[np.full(len(dw), -.242), dw], .010, 6, "black", closed=True, dens=.5))
    out.append(louvre(2.72, 3.32, 8.92, 9.56, -.27, -1, .11, .05, axis="y"))
    # AC di belakang kanan
    out.append(box(-.52, -.24, 3.55, 4.38, 8.35, 9.25, .02, "white"))
    out.append(box(-.535, -.515, 3.62, 4.31, 8.42, 9.18, .004, "grate"))
    out.append(box(-.42, -.24, 3.5, 4.4, 9.55, 10.02, .02, "white"))
    out.append(lamp((-.46, 4.2, 9.78), (-1, 0, -.25), .26, .18, .12))
    # atap: visor dan pelindung matahari ganda
    roof = np.array([(-.26, 9.87), (2.42, 9.87), (2.98, 10.045), (3.0, 10.06), (3.0, 10.115), (-.26, 10.115)])
    out.append(prism(roof, y0 - .02, y1 - .03, "xz", .012, mat="white"))
    out.append(box(-.24, 2.92, 2.52, 4.36, 10.13, 10.175, .01, "white"))
    out.append(box(-.04, 2.76, 2.60, 4.28, 10.235, 10.285, .008, "white"))
    for x in (.1, .9, 1.8, 2.6):
        for y in (2.75, 4.1):
            out.append(box(x - .03, x + .03, y - .03, y + .03, 10.17, 10.24, .004, "dark", .6))
    for x in (2.89, -.14):
        for y in (2.62, 4.26):
            q = np.array([(x - .10, 10.17), (x + .10, 10.17), (x + .10, 10.27), (x + .06, 10.335), (x, 10.35), (x - .06, 10.335), (x - .10, 10.27)])
            out.append(prism(q, y - .015, y + .015, "xz", .004, holes=[circle((x, 10.26), .04, 12)], mat="orange"))
    out += [beacon((2.80, 2.90, 10.175)), beacon((-.05, 3.9, 10.285))]
    for x, y, h in ((.0, 2.7, .9), (.5, 2.66, 1.1), (.3, 4.2, .6)):
        out.append(tube([(x, y, 10.285), (x, y, 10.285 + h * .55)], .006, 5, "black"))
    for y in (2.95, 3.85):
        out.append(lamp((2.93, y, 9.96), (1, 0, -.35), .26, .13, .12))
    # sirip pelindung matahari sisi kiri (posisi slat dari gambar)
    y = y1 + .07
    for k in range(14):
        z = 7.93 + k * .137
        x1 = slope(z) - .02
        q = np.array([(y - .055, z), (y + .035, z - .045), (y + .035, z - .030), (y - .055, z + .016)])
        out.append(prism(q, 1.0, x1, "yz", 0, mat="white", dens=.8))
    for x in (1.0, 1.62):
        out.append(box(x - .015, x + .015, y - .03, y + .04, 7.86, 9.84, .004, "white"))
    out.append(tube([(slope(7.86) - .02, y, 7.86), (slope(9.84) - .02, y, 9.84)], .02, 6, "white"))
    # gagang, engsel pintu, wiper ganda, slang air, debu kaca
    for z in (8.15, 8.85, 9.55):
        out.append(hinge((.985, y1 + .002, z), (0, 1, 0), .11, "white"))
    out.append(latch((.06, y1 + .002, 8.62), (0, 1, 0)))
    dst = lambda *q: org + F @ np.array(q)
    out.append(cab_.dust([dst(y0 + .13, .10, -.016), dst(y1 - .13, .10, -.016), dst(y1 - .13, H - .08, -.016), dst(y0 + .13, H - .08, -.016)], True))
    for w in (win1, win2):
        q = np.array([w[:, 0].min(), w[:, 1].min(), w[:, 0].max(), w[:, 1].max()])
        out.append(cab_.dust([(q[2], y1 - .024, q[1]), (q[0], y1 - .024, q[1]), (q[0], y1 - .024, q[3]), (q[2], y1 - .024, q[3])]))
        out.append(cab_.dust([(q[0], y0 + .024, q[1]), (q[2], y0 + .024, q[1]), (q[2], y0 + .024, q[3]), (q[0], y0 + .024, q[3])]))
    return cat(out)


# ---------------------------------------------------------------- modul mesin
def engine_modules():
    out = [box(-7.29, -2.47, -1.78, 3.40, 3.88, 7.34, 0, "inside", .3)]
    yo, yi = 3.70, 3.62
    # panel B (belakang) dan A (depan)
    B = rect(-7.31, 3.872, -4.90, 7.335)
    hb = fillet(np.array([(-7.07, 4.80), (-5.11, 4.80), (-5.11, 7.12), (-7.07, 7.12)]), .11, 4)
    out.append(prism(B, yi, yo, "xz", .012, holes=[hb], mat="white"))
    A = rect(-4.86, 3.872, -2.45, 7.335)
    ha = [rect(-4.66, 5.36, -3.74, 7.12, .13, 4), rect(-3.62, 4.72, -2.66, 7.12, .13, 4), rect(-4.66, 4.60, -3.74, 5.24, .06, 3),
          rect(-4.66, 4.18, -3.74, 4.42, .04, 3)]
    out.append(prism(A, yi, yo, "xz", .012, holes=ha, mat="white"))
    for x0, x1, z0, z1, q in ((-7.09, -5.09, 4.78, 7.14, .078), (-4.68, -3.72, 5.34, 7.14, .078), (-3.64, -2.64, 4.70, 7.14, .078),
                              (-4.68, -3.72, 4.58, 5.26, .078), (-4.68, -3.72, 4.16, 4.44, .06)):
        out.append(louvre(x0, x1, z0, z1, yi - .03, 1, q))
    for x in (-6.42, -5.76):
        out.append(box(x - .02, x + .02, yi - .04, yi + .01, 4.8, 7.12, .003, "white"))
    # tepi baut panel
    for x0, x1 in ((-7.27, -4.94), (-4.82, -2.49)):
        for x in np.linspace(x0, x1, 9):
            for z in (3.93, 7.28):
                out.append(cyl((x, yo, z), (x, yo + .012, z), .016, 6, "pin", .003, .5))
    # kotak kontrol (gambar: -2.62..-3.62)
    out.append(box(-2.97, -2.62, yo - .02, yo + .20, 4.68, 6.12, .015, "white"))
    out.append(box(-3.62, -2.62, yo - .02, yo + .24, 4.02, 4.67, .02, "white"))
    out.append(box(-2.93, -2.66, yo + .198, yo + .206, 5.78, 6.05, .002, "tooth"))
    out.append(box(-2.93, -2.66, yo + .198, yo + .206, 4.78, 5.60, .002, "tooth"))
    for r_ in range(3):
        for k in range(6):
            out.append(cyl((-2.70 - k * .038, yo + .199, 5.66 + r_ * .035), (-2.70 - k * .038, yo + .203, 5.66 + r_ * .035), .009, 6, "black", 0, .4))
    out.append(box(-3.02, -2.68, yo + .238, yo + .245, 4.20, 4.52, .002, "tooth"))
    # penyangga diagonal putih pada panel belakang atas (gambar 1081)
    q = np.array([(-7.31, 7.33), (-7.31, 6.66), (-7.10, 6.66), (-7.07, 7.10), (-5.11, 7.10), (-5.10, 6.66), (-4.90, 6.66), (-4.90, 7.33), (-5.05, 7.33),
                  (-6.44, 8.36), (-6.47, 7.51), (-6.61, 7.33)])
    out.append(prism(q, yo, yo + .05, "xz", .008, mat="white"))
    # pita atas: rangka gelap dengan bilah putih
    yt = 3.30
    for x0, x1 in ((-4.86, -2.52), (-7.29, -4.95)):
        out.append(box(x0, x1, -1.70, yt - .10, 7.34, 8.80, .01, "dark", .8))
        fr_ = rect(x0 + .05, 7.40, x1 - .04, 8.46, .02, 1)
        xs = [x0 + .16, x0 + .95, x0 + 1.03, x1 - .14]
        holes = [rect(xs[0], 7.62, xs[1], 8.36, .02, 1), rect(xs[2], 7.62, xs[3], 8.36, .02, 1)]
        out.append(prism(fr_, yt - .05, yt, "xz", .008, holes=holes, mat="dark"))
        out.append(louvre(xs[0] - .01, xs[1] + .01, 7.61, 8.37, yt - .04, 1, .075))
        out.append(louvre(xs[2] - .01, xs[3] + .01, 7.61, 8.37, yt - .04, 1, .075))
        out.append(box(x0 + .02, x1 - .02, -1.72, yt + .02, 8.46, 8.87, .012, "dark"))
        out.append(box(x0 - .01, x1 + .01, -1.74, yt + .04, 8.845, 8.875, .006, "dark"))
        for x in np.linspace(x0 + .2, x1 - .2, 4):
            out.append(box(x - .02, x + .02, yt + .02, yt + .035, 8.50, 8.84, .003, "dark"))
        out.append(box(x0 + .3, x0 + .42, yt + .02, yt + .03, 8.58, 8.74, .002, "yellow"))
        # tudung trapesium
        out.append(hood(x0, x1))
        out.append(exhaust(x0))
    out.append(box(-7.30, -2.46, 3.28, 3.72, 7.33, 7.40, .008, "dark"))
    return cat(out)


def hood(x0, x1):
    ya, yb = .52, 2.10
    st = [(x1, 8.86), (x1 - .045, 8.963), (x1 - .472, 9.295), (x1 - 1.052, 9.640), (x0, 9.640)]

    def sec(x, zt, g=0.0):
        zs = min(9.25, zt - .012)
        yt = yb - max(0, zt - 9.25) * .98
        return [(x, ya - g, 8.80), (x, yb + g, 8.80), (x, yb + g, zs + g * .5), (x, yt + g * .5, zt + g), (x, ya - g, zt + g)]
    out = [loft_flat([sec(*s) for s in st], "dark")]
    zf = lambda x: np.interp(-x, [-s[0] for s in st], [s[1] for s in st])
    for x in (x1 - .74, x1 - 1.50):
        out.append(loft_flat([sec(x + .045, zf(x + .045), .022), sec(x - .045, zf(x - .045), .022)], "dark"))
    # muka belakang terbuka
    for a, b in ((ya + .08, ya + .52), (ya + .60, ya + 1.04), (ya + 1.12, ya + 1.46)):
        top = 9.52 if b < 1.6 else 9.34
        out.append(quad([(x0 - .004, b, 8.95), (x0 - .004, a, 8.95), (x0 - .004, a, top), (x0 - .004, b, top)][::1], "inside", .5, (-1, 0, 0)))
    r = cat(out)
    return fixwind(r)


def fixwind(m):
    m = m.copy()
    m.N = np.array(m.N)
    f = np.cross(m.P[:, 1] - m.P[:, 0], m.P[:, 2] - m.P[:, 0])
    bad = (f * m.N[:, 0]).sum(1) < 0
    m.P[bad] = m.P[bad][:, ::-1]
    m.UV[bad] = m.UV[bad][:, ::-1]
    m.N[bad] = m.N[bad][:, ::-1]
    return m


def exhaust(x0):
    """Pipa buang miring dengan bibir terpotong; puncaknya = dimensi H2."""
    y, R = .30, .262
    d = unit(np.array([-.84, 0, .545]))
    q1, q2 = np.array([x0 - .555, 0, 9.945]), np.array([x0 - .235, 0, 9.15])     # bibir atas dan bawah
    e1 = np.array([0, 1., 0])
    e2 = np.cross(d, e1)
    if e2[2] < 0:
        e2 = -e2
    mid = (q1 + q2) / 2
    c0 = mid - d * 1.45
    # pusatkan sumbu: pipa menyinggung kedua bibir
    h1, h2 = (q1 - c0) @ e2, (q2 - c0) @ e2
    c0 = c0 + e2 * (h1 + h2) / 2 + [0, y, 0]
    R = min(R, abs(h1 - h2) / 2)
    nrm = unit(np.cross(q2 - q1, e1))
    th = np.linspace(0, 2 * np.pi, 33)
    out = []
    for r, fl in ((R, 1), (R - .02, -1)):
        ring = r * (np.cos(th)[:, None] * e1 + np.sin(th)[:, None] * e2)
        b = c0 + ring
        t = ((q1 - b) @ nrm) / (d @ nrm)
        X = np.stack([b, b + d * (t[:, None] * .5), b + d * t[:, None]], 0)
        N = np.stack([ring / r * fl] * 3, 0)
        UV = np.stack([np.stack([th * r, t * k], 1) for k in (0, .5, 1)], 0)
        out.append(grid(X, N, UV, "cyl" if fl > 0 else "inside"))
        if fl > 0:
            rim = X[-1]
        else:
            Z = np.stack([rim, X[-1]], 0)
            out.append(grid(Z, np.broadcast_to(nrm if nrm[0] < 0 else -nrm, Z.shape).copy(), np.stack([np.c_[th * R, th * 0], np.c_[th * R, th * 0 + .02]], 0), "pin"))
    c = c0 + d * .35
    out.append(lathe([(R + .02, -.03), (R + .02, .03)], c, d, 32, "cast", .6))
    return cat(out)


# ---------------------------------------------------------------- modul pendingin kanan
def cooler_module():
    yo = -YW
    xf = OFFICIAL["F"]
    out = []
    core = np.array([(-3.62, 3.872), (-1.80, 3.872), (-1.80, 7.35), (-3.62, 7.35)])
    out.append(prism(core, -7.31, 2.45, "yz", .01, mat="white", capdens=(.4, .4)))
    # hidung depan dengan coakan untuk silinder boom
    nose = np.array([(-3.62, 3.872), (-2.30, 3.872), (-2.30, 4.55), (-2.22, 4.85), (-2.0, 5.05), (-1.80, 5.10), (-1.80, 7.35), (-3.62, 7.35)])
    out.append(prism(nose, 2.43, xf - .02, "yz", .01, mat="white", caps=(False, False)))
    face = np.array([(yo, 3.872), (-2.30, 3.872), (-2.30, 4.55), (-2.22, 4.85), (-2.0, 5.05), (-1.80, 5.10), (-1.80, 7.35), (yo, 7.35)])
    out.append(prism(face, xf - .03, xf, "yz", .012, mat="white"))
    # pelat luar dengan bukaan kisi
    fr_x = [(2.98, 1.86), (1.72, .60), (.46, -.66), (-.80, -1.92), (-2.04, -2.42)]
    zr = [(4.10, 5.06), (5.16, 6.12), (6.22, 7.18)]
    holes, L = [], []
    for a, b in fr_x:
        for z0, z1 in zr:
            holes.append(rect(b, z0, a, z1, .02, 1))
            L.append((b, a, z0, z1))
    P1 = rect(-2.50, 3.872, xf, 7.35)
    out.append(prism(P1, yo, -3.62, "xz", .012, holes=holes, mat="white", capdens=(1, 1)))
    for x0, x1, z0, z1 in L:
        out.append(louvre(x0 - .005, x1 + .005, z0 - .005, z1 + .005, yo + .035, -1, .0745, .06))
        zc = (z0 + z1) / 2
        out.append(box(x0, x1, yo + .004, yo + .03, zc - .02, zc + .02, .003, "white"))
    # dua pintu servis
    for x0, x1 in ((-4.86, -2.54), (-7.29, -4.90)):
        c = (x0 + x1) / 2 + .10
        H = [rect(c - .76, 5.05, c - .04, 6.85, .02, 1), rect(c + .04, 5.05, c + .76, 6.85, .02, 1)]
        out.append(prism(rect(x0, 3.90, x1, 7.33), yo, -3.62, "xz", .012, holes=H, mat="white"))
        for h in H:
            out.append(louvre(h[:, 0].min() - .005, h[:, 0].max() + .005, 5.045, 6.855, yo + .035, -1, .0745, .06))
            for z in (5.65, 6.25):
                out.append(box(h[:, 0].min(), h[:, 0].max(), yo + .004, yo + .03, z - .018, z + .018, .003, "white"))
        for z in (4.3, 5.6, 6.9):
            out.append(box(x0 + .01, x0 + .06, yo - .03, yo + .005, z - .09, z + .09, .006, "dark"))
        out.append(tube([(x1 - .12, yo, 5.3), (x1 - .12, yo - .05, 5.3), (x1 - .12, yo - .05, 5.62), (x1 - .12, yo, 5.62)], .012, 6, "dark", bend=.03))
        # baut sudut kisi
        for px in (c - .82, c + .82):
            for pz in np.linspace(5.0, 6.9, 5):
                out.append(cyl((px, yo, pz), (px, yo - .012, pz), .015, 6, "pin", .003, .5))
    # lampu dan spion pada muka depan
    for z in (7.02, 4.24):
        out.append(box(xf - .01, xf + .05, -3.60, -3.10, z - .14, z + .14, .01, "white"))
        out.append(lamp((xf + .20, -3.36, z), (1, 0, -.1), .34, .20, .15))
    # tanda peringatan
    out.append(box(-6.95, -6.70, yo - .004, yo + .001, 4.15, 4.35, 0, "yellow"))
    out.append(box(-2.05, -1.9, yo - .004, yo + .001, 3.93, 4.05, 0, "yellow"))
    # kotak sensor
    out.append(box(-3.25, -2.85, yo - .20, yo + .01, 6.98, 7.22, .02, "dark"))
    # walkway terangkat di atas bagian depan
    out.append(box(-2.45, xf + .01, yo + .02, yo + .09, 7.45, 7.77, .008, "dark"))
    out.append(box(-2.45, xf + .01, -1.92, -1.85, 7.45, 7.77, .008, "dark"))
    out.append(box(xf - .06, xf + .01, yo + .02, -1.85, 7.45, 7.77, .008, "dark"))
    out.append(box(-2.45, xf, yo + .05, -1.88, 7.73, 7.77, .004, "grate"))
    for x in np.linspace(-2.2, 2.9, 6):
        for y in (yo + .12, -1.98):
            out.append(box(x - .13, x + .13, y - .07, y + .07, 7.34, 7.46, .008, "white", .8))
    out.append(railing([(-2.42, yo + .06, 7.77), (xf - .03, yo + .06, 7.77), (xf - .03, -1.90, 7.77)], .95))
    out.append(railing([(-2.42, -1.90, 7.77), (.2, -1.90, 7.77)], .95))
    # rumah saringan udara: empat kotak dengan dua tabung bundar
    for i in range(4):
        x = -2.95 - .78 * i
        out.append(box(x - .33, x + .33, -3.15, -2.35, 7.40, 8.28, .015, "dark"))
        for dx in (-.165, .165):
            out.append(lathe([(.152, -.02), (.152, .06), (.135, .085), (.05, .085), (.045, .11), (0, .11)], (x + dx, -3.15, 7.98), (0, -1, 0), 24, "tooth"))
            out.append(cyl((x + dx, -2.75, 8.28), (x + dx, -2.75, 8.42), .10, 16, "dark", .01, .6))
    # knalpot mast lampu
    out.append(cyl((-1.4, -3.45, 7.77), (-1.4, -3.45, 8.55), .13, 18, "dark", .015))
    out.append(box(-1.62, -1.18, -3.67, -3.23, 8.55, 8.72, .02, "dark"))
    out.append(beacon((-1.4, -3.45, 8.72)))
    out.append(lamp((-1.15, -3.72, 8.2), (.3, -1, -.3), .28, .18, .14))
    return cat(out)


# ---------------------------------------------------------------- counterweight
def cw_plan():
    """Denah setengah kiri->kanan pada z = 4,11 dan faktor condong per titik."""
    R = 12.6
    yc = np.linspace(3.48, 0, 15)
    rear = [(-OFFICIAL["D"] + R - np.sqrt(R * R - y * y), y) for y in yc]
    side = [(-7.31, YW), (-7.55, YW)]
    a, b, c = np.array(side[-1]), np.array([-8.02, 3.72]), np.array(rear[0])
    corner = fillet3(np.array([side[0], side[1], b, rear[0], rear[2]]), [0, .8, .5, 1.5, 0], 6)
    left = np.concatenate([corner[:-1], rear[2:]])
    full = np.concatenate([left, left[:-1][::-1] * [1, -1]])
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(full, axis=0), axis=1))]
    return full, s - s[-1] / 2


def counterweight():
    Q, s = cw_plan()
    lean = np.clip((-Q[:, 0] - 7.6) / .6, 0, 1)
    nrm = unit(np.c_[np.gradient(Q[:, 1]), -np.gradient(Q[:, 0])])
    if nrm[len(Q) // 2, 0] > 0:
        nrm = -nrm

    def ring(z, inset):
        d = inset + .17 * np.clip((z - 4.11) / 3.24, 0, 1.1) * lean
        return np.c_[Q - nrm * d[:, None] if np.ndim(d) else Q - nrm * d, np.full(len(Q), z)]
    out = []
    zs = [(4.11, 0), (5.0, 0), (6.2, 0), (7.31, 0)]
    out.append(_skin([ring(z, i) for z, i in zs], s, "white"))
    out.append(_skin([ring(7.31, 0), ring(7.35, .035)], s, "white", 1))
    out.append(_skin([ring(4.095, .012), ring(4.11, 0)], s, "white", 1))
    out.append(_skin([ring(3.74, .055), ring(4.095, .012)], s, "white"))
    out.append(_skin([ring(OFFICIAL["K"], .42), ring(3.74, .055)], s, "white"))
    # tutup atas dan bawah
    for z, i, sg in ((7.35, .035, 1), (OFFICIAL["K"], .42, -1)):
        r = ring(z, i)[:, :2]
        out.append(prism(ccw(r), z - .01, z, "xy", 0, mat="grate" if sg > 0 else "white", caps=(sg < 0, sg > 0), sides=False))
    out.append(quad([(-7.312, 3.72, 3.6), (-7.312, -3.72, 3.6), (-7.312, -3.72, 7.33), (-7.312, 3.72, 7.33)], "inside", .3, (1, 0, 0)))

    def wrap(m, off=.004):
        """(u, v, c) -> kulit belakang; u ke kanan pembaca = ke arah -y."""
        X = m.P.reshape(-1, 3)
        u, z = X[:, 0], X[:, 1]
        base = np.stack([np.interp(u, s, Q[:, i]) for i in (0, 1)], 1)
        n = unit(np.stack([np.interp(u, s, nrm[:, i]) for i in (0, 1)], 1))
        l = np.interp(u, s, lean)
        d = .17 * (z - 4.11) / 3.24 * l
        Y = base - n * (d - off - X[:, 2])[:, None]
        m = m.copy()
        m.P = np.c_[Y, z].reshape(-1, 3, 3)
        m.N = np.repeat(np.c_[n, np.zeros(len(n))].reshape(-1, 3, 3), 1, 0)
        return fixwind(m)
    out.append(wrap(text(.56, "black", .001).xf(t=(0, 4.78, 0))))
    out.append(wrap(numerals(.80, .031).xf(t=(0, 6.42, 0))))
    # garis merah miring khas Liebherr pada kedua sisi
    u0 = s[0] + .42
    for sg in (1, -1):
        for q in ([(.02, 6.42), (.24, 6.34), (.30, 5.66), (.08, 5.62)], [(.075, 5.52), (.305, 5.56), (.40, 4.36), (.145, 4.46)]):
            q = np.array(q) + [u0, 0]
            if sg < 0:
                q = q * [-1, 1]
            q = ccw(q)
            ts = np.linspace(0, 1, 9)                 # iris supaya mengikuti lengkung
            for t0, t1 in zip(ts[:-1], ts[1:]):
                L_ = lambda a, b, t: a + (b - a) * t
                w = q if abs(q[1, 0] - q[0, 0]) > abs(q[2, 0] - q[1, 0]) else np.roll(q, -1, 0)
                cell = np.array([L_(w[0], w[1], t0), L_(w[0], w[1], t1), L_(w[3], w[2], t1), L_(w[3], w[2], t0)])
                out.append(wrap(prism(ccw(cell), 0, .001, "xy", 0, mat="redtape", caps=(False, True), sides=False)))
    # garis sambungan panel
    for u in (s[0] + .92, -(s[0] + .92)):
        out.append(wrap(prism(rect(u - .006, 4.13, u + .006, 7.28), 0, .001, "xy", 0, mat="black", caps=(False, True), sides=False, dens=.6), .002))
    # papan peringatan
    for u, z, w, h in ((s[0] + 1.35, 4.52, .62, .28), (-s[0] - 1.05, 4.30, .22, .26)):
        out.append(wrap(prism(rect(u - w / 2, z - h / 2, u + w / 2, z + h / 2), 0, .002, "xy", 0, mat="white", caps=(False, True), sides=False)))
        out.append(wrap(prism(rect(u - w / 2, z - h / 2, u + w / 2, z + h / 2), 0, .003, "xy", 0, holes=[rect(u - w / 2 + .012, z - h / 2 + .012, u + w / 2 - .012, z + h / 2 - .012)],
                              mat="redtape", caps=(False, True), sides=False)))
        for k in range(3):
            zz = z + h * (.25 - .25 * k)
            out.append(wrap(prism(rect(u - w * .38, zz - .022, u + w * .38, zz + .022), 0, .003, "xy", 0, mat="redtape", caps=(False, True), sides=False)))
    # telinga angkat di dekat tepi atas
    # railing sepanjang tepi, tabung pemadam, kamera belakang
    r = ring(7.35, .12)
    idx = np.unique(np.r_[0, np.linspace(1, len(r) - 2, 22).astype(int), len(r) - 1])
    path = r[idx]
    path = np.concatenate([[(-4.92, YW - .03, 7.39)], path])
    out.append(railing(path, 1.02, spacing=1.0))
    out.append(railing([(-4.90, YW - .03, 7.39), (-2.50, YW - .03, 7.39)], 1.02))
    out.append(railing([(-7.32, -YW + .10, 7.36), (-2.55, -YW + .10, 7.36)], 1.02))
    from .fire import system
    out.append(system())
    for y, sx in ((3.0, 1), (-3.0, 1)):
        x = -7.95
        out.append(cyl((x, y, 7.36), (x, y, 9.12), .055, 18, "dark", .008, .8))
        out.append(lathe([(.057, 0), (.070, .01), (.070, .05), (.060, .06), (.060, .10), (.088, .12), (.088, .175), (.074, .20), (.03, .212), (0, .212)], (x, y, 9.05), (0, 0, 1), 22, "yellow", 1, mats=["dark"] * 5 + ["yellow"] * 4))
        out.append(lathe([(.13, 0), (.13, .014), (.075, .02), (.066, .10), (.056, .11)], (x, y, 7.355), (0, 0, 1), 22, "dark", .8))
        out.append(boltrow((x + .10, y, 7.369), (x - .10, y, 7.369), (0, 0, 1), 2, .012))
        for z in (7.62, 8.10, 8.55, 8.95):
            out.append(tube([(x + .058, y, z - .02), (x + .058, y, z + .02)], .012, 6, "black"))
        out.append(tube([(x + .064, y, 7.50), (x + .062, y, 8.3), (x + .066, y + .02, 9.0), (x + .03, y, 9.09)], .008, 6, "rubber", dens=1))
    # kamera belakang: titik terluar = dimensi D1
    d1 = -OFFICIAL["D1"]
    out.append(box(d1, d1 + .22, -.09, .09, 7.80, 7.96, .02, "dark"))
    out.append(cyl((d1 - 0, 0, 7.87), (d1 + .02, 0, 7.87), .045, 14, "black", .005))
    out.append(tube([(d1 + .14, 0, 7.80), (d1 + .30, 0, 7.52), (d1 + .42, 0, 7.36)], .03, 8, "dark", bend=.08))
    out.append(beacon((-8.05, 3.05, 7.36)))
    out.append(lamp((-7.52, YW + .16, 7.05), (0, 1, -.9), .32, .12, .12))
    out.append(lamp((-7.52, YW + .12, 6.90), (0, 1, -.9), .32, .12, .12))
    return cat(out)


def _skin(rings, s, mat, wear=None):
    X = np.stack(rings, 0)
    du, dv = np.gradient(X, axis=0), np.gradient(X, axis=1)
    N = unit(np.cross(du, dv))
    c = X.shape[1] // 2
    if N[0, c, 0] > 0:
        N = -N
    v = np.r_[0, np.cumsum(np.linalg.norm(np.diff(X[:, c], axis=0), axis=1))]
    UV = np.stack(np.meshgrid(s, v), -1)
    W = None if wear is None else np.ones(X.shape[:2]) * wear
    # normal arah z rata per pita
    m = grid(X, N, UV, mat, wear=W)
    f = np.cross(m.P[:, 1] - m.P[:, 0], m.P[:, 2] - m.P[:, 0])
    nn = (m.N * f[:, None]).sum(-1)
    if (nn < 0).mean() > .5:
        m.P, m.UV, m.N, m.W = m.P[:, ::-1], m.UV[:, ::-1], m.N[:, ::-1], m.W[:, ::-1]
    return m


def numerals(h, lw, mat="black", depth=.001):
    """Angka 9800 bergaya garis luar. Asal di tengah; bidang ab."""
    w, t, gap = h * .86, h * .27, h * .16
    r = h * .24

    def ringp(poly, d):
        """garis tepi setebal lw sepanjang kontur"""
        a, b = offset(ccw(poly), -lw / 2), offset(ccw(poly), lw / 2)
        return prism(a, 0, depth, "xy", 0, holes=[b], mat=mat, caps=(False, True), sides=False)
    x = -(4 * w + 3 * gap) / 2
    out = []
    for ch in "9800":
        X = lambda A: np.asarray(A, float) * [w, h] + [x, -h / 2]
        o = fillet(X([(0, 0), (1, 0), (1, 1), (0, 1)]), r, 6)
        tx, ty = t / w, t / h
        if ch == "0":
            out += [ringp(o, 0), ringp(fillet(X([(tx, ty * .85), (1 - tx, ty * .85), (1 - tx, 1 - ty * .85), (tx, 1 - ty * .85)]), r * .28, 3), 0)]
        elif ch == "8":
            k = .035
            o = fillet(X([(0, 0), (1, 0), (1, .47), (1 - k, .51), (1, .55), (1, 1), (0, 1), (0, .55), (k, .51), (0, .47)]),
                       [r, r, r * .5, .01, r * .5, r, r, r * .5, .01, r * .5], 5)
            out += [ringp(o, 0)]
            for z0, z1 in ((ty * .72, .5 - ty * .28), (.5 + ty * .36, 1 - ty * .72)):
                out.append(ringp(fillet(X([(tx, z0), (1 - tx, z0), (1 - tx, z1), (tx, z1)]), r * .25, 3), 0))
        else:
            # 9: badan atas dan kail bawah
            o = fillet(X([(0, 0), (1, 0), (1, 1), (0, 1), (0, .36), (1 - tx, .36), (1 - tx, ty * .85), (tx * .95, ty * .85), (tx * .95, .29), (0, .29)]),
                       [r, r, r, r, r * .8, .006, r * .25, r * .25, .006, .006], 5)
            out += [ringp(o, 0), ringp(fillet(X([(tx, .36 + ty * .72), (1 - tx, .36 + ty * .72), (1 - tx, 1 - ty * .72), (tx, 1 - ty * .72)]), r * .25, 3), 0)]
        x += w + gap
    return cat(out)


# ---------------------------------------------------------------- akses
def details():
    """Perincian luar: engsel, kunci, label, las, baut, kabel, saluran, pegangan."""
    out = []
    y = YW
    # modul kabin: las pelat, baut lantai, palka servis, label
    out += [boltrow((x, y + .002, 3.93), (x + 1.3, y + .002, 3.93), (0, 1, 0), 6, .013) for x in (-2.3, -.85, .6)]
    out.append(decal((-2.10, y + .003, 5.95), (-1, 0, 0), (0, 0, 1), .30, "keep")), out.append(decal((2.02, y + .003, 5.95), (-1, 0, 0), (0, 0, 1), .17, "warn"))
    out.append(decal((2.02, y + .003, 5.62), (-1, 0, 0), (0, 0, 1), .17, "hyd")), out.append(decal((-2.15, y + .003, 5.60), (-1, 0, 0), (0, 0, 1), .26, "plate"))
    out.append(prism(rect(.10, 4.95, .95, 5.85, .05, 4), y, y + .010, "xz", .003, mat="white"))
    for z in (5.10, 5.70):
        out.append(hinge((.085, y + .004, z), (0, 1, 0), .12, "white"))
    out += [latch((.86, y + .011, 5.40), (0, 1, 0)), decal((.52, y + .0112, 5.68), (-1, 0, 0), (0, 0, 1), .16, "nostep")]
    # muka depan modul kabin dan modul pendingin
    out += [decal((2.3165, 3.18, 6.6), (0, 1, 0), (0, 0, 1), .26, "warn"), decal((2.3165, 2.95, 5.8), (0, 1, 0), (0, 0, 1), .22, "nostep")]
    xf = OFFICIAL["F"]
    out += [decal((xf + .002, -2.75, 6.5), (0, 1, 0), (0, 0, 1), .42, "keep"), decal((xf + .002, -2.6, 5.75), (0, 1, 0), (0, 0, 1), .24, "hyd"), decal((xf + .002, -3.0, 5.75), (0, 1, 0), (0, 0, 1), .24, "warn")]
    for z in (4.02, 7.22):
        out.append(boltrow((xf + .001, -3.62, z), (xf + .001, -1.95, z), (1, 0, 0), 9, .013))
    for yy in (-3.62, -1.92):
        out.append(boltrow((xf + .001, yy, 5.3 if yy > -3 else 4.2), (xf + .001, yy, 7.05), (1, 0, 0), 7 if yy > -3 else 10, .013))
    # sisi kanan: kunci pintu, engsel, label, baut bingkai kisi, pegangan
    for x0, x1 in ((-4.86, -2.54), (-7.29, -4.90)):
        for z in (4.6, 6.0, 7.0):
            out.append(hinge((x0 + .05, -y - .002, z), (0, -1, 0), .16, "white"))
        out += [latch((x1 - .14, -y - .002, 5.0), (0, -1, 0)), latch((x1 - .14, -y - .002, 6.6), (0, -1, 0))]
        c = (x0 + x1) / 2 + .1
        out += [decal((c - .55, -y - .002, 7.08), (1, 0, 0), (0, 0, 1), .15, "hot"), decal((c - .30, -y - .002, 7.08), (1, 0, 0), (0, 0, 1), .15, "warn"), decal((c + .55, -y - .002, 4.55), (1, 0, 0), (0, 0, 1), .17, "nostep")]
        out.append(boltrow((x0 + .2, -y - .001, 3.99), (x1 - .2, -y - .001, 3.99), (0, -1, 0), 9, .013))
    for z in (4.05, 5.11, 6.17, 7.23):
        out.append(boltrow((-2.44, -y - .001, z), (xf - .06, -y - .001, z), (0, -1, 0), 26, .011, .008))
    for x in (1.79, .53, -.73, -1.98):
        out.append(grab((x, -y - .001, 6.45), (x, -y - .001, 6.85), (0, -1, 0), .06, .012, "white"))
    out.append(decal((xf - .20, -y - .002, 3.95), (1, 0, 0), (0, 0, 1), .10, "nostep"))
    # sisi kiri modul mesin: engsel, kunci, label panas
    yo = 3.70
    for x0, x1 in ((-7.31, -4.90), (-4.86, -2.45)):
        for z in (4.4, 5.8, 7.0):
            out.append(hinge((x1 - .05, yo + .002, z), (0, 1, 0), .15, "white"))
        out.append(latch((x0 + .13, yo + .002, 5.6), (0, 1, 0)))
        out += [decal((x0 + .14, yo + .003, 6.4), (-1, 0, 0), (0, 0, 1), .15, "hot"), decal((x0 + .14, yo + .003, 6.12), (-1, 0, 0), (0, 0, 1), .15, "warn")]
    out.append(decal((-2.795, yo + .2075, 5.915), (-1, 0, 0), (0, 0, 1), .24, "switch", h=.24)), out.append(decal((-2.85, yo + .2465, 4.36), (-1, 0, 0), (0, 0, 1), .28, "plate"))
    # saluran kabel dan pipa di bawah platform kabin serta sepanjang tepi bawah rumah
    for k, z in enumerate((7.40, 7.435)):
        out.append(tube([(2.2, y + .62 + .04 * k, z), (-2.3, y + .62 + .04 * k, z)], .012, 7, "rubber", dens=.8))
    for x in np.linspace(-2.2, 2.1, 9):
        out.append(box(x - .012, x + .012, y + .59, y + .69, z - .055, z + .030, .003, "zinc", .7))
    for k in range(3):
        out.append(tube([(-7.2, 3.30 - .06 * k, 3.70), (2.1, 3.30 - .06 * k, 3.70)], .018, 8, "dark", dens=.7))
    # kabel lampu sudut dan kamera, dengan pita pengikat
    out.append(tube([(2.6, 4.72, 7.86), (2.72, 5.10, 7.81), (2.72, 5.44, 7.81), (2.745, 5.755, 8.18), (2.745, 5.755, 8.85), (2.80, 5.60, 9.07)], .008, 6, "rubber", bend=.05, dens=1))
    for q in ((2.72, 5.25, 7.79), (2.735, 5.757, 8.45), (2.735, 5.757, 8.75)):
        out.append(cyl(np.array(q) - [0, 0, .010], np.array(q) + [0, 0, .010], .030, 10, "black", .002, .8))
    # tangki dan dek tengah: pengukur, tutup, pipa napas, label
    out += [decal((-.9495, -1.2, 8.3), (0, 1, 0), (0, 0, 1), .22, "oil"), decal((-.9495, -.7, 8.35), (0, 1, 0), (0, 0, 1), .16, "hot"), decal((-.9495, -.45, 8.35), (0, 1, 0), (0, 0, 1), .16, "hyd")]
    out += [cyl((-.945, -1.45, 7.75), (-.925, -1.45, 7.75), .028, 14, "zinc", .003, 1), cyl((-.945, -1.45, 8.55), (-.925, -1.45, 8.55), .028, 14, "zinc", .003, 1), tube([(-.930, -1.45, 7.77), (-.930, -1.45, 8.53)], .011, 10, "amber")]
    for y_ in (-1.45, .15):
        out.append(lathe([(.05, 0), (.05, .10), (.085, .11), (.095, .16), (.085, .23), (.04, .25), (0, .25)], (-2.15, y_, 8.84), (0, 0, 1), 20, "black", 1))
    for x_, y_ in ((-1.2, -1.55), (-2.2, .40), (-1.0, .42)):
        out.append(tube([(x_, y_, 8.84), (x_, y_, 8.93), (x_ + .16, y_, 8.93), (x_ + .16, y_, 8.84)], .016, 9, "orange", bend=.04))
    # dek mesin: baut penutup, pegangan, batang penyangga, klem pipa buang, label
    for x0, x1 in ((-4.86, -2.52), (-7.29, -4.95)):
        for yy in (-1.60, 3.20):
            out.append(boltrow((x0 + .12, yy, 8.8755), (x1 - .12, yy, 8.8755), (0, 0, 1), 11, .013))
        out.append(boltrow((x0 + .1, 3.3405, 8.66), (x1 - .1, 3.3405, 8.66), (0, 1, 0), 8, .011))
        out.append(grab((x0 + .75, 3.34, 8.64), (x0 + 1.15, 3.34, 8.64), (0, 1, 0), .06, .012))
        out += [decal((x0 + .36, 3.3405, 8.66), (-1, 0, 0), (0, 0, 1), .11, "hot"), decal((x1 - .30, 3.3405, 8.66), (-1, 0, 0), (0, 0, 1), .11, "nostep")]
        # tudung: baut rusuk, engsel, tombol tarik
        for xr in (x1 - .74, x1 - 1.50):
            out.append(boltrow((xr, 2.125, 8.92), (xr, 2.125, 9.20), (0, 1, 0), 3, .012))
        for x in np.linspace(x0 + .25, x1 - .35, 3):
            out.append(hinge((x, 2.122, 8.86), (0, 1, 0), .10, "dark", (1, 0, 0)))
    for i in range(4):
        x = -2.95 - .78 * i
        # pipa udara masuk bergelombang dari kotak saringan ke modul mesin
        out.append(bellows([(x, -2.36, 7.95), (x, -2.10, 7.95), (x, -1.96, 8.28), (x, -1.69, 8.28)], .115))
        out += [lathe([(.15, 0), (.15, .012), (.118, .02)], (x, -1.70, 8.28), (0, -1, 0), 24, "dark", .8), lathe([(.15, 0), (.15, .012), (.118, .02)], (x, -2.35, 7.95), (0, 1, 0), 24, "dark", .8)]
        out += [boltrow((x - .28, -3.1505, 7.52), (x + .28, -3.1505, 7.52), (0, -1, 0), 4, .012), decal((x, -3.1515, 7.66), (1, 0, 0), (0, 0, 1), .26, "tag")]
        for dx in (-.165, .165):
            for t in (45, 165, 285):
                q = np.array([x + dx + .148 * np.cos(np.radians(t)), -3.17, 7.98 + .148 * np.sin(np.radians(t))])
                out.append(box(q[0] - .014, q[0] + .014, q[1] - .05, q[1] + .03, q[2] - .012, q[2] + .012, .003, "zinc", .8))
    # counterweight: telinga angkat, baut pengunci besar, garis sambungan bawah
    for yy in (-2.9, 2.9):
        out.append(prism(fillet(np.array([(-7.62, 7.35), (-7.30, 7.35), (-7.36, 7.62), (-7.56, 7.62)]), .05, 3), yy * 1.14 - .03, yy * 1.14 + .03, "xz", .008, holes=[circle((-7.46, 7.52), .045, 16)], mat="orange"))
    for yy in np.linspace(-2.6, 2.6, 6):
        out.append(lathe([(.10, .012), (.10, .001), (.094, .0), (.074, .0), (.070, .006)], (-7.9, yy, 3.600), (0, 0, 1), 24, "zinc", .7))
        out.append(cyl((-7.9, yy, 3.62), (-7.9, yy, 3.601), .055, 6, "pin", .004, .8))          # terbenam: tidak mengurangi celah K
    return cat(out)


def tlatch(c, n, up=(0, 0, 1)):
    """Kait karet tarik: gagang T, badan karet, pengait baja."""
    F = frame_out(n, up)
    return cat(box(-.016, .016, -.055, .035, .004, .016, .004, "rubber", 1), box(-.030, .030, .030, .046, .003, .020, .005, "rubber", 1), box(-.022, .022, -.075, -.050, 0, .010, .003, "zinc", .8),
               box(-.022, .022, .046, .062, 0, .012, .003, "zinc", .8), cyl((-.02, -.062, .010), (.02, -.062, .010), .005, 8, "pin", .001, .6)).xf(F, c)


def eye(c, n=(0, 0, 1), r=.035, mat="orange"):
    """Baut mata pengangkat."""
    F = frame_from(n)
    t = np.linspace(0, 2 * np.pi, 18, endpoint=False)
    return cat(cyl((0, 0, 0), (0, 0, .014), r * .85, 18, mat, .003, .8), tube(np.c_[r * np.cos(t), 0 * t, .014 + r * .85 + r * np.sin(t)], r * .26, 9, mat, closed=True, dens=.8)).xf(F, c)


def precleaner(c, r=.105):
    """Topi siklon saringan udara: kipas sirip dalam mangkuk, tutup, klem."""
    m = [lathe([(r * .70, 0), (r * .70, .05), (r * .98, .06), (r, .075), (r, .16), (r * .96, .175), (r * .5, .19), (r * .18, .195), (r * .18, .215), (0, .215)], (0, 0, 0), (0, 0, 1), 30, "black", 1),
         lathe([(r * .72, .012), (r * .78, .014), (r * .78, .030), (r * .72, .032)], (0, 0, 0), (0, 0, 1), 26, "zinc", .8)]
    for k in range(20):
        a = 2 * np.pi * k / 20
        m.append(box(r * .99, r * 1.035, -.004, .004, .080, .155, .001, "black", .6).xf(rot((0, 0, 1), np.degrees(a))))
    return cat(m).xf(t=c)


def canister(c, r=.075, h=.34, mat="white"):
    """Saringan oli putar dengan kepala cor dan slang."""
    return cat(lathe([(0, -h), (r * .55, -h), (r * .95, -h + .03), (r, -h + .05), (r, -.02), (r * 1.06, -.015), (r * 1.06, 0)], (0, 0, 0), (0, 0, 1), 28, mat, 1), box(-r * 1.15, r * 1.15, -r, r, 0, .09, .015, "cast", .8),
               cyl((-r * 1.15, 0, .045), (-r * 1.5, 0, .045), .022, 8, "zinc", .003, .7), cyl((r * 1.15, 0, .045), (r * 1.5, 0, .045), .022, 8, "zinc", .003, .7), decal_cyl((0, 0, 0), r * 1.004, -40, 40, -h * .72, -h * .35, "tag", 8)).xf(t=c)


def extra():
    """Lapis perincian kedua: dek mesin, saringan, tangki, dinding, railing, pelat nomor, kabel, pipa."""
    out = []
    Zu = (0, 0, 1)
    # tutup mesin: palka berangka, baut mata, kait karet, engsel, jalur antislip, sambungan karet
    for x0, x1 in ((-4.86, -2.52), (-7.29, -4.95)):
        for ya, yb, sx in ((-1.52, -.12, 0), (2.28, 3.14, 0)):
            a, b = x0 + .16, x1 - .16
            hole = rect(a + .05, ya + .05, b - .05, yb - .05, .05, 3)
            out.append(prism(rect(a, ya, b, yb, .07, 4), 8.8745, 8.892, "xy", .005, holes=[hole], mat="dark", dens=.8))
            out.append(prism(rect(a + .055, ya + .055, b - .055, yb - .055, .045, 3), 8.8745, 8.884, "xy", .003, mat="dark", dens=.9))
            for y in np.arange(ya + .16, yb - .12, .115):                      # pelat antislip berlubang timbul
                xs = np.arange(a + .16, b - .12, .115)
                out.append(cat([lathe([(.024, 0), (.019, .006), (.011, .006), (.010, 0)], (x, y, 8.884), Zu, 10, "dark", .5) for x in xs]))
            out += [eye((x, y, 8.892), r=.030) for x in (a + .03, b - .03) for y in (ya + .03, yb - .03)]
            out += [tlatch((x, (ya if ya < 0 else yb), 8.86), (0, -1 if ya < 0 else 1, 0)) for x in np.linspace(a + .3, b - .3, 3) if ya < 0]
        for x in np.linspace(x0 + .25, x1 - .25, 4):
            out.append(tlatch((x, 3.342, 8.46), (0, 1, 0)))
        # pangkal pipa buang: flens berbaut, selimut tahan panas, pelat percik
        c, d = np.array([x0 + .74, .30, 8.90]), unit(np.array([-.84, 0, .545]))
        out.append(prism(rect(-.42, -.40, .46, .40, .06, 4), 8.8745, 8.890, "xy", .004, mat="zinc", dens=.8).xf(t=(c[0], .30, 0)))
        out.append(boltrow((c[0] - .36, -.04, 8.890), (c[0] + .40, -.04, 8.890), Zu, 7, .012)), out.append(boltrow((c[0] - .36, .64, 8.890), (c[0] + .40, .64, 8.890), Zu, 7, .012))
        for t in (.62, .98):
            p = np.array([x0 - .395, .30, 9.5475]) - d * (1.45 - t)
            out.append(lathe([(.268, -.018), (.280, -.016), (.280, .016), (.268, .018)], p, d, 36, "zinc", .8))
            F = frame_from(d)
            out.append(cyl(p + F @ [.285, -.03, 0], p + F @ [.285, .05, 0], .010, 8, "zinc", .001, .8))
        # tudung: kisi buang samping, pegangan, baut keliling
        for i in range(3):
            a = x1 - .60 - .55 * i
            zt = 9.10 + (.0 if i == 0 else .12)
            out.append(prism(rect(a - .40, 8.90, a - .02, zt, .02, 2), 2.100, 2.108, "xz", .002, holes=[rect(a - .375, 8.925, a - .045, zt - .025, .012, 2)], mat="dark", dens=.8))
            out.append(grille(a - .38, a - .04, 8.92, zt - .02, 2.101, 1, .022))
        out.append(grab((x1 - .30, 2.10, 8.99), (x1 - .50, 2.10, 8.99), (0, 1, 0), .06, .012))
    out.append(prism(rect(-4.95, -1.70, -4.86, 3.30), 8.80, 8.868, "xy", 0, mat="rubber", dens=.6))
    # saringan udara: pracleaner siklon, rusuk badan, kait, indikator, katup debu karet
    for i in range(4):
        x = -2.95 - .78 * i
        out += [precleaner((x + dx, -2.75, 8.42)) for dx in (-.165, .165)]
        for z in (7.52, 7.72, 8.16):
            out.append(prism(rect(x - .345, -3.165, x + .345, -2.335, .02, 2), z - .012, z + .012, "xy", .003, holes=[rect(x - .329, -3.149, x + .329, -2.351)], mat="dark", dens=.6))
        for dx in (-.165, .165):
            out.append(lathe([(.030, 0), (.034, -.010), (.026, -.045), (.030, -.060), (.024, -.062), (0, -.030)], (x + dx, -3.19, 7.835), Zu, 14, "rubber", 1))
        out += [cyl((x + .30, -3.152, 8.10), (x + .30, -3.20, 8.10), .016, 14, "tooth", .002, 1), cyl((x + .30, -3.20, 8.10), (x + .30, -3.215, 8.10), .018, 14, "green" if i != 2 else "red", .003, 1)]
        out += [boltrow((x + s * .31, -2.40, 7.415), (x + s * .31, -3.10, 7.415), Zu, 3, .014) for s in (-1, 1)]
    # tangki oli: palka baut mata, deret saringan balik, pipa, kaca duga, katup kuras
    out += [canister((-1.10, -1.35 + .24 * k, 8.36)).xf(t=(.32, 0, -.10)) for k in range(5)]
    out.append(box(-.955, -.70, -1.52, -.22, 8.345, 8.36, .004, "white", .8))
    out += [tube([(-.93, -1.35 + .24 * k, 8.305), (-.93, -1.35 + .24 * k, 8.10)], .016, 8, "dark", dens=.7) for k in range(5)]
    out.append(tube([(-.93, -1.42, 8.09), (-.93, -.30, 8.09)], .030, 12, "dark", dens=.7))
    out += [eye((x, y, 8.84), r=.040, mat="white") for x in (-2.28, -1.03) for y in (-1.66, .49)]
    for y in np.linspace(-1.55, .38, 5):
        out.append(prism(rect(-.004, 7.50, .008, 8.78), y - .010, y + .010, "xz", .003, mat="white", dens=.7).xf(t=(-2.36, 0, 0)))
    # akumulator nitrogen, blok katup, pengukur tekanan di depan kotak tangki
    for k in range(3):
        c = np.array([-.62, .75 + .32 * k, 7.60])
        out.append(lathe([(0, 0), (.05, 0), (.10, .03), (.115, .08), (.115, .52), (.10, .58), (.05, .62), (.03, .63), (.03, .68), (0, .68)], c, Zu, 28, "cyl", 1))
        out += [lathe([(.116, z - .018), (.122, z - .016), (.122, z + .016), (.116, z + .018)], c, Zu, 26, "zinc", .8) for z in (.14, .44)] + [decal_cyl(c, .1165, -40, 40, .22, .36, "hyd", 8)]
    out.append(box(-.80, -.48, .60, 1.55, 7.50, 7.60, .012, "cast", .8))
    # dinding kiri dan kanan modul: manik las tegak, tutup kabel, soket jump-start, lampu servis, tanda titik angkat
    for x in (-1.45, -.52, 1.05):
        out.append(bead([(x, YW + .001, 4.02), (x, YW + .001, 6.22)], .006, "white"))
    out += [bead([(-2.36, YW + .001, 4.92), (-1.47, YW + .001, 4.92)], .006, "white")]
    out += [prism(rect(1.28, 5.05, 1.88, 5.65, .05, 4), YW, YW + .012, "xz", .003, mat="white"), latch((1.36, YW + .012, 5.35), (0, 1, 0)), hinge((1.90, YW + .004, 5.51), (0, 1, 0), .10, "white"), hinge((1.90, YW + .004, 5.19), (0, 1, 0), .10, "white"), decal((1.60, YW + .0125, 5.47), (-1, 0, 0), Zu, .15, "hyd")]
    out += [box(-2.30, -2.05, YW, YW + .07, 4.95, 5.25, .012, "dark", .8), cyl((-2.175, YW + .07, 5.03), (-2.175, YW + .10, 5.03), .040, 20, "red", .004, 1), cyl((-2.175, YW + .07, 5.16), (-2.175, YW + .10, 5.16), .040, 20, "black", .004, 1)]
    # pelat nomor armada kuning seperti di foto tambang
    out += [box(-1.05, -.25, 5.10, 5.115, 7.98, 8.46, .003, "zinc", .7), decal((-.65, 5.1165, 8.22), (-1, 0, 0), Zu, .76, "num"), decal((-.65, 5.0985, 8.22), (1, 0, 0), Zu, .76, "num")]
    out += [box(3.115, 3.13, -3.30, -2.55, 7.95, 8.40, .003, "zinc", .7), decal((3.1315, -2.925, 8.175), (0, 1, 0), Zu, .72, "num")]
    # platform: pelat kaki, gerbang rantai, saluran kabel berjaring, slang air, tali
    for x in np.arange(-2.3, 2.7, .62):
        out.append(boltrow((x, 5.045, 7.832), (x + .3, 5.045, 7.832), Zu, 2, .010, .008))
    out.append(box(-2.42, 2.82, 5.055, 5.068, 7.83, 7.95, .003, "dark", .7))
    ch = np.linspace(0, 1, 26)
    for z in (8.55, 8.25):                                                      # rantai gerbang tangga
        p = np.stack([np.full(26, -2.44), 4.40 + .64 * ch, z - .10 * 4 * ch * (1 - ch)], 1)
        for k in range(25):
            a, b = p[k], p[k + 1]
            t_ = np.linspace(0, 2 * np.pi, 10, endpoint=False)
            F = frame_from(b - a) if k % 2 else frame_from(b - a) @ rot((0, 0, 1), 90)
            out.append(tube((F @ np.stack([.009 * np.cos(t_), 0 * t_, .017 * np.sin(t_)])).T + (a + b) / 2, .0028, 5, "zinc", closed=True, dens=.5))
    # rak kabel di samping modul kabin menuju tiang antena, kotak sambung
    for k in range(5):
        out.append(tube(cab_.arcpath([(-.30, 2.10 + .03 * k, 7.87), (.4, 2.02 + .03 * k, 7.868), (1.2, 1.99 + .03 * k, 7.87), (1.9, 2.03 + .03 * k, 7.868), (2.25, 2.30 + .02 * k, 7.90), (2.34, 2.40, 8.02 + .03 * k)]), .010 - .001 * (k % 3), 8, "rubber" if k != 2 else "orange", dens=.9))
    out += [box(x - .02, x + .02, 1.97, 2.18, 7.845, 7.89, .004, "zinc", .7) for x in (-.1, .5, 1.1, 1.7)]
    # counterweight: tutup lubang angkat, reflektor, kamera belakang, lampu, tulisan peringatan
    X = -OFFICIAL["D"]
    out += [box(X + .14, X + .30, -.12, .12, 7.36, 7.52, .015, "dark", .8), lathe([(.045, 0), (.045, .035), (.038, .040), (.036, .030), (0, .028)], (X + .145, 0, 7.44), (-1, 0, -.35), 22, "black", 1)]
    out += [lamp((X + .25, y, 7.62), (-1, 0, -.35), .32, .20, .14) for y in (-2.2, 2.2)]
    return cat(out)


def bellows(path, r, mat="rubber"):
    """Pipa udara karet bergelombang dengan klem baja di ujung."""
    P0 = fillet3(np.asarray(path, float), .16, 5)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P0, axis=0), axis=1))]
    n = int(s[-1] / .010)
    t = np.linspace(0, s[-1], n)
    X = np.stack([np.interp(t, s, P0[:, i]) for i in range(3)], 1)
    m = tube(X, 1.0, 20, mat, caps=False)
    # geser jari-jari per cincin: bentuk gelombang
    c = np.stack([np.interp(m.UV[:, :, 1].ravel(), t, X[:, i]) for i in range(3)], 1).reshape(m.P.shape)
    v = m.UV[:, :, 1:2]
    e = np.minimum(v, s[-1] - v)
    k = r * (1 + .075 * np.sin(v * 2 * np.pi / .042) * (e > .07))
    m.P = c + (m.P - c) * k
    m.UV[:, :, 0] *= r
    d0, d1 = unit(X[1] - X[0]), unit(X[-1] - X[-2])
    out = [m]
    for p, d in ((X[3], d0), (X[-4], d1)):
        out.append(lathe([(r * 1.01, -.012), (r * 1.05, -.010), (r * 1.05, .010), (r * 1.01, .012)], p, d, 22, "zinc", 1))
        F = frame_from(d)
        out.append(cyl(p + F @ [r * 1.06, -.02, 0], p + F @ [r * 1.06, .03, 0], .008, 8, "zinc", .001, .8))
    return cat(out)


def access():
    out = []
    # tangga putih dari platform kabin ke bordes bawah (gambar 1169)
    y0, y1 = 3.96, 4.66
    out.append(stairs((-2.52, 7.70), (-4.88, 5.28), y0, y1, 9, True, .33, .27))
    for y in (y0 + .02, y1 - .02):
        a, b = np.array([-2.46, y, 7.72]), np.array([-4.88, y, 5.30])
        up = np.array([0, 0, .93])
        out.append(rail([a + [.12, 0, .30], a + [.02, 0, .93], b + up, b + [-.05, 0, .50]], RAIL, .14))
        out.append(rail([a + [-.1, 0, .40], b + [.1, 0, .66]], RAIL * .85, .05))
        for k in (.10, .42, .74, .97):
            q = a + (b - a) * k
            out.append(tube([q - [0, 0, .10], q + up], RAIL * .9, 7, "dark", dens=.6))
            out.append(box(q[0] - .05, q[0] + .05, y - .03, y - .012, q[2] - .30, q[2] + .10, .004, "dark", .7))
    # bordes
    x0, x1, yb = -6.95, -4.88, OFFICIAL["A"] - 3.78 - .04
    out.append(box(x0, x1, 3.70, yb, 4.78, 4.83, .006, "grate"))
    out.append(prism(P_box(), 3.70, 3.99, "xz", .02, mat="white"))
    out.append(box(x0, x1, yb - .03, yb, 4.62, 4.86, .006, "dark"))
    out.append(box(-6.86, -5.05, 3.70, yb - .02, 4.30, 4.62, .02, "white"))
    for x in np.linspace(-6.7, -5.2, 5):
        out.append(cyl((x, yb - .02, 4.42), (x, yb - .005, 4.42), .022, 6, "pin", .003, .5))
    path = [(-4.95, yb - .02, 4.83), (x0 + .02, yb - .02, 4.83)]
    out.append(railing(path, .95, spacing=.62))
    for a, b in ((-5.05, -5.75), (-6.0, -6.62)):
        out.append(box(b, a, yb - .035, yb - .02, 4.98, 5.62, .003, "grate"))
    out.append(beacon((-5.6, yb + .0, 4.55)))
    # braket pemutar tangga lipat
    for y in (3.98, yb - .02):
        q = np.array([(-6.70, 4.30), (-7.10, 4.18), (-7.16, 4.45), (-7.02, 4.72), (-6.70, 4.80)])
        out.append(prism(fillet(ccw(q), .05, 3), y - .015, y + .015, "xz", .004, mat="white"))
    out.append(cyl((-6.75, 4.06, 4.62), (-6.75, 4.06, 6.3), .055, 12, "cyl", .01))
    # tangga kabin depan-kiri (bidang yz)
    xa, xb = 2.35, 2.80
    p0, p1 = np.array([2.52, 4.10]), np.array([4.32, 7.62])
    d = unit(p1 - p0)
    n = np.array([-d[1], d[0]])
    for x in (xa, xb):
        q = np.array([p0 - n * .20, p1 - n * .20, p1 + n * .02, p0 + n * .02])
        out.append(prism(q, x - .01, x + .01, "yz", .003, mat="dark"))
        for a in (-.20, .02):
            q = np.array([p0 + n * a, p1 + n * a, p1 + n * (a + .014), p0 + n * (a + .014)])
            out.append(prism(q, x - .03, x + .03, "yz", .003, mat="dark", dens=.7))
    for k in range(13):
        c = p0 + (p1 - p0) * (k + .5) / 13 - n * .09
        out.append(box(xa, xb, c[0] - .10, c[0] + .10, c[1] - .014, c[1] + .014, .004, "grate"))
    for x in (xa, xb):
        u = lambda y, z: (x, y, z)
        out.append(rail([u(1.94, 4.95), u(2.50, 4.95), u(3.90, 8.05), u(4.28, 8.66), u(4.56, 8.62), u(4.56, 8.22)], RAIL, .16))
        out.append(rail([u(2.50, 4.50), u(4.22, 8.20), u(4.56, 8.20)], RAIL * .85, .08))
        for y, z in ((2.53, 4.10), (3.17, 5.1), (3.72, 6.25), (4.27, 7.5)):
            out.append(tube([u(y, z), u(y, z + 1.22 if y > 2.6 else 4.95)], RAIL * .9, 7, "dark", dens=.6))
    out.append(box(2.31, 3.14, 1.90, 2.52, 3.90, 4.12, .01, "dark"))
    out.append(box(2.31, 3.14, 1.90, 2.52, 4.12, 4.15, .004, "grate"))
    out.append(railing([(3.10, 2.50, 4.15), (3.10, 1.93, 4.15), (2.34, 1.93, 4.15)], .80, spacing=.7))
    out.append(tube([(2.6, 4.45, 7.4), (2.45, 3.9, 6.0)], .02, 7, "tooth"))
    return cat(out)


def P_box():
    return np.array([(-7.07, 4.16), (-5.06, 4.16), (-4.93, 4.33), (-4.93, 5.05), (-5.12, 4.86), (-5.45, 4.80), (-6.7, 4.80), (-6.72, 4.70), (-7.0, 4.62), (-7.07, 4.5)])


LADDER_PIVOT = np.array([-6.97, 4.50])


def ladder():
    """Tangga akses lipat; lokal: pangkal di (0,0), membentang ke +a. Terlipat tegak saat bekerja."""
    L = 6.47
    out = []
    w0, w1 = 4.04, OFFICIAL["A"] - 3.78 - .06
    for y in (w0, w1):
        poly = np.array([(-.10, -.16), (L - .25, -.10), (L, 0.02), (L - .05, .12), (-.10, .16)])
        holes = []
        for k in range(10):
            a = .28 + k * .60
            holes += [np.array([(a, -.09), (a + .42, -.075), (a + .21, .035)]), np.array([(a + .33, .075), (a + .50, -.045), (a + .60, .07)])]
        out.append(prism(poly, y - .012, y + .012, "xz", .003, holes=[ccw(fillet(ccw(h), .02, 2)) for h in holes], mat="dark"))
        for s in (-1, 1):
            q = np.array([(-.10, s * .16), (L - .25, s * (.10 if s < 0 else .125)), (L - .25, s * (.085 if s < 0 else .11)), (-.10, s * .145)])
            out.append(prism(ccw(q), y - .035, y + .035, "xz", .003, mat="dark", dens=.7))
    n = 21
    for k in range(n):
        a = .22 + k * (L - .4) / (n - 1)
        out.append(box(a - .10, a + .10, w0 + .012, w1 - .012, -.014, .014, .004, "grate").xf(rot((0, 1, 0), 42), (0, 0, 0)).xf(
            None, (a - (a * np.cos(np.radians(42))), 0, a * np.sin(np.radians(42)))))
        c, s_ = np.cos(np.radians(42)), np.sin(np.radians(42))
        out.append(box(-.10, -.065, w0 + .012, w1 - .012, .010, .020, .003, "yellow").xf(rot((0, 1, 0), 42), (a, 0, 0)))
    for y in (w0, w1):
        h = .72
        out.append(rail([(.35, y, .15), (.35, y, .55), (.85, y, h), (L - 1.55, y, h), (L - .95, y, .50), (L - .95, y, .22), (L - 1.35, y, .28)], RAIL, .20))
        out.append(rail([(.85, y, .42), (L - 1.6, y, .42)], RAIL * .85))
        for a in (.95, 2.25, 3.55, L - 1.62):
            out.append(tube([(a, y, .10), (a, y, h)], RAIL * .9, 7, "dark", dens=.6))
            out.append(prism(np.array([(a - .09, .05), (a + .09, .05), (a + .035, .30), (a - .035, .30)]), y + .013, y + .028, "xz", .003, mat="dark", dens=.7))
    return cat(out)


def ladder_angle(lowered=False):
    """Sudut (derajat) arah pangkal->ujung dalam bidang xz."""
    if lowered:
        return -136.4                      # memenuhi dimensi E dan ujungnya tepat di atas tanah
    return np.degrees(np.arctan2(6.44, .56))


def build():
    return dict(upper=cat(frame(), tanks(), cab_module(), platform(), cab(), engine_modules(), cooler_module(), counterweight(), access(), details(), extra()),
                ladder=ladder())

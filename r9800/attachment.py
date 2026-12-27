"""Attachment backhoe: boom 11,75 m, stick 5,0 m, bucket, silinder, linkage, dan slang."""
import numpy as np

from .mesh import *
from .profiles import P
from .spec import BOOM_HW, OFFICIAL, PV, STICK_HW, Y_BOOMCYL, Y_CYL
from . import hydraulics as hyd
from .upper import lamp, louvre, numerals, quad, rail, fixwind, RAIL

XZ = np.array([[1, 0, 0], [0, 0, 1], [0, 1, 0.]]).T


def pinring(c, y, s, r, mat="pin", n=12, h=.03):
    """Tutup pin bundar berbaut di sisi s."""
    return cat(cyl((c[0], s * (y - .02), c[1]), (c[0], s * (y + h), c[1]), r, 36, mat, .012),
               bolts((c[0], s * (y + h), c[1]), (0, s, 0), r * .78, n, r * .075, .018, mat=mat),
               cyl((c[0], s * (y + h), c[1]), (c[0], s * (y + h + .012), c[1]), r * .16, 12, mat, .004, .6))


# ---------------------------------------------------------------- boom
# sisi atas dan bawah balok boom; di kaki mengikuti kontur gambar resmi, lengan mata pin dibuat terpisah
BOOM_TOP = [(12.05, 6.545), (11.674, 6.765), (7.77, 8.926), (7.438, 9.083), (7.07, 9.228), (6.663, 9.35), (6.216, 9.437), (5.729, 9.48),
            (5.377, 9.477), (4.917, 9.431), (4.503, 9.348), (4.314, 9.296), (3.975, 9.18), (3.66, 9.045), (3.418, 8.921), (2.258, 8.233),
            (1.88, 7.872), (1.64, 7.56), (1.48, 7.24)]
BOOM_BOT = [(11.90, 5.43), (11.311, 5.511), (6.83, 6.533), (6.373, 6.625), (5.882, 6.706), (5.375, 6.764), (4.867, 6.792), (4.427, 6.783),
            (4.12, 6.758), (3.561, 6.688), (3.0, 6.58), (2.45, 6.42), (2.05, 6.40), (1.70, 6.50), (1.47, 6.68)]


def boom():
    top, bot = BOOM_TOP, BOOM_BOT
    n = 60
    T, B = smooth_curve(top, n), smooth_curve(bot, n)
    mx = (T[:, 0] + B[:, 0]) / 2
    # kaki melebar menuju dua dudukan pin
    k = np.clip((4.6 - mx) / 2.6, 0, 1)
    k = k * k * (3 - 2 * k)
    hw = BOOM_HW + (1.42 - BOOM_HW) * k
    out = [girder(T, B, hw, "white", .022)]
    # mata kaki boom pada pin (dua tabung bantalan)
    p = PV["boom"]
    for s in (-1, 1):
        out.append(cyl((p[0], s * 1.075, p[1]), (p[0], s * 1.475, p[1]), .46, 40, "white", .02))
        out.append(prism(fillet(ccw(np.array([(.95, 6.30), (2.2, 6.28), (2.4, 7.9), (1.75, 7.80), (.70, 7.17)])), .1, 3), s * 1.08, s * 1.41, "xz", .02, mat="white"))
    # bukaan besar di bawah kaki, tempat slang keluar; mengikuti lengkung pelat bawah
    sB = np.r_[0, np.cumsum(np.linalg.norm(np.diff(B, axis=0), axis=1))]
    tB = unit(np.gradient(B, axis=0))
    nB = np.c_[-tB[:, 1], tB[:, 0]]
    nB = np.where(nB[:, 1:] > 0, -nB, nB)
    onb = lambda v, y, h: np.array([np.interp(v, sB, B[:, 0]) + np.interp(v, sB, nB[:, 0]) * h, y, np.interp(v, sB, B[:, 1]) + np.interp(v, sB, nB[:, 1]) * h])
    v0, v1, rc = sB[46], sB[55], .22
    V = np.r_[v0 + rc * (1 - np.cos(np.linspace(0, np.pi / 2, 6))), np.linspace(v0 + rc, v1 - rc, 8)[1:-1], v1 - rc * (1 - np.cos(np.linspace(np.pi / 2, 0, 6)))]
    e = np.minimum(V - v0, v1 - V)
    wv = .82 - rc + np.sqrt(np.maximum(rc ** 2 - np.maximum(rc - e, 0) ** 2, 0))
    X = np.array([[onb(v, -w_, .006), onb(v, w_, .006)] for v, w_ in zip(V, wv)])
    Nn = np.array([[[np.interp(v, sB, nB[:, 0]), 0, np.interp(v, sB, nB[:, 1])]] * 2 for v in V])
    out.append(grid(X, Nn, np.array([[(-w_, v), (w_, v)] for v, w_ in zip(V, wv)]), "inside"))
    ringp = [onb(v, w_, .006) for v, w_ in zip(V, wv)] + [onb(v, -w_, .006) for v, w_ in zip(V[::-1], wv[::-1])]
    out.append(tube(ringp, .026, 8, "white", closed=True))
    for y in np.linspace(-.6, .6, 9):
        out.append(tube([onb(v, y, .012) for v in np.linspace(v0 + .10, v1 - .10, 8)], .040, 8, "rubber", dens=.6))
    # garis las: seam segmen boom
    for u in ((3.975, 9.18, 4.867, 6.792), (5.729, 9.48, 6.83, 6.533), (10.35, 7.50, 10.05, 5.80)):
        for s in (-1, 1):
            out.append(tube([(u[0], s * (BOOM_HW + .001), u[1] - .02), (u[2], s * (BOOM_HW + .001), u[3] + .02)], .007, 5, "white", dens=.8))
    # hidung boom: mata pin stick
    q = PV["stick"]
    nose = np.array([(12.05, 6.545), (11.6, 6.80), (11.3, 5.52), (11.90, 5.43)])
    a = np.radians(np.linspace(-95, 95, 18))
    eye = np.concatenate([[(11.55, 6.82)], [(11.2, 5.55)], [(q[0] + .52 * np.cos(t), q[1] + .52 * np.sin(t)) for t in a]])
    out.append(prism(eye, -BOOM_HW, BOOM_HW, "xz", .02, mat="white"))
    # braket silinder stick di punggung boom
    br = P["boom_bracket"]
    c = PV["stickcyl_a"]
    for s in (-1, 1):
        for y0, y1 in ((.37, .47), (.89, BOOM_HW + .012)):
            out.append(prism(fillet(ccw(br), .02, 1), s * y0, s * y1, "xz", .012, mat="white"))
            q0 = np.array([(5.70, 9.46), (7.20, 9.79), (6.35, 9.72), (5.2, 9.47)])
        st = P["boom_strip"]
        out.append(prism(ccw(np.array([(7.31, 9.81), (7.08, 9.834), (6.36, 9.743), (5.84, 9.637), (5.19, 9.463), (4.98, 9.40), (5.3, 9.44), (5.72, 9.45), (6.3, 9.52), (6.9, 9.70)])),
                         s * .39, s * .45, "xz", .008, mat="white"))
        out.append(cyl((c[0], s * .36, c[1]), (c[0], s * .97, c[1]), .10, 20, "pin", .01, .7))
        out.append(pinring(c, BOOM_HW + .012, s, .155))
        for y in (.49, .87):
            out.append(cyl((c[0], s * (y - .02), c[1]), (c[0], s * (y + .02), c[1]), .19, 28, "white", .008, .7))
    # bos silinder boom berbentuk lonceng
    a_ = PV["boomcyl_up"]
    for s in (-1, 1):
        prof = [(.78, -.02), (.78, .012), (.765, .022), (.60, .024), (.50, .07), (.445, .16), (.42, .30), (.41, .62), (.395, .70), (.36, .745), (.30, .76), (0, .76)]
        out.append(lathe(prof, (a_[0], s * BOOM_HW, a_[1]), (0, s, 0), 48, "white", smooth=48))
        out.append(pinring(a_, BOOM_HW + .765, s, .235, n=14))
        # coakan gelap tempat pangkal silinder masuk
        d = unit(PV["boomcyl_lo"] - a_)
        F = np.stack([[0, 1, 0], np.cross([d[0], 0, d[1]], [0, 1, 0]), [d[0], 0, d[1]]], 1)
        out.append(prism(rect(-.30, -.30, .30, .30, .10, 4), .30, .425, F, .01, mat="inside", dens=.6).xf(t=(a_[0], s * Y_BOOMCYL, a_[1])))
    # angka 9800 (posisi dari render CAD: miring mengikuti punggung boom)
    for s in (1, -1):
        Fm = np.array([[-s, 0, 0], [0, 0, 1], [0, s, 0.]]).T
        m = numerals(.64, .030).xf(rot((0, 0, 1), 14.5 * s)).xf(Fm, (6.01, s * (BOOM_HW + .003), 8.31))
        out.append(fixwind(m))
    # lampu kerja ganda di sisi boom
    for s in (-1, 1):
        for dz in (0, -.23):
            cc = np.array([9.02 + dz * .12, s * (BOOM_HW + .20), 7.42 + dz])
            out.append(lamp(cc, (.75, s * .25, -.75), .24, .19, .17))
        out.append(box(8.86, 8.92, s * BOOM_HW, s * (BOOM_HW + .16), 7.10, 7.55, .008, "dark"))
    # telinga angkat oranye kecil
    for s in (-1, 1):
        for x, z in ((3.2, 7.25), (3.75, 8.75)):
            e = prism(fillet(np.array([(x - .10, z - .07), (x + .10, z - .07), (x + .05, z + .08), (x - .05, z + .08)]), .03, 2), s * 1.0, s * 1.02, "xz", .004, mat="orange")
            hw_ = np.interp(x, mx[::-1], hw[::-1])
            out.append(e.xf(t=(0, s * (hw_ - 1.0), 0)))
    # pipa, klem, blok T, dan jalur grease
    out += [hyd.boom_lines(), hyd.boom_grease()]
    top_c = smooth_curve(top, 90)
    # sangkar railing di punggung (kontur gambar 2190-2198)
    big = [(4.83, 9.93), (4.56, 9.88), (4.40, 9.80), (4.36, 9.63), (4.30, 9.48), (4.06, 9.39), (3.94, 9.47), (3.67, 9.92), (3.43, 10.33), (3.43, 10.48),
           (3.73, 10.78), (3.89, 10.89), (4.625, 11.043), (4.83, 9.93)]
    small = [(3.41, 10.38), (3.25, 10.44), (3.05, 10.33), (2.75, 9.85), (2.55, 9.32), (2.62, 9.04), (3.0, 9.0)]
    for y in (-.78, .78):
        out.append(tube([(x, y, z) for x, z in big[:-1]], .022, 8, "dark", closed=True, dens=.7))
        out.append(tube([(4.325, y, 10.98), (4.49, y, 9.86)], .020, 7, "dark", dens=.7))
        out.append(tube([(4.74, y, 10.41), (4.05, y, 10.26), (3.18, y, 9.75), (2.585, y, 9.41)], .020, 7, "dark", bend=.1, dens=.7))
        out.append(tube([(3.42, y, 10.44), (3.24, y, 10.42), (2.98, y, 10.25), (2.62, y, 9.55), (2.52, y, 9.10), hyd.P3(hyd.ontop(2.95, .205)[0], y)], .022, 8, "dark", bend=.15, dens=.7))
        for x, z0 in ((3.98, 9.40), (4.80, 9.44)):
            zt = np.interp(x, top_c[::-1, 0], top_c[::-1, 1])
            out.append(tube([(x, y, zt - .03), (x, y, zt + .22)], .024, 7, "dark", dens=.6))
    for x, z in ((4.625, 11.043), (4.83, 9.93)):
        out.append(tube([(x, -.78, z), (x, .78, z)], .022, 8, "dark", dens=.7))
    return cat(out)


# ---------------------------------------------------------------- stick
def stick():
    S = P["stick"]
    dbl = P["doubler"]
    # sudut poligon dekat pin diganti lekuk mengikuti pipi (ruang untuk hidung boom)
    i0 = int(np.argmin(np.linalg.norm(S - [12.303, 6.27], axis=1)))
    rest = [tuple(p) for p in S if not (11.2 < p[0] < 12.31 and p[1] > 5.4)]
    k = [j for j, p in enumerate(rest) if abs(p[0] - 12.473) < .01][0]
    inner = [(12.40, 6.21), (12.57, 6.23), (12.78, 6.18), (12.93, 6.06), (13.04, 5.90), (13.07, 5.70), (13.03, 5.50), (12.96, 5.38), (12.17, 4.43), (11.45, 4.83)]
    notch = np.array(rest[:k + 1] + inner + [(11.37, 4.862)] + rest[k + 1:])
    out = []
    W = STICK_HW
    # tiga pita: pipi luar, celah silinder, kotak tengah -> dua celah di ekor stick
    E, Fp = PV["stickcyl_b"], PV["bucketcyl_a"]
    keep = [p for p in notch if p[0] < 14.05]
    # potong ekor untuk pita celah
    cutp = []
    m = len(notch)
    for j in range(m):
        a, b = notch[j], notch[(j + 1) % m]
        if a[0] <= 14.05:
            cutp.append(a)
        if (a[0] - 14.05) * (b[0] - 14.05) < 0:
            t = (14.05 - a[0]) / (b[0] - a[0])
            cutp.append(a + (b - a) * t)
    cutp = np.array(cutp)
    out.append(prism(notch, -.44, .44, "xz", .018, mat="white", capdens=(.35, .35)))
    for s in (-1, 1):
        out.append(prism(cutp, s * .44, s * .90, "xz", 0, mat="white", caps=(False, False)))
        out.append(prism(notch, s * .90, s * W, "xz", .022, mat="white", capdens=(.35, 1) if s > 0 else (1, .35)))
    # pipi penguat: datar lalu meruncing ke ujung bersendok
    q = PV["stick"]
    sc = P["scoop"]
    lower = np.array([(11.586, 3.66), (11.563, 3.675), (11.591, 3.749), (11.602, 3.83), (11.595, 3.90), (11.543, 4.023), (11.45, 4.116), (11.391, 4.148),
                      (11.257, 4.175), (11.175, 4.165), (11.066, 4.116), (10.981, 4.035), (10.967, 4.043)])
    chk = np.concatenate([dbl, lower])
    H = .27
    cr0, crd = np.array([12.15, 4.342]), unit(np.array([12.15, 4.342]) - np.array([11.39, 4.791]))
    cn = np.array([crd[1], -crd[0]])
    if (np.array([11.0, 4.0]) - cr0) @ cn < 0:
        cn = -cn

    def taper(X):
        u = ((X[:, [0, 2]] - cr0) @ cn)
        k = np.clip(u / .72, 0, 1)
        f = 1 - .90 * k
        Y = X.copy()
        Y[:, 1] = np.sign(X[:, 1]) * (W - .02 + (np.abs(X[:, 1]) - W + .02) * f)
        return Y
    # bagi dua supaya lipatan di garis las tegas
    for s in (-1, 1):
        out.append(prism(dbl, s * (W - .05), s * (W + H), "xz", .025, mat="white"))
        low = np.concatenate([[(12.15, 4.342)], lower, [(11.39, 4.791)]])
        c = prism(low, s * (W - .02), s * (W + H), "xz", .015, mat="white").warp(taper)
        f = np.cross(c.P[:, 1] - c.P[:, 0], c.P[:, 2] - c.P[:, 0])
        top_ = np.abs(c.N[:, 0, 1]) > .9
        nf = unit(f)
        c.N[top_] = nf[top_][:, None]
        out.append(c)
        out.append(pinring(q, W + H, s, .26, n=14))
        out.append(cyl((q[0], s * (W + H - .02), q[1]), (q[0], s * (W + H + .012), q[1]), .335, 44, "white", .008))
    # pin silinder di ekor
    for c in (E, Fp):
        for s in (-1, 1):
            out.append(pinring(c, W + .005, s, .165))
            out.append(cyl((c[0], s * .42, c[1]), (c[0], s * (W - .02), c[1]), .10, 18, "pin", .01, .6))
            out.append(cyl((c[0], s * (W - .01), c[1]), (c[0], s * (W + .012), c[1]), .215, 32, "white", .006))
    # kaki cor stick: bantalan bucket dan rocker
    f = P["stick_foot"]
    J, Hh = PV["bucket"], PV["rocker"]
    a = np.radians(np.linspace(190, 395, 20))
    foot = np.array([(11.70, 2.60), (11.648, 2.437), (11.52, 2.13), (11.44, 1.80), (11.30, 1.66), (11.10, 1.64), (10.82, 1.62), (10.66, 1.56), (10.50, 1.44)]
                    + [(J[0] + .40 * np.cos(t), J[1] + .40 * np.sin(t)) for t in np.radians(np.linspace(215, 380, 14))][::1]
                    + [(10.28, 1.80), (10.20, 1.95), (10.05, 2.20), (10.05, 2.50)])
    for s in (-1, 1):
        out.append(prism(ccw(foot), s * .44, s * .92, "xz", .025, mat="steel"))
        out.append(prism(ccw(np.array([(11.68, 2.58), (11.52, 2.13), (11.44, 1.90), (10.9, 1.75), (10.3, 1.90), (10.1, 2.3), (10.2, 2.75)])), s * .02, s * .46, "xz", .02, mat="steel"))
    out.append(cyl((Hh[0], -.98, Hh[1]), (Hh[0], .98, Hh[1]), .11, 20, "pin", .01, .7))
    # garis las besar dan nat pelat
    for s in (-1, 1):
        out.append(tube([(13.55, s * (W + .001), 6.62), (13.42, s * (W + .001), 4.50)], .007, 5, "white", dens=.8))
    out += [hyd.stick_lines(), hyd.stick_grease()]
    # pelat aus bergaris pada muka dalam stick
    a, b = np.array([10.45, 3.24]), np.array([10.98, 4.18])
    return cat(out)


# ---------------------------------------------------------------- bucket
def bucket():
    """Bucket 47,5 m3, lebar potong 4,80 m; enam gigi."""
    HW = OFFICIAL["BUCKET"] / 2 - .115
    # kontur luar kulit pembungkus dari bibir -> perut -> punggung -> tabung torsi
    wrap = np.array([(8.183, 4.60), (7.984, 4.357), (7.659, 4.122), (7.393, 3.866), (7.181, 3.596), (7.016, 3.32), (6.893, 3.045), (6.805, 2.779), (6.748, 2.53),
                     (6.714, 2.284), (6.697, 2.059), (6.701, 1.817), (6.737, 1.612), (6.807, 1.435), (6.903, 1.284), (7.018, 1.13), (7.209, .914), (7.424, .761),
                     (7.773, .598), (8.247, .50), (8.635, .486), (8.842, .504), (9.043, .571), (9.45, .76), (9.68, .95)])
    mouth = np.array([(9.80, 1.45), (9.873, 2.114), (9.87, 2.24), (9.34, 2.885), (9.193, 3.066), (9.121, 3.191), (9.058, 3.357), (8.892, 3.71), (8.852, 3.815),
                      (8.819, 3.976), (8.816, 4.197), (8.786, 4.535), (8.60, 4.70), (8.40, 4.72)])
    side = np.concatenate([wrap, mouth])
    out = []
    n = 46
    W0 = smooth_curve(wrap, n)
    tg = unit(np.gradient(W0, axis=0))
    nr = np.c_[tg[:, 1], -tg[:, 0]]            # keluar
    ctr = np.array([8.2, 2.2])
    if ((W0 - ctr) * nr).sum(1).mean() < 0:
        nr = -nr
    TH = .085
    ys = np.linspace(-HW, HW, 13)

    def lipadv(y):
        """bibir melengkung: tengah lebih maju daripada sudut"""
        return .30 * (1 - (np.abs(y) / HW) ** 2)
    out_ = np.stack([np.c_[W0[:, 0], np.full(n, y), W0[:, 1]] for y in ys], 1)
    ld = unit(np.array([.606, .795]))
    s0 = np.linalg.norm(W0 - W0[0], axis=1)
    fall = np.clip(1 - s0 / .9, 0, 1)
    for j, y in enumerate(ys):
        a = lipadv(y) * fall
        out_[:, j, 0] += ld[0] * a
        out_[:, j, 2] += ld[1] * a
    N3 = np.c_[nr[:, 0], np.zeros(n), nr[:, 1]]
    uu = np.r_[0, np.cumsum(np.linalg.norm(np.diff(W0, axis=0), axis=1))]
    UV = np.stack(np.meshgrid(ys, uu), -1)
    out.append(grid(out_, np.repeat(N3[:, None], 13, 1), UV, "steel"))
    inn = out_ - N3[:, None] * TH
    out.append(grid(inn, np.repeat(-N3[:, None], 13, 1), UV * [-1, 1], "steel", .9))
    # tabung torsi di pangkal
    out.append(cyl((9.62, -HW, 1.22), (9.62, HW, 1.22), .30, 36, "steel", .01))
    out.append(prism(ccw(np.array([(9.05, .60), (9.70, .93), (9.95, 1.30), (9.90, 2.10), (9.80, 2.20), (9.70, 1.60), (9.40, 1.30), (9.0, .75)])), -HW, HW, "xz", .02, mat="steel", capdens=(.4, .4)))
    # pelat samping + pelat penguat
    for s in (-1, 1):
        out.append(prism(ccw(side), s * (HW - .06), s * HW, "xz", .012, mat="steel", capdens=(1, 1)))
        up = P["bk_side"]
        out.append(prism(up, s * (HW - .005), s * (HW + .045), "xz", .012, mat="steel", capdens=(.3, 1) if s > 0 else (1, .3)))
        out.append(prism(P["bk_wear"], s * (HW - .005), s * (HW + .032), "xz", .010, mat="steel", capdens=(.3, 1) if s > 0 else (1, .3)))
        ck = P["bk_cheek"]
        # pelat aus bergaris pada pipi
        lines = [((8.42, 1.70), (6.86, 1.62)), ((8.49, 2.12), (7.16, 2.10)), ((8.50, 2.62), (7.22, 2.66)), ((8.40, 3.10), (7.42, 3.14)), ((8.22, 3.55), (7.72, 3.58)),
                 ((8.20, 1.32), (7.05, 1.26))]
        for a, b in lines:
            a, b = np.array(a), np.array(b)
            d = unit(b - a)
            m = np.array([-d[1], d[0]]) * .014
            out.append(prism(ccw(np.array([a + m, b + m, b - m, a - m])), s * HW, s * (HW + .010), "xz", .003, mat="steel", caps=(False, True) if s > 0 else (True, False)))
        # logo bundar servis dan telinga
        out.append(cyl((9.36, s * (HW + .04), 1.98), (9.36, s * (HW + .055), 1.98), .20, 32, "tooth", .004))
        for t in (90, 210, 330):
            c = np.array([9.36 + .10 * np.cos(np.radians(t)), 1.98 + .10 * np.sin(np.radians(t))])
            out.append(prism(circle(c, .045, 4, t), s * (HW + .054), s * (HW + .060), "xz", 0, mat="black", caps=(False, True) if s > 0 else (True, False)))
        # pelindung tumit di sepanjang perut
        hs = [((7.83, 4.36), 36), ((7.56, 4.13), 40), ((7.32, 3.88), 45), ((7.12, 3.61), 52), ((6.95, 3.31), 60), ((6.82, 3.00), 68), ((6.72, 2.67), 76), ((6.67, 2.33), 84)]
        for c, ang in hs:
            m = prism(fillet(np.array([(-.15, -.135), (.12, -.135), (.15, -.10), (.15, .10), (.12, .135), (-.15, .135)]), .025, 2), HW - .12, HW + .075, "xz", .02, mat="steel")
            g = np.array([np.cos(np.radians(-ang)), np.sin(np.radians(-ang))])
            A = rot((0, 1, 0), -(180 - ang) * 1.0 + 0)
            m = m.xf(A, (c[0], 0, c[1]))
            out.append(m if s > 0 else m.mirror_y())
        # pemotong samping (dua per sisi) + pelindung sudut
        for q in (P["sc1"], P["sc2"]):
            out.append(prism(ccw(q), s * (HW - .05), s * (HW + .115), "xz", .025, mat="tooth", smooth=50))
    # pelat aus melintang di perut: tiga kolom di antara dua sabuk
    belts = [(-HW + .16, -1.00), (-.72, .72), (1.00, HW - .16)]
    sarc = uu
    fxy = lambda t: np.array([np.interp(t, sarc, W0[:, i]) for i in (0, 1)])
    fn = lambda t: unit(np.array([np.interp(t, sarc, nr[:, i]) for i in (0, 1)]))
    t0, t1 = 1.02, 3.95
    m = 13
    for k in range(m):
        ta = t0 + (t1 - t0) * (k + .06) / m
        tb = t0 + (t1 - t0) * (k + .94) / m
        a, b, na, nb = fxy(ta), fxy(tb), fn(ta), fn(tb)
        poly = np.array([a - na * .02, b - nb * .02, b + nb * .045, a + na * .045])
        for y0, y1 in belts:
            out.append(prism(ccw(poly), y0 + .015, y1 - .015, "xz", .010, mat="steel", dens=.9))
    for y0, y1 in ((-1.00, -.72), (.72, 1.00)):
        T = np.linspace(.9, 5.0, 26)
        X = np.stack([np.stack([np.r_[fxy(t) + fn(t) * .060, 0][[0, 2, 1]] + [0, y, 0] for y in (y0, y1)]) for t in T])
        Nn = np.stack([np.stack([np.r_[fn(t), 0][[0, 2, 1]]] * 2) for t in T])
        out.append(grid(X, Nn, np.stack(np.meshgrid([y0, y1], T), -1), "steel"))
        for y, s in ((y0, -1), (y1, 1)):
            X2 = np.stack([np.stack([np.r_[fxy(t) + fn(t) * h, 0][[0, 2, 1]] + [0, y, 0] for h in (-.02, .060)]) for t in T])
            out.append(grid(X2, np.broadcast_to([0, s, 0.], X2.shape).copy(), np.stack(np.meshgrid([0, .08], T), -1), "steel", .7))
    # telinga engsel dan rusuk di punggung
    J, K = PV["bucket"], PV["bucket_link"]
    ear = np.array([(J[0] + .38 * np.cos(t), J[1] + .38 * np.sin(t)) for t in np.radians(np.linspace(60, 235, 14))]
                   + [(9.70, .95), (9.30, .72)] + [(K[0] + .31 * np.cos(t), K[1] + .31 * np.sin(t)) for t in np.radians(np.linspace(300, 215, 4))]
                   + [(8.45, .47), (7.95, .55), (8.1, .75), (8.7, 1.25), (9.3, 1.35), (9.75, 1.85)])
    ear2 = np.array([(K[0] + .32 * np.cos(t), K[1] - .06 + .32 * np.sin(t)) for t in np.radians(np.linspace(20, -200, 14))] + [(8.2, .56), (8.5, 1.0), (9.25, 1.1), (9.35, .9)])
    for s in (-1, 1):
        for y0, y1 in ((.30, .42), (.94, 1.06)):
            out.append(prism(ccw(ear), s * y0, s * y1, "xz", .015, mat="steel"))
            for c, r in ((J, .33), (K, .26)):
                yy = y1 if y0 > .5 else y0
                q = 1 if y0 > .5 else -1
                out.append(cyl((c[0], s * (yy - .01 * q), c[1]), (c[0], s * (yy + .035 * q), c[1]), r, 32, "steel", .01, .8))
                out.append(pinring(c, yy + .03 * q if q > 0 else yy - .045, s, r * .68, h=.02 if q > 0 else .0, n=10) if q > 0 else
                           cyl((c[0], s * (yy - .05), c[1]), (c[0], s * (yy - .02), c[1]), r * .68, 24, "pin", .006, .7))
    for c in (J, K):
        for s in (-1, 1):
            out.append(cyl((c[0], s * .28, c[1]), (c[0], s * 1.08, c[1]), .17, 24, "pin", .01, .7))
    # bibir, adaptor, gigi, dan pelindung bibir
    d1 = unit(P["adapter"][2] - P["adapter"][1])
    up_ = np.array([d1[1], -d1[0]])                         # keluar (arah punggung)
    tooth_y = [-2.08, -1.25, -.42, .42, 1.25, 2.08]
    base = np.array([8.183, 4.456])
    nY = 25
    Y = np.linspace(-HW, HW, nY)
    sec = [(-.10, -.115), (.62, -.115), (.72, -.02), (.70, .035), (.60, .085), (-.10, .085)]
    X = np.zeros((nY, len(sec) + 1, 3))
    for j, y in enumerate(Y):
        a = lipadv(y)
        for i, (u, v) in enumerate(sec + sec[:1]):
            q = base + d1 * (u * 1.0 + a - .02) + up_ * v
            X[j, i] = (q[0], y, q[1])
    for i in range(len(sec)):
        A = X[:, i:i + 2]
        nn = unit(np.cross(A[1:, 0] - A[:-1, 0], A[1:, 1] - A[1:, 0]))
        nn = np.concatenate([nn, nn[-1:]])
        mid = X[:, :-1].mean(1)
        if ((A.mean(1) - mid) * nn).sum() < 0:
            nn = -nn
        uv = np.stack([np.c_[Y, np.zeros(nY)], np.c_[Y, np.linalg.norm(A[:, 1] - A[:, 0], axis=1)]], 1)
        out.append(grid(A, np.stack([nn, nn], 1), uv, "steel"))
    for y in tooth_y:
        a = lipadv(y)
        yaw = -np.degrees(np.arctan2(-2 * .30 * y / HW ** 2, 1)) * .0
        t = tooth()
        A = np.stack([[d1[0], 0, d1[1]], [0, 1, 0], [up_[0], 0, up_[1]]], 1)
        t = t.recharted().xf(A, (base[0] + d1[0] * (a + .50), y, base[1] + d1[1] * (a + .50)))
        out.append(t)
    for y in (-1.665, -.835, 0, .835, 1.665):
        a = lipadv(y)
        sh = prism(fillet(np.array([(-.22, -.155), (.20, -.155), (.30, -.05), (.30, .04), (.18, .125), (-.22, .125)]), .03, 2), -.235, .235, "xz", .03, mat="tooth")
        A = np.stack([[d1[0], 0, d1[1]], [0, 1, 0], [up_[0], 0, up_[1]]], 1)
        out.append(sh.xf(A, (base[0] + d1[0] * (a + .50), y, base[1] + d1[1] * (a + .50))))
        out.append(box(-.14, -.02, -.05, .05, .10, .19, .015, "steel").xf(A, (base[0] + d1[0] * (a + .50), y, base[1] + d1[1] * (a + .50))))
    # pelat aus dalam
    for k in range(9):
        ta, tb = 1.1 + k * .33, 1.1 + k * .33 + .31
        a, b, na, nb = fxy(ta) - fn(ta) * TH, fxy(tb) - fn(tb) * TH, fn(ta), fn(tb)
        out.append(prism(ccw(np.array([a + na * .01, b + nb * .01, b - nb * .02, a - na * .02])), -HW + .10, HW - .10, "xz", .006, mat="steel", dens=.8))
    return cat(out)


def tooth():
    """Adaptor + ujung gigi. Lokal: a maju, y lebar, c ke arah punggung."""
    out = [prism(fillet(np.array([(-.52, -.18), (.10, -.19), (.34, -.13), (.34, .11), (.10, .17), (-.52, .17), (-.60, .10), (-.60, -.10)]), .03, 2), -.165, .165, "xz", .03, mat="tooth"),
           cyl((.20, -.185, -.01), (.20, .185, -.01), .055, 14, "pin", .008)]
    # ujung meruncing dengan alur
    st = [(.24, .175, -.165, .145), (.36, .18, -.165, .145), (.55, .165, -.140, .105), (.75, .145, -.105, .060), (.93, .125, -.070, .022), (1.02, .115, -.050, .0), (1.045, .105, -.035, -.012)]
    X = []
    for a, w, z0, z1 in st:
        b = min(.03, (z1 - z0) * .3)
        g = .022 if .5 < a < 1.0 else 0
        X.append([(a, -w, z0 + b), (a, -w + b, z0), (a, w - b, z0), (a, w, z0 + b), (a, w, z1 - b), (a, w - b, z1), (a, w * .35, z1), (a, 0, z1 - g), (a, -w * .35, z1), (a, -w + b, z1),
                  (a, -w, z1 - b)])
    X = np.array(X)
    X = np.concatenate([X, X[:, :1]], 1)
    du, dv = np.gradient(X, axis=0), np.gradient(X, axis=1)
    m = surfauto(X, "tooth")
    out.append(m)
    e = X[-1, :-1]
    out.append(fixwind(quadfan(e, (1, 0, 0), "tooth")))
    out.append(fixwind(quadfan(X[0, :-1], (-1, 0, 0), "tooth")))
    return cat(out)


def quadfan(E, n, mat):
    c = E.mean(0)
    F = frame_from(n)
    A, B = E, np.roll(E, -1, 0)
    Pn = np.stack([np.broadcast_to(c, A.shape), A, B], 1)
    return Mesh(Pn, np.broadcast_to(np.asarray(n, float), Pn.shape), (Pn - c) @ F[:, :2], chart(), None, MID[mat])


def surfauto(X, mat, dens=1.0):
    """Loft faset dengan normal per-pita dihaluskan sepanjang arah maju."""
    ctr = X[:, :-1].mean(1)
    out = []
    lu = np.r_[0, np.cumsum(np.linalg.norm(np.diff(ctr, axis=0), axis=1))]
    v = np.r_[0, np.cumsum(np.linalg.norm(np.diff(X.mean(0), axis=0), axis=1))]
    c = chart()
    for j in range(X.shape[1] - 1):
        A = X[:, j:j + 2]
        t = np.gradient(A.mean(1), axis=0)
        nn = unit(np.cross(t, A[:, 1] - A[:, 0]))
        if ((A.mean(1) - ctr) * nn).sum() < 0:
            nn = -nn
        uv = np.stack([np.c_[lu, np.full(len(lu), v[j])], np.c_[lu, np.full(len(lu), v[j + 1])]], 1)
        m = grid(A, np.stack([nn, nn], 1), uv, mat, dens)
        m.C[:] = c
        out.append(m)
    return cat(out)


# ---------------------------------------------------------------- linkage
def rocker():
    out = []
    R = P["rocker"]
    H, L, G = PV["rocker"], PV["link"], PV["bucketcyl_b"]
    holes = [fillet(np.array([(10.86, .62), (11.10, .70), (11.18, 1.10), (11.05, 1.18)]), .06, 4), fillet(np.array([(11.12, 1.32), (11.24, 1.30), (11.27, 1.52), (11.20, 1.55)]), .04, 3)]
    for s in (-1, 1):
        for y0, y1 in ((.93, 1.02), (.34, .43)):
            out.append(prism(ccw(R), s * y0, s * y1, "xz", .014, holes=holes, mat="steel", smooth=45))
            yy, q = (y1, 1) if y0 > .5 else (y0, -1)
            for c, r in ((H, .20), (L, .17), (G, .17)):
                if q > 0:
                    out.append(pinring(c, yy + .012, s, r * .8, n=10))
                out.append(cyl((c[0], s * (yy - .01 * q), c[1]), (c[0], s * (yy + .02 * q), c[1]), r, 28, "steel", .006, .8))
        for c in (L, G):
            out.append(cyl((c[0], s * .33, c[1]), (c[0], s * 1.02, c[1]), .10, 18, "pin", .008, .7))
        out.append(box(10.98, 11.10, s * .42, s * .94, 1.22, 1.30, .01, "steel", .7))
    return cat(out)


def link():
    out = []
    L, K = PV["link"], PV["bucket_link"]
    d = unit(K - L)
    n = np.array([-d[1], d[0]])
    LL = np.linalg.norm(K - L)
    a1 = [(L + .19 * (np.cos(t) * d + np.sin(t) * n)) for t in np.radians(np.linspace(110, 250, 9))]
    a2 = [(K + .25 * (np.cos(t) * d + np.sin(t) * n)) for t in np.radians(np.linspace(-110, 110, 12))]
    poly = np.array(a1 + [L + d * .35 - n * .13, K - d * .45 - n * .15] + a2 + [K - d * .45 + n * .15, L + d * .35 + n * .13])
    for s in (-1, 1):
        out.append(prism(ccw(poly), s * .49, s * .87, "xz", .03, mat="steel"))
    return cat(out)


# ---------------------------------------------------------------- silinder
def cylinder(length, L, r, rod, gr, ports, eye=.24, ew=.30, n=40):
    """Barrel (lokal +x dari pin pangkal) dan rod (lokal +x dari pin ujung menuju pangkal)."""
    ax = (1, 0, 0)
    e0 = cyl((0, -ew / 2, 0), (0, ew / 2, 0), eye, 32, "cyl", .015, .8)
    body = [(0, .0), (r * .9, 0), (r, .03), (r, L - .55), (gr * .93, L - .49), (gr * .96, L - .30), (gr * .90, L - .285), (gr * .90, L - .265), (gr, L - .255), (gr, L - .16),
            (gr * .92, L - .15), (gr * .92, L - .13), (gr, L - .12), (gr, L - .015), (gr * .95, L), (rod + .02, L), (rod + .018, L + .02), (rod, L + .02)]
    b = [e0, lathe([(a, h + eye * .55 if h < .1 else h) for a, h in body], (0, 0, 0), ax, n, "cyl", smooth=35)]
    b.append(bolts((L + .0, 0, 0), ax, gr * .80, 20, .024, .025))
    b.append(ports)
    rl = length - .30
    a = [cyl((0, -ew / 2, 0), (0, ew / 2, 0), eye * .92, 32, "steel", .015, .8), lathe([(rod * 1.25, eye * .55), (rod * 1.25, eye + .07), (rod * 1.02, eye + .10)], (0, 0, 0), ax, n, "steel"),
         lathe([(rod, eye * .5), (rod, rl)], (0, 0, 0), ax, n, "chrome", 1.0)]
    return cat(b), cat(a)


CYL = dict(  # panjang pose gambar, panjang barrel, jari-jari barrel/rod/gland, y, jari-jari mata
    boomcyl=dict(a="boomcyl_up", b="boomcyl_lo", L=4.62, r=.294, rod=.142, gr=.372, y=Y_BOOMCYL, eye=.31, ew=.40),
    stickcyl=dict(a="stickcyl_a", b="stickcyl_b", L=4.36, r=.222, rod=.125, gr=.272, y=Y_CYL, eye=.22, ew=.36),
    bucketcyl=dict(a="bucketcyl_a", b="bucketcyl_b", L=3.55, r=.212, rod=.122, gr=.262, y=Y_CYL, eye=.21, ew=.36))


def cylinders():
    out = {}
    for n, c in CYL.items():
        L = np.linalg.norm(PV[c["b"]] - PV[c["a"]])
        b, r = cylinder(min(L - .02, c["L"] + 3.4 if n == "boomcyl" else L), c["L"], c["r"], c["rod"], c["gr"], hyd.barrel_ports(n, c["L"], c["r"], c["gr"]), eye=c["eye"], ew=c["ew"])
        out[n] = (b, r)
    return out

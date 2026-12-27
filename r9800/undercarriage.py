"""Undercarriage: rangka sisi, roller, idler, sprocket, final drive, pelat track."""
import numpy as np

from .mesh import *
from .profiles import GLYPHS, P
from .spec import OFFICIAL, PAD_N, TRACK_Y

ZC = 1.407          # tinggi sumbu idler / sprocket (memenuhi L, U dan P sekaligus)
XC = OFFICIAL["L"] / 2
H_OUT = 0.168       # muka luar pad dari bidang pin


def text(height, mat="black", depth=.004, dens=1.0, glyphs=None):
    """Tulisan LIEBHERR; asal di tengah, arah baca +a, tegak +b (bidang ab, ekstrusi c)."""
    out = []
    allp = np.concatenate([p for p, _ in GLYPHS])
    x0, x1, z0, z1 = allp[:, 0].min(), allp[:, 0].max(), allp[:, 1].min(), allp[:, 1].max()
    s = height / (z1 - z0)
    f = lambda q: (np.asarray(q) - [(x0 + x1) / 2, (z0 + z1) / 2]) * [-s, s]
    for p, h in GLYPHS:
        out.append(prism(f(p), 0, depth, "xy", 0, holes=[f(q) for q in h], mat=mat, dens=dens, caps=(False, True)))
    return cat(out)


# ---------------------------------------------------------------- lintasan track
def track_path():
    """Titik pin poligon tertutup, N pin berjarak sama. Urut maju di bawah menuju depan, lalu ke atas."""
    zb = H_OUT
    zt = OFFICIAL["P"] - H_OUT
    r = ZC - zb
    a = np.linspace(-90, 90, 181)
    # idler depan: busur dari bawah sampai titik singgung ke roller depan atas
    top_f, top_r = np.array([1.86, zt]), np.array([-1.72, zt])

    def tang(c, p, side):
        d = p - c
        L = np.hypot(*d)
        base = np.degrees(np.arctan2(d[1], d[0]))
        return base - side * np.degrees(np.arccos(r / L))

    def build(cf, cr):
        af, ar = tang(cf, top_f, 1), tang(cr, top_r, -1)
        A = np.radians(np.linspace(-90, af, 120))
        B = np.radians(np.linspace(ar, 270, 120))
        return np.concatenate([[[cr[0], zb]], cf + r * np.c_[np.cos(A), np.sin(A)], [top_f, top_r],
                               cr + r * np.c_[np.cos(B), np.sin(B)]])
    return build(np.array([XC, ZC]), np.array([-XC, ZC])), r


def pins():
    """Cari pitch p sehingga N tali busur sama panjang menutup lintasan."""
    path, _ = track_path()
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
    f = lambda t: np.stack([np.interp(t % s[-1], s, path[:, i]) for i in (0, 1)], -1)
    lo, hi = .5, .7
    for _ in range(50):
        p = (lo + hi) / 2
        t = 0.0
        for _k in range(PAD_N):
            q = f(t)
            a, b = t + .8 * p, t + 1.3 * p
            for _j in range(40):
                m = (a + b) / 2
                if np.hypot(*(f(m) - q)) < p:
                    a = m
                else:
                    b = m
            t = (a + b) / 2
        if t < s[-1]:
            lo = p
        else:
            hi = p
    t, T = 0.0, []
    for _k in range(PAD_N):
        T.append(t)
        q = f(t)
        a, b = t + .8 * p, t + 1.3 * p
        for _j in range(40):
            m = (a + b) / 2
            if np.hypot(*(f(m) - q)) < p:
                a = m
            else:
                b = m
        t = (a + b) / 2
    return f(np.array(T)), p


# ---------------------------------------------------------------- satu pad
def pad(pitch):
    """Pad cor dual-pin. Lokal: a = arah jalan, y = lebar, c = keluar. Pin di a = +-pitch/2."""
    W = OFFICIAL["N"]
    y0 = -W / 2
    b = .165                     # setengah badan
    g = .014
    tip = pitch - b - g          # ujung jari
    up = [(.215, .345), (.765, 1.025), (1.235, 1.63)]      # jari depan (y dari sisi dalam)
    dn = [(0, .195), (.365, .635), (1.045, 1.215)]         # jari belakang
    r = .035
    pts, rad = [], []

    def go(a, y, q=r):
        pts.append((a, y + y0))
        rad.append(q)
    go(-tip, dn[0][0], .02)
    go(b, 0, .02)
    for i, (p0, p1) in enumerate(up):
        last = p1 >= W - 1e-6
        go(b, p0, .05)
        go(tip, p0)
        go(tip, p1, .02 if last else r)
        if not last:
            go(b, p1, .05)
    # tepi luar bertakik kecil
    go(.06, W, .02), go(.06, W - .06, .012), go(-.045, W - .06, .012), go(-.045, W, .02)
    go(-b, W, .02)
    for p0, p1 in dn[::-1]:
        go(-b, p1, .05)
        go(-tip, p1)
        if p0 > 0:
            go(-tip, p0)
            go(-b, p0, .05)
    poly = fillet(np.array(pts), rad, 3)
    F = np.array([[1, 0, 0], [0, 1, 0], [0, 0, 1.]]).T
    top = prism(poly, .045, H_OUT, F, .030, mat="padsteel", capdens=(.45, 1), smooth=50)

    # ujung luar/dalam pad melandai seperti cor aslinya
    def droop(X):
        e = np.maximum(np.abs(X[:, 1]) - (W / 2 - .17), 0) / .17
        X = X.copy()
        f = np.maximum(np.abs(X[:, 0]) - .15, 0) / .28     # ujung jari melandai supaya bisa menekuk di roda
        X[:, 2] -= np.where(X[:, 2] > .06, .024 * e ** 1.5 + .066 * f ** 2, 0)
        return X
    out = [top]
    # rumah pin di tiap jari
    for a, rng in ((pitch / 2, up), (-pitch / 2, dn)):
        for p0, p1 in rng:
            p0, p1 = max(p0 + .006, .012), min(p1 - .006, W - .012)
            out.append(cyl((a, p0 + y0, -.004), (a, p1 + y0, -.004), .098, 14, "padsteel", .02, .6))
    # jalur roller dan pengarah tengah
    for s in (-1, 1):
        q = np.array([(-.27, .06), (.27, .06), (.27, -.085), (.2, -.115), (-.2, -.115), (-.27, -.085)])
        out.append(prism(fillet(ccw(q), .02, 2), s * .20, s * .43, "xz", .015, mat="padsteel", dens=.8))
        out.append(prism(rect(-.16, -.03, .16, .06, .02, 2), s * .44, s * .73, "xz", .02, mat="padsteel", dens=.6))
        out.append(prism(rect(-.115, -.17, .115, .05, .04, 3), s * .455, s * .52, "xz", .02, mat="padsteel", dens=.6))
        # ujung pin dan mur
        for a in (-pitch / 2, pitch / 2):
            out.append(cyl((a, s * .798, -.004), (a, s * .809, -.004), .046, 10, "pin", .008, .7))
            out.append(cyl((a, s * .808, -.004), (a, s * .8145, -.004), .028, 6, "pin", .004, .7))
    # tulisan cor timbul, sejajar arah jalan
    for s, dr in ((1, 1), (-1, -1)):
        t = text(.052, "padsteel", .008, .9).xf(rot((0, 0, 1), 0 if s > 0 else 180))
        out.append(t.xf(np.diag([.68, 1, 1]), (0, s * (W / 2 - .225), H_OUT - .001)))
    return cat(out).warp(droop)


def pad_frames():
    """Matriks 3x3 dan posisi tiap pad dalam koordinat mesin (x, y=0, z)."""
    Q, p = pins()
    out = []
    for i in range(PAD_N):
        a, b = Q[i], Q[(i + 1) % PAD_N]
        t = unit(b - a)
        n = np.array([t[1], -t[0]])     # keluar lintasan
        A = np.stack([[t[0], 0, t[1]], [0, 1, 0], [n[0], 0, n[1]]], 1)
        if np.linalg.det(A) < 0:
            A[:, 1] *= -1
        m = (a + b) / 2
        out.append((A, np.array([m[0], 0, m[1]])))
    return out, p


# ---------------------------------------------------------------- roda dan rangka
def wheel(prof, c, y0, seg, mat="cast", **k):
    return lathe(prof, (c[0], y0, c[1]), (0, 1, 0), seg, mat, **k)


def sprocket(pitch):
    n = 13
    rp = pitch / 2 / np.sin(np.pi / n)
    pts = []
    for k in range(n):
        a = 2 * np.pi * (k + .5) / n
        for da, rr in ((-.155, rp - .165), (-.095, rp + .01), (-.05, rp + .075), (.05, rp + .075), (.095, rp + .01), (.155, rp - .165)):
            pts.append((rr * np.cos(a + da), rr * np.sin(a + da)))
    poly = fillet(np.array(pts), .03, 2)
    c = np.array([-XC, ZC])
    out = []
    for s in (-1, 1):
        out.append(prism(poly + c, s * .52, s * .60, "xz", .015, holes=[circle(c, .74, 40)], mat="cast", dens=.8))
    out.append(wheel([(.80, -.5), (.80, .5)], c, 0, 40, dens=.4))
    for s in (-1, 1):
        out.append(bolts((c[0], s * .60, c[1]), (0, s, 0), .86, 26, .026, .026))
    return cat(out)


def final_drive():
    """Drum planet luar dengan tepi berlekuk, baut, dan tulisan cor."""
    c = np.array([-XC + .02, ZC])
    out = [wheel([(.86, 0), (.86, .04), (.74, .05), (.735, .30), (.74, .31), (.74, .40), (.725, .415), (0, .415)], c, .36, 64, "ugrey")]
    n = 24
    pts = []
    for k in range(n):
        a = 2 * np.pi * k / n
        for da, rr in ((-.5, .725), (-.33, .725), (-.24, .665), (-.1, .628), (.1, .628), (.24, .665), (.33, .725)):
            t = a + da * 2 * np.pi / n
            pts.append((c[0] + rr * np.cos(t), c[1] + rr * np.sin(t)))
    out.append(prism(np.array(pts), .772, .855, "xz", .012, mat="ugrey", smooth=60))
    out.append(wheel([(.565, 0), (.565, .012), (.55, .018), (0, .018)], c, .852, 56, "ugrey"))
    out.append(bolts((c[0], .77, c[1]), (0, 1, 0), .682, n, .03, .035))
    return cat(out)


def drive_name(side):
    """Tulisan cor pada tutup final drive; dibuat per sisi agar tidak tercermin."""
    F = np.array([[-side, 0, 0], [0, 0, 1], [0, side, 0.]]).T
    return text(.115, "ugrey", .014).xf(F, (-XC + .02, side * (TRACK_Y + .868), ZC))


def travel_motors():
    """Sisi dalam: rumah planet dan empat motor hidrolik dengan slang."""
    c = np.array([-XC + .02, ZC])
    out = [wheel([(0, -.36), (.52, -.36), (.56, -.33), (.56, -.02), (.72, 0), (.72, .12)], c, -.36, 40, "ugrey", dens=.7)]
    out.append(bolts((c[0], -.72, c[1]), (0, -1, 0), .47, 20, .02, .02))
    for dx, dz in ((-.2, .2), (.2, .2), (-.2, -.17), (.2, -.17)):
        p = np.array([c[0] + dx, -.72, c[1] + dz])
        out.append(cyl(p, p - [0, .12, 0], .15, 16, "cast", .02, .6))
        out.append(box(p[0] - .11, p[0] + .11, -1.02, -.84, p[2] - .1, p[2] + .1, .02, "cast", .6))
    return cat(out)


def side_frame():
    """Satu rangka sisi kiri, y relatif terhadap garis tengah track."""
    f = P["frame"]
    out = []
    body = f.copy()
    front = body[body[:, 0] > -2.0]
    # pelat luar penuh sampai seam di x=-2.55, lalu braket final drive yang lebih dalam
    outer = np.concatenate([front, [(-2.20, .888), (-2.20, 1.02), (-2.53, 1.02), (-2.55, 1.05), (-2.55, 2.40), (-2.53, 2.418)]])
    out.append(prism(outer, .30, .745, "xz", .022, mat="ugrey", capdens=(.4, 1)))
    inner = np.concatenate([front, [(-2.6, .888), (-3.0, .95), (-3.3, 1.02), (-3.35, 1.9), (-3.2, 2.3), (-2.9, 2.418)]])
    out.append(prism(inner, -.745, -.30, "xz", .022, mat="ugrey", capdens=(1, .4)))
    out.append(box(-2.3, 2.55, -.32, .32, 1.02, 2.40, .01, "ugrey", .5))
    # braket belakang memeluk sprocket
    rear = np.array([(-2.56, 1.0), (-2.86, .97), (-3.12, .93), (-3.13, 1.9), (-3.0, 2.25), (-2.8, 2.40), (-2.56, 2.40)])
    out.append(prism(rear, .30, .60, "xz", .02, mat="ugrey"))
    # pelat atas pembawa carrier roller
    up = np.array([(2.78, 2.40), (2.74, 2.62), (2.66, 2.80), (2.60, 2.86), (-1.30, 2.86), (-1.62, 2.55), (-1.95, 2.40)])
    for s in (-1, 1):
        out.append(prism(up, s * .30, s * .36, "xz", .008, mat="ugrey", dens=.7))
    for x in (.80, .33, -.30, -.78, 2.2):
        out.append(box(x - .02, x + .02, -.3, .3, 2.40, 2.84, .005, "ugrey", .4))
    # carrier roller
    for x in (1.63, .03, -1.57):
        c = (x, 2.745)
        out.append(wheel([(0, -.34), (.17, -.34), (.17, -.30), (.255, -.29), (.265, -.28), (.265, -.18), (.225, -.17),
                          (.225, .17), (.265, .18), (.265, .28), (.255, .29), (.17, .30), (.17, .34), (0, .34)], c, 0, 28, dens=.7))
        for s in (-1, 1):
            q = np.array([(x - .36, 2.41), (x + .36, 2.41), (x + .2, 2.62), (x + .185, 2.80), (x + .10, 2.88), (x - .10, 2.88),
                          (x - .185, 2.80), (x - .2, 2.62)])
            out.append(prism(q, s * .36, s * .47, "xz", .02, mat="ugrey", dens=.7))
            out.append(bolts((x, s * .47, 2.70), (0, s, 0), .11, 6, .018, .018))
    # track roller
    for i in range(6):
        x = 2.415 - .978 * i
        c = (x, .70)
        out.append(wheel([(0, -.56), (.16, -.56), (.18, -.54), (.18, -.49), (.40, -.48), (.415, -.46), (.415, -.40), (.32, -.38),
                          (.32, -.13), (.36, -.10), (.36, .10), (.32, .13), (.32, .38), (.415, .40), (.415, .46), (.40, .48), (.18, .49),
                          (.18, .54), (.16, .56), (0, .56)], c, 0, 32, dens=.7))
        for s in (-1, 1):
            q = np.array([(x - .31, .90), (x - .31, .56), (x - .13, .56), (x - .13, .52), (x - .05, .47), (x + .05, .47), (x + .13, .52),
                          (x + .13, .56), (x + .31, .56), (x + .31, .90)])
            out.append(prism(fillet(ccw(q), .012, 1), s * .505, s * .70, "xz", .012, mat="cast", dens=.8))
            for bx in (-.24, .24):
                out.append(cyl((x + bx, s * .62, .56), (x + bx, s * .62, .53), .032, 6, "pin", .004, .6))
    c = (XC, ZC)
    for s in (-1, 1):
        out.append(wheel([(0, 0), (.27, 0), (.29, .02), (.29, .3)] if s < 0 else [(.29, -.3), (.29, -.02), (.27, 0), (0, 0)], c, s * .74 + (0 if s > 0 else 0), 32,
                         "ugrey", dens=.5))
    # tutup inspeksi pada pelat luar + baut
    for x, z, r in ((2.38, 1.435, .125), (1.325, 1.435, .125), (-2.0, 1.55, .13), (-.17, 1.625, .30)):
        out.append(wheel([(r, -.005), (r, .012), (r - .014, .024), (0, .024)], (x, z), .745, 36 if r > .2 else 24, "ugrey"))
        out.append(bolts((x, .768, z), (0, 1, 0), r * .62, 3, .02 if r < .2 else .03, .012, a0=90))
    # telinga angkat oranye, sisi luar dan dalam (titik terluar = dimensi G)
    gy = OFFICIAL["G"] / 2 - TRACK_Y + .0075
    for x, tilt in ((2.72, 1), (-2.30, -1)):
        for s in (1, -1):
            F = np.array([[0, 1, 0], [0, 0, 1], [1, 0, 0.]]).T
            y1 = .745
            q = np.array([(y1 - .02, -.27), (y1 + .06, -.27), (gy - .06, -.10), (gy, 0), (gy - .03, .10), (y1 + .14, .22), (y1 - .02, .27)])
            e = prism(fillet(ccw(q), [.01, .03, .09, .09, .09, .04, .01], 3), -.035, .035, F, .012,
                      holes=[circle((y1 + .15, .02), .062, 18)], mat="orange")
            e = e.xf(rot((0, 1, 0), 28 * tilt), (x, 0, 2.02))
            out.append(e if s > 0 else e.mirror_y())
    return cat(out)


def idler():
    """Roda penuntun depan: simpul sendiri supaya berputar bersama track."""
    c = (XC, ZC)
    R = 1.095
    out = [wheel([(.25, -.40), (.36, -.40), (.40, -.36), (.92, -.30), (.95, -.40), (R - .08, -.43), (R, -.42), (R, -.20), (R + .05, -.17),
                  (R + .05, .17), (R, .20), (R, .42), (R - .08, .43), (.95, .40), (.92, .30), (.40, .36), (.36, .40), (.25, .40)], c, 0, 72, dens=.7)]
    for s in (-1, 1):                                          # rusuk cor dan baut hub
        for k in range(6):
            a = np.pi / 3 * k + .2
            p0, p1 = np.array([c[0] + .42 * np.cos(a), s * .345, c[1] + .42 * np.sin(a)]), np.array([c[0] + .88 * np.cos(a), s * .305, c[1] + .88 * np.sin(a)])
            out.append(tube([p0, p1], .035, 8, "cast", dens=.6))
        out.append(bolts((c[0], s * .40, c[1]), (0, s, 0), .33, 12, .018, .016))
    return cat(out)


def side_details():
    """Las, baut, tensioner, pelindung, dan tanah yang menumpuk; y relatif terhadap garis tengah track."""
    from .parts import bead, boltrow, decal, grab
    out = []
    f = P["frame"]
    y = .745
    top = f[(f[:, 1] > 2.1) & (f[:, 0] > -2.5)]
    top = top[np.argsort(top[:, 0])]
    out.append(bead(np.c_[top[:, 0], np.full(len(top), y - .030), top[:, 1] + .004], .014))
    out.append(bead([(-2.15, y + .002, .905), (4.98, y + .002, .905)], .013))
    out.append(bead([(-2.545, y - .01, 1.08), (-2.545, y - .01, 2.39)], .014))
    for x, z, r in ((2.38, 1.435, .131), (1.325, 1.435, .131), (-2.0, 1.55, .136), (-.17, 1.625, .306)):
        t = np.linspace(0, 2 * np.pi, 40)
        out.append(bead(np.c_[x + r * np.cos(t), np.full(40, y + .002), z + r * np.sin(t)], .009))
    # pelat penguat, titik gemuk, label, pegangan
    out.append(prism(fillet(np.array([(.35, 1.06), (2.05, 1.06), (2.05, 1.20), (.35, 1.20)]), .03, 2), y, y + .014, "xz", .004, mat="ugrey"))
    out.append(boltrow((.43, y + .014, 1.13), (1.97, y + .014, 1.13), (0, 1, 0), 9, .020, .016))
    out += [decal((-1.15, y + .003, 2.10), (-1, 0, 0), (0, 0, 1), .46, "keep"), decal((3.45, y + .003, 2.02), (-1, 0, 0), (0, 0, 1), .22, "warn"), decal((3.72, y + .003, 2.02), (-1, 0, 0), (0, 0, 1), .22, "nostep"), decal((-1.95, y + .003, 2.12), (-1, 0, 0), (0, 0, 1), .20, "hyd")]
    for x in (4.35, 4.62):
        out += [cyl((x, y, 1.42), (x, y + .02, 1.42), .035, 14, "zinc", .003, 1), cyl((x, y + .02, 1.42), (x, y + .045, 1.42), .012, 6, "brass", .002, 1)]
    # poros idler: rumah luncur, tutup, silinder penegang track dengan batang krom
    for s in (-1, 1):
        out.append(box(XC - .42, XC + .30, s * .50, s * .70, ZC - .20, ZC + .20, .02, "ugrey", .8))
        out.append(boltrow((XC - .32, s * .70, ZC - .14), (XC - .32, s * .70, ZC + .14), (0, s, 0), 3, .022, .018))
    out.append(cyl((2.62, 0, ZC), (3.18, 0, ZC), .19, 28, "cyl", .015)), out.append(cyl((3.16, 0, ZC), (3.42, 0, ZC), .12, 24, "chrome", .004))
    out.append(box(3.38, 3.64, -.48, .48, ZC - .16, ZC + .16, .02, "ugrey", .7))
    # pelindung roller di antara blok: pelat tipis
    for i in range(5):
        x = 2.415 - .978 * (i + .5)
        for s in (-1, 1):
            out.append(box(x - .13, x + .13, s * .60, s * .63, .56, .90, .008, "ugrey", .7))
    # tanah menumpuk di atas rangka dan di antara penyangga
    from .bake import fbm
    g = np.random.default_rng(12)
    for k, (x0, x1, y0, y1, z, h) in enumerate(((2.85, 4.05, -.70, .70, 2.40, .10), (.55, 1.25, .37, .735, 2.418, .12), (-1.12, -.42, .37, .735, 2.418, .13), (-2.45, -1.98, -.2, .735, 2.418, .10),
                                                (.55, 1.25, -.735, -.37, 2.418, .13), (-1.12, -.42, -.735, -.37, 2.418, .11), (2.05, 2.62, .37, .735, 2.418, .09))):
        nu, nv = max(8, int((x1 - x0) / .05)), max(8, int((y1 - y0) / .05))
        u, v = np.meshgrid(np.linspace(0, 1, nu), np.linspace(0, 1, nv), indexing="ij")
        b_ = np.clip(np.sin(np.pi * u) * np.sin(np.pi * v), 0, 1) ** .45
        X = np.stack([x0 + (x1 - x0) * u, y0 + (y1 - y0) * v, 0 * u], -1)
        n = fbm((X + k * 3.1).reshape(-1, 3).astype(np.float32), 4.2, 4, 800).reshape(u.shape)
        X[..., 2] = z - .012 + b_ * h * (.25 + 1.5 * n)
        out.append(surf(X, "soil", 1.0))
    return cat(out)


def center_piece():
    zq, zt = OFFICIAL["Q"], 2.85
    out = []
    # balok tengah
    body = np.array([(-1.95, zq), (1.95, zq), (1.95, zt), (-1.95, zt)])
    out.append(prism(fillet(ccw(body), .03, 2), -2.45, 2.45, "xz", .02, mat="ugrey"))
    for s in (-1, 1):
        # flensa sambungan ke rangka sisi
        out.append(box(-2.15, 2.15, s * 2.40, s * 2.62, 1.30, 3.02, .02, "ugrey", .8))
        q = np.array([(1.40, zq + .01), (1.70, 1.24), (2.44, 1.24), (2.44, zq + .01)]) * [s, 1]
        out.append(prism(q, -1.6, 1.6, "yz", .02, mat="ugrey", dens=.7))
        q = np.array([(1.80, 1.26), (1.84, 1.08), (2.25, .95), (2.62, .92), (2.62, 1.26)]) * [s, 1]
        out.append(prism(q, -1.2, 1.2, "yz", .02, mat="ugrey", dens=.6))
        for x in np.linspace(-1.9, 1.9, 14):
            out.append(cyl((x, s * 2.40, 2.93), (x, s * 2.36, 2.93), .032, 6, "pin", .004, .5))
            out.append(cyl((x, s * 2.40, 1.42), (x, s * 2.36, 1.42), .032, 6, "pin", .004, .5))
    # rangka muka/belakang dengan dua lubang bundar
    for s in (-1, 1):
        for y in (-1.24, 1.27):
            pr = [(.235, 0), (.235, .012), (.215, .018), (.205, .004), (0, .004)]
            out.append(lathe(pr, (s * 1.948, y, 2.23), (s, 0, 0), 32, "ugrey"))
        out.append(box(s * 1.94, s * 1.975, -2.40, 2.40, 1.60, 1.66, .006, "ugrey"))
        out.append(box(s * 1.94, s * 1.975, -2.40, 2.40, 2.78, 2.84, .006, "ugrey"))
    # alas dan slewing ring
    out.append(lathe([(1.97, 2.84), (1.90, 2.90), (1.86, 2.98), (1.86, 3.14), (1.93, 3.24)], (0, 0, 0), (0, 0, 1), 72, "ugrey"))
    out.append(lathe([(1.93, 3.235), (2.00, 3.24), (2.01, 3.26), (2.01, 3.345), (1.93, 3.35), (1.93, 3.385), (2.01, 3.39), (2.01, 3.465), (2.0, 3.48),
                      (1.6, 3.48)], (0, 0, 0), (0, 0, 1), 72, "cast"))
    # tangga bawah depan-kiri dengan pijakan kuning
    x, y0, y1 = 2.10, 1.98, 2.34
    for y in (y0, y1):
        out.append(box(x - .05, x + .05, y - .012, y + .012, 1.75, 3.72, .004, "dark"))
    for z in np.arange(1.86, 3.72, .29):
        out.append(box(x - .055, x + .055, y0, y1, z - .018, z + .018, .006, "yellow"))
    out.append(box(1.95, 2.06, y0 - .02, y1 + .02, 2.55, 2.61, .004, "dark"))
    out.append(tube([(1.97, 1.5, 2.72), (2.2, 1.5, 2.72), (2.2, 1.5, 1.9), (2.2, 1.95, 1.9)], .018, 6, "dark", bend=.08))
    out.append(box(2.0, 2.02, 1.52, 1.92, 1.95, 2.68, .003, "grate"))
    return cat(out)


def lintasan():
    """Lintasan pin (x, z) berjarak sama dan posisi busur tiap pin, untuk menggerakkan track di penampil."""
    path, _ = track_path()
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
    t = np.linspace(0, s[-1], 401)
    return np.stack([np.interp(t, s, path[:, i]) for i in (0, 1)], 1), float(s[-1])


def build():
    """dict simpul -> (Mesh dunia, engsel), pad, daftar pose pad, jarak pin."""
    fr, p = pad_frames()
    side = cat(side_frame(), side_details(), travel_motors())
    drv, idl = cat(sprocket(p), final_drive()), idler()
    from .hydraulics import travel_lines
    out = dict(undercarriage=(cat(center_piece(), side.xf(t=(0, TRACK_Y, 0)), side.mirror_y().xf(t=(0, -TRACK_Y, 0)), travel_lines(TRACK_Y, XC, ZC)), (0, 0, 0)))
    for s, n in ((1, "kiri"), (-1, "kanan")):
        f = (lambda m: m.xf(t=(0, TRACK_Y, 0))) if s > 0 else (lambda m: m.mirror_y().xf(t=(0, -TRACK_Y, 0)))
        out["roda_" + n] = (cat(f(drv), drive_name(s)), (-XC, s * TRACK_Y, ZC))
        out["idler_" + n] = (f(idl), (XC, s * TRACK_Y, ZC))
    return out, pad(p), fr, p

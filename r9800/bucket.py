"""Bucket 47,5 m3 (lebar potong 4,80 m): cangkang, liner, las, perangkat gigi cor, dan muatan batu."""
import numpy as np

from .mesh import *
from .parts import bead
from .profiles import P
from .spec import OFFICIAL, PV

HW = OFFICIAL["BUCKET"] / 2 - .115
TH = .085
# kontur luar pembungkus dari bibir -> perut -> punggung -> tabung torsi
WRAP = np.array([(8.183, 4.60), (7.984, 4.357), (7.659, 4.122), (7.393, 3.866), (7.181, 3.596), (7.016, 3.32), (6.893, 3.045), (6.805, 2.779), (6.748, 2.53),
                 (6.714, 2.284), (6.697, 2.059), (6.701, 1.817), (6.737, 1.612), (6.807, 1.435), (6.903, 1.284), (7.018, 1.13), (7.209, .914), (7.424, .761),
                 (7.773, .598), (8.247, .50), (8.635, .486), (8.842, .504), (9.043, .571), (9.45, .76), (9.68, .95)])
MOUTH = np.array([(9.80, 1.45), (9.873, 2.114), (9.87, 2.24), (9.34, 2.885), (9.193, 3.066), (9.121, 3.191), (9.058, 3.357), (8.892, 3.71), (8.852, 3.815),
                  (8.819, 3.976), (8.816, 4.197), (8.786, 4.535), (8.60, 4.70), (8.40, 4.72)])
TOOTH_Y = (-2.08, -1.25, -.42, .42, 1.25, 2.08)
D1 = unit(P["adapter"][2] - P["adapter"][1])            # arah gigi
UP = np.array([D1[1], -D1[0]])                          # ke arah punggung bucket
BASE = np.array([8.183, 4.456])


def lipadv(y):
    """Bibir melengkung: tengah lebih maju daripada sudut."""
    return .30 * (1 - (np.abs(y) / HW) ** 2)


# ------------------------------------------------------------------ bentuk cor
def _vnoise(X, f, seed):
    from .bake import fbm
    return fbm(X.reshape(-1, 3).astype(np.float32), f, 3, seed).reshape(X.shape[:-1]) - .5


def sloft(st, mat, nth=36, spoon=(0, 0), rough=0.0, dens=1.0, seed=0, caps=(True, True)):
    """Loft penampang superelips. st: (a, setengah lebar, z bawah, z atas, eksponen). spoon = kedalaman alur atas/bawah."""
    st = np.asarray(st, float)
    n = len(st)
    t = np.linspace(0, 2 * np.pi, nth + 1)
    X = np.zeros((n, nth + 1, 3))
    a0, a1 = st[0, 0], st[-1, 0]
    for i, (a, w, z0, z1, e) in enumerate(st):
        c, s = np.cos(t), np.sin(t)
        y = w * np.sign(c) * np.abs(c) ** (2 / e)
        z = (z0 + z1) / 2 + (z1 - z0) / 2 * np.sign(s) * np.abs(s) ** (2 / e)
        k = np.clip((a - a0) / (a1 - a0), 0, 1)
        if spoon[0] or spoon[1]:
            g = np.clip(np.sin(np.clip((k - .20) / .74, 0, 1) * np.pi), 0, 1) ** .8 * np.exp(-(y / (w * .46)) ** 4)
            z = z - np.where(s > .3, spoon[0], 0) * g + np.where(s < -.3, spoon[1], 0) * g
        X[i] = np.stack([np.full(nth + 1, a), y, z], 1)
    if rough:
        d = _vnoise(X + seed * 3.7, 9.0, 400 + seed) * rough
        d[:, -1] = d[:, 0]
        ctr = X[:, :-1].mean(1, keepdims=True)
        X = X + unit(X - ctr) * d[..., None]
    du, dv = np.gradient(X, axis=0), np.gradient(X, axis=1)
    dv[:, 0] = dv[:, -1] = (X[:, 1] - X[:, -2]) / 2
    N = unit(np.cross(dv, du))
    ctr = X.mean(1, keepdims=True)
    if ((X - ctr) * N).sum() < 0:
        N = -N
    U = np.r_[0, np.cumsum(np.linalg.norm(np.diff(X[:, 0], axis=0), axis=1))]
    V = np.r_[0, np.cumsum(np.linalg.norm(np.diff(X[n // 3], axis=0), axis=1))]
    out = [grid(X, N, np.stack(np.meshgrid(V, U), -1), mat, dens)]
    for i, d, use in ((0, -1, caps[0]), (n - 1, 1, caps[1])):
        if use:
            E = X[i, :-1]
            c = E.mean(0)
            A, B = (E, np.roll(E, -1, 0)) if d > 0 else (np.roll(E, -1, 0), E)
            T = np.stack([np.broadcast_to(c, A.shape), A, B], 1)
            out.append(Mesh(T, np.broadcast_to([d, 0, 0.], T.shape), T[:, :, 1:] * [d, 1], chart(), None, MID[mat], dens))
    return cat(out)


def tooth(seed=0):
    """Ujung gigi cor + adaptor. Lokal: a maju, y lebar, c ke arah punggung."""
    g = np.random.default_rng(seed + 50)
    wear = g.uniform(0, .05)                       # gigi aus tidak sama panjang
    k = lambda *v: v
    tip = [k(.200, .176, -.176, .156, 6), k(.212, .184, -.184, .164, 6), k(.250, .185, -.185, .164, 6), k(.262, .177, -.177, .155, 6), k(.33, .173, -.170, .147, 5.5), k(.40, .163, -.161, .134, 5),
           k(.47, .150, -.150, .119, 4.6), k(.54, .141, -.139, .104, 4.4), k(.61, .138, -.127, .088, 4.4), k(.68, .141, -.114, .071, 4.6), k(.75, .146, -.101, .055, 4.8), k(.82, .149, -.088, .039, 5),
           k(.89, .148, -.075, .023, 5), k(.95 - wear * .4, .143, -.064, .010, 5), k(1.00 - wear * .8, .134, -.055, .000, 4.5), k(1.03 - wear, .122, -.046, -.007, 4), k(1.045 - wear, .104, -.037, -.015, 3)]
    out = [sloft(tip, "tooth", 40, (.030, .020), .007, 1.7, seed)]
    # rusuk kecil di tengah alur dan boss pengunci di kedua sisi
    for s in (-1, 1):
        out.append(lathe([(.052, -.02), (.052, .010), (.046, .018), (.026, .018), (.024, .006), (0, .006)], (.335, s * .166, -.012), (0, s, 0), 22, "tooth", 1.4))
        out.append(prism(rect(-.013, -.013, .013, .013), .0062, .0072, frame_from((0, s, 0)), 0, mat="black", caps=(False, True), sides=False).xf(t=(.335, s * .166, -.012)))
    # hidung adaptor dan dua kaki yang memeluk bibir
    nose = [k(-.06, .172, -.150, .135, 7), k(.05, .170, -.160, .142, 7), k(.14, .160, -.158, .138, 6), k(.205, .150, -.150, .130, 6)]
    out.append(sloft(nose, "tooth", 32, rough=.004, dens=1.4, seed=seed + 20, caps=(False, False)))
    top = [k(-.66, .070, .078, .092, 3), k(-.63, .098, .078, .112, 4), k(-.56, .118, .078, .130, 5), k(-.42, .138, .078, .158, 5), k(-.26, .154, .078, .180, 5), k(-.12, .168, .070, .186, 6), k(-.02, .173, .02, .172, 6),
           k(.06, .171, -.02, .146, 6)]
    bot = [k(-.44, .080, -.128, -.108, 3), k(-.41, .108, -.146, -.108, 4), k(-.32, .134, -.172, -.108, 5), k(-.18, .156, -.196, -.104, 5), k(-.06, .172, -.196, -.05, 6), k(.05, .171, -.170, .0, 6)]
    out += [sloft(top, "tooth", 30, rough=.004, dens=1.4, seed=seed + 30), sloft(bot, "tooth", 30, rough=.004, dens=1.4, seed=seed + 40)]
    # las keliling kaki
    for st, z in ((top, .086), (bot, -.114)):
        e = np.array([(a, w) for a, w, *_ in st[:6]])
        L = np.concatenate([np.c_[e[::-1, 0], -e[::-1, 1] - .004], np.c_[e[:, 0], e[:, 1] + .004]])
        out.append(bead(np.c_[L, np.full(len(L), z)], .015, step=.04))
    # kuping angkat di kaki atas
    out.append(prism(fillet(np.array([(-.24, .16), (-.12, .16), (-.14, .235), (-.22, .235)]), .022, 3), -.014, .014, "xz", .004, holes=[circle((-.18, .202), .016, 10)], mat="tooth"))
    return cat(out)


def shroud(seed=0):
    """Pelindung bibir di antara gigi: hidung tumpul, saku pengunci, kuping angkat."""
    w = .238
    g = np.random.default_rng(seed + 90)
    st = [(-.30, .10, .150), (-.27, -.150, .158), (-.10, -.170, .170), (.06, -.172, .160), (.16, -.160, .132), (.235, -.132, .092), (.285, -.092, .046), (.305, -.050, .004)]
    st = [(a - g.uniform(0, .02) * (a > .2), w * (1 - .10 * max(0, (a - .1) / .2) ** 2), z0, z1, 7) for a, z0, z1 in st[1:]]
    out = [sloft(st, "tooth", 40, rough=.006, dens=1.4, seed=seed + 60)]
    out.append(prism(rect(-.055, -.05, .035, .05, .014, 3), .1665, .172, "xy", 0, mat="black", sides=False, caps=(False, True)))
    out.append(prism(rect(-.05, -.034, .02, .034, .008, 2), .165, .186, "xy", .004, mat="pin"))
    for s in (-1, 1):
        out.append(prism(fillet(np.array([(-.20, .15), (-.10, .15), (-.115, .215), (-.185, .215)]), .02, 3), s * .13 - .011, s * .13 + .011, "xz", .003, holes=[circle((-.15, .186), .014, 10)], mat="tooth"))
    return cat(out)


# ------------------------------------------------------------------ bucket utuh
def _arc():
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(WRAP, axis=0), axis=1))]
    n = 60
    W0 = smooth_curve(WRAP, n)
    tg = unit(np.gradient(W0, axis=0))
    nr = np.c_[tg[:, 1], -tg[:, 0]]
    if ((W0 - [8.2, 2.2]) * nr).sum(1).mean() < 0:
        nr = -nr
    u = np.r_[0, np.cumsum(np.linalg.norm(np.diff(W0, axis=0), axis=1))]
    f = lambda t: np.array([np.interp(t, u, W0[:, i]) for i in (0, 1)])
    g = lambda t: unit(np.array([np.interp(t, u, nr[:, i]) for i in (0, 1)]))
    return W0, nr, u, f, g


def bucket():
    out = []
    W0, nr, uu, fxy, fn = _arc()
    n = len(W0)
    ys = np.linspace(-HW, HW, 17)
    X = np.stack([np.c_[W0[:, 0], np.full(n, y), W0[:, 1]] for y in ys], 1)
    ld = np.array([.606, .795])
    fall = np.clip(1 - np.linalg.norm(W0 - W0[0], axis=1) / .9, 0, 1)
    for j, y in enumerate(ys):
        X[:, j, 0] += ld[0] * lipadv(y) * fall
        X[:, j, 2] += ld[1] * lipadv(y) * fall
    N3 = np.c_[nr[:, 0], np.zeros(n), nr[:, 1]]
    # kantong engsel: di antara telinga, kulit naik ke garis dalam supaya batang link lewat di luar kulit
    POCKET = np.array([(8.12, .53), (8.44, 1.30), (9.30, 1.32), (9.68, 1.50)])
    lift = np.where(W0[:, 0] > 8.12, np.interp(W0[:, 0], POCKET[:, 0], POCKET[:, 1]) - W0[:, 1], 0) * (W0[:, 1] < 1.2)
    for j, y in enumerate(ys):
        X[:, j, 2] += np.maximum(lift, 0) * (abs(y) < 1.0)
    # lekuk dan penyok halus pada pelat
    dent = _vnoise(X, .9, 501) * .022 + _vnoise(X, 3.2, 502) * .007
    edge = np.clip((HW - np.abs(ys)) / .3, 0, 1)[None, :]
    Xo = X + N3[:, None] * (dent * edge)[..., None]
    UV = np.stack(np.meshgrid(ys, uu), -1)
    R = lambda N: np.repeat(N[:, None], len(ys), 1)
    # normal dari bentuk jadi hanya di sekitar kantong; bagian lain memakai normal lengkung semula
    NN = R(N3).copy()
    k0 = int(np.argmax(lift > 1e-6)) - 2
    g = np.cross(np.gradient(Xo, axis=0), np.gradient(Xo, axis=1))
    g = unit(g * np.sign((g * NN).sum(-1, keepdims=True) + 1e-12))
    NN[k0:, 5:12] = g[k0:, 5:12]
    out.append(grid(Xo, NN, UV, "steel", 1.1))
    out.append(grid(X - N3[:, None] * TH, -NN, UV * [-1, 1], "steel", 1.0))
    # tabung torsi dan kotak pangkal
    out.append(cyl((9.62, -HW, 1.22), (9.62, HW, 1.22), .30, 40, "steel", .01))
    hinge_box = ccw(np.array([(9.05, .60), (9.70, .93), (9.95, 1.30), (9.90, 2.10), (9.80, 2.20), (9.70, 1.60), (9.40, 1.30), (9.0, .75)]))
    notch = ccw(np.array([(9.42, 1.22), (9.70, 1.10), (9.95, 1.30), (9.925, 1.60), (9.77, 1.80), (9.70, 1.60)]))      # rendah di tengah: tempat hidung stick saat bucket menggulung penuh
    for a, b, q in ((-HW, -1.13, hinge_box), (-1.13, 1.13, notch), (1.13, HW, hinge_box)):
        out.append(prism(q, a, b, "xz", .02, mat="steel", capdens=(.4, .4)))
    side = np.concatenate([WRAP, MOUTH])
    for s in (-1, 1):
        cd = (.6, 1.2) if s > 0 else (1.2, .6)
        out.append(prism(ccw(side), s * (HW - .06), s * HW, "xz", .012, mat="steel", capdens=(1, 1)))
        # rusuk bibir mulut supaya tepi tampak tebal
        m = np.concatenate([MOUTH[1:-1]])
        out.append(tube(np.c_[m[:, 0], np.full(len(m), s * (HW - .012)), m[:, 1]], .034, 8, "steel", dens=1.1))
        hole = circle((9.514, .960), .058, 16)
        out.append(prism(P["bk_side"], s * (HW - .005), s * (HW + .045), "xz", .014, holes=[hole], mat="steel", capdens=(.2, 1.2) if s > 0 else (1.2, .2)))
        out.append(prism(P["bk_wear"], s * (HW - .005), s * (HW + .032), "xz", .012, mat="steel", capdens=(.2, 1.2) if s > 0 else (1.2, .2)))
        out.append(prism(P["bk_wear_in"], s * (HW + .030), s * (HW + .046), "xz", .008, mat="steel", capdens=(.2, 1.2) if s > 0 else (1.2, .2)))
        for q, y in ((P["bk_side"], .004), (P["bk_wear"], .002), (P["bk_cheek"], .003)):
            c = np.concatenate([q, q[:1]])
            out.append(bead(np.c_[c[:, 0], np.full(len(c), s * (HW + y)), c[:, 1]], .012))
        out.append(bead(np.c_[W0[3:, 0], np.full(n - 3, s * (HW + .002)), W0[3:, 1]] + N3[3:] * -.012, .013))
        # pelat aus pipi: lajur sejajar dengan celah, las titik di tiap ujung
        for a, b in (((8.44, 1.66), (6.82, 1.60)), ((8.50, 2.02), (7.12, 2.00)), ((8.52, 2.40), (7.15, 2.41)), ((8.49, 2.78), (7.24, 2.80)), ((8.40, 3.14), (7.40, 3.16)), ((8.27, 3.48), (7.62, 3.50)), ((8.24, 1.32), (7.02, 1.27))):
            a, b = np.array(a), np.array(b)
            d = unit(b - a)
            q = np.array([-d[1], d[0]]) * .010
            out.append(prism(ccw(np.array([a + q, b + q, b - q, a - q])), s * HW, s * (HW + .012), "xz", .004, mat="weld", caps=(False, True) if s > 0 else (True, False)))
        for x, z in ((7.95, 3.30), (7.55, 1.85), (8.05, 2.58), (7.9, 1.15)):          # lubang indikator aus
            out.append(prism(circle((x, z), .026, 14), s * HW, s * (HW + .002), "xz", 0, mat="black", sides=False, caps=(False, True) if s > 0 else (True, False)))
        # logo bundar servis, tulisan pabrik
        out.append(cyl((9.36, s * (HW + .04), 1.98), (9.36, s * (HW + .055), 1.98), .20, 36, "tooth", .004, 1.4))
        for t in (90, 210, 330):
            c = np.array([9.36 + .10 * np.cos(np.radians(t)), 1.98 + .10 * np.sin(np.radians(t))])
            out.append(prism(circle(c, .045, 4, t), s * (HW + .054), s * (HW + .060), "xz", 0, mat="black", caps=(False, True) if s > 0 else (True, False)))
        # pelindung tumit cor, dengan saku pengunci
        for i, (c, ang) in enumerate((((7.83, 4.36), 36), ((7.56, 4.13), 40), ((7.32, 3.88), 45), ((7.12, 3.61), 52), ((6.95, 3.31), 60), ((6.82, 3.00), 68), ((6.72, 2.67), 76), ((6.67, 2.33), 84))):
            q = fillet(np.array([(-.15, -.135), (.10, -.135), (.155, -.085), (.155, .085), (.10, .135), (-.15, .135)]), .03, 3)
            m = cat(prism(q, HW - .050, HW + .080, "xz", .026, mat="tooth", dens=1.2), prism(rect(-.05, -.032, .03, .032, .008, 2), HW + .078, HW + .084, "xz", .002, mat="black", dens=.6, caps=(False, True)),
                    prism(rect(.104, -.135, .150, .135, .02, 2), HW - .20, HW + .02, "xz", .006, mat="tooth", dens=.8))
            m = m.xf(rot((0, 1, 0), -(180 - ang)), (c[0], 0, c[1]))
            out.append(m if s > 0 else m.mirror_y())
        # pemotong samping cor berlubang T
        for q, (h0, h1) in ((P["sc1"], ((8.98, 3.55), (9.10, 3.36))), (P["sc2"], ((8.80, 4.33), (8.83, 4.17)))):
            out.append(prism(ccw(q), s * (HW - .06), s * (HW + .115), "xz", .030, mat="tooth", smooth=55, dens=1.3))
            for h in (h0, h1):
                out.append(prism(circle(h, .034, 14), s * (HW + .112), s * (HW + .1155), "xz", 0, mat="black", sides=False, caps=(False, True) if s > 0 else (True, False)))
                out.append(prism(circle(h, .020, 6), s * (HW + .112), s * (HW + .124), "xz", .003, mat="pin", caps=(False, True) if s > 0 else (True, False)))
            c = np.concatenate([ccw(q)] * 1)
            out.append(bead(np.c_[c[:, 0], np.full(len(c), s * (HW + .004)), c[:, 1]], .012, closed=True))
        # liner pelat samping dalam, dengan las sumbat
        for q in (np.array([(7.05, 1.75), (7.75, 1.15), (8.55, 1.10), (8.60, 2.05), (6.92, 2.05)]), np.array([(6.94, 2.10), (8.62, 2.10), (8.66, 2.95), (7.20, 2.95)]), np.array([(7.23, 3.00), (8.64, 3.00), (8.35, 3.95), (7.85, 3.95)])):
            out.append(prism(ccw(q), s * (HW - .060), s * (HW - .076), "xz", .005, mat="steel", capdens=(1, 1)))
            m_ = q.mean(0)
            for v in q:
                p_ = v + (m_ - v) * .22
                out.append(lathe([(.030, 0), (.026, .004), (.010, .001), (0, .001)], (p_[0], s * (HW - .076), p_[1]), (0, -s, 0), 12, "weld", .8))
    # pelat aus melintang di perut: tiga kolom di antara dua sabuk
    belts = [(-HW + .16, -1.00), (-.72, .72), (1.00, HW - .16)]
    t0, t1, m = 1.02, 3.95, 13
    for k in range(m):
        ta, tb = t0 + (t1 - t0) * (k + .06) / m, t0 + (t1 - t0) * (k + .94) / m
        a, b, na, nb = fxy(ta), fxy(tb), fn(ta), fn(tb)
        q = np.array([a - na * .02, b - nb * .02, b + nb * .045, a + na * .045])
        for y0, y1 in belts:
            out.append(prism(ccw(q), y0 + .015, y1 - .015, "xz", .012, mat="steel", dens=1.1))
            for e, ne in ((a, na), (b, nb)):
                p_ = e + ne * .012
                out.append(bead([(p_[0], y0 + .03, p_[1]), (p_[0], y1 - .03, p_[1])], .010, step=.3))
    for y0, y1 in ((-1.00, -.72), (.72, 1.00)):
        T = np.linspace(.9, 5.0, 34)
        F3 = lambda q, y: np.array([q[0], y, q[1]])
        X2 = np.stack([np.stack([F3(fxy(t) + fn(t) * .060, y) for y in (y0, y1)]) for t in T])
        Nn = np.stack([np.stack([F3(fn(t), 0)] * 2) for t in T])
        out.append(grid(X2, Nn, np.stack(np.meshgrid([y0, y1], T), -1), "steel", 1.1))
        for y, s in ((y0, -1), (y1, 1)):
            X3 = np.stack([np.stack([F3(fxy(t) + fn(t) * h, y) for h in (-.02, .060)]) for t in T])
            out.append(grid(X3, np.broadcast_to([0, s, 0.], X3.shape).copy(), np.stack(np.meshgrid([0, .08], T), -1), "steel", .8))
            out.append(bead(np.stack([F3(fxy(t) + fn(t) * .012, y + s * .004) for t in T]), .012))
    # telinga engsel, rusuk, cincin pin
    J, K = PV["bucket"], PV["bucket_link"]
    ear = np.array([(J[0] + .38 * np.cos(t), J[1] + .38 * np.sin(t)) for t in np.radians(np.linspace(60, 235, 18))]
                   + [(9.70, .95), (9.30, .72)] + [(K[0] + .31 * np.cos(t), K[1] + .31 * np.sin(t)) for t in np.radians(np.linspace(300, 215, 5))]
                   + [(8.45, .47), (7.95, .55), (8.1, .75), (8.7, 1.25), (9.3, 1.35), (9.75, 1.85)])
    from .attachment import pinring
    for s in (-1, 1):
        for y0, y1 in ((.30, .42), (.94, 1.06)):
            out.append(prism(ccw(ear), s * y0, s * y1, "xz", .018, mat="steel", dens=1.1))
            for c, r in ((J, .33), (K, .26)):
                yy, q = (y1, 1) if y0 > .5 else (y0, -1)
                out.append(cyl((c[0], s * (yy - .01 * q), c[1]), (c[0], s * (yy + .035 * q), c[1]), r, 36, "steel", .01, 1))
                out.append(bead(np.c_[c[0] + (r + .004) * np.cos(np.linspace(0, 6.2832, 30)), np.full(30, s * (yy + .004 * q)), c[1] + (r + .004) * np.sin(np.linspace(0, 6.2832, 30))], .010))
                out.append(pinring(c, yy + .03, s, r * .68, h=.02, n=10) if q > 0 else cyl((c[0], s * (yy - .05), c[1]), (c[0], s * (yy - .02), c[1]), r * .68, 24, "pin", .006, .7))
            low = np.array([(9.30, .72), (8.95, .56), (8.45, .47), (7.95, .55)])
            for y in (y0 - .006, y1 + .006):
                out.append(bead(np.c_[low[:, 0], np.full(4, s * y), low[:, 1] + .02], .014))
    for c in (J, K):
        for s in (-1, 1):
            out.append(cyl((c[0], s * .28, c[1]), (c[0], s * 1.08, c[1]), .17, 24, "pin", .01, .7))
    # bibir tebal melengkung
    nY = 33
    Y = np.linspace(-HW, HW, nY)
    sec = [(-.10, -.115), (.62, -.115), (.72, -.04), (.725, .0), (.70, .035), (.60, .085), (-.10, .085)]
    L = np.zeros((nY, len(sec) + 1, 3))
    for j, y in enumerate(Y):
        for i, (u, v) in enumerate(sec + sec[:1]):
            q = BASE + D1 * (u + lipadv(y) - .02) + UP * v
            L[j, i] = (q[0], y, q[1])
    for i in range(len(sec)):
        A = L[:, i:i + 2]
        nn = unit(np.cross(A[1:, 0] - A[:-1, 0], A[1:, 1] - A[1:, 0]))
        nn = np.concatenate([nn, nn[-1:]])
        if ((A.mean(1) - L[:, :-1].mean(1)) * nn).sum() < 0:
            nn = -nn
        out.append(grid(A, np.stack([nn, nn], 1), np.stack([np.c_[Y, np.zeros(nY)], np.c_[Y, np.linalg.norm(A[:, 1] - A[:, 0], axis=1)]], 1), "steel", 1.3))
    for v in (-.118, .088):
        out.append(bead(np.stack([np.r_[(BASE + D1 * (-.10 + lipadv(y)) + UP * v), y][[0, 2, 1]] for y in Y]), .018))
    A = np.stack([[D1[0], 0, D1[1]], [0, 1, 0], [UP[0], 0, UP[1]]], 1)
    at = lambda y: np.array([BASE[0] + D1[0] * (lipadv(y) + .50), y, BASE[1] + D1[1] * (lipadv(y) + .50)])
    yaw = lambda y: rot((0, 0, 1), np.degrees(np.arctan(-2 * .30 * y / HW ** 2)) * -.55)       # mengikuti lengkung bibir
    for i, y in enumerate(TOOTH_Y):
        out.append(tooth(i).recharted().xf(A @ yaw(y), at(y)))
    for i, y in enumerate((-1.665, -.835, 0, .835, 1.665)):
        out.append(shroud(i).recharted().xf(A @ yaw(y), at(y)))
    # liner dalam: tiga kolom x sepuluh baris, bercelah, dengan las sumbat
    rows = np.linspace(1.0, 4.55, 11)
    for r_ in range(10):
        ta, tb = rows[r_] + .012, rows[r_ + 1] - .012
        a, b, na, nb = fxy(ta) - fn(ta) * TH, fxy(tb) - fn(tb) * TH, fn(ta), fn(tb)
        for y0, y1 in ((-HW + .09, -.78), (-.755, .755), (.78, HW - .09)):
            out.append(prism(ccw(np.array([a + na * .01, b + nb * .01, b - nb * .020, a - na * .020])), y0, y1, "xz", .006, mat="steel", dens=1.1))
            p_, q_ = (a + b) / 2 - (na + nb) / 2 * .020, (na + nb) / 2
            for y in np.linspace(y0 + .16, y1 - .16, 3):
                out.append(lathe([(.032, 0), (.027, .005), (.010, .001), (0, .001)], (p_[0], y, p_[1]), (-q_[0], 0, -q_[1]), 12, "weld", .8))
    # tanah lengket di sudut dalam
    T = np.linspace(2.4, 5.6, 40)
    for s in (-1, 1):
        w = np.linspace(0, 1, 9)
        G = np.zeros((40, 9, 3))
        for i, t in enumerate(T):
            c, q = fxy(t) - fn(t) * (TH + .012), fn(t)
            for j, e in enumerate(w):
                h = .26 * (1 - e) ** 1.8 * np.sin(np.pi * (i + .5) / 40) ** .6
                G[i, j] = (c[0] - q[0] * h, s * (HW - .07 - .44 * e), c[1] - q[1] * h)
        d = _vnoise(G, 5., 520 + s)
        nq = np.stack([-np.array([fn(t)[0], 0, fn(t)[1]]) for t in T])[:, None]
        G = G + nq * (d * .13 * np.sin(np.pi * np.linspace(.1, 1, 9))[None])[..., None]
        out.append(surf(G, "soil", 1.2, flip=s < 0))
    return cat(out)


# ------------------------------------------------------------------ muatan
def load(seed=3):
    """Gundukan di mulut bucket: (tanah, batu), masing-masing (P, N, UV, warna, F). Koordinat pose gambar."""
    from .bake import fbm
    from .scene import rock
    g = np.random.default_rng(seed)
    A, B = np.array([9.72, 1.95]), np.array([8.70, 4.42])
    es, L = unit(B - A), np.linalg.norm(B - A)
    en = np.array([es[1], -es[0]])                  # keluar dari mulut
    ns, ny = 54, 74
    s, y = np.meshgrid(np.linspace(0, 1, ns), np.linspace(-1, 1, ny), indexing="ij")
    base = np.clip(1 - np.abs(2 * s - 1.04) ** 2.3, 0, 1) ** .75 * np.clip(1 - np.abs(y) ** 2.8, 0, 1) ** .75
    top = np.array([1.0, .75, .9])
    P0 = np.stack([s * L, y * (HW - .08), base * 0], -1)
    n1 = fbm((P0 * [1, 1, 0]).reshape(-1, 3).astype(np.float32), .55, 3, 610).reshape(s.shape) - .5
    n2 = fbm((P0 * [1, 1, 0]).reshape(-1, 3).astype(np.float32), 2.6, 4, 620).reshape(s.shape) - .5
    h = -.42 * (1 - s ** 6) + (.55 * (.5 - s)) * np.clip(base * 3, 0, 1) + 1.50 * base * (1 + n1 * .9) + n2 * .42 * np.clip(base * 2, .2, 1)

    def world(u, v, w):
        return np.stack([A[0] + es[0] * u + en[0] * w, v, A[1] + es[1] * u + en[1] * w], -1)
    X = world(P0[..., 0], P0[..., 1], h)
    du, dv = np.gradient(X, axis=0), np.gradient(X, axis=1)
    N = unit(np.cross(du, dv))
    if (N @ np.array([en[0], 0, en[1]])).mean() < 0:
        N = -N
    I, J = np.meshgrid(np.arange(ns - 1), np.arange(ny - 1), indexing="ij")
    q = lambda i, j: (i * ny + j).ravel()
    F = np.concatenate([np.stack([q(I, J), q(I + 1, J), q(I + 1, J + 1)], 1), np.stack([q(I, J), q(I + 1, J + 1), q(I, J + 1)], 1)])
    a, b, c = (X.reshape(-1, 3)[F[:, i]] for i in range(3))
    if (np.cross(b - a, c - a) * N.reshape(-1, 3)[F[:, 0]]).sum() < 0:
        F = F[:, ::-1]
    heap = X.reshape(-1, 3), N.reshape(-1, 3), np.stack([P0[..., 0], P0[..., 1]], -1).reshape(-1, 2) / 1.6, np.full((ns * ny, 3), .66), F
    Ps, Ns, Us, Cs, Fs = [], [], [], [], []
    k = 0
    lib = [rock(s_ + 40, 1) for s_ in range(10)]
    for i in range(460):
        su, sv = g.uniform(.05, .90), g.uniform(-.92, .92)
        z = float(np.clip((.030 + .26 * g.random() ** 5 + (.20 if i < 6 else 0)), 0, .44))
        ii, jj = int(su * (ns - 1)), int((sv + 1) / 2 * (ny - 1))
        T, RN, ru = lib[g.integers(10)]
        w, x_, y_, z_ = unit(g.normal(size=4))
        M = np.array([[1 - 2 * (y_ * y_ + z_ * z_), 2 * (x_ * y_ - z_ * w), 2 * (x_ * z_ + y_ * w)], [2 * (x_ * y_ + z_ * w), 1 - 2 * (x_ * x_ + z_ * z_), 2 * (y_ * z_ - x_ * w)],
                      [2 * (x_ * z_ - y_ * w), 2 * (y_ * z_ + x_ * w), 1 - 2 * (x_ * x_ + y_ * y_)]])
        c = X[ii, jj] + N[ii, jj] * z * .28
        Ps.append((T @ M.T * z + c).reshape(-1, 3)), Ns.append((RN @ M.T).reshape(-1, 3)), Us.append((ru * z * 2.4 + g.random(2)).reshape(-1, 2))
        Cs.append(np.full((len(T) * 3, 3), g.uniform(.50, 1.0)) * (1 + (g.random(3) - .5) * .10)), Fs.append(np.arange(len(T) * 3).reshape(-1, 3) + k)
        k += len(T) * 3
    return heap, [np.concatenate(v) for v in (Ps, Ns, Us, Cs, Fs)]

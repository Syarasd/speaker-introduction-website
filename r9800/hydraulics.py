"""Jalur hidrolik dan pelumasan R 9800 (backhoe), mengikuti render CAD dan foto lapangan.

Alur minyak:
  blok katup -> slang U -> 20 pipa baja di punggung boom -> palang klem
    8 jalur luar   -> 4 slang lengkung per silinder stick (2 ke pipa ujung rod, 2 ke pangkal)
    8 jalur tengah -> slang pendek -> pipa atas boom -> palang ujung boom -> 4 slang sendi per sisi
                   -> braket sisir di stick -> 4 slang melingkari ekor stick -> silinder bucket
    4 jalur tepi   -> blok T di sisi boom -> 2 slang ke pangkal dan 2 slang ke gland tiap silinder boom
Koordinat (x, z) didigitalkan dari render CAD lalu diputar balik ke pose gambar (galat kecocokan pin 1,5 cm).
"""
import numpy as np

from .mesh import *
from .profiles import P
from .spec import BOOM_HW, PV, STICK_HW, Y_BOOMCYL, Y_CYL

ROW = (1.36, 1.47, 1.58, 1.69)          # deretan slang sendi, di luar pipi stick
FIT = .185                              # panjang fitting dari titik sambung sampai karet terlihat
D3 = lambda d: np.array([d[0], 0, d[1]], float)
P3 = lambda p, y: np.array([p[0], y, p[1]], float)


def fitting(p, d, r):
    """Ujung slang: leher pipa, mur segi enam, kerah, dan ferrule crimp. Karet mulai di p + d * FIT."""
    k = r / .044
    prof = [(r * .74, -.05), (r * .74, .0)]
    out = [lathe(prof + [(r * .80, .0)], p, d, 14, "zinc", .8),
           lathe([(0, 0), (r * 1.36, 0), (r * 1.42, .006), (r * 1.42, .046), (r * 1.36, .052), (r * 1.10, .052)], p, d, 6, "zinc", .9, smooth=1)]
    f = [(r * 1.12, .052), (r * 1.12, .070), (r * 1.27, .074)]
    a = .074
    for _ in range(3):
        f += [(r * 1.27, a + .024), (r * 1.20, a + .028), (r * 1.20, a + .033), (r * 1.27, a + .037)]
        a += .037
    f += [(r * 1.26, FIT + .008), (r * 1.02, FIT + .012)]
    out.append(lathe(f, p, d, 12, "zinc", .9, smooth=30))
    return cat(out)


def pipe(pts, r=.040, bend=.13, mat="dark", seg=9, nb=4):
    return tube(pts, r, seg, mat, bend=bend, nb=nb, dens=.8)


def clamp(p, axis, r, width=.05, up=None):
    """Klem pipa blok ganda dengan dua baut."""
    F = frame_from(axis, up if up is not None else (0, 1, 0))
    m = [prism(rect(-r * 1.9, -r * 1.35, r * 1.9, r * 1.35, .012, 2), -width / 2, width / 2, F, .004, mat="black", dens=.7)]
    for s in (-1, 1):
        m.append(cyl(F @ [s * r * 1.55, r * 1.3, 0], F @ [s * r * 1.55, r * 1.55, 0], .011, 6, "pin", .002, .5))
    return cat(m).xf(t=p)


# ---------------------------------------------------------------- punggung dan atas boom
_TOP = np.array([(1.48, 7.24), (1.64, 7.56), (1.88, 7.872), (2.258, 8.233), (3.418, 8.921), (3.66, 9.045), (3.975, 9.18), (4.314, 9.296), (4.503, 9.348),
                 (4.917, 9.431), (5.377, 9.477), (5.729, 9.48), (6.216, 9.437), (6.663, 9.35), (7.07, 9.228), (7.438, 9.083), (7.77, 8.926), (11.674, 6.765), (12.05, 6.545)])
LOW = [.044 + .088 * k for k in range(10)]            # letak lateral pipa di kaki boom (rapat)
UPY = [.055, .165, .275, .385, .55, .66, .77, .88]    # letak di palang klem (merenggang)


def ontop(x, h):
    """Titik setinggi h tegak lurus punggung boom pada absis x."""
    z = np.interp(x, _TOP[:, 0], _TOP[:, 1])
    e = .05
    d = unit(np.array([2 * e, np.interp(x + e, _TOP[:, 0], _TOP[:, 1]) - np.interp(x - e, _TOP[:, 0], _TOP[:, 1])]))
    return np.array([x - d[1] * h, z + d[0] * h]), d


SP = [1.70, .215, 24]                     # absis, tinggi, dan tekukan (derajat) ujung bawah pipa
VP = [-.24, 7.70, -70]                   # letak port katup dan sudut keluarnya


def spine_end(k, s):
    """Ujung bawah pipa punggung ke-k: posisi dan arah slang."""
    q, d = ontop(SP[0] + .10 * (k % 2), SP[1])
    c, n = np.cos(np.radians(SP[2])), np.sin(np.radians(SP[2]))
    return P3(q, s * LOW[k]), D3(np.array([-d[0] * c + d[1] * n, -d[0] * n - d[1] * c]))


BULK = (4.93, 9.76)                      # sambungan slang pada palang klem punggung
BDIR = np.array([.95, .31])
STA = dict(A=((4.98, 8.87), (.10, -.995)), B=((4.64, 8.79), (.22, -.975)))
MID = ((6.12, 9.80), (-.96, .28)), ((6.02, 9.66), (-.97, .24))       # awal pipa atas boom, dua lapis
FRONT = ((10.94, 7.25), (-.06, -.998))    # fitting slang sendi di ujung boom


def boom_lines():
    out = []
    # 16 pipa punggung ke palang klem, 4 pipa tepi ke blok T
    for s in (-1, 1):
        for k in range(10):
            p0, d0 = spine_end(k, s)
            out.append(fitting(p0, d0, .040))
            xs = np.linspace(2.02 + .10 * (k % 2), 3.05, 4)
            lo = [P3(ontop(x, .16)[0], s * LOW[k]) for x in xs]
            if k < 8:
                hi = [P3(ontop(x, .16 + .10 * t)[0], s * UPY[k]) for x, t in ((3.45, .5), (3.9, 1), (4.3, 1.6))]
                end = P3(BULK, s * UPY[k])
                out.append(pipe([p0 - d0 * .03] + lo + hi + [end - D3(BDIR) * .22, end], .038))
                out.append(fitting(end, D3(BDIR), .040))
                out.append(clamp(P3(ontop(4.28, .30)[0], s * UPY[k]), D3(ontop(4.28, .3)[1]), .040))
            else:
                key = "B" if k == 8 else "A"
                (sx, sz), sd = STA[key]
                xe = 4.50 if key == "B" else 4.84
                e, _ = ontop(xe, .13)
                hi = [P3(ontop(x, .15)[0], s * y) for x, y in ((3.45, LOW[k] + .05), (3.95, .93 + .05 * (k == 9)), (xe - .22, .93 + .05 * (k == 9)))]
                blk = np.array([sx - sd[0] * .30, s * 1.13, sz - sd[1] * .30])
                out.append(pipe([p0 - d0 * .03] + lo + hi + [P3(e, s * 1.02), P3(e, s * 1.13) + [.02, 0, -.10], blk], .040, .12))
                F = np.stack([[0, 1, 0], np.cross([sd[0], 0, sd[1]], [0, 1, 0]), [sd[0], 0, sd[1]]], 1)
                out.append(prism(rect(-.135, -.062, .135, .062, .02, 3), -.06, .09, F, .01, mat="cast").xf(t=blk))
                # pelat braket ke sisi boom
                out.append(box(blk[0] - .07, blk[0] + .07, s * (BOOM_HW - .02), s * 1.10, blk[2] - .10, blk[2] + .02, .01, "dark", .8))
                for y in (1.075, 1.185):
                    a = np.array([sx, s * y, sz]) - D3(sd) * (FIT + .015)
                    out.append(pipe([blk + [0, s * (y - 1.13), 0], a + D3(sd) * .0], .036, 0))
                    out.append(fitting(a, D3(sd), .044))
        # klem berderet di punggung
        for x in (2.25, 2.95):
            q, d = ontop(x, .16)
            A = np.stack([D3(d), [0, 1, 0], [-d[1], 0, d[0]]], 1)
            out.append(box(-.035, .035, s * .01, s * (LOW[9] + .06), -.055, .055, .008, "black", .7).xf(A, P3(q, 0)))
            for k in range(0, 10, 3):
                out.append(cyl(P3(q, s * (LOW[k] + .044)) + A @ [0, 0, .055], P3(q, s * (LOW[k] + .044)) + A @ [0, 0, .068], .014, 6, "pin", .002, .5))
    # palang klem dan dudukannya
    q, d = ontop(4.28, .20)
    A = np.stack([D3(d), [0, 1, 0], [-d[1], 0, d[0]]], 1)
    out.append(box(-.05, .05, -.98, .98, -.035, .035, .008, "dark").xf(A, P3(q, 0)))
    for y in (-.95, -.47, 0, .47, .95):
        out.append(box(-.05, .05, y - .02, y + .02, -.20, 0, .004, "dark", .7).xf(A, P3(q, 0)))
    # delapan pipa di atas boom, dua lapis, melebar ke palang ujung
    for s in (-1, 1):
        for j in range(4):
            lay, col = j % 2, j // 2
            (mx, mz), md = MID[lay]
            y = s * (.09 + .17 * col)
            a = np.array([mx, y, mz])
            out.append(fitting(a, D3(md), .040))
            h = .23 - .11 * lay
            run = [P3(ontop(x, h)[0], y) for x in (6.95, 7.75, 8.95, 9.62 - .13 * j)]
            yo = s * ROW[3 - j]
            xo = 10.02 - .13 * j
            fx, fd = np.array(FRONT[0]), np.array(FRONT[1])
            e = np.array([fx[0], yo, fx[1]])
            out.append(pipe([a + D3(md) * -.02, a - D3(md) * .16] + run + [P3(ontop(xo, h)[0], y), P3(ontop(xo + .10, h)[0], yo), P3(ontop(10.62, .20)[0], yo), e - D3(fd) * .10, e], .038, .12))
            out.append(fitting(e, D3(fd), .042))
        for x in (7.6, 8.93):
            q, d = ontop(x, .17)
            A = np.stack([D3(d), [0, 1, 0], [-d[1], 0, d[0]]], 1)
            out.append(box(-.03, .03, s * .03, s * .33, -.12, .115, .008, "black", .7).xf(A, P3(q, 0)))
        # palang ujung boom menjorok ke luar, dengan sirip penyangga
        q, d = ontop(10.50, .135)
        A = np.stack([D3(d), [0, 1, 0], [-d[1], 0, d[0]]], 1)
        out.append(box(-.07, .07, s * .2, s * (ROW[3] + .07), -.025, .025, .006, "dark").xf(A, P3(q, 0)))
        out.append(prism(np.array([(BOOM_HW - .01, -.02), (ROW[3] + .05, -.02), (BOOM_HW - .01, -.34)]) * [s, 1], -.012, .012, np.stack([[0, 1, 0], A[:, 2], A[:, 0]], 1), .003, mat="dark").xf(t=P3(q, 0)))
        for y in ROW:
            out.append(clamp(P3(ontop(10.50, .20)[0], s * y), D3(d), .040))
    return cat(out)


# ---------------------------------------------------------------- stick
LS = ((12.69, 6.37), (-1.0, .04))        # sambungan bawah (slang sendi)
US = ((14.35, 6.25), (.98, .17))         # sambungan atas (slang ke silinder bucket)


def stick_lines():
    out = []
    for s in (-1, 1):
        for y in ROW:
            a, b = P3(LS[0], s * y), P3(US[0], s * y)
            da, db = D3(unit(np.array(LS[1]))), D3(unit(np.array(US[1])))
            a, b = a - da * FIT, b - db * FIT
            out.append(fitting(a, da, .042)), out.append(fitting(b, db, .042))
            out.append(pipe([a, a - da * .10, (13.10, s * y, 6.235), (13.50, s * y, 6.12), (13.95, s * y, 6.19), b - db * .05, b], .038, .20))
        # dua braket sisir berbentuk U yang menjorok dari pipi stick
        for (x, z, tilt) in ((13.22, 6.20, -16), (13.82, 6.17, 9)):
            R = rot((0, 1, 0), -tilt)
            m = [box(-.10, .10, s * (STICK_HW - .01), s * (ROW[3] + .09), -.075, -.055, .004, "dark"),
                 box(-.10, -.085, s * (STICK_HW - .01), s * (ROW[3] + .09), -.075, .10, .003, "dark", .8), box(.085, .10, s * (STICK_HW - .01), s * (ROW[3] + .09), -.075, .10, .003, "dark", .8),
                 box(-.13, .13, s * (STICK_HW - .005), s * (STICK_HW + .015), -.13, .15, .004, "dark", .8)]
            for y in ROW:
                m.append(clamp((0, s * y, 0), (1, 0, 0), .040, .07, up=(0, 1, 0)))
            out.append(cat(m).xf(R, (x, 0, z)))
    return cat(out)


# ---------------------------------------------------------------- pelumasan dan kabel
def _side_boom(x, z):
    r = np.hypot(x - PV["boomcyl_up"][0], z - PV["boomcyl_up"][1])
    prof = np.array([(.30, .76), (.36, .745), (.395, .70), (.41, .62), (.42, .30), (.445, .16), (.50, .07), (.60, .024), (.765, .022), (.78, 0)])
    return BOOM_HW + (np.interp(r, prof[:, 0], prof[:, 1]) if r < .78 else 0)


def _side_stick(x, z):
    q = P["doubler"]
    a, b = q, np.roll(q, -1, 0)
    c = (b[:, 0] - a[:, 0]) * (z - a[:, 1]) - (b[:, 1] - a[:, 1]) * (x - a[:, 0])
    ins = (c > 0).all() or (c < 0).all()
    if np.hypot(x - PV["stick"][0], z - PV["stick"][1]) < .34:
        return STICK_HW + .30
    return STICK_HW + (.27 if ins else 0)


def thin(path, side, s, r=.0095, clips=.34, mat="rubber"):
    """Pipa grease / kabel tipis menempel di permukaan, dengan klip."""
    q = np.asarray(path, float)
    q = fillet3(np.c_[q, np.zeros(len(q))], .09, 4)[:, :2]
    L = np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T))]
    n = max(8, int(L[-1] / .035))
    t = np.linspace(0, L[-1], n)
    x, z = np.interp(t, L, q[:, 0]), np.interp(t, L, q[:, 1])
    y = np.array([side(a, b) for a, b in zip(x, z)])
    y = np.maximum(y, np.maximum(np.r_[y[1:], y[-1]], np.r_[y[0], y[:-1]])) + r + .003
    X = np.c_[x, s * y, z]
    out = [tube(X, r, 6, mat, dens=.7)]
    for k in np.arange(clips / 2, L[-1], clips):
        i = int(np.argmin(abs(t - k)))
        d = unit(X[min(i + 1, n - 1)] - X[max(i - 1, 0)])
        F = np.stack([d, np.cross([0, s, 0], d), [0, s, 0]], 1)
        out.append(box(-.012, .012, -.024, .024, -.014, .010, .002, "zinc", .6).xf(F if np.linalg.det(F) > 0 else F @ np.diag([1, -1, 1]), X[i]))
    return cat(out)


def boom_grease():
    out = []
    for s in (-1, 1):
        # pin silinder stick, pin boom, dan cincin bos (rute dari render CAD)
        out.append(thin([(7.25, 9.46), (7.18, 9.27), (7.25, 9.18), (7.74, 8.90), (8.69, 8.38)], _side_boom, s))
        out.append(thin([(8.03, 7.72), (8.38, 7.90), (8.80, 8.31)], _side_boom, s))
        out.append(thin([(7.56, 7.62), (7.62, 7.95), (8.02, 8.12), (8.39, 8.05), (8.73, 8.35)], _side_boom, s))
        # kabel lampu kerja
        out.append(thin([(9.32, 8.03), (9.01, 7.57), (8.92, 7.44)], _side_boom, s, .008))
        # jalur sepanjang tepi atas boom
        out.append(thin([(10.7, 7.26), (9.35, 8.01), (8.70, 8.37), (7.75, 8.89), (7.05, 9.19), (6.2, 9.39), (5.6, 9.43), (5.0, 9.40)], _side_boom, s, .011, .55))
    return cat(out)


def stick_grease():
    out = []
    for s in (-1, 1):
        out.append(thin([(14.66, 6.71), (14.50, 6.74), (14.40, 6.50), (13.69, 5.20), (13.86, 5.0)], _side_stick, s))
        out.append(thin([(14.68, 5.58), (14.35, 5.76), (14.01, 5.74), (13.75, 5.25), (13.85, 5.05)], _side_stick, s))
        out.append(thin([(12.85, 5.78), (13.03, 5.63), (13.24, 5.47), (13.72, 5.07)], _side_stick, s))
        out.append(thin([(13.30, 6.08), (13.24, 5.72), (13.12, 5.36), (12.27, 4.33), (11.82, 3.72), (11.72, 2.80)], _side_stick, s))
        # pembagi grease progresif di pipi stick
        out.append(box(13.68, 13.92, s * STICK_HW, s * (STICK_HW + .06), 4.94, 5.06, .008, "zinc"))
    return cat(out)


# ---------------------------------------------------------------- blok port pada silinder (simetris terhadap y lokal)
PORT = dict(boomcyl=dict(A=((.64, .085, .50), (1, 0, 0)), B=((4.16, .085, .555), (-1, 0, 0))),
            stickcyl=dict(P=((.03, .062, .445), (-.99, 0, .14)), Q=((-.06, .175, .315), (-.98, 0, .19))),
            bucketcyl=dict(P=((.10, .062, .50), (-.995, 0, .10)), Q=((.12, .175, .42), (-.995, 0, .10))))


def barrel_ports(name, L, r, gr):
    out = []
    p = PORT[name]
    if name == "boomcyl":
        for s in (-1, 1):
            q, d = np.array(p["A"][0]) * [1, s, 1], np.array(p["A"][1], float)
            a = q - d * FIT
            out += [fitting(a, d, .044), pipe([(a[0] - .10, a[1], r * .7), (a[0] - .10, a[1], a[2]), a], .036, .10, "zinc")]
            q, d = np.array(p["B"][0]) * [1, s, 1], np.array(p["B"][1], float)
            a = q - d * FIT
            out += [fitting(a, d, .044), pipe([(a[0] + .10, a[1], gr * .8), (a[0] + .10, a[1], a[2]), a], .036, .10, "zinc")]
        for x, h in ((p["A"][0][0] - FIT - .10, r), (p["B"][0][0] + FIT + .10, gr)):
            out.append(box(x - .085, x + .085, -.155, .155, h * .80, h + .045, .015, "cyl"))
            for y in (-.13, 0, .13):
                for dx in (-.06, .06):
                    out.append(cyl((x + dx, y, h + .044), (x + dx, y, h + .058), .013, 6, "pin", .002, .5))
        return cat(out)
    for s in (-1, 1):
        q, d = np.array(p["P"][0]) * [1, s, 1], unit(np.array(p["P"][1], float))
        a = q - d * FIT
        h = r + .085
        out.append(fitting(a, d, .040))
        out.append(pipe([a, a - d * .05, (a[0] + .22, a[1], h), (L - .36, a[1], h), (L - .24, a[1], h * .97), (L - .20, a[1], gr * .8)], .034, .10, "cyl"))
        q, d = np.array(p["Q"][0]) * [1, s, 1], unit(np.array(p["Q"][1], float))
        a = q - d * FIT
        out.append(fitting(a, d, .040))
        out.append(pipe([a, a - d * .04, (a[0] + .13, a[1], a[2] - .02), (a[0] + .13, a[1], r * .35)], .036, .09, "zinc"))
    x0 = p["Q"][0][0] + FIT + .02
    out.append(box(x0, x0 + .22, -.225, .225, r * .45, r + .03, .02, "cyl"))
    out.append(box(L - .28, L - .13, -.12, .12, gr * .7, gr + .075, .012, "cyl"))
    for x in np.linspace(.75, L - .75, 4):
        out.append(box(x - .03, x + .03, -.115, .115, r - .03, r + .135, .008, "black", .8))
        for y in (-.105, 0, .105):
            out.append(cyl((x, y, r + .134), (x, y, r + .147), .012, 6, "pin", .002, .5))
        out.append(lathe([(r + .001, -.022), (r + .009, -.018), (r + .009, .018), (r + .001, .022)], (x, 0, 0), (1, 0, 0), 36, "cyl", .6))
    return cat(out)


# ---------------------------------------------------------------- struktur atas: blok katup, motor ayun, jalur pemadam
VX = VP[0]


def valve_port(k, s):
    z = VP[1] - .28 * (k % 2)
    a = np.radians(VP[2])
    return np.array([VX, s * (LOW[k] * 1.14 + .01), z]), np.array([np.cos(a), 0, np.sin(a)])


def upper_lines():
    out = [box(-.78, -.36, -1.10, 1.10, 7.20, 7.96, .02, "cast"), box(-.74, -.42, -1.06, 1.06, 7.94, 8.06, .015, "cast", .8)]
    for y in np.linspace(-.95, .95, 9):
        out.append(cyl((-.58, y, 8.06), (-.58, y, 8.14), .05, 12, "zinc", .006, .7))
        out.append(cyl((-.80, y, 7.5), (-.77, y, 7.5), .06, 12, "zinc", .006, .5))
    for y in (-1.0, 0, 1.0):
        out.append(box(-.80, -.40, y - .05, y + .05, 6.45, 7.22, .006, "white", .6))
    for s in (-1, 1):
        for k in range(10):
            p, d = valve_port(k, s)
            out.append(fitting(p, d, .040))
            out.append(pipe([(-.38, p[1], p[2] + .11), (p[0] - .035, p[1], p[2] + .11), p + d * .01], .036, .07, "zinc"))
            out.append(cyl((-.365, p[1], p[2] + .11), (-.335, p[1], p[2] + .11), .060, 14, "zinc", .004, .7))
    # slang motor ayun: dari manifold tengah ke empat motor
    for mx, my in ((.2, -.45), (.2, .45), (-.75, -.45), (-.75, .45)):
        for k in (-1, 1):
            a, b = np.array([-1.0 + .05 * (mx > 0), my * .75 + k * .09, 5.22]), np.array([mx + .13 * (-1 if mx > 0 else -1), my + k * .07, 4.98])
            da, db = np.array([.55, 0, -.83]), unit(np.array([-.75, 0, .66]))
            out += [fitting(a, da, .030), fitting(b, db, .030)]
            X = settle([(a + da * FIT, da, b + db * FIT, db, np.linalg.norm(a - b) * 1.05 + .22)])[0]
            out.append(tube(X, .030, 9, "rubber", dens=.8))
    # kabel lampu depan kabin dan saluran aktuasi pemadam (merah) antar tabung
    ys = (2.75, 1.85, .95, -.75, -1.65, -2.55)
    pt = []
    for i, y in enumerate(ys):
        x = np.interp(abs(y), [0, 3.5], [-8.02, -7.62])
        pt.append((x, y, 8.32))
        if i < len(ys) - 1:
            y2 = (y + ys[i + 1]) / 2
            pt.append((np.interp(abs(y2), [0, 3.5], [-8.02, -7.62]) + .02, y2, 8.20 if i != 2 else 8.12))
    pt = np.array(pt)
    u = np.linspace(0, len(pt) - 1, 90)
    q = np.stack([np.interp(u, np.arange(len(pt)), pt[:, i]) for i in range(3)], 1)
    c = (1 - np.cos((u % 1) * np.pi)) / 2
    j = np.minimum(u.astype(int), len(pt) - 2)
    q[:, 2] = pt[j, 2] + (pt[j + 1, 2] - pt[j, 2]) * c
    out.append(tube(q, .009, 6, "red"))
    return cat(out)


# ---------------------------------------------------------------- undercarriage: sambungan putar -> motor jalan
def travel_lines(track_y, xc, zc):
    """Delapan slang per sisi keluar dari lubang bundar di balok tengah menuju empat motor."""
    out = []
    for s in (-1, 1):
        c = np.array([-1.955, s * 1.86, 2.18])
        out.append(lathe([(.30, -.02), (.30, .035), (.285, .045), (.235, .045), (.225, .03), (.225, -.02)], c, (-1, 0, 0), 36, "ugrey"))
        out.append(lathe([(.226, .002), (0, .002)][::-1], c, (-1, 0, 0), 30, "inside", .5))
        out.append(bolts(c + [-.045, 0, 0], (-1, 0, 0), .262, 12, .016, .014))
        req = []
        k = 0
        for dx, dz in ((-.2, .2), (.2, .2), (-.2, -.17), (.2, -.17)):
            for j in (-1, 1):
                b = np.array([-xc + .02 + dx + j * .055, s * (track_y - 1.03), zc + dz + .10])
                db = unit(np.array([.50, -s * .12, .85]))
                ang = 2 * np.pi * k / 8
                a = c + np.array([-.02, .135 * np.cos(ang), .135 * np.sin(ang)])
                da = unit(np.array([-1, s * .15, .06]))
                out.append(fitting(b, db, .030))
                out.append(cyl(b - db * .10, b, .040, 12, "zinc", .005, .7))
                req.append((a, da, b + db * FIT, db, np.linalg.norm(a - b) * 1.05 + .12))
                k += 1
        for X in settle(req):
            out.append(tube(X, .030, 9, "rubber", dens=.8))
        # klem bundel
        out.append(box(-2.62, -2.55, s * (1.86 - .26), s * (1.86 + .26), 2.02, 2.06, .006, "dark", .7))
    return cat(out)


# ---------------------------------------------------------------- daftar slang bergerak
def hoses():
    """(nama, simpul A, titik, arah, simpul B, titik, arah, panjang, jari-jari). Titik = awal karet."""
    H = []
    for s in (1, -1):
        t = "L" if s > 0 else "R"
        off = lambda p, d: (np.asarray(p, float) + unit(np.asarray(d, float)) * FIT, unit(np.asarray(d, float)))
        # blok katup -> pipa punggung
        for k in range(10):
            a, da = off(*valve_port(k, s))
            b, db = off(*spine_end(k, s))
            H.append((f"katup_{t}{k}", "upper", a, da, "boom", b, db, 2.42 + .05 * (k % 2) + .006 * k, .040))
        # blok T -> silinder boom
        for j, (y, o) in enumerate(((1.075, -.085), (1.185, .085))):
            for key, L in (("A", 3.05), ("B", 3.20)):
                (x, z), d = STA[key]
                q, dq = PORT["boomcyl"][key]
                H.append((f"boom{key}_{t}{j}", "boom", np.array([x, s * y, z]), D3(unit(np.array(d))), f"boomcyl_barrel_{t}", np.array([q[0], s * o, q[2]]), np.array(dq, float), L + .05 * j, .044))
        # palang klem -> silinder stick
        for k in range(4):
            y = UPY[4 + k]
            o = (-.175, -.062, .062, .175)[k]
            q, dq = PORT["stickcyl"]["P" if abs(o) < .1 else "Q"]
            a, da = off(P3(BULK, s * y), D3(BDIR))
            H.append((f"stick_{t}{k}", "boom", a, da, f"stickcyl_barrel_{t}", np.array([q[0], s * o, q[2]]), unit(np.array(dq, float)), 2.60 if abs(o) < .1 else 2.48, .040))
        # palang klem -> pipa atas boom (jumper pendek)
        for j in range(4):
            (mx, mz), md = MID[j % 2]
            a, da = off(P3(BULK, s * UPY[j]), D3(BDIR))
            b, db = off((mx, s * (.09 + .17 * (j // 2)), mz), D3(md))
            H.append((f"tengah_{t}{j}", "boom", a, da, "boom", b, db, np.linalg.norm(a - b) * 1.028, .040))
        # sendi boom -> stick, deretan sejajar di luar pipi
        for k, y in enumerate(ROW):
            a, da = off(P3(FRONT[0], s * y), D3(FRONT[1]))
            H.append((f"sendi_{t}{k}", "boom", a, da, "stick", P3(LS[0], s * y), D3(unit(np.array(LS[1]))), 2.20 + .035 * k, .042))
        # dua slang tipis pelumasan pusat di sebelah dalam
        for k in range(2):
            H.append((f"grease_{t}{k}", "boom", np.array([10.72, s * (1.10 + .06 * k), 7.33]), D3(unit(np.array([.32, -.95]))), "stick", np.array([12.98, s * (1.10 + .06 * k), 6.13 + .05 * k]), D3(unit(np.array([-.98, .17]))), 2.85 + .06 * k, .014))
        # braket stick -> silinder bucket, melingkari ekor stick
        for k, y in enumerate(ROW):
            o = (-.175, -.062, .062, .175)[k]
            q, dq = PORT["bucketcyl"]["P" if abs(o) < .1 else "Q"]
            dy = y - (Y_CYL + o)
            H.append((f"bucket_{t}{k}", "stick", P3(US[0], s * y), D3(unit(np.array(US[1]))), f"bucketcyl_barrel_{t}", np.array([q[0], s * o, q[2]]), np.array(dq, float),
                      float(np.hypot(2.40 if abs(o) < .1 else 2.44, dy)) + .05, .042))
    return H


# ---------------------------------------------------------------- bentuk slang
HN = 26


def settle(req, n=HN, iters=30):
    """Batang elastis: energi tekuk + gravitasi, ujung dijepit, panjang tetap.

    req: daftar (a, da, b, db, L). Mulai dari kurva Bezier sepanjang L, lalu relaksasi serentak untuk semua slang.
    """
    a, da, b, db, L = (np.array([q[i] for q in req], float) for i in range(5))
    L = np.maximum(L, 1.02 * np.linalg.norm(a - b, axis=1))
    t = np.linspace(0, 1, 2 * n)[None, :, None]
    lo, hi = np.full(len(L), .02), np.full(len(L), 9.0)
    for _k in range(22):
        m = ((lo + hi) / 2)[:, None]
        p1, p2 = (a + da * m / 3)[:, None], (b + db * m / 3)[:, None]
        X = (1 - t) ** 3 * a[:, None] + 3 * t * (1 - t) ** 2 * p1 + 3 * t * t * (1 - t) * p2 + t ** 3 * b[:, None]
        l = np.linalg.norm(np.diff(X, axis=1), axis=2).sum(1)
        lo, hi = np.where(l < L, m[:, 0], lo), np.where(l < L, hi, m[:, 0])
    # sebar titik merata menurut panjang busur
    c = np.concatenate([np.zeros((len(L), 1)), np.cumsum(np.linalg.norm(np.diff(X, axis=1), axis=2), 1)], 1)
    X = np.stack([np.stack([np.interp(np.linspace(0, c[i, -1], n), c[i], X[i, :, j]) for j in range(3)], 1) for i in range(len(L))])
    h = (L / (n - 1))[:, None, None]
    g = np.array([0, 0, -1.0]) * .00042 * L[:, None, None] ** 2
    for _k in range(iters):
        D = np.zeros_like(X)
        D[:, 2:-2] = X[:, :-4] - 4 * X[:, 1:-3] + 6 * X[:, 2:-2] - 4 * X[:, 3:-1] + X[:, 4:]
        X[:, 2:-2] += -.10 * D[:, 2:-2] + g
        for _j in range(3):
            X[:, 0], X[:, 1], X[:, -1], X[:, -2] = a, a + da * h[:, 0], b, b + db * h[:, 0]
            d = X[:, 1:] - X[:, :-1]
            e = np.linalg.norm(d, axis=2, keepdims=True)
            c = d * (.5 * (1 - h / np.maximum(e, 1e-9)))
            X[:, :-1] += c
            X[:, 1:] -= c
    X[:, 0], X[:, 1], X[:, -1], X[:, -2] = a, a + da * h[:, 0], b, b + db * h[:, 0]
    return X


HOSE_TILE = 1.6                         # satu ulangan tekstur slang = 1,6 m


def hose_texture(w=256, h=2048):
    """Karet slang: jejak lilitan kain, debu, gores, dan garis cetak (layline). u keliling, v sepanjang slang."""
    v, u = np.mgrid[0:h, 0:w].astype(np.float32)
    u, v = u / w, v / h

    def pn(fu, fv, seed, o=5, g=.6):
        """noise berulang di kedua arah dengan frekuensi berbeda"""
        r = np.random.default_rng(seed)
        out, a, tot = 0, 1.0, 0.0
        for _ in range(o):
            T = r.random((fv, fu), dtype=np.float32)
            x, y = u * fu, v * fv
            i, j = x.astype(int), y.astype(int)
            tx, ty = x - i, y - j
            tx, ty = tx * tx * (3 - 2 * tx), ty * ty * (3 - 2 * ty)
            i, j, i1, j1 = i % fu, j % fv, (i + 1) % fu, (j + 1) % fv
            out = out + a * ((T[j, i] * (1 - tx) + T[j, i1] * tx) * (1 - ty) + (T[j1, i] * (1 - tx) + T[j1, i1] * tx) * ty)
            tot += a
            a *= g
            fu, fv = fu * 2, fv * 2
        return out / tot
    big, fine = pn(3, 9, 71), pn(32, 256, 72, 3, .7)
    lil = (u * 1 + v * 40) % 1                                  # pita kain pembungkus saat vulkanisasi
    rib = np.minimum(np.abs(lil - .5) * 2, 1)
    seam = np.clip((rib - .86) / .14, 0, 1)
    weave = .5 + .5 * np.sin((u * 26 - v * 520) * 2 * np.pi) * np.sin((u * 26 + v * 520) * 2 * np.pi)
    height = -seam * .9 + weave * .22 + fine * .5
    top = .5 + .5 * np.cos((u - .25) * 2 * np.pi)
    dust = np.clip((big - .36) * 2.3, 0, 1) * (.45 + .4 * top) + .16 * fine + seam * .10
    scuff = np.clip((fine - .66) * 5, 0, 1) * .5
    col = np.array([30, 30, 31], np.float32)[None, None] * (.85 + .4 * fine[..., None])
    # layline: strip tipis dengan blok teks terputus
    line = (np.abs(u - .62) < .030) & (((v * 6) % 1) < .62)
    txt = line & ((np.sin(v * 9000) + np.sin(v * 5300 + 1) > -.2) & (np.abs(u - .62) < .022))
    col[txt] = col[txt] * .45 + np.array([168, 160, 132]) * .55 * (1 - .6 * big[txt][:, None])
    dst = np.array([150, 137, 118], np.float32)
    col = col * (1 - .62 * np.clip(dust, 0, 1)[..., None]) + dst * (.62 * np.clip(dust, 0, 1)[..., None])
    col = col * (1 - .25 * scuff[..., None]) + 92 * .25 * scuff[..., None]
    gx, gy = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / 2, (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / 2
    nn = unit(np.stack([-gx * 1.6, gy * 1.6, np.ones_like(gx)], -1))
    u8 = lambda a: np.clip(np.rint(a), 0, 255).astype(np.uint8)
    rough = .62 + .30 * np.clip(dust, 0, 1)
    orm = np.stack([1 - .25 * seam, rough, np.zeros_like(rough)], -1)
    return u8(col), u8((nn * .5 + .5) * 255), u8(orm * 255)


def hose_mesh(X, r, seg=12):
    """Slang bertekstur: u 0..1 keliling, v dalam satuan HOSE_TILE."""
    m = tube(X, r, seg, "rubber", caps=False)
    m.UV = m.UV / [2 * np.pi * r, HOSE_TILE]
    return m

"""Interior kabin operator menurut foto resmi di halaman produk Liebherr R 9800 G6: panel cat bubuk berbintik, lantai
pelat bordes, meja tombol kanan, layar di leher angsa, menara radio dan AC, kotak aktuator pemadam merah, lemari buzzer,
kursi rajut berjaring dokumen, konsol lengan baja, kursi pelatih. Tuas dan pedal dibuat terpisah supaya bisa bergerak."""
import numpy as np

from .bucket import sloft
from .mesh import *
from .parts import Z, boltrow, decal, extinguisher, frame_out, grab, hinge, latch

FL = 7.862                       # muka karpet
Y0, Y1 = 2.42, 4.45
SEAT = np.array([.78, 3.42])
HEAD = np.array([.82, 3.42, 8.88])


def slope(z):
    """x muka kaca depan pada tinggi z"""
    return 2.16 + (z - 7.84) * (2.40 - 2.16) / (9.86 - 7.84)


def up_x(m, tilt=0, t=(0, 0, 0)):
    """Putar loft (sumbu +x) menjadi tegak: a -> z, c -> x maju. tilt = rebah ke belakang (derajat)."""
    A = np.array([[0, 0, 1], [0, 1, 0], [1, 0, 0]], float)          # x->z, z->x : determinan -1
    A = A @ np.diag([1, -1, 1])
    return m.xf(rot((0, 1, 0), -tilt) @ A, t)


def stitch(path, L=.008, gap=.0045, r=.0011, mat="tooth"):
    """Jahitan nyata: ruas benang pendek yang menyembul dari kain."""
    P = np.asarray(path, float)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    at = lambda q: np.stack([np.interp(q, s, P[:, i]) for i in range(3)], -1)
    out = []
    for t in np.arange(0, s[-1] - L, L + gap):
        out.append(tube(np.stack([at(t), at(t + L)]), r, 4, mat, dens=.5))
    return cat(out)


def arcpath(pts, n=24):
    """Kurva Catmull-Rom halus lewat titik-titik."""
    p = np.asarray(pts, float)
    q = np.concatenate([2 * p[:1] - p[1:2], p, 2 * p[-1:] - p[-2:-1]])
    out = []
    for i in range(1, len(q) - 2):
        t = np.linspace(0, 1, n, endpoint=i == len(q) - 3)[:, None]
        a, b, c, d = q[i - 1], q[i], q[i + 1], q[i + 2]
        out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3))
    return np.concatenate(out)


def screw(c, n, r=.0055, mat="pin"):
    """Sekrup kepala bundar berlubang bintang."""
    F = frame_from(n)
    return cat(lathe([(r * 1.35, 0), (r * 1.35, .0008), (r, .0010), (r * .92, r * .45), (r * .45, r * .62), (r * .42, r * .28), (0, r * .28)], (0, 0, 0), Z, 12, mat, .8)).xf(F, c)


def screws(pts, n, r=.0055, mat="pin"):
    return cat([screw(p, n, r, mat) for p in pts])


def button(mat="green", r=.0125, h=.012, ring="chrome", lit=False):
    """Tombol tekan panel: cincin krom, kerah, tutup cekung."""
    return cat(lathe([(r * 1.38, 0), (r * 1.38, .003), (r * 1.22, .0055), (r * 1.06, .0055), (r * 1.04, .002)], (0, 0, 0), Z, 24, ring, 1.4),
               lathe([(r, .000), (r, h * .8), (r * .90, h), (r * .55, h * .93), (0, h * .90)], (0, 0, 0), Z, 24, mat, 1.6))


def mushroom(mat="red", r=.021):
    """Tombol darurat jamur di atas piringan kuning."""
    return cat(lathe([(r * 1.7, 0), (r * 1.7, .003), (r * .9, .003)], (0, 0, 0), Z, 30, "yellow", 1.4), cyl((0, 0, .002), (0, 0, .020), r * .62, 18, "zinc", .002, 1),
               lathe([(r * .7, .018), (r, .021), (r * 1.02, .028), (r * .86, .036), (r * .4, .040), (0, .041)], (0, 0, 0), Z, 30, mat, 1.8))


def rocker(on=False):
    """Sakelar oval cekung seperti foto: bingkai krom tipis, badan hitam miring."""
    t = np.linspace(0, 2 * np.pi, 28, endpoint=False)
    e = lambda a, b: np.c_[a * np.cos(t), b * np.sin(t)]
    return cat(prism(e(.031, .019), 0, .0035, "xy", .0012, holes=[e(.0275, .0155)], mat="chrome", dens=1.4), prism(e(.027, .015), -.004, .0015, "xy", .001, mat="black", dens=1.4),
               prism(e(.020, .010), .001, .0055, "xy", .002, mat="plastic", dens=1.6), prism(rect(-.004, -.0015, .004, .0015), .0054, .0060, "xy", 0, mat="lamp" if on else "tooth", dens=.6, caps=(False, True)))


def selector(a=35):
    """Sakelar putar bertanda putih."""
    return cat(lathe([(.017, 0), (.017, .003), (.013, .004)], (0, 0, 0), Z, 22, "chrome", 1.2), lathe([(.012, .002), (.012, .014), (.010, .016), (0, .016)], (0, 0, 0), Z, 20, "black", 1.4),
               box(-.0025, .0025, -.013, .013, .014, .023, .001, "black", 1.4), box(-.0008, .0008, .002, .013, .0228, .0234, 0, "tooth", 1)).xf(rot(Z, a))


def bellow_duct(p, r=.03, mat="rubber"):
    from .upper import bellows
    return bellows(p, r, mat)


def louver_vent(w=.20, d=.07):
    """Kisi udara hitam bersirip yang bisa diputar, dengan roda pengatur."""
    m = [prism(rect(-d / 2, -w / 2, d / 2, w / 2, .010, 3), 0, .006, "xy", .002, holes=[rect(-d / 2 + .010, -w / 2 + .010, d / 2 - .010, w / 2 - .010, .005, 2)], mat="black", dens=1.4),
         prism(rect(-d / 2 + .01, -w / 2 + .01, d / 2 - .01, w / 2 - .01), -.022, -.021, "xy", 0, mat="inside", sides=False, caps=(False, True))]
    for k in np.linspace(-w / 2 + .024, w / 2 - .024, 8):
        m.append(box(-d / 2 + .010, d / 2 - .010, -.0012, .0012, -.011, .008, .0005, "plastic", 1.2).xf(rot((1, 0, 0), 28), (0, k, -.004)))
    for k in (-.012, .012):
        m.append(box(-.002 + k, .002 + k, -w / 2 + .012, w / 2 - .012, -.018, -.013, .0005, "plastic", 1))
    m.append(cyl((d / 2 - .016, -w / 2 + .004, .001), (d / 2 - .016, -w / 2 + .008, .001), .010, 16, "black", .001))
    return cat(m)


# ------------------------------------------------------------------ tuas dan pedal: simpul terpisah supaya bisa bergerak
def pods():
    x, y = SEAT
    return dict(tuas_kiri=np.array([1.10, y + .405, 8.320]), tuas_kanan=np.array([1.10, y - .395, 8.320]))


def lever(side):
    """Tuas joystick di asal; engsel di pangkal karet."""
    m = []
    r = [(.062, .000)]
    for k in range(8):                                         # karet bellows berlipat
        q = .061 - .0050 * k
        z = .003 + .0125 * k
        r += [(q, z + .002), (q + .0022, z + .0045), (q + .0018, z + .0062), (q - .0070, z + .0105)]
    m.append(lathe(r + [(.019, .106), (.0165, .112), (.0135, .113)], (0, 0, 0), Z, 40, "rubber", 2.0, smooth=60))
    m.append(cyl((0, 0, .10), (0, 0, .150), .0125, 18, "chrome", .002, 1.2)), m.append(cyl((0, 0, .118), (0, 0, .134), .018, 6, "zinc", .002, 1.2))
    # pegangan ergonomis dua bahan dengan lekuk jari
    st = [(0, .020, -.019, .019, 2.4), (.012, .027, -.026, .024, 2.4), (.030, .0255, -.030, .0215, 2.3), (.044, .0245, -.0275, .0235, 2.3), (.058, .0240, -.0295, .0215, 2.3), (.072, .0240, -.0268, .0240, 2.3), (.086, .0245, -.0285, .0228, 2.3),
          (.104, .0265, -.0260, .0280, 2.5), (.122, .0300, -.0262, .0345, 2.8), (.138, .0310, -.0250, .0390, 3), (.150, .0285, -.0215, .0370, 3), (.156, .0200, -.0150, .0290, 3)]
    m.append(up_x(sloft(st, "black", 32, dens=2.4), -12, (.004, 0, .140)))
    top, A = np.array([.047, 0, .291]), rot((0, 1, 0), -12)
    m.append(prism(rect(-.034, -.024, .022, .024, .010, 3), 0, .003, "xy", .001, mat="plastic", dens=2).xf(A, top + [-.006, 0, -.003]))
    for dx, dy, mt in ((.004, 0, "red"), (-.016, .012, "yellow"), (-.016, -.012, "tooth")):
        m.append(button(mt, .0050, .006, "black").xf(A, top + A @ np.array([dx, dy, .001])))
    m.append(cyl((-.007, 0, 0), (.007, 0, 0), .009, 20, "rubber", .001, 1.6).xf(rot(Z, 90), top + A @ np.array([-.030, 0, .002])))          # roda jempol
    m.append(prism(fillet(np.array([(.040, .213), (.057, .222), (.055, .246), (.042, .250)]), .004, 2), -.0085, .0085, "xz", .002, mat="plastic", dens=1.6))      # pelatuk
    m.append(stitch([(-.012, .0250, .175), (-.006, .0245, .235)], .004, .003, .0006, "zinc"))
    return cat(m)


def pedal(side):
    """Pedal jalan bergerigi dengan tuas tangan; asal di engsel."""
    F = rot((0, 1, 0), -34)
    q = [prism(rect(-.135, -.054, .135, .054, .014, 3), 0, .012, "xy", .003, mat="plastic", dens=1.4), prism(rect(-.120, -.045, .120, .045, .010, 3), .011, .0145, "xy", .001, mat="rubber", dens=1.6)]
    for k in range(13):
        q.append(box(-.112 + .0187 * k - .004, -.112 + .0187 * k + .004, -.040, .040, .0135, .0185, .0015, "rubber", 1.2))
    q += [box(-.12, .10, -.010, .010, -.018, .001, .002, "zinc"), cyl((0, -.034, -.022), (0, .034, -.022), .010, 14, "zinc", .001)]
    s = np.sign(side)
    m = [cat(q).xf(F, (0, 0, .020))]
    m.append(tube([(.06, .045 * s, .055), (.03, .055 * s, .28), (-.10, .060 * s, .54)], .0105, 12, "black", bend=.09, dens=1.3))
    m += [box(.045, .078, .030 * s if s > 0 else -.056, .056 if s > 0 else .030 * s, .035, .075, .003, "zinc"), lathe([(.012, 0), (.018, .006), (.0195, .030), (.0180, .050), (.0195, .070), (.0185, .094), (.012, .104), (0, .106)], (-.083, .060 * s, .505), (-.45, 0, 1), 18, "rubber", 1.6)]
    return cat(m)


def pedal_at():
    return dict(pedal_kiri=np.array([1.60, SEAT[1] + .105, FL + .075]), pedal_kanan=np.array([1.60, SEAT[1] - .105, FL + .075]))


# ------------------------------------------------------------------ kursi
def seat():
    """Kursi udara: rajut di tengah, kulit di sayap, cangkang plastik, jaring dokumen, sabuk, sakelar pneumatik."""
    x, y = SEAT
    m = []
    for s in (-1, 1):                                          # rel ganda bergerigi dan tuas geser
        m += [box(-.33, .33, s * .19 - .020, s * .19 + .020, 0, .012, .002, "zinc"), box(-.31, .31, s * .19 - .013, s * .19 + .013, .012, .030, .003, "black")]
        m += [box(k - .004, k + .004, s * .19 - .0205, s * .19 + .0205, .012, .015, 0, "black", .6) for k in np.linspace(-.28, .28, 15)]
        m.append(boltrow((-.31, s * .19, .012), (.31, s * .19, .012), Z, 2, .009, .006))
    m.append(box(-.25, .25, -.22, .22, .030, .052, .006, "black"))
    r = [(.20, .052)]
    for k in range(8):                                         # karet suspensi berlipat halus
        z = .054 + .0145 * k
        r += [(.214, z + .003), (.219, z + .0065), (.216, z + .009), (.196, z + .0135)]
    m.append(lathe(r, (0, 0, 0), Z, 4, "rubber", 1.6, smooth=1, a0=45).xf(np.diag([1.35, 1.35, 1])))
    m.append(box(-.262, .262, -.240, .240, .170, .206, .012, "plastic", 1.3))
    m += [cyl((.27, -.14, .185), (.33, -.14, .185), .010, 10, "black", .002), cyl((.33, -.17, .185), (.33, -.11, .185), .008, 8, "black", .002)]
    # panel sakelar pneumatik di sisi kiri dan kanan alas
    for s in (-1, 1):
        F = np.array([[-s, 0, 0], [0, 0, 1], [0, s, 0.]]).T
        m.append(prism(rect(-.16, -.024, .14, .026, .012, 3), 0, .010, F, .003, mat="plastic", dens=1.5).xf(t=(0, s * .238, .190)))
        for i, k in enumerate((-.11, -.06, -.01)):
            m.append(prism(rect(-.018, -.012, .018, .012, .004, 2), 0, .006, F @ rot((1, 0, 0), 8), .002, mat="black", dens=1.6).xf(t=(k * -s, s * .248, .191)))
            m.append(prism(rect(-.004, -.001, .004, .001), .006, .0066, F, 0, mat="lamp", caps=(False, True), dens=.6).xf(t=(k * -s, s * .249, .193)))
        m.append(lathe([(.026, 0), (.026, .010), (.021, .014), (0, .014)], (-.10 * 1, s * .247, .190), (0, s, 0), 24, "black", 1.5))
    # bantalan duduk: panel rajut + ujung kulit + sayap; lis dan jahitan ganda
    m.append(sloft([(-.24, .17, .215, .298, 3), (-.21, .200, .206, .318, 4), (-.10, .206, .203, .312, 5), (.05, .206, .203, .311, 5), (.17, .204, .205, .321, 5)], "fabric", 40, rough=.004, dens=1.8, seed=1))
    m.append(sloft([(.166, .206, .205, .3225, 5), (.20, .207, .207, .330, 5), (.245, .198, .212, .325, 4), (.275, .165, .235, .298, 3)], "leather", 40, rough=.004, dens=1.8, seed=21))
    for s in (-1, 1):
        m.append(sloft([(-.22, .035, .22, .325, 3), (-.18, .046, .208, .350, 3.5), (.02, .048, .205, .353, 3.5), (.20, .046, .208, .346, 3.5), (.255, .032, .225, .315, 3)], "leather", 26, rough=.004, dens=1.8, seed=2).xf(t=(0, s * .218, 0)))
        seam = arcpath([(-.20, s * .174, .3225), (-.08, s * .176, .3195), (.06, s * .176, .3190), (.17, s * .175, .3275)])
        m += [tube(seam, .0032, 6, "leather", dens=1.4), stitch(seam + [0, s * .012, .0085]), stitch(seam + [0, -s * .011, .0005])]
    m.append(tube(arcpath([(.168, -.172, .3275), (.170, 0, .3240), (.168, .172, .3275)]), .0030, 6, "leather", dens=1.4)), m.append(stitch(arcpath([(.182, -.17, .3305), (.184, 0, .3285), (.182, .17, .3305)])))
    for z in (-.10, .03):                                      # alur bantalan
        m.append(tube(arcpath([(z, -.17, .3165), (z - .01, 0, .3125), (z, .17, .3165)]), .0022, 5, "seat", dens=1.2))
    # sandaran
    back = [up_x(sloft([(0, .19, -.05, .048, 3), (.04, .205, -.062, .060, 4), (.22, .200, -.055, .068, 5), (.42, .196, -.052, .056, 5), (.58, .186, -.050, .048, 5), (.66, .160, -.040, .038, 3.5)], "fabric", 40, rough=.004, dens=1.8, seed=4))]
    for s in (-1, 1):
        back.append(up_x(sloft([(.02, .035, -.05, .060, 3), (.07, .050, -.062, .105, 3.5), (.24, .050, -.058, .112, 3.5), (.44, .046, -.054, .088, 3.5), (.60, .036, -.045, .056, 3)], "leather", 26, rough=.004, dens=1.8, seed=5)).xf(t=(0, s * .222, 0)))
        sm = arcpath([(.064, s * .174, .07), (.076, s * .170, .24), (.064, s * .166, .42), (.052, s * .156, .60)])
        back += [tube(sm, .0032, 6, "leather", dens=1.4), stitch(sm + [.012, s * .013, 0]), stitch(sm + [.001, -s * .012, 0])]
        back += [cyl((0, s * .055, .62), (0, s * .055, .76), .007, 14, "chrome", .001), lathe([(.017, 0), (.017, .010), (.012, .014), (.008, .014)], (0, s * .055, .655), Z, 18, "black", 1.4)]
    for z in (.15, .27, .39, .51):
        c_ = np.interp(z, [0, .22, .42, .6], [.052, .069, .057, .048])
        back.append(tube(arcpath([(c_ - .002, -.165, z), (c_ + .0005, 0, z - .010), (c_ - .002, .165, z)]), .0022, 5, "seat", dens=1.2))
    back.append(up_x(sloft([(.70, .10, -.030, .035, 3), (.725, .132, -.042, .048, 4), (.82, .138, -.045, .052, 4.5), (.90, .128, -.042, .046, 4), (.935, .095, -.028, .030, 3)], "fabric", 36, rough=.003, dens=1.8, seed=7)))
    for s in (-1, 1):
        back.append(tube(arcpath([(.034, s * .128, .735), (.045, s * .134, .82), (.036, s * .124, .905)]), .0028, 6, "leather", dens=1.4))
    # cangkang belakang plastik, tuas rebah, jaring dokumen berisi formulir
    back.append(up_x(sloft([(-.02, .20, -.098, -.030, 5), (.05, .228, -.112, -.030, 6), (.30, .226, -.108, -.030, 6), (.56, .206, -.096, -.028, 6), (.665, .170, -.078, -.026, 5)], "plastic", 40, dens=1.8, seed=30)))
    zs, ys, X0 = np.linspace(.08, .40, 9), np.linspace(-.145, .145, 8), -.1165
    for i in range(8):                                         # jaring belah ketupat
        for j in range(7):
            for a, b in (((i, j), (i + 1, j + 1)), ((i, j + 1), (i + 1, j))):
                p0, p1 = np.array([X0 - .006, ys[a[1]], zs[a[0]]]), np.array([X0 - .006, ys[b[1]], zs[b[0]]])
                back.append(tube([p0, (p0 + p1) / 2 - [.003, 0, 0], p1], .0024, 5, "net", dens=.7, caps=False))
    back += [tube([(X0 - .004, -.150, .075), (X0 - .004, .150, .075), (X0 - .010, .150, .405), (X0 - .010, -.150, .405)], .0050, 7, "net", closed=True, bend=.02)]
    back.append(decal((X0 + .0012, .005, .300), (0, -1, 0), (0, 0, 1), .21, "form")), back.append(decal((X0 + .0006, .030, .285), (0, -1, .12), (0, .12, 1), .21, "form"))
    back += [decal((X0 + .010, 0, .52), (0, -1, 0), (0, 0, 1), .10, "cab"), screws([(X0 + .008, sy * .19, z) for sy in (-1, 1) for z in (.03, .45)], (-1, 0, 0), .006)]
    m.append(cat(back).xf(rot((0, 1, 0), -11), (-.245, 0, .30)))
    m.append(tube([(-.22, .252, .27), (-.14, .262, .262), (-.02, .262, .285)], .010, 10, "black", bend=.03, dens=1.4))
    for s in (-1, 1):
        m.append(lathe([(.060, 0), (.060, .012), (.045, .020), (0, .020)], (-.235, s * .243, .315), (0, s, 0), 28, "plastic", 1.4))
    # sabuk pengaman: anyaman pipih, gesper merah, penggulung
    def web(path, w=.046):
        c = arcpath(path, 14)
        t = unit(np.gradient(c, axis=0))
        side_ = unit(np.cross(t, np.broadcast_to([.35, 0, 1.], t.shape)))
        return surf(np.stack([c - side_ * w / 2, c + side_ * w / 2], 1), "net", 1.6), surf(np.stack([c + side_ * w / 2 - [0, 0, .0016], c - side_ * w / 2 - [0, 0, .0016]], 1), "net", 1)
    m += list(web([(-.20, .262, .36), (-.13, .205, .386), (-.09, .10, .372), (-.075, -.02, .357), (-.10, -.14, .372), (-.14, -.215, .392)]))
    m += [box(-.185, -.135, -.262, -.225, .315, .415, .008, "black", 1.6), box(-.172, -.148, -.258, -.229, .405, .419, .003, "red", 1.6), box(-.245, -.175, .245, .285, .30, .385, .010, "black", 1.4)]
    return cat(m).xf(t=(x, y, FL))


def pod(side):
    """Konsol lengan dari baja lipat abu-abu seperti foto: baut, kenop kunci, sandaran lengan, tuas pengaman."""
    x, y = SEAT
    yc = y + (.405 if side > 0 else -.395)
    top, w = 8.315, .098
    q = fillet(np.array([(.46, FL + .07), (1.19, FL + .07), (1.27, FL + .16), (1.27, top - .03), (1.23, top), (.60, top), (.46, top - .10)]), [.012, .012, .02, .02, .015, .02, .02], 3)
    m = [prism(q, yc - w, yc + w, "xz", .006, mat="alu", dens=1.6), prism(rect(.66, yc - w + .010, 1.245, yc + w - .010, .012, 3), top - .001, top + .005, "xy", .0015, mat="plastic", dens=1.7)]
    m.append(prism(rect(1.012, yc - .088, 1.188, yc + .088, .02, 4), top + .004, top + .010, "xy", .002, mat="black", dens=1.7))
    m.append(screws([(1.10 + a * .076, yc + b * .076, top + .010) for a in (-1, 1) for b in (-1, 1)], Z, .0045))
    for s in (-1, 1):
        pts = [(.50, FL + .11), (1.21, FL + .11), (.50, top - .14), (1.22, top - .06), (.86, FL + .11), (.86, top - .05)]
        m.append(screws([(px, yc + s * w, pz) for px, pz in pts], (0, s, 0), .0065, "zinc"))
        m.append(prism(rect(.56, FL + .17, 1.13, top - .10, .015, 3), yc + s * w - (.001 if s > 0 else .002), yc + s * w + (.002 if s > 0 else .001), "xz", .001, mat="alu", dens=1.6))
    # kenop kunci hitam di pelat belakang, kisi, label
    m += [lathe([(.024, 0), (.024, .004), (.017, .006), (.0165, .020), (.012, .024), (0, .024)], (.4605, yc, top - .20), (-1, 0, 0), 28, "black", 1.6), prism(circle((0, 0), .034, 30), 0, .002, frame_from((-1, 0, 0)), .0008, mat="chrome", dens=1.2).xf(t=(.4605, yc, top - .20))]
    m.append(screws([(.4595, yc + a, z) for a in (-.078, .078) for z in (FL + .10, FL + .24, top - .13)], (-1, 0, 0), .006, "zinc"))
    for k in range(6):
        m.append(box(.4575, .461, yc - .045, yc + .045, FL + .12 + .013 * k, FL + .126 + .013 * k, 0, "inside", .8))
    # sandaran lengan bertekstur dengan jahitan dan sendi atur
    m.append(sloft([(.40, .040, 0, .045, 3), (.44, .054, -.008, .060, 4), (.62, .056, -.010, .062, 4.5), (.84, .054, -.008, .058, 4.5), (.90, .042, 0, .044, 3)], "leather", 30, dens=1.9, seed=8).xf(t=(0, yc, top + .108)))
    for s in (-1, 1):
        m.append(stitch([(.45, yc + s * .046, top + .164), (.64, yc + s * .047, top + .1665), (.85, yc + s * .046, top + .162)]))
    m += [box(.44, .86, yc - .035, yc + .035, top + .088, top + .102, .004, "black", 1.4), tube([(.55, yc, top + .10), (.55, yc, top - .02)], .015, 14, "black"), lathe([(.024, 0), (.024, .016), (.018, .022), (0, .022)], (.55, yc + side * .016, top + .055), (0, side, 0), 24, "black", 1.4)]
    if side > 0:
        # tuas pengaman hidrolik berkenop merah, speaker kecil, soket
        m += [tube([(1.285, yc + .070, FL + .10), (1.29, yc + .072, top - .06), (1.31, yc + .074, top + .27)], .0065, 12, "chrome", bend=.05, dens=1.4),
              lathe([(0, 0), (.011, .003), (.0155, .016), (.0165, .034), (.0150, .050), (.009, .058), (0, .060)], (1.310, yc + .074, top + .265), (.05, 0, 1), 22, "red", 1.8), box(1.268, 1.302, yc + .052, yc + .092, FL + .07, FL + .15, .004, "zinc")]
        m += [button("black", .013, .012).xf(t=(.72, yc - .045, top + .005)), button("orange", .010, .010).xf(t=(.72, yc + .045, top + .005)), selector(-20).xf(t=(.80, yc, top + .005)), decal((.76, yc, top + .0056), (0, -1, 0), (1, 0, 0), .15, "legL")]
    else:
        m += [rocker(k == 1).xf(rot(Z, 90), (.80 + .062 * k, yc, top + .005)) for k in range(3)] + [decal((.70, yc, top + .0056), (0, -1, 0), (1, 0, 0), .15, "legL")]
    return cat(m)


def desk():
    """Meja tombol kanan: badan gelap, dua pelat perak miring dengan 28 tombol, enam sakelar oval, gagang, kunci kontak, tombol darurat."""
    y0, y1 = Y0 + .064, 2.915
    x0, x1, zf, zr = .66, 1.66, 8.36, 8.30
    m = [prism(fillet(np.array([(x0, FL + .01), (x1, FL + .01), (x1 + .06, zf - .06), (x1 + .04, zf), (x0 + .01, zr), (x0, zr - .02)]), [.01, .02, .03, .02, .02, .01], 3), y0, y1, "xz", .008, mat="plastic", dens=1.4)]
    # rusuk dan pintu bawah
    for x in np.linspace(x0 + .14, x1 - .10, 6):
        m.append(box(x - .005, x + .005, y1 - .002, y1 + .008, FL + .08, zr - .10, .002, "plastic", 1.2))
    m += [prism(rect(x0 + .06, FL + .06, x1 - .06, FL + .10, .01, 2), y1, y1 + .012, "xz", .003, mat="plastic", dens=1.4), screws([(x, y1 + .012, FL + .08) for x in np.linspace(x0 + .1, x1 - .1, 5)], (0, 1, 0))]
    # bidang kerja: naik ke depan dan rebah ke arah operator (+y)
    a = unit(np.array([0, -1, .10]))                           # kanan bagi operator yang menoleh
    d = unit(np.array([1, 0, (zf - zr) / (x1 - x0)]))
    n = unit(np.cross(a, d))
    F = np.stack([a, d, n], 1)
    c = np.array([(x0 + x1) / 2, (y0 + y1) / 2, (zf + zr) / 2 + .018])
    W2, L2 = (y1 - y0) / 2 - .012, .47
    m.append(prism(rect(-W2, -L2, W2, L2, .016, 3), -.030, 0, F, .004, mat="plastic", dens=1.6).xf(t=c))
    put = lambda q, u, v, h=0.0, A=None: q.xf(F if A is None else F @ A, c + F @ np.array([u, v, h]))
    col = dict(g="green", r="red", y="yellow", k="black", w="tooth", b="blue", o="orange")
    pat = ("gryk", "ggrw", "kgyr", "wgrk", "gkrb", "yggr", "kwrg")
    for i, v0 in enumerate((-.055, .255)):                     # dua pelat perak
        m.append(put(prism(rect(-W2 + .014, -.128, W2 - .014, .128, .006, 2), 0, .0035, "xy", .001, mat="alu", dens=1.8), 0, v0))
        m.append(put(screws([(sx * (W2 - .026), sy * .118, .0035) for sx in (-1, 1) for sy in (-1, 1)], Z, .004), 0, v0))
        m.append(put(decal((0, 0, .0040), (1, 0, 0), (0, 1, 0), (W2 - .034) * 2, "legA" if i else "legB", h=.232), 0, v0))
        for r_ in range(4):
            for k in range(4):
                ch = pat[(i * 4 + r_) % 7][k]
                u, v = -W2 + .062 + k * (2 * W2 - .124) / 3, .092 - .057 * r_
                q = button(col[ch], .0118, .013) if not (r_ == 0 and k == 3) else selector(30 - 60 * i)
                m.append(put(q, u, v0 + v, .0035))
    for k in range(6):                                         # deret sakelar oval seperti foto
        m.append(put(rocker(k in (1, 4)), (-W2 + .058) + (k % 3) * (W2 - .058), -.235 - .055 * (k // 3), 0))
        m.append(put(prism(rect(-.036, -.025, .036, .025, .008, 2), 0, .0016, "xy", .0005, mat="black", dens=1.4), (-W2 + .058) + (k % 3) * (W2 - .058), -.235 - .055 * (k // 3), -.0004))
    m.append(put(mushroom(), W2 - .055, -.385, 0)), m.append(put(decal((0, 0, .0008), (1, 0, 0), (0, 1, 0), .15, "estop"), -.045, -.385, 0))
    # gagang, kunci kontak bergantungan, soket 12 V, USB
    m.append(put(grab((-W2 + .02, -.405, 0), (-W2 + .02, -.215, 0), Z, .055, .010, "black"), 0, 0))
    m += [put(cyl((0, 0, 0), (0, 0, .008), .016, 24, "chrome", .002, 1.4), 0, -.440 + .0), put(box(-.0015, .0015, -.011, .011, .004, .034, .001, "zinc", 1.4), 0, -.440), put(tube(np.c_[.0 * np.linspace(0, 1, 16), .013 * np.cos(np.linspace(0, 2 * np.pi, 16, endpoint=False)), .038 + .013 * np.sin(np.linspace(0, 2 * np.pi, 16, endpoint=False))], .0012, 5, "zinc", closed=True), 0, -.440)]
    m.append(put(box(-.012, .012, -.0015, .0015, -.028, .012, .001, "red", 1.4), 0, -.452, .012))
    for u in (-.075, .075):
        m += [put(lathe([(.016, 0), (.016, .003), (.012, .004), (.011, -.012), (0, -.012)], (0, 0, 0), Z, 20, "black", 1.4), u, .425), put(prism(rect(-.013, -.007, .013, .007, .002, 2), 0, .003, "xy", .0006, mat="black", dens=1.4), u + .042 * np.sign(u) * .0 + (.0), .392)]
    # tempat gelas dengan botol minum
    cp = c + F @ np.array([0, .425, 0])
    m += [lathe([(.040, .003), (.043, .004), (.043, .000), (.036, -.001), (.035, -.05), (0, -.05)], cp, Z, 30, "black", 1.4)]
    m.append(lathe([(0, -.045), (.030, -.045), (.033, -.04), (.033, .035), (.0315, .040), (.033, .045), (.033, .100), (.028, .122), (.0135, .140), (.0135, .148)], cp, Z, 30, "blue", 1.6)), m.append(lathe([(.0155, .146), (.0155, .162), (.013, .165), (0, .165)], cp, Z, 24, "tooth", 1.4))
    return cat(m)


def display():
    """Layar 10,5 inci berbingkai abu dengan F1-F8 pada leher angsa, seperti foto resmi."""
    c = np.array([1.58, 2.83, 8.80])
    F = frame_out(HEAD - c)
    w, h = .213, .160
    W, H = .134, .105
    m = [prism(rect(-W, -H - .010, W, H, .020, 5), -.040, 0, F, .008, holes=[rect(-w / 2, -h / 2 + .012, w / 2, h / 2 + .012, .003, 2)], mat="alu", dens=2),
         prism(rect(-W - .005, -H - .015, W + .005, H + .005, .024, 5), -.034, -.012, F, .006, mat="rubber", dens=1.6), prism(rect(-W + .014, -H + .010, W - .014, H - .014, .012, 3), -.066, -.038, F, .006, mat="plastic", dens=1.4)]
    for k in range(7):
        m.append(prism(rect(-W + .03, -.066 + .018 * k, W - .03, -.060 + .018 * k), -.0675, -.066, F, .0, mat="inside", dens=.6))
    m.append(panel(np.array([0, .012, -.003]), w, h, "scr1").xf(F))
    m.append(decal((0, H - .0095, .0006), (1, 0, 0), (0, 1, 0), .082, "logo").xf(F))
    for k in range(8):
        u = -W + .034 + k * (2 * W - .068) / 7
        m += [prism(rect(u - .0105, -H - .002, u + .0105, -H + .012, .002, 2), -.001, .0045, F, .0012, mat="plastic", dens=1.8), decal((u, -H + .005, .0047), (1, 0, 0), (0, 1, 0), .016, f"f{k + 1}").xf(F)]
    m += [prism(circle((W - .012, .02 + k * .012), .002, 10), 0, .0012, F, 0, mat="red" if k else "green", dens=.8) for k in range(2)]
    out = [cat(m).xf(t=c)]
    b = c - F[:, 2] * .066
    base = np.array([1.622, 2.866, 8.378])
    g = arcpath([base, base + [0, .02, .12], (base + b) / 2 + [.055, .035, .06], b - F[:, 2] * .05 + [0, 0, -.02], b], 20)
    m2 = tube(g, .0105, 12, "black", dens=1.4)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(g, axis=0), axis=1))]
    out += [m2] + [lathe([(.0105, -.002), (.0122, 0), (.0105, .002)], np.array([np.interp(q, s, g[:, i]) for i in range(3)]), unit(np.array([np.interp(q + .002, s, g[:, i]) - np.interp(q, s, g[:, i]) for i in range(3)])), 12, "black", 1) for q in np.arange(.02, s[-1] - .02, .0062)]
    out += [lathe([(.034, 0), (.034, .006), (.020, .016), (.012, .018)], base, Z, 24, "black", 1.4), cyl(b, b + F[:, 2] * .004, .026, 20, "black", .003, 1.4)]
    out.append(tube(arcpath([b + F[:, 0] * .06 + F[:, 2] * .02, b + F[:, 0] * .07 - [0, 0, .10], (1.72, 2.70, 8.62), (1.735, 2.60, 8.47), (1.74, 2.52, 8.34)]), .0045, 7, "rubber"))
    return cat(out)


def panel(c, w, h, mat):
    """Layar dengan UV 0..1 penuh; di penampil diganti gambar langsung."""
    P = np.array([(-w / 2, -h / 2, 0), (w / 2, -h / 2, 0), (w / 2, h / 2, 0), (-w / 2, h / 2, 0)]) + np.asarray(c, float)
    UV = np.array([(0, 1), (1, 1), (1, 0), (0, 0)], float)
    T = [[0, 1, 2], [0, 2, 3]]
    return Mesh(P[T], np.broadcast_to([0, 0, 1.], (2, 3, 3)), UV[T], chart(), None, MID[mat])


def camera_monitor(c, n, w, mat, mount):
    F = frame_out(n)
    h = w * .60
    W, H = w / 2 + .012, h / 2 + .012
    m = [prism(rect(-W, -H - .014, W, H, .008, 4), -.024, 0, F, .004, holes=[rect(-w / 2, -h / 2, w / 2, h / 2, .002, 2)], mat="black", dens=1.8), prism(rect(-W + .012, -H, W - .012, H - .012, .008, 3), -.034, -.022, F, .003, mat="plastic", dens=1.4),
         panel((0, 0, -.003), w, h, mat).xf(F), prism(rect(-W - .001, H - .002, W + .001, H + .001), -.024, .016, F, .001, mat="black", dens=1.2)]
    for x in np.linspace(-w * .36, w * .36, 6):
        m.append(prism(rect(x - .007, -H - .010, x + .007, -H - .003, .002, 2), -.001, .0025, F, .0008, mat="plastic", dens=1.6))
    m.append(prism(circle((w * .46, -H - .0065), .0015, 8), 0, .0008, F, 0, mat="green"))
    out = [cat(m).xf(t=c)]
    b = np.asarray(c, float) - F[:, 2] * .034
    mount = np.asarray(mount, float)
    out += [cyl(b, b - F[:, 2] * .014, .017, 18, "black", .002, 1.2), lathe([(0, -.014), (.010, -.010), (.014, 0), (.010, .010), (0, .014)], b - F[:, 2] * .024, Z, 16, "black", 1.2), tube([b - F[:, 2] * .024, mount], .0075, 12, "zinc"), cyl(mount, mount + unit(mount - b) * .010, .022, 18, "black", .002, 1.2)]
    out.append(tube(arcpath([b + F[:, 0] * .03, b + F[:, 0] * .035 - F[:, 2] * .03 - [0, 0, .07], mount - [0, 0, .12], mount - [0, 0, .30]]), .0038, 7, "rubber"))
    return cat(out)


def tower():
    """Menara abu-abu: radio, dua pengendali AC, pelat kosong bersekrup, kotak sistem armada di atas, handset di samping."""
    from .upper import loft_flat
    c = np.array([1.80, 4.085, FL + .20])
    F = frame_out(np.array([HEAD[0] - c[0], HEAD[1] - c[1], 0]))
    w0, w1, H = .125, .165, .70
    fr = lambda v: .045 + .02 * v
    S = lambda v, w, d: [(-w, v, -d), (w, v, -d), (w, v, fr(v)), (-w, v, fr(v))]
    m = [loft_flat([S(0, w0, .15), S(.12, w0 + .02, .16), S(H - .05, w1, .18), S(H, w1 - .008, .170)], "plastic", 1.8)]
    e = unit(np.array([0, 1, .02]))
    at = lambda u, v, o=.002: np.array([u, v, fr(v) + o])
    for v, name in ((.585, "radio"), (.470, "ac"), (.355, "ac")):
        m += [prism(rect(-.128, v - .046, .128, v + .046, .006, 3), 0, .008, "xy", .002, mat="black", dens=1.6).xf(t=(0, 0, fr(v))), decal(at(0, v, .0088), (1, 0, 0), e, .246, name, "screen")]
        m.append(screws([at(sx * .121, v + sy * .040, .008) for sx in (-1, 1) for sy in (-1, 1)], (0, 0, 1), .0032))
        if name == "ac":
            for x in (-.101, -.070, .070, .101):
                for y in (-.017, .017):
                    m.append(button("black", .0088, .006, "chrome").xf(t=at(x, v + y, .0085)))
        else:
            m += [prism(rect(-.018 + .021 * i, v - .034, -.003 + .021 * i, v - .025, .002, 2), 0, .0035, "xy", .001, mat="plastic", dens=1.6).xf(t=at(0, v, .0088) * [0, 0, 1]) for i in range(6)]
    m.append(lathe([(.020, 0), (.020, .010), (.0185, .014), (.010, .0145), (0, .0145)], at(-.088, .585, .009), (0, 0, 1), 32, "black", 1.8)), m.append(box(-.0008, .0008, .008, .018, .0232, .0238, 0, "tooth").xf(t=at(-.088, .585, 0)))
    m.append(lathe([(.009, 0), (.009, .010), (0, .011)], at(.100, .600, .009), (0, 0, 1), 20, "black", 1.6))
    for v, h in ((.245, .046), (.140, .046), (.045, .034)):
        m += [prism(rect(-.112, v - h, .112, v + h, .004, 2), 0, .003, "xy", .001, mat="plastic", dens=1.8).xf(t=(0, 0, fr(v))), screws([at(sx * .100, v + sy * (h - .012), .003) for sx in (-1, 1) for sy in (-1, 1)], (0, 0, 1), .0042)]
    m += [decal(at(.050, .245, .0036), (1, 0, 0), e, .08, "oil"), decal(at(-.03, .140, .0036), (1, 0, 0), e, .13, "plate")]
    # kotak sistem armada putih dengan layar merah
    m += [box(-.105, .105, H + .002, H + .108, -.115, .045, .006, "speckle", 1.8), decal((.0, H + .056, .0456), (1, 0, 0), (0, 1, 0), .19, "fms", h=.088), tube(arcpath([(.06, H + .107, -.05), (.062, H + .15, -.05), (.063, H + .23, -.052)]), .0035, 8, "black"), screws([(sx * .095, H + sy, .045) for sx in (-1, 1) for sy in (.012, .098)], (0, 0, 1), .0035)]
    out = [cat(m).xf(F, c)]
    out += [tube([c - [0, 0, .02], c + [0, 0, .02]], .055, 20, "plastic"), cyl((c[0], c[1], FL), (c[0], c[1], FL + .20), .035, 20, "zinc", .004), cyl((c[0], c[1], FL), (c[0], c[1], FL + .010), .085, 28, "zinc", .003), boltrow((c[0] - .06, c[1], FL + .010), (c[0] + .06, c[1], FL + .010), Z, 2, .009, .007)]
    # handset radio di klip dengan kabel keriting yang menggantung di sisi menara
    p = c + F @ np.array([.196, .56, -.05])
    A = F @ rot((0, 1, 0), 78)
    out.append(cat(prism(rect(-.028, -.058, .028, .058, .013, 4), -.017, .013, "xy", .005, mat="black", dens=1.8), *[box(-.017, .017, -.040 + .0065 * k, -.0375 + .0065 * k, .012, .0140, 0, "inside", .8) for k in range(8)], prism(rect(-.034, -.012, -.026, .034, .003, 2), -.008, .008, "xy", .002, mat="plastic", dens=1.4), screws([(0, .046, .013)], Z, .003), box(-.012, .012, -.02, .02, -.028, -.016, .003, "zinc")).xf(A, p))
    t = np.linspace(0, 1, 260)
    P0, P1 = p + [0, 0, -.058], c + F @ np.array([.150, .30, -.03])
    mid = (P0 + P1) / 2 + F @ np.array([.09, -.26, 0])
    base = ((1 - t) ** 2)[:, None] * P0 + (2 * t * (1 - t))[:, None] * mid + (t ** 2)[:, None] * P1
    tg = unit(np.gradient(base, axis=0))
    n1 = unit(np.cross(tg, F[:, 2]))
    n2 = np.cross(tg, n1)
    a = t * 2 * np.pi * 34
    env = .0065 * np.clip(np.sin(np.pi * t) * 6, 0, 1)
    out.append(tube(base + n1 * (np.cos(a) * env)[:, None] + n2 * (np.sin(a) * env)[:, None], .0019, 5, "rubber", caps=False))
    return cat(out)


def fire_valve():
    """Kotak aktuator pemadam merah dengan katup bola bergagang kuning di pilar kanan."""
    y = Y0 + .062
    m = [box(.86, 1.02, y + .016, y + .022, 8.78, 9.42, .002, "zinc", 1.4), boltrow((.94, y + .022, 8.81), (.94, y + .022, 9.39), (0, 1, 0), 2, .008, .006)]
    m += [box(.872, 1.008, y + .022, y + .110, 8.90, 9.055, .006, "red", 2), decal((.94, y + .1106, 8.975), (-1, 0, 0), Z, .118, "firebox"), screws([(.94 + a * .058, y + .110, z) for a in (-1, 1) for z in (8.912, 9.043)], (0, 1, 0), .004)]
    v = np.array([.94, y + .066, 9.055])
    m += [cyl(v, v + [0, 0, .030], .016, 6, "brass", .002, 1.6), cyl(v + [0, 0, .028], v + [0, 0, .080], .019, 20, "brass", .003, 1.6), cyl(v + [0, 0, .078], v + [0, 0, .104], .016, 6, "brass", .002, 1.6), cyl(v + [0, .015, .054], v + [0, .034, .054], .008, 12, "brass", .001, 1.4)]
    m.append(prism(fillet(np.array([(-.012, -.010), (.110, -.007), (.118, 0), (.110, .007), (-.012, .010)]), .004, 3), 0, .004, np.array([[-1, 0, 0], [0, 0, 1], [0, 1, 0.]]).T, .001, mat="yellow", dens=1.8).xf(rot((0, 1, 0), 12), v + [0, .032, .054]))
    m += [cyl(v + [.015, 0, .054], v + [.046, 0, .054], .007, 12, "brass", .001, 1.4), cyl(v + [.052, -.004, .054], v + [.052, .012, .054], .022, 26, "black", .002, 1.6), decal(v + [.052, .0125, .054], (-1, 0, 0), Z, .040, "gauge")]
    m += [tube(arcpath([v + [0, 0, .10], v + [0, -.004, .20], v + [-.02, -.030, .34], v + [-.02, -.035, .70]]), .0070, 10, "zinc"), tube(arcpath([(.905, y + .066, 8.90), (.905, y + .060, 8.80), (.900, y + .032, 8.62), (.900, y + .026, 8.02)]), .0080, 10, "red")]
    m += [tube(v + np.c_[.030 + .012 * np.cos(np.linspace(0, 6.28, 14, endpoint=False)), .030 + 0 * np.linspace(0, 1, 14), .030 + .012 * np.sin(np.linspace(0, 6.28, 14, endpoint=False))], .0012, 5, "zinc", closed=True), decal((.972, y + .112, 9.015), (-1, 0, .1), Z, .034, "tag")]
    m += [cyl((.90, y + .012, z), (.90, y + .034, z), .013, 14, "zinc", .001) for z in (8.62, 8.30)]
    return cat(m)


def cabinet():
    """Lemari berbintik di sudut belakang kanan: buzzer alarm, label, baut, engsel, papan jepit."""
    x0, x1, y0, y1, zt = -.166, .30, Y0 + .064, 2.80, 8.86
    m = [box(x0, x1, y0, y1, FL, zt, .010, "speckle", 1.4), prism(rect(y0 + .012, FL + .05, y1 - .012, zt - .012, .012, 3), x1 - .001, x1 + .010, "yz", .004, mat="speckle", dens=1.5)]
    m += [decal((x1 + .0104, (y0 + y1) / 2 + .02, zt - .062), (0, 1, 0), Z, .13, "buzzer"), lathe([(.030, 0), (.030, .006), (.026, .012), (.012, .013), (.011, .006), (0, .006)], (x1 + .010, (y0 + y1) / 2, zt - .15), (1, 0, 0), 30, "black", 1.8)]
    m += [cyl((x1 + .021, (y0 + y1) / 2 + .019 * np.cos(q), zt - .15 + .019 * np.sin(q)), (x1 + .0235, (y0 + y1) / 2 + .019 * np.cos(q), zt - .15 + .019 * np.sin(q)), .0026, 8, "inside", 0) for q in np.linspace(0, 2 * np.pi, 10, endpoint=False)]
    m.append(cat([lathe([(.011, 0), (.011, .002), (.0085, .0035), (.008, .008), (.003, .009), (0, .006)], (x1 + .010, yy, z), (1, 0, 0), 20, "zinc", 1.4) for yy, z in ((y0 + .05, zt - .25), (y1 - .05, zt - .40), (y0 + .06, zt - .60), (y1 - .05, zt - .80))]))
    m += [latch((x1 + .010, y1 - .06, zt - .55), (1, 0, 0)), hinge((x1 + .004, y0 + .010, zt - .2), (1, 0, 0), .08), hinge((x1 + .004, y0 + .010, FL + .2), (1, 0, 0), .08), decal((x1 + .0106, (y0 + y1) / 2, 8.10), (0, 1, 0), Z, .17, "keep")]
    # papan jepit, pulpen, helm putih di atas lemari
    b = np.array([.05, 2.66, zt])
    R = rot(Z, 24)
    m += [box(-.12, .12, -.155, .155, .001, .005, .001, "plastic", 1.6).xf(R, b), decal((0, -.010, .0062), (0, 1, 0), (-1, 0, 0), .20, "form", h=.20).xf(R @ rot(Z, 0), b), box(-.125, -.095, -.04, .04, .004, .014, .003, "chrome", 1.4).xf(R, b), cyl((.02, -.10, .011), (.13, -.06, .011), .0042, 10, "blue", .001, 1.4).xf(R, b)]
    return cat(m)


def helmet(c, yaw=0):
    """Helm putih dengan rusuk dan pet."""
    t = np.linspace(0, np.pi / 2, 12)
    dome = lathe([(.112 * np.cos(a), .115 * np.sin(a)) for a in t], (0, 0, 0), Z, 40, "tooth", 1.6, smooth=80).xf(np.diag([1.18, 1, 1]))
    rim = tube(np.c_[.136 * np.cos(np.linspace(0, 2 * np.pi, 40, endpoint=False)), .115 * np.sin(np.linspace(0, 2 * np.pi, 40, endpoint=False)), np.full(40, .002)], .0035, 8, "tooth", closed=True)
    vis = surf(np.stack([np.stack([(.128 + .055 * u * np.cos(a) ** .6) * np.cos(a), .112 * np.sin(a) * (1 + .1 * u), -.002 - .014 * u + 0 * a], -1) for u in (0, .5, 1) for a in [np.linspace(-1.15, 1.15, 20)]], 0), "tooth", 1.6)
    rib = [tube(arcpath([(-.125, y, .030), (-.06, y, .098), (.02, y, .114), (.115, y, .052)]), .006, 8, "tooth", dens=1.4) for y in (-.026, 0, .026)]
    m = cat(dome, rim, vis, *rib, decal((.118, 0, .062), (0, 1, 0), (-.55, 0, 1), .072, "logo2"))
    from .upper import fixwind
    return fixwind(m).xf(rot(Z, yaw), c)


def vest(x, y, z):
    """Rompi oranye tergantung pada kait: lipatan kain dan pita pantul."""
    u, v = np.meshgrid(np.linspace(-1, 1, 44), np.linspace(0, 1, 36), indexing="ij")
    w = .07 + .15 * np.clip(v / .22, 0, 1) ** .6 + .015 * v
    fold = .020 * np.sin(u * 9 + v * 2.2) * (.25 + v) + .012 * np.sin(u * 17 - v * 3) * v
    X = np.stack([x + .045 + fold + .02 * (1 - u ** 2), y + u * w, z - .70 * v - .035 * np.abs(u) * (v < .2)], -1)
    m = []
    for a, b, mt in ((0, .44, "orange"), (.44, .52, "tooth"), (.52, .72, "orange"), (.72, .80, "tooth"), (.80, 1, "orange")):
        i, j = int(round(a * 35)), int(round(b * 35)) + 1
        m.append(surf(X[:, i:j], mt, 1.6)), m.append(surf(X[::-1, i:j] - [.003, 0, 0], mt, 1))
    from .upper import fixwind
    return cat(*m)


def trainer():
    """Kursi pelatih lipat di kiri belakang: rangka baja, bantalan rajut, engsel, sabuk."""
    x, y = -.02, 4.13
    m = [box(-.05, .02, -.215, .215, .16, 1.02, .008, "plastic", 1.5), sloft([(0, .17, 0, .055, 4), (.03, .20, -.006, .078, 5), (.40, .20, -.006, .078, 5), (.44, .17, 0, .055, 4)], "fabric", 34, rough=.004, dens=1.8, seed=12).xf(np.array([[0, 0, 1], [0, 1, 0], [1, 0, 0]]) @ np.diag([1, -1, 1]), (.018, 0, .54)),
         sloft([(0, .17, 0, .060, 4), (.03, .20, -.006, .084, 5), (.36, .20, -.006, .084, 5), (.40, .17, 0, .060, 4)], "fabric", 34, rough=.004, dens=1.8, seed=11).xf(np.array([[0, 0, 1], [0, 1, 0], [1, 0, 0]]) @ np.diag([1, -1, 1]), (.055, 0, .12)), box(.03, .056, -.19, .19, .10, .54, .006, "black", 1.4)]
    for s in (-1, 1):
        m += [cyl((-.01, s * .212, .52), (-.01, s * .238, .52), .032, 24, "zinc", .003, 1.4), cyl((-.01, s * .236, .52), (-.01, s * .246, .52), .014, 6, "pin", .002, 1.2), box(-.05, -.02, s * .20 - .02, s * .20 + .02, 0, .18, .004, "zinc")]
        m.append(tube(arcpath([(.100, s * .165, .57), (.104, s * .166, .76), (.099, s * .165, .95)]), .003, 6, "leather")), m.append(tube(arcpath([(.144, s * .165, .15), (.148, s * .166, .32), (.143, s * .165, .49)]), .003, 6, "leather"))
    return cat(m).xf(rot(Z, -8), (x, y, FL + .02))


def interior():
    """Bagian diam kabin."""
    m = []
    yi0, yi1 = Y0 + .062, Y1 - .062
    # lantai pelat bordes, bibir siku, sekrup, karpet karet operator
    m.append(box(-.175, 2.10, yi0, yi1, 7.835, FL - .001, 0, "tread", 1.5))
    m.append(prism(rect(.36, 2.93, 1.44, 3.93, .05, 4), FL - .002, FL + .005, "xy", .002, mat="rubber", dens=1.6))
    for y in np.arange(2.97, 3.91, .024):
        m.append(box(.40, 1.40, y - .004, y + .004, FL + .004, FL + .0075, .001, "rubber", 1.1))
    for y, s in ((yi0, 1), (yi1, -1)):
        m += [prism(ccw(np.array([(y, FL), (y + s * .045, FL), (y + s * .045, FL + .003), (y + s * .004, FL + .003), (y + s * .004, FL + .07), (y, FL + .07)])), -.16, 2.02, "yz", .0005, mat="alu", dens=1.4), screws([(x, y + s * .030, FL + .003) for x in np.linspace(-.08, 1.9, 9)], Z, .0055, "zinc")]
    # ambang depan dengan tiga kisi dan pipa udara
    m.append(prism(fillet(np.array([(1.90, FL), (slope(7.95) - .07, FL), (slope(8.00) - .07, 8.00), (1.96, 8.00)]), [0, 0, .01, .03], 3), yi0, yi1, "xz", .004, mat="alu", dens=1.6))
    m += [louver_vent().xf(t=(2.045, y, 8.001)) for y in (2.78, 3.42, 4.02)] + [screws([(1.93, y, 7.935) for y in np.linspace(yi0 + .1, yi1 - .1, 8)], unit((-1, 0, .4)), .0055, "zinc")]
    # pilar dan lis berbintik, karet jendela, sekrup
    for y, s in ((yi1, -1), (yi0, 1)):
        m += [box(-.17, slope(7.9) - .08, y, y + s * .012, FL, 7.985, .003, "speckle", 1.5), box(.86, 1.02, y, y + s * .016, FL, 9.84, .004, "speckle", 1.5), box(-.17, .045, y, y + s * .014, FL, 9.84, .004, "speckle", 1.5), box(-.17, slope(9.8) - .09, y, y + s * .020, 9.765, 9.845, .004, "speckle", 1.5)]
        q = np.array([(slope(7.9) - .19, 7.9), (slope(7.9) - .07, 7.9), (slope(9.84) - .07, 9.84), (slope(9.84) - .19, 9.84)])
        m.append(prism(q, y, y + s * .020, "xz", .004, mat="speckle", dens=1.5))
        m += [screws([(.94, y + s * .016, z) for z in (8.05, 8.45, 9.55, 9.78)], (0, s, 0), .007, "zinc"), screws([(-.06, y + s * .014, z) for z in (8.05, 9.0, 9.7)], (0, s, 0), .007, "zinc"), screws([(slope(z) - .13, y + s * .020, z) for z in (8.10, 8.75, 9.35, 9.75)], (0, s, 0), .006, "zinc")]
        for w in (fillet(np.array([(1.02, 7.98), (slope(7.98) - .10, 7.98), (slope(9.76) - .10, 9.76), (1.02, 9.76)]), .05, 4), fillet(np.array([(.10, 8.32), (.84, 8.32), (.90, 9.66), (.05, 9.66)]), .16, 6)):
            m.append(tube(np.c_[w[:, 0], np.full(len(w), y + s * .004), w[:, 1]], .0115, 9, "rubber", closed=True, dens=1.2))
    # plafon gelap berpanel: lampu LED, pengeras suara, pintu darurat, kisi, gagang
    m.append(box(-.17, slope(9.84) - .08, yi0, yi1, 9.832, 9.850, 0, "plastic", 1.3))
    for x in (.55, 1.35):
        m.append(box(x - .004, x + .004, yi0, yi1, 9.827, 9.834, 0, "black", .8))
    m += [prism(rect(.72, 3.26, 1.16, 3.58, .03, 4), 9.812, 9.833, "xy", .005, mat="black", dens=1.4), prism(rect(.750, 3.285, 1.130, 3.555, .02, 4), 9.806, 9.813, "xy", .002, mat="lamp", caps=(True, False))]
    m += [box(.75, 1.13, y - .002, y + .002, 9.8035, 9.8065, 0, "plastic", 1) for y in np.linspace(3.31, 3.53, 6)]
    m += [prism(rect(.02, 3.05, .46, 3.80, .04, 4), 9.822, 9.834, "xy", .004, mat="plastic", dens=1.4), tube([(.10, 3.12, 9.822), (.10, 3.12, 9.785), (.38, 3.12, 9.785), (.38, 3.12, 9.822)], .008, 10, "red", bend=.02), decal((.24, 3.42, 9.8215), (1, 0, 0), (0, -1, 0), .16, "exit")]
    for x, y in ((.25, 2.72), (.25, 4.13), (1.72, 2.72), (1.72, 4.13)):
        m.append(lathe([(.066, 0), (.062, -.014), (.054, -.017), (.050, -.010), (0, -.013)][::-1], (x, y, 9.833), Z, 36, "plastic", 1.5))
        for r_ in np.linspace(.012, .044, 4):
            m.append(cat([cyl((x + r_ * np.cos(q), y + r_ * np.sin(q), 9.8212), (x + r_ * np.cos(q), y + r_ * np.sin(q), 9.8185), .0022, 6, "inside", 0, .6) for q in np.linspace(0, 2 * np.pi, int(r_ * 520), endpoint=False)]))
    m += [louver_vent(.15, .06).xf(np.diag([1, 1, -1.]), (1.90, y, 9.831)) for y in (3.05, 3.85)]
    # tirai gulung depan dan kanan dengan rel samping, spion dalam
    zb = 9.735
    m += [cyl((slope(zb) - .115, yi0 + .03, zb + .04), (slope(zb) - .115, yi1 - .03, zb + .04), .030, 26, "plastic", .004, 1.4), prism(np.array([(slope(zb) - .118, zb + .03), (slope(zb) - .116, zb + .03), (slope(9.52) - .096, 9.52), (slope(9.52) - .098, 9.52)]), yi0 + .06, yi1 - .06, "xz", 0, mat="net", dens=1.4), cyl((slope(9.52) - .097, yi0 + .06, 9.515), (slope(9.52) - .097, yi1 - .06, 9.515), .008, 12, "zinc", .002), tube([(slope(9.5) - .10, 3.43, 9.51), (slope(9.45) - .10, 3.43, 9.43)], .0015, 5, "black"), lathe([(0, 0), (.006, .003), (.007, .012), (.003, .020), (0, .021)], (slope(9.42) - .10, 3.43, 9.415), Z, 12, "black")]
    m += [cyl((1.06, yi0 + .055, 9.735), (slope(9.7) - .16, yi0 + .055, 9.735), .026, 24, "plastic", .004, 1.4), prism(np.array([(yi0 + .052, 9.73), (yi0 + .054, 9.73), (yi0 + .040, 9.44), (yi0 + .038, 9.44)]), 1.08, slope(9.6) - .18, "yz", 0, mat="net", dens=1.4), cyl((1.08, yi0 + .039, 9.435), (slope(9.5) - .18, yi0 + .039, 9.435), .007, 12, "zinc", .001)]
    c = np.array([1.74, 3.02, 9.60])
    F = frame_out(HEAD - c)
    m += [prism(rect(-.150, -.066, .150, .066, .036, 6), -.026, 0, F, .009, mat="black", dens=1.6).xf(t=c), prism(rect(-.137, -.053, .137, .053, .028, 5), 0, .001, F, 0, mat="mirror", caps=(False, True), sides=False).xf(t=c), lathe([(0, -.014), (.012, -.008), (.015, 0), (.012, .008), (0, .014)], c - F[:, 2] * .034, Z, 16, "black", 1.2), tube(arcpath([c - F[:, 2] * .036, c + [.035, 0, .10], c + [.03, 0, .165], c + [-.02, 0, .225]]), .0075, 12, "black"), cyl(c + [-.02, 0, .222], c + [-.02, 0, .232], .03, 20, "black", .002, 1.2)]
    m += [camera_monitor(np.array([slope(9.12) - .26, yi1 - .16, 9.12]), HEAD - np.array([slope(9.12) - .26, yi1 - .16, 9.12]), .200, "scr2", (slope(9.12) - .13, yi1 - .020, 9.12)), camera_monitor(np.array([slope(9.14) - .27, yi0 + .17, 9.13]), HEAD - np.array([slope(9.14) - .27, yi0 + .17, 9.13]), .175, "scr3", (slope(9.13) - .13, yi0 + .020, 9.13))]
    m += [seat(), pod(1), pod(-1), desk(), display(), tower(), fire_valve(), cabinet(), trainer()]
    # dudukan pedal, sandaran kaki
    for q in pedal_at().values():
        m += [box(q[0] - .10, q[0] + .09, q[1] - .050, q[1] + .050, FL, FL + .035, .005, "black", 1.4), boltrow((q[0] - .08, q[1] - .036, FL + .035), (q[0] - .08, q[1] + .036, FL + .035), Z, 2, .006, .005)]
    m.append(prism(np.array([(1.52, FL), (1.94, FL), (1.94, FL + .16)]), 3.72, 3.90, "xz", .006, mat="alu", dens=1.4))
    m += [box(1.56 + .055 * k, 1.565 + .055 * k + .012, 3.735, 3.885, FL + .018 + .021 * k, FL + .024 + .021 * k, .001, "rubber") for k in range(7)]
    # stiker, penanda di kaca kanan
    m += [decal((slope(9.30) - .085, yi0 + .16, 9.33), (0, 1, 0), (.12, 0, 1), .085, "warn"), decal((.94, yi0 + .0165, 9.60), (-1, 0, 0), Z, .12, "cab"), decal((.94, yi1 - .0165, 9.10), (1, 0, 0), Z, .13, "exit"), decal((.94, yi1 - .0165, 8.90), (1, 0, 0), Z, .10, "nostep"), decal((.44, yi0 + .024, 9.42), (-1, 0, 0), Z, .10, "warn"), decal((.58, yi0 + .024, 9.42), (-1, 0, 0), Z, .10, "hot"), decal((.72, yi0 + .024, 9.42), (-1, 0, 0), Z, .10, "hyd")]
    # dinding belakang
    xr = -.178
    for a, b_ in ((yi0, 2.60), (3.44, yi1)):
        m += [box(xr, xr + .014, a, b_, FL, 9.84, .003, "speckle", 1.5), screws([(xr + .014, y, z) for y in (a + .03, b_ - .03) for z in (8.1, 8.8, 9.4, 9.78)], (1, 0, 0), .0065, "zinc")]
    m.append(box(xr, xr + .014, 2.60, 3.44, 9.74, 9.84, .003, "speckle", 1.5))
    for w in (rect(2.72, 8.90, 3.32, 9.58, .08, 5), rect(2.78, 8.05, 3.26, 8.76, .08, 5)):
        m.append(tube(np.c_[np.full(len(w), xr + .002), w], .0115, 9, "rubber", closed=True, dens=1.2))
    m += [box(xr + .012, xr + .085, 3.50, 3.76, 8.98, 9.18, .010, "green", 1.6), decal((xr + .0855, 3.63, 9.08), (0, 1, 0), Z, .13, "aid")]
    m.append(extinguisher((-.06, 3.60, FL + .03), .062, .36, (0, -1, 0)))
    # gantungan: rompi, helm
    for y in (3.88, 4.24):
        m += [cyl((xr + .012, y, 9.62), (xr + .018, y, 9.62), .022, 18, "zinc", .002), tube(arcpath([(xr + .016, y, 9.62), (xr + .055, y, 9.612), (xr + .072, y, 9.635), (xr + .070, y, 9.66)]), .0055, 9, "zinc")]
    m += [vest(xr + .010, 4.22, 9.625), helmet((xr + .13, 3.88, 9.545), 30)]
    # pintu kiri: gagang, engkol, kantong
    m += [grab((slope(8.4) - .20, yi1 - .02, 8.52), (slope(8.9) - .20, yi1 - .02, 8.86), (0, -1, 0), .05, .012), grab((.94, yi0 + .018, 8.12), (.94, yi0 + .018, 8.52), (0, 1, 0), .055, .013), latch((.94, yi1 - .017, 8.72), (0, -1, 0)), tube(arcpath([(.94, yi1 - .02, 8.60), (.94, yi1 - .055, 8.59), (.86, yi1 - .060, 8.57)]), .007, 10, "chrome")]
    # berkas kabel di pilar dengan klem P dan pipa beralur
    for s, y in ((1, yi1 - .030), (-1, yi0 + .030)):
        for k, r_ in enumerate((.0085, .0055, .0045)):
            zz = np.linspace(8.02, 9.0 - .06 * k, 14)
            m.append(tube(np.c_[slope(zz) - .118 - .015 * k, y + .004 * np.sin(zz * 9 + k), zz], r_, 8, "rubber" if k != 1 else "red", dens=1.2))
        for z in np.arange(8.12, 8.95, .16):
            m.append(box(slope(z) - .158, slope(z) - .105, min(y, y + s * .012) - .002, max(y, y + s * .012) + .002, z - .006, z + .006, .002, "zinc"))
    from .upper import fixwind
    return fixwind(cat(m))


def dust(p, front=False):
    """Lapisan debu tembus pandang di muka kaca; separuh kiri tekstur untuk kaca depan (ada bekas sapuan wiper)."""
    p = np.asarray(p, float)
    n = unit(np.cross(p[1] - p[0], p[3] - p[0]))
    u0, u1 = (.002, .498) if front else (.502, .998)
    UV = np.array([(u0, .998), (u1, .998), (u1, .002), (u0, .002)])
    T = [[0, 1, 2], [0, 2, 3]]
    return Mesh(p[T], np.broadcast_to(n, (2, 3, 3)), UV[T], chart(), None, MID["gdust"])


def dust_texture(n=512):
    """RGBA 1024 x 512: debu kaca; kiri kaca depan dengan busur bersih, kanan kaca samping."""
    from .bake import fbm, sstep
    v, u = np.mgrid[0:n, 0:2 * n].astype(np.float32) / n
    P = np.stack([u * 3, v * 3, u * 0], -1).reshape(-1, 3)
    a, b = fbm(P, 1.3, 4, 700).reshape(u.shape), fbm(P * [1, .10, 1], 9.0, 3, 710).reshape(u.shape)
    lu = np.where(u < 1, u, u - 1)
    e = np.minimum(np.minimum(lu, 1 - lu), np.minimum(v, 1 - v))
    al = .035 + .16 * sstep(.42, .72, a) + .34 * np.exp(-e / .035) + .20 * sstep(.62, 1.0, v) * a + .10 * sstep(.55, .8, b)
    # sapuan wiper: engsel di tengah bawah, jari-jari .15-.86
    r, t = np.hypot(lu - .46, (1.02 - v)), np.degrees(np.arctan2(1.02 - v, lu - .46))
    arc = sstep(.13, .15, r) * sstep(.88, .86, r) * sstep(38, 41, t) * sstep(146, 143, t)
    ridge = np.exp(-((r - .87) / .012) ** 2) * (t > 38) * (t < 146) + np.exp(-((t - 40) / .9) ** 2) * (r < .87) * (r > .13)
    al = np.where(u < 1, al * (1 - .90 * arc) + .22 * ridge * a, al)
    c = np.array([176, 160, 136], np.float32) * (.85 + .3 * a[..., None])
    return np.concatenate([np.clip(c, 0, 255), np.clip(al, 0, .8)[..., None] * 255], -1).round().astype(np.uint8)

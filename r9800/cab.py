"""Interior kabin operator, mengikuti foto kabin tambang Liebherr: menara radio dan AC, monitor kamera, layar
10,5 inci, konsol joystick berkaret bellows, kursi udara, pedal, kursi pelatih, ventilasi lantai, cermin, dan perlengkapan."""
import numpy as np

from .bucket import sloft
from .mesh import *
from .parts import Z, bead, boltrow, decal, extinguisher, frame_out, grab, hinge, latch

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


def monitor(c, n, w, name, mount=None, buttons=7, depth=.032):
    """Monitor: badan, bingkai membulat, layar, deretan tombol, dudukan bola."""
    from . import decals
    _, _, pw, ph = decals.RECT[name]
    h = w * ph / pw
    F = frame_out(n)
    W, H = w / 2 + .020, h / 2 + .020
    m = [prism(rect(-W, -H - .024, W, H, .014, 4), -depth, 0, F, .005, holes=[rect(-w / 2, -h / 2, w / 2, h / 2, .004, 2)], mat="plastic", dens=1.4),
         prism(rect(-W + .01, -H - .012, W - .01, H - .01, .01, 3), -depth - .014, -depth + .002, F, .004, mat="plastic"),
         decal((0, 0, -.003), (1, 0, 0), (0, 1, 0), w, name, "screen").xf(F)]
    for x in np.linspace(-w * .42, w * .42, buttons):
        m.append(prism(rect(x - .009, -H - .013, x + .009, -H - .001, .003, 2), -.001, .004, F, .0015, mat="black", dens=1.2))
    out = [cat(m).xf(t=c)]
    c = np.asarray(c, float)
    if mount is not None:
        b = c - F[:, 2] * (depth + .014)
        mount = np.asarray(mount, float)
        e = b - F[:, 2] * .05
        out += [cyl(b, b - F[:, 2] * .02, .022, 14, "black", .003, 1), tube([b - F[:, 2] * .015, e, mount], .010, 9, "black", bend=.03, dens=1), cyl(mount, mount + unit(mount - e) * .012, .026, 14, "black", .003, 1)]
        out.append(tube([b + F[:, 0] * .05, b + F[:, 0] * .05 - F[:, 2] * .04 - [0, 0, .06], mount - [0, 0, .10]], .004, 5, "rubber", bend=.04))
    return cat(out)


def joystick(c, yaw=0):
    """Tuas kendali: pelat, karet bellows, pegangan ergonomis, tombol, pelatuk."""
    m = [box(-.075, .075, -.07, .07, 0, .008, .004, "black", 1.4)]
    r = [(.066, .008)]
    for k in range(7):
        q = .064 - .0052 * k
        z = .010 + .0135 * k
        r += [(q, z + .002), (q + .002, z + .0055), (q - .007, z + .0115)]
    m.append(lathe(r + [(.020, .108), (.016, .112)], (0, 0, 0), Z, 26, "rubber", 1.8, smooth=60))
    m.append(cyl((0, 0, .10), (0, 0, .135), .013, 12, "black", .002))
    g = sloft([(0, .022, -.020, .020, 2.4), (.018, .026, -.025, .023, 2.4), (.045, .024, -.030, .021, 2.3), (.075, .023, -.027, .024, 2.3), (.100, .025, -.026, .028, 2.4), (.118, .028, -.026, .034, 2.8), (.134, .028, -.024, .036, 3), (.146, .022, -.018, .030, 3)],
              "black", 24, dens=2.2)
    m.append(up_x(g, -10, (.004, 0, .128)))
    top = np.array([.034, 0, .272])
    for dx, dy, mt in ((0, 0, "red"), (-.018, .011, "yellow"), (-.018, -.011, "tooth"), (.006, .016, "tooth")):
        m.append(cyl(top + [dx, dy, -.006], top + [dx, dy, .004], .0055, 12, mt, .0015, 1.5))
    m.append(prism(fillet(np.array([(.036, .205), (.052, .212), (.050, .235), (.038, .238)]), .004, 2), -.008, .008, "xz", .002, mat="plastic", dens=1.4))
    return cat(m).xf(rot(Z, yaw), c)


def seat():
    x, y = SEAT
    m = []
    # rel lantai, suspensi udara berkaret, alas
    for s in (-1, 1):
        m.append(box(-.32, .32, s * .19 - .018, s * .19 + .018, 0, .028, .004, "zinc"))
    m.append(box(-.24, .24, -.22, .22, .028, .050, .006, "black"))
    r = [(.20, .050)]
    for k in range(6):
        z = .054 + .020 * k
        r += [(.215, z + .004), (.219, z + .009), (.194, z + .019)]
    m.append(lathe(r, (0, 0, 0), Z, 4, "rubber", 1.4, smooth=1, a0=45).xf(np.diag([1.35, 1.35, 1])))
    m.append(box(-.25, .25, -.235, .235, .172, .205, .010, "black", 1.2))
    m += [cyl((.27, -.14, .185), (.33, -.14, .185), .010, 10, "black", .002), cyl((.33, -.17, .185), (.33, -.11, .185), .008, 8, "black", .002)]
    # bantalan duduk dan dua sayap
    m.append(sloft([(-.24, .17, .215, .300, 3), (-.21, .205, .206, .322, 4), (-.10, .215, .203, .318, 5), (.05, .215, .203, .318, 5), (.18, .212, .205, .330, 5), (.245, .200, .212, .326, 4), (.275, .165, .235, .300, 3)], "leather", 36, rough=.006, dens=1.7, seed=1))
    for s in (-1, 1):
        m.append(sloft([(-.22, .035, .22, .325, 3), (-.18, .046, .208, .350, 3.5), (.02, .048, .205, .352, 3.5), (.20, .046, .208, .345, 3.5), (.255, .032, .225, .315, 3)], "leather", 22, rough=.004, dens=1.7, seed=2).xf(t=(0, s * .218, 0)))
        m.append(tube([(-.19, s * .178, .3265), (.0, s * .180, .3235), (.20, s * .178, .3345)], .003, 5, "seat", dens=1.4))
    # sandaran: panel tengah, sayap, jahitan, sandaran kepala
    back = [up_x(sloft([(0, .19, -.05, .05, 3), (.04, .212, -.062, .062, 4), (.22, .205, -.055, .070, 5), (.42, .200, -.052, .058, 5), (.58, .190, -.050, .050, 5), (.66, .165, -.040, .040, 3.5)], "leather", 34, rough=.006, dens=1.7, seed=4))]
    for s in (-1, 1):
        back.append(up_x(sloft([(.02, .035, -.05, .060, 3), (.07, .050, -.062, .105, 3.5), (.24, .050, -.058, .112, 3.5), (.44, .046, -.054, .088, 3.5), (.60, .036, -.045, .056, 3)], "leather", 22, rough=.004, dens=1.7, seed=5)).xf(t=(0, s * .222, 0)))
        back.append(tube([(.060, s * .176, .08), (.072, s * .172, .24), (.060, s * .168, .42), (.050, s * .158, .58)], .003, 5, "seat"))
        back.append(cyl((0, s * .055, .64), (0, s * .055, .74), .007, 8, "chrome", .001))
    for z in (.20, .34, .48):
        back.append(tube([(.070 - abs(z - .22) * .05, -.17, z), (.073 - abs(z - .22) * .05, 0, z - .012), (.070 - abs(z - .22) * .05, .17, z)], .003, 5, "seat"))
    back.append(up_x(sloft([(.70, .10, -.030, .035, 3), (.725, .132, -.042, .048, 4), (.82, .138, -.045, .052, 4.5), (.90, .128, -.042, .046, 4), (.935, .095, -.028, .030, 3)], "leather", 30, rough=.004, dens=1.7, seed=7)))
    back.append(box(-.075, -.055, -.19, .19, .06, .60, .012, "plastic", 1.2))
    m.append(cat(back).xf(rot((0, 1, 0), -11), (-.245, 0, .30)))
    # sabuk pengaman
    m.append(tube([(-.23, .20, .92), (-.13, .13, .80), (-.10, .02, .56), (-.06, -.12, .37), (-.05, -.235, .30)], .005, 6, "orange", bend=.10).xf(np.array([[1, 0, 0], [0, 1, 0], [0, 0, 1.]])))
    m.append(box(-.075, -.035, -.262, -.236, .26, .36, .006, "red", 1.4))
    return cat(m).xf(t=(x, y, FL))


def console(side):
    """Konsol di kiri (+1) atau kanan (-1) kursi, dengan sandaran lengan dan joystick."""
    x, y = SEAT
    yc = y + side * .395
    top = 8.315
    w = .115
    m = [prism(fillet(np.array([(.42, FL + .09), (1.16, FL + .04), (1.34, FL + .16), (1.33, top - .05), (1.28, top), (.62, top + .005), (.42, top - .10)]), [.03, .03, .05, .03, .02, .03, .05], 4), yc - w, yc + w, "xz", .014, mat="trim", dens=1.4)]
    m.append(prism(rect(.70, yc - w + .015, 1.27, yc + w - .015, .02, 3), top - .002, top + .006, "xy", .002, mat="plastic", dens=1.5))
    m.append(joystick((1.10, yc, top + .005), side * -6))
    # sandaran lengan empuk
    m.append(sloft([(.36, .040, 0, .045, 3), (.40, .054, -.008, .060, 4), (.60, .056, -.010, .062, 4.5), (.82, .054, -.008, .058, 4.5), (.88, .042, 0, .044, 3)], "leather", 24, dens=1.7, seed=8).xf(t=(0, yc, top + .115)))
    m.append(tube([(.50, yc, top + .11), (.50, yc, top - .02)], .014, 8, "black"))
    for z in (FL + .16, FL + .30):
        m.append(boltrow((1.336, yc - .07, z), (1.336, yc + .07, z), (1, 0, 0), 2, .006, .004))
    m.append(prism(rect(yc - .06, FL + .20, yc + .06, FL + .27, .01, 2), 1.334, 1.338, "yz", 0, mat="black", caps=(False, True)))
    if side > 0:
        # tuas pengaman hidrolik berkenop merah, pengeras suara, tombol putar
        m += [tube([(1.30, yc + .085, top - .22), (1.335, yc + .088, top - .02), (1.345, yc + .090, top + .30)], .0075, 8, "chrome", bend=.05, dens=1.2),
              lathe([(0, 0), (.013, .004), (.017, .020), (.017, .044), (.012, .058), (0, .062)], (1.345, yc + .090, top + .295), Z, 16, "red", 1.6),
              prism(fillet(np.array([(1.18, top), (1.31, top), (1.29, top + .12), (1.20, top + .12)]), .015, 3), yc + .035, yc + .105, "xz", .006, mat="plastic", dens=1.4),
              cyl((.76, yc - .04, top + .005), (.76, yc - .04, top + .022), .015, 16, "black", .003, 1.4), cyl((.76, yc + .04, top + .005), (.76, yc + .04, top + .018), .012, 16, "orange", .003, 1.4)]
    else:
        m += [decal((.88, yc + .0, top + .0068), (0, -1, 0), (1, 0, 0), .185, "switch"), decal((.775, yc, top + .0068), (0, -1, 0), (1, 0, 0), .185, "switch"),
              cyl((1.235, yc - .065, top + .005), (1.235, yc - .065, top + .020), .014, 16, "chrome", .002, 1.4), box(1.232, 1.238, yc - .078, yc - .052, top + .018, top + .044, .001, "zinc"),
              cyl((1.235, yc + .055, top + .005), (1.235, yc + .055, top + .030), .018, 18, "black", .004, 1.4),
              box(.655, .725, yc - .038, yc + .038, top + .004, top + .012, .004, "black", 1.4), decal((.69, yc, top + .0125), (0, -1, 0), (1, 0, 0), .046, "phone", "screen")]
    return cat(m)


def tower():
    """Menara radio dan dua pengendali AC di sudut kiri depan."""
    c = np.array([1.80, 4.085, FL + .20])
    n = np.array([HEAD[0] - c[0], HEAD[1] - c[1], 0])
    F = frame_out(n)
    w0, w1, H = .125, .175, .70
    fr = lambda v: .045 + .02 * v                     # muka condong ke operator
    S = lambda v, w, d: [(-w, v, -d), (w, v, -d), (w, v, fr(v)), (-w, v, fr(v))]
    from .upper import loft_flat
    m = [loft_flat([S(0, w0, .16), S(.12, w0 + .02, .17), S(H - .05, w1, .20), S(H, w1 - .01, .185)], "plastic", 1.5)]
    e = unit(np.array([0, 1, .02]))
    nn = np.cross([1, 0, 0], e)
    at = lambda u, v, o=.002: np.array([u, v, fr(v) + o])
    for v, name in ((.585, "radio"), (.470, "ac"), (.355, "ac")):
        m.append(prism(rect(-.128, v - .044, .128, v + .044, .006, 2), 0, .010, "xy", .003, mat="black", dens=1.4).xf(t=(0, 0, fr(v))))
        m.append(decal(at(0, v, .0108), (1, 0, 0), e, .246, name, "screen"))
    knob = at(-.088, .585, .011)
    m.append(lathe([(.019, 0), (.019, .012), (.016, .016), (0, .016)], knob, (0, 0, 1), 20, "black", 1.6))
    for v, h in ((.245, .040), (.150, .040), (.060, .034)):
        m.append(prism(rect(-.112, v - h, .112, v + h, .004, 2), 0, .004, "xy", .0015, mat="plastic", dens=1.4).xf(t=(0, 0, fr(v))))
        for u in (-.100, .100):
            for q in (v - h + .010, v + h - .010):
                m.append(cyl(at(u, q, .003), at(u, q, .007), .004, 8, "pin", .001, 1))
    m.append(decal(at(.055, .245, .0045), (1, 0, 0), e, .08, "oil"))
    out = [cat(m).xf(F, c)]
    out.append(tube([c - [0, 0, .02], c + [0, 0, .02]], .06, 12, "plastic"))
    out.append(cyl((c[0], c[1], FL), (c[0], c[1], FL + .20), .035, 14, "plastic", .004))
    out.append(cyl((c[0], c[1], FL), (c[0], c[1], FL + .012), .09, 20, "plastic", .004))
    # mikrofon radio dengan kabel keriting
    p = c + F @ np.array([.150, .60, .09])
    out.append(prism(rect(-.024, -.045, .024, .045, .012, 3), -.012, .012, F, .004, mat="black", dens=1.5).xf(t=p))
    t = np.linspace(0, 1, 130)
    P0, P1 = p + [0, 0, -.045], c + F @ np.array([-.06, .53, .06])
    mid = (P0 + P1) / 2 + [0, 0, -.22]
    base = ((1 - t) ** 2)[:, None] * P0 + (2 * t * (1 - t))[:, None] * mid + (t ** 2)[:, None] * P1
    a = t * 2 * np.pi * 26
    env = .008 * np.clip(np.sin(np.pi * t) * 4, 0, 1)
    out.append(tube(base + np.stack([np.cos(a) * env, np.sin(a) * env, 0 * a], 1), .0022, 5, "rubber", caps=False))
    return cat(out)


def pedals():
    m = []
    x0 = 1.60
    for y, h in ((SEAT[1] - .105, 1), (SEAT[1] + .105, 1), (SEAT[1] - .33, 0)):
        F = rot((0, 1, 0), -34)
        q = [prism(rect(-.13, -.052, .13, .052, .012, 3), 0, .012, "xy", .003, mat="plastic", dens=1.4)]
        for k in range(9):
            q.append(box(-.115 + .028 * k, -.107 + .028 * k, -.044, .044, .011, .017, .002, "rubber", 1.2))
        m.append(cat(q).xf(F, (x0, y, FL + .085)))
        m.append(tube([(x0 - .02, y, FL + .01), (x0, y, FL + .08)], .014, 8, "black"))
        if h:
            m.append(tube([(x0 + .06, y + .03 * np.sign(y - SEAT[1]), FL + .13), (x0 + .03, y + .035 * np.sign(y - SEAT[1]), FL + .36), (x0 - .10, y + .04 * np.sign(y - SEAT[1]), FL + .62)], .011, 9, "black", bend=.09, dens=1.2))
            m.append(lathe([(.013, 0), (.019, .008), (.019, .085), (.014, .098), (0, .10)], (x0 - .085, y + .04 * np.sign(y - SEAT[1]), FL + .585), (-.45, 0, 1), 14, "rubber", 1.4))
    m.append(prism(np.array([(1.52, FL), (1.94, FL), (1.94, FL + .16)]), 3.86, 4.02, "xz", .006, mat="plastic"))      # sandaran kaki kiri
    return cat(m)


def interior():
    m = []
    yi0, yi1 = Y0 + .062, Y1 - .062
    # lantai karet beralur dan bak
    m.append(box(-.175, 2.10, yi0, yi1, 7.835, FL - .004, 0, "rubber", 1.2))
    for y in np.arange(yi0 + .06, yi1 - .04, .055):
        m.append(box(-.12, 1.90, y - .010, y + .010, FL - .005, FL + .003, .002, "rubber", 1))
    # ambang depan berventilasi
    m.append(prism(fillet(np.array([(1.90, FL), (slope(7.95) - .07, FL), (slope(8.00) - .07, 8.00), (1.96, 8.00)]), [0, 0, .01, .03], 3), yi0, yi1, "xz", .004, mat="trim", dens=1.4))
    for y in (2.78, 3.42, 4.02):
        p = np.array([2.045, y, 8.002])
        m.append(prism(rect(-.035, -.10, .035, .10, .01, 2), 0, .004, "xy", .001, holes=[rect(-.026, -.09, .026, .09, .004, 1)], mat="black", dens=1.4).xf(t=p))
        m.append(prism(rect(-.026, -.09, .026, .09), -.004, -.003, "xy", 0, mat="inside", sides=False, caps=(False, True)).xf(t=p))
        for k in np.linspace(-.080, .080, 11):
            m.append(box(-.026, .026, -.002, .002, -.006, .006, 0, "plastic", 1).xf(rot((1, 0, 0), 32), p + [0, k, .001]))
    # lis dalam jendela, pilar, dinding
    for y, s in ((yi1, -1), (yi0, 1)):
        m.append(box(-.17, slope(7.9) - .08, y, y + s * .012, FL, 7.985, .003, "trim", 1.3))
        m.append(box(.86, 1.02, y, y + s * .016, FL, 9.84, .004, "trim", 1.2))
        m.append(box(-.17, .045, y, y + s * .014, FL, 9.84, .004, "trim", 1.2))
        m.append(box(-.17, slope(9.8) - .09, y, y + s * .020, 9.765, 9.845, .004, "trim", 1.2))
        q = np.array([(slope(7.9) - .19, 7.9), (slope(7.9) - .07, 7.9), (slope(9.84) - .07, 9.84), (slope(9.84) - .19, 9.84)])
        m.append(prism(q, y, y + s * .020, "xz", .004, mat="trim", dens=1.3))
    # plafon berpanel dengan lampu kabin, kisi udara, pengeras suara
    m.append(box(-.17, slope(9.84) - .08, yi0, yi1, 9.832, 9.850, 0, "trim", 1.0))
    for x in (.55, 1.35):
        m.append(box(x - .004, x + .004, yi0, yi1, 9.829, 9.834, 0, "black", .6))
    m.append(prism(rect(.72, 3.30, 1.16, 3.54, .03, 3), 9.815, 9.833, "xy", .004, mat="black", dens=1.2))
    m.append(prism(rect(.745, 3.325, 1.135, 3.515, .02, 3), 9.811, 9.816, "xy", 0, mat="lamp", sides=False, caps=(True, False)))
    for x, y in ((.25, 2.75), (.25, 4.10), (1.70, 2.75), (1.70, 4.10)):
        m.append(lathe([(.062, 0), (.058, -.012), (.050, -.014), (.044, -.006), (0, -.006)][::-1], (x, y, 9.833), Z, 24, "plastic", 1.2))
        for k in np.linspace(-.034, .034, 6):
            m.append(box(x - .040, x + .040, y + k - .002, y + k + .002, 9.818, 9.828, 0, "black", .8))
    # tirai gulung dan kaca spion dalam
    zb = 9.735
    m.append(cyl((slope(zb) - .115, yi0 + .03, zb + .04), (slope(zb) - .115, yi1 - .03, zb + .04), .030, 18, "plastic", .004, 1.2))
    m.append(prism(np.array([(slope(zb) - .118, zb + .03), (slope(zb) - .112, zb + .03), (slope(9.52) - .092, 9.52), (slope(9.52) - .098, 9.52)]), yi0 + .06, yi1 - .06, "xz", 0, mat="black", dens=.8))
    m.append(cyl((slope(9.52) - .095, yi0 + .06, 9.515), (slope(9.52) - .095, yi1 - .06, 9.515), .008, 8, "zinc", .002))
    c = np.array([1.74, 3.02, 9.62])
    F = frame_out(HEAD - c)
    m += [prism(rect(-.135, -.062, .135, .062, .03, 4), -.022, 0, F, .008, mat="black", dens=1.4).xf(t=c), prism(rect(-.124, -.051, .124, .051, .024, 4), 0, .001, F, 0, mat="mirror", caps=(False, True), sides=False).xf(t=c),
          tube([c - F[:, 2] * .02, c + [.03, 0, .10], c + [.02, 0, .215]], .008, 8, "black", bend=.04)]
    # monitor kamera di pilar kiri, layar utama di pilar kanan, layar kamera kedua
    p = np.array([slope(9.12) - .26, yi1 - .16, 9.12])
    m.append(monitor(p, HEAD - p, .215, "kamera", (slope(9.0) - .13, yi1 - .012, 9.02)))
    p = np.array([1.66, yi0 + .20, 8.70])
    m.append(monitor(p, HEAD - p, .235, "utama", (1.78, yi0 + .014, 8.42)))
    p = np.array([slope(9.14) - .27, yi0 + .17, 9.13])
    m.append(monitor(p, HEAD - p, .175, "kamera", (slope(9.0) - .13, yi0 + .012, 9.04), 5))
    m += [seat(), console(1), console(-1), tower(), pedals()]
    # stiker
    m.append(decal((slope(9.30) - .085, yi0 + .16, 9.33), (0, 1, 0), (.12, 0, 1), .085, "warn"))
    m.append(decal((.94, yi0 + .0165, 9.30), (-1, 0, 0), Z, .13, "cab"))
    m.append(decal((.94, yi1 - .0165, 9.10), (1, 0, 0), Z, .13, "exit"))
    # dinding belakang: panel, kotak P3K, APAR, kulkas mini, buku manual, gantungan
    xr = -.178
    for a, b_ in ((yi0, 2.60), (3.44, yi1)):
        m.append(box(xr, xr + .014, a, b_, FL, 9.84, .003, "trim", 1.2))
    m.append(box(xr, xr + .014, 2.60, 3.44, 9.74, 9.84, .003, "trim", 1.2))
    m.append(box(-.16, .20, 3.98, yi1 - .02, FL, 8.42, .012, "trim", 1.4))
    m.append(prism(rect(4.00, FL + .06, yi1 - .04, 8.38, .015, 3), .198, .212, "yz", .004, mat="plastic", dens=1.4))
    m += [latch((.212, 4.06, 8.26), (1, 0, 0)), decal((.2125, 4.20, 8.05), (0, 1, 0), Z, .20, "vent"), hinge((.205, yi1 - .035, 8.24), (1, 0, 0), .07), hinge((.205, yi1 - .035, 7.98), (1, 0, 0), .07)]
    m.append(box(-.10, .10, 4.06, 4.21, 8.422, 8.452, .004, "blue", 1.4)), m.append(decal((0, 4.135, 8.4525), (0, -1, 0), (1, 0, 0), .15, "book", h=.20))
    # cangkir baja di dudukan
    m.append(lathe([(.030, 0), (.036, .10), (.038, .105), (.034, .105), (.030, .02), (0, .02)], (.12, 4.28, 8.422), Z, 22, "chrome", 1.4))
    m.append(box(xr + .012, xr + .085, 3.60, 3.86, 8.95, 9.15, .010, "green", 1.4)), m.append(decal((xr + .0855, 3.73, 9.05), (0, 1, 0), Z, .13, "aid"))
    m.append(extinguisher((-.06, 3.60, FL + .03), .062, .36, (0, -1, 0)))
    m.append(boltrow((xr + .014, 3.60, 9.42), (xr + .014, 4.20, 9.42), (1, 0, 0), 4, .006, .03))
    # kursi pelatih terlipat di belakang kanan
    m.append(sloft([(0, .15, -.030, .030, 4), (.03, .175, -.040, .040, 5), (.34, .175, -.040, .040, 5), (.37, .15, -.028, .028, 4)], "leather", 26, dens=1.6, seed=11).xf(np.array([[0, 0, 1], [0, 1, 0], [-1, 0, 0]]) @ np.diag([-1, 1, 1]) @ np.eye(3), (-.10, 2.68 + .10, 8.10)))
    m.append(up_x(sloft([(0, .14, -.028, .028, 4), (.03, .17, -.036, .036, 5), (.42, .165, -.034, .034, 5), (.46, .13, -.024, .024, 4)], "leather", 26, dens=1.6, seed=12), 0, (-.105, 2.78, 8.55)))
    m.append(box(-.165, -.135, 2.66, 2.90, 8.05, 9.02, .006, "zinc"))
    # gagang pegangan di pilar dan kabel sepanjang pilar
    m.append(grab((slope(8.4) - .20, yi1 - .02, 8.52), (slope(8.9) - .20, yi1 - .02, 8.86), (0, -1, 0), .05, .012))
    m.append(grab((.94, yi0 + .018, 8.55), (.94, yi0 + .018, 8.95), (0, 1, 0), .055, .013))
    for s, y in ((1, yi1 - .024), (-1, yi0 + .024)):
        m.append(tube([(slope(z) - .13, y, z) for z in np.linspace(8.02, 9.0, 7)], .006, 6, "rubber"))
    return cat(m)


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

"""Komponen kecil yang dipakai berulang: label, lampu, engsel, las, APAR, tabung pemadam, klem."""
import numpy as np

from . import decals
from .mesh import *

Z = (0, 0, 1)


# ---------------------------------------------------------------- label
def decal(c, right, up, w, name, mat="decal", h=None):
    """Label datar berpusat di c, menghadap right x up. h bawaan mengikuti rasio gambar."""
    r, u = unit(right), np.asarray(up, float)
    n = unit(np.cross(r, u))
    u = np.cross(n, r)
    _, _, pw, ph = decals.RECT[name]
    h = w * ph / pw if h is None else h
    c = np.asarray(c, float)
    P = np.array([c - r * w / 2 - u * h / 2, c + r * w / 2 - u * h / 2, c + r * w / 2 + u * h / 2, c - r * w / 2 + u * h / 2])
    u0, v0, u1, v1 = decals.uv(name)
    UV = np.array([(u0, v1), (u1, v1), (u1, v0), (u0, v0)])
    T = [[0, 1, 2], [0, 2, 3]]
    return Mesh(P[T], np.broadcast_to(n, (2, 3, 3)), UV[T], chart(), None, MID[mat])


def decal_cyl(c, r, a0, a1, z0, z1, name, seg=14):
    """Label melingkar pada tabung tegak; a derajat, dibaca dari luar."""
    a = np.radians(np.linspace(a0, a1, seg + 1))
    u0, v0, u1, v1 = decals.uv(name)
    c = np.asarray(c, float)
    X = np.stack([np.stack([c[0] + r * np.cos(a), c[1] + r * np.sin(a), np.full(seg + 1, c[2] + z)], 1) for z in (z0, z1)], 0)
    N = np.stack([np.stack([np.cos(a), np.sin(a), a * 0], 1)] * 2, 0)
    t = np.linspace(u0, u1, seg + 1)
    UV = np.stack([np.stack([t, np.full(seg + 1, v)], 1) for v in (v1, v0)], 0)
    return grid(X, N, UV, "decal")


# ---------------------------------------------------------------- lampu
def lamp(c, d, w=.26, h=.17, t=.14, body="dark"):
    """Lampu kerja LED: badan cor bersirip, bingkai, enam reflektor, lensa, braket U, dan kabel."""
    F = frame_from(d)
    out = [prism(rect(-w / 2, -h / 2, w / 2, h / 2, .018, 3), -t * .45, 0, F, .008, mat=body)]
    for x in np.linspace(-w / 2 + .02, w / 2 - .02, max(5, int(w / .028))):
        out.append(prism(np.array([(x - .004, -h / 2 + .012), (x + .004, -h / 2 + .012), (x + .004, h / 2 - .012), (x - .004, h / 2 - .012)]), -t, -t * .44, F, .002, mat=body, dens=.6))
    ring = rect(-w / 2 + .004, -h / 2 + .004, w / 2 - .004, h / 2 - .004, .016, 3)
    hole = rect(-w / 2 + .024, -h / 2 + .024, w / 2 - .024, h / 2 - .024, .010, 2)
    out.append(prism(ring, 0, .014, F, .004, holes=[hole], mat="black"))
    out.append(prism(hole, -.006, -.002, F, 0, mat="zinc", caps=(False, True), sides=False))
    nx, ny = (3, 2) if w / h < 2.2 else (5, 1)
    cw, ch = (w - .054) / nx, (h - .054) / ny
    for i in range(nx):
        for j in range(ny):
            x, y = -w / 2 + .027 + cw * (i + .5), -h / 2 + .027 + ch * (j + .5)
            out.append(prism(rect(x - cw * .44, y - ch * .44, x + cw * .44, y + ch * .44, min(cw, ch) * .2, 2), -.002, .004, F, .002, mat="lamp", caps=(False, True)))
    for x in (-w / 2 + .012, w / 2 - .012):
        for y in (-h / 2 + .012, h / 2 - .012):
            out.append(prism(circle((x, y), .005, 6), .013, .018, F, 0, mat="pin", dens=.4, caps=(False, True)))
    for s in (-1, 1):
        out.append(prism(rect(s * (w / 2 + .004), -.022, s * (w / 2 + .012), .022), -t * .95, -.02, F, .002, mat="dark", dens=.6))
        out.append(prism(circle((0, 0), .012, 6), 0, .008, frame_from(F[:, 0] * s), .002, mat="pin", dens=.4).xf(t=F @ [s * (w / 2 + .012), 0, -t * .3]))
    out.append(prism(rect(-w / 2 - .012, -.022, w / 2 + .012, .022), -t - .012, -t * .95, F, .002, mat="dark", dens=.6))
    out.append(tube([F @ [.03, -.01, -t * .8], F @ [.05, -h * .4, -t * 1.25], F @ [.02, -h * .8, -t * 1.3]], .007, 5, "rubber", bend=.03, dens=.5))
    return cat(out).xf(t=c)


def beacon(c, mat="amber"):
    """Lampu putar: alas karet, ulir, kubah berusuk."""
    c = np.asarray(c, float)
    prof = [(.060, 0), (.062, .006), (.062, .022), (.052, .026), (.052, .034)]
    dome = [(.047, .034)]
    for k in range(5):
        z = .038 + k * .013
        dome += [(.050, z), (.050, z + .007), (.0475, z + .009), (.0475, z + .012)]
    dome += [(.044, .108), (.034, .121), (.018, .128), (0, .130)]
    return cat(lathe(prof, c, Z, 18, "black", .8), lathe(dome, c, Z, 18, mat, .8, smooth=30), box(-.05, .05, -.05, .05, -.008, 0, .002, "zinc", .6).xf(t=c))


# ---------------------------------------------------------------- perangkat panel (a = kanan, b = atas, c = keluar)
def frame_out(n, up=Z):
    n = unit(n)
    a = unit(np.cross(up, n))
    return np.stack([a, np.cross(n, a), n], 1)


def hinge(c, n, L=.14, mat="zinc", up=Z):
    F = frame_out(n, up)
    out = [box(-.045, .045, -L / 2, L / 2, 0, .006, .002, mat, .8)]
    for k in range(3):
        out.append(cyl((0, -L / 2 + L * k / 3 + .003, .012), (0, -L / 2 + L * (k + 1) / 3 - .003, .012), .012, 10, mat, .002, .6))
    for x in (-.03, .03):
        for y in (-L * .32, L * .32):
            out.append(cyl((x, y, .006), (x, y, .012), .008, 6, "pin", .001, .4))
    return cat(out).xf(F, c)


def latch(c, n, up=Z):
    """Kunci pintu tarik T dengan pelat cekung."""
    F = frame_out(n, up)
    return cat(prism(rect(-.055, -.075, .055, .075, .012, 3), 0, .006, "xy", .002, holes=[rect(-.042, -.06, .042, .06, .008, 2)], mat="black"),
               prism(rect(-.042, -.06, .042, .06, .008, 2), -.018, -.016, "xy", 0, mat="black", sides=False, caps=(False, True)),
               box(-.030, .030, -.012, .012, -.010, .010, .004, "zinc", .8), cyl((0, .032, -.016), (0, .032, .004), .011, 12, "zinc", .002, .6)).xf(F, c)


def grab(p0, p1, n, h=.07, r=.013, mat="dark"):
    """Gagang pegangan bulat dengan kaki pelat."""
    p0, p1, n = np.asarray(p0, float), np.asarray(p1, float), unit(n)
    out = [tube([p0, p0 + n * h, p1 + n * h, p1], r, 9, mat, bend=h * .45, dens=.8)]
    for p in (p0, p1):
        out.append(cyl(p - n * .002, p + n * .006, r * 2.1, 14, mat, .002, .6))
    return cat(out)


def bead(path, r=.009, mat="weld", closed=False, step=.05):
    """Manik las: pipa pipih bergelombang yang setengah terbenam."""
    P = np.asarray(path, float)
    if closed:
        P = np.concatenate([P, P[:1]])
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    n = max(2, int(s[-1] / step) + 1)
    t = np.linspace(0, s[-1], n)
    X = np.stack([np.interp(t, s, P[:, i]) for i in range(3)], 1)
    return tube(X, r, 6, mat, dens=.9, caps=False)


def boltrow(p0, p1, n, k, r=.014, h=.010, washer=True):
    """Deret baut heksagon dengan ring."""
    p0, p1 = np.asarray(p0, float), np.asarray(p1, float)
    F = frame_from(n)
    b = [lathe([(r, 0), (r, h * .8), (r * .8, h), (0, h)], (0, 0, 0), Z, 6, "pin", .5, smooth=1)]
    if washer:
        b.append(lathe([(r * 1.5, 0), (r * 1.5, h * .22), (r * .9, h * .22)], (0, 0, 0), Z, 12, "zinc", .5))
    b = cat(b)
    return cat([b.recharted().xf(F, p0 + (p1 - p0) * t) for t in (np.linspace(0, 1, k) if k > 1 else [0])])


def grille(x0, x1, z0, z1, y, side, pitch=.03):
    """Kisi buang panas: slot miring bertindik pada pelat."""
    out = []
    for z in np.arange(z0 + pitch / 2, z1, pitch):
        out.append(prism(np.array([(y, z - .010), (y + side * .012, z - .004), (y + side * .012, z - .001), (y, z + .004)]), x0, x1, "yz", 0, mat="dark", dens=.6))
    return cat(out)


# ---------------------------------------------------------------- APAR portabel
def extinguisher(c, r=.085, h=.52, d=(1, 0, 0), bracket=True):
    """APAR 9 kg: tabung, bahu, leher kuningan, katup, tuas, pin, manometer, slang, corong, braket, label."""
    d = unit(np.asarray(d, float))
    a = np.degrees(np.arctan2(d[1], d[0]))
    m = [lathe([(0, .012), (r * .55, .010), (r * .9, 0), (r, .014), (r, h * .80), (r * .985, h * .86), (r * .90, h * .93), (r * .66, h * .985), (r * .30, h), (r * .30, h + .012)], (0, 0, 0), Z, 28, "red", 1.6),
         lathe([(r * 1.012, .030), (r * 1.03, .034), (r * 1.03, .050), (r * 1.012, .054)], (0, 0, 0), Z, 28, "red", 1.2),
         cyl((0, 0, h + .008), (0, 0, h + .052), .019, 14, "brass", .003, 1.2), cyl((0, 0, h + .050), (0, 0, h + .064), .026, 6, "brass", .003, 1.2),
         box(-.020, .046, -.014, .014, h + .062, h + .088, .005, "zinc", 1.2),
         prism(np.array([(.03, h + .088), (-.10, h + .118), (-.105, h + .126), (-.02, h + .124), (.045, h + .098)]), -.013, .013, "xz", .003, mat="black", dens=1.2),
         prism(np.array([(.03, h + .064), (-.09, h + .052), (-.105, h + .042), (-.10, h + .036), (.02, h + .050)]), -.011, .011, "xz", .003, mat="black", dens=1.2),
         tube([(.010, -.020, h + .100), (.010, .020, h + .100)], .003, 6, "zinc"), tube(np.c_[.010 + 0 * np.linspace(0, 1, 12), .032 + .013 * np.cos(np.linspace(0, 2 * np.pi, 12, endpoint=False)), h + .100 + .013 * np.sin(np.linspace(0, 2 * np.pi, 12, endpoint=False))], .002, 5, "yellow", closed=True),
         cyl((0, -.014, h + .076), (0, -.030, h + .076), .017, 18, "brass", .002, 1.2), decal((0, -.0305, h + .076), (1, 0, 0), Z, .031, "gauge"),
         cyl((.044, 0, h + .076), (.062, 0, h + .076), .011, 10, "zinc", .002, 1),
         tube([(.060, 0, h + .076), (r + .035, 0, h + .050), (r + .030, .012, h * .55), (r + .018, .016, h * .32)], .0095, 9, "rubber", bend=.06, dens=1.2),
         lathe([(.010, 0), (.013, .01), (.013, .045), (.022, .12), (.0205, .12), (.010, .05)], (r + .020, .016, h * .36), (-.06, 0, -1), 12, "black", 1.2),
         decal_cyl((0, 0, 0), r * 1.004, -118, -62, h * .22, h * .74, "ext"), decal_cyl((0, 0, 0), r * 1.004, 62, 118, h * .22, h * .74, "ext")]
    if bracket:
        for z in (.16, .68):
            m.append(lathe([(r + .001, h * z - .010), (r + .004, h * z - .009), (r + .004, h * z + .009), (r + .001, h * z + .010)], (0, 0, 0), Z, 24, "zinc", .8))
            m.append(box(r + .001, r + .020, -.012, .012, h * z - .012, h * z + .012, .003, "zinc", .6))
        m.append(box(-r - .016, -r - .004, -.032, .032, -.012, h * .90, .003, "dark", .8))
        m.append(box(-r - .014, r * .7, -.045, .045, -.014, -.004, .003, "dark", .8))
    return cat(m).xf(rot(Z, a), c)


# ---------------------------------------------------------------- tabung sistem pemadam mesin
def suppression(c, d, r=.172, h=1.12, box_h=.80):
    """Tabung pemadam 0,35 x 1,3 m di boks baja biru. d = arah hadap (keluar mesin)."""
    a = np.degrees(np.arctan2(d[1], d[0]))
    t = np.linspace(0, np.pi / 2, 7)
    dome = [(r - .055 + .055 * np.cos(q) if q < 1.2 else (r - .055) * np.cos((q - 1.2) / .38 * 1.18), h - .10 + .10 * np.sin(q)) for q in t[:-2]]
    prof = [(0, .03), (r * .80, .03), (r * .82, .0), (r * .98, .0), (r, .012), (r, h - .14)] + [(r * .995, h - .11), (r * .96, h - .065), (r * .86, h - .028), (r * .66, h - .006), (r * .40, h + .006), (.050, h + .010), (.050, h + .030)]
    m = [lathe(prof, (0, 0, 0), Z, 40, "red", 1.8, smooth=36)]
    # las keliling bahu dan kaki
    for z in (.10, h - .15):
        m.append(lathe([(r + .000, z - .007), (r + .004, z - .003), (r + .004, z + .003), (r, z + .007)], (0, 0, 0), Z, 40, "red", 1.2))
    # kepala katup cor dengan tee, tuas, manometer, dan aktuator pneumatik (tee searah deretan tabung)
    m += [cyl((0, 0, h + .026), (0, 0, h + .060), .040, 8, "brass", .004, 1.4), cyl((0, 0, h + .058), (0, 0, h + .150), .030, 18, "zinc", .004, 1.4), cyl((0, 0, h + .148), (0, 0, h + .172), .037, 6, "brass", .004, 1.4),
          cyl((0, 0, h + .170), (0, 0, h + .225), .023, 14, "zinc", .004, 1.2), cyl((0, -.075, h + .105), (0, .075, h + .105), .021, 14, "zinc", .003, 1.2),
          cyl((0, .073, h + .105), (0, .100, h + .105), .028, 6, "brass", .003, 1.2), cyl((0, -.100, h + .105), (0, -.073, h + .105), .028, 6, "brass", .003, 1.2),
          cyl((.028, 0, h + .105), (.058, 0, h + .105), .012, 10, "brass", .002, 1), cyl((.056, 0, h + .105), (.078, 0, h + .105), .030, 22, "black", .004, 1.4),
          decal((.0785, 0, h + .105), (0, 1, 0), Z, .054, "gauge"), cyl((0, -.055, h + .205), (0, .055, h + .205), .011, 10, "brass", .002, 1),
          cyl((0, .053, h + .205), (0, .070, h + .205), .016, 6, "zinc", .002, 1), cyl((0, -.070, h + .205), (0, -.053, h + .205), .016, 6, "zinc", .002, 1)]
    # cincin pelindung katup
    k = np.linspace(0, 2 * np.pi, 20, endpoint=False)
    m.append(tube(np.c_[.115 * np.cos(k), .115 * np.sin(k), np.full(20, h + .125)], .008, 7, "red", closed=True))
    for q in (45, 135, 225, 315):
        x, y = .115 * np.cos(np.radians(q)), .115 * np.sin(np.radians(q))
        m.append(tube([(x * .92, y * .92, h - .006), (x, y, h + .125)], .007, 6, "red"))
    # pita biru + label, stiker manometer, tag servis bergantung
    m.append(lathe([(r + .0012, h * .845 - .055), (r + .0012, h * .845 + .055)], (0, 0, 0), Z, 40, "blue", 1.6))
    m += [decal_cyl((0, 0, 0), r + .0024, -34, 34, h * .845 - .052, h * .845 + .052, "fire"), decal_cyl((0, 0, 0), r + .002, 150, 210, h * .845 - .05, h * .845 + .05, "warn", 8)]
    m += [tube([(.05, .03, h + .09), (.115, .05, h - .02), (.150, .055, h - .10)], .002, 4, "zinc"), decal((.160, .055, h - .15), (0, 1, 0), (.1, 0, 1), .075, "tag"), decal((.158, .055, h - .15), (0, -1, 0), (.1, 0, 1), .075, "tag")]
    # boks biru: sisi depan dan samping berlipat, bibir, baut, lubang ringan
    w, g = r + .045, r + .035
    for q in ([(g, -w), (g + .006, -w), (g + .006, w), (g, w)], [(-g, -w - .006), (g + .006, -w - .006), (g + .006, -w), (-g, -w)], [(-g, w), (g + .006, w), (g + .006, w + .006), (-g, w + .006)]):
        m.append(prism(np.array(q), -.03, box_h, "xy", .0015, mat="blue", dens=1.3))
    m.append(tube([(-g, -w - .003, box_h), (g + .003, -w - .003, box_h), (g + .003, w + .003, box_h), (-g, w + .003, box_h)], .009, 7, "blue", bend=.02))
    for z in (.10, box_h - .10):
        for y in (-w + .035, w - .035):
            m.append(boltrow((g + .006, y, z), (g + .006, y, z), (1, 0, 0), 1, .013))
    for z in (.22, box_h * .78):
        m.append(lathe([(r + .001, z - .020), (r + .005, z - .018), (r + .005, z + .018), (r + .001, z + .020)], (0, 0, 0), Z, 32, "zinc", .8))
    m.append(box(-g, g, -w, w, -.045, -.030, .004, "dark", .8))
    for y in (-w - .02, w + .02):
        m.append(box(-g - .01, g + .01, y - .022, y + .022, -.045, -.035, .003, "dark", .6))
        m += [boltrow((x, y * 1.02, -.035), (x, y * 1.02, -.035), Z, 1, .014) for x in (-g + .03, g - .03)]
    # titik sambung (lokal): tee kanan/kiri untuk aktuasi, katup samping untuk pelepasan
    M = rot(Z, a)
    c = np.asarray(c, float)
    port = {k: c + M @ np.array(v) for k, v in dict(aL=(0, -.072, h + .205), aR=(0, .072, h + .205), out=(0, .102, h + .105)).items()}
    port["dir"] = M
    return cat(m).xf(M, c), port


def hose(a, da, b, db, L=None, r=.012, mat="rubber", seg=8, slack=1.12, ends="zinc"):
    """Slang diam dengan bentuk batang elastis dan mur di kedua ujung."""
    from .hydraulics import settle
    a, b, da, db = np.asarray(a, float), np.asarray(b, float), unit(da), unit(db)
    L = np.linalg.norm(a - b) * slack if L is None else L
    out = [tube(settle([(a, da, b, db, L)])[0], r, seg, mat, dens=1)]
    if ends:
        for p, d in ((a, da), (b, db)):
            out.append(cyl(p - d * .004, p + d * .030, r * 1.45, 6, ends, .002, .8))
            out.append(cyl(p + d * .028, p + d * .062, r * 1.22, 10, ends, .002, .8))
    return cat(out)

"""Kinematika: simpul, engsel, dan pose. Sudut 0 = pose gambar resmi."""
import numpy as np

from .attachment import CYL
from .hydraulics import settle
from .mesh import unit
from .spec import PV

# pose dalam derajat: ayun, boom (+ naik), stick (+ menjauh/angkat), bucket (+ buka)
POSES = {
    "dimensi": dict(swing=0, boom=0, stick=0, bucket=0),
    "gali": dict(swing=0, boom=12, stick=60, bucket=78),
    "angkat": dict(swing=0, boom=23, stick=21, bucket=-7),
    "tuang": dict(swing=0, boom=28, stick=55, bucket=112),
}


def limits():
    """Batas gerak sendi (derajat) dibaca dari web/config.js: satu-satunya tempat angka itu ditulis."""
    import os
    import re
    s = open(os.path.join(os.path.dirname(__file__), "web", "config.js")).read()
    s = s[s.index("limits: {"):]
    return {k: tuple(float(v) for v in re.search(rf"\b{k}:\s*\[([^\]]+)\]", s).group(1).split(",")) for k in ("boom", "stick", "bucket")}


def R3(deg):
    c, s = np.cos(np.radians(deg)), np.sin(np.radians(deg))
    return np.array([[c, 0, -s], [0, 1, 0], [s, 0, c]])


def solve(boom=0, stick=0, bucket=0, swing=0, **_):
    """simpul -> (A, t) koordinat rangka atas; transformasi titik pose gambar: x' = A x + t."""
    T = {"upper": (np.eye(3), np.zeros(3))}

    def about(p, q, deg):
        """putar deg di titik gambar p yang kini berada di q"""
        A = R3(deg)
        p3, q3 = np.array([p[0], 0, p[1]]), np.array([q[0], 0, q[1]])
        return A, q3 - A @ p3
    ap = lambda M, p: (M[0] @ [p[0], 0, p[1]] + M[1])[[0, 2]]
    T["boom"] = about(PV["boom"], PV["boom"], boom)
    T["stick"] = about(PV["stick"], ap(T["boom"], PV["stick"]), boom + stick)
    ts = boom + stick
    T["bucket"] = about(PV["bucket"], ap(T["stick"], PV["bucket"]), ts + bucket)
    H, K = ap(T["stick"], PV["rocker"]), ap(T["bucket"], PV["bucket_link"])
    rl, ll = np.hypot(*(PV["link"] - PV["rocker"])), np.hypot(*(PV["bucket_link"] - PV["link"]))
    # cabang linkage: L di sisi yang sama terhadap garis H-K seperti pose gambar
    d0 = PV["bucket_link"] - PV["rocker"]
    s0 = np.sign(d0[0] * (PV["link"] - PV["rocker"])[1] - d0[1] * (PV["link"] - PV["rocker"])[0])
    d = K - H
    D = np.hypot(*d)
    a = (rl * rl - ll * ll + D * D) / (2 * D)
    h = np.sqrt(max(rl * rl - a * a, 0))
    L = H + d * a / D + s0 * np.array([-d[1], d[0]]) / D * h
    ang = lambda v: np.degrees(np.arctan2(v[1], v[0]))
    rk = ang(L - H) - ang(PV["link"] - PV["rocker"])
    T["rocker"] = about(PV["rocker"], H, rk)
    lk = ang(K - L) - ang(PV["bucket_link"] - PV["link"])
    T["link"] = about(PV["link"], L, lk)
    for n, (na, nb) in dict(boomcyl=("boom", "upper"), stickcyl=("boom", "stick"), bucketcyl=("stick", "rocker")).items():
        c = CYL[n]
        a_, b_ = ap(T[na], PV[c["a"]]), ap(T[nb], PV[c["b"]])
        fl = -1 if n == "boomcyl" else 1
        for tag, p, q in (("barrel", a_, b_), ("rod", b_, a_)):
            d = unit(q - p)
            A = np.array([[d[0], 0, -d[1] * fl], [0, fl, 0], [d[1], 0, d[0] * fl]])
            for t, s in (("L", 1), ("R", -1)):
                T[f"{n}_{tag}_{t}"] = (A, np.array([p[0], s * c["y"], p[1]]))
        T[n + "_len"] = np.hypot(*(b_ - a_))
    return T


def hose_ends(h, T):
    """Ujung slang (posisi, arah) dalam kerangka struktur atas untuk pose T."""
    _, na, pa, da, nb, pb, db, L, _r = h

    def g(n, p, d):
        A, t = T[n]
        p, d = np.asarray(p, float), np.asarray(d, float)
        if n.startswith("boomcyl"):          # sumbu y lokal silinder boom terbalik
            p, d = p * [1, -1, 1], d * [1, -1, 1]
        return A @ p + t, A @ d
    return (*g(na, pa, da), *g(nb, pb, db), L)


def hose_shapes(H, T):
    """Bentuk semua slang sekaligus: (jumlah, titik, 3)."""
    return settle([hose_ends(h, T) for h in H])

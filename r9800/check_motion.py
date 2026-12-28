"""Periksa enam silinder dan 64 slang di seluruh rentang gerak. python3 -m r9800.check_motion

Silinder: batang piston tidak boleh menonjol di belakang tabung, tidak boleh lepas dari tabung, dan mata batang tidak boleh menabrak kepala silinder.
Slang: radius tekuk, regangan (panjang lurus / panjang slang), dan tembusan kulit slang
ke balok boom atau stick (dua titik di tiap fitting diabaikan karena memang menempel dudukannya).
"""
import collections
import sys

import numpy as np

from . import hydraulics, rig
from .attachment import BOOM_BOT, BOOM_TOP, CYL, cylinders
from .profiles import P
from .spec import BOOM_HW, PV, STICK_HW

R_MIN, STRETCH_MAX, PEN_MAX = .20, 1.0, .005
NAMES = dict(katup="blok katup - pipa punggung", boomA="blok T - pangkal silinder boom", boomB="blok T - gland silinder boom", stick="palang klem - silinder stick",
             tengah="palang klem - pipa atas boom", sendi="ujung boom - stick", grease="pelumasan pusat di sendi", bucket="stick - silinder bucket")


def _inside(poly, q):
    a, b = poly, np.roll(poly, -1, 0)
    x, y = q[:, 0, None], q[:, 1, None]
    dy = np.where(b[:, 1] == a[:, 1], 1e-9, b[:, 1] - a[:, 1])
    return (((a[:, 1] > y) != (b[:, 1] > y)) & (x < (b[:, 0] - a[:, 0]) * (y - a[:, 1]) / dy + a[:, 0])).sum(1) % 2 == 1


def _edge(poly, q):
    a, d = poly, np.roll(poly, -1, 0) - poly
    w = q[:, None] - a
    t = np.clip((w * d).sum(-1) / np.maximum((d * d).sum(-1), 1e-12), 0, 1)
    return np.linalg.norm(w - t[..., None] * d, axis=-1).min(1)


def bend_radius(x):
    a, b, c = x[:-2], x[1:-1], x[2:]
    A = np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2
    return np.linalg.norm(a - b, axis=1) * np.linalg.norm(b - c, axis=1) * np.linalg.norm(a - c, axis=1) / np.maximum(4 * A, 1e-9)


RANGE = rig.limits()


def check_cylinders():
    parts = cylinders()
    bad = 0
    print(f"{'silinder':10s}{'jarak pin':>16s}{'sisa di pangkal':>17s}{'tumpang di tabung':>19s}{'celah kepala-mata':>19s}")
    ls = {n: [] for n in CYL}
    for b in np.linspace(*RANGE["boom"], 12):
        for s in np.linspace(*RANGE["stick"], 15):
            for k in np.linspace(*RANGE["bucket"], 24):
                T = rig.solve(boom=b, stick=s, bucket=k)
                for n in CYL:
                    ls[n].append(T[n + "_len"])
    for n, c in CYL.items():
        lo, hi = min(ls[n]), max(ls[n])
        rod = parts[n][1].P[:, :, 0].max()                          # ujung batang dari berkas mesh, bukan dari parameter
        back, grip, gap = lo - rod, c["L"] - (hi - rod), lo - c["L"] - c["eye"]
        ok = back > .20 and grip > .20 and gap > .02
        bad += not ok
        print(f"{n:10s}{lo:9.2f}-{hi:.2f} m{back:15.2f} m{grip:17.2f} m{gap:17.2f} m{'' if ok else '  <-- gagal'}")
    return bad


def check_clearance(tol=.03):
    """Bucket, rocker, link, dan silinder tidak boleh menembus stick di seluruh rentang bucket (titik permukaan mesh, daerah pin diabaikan)."""
    from . import attachment as at
    from .bake import occluder_points
    J, H = PV["bucket"], PV["rocker"]
    solids = (("badan stick", P["stick"], 0, STICK_HW), ("kaki stick", at.FOOT, .44, .92), ("rusuk kaki", at.WEB, .02, .46))
    barrel, rod = at.cylinders()["bucketcyl"]
    parts = [(n, occluder_points(m.P, h).astype(float), k) for n, m, h, k in (("bucket", at.bucket(), .05, "bucket"), ("rocker", at.rocker(), .03, "rocker"), ("link", at.link(), .03, "link"),
                                                                              ("tabung", barrel, .04, "bucketcyl_barrel_L"), ("batang", rod, .04, "bucketcyl_rod_L"))]
    worst, bad = {}, 0
    for k in np.linspace(*RANGE["bucket"], 40):
        T = rig.solve(bucket=k)
        for n, q, key in parts:
            X = q @ T[key][0].T + T[key][1]
            y = np.abs(X[:, 1])
            far = (np.hypot(X[:, 0] - J[0], X[:, 2] - J[1]) > .62) & (np.hypot(X[:, 0] - H[0], X[:, 2] - H[1]) > .40)
            for nm, poly, y0, y1 in solids:
                f = far & (y > y0 + .01) & (y < y1 - .01)
                if y0 == 0:
                    f &= ~((X[:, 0] > 14.05) & (y > .44) & (y < .90))
                Z = X[f][:, [0, 2]]
                i = _inside(poly, Z) if len(Z) else np.zeros(0, bool)
                d = _edge(poly, Z[i]).max() if i.any() else 0
                if d > worst.get(n, (0,))[0]:
                    worst[n] = (d, nm, k)
    print(f"{'bagian':10s}{'tembus stick':>14s}   ({RANGE['bucket'][0]:.0f} s.d. {RANGE['bucket'][1]:.0f} derajat)")
    for n, *_ in parts:
        d = worst.get(n, (0, "", 0))
        bad += d[0] > tol
        print(f"{n:10s}{d[0] * 1000:11.0f} mm {'' if d[0] <= tol else f'  <-- gagal: {d[1]} pada {d[2]:.0f}'}")
    return bad


def main():
    bc = check_cylinders() + check_clearance()
    H = hydraulics.hoses()
    boom = np.concatenate([BOOM_TOP, BOOM_BOT[::-1]])
    poses = list(rig.POSES.values()) + [dict(boom=b, stick=s, bucket=k) for b in (-12, 0, 16, 34) for s in (-4, 30, 66) for k in np.linspace(*RANGE["bucket"], 6)]
    res = collections.OrderedDict()
    for p in poses:
        M = rig.solve(**p)
        for h, x in zip(H, rig.hose_shapes(H, M)):
            r = res.setdefault(h[0].split("_")[0], [9.0, 0.0, 0.0, set()])
            r[3].add(h[0])
            r[0] = min(r[0], bend_radius(x).min())
            r[1] = max(r[1], np.linalg.norm(x[0] - x[-1]) / h[7])
            for n, poly in (("boom", boom), ("stick", P["stick"])):
                q = (x[2:-2] - M[n][1]) @ M[n][0]
                y = np.abs(q[:, 1])
                w = STICK_HW if n == "stick" else BOOM_HW + np.clip((4.2 - q[:, 0]) / 2.6, 0, 1) * .45
                ins = _inside(poly, q[:, [0, 2]]) & (y < w)
                if n == "stick":                     # celah silinder di ekor stick memang kosong
                    ins &= ~((q[:, 0] > 14.05) & (y > .44) & (y < .90))
                e = _edge(poly, q[:, [0, 2]])
                over = np.hypot(np.where(_inside(poly, q[:, [0, 2]]), 0, e), np.maximum(y - w, 0))   # jarak sumbu ke badan
                if n == "stick":
                    over = np.where((q[:, 0] > 14.0) & (y < .92), 9, over)
                r[2] = max(r[2], np.where(ins, np.minimum(e, w - y) + h[8], h[8] - over).max())
    bad = 0
    print(f"{len(poses)} pose\n{'kelompok':34s}{'slang':>6s}{'radius min':>12s}{'terentang':>11s}{'tembus':>9s}")
    for k, (r, s, d, names) in res.items():
        ok = r >= R_MIN and s <= STRETCH_MAX and d <= PEN_MAX
        bad += not ok
        print(f"{NAMES[k]:34s}{len(names):6d}{r:10.2f} m{s:11.0%}{max(d, 0) * 1000:6.0f} mm{'' if ok else '  <-- gagal'}")
    print("SILINDER DAN SLANG LOLOS" if not bad + bc else f"{bad} kelompok slang dan {bc} bagian logam gagal")
    return bad + bc


if __name__ == "__main__":
    sys.exit(1 if main() else 0)

"""Ukur berkas GLB jadi dan bandingkan dengan tabel dimensi resmi. python3 -m r9800.verify [berkas]"""
import json
import os
import struct
import sys

import numpy as np

from .spec import OFFICIAL as O

TOL = 0.010     # toleransi relatif 1 % (ISO 9248 memperbolehkan penyimpangan ukuran umum)


def read(path):
    """nama simpul -> titik dunia (x maju, y kiri, z atas) + matriks simpul."""
    b = open(path, "rb").read()
    n = struct.unpack("<I", b[12:16])[0]
    j = json.loads(b[20:20 + n])
    raw = b[28 + n:]
    pos = {}

    def acc(i):
        if i not in pos:
            a = j["accessors"][i]
            v = j["bufferViews"][a["bufferView"]]
            pos[i] = np.frombuffer(raw, "<f4", a["count"] * 3, v["byteOffset"]).reshape(-1, 3).astype(float)
        return pos[i]
    out, mats = {}, {}

    def walk(i, M):
        nd = j["nodes"][i]
        x, y, z, w = nd.get("rotation", [0, 0, 0, 1])
        R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                      [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
        T = np.eye(4)
        T[:3, :3], T[:3, 3] = R, nd.get("translation", [0, 0, 0])
        M = M @ T
        mats[nd["name"]] = M
        if "mesh" in nd:
            P = np.concatenate([acc(p["attributes"]["POSITION"]) for p in j["meshes"][nd["mesh"]]["primitives"]])
            Q = P @ M[:3, :3].T + M[:3, 3]
            out[nd["name"]] = np.c_[Q[:, 0], -Q[:, 2], Q[:, 1]]
        for c in nd.get("children", []):
            walk(c, M)
    walk(j["scenes"][0]["nodes"][0], np.eye(4))

    def tris(name):
        """segitiga dunia satu simpul"""
        nd = next(n for n in j["nodes"] if n["name"] == name)
        T = []
        for p in j["meshes"][nd["mesh"]]["primitives"]:
            a = j["accessors"][p["indices"]]
            v = j["bufferViews"][a["bufferView"]]
            i = np.frombuffer(raw, {5123: "<u2", 5125: "<u4"}[a["componentType"]], a["count"], v["byteOffset"]).astype(int)
            Q = acc(p["attributes"]["POSITION"]) @ mats[name][:3, :3].T + mats[name][:3, 3]
            T.append(np.c_[Q[:, 0], -Q[:, 2], Q[:, 1]][i].reshape(-1, 3, 3))
        return np.concatenate(T)
    return j, out, mats, tris


def lowest(T, xs, ys):
    """Permukaan terendah yang ditemui sinar tegak dari tanah pada kisi xs x ys."""
    a, b, c = T[:, 0], T[:, 1], T[:, 2]
    det = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])
    k = np.abs(det) > 1e-10
    a, b, c, det = a[k], b[k], c[k], det[k]
    best = np.inf
    for x in xs:
        for y in ys:
            u = ((x - a[:, 0]) * (c[:, 1] - a[:, 1]) - (y - a[:, 1]) * (c[:, 0] - a[:, 0])) / det
            v = ((b[:, 0] - a[:, 0]) * (y - a[:, 1]) - (b[:, 1] - a[:, 1]) * (x - a[:, 0])) / det
            h = (u >= 0) & (v >= 0) & (u + v <= 1)
            if h.any():
                best = min(best, (a[h, 2] + u[h] * (b[h, 2] - a[h, 2]) + v[h] * (c[h, 2] - a[h, 2])).min())
    return best


def measure(path):
    j, V, M, tris = read(path)
    _, V2, M2, _ = read(os.path.join(os.path.dirname(path), "atas.glb"))          # rumah atas dan tangga: berkas terpisah, kerangka sama
    V["upper"], V["ladder"], M["ladder"] = V2["rumah"], V2["ladder"], M2["ladder"]
    track = np.concatenate([v for k, v in V.items() if k.startswith("track_")])
    left = np.concatenate([v for k, v in V.items() if k.startswith("track_kiri")])
    U, B, S, R = V["upper"], V["boom"], V["stick"], V["rocker"]
    org = lambda n: np.array([M[n][0, 3], M[n][1, 3]])
    x = lambda q, a, b: q[(q[:, 0] > a) & (q[:, 0] < b)]
    rear = U[(np.abs(U[:, 1]) < 2.4) & (U[:, 2] < 7.0) & (U[:, 0] < -7)]
    house = U[(U[:, 0] > -7.2) & (U[:, 0] < 3.0) & (U[:, 2] > 4.5) & (U[:, 2] < 6.8)]
    m = dict(
        B=np.ptp(track[:, 1]), N=np.ptp(left[:, 1]), P=track[:, 2].max(), U=np.ptp(track[:, 0]),
        S=left[:, 1].max() + left[:, 1].min(), G=np.ptp(V["undercarriage"][:, 1]),
        C=U[(U[:, 1] > 2.4) & (U[:, 1] < 4.5) & (U[:, 0] > 2.7) & (U[:, 0] < 3.05)][:, 2].max(),
        D=-rear[:, 0].min(), D1=-U[:, 0].min(), F=U[(np.abs(U[:, 1] + 1.80) < .03) & (U[:, 2] < 7.36)][:, 0].max(),
        H=U[(U[:, 1] < -1.79) & (U[:, 1] > -3.76) & (U[:, 0] > 2.44) & (U[:, 2] < 7.36) & (U[:, 2] > 7.2)][:, 2].max(),
        H2=U[(U[:, 0] < -4.5) & (U[:, 1] > 0) & (U[:, 1] < .6)][:, 2].max(), H3=V["ladder"][:, 2].max(),
        K=U[(U[:, 0] < -7.32)][:, 2].min(), Q=lowest(tris("undercarriage"), np.linspace(-1.9, 1.9, 9), np.linspace(-1.35, 1.35, 9)),
        W=B[(B[:, 0] > 6.9) & (np.abs(B[:, 1]) > .8)][:, 2].max(), W1=B[:, 2].max(),
        A1=U[(U[:, 0] > 2.8) & (U[:, 2] > 8.7)][:, 1].max() + 3.78, A2=U[:, 1].max() + 3.78, A=V["ladder"][:, 1].max() - house[:, 1].min(),
        X=S[:, 0].max() - rear[:, 0].min(), Z=track[:, 0].max() - rear[:, 0].min(), V=R[R[:, 2].argmin(), 0] - track[:, 0].min(),
        BOOM=np.linalg.norm(org("stick") - org("boom")), STICK=np.linalg.norm(org("bucket") - org("stick")), BUCKET=np.ptp(V["bucket"][:, 1]))
    # E: tangga diturunkan ke sudut `turun`
    ex = j["nodes"][j["scenes"][0]["nodes"][0]]["extras"]
    a = np.radians(ex["tangga_deg"]["turun"] - ex["tangga_deg"]["terlipat"])
    p = org("ladder")
    q = V["ladder"][:, [0, 2]] - p
    q = q @ np.array([[np.cos(a), np.sin(a)], [-np.sin(a), np.cos(a)]]) + p
    m["E"] = -q[:, 0].min()
    m["_tangga_z"] = q[:, 1].min()
    # L: pusat idler dan sprocket dari lingkaran yang dilalui pad di kedua ujung track
    lo = [k for k in V if k.startswith("track_kiri")]
    f = np.array([M[k][:3, 3] for k in lo])[:, :2]
    ctr = []
    for q in (f[f[:, 0] > 4.45], f[f[:, 0] < -4.45]):
        s = np.linalg.lstsq(np.c_[2 * q, np.ones(len(q))], (q ** 2).sum(1), rcond=None)[0]
        ctr.append(s[0])
    m["L"] = ctr[0] - ctr[1]
    m["_pad"] = len(lo)
    m["_min_z"] = min(v[:, 2].min() for v in V.values())
    return m


NAMES = dict(A="lebar rumah + tangga", A1="lebar s.d. lampu", A2="lebar s.d. spion", B="lebar undercarriage", C="tinggi kabin", D="radius ekor", D1="radius ekor + kamera",
             E="jangkauan tangga turun", F="sumbu putar - muka depan", G="lebar s.d. telinga angkat", H="tinggi modul", H2="tinggi knalpot", H3="tinggi tangga terlipat",
             K="celah counterweight", L="jarak sumbu idler-sprocket", N="lebar pad", P="tinggi track", Q="ground clearance, balok tengah", S="jarak sumbu track", U="panjang track",
             V="track belakang - titik tumpu", W="tinggi boom", W1="tinggi railing boom", X="panjang total", Z="track depan - ekor", BOOM="mono boom", STICK="stick", BUCKET="lebar bucket")


def main(path=None):
    path = path or os.path.join(os.path.dirname(__file__), "web", "model", "liebherr-r9800.glb")
    m = measure(path)
    bad = 0
    print(f"{'':6s}{'dimensi':32s}{'resmi mm':>10s}{'model mm':>10s}{'selisih':>9s}")
    for k in sorted(NAMES, key=lambda k: (len(k) > 2, k)):
        o, v = O[k], m[k]
        e = (v - o) / o
        ok = abs(e) <= TOL
        bad += not ok
        print(f"{k:6s}{NAMES[k]:32s}{o * 1000:10,.0f}{v * 1000:10,.0f}{e:+9.2%} {'' if ok else '  <-- di luar toleransi'}")
    js = os.path.join(os.path.dirname(path), "dimensi.json")
    with open(js, "w") as f:
        rows = [dict(k=k, nama=NAMES[k], resmi=round(O[k] * 1000), model=round(float(m[k]) * 1000)) for k in sorted(NAMES, key=lambda k: (len(k) > 2, k))]
        f.write("[\n" + ",\n".join(json.dumps(r, ensure_ascii=False) for r in rows) + "\n]\n")
    print(f"pad per sisi: {m['_pad']}, titik terendah: {m['_min_z'] * 1000:.0f} mm, ujung tangga turun: {m['_tangga_z'] * 1000:.0f} mm dari tanah")
    print("SEMUA DIMENSI DALAM TOLERANSI" if not bad else f"{bad} dimensi di luar toleransi")
    return bad


if __name__ == "__main__":
    sys.exit(1 if main(*sys.argv[1:2]) else 0)

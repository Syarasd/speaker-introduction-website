"""python3 -m r9800.build  ->  r9800/web/model/liebherr-r9800.glb"""
import argparse
import multiprocessing as mp
import os
import time

import numpy as np

from . import attachment, bake, cab, decals, hydraulics, rig, undercarriage, upper
from .imgio import GLB, jpeg_bytes, png_bytes
from .mesh import MATS, MID, cat, take, unit
from .upper import fixwind
from .spec import OFFICIAL, PAD_N, PV, TRACK_Y

I3 = np.eye(3)
C = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float)      # mesin (x maju, y kiri, z atas) -> glTF (y atas)
FREE = {MID[n] for n in ("glass", "lamp", "amber", "decal", "screen", "gdust")}      # material sendiri, tidak masuk atlas
SEE = [MID["glass"], MID["gdust"]]                           # tembus cahaya: bukan penghalang AO
PARENT = dict(undercarriage=None, upper=None, ladder="upper", boom="upper", stick="boom", bucket="stick", rocker="stick", link="rocker")
for _n, _a, _b in (("boomcyl", "boom", "upper"), ("stickcyl", "boom", "stick"), ("bucketcyl", "stick", "rocker")):
    for _t in "LR":
        PARENT[f"{_n}_barrel_{_t}"], PARENT[f"{_n}_rod_{_t}"] = _a, _b


def ladder_frame(deg):
    c, s = np.cos(np.radians(deg)), np.sin(np.radians(deg))
    p = upper.LADDER_PIVOT
    return np.array([[c, 0, s], [0, 1, 0], [s, 0, -c]]), np.array([p[0], 0, p[1]])


def collect(log=print):
    """nama -> dict(mesh lokal, A, t dunia pada pose gambar, kind, share)."""
    t0 = time.time()
    G = {}
    under, pad, frames, pitch = undercarriage.build()
    G["undercarriage"] = dict(m=under, A=I3, t=np.zeros(3), kind=1)
    U = upper.build()
    G["upper"] = dict(m=U["upper"], A=I3, t=np.zeros(3), kind=0)
    A, t = ladder_frame(upper.ladder_angle())
    G["ladder"] = dict(m=fixdet(U["ladder"], A), A=fixA(A), t=t, kind=0)
    for n, fn, pv in (("boom", attachment.boom, "boom"), ("stick", attachment.stick, "stick"), ("bucket", attachment.bucket, "bucket"),
                      ("rocker", attachment.rocker, "rocker"), ("link", attachment.link, "link")):
        p = np.array([PV[pv][0], 0, PV[pv][1]])
        G[n] = dict(m=fn().xf(t=-p), A=I3, t=p, kind=2)
    M = rig.solve()
    for n, (b, r) in attachment.cylinders().items():
        for tag, me in (("barrel", b), ("rod", r)):
            for s in "LR":
                k = f"{n}_{tag}_{s}"
                G[k] = dict(m=me, A=M[k][0], t=M[k][1], kind=2, share=None if s == "L" else f"{n}_{tag}_L")
    for g_ in G.values():
        if not g_.get("share"):
            g_["m"] = fixwind(g_["m"])
    log(f"geometri {sum(len(g['m']) for g in G.values() if not g.get('share')):,} segitiga, {time.time() - t0:.1f} s")
    return G, pad, frames, M


def fixA(A):
    return A @ np.diag([1, 1, -1]) if np.linalg.det(A) < 0 else A


def fixdet(m, A):
    return m.xf(np.diag([1, 1, -1])) if np.linalg.det(A) < 0 else m


def weld(P, N, UV):
    n = len(P) * 3
    q = np.c_[np.rint(P.reshape(n, 3) * 1e5), np.rint(N.reshape(n, 3) * 500), np.rint(UV.reshape(n, 2) * 65535)].astype(np.int32)
    _, first, inv = np.unique(np.ascontiguousarray(q).view(np.dtype((np.void, 32))).ravel(), return_index=True, return_inverse=True)
    return first, inv.reshape(-1).astype(np.uint32)


def add_prim(g, m, uv, mat, wrap=False):
    f, idx = weld(m.P, m.N, uv)
    P = (m.P.reshape(-1, 3)[f] @ C.T).astype("<f4")
    N = np.zeros((len(f), 4), np.int8)                       # normal 8 bit (KHR_mesh_quantization): separuh ukuran berkas
    N[:, :3] = np.rint(unit(m.N.reshape(-1, 3)[f] @ C.T) * 127)
    T = uv.reshape(-1, 2)[f]
    T = T.astype("<f4") if wrap else np.clip(np.rint(T * 65535), 0, 65535).astype("<u2")
    i = idx.astype("<u4") if len(f) > 65535 else idx.astype("<u2")
    return dict(attributes=dict(POSITION=g.accessor(P, "VEC3", minmax=True), NORMAL=g.accessor(N, "VEC3", normalized=True, stride=4),
                                TEXCOORD_0=g.accessor(T, "VEC2", normalized=not wrap)),
                indices=g.accessor(i, "SCALAR", 34963), material=mat)


def quat(R):
    """Matriks rotasi -> kuaternion (x, y, z, w); stabil juga di dekat 180 derajat."""
    t = np.trace(R)
    d = [R[0, 0], R[1, 1], R[2, 2]]
    i = int(np.argmax(d))
    if t > d[i]:
        q = [R[2, 1] - R[1, 2], R[0, 2] - R[2, 0], R[1, 0] - R[0, 1], 1 + t]
    else:
        j, k = (i + 1) % 3, (i + 2) % 3
        q = [0.0] * 4
        q[i] = 1 + R[i, i] - R[j, j] - R[k, k]
        q[j] = R[j, i] + R[i, j]
        q[k] = R[k, i] + R[i, k]
        q[3] = R[k, j] - R[j, k]
    q = np.array(q)
    return (q / np.linalg.norm(q)).round(7).tolist()


def node(name, A, t, **k):
    return dict(name=name, rotation=quat(C @ A @ C.T), translation=[round(float(v), 6) for v in C @ t], **k)


def build(out, size=4096, natlas=3, ndir=96, quality=(90, 88, 86), log=print):
    t0 = time.time()
    G, pad, frames, M = collect(log)
    world = {k: g["m"].xf(g["A"], g["t"]) for k, g in G.items()}
    pads_w = [pad.xf(A, c + np.array([0, s * TRACK_Y, 0])) for s in (1, -1) for A, c in frames]
    H = hydraulics.hoses()
    hoses = list(zip(H, rig.hose_shapes(H, M)))
    hose_m = {h[0]: hydraulics.hose_mesh(X, h[-1], 12 if h[-1] > .02 else 7) for h, X in hoses}

    # buang segitiga yang tertutup total oleh bagiannya sendiri (tak pernah terlihat di pose mana pun)
    own = [k for k, gr in G.items() if not gr.get("share")]
    global _VIS
    _VIS = world
    bake.THREADS = 1
    n0 = n1 = 0
    with mp.get_context("fork").Pool(4) as pool:
        for k, keep in zip(own, pool.map(_visible, own, chunksize=1)):
            n0, n1 = n0 + len(keep), n1 + keep.sum()
            world[k], G[k]["m"] = take(world[k], keep), take(G[k]["m"], keep)
    log(f"segitiga tersembunyi dibuang: {n0 - n1:,} dari {n0:,}, {time.time() - t0:.0f} s")

    # ---------------- atlas utama
    names = own
    big = cat([world[k] for k in names])
    gid = np.concatenate([np.full(len(world[k]), i) for i, k in enumerate(names)])
    kind = np.concatenate([np.full(len(world[k]), G[k]["kind"]) for k in names])
    use = ~np.isin(big.M, list(FREE))
    sub = take(big, use)
    solid = lambda w: w.P[~np.isin(w.M, SEE)]
    occ = np.concatenate([bake.occluder_points(solid(w)) for w in world.values()] + [bake.occluder_points(w.P, .025) for w in pads_w]
                         + [bake.occluder_points(m.P, .03) for m in hose_m.values()])
    D = bake.Depth(occ, ndir, procs=4)
    log(f"titik penghalang AO {len(occ):,}, {ndir} arah, {time.time() - t0:.0f} s")
    bake.THREADS = 4
    _, cv = bake.chart_visibility(sub, D)
    sub.D *= np.clip(cv / .30, .16, 1)          # chart yang nyaris tak terlihat cukup beresolusi rendah
    px, at, ppm, p = bake.pack(sub, size, 190, natlas=natlas)
    log(f"atlas {natlas} x {size}: {len(np.unique(sub.C)):,} chart, {p:.0f} piksel/m ({1000 / p:.1f} mm/texel), {bake.pack.info}, {time.time() - t0:.0f} s")
    g = GLB("r9800 (Python + NumPy)")
    g.j["extensionsUsed"] = g.j["extensionsRequired"] = ["KHR_mesh_quantization"]
    qb, qn, qo = quality
    os.makedirs(os.path.dirname(out) or ".", exist_ok=True)

    def add_mat(name, base, nrm, orm):
        tb = g.texture(base, "image/jpeg", name + "_basecolor")
        tn = g.texture(nrm, "image/jpeg", name + "_normal")
        to = g.texture(orm, "image/jpeg", name + "_orm")
        log(f"  tekstur {name}: " + ", ".join(f"{len_:.1f} MB" for len_ in [g.j['bufferViews'][g.j['images'][g.j['textures'][i]['source']]['bufferView']]['byteLength'] / 1e6
                                                                          for i in (tb, tn, to)]))
        return g.add("materials", dict(name=name, pbrMetallicRoughness=dict(baseColorTexture=dict(index=tb), metallicRoughnessTexture=dict(index=to), metallicFactor=1, roughnessFactor=1),
                                       normalTexture=dict(index=tn), occlusionTexture=dict(index=to)))
    # ---------------- atlas pad track: empat varian keausan
    nv = 4
    pv = [pad.recharted() for _ in range(nv)]
    pm = cat(pv)
    ps = size // 2
    ppx, pat, pppm, pp = bake.pack(pm, ps, 380, natlas=1)
    step = undercarriage.pins()[1]
    pocc = np.concatenate([bake.occluder_points(pad.P + [d * step, 0, 0], .006) for d in (-1, 0, 1)])
    pocc = bake.Depth(pocc, min(ndir, 96), 1200, procs=4)
    pvar = np.repeat(np.arange(nv), len(pad))
    def encode(r):
        return jpeg_bytes(r[0], qb), jpeg_bytes(r[1], qn, sub=False), jpeg_bytes(bake.half(r[2]), qo)

    def job(a):
        if a == natlas:
            return encode(bake_pads(pm, ppx, pppm, ps, pocc, pvar, lambda *_: 0))
        return encode(bake.bake_atlas(sub, at == a, px, ppm, size, D, kind[use], lambda *_: 0))
    global _JOB
    _JOB = job
    bake.THREADS = 2
    with mp.get_context("fork").Pool(natlas + 1) as pool:
        tex = pool.map(_run, range(natlas + 1), chunksize=1)
    mats = [add_mat(f"R9800_atlas{a + 1}", *tex[a]) for a in range(natlas)]
    pmat = add_mat("R9800_track", *tex[natlas])
    log(f"panggang selesai {time.time() - t0:.0f} s (pad {pp:.0f} piksel/m)")

    # ---------------- material polos
    glass = g.add("materials", dict(name="kaca", alphaMode="BLEND", doubleSided=True,
                                    pbrMetallicRoughness=dict(baseColorFactor=[.10, .20, .17, .30], metallicFactor=0, roughnessFactor=.04)))
    lamp = g.add("materials", dict(name="lampu_kerja", emissiveFactor=[.10, .10, .09], pbrMetallicRoughness=dict(baseColorFactor=[.86, .87, .84, 1], metallicFactor=.1, roughnessFactor=.22)))
    amber = g.add("materials", dict(name="lampu_putar", emissiveFactor=[.25, .08, 0], pbrMetallicRoughness=dict(baseColorFactor=[1, .30, .01, 1], metallicFactor=0, roughnessFactor=.25)))
    hb, hnr, ho = hydraulics.hose_texture()
    tb = g.texture(jpeg_bytes(hb, 90), "image/jpeg", "slang_basecolor", 1)
    tn = g.texture(jpeg_bytes(hnr, 88, sub=False), "image/jpeg", "slang_normal", 1)
    to = g.texture(jpeg_bytes(bake.half(ho), 86), "image/jpeg", "slang_orm", 1)
    rubber = g.add("materials", dict(name="slang_karet", pbrMetallicRoughness=dict(baseColorTexture=dict(index=tb), metallicRoughnessTexture=dict(index=to), metallicFactor=0, roughnessFactor=1),
                                     normalTexture=dict(index=tn, scale=.8), occlusionTexture=dict(index=to)))
    sheet = decals.draw().astype(np.float32)
    grime = bake.fbm(np.stack([*np.meshgrid(np.arange(decals.W) / 90, np.arange(decals.H) / 90), np.zeros((decals.H, decals.W))], -1).reshape(-1, 3).astype(np.float32), 1., 5, 900, .6).reshape(decals.H, decals.W, 1)
    worn = sheet * (1 - .42 * bake.sstep(.42, .75, grime)) + np.array([150, 136, 116]) * .42 * bake.sstep(.42, .75, grime)
    td = g.texture(jpeg_bytes(np.rint(worn).clip(0, 255).astype(np.uint8), 90, sub=False), "image/jpeg", "label")
    ts = g.texture(jpeg_bytes(sheet.astype(np.uint8), 90, sub=False), "image/jpeg", "layar")
    tg = g.texture(png_bytes(cab.dust_texture()), "image/png", "debu_kaca")
    label = g.add("materials", dict(name="label", pbrMetallicRoughness=dict(baseColorTexture=dict(index=td), metallicFactor=0, roughnessFactor=.55)))
    screen = g.add("materials", dict(name="layar", emissiveFactor=[.9, .9, .9], emissiveTexture=dict(index=ts), pbrMetallicRoughness=dict(baseColorFactor=[.01, .01, .012, 1], metallicFactor=0, roughnessFactor=.18)))
    gdust = g.add("materials", dict(name="debu_kaca", alphaMode="BLEND", doubleSided=True, pbrMetallicRoughness=dict(baseColorTexture=dict(index=tg), metallicFactor=0, roughnessFactor=.95)))
    free = {MID["decal"]: label, MID["screen"]: screen, MID["gdust"]: gdust, MID["glass"]: glass, MID["lamp"]: lamp, MID["amber"]: amber}

    # ---------------- mesh dan simpul
    uv_all = np.where(np.isin(big.M, [MID["decal"], MID["screen"], MID["gdust"]])[:, None, None], big.UV, 0.0)
    uv_all[use] = px / size
    at_all = np.full(len(big), -1)
    at_all[use] = at
    mesh_id = {}
    for i, k in enumerate(names):
        f = gid == i
        loc, uv, aa = G[k]["m"], uv_all[f], at_all[f]
        prims = []
        for a in range(natlas):
            q = aa == a
            if q.any():
                prims.append(add_prim(g, take(loc, q), uv[q], mats[a]))
        for mid, mt in free.items():
            q = loc.M == mid
            if q.any():
                prims.append(add_prim(g, take(loc, q), uv[q], mt))
        mesh_id[k] = g.add("meshes", dict(name=k, primitives=prims))
    root = g.add("nodes", dict(name="Liebherr_R9800", children=[], extras=dict(
        satuan="meter", skala="1:1", dimensi_resmi_m=OFFICIAL, pose=rig.POSES, engsel_xz={k: v.tolist() for k, v in PV.items()},
        sumbu="x maju, y atas, z kanan mesin", tangga_deg=dict(terlipat=upper.ladder_angle(), turun=upper.ladder_angle(True)))))
    g.j["scenes"][0]["nodes"] = [root]
    nid = {}
    for k, gr in G.items():
        par = PARENT[k]
        A, t = gr["A"], gr["t"]
        if par:
            Ap, tp = G[par]["A"], G[par]["t"]
            A, t = Ap.T @ A, Ap.T @ (t - tp)
        nid[k] = g.add("nodes", node(k, A, t, mesh=mesh_id[gr.get("share") or k]))
        (g.j["nodes"][nid[par]] if par else g.j["nodes"][root]).setdefault("children", []).append(nid[k])
    # pad track
    pm_id = []
    for v in range(nv):
        f = pvar == v
        pm_id.append(g.add("meshes", dict(name=f"pad_{v + 1}", primitives=[add_prim(g, take(pm, f), ppx[f] / ps, pmat)])))
    rng = np.random.default_rng(41)
    for s, nm in ((1, "track_kiri"), (-1, "track_kanan")):
        tn = g.add("nodes", dict(name=nm, children=[]))
        g.j["nodes"][nid["undercarriage"]].setdefault("children", []).append(tn)
        for i, (A, c) in enumerate(frames):
            v = int(rng.integers(nv))
            g.j["nodes"][tn]["children"].append(g.add("nodes", node(f"{nm}_{i + 1:02d}", fixA(A), c + np.array([0, s * TRACK_Y, 0]), mesh=pm_id[v])))
    # slang
    hn = g.add("nodes", dict(name="slang", children=[]))
    g.j["nodes"][nid["upper"]].setdefault("children", []).append(hn)
    for h, X in hoses:
        me = hose_m[h[0]]
        mi = g.add("meshes", dict(name=h[0], primitives=[add_prim(g, me, me.UV, rubber, wrap=True)]))

        def anchor(n, p, d):
            p, d = np.asarray(p, float), np.asarray(d, float)
            if n.startswith("boomcyl"):
                p, d = p * [1, -1, 1], d * [1, -1, 1]
            if n in ("boom", "stick"):
                p = p - G[n]["t"]
            return dict(simpul=n, p=(C @ p).round(5).tolist(), d=(C @ unit(d)).round(5).tolist())
        ex = dict(a=anchor(*h[1:4]), b=anchor(*h[4:7]), panjang=h[7], r=h[8])
        g.j["nodes"][hn]["children"].append(g.add("nodes", dict(name="slang_" + h[0], mesh=mi, extras=ex)))
    g.save(out)
    log(f"{out}: {os.path.getsize(out) / 1e6:.1f} MB, {time.time() - t0:.0f} s")


_JOB = _VIS = None


def _visible(k):
    w = _VIS[k]
    f = ~np.isin(w.M, SEE)
    tm, _ = bake.chart_visibility(w, bake.Depth(bake.occluder_points(w.P[f], .022), 48, 1400))
    return tm > .012


def _run(a):
    return _JOB(a)


def bake_pads(pm, ppx, pppm, ps, pocc, pvar, log):
    """Pad memakai koordinat lokal; tiap varian digeser di ruang noise."""
    sh0 = bake.shade

    def shifted(mat, P, N, ao, W, dz, ed, kind):
        return sh0(mat, P + np.float32([1, .7, 0]) * np.float32(kind - 100) * 17.3, N, ao, W, dz * 0 + 9, ed, 3)
    bake.shade = shifted
    try:
        return bake.bake_atlas(pm, np.ones(len(pm), bool), ppx, pppm, ps, pocc, pvar + 100, log)
    finally:
        bake.shade = sh0


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("-o", "--out", default=os.path.join(os.path.dirname(__file__), "web", "model", "liebherr-r9800.glb"))
    ap.add_argument("--size", type=int, default=4096, help="sisi atlas dalam piksel")
    ap.add_argument("--ndir", type=int, default=96, help="jumlah arah AO")
    ap.add_argument("--cepat", action="store_true", help="pratinjau: atlas 2048, 32 arah AO")
    a = ap.parse_args()
    build(a.out, 2048 if a.cepat else a.size, ndir=32 if a.cepat else a.ndir)

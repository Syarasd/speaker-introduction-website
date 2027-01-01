"""Checks the exported files, not the builder: reads every FBX from disk and tests what Unreal
will see. Run with Blender's Python:

    blender --background --python tools/validate.py -- export        (or: python tools/validate.py export)

Exit code 1 if anything fails.
"""
import json
import math
import os
import re
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np

OPEN_SHEETS = re.compile(r"SM_MinePit_Terrain_|SM_Sump_Water")       # meant to have borders
UV_TILE = 2.0


# ------------------------------------------------------------------------------ FBX reading
def load(path):
    import bpy  # noqa: F401
    import addon_utils
    addon_utils.enable("io_scene_fbx", default_set=True)
    from io_scene_fbx import parse_fbx
    root, ver = parse_fbx.parse(path)
    top = {e.id: e for e in root.elems}
    props = {}
    for p in next(e for e in top[b"GlobalSettings"].elems if e.id == b"Properties70").elems:
        props[p.props[0].decode()] = p.props[4] if len(p.props) > 4 else None
    geo, model, mats = {}, {}, {}
    for e in top[b"Objects"].elems:
        name = e.props[1].split(b"\x00")[0].decode() if len(e.props) > 1 and isinstance(e.props[1], bytes) else ""
        if e.id == b"Geometry":
            geo[e.props[0]] = (name, e)
        elif e.id == b"Model":
            tr = {}
            for q in e.elems:
                if q.id == b"Properties70":
                    for p in q.elems:
                        if p.props[0].startswith(b"Lcl"):
                            tr[p.props[0].decode()] = np.array(p.props[4:7], float)
            model[e.props[0]] = (name, e.props[2].decode(), tr)
        elif e.id == b"Material":
            mats[e.props[0]] = name
    links = [(c.props[1], c.props[2]) for c in top[b"Connections"].elems if c.props[0] == b"OO"]
    return ver, props, geo, model, mats, links


def child(e, key):
    return next((q for q in e.elems if q.id == key), None)


def arrays(g):
    V = np.array(child(g, b"Vertices").props[0], float).reshape(-1, 3)
    idx = np.array(child(g, b"PolygonVertexIndex").props[0], np.int64)
    end = np.where(idx < 0)[0]
    idx = np.where(idx < 0, -idx - 1, idx)
    start = np.r_[0, end[:-1] + 1]
    cnt = end - start + 1
    uvs = []
    for q in g.elems:
        if q.id == b"LayerElementUV":
            uv = np.array(child(q, b"UV").props[0], float).reshape(-1, 2)
            ui = child(q, b"UVIndex")
            uvs.append((child(q, b"Name").props[0].decode(), uv[np.array(ui.props[0], np.int64)] if ui else uv))
    m = child(g, b"LayerElementMaterial")
    mi = np.array(child(m, b"Materials").props[0], np.int64) if m else np.zeros(0, np.int64)
    n = child(g, b"LayerElementNormal")
    N = np.array(child(n, b"Normals").props[0], float).reshape(-1, 3) if n else None
    if n is not None and child(n, b"NormalsIndex"):
        N = N[np.array(child(n, b"NormalsIndex").props[0], np.int64)]
    return V, idx, start, cnt, uvs, mi, N


# ------------------------------------------------------------------------------ geometry tests
def tri_list(start, cnt):
    """Corner indices (into the loop array) of a fan triangulation, and the face of each triangle."""
    T, F = [], []
    for k in range(3, int(cnt.max()) + 1):
        s = start[cnt == k]
        f = np.where(cnt == k)[0]
        for j in range(1, k - 1):
            T.append(np.stack([s, s + j, s + j + 1], 1))
            F.append(f)
    return np.vstack(T), np.concatenate(F)


def cross2(a, b):
    return a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]


def overlap(uv, T, res):
    """Share of covered pixels that more than one triangle claims (pixel centres, strict inside)."""
    P = uv[T]
    lo, hi = uv.min(0), uv.max(0)
    px = float((hi - lo).max()) / res
    P = (P - lo) / px
    ar = cross2(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])
    P = np.where((ar < 0)[:, None, None], P[:, [0, 2, 1]], P)
    a = np.abs(ar)
    a0, a1 = np.floor(P.min(1) - 0.5).astype(int), np.ceil(P.max(1) + 0.5).astype(int)
    W = int(math.ceil((hi[0] - lo[0]) / px)) + 2
    Hh = int(math.ceil((hi[1] - lo[1]) / px)) + 2
    cover = np.zeros(W * Hh, np.uint16)
    span = (a1 - a0).max(1)
    for k0, k1 in ((0, 4), (4, 8), (8, 16), (16, 32), (32, 64), (64, 128), (128, 256), (256, 512), (512, 1024), (1024, 100000)):
        sel = np.where((span >= k0) & (span < k1) & (a > 1e-9))[0]
        if not len(sel):
            continue
        k = min(k1, int(span[sel].max()) + 1)
        g = np.stack(np.meshgrid(np.arange(k), np.arange(k), indexing="ij"), -1).reshape(-1, 2)
        for ch in np.array_split(sel, max(1, len(sel) * k * k // 4_000_000 + 1)):
            q = a0[ch][:, None] + g[None]
            c = q + 0.5
            ok = np.ones(c.shape[:2], bool)
            for i in range(3):
                e0, e1 = P[ch, i], P[ch, (i + 1) % 3]
                d = e1 - e0
                s = d[:, None, 0] * (c[..., 1] - e0[:, None, 1]) - d[:, None, 1] * (c[..., 0] - e0[:, None, 0])
                ok &= s > 0.02 * np.linalg.norm(d, axis=1)[:, None]          # 2 % of a pixel inside
            ok &= (q[..., 0] >= 0) & (q[..., 1] >= 0) & (q[..., 0] < W) & (q[..., 1] < Hh)
            cover += np.bincount((q[..., 1] * W + q[..., 0])[ok], minlength=W * Hh).astype(np.uint16)
    return float((cover > 1).sum()) / max(1, int((cover > 0).sum()))


def shells(nv, idx, start, cnt):
    """Connected component of every face."""
    lab = np.arange(nv)
    face = np.repeat(np.arange(len(cnt)), cnt)
    while True:
        m = np.full(len(cnt), nv)
        np.minimum.at(m, face, lab[idx])
        new = lab.copy()
        np.minimum.at(new, idx, m[face])
        new = new[new]
        if (new == lab).all():
            return m
        lab = new


def check(path, want):
    name = os.path.basename(path)[:-4]
    bad, r = [], dict(name=name)

    def need(ok, msg):
        if not ok:
            bad.append(msg)
    ver, gs, geo, model, mats, links = load(path)
    need((gs["UpAxis"], gs["UpAxisSign"], gs["FrontAxis"], gs["FrontAxisSign"], gs["CoordAxis"], gs["CoordAxisSign"]) == (2, 1, 1, -1, 0, 1), "axis system is not Z up / -Y front")
    need(abs(gs["UnitScaleFactor"] - 1.0) < 1e-9, f"unit factor {gs['UnitScaleFactor']}")
    for n, kind, tr in model.values():
        need(np.allclose(tr.get("Lcl Scaling", 1), 1, atol=1e-5), f"{n}: scale not applied")
        if kind == "Mesh":
            need(np.allclose(tr.get("Lcl Rotation", 0), 0, atol=1e-4) and np.allclose(tr.get("Lcl Translation", 0), 0, atol=1e-4), f"{n}: transform not applied")
    meshes = {n: k for k, (n, kind, _) in model.items() if kind == "Mesh"}
    need(name in meshes, "no mesh named like the file")
    extra = [n for n in meshes if n != name and not re.fullmatch(rf"UCX_{re.escape(name)}_\d\d", n)]
    need(not extra, f"unexpected meshes {extra}")
    nulls = [n for n, kind, _ in model.values() if kind != "Mesh"]
    need(all(re.fullmatch(rf"SOCKET_{re.escape(name)}_\d\d", n) for n in nulls), f"socket names {nulls}")
    geo_of = {b: a for a, b in links if a in geo and b in model}
    V, idx, start, cnt, uvs, mi, N = arrays(geo[geo_of[meshes[name]]][1])
    # pivot and size (file is in centimetres)
    lo, hi = V.min(0), V.max(0)
    need(abs(lo[2]) < 0.05 and np.abs((lo + hi)[:2] / 2).max() < 0.05, f"pivot is not the bottom centre: {np.round(lo, 2)} {np.round(hi, 2)}")
    need(np.allclose((hi - lo) / 100, want["size_m"], atol=0.002), "size differs from the asset table")
    # topology
    need(cnt.max() <= 4 and cnt.min() >= 3, "faces with more than 4 corners")
    need(len(np.unique(idx)) == len(V), "loose vertices")
    T, TF = tri_list(start, cnt)
    A, B, D = V[idx[T[:, 0]]], V[idx[T[:, 1]]], V[idx[T[:, 2]]]
    nrm = np.cross(B - A, D - A)
    ar = np.linalg.norm(nrm, axis=1) / 2
    far = np.zeros(len(cnt))
    np.add.at(far, TF, ar)
    need((far > 1e-5).all(), f"{int((far <= 1e-5).sum())} zero-area faces")
    nxt = np.arange(len(idx)) + 1
    nxt[start + cnt - 1] = start
    e0, e1 = idx, idx[nxt]
    key, rev = e0 * len(V) + e1, e1 * len(V) + e0
    uq, c = np.unique(key, return_counts=True)
    need((c == 1).all(), f"{int((c > 1).sum())} edges with inconsistent winding or more than two faces")
    border = int((~np.isin(uq, rev)).sum())
    r["border_edges"] = border
    sheet = bool(OPEN_SHEETS.match(name))
    need(sheet or border == 0, f"{border} open edges")
    if not sheet:
        sh = shells(len(V), idx, start, cnt)[TF]
        ids, inv = np.unique(sh, return_inverse=True)
        vol = np.zeros(len(ids))
        np.add.at(vol, np.asarray(inv).reshape(-1), np.einsum("ij,ij->i", A, np.cross(B, D)) / 6)
        need((vol > 0).all(), f"{int((vol <= 0).sum())} of {len(ids)} shells are inside out")
        r["shells"] = len(ids)
    # normals
    need(N is not None and np.allclose(np.linalg.norm(N, axis=1), 1, atol=2e-2), "normals missing or not unit length")
    fn = np.zeros((len(cnt), 3))
    np.add.at(fn, TF, nrm)
    agree = np.einsum("ij,ij->i", N, np.repeat(fn, cnt, 0))
    need((agree > 0).mean() > 0.9995, f"{(1 - (agree > 0).mean()) * 100:.2f} % of the corner normals point through the face")
    # UVs
    need([u[0] for u in uvs] == ["UV0_Tiling", "UV1_Lightmap"], f"UV layers {[u[0] for u in uvs]}")
    uv0, uv1 = uvs[0][1], uvs[1][1]
    u = uv0[T] * UV_TILE
    ua = np.abs(cross2(u[:, 1] - u[:, 0], u[:, 2] - u[:, 0])) / 2
    fa = np.zeros(len(cnt))
    np.add.at(fa, TF, ua)
    den = np.sqrt(fa / (far / 1e4))
    o = np.argsort(den)
    w = np.cumsum(far[o]) / far.sum()
    q = lambda p: float(den[o][min(np.searchsorted(w, p), len(o) - 1)])       # noqa: E731
    r["density"] = [round(q(p), 3) for p in (0.02, 0.5, 0.98)]
    lim = (0.60, 1.25) if sheet else (0.80, 1.20)
    need(lim[0] <= q(0.02) and q(0.98) <= lim[1], f"texel density spread {r['density']}")
    res = 4096 if len(T) > 60000 else 2048
    o0 = overlap(uv0, T, res)
    k = uv1.max() / max(uv0.max(), 1e-12)
    same = np.allclose(uv1, uv0 * k, atol=2e-5)                              # same layout, only scaled: same answer
    r["overlap"] = [round(o0 * 100, 3), round((o0 if same else overlap(uv1, T, res)) * 100, 3)]
    need(max(r["overlap"]) < 0.05, f"UV overlap {r['overlap']} %")
    need(uv1.min() >= -1e-4 and uv1.max() <= 1.0001, "lightmap UVs leave 0..1")
    # slots
    slots = [mats[a] for a, b in links if a in mats and b == meshes[name]]
    need(len(set(mi.tolist())) == len(slots) and sorted(slots) == want["slots"], f"slots {slots}")
    need(all(re.fullmatch(r"M(_[A-Z][A-Za-z]*)+", s) for s in slots), "slot naming")
    r["slots"] = len(slots)
    # collision hulls: closed and convex
    for n, k in meshes.items():
        if n == name:
            continue
        hv, hi_, hs, hc, *_ = arrays(geo[geo_of[k]][1])
        ht, _ = tri_list(hs, hc)
        a, b, d = (hv[hi_[ht[:, i]]] for i in range(3))
        m = np.cross(b - a, d - a)
        m /= np.maximum(np.linalg.norm(m, axis=1, keepdims=True), 1e-12)
        dist = (hv[None] - a[:, None]) @ m[:, :, None]
        need(float(dist.max()) < 0.06, f"{n} is not convex ({float(dist.max()):.2f} cm)")
    need(len(meshes) - 1 == want["hulls"] and len(nulls) == want["sockets"], "hull or socket count")
    r.update(tris=int(len(T)), quads=round(float((cnt == 4).mean()) * 100), hulls=len(meshes) - 1, sockets=len(nulls), errors=bad)
    return r


# ------------------------------------------------------------------------------ assembled scene
def rotator_matrix(roll, pitch, yaw):
    """FRotationMatrix: columns are the images of the axes."""
    sr, cr, sp, cp, sy, cy = (f(math.radians(v)) for v in (roll, pitch, yaw) for f in (math.sin, math.cos))
    return np.array([[cp * cy, cp * sy, sp], [sr * sp * cy - cr * sy, sr * sp * sy + cr * cy, -sr * cp], [-(cr * sp * cy + sr * sy), cy * sr - cr * sp * sy, cr * cp]]).T


def check_scene(folder):
    import bpy
    bad = []
    bpy.ops.wm.open_mainfile(filepath=os.path.join(folder, "MineDewatering_Kit.blend"))
    lay = {i["name"]: i for i in json.load(open(os.path.join(folder, "layout.json")))["instances"]}
    asm = bpy.data.scenes["Assembled_Mine"]
    bpy.context.window.scene = asm
    bpy.context.view_layer.update()
    for s in bpy.data.scenes:
        if s.unit_settings.system != "METRIC" or abs(s.unit_settings.scale_length - 1) > 1e-9:
            bad.append(f"{s.name}: not in metres")
    for m in bpy.data.materials:
        kinds = {n.type for n in m.node_tree.nodes} if m.node_tree else set()
        if kinds - {"BSDF_PRINCIPLED", "OUTPUT_MATERIAL"}:
            bad.append(f"{m.name}: has shader nodes {kinds}")
    pics = [i.name for i in bpy.data.images if i.source in {"FILE", "GENERATED", "TILED"}]
    if pics:
        bad.append(f"file contains images {pics}")
    S = np.diag([1, -1, 1.0])
    n = 0
    ports = []
    for o in asm.objects:
        if o.type != "MESH":
            continue
        n += 1
        M = np.array(o.matrix_world)
        R = M[:3, :3]
        if not np.allclose(R @ R.T, np.eye(3), atol=1e-4) or np.linalg.det(R) < 0:
            bad.append(f"{o.name}: scaled or mirrored")
        i = lay[o.name]
        if not np.allclose(rotator_matrix(*i["ue_rotation_roll_pitch_yaw"]), S @ R @ S, atol=2e-4):
            bad.append(f"{o.name}: Unreal rotation is wrong")
        if not np.allclose(np.array(i["ue_location_cm"]) / 100, S @ M[:3, 3], atol=2e-4):
            bad.append(f"{o.name}: Unreal location is wrong")
        src = bpy.data.objects[i["asset"]]
        if src.data != o.data:
            bad.append(f"{o.name}: not a linked duplicate")
        if i["folder"].startswith(("PumpStation", "DischargePipeline", "Drainage/Outfall")):
            for c in src.children:
                if c.name.startswith("SOCKET_") and "Support" not in c.name and "AnchorBlock" not in c.name and "Pad" not in c.name:
                    W = M @ np.array(c.matrix_basis)                       # the kit scene is not evaluated here
                    ports.append((o.name, W[:3, 3], W[:3, 0]))
    if n != len(lay):
        bad.append(f"{n} objects, {len(lay)} rows in layout.json")
    P = np.array([p[1] for p in ports])
    D = np.array([p[2] for p in ports])
    mated, free = 0, []
    for a in range(len(ports)):
        d = np.linalg.norm(P - P[a], axis=1)
        d[a] = 9
        b = int(d.argmin())
        if d[b] < 0.0015 and D[a] @ D[b] < -0.99999:
            mated += 1
        else:
            free.append(ports[a][0])
    return bad, n, mated // 2, sorted(set(free))


def main(folder):
    table = {a["name"]: a for a in json.load(open(os.path.join(folder, "assets.json")))}
    files = sorted(f for f in os.listdir(os.path.join(folder, "fbx")) if f.endswith(".fbx"))
    jobs = [(os.path.join(folder, "fbx", f), table[f[:-4]]) for f in files]
    jobs.sort(key=lambda j: -os.path.getsize(j[0]))
    if os.name == "posix":
        with ProcessPoolExecutor(max_workers=min(4, os.cpu_count() or 1)) as ex:
            res = list(ex.map(check, *zip(*jobs)))
    else:                                                                    # Blender for Windows cannot spawn workers
        res = [check(*j) for j in jobs]
    res.sort(key=lambda r: r["name"])
    fail = 0
    print(f"{'asset':40s} {'tris':>7s} quads slots hulls sock  density 2/50/98%      overlap% uv0/uv1")
    for r in res:
        fail += bool(r["errors"])
        print(f"{r['name']:40s} {r['tris']:7d} {r['quads']:4d}% {r['slots']:5d} {r['hulls']:5d} {r['sockets']:4d}  {r['density']!s:22s} {r['overlap']}  {'ok' if not r['errors'] else 'FAIL ' + '; '.join(r['errors'])}")
    if set(table) != {f[:-4] for f in files}:
        fail += 1
        print("FAIL files and asset table differ")
    bad, n, mated, free = check_scene(folder)
    print(f"scene: {n} instances, {mated} flange joints mate within 1.5 mm, free ends: {', '.join(free)}")
    for b in bad:
        fail += 1
        print("FAIL", b)
    print("ALL CHECKS PASSED" if not fail else f"{fail} PROBLEMS")
    return fail


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    sys.exit(1 if main(args[0] if args else os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "export")) else 0)

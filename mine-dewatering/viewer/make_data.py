"""Data for the browser viewer: kit.json (one mesh per asset, AO in vertex colours) and scene.json.

    python viewer/make_data.py            (after build.py; needs Node.js, npx fetches gltfpack)

kit.json holds the compressed GLB as lines of base64: not every host serves .glb files.
"""
import base64
import json
import os
import subprocess

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
EXP = os.path.join(HERE, "..", "export")
OUT = os.path.join(HERE, "data")
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=os.path.join(EXP, "MineDewatering_Kit.blend"))
table = json.load(open(os.path.join(EXP, "assets.json")))
lay = json.load(open(os.path.join(EXP, "layout.json")))
kit, asm = bpy.data.scenes["Kit_Library"], bpy.data.scenes["Assembled_Mine"]
names = [a["name"] for a in table]
index = {n: i for i, n in enumerate(names)}

# instances, hulls, sockets
inst = []
for i in lay["instances"]:
    M = np.array(asm.objects[i["name"]].matrix_basis)
    inst.append([index[i["asset"]], i["name"], i["folder"]] + [round(float(v), 5) for v in M[:3].ravel()])
assets = []
for a in table:
    o = bpy.data.objects[a["name"]]
    hulls = []
    for c in sorted((c for c in o.children if c.name.startswith("UCX_")), key=lambda c: c.name):
        me = c.data
        me.calc_loop_triangles()
        hulls.append([[round(v, 3) for p in me.vertices for v in p.co], [int(k) for t in me.loop_triangles for k in t.vertices]])
    socks = [[round(float(v), 4) for v in np.array(c.matrix_basis)[:3, [3, 0]].T.ravel()] for c in o.children if c.name.startswith("SOCKET_")]
    assets.append(dict(name=a["name"], group=a["group"], size=a["size_m"], tris=a["tris"], slots=a["slots"], hulls=hulls, sockets=socks, fbx_kb=a["fbx_kb"]))

# ambient occlusion per asset, baked into a point colour attribute
sc = bpy.data.scenes.new("bake")
bpy.context.window.scene = sc
sc.render.engine = "CYCLES"
sc.cycles.samples, sc.cycles.device = int(os.environ.get("AO", "20")), "CPU"
sc.world = bpy.data.worlds.new("w")
for a in table:
    o = bpy.data.objects[a["name"]]
    me = o.data
    o.hide_render = False
    sc.collection.objects.link(o)
    loc = o.location.copy()
    o.location = (0, 0, 0)
    at = me.color_attributes.new(name="AO", type="BYTE_COLOR", domain="POINT")
    me.color_attributes.active_color = at
    me.color_attributes.render_color_index = 0
    sc.world.light_settings.distance = 5.0 if a["group"] == "Terrain" else max(0.25, min(1.2, 0.35 * max(a["size_m"])))
    for q in sc.objects:
        q.select_set(q == o)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
    # vertices buried in a neighbouring part bake to black: treat them as unknown, then smooth and soften
    n = len(me.vertices)
    c = np.empty(n * 4, np.float32)
    at.data.foreach_get("color", c)
    v = c.reshape(-1, 4)[:, 0].astype(float)
    e = np.empty(len(me.edges) * 2, np.int32)
    me.edges.foreach_get("vertices", e)
    e = e.reshape(-1, 2)
    known = (v > 0.07).astype(float)
    for _ in range(6):                                                       # spread known values into buried ones
        s_, w_ = np.bincount(e[:, 0], (v * known)[e[:, 1]], n) + np.bincount(e[:, 1], (v * known)[e[:, 0]], n), np.bincount(e[:, 0], known[e[:, 1]], n) + np.bincount(e[:, 1], known[e[:, 0]], n)
        fill = (known == 0) & (w_ > 0)
        v[fill], known[fill] = s_[fill] / w_[fill], 1.0
    v[known == 0] = 0.9
    s_, w_ = np.bincount(e[:, 0], v[e[:, 1]], n) + np.bincount(e[:, 1], v[e[:, 0]], n), np.bincount(e.ravel(), minlength=n)
    v = 0.6 * v + 0.4 * s_ / np.maximum(w_, 1)
    v = 0.22 + 0.78 * np.clip(v, 0, 1)
    c = np.column_stack([v, v, v, np.ones(n)]).astype(np.float32)
    at.data.foreach_set("color", c.ravel())
    lay1 = me.uv_layers.get("UV1_Lightmap")
    if lay1:
        me.uv_layers.remove(lay1)
    o.location = loc
    sc.collection.objects.unlink(o)
print("baked", len(table))
for a in table:
    o = bpy.data.objects[a["name"]]
    sc.collection.objects.link(o)
    o.location = (0, 0, 0)
    for c in list(o.children):
        c.parent = None
    o.select_set(True)
bpy.context.view_layer.update()
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "kit_raw.glb"), export_format="GLB", use_selection=True, export_yup=False, export_normals=True,
                          export_texcoords=True, export_tangents=False, export_materials="EXPORT", export_vertex_color="ACTIVE", export_all_vertex_colors=False,
                          export_active_vertex_color_when_no_material=True, export_animations=False, export_apply=False, export_extras=False, export_cameras=False, export_lights=False)

raw, glb, txt = (os.path.join(OUT, n) for n in ("kit_raw.glb", "kit.glb", "kit.json"))
subprocess.run(["npx", "--yes", "gltfpack@1.3.0", "-i", raw, "-o", glb] + "-cc -kn -km -kv -vtf -vpf -vp 16 -vn 10".split(), check=True)
with open(glb, "rb") as f:
    data = f.read()
with open(txt, "w") as f:
    json.dump([base64.b64encode(data[i:i + 49152]).decode() for i in range(0, len(data), 49152)], f, indent=0)
with open(os.path.join(OUT, "scene.json"), "w") as f:
    json.dump(dict(model_bytes=os.path.getsize(txt), slots=lay["slots"], assets=assets, instances=inst), f, separators=(",", ":"))
for p in (raw, glb):
    print(f"{os.path.basename(p)} {os.path.getsize(p) / 1e6:.1f} MB, removed after packing")
    os.remove(p)
print(f"kit.json {os.path.getsize(txt) / 1e6:.1f} MB")

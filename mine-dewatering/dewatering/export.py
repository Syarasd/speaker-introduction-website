"""Blender objects, hierarchy, FBX files and the layout table."""
import json
import math
import os

import bpy
import numpy as np
from mathutils import Matrix

from . import config as C
from .core import frame_x, mat_name, to_mesh

GROUPS = ("PumpStation", "Intake", "Valves", "Supports", "Pipeline", "Drainage", "Rocks", "Terrain")


# ------------------------------------------------------------------------------ helpers
def _collection(name, parent):
    c = bpy.data.collections.new(name)
    parent.children.link(c)
    return c


def _plain_mesh(name, part):
    me = bpy.data.meshes.new(name)
    me.from_pydata(part.V.tolist(), [], [[int(i) for i in f if i >= 0] for f in part.F])
    me.update()
    return me


def units(scene):
    scene.render.engine = "BLENDER_WORKBENCH"              # clay view; the one engine name every version knows
    u = scene.unit_settings
    u.system, u.scale_length, u.length_unit = "METRIC", 1.0, "METERS"


# ------------------------------------------------------------------------------ kit scene
def build_kit(scene, assets):
    """Every asset once: clean name, pivot at the bottom centre, transforms applied (rotation 0,
    scale 1), collision hulls and sockets as children. Laid out in rows for browsing."""
    units(scene)
    objs, x, y, row = {}, 0.0, 0.0, 0.0
    for g in GROUPS:
        col = _collection("KIT_" + g, scene.collection)
        x, row = 0.0, 0.0
        for a in sorted((a for a in assets.values() if a.group == g), key=lambda a: a.name):
            sx, sy, _ = a.size()
            if x > 0 and x + sx > 32:
                x, y, row = 0.0, y - row - 1.2, 0.0
            ob = bpy.data.objects.new(a.name, to_mesh(a.name, a.part, C.UV_TILE, a.normals))
            ob.location = (x + sx / 2, y - sy / 2, 0)
            col.objects.link(ob)
            x += sx + 1.2
            row = max(row, sy)
            for i, h in enumerate(a.hulls):
                n = f"UCX_{a.name}_{i:02d}"
                u = bpy.data.objects.new(n, _plain_mesh(n, h))
                u.parent, u.display_type, u.hide_render = ob, "WIRE", True
                col.objects.link(u)
            for i, (p, d) in enumerate(a.sockets):
                e = bpy.data.objects.new(f"SOCKET_{a.name}_{i:02d}", None)
                e.empty_display_type, e.empty_display_size = "ARROWS", 0.25
                e.parent = ob
                R = frame_x(d)
                e.matrix_local = Matrix([[*map(float, R[r]), float(p[r])] for r in range(3)] + [[0, 0, 0, 1]])
                col.objects.link(e)
            objs[a.name] = ob
        y -= row + 2.2
    return objs


# ------------------------------------------------------------------------------ assembled scene
def build_scene(scene, mine, objs):
    """Linked duplicates of the kit meshes, grouped under empties."""
    units(scene)
    root = bpy.data.objects.new("GRP_MineDewatering", None)
    root.empty_display_size = 4.0
    col = {}
    main = _collection("MINE", scene.collection)
    main.objects.link(root)
    groups = {}

    def group(path):
        if path in groups:
            return groups[path]
        head, _, tail = path.rpartition("/")
        parent = group(head) if head else root
        top = path.split("/")[0]
        if top not in col:
            col[top] = _collection("MINE_" + top, main)
        e = bpy.data.objects.new("GRP_" + tail, None)
        e.empty_display_size, e.parent = 1.0, parent
        col[top].objects.link(e)
        groups[path] = e
        return e
    count = {}
    for i in mine.inst:
        name = mine.K[i["key"]].name
        count[name] = count.get(name, 0) + 1
        i["name"] = f"{name}_i{count[name]:02d}"
        ob = bpy.data.objects.new(i["name"], objs[name].data)
        M = np.eye(4)
        M[:3, :3], M[:3, 3] = i["R"], i["t"]
        ob.parent = group(i["group"])
        ob.matrix_local = Matrix(M.tolist())
        col[i["group"].split("/")[0]].objects.link(ob)
    return root


# ------------------------------------------------------------------------------ FBX
def export_fbx(scene, objs, folder):
    """One file per asset: render mesh, UCX_ hulls and SOCKET_ nulls, centred on the pivot.
    Z up, +X kept, centimetres baked into the vertices, so Unreal needs no import rotation or
    scale and sockets land where they belong."""
    os.makedirs(folder, exist_ok=True)
    try:
        bpy.context.window.scene = scene
    except AttributeError:
        pass
    if not hasattr(bpy.types, "EXPORT_SCENE_OT_fbx"):
        import addon_utils
        addon_utils.enable("io_scene_fbx", default_set=True)
    sizes = {}
    for name, ob in objs.items():
        for o in bpy.context.view_layer.objects:
            o.select_set(False)
        loc = ob.location.copy()
        ob.location = (0, 0, 0)
        for o in (ob, *ob.children):
            o.select_set(True)
        bpy.context.view_layer.objects.active = ob
        bpy.context.view_layer.update()
        path = os.path.join(folder, name + ".fbx")
        bpy.ops.export_scene.fbx(
            filepath=path, use_selection=True, object_types={"MESH", "EMPTY"}, global_scale=1.0, apply_unit_scale=True,
            apply_scale_options="FBX_SCALE_NONE", axis_forward="Y", axis_up="Z", use_space_transform=True, bake_space_transform=True,
            use_mesh_modifiers=False, mesh_smooth_type="FACE", use_tspace=False, use_custom_props=False, add_leaf_bones=False,
            bake_anim=False, path_mode="AUTO", use_metadata=False)
        ob.location = loc
        sizes[name] = os.path.getsize(path)
    return sizes


# ------------------------------------------------------------------------------ layout table
def ue_rotator(R):
    """Blender rotation matrix to an Unreal rotator (roll, pitch, yaw) in degrees.
    Unreal is left-handed with Y mirrored: R' = S R S with S = diag(1, -1, 1); the angles follow
    FMatrix::Rotator()."""
    S = np.diag([1.0, -1.0, 1.0])
    M = S @ np.asarray(R, float) @ S
    X, Y, Zz = M[:, 0], M[:, 1], M[:, 2]
    pitch = math.atan2(X[2], math.hypot(X[0], X[1]))
    yaw = math.atan2(X[1], X[0])
    sy = np.array([-math.sin(yaw), math.cos(yaw), 0.0])
    roll = math.atan2(float(Zz @ sy), float(Y @ sy))
    return [math.degrees(v) + 0.0 for v in (roll, pitch, yaw)]


def write_layout(mine, path):
    rows = []
    for i in mine.inst:
        rows.append(dict(name=i["name"], asset=mine.K[i["key"]].name, folder=i["group"],
                         location_m=[round(float(v), 5) for v in i["t"]],
                         ue_location_cm=[round(float(i["t"][0]) * 100, 3), round(-float(i["t"][1]) * 100, 3), round(float(i["t"][2]) * 100, 3)],
                         ue_rotation_roll_pitch_yaw=[round(v, 5) for v in ue_rotator(i["R"])]))
    with open(path, "w") as f:
        json.dump(dict(units="metres in Blender, centimetres in Unreal", slots=C.SLOTS, instances=rows), f, indent=1)
    return rows


def asset_table(assets, sizes=None):
    out = []
    for a in assets.values():
        s = a.size()
        out.append(dict(name=a.name, group=a.group, size_m=[round(float(v), 3) for v in s], tris=a.part.tris(), verts=len(a.part.V),
                        slots=sorted({mat_name(int(i)) for i in np.unique(a.part.M)}), hulls=len(a.hulls), sockets=len(a.sockets), note=a.note,
                        fbx_kb=round((sizes or {}).get(a.name, 0) / 1024)))
    return out

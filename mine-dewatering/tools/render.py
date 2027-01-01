"""Clay previews of the built .blend. Materials are overridden for the render only; the file on disk
stays untextured.

    blender --background export/MineDewatering_Kit.blend --python tools/render.py -- OUT [shot,shot] [--w 1920] [--spp 48]
    python tools/render.py export/MineDewatering_Kit.blend OUT [shot,shot] [--w 1920] [--spp 48]
"""
import math
import os
import sys
import time

import bpy
from mathutils import Vector

# name: (scene, camera, target, lens, look, sun direction)
W, E_ = (-0.72, -0.42, 0.62), (0.66, -0.45, 0.66)
SHOTS = {
    "overview": ("mine", (46, -44, 47), (-3, 17, 3), 33, "clay", W),
    "aerial": ("mine", (92, -112, 118), (2, 9, 4), 38, "clay", W),
    "station": ("mine", (18.5, -13.5, 9.2), (-1.2, 4.6, 1.1), 36, "clay", W),
    "pump": ("unit", (9.8, 7.4, 4.3), (0.35, 0.05, 1.55), 46, "clay", E_),
    "pump_far": ("unit", (-5.2, -9.6, 3.9), (0.2, 0.0, 1.55), 46, "clay", (-0.35, -0.75, 0.75)),
    "engine": ("unit", (-0.15, 3.85, 2.75), (-0.55, 0.0, 1.85), 36, "clay", (0.2, 0.9, 0.55)),
    "wetend": ("unit", (4.9, 3.1, 3.5), (1.75, 0.0, 1.75), 42, "clay", E_),
    "intake": ("dive", (5.4, -11.6, -1.05), (-2.2, -4.6, -2.35), 33, "clay", (0.35, -0.55, 0.9)),
    "benches": ("mine", (23, 1.5, 15.5), (-2.5, 37, 10.5), 33, "clay", W),
    "berm": ("mine", (-15.3, 29.5, 13.0), (4, 34.3, 11.0), 30, "clay", (-0.6, -0.65, 0.6)),
    "drainage": ("mine", (3.6, 7.5, 6.6), (12.5, 25.5, 2.6), 33, "clay", W),
    "outfall": ("mine", (26, 62.5, 36.5), (13.8, 71.6, 29.3), 40, "clay", (0.5, -0.65, 0.65)),
    "slots": ("mine", (46, -44, 47), (-3, 17, 3), 33, "slots", W),
    "slots_pump": ("unit", (9.8, 7.4, 4.3), (0.35, 0.05, 1.55), 46, "slots", E_),
    "uv": ("mine", (18.5, -13.5, 9.2), (-1.2, 4.6, 1.1), 36, "uv", W),
    "wire": ("mine", (13, 9, 6.0), (11.5, 22.5, 2.2), 36, "wire", W),
    # working checks
    "culvertE": ("mine", (47, -3, 30), (56, -10, 20), 36, "clay", W), "culvertS": ("mine", (-4, -30, 17), (-13, -42, 9.5), 36, "clay", W),
    "culvertF": ("mine", (-24, 10, 5), (-32, 17, -0.3), 40, "clay", W), "culvertT": ("mine", (26, 54, 37), (33, 64, 29.5), 40, "clay", W),
    "chutetop": ("mine", (11.0, 38.5, 24.5), (17.6, 45.5, 18.8), 36, "clay", W), "chutebot": ("mine", (8.5, 15.5, 3.4), (12.4, 22.6, 0.0), 40, "clay", W),
    "channel": ("mine", (13.5, -6.5, 3.4), (9.3, 1.5, -0.6), 36, "clay", W), "riser": ("mine", (-4.5, 17, 4.5), (-11.3, 24.5, 4.2), 38, "clay", W),
    "kit": ("kit", (15.5, -63, 43), (15.0, -19.5, 0), 40, "clay", W),
}
COLORS = {
    "M_Overburden_Soil": "b98a5a", "M_Interburden_Rock": "9a9690", "M_Coal_Seam": "26272b", "M_Haul_Road_Gravel": "cdbb9a", "M_Sump_Mud": "6f5138",
    "M_Riprap_Rock": "7f8b93", "M_Water_Surface": "3f7f93", "M_Concrete_Pad": "d9d8d2", "M_Rusted_Steel": "a4512b", "M_Painted_Steel": "f0b323",
    "M_Painted_Steel_Dark": "3b4a63", "M_Galvanized_Steel": "aebac4", "M_Stainless_Steel": "dfe6ea", "M_Cast_Iron": "4d6fa8", "M_Bare_Steel": "8b8f94",
    "M_Engine_Paint": "e07b1f", "M_Radiator_Core": "5d5f63", "M_Brass_Fitting": "c9a227", "M_Safety_Paint": "d4322c", "M_HDPE_Pipe": "1d1f22",
    "M_Rubber_Hose": "55394f", "M_Black_Plastic": "2f3a2f", "M_Glass": "8fd0e6", "M_Gauge_Face": "ffffff",
}
GROUND = {"M_Overburden_Soil", "M_Interburden_Rock", "M_Coal_Seam", "M_Haul_Road_Gravel", "M_Sump_Mud", "M_Riprap_Rock"}


def lin(h):
    return tuple((v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4) for v in (int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)))


def shade(look):
    """Render-only look for every slot."""
    for m in bpy.data.materials:
        if not m.name.startswith("M_"):
            continue
        m.use_nodes = True
        nt = m.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        b = nt.nodes.new("ShaderNodeBsdfPrincipled")
        nt.links.new(b.outputs[0], out.inputs[0])
        g = m.name in GROUND
        c = (0.255, 0.243, 0.228) if g else (0.58, 0.565, 0.54)
        b.inputs["Roughness"].default_value = 0.85 if g else 0.55
        if look == "slots":
            c = lin(COLORS[m.name])
        b.inputs["Base Color"].default_value = (*c, 1)
        if look == "uv":                                                     # 25 cm squares, 1 m blocks, from UV0
            uv = nt.nodes.new("ShaderNodeUVMap")
            uv.uv_map = "UV0_Tiling"
            k1, k2 = nt.nodes.new("ShaderNodeTexChecker"), nt.nodes.new("ShaderNodeTexChecker")
            k1.inputs["Scale"].default_value, k2.inputs["Scale"].default_value = 8.0, 2.0
            k1.inputs["Color1"].default_value, k1.inputs["Color2"].default_value = (0.62, 0.62, 0.60, 1), (0.16, 0.17, 0.18, 1)
            k2.inputs["Color1"].default_value, k2.inputs["Color2"].default_value = (1, 1, 1, 1), (1.0, 0.62, 0.42, 1)
            mx = nt.nodes.new("ShaderNodeMix")
            mx.data_type, mx.blend_type = "RGBA", "MULTIPLY"
            mx.inputs[0].default_value = 1.0
            for k in (k1, k2):
                nt.links.new(uv.outputs[0], k.inputs["Vector"])
            nt.links.new(k1.outputs[0], mx.inputs[6])
            nt.links.new(k2.outputs[0], mx.inputs[7])
            nt.links.new(mx.outputs[2], b.inputs["Base Color"])
        if look == "wire":
            w = nt.nodes.new("ShaderNodeWireframe")
            w.use_pixel_size, w.inputs[0].default_value = True, 0.75
            mx = nt.nodes.new("ShaderNodeMix")
            mx.data_type = "RGBA"
            mx.inputs[6].default_value, mx.inputs[7].default_value = (*c, 1), (0.02, 0.05, 0.10, 1)
            nt.links.new(w.outputs[0], mx.inputs[0])
            nt.links.new(mx.outputs[2], b.inputs["Base Color"])
        if m.name in ("M_Glass", "M_Water_Surface") and look != "slots":
            t = nt.nodes.new("ShaderNodeBsdfTransparent")
            ms = nt.nodes.new("ShaderNodeMixShader")
            ms.inputs[0].default_value = 0.30 if m.name == "M_Glass" else 0.42
            b.inputs["Roughness"].default_value = 0.12
            if m.name == "M_Water_Surface":
                t.inputs[0].default_value = (0.62, 0.74, 0.76, 1)
                b.inputs["Base Color"].default_value = (0.10, 0.16, 0.18, 1)
            nt.links.new(t.outputs[0], ms.inputs[1])
            nt.links.new(b.outputs[0], ms.inputs[2])
            nt.links.new(ms.outputs[0], out.inputs[0])


def setup(sc, width, spp, ratio=9 / 16):
    sc.render.engine = "CYCLES"
    c = sc.cycles
    c.samples, c.use_denoising, c.device, c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transparent_max_bounces = spp, True, "CPU", 5, 3, 2, 12
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = width, int(width * ratio), 100
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.look = "AgX - Medium High Contrast"
    sc.view_settings.exposure = 0.10
    sc.render.image_settings.file_format = "PNG"
    w = bpy.data.worlds.new("sky")
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.70, 0.78, 0.90, 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = 0.46
    sc.world = w


def unit_scene():
    """The pump unit with its walkway on a plain floor."""
    sc = bpy.data.scenes.new("unit")
    for n in ("SM_DewateringPump_01", "SM_PumpWalkway_Side"):
        o = bpy.data.objects.new(n + "_view", bpy.data.objects[n].data)
        sc.collection.objects.link(o)
        if n.startswith("SM_PumpWalk"):                                      # same relative place as in the mine
            a = bpy.data.objects["SM_DewateringPump_01_i01"].matrix_basis
            b = bpy.data.objects["SM_PumpWalkway_Side_i01"].matrix_basis
            o.matrix_world = a.inverted() @ b
    me = bpy.data.meshes.new("floor")
    s = 80
    me.from_pydata([(-s, -s, 0), (s, -s, 0), (s, s, 0), (-s, s, 0)], [], [(0, 1, 2, 3)])
    f = bpy.data.materials.new("floor")
    f.use_nodes = True
    f.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.20, 0.20, 0.205, 1)
    f.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.9
    me.materials.append(f)
    sc.collection.objects.link(bpy.data.objects.new("floor", me))
    return sc


def main(args):
    if args and args[0].endswith(".blend"):
        bpy.ops.wm.open_mainfile(filepath=os.path.abspath(args.pop(0)))
    out = os.path.abspath(args.pop(0))
    opt = {"--w": 1920, "--spp": 48}
    for k in list(opt):
        if k in args:
            i = args.index(k)
            opt[k] = int(args[i + 1])
            del args[i:i + 2]
    shots = args[0].split(",") if args else ["aerial", "overview", "station", "pump", "pump_far", "engine", "wetend", "intake", "benches", "berm", "drainage", "outfall", "slots", "slots_pump", "uv", "wire"]
    os.makedirs(out, exist_ok=True)
    unit = None
    for s in shots:
        which, cam, tgt, lens, look, sun = SHOTS[s]
        if which == "unit":
            unit = sc = unit or unit_scene()
        else:
            sc = bpy.data.scenes["Kit_Library" if which == "kit" else "Assembled_Mine"]
        bpy.context.window.scene = sc
        setup(sc, opt["--w"], opt["--spp"])
        shade(look)
        water = [o for o in sc.objects if o.name.startswith("SM_Sump_Water")]
        for o in water:
            o.hide_render = which == "dive"
        l_ = bpy.data.lights.new("sun", "SUN")
        l_.energy, l_.angle = 5.0, math.radians(1.6)
        lo = bpy.data.objects.new("sun", l_)
        lo.rotation_euler = Vector(sun).to_track_quat("Z", "Y").to_euler()
        cd = bpy.data.cameras.new("cam")
        cd.lens, cd.clip_end, cd.clip_start = lens, 3000, 0.05
        co = bpy.data.objects.new("cam", cd)
        co.location = cam
        co.rotation_euler = (Vector(tgt) - Vector(cam)).to_track_quat("-Z", "Y").to_euler()
        for o in (lo, co):
            sc.collection.objects.link(o)
        sc.camera = co
        sc.render.filepath = os.path.join(out, s + ".png")
        t = time.time()
        bpy.ops.render.render(write_still=True)
        print(f"shot {s} {time.time() - t:.0f}s")
        for o in (lo, co):
            bpy.data.objects.remove(o)


if __name__ == "__main__":
    main(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:])

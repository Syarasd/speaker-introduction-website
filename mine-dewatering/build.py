"""Open-pit coal mine dewatering system: builds the kit and the assembled mine in Blender.

In Blender:   open this file in the Text Editor and press Run Script (keep the folder together).
Command line: blender --background --python build.py -- [--out FOLDER] [--no-fbx] [--no-blend]

Two scenes are created: Kit_Library (every asset once, pivot at the bottom centre, collision and
sockets as children) and Assembled_Mine (linked duplicates). Materials are named slots only.
Dimensions live in dewatering/config.py. Works in Blender 4.2 and newer.
"""
import argparse
import importlib
import json
import os
import sys
import time

import bpy


def here():
    """Folder of this script, also when it is run from the Text Editor."""
    for p in (globals().get("__file__"), getattr(getattr(bpy.context, "space_data", None), "text", None)):
        p = bpy.path.abspath(p.filepath) if hasattr(p, "filepath") else p
        if p and os.path.isdir(os.path.join(os.path.dirname(os.path.abspath(p)), "dewatering")):
            return os.path.dirname(os.path.abspath(p))
    for t in bpy.data.texts:
        d = os.path.dirname(bpy.path.abspath(t.filepath)) if t.filepath else ""
        if d and os.path.isdir(os.path.join(d, "dewatering")):
            return d
    raise RuntimeError("Save build.py next to the 'dewatering' folder and open it from there.")


def clean():
    """Remove what an earlier run left in this file, so names stay free of .001 endings."""
    mine = [s for s in bpy.data.scenes if s.name.split(".")[0] in {"Kit_Library", "Assembled_Mine"}]
    if not mine:
        return
    if len(mine) == len(bpy.data.scenes):
        bpy.data.scenes.new("Scene")
    for s in mine:
        for ob in list(s.collection.all_objects):
            bpy.data.objects.remove(ob)
        for c in list(s.collection.children_recursive):
            bpy.data.collections.remove(c)
        bpy.data.scenes.remove(s)
    for me in [m for m in bpy.data.meshes if not m.users]:
        bpy.data.meshes.remove(me)


def main(argv=None):
    root = here()
    clean()
    if root not in sys.path:
        sys.path.insert(0, root)
    for m in [m for m in sys.modules if m == "dewatering" or m.startswith("dewatering.")]:
        del sys.modules[m]                                 # pick up edited files when run again
    export = importlib.import_module("dewatering.export")
    scene = importlib.import_module("dewatering.scene")

    ap = argparse.ArgumentParser(prog="build.py")
    ap.add_argument("--out", default=os.path.join(root, "export"))
    ap.add_argument("--no-fbx", action="store_true")
    ap.add_argument("--no-blend", action="store_true")
    o = ap.parse_args(argv if argv is not None else [])
    t0 = time.time()
    os.makedirs(o.out, exist_ok=True)

    mine = scene.Mine()
    print(f"[{time.time() - t0:5.1f}s] geometry: {len(mine.K)} assets, {len(mine.inst)} instances")

    keep = not bpy.app.background and bool(bpy.data.filepath or len(bpy.data.objects) > 3)      # someone's open file
    old = [s.name for s in bpy.data.scenes]
    kit = bpy.data.scenes.new("Kit_Library")
    objs = export.build_kit(kit, mine.K)
    asm = bpy.data.scenes.new("Assembled_Mine")
    export.build_scene(asm, mine, objs)
    if not keep:                                           # start from an empty file when run headless
        for n in old:
            s = bpy.data.scenes.get(n)
            for ob in list(s.collection.all_objects):
                bpy.data.objects.remove(ob)
            bpy.data.scenes.remove(s)
    print(f"[{time.time() - t0:5.1f}s] scenes built")

    sizes = None
    if not o.no_fbx:
        sizes = export.export_fbx(kit, objs, os.path.join(o.out, "fbx"))
        print(f"[{time.time() - t0:5.1f}s] {len(sizes)} FBX files, {sum(sizes.values()) / 1e6:.1f} MB")
    export.write_layout(mine, os.path.join(o.out, "layout.json"))
    with open(os.path.join(o.out, "assets.json"), "w") as f:
        json.dump(export.asset_table(mine.K, sizes), f, indent=1)
    try:
        bpy.context.window.scene = asm
    except AttributeError:
        pass
    if not o.no_blend:
        bpy.ops.outliner.orphans_purge(do_recursive=True)
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(o.out, "MineDewatering_Kit.blend"), compress=True)
        print(f"[{time.time() - t0:5.1f}s] saved MineDewatering_Kit.blend")
    return mine, objs


if __name__ == "__main__":
    main(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])

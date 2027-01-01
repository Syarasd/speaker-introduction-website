"""Import the dewatering kit into Unreal Engine 5 and place the assembled mine.

Run it in the editor: Tools > Execute Python Script, or type this in the Output Log (Cmd):
    py "C:/path/to/mine-dewatering/ue5/import_to_unreal.py"
Needs the Python Editor Script Plugin. Open or create the target level first.

What it does
 1. imports every FBX from ../export/fbx (one static mesh each, with its UCX hulls and sockets)
 2. turns Nanite on and sets the terrain to use its own triangles as collision
 3. makes one plain material per slot name and assigns it, or your Megascans instance from
    MEGASCANS below
 4. spawns the actors from ../export/layout.json into World Outliner folders
"""
import json
import os

import unreal

# ---------------------------------------------------------------- settings
KIT_FOLDER = ""                      # the mine-dewatering folder; empty = found from this script's location
DEST = "/Game/MineDewatering"
IMPORT_MESHES = True
PLACE_ACTORS = True
ORIGIN_CM = (0.0, 0.0, 0.0)          # where the centre of the pit floor goes in the level

# Put your Quixel / Megascans material instances here, slot name -> asset path. Slots that are not
# listed get a plain grey material of the same name, which you can edit or replace later.
MEGASCANS = {
    # "M_Coal_Seam": "/Game/Megascans/Surfaces/Coal_Rock/MI_Coal_Rock",
    # "M_Overburden_Soil": "/Game/Megascans/Surfaces/Dry_Soil/MI_Dry_Soil",
}
NO_NANITE = {"SM_Sump_Water"}        # water usually gets a translucent material

KIT = KIT_FOLDER or os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
EXPORT = os.path.normpath(os.path.join(KIT, "export"))

assets = unreal.EditorAssetLibrary
tools = unreal.AssetToolsHelpers.get_asset_tools()


def import_meshes(names):
    tasks = []
    for n in names:
        t = unreal.AssetImportTask()
        t.set_editor_property("filename", os.path.join(EXPORT, "fbx", n + ".fbx"))
        t.set_editor_property("destination_path", DEST + "/Meshes")
        t.set_editor_property("destination_name", n)
        t.set_editor_property("automated", True)
        t.set_editor_property("replace_existing", True)
        t.set_editor_property("save", True)
        tasks.append(t)
    tools.import_asset_tasks(tasks)


def find_mesh(name):
    """The importer may put the mesh in a sub-folder, so look for it by name."""
    direct = f"{DEST}/Meshes/{name}"
    if assets.does_asset_exist(direct):
        m = assets.load_asset(direct)
        if isinstance(m, unreal.StaticMesh):
            return m
    for p in assets.list_assets(DEST + "/Meshes", recursive=True):
        if p.rsplit(".", 1)[-1] == name:
            m = assets.load_asset(p)
            if isinstance(m, unreal.StaticMesh):
                return m
    return None


def slot_materials(slots):
    out = {}
    for s in slots:
        path = MEGASCANS.get(s)
        if path and assets.does_asset_exist(path):
            out[s] = assets.load_asset(path)
            continue
        if path:
            unreal.log_warning(f"{s}: {path} not found, using a plain material")
        mine = f"{DEST}/Materials/{s}"
        out[s] = assets.load_asset(mine) if assets.does_asset_exist(mine) else tools.create_asset(s, DEST + "/Materials", unreal.Material, unreal.MaterialFactoryNew())
    return out


def set_up_mesh(mesh, name, mats):
    sub = unreal.get_editor_subsystem(unreal.StaticMeshEditorSubsystem)
    for i, sm in enumerate(mesh.get_editor_property("static_materials")):
        slot = str(sm.get_editor_property("material_slot_name"))
        if slot in mats:
            mesh.set_material(i, mats[slot])
        else:
            unreal.log_warning(f"{name}: slot {slot} is not in the slot list")
    if name.startswith("SM_MinePit_Terrain"):
        sub.set_collision_complexity(mesh, unreal.CollisionTraceFlag.CTF_USE_COMPLEX_AS_SIMPLE)
    if name not in NO_NANITE:
        s = sub.get_nanite_settings(mesh)
        s.set_editor_property("enabled", True)
        sub.set_nanite_settings(mesh, s, apply_changes=True)
    assets.save_loaded_asset(mesh)


def place(rows, meshes):
    actors = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
    done = 0
    with unreal.ScopedSlowTask(len(rows), "Placing the mine") as task:
        task.make_dialog(True)
        for r in rows:
            task.enter_progress_frame(1, r["name"])
            if task.should_cancel():
                break
            mesh = meshes.get(r["asset"])
            if mesh is None:
                continue
            x, y, z = (a + b for a, b in zip(r["ue_location_cm"], ORIGIN_CM))
            roll, pitch, yaw = r["ue_rotation_roll_pitch_yaw"]
            a = actors.spawn_actor_from_object(mesh, unreal.Vector(x, y, z), unreal.Rotator(roll=roll, pitch=pitch, yaw=yaw))
            a.set_actor_label(r["name"])
            a.set_folder_path("MineDewatering/" + r["folder"])
            done += 1
    return done


def main():
    with open(os.path.join(EXPORT, "layout.json")) as f:
        layout = json.load(f)
    names = sorted(f[:-4] for f in os.listdir(os.path.join(EXPORT, "fbx")) if f.endswith(".fbx"))
    if IMPORT_MESHES:
        import_meshes(names)
    meshes = {n: find_mesh(n) for n in names}
    missing = [n for n, m in meshes.items() if m is None]
    if missing:
        unreal.log_warning("not imported: " + ", ".join(missing))
    mats = slot_materials(layout["slots"])
    for n, m in meshes.items():
        if m is not None:
            set_up_mesh(m, n, mats)
    placed = place(layout["instances"], meshes) if PLACE_ACTORS else 0
    unreal.log(f"Mine dewatering kit: {len(names) - len(missing)} meshes imported, {placed} actors placed")


main()

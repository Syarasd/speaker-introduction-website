"""Fills the asset and slot tables of README.md from export/assets.json and layout.json."""
import json
import os
import re

root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
A = json.load(open(os.path.join(root, "export", "assets.json")))
L = json.load(open(os.path.join(root, "export", "layout.json")))
title = dict(PumpStation="Pump station", Intake="Intake", Pipeline="Discharge pipeline", Valves="Valves and gauges", Supports="Pipe supports", Drainage="Drainage", Terrain="Pit terrain", Rocks="Loose rock")
used = {}
for i in L["instances"]:
    used[i["asset"]] = used.get(i["asset"], 0) + 1
out = []
for g, t in title.items():
    out += [f"**{t}**", "", "| Mesh | Size, m | Triangles | Slots | Hulls | Sockets | In the mine |", "|---|---|--:|--:|--:|--:|--:|"]
    for a in sorted((a for a in A if a["group"] == g), key=lambda a: a["name"]):
        out.append(f"| `{a['name']}` | {' x '.join(f'{v:.2f}' for v in a['size_m'])} | {a['tris']:,} | {len(a['slots'])} | {a['hulls'] or '-'} | {a['sockets'] or '-'} | {used.get(a['name'], 0) or '-'} |")
    out.append("")
slots = ["| Slot | For |", "|---|---|"] + [f"| `{k}` | {v} |" for k, v in L["slots"].items()]
p = os.path.join(root, "README.md")
s = open(p).read()


def put(s, key, text):
    mark = f"<!-- {key} -->"
    if "@" + key + "@" in s:
        return s.replace("@" + key + "@", f"{mark}\n{text}\n{mark}")
    return re.sub(re.escape(mark) + r".*?" + re.escape(mark), lambda m: f"{mark}\n{text}\n{mark}", s, flags=re.S)


s = put(put(s, "ASSETS", "\n".join(out).strip()), "SLOTS", "\n".join(slots))
s = s.replace("@N_ASSETS@", str(len(A))).replace("@N_INST@", str(len(L["instances"])))
open(p, "w").write(s)
print(len(A), "assets,", len(L["instances"]), "instances")

"""All dimensions in one place. Metres unless noted. Sources are listed in README.md.

Change a number here, rebuild, and every asset and the assembled scene follow.
"""

# ------------------------------------------------------------------ UV and mesh density
UV_TILE = 2.0            # one 0..1 UV tile covers this many metres (a common Megascans surface size)
N_PIPE = 40              # segments around the DN350 pipe
TERRAIN_STEP = 0.36      # spacing of the pit mesh along the walls
TERRAIN_ROW = 0.25       # spacing of the rows on the bench faces
TERRAIN_SKIRT = True     # vertical cut faces on the outer edge, down to the base

# ------------------------------------------------------------------ flanges, EN 1092-1 type 11, PN16
# DN: pipe OD, wall, flange OD, bolt circle, bolts, bolt size, thickness C2, raised face, hub N1, hub length H
FLANGE = {
    80:  (0.0889, 0.0055, 0.200, 0.160, 8, 0.016, 0.020, 0.138, 0.105, 0.050),
    100: (0.1143, 0.0060, 0.220, 0.180, 8, 0.016, 0.020, 0.158, 0.131, 0.052),
    150: (0.1683, 0.0071, 0.285, 0.240, 8, 0.020, 0.022, 0.212, 0.184, 0.055),
    200: (0.2191, 0.0080, 0.340, 0.295, 12, 0.020, 0.024, 0.268, 0.235, 0.062),
    250: (0.2730, 0.0088, 0.405, 0.355, 12, 0.024, 0.026, 0.320, 0.292, 0.070),
    300: (0.3239, 0.0095, 0.460, 0.410, 12, 0.024, 0.028, 0.378, 0.344, 0.078),
    350: (0.3556, 0.0095, 0.520, 0.470, 16, 0.024, 0.030, 0.438, 0.390, 0.082),
}
GASKET = 0.004           # full gasket thickness; each flanged end carries half of it

# ------------------------------------------------------------------ HDPE line, PE100 SDR11 PN16, dn355
HDPE_OD = 0.355
HDPE_WALL = 0.0322
HDPE_COLLAR_OD = 0.430
HDPE_COLLAR_T = 0.045
HDPE_RING_T = 0.034      # loose steel backing ring, drilled as DN350 PN16

# ------------------------------------------------------------------ elbows
BEND_R = 0.5334          # 1.5 x 14 in, long-radius butt-weld elbow
ELBOW_CF = {90: 0.75, 65: 0.517, 45: 0.40, 22.5: 0.25}   # centre to flange face
ELBOW_HDPE_CF = 1.00     # fabricated HDPE segment bend

# ------------------------------------------------------------------ pump unit (Multiflo MF420EXHV class)
PUMP = dict(
    base_L=6.240, base_W=2.040, height=3.470,             # unit without skid
    skid_L=8.516, skid_W=2.121, height_skid=3.886,        # unit on the heavy tow skid
    base_H=0.700,                                         # fuel cell / base frame
    shaft_z=1.345,                                        # pump centre line above the base underside
    disch_z=0.334,                                        # DN350 discharge line above the base underside
    disch_y=1.400,                                        # its distance from the unit centre line
)
PAD_T = 0.250            # concrete pad thickness

# ------------------------------------------------------------------ pipeline heights
LINE_H_FLOOR = 1.000     # pipe centre above the pit floor (steel trestles)
LINE_H_BERM = 0.500      # pipe centre above berms and surface (concrete sleepers)
FACE_OFF = 0.550         # pipe centre above the bench face on the risers

# ------------------------------------------------------------------ pit geometry
BENCH_H = 10.0           # bench height
FACE_DEG = 65.0          # bench face angle (East Kalimantan coal case study)
Z_SURFACE, Z_BERM1, Z_BERM2, Z_FLOOR = 30.0, 20.0, 10.0, 0.0
Z_SUMP = -6.0            # sump floor
Z_WATER = -1.8           # water level, 1.8 m freeboard
Z_BASE = -8.0            # underside of the terrain block
SUMP_DEG = 60.0          # sump walls
FLOOR_A, FLOOR_R = 38.0, 14.0                     # half length and corner radius of the pit floor
SUMP_X, SUMP_Y, SUMP_A, SUMP_B, SUMP_R = 4.0, -10.0, 16.0, 7.0, 4.0
RAMP_W = 11.0            # access ramp including drain and windrow
DRAIN_B = 0.60           # bottom width of the bench trenches
DRAIN_DEG = 60.0         # trench side slope
DRAIN_D0 = 0.80          # depth at the high point (leaves cover over the culverts)
DRAIN_DLOW = 1.20        # depth at the low point (fall follows from the length: 0.15 to 0.24 %)
DRAIN_TOE = 1.70         # trench centre line, distance from the toe of the face above
CHANNEL_FALL = 0.003      # lined channel from the floor drain to the sump
OUT_DEPTH, OUT_SLOPE = 1.60, 1.5                  # receiving channel at the outfall: depth, banks 1 : 1.5
BLOCK_X, BLOCK_Y = 106.0, 92.0                    # half size of the terrain block

# ------------------------------------------------------------------ material slots
SLOTS = {
    # terrain
    "M_Overburden_Soil": "weathered soil and clay above the first bench, natural surface",
    "M_Interburden_Rock": "mudstone / sandstone between the seams, exposed bench faces",
    "M_Coal_Seam": "coal seams in the bench faces, coal lumps",
    "M_Haul_Road_Gravel": "berm surfaces, ramps and pit floor",
    "M_Sump_Mud": "sump walls and floor, trench beds",
    "M_Riprap_Rock": "armour stone at chutes and outfall",
    "M_Water_Surface": "sump water plane",
    # structures
    "M_Concrete_Pad": "pads, sleepers, anchor blocks, headwalls, channel liners",
    # metals
    "M_Rusted_Steel": "steel pipe, flanges, bends, exhaust",
    "M_Painted_Steel": "pump canopy, priming tank, pump bearing frame",
    "M_Painted_Steel_Dark": "pump base / fuel cell, tow skid, trestles",
    "M_Galvanized_Steel": "bolts, backing rings, gratings, brackets, culverts",
    "M_Stainless_Steel": "strainer, control cabinet, hose clamps",
    "M_Cast_Iron": "pump volute, valve bodies",
    "M_Bare_Steel": "shafts, wear plates, chains, polished parts",
    "M_Engine_Paint": "diesel engine castings",
    "M_Radiator_Core": "radiator fins and screens",
    "M_Brass_Fitting": "small fittings, gauge stems",
    "M_Safety_Paint": "handrails, handwheels, fire extinguisher, E-stop",
    # polymers and small parts
    "M_HDPE_Pipe": "HDPE pipe, stub ends, floats",
    "M_Rubber_Hose": "suction hose, coolant, fuel and vacuum hoses, gaskets, belts",
    "M_Black_Plastic": "caps, filter bowls, cable conduit, knobs",
    "M_Glass": "gauge glass, lamp lens, display",
    "M_Gauge_Face": "gauge dials, name plates",
}

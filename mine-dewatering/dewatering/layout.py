"""Where everything goes. The pipeline is laid out first, out of standard module lengths; berm
widths and the position of the north wall follow from it, so the kit fits without odd pieces.

World axes: +X east, +Y north, +Z up. z = 0 is the pit floor. The pump suction looks south.
"""
import math
from types import SimpleNamespace

import numpy as np

from . import config as C
from .intake import HOSE_R, HOSE_T, SUCTION_DEG
from .pump import SK_H

COT = 1.0 / math.tan(math.radians(C.FACE_DEG))
SIN = math.sin(math.radians(C.FACE_DEG))
COS = math.cos(math.radians(C.FACE_DEG))


def plan():
    L = SimpleNamespace()
    E90, E65 = C.ELBOW_CF[90], C.ELBOW_CF[65]
    # ---- pump station
    L.pump_x = (-4.5, 1.5)
    L.suction_y = -1.0                                     # suction flanges of both units
    L.pump_y = L.suction_y + 6.106                         # world y of the unit's x = 0
    L.pump_z = C.PAD_T + SK_H
    L.pad = [(x + 0.4, 3.5) for x in L.pump_x]
    L.disch_y = L.pump_y + 0.300
    L.head_y = L.disch_y + 0.55 + 3.0 + 1.05               # flow meter, 3 m pipe, branch with gate valve
    L.head_x = L.pump_x[0] + C.PUMP["disch_y"] - 0.5
    # ---- pipeline; each leg is a list of module keys
    L.leg_floor_w = ["S6", "S1"]
    L.leg_floor_n = ["S6", "S6"]
    L.riser1 = ["S6", "S3", "S0.45"]
    L.leg_berm2_n = ["AV", "S2"]
    L.leg_berm2_e = ["HA12", "H6"]
    L.leg_berm2_n2 = ["S3", "S2"]
    L.riser2 = ["S6", "S3", "S1"]
    L.leg_berm1 = ["AV", "H6", "S2"]
    L.riser3 = ["S6", "S3", "S1"]
    L.leg_top_n = ["AV", "HB12"]
    L.leg_top_e = ["H3"]
    ln = lambda leg: sum({"AV": 0.5}.get(k) or float(k.lstrip("SHAB")) for k in leg)      # noqa: E731
    L.length = ln
    L.x_r1 = L.head_x - ln(L.leg_floor_w) - E90
    y = L.head_y + E90 + ln(L.leg_floor_n) + E65           # first toe bend
    off = C.FACE_OFF / SIN
    L.toe3 = y + off - C.LINE_H_FLOOR * COT
    r = ln(L.riser1) + 2 * E65
    L.z_b2 = C.LINE_H_FLOOR + r * SIN                      # pipe height on berm 2
    y += r * COS
    L.crest3 = L.toe3 + C.BENCH_H * COT
    y += E65 + ln(L.leg_berm2_n) + E90
    L.y_ew = y
    L.x_r2 = L.x_r1 + 2 * E90 + ln(L.leg_berm2_e)
    y += E90 + ln(L.leg_berm2_n2) + E65
    L.toe2 = y + off - (L.z_b2 - C.Z_BERM2) * COT
    r = ln(L.riser2) + 2 * E65
    L.z_b1 = L.z_b2 + r * SIN
    y += r * COS
    L.crest2 = L.toe2 + C.BENCH_H * COT
    y += E65 + ln(L.leg_berm1) + E65
    L.toe1 = y + off - (L.z_b1 - C.Z_BERM1) * COT
    r = ln(L.riser3) + 2 * E65
    L.z_top = L.z_b1 + r * SIN
    y += r * COS
    L.crest1 = L.toe1 + C.BENCH_H * COT
    y += E65 + ln(L.leg_top_n) + C.ELBOW_HDPE_CF
    L.y_out = y                                            # outfall line
    L.x_out = L.x_r2 + C.ELBOW_HDPE_CF + ln(L.leg_top_e)   # outfall inlet flange
    L.b2, L.b1 = L.toe2 - L.crest3, L.toe1 - L.crest2      # berm widths on the north wall
    # ---- drainage
    L.x_chan = 9.5                                         # lined channel from the floor drain to the sump
    L.y_chan = C.SUMP_Y + C.SUMP_B + 0.05                  # its outlet end at the sump rim
    L.y_chan_top = L.y_chan + 1.5 + 5 * 4.0 + 2.0          # outlet piece, five 4 m liners, one 2 m liner
    L.x_ch_b = 12.6                                        # chute, berm 2 to floor
    L.x_ch_a = 17.55                                       # chute, berm 1 to berm 2
    L.out_bed = 1.70                                       # receiving channel: half bed width
    L.x_rec = L.x_out + 3.10 + L.out_bed                   # its centre line
    # ---- suction line
    a = math.radians(SUCTION_DEG)
    L.suc_h = HOSE_T + HOSE_R * math.sin(a) + HOSE_T * math.cos(a)
    L.suc_v = HOSE_R * (1 - math.cos(a)) + HOSE_T * math.sin(a)
    return L


if __name__ == "__main__":
    for k, v in vars(plan()).items():
        if not callable(v):
            print(f"{k:12s} {np.round(v, 3) if not isinstance(v, list) else v}")

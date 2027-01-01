"""The kit (every asset once) and the assembled mine (instances of the kit)."""
import math

import numpy as np

from . import config as C
from . import drainage as D
from . import intake as I
from . import pipes as P
from . import pump as U
from . import supports as S
from . import terrain as T
from . import valves as V
from .asset import Asset
from .core import rot_x, rot_z, frame_x, unit  # noqa: F401


# ------------------------------------------------------------------------------ kit
def kit():
    """All assets, keyed by a short code. Pivot of each: bottom centre of its bounding box."""
    K = {
        "S0.45": P.straight_steel(0.45), "S1": P.straight_steel(1.0), "S2": P.straight_steel(2.0), "S3": P.straight_steel(3.0), "S6": P.straight_steel(6.0),
        "H3": P.straight_hdpe(3.0), "H6": P.straight_hdpe(6.0), "H12": P.straight_hdpe(12.0), "HA12": P.flex_hdpe_a(), "HB12": P.flex_hdpe_b(),
        "E90": P.elbow_steel(90), "E65": P.elbow_steel(65), "E45": P.elbow_steel(45), "E22": P.elbow_steel(22.5), "EH90": P.elbow_hdpe_90(),
        "TEE": P.tee_steel(), "RED": P.reducer(), "BLD": P.blind(),
        "AV": V.air_valve_spool(), "FM": V.flow_meter(), "GV": V.gate_valve(), "CV": V.check_valve(), "BF": V.butterfly_valve(), "PG": V.pressure_gauge(),
        "MAN": V.manifold(), "SUP5": S.concrete_support(), "SUP10": S.steel_support(), "ANC": S.face_anchor(), "BLK": S.anchor_block(), "PAD": S.pad(),
        "PUMP": U.pump_asset(), "WALK": U.walkway_asset(), "HOSE": I.suction_hose(), "STR": I.strainer(), "FLOAT": I.float_raft(), "STAFF": I.staff_gauge(),
        "CH4": D.channel(4.0), "CH2": D.channel(2.0), "CHO": D.channel_outlet(), "CHUTE": D.chute(), "CUL": D.culvert(), "OUT": D.outfall(), "WATER": D.water(),
    }
    for k, a in zip(("R_A", "R_B", "R_C", "R_K", "RIP3", "RIP2", "SCR", "SCK"), D.rocks()):
        K[k] = a
    return {k: a.ground() for k, a in K.items()}


class Mine:
    def __init__(self, assets=None):
        self.K = assets or kit()
        self.pit = T.build()
        self.L = self.pit.L
        self.inst = []                                                        # dicts: asset key, group, R, t
        self.terrain_assets()
        self.ground = self._ground()
        self.station()
        self.pipeline()
        self.drainage()
        self.debris()

    # -------------------------------------------------------------------- placing
    def put(self, key, R, t, group):
        """Place an asset by its design space: world = R * design + t."""
        a = self.K[key]
        R = np.asarray(R, float)
        self.inst.append(dict(key=key, group=group, R=R, t=np.asarray(t, float) - R @ a.offset))
        return self.inst[-1]

    def _ground(self):
        from mathutils import Vector
        from mathutils.bvhtree import BVHTree
        p = self.pit.part
        polys = [tuple(int(i) for i in f if i >= 0) for f in p.F]
        tree = BVHTree.FromPolygons([Vector(v) for v in p.V], polys)

        def hit(x, y, z=60.0):
            loc, nrm, _, _ = tree.ray_cast(Vector((x, y, z)), Vector((0, 0, -1)))
            return (np.array(loc), np.array(nrm)) if loc is not None else (None, None)
        return hit

    def terrain_assets(self):
        for nm, part, nrm in self.pit.sectors():
            a = Asset(nm, part, "Terrain", note="complex collision")
            a.normals = nrm
            key = "T_" + nm.rsplit("_", 1)[1]
            self.K[key] = a.ground()
            self.put(key, np.eye(3), (0, 0, 0), "Terrain")
        self.put("WATER", np.eye(3), (C.SUMP_X, C.SUMP_Y, C.Z_WATER), "Terrain")

    # -------------------------------------------------------------------- pump station
    def station(self):
        L = self.L
        south = rot_z(-90)                                                    # unit +x (suction) looks south
        sl = math.radians(I.SUCTION_DEG)
        d1 = np.array([0, -math.cos(sl), -math.sin(sl)])
        for n, (px, (ax, ay)) in enumerate(zip(L.pump_x, L.pad)):
            g = f"PumpStation/Pump_{'AB'[n]}"
            self.put("PAD", rot_z(0), (ax, ay, C.PAD_T), g)
            o = (px, L.pump_y, L.pump_z)
            self.put("PUMP", south, o, g)
            self.put("WALK", south, o, g)
            z = L.pump_z + C.PUMP["shaft_z"]
            p = np.array([px, L.suction_y, z])
            self.put("HOSE", south, p, g)
            e = p + np.array([0, -L.suc_h, -L.suc_v])
            up = (0, 0, 1)
            self.put("S3", frame_x(d1, up), e, g)
            self.put("S1", frame_x(d1, up), e + 3.0 * d1, g)
            self.put("STR", frame_x(d1, up), e + 4.0 * d1, g)
            k = (e[2] - C.Z_WATER) / -d1[2]
            self.put("FLOAT", south, e + k * d1, g)
            # discharge: flow meter and HDPE pipe to the manifold branch
            q = np.array([px + C.PUMP["disch_y"], L.disch_y, C.LINE_H_FLOOR])
            north = rot_z(90)
            self.put("FM", north, q, g)
            self.put("H3", north, q + (0, 0.55, 0), g)
            self.put("SUP10", north, q + (0, 0.55 + 1.9, 0), g)
        self.put("MAN", np.eye(3), (L.head_x, L.head_y, C.LINE_H_FLOOR), "PumpStation")
        self.put("STAFF", rot_z(90), (-1.5, -7.25, C.Z_SUMP), "PumpStation")

    # -------------------------------------------------------------------- discharge line
    def pipeline(self):
        L = self.L
        g = "DischargePipeline"
        self.p = np.array([L.head_x, L.head_y, C.LINE_H_FLOOR])
        self.d = np.array([-1.0, 0, 0])
        N_, E_ = np.array([0, 1.0, 0]), np.array([1.0, 0, 0])
        a = math.radians(C.FACE_DEG)
        U_ = np.array([0, math.cos(a), math.sin(a)])
        out = np.array([0, -math.sin(a), math.cos(a)])                        # normal of the bench face

        def leg(keys, sup=(), up=(0, 0, 1)):
            """Lay straight modules; `sup` = (support key, distance from the start of the leg)."""
            R = frame_x(self.d, up)
            spans, s0 = [], 0.0
            start = self.p.copy()
            for k in keys:
                self.put(k, R, self.p, g)
                ln = self.K[k].ports[1][0][0] - self.K[k].ports[0][0][0]
                spans.append((s0, s0 + ln, k))
                s0 += ln
                self.p = self.p + self.d * ln
            for k, s in sup:
                for x0, x1, m in spans:
                    if x0 <= s <= x1:
                        c0, c1, c2 = (self.K[m].centre(s - x0 + e) for e in (-0.1, 0.0, 0.1))
                        t = R @ unit(c2 - c0)
                        self.put(k, frame_x(t, up), start + R @ (np.array([x0, 0, 0]) + c1), g)
                        break

        def turn(key, d2, cf):
            """Bend from the current direction into d2."""
            x = self.d
            y = unit(d2 - x * (d2 @ x))
            self.put(key, np.array([x, y, np.cross(x, y)]).T, self.p, g)
            self.p = self.p + cf * x + cf * d2
            self.d = np.array(d2, float)
        E90, E65 = C.ELBOW_CF[90], C.ELBOW_CF[65]
        tr = lambda *s: [("SUP10", q) for q in s]                             # noqa: E731
        sl = lambda *s: [("SUP5", q) for q in s]                              # noqa: E731
        an = lambda *s: [("ANC", q) for q in s]                               # noqa: E731
        leg(L.leg_floor_w, tr(1.1, 3.4, 6.5))
        turn("E90", N_, E90)
        leg(L.leg_floor_n, tr(0.9, 3.0, 5.1, 6.9, 9.5))                       # clear of the toe drain
        turn("E65", U_, E65)
        leg(L.riser1, an(0.9, 3.0, 5.1, 6.9, 8.3), out)
        turn("E65", N_, E65)
        leg(L.leg_berm2_n, [("BLK", 1.45)])
        turn("E90", E_, E90)
        leg(L.leg_berm2_e, sl(1.0, 3.4, 6.0, 8.6, 11.0, 13.0, 15.0, 17.0))
        turn("E90", N_, E90)
        leg(L.leg_berm2_n2, [("BLK", 2.15)] + sl(0.75))
        turn("E65", U_, E65)
        leg(L.riser2, an(0.9, 3.0, 5.1, 6.9, 8.2, 9.5), out)
        turn("E65", N_, E65)
        leg(L.leg_berm1, [("BLK", 1.45)] + sl(3.6, 5.7))
        turn("E65", U_, E65)
        leg(L.riser3, an(0.9, 3.0, 5.1, 6.9, 8.2, 9.5), out)
        turn("E65", N_, E65)
        leg(L.leg_top_n, [("BLK", 1.45)] + sl(3.0, 6.4, 9.0, 11.6))
        turn("EH90", E_, C.ELBOW_HDPE_CF)
        leg(L.leg_top_e, sl(1.5))
        self.end = self.p.copy()
        self.put("OUT", np.eye(3), self.p, "Drainage/Outfall")

    # -------------------------------------------------------------------- drainage
    def drainage(self):
        L, g = self.L, "Drainage"
        up_wall = rot_z(90)                                                   # design +x points into the north wall
        self.put("CHUTE", up_wall, (L.x_ch_a, L.toe2, C.Z_BERM2), g + "/Chutes")
        self.put("CHUTE", up_wall, (L.x_ch_b, L.toe3, C.Z_FLOOR), g + "/Chutes")
        down = rot_z(-90)                                                     # channel flow towards the sump
        y = L.y_chan
        zc = lambda yy: -0.005 - C.CHANNEL_FALL * (L.y_chan_top - yy)         # noqa: E731
        self.put("CHO", down, (L.x_chan, y + 0.75, zc(y + 0.75)), g + "/FloorChannel")
        for i in range(5):
            c = y + 1.5 + 2.0 + 4.0 * i
            self.put("CH4", down, (L.x_chan, c, zc(c)), g + "/FloorChannel")
        self.put("CH2", down, (L.x_chan, y + 1.5 + 20.0 + 1.0, zc(y + 22.5)), g + "/FloorChannel")
        for c, t, z in self.pit.crossings():
            self.put("CUL", frame_x(t), (c[0], c[1], z), g + "/Culverts")
        # armour stone where water drops or turns
        r = g + "/Riprap"
        sd = math.radians(C.SUMP_DEG)
        dn = np.array([0, -math.cos(sd), -math.sin(sd)])
        nr = np.array([0, -math.sin(sd), math.cos(sd)])
        R = np.array([dn, np.cross(nr, dn), nr]).T
        rim = np.array([L.x_chan, C.SUMP_Y + C.SUMP_B + 0.15, -0.55])
        self.lay("RIP3", R, rim + dn * 1.2 - nr * 0.10, r)
        self.lay("RIP2", R @ rot_z(90), rim + dn * 3.0 - nr * 0.08, r)
        for x, yt, z in ((L.x_ch_a, L.toe2, C.Z_BERM2), (L.x_ch_b, L.toe3, C.Z_FLOOR)):
            self.lay("RIP2", rot_z(0), (x, yt - 1.72, None), r, 0.10)
        self.lay("RIP2", rot_z(90), (L.x_chan, L.toe3 - 2.5, None), r, 0.10)
        xr, yo = L.x_rec, L.y_out
        for dx, dy, a in ((0.2, 2.9, 0), (-0.1, -2.9, 20), (0.1, 5.2, 90), (0.0, -5.0, 75)):
            self.lay("RIP3", rot_z(a), (xr + dx, yo + dy, None), r, 0.10)
        b = math.atan(1 / C.OUT_SLOPE)
        for dy in (-1.7, 1.1):                                                # far bank, facing the jet
            R = np.array([[0, 1.0, 0], [-math.cos(b), 0, -math.sin(b)], [-math.sin(b), 0, math.cos(b)]]).T
            self.lay("RIP3", R, (xr + L.out_bed + 1.05, yo + dy, None), r, 0.12)

    def lay(self, key, R, t, group, sink=0.0):
        """Put a loose-rock asset on the ground (its base plane, not its design origin)."""
        x, y, z = t
        if z is None:
            z = self.ground(x, y)[0][2]
        self.inst.append(dict(key=key, group=group, R=np.asarray(R, float), t=np.array([x, y, z - sink])))

    # -------------------------------------------------------------------- loose rock
    def debris(self):
        """Scree at the toes and single blocks on the berms, kept clear of pipe, chutes and ramps."""
        rng = np.random.default_rng(11)
        pit, L, g = self.pit, self.L, "RockDebris"
        levels = ((pit.t1, 1, pit.drain[1], L.x_r2, None), (pit.t2, 2, pit.drain[2], L.x_r2, L.x_ch_a), (np.zeros(pit.n), 3, pit.drain[3], L.x_r1, L.x_ch_b))
        for off, lv, D_, xr, xc in levels:
            Pn = pit.ring(off - 0.30, T.Z[lv])
            s, tot = pit.arc(off)
            step, q = 7.5, rng.uniform(0, 5)
            while q < tot - 4:
                k = int(np.searchsorted(s, q)) % pit.n
                c = Pn[k]
                busy = pit.north[k] and (abs(c[0] - xr) < 3.6 or (xc is not None and abs(c[0] - xc) < 3.4) or (lv == 3 and abs(c[0] - L.x_chan) < 1.5))
                busy |= abs(D_.h[k] - D_.depth[k]) > 0.02 or pit.land[lv - 1][k] > 0.01
                if not busy:
                    tan = unit(Pn[(k + 3) % pit.n] - Pn[k - 3])
                    R = frame_x(tan * (1, 1, 0)) @ (rot_z(180) if rng.random() < 0.5 else np.eye(3))
                    self.lay("SCK" if lv == 3 else "SCR", R, (c[0], c[1], None), g, 0.05)
                q += step + rng.uniform(0, 6.5)
        for _ in range(46):                                                   # blocks that rolled onto berm or ramp shoulder
            lv = rng.integers(1, 4)
            off = (pit.t1, pit.t2, np.zeros(pit.n))[lv - 1]
            k = int(rng.integers(0, pit.n))
            if pit.north[k] and (abs(pit.x[k] - (L.x_r1 if lv == 3 else L.x_r2)) < 4 or abs(pit.x[k] - 15) < 6) or pit.land[lv - 1][k] > 0.01:
                continue
            t = rng.uniform(3.2, 6.2) if lv < 3 else rng.uniform(3.2, 4.4)
            if lv == 2 and pit.north[k]:
                continue
            c = pit.ring(off - t, 0)[k]
            self.lay(("R_A", "R_B", "R_C", "R_K")[int(rng.choice(4, p=(0.2, 0.4, 0.15, 0.25)))] if lv < 3 else "R_K", rot_z(rng.uniform(0, 360)) @ rot_x(rng.uniform(-8, 8)), (c[0], c[1], None), g, 0.10)

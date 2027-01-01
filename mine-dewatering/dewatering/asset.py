"""Asset = one static mesh: render geometry, convex collision pieces and sockets.

Parts are modelled in their own design space (for a pipe: inlet at the origin, flow along +X).
`ground()` moves everything so that the pivot is the bottom centre of the bounding box. The shift
is kept in `offset`, which lets the scene place an asset by its design space or by its ports.
"""
import math

import numpy as np

from .core import TAU, arclen, frames, hull, unit


class Asset:
    def __init__(self, name, part, group, ports=(), hulls=(), sockets=(), note=""):
        self.name, self.part, self.group = name, part, group
        self.ports = [(np.asarray(p, float), unit(d)) for p, d in ports]
        self.hulls = list(hulls)
        self.sockets = [(np.asarray(p, float), unit(d)) for p, d in sockets] or list(self.ports)
        self.note = note
        self.offset = np.zeros(3)
        self.centre = lambda x: np.array([x, 0.0, 0.0])       # pipe centre line in design space
        self.normals = None                                   # optional precomputed corner normals

    def ground(self):
        lo, hi = self.part.bounds()
        s = np.array([-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2]])
        self.part = self.part.move(*s)
        self.hulls = [h.move(*s) for h in self.hulls]
        self.ports = [(p + s, d) for p, d in self.ports]
        self.sockets = [(p + s, d) for p, d in self.sockets]
        self.offset = self.offset + s
        return self

    def size(self):
        lo, hi = self.part.bounds()
        return hi - lo


# ---------------------------------------------------------------------------- collision helpers
def disc_hull(r, x0, x1, n=10):
    """Convex cylinder along X; radius chosen so the flats sit on the true surface."""
    R = r / math.cos(math.pi / n) * 0.985
    a = TAU * (np.arange(n) + 0.5) / n
    P = [(x, R * math.cos(t), R * math.sin(t)) for x in (x0, x1) for t in a]
    return hull(P)


def box_hull(L, W, H, at=(0, 0, 0), R=None):
    """Convex box standing on `at`."""
    P = np.array([(sx * L / 2, sy * W / 2, z) for sx in (-1, 1) for sy in (-1, 1) for z in (0, H)], float)
    if R is not None:
        P = P @ np.asarray(R).T
    return hull(P + np.asarray(at, float))


def tube_hulls(path, r, k, gap=0.0, n=8):
    """Split a pipe path into k convex pieces with a small gap between neighbours."""
    P = np.asarray(path, float)
    s = arclen(P)
    cuts = np.linspace(0, s[-1], k + 1) if k < len(P) - 1 else s
    out = []
    R = r / math.cos(math.pi / n) * 0.985
    for a, b in zip(cuts[:-1], cuts[1:]):
        t = [a + gap] + [x for x in s if a + gap < x < b - gap] + [b - gap]
        Q = np.stack([np.interp(t, s, P[:, i]) for i in range(3)], 1)
        _, N, B = frames(Q)
        th = TAU * (np.arange(n) + 0.5) / n
        pts = [q + R * (math.cos(x) * u + math.sin(x) * v) for q, u, v in zip(Q, N, B) for x in th]
        out.append(hull(pts))
    return out


def rock_hull(V, n=22):
    """Low-poly hull of a boulder: the extreme vertices along evenly spread directions."""
    k = np.arange(n) + 0.5
    a, z = math.pi * (1 + 5 ** 0.5) * k, 1 - 2 * k / n
    d = np.stack([np.cos(a) * np.sqrt(1 - z * z), np.sin(a) * np.sqrt(1 - z * z), z], 1)
    return hull(V[np.unique((V @ d.T).argmax(0))])

"""Label, layar, dan alat ukur: digambar piksel demi piksel dengan NumPy ke satu lembar 2048 x 1024."""
import numpy as np

from .profiles import GLYPHS

W, H = 2048, 1024
_F = dict(A="7E1111117E", B="7F49494936", C="3E41414122", D="7F4141221C", E="7F49494941", F="7F09090901", G="3E4149497A", H="7F0808087F", I="00417F4100", J="2040413F01",
          K="7F08142241", L="7F40404040", M="7F020C027F", N="7F0408107F", O="3E4141413E", P="7F09090906", Q="3E4151215E", R="7F09192946", S="4649494931", T="01017F0101",
          U="3F4040403F", V="1F2040201F", W="3F4038403F", X="6314081463", Y="0708700807", Z="6151494543")
_F.update({"0": "3E5149453E", "1": "00427F4000", "2": "4261514946", "3": "2141454B31", "4": "1814127F10", "5": "2745454539", "6": "3C4A494930", "7": "0171090503", "8": "3649494936",
           "9": "064949291E", ":": "0036360000", ".": "0060600000", "-": "0808080808", "/": "2010080402", "%": "2313086462", "!": "00005F0000", "+": "08083E0808", " ": "0000000000"})

# nama -> (lebar, tinggi) piksel; tata letak rak dihitung dari sini saja
SIZE = dict(utama=(560, 372), kamera=(420, 252), radio=(420, 126), ac=(420, 126), gauge=(150, 150), warn=(180, 236), fire=(420, 170), ext=(200, 300), exit=(320, 150), aid=(160, 160),
            switch=(420, 120), stripe=(420, 120), plate=(300, 170), nostep=(170, 170), hot=(180, 236), hyd=(180, 236), tag=(200, 90), cab=(300, 120), keep=(420, 170), vent=(300, 90),
            book=(150, 200), num=(200, 120), oil=(150, 90), phone=(110, 170))


def _layout():
    x = y = h = 0
    R = {}
    for k, (w, t) in sorted(SIZE.items(), key=lambda q: -q[1][1]):
        if x + w + 8 > W:
            x, y, h = 0, y + h, 0
        R[k] = (x + 4, y + 4, w, t)
        x, h = x + w + 8, max(h, t + 8)
    assert y + h <= H, y + h
    return R


RECT = _layout()


def uv(name):
    x, y, w, h = RECT[name]
    return np.array([(x + .5) / W, (y + .5) / H, (x + w - .5) / W, (y + h - .5) / H])


# ------------------------------------------------------------------ alat gambar
class Pad:
    def __init__(self, w, h, bg):
        self.a = np.empty((h, w, 3), np.float32)
        self.a[:] = bg
        self.y, self.x = np.mgrid[0:h, 0:w].astype(np.float32) + .5

    def put(self, m, c):
        m = np.clip(m, 0, 1)[..., None]
        self.a = self.a * (1 - m) + np.asarray(c, np.float32) * m
        return self

    def rect(self, x0, y0, x1, y1, c, r=0, line=0):
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        qx, qy = np.abs(self.x - cx) - (x1 - x0) / 2 + r, np.abs(self.y - cy) - (y1 - y0) / 2 + r
        d = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r
        return self.put(.5 - d if not line else line / 2 + .5 - np.abs(d + line / 2), c)

    def disc(self, x, y, r, c, line=0):
        d = np.hypot(self.x - x, self.y - y) - r
        return self.put(.5 - d if not line else line / 2 + .5 - np.abs(d), c)

    def arc(self, x, y, r, a0, a1, c, w):
        """busur derajat searah jarum jam dari atas"""
        t = np.degrees(np.arctan2(self.x - x, y - self.y))
        d = np.abs(np.hypot(self.x - x, self.y - y) - r)
        return self.put((w / 2 + .5 - d) * ((t >= a0) & (t <= a1)), c)

    def line(self, x0, y0, x1, y1, c, w=2):
        d = np.array([x1 - x0, y1 - y0], float)
        L = max(np.hypot(*d), 1e-6)
        t = np.clip(((self.x - x0) * d[0] + (self.y - y0) * d[1]) / L ** 2, 0, 1)
        return self.put(w / 2 + .5 - np.hypot(self.x - x0 - d[0] * t, self.y - y0 - d[1] * t), c)

    def poly(self, P, c, holes=()):
        n = np.zeros(self.x.shape, int)
        for Q in (P, *holes):
            Q = np.asarray(Q, float)
            for (x0, y0), (x1, y1) in zip(Q, np.roll(Q, -1, 0)):
                if y0 != y1:
                    n += ((y0 > self.y) != (y1 > self.y)) & (self.x < (x1 - x0) * (self.y - y0) / (y1 - y0) + x0)
        return self.put(n % 2, c)

    def text(self, s, x, y, h, c, anchor="l", bold=1.0):
        """huruf 5x7 dihaluskan; h = tinggi huruf besar dalam piksel"""
        cols = []
        for ch in s.upper():
            cols += [int(_F.get(ch, _F[" "])[i:i + 2], 16) for i in range(0, 10, 2)] + [0]
        g = np.array([[(v >> k) & 1 for v in cols[:-1]] for k in range(7)], np.float32)
        g = np.pad(g, 1)
        k = h / 7
        w = (g.shape[1] - 2) * k
        x = x - (w / 2 if anchor == "c" else w if anchor == "r" else 0)
        u, v = (self.x - x) / k + .5, (self.y - y) / k + .5
        ok = (u > 0) & (v > 0) & (u < g.shape[1] - 1) & (v < 8)
        i, j = np.clip(u.astype(int), 0, g.shape[1] - 2), np.clip(v.astype(int), 0, 7)
        fu, fv = u - i, v - j
        q = (g[j, i] * (1 - fu) + g[j, i + 1] * fu) * (1 - fv) + (g[j + 1, i] * (1 - fu) + g[j + 1, i + 1] * fu) * fv
        return self.put(np.clip((q - .5 + .12 * bold) * k * 1.6 + .5, 0, 1) * ok, c)

    def logo(self, x, y, h, c):
        """LIEBHERR; x, y = tengah"""
        A = np.concatenate([p for p, _ in GLYPHS])
        A = np.asarray(A)
        x0, x1, z0, z1 = A[:, 0].min(), A[:, 0].max(), A[:, 1].min(), A[:, 1].max()
        s = h / (z1 - z0)
        f = lambda P: np.c_[x - (np.asarray(P)[:, 0] - (x0 + x1) / 2) * s, y - (np.asarray(P)[:, 1] - (z0 + z1) / 2) * s]
        for p, hs in GLYPHS:
            self.poly(f(p), c, [f(q) for q in hs])
        return self

    def tri(self, x, y, s, c, k):
        """segitiga peringatan dengan tanda seru"""
        self.poly([(x, y - s * .58), (x + s * .62, y + s * .5), (x - s * .62, y + s * .5)], k)
        self.poly([(x, y - s * .40), (x + s * .47, y + s * .41), (x - s * .47, y + s * .41)], c)
        self.rect(x - s * .045, y - s * .16, x + s * .045, y + s * .17, k, 2)
        return self.disc(x, y + s * .28, s * .055, k)


BLACK, WHITE, YEL, RED, GRN, NAVY = (18, 18, 19), (236, 235, 228), (238, 190, 26), (178, 24, 26), (0, 120, 62), (28, 36, 92)


def draw():
    A = np.full((H, W, 3), 90, np.float32)
    P = {k: Pad(w, h, WHITE) for k, (w, h) in SIZE.items()}
    # ---- layar utama 10,5 inci: enam alat ukur busur berwarna seperti foto kabin
    p = P["utama"]
    p.a[:] = (12, 14, 18)
    p.rect(0, 0, 560, 44, (26, 30, 38)).text("15:36", 280, 11, 22, WHITE, "c").text("P", 22, 11, 20, WHITE).text("R 9800", 540, 13, 17, (150, 160, 170), "r")
    for i, (x, y, v, lab) in enumerate(((95, 138, .55, "BAR"), (280, 122, .78, "RPM"), (465, 138, .42, "C"), (150, 262, .66, "FUEL"), (280, 270, .35, "OIL"), (410, 262, .5, "DEF"))):
        r = 62 if i < 3 else 46
        for a0, a1, c in ((-130, 40, (64, 170, 226)), (40, 95, (92, 196, 92)), (95, 130, (216, 56, 44))):
            p.arc(x, y, r, a0, a1, c, 8)
        for t in np.linspace(-130, 130, 9):
            a = np.radians(t)
            p.line(x + np.sin(a) * (r - 16), y - np.cos(a) * (r - 16), x + np.sin(a) * (r - 9), y - np.cos(a) * (r - 9), (210, 214, 218), 2)
        a = np.radians(-130 + 260 * v)
        p.line(x, y, x + np.sin(a) * (r - 14), y - np.cos(a) * (r - 14), WHITE, 3).disc(x, y, 6, WHITE).text(lab, x, y + r * .48, 12, (170, 178, 186), "c")
    for i in range(7):
        x = 50 + 77 * i
        p.rect(x - 24, 328, x + 24, 364, (38, 44, 54), 5).disc(x, 346, 9, YEL if i in (1, 4) else (200, 206, 212), 3)
    # ---- kamera belakang
    p = P["kamera"]
    v = p.y / 252
    n = np.random.default_rng(5).random((64, 105))
    n = np.kron(n, np.ones((4, 4)))[:252, :420]
    sky = v < .34
    p.a[:] = np.where(sky[..., None], np.array([150, 176, 198]) * (1 - .3 * v[..., None]), np.array([128, 110, 90]) * (.55 + .6 * v + .18 * (n - .5))[..., None])
    p.poly([(0, 86), (90, 60), (180, 78), (300, 52), (420, 80), (420, 96), (0, 96)], (116, 100, 82))
    p.poly([(262, 122), (330, 112), (352, 140), (350, 160), (262, 164)], (196, 160, 40)).disc(282, 164, 13, (30, 30, 30)).disc(334, 160, 13, (30, 30, 30))
    for x0, x1 in ((120, 30), (300, 390)):
        p.line(x0, 130, x1, 250, (60, 210, 90), 4)
    p.line(75, 190, 345, 190, (230, 190, 40), 3).text("CAM 1  REAR", 12, 10, 15, WHITE).text("15:36", 408, 10, 15, WHITE, "r")
    # ---- radio dan panel AC
    p = P["radio"]
    p.a[:] = (26, 27, 29)
    p.rect(3, 3, 417, 123, (58, 60, 63), 8, 3).rect(118, 22, 330, 78, (58, 42, 10), 4).text("CH 04  PIT OPS", 128, 32, 17, (255, 178, 40)).text("VOL 12", 128, 56, 13, (210, 140, 30))
    p.disc(60, 62, 36, (44, 45, 48)).disc(60, 62, 30, (20, 20, 21)).line(60, 62, 76, 40, WHITE, 4)
    for i in range(6):
        p.rect(118 + 36 * i, 90, 146 + 36 * i, 108, (74, 77, 80), 3)
    p.disc(376, 44, 14, (74, 77, 80)).disc(376, 84, 14, (74, 77, 80))
    p = P["ac"]
    p.a[:] = (30, 32, 34)
    p.rect(3, 3, 417, 123, (66, 69, 72), 8, 3).rect(138, 30, 286, 96, (150, 170, 140), 4).text("22.0", 152, 44, 32, (30, 40, 30)).text("C", 262, 44, 16, (30, 40, 30))
    for x in (38, 90, 332, 384):
        for y in (38, 88):
            p.disc(x, y, 20, (12, 13, 14)).disc(x, y, 18, (196, 198, 198), 3).line(x - 7, y, x + 7, y, WHITE, 3)
    # ---- manometer
    p = P["gauge"]
    p.a[:] = (70, 70, 70)
    p.disc(75, 75, 72, (40, 40, 42)).disc(75, 75, 64, WHITE).arc(75, 75, 48, -130, -50, RED, 13).arc(75, 75, 48, -50, 60, GRN, 13).arc(75, 75, 48, 60, 130, RED, 13)
    for t in np.linspace(-130, 130, 14):
        a = np.radians(t)
        p.line(75 + 56 * np.sin(a), 75 - 56 * np.cos(a), 75 + 63 * np.sin(a), 75 - 63 * np.cos(a), BLACK, 2)
    p.line(75, 75, 82, 26, BLACK, 5).disc(75, 75, 8, BLACK).text("BAR", 75, 104, 12, BLACK, "c")
    # ---- peringatan
    for k, a, b in (("warn", "WARNING", "KEEP CLEAR"), ("hot", "CAUTION", "HOT SURFACE"), ("hyd", "WARNING", "HIGH PRESS.")):
        p = P[k]
        p.a[:] = YEL
        p.rect(3, 3, 177, 233, BLACK, 6, 4).tri(90, 74, 92, YEL, BLACK).rect(8, 142, 172, 174, BLACK).text(a, 90, 150, 16, YEL, "c").text(b, 90, 186, 11, BLACK, "c")
        for i in range(2):
            p.line(26, 210 + 9 * i, 154, 210 + 9 * i, BLACK, 2)
    p = P["fire"]
    p.a[:] = NAVY
    p.rect(5, 5, 415, 165, WHITE, 4, 3).text("FIRE SUPPRESSION", 210, 24, 24, WHITE, "c").text("SYSTEM", 210, 58, 24, WHITE, "c").text("PRESSURISED - DO NOT PAINT", 210, 98, 13, YEL, "c")
    for i in range(3):
        p.line(50, 126 + 11 * i, 370 - 60 * (i == 2), 126 + 11 * i, (170, 176, 200), 2)
    p = P["ext"]
    p.a[:] = (232, 230, 222)
    p.rect(0, 0, 200, 62, RED).text("FIRE", 100, 12, 34, WHITE, "c").text("ABE", 18, 78, 24, BLACK).text("9 KG", 182, 82, 16, BLACK, "r")
    for i, c in enumerate(((60, 120, 60), RED, (40, 80, 150))):
        p.rect(18 + 58 * i, 116, 66 + 58 * i, 164, c, 5).text("ABE"[i], 42 + 58 * i, 126, 26, WHITE, "c")
    for i in range(9):
        p.line(18, 184 + 12 * i, 182 - 40 * (i % 3 == 2), 184 + 12 * i, (70, 70, 70), 2.4)
    p = P["exit"]
    p.a[:] = GRN
    p.rect(5, 5, 315, 145, WHITE, 5, 4).text("EMERGENCY", 160, 28, 30, WHITE, "c").text("EXIT", 160, 78, 44, WHITE, "c")
    p = P["aid"]
    p.a[:] = GRN
    p.rect(62, 24, 98, 136, WHITE).rect(24, 62, 136, 98, WHITE)
    p = P["switch"]
    p.a[:] = (34, 36, 38)
    for i in range(8):
        x = 30 + 51 * i
        p.rect(x - 19, 14, x + 19, 106, (12, 12, 13), 5).rect(x - 15, 18, x + 15, 60, (52, 55, 58), 4).disc(x, 38, 8, WHITE, 2.5).rect(x - 10, 78, x + 10, 84, (240, 120, 20) if i % 3 == 0 else (50, 160, 70), 2)
    p = P["stripe"]
    p.put(((p.x + p.y) % 84 < 42) * 1.0, (190, 28, 30))
    p = P["plate"]
    p.a[:] = (176, 177, 174)
    p.rect(4, 4, 296, 166, BLACK, 5, 3).logo(150, 30, 26, BLACK).line(14, 54, 286, 54, BLACK, 2)
    for i, (a, b) in enumerate((("MODEL", "R 9800"), ("MASS", "800 000 KG"), ("ENGINE", "2 X 16 CYL"), ("YEAR", "2025"))):
        p.text(a, 18, 66 + 24 * i, 12, BLACK).text(b, 282, 66 + 24 * i, 12, BLACK, "r")
    p = P["nostep"]
    p.disc(85, 85, 74, RED, 15).rect(68, 44, 92, 104, BLACK, 6).rect(68, 92, 122, 112, BLACK, 6).line(33, 33, 137, 137, RED, 14)
    p = P["tag"]
    p.a[:] = YEL
    p.rect(3, 3, 197, 87, BLACK, 5, 3).text("NEXT SERVICE", 100, 14, 13, BLACK, "c").text("250 H", 100, 42, 28, BLACK, "c")
    p = P["cab"]
    p.a[:] = (196, 200, 196)
    p.text("FOPS ISO 10262", 150, 18, 18, BLACK, "c").text("MAX 1 OPERATOR", 150, 52, 14, BLACK, "c").text("+ 1 TRAINER", 150, 78, 14, BLACK, "c")
    p = P["keep"]
    p.rect(0, 0, 420, 62, RED).text("DANGER", 210, 14, 36, WHITE, "c").text("STAY CLEAR OF", 210, 78, 22, BLACK, "c").text("MACHINE 50 M", 210, 116, 26, BLACK, "c").rect(3, 3, 417, 167, RED, 4, 5)
    p = P["vent"]
    p.a[:] = (24, 25, 26)
    for i in range(9):
        p.line(20 + 30 * i, 76, 44 + 30 * i, 14, (78, 82, 84), 6)
    p = P["book"]
    p.a[:] = (30, 60, 120)
    p.logo(75, 40, 15, WHITE).text("OPERATORS", 75, 74, 13, WHITE, "c").text("MANUAL", 75, 98, 13, WHITE, "c").rect(20, 130, 130, 180, WHITE, 3).text("9800", 75, 142, 24, BLACK, "c")
    p = P["num"]
    p.a[:] = YEL
    p.rect(4, 4, 196, 116, BLACK, 6, 4).text("EX 98", 100, 38, 42, BLACK, "c")
    p = P["oil"]
    p.a[:] = (30, 30, 32)
    p.disc(45, 45, 34, (190, 150, 60)).disc(45, 45, 27, (120, 78, 22)).line(20, 45, 70, 45, (210, 190, 140), 3).text("OIL", 90, 36, 18, WHITE)
    p = P["phone"]
    p.a[:] = (20, 22, 26)
    p.rect(8, 14, 102, 146, (40, 70, 110), 5).text("15:36", 55, 30, 18, WHITE, "c")
    for i in range(6):
        p.rect(18 + 30 * (i % 3), 70 + 32 * (i // 3), 38 + 30 * (i % 3), 90 + 32 * (i // 3), ((210, 80, 60), (70, 170, 90), YEL)[i % 3], 4)
    for k, (x, y, w, h) in RECT.items():
        im = np.pad(P[k].a, ((4, 4), (4, 4), (0, 0)), mode="edge")
        A[y - 4:y + h + 4, x - 4:x + w + 4] = im
    return np.clip(np.rint(A), 0, 255).astype(np.uint8)

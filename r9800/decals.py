"""Label, layar, dan alat ukur: digambar dengan NumPy ke satu lembar 4096 x 2048 (satuan gambar x SS)."""
import os
from functools import lru_cache

import numpy as np

from .profiles import GLYPHS

W, H, SS = 2048, 1024, 2
FONTS = ("/usr/share/fonts/truetype/liberation/LiberationSansNarrow-Bold.ttf", "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSansCondensed-Bold.ttf")
_F = dict(A="7E1111117E", B="7F49494936", C="3E41414122", D="7F4141221C", E="7F49494941", F="7F09090901", G="3E4149497A", H="7F0808087F", I="00417F4100", J="2040413F01",
          K="7F08142241", L="7F40404040", M="7F020C027F", N="7F0408107F", O="3E4141413E", P="7F09090906", Q="3E4151215E", R="7F09192946", S="4649494931", T="01017F0101",
          U="3F4040403F", V="1F2040201F", W="3F4038403F", X="6314081463", Y="0708700807", Z="6151494543")
_F.update({"0": "3E5149453E", "1": "00427F4000", "2": "4261514946", "3": "2141454B31", "4": "1814127F10", "5": "2745454539", "6": "3C4A494930", "7": "0171090503", "8": "3649494936",
           "9": "064949291E", ":": "0036360000", ".": "0060600000", "-": "0808080808", "/": "2010080402", "%": "2313086462", "!": "00005F0000", "+": "08083E0808", " ": "0000000000"})

# nama -> (lebar, tinggi) piksel; tata letak rak dihitung dari sini saja
SIZE = dict(form=(300, 400), logo=(200, 40), logo2=(160, 40), legL=(180, 180), legA=(260, 240), legB=(260, 240), estop=(200, 60), buzzer=(260, 90), firebox=(260, 290), fms=(300, 140), **{f"f{i}": (40, 26) for i in range(1, 9)},
            radio=(420, 126), ac=(420, 126), gauge=(150, 150), warn=(180, 236), fire=(420, 170), ext=(200, 300), exit=(320, 150), aid=(160, 160),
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


@lru_cache(None)
def glyphs(s, h):
    """Topeng teks (tinggi huruf besar h piksel) dengan sela atas .35 h; None tanpa Pillow atau fon."""
    try:
        from PIL import Image, ImageDraw, ImageFont
        f = ImageFont.truetype(next(p for p in FONTS if os.path.exists(p)), max(6, round(h / .729)))
    except (ImportError, StopIteration, OSError):
        return None
    w = max(1, int(f.getlength(s)) + 2)
    im = Image.new("L", (w, round(h * 1.7) + 2), 0)
    ImageDraw.Draw(im).text((1, round(h * .35) + h), s, font=f, fill=255, anchor="ls")
    return np.asarray(im, np.float32) / 255


# ------------------------------------------------------------------ alat gambar
class Pad:
    def __init__(self, w, h, bg):
        self.a = np.empty((h * SS, w * SS, 3), np.float32)
        self.a[:] = bg
        self.y, self.x = (np.mgrid[0:h * SS, 0:w * SS].astype(np.float32) + .5) / SS

    def put(self, m, c, raw=False):
        m = np.clip(m if raw else (m - .5) * SS + .5, 0, 1)[..., None]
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
        """h = tinggi huruf besar; memakai fon sistem bila ada, kalau tidak huruf 5x7 yang dihaluskan"""
        g = glyphs(s, round(h * SS))
        if g is not None:
            w = g.shape[1] / SS
            x0 = int(round((x - (w / 2 if anchor == "c" else w if anchor == "r" else 0)) * SS))
            y0 = int(round(y * SS)) - round(round(h * SS) * .35)
            m = np.zeros(self.x.shape, np.float32)
            a, b = max(y0, 0), max(x0, 0)
            q = g[a - y0:m.shape[0] - y0, b - x0:m.shape[1] - x0]
            m[a:a + q.shape[0], b:b + q.shape[1]] = q
            return self.put(m, c, True)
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
    # ---- kabin: formulir, logo, legenda tombol, label
    p = P["form"]
    p.a[:] = (240, 240, 236)
    p.logo(56, 26, 11, BLACK).text("DAILY INSPECTION", 286, 20, 12, BLACK, "r").rect(10, 46, 290, 390, (90, 90, 92), 0, 1.2)
    r = np.random.default_rng(3)
    items = "ENGINE OIL,COOLANT,HYD. OIL,TRACK TENSION,GREASE LEVEL,FIRE SYSTEM,LIGHTS,HORN,CAMERAS,MIRRORS,LADDER,BUCKET TEETH".split(",")
    for i, t in enumerate(items):
        y = 54 + 28 * i
        p.line(10, y + 21, 290, y + 21, (150, 150, 152), 1).text(t, 18, y + 4, 9, (40, 40, 42)).rect(206, y + 2, 220, y + 16, (70, 70, 72), 0, 1.2).rect(236, y + 2, 250, y + 16, (70, 70, 72), 0, 1.2)
        if r.random() < .9:
            p.line(207, y + 9, 212, y + 15, (30, 50, 150), 2).line(212, y + 15, 222, y - 1, (30, 50, 150), 2)
    p = P["logo"]
    p.a[:] = (150, 154, 157)
    p.logo(100, 20, 22, (92, 96, 99))
    p = P["logo2"]
    p.a[:] = (226, 226, 222)
    p.logo(80, 20, 17, BLACK)
    for i in range(8):
        P[f"f{i + 1}"].a[:] = (62, 65, 68)
        P[f"f{i + 1}"].text(f"F{i + 1}", 20, 8, 11, (205, 208, 210), "c")
    p = P["legL"]
    p.a[:] = (46, 49, 52)
    for t, x, y in (("AUTO IDLE", 90, 14), ("HORN", 38, 150), ("LIGHT", 142, 150)):
        p.text(t, x, y, 11, (214, 216, 218), "c")
    for k, L in (("legA", "WIPER,WASHER,WORK LT,CAB LT,HYD VALVE,FIRE ALARM,LADDER,FAN,SWING BR,TRAVEL,ECO,BOOST,ENG 1,ENG 2,GREASE,RESET"), ("legB", "START 1,STOP 1,HEATER,MODE,START 2,STOP 2,BEACON,HORN,PRE-LUBE,TEST,DOOR,AC,CAMERA,RADIO,AUX 1,AUX 2")):
        p = P[k]
        p.a[:] = (166, 169, 171)
        for i, t in enumerate(L.split(",")):
            p.text(t, 21.5 + 72.3 * (i % 4), 45 + 59 * (i // 4), 7.4, (24, 24, 26), "c")
    p = P["estop"]
    p.a[:] = YEL
    p.text("EMERGENCY STOP", 100, 22, 15, BLACK, "c")
    p = P["buzzer"]
    p.a[:] = (238, 238, 234)
    p.text("FIRE ALARM", 130, 16, 24, (40, 40, 44), "c").text("BUZZER", 130, 54, 24, (40, 40, 44), "c")
    p = P["firebox"]
    p.a[:] = (168, 22, 22)
    p.rect(8, 8, 252, 282, WHITE, 6, 2.5).text("FIRE SUPPRESSION", 130, 32, 17, WHITE, "c").text("MANUAL RELEASE", 130, 62, 17, WHITE, "c")
    for i, t in enumerate(("1. STOP ENGINES", "2. PULL SAFETY PIN", "3. TURN YELLOW LEVER", "4. LEAVE MACHINE")):
        p.text(t, 24, 112 + 30 * i, 13, WHITE)
    p.text("TEST EVERY 6 MONTHS", 130, 248, 13, YEL, "c")
    p = P["fms"]
    p.a[:] = (214, 213, 207)
    p.rect(16, 24, 120, 112, (190, 20, 24), 3).text("09", 68, 42, 48, (255, 214, 200), "c").text("FLEET", 150, 28, 17, BLACK).text("LOAD 214 T", 150, 58, 17, BLACK)
    for i in range(4):
        p.disc(160 + 32 * i, 106, 10, (60, 62, 64)).disc(160 + 32 * i, 106, 7, (GRN, YEL, RED, (40, 90, 160))[i])
    A = np.repeat(np.repeat(A, SS, 0), SS, 1)
    for k, (x, y, w, h) in RECT.items():
        im = np.pad(P[k].a, ((4 * SS, 4 * SS), (4 * SS, 4 * SS), (0, 0)), mode="edge")
        A[(y - 4) * SS:(y + h + 4) * SS, (x - 4) * SS:(x + w + 4) * SS] = im
    return np.clip(np.rint(A), 0, 255).astype(np.uint8)


def screen_main():
    """Layar utama seperti foto resmi: suhu, bahan bakar, dua tachometer, dan deret ikon. Cadangan; penampil menggambarnya langsung."""
    p = Pad(560, 420, (8, 9, 12))
    p.text("15:36", 280, 14, 22, WHITE, "c").disc(34, 26, 14, WHITE, 2.4).text("P", 34, 19, 15, WHITE, "c").line(12, 52, 548, 52, WHITE, 2)
    B, G, R_ = (60, 130, 230), (110, 200, 50), (220, 40, 40)
    for x, y, v, t in ((82, 150, .30, "82 C"), (205, 112, .62, "FUEL 60%"), (330, 112, .38, "HYD 61 C"), (478, 150, .34, "84 C")):
        for a0, a1, c in ((-90, 10, B), (10, 62, G), (62, 90, R_)) if "FUEL" not in t else ((-90, -62, R_), (-62, 90, G)):
            p.arc(x, y, 52, a0, a1, c, 5)
        a = np.radians(-90 + 180 * v)
        p.line(x, y, x + np.sin(a) * 42, y - np.cos(a) * 42, WHITE, 2.4).text(t, x, y + 12, 12, WHITE, "c")
    for x, n in ((190, "1"), (370, "2")):
        p.disc(x, 252, 74, WHITE, 2)
        for i in range(21):
            a = np.radians(-120 + 12 * i)
            q = 62 if i % 5 == 0 else 68
            p.line(x + np.sin(a) * q, 252 - np.cos(a) * q, x + np.sin(a) * 74, 252 - np.cos(a) * 74, WHITE, 2)
            if i % 5 == 0:
                p.text(str(i * 100), x + np.sin(a) * 47, 252 - np.cos(a) * 47 - 5, 10, WHITE, "c")
        a = np.radians(-120 + 240 * .9)
        p.line(x, 252, x + np.sin(a) * 58, 252 - np.cos(a) * 58, WHITE, 3).text("N/MIN", x, 280, 10, WHITE, "c").text(n, x, 298, 18, WHITE, "c")
    for i in range(8):
        p.rect(14 + 67.5 * i, 366, 74 + 67.5 * i, 410, (26, 32, 44), 3).disc(44 + 67.5 * i, 388, 11, WHITE, 2.2)
    return np.clip(np.rint(p.a), 0, 255).astype(np.uint8)


def screen_camera():
    """Gambar kamera belakang cadangan."""
    p = Pad(420, 252, (0, 0, 0))
    v = p.y / 252
    n = np.kron(np.random.default_rng(5).random((63, 105)), np.ones((4 * SS, 4 * SS)))[:252 * SS, :420 * SS]
    p.a[:] = np.where((v < .34)[..., None], np.array([150, 176, 198]) * (1 - .3 * v[..., None]), np.array([128, 110, 90]) * (.55 + .6 * v + .10 * (n - .5))[..., None])
    p.poly([(0, 86), (90, 60), (180, 78), (300, 52), (420, 80), (420, 96), (0, 96)], (116, 100, 82))
    for x0, x1 in ((120, 30), (300, 390)):
        p.line(x0, 130, x1, 250, (60, 210, 90), 4)
    p.line(75, 190, 345, 190, (230, 190, 40), 3).text("CAM 1 REAR", 12, 10, 15, WHITE)
    return np.clip(np.rint(p.a), 0, 255).astype(np.uint8)

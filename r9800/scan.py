"""Bahan dari pindaian foto (CC0: ambientCG dan Poly Haven), disampel NumPy saat memanggang dan dikemas jadi detail penampil.

python3 -m r9800.scan   mengunduh ke r9800/.scan (tidak masuk repo) lalu menulis web/model/detail dan web/model/langit*.
Pillow hanya dipakai untuk membaca JPEG/PNG sumber; semua pengolahan memakai NumPy.
"""
import io
import json
import os
import urllib.request
import zipfile
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache

import numpy as np

HERE = os.path.dirname(__file__)
CACHE = os.path.join(HERE, ".scan")
OUT = os.path.join(HERE, "web", "model")
A, H = "ambientcg", "polyhaven"
SRC = dict(paint=(H, "green_metal_rust"), chips=(A, "PaintedMetal012"), rust=(A, "Rust004"), rustpatch=(A, "Metal022"), steel=(A, "Metal021"), dirt=(A, "Ground103"),
           rubber=(A, "Rubber004"), leather=(A, "Leather037"), plastic=(A, "Plastic018A"), fabric=(A, "Fabric030"), tread=(A, "DiamondPlate008C"),
           leak=(A, "Leaking001"), leak2=(A, "Leaking004"), drip=(A, "Leaking012C"), specks=(A, "SurfaceImperfections019"), wash=(A, "SurfaceImperfections017"),
           scratch=(A, "Scratches004"), finger=(A, "Fingerprints002"), trail=(H, "rocky_trail"), gravel=(A, "Gravel040"), wall=(H, "rock_face_03"), rock=(H, "rock_boulder_dry"))
SKY = "kloofendal_48d_partly_cloudy_puresky"
UA = {"User-Agent": "asset-fetch/1.0"}


def _get(u):
    return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=120).read()


def _fetch(k):
    """Peta mentah satu bahan -> .scan/<k>/{c,n,r,h,o}.jpg|png"""
    d = os.path.join(CACHE, k)
    if os.path.isdir(d) and os.listdir(d):
        return
    kind, name = SRC[k]
    got = {}
    if kind == A:
        for res in ("2K-JPG", "1K-JPG", "2K-PNG"):
            try:
                z = zipfile.ZipFile(io.BytesIO(_get(f"https://ambientcg.com/get?file={name}_{res}.zip")))
                break
            except Exception as e:
                err = e
        else:
            raise err
        for n in z.namelist():
            b = n.lower()
            for tag, key in (("_color", "c"), ("_normalgl", "n"), ("_roughness", "r"), ("_displacement", "h"), ("_ambientocclusion", "o"), ("_opacity", "a"), ("_metalness", "m")):
                if tag in b and b.endswith((".jpg", ".png")):
                    got[key + b[-4:]] = z.read(n)
    else:
        f = json.loads(_get(f"https://api.polyhaven.com/files/{name}"))
        for tag, key in (("Diffuse", "c"), ("nor_gl", "n"), ("Rough", "r"), ("Displacement", "h"), ("AO", "o")):
            if tag in f:
                got[key + ".jpg"] = _get(f[tag]["2k"]["jpg"]["url"])
    os.makedirs(d, exist_ok=True)
    for n, b in got.items():
        with open(os.path.join(d, n), "wb") as fh:
            fh.write(b)


def fetch():
    os.makedirs(CACHE, exist_ok=True)
    with ThreadPoolExecutor(6) as ex:
        list(ex.map(_fetch, SRC))
    p = os.path.join(CACHE, "sky.hdr")
    if not os.path.exists(p):
        open(p, "wb").write(_get(f"https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/4k/{SKY}_4k.hdr"))


def raw(k, ch):
    """Peta float32 0..1; None bila bahan tidak punya peta itu."""
    from PIL import Image
    d = os.path.join(CACHE, k)
    f = [x for x in os.listdir(d) if x[0] == ch]
    if not f:
        return None
    im = Image.open(os.path.join(d, f[0]))
    if im.mode in ("I;16", "I"):
        a = np.asarray(im, np.float32) / 65535
    else:
        a = np.asarray(im.convert("RGB" if ch in "cn" else "L"), np.float32) / 255
    n = 1 << int(np.log2(min(a.shape[:2])))
    if a.shape[0] != a.shape[1] or a.shape[0] != n:
        a = np.asarray(im.convert("RGB" if ch in "cn" else "L").resize((n, n), Image.LANCZOS), np.float32) / 255
    return a


def down(a, k=1):
    for _ in range(k):
        a = (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4
    return a


def lum(c):
    return c @ np.float32([.30, .59, .11]) if c.ndim == 3 else c


def rank(a):
    """Ratakan histogram: nilai menjadi peringkat 0..1 supaya ambang berarti luas permukaan."""
    s = np.sort(a.ravel())
    return (np.searchsorted(s, a.ravel(), side="right") / a.size).reshape(a.shape).astype(np.float32)


@lru_cache(None)
def field(name):
    """Medan skalar 1024 x 1024 yang dipakai pengecatan."""
    k, _, w = name.partition(".")
    c = raw(k, "c")
    if w == "":
        f = rank(down(lum(c), 1))
    elif w == "h":
        f = rank(down(raw(k, "h"), 1))
    elif w == "warm":                       # seberapa karat: merah dibanding biru
        q = down(c, 1)
        f = rank(q[..., 0] - q[..., 2] + .15 * lum(q))
    elif w == "a":                          # kepadatan lelehan
        a = raw(k, "a")
        f = down(a if a is not None else 1 - lum(c), 1)
        f = np.clip(f / max(np.quantile(f, .995), 1e-3), 0, 1)
    elif w == "r":
        f = rank(down(raw(k, "r"), 1))
    elif w == "chip":                       # serpihan cat nyata: bukan putih
        q = down(c, 1)
        f = np.clip((.62 - lum(q)) / .22 + np.clip(q[..., 0] - q[..., 2] - .10, 0, 1) * 3, 0, 1)
    while f.shape[0] > 1024:
        f = down(f)
    return f


@lru_cache(None)
def pyr(name):
    a = [field(name)]
    while a[-1].shape[0] > 8:
        a.append(down(a[-1]))
    return a


FIELDS = ("finger.a", "wash.a", "steel", "dirt.h", "rustpatch.warm", "specks.a", "dirt", "trail.h", "chips.h", "chips.chip", "rust", "leak.a", "leak2.a", "drip.h", "scratch.a")


def preload():
    """Siapkan semua medan sebelum proses bercabang, supaya hanya ada satu salinan di memori."""
    for f in FIELDS:
        pyr(f)


def at(img, u, v):
    """Bilinear berulang; u, v dalam ubin."""
    n = img.shape[0]
    x, y = u * n - .5, v * n - .5
    i, j = np.floor(x).astype(np.int32), np.floor(y).astype(np.int32)
    tx, ty = (x - i).astype(np.float32), (y - j).astype(np.float32)
    if img.ndim == 3:
        tx, ty = tx[:, None], ty[:, None]
    m = n - 1
    return (img[j & m, i & m] * (1 - tx) + img[j & m, (i + 1) & m] * tx) * (1 - ty) + (img[(j + 1) & m, i & m] * (1 - tx) + img[(j + 1) & m, (i + 1) & m] * tx) * ty


def tri(name, P, N, tile, texel=.008, seed=0, sharp=4):
    """Medan skalar disampel triplanar; tile = meter per ubin."""
    p = pyr(name)
    img = p[int(np.clip(np.floor(np.log2(max(p[0].shape[0] * texel / tile, 1)) + .3), 0, len(p) - 1))]
    w = np.abs(N) ** sharp
    w = w / np.maximum(w.sum(1, keepdims=True), 1e-6)
    s = seed * .317
    q = P / tile
    out = np.zeros(len(P), np.float32)
    for k, (a, b) in enumerate(((1, 2), (0, 2), (0, 1))):
        f = np.nonzero(w[:, k] > .02)[0]
        if len(f):
            out[f] += w[f, k] * at(img, q[f, a] + s + k * .37, -q[f, b] + s * 1.7)
    return out / np.maximum(sum(np.where(w[:, k] > .02, w[:, k], 0) for k in range(3)), 1e-6)


def mean_lin(k):
    """Warna rata-rata linear pindaian."""
    c = down(raw(k, "c"), 2).reshape(-1, 3)
    return lin(c).mean(0)


def lin(c):
    c = np.asarray(c, np.float32)
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def srgb(c):
    c = np.clip(c, 0, None)
    return np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055)


# ------------------------------------------------------------------ detail untuk penampil
# lapisan: nama, sumber, skala normal, sumber tinggi
LAYERS = ("paint", "rust", "steel", "dirt", "rubber", "leather", "plastic", "fabric", "tread", "speckle")
GROUND = ("dirt", "trail", "gravel", "wall", "rock")


def speckle(n=1024):
    """Cat bubuk putih berbintik hitam seperti panel dalam kabin R 9800."""
    r = np.random.default_rng(5)
    c = np.full((n, n), .80, np.float32) + r.normal(0, .012, (n, n)).astype(np.float32)
    h = down(down(r.random((n * 4, n * 4), dtype=np.float32), 1), 1)
    y, x = np.mgrid[-5:6, -5:6]
    for _ in range(1500):
        R, X, Y = .7 + 2.6 * r.random() ** 2.5, r.integers(n), r.integers(n)
        e = 1 + .5 * r.random()
        k = np.clip(1.2 - np.hypot(x * e, y) / R, 0, 1) * r.uniform(.5, 1)
        yy, xx = (y + Y) % n, (x + X) % n
        c[yy, xx] = c[yy, xx] * (1 - k) + .12 * k
    h = sum(np.roll(h, s, a) for s in (-1, 0, 1) for a in (0, 1)) / 6
    g = np.stack([(np.roll(h, -1, 1) - np.roll(h, 1, 1)) * .5, -(np.roll(h, -1, 0) - np.roll(h, 1, 0)) * .5], -1)
    return np.repeat(c[..., None], 3, 2), g, np.full((n, n), .55, np.float32), h


def maps(k, n):
    """Warna linear-sRGB, kemiringan normal, kasar, tinggi pada n x n."""
    if k == "speckle":
        return speckle(n)
    c, m, r, h = (raw(k, q) for q in "cnrh")
    f = int(np.log2(c.shape[0] // n))
    c, m, r = down(c, f), down(m, f), down(r, f)
    h = down(h, f) if h is not None else lum(c)
    m = m * 2 - 1
    return c, m[..., :2] / np.maximum(m[..., 2:], .25), r, h


def u8(a):
    return np.clip(np.rint(a * 255), 0, 255).astype(np.uint8)


def flat(c, amt=.75):
    """Buang gelap terang skala besar agar ulangan tak kentara; variasi kecil tetap."""
    n = c.shape[0]
    F = np.fft.fft2(c, axes=(0, 1))
    f = np.hypot(np.fft.fftfreq(n)[:, None] * n, np.fft.fftfreq(n)[None] * n)
    k = 1 - amt * np.exp(-(f / 2.6) ** 2)
    k[0, 0] = 1
    return np.clip(np.fft.ifft2(F * k[..., None], axes=(0, 1)).real, 0, 1).astype(np.float32)


def pack_detail(log=print):
    from .imgio import jpeg_bytes
    d = os.path.join(OUT, "detail")
    os.makedirs(d, exist_ok=True)
    info, size = {}, 0
    for group, names, n in (("m", LAYERS, 1024), ("g", GROUND, 2048)):
        for k in names:
            if group == "g":
                n = 2048 if k in ("dirt", "trail", "wall") else 1024
            c, g, r, h = maps(k, n)
            c = flat(c, .8 if group == "m" else .6)
            if k == "dirt":                                         # buang bercak lumut
                c[..., 1] = np.minimum(c[..., 1], c[..., 0] * .895)
                c[..., 2] = np.maximum(c[..., 2], c[..., 0] * .66)
            # biru normal tidak perlu: simpan (nx, ny, tinggi); kasar pindah ke warna lewat rata-rata
            hh = rank(h)
            a = jpeg_bytes(u8(c), 86)
            b = jpeg_bytes(u8(np.dstack([.5 + g[..., 0] * .5 / 1.5, .5 + g[..., 1] * .5 / 1.5, hh])), 84, sub=False)
            for t, q in (("c", a), ("n", b)):
                open(os.path.join(d, f"{group}_{k}_{t}.jpg"), "wb").write(q)
                size += len(q)
            info[f"{group}_{k}"] = dict(rata=[round(float(x), 4) for x in lin(c.reshape(-1, 3)).mean(0)], kasar=round(float(r.mean()), 3))
    json.dump(info, open(os.path.join(d, "info.json"), "w"), indent=1)
    log(f"detail {size / 1e6:.1f} MB")


# ------------------------------------------------------------------ langit
def read_hdr(p):
    """RGBE Radiance (RLE baru)."""
    b = open(p, "rb").read()
    i = b.index(b"\n\n") + 2
    j = b.index(b"\n", i)
    q = b[i:j].split()
    h, w = int(q[1]), int(q[3])
    d = np.frombuffer(b, np.uint8, offset=j + 1)
    out = np.empty((h, w, 4), np.uint8)
    p = 0
    for y in range(h):
        p += 4
        for c in range(4):
            x = 0
            row = out[y, :, c]
            while x < w:
                k = int(d[p])
                if k > 128:
                    row[x:x + k - 128] = d[p + 1]
                    x += k - 128
                    p += 2
                else:
                    row[x:x + k] = d[p + 1:p + 1 + k]
                    x += k
                    p += 1 + k
    e = np.ldexp(1.0, out[..., 3].astype(int) - 136).astype(np.float32)
    return out[..., :3].astype(np.float32) * e[..., None]


def pack_sky(log=print):
    from .imgio import jpeg_bytes, png_bytes
    S = read_hdr(os.path.join(CACHE, "sky.hdr"))
    h, w = S.shape[:2]
    L = lum(S)
    yy, xx = np.nonzero(L > .5 * L.max())
    el = np.pi / 2 - (yy + .5) / h * np.pi
    az = (xx + .5) / w * 2 * np.pi - np.pi                       # tekstur equirect three.js: u = atan(z, x) / 2pi + .5
    wgt = L[yy, xx] * np.cos(el)
    v = np.stack([np.cos(el) * np.cos(az), np.sin(el), np.cos(el) * np.sin(az)], 1)
    s = (v * wgt[:, None]).sum(0)
    s /= np.linalg.norm(s)
    # latar: kompresi Reinhard supaya awan terang tetap punya isi
    ex = .55 / np.median(L[: h // 2])
    B = S * ex
    t = B / (1 + B)
    top = t[: h // 2 + h // 32]                                    # hanya langit; bagian bawah tertutup medan
    open(os.path.join(OUT, "langit.jpg"), "wb").write(jpeg_bytes(u8(srgb(top)), 88))
    # penerangan: 512 x 256, tanpa cakram matahari (cahayanya dari DirectionalLight), belahan bawah = tanah tambang
    E = B.reshape(256, h // 256, 512, w // 512, 3).mean((1, 3))
    y, x = np.mgrid[0:256, 0:512]
    e2, a2 = np.pi / 2 - (y + .5) / 256 * np.pi, (x + .5) / 512 * 2 * np.pi - np.pi
    D = np.stack([np.cos(e2) * np.cos(a2), np.sin(e2), np.cos(e2) * np.sin(a2)], -1)
    E = np.minimum(E, 9.0)
    g = mean_lin("dirt")
    irr = (E[:128] * np.sin(e2[:128])[..., None] * np.cos(e2[:128])[..., None]).sum((0, 1)) * (np.pi / 256) * (2 * np.pi / 512) / np.pi
    gnd = g * (irr + 2.6 * s[1])                                   # tanah disinari langit dan matahari
    k = np.clip((-D[..., 1] + .02) / .10, 0, 1)[..., None]
    E = E * (1 - k) + gnd * k
    lo, hi = -10.0, 5.0                                            # log2 16 bit, dua baris bertumpuk
    q = np.rint(np.clip((np.log2(np.maximum(E, 2 ** lo)) - lo) / (hi - lo), 0, 1) * 65535).astype(np.uint16)
    open(os.path.join(OUT, "cahaya.png"), "wb").write(png_bytes(np.concatenate([(q >> 8).astype(np.uint8), (q & 255).astype(np.uint8)])))
    json.dump(dict(matahari=[round(float(a), 5) for a in s], log2=[lo, hi], tinggi=top.shape[0] / h), open(os.path.join(OUT, "langit.json"), "w"))
    log(f"langit: matahari {s.round(3)}, elevasi {np.degrees(np.arcsin(s[1])):.1f}, puncak {L.max():.0f}")


if __name__ == "__main__":
    fetch()
    with ThreadPoolExecutor(2) as ex:
        for f in [ex.submit(pack_detail), ex.submit(pack_sky)]:
            f.result()

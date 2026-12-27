"""Penulis PNG, JPEG (baseline) dan GLB murni NumPy + pustaka standar."""
import json
import struct
import zlib

import numpy as np


# ------------------------------------------------------------------ PNG (untuk tekstur beralfa)
def png_bytes(a, level=8):
    h, w, c = a.shape
    d = a.astype(np.int16)
    d[1:] -= a[:-1].astype(np.int16)                  # filter "Up"
    raw = np.empty((h, 1 + w * c), np.uint8)
    raw[:, 0] = 2
    raw[:, 1:] = (d & 255).astype(np.uint8).reshape(h, -1)

    def chunk(t, x):
        return struct.pack(">I", len(x)) + t + x + struct.pack(">I", zlib.crc32(t + x) & 0xFFFFFFFF)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, {1: 0, 3: 2, 4: 6}[c], 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw.tobytes(), level)) + chunk(b"IEND", b""))


# ------------------------------------------------------------------ JPEG
_ZZ = np.array([0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7,
                14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39,
                46, 53, 60, 61, 54, 47, 55, 62, 63])
_QL = np.array([16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17,
                22, 29, 51, 87, 80, 62, 18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78,
                87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99])
_QC = np.array([17, 18, 24, 47, 99, 99, 99, 99, 18, 21, 26, 66, 99, 99, 99, 99, 24, 26, 56, 99, 99, 99, 99, 99, 47, 66]
               + [99] * 38)
_DCL = ([0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0], list(range(12)))
_DCC = ([0, 3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0], list(range(12)))
_ACL = ([0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 0x7D], bytes.fromhex(
    "01020300041105122131410613516107227114328191a1082342b1c11552d1f02433627282090a161718191a25262728292a3435363738393a"
    "434445464748494a535455565758595a636465666768696a737475767778797a838485868788898a92939495969798999aa2a3a4a5a6a7a8a9"
    "aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae1e2e3e4e5e6e7e8e9eaf1f2f3f4f5f6f7f8f9fa"))
_ACC = ([0, 2, 1, 2, 4, 4, 3, 4, 7, 5, 4, 4, 0, 1, 2, 0x77], bytes.fromhex(
    "0001020311040521310612415107617113223281081442"
    "91a1b1c109233352f0156272d10a162434e125f11718191a262728292a35363738393a434445464748494a535455565758595a636465666768"
    "696a737475767778797a82838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3"
    "d4d5d6d7d8d9dae2e3e4e5e6e7e8e9eaf2f3f4f5f6f7f8f9fa"))


def _huff(spec):
    code = np.zeros(256, np.int64)
    ln = np.zeros(256, np.int64)
    c = k = 0
    for i, n in enumerate(spec[0]):
        for _ in range(n):
            code[spec[1][k]] = c
            ln[spec[1][k]] = i + 1
            c += 1
            k += 1
        c <<= 1
    return code, ln


def _qtab(base, q):
    s = 5000 / q if q < 50 else 200 - 2 * q
    return np.clip((base * s + 50) // 100, 1, 255).astype(np.int64)


_D = np.array([[np.sqrt((1 if k == 0 else 2) / 8) * np.cos((2 * n + 1) * k * np.pi / 16) for n in range(8)]
               for k in range(8)], np.float32)


def _blocks(ch, q):
    h, w = ch.shape
    b = ch.reshape(h // 8, 8, w // 8, 8).transpose(0, 2, 1, 3).reshape(-1, 8, 8)
    f = (_D @ b @ _D.T).reshape(-1, 64)
    return np.rint(f / q.astype(np.float32)).astype(np.int32)[:, _ZZ], h // 8, w // 8


def _size(v):
    a = np.abs(v)
    s = np.zeros(a.shape, np.int64)
    nz = a > 0
    s[nz] = np.floor(np.log2(a[nz])).astype(np.int64) + 1
    return s


def jpeg_bytes(img, quality=88, sub=True):
    """img: (h, w, 3) uint8. sub=True memakai chroma 4:2:0."""
    a = np.asarray(img, np.float32)
    h, w = a.shape[:2]
    m = 16 if sub else 8
    H, W = -(-h // m) * m, -(-w // m) * m
    if (H, W) != (h, w):
        a = np.pad(a, ((0, H - h), (0, W - w), (0, 0)), mode="edge")
    y = a @ np.array([.299, .587, .114], np.float32) - 128
    cb = a @ np.array([-.168736, -.331264, .5], np.float32)
    cr = a @ np.array([.5, -.418688, -.081312], np.float32)
    del a
    if sub:
        cb, cr = (c.reshape(H // 2, 2, W // 2, 2).mean((1, 3)) for c in (cb, cr))
    ql, qc = _qtab(_QL, quality), _qtab(_QC, quality)
    order_code, order_len, order_key = [], [], []
    ncomp_per_mcu = 6 if sub else 3
    for ci, (ch, q, dc, ac) in enumerate(((y, ql, _DCL, _ACL), (cb, qc, _DCC, _ACC), (cr, qc, _DCC, _ACC))):
        zz, bh, bw = _blocks(ch, q)
        by, bx = np.divmod(np.arange(len(zz)), bw)
        if ci == 0 and sub:
            mcu = (by // 2) * (bw // 2) + bx // 2
            slot = (by % 2) * 2 + bx % 2
        else:
            mcu = by * bw + bx
            slot = np.full(len(zz), ci + 3 if sub else ci)
        seq = mcu.astype(np.int64) * ncomp_per_mcu + slot
        o = np.argsort(seq, kind="stable")
        zz, seq = zz[o], seq[o]
        dcode, dlen = _huff(dc)
        acode, alen = _huff(ac)
        # DC
        d = np.diff(zz[:, 0], prepend=0)
        s = _size(d)
        bits = np.where(d < 0, d + (1 << s) - 1, d)
        order_code.append((dcode[s] << s) | bits)
        order_len.append(dlen[s] + s)
        order_key.append(seq * 256)
        # AC
        zz[:, 0] = 0
        b, k = np.nonzero(zz)
        v = zz[b, k].astype(np.int64)
        prev = np.zeros(len(k), np.int64)
        if len(k):
            same = np.r_[False, b[1:] == b[:-1]]
            prev[1:][same[1:]] = k[:-1][same[1:]]
        run = k - prev - 1
        s = _size(v)
        bits = np.where(v < 0, v + (1 << s) - 1, v)
        rs = ((run % 16) << 4) | s
        order_code.append((acode[rs] << s) | bits)
        order_len.append(alen[rs] + s)
        order_key.append(seq[b] * 256 + k * 4 + 3)
        for z in range(3):  # ZRL
            i = run >= 16 * (z + 1)
            order_code.append(np.full(i.sum(), acode[0xF0]))
            order_len.append(np.full(i.sum(), alen[0xF0]))
            order_key.append(seq[b[i]] * 256 + k[i] * 4 + z)
        last = 63 - np.argmax(zz[:, ::-1] != 0, axis=1)
        last[~(zz != 0).any(1)] = 0
        e = last < 63
        order_code.append(np.full(e.sum(), acode[0]))
        order_len.append(np.full(e.sum(), alen[0]))
        order_key.append(seq[e] * 256 + 255)
    code, ln, key = map(np.concatenate, (order_code, order_len, order_key))
    o = np.argsort(key, kind="stable")
    code, ln = code[o], ln[o]
    end = np.cumsum(ln)
    total = int(end[-1])
    out = np.zeros((total + 7) // 8 + 1, np.uint8)
    # kemas bit per potongan agar hemat memori
    step = 4_000_000
    carry = np.zeros(0, np.uint8)
    pos = 0
    for i in range(0, len(ln), step):
        L, C = ln[i:i + step], code[i:i + step]
        idx = np.repeat(np.arange(len(L)), L)
        st = np.cumsum(L) - L
        sh = (L[idx] - 1 - (np.arange(len(idx)) - st[idx])).astype(np.int64)
        bit = np.concatenate([carry, ((C[idx] >> sh) & 1).astype(np.uint8)])
        n = len(bit) // 8 * 8
        pk = np.packbits(bit[:n])
        out[pos:pos + len(pk)] = pk
        pos += len(pk)
        carry = bit[n:]
    if len(carry):
        out[pos] = np.packbits(np.concatenate([carry, np.ones(8 - len(carry), np.uint8)]))[0]
        pos += 1
    data = out[:pos]
    ff = np.nonzero(data == 255)[0]
    data = np.insert(data, ff + 1, 0).tobytes()

    def seg(mk, d):
        return b"\xff" + bytes([mk]) + struct.pack(">H", len(d) + 2) + d

    r = b"\xff\xd8" + seg(0xE0, b"JFIF\0\1\1\0\0\1\0\1\0\0")
    r += seg(0xDB, b"\0" + bytes(ql[_ZZ].tolist())) + seg(0xDB, b"\1" + bytes(qc[_ZZ].tolist()))
    hv = 0x22 if sub else 0x11
    r += seg(0xC0, struct.pack(">BHHB", 8, h, w, 3) + bytes([1, hv, 0, 2, 0x11, 1, 3, 0x11, 1]))
    for tc, sp in ((0x00, _DCL), (0x10, _ACL), (0x01, _DCC), (0x11, _ACC)):
        r += seg(0xC4, bytes([tc]) + bytes(sp[0]) + bytes(sp[1]))
    return r + seg(0xDA, bytes([3, 1, 0x00, 2, 0x11, 3, 0x11, 0, 63, 0])) + data + b"\xff\xd9"


# ------------------------------------------------------------------ GLB
class GLB:
    """Pembangun glTF 2.0 biner minimal."""

    def __init__(self, generator):
        self.bin = bytearray()
        self.j = dict(asset=dict(version="2.0", generator=generator), scene=0, scenes=[dict(nodes=[])], nodes=[],
                      meshes=[], materials=[], accessors=[], bufferViews=[], buffers=[], images=[], textures=[],
                      samplers=[dict(magFilter=9729, minFilter=9987, wrapS=33071, wrapT=33071), dict(magFilter=9729, minFilter=9987, wrapS=10497, wrapT=10497)])

    def _view(self, data, target=None):
        while len(self.bin) % 4:
            self.bin.append(0)
        v = dict(buffer=0, byteOffset=len(self.bin), byteLength=len(data))
        if target:
            v["target"] = target
        self.bin += data
        self.j["bufferViews"].append(v)
        return len(self.j["bufferViews"]) - 1

    def accessor(self, a, typ, target=34962, normalized=False, minmax=False, stride=0):
        ct = {"float32": 5126, "uint32": 5125, "uint16": 5123, "int8": 5120, "uint8": 5121}[a.dtype.name]
        acc = dict(bufferView=self._view(a.tobytes(), target), componentType=ct, count=len(a), type=typ)
        if normalized:
            acc["normalized"] = True
        if minmax:
            acc["min"], acc["max"] = a.min(0).tolist(), a.max(0).tolist()
        if stride:
            acc["count"] = len(a)
            self.j["bufferViews"][acc["bufferView"]]["byteStride"] = stride
        self.j["accessors"].append(acc)
        return len(self.j["accessors"]) - 1

    def texture(self, data, mime, name, sampler=0):
        self.j["images"].append(dict(bufferView=self._view(data), mimeType=mime, name=name))
        self.j["textures"].append(dict(sampler=sampler, source=len(self.j["images"]) - 1))
        return len(self.j["textures"]) - 1

    def add(self, kind, obj):
        self.j[kind].append(obj)
        return len(self.j[kind]) - 1

    def save(self, path):
        while len(self.bin) % 4:
            self.bin.append(0)
        self.j["buffers"] = [dict(byteLength=len(self.bin))]
        js = json.dumps({k: v for k, v in self.j.items() if v != []}, separators=(",", ":")).encode()
        js += b" " * (-len(js) % 4)
        with open(path, "wb") as f:
            f.write(struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(self.bin)))
            f.write(struct.pack("<II", len(js), 0x4E4F534A) + js)
            f.write(struct.pack("<II", len(self.bin), 0x004E4942) + bytes(self.bin))

"""Builds the embedded textures from CC0 scans (ambientCG, Poly Haven) and procedural maps.
Input: ../.cache (downloaded originals). Output: *.webp / *.bin in this folder."""
import numpy as np, io, os, sys
from PIL import Image, ImageFilter
SRC = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '.cache')
OUT = os.path.dirname(os.path.abspath(__file__))
def save(im, name, q): im.save(os.path.join(OUT, name + '.webp'), quality=q, method=6); print(name, os.path.getsize(os.path.join(OUT, name + '.webp')) // 1024, 'KB')
def load(i, kind): return Image.open(f'{SRC}/{i}/{i}_1K-JPG_{kind}.jpg').convert('RGB')
def tone(im, gain=1.0, sat=1.0, lift=0.0, flatten=0.0):
    a = np.asarray(im).astype(np.float32) / 255
    if flatten:  # remove large blotches that would show up as a repeating pattern
        low = np.asarray(im.filter(ImageFilter.GaussianBlur(90))).astype(np.float32) / 255
        a = a - flatten * (low - low.mean((0, 1)))
    g = a.mean(2, keepdims=True); a = (g + (a - g) * sat) * gain + lift
    return Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8))
colors = [('concrete', 'Concrete034', 1024, 84, dict(flatten=0.6)), ('concrete_old', 'Concrete046', 1024, 82, dict(sat=0.45, flatten=0.8, gain=0.92)), ('aggregate', 'Gravel022', 512, 60, dict(sat=0.35, gain=1.15)),
  ('asphalt', 'Asphalt025C', 1024, 66, dict(gain=1.9, lift=0.03, flatten=1.0, sat=0.6)), ('paving', 'PavingStones128', 1024, 74, dict(sat=0.5, gain=1.05)), ('grass', 'Grass004', 512, 60, dict(sat=0.8, gain=0.95, flatten=0.7)),
  ('bark', 'Bark012', 512, 66, dict(sat=0.45, gain=0.7)), ('carpet', 'Carpet012', 512, 60, dict(sat=0.7, gain=1.2, flatten=1)), ('woodfloor', 'WoodFloor051', 1024, 74, {}), ('plaster', 'PaintedPlaster017', 512, 90, dict(flatten=0.7)),
  ('fabric', 'Fabric045', 256, 62, {}), ('wood', 'Wood066', 512, 74, {})]
for n, i, s, q, k in colors: save(tone(load(i, 'Color'), **k).resize((s, s), Image.LANCZOS), n, q)
for n, i, s in [('concrete_n', 'Concrete034', 512), ('aggregate_n', 'Gravel022', 512), ('asphalt_n', 'Asphalt025C', 512), ('paving_n', 'PavingStones128', 512), ('bark_n', 'Bark012', 256), ('fabric_n', 'Fabric045', 256)]: save(load(i, 'NormalGL').resize((s, s), Image.LANCZOS), n, 84)

# ---- leaf clusters: real leaves scattered on twigs, two different clusters side by side ----
rng = np.random.default_rng(5)
col = load('LeafSet024', 'Color'); op = Image.open(f'{SRC}/LeafSet024/LeafSet024_1K-JPG_Opacity.jpg').convert('L')
leaves = []
for gy in range(3):
    for gx in range(3):
        b = (gx * 341, gy * 341, gx * 341 + 341, gy * 341 + 341); l = col.crop(b); l.putalpha(op.crop(b)); leaves.append(l)
sheet = Image.new('RGBA', (1024, 512), (70, 96, 40, 0))
for c in range(2):
    tile = Image.new('RGBA', (512, 512), (70, 96, 40, 0))
    for k in range(300):
        r = 215 * np.sqrt(rng.random()); a = rng.random() * 2 * np.pi; s = int(rng.integers(38, 60)); l = leaves[rng.integers(9)].resize((s, s), Image.LANCZOS)
        arr = np.asarray(l).astype(np.float32); arr[..., :3] *= [0.70, 0.74, 0.55]; arr[..., :3] *= 0.5 + 0.65 * k / 300; l = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)).rotate(rng.random() * 360, expand=True, resample=Image.BICUBIC)
        tile.alpha_composite(l, (int(np.clip(256 + r * np.cos(a) - l.width / 2, 0, 512 - l.width)), int(np.clip(256 + r * np.sin(a) - l.height / 2, 0, 512 - l.height))))
    sheet.paste(tile, (c * 512, 0))
save(sheet, 'leaves', 60)

# ---- crack map: R = cracks ordered by how early they open, G = smooth field for spalling, B = grime ----
N = 1024
def periodic_noise(cells, seed, octaves=4):
    out = np.zeros((N, N)); amp = 1; tot = 0
    for o in range(octaves):
        c = cells * 2 ** o; g = np.random.default_rng(seed + o).random((c, c)); x = np.arange(N) * c / N; i = x.astype(int); f = x - i; f = f * f * (3 - 2 * f)
        a = g[i][:, i]; b = g[i][:, (i + 1) % c]; d = g[(i + 1) % c][:, i]; e = g[(i + 1) % c][:, (i + 1) % c]; fx = f[None, :]; fy = f[:, None]
        out += amp * ((a * (1 - fx) + b * fx) * (1 - fy) + (d * (1 - fx) + e * fx) * fy); tot += amp; amp *= 0.5
    return out / tot
def edges(count, seed, warp):
    r = np.random.default_rng(seed); p = r.random((count, 2)) * N; y, x = np.mgrid[0:N, 0:N].astype(np.float32)
    x = x + warp * (periodic_noise(8, seed + 50) - 0.5) * 2; y = y + warp * (periodic_noise(8, seed + 90) - 0.5) * 2
    d = np.stack([np.sqrt(((x - q[0] + N / 2) % N - N / 2) ** 2 + ((y - q[1] + N / 2) % N - N / 2) ** 2) for q in p]); d.sort(0); return d[1] - d[0]
R = np.zeros((N, N))
for count, seed, warp, width, rank in [(7, 3, 92, 3.3, 1.0), (22, 11, 60, 2.7, 0.72), (70, 23, 36, 2.1, 0.46)]:
    e = edges(count, seed, warp); gap = periodic_noise(5, seed + 7); prof = np.clip(1 - e / (width * 2.2), 0, 1); R = np.maximum(R, prof * rank * np.clip(0.62 + (gap - 0.35) * 1.5, 0.3, 1))
S = periodic_noise(4, 77, 5); S = (S - S.min()) / (S.max() - S.min()); D = periodic_noise(3, 200, 5); D = (D - D.min()) / (D.max() - D.min())
save(Image.fromarray((np.stack([R, S, D], 2) * 255).astype(np.uint8)), 'cracks', 78)

# ---- sky ----
def read_hdr(path):
    f = open(path, 'rb'); 
    while f.readline().strip(): pass
    h, w = [int(v) for v in f.readline().split()[1::2]]; data = np.frombuffer(f.read(), np.uint8); out = np.zeros((h, w, 4), np.uint8); p = 0
    for y in range(h):
        p += 4
        for c in range(4):
            x = 0
            while x < w:
                n = int(data[p]); p += 1
                if n > 128: out[y, x:x + n - 128, c] = data[p]; p += 1; x += n - 128
                else: out[y, x:x + n, c] = data[p:p + n]; p += n; x += n
    return out[..., :3].astype(np.float32) * np.exp2(out[..., 3:].astype(np.float32) - 136)
H = read_hdr(f'{SRC}/sky4k.hdr'); h, w, _ = H.shape; lum = H.mean(2); iy, ix = np.unravel_index(np.argmax(lum), lum.shape)
elev = 90 - 180 * (iy + 0.5) / h; print('sun elevation', elev, 'column', ix / w, 'peak', lum.max(), 'sky median', np.median(H[:h // 2], (0, 1)))
target = 0.138; H = np.roll(H, int(round(target * w)) - ix, 1)
np.savetxt(os.path.join(OUT, 'sun.txt'), [elev, target])
env = np.minimum(H, 6.0); env = env[:h // 16 * 16].reshape(h // 16 // 2, 32, w // 32, 32, 3).mean((1, 3)); eh = env.shape[0]
g = env[: eh // 2].mean((0, 1)); env[eh // 2:] = g * np.array([0.30, 0.29, 0.27]) + 0.12
e = np.ceil(np.log2(np.maximum(env.max(2), 1e-6))); rgbe = np.zeros(env.shape[:2] + (4,), np.uint8); rgbe[..., :3] = np.clip(env / np.exp2(e)[..., None] * 256, 0, 255); rgbe[..., 3] = e + 128
open(os.path.join(OUT, 'env.bin'), 'wb').write(rgbe.tobytes()); print('env', env.shape)
top = H[: int(h * 0.53)]; k = 0.62 / np.percentile(top.mean(2), 60); s = top * k; s = s * (1 + s / 6) / (1 + s); s = np.clip(s, 0, 1) ** (1 / 2.2)
save(Image.fromarray((s * 255).astype(np.uint8)), 'sky', 72)

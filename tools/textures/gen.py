# Generates tileable helper textures and processes HDRIs (download + sun estimate).
import json, os, subprocess
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = '/home/claude/laixe'
TEX = f'{ROOT}/assets/tex'
HDR = f'{ROOT}/assets/hdri'
DL = '/home/claude/tex_work/dl/hdri'
os.makedirs(DL, exist_ok=True); os.makedirs(HDR, exist_ok=True)
rng = np.random.default_rng(7)

def pnoise(size, beta, rng):
    """Periodic (tileable) noise with 1/f^beta spectrum, normalised 0..1."""
    f = np.fft.fftfreq(size) * size
    fr = np.sqrt(f[None, :] ** 2 + f[:, None] ** 2)
    fr[0, 0] = 1.0
    spec = (rng.standard_normal((size, size)) + 1j * rng.standard_normal((size, size))) / fr ** beta
    spec[0, 0] = 0
    n = np.real(np.fft.ifft2(spec))
    return (n - n.min()) / (n.max() - n.min())

def normal_from_height(h, k):
    # OpenGL convention: +Y = toward top of image (decreasing row index)
    dhdc = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5
    dhdr = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5
    nx, ny, nz = -dhdc * k, dhdr * k, np.ones_like(h)
    l = np.sqrt(nx * nx + ny * ny + nz * nz)
    n = np.stack([nx / l, ny / l, nz / l], -1)
    return Image.fromarray(np.clip((n * 0.5 + 0.5) * 255 + 0.5, 0, 255).astype(np.uint8), 'RGB')

# puddle mask: 512 grayscale, white = water (tileable)
p = pnoise(512, 1.9, rng)
p = ndimage.zoom(p, 1, order=1) if False else p
mask = np.clip((p - 0.52) / 0.12, 0, 1)
mask = mask * mask * (3 - 2 * mask)
Image.fromarray((mask * 255).astype(np.uint8), 'L').save(f'{TEX}/puddle.webp', 'WEBP', quality=85)

# noise: 256 RGBA, four independent tileable channels
chans = [pnoise(256, 1.0 + 0.4 * c, rng) for c in range(4)]
rgba = (np.stack(chans, -1) * 255 + 0.5).astype(np.uint8)
Image.fromarray(rgba, 'RGBA').save(f'{TEX}/noise.webp', 'WEBP', quality=85)

# raindrops normal: 512 tileable droplets (toroidal distance)
S = 512
h = np.zeros((S, S))
Y, X = np.mgrid[0:S, 0:S].astype(float)
for _ in range(260):
    x0, y0 = rng.uniform(0, S, 2)
    r = rng.uniform(3, 13)
    dx = (X - x0 + S / 2) % S - S / 2
    dy = (Y - y0 + S / 2) % S - S / 2
    d2 = (dx * dx + dy * dy) / (r * r)
    dome = np.sqrt(np.clip(1 - d2, 0, 1)) * r * 0.35
    h = np.maximum(h, dome)
h = ndimage.gaussian_filter(h, 0.6, mode='wrap')
normal_from_height(h, 1.0).save(f'{TEX}/raindrops_normal.webp', 'WEBP', quality=90)

# water normal: 512 tileable ripples
wh = pnoise(512, 2.3, rng)
wh = wh + 0.35 * np.roll(np.roll(pnoise(512, 1.6, rng), 37, 0), 91, 1)
normal_from_height(wh, 9.0).save(f'{TEX}/water_normal.webp', 'WEBP', quality=90)
print('generated')

# ---- HDRIs ----
def read_hdr(path):
    with open(path, 'rb') as f:
        data = f.read()
    # header ends with resolution line
    pos = 0
    lines = []
    while True:
        end = data.index(b'\n', pos)
        line = data[pos:end].decode('ascii', 'ignore')
        pos = end + 1
        lines.append(line)
        if line.startswith('-Y') or line.startswith('+Y'):
            break
    parts = lines[-1].split()
    H, W = int(parts[1]), int(parts[3])
    buf = np.frombuffer(data, dtype=np.uint8, offset=pos)
    out = np.zeros((H, W, 4), np.uint8)
    p = 0
    for y in range(H):
        if W >= 8 and W < 32768 and buf[p] == 2 and buf[p + 1] == 2 and (buf[p + 2] & 0x80) == 0:
            p += 4
            for c in range(4):
                x = 0
                while x < W:
                    cnt = int(buf[p]); p += 1
                    if cnt > 128:
                        cnt -= 128
                        out[y, x:x + cnt, c] = buf[p]; p += 1
                    else:
                        out[y, x:x + cnt, c] = buf[p:p + cnt]; p += cnt
                    x += cnt
        else:
            out[y] = buf[p:p + W * 4].reshape(W, 4); p += W * 4
    rgb = out[..., :3].astype(np.float64) * np.exp2(out[..., 3:4].astype(np.float64) - 136)
    return rgb

HDRIS = {
    'day':      ('kloofendal_48d_partly_cloudy_puresky', '2k', 'Poly Haven, "Kloofendal 48d Partly Cloudy (Pure Sky)", CC0 1.0 - https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky'),
    'overcast': ('kloofendal_overcast_puresky', '1k', 'Poly Haven, "Kloofendal Overcast (Pure Sky)", CC0 1.0 - https://polyhaven.com/a/kloofendal_overcast_puresky'),
    'dusk':     ('belfast_sunset_puresky', '1k', 'Poly Haven, "Belfast Sunset (Pure Sky)", CC0 1.0 - https://polyhaven.com/a/belfast_sunset_puresky'),
    'night':    ('modern_buildings_night', '1k', 'Poly Haven, "Modern Buildings Night", CC0 1.0 - https://polyhaven.com/a/modern_buildings_night'),
}
man = {}
for name, (pid, res, credit) in HDRIS.items():
    files = json.loads(subprocess.run(['curl', '-sSfL', '-m', '60', f'https://api.polyhaven.com/files/{pid}'], check=True, capture_output=True).stdout)
    url = files['hdri'][res]['hdr']['url']
    src = f'{DL}/{pid}_{res}.hdr'
    if not os.path.exists(src):
        subprocess.run(['curl', '-sSfL', '-m', '600', '-o', src, url], check=True)
    dst = f'{HDR}/{name}.hdr'
    # keep only the header-verified .hdr copy in assets
    with open(src, 'rb') as a, open(dst, 'wb') as b:
        b.write(a.read())
    rgb = read_hdr(src)
    H, W, _ = rgb.shape
    lum = 0.2126 * rgb[..., 0] + 0.7152 * rgb[..., 1] + 0.0722 * rgb[..., 2]
    r, c = np.unravel_index(np.argmax(lum), lum.shape)
    # three.js equirect: u = atan2(z,x)/(2pi)+0.5 ; v = asin(y)/pi+0.5 with v=1 at file row 0 (top)
    u = (c + 0.5) / W
    v = 1.0 - (r + 0.5) / H
    az = (u - 0.5) * 2 * np.pi          # atan2(z, x)
    el = (v - 0.5) * np.pi              # asin(y)
    dirv = np.array([np.cos(el) * np.cos(az), np.sin(el), np.cos(el) * np.sin(az)])
    man[name] = {
        'file': f'hdri/{name}.hdr' if False else f'{name}.hdr',
        'sunAzimuth': round(float(az), 4),
        'sunElevation': round(float(el), 4),
        'credit': credit,
        'resolution': f'{W}x{H}',
        'brightestPixelLum': round(float(lum[r, c]), 2),
        'sunDir': [round(float(x), 4) for x in dirv],
    }
    print(name, man[name], flush=True)
json.dump(man, open(f'{HDR}/_sun.json', 'w'), indent=1)

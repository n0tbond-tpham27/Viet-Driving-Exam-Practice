# Downloads CC0 PBR sets (Poly Haven 1k JPG / ambientCG 1K-JPG) and writes
# assets/tex/<name>/{color,normal,orm}.webp + manifest entries. Run with python3 -I.
import json, os, subprocess, zipfile, io, sys
import numpy as np
from PIL import Image

ROOT = '/home/claude/laixe'
TEX = f'{ROOT}/assets/tex'
DL = '/home/claude/tex_work/dl'
os.makedirs(DL, exist_ok=True)

# name: (source, id, target_px)  source 'ph' = Poly Haven, 'acg' = ambientCG
SETS = {
    'asphalt':     ('ph', 'clean_asphalt', 1024),
    'asphalt_worn':('ph', 'asphalt_07', 1024),
    'concrete':    ('ph', 'concrete_floor_03', 1024),
    'sidewalk':    ('ph', 'concrete_pavers_02', 1024),
    'curb':        ('ph', 'grey_tiles', 512),
    'grass':       ('ph', 'leafy_grass', 1024),
    'dirt':        ('ph', 'dirt', 512),
    'metal':       ('ph', 'box_profile_metal_sheet', 512),
    'brick':       ('ph', 'brick_wall_09', 512),
    'plaster':     ('ph', 'plastered_wall_02', 512),
    'plaster_yellow': ('ph', 'concrete_wall_003', 512),
    'roof_tile':   ('ph', 'clay_roof_tiles_02', 512),
    'roof_metal':  ('ph', 'corrugated_iron_02', 512),
    'leather':     ('ph', 'brown_leather', 512),
    'fabric':      ('ph', 'denim_fabric_06', 512),
    'plastic_dark':('acg', 'Plastic010', 512),
    'tile_wall':   ('ph', 'rectangular_facade_tiles', 512),
    'shutter':     ('ph', 'painted_metal_shutter', 512),
    'wood_dark':   ('ph', 'dark_wood', 512),
}

def fetch(url, path):
    if not os.path.exists(path) or os.path.getsize(path) == 0:
        subprocess.run(['curl', '-sSfL', '-m', '300', '-o', path, url], check=True)
    return path

def jget(url):
    out = subprocess.run(['curl', '-sSfL', '-m', '60', url], check=True, capture_output=True).stdout
    return json.loads(out)

def load(path, size, mode='RGB'):
    im = Image.open(path).convert(mode)
    if im.size != (size, size):
        im = im.resize((size, size), Image.LANCZOS)
    return im

def save_webp(im, path, q):
    im.save(path, 'WEBP', quality=q, method=6)

manifest = {}
credits = []
for name, (src, sid, px) in SETS.items():
    d = os.path.join(DL, name)
    os.makedirs(d, exist_ok=True)
    out = os.path.join(TEX, name)
    os.makedirs(out, exist_ok=True)
    if src == 'ph':
        files = jget(f'https://api.polyhaven.com/files/{sid}')
        info = jget(f'https://api.polyhaven.com/info/{sid}')
        dim = info.get('dimensions', [1000, 1000])[0]
        tile = round(dim / 1000.0, 3)  # Poly Haven reports dimensions in mm
        col_p = fetch(files['Diffuse']['1k']['jpg']['url'], f'{d}/diff.jpg')
        nor_p = fetch(files['nor_gl']['1k']['jpg']['url'], f'{d}/nor.jpg')
        arm_p = fetch(files['arm']['1k']['jpg']['url'], f'{d}/arm.jpg')
        color = load(col_p, px)
        normal = load(nor_p, px)
        orm = load(arm_p, px)
        credit = f'Poly Haven, "{info.get("name", sid)}", CC0 1.0 - https://polyhaven.com/a/{sid}'
    else:
        zurl = f'https://ambientcg.com/get?file={sid}_1K-JPG.zip'
        zp = fetch(zurl, f'{d}/set.zip')
        zf = zipfile.ZipFile(zp)  # read members in memory only; never extract
        def pick(tag):
            for n in zf.namelist():
                if n.lower().endswith('.jpg') and tag in n:
                    return io.BytesIO(zf.read(n))
            return None
        color = load(pick('_Color.'), px)
        normal = load(pick('_NormalGL.'), px)
        aop = pick('_AmbientOcclusion.')
        ao = load(aop, px, 'L') if aop else Image.new('L', (px, px), 255)
        rough = load(pick('_Roughness.'), px, 'L')
        mp = pick('_Metalness.')
        metal = load(mp, px, 'L') if mp else Image.new('L', (px, px), 0)
        orm = Image.merge('RGB', (ao, rough, metal))
        tile = 0.5  # ambientCG tile size not reported in the zip; estimate for fine-grain plastic
        credit = f'ambientCG, "{sid}", CC0 1.0 - https://ambientcg.com/view?id={sid}'
    if name == 'grass':  # per-channel grade to a greener wet-tropics turf (requested by yard)
        r, g, b = color.split()
        color = Image.merge('RGB', (r.point(lambda v: int(v * 0.563)), g.point(lambda v: int(v * 0.84)), b.point(lambda v: int(v * 0.618))))
    if name == 'plastic_dark':  # ambientCG Plastic010 is light grey; darken to a dark plastic
        color = color.point(lambda v: int(v * 0.4))
    save_webp(color, f'{out}/color.webp', 85)
    save_webp(normal, f'{out}/normal.webp', 90)
    save_webp(orm, f'{out}/orm.webp', 85)
    manifest[name] = {
        'tile': tile,
        'color': f'{name}/color.webp',
        'normal': f'{name}/normal.webp',
        'orm': f'{name}/orm.webp',
        'credit': credit,
    }
    credits.append(f'- {name}: {credit} (tile {tile} m, {px}px)')
    print(name, tile, px, flush=True)

with open(f'{TEX}/_sets.json', 'w') as f:
    json.dump({'manifest': manifest, 'credits': credits}, f, indent=1)
print('done', len(manifest))

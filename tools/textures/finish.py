import json, os
ROOT = '/home/claude/laixe'
TEX = f'{ROOT}/assets/tex'; HDR = f'{ROOT}/assets/hdri'
sets = json.load(open(f'{TEX}/_sets.json'))
man = dict(sets['manifest'])
man['puddle'] = {'tile': 6.0, 'mask': 'puddle.webp', 'credit': 'Generated (procedural, numpy FFT noise), CC0 - this project'}
man['noise'] = {'tile': 2.0, 'rgba': 'noise.webp', 'credit': 'Generated (procedural), this project'}
man['raindrops_normal'] = {'tile': 0.15, 'normal': 'raindrops_normal.webp', 'credit': 'Generated (procedural droplets), this project'}
man['water_normal'] = {'tile': 4.0, 'normal': 'water_normal.webp', 'credit': 'Generated (procedural ripples), this project'}
json.dump(dict(sorted(man.items())), open(f'{TEX}/manifest.json', 'w'), indent=1)
os.remove(f'{TEX}/_sets.json')

hm = json.load(open(f'{HDR}/manifest.json'))

lines = ['# Credits — textures and HDRIs', '',
 'All assets are CC0 1.0 (public domain dedication) unless noted; no attribution is legally required, credited here anyway.', '',
 '## PBR material sets (assets/tex/<name>/)', '']
lines += sets['credits']
lines += ['', '## Generated (this project, no third-party source)',
 '- puddle.webp, noise.webp, raindrops_normal.webp, water_normal.webp: procedural, generated with numpy (tileable FFT noise and droplet heightfields).', '',
 '## HDRIs (assets/hdri/)', '']
for k, v in hm.items():
    lines.append(f'- {k}.hdr ({v["resolution"]}): {v["credit"]}')
lines += ['', '## Conventions', '- color.webp sRGB; normal.webp OpenGL (+Y up); orm.webp R=AO, G=roughness, B=metalness (glTF-style packing).',
 '- sunAzimuth = atan2(z,x) and sunElevation = asin(y) in three.js equirect convention: u = az/(2π)+0.5, v = el/π+0.5 (v=1 at top of file row 0). Sun direction = (cos el cos az, sin el, cos el sin az). Estimated from the brightest pixel: for night.hdr and dusk.hdr this is a lamp or horizon glow, not a real sun.',
 '- tile = real metres, from Poly Haven dimensions (reported in mm). plastic_dark tile 0.5 m and generated tiles are estimates.', '']
open(f'{TEX}/CREDITS.md', 'w').write('\n'.join(lines))
print('ok')

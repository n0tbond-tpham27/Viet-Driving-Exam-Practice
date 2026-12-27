// Regenerates assets/signs/ from svg.js: node js/signs/build.mjs   (needs rsvg-convert and python3 + Pillow)
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { signArt } from './svg.js';
import { LIST } from './catalog.js';
import { signKey } from './signs.js';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const out = path.join(root, 'assets/signs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'signs-'));
fs.mkdirSync(path.join(out, 'svg'), { recursive: true });

const jobs = [];
for (const e of LIST) {
  if (e.code === 'R.411') continue; // built per lane layout at runtime
  for (const v of e.values || [undefined]) {
    const art = signArt(e.code, v);
    if (!art) { console.warn('no art for', e.code); break; }
    const key = signKey(e.code, v);
    if (jobs.some((j) => j.key === key)) continue;
    const svg = path.join(out, 'svg', key + '.svg'), png = path.join(tmp, key + '.png');
    fs.writeFileSync(svg, art.svg);
    const s = 252 / Math.max(art.w, art.h), w = Math.round(art.w * s), h = Math.round(art.h * s);
    execFileSync('rsvg-convert', ['-w', String(w), '-h', String(h), svg, '-o', png]);
    const icon = path.join(tmp, key + '.256.png'), k = 256 / Math.max(art.w, art.h);
    execFileSync('rsvg-convert', ['-w', String(Math.round(art.w * k)), '-h', String(Math.round(art.h * k)), svg, '-o', icon]);
    jobs.push({ key, png, icon, w, h });
  }
}
const N = 4096, C = 256, per = N / C;
if (jobs.length > per * per) throw new Error('atlas full');
const entries = {};
jobs.forEach((j, i) => { j.x = (i % per) * C + 2; j.y = Math.floor(i / per) * C + 2; entries[j.key] = [j.x, j.y, j.w, j.h]; });
fs.writeFileSync(path.join(out, 'atlas.json'), JSON.stringify({ size: N, entries }));
fs.writeFileSync(path.join(tmp, 'jobs.json'), JSON.stringify(jobs));
execFileSync('python3', ['-I', '-c', `
import json,sys
from PIL import Image
tmp,out=sys.argv[1],sys.argv[2]
atlas=Image.new('RGBA',(4096,4096),(0,0,0,0))
for j in json.load(open(tmp+'/jobs.json')):
    atlas.paste(Image.open(j['png']).convert('RGBA'),(j['x'],j['y']))
    Image.open(j['icon']).convert('RGBA').save(out+'/'+j['key']+'.webp',quality=92,method=4)
atlas.save(out+'/atlas.webp',quality=92,method=4)
`, tmp, out], { stdio: 'inherit' });
fs.rmSync(tmp, { recursive: true, force: true });
console.log(jobs.length, 'signs,', LIST.length, 'catalog entries');

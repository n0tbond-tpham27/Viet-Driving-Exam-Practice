#!/usr/bin/env python3
"""thumbs.py <group> <regex> [n] [maxfaces] : labelled thumbnail sheet of candidates, ranked by likes."""
import json,sys,io,re,urllib.request,concurrent.futures as cf
from PIL import Image,ImageDraw
R='/home/claude/raw_models'
g,rx=sys.argv[1],re.compile(sys.argv[2]); n=int(sys.argv[3]) if len(sys.argv)>3 else 30
mx=int(sys.argv[4]) if len(sys.argv)>4 else 400000
H=[json.loads(l) for l in open(R+'/meta/hits.jsonl')]
H=[h for h in H if h['g'] in g.split(',') and h['thumb'] and rx.search(h['name'].lower()) and (h['faces'] or 0)<=mx and (h['size'] or 0)<40e6]
H.sort(key=lambda h:-(h['likes'] or 0)*1000-(h['views'] or 0)); H=H[:n]
def get(h):
    try:
        im=Image.open(io.BytesIO(urllib.request.urlopen(h['thumb'],timeout=30).read())).convert('RGBA').resize((224,126)); bg=Image.new('RGBA',im.size,(150,150,150,255)); bg.alpha_composite(im); return bg.convert('RGB')
    except Exception: return Image.new('RGB',(224,126))
ims=list(cf.ThreadPoolExecutor(6).map(get,H))
sheet=Image.new('RGB',(224*5,146*((len(H)+4)//5)),'white'); d=ImageDraw.Draw(sheet)
for i,(h,im) in enumerate(zip(H,ims)):
    x,y=(i%5)*224,(i//5)*146; sheet.paste(im,(x,y))
    d.text((x+2,y+127),f"{i} {h['uid'][:8]} {h['faces']//1000 if h['faces'] else 0}k t{h['tex']} {h['lic']}",fill='black')
    d.text((x+2,y+137),h['name'][:36].encode('ascii','replace').decode(),fill='black')
    print(i,h['uid'],h['faces'],h['likes'],h['name'][:40],'|',h['author'])
sheet.save(f'{R}/sheets/{sys.argv[1].split(",")[0]}.jpg')

#!/usr/bin/env python3
"""Stream Objaverse metadata shards, keep CC0/CC-BY entries matching keyword groups.
Output: /home/claude/raw_models/meta/hits.jsonl (metadata only, parsed never executed)."""
import gzip, io, json, re, urllib.request, concurrent.futures as cf
BASE='https://huggingface.co/datasets/allenai/objaverse/resolve/main/metadata/000-%03d.json.gz'
GROUPS={
 'moto':r'\b(scooter|motorbike|motorcycle|moped|vespa|honda wave|honda dream|honda vision|super cub|underbone|xe may|piaggio|honda sh)\b',
 'rider':r'\b(rider|riding a|motorcyclist|biker)\b',
 'car':r'\b(sedan|hatchback|suv|taxi|pickup|pick-up|minivan|van|toyota vios|hyundai accent|kia morning|compact car|city car)\b',
 'bus':r'\b(city bus|bus)\b',
 'truck':r'\b(truck|lorry|container)\b',
 'amb':r'\b(ambulance|police car|fire truck|firetruck)\b',
 'bike':r'\b(bicycle|city bike)\b',
 'ped':r'\b(pedestrian|people|man walking|woman walking|standing man|standing woman|casual man|casual woman|character low ?poly|businessman)\b',
 'prop':r'\b(plastic stool|stool|vendor cart|street cart|food cart|palm tree|palm|coconut|banana tree|utility pole|power pole|electric pole|trash bin|garbage bin|bench|traffic cone|bus stop|bus shelter|barrier|helmet)\b'}
RX={k:re.compile(v) for k,v in GROUPS.items()}
def shard(i):
    for t in range(3):
        try:
            d=json.loads(gzip.decompress(urllib.request.urlopen(BASE%i,timeout=90).read())); break
        except Exception as e:
            if t==2: print('fail',i,e); return []
    out=[]
    for uid,m in d.items():
        if m.get('license') not in ('by','cc0'): continue
        name=(m.get('name') or '').lower()
        tags=' '.join(t.get('name','') for t in m.get('tags') or []).lower()
        for g,rx in RX.items():
            n=bool(rx.search(name))
            if n or (g in('moto','rider') and rx.search(tags)):
                arc=(m.get('archives') or {}).get('glb') or {}
                out.append(dict(g=g,uid=uid,name=m.get('name'),lic=m['license'],faces=m.get('faceCount'),likes=m.get('likeCount'),
                    views=m.get('viewCount'),author=(m.get('user') or {}).get('displayName') or (m.get('user') or {}).get('username'),
                    url=m.get('viewerUrl'),size=arc.get('size'),tex=arc.get('textureCount'),anim=m.get('animationCount'),tags=tags[:150],
                    desc=(m.get('description') or '')[:200],
                    thumb=next((t['url'] for t in sorted((m.get('thumbnails') or {}).get('images',[]),key=lambda t:t.get('width',0)) if t.get('width',0)>=200),None)))
                break
    return out
with cf.ThreadPoolExecutor(3) as ex, open('/home/claude/raw_models/meta/hits.jsonl','w') as f:
    for i,res in enumerate(ex.map(shard,range(160))):
        for r in res: f.write(json.dumps(r)+'\n')
        if i%40==0: print('shard',i,flush=True)

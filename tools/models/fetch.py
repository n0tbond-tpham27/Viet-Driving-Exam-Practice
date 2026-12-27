#!/usr/bin/env python3
"""fetch.py <uid-prefix>...  downloads original Objaverse GLBs to raw_models/glb/<uid8>.glb"""
import json,sys,gzip,os,urllib.request,concurrent.futures as cf
R='/home/claude/raw_models'
P=json.load(gzip.open(R+'/object-paths.json.gz'))
H={}
for l in open(R+'/meta/hits.jsonl'):
    h=json.loads(l); H[h['uid'][:8]]=h
def get(u):
    out=f'{R}/glb/{u}.glb'
    if os.path.exists(out): return
    h=H.get(u)
    if not h: print('unknown',u); return
    try: urllib.request.urlretrieve('https://huggingface.co/datasets/allenai/objaverse/resolve/main/'+P[h['uid']],out); print(u,os.path.getsize(out)//1000,'KB',h['name'][:40])
    except Exception as e: print('fail',u,e)
list(cf.ThreadPoolExecutor(3).map(get,sys.argv[1:]))

# Builds the wall texture-array strips from texture sets already in assets/tex (all CC0) plus procedural layers.
# python3 build_layers.py  → color.webp (sRGB rgb, 512 x 512*N) and nrm.webp (normal.x, normal.y, roughness)
import numpy as np
from PIL import Image,ImageFilter,ImageDraw
import os
H=os.path.dirname(os.path.abspath(__file__));T=os.path.dirname(H);S=512;rg=np.random.default_rng(7)
def L(n,k):
    im=Image.open(f'{T}/{n}/{k}.webp').convert('RGB');return np.asarray(im.resize((S,S),Image.LANCZOS),np.float32)/255
def neutral(c,mean=.80,sat=0.,con=1.):   # tintable: grey, fixed mean
    g=c.mean(2,keepdims=True);q=g*(1-sat)+c*sat*(g.mean()/np.maximum(c.mean((0,1)),1e-3));return np.clip((q/q.mean()-1)*con+1,0,1.24)*mean
def pack(n,rough=None):
    N=L(n,'normal');O=L(n,'orm');r=O[...,1] if rough is None else np.clip(O[...,1]-O[...,1].mean()+rough,0,1);return np.dstack([N[...,0],N[...,1],r])
def fbm(c,oct=5,sx=1,sy=1,seed=0):       # tiling value noise
    r=np.random.default_rng(seed);a=np.zeros((S,S),np.float32);amp=1
    for o in range(oct):
        nx,ny=max(1,c*sx*2**o),max(1,c*sy*2**o)
        if max(nx,ny)>S:break
        g=r.random((ny,nx),np.float32);g=np.pad(g,2,mode='wrap')
        im=Image.fromarray(g).resize((int(S/nx*(nx+4)),int(S/ny*(ny+4))),Image.BICUBIC);x0,y0=int(S/nx*2),int(S/ny*2)
        a+=amp*np.asarray(im)[y0:y0+S,x0:x0+S];amp*=.55
    a-=a.min();return a/a.max()
def nfromh(h,k):
    dx=(np.roll(h,-1,1)-np.roll(h,1,1))*k;dy=(np.roll(h,-1,0)-np.roll(h,1,0))*k;l=np.sqrt(dx*dx+dy*dy+1);return -dx/l*.5+.5,dy/l*.5+.5
C=[];N=[]
def add(c,n):C.append(np.clip(c,0,1));N.append(np.clip(n,0,1))
f=fbm(32,4,seed=1);w=L('plaster_yellow','color')
# 0 painted plaster: roller texture, faint blotches
b=neutral(L('plaster','color'),.80,0,1.3)*(.95+.10*fbm(4,5,seed=2)[...,None])*(.97+.06*f[...,None]);nx,ny=nfromh(fbm(48,3,seed=3)*.6+fbm(8,3,seed=4)*.6,5);add(b,np.dstack([nx,ny,.86+.1*f]))
# 1 weathered plaster (photo), colour kept a little
add(neutral(w,.72,.55,1.05),np.dstack([*nfromh(w.mean(2),1.6),np.clip(.95-.15*w.mean(2),0,1)]))
# 2 concrete render
add(neutral(L('concrete','color'),.78,0,.8)*(.86+.28*fbm(3,5,seed=5)[...,None]),pack('concrete',.9))
add(L('brick','color'),pack('brick'))                                   # 3 brick
add(neutral(L('tile_wall','color'),.80,0,1.0),pack('tile_wall',.28))     # 4 glazed tile
# 5 granite slabs 0.6 m (tile = 1.2 m)
g=np.clip(.62+.5*(rg.random((S,S))-.5)+.22*(fbm(64,2,seed=6)-.5),0,1);im=np.asarray(Image.fromarray((g*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(.7)),np.float32)/255;yy,xx=np.mgrid[0:S,0:S]
j=((xx%256<3)|(yy%256<3));sl=np.repeat(np.repeat(np.array([[1,.94],[.96,1.03]],np.float32),256,0),256,1);im=im*sl;im[j]*=.45;h=np.where(j,0.,1.)
add(np.dstack([im*1.02,im,im*.98])*1.2,np.dstack([*nfromh(h.astype(np.float32),1.5),np.where(j,.8,.22+.1*fbm(8,4,seed=8))]))
add(neutral(L('shutter','color'),.76,0,1.),pack('shutter',.5))           # 6 shutter
m=neutral(L('roof_metal','color'),.76,0,1.);ru=np.clip(fbm(4,6,sx=6,sy=1,seed=9)*2.4-1.45,0,1)[...,None];add(m*(1-ru)+np.array([.42,.24,.13])*ru*m*1.5,pack('roof_metal',.55)) # 7 corrugated + rust
add(neutral(L('wood_dark','color'),.70,0,.9),pack('wood_dark',.6))       # 8 wood
add(L('roof_tile','color')*np.array([.95,.95,1.05]),pack('roof_tile'))   # 9 roof tile
# 10 vent blocks 0.2 m, 5 per metre → 1 m tile, two classic patterns alternating by 0.5 m band; black = hole
K=4;B=Image.new('L',(S*K//2,S*K//2),255);d=ImageDraw.Draw(B);n=5;s=B.size[0]/n
for i in range(n):
    for k in range(n):
        x,y=i*s,k*s;e=s*.10;c=(x+s/2,y+s/2);a=s*.5-e
        for q in range(4):
            t=[(c[0]+np.cos(q*np.pi/2+u)*r,c[1]+np.sin(q*np.pi/2+u)*r) for u,r in((-.62,a*1.12),(0,a*.98),(.62,a*1.12),(.0,a*.30))];d.polygon([t[0],t[1],t[2],t[3]],fill=0)
B=np.asarray(B.resize((S,S),Image.LANCZOS),np.float32)/255;hb=np.asarray(Image.fromarray((B*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(2)),np.float32)/255;jj=((xx%(S/n)<2.5)|(yy%(S/n)<2.5))
v=B*(.82-.12*fbm(8,4,seed=11))*np.where(jj,.7,1)+(1-B)*.035;add(np.dstack([v,v*.99,v*.96]),np.dstack([*nfromh(hb,3.),np.full((S,S),.9,np.float32)]))
# 11 masks: R long vertical leaks, G blotchy mould, B fine drips
def streak(nx,seed,lo,hi):
    a=fbm(nx,4,sx=1,sy=1,seed=seed);col=np.random.default_rng(seed+50).random((1,nx*4),np.float32)
    v=np.asarray(Image.fromarray(np.repeat(col,8,0)).resize((S,S),Image.BICUBIC));b=fbm(3,5,sx=10,sy=1,seed=seed+9);return np.clip((v*.45+b*.55+.18*(a-.5)-lo)/(hi-lo),0,1)
w2=1-w.mean(2);w2=np.clip((w2-w2.min())/(w2.max()-w2.min())*1.5-.18,0,1)
add(np.dstack([streak(16,21,.42,.80),w2,streak(48,22,.40,.75)]),np.dstack([np.full((S,S),.5)]*2+[np.full((S,S),.9)]).astype(np.float32))
for A,fn,q in((C,'color',88),(N,'nrm',90)):
    if fn=='nrm':A=[np.asarray(Image.fromarray((x*255+.5).astype(np.uint8)).resize((256,256),Image.BOX),np.float32)/255 for x in A]
    Image.fromarray((np.vstack(A)*255+.5).astype(np.uint8)).save(f'{H}/{fn}.webp',quality=q,method=5)
print(len(C),[os.path.getsize(f'{H}/{f}.webp')//1024 for f in('color','nrm')])
P=Image.new('RGB',(256*12,512))
for i,(a,b) in enumerate(zip(C,N)):
    P.paste(Image.fromarray((a*255).astype(np.uint8)).resize((256,256)),(i*256,0));P.paste(Image.fromarray((b*255).astype(np.uint8)).resize((256,256)),(i*256,256))
P.resize((1536,256)).save('/tmp/layers.jpg')

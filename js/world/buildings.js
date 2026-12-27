// Buildings: facade walls (shader materials.facade()), roofs, and near-field street details (signs, awnings, balconies, tanks…).
import {area2,clean,hash2,rng,triangulate,centroid,offset} from './util.js';
import {isRoadCode,S} from './ground.js';
import {landmark,markLandmarks} from './landmarks.js';
import {DET,signCell,signCellV,SIGN_H,SIGN_V} from './textures.js';
export const BASE=.15;
const ST={shophouse:[0,2,3.6],house:[0,2,3.6],apartment:[1,3.2,3.3],office:[2,1.6,3.8],villa:[3,3,3.5],school:[5,3.6,3.7],mall:[6,4,5]};
const CREAM=[0xe9e2d0,0xd9d2c4,0xf0ece2,0xcfc8ba,0xe6d9b8,0xd7dcd6],ROOFS=[0x8d8a83,0x9b968c,0x7c7a75,0xa39c8f],TILE=[0x9c4a30,0x8a3e2a,0xa9583a],METAL=[0x6f8791,0x8b4a3c,0x4f7a63,0x9aa0a2,0x5a7795];
const pick=(a,r)=>a[Math.floor(r()*a.length)];
/** wall frame: origin = left end seen from outside, t = right, n = outward */
const frame=(a,b)=>{const l=Math.hypot(b[0]-a[0],b[1]-a[1])||1,tx=(b[0]-a[0])/l,tz=(b[1]-a[1])/l;return{x:a[0],z:a[1],tx,tz,nx:-tz,nz:tx,l}};
const P=(F,u,v,d)=>[F.x+F.tx*u+F.nx*d,BASE+v,F.z+F.tz*u+F.nz*d];
const face=(G,F,u0,u1,v0,v1,d,c)=>G.quad(P(F,u0,v0,d),P(F,u1,v0,d),P(F,u1,v1,d),P(F,u0,v1,d),c[0],c[1],c[2],c[3]);
const W=DET.white;
// box attached to a wall frame; `front` = atlas cell for its front face
export function fbox(G,F,u0,u1,v0,v1,d0,d1,front=W,sides=W){const a=P(F,u0,v0,d0),b=P(F,u1,v0,d0),c=P(F,u1,v0,d1),d=P(F,u0,v0,d1),e=P(F,u0,v1,d0),f=P(F,u1,v1,d0),g=P(F,u1,v1,d1),h=P(F,u0,v1,d1),q=(p0,p1,p2,p3,k)=>G.quad(p0,p1,p2,p3,k[0],k[1],k[2],k[3]);q(d,c,g,h,front);q(c,b,f,g,sides);q(a,d,h,e,sides);q(h,g,f,e,W);q(a,b,c,d,W)}
const DO={col:true};

export function*buildBuildings(c){const {map,ras,b:B,d:D}=c;let n=0;markLandmarks(map);
for(const bl of map.buildings||[]){if(++n%60===0)yield n/map.buildings.length;let p=clean(bl.poly||[],.05);if(p.length<3)continue;if(area2(p)<0)p.reverse();const A=area2(p);if(A<4)continue;
const [cx,cz]=centroid(p),seed=hash2(cx,cz),R=rng(1+Math.floor(seed*1e6)),[style,bayN,stN]=ST[bl.kind]||ST.shophouse;const h=Math.max(3,bl.h||7),fl=Math.max(1,Math.round(h/stN)),st=h/fl;c.col.poly(p,'building');if(bl._lm&&landmark(c,bl))continue;
const G=B.get(cx,cz,'facade',{bld:true}),V=B.get(cx,cz,'vc',DO),sd=Math.min(.998,seed);
// edges: which ones face a street
const E=[];let best=-1,bd=99;const fy=bl.front?[-Math.sin(bl.front[2]),-Math.cos(bl.front[2])]:null;
for(let i=0;i<p.length;i++){const a=p[(i+1)%p.length],b=p[i],F=frame(a,b);if(F.l<.05)continue;let dist=99;const mx=(a[0]+b[0])/2,mz=(a[1]+b[1])/2;for(let k=.5;k<16;k+=1)if(isRoadCode(ras.get(mx+F.nx*k,mz+F.nz*k))){dist=k;break}const al=fy?F.nx*fy[0]+F.nz*fy[1]:0;F.d=dist;F.front=dist<14&&F.l>1.8&&(!fy||al>.6||dist<5);F.al=al;F.party=ras.get(mx+F.nx*.7,mz+F.nz*.7)===S.BLD;const sc=dist-F.l*.15-(fy?al*8:0);if(sc<bd){bd=sc;best=E.length}E.push(F)}
if(best>=0&&E[best].d<30)E[best].front=true;
const row=style===0,quad4=p.length===4&&row,mf=E[best];
let bodyFl=fl,setb=0;if(quad4&&fl>=3&&mf&&mf.d<30&&R()<.42){setb=1.6+R()*1.6;bodyFl=fl-1}
const wall=(F,u0,u1,f0,f1,sty,d=0)=>{const l=u1-u0,bays=Math.max(1,Math.round(l/bayN)),bay=l/bays;G.bld(fl+sd,sty,bay,st);const v0=f0*st,v1=f1*st;G.quad(P(F,u0,v0,d),P(F,u1,v0,d),P(F,u1,v1,d),P(F,u0,v1,d),0,v0,l,v1)};
for(const F of E){const party=row&&!F.front;const s=party?(F.party?4:R()<(F.al<-.6||F.l>9?.85:.4)?.5:4):F.front?style:style===1||style===6?style+.5:style;F.shop=row&&F.front&&R()<.78&&F===mf||(row&&F.front&&F.d<8);F.sty=party?s:row&&!F.shop?.5:s;wall(F,0,F.l,0,bodyFl,F.sty);
if(party||style>=1)V.color(0x6f6a62);if(F.d<20&&F.l>1)fbox(V,F,-.02,F.l+.02,0,.32,0,.035)}
const roofY=BASE+bodyFl*st;const inset=(q,k)=>offset(q,k,true);
// roof
const tris=(q,y,col)=>{let T;try{T=triangulate(q)}catch{return}V.color(col);for(const t of T)V.tri(q[t[0]],q[t[1]],q[t[2]],y,1,0)};
const pitched=(style===3||(row&&fl<=2&&R()<.45))&&p.length===4;
if(pitched)gable(V,p,roofY,R()<.5&&row?pick(METAL,R):pick(TILE,R),style===3?.5:.22,mf);
else{tris(p,roofY-.02,pick(ROOFS,R));// parapet
const ph=style===2?1.4:.9;V.color(pick(CREAM,R));for(const F of E){if(F.l<.6)continue;const v=bodyFl*st;const near=F.front||style>0;const pw=.14;V.quad(P(F,0,v,0),P(F,F.l,v,0),P(F,F.l,v+ph,0),P(F,0,v+ph,0));V.quad(P(F,F.l,v,-pw),P(F,0,v,-pw),P(F,0,v+ph,-pw),P(F,F.l,v+ph,-pw));V.quad(P(F,0,v+ph,0),P(F,F.l,v+ph,0),P(F,F.l,v+ph,-pw),P(F,0,v+ph,-pw));if(near&&F.l>2)fbox(V,F,-.03,F.l+.03,v-.12,v+.1,0,.12)}}
if(setb&&mf){// recessed top floor
const v=bodyFl*st,i=E.indexOf(mf),L=mf.l,depth=E[(i+1)%4]?.l||8;const dd=-setb,bk=-Math.min(depth-.2,setb+4+R()*6);const TF={x:P(mf,0,0,dd)[0],z:P(mf,0,0,dd)[2],tx:mf.tx,tz:mf.tz,nx:mf.nx,nz:mf.nz,l:L};wall(TF,0,L,bodyFl,fl,.5);const c0=[TF.x,TF.z],c1=[P(TF,L,0,0)[0],P(TF,L,0,0)[2]],e0=P(TF,0,0,bk-dd),e1=P(TF,L,0,bk-dd);const S1=frame([e0[0],e0[2]],c0),S2=frame(c1,[e1[0],e1[2]]),S3=frame([e1[0],e1[2]],[e0[0],e0[2]]);for(const s of[S1,S2,S3])wall(s,0,s.l,bodyFl,fl,4);V.color(pick(METAL,R));const y=fl*st;V.quad(P(TF,-.05,y+.05,setb*.8),P(TF,L+.05,y+.05,setb*.8),P(TF,L+.05,y+.45,bk-dd),P(TF,-.05,y+.45,bk-dd));V.quad(P(TF,L+.05,y+.02,setb*.8),P(TF,-.05,y+.02,setb*.8),P(TF,-.05,y+.42,bk-dd),P(TF,L+.05,y+.42,bk-dd))}
else if(row&&!pitched&&fl>=2&&R()<.6&&mf){// stair head at the back
const d0=-(4+R()*3),L=mf.l*.55;V.color(pick(CREAM,R));fbox(V,mf,.2,L,bodyFl*st,bodyFl*st+2.3,d0-3,d0)}
if(style>=1&&style!==3&&h>18){tower(V,p,E,h,fl,st,style,R)}
if(style===2||style===1||style===6){V.color(0x8a8780);const q=inset(p,3.5);if(area2(q)>10&&h>12){for(let i=0;i<q.length;i++){const F=frame(q[(i+1)%q.length],q[i]);V.quad(P(F,0,h,0),P(F,F.l,h,0),P(F,F.l,h+3,0),P(F,0,h+3,0))}tris(q,BASE+h+3,0x76736d)}}
if(row&&mf&&mf.d<30)front(c,D,mf,{R,fl,bodyFl,st,setb,pitched,roof:bodyFl*st,cx,cz,seed});
else if(E[best]&&E[best].d<30&&(style===1||style===6))for(const F of E)if(F.front&&F.l>8)podium(D.get(cx,cz,'det',DO),D.get(cx,cz,'sign',DO),F,R,st);
else if(style===3&&mf&&mf.d<24)fence(D.get(cx,cz,'det',DO),c,mf,p,R)}
}
function gable(V,p,y,col,rise,mf){// ridge parallel to the street front
let i=0;if(mf){let b=9;for(let k=0;k<4;k++){const a=p[(k+1)%4],q=p[k],F=frame(a,q),d=1-(F.nx*mf.nx+F.nz*mf.nz);if(d<b){b=d;i=k}}}
const a=p[(i+1)%4],b=p[i],c=p[(i+3)%4],d=p[(i+2)%4];const dep=Math.hypot(d[0]-a[0],d[1]-a[1]),r=dep*rise;const mid=(u,v)=>[(u[0]+v[0])/2,(u[1]+v[1])/2],m0=mid(a,d),m1=mid(b,c),o=.35;const F=frame(a,b);const O=(q,s,k)=>[q[0]+F.tx*s*.15+F.nx*k*o,y-o*rise*1.6,q[1]+F.tz*s*.15+F.nz*k*o],T=(q,s)=>[q[0]+F.tx*s*.15,y+r,q[1]+F.tz*s*.15];
V.color(col);const A=O(a,-1,1),B=O(b,1,1),C=O(c,1,-1),D=O(d,-1,-1),M=T(m0,-1),N=T(m1,1);V.quad(A,B,N,M);V.quad(C,D,M,N);V.quad(B,A,M,N);V.quad(D,C,N,M);
V.color(0xcfc8ba);const g=(q,w,m)=>{const e=frame(q,w),i0=V.v(q[0],y,q[1],e.nx,0,e.nz,0,0);V.v(w[0],y,w[1],e.nx,0,e.nz,e.l,0);V.v(m[0],y+r,m[1],e.nx,0,e.nz,e.l/2,r);V.t(i0,i0+1,i0+2)};g(d,a,m0);g(b,c,m1)}
function tower(V,p,E,h,fl,st,style,R){const k=R();for(const F of E){if(F.l<7)continue;if(style===1){V.color(0xd8d4ca);const bay=6.4,n=Math.floor(F.l/bay);if(n<1)continue;const o=(F.l-n*bay)/2;for(let i=0;i<n;i++)if((i+(k*4|0))%2===0||n<3)for(let f=1;f<fl;f++)fbox(V,F,o+i*bay+1,o+i*bay+4.6,f*st-.12,f*st+.95,0,1.1)}
else{V.color(k<.5?0xb9bec2:0x5b6268);if(k<.6){const n=Math.max(1,Math.round(F.l/6.4));for(let i=0;i<=n;i++)fbox(V,F,Math.max(0,F.l*i/n-.2),Math.min(F.l,F.l*i/n+.2),0,h,0,.35)}else for(let f=1;f<=fl;f++)fbox(V,F,0,F.l,f*st-.18,f*st+.12,0,.3)}}}
function podium(G,S,F,R,st){G.color(0x7f858a);fbox(G,F,.3,F.l-.3,st*.9,st*.9+.22,0,2.2);const n=Math.floor(F.l/7);for(let i=0;i<n;i++)if(R()<.7){const u=1+i*7;S.color(0xffffff);fboxSign(S,G,F,u,u+4.4,st*.9+.25,st*.9+1.35,.12,signCell(Math.floor(R()*SIGN_H)))}}
const fboxSign=(S,G,F,u0,u1,v0,v1,d,cell)=>{G.color(0x55524d);fbox(G,F,u0,u1,v0,v1,0,d-.01);face(S,F,u0,u1,v0,v1,d,cell)};
function fence(G,c,F,p,R){const d=Math.min(3.5,Math.max(1.2,F.d-3.2));if(F.d<4.5)return;G.color(pick(CREAM,R));fbox(G,F,-.5,F.l*.55,0,.8,d,d+.18);G.color(0x3a3d40);face(G,F,-.5,F.l*.55,.8,1.9,d+.09,DET.rail0);face(G,F,F.l*.58,F.l+.5,0,2.1,d+.09,DET.rail1);const a=P(F,-.5,0,d),b=P(F,F.l+.5,0,d);c.col.seg(a[0],a[2],b[0],b[2],'building')}

/** the nhà ống street front */
function front(c,D,F,o){const {R,fl,bodyFl,st,setb,cx,cz}=o,L=F.l;if(L<1.5)return;const G=D.get(cx,cz,'det',DO),S=D.get(cx,cz,'sign',DO),near=F.d<16;const room=Math.max(.6,Math.min(2.4,F.d-.9));
const shop=F.shop;const top=shop?Math.min(st-.05,3.55):st;
if(near&&shop){S.color(0xffffff);const w=Math.min(L-.16,5.4),u=(L-w)/2,sh=Math.min(1.05,w/4),v0=top-sh+(R()<.4?.35:0);fboxSign(S,G,F,u,u+w,v0,v0+sh,.16+R()*.14,signCell(Math.floor(R()*SIGN_H)));o.sign=v0;
if(R()<.5){const kind=R(),d=Math.min(room,1.3+R()*1.1),vv=v0-.02,drop=.28+R()*.35,cell=kind<.55?[DET.aw0,DET.aw1,DET.aw2][Math.floor(R()*3)]:DET.corr;G.color(kind<.55?0xffffff:pick([0x7d95a0,0x4d7fa8,0x8a9a8e,0xa9b0b2],R));const u0=.05,u1=L-.05,a=P(F,u0,vv-drop,d),b=P(F,u1,vv-drop,d),e=P(F,u1,vv,.05),f=P(F,u0,vv,.05);G.quad(a,b,e,f,...cell);G.quad(b,a,f,e,...[cell[2],cell[1],cell[0],cell[3]]);if(kind<.55)G.quad(P(F,u0,vv-drop-.24,d+.01),P(F,u1,vv-drop-.24,d+.01),b,a,cell[0],cell[1],cell[2],cell[1]+(cell[3]-cell[1])*.2);G.color(0x73787a);if(d>1.6)for(const u of[u0+.06,u1-.06])G.tube(P(F,u,-.02,d-.06),P(F,u,vv-drop,d-.06),.025,.025,5)}}
if(near&&!shop){// residential gate
G.color(pick([0x3f5a4a,0x5a4636,0x8a9096,0x2f3b4a],R));const w=Math.min(L-.5,3.2),u=(L-w)/2;face(G,F,u,u+w,.02,2.65,.05,R()<.6?DET.gate:DET.shut);G.color(0xd5cfc0);fbox(G,F,u-.3,u+w+.3,2.75,2.87,0,.9)}
if(near&&shop&&R()<.33){// shutter half of the front
G.color(pick([0x9aa3a8,0x5f7f95,0x7f8f7a,0xb0a890],R));const w=Math.min(L*.5,2.4);const u=R()<.5?.15:L-.15-w;face(G,F,u,u+w,0,Math.min(2.55,(o.sign||2.6)-.02),.04,DET.shut)}
// balconies / grilles / AC units
const bt=R(),dep=.75+R()*.45,cell=pick([DET.rail0,DET.rail0,DET.rail1,DET.rail2],R),rc=pick([0x2e3134,0xe9e6df,0x5b4a3a,0x7d8388,0x34505a],R),slab=pick(CREAM,R),cage=R()<.16;
for(let f=1;f<bodyFl;f++){const v=f*st;if(bt<.72&&(bt<.55||f%2)){const u0=.12,u1=L-.12;G.color(slab);fbox(G,F,u0,u1,v-.16,v,0,dep);const rh=cage?st-.35:1;const rcell=cage?DET.cage:cell;G.color(rc);face(G,F,u0+.03,u1-.03,v,v+rh,dep-.04,rcell);for(const u of[u0+.04,u1-.04])G.quad(P(F,u,v,0),P(F,u,v,dep-.04),P(F,u,v+rh,dep-.04),P(F,u,v+rh,0),...rcell);if(!cage){G.color(rc);fbox(G,F,u0,u1,v+1,v+1.05,dep-.08,dep)}
if(R()<.42){G.color(0xffffff);const w=.9+R()*1.2,uu=u0+.2+R()*Math.max(0,L-w-.6),cl=pick([DET.bush,DET.flower,DET.fern,DET.flower],R);face(G,F,uu,Math.min(u1,uu+w),v+.35,v+1.35,dep+.03,cl)}if(R()<.2){G.color(0xffffff);const w=1.4;face(G,F,L*.3,Math.min(u1-.1,L*.3+w),v+1.25,v+2.05,dep-.2,DET.cloth)}}
if(R()<.5){G.color(0xffffff);const u=.25+R()*Math.max(.1,L-1.4),vv=v+(R()<.5?st-1.05:.35);fbox(G,F,u,u+.8,vv,vv+.56,.04,.36,DET.ac)}}
// blade sign
if(near&&shop&&fl>1&&R()<.4){const i=Math.floor(R()*SIGN_V),cl=signCellV(i),u=R()<.5?.25:L-.25,v=st+.35,H=1.7+R()*.7,w=H*.62,d0=.18;S.color(0xffffff);G.color(0x4c4a47);const q=(s)=>{const uu=u+s*.08,a=P(F,uu,v,s>0?d0+w:d0),b=P(F,uu,v,s>0?d0:d0+w),e=P(F,uu,v+H,s>0?d0:d0+w),f=P(F,uu,v+H,s>0?d0+w:d0);S.quad(a,b,e,f,...cl)};q(1);q(-1);fbox(G,F,u-.075,u+.075,v-.03,v+H+.03,d0-.02,d0+w+.02);fbox(G,F,u-.02,u+.02,v+.2,v+.24,0,d0);fbox(G,F,u-.02,u+.02,v+H-.3,v+H-.26,0,d0)}
// national flag on a slanted pole
if(near&&fl>1&&R()<.13){const u=R()<.5?.35:L-.35,y=st+1.1;G.color(0xcfd2d2);G.tube(P(F,u,y,.05),P(F,u,y+1.5,1.15),.018,.014,5);G.color(0xffffff);G.quad(P(F,u,y+.62,.52),P(F,u+.04,y+.35,1.18),P(F,u,y+1.48,1.13),P(F,u,y+1.12,.86),...DET.flag)}
// electricity meters & drain pipe
if(near&&R()<.55){G.color(0xffffff);fbox(G,F,.12,.62,2.0,2.45,0,.16,DET.meter)}
if(R()<.7){G.color(0xb9b2a4);const u=R()<.5?.05:L-.05;G.tube(P(F,u,0,.06),P(F,u,o.roof,.06),.045,.045,5)}
// roof: steel water tank, canopy, plants
if(!o.pitched){const v=o.roof;if(R()<.62){const r=.42+R()*.18,l=.8+R()*.5,u=L*.5,d=setb?-(setb+2.5):-(1.5+R()*3),y=(setb?fl*st+.4:v)+.95;G.color(0xc9d0d4);const a=P(F,u-l,y+r,d),b=P(F,u+l,y+r,d);G.tube(a,b,r,r,12,true);G.tube(b,a,r,r,12,true);G.color(0x6c7073);for(const s of[-1,1])fbox(G,F,u+s*l*.6-.04,u+s*l*.6+.04,y-.95,y+.1,d-r*.8,d+r*.8)}
if(!setb&&R()<.3){G.color(pick(METAL,R));const d=-.1,b=-3.5,y=v+2.5,q=[P(F,.1,y,d),P(F,L-.1,y,d),P(F,L-.1,y+.5,b),P(F,.1,y+.5,b)];G.quad(...q,...DET.corr);G.quad(q[1],q[0],q[3],q[2],...DET.corr);G.color(0x73787a);for(const u of[.15,L-.15])G.tube(P(F,u,v,d-.05),P(F,u,y,d-.05),.03,.03,5)}
if(R()<.4){G.color(0xffffff);face(G,F,.2,Math.min(L-.2,2.8),v+.75,v+1.7,-.2,pick([DET.bush,DET.flower,DET.fern],R))}}}

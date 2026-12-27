// buildings.js — footprints → façade grammar → walls (shader-drawn LOD1/2) + records for the LOD0 kit (kit.js). District 7 content.
// Wall cells and 3D pieces read the same CellStore entries, so both LODs share bays, floors, openings, colours and signs.
import {area2,clean,hash2,rng,triangulate,centroid,offset} from './util.js';
import {isRoadCode,S} from './ground.js';
import {markLandmarks} from './landmarks.js';
import {CellStore,CF,LAYER as T,OP,opening,cellSeed,shutAtNight,facadePatch,loadFacadeTextures} from '../render/facade.js';
import {U} from '../render/shared.js';
import {Kit} from './kit.js';
import {RoadNames,zoneOf,isMain,rowHouse,block,design,resetSigns} from './kit_grammar.js';
export const BASE=.15;
const STY={shophouse:0,house:0,villa:0,apartment:1,office:2,school:5,mall:6};
const pick=(a,r)=>a[Math.floor(r()*a.length)];
/** wall frame: origin = left end seen from outside, t = right, n = outward */
const frame=(a,b)=>{const l=Math.hypot(b[0]-a[0],b[1]-a[1])||1,tx=(b[0]-a[0])/l,tz=(b[1]-a[1])/l;return{x:a[0],z:a[1],tx,tz,nx:-tz,nz:tx,l}};
const P=(F,u,v,d)=>[F.x+F.tx*u+F.nx*d,BASE+v,F.z+F.tz*u+F.nz*d];
const shift=(F,d,l=F.l)=>({x:F.x+F.nx*d,z:F.z+F.nz*d,tx:F.tx,tz:F.tz,nx:F.nx,nz:F.nz,l});
const tx=(G,l,hex,tile=2.6)=>G.bld(l,7,hex,tile);
function sbox(G,F,u0,u1,v0,v1,d0,d1,back=false,bottom=true){const a=P(F,u0,v0,d0),b=P(F,u1,v0,d0),c=P(F,u1,v0,d1),d=P(F,u0,v0,d1),e=P(F,u0,v1,d0),f=P(F,u1,v1,d0),g=P(F,u1,v1,d1),h=P(F,u0,v1,d1);G.quad(d,c,g,h);G.quad(c,b,f,g);G.quad(a,d,h,e);G.quad(h,g,f,e);if(bottom)G.quad(a,b,c,d);if(back)G.quad(b,a,e,f)}
// blade sign that belongs to each fascia sign
const BLADE={0:0,1:1,3:3,5:8,6:5,8:14,9:12,12:1,13:14,14:6,16:4,18:13,20:10,21:2,25:10,29:9,32:17,33:16,34:18,35:18,36:19,37:20,40:22,42:21,45:18,47:23};
const mute=c=>{const r=c>>16&255,g=c>>8&255,b=c&255,l=r*.3+g*.5+b*.2,q=v=>Math.round(l+(v-l)*.62);return q(r)<<16|q(g)<<8|q(b)};
const ROOFC=[0x9a968e,0xa8a399,0x87847d,0xb0aa9e],TILEC=[0xb0603e,0x9c4a30,0xa65238],METAL=[0x8aa0aa,0xa35a48,0x6a9079,0xaab0b2,0x7590ae,0xb7b2a6];

export function*buildBuildings(c){const{map,ras,b:B,d:Dc}=c,M=c.ctx.materials,cells=new CellStore(),list=map.buildings||[];
if(M?.facade)for(const v of[false,true]){const m=M.facade({vertexColors:v});if(m.onBeforeCompile!==facadePatch){m.onBeforeCompile=facadePatch;m.customProgramCacheKey=()=>'lx-facade2'+v}}
const q=c.ctx.settings?.get?.('quality')||'high',kit=c.kit=new Kit(c.ctx,c.group,q);hook(c,kit);markLandmarks(map);resetSigns();const names=new RoadNames(map.roads);let n=0;
let texDone=false;loadFacadeTextures().then(()=>{texDone=true});
for(const bl of list){if(++n%60===0)yield n/list.length*.95;let p=clean(bl.poly||[],.05);if(p.length<3)continue;if(area2(p)<0)p.reverse();const A=area2(p);if(A<4)continue;const lm=bl._lm,kind=lm?.kind||bl.kind;c.col.poly(p,'building');
const[cx,cz]=centroid(p),seed=hash2(cx,cz),R=rng(1+Math.floor(seed*1e6)),style=STY[kind]??0,G=B.get(cx,cz,'facade',{bld:true});
const E=[];let best=-1,bd=99;const fy=bl.front?[-Math.sin(bl.front[2]),-Math.cos(bl.front[2])]:null;
for(let i=0;i<p.length;i++){const F=frame(p[(i+1)%p.length],p[i]);if(F.l<.05)continue;const mx=F.x+F.tx*F.l/2,mz=F.z+F.tz*F.l/2;let d=99;for(let k=.5;k<16;k+=1)if(isRoadCode(ras.get(mx+F.nx*k,mz+F.nz*k))){d=k;break}F.al=fy?F.nx*fy[0]+F.nz*fy[1]:0;F.d=d;F.party=ras.get(mx+F.nx*.7,mz+F.nz*.7)===S.BLD;F.front=d<14&&F.l>1.8&&(!fy||F.al>.6||d<5);const sc=d-F.l*.15-(fy?F.al*8:0);if(sc<bd){bd=sc;best=E.length}E.push(F)}
if(best<0)continue;const mf=E[best];if(mf.d<30)mf.front=true;const road=names.at(P(mf,mf.l/2,0,Math.min(mf.d,14))[0],P(mf,mf.l/2,0,Math.min(mf.d,14))[2]),rn=road?.name||'',zone=zoneOf(cx,cz,rn);
const h=Math.max(3.4,lm?.h||bl.h||7),ctx={c,G,cells,kit,p,E,mf,R,seed,sb:Math.floor(seed*251),h,zone,cx,cz,road,rn,lm,Dc};
if(style===0&&A<900&&p.length<=6)house(ctx);else big(ctx,style===0?(kind==='villa'?0:h>13?1:5)||5:style)}
for(let t0=performance.now();!texDone&&performance.now()-t0<9000;)yield .97;
U.uCells.value?.dispose?.();U.uCells.value=cells.texture();kit.cells=cells;kit.finalize();c.stats.cells=cells.n}

function hook(c,kit){const off=c.ctx.settings?.onChange?.('quality',v=>kit.setQuality(v)),end=()=>{off?.();kit.dispose()},eye=(dt)=>{const e=c.ctx.camera?.matrixWorld.elements;if(!e)return;const l=Math.hypot(e[8],e[10])||1;kit.update(dt||.016,e[12],e[13],e[14],-e[8]/l,-e[10]/l)};
if(Array.isArray(c.addons)){c.addons.push({update:eye,dispose:end});return}
const u=c.update,d=c.dispose;c.update=function(dt,p){u.call(c,dt,p);if(c.ready)eye(dt)};c.dispose=function(){end();return d.call(c)}} // city.js has no add-on list yet

/** coded wall quad: spec {fl,st,H,hdr,cells}; y0 = height of its foot above the pavement; draws up to H */
function wall(o,F,s,style,y0=0,off=null){const{G,cells,sb,seed}=o;const k=off??cells.wall({...s.hdr,sb},s.cells||[]);G.bld(s.fl+Math.min(.998,seed),style+16*(k+1),F.l,s.st);G.quad(P(F,0,y0,0),P(F,F.l,y0,0),P(F,F.l,y0+s.H,0),P(F,0,y0+s.H,0),0,0,F.l,s.H);return k}
const blank=(wall,layer,age,gh)=>({nG:1,nU:1,rows:1,flags:1,wall,wallL:layer,trim:wall,age,frame:0x888888,gh,ground:wall,groundL:layer});
function flat(G,q,y,l,col,tile=3){let t;try{t=triangulate(q)}catch{return}tx(G,l,col,tile);for(const k of t)G.tri(q[k[0]],q[k[1]],q[k[2]],BASE+y,1,0)}
function parapet(G,E,v,ph,wallC,wl,cap){const pw=.13;for(const F of E){if(F.l<.5)continue;tx(G,wl,wallC);G.quad(P(F,0,v,0),P(F,F.l,v,0),P(F,F.l,v+ph,0),P(F,0,v+ph,0));if(F.party)continue;G.quad(P(F,F.l,v,-pw),P(F,0,v,-pw),P(F,0,v+ph,-pw),P(F,F.l,v+ph,-pw));tx(G,2,cap);if(F.d<40)sbox(G,F,-.02,F.l+.02,v+ph,v+ph+.07,-pw-.03,.05);else G.quad(P(F,0,v+ph,0),P(F,F.l,v+ph,0),P(F,F.l,v+ph,-pw),P(F,0,v+ph,-pw))}}
/** hip or gable roof over a quad footprint, ridge parallel to edge F */
function pitched(G,p,y,F,rise,layer,col,hip,wallC,over=.45){const i=p.length===4?[0,1,2,3].reduce((b,k)=>{const f=frame(p[(k+1)%4],p[k]),d=1-(f.nx*F.nx+f.nz*F.nz);return d<b[1]?[k,d]:b},[0,9])[0]:0;const q=offset(p,-over,true),a=q[(i+1)%4],b=q[i],cc=q[(i+3)%4],d=q[(i+2)%4],mid=(u,v)=>[(u[0]+v[0])/2,(u[1]+v[1])/2];let m=mid(a,d),n=mid(b,cc);const dep=Math.hypot(d[0]-a[0],d[1]-a[1]),L=Math.hypot(b[0]-a[0],b[1]-a[1]),r=dep*rise,yy=BASE+y-.05;if(hip){const k=Math.min(.46,dep*.5/L);m=[m[0]+(n[0]-m[0])*k,m[1]+(n[1]-m[1])*k];n=[n[0]+(mid(a,d)[0]-n[0])*k,n[1]+(mid(a,d)[1]-n[1])*k]}
const V=(s,h)=>[s[0],yy+h,s[1]],A1=V(a,0),B1=V(b,0),C1=V(cc,0),D1=V(d,0),M1=V(m,r),N1=V(n,r),sl=Math.hypot(dep/2,r);const face=(...v)=>{const e=[v[1][0]-v[0][0],v[1][1]-v[0][1],v[1][2]-v[0][2]],l=Math.hypot(...e)||1;tx(G,layer,col,2.6);const t=v.length===3?[v[0],v[1],v[2],v[2]]:v;const g=[v[2][0]-v[0][0],v[2][1]-v[0][1],v[2][2]-v[0][2]];let nn=[e[1]*g[2]-e[2]*g[1],e[2]*g[0]-e[0]*g[2],e[0]*g[1]-e[1]*g[0]];const nl=Math.hypot(...nn)||1;nn=nn.map(x=>x/nl);const uv=w=>[(w[0]-v[0][0])*e[0]/l+(w[2]-v[0][2])*e[2]/l,w[1]>yy+.1?sl:0];const s0=t.map(w=>G.v(w[0],w[1],w[2],...nn,...uv(w)));G.t(s0[0],s0[1],s0[2]);if(v.length===4)G.t(s0[0],s0[2],s0[3])};
face(A1,B1,N1,M1);face(C1,D1,M1,N1);if(hip){face(B1,C1,N1);face(D1,A1,M1)}else{const g=(u,w,m2)=>{const e=frame(u,w);tx(G,0,wallC);const s0=[V(u,0),V(w,0),V(m2,r)].map((s,k)=>G.v(s[0]-e.nx*over*.9,s[1],s[2]-e.nz*over*.9,e.nx,0,e.nz,k*2,k===2?2:0));G.t(s0[0],s0[1],s0[2])};g(d,a,m);g(b,cc,n)}
const O=[[A1,B1],[B1,C1],[C1,D1],[D1,A1]];tx(G,2,0xe9e2d2,2.5);for(const[s,e]of O){const dn=w=>[w[0],w[1]-.16,w[2]];if(!hip&&(s===B1||s===D1))continue;G.quad(dn(s),dn(e),e,s)}G.quad([D1[0],D1[1]-.16,D1[2]],[C1[0],C1[1]-.16,C1[2]],[B1[0],B1[1]-.16,B1[2]],[A1[0],A1[1]-.16,A1[2]])}

// ───────────────────────── row houses
function house(o){const{c,G,p,E,mf,R,h,zone,cx,cz,rn,road,cells,Dc}=o,L=mf.l,quad=p.length===4;let fl=Math.max(1,Math.round((h-1)/3.4));const B=zone==='old'?R:rng(7+Math.floor(hash2(Math.round(cx/70)*7,Math.round(cz/70)*7)*1e6)+rn.length*131);
if(zone!=='old'&&zone!=='shop')fl=Math.min(3,Math.max(2,fl));if(zone==='shop')fl=Math.max(3,Math.min(5,3+Math.floor(B()*2.4)));
const has3d=mf.d<30,main=isMain(rn,road?.width||0),s=rowHouse({L,fl,zone,main,d:mf.d,R,B}),pmh=s.pmh;fl=s.fl;
// the top storey of many tube houses steps back behind a terrace
const setb=quad&&!pmh&&fl>=3&&mf.d<30&&R()<.45?1.5+R()*1.8:0,roofK=quad?(pmh?(zone==='shop'?(B()<.35?'hip':'flat'):'tile'):fl<=2&&R()<.42?(R()<.6?'metal':'tile'):'flat'):'flat';
const body=setb?{...s,fl:fl-1,H:s.gh+(fl-2)*s.st,hdr:{...s.hdr,rows:Math.max(1,fl-2)},cells:s.cells.slice(0,s.nG+Math.max(1,fl-2)*s.nU)}:s,Hb=body.H;
const raw=!pmh&&R()<.42,pw=pmh?s.wall:raw?0xb3ada3:s.wall,pl=pmh?0:raw?(R()<.16?T.brick:T.concrete):R()<.5?T.weathered:0;let bk=null;const side={fl:body.fl,st:s.st,H:Hb,hdr:blank(pw,pl,pmh?s.age*.8:Math.min(1,s.age+.25),s.gh)};
for(const F of E){if(F===mf){if(!has3d)body.hdr={...body.hdr,flags:body.hdr.flags|4};F.off=wall(o,F,body,0);continue}const back=!F.party&&F.d>=9&&F.l>2.6&&(F.al<-.6||F.l<(pmh?26:14)&&R()<(pmh?.75:.35));if(F.l>3&&F.front&&F.d<9||back){const t=rowHouse({L:F.l,fl:body.fl,zone,main:false,d:99,R,B});const q={...t,gh:s.gh,st:s.st,fl:body.fl,H:Hb,shop:false,bal:false,hdr:{...t.hdr,wall:s.wall,wallL:s.hdr.wallL===T.tile?0:s.hdr.wallL,trim:s.trim,gh:s.gh,ground:s.wall,groundL:0,frame:s.frame,rows:Math.max(1,body.fl-1),age:s.age,flags:has3d?0:4}};q.cells=t.cells.map((k,i)=>i<t.nG?[back?2:1,k[1],0,0]:[back?(i%3?2:0):k[0]===3||k[0]===5?1:k[0],k[1],k[2]&~(CF.BALC|CF.PLANT|CF.CLOTH),0]);F.off=wall(o,F,q,0);F.spec=q;continue}
bk=wall(o,F,side,0,0,bk)}
// roof
if(roofK==='tile'||roofK==='metal')pitched(G,p,Hb,mf,roofK==='tile'?.42:.2,roofK==='tile'?T.rooftile:T.corr,pick(roofK==='tile'?TILEC:METAL,B),pmh&&zone==='villa',pw);
else if(roofK==='hip'){flat(G,p,Hb,2,pick(ROOFC,R));pitched(G,p,Hb+.02,mf,.34,T.rooftile,pick(TILEC,B),true,pw,.3)}
else{flat(G,p,Hb-.02,2,pick(ROOFC,R));if(setb){const front=[mf],rest=E.filter(F=>F!==mf);parapet(G,rest,Hb,.45,pw,pl,0xb5b0a5);parapet(G,front,Hb,.22,s.wall,0,s.trim)}else parapet(G,E,Hb,.75+R()*.35,s.wall,0,s.trim)}
let TF=null,top=null;if(setb){const dep=E[(E.indexOf(mf)+1)%4]?.l||9,bkD=Math.min(dep-.25,setb+4+R()*6);TF=shift(mf,-setb);top={fl:1,st:s.st,H:s.st,gh:s.st,nG:L<3.3?1:2,nU:1,cells:L<3.3?[[3,R()*250|0,0,0]]:[[3,R()*250|0,0,0],[1,R()*250|0,0,0]],hdr:{...s.hdr,nG:L<3.3?1:2,nU:1,rows:1,flags:0,gh:s.st,ground:s.wall,groundL:0,signH:0}};TF.off=wall(o,TF,top,0,Hb);
const a=P(mf,0,0,-setb),b=P(mf,L,0,-setb),e=P(mf,0,0,-bkD),f=P(mf,L,0,-bkD),k=wall(o,frame([e[0],e[2]],[a[0],a[2]]),{...side,fl:1,H:s.st},0,Hb);wall(o,frame([b[0],b[2]],[f[0],f[2]]),{...side,fl:1,H:s.st},0,Hb,k);wall(o,frame([f[0],f[2]],[e[0],e[2]]),{...side,fl:1,H:s.st},0,Hb,k);
const y=Hb+s.st;tx(G,T.corr,pick(METAL,R),2.4);const o1=setb*(R()<.6?.75:.2);G.quad(P(TF,-.05,y+.03,o1),P(TF,L+.05,y+.03,o1),P(TF,L+.05,y+.5,-(bkD-setb)),P(TF,-.05,y+.5,-(bkD-setb)));tx(G,T.corr,0x9a9a96,2.4);G.quad(P(TF,L+.05,y,o1),P(TF,-.05,y,o1),P(TF,-.05,y+.47,-(bkD-setb)),P(TF,L+.05,y+.47,-(bkD-setb)))}
else if(roofK==='flat'&&!pmh&&fl>=2&&R()<.62){const d0=-(3.5+R()*3.5),w1=L*(.45+R()*.2);tx(G,0,s.wall);sbox(G,mf,.15,w1,Hb,Hb+2.35,d0-2.9,d0,true,false);tx(G,T.corr,pick(METAL,R),2.4);sbox(G,mf,0,w1+.3,Hb+2.35,Hb+2.42,d0-3.1,d0+.5,true)}
if(mf.d<30)o.kit.add({x:mf.x+mf.tx*L/2-mf.nx*3,z:mf.z+mf.tz*L/2-mf.nz*3,make:e=>houseKit(e,o,s,body,{setb,TF,top,Hb,roofK,main,L})});
if(pmh&&zone!=='shop'&&mf.d>5.2&&mf.d<30){const y=Math.min(4,mf.d-3);const a=P(mf,0,0,y),b=P(mf,L,0,y);c.col.seg(a[0],a[2],b[0],b[2],'building')}}

/** 3D units for all openings of a coded wall, read back from the cell store */
function openings(e,o,F,s,y0,maxFl=99,ua=-1e9,ub=1e9){const{cells,sb}=o,A=cells.a,off=F.off+7,L=F.l;for(let f=0;f<Math.min(s.fl,maxFl);f++){const g=f===0,n=g?s.hdr.nG:s.hdr.nU,bay=L/n,fh=g?s.gh:s.st,y=y0+(g?0:s.gh+(f-1)*s.st);for(let i=0;i<n;i++){if((i+.5)*bay<ua||(i+.5)*bay>=ub)continue;const k=(off+(g?i:s.hdr.nG+((f-1)%s.hdr.rows)*n+i))*4,t=A[k];if(!t)continue;const q=opening(t,bay,fh),fl=A[k+2],sd=cellSeed(A[k+1],i,f,sb),u=(i+.5)*bay,col=g?s.hdr.ground:s.hdr.wall;
e('o'+t,F,u-q.hw,y+q.y0,0,q.hw*2,q.y1-q.y0,q.dep,col,s.hdr.frame,s.hdr.trim,sd,t,OP[t][7]===1||OP[t][7]===7?A[k+3]:fl>>2&1,bay,fh);
if(fl&CF.GRILLE&&!g)e('grille',F,u-q.hw-.02,y+q.y0,0,q.hw*2+.04,q.y1-q.y0,.05,0,s.hdr.rail||0x2b2d2f,0,sd);if(fl&CF.HOOD&&!g)e('box',F,u-q.hw-.18,y+q.y1+.12,0,q.hw*2+.36,.07,.42,s.hdr.trim,0,0,sd,0,0,0,.6);
if(fl&CF.AC&&!g)e('ac',F,u+(fl&CF.ACR?1:-1)*Math.min(q.hw+.55,bay*.5-.5)-.41,y+.33,0,.82,.54,.34,0,0,0,sd)}}}

function houseKit(e,o,s,body,k){const{mf:F,seed,sb,zone}=o,R=rng(99+Math.floor(seed*9e5)),{L,setb,Hb,main}=k,pmh=s.pmh,A=o.cells.a,room=Math.max(.5,Math.min(2.5,F.d-.8)),J=()=>Math.floor(R()*251);openings(e,o,F,body,0);for(const w of o.E)if(w.spec)openings(e,o,w,w.spec,0);if(k.TF)openings(e,o,k.TF,k.top,Hb);
const bay=L/s.nG,sy=s.hdr.signY,sh=s.hdr.signH;
for(let i=0;i<s.nG;i++){const c=(F.off+7+i)*4,id=A[c+3],u=(i+.5)*bay;if(id){const sd=cellSeed(A[c+1],i,0,sb),w=Math.min(bay-.12,sh*4.4);e('signH',F,u-w/2,sy,0,w,sh,pmh?.12:.14+R()*.16,0,0,0,sd,id-1,sd%4&&A[c]!==12?1:0);
if(pmh){if(R()<.4)e('awF',F,u-bay/2+.1,sy-.02,.02,bay-.2,.32,Math.min(room,1.2),0,pick([0x7a2222,0x23483a,0x2a3f63,0x8a6a3a],R),0,J())}
else{const a=R();if(a<.34)e('awC',F,.04,sy-.02,.02,L-.08,.3+R()*.3,Math.min(room,1.2+R()*1.2),0,pick(METAL,R),0,J());else if(a<.56)e('awF',F,.05,sy-.02,.02,L-.1,.4+R()*.25,Math.min(room,1.2+R()),0,pick([0xa32b26,0x24568f,0x2a7046,0xb06a20],R),0,J());else if(a<.66)e('awC',F,.04,sy+sh+.35,.02,L-.08,.3,Math.min(room,1.5),0,pick(METAL,R),0,J());
if(R()<.5&&A[c]!==12&&!shutAtNight(sd,id))e('tube',F,u-.6,sy-.10,.25,1.2,.035,.05,0,0,0,J())}}}
const shopId=A[(F.off+7)*4+3]-1,vs=BLADE[shopId]??(!pmh&&R()<.35?pick([11,7,15,12],R):-1);
if(s.shop&&s.fl>1&&vs>=0&&R()<(pmh?.45:main?.70:.35)){const H=1.7+R()*1.0;e('signV',F,R()<.5?.18:L-.32,s.gh+.25+R()*.3,.28,.14,H,H/3,0,0,0,J(),vs,R()<.7&&A[(F.off+7)*4]!==12?1:0)}
if(s.shop&&!pmh&&main&&s.fl>2&&R()<.13){const w=L-.3;e('signH',F,.15,s.gh+s.st*1+.1,s.bal?s.railD:0,w,w/4,.12,0,0,0,cellSeed(A[(F.off+7)*4+1],0,0,sb),Math.max(0,shopId),1)}
if(s.shop&&!pmh&&R()<.4)e('poster',F,.06,1.2+R()*.7,.0,.8,.4,.02,0,0,0,J(),Math.floor(R()*10),0,0,.3);
// balconies
if(s.bal)for(let f=1;f<body.fl;f++){const y=s.gh+(f-1)*s.st,d=s.railD,cage=s.cage&&f<=2;e('b'+(cage?3:s.railT),F,.07,y,0,L-.14,cage?s.st-.22:1.02,d,s.wall,s.rail,s.trim,J(),0,0,0,.3+s.age*.5);
const c=(F.off+7+s.nG+((f-1)%body.hdr.rows)*s.nU)*4;let pl=0,cl=0;for(let i=0;i<s.nU;i++){pl|=A[c+i*4+2]&CF.PLANT;cl|=A[c+i*4+2]&CF.CLOTH}
if(pl){const n=1+Math.floor(R()*3);for(let i=0;i<n;i++){const w=.7+R()*.6,u=.2+R()*Math.max(.05,L-w-.4),t=R();if(t<.35)e('fern',F,u,y+.12+R()*.2,d-.06,w,.85,.16,0,0,0,J(),2);else{e('pot',F,u,y+.0,d-.34,w,.26,.22,0,pick([0x9a4e32,0x5c5a55,0xd8d4c8],R),0,J());e('plant',F,u-.08,y+.2,d-.52,w+.16,.75+R()*.6,.5,0,0,0,J(),t<.7?1:0)}}}
if(cl){const w=Math.min(1.5,L*.4);e('cloth',F,.3+R()*Math.max(.1,L-w-.6),y+1.25,d*.45,w,.95,.1,0,0,0,J(),3)}}
// services
if(!pmh){e('pipe',F,R()<.5?.03:L-.12,0,0,.09,Hb+.2,.09,0,pick([0xb9b2a4,0xd9d5ca,0x8b8a86],R),0,J());if(R()<.55)e('meter',F,R()<.5?.14:L-.66,1.95,0,.5,.44,.15,0,0,0,J())}
if(R()<(pmh?.06:.12)&&s.fl>1)e('flag',F,R()<.5?.3:L-.3,s.gh+.35,s.bal?s.railD:.02,1,1,1,0,0,0,J());
if(!pmh&&s.fl>1&&R()<.35)e('box',F,0,s.gh-.12,0,L,.14,.12,s.trim,0,0,J(),0,0,0,.8);
if(pmh&&zone==='shop'){e('box',F,0,sy+sh+.06,0,L,.16,.85,s.trim,0,0,J(),0,0,0,.4);for(const u of[0,L-.28])e('boxC',F,u,0,0,.28,s.gh-.1,.16,s.hdr.ground,0,0,J(),0,0,5,.2)}
// roof life
const top=setb?Hb+s.st+.45:Hb;if(k.roofK==='flat'){if(R()<(pmh?.35:.72)){const w=1.45+R()*.6,h=.95+R()*.2,d=setb?-(setb+2.6):-(1.3+R()*3.4),u=.3+R()*Math.max(.05,L-w-.6);R()<.72?e('tank',F,u,top+.9,d-h,w,h,h,0,0,0,J()):e('tankV',F,u,top+.7,d-1.1,1.1,1.4,1.1,0,0,0,J())}
if(!pmh&&!setb&&R()<.25)e('awC',F,.1,top+2.75,-3.2,L-.2,.35,3.1,0,pick(METAL,R),0,J());
if(R()<.5)for(let i=0;i<2;i++){const w=.7+R()*.8;e('plant',F,.2+R()*Math.max(.05,L-w-.4),top+(setb?-s.st-.45:.0)+.25,-.75,w,1+R()*.7,.6,0,0,0,J(),R()<.4?1:0)}
if(setb&&R()<.5)e('rail',F,.05,Hb+.28,-.09,L-.1,.75,.05,0,s.rail,0,J())}
// garden wall of the townhouse estates
if(pmh&&zone!=='shop'&&F.d>5.2){const y=Math.min(4,F.d-3),B=rng(5+Math.floor(hash2(Math.round(o.cx/70)*7,Math.round(o.cz/70)*7)*1e5)),gw=Math.min(3.1,L*.52),rc=s.rail,mc=s.wall,lo=B()<.6;
for(const u of[-.02,L-gw-.32,L-.3]){e('box',F,u,0,y-.16,.32,2.05,.32,mc,0,0,J(),0,0,0,.6);e('box',F,u-.05,2.05,y-.21,.42,.09,.42,s.trim,0,0,J(),0,0,0,.6)}
const w=L-gw-.62;if(w>.4){e('box',F,.3,0,y-.09,w,lo?.75:1.5,.18,mc,0,0,J(),0,0,0,.7);if(lo)e('rail',F,.3,.75,y-.03,w,1.05,.05,0,rc,0,J());else e('box',F,.28,1.5,y-.12,w+.04,.06,.24,s.trim,0,0,J());if(R()<.75)for(let i=0;i<Math.ceil(w/1.4);i++)e('plant',F,.3+i*1.3,.1,y-1.0,1.5,1.5+R()*.8,.8,0,0,0,J(),R()<.4?1:0)}
e('rail',F,L-gw,.06,y-.03,gw-.3,1.75,.05,0,rc,0,J());e('mbox',F,L-gw,.06,y-.02,gw-.3,.75,.03,0,rc,0,J());if(R()<.6)e('box',F,-.08,0,0,.16,1.9,y,mc,0,0,J(),0,0,0,.8)}}

// ───────────────────────── apartments, offices, schools, malls: true footprint, repeating bays
function big(o,style){const{G,p,E,h,zone,lm,cx,cz,kit,seed,sb,mf}=o,B=rng(31+Math.floor(seed*8e5)),D=design(style,B,zone,h);D.accent=mute(D.accent);if(lm?.wall){D.wall=lm.wall;D.accent=mute(lm.accent||D.accent)}const stn=[0,3.3,3.8,0,0,3.7,5.4][style],fl=Math.max(1,Math.round((h-D.gh)/stn)+1),fronts=[];let H=h,st=stn;
for(const F of E){if(F.l<.3)continue;const shops=style!==5&&(F.front||F.d<30)&&F.l>6;const s=block({L:F.l,fl,H:h,style:F.l<2.2?4:style,B,design:D,shops,name:lm});if(F.l<2.2){s.cells=[];s.hdr={...s.hdr,flags:1};s.fl=fl}H=s.H;st=s.st;const k3=F.l>=2.2&&(F.d<40||h<40);if(!k3)s.hdr.flags|=4;F.off=wall(o,F,s,style);F.s=s;if(k3)fronts.push([F,s,shops])}
const accent=D.accent,ex=E.filter(F=>F.l>5);
if(D.roof==='hip'&&p.length===4)pitched(G,p,H,mf,.3,T.rooftile,pick(TILEC,B),true,D.wall,.7);
else{flat(G,p,H-.02,2,0x96928a);parapet(G,E,H,style===2?1.5:1.1,D.wall,D.layer,D.trim);const q=offset(p,Math.min(4,Math.sqrt(area2(p))*.18),true);if(area2(q)>14&&h>11&&p.length<14){tx(G,2,0xb4afa5);for(let i=0;i<q.length;i++){const F=frame(q[(i+1)%q.length],q[i]);G.quad(P(F,0,H,0),P(F,F.l,H,0),P(F,F.l,H+3,0),P(F,0,H+3,0))}flat(G,q,H+3,2,0x8c887f)}}
if(style===1){tx(G,0,accent,3);for(const F of ex){const n=Math.max(1,Math.round(F.l/14));for(let i=0;i<=n;i++){const u=Math.max(0,Math.min(F.l-.9,F.l*i/n-.45));sbox(G,F,u,u+.9,0,H+.6,0,.32)}}tx(G,2,D.trim);if(fl>5)for(const F of ex)for(let f=1;f<fl;f+=1)if(f%(fl>14?2:1)===0){const y=D.gh+(f-1)*st;sbox(G,F,.9,F.l-.9,y-.14,y+.05,0,.24)}}
if(style===2&&h>14){tx(G,2,accent);for(const F of ex)if(D.fin==='v'){const n=Math.max(1,Math.round(F.l/4.8));for(let i=0;i<=n;i++){const u=Math.max(0,Math.min(F.l-.25,F.l*i/n-.12));sbox(G,F,u,u+.25,D.gh,H,0,.45)}}else if(D.fin==='h')for(let f=1;f<=fl;f++){const y=D.gh+(f-1)*st;sbox(G,F,0,F.l,y-.2,y+.12,0,.5)}}
if(style===6)for(const F of ex){if(F.l<14)continue;const n=Math.max(2,Math.round(F.l/18));for(let i=0;i<n;i++){const k=B(),u=F.l*(i+.12)/n,w=F.l*.72/n,y0=D.gh+.6,y1=H-(k<.5?.6:st*.7);tx(G,k<.55?0:T.granite,k<.33?accent:k<.7?0xe9e7e1:0xb7b9b8,3);sbox(G,F,u,u+w,y0,y1,0,.35+k*.9)}
tx(G,2,0xd9d9d6);sbox(G,F,0,F.l,D.gh-.25,D.gh+.1,0,F.front?3.2:.5)}
if(lm?.vault&&p.length<30)vault(G,p,H,lm.accent);
for(const[F,s,shops]of fronts){const n=Math.ceil(F.l/28);for(let q=0;q<n;q++){const ua=q?F.l*q/n:-1,ub=q<n-1?F.l*(q+1)/n:1e9,um=F.l*(q+.5)/n;
kit.add({x:F.x+F.tx*um,z:F.z+F.tz*um,make:e=>{const R=rng(77+Math.floor(seed*7e5)+q*131+Math.floor(F.l*10)),J=()=>Math.floor(R()*251),A=o.cells.a;{openings(e,o,F,s,0,24,ua,ub);if(style===5||!shops)return;const bay=F.l/s.nG,sy=s.hdr.signY,sh=s.hdr.signH;
for(let i=0;i<s.nG;i++){if((i+.5)*bay<ua||(i+.5)*bay>=ub)continue;const c=(F.off+7+i)*4,id=A[c+3],u=(i+.5)*bay;if(id){const sd=cellSeed(A[c+1],i,0,sb),w=Math.min(bay-.12,sh*4.4);e('signH',F,u-w/2,sy,.0,w,sh,.14,0,0,0,sd,id-1,sd%4&&A[c]!==12?1:0);if(style===1&&R()<.4)e('awF',F,u-bay*.44,sy-.02,.03,bay*.88,.34,1.3,0,pick([0x7a2222,0x23483a,0x2a3f63,0x8a6a3a],R),0,J());if(R()<.2)e('signV',F,u+bay*.5-.07,sy+.1,.2,.12,1.5,.5,0,0,0,J(),16+Math.floor(R()*8),1)}}
if(q&&style!==1)return;if(style===1){if(!q)e('box',F,0,sy+sh+.1,0,F.l,.2,1.5,D.trim,0,0,J(),0,0,0,.4);for(let i=0;i<=s.nG;i++)if(i*bay>=ua&&i*bay<ub)e('boxC',F,Math.max(0,Math.min(F.l-.5,i*bay-.25)),0,0,.5,sy+sh+.1,.42,D.ground,0,0,J(),0,0,5,.2)}
else if(style===6&&F.l>16)for(let i=0;i<Math.min(4,Math.floor(F.l/16));i++){if(R()<.35)continue;const w=6+R()*5;e('signH',F,F.l*(i+.5)/Math.min(4,Math.floor(F.l/16))-w/2,Math.min(H-w/4-.6,D.gh+1+R()*(H-D.gh)*.5),1.3,w,w/4,.25,0,0,0,J(),32+Math.floor(R()*16),1)}
else if(style===2)e('box',F,0,D.gh-.35,0,F.l,.25,2.2,0x8d9294,0,0,J(),0,0,0,.3)}}})}}}
/** low barrel roof over the bounding rectangle (halls, market) */
function vault(G,p,y,col){let L=0,F=null;for(let i=0;i<p.length;i++){const f=frame(p[(i+1)%p.length],p[i]);if(f.l>L){L=f.l;F=f}}let a=1e9,b=-1e9,d0=1e9,d1=-1e9;for(const q of p){const u=(q[0]-F.x)*F.tx+(q[1]-F.z)*F.tz,d=(q[0]-F.x)*F.nx+(q[1]-F.z)*F.nz;a=Math.min(a,u);b=Math.max(b,u);d0=Math.min(d0,d);d1=Math.max(d1,d)}const n=12,r=Math.min(9,(d1-d0)*.16);tx(G,T.corr,0xc6cbce,2.4);for(let i=0;i<n;i++){const f=k=>[d1+1-(d1-d0+2)*k/n,y+Math.sin(Math.PI*k/n)*r+.4],[x0,h0]=f(i),[x1,h1]=f(i+1);G.quad(P(F,a-1,h0,x0),P(F,b+1,h0,x0),P(F,b+1,h1,x1),P(F,a-1,h1,x1));G.quad(P(F,b+1,h0-.3,x0),P(F,a-1,h0-.3,x0),P(F,a-1,h1-.3,x1),P(F,b+1,h1-.3,x1))}}

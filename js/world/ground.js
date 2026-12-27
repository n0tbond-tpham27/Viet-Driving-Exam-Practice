// Ground: carriageways (y=0), kerbs, sidewalks (y=.15), medians, block interiors, water, markings, wear decals.
import {area2,clean,densify,normalsOf,offset,triangulate,polyLen,rng,hash2,cumLen,at} from './util.js';
export const S={NONE:0,ASPHALT:1,SIDEWALK:2,GRASS:3,CONCRETE:4,WATER:5,RAIL:6,PAINT:7,MEDIAN:8,BLD:9};
export const SURF=['concrete','asphalt','sidewalk','grass','concrete','water','rail','paint','concrete','concrete'];
const KH=.15,CELL2=2;
export const isRoadCode=v=>v===1||v===6||v===7;
const road=isRoadCode;
export function rasterize(c){const {map,ras}=c;
for(const w of map.water||[])ras.poly(w.poly,S.WATER);
for(const w of map.parks||[])ras.poly(w.poly,S.GRASS);
for(const r of map.roads){const n=normalsOf(r.pts),h=r.width/2;c.roadN.set(r.id,n);for(let i=1;i<r.pts.length;i++){const a=r.pts[i-1],b=r.pts[i],na=n[i-1],nb=n[i];ras.poly([[a[0]-na[0]*h,a[1]-na[1]*h],[b[0]-nb[0]*h,b[1]-nb[1]*h],[b[0]+nb[0]*h,b[1]+nb[1]*h],[a[0]+na[0]*h,a[1]+na[1]*h]],S.ASPHALT)}}
for(const j of map.junctions)if(j.poly?.length>2)ras.poly(j.poly,S.ASPHALT);
// road and junction outlines do not always meet: a one-cell gap between them would be a 15 cm kerb across the lane. Every lane is carriageway.
const open=new Uint8Array(256);open[S.NONE]=open[S.GRASS]=1;for(const l of map.lanes||[]){if(l.road==null&&l.junction==null)continue;const h=l.width/2-.1,P=l.pts;for(let i=1;i<P.length;i++){let[ax,az]=P[i-1],[bx,bz]=P[i];const d=Math.hypot(bx-ax,bz-az);if(d<.01)continue;const tx=(bx-ax)/d,tz=(bz-az)/d;ax-=tx*.4;az-=tz*.4;bx+=tx*.4;bz+=tz*.4;ras.poly([[ax-tz*h,az+tx*h],[bx-tz*h,bz+tx*h],[bx+tz*h,bz-tx*h],[ax+tz*h,az-tx*h]],S.ASPHALT,open)}}
for(const m of map.medians||[])if(m.poly?.length>2)ras.poly(m.poly,S.MEDIAN);
// coarse 8 m vegetation grid: open land without a building close by is grass
const b=map.bounds,nx=Math.ceil((b[2]-b[0])/8)+1,nz=Math.ceil((b[3]-b[1])/8)+1,near=new Uint8Array(nx*nz),m0=new Uint8Array(256);m0[0]=1;
for(const k of map.buildings||[]){ras.poly(k.poly,S.BLD,m0);const mg=/villa|apartment|office|school/.test(k.kind)?1:9;let x0=1e9,x1=-1e9,z0=1e9,z1=-1e9;for(const q of k.poly){x0=Math.min(x0,q[0]);x1=Math.max(x1,q[0]);z0=Math.min(z0,q[1]);z1=Math.max(z1,q[1])}const i0=Math.max(0,Math.floor((x0-mg-b[0])/8)),i1=Math.min(nx-1,Math.floor((x1+mg-b[0])/8)),j0=Math.max(0,Math.floor((z0-mg-b[1])/8)),j1=Math.min(nz-1,Math.floor((z1+mg-b[1])/8));for(let j=j0;j<=j1;j++)near.fill(1,j*nx+i0,j*nx+i1+1)}
c.veg=(x,z)=>{const i=Math.floor((x-b[0])/8),j=Math.floor((z-b[1])/8);return i>=0&&j>=0&&i<nx&&j<nz&&near[j*nx+i]===0};c.vegN=[nx,nz]}

/** kerb + pavement along an edge whose carriageway lies LEFT of travel. */
function edge(c,pts,closed,sw,paint){const {ras,g}=c;pts=densify(clean(pts),4,closed);if(closed)pts.push([...pts[0]]);const nn=normalsOf(pts);if(closed){const a=nn[0],b=nn[nn.length-1];const x=a[0]+b[0],z=a[1]+b[1],l=Math.hypot(x,z)||1;nn[0]=nn[nn.length-1]=[x/l,z/l]}
const isRoad=(p,n)=>{const l=Math.hypot(n[0],n[1])||1;return road(ras.get(p[0]+n[0]/l*.45,p[1]+n[1]/l*.45))};
const runs=[];let cur=null;let po=null;
for(let i=0;i<pts.length;i++){const o=!isRoad(pts[i],nn[i]);if(po!==null&&o!==po){const a=pts[i-1],b=pts[i];let lo=0,hi=1;const L=t=>[[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t],[nn[i-1][0]+(nn[i][0]-nn[i-1][0])*t,nn[i-1][1]+(nn[i][1]-nn[i-1][1])*t]];for(let k=0;k<6;k++){const m=(lo+hi)/2,q=L(m);if(!isRoad(q[0],q[1])===po)lo=m;else hi=m}const q=L((lo+hi)/2);if(o)cur={p:[q[0]],n:[q[1]]};else{cur.p.push(q[0]);cur.n.push(q[1]);runs.push(cur);cur=null}}if(o){cur=cur||{p:[],n:[]};cur.p.push(pts[i]);cur.n.push(nn[i])}po=o}
if(cur&&cur.p.length>1)runs.push(cur);
const P=(p,n,d,y)=>[p[0]+n[0]*d,y,p[1]+n[1]*d],q2=(p,n,d)=>[p[0]+n[0]*d,p[1]+n[1]*d],M=(p,q,t)=>[p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t];
const strip=(G,A,NA,B,NB,u0,u1)=>{const q=(d0,y0,d1,y1,v0,v1)=>G.quad(P(B,NB,d0,y0),P(A,NA,d0,y0),P(A,NA,d1,y1),P(B,NB,d1,y1),u1,v0,u0,v1);q(0,-.03,.012,KH-.035,0,.18);q(.012,KH-.035,.05,KH,.18,.24);q(.05,KH,.2,KH,.24,.4)};
for(const r of runs){const s=cumLen(r.p),L=s[s.length-1];if(L<.15)continue;
// pavement narrows where another carriageway lies behind it
const w=r.p.map((p,i)=>{const n=r.n[i];for(let k=.3;k<sw;k+=.4)if(road(ras.get(p[0]+n[0]*k,p[1]+n[1]*k)))return Math.max(.25,k-.45);return sw});
for(let i=1;i<r.p.length;i++){const a=r.p[i-1],b=r.p[i],na=r.n[i-1],nb=r.n[i],l=s[i]-s[i-1];if(l<.02)continue;const mx=(a[0]+b[0])/2,mz=(a[1]+b[1])/2;
if(paint){const k=Math.max(1,Math.round(l/.8)),G=g.get(mx,mz,'vc',{col:true});for(let j=0;j<k;j++){const t0=j/k,t1=(j+1)/k;G.color(paint[Math.floor((s[i-1]+l*(t0+t1)/2)/.8)&1]);strip(G,M(a,b,t0),M(na,nb,t0),M(a,b,t1),M(na,nb,t1),s[i-1]+l*t0,s[i-1]+l*t1)}}
else strip(g.get(mx,mz,'vc',{col:true}).color(STONE[Math.floor(hash2(mx,mz)*STONE.length)]),a,na,b,nb,s[i-1],s[i]);
const Qa=q2(a,na,.2),Qb=q2(b,nb,.2);ras.poly([a,b,Qb,Qa],S.SIDEWALK,c.maskNone);
if(sw>.25&&(w[i]>.25||w[i-1]>.25)){const Q=[Qa,Qb,q2(b,nb,w[i]),q2(a,na,w[i-1])];g.get(mx,mz,'sidewalk').flat(...Q,KH,c.cs,c.sn);ras.poly(Q,S.SIDEWALK,c.maskNone)}}}}
const STONE=[0xb3afa5,0xaaa69c,0xbab6ac,0xa5a199]; // pale granite / precast kerbs
const RW=[0xb9342c,0xe4e0d6],YB=[0xe0b020,0x26262a];
const safeTri=p=>{try{return triangulate(p)}catch{return[]}};
export function*buildGround(c){const {map,g,cs,sn}=c;c.maskNone=new Uint8Array(256);c.maskNone[0]=1;
let n=0;
for(const r of map.roads){const N=c.roadN.get(r.id),h=r.width/2,p=r.pts;if(p.length<2)continue;const mat=/residential|service|alley|living/.test(r.cls)||r.width<7?'asphalt_worn':'asphalt';for(let i=1;i<p.length;i++){const a=p[i-1],b=p[i],na=N[i-1],nb=N[i];g.get((a[0]+b[0])/2,(a[1]+b[1])/2,mat).flat([a[0]-na[0]*h,a[1]-na[1]*h],[b[0]-nb[0]*h,b[1]-nb[1]*h],[b[0]+nb[0]*h,b[1]+nb[1]*h],[a[0]+na[0]*h,a[1]+na[1]*h],0,cs,sn)}
const R=p.map((q,i)=>[q[0]+N[i][0]*h,q[1]+N[i][1]*h]),L=p.map((q,i)=>[q[0]-N[i][0]*h,q[1]-N[i][1]*h]).reverse(),sw=r.sidewalk||[2,2];
edge(c,R,false,Math.max(.8,sw[1]),null);edge(c,L,false,Math.max(.8,sw[0]),null);if(r.bridge)bridge(c,[R,L]);if(++n%40===0)yield}
for(const j of map.junctions){const p=clean(j.poly||[]);if(p.length<3)continue;const G=g.get(j.x,j.z,'asphalt');for(const t of safeTri(p))G.tri(p[t[0]],p[t[1]],p[t[2]],0,cs,sn);
const q=area2(p)>0?[...p].reverse():p;edge(c,q,true,3,hash2(j.x,j.z)<.4?RW:null);if(++n%40===0)yield}
for(const m of map.medians||[]){const p=clean(m.poly||[]);if(p.length<3)continue;if(area2(p)<0)p.reverse();const w=2*Math.abs(area2(p))/polyLen(p,true);m._w=w;edge(c,p,true,.2,hash2(p[0][0],p[0][1])<.65?RW:YB);const inn=offset(p,.18,true);if(area2(inn)>0){const G=g.get(p[0][0],p[0][1],w>1.1?'grass':'concrete');for(const t of safeTri(inn))G.tri(inn[t[0]],inn[t[1]],inn[t[2]],w>1.1?KH+.02:KH,cs,sn)}if(++n%40===0)yield}
const area=(polys,mat,y,rot)=>{for(const k of polys||[]){const p=clean(k.poly);if(p.length<3)continue;for(const t of safeTri(p)){const a=p[t[0]],b=p[t[1]],d=p[t[2]];g.get((a[0]+b[0]+d[0])/3,(a[1]+b[1]+d[1])/3,mat).tri(a,b,d,y,rot?cs:1,rot?sn:0)}}};
area(map.parks,'grass',KH-.004,true);area(map.water,'water',-.9,false);
for(const k of map.water||[]){const p=clean(k.poly);if(p.length<3)continue;
const q=densify(area2(p)<0?[...p].reverse():p,30,true);for(let i=0;i<q.length;i++){const a=q[i],b=q[(i+1)%q.length];g.get(a[0],a[1],'concrete').quad([b[0],-1.4,b[1]],[a[0],-1.4,a[1]],[a[0],KH,a[1]],[b[0],KH,b[1]])}}
yield;
yield*interior(c)}
function bridge(c,sides){for(const s of sides){const q=densify(s,2.4),N=normalsOf(q);for(let i=1;i<q.length;i++){const a=q[i-1],b=q[i];if(c.ras.get(a[0]+N[i][0]*6,a[1]+N[i][1]*6)!==S.WATER)continue;const o=1.5,A=[a[0]+N[i-1][0]*o,a[1]+N[i-1][1]*o],B=[b[0]+N[i][0]*o,b[1]+N[i][1]*o],G=c.g.get(a[0],a[1],'vc',{col:true});const yaw=Math.atan2(-(B[0]-A[0]),-(B[1]-A[1])),l=Math.hypot(B[0]-A[0],B[1]-A[1])/2,mx=(A[0]+B[0])/2,mz=(A[1]+B[1])/2;G.color(0x8d9299);G.box(mx,mz,1.05,1.13,.05,l,yaw,true);G.box(mx,mz,.55,.6,.03,l,yaw,true);G.box(A[0],A[1],.1,1.05,.06,.06,yaw);G.color(0xa9a59a);G.box(mx,mz,-.8,.18,.12,l,yaw,true);c.col.seg(A[0],A[1],B[0],B[1],'prop')}}}
// block interiors at .135 and an asphalt underlay at -.03 closing hairline gaps
function*interior(c){const {map,ras,g,cs,sn}=c,b=map.bounds,X0=b[0],Z0=b[1],nx=Math.ceil((b[2]-b[0])/CELL2),nz=Math.ceil((b[3]-b[1])/CELL2),row=new Uint8Array(nx),us=new Uint8Array(nx),pend=new Map();
// a 0.5 m cell needs filling when part of it is bare and none of it is road or water
const gap=(x,z)=>{let bare=false;for(let e=0;e<4;e++){const v=ras.get(x+.125+(e&1)*.25,z+.125+(e>>1)*.25);if(road(v)||v===5)return false;if(v===0||v===9)bare=true}return bare};
const rect=(mat,x0,x1,z0,z1,y)=>{while(x1-x0>1e-6){const e=Math.min(x1,(Math.floor(x0/128+1e-6)+1)*128);g.get((x0+e)/2,(z0+z1)/2,mat).flat([x0,z0],[e,z0],[e,z1],[x0,z1],y,cs,sn);x0=e}},emit=p=>rect(p.g?'grass':'concrete',p.x0,p.x1,p.z0,p.z1,KH-.015);
for(let j=0;j<nz;j++){const z=Z0+j*CELL2;for(let i=0;i<nx;i++){const x=X0+i*CELL2;let cov=0,rd=0,oth=0,wt=0;for(let k=0;k<16;k++){const v=ras.get(x+(k&3)*.5+.25,z+(k>>2)*.5+.25);if(road(v))rd++;else if(v===5)wt++;else if(v===0||v===9)oth++;else cov++}row[i]=rd+wt===0?(c.veg(x+1,z+1)?3:1):oth||cov?2:0;us[i]=rd?1:0}
let i=0;const seen=new Set();while(i<nx){if(row[i]&1){const kd=row[i];let e=i;while(e<nx&&row[e]===kd)e++;const k=i+':'+e+':'+kd,p=pend.get(k);if(p&&(z-p.z0)<96)p.z1=z+CELL2;else{if(p)emit(p);pend.set(k,{x0:X0+i*CELL2,x1:X0+e*CELL2,z0:z,z1:z+CELL2,g:kd===3})}seen.add(k);i=e}else{if(row[i]===2){const x=X0+i*CELL2,mt=us[i]?'sidewalk':c.veg(x+1,z+1)?'grass':'concrete';for(let q=0;q<4;q++){let s=-1;for(let k=0;k<=4;k++){const f=k<4&&gap(x+k*.5,z+q*.5);if(f){if(s<0)s=k}else if(s>=0){g.get(x,z,mt).flat([x+s*.5,z+q*.5],[x+k*.5,z+q*.5],[x+k*.5,z+q*.5+.5],[x+s*.5,z+q*.5+.5],KH-.015,cs,sn);s=-1}}}}i++}}
for(const[k,p]of pend)if(!seen.has(k)){emit(p);pend.delete(k)}
i=0;while(i<nx){if(us[i]){let e=i;while(e<nx&&us[e])e++;rect('asphalt',X0+i*CELL2,X0+e*CELL2,z,z+CELL2,-.03);i=e}else i++}
if(j%60===0)yield}
for(const p of pend.values())emit(p)}

// ───────── markings
const PY=.006;
function line(c,mat,pts,w,dash){const {g,cs,sn}=c,s=cumLen(pts),L=s[s.length-1],A={},B={},h=w/2;const put=(d0,d1)=>{const q=[];at(pts,s,d0,A);q.push([A.x,A.z]);for(let i=1;i<pts.length-1;i++)if(s[i]>d0+.05&&s[i]<d1-.05)q.push(pts[i]);at(pts,s,d1,B);q.push([B.x,B.z]);const n=normalsOf(q);for(let i=1;i<q.length;i++){const a=q[i-1],b=q[i],na=n[i-1],nb=n[i];g.get(a[0],a[1],mat).flat([a[0]-na[0]*h,a[1]-na[1]*h],[b[0]-nb[0]*h,b[1]-nb[1]*h],[b[0]+nb[0]*h,b[1]+nb[1]*h],[a[0]+na[0]*h,a[1]+na[1]*h],PY,cs,sn)}};
if(dash){const[on,off]=dash;for(let d=0;d<L-.3;d+=on+off)put(d,Math.min(L,d+on))}else put(0,L)}
function poly(c,mat,p,y=PY){const {g,cs,sn}=c,G=g.get(p[0][0],p[0][1],mat);for(const t of safeTri(p))G.tri(p[t[0]],p[t[1]],p[t[2]],y,cs,sn)}
const ARW={through:[[[-.09,0],[.09,0],[.09,3.1],[.3,3.1],[0,4.6],[-.3,3.1],[-.09,3.1]]],
right:[[[-.09,0],[.09,0],[.09,2.1],[.55,2.5],[.55,2],[1.05,2.95],[.55,3.7],[.55,3.05],[-.09,2.55]]],
uturn:[[[.45,0],[.63,0],[.63,3.2],[.4,3.7],[-.2,3.7],[-.43,3.2],[-.43,2.1],[-.68,2.1],[-.34,.9],[0,2.1],[-.25,2.1],[-.25,3.1],[-.12,3.4],[.32,3.4],[.45,3.1]]]};
ARW.left=ARW.right.map(p=>p.map(q=>[-q[0],q[1]]).reverse());
export function*buildMarkings(c){const {map,ras}=c;let n=0,zeb=false;const paintMask=new Uint8Array(256);paintMask[1]=1;
const zebra=(p,mat)=>{if(!p||p.length<4)return;const e=(a,b)=>[b[0]-a[0],b[1]-a[1]],l=v=>Math.hypot(v[0],v[1]),a=p[0];let u=e(p[0],p[1]),v=e(p[0],p[3]),v2=e(p[1],p[2]);if(l(u)<l(v)){const u0=u;u=v;v=u0;v2=e(p[3],p[2])}const L=l(u),k=Math.max(2,Math.floor(L)),st=L/k;for(let i=0;i<k;i++){const t0=(i+.28)*st/L,t1=t0+.45/L,Q=(t,o)=>[a[0]+u[0]*t+(v[0]+(v2[0]-v[0])*t)*o,a[1]+u[1]*t+(v[1]+(v2[1]-v[1])*t)*o];const q=[Q(t0,0),Q(t1,0),Q(t1,1),Q(t0,1)];c.g.get(q[0][0],q[0][1],mat).flat(...q,PY,c.cs,c.sn)}ras.poly(p,S.PAINT,paintMask)};
for(const m of map.markings||[]){if(++n%400===0)yield;const mat=m.color==='yellow'?'paint_yellow':'paint_white',ty=String(m.type);
if(ty==='zebra'||ty==='7.3'){zeb=true;zebra(m.poly||m.pts,mat);continue}
if(ty==='arrow'||ty.startsWith('9.')){const cy=Math.cos(m.yaw),sy=Math.sin(m.yaw);let ar=m.arrows||m.dirs||(m.dir?[m.dir]:['through']);if(typeof ar==='string')ar=ar.split(/[+,|]/);for(const a of ar)for(const p of ARW[a]||ARW.through)poly(c,mat,p.map(([r,f])=>{f-=2.3;return[m.x+cy*r-sy*f,m.z-sy*r-cy*f]}));continue}
if(ty==='stop'||ty==='7.1'){if(m.pts)line(c,mat,m.pts,m.w||.3,null);else if(m.poly)poly(c,mat,m.poly);continue}
if(m.poly&&!m.pts){poly(c,mat,m.poly);continue}
if(!m.pts||m.pts.length<2)continue;
if(ty==='1.3'||ty==='1.4'||ty==='2.4'||m.double){line(c,mat,offset(m.pts,.15),.12,ty==='1.4'?[2,4]:null);line(c,mat,offset(m.pts,-.15),.12,null)}
else line(c,mat,m.pts,m.w||.15,m.dash||null)}
if(!zeb)for(const k of map.crossings||[])zebra(k.poly,'paint_white')}

// ───────── wear decals (one transparent atlas, 8×8 cells, painted in textures.js)
const DY=.003;
const cell=(x,y,w,h)=>[x/8+.002,1-(y+h)/8+.002,(x+w)/8-.002,1-y/8-.002];
export const WEAR={lane:cell(0,0,2,4),gutter:cell(2,0,1,4),trench:cell(3,0,1,4),patch:[cell(4,0,2,2),cell(6,0,2,2),cell(4,2,2,2)],crack:cell(6,2,2,2),manhole:[cell(0,4,2,2),cell(2,4,2,2)],oil:cell(4,4,2,2),drain:cell(6,4,1,2)};
export function*buildWear(c){const {map,g}=c,R=rng(11);let n=0;
const quad=(G,a,b,d,e,[u0,v0,u1,v1])=>{const up=(b[0]-a[0])*(d[1]-a[1])-(b[1]-a[1])*(d[0]-a[0])<0,i=G.v(a[0],DY,a[1],0,1,0,u0,v0);G.v(b[0],DY,b[1],0,1,0,u1,v0);G.v(d[0],DY,d[1],0,1,0,u1,v1);G.v(e[0],DY,e[1],0,1,0,u0,v1);if(up){G.t(i,i+1,i+2);G.t(i,i+2,i+3)}else{G.t(i,i+2,i+1);G.t(i,i+3,i+2)}};
const q=(x,z,yaw,hw,hl,cl)=>{const cy=Math.cos(yaw),sy=Math.sin(yaw),P=(r,f)=>[x+cy*r-sy*f,z-sy*r-cy*f];quad(g.get(x,z,'wear'),P(-hw,-hl),P(hw,-hl),P(hw,hl),P(-hw,hl),cl)};
const E=(k,m,w)=>[k[0]+m[0]*w,k[1]+m[1]*w];
for(const l of map.lanes||[]){if(l.junction||!l.pts||l.pts.length<2)continue;if(++n%100===0)yield;const p=l.pts,s=cumLen(p),N=normalsOf(p),hw=Math.min(1.7,l.width/2);let j=0;for(let i=1;i<p.length;i++){if(s[i]-s[j]<4&&i<p.length-1)continue;quad(g.get(p[j][0],p[j][1],'wear'),E(p[j],N[j],-hw),E(p[j],N[j],hw),E(p[i],N[i],hw),E(p[i],N[i],-hw),WEAR.lane);j=i}}
const o={};for(const r of map.roads){if(++n%60===0)yield;const p=r.pts;if(p.length<2)continue;const s=cumLen(p),L=s[s.length-1],worn=r.width<9,h=r.width/2,N=c.roadN.get(r.id);
for(let d=6+R()*20;d<L-5;d+=worn?9+R()*16:18+R()*30){at(p,s,d,o);const yaw=Math.atan2(-o.dx,-o.dz),side=(R()-.5)*(r.width-2.6),x=o.x-o.dz*side,z=o.z+o.dx*side,k=R();if(k<.34)q(x,z,yaw+(R()<.5?0:Math.PI/2),.5+R()*.7,.7+R()*1.8,WEAR.patch[Math.floor(R()*3)]);else if(k<.62)q(x,z,yaw,.48,.48,WEAR.manhole[Math.floor(R()*2)]);else if(k<.8)q(x,z,yaw+(R()-.5),.9+R()*.5,1.2+R(),WEAR.crack);else if(k<.93)q(x,z,R()*6,.5+R()*.5,.5+R()*.5,WEAR.oil);else q(o.x,o.z,yaw+Math.PI/2,.32,h-.15,WEAR.trench)}
for(let d=10+R()*10;d<L-6;d+=24+R()*8)for(const sd of[-1,1]){at(p,s,d,o);q(o.x-o.dz*sd*(h-.25),o.z+o.dx*sd*(h-.25),Math.atan2(-o.dx,-o.dz),.2,.45,WEAR.drain)}
for(const sd of[-1,1])for(let i=1;i<p.length;i++){const a=p[i-1],b=p[i],l=s[i]-s[i-1],steps=Math.max(1,Math.round(l/6)),M=(x,y,f)=>[x[0]+(y[0]-x[0])*f,x[1]+(y[1]-x[1])*f];for(let t=0;t<steps;t++){const A=M(a,b,t/steps),B=M(a,b,(t+1)/steps),NA=M(N[i-1],N[i],t/steps),NB=M(N[i-1],N[i],(t+1)/steps);quad(g.get(A[0],A[1],'wear'),E(A,NA,sd*(h-.9)),E(A,NA,sd*h),E(B,NB,sd*h),E(B,NB,sd*(h-.9)),WEAR.gutter)}}}}

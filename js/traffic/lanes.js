// Compiles map/graph lanes into uniform-step polylines with O(1) sampling. Pure logic (node-safe).
export class LaneNet{
constructor(map,graph){
 this.map=map||{};const src=graph?.lanes instanceof Map?[...graph.lanes.values()]:(map?.lanes||[]);
 this.L=[];this.idx=new Map();this.base=0;
 const roads=new Map((map?.roads||[]).map(r=>[r.id,r]));
 for(const l of src){const pts=l.pts;if(!pts||pts.length<2)continue;const o=this._mk(pts,2);o.id=l.id;o.i=this.L.length;this._src=o;
  o.road=l.road??null;o.junction=l.junction??null;o.w=l.width||3.2;o.speed=(l.speed||40)/3.6;o.kind=l.kind||'mixed';o.idx=l.idx||0;o.nl=l.n||1;o.turn=l.turn||null;o.group=l.group??null;o.raw=l;
  const r=roads.get(o.road);o.dir=l.dir||1;o.noBike=/^motorway|expressway/.test(r?.cls||'');o.roadW=r?.width||o.w*2*o.nl;o.divided=!!r?.divided;o.oneway=!!r?.oneway;
  const sw=r?.sidewalk;o.side=sw?(o.dir>0?sw[1]:sw[0])||0:2;o.sideL=sw?(o.dir>0?sw[0]:sw[1])||0:2;
  this.idx.set(l.id,o.i);this.L.push(o)}
 const ix=v=>v==null?-1:this.idx.has(v)?this.idx.get(v):-1;
 for(const o of this.L){const l=o.raw;o.next=(l.next||[]).map(ix).filter(k=>k>=0);o.prev=(l.prev||[]).map(ix).filter(k=>k>=0);o.left=ix(l.left);o.right=ix(l.right);
  o.stopS=o.len-.6;if(l.stop){const mx=(l.stop[0]+l.stop[2])/2,mz=(l.stop[1]+l.stop[3])/2;const p=this.project(o,mx,mz);if(p.d<8)o.stopS=Math.min(o.len-.3,Math.max(1,p.s-.2))}}
 for(const o of this.L){ // lateral extents of the whole same-direction carriageway, relative to lane centre
  let a=o.w/2,k=o.right,g=0;while(k>=0&&g++<8){a+=this.L[k].w;k=this.L[k].right}o.latR=a;
  a=o.w/2;k=o.left;g=0;while(k>=0&&g++<8){a+=this.L[k].w;k=this.L[k].left}o.latL=a;
  a=o.w/2;k=o.left;g=0;while(k>=0&&g++<8&&this.L[k].kind!=='car'){a+=this.L[k].w;k=this.L[k].left}o.latLm=a;
  const Y=o.raw.yields||[];o.yields=[];for(const id of Y){const y=ix(id);if(y>=0&&y!==o.i)o.yields.push(this._conflict(o,this.L[y]))}
  o.raw=null}
 const jm=new Map();for(const o of this.L)if(o.junction!=null){if(!jm.has(o.junction))jm.set(o.junction,[]);jm.get(o.junction).push(o)}for(const g of jm.values())for(const o of g){o.conf=null;if(g.length>60)continue;for(const y of g){if(y===o||y.prev.some(p=>o.prev.includes(p)))continue;const c=this._conflict(o,y);if(c.d<1.6)(o.conf||(o.conf=[])).push(c)}}
 this.base=this.L.length;this._rev=new Map();
 this._cross()}
_mk(pts,st){let len=0;const c=[0];const P=[];for(let i=0;i<pts.length;i++){const x=pts[i][0]??pts[i].x,z=pts[i][1]??pts[i].z;if(P.length){const q=P[P.length-1],d=Math.hypot(x-q[0],z-q[1]);if(d<1e-3)continue;len+=d;c.push(len)}P.push([x,z])}
 if(P.length<2){P.push([P[0][0]+.1,P[0][1]]);c.push(.1);len=.1}
 const n=Math.max(2,Math.ceil(len/st)+1),step=len/(n-1),X=new Float32Array(n),Z=new Float32Array(n),FX=new Float32Array(n),FZ=new Float32Array(n);let k=0;
 for(let i=0;i<n;i++){const s=Math.min(len,i*step);while(k<P.length-2&&c[k+1]<s)k++;const t=(s-c[k])/(c[k+1]-c[k]);X[i]=P[k][0]+(P[k+1][0]-P[k][0])*t;Z[i]=P[k][1]+(P[k+1][1]-P[k][1])*t}
 for(let i=0;i<n;i++){const a=Math.max(0,i-1),b=Math.min(n-1,i+1);let x=X[b]-X[a],z=Z[b]-Z[a];const d=Math.hypot(x,z)||1;FX[i]=x/d;FZ[i]=z/d}
 let km=0;for(let i=1;i<n;i++){const cr=FX[i-1]*FZ[i]-FZ[i-1]*FX[i];const dd=FX[i-1]*FX[i]+FZ[i-1]*FZ[i];const w=Math.min(n-1,Math.max(1,Math.round(3/step)));const j=Math.max(0,i-w);const c2=FX[j]*FZ[i]-FZ[j]*FX[i],d2=FX[j]*FX[i]+FZ[j]*FZ[i];km=Math.max(km,Math.abs(Math.atan2(c2,d2))/((i-j)*step))}
 return{X,Z,FX,FZ,n,step,len,vCurve:km>1e-3?Math.max(2.2,Math.sqrt(2.4/km)):99,next:[],prev:[],left:-1,right:-1,yields:[],cross:[],w:3,speed:11,kind:'mixed',idx:0,nl:1,turn:null,group:null,junction:null,road:null,stopS:len,latR:1.5,latL:1.5,latLm:1.5,side:0,sideL:0,roadW:6,divided:false,oneway:true,temp:false,rev:-1}}
_conflict(C,Y){let b=1e9,sc=C.len/2,sy=Y.len/2;for(let i=0;i<C.n;i++)for(let j=0;j<Y.n;j++){const d=Math.hypot(C.X[i]-Y.X[j],C.Z[i]-Y.Z[j])+(i+j)*1e-3;if(d<b-.05){b=d;sc=i*C.step;sy=j*Y.step}}return{l:Y.i,sC:sc,sL:sy,d:b}}
at(o,s,out){let k=s/o.step;let i=k|0;if(i<0||k<0)i=0;else if(i>o.n-2)i=o.n-2;const t=k-i,X=o.X,Z=o.Z;
 let tt=t<0?0:t>1?1:t;let fx=o.FX[i]+(o.FX[i+1]-o.FX[i])*tt,fz=o.FZ[i]+(o.FZ[i+1]-o.FZ[i])*tt;const d=Math.sqrt(fx*fx+fz*fz)||1;out.fx=fx/d;out.fz=fz/d;
 out.x=X[i]+(X[i+1]-X[i])*t;out.z=Z[i]+(Z[i+1]-Z[i])*t;return out}
project(o,x,z,hint=-1,win=8){let a=0,b=o.n-1;if(hint>=0){const k=Math.round(hint/o.step);a=Math.max(0,k-win);b=Math.min(o.n-1,k+win)}let bd=1e9,bi=a;for(let i=a;i<=b;i++){const dx=o.X[i]-x,dz=o.Z[i]-z,d=dx*dx+dz*dz;if(d<bd){bd=d;bi=i}}
 const dx=x-o.X[bi],dz=z-o.Z[bi];let s=bi*o.step+dx*o.FX[bi]+dz*o.FZ[bi];const lat=dx*-o.FZ[bi]+dz*o.FX[bi];s=s<0?0:s>o.len?o.len:s;return{s,lat,d:Math.sqrt(bd),i:bi}}
// a lane travelled backwards (wrong-way riders)
reverse(i){const o=this.L[i];if(o.rev>=0)return o.rev;const pts=[];for(let k=o.n-1;k>=0;k--)pts.push([o.X[k],o.Z[k]]);const r=this._mk(pts,2);r.id=o.id;r.i=this.L.length;r.isRev=true;r.w=o.w;r.speed=o.speed*.6;r.kind=o.kind;r.road=o.road;r.junction=o.junction;r.latR=o.latL;r.latL=o.latR;r.latLm=o.latR;r.rev=i;r.roadW=o.roadW;r.lazyPrev=o.prev;o.rev=r.i;this.L.push(r);return r.i}
path(pts,opt={}){const r=this._mk(pts,1);Object.assign(r,{id:opt.id||'path',i:this.L.length,temp:true,w:opt.width||3.2,speed:(opt.speed||40)/3.6,latR:(opt.width||3.2)/2,latL:(opt.width||3.2)/2,latLm:(opt.width||3.2)/2});
 for(let k=this.base;k<this.L.length;k++)if(this.L[k].dead){r.i=k;this.L[k]=r;return k}this.L.push(r);return r.i}
free(i){if(this.L[i]?.temp)this.L[i].dead=true}
nextOf(o){if(o.lazyPrev){o.next=o.lazyPrev.map(k=>this.reverse(k));o.lazyPrev=null}return o.next}
_cross(){this.cross=[];const inP=(p,x,z)=>{let c=false;for(let i=0,j=p.length-1;i<p.length;j=i++)if((p[i][1]>z)!==(p[j][1]>z)&&x<(p[j][0]-p[i][0])*(z-p[i][1])/(p[j][1]-p[i][1])+p[i][0])c=!c;return c};
 const cs=this.map.crossings||[];if(!cs.length)return;const g=new Map(),K=(x,z)=>Math.floor(x/20)*10007+Math.floor(z/20);cs.forEach((c,ci)=>{if(!c.poly?.length)return;let x=0,z=0;for(const p of c.poly){x+=p[0];z+=p[1]}x/=c.poly.length;z/=c.poly.length;const e={poly:c.poly,x,z,lanes:[],junction:c.junction??null,ped:0,fx:0,fz:0};this.cross.push(e);let r=0;for(const p of c.poly)r=Math.max(r,Math.hypot(p[0]-x,p[1]-z));for(let a=Math.floor((x-r)/20);a<=Math.floor((x+r)/20);a++)for(let b=Math.floor((z-r)/20);b<=Math.floor((z+r)/20);b++){const k=a*10007+b;if(!g.has(k))g.set(k,[]);g.get(k).push(e)}});
 for(const o of this.L){let last=null;for(let i=0;i<o.n;i++){const b=g.get(K(o.X[i],o.Z[i]));if(!b)continue;for(const e of b)if(e!==last&&inP(e.poly,o.X[i],o.Z[i])){last=e;o.cross.push({c:e,s:i*o.step});if(!o.junction){e.lanes.push(o.i);if(!e.fx&&!e.fz){e.fx=o.FX[i];e.fz=o.FZ[i]}}else if(!e.jf)e.jf=[o.FX[i],o.FZ[i]]}}}
 for(const e of this.cross){if(!e.fx&&!e.fz){ // use longest edge as walking direction
   const p=e.poly;const a=[p[1][0]-p[0][0],p[1][1]-p[0][1]],b=[p[2][0]-p[1][0],p[2][1]-p[1][1]];const u=Math.hypot(...a)>Math.hypot(...b)?b:a;const d=Math.hypot(...u)||1;e.fx=u[0]/d;e.fz=u[1]/d}
  const rx=-e.fz,rz=e.fx;let m=0,l=0;for(const p of e.poly){m=Math.max(m,Math.abs((p[0]-e.x)*rx+(p[1]-e.z)*rz));l=Math.max(l,Math.abs((p[0]-e.x)*e.fx+(p[1]-e.z)*e.fz))}
  m+=.9;e.half=l;e.a=[e.x+rx*m,e.z+rz*m];e.b=[e.x-rx*m,e.z-rz*m]}}
}
const cache=new WeakMap();
export function netFor(map,graph){const k=map||graph;if(!k)return null;let n=cache.get(k);if(!n){n=new LaneNet(map,graph);cache.set(k,n)}return n}

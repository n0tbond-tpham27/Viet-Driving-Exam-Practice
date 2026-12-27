// kit.js — LOD0 street-front pieces: expands building records near the camera into instances, time-sliced, and feeds one instanced mesh per piece.
//   const k=new Kit(ctx,group,quality); k.add(rec); k.finalize(); every frame k.update(dt,eyeX,eyeY,eyeZ,fx,fz)
//   rec {x,z,make(emit)}: make() is called once when the building comes near; emit(piece,F,u,y,d,w,h,dep,A,B,C,seed,p0,p1,p2,p3) in wall-frame metres.
// Two tiers: full pieces inside U.uKit.w metres, simple boxes to U.uKitF, then the wall shader paints them. The shader cross-fades by dithering,
// and both radii shrink automatically while chunks are still being expanded, so nothing is ever missing or popping.
import * as THREE from 'three';
import {U,LAYERS} from '../render/shared.js';
import {kitMaterials} from '../render/facade.js';
import {pieces} from './kit_geo.js';
const CS=32,STR=16,MARG=46,BASE=.15;
export const KIT_Q={low:{near:0,far:0},medium:{near:42,far:150},high:{near:68,far:215},ultra:{near:95,far:300}};
export class Kit{
constructor(ctx,group,q='high'){this.ctx=ctx;this.group=new THREE.Group();this.group.name='facade-kit';group.add(this.group);this.chunks=new Map();this.list=[];this.def=pieces();this.names=Object.keys(this.def);const{mat,depth}=kitMaterials();this.mat=mat;this.depth=depth;this.meshes=[];this.slots=[];
for(const k of this.names){const d=this.def[k];d.id={near:-1,far:-1};if(d.near&&!d.same)d.id.near=this._mesh(k,d.near,d.shadow);if(d.far||d.same)d.id.far=this._mesh(k,d.far||d.near,d.same&&d.shadow)}
this.R=[0,0];this.setQuality(q);this.px=this.pz=1e9;this.fx=0;this.fz=0;this.qx=this.qz=1e9;this.stats={inst:0,tris:0,draws:0,expand:0,compose:0};this.queue=[];this._emit=(...a)=>this._put(...a)}
_mesh(k,g,shadow){const G=new THREE.InstancedBufferGeometry(),A=(n,s)=>G.setAttribute(n,new THREE.BufferAttribute(g[n],s));A('position',3);A('normal',3);A('aA',3);A('aM',1);A('uv',2);G.setIndex(new THREE.BufferAttribute(g.index,1));const s={G,n:0,cap:0,tris:g.tris,sh:0,arr:null,buf:null};this._cap(s,64);
const m=s.m=new THREE.Mesh(G,this.mat);m.name='kit:'+k;m.frustumCulled=false;m.matrixAutoUpdate=false;m.layers.set(LAYERS.DETAIL);m.receiveShadow=true;m.castShadow=!!shadow;m.customDepthMaterial=this.depth;m.visible=false;
if(shadow){m.onBeforeShadow=(r,o,c,sc)=>{G.instanceCount=!sc.isOrthographicCamera?s.sh:sc.right<30?s.sh:sc.right<100||s.tier?s.n:0};m.onAfterShadow=()=>{G.instanceCount=s.n}}this.group.add(m);this.slots.push(s);return this.slots.length-1}
_cap(s,cap){const a=new Float32Array(cap*STR);if(s.arr)a.set(s.arr);if(s.buf)s.G.dispose();s.arr=a;s.cap=cap;const b=s.buf=new THREE.InstancedInterleavedBuffer(a,STR,1);b.setUsage(THREE.DynamicDrawUsage);['iP','iS','iC','iD'].forEach((n,i)=>s.G.setAttribute(n,new THREE.InterleavedBufferAttribute(b,4,i*4)));s.G.boundingSphere=new THREE.Sphere(new THREE.Vector3(),1e5)}
setQuality(q){const r=KIT_Q[q]||KIT_Q.high;this.want=r;this.qx=1e9;this.px=1e9;if(!r.near){for(const s of this.slots)s.m.visible=false;U.uKit.value.w=0;U.uKitF.value=0}}
add(rec){const i=Math.floor(rec.x/CS),j=Math.floor(rec.z/CS),k=i*65536+j;let c=this.chunks.get(k);if(!c){this.chunks.set(k,c={x:(i+.5)*CS,z:(j+.5)*CS,b:[],d:0,state:0,near:null,far:null});this.list.push(c)}c.b.push(rec)}
_put(p,F,u,y,d,w,h,dep,A,B,C,seed=0,a=0,b=0,e=0,f=.5){const D=this.def[p];if(!D){console.warn('kit: no piece',p);return}const r=this._acc;const put=(id)=>{(r[id]||(r[id]=[])).push(F.x+F.tx*u+F.nx*d,BASE+y,F.z+F.tz*u+F.nz*d,F.a??(F.a=Math.atan2(F.tz,F.tx)),w,h,dep,p.charCodeAt(0)===111?.4:f,A,B,C,seed,a,b,e,f)};if(D.id.near>=0)put(D.id.near);if(D.farKey)put(this.def[D.farKey].id.far)}
/** expand one chunk; stops after the current building once `until` (ms clock) has passed. true = chunk finished */
_expand(c,until=Infinity){if(!c.acc){c.acc=[];c.bi=0}this._acc=c.acc;while(c.bi<c.b.length){try{c.b[c.bi].make(this._emit)}catch(e){if(!this._w){this._w=1;console.warn('kit: expand',e)}}c.bi++;if(c.bi<c.b.length&&performance.now()>until){this._acc=null;return false}}
const ids=[],off=[0],n=[];let t=0;for(let i=0;i<this.slots.length;i++){const a=this._acc[i];if(a){ids.push(i);t+=a.length;off.push(t)}}const data=new Float32Array(t);ids.forEach((id,j)=>data.set(this._acc[id],off[j]));c.ids=ids;c.off=off;c.data=data;c.state=1;c.acc=null;this._acc=null;return true}
/** eye position and horizontal view direction */
update(dt,x,y,z,fx,fz){const W=this.want;U.uKit.value.x=x;U.uKit.value.y=y;U.uKit.value.z=z;if(!W.near)return;const jump=(x-this.qx)**2+(z-this.qz)**2;
if(jump>16){const tele=jump>3600;this.qx=x;this.qz=z;const R=W.far+30;this.queue.length=0;for(const c of this.list){c.d=Math.hypot(c.x-x,c.z-z);if(c.d<R+MARG){if(!c.state)this.queue.push(c)}else if(c.state&&c.d>R+140){c.state=0;c.data=null}}this.queue.sort((a,b)=>b.d-a.d);this._sorted=false;if(tele)while(this.queue.length&&this.queue[this.queue.length-1].d<W.near+MARG+20)this._expand(this.queue.pop())}
const t0=performance.now();let did=false;while(this.queue.length&&performance.now()-t0<1){if(!this._expand(this.queue[this.queue.length-1],t0+1))break;this.queue.pop();did=true}this.stats.expand=performance.now()-t0;
const nx=this.queue.length?this.queue[this.queue.length-1]:null,lim=nx?Math.hypot(nx.x-x,nx.z-z)-MARG:1e9,ease=(k,t)=>{const v=this.R[k];this.R[k]=t<v?t:Math.min(t,v+Math.max(20,v)*dt*2+.01)};ease(0,Math.max(1,Math.min(W.near,lim)));ease(1,Math.max(1,Math.min(W.far,lim)));if(this._first!==false){this.R[0]=Math.min(W.near,lim);this.R[1]=Math.min(W.far,lim);this._first=false}U.uKit.value.w=this.R[0];U.uKitF.value=this.R[1];
if(did)this._stale=true;if(!((x-this.px)**2+(z-this.pz)**2>25||fx*this.fx+fz*this.fz<.988||(this._stale&&!(this._tick=(this._tick||0)+1&7))))return;this._compose(x,z,fx,fz)}
_compose(x,z,fx,fz){const t0=performance.now(),W=this.want;this.px=x;this.pz=z;this.fx=fx;this.fz=fz;this._stale=false;const S=this.slots;for(let i=0;i<S.length;i++)S[i].n=S[i].sh=0;
if(!this._vis)this._vis=[];const V=this._vis;V.length=0;for(const c of this.list){if(!c.state)continue;const dx=c.x-x,dz=c.z-z,d=c.d=Math.hypot(dx,dz);if(d>W.far+MARG)continue;if(d>62&&dx*fx+dz*fz<d*.42-MARG)continue;V.push(c)}V.sort((a,b)=>a.d-b.d);
for(let v=0;v<V.length;v++){const c=V[v],near=c.d<W.near+MARG,deep=c.d>W.near*.8-MARG,D=c.data;for(let j=0;j<c.ids.length;j++){const s=S[c.ids[j]],tier=s.tier;if(tier===0&&!near)continue;if(tier===1&&!deep)continue;const o=c.off[j],n=c.off[j+1]-o,k=s.n*STR;if((s.n+n/STR)>s.cap)this._cap(s,Math.max(s.cap*2,Math.ceil((s.n+n/STR)*1.4)));const A=s.arr;for(let q=0;q<n;q++)A[k+q]=D[o+q];s.n+=n/STR;if(c.d<46)s.sh=s.n}}
let T=0,I=0,dr=0;for(const s of S){s.G.instanceCount=s.n;s.m.visible=s.n>0;if(s.n){s.buf.clearUpdateRanges();s.buf.addUpdateRange(0,s.n*STR);s.buf.needsUpdate=true;T+=s.n*s.tris;I+=s.n;dr++}}const st=this.stats;st.tris=T;st.inst=I;st.draws=dr;st.compose=performance.now()-t0}
finalize(){for(const k of this.names){const d=this.def[k];if(d.id.near>=0)this.slots[d.id.near].tier=0;if(d.id.far>=0)this.slots[d.id.far].tier=d.same?2:1}}
dispose(){for(const s of this.slots)s.G.dispose();this.mat.dispose();this.depth.dispose();this.group.removeFromParent();this.list.length=0;this.chunks.clear();U.uKit.value.w=0;U.uKitF.value=0}}

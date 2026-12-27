// Geometry helpers for the procedural cockpit / placeholder car. All UVs in metres.
import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
export const clamp=(x,a,b)=>x<a?a:x>b?b:x,mix=(a,b,t)=>a+(b-a)*t,sm=(a,b,x)=>{x=clamp((x-a)/(b-a),0,1);return x*x*(3-2*x)};
export const V=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
export const EYE=V(-.36,1.19,.12);
// superellipse point, n=2 ellipse, n>2 squarer
export const se=(th,a,b,n=3)=>{const c=Math.cos(th),s=Math.sin(th);return[a*Math.sign(c)*Math.pow(Math.abs(c),2/n),b*Math.sign(s)*Math.pow(Math.abs(s),2/n)]};
// f(u,v)->[x,y,z]. orient:'eye' (faces the driver) | 'closed' (outwards) | 'up'. wrap: u is periodic
export function patch(f,nu,nv,{orient='eye',wrap=false,eye=EYE}={}){
 const P=[],W=nu+1,Hh=nv+1;for(let j=0;j<Hh;j++)for(let i=0;i<W;i++){const p=f(wrap&&i===nu?0:i/nu,j/nv);P.push(V(p[0],p[1],p[2]))}
 const pos=new Float32Array(P.length*3),uv=new Float32Array(P.length*2);P.forEach((p,i)=>p.toArray(pos,i*3));
 const lu=new Float32Array(W),lv=new Float32Array(Hh);for(let i=1;i<W;i++){let d=0;for(let j=0;j<Hh;j++)d+=P[j*W+i].distanceTo(P[j*W+i-1]);lu[i]=lu[i-1]+d/Hh}for(let j=1;j<Hh;j++){let d=0;for(let i=0;i<W;i++)d+=P[j*W+i].distanceTo(P[(j-1)*W+i]);lv[j]=lv[j-1]+d/W}
 for(let j=0;j<Hh;j++)for(let i=0;i<W;i++){uv[(j*W+i)*2]=lu[i];uv[(j*W+i)*2+1]=lv[j]}
 const idx=[];for(let j=0;j<nv;j++)for(let i=0;i<nu;i++){const a=j*W+i,b=a+1,c=a+W,d=c+1;idx.push(a,b,d,a,d,c)}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(pos,3));g.setAttribute('uv',new THREE.BufferAttribute(uv,2));g.setIndex(idx);
 let s=0;const ab=V(),ac=V(),n=V(),q=V();for(let t=0;t<idx.length;t+=3){const a=P[idx[t]],b=P[idx[t+1]],c=P[idx[t+2]];n.crossVectors(ab.subVectors(b,a),ac.subVectors(c,a));if(orient==='closed')s+=n.dot(a);else if(orient==='up')s+=n.y;else s+=n.dot(q.subVectors(eye,a))}
 if(s<0){for(let t=0;t<idx.length;t+=3){const k=idx[t+1];idx[t+1]=idx[t+2];idx[t+2]=k}g.setIndex(idx)}
 g.computeVertexNormals();if(wrap){const N=g.attributes.normal;for(let j=0;j<Hh;j++){const a=j*W,b=a+nu;q.set(N.getX(a)+N.getX(b),N.getY(a)+N.getY(b),N.getZ(a)+N.getZ(b)).normalize();N.setXYZ(a,q.x,q.y,q.z);N.setXYZ(b,q.x,q.y,q.z)}}
 return g}
// sweep a closed profile along a path. path(t)->Vector3, prof(th,t)->[a,b] (a sideways, b along up'), cap = rounded end length (m)
export function sweep(path,prof,{nu=16,nv=24,up=V(0,1,0),cap=0,cap0=cap,cap1=cap,orient='closed'}={}){
 let L=0;{let a=path(0);for(let i=1;i<=20;i++){const b=path(i/20);L+=a.distanceTo(b);a=b}}
 const T=V(),R=V(),U=V(),rows=[],ts=[];
 if(cap0>0)for(let i=0;i<4;i++)ts.push(cap0/L*(1-Math.cos(i/4*Math.PI/2)));const a0=cap0/L,a1=1-cap1/L;for(let i=0;i<=nv;i++)ts.push(mix(a0,a1,i/nv));if(cap1>0)for(let i=3;i>=0;i--)ts.push(1-cap1/L*(1-Math.cos(i/4*Math.PI/2)));
 for(const t of ts){const e=1e-3,p=path(t);T.subVectors(path(Math.min(1,t+e)),path(Math.max(0,t-e))).normalize();R.crossVectors(T,up).normalize();U.crossVectors(R,T).normalize();const d0=t*L,d1=(1-t)*L;let s=1;if(cap0>0&&d0<cap0)s=Math.sqrt(Math.max(0,1-Math.pow(1-d0/cap0,2)));if(cap1>0&&d1<cap1)s=Math.min(s,Math.sqrt(Math.max(0,1-Math.pow(1-d1/cap1,2))));rows.push([p.clone(),R.clone(),U.clone(),s,t])}
 return patch((u,v)=>{const[p,r,q,s,t]=rows[Math.round(v*(rows.length-1))],[a,b]=prof(u*Math.PI*2,t);return[p.x+(r.x*a+q.x*b)*s,p.y+(r.y*a+q.y*b)*s,p.z+(r.z*a+q.z*b)*s]},nu,rows.length-1,{orient,wrap:true})}
export const line=(a,b)=>t=>V(mix(a.x,b.x,t),mix(a.y,b.y,t),mix(a.z,b.z,t));
export const spline=pts=>{const c=new THREE.CatmullRomCurve3(pts.map(p=>V(...p)));return t=>c.getPoint(clamp(t,0,1))};
export function boxUV(g){if(g.index)g=g.toNonIndexed();const p=g.attributes.position,uv=new Float32Array(p.count*2),a=V(),b=V(),c=V(),e=V(),f=V(),n=V();for(let i=0;i<p.count;i+=3){a.fromBufferAttribute(p,i);b.fromBufferAttribute(p,i+1);c.fromBufferAttribute(p,i+2);n.crossVectors(e.subVectors(b,a),f.subVectors(c,a));const x=Math.abs(n.x),y=Math.abs(n.y),z=Math.abs(n.z);[a,b,c].forEach((q,k)=>{uv[(i+k)*2]=x>y&&x>z?q.z:q.x;uv[(i+k)*2+1]=y>=x&&y>=z?q.z:q.y})}g.setAttribute('uv',new THREE.BufferAttribute(uv,2));return g}
export const rbox=(w,h,d,r=.008,s=3)=>boxUV(new RoundedBoxGeometry(w,h,d,s,Math.min(r,w/2-1e-4,h/2-1e-4,d/2-1e-4)));
export const cyl=(r0,r1,h,n=20,open=false)=>boxUV(new THREE.CylinderGeometry(r0,r1,h,n,1,open));
export const lathe=(pts,n=28)=>{const g=new THREE.LatheGeometry(pts.map(p=>new THREE.Vector2(p[0],p[1])),n),uv=g.attributes.uv,p=g.attributes.position;for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*Math.PI*2*Math.hypot(p.getX(i),p.getZ(i)),p.getY(i));return g};
const _m=new THREE.Matrix4(),_e=new THREE.Euler(),_q=new THREE.Quaternion();
export const at=(g,x=0,y=0,z=0,rx=0,ry=0,rz=0,s=1)=>g.applyMatrix4(_m.compose(V(x,y,z),_q.setFromEuler(_e.set(rx,ry,rz,'YXZ')),typeof s==='number'?V(s,s,s):V(...s)));
const rr=(P,w,h,r)=>{const x=w/2,y=h/2;P.moveTo(-x+r,-y);P.lineTo(x-r,-y);P.quadraticCurveTo(x,-y,x,-y+r);P.lineTo(x,y-r);P.quadraticCurveTo(x,y,x-r,y);P.lineTo(-x+r,y);P.quadraticCurveTo(-x,y,-x,y-r);P.lineTo(-x,-y+r);P.quadraticCurveTo(-x,-y,-x+r,-y);return P};
// flat rounded rectangle facing +z, uv 0..1
export function rrect(w,h,r,seg=6){const g=new THREE.ShapeGeometry(rr(new THREE.Shape(),w,h,r),seg),p=g.attributes.position,uv=g.attributes.uv;for(let i=0;i<p.count;i++)uv.setXY(i,p.getX(i)/w+.5,p.getY(i)/h+.5);return g}
// bevelled frame with a rounded hole, front face +z
export function frame(w,h,r,t,d,bev=.003){const s=rr(new THREE.Shape(),w,h,r);s.holes.push(rr(new THREE.Path(),w-2*t,h-2*t,Math.max(r-t*.7,.002)));return boxUV(new THREE.ExtrudeGeometry(s,{depth:d,bevelEnabled:true,bevelSize:bev,bevelThickness:bev,bevelSegments:2,curveSegments:6}))}
// collects geometries per material → one merged mesh each
export class Bag{constructor(){this.m=new Map()}
 add(mat,...gs){for(let g of gs){if(g.index)g=g.toNonIndexed();const n=g.attributes.position.count,o=new THREE.BufferGeometry();o.setAttribute('position',g.attributes.position);o.setAttribute('normal',g.attributes.normal);o.setAttribute('uv',g.attributes.uv||new THREE.BufferAttribute(new Float32Array(n*2),2));if(!this.m.has(mat))this.m.set(mat,[]);this.m.get(mat).push(o)}return this}
 build(mats,parent,{layer=0,occ=null,cast=false}={}){const out={};for(const[k,l]of this.m){const g=mergeGeometries(l,false);if(occ)g.setAttribute('aOcc',new THREE.BufferAttribute(occ(g,parent),1));const me=new THREE.Mesh(g,mats[k]);me.name='ck_'+k;me.layers.set(layer);me.castShadow=cast;me.receiveShadow=true;parent.add(me);out[k]=me}return out}}

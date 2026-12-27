// Shared helpers for the city builder: RNG, polygon maths, growable geometry buffers, raster.
import * as THREE from 'three';
export const rng=seed=>{let a=(seed*2654435761)>>>0||1;return()=>{a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}};
export const hash2=(x,z)=>{let h=Math.imul(Math.round(x*10)|0,374761393)+Math.imul(Math.round(z*10)|0,668265263)|0;h=Math.imul(h^h>>>13,1274126177);return((h^h>>>16)>>>0)/4294967296};
export const area2=p=>{let a=0;for(let i=0,j=p.length-1;i<p.length;j=i++)a+=p[j][0]*p[i][1]-p[i][0]*p[j][1];return a/2}; // >0 : interior on the +90° (x→z) side
export const clean=(p,eps=.02)=>{const o=[];for(const q of p){const l=o[o.length-1];if(!l||Math.hypot(q[0]-l[0],q[1]-l[1])>eps)o.push([q[0],q[1]])}while(o.length>2&&Math.hypot(o[0][0]-o[o.length-1][0],o[0][1]-o[o.length-1][1])<=eps)o.pop();return o};
export const inPoly=(p,x,z)=>{let c=false;for(let i=0,j=p.length-1;i<p.length;j=i++){const a=p[i],b=p[j];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])c=!c}return c};
export const centroid=p=>{let x=0,z=0;for(const q of p){x+=q[0];z+=q[1]}return[x/p.length,z/p.length]};
export const polyLen=(p,closed)=>{let l=0;for(let i=1;i<p.length;i++)l+=Math.hypot(p[i][0]-p[i-1][0],p[i][1]-p[i-1][1]);if(closed&&p.length)l+=Math.hypot(p[0][0]-p[p.length-1][0],p[0][1]-p[p.length-1][1]);return l};
// resample a polyline so that no step exceeds `step`, keeping original vertices
export const densify=(p,step,closed=false)=>{const o=[],n=p.length;for(let i=0;i<n-(closed?0:1);i++){const a=p[i],b=p[(i+1)%n],l=Math.hypot(b[0]-a[0],b[1]-a[1]),k=Math.max(1,Math.ceil(l/step));for(let j=0;j<k;j++)o.push([a[0]+(b[0]-a[0])*j/k,a[1]+(b[1]-a[1])*j/k])}if(!closed)o.push([p[n-1][0],p[n-1][1]]);return o};
// per-vertex mitred normals pointing to the RIGHT of travel (-dz,dx); returns [nx,nz,scale]
export const normalsOf=(p,closed=false)=>{const n=p.length,o=[];for(let i=0;i<n;i++){let a=i>0?p[i-1]:closed?p[n-1]:null,b=p[i],c=i<n-1?p[i+1]:closed?p[0]:null;let d1=null,d2=null;if(a){const l=Math.hypot(b[0]-a[0],b[1]-a[1])||1;d1=[(b[0]-a[0])/l,(b[1]-a[1])/l]}if(c){const l=Math.hypot(c[0]-b[0],c[1]-b[1])||1;d2=[(c[0]-b[0])/l,(c[1]-b[1])/l]}d1=d1||d2||[1,0];d2=d2||d1;let nx=-(d1[1]+d2[1]),nz=d1[0]+d2[0];const l=Math.hypot(nx,nz);if(l<1e-4){nx=-d1[1];nz=d1[0]}else{nx/=l;nz/=l}const cs=nx*-d1[1]+nz*d1[0];const m=1/Math.max(cs,.5);o.push([nx*m,nz*m])}return o};
export const offset=(p,d,closed=false)=>{const n=normalsOf(p,closed);return p.map((q,i)=>[q[0]+n[i][0]*d,q[1]+n[i][1]*d])};
export const triangulate=poly=>THREE.ShapeUtils.triangulateShape(poly.map(p=>new THREE.Vector2(p[0],p[1])),[]);
export const cumLen=p=>{const s=new Float64Array(p.length);for(let i=1;i<p.length;i++)s[i]=s[i-1]+Math.hypot(p[i][0]-p[i-1][0],p[i][1]-p[i-1][1]);return s};
export const at=(p,s,d,o={})=>{let i=1;while(i<p.length-1&&s[i]<d)i++;const a=p[i-1],b=p[i]||a,l=(s[i]-s[i-1])||1,t=Math.min(1,Math.max(0,(d-s[i-1])/l));o.x=a[0]+(b[0]-a[0])*t;o.z=a[1]+(b[1]-a[1])*t;const q=Math.hypot(b[0]-a[0],b[1]-a[1])||1;o.dx=(b[0]-a[0])/q;o.dz=(b[1]-a[1])/q;return o};

const LIN=new Uint8Array(256).map((_,i)=>{const c=i/255;return Math.round(255*(c<.04045?c/12.92:((c+.055)/1.055)**2.4))}); // sRGB → linear vertex colours
/** Growable indexed geometry. opts.col → rgb8 `color`, opts.bld → vec4 `aBld`. */
export class GB{
constructor({col=false,bld=false}={}){this.cap=256;this.icap=512;this.nv=0;this.ni=0;this.p=new Float32Array(this.cap*3);this.n=new Int8Array(this.cap*4);this.u=new Float32Array(this.cap*2);this.c=col?new Uint8Array(this.cap*4):null;this.b=bld?new Float32Array(this.cap*4):null;this.i=new Uint32Array(this.icap);this.cr=this.cg=this.cb=255;this.b0=this.b1=this.b2=this.b3=0;this.fu=null}
color(hex){this.cr=LIN[hex>>16&255];this.cg=LIN[hex>>8&255];this.cb=LIN[hex&255];return this}
bld(a,b,c,d){this.b0=a;this.b1=b;this.b2=c;this.b3=d;return this}
v(x,y,z,nx,ny,nz,u,w){if(this.fu){u=this.fu[0];w=this.fu[1]}if(this.nv>=this.cap){const g=(a,k)=>{if(!a)return a;const b=new a.constructor(this.cap*2*k);b.set(a);return b};this.p=g(this.p,3);this.n=g(this.n,4);this.u=g(this.u,2);this.c=g(this.c,4);this.b=g(this.b,4);this.cap*=2}
const k=this.nv++;let q=k*3;this.p[q]=x;this.p[q+1]=y;this.p[q+2]=z;q=k*4;this.n[q]=nx*127;this.n[q+1]=ny*127;this.n[q+2]=nz*127;if(this.c){this.c[q]=this.cr;this.c[q+1]=this.cg;this.c[q+2]=this.cb;this.c[q+3]=255}if(this.b){this.b[q]=this.b0;this.b[q+1]=this.b1;this.b[q+2]=this.b2;this.b[q+3]=this.b3}q=k*2;this.u[q]=u;this.u[q+1]=w;return k}
t(a,b,c){if(this.ni+3>this.icap){const i=new Uint32Array(this.icap*2);i.set(this.i);this.i=i;this.icap*=2}this.i[this.ni++]=a;this.i[this.ni++]=b;this.i[this.ni++]=c}
// quad a,b,c,d counter-clockwise seen from the front; each [x,y,z]; uv given or metres from edges
quad(a,b,c,d,ua=0,va=0,ub,vb){const e1x=b[0]-a[0],e1y=b[1]-a[1],e1z=b[2]-a[2],e2x=d[0]-a[0],e2y=d[1]-a[1],e2z=d[2]-a[2];let nx=e1y*e2z-e1z*e2y,ny=e1z*e2x-e1x*e2z,nz=e1x*e2y-e1y*e2x;const l=Math.hypot(nx,ny,nz)||1;nx/=l;ny/=l;nz/=l;if(ub===undefined){ub=ua+Math.hypot(e1x,e1y,e1z);vb=va+Math.hypot(e2x,e2y,e2z)}
const i=this.v(a[0],a[1],a[2],nx,ny,nz,ua,va);this.v(b[0],b[1],b[2],nx,ny,nz,ub,va);this.v(c[0],c[1],c[2],nx,ny,nz,ub,vb);this.v(d[0],d[1],d[2],nx,ny,nz,ua,vb);this.t(i,i+1,i+2);this.t(i,i+2,i+3)}
// upward-facing horizontal quad, points in any winding, world uv through rot (c,s)
flat(a,b,c,d,y,cs,sn,sc=1){const f=(q)=>this.v(q[0],y,q[1],0,1,0,(q[0]*cs+q[1]*sn)*sc,(-q[0]*sn+q[1]*cs)*sc);const i=f(a);f(b);f(c);f(d);const up=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);const u2=(c[0]-a[0])*(d[1]-a[1])-(c[1]-a[1])*(d[0]-a[0]);if(up>0)this.t(i,i+2,i+1);else this.t(i,i+1,i+2);if(u2>0)this.t(i,i+3,i+2);else this.t(i,i+2,i+3)}
tri(a,b,c,y,cs,sn){const f=q=>this.v(q[0],y,q[1],0,1,0,q[0]*cs+q[1]*sn,-q[0]*sn+q[1]*cs);const i=f(a);f(b);f(c);((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))>0?this.t(i,i+2,i+1):this.t(i,i+1,i+2)}
// oriented box: centre (x,z), base y0..y1, half sizes along local right r(yaw) & forward; faces mask: skip bottom by default
box(x,z,y0,y1,hw,hl,yaw=0,bottom=false,top=true){const c=Math.cos(yaw),s=Math.sin(yaw),P=(a,b,y)=>[x+c*a+s*b,y,z-s*a+c*b];const A=P(-hw,hl,y0),B=P(hw,hl,y0),C=P(hw,-hl,y0),D=P(-hw,-hl,y0),E=P(-hw,hl,y1),F=P(hw,hl,y1),G=P(hw,-hl,y1),H=P(-hw,-hl,y1);this.quad(A,B,F,E);this.quad(B,C,G,F);this.quad(C,D,H,G);this.quad(D,A,E,H);if(top)this.quad(E,F,G,H);if(bottom)this.quad(D,C,B,A)}
// vertical-ish cylinder / tapered tube between two points
tube(a,b,r0,r1,seg=6,cap=false){let dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2];const l=Math.hypot(dx,dy,dz)||1;dx/=l;dy/=l;dz/=l;let ux,uy,uz;if(Math.abs(dy)<.9){ux=dz;uy=0;uz=-dx}else{ux=0;uy=dz;uz=-dy}const ul=Math.hypot(ux,uy,uz)||1;ux/=ul;uy/=ul;uz/=ul;const wx=dy*uz-dz*uy,wy=dz*ux-dx*uz,wz=dx*uy-dy*ux;const s0=this.nv;for(let i=0;i<=seg;i++){const t=i/seg*Math.PI*2,c=Math.cos(t),s=Math.sin(t),nx=ux*c+wx*s,ny=uy*c+wy*s,nz=uz*c+wz*s,u=t*r0;this.v(a[0]+nx*r0,a[1]+ny*r0,a[2]+nz*r0,nx,ny,nz,u,0);this.v(b[0]+nx*r1,b[1]+ny*r1,b[2]+nz*r1,nx,ny,nz,u,l)}for(let i=0;i<seg;i++){const k=s0+i*2;this.t(k,k+2,k+1);this.t(k+1,k+2,k+3)}
if(cap){const c0=this.v(b[0],b[1],b[2],dx,dy,dz,0,0);for(let i=0;i<=seg;i++){const t=i/seg*Math.PI*2,c=Math.cos(t),s=Math.sin(t);this.v(b[0]+(ux*c+wx*s)*r1,b[1]+(uy*c+wy*s)*r1,b[2]+(uz*c+wz*s)*r1,dx,dy,dz,c*r1,s*r1)}for(let i=1;i<=seg;i++)this.t(c0,c0+i,c0+i+1)}}
get empty(){return this.ni===0}
geometry(){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(this.p.slice(0,this.nv*3),3));g.setAttribute('normal',new THREE.BufferAttribute(this.n.slice(0,this.nv*4),4,true));g.setAttribute('uv',new THREE.BufferAttribute(this.u.slice(0,this.nv*2),2));if(this.c)g.setAttribute('color',new THREE.BufferAttribute(this.c.slice(0,this.nv*4),4,true));if(this.b)g.setAttribute('aBld',new THREE.BufferAttribute(this.b.slice(0,this.nv*4),4));const I=this.nv<65536?Uint16Array:Uint32Array;g.setIndex(new THREE.BufferAttribute(new I(this.i.subarray(0,this.ni)),1));g.computeBoundingSphere();return g}
}
/** builders keyed by (chunk, material) */
export class Chunks{constructor(size){this.size=size;this.m=new Map()}
key(x,z){return Math.floor(x/this.size)+','+Math.floor(z/this.size)}
get(x,z,mat,opts){const k=this.key(x,z);let c=this.m.get(k);if(!c)this.m.set(k,c={});return c[mat]||(c[mat]=new GB(opts))}}

/** Tiled byte raster (cell 0.25 m, tiles 64 m, allocated lazily). */
export class Raster{
constructor(b,cell=.25){this.cell=cell;this.T=256;this.x0=b[0];this.z0=b[1];this.nx=Math.ceil((b[2]-b[0])/cell/this.T)+1;this.nz=Math.ceil((b[3]-b[1])/cell/this.T)+1;this.t=new Array(this.nx*this.nz).fill(null)}
get(x,z){const i=Math.floor((x-this.x0)/this.cell),j=Math.floor((z-this.z0)/this.cell);if(i<0||j<0)return 0;const a=i>>8,b=j>>8;if(a>=this.nx||b>=this.nz)return 0;const t=this.t[b*this.nx+a];return t===null?0:t[(j&255)<<8|i&255]}
span(j,i0,i1,val,mask){if(j<0||(j>>8)>=this.nz)return;i0=Math.max(0,i0);i1=Math.min(this.nx*256-1,i1);for(let i=i0;i<=i1;i++){const k=(j>>8)*this.nx+(i>>8);const t=this.t[k]||(this.t[k]=new Uint8Array(65536));const q=(j&255)<<8|i&255;if(!mask||mask[t[q]])t[q]=val}}
poly(p,val,mask){let mn=1e9,mx=-1e9;for(const q of p){mn=Math.min(mn,q[1]);mx=Math.max(mx,q[1])}const c=this.cell,j0=Math.ceil((mn-this.z0)/c-.5),j1=Math.floor((mx-this.z0)/c-.5),xs=[];for(let j=j0;j<=j1;j++){const z=this.z0+(j+.5)*c;xs.length=0;for(let i=0,k=p.length-1;i<p.length;k=i++){const a=p[i],b=p[k];if((a[1]>z)!==(b[1]>z))xs.push((b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])}xs.sort((a,b)=>a-b);for(let i=0;i+1<xs.length;i+=2)this.span(j,Math.ceil((xs[i]-this.x0)/c-.5),Math.floor((xs[i+1]-this.x0)/c-.5),val,mask)}}
}

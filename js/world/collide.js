// Static colliders in an 8 m hash. hit(): deepest contact, normal pushes the vehicle OUT of the obstacle.
const C=8,key=(i,j)=>(i+4096)*8192+(j+4096);
export class Colliders{constructor(){this.h=new Map();this.o=[];this.stamp=null;this.q=0;this.out={nx:0,nz:0,depth:0,kind:'prop'}}
_put(id,x0,z0,x1,z1){for(let i=Math.floor(x0/C);i<=Math.floor(x1/C);i++)for(let j=Math.floor(z0/C);j<=Math.floor(z1/C);j++){const k=key(i,j);let a=this.h.get(k);if(!a)this.h.set(k,a=[]);a.push(id)}}
circ(x,z,r,kind='prop'){this._put(this.o.length,x-r,z-r,x+r,z+r);this.o.push({x,z,r,kind,e:null})}
seg(ax,az,bx,bz,kind='prop'){this._edge(ax,az,bx,bz,kind,false)}
_edge(ax,az,bx,bz,kind,solid,grp=0){const l=Math.hypot(bx-ax,bz-az);if(l<.02)return;const n=Math.max(1,Math.ceil(l/12)),tx=(bx-ax)/l,tz=(bz-az)/l;for(let i=0;i<n;i++){const s0=l*i/n,s1=l*(i+1)/n,x=ax+tx*(s0+s1)/2,z=az+tz*(s0+s1)/2,h=(s1-s0)/2,ex=Math.abs(tx*h),ez=Math.abs(tz*h);this._put(this.o.length,x-ex-.05,z-ez-.05,x+ex+.05,z+ez+.05);this.o.push({x,z,r:0,kind,e:{tx,tz,h,solid},grp})}}
// polygon with positive area2 (interior right of travel); outward normal = (tz,-tx)
poly(p,kind){const g=++this.q;for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length];this._edge(a[0],a[1],b[0],b[1],kind,true,g)}}
hit(o){if(!this.stamp||this.stamp.length<this.o.length)this.stamp=new Uint32Array(this.o.length+64);const st=++this.tick||(this.tick=1);const {x,z,yaw,hw,hl}=o,c=Math.cos(yaw),s=Math.sin(yaw),rx=c,rz=-s,fx=-s,fz=-c,R=Math.hypot(hw,hl);let best=0,bg=-1,out=null;const O=this.out;
const i0=Math.floor((x-R)/C),i1=Math.floor((x+R)/C),j0=Math.floor((z-R)/C),j1=Math.floor((z+R)/C);
for(let i=i0;i<=i1;i++)for(let j=j0;j<=j1;j++){const a=this.h.get(key(i,j));if(!a)continue;for(let k=0;k<a.length;k++){const id=a[k];if(this.stamp[id]===st)continue;this.stamp[id]=st;const q=this.o[id],dx=q.x-x,dz=q.z-z,lr=dx*rx+dz*rz,lf=dx*fx+dz*fz;let d,nx,nz;
if(!q.e){const cr=Math.max(-hw,Math.min(hw,lr)),cf=Math.max(-hl,Math.min(hl,lf)),er=lr-cr,ef=lf-cf,dd=er*er+ef*ef;if(dd>=q.r*q.r)continue;if(dd>1e-9){const m=Math.sqrt(dd);d=q.r-m;nx=-(er*rx+ef*fx)/m;nz=-(er*rz+ef*fz)/m}else{const pr=hw-Math.abs(lr),pf=hl-Math.abs(lf);if(pr<pf){d=pr+q.r;const g=lr>0?-1:1;nx=rx*g;nz=rz*g}else{d=pf+q.r;const g=lf>0?-1:1;nx=fx*g;nz=fz*g}}}
else{const e=q.e,tr=Math.abs(e.tx*rx+e.tz*rz),tf=Math.abs(e.tx*fx+e.tz*fz);if(Math.abs(lr)>hw+e.h*tr||Math.abs(lf)>hl+e.h*tf)continue;if(Math.abs(dx*e.tx+dz*e.tz)>e.h+hw*tr+hl*tf)continue;nx=e.tz;nz=-e.tx;let cd=-(dx*nx+dz*nz);const ext=hw*tf+hl*tr;if(e.solid){if(cd<-ext*.6)continue}else if(cd<0){nx=-nx;nz=-nz;cd=-cd}d=ext-cd;if(d<=0)continue}
// within one polygon keep the shallowest edge, across objects the deepest
if(q.grp&&q.grp===bg){if(d<best){best=d;O.nx=nx;O.nz=nz;O.depth=d;O.kind=q.kind}}else if(d>best){best=d;bg=q.grp||-1;O.nx=nx;O.nz=nz;O.depth=d;O.kind=q.kind;out=O}}}
return out}}

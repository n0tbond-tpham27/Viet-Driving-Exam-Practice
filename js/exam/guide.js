// guide.js — coaching visuals: ghost ribbon of the ideal rear-axle path, reference-point markers, wheel trails. Owner: yard.
// guide.show(step|null|'all') · guide.active(i) highlights one reference post · guide.trails(on) · guide.trail(state) · guide.clear()
import * as THREE from 'three';
const N=2600;
export class Guide{
constructor(ctx,yard){this.ctx=ctx;this.yard=yard;this.group=new THREE.Group();this.group.name='guide';this.t=0;this.ribbons=new Map();
this.fm=new THREE.MeshBasicMaterial({color:0x2fd0ff,transparent:true,opacity:.55,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4});this.rm=this.fm.clone();this.rm.color.set(0xff9a2e);this.pm=new THREE.MeshBasicMaterial({color:0xffe14a,transparent:true,opacity:.9});this.pa=this.pm.clone();this.pa.color.set(0x35ff7a);
this.pg=new THREE.ConeGeometry(.16,.42,12);this.pg.rotateX(Math.PI);this.posts=yard.layout.hints.map(h=>{const m=new THREE.Mesh(this.pg,this.pm);m.position.set(h.x,1.25,h.z);m.visible=false;this.group.add(m);return m});this.step=null;
const g=new THREE.BufferGeometry();this.tp=new Float32Array(N*4*4*3);this.ta=new THREE.BufferAttribute(this.tp,3).setUsage(THREE.DynamicDrawUsage);g.setAttribute('position',this.ta);const ix=new Uint32Array(N*4*6);for(let i=0;i<N*4;i++)ix.set([i*4,i*4+1,i*4+2,i*4,i*4+2,i*4+3],i*6);g.setIndex(new THREE.BufferAttribute(ix,1));g.setDrawRange(0,0);this.tm=new THREE.MeshBasicMaterial({color:0x101010,transparent:true,opacity:.55,depthWrite:false,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3});this.tmesh=new THREE.Mesh(g,this.tm);this.tmesh.frustumCulled=false;this.group.add(this.tmesh);this.n=0;this.last=new Float32Array(8);this.has=false;this.on=true}
_ribbon(leg,a,b){const Y=this.yard,pos=[],idx=[],tr=leg.track,step=.4,w=.13;let k=0;const quad=(s0,s1,w0,w1)=>{const p=tr.at(s0,{}),q=tr.at(s1,{});for(const[o,ww]of[[p,w0],[q,w1]])for(const s of[-1,1]){const x=o.x+Math.cos(o.yaw)*s*ww,z=o.z-Math.sin(o.yaw)*s*ww;pos.push(x,Math.max(0,Y.layout.hill&&Math.abs(x-Y.layout.hill.x)<2.3?Y.layout.hill.h(z):0)+.012,z)}idx.push(k,k+1,k+3,k,k+3,k+2);k+=4};
for(let s=a;s<b-1e-6;s+=step)quad(s,Math.min(b,s+step),w,w);for(let s=a+2;s<b-.8;s+=4)quad(s,s+.6,.38,.02);
const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setIndex(idx);const m=leg.dir<0?this.rm:this.fm;m.side=THREE.DoubleSide;return new THREE.Mesh(g,m)}
_step(n){if(this.ribbons.has(n))return this.ribbons.get(n);const L=this.yard.layout,g=new THREE.Group();const st=n==='all'?null:L.steps[n];const rng=st?(n===5?st.passes.map(p=>[p.in-8,p.out+4]):[[st.in-9,st.out+2]]):[[0,L.fwd.length]];
for(const leg of L.ideal){if(leg.step){if(!st||leg.step===n){if(leg.dir<0)g.add(this._ribbon(leg,0,leg.track.length))}continue}for(const[a,b]of rng){const s0=Math.max(leg.s0,a-3.3),s1=Math.min(leg.s1,b);if(s1>s0+.5)g.add(this._ribbon(leg,s0,s1))}}
g.visible=false;this.group.add(g);this.ribbons.set(n,g);return g}
show(n){if(n===this.step)return;for(const g of this.ribbons.values())g.visible=false;this.step=n;if(n!=null)this._step(n).visible=true;this.yard.layout.hints.forEach((h,i)=>{this.posts[i].visible=n==='all'||h.step===n})}
active(i){if(i===this.ai)return;this.ai=i;this.posts.forEach((p,k)=>{p.material=k===i?this.pa:this.pm})}
trail(st){if(!this.on||!st.wheels)return;const w=st.wheels;if(!this.has){for(let i=0;i<4;i++){this.last[i*2]=w[i].x;this.last[i*2+1]=w[i].z}this.has=true;return}const d=Math.hypot(w[0].x-this.last[0],w[0].z-this.last[1]);if(d<.25)return;if(d>3){this.has=false;return}
const base=(this.n%N)*48;for(let i=0;i<4;i++){const x0=this.last[i*2],z0=this.last[i*2+1],x1=w[i].x,z1=w[i].z,l=Math.hypot(x1-x0,z1-z0)||1,nx=-(z1-z0)/l*.055,nz=(x1-x0)/l*.055,h=this.yard.groundHeight(x1,z1)+.01,h0=this.yard.groundHeight(x0,z0)+.01,q=base+i*12,P=this.tp;P[q]=x0-nx;P[q+1]=h0;P[q+2]=z0-nz;P[q+3]=x0+nx;P[q+4]=h0;P[q+5]=z0+nz;P[q+6]=x1+nx;P[q+7]=h;P[q+8]=z1+nz;P[q+9]=x1-nx;P[q+10]=h;P[q+11]=z1-nz;this.last[i*2]=x1;this.last[i*2+1]=z1}
this.ta.addUpdateRange(base,48);this.ta.needsUpdate=true;this.n++;this.tmesh.geometry.setDrawRange(0,Math.min(this.n,N)*24)}
clear(){this.n=0;this.has=false;this.tmesh.geometry.setDrawRange(0,0)}
update(dt){this.t+=dt;this.fm.opacity=.42+.16*Math.sin(this.t*3);this.rm.opacity=this.fm.opacity+.1;for(const p of this.posts)if(p.visible){p.position.y=1.25+.08*Math.sin(this.t*4);p.rotation.y=this.t*2}}
dispose(){this.pg.dispose();for(const m of[this.fm,this.rm,this.pm,this.pa,this.tm])m.dispose();this.tmesh.geometry.dispose();for(const g of this.ribbons.values())g.traverse(o=>o.geometry?.dispose())}
}

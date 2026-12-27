import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {netFor} from './lanes.js';
const G=[.02,1,.42],Y=[1,.55,.02],R=[1,.045,.02],OFF=.035,GAIN=3.4;
const NONE={color:'green',remaining:99,none:true};
/** Signals(ctx,map): state(groupId)->{color,remaining}. Deterministic: everything derives from this.time. */
export class Signals{
constructor(ctx={},map=null){this.ctx=ctx;this.map=map||ctx.world?.map||null;this.time=0;this.g=new Map();this.list=[];this.forced=new Map();this.heads=[];this.group=null;if(this.map)this.setMap(this.map)}
setMap(map){this.map=map;this.g.clear();this.list.length=0;for(const j of map.junctions||[]){const s=j.signal;if(!s?.groups?.length)continue;const cycle=s.cycle||60,off=s.offset??0;for(const g of s.groups){const greens=(Array.isArray(g.green?.[0])?g.green:[g.green]).map(a=>[a[0],a[1]]);const o={id:g.id,junction:j.id,cycle,off,greens,yellow:g.yellow??3,st:{color:'red',remaining:0},t:-1};this.g.set(g.id,o);this.list.push(o)}}return this}
_eval(o){if(o.t===this.time)return o.st;o.t=this.time;const f=this.forced.get(o.id);if(f){o.st.color=f.color;o.st.remaining=f.until==null?99:Math.max(0,f.until-this.time);return o.st}
 const c=o.cycle,t=((this.time+o.off)%c+c)%c;let red=1e9;for(const[a,b]of o.greens){const len=((b-a)%c+c)%c||c,u=((t-a)%c+c)%c;if(u<len){o.st.color='green';o.st.remaining=len-u;return o.st}if(u<len+o.yellow){o.st.color='yellow';o.st.remaining=len+o.yellow-u;return o.st}red=Math.min(red,c-u)}o.st.color='red';o.st.remaining=red;return o.st}
has(id){return this.g.has(id)}
state(id){const o=this.g.get(id);return o?this._eval(o):NONE}
/** exam/missions: hold a group at a colour for `secs` (null = until released with color null) */
force(id,color,secs=null){if(!color)this.forced.delete(id);else this.forced.set(id,{color,until:secs==null?null:this.time+secs});const o=this.g.get(id);if(o)o.t=-1}
/** advance the clock so that `id` has just turned `color` with `remaining` seconds left (or its full phase) */
setPhase(id,color,remaining){const o=this.g.get(id);if(!o)return;for(let k=0;k<o.cycle*4;k++){this.time+=.25;const s=this._eval(o);if(s.color===color&&(remaining==null||s.remaining<=remaining))return}}
/** pedestrians crossing `c` (LaneNet crossing) may walk? */
pedState(c){let min=99,sig=false;const L=this.net?.L;if(L)for(const i of c.lanes){const g=c.groups?.[i]??L[i].group;if(g==null||!this.g.has(g))continue;sig=true;const s=this._eval(this.g.get(g));if(s.color!=='red')return{signal:true,walk:false,remaining:0};min=Math.min(min,s.remaining)}return{signal:sig,walk:min>3,remaining:Math.max(0,min-3)}}
async init(){this.net=netFor(this.map,this.ctx.world?.graph);if(this.ctx.scene&&typeof document!=='undefined')this.build()}
update(dt){this.time+=dt;for(const[k,f]of this.forced)if(f.until!=null&&this.time>f.until)this.forced.delete(k);if(this.lamps)this._paint()}
_atlas(){const S=128,c=document.createElement('canvas');c.width=c.height=S*4;const x=c.getContext('2d');x.fillStyle='#000';x.fillRect(0,0,S*4,S*4);
 const m=document.createElement('canvas');m.width=m.height=S;const y=m.getContext('2d');
 const SEG=[[1,1,1,1,1,1,0],[0,1,1,0,0,0,0],[1,1,0,1,1,0,1],[1,1,1,1,0,0,1],[0,1,1,0,0,1,1],[1,0,1,1,0,1,1],[1,0,1,1,1,1,1],[1,1,1,0,0,0,0],[1,1,1,1,1,1,1],[1,1,1,1,0,1,1]];
 const arrow=r=>{y.save();y.translate(64,64);y.rotate(r);y.fillRect(-8,-20,16,68);y.beginPath();y.moveTo(0,-54);y.lineTo(36,-10);y.lineTo(-36,-10);y.fill();y.restore()};
 for(let i=0;i<16;i++){y.globalCompositeOperation='source-over';y.fillStyle='#000';y.fillRect(0,0,S,S);y.fillStyle=y.strokeStyle='#fff';y.lineCap='round';
  if(i<10){y.lineWidth=17;const x0=36,x1=92,a=16,b=64,d=112,k=9,sg=[[x0+k,a,x1-k,a],[x1,a+k,x1,b-k],[x1,b+k,x1,d-k],[x0+k,d,x1-k,d],[x0,b+k,x0,d-k],[x0,a+k,x0,b-k],[x0+k,b,x1-k,b]];SEG[i].forEach((on,q)=>{if(on){y.beginPath();y.moveTo(sg[q][0],sg[q][1]);y.lineTo(sg[q][2],sg[q][3]);y.stroke()}})}
  else if(i===10){y.beginPath();y.arc(64,64,58,0,7);y.fill()}else if(i===11)arrow(-Math.PI/2);else if(i===12)arrow(Math.PI/2);else if(i===13)arrow(0);
  else{y.lineWidth=15;const P=i===14?[[64,44,64,76],[64,46,46,74],[64,46,82,74],[60,76,56,116],[68,76,72,116]]:[[64,44,60,76],[62,48,40,66],[64,48,86,64],[60,76,40,114],[60,76,84,96],[84,96,86,116]];y.beginPath();y.arc(64,22,12,0,7);y.fill();for(const p of P){y.beginPath();y.moveTo(p[0],p[1]);y.lineTo(p[2],p[3]);y.stroke()}}
  // LED dot mask
  y.globalCompositeOperation='multiply';y.fillStyle='#000';const st=8;y.globalAlpha=.45;for(let a=0;a<S;a+=st){y.fillRect(a,0,2,S);y.fillRect(0,a,S,2)}y.globalAlpha=1;
  x.drawImage(m,(i%4)*S,(i>>2)*S)}
 const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.NoColorSpace;t.anisotropy=8;return t}
_headGeo(n){const parts=[];const col=(g,r,gg,b)=>{g=g.index?g.toNonIndexed():g;const c=new Float32Array(g.attributes.position.count*3);for(let i=0;i<c.length;i+=3){c[i]=r;c[i+1]=gg;c[i+2]=b}g.setAttribute('color',new THREE.BufferAttribute(c,3));g.deleteAttribute('uv');return g};
 const H=n*.36+.06;parts.push(col(new THREE.BoxGeometry(.4,H,.2).translate(0,0,.1),.03,.032,.035));parts.push(col(new THREE.BoxGeometry(.56,H+.16,.02).translate(0,0,.12),.02,.022,.025));
 for(let i=0;i<n;i++){const v=new THREE.CylinderGeometry(.17,.17,.22,14,1,true,Math.PI*.5-.25,Math.PI+.5).rotateX(Math.PI/2);v.rotateZ(Math.PI);v.scale(1,1,1).translate(0,((n-1)/2-i)*.36,-.1);parts.push(col(v,.03,.032,.035))}
 return mergeGeometries(parts)}
build(){this.dispose();const net=this.net,L=net.L,ctx=this.ctx;const G0=this.group=new THREE.Group();G0.name='signals';
 const poles=[],heads3=[],boxes=[],lamps=[];this.heads=[];
 const place=(arr,x,y,z,yaw,sx=1,sy=1,sz=1,rz=0)=>{const m=new THREE.Matrix4();m.compose(new THREE.Vector3(x,y,z),new THREE.Quaternion().setFromEuler(new THREE.Euler(0,yaw,rz,'YXZ')),new THREE.Vector3(sx,sy,sz));arr.push(m)};
 // head at world (x,y,z), face looks toward direction yaw (−Z local = facing dir)
 const lampAt=(h,ox,oy,size,cell,role)=>{const c=Math.cos(h.yaw),s=Math.sin(h.yaw);const oz=-.012+(h.oz||0);lamps.push({x:h.x+ox*c+oz*s,y:h.y+oy,z:h.z-ox*s+oz*c,yaw:h.yaw,size,cell,role,h});return lamps.length-1};
 const addHead=(x,y,z,yaw,group,turn,count,side)=>{const h={x,y,z,yaw,group,ped:null,key:null,l:[]};place(heads3,x,y,z,yaw);const cell=turn==='left'?11:turn==='right'?12:turn==='through'?13:10;
  h.l.push(lampAt(h,0,.36,.3,cell,'r'),lampAt(h,0,0,.3,cell,'y'),lampAt(h,0,-.36,.3,cell,'g'));
  if(count){const ox=side*.62;const c=Math.cos(yaw),s=Math.sin(yaw);place(boxes,x+ox*c+.09*s,y+.06,z-ox*s+.09*c,yaw,.66,.62,.18);h.l.push(lampAt(h,ox-.145,.06,.5,0,'d1'),lampAt(h,ox+.145,.06,.5,0,'d0'));h.l.slice(-2).forEach(i=>lamps[i].sx=.56)}
  this.heads.push(h)};
 // ---- approaches
 const ap=new Map();for(const l of L){if(l.temp||l.isRev||l.junction)continue;const gs=new Map();if(l.group!=null&&this.g.has(l.group))gs.set(l.group,new Set());for(const k of l.next){const c=L[k],g=c.group??l.group;if(g!=null&&this.g.has(g)){if(!gs.has(g))gs.set(g,new Set());gs.get(g).add(c.turn||'through')}}if(!gs.size)continue;const key=l.road+':'+l.dir;if(!ap.has(key))ap.set(key,{lanes:[],gs:new Map()});const a=ap.get(key);a.lanes.push(l);for(const[g,t]of gs){if(!a.gs.has(g))a.gs.set(g,new Set());t.forEach(u=>a.gs.get(g).add(u))}}
 const o={};for(const a of ap.values()){a.lanes.sort((p,q)=>p.latR-q.latR);const l=a.lanes[0];net.at(l,l.stopS,o);const fx=o.fx,fz=o.fz,rx=-fz,rz=fx;const yaw=Math.atan2(fx,fz);// face looks back toward drivers: dir=-f → yaw=atan2(f.x,f.z)
  const gl=[...a.gs].map(([id,t])=>({id,turn:t.size===1&&!t.has('through')?[...t][0]:null})).sort((p,q)=>(p.turn?1:0)-(q.turn?1:0));if(gl.length===1)gl[0].turn=null;const main=gl[0];
  const W=l.latR+l.latL,kerb=l.latR+.55;const px=o.x+rx*kerb+fx*1.2,pz=o.z+rz*kerb+fz*1.2;const mast=W>=5.5;const top=mast?6.1:3.7;
  place(poles,px,.15+top/2,pz,0,mast?1.5:1,top,mast?1.5:1);place(boxes,px,.42,pz,yaw,.34,.6,.34);
  addHead(px-fx*.17,2.75,pz-fz*.17,yaw,main.id,main.turn,true,1);
  if(mast){const reach=Math.min(W-.8,8.5);const cx=px-rx*reach/2,cz=pz-rz*reach/2;place(poles,cx,5.9,cz,yaw,.8,reach,.8,Math.PI/2);addHead(px-rx*(reach-.5)-fx*.2,5.75,pz-rz*(reach-.5)-fz*.2,yaw,main.id,main.turn,true,1);
   gl.slice(1,3).forEach((g,i)=>{const r=reach-2.3-i*1.5;if(r>.8)addHead(px-rx*r-fx*.2,5.75,pz-rz*r-fz*.2,yaw,g.id,g.turn,false,1)})}
  else gl.slice(1,2).forEach(g=>addHead(px-fx*.17,3.95,pz-fz*.17,yaw,g.id,g.turn,false,1));
  // far-side repeater
  let far=null;for(const q of a.lanes)for(const k of q.next){const c=L[k];if((c.turn||'through')==='through'&&c.next.length){far=L[c.next[0]];break}}
  if(far&&W>=5.5){let b=far,g=0;while(b.right>=0&&g++<6)b=L[b.right];net.at(b,.5,o);if(o.fx*fx+o.fz*fz>.7){const x=o.x-o.fz*(b.latR+.5),z=o.z+o.fx*(b.latR+.5);place(poles,x,.15+1.95,z,0,1,3.9,1);addHead(x-fx*.17,3.3,z-fz*.17,yaw,main.id,main.turn,false,1)}}}
 // ---- pedestrian heads
 for(const c of net.cross){c.groups={};let sig=false;for(const i of c.lanes){const l=L[i];const at=l.cross.find(e=>e.c===c);if(at&&at.s>l.len*.5){const g=l.group??(l.next.length?L[l.next[0]].group:null);if(g!=null&&this.g.has(g)){c.groups[i]=g;sig=true}}}
  if(!sig)continue;for(const[p,q]of[[c.a,c.b],[c.b,c.a]]){const dx=p[0]-q[0],dz=p[1]-q[1],d=Math.hypot(dx,dz)||1,ux=dx/d,uz=dz/d;const x=p[0]+c.fx*(c.half+.35),z=p[1]+c.fz*(c.half+.35);const yaw=Math.atan2(ux,uz);place(poles,x,.15+1.35,z,0,.8,2.7,.8);const h={x:x-ux*.2,y:2.45,z:z-uz*.2,yaw,ped:c,l:[]};place(boxes,h.x+ux*.09,h.y,h.z+uz*.09,yaw,.36,.68,.18);h.l.push(lampAt(h,0,.16,.29,14,'pr'),lampAt(h,0,-.16,.29,15,'pg'));this.heads.push(h)}}
 if(!lamps.length)return;
 const inst=(geo,mat,arr)=>{const m=new THREE.InstancedMesh(geo,mat,arr.length);arr.forEach((a,i)=>m.setMatrixAt(i,a));m.castShadow=true;m.receiveShadow=true;m.frustumCulled=false;G0.add(m);return m};
 const steel=new THREE.MeshStandardMaterial({color:0x8d9296,roughness:.55,metalness:.6}),dark=new THREE.MeshStandardMaterial({color:0x0c0d0f,roughness:.6,metalness:.1});
 inst(new THREE.CylinderGeometry(.062,.075,1,10),steel,poles);inst(this._headGeo(3),new THREE.MeshStandardMaterial({vertexColors:true,roughness:.6,side:THREE.DoubleSide}),heads3);if(boxes.length)inst(new THREE.BoxGeometry(1,1,1),dark,boxes);
 const pg=new THREE.PlaneGeometry(1,1).rotateY(Math.PI);const cells=new Float32Array(lamps.length);this.cellAttr=new THREE.InstancedBufferAttribute(cells,1);this.cellAttr.setUsage(THREE.DynamicDrawUsage);pg.setAttribute('aCell',this.cellAttr);
 const mat=new THREE.MeshBasicMaterial({map:this._atlas(),toneMapped:false});mat.onBeforeCompile=s=>{s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nattribute float aCell;').replace('#include <uv_vertex>','#include <uv_vertex>\nvMapUv=vec2((mod(aCell+.5,4.)-.5+uv.x)*.25,1.-(floor((aCell+.5)/4.)+1.-uv.y)*.25);')};
 const m=this.lamps=new THREE.InstancedMesh(pg,mat,lamps.length);m.frustumCulled=false;const M=new THREE.Matrix4(),q=new THREE.Quaternion(),e=new THREE.Euler();lamps.forEach((l,i)=>{M.compose(new THREE.Vector3(l.x,l.y,l.z),q.setFromEuler(e.set(0,l.yaw,0)),new THREE.Vector3(l.size*(l.sx||1),l.size,1));m.setMatrixAt(i,M);cells[i]=l.cell;m.setColorAt(i,new THREE.Color(OFF,OFF,OFF))});m.instanceColor.setUsage(THREE.DynamicDrawUsage);G0.add(m);this.L=lamps;
 ctx.scene.add(G0);this._paint()}
_c(i,c,k){const a=this.lamps.instanceColor.array;a[i*3]=c[0]*k;a[i*3+1]=c[1]*k;a[i*3+2]=c[2]*k}
_paint(){let dirty=false;for(const h of this.heads){if(h.ped){const s=this.pedState(h.ped),blink=s.walk&&s.remaining<4&&(this.time*2%1)>.5;const k=(s.walk?1:0)+(blink?2:0);if(k===h.key)continue;h.key=k;this._c(h.l[0],R,s.walk?OFF:GAIN*.8);this._c(h.l[1],G,s.walk&&!blink?GAIN*.8:OFF);dirty=true;continue}
  const s=this.state(h.group),n=Math.ceil(s.remaining),k=(s.color==='red'?0:s.color==='yellow'?1000:2000)+n;if(k===h.key)continue;h.key=k;dirty=true;
  this._c(h.l[0],R,s.color==='red'?GAIN:OFF);this._c(h.l[1],Y,s.color==='yellow'?GAIN:OFF);this._c(h.l[2],G,s.color==='green'?GAIN:OFF);
  if(h.l.length>3){const c=s.color==='red'?R:s.color==='yellow'?Y:G,v=Math.min(99,n);this.cellAttr.array[h.l[3]]=v%10;this.cellAttr.array[h.l[4]]=(v/10)|0;this._c(h.l[3],c,GAIN*.8);this._c(h.l[4],c,v>9?GAIN*.8:0);}}
 if(dirty){this.lamps.instanceColor.needsUpdate=true;this.cellAttr.needsUpdate=true}}
dispose(){if(this.group){this.group.removeFromParent();this.group.traverse(o=>{o.geometry?.dispose();o.material?.map?.dispose?.();o.material?.dispose?.()});this.group=null;this.lamps=null;this.heads=[]}}
}

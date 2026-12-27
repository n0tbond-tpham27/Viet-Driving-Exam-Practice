// Instanced props: one InstancedMesh per (type, LOD, material); visible instances are re-gathered from 48 m cells when the camera moves/turns.
import * as THREE from 'three';
const CS=48,CR=34;
// a ring LOD has nothing inside the small shadow cascades: draw zero instances there (three issues no call for 0)
function ringSkip(r,o,cam,sc){this._n=this.count;if(sc.right*1.9<this.userData.r0())this.count=0}
// very detailed near LODs only cast into the sharpest cascade
function nearOnly(r,o,cam,sc){this._n=this.count;if(sc.right>24)this.count=0}
function ringBack(){this.count=this._n}
export class Pool{
constructor(group){this.group=group;this.types=new Map();this.px=1e9;this.pz=1e9;this.fx=0;this.fz=0;this.scale=1;this.dirty=true;this.drawn=0}
/** def:{lods:[{parts:[{geo,mat,layer?}],max}],back:metres kept behind camera,shadow:LODs casting shadows,scaleFar:bool} */
type(name,def){this.types.set(name,{name,...def,cells:new Map(),n:0,tint:false});return this}
has(n){return this.types.has(n)}
add(name,x,y,z,yaw=0,s=1,sy=s,tint=null){const t=this.types.get(name);if(!t)return;const k=Math.floor(x/CS)+','+Math.floor(z/CS);let c=t.cells.get(k);if(!c)t.cells.set(k,c={x:(Math.floor(x/CS)+.5)*CS,z:(Math.floor(z/CS)+.5)*CS,m:[],c:[]});const a=Math.cos(yaw),b=Math.sin(yaw);c.m.push(a*s,0,-b*s,0,0,sy,0,0,b*s,0,a*s,0,x,y,z,1);if(tint)t.tint=true;c.c.push(tint?tint[0]:1,tint?tint[1]:1,tint?tint[2]:1);t.n++}
finalize(){for(const t of this.types.values()){t.list=[...t.cells.values()];for(const c of t.list){c.m=new Float32Array(c.m);c.c=new Float32Array(c.c);c.n=c.m.length/16}if(!t.n)continue;t.lods.forEach((l,i)=>{l.cap=Math.min(t.n,256);l.count=0;l.im=[];this._alloc(t,l,i)})}this.dirty=true}
_alloc(t,l,i){const old=l.a;l.a=new THREE.InstancedBufferAttribute(new Float32Array(l.cap*16),16);l.a.setUsage(THREE.DynamicDrawUsage);if(t.tint)l.ca=new THREE.InstancedBufferAttribute(new Float32Array(l.cap*3).fill(1),3);if(old)l.a.array.set(old.array);
for(const m of l.im){this.group.remove(m);m.dispose()}l.im=l.parts.map(p=>{const m=new THREE.InstancedMesh(p.geo,p.mat,1);m.instanceMatrix=l.a;if(t.tint)m.instanceColor=l.ca;m.frustumCulled=false;m.castShadow=l.cast!==undefined?(typeof l.cast==='function'?l.cast(p):l.cast):!!t.shadow&&i<t.shadow;if(m.castShadow&&i){m.onBeforeShadow=ringSkip;m.onAfterShadow=ringBack;m.userData.r0=()=>t.lods[i-1].max*this.scale}if(m.castShadow&&l.castNear){m.onBeforeShadow=nearOnly;m.onAfterShadow=ringBack}m.receiveShadow=i===0;m.layers.set(p.layer??t.layer??0);m.count=0;m.visible=false;m.name='pool:'+t.name+i;this.group.add(m);return m})}
/** camera position + horizontal view dir */
refresh(x,z,fx,fz,force){if(!force&&!this.dirty&&(x-this.px)**2+(z-this.pz)**2<9&&fx*this.fx+fz*this.fz>.975)return false;this.dirty=false;this.px=x;this.pz=z;this.fx=fx;this.fz=fz;const q=this.scale;this.drawn=0;
for(const t of this.types.values()){if(!t.n)continue;const L=t.lods,nl=L.length;for(let i=0;i<nl;i++)L[i].count=0;const far=L[nl-1].max*q,bk=t.back||60;
for(const c of t.list){const dx=c.x-x,dz=c.z-z,d=Math.hypot(dx,dz);if(d>far+CR)continue;if(d>bk+CR&&dx*fx+dz*fz<d*.2-CR)continue;const m=c.m;
for(let k=0;k<c.n;k++){const o=k*16,e=Math.hypot(m[o+12]-x,m[o+14]-z);if(e>far)continue;
// density fall-off: thin out the last 40 % of the range for decorative types
if(t.thin&&e>far*.6&&((k*7+3)%10)/10<(e/far-.6)*2)continue;
let i=0;while(i<nl-1&&e>L[i].max*q)i++;const l=L[i];if(l.count>=l.cap){l.cap=Math.min(t.n,l.cap*2);this._alloc(t,l,i)}const a=l.a.array,p=l.count*16;for(let w=0;w<16;w++)a[p+w]=m[o+w];if(t.tint){const g=l.ca.array,h=l.count*3;g[h]=c.c[k*3];g[h+1]=c.c[k*3+1];g[h+2]=c.c[k*3+2]}l.count++}}
for(let i=0;i<nl;i++){const l=L[i];if(l.count){l.a.clearUpdateRanges();l.a.addUpdateRange(0,l.count*16);l.a.needsUpdate=true;if(t.tint){l.ca.clearUpdateRanges();l.ca.addUpdateRange(0,l.count*3);l.ca.needsUpdate=true}}for(const m of l.im){m.count=l.count;m.visible=l.count>0}this.drawn+=l.count}}
return true}
dispose(){for(const t of this.types.values())for(const l of t.lods)for(const m of l.im||[])m.dispose()}}
/** Distance-streams an already built map-wide InstancedMesh (e.g. road signs): keeps the full instance data and packs only near instances. */
export class Stream{constructor(){this.l=[];this.scale=1;this.x=1e9;this.z=1e9}
add(m,max){const n=m.count,at=[m.instanceMatrix];if(m.instanceColor)at.push(m.instanceColor);for(const k in m.geometry.attributes)if(m.geometry.attributes[k].isInstancedBufferAttribute)at.push(m.geometry.attributes[k]);for(const a of at)a.setUsage(THREE.DynamicDrawUsage);m.frustumCulled=false;this.l.push({m,n,max,at,src:at.map(a=>a.array.slice()),M:at[0].array.slice()})}
refresh(x,z,force){if(!force&&(x-this.x)**2+(z-this.z)**2<64)return;this.x=x;this.z=z;for(const e of this.l){const r2=(e.max*this.scale)**2,M=e.M;let c=0;for(let i=0;i<e.n;i++){const dx=M[i*16+12]-x,dz=M[i*16+14]-z;if(dx*dx+dz*dz>r2)continue;for(let a=0;a<e.at.length;a++){const k=e.at[a].itemSize,s=e.src[a],d=e.at[a].array;for(let w=0;w<k;w++)d[c*k+w]=s[i*k+w]}c++}e.m.count=c;e.m.visible=c>0;for(const a of e.at){a.clearUpdateRanges();a.addUpdateRange(0,c*a.itemSize);a.needsUpdate=true}}}}
/** bake a GLTF scene into parts [{geo,mat}] with float attributes and node transforms applied */
export function bake(scene,{rotY=0}={}){scene.updateMatrixWorld(true);const parts=[],R=new THREE.Matrix4().makeRotationY(rotY);scene.traverse(o=>{if(!o.isMesh)return;const g=o.geometry.clone();for(const k of Object.keys(g.attributes)){const a=g.attributes[k];if(k==='position'||k==='normal'||k==='tangent'){const f=new Float32Array(a.count*a.itemSize);for(let i=0;i<a.count;i++)for(let j=0;j<a.itemSize;j++)f[i*a.itemSize+j]=a.getComponent(i,j);g.setAttribute(k,new THREE.BufferAttribute(f,a.itemSize))}}g.applyMatrix4(R.clone().multiply(o.matrixWorld));if(g.attributes.normal)g.normalizeNormals();g.computeBoundingSphere();parts.push({geo:g,mat:o.material})});return parts}

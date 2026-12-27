// class City — World implementation for data/maps/<id>.json. See ARCHITECTURE.md "World interface".
//   const w = new City(ctx, mapJson); await w.init({onProgress:(p,label)=>{}}); scene.add(w.group)   (or City.load(ctx,id,opts))
//   w.lamps [{x,y,z,yaw}] heads · w.busStops · w.stats · w.update(dt,playerPos) culls/streams by ctx.camera
//   collide(): normal pushes the vehicle OUT of the obstacle. buildMinimap(mapJson) → canvas (see minimap.js)
import * as THREE from 'three';
import {Chunks,Raster} from './util.js';
import {rasterize,buildGround,buildMarkings,buildWear,isRoadCode,SURF} from './ground.js';
import {buildBuildings} from './buildings.js';
import {registerProps,placeProps} from './props.js';
import {grime,wearAtlas,detailAtlas,signAtlas} from './textures.js';
import {foliageMaterials} from './trees.js';
import {Colliders} from './collide.js';
import {Pool,Stream} from './pool.js';
export {buildMinimap} from './minimap.js';
const Q={low:{d:.5,far:480},medium:{d:.75,far:700},high:{d:1,far:950},ultra:{d:1.45,far:1400}};
// visible distance (m) per material layer, before quality scaling
const FAR={sidewalk:340,concrete:430,grass:480,asphalt_worn:420,asphalt:820,water:800,wear:130,paint_white:330,paint_yellow:330,curb:420,det:170,sign:300,cable:150,vcg:420};
function freeArr(){this.array=new this.array.constructor(0)} // CPU copy is not needed after upload
// Ground is invisible from below, so the planar-reflection camera skips it (City.update marks that camera's layers).
class GroundLayers extends THREE.Layers{test(l){return !l.noGround&&super.test(l)}}
export class City{
static async load(ctx,id,opts){let m;try{m=await ctx.assets.json(`data/maps/${id}.json`)}catch(e){console.warn('world: map',id,'missing, using synthetic',e.message);m=(await import('./synth.js')).synthMap()}const c=new City(ctx,m);await c.init(opts);return c}
constructor(ctx,map){this.ctx=ctx;this.map=map;this.id=map.id;this.name=map.name;this.nameVi=map.nameVi;this.bounds=map.bounds;this.spawns=map.spawns||[];this.group=new THREE.Group();this.group.name='city';this.graph=null; // set in init()
this.lamps=[];this.busStops=[];this.col=new Colliders();this.wind={value:0};this.meshes=[];this.roadN=new Map();this.ras=new Raster(map.bounds);this.off=[];this.stats={};this._v=new THREE.Vector3();this._cx=1e9;this._cz=1e9;this.q=Q[ctx.settings?.get('quality')]||Q.high;
let a=0,b=0;for(const r of map.roads)for(let i=1;i<r.pts.length;i++){const dx=r.pts[i][0]-r.pts[i-1][0],dz=r.pts[i][1]-r.pts[i-1][1],l=Math.hypot(dx,dz)||1,t=4*Math.atan2(dz,dx);a+=Math.cos(t)*l;b+=Math.sin(t)*l}const t=Math.atan2(b,a)/4;this.cs=Math.cos(t);this.sn=Math.sin(t)}
_mats(){const M=this.ctx.materials,g=grime(),white=new THREE.MeshStandardMaterial({color:0x999999});const fb={asphalt:0x4a4a4c,asphalt_worn:0x565451,concrete:0x9b978e,sidewalk:0x9a8a7c,curb:0xa9a69e,grass:0x4d6630,water:0x24332a,paint_white:0xe2e1da,paint_yellow:0xe0a010,lamp_glow:0xffe8c0},cache={};
const get=n=>{if(M)try{return n==='facade'?M.facade():n==='facadeC'?M.facade({vertexColors:true}):M.get(n)}catch(e){console.warn('world: material',n,e.message)}return cache[n]||(cache[n]=n.startsWith('facade')?new THREE.MeshStandardMaterial({color:0xd9cfb8}):fb[n]!==undefined?new THREE.MeshStandardMaterial({color:fb[n],roughness:.9,...(n.startsWith('paint')?{polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-4}:{})}):white)};
const det=new THREE.MeshStandardMaterial({map:detailAtlas(),vertexColors:true,alphaTest:.5,side:THREE.DoubleSide,roughness:.78}),st=signAtlas(),sign=new THREE.MeshStandardMaterial({map:st,vertexColors:true,emissiveMap:st,emissive:0xffffff,emissiveIntensity:0,roughness:.55}),vc=new THREE.MeshStandardMaterial({map:g,vertexColors:true,roughness:.88});
const wear=new THREE.MeshStandardMaterial({map:wearAtlas(),transparent:true,depthWrite:false,roughness:.85,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2});
for(const m of[det,sign,vc,wear])m.userData.world=true;const F=foliageMaterials(this),lamp=new THREE.MeshStandardMaterial({color:0xcfd2cf,emissive:0xffd9a0,emissiveIntensity:0,roughness:.35});this._foliage=F;return{get,det,sign,vc,wear,cable:det,leaf:F.leaf,bark:F.bark,lamp}}
async init({onProgress}={}){const t0=performance.now(),say=(p,l)=>(onProgress||this.onProgress)?.(p,l);let last=performance.now();const pause=()=>new Promise(r=>{const c=new MessageChannel();c.port1.onmessage=()=>{c.port1.close();r()};c.port2.postMessage(0)});
const run=async(gen,a,b,label)=>{const t=performance.now();say(a,label);let i=0;for(const v of gen){i++;if(performance.now()-last>24){say(typeof v==='number'?a+(b-a)*v:a+(b-a)*(1-1/(1+i*.12)),label);await pause();last=performance.now()}}this.stats[label]=Math.round(performance.now()-t)};
if(!this.graph)try{const {LaneGraph}=await import('./graph.js');this.graph=new LaneGraph(this.map)}catch(e){console.warn('world: LaneGraph',e.message)}
this.mats=this._mats();this.pool=new Pool(this.group);this.pool.scale=this.q.d;this.stream=new Stream();this.stream.scale=Math.max(.8,this.q.d);const props=registerProps(this).catch(e=>console.warn('world: props',e));
this.g=new Chunks(300);this.b=new Chunks(200);this.d=new Chunks(90);
rasterize(this);await pause();
await run(buildGround(this),.03,.3,'Roads & pavements');await run(buildMarkings(this),.3,.36,'Road markings');await run(buildWear(this),.36,.42,'Wear');
await run(buildBuildings(this),.42,.7,'Buildings');await props;await run(placeProps(this),.7,.86,'Street life');
await run(this._flush(),.86,.96,'Uploading');this.pool.finalize();this._floor();await this._signs();
const b=this.ctx.bus;if(b)this.off.push(b.on('env:change',()=>this._night()));const s=this.ctx.settings;if(s?.onChange)this.off.push(s.onChange('quality',v=>this.setQuality(v)));this._night();this.ready=true;
this.stats.total=Math.round(performance.now()-t0);say(1,'Ready');return this}
*_flush(){let tris=0;const own={vc:1,wear:1,det:1,sign:1,cable:1};let n=0;for(const[set,tag]of[[this.g,'g'],[this.b,'b'],[this.d,'d']]){for(const c of set.m.values()){for(const k in c){const B=c[k];if(B.empty)continue;const geo=B.geometry(),m=new THREE.Mesh(geo,own[k]?this.mats[k]:this.mats.get(k));m.name=tag+':'+k;m.matrixAutoUpdate=false;for(const a in geo.attributes)geo.attributes[a].onUpload(freeArr);geo.index.onUpload(freeArr);const ground=tag==='g';m.receiveShadow=k!=='cable';m.castShadow=k==='facade'||tag==='b'||k==='det';m.renderOrder=k==='wear'?1:k.startsWith('paint')?2:0;if(k==='cable')m.layers.set(1);if(ground){m.layers=new GroundLayers()}const s=geo.boundingSphere;m.userData={x:s.center.x,z:s.center.z,r:s.radius,far:FAR[ground&&k==='vc'?'vcg':k]||0};tris+=B.ni/3;this.meshes.push(m);this.group.add(m);c[k]=null;if(++n%12===0)yield}}set.m.clear()}this.stats.built=tris;this.stats.meshes=this.meshes.length;this.group.traverse(o=>{if(o.isMesh&&!o.isInstancedMesh)o.updateMatrixWorld()})}
/** cheap plane under everything: fills the distance beyond the detailed ground */
_floor(){const b=this.bounds,w=b[2]-b[0]+3000,h=b[3]-b[1]+3000,g=new THREE.PlaneGeometry(w,h).rotateX(-Math.PI/2),u=g.attributes.uv;for(let i=0;i<4;i++)u.setXY(i,g.attributes.position.getX(i),g.attributes.position.getZ(i));const m=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color:0x5f6350,roughness:1}));m.position.set((b[0]+b[2])/2,-1.6,(b[1]+b[3])/2);m.name='floor';m.updateMatrixWorld();this.group.add(m);this.floor=m;m.layers=new GroundLayers()}
async _signs(){const S=this.ctx.signs;if(!S)return;const add=async v=>{v=await v;for(const o of Array.isArray(v)?v:[v])if(o?.isObject3D){this.group.add(o);o.traverse(m=>{if(!m.isMesh)return;if(m.isInstancedMesh){this.stream.add(m,/lane|gantry|board/.test(m.name)?320:/plate/.test(m.name)?150:240);m.castShadow=/pole/.test(m.name)&&!/plate/.test(m.name)}else m.castShadow=false})}};
try{await(S.init?.()??S.ready);await add(S.buildInstanced?.(this.map.signs||[]))}catch(e){console.warn('world: signs',e)}
for(const s of this.map.signs||[])this.col.circ(s.x,s.z,.06,'prop');
try{await add(S.streetPlates?.(this.plates()))}catch(e){console.warn('world: plates',e)}}
/** street-name plates at junction corners: [{text,x,z,yaw}] — yaw = way the face looks (toward approaching traffic) */
plates(){const o=[],seen=new Set();for(const j of this.map.junctions){for(const r of this.map.roads){if(!r.name||r.pts.length<2)continue;for(const e of[0,1]){const p=e?r.pts[r.pts.length-1]:r.pts[0],q=e?r.pts[r.pts.length-2]:r.pts[1];if(Math.abs(p[0]-j.x)>40||Math.abs(p[1]-j.z)>40)continue;const k=j.id+r.name;if(seen.has(k))continue;let near=1e9;for(const v of j.poly)near=Math.min(near,Math.hypot(v[0]-p[0],v[1]-p[1]));if(near>r.width/2+4)continue;seen.add(k);const l=Math.hypot(q[0]-p[0],q[1]-p[1])||1,dx=(q[0]-p[0])/l,dz=(q[1]-p[1])/l,sd=r.width/2+.6;for(const s of[1,-1]){const x=p[0]+dx*1.6-dz*sd*s,z=p[1]+dz*1.6+dx*sd*s;if(this.isRoad(x,z))continue;o.push({text:r.name,x,z,yaw:Math.atan2(-dx,-dz)+Math.PI/2,junction:j.id});break}}}}return o}
setQuality(v){this.q=Q[v]||Q.high;this.pool.scale=this.q.d;this.pool.dirty=true;this.stream.scale=Math.max(.8,this.q.d);this.stream.x=1e9;this._cx=1e9}
_night(){const e=this.ctx.env,t=e?.time??this.ctx.settings?.get?.('time'),n=e?.isNight?1:t==='dusk'?.45:0;this.mats.sign.emissiveIntensity=n*.95;this.mats.lamp.emissiveIntensity=n*14;this.night=n}
isRoad(x,z){return isRoadCode(this.ras.get(x,z))}
groundHeight(x,z){const v=this.ras.get(x,z);return isRoadCode(v)?0:v===5?-.9:.15}
groundNormal(x,z,out){if(!out)return null;out.x=0;out.y=1;out.z=0;return out}
surface(x,z){const v=this.ras.get(x,z);return v===0&&this.veg?.(x,z)?'grass':SURF[v]}
collide(o){return this.col.hit(o)}
update(dt,p){if(!this.ready)return;this.wind.value+=dt;const rc=this.ctx.pipeline?.reflection?.cam;if(rc)rc.layers.noGround=true;const sun=this.ctx.env?.sun,lu=this.leafU;if(sun&&lu){lu.uSunD.value.copy(sun.position).normalize();lu.uSunC.value.copy(sun.color).multiplyScalar(this.ctx.env.isNight?0:sun.intensity)}const c=this.ctx.camera;let x=p?.x??0,z=p?.z??0,fx=0,fz=-1;if(c){const e=c.matrixWorld.elements;x=e[12];z=e[14];const l=Math.hypot(e[8],e[10]);if(l>.05){fx=-e[8]/l;fz=-e[10]/l}}
this.pool.refresh(x,z,fx,fz);this.stream.refresh(x,z);
if((x-this._cx)**2+(z-this._cz)**2>64){this._cx=x;this._cz=z;const q=this.q;for(const m of this.meshes){const u=m.userData,d=Math.hypot(u.x-x,u.z-z)-u.r;m.visible=d<(u.far?Math.min(q.far,u.far*q.d):q.far)}}}
dispose(){for(const f of this.off)f?.();this._foliage?.dispose();this.pool.dispose();for(const m of this.meshes)m.geometry.dispose();for(const k of['det','sign','vc','wear','lamp']){const m=this.mats[k];m.map?.dispose();m.dispose()}this.group.removeFromParent();this.meshes.length=0;this.ras.t.length=0}}

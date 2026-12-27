// Street life: poles + cable bundles, lamps, trees, parked motorbikes, vendors, planters, median shrubs/fences.
import * as THREE from 'three';
import {GB,area2,clean,cumLen,at,hash2,inPoly,rng,polyLen} from './util.js';
import {DET} from './textures.js';
import {treeGeos,palmGeos,tuftGeo} from './trees.js';
import {bake} from './pool.js';
import {isRoadCode,S} from './ground.js';
const W=[DET.white[0],DET.white[1]],DO={col:true};
const gb=()=>{const g=new GB(DO);g.fu=W;return g};
const cards=(G,cell,w,h,y0,n,col=0xffffff,lean=0)=>{G.fu=null;G.color(col);for(let i=0;i<n;i++){const a=i/n*Math.PI+.3,c=Math.cos(a)*w/2,s=Math.sin(a)*w/2,l=lean*(i&1?1:-1);const q=G.nv;G.quad([-c,y0,-s],[c,y0,s],[c+s*l,y0+h,s-c*l],[-c+s*l,y0+h,-s-c*l],...cell);for(let k=q;k<G.nv;k++){G.n[k*4]=0;G.n[k*4+1]=127;G.n[k*4+2]=0}}G.fu=W};
/** procedural geometries, all standing on y=0, front = -Z */
export function geos(){const o={};
const lamp=(H,arm)=>{const g=gb();g.color(0x8f979b);g.box(0,0,0,.25,.2,.2,0);g.tube([0,.2,0],[0,H-.6,0],.095,.055,8);g.tube([0,H-.65,0],[0,H+.05,-arm*.45],.05,.042,6);g.tube([0,H+.05,-arm*.45],[0,H+.18,-arm],.042,.035,6);g.color(0x5f666a);g.box(0,-arm-.12,H+.12,H+.22,.14,.36,0,true);const e=gb();e.box(0,-arm-.14,H+.095,H+.125,.11,.28,0,true);return[g,e]};
[o.lamp,o.lampGlow]=lamp(8.8,2);[o.lampS,o.lampSGlow]=lamp(6.4,1.3);
{const g=gb();g.color(0xa9a59b);g.tube([0,-.05,0],[0,9.4,0],.17,.105,8,true);g.color(0x6c6e6e);g.box(0,0,8.7,8.8,.9,.05,0,true);g.box(0,0,7.5,7.58,.55,.05,0,true);g.color(0x7b4a35);for(const x of[-.8,-.3,.3,.8])g.tube([x,8.8,0],[x,8.98,0],.05,.03,6,true);g.color(0x55595b);g.box(.2,.1,5.9,6.5,.22,.14,0,true);g.box(-.22,.08,5.2,5.65,.16,.12,0,true);g.box(0,.2,4.6,4.95,.14,.1,0,true);g.color(0xf0d040);g.box(0,-.165,1.9,2.2,.1,.004,0);
o.poleFar=new GB(DO);for(const k of['p','n','u','c','i'])o.poleFar[k]=g[k].slice();o.poleFar.nv=g.nv;o.poleFar.ni=g.ni;o.poleFar.cap=g.cap;o.poleFar.icap=g.icap;
// slack coils of spare fibre
g.color(0x151515);for(const[y,r]of[[6.95,.36],[6.35,.28]])for(let k=0;k<3;k++){const n=12;let p=null;for(let i=0;i<=n;i++){const a=i/n*6.283,q=[.12+Math.cos(a)*(r+k*.03),y+Math.sin(a)*(r+k*.02),-.2-k*.03];if(p)g.tube(p,q,.013,.013,3);p=q}}o.pole=g}
{const g=gb();g.color(0x9ca29f);g.box(0,0,.12,1.45,.42,.22,0);g.color(0x7e8682);g.box(0,0,0,.12,.46,.26,0);g.color(0xe8c21a);g.box(0,-.222,.95,1.15,.12,.004,0);g.color(0x5f6663);g.box(0,-.223,.18,1.4,.006,.004,0);o.cabinet=g}
{const g=gb();g.color(0xb31d17);g.tube([0,0,0],[0,.62,0],.1,.09,8,true);g.tube([0,.62,0],[0,.74,0],.12,.04,8,true);g.tube([-.2,.45,0],[.2,.45,0],.06,.06,6,true);o.hydrant=g}
{const g=gb();g.color(0xb9b2a4);g.box(0,0,0,.42,.45,.45,0);g.color(0x3b2f22);g.box(0,0,.42,.43,.4,.4,0);cards(g,DET.bush,1.05,.95,.38,3);o.planter=g}
{const g=gb();g.color(0x8f4a2f);g.tube([0,0,0],[0,.36,0],.15,.22,9);cards(g,DET.fern,.95,.9,.3,3);o.pot=g}
{const g=gb();cards(g,DET.bush,1.35,.8,-.05,3,0xffffff,.1);o.shrub=g}
{const g=gb();cards(g,DET.flower,1.35,.62,-.03,2,0xffffff,.1);o.flower=g}
{const g=gb();const cols=[0xc8372d,0xf0ece2];g.color(0x8a8d8f);g.tube([0,0,0],[0,2.35,0],.022,.022,6);const n=8,r=1.25;for(let i=0;i<n;i++){g.color(cols[i&1]);const a=i/n*6.283,b=(i+1)/n*6.283,p=[Math.cos(a)*r,1.98,Math.sin(a)*r],q=[Math.cos(b)*r,1.98,Math.sin(b)*r];g.quad(q,p,[0,2.45,0],[0,2.45,0]);g.quad(p,q,[q[0],1.82,q[2]],[p[0],1.82,p[2]])}g.color(0x6e6e6e);g.box(0,0,0,.08,.22,.22,0);o.umbrella=g}
{const g=gb();g.color(0xc9ced1);g.box(0,0,.46,.49,.33,.33,0,true);g.color(0x9aa0a4);for(const x of[-.28,.28])for(const z of[-.28,.28])g.tube([x,0,z],[x*.85,.46,z*.85],.014,.014,4);g.color(0xd8481c);g.tube([.1,.49,.05],[.1,.65,.05],.03,.025,6,true);g.color(0xf0ece2);g.tube([-.12,.49,-.08],[-.12,.53,-.08],.05,.08,8);o.table=g}
{const g=gb();g.color(0xc62f28);g.box(0,0,.26,.29,.16,.16,0,true);g.box(0,0,0,.26,.13,.13,0,false,false);o.stool=g}
{const g=gb();g.fu=null;g.color(0xffffff);g.quad([-.35,0,.22],[.35,0,.22],[.35,1,.02],[-.35,1,.02],...DET.menu);g.quad([.35,0,-.22],[-.35,0,-.22],[-.35,1,-.02],[.35,1,-.02],...DET.menu);o.board=g}
{const g=gb();g.color(0xb7bcc0);g.box(0,0,.35,.95,.95,.38,0,true);g.fu=null;g.color(0xffffff);g.quad([.95,.4,-.385],[-.95,.4,-.385],[-.95,.92,-.385],[.95,.92,-.385],...DET.menu);g.fu=W;g.color(0x33383b);for(const x of[-.6,.6])g.tube([x,.2,-.42],[x,.2,.42],.2,.2,10,true);g.color(0x9fb4bd);g.box(0,.1,.95,1.4,.7,.25,0);g.color(0xc23a2c);g.box(0,0,2.05,2.12,1.1,.65,0,true);g.color(0x888d90);for(const x of[-.9,.9])g.tube([x,.95,0],[x,2.05,0],.02,.02,5);o.cart=g}
{const g=gb();g.color(0x2c6b3f);g.box(0,0,.05,.95,.28,.33,0);g.color(0x1d4a2b);g.box(0,0,.95,1.05,.31,.36,0);o.bin=g}
{const g=gb();for(const s of[-.62,.62]){g.color(0x18191b);g.tube([-.05,.29,s],[.05,.29,s],.29,.29,12,true);g.tube([.05,.29,s],[-.05,.29,s],.29,.29,12,true)}g.color(0xffffff);g.box(0,.12,.35,.72,.13,.55,0,true);g.box(0,-.52,.45,1.0,.17,.1,0,true);g.color(0x1b1b1d);g.box(0,.2,.72,.82,.14,.45,0);g.color(0x8b8f92);g.tube([-.33,1.03,-.42],[.33,1.03,-.42],.018,.018,5);o.moto=g}
{const g=gb();g.color(0x6d5a44);g.tube([0,-.1,0],[0,3.4,0],.2,.13,7);g.tube([0,3.2,0],[.9,5,.5],.1,.04,5);g.tube([0,3.2,0],[-.8,5.2,.2],.1,.04,5);g.tube([0,3.2,0],[.1,5.4,-.8],.1,.04,5);g.fu=null;g.color(0xffffff);const R=rng(4);for(let i=0;i<34;i++){const a=R()*6.283,r=Math.sqrt(R())*2.4,y=4.2+R()*2.6*(1-r/4),s=1.9+R()*.9,q=R()*6.283,t=(R()-.5)*1.2,cx=Math.cos(a)*r,cz=Math.sin(a)*r,ux=Math.cos(q)*s/2,uz=Math.sin(q)*s/2,k0=g.nv;g.quad([cx-ux,y-s/2,cz-uz],[cx+ux,y-s/2,cz+uz],[cx+ux+uz*t,y+s/2,cz+uz-ux*t],[cx-ux+uz*t,y+s/2,cz-uz-ux*t],...DET.leaf);for(let k=k0;k<g.nv;k++){const nx=cx,ny=y-3.2,nz=cz,l=Math.hypot(nx,ny,nz);g.n[k*4]=nx/l*127;g.n[k*4+1]=ny/l*127;g.n[k*4+2]=nz/l*127}}o.tree=g}
const r={};for(const k in o)r[k]=o[k].geometry();return r}

const HEIGHTS={tree_dipterocarp:1.05,tree_tamarind:1,tree_palm_tall:1,tree_palm_date:1,tree_banana:1};
export async function registerProps(c){const {pool,ctx,mats}=c,G=geos(),A=ctx.assets;let man={};try{man=await A?.manifest?.()||{}}catch{/* fallbacks below */}
const own=(geo,mat=mats.det)=>[{geo,mat}];
const load=async(id,opt)=>{if(!man[id])return null;try{return bake((await A.model(id)).scene,opt)}catch(e){console.warn('world: model',id,e.message);return null}};
const both=async(id,opt)=>{const[a,b]=await Promise.all([load(id,opt),load(id+'_lod',opt)]);return[a,b]};
const glow=mats.lamp;
pool.type('lamp',{lods:[{parts:[{geo:G.lamp,mat:mats.det},{geo:G.lampGlow,mat:glow}],max:420}],back:120,shadow:1});
pool.type('lampS',{lods:[{parts:[{geo:G.lampS,mat:mats.det},{geo:G.lampSGlow,mat:glow}],max:300}],back:90,shadow:1});
pool.type('pole',{lods:[{parts:own(G.pole),max:45},{parts:own(G.poleFar),max:230,cast:false}],back:60,shadow:1});
const simple=(n,far,o={})=>pool.type(n,{lods:[{parts:own(G[n]),max:far}],back:30,thin:true,shadow:0,layer:1,...o});
simple('cabinet',130);simple('hydrant',70,{layer:1});simple('planter',110);simple('pot',70,{layer:1});simple('shrub',150,{back:60,shadow:0});simple('flower',130,{back:60,shadow:0});simple('umbrella',130,{shadow:1,layer:0});simple('table',60,{layer:1});simple('board',60,{layer:1});
const jobs=[];
const paintable=parts=>{for(const p of parts||[])repaint(p.mat)};
const withAsset=(n,id,far,near,o={},fb=n)=>jobs.push(both(id).then(([a,b])=>{if(o.repaint){paintable(a);paintable(b)}const lods=a&&b?[{parts:a,max:near,castNear:true},{parts:b,max:far}]:a?[{parts:a,max:far}]:[{parts:own(G[fb]),max:far}];pool.type(n,{lods,back:40,thin:true,shadow:0,...o})}));
withAsset('stoolR','prop_stool_red',45,45,{layer:1,shadow:0},'stool');withAsset('stoolB','prop_stool_blue',45,45,{layer:1,shadow:0},'stool');withAsset('cart','prop_cart',70,70,{shadow:1});withAsset('bin','prop_bin',70,70,{layer:1});withAsset('moto0','prop_moto_parked',120,13,{repaint:true,shadow:2},'moto');withAsset('moto1','prop_scooter_parked',120,13,{repaint:true,shadow:2},'moto');withAsset('bench','prop_bench',70,70,{layer:1},'cabinet');withAsset('busstop','prop_bus_stop',220,220,{thin:false,shadow:1},'cabinet');withAsset('barrier','prop_barrier',120,120,{thin:false},'cabinet');
c.treeTypes=[];
for(const[id,g]of[['tree_dipterocarp',treeGeos('dau')],['tree_tamarind',treeGeos('me')],['tree_palm_tall',palmGeos(true)],['tree_palm_date',palmGeos(false)]]){const lf=mats.leaf;pool.type(id,{lods:[{parts:[{geo:g.bark,mat:mats.bark},{geo:g.leaf,mat:lf}],max:46,cast:true},{parts:[{geo:g.mid,mat:lf}],max:170,cast:true},{parts:[{geo:g.far,mat:lf}],max:480,cast:false}],back:110});c.treeTypes.push(id)}
pool.type('tuft',{lods:[{parts:[{geo:tuftGeo('grass',2.5,1.15,3),mat:mats.leaf}],max:34},{parts:[{geo:tuftGeo('grass',3,1.1,1),mat:mats.leaf}],max:120}],back:30,thin:true,layer:1});
pool.type('reed',{lods:[{parts:[{geo:tuftGeo('reed',1.5,2.3,3),mat:mats.leaf}],max:150}],back:40,thin:true});
for(const id of Object.keys(man).filter(k=>man[k].kind==='tree'&&!k.endsWith('_lod')&&!c.treeTypes.includes(k)))jobs.push(both(id).then(([a,b])=>{if(!a)return;for(const p of[...a,...(b||[])])windy(c,p.mat);const near=/banana|date/.test(id),heavy=man[id].tris>1500,leaf=p=>p.mat.alphaTest>0||(b||[]).length<2;pool.type(id,{lods:!b?[{parts:a,max:300,cast:true}]:near?[{parts:a,max:18,cast:true},{parts:b,max:140,cast:false}]:[{parts:a,max:heavy?28:70,cast:true},{parts:b,max:170,cast:leaf},{parts:b,max:380,cast:false}],back:110});c.treeTypes.push(id)}));
await Promise.all(jobs);}
/** cheap instanced sway for foliage; keeps the global light-field patch */
function windy(c,m){if(!m||m.userData.windy)return;m.userData.windy=true;if(m.transparent||m.alphaTest>0||m.alphaMode==='MASK'){m.transparent=false;m.alphaTest=m.alphaTest||.5;m.side=THREE.DoubleSide}const U=c.wind;m.onBeforeCompile=function(s){THREE.MeshStandardMaterial.prototype.onBeforeCompile.call(this,s);s.uniforms.uWind=U;s.vertexShader='uniform float uWind;\n'+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
#ifdef USE_INSTANCING
{float h=max(0.,transformed.y-1.6);vec2 o=instanceMatrix[3].xz;float a=uWind+o.x*.31+o.y*.17;transformed.xz+=h*vec2(.010*sin(a*1.1)+.004*sin(a*3.7+transformed.x*2.),.009*cos(a*.93)+.004*sin(a*4.3+transformed.z*2.));}
#endif`)};m.customProgramCacheKey=()=>'wind-det';m.needsUpdate=true}

/** recolour only saturated (painted) texels with the instance colour, so parked bikes are not all the same red */
function repaint(m){if(m.userData.repaint)return;m.userData.repaint=true;m.onBeforeCompile=function(s){THREE.MeshStandardMaterial.prototype.onBeforeCompile.call(this,s);s.vertexShader='varying vec3 vInst;\n'+s.vertexShader.replace('#include <color_vertex>',`#include <color_vertex>
vInst=vec3(.8,.1,.1);
#ifdef USE_INSTANCING_COLOR
vInst=instanceColor.rgb; vColor.rgb=vec3(1.);
#ifdef USE_COLOR
vColor.rgb=color.rgb;
#endif
#endif`);s.fragmentShader='varying vec3 vInst;\n'+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
{vec3 c=diffuseColor.rgb;float a=max(c.r,max(c.g,c.b)),b=min(c.r,min(c.g,c.b));diffuseColor.rgb=mix(c,vInst*(a*1.25+.02),smoothstep(.35,.6,(a-b)/(a+.02))*smoothstep(.04,.12,a));}`)};m.customProgramCacheKey=()=>'repaint';m.needsUpdate=true}
class Occ{constructor(){this.s=new Set()}k(i,j){return(i+8192)*16384+(j+8192)}mark(x,z,r){for(let i=Math.floor(x-r);i<=x+r;i++)for(let j=Math.floor(z-r);j<=z+r;j++)this.s.add(this.k(i,j))}has(x,z){return this.s.has(this.k(Math.floor(x),Math.floor(z)))}free(x,z,r){for(let i=Math.floor(x-r);i<=x+r;i++)for(let j=Math.floor(z-r);j<=z+r;j++)if(this.s.has(this.k(i,j)))return false;return true}}
const TINT=[[.75,.76,.78],[.04,.05,.07],[.03,.03,.03],[.5,.02,.02],[.03,.1,.32],[.3,.32,.34],[.55,.56,.55],[.05,.18,.2],[.42,.3,.12]];
export function*placeProps(c){const {map,pool,ras,col}=c,R=rng(77),Y=.15,occ=new Occ(),lamps=c.lamps;let n=0;const o={};
const behind=(q,w)=>{const s=Math.sin(q[2]),k=Math.cos(q[2]);for(let f=.4;f<7;f+=1.3)if(ras.get(q[0]+s*f,q[1]+k*f)===S.BLD)return true;return false};
const bad=(x,z)=>{const v=ras.get(x,z);return isRoadCode(v)||c.laneOcc?.has(x,z)||v===S.BLD||v===S.WATER};
// never put anything solid inside a driven lane, whatever the median/kerb polygons say
const lane=c.laneOcc=new Occ();for(const l of map.lanes||[]){if(l.junction!=null&&l.road==null)continue;const p=l.pts,r=Math.max(.3,(l.width||3)/2-.75);for(let i=1;i<p.length;i++){const L=Math.hypot(p[i][0]-p[i-1][0],p[i][1]-p[i-1][1]),k=Math.max(1,Math.ceil(L));for(let j=0;j<k;j++)lane.mark(p[i-1][0]+(p[i][0]-p[i-1][0])*j/k,p[i-1][1]+(p[i][1]-p[i-1][1])*j/k,r)}}
const ground=(x,z)=>isRoadCode(ras.get(x,z))?0:Y;
for(const s of map.signs||[])occ.mark(s.x,s.z,.6);
for(const j of map.junctions)occ.mark(j.x,j.z,2);
// lamps
for(const l of map.lamps||[]){if(c.laneOcc.has(l[0],l[1]))continue;const x=l[0],z=l[1],yaw=l[2]||0,s=Math.sin(yaw),k=Math.cos(yaw);let w=0;while(w<22&&isRoadCode(ras.get(x-s*(w+1.5),z-k*(w+1.5))))w+=1.5;const big=w>9,t=big?'lamp':'lampS',arm=big?2.1:1.4,H=big?8.9:6.5,y=ground(x,z);pool.add(t,x,y,z,yaw);lamps.push({x:x-s*arm,y:y+H,z:z-k*arm,yaw});col.circ(x,z,.14,'prop');occ.mark(x,z,.8)}
yield;
// trees
const tt=c.treeTypes,has=t=>tt.includes(t),street=['tree_dipterocarp','tree_tamarind'].filter(has),palms=['tree_palm_tall','tree_palm_date'].filter(has),park=[...street,...street,...palms,'tree_banana'].filter(has);
const tree=(x,z,s,list)=>{const L=list.length?list:tt,t=L[Math.floor(R()*L.length)],k=s*(HEIGHTS[t]||1)*(.9+R()*.25);if(bad(x,z))return;pool.add(t,x,ras.get(x,z)===S.GRASS?Y-.02:Y,z,R()*6.283,k,k*(.92+R()*.2),[.84+R()*.26,.90+R()*.16,.80+R()*.22]);col.circ(x,z,.28*k,'prop');occ.mark(x,z,.9)};
for(const t of map.trees||[]){const v=ras.get(t[0],t[1]),z=hash2(Math.floor(t[0]/140),Math.floor(t[1]/140));const list=v===S.GRASS?park:v===S.MEDIAN?(z<.5&&palms.length?palms:street):z<.12&&palms.length?palms:z<.62?street.slice(0,1):street;tree(t[0],t[1],Math.min(1.7,Math.max(.5,t[2]||1)),list);if(++n%400===0)yield}
for(const k of map.parks||[]){const p=clean(k.poly);if(p.length<3)continue;const A=Math.abs(area2(p));let have=0;for(const t of map.trees||[])if(inPoly(p,t[0],t[1]))have++;let need=Math.min(500,A/110-have);if(need<=0)continue;let x0=1e9,x1=-1e9,z0=1e9,z1=-1e9;for(const q of p){x0=Math.min(x0,q[0]);x1=Math.max(x1,q[0]);z0=Math.min(z0,q[1]);z1=Math.max(z1,q[1])}for(let i=0;i<need*4&&need>0;i++){const x=x0+R()*(x1-x0),z=z0+R()*(z1-z0);if(ras.get(x,z)!==S.GRASS||!inPoly(p,x,z)||!occ.free(x,z,2))continue;need--;if(R()<.7)tree(x,z,.8+R()*.6,park);else pool.add(R()<.5?'shrub':'flower',x,Y,z,R()*6,1.2)}yield}
// overgrown open land
if(c.vegN){const b=map.bounds,[nx,nz]=c.vegN,wild=['tree_tamarind','tree_banana','tree_dipterocarp','tree_palm_tall'].filter(has);for(let j=0;j<nz;j++){for(let i=0;i<nx;i++){const x=b[0]+(i+R())*8,z=b[1]+(j+R())*8;if(ras.get(x,z)!==0||!c.veg(x,z))continue;const u=R();if(u<.1&&occ.free(x,z,2))tree(x,z,.6+R()*.6,wild);else if(u<.24)pool.add('shrub',x,Y-.03,z,R()*6,1+R()*1.3);
let near=99;for(let a=0;a<8&&near>16;a++)for(let q=8;q<near&&q<56;q+=8)if(isRoadCode(ras.get(x+Math.cos(a*.785)*q,z+Math.sin(a*.785)*q))){near=q;break}
if(near<56){const m=near<18?4:near<34?2:1;for(let k=0;k<m;k++){const tx=x+(R()-.5)*8,tz=z+(R()-.5)*8;if(ras.get(tx,tz)===0&&c.veg(tx,tz)&&!bad(tx,tz))pool.add('tuft',tx,Y-.02,tz,R()*6.28,.7+R()*.7,.6+R()*.9,[.8+R()*.35,.85+R()*.25,.75+R()*.2])}}}if(j%30===0)yield}}
// reeds along the canals
for(const k of map.water||[]){const p=clean(k.poly);for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length],l=Math.hypot(b[0]-a[0],b[1]-a[1]);for(let d=R()*2;d<l;d+=1.3+R()*2.6){const x=a[0]+(b[0]-a[0])*d/l+(R()-.5)*1.4,z=a[1]+(b[1]-a[1])*d/l+(R()-.5)*1.4,v=ras.get(x,z);if(isRoadCode(v)||v===S.BLD||v===S.SIDEWALK||c.laneOcc.has(x,z))continue;pool.add('reed',x,v===S.WATER?-.55:Y-.05,z,R()*6.28,.8+R()*.6,.7+R()*.7)}}}yield;
// bus stops at their mapped positions
for(const b of map.pois||[]){if(b.kind!=='bus_stop')continue;let best=null,bd=26;for(const r of map.roads){const p=r.pts;for(let i=1;i<p.length;i++){const ax=p[i-1][0],az=p[i-1][1],dx=p[i][0]-ax,dz=p[i][1]-az,l2=dx*dx+dz*dz||1,t=Math.max(0,Math.min(1,((b.x-ax)*dx+(b.z-az)*dz)/l2)),x=ax+dx*t,z=az+dz*t,d=Math.hypot(b.x-x,b.z-z)-r.width/2;if(d<bd){bd=d;const l=Math.sqrt(l2),sd=(b.x-x)*-dz+(b.z-z)*dx>=0?1:-1;best={r,x,z,rx:-dz/l*sd,rz:dx/l*sd,sd}}}}
if(!best)continue;const sw=(best.r.sidewalk||[2,2])[best.sd>0?1:0],off=best.r.width/2+Math.max(1.3,sw-1),x=best.x+best.rx*off,z=best.z+best.rz*off;if(bad(x,z)||c.busStops.some(q=>Math.hypot(q.x-x,q.z-z)<15))continue;const yaw=Math.atan2(best.rx,best.rz);pool.add('busstop',x,Y,z,yaw);occ.mark(x,z,2.4);c.busStops.push({x,z,yaw,road:best.r.id,name:b.name});const tx=best.rz*2,tz=-best.rx*2,bx=best.rx*.6,bz=best.rz*.6;col.seg(x-tx+bx,z-tz+bz,x+tx+bx,z+tz+bz,'prop')}yield;
// medians: shrubs or steel fence
for(const m of map.medians||[]){const p=clean(m.poly||[]);if(p.length<3)continue;const w=m._w??2*Math.abs(area2(p))/polyLen(p,true);if(w>1.1){let cnt=0;const x0=Math.min(...p.map(q=>q[0])),x1=Math.max(...p.map(q=>q[0])),z0=Math.min(...p.map(q=>q[1])),z1=Math.max(...p.map(q=>q[1]));const sp=1.05,cs=c.cs,sn=c.sn,cx=(x0+x1)/2,cz=(z0+z1)/2,H=Math.hypot(x1-x0,z1-z0)/2,fl=hash2(cx,cz);for(let a=-H;a<H&&cnt<900;a+=sp)for(let b=-H;b<H;b+=sp){const x=cx+a*cs-b*sn,z=cz+a*sn+b*cs;if(!inPoly(p,x,z)||!inPoly(p,x+.42,z)||!inPoly(p,x-.42,z)||!inPoly(p,x,z+.42)||!inPoly(p,x,z-.42))continue;if(!occ.free(x,z,.3))continue;const u=hash2(x,z);if(w>7&&u<.5)continue;pool.add(u<.25+fl*.4?'flower':'shrub',x,Y,z,u*6,.8+u*.35);cnt++}}
else if(p.length%2===0&&p.length>=4){const h=p.length/2,mid=[];let ok=true;const l1=Math.hypot(p[0][0]-p[1][0],p[0][1]-p[1][1]),rot=p.length===4&&l1<w*1.5?1:0,q=i=>p[(i+rot)%p.length];for(let i=0;i<h;i++)mid.push([(q(i)[0]+q(p.length-1-i)[0])/2,(q(i)[1]+q(p.length-1-i)[1])/2]);for(let i=1;i<mid.length;i++)if(!inPoly(p,(mid[i][0]+mid[i-1][0])/2,(mid[i][1]+mid[i-1][1])/2))ok=false;if(ok)railing(c,mid)}if(++n%50===0)yield}
// kerbside life + power lines
for(const r of map.roads){const p=r.pts;if(p.length<2||r.bridge)continue;const s=cumLen(p),L=s[s.length-1];if(L<16)continue;const h=r.width/2,sw=r.sidewalk||[2,2],alley=r.width<7.5;
const Pt=(d,off,sd)=>{at(p,s,d,o);const rx=-o.dz*sd,rz=o.dx*sd;return[o.x+rx*(h+off),o.z+rz*(h+off),Math.atan2(rx,rz)]};// yaw faces the road
if(r.width<17&&!r.divided&&!/trunk|primary|link/.test(r.cls)){const sd=hash2(p[0][0],p[0][1])<.5?1:-1,off=Math.min(.45,(sd>0?sw[1]:sw[0])*.5),line=[];const sp=alley?26:32;for(let d=Math.min(8,L/3);d<L-4;d+=sp){let q=Pt(d,off,sd);if(!occ.free(q[0],q[1],.3))q=Pt(d+2.4,off,sd);if(isRoadCode(ras.get(q[0],q[1])))continue;pool.add('pole',q[0],ground(q[0],q[1]),q[1],q[2]);col.circ(q[0],q[1],.17,'prop');occ.mark(q[0],q[1],.6);line.push(q)}cables(c,line,R,alley);
// drops to houses opposite
for(const q of line)if(R()<.8){const fx=-Math.sin(q[2]),fz=-Math.cos(q[2]),k=h*2+(sd>0?sw[0]:sw[1])+off;const e=[q[0]+fx*k+fz*(R()-.5)*8,q[1]+fz*k-fx*(R()-.5)*8];for(let i=0;i<2;i++)cable(c,[q[0],6.6-i*.4,q[1]],[e[0]+R(),4.6+R()*1.6,e[1]+R()],.5+R()*.5,.011,4)}}
for(const sd of[-1,1]){const w=sd>0?sw[1]:sw[0];if(w<1.3)continue;const wall=w-.95;let d=7+R()*6;const site=/primary|secondary|tertiary|trunk/.test(r.cls)&&L>50&&hash2(p[0][0]+sd,p[0][1])<.6;let hoard=site?24+R()*90:0;while(d<L-8){let u=R();{const q=Pt(d,wall,sd);if(!behind(q)){if(hoard>0){const n=hoarding(c,Pt(d,w+.7,sd),Pt(Math.min(L-7,d+8.8),w+.7,sd),bad,R);d+=8.8;hoard=n?hoard-8.8:0;continue}if(site&&R()<.05)hoard=20+R()*60;if(u<.66){// open land: hedge along the back of the pavement
if(u<.45){const m=4+Math.floor(R()*14),ty=R()<.75?'shrub':'flower';for(let k=0;k<m&&d<L-6;k++,d+=.95){const e=Pt(d,w+.5,sd);if(!bad(e[0],e[1])&&ras.get(e[0],e[1])!==S.SIDEWALK&&occ.free(e[0],e[1],.2))pool.add(ty,e[0],Y,e[1],R()*6,.9+R()*.4)}}d+=6+R()*14;continue}}}
if(u<.52){// a row of parked motorbikes, noses to the wall
let k=2+Math.floor(R()*(w>3?9:5));while(k-->0&&d<L-7){const q=w>2.2?Pt(d,Math.max(1.2,w-1.25),sd):Pt(d,w-.5,sd);if(occ.free(q[0],q[1],.35)&&!bad(q[0],q[1])){const yaw=w>2.2?q[2]+Math.PI+.35*(hash2(d,sd)-.3)+(R()-.5)*.14:q[2]+Math.PI/2;pool.add(R()<.55?'moto0':'moto1',q[0],Y,q[1],yaw,1,1,TINT[Math.floor(R()*TINT.length)]);col.circ(q[0],q[1],.42,'moto');occ.mark(q[0],q[1],.4)}d+=w>2.2?.72+R()*.12:2.05}d+=2+R()*5}
else if(u<.66&&w>2.1){// food vendor: cart, parasol, tables, stools
const q=Pt(d+1.2,Math.max(.95,w*.4),sd);if(occ.free(q[0],q[1],1.4)&&!bad(q[0],q[1])){pool.add('cart',q[0],Y,q[1],q[2],1);col.circ(q[0],q[1],.75,'prop');occ.mark(q[0],q[1],1.4);const pq=Pt(d+3.4,w*.5,sd);pool.add('umbrella',pq[0],Y,pq[1],R()*3);const nt=1+Math.floor(R()*3);for(let t=0;t<nt;t++){const a=Pt(d+3.2+t*1.75,w>3?.9+(t&1)*1.3:w*.5,sd);if(!occ.free(a[0],a[1],.6)||bad(a[0],a[1]))continue;occ.mark(a[0],a[1],.7);pool.add('table',a[0],Y,a[1],R()*3);const ty=R()<.55?'stoolR':'stoolB';for(let k=0,m=3+Math.floor(R()*2);k<m;k++){const g=k/m*6.283+R()*.5,x=a[0]+Math.cos(g)*.62,z=a[1]+Math.sin(g)*.62;if(!bad(x,z))pool.add(ty,x,Y,z,R()*3)}}if(R()<.6){const b=Pt(d-.4,.5,sd);pool.add('board',b[0],Y,b[1],b[2]+.3)}}d+=9+R()*8}
else if(u<.9){const t=u<.72?'bin':u<.77?'cabinet':u<.79?'hydrant':u<.86?'pot':'planter',q=Pt(d,t==='pot'||t==='planter'?wall+.2:.55,sd);if(occ.free(q[0],q[1],.5)&&!bad(q[0],q[1])){pool.add(t,q[0],Y,q[1],q[2]);occ.mark(q[0],q[1],.5);if(t!=='pot')col.circ(q[0],q[1],t==='hydrant'?.12:.35,'prop')}d+=3+R()*7}
else if(u<.93&&w>3.2){const q=Pt(d,w*.55,sd);if(occ.free(q[0],q[1],1)){pool.add('bench',q[0],Y,q[1],q[2]);occ.mark(q[0],q[1],1);col.circ(q[0],q[1],.4,'prop')}d+=6}else d+=3+R()*6}
if(w>2.4&&r.width>=12&&L>110){const q=Pt(L*.55,w-.95,sd);let ok=true;for(const f of[-1.8,0,1.8]){const z=Pt(L*.55+f,w-.95,sd);if(!occ.free(z[0],z[1],.4))ok=false}if(ok&&R()<.6){pool.add('busstop',q[0],Y,q[1],q[2]);const a=Pt(L*.55-2,w-.5,sd),b=Pt(L*.55+2,w-.5,sd);col.seg(a[0],a[1],b[0],b[1],'prop');c.busStops.push({x:q[0],z:q[1],yaw:q[2],road:r.id})}}}
if(++n%12===0)yield}
}
// construction-site hoarding: corrugated sheets with a printed panel now and then
const SHEET=[0x4d7f9c,0x57866a,0x8d9698];
function hoarding(c,a,b,bad,R){const dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz);if(l<3)return false;for(const t of[0,.25,.5,.75,1]){const x=a[0]+dx*t,z=a[1]+dz*t;if(bad(x,z)||c.ras.get(x,z)!==S.NONE)return false}
const G=c.d.get((a[0]+b[0])/2,(a[1]+b[1])/2,'det',DO),art=R()<.3,n=art?1:Math.round(l/2.9),h=2.25;G.fu=null;for(let i=0;i<n;i++){const t0=i/n,t1=(i+1)/n,A=[a[0]+dx*t0,.13,a[1]+dz*t0],B=[a[0]+dx*t1,.13,a[1]+dz*t1];
// text must read from the road: a→b runs left→right only on one side
const u=(-Math.sin(a[2])*dz+Math.cos(a[2])*dx)>0,[P,Q]=u?[B,A]:[A,B];G.color(art?0xffffff:SHEET[Math.floor(hash2(Math.round(a[0]/60),Math.round(a[1]/60))*3)]);G.quad(P,Q,[Q[0],h,Q[2]],[P[0],h,P[2]],...(art?DET.hoard:DET.corr))}
G.fu=W;G.color(0x7d7f7c);const yaw=Math.atan2(-dx,-dz);G.box((a[0]+b[0])/2,(a[1]+b[1])/2,h-.03,h+.05,.035,l/2,yaw,true);for(let i=0;i<=3;i++)G.box(a[0]+dx*i/3,a[1]+dz*i/3,.1,h,.03,.03,yaw);G.fu=null;c.col.seg(a[0],a[1],b[0],b[1],'prop');return true}
function railing(c,m){const s=cumLen(m),L=s[s.length-1],o={},q={};for(let d=0;d<L-.4;d+=2){const e=Math.min(L,d+2);at(m,s,d,o);at(m,s,e,q);if(c.laneOcc.has((o.x+q.x)/2,(o.z+q.z)/2))continue;const G=c.d.get(o.x,o.z,'det',DO);G.color(0xdfe3e4);G.quad([o.x,.15,o.z],[q.x,.15,q.z],[q.x,1.05,q.z],[o.x,1.05,o.z],...DET.rail0);G.fu=W;const yaw=Math.atan2(-o.dx,-o.dz);G.color(0x3d6fa5);G.box((o.x+q.x)/2,(o.z+q.z)/2,1.02,1.1,.035,(e-d)/2,yaw,true);G.color(0xe8e8e4);G.box(o.x,o.z,.15,1.18,.045,.045,yaw);G.fu=null;c.col.seg(o.x,o.z,q.x,q.z,'prop')}}
function cable(c,a,b,sag,r,n=6){const G=c.d.get((a[0]+b[0])/2,(a[2]+b[2])/2,'cable',DO);G.color(0x121214);G.fu=W;const dx=b[0]-a[0],dz=b[2]-a[2],l=Math.hypot(dx,dz)||1,rx=-dz/l,rz=dx/l,k=G.nv;for(let i=0;i<=n;i++){const t=i/n,x=a[0]+dx*t,y=a[1]+(b[1]-a[1])*t-sag*4*t*(1-t),z=a[2]+dz*t;G.v(x,y+r,z,0,1,0,0,0);G.v(x+rx*r*.87,y-r*.5,z+rz*r*.87,rx,-.3,rz,0,0);G.v(x-rx*r*.87,y-r*.5,z-rz*r*.87,-rx,-.3,-rz,0,0);if(i)for(let e=0;e<3;e++){const p=k+(i-1)*3+e,q=k+(i-1)*3+(e+1)%3;G.t(p,q,p+3);G.t(q,q+3,p+3)}}}
function cables(c,l,R,alley){for(let i=1;i<l.length;i++){const a=l[i-1],b=l[i];if(Math.hypot(a[0]-b[0],a[1]-b[1])>48)continue;const ax=Math.cos(a[2]),az=-Math.sin(a[2]);
for(const x of[-.8,-.3,.3,.8])cable(c,[a[0]+ax*x,9.12,a[1]+az*x],[b[0]+ax*x,9.12,b[1]+az*x],.35,.012);
const k=alley?7:9;for(let j=0;j<k;j++){const y=5.3+j/k*2.2,w=()=>(R()-.5)*.3;cable(c,[a[0]+w(),y+w(),a[1]+w()],[b[0]+w(),y+w(),b[1]+w()],.35+R()*.75,j%3===0?.036:.014+R()*.01)}}}

// Procedural left-hand-drive interior, real scale, vehicle-local coordinates (origin ground centre, faces -Z).
import * as THREE from 'three';
import {V,EYE,clamp,mix,sm,se,patch,sweep,line,spline,rbox,cyl,lathe,at,rrect,frame,Bag} from './geo.js';
import {gaugeFace,ClusterDyn,ScreenTex,decalAtlas,DECAL,grain} from './screens.js';
export const L_COCKPIT=2,L_REAR=4; // js/render/shared.js LAYERS.COCKPIT ; layer 4 = rear cabin (also seen by the interior mirror)
const DX=EYE.x,TAU=Math.PI*2;
// ---- windscreen surface, metres: x across, s up along the glass
const GL=.935,gw=v=>mix(.715,.565,v);
export function glassP(u,v){const c=u*u;return[u*gw(v),mix(.945,1.375,v)+.022*(1-c)*v+Math.sin(Math.PI*v)*.018*(1-c*.4),mix(-1.15,-.325,v)+c*mix(.12,.045,v)]}
const glassXS=(x,s,o)=>{const v=s/GL,p=glassP(x/gw(v),v);return o.set(p[0],p[1],p[2])};
const WIPERS=[{x:-.60,s:-.01,L:.62,a0:.035,a1:1.62},{x:-.02,s:-.01,L:.46,a0:.05,a1:1.72}];

// ---- daylight visibility per vertex (which directions leave the cabin through glass)
const DIRS=[];for(let i=0;i<40;i++){const y=1-(i+.5)/20,r=Math.sqrt(1-y*y),a=i*2.39996;DIRS.push([Math.cos(a)*r,y,Math.sin(a)*r])}
function open(px,py,pz,d){const[dx,dy,dz]=d;
 {const ny=.825,nz=-.43,den=dy*ny+dz*nz;if(den>1e-3){const t=((.945-py)*ny+(-1.13-pz)*nz)/den;if(t>0){const x=px+dx*t,y=py+dy*t,v=(y-.945)/.43;if(v>0&&v<1&&Math.abs(x)<gw(v))return true}}}
 if(Math.abs(dx)>1e-3){const t=((dx>0?.70:-.70)-px)/dx;if(t>0){const y=py+dy*t,z=pz+dz*t;if(y>.98&&y<1.33&&z>-.98+(y-.98)*1.6&&z<1.0&&!(z>.24&&z<.34))return true}}
 if(dz>1e-3){const t=(1.15-pz)/dz;if(t>0){const y=py+dy*t,x=px+dx*t;if(y>1&&y<1.32&&Math.abs(x)<.52)return true}}return false}
function blocked(px,py,pz,d){ // dash block & steering wheel are the only big occluders
 let t0=1e-3,t1=9;const lo=[-.74,.5,-1.2],hi=[.74,.945,-.76],p=[px,py,pz];for(let i=0;i<3;i++){if(Math.abs(d[i])<1e-5){if(p[i]<lo[i]||p[i]>hi[i])return false;continue}let a=(lo[i]-p[i])/d[i],b=(hi[i]-p[i])/d[i];if(a>b)[a,b]=[b,a];t0=Math.max(t0,a);t1=Math.min(t1,b);if(t0>t1)return false}return t1-t0>.03}
export function occlusion(g,parent){const P=g.attributes.position,N=g.attributes.normal,o=new Float32Array(P.count),p=V(),n=V(),nm=new THREE.Matrix3().getNormalMatrix(parent.matrixWorld),memo=new Map();
 for(let i=0;i<P.count;i++){p.fromBufferAttribute(P,i).applyMatrix4(parent.matrixWorld);n.fromBufferAttribute(N,i).applyMatrix3(nm).normalize();const key=((p.x*80+100)|0)+','+((p.y*80+100)|0)+','+((p.z*80+200)|0)+','+((n.x*3+4)|0)+((n.y*3+4)|0)+((n.z*3+4)|0);let q=memo.get(key);
  if(q===undefined){let a=0,w=0;const ox=p.x+n.x*.02,oy=p.y+n.y*.02,oz=p.z+n.z*.02;for(const d of DIRS){const c=n.x*d[0]+n.y*d[1]+n.z*d[2];if(c<=0)continue;w+=c;if(open(ox,oy,oz,d)&&!blocked(ox,oy,oz,d))a+=c*(d[1]>0?1:.75)}q=Math.min(1,.20+1.6*a/w);memo.set(key,q)}o[i]=q}return o}

export const CU={uGp:{value:[V(),V()]},uGc:{value:[new THREE.Color(0),new THREE.Color(0)]},uAmb:{value:new THREE.Color(0)},uDim:{value:1}};
function occPatch(m){m.onBeforeCompile=function(s,r){THREE.MeshStandardMaterial.prototype.onBeforeCompile.call(this,s,r);Object.assign(s.uniforms,CU);
  s.vertexShader='attribute float aOcc;varying float vOcc;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvOcc=aOcc;');
  s.fragmentShader='varying float vOcc;uniform vec3 uGp[2],uGc[2],uAmb;uniform float uDim;\n'+s.fragmentShader.replace('#include <aomap_fragment>',`#include <aomap_fragment>
  reflectedLight.indirectDiffuse*=vOcc*uDim;reflectedLight.indirectSpecular*=vOcc*mix(.55,1.,vOcc);
  #if defined(USE_CLEARCOAT)
  clearcoatSpecularIndirect*=vOcc;
  #endif
  for(int i=0;i<2;i++){vec3 L=uGp[i]+vViewPosition;float d2=dot(L,L);reflectedLight.indirectDiffuse+=diffuseColor.rgb*uGc[i]*(max(dot(normalize(L),normal),0.)*.8+.2)/(d2*30.+.6);}
  reflectedLight.indirectDiffuse+=diffuseColor.rgb*uAmb;`)};m.customProgramCacheKey=()=>'ckocc';return m}

export class Cockpit{
constructor(ctx,opt={}){this.ctx=ctx;this.group=new THREE.Group();this.group.name='cockpit';this.paintColor=opt.paint??0x8f1d1f;this.range=(ctx.settings?.get?.('steeringRange')||900)*Math.PI/180;this.t=0;this.wT=1e3;this.wGap=1e3;this.wOn=false;this.gear=V();this.night=0;this.build()}
mats(){const lib=this.ctx.materials,g=grain(),S=(color,roughness,metalness=0,tex=null,ns=.5,extra={})=>{let nm=null;if(tex){let m=null;try{m=lib?.get?.(tex)}catch{}nm=m?.normalMap||g[tex]||null}const m=new THREE.MeshStandardMaterial({color,roughness,metalness,...extra});if(nm){m.normalMap=nm;m.normalScale.set(ns,ns)}return occPatch(m)};
 const M={dash:S(0x2a2b2e,.72,0,'plastic_dark',.7),dash2:S(0x857b6d,.78,0,'plastic_dark',.7),lea:S(0x222224,.52,0,'leather',.55),lea2:S(0x2c2d31,.5,0,'leather',.7),gloss:S(0x050506,.12),satin:S(0xa9adb2,.34,.92),chrome:S(0xd8dade,.12,1),cloth:S(0x746a5d,.95,0,'fabric',.9),liner:S(0xcfc9bd,.98,0,'fabric',.35),pillar:S(0xc4bdb0,.85,0,'plastic_dark',.5),rub:S(0x0b0b0c,.88),carpet:S(0x2a2723,1,0,'fabric',1),stitch:S(0x8b8f96,.8),red:S(0x8c1010,.35),hole:S(0x020202,1),btn:S(0x232427,.55),
  paint:new THREE.MeshPhysicalMaterial({color:this.paintColor,roughness:.42,metalness:.35,clearcoat:1,clearcoatRoughness:.04}),blk:new THREE.MeshStandardMaterial({color:0x0c0c0d,roughness:.7}),blkg:new THREE.MeshStandardMaterial({color:0x060607,roughness:.25})};
 M.paint.onBeforeCompile=THREE.MeshStandardMaterial.prototype.onBeforeCompile;return this.M=M}
build(){const M=this.mats(),R=this.group,B=new Bag(),X=new Bag(),RB=new Bag(); // interior / outside parts / rear cabin
 R.updateMatrixWorld(true);
 // ===== dashboard =====
 const prof=[[-1.16,.935],[-1.02,.958],[-.88,.970],[-.785,.970],[-.74,.958],[-.722,.93],[-.716,.89],[-.722,.85],[-.708,.80],[-.70,.72],[-.745,.64],[-.85,.56],[-.99,.5]];
 const pc=new THREE.CatmullRomCurve3(prof.map(p=>V(0,p[1],p[0])),false,'centripetal'),dq=V();
 const dashP=(x,v)=>{pc.getPoint(v,dq);const c=x/.74,back=sm(.5,0,v),fr=sm(.22,.42,v),drv=Math.exp(-Math.pow(Math.abs(x-DX)/.215,8));let z=dq.z+c*c*.13*back,y=dq.y-Math.pow(Math.abs(c),6)*.012;z+=fr*(.022*Math.exp(-Math.pow(Math.abs(x)/.19,6))+.05*Math.pow(Math.abs(c),10));z-=drv*.062*sm(.2,.36,v)*sm(.75,.5,v);return[x,y,z]};
 B.add('dash',patch((u,v)=>dashP(mix(-.745,.745,u),v*.52),72,34));B.add('dash2',patch((u,v)=>dashP(mix(-.745,.745,u),.52+v*.48),72,22));
 const fz=(x,y)=>{let lo=.36,hi=.8;for(let i=0;i<18;i++){const m=(lo+hi)/2;if(dashP(x,m)[1]>y)lo=m;else hi=m}return dashP(x,lo)[2]};
 // decor panel + bright line on the passenger side, stitched seam
 for(const[a,b]of[[.165,.735],[-.735,-.585]]){B.add('gloss',sweep(t=>{const x=mix(a,b,t);return V(x,.887,fz(x,.887)+.002)},th=>se(th,.006,.024,3),{nu:16,nv:30,cap:.008}));B.add('satin',sweep(t=>{const x=mix(a,b,t);return V(x,.858,fz(x,.858)+.004)},th=>se(th,.0045,.0035,2),{nu:10,nv:30,cap:.004}))}
 for(let i=0;i<46;i++){const x=.17+i*.0123,d=dashP(x,.335);B.add('stitch',at(rbox(.0075,.0014,.0016,.0006,1),d[0],d[1]+.0008,d[2],0,0,.12))}
 B.add('hole',sweep(t=>{const x=mix(-.56,.56,t),c=x/.74;return V(x,.9565-.003*c*c,-1.035+c*c*.12)},th=>se(th,.014,.004,3),{nu:12,nv:30,cap:.01}));
 for(let i=0;i<40;i++){const x=-.55+i*.0282,c=x/.74;B.add('dash',at(rbox(.003,.006,.026,.001,1),x,.9572-.003*c*c,-1.035+c*c*.12))}
 // speaker grille & passenger airbag seam
 // ===== vents =====
 const vent=(x,y,z,w,h,ry)=>{const f=[at(rrect(w-.008,h-.008,.006),0,0,-.012)],s=[],c=[];const n=Math.round(h/.0125);for(let i=0;i<n;i++)s.push(at(rbox(w-.012,.0022,.014,.001,1),0,(i-(n-1)/2)*(h-.012)/n,-.004,.28));for(let i=0;i<5;i++)s.push(at(rbox(.0015,h-.012,.012,.0007,1),(i-2)*w/5.6,0,-.013));c.push(at(frame(w,h,.011,.0045,.006,.0018),0,0,-.004));s.push(at(rbox(.012,.007,.008,.0025,2),w*.12,0,.004));const T=g=>at(g,x,y,z,-.08,ry,0);B.add('hole',...f.map(T));B.add('btn',...s.map(T));B.add('satin',...c.map(T))};
 vent(-.066,.832,fz(0,.832)+.004,.112,.056,0);vent(.066,.832,fz(0,.832)+.004,.112,.056,0);vent(.655,.905,fz(.655,.905)+.006,.115,.062,-.12);vent(-.662,.905,fz(-.662,.905)+.006,.108,.062,.12);
 // ===== instrument binnacle =====
 const cy=.921,cz=-.752,tilt=-.20;const hood=(th,t)=>{const top=Math.max(0,Math.sin(th)),e=se(th,1,1,3.2);const k=t<.45?mix(1.09,1.03,t/.45):t<.6?1.03-.03*Math.sin((t-.45)/.15*Math.PI/2):mix(1,.93,(t-.6)/.4);const lip=.100*Math.pow(top,.7)+.028;const zz=t<.5?mix(-.09,lip,Math.pow(t/.5,.8)):mix(lip,-.004,(t-.5)/.5);const w=.200*k,h=.079*k;return[DX+e[0]*w,cy+e[1]*h+zz*.16+(top*.004),cz+zz]};
 B.add('dash',patch((u,v)=>hood(u*TAU,v*.5),64,16,{wrap:true,orient:'closed',eye:EYE}));B.add('hole',patch((u,v)=>hood(u*TAU,.5+v*.5),64,10,{wrap:true}));
 this.cluster=new THREE.Group();this.cluster.position.set(DX,cy,cz);this.cluster.rotation.x=tilt;R.add(this.cluster);
 const face=new THREE.Mesh(rrect(.366,.142,.03),this.mFace=new THREE.MeshBasicMaterial({map:gaugeFace()}));face.layers.set(L_COCKPIT);this.cluster.add(face);
 this.dyn=new ClusterDyn();const dy=new THREE.Mesh(rrect(.366,.142,.03),this.mDyn=new THREE.MeshBasicMaterial({map:this.dyn.tex,transparent:true}));dy.position.z=.0015;dy.layers.set(L_COCKPIT);dy.renderOrder=2;this.cluster.add(dy);
 this.needles=[-.1165,.1165].map(x=>{const g=new THREE.Group();const n=new THREE.Mesh(sweep(line(V(-.012,0,0),V(.053,0,0)),(th,t)=>se(th,mix(.0021,.0008,t),.0012,2),{nu:8,nv:4,cap:.001}),this.mNeedle||(this.mNeedle=new THREE.MeshBasicMaterial({color:0xff3a1c})));const c=new THREE.Mesh(at(cyl(.0095,.0105,.006,24),0,0,.002,Math.PI/2),M.gloss);const nn=c.geometry.attributes.position.count;c.geometry.setAttribute('aOcc',new THREE.BufferAttribute(new Float32Array(nn).fill(.4),1));n.position.z=.005;g.add(n);const h=new THREE.Group();h.position.set(x,0,.002);h.add(g,c);n.layers.set(L_COCKPIT);c.layers.set(L_COCKPIT);this.cluster.add(h);return g});
 const cb=new Bag();for(const x of[-.1165,.1165])cb.add('satin',at(new THREE.TorusGeometry(.0632,.0017,8,56),x,0,.002));cb.build(M,this.cluster,{layer:L_COCKPIT,occ:occlusion});
 // clear cover with faint reflection
 // ===== centre screen =====
 {const g=new THREE.Group();g.position.set(.012,.953,fz(0,.9)+.022);g.rotation.set(-.12,-.10,0,'YXZ');R.add(g);g.updateMatrixWorld(true);const b=new Bag();b.add('gloss',rbox(.252,.150,.016,.007,4));b.add('satin',at(frame(.255,.153,.012,.003,.004,.001),0,0,-.006));b.add('dash',at(rbox(.12,.08,.05,.01),0,-.02,-.03));b.build(M,g,{layer:L_COCKPIT,occ:occlusion});this.scr=new ScreenTex();const s=new THREE.Mesh(rrect(.236,.134,.004),this.mScr=new THREE.MeshBasicMaterial({map:this.scr.tex}));s.position.z=.0084;s.layers.set(L_COCKPIT);g.add(s);this.screen=g}
 // ===== climate panel =====
 {const y=.752,z=fz(0,.752)+.004,T=g=>at(g,0,y,z,-.03);B.add('gloss',T(rbox(.268,.066,.012,.012,4)));for(const x of[-.092,0,.092]){B.add('satin',T(at(lathe([[.0225,0],[.0232,.004],[.0225,.017],[.0205,.019]],36),x,0,.005,Math.PI/2)));B.add('btn',T(at(lathe([[0,.0195],[.0185,.0195],[.0205,.0188]],30),x,0,.005,Math.PI/2)));for(let i=0;i<24;i++){const a=i/24*TAU;B.add('satin',T(at(rbox(.0016,.0016,.013,.0006,1),x+Math.cos(a)*.0232,Math.sin(a)*.0232,.014,0,0,a)))}B.add('stitch',T(at(rbox(.002,.010,.0012,.0005,1),x,.0115,.025)))}}
 // ===== decals (icons) =====
 this.mDecal=new THREE.MeshBasicMaterial({map:decalAtlas(),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});const dec=[];const D=(name,w,h,x,y,z,rx=0,ry=0,rz=0,parent=null)=>{const q=DECAL[name],g=new THREE.PlaneGeometry(w,h),uv=g.attributes.uv;for(let i=0;i<4;i++)uv.setXY(i,mix(q[0],q[2],uv.getX(i)),1-mix(q[1],q[3],1-uv.getY(i)));at(g,x,y,z,rx,ry,rz);if(parent){const m=new THREE.Mesh(g,this.mDecal);m.layers.set(L_COCKPIT);m.renderOrder=1;parent.add(m);return m}dec.push(g)};
 {const z=fz(0,.752)+.0115;D('climate',.262,.022,0,.7295,z+.0004,-.03);}
 B.add('btn',at(rbox(.032,.016,.008,.004),0,.7955,fz(0,.7955)+.004,-.05));D('hazard',.014,.0135,0,.7955,fz(0,.7955)+.0088,-.05);
 // engine start button (right of the column)
 {const x=DX+.232,y=.835,z=fz(x,y)+.002;B.add('satin',at(lathe([[.0165,0],[.0185,.002],[.0185,.006],[.016,.0075]],36),x,y,z,Math.PI/2-.05));B.add('gloss',at(lathe([[0,.0075],[.014,.0072],[.0157,.006]],30),x,y,z,Math.PI/2-.05));D('start',.024,.024,x,y+.0004,z+.0082,-.05)}
 // ===== steering column, stalks =====
 const wc=V(DX,.898,-.432),wt=-.43;this.col=new THREE.Group();this.col.position.copy(wc);this.col.rotation.x=wt;R.add(this.col);this.col.updateMatrixWorld(true);
 {const b=new Bag();b.add('dash',sweep(line(V(0,-.012,-.34),V(0,-.008,-.052)),(th,t)=>se(th,mix(.06,.05,t),mix(.055,.043,t),2.8),{nu:28,nv:8,cap1:.012,cap0:.01}));b.add('rub',at(cyl(.030,.030,.03,28),0,0,-.045,Math.PI/2));
  this.stalks=[-1,1].map(s=>{const g=new THREE.Group();g.position.set(s*.045,.006,-.075);this.col.add(g);g.updateMatrixWorld(true);const k=new Bag(),p=spline([[0,0,0],[s*.055,.010,.004],[s*.105,.018,.014],[s*.142,.022,.020]]);k.add('btn',sweep(p,(th,t)=>se(th,mix(.0065,.0085,sm(.35,.6,t)),mix(.009,.0125,sm(.35,.6,t)),2.6),{nu:16,nv:16,cap1:.006,cap0:0}));k.add('satin',at(rbox(.0022,.0262,.0182,.001,1),s*.113,.0195,.0155,0,s*-.13,s*.14));k.add('gloss',at(rbox(.004,.012,.004,.001,1),s*.126,.021,.026,0,s*-.13,s*.14));k.build(M,g,{layer:L_COCKPIT,occ:occlusion});D(s<0?'lights':'wiper',.017,.0125,s*.090,.0165,.0205,0,s*-.13,s*.16,g);return g});b.build(M,this.col,{layer:L_COCKPIT,occ:occlusion})}
 // ===== steering wheel =====
 this.wheel=new THREE.Group();this.col.add(this.wheel);this.wheel.updateMatrixWorld(true);
 {const b=new Bag(),Rr=.1825,ring=(r,z=0)=>t=>{const a=t*TAU;return V(Math.cos(a)*r,Math.sin(a)*r,z)};
  const grip=a=>{const d=Math.min(Math.abs(Math.atan2(Math.sin(a-.42),Math.cos(a-.42))),Math.abs(Math.atan2(Math.sin(a-Math.PI+.42),Math.cos(a-Math.PI+.42))));return Math.exp(-d*d*14)};
  b.add('lea',patch((u,v)=>{const a=u*TAU,th=v*TAU,k=1+.10*grip(a),r=.0162*k,q=.0178*k;const e=se(th,r,q,2.2);const rr=Rr+e[0]-(.0025*grip(a)*(e[0]<0?1:0));return[Math.cos(a)*rr,Math.sin(a)*rr,e[1]]},112,18,{orient:'closed',wrap:true}));
  for(let i=0;i<132;i++){const a=i/132*TAU,r=Rr-.0168-.001*grip(a);b.add('stitch',at(rbox(.0013,.0058,.0014,.0005,1),Math.cos(a)*r,Math.sin(a)*r,.0012,0,0,a+.22))}
  for(const a of[.30,.54+.02,Math.PI-.30,Math.PI-.56])b.add('hole',at(new THREE.TorusGeometry(.0176,.0006,5,28),Math.cos(a)*Rr,Math.sin(a)*Rr,0,Math.PI/2,0,0).applyMatrix4(new THREE.Matrix4()));
  // hub cover: soft trapezoid dome
  const hubR=(th)=>{const e=se(th,.083,.066,3.6);const yy=e[1];return[e[0]*(1+yy*1.7*.9),yy-.004]};
  b.add('lea2',patch((u,v)=>{const h=hubR(u*TAU),r=Math.sin(v*Math.PI/2);return[h[0]*r,h[1]*r,-.030+.040*Math.pow(Math.max(0,1-Math.pow(r,3.2)),.55)]},56,14,{orient:'closed',wrap:true}));
  b.add('satin',at(new THREE.TorusGeometry(.0205,.0011,6,40),0,.006,.0098));b.add('gloss',at(lathe([[0,.0012],[.014,.0010],[.0195,0]],32),0,.006,.0092,Math.PI/2));
  // rear hub body
  b.add('dash',patch((u,v)=>{const h=hubR(u*TAU),k=mix(1.03,.62,v);return[h[0]*k,h[1]*k,mix(-.026,-.062,v)]},40,4,{orient:'closed',wrap:true}));
  // spokes
  for(const s of[-1,1]){b.add('dash',sweep(spline([[s*.060,-.004,-.030],[s*.105,.004,-.024],[s*.150,.012,-.010],[s*.172,.018,-.001]]),(th,t)=>se(th,mix(.031,.019,sm(0,.85,t)),mix(.013,.009,t),3),{nu:20,nv:14,up:V(0,0,1)}));
   b.add('satin',sweep(spline([[s*.074,-.032,-.014],[s*.112,-.022,-.012],[s*.146,-.006,-.003],[s*.166,.003,.006]]),(th,t)=>se(th,.0035,.003,2.4),{nu:8,nv:16,up:V(0,0,1),cap:.003}));
   b.add('gloss',at(rbox(.052,.040,.008,.010,4),s*.113,.005,-.011,0,s*-.13,s*.10));b.add('btn',at(lathe([[0,.0022],[.0125,.002],[.0145,0]],28),s*.113,.005,-.0066,Math.PI/2-.0,0,0));b.add('btn',at(rbox(.010,.006,.004,.002,2),s*.094,.017,-.0075,0,s*-.13,s*.1),at(rbox(.010,.006,.004,.002,2),s*.133,-.006,-.005,0,s*-.13,s*.1));D(s<0?'pad':'cruise',.021,.021,s*.113,.005,-.0038,0,s*-.13,0,this.wheel)}
  for(const s of[-1,1])b.add('satin',sweep(spline([[s*.026,-.058,-.020],[s*.024,-.095,-.017],[s*.022,-.135,-.009],[s*.026,-.170,-.002]]),(th,t)=>se(th,.0085,.0055,2.6),{nu:14,nv:14,up:V(0,0,1)}));b.add('dash',at(rbox(.036,.06,.008,.003),0,-.092,-.022,-.10));
  b.build(M,this.wheel,{layer:L_COCKPIT,occ:occlusion})}
 // ===== console, shifter, handbrake =====
 B.add('dash2',sweep(spline([[0,.585,-.80],[0,.555,-.64],[0,.475,-.46],[0,.462,-.25],[0,.462,.1],[0,.462,.52]]),(th,t)=>se(th,mix(.128,.098,sm(0,.35,t)),.092,4),{nu:32,nv:30}));
 B.add('gloss',at(rbox(.150,.010,.30,.004),0,.5545,-.235));B.add('satin',at(frame(.156,.306,.014,.003,.004,.001),0,.5525,-.235,-Math.PI/2));
 for(const z of[-.035]){for(const x of[.035])B.add('satin',at(new THREE.TorusGeometry(.036,.002,8,36),x,.5605,z,Math.PI/2));B.add('hole',at(new THREE.CircleGeometry(.035,30),.035,.5602,z,-Math.PI/2))}
 B.add('lea',at(rbox(.175,.075,.30,.022,5),.012,.632,.30));for(let i=0;i<34;i++)for(const s of[-1,1])B.add('stitch',at(rbox(.0014,.0012,.005,.0005,1),.012+s*.070,.6696,.175+i*.0078));
 this.lever=new THREE.Group();this.lever.position.set(0,.555,-.275);R.add(this.lever);this.lever.updateMatrixWorld(true);this.manualL=new THREE.Group();this.autoL=new THREE.Group();this.lever.add(this.manualL,this.autoL);
 {const b=new Bag();b.add('lea',patch((u,v)=>{const e=se(u*TAU,1,1,3),k=mix(.048,.010,Math.pow(v,.6)),w=1+.06*Math.sin(v*22)*(1-v);return[e[0]*k*w,v*.062,e[1]*k*w]},28,16,{orient:'closed',wrap:true}));b.add('chrome',at(cyl(.0055,.0065,.06,16),0,.078,0));b.add('lea2',at(lathe([[0,.052],[.012,.0515],[.0205,.046],[.0245,.035],[.0235,.021],[.0165,.008],[.0100,0]],32),0,.092,0));b.add('satin',at(lathe([[.0105,0],[.0118,.004],[.0105,.008]],24),0,.088,0));b.build(M,this.manualL,{layer:L_COCKPIT,occ:occlusion});D('hgate',.029,.029,0,.1450,0,-Math.PI/2,0,0,this.manualL)}
 {const b=new Bag();b.add('chrome',at(cyl(.006,.007,.075,16),0,.035,0));b.add('lea2',sweep(spline([[0,.062,.002],[0,.09,0],[0,.118,-.004],[0,.138,-.010]]),(th,t)=>se(th,mix(.013,.021,sm(.1,.7,t)),mix(.014,.024,sm(.1,.7,t)),2.8),{nu:22,nv:14,up:V(0,0,1),cap1:.016,cap0:.004}));b.add('satin',at(rbox(.006,.020,.012,.003,2),-.021,.112,-.002));b.build(M,this.autoL,{layer:L_COCKPIT,occ:occlusion});this.prnd=D('prnd',.018,.094,-.052,.5602,-.235,-Math.PI/2,0,0,R)}
 this.autoSlot=new THREE.Mesh(at(rrect(.014,.135,.006),0,.5601,-.245,-Math.PI/2),new THREE.MeshBasicMaterial({color:0x010101}));this.autoSlot.layers.set(L_COCKPIT);R.add(this.autoSlot);
 this.hb=new THREE.Group();this.hb.position.set(-.052,.558,.155);R.add(this.hb);this.hb.updateMatrixWorld(true);{const b=new Bag();b.add('btn',sweep(spline([[0,-.01,0],[0,.012,-.06],[0,.022,-.13]]),(th,t)=>se(th,.010,.009,2.6),{nu:14,nv:8}));b.add('lea',sweep(spline([[0,.020,-.10],[0,.030,-.16],[0,.034,-.225]]),(th,t)=>se(th,.0145+.002*Math.sin(t*3),.0165,2.4),{nu:18,nv:12,cap:.008}));b.add('chrome',at(cyl(.0062,.0062,.016,16),0,.0345,-.230,Math.PI/2-.06));b.build(M,this.hb,{layer:L_COCKPIT,occ:occlusion})}
 // ===== pedals & footwell =====
 this.pedals=[['clutch',-.485,.058,.052],['brake',-.375,.075,.052],['brakeA',-.375,.115,.052],['throttle',-.262,.046,.11]].map(([n,x,w,h])=>{const g=new THREE.Group();g.position.set(x,.52,-.92);R.add(g);g.updateMatrixWorld(true);const b=new Bag();b.add('btn',at(rbox(.014,.26,.010,.004,2),0,-.13,0));b.add('rub',at(rbox(w,h,.016,.007,3),0,-.27,.012,-.35));for(let i=0;i<4;i++)b.add('satin',at(rbox(w*.72,.0035,.003,.001,1),0,-.27+(i-1.5)*h*.2,.0205+(i-1.5)*-h*.07,-.35));b.build(M,g,{layer:L_COCKPIT,occ:occlusion});g.userData.n=n;return g});
 B.add('carpet',patch((u,v)=>{const p=[[-1.02,.62],[-1.05,.40],[-.95,.27],[-.75,.22],[0,.21],[1.2,.23]],k=v*5,i=Math.min(4,k|0),f=k-i;return[mix(-.74,.74,u),mix(p[i][1],p[i+1][1],f),mix(p[i][0],p[i+1][0],f)]},10,25,{orient:'up'}));B.add('rub',at(rbox(.44,.012,.55,.005),DX,.232,-.55,.02),at(rbox(.44,.012,.55,.005),.36,.232,-.55,.02));B.add('rub',at(rbox(.075,.20,.02,.008),-.62,.33,-.90,-.55));
 // ===== doors =====
 for(const s of[-1,1]){const dp=(z,v)=>{const y=mix(.962,.24,v),arm=Math.exp(-Math.pow((y-.70)/.052,4))*sm(-.72,-.52,z)*sm(.38,.22,z),top=sm(.90,.97,y);return[s*(.742-.075*arm+.004*Math.sin(v*9)-top*.006),y,z]};
  B.add('dash2',patch((u,v)=>dp(mix(-1.2,.30,u),v),56,40));RB.add('dash2',patch((u,v)=>{const y=mix(.962,.24,v);return[s*.735,y,mix(.30,1.25,u)]},6,6,{eye:V(0,1.1,.5)}));
  B.add('dash',sweep(line(V(s*.742,.958,-1.0),V(s*.742,.966,.30)),th=>se(th,.030,.017,2.6),{nu:18,nv:14}));RB.add('dash',sweep(line(V(s*.742,.966,.30),V(s*.71,.985,1.2)),th=>se(th,.030,.017,2.6),{nu:14,nv:4}));
  B.add('gloss',at(rbox(.052,.008,.17,.004),s*.690,.7565,-.37));for(let i=0;i<(s<0?4:1);i++)B.add('btn',at(rbox(.016,.008,.026,.003,2),s*.690+(i%2-.5)*.022*(s<0?1:0),.7625,-.40+(i>>1)*.04));
  B.add('chrome',sweep(spline([[s*.728,.825,-.50],[s*.708,.828,-.46],[s*.706,.828,-.42],[s*.728,.825,-.385]]),th=>se(th,.004,.010,2.4),{nu:10,nv:14,cap:.003}));B.add('cloth',patch((u,v)=>[s*(.7365),mix(.90,.80,v),mix(-.80,.24,u)],4,4));
  B.add('satin',sweep(line(V(s*.7355,.905,-.86),V(s*.7355,.912,.28)),th=>se(th,.0035,.005,2),{nu:8,nv:6,cap:.003}));
  // window switches, sail panel where the mirror mounts
  B.add('dash',patch((u,v)=>{const z=mix(-1.0,-.785,u),h=mix(.03,.135,1-u);return[s*(.735-.02*v),.962+h*v,z+v*.10]},6,4),patch((u,v)=>[s*(.7352-.02*v),.962+mix(.03,.135,1-u)*v,mix(-1.0,-.785,u)+v*.10],6,4,{eye:V(s*3,1,-.5)}));
  // A pillar, roof rail, B pillar
  const pl=v=>{const p=glassP(s*1.0,v);return V(p[0]+s*.022,p[1]-.004,p[2]+.030)};
  B.add('pillar',sweep(t=>pl(mix(-.03,1,t)),(th,t)=>se(th,mix(.040,.034,t),mix(.030,.026,t),2.7),{nu:20,nv:18,up:V(-s*.35,.8,.45)}));
  B.add('pillar',sweep(spline([[s*.588,1.372,-.30],[s*.600,1.392,-.10],[s*.605,1.395,.3]]),th=>se(th,.036,.026,2.6),{nu:18,nv:14}));RB.add('pillar',sweep(spline([[s*.605,1.395,.3],[s*.600,1.385,.75],[s*.575,1.345,1.05]]),th=>se(th,.036,.026,2.6),{nu:18,nv:10}));
  RB.add('pillar',sweep(spline([[s*.735,.93,.33],[s*.69,1.15,.315],[s*.612,1.385,.30]]),th=>se(th,.052,.024,3.2),{nu:18,nv:12,up:V(-s,0,0)}),sweep(spline([[s*.690,.96,1.26],[s*.635,1.17,1.14],[s*.572,1.35,1.0]]),th=>se(th,.095,.03,3),{nu:18,nv:10,up:V(-s,0,0)}));
  B.add('cloth',sweep(spline([[s*.690,1.17,.262],[s*.66,.98,.245],[s*.69,.60,.25]]),th=>se(th,.023,.002,4),{nu:10,nv:14,up:V(-s,0,0)}));
  // sun visor
  B.add('liner',at(rbox(.36,.014,.125,.007,4),s*.33,1.378,-.232,.13,0,s*-.035));
 }
 // rear-view mirror base patch, header, roof
 const roofY=(x,z)=>1.408+.018*(1-Math.pow(x/.6,2))-.05*Math.pow(Math.max(0,(z-.35)/.8),2)-.03*Math.pow(Math.max(0,(-.1-z)/.22),2);
 B.add('liner',patch((u,v)=>{const x=mix(-.6,.6,u),z=mix(-.325+.045*Math.pow(x/.565,2),.3,v);return[x,roofY(x,z),z]},20,16));RB.add('liner',patch((u,v)=>{const x=mix(-.6,.6,u),z=mix(.3,1.06,v);return[x,roofY(x,z),z]},16,10,{eye:V(0,.9,.4)}));
 B.add('liner',sweep(t=>{const u=mix(-1.03,1.03,t),p=glassP(u,1);return V(p[0],p[1]+.006,p[2]+.018)},th=>se(th,.030,.020,2.8),{nu:14,nv:24}));B.add('pillar',at(rbox(.13,.03,.09,.012,4),0,1.392,-.255,.10));B.add('gloss',at(rbox(.034,.008,.022,.003,2),-.028,1.376,-.25,.1),at(rbox(.034,.008,.022,.003,2),.028,1.376,-.25,.1));
 // ===== seats =====
 const seat=(x,b,tag)=>{const sh=t=>mix(.235,.215,t)*(1-.28*sm(.72,1,t));b.add('cloth',sweep(spline([[x,.50,.325],[x,.68,.36],[x,.88,.415],[x,1.03,.465]]),(th,t)=>{const w=sh(t),e=se(th,w,.052,3);const bol=Math.pow(Math.abs(e[0])/w,4)*.035*(1-t*.6);return[e[0],e[1]+bol*(e[1]>0?1:.2)]},{nu:36,nv:22,up:V(0,0,-1),cap1:.03,cap0:.02}));
  for(const s of[-1,1])b.add('lea',sweep(spline([[x+s*.205,.53,.285],[x+s*.215,.70,.315],[x+s*.195,.88,.375]]),(th,t)=>se(th,.034*(1-.35*t),.038*(1-.3*t),2.4),{nu:16,nv:14,up:V(0,0,-1),cap:.03}));
  b.add('cloth',sweep(spline([[x,.455,.33],[x,.462,.10],[x,.480,-.08],[x,.462,-.17]]),(th,t)=>{const e=se(th,.235,.062,3.4);return[e[0],e[1]+Math.pow(Math.abs(e[0])/.235,4)*.03]},{nu:36,nv:18,cap1:.05,cap0:.02}));for(const s of[-1,1])b.add('lea',sweep(spline([[x+s*.215,.475,.30],[x+s*.222,.49,.05],[x+s*.21,.482,-.13]]),th=>se(th,.036,.045,2.4),{nu:16,nv:12,cap:.03}));
  b.add('lea',sweep(spline([[x-.115,1.135,.475],[x,1.14,.462],[x+.115,1.135,.475]]),th=>se(th,.042,.072,2.8),{nu:20,nv:14,cap:.035,up:V(0,1,0)}));for(const s of[-.05,.05])b.add('chrome',at(cyl(.0055,.0055,.12,10),x+s,1.055,.475,.1));b.add('dash2',at(rbox(.42,.20,.44,.03),x,.33,.06))};
 seat(.36,B);const SD=new Bag();seat(DX,SD);this.seatL=new THREE.Group();R.add(this.seatL);SD.build(M,this.seatL,{layer:L_COCKPIT,occ:occlusion});
 // rear bench & window surround
 RB.add('cloth',sweep(line(V(-.62,.80,1.06),V(.62,.80,1.06)),th=>se(th,.07,.23,3.2),{nu:20,nv:10,cap:.04}),sweep(line(V(-.63,.47,.80),V(.63,.47,.80)),th=>se(th,.25,.07,3.2),{nu:20,nv:10,cap:.04}));for(const x of[-.40,0,.40])RB.add('lea',sweep(line(V(x-.10,1.065,1.09),V(x+.10,1.065,1.09)),th=>se(th,.030,.052,2.8),{nu:16,nv:8,cap:.025}));
 RB.add('carpet',patch((u,v)=>[mix(-.76,.76,u),mix(.20,.98,v),1.10],6,6,{eye:V(0,.8,.2)}),patch((u,v)=>[mix(-.76,.76,u),.24,mix(.3,1.12,v)],6,6,{orient:'up'}));RB.add('cloth',at(rbox(1.42,.26,.46,.04),0,.33,.84));
 RB.add('dash2',patch((u,v)=>[mix(-.7,.7,u),.985,mix(1.10,1.55,v)],8,4,{orient:'up'}));RB.add('rub',sweep(spline([[-.60,1.34,1.05],[0,1.362,1.03],[.60,1.34,1.05]]),th=>se(th,.03,.018,3),{nu:12,nv:12}));for(let i=0;i<9;i++)RB.add('hole',sweep(line(V(-.55,1.06+i*.030,1.39-i*.038),V(.55,1.06+i*.030,1.39-i*.038)),th=>se(th,.0006,.0006,2),{nu:4,nv:2}));
 // ===== bonnet, cowl, outside =====
 const bon=(u,v)=>{const c=u*2-1,a=Math.abs(c),z=mix(-1.205,-2.10,v),w=mix(.745,.655,v*v);let y=.952-.075*v-.085*Math.pow(v,4)-.06*Math.pow(sm(.9,1,v),2)+.026*(1-c*c)-.05*Math.pow(a,6);y+=.010*Math.exp(-Math.pow((a-mix(.70,.55,v))/.055,2))*(1-v*.6)-.006*sm(.35,.62,a)*sm(.72,.60,a);return[c*w,y,z+c*c*.10*(1+v)]};
 X.add('paint',patch(bon,64,36,{orient:'up'}));X.add('blk',patch((u,v)=>{const c=u*2-1,z0=-1.215+c*c*.10,z1=-1.135+c*c*.12;return[c*.745,mix(.935,.945,v)+.006*Math.sin(v*18),mix(z0,z1,v)]},40,8,{orient:'up'}));
 for(const s of[-1,1])X.add('paint',patch((u,v)=>{const z=mix(-1.10,-2.02,u);return[s*mix(mix(.752,.668,u*u),mix(.835,.80,u),v),mix(.90-.085*u-.08*Math.pow(u,4),.78-.07*u,v*v),z+.10*(1+u)]},24,8,{orient:'up'}));
 for(const w of WIPERS){const p=glassXS(w.x,w.s,V());X.add('blk',at(lathe([[0,.012],[.010,.012],[.014,.006],[.015,-.015]],18),p.x,p.y+.004,p.z-.008,-.3))}
 this.wip=WIPERS.map(w=>{const g=new THREE.Group(),b=new Bag();b.add('blk',sweep(spline([[0,.004,0],[w.L*.18,.017,0],[w.L*.36,.016,.004],[w.L*.52,.010,.004]]),(th,t)=>se(th,mix(.0085,.0045,t),mix(.005,.0035,t),2.6),{nu:10,nv:10,cap:.004}),sweep(spline([[w.L*.06,.003,.002],[w.L*.5,.0085,.002],[w.L,.003,.002]]),(th,t)=>se(th,.0065*(1-.5*Math.abs(t*2-1)),.0042,2.4),{nu:10,nv:18,cap:.004}),at(rbox(w.L*.95,.008,.0016,.0006,1),w.L*.53,-.003,.002));b.build(M,g,{layer:L_COCKPIT});R.add(g);return g});
 this.posWipers(0);
 B.build(M,R,{layer:L_COCKPIT,occ:occlusion});X.build(M,R,{layer:L_COCKPIT});const rg=this.rear=new THREE.Group();R.add(rg);RB.build(M,rg,{layer:L_REAR,occ:occlusion});
 for(const g of dec){const m=new THREE.Mesh(g,this.mDecal);m.layers.set(L_COCKPIT);m.renderOrder=1;R.add(m)}
 this.glass()}
glass(){const g=patch((u,v)=>glassP(u*2-1,v),40,24),uv=g.attributes.uv,p=g.attributes.position;for(let j=0;j<=24;j++)for(let i=0;i<=40;i++)uv.setXY(j*41+i,p.getX(j*41+i),j/24*GL);
 const w=WIPERS;this.gu={uT:{value:0},uRain:{value:0},uW:{value:new THREE.Vector3(1e3,1e3,1.1)},uSky:{value:new THREE.Color(.6,.7,.8)},uRoad:{value:new THREE.Color(.12,.12,.12)},uP:{value:w.map(q=>new THREE.Vector4(q.x,q.s,q.L,0))},uA:{value:w.map(q=>new THREE.Vector2(q.a0,q.a1))},uMain:{value:1}};
 const fs=`varying vec2 vU;varying vec3 vN,vV;uniform float uT,uRain,uMain;uniform vec3 uW,uSky,uRoad;uniform vec4 uP[2];uniform vec2 uA[2];
 float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}vec2 h2(vec2 p){float n=h1(p);return vec2(n,h1(p+n+7.1));}
 float age(vec2 p){float a=1e3;if(uMain>.5)for(int i=0;i<2;i++){vec2 d=p-uP[i].xy;float r=length(d);if(r<uP[i].z*.06||r>uP[i].z)continue;float f=(atan(d.y,d.x)-uA[i].x)/(uA[i].y-uA[i].x);if(f<0.||f>1.)continue;float c1=acos(1.-2.*f)/6.28318*uW.z,c2=uW.z-c1,t=uW.x;float q=t>=c2?t-c2:t>=c1?t-c1:t+uW.y-c2;a=min(a,q);}return a;}
 // static drops: returns normal.xy, mask
 vec3 drops(vec2 p,float s,float a,float den){vec2 g=p/s,id=floor(g),f=fract(g)-.5;vec2 r=h2(id);float k=h1(id+3.7);float born=k*9./max(uRain,.15);if(a<born||h1(id+9.1)>den)return vec3(0);vec2 c=(r-.5)*.5;float R=mix(.10,.30,h1(id+1.3))*min(1.,(a-born)*3.);vec2 d=(f-c)*vec2(1.,.86);float l=length(d);return vec3(d/max(R,1e-3),smoothstep(R,R*.75,l));}
 vec3 runs(vec2 p,float a){float s=.034;vec2 g=vec2(p.x/s,p.y/.30);float col=floor(g.x);float k=h1(vec2(col,3.));g.y+=uT*(.10+.30*k)*(uRain+.2)+k*9.;vec2 id=vec2(col,floor(g.y));vec2 f=vec2(fract(g.x)-.5,fract(g.y));if(h1(id)>(uMain>.5?.42:.24)||a<1.2)return vec3(0);float wob=sin(p.y*60.+k*40.)*.05+(k-.5)*.5;vec2 d=vec2((f.x-wob)*s,(f.y-.16)*.30);float R=.0042;float l=length(d*vec2(1.,.75));float m=smoothstep(R,R*.7,l);float tr=smoothstep(.0021,.0008,abs(d.x))*step(0.,d.y)*smoothstep(.24,.0,d.y)*.55;return m>tr?vec3(d/R,m):vec3(d.x/.0021,0.,tr);}
 void main(){vec3 N=normalize(vN),W=normalize(vV);float c=abs(dot(N,W)),fr=pow(1.-c,4.);vec3 col=uSky;float al=.010+fr*.20;
 float e=uMain>.5?smoothstep(.835,.925,vU.y):0.;col=mix(col,uSky*vec3(.05,.10,.16),e);al=max(al,e*.42);
 if(uRain>.002){float a=age(vU);float dn=uMain>.5?1.:.45;vec3 d=runs(vU,a),b=drops(vU,.0125,a,(.48*uRain+.12)*dn);if(b.z>d.z)d=b;b=drops(vU+3.3,.0068,a,(.40*uRain+.1)*dn);if(b.z>d.z)d=b;
  if(d.z>0.){float y=clamp(-d.y*.75+.35,0.,1.);vec3 q=mix(uRoad,uSky*1.05,smoothstep(.15,.95,y));float rim=dot(d.xy,d.xy);q*=mix(1.,.45,smoothstep(.45,1.,rim));q+=uSky*1.4*smoothstep(.10,.0,length(d.xy-vec2(-.32,.42)));float m=d.z*mix(.50,.86,smoothstep(.1,.9,rim));col=mix(col,q,m/max(m+al,1e-3));al=max(al,m);}
  float film=(1.-smoothstep(0.,.5,a))*.05*uRain+uRain*.045*smoothstep(1.,7.,a);al=max(al,film);}
 if(uMain>.5){float hw=mix(.715,.565,vU.y/.935),ed=min(hw-abs(vU.x),min(vU.y+.004,.935-vU.y));vec2 q=vU/.0026;q.x+=mod(floor(q.y),2.)*.5;float px=fwidth(vU.x)/.0026,rd=mix(.46,.10,clamp((ed-.006)/.009,0.,1.));float dt=smoothstep(rd+px*.5,rd-px*.5,length(fract(q)-.5))*step(ed,.015);dt=mix(dt,smoothstep(.015,.006,ed)*.75,smoothstep(.12,.32,px));float fm=max(smoothstep(.0068,.0055,ed),dt);fm=max(fm,smoothstep(.062,.058,abs(vU.x))*smoothstep(.872,.876,vU.y));col=mix(col,vec3(.004),fm);al=max(al,fm);}
 gl_FragColor=vec4(col,al);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`,vs='varying vec2 vU;varying vec3 vN,vV;void main(){vU=uv;vec4 m=modelViewMatrix*vec4(position,1.);vN=normalMatrix*normal;vV=-m.xyz;gl_Position=projectionMatrix*m;}';
 const mk=(geo,u)=>{const m=new THREE.Mesh(geo,new THREE.ShaderMaterial({uniforms:u,vertexShader:vs,fragmentShader:fs,transparent:true,depthWrite:false,side:THREE.DoubleSide}));m.layers.set(L_COCKPIT);m.renderOrder=50;this.group.add(m);return m};mk(g,this.gu);
 const side={...this.gu,uMain:{value:0}};for(const s of[-1,1]){const q=patch((u,v)=>{const y=mix(.965,1.372,v),z=mix(mix(-.93,-.30,v),.29,u);return[s*mix(.742,.602,v),y,z]},4,4);mk(q,side)}}
posWipers(f){const a=this._a||(this._a=V()),b=this._b||(this._b=V()),c=this._c||(this._c=V()),n=this._n||(this._n=V()),m=this._m||(this._m=new THREE.Matrix4());
 for(let i=0;i<2;i++){const w=WIPERS[i],g=this.wip[i],h=mix(w.a0,w.a1,f);glassXS(w.x,w.s,a);glassXS(w.x+Math.cos(h)*w.L,w.s+Math.sin(h)*w.L,b);glassXS(w.x+Math.cos(h)*w.L*.5,w.s+Math.sin(h)*w.L*.5,c);b.sub(a);const L=b.length();b.divideScalar(L);n.set(0,.84,-.54);n.addScaledVector(b,-n.dot(b)).normalize();const bow=Math.max(0,c.sub(a).dot(n));c.crossVectors(b,n);m.makeBasis(b,n,c);g.quaternion.setFromRotationMatrix(m);g.position.copy(a).addScaledVector(n,.010+bow*.7)}}
update(dt,s,cam){const c=this.ctx;this.t+=dt;const env=c.env,set=c.settings;const ex=env?.exposure?Math.min(1.2,.8/env.exposure):1;const night=env?(env.isNight?1:(set?.get?.('time')==='dusk'?.5:0)):(set?.get?.('time')==='night'?1:0);this.night=night;
 // wheel, stalks, levers, pedals
 this.wheel.rotation.z=-s.steer*this.range/2;const L=this.stalks[0],Rr=this.stalks[1],k=Math.min(1,dt*18);const up=s.signal==='right'?.13:s.signal==='left'?-.13:0;L.rotation.z+=(-up-L.rotation.z)*k;L.rotation.y+=((s.flash?-.12:s.highBeam?.09:0)-L.rotation.y)*k;Rr.rotation.z+=(s.wipers*-.07-Rr.rotation.z)*k;
 const man=s.trans==='manual';this.manualL.visible=man;this.autoL.visible=this.autoSlot.visible=this.prnd.visible=!man;let gx=0,gz=0;if(man){const g=s.gear;if(g!==0){const q=g<0?5:g-1;gx=(q>>1)-1;gz=q&1?1:-1}}const kk=Math.min(1,dt*14);this.gear.x+=(gx-this.gear.x)*kk;this.gear.z+=(gz-this.gear.z)*(Math.abs(gx-this.gear.x)>.25?kk*.2:kk);
 if(man){this.manualL.rotation.set(this.gear.z*.24,0,-this.gear.x*.20)}else{const i='PRND'.indexOf(s.selector),z=.045-.030*(3-i)+0;this.autoL.position.z+=(z-this.autoL.position.z)*kk;this.autoL.position.x=0}
 this.hb.rotation.x=s.handbrakeLever*.42;for(const p of this.pedals){const n=p.userData.n;p.visible=n==='throttle'||(man?n!=='brakeA':n==='brakeA');p.rotation.x=(n==='clutch'?s.clutch*.36:n==='throttle'?s.throttle*.24:s.brake*.20)}
 // gauges
 const crank=s.cranking,ign=s.engineOn||crank||s.stalled||s.speed*s.speed>.01||this.ign;const TA=v=>Math.PI*7/6-v*Math.PI*4/3;const kn=Math.min(1,dt*12);this.nr=(this.nr||0)+(s.rpm-(this.nr||0))*kn;this.ns=(this.ns||0)+(s.kmh-(this.ns||0))*kn;this.needles[0].rotation.z=TA(clamp(this.nr/8000,0,1));this.needles[1].rotation.z=TA(clamp(this.ns/180,0,1));
 const lum=env?.exposure?ex*(night>.7?1.25:1):night>.7?.55:night>.2?.8:1;const lit=s.lowBeam||night>.2;this.mFace.color.setScalar(lit?lum*1.15:.62);this.mNeedle.color.setRGB(1.6*lum,.28*lum,.10*lum);this.mDyn.color.setScalar(1.5*lum);this.mScr.color.setScalar(ign?1.05*lum:.02);this.mDecal.color.setScalar(lit?lum*.95:.55);
 this.dyn.update(this.t,s,c.settings);this.scr.update(this.t,s,this.info,c);
 // interior glow at night (gauges + screen) in view space
 if(cam){const m=this._w||(this._w=new THREE.Matrix4());this.group.updateWorldMatrix(true,false);m.copy(cam.matrixWorld).invert().multiply(this.group.matrixWorld);CU.uGp.value[0].set(DX,.93,-.66).applyMatrix4(m);CU.uGp.value[1].set(.01,.955,-.62).applyMatrix4(m)}
 const gl=night*(env?.exposure?.45:.7);CU.uGc.value[0].setRGB(.55,.62,.75).multiplyScalar(gl*.9);CU.uGc.value[1].setRGB(.40,.55,.85).multiplyScalar(ign?gl*1.1:0);CU.uDim.value=1-.68*night;CU.uAmb.value.setRGB(.010,.012,.016).multiplyScalar(night*(env?.exposure?.6:1));
 // rain + wipers
 const ws=env?.windshield,rain=ws?.uRain?.value??env?.rain??(set?.get?.('weather')==='rain'?1:0);const S=s.wipers===1?1.35:1.05,gap=s.wipers===1?S+2.6:S;if(this.wT<this.wS){this.wT+=dt}else{this.wT+=dt;if(s.wipers>0&&this.wT>=(this.wOn?gap:0)){this.wGap=Math.min(this.wT,1e3);this.wT=0;this.wS=S;this.wOn=true}if(!s.wipers)this.wOn=false}
 const q=this.wT<(this.wS||1)?.5-.5*Math.cos(this.wT/this.wS*TAU):0;if(q!==this.wq){this.wq=q;this.posWipers(q)}
 const u=this.gu;u.uT.value=this.t%1000;u.uRain.value=rain;u.uW.value.set(Math.min(this.wT,1e3),this.wGap,this.wS||1.05);const sky=ws?.uAmb?.value||c.scene?.fog?.color;if(sky)u.uSky.value.copy(sky);else u.uSky.value.setRGB(.55,.63,.72).multiplyScalar(night?.05:1);if(night>.6)u.uSky.value.r+=.018*ex,u.uSky.value.g+=.014*ex,u.uSky.value.b+=.010*ex;u.uRoad.value.copy(u.uSky.value).multiplyScalar(.16)}
setPaint(color){this.M.paint.color.set(color)}
dispose(){this.group.traverse(o=>{o.geometry?.dispose();});for(const k in this.M)this.M[k].dispose();this.group.removeFromParent()}
}

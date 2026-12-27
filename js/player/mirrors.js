// Real mirrors: reflected-eye off-axis cameras into render targets (convex factor k < 1 widens the view).
import * as THREE from 'three';
import {V,rrect,rbox,patch,se,sweep,spline,at,Bag,frame} from './geo.js';
import {L_COCKPIT,L_REAR,occlusion} from './cockpit.js';
const LW=0,L_EXT=3;
export class Mirrors{
constructor(ctx,cockpit){this.ctx=ctx;this.ck=cockpit;this.i=0;this.n=0;this.tilt=0;this.tiltMode='auto';this.eye=V();const R=cockpit.group,M=cockpit.M;R.updateMatrixWorld(true);
 this.list=[{id:'int',p:V(-.005,1.300,-.425),w:.228,h:.058,r:.022,k:.80,view:V(.0,-.035,1),px:[640,164]},{id:'left',p:V(-.962,1.005,-.62),w:.170,h:.112,r:.03,k:.44,view:V(-.085,-.05,1),px:[384,256]},{id:'right',p:V(.962,1.005,-.62),w:.170,h:.112,r:.03,k:.40,view:V(.095,-.05,1),px:[384,256]}];
 for(const m of this.list){m.g=new THREE.Group();m.g.position.copy(m.p);R.add(m.g);m.cam=new THREE.PerspectiveCamera();m.cam.matrixAutoUpdate=false;m.cam.layers.set(LW);m.cam.layers.enable(m.id==='int'?L_REAR:L_EXT);m.cam.far=m.id==='int'?260:180;
  const geo=rrect(m.w,m.h,m.r,8),uv=geo.attributes.uv;for(let i=0;i<uv.count;i++)uv.setX(i,1-uv.getX(i));m.mat=new THREE.MeshBasicMaterial({color:0xffffff});m.mesh=new THREE.Mesh(geo,m.mat);m.mesh.layers.set(L_COCKPIT);m.g.add(m.mesh);m.rt=null;m.view0=m.view.clone();
  const b=new Bag();m.g.updateMatrixWorld(true);if(m.id==='int'){b.add('gloss',at(rbox(m.w+.016,m.h+.016,.022,.0109,5),0,0,-.0122));b.build(M,m.g,{layer:L_COCKPIT,occ:occlusion})}else{b.add('blk',at(frame(m.w+.004,m.h+.004,m.r,.003,.006,.001),0,0,-.007));b.build(M,m.g,{layer:L_COCKPIT})}
  // fixed housing
  const h=m.house=new THREE.Group();h.position.copy(m.p);R.add(h);const hs=m.id==='int'?null:new THREE.Group();if(hs){m.shell=hs;hs.position.copy(m.p);R.add(hs)}const hb=new Bag();if(m.id==='int'){hb.add('dash',sweep(spline([[0,.012,-.022],[0,.030,-.030],[0,.052,-.012],[0,.070,.035]]),(th,t)=>se(th,.012+.012*t*t,.009,2.4),{nu:14,nv:12}))}
  else{const s=m.id==='left'?-1:1,sb=new Bag();sb.add('paint',patch((u,v)=>{const e=se(u*Math.PI*2,1,1,2.9),r=Math.sin(Math.min(1,v)*Math.PI/2);return[e[0]*(m.w/2+.014)*r+s*.004*(1-r),e[1]*(m.h/2+.014)*r-.004,-.002-.082*Math.pow(Math.max(0,1-Math.pow(r,2.6)),.5)]},48,14,{orient:'closed',wrap:true}));sb.add('blk',patch((u,v)=>{const e=se(u*Math.PI*2,1,1,2.9),k=1-.10*v;return[e[0]*(m.w/2+.014)*k,e[1]*(m.h/2+.014)*k-.004,-.002-.016*v]},48,3,{wrap:true}));hb.add('blk',sweep(spline([[-s*.02,-.062,-.050],[-s*.10,-.070,-.046],[-s*.225,-.030,-.030]]),(th,t)=>se(th,.026,.016,2.6),{nu:16,nv:10}));sb.build(M,hs,{layer:L_COCKPIT})}
  hb.build(M,h,{layer:L_COCKPIT,occ:m.id==='int'?occlusion:null})}
 this.a=V();this.x=V();this.y=V();this.z=V();this.q=new THREE.Matrix4();this.fr=new THREE.Frustum();this.sp=new THREE.Sphere();this.clear=new THREE.Color()}
level(){const l=this.ctx.settings?.get?.('mirrors');return l===undefined?2:+l}
target(m,lvl){const k=lvl>1?1:.6,w=Math.round(m.px[0]*k),h=Math.round(m.px[1]*k);if(m.rt&&(m.rt.width!==w)){m.rt.dispose();m.rt=null}if(!m.rt){m.rt=new THREE.WebGLRenderTarget(w,h,{type:THREE.HalfFloatType,samples:lvl>1?2:0,generateMipmaps:false});m.mat.map=m.rt.texture;m.mat.needsUpdate=true}return m.rt}
aim(m,eye){const s=m.id==='left'?-1:1;m.view.copy(m.view0);if(m.id!=='int'&&this.tilt>0){m.view.y+=(-.36-m.view0.y)*this.tilt;m.view.x+=(s*.04-m.view0.x)*this.tilt}
 const N=this.z.copy(eye).sub(m.p).normalize(),d=this.a.copy(m.view).normalize();N.add(d).normalize();const X=this.x.set(0,1,0).cross(N).normalize(),Y=this.y.crossVectors(N,X);this.q.makeBasis(X,Y,N);m.g.quaternion.setFromRotationMatrix(this.q);if(m.shell&&!(this.tilt>0))m.shell.quaternion.copy(m.g.quaternion);
 const e=this.a.copy(eye).sub(m.p),ex=e.dot(X)*m.k,ey=e.dot(Y)*m.k,ez=e.dot(N)*m.k,c=m.cam;c.near=ez;const w=m.w/2,h=m.h/2;c.projectionMatrix.makePerspective(ex-w,ex+w,h-ey,-h-ey,ez,c.far,c.coordinateSystem,c.reversedDepth);c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
 // camera basis: right=-X up=Y back=-N
 const P=e.copy(m.p).addScaledVector(X,ex).addScaledVector(Y,ey).addScaledVector(N,-ez);X.negate();N.negate();c.matrix.makeBasis(X,Y,N).setPosition(P);c.matrix.premultiply(this.ck.group.matrixWorld);c.matrixWorld.copy(c.matrix);c.matrixWorldInverse.copy(c.matrixWorld).invert();c.matrixWorldNeedsUpdate=false;c.matrixWorldAutoUpdate=false}
// call after the main camera is final for this frame
update(dt,eye,rev,active,force){const lvl=this.level();const want=this.tiltMode===true||(this.tiltMode==='auto'&&rev)?1:0;this.tilt+=(want-this.tilt)*Math.min(1,dt*5);if(Math.abs(want-this.tilt)<.002)this.tilt=want;for(const m of this.list)m.mesh.visible=true;
 if(lvl<=0){for(const m of this.list)if(m.mat.map){m.rt?.dispose();m.rt=null;m.mat.map=null;m.mat.color.setRGB(.25,.3,.35);m.mat.needsUpdate=true}}
 const cam=this.ctx.camera;this.n++;if(!active&&!force)return;for(const m of this.list)this.aim(m,eye);if(lvl<=0||!this.ctx.renderer||!this.ctx.scene)return;
 cam.updateMatrixWorld();this.q.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);this.fr.setFromProjectionMatrix(this.q,cam.coordinateSystem,cam.reversedDepth);
 const pl=this.ctx.pipeline;if(pl?.renderMirror){for(const m of this.list){this.sp.center.copy(m.p).applyMatrix4(this.ck.group.matrixWorld);this.sp.radius=m.w*.5;if(m.rt&&!force&&!this.fr.intersectsSphere(this.sp))continue;const rt=this.target(m,lvl);m.mat.color.setScalar(.9);pl.renderMirror(m.cam,rt,lvl>1?(m.id==='int'?2:1):4)}return}
 if(!force&&lvl===1&&(this.n&1))return;
 for(let t=0;t<3;t++){const m=this.list[this.i=(this.i+1)%3];this.sp.center.copy(m.p).applyMatrix4(this.ck.group.matrixWorld);this.sp.radius=m.w*.5;if(m.rt&&!force&&!this.fr.intersectsSphere(this.sp))continue;this.render(m,lvl);if(!force)break}}
render(m,lvl){const{renderer:r,scene}=this.ctx,rt=this.target(m,lvl);m.mat.color.setScalar(.9);const vis=this.ck.group.visible;
 const old=r.getRenderTarget(),sa=r.shadowMap.autoUpdate;r.shadowMap.autoUpdate=false;r.setRenderTarget(rt);r.clear();r.render(scene,m.cam);r.setRenderTarget(old);r.shadowMap.autoUpdate=sa;this.ck.group.visible=vis}
dispose(){for(const m of this.list)m.rt?.dispose()}
}

// Driver / chase / hood / top cameras for ctx.camera
import * as THREE from 'three';
import {V,EYE,clamp,mix,sm} from './geo.js';
export const MODES=['cockpit','chase','hood','top'];
export class Cameras{
constructor(ctx,root){this.ctx=ctx;this.root=root;this.mode='cockpit';this.look={l:false,r:false,b:false};this.yaw=0;this.pitch=0;this.lean=V();this.lv=V();this.tgt=V();this.eye=V();this.p=V();this.q=new THREE.Quaternion();this.e=new THREE.Euler(0,0,0,'YXZ');this.cy=null;this.cp=V();this.ct=V();this.t=0;this.back=0;this.height=0;this.lookPitch=0;this.fovAdd=0}
set(m){if(!MODES.includes(m))return;this.mode=m;this.cy=null;this.layers()}
next(){this.set(MODES[(MODES.indexOf(this.mode)+1)%MODES.length])}
layers(){const c=this.ctx.camera;if(!c)return;const L=c.layers,inn=this.mode==='cockpit';L.enable(0);L.enable(1);if(inn){L.enable(2);L.enable(4);L.disable(3)}else{L.disable(2);L.disable(4);L.enable(3)}}
seat(out){const s=this.ctx.settings;return out.copy(EYE).add(this.p.set(0,(s?.get?.('seatY')||0),(s?.get?.('seatZ')||0)))}
update(dt,s){const c=this.ctx.camera;if(!c)return;this.t+=dt;const set=this.ctx.settings,fov=+(set?.get?.('fov')||68);if(!this._l||this._l!==this.mode){this._l=this.mode;this.layers()}
 // head-relative targets
 const lk=this.look,ty=lk.b?(this.mode==='cockpit'?-2.62:Math.PI):lk.l?.82:lk.r?-1.08:0,k=1-Math.exp(-dt*9);this.yaw+=(ty-this.yaw)*k;this.back+=((lk.b?1:0)-this.back)*k;
 const gl=this.mode==='cockpit'?Math.min(1,Math.abs(this.yaw)/1.05)*(1-this.back):0;let nf=fov*(1-.34*gl),near=.1;const root=this.root;
 if(this.mode==='cockpit'){
  // inertia: head lags body acceleration
  const L=this.lean,W=this.lv,tx=clamp(-s.ay*.0045,-.035,.035),tz=clamp(s.ax*.005,-.045,.035),tk=s.kick||0;W.x+=dt*(90*(tx-L.x)-15*W.x);W.z+=dt*(90*(tz-L.z)-15*W.z);W.y+=dt*(160*(-L.y)-14*W.y+tk*Math.sin(this.t*47)*6);L.addScaledVector(W,Math.min(dt,.03));L.x=clamp(L.x,-.08,.08);L.y=clamp(L.y,-.04,.04);L.z=clamp(L.z,-.08,.08);
  const sh=(s.shudder||0)*.006*Math.sin(this.t*70)+(s.engineOn?.00016*Math.sin(this.t*s.rpm*.21):0)+Math.min(s.kmh,60)*.000012*Math.sin(this.t*31);
  this.seat(this.eye);const side=Math.abs(this.yaw)*(1-this.back);this.tgt.copy(this.eye).add(L);this.tgt.y+=sh;this.tgt.x+=this.back*.20-Math.sin(this.yaw)*.035*(1-this.back);this.tgt.z-=this.back*.04+side*.02;
  this.e.set(-.062+this.lookPitch-.05*sm(.4,1.1,side)*1+this.back*.0,this.yaw-s.steer*.05*sm(.1,3,Math.abs(s.speed))*(1-Math.min(1,side)),L.x*-.25);
  c.position.copy(this.tgt).applyMatrix4(root.matrixWorld);c.quaternion.copy(root.quaternion).multiply(this.q.setFromEuler(this.e))}
 else if(this.mode==='hood'){this.tgt.set(0,1.34,-.72);c.position.copy(this.tgt).applyMatrix4(root.matrixWorld);this.e.set(-.09,this.yaw,0);c.quaternion.copy(root.quaternion).multiply(this.q.setFromEuler(this.e))}
 else if(this.mode==='top'){const h=clamp(11+Math.abs(s.speed)*.7,11,26);this.height+=(h-this.height)*(this.cy===null?1:1-Math.exp(-dt*2));this.cy=0;const f=Math.min(4,Math.max(0,s.speed)*.35);this.tgt.set(s.x-Math.sin(s.yaw)*f,s.y,s.z-Math.cos(s.yaw)*f);c.position.set(this.tgt.x,s.y+this.height,this.tgt.z);this.e.set(-Math.PI/2,s.yaw,0);c.quaternion.setFromEuler(this.e);nf=54;near=1}
 else{if(this.cy===null)this.cy=s.yaw;let d=s.yaw-this.cy;d=Math.atan2(Math.sin(d),Math.cos(d));this.cy+=d*(1-Math.exp(-dt*(2.2+Math.min(Math.abs(s.speed),12)*.25)));const y=this.cy+this.yaw+(s.speed<-.4&&0),D=6.0+Math.min(Math.abs(s.speed)*.05,1.2);this.ct.set(s.x,s.y+1.15,s.z);this.cp.set(s.x+Math.sin(y)*D,s.y+2.35,s.z+Math.cos(y)*D);const g=this.ctx.world?.groundHeight?.(this.cp.x,this.cp.z)||0;if(this.cp.y<g+.6)this.cp.y=g+.6;c.position.copy(this.cp);c.up.set(0,1,0);c.lookAt(this.ct);nf=Math.min(fov,60);near=.3}
 nf+=this.fovAdd;if(c.fov!==nf||c.near!==near){c.fov=nf;c.near=near;c.updateProjectionMatrix()}c.updateMatrixWorld()}
}

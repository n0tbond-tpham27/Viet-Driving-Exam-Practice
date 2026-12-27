// Player: vehicle physics + cockpit + mirrors + cameras + exterior. ctx.player
import * as THREE from 'three';
import {Vehicle,SPEC} from './vehicle.js';import {Cockpit} from './cockpit.js';import {Mirrors} from './mirrors.js';import {Cameras} from './cameras.js';import {Exterior} from './exterior.js';import {V} from './geo.js';
export class Player{
constructor(ctx){this.ctx=ctx;ctx.player=ctx.player||this;this.vehicle=new Vehicle(ctx);this.state=this.vehicle.state;this.root=new THREE.Group();this.root.name='player';this.root.rotation.order='YXZ';ctx.scene?.add(this.root);this.enabled=true;this.off=[];
 this.exterior=new Exterior(ctx,{paint:0x8f1d1f});this.root.add(this.exterior.group);this.cockpit=new Cockpit(ctx,{paint:0x8f1d1f});this.root.add(this.cockpit.group);this.mirrors=new Mirrors(ctx,this.cockpit);this.cameras=new Cameras(ctx,this.root);this._ob={x:0,z:0,yaw:0,hw:0,hl:0};this._eye=V();
 this.bind();const o=ctx.settings?.onChange?.('transmission',v=>this.vehicle.setTrans(v));if(o)this.off.push(o);this.spawn({x:0,z:0,yaw:0,cold:true})}
bind(){const I=this.ctx.input,v=this.vehicle,s=this.state;if(!I?.on)return;const on=(a,f)=>{const o=I.on(a,f);if(typeof o==='function')this.off.push(o)},edge=(a,f)=>on(a,d=>{if(d!==false&&this.enabled)f()});
 for(const a of['signalLeft','signalRight','hazard','lights','highBeam','wipers','handbrake','seatbelt'])edge(a,()=>v.toggle(a));edge('engine',()=>v.startStop());edge('shiftUp',()=>v.shift(1));edge('shiftDown',()=>v.shift(-1));edge('selectorUp',()=>v.selector(1));edge('selectorDown',()=>v.selector(-1));edge('camera',()=>this.nextCamera());edge('mirrorTilt',()=>this.toggleMirrorTilt());
 on('horn',d=>{s.horn=d!==false});let hb=false;on('flash',d=>{const f=d!==false;if(f&&!s.flash){hb=s.highBeam;s.highBeam=true}else if(!f&&s.flash)s.highBeam=hb;s.flash=f});const L=this.cameras.look;on('lookLeft',d=>{L.l=d!==false});on('lookRight',d=>{L.r=d!==false});on('lookBack',d=>{L.b=d!==false})}
async init(){await this.exterior.init();this.cockpit.setPaint(this.exterior.color)}
spawn(p){this.vehicle.spawn(p);this.cameras.cy=null;this.cameras.lean.set(0,0,0);this.cameras.lv.set(0,0,0);this.place()}
setCamera(m){this.cameras.set(m)}
get cameraMode(){return this.cameras.mode}
nextCamera(){this.cameras.next();this.ctx.bus?.emit('camera:change',{mode:this.cameras.mode})}
toggleMirrorTilt(){const m=this.mirrors;m.tiltMode=m.tilt>.5?false:true}
obb(){const s=this.state,o=this._ob;o.x=s.x;o.z=s.z;o.yaw=s.yaw;o.hw=s.hw;o.hl=s.hl;return o}
frontPoint(out={x:0,z:0}){const s=this.state;out.x=s.x-Math.sin(s.yaw)*s.hl;out.z=s.z-Math.cos(s.yaw)*s.hl;return out}
applyImpulse(jx,jz,px,pz){this.vehicle.applyImpulse(jx,jz,px,pz)}
place(){const s=this.state,r=this.root;r.position.set(s.x,s.y,s.z);r.rotation.set(s.pitch,s.yaw,s.roll);r.updateMatrixWorld(true)}
update(dt){const I=this.ctx.input,s=this.state;if(this.enabled){this.vehicle.update(dt,I?.state);I?.setForces?.(this.vehicle.ffb)}
 this.place();const inn=this.cameras.mode==='cockpit';this.cockpit.group.visible=inn;this.exterior.update(dt,s);this.cameras.update(dt,s);s.headYaw=this.cameras.yaw;if(inn){this.cockpit.seatL.visible=this.cameras.back>.3;this.cockpit.update(dt,s,this.ctx.camera);this.mirrors.update(dt,this.cameras.seat(this._eye),s.gear<0,true)}}
dispose(){for(const f of this.off)f();this.cockpit.dispose();this.mirrors.dispose();this.exterior.dispose();this.root.removeFromParent()}
}
export {SPEC};

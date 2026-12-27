// autopilot.js — drives layout.ideal with pure pursuit (tests, demo ghost). KinCar = kinematic stand-in with player.state fields.
import {REAR,FRONT,CAR} from './layout.js';
export class KinCar{
constructor(trans='auto'){this.maxSteer=.6056;this.state={x:0,y:0,z:0,yaw:0,speed:0,steer:0,rpm:900,engineOn:true,stalled:false,trans,selector:'D',gear:1,signal:'off',seatbelt:true,handbrake:false,hw:CAR.hw,hl:CAR.hl,wheelbase:CAR.wb,wheels:[0,1,2,3].map(()=>({x:0,z:0,onGround:true}))};this.cmd={steer:0,v:0,acc:2}}
spawn(p){Object.assign(this.state,{x:p.x,z:p.z,yaw:p.yaw,speed:0,steer:0});this._w()}
_w(){const s=this.state,c=Math.cos(s.yaw),q=Math.sin(s.yaw);for(let i=0;i<4;i++){const a=(i&1?1:-1)*CAR.track/2,b=i<2?-(CAR.wb-REAR):REAR;s.wheels[i].x=s.x+c*a+q*b;s.wheels[i].z=s.z-q*a+c*b}}
update(dt){const s=this.state,c=this.cmd,ds=Math.max(-.9*dt,Math.min(.9*dt,c.steer-s.steer));s.steer=Math.max(-1,Math.min(1,s.steer+ds));/* full lock in ~1.1 s */
const dv=c.v-s.speed,a=(Math.abs(c.v)<Math.abs(s.speed)?(c.brake||2.5):c.acc||1.3)*dt;s.speed+=Math.max(-a,Math.min(a,dv));
let rx=s.x+Math.sin(s.yaw)*REAR,rz=s.z+Math.cos(s.yaw)*REAR;const k=Math.tan(s.steer*this.maxSteer)/CAR.wb,y0=s.yaw;s.yaw-=k*s.speed*dt;const ym=(y0+s.yaw)/2;rx-=Math.sin(ym)*s.speed*dt;rz-=Math.cos(ym)*s.speed*dt;s.x=rx-Math.sin(s.yaw)*REAR;s.z=rz-Math.cos(s.yaw)*REAR;s.rpm=900+Math.abs(s.speed)*220/(s.gear||1);this._w()}
}
export class Autopilot{
constructor(yard,exam,car){this.y=yard;this.e=exam;this.c=car;this.L=yard.layout;this.reset();this.over={}}
reset(){this.leg=0;this.s=null;this.hold=0;this.done=new Set()}
/** over: {noBelt,noSignal,offset:fn(front)->m,skipStop:Set(line name),vmax,...} scripted mistakes */
update(dt){const L=this.L,M=L.M,st=this.c.state,cmd=this.c.cmd,E=this.e.state,o=this.over;let g=L.ideal[this.leg];const rx=st.x+Math.sin(st.yaw)*REAR,rz=st.z+Math.cos(st.yaw)*REAR;
if(this.s==null){if(!g.step){// find the leg for a practice start
const cs=this.e.s;const i=L.ideal.findIndex(q=>!q.step&&L.fwd.near(rx,rz,cs-15,cs+15)<=q.s1);this.leg=i<0?0:i;g=L.ideal[this.leg];this.s=L.fwd.near(rx,rz,cs-15,cs+15)}else this.s=g.s0}
this.s=g.track.near(rx,rz,this.s-1,this.s+2);const front=this.e.front??0,left=g.s1-this.s;
const Ld=Math.max(g.step?.9:1.1,Math.abs(st.speed)*.55),p=g.track.at(Math.min(g.track.length,this.s+Ld));let tx=p.x,tz=p.z;if(this.s+Ld>g.s1){const q=g.track.at(g.s1),ex=(this.s+Ld-g.s1)*g.dir;tx=q.x-Math.sin(q.yaw)*ex;tz=q.z-Math.cos(q.yaw)*ex}
if(o.offset&&g.dir>0){const d=o.offset(front);tx+=Math.cos(p.yaw)*d;tz-=Math.sin(p.yaw)*d}
const dx=tx-rx,dz=tz-rz,lat=dx*Math.cos(st.yaw)-dz*Math.sin(st.yaw),l2=dx*dx+dz*dz;cmd.steer=Math.max(-1,Math.min(1,Math.atan(CAR.wb*2*lat/Math.max(.3,l2))/this.c.maxSteer));
// speed
let k=0;for(let d=0;d<6;d+=.75){const a=g.track.at(Math.min(g.track.length,this.s+d)),b=g.track.at(Math.min(g.track.length,this.s+d+.5));k=Math.max(k,Math.abs(b.yaw-a.yaw)/.5)}
let v=o.vmax||5.6;v=Math.min(v,k>.2?.75:k>.08?3:9);if(g.step){const a=g.track.at(Math.min(g.track.length,this.s+.2)),b=g.track.at(Math.min(g.track.length,this.s+1.2)),c=g.track.at(Math.max(0,this.s-.5)),e=g.track.at(Math.min(g.track.length,this.s+.1));v=Math.abs((b.yaw-a.yaw)-(e.yaw-c.yaw)/.6)>.12?.28:.6}const stopAt=d=>{v=Math.min(v,Math.sqrt(Math.max(0,2*1.2*(d-.02))))};
if(!g.step){for(const n of['pedLine','hillLine','railLine'])if(!this.done.has(n)&&!o.skip?.has(n)){const d=M[n]-.25-(o.short||0)-front;if(d>-.6){stopAt(d);if(d<.1&&Math.abs(st.speed)<.03){this.hold+=dt;if(this.hold>1){this.done.add(n);this.hold=0}}}else this.done.add(n)}
for(const q of L.steps[5].passes){const d=q.line-.25-front;if(d>-.2&&d<25&&!o.red){const s=this.e.sig.state(q.group);if(s.color!=='green'||s.remaining<d/4+2)stopAt(d)}}
if(front>M.gearIn&&front<M.gear2+1&&!o.noGear){v=front<M.gear1-8?5:7.3;cmd.acc=1.8}else cmd.acc=1.3;if(front>M.gear2&&front<M.gear3)v=4;if(st.trans==='manual')st.gear=o.noGear?1:front>M.gear1+1&&front<M.gear2+8?2:g.dir<0?-1:1}
if(E.waiting)v=0;if(E.danger){const e=this.e.emg;if(!o.ignoreDanger){v=0;cmd.brake=6;st.signal='hazard';if(e.t>5.5){st.signal=o.keepHazard?'hazard':'off';v=e.t>6?3:0}}}else cmd.brake=2.5;
if(!E.danger&&!(o.keepHazard&&this.e.emg&&front<this.e.emgAt+20)){let s='off';if(front<M.startOff-.5&&this.leg===0&&front>0&&front<20)s='left';for(const q of L.steps[5].passes)if(q.turn!=='through'&&front>q.line-22&&front<q.out)s=q.turn;if(front>M.finIn)s='right';if(o.noSignal)s='off';if(o.keepSignal&&front<30)s='left';st.signal=s}
st.seatbelt=!o.noBelt;
if(g.stop||g.step||this.leg<L.ideal.length-1){if(g.stop)stopAt(left+.02);if(left<.06&&(!g.stop||Math.abs(st.speed)<.03)){if(g.stop){v=0;this.hold+=dt}if(!g.stop||this.hold>.9){this.hold=0;this.leg++;const n=L.ideal[this.leg];this.s=n.s0}}else if(g.stop&&left<.6&&left>.06&&!this.hold)v=Math.max(v,.1)}
cmd.v=v*g.dir;if(o.freeze?.(front,this.e.state)){cmd.v=0}}
}

// Compact-sedan vehicle dynamics. Pure logic (no DOM/three) – fixed 120 Hz substeps, interpolated output.
// Body frame: u = forward speed, v = speed to the RIGHT, r = yaw rate (+ = left). steer/δ + = right. pitch + = nose up, roll + = right side up.
export const SPEC={mass:1175,massRot:1.04,Iz:1750,length:4.3,width:1.7,height:1.48,wheelbase:2.55,track:1.48,axF:1.35,axR:1.20,cgZ:.23,a:1.12,b:1.43,h:.52,
 rw:.292,maxSteer:34.7*Math.PI/180,Ie:.16,gears:[0,3.55,1.96,1.30,.97,.78],rev:3.42,final:4.06,eff:.92,clutchMax:230,idle:780,stallRpm:430,redline:6300,
 cvtMax:13.3,cvtMin:2.35,convK:.0016,brakeMax:12500,handMax:4700,CdA:.62};
const H=1/120,g=9.81,RPM=60/(2*Math.PI),clamp=(x,a,b)=>x<a?a:x>b?b:x,sm=(a,b,x)=>{x=clamp((x-a)/(b-a),0,1);return x*x*(3-2*x)},mix=(a,b,t)=>a+(b-a)*t;
const TQ=[[0,0],[300,20],[600,70],[1000,96],[1500,112],[2000,122],[3000,134],[4200,140],[5000,136],[6000,125],[6500,104],[7500,0]];
export function torqueWOT(rpm){if(rpm<=0)return 0;for(let i=1;i<TQ.length;i++)if(rpm<TQ[i][0]){const a=TQ[i-1],b=TQ[i];return a[1]+(b[1]-a[1])*(rpm-a[0])/(b[0]-a[0])}return 0}
const fric=rpm=>rpm<=0?0:11+rpm*.0036;
// pedal 1 = pressed. Bite point starts at ~0.66, fully home at ~0.14
export const clutchCap=p=>{const e=clamp((.66-p)/.52,0,1);return SPEC.clutchMax*Math.pow(e,2.2)};
const MU={asphalt:.95,concrete:.95,sidewalk:.82,paint:.86,grass:.5,dirt:.6,water:.35,rail:.6},WETK={paint:.45,rail:.55,grass:.35,sidewalk:.35};
const KMASS={car:1300,taxi:1300,bus:11000,truck:7000,ambulance:2500,moto:190,bicycle:90,ped:70},KEV={car:'car',taxi:'car',bus:'bus',truck:'truck',ambulance:'car',moto:'moto',bicycle:'moto',ped:'ped'};
const SEL=['P','R','N','D'];

export class Vehicle{
constructor(ctx={}){this.ctx=ctx;const S=SPEC;
 this.state={x:0,y:0,z:0,yaw:0,pitch:0,roll:0,speed:0,kmh:0,ax:0,ay:0,steer:0,steerAngle:0,throttle:0,brake:0,clutch:0,trans:ctx.settings?.get?.('transmission')||'auto',selector:'P',gear:0,rpm:0,engineOn:false,stalled:false,
  handbrake:true,signal:'off',lowBeam:false,highBeam:false,wipers:0,horn:false,seatbelt:false,odometer:0,stoppedFor:0,hw:S.width/2,hl:S.length/2,wheelbase:S.wheelbase,
  wheels:[0,1,2,3].map(()=>({x:0,z:0,onGround:true,h:0,surface:'asphalt'})),
  // extras (not in ARCHITECTURE): 
  flash:false,cranking:false,wheelspin:0,abs:false,slip:0,yawRate:0,vLat:0,wheelRot:[0,0,0,0],surface:'asphalt',handbrakeLever:1};
 this.p={x:0,z:0,yaw:0};this.o={x:0,z:0,yaw:0,y:0,pitch:0,roll:0};this.b={y:0,vy:0,pitch:0,vp:0,roll:0,vr:0};
 this.u=0;this.v=0;this.r=0;this.we=0;this.acc=0;this.G=S.cvtMax;this.lock=0;this.idleI=14;this.crank=0;this.flare=0;this.aF=0;this.aR=0;this.axf=0;this.ayf=0;this.steer=0;this.hbk=1;this.Fyf=0;this.muF=.95;this.Nf=6000;
 this.shiftT=0;this.gearNext=0;this.lastReq=undefined;this.ground=false;this.wh=[0,1,2,3].map(()=>({h:0,climb:0,dir:0,step:0,len:.3}));this.kick=0;this.kickDecay=0;this.cool=new Map();this.time=0;this.sigArmed=false;this.hintT=-9;
 this._n={x:0,y:1,z:0};this._obb={x:0,z:0,yaw:0,hw:S.width/2,hl:S.length/2};this._q=[];this._c={nx:0,nz:0,depth:0,px:0,pz:0};this.ffb={align:0,damper:0,friction:0,vibration:0,vibrationHz:20,bump:0,spring:0};this.tick=0;this._a=[0,0,0,0,0,0,0,0]}
emit(t,d){this.ctx.bus?.emit(t,d)}
hint(text){if(this.time-this.hintT>1.2){this.hintT=this.time;this.emit('toast',{text,kind:'hint'})}}
spawn({x=0,z=0,yaw=0,running,cold}={}){const s=this.state;this.p.x=x;this.p.z=z;this.p.yaw=yaw;this.cgFromOrigin();this.u=this.v=this.r=0;this.acc=0;this.aF=this.aR=this.axf=this.ayf=0;this.kick=0;this.G=SPEC.cvtMax;this.lock=0;this.ground=false;this.shiftT=0;s.stoppedFor=0;
 const t=this.ctx.settings?.get?.('transmission');if(t)s.trans=t;s.signal='off';s.stalled=false;s.steer=this.steer=0;
 if(running){s.engineOn=true;s.seatbelt=true;this.we=SPEC.idle/RPM}else if(cold){s.engineOn=false;s.seatbelt=false;this.we=0}
 s.handbrake=true;this.hbk=1;s.selector='P';s.gear=0;this.gearNext=0;this.lastReq=undefined;this.readGround(0,true);Object.assign(this.o,{x,z,yaw,y:this.b.y,pitch:this.b.pitch,roll:this.b.roll});this.publish(1)}
cgFromOrigin(){this.cx=this.p.x-Math.sin(this.p.yaw)*SPEC.cgZ;this.cz=this.p.z-Math.cos(this.p.yaw)*SPEC.cgZ}
originFromCg(){this.p.x=this.cx+Math.sin(this.p.yaw)*SPEC.cgZ;this.p.z=this.cz+Math.cos(this.p.yaw)*SPEC.cgZ}
// ---------- controls ----------
startStop(){const s=this.state;if(s.engineOn){s.engineOn=false;this.emit('engine:stop',{});return}if(s.cranking)return;
 if(s.trans==='manual'){if(s.clutch<.6)return this.hint('Press the clutch fully to start the engine')}else{if(s.selector!=='P'&&s.selector!=='N')return this.hint('Shift to P or N to start the engine');if(s.brake<.12)return this.hint('Press the brake to start the engine')}
 s.cranking=true;s.stalled=false;this.crank=.65;this.emit('engine:crank',{})}
setTrans(t){const s=this.state;if(t===s.trans)return;s.trans=t;s.gear=0;this.gearNext=0;this.shiftT=0;s.selector=Math.abs(this.u)<.3?'P':'N';this.lastReq=undefined}
selector(d){const s=this.state;if(s.trans!=='auto')return;const i=clamp(SEL.indexOf(s.selector)+d,0,3);this.setSelector(SEL[i])}
setSelector(q){const s=this.state;if(q===s.selector||s.trans!=='auto')return false;if(s.selector==='P'&&s.brake<.12){this.hint('Press the brake to leave P');return false}
 if(q==='P'&&Math.abs(this.u)>.5||q==='R'&&this.u>1.4||q==='D'&&this.u<-1.4){this.hint('Stop the car before selecting '+q);this.emit('gear:grind',{});return false}s.selector=q;s.gear=q==='R'?-1:q==='D'?1:0;this.emit('gear:change',{gear:s.gear,selector:q});return true}
shift(d){const s=this.state;if(s.trans!=='manual')return;const t=clamp((this.shiftT>0?this.gearNext:s.gear)+d,-1,5);if(t===-1&&this.u>.8){this.emit('gear:grind',{});return}if(s.clutch>.55){this.engage(t);return}this.gearNext=t;this.shiftT=.45}
engage(t){const s=this.state;if(t===s.gear)return;s.gear=t;this.emit('gear:change',{gear:t})}
hpattern(q){const s=this.state;if(q===null||q===undefined)return;if(q>5)q=0;if(q===s.gear){this.lastReq=q;return}
 if(q===0){this.engage(0);this.lastReq=0;return}
 const k=this.k(q),match=Math.abs(this.we-k*this.u)<8;const bad=q===-1&&this.u>1||q>0&&this.u<-2;
 if(!bad&&(s.clutch>.55||(s.engineOn&&match&&Math.abs(this.u)>2)||(!s.engineOn&&Math.abs(this.u)<.1)))this.engage(q);else{if(s.gear!==0)this.engage(0);if(this.lastReq!==q){this.emit('gear:grind',{});this.hint(bad?'Stop before selecting reverse':'Press the clutch to change gear')}}this.lastReq=q}
toggle(what){const s=this.state;switch(what){case'signalLeft':s.signal=s.signal==='left'?'off':'left';this.sigArmed=false;break;case'signalRight':s.signal=s.signal==='right'?'off':'right';this.sigArmed=false;break;case'hazard':s.signal=s.signal==='hazard'?'off':'hazard';break;
 case'lights':s.lowBeam=!s.lowBeam;if(!s.lowBeam)s.highBeam=false;break;case'highBeam':s.highBeam=!s.highBeam;if(s.highBeam)s.lowBeam=true;break;case'wipers':s.wipers=(s.wipers+1)%3;break;case'handbrake':s.handbrake=!s.handbrake;break;case'seatbelt':s.seatbelt=!s.seatbelt;break}this.emit('control',{what})}
k(gear){return(gear<0?-SPEC.rev:SPEC.gears[gear]||0)*SPEC.final/SPEC.rw}
// ---------- main ----------
update(dt,inp){const s=this.state,x=inp||{};dt=Math.min(dt,.1);
 s.throttle=clamp(x.throttle||0,0,1);s.brake=clamp(x.brake||0,0,1);
 const dig=x.device&&x.device!=='g920',ct=clamp(x.clutch||0,0,1);s.clutch=dig?(ct>s.clutch?Math.min(ct,s.clutch+dt*7):Math.max(ct,s.clutch-dt*(s.clutch>.68?4:.55))):ct;
 this.steering(dt,clamp(x.steer||0,-1,1),x.device);
 if(s.trans==='manual'&&this.shiftT<=0)this.hpattern(x.gearReq);
 this.acc+=dt;let n=0;while(this.acc>=H-1e-9&&n<14){this.acc-=H;n++;const o=this.o,p=this.p,b=this.b;o.x=p.x;o.z=p.z;o.yaw=p.yaw;o.y=b.y;o.pitch=b.pitch;o.roll=b.roll;this.sub(H)}
 this.signalCancel();this.forces(dt);this.publish(clamp(this.acc/H,0,1))}
steering(dt,t,dev){const s=this.state,sp=Math.abs(this.u);
 if(dev==='keyboard'){const lim=clamp(5.2*SPEC.wheelbase/Math.max(sp*sp,.01)/SPEC.maxSteer,.035,1);const tgt=t*lim;let rate=t===0?(sp<.25?0:mix(.6,1.6,sm(.3,6,sp))):mix(1.05,.42,sm(4,16,sp));if(tgt*this.steer<0&&t!==0)rate*=2;this.steer+=clamp(tgt-this.steer,-rate*dt,rate*dt)}
 else if(dev==='gamepad'){const lim=clamp(6*SPEC.wheelbase/Math.max(sp*sp,.01)/SPEC.maxSteer,.05,1),tgt=Math.sign(t)*Math.pow(Math.abs(t),1.5)*lim;this.steer+=clamp(tgt-this.steer,-2.2*dt,2.2*dt)}
 else this.steer+=clamp(t-this.steer,-6*dt,6*dt);
 s.steer=this.steer;s.steerAngle=this.steer*SPEC.maxSteer}
signalCancel(){const s=this.state;if(s.signal!=='left'&&s.signal!=='right')return;const d=s.signal==='left'?-s.steer:s.steer;if(d>.16)this.sigArmed=true;else if(this.sigArmed&&d<.05){this.sigArmed=false;s.signal='off';this.emit('control',{what:'signalCancel'})}}
readGround(h,snap){const S=SPEC,p=this.p,W=this.ctx.world,sy=Math.sin(p.yaw),cy=Math.cos(p.yaw),ws=this.state.wheels;let climbF=0,ev=0;
 for(let i=0;i<4;i++){const lx=(i&1?1:-1)*S.track/2,lz=i<2?-S.axF:S.axR,wx=p.x+lx*cy+lz*sy,wz=p.z-lx*sy+lz*cy,w=this.wh[i],o=ws[i];o.x=wx;o.z=wz;const raw=W?.groundHeight?W.groundHeight(wx,wz)||0:0;
  if(this.tick%4===i%4||snap)o.surface=W?.surface?W.surface(wx,wz)||'asphalt':'asphalt';
  if(snap||!isFinite(raw)){w.h=isFinite(raw)?raw:0;w.climb=0;o.h=w.h;continue}
  const d=raw-w.h,dist=Math.abs(this.u)*h;
  if(d>.045){if(!w.climb){w.climb=1;w.step=d;w.len=Math.sqrt(2*S.rw*Math.min(d,.25));w.dir=Math.sign(this.u)||1;if(Math.abs(this.u)>.25)ev=Math.max(ev,d);this.u*=1-Math.min(.45,d/S.rw*.5)}
   const N=(i<2?this.Nf:S.mass*g-this.Nf)/2;climbF-=w.dir*N*Math.min(w.step/w.len,1.2);w.h=Math.min(raw,w.h+dist*w.step/w.len+.0002)}
  else if(d<-.045){if(!w.climb&&Math.abs(this.u)>.25&&d<-.07)ev=Math.max(ev,-d*.6);w.climb=w.climb||-1;w.h=Math.max(raw,w.h-Math.max(dist,1.6*h))}
  else{w.h=raw;w.climb=0}o.h=w.h}
 if(ev){const sp=Math.abs(this.u);this.kick=clamp(this.kick+(.25+sp*.12)*Math.min(ev/.15,1.3),0,1);this.kickSide=this.wh[0].climb?-1:this.wh[1].climb?1:0;this.b.vy+=Math.min(sp*.05,.35);if((this.cool.get('curb')||-9)<this.time-1){this.cool.set('curb',this.time);this.emit('collision',{with:'curb',speed:sp,x:p.x,z:p.z})}}
 return climbF}
sub(h){const S=SPEC,s=this.state,W=this.ctx.world,p=this.p;this.time+=h;this.tick++;
 // sequential shift with assisted clutch
 let clutch=s.clutch;if(this.shiftT>0){const q=this.shiftT;this.shiftT-=h;if(q>.3&&this.shiftT<=.3)this.engage(this.gearNext);clutch=Math.max(clutch,q>.3?1:mix(.2,.62,q/.3))}
 this.hbk+=clamp((s.handbrake?1:0)-this.hbk,-5*h,5*h);
 // ground
 const climbF=this.readGround(h,false),wet=clamp(this.ctx.env?.wetness||0,0,1);const ws=s.wheels;let mF=0,mR=0;for(let i=0;i<4;i++){const q=ws[i].surface,m=(MU[q]??.9)*(1-(WETK[q]??.3)*wet);if(i<2)mF+=m/2;else mR+=m/2}this.muF=mF;
 const sy=Math.sin(p.yaw),cy=Math.cos(p.yaw);let gf=0,gl=0;
 if(W?.groundNormal){const n=this._n;for(let i=0;i<2;i++){const lz=i?S.axR:-S.axF;const q=W.groundNormal(p.x+lz*sy,p.z+lz*cy,n)||n;const ny=q.y||1,wt=i?S.a/S.wheelbase:S.b/S.wheelbase;gf+=wt*g*ny*(-q.x*sy-q.z*cy);gl+=wt*g*ny*(q.x*cy-q.z*sy)}}
 const m=S.mass,W0=m*g,Nf=clamp(W0*S.b/S.wheelbase-m*this.axf*S.h/S.wheelbase,W0*.2,W0*.85),Nr=W0-Nf;this.Nf=Nf;const gripF=mF*Nf,gripR=mR*Nr*1.09;
 // resistances
 let u=this.u,au=Math.abs(u);const bp=Math.pow(s.brake,1.2)*S.brakeMax;let bF=bp*.66,bR=bp*.34+this.hbk*S.handMax;s.abs=false;if(bF>gripF*.97){bF=gripF*.97;s.abs=au>1.5&&s.brake>.2}const lockR=this.hbk>.6&&bR>gripR*.95;if(bR>gripR*.97)bR=gripR*(lockR?.8:.95);
 let Fres=bF+bR+W0*.0125*(1+1.6*s.steerAngle*s.steerAngle)*(s.surface==='grass'?4:1);const park=s.trans==='auto'&&s.selector==='P';if(park&&au<1)Fres+=40000;
 const kd=sm(2,5,au);const d=s.steerAngle,cd=Math.cos(d),sd=Math.sin(d);
 let Fext=m*gf+climbF-.6*S.CdA*u*au-kd*this.Fyf*sd+kd*-m*this.r*this.v;
 // engine
 const rpm=this.we*RPM;let Te;
 if(s.cranking){this.crank-=h;this.we+=(260/RPM*(1+.15*Math.sin(this.time*60))-this.we)*Math.min(1,h*14);if(this.crank<=0){s.cranking=false;s.engineOn=true;s.stalled=false;this.we=620/RPM;this.flare=.7;this.idleI=16;this.emit('engine:start',{})}}
 const th0=this.shiftT>.12?0:clamp((s.throttle-.02)/.98,0,1),thT=1-Math.pow(1-th0,mix(2.6,1.1,clamp(rpm/6000,0,1)));this.air=(this.air||0)+(thT-(this.air||0))*Math.min(1,h*(this.shiftT>0?30:9));const thr=this.air;
 if(s.engineOn){const it=(S.idle+(s.trans==='auto'&&(s.selector==='D'||s.selector==='R')?-20:0)+this.flare*500)/RPM,e=it-this.we;this.flare=Math.max(0,this.flare-h*.7);this.idleI=clamp(this.idleI+e*14*h,0,34);const fade=sm(300,520,rpm),ti=clamp(e*4+this.idleI,0,56)*(1-sm(0,.12,thr)*.75);
  Te=thr*torqueWOT(rpm)*(rpm>S.redline?0:1)-(1-thr*.9)*fric(rpm)+ti*fade}else Te=s.cranking?0:this.we>.5?-fric(rpm)-14:0;
 // driveline
 let k=0,cap=0,Ie=S.Ie;const eff=s.trans==='auto'?.84:S.eff;
 if(s.trans==='manual'){k=this.k(s.gear);cap=s.gear?clutchCap(clutch):0}
 else if(s.selector==='D'||s.selector==='R'){const fw=s.selector==='D';let G=S.cvtMax;
  if(fw){const tr=(1250+(s.brake>.1?200:0)+3700*Math.pow(thr,1.25))/RPM;const want=clamp(tr*S.rw/Math.max(u,.5),S.cvtMin,S.cvtMax);const lg=Math.log(want/this.G);this.G*=Math.exp(clamp(lg,-1.1*h,2.4*h));G=this.G}else G=S.cvtMax*.95;
  k=(fw?1:-1)*G/S.rw;const wt=k*u,we=Math.max(this.we,1);let tp,tt;const sr=wt/we;if(sr<=1){const q=Math.max(sr,-.5);tp=S.convK*we*we*(1-(q>0?q*q*q:0));tt=tp*Math.max(1,2-q/.85)}else{tp=-S.convK*wt*wt*(1-1/(sr*sr*sr))*.6;tt=tp}
  if(!s.engineOn){tp*=.2;tt*=.2}const lim=gripF*S.rw/(G*eff);tt=clamp(tt,-lim,lim);Te-=tp;Fext+=tt*k*eff;
  const on=s.engineOn&&fw&&u>4.2&&this.we>105,off=u<3.1||this.we<95;this.lock=off?Math.max(0,this.lock-h*6):on||this.lock>0?Math.min(1,this.lock+h*1.6):0;cap=this.lock*230}
 else{this.lock=0;this.G=S.cvtMax}
 s.wheelspin=0;if(k&&cap){const gc=Math.max(gripF-bF*.5,200)*.98/(Math.abs(k)*eff);if(cap>gc&&Math.abs(this.we-k*u)>6){cap=gc;s.wheelspin=s.engineOn?1:0}}
 // coupled solve (engine <-> car) with static friction
 let Tc=0,uN;const M=m*S.massRot,ke=k*eff/M,dir=au>1e-4?Math.sign(u):Math.sign(Fext+(k?cap*k*Math.sign(this.we-k*u):0));
 {const a0=(Fext-dir*Fres)/M;if(cap>0&&k){Tc=clamp((this.we+h*Te/Ie-k*(u+h*a0))/(h*(1/Ie+k*ke)),-cap,cap)}uN=u+h*(a0+Tc*ke);
  if(dir*uN<=0){const T0=cap>0&&k?clamp((this.we+h*Te/Ie)*Ie/h,-cap,cap):0;Tc=T0;const F=Fext+T0*k*eff;uN=Math.abs(F)<=Fres?0:au>1e-4?0:u+h*(F-Math.sign(F)*Fres)/M}}
 this.we=Math.max(0,this.we+h*(Te-Tc)/Ie);if(s.engineOn&&s.trans==='auto'&&this.we*RPM<S.stallRpm){this.we=S.stallRpm/RPM;this.lock=0} // a torque converter slips, it does not stall
 if(s.engineOn&&this.we*RPM<S.stallRpm-1e-6){s.engineOn=false;s.stalled=true;this.kick=Math.max(this.kick,.5);this.b.vp-=.12;this.shud=.6;this.emit('engine:stall',{gear:s.gear});this.hint(s.trans==='manual'?'Engine stalled — clutch down, then restart':'Engine stalled')}
 const Fdrv=Tc*k*eff,FxF=Fdrv-Math.sign(u)*(uN===0?0:bF),FxR=-Math.sign(u)*bR;
 // lateral
 const vF=this.v-S.a*this.r,vR=this.v+S.b*this.r,uf=u*cd+vF*sd,lf=-u*sd+vF*cd,rx=Math.min(1,Math.max(au,2)/.35*h);
 this.aF+=(Math.atan(lf/Math.max(Math.abs(uf),1.5))-this.aF)*rx;this.aR+=(Math.atan(vR/Math.max(au,1.5))-this.aR)*rx;
 const cF=Math.sqrt(Math.max(gripF*gripF-FxF*FxF,gripF*gripF*.06)),cR=Math.sqrt(Math.max(gripR*gripR-FxR*FxR,gripR*gripR*(lockR?.05:.1)));
 const Fyf=-cF*Math.sin(1.35*Math.atan(10*this.aF*gripF/cF)),Fyr=-cR*Math.sin(1.2*Math.atan(12.5*this.aR*gripR/cR));this.Fyf=Fyf;
 const Fl=FxF*sd+Fyf*cd;let v=this.v+h*((Fl+Fyr)/m+this.r*u+gl),r=this.r+h*(-S.a*Fl+S.b*Fyr)/S.Iz;
 const rk=-uN*Math.tan(d)/S.wheelbase,vk=-S.b*rk;const q=(1-kd)*Math.min(1,h*40);if(uN===0&&au<.02){v*=.6;r*=.6;if(Math.abs(v)+Math.abs(r)<1e-3)v=r=0}else{v+=(vk-v)*q;r+=(rk-r)*q;if(kd<=0){v=mix(v,vk,Math.min(1,h*60));r=mix(r,rk,Math.min(1,h*60))}}
 const ax=(uN-u)/h+0,ay=-uN*r;this.axf+=(clamp(ax,-14,14)-this.axf)*Math.min(1,h*14);this.ayf+=(clamp(ay,-14,14)-this.ayf)*Math.min(1,h*16);
 this.u=uN;this.v=v;this.r=r;s.slip=Math.max(Math.abs(this.aF),Math.abs(this.aR));
 // integrate
 const my=p.yaw+r*h*.5,sf=Math.sin(my),cf=Math.cos(my);this.cx+=(-sf*uN+cf*v)*h;this.cz+=(-cf*uN-sf*v)*h;p.yaw+=r*h;this.originFromCg();
 const dist=uN*h;s.odometer+=Math.abs(dist);s.stoppedFor=Math.abs(uN)<.05?s.stoppedFor+h:0;const wr=dist/S.rw;for(let i=0;i<4;i++)s.wheelRot[i]+=i<2?(s.wheelspin&&k?(this.we/k)*S.rw*h/S.rw:wr):(lockR&&Math.abs(uN)>.3?0:wr);
 if((this.tick&1)===0||au>12)this.collisions();
 // body springs
 const w=this.wh,hF=(w[0].h+w[1].h)/2,hR=(w[2].h+w[3].h)/2,b=this.b,ty=hR+(hF-hR)*S.axR/S.wheelbase,tp=Math.atan((hF-hR)/S.wheelbase)+this.axf*.0046,tr=Math.atan(((w[1].h+w[3].h)-(w[0].h+w[2].h))/2/S.track)+this.ayf*.0062;
 if(!this.ground){this.ground=true;b.y=ty;b.pitch=tp;b.roll=tr;b.vy=b.vp=b.vr=0;this.o.y=ty;this.o.pitch=tp;this.o.roll=tr}
 b.vy+=h*(110*(ty-b.y)-9.5*b.vy);b.y+=b.vy*h;b.vp+=h*(130*(tp-b.pitch)-9*b.vp);b.pitch+=b.vp*h;b.vr+=h*(130*(tr-b.roll)-9*b.vr);b.roll+=b.vr*h}
// ---------- collisions ----------
worldVel(px,pz,out){const y=this.p.yaw,sy=Math.sin(y),cy=Math.cos(y),rx=px-this.cx,rz=pz-this.cz;out.x=-sy*this.u+cy*this.v+this.r*rz;out.z=-cy*this.u-sy*this.v-this.r*rx;return out}
applyImpulse(jx,jz,px=this.cx,pz=this.cz){const y=this.p.yaw,sy=Math.sin(y),cy=Math.cos(y),m=SPEC.mass;this.u+=(-sy*jx-cy*jz)/m;this.v+=(cy*jx-sy*jz)/m;const rx=px-this.cx,rz=pz-this.cz;this.r+=clamp((rz*jx-rx*jz)/SPEC.Iz,-3,3)}
resolve(nx,nz,depth,px,pz,vox,voz,mo,kind,key){const p=this.p,m=SPEC.mass,share=mo?mo/(mo+m):1;const push=Math.min(depth,mo?.05:.5)*Math.max(share,.5);p.x+=nx*push;p.z+=nz*push;this.cgFromOrigin();
 const t=this._wv||(this._wv={x:0,z:0});this.worldVel(px,pz,t);const rvx=t.x-vox,rvz=t.z-voz,vn=rvx*nx+rvz*nz;if(vn<0){const rx=px-this.cx,rz=pz-this.cz,rn=rz*nx-rx*nz,inv=1/m+rn*rn/SPEC.Iz+(mo?1/mo:0),e=.12,j=-(1+e)*vn/inv;const tx=rvx-vn*nx,tz=rvz-vn*nz,tl=Math.hypot(tx,tz)||1,jt=Math.min(.3*j,tl/inv);this.applyImpulse(nx*j-tx/tl*jt,nz*j-tz/tl*jt,px,pz);
  this.kick=clamp(this.kick+Math.min(-vn*.18,.9),0,1);this.b.vp+=clamp(vn*.05,-.4,.4)*(nx*-Math.sin(p.yaw)+nz*-Math.cos(p.yaw)<0?1:-1);
  if(-vn>.12&&(this.cool.get(key)??-9)<this.time-1.2)this.emit('collision',{with:kind,speed:-vn,x:px,z:pz,id:key});if(-vn>.12)this.cool.set(key,this.time)}return vn}
collisions(){const W=this.ctx.world,T=this.ctx.traffic,p=this.p,o=this._obb;if(this.cool.size>40)this.cool.clear();
 if(W?.collide)for(let it=0;it<2;it++){o.x=p.x;o.z=p.z;o.yaw=p.yaw;const c=W.collide(o);if(!c||!(c.depth>0))break;const kind=c.kind||'building';if(kind==='curb'){if((this.cool.get('curb')||-9)<this.time-1){this.cool.set('curb',this.time);this.kick=clamp(this.kick+.3,0,1);this.emit('collision',{with:'curb',speed:Math.abs(this.u),x:p.x,z:p.z})}break}
  // contact = support point(s) of our box against the surface
  const sy=Math.sin(p.yaw),cy=Math.cos(p.yaw),df=-(-sy*c.nx-cy*c.nz),dr=-(cy*c.nx-sy*c.nz),lf=Math.abs(df)<.12?0:Math.sign(df)*o.hl,lr=Math.abs(dr)<.12?0:Math.sign(dr)*o.hw;this.resolve(c.nx,c.nz,c.depth+.002,p.x-sy*lf+cy*lr,p.z-cy*lf-sy*lr,0,0,0,kind,'w_'+kind)}
 if(T?.query){const q=this._q;q.length=0;const got=T.query(p.x,p.z,12,q)||q;for(let i=0;i<got.length;i++){const a=got[i];if(!a||a===this||a.isPlayer)continue;const c=this.sat(a);if(!c)continue;const av=a.speed||0,ax=-Math.sin(a.yaw)*av,az=-Math.cos(a.yaw)*av;const nx=c.nx,nz=c.nz,dp=c.depth,vn=this.resolve(nx,nz,dp,c.px,c.pz,ax,az,KMASS[a.kind]||1300,KEV[a.kind]||'car',a.id??i);T.onHit?.(a,-nx,-nz,-vn,dp)}}}
sat(a){const p=this.p,o=this._obb,c=this._c,dx=p.x-a.x,dz=p.z-a.z,ahw=a.hw||.9,ahl=a.hl||2;const R=Math.hypot(o.hw,o.hl)+Math.hypot(ahw,ahl);if(dx*dx+dz*dz>R*R)return null;
 const s1=Math.sin(p.yaw),c1=Math.cos(p.yaw),s2=Math.sin(a.yaw),c2=Math.cos(a.yaw),A=this._a;A[0]=-s1;A[1]=-c1;A[2]=c1;A[3]=-s1;A[4]=-s2;A[5]=-c2;A[6]=c2;A[7]=-s2;let best=1e9,bi=0,sg=1;
 for(let i=0;i<8;i+=2){const nx=A[i],nz=A[i+1],e1=o.hl*Math.abs(A[0]*nx+A[1]*nz)+o.hw*Math.abs(A[2]*nx+A[3]*nz),e2=ahl*Math.abs(A[4]*nx+A[5]*nz)+ahw*Math.abs(A[6]*nx+A[7]*nz),d=dx*nx+dz*nz,ov=e1+e2-Math.abs(d);if(ov<=0)return null;if(ov<best){best=ov;bi=i;sg=d<0?-1:1}}
 c.nx=A[bi]*sg;c.nz=A[bi+1]*sg;c.depth=best;let fx,fz;
 if(bi<4){const l=Math.sign(-(A[4]*-c.nx+A[5]*-c.nz))*-1,q=A[4]*c.nx+A[5]*c.nz,w=A[6]*c.nx+A[7]*c.nz;const lf=Math.abs(q)<.12?0:Math.sign(q)*ahl,lr=Math.abs(w)<.12?0:Math.sign(w)*ahw;fx=a.x+A[4]*lf+A[6]*lr;fz=a.z+A[5]*lf+A[7]*lr}
 else{const q=-(A[0]*c.nx+A[1]*c.nz),w=-(A[2]*c.nx+A[3]*c.nz);const lf=Math.abs(q)<.12?0:Math.sign(q)*o.hl,lr=Math.abs(w)<.12?0:Math.sign(w)*o.hw;fx=p.x+A[0]*lf+A[2]*lr;fz=p.z+A[1]*lf+A[3]*lr}
 c.px=fx;c.pz=fz;return c}
// ---------- force feedback ----------
forces(dt){const f=this.ffb,s=this.state,sp=Math.abs(this.u),mN=Math.max(this.muF*this.Nf,800);const al=Math.abs(this.aF),tp=.032*Math.max(0,1-al/.16),kd=sm(1.2,5,sp);
 const pneu=-this.Fyf*(tp+.016)/(mN*.034),caster=-s.steer*.42*sm(.15,3.5,sp)*(1-kd*.75);f.align=clamp(kd*pneu*mix(.65,1,sm(5,16,sp))+caster,-1,1)*(s.engineOn?1:1.0);
 const ps=s.engineOn?1:0;f.damper=clamp(mix(.42,.14,sm(0,8,sp))+(ps?0:.35),0,1);f.friction=clamp(mix(.38,.07,sm(0,2.5,sp))+(ps?0:.35),0,1);f.spring=0;
 let vib=0,hz=20;const sf=s.wheels[0].surface;const rough=sf==='sidewalk'?.5:sf==='grass'?.55:sf==='rail'?.7:sf==='concrete'?.12:.05;vib=rough*sm(.3,9,sp);hz=clamp(sp*(sf==='sidewalk'?4:2.2),8,60);
 this.shud=Math.max(0,(this.shud||0)-dt);const rpm=this.we*RPM;if(this.shud>0){vib=.75;hz=11}else if(s.cranking){vib=.3;hz=14}else if(s.engineOn&&rpm<640&&s.trans==='manual'&&s.clutch<.62){vib=Math.max(vib,.2+.5*(640-rpm)/210);hz=13}else if(s.engineOn&&sp<.5){vib=Math.max(vib,.03);hz=rpm/30}
 if(s.abs){vib=Math.max(vib,.35);hz=16}f.vibration=clamp(vib,0,1);f.vibrationHz=hz;f.bump=this.kick>.01?this.kick*(this.kickSide||((this.tick>>2)&1?1:-1)):0;this.kick*=Math.exp(-dt*9);if(this.kick<.01){this.kick=0;this.kickSide=0}s.shudder=this.shud>0?this.shud/.6:s.engineOn&&rpm<640&&s.clutch<.62&&s.trans==='manual'?clamp((640-rpm)/250,0,1)*.6:0;s.kick=this.kick}
publish(t){const s=this.state,p=this.p,o=this.o,b=this.b;s.x=mix(o.x,p.x,t);s.z=mix(o.z,p.z,t);let y=mix(o.yaw,p.yaw,t);if(p.yaw>Math.PI||p.yaw<-Math.PI){const k=Math.round(p.yaw/(2*Math.PI))*2*Math.PI;if(k){p.yaw-=k;o.yaw-=k;y-=k}}s.yaw=y;s.y=mix(o.y,b.y,t);s.pitch=mix(o.pitch,b.pitch,t);s.roll=mix(o.roll,b.roll,t);
 s.speed=this.u;s.kmh=Math.abs(this.u)*3.6;s.ax=this.axf;s.ay=this.ayf;s.rpm=this.we*RPM;s.yawRate=this.r;s.vLat=this.v;s.handbrakeLever=this.hbk;s.surface=s.wheels[0].surface;if(s.trans==='auto')s.gear=s.selector==='R'?-1:s.selector==='D'?1:0}
}

import {netFor} from './lanes.js';
import {Sim,K,KN,F,MAX} from './sim.js';
import {Script} from './script.js';
const SIG=['off','left','right','hazard'],TAU=Math.PI*2;
/** Traffic(ctx,map?) — agents[], query(x,z,r,out)->out, collide(obb), onHit(agent,nx,nz,speed), setDensity(0..1), script (see script.js)
 *  bus out: npcHorn {id,kind,x,z,why:'player|cut|jam|pass'}, npcSiren {id,on,agent}, npcHit {id,kind,speed,x,z}, script, railway */
export class Traffic{
constructor(ctx={},map=null,opt={}){this.ctx=ctx;this.map=map||ctx.world?.map||null;this.opt=opt;this.agents=[];this.acc=0;this.alpha=0;this.ready=false;this._objs=new Array(MAX).fill(null);this._q=new Int32Array(MAX);this._o={nx:0,nz:0,depth:0,agent:null};this._best={nx:0,nz:0,depth:0,agent:null};this._ids=new Map();this.sim=null;this.density=ctx.settings?.get?.('trafficDensity')??.6;this.dirty=true;this.off=[];this.paused=false;this.msSim=0;
 const g=ctx.world?.graph||ctx.graph;if(this.map?.lanes?.length||g?.lanes?.size){this.net=netFor(this.map,g);this.sim=new Sim(this.net,ctx.signals||null,{seed:opt.seed??20260101,chaos:opt.chaos??.35});this.sim.extHit=false}else{console.warn('traffic: no lanes, disabled');this.net=netFor({lanes:[]});this.sim=new Sim(this.net,null)}
 this.script=new Script(this)}
async init(){const S=this.ctx.settings;if(S?.onChange)this.off.push(S.onChange('trafficDensity',v=>this.setDensity(v)));
 if(this.ctx.scene&&typeof document!=='undefined'){try{const{TrafficRender}=await import('./render.js');this.render=new TrafficRender(this.ctx,this);await this.render.init()}catch(e){console.warn('traffic render',e)}}this.ready=true}
setDensity(d){this.density=Math.max(0,Math.min(1.2,d));this.dirty=true}
_view(){const c=this.ctx.camera,V=this.sim.view;if(c?.matrixWorld){const e=c.matrixWorld.elements;V.on=true;V.x=e[12];V.z=e[14];let x=-e[8],z=-e[10];const d=Math.hypot(x,z)||1;V.fx=x/d;V.fz=z/d;V.cos=.42}else{V.on=!!this.ctx.player;V.x=this.sim.x[0];V.z=this.sim.z[0];V.fx=this.sim.fx[0];V.fz=this.sim.fz[0]}}
_player(){const p=this.ctx.player?.state;const S=this.sim;if(!p){if(!S.alive[0]&&this.focus){S.x[0]=this.focus.x;S.z[0]=this.focus.z;return this.focus}return null}
 if(this._lx!=null&&Math.hypot(p.x-this._lx,p.z-this._lz)>70)this.dirty=true;this._lx=p.x;this._lz=p.z;S.setPlayer(p);return p}
update(dt){const S=this.sim;if(!S)return;if(S.sig!==this.ctx.signals&&this.ctx.signals)S.sig=this.ctx.signals;const p=this._player();if(!p)return;this._view();
 if(this.dirty){this.dirty=false;S.density=this.density;S.clear(1e9);S.sx=1e9;S._active();S._hash();if(this.density>0)S.prewarm();S._playerLane();S._hash()}
 if(!this.paused){this.acc+=Math.min(dt,.12);const t0=typeof performance!=='undefined'?performance.now():0;let n=0;while(this.acc>=S.dt&&n<4){S.step();if(this.script.ev.length)this.script.step(S.dt);this.acc-=S.dt;n++}if(n){this.msSim+=(((typeof performance!=='undefined'?performance.now():0)-t0)-this.msSim)*.05}if(this.acc>=S.dt)this.acc=0}
 this.alpha=this.acc/S.dt;this._sync();this._events();this.render?.update(dt)}
_bind(i){let a=this._objs[i];const S=this.sim;if(!a||a.id!==S.id[i]){if(a)this._ids.delete(a.id);a=this._objs[i]={id:S.id[i],kind:KN[S.kind[i]],slot:i,x:0,z:0,yaw:0,speed:0,hw:0,hl:0,lane:null,s:0,signal:'off',brake:false,siren:false,crashed:false,wrongWay:false,variant:S.kind[i]===7?'taxi':KN[S.kind[i]],vx:0,vz:0};this._ids.set(a.id,i);this._w(i,a,1)}return a}
slotOf(id){const i=this._ids.get(id);return i!=null&&this.sim.alive[i]&&this.sim.id[i]===id?i:-1}
get(id){const i=this.slotOf(id);return i<0?null:this._objs[i]}
_w(i,a,t){const S=this.sim;a.x=S.px[i]+(S.x[i]-S.px[i])*t;a.z=S.pz[i]+(S.z[i]-S.pz[i])*t;let d=S.yaw[i]-S.pyaw[i];d=d>Math.PI?d-TAU:d<-Math.PI?d+TAU:d;a.yaw=S.pyaw[i]+d*t;const bk=S.flags[i]&F.BACK?-1:1;a.speed=S.v[i]*bk;a.vx=S.fx[i]*S.v[i]*bk;a.vz=S.fz[i]*S.v[i]*bk;a.hw=S.hw[i];a.hl=S.hl[i];const l=S.lane[i]>=0?this.net.L[S.lane[i]]:null;a.lane=l&&!l.temp?l.id:null;a.s=l?.isRev?l.len-S.s[i]:S.s[i];a.wrongWay=!!l?.isRev;a.signal=SIG[S.sigl[i]];a.brake=!!S.brake[i];a.siren=(S.flags[i]&F.SIREN)!==0;a.crashed=S.crash[i]>0;a.crossing=S.kind[i]===4&&S.st[i]===1}
_sync(){const S=this.sim,A=this.agents,t=this.alpha;let n=0;for(let q=0;q<S.n;q++){const i=S.live[q];if(!S.alive[i])continue;let a=this._objs[i];if(!a||a.id!==S.id[i])a=this._bind(i);this._w(i,a,t);A[n++]=a}A.length=n}
_events(){const E=this.sim.events,b=this.ctx.bus;if(!E.length)return;for(const e of E){if(!b)break;if(e.type==='horn')b.emit('npcHorn',e);else if(e.type==='siren')b.emit('npcSiren',{id:e.id,on:e.on,agent:this.get(e.id)});else if(e.type==='hit')b.emit('npcHit',e)}E.length=0}
query(x,z,r,out=[]){const n=this.sim.query(x,z,r,this._q);let k=0;for(let q=0;q<n;q++){const i=this._q[q],a=this._objs[i];if(a&&a.id===this.sim.id[i])out[k++]=a}out.length=k;return out}
collide(obb){const S=this.sim,n=S.query(obb.x,obb.z,obb.hl+1,this._q),fx=-Math.sin(obb.yaw),fz=-Math.cos(obb.yaw);let best=null,bd=0;for(let q=0;q<n;q++){const i=this._q[q],a=this._objs[i];if(!a)continue;if(Sim.sat(obb.x,obb.z,fx,fz,obb.hw,obb.hl,a.x,a.z,-Math.sin(a.yaw),-Math.cos(a.yaw),a.hw,a.hl,this._o)&&this._o.depth>bd){bd=this._o.depth;best=this._best;best.nx=this._o.nx;best.nz=this._o.nz;best.depth=bd;best.agent=a}}return best}
/** player physics reports a contact; (nx,nz) points toward the agent */
onHit(a,nx,nz,speed,depth=0){const i=this.slotOf(a.id);if(i<0)return;this.sim.extHit=true;this.sim.knock(i,nx,nz,Math.max(0,speed),Math.min(depth,.3))}
dispose(){this.off.forEach(f=>f());this.render?.dispose?.();this.agents.length=0;this.sim?.clear(1e9,0,0,true)}
}

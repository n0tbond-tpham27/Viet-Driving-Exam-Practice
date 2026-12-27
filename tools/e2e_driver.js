// In-page half of tools/e2e.mjs: a mocked G920 (raw axes and buttons, first-touch zeros) plus drivers that only use that wheel.
(()=>{
const clamp=(v,a,b)=>v<a?a:v>b?b:v,wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const B={A:0,B:1,X:2,Y:3,up:4,down:5,menu:6,view:7,right:8,left:9,belt:10,R:11,g1:12,g2:13,g3:14,g4:15,g5:16};
const mk=()=>({id:'G920 Driving Force Racing Wheel for Xbox One (Vendor: 046d Product: c262)',index:0,mapping:'',connected:true,timestamp:0,axes:new Array(10).fill(0),buttons:Array.from({length:19},()=>({pressed:false,touched:false,value:0}))});
const E=window.E={B,pad:mk(),plugged:false,log:[],viol:[],hits:[],ends:[],presses:[],bot:null,t:0,frames:0,ms:0,max:0,track:null};
navigator.getGamepads=()=>[E.plugged?E.pad:null,null,null,null];
E.touch=()=>{const a=E.pad.axes;if(a[1]===0){a[0]=.003;a[1]=a[2]=a[5]=1;a[3]=a[4]=a[6]=a[7]=a[8]=0;a[9]=3.28571}}; // first HID report
E.plug=()=>{E.pad=mk();E.plugged=true};E.unplug=()=>{E.plugged=false};
const D={t:0,b:0,c:0,s:0};E.D=D;
E.axes=()=>{const a=E.pad.axes;E.touch();a[0]=clamp(D.s,-1,1)||.0001;a[1]=1-2*D.t;a[2]=1-2*D.b;a[5]=1-2*D.c};
E.down=i=>{E.touch();E.pad.buttons[i].pressed=true;E.pad.buttons[i].value=1};E.up=i=>{E.pad.buttons[i].pressed=false;E.pad.buttons[i].value=0};
const HAT={hup:-1,hright:-.42857,hdown:.14286,hleft:.71429};
E.press=(k,f=6)=>{E.presses.push({k,f,on:false})};                     // queued, used while driving
E.step=(n=1)=>{for(let i=0;i<n;i++){
 const q=E.presses[0];if(q){if(!q.on){q.on=true;E.set(q.k,true)}else if(--q.f===0)E.set(q.k,false);else if(q.f<-5)E.presses.shift()}
 if(E.bot)E.bot(1/60);E.axes();const t0=performance.now();LXstep(1);const d=performance.now()-t0;E.ms+=d;E.frames++;E.max=Math.max(E.max,d);if(E.times)E.times.push(d);E.t+=1/60;E.watch()}};
E.set=(k,on)=>{if(k in HAT){E.touch();E.pad.axes[9]=on?HAT[k]:3.28571}else on?E.down(B[k]??k):E.up(B[k]??k)};
E.tap=(k,f=6)=>{E.set(k,true);E.step(f);E.set(k,false);E.step(6)};       // blocking
E.until=(fn,secs=60)=>{const n=secs*60;for(let i=0;i<n;i++){if(fn())return true;E.step(1)}return !!fn()};
E.shift=g=>{for(const k of ['R','g1','g2','g3','g4','g5'])E.up(B[k]);if(g)E.down(B[g<0?'R':'g'+g])};
E.key=(code,key=code)=>{const o={code,key,bubbles:true,cancelable:true};const t=document.activeElement||document.body;t.dispatchEvent(new KeyboardEvent('keydown',o));E.step(3);t.dispatchEvent(new KeyboardEvent('keyup',o));E.step(3)};
E.hook=()=>{const b=LX.bus,L=t=>d=>E.log.push([+E.t.toFixed(1),t,d&&(d.text||d.title||d.code||d.with||d.id)||'']);
 b.on('violation',v=>{const p=LX.player.state;E.viol.push({t:+E.t.toFixed(1),code:v.code,detail:v.detail,x:+p.x.toFixed(1),z:+p.z.toFixed(1),kmh:Math.round(p.kmh)})});
 b.on('collision',d=>E.hits.push({t:+E.t.toFixed(1),with:d.with,speed:+(d.speed||0).toFixed(2)}));
 for(const t of ['mission:end','exam:end'])b.on(t,d=>E.ends.push({type:t,passed:d.passed,stars:d.stars,score:d.score,reason:d.reason,time:Math.round(d.time||0),pens:(d.penalties||[]).map(p=>p.code||p.id),viol:(d.violations||[]).map(v=>v.code),path:d.path?.length}));
 for(const t of ['toast','praise','say','quiz:show','quiz:result','nav:reroute','engine:start','engine:stall','exam:penalty','mission:objective','gear:grind','npcHorn','npcSiren','rail:crossing','railway','script'])b.on(t,L(t))};
// physics sanity, sampled every driven frame
E.san={nan:0,jump:0,yawJump:0,y0:1e9,y1:-1e9,jerk:0,vmax:0};let P=null;
E.watch=()=>{const p=LX.player?.state,S=E.san;if(!p||LX.mode!=='drive'){P=null;return}if(![p.x,p.y,p.z,p.yaw,p.speed,p.rpm,p.pitch,p.roll].every(Number.isFinite))S.nan++;
 if(P&&LX.world===P.w){const d=Math.hypot(p.x-P.x,p.z-P.z);if(d>Math.abs(p.speed)/60+.12&&d<8){S.jump=Math.max(S.jump,d-Math.abs(p.speed)/60)}const y=Math.abs(wrap(p.yaw-P.yaw));if(d<8)S.yawJump=Math.max(S.yawJump,y);if(d<8)S.jerk=Math.max(S.jerk,Math.abs(p.speed-P.v)*60)}
 S.y0=Math.min(S.y0,p.y);S.y1=Math.max(S.y1,p.y);S.vmax=Math.max(S.vmax,Math.abs(p.speed));P={x:p.x,z:p.z,yaw:p.yaw,v:p.speed,w:LX.world}};
E.focus=()=>LX.ui.focused?.textContent?.trim().slice(0,60)||null;
E.clear=()=>{E.viol.length=E.hits.length=E.log.length=E.ends.length=0;E.san={nan:0,jump:0,yawJump:0,y0:1e9,y1:-1e9,jerk:0,vmax:0}};
// ---- common speed control on the pedals (automatic or manual) ----
let I=0,lastV=null;
E.speed=(want,dt,stopHard)=>{const p=LX.player.state,rev=want<0||(want===0&&p.speed<-.05),v=rev?-p.speed:p.speed,w=Math.abs(want);
 let e=w-v;if(w<.02){D.t=0;D.b=clamp(D.b+dt*1.5,0,Math.abs(v)<.4?.42:clamp(.22+.05*v,.2,stopHard?1:.6));I=0;return}
 I=clamp(I+e*dt*.12,-.15,.35);const u=e*(w<1.5?.5:.16)+I+(w>2?.05+w*.008:0);
 if(u>=0){D.b=Math.max(0,D.b-dt*4);D.t=clamp(u,0,.75)}else{D.t=0;D.b=clamp(-u*(w<1.5?1.1:1.6),0,stopHard?1:.65)}};
// drive selector towards q with the paddles, brake held
E.select=q=>{const o=['P','R','N','D'];for(let i=0;i<8&&LX.player.state.selector!==q;i++)E.tap(o.indexOf(q)>o.indexOf(LX.player.state.selector)?'up':'down')};
E.go=(sel='D')=>{const p=LX.player.state;D.t=0;D.b=.6;E.step(10);if(!p.seatbelt)E.tap('belt');if(!p.engineOn){if(p.trans==='auto'&&!/[PN]/.test(p.selector))E.select('N');E.tap('X');E.until(()=>p.engineOn,3)}if(p.trans==='auto')E.select(sel);if(p.handbrake)E.tap('A');return{belt:p.seatbelt,engine:p.engineOn,sel:p.selector,hb:p.handbrake}};
E.sig=want=>{const p=LX.player.state,c=p.signal;if(E.presses.length||c===want)return;if(want==='left')E.press('left');else if(want==='right')E.press('right');else if(c==='left')E.press('left');else if(c==='right')E.press('right');else if(c==='hazard')E.presses.push({k:'left',f:6,on:false})};
// ---- city driver: follows missions.nav, obeys lights, yields, keeps distance ----
const at=(pl,s,o)=>{const C=pl.cum,P=pl.points;let a=0,b=C.length-1;s=clamp(s,0,C[b]);while(b-a>1){const m=(a+b)>>1;C[m]<=s?a=m:b=m}const L=C[b]-C[a]||1,t=(s-C[a])/L;o.x=P[a][0]+(P[b][0]-P[a][0])*t;o.z=P[a][1]+(P[b][1]-P[a][1])*t;o.yaw=Math.atan2(-(P[b][0]-P[a][0]),-(P[b][1]-P[a][1]));return o};
E.opt={};E.dbg={};
E.city=(o={})=>{E.opt=o;let s=null,pl=null,wait=0,q=[],tp={},tq={},lastPl=null;return dt=>{
 const p=LX.player.state,N=LX.missions.nav,R=LX.rules,G=LX.graph,T=LX.traffic;if(LX.ui.blocking||LX.missions.quiz)return;
 const rx=p.x+Math.sin(p.yaw)*1.2,rz=p.z+Math.cos(p.yaw)*1.2;
 if(N.plan&&N.plan!==pl){pl=N.plan;s=null}if(!pl){E.speed(0,dt);return}
 const C=pl.cum;{let bd=1e9,bs=0;const a=s==null?0:s-3,b=s==null?Math.min(60,pl.length):s+6;for(let u=Math.max(0,a);u<=b;u+=.5){at(pl,u,tp);const d=Math.hypot(tp.x-rx,tp.z-rz);if(d<bd){bd=d;bs=u}}s=bs;E.off=bd}
 const v=Math.abs(p.speed),front=s+1.2+p.hl;
 // steering: pure pursuit from the rear axle
 const Ld=clamp(2.6+v*.62,3,16);at(pl,s+Ld,tp);let tx=tp.x,tz=tp.z;if(o.offset){const d=o.offset(s);tx+=Math.cos(tp.yaw)*d;tz-=Math.sin(tp.yaw)*d}if(s+Ld>pl.length){const ex=s+Ld-pl.length;tx-=Math.sin(tp.yaw)*ex;tz-=Math.cos(tp.yaw)*ex}const dx=tx-rx,dz=tz-rz,lat=dx*Math.cos(p.yaw)-dz*Math.sin(p.yaw),st=Math.atan(2*2.55*lat/Math.max(1,dx*dx+dz*dz))/.6056;D.s+=clamp(st-D.s,-2.4*dt,2.4*dt);
 // speed plan
 let want=((R.limit||40)-3)/3.6;if(o.vmax)want=Math.min(want,o.vmax);let why='limit';const lim=(w,y)=>{if(w<want){want=w;why=y}};
 for(let d=0;d<4+v*3.2;d+=1.5){const y0=at(pl,s+d,tp).yaw,y1=at(pl,s+d+3,tq).yaw,k=Math.abs(wrap(y1-y0))/3;if(k>.01)lim(Math.sqrt(Math.min(1.9/k,200))+Math.sqrt(2*1.6*Math.max(0,d-2))*.6,'curve')}
 const stopAt=(d,y)=>lim(d<.25?0:Math.min(Math.sqrt(2*1.7*Math.max(0,d-.2)),d<3?.5+d*.5:99),y);
 // signal and priority ahead
 let L=R.lane,col=null;
 if(L&&L.junction==null){const len=G.lane(L.id).length;let sd=(L.stopS!=null?L.stopS:E.zebra(L)??len)-R.loc.s-p.hl;if(sd<70){let c=null,bd=1e9;for(const id of L.next||[]){const l=G.lane(id),m=l.pts[l.pts.length>>1],e=l.pts[l.pts.length-1];let d1=1e9,d2=1e9;for(let u=s;u<s+sd+l.length+14;u+=2){at(pl,u,tp);d1=Math.min(d1,Math.hypot(tp.x-m[0],tp.z-m[1]));d2=Math.min(d2,Math.hypot(tp.x-e[0],tp.z-e[1]))}if(d1+d2<bd){bd=d1+d2;c=l}}E.conn=c;
   const g=c?.group??L.group;const ss=g!=null?LX.signals.state(g):null;col=ss&&!ss.none?ss.color:null;
   if(col==='red'||(col==='yellow'&&sd>v*v/5.5)||(col==='green'&&ss.remaining<sd/Math.max(v,3)-1&&sd>v*v/4))if(!o.runRed&&sd>-1)stopAt(sd-.45,'light');
   if(c&&col==null&&c.yields?.length||c&&col==='green'&&c.turn==='left'&&c.yields?.length){if(sd<22&&sd>-1.2&&E.busy(c,wait)&&!o.noYield){stopAt(sd-.5,'yield');if(v<.5)wait+=dt}}
   // do not enter without room
   }}else if(L&&L.junction!=null){const c=L;if(c.yields?.length&&R.loc.s<c.cum[c.cum.length-1]*.45&&(c.turn==='left'||c.turn==='uturn')&&E.busy(c,wait)&&!o.noYield){stopAt(Math.max(0,Math.min(c.length*.3,7)-R.loc.s),'yieldIn');if(v<.5)wait+=dt}}
 if(v>3)wait=0;
 // things in the way
 q=T?.query(p.x,p.z,55,q)||[];for(const a of q){const df=(a.x-p.x)*-Math.sin(p.yaw)+(a.z-p.z)*-Math.cos(p.yaw);if(df<-3)continue;const ped=a.kind==='ped';let best=1e9,bs=0;const H=Math.min(48,8+v*3.4);for(let u=0;u<H;u+=1.2){at(pl,front+u,tp);let ax=a.x,az=a.z;const e=Math.hypot(tp.x-ax,tp.z-az);if(e<best){best=e;bs=u}}
  const rel=wrap(a.yaw-at(pl,front+bs,tq).yaw),hw=Math.abs(Math.cos(rel))*a.hw+Math.abs(Math.sin(rel))*a.hl,gap=bs-(Math.abs(Math.cos(rel))*a.hl+Math.abs(Math.sin(rel))*a.hw);
  let lat=best-p.hw-hw;if(ped){const vx=a.vx||0,vz=a.vz||0,t=bs/Math.max(v,2.5);for(const k of [.5,1])lat=Math.min(lat,Math.hypot(at(pl,front+bs,tq).x-a.x-vx*t*k,tq.z-a.z-vz*t*k)-p.hw-.35);if(lat<1.1&&!(gap<0&&best>p.hw+.8))stopAt(gap-2,'ped');continue}
  if(lat>.35)continue;const va=Math.max(0,a.speed*Math.cos(rel));if(Math.cos(rel)<-.4&&best>1.6)continue;const d=gap-1.8-va*.55-v*.35;lim(d<=0?Math.max(0,va*.7+d*.5):Math.sqrt(va*va+2*1.7*d),a.kind)}
 // destination
 if(o.end)o.end({s,pl,p,stopAt,front});
 // indicators
 let sg='off';const m=N.next;const Dn=m?m.a-N.s:1e9;if(m&&m.type==='rb'){const ex=m.b-N.s;if(Dn<=0&&ex<16)sg='right'}else if(m&&/left|right|uturn/.test(m.type)&&Dn<Math.max(38,v*5))sg=m.type==='right'?'right':'left';
 for(const c of pl.changes)if(c.b>N.s-.5&&c.a-N.s<v*4.2+4&&(!m||c.a<m.a)){sg=c.dir;break}
 if(o.start>0&&p.odometer!=null){o.start-=dt;sg='left'}if(!o.noSignal)E.sig(o.sig?.(sg)??sg);
 if(o.speed!=null)want=o.speed;E.dbg={want,why,col,s,wait};E.speed(want,dt,why==='ped')}};
/** would we get in the way of somebody with priority? Looks at time gaps to where the streams meet our path. */
E.busy=(c,waited)=>{const T=LX.traffic,p=LX.player.state,G=LX.graph,Y=new Set(c.yields),need=waited>25?1:waited>10?1.8:2.8;const fx=-Math.sin(p.yaw),fz=-Math.cos(p.yaw);
 for(const a of T.agents){if(a.kind==='ped'||a.lane==null||a.speed<.8)continue;const dx=a.x-p.x,dz=a.z-p.z,d=Math.hypot(dx,dz);if(d>50)continue;const l=G.lane(a.lane);if(!l)continue;let m=null,rest=0;if(Y.has(a.lane)){m=l;rest=-a.s}else if(l.junction==null){const n=l.next.find(n=>Y.has(n));if(n==null)continue;m=G.lane(n);const g=m.group??l.group;if(g!=null&&LX.signals.state(g)?.color==='red')continue;rest=l.length-a.s}else continue;
  const k=m.id+':'+c.id;let s=(E._m||(E._m=new Map())).get(k);if(s===undefined){s=1e9;let bd=2.2;for(let i=0;i<m.pts.length;i++)for(const q of c.pts){const e=Math.hypot(m.pts[i][0]-q[0],m.pts[i][1]-q[1]);if(e<bd){bd=e;s=Math.min(s,m.cum[i])}}E._m.set(k,s)}
  if(s>1e8)continue;const go=rest+s;if(go<-2)continue;if(go/Math.max(a.speed,1.5)<need)return true}return false};
E.stat=()=>{const p=LX.player.state;return{t:+E.t.toFixed(1),x:+p.x.toFixed(1),z:+p.z.toFixed(1),yaw:+p.yaw.toFixed(2),kmh:+p.kmh.toFixed(1),steer:+p.steer.toFixed(2),odo:Math.round(p.odometer),sel:p.selector,gear:p.gear,sig:p.signal,lane:LX.rules?.lane?.id,off:+(E.off||0).toFixed(2),mode:LX.mode,scr:LX.ui.screen,dbg:E.dbg}};
// ---- yard driver: the module's own autopilot decides, the wheel does the work ----
E.yard=async(over={})=>{const{Autopilot}=await import('/js/exam/autopilot.js');const real=LX.player.state,want={signal:'off',gear:1,seatbelt:true};
 const st=new Proxy(real,{get:(t,k)=>t[k],set:(t,k,v)=>{want[k]=v;return true}}),car={state:st,cmd:{steer:0,v:0,acc:2},maxSteer:.6056};const ap=new Autopilot(LX.world,LX.exam,car);Object.assign(ap.over,over);E.ap=ap;
 let hazT=0;return dt=>{const S=LX.exam?.state;if(!S?.running||LX.ui.blocking){D.t=0;D.b=.5;return}ap.update(dt);const c=car.cmd,p=real;D.s+=clamp(c.steer-D.s,-2.6*dt,2.6*dt);
  let v=c.v;
  if(want.signal==='hazard'){if(p.signal!=='hazard'&&(hazT-=dt)<=0&&!E.presses.length){hazT=.6;E.set('left',true);E.set('right',true);E.haz=8}}else if(!E.haz)E.sig(want.signal);
  if(E.haz&&--E.haz===0){E.set('left',false);E.set('right',false)}
  if(p.trans==='auto'){const need=v<-.01?'R':v>.01?'D':null;if(need&&p.selector!==need){v=0;if(Math.abs(p.speed)<.05&&!E.presses.length)E.press(need==='D'?'up':'down')}}
  else{E.manualYard(dt,v,want.gear);return}
  E.speed(v,dt,S.danger)}};
E.manualYard=(dt,v,g)=>E.manual(dt,v,v<0?-1:g);
// manual gearbox: clutch, H-shifter, throttle
let mg={g:null,ph:0,c:1};E.mg=mg;
E.manual=(dt,v,g)=>{const p=LX.player.state,sp=Math.abs(p.speed),w=Math.abs(v);if(mg.g!==g){mg.ph=1}
 if(mg.ph===1){D.t=0;mg.c=Math.min(1,mg.c+dt*6);if(mg.c>.95&&(g>0&&p.speed>-.1||g<0&&p.speed<.1||sp<.1)){E.shift(g);mg.g=g;mg.ph=2}else if(g*p.speed<-.05)D.b=.4;D.c=mg.c;return}
 if(w<.02){D.t=0;D.b=clamp(D.b+dt*1.5,0,.5);if(sp<2.2)mg.c=Math.min(1,mg.c+dt*6);D.c=mg.c;return}
 const vi={'-1':1.9,1:1.9,2:3.4,3:5,4:6.7,5:8}[g]||2;const e=w-sp;
 if(sp<vi*.85){const target=w<1.2?clamp(.5+(sp-w)*.5,.36,.62):clamp(.52-sp*.05,.3,.6);mg.c+=clamp(target-mg.c,-.5*dt,2*dt);D.t=clamp(.12+e*.1,0,.4);D.b=sp>w+.15?clamp((sp-w)*.5,0,.4):Math.max(0,D.b-dt*1.2);if(p.rpm<700)D.t+=.12}
 else{mg.c=Math.max(0,mg.c-dt*1.4);if(e>0){D.t=clamp(.08+e*.2,0,.6);D.b=0}else{D.t=0;D.b=clamp(-e*.25-.03,0,.6)}}D.c=mg.c};
E.leaks=()=>{let bus=0;for(const s of LX.bus.m.values())bus+=s.size;let inp=0;for(const s of LX.input._h.values())inp+=s.size;let set=0;for(const s of LX.settings.h.values())set+=s.size;let obj=0;LX.scene.traverse(()=>obj++);const m=LX.renderer.info;return{bus,inp,set,obj,top:LX.scene.children.length,geo:m.memory.geometries,tex:m.memory.textures,prog:m.programs?.length,dom:document.querySelectorAll('*').length,heap:performance.memory?Math.round(performance.memory.usedJSHeapSize/1e6):0}};
})();
// every focusable element on the open screen that the D-pad cannot reach from the first focus
E.reach=()=>{const u=LX.ui,first=u.focused,all=[...u.layer.querySelectorAll('[data-nav]')].filter(n=>!n.disabled&&n.offsetParent),seen=new Set([first]),q=[first];while(q.length){const n=q.shift();for(const d of ['up','down','left','right']){if((d==='left'||d==='right')&&n.lr)continue;u.focused=n;n.classList.add('f');u.move(n,d);const m=u.focused;m.classList.remove('f');if(!seen.has(m)){seen.add(m);q.push(m)}}}u.focused=null;u.focus(first);return{screen:u.screen,n:all.length,miss:all.filter(n=>!seen.has(n)).map(n=>n.textContent.trim().slice(0,40)),first:first?.textContent.trim().slice(0,30)}};
/** move the focus to the element whose text contains `txt` with D-pad presses only (BFS for the presses), then return true */
E.nav=txt=>{const u=LX.ui,s=u.focused;const ok=n=>n?.textContent.includes(txt);if(ok(s))return true;const seen=new Map([[s,[]]]),q=[s];let path=null;while(q.length&&!path){const n=q.shift();for(const d of ['up','down','left','right']){if((d==='left'||d==='right')&&n.lr)continue;u.focused=n;u.move(n,d);const m=u.focused;m.classList.remove('f');if(seen.has(m))continue;const w=[...seen.get(n),d];seen.set(m,w);if(ok(m)){path=w;break}q.push(m)}}u.focused=null;u.focus(s);if(!path)return false;for(const d of path)E.tap('h'+d);return ok(u.focused)};
E.menu=(...t)=>{for(const x of t){if(!E.nav(x))return'cannot reach "'+x+'" on '+LX.ui.screen;E.tap('A')}return LX.ui.screen};
// arc length just before a zebra at the end of a lane without a stop line
E.zebra=L=>{const c=E._z||(E._z=new Map());if(c.has(L.id))return c.get(L.id);let r=null;const len=L.length;for(const z of LX.world.map.crossings||[]){if(z.road!==L.road)continue;let x=0,y=0;for(const p of z.poly){x+=p[0]/z.poly.length;y+=p[1]/z.poly.length}const q=LX.graph.project(L,x,y);if(len-q.s<14&&q.dist<9)r=Math.max(2,q.s-2.6)}c.set(L.id,r);return r};

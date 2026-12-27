// node tools/test_yard.mjs — autopilot must score 100 on the whole course; scripted mistakes must cost exactly the official deductions.
import fs from 'fs';import {Bus} from '../js/core/bus.js';import {Yard} from '../js/exam/yard.js';import {YardExam} from '../js/exam/examiner.js';import {Autopilot,KinCar} from '../js/exam/autopilot.js';import {Vehicle,SPEC} from '../js/player/vehicle.js';
const data=JSON.parse(fs.readFileSync(new URL('../data/exam.json',import.meta.url)));const yard=new Yard({});const V=process.argv.includes('-v');
// the real vehicle physics behind the autopilot's {steer, v} command
class RealCar{constructor(ctx,trans){this.i={steer:0,throttle:0,brake:0,clutch:0,gearReq:null,device:'g920'};this.cmd={steer:0,v:0};this.maxSteer=SPEC.maxSteer;this.v=new Vehicle({...ctx,settings:{get:k=>k==='transmission'?trans:undefined}});this.state=this.v.state;this.I=0}
spawn(p){this.v.spawn({...p,running:true});this.i.brake=1}
update(dt){const c=this.cmd,s=this.state,i=this.i,V=this.v;i.steer+=Math.max(-.9*dt,Math.min(.9*dt,c.steer-i.steer));const want=c.v<-.01?'R':'D',sp=want==='R'?-s.speed:s.speed,e=Math.abs(c.v)-sp;
if(s.selector!==want){i.brake=1;i.throttle=0;if(Math.abs(s.speed)<.05&&s.brake>.5)V.setSelector(want)}else{if(s.handbrake)V.toggle('handbrake');if(Math.abs(c.v)<.05){i.throttle=0;i.brake=c.brake>4?1:.45;this.I=0}else{this.I=Math.max(-.3,Math.min(.5,this.I+e*dt*.35));const u=e*.35+this.I;i.throttle=Math.max(0,Math.min(.8,u));i.brake=Math.max(0,Math.min(.8,-u*.8))}}
V.update(dt,i)}}
function run(what,over={},opt={},hook){const bus=new Bus(),ctx={bus,world:yard},car=ctx.player=over.real?new RealCar(ctx,'auto'):new KinCar(over.trans||'auto');const ex=new YardExam(ctx,yard);ex.setData(data);let seed=over.seed||7;ex.rng=()=>(seed=(seed*16807)%2147483647)/2147483647;let end=null;const log=[],voice=new Set();bus.on('exam:end',r=>end=r);bus.on('say',s=>voice.add(s.id));bus.on('exam:step',e=>log.push((e.status==='enter'?'>':'<')+e.index));
ex.start(what,{emergency:false,...opt});const ap=new Autopilot(yard,ex,car);ap.over=over;const dt=1/60;let t=0;while(!end&&t<2400){yard.signals.update(dt);ap.update(dt);car.update(dt);const h=!over.real&&yard.collide({x:car.state.x,z:car.state.z,yaw:car.state.yaw,hw:.85,hl:2.15});if(h)bus.emit('collision',{with:h.kind,speed:Math.abs(car.state.speed)});hook?.(car.state,ex,t,ap);ex.update(dt);t+=dt}
return{end,log,car,ex,voice,t,codes:end?end.penalties.map(p=>p.code).join(','):'(never ended)'}}
let bad=0;const check=(name,r,want,score)=>{const ok=r.codes===want&&(score==null||r.end?.score===score);if(!ok)bad++;console.log(ok?'ok  ':'FAIL',name.padEnd(38),'score',r.end?.score,'t',r.end?.time.toFixed(0)+'s',ok?'':`got [${r.codes}] want [${want}] reason ${r.end?.reason} at front ${r.ex.front?.toFixed(1)} step ${r.ex.n} leg pos ${r.car.state.x.toFixed(1)},${r.car.state.z.toFixed(1)}`)};
let r=run('full');check('full auto',r,'',100);if(V)console.log(r.log.join(' '));if(r.log.join(' ')!=='>1 <1 >2 <2 >3 <3 >4 <4 >5 <5 >6 <6 >5 <5 >7 <7 >5 <5 >9 <9 >10 <10 >8 <8 >5 <5 >11 <11'){bad++;console.log('FAIL step order',r.log.join(' '))}
for(const seed of[3,11,29])check('full manual + emergency seed '+seed,run('full',{trans:'manual',seed},{emergency:true}),'',100);
for(let n=1;n<=11;n++)check('practice bài '+n,run(n),'',100);for(const p of[1,3,4])check('practice bài 5 pass '+p,run(5,{},{pass:p}),'',100);
check('REAL physics, full auto',run('full',{real:true}),'',100);for(const n of[3,4,6,7,8])check('REAL physics, bài '+n,run(n,{real:true}),'',100);
check('start({step:6}) object form',run({mode:'practice',step:6}),'',100);check('start({mode:exam,step:full})',run({mode:'exam',step:'full'}),'',100);
check('no belt',run('full',{noBelt:true}),'belt',95);
check('no signals at all',run('full',{noSignal:true}),'sig_on,sig_turn,sig_turn,sig_fin',80);
check('left signal never cancelled',run(1,{keepSignal:true}),'sig_off',95);
check('no stop for pedestrians',run(2,{skip:new Set(['pedLine'])}),'nostop',95);
check('stops 1.2 m short (ped)',run(2,{short:1}),'short',95);
check('stops past the ped line',run(2,{short:-.7}),'over',95);
check('no stop on hill',run(3,{skip:new Set(['hillLine'])}),'hill_over');
check('no stop at railway',run(9,{skip:new Set(['railLine'])}),'nostop',95);
check('no gear change (manual)',run(10,{trans:'manual',noGear:true}),'gear,gspeed'.split(',')[0],95);
check('too slow in gear zone (auto)',run(10,{noGear:true,vmax:4}),'gspeed',95);
check('red light',run(5,{red:true},{pass:1},()=>yard.signals.set('EW','red',20)),'red',90);
const M=yard.layout.M;
{const nearest=(x,z)=>{let b=1e9,o=null;for(const l of yard.layout.lines[6])for(const q of l){const d=Math.hypot(q[0]-x,q[1]-z);if(d<b){b=d;o=q}}return o};const onLine=(a,b)=>(c,e)=>{if(e.front>a&&e.front<b){const q=nearest(c.wheels[0].x,c.wheels[0].z);c.wheels[0].x=q[0];c.wheels[0].z=q[1]}};
check('S-bend: wheel on line once',run(6,{},{},onLine(230,231)),'line',95);check('S-bend: twice',run(6,{},{},(c,e)=>{onLine(230,231)(c,e);onLine(240,241)(c,e)}),'line,line',90);check('S-bend: stays on line > 5 s',run(6,{},{},onLine(230,235)),'line,line',90)}
check('misses the wheel track',run(4,{offset:f=>f<145?-.45:0}),'track');
check('frozen at start 23 s',run(1,{freeze:(f,s)=>f<9&&s.time<23}),'start20',95);
check('frozen at start 40 s',run(1,{freeze:(f,s)=>f<9&&s.time<40}),'start20,start30');
check('hill: 35 s wait',run(3,{freeze:(f,s)=>f>71.6&&s.time<60}),'hill_late');
check('hill: rolls back 0.7 m',run(3,{},{},(c,e)=>{if(e.f?.stopOK&&!e._rb&&e.f.hillT>.5){c.z-=.02;if(e.f.hillT>1.2)e._rb=1}}),'rollback');
check('stall',run(2,{},{},(c,e,t)=>{c.stalled=t>3&&t<4}),'stall',95);
check('rpm over 4000 twice',run(2,{},{},(c,e,t)=>{if((t>2&&t<2.5)||(t>3&&t<3.5))c.rpm=4300}),'rpm,rpm',90);
check('emergency ignored',run('full',{ignoreDanger:true},{emergency:true,emergencyAt:310,strict:false}),'emg_brake,emg_hazard',80);
check('emergency hazards left on',run('full',{keepHazard:true},{emergency:true,emergencyAt:310}),'emg_off',90);
check('collision',run(2,{},{},(c,e,t)=>{if(t>1)e.ctx.bus.emit('collision',{with:'prop',speed:1})}),'accident');
{let s=yard.layout.bay;const q=run(7,{},{},(c,e)=>{if(e.f)e.f.inT=0});check('leaves bay without end signal',q,'nosignal',95)}
check('speeding 7.5 s',run('full',{},{},(c,e,t,ap)=>{const on=e.front>300&&(e._t??=0)<7.6;if(on)e._t+=1/60;c.speed=on?Math.min(c.speed,5):c.speed;e._o=on;if(on&&!e._p){e._p=e.L.course.near;}Object.defineProperty(e,'maxKmh',{value:on?1:24,writable:true,configurable:true})}),'speed,speed',98);
// ---- official numbering: our titles, voice texts and events must agree with data/exam.json
{const key=[,/xuất phát/i,/người đi bộ/i,/ngang dốc/i,/vệt bánh xe/i,/ngã tư/i,/quanh co/i,/ghép xe dọc/i,/ghép xe ngang/i,/đường sắt/i,/thay đổi số/i,/kết thúc/i];const ids=[,'start','ped','hill','track','junction','s','bay','parallel','rail','gear','finish'];const man=JSON.parse(fs.readFileSync(new URL('../assets/audio/voice/manifest.json',import.meta.url)));const ex=new YardExam({},yard);let ok=true;
for(let n=1;n<=11;n++){const j=data.yard.steps.find(s=>s.id===n),v=man['yard.b'+String(n).padStart(2,'0')].text;if(!key[n].test(j.nameVi)||!key[n].test(ex.title(n)[1])||!key[n].test(v)||!v.includes('số '+n+':')||yard.layout.steps[n].id!==ids[n]){ok=false;console.log('  mismatch',n,j.nameVi,'|',ex.title(n)[1],'|',v,'|',yard.layout.steps[n].id)}}
if(!ok)bad++;console.log(ok?'ok  ':'FAIL','numbers match exam.json + voice clips');const q=run('full',{skip:new Set(['railLine']),noSignal:true},{strict:false}).end;const good=q.steps.map(s=>s.n).join()==='1,2,3,4,5,6,7,8,9,10,11'&&q.steps[8].penalties[0]?.code==='nostop'&&q.steps.reduce((a,s)=>a+s.points,0)===100-q.score&&q.path[0].length===2;if(!good)bad++;console.log(good?'ok  ':'FAIL','result sheet sorted by official number, sums to the score')}
// ---- theory
{const {Theory}=await import('../js/exam/theory.js');const qs=JSON.parse(fs.readFileSync(new URL('../data/questions.json',import.meta.url)));let now=1e12;const mem={};const mk=()=>new Theory({questions:qs,exam:data,save:{get:k=>mem[k],set:(k,v)=>mem[k]=JSON.parse(JSON.stringify(v))},now:()=>now});let T=mk();const t=(n,c)=>{if(!c)bad++;console.log(c?'ok  ':'FAIL','theory: '+n)};
for(let i=0;i<200;i++){const e=T.createExam('current'),c=k=>e.questions.filter(q=>k==='critical'?q.critical:!q.critical&&k.includes(q.topic)).length;if(e.total!==30||new Set(e.questions.map(q=>q.id)).size!==30||c('critical')!==1||c(['rules'])!==8||c(['culture'])!==1||c(['technique','repair'])!==2||c(['signs'])!==9||c(['situations'])!==9){t('composition',false);break}if(i===199)t('composition 8/1/1/2/9/9 x200',true)}
const e=T.createExam('current'),good=e.questions.map(q=>q.correct),bads=k=>{const a=good.slice();e.questions.map((q,i)=>[q,i]).filter(([q])=>k==='c'?q.critical:!q.critical).slice(0,k==='c'?1:k).forEach(([q,i])=>a[i]=(q.correct+1)%q.a.length);return a};
t('27/30 passes',T.grade(e,bads(3)).passed);t('26/30 fails',!T.grade(e,bads(4)).passed);const r=T.grade(e,bads('c'));t('29/30 with critical wrong fails',!r.passed&&r.criticalFailed&&r.correct===29);t('blank paper',T.grade(e,[]).unanswered===30);
const f=T.createExam('2027');t('2027 = 50 q / 33 min / 45, no critical rule',f.questions.length===50&&f.minutes===33&&f.pass===45&&f.critical===0);
T.reset();T=mk();const p=T.startPractice({topic:'signs'}),q=p.next();const w=p.answer(q,(q.correct+1)%q.a.length);let again=0;for(let i=1;i<=8;i++){const n=p.next();if(n.id===q.id){again=i;p.answer(n,n.correct);break}p.answer(n,n.correct)}t('wrong question returns after 4-6 others ('+again+')',w.box===1&&again>=5&&again<=7);const s0=T.stats();now+=4*864e5;T=mk();t('persisted, due again later',s0.due===0&&T.stats().due>0&&T.stats().seen===s0.seen);t('readiness in 0..1 '+T.readiness().toFixed(4),T.readiness()>=0&&T.readiness()<=1)}
console.log(bad?bad+' FAILED':'all good');process.exit(bad?1:0);

// examiner.js — automatic scoring of the Class B yard test (11 bài). Owner: yard. Pure logic, runs in node.
// API  new YardExam(ctx, yard) ; await init() loads data/exam.json ; start('full'|1..11 or {step}, {strict=true, hints, guide, pass:1..4 (bài 5), emergency=true}) ; retry() ; stop() ; update(dt)
//      state {running,mode,step,score,time,timeLeft,stepTimeLeft|null,hint:{en,vi}|null,danger,waiting} · penalties[] · replay {path:[[t,x,z,yaw,kmh]..],penalties}
//      nav {next step/stop line, dist, turn} · topCamera(orthoCam) poses the overhead inset ("when to show": state.inset) · setGuide(bool)
// EVENTS exam:start {kind:'yard',mode,step,score,timeLimit,title} · exam:step {index,id,title,titleVi,status:'enter'|'done',score,time,hint}
//        exam:penalty {code,points (0 when disqualified),disqualified,title,titleVi,step,score,x,z,t} · exam:end {passed,score,time,disqualified,reason (text),reasonCode,steps:[{n,title,titleVi,penalties,points,done}] sorted 1..11,path:[[x,z]..],penalties (in time order),replay}
// voice: bus 'say' {id:'yard.*',text,lang:'vi',priority}
// bài numbers are the official ones: 1 start,2 ped,3 hill,4 track+right angle,5 junction ×4,6 S,7 ghép dọc,8 ghép ngang,9 rail,10 gear,11 finish.
// On this ground 2-10 are driven 2 3 4 5 6 5 7 5 9 10 8 5 (allowed: a centre may choose the order). exam:end.steps is sorted by official number.
import {FRONT,REAR} from './layout.js';
const NAMES=[null,['Start','Xuất phát'],['Stop for pedestrians','Dừng xe nhường đường cho người đi bộ'],['Hill stop and start','Dừng và khởi hành xe ngang dốc'],['Wheel track and right-angle bends','Qua vệt bánh xe và đường vòng vuông góc'],['Signalled intersection','Qua ngã tư có đèn tín hiệu giao thông'],['S-bend','Qua đường vòng quanh co'],['Reverse bay parking','Ghép xe dọc vào nơi đỗ'],['Parallel parking','Ghép xe ngang vào nơi đỗ'],['Stop at the railway crossing','Tạm dừng ở chỗ có đường sắt chạy qua'],['Gear change on the flat','Thay đổi số trên đường bằng'],['Finish','Kết thúc']];
// code: [voice suffix, default points ('fail' = disqualified), en, vi, id in exam.json step.penalties | common]
const PEN={belt:['seatbelt',5,'Seat belt not fastened','Không thắt dây an toàn','belt'],sig_on:['signal_on',5,'Left signal not on when moving off','Không bật xi nhan trái khi xuất phát','sig_on'],sig_off:['signal_off',5,'Signal not cancelled 5 m after the line','Không tắt xi nhan trái','sig_off'],start20:['overtime',5,'Over 20 s to cross the start line','Quá 20 giây chưa qua vạch xuất phát','late20'],start30:['overtime','fail','Over 30 s to cross the start line','Quá 30 giây chưa qua vạch xuất phát','late30'],
short:['stop_pos',5,'Stopped more than 0.5 m before the line','Dừng xe chưa đến vạch dừng','short'],over:['stop_pos',5,'Stopped past the line','Dừng xe quá vạch dừng','over'],nostop:['no_stop',5,'Did not stop','Không dừng xe ở vạch dừng','nostop'],
hill_over:['stop_pos','fail','Did not stop at the hill line / passed it','Không dừng hoặc dừng quá vạch trên dốc','over'],rollback:['rollback','fail','Rolled back more than 0.5 m','Xe tụt dốc quá 50 cm','rollback'],hill_late:['hill_late','fail','Over 30 s to move off on the hill','Quá 30 giây không khởi hành được xe trên dốc','late'],
track:['off_course','fail','Right wheels missed the wheel-track strip','Bánh xe bên phụ không qua vệt bánh xe','miss'],shape:['off_course','fail','Left the course','Đi không đúng hình của bài sát hạch','outline'],line:['line',5,'Wheel on the boundary line','Bánh xe đè vạch','line'],time2:['overtime',5,'Over 2 minutes for this exercise','Quá thời gian 2 phút','time'],
red:['red',10,'Crossed the line on red','Vi phạm tín hiệu đèn đỏ','red'],sig_turn:['signal_on',5,'No signal when turning','Không bật xi nhan khi rẽ','sig'],j20:['overtime',5,'Over 20 s to clear the junction','Quá 20 giây chưa qua ngã tư','late20'],j30:['overtime','fail','Over 30 s to clear the junction','Quá 30 giây chưa qua ngã tư','late30'],
nosignal:['stop_pos',5,'Left the bay without the end signal','Đỗ xe không đúng vị trí, chưa có tín hiệu kết thúc','endsignal'],outside:['off_course','fail','Never parked inside the bay','Không ghép được xe vào nơi đỗ','outside'],
gear:['gear',5,'Gear not changed in the zone','Không thay đổi số theo quy định','gear'],gspeed:['gear',5,'Speed not reached / not reduced in the zone','Không đạt tốc độ theo quy định','speed'],
sig_fin:['signal_on',5,'No right signal at the finish line','Không bật xi nhan phải khi qua vạch kết thúc','sig'],
stall:['stall',5,'Engine stalled','Xe bị chết máy','stall'],rpm:['rpm',5,'Engine over 4000 rpm','Số vòng quay động cơ quá 4000 vòng/phút','rpm4000'],speed:['speed',1,'Over 24 km/h (each 3 s)','Quá tốc độ quy định (mỗi 3 giây)','overspeed'],total:['total_time',1,'Over 18 minutes (each 3 s)','Quá tổng thời gian (mỗi 3 giây)','totaltime'],
emg_brake:['danger',10,'Emergency: not stopped within 3 s','Tình huống khẩn cấp: không phanh dừng trong 3 giây','emg_brake'],emg_hazard:['danger',10,'Emergency: hazard lights not on within 5 s','Tình huống khẩn cấp: không bật đèn khẩn cấp trong 5 giây','emg_hazard'],emg_off:['danger',10,'Emergency: moved off with hazard lights still on','Không tắt đèn khẩn cấp trước khi đi tiếp','emg_off'],
curb:['curb','fail','Wheel climbed the kerb','Lái xe lên vỉa hè','curb'],accident:['accident','fail','Collision','Gây tai nạn','crash'],below80:[null,'fail','Score below 80','Điểm dưới 80','below80']};
const EMG=[[46,55],[205,214],[300,322],[402,430],[742,830]]; // straight stretches (front-bumper s) where the hazard alarm may fire
export class YardExam{
constructor(ctx,yard){this.ctx=ctx;this.yard=yard;this.L=yard.layout;this.data=null;this.rng=Math.random;this.penalties=[];this.replay=null;this.guideOn=true;this._subs=[];this.nav={index:0,dist:0,turn:null,title:''};this._sp={};this._c={x:0,z:0};
this.state={running:false,mode:null,step:null,score:100,time:0,timeLeft:1080,stepTimeLeft:null,hint:null,danger:false,waiting:false,inset:false};
const b=ctx.bus;if(b){this._subs.push(b.on('engine:stall',()=>{if(this.state.running)this._stallEv=true}),b.on('collision',d=>{if(this.state.running&&d&&d.with!=='curb'&&!((d.speed??1)<.15))this._crash=d})) }}
async init(){if(!this.data&&this.ctx.assets)try{this.setData(await this.ctx.assets.json('data/exam.json'))}catch(e){console.warn('exam.json',e.message||e)}}
setData(d){this.data=d;const y=d?.yard||{};this.maxKmh=y.maxKmh??24;this.maxRpm=y.maxRpm??4000;this.pass=y.passMark??80;this.limit=(y.minutes??18)*60}
_def(code,step){const p=PEN[code],y=this.data?.yard;let q=null;if(y){const js=y.steps?.find(s=>s.id===step);q=js?.penalties?.find(e=>e.id===p[4])||y.commonPenalties?.find(e=>e.id===p[4]);if(q&&code!=='below80'&&(q.points==='fail')!==(p[1]==='fail'))q=null}return{points:q?.points??p[1],title:p[2],titleVi:p[3],voice:p[0]}}
title(n){return NAMES[n]}
_say(id,text,priority=1){this.ctx.bus?.emit('say',{id,text,lang:'vi',priority})}
// ------------------------------------------------------------------ control
start(what='full',o={}){if(what&&typeof what==='object'){o={...what,...o};what=what.step&&what.step!=='full'?what.step:'full'} // also start({mode,step,...opts})
if(!this.limit)this.setData(this.data);const n=what==='full'?null:Math.max(1,Math.min(11,+what||1)),L=this.L,S=this.state;this.args=[what,o];this.opt={strict:o.strict??!n,hints:o.hints??!!n,emergency:o.emergency??!n,pass:o.pass||2};
Object.assign(S,{running:true,mode:n?'practice':'full',step:n||1,score:100,time:0,timeLeft:this.limit,stepTimeLeft:null,hint:null,danger:false,waiting:false,inset:false});
this.penalties=[];this.seen=new Set();this.replay={path:[],penalties:this.penalties};this._rt=0;this.n=n||1;this.sig=this.yard.signals;this.t0=false;this.rpmHi=false;this.spT=0;this.ttT=0;this._stallEv=false;this._crash=null;this.wasStalled=false;this.jn=n===5?this.opt.pass:1;this.emg=null;this.emgAt=null;this.hintI=0;this.inStep=false;this.ended=false;
const st=L.steps[this.n];let front;if(n===5)front=st.passes[this.jn-1].in-6;else if(n===6)front=st.in-7;else front=this.n===1?L.M.startLine-1.2:st.in-4;
const sp=this.yard.spawnAt(front);this.s=front-FRONT;this.ctx.player?.spawn?.(this.n===1?{...sp,cold:true}:{...sp,running:true}); // same car every attempt: cold for the start test, ready to go for the others
if(n===5){const p=st.passes[this.jn-1];this.sig.set(p.group,'red',11)}else if(!n)this.sig.set('EW','red',1+this.rng()*28);
if(this.opt.emergency){const z=EMG[Math.floor(this.rng()*EMG.length)];this.emgAt=o.emergencyAt??z[0]+this.rng()*(z[1]-z[0])}
this.yard.guide?.clear();this._guide();
this.ctx.bus?.emit('exam:start',{kind:'yard',mode:S.mode,step:n,score:100,timeLimit:this.limit,title:n?`Bài ${n}: ${NAMES[n][0]}`:'Yard exam'});
this._resetStep();if(this.n===1){S.waiting=true;this.wait=0;this._enter()}else this.t0=true;return this}
retry(){if(this.args)return this.start(...this.args)}
stop(){if(this.state.running)this._end(false,'stopped')}
setGuide(v){this.guideOn=v;this._guide()}
_guide(){const g=this.yard.guide;if(!g)return;g.show(this.guideOn&&this.state.mode==='practice'&&this.state.running?this.n:null)}
_resetStep(){this.f={t:0,line:0,lineClear:9,lineT:0,over:0,stopOK:false,stopShort:false,stopAt:null,hillT:0,crossed:false,judged:false,twF:0,twR:0,moved:false,sigOK:false,late:0,jT:0,red:false,parked:false,inT:0,allIn:false,upG:false,upS:false,dnG:false,dnS:false,upJ:false,dnJ:false,offJ:false}}
_enter(){this.inStep=true;const n=this.n,S=this.state;this.seen.add(n);S.step=n;const js=this.data?.yard?.steps?.find(s=>s.id===n);S.hint=this.opt.hints?{en:js?.instructions||NAMES[n][0],vi:js?.instructionsVi||NAMES[n][1]}:null;this.hintI=0;
this.ctx.bus?.emit('exam:step',{kind:'yard',index:n,id:this.L.steps[n].id,title:NAMES[n][0],titleVi:NAMES[n][1],status:'enter',score:S.score,time:S.time,hint:S.hint});
if(n===1)this._say('yard.ready','Thí sinh chuẩn bị. Thắt dây an toàn và chờ hiệu lệnh xuất phát.',2);else this._say('yard.b'+String(n).padStart(2,'0'),`Bài thi số ${n}: ${NAMES[n][1]}.`,2)}
_done(){const n=this.n,S=this.state;this.ctx.bus?.emit('exam:step',{kind:'yard',index:n,id:this.L.steps[n].id,title:NAMES[n][0],titleVi:NAMES[n][1],status:'done',score:S.score,time:S.time,hint:null});this.inStep=false;S.stepTimeLeft=null;S.hint=null;S.inset=false;
if(S.mode==='practice'||n===11){this._end(true);return}
if(n===5){this.jn++}// the junction is crossed again later; steps continue in ground order
this._resetStep()}
penalty(code){const S=this.state;if(!S.running)return;const d=this._def(code,this.n),dq=d.points==='fail',st=this.ctx.player?.state;if(!dq)S.score=Math.max(0,S.score-d.points);
const p={kind:'yard',code,points:dq?0:d.points,disqualified:dq,title:d.title,titleVi:d.titleVi,step:this.n,score:S.score,x:st?.x??0,z:st?.z??0,t:S.time};this.penalties.push(p);this.ctx.bus?.emit('exam:penalty',p);
if(code==='line')this._say('yard.line5','Chạm vạch, trừ 5 điểm.',3);else{if(d.voice)this._say('yard.pen.'+d.voice,d.titleVi+'.',3);if(!dq&&d.points>=5)this._say('yard.minus'+d.points,`Trừ ${d.points} điểm.`,3)}
if(dq){this._say('yard.disqualified','Truất quyền thi.',3);this._end(false,code)}else if(S.score<this.pass&&this.opt.strict&&code!=='below80')this.penalty('below80')}
_end(done,reason=null){const S=this.state;if(!S.running)return;S.running=false;S.danger=false;S.hint=null;S.inset=false;S.waiting=false;const dq=!done,lost=100-S.score,passed=done&&(S.mode==='full'?S.score>=this.pass:lost===0);
const r={kind:'yard',mode:S.mode,step:S.mode==='full'?null:this.n,passed,score:S.score,time:S.time,disqualified:dq&&reason!=='stopped',reasonCode:reason,reason:reason==='stopped'?'Stopped':reason?(PEN[reason]?.[2]||reason):null,steps:this._sheet(),path:this.replay.path.map(p=>[p[1],p[2]]),penalties:this.penalties.slice(),replay:{path:this.replay.path,penalties:this.penalties.slice()}};this.result=r;
const sv=this.ctx.save;if(sv?.get&&reason!=='stopped'){const y=sv.get('yard')||{best:0,runs:0,passes:0,steps:{}};if(S.mode==='full'){y.runs++;if(passed){y.passes++;y.best=Math.max(y.best,S.score)}}else{const q=y.steps[this.n]||(y.steps[this.n]={tries:0,clean:0});q.tries++;if(passed)q.clean++}sv.set('yard',y)}
if(S.mode==='full'&&reason!=='stopped')this._say(passed?'yard.pass':'yard.fail',passed?'Chúc mừng, bạn đã đạt.':'Rất tiếc, bạn không đạt.',3);
this.yard.setScoreboard?.({line1:passed?'ĐẠT':'KHÔNG ĐẠT',line2:S.mode==='full'?'KẾT THÚC BÀI THI':'LUYỆN TẬP BÀI '+this.n,score:S.score,time:this._clock()});this._guide();this.ctx.bus?.emit('exam:end',r)}
/** result rows sorted by official number 1..11 */
_sheet(){const a=[];for(let n=1;n<=11;n++){if(this.state.mode==='practice'&&n!==this.n)continue;const p=this.penalties.filter(q=>q.step===n);a.push({n,title:NAMES[n][0],titleVi:NAMES[n][1],penalties:p,points:p.reduce((s,q)=>s+q.points,0),done:this.seen.has(n)})}return a}
_clock(){const t=Math.max(0,Math.ceil(this.state.timeLeft));return String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0')}
// ------------------------------------------------------------------ per frame
update(dt){const S=this.state,st=this.ctx.player?.state;if(!S.running||!st||!(dt>0))return;const L=this.L,rx=st.x+Math.sin(st.yaw)*REAR,rz=st.z+Math.cos(st.yaw)*REAR;
const s=this.s=L.course.near(rx,rz,this.s-3,this.s+6),lat=L.course.nearLat,front=s+FRONT,v=Math.abs(st.speed);
this.front=front;
if(S.waiting){this.wait+=dt;if((this.wait>3&&st.seatbelt&&st.engineOn!==false)||this.wait>12){S.waiting=false;this.t0=true;this._say('yard.start','Đã có hiệu lệnh, xuất phát.',3);this.f.t=0}else if(front>L.M.startLine){return this.penalty('shape')}}
if(this.t0)S.time+=dt;S.timeLeft=this.limit-S.time;
// replay + trails
this._rt-=dt;if(this._rt<=0&&this.replay.path.length<20000){this._rt=.15;this.replay.path.push([+S.time.toFixed(2),+st.x.toFixed(2),+st.z.toFixed(2),+st.yaw.toFixed(3),+(st.speed*3.6).toFixed(1)])}this.yard.guide?.trail(st);
// ---- whole-test rules
const stalled=!!st.stalled;if(this._stallEv||(stalled&&!this.wasStalled)){this._stallEv=false;if(!(this.wasStalled&&stalled))this.penalty('stall')}this.wasStalled=stalled;if(!S.running)return;
if(st.rpm>this.maxRpm){if(!this.rpmHi){this.rpmHi=true;this.penalty('rpm')}}else if(st.rpm<this.maxRpm-250)this.rpmHi=false;if(!S.running)return;
const inGear=front>L.M.gearIn&&front<L.M.gearOut+10;if(v*3.6>this.maxKmh+.5&&!inGear){this.spT+=dt;if(this.spT>=3){this.spT-=3;this.penalty('speed')}}else if(v*3.6<this.maxKmh)this.spT=Math.max(0,this.spT-dt);if(!S.running)return;
if(S.timeLeft<0&&S.mode==='full'){this.ttT+=dt;if(this.ttT>=3){this.ttT-=3;this.penalty('total')}}if(!S.running)return;
if(this._crash){this._crash=null;return this.penalty('accident')}
const w=st.wheels;let onLine=false;const sens=this.inStep&&L.lines[this.n]?this.n:0;if(w)for(let i=0;i<4;i++){const h=L.hill;if(L.field(w[i].x,w[i].z)<-.13&&!(Math.abs(w[i].x-h.x)<h.hw+.4&&w[i].z>h.z0&&w[i].z<h.z0+h.len))return this.penalty('curb');if(sens&&!onLine&&this.yard.touching(sens,w[i].x,w[i].z)>=0)onLine=true}
if(Math.abs(lat)>(this.n===7?9:5.5)||Math.cos(st.yaw-L.course.at(s,this._sp).yaw)<-.6&&v>.3)if(!(this.inStep&&(this.n===7||this.n===8)))return this.penalty('shape');
// ---- emergency (tình huống nguy hiểm)
if(this.emgAt!=null&&!this.emg&&front>this.emgAt&&!this.inStep){this.emg={t:0,stopped:false,haz:false,bJ:false,hJ:false};S.danger=true;this._say('yard.pen.danger','Tình huống nguy hiểm!',3);this.ctx.bus?.emit('exam:emergency',{active:true})}
if(this.emg&&S.danger){const e=this.emg;e.t+=dt;if(v<.08)e.stopped=true;if(st.signal==='hazard')e.haz=true;if(!e.stopped&&!e.bJ&&e.t>3){e.bJ=true;this.penalty('emg_brake')}if(!e.haz&&!e.hJ&&e.t>5){e.hJ=true;this.penalty('emg_hazard')}if(!S.running)return;if(e.stopped&&e.t>5&&v>.4||e.t>6&&e.bJ){if(st.signal==='hazard'){if(v>.4)this.penalty('emg_off')}if(v>.4||e.bJ){S.danger=false;this.ctx.bus?.emit('exam:emergency',{active:false})}}if(!S.running)return}
// ---- the exercises
if(!this.inStep){const st5=L.steps[5];const p=this.jn<=4&&(S.mode==='full'||+this.args[0]===5)?st5.passes[this.jn-1]:null;let next=null;for(let k=2;k<=11;k++){if(k===5)continue;if(L.steps[k].in>=this.front-dt*30-1.5&&front>=L.steps[k].in&&this.lastDone!==k)next=k}
if(p&&front>=p.in)next=5;if(next&&(S.mode==='full'||next===this.args[0]*1)){this.n=next;this._resetStep();this._enter()}}
if(this.inStep){const f=this.f;f.t+=S.waiting?0:dt;this._step(this.n,front,v,st,onLine,dt);if(!S.running)return}
this._nav(front);if(this.opt.hints&&this.inStep)this._hints(rx,rz,st);
this._sb=(this._sb||0)-dt;if(this._sb<=0){this._sb=.5;this.yard.setScoreboard?.(S.danger?{line1:'TÌNH HUỐNG',line2:'NGUY HIỂM!',score:S.score,time:this._clock(),alarm:true}:{line1:this.inStep?'BÀI '+this.n:'SÂN SÁT HẠCH HẠNG B',line2:NAMES[this.n][1].toUpperCase().slice(0,34),score:S.score,time:this._clock()})}}
_stopLine(line,front,v,hill){// returns true once judged
const f=this.f,d=line-front;if(v<.06){f.stT=(f.stT||0)+1;if(f.stT>3){if(d>=-.03&&d<=.5)f.stopOK=true;else if(d>.5&&d<8)f.stopShort=true;else if(d<-.03&&!f.stopOK&&!f.judged){f.judged=true;if(!f.stopShort)this.penalty(hill?'hill_over':'over')}if(f.stopAt==null&&d>-.03&&d<8||d>=-.03&&front>f.stopAt)f.stopAt=front}}else f.stT=0;
if(!f.judged&&d<-.05){if(f.stopOK)f.judged=true;else if(f.stopShort){f.judged=true;this.penalty('short')}else if(hill){f.judged=true;this.penalty('hill_over')}else if(d<-1.5){f.judged=true;this.penalty('nostop')}}return f.judged}
_step(n,front,v,st,onLine,dt){const f=this.f,L=this.L,M=L.M,S=this.state,Z=L.steps[n];
if(L.lines[n]){S.inset=true;S.stepTimeLeft=120-f.t%120;if(f.t>120*(f.over+1)){f.over++;this.penalty('time2');if(!S.running)return}
if(onLine){if(f.lineClear>.4){f.lineT=0;f.lineN=1;f.lineClear=0;this.penalty('line')}else{f.lineT+=dt;f.lineClear=0;if(f.lineT>5*f.lineN){f.lineN++;this.penalty('line')}}if(!S.running)return}else f.lineClear+=dt}
switch(n){
case 1:{if(S.waiting){S.stepTimeLeft=null;break}if(!f.crossed){S.stepTimeLeft=Math.max(0,20-f.t);if(st.signal==='left')f.sigOK=true;if(!f.moved&&v>.25){f.moved=true;if(st.signal!=='left')this.penalty('sig_on')}if(f.t>20&&!f.late){f.late=1;this.penalty('start20')}if(S.running&&f.t>30)return this.penalty('start30');if(S.running&&front>M.startLine){f.crossed=true;S.stepTimeLeft=null;if(!st.seatbelt)this.penalty('belt');}}
else if(front>M.startOff+3&&!f.offJ){f.offJ=true;if(st.signal==='left')this.penalty('sig_off');if(S.running)this._done()}break}
case 2:case 9:this._stopLine(Z.line,front,v,false);if(S.running&&front>Z.out)this._done();break;
case 3:{this._stopLine(Z.line,front,v,true);if(!S.running)return;if(f.stopAt!=null&&!f.crossed){f.hillT+=dt;S.stepTimeLeft=Math.max(0,30-f.hillT);if(front<f.stopAt-.5)return this.penalty('rollback');if(front>Z.line+.5){f.crossed=true;S.stepTimeLeft=null}else if(f.hillT>30)return this.penalty('hill_late')}if(front>Z.out)this._done();break}
case 4:{const w=st.wheels,k=L.wheelTrack;if(w){for(const i of[1,3]){const q=w[i];if(q.x>k.x0&&q.x<k.x1&&Math.abs(q.z-k.z)<2.5){if(Math.abs(q.z-k.z)>k.w/2)return this.penalty('track');i===1?f.twF++:f.twR++}}if(front>M.twOut+FRONT+1&&!f.judged){f.judged=true;if(!f.twF||!f.twR)return this.penalty('track')}}if(front>Z.out)this._done();break}
case 5:{const p=Z.passes[this.jn-1],g=this.sig.state(p.group);S.stepTimeLeft=null;if(!f.crossed){if(g.color==='red'){f.jT=0;if(v<.06){f.stT=(f.stT||0)+1;if(f.stT>3){const d=p.line-front;if(d>=-.03&&d<=.5)f.stopOK=true;else if(d>.5&&d<8)f.stopShort=true}}else f.stT=0}else if(g.color==='green')f.jT+=dt;
if(front>p.line+.03){f.crossed=true;f.red=g.color==='red';if(!f.red&&f.stopShort&&!f.stopOK){this.penalty('short');if(!S.running)return}if(p.turn!=='through'){f.sigNeed=true;f.sigOK=st.signal===p.turn}}}
else{f.jT+=dt;if(f.red&&!f.judged){if(v<.06&&front<p.line+1.5){f.judged=true;f.jT=0;this.penalty('over')}else if(front>=p.line+1.5){f.judged=true;this.penalty('red')}if(!S.running)return}
if(f.sigNeed&&!f.sigJ){if(st.signal===p.turn)f.sigOK=true;if(front>p.line+5){f.sigJ=true;if(!f.sigOK)this.penalty('sig_turn');if(!S.running)return}}}
if(g.color==='green'||f.crossed){S.stepTimeLeft=Math.max(0,20-f.jT);if(f.jT>20&&!f.late){f.late=1;this.penalty('j20');if(!S.running)return}if(f.jT>30)return this.penalty('j30')}
if(front>p.out)this._done();break}
case 6:if(front>Z.out)this._done();break;
case 7:case 8:{const B=n===7?L.bay:L.par,c=Math.cos(st.yaw),q=Math.sin(st.yaw),hw=st.hw||.85,hl=st.hl||2.15;let all=true,wh=true;for(let i=0;i<4;i++){const a=(i&1?1:-1)*hw,b=(i<2?-1:1)*hl,x=st.x+c*a+q*b,z=st.z-q*a+c*b;if(x<B.x0-.02||x>B.x1+.02||z<B.z0-.02||z>B.z1+.02)all=false}
if(st.wheels)for(const k of st.wheels)if(k.x<B.x0||k.x>B.x1||k.z<B.z0||k.z>B.z1)wh=false;if(wh)f.allIn=true;if(all&&v<.05){f.inT+=dt;if(f.inT>.4&&!f.parked){f.parked=true;S.hint=this.opt.hints?{en:'End signal: drive out forwards.',vi:'Có tín hiệu kết thúc: tiến xe ra.'}:null;this.ctx.bus?.emit('exam:parked',{step:n});this._say('yard.done','Hoàn thành bài thi.',3)}}else f.inT=0;
if(front>Z.out){if(!f.parked){this.penalty(f.allIn?'nosignal':'outside');if(!S.running)return}this._done()}break}
case 10:{const auto=st.trans!=='manual',k=v*3.6;if(front>M.gear1-1&&front<=M.gear2){if(k>this.maxKmh)f.upS=true;if(auto||st.gear>=2)f.upG=true}
if(front>M.gear2&&!f.upJ){f.upJ=true;if(!f.upG)this.penalty('gear');else if(!f.upS)this.penalty('gspeed');if(!S.running)return}
if(front>M.gear2&&front<=M.gear3){if(k<this.maxKmh)f.dnS=true;else f.dnS=false;f.dnG=auto||st.gear===1}
if(front>M.gear3&&!f.dnJ){f.dnJ=true;if(!f.dnG)this.penalty('gear');else if(!f.dnS)this.penalty('gspeed');if(!S.running)return}if(front>Z.out)this._done();break}
case 11:if(!f.crossed&&front>Z.line){f.crossed=true;if(st.signal!=='right')this.penalty('sig_fin')}if(S.running&&f.crossed&&(v<.06||front>Z.out))this._done();break}}
_hints(rx,rz,st){const H=this.L.hints;let best=-1,bd=1.3;for(let i=0;i<H.length;i++){const h=H[i];if(h.step!==this.n||(i<=this.hintLast&&this.hintStep===this.n))continue;if(h.dir<0!==st.speed<-.02&&Math.abs(st.speed)>.05)continue;const d=Math.hypot(rx-h.rx,rz-h.rz)-(h.dir>0?.4:.2);if(d<bd){bd=d;best=i}}if(best>=0){this.hintLast=best;this.hintStep=this.n;this.state.hint=H[best];this.yard.guide?.active(best);this.ctx.bus?.emit('exam:hint',H[best])}else if(this.hintStep!==this.n)this.hintLast=-1}
_nav(front){const N=this.nav,st=this.L.steps;if(this.inStep){N.index=this.n;const z=st[this.n];const p=this.n===5?st[5].passes[this.jn-1]:null;N.turn=p?p.turn:null;N.dist=Math.max(0,(p?p.line:z.line??z.out)-front)}else{let b=1e9,k=0;for(let i=2;i<=11;i++){if(i===5)continue;const d=st[i].in-front;if(d>0&&d<b){b=d;k=i}}const p=st[5].passes[this.jn-1];if(p&&p.in-front>0&&p.in-front<b){b=p.in-front;k=5}N.index=k;N.dist=b;N.turn=k===5?p.turn:null}N.title=N.index?`Bài ${N.index}: ${NAMES[N.index][0]}`:''}
/** pose an OrthographicCamera straight above the car, heading up (call before rendering the inset) */
topCamera(cam,half=7,aspect=1){const st=this.ctx.player?.state;if(!st)return;cam.left=-half*aspect;cam.right=half*aspect;cam.top=half;cam.bottom=-half;cam.near=1;cam.far=60;cam.position.set(st.x,30,st.z);cam.up.set(-Math.sin(st.yaw),0,-Math.cos(st.yaw));cam.lookAt(st.x,0,st.z);cam.updateProjectionMatrix()}
dispose(){for(const u of this._subs)u()}
}

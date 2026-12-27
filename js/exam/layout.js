// layout.js — pure geometry of the Class B driving yard (no DOM/WebGL). Owner: yard.
// Dimensions: QCVN 15:2026/BCA for hạng B. a,b = overall length/width of the exam car, Rqv = min. turning radius (outer front wheel track).
//   S-bend: width 2.2b, Rn = Rqv+1.2, Rtr = Rn-width, centres Rn+Rtr apart · wheel track: B1+0.2 wide, a long · right-angle road: width 2.2b,
//   legs 1.5a, offset 2a · bay (ghép dọc): (a+1)×(b+0.6), 1.2a of lane in front · parallel (ghép ngang): 1.5a × 1.25b · hill 15 m @10 %, line ≥6 m from foot
//   rail stop line ≥5 m from the rail · gear road ≥100 m, signs at 20/45/70 m · lanes ≥3.5 m · lines 0.1 m, ≥0.1 m from a ≥0.15 m kerb
// The circuit is ONE closed one-way curve that crosses the central junction 4× (straight, left, straight, right):
//   it is a two-way "figure 8" of nested loops, so no other place of the course is ever crossed twice.
export const CAR={hl:2.15,hw:.85,wb:2.55,track:1.5,tyre:.2};
export const DIM=(()=>{const a=4.3,b=1.7,Rqv=5.1,w=2.2*b,Rn=Rqv+1.2;return{a,b,Rqv,laneW:4,line:.1,kerbGap:.15,kerbH:.15,narrow:w,Rn,Rtr:Rn-w,Rc:Rn-w/2,
trackW:CAR.tyre+.2,trackL:a,zLeg:1.5*a,zOff:2*a,bayL:a+1,bayW:b+.6,bayFront:1.2*a,parL:1.5*a,parW:1.25*b,hillL:15,hillG:.1,hillLine:9}})();
export const EDGE=DIM.line+DIM.kerbGap;           // lane edge → kerb face
export const REAR=1.2, FRONT=1.2+CAR.hl; // vehicle centre → rear axle ; rear axle → front bumper
const H=Math.PI/2;
/** polyline built from straights and arcs; samples {x,z,yaw,s}; +angle = left */
export class Track{
constructor(x,z,yaw,step=.25){this.step=step;this.p=[[x,z,yaw]];this.s=[0];this.x=x;this.z=z;this.yaw=yaw}
_push(x,z,y,d){this.p.push([x,z,y]);this.s.push(this.s[this.s.length-1]+d);this.x=x;this.z=z;this.yaw=y}
line(l){const n=Math.max(1,Math.ceil(l/this.step)),x=this.x,z=this.z,y=this.yaw;for(let i=1;i<=n;i++){const d=l*i/n;this._push(x-Math.sin(y)*d,z-Math.cos(y)*d,y,l/n)}return this}
to(x,z){return this.line(Math.hypot(x-this.x,z-this.z))}
arc(r,ang){const l=Math.abs(ang)*r,n=Math.max(2,Math.ceil(l/this.step)),q=Math.sign(ang),y=this.yaw,cx=this.x-Math.cos(y)*r*q,cz=this.z+Math.sin(y)*r*q;
for(let i=1;i<=n;i++){const t=y+ang*i/n;this._push(cx+Math.cos(t)*r*q,cz-Math.sin(t)*r*q,t,l/n)}return this}
get length(){return this.s[this.s.length-1]}
at(s,o={}){const S=this.s,n=S.length-1;s=Math.max(0,Math.min(S[n],s));let a=0,b=n;while(b-a>1){const m=a+b>>1;S[m]<=s?a=m:b=m}const p=this.p[a],q=this.p[b],t=(s-S[a])/((S[b]-S[a])||1);
o.x=p[0]+(q[0]-p[0])*t;o.z=p[1]+(q[1]-p[1])*t;let d=q[2]-p[2];o.yaw=p[2]+d*t;o.i=a;return o}
/** nearest s to a point, searching only [s0,s1] */
near(x,z,s0=0,s1=1e9){const S=this.s;let best=1e9,bs=0;let a=0,b=S.length-1;while(b-a>1){const m=a+b>>1;S[m]<=s0?a=m:b=m}for(let i=a;i<S.length-1&&S[i]<=s1;i++){const p=this.p[i],q=this.p[i+1],dx=q[0]-p[0],dz=q[1]-p[1],l=dx*dx+dz*dz||1e-9,t=Math.max(0,Math.min(1,((x-p[0])*dx+(z-p[1])*dz)/l)),ex=x-p[0]-dx*t,ez=z-p[1]-dz*t,d=ex*ex+ez*ez;if(d<best){best=d;bs=S[i]+(S[i+1]-S[i])*t;this._lat=(dx*ez-dz*ex)>0?Math.sqrt(d):-Math.sqrt(d)}}this.nearLat=this._lat;return bs}
}
export const segDist=(x,z,ax,az,bx,bz)=>{const dx=bx-ax,dz=bz-az,l=dx*dx+dz*dz||1e-9,t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/l));return Math.hypot(x-ax-dx*t,z-az-dz*t)};
const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*t*(t*(6*t-15)+10)};

export function buildLayout(){
const D=DIM,m={},t=new Track(-7,-62,H);const mk=n=>{m[n]=t.length};
// ---- course centre line (what the rear axle should follow) ----
mk('origin');t.to(-53,-62).arc(9,H);mk('hillLeg');t.to(-62,1.6).arc(9,H);mk('trackLeg'); // → heading E at z=10.6
const zR=4,zx=-35;t.to(zx-zR,10.6).arc(zR,H).line(D.zOff-2*zR).arc(zR,-H);mk('zEnd');
t.to(34,2);mk('sIn');t.arc(D.Rc,-Math.PI).arc(D.Rc,Math.PI);mk('sOut');
t.to(43,t.z).arc(9,-H).to(52,35).arc(9,-H).to(11,44).arc(9,-H).to(2,8);mk('leftIn');t.arc(10,H).to(-39,-2).arc(9,-H).to(-48,-23).arc(9,-H);mk('bayLeg');
t.to(-11,-32).arc(9,-H).to(-2,53).arc(9,H);mk('gearLeg');t.to(109,62).arc(9,H).to(118,7).arc(9,H).to(9,-2).arc(7,-H).to(2,-53).arc(9,H);
const L=t.length;
// ---- marks: s of the FRONT BUMPER at each line ----
const at=(x,z,a=0,b=L)=>t.near(x,z,a,b);
const M=m;M.L=L;
M.startLine=at(-16,-62);M.startOff=M.startLine+5;M.pedLine=at(-38,-62);M.pedIn=M.pedLine-14;M.pedOut=M.pedLine+7;
M.hillFoot=at(-62,-50,M.hillLeg-1);M.hillLine=M.hillFoot+D.hillLine;M.hillIn=M.hillFoot-3;M.hillOut=M.hillFoot+D.hillL+4;
const twx=-49;M.twIn=at(twx,10.6,M.trackLeg-1);M.twOut=M.twIn+D.trackL;M.b4In=M.twIn-3;M.b4Out=M.zEnd+3;
const J=(n,x,z,x2,z2,a)=>{M['j'+n+'Line']=at(x,z,a);M['j'+n+'In']=M['j'+n+'Line']-14;M['j'+n+'Out']=at(x2,z2,M['j'+n+'Line'])};
J(1,-14.5,2,9.5,2,M.zEnd);M.sZoneIn=M.sIn-2;M.sZoneOut=M.sOut+2;J(2,2,14.5,-9.5,-2,M.sOut);
const bx=-24,by=-30;M.bayIn=at(bx-13,-32,M.bayLeg-1);M.bayOut=at(bx+12.5,-32,M.bayLeg);
J(3,-2,-14.5,-2,9.5,M.bayOut);M.railLine=at(-2,27,M.j3Out);M.railIn=M.railLine-12;M.rail=at(-2,32.2,M.j3Out);M.railOut=M.rail+6;
M.gearIn=M.gearLeg+2;M.gear1=M.gearIn+20;M.gear2=M.gear1+25;M.gear3=M.gear2+25;M.gearOut=M.gear3+6;
const px=120,pz=34;M.parIn=at(118,pz+11,M.gearOut);M.parOut=at(118,pz-D.parL-10,M.parIn);
J(4,14.5,-2,2,-9.5,M.parOut);M.finIn=at(2,-22,M.j4Line);M.finLine=at(2,-38,M.j4Line);M.finOut=M.finLine+8;
// ---- parking bays (rectangles to the inner edge of their lines) ----
const bay={x0:bx-D.bayW/2,x1:bx+D.bayW/2,z0:by,z1:by+D.bayL,mouth:'n',cx:bx};             // car faces -z (north) inside
const front={x0:bx-14,x1:bx+13,z0:by-D.bayFront,z1:by};                                   // widened lane in front of the bay
const par={x0:px,x1:px+D.parW,z0:pz-D.parL,z1:pz,mouth:'w'};
// ---- hill profile ----
const hill={x:-62,z0:-50,len:39,hw:D.laneW/2+EDGE,top:1.5};
const ramp=u=>u<=0?0:u<2?u*u*.025:u<15?.1+(u-2)*.1:u<17?1.5-(17-u)*(17-u)*.025:1.5;
hill.h=z=>{const u=z-hill.z0;return u<=0||u>=39?0:u<19.5?ramp(u):ramp(39-u)};
hill.slope=z=>{const e=.05;return(hill.h(z+e)-hill.h(z-e))/(2*e)};
// ---- ideal route for the REAR AXLE: forward legs + the two reversing manoeuvres ----
const R=3.9,off=new Track(0,0,0);                                                         // lateral offset (+ = right of travel) near the bays
const idealOff=s=>{const f=(a,b,c,d,v)=>v*smooth((s-a)/(b-a))*(1-smooth((s-c)/(d-c)));
return f(M.bayIn-6,M.bayIn+5,M.bayIn+17.5,M.bayOut+.5,-1.2)+f(M.parIn-9,M.parIn-1,M.parIn+18.8,M.parOut+3,.6)};
const fwd=new Track(-7,-62,H);fwd.p=[];fwd.s=[];let acc=0;for(let i=0;i<t.p.length;i++){const p=t.p[i],o=idealOff(t.s[i]),x=p[0]+Math.cos(p[2])*o,z=p[1]-Math.sin(p[2])*o,k=fwd.p.length;if(k)acc+=Math.hypot(x-fwd.p[k-1][0],z-fwd.p[k-1][1]);fwd.p.push([x,z,p[2]]);fwd.s.push(acc)}
for(let i=0;i<fwd.p.length-1;i++){const a=fwd.p[i],b=fwd.p[i+1];if(Math.hypot(b[0]-a[0],b[1]-a[1])<1e-6)continue;let y=Math.atan2(-(b[0]-a[0]),-(b[1]-a[1]));const r=a[2];while(y-r>Math.PI)y-=2*Math.PI;while(y-r<-Math.PI)y+=2*Math.PI;a[2]=y}
// exits are driven forward out of the final pose; entries are the same curves reversed
const bayFin={x:bx,z:bay.z1-.3-(CAR.hl-REAR),yaw:0},zLane=-33.2;
const e1=new Track(bayFin.x,bayFin.z,0,.1);e1.line(bayFin.z-zLane-R).arc(R,-H);
const parFin={x:px+D.parW/2+.02,z:pz-.3-(CAR.hl-REAR),yaw:0},xl=118.6,mid=.7,th=(()=>{let a=.3,b=1.2;for(let i=0;i<40;i++){const c=(a+b)/2;2*R*(1-Math.cos(c))+mid*Math.sin(c)<parFin.x-xl?a=c:b=c}return a})();
const e2=new Track(parFin.x,parFin.z,0,.1);e2.arc(R,th).line(mid).arc(R,-th);
const rev=e=>{const n=e.p.length,r=new Track(0,0,0);r.p=e.p.slice().reverse().map(q=>q.slice());r.s=e.s.map((_,i)=>e.length-e.s[n-1-i]);return r};
const sB=fwd.near(e1.x,e1.z,M.bayIn-8,M.bayOut+8),sP=fwd.near(e2.x,e2.z,M.parIn-12,M.parOut+8);
const ideal=[{dir:1,track:fwd,s0:0,s1:sB,stop:'bayEntry'},{dir:-1,track:rev(e1),s0:0,s1:e1.length,stop:'bay',step:7},{dir:1,track:e1,s0:0,s1:e1.length,step:7},
{dir:1,track:fwd,s0:sB,s1:sP,stop:'parEntry'},{dir:-1,track:rev(e2),s0:0,s1:e2.length,stop:'par',step:8},{dir:1,track:e2,s0:0,s1:e2.length,step:8},{dir:1,track:fwd,s0:sP,s1:fwd.length}];
// ---- road surface = union of primitives; field(x,z) > 0 on the road (metres to the kerb, exact near it) ----
const G=4,B=new Map(),prims=[];const bounds={minx:-78,minz:-78,maxx:134,maxz:78};
const add=(pr,x0,z0,x1,z1)=>{prims.push(pr);const q=EDGE+1;for(let i=Math.floor((x0-q)/G);i<=Math.floor((x1+q)/G);i++)for(let j=Math.floor((z0-q)/G);j<=Math.floor((z1+q)/G);j++){const k=i*4096+j;let l=B.get(k);if(!l)B.set(k,l=[]);l.push(pr)}};
const rect=(x0,z0,x1,z1)=>add({k:1,x:(x0+x1)/2,z:(z0+z1)/2,hx:(x1-x0)/2+EDGE,hz:(z1-z0)/2+EDGE},x0,z0,x1,z1);
const ribbon=(a,b,hw)=>{const st=1,n=Math.ceil((b-a)/st);let p=t.at(a);for(let i=1;i<=n;i++){const q=t.at(a+(b-a)*i/n);add({k:0,ax:p.x,az:p.z,bx:q.x,bz:q.z,hw:hw+EDGE},Math.min(p.x,q.x)-hw,Math.min(p.z,q.z)-hw,Math.max(p.x,q.x)+hw,Math.max(p.z,q.z)+hw);p=q}};
const n2=D.narrow/2,w2=D.laneW/2,z0=zx-n2-D.zLeg; // narrow road begins zLeg before the inner corner
ribbon(0,at(z0,10.6,M.trackLeg),w2);
const zRects=[[z0,10.6-n2,zx+n2,10.6+n2],[zx-n2,2-n2,zx+n2,10.6+n2],[zx-n2,2-n2,zx+n2+D.zLeg,2+n2]];for(const r of zRects)rect(...r);
ribbon(at(zx+n2+D.zLeg,2,M.zEnd),M.sIn,w2);ribbon(M.sIn,M.sOut,n2);ribbon(M.sOut,L,w2);
rect(front.x0,front.z0,front.x1,front.z1);rect(bay.x0,bay.z0-.5,bay.x1,bay.z1);rect(par.x0-.5,par.z0,par.x1,par.z1);
add({k:2},-9,-9,9,9);
const FR=5-EDGE;
const field=(x,z)=>{const l=B.get(Math.floor(x/G)*4096+Math.floor(z/G));if(!l)return-1;let f=-1;for(let i=0;i<l.length;i++){const p=l[i];let v;
if(p.k===0)v=p.hw-segDist(x,z,p.ax,p.az,p.bx,p.bz);else if(p.k===1){const dx=Math.abs(x-p.x)-p.hx,dz=Math.abs(z-p.z)-p.hz;v=dx>0&&dz>0?-Math.hypot(dx,dz):-Math.max(dx,dz)}
else{const ax=Math.abs(x),az=Math.abs(z);v=ax<=9&&az<=9?Math.hypot(ax-9,az-9)-FR:-1}
if(v>f)f=v}return f};
// ---- sensor lines (centre lines of the 0.1 m paint) of the four "hình" ----
const e=D.line/2,off2=(a,b,d)=>{const o=[],n=Math.ceil((b-a)/.25);for(let i=0;i<=n;i++){const p=t.at(a+(b-a)*i/n);o.push([p.x+Math.cos(p.yaw)*d,p.z-Math.sin(p.yaw)*d])}return o};
const zi=n2+e,za=zx-zi,zb=zx+zi,z1e=zx+n2+D.zLeg;
const lines={4:[[[z0,10.6-zi],[za,10.6-zi],[za,2-zi],[z1e,2-zi]],[[z0,10.6+zi],[zb,10.6+zi],[zb,2+zi],[z1e,2+zi]]],
6:[off2(M.sIn,M.sOut,-n2-e),off2(M.sIn,M.sOut,n2+e)],
7:[[[front.x0,by+e],[bay.x0-e,by+e],[bay.x0-e,bay.z1+e],[bay.x1+e,bay.z1+e],[bay.x1+e,by+e],[front.x1,by+e]],[[front.x0,front.z0-e],[front.x1,front.z0-e]]],
8:[[[px+e,pz+11],[px+e,pz+e],[par.x1+e,pz+e],[par.x1+e,par.z0-e],[px+e,par.z0-e],[px+e,par.z0-10]],[[px-D.laneW-e,pz+11],[px-D.laneW-e,par.z0-10]]]};
// wheel track (vệt bánh xe): the passenger-side wheels must run inside this strip
const wt={x0:twx,x1:twx+D.trackL,z:10.6+CAR.track/2,w:D.trackW};
// ---- posts: a mark beside the driver at every steering change of the hard figures ----
const mark=(tr,s,side,en,vi,step,dir=1)=>{const p=tr.at(s),f=REAR+.45;return{step,x:p.x-Math.sin(p.yaw)*f+Math.cos(p.yaw)*side,z:p.z-Math.cos(p.yaw)*f-Math.sin(p.yaw)*side,rx:p.x,rz:p.z,yaw:p.yaw,dir,en,vi}};
const hints=[
mark(t,M.twIn-FRONT,1.35,'Line the right wheels up with the narrow strip: aim with your right knee, hold straight.','Căn bánh phải vào vệt, giữ thẳng lái',4),
mark(t,M.zEnd-2*zR*H-(D.zOff-2*zR),-1.6,'Your shoulder is level with the corner: full LEFT lock, crawl.','Vai ngang góc cua: đánh hết lái trái',4),
mark(t,M.zEnd-zR*H,1.6,'Car is straight across the lane: full RIGHT lock now.','Xe vuông góc: đánh hết lái phải',4),
mark(t,M.zEnd-.3,1.6,'Nose points down the lane: straighten the wheel.','Đầu xe thẳng đường: trả thẳng lái',4),
mark(t,M.sIn,1.35,'Keep to the outside, start turning RIGHT and hold about 80 % lock.','Bám vạch ngoài, đánh lái phải',6),
mark(t,(M.sIn+M.sOut)/2,-1.35,'Middle of the S: swing the wheel over to the LEFT, stay slow.','Giữa chữ S: trả lái, đánh sang trái',6),
mark(t,M.sOut-.3,-1.35,'Exit ahead: straighten up.','Ra khỏi chữ S: trả thẳng lái',6),
mark(fwd,sB,1.6,'STOP here. Reverse gear, full RIGHT lock, look in the right mirror for the bay corner.','Dừng. Số lùi, đánh hết lái phải, nhìn gương phải',7),
mark(e1,Math.max(.4,e1.length-R*H),-1.5,'Car is parallel to the bay lines: straighten, reverse until the chime.','Xe song song vạch: trả thẳng lái, lùi đến khi có tín hiệu',7,-1),
mark(fwd,sP,1.5,'STOP: rear bumper is level with the front of the bay. Reverse, full RIGHT lock.','Dừng: đuôi xe ngang đầu ô. Số lùi, hết lái phải',8),
mark(e2,R*th+mid/2,-1.5,'About 45°: right rear wheel is inside. Full LEFT lock.','Xe chéo 45°: đánh hết lái trái',8,-1),
mark(e2,.35,-1.5,'Parallel with the kerb: straighten and stop for the chime.','Xe song song: trả thẳng lái, dừng chờ tín hiệu',8,-1)];
// index = OFFICIAL bài number (data/exam.json). Driving order on this ground: 1 2 3 4 5 6 5 7 5 9 10 8 5 11
const steps=[null,
{id:'start',in:0,out:M.startOff+1,line:M.startLine},{id:'ped',in:M.pedIn,out:M.pedOut,line:M.pedLine},{id:'hill',in:M.hillIn,out:M.hillOut,line:M.hillLine},
{id:'track',in:M.b4In,out:M.b4Out},{id:'junction',in:M.j1In,out:M.j1Out,line:M.j1Line,passes:[1,2,3,4].map(i=>({n:i,in:M['j'+i+'In'],line:M['j'+i+'Line'],out:M['j'+i+'Out'],group:i&1?'EW':'NS',turn:[null,'through','left','through','right'][i]}))},
{id:'s',in:M.sZoneIn,out:M.sZoneOut},{id:'bay',in:M.bayIn,out:M.bayOut},{id:'parallel',in:M.parIn,out:M.parOut},{id:'rail',in:M.railIn,out:M.railOut,line:M.railLine},{id:'gear',in:M.gearIn,out:M.gearOut},{id:'finish',in:M.finIn,out:M.finOut,line:M.finLine}];
steps[5].passes[2].group='NS';steps[5].passes[3].group='EW';
return{D,course:t,M,L,steps,bay,front,par,hill,wheelTrack:wt,lines,field,bounds,ideal,hints,zRects,fwd,idealPoses:{bayFin,parFin},R};
}

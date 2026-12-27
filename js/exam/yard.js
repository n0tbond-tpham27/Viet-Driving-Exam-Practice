// yard.js — the Class B driving-test yard ("sa hình") as a World. Owner: yard. Works in node (logic) and browser (visuals built in init()).
// World interface per ARCHITECTURE + : layout (see layout.js), signals {state(id 'EW'|'NS')}, setScoreboard({line1,line2,score,time,alarm}),
// guide (Guide: ghost ribbon, posts, wheel trails), touching(step,x,z) -> index of the sensor line touched by a tyre centred there or -1.
import {buildLayout,CAR,FRONT,REAR,EDGE,segDist} from './layout.js';
const TOUCH=.05+CAR.tyre/2; // half line + half tyre
export class YardSignals{ // two-phase lights; 24 s green so the official 20 s limit can be met from a standing start
constructor(){this.t=5;this.cycle=56;this.off={EW:0,NS:28};this.st={EW:{color:'red',remaining:0},NS:{color:'red',remaining:0}};this.update(0)}
update(dt){this.t+=dt;for(const k in this.off){const u=((this.t-this.off[k])%56+56)%56,s=this.st[k];if(u<24){s.color='green';s.remaining=24-u}else if(u<27){s.color='yellow';s.remaining=27-u}else{s.color='red';s.remaining=56-u}}}
state(id){return this.st[id]||this.st.EW}
/** put group `id` into colour with `rem` seconds left */
set(id,color,rem){const end={green:24,yellow:27,red:56}[color];this.t=this.off[id]+end-rem;this.update(0)}}
export class Yard{
constructor(ctx={}){this.ctx=ctx;this.id='yard';this.name='Class B driving yard';this.nameVi='Sân sát hạch lái xe hạng B';this.graph=null;this.layout=buildLayout();const L=this.layout,b=L.bounds;this.bounds=[b.minx,b.minz,b.maxx,b.maxz];
this.signals=new YardSignals();this.group=null;this.guide=null;this.vis=null;this._hit={nx:0,nz:0,depth:0,kind:'prop'};
const sp=this.spawnAt=(s)=>{const o=L.fwd.at(Math.max(0,s-FRONT));return{x:o.x-Math.sin(o.yaw)*REAR,z:o.z-Math.cos(o.yaw)*REAR,yaw:o.yaw}};
this.spawns=[{id:'start',name:'Start line / Xuất phát',...sp(L.M.startLine-1.2)}];
for(let i=1;i<=11;i++){const st=L.steps[i],s=i===1?L.M.startLine-1.2:st.in-(i===5?0:4);this.spawns.push({id:'step'+i,name:'Bài '+i,...sp(i===5?st.passes[1].in-6:i===6?st.in-7:s)})}
this._props()}
groundHeight(x,z){const h=this.layout.hill;if(Math.abs(x-h.x)<h.hw+.3&&z>h.z0&&z<h.z0+h.len)return h.h(z);return this.layout.field(x,z)>0?0:.15}
groundNormal(x,z,out={x:0,y:1,z:0}){const h=this.layout.hill;let g=0;if(Math.abs(x-h.x)<h.hw+.3&&z>h.z0&&z<h.z0+h.len)g=h.slope(z);const l=1/Math.hypot(1,g);out.x=0;out.y=l;out.z=-g*l;return out}
surface(x,z){const h=this.layout.hill;if(Math.abs(x-h.x)<h.hw+.3&&z>h.z0&&z<h.z0+h.len)return'concrete';if(this.layout.field(x,z)>0)return Math.abs(x+2)<4&&(Math.abs(z-32.2)<.06||Math.abs(z-33.2)<.06)?'rail':'asphalt';const p=this.plaza;return x>p.x0&&x<p.x1&&z>p.z0&&z<p.z1?'sidewalk':'grass'}
touching(step,x,z){const ls=this.layout.lines[step];if(!ls)return-1;for(let i=0;i<ls.length;i++){const p=ls[i];for(let j=1;j<p.length;j++)if(segDist(x,z,p[j-1][0],p[j-1][1],p[j][0],p[j][1])<TOUCH)return i}return-1}
// ---------------------------------------------------------------- static props (shared by collision + visuals)
_props(){const L=this.layout,P=this.props={trees:[],lamps:[],boards:[],posts:[],cars:[],people:[],signals:[]},B=this.blocks=[];this.plaza={x0:-58,x1:-5,z0:-58.5,z1:-37.5};
let seed=77;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
const free=(x,z,r)=>{for(let i=0;i<12;i++)if(L.field(x+Math.cos(i*.5236)*r,z+Math.sin(i*.5236)*r)>-.4)return false;return L.field(x,z)<=-.4};
const box=(x,z,hw,hl,yaw=0,kind='prop')=>B.push({x,z,hw,hl,yaw,kind});this.free=free;
this.building={x:-32,z:-47.5,hw:14,hl:5,h:7.4};box(-32,-47.5,14,5,0,'building');
const b=L.bounds;box((b.minx+b.maxx)/2,b.minz+1,120,.4,0,'building');box((b.minx+b.maxx)/2,b.maxz-1,120,.4,0,'building');box(b.minx+1,0,.4,90,0,'building');box(b.maxx-1,0,.4,90,0,'building');
const h=L.hill;for(const s of[-1,1])box(h.x+s*(h.hw+.14),h.z0+h.len/2,.12,h.len/2-1.5,0,'building');
const beside=(s,d)=>{const o=L.course.at(s);return{x:o.x+Math.cos(o.yaw)*d,z:o.z-Math.sin(o.yaw)*d,yaw:o.yaw}};this.beside=beside;
const board=(kind,s,d,extra={})=>{const o=beside(s,d);P.boards.push({kind,x:o.x,z:o.z,yaw:o.yaw+Math.PI,...extra});box(o.x,o.z,.07,.07)};
L.steps.forEach((st,i)=>{if(!st)return;if(i===5)st.passes.forEach(p=>board('step',p.in,3.3,{n:5}));else board('step',i===1?L.M.startLine+.8:st.in,i===7?2.9:3.3,{n:i})});
const M=L.M;board('ped',M.pedLine-1,3);board('stop',M.pedLine,2.8);board('up',M.hillFoot-1.5,3.4);board('stop',M.hillLine,3.0,{hill:1});board('down',M.hillFoot+18,3.0,{hill:1});board('rail',M.railLine-6,2.9);board('stop',M.railLine,2.9);
board('g1',M.gear1,3.2);board('g2',M.gear2,3.2);board('g3',M.gear3,3.2);board('fin',M.finLine-8,2.9);
const e=EDGE+.65,post=(x,z)=>{P.posts.push([x,z]);box(x,z,.04,.04)};
const by=L.bay,pr=L.par;for(const p of[[by.x0-e,by.z0+e],[by.x1+e,by.z0+e],[by.x0-e,by.z1+e],[by.x1+e,by.z1+e],[pr.x0+e,pr.z1+e],[pr.x0+e,pr.z0-e],[pr.x1+e,pr.z1+e],[pr.x1+e,pr.z0-e]])post(...p);
for(let i=0;i<=12;i++){const s=M.sIn+(M.sOut-M.sIn)*i/12;for(const d of[-1,1]){const o=beside(s,d*(L.D.narrow/2+e+.3));if(L.field(o.x,o.z)<-.3)post(o.x,o.z)}}
for(const z of[-65.2,-58.8])box(-17.5,z,.2,.2,0,'building');
P.score={x:-27,z:-66.6,yaw:-Math.PI/2+.35};box(-27,-66.6,.3,2.2,.35,'building');
for(let s=14;s<L.L;s+=27){const o=beside(s,3.6);if(free(o.x,o.z,.5)&&!B.some(q=>Math.hypot(q.x-o.x,q.z-o.z)<2)){P.lamps.push([o.x,o.z,o.yaw+Math.PI/2]);box(o.x,o.z,.1,.1)}}
[[-12.5,0],[-9.5,0],[-6.6,0]].forEach(([x],i)=>{P.cars.push({x,z:-48,yaw:0,n:i+3});box(x,-48,.9,2.2,0,'car')});
for(let i=0;i<16;i++){const x=-8.5-i*2.1+rnd()*1.2;P.people.push([x,-57.6+rnd()*2.4,Math.PI*(.0)+(rnd()-.5)*.9])}
// signal poles: right side of every approach, at the stop line; face looks back at the driver
for(const p of L.steps[5].passes){const o=beside(p.line+.9,2.95);P.signals.push({x:o.x,z:o.z,yaw:o.yaw+Math.PI,group:p.group});box(o.x,o.z,.09,.09)}
const ext=(q,k)=>{const c=Math.abs(Math.cos(q.yaw)),n=Math.abs(Math.sin(q.yaw));return k?n*q.hw+c*q.hl:c*q.hw+n*q.hl};
const clear=(x,z,r)=>free(x,z,r)&&!B.some(q=>Math.abs(x-q.x)<ext(q,0)+r*.7&&Math.abs(z-q.z)<ext(q,1)+r*.7)&&!(x>this.plaza.x0-1&&x<this.plaza.x1+1&&z>this.plaza.z0-1&&z<this.plaza.z1+1);
const tree=(x,z)=>{P.trees.push([x,z,.8+rnd()*.5]);box(x,z,.18,.18)};
for(let i=0;i<2600&&P.trees.length<150;i++){const x=b.minx+4+rnd()*(b.maxx-b.minx-8),z=b.minz+4+rnd()*(b.maxz-b.minz-8);const r=2.3+rnd()*1.6;if(!clear(x,z,r)||P.trees.some(t=>Math.hypot(t[0]-x,t[1]-z)<5.2))continue;tree(x,z)}
this.hash=new Map();for(const q of B){const r=Math.hypot(q.hw,q.hl),c=Math.abs(Math.cos(q.yaw)),s=Math.abs(Math.sin(q.yaw)),ex=c*q.hw+s*q.hl,ez=s*q.hw+c*q.hl;q.r=r;for(let i=Math.floor((q.x-ex-3)/8);i<=Math.floor((q.x+ex+3)/8);i++)for(let j=Math.floor((q.z-ez-3)/8);j<=Math.floor((q.z+ez+3)/8);j++){const k=i*4096+j;let l=this.hash.get(k);if(!l)this.hash.set(k,l=[]);l.push(q)}}}
/** OBB vs static boxes (SAT); returns the deepest hit, normal pointing out of the obstacle */
collide(o){const l=this.hash.get(Math.floor(o.x/8)*4096+Math.floor(o.z/8));if(!l)return null;const c=Math.cos(o.yaw),s=Math.sin(o.yaw);let best=null,H=this._hit;H.depth=0;
for(let i=0;i<l.length;i++){const q=l[i],dx=o.x-q.x,dz=o.z-q.z,c2=Math.cos(q.yaw),s2=Math.sin(q.yaw);let mn=1e9,nx=0,nz=0,sep=false;
for(let k=0;k<4;k++){let ax,az;if(k===0){ax=c;az=-s}else if(k===1){ax=-s;az=-c}else if(k===2){ax=c2;az=-s2}else{ax=-s2;az=-c2}
const ra=Math.abs(ax*c-az*s)*o.hw+Math.abs(-ax*s-az*c)*o.hl,rb=Math.abs(ax*c2-az*s2)*q.hw+Math.abs(-ax*s2-az*c2)*q.hl,d=dx*ax+dz*az,p=ra+rb-Math.abs(d);if(p<=0){sep=true;break}if(p<mn){mn=p;const g=d<0?-1:1;nx=ax*g;nz=az*g}}
if(!sep&&mn>H.depth){H.depth=mn;H.nx=nx;H.nz=nz;H.kind=q.kind;best=H}}return best}
async init(){if(typeof document==='undefined')return;const[{buildVisuals},{Guide}]=await Promise.all([import('./yard_visuals.js'),import('./guide.js')]);this.vis=await buildVisuals(this,this.ctx);this.group=this.vis.group;this.guide=new Guide(this.ctx,this);this.group.add(this.guide.group)}
setScoreboard(d){this.vis?.scoreboard(d)}
update(dt,pos){if(this.ctx.signals!==this.signals)this.signals.update(dt); /* main.js already ticks ctx.signals */this.vis?.update(dt,pos);this.guide?.update(dt)}
dispose(){this.vis?.dispose();this.guide?.dispose();this.group?.removeFromParent()}
}

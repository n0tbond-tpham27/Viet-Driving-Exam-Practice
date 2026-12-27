// Small synthetic map in the data/maps schema (tests / fallback when the compiled OSM map is missing).
import {rng} from './util.js';
export function synthMap({nx=3,nz=3,dx=150,dz=120}={}){
const R=rng(7),roads=[],junctions=[],medians=[],markings=[],crossings=[],buildings=[],trees=[],lamps=[],signs=[],parks=[],water=[];
const X=[...Array(nx)].map((_,i)=>({c:(i-(nx-1)/2)*dx,w:i===1?22:8,sw:i===1?5:2.5,n:['Nguyễn Trãi','Lê Lợi','Bùi Viện'][i%3],med:i===1})),Z=[...Array(nz)].map((_,i)=>({c:(i-(nz-1)/2)*dz,w:i===1?14:7,sw:i===1?4:2,n:['Phạm Ngũ Lão','Trần Hưng Đạo','Cô Giang'][i%3]}));
const ex=(nx-1)/2*dx+70,ez=(nz-1)/2*dz+70,rad=5;
for(const a of X)for(const b of Z){const hx=a.w/2,hz=b.w/2,p=[];const cor=(sx,sz)=>{const cx=a.c+sx*(hx+rad),cz=b.c+sz*(hz+rad);for(let k=0;k<=5;k++){const t=k/5*Math.PI/2;p.push([cx-sx*rad*Math.cos(t),cz-sz*rad*Math.sin(t)])}};
cor(1,1);const q=p.splice(0);const c2=[];for(const[sx,sz]of[[1,-1],[-1,-1],[-1,1]]){cor(sx,sz);let r=p.splice(0);if(sx*sz<0)r.reverse();c2.push(...(r))}
junctions.push({id:'j'+junctions.length,x:a.c,z:b.c,poly:[...q,...c2],roundabout:false,signal:null,control:'signal',name:a.n+' × '+b.n})}
// polygon ordering above goes corner(+,+),(+,-),(-,-),(-,+): sort by angle to be safe
for(const j of junctions)j.poly.sort((p,q)=>Math.atan2(p[1]-j.z,p[0]-j.x)-Math.atan2(q[1]-j.z,q[0]-j.x));
const seg=(road,pts)=>{roads.push({id:'r'+roads.length,name:road.n,cls:road.med?'primary':'residential',oneway:false,bridge:false,width:road.w,speed:50,divided:!!road.med,sidewalk:[road.sw,road.sw],pts});
const[a,b]=pts,l=Math.hypot(b[0]-a[0],b[1]-a[1]),d=[(b[0]-a[0])/l,(b[1]-a[1])/l],r=[-d[1],d[0]],P=(s,o)=>[a[0]+d[0]*s+r[0]*o,a[1]+d[1]*s+r[1]*o];
if(road.med){medians.push({poly:[P(3,-1),P(l-3,-1),P(l-3,1),P(3,1)]});for(const o of[-6,6])markings.push({type:'2.1',pts:[P(4,o),P(l-4,o)],color:'white',dash:[2,4]});for(const o of[-3.7,-9,3.7,9])for(let s=12;s<l;s+=l-24)markings.push({type:'arrow',x:P(s,o)[0],z:P(s,o)[1],yaw:Math.atan2(-d[0],-d[1])+(o<0?Math.PI:0),arrows:Math.abs(o)<5?['left']:['through','right'],color:'white'})}
else markings.push({type:road.w>10?'1.2':'1.1',pts:[P(4,0),P(l-4,0)],color:'yellow',dash:road.w>10?null:[2,4]});
for(const e of[1.2,l-4.2]){const h=road.w/2-.3;markings.push({type:'zebra',poly:[P(e,-h),P(e+3,-h),P(e+3,h),P(e,h)],color:'white'})}
markings.push({type:'stop',pts:[P(l-5.4,road.med?1.2:.2),P(l-5.4,road.w/2-.2)],color:'white'},{type:'stop',pts:[P(5.4,road.med?-1.2:-.2),P(5.4,-road.w/2+.2)],color:'white'});
for(const sd of[-1,1]){const o=sd*(road.w/2);const yaw=Math.atan2(sd*r[0],sd*r[1]);for(let s=14;s<l-8;s+=road.med?28:22)lamps.push([...P(s,o+sd*.7),yaw]);if(road.sw>3)for(let s=9;s<l-6;s+=11)trees.push([...P(s,o+sd*1.2),.8+R()*.5]);
let s=6;const base=o+sd*road.sw;while(s<l-9){const tower=road.med&&R()<.12;const w=tower?26:3.6+R()*1.4+(R()<.15?3:0);if(s+w>l-6)break;const dep=tower?24:12+R()*6,h=tower?40+R()*60:3.6*(2+Math.floor(R()*4))+.6;const c=P(s+w/2,base);buildings.push({poly:[P(s,base),P(s+w,base),P(s+w,base+sd*dep),P(s,base+sd*dep)],h,kind:tower?(R()<.5?'office':'apartment'):'shophouse',front:[c[0],c[1],Math.atan2(sd*r[0],sd*r[1]),w]});s+=w+(R()<.06?3:0)}}};
for(const a of X){const cs=[-ez,...Z.map(z=>z.c),ez];for(let i=0;i+1<cs.length;i++){const t0=i?Z[i-1].w/2+rad:0,t1=i<nz?Z[i].w/2+rad:0;seg(a,[[a.c,cs[i]+t0],[a.c,cs[i+1]-t1]])}}
for(const b of Z){const cs=[-ex,...X.map(z=>z.c),ex];for(let i=0;i+1<cs.length;i++){const t0=i?X[i-1].w/2+rad:0,t1=i<nx?X[i].w/2+rad:0;seg(b,[[cs[i]+t0,b.c],[cs[i+1]-t1,b.c]])}}
for(const j of junctions)signs.push({code:'P.102',x:j.x+14,z:j.z+9,yaw:0});
const fin={id:'synth',name:'Synthetic',nameVi:'Thử nghiệm',origin:{lat:10.77,lon:106.69},bounds:[-ex-40,-ez-40,ex+40,ez+40],attribution:'',roads,lanes:[],junctions,crossings,medians,markings,buildings,parks:[{poly:[[X[0].c+30,Z[0].c+30],[X[1].c-40,Z[0].c+30],[X[1].c-40,Z[1].c-32],[X[0].c+30,Z[1].c-32]]}],water,trees,lamps,signs,pois:[],railways:[],spawns:[{id:'a',name:'Avenue',x:3.7,z:50,yaw:0},{id:'b',name:'Alley',x:X[0].c+2,z:50,yaw:0},{id:'c',name:'Cross',x:-60,z:3.5,yaw:-Math.PI/2}]};
return fin}

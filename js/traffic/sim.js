// Structure-of-arrays traffic simulation, fixed 30 Hz. No THREE, no DOM. Slot 0 = player.
export const K={car:0,moto:1,bus:2,truck:3,ped:4,ambulance:5,bicycle:6,taxi:7,prop:8,train:9};
export const KN=['car','moto','bus','truck','ped','ambulance','bicycle','car','prop','train'];
export const MAX=448;
//            car  moto bus  truck ped  amb  bici taxi prop train
const P_A  =[1.7 ,2.3 ,1.0 ,1.0 ,1.5 ,2.2 ,1.0 ,1.7 ,1   ,.4 ];
const P_B  =[2.4 ,3.0 ,2.0 ,2.0 ,2   ,3.0 ,2.0 ,2.4 ,1   ,.6 ];
const P_T  =[1.1 ,.55 ,1.5 ,1.5 ,.5  ,.8  ,.7  ,1.1 ,1   ,1  ];
const P_S0 =[1.5 ,.45 ,1.8 ,1.8 ,.4  ,1.4 ,.5  ,1.5 ,1   ,1  ];
const P_V  =[11.5,10.2,9.5 ,9.5 ,1.2 ,15  ,4.2 ,11.5,0   ,14 ];
const P_M  =[.22 ,.09 ,.28 ,.28 ,.15 ,.22 ,.1  ,.22 ,.05 ,.3 ];
export const DIM=[[.9,2.2,1.5],[.36,.95,1.65],[1.24,5.2,3.1],[1.05,3.1,2.8],[.24,.2,1.68],[1.0,2.75,2.4],[.3,.88,1.65],[.9,2.25,1.55],[.05,.5,1],[1.45,9.5,3.8]];
const SD=[-8,0,3,6.5,11,17,25,36,50],NS=SD.length,TAU=Math.PI*2;
const isBike=k=>k===1||k===6;
export const F={SCRIPT:1,PARK:2,BACK:4,NOSIG:8,SIREN:16,PSTOP:32,GHOST:64,FREEZE:128,WALK2D:256,SWERVE:512,PATHEND_STOP:1024,DOOR:2048,JOIN:4096};
export class Sim{
constructor(net,signals,o={}){this.net=net;this.sig=signals;this.dt=1/30;this.seed(o.seed??12345);this.chaos=o.chaos??.35;this.Rmin=60;this.Rmax=185;this.time=0;this.tick=0;
 const f=()=>new Float32Array(MAX),i=()=>new Int32Array(MAX),u=()=>new Uint8Array(MAX);
 for(const k of 'x z yaw px pz pyaw fx fz v acc s lat latT latV pref hw hl h v0 lean plean steer trait stuck wait hornT sigT crash age look lcT phase tx tz pause yawOff red redT'.split(' '))this[k]=f();
 for(const k of 'lane nxt id lead model col col2 cr st ex_ group_ stopT'.split(' '))this[k]=i();
 for(const k of 'alive kind sigl brake why commit'.split(' '))this[k]=u();this.flags=new Uint16Array(MAX);this.data=new Array(MAX).fill(null);
 this.live=new Int32Array(MAX);this.n=0;this.uid=1;this.freeL=[];for(let k=MAX-1;k>0;k--)this.freeL.push(k);
 this.HN=2048;this.hh=new Int32Array(this.HN).fill(-1);this.hn=i();this.hc=i();this.CS=14;
 this.lh=new Int32Array(net.L.length+256);this.ln=i();
 this.PX=new Float64Array(NS);this.PZ=new Float64Array(NS);this.PF=new Float64Array(NS);this.PG=new Float64Array(NS);
 const m=48;this.Nj=new Int32Array(m);for(const k of 'Nds Ndl Ngap Nw Nvl Nvt Next'.split(' '))this[k]=new Float64Array(m);this.nn=0;
 this.o={x:0,z:0,fx:0,fz:0};this.count=new Int32Array(10);this.target=new Int32Array(10);this.zones=[];this.events=[];this.sirens=[];this.variants=DIM.map(d=>[{hw:d[0],hl:d[1],h:d[2]}]);
 this.view={x:0,z:0,fx:0,fz:-1,on:false,cos:.5};this.stats={spawned:0,despawned:0,done:0,forced:0,red:0,redMoto:0};this.player=null;this._samples();this.sx=1e9;this.sz=1e9;this.act=new Int32Array(Math.max(1,this.sl.length));this.actN=0;this.actP=new Int32Array(Math.max(1,this.sl.length));this.actPN=0;this.density=.6;this._pl={l:-1,s:0}}
seed(a){this.rs=a>>>0||1}
rnd(){let t=this.rs=(this.rs+0x6D2B79F5)>>>0;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296}
_samples(){const sl=[],ss=[],sx=[],sz=[];for(const l of this.net.L){if(l.junction||l.temp||l.isRev||l.len<12)continue;for(let s=5;s<l.len-4;s+=10){const k=Math.min(l.n-1,Math.round(s/l.step));sl.push(l.i);ss.push(s);sx.push(l.X[k]);sz.push(l.Z[k])}}this.sl=Int32Array.from(sl);this.ss=Float32Array.from(ss);this.sX=Float32Array.from(sx);this.sZ=Float32Array.from(sz)}
_active(){const x=this.x[0],z=this.z[0];if(Math.abs(x-this.sx)+Math.abs(z-this.sz)<18)return;this.sx=x;this.sz=z;let n=0,p=0,mw=0;const R2=this.Rmax*this.Rmax;for(let i=0;i<this.sl.length;i++){const dx=this.sX[i]-x,dz=this.sZ[i]-z,d=dx*dx+dz*dz;if(d<R2){this.act[n++]=i;const l=this.net.L[this.sl[i]];if(l.noBike)mw++;if(l.right<0&&!l.noBike&&l.side>.9&&d<16900)this.actP[p++]=i}}this.actN=n;this.actPN=p;this.moway=n?mw/n:0}
// ---------------------------------------------------------------- lifecycle
alloc(kind){if(!this.freeL.length)return-1;const i=this.freeL.pop();this.alive[i]=1;this.kind[i]=kind;this.id[i]=this.uid++;this.flags[i]=0;this.data[i]=null;for(const k of ['v','acc','s','lat','latT','latV','pref','lean','plean','steer','stuck','wait','hornT','sigT','crash','age','lcT','pause','yawOff','red','stopT','look'])this[k][i]=0;this.lane[i]=-1;this.nxt[i]=-1;this.lead[i]=-1;this.cr[i]=-1;this.st[i]=0;this.sigl[i]=0;this.brake[i]=0;this.why[i]=0;this.commit[i]=0;
 const V=this.variants[kind],m=(this.rnd()*V.length)|0;this.model[i]=m;this.hw[i]=V[m].hw;this.hl[i]=V[m].hl;this.h[i]=V[m].h||DIM[kind][2];this.trait[i]=this.rnd();this.col[i]=(this.rnd()*65536)|0;this.col2[i]=(this.rnd()*65536)|0;this.phase[i]=this.rnd()*TAU;this.v0[i]=P_V[kind]*(.82+this.rnd()*.4);this.live[this.n++]=i;this.count[kind]++;this.stats.spawned++;return i}
kill(i){if(!i||!this.alive[i])return;this.alive[i]=0;this.count[this.kind[i]]--;if(!(this.flags[i]&F.SCRIPT))this.stats.despawned++;const l=this.lane[i];if(l>=0&&this.net.L[l]?.temp){let u=0;for(let q=0;q<this.n;q++){const j=this.live[q];if(j!==i&&this.alive[j]&&this.lane[j]===l)u=1}if(!u)this.net.free(l)}for(let q=0;q<this.n;q++)if(this.live[q]===i){this.live[q]=this.live[--this.n];break}this.freeL.push(i);const k=this.sirens.indexOf(i);if(k>=0){this.sirens.splice(k,1);this.events.push({type:'siren',on:false,id:this.id[i],i})}}
spawn(kind,li,s,lat,v=0){const i=this.alloc(kind);if(i<0)return-1;const l=this.net.L[li];this.lane[i]=li;this.s[i]=s;this.lat[i]=this.latT[i]=lat||0;this.pref[i]=lat||0;this.v[i]=v;this.nxt[i]=this.pick(l,kind,i);this._pose(i);this.px[i]=this.x[i];this.pz[i]=this.z[i];this.pyaw[i]=this.yaw[i];return i}
_pose(i){const l=this.net.L[this.lane[i]],o=this.net.at(l,this.s[i],this.o);const lat=this.lat[i];this.x[i]=o.x-o.fz*lat;this.z[i]=o.z+o.fx*lat;const v=this.v[i];let sl=v>.3?this.latV[i]/Math.max(v,1.5):0;sl=sl>.6?.6:sl<-.6?-.6:sl;this.steer[i]+=(sl-this.steer[i])*.25;let y=Math.atan2(-o.fx,-o.fz)-Math.atan(this.steer[i])+this.yawOff[i];if(this.flags[i]&F.BACK)y+=Math.PI;y=y>Math.PI?y-TAU:y<-Math.PI?y+TAU:y;this.yaw[i]=y;this.fx[i]=-Math.sin(y);this.fz[i]=-Math.cos(y)}
pick(l,kind,i){const N=this.net.nextOf(l);if(!N.length)return-1;if(N.length===1)return N[0];let w=0;const L=this.net.L;const W=q=>{const c=L[q],t=c.turn||'through';let k=t==='through'?1:t==='uturn'?.015:.36;if((kind===2||kind===3)&&t!=='through')k*=.3;const e0=c.next.length?L[c.next[0]]:c;if(isBike(kind)&&(c.noBike||e0.noBike))k*=1e-5;if(isBike(kind)||kind===4){if(c.kind==='car')k*=.3}else if(c.kind==='moto')k*=.001;const e=c.next.length?L[c.next[0]]:c;if(!c.next.length&&c.junction)k*=.05;if(e.speed<9&&l.speed>10)k*=.6;if(!isBike(kind)&&kind!==4&&e.kind==='moto')k*=.001;return k};
 for(const q of N)w+=W(q);let r=this.rnd()*w;for(const q of N){r-=W(q);if(r<=0)return q}return N[N.length-1]}
nearestLane(x,z,fx,fz,maxd=14){let b=-1,bd=maxd,bs=0;const L=this.net.L;for(let q=0;q<this.actN;q++){const k=this.act[q],dx=this.sX[k]-x,dz=this.sZ[k]-z;if(dx*dx+dz*dz>400)continue;const l=L[this.sl[k]];if(l.temp)continue;const p=this.net.project(l,x,z,this.ss[k],6);const i=p.i;const al=l.FX[i]*fx+l.FZ[i]*fz;const d=Math.abs(p.lat)+(p.d>Math.abs(p.lat)+2?6:0)+(1-al)*4;if(d<bd){bd=d;b=l.i;bs=p.s}}this._pl.l=b;this._pl.s=bs;return b}
kerbLane(x,z){let b=-1,bd=30,bs=0;const L=this.net.L;for(let q=0;q<this.actPN;q++){const k=this.actP[q],dx=this.sX[k]-x,dz=this.sZ[k]-z;if(dx*dx+dz*dz>300)continue;const l=L[this.sl[k]];const p=this.net.project(l,x,z,this.ss[k],6);const d=Math.abs(p.lat-l.latR-.9)+Math.max(0,p.d-Math.abs(p.lat)-1);if(d<bd){bd=d;b=l.i;bs=p.s}}this._pl.l=b;this._pl.s=bs;return b}
visible(x,z,pad=0){const V=this.view;const dx=x-V.x,dz=z-V.z,d=Math.sqrt(dx*dx+dz*dz);if(d<12+pad)return true;return V.on&&d<170&&(dx*V.fx+dz*V.fz)>d*V.cos}
free(x,z,r){for(let q=0;q<this.n;q++){const j=this.live[q],dx=this.x[j]-x,dz=this.z[j]-z;const R=r+this.hl[j];if(dx*dx+dz*dz<R*R)return false}if(this.alive[0]){const dx=this.x[0]-x,dz=this.z[0]-z;if(dx*dx+dz*dz<(r+6)*(r+6))return false}return true}
inZone(x,z){for(const Z of this.zones){const dx=Z.x-x,dz=Z.z-z;if(dx*dx+dz*dz<Z.r*Z.r)return Z}return null}
_trySpawn(kind,near){const ped=kind===4;const n=ped?this.actPN:this.actN;if(!n)return-1;const k=(ped?this.actP:this.act)[(this.rnd()*n)|0],l=this.net.L[this.sl[k]];const x=this.sX[k],z=this.sZ[k],dx=x-this.x[0],dz=z-this.z[0],d=Math.hypot(dx,dz);
 const lo=ped?18:near?16:this.Rmin;if(d<lo)return-1;if(!near&&this.visible(x,z))return-1;const V=this.view;let w=Math.min(1,(ped?45:75)/d);if(!ped)w*=w;if((dx*V.fx+dz*V.fz)<-.3*d)w*=.35;
 if(!ped){w*=l.nl>=2?1:l.speed>10?.55:.28;const b=isBike(kind);if(b&&l.noBike||kind===6&&l.speed>14)return-1; /* a pushbike at 12 km/h on a 60 road holds up the whole district */const sd=Math.abs(dz*this.fx[0]-dx*this.fz[0]);if(sd>24&&d>45)w*=.45;if(b)w*=l.kind==='car'?.12:l.right<0?1:.6;else{if(l.kind==='moto')return-1;if((kind===2||kind===3)&&(l.w<3||l.speed<10.5||l.nl<2&&l.roadW<7))return-1;if(!b&&l.right<0&&l.nl>1)w*=.5;if(l.w<2.6)return-1}}
 if(this.rnd()>w||this.inZone(x,z))return-1;if(!this.free(x,z,ped?1.2:isBike(kind)?1.6:DIM[kind][1]+3))return-1;
 if(ped){const lat=l.latR+.5+this.rnd()*Math.min(2.2,Math.max(.2,l.side-1));const i=this.spawn(4,l.i,this.ss[k],lat,1.1);if(i>=0){this.st[i]=0;this.sigl[i]=0;this.data[i]={dir:this.rnd()<.5?1:-1};this.v0[i]=.95+this.rnd()*.55;this.stopT[i]=60+((this.rnd()*400)|0)}return i}
 let lat=0,li=l.i,ch=0;if(isBike(kind)){const r=this.rnd();lat=(this.rnd()-.5)*Math.max(0,l.w-.9);if(r<this.chaos*.05&&l.right<0&&!l.junction&&(!l.oneway||r<.01)){li=this.net.reverse(l.i);const R=this.net.L[li];lat=-(R.latL-.55);ch=1}else if(r>1-this.chaos*.035&&l.right<0&&l.side>1.9){lat=l.latR+.9;ch=2}}
 const s=ch===1?l.len-this.ss[k]:this.ss[k];const i=this.spawn(kind,li,s,lat,Math.min(l.speed,this.v0[0]||8)*.7);if(i<0)return-1;this.st[i]=ch;
 if(isBike(kind)){this.pref[i]=.55+Math.pow(this.rnd(),1.3)*4.2;if(kind===6)this.pref[i]=.5+this.rnd()*.5}else this.v[i]=Math.min(l.speed*.7,8);if(ch!==1)this.v[i]=Math.min(this.v[i],Math.sqrt(3.2*Math.max(0,l.stopS-this.s[i]-this.hl[i]-1)));return i}
setDensity(d){this.density=d;const t=this.target;const f=Math.max(0,d)/.75;t[1]=Math.round(134*f);t[6]=Math.round(6*f);t[0]=Math.round(28*f);t[7]=Math.round(8*f);t[2]=Math.round(4*f);t[3]=Math.round(5*f);t[4]=Math.round(40*f);if(d>0){t[2]=Math.max(1,t[2]);t[3]=Math.max(1,t[3])}
 // scale to the lane metres available around the player (small alleys / map edge)
 const cap=Math.max(.12,Math.min(1,this.actN/110));if(this.moway>.5){t[0]=Math.round(t[0]*1.5);t[3]*=3;t[1]=t[4]=t[6]=0}if(cap<1)for(const k of [0,1,2,3,6,7])t[k]=Math.round(t[k]*cap)}
populate(near=false,tries=5){this._active();this.setDensity(this.density);const c=this.count,t=this.target;for(let q=0;q<tries;q++){let b=-1,bv=0;for(const k of [1,0,4,7,3,2,6]){const d=(t[k]-(c[k]-(this.scr?.[k]||0)))/Math.max(1,t[k])*(.6+this.rnd()*.8);if(t[k]>c[k]&&d>bv){bv=d;b=k}}if(b<0)return;this._trySpawn(b,near)}}
prewarm(){for(let k=0;k<900;k++)this.populate(true,6)}
clear(r=1e9,x=this.x[0],z=this.z[0],all=false){for(let q=this.n-1;q>=0;q--){const i=this.live[q];if(!all&&(this.flags[i]&F.SCRIPT))continue;const dx=this.x[i]-x,dz=this.z[i]-z;if(dx*dx+dz*dz<r*r)this.kill(i)}}
setPlayer(p){if(!p){this.alive[0]=0;return}const fx=-Math.sin(p.yaw),fz=-Math.cos(p.yaw);const jump=!this.alive[0]||Math.abs(p.x-this.x[0])+Math.abs(p.z-this.z[0])>25;this.alive[0]=1;this.kind[0]=0;this.x[0]=p.x;this.z[0]=p.z;this.yaw[0]=p.yaw;const v=p.speed||0;this.v[0]=v;this.fx[0]=fx;this.fz[0]=fz;this.hw[0]=p.hw||.9;this.hl[0]=p.hl||2.2;this.sigl[0]=p.signal==='left'?1:p.signal==='right'?2:p.signal==='hazard'?3:0;if(jump){this._active();this.lane[0]=-2}}
_playerLane(){if(!this.alive[0])return;const L=this.net.L,x=this.x[0],z=this.z[0];let l=this.lane[0]>=0?L[this.lane[0]]:null;if(l){const p=this.net.project(l,x,z,this.s[0],6);const i=p.i,al=l.FX[i]*this.fx[0]+l.FZ[i]*this.fz[0];if(p.s>=l.len-.05&&l.next.length){let b=-1,bd=1e9,bs=0,bl=0;for(const q of l.next){const p2=this.net.project(L[q],x,z),o=L[q],al2=o.FX[p2.i]*this.fx[0]+o.FZ[p2.i]*this.fz[0],d=p2.d+(1-al2)*5;if(d<bd){bd=d;b=q;bs=p2.s;bl=p2.lat}}this.lane[0]=b;this.s[0]=bs;this.lat[0]=bl}else if(Math.abs(p.lat)<l.w*.55&&p.d<4&&al>.4){this.s[0]=p.s;this.lat[0]=p.lat}else l=null}
 if(!l&&(this.tick%5===0||this.lane[0]===-2)){const b=this.nearestLane(x,z,this.fx[0],this.fz[0],9);this.lane[0]=b;if(b>=0){this.s[0]=this._pl.s;this.lat[0]=this.net.project(L[b],x,z,this.s[0]).lat}}this.nxt[0]=-1}
// ---------------------------------------------------------------- spatial hash
_hash(){const h=this.hh;h.fill(-1);const C=this.CS;const put=i=>{const a=Math.floor(this.x[i]/C),b=Math.floor(this.z[i]/C);const c=(a+512)*1024+(b+512);this.hc[i]=c;const k=((c*2654435761)>>>0)%this.HN;this.hn[i]=h[k];h[k]=i};
 for(let q=0;q<this.n;q++)put(this.live[q]);if(this.alive[0])put(0);
 if(this.lh.length<this.net.L.length)this.lh=new Int32Array(this.net.L.length+256);this.lh.fill(-1);for(let q=0;q<this.n;q++){const i=this.live[q],l=this.lane[i];if(l>=0&&this.kind[i]!==4){this.ln[i]=this.lh[l];this.lh[l]=i}}if(this.alive[0]&&this.lane[0]>=0){this.ln[0]=this.lh[this.lane[0]];this.lh[this.lane[0]]=0}}
query(x,z,r,out){let n=0;const C=this.CS,R=r+6;for(let a=Math.floor((x-R)/C);a<=Math.floor((x+R)/C);a++)for(let b=Math.floor((z-R)/C);b<=Math.floor((z+R)/C);b++){const c=(a+512)*1024+(b+512);for(let j=this.hh[((c*2654435761)>>>0)%this.HN];j>=0;j=this.hn[j]){if(this.hc[j]!==c||!this.alive[j]||j===0)continue;const dx=this.x[j]-x,dz=this.z[j]-z,q=r+this.hl[j];if(dx*dx+dz*dz<q*q)out[n++]=j}}return n}
_ahead(i,d){ // sample path point at distance d ahead → this.o
 let l=this.net.L[this.lane[i]],s=this.s[i]+d,g=0,nx=this.nxt[i];while(s>l.len&&g<4){const n=g===0?nx:l.next.length?l.next[0]:-1;if(n<0)break;s-=l.len;l=this.net.L[n];g++}return this.net.at(l,s,this.o)}
_gather(i,look){const PX=this.PX,PZ=this.PZ,PF=this.PF,PG=this.PG,o=this.o;let ns=2;for(let k=0;k<NS;k++){this._ahead(i,SD[k]);PX[k]=o.x;PZ[k]=o.z;PF[k]=o.fx;PG[k]=o.fz;ns=k+1;if(SD[k]>=look)break}
 this.nn=0;const far=SD[ns-1],mx=(PX[0]+PX[ns-1])/2,mz=(PZ[0]+PZ[ns-1])/2,R=far*.5+8,C=this.CS;const a0=Math.floor((Math.min(PX[0],PX[ns-1],PX[ns>>1])-7)/C),a1=Math.floor((Math.max(PX[0],PX[ns-1],PX[ns>>1])+7)/C),b0=Math.floor((Math.min(PZ[0],PZ[ns-1],PZ[ns>>1])-7)/C),b1=Math.floor((Math.max(PZ[0],PZ[ns-1],PZ[ns>>1])+7)/C);
 const li=this.lane[i],y=this.alive;for(let a=a0;a<=a1;a++)for(let b=b0;b<=b1;b++){const c=(a+512)*1024+(b+512);for(let j=this.hh[((c*2654435761)>>>0)%this.HN];j>=0;j=this.hn[j]){if(this.hc[j]!==c||j===i||!y[j]||this.nn>=48)continue;
  const x=this.x[j],z=this.z[j];let ds,dl,fx,fz;
  if(this.lane[j]===li&&j!==0&&this.kind[j]!==4&&!(this.flags[j]&F.WALK2D)){ds=this.s[j]-this.s[i];dl=this.lat[j];const k=ds<1?1:ds<5?2:ds<9?3:ds<14?4:Math.min(5,ns-1);fx=PF[Math.min(k,ns-1)];fz=PG[Math.min(k,ns-1)];if(ds<-9||ds>far+4)continue}
  else{let bd=1e9;for(let k=0;k<ns-1;k++){const ax=PX[k],az=PZ[k];let ux=PX[k+1]-ax,uz=PZ[k+1]-az;const len=Math.sqrt(ux*ux+uz*uz)||1;ux/=len;uz/=len;const qx=x-ax,qz=z-az;let t=qx*ux+qz*uz;const lt=qz*ux-qx*uz;let e=0;if(t<0){if(k===0)e=-t;else{e=-t}}else if(t>len)e=t-len;const d=Math.abs(lt)+e*1.5;if(d<bd){bd=d;ds=SD[k]+Math.max(k===0?-6:0,Math.min(len+(k===ns-2?4:0),t))*(SD[k+1]-SD[k])/len;dl=lt;fx=ux;fz=uz}}if(bd>9)continue}
  const cs=this.fx[j]*fx+this.fz[j]*fz,sn=this.fz[j]*fx-this.fx[j]*fz;const ac=Math.abs(cs),as=Math.abs(sn);const n=this.nn++;this.Nj[n]=j;this.Nds[n]=ds;this.Ndl[n]=dl;const ext=this.hl[j]*ac+this.hw[j]*as;this.Next[n]=ext;this.Ngap[n]=ds-this.hl[i]-ext;this.Nw[n]=this.hw[j]*ac+this.hl[j]*as;const vj=(this.flags[j]&F.BACK)?-this.v[j]:this.v[j];this.Nvl[n]=vj*cs;this.Nvt[n]=vj*sn+(Math.abs(cs)>.7&&j&&this.kind[j]!==4?0:0)}}
 return this.nn}
_groupState(c,l){const g=c?.group??l.group;return g==null||!this.sig?null:this.sig.has&&!this.sig.has(g)?null:this.sig.state(g)}
// may agent i enter connector C now?
_prio(i,j){const a=this.stuck[i]|0,b=this.stuck[j]|0;if(a>7&&b>7&&this.lane[i]!==this.lane[j]&&this.lane[i]>=0&&this.lane[j]>=0)return this.lane[i]<this.lane[j]; /* whole streams take turns: ranking single vehicles by waiting time can close a circle that never opens */
 return a===b?i<j:a>b}
_gapOk(i,C,imp){const L=this.net.L,b=isBike(this.kind[i]);const tg=(b?1.5:2.9)*(1-imp*.65);for(const y of C.yields){const Y=L[y.l];for(let j=this.lh[y.l];j>=0;j=this.ln[j]){if(j===i)continue;const d=y.sL-this.s[j]+this.hl[j]+1.2;if(d>0&&(this.v[j]>.6||d<this.hl[j]*2+3)&&!(this.stuck[j]>5&&imp>.5)){if(d/Math.max(this.v[j],1.5)<tg+1)return false}}
  for(const p of Y.prev){const P=L[p];const st=this._groupState(Y,P);for(let j=this.lh[p];j>=0;j=this.ln[j]){if(j===i)continue;if(j===0){const sg=this.sigl[0];if(Y.turn==='left'&&sg!==1||Y.turn==='right'&&sg!==2||(Y.turn==='through'||!Y.turn)&&(sg===1||sg===2))continue}else if(this.nxt[j]!==y.l)continue;if(st&&st.color==='red'&&this.s[j]<P.stopS+1)continue;const d=P.len-this.s[j]+y.sL,v=this.v[j];if(v<.8&&d>7)continue;if(this.why[j]===2&&v<1.2)continue;if(d/Math.max(v,2)<tg)return false}}}return true}
_boxBusy(i,C){const b=isBike(this.kind[i]);for(const y of C.conf)for(let j=this.lh[y.l];j>=0;j=this.ln[j]){if(j===i||j===0)continue;const bj=isBike(this.kind[j]);if(b&&bj)continue;const d=y.sL-this.s[j]+this.hl[j]+1.4;if(d<=0)continue;const v=this.v[j],ta=(y.sC+2)/Math.max(3,this.v[i]+1.5);if(d/Math.max(v,.4)>ta*(b?1.1:.8)&&d<(bj?5:14))return true}return false}
_exitFull(i,C){if(!C.next.length)return false;const E=this.net.L[C.next[0]],need=this.hl[i]*2+1.6;for(let j=this.lh[E.i];j>=0;j=this.ln[j]){if(j===i)continue;if(this.v[j]<1.2&&this.s[j]-this.hl[j]<need&&!(isBike(this.kind[j])&&Math.abs(this.lat[j])>1.3))return true}let m=0;for(let j=this.lh[C.i];j>=0;j=this.ln[j])if(j!==i&&this.v[j]<.8&&!isBike(this.kind[j])&&this.s[j]>C.len*.4)m=1;return m===1}
// ---------------------------------------------------------------- main step
step(){this.time+=this.dt;this.tick++;const dt=this.dt;this._active();this._playerLane();this._hash();
 for(let q=this.n-1;q>=0;q--){const i=this.live[q];this.px[i]=this.x[i];this.pz[i]=this.z[i];this.pyaw[i]=this.yaw[i];this.plean[i]=this.lean[i];this.age[i]+=dt;if(this.hornT[i]>0)this.hornT[i]-=dt;
  if(this.crash[i]>0){this._crashed(i,dt);continue}const k=this.kind[i];if(k===8){this._prop(i);continue}if(k===9){this.v[i]=this.data[i]?.speed??12;this.s[i]+=this.v[i]*dt;if(this.s[i]>this.net.L[this.lane[i]].len){this.kill(i);continue}if(this.s[i]>=0)this._pose(i);continue}if(k===4)this._ped(i,dt);else this._veh(i,dt)}
 this._despawn();if(this.tick%3===0)this.populate(false,16)}
_crashed(i,dt){this.v[i]=Math.max(0,this.v[i]-9*dt);this.crash[i]-=dt;const b=isBike(this.kind[i])||this.kind[i]===4;if(b){const t=this.crash[i]<1.2?0:1.35*(this.trait[i]<.5?-1:1);this.lean[i]+=(t-this.lean[i])*Math.min(1,dt*7)}this.x[i]+=this.tx[i]*dt;this.z[i]+=this.tz[i]*dt;const d=Math.exp(-4*dt);this.tx[i]*=d;this.tz[i]*=d;this.brake[i]=1;this.sigl[i]=b?0:3;if(this.crash[i]<=0){this.crash[i]=0;this.sigl[i]=0;if(this.lane[i]>=0){const p=this.net.project(this.net.L[this.lane[i]],this.x[i],this.z[i],this.s[i]);this.s[i]=p.s;this.lat[i]=this.latT[i]=p.lat}}}
_prop(i){const d=this.data[i];if(d?.follow!=null){const p=d.follow;if(!this.alive[p]||this.id[p]!==d.pid){this.kill(i);return}}}
horn(i,why){if(this.hornT[i]>0)return;this.hornT[i]=1.5+this.rnd()*4;this.events.push({type:'horn',i,id:this.id[i],kind:KN[this.kind[i]],why,x:this.x[i],z:this.z[i]})}
_veh(i,dt){const L=this.net.L,k=this.kind[i],bike=isBike(k),fl=this.flags[i];let l=L[this.lane[i]];const v=this.v[i],hl=this.hl[i],hw=this.hw[i];
 if(fl&(F.PARK|F.FREEZE)){this.v[i]=Math.max(0,v-4*dt);this.brake[i]=0;this.acc[i]=0;if(v>0){this.s[i]+=this.v[i]*dt;this._pose(i)}return}
 const a=P_A[k],b=P_B[k],T=P_T[k]*(.8+this.trait[i]*.5);let s0=P_S0[k];const Z=this.zones.length?this.inZone(this.x[i],this.z[i]):null;
 // desired speed
 let v0=Math.min(this.v0[i],l.speed*(bike?.95:1.02)*(.85+this.trait[i]*.25));if(this.st[i]===2)v0=Math.min(v0,3.4);if(fl&F.SCRIPT&&this.data[i]?.speed!=null)v0=this.data[i].speed;const vc=l.vCurve*(bike?1.15:1);if(l.junction||l.temp)v0=Math.min(v0,vc);else v0=Math.min(v0,Math.max(4,vc));
 const rem=l.len-this.s[i];const C=this.nxt[i]>=0?L[this.nxt[i]]:null;if(C&&!(fl&F.SIREN)){const vn=Math.min(C.vCurve*(bike?1.15:1),C.speed*1.05);if(vn<v)v0=Math.min(v0,Math.sqrt(vn*vn+2*1.3*Math.max(0,rem-1)))}
 if(l.nl===1&&l.roadW<6)v0=Math.min(v0,7.5);
 let reason=0,lead=-1;const look=Math.min(50,9+v*(bike?1.9:2.6)+v*v*.12);const nn=this._gather(i,look);
 const imp=Math.min(1,this.stuck[i]/9);let mrg=P_M[k]*(1-imp*.7)+v*(bike?.012:.02);
 let acc=a*(1-Math.pow(v/Math.max(.5,v0),4));if(acc<-b*.9)acc=-b*.9;
 // --- siren behind? give way to the right
 let sir=false;if(this.sirens.length&&!(fl&F.SIREN))for(const e of this.sirens){const dx=this.x[i]-this.x[e],dz=this.z[i]-this.z[e],d=dx*this.fx[e]+dz*this.fz[e],r=Math.abs(-dx*this.fz[e]+dz*this.fx[e]);if(d>0&&d<55&&r<7&&this.fx[i]*this.fx[e]+this.fz[i]*this.fz[e]>.5){sir=true;if(!l.junction)acc=Math.min(acc,a*(1-Math.pow(v/4.5,4)));acc=Math.max(acc,-3)}}
 const ab=2*Math.sqrt(a*b),lat=this.lat[i];let hazard=0;
 for(let n=0;n<nn;n++){const j=this.Nj[n],ds=this.Nds[n];if(ds<=.05)continue;const kj=this.kind[j];if(this.data[j]&&this.data[j].follow===i)continue;let gap=this.Ngap[n];const vt=this.Nvt[n],vl=this.Nvl[n],W=hw+this.Nw[n];let m=mrg;if(kj===4){m=v>4?.55:.35}else if(!bike&&isBike(kj))m*=.8;let rel=this.Ndl[n]-lat;const cross=Math.abs(vt)>.35&&Math.abs(vl)<Math.abs(vt)*1.6;const xh=j!==0&&kj!==8&&(this.fx[i]*this.fx[j]+this.fz[i]*this.fz[j])<.75;if(xh&&this.stuck[i]>(bike||isBike(kj)?2.5:5)&&this._prio(i,j)){if(gap<.6||Math.abs(rel)>W*.5||kj!==4)continue}
  let ov=Math.abs(rel)<W+m;if(gap<0&&ov&&ds<Math.max(.5,hl*.4)&&!cross&&(j<i&&ds<.4))continue;
  if(cross){const ti=Math.max(0,gap)/Math.max(v,1.2);if(ti<4){ // time window in which j occupies my corridor
     const sgn=vt>0?1:-1,u=-rel*sgn;/* distance j still travels to reach my centreline */const av=Math.abs(vt);const t1=(u-W-m)/av,t2=(u+W+m)/av;
     if(t2<=0)ov=false;else if(t1<=0){ov=ti<t2+.15;if(!ov&&gap<1&&Math.abs(rel)<W)ov=true}else{const tx=(gap+hl*2+this.Next[n]*2)/Math.max(v,1.5);ov=t1<ti+.4&&ti<t2+.2;if(!ov&&t1<tx&&t1>ti){ov=kj===4||(j===0)||(kj!==1&&bike)||false}
       if(ov&&kj!==4&&j!==0&&this.stuck[i]>this.stuck[j]+1&&t1>.6)ov=false}
     if(ov&&(fl&F.SIREN))ov=t1<=0}else ov=false;
   if(ov&&kj!==4&&this.stuck[i]>5&&(this.stuck[i]>this.stuck[j]||(this.stuck[i]===this.stuck[j]&&i<j))&&gap>.15)ov=Math.abs(rel)<W*.8&&gap<.5}
  if(!ov)continue;
  if(gap>look)continue;let vl2=cross?0:vl;if(vl2<0)vl2=Math.max(vl2,-3);let g=gap;if(!cross&&vl<-.5&&gap>12)continue;
  if(this.stuck[i]>14&&i<j&&g<.3&&j!==0&&Math.abs(rel)>W*.55)continue; // squeeze past
  const ss=s0*(1-imp*.5)+Math.max(0,v*T+v*(v-vl2)/ab);let ac;if(g<=.12){ac=v>0?-7:0;if(v<.4&&ds>.2)ac=Math.min(0,-1)}else{const r=ss/g;ac=a*(1-Math.pow(v/Math.max(.5,v0),4)-r*r)}
  if(ac<acc){acc=ac;lead=j;reason=3;hazard=cross?1:0}}
 this.lead[i]=lead;let srcRed=false,heldRed=lead>0&&this.red[lead]>0&&!hazard;
 // --- stop line / yielding
 if(C&&!l.junction&&!l.isRev&&!(fl&F.SIREN)){const dStop=l.stopS-(this.s[i]+(bike?hl*.6:hl));const ex=bike?.3+this.trait[i]*1.6*(1+this.chaos)-.6:-.35-this.trait[i]*2.2;const g=dStop+ex;
  const brk=v*v/(2*b)+8;if(g<brk+6&&(!this.commit[i]||dStop>0&&v<1)){const st=this._groupState(C,l);let stop=false;
   if(st&&!(fl&F.NOSIG)){if(st.color==='red'){const run=bike&&g>-1&&(C.turn==='right'&&this.trait[i]<this.chaos*.22||this.trait[i]<this.chaos*.03)&&this._gapOk(i,C,0);if((g>-(bike?3.2:1)||dStop>-.3)&&!run){stop=true;reason=1;heldRed=srcRed=true}}else if(st.color==='yellow'&&dStop>.1){const need=v*v/(2*Math.max(.3,dStop));if(need<(bike?2.6:3.2)){stop=true;reason=1;heldRed=srcRed=true}}}
   if(!stop&&g<Math.max(4,v*v/5+3)){const im=Math.min(1,this.wait[i]/(bike?5:11));if(C.yields.length&&!this._gapOk(i,C,im)||C.conf&&this.wait[i]<9&&this._boxBusy(i,C)){stop=true;if(reason!==1)reason=2;}else if(this.trait[i]>(bike?.35:.08)&&this.wait[i]<14&&this._exitFull(i,C)){stop=true;reason=2}}
   if(stop){const gg=Math.max(.02,g);const r=(.25+Math.max(0,v*T*.6+v*v/ab))/gg;let ac=g<.12?(v>0?-6:0):a*(1-Math.pow(v/Math.max(.5,v0),4)-r*r);if(ac<acc){acc=ac;if(reason===3)reason=heldRed?1:2}if(v<.6)this.wait[i]+=dt}else if(g<.35)this.commit[i]=1}}
 if(l.junction&&l.yields.length&&!(fl&F.SIREN)){const im=Math.min(1,this.wait[i]/(bike?4:10));let sc=1e9;for(const y of l.yields)if(y.sC>this.s[i]+hl*.6&&y.sC<sc)sc=y.sC;const g=sc-this.s[i]-hl-1.9;if(g>-.6&&g<v*v/(2*b)+3&&!this._gapOk(i,l,im)){const r=(.2+Math.max(0,v*.5+v*v/ab))/Math.max(.05,g);const ac=g<.1?-5:a*(1-r*r);if(ac<acc){acc=ac;reason=2}if(v<.6)this.wait[i]+=dt}}
 if(C&&!C.junction&&C.stopS<30&&C.next.length&&rem<30&&!(fl&(F.SIREN|F.NOSIG))){const st=this._groupState(this.net.L[C.next[0]],C);if(st&&st.color!=='green'){const g=rem+C.stopS-hl-(bike?0:.6);if(g<v*v/(2*b)+8){const r=(.3+Math.max(0,v*T*.5+v*v/ab))/Math.max(.05,g);const ac=g<.12?-6:a*(1-r*r);if(ac<acc){acc=ac;reason=1;heldRed=srcRed=true}}}}
 if(this.rail&&l.rail!=null&&!(fl&F.SCRIPT)){const g=l.rail-this.s[i]-hl-4.5;if(g>-1.5&&g<v*v/(2*b)+10){const r=(.3+Math.max(0,v*.8+v*v/ab))/Math.max(.05,g);const ac=g<.12?-6:a*(1-r*r);if(ac<acc){acc=ac;reason=1;heldRed=srcRed=true}}}
 if(Z&&Z.mode==='hold')acc=Math.min(acc,-3);
 if(fl&F.PSTOP&&this.data[i]?.stopAt!=null){const g=this.data[i].stopAt-this.s[i];const r=(v*v/ab+.1)/Math.max(.05,g);acc=Math.min(acc,g<.1?-6:a*(1-r*r))}
 if(this.stopT[i]>0){this.stopT[i]--;acc=Math.min(acc,-3)}
 acc=acc<-7.5?-7.5:acc;if(heldRed&&v<2){this.redT[i]=reason===1&&lead!==-2&&srcRed?this.tick:Math.max(0,this.redT[lead]-1);this.red[i]=this.tick-this.redT[i]<90?1:0}else this.red[i]=0;this.why[i]=reason;
 let nv=v+acc*dt;if(nv<0)nv=0;if(nv<.05&&acc<=0)nv=0;this.v[i]=nv;this.acc[i]+=(acc-this.acc[i])*.3;this.brake[i]=this.acc[i]<-.7||(nv<.2&&reason)?1:0;
 // stuck clock & horns
 if(nv<.35&&!this.red[i]&&!(fl&F.SCRIPT&&(this.data[i]?.speed===0))){this.stuck[i]+=dt;if(this.stuck[i]>2.5&&this.rnd()<.006*(.4+this.chaos))this.horn(i,lead===0?'player':'jam')}else{this.stuck[i]=Math.max(0,this.stuck[i]-dt*(nv>1.5?6:1));if(nv>1.5)this.wait[i]=0}
 if(lead===0&&acc<-4&&this.v[0]>.5&&v>3)this.horn(i,'cut');else if(lead===0&&nv<1&&this.v[0]<.3&&this.stuck[i]>1.5&&this.rnd()<.02)this.horn(i,'player');else if(bike&&v>5&&this.rnd()<.0006*this.chaos*2)this.horn(i,'pass');
 // --- lateral
 this._lateral(i,l,nn,bike,sir,dt,look,mrg);
 // integrate
 if(C&&!l.junction){const f=this.s[i]+hl-l.stopS;if(f<=0&&f+nv*dt>0){const st=this._groupState(C,l);if(st&&st.color==='red'&&!(fl&(F.SIREN|F.NOSIG))){if(!bike)this.stats.red++}}}
 this.s[i]+=nv*dt;const lv=this.latV[i];let nl=this.lat[i]+lv*dt;this.lat[i]=nl;
 // lane membership
 if(!l.temp&&!l.isRev&&(bike||fl&F.SIREN)&&this.st[i]!==2){if(nl>l.w/2+.1&&l.right>=0){this._shift(i,l,l.right,-1)}else if(nl<-l.w/2-.1&&l.left>=0&&L[l.left].latL>=0)this._shift(i,l,l.left,1);l=L[this.lane[i]]}
 if(this.s[i]>=l.len){let n=this.nxt[i];if(n<0){if(fl&F.PATHEND_STOP){this.s[i]=l.len-.01;this.v[i]=0;this.data[i].speed=0}else{this.stats.done++;this.kill(i);return}}
  else{const o=l;this.s[i]-=l.len;this.lane[i]=n;l=L[n];this.commit[i]=0;this.wait[i]=0;this.nxt[i]=this.pick(l,k,i);if(o.junction&&!l.junction)this.stats.done++;if(bike&&l.junction&&!o.junction){const st=this._groupState(l,o);if(st&&st.color==='red')this.stats.redMoto++}if(this.st[i]===2)this.st[i]=0;const lim=Math.max(.05,l.latR-hw-.1);if(this.lat[i]>lim)this.latT[i]=lim}}
 // indicators
 let sg=0;const c2=this.nxt[i]>=0?L[this.nxt[i]]:null;const td=l.junction?l.turn:c2&&l.len-this.s[i]<32?c2.turn:null;const lazy=bike&&this.trait[i]>1-this.chaos*.9;if(!lazy){if(td==='left'||td==='uturn')sg=1;else if(td==='right')sg=2}if(this.lcT[i]!==0&&!lazy)sg=this.lcT[i]>0?2:1;if(fl&F.SCRIPT&&this.data[i]?.sig!=null)sg=this.data[i].sig;if(sir&&!bike)sg=2;this.sigl[i]=sg;
 // lean
 if(bike){const kap=(l.vCurve<50&&nv>1)?2.4/(l.vCurve*l.vCurve):0;const s=l.turn==='left'||l.turn==='uturn'?1:l.turn==='right'?-1:0;const t=Math.max(-.5,Math.min(.5,s*kap*nv*nv/9.8*1.1-lv*.12*Math.min(1,nv/4)));this.lean[i]+=(t-this.lean[i])*.12}
 this._pose(i);
 // contact with the player
 if(this.alive[0]){const dx=this.x[i]-this.x[0],dz=this.z[i]-this.z[0];if(dx*dx+dz*dz<64&&Math.abs(this.v[i])+Math.abs(this.v[0])>.6)this._touch(i)}}
_shift(i,l,t,sg){const T=this.net.L[t];this.lat[i]+=sg*(l.w+T.w)/2;this.latT[i]+=sg*(l.w+T.w)/2;const p=this.net.project(T,this.x[i],this.z[i],this.s[i]*T.len/l.len,10);this.s[i]=Math.min(p.s,T.len-.01);this.lane[i]=t;this.commit[i]=0;
 const c=this.nxt[i]>=0?this.net.L[this.nxt[i]].turn:null;let n=-1;for(const q of T.next)if(this.net.L[q].turn===c)n=q;this.nxt[i]=n>=0?n:this.pick(T,this.kind[i],i)}
_lateral(i,l,nn,bike,sir,dt,look,mrg){const v=this.v[i],hw=this.hw[i],hl=this.hl[i],lat=this.lat[i],fl=this.flags[i];const per=bike?4:7;
 if((this.tick+i)%per===0){let lo,hi,pref;const imp=this.stuck[i];const opp=!l.divided&&!l.oneway&&l.left<0&&!l.junction;
  if(bike){hi=l.latR-hw-.18;lo=-(l.latL-hw-.15);if(l.isRev){lo=-(l.latL-hw-.2);hi=lo+1.2;pref=lo+.1}else if(this.st[i]===2){lo=l.latR+.5;hi=l.latR+Math.max(.6,l.side-1);pref=l.latR+.9}else{pref=l.latR-this.pref[i];if(l.kind==='car'&&l.nl>1&&!l.junction)pref=l.latR;if(this.red[i]||this.why[i]===1){pref=lat;const g=l.stopS-this.s[i];if(g<9&&g>-1&&!l.junction)pref=lo+(hi-lo)*((this.trait[i]*7.3)%1)}if(this.nxt[i]>=0&&l.len-this.s[i]<45&&!l.junction){const t=this.net.L[this.nxt[i]].turn;if(t==='left')pref=-l.latLm+.8;else if(t==='right')pref=l.latR-.7}if(opp&&imp<30)lo-=v>3||imp>2?1.1:0;if(l.junction){lo=-1.6-l.w*.2;hi=1.6+l.w*.2;pref=Math.max(lo,Math.min(hi,lat*.8))}}if(this.data[i]?.lat!=null){pref=this.data[i].lat;lo=Math.min(lo,pref);hi=Math.max(hi,pref)}}
  else{const f=Math.max(.05,l.w/2-hw-.12);lo=-f;hi=f;pref=(this.trait[i]-.5)*.3;if(this.data[i]?.lat!=null){pref=this.data[i].lat;lo=Math.min(lo,pref);hi=Math.max(hi,pref)}else{if(opp&&imp>3.5)lo-=2.6;else if(!l.junction&&l.right<0&&imp>5)hi+=.4}}
  if(sir&&!l.junction){pref=hi;}const srn=fl&F.SIREN&&!l.junction&&!l.temp;if(srn){hi=Math.max(0,l.latR-hw-.2);lo=-Math.max(0,l.latL-hw-.2)-(opp?2.4:0);pref=lat*.98}
  if(pref<lo)pref=lo;if(pref>hi)pref=hi;const swerve=(fl&F.SWERVE)!==0;if(swerve)pref=lat+(this.rnd()-.5)*3;
  // candidate evaluation
  const cap=bike?6+v*2.2:8+v*2;let best=-1e9,bc=lat;const NC=bike||srn?11:7;for(let c=0;c<NC;c++){let t;switch(c){case 0:t=lat;break;case 1:t=pref;break;case 2:t=lat+.45;break;case 3:t=lat-.45;break;case 4:t=lat+.95;break;case 5:t=lat-.95;break;case 6:t=lat-1.9;break;case 7:t=lat+1.6;break;case 8:t=lat-2.7;break;case 9:t=lat+2.4;break;default:t=lat-1.4}
   if(t<lo){if(c)t=lo}else if(t>hi){if(c)t=hi}let fr=cap,blk=false;for(let n=0;n<nn;n++){const ds=this.Nds[n],gap=this.Ngap[n],vl=this.Nvl[n],vt=this.Nvt[n],W=hw+this.Nw[n]+mrg*.9;const kj=this.kind[this.Nj[n]];const back=ds<0?-ds-hl-this.Next[n]:0;let d0=this.Ndl[n];
     if(ds<=0||gap<.25){ // alongside / just behind
       if(ds<0&&back>.3+Math.max(0,vl-v)*.7)continue;const a=lat<t?lat:t,b2=lat<t?t:lat;if(Math.abs(t-lat)<.02)continue;const cur=Math.abs(d0-lat);if(d0>a-W&&d0<b2+W&&!(Math.abs(d0-t)>cur+.01)){if(ds>-hl-this.Next[n]||(vl>v))blk=true}if(blk)break;continue}
     const tt=Math.min(1.6,gap/Math.max(v,1));d0+=vt*tt;if(Math.abs(d0-t)<W+(kj===4?.35:0)){const d=gap+(vl>0?vl*1.6:vl*2.6);if(d<fr)fr=d}}
   if(blk)continue;let sc=fr-(bike?.55:.9)*Math.abs(t-pref)-(bike?.75:1.4)*Math.abs(t-lat);if(t<-l.latL)sc-=3;if(sc>best+.05){best=sc;bc=t}}
  this.latT[i]=bc;this.look[i]=best;
  // cars: discretionary lane change
  if(!bike&&!l.junction&&!l.temp&&!sir&&this.lcT[i]===0&&!(fl&F.SCRIPT&&!(fl&F.SIREN))&&l.nl>1&&l.len-this.s[i]>28&&this.s[i]>6&&(this.tick+i)%21===0){const slow=this.lead[i]>=0&&this.why[i]===3&&v<this.v0[i]*.65;const keep=this.kind[i]===2;for(const d of [-1,1]){const t=d<0?l.left:l.right;if(t<0||this.net.L[t].kind==='moto')continue;if(!(slow&&this.trait[i]>.25)&&!(d>0&&this.rnd()<.02))continue;if(keep&&d<0&&this.stuck[i]<3)continue;if(this._laneFree(i,l,d,nn,8+v)){this.lcT[i]=d*1.6;break}}}}
 if(this.lcT[i]!==0){const d=this.lcT[i]>0?1:-1;this.lcT[i]-=d*dt;if(this.lcT[i]*d<=0){this.lcT[i]=0;const t=d<0?l.left:l.right;if(t>=0&&this._laneFree(i,l,d,nn,3+v*.6)){this._shift(i,l,t,-d);this.latT[i]=0}}}
 const far=Math.abs(this.lat[i])>l.w*.55&&!bike;let vm=bike?Math.min(1.9,.32*v+(v>.1?.12:0)):Math.min(far?1.3:.8,.2*v);let dv=(this.latT[i]-this.lat[i])*(bike?2.4:1.3);dv=dv>vm?vm:dv<-vm?-vm:dv;this.latV[i]+=(dv-this.latV[i])*(bike?.22:.12);if(v<.05)this.latV[i]=bike&&this.stuck[i]>1.2&&Math.abs(dv)>.1?(this.latT[i]>this.lat[i]?.35:-.35):0}
_laneFree(i,l,d,nn,need){const T=this.net.L[d<0?l.left:l.right];const c=d*(l.w+T.w)/2;for(let n=0;n<nn;n++){const dl=this.Ndl[n]-c;if(Math.abs(dl)>this.hw[i]+this.Nw[n]+.35)continue;const ds=this.Nds[n];if(ds>0){if(this.Ngap[n]<Math.max(2,need*.7-Math.max(0,this.Nvl[n])))return false}else{const back=-ds-this.hl[i]-this.Next[n];if(back<2+Math.max(0,this.Nvl[n]-this.v[i])*1.8+(this.kind[this.Nj[n]]===1?0:1.5))return false}}return true}
// ---------------------------------------------------------------- pedestrians: st 0 walk along kerb, 1 crossing, 2 wait at kerb, 3 free walk to tx,tz then resume
_ped(i,dt){const L=this.net.L,D=this.data[i]||(this.data[i]={dir:1});let vt=this.v0[i];const S=this.st[i];
 if(S===0){const l=L[this.lane[i]];if(!l){this.kill(i);return}this.stopT[i]--;const s=this.s[i]+D.dir*this.v[i]*dt;
  if(D.cool>0)D.cool-=dt;else if((this.tick+i)%10===0){for(const e of l.cross)if(Math.abs(e.s-s)<1.4&&this.rnd()<.45){D.cool=8;const c=e.c,da=Math.hypot(c.a[0]-this.x[i],c.a[1]-this.z[i]),db=Math.hypot(c.b[0]-this.x[i],c.b[1]-this.z[i]);if(Math.min(da,db)>6)continue;const j=(this.rnd()-.5)*Math.max(.4,c.half*1.4);const q=da<db?c.b:c.a;D.gx=q[0]+c.fx*j;D.gz=q[1]+c.fz*j;D.c=c;this.st[i]=2;this.pause[i]=.4+this.rnd();return}
   if(this.stopT[i]<=0){this.stopT[i]=300+((this.rnd()*900)|0);if(this.rnd()<.25+this.chaos*.5&&l.speed<17&&!l.divided&&s>14&&s<l.len-16){const o=this.net.at(l,s,this.o),t=l.latR-l.roadW-1;D.gx=o.x-o.fz*t;D.gz=o.z+o.fx*t;D.c=null;this.st[i]=2;this.pause[i]=.6+this.rnd()*1.5;D.cool=20;return}else if(this.rnd()<.3){this.pause[i]=2+this.rnd()*6}}}
  if(this.pause[i]>0){this.pause[i]-=dt;vt=0}
  if(s<=.2||s>=l.len-.2){ // block corner
   const N=D.dir>0?l.next:l.prev;let t=-1;for(const q of N){const c=L[q];if(c.turn==='right'){const e=(D.dir>0?c.next:c.prev)[0];if(e!=null)t=e}else if(!c.junction&&t<0)t=q}
   let ok=false;if(t>=0){let T=L[t],g=0;while(T.right>=0&&g++<8)T=L[T.right];if(T.side>.9){const ns=D.dir>0?.5:T.len-.5;const o=this.net.at(T,ns,this.o);const la=T.latR+Math.max(.5,Math.min(this.lat[i]-l.latR,T.side-.4));D.gx=o.x-o.fz*la;D.gz=o.z+o.fx*la;D.nl=T.i;D.ns=ns;D.la=la;D.c=null;this.st[i]=3;ok=true}}if(!ok)D.dir=-D.dir;this.s[i]=Math.max(.3,Math.min(l.len-.3,s));return}
  this.s[i]=s;this.v[i]+=(vt-this.v[i])*Math.min(1,dt*5);const o=this.net.at(l,s,this.o);const x=o.x-o.fz*this.lat[i],z=o.z+o.fx*this.lat[i];this._turn(i,o.fx*D.dir,o.fz*D.dir,dt);const k=Math.min(1,dt*4);this.x[i]+=(x-this.x[i])*k+o.fx*D.dir*this.v[i]*dt*(1-k);this.z[i]+=(z-this.z[i])*k+o.fz*D.dir*this.v[i]*dt*(1-k)}
 else{let dx=D.gx-this.x[i],dz=D.gz-this.z[i];const d=Math.hypot(dx,dz)||1e-3;dx/=d;dz/=d;
  if(S===2){this.pause[i]-=dt;vt=0;let go=this.pause[i]<=0;if(go&&D.c&&this.sig?.pedState){const p=this.sig.pedState(D.c);if(p.signal&&!p.walk&&this.trait[i]>this.chaos*.25)go=false}if(go&&this._carNear(i,dx,dz,7,1.3))go=false;if(go)this.st[i]=1;this._turn(i,dx,dz,dt);this.v[i]*=.8}
  else{if(S===1){vt=this.v0[i]*(D.run||1);if((this.tick+i)%3===0){D.hold=this._carNear(i,dx,dz,5.5,.95)&&!D.run&&!(D.ht<0)?1:0}if(D.hold){vt=.05;D.ht=(D.ht||0)+dt;if(D.ht>1.2){const sg=this.trait[i]<.5?1:-1;const q=dx;dx=dx*.35-dz*sg;dz=dz*.35+q*sg;vt=.7;if(D.ht>5){D.ht=-3}}}else if(D.ht>0)D.ht-=dt*.5;else if(D.ht<0)D.ht+=dt}else if(this.free&&S===3){}
   if(D.mid>0&&d<D.mid){vt=0;D.midT=(D.midT||0)+dt;if(D.midT>D.wait)D.mid=0}
   this.v[i]+=(vt-this.v[i])*Math.min(1,dt*6);this.x[i]+=dx*this.v[i]*dt;this.z[i]+=dz*this.v[i]*dt;this._turn(i,dx,dz,dt);
   if(d<.35){if(S===3){this.lane[i]=D.nl;this.s[i]=D.ns;this.lat[i]=D.la;this.st[i]=0}else{const k=this.kerbLane(this.x[i],this.z[i]);if(k<0){this.kill(i);return}const l=L[k];this.lane[i]=k;this.s[i]=Math.max(.5,Math.min(l.len-.5,this._pl.s));this.lat[i]=l.latR+.5+this.rnd()*Math.min(1.8,Math.max(.1,l.side-1));this.st[i]=0;D.cool=12;D.dir=this.rnd()<.5?1:-1}}}}
 this.phase[i]=(this.phase[i]+this.v[i]*dt*4.4)%TAU;if(this.alive[0]&&Math.abs(this.v[0])>.6){const dx=this.x[i]-this.x[0],dz=this.z[i]-this.z[0];if(dx*dx+dz*dz<36)this._touch(i)}}
_turn(i,dx,dz,dt){let t=Math.atan2(-dx,-dz)-this.yaw[i];t=t>Math.PI?t-TAU:t<-Math.PI?t+TAU:t;const m=5*dt;let y=this.yaw[i]+(t>m?m:t<-m?-m:t);this.yaw[i]=y>Math.PI?y-TAU:y<-Math.PI?y+TAU:y;this.fx[i]=-Math.sin(y);this.fz[i]=-Math.cos(y)}
_carNear(i,dx,dz,R,ttc){const x=this.x[i],z=this.z[i],C=this.CS,Q=R+12;for(let a=Math.floor((x-Q)/C);a<=Math.floor((x+Q)/C);a++)for(let b=Math.floor((z-Q)/C);b<=Math.floor((z+Q)/C);b++){const c=(a+512)*1024+(b+512);for(let j=this.hh[((c*2654435761)>>>0)%this.HN];j>=0;j=this.hn[j]){if(this.hc[j]!==c||j===i||!this.alive[j]||this.kind[j]===4)continue;const vj=Math.abs(this.v[j]);const bk=(this.flags[j]&F.BACK||this.v[j]<0)?-1:1;const fx=this.fx[j]*bk,fz=this.fz[j]*bk;const px=x+dx*.7-this.x[j],pz=z+dz*.7-this.z[j];const lo=px*fx+pz*fz-this.hl[j],la=Math.abs(pz*fx-px*fz);if(lo<-this.hl[j]*2-.2)continue;if(la<this.hw[j]+(vj>1.2?.45:.2)&&(vj<1.2?lo<.12:lo<.5||(vj>1.2&&lo<vj*ttc+.6)))return true}}return false}
// ---------------------------------------------------------------- contact with player
static sat(ax,az,afx,afz,ahw,ahl,bx,bz,bfx,bfz,bhw,bhl,out){let best=1e9,nx=0,nz=0;const dx=ax-bx,dz=az-bz;for(let k=0;k<4;k++){const ux=k===0?afx:k===1?-afz:k===2?bfx:-bfz,uz=k===0?afz:k===1?afx:k===2?bfz:bfx;const ra=Math.abs(afx*ux+afz*uz)*ahl+Math.abs(-afz*ux+afx*uz)*ahw,rb=Math.abs(bfx*ux+bfz*uz)*bhl+Math.abs(-bfz*ux+bfx*uz)*bhw;const d=dx*ux+dz*uz,p=ra+rb-Math.abs(d);if(p<=0)return 0;if(p<best){best=p;const s=d<0?-1:1;nx=ux*s;nz=uz*s}}out.nx=nx;out.nz=nz;out.depth=best;return best}
knock(i,nx,nz,rv,depth=0){const light=isBike(this.kind[i])||this.kind[i]===4;if(this.crash[i]>1.5||this.kind[i]>=8)return;if(rv>(light?1.2:2.5)){const p=light?Math.min(7,rv*.8):Math.min(2,rv*.2);this.tx[i]=nx*p;this.tz[i]=nz*p;this.crash[i]=light?9:12;this.v[i]=0}else{if(rv>.3){this.v[i]*=.3;this.stopT[i]=10}
  if(light&&depth>0&&this.lane[i]>=0&&this.kind[i]!==4){const p=this.net.project(this.net.L[this.lane[i]],this.x[i]+nx*depth,this.z[i]+nz*depth,this.s[i]);this.s[i]=Math.max(0,p.s);this.lat[i]=this.latT[i]=p.lat}}} // leaning on us: slide apart, do not freeze in contact
_touch(i){const o=this._so||(this._so={nx:0,nz:0,depth:0});if(!Sim.sat(this.x[0],this.z[0],this.fx[0],this.fz[0],this.hw[0],this.hl[0],this.x[i],this.z[i],this.fx[i],this.fz[i],this.hw[i],this.hl[i],o))return;const bk=this.flags[i]&F.BACK?-1:1;const rv=Math.abs((this.fx[0]*this.v[0]-this.fx[i]*bk*this.v[i])*o.nx+(this.fz[0]*this.v[0]-this.fz[i]*bk*this.v[i])*o.nz);
 this.events.push({type:'hit',i,id:this.id[i],kind:KN[this.kind[i]],speed:rv,x:this.x[i],z:this.z[i]});const light=isBike(this.kind[i])||this.kind[i]===4;if(this.extHit)return;if(rv>(light?1.2:2.5)){const p=light?Math.min(7,rv*.8):Math.min(2,rv*.2);this.tx[i]=-o.nx*p;this.tz[i]=-o.nz*p;this.crash[i]=light?9:12;this.v[i]=0}else{this.v[i]=0;this.stopT[i]=10;if(light&&this.lane[i]>=0){this.x[i]-=o.nx*o.depth;this.z[i]-=o.nz*o.depth;if(this.kind[i]!==4){const p=this.net.project(this.net.L[this.lane[i]],this.x[i],this.z[i],this.s[i]);this.s[i]=Math.max(0,p.s);this.lat[i]=p.lat}}}}
_despawn(){const n=this.n;if(!n)return;for(let q=n-1;q>=0;q--){const i=this.live[q];if((i+this.tick)%8)continue;const f=this.flags[i],dx=this.x[i]-this.x[0],dz=this.z[i]-this.z[0],d=Math.sqrt(dx*dx+dz*dz);if(!(d<1e6)){this.kill(i);continue}if(f&F.SCRIPT){if(d>420&&!(this.data[i]?.keep))this.kill(i);continue}const ped=this.kind[i]===4,R=ped?145:this.Rmax+25;if(d>R+60){this.kill(i);continue}const vis=this.visible(this.x[i],this.z[i]);if(d>R&&!vis){this.kill(i);continue}
  if(this.stuck[i]>26&&!vis||this.stuck[i]>32&&d>75){this.stats.forced++;this.kill(i);continue}if(this.stuck[i]>70&&this.lead[i]!==0&&d>25){this.stats.forced++;this.kill(i);continue}
  if(!vis&&d>(ped?70:95)&&(dx*this.view.fx+dz*this.view.fz)<-.2*d&&this.rnd()<.05)this.kill(i);
  else{const t=this.target[this.kind[i]];if(this.count[this.kind[i]]>t*1.05+2&&!vis)this.kill(i)}}}
}

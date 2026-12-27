// node tools/test_traffic.mjs [map|synth] [--min 5] [--density .75] [--drive]  — traffic simulation soak test
import fs from 'fs';import {performance} from 'perf_hooks';
import {LaneNet} from '../js/traffic/lanes.js';import {Sim,K,F} from '../js/traffic/sim.js';import {Signals} from '../js/traffic/signals.js';import {synthMap} from '../js/traffic/synth.js';
const a=process.argv.slice(2),opt=(k,d)=>{const i=a.indexOf('--'+k);return i<0?d:+a[i+1]};const root=new URL('..',import.meta.url).pathname;
const names=a[0]&&!a[0].startsWith('--')?[a[0]]:['synth',...(fs.existsSync(root+'data/maps')?fs.readdirSync(root+'data/maps').filter(f=>/^[a-z0-9_]+\.json$/.test(f)).map(f=>f.slice(0,-5)):[])];let fail=0;
for(const name of names){let map;try{map=name==='synth'?synthMap():JSON.parse(fs.readFileSync(root+'data/maps/'+name+'.json'))}catch(e){console.log(name,'unreadable',e.message);continue}if(!map.lanes?.length){console.log(name,'no lanes');continue}
 let t0=performance.now();const net=new LaneNet(map);const tl=performance.now()-t0;const sig=new Signals({},map);sig.net=net;const sim=new Sim(net,sig,{seed:7});sim.density=opt('density',.75);
 const sp=map.spawns?.[0]||{x:0,z:0,yaw:0};// busiest junction near the middle
 let J=null;const sj=(map.junctions||[]).filter(j=>j.signal);if(sj.length){sj.sort((p,q)=>Math.hypot(p.x-sp.x,p.z-sp.z)-Math.hypot(q.x-sp.x,q.z-sp.z));J=sj[0]}const cx=J?J.x:sp.x,cz=J?J.z:sp.z;
 const drive=a.includes('--drive');let pl={x:cx+9000,z:cz,yaw:0,speed:0};const P={x:cx,z:cz,yaw:0,speed:0,hw:.9,hl:2.2};
 // passive observer: slot 0 disabled as an obstacle by keeping it 60 m up the hash → use huge offset hw/hl 0
 const obs=()=>{sim.setPlayer(P);if(!drive){sim.hw[0]=0;sim.hl[0]=0;sim.alive[0]=0}};obs();sim.x[0]=cx;sim.z[0]=cz;sim._active();sim.prewarm();
 const steps=Math.round(opt('min',5)*1800);let over=0,ovT=0,maxOv=0,ovAgents=0,agT=0,nan=0,stuckMax=0,sm=0,worst=0,ms=0,sv=0,nv=0,wrong=0;const pairs={},o={nx:0,nz:0,depth:0},out=new Int32Array(500);const winDone=[];let ld=0;let dl=sim.nearestLane(cx,cz,1,0,60),ds=sim._pl.s;
 for(let t=0;t<steps;t++){sig.update(1/30);if(drive&&dl>=0){let l=net.L[dl];ds+=7/30;if(ds>l.len){ds-=l.len;dl=l.next.length?l.next[(t*7)%l.next.length]:dl;l=net.L[dl]}net.at(l,ds,sim.o);P.x=sim.o.x;P.z=sim.o.z;P.yaw=Math.atan2(-sim.o.fx,-sim.o.fz);P.speed=7;obs()}
  const q=performance.now();sim.step();const d=performance.now()-q;ms+=d;if(t>300)worst=Math.max(worst,d);sim.events.length=0;
  if(t%15===0){let any=0;let st=0;for(let k=0;k<sim.n;k++){const i=sim.live[k];if(!Number.isFinite(sim.x[i]+sim.z[i]+sim.yaw[i]+sim.v[i]))nan++;if(sim.kind[i]===4||sim.crash[i]>0)continue;sv+=sim.v[i];nv++;if(sim.stuck[i]>20)st++;agT++;const n=sim.query(sim.x[i],sim.z[i],sim.hl[i],out);let hit=0;for(let w=0;w<n;w++){const j=out[w];if(j===i||sim.kind[j]===4)continue;if(Sim.sat(sim.x[i],sim.z[i],sim.fx[i],sim.fz[i],sim.hw[i],sim.hl[i],sim.x[j],sim.z[j],sim.fx[j],sim.fz[j],sim.hw[j],sim.hl[j],o)&&o.depth>.25){hit=1;maxOv=Math.max(maxOv,o.depth);if(i<j){const jn=net.L[sim.lane[i]].junction||net.L[sim.lane[j]].junction?'J':'R';const kk=[sim.kind[i],sim.kind[j]].sort().join('-')+jn;pairs[kk]=(pairs[kk]||0)+1}}}ovAgents+=hit;any|=hit}
   ovT++;if(any)over++;stuckMax=Math.max(stuckMax,st);sm+=st}
  if(t%1800===1799){winDone.push(sim.stats.done-ld);ld=sim.stats.done}}
 const pc=(ovAgents/agT*100),res={lanes:net.L.length,compileMs:+tl.toFixed(0),agents:sim.n,counts:[...sim.count].join('/'),msStep:+(ms/steps).toFixed(3),worstMs:+worst.toFixed(1),nan,donePerMin:winDone.join(','),meanKmh:+(sv/nv*3.6).toFixed(1),overlapAgentPct:+pc.toFixed(2),maxDepth:+maxOv.toFixed(2),pairs:JSON.stringify(pairs),stuckAvg:+(sm/ovT).toFixed(2),stuckMax,forcedDespawn:sim.stats.forced,carsThroughRed:sim.stats.red,motosThroughRed:sim.stats.redMoto|0};
 const ok=!nan&&pc<5&&sim.stats.red===0&&winDone.at(-1)>winDone[0]*.35&&winDone.every(x=>x>0);if(!ok)fail=1;console.log((ok?'PASS ':'FAIL ')+name,res)}
process.exit(fail);

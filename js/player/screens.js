// Canvas textures for the cockpit: gauge face, tell-tales, centre screen, icon atlas, fallback grain normals.
import * as THREE from 'three';
const FONT='"Segoe UI","Helvetica Neue",Arial,sans-serif',TAU=Math.PI*2;
const cv=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c};
const tex=c=>{const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;return t};
export const CW=1280,CH=496,PX=CW/.366; // cluster face px per metre
export function gaugeFace(){const c=cv(CW,CH),g=c.getContext('2d');g.fillStyle='#07080a';g.fillRect(0,0,CW,CH);
 const gauge=(cx,max,step,minor,lab,unit,red)=>{const x=CW/2+cx*PX,y=CH/2,R=.0615*PX;const gr=g.createRadialGradient(x,y,R*.2,x,y,R);gr.addColorStop(0,'#1b1e23');gr.addColorStop(.75,'#0e1013');gr.addColorStop(1,'#050608');g.fillStyle=gr;g.beginPath();g.arc(x,y,R,0,TAU);g.fill();
  const A=v=>Math.PI-(-Math.PI/6)+v/max*Math.PI*4/3-Math.PI/3; // canvas angle, starts lower-left (210deg)
  const ang=v=>Math.PI*5/6+v/max*Math.PI*4/3;
  if(red){g.strokeStyle='#d3221a';g.lineWidth=9;g.beginPath();g.arc(x,y,R*.93,ang(red),ang(max));g.stroke()}
  for(let v=0;v<=max+1e-6;v+=minor){const mj=Math.abs(v/step-Math.round(v/step))<1e-6,a=ang(v);g.strokeStyle=red&&v>=red?'#ff5a4a':mj?'#fff':'#8d949c';g.lineWidth=mj?5:2.4;g.beginPath();g.moveTo(x+Math.cos(a)*R*.97,y+Math.sin(a)*R*.97);g.lineTo(x+Math.cos(a)*R*(mj?.84:.90),y+Math.sin(a)*R*(mj?.84:.90));g.stroke()}
  g.fillStyle='#f4f6f8';g.textAlign='center';g.textBaseline='middle';g.font=`600 ${max>50?29:36}px ${FONT}`;for(let v=0;v<=max;v+=step){const a=ang(v);g.fillStyle=red&&v>=red?'#ff6a5a':'#f4f6f8';g.fillText(lab(v),x+Math.cos(a)*R*.68,y+Math.sin(a)*R*.68)}
  g.fillStyle='#9aa2ab';g.font=`500 21px ${FONT}`;g.fillText(unit,x,y+R*.52)};
 gauge(-.1165,8,1,.25,v=>v,'×1000 r/min',6.25);gauge(.1165,180,20,5,v=>v,'km/h',0);
 // fine texture + vignette in the middle
 const m=g.createLinearGradient(0,0,0,CH);m.addColorStop(0,'rgba(255,255,255,.05)');m.addColorStop(.5,'rgba(255,255,255,0)');g.fillStyle=m;g.fillRect(CW/2-170,0,340,CH);return tex(c)}
// ---- icons, drawn in a 40x40 box centred on 0,0
const I={
 left(g){g.beginPath();g.moveTo(-18,0);g.lineTo(0,-16);g.lineTo(0,-7);g.lineTo(17,-7);g.lineTo(17,7);g.lineTo(0,7);g.lineTo(0,16);g.closePath();g.fill()},
 right(g){g.save();g.scale(-1,1);I.left(g);g.restore()},
 belt(g){g.beginPath();g.arc(0,-13,5,0,TAU);g.fill();g.beginPath();g.moveTo(-9,16);g.quadraticCurveTo(-11,-4,0,-5);g.quadraticCurveTo(11,-4,9,16);g.closePath();g.stroke();g.beginPath();g.moveTo(8,-6);g.lineTo(-9,14);g.stroke()},
 park(g){g.beginPath();g.arc(0,0,11,0,TAU);g.stroke();for(const s of[-1,1]){g.beginPath();g.arc(0,0,17,s>0?-.8:Math.PI-.8,s>0?.8:Math.PI+.8);g.stroke()}g.font=`700 19px ${FONT}`;g.fillText('P',0,1)},
 low(g){g.beginPath();g.moveTo(2,-12);g.quadraticCurveTo(18,0,2,12);g.closePath();g.stroke();for(let i=0;i<4;i++){g.beginPath();g.moveTo(-3,-9+i*6);g.lineTo(-17,-5+i*6);g.stroke()}},
 high(g){g.beginPath();g.moveTo(2,-12);g.quadraticCurveTo(18,0,2,12);g.closePath();g.fill();for(let i=0;i<4;i++){g.beginPath();g.moveTo(-3,-9+i*6);g.lineTo(-17,-9+i*6);g.stroke()}},
 batt(g){g.strokeRect(-15,-8,30,19);g.fillRect(-11,-12,6,4);g.fillRect(5,-12,6,4);g.font=`700 16px ${FONT}`;g.fillText('–  +',0,2)},
 oil(g){g.beginPath();g.moveTo(-14,-3);g.lineTo(6,-3);g.lineTo(16,-9);g.lineTo(6,9);g.lineTo(-10,9);g.closePath();g.stroke();g.beginPath();g.arc(17,2,2.5,0,TAU);g.fill();g.fillRect(-6,-9,8,3)},
 eng(g){g.beginPath();g.moveTo(-12,-6);g.lineTo(-4,-6);g.lineTo(-4,-10);g.lineTo(5,-10);g.lineTo(5,-6);g.lineTo(9,-6);g.lineTo(13,-1);g.lineTo(17,-1);g.lineTo(17,9);g.lineTo(9,9);g.lineTo(6,12);g.lineTo(-8,12);g.lineTo(-12,7);g.closePath();g.stroke();g.beginPath();g.moveTo(-16,-3);g.lineTo(-16,8);g.stroke()},
 abs(g){g.beginPath();g.arc(0,0,13,0,TAU);g.stroke();g.font=`700 11px ${FONT}`;g.fillText('ABS',0,1)},
 wip(g){g.beginPath();g.moveTo(-17,-6);g.quadraticCurveTo(0,-18,17,-6);g.lineTo(11,8);g.quadraticCurveTo(0,2,-11,8);g.closePath();g.stroke();g.beginPath();g.moveTo(0,12);g.lineTo(-9,-7);g.stroke()},
 haz(g){g.beginPath();g.moveTo(0,-15);g.lineTo(17,14);g.lineTo(-17,14);g.closePath();g.stroke();g.beginPath();g.moveTo(0,-4);g.lineTo(8,9);g.lineTo(-8,9);g.closePath();g.stroke()}};
const icon=(g,n,x,y,col,s=1)=>{g.save();g.translate(x,y);g.scale(s,s);g.fillStyle=g.strokeStyle=col;g.lineWidth=3;g.lineJoin='round';g.textAlign='center';g.textBaseline='middle';I[n](g);g.restore()};
const AMB='#ffb21a',RED='#ff2a1c',GRN='#2bff62',BLU='#3d8bff',DIM='rgba(255,255,255,.035)';
export class ClusterDyn{
 constructor(){this.c=cv(CW/2,CH/2);this.g=this.c.getContext('2d');this.g.scale(.5,.5);this.tex=tex(this.c);this.key='';this.next=0}
 update(t,s,set){if(t<this.next)return;const bl=(t%.7)<.37,L=(s.signal==='left'||s.signal==='hazard')&&bl,R=(s.signal==='right'||s.signal==='hazard')&&bl,on=s.engineOn,kmh=Math.round(s.kmh),belt=!s.seatbelt&&(s.kmh<3||(t%.6)<.4),km=(s.odometer/1000).toFixed(1),gear=s.trans==='auto'?s.selector:s.gear<0?'R':s.gear===0?'N':''+s.gear;
  const key=[L,R,on,kmh,belt,km,gear,s.lowBeam,s.highBeam||s.flash,s.handbrake,s.wipers,s.trans,s.abs,s.stalled,s.cranking].join();if(key===this.key)return;this.key=key;this.next=t+.08;this.blink=bl;
  const g=this.g,x=CW/2;g.clearRect(0,0,CW,CH);g.textAlign='center';g.textBaseline='middle';
  icon(g,'left',x-122,60,L?GRN:DIM,1.9);icon(g,'right',x+122,60,R?GRN:DIM,1.9);
  icon(g,'low',x-52,58,s.lowBeam?GRN:DIM,1.05);icon(g,'high',x+52,58,s.highBeam||s.flash?BLU:DIM,1.05);
  // panel
  g.strokeStyle='rgba(140,170,200,.22)';g.lineWidth=2;g.beginPath();g.moveTo(x-140,104);g.lineTo(x+140,104);g.moveTo(x-140,376);g.lineTo(x+140,376);g.stroke();
  g.fillStyle='#f2f6fa';g.font=`300 104px ${FONT}`;g.fillText(kmh,x,176);g.fillStyle='#8fa0b0';g.font=`500 24px ${FONT}`;g.fillText('km/h',x,240);
  if(s.trans==='auto'){'PRND'.split('').forEach((q,i)=>{const a=q===gear;g.fillStyle=a?'#fff':'#59636e';g.font=`${a?700:500} ${a?54:32}px ${FONT}`;g.fillText(q,x-96+i*64,304)})}else{g.fillStyle='#fff';g.font=`700 66px ${FONT}`;g.fillText(gear,x,304)}
  g.fillStyle='#8fa0b0';g.font=`500 24px ${FONT}`;g.fillText(s.stalled?'ENGINE STALLED':km+' km',x,352);
  // warning lamps
  const y=424;icon(g,'park',x-150,y,s.handbrake?RED:DIM,1.15);icon(g,'belt',x-90,y,belt?RED:DIM,1.15);icon(g,'batt',x-30,y,!on?RED:DIM,1.1);icon(g,'oil',x+32,y,!on?RED:DIM,1.1);icon(g,'eng',x+92,y,!on?AMB:DIM,1.1);icon(g,'abs',x+150,y,!on||s.abs?AMB:DIM,1.15);
  this.tex.needsUpdate=true}}
export class ScreenTex{
 constructor(){this.c=cv(768,436);this.g=this.c.getContext('2d');this.tex=tex(this.c);this.next=0;this.lim=0;this.street=''}
 update(t,s,info,ctx){if(t<this.next)return;this.next=t+.33;const g=this.g,W=768,H=436;const G=ctx.world?.graph;let nm=info?.street||'',lim=info?.limit||0;if(!info&&G?.locate){try{const q=this.q=G.locate(s.x,s.z,s.yaw,this.q?.lane);if(q&&q.lane!=null){const id=typeof q.lane==='object'?q.lane.id:q.lane;nm=(q.road&&(q.road.name||''))||'';lim=G.speedLimitAt?.(id,q.s)||0}}catch{}}
  const d=new Date(),clock=String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');const key=[clock,nm,lim,(s.odometer/100)|0,Math.round(s.yaw*12),s.selector,s.gear,s.kmh>lim+3].join();if(key===this.key)return;this.key=key;
  const bg=g.createLinearGradient(0,0,W,H);bg.addColorStop(0,'#0d1a28');bg.addColorStop(1,'#070a10');g.fillStyle=bg;g.fillRect(0,0,W,H);g.fillStyle='rgba(255,255,255,.05)';g.fillRect(0,0,W,58);
  g.textBaseline='middle';g.textAlign='left';g.fillStyle='#e9eff5';g.font=`600 30px ${FONT}`;g.fillText(clock,26,31);g.textAlign='right';g.fillStyle='#93a4b5';g.font=`500 24px ${FONT}`;g.fillText((s.odometer/1000).toFixed(1)+' km',W-26,31);
  // compass
  const cx=170,cy=232,R=116;g.strokeStyle='rgba(120,170,220,.35)';g.lineWidth=3;g.beginPath();g.arc(cx,cy,R,0,TAU);g.stroke();g.save();g.translate(cx,cy);g.rotate(s.yaw);g.textAlign='center';for(let i=0;i<36;i++){const a=i*TAU/36;g.lineWidth=i%9?2:5;g.strokeStyle=i%9?'rgba(150,180,210,.45)':'#cfe0f0';g.beginPath();g.moveTo(Math.sin(a)*R,-Math.cos(a)*R);g.lineTo(Math.sin(a)*(R-(i%9?10:18)),-Math.cos(a)*(R-(i%9?10:18)));g.stroke()}['N','E','S','W'].forEach((q,i)=>{const a=i*TAU/4;g.save();g.translate(Math.sin(a)*(R-38),-Math.cos(a)*(R-38));g.rotate(-s.yaw);g.fillStyle=i?'#cfe0f0':'#ff6a4a';g.font=`700 28px ${FONT}`;g.fillText(q,0,0);g.restore()});g.restore();g.fillStyle='#4ea3ff';g.beginPath();g.moveTo(cx,cy-30);g.lineTo(cx+20,cy+22);g.lineTo(cx,cy+10);g.lineTo(cx-20,cy+22);g.closePath();g.fill();
  // street + limit
  g.textAlign='left';g.fillStyle='#7f93a7';g.font=`500 22px ${FONT}`;g.fillText(nm?'Đường · Street':'Trip',330,112);g.fillStyle='#fff';let fs=42;const tx=nm||'Lái xe an toàn';do{g.font=`600 ${fs}px ${FONT}`;fs-=2}while(g.measureText(tx).width>400&&fs>20);g.fillText(tx,330,156);
  if(lim){g.beginPath();g.arc(400,290,66,0,TAU);g.fillStyle='#d81f26';g.fill();g.beginPath();g.arc(400,290,51,0,TAU);g.fillStyle='#fff';g.fill();g.fillStyle='#111';g.textAlign='center';g.font=`700 58px ${FONT}`;g.fillText(lim,400,294);g.textAlign='left';g.fillStyle='#93a4b5';g.font=`500 22px ${FONT}`;g.fillText('Tốc độ tối đa',490,276);g.fillText('Speed limit',490,306)}
  g.fillStyle='rgba(255,255,255,.06)';g.fillRect(0,H-46,W,46);g.fillStyle='#8296aa';g.textAlign='center';g.font=`500 20px ${FONT}`;['Map','Media','Phone','Climate'].forEach((q,i)=>g.fillText(q,96+i*192,H-22));this.tex.needsUpdate=true}}
// ---- icon atlas: name -> [u0,v0,u1,v1] (v from top)
export const DECAL={climate:[0,0,1,.0859],hazard:[0,.1,.12,.22],start:[.14,.1,.30,.26],lights:[.32,.1,.48,.22],wiper:[.5,.1,.66,.22],pad:[0,.3,.18,.48],cruise:[.2,.3,.38,.48],hgate:[.4,.3,.62,.52],prnd:[.7,.1,.82,.73]};
export function decalAtlas(){const N=1024,c=cv(N,N),g=c.getContext('2d'),mid=n=>{const q=DECAL[n];return[(q[0]+q[2])/2*N,(q[1]+q[3])/2*N,(q[2]-q[0])*N,(q[3]-q[1])*N]};g.textAlign='center';g.textBaseline='middle';
 {const[x,y]=mid('climate');g.fillStyle='#e6eaee';g.font=`600 30px ${FONT}`;g.fillText('– TEMP +',x-360,y);g.fillText('FAN',x,y);g.fillText('A/C · MODE',x+360,y)}
 {const[x,y]=mid('hazard');icon(g,'haz',x,y,'#ff3626',3.1)}{const[x,y]=mid('start');g.fillStyle='#f1f4f7';g.font=`600 34px ${FONT}`;g.fillText('ENGINE',x,y-18);g.font=`600 30px ${FONT}`;g.fillText('START',x,y+20);g.fillStyle='#ff9a2e';g.beginPath();g.arc(x,y-52,6,0,TAU);g.fill()}
 {const[x,y]=mid('lights');icon(g,'low',x-34,y,'#dfe4e9',1.6);icon(g,'left',x+40,y-22,'#dfe4e9',1.1);icon(g,'right',x+40,y+22,'#dfe4e9',1.1)}{const[x,y]=mid('wiper');icon(g,'wip',x,y,'#dfe4e9',2.4)}
 for(const[n,t]of[['pad',['▲','▼','◀','▶']],['cruise',['+','–','‹','›']]]){const[x,y]=mid(n);g.fillStyle='#d5dae0';g.font=`600 34px ${FONT}`;g.fillText(t[0],x,y-56);g.fillText(t[1],x,y+56);g.fillText(t[2],x-56,y);g.fillText(t[3],x+56,y)}
 {const[x,y]=mid('hgate');g.strokeStyle=g.fillStyle='#e8ebee';g.lineWidth=6;g.beginPath();for(const i of[-1,0,1]){g.moveTo(x+i*48,y-44);g.lineTo(x+i*48,y+44)}g.moveTo(x-48,y);g.lineTo(x+48,y);g.stroke();g.font=`700 38px ${FONT}`;[['1',-1,-1],['2',-1,1],['3',0,-1],['4',0,1],['5',1,-1],['R',1,1]].forEach(([t,a,b])=>g.fillText(t,x+a*48,y+b*70))}
 {const[x,y,w,h]=mid('prnd');g.fillStyle='#e8ebee';g.font=`700 72px ${FONT}`;'PRND'.split('').forEach((q,i)=>g.fillText(q,x,y-h/2+h*(i+.5)/4))}return tex(c)}
let G=null; // procedural tangent-space grain, used only if the texture pack is missing
export function grain(){if(G)return G;const mk=(tile,cells,amp,weave)=>{const N=128,h=new Float32Array(N*N),pts=[];let s=7;const rnd=()=>(s=(s*16807)%2147483647)/2147483647;for(let i=0;i<cells*cells;i++)pts.push([rnd(),rnd()]);
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){if(weave){h[y*N+x]=Math.sin(x/N*TAU*16)*Math.sin(y/N*TAU*16)*.5;continue}const fx=x/N*cells,fy=y/N*cells,ix=fx|0,iy=fy|0;let a=9,b=9;for(let j=-1;j<2;j++)for(let i=-1;i<2;i++){const p=pts[((iy+j+cells)%cells)*cells+(ix+i+cells)%cells],d=Math.hypot(ix+i+p[0]-fx,iy+j+p[1]-fy);if(d<a){b=a;a=d}else if(d<b)b=d}h[y*N+x]=Math.min(1,(b-a)*3)}
  const o=new Uint8Array(N*N*4);for(let y=0;y<N;y++)for(let x=0;x<N;x++){const q=(a,b)=>h[((b+N)%N)*N+(a+N)%N],dx=(q(x-1,y)-q(x+1,y))*amp,dy=(q(x,y-1)-q(x,y+1))*amp,l=Math.hypot(dx,dy,1),i=(y*N+x)*4;o[i]=(dx/l*.5+.5)*255;o[i+1]=(dy/l*.5+.5)*255;o[i+2]=(1/l*.5+.5)*255;o[i+3]=255}
  const t=new THREE.DataTexture(o,N,N);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;t.generateMipmaps=true;t.repeat.set(1/tile,1/tile);t.anisotropy=4;t.needsUpdate=true;return t};
 return G={plastic_dark:mk(.03,26,.5),leather:mk(.06,20,.8),fabric:mk(.03,1,.9,true)}}

// buildMinimap(mapJson,{px}) → canvas with .toPx(x,z,out) for the UI / navigation.
export function buildMinimap(map,{px=1600,labels=true}={}){const[x0,z0,x1,z1]=map.bounds,W=x1-x0,H=z1-z0,k=px/Math.max(W,H),c=document.createElement('canvas');c.width=Math.ceil(W*k);c.height=Math.ceil(H*k);const g=c.getContext('2d');g.fillStyle='#1d222b';g.fillRect(0,0,c.width,c.height);const X=x=>(x-x0)*k,Z=z=>(z-z0)*k;
const path=(p,close)=>{g.beginPath();p.forEach((q,i)=>i?g.lineTo(X(q[0]),Z(q[1])):g.moveTo(X(q[0]),Z(q[1])));if(close)g.closePath()};
g.fillStyle='#24432c';for(const p of map.parks||[]){path(p.poly,1);g.fill()}g.fillStyle='#1f4a6b';for(const p of map.water||[]){path(p.poly,1);g.fill()}
g.fillStyle='#2b313c';for(const b of map.buildings||[]){path(b.poly,1);g.fill()}
g.lineCap=g.lineJoin='round';const big=r=>/motorway|trunk|primary|secondary/.test(r.cls);
for(const pass of[0,1])for(const r of [...map.roads].sort((a,b)=>a.width-b.width)){path(r.pts);g.lineWidth=Math.max(pass?2:3.4,(r.width+(pass?0:2.5))*k);g.strokeStyle=pass?(big(r)?'#f1c667':'#aeb6c4'):'#12151b';g.stroke()}
for(const j of map.junctions||[])if(j.poly?.length>2){path(j.poly,1);g.fillStyle='#aeb6c4';g.fill()}
if(labels){g.textAlign='center';g.textBaseline='middle';const done={};for(const r of map.roads){if(!r.name||!r.pts.length)continue;let l=0;for(let i=1;i<r.pts.length;i++)l+=Math.hypot(r.pts[i][0]-r.pts[i-1][0],r.pts[i][1]-r.pts[i-1][1]);(done[r.name]||(done[r.name]=[])).push([l,r])}
for(const n in done){done[n].sort((a,b)=>b[0]-a[0]);const[l,r]=done[n][0],m=r.pts[r.pts.length>>1],a=r.pts[Math.max(0,(r.pts.length>>1)-1)],b=r.pts[Math.min(r.pts.length-1,(r.pts.length>>1)+1)];if(l*k<40)continue;let t=Math.atan2(b[1]-a[1],b[0]-a[0]);if(Math.abs(t)>Math.PI/2)t+=Math.PI;const mx=r.pts.length===2?(a[0]+b[0])/2:m[0],mz=r.pts.length===2?(a[1]+b[1])/2:m[1];g.save();g.translate(X(mx),Z(mz));g.rotate(t);g.font=`600 ${big(r)?15:12}px "Be Vietnam Pro","Segoe UI",sans-serif`;g.lineWidth=4;g.strokeStyle='#12151b';g.strokeText(n,0,0);g.fillStyle='#fff';g.fillText(n,0,0);g.restore()}}
c.scale=k;c.toPx=(x,z,o={})=>{o.x=X(x);o.y=Z(z);return o};return c}

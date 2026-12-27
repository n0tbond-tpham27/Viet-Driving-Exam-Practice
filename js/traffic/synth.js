// Tiny synthetic map (grid of signalised crossroads, 2 lanes per direction: car + mixed) in the map-JSON format; used by tests until/without real maps.
export function synthMap({nx=3,nz=3,gap=120,cycle=50}={}){
const lanes=[],junctions=[],crossings=[],roads=[],id=()=>'l'+lanes.length;const W=3.3,J=11;const jn=(i,j)=>`j${i}_${j}`;
const D=[[1,0],[0,1],[-1,0],[0,-1]];const inL={},outL={};
const X=i=>(i-(nx-1)/2)*gap,Z=j=>(j-(nz-1)/2)*gap;
const add=o=>{const l={id:id(),road:null,junction:null,dir:1,idx:0,n:2,kind:'mixed',width:W,speed:50,left:null,right:null,next:[],prev:[],turn:null,arrows:null,group:null,stop:null,yields:[],...o};lanes.push(l);return l};
for(let i=0;i<nx;i++)for(let j=0;j<nz;j++)D.forEach(([dx,dz],d)=>{const i2=i+dx,j2=j+dz,ext=i2<0||j2<0||i2>=nx||j2>=nz;if(!ext&&d>1)return;
 const x0=X(i),z0=Z(j),x1=ext?x0+dx*gap*.8:X(i2),z1=ext?z0+dz*gap*.8:Z(j2);const rid='r'+roads.length;
 const a=[x0+dx*J,z0+dz*J],b=ext?[x1,z1]:[x1-dx*J,z1-dz*J];roads.push({id:rid,name:'Road '+rid,cls:'primary',oneway:false,bridge:false,width:4*W,speed:50,divided:false,sidewalk:[3,3],pts:[a,b]});
 for(const dir of[1,-1]){const p=dir>0?a:b,q=dir>0?b:a,fx=dx*dir,fz=dz*dir,rx=-fz,rz=fx;const L=[];for(const k of[0,1]){const o=W*(1.5-k);const A=[p[0]+rx*o,p[1]+rz*o],B=[q[0]+rx*o,q[1]+rz*o];const toJ=dir>0?!ext:true;const l=add({road:rid,dir,idx:k,kind:k?'car':'mixed',pts:[A,B]});if(toJ){l.stop=[B[0]-rx*W/2-fx*3.2,B[1]-rz*W/2-fz*3.2,B[0]+rx*W/2-fx*3.2,B[1]+rz*W/2-fz*3.2]}L.push(l)}
  L[0].left=L[1].id;L[1].right=L[0].id;
  const jEnd=dir>0?(ext?null:jn(i2,j2)):jn(i,j),jStart=dir>0?jn(i,j):(ext?null:jn(i2,j2));
  const h=D.findIndex(e=>e[0]===fx&&e[1]===fz);if(jEnd)inL[jEnd+':'+h]=L;if(jStart)outL[jStart+':'+h]=L}
 // zebra near each junction end
 const z=(c,s)=>{const px=-dz,pz=dx,w=2*W;const m=[c[0]+dx*s*1.6,c[1]+dz*s*1.6];crossings.push({id:'c'+crossings.length,road:rid,junction:null,poly:[[m[0]+px*w-dx*1.2,m[1]+pz*w-dz*1.2],[m[0]+px*w+dx*1.2,m[1]+pz*w+dz*1.2],[m[0]-px*w+dx*1.2,m[1]-pz*w+dz*1.2],[m[0]-px*w-dx*1.2,m[1]-pz*w-dz*1.2]]})};z(a,1);if(!ext)z(b,-1)});
for(let i=0;i<nx;i++)for(let j=0;j<nz;j++){const J0=jn(i,j),x=X(i),z=Z(j);const con=[];
 for(let h=0;h<4;h++){const I=inL[J0+':'+h];if(!I)continue;const g=J0+(h%2?'b':'a');I.forEach(l=>l.group=g);
  for(const[turn,o]of[['through',h],['right',(h+1)%4],['left',(h+3)%4]]){const O=outL[J0+':'+o];if(!O)continue;for(const k of turn==='through'?[0,1]:turn==='right'?[0]:[1]){const a=I[k],b=O[k];const p=a.pts[a.pts.length-1],q=b.pts[0];let pts;
    if(turn==='through')pts=[p,q];else{const c=Math.abs(D[h][0])?[q[0],p[1]]:[p[0],q[1]];pts=[];for(let t=0;t<=12;t++){const u=t/12,v=1-u;pts.push([v*v*p[0]+2*u*v*c[0]+u*u*q[0],v*v*p[1]+2*u*v*c[1]+u*u*q[1]])}}
    const l=add({junction:J0,idx:k,n:1,pts,turn,speed:turn==='through'?50:20,group:g});a.next.push(l.id);l.prev.push(a.id);l.next.push(b.id);b.prev.push(l.id);con.push([l,h,turn])}}}
 for(const[l,h,t]of con)if(t==='left')for(const[m,h2,t2]of con)if(h2===(h+2)%4&&t2!=='left')l.yields.push(m.id);
 const half=cycle/2;junctions.push({id:J0,x,z,poly:[[x-J,z-J],[x+J,z-J],[x+J,z+J],[x-J,z+J]],roundabout:false,control:'signal',name:J0,signal:{cycle,groups:[{id:J0+'a',green:[0,half-5],yellow:3},{id:J0+'b',green:[half,cycle-5],yellow:3}]}})}
return{id:'synth',name:'Synthetic',nameVi:'Synthetic',bounds:[-400,-400,400,400],roads,lanes,junctions,crossings,medians:[],markings:[],buildings:[],parks:[],water:[],trees:[],lamps:[],signs:[],pois:[],spawns:[{id:'s',name:'s',x:X(1)-60,z:Z(1)+W*1.5,yaw:-Math.PI/2}],railways:[]}}

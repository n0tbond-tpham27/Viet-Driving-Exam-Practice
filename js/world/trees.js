// Procedural HCMC street trees (dầu = tall dipterocarp, me = broad tamarind) + tall grass / reeds. One atlas, one foliage shader.
// Atlas 1024² (v up): [0,.5..1] leafy twig · [.5,.5..1] dense clump · [0,0..5] tall grass · [.5..75,0..5] reeds (upper half) + palm frond (lower half) · [.75..1,0..5] bark
import * as THREE from 'three';
import {GB,rng} from './util.js';
const N=1024,H=512,DO={col:true};
const cv=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return[c,c.getContext('2d',{willReadFrequently:true})]};
const rgb=(R,a,b)=>{const t=R(),k=.85+R()*.3;return`rgb(${a.map((v,i)=>Math.min(255,(v+(b[i]-v)*t)*k|0)).join()})`};
const DK=[44,60,28],LT=[104,122,58];
function leaf(x,px,py,a,l,w,col,rib){x.save();x.translate(px,py);x.rotate(a);x.fillStyle=col;x.beginPath();x.moveTo(0,0);x.quadraticCurveTo(l*.45,-w,l,0);x.quadraticCurveTo(l*.45,w,0,0);x.fill();if(rib){x.strokeStyle='rgba(170,180,110,.35)';x.lineWidth=1;x.beginPath();x.moveTo(1,0);x.lineTo(l*.9,0);x.stroke()}x.restore()}
function barkRows(R){const h=new Float32Array(256*H);const cr=[...Array(20)].map((_,i)=>({x:i*12.8+R()*6,p:R()*6,a:3+R()*5,f:1+Math.floor(R()*3),w:1.6+R()*3}));for(let y=0;y<H;y++)for(let x=0;x<256;x++){let v=1;for(const c of cr){const cx=c.x+Math.sin(y/H*6.283*c.f+c.p)*c.a*.45+Math.sin(y/H*6.283*7+c.p*3)*1.2;let d=Math.abs(x-cx);d=Math.min(d,256-d);const k=d/(c.w*(.7+.5*Math.sin(y/H*6.283*5+c.p)));if(k<1)v=Math.min(v,k*k)}h[y*256+x]=v}return h}
export function foliageTextures(){const[c,x]=cv(N,N),R=rng(41);const cell=(X,Y,w,h,f)=>{x.save();x.beginPath();x.rect(X+3,Y+3,w-6,h-6);x.clip();x.translate(X,Y);f(w,h);x.restore()};
// twig spray: branching stems, small alternate leaves, lots of sky between them
cell(0,0,H,H,(w,h)=>{const stem=(px,py,a,l,d)=>{const n=Math.ceil(l/11);for(let i=0;i<n;i++){const qx=px+Math.cos(a)*11,qy=py+Math.sin(a)*11;x.strokeStyle='#574a35';x.lineWidth=d?1.6:3.4-i*.05;x.beginPath();x.moveTo(px,py);x.lineTo(qx,qy);x.stroke();px=qx;py=qy;a+=(R()-.5)*.24;for(const s of[-1,1])if(R()<.93)leaf(x,px,py,a+s*(.75+R()*.5),17+R()*11,4.4+R()*2.2,rgb(R,DK,LT),true);if(!d&&i>1&&R()<.62)stem(px,py,a+(R()<.5?-1:1)*(.55+R()*.6),70+R()*80*(1-i/n),1)}leaf(x,px,py,a,22,5,rgb(R,DK,LT),true)};for(let k=0;k<9;k++){const a=k/9*6.283+R()*.4;stem(w/2+Math.cos(a)*8,h/2+Math.sin(a)*8,a,205+R()*22,0)}});
// clump: finer leaves, irregular outline with holes
cell(H,0,H,H,(w,h)=>{const L=[];for(let k=0;k<26;k++){const a=R()*6.283,r=Math.sqrt(R())*165;L.push([w/2+Math.cos(a)*r,h/2+Math.sin(a)*r*.94,34+R()*42])}for(const[a,b,r]of L)for(let i=0;i<r*3.1;i++){const t=R()*6.283,q=Math.pow(R(),.62)*r*1.08,py=b+Math.sin(t)*q;const up=1-(py/h);leaf(x,a+Math.cos(t)*q,py,R()*6.283,9+R()*8,2.6+R()*1.6,rgb(R,[36+up*18,50+up*18,24+up*8],[88+up*26,106+up*26,50+up*14]))}});
const blades=(w,h,n,cols,wd,lean)=>{for(let i=0;i<n;i++){const b=w*(.08+R()*.84),l=h*(.4+R()*.55),t=b+(R()-.5)*lean*w,m=b+(t-b)*.25;x.fillStyle=rgb(R,...cols);x.beginPath();x.moveTo(b-wd,h);x.quadraticCurveTo(m-wd*.7,h-l*.6,Math.max(5,Math.min(w-5,t)),h-l);x.quadraticCurveTo(m+wd*.9,h-l*.55,b+wd,h);x.fill()}};
cell(0,H,H,H,(w,h)=>{blades(w,h,190,[[70,78,38],[142,138,78]],4.4,.5);blades(w,h*1.0,60,[[120,112,66],[168,152,98]],2,.35)});
cell(H,H,256,256,(w,h)=>{blades(w,h,46,[[58,76,34],[120,130,62]],5,.4);for(let i=0;i<7;i++){const b=30+R()*(w-60),t=h*(.03+R()*.2);x.strokeStyle='#6f7440';x.lineWidth=2;x.beginPath();x.moveTo(b,h);x.lineTo(b+(R()-.5)*10,t+22);x.stroke();x.fillStyle='#6b4a2a';x.fillRect(b-3,t,6,26)}});
// palm frond, stem along +u at mid height
cell(H,768,256,256,(w,h)=>{for(let i=0;i<62;i++){const t=i/61,px=6+t*(w-26),l=h*.45*Math.pow(Math.sin(Math.min(1,.16+t*.86)*Math.PI),.55);for(const s of[-1,1])leaf(x,px,h/2,s*(1.12-t*.75),l*(.9+R()*.14),3.4,rgb(R,[50,66,28],[112,126,56]))}x.strokeStyle='#8b8a52';x.lineWidth=5;x.beginPath();x.moveTo(0,h/2);x.lineTo(w-22,h/2);x.stroke()});
const bh=barkRows(R),im=x.getImageData(768,H,256,H);for(let i=0;i<256*H;i++){const v=bh[i],k=(.62+.38*v)*(.88+R()*.22),m=Math.sin((i%256)/256*6.283*2+Math.floor(i/256)/H*6.283)*.5+.5;im.data[i*4]=(122+m*16)*k;im.data[i*4+1]=(113+m*18)*k;im.data[i*4+2]=(98+m*10)*k;im.data[i*4+3]=255}x.putImageData(im,768,H);
// straight RGBA with a leaf-coloured background so mip levels get no dark fringe
const d=x.getImageData(0,0,N,N).data,o=new Uint8Array(N*N*4);for(let y=0;y<N;y++)for(let i=0;i<N;i++){const s=(y*N+i)*4,t=((N-1-y)*N+i)*4;if(d[s+3]<24){const g=y>=H;o[t]=g?104:62;o[t+1]=g?106:78;o[t+2]=g?58:38;o[t+3]=d[s+3]}else{o[t]=d[s];o[t+1]=d[s+1];o[t+2]=d[s+2];o[t+3]=d[s+3]}}
const map=new THREE.DataTexture(o,N,N,THREE.RGBAFormat);map.colorSpace=THREE.SRGBColorSpace;map.generateMipmaps=true;map.minFilter=THREE.LinearMipmapLinearFilter;map.magFilter=THREE.LinearFilter;map.anisotropy=4;map.needsUpdate=true;
// tiling bark colour + normal
const bc=new Uint8Array(256*H*4),bn=new Uint8Array(256*H*4);for(let y=0;y<H;y++)for(let i=0;i<256;i++){const s=((H-1-y)*256+i)*4,t=(y*256+i)*4,g=(a,b)=>bh[((H-1-b+H)%H)*256+((a+256)%256)];for(let k=0;k<4;k++)bc[t+k]=im.data[s+k];let nx=(g(i-1,y)-g(i+1,y))*.9,ny=(g(i,y-1)-g(i,y+1))*.9;const l=Math.hypot(nx,ny,1);bn[t]=(nx/l*.5+.5)*255;bn[t+1]=(ny/l*.5+.5)*255;bn[t+2]=(1/l*.5+.5)*255;bn[t+3]=255}
const dt=(a,s)=>{const t=new THREE.DataTexture(a,256,H,THREE.RGBAFormat);if(s)t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.generateMipmaps=true;t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;t.anisotropy=4;t.needsUpdate=true;return t};
return{map,bark:dt(bc,true),barkN:dt(bn,false)}}
export const UV={twig:[.004,.504,.496,.996],clump:[.504,.504,.996,.996],grass:[.004,.006,.496,.49],reed:[.504,.256,.746,.494],frond:[.504,.006,.746,.244],bark:[.76,.02,.99,.48]};

export function foliageMaterials(c){const T=foliageTextures(),U=c.leafU={uWind:c.wind,uSunD:{value:new THREE.Vector3(0,1,0)},uSunC:{value:new THREE.Color(0,0,0)}};
const base=THREE.MeshStandardMaterial.prototype;
const leaf=new THREE.MeshStandardMaterial({map:T.map,vertexColors:true,alphaTest:.42,alphaToCoverage:true,side:THREE.DoubleSide,roughness:.78,envMapIntensity:.7});
const sway=`#ifdef USE_INSTANCING
{vec2 o=instanceMatrix[3].xz;float h=max(0.,transformed.y-SWAY0),a=uWind+o.x*.31+o.y*.17;transformed.xz+=h*vec2(.009*sin(a*1.1),.008*cos(a*.93));
#ifdef FLUTTER
transformed+=.022*vec3(sin(a*3.1+position.x*3.+position.y*2.),sin(a*3.7+position.z*4.)*.7,cos(a*2.9+position.z*3.));
#endif
}
#endif`;
leaf.defines={...leaf.defines,FLUTTER:1,SWAY0:'0.4'};
leaf.onBeforeCompile=function(s){base.onBeforeCompile.call(this,s);Object.assign(s.uniforms,U);s.vertexShader='uniform float uWind;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n'+sway);
s.fragmentShader='uniform vec3 uSunD,uSunC;\n'+s.fragmentShader
.replace('#include <map_fragment>',`#include <map_fragment>
{vec2 q=vMapUv*1024.;vec2 dx=dFdx(q),dy=dFdy(q);diffuseColor.a*=1.+.3*max(0.,.5*log2(max(dot(dx,dx),dot(dy,dy))));}`)
.replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\nnormal=normalize(vNormal);\n#endif') // keep the soft crown normals on both sides
.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
if(vMapUv.x<.75||vMapUv.y>.5){vec3 v=-normalize(vViewPosition);vec3 sv=normalize((viewMatrix*vec4(uSunD,0.)).xyz);float b=pow(max(dot(v,sv),0.),3.);totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.05,1.2,.5)*uSunC*(.035+.20*b);}`)};
leaf.customProgramCacheKey=()=>'wleaf';
const bark=new THREE.MeshStandardMaterial({map:T.bark,normalMap:T.barkN,vertexColors:true,roughness:.93});bark.defines={...bark.defines,SWAY0:'0.4'};bark.onBeforeCompile=function(s){base.onBeforeCompile.call(this,s);s.uniforms.uWind=c.wind;s.vertexShader='uniform float uWind;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n'+sway)};bark.customProgramCacheKey=()=>'wbark';
return{leaf,bark,dispose(){for(const t of Object.values(T))t.dispose();leaf.dispose();bark.dispose()}}}

const SP={dau:{h:12.6,trunk:5.6,r:.2,cy:9.1,rx:2.75,ry:3.7,limbs:9,tips:92,card:1.45,seed:5},me:{h:8.4,trunk:2.7,r:.23,cy:5.9,rx:3.9,ry:2.5,limbs:8,tips:104,card:1.6,seed:12}};
/** → {near:{bark,leaf},mid,far} geometries; origin at the foot */
export function treeGeos(kind){const S=SP[kind],R=rng(S.seed),bark=new GB(DO),leaf=new GB(DO),mid=new GB(DO),far=new GB(DO);
const limb=(G,a,b,r0,r1,seg,atlas)=>{const n0=G.nv;G.color(0xffffff);G.tube(a,b,r0,r1,seg);const L=Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2]);for(let i=n0;i<G.nv;i++){const k=(i-n0)>>1,top=(i-n0)&1;if(atlas){G.u[i*2]=UV.bark[0]+(UV.bark[2]-UV.bark[0])*k/seg;G.u[i*2+1]=UV.bark[1]+(UV.bark[3]-UV.bark[1])*(top?1:0)}else{G.u[i*2]=k/seg*Math.max(1,Math.round(r0*7));G.u[i*2+1]=(a[1]+(top?L:0))/1.5}}};

// skeleton
const skel=[];const lean=[(R()-.5)*.5,(R()-.5)*.5];const T=(y)=>[lean[0]*(y/S.h)**1.6,y,lean[1]*(y/S.h)**1.6];
const fork=kind==='dau'?S.h*.86:S.trunk+.9;let p=[0,-.1,0],pr=S.r*1.5;for(const[y,k]of[[.35,1.12],[1.05,1],[S.trunk*.55,.92],[S.trunk,.8],[fork,kind==='dau'?.28:.6]]){skel.push([p,T(y),pr,S.r*k,0]);p=T(y);pr=S.r*k}
for(let i=0;i<S.limbs;i++){const a=i*2.4+R()*.5,y0=kind==='dau'?S.trunk*.9+(fork-S.trunk*.9)*(i/S.limbs):S.trunk+(i%3)*.35,s=T(y0),r0=S.r*(kind==='dau'?.42-.2*i/S.limbs:.55);const ey=S.cy+(R()*1.3-.45)*S.ry*.75+(kind==='dau'?(i/S.limbs-.5)*S.ry:0),er=S.rx*(.55+R()*.25)*Math.sqrt(Math.max(.15,1-((ey-S.cy)/S.ry)**2));const m=[s[0]+Math.cos(a)*er*.5,(s[1]+ey)/2+.35,s[2]+Math.sin(a)*er*.5],e=[Math.cos(a)*er,ey,Math.sin(a)*er];skel.push([s,m,r0,r0*.62,1],[m,e,r0*.62,r0*.26,1]);for(let k=0;k<3;k++){const b=a+(k-1)*.8+(R()-.5)*.4,q=[m[0]+Math.cos(b)*er*.55,m[1]+(R()*.9+.1)*S.ry*.45,m[2]+Math.sin(b)*er*.55];skel.push([m,q,r0*.4,r0*.14,2])}}
for(const[a,b,r0,r1,lv]of skel){limb(bark,a,b,r0,r1,lv?5:10);if(lv<2)limb(mid,a,b,r0,r1,lv?3:5,true);if(!lv)limb(far,a,b,r0,r1,3,true)}
// lime-washed foot (quét vôi) as on most city trees
for(let i=0;i<bark.nv;i++){const y=bark.p[i*3+1];if(y<1.06&&Math.hypot(bark.p[i*3],bark.p[i*3+2])<S.r*2){bark.c[i*4]=bark.c[i*4+1]=255;bark.c[i*4+2]=250}else{bark.c[i*4]=200;bark.c[i*4+1]=196;bark.c[i*4+2]=188}}
// crown: points on/inside a lumpy ellipsoid
const pt=(i,n,in_)=>{const y=1-2*(i+.5)/n,t=i*2.39996+S.seed,r=Math.sqrt(1-y*y),b=.80+.2*Math.sin(t*2.1+y*5)+(R()-.5)*.16,k=b*(in_?.35+R()*.4:1);return[Math.cos(t)*r*S.rx*k,S.cy+(y<0?y*.72:y)*S.ry*k,Math.sin(t)*r*S.rx*k]};
const card=(G,c,s,uv,cross)=>{const nx=c[0]/S.rx,ny=(c[1]-S.cy+S.ry*.55)/S.ry,nz=c[2]/S.rx,l=Math.hypot(nx,ny,nz)||1,d=Math.min(1,Math.hypot(c[0]/S.rx,(c[1]-S.cy)/S.ry,c[2]/S.rx)),up=(c[1]-(S.cy-S.ry))/(2*S.ry);const ao=Math.min(1,(.30+.5*d*d+.28*up)),hue=R();const n=cross;const a0=R()*6.283;for(let k=0;k<n;k++){const a=a0+k*Math.PI/n,ti=(R()-.5)*1.1,ux=Math.cos(a),uz=Math.sin(a),vx=-uz*Math.sin(ti),vy=Math.cos(ti),vz=ux*Math.sin(ti),h=s/2,n0=G.nv;const fl=R()<.5,u0=fl?uv[2]:uv[0],u1=fl?uv[0]:uv[2];const P=(i,j)=>[c[0]+ux*h*i+vx*h*j,c[1]+vy*h*j,c[2]+uz*h*i+vz*h*j];G.quad(P(-1,-1),P(1,-1),P(1,1),P(-1,1),u0,uv[1],u1,uv[3]);for(let q=n0;q<G.nv;q++){const jx=(G.p[q*3]-c[0])/h*.35,jy=(G.p[q*3+1]-c[1])/h*.35,jz=(G.p[q*3+2]-c[2])/h*.35;const X=nx/l+jx,Y=ny/l+jy,Z=nz/l+jz,m=Math.hypot(X,Y,Z)||1;G.n[q*4]=X/m*127;G.n[q*4+1]=Y/m*127;G.n[q*4+2]=Z/m*127;const v=ao*(.9+R()*.2);G.c[q*4]=Math.min(255,255*v*(.80+.28*hue));G.c[q*4+1]=Math.min(255,255*v*.98);G.c[q*4+2]=Math.min(255,255*v*(.92-.25*hue))}}};
for(let i=0;i<S.tips;i++)card(leaf,pt(i,S.tips,i%5===0),S.card*(.85+R()*.4),i%4===0?UV.clump:UV.twig,i%5===0?2:3);
const nm=kind==='dau'?30:32;for(let i=0;i<nm;i++)card(mid,pt(i,nm,i%6===0),S.card*1.75*(.85+R()*.3),UV.clump,2);
for(let i=0;i<9;i++)card(far,pt(i,9,false).map((v,k)=>k===1?S.cy+(v-S.cy)*.72:v*.68),S.card*2.5,UV.clump,2);
return{bark:bark.geometry(),leaf:leaf.geometry(),mid:mid.geometry(),far:far.geometry()}}
/** palms: royal (cau vua) when tall, date-like when short → {near:{bark,leaf},mid,far} */
export function palmGeos(tall){const R=rng(tall?8:9),h=tall?8.2:3.6,r=tall?.19:.24,bark=new GB(DO),leaf=new GB(DO),mid=new GB(DO),far=new GB(DO);
const trunk=(G,seg,atlas)=>{const S=tall?[[-.1,1.25],[1.2,.95],[4,1.08],[7,.72],[h,.62]]:[[-.1,1.1],[1.2,.95],[h,.85]];for(let i=1;i<S.length;i++){const n0=G.nv,a=S[i-1],b=S[i];G.color(0xffffff);G.tube([0,a[0],0],[0,b[0],0],a[1]*r,b[1]*r,seg);for(let k=n0;k<G.nv;k++){const j=(k-n0)>>1,t=(k-n0)&1,y=t?b[0]:a[0];if(atlas){G.u[k*2]=UV.bark[0]+.22*j/seg;G.u[k*2+1]=t?UV.bark[3]:UV.bark[1]}else{G.u[k*2]=tall?.52:j/seg;G.u[k*2+1]=y/1.3}const v=tall?235:175;G.c[k*4]=v;G.c[k*4+1]=v*.98;G.c[k*4+2]=v*.94}}if(tall){const n0=G.nv;G.tube([0,h-.05,0],[0,h+1.05,0],r*.72,r*.36,seg);for(let k=n0;k<G.nv;k++){G.u[k*2]=UV.bark[0]+.01;G.u[k*2+1]=UV.bark[1]+.01;G.c[k*4]=70;G.c[k*4+1]=112;G.c[k*4+2]=34}}};
trunk(bark,9,false);trunk(mid,5,true);trunk(far,3,true);const top=tall?h+.95:h;
const frond=(G,i,n,seg,wd)=>{const u=UV.frond,t=i/n,a=i*2.39996,L=(tall?2.7:2.3)*(.85+R()*.3),e0=tall?1.15-1.25*t:1.35-1.9*t,dr=tall?1.35:1.2,ca=Math.cos(a),sa=Math.sin(a);let x=0,y=top-(tall?0:.1),px=null;for(let k=0;k<=seg;k++){const f=k/seg,e=e0-dr*f*f*1.1,c=[ca*x,y,sa*x],w=wd*(k===0?.75:1),dn=.22*w,L1=[c[0]-sa*w,c[1]-dn,c[2]+ca*w],R1=[c[0]+sa*w,c[1]-dn,c[2]-ca*w];if(px){const u0=u[0]+(u[2]-u[0])*(k-1)/seg,u1=u[0]+(u[2]-u[0])*f,vm=(u[1]+u[3])/2,n0=G.nv,s=.62+.36*(1-t);G.color(0xffffff);G.quad(px[0],c,L1,px[1],u0,vm,u1,u[3]);G.quad(c,px[0],px[2],R1,u1,vm,u0,u[1]);for(let q=n0;q<G.nv;q++){G.n[q*4]=ca*50;G.n[q*4+1]=110;G.n[q*4+2]=sa*50;G.c[q*4]=255*s;G.c[q*4+1]=255*s;G.c[q*4+2]=235*s}}px=[c,L1,R1];x+=Math.cos(e)*L/seg;y+=Math.sin(e)*L/seg}};
const N0=tall?17:30;for(let i=0;i<N0;i++)frond(leaf,i,N0,5,.52);for(let i=0;i<(tall?13:18);i++)frond(mid,i,tall?13:18,3,.6);for(let i=0;i<8;i++)frond(far,i,8,2,.8);return{bark:bark.geometry(),leaf:leaf.geometry(),mid:mid.geometry(),far:far.geometry()}}
/** crossed cards of tall grass / reeds */
export function tuftGeo(cell,w,h,n){const G=new GB(DO);const R=rng(3);for(let i=0;i<n;i++){const a=i/n*Math.PI+.4,x=Math.cos(a)*w/2,z=Math.sin(a)*w/2,o=(R()-.5)*w*.3,n0=G.nv;G.quad([-x+o,-.06,-z],[x+o,-.06,z],[x+o,h,z],[-x+o,h,-z],...UV[cell]);for(let k=n0;k<G.nv;k++){const t=(k-n0)>1?1:.55;G.n[k*4]=0;G.n[k*4+1]=127;G.n[k*4+2]=0;G.c[k*4]=G.c[k*4+1]=255*t;G.c[k*4+2]=240*t}}return G.geometry()}

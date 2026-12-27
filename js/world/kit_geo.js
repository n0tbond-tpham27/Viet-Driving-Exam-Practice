// kit_geo.js — geometry of the street-front kit. Every coordinate is [anchor,offset]: anchor × instance size + offset metres, so one mesh
// stretches to any width without distorting frames or bars. Local axes: x along the wall (left→right from outside), y up, z out of the wall.
// Instance format and surface ids M: see js/render/facade.js. Pure data, usable in node.
import {M,OP} from '../render/facade.js';
const c=v=>typeof v==='number'?[0,v]:v;           // plain number = offset in metres
const a=(k,o=0)=>[k,o];
export class PB{
constructor(){this.p=[];this.n=[];this.k=[];this.m=[];this.u=[];this.i=[]}
v(x,y,z,n,m,u,w){this.p.push(x[1],y[1],z[1]);this.k.push(x[0],y[0],z[0]);this.n.push(...n);this.m.push(m);this.u.push(u,w);return this.m.length-1}
/** four corners ccw from the front */
quad(P,n,m,uv=[0,0,1,0,1,1,0,1]){const s=P.map((q,j)=>this.v(c(q[0]),c(q[1]),c(q[2]),n,m,uv[j*2],uv[j*2+1]));this.i.push(s[0],s[1],s[2],s[0],s[2],s[3]);return this}
dbl(P,n,m,uv=[0,0,1,0,1,1,0,1]){this.quad(P,n,m,uv);return this.quad([P[1],P[0],P[3],P[2]],n.map(v=>-v),m,[uv[2],uv[3],uv[0],uv[1],uv[6],uv[7],uv[4],uv[5]])}
/** box; f = faces to draw: Front bacK Left Right Top Bottom; mf = other surface for the front */
box(x0,x1,y0,y1,z0,z1,m,f='FLRTB',mf=m){[x0,x1,y0,y1,z0,z1]=[x0,x1,y0,y1,z0,z1].map(c);
if(f.includes('F'))this.quad([[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]],[0,0,1],mf);if(f.includes('K'))this.quad([[x1,y0,z0],[x0,y0,z0],[x0,y1,z0],[x1,y1,z0]],[0,0,-1],m);
if(f.includes('L'))this.quad([[x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0]],[-1,0,0],m);if(f.includes('R'))this.quad([[x1,y0,z1],[x1,y0,z0],[x1,y1,z0],[x1,y1,z1]],[1,0,0],m);
if(f.includes('T'))this.quad([[x0,y1,z1],[x1,y1,z1],[x1,y1,z0],[x0,y1,z0]],[0,1,0],m);if(f.includes('B'))this.quad([[x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1]],[0,-1,0],m);return this}
/** cylinder of unit anchors: axis 'x'|'y', centre anchors .5, radius = half size */
cyl(axis,seg,m,l0=a(0),l1=a(1),caps=true,r=.5){const P=(t,l)=>{const s=Math.sin(t),k=Math.cos(t);return axis==='x'?[l,a(.5+k*r),a(.5+s*r)]:[a(.5+s*r),l,a(.5+k*r)]},N=t=>axis==='x'?[0,Math.cos(t),Math.sin(t)]:[Math.sin(t),0,Math.cos(t)];l0=c(l0);l1=c(l1);
for(let j=0;j<=seg;j++){const t=j/seg*Math.PI*2,p=P(t,l0),q=P(t,l1);this.v(...p,N(t),m,j/seg,0);this.v(...q,N(t),m,j/seg,1)}const b=this.m.length-(seg+1)*2;for(let j=0;j<seg;j++){const o=b+j*2;this.i.push(...(axis==='x'?[o,o+2,o+1,o+1,o+2,o+3]:[o,o+2,o+1,o+1,o+2,o+3]))}
if(caps)for(const e of[0,1]){const L=e?l1:l0,n=axis==='x'?[e?1:-1,0,0]:[0,e?1:-1,0],o=this.v(...(axis==='x'?[L,a(.5),a(.5)]:[a(.5),L,a(.5)]),n,m,.5,.5);for(let j=0;j<=seg;j++)this.v(...P(j/seg*Math.PI*2,L),n,m,0,0);for(let j=1;j<=seg;j++)e===1?this.i.push(o,o+j,o+j+1):this.i.push(o,o+j+1,o+j)}return this}
done(){return{position:new Float32Array(this.p),normal:new Float32Array(this.n),aA:new Float32Array(this.k),aM:new Float32Array(this.m),uv:new Float32Array(this.u),index:new Uint16Array(this.i),tris:this.i.length/3}}
}
const bars=(b,n,y0,y1,z,t,m=M.B,x0=a(0),x1=a(1))=>{for(let i=0;i<=n;i++){const k=i/n,X=o=>[x0[0]+(x1[0]-x0[0])*k,x0[1]+(x1[1]-x0[1])*k+o];b.box(X(-t),X(t),y0,y1,[c(z)[0],c(z)[1]-t],[c(z)[0],c(z)[1]+t],m,'FLRK')}};
const side=(b,n,y0,y1,x,t,m=M.B)=>{for(let i=1;i<=n;i++){const k=i/(n+1);b.box([x[0],x[1]-t],[x[0],x[1]+t],y0,y1,[k,-t],[k,t],m,'FLRK')}};
/** hole filler for opening type t. size = opening w,h, recess */
function unit(t){const b=new PB(),o=OP[t],D=a(-1),X0=a(0),X1=a(1),Y0=a(0),Y1=a(1),shop=t>=10&&t!==14&&t!==16,rv=t===7?M.B:M.A;
b.quad([[X0,Y0,0],[X0,Y0,D],[X0,Y1,D],[X0,Y1,0]],[1,0,0],rv).quad([[X1,Y0,D],[X1,Y0,0],[X1,Y1,0],[X1,Y1,D]],[-1,0,0],rv).quad([[X0,Y0,0],[X1,Y0,0],[X1,Y0,D],[X0,Y0,D]],[0,1,0],shop||t===9?M.CONC:rv).quad([[X0,Y1,D],[X1,Y1,D],[X1,Y1,0],[X0,Y1,0]],[0,-1,0],rv);
const e=t===7?.02:.035,lt=t===7?M.B:shop||t===9||t===16?M.A:M.C,s=t===7?.012:shop||t===9?.012:.03,g=t<=6||t===8||t===14?.065:.012; // lip hides the cut edge
b.box(-g,e,-(shop?0:g),a(1,g),0,s,lt,'FLRT').box(a(1,-e),a(1,g),-(shop?0:g),a(1,g),0,s,lt,'FLRT').box(e,a(1,-e),a(1,-e),a(1,g),0,s,lt,'FTB');if(!shop)b.box(e,a(1,-e),-g,e,0,s,lt,'FTB');
if(t<=6||t===8||t===14)if(t!==3)b.box(-.12,a(1,.12),-.13,-.065,0,.10,M.C,'FLRTB');
const F=.055,z0=a(-1,.008),z1=a(-1,.06),nm=o[5],tr=o[6];
if(t===9){b.quad([[X0,Y0,z0],[X1,Y0,z0],[X1,Y1,z0],[X0,Y1,z0]],[0,0,1],M.PANE);b.box(0,a(1),1.02,1.07,-.10,-.05,M.B,'FKTB').box(0,a(1),.08,.11,-.09,-.06,M.B,'FKTB');bars(b,15,.1,1.03,-.075,.010);return b}
b.quad([[X0,Y0,z0],[X1,Y0,z0],[X1,Y1,z0],[X0,Y1,z0]],[0,0,1],M.PANE);
if(t===4){for(const sx of[0,1]){const A=sx?a(1):a(0),q=sx?1:-1,p0=[A[0],q*.02],p1=[A[0]+q*.46,q*.02];b.box(sx?p0:p1,sx?p1:p0,0,a(1),.012,.05,M.WOOD,'FLRTB')}}
if(t!==16&&t!==4&&t!==12){b.box(0,F,0,a(1),z0,z1,M.B,'FR').box(a(1,-F),a(1),0,a(1),z0,z1,M.B,'FL').box(F,a(1,-F),a(1,-F),a(1),z0,z1,M.B,'FB').box(F,a(1,-F),0,F,z0,z1,M.B,'FT');for(let i=1;i<=nm;i++){const k=i/(nm+1);b.box([k,-.026],[k,.026],F,a(1,-F),z0,z1,M.B,'FLR')}if(tr)b.box(F,a(1,-F),[tr,-.025],[tr,.025],z0,z1,M.B,'FTB')}
if(t===10){b.box(0,a(1),a(1,-.34),a(1),a(-1,.02),-.05,M.SHUT,'FB').box(0,.06,0,a(1,-.34),a(-1,.02),-.10,M.GALV,'FR').box(a(1,-.06),a(1),0,a(1,-.34),a(-1,.02),-.10,M.GALV,'FL')}
if(t===12)b.box(.0,a(1),0,.07,z0,a(-1,.045),M.GALV,'FT').box(0,.06,0,a(1),z0,z1,M.GALV,'FR').box(a(1,-.06),a(1),0,a(1),z0,z1,M.GALV,'FL');
if(t===11||t===15)for(const k of[.44,.56])b.box([k,-.012],[k,.012],.85,1.35,a(-1,.07),a(-1,.11),M.INOX,'FLRTB');
if(shop)b.box(-.05,a(1,.05),-.16,.012,D,.32,M.CONC,'FLRT');return b}
/** balcony; size = w, rail height (or cage height), depth. kinds: 0 bars 1 glass 2 solid 3 cage 4 ornamental */
function balcony(k){const b=new PB(),S=k===2?M.A:M.C;b.box(0,a(1),-.15,0,0,a(1),S,'FLRTB');b.box(-.02,a(1,.02),-.15,-.09,0,a(1,.02),S,'FLR');const z=[1,-.05],x0=a(0,.05),x1=a(1,-.05);
if(k===2){b.box(0,a(1),0,a(1,-.06),[1,-.1],[1,0],M.A,'FK').box(0,.1,0,a(1,-.06),0,[1,-.1],M.A,'LR').box(a(1,-.1),a(1),0,a(1,-.06),0,[1,-.1],M.A,'LR').box(-.03,a(1,.03),a(1,-.06),a(1),[1,-.13],[1,.03],M.C,'FKLRTB').box(-.03,.13,a(1,-.06),a(1),0,[1,-.13],M.C,'LRT').box(a(1,-.13),a(1,.03),a(1,-.06),a(1),0,[1,-.13],M.C,'LRT');for(let i=0;i<3;i++)b.box([(i+.12)/3,0],[(i+.88)/3,0],.18,a(1,-.2),a(1),[1,.025],M.C,'FLRTB');return b}
const top=k===1?M.INOX:M.B,r=k===1?.028:.022;
b.box(x0,x1,a(1,-.045),a(1),[1,-.05-r],[1,-.05+r],top,'FKTB').box([0,.05-r],[0,.05+r],a(1,-.045),a(1),0,z,top,'LRTB').box([1,-.05-r],[1,-.05+r],a(1,-.045),a(1),0,z,top,'LRTB');
if(k===1){for(let i=0;i<4;i++){const q=i/4,u=[q,.065-q*.1],v=[q+.25,.035-(q+.25)*.1];b.dbl([[u,.08,z],[v,.08,z],[v,a(1,-.07),z],[u,a(1,-.07),z]],[0,0,1],M.GLASS)}for(const X of[x0,x1])b.dbl([[X,.08,.05],[X,.08,[1,-.1]],[X,a(1,-.07),[1,-.1]],[X,a(1,-.07),.05]],[-1,0,0],M.GLASS);bars(b,4,0,a(1,-.04),z,.02,M.INOX,x0,x1);return b}
b.box(x0,x1,.07,.095,[1,-.062],[1,-.038],M.B,'FKTB').box(.038,.062,.07,.095,0,z,M.B,'LRTB').box([1,-.062],[1,-.038],.07,.095,0,z,M.B,'LRTB');
if(k===3){for(const h of[.34,.60,.80]){b.box(x0,x1,[h,-.012],[h,.012],[1,-.062],[1,-.038],M.B,'FKTB');b.box(.038,.062,[h,-.012],[h,.012],0,z,M.B,'LRTB');b.box([1,-.062],[1,-.038],[h,-.012],[h,.012],0,z,M.B,'LRTB')}bars(b,22,.08,a(1,-.04),z,.008,M.B,x0,x1);side(b,4,.08,a(1,-.04),[0,.05],.008);side(b,4,.08,a(1,-.04),[1,-.05],.008);for(let i=1;i<6;i++)b.box([i/6,-.01],[i/6,.01],a(1,-.03),a(1,-.01),0,z,M.B,'LRTB');return b}
if(k===4){bars(b,16,.08,a(1,-.04),z,.011,M.B,x0,x1);b.box(x0,x1,[.74,-.01],[.74,.01],[1,-.06],[1,-.04],M.B,'FKTB');for(let i=0;i<8;i++){const m0=[(i+.5)/8,.05-(i+.5)/8*.1],R=.085,h=[.41,0];const pt=t=>[[m0[0],m0[1]+Math.cos(t)*R],[h[0],h[1]+Math.sin(t)*R*1.9],z];for(let j=0;j<8;j++){const t0=j/8*6.2832,t1=(j+1)/8*6.2832,q=(t,s)=>{const w=pt(t);w[0]=[w[0][0],w[0][1]+Math.cos(t)*s];w[1]=[w[1][0],w[1][1]+Math.sin(t)*s];return w};b.dbl([q(t0,.0),q(t0,.02),q(t1,.02),q(t1,.0)],[0,0,1],M.B)}}side(b,4,.08,a(1,-.04),[0,.05],.011);side(b,4,.08,a(1,-.04),[1,-.05],.011);return b}
bars(b,34,.08,a(1,-.04),z,.0085,M.B,x0,x1);side(b,7,.08,a(1,-.04),[0,.05],.0085);side(b,7,.08,a(1,-.04),[1,-.05],.0085);return b}
const farT=(g,k)=>{for(let i=0;i<g.m.length;i++)g.m[i]+=k;return g};
function balconyFar(solid){const b=new PB();b.box(0,a(1),-.15,0,0,a(1),M.C,'FLRTB');if(solid)b.box(0,a(1),0,a(1),[1,-.1],a(1),M.A,'FKLRT').box(0,.1,0,a(1),0,a(1),M.A,'L').box(a(1,-.1),a(1),0,a(1),0,a(1),M.A,'R');else{b.dbl([[.05,0,[1,-.05]],[a(1,-.05),0,[1,-.05]],[a(1,-.05),a(1),[1,-.05]],[.05,a(1),[1,-.05]]],[0,0,1],M.RAIL).dbl([[.05,0,0],[.05,0,[1,-.05]],[.05,a(1),[1,-.05]],[.05,a(1),0]],[-1,0,0],M.RAIL).dbl([[a(1,-.05),0,0],[a(1,-.05),0,[1,-.05]],[a(1,-.05),a(1),[1,-.05]],[a(1,-.05),a(1),0]],[-1,0,0],M.RAIL)}return farT(b,64)}
/** sloping canopy; size = w, drop, depth; y0 is the high edge at the wall */
function awning(m,far){const b=new PB(),n=[0,.94,.33],q=n.map(v=>-v);b.quad([[0,a(-1),a(1)],[a(1),a(-1),a(1)],[a(1),0,.02],[0,0,.02]],n,m).quad([[a(1),a(-1,-.03),a(1)],[0,a(-1,-.03),a(1)],[0,-.03,.02],[a(1),-.03,.02]],q,m);
if(m===M.FAB)b.dbl([[0,a(-1,-.24),a(1)],[a(1),a(-1,-.24),a(1)],[a(1),a(-1),a(1)],[0,a(-1),a(1)]],[0,0,1],m);else b.box(0,a(1),a(-1,-.06),a(-1,.01),[1,-.02],[1,.015],M.GALV,'FKB');
if(!far)for(const x of[.12,a(1,-.12),a(.5)]){const X=c(x),l=[X[0],X[1]-.018],r=[X[0],X[1]+.018];b.dbl([[l,a(-1,-.75),.02],[r,a(-1,-.75),.02],[r,a(-1,-.03),[1,-.08]],[l,a(-1,-.03),[1,-.08]]],[0,-.6,.8],M.GALV).box(l,r,a(-1,-.8),0,.0,.035,M.GALV,'FLR')}
return farT(b,far?64:0)}
function ac(){const b=new PB();b.box(0,a(1),0,a(1),.06,a(1),M.WHITE,'FKLRTB',M.ACF);for(const x of[.12,a(1,-.12)]){const X=c(x);b.box([X[0],X[1]-.015],[X[0],X[1]+.015],-.05,0,0,a(1,.02),M.GALV,'FLRTB').box([X[0],X[1]-.015],[X[0],X[1]+.015],-.35,0,0,.03,M.GALV,'FLR')}b.box(a(1,.03),a(1,.075),-.55,.22,0,.045,M.WHITE,'FLR');return farT(b,0)}
const one=f=>{const b=new PB();f(b);return b};
/** piece table: near = LOD0 mesh, far = mesh for the simple tier (same:true → one mesh for both), shadow = casts */
export function pieces(){const P={};for(let t=1;t<=16;t++)P['o'+t]={near:unit(t),shadow:t===9||t===10||t===15};
for(let k=0;k<5;k++)P['b'+k]={near:balcony(k),farKey:k===2?'bfs':'bfr',shadow:true};P.bfr={far:balconyFar(false)};P.bfs={far:balconyFar(true)};
P.awC={near:awning(M.CORR),farKey:'awCf',shadow:true};P.awCf={far:awning(M.CORR,true)};P.awF={near:awning(M.FAB),farKey:'awFf',shadow:true};P.awFf={far:awning(M.FAB,true)};
const both=(k,f,shadow=true)=>{const g=one(f);P[k]={near:farT(g,128),same:true,shadow}};
both('signH',b=>b.box(0,a(1),0,a(1),0,a(1),M.GALV,'FLRTB',M.SIGNH));
both('signV',b=>{b.quad([[a(0),0,0],[a(0),0,a(1)],[a(0),a(1),a(1)],[a(0),a(1),0]],[-1,0,0],M.SIGNV).quad([[a(1),0,a(1)],[a(1),0,0],[a(1),a(1),0],[a(1),a(1),a(1)]],[1,0,0],M.SIGNV).box(0,a(1),0,a(1),0,a(1),M.GALV,'FKTB');for(const y of[.2,.8])b.box([.5,-.02],[.5,.02],[y,-.02],[y,.02],-.3,0,M.GALV,'LRTB')});
both('box',b=>b.box(0,a(1),0,a(1),0,a(1),M.A,'FKLRTB'));both('boxC',b=>b.box(0,a(1),0,a(1),0,a(1),M.TILE,'FKLRTB'));both('mbox',b=>b.box(0,a(1),0,a(1),0,a(1),M.B,'FKLRTB'));
both('tank',b=>{b.cyl('x',14,M.INOX);for(const k of[.2,.8]){b.box([k,-.03],[k,.03],-.9,a(0,.12),a(.06),a(.06,.05),M.GALV,'FKLR').box([k,-.03],[k,.03],-.9,a(0,.12),a(.94,-.05),a(.94),M.GALV,'FKLR').box([k,-.03],[k,.03],0,.05,a(.06),a(.94),M.GALV,'LRTB')}b.box([.5,-.12],[.5,.12],a(1,-.03),a(1,.07),[.5,-.12],[.5,.12],M.INOX,'FKLRT')});
both('tankV',b=>{b.cyl('y',14,M.INOX,a(0),a(1),true);b.box(a(.05),a(.95),-.7,-.62,a(.05),a(.95),M.GALV,'FKLRT').box(a(.1),a(.1,.05),-.7,0,a(.1),a(.1,.05),M.GALV,'FKLR').box(a(.9,-.05),a(.9),-.7,0,a(.1),a(.1,.05),M.GALV,'FKLR').box(a(.1),a(.1,.05),-.7,0,a(.9,-.05),a(.9),M.GALV,'FKLR').box(a(.9,-.05),a(.9),-.7,0,a(.9,-.05),a(.9),M.GALV,'FKLR')});
P.ac={near:ac(),farKey:'acf',shadow:true};P.acf={far:one(b=>farT(b.box(0,a(1),0,a(1),0,a(1),M.WHITE,'FLRTB',M.ACF),64))};
P.pipe={near:one(b=>{b.cyl('y',6,M.B,0,a(1),false);for(const k of[.2,.5,.8])b.box(-.01,a(1,.01),[k,-.015],[k,.015],a(-.3),a(1,.01),M.GALV,'FLRTB')})};
const card=(b,x0,x1,z0,z1,n)=>b.dbl([[x0,0,z0],[x1,0,z1],[x1,a(1),z1],[x0,a(1),z0]],n,M.LEAF);
P.plant={near:one(b=>{card(b,a(0),a(1),a(.5),a(.5),[0,.5,.86]);card(b,a(.15),a(.85),a(0),a(1),[-.6,.5,.6]);card(b,a(.15),a(.85),a(1),a(0),[.6,.5,.6])}),shadow:false};
P.fern={near:one(b=>{card(b,a(0),a(1),a(1),a(1),[0,.4,.9]);card(b,a(.02),a(.98),a(.55),a(.7),[0,.5,.86])})};
P.pot={near:one(b=>b.box(0,a(1),0,a(1),0,a(1),M.B,'FKLRT')),shadow:false};
P.cloth={near:one(b=>{card(b,a(0),a(1),a(.5),a(.5),[0,.2,.97]);b.box(-.06,a(1,.06),a(1,-.02),a(1),a(.5,-.01),a(.5,.01),M.INOX,'FKTB')})};
P.grille={near:one(b=>{bars(b,9,0,a(1),.04,.0065);for(const h of[0,.25,.5,.75,1])b.box(-.01,a(1,.01),[h,-.009],[h,.009],.03,.05,M.B,'FKTB')})};
P.meter={near:one(b=>b.box(0,a(1),0,a(1),0,a(1),M.GALV,'FLRTB',M.METER))};P.poster={near:one(b=>b.box(0,a(1),0,a(1),0,a(1),M.WHITE,'FLRTB',M.POST))};
P.flag={near:one(b=>{b.dbl([[-.012,0,.0],[.012,0,.0],[.012,1.55,.95],[-.012,1.55,.95]],[0,-.5,.86],M.INOX).dbl([[0,0,0],[0,0,.012],[0,1.55,.962],[0,1.55,.95]],[-1,0,0],M.INOX);b.dbl([[0,.42,.42],[.05,.30,1.22],[.02,.94,1.30],[0,1.50,.92]],[-1,0,0],M.FLAG)})};
P.rail={near:one(b=>{bars(b,22,0,a(1,-.03),a(.5),.009);b.box(0,a(1),a(1,-.04),a(1),a(.5,-.022),a(.5,.022),M.B,'FKLRTB').box(0,a(1),.08,.11,a(.5,-.015),a(.5,.015),M.B,'FKTB')}),farKey:'railf'};P.railf={far:one(b=>farT(b.dbl([[a(0),0,a(.5)],[a(1),0,a(.5)],[a(1),a(1),a(.5)],[a(0),a(1),a(.5)]],[0,0,1],M.RAIL),64))};
P.tube={near:one(b=>b.box(0,a(1),0,a(1),0,a(1),M.WHITE,'FLRB',M.GLOW))};
const out={};for(const k in P){const q=P[k];out[k]={near:q.near?.done(),far:q.far?.done(),farKey:q.same?k:q.farKey,same:!!q.same,shadow:!!q.shadow}}return out}

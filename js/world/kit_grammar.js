// kit_grammar.js — District 7 street grammar: which kind of area a building stands in and how its fronts are divided. Pure logic (node-safe).
// zones: old  = tube-house streets (Nguyễn Thị Thập, Lê Văn Lương, Lâm Văn Bền, Tân Phú, Tân Quy…): every house different
//        shop = Phú Mỹ Hưng shop rows (Hưng Gia, Hưng Phước, Phạm Văn Nghị…): uniform rows, glazed shops, tidy fascias
//        town = Phú Mỹ Hưng garden townhouses (Mỹ …, Nam …): row design, small walled yard, tiled roof
//        villa= villa compounds (Phú Gia, Mỹ Giang, Mỹ Tú…): as town, wider, with side garden walls
import {hash2} from './util.js';
import {CF,LAYER as T} from '../render/facade.js';
const VILLA=/biệt thự|Mỹ Giang|Phú Gia|Thung Lũng|Mỹ Quang|Nam Quang|Bertrand|Luther|Morison/i,TOWN=/^Khu (phố|Mỹ)|^Nội khu|^Mỹ |^Nam |Nguyễn Cao|Nguyễn Bính|Trần Văn Trà|Phan Văn Chương|Đô Đốc Tuyết|Raymondienne/i,
SHOP=/^Hưng |Phạm Văn Nghị|Bùi Bằng Đoàn|Phan Khiêm Ích|Lê Văn Thiêm|Cao Triều Phát|Đặng Đại Độ|Nguyễn Đức Cảnh|Phạm Thái Bường|Hà Huy Tập|Nguyễn Khắc Viện|Tôn Dật Tiên|Hoàng Văn Thái|Tân Trào|Raymond/i,
MAIN=/Nguyễn Thị Thập|Lê Văn Lương|Lâm Văn Bền|Mai Văn Vĩnh|Nguyễn Hữu Thọ|Huỳnh Tấn Phát|Tân Mỹ|Bế Văn Cấm|Số 17|Đường số 15|Nguyễn Văn Linh/i;
/** Phú Mỹ Hưng new town, from the map: south of Nguyễn Văn Linh plus the Hưng blocks north of it */
export const inPMH=(x,z)=>x>-640&&z>(x>520?-150:-370)&&!(x<-420&&z<-330);
export function zoneOf(x,z,road){const pmh=inPMH(x,z);if(!pmh)return'old';if(VILLA.test(road))return'villa';if(TOWN.test(road))return'town';if(SHOP.test(road))return'shop';return z>420?'town':'shop'}
export const isMain=(road,w)=>MAIN.test(road)||w>=11;
/** nearest road name within ~30 m */
export class RoadNames{constructor(roads){this.h=new Map();for(const r of roads||[]){for(let i=1;i<r.pts.length;i++){const a=r.pts[i-1],b=r.pts[i],l=Math.hypot(b[0]-a[0],b[1]-a[1]),n=Math.max(1,Math.ceil(l/8));for(let k=0;k<n;k++){const x=a[0]+(b[0]-a[0])*k/n,z=a[1]+(b[1]-a[1])*k/n,q=Math.floor(x/30)*4096+Math.floor(z/30);let e=this.h.get(q);if(!e)this.h.set(q,e=[]);e.push(x,z,r)}}}}
at(x,z){let b=null,bd=60;const i=Math.floor(x/30),j=Math.floor(z/30);for(let p=-1;p<2;p++)for(let q=-1;q<2;q++){const e=this.h.get((i+p)*4096+j+q);if(e)for(let k=0;k<e.length;k+=3){const d=Math.hypot(e[k]-x,e[k+1]-z)-e[k+2].width/2+(e[k+2].name?0:3);if(d<bd){bd=d;b=e[k+2]}}}return b}}
const pick=(a,r)=>a[Math.floor(r()*a.length)],w=(r,...q)=>{let s=0;for(let i=1;i<q.length;i+=2)s+=q[i];let t=r()*s;for(let i=0;i<q.length;i+=2)if((t-=q[i+1])<0)return q[i];return q[0]};
const PAINT=[0xf1eee6,0xece6d6,0xe6dcc2,0xf0e4bf,0xe8d29a,0xd8b766,0xd3e2d5,0xbcd6cf,0xc9d8e2,0xa9c3d6,0xeacdbb,0xdba68c,0xc4bfb4,0x9d9b96,0x77716a,0xb59a7c,0xf4f2ee,0xe9e4da],PW=[9,9,7,7,5,3,4,3,5,3,4,1.5,5,3,1.5,2,9,8];
const paint=r=>{let s=0;for(const v of PW)s+=v;let t=r()*s;for(let i=0;i<PW.length;i++)if((t-=PW[i])<0)return PAINT[i];return PAINT[0]};
const TILES=[0xe9e6df,0xd8cdb8,0xb9c3c8,0x8f4b3c,0x7a5a45,0xa9b7a2,0x6f7f8c,0xe3d5b0],FRAME=[0xe8e8e4,0xe8e8e4,0x9da3a6,0x4a3526,0x5b3a22,0x2b2e31,0x35506a,0x3f5c48,0x7c8084],RAIL=[0x26282a,0x26282a,0xe6e4dd,0x5a4a3a,0x7d8388,0x34505a,0x8c8f90,0x6b2f26],SHUT=[0x9aa3a8,0x9aa3a8,0x5f7f95,0x7f8f7a,0xb0a890,0x3f6a8f,0xc4c6c4,0x4f6f5a];
const PMHC=[0xf0e7d3,0xeadcbc,0xf3efe6,0xe4c99a,0xdcb48e,0xefe9dd,0xd9cdb6,0xe9d9c4],AC=()=>0;
const jit=(c,r,k=.06)=>{const f=1+(r()-.5)*2*k,q=v=>Math.min(255,Math.round(v*f));return q(c>>16&255)<<16|q(c>>8&255)<<8|q(c&255)};
// neighbours never share a sign: walk through the atlas in a scrambled order
let sg=0;const nextSign=p=>{sg++;return p?32+sg*7%16:sg*11%32};export const resetSigns=()=>{sg=0};
/** front of a row house. o:{L,fl,h,zone,main,d(road distance),R(house rng),B(row rng)} → {hdr,cells,spec} */
export function rowHouse(o){const{L,fl,zone,main,R,B}=o,pmh=zone!=='old',G=pmh?B:R; // rows in the new town share one design
const nG=L<6.4?1:Math.round(L/4.6),gh=pmh?(zone==='shop'?4.1:3.7):3.75+R()*.65,st=pmh?3.35:3.2+R()*.32;
const wall=pmh?(zone==='shop'?pick([0xf0ece2,0xe9ddc4,0xe2d2b6,0xd9d6cf,0xeee3cf],G):pick(PMHC,G)):jit(paint(R),R,.05),trim=pmh?0xf2eee4:w(R,0xf0ede4,5,wall,3,0xd6cfc0,2),frame=pmh?pick([0xe6e6e2,0x5b3a22,0x2f3336,0x4a3526],G):pick(FRAME,R),tiled=!pmh&&R()<.27;
const age=pmh?.12+.25*R():Math.min(1,.12+R()*R()*1.05+(main?0:.1)),shop=zone==='shop'?(main||o.d<16)&&R()<.93:zone==='old'&&o.d<14&&R()<(main?.93:.36);
const nU=L<3.3?1:L<6.4?w(G,1,4,2,6):Math.round(L/2.7),des=pmh?(zone==='shop'?w(G,'pic',3,'bal2',3,'win',3):w(G,'bal1',4,'bal2',5,'win',1)):w(R,'bal1',26,'bal2',20,'win',22,'pic',12,'vent',9,'slim',7,'solid',8);
const bal=des!=='win'&&des!=='slim'&&!(des==='pic'&&G()<.45),railT=pmh?(zone==='shop'?w(G,0,3,1,4,2,2):w(G,2,4,0,3,4,3)):w(R,0,46,1,13,2,16,4,25),cage=!pmh&&bal&&R()<.17,railD=pmh?1:.7+Math.round(R()*8)*.05,rail=pmh?(railT===1?0xb8bcbe:pick([0x2b2d2f,0x3a3027,0xe6e4dd],G)):pick(RAIL,R);
const row=f=>{const a=[];for(let i=0;i<nU;i++){const r=R();let t=des==='bal1'||des==='bal2'?(nU===1?3:(i&1)===(fl&1)?3:1):des==='pic'||des==='solid'?(nU===1?5:i?3:5):des==='vent'?(nU===1?(f&1?6:3):i?6:3):des==='slim'?2:nU===1?8:1;if(!pmh&&f===fl-1&&fl>3&&R()<.16)t=6;
let k=0;if(bal)k|=CF.BALC;if(R()<(pmh?.18:.36)&&t!==6)k|=CF.AC|(R()<.5?CF.ACR:0);if(R()<.4)k|=CF.CURTAIN;if(bal&&R()<(pmh?.55:.42))k|=CF.PLANT;if(!bal&&t<=2&&!pmh&&R()<.55)k|=CF.GRILLE;if(!bal&&(pmh?G()<.5:R()<.5))k|=CF.HOOD;if(bal&&!pmh&&R()<.2)k|=CF.CLOTH;a.push([t,Math.floor(r*255),k,0])}return a};
const cells=[],style=[];for(let i=0;i<nG;i++){const r=R();let t=13,s=0;if(shop){t=pmh?(r<.86?11:12):r<.46?10:r<.72?11:12;s=1+nextSign(pmh)}else if(nG>1&&i)t=1;cells.push([t,Math.floor(R()*255),0,s])}
const rows=Math.max(1,fl-1);for(let f=1;f<=rows;f++)cells.push(...row(f));
const sY=Math.min(gh-1.08,2.95)+.04,sH=pmh?Math.min(.80,gh-.2-sY):Math.min(L/nG/3.9,(bal?gh-.17-sY:gh+.25-sY));
const gw=shop?(pmh?0xd9d4c8:R()<.5?wall:pick(TILES,R)):wall,gL=shop&&(pmh||R()<.45)?T.granite:!pmh&&R()<.3?T.tile:tiled?T.tile:0;
return{shop,bal,cage,des,nG,nU,shutter:pick(SHUT,R),fl,gh,st,H:gh+(fl-1)*st,wall,trim,frame,rail,railT,railD,age,pmh,cells,hdr:{nG,nU,rows,flags:(R()<.6||pmh?2:0),wall:tiled?pick(TILES,R):wall,wallL:tiled?T.tile:0,trim,age,frame,gh,ground:gw,groundL:gL,rail,railT:cage?3:railT,railD,signY:sY,signH:sH}}}
/** repeating façade of a larger building; style 1 apartment 2 office 5 school 6 mall. o:{L,fl,h,style,B(building rng),shops,name} */
export function block(o){const{L,style,B,shops}=o,D=o.design;const fl=o.fl,bayN=[0,D.bay,D.bay,0,0,3.7,6][style],nU=Math.max(1,Math.min(250,Math.round(L/bayN))),gh=D.gh,st=Math.max(2.6,(o.H-gh)/Math.max(1,fl-1));
const nG=Math.max(1,Math.min(250,Math.round(L/(style===2?5.2:style===5?3.7:style===6?7:5.6)))),cells=[];
for(let i=0;i<nG;i++)cells.push(style===5?[i%5===2?13:14,B()*255|0,0,0]:shops?[style===1&&D.arcade?15:B()<.9?11:12,B()*255|0,0,style===2?(B()<.12?33+(B()*16|0):0):1+nextSign(true)]:[style===1?(B()<.3?13:8):11,B()*255|0,0,0]);
const rows=style===1?2:1;for(let r=0;r<rows;r++)for(let i=0;i<nU;i++){let t=0,k=0;if(style===1){const q=D.pat[i%D.pat.length];t=q;if(q!==9&&B()<.5)k|=CF.AC|(i&1?CF.ACR:0);if(B()<.35)k|=CF.CURTAIN}else if(style===2)t=7;else if(style===5)t=14;else{const u=Math.floor(i/3);if(i%3===0)o._g=B()<.5;t=o._g?7:0}cells.push([t,B()*255|0,k,0])}
return{fl,gh,st,H:gh+(fl-1)*st,nG,nU,cells,hdr:{nG,nU,rows,flags:style===1||style===5?2:0,wall:D.wall,wallL:D.layer,trim:D.trim,age:D.age,frame:D.frame,gh,ground:D.ground,groundL:D.groundL,rail:D.rail,railT:D.railT,railD:.8,signY:Math.min(gh-1.08,2.95)+.06,signH:.85}}}
export function design(style,B,zone,h){const P=(...a)=>pick(a,B);
if(style===1){const k=B();return{bay:P(3.2,3.5,3.8),gh:zone==='old'?4:4.8,arcade:B()<.55,pat:k<.3?[9,8]:k<.55?[9,8,8]:k<.75?[8,9,9,8]:[9,8,2],wall:P(0xf0ece2,0xefe6d2,0xe9dcc0,0xe7e6e2,0xf2efe8,0xe3cfae),layer:0,trim:P(0xf4f1ea,0xdcd6ca),accent:P(0xb9764c,0xc98d5a,0x8f9aa0,0xa9583a,0xb8a27e,0x6d7a80),age:.12+B()*.35,frame:P(0xe6e6e2,0x5a5f62,0x3c4043),ground:P(0xcdc5b4,0xb9b2a4,0xd9d3c6),groundL:T.granite,rail:P(0x2e3134,0xdedcd4,0x6d7276),railT:B()<.45?1:0,roof:h<26&&B()<.6?'hip':'flat'}}
if(style===2){const k=B();return{bay:P(1.5,1.6,3.0),gh:5,wall:k<.35?0xd7d8d6:k<.6?0x4d5356:k<.8?0xc9c0b0:0x8f979b,layer:k<.7?2:T.granite,trim:0xd6d6d2,accent:P(0x5b6268,0xb9bec2,0x2f4a5a),age:.1+B()*.2,frame:P(0x3b4043,0x9ea4a7,0x23272a),ground:P(0x4b4946,0x9c968b,0x6a6661),groundL:T.granite,rail:0,railT:0,fin:P('v','h','none','h'),roof:'flat'}}
if(style===5)return{bay:3.7,gh:3.8,wall:P(0xe9c978,0xf0e6c8,0xe6d5a0,0xeef0ee),layer:0,trim:0xf3f0e8,accent:P(0x2f6a9a,0xa9583a),age:.25+B()*.35,frame:P(0x2c5f86,0x3a6a55,0xe6e6e2),ground:P(0xd9b464,0xd9d3c6),groundL:0,rail:0x2f6a9a,railT:0,roof:B()<.5?'hip':'flat'};
return{bay:6,gh:6,wall:P(0xeeeeea,0xe2ded4,0xd5dadd),layer:0,trim:0xf0f0ec,accent:P(0xc2442e,0x1f7a8c,0xe08b27),age:.12,frame:0x8d9396,ground:0x8b867c,groundL:T.granite,rail:0,railT:0,roof:'flat'}}

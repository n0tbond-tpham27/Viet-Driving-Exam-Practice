// facade.js — every building surface: LOD1/LOD2 wall shader and the LOD0 kit-piece shader. Both read the same per-wall "cell" records,
// so a window painted by the wall shader sits exactly where the 3D window unit appears when you come close.       (owner: buildings)
//
// Plain walls (any producer): aBld as documented at the top of materials.js.
// Coded walls (js/world/buildings.js only): aBld = (floors+seed, style + 16*(offset+1), wall length, upper storey height); offset = first texel in uCells.
// Textured surface (roofs, parapets, trims): aBld = (layer, 7, rgb packed r*65536+g*256+b (sRGB), tile size in m); uv in metres.
import * as THREE from 'three';
import { U, COMMON_GLSL } from './shared.js';

export const LAYER = { plaster: 0, weathered: 1, concrete: 2, brick: 3, tile: 4, granite: 5, shutter: 6, corr: 7, wood: 8, rooftile: 9, vent: 10, mask: 11 };
export const LAYERS_N = 12;
// ── openings: [max width, max share of the bay, height, sill, recess, mullions, transom 0..1 (0 none), pane kind]
// pane kinds: 0 glass room · 1 open shop · 2 roll shutter · 3 timber louvres · 4 vent blocks · 5 steel gate · 6 office glass · 7 glazed shop · 8 loggia
export const OP = [null,
  /* 1 two-leaf window   */[1.5, .74, 1.45, .92, .15, 1, .0, 0], /* 2 narrow window    */[.75, .6, 1.3, 1.0, .15, 0, .72, 0],
  /* 3 balcony doors     */[2.3, .74, 2.35, .04, .16, 3, .8, 0], /* 4 louvred shutters */[1.2, .6, 1.6, .8, .12, 1, 0, 3],
  /* 5 picture glass     */[3.4, .86, 1.95, .5, .10, 2, 0, 0], /* 6 vent-block panel */[1.4, .6, 1.8, .7, .08, 0, 0, 4],
  /* 7 office band       */[9, .485, 2.5, .72, .06, 0, 0, 6], /* 8 flat window      */[1.9, .66, 1.5, .85, .16, 2, 0, 0],
  /* 9 loggia            */[3.2, .84, 2.45, .02, 1.15, 0, 0, 8], /*10 shop open        */[99, .465, 2.95, 0, .36, 0, 0, 1],
  /*11 shop glazed       */[99, .465, 2.95, 0, .22, 3, .78, 7], /*12 shop shuttered   */[99, .465, 2.85, 0, .14, 0, 0, 2],
  /*13 house gate        */[3.4, .44, 2.6, 0, .28, 1, 0, 5], /*14 school window    */[2.6, .8, 1.6, .9, .12, 3, .7, 0],
  /*15 arcade opening    */[99, .44, 3.0, 0, 2.2, 3, .8, 7], /*16 blind panel      */[99, .47, 2.6, .4, .05, 0, 0, 4]];
/** per-cell seed 0..250, identical to the shader's (integers only) */
export const cellSeed = (s, cx, fy, sb) => (s * 7 + cx * 37 + fy * 101 + sb * 13) % 251;
/** trade behind each fascia sign (index = atlas sign 0..47): 1 grocery 2 eatery 3 office/clinic/school 4 café 5 phones/gold/optics 6 pharmacy 7 clothes 8 workshop 9 salon 10 florist 11 lounge/gym */
export const TRADE = [2,4,1,6,8,2,9,2, 2,5,7,8,4,2,3,3, 11,8,5,7,2,3,5,2, 10,2,8,1,1,2,8,8, 2,9,4,4,3,4,3,3, 3,1,9,1,6,4,3,11];
/** share of each trade that is shut at night */
export const SHUT_AT_NIGHT = [0, .15, .05, .60, .10, .25, .15, .35, .55, .30, .50, 0];
/** same rule as fxShut() in the shader; sd = cellSeed 0..250, id = sign index + 1 */
export const shutAtNight = (sd, id) => id > 0 && (sd * 73 % 251) < 251 * SHUT_AT_NIGHT[TRADE[id - 1]];
/** opening rectangle inside a cell: {hw, y0, y1, dep}; same arithmetic as fxDim() below */
export function opening(type, bay, st) { const o = OP[type]; const hw = o[0] > 9 ? bay * o[1] : Math.min(o[0] * .5, bay * (o[1] > .5 ? o[1] * .5 : o[1])), top = type >= 10 && type !== 14 && type !== 16 ? Math.min(o[2], st - 1.08) : Math.min(o[3] + o[2], st - .26); return { hw, y0: o[3], y1: top, dep: o[4] }; }
export const HDR = 7;   // header texels per wall
export const CF = { AC: 1, ACR: 2, CURTAIN: 4, BALC: 8, PLANT: 16, GRILLE: 32, HOOD: 64, CLOTH: 128 };

// ── growing store behind uCells
export class CellStore {
  constructor() { this.a = new Uint8Array(1 << 18); this.n = 0; }
  put(r, g, b, a) { let k = this.n * 4; if (k + 4 > this.a.length) { const q = new Uint8Array(this.a.length * 2); q.set(this.a); this.a = q; } this.a[k] = r; this.a[k + 1] = g; this.a[k + 2] = b; this.a[k + 3] = a; return this.n++; }
  /** h:{nG,nU,rows,flags,wall,wallL,trim,age,frame,gh,ground,groundL,rail,railT,railD,signY,signH,sb(0..250)}; colours 0xrrggbb. cells: rows of [type,seed,flags,aux]: ground row then `rows` upper rows */
  wall(h, cells) { const rgb = (c, a) => this.put(c >> 16 & 255, c >> 8 & 255, c & 255, Math.max(0, Math.min(255, Math.round(a)))), o = this.put(h.nG, h.nU, h.rows, h.flags || 0);   // flags: 1 blank wall · 2 floor bands · 4 no 3D units (openings stay painted)
    rgb(h.wall, h.wallL); rgb(h.trim, h.age * 255); rgb(h.frame, (h.gh - 2.5) / .02); rgb(h.ground, h.groundL); rgb(h.rail || 0, (h.railT || 0) + 8 * Math.round(((h.railD || .8) - .4) / .05)); this.put(Math.round((h.signY || 0) / .03), Math.round((h.signH || 0) / .01), 0, h.sb);
    for (const c of cells) this.put(c[0], c[1], c[2], c[3]); return o; }
  texture() { const w = 1024, h = Math.max(1, Math.ceil(this.n / w)), d = new Uint8Array(w * h * 4); d.set(this.a.subarray(0, this.n * 4)); this.a = d; const t = new THREE.DataTexture(d, w, h); t.needsUpdate = true; return t; }
}

// ── shared textures (loaded once per page, relative to this file)
const flat = (r, g, b, srgb) => { const d = new Uint8Array(LAYERS_N * 4); for (let i = 0; i < LAYERS_N; i++) d.set([r, g, b, 255], i * 4); const t = new THREE.DataArrayTexture(d, 1, 1, LAYERS_N); t.wrapS = t.wrapT = THREE.RepeatWrapping; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
const zero = new THREE.DataTexture(new Uint8Array(4), 1, 1); zero.needsUpdate = true;
U.uCells = { value: zero }; U.uFacC = { value: flat(228, 228, 228, true) }; U.uFacN = { value: flat(128, 128, 215) }; U.uSigns = { value: zero };
U.uKit = { value: new THREE.Vector4(0, -999, 0, 0) }; U.uKitF = { value: 0 };   // eye xyz + LOD0 radius; radius of the simple pieces
let loading = null;
export function loadFacadeTextures() {
  if (loading || typeof document === 'undefined') return loading || Promise.resolve();
  const url = f => new URL('../../assets/tex/facade_kit/' + f, import.meta.url).href;
  const img = f => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('missing ' + f)); i.src = url(f); });
  const strip = async (f, srgb) => { const i = await img(f), S = i.width, c = document.createElement('canvas'); c.width = S; c.height = i.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(i, 0, 0); const d = x.getImageData(0, 0, S, i.height).data;
    const t = new THREE.DataArrayTexture(new Uint8Array(d.buffer), S, S, i.height / S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.onUpdate = () => { t.image.data = null; t.onUpdate = null; }; t.needsUpdate = true; return t; };
  return loading = Promise.all([strip('color.webp', true).then(t => { U.uFacC.value = t; }), strip('nrm.webp', false).then(t => { U.uFacN.value = t; }),
    img('atlas.webp').then(i => { const t = new THREE.Texture(i); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.needsUpdate = true; U.uSigns.value = t; })]).catch(e => console.warn('facade textures:', e.message));
}

const arr = (n, f) => `const vec4 ${n}[${OP.length}]=vec4[${OP.length}](${OP.map(o => `vec4(${(o ? f(o) : [0, 0, 0, 0]).map(v => v.toFixed(3)).join(',')})`).join(',')});`;
const LIB = /* glsl */`
precision highp sampler2DArray;
uniform highp sampler2D uCells; uniform sampler2DArray uFacC, uFacN; uniform sampler2D uSigns; uniform vec4 uKit; uniform float uKitF;
vec3 fxAlb, fxEmit, fxN; float fxRough, fxMetal, fxAO, fxRib; vec2 gX, gY;
${arr('OT', o => o.slice(0, 4))}
${arr('OU', o => o.slice(4, 8))}
const int TR[48]=int[48](${TRADE.join(',')}); const float SN[12]=float[12](${SHUT_AT_NIGHT.map(v => v.toFixed(2)).join(',')});
int fxTrade(float id){ return id>.5?TR[int(clamp(id-.5,0.,47.))]:3; }
bool fxShut(float s, float id){ return uNight>.6&&id>.5&&mod(floor(s*251.+.5)*73.,251.)<251.*SN[fxTrade(id)]; }
float h11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float fxIGN(){ return fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); }
// antialiased box / band / stripes: coverage fades instead of shimmering below a pixel
float bx(vec2 p, vec2 h, vec2 w){ vec2 a=clamp((h-abs(p))/w+.5,0.,1.)*min(vec2(1.),2.*h/w); return a.x*a.y; }
float bd(float p, float a, float b, float w){ return clamp((p-a)/w+.5,0.,1.)*clamp((b-p)/w+.5,0.,1.)*min(1.,(b-a)/w); }
float stripes(float x, float period, float duty, float w){ float f=abs(fract(x/period)-.5)*period; float s=clamp((duty*period*.5-f)/w+.5,0.,1.); return mix(s,duty,smoothstep(.25,.6,w/period)); }
vec3 lin(vec3 c){ return pow(c,vec3(2.2)); }
vec3 unpk(float c){ return lin(vec3(floor(c/65536.),floor(mod(c,65536.)/256.),mod(c,256.))/255.); }
vec4 cel(int i){ return floor(texelFetch(uCells,ivec2(i&1023,i>>10),0)*255.+.5); }
vec3 fxC(float l, vec2 uv, float tile){ return textureGrad(uFacC,vec3(uv.x/tile,-uv.y/tile,l),gX/tile,gY/tile).rgb; }
vec3 fxNR(float l, vec2 uv, float tile){ return textureGrad(uFacN,vec3(uv.x/tile,-uv.y/tile,l),gX/tile,gY/tile).rgb; }
// rect = x,y(from top),w,h in atlas pixels; q 0..1 upwards; sz = size of the sign in metres
vec4 fxAtlas(vec4 r, vec2 q, vec2 sz){ q=clamp(q,.004,.996); vec2 k=r.zw/vec2(4096.,2048.)/sz; return textureGrad(uSigns,vec2((r.x+q.x*r.z)/4096.,1.-(r.y+(1.-q.y)*r.w)/2048.),gX*k,gY*k); }
vec4 rcH(float i){ return vec4(mod(i,4.)*640.,floor(i/4.)*160.,640.,160.); }
vec4 rcV(float i){ return vec4(2560.+mod(i,8.)*192.,floor(i/8.)*576.,192.,576.); }
vec4 rcP(float i){ return vec4(i*256.,1920.,256.,128.); }
vec4 rcK(float i){ return vec4(2560.+i*256.,1728.,256.,320.); }
float fxTile(float l){ return l<.5?3.:l<1.5?3.6:l<2.5?2.5:l<3.5?2.:l<4.5?1.6:l<5.5?1.2:l<6.5?1.6:l<7.5?2.4:l<8.5?1.5:l<9.5?2.6:1.; }
vec3 pal(float s){ float k=floor(s*8.); return k<1.?vec3(.72,.60,.38):k<2.?vec3(.78,.74,.64):k<3.?vec3(.60,.72,.66):k<4.?vec3(.62,.70,.76):k<5.?vec3(.76,.62,.54):k<6.?vec3(.80,.80,.78):k<7.?vec3(.58,.58,.57):vec3(.76,.70,.60); }
vec3 vivid(float s){ float k=floor(s*8.); return k<1.?vec3(.62,.05,.04):k<2.?vec3(.04,.14,.46):k<3.?vec3(.75,.38,.04):k<4.?vec3(.04,.27,.12):k<5.?vec3(.72,.70,.66):k<6.?vec3(.72,.55,.06):k<7.?vec3(.45,.05,.20):vec3(.05,.30,.42); }
// 1 = LOD0 pieces shown here. Mirrors and the road reflection look from elsewhere: they always get the painted version.
bool fxMain(){ return distance(cameraPosition,uKit.xyz)<.35; }
float fxNear(vec3 wp){ return uKit.w<1.||!fxMain()?0.:1.-smoothstep(uKit.w*.84,uKit.w,distance(wp,uKit.xyz)); }
float fxFar(vec3 wp){ return uKitF<1.||!fxMain()?0.:1.-smoothstep(uKitF*.86,uKitF,distance(wp,uKit.xyz)); }
// opening of type t in a cell bay x st → half width, y0, y1, recess
vec4 fxDim(int t, float bay, float st){ vec4 o=OT[t]; float hw=o.x>9.5?bay*o.y:min(o.x*.5,bay*(o.y>.5?o.y*.5:o.y)); if(o.x==9.) hw=min(4.5,bay*o.y); float top=(t>=10&&t!=14&&t!=16)?min(o.z,st-1.08):min(o.w+o.z,st-.26); return vec4(hw,o.w,top,OU[t].x); }
// ray/box room behind an opening. p on the opening (x centred, y above the floor), d into the wall
vec3 fxHit(vec2 p, vec3 d, vec3 sz, out int face){ vec3 q=vec3(p.x+sz.x*.5,p.y,0.), t=(step(0.,d)*sz-q)/(d+vec3(1e-4)); float m=min(t.x,min(t.y,t.z)); face=m==t.z?0:m==t.y?2:1; return clamp(q+d*m,vec3(0.),sz); }
vec3 fxRoom(vec2 p, vec3 d, vec3 sz, float s, float far){ int f; vec3 h=fxHit(p,d,sz,f), wall=mix(vec3(.74,.70,.62),pal(fract(s*7.3)),.45), c; float z=h.z/sz.z, u=f==0?h.x:h.z+s*3.;
  if(f==2) c=d.y<0.?vec3(.42,.38,.33):vec3(.72)+.4*step(length((h.xz-sz.xz*.5)/vec2(.5,.3)),1.); else { c=wall*(f==0?1.:.82); if(h.y<1.) c*=1.-.5*step(.3,fract(u*.55+s*5.)); }
  return mix(c,wall*.6,far)*(1.08-.62*z); }
float rc2(vec2 p, vec2 a, vec2 b){ vec2 q=step(a,p)*step(p,b); return q.x*q.y; }
// shop interior by trade: walls + two furniture planes that slide against each other. a = brightness of the shop's own lighting
vec4 fxShop(vec2 p, vec3 d, vec3 sz, float s, int th, float far){
  int f; vec3 h=fxHit(p,d,sz,f); bool bk=f==0; float z=h.z/sz.z, u=bk?h.x:h.z+1.3, y=h.y, s2=fract(s*17.3), lum=.85; vec3 wall=vec3(.76,.75,.71), flo=mix(vec3(.50,.47,.42),vec3(.64,.62,.58),step(.5,fract((floor(h.x/.6)+floor(h.z/.6))*.5))), c;
  if(th==2) wall=mix(vec3(.62,.70,.62),vec3(.74,.68,.52),s2),lum=.70; else if(th==4){ wall=mix(vec3(.30,.20,.13),vec3(.52,.42,.31),s2); flo=vec3(.26,.18,.12); lum=.55; } else if(th==8){ wall=vec3(.42,.43,.41)*(.7+.5*texture2D(uNoise,vec2(u,y)*.2).r); flo=vec3(.20,.19,.18); lum=.5; } else if(th==11){ wall=vec3(.10,.07,.14); flo=vec3(.07); lum=.55; } else if(th==9) wall=mix(vec3(.80,.72,.70),vec3(.66,.72,.74),s2); else if(th==5||th==6){ wall=vec3(.84,.86,.87); lum=1.05; }
  if(f==2){ c=d.y<0.?flo:vec3(.66)*(wall+.25)+(th==4||th==11?0.:2.)*step(abs(fract(h.z/1.8+.2)-.5),.045)*step(abs(h.x-sz.x*.5),.6); }
  else { c=wall*(bk?1.:.84);
    if(th==1){ if(y<2.1){ if(bk&&h.x<sz.x*(.35+.3*s2)){ float dx=fract(h.x/.7); c=y>1.85?vec3(.10,.30,.62):mix(vec3(.55,.66,.70),vivid(h21(floor(vec2(h.x/.09,y/.3))+s*31.)),.65*step(fract(y/.3),.72))*1.25; c*=.35+.65*step(.05,dx); }  // drinks fridge
      else { float row=floor(y/.36), fy=fract(y/.36), g=h21(vec2(floor(u/.5),row)+floor(s*99.)), i=h21(vec2(floor(u/.11),row)+s*31.); vec3 pc=mix(vivid(g),vec3(.66,.61,.50),.30+.35*i)*(.7+.4*i); c=mix(vec3(.12,.10,.09),pc,step(fy,.40+.42*g+.1*i)*step(.08,fract(u/.11))); c=mix(c,vec3(.55,.52,.48),step(.93,fy))*(.55+.45*fy); } } }
    else if(th==2){ if(y<1.35) c=vec3(.76,.78,.75)*(.88+.12*step(.05,fract(u/.3))*step(.05,fract(y/.3))); if(bk){ vec2 b=vec2(h.x-sz.x*.5,y-1.95); if(abs(b.x)<.95&&abs(b.y)<.36) c=b.y>.14?vec3(.62,.08,.05):mix(vec3(.80,.72,.45),vec3(.25,.12,.08),step(.55,fract(b.y/.10))*step(abs(b.x),.8)); } }
    else if(th==4){ c*=.85+.25*step(.06,fract(u/.22)); if(bk){ vec2 b=vec2(h.x-sz.x*.5,y-1.9); if(abs(b.x)<sz.x*.3&&abs(b.y)<.42) c=mix(vec3(.05,.06,.05),vec3(.75,.72,.60),step(.6,fract(b.y/.13))*step(abs(b.x),sz.x*.24)*step(.25,h21(floor(vec2(b.x/.12,b.y/.13))))); if(y<1.1) c=vec3(.36,.24,.15); } }
    else if(th==5){ if(y>.9&&y<2.3){ vec2 g=vec2(u/.55,(y-.9)/.7), q=fract(g); float i=h21(floor(g)+s*9.); c=mix(vec3(.92),i<.4?vec3(.08,.28,.66):i<.6?vec3(.75,.12,.08):vec3(.86,.88,.90),.8); c*=.3+.7*step(.05,q.x)*step(.05,q.y); c=mix(c,vec3(.04),rc2(q,vec2(.36,.22),vec2(.62,.78))*step(.35,i)); } }
    else if(th==6){ if(y<2.3){ float row=floor(y/.28), i=h21(vec2(floor(u/.10),row)+s*31.), hh=fract(y/.28); c=y<.84?vec3(.80,.82,.80)*(.75+.25*step(.05,fract(u/.4))*step(.07,hh)):mix(vec3(.55,.58,.57),mix(vec3(.88),i<.3?vec3(.15,.50,.32):i<.55?vec3(.20,.42,.70):vec3(.80,.55,.50),.42),step(hh,.45+.4*i)*step(.10,fract(u/.10))); } }
    else if(th==7){ if(y>.6&&y<1.9){ float i=h21(vec2(floor(u/.13),7.)+s*13.); c=mix(c*.6,mix(vivid(i),vec3(.70,.66,.62),.5)*(.6+.4*sin(u*48.)*.5+.2),step(1.9-(.6+.6*i),y)); } c=mix(c,vec3(.3),step(abs(y-1.93),.02)); }
    else if(th==8){ vec2 q=vec2(fract(u/.62)-.5,(y-1.95)/.62); float r=length(q); if(r<.46) c=vec3(.03)+.05*step(.34,r); if(r<.22) c=wall*.55; if(y>.8&&y<1.5&&bk) c=mix(c,vec3(.55,.56,.55),step(.45,h21(floor(vec2(u/.09,y/.16))+s*5.))*.55); if(y<.8) c=mix(c,vec3(.45,.06,.04),step(.4,fract(u/1.6+s2))); }
    else if(th==9){ vec2 q=vec2(fract(u/1.15)-.5,(y-1.35)/1.15); float m=step(abs(q.x),.27)*step(abs(q.y),.5), e=step(abs(q.x),.31)*step(abs(q.y),.54); c=mix(c,vec3(1.6,1.45,1.2),e); c=mix(c,vec3(.42,.48,.52)+.15*q.y,m); if(y<.78) c=mix(c,vec3(.22,.16,.13),step(abs(q.x),.4)*step(.68,y)); }
    else if(th==10){ if(y<1.7) c=mix(vec3(.10,.22,.07),mix(vivid(h21(floor(vec2(u/.13,y/.13))+s*7.)),vec3(.85,.55,.65),.45),step(.45,h21(floor(vec2(u/.13,y/.13))+s*3.)))*(.6+.4*fract(y/.55)); }
    else if(th==11){ float ne=smoothstep(.05,.0,abs(y-2.2))+smoothstep(.05,.0,abs(y-.4)); c+=mix(vec3(1.6,.2,1.3),vec3(.2,.9,1.6),step(.5,s2))*ne; if(bk&&rc2(h.xy,vec2(sz.x*.3,1.),vec2(sz.x*.7,1.9))>.5) c=vec3(.25,.45,.8)*(.6+.6*h21(floor(h.xy*6.)+s)); }
    else { if(bk&&abs(y-1.7)<.32&&abs(h.x-sz.x*.5)<sz.x*.22) c=mix(vivid(s2),vec3(.9),step(abs(y-1.7),.07)); if(y<.1) c*=.6; }
  }
  c*=1.05-.68*z; if(far>.6) return vec4(mix(c,wall*.6,far*.7),lum);
  // furniture planes, far one first
  for(int k=1;k>=0;k--){ float zp=k==1?3.0:1.35; if(d.z<.05) break; vec3 g=vec3(p.x+sz.x*.5,p.y,0.)+d*(zp/d.z); if(g.x<0.||g.x>sz.x||g.y<0.||g.y>2.6) continue; float e=h11(s*53.+float(k)), v=g.y, m=0.; vec3 o=vec3(.5); float P=1.55, x=fract(g.x/P+e*.7)*P-.775, sh=.62+.38*smoothstep(0.,.8,v);
    if(th==2){ vec3 pl=e<.45?vec3(.62,.05,.04):e<.75?vec3(.05,.16,.48):vec3(.10,.36,.20); if(k==0&&g.x<1.25&&s2<.6){ if(v<1.5&&g.x>.12){ m=1.; o=v<.92?vec3(.58,.60,.61)*(.8+.3*step(.5,fract(g.x/.4))):v<1.42?mix(vec3(.55,.60,.60),vec3(.62,.36,.18),step(.45,h21(floor(vec2(g.x/.12,v/.14)))) ):vec3(.60,.08,.05); } }
      else { m=rc2(vec2(abs(x),v),vec2(0.,.68),vec2(.45,.73)); o=vec3(.70,.71,.72); float leg=rc2(vec2(abs(x),v),vec2(.36,0.),vec2(.40,.68)); if(leg>.5){ m=1.; o=vec3(.35); } float st=rc2(vec2(abs(abs(x)-.60),v),vec2(0.),vec2(.10+.05*(1.-v/.44),.44)); if(st>.5){ m=1.; o=pl; } } }
    else if(th==4){ if(rc2(vec2(abs(x),v),vec2(0.,.66),vec2(.32,.71))+rc2(vec2(abs(x),v),vec2(0.),vec2(.03,.66))>.5){ m=1.; o=vec3(.20,.12,.07); } float ch=rc2(vec2(abs(abs(x)-.52),v),vec2(0.,.0),vec2(.13,.46))+rc2(vec2(abs(x),v),vec2(.60,.4),vec2(.65,.88)); if(ch>.5){ m=1.; o=mix(vec3(.45,.27,.13),vec3(.13,.25,.18),e); } float L=length(vec2(x,v-2.05)); if(L<.10){ m=1.; o=vec3(3.2,2.2,1.1); sh=1.; } }
    else if(th==5||th==6){ if(k==0&&v<.98&&g.x>.35&&g.x<sz.x-.9){ m=1.; o=v>.90?vec3(.9):v>.48?(th==5?mix(vec3(.75,.85,.92),vec3(.05),step(.62,h21(floor(vec2(g.x/.10,v/.14))+s))*.8):vec3(.85,.88,.86)):th==5?vec3(.06,.20,.50):vec3(.10,.42,.27); } }
    else if(th==7){ if(v>.62&&v<1.5){ float i=h21(vec2(floor(g.x/.10),float(k))+s*29.); m=step(abs(x),.62)*step(1.5-(.5+.35*i),v); o=mix(vivid(i),vec3(.72,.68,.64),.45)*(.75+.35*fract(g.x/.10)); } else if(abs(abs(x)-.62)<.018&&v<1.55||abs(v-1.52)<.016&&abs(x)<.62){ m=1.; o=vec3(.5); } }
    else if(th==8){ vec2 a=vec2(abs(x)-.58,v-.29); float r=length(a), w2=step(r,.29); if(w2>.5){ m=step(.22,r)+step(r,.05); o=vec3(.04); } if(v>.36&&v<.80+.12*sin(x*3.2)&&abs(x)<.52-.25*(v-.36)){ m=1.; o=mix(vivid(e),vec3(.08),step(.70,v)+step(v,.45)); } }
    else if(th==9){ if(rc2(vec2(abs(x),v),vec2(0.,.42),vec2(.27,.58))+rc2(vec2(abs(x),v),vec2(0.,.58),vec2(.23,1.05))+rc2(vec2(abs(x),v),vec2(0.),vec2(.05,.42))>.5){ m=1.; o=mix(vec3(.05),vec3(.38,.10,.08),step(.6,e)); } }
    else if(th==10){ float bw=abs(fract(g.x/.42)-.5)*.42; if(v<.34&&bw<.13){ m=1.; o=vec3(.30,.34,.36); } else if(v<.62+.35*h21(vec2(floor(g.x/.42),e*9.))){ float i=h21(floor(g.xy/.075)+s*3.); m=step(.25,i); o=i<.5?vec3(.10,.24,.07):mix(vivid(h21(vec2(floor(g.x/.42),s*7.))),vec3(.9,.7,.75),.4); } }
    else if(th==1){ if(k==0&&s2<.65&&v<.85&&g.x>sz.x-1.7){ m=1.; o=v>.78?vec3(.55,.40,.26):mix(vec3(.42,.30,.20),vivid(h21(floor(vec2(g.x/.35,v/.4))+s)),.35); } else if(k==1&&v<1.4&&abs(x)<.42){ float i=h21(vec2(floor(g.x/.10),floor(v/.34))+s*41.); m=1.; o=mix(vivid(i),vec3(.7,.65,.5),.4)*(.35+.65*step(fract(v/.34),.8)); } }
    else if(th==11){ if(v<.45+.35*step(.5,abs(x)*1.3)&&abs(x)<.7){ m=1.; o=vec3(.22,.03,.07); } }
    else if(k==0&&v<.76&&abs(g.x-sz.x*(.35+.3*e))<.75){ m=1.; o=v>.71?vec3(.62,.50,.36):vec3(.78,.77,.74)*(.7+.3*step(.03,abs(x))); }
    c=mix(c,o*sh*(k==1?.72:.95),clamp(m,0.,1.)*(1.-far)); }
  return vec4(c,lum); }
vec3 fxLamp(float r){ return r<.45?vec3(1.,.72,.42):r<.8?vec3(.86,.95,1.):r<.93?vec3(1.,.86,.66):vec3(.80,1.,.86); }
// what fills an opening. lp from its centre, hs half size, rp in the room (x centred on the cell, y above floor)
void fxPane(int kind, vec2 lp, vec2 hs, vec2 rp, vec2 rsz, vec3 dIn, float s, float curt, vec3 frame, float far, vec2 w){
  float r1=h11(s*311.7+1.3), r2=h11(s*77.7+4.1), r3=h11(s*913.1+7.7); vec3 L=fxLamp(r2); bool shut=(kind==1||kind==7)&&fxShut(s,curt); if(shut&&(kind==1||r1<.5)) { kind=2; frame=mix(vec3(.42,.44,.45),frame,.35); } // rolled down for the night
  if(kind==0||kind==6||kind==8){
    float th=kind==6?.60:.50; float lit=uNight*step(th,r1); bool lg=kind==8; float dr=lg?step(-hs.x*.92,lp.x)*step(lp.x,hs.x*.45)*step(lp.y,hs.y*.80):1.;
    vec3 rm=fxRoom(rp,dIn,vec3(rsz,kind==6?6.:3.8),r3,far); if(kind==6) rm=mix(rm,vec3(.5,.52,.5),.4);
    float open=.18+.8*r2, cu=curt>.5?1.:step(r3,.45)*step(open*hs.x,abs(lp.x)); cu*=1.-step(hs.y*.92,abs(lp.y)); if(kind==6) cu=step(hs.y*(1.-1.6*r2*step(.45,r3)),lp.y);
    vec3 cc=(kind==6?vec3(.60,.60,.57):mix(vec3(.74,.70,.62),pal(h11(s*71.3)),.55))*(.62+.38*(kind==6?stripes(lp.y,.05,.6,w.y):mix(.5,.5+.5*sin(lp.x*52.+sin(lp.x*17.+s*40.)*1.6),.55*(1.-far))));
    vec3 inn=mix(rm*.55,cc,cu);
    float g=kind==6?.55:.42; vec3 gl=kind==6?mix(vec3(.10,.16,.19),vec3(.13,.17,.15),r2*.4):vec3(.115,.13,.135);
    fxAlb=gl+inn*(cu>.5?.30:.10)*(kind==6?.35:1.); fxMetal=g; fxRough=.05+.05*r3; fxEmit=inn*L*lit*(kind==6?.42:mix(.75,.42,cu))*(.45+.9*r2);
    float mu=lg?max(bd(abs(lp.x+hs.x*.235),0.,.035,w.x),1.-bx(lp-vec2(-hs.x*.235,-hs.y*.10),vec2(hs.x*.685,hs.y*.9)-.05,w)):0.; // loggia: door in the back wall
    if(lg){ vec3 bw=mix(vec3(.70,.67,.60),frame,.12); fxAlb=mix(bw,mix(fxAlb,frame,mu),dr); fxMetal*=dr*(1.-mu); fxRough=mix(.85,fxRough,dr*(1.-mu)); fxEmit*=dr*(1.-mu); }
  } else if(kind==1||kind==7){
    int th=fxTrade(curt); vec4 rs=fxShop(rp,dIn,vec3(rsz.x,rsz.y,5.),s,th,far); vec3 rm=rs.rgb, LL=th==4?vec3(1.,.74,.46):th==11?vec3(1.):th==5||th==6?vec3(.90,.97,1.):mix(fxLamp(r2),vec3(.95,.97,1.),.5); float on=shut?.012:rs.a*(.75+.5*r3);
    fxAlb=rm*(kind==1?.40:.15)+(kind==7?.04:0.); fxEmit=rm*LL*(shut?.012*uNight:mix(.12,.80,uNight)*on); fxRough=kind==7?.05:.85; fxMetal=kind==7?.32:0.;
    if(kind==7){ vec2 b=vec2(lp.x-hs.x*(r2-.5),lp.y+hs.y*.18); if(r3>.55&&abs(b.x)<.42&&abs(b.y)<.21){ vec3 po=fxAtlas(rcP(floor(r1*9.99)),vec2(b.x/.84+.5,b.y/.42+.5),vec2(.84,.42)).rgb; fxAlb=po*.7; fxMetal=0.; fxEmit=shut?vec3(0.):po*.25*uNight; fxRough=.3; } }
  } else if(kind==2){ vec3 nr=fxNR(6.,rp,1.6); fxAlb=frame*fxC(6.,rp,1.6)*1.25; float gr=texture2D(uNoise,rp*vec2(.31,.13)+s).g; fxAlb*=.72+.4*gr; fxAlb*=1.-.4*bd(lp.y,-hs.y,-hs.y+.09,w.y); fxRough=.42+.2*gr; fxMetal=.25; fxN+=vec3(0.,(nr.y*2.-1.)*1.1,0.); fxEmit=vec3(0.); }
  else if(kind==3){ float sl=stripes(lp.y,.075,.62,w.y); fxAlb=frame*(.35+.75*sl)*(.8+.35*fxC(8.,rp.yx,1.5).r); fxAlb*=1.-.75*bd(abs(lp.x),0.,.012,w.x); fxAlb=mix(fxAlb,frame*1.05,max(1.-bx(vec2(abs(lp.x)-hs.x*.5,lp.y),hs*vec2(.5,1.)-.07,w),bd(abs(lp.y),0.,.04,w.y))); fxN+=vec3(0.,.35*(sl-.5),0.); fxRough=.6; fxMetal=0.; fxEmit=vec3(0.); }
  else if(kind==4){ fxAlb=fxC(10.,rp,1.)*mix(vec3(.95,.93,.88),frame,.25); vec3 nr=fxNR(10.,rp,1.); fxN+=vec3(nr.x*2.-1.,nr.y*2.-1.,0.)*.8; fxRough=.88; fxMetal=0.; fxEmit=vec3(1.,.8,.5)*uNight*.12*step(.6,r1)*step(fxAlb.g,.12); }
  else { // folding / swing steel gate: ribs below, bars above
    float up=step(0.,lp.y-hs.y*.1), rib=stripes(lp.x,.10,.8,w.x); vec3 dk=vec3(.05); fxAlb=mix(frame*(.75+.3*rib),mix(dk,frame,stripes(lp.x,.10,.28,w.x)),up); float ra=max(bd(abs(lp.y-hs.y*.1),0.,.04,w.y),max(1.-bx(vec2(abs(lp.x)-hs.x*.5,lp.y),hs*vec2(.5,1.)-.05,w),bd(lp.y,-hs.y*.45,-hs.y*.45+.04,w.y))); fxAlb=mix(fxAlb,frame*1.06,ra); fxRough=.45; fxMetal=.2; fxEmit=vec3(1.,.8,.5)*uNight*.10*up*step(.5,r1)*(1.-stripes(lp.x,.10,.28,w.x)); }
}
`;
export const FACADE_VS_PARS = /* glsl */`
attribute vec4 aBld; flat varying highp vec4 vBld; varying highp vec2 vFUv;
`;
export const FACADE_VS = /* glsl */`
vBld = aBld; vFUv = uv;
`;
export const FACADE_FS_PARS = LIB + /* glsl */`
flat varying highp vec4 vBld; varying highp vec2 vFUv;
int cO, cStyle; float cNG, cNU, cRows, cSeed, cSB=0.; bool cCode;
// cell record: type, seed 0..1, flags, aux
vec4 fxCell(float cx, float fy, bool shops){
  if(cCode){ int k=fy<.5?int(cx):int(cNG)+int(mod(fy-1.,cRows))*int(cNU)+int(cx); vec4 c=cel(cO+7+k); c.y=mod(c.y*7.+cx*37.+fy*101.+cSB*13.,251.)/251.; return c; }
  float r=h21(vec2(cx,fy)+floor(cSeed*997.)), rb=h11(cSeed*413.7), f=0., t=0.;
  if(fy<.5&&shops) t=r<.42?10.:r<.74?11.:12.;
  else if(cStyle==0){ t=fy<.5?13.:rb>.35?3.:1.; if(rb>.35&&fy>.5) f=8.; if(r<.4) f+=1.; }
  else if(cStyle==1) t=fract((cx+floor(rb*2.))*.5)<.5?9.:8.; else if(cStyle==2) t=7.; else if(cStyle==3) t=r<.4&&fy>.5?3.:1.; else if(cStyle==5) t=14.; else t=r<.6?0.:5.;
  return vec4(t,r,f,t<9.5?0.:t<13.?1.+floor(r*31.9):0.);
}
void lxFacade(vec3 wp, vec3 N, vec3 V, vec3 tint, bool hasTint){
  vec2 uv=vFUv; gX=dFdx(uv); gY=dFdy(uv); vec2 w=max(abs(gX)+abs(gY),vec2(1e-4)); float W=max(w.x,w.y), far=smoothstep(.10,.5,W); vec3 T=normalize(cross(vec3(0.,1.,0.),N)+vec3(1e-5,0.,0.));
  fxN=vec3(0.); fxEmit=vec3(0.); fxMetal=0.; fxRib=0.; fxAO=1.; fxRough=.88; vec2 nt=vec2(0.);
  float nearK=1.-smoothstep(25.,70.,distance(wp,cameraPosition));
  if(vBld.y>6.9&&vBld.y<7.1){ // plain textured surface
    float l=vBld.x, tl=vBld.w; vec3 c=unpk(vBld.z), a=fxC(l,uv,tl), n=fxNR(l,uv,tl); bool own=l==3.||l==9.; if(l==9.) a=mix(vec3(dot(a,vec3(.35,.5,.15))),a,.68)*.82; fxAlb=own?a*mix(vec3(1.),c*1.3,.5):a*c*1.25; fxRough=n.z; fxMetal=l==7.?.25:0.;
    vec4 m=texture2D(uNoise,wp.xz*.09+wp.y*.05); fxAlb*=.80+.36*m.r; if(N.y>.3) fxAlb*=mix(1.,.62+.4*m.g,.7); else fxAlb*=mix(vec3(1.),vec3(.40,.38,.33),fxC(11.,vec2(uv.x,uv.y),3.1).r*.55);
    n=n*2.-1.; vec3 B=normalize(cross(N,T)); fxN=(T*n.x+B*n.y)*(1.-far)*(l==9.||l==7.?1.:.5); return; }
  cCode=vBld.y>=16.; int e=int(vBld.y+.25); cStyle=cCode?(e&15):e; cO=cCode?(e>>4)-1:0; cSeed=fract(vBld.x); float floors=max(1.,floor(vBld.x)), st=max(vBld.w,2.4), L=vBld.z, seed=cSeed;
  bool noShop=!cCode&&fract(vBld.y)>.25, shops=!noShop&&(cStyle==0||cStyle==1||cStyle==6);
  float gh=st, age=h11(seed*77.1), wl=0., gl=0., flags=0., rT=0., rD=.8, sY=0., sH=0.; vec3 wall, trim, frame, gcol, rail=vec3(.08); cNG=cNU=1.; cRows=1.;
  if(cCode){ vec4 h0=cel(cO),h1=cel(cO+1),h2=cel(cO+2),h3=cel(cO+3),h4=cel(cO+4),h5=cel(cO+5),h6=cel(cO+6); cNG=h0.x; cNU=h0.y; cRows=max(1.,h0.z); flags=h0.w; wall=lin(h1.rgb/255.); wl=h1.w; trim=lin(h2.rgb/255.); age=h2.w/255.; frame=lin(h3.rgb/255.); gh=2.5+h3.w*.02; gcol=lin(h4.rgb/255.); gl=h4.w; rail=lin(h5.rgb/255.); rT=mod(h5.w,8.); rD=.4+floor(h5.w/8.)*.05; sY=h6.x*.03; sH=h6.y*.01; cSB=h6.w; }
  else { wall=hasTint?tint:cStyle==5?vec3(.74,.58,.28):cStyle==2?mix(vec3(.50),vec3(.30,.33,.36),h11(seed*413.7)):pal(h11(seed*911.3)); trim=mix(wall,vec3(.8),.5); frame=h11(seed*51.)<.4?vec3(.16,.09,.05):vec3(.62); gcol=wall; cNG=cNU=1e5; sY=gh-.98; sH=.8; if(cStyle==0) rD=.7; }
  bool blank=cCode&&mod(flags,2.)>.5||cStyle==4; float H=gh+(floors-1.)*st;
  float y=clamp(uv.y,0.,H-.01), fy=y<gh?0.:1.+floor((y-gh)/st), fh=fy<.5?gh:st, y0=fy<.5?0.:gh+(fy-1.)*st, bay=cCode?L/(fy<.5?cNG:cNU):(fy<.5&&shops&&cStyle==0?L*2.:L);
  float cx=floor(uv.x/bay); if(cCode) cx=clamp(cx,0.,(fy<.5?cNG:cNU)-1.); vec2 p=vec2(uv.x-(cx+.5)*bay,uv.y-y0);
  // ── wall surface
  bool g0=fy<.5&&cCode; float l=blank&&!cCode?(h11(seed*413.7)<.5?1.:2.):g0?gl:wl; vec3 base=g0?gcol:wall; if(cStyle==4&&!hasTint) base=mix(vec3(.52,.50,.47),base,step(.6,h11(seed*413.7)));
  float tl=fxTile(l); vec3 a=fxC(l,uv+seed*7.,tl), nr=fxNR(l,uv+seed*7.,tl); vec4 nB=texture2D(uNoise,uv*.10+seed*3.);
  if(l>.5&&l<1.5){ vec3 a2=fxC(1.,uv*.57+vec2(3.1,1.7)+seed*3.,3.6); a=mix(vec3(.52,.51,.48),mix(a,a2,smoothstep(.35,.65,nB.g)),.62); } vec3 alb=l==3.?a:a*base*1.25; if(l<.5){ vec3 wt=fxC(1.,uv*.93+seed*5.,3.6); alb=mix(alb,base*wt*1.35,clamp(age*1.3-.35,0.,.8)); }
  alb*=.90+.20*nB.r; fxRough=l==4.||l==5.?clamp(nr.z,.12,.9):max(.7,nr.z); nt=(nr.xy*2.-1.)*(l==0.?.35:.7)*(1.-far);
  // ── weather: leaks from the parapet and under sills, mould, splash zone
  vec3 mk=fxC(11.,uv+vec2(seed*9.,0.),3.3); float topD=H-uv.y, k=cCode?1.:.8;
  float gr=smoothstep(3.2,0.,topD)*mk.r*.95+smoothstep(.25,0.,topD)*.35+mk.g*(.16+.55*smoothstep(1.3,0.,uv.y))+smoothstep(.40,0.,uv.y)*.40+(blank?(mk.r*.55+smoothstep(6.,0.,topD)*mk.b*.5+mk.g*.10)*mix(.15,1.1,age):0.); gr*=mix(.22,1.15,age)*k*(cStyle==2?.4:1.);
  vec4 c=vec4(0.); if(!blank) c=fxCell(cx,fy,shops); int t=int(c.x+.5); vec4 dm=vec4(0.); if(t>0) dm=fxDim(t,bay,fh);
  if(t>0&&dm.y>.3){ float un=dm.y-p.y; gr+=step(0.,un)*bd(p.x,-dm.x-.06,dm.x+.06,w.x)*(mk.b*.95*smoothstep(1.7,0.,un)+.25*smoothstep(.18,0.,un))*mix(.3,1.,age); }
  float fc=mod(c.z,8.), hasAC=mod(c.z,2.), acR=mod(floor(c.z*.5),2.); float acx=(acR>.5?1.:-1.)*min(dm.x+.55,bay*.5-.5);
  if(hasAC>.5&&fy>.5){ float un=.30-p.y; gr+=step(0.,un)*bd(p.x,acx-.10,acx+.30,w.x)*mk.b*.9*smoothstep(1.6,0.,un); }
  vec3 mould=mix(vec3(.33,.30,.25),vec3(.20,.21,.17),nB.g); alb=mix(alb,alb*mould*1.25,clamp(gr,0.,.86));
  fxAO*=1.-.38*smoothstep(.55,0.,uv.y); if(cStyle!=2) fxAO*=1.-.20*smoothstep(.5,0.,topD);
  // floor band
  if(!blank&&mod(floor(flags*.5),2.)>.5&&fy>.5){ float bnd=bd(p.y,-.02,.16,w.y); alb=mix(alb,alb*trim/max(wall,vec3(.05))*1.03,bnd); alb*=1.-.35*bd(p.y,fh-.10,fh-.02,w.y); }
  fxAlb=alb;
  float ign=fxIGN(), kf=fxFar(wp); bool paint=kf<=ign;            // simple pieces (signs, balconies…) are real geometry inside kf
  vec3 vt=vec3(dot(V,T),V.y,max(dot(V,N),.25)); vec2 par=-vt.xy/vt.z; vec3 dIn=normalize(vec3(-vt.xy,vt.z));
  if(t>0){
    vec2 ce=vec2(0.,(dm.y+dm.z)*.5), hs=vec2(dm.x,(dm.z-dm.y)*.5); float op=bx(p-ce,hs,w);
    if(cCode&&mod(floor(flags*.25),2.)<.5&&abs(p.x)<hs.x&&abs(p.y-ce.y)<hs.y&&fxNear(wp)>ign) discard;                  // the 3D unit fills this hole
    if(op>.001){
      vec4 ou=OU[t]; int kind=int(ou.w+.5); vec3 wa=fxAlb; float wr=fxRough; vec2 pr=p+par*dm.w, lp=pr-ce; float fw=t==7?.03:t>=10&&t<13?.05:.055; if(t==9) fw=0.;
      float ins=bx(lp,hs,w), pn=bx(lp,hs-fw,w); vec3 rv=base*.62*(.55+.45*smoothstep(0.,.3,ce.y+hs.y-p.y)); vec3 fr=t==12?frame:frame;
      fxPane(kind,lp,hs,vec2(pr.x,pr.y),vec2(bay,fh),dIn,c.y,kind==1||kind==7?c.w:mod(floor(c.z*.25),2.),fr,far,w); vec3 pc=fxAlb, pe=fxEmit; float pro=fxRough, pm=fxMetal;
      float mu=0.; if(ou.y>.5){ float sp=2.*hs.x/(ou.y+1.); mu=stripes(lp.x+hs.x+(mod(ou.y,2.)>.5?0.:0.)-sp*.5,sp,.05/sp,w.x); } if(ou.z>.01) mu=max(mu,bd(lp.y,-hs.y+2.*hs.y*ou.z-.025,-hs.y+2.*hs.y*ou.z+.025,w.y));
      float gm=pn*(1.-mu); vec3 fcv=frame*(.85+.2*nB.r); vec3 oc=mix(rv,mix(fcv,pc,gm),ins);
      fxAlb=mix(wa,oc,op); fxRough=mix(wr,mix(.55,pro,gm*ins),op); fxMetal=mix(0.,pm,op*gm*ins); fxEmit=pe*op*gm*ins; fxN*=op*gm; nt*=1.-op; if(kind==0||kind==6){ vec2 ti=(vec2(h11(c.y*57.),h11(c.y*91.))-.5)*.035+(texture2D(uNoise,uv*.4).rg-.5)*.02; nt+=ti*op*gm; }
      fxAO*=1.-op*(1.-gm*ins)*.35-op*.35*smoothstep(.35,0.,ce.y+hs.y-p.y);
      if(t==9){ float ra=max(bd(p.y,1.,1.07,w.y),bd(p.y,.05,1.,w.y)*(rT>1.5?1.:stripes(p.x,.12,.22,w.x)))*op; fxAlb=mix(fxAlb,rT>1.5?trim:rail,ra); fxEmit*=1.-ra; fxMetal*=1.-ra; fxRough=mix(fxRough,.6,ra); }
    }
    float tr=bx(p-ce,hs+.07,w)-op; if(cStyle!=2&&t<9) fxAlb=mix(fxAlb,trim*(1.-.5*clamp(gr,0.,1.)),clamp(tr,0.,1.)*.85);
    if(dm.y>.3&&cStyle!=2){ fxAlb*=1.-.35*bx(p-vec2(0.,dm.y-.14),vec2(dm.x+.1,.05),w); }
  }
  if(paint&&!blank){
    if(sH>.05&&c.w>.5&&fy<.5){ float sw=min(bay-.12,sH*4.4)*.5; vec2 q=vec2(p.x,uv.y-sY); float sb=bx(q-vec2(0.,sH*.5),vec2(sw,sH*.5),w); if(sb>.001){ vec3 sg=fxAtlas(rcH(c.w-1.),vec2(q.x/(2.*sw)+.5,q.y/sH),vec2(2.*sw,sH)).rgb; fxAlb=mix(fxAlb,sg*.85,sb); fxRough=mix(fxRough,.4,sb); fxMetal*=1.-sb; fxEmit=mix(fxEmit,sg*uNight*(t!=12&&!fxShut(c.y,c.w)&&mod(floor(c.y*251.+.5),4.)>.5?1.25:.05),sb); } fxAO*=1.-.4*bd(uv.y,sY-.35,sY,w.y); }
    if(mod(floor(c.z/8.),2.)>.5&&fy>.5){ // balcony painted flat, pushed towards the viewer
      vec2 o=uv-par*rD*min(1.,1.4/length(vec2(1.,length(par)))); vec2 q=vec2(o.x-(cx+.5)*bay,o.y-y0); float inx=cCode?1.:clamp((bay*.5-abs(q.x))/w.x+.5,0.,1.); fxAO*=1.-.35*smoothstep(fh-1.4,fh-.1,p.y)*step(fy,floors-1.5);
      float so=step(1.5,rT)*step(rT,2.5), ra=max(bd(q.y,.98,1.05,w.y),bd(q.y,.05,1.,w.y)*mix(stripes(q.x,.12,.22,w.x),1.,so))*inx, sl=bd(q.y,-.15,.02,w.y)*inx, m=max(ra,sl); fxAlb=mix(fxAlb,mix(so>.5?trim:rail,trim*.9,sl),m); fxEmit*=1.-m*.9; fxRough=mix(fxRough,.6,m); fxMetal*=1.-m; }
    if(hasAC>.5&&fy>.5){ vec2 aq=p-vec2(acx,.60); float bm=bx(aq,vec2(.40,.27),w); fxAlb=mix(fxAlb,vec3(.60,.59,.55)*(1.-.7*smoothstep(.21,.18,length(aq+vec2(.08,0.))+W*.5)),bm); fxRough=mix(fxRough,.55,bm); fxEmit*=1.-bm; fxMetal*=1.-bm; }
  }
  fxN+=T*0.; vec3 wn=T*(fxN.x+nt.x)+vec3(0.,fxN.y+nt.y,0.); fxN=wn;
}
`;
const each = s => { for (const k in U) s.uniforms[k] = U[k]; };
const LIGHT = (s) => s.replace('#include <normal_fragment_maps>', 'normal=normalize(normal+(viewMatrix*vec4(fxN,0.)).xyz);')
  .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\nirradiance+=lxField(lxWp,lxN);')
  .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse*=fxAO; reflectedLight.indirectSpecular*=mix(fxAO,1.,fxMetal); reflectedLight.directDiffuse*=mix(1.,fxAO,.5);');
/** onBeforeCompile of the wall material */
export function facadePatch(shader) {
  each(shader); loadFacadeTextures();
  shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + FACADE_VS_PARS).replace('#include <uv_vertex>', '#include <uv_vertex>\n' + FACADE_VS);
  shader.fragmentShader = LIGHT(shader.fragmentShader.replace('#include <common>', '#include <common>\n' + COMMON_GLSL).replace('void main() {', FACADE_FS_PARS + '\nvoid main() {')
    .replace('#include <color_fragment>', /* glsl */`
      vec3 lxWp=lxWorldPos(vViewPosition), lxN=lxWorldDir(normalize(vNormal)); vec3 lxTint=vec3(1.); bool lxHas=false;
      #ifdef USE_COLOR
        lxTint=vColor.rgb; lxHas=true;
      #endif
      lxFacade(lxWp,lxN,normalize(cameraPosition-lxWp),lxTint,lxHas); fxAlb*=mix(1.,.72,uWet*(1.-fxMetal)*smoothstep(1.5,.3,vFUv.y)+uWet*.25); diffuseColor.rgb=fxAlb; totalEmissiveRadiance+=fxEmit;`)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(fxRough,fxRough*.75,uWet);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=fxMetal;'));
}

// ── LOD0 pieces. Geometry: position = offset in metres, aA = anchor (share of the instance size), aM = surface id (+64 far tier only, +128 both tiers).
// Instance: iP xyz + heading of the wall tangent · iS size w,h,d + spare · iC colours A (wall) B (frame/metal) C (trim) packed sRGB + seed · iD a,b,c,d per surface
export const M = { A: 0, B: 1, C: 2, GALV: 3, PANE: 4, SHUT: 5, CORR: 6, SIGNH: 7, SIGNV: 8, LEAF: 9, ACF: 10, METER: 11, FAB: 12, TILE: 13, GLASS: 14, POST: 15, INOX: 16, FLAG: 17, RAIL: 18, GLOW: 19, WOOD: 20, ROOF: 21, CONC: 22, WHITE: 23 };
const KIT_VS = /* glsl */`
attribute vec3 aA; attribute float aM; attribute vec4 iP, iS, iC, iD;
vec3 kRot(vec3 v){ float c=cos(iP.w),s=sin(iP.w); return vec3(v.x*c-v.z*s,v.y,v.x*s+v.z*c); }
`;
const KIT_VS2 = 'flat varying float vM; flat varying highp vec4 vS,vC,vD; varying vec2 vQ; varying highp vec2 vUm; varying vec3 vLn;\n';
const KIT_POS = 'vec3 kL=aA*iS.xyz+position; vec3 transformed=kRot(kL)+iP.xyz;';
export function kitPatch(shader) {
  each(shader); loadFacadeTextures();
  shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + KIT_VS + KIT_VS2).replace('#include <beginnormal_vertex>', 'vec3 objectNormal=kRot(normal);')
    .replace('#include <begin_vertex>', KIT_POS + ' vM=aM; vS=iS; vC=iC; vD=iD; vQ=uv; vLn=normal; vUm=abs(normal.x)>.6?vec2(kL.z,kL.y):abs(normal.y)>.6?kL.xz:kL.xy;');
  shader.fragmentShader = LIGHT(shader.fragmentShader.replace('#include <common>', '#include <common>\n' + COMMON_GLSL).replace('void main() {', LIB + KIT_VS2 + /* glsl */`
void kitShade(vec3 wp, vec3 N, vec3 V){
  float tier=floor(vM/64.); int m=int(mod(vM,64.)+.25); float ig=fxIGN(), nk=fxNear(wp);
  if(tier<.5?nk+.05*step(.001,nk)<=ig:tier<1.5?(nk>ig||fxFar(wp)<=ig):fxFar(wp)<=ig) discard;
  vec2 uv=vUm; gX=dFdx(uv); gY=dFdy(uv); vec2 w=max(abs(gX)+abs(gY),vec2(1e-4)); float W=max(w.x,w.y), far=smoothstep(.10,.5,W), seed=vC.w/251.; vec3 A=unpk(vC.x),B=unpk(vC.y),C=unpk(vC.z);
  fxN=vec3(0.); fxEmit=vec3(0.); fxMetal=0.; fxAO=1.; fxRough=.85; fxRib=0.; vec3 T=normalize(cross(vec3(0.,1.,0.),N)+vec3(1e-5,0.,0.)); vec4 nz=texture2D(uNoise,uv*.21+seed*7.+wp.xz*.03);
  float dirt=0.;
  if(m==0||m==2||m==22||m==13){ float l=m==22?2.:m==13?vD.z:0.; vec3 bc=m==2?C:A; float tl=fxTile(l); vec3 a=fxC(l,uv+seed*3.,tl),nr=fxNR(l,uv+seed*3.,tl); fxAlb=a*bc*1.25*(.88+.22*nz.r); fxRough=l>3.5?nr.z:.86; fxN=(T*(nr.x*2.-1.)+vec3(0.,nr.y*2.-1.,0.))*.35*step(abs(N.y),.7); vec3 mk=fxC(11.,uv+seed*5.,3.3); dirt=vS.w*(mk.r*.65+mk.g*.35+(N.y>.7?.55:0.)); if(N.y<-.7){ dirt+=.25*nz.g*vS.w; fxAO*=.8; } }
  else if(m==1){ fxAlb=B*(.85+.3*nz.r); fxRough=.42; fxMetal=.1; }
  else if(m==3){ fxAlb=vec3(.38,.39,.39)*(.75+.5*nz.g); fxAlb=mix(fxAlb,vec3(.20,.10,.05),smoothstep(.62,.75,nz.r)*.7); fxRough=.5; fxMetal=.6; }
  else if(m==4){ int t=int(vD.x+.5); vec4 ou=OU[t]; vec2 hs=vS.xy*.5, lp=(vQ-.5)*vS.xy, rp=vec2(lp.x,vQ.y*vS.y+OT[t].w); vec3 vt=vec3(dot(V,T),V.y,max(dot(V,N),.2)); vec3 dI=normalize(vec3(-vt.xy,vt.z));
    fxPane(int(ou.w+.5),lp,hs,rp,vD.zw,dI,seed,vD.y,B,far,w); vec3 q=fxN; fxN=T*q.x+vec3(0.,q.y,0.); if(ou.w<.5||abs(ou.w-6.)<.5){ vec2 ti=(vec2(h11(seed*57.),h11(seed*91.))-.5)*.035+(texture2D(uNoise,lp*.4+seed).rg-.5)*.03; fxN+=T*ti.x+vec3(0.,ti.y,0.); }
    fxAO=mix(.45,1.,smoothstep(0.,.30,(1.-vQ.y)*vS.y))*mix(.7,1.,smoothstep(0.,.15,min(vQ.x,1.-vQ.x)*vS.x)); }
  else if(m==5){ vec3 nr=fxNR(6.,uv,1.6); fxAlb=B*fxC(6.,uv,1.6)*1.2; fxN=vec3(0.,nr.y*2.-1.,0.); fxRough=.45; fxMetal=.3; }
  else if(m==6){ vec2 q=vec2(uv.x,uv.y); vec3 a=fxC(7.,q,2.4),nr=fxNR(7.,q,2.4); fxAlb=a*B*1.35*(.75+.4*nz.r); fxN=T*(nr.x*2.-1.); fxRough=.5; fxMetal=.25; dirt=.35*nz.g; }
  else if(m==7||m==8||m==15){ vec4 r=m==7?rcH(vD.x):m==8?rcV(vD.x):rcP(vD.x); vec2 sz=m==8?vec2(vS.z,vS.y):vS.xy; vec3 a=fxAtlas(r,vQ,sz).rgb; fxAlb=a*.85*(.9+.15*nz.r); fxRough=.38; float ed=.82+.18*smoothstep(0.,.18,min(min(vQ.x*sz.x,(1.-vQ.x)*sz.x),min(vQ.y*sz.y,(1.-vQ.y)*sz.y))); fxEmit=a*uNight*(vD.y>.5&&!(m==7&&fxShut(seed,vD.x+1.))?1.25*ed:.05); }
  else if(m==9){ vec4 a=fxAtlas(rcK(vD.x),vQ,vS.xy); if(a.a<mix(.5,.3,far)) discard; fxAlb=a.rgb*(vD.x<2.5?vec3(.50,.46,.42):vec3(.8))*(.7+.5*nz.r); fxRough=.85; if(vD.x<2.5) fxAO=mix(.45,1.,vD.x>1.5?1.:vQ.y); }
  else if(m==10||m==11){ fxAlb=fxAtlas(rcK(m==10?4.:5.),vQ,vS.xy).rgb*.8*(.8+.25*nz.r); fxRough=.55; dirt=.4*nz.g; }
  else if(m==12){ float s=stripes(uv.x,.5,.5,w.x); fxAlb=mix(vec3(.72,.69,.62),B,s)*(.72+.35*nz.r); fxRough=.9; if(N.y<-.2){ fxEmit=fxAlb*.22*(1.-uNight); fxAlb*=.7; } }
  else if(m==14){ fxAlb=vec3(.20,.29,.28); fxMetal=.5; fxRough=.06; }
  else if(m==16){ fxAlb=vec3(.72,.73,.74)*(.85+.2*nz.r); fxMetal=.95; fxRough=.24+.12*nz.g; }
  else if(m==17){ vec2 q=(vQ-.5)*vec2(1.5,1.); float an=atan(q.x,q.y), r=length(q), sg=6.2832/5.; float a2=abs(mod(an+sg*.5,sg)-sg*.5); float st=step(r*cos(a2-.0)*1.+r*sin(a2)*1.376,.30); fxAlb=mix(vec3(.62,.02,.02),vec3(.85,.62,.03),st); fxRough=.85; fxEmit=fxAlb*.12*(1.-uNight); }
  else if(m==18){ float s=vD.z>.5?1.:max(stripes(uv.x,.12,.25,w.x),max(bd(vQ.y,0.,.05,fwidth(vQ.y)),bd(vQ.y,.93,1.,fwidth(vQ.y)))); if(s<mix(.5,ig,smoothstep(.03,.08,W))) discard; fxAlb=B; fxRough=.5; }
  else if(m==19){ fxAlb=vec3(.7); fxEmit=vec3(1.,.95,.85)*uNight*4.; }
  else if(m==20){ fxAlb=fxC(8.,uv.yx,1.5)*B*1.4; fxRough=.55; }
  else if(m==21){ vec3 nr=fxNR(9.,uv,2.6); fxAlb=fxC(9.,uv,2.6)*mix(vec3(1.),B*1.6,.4); fxN=T*(nr.x*2.-1.)+vec3(0.,nr.y*2.-1.,0.)*.5; fxRough=nr.z; }
  else { fxAlb=vec3(.74,.73,.69)*(.85+.2*nz.r); fxRough=.5; dirt=.3*nz.g; }
  fxAlb=mix(fxAlb,fxAlb*vec3(.34,.31,.26),clamp(dirt,0.,.85));
}
void main() {`)
    .replace('#include <color_fragment>', 'vec3 lxWp=lxWorldPos(vViewPosition), lxN=lxWorldDir(normalize(vNormal)); kitShade(lxWp,lxN,normalize(cameraPosition-lxWp)); diffuseColor.rgb=fxAlb*mix(1.,.8,uWet*(1.-fxMetal)); totalEmissiveRadiance+=fxEmit;')
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(fxRough,fxRough*.75,uWet);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=fxMetal;'));
}
export function kitMaterials() {
  const mat = new THREE.MeshStandardMaterial({ roughness: .8 }); mat.name = 'facade_kit'; mat.onBeforeCompile = kitPatch; mat.customProgramCacheKey = () => 'lx-kit';
  const depth = new THREE.MeshDepthMaterial(); depth.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + KIT_VS).replace('#include <begin_vertex>', KIT_POS); }; depth.customProgramCacheKey = () => 'lx-kit-d';
  return { mat, depth };
}

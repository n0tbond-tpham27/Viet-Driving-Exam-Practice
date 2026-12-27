// facade.js — procedural Vietnamese street walls: windows with fake recess + interior mapping, balconies, AC boxes, shutters, shop signs.
// Attribute contract is documented at the top of materials.js.
export const FACADE_VS_PARS = /* glsl */`
attribute vec4 aBld; flat varying vec4 vBld; varying vec2 vFUv;
`;
export const FACADE_VS = /* glsl */`
vBld = aBld; vFUv = uv;
`;
export const FACADE_FS_PARS = /* glsl */`
flat varying vec4 vBld; varying vec2 vFUv;
vec3 fxAlb, fxEmit; float fxRough, fxMetal, fxAO, fxRib;
float h11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
// antialiased centred box / band; coverage fades instead of shimmering when smaller than a pixel
float bx(vec2 p, vec2 h, vec2 w){ vec2 a=clamp((h-abs(p))/w+.5,0.,1.)*min(vec2(1.),2.*h/w); return a.x*a.y; }
float bd(float p, float a, float b, float w){ return clamp((p-a)/w+.5,0.,1.)*clamp((b-p)/w+.5,0.,1.)*min(1.,(b-a)/w); }
float stripes(float x, float period, float duty, float w){ float f=abs(fract(x/period)-.5)*period; float s=clamp((duty*period*.5-f)/w+.5,0.,1.); return mix(s,duty,smoothstep(.25,.6,w/period)); }
vec3 pal(float s){ // tube-house paints
  float k=floor(s*12.);
  if(k<1.) return vec3(.78,.62,.33); if(k<2.) return vec3(.80,.74,.60); if(k<3.) return vec3(.62,.74,.66); if(k<4.) return vec3(.60,.70,.78);
  if(k<5.) return vec3(.80,.60,.50); if(k<6.) return vec3(.82,.81,.77); if(k<7.) return vec3(.55,.56,.55); if(k<8.) return vec3(.70,.52,.36);
  if(k<9.) return vec3(.74,.78,.80); if(k<10.) return vec3(.80,.68,.44); if(k<11.) return vec3(.45,.60,.58); return vec3(.76,.70,.66);
}
vec3 vivid(float s){ float k=floor(s*8.);
  if(k<1.) return vec3(.72,.03,.03); if(k<2.) return vec3(.02,.12,.55); if(k<3.) return vec3(.85,.42,.01); if(k<4.) return vec3(.01,.30,.12);
  if(k<5.) return vec3(.75,.74,.70); if(k<6.) return vec3(.80,.62,.03); if(k<7.) return vec3(.55,.02,.25); return vec3(.02,.35,.50); }
// ray/box room: p on the opening (x centred, y from floor), d into the wall (+z = inwards). returns colour, a = depth 0..1
vec4 room(vec2 p, vec3 d, vec3 sz, float s, float shelves){
  vec3 q=vec3(p.x+sz.x*.5,p.y,0.); vec3 id=1./(d+vec3(1e-4)); vec3 t=(step(0.,d)*sz-q)*id; float m=min(t.x,min(t.y,t.z)); vec3 h=q+d*m;
  vec3 wall=mix(vec3(.75,.70,.60),pal(fract(s*7.3)),.6), c;
  if(m==t.z){ c=wall; vec2 g=vec2(h.x/.19+floor(h.y/.42)*.37,h.y/.42); float gr=h21(floor(g)+s*91.), up=.45+.5*h21(floor(g)+s*17.); if(shelves>0.) c=mix(c,mix(mix(vivid(gr),vec3(dot(vivid(gr),vec3(.33))),.45),vec3(.55,.48,.38),.35)*step(fract(g.y),up)*step(.08,fract(g.x))+.06,shelves*step(h.y,2.2)); else c*=1.-.45*step(h.y,1.1)*step(.25,fract(h.x*.6+s)); }
  else if(m==t.y) c=d.y<0.?vec3(.42,.36,.30):vec3(.85)+.9*step(length((h.xz-sz.xz*.5)/vec2(.5,.16*sz.z)),1.);
  else { c=wall*.8; if(shelves>0.) { float gr=h21(floor(vec2(h.z/.33,h.y/.42))+s*37.); c=mix(c,mix(vivid(gr),vec3(.5,.45,.38),.6)*(.4+.6*step(fract(h.y/.42),.4+.5*gr)),shelves*.85*step(h.y,2.2)); } }
  float z=clamp(h.z/sz.z,0.,1.); return vec4(c*(1.-.45*z),z);
}
void lxFacade(vec3 wp, vec3 N, vec3 V, vec3 tint, bool hasTint){
  float seed=fract(vBld.x), floors=max(1.,floor(vBld.x)), styleF=vBld.y; int style=int(styleF+.01);
  bool noShop=fract(styleF)>.25; float bay=max(vBld.z,.8), fh=max(vBld.w,2.4), H=floors*fh;
  vec2 uv=vFUv, w=max(fwidth(uv),vec2(1e-4)); float W=max(w.x,w.y), far=smoothstep(.35,1.6,W);
  vec3 T=normalize(cross(vec3(0.,1.,0.),N)); vec3 vt=vec3(dot(V,T),V.y,max(dot(V,N),.3)); vec2 par=-vt.xy/vt.z;   // uv shift per metre of depth
  float cx=floor(uv.x/bay), fy=floor(clamp(uv.y,0.,H-.01)/fh); vec2 p=vec2(uv.x-(cx+.5)*bay, uv.y-fy*fh);
  float rc=h21(vec2(cx,fy)+floor(seed*997.)), rb=h11(seed*413.7), age=h11(seed*77.1);
  vec4 nA=texture2D(uNoise,vec2(uv.x*.23+seed*7.,uv.y*.021)), nB=texture2D(uNoise,uv*.11+seed*3.);
  vec3 base=hasTint?tint:pal(h11(seed*911.3)); if(style==5&&!hasTint) base=vec3(.78,.58,.22); if(style==2&&!hasTint) base=mix(vec3(.55),vec3(.30,.33,.36),rb);
  // weathering: tropical mould runs from the parapet and below sills, splash zone at the foot
  float top=smoothstep(3.5,0.,H-uv.y), foot=smoothstep(1.1,0.,uv.y);
  float grime=(smoothstep(.45,.85,nA.r)*.5+top*smoothstep(.35,.8,nA.g)*.9+foot*(.35+.4*nB.g))*mix(.25,1.,age)*(style==2?.35:1.);
  vec3 wall=base*(.86+.28*nB.r)*mix(vec3(1.),vec3(.34,.33,.28),clamp(grime,0.,.85));
  fxAlb=wall; fxRough=.88; fxMetal=0.; fxEmit=vec3(0.); fxAO=1.; fxRib=0.;
  if(style==4){ // party wall: raw render, patched brick lines
    vec3 raw=mix(vec3(.46,.44,.41),wall,step(.55,rb)); fxAlb=raw*(.8+.35*nB.g)*mix(vec3(1.),vec3(.4,.39,.35),clamp(grime,0.,.8)); fxAlb*=1.-.12*bd(p.y,0.,.05,w.y); return; }
  bool shop=fy<.5&&!noShop&&(style==0||style==1||style==6);
  vec3 dIn=normalize(vec3(-vt.xy,vt.z));
  if(shop){
    float sw=style==0?bay*2.:bay, sx=floor(uv.x/sw); float r=h21(vec2(sx,3.)+floor(seed*997.)); vec2 q=vec2(uv.x-(sx+.5)*sw,uv.y);
    float oh=fh-1.0, open=bx(q-vec2(0.,oh*.5),vec2(sw*.5-.14,oh*.5),w); vec2 qi=q+par*.25; float isOpen=step(.34,r);
    if(isOpen>.5){
      vec4 rm=room(q,dIn,vec3(sw-.28,oh,6.),r,step(.38,h11(r*17.3))); float lit=max(.10,uNight*step(.42,r)*1.); vec3 L=mix(vec3(1.,.93,.82),vec3(.86,.95,1.),step(.6,h11(r*55.)));
      rm.rgb=mix(rm.rgb,vec3(.38,.33,.28),far*.6);
      float glass=step(.7,h11(r*91.)); float mull=glass*max(stripes(qi.x+sw*.5,sw/3.,.03,w.x),bd(qi.y,oh-.62,oh-.56,w.y));
      vec3 inner=mix(rm.rgb*.22,vec3(.25),mull); fxAlb=mix(fxAlb,inner,open); fxEmit+=open*(1.-mull)*rm.rgb*L*(uNight*step(.42,r)*1.15);
      fxRough=mix(fxRough,mix(.8,.12,glass),open);
    } else {
      vec3 sc=r<.12?vec3(.10,.22,.42):r<.2?vec3(.12,.32,.22):vec3(.42,.43,.43); float rib=stripes(uv.y,.09,.4,w.y);
      fxAlb=mix(fxAlb,sc*(.72+.35*rib)*(1.-.35*smoothstep(.5,.8,nA.g)),open); fxRough=mix(fxRough,.5,open); fxMetal=mix(0.,.35,open); fxRib=open*cos(uv.y/.09*6.2832)*(1.-smoothstep(.02,.06,w.y));
    }
    fxAO*=1.-.45*open*smoothstep(.5,0.,oh-uv.y);
    // signboard
    float sb=bx(vec2(q.x,uv.y-(oh+.48)),vec2(sw*.5-.05,.40),w); float hs=h11(r*331.); vec3 sc=vivid(hs), ink=dot(sc,vec3(.33))>.3?vec3(.45,.02,.02):vec3(.95,.92,.80);
    vec2 g=vec2((q.x+sw*.5)/.26,(uv.y-(oh+.40))/.36); vec2 gi=floor(g), gf=fract(g)-.5; float ch=h21(gi+r*77.);
    float margin=step(1.,gi.x)*step(gi.x,floor(sw/.26)-2.)*step(.14,ch)*step(0.,g.y)*step(g.y,1.);
    float gl=margin*max(bx(gf-vec2(-.24,0.),vec2(.07,.40),w/.3), max(bx(gf-vec2(.02,ch>.5?.33:-.33),vec2(.26,.07),w/.3), max(bx(gf-vec2(.22,ch>.7?.18:-.16),vec2(.07,.22),w/.3), step(.45,ch)*bx(gf,vec2(.22,.06),w/.3))));
    float sub=bd(uv.y,oh+.16,oh+.27,w.y)*stripes(q.x+r,.11,.6,w.x)*step(abs(q.x),sw*.32); float txt=mix(max(gl,sub*.8),.25,far);
    vec3 sign=mix(sc,ink,txt); fxAlb=mix(fxAlb,sign*.8,sb); fxRough=mix(fxRough,.42,sb); fxEmit+=sb*sign*uNight*(hs>.75?.3:1.3)*step(.18,r);
    fxAlb*=1.-.5*bd(uv.y,oh-.02,oh+.08,w.y); return;
  }
  // ── upper floors
  vec2 hw=vec2(.62,.78); float sill=.95, balc=0., curtain=.4, frameW=.05; vec3 frame=vec3(.62), gl=vec3(.05,.065,.07); float glM=0.;
  if(style==0){ float b2=step(.35,rb); balc=b2; hw=b2>.5?vec2(min(.72,bay*.38),1.12):vec2(min(.6,bay*.34),.72); sill=b2>.5?.12:.95; frame=h11(seed*51.)<.4?vec3(.16,.09,.05):vec3(.66); }
  else if(style==1){ balc=step(.5,fract((cx+floor(rb*2.))*.5)); hw=balc>.5?vec2(bay*.36,1.08):vec2(bay*.30,.72); sill=balc>.5?.1:.9; }
  else if(style==2){ hw=vec2(bay*.5-.035,fh*.5-.30); sill=.42; frame=vec3(.22,.23,.24); gl=mix(vec3(.03,.07,.09),vec3(.06,.08,.06),rb); glM=.55; curtain=.25; frameW=.02; }
  else if(style==3){ balc=step(.6,rc)*step(.5,fy); hw=vec2(.8,.95); sill=.7; frame=vec3(.72); }
  else if(style==5){ hw=vec2(bay*.38,.8); sill=.9; frame=vec3(.10,.22,.30); }
  else { hw=vec2(bay*.5-.05,fh*.32); sill=fh*.2; if(rc<.6){ fxAlb=mix(vec3(.62),base,.4)*(1.-.35*(1.-bx(p-vec2(0.,fh*.5),vec2(bay*.5-.01,fh*.5-.01),w))); fxRough=.4; fxMetal=.4; return; } }
  vec2 c=vec2(0.,sill+hw.y); float opening=bx(p-c,hw,w); float dep=style==2?.05:.20; vec2 pr=p+par*dep;
  float inside=bx(pr-c,hw-frameW,w); vec2 lp=pr-c;
  float mull=1.-(1.-bx(vec2(lp.x,0.),vec2(.025,1.),w))*(1.-(style==2?0.:bx(vec2(lp.y-hw.y*.45,0.),vec2(.02,1.),w.yx)));
  float gmask=opening*inside*(1.-mull);
  // trim around the opening + sill drip
  float trim=bx(p-c,hw+.09,w)-opening; if(style!=2) fxAlb=mix(fxAlb,mix(base*1.12,vec3(.8),.5),trim*.75);
  fxAlb=mix(fxAlb,frame*(style==2?1.:.85),opening*(1.-inside*(1.-mull))); fxAO*=1.-opening*(1.-inside)*.55; fxRough=mix(fxRough,.5,opening);
  float lit=uNight*step(style==2?.68:.52,h21(vec2(rc*91.,seed*17.)+fy)); vec3 L=h11(rc*37.)<.6?vec3(1.,.78,.50):vec3(.82,.92,1.);
  vec4 rm=room(vec2(p.x,p.y),dIn,vec3(bay,fh,4.),rc,0.); float cur=step(h11(rc*19.),curtain)*max(step(abs(lp.x),hw.x)*step(hw.x*.35,abs(lp.x)),step(h11(rc*23.),.4));
  vec3 cc=mix(vec3(.72,.66,.55),pal(h11(rc*71.)),.5)*(.75+.25*stripes(lp.x,.11,.5,w.x)); vec3 inner=mix(rm.rgb,cc,cur); inner=mix(inner,vec3(.42,.38,.33),far);
  fxAlb=mix(fxAlb,gl+inner*(style==2?.02:.07)*(1.+cur),gmask); fxRough=mix(fxRough,.07+.05*rc,gmask); fxMetal=mix(fxMetal,glM,gmask);
  fxEmit+=gmask*lit*inner*L*(style==2?.38:.55)*(.4+1.1*h11(rc*131.));
  // AC condenser beside / under the window
  if(style<2&&balc<.5&&h11(rc*211.)<.45){ vec2 a=p-vec2((h11(rc*7.)-.5)*(bay-1.),.42); float bxm=bx(a,vec2(.40,.27),w), fan=smoothstep(.20,.18,length(a-vec2(-.1,0.))+W); fxAlb*=1.-.45*bx(a-vec2(.05,-.12),vec2(.42,.27),w+.12); fxAlb=mix(fxAlb,mix(vec3(.62,.62,.58),vec3(.10),fan*.8*stripes(length(a-vec2(-.1,0.)),.05,.6,W)),bxm); fxRough=mix(fxRough,.55,bxm); fxEmit*=1.-bxm; }
  // floor band + balcony: slab edge at floor level, railing pushed 0.7 m towards the viewer
  float slab=bd(p.y,0.,.13,w.y); if(style!=2) fxAlb=mix(fxAlb,mix(base,vec3(.8),.35)*.95*(1.-.4*nA.g*age),slab*(style==0||balc>.5?.9:.35));
  if(balc>.5&&fy>.5){
    vec2 o=uv-par*.7*min(1.,1.5/length(vec2(1.,length(par)))); vec2 q=vec2(o.x-(cx+.5)*bay,o.y-fy*fh); float ext=style==0?bay*.5:hw.x+.25, inx=clamp((ext-abs(q.x))/w.x+.5,0.,1.);
    fxAO*=1.-.4*smoothstep(fh-1.3,fh-.1,p.y)*step(fy,floors-1.5);                       // shade under the slab above
    float solid=step(.72,rb), rail=max(bd(q.y,.98,1.05,w.y),max(bd(q.y,.13,1.,w.y)*mix(stripes(q.x,.13,.2,w.x),1.,solid),bd(q.y,.13,.19,w.y)))*inx, sl=bd(q.y,-.06,.14,w.y)*inx;
    vec3 rc3=solid>.5?base*1.05:(h11(seed*5.)<.5?vec3(.06):vec3(.5,.5,.5)); float m=max(rail,sl); fxAlb=mix(fxAlb,mix(rc3,mix(base,vec3(.8),.4),sl),m); fxEmit*=1.-m*.9; fxRough=mix(fxRough,.6,m); fxMetal*=1.-m;
    float leaf=texture2D(uNoise,q*vec2(.9,1.1)+seed*9.).g, plant=smoothstep(.52,.6,leaf-abs(q.y-1.05)*.55)*inx*step(.45,h11(rc*3.1))*(1.-far*.5); fxAlb=mix(fxAlb,vec3(.05,.13,.03)*(.6+leaf),plant); fxEmit*=1.-plant; fxRough=mix(fxRough,.85,plant);
  }
  float corn=bd(uv.y,H-.32,H+.05,w.y); if(style!=2) fxAlb=mix(fxAlb,mix(base,vec3(.8),.3)*(1.-.5*clamp(grime,0.,1.)),corn); fxAlb*=1.-.3*bd(uv.y,H-.42,H-.32,w.y);
}
`;

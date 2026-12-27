// materials.js — shared PBR materials.                                             (owner: render)
//
// ── CONTRACT FOR GEOMETRY PRODUCERS ────────────────────────────────────────────────────────────────
// materials.get(name)   shared MeshStandardMaterial. uv in METRES. Never clone / mutate; set mesh.receiveShadow yourself.
//   GROUND FAMILY (anti-tiling, grime, wetness, puddles, planar reflection): asphalt asphalt_worn concrete sidewalk curb dirt grass
//     normals up; uv may be rotated freely. Reflections only appear on faces with normal.y > 0.5 near y = 0..0.2.
//   PAINT: paint_white paint_yellow — transparent, depthWrite off, polygonOffset on: put them 3-10 mm above the road, no uv needed.
//   GLOW (dark by day, HDR emissive at night, blooms): lamp_glow window_glow neon_red neon_green neon_blue neon_pink neon_yellow
//   Others: water glass metal brick plaster plaster_yellow roof_tile roof_metal rail leather plastic_dark plastic_grey fabric
//
// materials.facade()    ONE material for every building wall (merged or instanced; any get('facade_*') returns it too). Attributes:
//   uv     vec2  u = metres along the wall from its LEFT edge seen from OUTSIDE, v = metres above the pavement
//                (make u span a whole number of bays:  bay = len / max(1, round(len / nominalBay)) )
//   normal       outward, horizontal
//   aBld   vec4  x = floors + seed   (integer part = number of storeys incl. ground, fraction = seed 0..0.999, same for a whole building)
//                y = style: 0 shophouse | 1 apartment | 2 office glass | 3 villa | 4 blank party wall | 5 school/public | 6 mall
//                    add 0.5 to suppress ground-floor shops (styles 0,1,6 have shops by default)
//                z = bay width in metres      (nominal: shophouse 2, apartment 3.2, office 1.6, villa 3, school 3.6, mall 4)
//                w = storey height in metres  (wall height = floors * w)
//   color  vec3  optional paint tint (linear). Absent → tint picked from a Vietnamese pastel palette by seed.
//                Use materials.facade({vertexColors:true}) when the geometry has it.
// ────────────────────────────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { U, initShared, installGlobalPatch, COMMON_GLSL, patchField, LAYERS } from './shared.js';
import { FACADE_VS_PARS, FACADE_VS, FACADE_FS_PARS } from './facade.js';
export { LAYERS };

// fallback look (used when a texture set is missing) + per-material behaviour
const D = {
  //            colour     rough metal  ground: stochastic, wet response, puddles
  asphalt:      { c: 0x4a4a4c, r: .92, g: { stoch: 1, wet: 1, pud: 1 } },
  asphalt_worn: { c: 0x565451, r: .94, g: { stoch: 1, wet: 1, pud: 1 } },
  concrete:     { c: 0x9b978e, r: .88, g: { stoch: 1, wet: .8, pud: .6 } },
  sidewalk:     { c: 0x9a8a7c, r: .82, g: { stoch: 0, wet: .85, pud: .5 } },
  curb:         { c: 0xa9a69e, r: .85, g: { stoch: 0, wet: .7, pud: 0 } },
  dirt:         { c: 0x6d5a43, r: .97, g: { stoch: 1, wet: .6, pud: .7 } },
  grass:        { c: 0x4d6630, r: .95, g: { stoch: 1, wet: .3, pud: 0 } },
  metal: { c: 0x8f9396, r: .42, m: 1, plain: 1 }, brick: { c: 0x8c4b38, r: .9 }, plaster: { c: 0xd8d0bd, r: .9 }, plaster_yellow: { c: 0xd9b25a, r: .9 },
  roof_tile: { c: 0x9c4a30, r: .82 }, roof_metal: { c: 0x7f8f98, r: .5, m: .6 }, rail: { c: 0x77706a, r: .35, m: 1 },
  leather: { c: 0x1b1a19, r: .55 }, plastic_dark: { c: 0x141416, r: .62 }, plastic_grey: { c: 0x55575a, r: .6 }, fabric: { c: 0x33353a, r: .95 },
};
const GLOW = { lamp_glow: [0xffd9a0, 14, .12], window_glow: [0xffcf8a, 2.2, .05], neon_red: [0xff1a12, 7, .35], neon_green: [0x16ff5a, 5, .3], neon_blue: [0x1e6bff, 7, .35], neon_pink: [0xff2a9a, 6, .35], neon_yellow: [0xffb417, 6, .35] };

const GROUND_PARS = /* glsl */`
uniform sampler2D uRefl; uniform mat4 uReflMat; uniform float uReflOn, uReflLod;
vec4 lxOrm; vec3 lxNrm; float lxPud, lxWetK; vec3 lxWp; float lxDist;
vec4 lxTex(sampler2D t, vec2 uv, vec2 dx, vec2 dy, vec2 oa, vec2 ob, float f){
#if LX_STOCH
  return mix(textureGrad(t,uv+oa,dx,dy),textureGrad(t,uv+ob,dx,dy),f);
#else
  return textureGrad(t,uv,dx,dy);
#endif
}
float lxIGN(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
// expanding raindrop rings → xz normal offset
vec2 lxRipple(vec2 p, float t){ vec2 i=floor(p), f=fract(p)-.5; vec3 h=texture2D(uNoise,(i+.5)/256.).bga; float tt=t+h.x*7.; float ph=fract(tt); vec2 o=(vec2(fract(h.y*7.+floor(tt)*.37),fract(h.z*5.+floor(tt)*.61))-.5)*.5;
  vec2 d=f-o; float r=length(d)+1e-4, x=(r-ph*.42)*42.; return d/r*sin(x)*exp(-x*x*.10)*(1.-ph)*(1.-ph)*step(r,.48); }
// mirrored scene, stretched vertically like light on wet asphalt; blur grows with roughness
vec3 lxPlanar(vec3 wp, vec3 wn, float rough, float dist){
  vec4 c=uReflMat*vec4(wp,1.); vec2 uv=c.xy/c.w; vec2 vn=(viewMatrix*vec4(wn.x,0.,wn.z,0.)).xy;
  uv+=vec2(vn.x*.10,vn.y*.22)*(.35+.65*smoothstep(0.,12.,dist));
  float s=.006+rough*.26, lod=clamp(rough*7.,0.,uReflLod), j=lxIGN(gl_FragCoord.xy)-.5; vec3 a=vec3(0.); float tw=0.;
  for(int i=-3;i<=3;i++){ float k=(float(i)+j*.6)/3.; float w=exp(-k*k*1.6); vec2 q=uv+vec2(0.,k*s); a+=w*min(textureLod(uRefl,clamp(q,.002,.998),lod).rgb,vec3(40.)); tw+=w; }
  return a/tw;
}`;
const GROUND_MAP = /* glsl */`
lxWp=lxWorldPos(vViewPosition); lxDist=length(vViewPosition); vec3 lxGN=lxWorldDir(normalize(vNormal)); float lxUp=smoothstep(.5,.8,lxGN.y);
{ vec2 uv=vMapUv, dx=dFdx(uv), dy=dFdy(uv), oa=vec2(0.), ob=vec2(0.); float f=0.;
#if LX_STOCH
  float k=texture2D(uNoise,uv*.043).r*9., i=floor(k); oa=sin(vec2(3.,7.)*i)*2.; ob=sin(vec2(3.,7.)*(i+1.))*2.; f=smoothstep(.25,.75,k-i);
#endif
  vec4 a=lxTex(map,uv,dx,dy,oa,ob,f); lxOrm=lxTex(roughnessMap,uv,dx,dy,oa,ob,f); lxNrm=lxTex(normalMap,uv,dx,dy,oa,ob,f).xyz*2.-1.;
  vec3 m1=texture2D(uNoise,lxWp.xz*.0137).rga, m2=texture2D(uNoise,lxWp.xz*.071+.37).rgb;
  float macro=.80+.40*mix(m1.x,m2.x,.4), stain=smoothstep(.60,.82,m2.y*.6+m1.y*.4)*.22;            // sun-bleach vs. oil / dirt
  a.rgb*=macro*(1.-stain)*mix(vec3(1.),vec3(1.05,.99,.90),m1.z*.7);
  // wetness
  float w=uWet*LX_WET; lxWetK=w*mix(.35,1.,lxUp); float low=texture2D(uNoise,lxWp.xz*.031+.11).r*.65+m2.x*.35+(.5-dot(a.rgb,vec3(.33)))*.10;
  lxPud=LX_PUD*lxUp*uWet*smoothstep(.60-.14*uWet,.70-.12*uWet,low);
  a.rgb*=mix(1.,.46,lxWetK*(.75+.25*lxPud)); lxOrm.g=mix(lxOrm.g,lxOrm.g*.50+.03,lxWetK); lxOrm.g=mix(lxOrm.g,.035,lxPud); lxOrm.r=mix(lxOrm.r,1.,lxPud);
  lxNrm.xy*=mix(1.,.55,lxWetK)*(1.-lxPud*.97);
  diffuseColor*=a; }`;
const GROUND_N = /* glsl */`
  normal=normalize(tbn*vec3(lxNrm.xy*normalScale,lxNrm.z));
  if(uRain>.01&&lxUp>.5&&lxDist<45.){ vec2 rp=(lxRipple(lxWp.xz*2.3,uTime*1.3)+lxRipple(lxWp.xz*3.1+7.7,uTime*1.7+.5))*uRain*(.05+.30*lxPud)*smoothstep(45.,12.,lxDist); normal=normalize(normal+(viewMatrix*vec4(rp.x,0.,rp.y,0.)).xyz); }
  if(lxPud>.01) normal=normalize(normal+(viewMatrix*vec4((texture2D(uNoise,lxWp.xz*.21+uTime*.013).rg-.5)*.03*lxPud,0.,0.).xzyw).xyz);`;
const GROUND_REFL = /* glsl */`
#include <lights_fragment_maps>
irradiance+=lxField(lxWp,lxWorldDir(geometryNormal));
if(uReflOn>0.){ float k=uReflOn*lxUp*smoothstep(.62,.22,material.roughness); if(k>.003) radiance=mix(radiance,lxPlanar(lxWp,lxWorldDir(geometryNormal),material.roughness,lxDist),k); }`;

function groundPatch(def) {
  const g = def.g;
  return shader => {
    for (const k in U) shader.uniforms[k] = U[k];
    let f = shader.fragmentShader;
    f = f.replace('#include <common>', `#include <common>\n#define LX_WET ${g.wet.toFixed(2)}\n#define LX_PUD ${g.pud.toFixed(2)}\n${COMMON_GLSL}\n${''}`)
      .replace('void main() {', GROUND_PARS + '\nvoid main() {')
      .replace('#include <map_fragment>', GROUND_MAP)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(roughness*lxOrm.g,.03,1.);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=0.;')
      .replace('#include <normal_fragment_maps>', GROUND_N)
      .replace('#include <lights_fragment_maps>', GROUND_REFL)
      .replace('#include <aomap_fragment>', THREE.ShaderChunk.aomap_fragment.replace('texture2D( aoMap, vAoMapUv ).r', 'lxOrm.r'));
    shader.fragmentShader = f;
  };
}
function paintPatch(shader) { // worn thermoplastic: alpha eaten by noise, wet + reflective like the road it sits on
  for (const k in U) shader.uniforms[k] = U[k];
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\n#define LX_STOCH 0\n' + COMMON_GLSL)
    .replace('void main() {', GROUND_PARS + '\nvoid main() {')
    .replace('#include <map_fragment>', /* glsl */`lxWp=lxWorldPos(vViewPosition); lxDist=length(vViewPosition);
      { vec4 a=texture2D(uNoise,lxWp.xz*.19), b=texture2D(uNoise,lxWp.xz*1.3+.4); float fade=smoothstep(60.,15.,lxDist);
        float wear=smoothstep(.70,.88,a.r*.62+b.b*.38)*.85+smoothstep(.55,.95,b.g)*.18; diffuseColor.a*=1.-wear*mix(.55,1.,fade); diffuseColor.rgb*=.82+.25*a.g;
        float low=texture2D(uNoise,lxWp.xz*.031+.11).r*.65+texture2D(uNoise,lxWp.xz*.071+.37).r*.35; lxPud=uWet*smoothstep(.60-.14*uWet,.70-.12*uWet,low); diffuseColor.rgb*=mix(1.,.72,uWet); diffuseColor.a*=1.-.25*lxPud; }`)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(mix(.62,.30,uWet),.04,lxPud);')
    .replace('#include <lights_fragment_maps>', GROUND_REFL.replace('uReflOn*lxUp', 'uReflOn'));
}
function facadePatch(shader) {
  for (const k in U) shader.uniforms[k] = U[k];
  shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + FACADE_VS_PARS).replace('#include <uv_vertex>', '#include <uv_vertex>\n' + FACADE_VS);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\n' + COMMON_GLSL).replace('void main() {', FACADE_FS_PARS + '\nvoid main() {')
    .replace('#include <color_fragment>', /* glsl */`
      vec3 lxWp=lxWorldPos(vViewPosition), lxN=lxWorldDir(normalize(vNormal)); vec3 lxTint=vec3(1.); bool lxHas=false;
      #ifdef USE_COLOR
        lxTint=vColor.rgb; lxHas=true;
      #endif
      lxFacade(lxWp,lxN,normalize(cameraPosition-lxWp),lxTint,lxHas); fxAlb*=mix(1.,.72,uWet*(1.-fxMetal)*smoothstep(1.5,.3,vFUv.y)+uWet*.25); diffuseColor.rgb=fxAlb; totalEmissiveRadiance+=fxEmit;`)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(fxRough,fxRough*.75,uWet);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=fxMetal;')
    .replace('#include <normal_fragment_maps>', 'normal=normalize(normal+(viewMatrix*vec4(0.,fxRib*.35,0.,0.)).xyz);')
    .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\nirradiance+=lxField(lxWp,lxN);')
    .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse*=fxAO; reflectedLight.directDiffuse*=mix(1.,fxAO,.6);');
}
function waterPatch(shader) {
  for (const k in U) shader.uniforms[k] = U[k];
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\n#define LX_STOCH 0\n' + COMMON_GLSL).replace('void main() {', GROUND_PARS + '\nvoid main() {')
    .replace('#include <normal_fragment_maps>', `lxWp=lxWorldPos(vViewPosition); lxDist=length(vViewPosition); { vec2 a=texture2D(uNoise,lxWp.xz*.045+uTime*vec2(.010,.006)).rg+texture2D(uNoise,lxWp.xz*.17-uTime*vec2(.012,.017)).ga-1.; normal=normalize(normal+(viewMatrix*vec4(a.x*.16,0.,a.y*.16,0.)).xyz); }`)
    .replace('#include <lights_fragment_maps>', GROUND_REFL.replace('uReflOn*lxUp', 'uReflOn'));
}

const px = (r, g, b) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return t; };

export class Materials {
  constructor(ctx) { this.ctx = ctx; this.map = new Map(); this.man = {}; this.glow = []; this.stoch = true; initShared(); installGlobalPatch(); ctx.materials ??= this; }
  async init() {
    try { this.man = await this.ctx.assets.json('assets/tex/manifest.json'); } catch { console.warn('materials: no texture manifest, using plain colours'); }
    for (const n of Object.keys(D)) this.get(n);
    this.ctx.bus?.on('env:change', () => this.refresh()); this.refresh();
  }
  setQuality(q) { // low: no stochastic sampling
    const s = q.stoch !== false; if (s === this.stoch) return; this.stoch = s;
    for (const [n, m] of this.map) if (D[n]?.g) { m.defines.LX_STOCH = s && D[n].g.stoch ? 1 : 0; m.needsUpdate = true; }
  }
  refresh() { const n = U.uNight.value; for (const m of this.glow) m.emissiveIntensity = m.userData.glow * (m.userData.day + (1 - m.userData.day) * n); }
  _tex(name) {
    const e = this.man[name]; if (!e) return null; const A = this.ctx.assets, p = f => f && (f.startsWith('assets/') ? f : 'assets/tex/' + f), rep = 1 / (e.tile || 2);
    const load = (f, srgb) => { if (!f) return null; const t = A.texture(p(f), { srgb, aniso: 8 }); t.repeat.set(rep, rep); return t; };
    return { map: load(e.color, true), normal: load(e.normal, false), orm: load(e.orm || e.rough, false), split: !e.orm };
  }
  _make(name) {
    if (GLOW[name]) { const [c, i, day] = GLOW[name]; const m = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: c, roughness: .4 }); m.userData = { glow: i, day }; this.glow.push(m); m.emissiveIntensity = i * (day + (1 - day) * U.uNight.value); return m; }
    if (name === 'paint_white' || name === 'paint_yellow') {
      const m = new THREE.MeshStandardMaterial({ color: name === 'paint_white' ? 0xe2e1da : 0xe0a010, roughness: .6, transparent: true, opacity: .96, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
      m.onBeforeCompile = paintPatch; m.customProgramCacheKey = () => 'lx-paint'; return m;
    }
    if (name === 'water') { const m = new THREE.MeshStandardMaterial({ color: 0x24332a, roughness: .08 }); m.onBeforeCompile = waterPatch; m.customProgramCacheKey = () => 'lx-water'; return m; }
    if (name === 'glass') return new THREE.MeshStandardMaterial({ color: 0x0d1213, roughness: .04, metalness: .1, transparent: true, opacity: .35, envMapIntensity: 1.3 });
    const d = D[name]; if (!d) { console.warn('materials: unknown', name); return new THREE.MeshStandardMaterial({ color: 0x888888, roughness: .8 }); }
    const t = d.plain ? null : this._tex(name), m = new THREE.MeshStandardMaterial({ roughness: 1 });
    if (d.g) { // the ground shader always has all three samplers
      m.map = t?.map ?? null; if (!m.map) { const c = new THREE.Color(d.c).getRGB({}, THREE.SRGBColorSpace); m.map = px(c.r * 255, c.g * 255, c.b * 255); m.map.colorSpace = THREE.SRGBColorSpace; }
      m.normalMap = t?.normal ?? px(128, 128, 255); m.roughnessMap = m.aoMap = t?.orm ?? px(255, d.r * 255, 0);
      if (t?.orm && t.split) console.warn('materials: ' + name + ' has no packed orm; using rough map for all channels');
      m.defines.LX_STOCH = this.stoch && d.g.stoch ? 1 : 0; m.onBeforeCompile = groundPatch(d); m.customProgramCacheKey = () => 'lx-ground-' + d.g.wet + '-' + d.g.pud; return m;
    }
    if (t?.map) { m.map = t.map; m.normalMap = t.normal; if (t.orm) { m.roughnessMap = t.orm; if (!t.split) { m.aoMap = m.metalnessMap = t.orm; m.metalness = 1; } } else m.roughness = d.r; }
    else { m.color.set(d.c); m.roughness = d.r; m.metalness = d.m || 0; }
    return m;
  }
  get(name) {
    if (name.startsWith('facade')) return this.facade();
    let m = this.map.get(name); if (!m) { m = this._make(name); m.name = name; this.map.set(name, m); } return m;
  }
  facade({ vertexColors = false } = {}) {
    const k = vertexColors ? 'facade:c' : 'facade'; let m = this.map.get(k); if (m) return m;
    m = new THREE.MeshStandardMaterial({ vertexColors, roughness: .9 }); m.name = k; m.onBeforeCompile = facadePatch; m.customProgramCacheKey = () => 'lx-facade'; this.map.set(k, m); return m;
  }
  // emissive helper for other modules (traffic lights, brake lamps…): HDR value > 1 blooms. Not night-scaled.
  emissive(color, intensity = 4) { const k = 'em' + color + '/' + intensity; let m = this.map.get(k); if (!m) { m = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: color, emissiveIntensity: intensity, roughness: .4 }); this.map.set(k, m); } return m; }
  update() {}
  dispose() { for (const m of this.map.values()) m.dispose(); }
}
export { patchField };

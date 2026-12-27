// pipeline.js — HDR frame: light field → planar reflection → one mirror → MSAA scene → GTAO → (motion blur) → bloom → AgX grade → (FXAA).
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { U, LAYERS, installGlobalPatch } from './shared.js';
import { PlanarReflection } from './reflection.js';
export { LAYERS };

export const QUALITY = {
  low:    { maxPR: 1,   scale: .8, minScale: .5, msaa: 0, fxaa: 1, ao: 0, bloom: 4, mb: 0, refl: .25, reflEvery: 2, shadow: 1024, shadowEvery: 2, radii: [16, 50, 130], stoch: false, rain: 1500, field: 512, headShadow: false, mirrorEvery: 2 },
  medium: { maxPR: 1,   scale: 1, minScale: .6,  msaa: 2, fxaa: 0, ao: 0, bloom: 5, mb: 0, refl: .33, reflEvery: 2, shadow: 1536, shadowEvery: 1, radii: [15, 48, 150], stoch: true, rain: 2500, field: 512, headShadow: false, mirrorEvery: 1 },
  high:   { maxPR: 1.25, scale: 1, minScale: .65, msaa: 4, fxaa: 0, ao: 1, bloom: 6, mb: 0, refl: .5, reflEvery: 1, shadow: 2048, shadowEvery: 1, radii: [14, 48, 170], stoch: true, rain: 4000, field: 1024, headShadow: true, mirrorEvery: 1 },
  ultra:  { maxPR: 1.5, scale: 1, minScale: .75, msaa: 4, fxaa: 0, ao: 1, bloom: 6, mb: 1, refl: .66, reflEvery: 1, shadow: 3072, shadowEvery: 1, radii: [14, 50, 220], stoch: true, rain: 5000, field: 1024, headShadow: true, mirrorEvery: 1 },
};

const VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const mat = (fs, uniforms, extra = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: '#include <common>\nvarying vec2 vUv;\n' + fs, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
const v = x => ({ value: x });
// uS = used fraction of the source texture (dynamic resolution), uTx = source texel
const SRC = 'uniform sampler2D t; uniform vec2 uS,uTx; vec3 S(vec2 u){ return texture2D(t,clamp(u,uTx*.5,uS-uTx*.5)).rgb; }\n';
const DOWN0 = SRC + `uniform float uExp; vec3 K(vec3 c){ c=min(c*uExp,vec3(14.)); float l=max(c.r,max(c.g,c.b)); float s=clamp(l-.75,0.,.9); s=s*s/1.8; return c*max(s,l-1.2)/max(l,1e-4); }
float W(vec3 c){ return 1./(1.+max(c.r,max(c.g,c.b))); }
void main(){ vec2 u=vUv*uS; vec3 a=K(S(u+uTx*vec2(-1,-1))),b=K(S(u+uTx*vec2(1,-1))),c=K(S(u+uTx*vec2(-1,1))),d=K(S(u+uTx)),e=K(S(u)); float wa=W(a),wb=W(b),wc=W(c),wd=W(d),we=W(e)*2.; gl_FragColor=vec4((a*wa+b*wb+c*wc+d*wd+e*we)/(wa+wb+wc+wd+we),1.); }`;
const DOWN = SRC + 'void main(){ vec2 u=vUv*uS; gl_FragColor=vec4((S(u)*4.+S(u-uTx)+S(u+uTx)+S(u+uTx*vec2(1,-1))+S(u+uTx*vec2(-1,1)))/8.,1.); }';
const UP = SRC + `uniform float uK; void main(){ vec2 u=vUv*uS,o=uTx; vec3 c=S(u+vec2(-o.x*2.,0.))+S(u+vec2(o.x*2.,0.))+S(u+vec2(0.,o.y*2.))+S(u-vec2(0.,o.y*2.)); c+=2.*(S(u+o)+S(u-o)+S(u+vec2(o.x,-o.y))+S(u+vec2(-o.x,o.y))); gl_FragColor=vec4(c/12.*uK,1.); }`;
const DEPTH = `uniform sampler2D tD; uniform vec2 uS,uTx; uniform vec4 uP; /* 1/p00, 1/p11, near, far */
float Z(vec2 u){ float d=textureLod(tD,clamp(u,uTx*.5,uS-uTx*.5),0.).r; return uP.z*uP.w/(uP.w-d*(uP.w-uP.z)); }
vec2 SN(vec2 u){ return (floor(clamp(u,uTx*.5,uS-uTx*.5)/uTx)+.5)*uTx; }
vec3 VP(vec2 u){ u=SN(u); float z=Z(u); return vec3((u/uS*2.-1.)*uP.xy*z,-z); }
`;
const GTAO = DEPTH + `uniform float uProj; 
void main(){ vec2 u=SN(vUv*uS+uTx*.25); vec3 P=VP(u); float z=-P.z; if(z>140.){ gl_FragColor=vec4(1.,1.,0.,1.); return; }
  vec2 e=uTx; vec3 r=VP(u+vec2(e.x,0.))-P,l=P-VP(u-vec2(e.x,0.)),tp=VP(u+vec2(0.,e.y))-P,b=P-VP(u-vec2(0.,e.y));
  vec3 N=normalize(cross(abs(r.z)<abs(l.z)?r:l,abs(tp.z)<abs(b.z)?tp:b)), V=normalize(-P);
  float n1=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))), n2=fract(n1*7.31+.37);
  float R=mix(.35,1.6,smoothstep(1.,8.,z)), pr=min(R*uProj/z,.12); float vis=0.; vec2 asp=vec2(uP.y/uP.x,1.);
  for(int s=0;s<2;s++){ float ph=(float(s)+n1)*PI*.5; vec2 o=vec2(cos(ph),sin(ph)); vec3 D=vec3(o,0.), ax=normalize(cross(D,V)), od=D-dot(D,V)*V, pn=N-ax*dot(N,ax); float pl=length(pn), cn=clamp(dot(pn,V)/max(pl,1e-4),0.,1.), n=sign(dot(od,pn))*acos(cn); vec2 c=vec2(-1.);
    for(int k=0;k<4;k++){ float q=(float(k)+n2+.15)/4.; vec2 off=o*asp*q*q*pr*uS; vec3 a=VP(u+off)-P,b2=VP(u-off)-P; float la=length(a),lb=length(b2); c.x=max(c.x,mix(-1.,dot(a/la,V),clamp(1.6-la/R*1.6,0.,1.))); c.y=max(c.y,mix(-1.,dot(b2/lb,V),clamp(1.6-lb/R*1.6,0.,1.))); }
    float h1=acos(clamp(c.x,-1.,1.)),h0=-acos(clamp(c.y,-1.,1.)); h0=n+max(h0-n,-PI*.5); h1=n+min(h1-n,PI*.5);
    vis+=pl*.25*(cn+2.*h0*sin(n)-cos(2.*h0-n)+cn+2.*h1*sin(n)-cos(2.*h1-n)); }
  vis=clamp(vis*.5,0.,1.); gl_FragColor=vec4(mix(vis,1.,smoothstep(80.,140.,z)),z,0.,1.); }`;
const AOBLUR = 'uniform sampler2D t; uniform vec2 uS,uTx; void main(){ vec2 u=vUv*uS; float z=texture2D(t,u).g,a=0.,w=0.; for(int y=-2;y<2;y++)for(int x=-2;x<2;x++){ vec2 s=textureLod(t,clamp(u+(vec2(x,y)+.5)*uTx,uTx*.5,uS-uTx*.5),0.).rg; float k=exp(-abs(s.g-z)/(z*.03+.02)); a+=s.r*k; w+=k; } gl_FragColor=vec4(w>.01?a/w:1.,z,0.,1.); }';
const MBLUR = 'uniform sampler2D t; uniform mat4 uCur,uPrev; uniform float uK;\n' + DEPTH + `void main(){ vec2 u=vUv*uS; vec3 P=VP(u); vec3 c=texture2D(t,u).rgb; float m=smoothstep(2.4,4.,-P.z); if(m>0.){ vec4 q=uPrev*(uCur*vec4(P,1.)); vec2 d=(vUv-(q.xy/q.w*.5+.5))*uK*m; float L=length(d); if(L>.02) d*=.02/L; if(L>.0006){ float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); vec3 s=c; float w=1.; for(int i=0;i<7;i++){ vec2 o=clamp(vUv+d*((float(i)+j)/7.-.5),.001,.999)*uS; float k=step(2.4,Z(o)); s+=texture2D(t,o).rgb*k; w+=k; } c=s/w; } } gl_FragColor=vec4(c,1.); }`;
const FINAL = `uniform sampler2D t,tB,tA; uniform vec2 uS,uTx,uSB,uSA,uTB; uniform float uExp,uBloom,uAO,uSharp,uT,uNightG,uLdr;
#include <tonemapping_pars_fragment>
void main(){ vec2 u=clamp(vUv*uS,uTx*.5,uS-uTx*.5); vec3 c=texture2D(t,u).rgb;
  if(uSharp>0.){ vec3 a=texture2D(t,u+vec2(uTx.x,0.)).rgb,b=texture2D(t,u-vec2(uTx.x,0.)).rgb,d=texture2D(t,u+vec2(0.,uTx.y)).rgb,e=texture2D(t,u-vec2(0.,uTx.y)).rgb; vec3 mn=min(c,min(min(a,b),min(d,e))),mx=max(c,max(max(a,b),max(d,e))); c=clamp(c+(c*4.-a-b-d-e)*uSharp,mn,mx); }
  c=max(c,0.)*uExp;
  if(uAO>0.){ float ao=texture2D(tA,vUv*uSA).r; c*=mix(1.,mix(ao*ao*.35+ao*.65,1.,smoothstep(.9,2.5,luminance(c))),uAO); }
  c+=texture2D(tB,clamp(vUv*uSB,uTB*.5,uSB-uTB*.5)).rgb*uBloom;
  vec2 q=vUv-.5; c*=1.-dot(q,q)*.38;
  c=AgXToneMapping(c); // punchy look: contrast + saturation in display-linear space
  c=max(c,0.); float l=luminance(c); c=max(mix(vec3(l),c,1.36-.10*uNightG),0.); c=pow(c,vec3(1.24-.11*uNightG))*(1.17-.07*uNightG);
  c=sRGBTransferOETF(vec4(clamp(c,0.,1.),1.)).rgb; c+=(fract(52.9829189*fract(dot(gl_FragCoord.xy+uT,vec2(.06711056,.00583715))))-.5)/255.; gl_FragColor=vec4(c,uLdr>0.?luminance(c):1.); }`;
const FXAA = `uniform sampler2D t; uniform vec2 uTx; void main(){ vec2 u=vUv; vec3 m=texture2D(t,u).rgb; vec3 L=vec3(.299,.587,.114);
  float a=dot(texture2D(t,u+uTx*vec2(-1,-1)).rgb,L),b=dot(texture2D(t,u+uTx*vec2(1,-1)).rgb,L),c=dot(texture2D(t,u+uTx*vec2(-1,1)).rgb,L),d=dot(texture2D(t,u+uTx).rgb,L),e=dot(m,L);
  float mn=min(e,min(min(a,b),min(c,d))),mx=max(e,max(max(a,b),max(c,d))); if(mx-mn<max(.03,mx*.1)){ gl_FragColor=vec4(m,1.); return; }
  vec2 g=vec2(-((a+b)-(c+d)),(a+c)-(b+d)); float k=1./(min(abs(g.x),abs(g.y))+max((a+b+c+d)*.03125,.0078)); g=clamp(g*k,-8.,8.)*uTx;
  vec3 A=.5*(texture2D(t,u+g*(-1./6.)).rgb+texture2D(t,u+g*(1./6.)).rgb),B=A*.5+.25*(texture2D(t,u-g*.5).rgb+texture2D(t,u+g*.5).rgb); float lb=dot(B,L); gl_FragColor=vec4(lb<mn||lb>mx?A:B,1.); }`;

const HF = { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false };
const _size = new THREE.Vector2();

export class Pipeline {
  constructor(ctx) {
    this.ctx = ctx; const R = this.R = ctx.renderer; installGlobalPatch();
    R.toneMapping = THREE.NoToneMapping; R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap; R.info.autoReset = false; R.outputColorSpace = THREE.SRGBColorSpace;
    this.reflection = new PlanarReflection(ctx); this.fsq = new FullScreenQuad(); this.mirrors = new Map(); this.frame = 0; this.dyn = 1; this.dynamic = true; this.targetMs = 1000 / 60;
    this.stats = { fps: 60, ms: 16.7, gpu: 0, calls: 0, tris: 0, res: '', scale: 1 }; this._acc = 0; this._slow = 0; this._fast = 0; this._q = []; this._ext = R.getContext().getExtension('EXT_disjoint_timer_query_webgl2');
    const S = () => ({ t: v(null), uS: v(new THREE.Vector2(1, 1)), uTx: v(new THREE.Vector2()) }), D = () => ({ tD: v(null), uP: v(new THREE.Vector4()) });
    const add = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true };
    this.m = { d0: mat(DOWN0, { ...S(), uExp: v(1) }), d: mat(DOWN, S()), u: mat(UP, { ...S(), uK: v(1) }, add), ao: mat(GTAO, { ...S(), ...D(), uProj: v(1) }), ab: mat(AOBLUR, S()), mb: mat(MBLUR, { ...S(), ...D(), uCur: v(new THREE.Matrix4()), uPrev: v(new THREE.Matrix4()), uK: v(.45) }),
      f: mat(FINAL, { ...S(), tB: v(null), tA: v(null), uSB: v(new THREE.Vector2()), uSA: v(new THREE.Vector2()), uTB: v(new THREE.Vector2()), uExp: v(1), uBloom: v(.1), uAO: v(0), uSharp: v(0), uT: v(0), uNightG: v(0), uLdr: v(0), toneMappingExposure: v(1) }), fx: mat(FXAA, { t: v(null), uTx: v(new THREE.Vector2()) }) };
    this.setQuality(ctx.settings?.get('quality') || 'high');
    ctx.settings?.onChange('quality', q => this.setQuality(q));
  }
  setQuality(name) {
    const q = QUALITY[name] || QUALITY.high; this.quality = name; this.q = q; this.dyn = 1; this.R.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, q.maxPR));
    this.reflection.configure(q); this._alloc = ''; this._envQ = this._matQ = null; this.resize();
  }
  resize(w, h) {
    const R = this.R; if (w && h) R.setSize(w, h, false); else { const c = R.domElement, cw = c.clientWidth || c.width, ch = c.clientHeight || c.height; if (cw && ch) R.setSize(cw, ch, false); }
    R.getDrawingBufferSize(_size); const W = Math.max(2, Math.round(_size.x * this.q.scale)), H = Math.max(2, Math.round(_size.y * this.q.scale)), key = W + 'x' + H + this.quality; if (key === this._alloc) return; this._alloc = key; this._free();
    const q = this.q, dt = q.ao || q.mb ? new THREE.DepthTexture(W, H, THREE.UnsignedIntType) : null; this.W = W; this.H = H;
    this.rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: q.msaa, depthTexture: dt, generateMipmaps: false }); this.rt.texture.name = 'scene';
    if (q.ao) { const o = { ...HF, format: THREE.RGFormat }; this.aoA = new THREE.WebGLRenderTarget(W >> 1, H >> 1, o); this.aoB = new THREE.WebGLRenderTarget(W >> 1, H >> 1, o); }
    if (q.mb) this.mbRT = new THREE.WebGLRenderTarget(W, H, HF);
    this.bl = []; for (let i = 0, x = W >> 1, y = H >> 1; i < q.bloom && Math.min(x, y) > 4; i++, x >>= 1, y >>= 1) this.bl.push(new THREE.WebGLRenderTarget(x, y, HF));
    if (q.fxaa) this.ldr = new THREE.WebGLRenderTarget(_size.x, _size.y, { depthBuffer: false });
    this.reflection.resize(W, H);
  }
  _free() { for (const k of ['rt', 'aoA', 'aoB', 'mbRT', 'ldr']) { this[k]?.depthTexture?.dispose(); this[k]?.dispose(); this[k] = null; } this.bl?.forEach(b => b.dispose()); this.bl = []; }
  // ── mirrors: call every frame per mirror; at most ONE is rendered per frame, the most overdue first
  createMirrorTarget(w = 384, h = 192) { return new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.q.msaa ? 2 : 0, generateMipmaps: false }); }
  renderMirror(camera, target, everyN = 2) { let m = this.mirrors.get(target); if (!m) { m = { camera, last: -1e6, seen: 0, n: everyN }; this.mirrors.set(target, m); } m.camera = camera; m.n = everyN; m.seen = this.frame; }
  _mirror(scene) {
    for (const [t, m] of this.mirrors) if (m.last < 0 && this.frame - m.seen < 3) this._drawMirror(scene, m, t); // a mirror that was never drawn is black: fill it at once
    if (this.frame % this.q.mirrorEvery) return; let best = null, bt = null, o = 0; for (const [t, m] of this.mirrors) { if (this.frame - m.seen > 2) continue; const due = (this.frame - m.last) / m.n; if (due >= 1 && due > o) { o = due; best = m; bt = t; } }
    if (best) this._drawMirror(scene, best, bt);
  }
  _drawMirror(scene, best, bt) {
    best.last = this.frame; const R = this.R, c = best.camera; if (c.layers.mask === 1) c.layers.mask = (1 << LAYERS.WORLD) | (1 << LAYERS.EXTERIOR); if (!c.parent) c.updateMatrixWorld();
    const on = U.uReflOn.value; U.uReflOn.value = 0; R.shadowMap.autoUpdate = false; R.setRenderTarget(bt); R.render(scene, c); R.shadowMap.autoUpdate = true; U.uReflOn.value = on;
  }
  _pass(m, rt, s = 1) { const R = this.R; if (rt) { const w = Math.max(1, Math.round(rt.width * s)), h = Math.max(1, Math.round(rt.height * s)); rt.viewport.set(0, 0, w, h); } this.fsq.material = m; R.autoClear = false; R.setRenderTarget(rt); this.fsq.render(R); R.autoClear = true; }
  _src(u, rt, s, tex = rt.texture) { u.t.value = tex; u.uTx.value.set(1 / rt.width, 1 / rt.height); u.uS.value.set(Math.round(rt.width * s) / rt.width, Math.round(rt.height * s) / rt.height); }
  // compile everything before the first drive so nothing hitches later
  async warmup() { const { scene, camera } = this.ctx, R = this.R; this._sync(); R.setRenderTarget(this.rt); try { await R.compileAsync(scene, camera); } catch (e) { console.warn('warmup', e); } R.setRenderTarget(null); }
  _sync() { const x = this.ctx; if (x.env?.setQuality && this._envQ !== this.q) { this._envQ = this.q; x.env.setQuality(this.q); } if (x.materials?.setQuality && this._matQ !== this.q) { this._matQ = this.q; x.materials.setQuality(this.q); } if (!this._lay) { this._lay = true; x.camera.layers.enable(LAYERS.DETAIL); if (!x.player?.cameras) { x.camera.layers.enable(LAYERS.COCKPIT); x.camera.layers.enable(LAYERS.REAR); } } } // player/cameras.js switches layers per view
  render(dt = 1 / 60) {
    const { ctx, R, m, q } = this, { scene, camera } = ctx; if (!scene || !camera) return; const set = ctx.settings, env = ctx.env, t0 = performance.now(); this._sync(); this.frame++; this._timer(true); R.info.reset();
    if (!camera.parent) camera.updateMatrixWorld(); scene.updateMatrixWorld(); const auto = scene.matrixWorldAutoUpdate; scene.matrixWorldAutoUpdate = false;
    env?.renderField?.();
    const wet = U.uWet.value, refl = set?.get('reflections') === false ? 0 : wet > .05 ? 1 : U.uNight.value > .5 ? .7 : 0; this.reflection.render(R, scene, camera, refl);
    this._mirror(scene);
    const s = this.dyn, rt = this.rt; rt.viewport.set(0, 0, Math.round(rt.width * s), Math.round(rt.height * s)); R.setRenderTarget(rt); R.render(scene, camera); scene.matrixWorldAutoUpdate = auto;
    const exp = env?.exposure ?? 1, pe = camera.projectionMatrix.elements; let src = rt;
    if (q.ao || q.mb) { for (const k of ['ao', 'mb']) { const u = m[k].uniforms; u.tD.value = rt.depthTexture; u.uP.value.set(1 / pe[0], 1 / pe[5], camera.near, camera.far); this._src(u, rt, s); } }
    if (q.ao) { m.ao.uniforms.t.value = null; m.ao.uniforms.uProj.value = pe[5] * .5; this._pass(m.ao, this.aoA, s); this._src(m.ab.uniforms, this.aoA, s); this._pass(m.ab, this.aoB, s); }
    if (q.mb && dt > 0) { const u = m.mb.uniforms; u.uCur.value.copy(camera.matrixWorld); if (this._pv) { u.uPrev.value.copy(this._pv); u.uK.value = Math.min(1, .45 * (1 / 60) / dt); this._pass(m.mb, this.mbRT, s); src = this.mbRT; } (this._pv ||= new THREE.Matrix4()).multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); }
    const b = this.bl, bk = set?.get('bloom') ?? .6; if (bk > 0 && b.length) {
      this._src(m.d0.uniforms, src, s); m.d0.uniforms.uExp.value = exp; this._pass(m.d0, b[0], s);
      for (let i = 1; i < b.length; i++) { this._src(m.d.uniforms, b[i - 1], s); this._pass(m.d, b[i], s); }
      for (let i = b.length - 1; i > 0; i--) { this._src(m.u.uniforms, b[i], s); m.u.uniforms.uK.value = i > 3 ? .75 : .9; this._pass(m.u, b[i - 1], s); }
    }
    const u = m.f.uniforms; this._src(u, src, s); u.uExp.value = exp; u.uBloom.value = b.length ? bk * .16 : 0; if (b.length) { u.tB.value = b[0].texture; u.uSB.value.set(Math.round(b[0].width * s) / b[0].width, Math.round(b[0].height * s) / b[0].height); u.uTB.value.set(1 / b[0].width, 1 / b[0].height); }
    u.uAO.value = q.ao ? 1 : 0; if (q.ao) { u.tA.value = this.aoB.texture; u.uSA.value.set(Math.round(this.aoB.width * s) / this.aoB.width, Math.round(this.aoB.height * s) / this.aoB.height); }
    u.uSharp.value = s * q.scale < .97 ? .12 : 0; u.uT.value = this.frame % 64; u.uNightG.value = U.uNight.value; u.uLdr.value = q.fxaa;
    if (q.fxaa) { this._pass(m.f, this.ldr); m.fx.uniforms.t.value = this.ldr.texture; m.fx.uniforms.uTx.value.set(1 / this.ldr.width, 1 / this.ldr.height); this._pass(m.fx, null); } else this._pass(m.f, null);
    this._timer(false); const st = this.stats, i = R.info.render; st.calls = i.calls; st.tris = i.triangles; st.cpu = performance.now() - t0; this._govern(dt, st);
  }
  // GPU timer when the browser exposes it, otherwise frame time
  _timer(begin) { const e = this._ext; if (!e) return; const gl = this.R.getContext(); if (begin) { if (!this._tq && this._q.length < 4) { this._tq = gl.createQuery(); gl.beginQuery(e.TIME_ELAPSED_EXT, this._tq); } return; }
    if (this._tq) { gl.endQuery(e.TIME_ELAPSED_EXT); this._q.push(this._tq); this._tq = null; } const f = this._q[0]; if (f && gl.getQueryParameter(f, gl.QUERY_RESULT_AVAILABLE)) { if (!gl.getParameter(e.GPU_DISJOINT_EXT)) { const ms = gl.getQueryParameter(f, gl.QUERY_RESULT) / 1e6; this.stats.gpu += (ms - this.stats.gpu) * .1; } gl.deleteQuery(f); this._q.shift(); } }
  _govern(dt, st) {
    if (dt <= 0 || dt > .25) return; const ms = dt * 1000; st.ms += (ms - st.ms) * .06; st.fps = 1000 / st.ms; st.scale = this.dyn * this.q.scale; if (this.frame % 30 === 0) st.res = Math.round(this.W * this.dyn) + 'x' + Math.round(this.H * this.dyn);
    if (!this.dynamic || this.frame < 120 || this.frame % 20) return; const T = this.targetMs, min = this.q.minScale / this.q.scale;
    // only shrink when the GPU is the bottleneck; resolution cannot fix a CPU-bound frame
    const load = st.gpu > .1 ? st.gpu / T : (st.cpu > T * .8 ? 0 : st.ms / T * .92);
    if (load > .98) { this._fast = 0; if (++this._slow >= 2) { this.dyn = Math.max(min, this.dyn - .05); this._slow = 0; } } else if (load < .78 || (st.gpu < .1 && st.ms < T * 1.03)) { this._slow = 0; if (++this._fast >= 6 && this.dyn < 1) { this.dyn = Math.min(1, this.dyn + .05); this._fast = 0; } } else this._slow = this._fast = 0;
  }
  dispose() { this._free(); this.reflection.dispose(); for (const k in this.m) this.m[k].dispose(); }
}

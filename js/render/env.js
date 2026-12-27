// env.js — sky/IBL, sun with cascaded shadows, haze, street-light field, player headlights, rain.
import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { U, LAYERS, CascadedSun, initShared, installGlobalPatch } from './shared.js';
import { LightField } from './lightfield.js';
const C = (r, g, b) => new THREE.Color(r, g, b);
//  sky: hdri key | 'proc'. L: mean sky radiance after normalisation. sun: intensity. fog: exp2 density.
const P = {
  day: { clear: { sky: 'day', L: .95, sat: .62, tint: C(1.02, 1, .97), sun: 4.8, sunC: C(1, .93, .82), minEl: 1.05, fog: .0011, exp: .78, wet: 0, night: 0 },
    overcast: { sky: 'overcast', L: 1.05, tint: C(1, 1, 1.02), sun: .7, sunC: C(1, .98, .95), minEl: .9, fog: .0019, exp: .82, wet: 0, night: 0 },
    rain: { sky: 'overcast', L: .62, tint: C(.90, .97, 1.05), sun: .22, sunC: C(.9, .95, 1), minEl: 1, fog: .0040, exp: 1.05, wet: 1, night: .22 } },
  dusk: { clear: { sky: 'dusk', L: .34, tint: C(1, .95, .95), sun: 1.5, sunC: C(1, .48, .20), minEl: .16, fog: .0016, exp: 1.35, wet: 0, night: .7 },
    overcast: { sky: 'overcast', L: .20, tint: C(.80, .86, 1.12), sun: .15, sunC: C(.8, .8, 1), minEl: .8, fog: .0022, exp: 1.7, wet: 0, night: .8 },
    rain: { sky: 'overcast', L: .14, tint: C(.70, .84, 1.18), sun: .08, sunC: C(.7, .8, 1), minEl: .8, fog: .0042, exp: 1.9, wet: 1, night: .85 } },
  night: { clear: { sky: 'proc', L: .020, tint: C(1, 1, 1), sun: .05, sunC: C(.55, .68, 1), minEl: .8, fog: .0018, exp: 1.9, wet: 0, night: 1 },
    overcast: { sky: 'proc', L: .024, tint: C(1.1, .95, .85), sun: .02, sunC: C(.6, .7, 1), minEl: .9, fog: .0026, exp: 1.9, wet: 0, night: 1 },
    rain: { sky: 'proc', L: .024, tint: C(1.05, .95, .9), sun: .015, sunC: C(.6, .7, 1), minEl: .9, fog: .0045, exp: 1.9, wet: 1, night: 1 } },
};
function procSky(kind) { // equirect float RGBA, row 0 = top. Night city glow, or a plain tropical day when no HDRI is available
  const w = 512, h = 256, d = new Float32Array(w * h * 4), night = kind === 'night', n = U.uNoise.value?.image.data, N = 256;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const el = (.5 - (y + .5) / h) * Math.PI, u = x / w, s = Math.max(0, Math.sin(el)), hz = Math.exp(-s * 4.5), i = (y * w + x) * 4;
    // cloud layer on a plane; wraps because it is addressed by direction
    const a = (u - .5) * 2 * Math.PI, k = 1 / (s + .18), cx = Math.cos(a) * Math.cos(el) * k * 34 + 512, cy = Math.sin(a) * Math.cos(el) * k * 34 + 512; let cl = 0;
    if (n) { const X = Math.floor(cx), Y = Math.floor(cy), fx = cx - X, fy = cy - Y, g = (p, q) => n[((q & 255) * N + (p & 255)) * 4]; cl = ((g(X, Y) * (1 - fx) + g(X + 1, Y) * fx) * (1 - fy) + (g(X, Y + 1) * (1 - fx) + g(X + 1, Y + 1) * fx) * fy) / 255; cl = Math.max(0, cl - .42) * 2.2 * Math.min(1, s * 6); }
    const c = night ? [.10 + hz * 1.5 + cl * .75, .14 + hz * .95 + cl * .52, .30 + hz * .62 + cl * .42] : [.18 + hz * .72 + cl * .7, .38 + hz * .5 + cl * .6, .85 + hz * .1 + cl * .2];
    if (night) c[0] += .9 * hz * hz * Math.max(0, Math.cos(a - 1)), c[1] += .5 * hz * hz * Math.max(0, Math.cos(a - 1));
    d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 1;
  }
  return { data: d, width: w, height: h };
}
// normalise brightness, clamp the sun disc, replace the lower hemisphere, find sun + horizon colour
function processSky(img, pr) {
  const { width: w, height: h } = img, src = img.data, half = src instanceof Uint16Array, dec = THREE.DataUtils.fromHalfFloat, n = w * h, f = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) f[i * 3 + k] = half ? dec(src[i * 4 + k]) : src[i * 4 + k];
  let sum = 0, W = 0, mx = 0, mi = 0; const lum = i => f[i * 3] * .2126 + f[i * 3 + 1] * .7152 + f[i * 3 + 2] * .0722;
  for (let y = 0; y < h / 2; y++) { const el = (.5 - (y + .5) / h) * Math.PI, wt = Math.cos(el) * Math.sin(el); for (let x = 0; x < w; x++) { const l = lum(y * w + x); if (l > mx) { mx = l; mi = y * w + x; } sum += Math.min(l, 50) * wt; W += wt; } }
  const mean = sum / W, k = pr.L / Math.max(mean, 1e-6), cap = pr.L * 14, sat = pr.sat ?? 1, t = pr.tint, hz = [0, 0, 0]; let hc = 0;
  const ya = Math.floor(h * (.5 - 9 / 180)), yb = Math.floor(h * (.5 - 1.5 / 180)); for (let y = ya; y < yb; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 3, l = Math.min(1, cap / Math.max(lum(y * w + x) * k, 1e-6)); hz[0] += f[i] * l; hz[1] += f[i + 1] * l; hz[2] += f[i + 2] * l; hc++; }
  const fog = new THREE.Color(hz[0] / hc * k * t.r, hz[1] / hc * k * t.g, hz[2] / hc * k * t.b);
  const out = new Uint16Array(n * 4), enc = THREE.DataUtils.toHalfFloat, one = enc(1);
  for (let y = 0; y < h; y++) { const el = (.5 - (y + .5) / h) * 180, g = Math.min(1, Math.max(0, (1 - el) / 4)); for (let x = 0; x < w; x++) { const i = y * w + x, s = k * Math.min(1, cap / Math.max(lum(i) * k, 1e-6)), m = lum(i) * (1 - sat), a = (f[i * 3] * sat + m) * s * t.r, b = (f[i * 3 + 1] * sat + m) * s * t.g, c = (f[i * 3 + 2] * sat + m) * s * t.b, gd = el < -4 ? .42 : 1 - .58 * Math.min(1, Math.max(0, -el / 4));
    out[i * 4] = enc(a * (1 - g) + fog.r * gd * g); out[i * 4 + 1] = enc(b * (1 - g) + fog.g * gd * g); out[i * 4 + 2] = enc(c * (1 - g) + fog.b * gd * g); out[i * 4 + 3] = one; } }
  const tex = new THREE.DataTexture(out, w, h, THREE.RGBAFormat, THREE.HalfFloatType); tex.mapping = THREE.EquirectangularReflectionMapping; tex.colorSpace = THREE.LinearSRGBColorSpace; tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.flipY = true; tex.wrapS = THREE.RepeatWrapping; tex.needsUpdate = true;
  const sy = Math.floor(mi / w), a = ((mi % w + .5) / w - .5) * 2 * Math.PI, e = (.5 - (sy + .5) / h) * Math.PI;
  return { tex, fog, az: a, el: e };
}
function beam(high) { // headlight cookie. tan-space ±0.78; right-hand traffic: cut-off kicks up on the right
  const N = 256, d = new Uint16Array(N * N * 4), enc = THREE.DataUtils.toHalfFloat, ss = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = ((i + .5) / N - .5) * 1.56, y = ((j + .5) / N - .5) * 1.56; let v;
    if (high) v = Math.exp(-(x * x / .030 + y * y / .012)) + .12 * Math.exp(-(x * x / .16 + y * y / .03));
    else { const c = -.014 + (x > 0 ? Math.min(x * .26, .035) : 0), q = c - y; v = ss(-.004, .014, q) * (.42 * Math.exp(-(x * x) / .10) * Math.exp(-q * q / .0035) + .50 * Math.exp(-(x * x) / .28) * Math.exp(-q / .085) + .05 * Math.exp(-(x * x) / .35) * Math.exp(-q / .4)); }
    const e = ss(.76, .45, Math.hypot(x, y)) * ss(-.42, -.06, y) * v, o = (j * N + i) * 4; d[o] = enc(e); d[o + 1] = enc(e * .97); d[o + 2] = enc(e * .90); d[o + 3] = enc(1);
  }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
const RAIN_VS = /* glsl */`
attribute vec3 aP; uniform vec3 uCam, uVel, uCamVel; uniform float uTime, uRain, uMinR; uniform vec4 uHead; uniform sampler2D uField; uniform vec4 uFieldXf; varying float vA; varying vec2 vQ; varying vec3 vL;
const vec3 B=vec3(26.,16.,26.);
void main(){ float s=fract(aP.x*91.7+aP.z*13.1); vec3 v=uVel*(.8+.4*s); vec3 p=mod(aP*B+v*uTime-uCam,B)-B*.5+uCam; vec3 rv=v-uCamVel; float len=.012+.016*s; vec3 ax=rv*len; float al=length(ax); if(al>.9) ax*=.9/al;
  vec3 toC=uCam-p; float d=length(toC); vec3 side=normalize(cross(ax,toC))*(.0022+.0011*d*.45); vec3 w=p+ax*(position.y-.5)+side*position.x; vQ=vec2(position.x,position.y);
  vL=vec3(0.); vec2 q=(p.xz-uFieldXf.xy)*uFieldXf.z; if(uFieldXf.w>0.&&abs(q.x)<.5&&abs(q.y)<.5) vL=texture2D(uField,q+.5).rgb*uFieldXf.w*.42;
  float hd=max(0.,dot(normalize(p-uCam+vec3(0.,.4,0.)),vec3(uHead.x,0.,uHead.y))); vL+=vec3(1.,.96,.88)*uHead.z*pow(hd,14.)*1.3/(1.+d*d*.02);
  vA=smoothstep(uMinR,uMinR+.8,length(p.xz-uCam.xz))*smoothstep(13.,8.,d)*step(aP.y,2.)*step(s,.2+uRain*.8); if(p.y<0.) vA=0.;
  gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`;
const RAIN_FS = /* glsl */`uniform vec3 uAmb; varying float vA; varying vec2 vQ; varying vec3 vL; void main(){ float a=vA*(1.-vQ.x*vQ.x)*smoothstep(0.,.25,vQ.y)*smoothstep(1.,.6,vQ.y); if(a<.004) discard; gl_FragColor=vec4((uAmb*1.8+vL)*a*.46,a*.24); }`;
const SPL_VS = /* glsl */`
attribute vec3 aP; uniform vec3 uCam; uniform float uTime, uRain, uMinR; uniform sampler2D uField; uniform vec4 uFieldXf; varying vec2 vQ; varying float vT; varying vec3 vL;
float h(float n){ return fract(sin(n)*43758.5453); }
void main(){ float t=uTime*3.2+aP.y*17., c=floor(t); vT=fract(t); vec2 r=vec2(h(c*1.7+aP.x*311.),h(c*2.3+aP.z*517.))*44.; vec2 p=mod(r-uCam.xz,44.)-22.+uCam.xz; float d=distance(p,uCam.xz);
  float s=(.02+.05*aP.y)*(.4+vT)*step(uMinR,d)*step(aP.x,uRain); vec3 R=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]); vQ=position.xy; vec3 w=vec3(p.x,.015,p.y)+R*position.x*s+vec3(0.,(position.y)*s*1.1,0.);
  vL=vec3(0.); vec2 q=(p-uFieldXf.xy)*uFieldXf.z; if(uFieldXf.w>0.) vL=texture2D(uField,q+.5).rgb*uFieldXf.w*.5; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`;
const SPL_FS = /* glsl */`uniform vec3 uAmb; varying vec2 vQ; varying float vT; varying vec3 vL; void main(){ float r=length(vec2(vQ.x,vQ.y*1.2)); float a=smoothstep(.22,.0,abs(r-.62))*step(.0,vQ.y)*(1.-vT)*(1.-vT); if(a<.01) discard; gl_FragColor=vec4((uAmb*1.1+vL)*a*.7,a*.25); }`;

const _v = new THREE.Vector3(), _w = new THREE.Vector3();
export class Env {
  constructor(ctx) {
    this.ctx = ctx; ctx.env ??= this; initShared(); installGlobalPatch(); this.time = ctx.settings?.get('time') ?? 'day'; this.weather = ctx.settings?.get('weather') ?? 'clear';
    this.sun = new CascadedSun(0xffffff, 3); this.sun.shadow.bias = -.0006; this.sun.shadow.normalBias = 1.4; this.sun.shadow.radius = 1.6;
    this.group = new THREE.Group(); this.group.name = 'env'; this.group.add(this.sun); this.wetness = 0; this.isNight = false; this.exposure = 1; this.skies = new Map(); this.raw = new Map(); this.preset = P.day.clear;
    this.shadowEvery = 1; this._n = 0; this.field = null; this.fieldRes = 1024; this._cv = new THREE.Vector3(); this._lp = new THREE.Vector3(1e9, 0, 0); this._lampSrc = null;
    this.headlights = []; for (const hi of [false, true]) { const s = new THREE.SpotLight(0xfff2e0, 0, hi ? 160 : 90, .66, .15, 1.6); s.shadow.camera.near = .4; s.shadow.camera.layers.mask = (1 << LAYERS.WORLD) | (1 << LAYERS.DETAIL); s.shadow.bias = -.002; s.shadow.normalBias = .02; s.shadow.autoUpdate = false; s.shadow.radius = 2; this.headlights.push(s); this.group.add(s, s.target); }
    this.uRain = { uCam: { value: new THREE.Vector3() }, uCamVel: { value: new THREE.Vector3() }, uVel: { value: new THREE.Vector3(-1.2, -9.5, .6) }, uAmb: { value: new THREE.Color(.3, .32, .35) }, uMinR: { value: 0 }, uHead: { value: new THREE.Vector4() }, uTime: U.uTime, uRain: U.uRain, uField: U.uField, uFieldXf: U.uFieldXf };
    // hook for the player's windscreen shader
    this.windshield = { uRain: U.uRain, uTime: U.uTime, uNight: U.uNight, uAmb: this.uRain.uAmb };
  }
  async init() {
    for (const [i, s] of this.headlights.entries()) s.map = beam(i === 1);
    this.field = new LightField(this.fieldRes); this._buildRain(5000);
    this.ctx.scene?.add(this.group); try { this.man = await this.ctx.assets.json('assets/hdri/manifest.json'); } catch { this.man = {}; console.warn('env: no HDRI manifest, procedural sky'); }
    const S = this.ctx.settings; S?.onChange('time', v => this.set({ time: v })); S?.onChange('weather', v => this.set({ weather: v }));
    await this.set({});
  }
  _buildRain(n) {
    const mk = (cnt, y0, vs, fs) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, y0, 0, 1, y0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const a = new Float32Array(cnt * 3); for (let i = 0; i < a.length; i++) a[i] = Math.random(); g.setAttribute('aP', new THREE.InstancedBufferAttribute(a, 3)); g.instanceCount = cnt;
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, uniforms: this.uRain, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor })); m.frustumCulled = false; m.renderOrder = 50; m.layers.set(LAYERS.DETAIL); m.visible = false; this.group.add(m); return m; };
    this.rain = mk(n, 0, RAIN_VS, RAIN_FS); this.splash = mk(Math.round(n / 4), -1, SPL_VS, SPL_FS);
  }
  setQuality(q) {
    this.shadowEvery = q.shadowEvery; const s = this.sun.shadow; if (s.mapSize.x !== q.shadow) { s.mapSize.set(q.shadow, q.shadow); }
    s.radii = q.radii; if (this.rain) { this.rain.geometry.instanceCount = Math.min(5000, q.rain); this.splash.geometry.instanceCount = Math.min(1250, q.rain >> 2); }
    if (q.field !== this.fieldRes) { this.fieldRes = q.field; if (this.field) { const l = this.field.lamps; this.field.dispose(); this.field = new LightField(q.field); this.field.setLamps(l); } }
    const h = this.headlights[0]; h.castShadow = !!q.headShadow; h.shadow.mapSize.set(1024, 1024);
  }
  setLamps(list) { this._lampSrc = list; this.field?.setLamps(list); }
  async set({ time = this.time, weather = this.weather } = {}) {
    this.time = time; this.weather = weather; const p = (P[time] || P.day)[weather] || P.day.clear, key = time + '/' + weather; this.preset = p; const token = this._tok = {};
    let s = this.skies.get(key);
    if (!s) {
      let img = null; const e = this.man?.[p.sky];
      if (e) { try { img = this.raw.get(p.sky) || (await new HDRLoader().loadAsync(this.ctx.assets.url('assets/hdri/' + e.file))).image; this.raw.set(p.sky, img); } catch (x) { console.warn('env: HDRI failed', p.sky, String(x)); } }
      s = processSky(img || procSky(time === 'night' ? 'night' : 'day'), p); if (!img && time !== 'night') { s.el = .9; s.az = .6; }
      this.skies.set(key, s);
    }
    if (this._tok !== token) return;
    const R = this.ctx.renderer, sc = this.ctx.scene; const pm = this.pmrem ??= new THREE.PMREMGenerator(R), old = this.envRT; this.envRT = pm.fromEquirectangular(s.tex);
    sc.environment = this.envRT.texture; sc.environmentIntensity = 1; sc.background = s.tex; sc.backgroundIntensity = 1; old?.dispose();
    if (!sc.fog?.isFogExp2) sc.fog = new THREE.FogExp2(0, .001); sc.fog.color.copy(s.fog); sc.fog.density = p.fog;
    const el = Math.max(s.el, p.minEl), az = time === 'night' ? 2.2 : s.az; this.sun.position.set(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)); this.sun.color.copy(p.sunC); this.sun.intensity = p.sun;
    this.isNight = time === 'night'; this.wetness = p.wet; this.exposure = p.exp; U.uNight.value = p.night; U.uWet.value = p.wet; U.uRain.value = weather === 'rain' ? 1 : 0;
    U.uFieldFar.value.setRGB(.42, .33, .22); this.uRain.uAmb.value.copy(s.fog).multiplyScalar(.9); if (this.rain) this.rain.visible = this.splash.visible = weather === 'rain';
    this._n = 0; this.ctx.materials?.refresh?.(); this.ctx.bus?.emit('env:change', { time, weather, isNight: this.isNight, wetness: this.wetness });
  }
  update(dt) {
    const x = this.ctx, cam = x.camera; if (!cam) return; U.uTime.value = (U.uTime.value + dt) % 3600; cam.getWorldPosition(_v);
    if (this._lp.x < 1e8 && dt > 0) { _w.copy(_v).sub(this._lp).divideScalar(dt); if (_w.lengthSq() > 3600) _w.set(0, 0, 0); this._cv.lerp(_w, Math.min(1, dt * 8)); } this._lp.copy(_v);
    // sun shadows: nearly invisible at night, so render them once per env change
    const every = this.preset.sun < .1 ? 1e9 : this.shadowEvery; this.sun.shadow.autoUpdate = false; if (this._n++ % every === 0) this.sun.shadow.needsUpdate = true;
    const lamps = x.world?.lamps; if (lamps && lamps !== this._lampSrc) this.setLamps(lamps);
    const st = x.player?.state, lo = st && (st.lowBeam || st.highBeam) ? 1 : 0, hi = st?.highBeam ? 1 : 0, dim = .25 + .75 * U.uNight.value;
    for (let i = 0; i < 2; i++) { const s = this.headlights[i], on = i ? hi : lo; s.intensity = on * dim * (i ? 1300 : 1400); if (st) { const fx = -Math.sin(st.yaw), fz = -Math.cos(st.yaw), l = (st.hl || 2.2) + .05, y = (st.y || 0) + .72; s.position.set(st.x + fx * l, y, st.z + fz * l); s.target.position.set(st.x + fx * (l + 20), y + Math.sin(st.pitch || 0) * 20, st.z + fz * (l + 20)); } if (s.castShadow) s.shadow.needsUpdate = on > 0 && this.preset.night > .3; }
    const r = this.uRain; r.uCam.value.copy(_v); r.uCamVel.value.copy(this._cv); r.uMinR.value = x.player && (x.player.cameras?.mode ?? 'cockpit') === 'cockpit' ? 2.3 : .3; if (st) r.uHead.value.set(-Math.sin(st.yaw), -Math.cos(st.yaw), lo * dim, 0); else r.uHead.value.z = 0;
  }
  // called by the pipeline once per frame, before any scene pass
  renderField() { const c = this.ctx.camera, n = U.uNight.value; if (!this.field || !c) return; c.getWorldPosition(_v); this.field.update(this.ctx.renderer, _v.x, _v.z, this.ctx.traffic?.agents, n > .3 ? n * 1.15 : 0, this.ctx.player?.state); }
  dispose() { this.ctx.scene?.remove(this.group); this.field?.dispose(); this.envRT?.dispose(); this.pmrem?.dispose(); for (const s of this.skies.values()) s.tex.dispose(); this.skies.clear(); }
}

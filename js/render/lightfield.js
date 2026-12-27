// lightfield.js — top-down additive irradiance map around the camera: every street lamp + traffic headlight as one instanced draw each.
// Sampled by all MeshStandardMaterials (see shared.js), so hundreds of lights cost one texture fetch per pixel.
import * as THREE from 'three';
import { U, LAYERS } from './shared.js';
const MAXL = 700, MAXV = 320, SIZE = 384;
const VS = /* glsl */`
attribute vec4 iA, iB; attribute vec3 iC; uniform vec4 uXf; varying vec2 vP; varying vec4 vB; varying vec3 vC;
void main(){ vB=iB; vC=iC; vec2 q=position.xy, w; // iA: x,z,dirx,dirz  iB: type,radius|length,height|halfwidth,intensity
  if(iB.x<.5){ vP=q*iB.y; w=iA.xy+vP; } else { vP=vec2(q.x*iB.z,(q.y*.5+.5)*iB.y); w=iA.xy+iA.zw*vP.y+vec2(-iA.w,iA.z)*vP.x; }
  gl_Position=vec4((w-uXf.xy)*uXf.z*2.,0.,1.); }`;
const FS = /* glsl */`
varying vec2 vP; varying vec4 vB; varying vec3 vC;
void main(){ float e;
  if(vB.x<.5){ float r2=dot(vP,vP), h=vB.z; e=pow(h*h/(h*h+r2),1.25)*smoothstep(1.,.6,sqrt(r2)/vB.y); }
  else { float d=vP.y, L=vB.y, wd=.55+d*.17; e=exp(-pow(vP.x/wd,2.))*smoothstep(-.2,5.,d)*pow(max(0.,1.-d/L),1.6); }
  gl_FragColor=vec4(vC*vB.w*e,1.); }`;
const mk = (n, usage) => {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  for (const [k, s] of [['iA', 4], ['iB', 4], ['iC', 3]]) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(n * s), s).setUsage(usage)); g.instanceCount = 0; return g;
};
const _c = new THREE.Color(), WARM = [1, .70, .38], LED = [.88, .95, 1];
export class LightField {
  constructor(res = 1024) {
    this.rt = new THREE.WebGLRenderTarget(res, res, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false });
    this.xf = new THREE.Vector4(0, 0, 1 / SIZE, 0); this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = false; this.cam = new THREE.Camera(); this.lamps = []; this.lx = 1e9; this.lz = 1e9;
    const m = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: { uXf: { value: this.xf } }, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide });
    this.gl = mk(MAXL, THREE.DynamicDrawUsage); this.gv = mk(MAXV, THREE.DynamicDrawUsage);
    for (const g of [this.gl, this.gv]) { const q = new THREE.Mesh(g, m); q.frustumCulled = false; this.scene.add(q); }
  }
  setLamps(l) { this.lamps = l || []; this.lx = 1e9; }                     // [{x,y,z,yaw}] or [[x,z,yaw]]
  _put(g, i, ax, az, dx, dz, type, a, b, I, c) { const A = g.attributes.iA.array, B = g.attributes.iB.array, C = g.attributes.iC.array, j = i * 4, k = i * 3; A[j] = ax; A[j + 1] = az; A[j + 2] = dx; A[j + 3] = dz; B[j] = type; B[j + 1] = a; B[j + 2] = b; B[j + 3] = I; C[k] = c[0]; C[k + 1] = c[1]; C[k + 2] = c[2]; }
  _flush(g, n) { g.instanceCount = n; for (const k of ['iA', 'iB', 'iC']) { const a = g.attributes[k]; a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; } }
  update(renderer, cx, cz, agents, strength, st) {
    if (strength <= 0) { U.uFieldXf.value.w = 0; return; }
    const tex = SIZE / this.rt.width; cx = Math.round(cx / tex) * tex; cz = Math.round(cz / tex) * tex; this.xf.x = cx; this.xf.y = cz;
    if (Math.abs(cx - this.lx) > 12 || Math.abs(cz - this.lz) > 12) {       // lamps are static: refill only after moving
      this.lx = cx; this.lz = cz; let n = 0; const R = SIZE / 2 + 34;
      for (const l of this.lamps) { const x = l.x ?? l[0], z = l.z ?? l[1]; if (n >= MAXL) break; if (Math.abs(x - cx) > R || Math.abs(z - cz) > R) continue;
        const blk = Math.sin(Math.floor(x / 260) * 12.9 + Math.floor(z / 260) * 78.2) * 43758.5; this._put(this.gl, n++, x, z, 0, 0, 0, 30, Math.max(5, (l.y ?? 8) * .95), 5.2, blk - Math.floor(blk) < .6 ? WARM : LED); }
      this._flush(this.gl, n);
    }
    let v = 0; if (st && (st.lowBeam || st.highBeam)) { const sx = -Math.sin(st.yaw), sz = -Math.cos(st.yaw), hl = st.hl || 2.2; this._put(this.gv, v++, st.x + sx * hl, st.z + sz * hl, sx, sz, 1, st.highBeam ? 75 : 42, st.highBeam ? 11 : 9, 2.6, LED); }
    if (agents) for (const a of agents) { if (v >= MAXV - 1) break; const k = a.kind; if (k === 'ped' || k === 'bicycle') continue; if (Math.abs(a.x - cx) > 190 || Math.abs(a.z - cz) > 190) continue;
      const sx = -Math.sin(a.yaw), sz = -Math.cos(a.yaw), hl = a.hl || 2, moto = k === 'moto';
      this._put(this.gv, v++, a.x + sx * hl, a.z + sz * hl, sx, sz, 1, moto ? 15 : 24, moto ? 4 : 6, moto ? 1.1 : 1.7, moto ? WARM : LED);
      this._put(this.gv, v++, a.x - sx * hl, a.z - sz * hl, -sx, -sz, 1, 3.6, 2, .30, RED); }
    this._flush(this.gv, v);
    const rt = renderer.getRenderTarget(), ac = renderer.autoClear; renderer.getClearColor(_c); const al = renderer.getClearAlpha();
    renderer.setClearColor(0, 1); renderer.autoClear = true; renderer.setRenderTarget(this.rt); renderer.render(this.scene, this.cam); renderer.setRenderTarget(rt); renderer.setClearColor(_c, al); renderer.autoClear = ac;
    U.uField.value = this.rt.texture; U.uFieldXf.value.set(cx, cz, 1 / SIZE, strength);
  }
  dispose() { this.rt.dispose(); this.gl.dispose(); this.gv.dispose(); }
}
const RED = [1, .05, .03];

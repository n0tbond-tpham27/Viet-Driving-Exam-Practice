// shared.js — uniforms shared by every patched material, layer ids, global MeshStandardMaterial patch, 3-cascade sun light.
import * as THREE from 'three';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { SunLightShadow } from 'three/addons/lights/SunLightShadow.js';

// Object layers. Main camera sees 0,1,2,4 (cockpit view) or 0,1,3 (outside views). Reflections and mirrors see 0,3. Sun shadows see 0,1,3.
export const LAYERS = { WORLD: 0, DETAIL: 1, COCKPIT: 2, EXTERIOR: 3, REAR: 4 };
// DETAIL: small props skipped by mirrors/reflection · COCKPIT: interior, main camera only · REAR: rear cabin, also in the interior mirror · EXTERIOR: player's own body while in cockpit view

const black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); black.needsUpdate = true;
export const BLACK = black;

// ── tiling noise: R fbm(4 cells) G fbm(16 cells) B white-ish value noise A independent fbm(6 cells)
export function makeNoise(N = 256) {
  let s = 1337; const rnd = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const lattice = c => { const a = new Float32Array(c * c); for (let i = 0; i < a.length; i++) a[i] = rnd(); return a; };
  const out = new Uint8Array(N * N * 4);
  const fbm = (cells, oct, ch) => {
    const acc = new Float32Array(N * N); let amp = 1, tot = 0;
    for (let o = 0, c = cells; o < oct && c <= N; o++, c *= 2, amp *= .5) {
      const g = lattice(c); tot += amp;
      for (let y = 0; y < N; y++) {
        const fy = y * c / N, y0 = fy | 0, ty = fy - y0, sy = ty * ty * (3 - 2 * ty), y1 = (y0 + 1) % c;
        for (let x = 0; x < N; x++) {
          const fx = x * c / N, x0 = fx | 0, tx = fx - x0, sx = tx * tx * (3 - 2 * tx), x1 = (x0 + 1) % c;
          const a = g[y0 * c + x0], b = g[y0 * c + x1], d = g[y1 * c + x0], e = g[y1 * c + x1];
          acc[y * N + x] += amp * (a + (b - a) * sx + (d - a) * sy + (a - b - d + e) * sx * sy);
        }
      }
    }
    let lo = 1e9, hi = -1e9; for (const v of acc) { if (v < lo) lo = v; if (v > hi) hi = v; }
    for (let i = 0; i < acc.length; i++) out[i * 4 + ch] = 255 * (acc[i] - lo) / (hi - lo);
  };
  fbm(4, 5, 0); fbm(16, 4, 1); fbm(128, 2, 2); fbm(6, 5, 3);
  const t = new THREE.DataTexture(out, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

export const U = {
  uTime: { value: 0 }, uWet: { value: 0 }, uRain: { value: 0 }, uNight: { value: 0 }, uNoise: { value: null },
  uRefl: { value: black }, uReflMat: { value: new THREE.Matrix4() }, uReflOn: { value: 0 }, uReflLod: { value: 5 },
  uField: { value: black }, uFieldXf: { value: new THREE.Vector4(0, 0, 1 / 384, 0) } /* cx, cz, 1/size, strength */, uFieldFar: { value: new THREE.Color(0, 0, 0) },
};
export function initShared() { if (!U.uNoise.value) U.uNoise.value = makeNoise(); return U; }

// world-space helpers + top-down light field (street lamps, traffic headlights) for every MeshStandardMaterial
export const COMMON_GLSL = /* glsl */`
uniform sampler2D uField, uNoise; uniform vec4 uFieldXf; uniform vec3 uFieldFar; uniform float uNight, uTime, uWet, uRain;
vec3 lxWorldPos(vec3 vp){ return cameraPosition + (vec4(-vp,0.)*viewMatrix).xyz; }
vec3 lxWorldDir(vec3 d){ return (vec4(d,0.)*viewMatrix).xyz; }
vec3 lxField(vec3 wp, vec3 wn){
  if(uFieldXf.w<=0.) return vec3(0.);
  vec2 q=(wp.xz-uFieldXf.xy)*uFieldXf.z; float e=smoothstep(.5,.4,max(abs(q.x),abs(q.y)));
  // vertical faces sample a little in front of themselves so walls pick up the pool at their foot
  vec3 f=mix(uFieldFar, texture2D(uField, q+.5+wn.xz*uFieldXf.z*1.2).rgb, e);
  float h=mix(1.,.05,smoothstep(2.,11.,wp.y)), n=mix(.42,1.,clamp(wn.y,0.,1.))*mix(1.,.45,clamp(-wn.y,0.,1.));
  return f*h*n*uFieldXf.w;
}`;
const FIELD_APPLY = '#include <lights_fragment_maps>\n irradiance += lxField(lxWorldPos(vViewPosition), lxWorldDir(geometryNormal));\n';

export function patchField(shader) {
  if (!shader.fragmentShader.includes('#include <lights_fragment_maps>') || shader.fragmentShader.includes('lxField')) return;
  for (const k of ['uField', 'uFieldXf', 'uFieldFar', 'uNoise', 'uNight', 'uTime', 'uWet', 'uRain']) shader.uniforms[k] = U[k];
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\n' + COMMON_GLSL).replace('#include <lights_fragment_maps>', FIELD_APPLY);
}

let patched = false;
export function installGlobalPatch() {
  if (patched) return; patched = true;
  THREE.MeshStandardMaterial.prototype.onBeforeCompile = function lxStandard(shader) { patchField(shader); };
  // 3 cascades chosen by position inside the cascade (not view depth) → same shadows in main view, mirrors and reflection
  const C = THREE.ShaderChunk; let s = C.shadowmap_pars_fragment.replace('#define SUN_LIGHT_CASCADES 2', '#define SUN_LIGHT_CASCADES 3');
  const i = s.indexOf('vec4 shadowWorldPosition = vec4( vSunShadowWorldPosition.xyz'), end = s.indexOf('return shadow;', i);
  if (i < 0 || end < 0 || !s.includes('SUN_LIGHT_CASCADES 3')) { console.warn('render: SunLight shader chunk changed, cascades unavailable'); return; }
  s = s.slice(0, i) + `
    float acc = 0., rem = 1.; int o = shadowIndex * SUN_LIGHT_CASCADES;
    for ( int i = 0; i < SUN_LIGHT_CASCADES; i ++ ) {
      vec4 cd = sunShadowCascade[ o + i ];
      vec4 c = sunShadowMatrix[ o + i ] * vec4( vSunShadowWorldPosition.xyz + vSunShadowWorldNormal * sunLightShadow.shadowNormalBias * cd.x, 1. );
      vec2 l = abs( vec2( c.x * float( SUN_LIGHT_CASCADES ) - float( i ), c.y ) - .5 ) * 2.;
      float w = rem * ( 1. - smoothstep( .84, .96, max( l.x, l.y ) ) );
      if ( w > .001 ) { acc += w * getShadow( shadowMap, sunLightShadow.shadowMapSize, sunLightShadow.shadowIntensity, sunLightShadow.shadowBias * cd.y, sunLightShadow.shadowRadius * cd.z, c ); rem -= w; }
      if ( rem <= .001 ) break;
    }
    float shadow = acc + rem;
    ` + s.slice(end);
  C.shadowmap_pars_fragment = s;
  C.shadowmap_pars_vertex = C.shadowmap_pars_vertex.replace('SUN_LIGHT_CASCADES 2', 'SUN_LIGHT_CASCADES 3');
}

const _R = new THREE.Matrix4(), _Ri = new THREE.Matrix4(), _dir = new THREE.Vector3(), _c = new THREE.Vector3(), _o = new THREE.Vector3(), _up = new THREE.Vector3(), _f = new THREE.Vector3();
const N = 3;
class CascadeShadow extends SunLightShadow {
  constructor() {
    super(); this.radii = [14, 48, 170]; this._viewportCount = N; this._frameExtents.set(N, 1);
    while (this._cameras.length < N) { this._cameras.push(new THREE.OrthographicCamera()); this._matrices.push(new THREE.Matrix4()); this._frustums.push(new THREE.Frustum()); this._cascadeData.push(new THREE.Vector4()); }
    while (this._viewports.length < N) this._viewports.push(new THREE.Vector4());
    this.camera.layers.mask = (1 << LAYERS.WORLD) | (1 << LAYERS.DETAIL) | (1 << LAYERS.EXTERIOR);
  }
  updateMatrices(light, view) {
    if (!view) return;
    const inset = 4 / this.mapSize.x, res = this.mapSize.x * (1 - 2 * inset);
    _dir.setFromMatrixPosition(light.matrixWorld).normalize(); _up.set(0, 1, 0); if (Math.abs(_dir.y) > .99) _up.set(0, 0, 1);
    _R.lookAt(_dir, _o.set(0, 0, 0), _up); _Ri.copy(_R).transpose();       // light looks along -dir
    _f.set(0, 0, -1).transformDirection(view.matrixWorld); _f.y = 0; if (_f.lengthSq() > 1e-4) _f.normalize();
    for (let i = 0; i < N; i++) {
      const r = this.radii[i], cam = this._cameras[i], texel = 2 * r / res;
      this._viewports[i].set(i + inset, inset, 1 - 2 * inset, 1 - 2 * inset);
      _c.setFromMatrixPosition(view.matrixWorld).addScaledVector(_f, r * .72); _c.y = 0;
      _c.applyMatrix4(_Ri); _c.x = Math.round(_c.x / texel) * texel; _c.y = Math.round(_c.y / texel) * texel; _c.applyMatrix4(_R);
      const back = Math.max(120, r) + 60;                                   // high enough for tall casters
      cam.position.copy(_c).addScaledVector(_dir, back); cam.quaternion.setFromRotationMatrix(_R);
      cam.left = cam.bottom = -r; cam.right = cam.top = r; cam.near = 1; cam.far = back + r * 1.6 + 20;
      cam.coordinateSystem = this.camera.coordinateSystem; cam._reversedDepth = this.camera.reversedDepth;
      cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      this._cascadeData[i].set(texel, 100 / cam.far, this.radii[0] / r * .5 + .5, 0);   // normal-bias scale, depth-bias scale, filter scale
      this._updateMatrix(cam, this._matrices[i], this._frustums[i], this._viewports[i]);
    }
  }
}
// `position` is the direction TO the sun, like DirectionalLight with target at the origin.
export class CascadedSun extends SunLight {
  constructor(color, intensity) { super(color, intensity); this.shadow = new CascadeShadow(); this.castShadow = true; }
}

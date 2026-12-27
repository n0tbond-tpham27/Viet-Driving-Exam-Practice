// reflection.js — planar reflection of the y = 0 plane. Skips DETAIL and COCKPIT layers. Consumed by ground materials via U.uRefl / U.uReflMat.
import * as THREE from 'three';
import { U, BLACK, LAYERS } from './shared.js';
const BIAS = new THREE.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1);
const _p = new THREE.Vector3(), _t = new THREE.Vector3(), _q = new THREE.Vector4(), _cp = new THREE.Vector4(), _n = new THREE.Vector3(), _pl = new THREE.Plane(), _c = new THREE.Color();
export class PlanarReflection {
  constructor(ctx) { this.ctx = ctx; this.cam = new THREE.PerspectiveCamera(); this.cam.matrixAutoUpdate = false; this.cam.layers.mask = (1 << LAYERS.WORLD) | (1 << LAYERS.EXTERIOR); this.rt = null; this.frame = 0; this.scale = .5; this.every = 1; this.strength = 0; }
  configure({ refl = .5, reflEvery = 1 }) { this.scale = refl; this.every = reflEvery; }
  resize(w, h) { const W = Math.max(16, Math.round(w * this.scale)), H = Math.max(16, Math.round(h * this.scale)); if (!this.rt) { this.rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }); this.rt.texture.name = 'planar'; } else if (this.rt.width !== W || this.rt.height !== H) this.rt.setSize(W, H); this.frame = 0; }
  render(renderer, scene, camera, strength) {
    this.strength = strength; if (strength <= 0 || !this.rt || camera.getWorldPosition(_p).y < .02) { U.uReflOn.value = 0; return false; }
    if (this.frame++ % this.every) { U.uReflOn.value = strength; return false; }  // matrix kept from the frame it was rendered in: stays registered
    const c = this.cam; c.fov = camera.fov; c.aspect = camera.aspect; c.near = camera.near; c.far = Math.min(camera.far, 900); c.projectionMatrix.copy(camera.projectionMatrix);
    // mirrored basis via reflected forward/up → proper rotation, winding unchanged
    _t.set(0, 0, -1).transformDirection(camera.matrixWorld); _t.y *= -1; _n.set(0, 1, 0).transformDirection(camera.matrixWorld); _n.y *= -1;
    c.position.set(_p.x, -_p.y, _p.z); c.up.copy(_n); c.lookAt(_t.add(c.position)); c.updateMatrix(); c.matrixWorld.copy(c.matrix); c.matrixWorldInverse.copy(c.matrixWorld).invert();
    U.uReflMat.value.copy(BIAS).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    // oblique near plane at y = +0.02 (Lengyel)
    _pl.setFromNormalAndCoplanarPoint(_n.set(0, 1, 0), _t.set(_p.x, .02, _p.z)).applyMatrix4(c.matrixWorldInverse); _cp.set(_pl.normal.x, _pl.normal.y, _pl.normal.z, _pl.constant);
    const e = c.projectionMatrix.elements; _q.set((Math.sign(_cp.x) + e[8]) / e[0], (Math.sign(_cp.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); _cp.multiplyScalar(2 / _cp.dot(_q));
    e[2] = _cp.x; e[6] = _cp.y; e[10] = _cp.z + 1; e[14] = _cp.w; c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    const old = renderer.getRenderTarget(), au = renderer.shadowMap.autoUpdate, ac = renderer.autoClear; renderer.shadowMap.autoUpdate = false; renderer.autoClear = true;
    U.uRefl.value = BLACK; U.uReflOn.value = 0; renderer.setRenderTarget(this.rt); renderer.render(scene, c); renderer.setRenderTarget(old); renderer.shadowMap.autoUpdate = au; renderer.autoClear = ac;
    U.uRefl.value = this.rt.texture; U.uReflOn.value = strength; U.uReflLod.value = Math.max(2, Math.log2(this.rt.height) - 3.5); return true;
  }
  dispose() { this.rt?.dispose(); U.uRefl.value = BLACK; U.uReflOn.value = 0; }
}

// Small overhead picture-in-picture for parking practice. Reuses the pipeline's mirror pass, then blits it tone-mapped.
import * as THREE from 'three';import {FullScreenQuad} from 'three/addons/postprocessing/Pass.js';
export class Inset{
constructor(ctx){this.ctx=ctx;this.cam=new THREE.OrthographicCamera();this.cam.layers.set(0);this.cam.layers.enable(3);
 this.q=new FullScreenQuad(new THREE.ShaderMaterial({depthTest:false,depthWrite:false,toneMapped:false,uniforms:{t:{value:null},e:{value:1}},vertexShader:'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',
 fragmentShader:'varying vec2 u;uniform sampler2D t;uniform float e;void main(){vec2 d=min(u,1.-u);if(min(d.x,d.y)<.008){gl_FragColor=vec4(1.);return;}vec3 c=texture2D(t,u).rgb*e;c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);gl_FragColor=vec4(pow(clamp(c,0.,1.),vec3(1./2.2)),1.);}'}))}
prepare(){const x=this.ctx.exam,p=this.ctx.pipeline;this.on=!!(x?.state?.inset&&p?.renderMirror&&this.ctx.mode!=='menu');if(!this.on)return;this.rt??=p.createMirrorTarget(420,420);x.topCamera(this.cam,6.5,1);this.cam.updateMatrixWorld(true);p.renderMirror(this.cam,this.rt,2)}
draw(){if(!this.on)return;const R=this.ctx.renderer,s=R.getSize(this.sz??=new THREE.Vector2()),w=Math.round(Math.min(s.x*.24,s.y*.4)),ac=R.autoClear;R.setRenderTarget(null);R.autoClear=false;R.setViewport(s.x-w-24,24,w,w); /* bottom right, where the map was: the top right is the mirror */
 this.q.material.uniforms.t.value=this.rt.texture;this.q.material.uniforms.e.value=this.ctx.env?.exposure??R.toneMappingExposure??1;this.q.render(R);R.setViewport(0,0,s.x,s.y);R.autoClear=ac}}

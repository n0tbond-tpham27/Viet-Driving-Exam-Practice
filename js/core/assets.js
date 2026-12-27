import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
export class Assets{
constructor(ctx,base='./'){this.ctx=ctx;this.base=base;this.gl=new GLTFLoader();this.gl.setMeshoptDecoder(MeshoptDecoder);this.tl=new THREE.TextureLoader();this.models=new Map();this.tex=new Map();this.js=new Map();this.pending=0;this.done=0}
track(p){this.pending++;const f=()=>{this.done++};p.then(f,f);return p}
url(p){return this.base+p}
json(p){if(!this.js.has(p))this.js.set(p,this.track(fetch(this.url(p)).then(r=>{if(!r.ok)throw new Error(p+' '+r.status);return r.json()})));return this.js.get(p)}
async manifest(){try{return await this.json('assets/models/manifest.json')}catch{return {}}}
model(id){if(!this.models.has(id))this.models.set(id,this.track((async()=>{const m=(await this.manifest())[id];if(!m)throw new Error('no model '+id);const g=await this.gl.loadAsync(this.url('assets/models/'+m.file));return{scene:g.scene,meta:m}})()));return this.models.get(id)}
async byKind(kind){const m=await this.manifest();return Object.keys(m).filter(k=>m[k].kind===kind)}
texture(p,{srgb=false,repeat=true,aniso=8}={}){const k=p+srgb;if(!this.tex.has(k)){const t=this.tl.load(this.url(p),()=>{this.done++},undefined,()=>{this.done++;console.warn('tex missing',p)});this.pending++;t.colorSpace=srgb?THREE.SRGBColorSpace:THREE.NoColorSpace;if(repeat)t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=aniso;this.tex.set(k,t)}return this.tex.get(k)}
}

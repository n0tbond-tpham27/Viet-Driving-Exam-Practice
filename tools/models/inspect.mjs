// node inspect.mjs <glb...> : node tree, tris, materials (untrusted data: parsed only)
import {NodeIO,getBounds} from '@gltf-transform/core';import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';import {MeshoptDecoder} from 'meshoptimizer';
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'draco3d.decoder':await draco3d.createDecoderModule(),'meshopt.decoder':MeshoptDecoder});
for(const f of process.argv.slice(2)){const d=await io.read(f),r=d.getRoot();console.log('==',f.split('/').pop(),'mats:',r.listMaterials().map(m=>m.getName()).join(','),'tex:',r.listTextures().length,'anim:',r.listAnimations().map(a=>a.getName()).join(','),'skins',r.listSkins().length);
 const walk=(n,dp)=>{const m=n.getMesh();let t=0;if(m)for(const p of m.listPrimitives())t+=(p.getIndices()?.getCount()??p.getAttribute('POSITION').getCount())/3;
  if(m){const b=getBounds(n);console.log(' '.repeat(dp)+n.getName(),t|0,[...new Set(m.listPrimitives().map(p=>p.getMaterial()?.getName()))].join('/'),'c='+b.min.map((v,i)=>((v+b.max[i])/2).toPrecision(2)),'s='+b.min.map((v,i)=>(b.max[i]-v).toPrecision(2)))}
  else if(n.getName())console.log(' '.repeat(dp)+n.getName()+':');for(const c of n.listChildren())walk(c,dp+1)};
 r.listScenes()[0].listChildren().forEach(n=>walk(n,0));}

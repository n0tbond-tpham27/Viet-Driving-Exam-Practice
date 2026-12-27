// Boot, session switching and the frame loop. Every optional module may fail to load without stopping the game.
import * as THREE from 'three';
import {Bus} from './core/bus.js';import {createSettings,createSave} from './core/settings.js';import {Assets} from './core/assets.js';import {Inset} from './core/inset.js';
const Q=new URLSearchParams(location.search),canvas=document.getElementById('view');
const opt=async(p,name)=>{try{const m=await import(p);return name?m[name]:m}catch(e){console.error('module '+p,e);return null}};
const ctx={THREE,mode:'menu',time:{now:0,dt:0,scale:1}};window.LX=ctx;
ctx.bus=new Bus();ctx.settings=createSettings();ctx.save=createSave();
for(const k of ['quality','time','weather','transmission'])if(Q.has(k))ctx.settings.d[k]=Q.get(k); // URL overrides are not persisted
ctx.renderer=new THREE.WebGLRenderer({canvas,antialias:false,powerPreference:'high-performance',stencil:false});
ctx.scene=new THREE.Scene();ctx.camera=new THREE.PerspectiveCamera(ctx.settings.get('fov'),innerWidth/innerHeight,.05,2500);ctx.scene.add(ctx.camera);
ctx.assets=new Assets(ctx);const inset=new Inset(ctx);
if(Q.has('hold'))window.HOLD=true; // tests step and draw by hand
const M={};const mapCache=new Map();let session=null,switching=false,last=0;const upd=(o,...a)=>{if(o?.update)try{o.update(...a)}catch(e){once(e)}};const seen=new Set();const once=e=>{const k=String(e?.stack||e).slice(0,200);if(!seen.has(k)){seen.add(k);console.error(e)}};
const progress=(f,label)=>{ctx.ui?.progress?.(f,label);ctx.bus.emit('loading',{f,label})};
const breathe=()=>new Promise(r=>setTimeout(r,0));

async function boot(){
 const [ui,inp,mat,env,pipe,pl,au,sg,graph,city,sig,trf,yard,ex,rul,mis,rt,nav]=await Promise.all([opt('./ui/ui.js','UI'),opt('./input/input.js','Input'),opt('./render/materials.js','Materials'),opt('./render/env.js','Env'),opt('./render/pipeline.js','Pipeline'),opt('./player/player.js','Player'),opt('./audio/audio.js','AudioSys'),opt('./signs/signs.js','SignLibrary'),opt('./world/graph.js','LaneGraph'),opt('./world/city.js','City'),opt('./traffic/signals.js','Signals'),opt('./traffic/traffic.js','Traffic'),opt('./exam/yard.js','Yard'),opt('./exam/examiner.js','YardExam'),opt('./rules/rules.js','Rules'),opt('./missions/missions.js','Missions'),opt('./missions/roadtest.js','RoadTest'),opt('./missions/nav.js')]);
 Object.assign(M,{LaneGraph:graph,City:city,Signals:sig,Traffic:trf,Yard:yard,YardExam:ex,Rules:rul,Missions:mis,RoadTest:rt,nav});
 const mk=async(K,key)=>{if(!K)return;try{const o=new K(ctx);ctx[key]=o;await o.init?.()}catch(e){console.error('init '+key,e)}};
 await mk(inp,'input');await mk(ui,'ui');ctx.ui?.show?.('loading',{});progress(.05,'Textures');
 if(mat)ctx.materials=new mat(ctx);if(env)ctx.env=new env(ctx); // order required by js/render
 await Promise.all([ctx.materials?.init?.().catch(e=>console.error('materials',e)),mk(sg,'signs')]);progress(.3,'Sky and light');
 if(pipe)ctx.pipeline=new pipe(ctx);await ctx.env?.init?.().catch(e=>console.error('env',e));ctx.env?.set?.({time:ctx.settings.get('time'),weather:ctx.settings.get('weather')});
 progress(.5,'Your car');await mk(pl,'player');if(au)ctx.audio=new au(ctx);await mk(rul,'rules');await mk(mis,'missions');
 ctx.bus.on('ui:action',a=>act(a).catch(e=>{console.error(e);switching=false;ctx.bus.emit('toast',{text:'That did not load: '+e.message,kind:'bad'});ctx.ui?.show?.('home')}));
 if(!ctx.ui)ctx.input?.on?.('pause',()=>{if(session)ctx.mode==='drive'?pause():ctx.mode==='pause'&&resume()}); // otherwise the UI owns pause/back
 ctx.input?.on?.('restart',()=>{if(ctx.mode==='drive'&&session)act({type:'restart'})});
 ctx.bus.on('input:disconnected',()=>pause('The wheel was unplugged. Plug it back in, press any button on it, then resume.'));
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&ctx.mode==='drive')pause()});addEventListener('resize',resize);resize();
 progress(1,'Ready');requestAnimationFrame(frame);
 const auto=Q.get('go');if(auto)await act(JSON.parse(auto));else ctx.ui?.show?.(ctx.save.get('onboarded')||Q.has('skip')?'home':'onboard');
 window.READY=true;
}
function resize(){const w=innerWidth,h=innerHeight;ctx.camera.aspect=w/h;ctx.camera.updateProjectionMatrix();ctx.pipeline?.resize?ctx.pipeline.resize(w,h):ctx.renderer.setSize(w,h,false)}
function pause(note){if(ctx.mode!=='drive'||!session||ctx.ui?.blocking)return;ctx.mode='pause';ctx.input?.setForces?.({align:0,damper:0,friction:0,vibration:0,vibrationHz:0,bump:0,spring:0});ctx.ui?.show?.('pause',{session,note});ctx.audio?.suspend?.()}
function resume(){if(!session)return;ctx.mode='drive';ctx.ui?.show?.('hud',{session});ctx.audio?.resume?.();last=performance.now()}
// GPU copies of a world we are leaving. Geometry and canvas textures that are cached and used again upload themselves again.
function free(g){const T=new Set();g.traverse(m=>{m.geometry?.dispose();if(m.isInstancedMesh)m.dispose();for(const q of [].concat(m.material||[]))for(const k in q)if(q[k]?.isCanvasTexture)T.add(q[k])});for(const t of T)t.dispose()}
function teardown(){ctx.missions?.stop?.();ctx.audio?.voice?.clear?.();for(const k of ['exam','roadtest','mission','traffic','signals','world']){const o=ctx[k];if(o){try{o.dispose?.()}catch(e){once(e)}if(k==='world'&&o.group){free(o.group);ctx.scene.remove(o.group)}ctx[k]=null}}ctx.graph=null;if(ctx.rules)ctx.rules.enabled=false;session=null}
async function loadCity(id){
 progress(.05,'Reading the streets');let map=mapCache.get(id);if(!map){map=await ctx.assets.json(`data/maps/${id}.json`);mapCache.set(id,map)}
 const c=new M.City(ctx,map);c.map=map;c.onProgress=(f,l)=>progress(.1+.75*f,l||'Building the street');ctx.world=c;await c.init?.();c.graph??=new M.LaneGraph(map);ctx.graph=c.graph;ctx.scene.add(c.group);
 progress(.88,'Traffic lights');if(M.Signals){ctx.signals=new M.Signals(ctx,map);await ctx.signals.init?.()}
 progress(.92,'Motorbikes, many');if(M.Traffic){ctx.traffic=new M.Traffic(ctx,map);await ctx.traffic.init?.()}
 return c}
async function act(a){
 if(a.type==='pause')return pause();if(a.type==='resume')return resume();
 if(a.type==='quit'){teardown();ctx.mode='menu';ctx.ui?.show?.('home');return}
 if(a.type==='restart'){if(session)return act({...session.action,_same:true});return}
 if(!['startMission','startYard','startRoadTest','freeDrive'].includes(a.type)||switching)return;
 switching=true;ctx.mode='loading';ctx.ui?.show?.('loading',{action:a});await breathe();
 const yard=a.type==='startYard',mission=a.type==='startMission'?ctx.missions?.get?.(a.id):null;
 const mapId=yard?null:a.map||mission?.map||'d7';const env={time:a.time||mission?.env?.time||ctx.settings.get('time'),weather:a.weather||mission?.env?.weather||ctx.settings.get('weather')};
 const isYard=yard||mapId==='yard';const same=ctx.world&&(isYard?ctx.world.id==='yard':ctx.world.map?.id===mapId);
 if(same){ctx.exam?.dispose?.();ctx.exam=null;ctx.roadtest?.dispose?.();ctx.roadtest=null;ctx.missions?.stop?.()}else teardown();
 ctx.env?.set?.(env);
 if(!same){if(isYard){progress(.2,'Painting the yard lines');const y=new M.Yard(ctx);ctx.world=y;await y.init?.();ctx.scene.add(y.group);ctx.signals=y.signals||null}else await loadCity(mapId)}
 session={action:a,type:a.type,map:mapId,env};ctx.session=session;
 if(ctx.traffic){const d=a.density??mission?.density??ctx.settings.get('trafficDensity');ctx.traffic.script?.clear?.(1e9);ctx.traffic.setDensity?ctx.traffic.setDensity(d):ctx.traffic.script?.setDensity?.(d)}
 const sp=ctx.world.spawns||[];const s=(a.spawn&&sp.find(x=>x.id===a.spawn))||sp[0]||{x:0,z:0,yaw:0};
 ctx.player?.spawn?.({...s,cold:true});ctx.rules?.reset?.();if(ctx.rules)ctx.rules.enabled=!isYard;
 if(yard){ctx.exam=new M.YardExam(ctx,ctx.world);await ctx.exam.init?.();ctx.exam.start?.({mode:a.step&&a.step!=='full'?'practice':'exam',step:a.step})}
 else if(a.type==='startMission')await ctx.missions.start(a.id);
 else if(a.type==='startRoadTest'){ctx.roadtest=new M.RoadTest(ctx);await ctx.roadtest.init?.();ctx.roadtest.start?.()}
 else ctx.missions?.startFree?.(a);
 progress(.97,'Warming up shaders');await warm();progress(1,'');switching=false;ctx.mode='drive';ctx.ui?.show?.('hud',{session});last=performance.now()}
async function warm(){const D=Q.has('hold')?l=>console.log('warm '+l+' '+Math.round(performance.now())):()=>{};D('player');upd(ctx.player,1/60);D('world');upd(ctx.world,1/60,ctx.player?.state);D('compile');try{if(ctx.pipeline?.warmup)await ctx.pipeline.warmup();else await ctx.renderer.compileAsync(ctx.scene,ctx.camera)}catch(e){once(e)}D('done')}
const ORDER=['signals','traffic','player','rules'];
function step(dt){
 const T=ctx.time;T.dt=dt;T.now+=dt;
 upd(ctx.input,dt);
 if(ctx.mode==='drive'&&!ctx.ui?.blocking){for(const k of ORDER)upd(ctx[k],dt);upd(ctx.exam,dt);upd(ctx.roadtest,dt);upd(ctx.missions,dt)}
 if(ctx.world)upd(ctx.world,dt,ctx.player?.state);upd(ctx.env,dt);upd(ctx.audio,dt);upd(ctx.ui,dt)}
function frame(t){requestAnimationFrame(frame);if(window.HOLD)return;const dt=Math.min(.05,Math.max(.001,(t-last)/1000));last=t;step(dt*ctx.time.scale);draw(dt)}
function draw(dt){if(ctx.mode==='loading'||(ctx.mode==='menu'&&!ctx.world))return;try{inset.prepare();ctx.pipeline?ctx.pipeline.render(dt):ctx.renderer.render(ctx.scene,ctx.camera);inset.draw()}catch(e){once(e)}}
window.LXstep=(n=1,dt=1/60)=>{for(let i=0;i<n;i++)step(dt)};window.LXdraw=()=>draw(1/60);window.LXact=act;
boot();

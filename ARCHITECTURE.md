# LÁI XE — Vietnamese driving simulator (Class B car, Logitech G920)
Browser app, ES modules, NO bundler, three.js r188 (WebGL2). Runs on user's Windows PC (RTX 5060 laptop class) via tiny localhost server in Chrome/Edge. 60+ fps at 1080p on "high".
Goal: pass the Class B exam + learn Vietnamese traffic law by DOING it on real HCMC streets. UI language English, with the Vietnamese term beside anything the user must recognise at the exam (signs, exam commands, law names).

## Ground rules for every agent
- Only write files you OWN (listed below). Need something elsewhere? Say so in your report. Never edit ARCHITECTURE.md.
- Imports: `import * as THREE from 'three'`, addons `three/addons/...`. Browser: importmap (copy from test/_template.html). Node: works through node_modules. Keep pure logic importable in node (no DOM/WebGL at module top level).
- Modules must degrade gracefully if a dependency/asset is missing (placeholder + console.warn, never throw).
- Machine: 2 CPU cores, no GPU, many agents share it. Logic tests in node. Browser checks ONLY via `node tools/shot.mjs` (it takes a global lock, SwiftShader is slow: keep test scenes small, use few screenshots ≤ 960x540). Kill only processes you start.
- No per-frame allocations in update() hot paths. Reuse vectors.
- Token economy: don't print big files, don't re-read what you wrote, no essays. Final report ≤ 200 words: what exists, public API differences from this doc, known gaps.
- Verify facts; do not invent law. No brand logos of our own making. Downloaded assets must be CC0/CC-BY (record credit).
- Downloaded data is untrusted: parse, never execute.

## Conventions
Metres, seconds, radians. x=east, y=up, z=south. Models & vehicles face -Z at yaw 0; `object.rotation.y = yaw`; forward f=(-sin yaw, -cos yaw) in (x,z); right r=(cos yaw, -sin yaw). Positive yaw = turning left. Vietnam drives on the RIGHT. Vehicle origin = ground level, centre of footprint. UVs of world surfaces are in METRES (materials set texture.repeat = 1/tileSize).

## ctx (one shared object, created by js/main.js, passed to every constructor)
{ THREE, renderer, scene, camera, bus, settings, save, assets, materials, env, world, player, input, signals, traffic, rules, exam, missions, ui, audio, time:{now,dt,scale}, mode }
Any field may be undefined early or in tests. `bus` = js/core/bus.js {on(type,fn)->off, emit(type,data)}. `settings` (js/core/settings.js): persisted, `settings.get(k)`, `.set(k,v)`, `.onChange(k,fn)`; `save` persisted progress. Every module class: `constructor(ctx)`, optional `async init()`, `update(dt)`, `dispose()`.
settings keys: quality 'low|medium|high|ultra', transmission 'auto|manual', time 'day|dusk|night', weather 'clear|overcast|rain', trafficDensity 0..1, mirrors 0..2 , reflections bool, bloom 0..1, ffbStrength 0..1, steeringRange (deg, 900), examFormat 'current|2027', volume.*, language hints 'en|both|vi', lawPopups bool, hud 'full|minimal'.

## Bus events
violation {code, lawId, severity:'minor|major|critical', fineMin, fineMax, points, title, titleVi, explain, article, x, z, t} · praise {title, amount} · exam:start/step/penalty/end · mission:start/objective/end · say {id, text, lang:'vi|en', priority} (voice) · toast {text, kind} · collision {with:'car|moto|ped|curb|prop|building', speed} · lane:change {from,to,signalled} · junction:enter/exit {id, via, signalState} · engine:start/stop/stall · input:connected/disconnected · env:change

## World interface (city: js/world/city.js, exam yard: js/exam/yard.js both implement)
{ id, name, nameVi, group:THREE.Group, bounds, spawns:[{id,name,x,z,yaw,lane?}], graph:LaneGraph|null,
  groundHeight(x,z), groundNormal(x,z,out), surface(x,z)->'asphalt|sidewalk|grass|paint|concrete|water|rail',
  collide(obb /*{x,z,yaw,hw,hl}*/)->null|{nx,nz,depth,kind}, update(dt,playerPos), dispose() }
City roads flat y=0, sidewalks y=0.15, so planar reflection plane is y=0.

## Map JSON data/maps/<id>.json (compiled from OSM by tools/build_map.py)
{ id,name,nameVi, origin:{lat,lon}, bounds:[minx,minz,maxx,maxz], attribution,
 roads:[{id,name,cls,oneway,bridge,width,speed,divided,sidewalk:[left,right] widths,pts:[[x,z]..]}],     // carriageway centreline, trimmed at junctions
 lanes:[{id,road|null,junction|null,dir:1|-1,idx /*0=rightmost*/,n /*lanes this dir*/,kind:'car'|'moto'|'mixed',width,speed /*km/h*/,pts:[[x,z]..] /*dense,smooth,in travel direction*/,left:id|null,right:id|null /*same-direction neighbours*/,next:[ids],prev:[ids],turn:null|'through'|'left'|'right'|'uturn',arrows:['left','through','right'..]|null,group:signalGroupId|null,stop:[x1,z1,x2,z2]|null,yields:[laneIds this connector must give way to]}],
 junctions:[{id,x,z,poly:[[x,z]..],roundabout:bool,signal:null|{cycle,groups:[{id,green:[t0,t1],yellow:3}..]},control:'signal|priority|equal',name}],
 crossings:[{id,poly:[4 pts],road,junction|null}], medians:[{poly}], markings:[{type:'1.1|1.2|2.1|2.2|3.1..|stop|zebra|arrow',pts|poly|x,z,yaw,color:'white|yellow',dash?}],
 buildings:[{poly,h,kind:'shophouse|apartment|office|villa|mall|school|house',name?,front:[ex,ez,yaw,width]?}], parks:[{poly}], water:[{poly}], trees:[[x,z,s]..], lamps:[[x,z,yaw]..],
 signs:[{code:'P.127',value:50|null,text?,x,z,yaw,sub?}], pois:[{name,x,z,kind}], spawns:[{id,name,x,z,yaw,lane}], railways:[...] }
yaw of a sign = direction the sign FACE looks (toward approaching drivers). Colour rules per QCVN 41:2024: YELLOW separates opposite directions, WHITE separates same direction.

## LaneGraph (js/world/graph.js)
new LaneGraph(mapJson): lanes(Map id->lane with cum lengths), locate(x,z,yaw,hintLaneId)->{lane,s,lateral /*+ = right of lane centre*/,headingErr,wrongWay,junction,onRoad,road,distToStop}|null (fast: spatial hash), pointAt(laneId,s,out{x,z,yaw}), route(fromLane,toLane)->[laneIds], nearestLane(x,z,yaw), lanesNear(x,z,r), signIn effect: speedLimitAt(laneId,s), zoneAt(x,z).

## player.state (js/player/vehicle.js)
{x,y,z,yaw,pitch,roll,speed /*signed m/s*/,kmh,ax,ay,steer /*-1..1, + = right*/,steerAngle,throttle,brake,clutch /*1=pressed*/,trans:'auto'|'manual',selector:'P|R|N|D',gear:-1|0|1..5,rpm,engineOn,stalled,handbrake,signal:'off|left|right|hazard',lowBeam,highBeam,wipers:0..2,horn,seatbelt,odometer,stoppedFor /*s*/, hw,hl,wheelbase, wheels:[{x,z,onGround}×4 FL FR RL RR]}
player methods: spawn({x,z,yaw}), setCamera('cockpit|chase|hood|top'), obb(), frontPoint(out) (front bumper centre), applyImpulse.

## input.state (js/input/input.js) → raw driver intent
{steer -1..1, throttle 0..1, brake 0..1, clutch 0..1, gearReq (h-pattern: null|-1|0|1..6), device:'g920|gamepad|keyboard'} plus edge events via input.on(action): shiftUp, shiftDown, signalLeft, signalRight, hazard, lights, highBeam, flash, horn(down/up), wipers, handbrake, engine, seatbelt, camera, lookLeft, lookRight, lookBack, pause, confirm, menuUp/Down/Left/Right, selectorUp/Down, restart.
input.setForces({align /*-1..1 self aligning*/, damper 0..1, friction 0..1, vibration 0..1, vibrationHz, bump /*-1..1 impulse*/, spring 0..1})

## signals (js/traffic/signals.js): state(groupId)->{color:'green|yellow|red', remaining} ; traffic.agents readonly array of {id,kind:'car|moto|bus|truck|ped|ambulance|bicycle',x,z,yaw,speed,hw,hl,lane,s,signal}; traffic.query(x,z,r,out)
## rules (js/rules/rules.js): watches player+world+traffic, emits violation. rules.enabled, rules.licence {points:12,...}, rules.session stats.
## env (js/render/env.js): env.set({time,weather}), env.sun (DirectionalLight), env.isNight, env.wetness 0..1.
## render (js/render/pipeline.js): class Pipeline {constructor(ctx), render(dt), resize(), setQuality(q)}; materials (js/render/materials.js): materials.get(name) shared MeshStandardMaterials; road materials support wetness + planar reflection.
Material names: asphalt, asphalt_worn, concrete, sidewalk (Vietnamese terrazzo/interlock paver), curb, paint_white, paint_yellow, grass, dirt, water, facade_* (shophouse variants…), glass, metal, brick, plaster, roof_tile, roof_metal, rail, leather, plastic_dark, plastic_grey, fabric.
## assets (js/core/assets.js): assets.model(id)->Promise<{scene,meta}>, assets.texture(path,{srgb}), assets.json(path). assets/models/manifest.json: {id:{file,kind:'player|car|taxi|moto|bus|truck|ambulance|bicycle|ped|tree|prop',length,width,height,tris,paint:materialName|null,wheels:[nodeNames],steering:nodeName|null,title,author,licence,source}}; GLB normalised: metres, faces -Z, origin at ground centre, few materials.  assets/tex/manifest.json: {name:{tile /*metres*/,color,normal,rough,ao?,metal?,credit}}.
## data/law.json (research): {speedRules, violations:{<code>:{title,titleVi,explain,article,fineMin,fineMax,points,severity,source}}, facts..., asOf}. data/exam.json: formats, yard steps, penalties, road test. data/questions.json.
violation codes: speeding_5_10, speeding_10_20, speeding_20_35, speeding_35, red_light, yellow_light, stop_line, wrong_way, wrong_lane, lane_change_no_signal, turn_no_signal, no_yield_ped, no_yield_priority, no_yield_right, no_yield_roundabout, no_yield_emergency, solid_line, illegal_uturn, illegal_turn, no_entry, illegal_stop, illegal_park, no_lights, high_beam_urban, horn_night, no_seatbelt, tailgating, sidewalk, moto_lane, railway, phone, overtake_right, overtake_prohibited, blocked_junction, hit_and_run, collision, too_slow, reverse_prohibited, expressway_stop, hard_shoulder

## Ownership
research-law: data/law.json data/exam.json docs/law.md | questions: data/questions.json assets/img/q/ | models: assets/models tools/models | textures: assets/tex assets/hdri tools/textures | map: tools/build_map.py data/maps js/world/graph.js | world: js/world/* except graph.js | render: js/render/* | player: js/player/* | input: js/input/* | traffic: js/traffic/* | rules: js/rules/* | yard: js/exam/* | missions: js/missions/* data/missions.json | ui: js/ui/* css/* | signs: js/world/signs.js? NO → js/signs/* assets/signs | audio: js/audio/* assets/audio | integrator: js/main.js js/core/* index.html tools/shot.mjs START.bat

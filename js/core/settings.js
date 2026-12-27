const DEF={quality:'high',transmission:'auto',time:'day',weather:'clear',trafficDensity:.6,mirrors:2,reflections:true,bloom:.6,ffbStrength:.7,steeringRange:900,examFormat:'current','volume.master':.8,'volume.engine':.7,'volume.traffic':.7,'volume.voice':1,'volume.ui':.6,hints:'both',lawPopups:true,hud:'full',fov:68,seatY:0,seatZ:0};
export class Store{constructor(key,def={}){this.key=key;this.d={...def};this.h=new Map();try{Object.assign(this.d,JSON.parse(localStorage.getItem(key)||'{}'))}catch{}}
get(k){return this.d[k]}
set(k,v){this.d[k]=v;try{localStorage.setItem(this.key,JSON.stringify(this.d))}catch{}this.h.get(k)?.forEach(f=>f(v,k));this.h.get('*')?.forEach(f=>f(v,k))}
onChange(k,f){if(!this.h.has(k))this.h.set(k,new Set());this.h.get(k).add(f);return()=>this.h.get(k).delete(f)}
reset(){this.d={};try{localStorage.removeItem(this.key)}catch{}}}
export const createSettings=()=>new Store('laixe.settings',DEF);
export const createSave=()=>new Store('laixe.save',{licence:{points:12,fines:0},missions:{},badges:[],theory:{},exams:[],stats:{km:0,time:0}});

export class Bus{constructor(){this.m=new Map()}
on(t,f){if(!this.m.has(t))this.m.set(t,new Set());this.m.get(t).add(f);return()=>this.m.get(t)?.delete(f)}
emit(t,d){const s=this.m.get(t);if(s)for(const f of [...s]){try{f(d)}catch(e){console.error('bus',t,e)}}const a=this.m.get('*');if(a)for(const f of [...a])f(t,d)}}

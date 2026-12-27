// Vietnamese traffic law watcher. Pure logic (node-safe).
// Reads ctx.player.state, ctx.world.graph/map, ctx.signals, ctx.traffic, ctx.env; emits 'violation' | 'praise' | 'lane:change' | 'junction:enter/exit' | 'uturn' | 'overtake' | 'licence:empty' | 'say' | 'toast'.
// Violations carry verified:false when law.json does not confirm the figure; the article text then says so too.
// Public: enabled, strictness('learner'|'real'), licence{points,fines}, session, limit, loc, lane, hold (true = no stopping checks),
//   report(code, explain, extra), resetSession(), restoreLicence(), stopProblem(parked)->{code,why}|null, kerbGap()->metres|null, signalFor(dir)->s, lookedAt(dir,within)->bool
import { geoOf, laneAt, project, inPoly, polyDist, segCross, wrap, Grid } from './geo.js';

const CRITICAL = new Set(['red_light', 'yellow_light', 'wrong_way', 'no_entry', 'speeding_35', 'collision', 'hit_and_run', 'expressway_stop', 'railway']);
const EDGE_OK = new Set(['turn_no_signal', 'illegal_uturn', 'solid_line', 'wrong_way', 'lane_change_no_signal', 'illegal_turn']);
const COOL = { tailgating: 40, no_lights: 60, no_seatbelt: 60, high_beam_urban: 45, horn_night: 12, too_slow: 40, moto_lane: 25, sidewalk: 12, wrong_way: 15, solid_line: 8, no_yield_emergency: 30, blocked_junction: 30, illegal_stop: 45, illegal_park: 45, lane_change_no_signal: 3, turn_no_signal: 3, collision: 5, hard_shoulder: 30 };
const SOLID = /^(1\.2|1\.3|1\.4|2\.2|2\.3)$/;
const VEH = { car: 1, taxi: 1, bus: 1, truck: 1, ambulance: 1 };
const HOURS = { day: 10, dusk: 18.5, night: 22.5 };
const m0 = (x) => Math.max(0, Math.round(x));
const cap = (s) => s[0].toUpperCase() + s.slice(1);

/** minimum following distance (dry), null under 60 km/h where the law only says "suitable" */
export function followingDistance(kmh, table) {
  if (kmh < 58) return null;
  if (Array.isArray(table) && table.length) { const v = Math.max(60, kmh - 2); for (const r of table) if (v <= r.speedTo) return r.metres; return table[table.length - 1].metres; }
  return kmh <= 62 ? 35 : kmh <= 82 ? 55 : kmh <= 102 ? 70 : 100;
}
export function speedingCode(over) { return over < 5 ? null : over < 10 ? 'speeding_5_10' : over <= 20 ? 'speeding_10_20' : over <= 35 ? 'speeding_20_35' : 'speeding_35'; }

export class Rules {
  constructor(ctx) {
    this.ctx = ctx; this.enabled = true; this.hold = false; this.law = null; this.off = []; this.t = 0; this.look = { left: -99, right: -99 };
    const saved = ctx.save?.get?.('licence');
    this.licence = { points: saved?.points ?? 12, fines: saved?.fines ?? 0 };
    this.resetSession(); this._reset();
    const on = (t, f) => { const o = ctx.bus?.on(t, f); if (o) this.off.push(o); };
    on('collision', (d) => this._collision(d || {}));
    const look = (dir) => (down) => { if (down !== false) this.look[dir] = this.t; };
    for (const [a, d] of [['lookLeft', 'left'], ['lookRight', 'right']]) { const o = ctx.input?.on?.(a, look(d)); if (typeof o === 'function') this.off.push(o); }
  }
  async init() { try { if (this.ctx.assets) this.law = await this.ctx.assets.json('data/law.json'); } catch (e) { console.warn('rules: no law.json', e?.message); } }
  dispose() { for (const f of this.off) f(); this.off.length = 0; }
  get strictness() { return this.ctx.settings?.get?.('strictness') || 'learner'; }
  resetSession() { this.session = { violations: [], byCode: {}, praise: [], fines: 0, points: 0, praiseTotal: 0, distance: 0, time: 0, maxKmh: 0 }; }
  /** new session on the same or another map */
  reset() { this.resetSession(); this._reset(); this.hold = false; }
  restoreLicence() { this.licence.points = 12; this.emptied = false; this._persist(); this._toast('Licence restored: 12 points. Spend them slowly.', 'good'); }
  _persist() { this.ctx.save?.set?.('licence', { ...(this.ctx.save.get?.('licence') || {}), points: this.licence.points, fines: this.licence.fines }); }

  // ---------- state ----------
  _reset() {
    this.loc = null; this.lane = null; this.limit = null; this.has = false; this.travel = 0; this.sinceSpawn = 0;
    this.cool = new Map(); this.tracks = new Map(); this.sig = { left: 0, right: 0, lastL: 0, lastR: 0, offL: -99, offR: -99 };
    this.sp = { t: 0, tier: null, peak: 0, out: 0, grace: 0, again: 0, next: 0 }; this.app = null; this.appCol = null; this.J = null; this.J2 = null; this.lc = null; this.roadLane = null;
    this.hazardT = -99; this.emergT = -99; this.yawU = 0; this.trail = []; this.trailS = -9; this.uCool = -99; this.tm = {}; this.passed = []; this.redCross = null; this.bumpCol = null; this.toStop = null;
    this.leader = null; this.leadGap = 1e9; this.leadId = null; this.leadT = 0; this.crashAt = null; this.wrongS = null; this.passT = -99; this.zebraC = null; this.zebraWait = -99; this.zebraDone = null; this.praiseT = -99; this.walk = { d: 0, off: 0, done: false }; this.revSaid = -1; this.near = []; this.amb = null; this.cleanStop = null; this.overDone = null;
  }
  _bindWorld() {
    const w = this.ctx.world; if (w === this.world) return;
    this.world = w; this._reset();
    const g = w?.graph; this.map = w?.map || g?.map || g?.json || g?.data || null;
    this.roads = new Map((this.map?.roads || []).map((r) => [r.id, r])); this.juncs = new Map((this.map?.junctions || []).map((j) => [j.id, j]));
    this.gMark = new Grid(20); this.gSign = new Grid(40); this.gCross = new Grid(24); this.gBus = new Grid(40);
    for (const m of this.map?.markings || []) if (SOLID.test(m.type) && m.pts) for (let i = 1; i < m.pts.length; i++) { const a = m.pts[i - 1], b = m.pts[i]; this.gMark.add({ ax: a[0], az: a[1], bx: b[0], bz: b[1], type: m.type, side: m.solidSide }, a[0], a[1], b[0], b[1]); }
    for (const s of this.map?.signs || []) this.gSign.add(s, s.x - 35, s.z - 35, s.x + 35, s.z + 35);
    for (const p of this.map?.pois || []) if (/bus/.test(p.kind || '')) this.gBus.add(p, p.x - 15, p.z - 15, p.x + 15, p.z + 15);
    for (const c of this.map?.crossings || []) { if (!c.poly?.length) continue; let a = 1e9, b = 1e9, d = -1e9, e = -1e9; for (const p of c.poly) { a = Math.min(a, p[0]); b = Math.min(b, p[1]); d = Math.max(d, p[0]); e = Math.max(e, p[1]); } this.gCross.add(c, a - 14, b - 14, d + 14, e + 14); }
  }
  laneObj(id) { return id == null ? null : typeof id === 'object' ? id : this.ctx.world?.graph?.lanes?.get(id) || null; }
  roadOf(l) { return l?.road != null ? this.roads?.get(l.road) || null : null; }
  get hour() { const e = this.ctx.env; return typeof e?.hour === 'number' ? e.hour : HOURS[e?.time || (e?.isNight ? 'night' : this.ctx.settings?.get?.('time'))] ?? 10; }
  get wet() { return this.ctx.env?.wetness || 0; }
  /** seconds the indicator has been on (or was, if cancelled within the last 1.5 s) */
  signalFor(d) { const s = this.sig, L = d === 'left'; return (L ? s.left : s.right) || (this.t - (L ? s.offL : s.offR) < 1.5 ? (L ? s.lastL : s.lastR) : 0); }
  lookedAt(d, within = 6) { return this.t - this.look[d] < within; }
  _toast(text, kind = 'hint') { this.ctx.bus?.emit('toast', { text, kind }); }
  _coach(id, text, gap = 25) { if (!this.enabled) return; const k = 'say' + id; if ((this.cool.get(k) ?? -1e9) > this.t) return; this.cool.set(k, this.t + gap); this.ctx.bus?.emit('say', { id: 'coach.' + id, text, lang: 'en', priority: 1 }); }
  _praise(title, amount = 10, titleVi = '') { if (!this.enabled || this.t - this.praiseT < 2.5) return; this.praiseT = this.t; this.session.praise.push(title); this.session.praiseTotal += amount; this.ctx.bus?.emit('praise', { title, titleVi, amount }); }

  // ---------- violations ----------
  _atMapEdge() {
    const b = this.ctx.world?.map?.bounds, p = this.ctx.player?.state; if (this.lane?.edge) return true;
    return !!(b && p && (p.x < b[0] + 30 || p.z < b[1] + 30 || p.x > b[2] - 30 || p.z > b[3] - 30));
  }
  report(code, explain, extra = {}) {
    if (EDGE_OK.has(code) && this._atMapEdge()) return false; // the turn-back loop at the map border is the game's, not the road's
    if (!this.enabled || (this.cool.get(code) ?? -1e9) > this.t) return null;
    this.cool.set(code, this.t + (extra.cool ?? COOL[code] ?? 6));
    const L = this.law?.violations?.[code] || {}, p = this.ctx.player?.state || {}, sure = L.verified === true;
    const v = { code, lawId: code, severity: L.severity || (CRITICAL.has(code) ? 'critical' : 'minor'), fineMin: L.fineMin || 0, fineMax: L.fineMax || 0, points: L.points ?? 0, verified: sure,
      title: L.title || cap(code.replace(/_/g, ' ')), titleVi: L.titleVi || '', explain: [explain, L.explain, sure || !L.article ? '' : 'Fine and points shown are a best estimate, not confirmed.'].filter(Boolean).join('\n'), detail: explain || '',
      article: L.article ? L.article + (sure ? '' : ' (unconfirmed)') : '', sign: extra.sign || null, x: p.x, z: p.z, t: this.t };
    const s = this.session; s.violations.push(v); s.byCode[code] = (s.byCode[code] || 0) + 1;
    const fine = (v.fineMin + v.fineMax) / 2; s.fines += fine; s.points += v.points;
    if (this.strictness === 'real') {
      this.licence.fines += fine; this.licence.points = Math.max(0, this.licence.points - v.points); this._persist();
      if (this.licence.points === 0 && !this.emptied) { this.emptied = true; this.ctx.bus?.emit('licence:empty', {}); }
    }
    this.ctx.bus?.emit('violation', v);
    return v;
  }
  _timer(k, on, dt) { return (this.tm[k] = on ? (this.tm[k] || 0) + dt : Math.max(0, (this.tm[k] || 0) - dt * 3)); }

  // ---------- main loop ----------
  update(dt) {
    const p = this.ctx.player?.state; if (!p || !(dt > 0)) return;
    this._bindWorld(); this.t += dt; this.session.time += dt;
    this.acc = (this.acc || 0) + dt; if (this.acc < 1 / 45) return;
    dt = this.acc; this.acc = 0; this.dt = dt;
    if (this.has && Math.hypot(p.x - this.px, p.z - this.pz) > 4 + Math.abs(p.speed) * dt * 3) this._reset(); // teleported
    if (!this.has) { this.has = true; this.px = p.x; this.pz = p.z; this.pyaw = p.yaw; }
    const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw); this.fx = -sy; this.fz = -cy; this.rx = cy; this.rz = -sy;
    const step = Math.hypot(p.x - this.px, p.z - this.pz), S = this.session; this.travel += step; this.sinceSpawn += step; S.distance += step; S.maxKmh = Math.max(S.maxKmh, Math.abs(p.kmh || 0));
    this.yawU += wrap(p.yaw - this.pyaw);
    const hy = this.ctx.player.headYaw ?? p.headYaw; if (typeof hy === 'number') { if (hy > .35) this.look.left = this.t; else if (hy < -.35) this.look.right = this.t; }
    this._stats(p, step, dt); this._signals(p, dt);
    const g = this.ctx.world?.graph, loc = this.loc = g ? g.locate(p.x, p.z, p.yaw, this.lane?.id ?? null, this._lc || (this._lc = {})) : null;
    this.lane = loc ? this.laneObj(loc.lane) : null;
    this.road = this.roadOf(this.lane); this.express = /^motorway/.test(this.road?.cls || '') ? this.road.cls : null;
    this.inJ = !!(this.lane && this.lane.junction != null);
    this._scan(p, dt); this._signPass(p); this._common(p, dt);
    if (this.lane) {
      this._speed(p, dt); this._stopLine(p); this._junction(p, dt); this._laneChange(p, dt); this._way(p, dt); this._lines(p); this._uturn(p); this._zebra(p);
      this._follow(p, dt); this._overtake(p); this._emergency(p, dt); this._stopping(p, dt); this._reverse(p, step);
    }
    this._sidewalk(p, step, dt);
    this.px = p.x; this.pz = p.z; this.pyaw = p.yaw;
  }

  _stats(p, step, dt) { // lifetime distance and time, written every 10 s
    const s = this.st || (this.st = { m: 0, t: 0 }); s.m += step; if (Math.abs(p.speed) > .3) s.t += dt; if ((this.stT = (this.stT || 0) + dt) < 10 || s.m < 1) return;
    this.stT = 0; const o = this.ctx.save?.get?.('stats') || {}; this.ctx.save?.set?.('stats', { ...o, km: (o.km || 0) + s.m / 1000, time: (o.time || 0) + s.t }); s.m = s.t = 0;
  }
  _signals(p, dt) {
    const s = this.sig;
    if (p.signal === 'left') s.left += dt; else { if (s.left > 0) { s.lastL = s.left; s.offL = this.t; } s.left = 0; }
    if (p.signal === 'right') s.right += dt; else { if (s.right > 0) { s.lastR = s.right; s.offR = this.t; } s.right = 0; }
    if (p.signal !== 'left' && p.signal !== 'right') this.tm.forgot = 0;
    else if (p.speed > 4 && !this.inJ && !this.lc && (this.tm.forgot = (this.tm.forgot || 0) + dt) > 25) { this.tm.forgot = 0; this._coach('signal_cancel', 'Your indicator is still on. You are not turning forever.'); }
  }

  // agents: relative pose, braking, leader, hazards
  _scan(p, dt) {
    const tr = this.ctx.traffic; this.near.length = 0; this.leader = null; this.leadGap = 1e9; this.ambul = null;
    if (!tr) return;
    let list = tr.agents;
    if (typeof tr.query === 'function') { const b = this.qbuf || (this.qbuf = []); b.length = 0; const r = tr.query(p.x, p.z, 110, b); list = Array.isArray(r) ? r : b; }
    if (!list) return;
    const v = p.speed;
    for (const a of list) {
      const dx = a.x - p.x, dz = a.z - p.z; if (dx * dx + dz * dz > 12100) continue;
      let k = this.tracks.get(a.id); if (!k) this.tracks.set(a.id, k = { v: a.speed, dec: 0, brk: 0, f: 0, r: 0, hf: 1, hr: 0, new: true, sameT: -99, passR: -99, a });
      k.a = a; k.pf = k.new ? null : k.f; k.f = dx * this.fx + dz * this.fz; k.r = dx * this.rx + dz * this.rz;
      const ax = -Math.sin(a.yaw), az = -Math.cos(a.yaw); k.hf = ax * this.fx + az * this.fz; k.hr = ax * this.rx + az * this.rz;
      k.dec += ((k.v - a.speed) / dt - k.dec) * Math.min(1, dt * 8); k.v = a.speed; k.brk = k.dec > 2.2 ? k.brk + dt : Math.max(0, k.brk - dt); k.new = false; k.t = this.t;
      this.near.push(k);
      const hw = a.hw || .4, hl = a.hl || .9;
      if ((a.kind === 'ambulance' || a.siren) && a.siren !== false && (!this.ambul || k.f > this.ambul.f)) this.ambul = k;
      if (k.f <= 0) continue;
      const gap = k.f - p.hl - hl, lat = Math.abs(k.r), same = this.lane && a.lane === this.lane.id && lat < 2;
      if (k.hf > .7 && a.kind !== 'ped' && (lat < p.hw + hw - .05 || (same && VEH[a.kind])) && gap < this.leadGap) { this.leadGap = gap; this.leader = k; }
      if (lat < p.hw + hw + .6 && v > 1) { const c = v - a.speed * k.hf; if (c > 1 && (gap / c < 3.2 || (a.speed < .5 && gap < v * 3 + 5))) this.hazardT = this.t; }
      if (same && k.f < 45) k.sameT = this.t;
    }
    if ((this.tm.prune = (this.tm.prune || 0) + dt) > 4) { this.tm.prune = 0; for (const [id, k] of this.tracks) if (this.t - k.t > 4) this.tracks.delete(id); }
  }
  get evading() { return this.t - this.hazardT < 2.2 || this.t - this.emergT < 6; }

  // signs passed since the last junction stay in force (P.130/131/125...)
  _signPass(p) {
    for (const s of this.gSign.at(p.x, p.z)) {
      const dx = s.x - p.x, dz = s.z - p.z, f = dx * this.fx + dz * this.fz;
      if (Math.abs(dx * this.rx + dz * this.rz) > 16 || Math.cos(s.yaw - p.yaw) > -.6) continue;
      const o = (s.x - this.px) * this.fx + (s.z - this.pz) * this.fz;
      if ((f <= 0 && o > 0) || (this.sinceSpawn < .5 && f <= 0 && f > -34)) if (!this.passed.some((q) => q.s === s)) this.passed.push({ s, at: this.travel + f });
    }
    if (this.passed.length > 16) this.passed.shift();
  }
  activeSign(re, max = 400) {
    for (let i = this.passed.length - 1; i >= 0; i--) { const q = this.passed[i]; if (/^DP\.13[35]/.test(q.s.code) && !/13[01]/.test(re.source)) return null; if (re.test(q.s.code) && this.travel - q.at < max) return q.s; }
    return null;
  }
  signAhead(re, max = 45) { const p = this.ctx.player.state; let best = null, bd = max; for (const s of this.gSign.at(p.x, p.z)) { if (!re.test(s.code) || Math.cos(s.yaw - p.yaw) > -.6) continue; const dx = s.x - p.x, dz = s.z - p.z, f = dx * this.fx + dz * this.fz; if (f > -2 && f < bd && Math.abs(dx * this.rx + dz * this.rz) < 16) { bd = f; best = s; } } return best; }

  _common(p, dt) {
    const v = Math.abs(p.speed);
    if (this._timer('belt', !p.seatbelt && v > 1.4, dt) > 3) { this.tm.belt = 0; if (this.report('no_seatbelt', `Driving at ${m0(p.kmh)} km/h without a seat belt.`)) this._coach('seatbelt', 'Seat belt. Before anything else.'); }
    const h = this.hour, dark = h >= 18 || h < 6, rain = this.wet > .55 && (this.ctx.env?.weather || this.ctx.settings?.get?.('weather')) === 'rain';
    if (this._timer('dark', (dark || rain) && !p.lowBeam && !p.highBeam && v > 2, dt) > 6) { this.tm.dark = 0; if (this.report('no_lights', dark ? 'Headlights are required from 18:00 to 06:00.' : 'Rain cuts visibility, so headlights are required.')) this._coach('lights', 'It is dark. Headlights would be a nice touch.'); }
    const urban = (p.highBeam && dark) || (p.horn && !this.wasHorn) ? this._urban(p) : true; let meet = false;
    if (p.highBeam && !urban && dark) for (const k of this.near) if (k.f > 0 && k.f < 100 && k.hf < -.7 && Math.abs(k.r) < 14) { meet = true; break; }
    if (this._timer('high', p.highBeam && !p.flash && dark && (urban || meet) && v > 1, dt) > 3) { this.tm.high = 0; if (this.report('high_beam_urban', meet ? 'High beam kept on while meeting oncoming traffic.' : 'High beam on a lit city street. Use low beam (đèn chiếu gần).')) this._coach('high_beam', 'Dip your headlights. You are blinding everyone.'); }
    if (p.horn && !this.wasHorn && (h >= 22 || h < 5) && urban && this.report('horn_night', 'Horn used between 22:00 and 05:00 in a populated area.')) this._coach('horn_night', 'No horn in built-up areas between ten at night and five in the morning.');
    this.wasHorn = p.horn;
    const c = this.crashAt; if (c) { if (v < .3) c.stop += dt; if (c.stop > 1.5) this.crashAt = null; else if (Math.hypot(p.x - c.x, p.z - c.z) > 70 && this.t - c.t > 5) { this.crashAt = null; this.report('hit_and_run', 'You drove on after hitting ' + c.who + '. Stop, stay at the scene, help the injured and call 115 / 113.'); } }
  }
  _urban(p) { if (this.express) return false; const z = this.ctx.world?.graph?.zoneAt?.(p.x, p.z, this._zn || (this._zn = {})); if (z && typeof z === 'object') return z.urban !== false; return typeof z === 'string' ? !/rural|express/.test(z) : true; }

  _speed(p, dt) {
    const s = this.sp;
    // junction connectors carry a design speed, not a limit: keep the last road limit
    if (!this.inJ) { const lim = this.ctx.world.graph.speedLimitAt?.(this.lane.id, this.loc.s) ?? this.lane.speed; if (lim > 0) { if (this.limit != null && lim < this.limit) s.grace = 3.5; this.limit = lim; } }
    if (s.grace > 0) s.grace -= dt;
    if (!this.limit) return;
    const over = Math.abs(p.kmh) - this.limit;
    if (over >= 5 && s.grace <= 0 && p.speed > 0) { s.t += dt; s.out = 0; s.peak = Math.max(s.peak, over); }
    else if (over < 3 && (s.out += dt) > 1) { s.t = 0; s.peak = 0; s.tier = null; }
    if (this._timer('near', over > 1.5 && over < 5, dt) > 4) { this.tm.near = -30; this._coach('speed', 'Speed limit. It is a limit, not a starting bid.', 60); }
    if (s.t < 2) return;
    const code = speedingCode(s.peak);
    if (!s.tier) { if (s.t < 4 && s.peak - over < .1 && p.ax > .4) return; } // still accelerating: wait for the real peak
    else if (!((code !== s.tier && s.t > s.again) || s.t > s.next)) return;
    s.tier = code; s.again = s.t + 4; s.next = s.t + 45;
    const sign = this._limitSign(), why = `${m0(this.limit + s.peak)} in a ${this.limit} zone` + (sign ? ' (P.127 sign).' : this.express ? ' (expressway).' : this._urban(p) ? ' (built-up area).' : '.');
    if (this.report(code, why, { sign: sign ? 'P.127' : null, cool: 3 })) this._coach('speed', 'Speed limit. It is a limit, not a starting bid.', 20);
  }
  _limitSign() { for (let i = this.passed.length - 1; i >= 0; i--) { const q = this.passed[i].s; if (/^P\.127/.test(q.code) && +q.value === this.limit) return q; } return null; }

  // ---------- red / yellow / stop line ----------
  colours(l) { // approach lane -> colour of its group, else its connectors' groups ('mixed' when they differ)
    const S = this.ctx.signals; if (!S || !l) return null;
    if (l.group != null) { const s = S.state(l.group); return s && !s.none ? s.color : null; }
    let c = null; for (const id of l.next || []) { const q = this.laneObj(id); if (q?.group == null) continue; const s = S.state(q.group); if (!s || s.none) continue; if (c && c !== s.color) return 'mixed'; c = s.color; }
    return c;
  }
  _stopLine(p) {
    const L = this.lane;
    if (!this.inJ && L.stop && !this.loc.wrongWay) { if (this.app !== L) { this.app = L; this.appCol = null; this.bumpCol = null; this.stopMin = 99; this.redCross = null; } }
    else if (!this.inJ && this.app !== L) { this.app = null; this.redCross = null; this.toStop = null; }
    const A = this.app; if (!A) return;
    const st = A.stop, mx = (st[0] + st[2]) / 2, mz = (st[1] + st[3]) / 2; let e = this.appDir; if (!e || e.lane !== A) { e = this.appDir = laneAt(A, project(A, mx, mz).s, {}); e.lane = A; }
    const wb = (p.wheelbase || 2.6) / 2, D = (x, z, fx, fz, o) => (mx - x - fx * o) * e.fx + (mz - z - fz * o) * e.fz, ofx = -Math.sin(this.pyaw), ofz = -Math.cos(this.pyaw);
    const axle = D(p.x, p.z, this.fx, this.fz, wb), axle0 = D(this.px, this.pz, ofx, ofz, wb), bump = D(p.x, p.z, this.fx, this.fz, p.hl), bump0 = D(this.px, this.pz, ofx, ofz, p.hl);
    this.toStop = bump;
    const col = this.colours(A);
    if (col !== this.appCol) { // colour change (or first sight): could the driver still stop comfortably?
      if (col === 'yellow') { const v = Math.max(0, p.speed); this.canStop = bump > v * .9 + v * v / (2 * (3.2 - this.wet)) + .5; this.yellowAt = { d: bump, v: p.kmh }; }
      this.appCol = col;
    }
    if (bump < 12 && bump > -.8) this.stopMin = Math.min(this.stopMin, Math.abs(p.speed));
    if (bump0 > 0 && bump <= 0) this.bumpCol = col === 'yellow' && !this.canStop ? null : col;
    // the law has no "too close to stop" exception; we do not fine what physics made impossible, but we say so
    if (bump0 > 0 && bump <= 0 && col === 'yellow' && !this.canStop) this._coach('yellow_close', 'By law yellow means stop. You were too close this time: ease off when a green is about to run out.');
    if (axle0 > 0 && axle <= 0 && p.speed > .1) {
      if (col === 'red') this.redCross = { lane: A, done: false };
      else if (col === 'yellow' && this.canStop) { this.report('yellow_light', `Yellow came on with ${m0(this.yellowAt.d)} m to go at ${m0(this.yellowAt.v)} km/h: enough room to stop.`); this._coach('yellow', 'Yellow means stop before the line. You may carry on only if you are already on it or past it.'); }
      else if (col === 'mixed') { this.J2 = {}; for (const id of A.next || []) { const q = this.laneObj(id); if (q?.group != null) this.J2[q.turn || 'through'] = this.ctx.signals.state(q.group)?.color; } }
      const sg = !col && this.signAhead(/122/, 12); if (sg && this.stopMin > .5) this.report('stop_line', `STOP sign (${sg.code}): a full stop is required. Your lowest speed was ${m0(this.stopMin * 3.6)} km/h.`, { sign: sg.code });
    }
    const R = this.redCross;
    if (R && !R.done && axle < -1.3 && p.speed > .3 && this.colours(R.lane) === 'red') { R.done = true; if (this.report('red_light', `Crossed the stop line on red at ${m0(p.kmh)} km/h.`)) this._coach('red', 'That light was red. It is rarely a suggestion.'); }
    const rest = Math.abs(p.speed) < .15 && (p.stoppedFor ?? 1) > .6;
    // stopped with the nose over the line, only if the light already said stop when it crossed
    if (rest && col === 'red' && bump < -.35 && bump > -5 && (this.bumpCol === 'red' || this.bumpCol === 'yellow') && !R?.done && this.overDone !== A) { this.overDone = A; if (this.report('stop_line', `Front bumper is ${(-bump).toFixed(1)} m past the stop line.`)) this._coach('stop_line', 'Stop behind the line, not on it, and certainly not past it.'); }
    if (rest && col === 'red' && bump >= 0 && bump < 3 && this.cleanStop !== A && this.leadGap > 4) { this.cleanStop = A; this._praise(`Clean stop, ${bump.toFixed(1)} m before the line`, 10, 'Dừng đúng vạch'); }
    if (p.speed > 3) this.cleanStop = this.overDone = null;
  }

  // ---------- junctions ----------
  _junction(p, dt) {
    const L = this.lane, bus = this.ctx.bus;
    if (this.inJ && !this.J) {
      this.J = { id: L.junction, j: this.juncs.get(L.junction), yaw: this.yawU, t: this.t, app: this.roadLane, turnAt: null, waited: this.tm.waited > this.t, bad: false, rb: false, travel: this.travel, evade: false, y: new Set(), yp: new Set(), seen: new Set(), block: 0, blocked: false };
      for (const k of this.near) { k.v0 = k.v; k.f0 = k.f; k.r0 = k.r; k.done = false; k.wait0 = k.v < 1.5; }
      bus?.emit('junction:enter', { id: L.junction, via: L.id, signalState: this.colours(this.roadLane) });
    }
    const J = this.J;
    if (!J) { // giving way at the line of an unsignalled junction
      if (this.toStop != null && this.toStop < 10 && p.speed < 1.2 && !this.colours(this.app)) for (const k of this.near) if (k.v > 2.5 && Math.abs(k.hf) < .75 && k.f > -2 && k.f < 18 && Math.abs(k.r) < 22 && k.a.kind !== 'ped') { this.tm.waited = this.t + 12; break; }
      return;
    }
    if (this.inJ && (L.roundabout || this.juncs.get(L.junction)?.roundabout)) J.rb = true;
    const dy = this.yawU - J.yaw;
    if (this.evading) J.evade = true;
    if (!J.turnAt && Math.abs(dy) > .2) J.turnAt = { left: this.signalFor('left'), right: this.signalFor('right') };
    if (this.inJ) this._conflicts(p, J, L);
    if (this.inJ && !J.rb && Math.abs(p.speed) < .2 && this.leader && this.leadGap < 6 && this.leader.v < .5) { // queue ahead did not clear
      J.block += dt; if (J.block > 5 && !J.blocked && this.travel - J.travel > 2.5) { J.blocked = true; if (this.report('blocked_junction', 'You entered without room to leave and are now standing in the junction.')) this._coach('junction_block', 'Do not enter the junction unless you can leave it.'); }
    }
    if (!this.inJ && L.road != null && this.travel - J.travel > 2) { this._leaveJunction(p, J, dy); this.J = null; this.jn = (this.jn || 0) + 1; this.tm.waited = 0; this.passed.length = 0; }
  }
  _leaveJunction(p, J, dy) {
    const ex = this.lane, A = J.app, deg = Math.abs(dy), turn = deg < .6 ? 'through' : deg > 2.3 ? 'uturn' : dy > 0 ? 'left' : 'right';
    this.ctx.bus?.emit('junction:exit', { id: J.id, via: ex.id, turn, roundabout: J.rb });
    if (this.J2) { const c = this.J2[turn]; this.J2 = null; if (c === 'red') this.report('red_light', `The light for ${turn === 'through' ? 'going straight' : 'turning ' + turn} was red when you crossed the line.`); }
    if (J.waited && !J.bad) this._praise('Good yielding', 15, 'Nhường đường đúng luật');
    if (J.rb) { if (deg > .25 && this.signalFor('right') < .5) this._toast('Leaving a roundabout: indicate right before your exit.'); return; }
    if (turn === 'through' || turn === 'uturn' || !A) return; // U-turns are judged by _uturn
    const conn = (A.next || []).map((id) => this.laneObj(id)).filter(Boolean), via = conn.find((c) => (c.next || []).includes(ex.id));
    if (via && via.turn === 'through') return; // the main road itself bends here
    const on = J.turnAt ? J.turnAt[turn] : this.signalFor(turn);
    if (on < 1.5) { if ((!J.evade || on === 0) && this.report('turn_no_signal', on < .3 ? `Turned ${turn} without the ${turn} indicator.` : `The ${turn} indicator was on for only ${on.toFixed(1)} s before turning. Give others 3 s.`)) this._coach('signal', 'The indicator is the stalk. It works much better when used.'); }
    else if (on < 2.5) this._coach('blinker_first', 'Signal early. Surprises are for birthdays.', 60);
    else if (this.lookedAt(turn, this.t - J.t + 6)) this._praise('Mirror, signal, manoeuvre', 15, 'Quan sát, xi nhan, rồi mới rẽ');
    // was this turn allowed, and from this lane?
    const has = (l) => (l?.next || []).some((id) => this.laneObj(id)?.turn === turn), sg = this.passedTurnSign(turn);
    if (sg) this.report('illegal_turn', `${sg.code}: no ${turn} turn here.`, { sign: sg.code });
    else if (conn.some((c) => c.turn) && !has(A)) {
      let sib = false; for (const d of ['left', 'right']) for (let k = this.laneObj(A[d]), n = 0; k && n++ < 6; k = this.laneObj(k[d])) sib = sib || has(k);
      if (sib) this.report('wrong_lane', `Turned ${turn} from a lane marked for ${(A.arrows || conn.map((c) => c.turn)).join(' / ')}. Move across before the solid line.`);
      else this.report('illegal_turn', `No ${turn} turn is permitted at this junction.`);
    }
  }
  passedTurnSign(turn) { const re = turn === 'left' ? /^P\.(123a|124c|103c)$/ : /^P\.(123b|124d|103b)$/; for (const q of this.passed) if (re.test(q.s.code) && this.travel - q.at < 90) return q.s; return null; }

  /** did somebody with priority have to brake for us? */
  _conflicts(p, J, L) {
    if (L.yields?.length && !J.seen.has(L.id)) { J.seen.add(L.id); for (const id of L.yields) { J.y.add(id); for (const b of this.laneObj(id)?.prev || []) J.yp.add(b); } }
    if (J.bad) return; // one junction, one verdict
    const dy = this.yawU - J.yaw;
    for (const k of this.near) {
      const a = k.a; if (k.done || a.kind === 'ped' || k.v0 == null) continue;
      const isY = J.y.has(a.lane), isP = !isY && J.yp.has(a.lane), D = Math.hypot(k.f, k.r);
      if ((isY || isP) && Math.abs(p.speed) < 1.2 && k.v > 2 && D < 22) J.waited = true; // we stand, they pass: that is yielding
      const hook = !isY && dy < -.12 && k.f0 < 2 && k.f0 > -14 && k.r0 > .6 && k.r0 < 5 && k.hf > .3 && D < 7; // right turn across bikes on our inside
      if (!(isY || isP || hook) || k.wait0 || D > 16) continue;
      if (J.rb && !hook && this.t - J.t > 6) continue; // giving way is about the entry; by now we are part of the circle
      if (isP) { const q = this.laneObj(a.lane), c = this.colours(q); if (c && c !== 'green') continue; if (a.s != null && geoOf(q).len - a.s > 18) continue; }
      if (k.hf > .8 && !hook) continue; // same direction as us now
      const ax = -Math.sin(a.yaw), az = -Math.cos(a.yaw), pf = (p.x - a.x) * ax + (p.z - a.z) * az, pl = Math.abs((p.x - a.x) * -az + (p.z - a.z) * ax);
      if (pf < 0 || pl > 5.5) continue; // we are not in its way
      const forced = (k.brk > .25 && k.v < k.v0 * .75) || (k.v0 > 3 && k.v < k.v0 * .45);
      if (!forced || (Math.abs(p.speed) < .4 && this.travel - J.travel < 1) || this._blockedByOther(k, pf, ax, az)) continue;
      k.done = true; J.bad = true; const who = a.kind === 'moto' ? 'a motorbike' : a.kind === 'bicycle' ? 'a cyclist' : 'a ' + a.kind, ctl = J.j?.control;
      if (hook) this.report('no_yield_right', `Right turn across ${who} going straight on your inside: it had to brake. Check the right mirror and blind spot.`);
      else if (J.rb) this.report('no_yield_roundabout', `You entered in front of ${who} already on the roundabout, from your left, and forced it to brake.`);
      else if (k.hf < -.5 || ctl === 'signal') this.report('no_yield_right', `Turning, you must give way to oncoming traffic. ${cap(who)} had to brake.`);
      else if (ctl === 'equal') { this.report('no_yield_right', `Junction with no signs or lights: ${who} from your right had priority and had to brake.`); this._coach('right_rule', 'No signs, no lights: give way to the vehicle from your right.'); }
      else { this.report('no_yield_priority', `${cap(who)} on the priority road (đường ưu tiên) had to brake for you.`); this._coach('priority', 'You are joining a priority road. Wait your turn.'); }
      break;
    }
  }
  _blockedByOther(k, pf, ax, az) { const a = k.a; for (const o of this.near) { if (o === k) continue; const dx = o.a.x - a.x, dz = o.a.z - a.z, f = dx * ax + dz * az; if (f > 0 && f < Math.min(pf, 12) - .5 && Math.abs(dx * -az + dz * ax) < (a.hw || .4) + (o.a.hw || .4) + .3 && o.v < k.v0 * .8) return true; } return false; }

  // ---------- lanes ----------
  sideOf(a, b) { for (const d of ['left', 'right']) for (let k = this.laneObj(a[d]), n = 0; k && n++ < 7; k = this.laneObj(k[d])) if (k === b) return d; return null; }
  _laneChange(p, dt) {
    const L = this.lane, R = this.roadLane; if (this.inJ) { this.lc = null; return; }
    if (this.loc.wrongWay) return;
    if (R && L !== R && !this.lc) {
      let d = this.sideOf(R, L); if (!d) for (const n of R.next || []) { const q = this.laneObj(n); if (q && q !== L && q.junction == null) d = d || this.sideOf(q, L); }
      if (d) this.lc = { from: R, d, on: this.signalFor(d), t: 0, evade: this.evading, look: this.lookedAt(d, 7) };
    }
    const c = this.lc;
    if (!c) this.roadLane = L;
    else if (L === c.from) this.lc = null;
    else {
      c.t += dt; c.evade = c.evade || this.evading;
      if (c.t > 1 || (c.t > .3 && L.width / 2 - Math.abs(this.loc.lateral || 0) > .5)) {
        this.lc = null; this.roadLane = L; this.ctx.bus?.emit('lane:change', { from: c.from.id, to: L.id, dir: c.d, signalled: c.on >= 1.5, looked: c.look });
        if (c.on < 1.5) {
          if (c.evade) this._toast('Fair swerve. When there is time, signal first.');
          else if (this.report('lane_change_no_signal', c.on < .3 ? `Moved into the ${c.d} lane without the ${c.d} indicator.` : `The ${c.d} indicator was on for only ${c.on.toFixed(1)} s. Give others 3 s.`)) this._coach('mirror', 'Mirror, signal, shoulder check. In that order, ideally before the turn.');
        } else if (c.on < 2.5) this._coach('blinker_first', 'Signal early. Surprises are for birthdays.', 60);
        else if (c.look) this._praise('Mirror, signal, manoeuvre', 15, 'Quan sát, xi nhan, chuyển làn');
        for (const k of this.near) if (k.f < 0 && k.f > -14 && Math.abs(k.r) < 1.6 && k.brk > .3) { this._toast('You cut in: the vehicle behind had to brake.', 'bad'); break; }
      }
    }
    const turning = p.signal === 'right' && this._toJunction() < 60, gone = L.kind === 'moto' && p.speed > 1 && !this.evading && !turning; // motorbike-only lane
    if (this._timer('moto', gone, dt) > 2.5) { this.tm.moto = 0; if (this.report('moto_lane', 'This lane is reserved for motorbikes (R.412 lane signs).', { sign: 'R.412' })) this._coach('moto_lane', 'That is the motorbike lane. You are not a motorbike.'); }
    const sh = this.express && (L.kind === 'shoulder' || (!L.right && (this.loc.lateral || 0) > L.width / 2 + .4)) && p.speed > 4 && !this.evading;
    if (this._timer('shoulder', sh, dt) > 2.5) { this.tm.shoulder = 0; this.report('hard_shoulder', 'The emergency lane (làn dừng khẩn cấp) is for breakdowns only.'); }
    if (this._timer('slow', this.express === 'motorway' && p.speed > 1 && p.kmh < 57 && (!this.leader || this.leadGap > 60) && this.sinceSpawn > 400, dt) > 10) { this.tm.slow = 0; if (this.report('too_slow', `${m0(p.kmh)} km/h on an expressway with a 60 km/h minimum.`)) this._coach('slow', 'A bit slow. The scooters are starting to form opinions.'); }
  }
  _walk(dir) { const L = this.lane; if (!L || L.junction != null) return 0; let d = dir > 0 ? geoOf(L).len - (this.loc.s || 0) : this.loc.s || 0, l = L; for (let i = 0; i < 4 && d < 120; i++) { const n = this.laneObj((dir > 0 ? l.next : l.prev)?.[0]); if (!n) return 1e3; if (n.junction != null) return d; d += geoOf(n).len; l = n; } return d; }
  _toJunction() { return this._walk(1); }

  _way(p) {
    if (!this.loc.wrongWay || this.inJ || p.speed < 1.2) { this.tm.wrong = 0; this.wrongS = this.travel; return; }
    const one = this.road?.oneway || this.road?.divided; let over = false;
    if (!one) for (const k of this.near) if (k.hf > .7 && k.r > .5 && k.r < 6 && k.f > -10 && k.f < 18) { this.passT = this.t; break; }
    over = this.t - (this.passT ?? -99) < 3.5; this.tm.wrong = (this.tm.wrong || 0) + this.dt; this.wrongS ??= this.travel;
    if (this.evading && !one) return;
    if (this.tm.wrong > (one ? 1.2 : over ? 9 : 2.8) && this.travel - this.wrongS > 5) {
      let s = null; for (const q of this.passed) if (/^P\.(101|102|103a)$/.test(q.s.code) && this.travel - q.at < 60) s = q.s;
      if (s) { if (this.report('no_entry', `You drove past a ${s.code} sign into a road you may not enter.`, { sign: s.code, cool: 20 })) { this.cool.set('wrong_way', this.t + 20); this._coach('no_entry', 'No entry. That red circle meant it.'); } }
      else if (this.report('wrong_way', one ? `Against the flow on ${this.road?.name || 'a one-way carriageway'}.` : 'Driving on the left half of a two-way road. Vietnam drives on the right.')) this._coach('wrong_way', 'Wrong way. The oncoming traffic would like a word.');
    }
  }

  _lines(p) {
    if (this.inJ || Math.abs(p.speed) < .5) return;
    const near = this.gMark.at(p.x, p.z); if (!near.length) return;
    const wb = (p.wheelbase || 2.6) / 2, hw = p.hw - .08, ofx = -Math.sin(this.pyaw), ofz = -Math.cos(this.pyaw), orx = -ofz, orz = ofx;
    for (let i = 0; i < 4; i++) {
      const a = i < 2 ? wb : -wb, b = i & 1 ? hw : -hw, x = p.x + this.fx * a + this.rx * b, z = p.z + this.fz * a + this.rz * b, ox = this.px + ofx * a + orx * b, oz = this.pz + ofz * a + orz * b;
      for (const m of near) if (segCross(ox, oz, x, z, m.ax, m.az, m.bx, m.bz)) {
        if ((m.type === '1.4' || m.type === '2.3') && !this._solidFrom(m, ox, oz)) continue;
        if (this.evading) { if ((this.cool.get('evadeLine') ?? -1e9) < this.t) this._toast('Crossed a solid line to avoid a hazard. Fair enough, get back when clear.'); this.cool.set('evadeLine', this.t + 20); this.cool.set('solid_line', this.t + 5); return; }
        const y = m.type[0] === '1';
        if (this.report('solid_line', y ? `Solid yellow line (vạch ${m.type}) separates opposite directions. Do not cross or straddle it.` : `Solid white line (vạch ${m.type}): no lane change here.`)) this._coach(y ? 'yellow_line' : 'solid_line', y ? 'Yellow lines separate opposite directions. Stay on your side.' : 'Solid line. No crossing it, however tempting the other lane looks.');
        return;
      }
    }
  }
  /** combined lines: crossing is only banned from the solid side (map may give solidSide 'left'|'right' of the line direction) */
  _solidFrom(m, x, z) { return !!m.side && ((x - m.ax) * -(m.bz - m.az) + (z - m.az) * (m.bx - m.ax) > 0 ? 'right' : 'left') === m.side; }

  _uturn(p) {
    if (this.travel - this.trailS >= 1) {
      this.trailS = this.travel; const q = this.trail.length >= 60 ? this.trail.shift() : {};
      q.x = p.x; q.z = p.z; q.y = this.yawU; q.t = this.t; q.s = this.travel; q.road = this.lane.road != null && !this.loc.wrongWay ? this.road : null; q.dir = this.lane.dir; q.jn = this.jn || 0; q.rb = !!this.J?.rb; q.L = this.signalFor('left'); q.look = this.lookedAt('left', 8); this.trail.push(q);
    }
    if (this.travel < this.uCool || this.inJ || this.loc.wrongWay || !this.road) return;
    let hit = null;
    for (let i = this.trail.length - 1; i >= 0; i--) { const q = this.trail[i]; if (q.rb || this.t - q.t > 90) return; if (this.yawU - q.y > 2.6 && q.road && (q.road === this.road ? q.dir !== this.lane.dir : q.road.name && q.road.name === this.road.name && q.jn !== (this.jn || 0) && Math.hypot(q.x - p.x, q.z - p.z) < 32)) { hit = q; break; } }
    if (!hit) return;
    this.uCool = this.travel + 45; let L = 0, look = false, a = hit; for (const q of this.trail) if (q.s >= hit.s - 1 && Math.abs(q.y - hit.y) < .5) { if (q.L > L) L = q.L; look = look || q.look; a = q; }
    let why = null, sign = null;
    for (const s of this.gSign.at(a.x, a.z)) if (/^P\.124/.test(s.code) && Math.cos(s.yaw - (p.yaw + Math.PI)) < -.6 && Math.hypot(s.x - a.x, s.z - a.z) < 45) { why = `${s.code}: no U-turn (Cấm quay đầu xe).`; sign = s.code; }
    if (!why) for (const c of this.gCross.at((a.x + p.x) / 2, (a.z + p.z) / 2)) for (const q of this.trail) if (q.s >= hit.s && Math.abs(q.y - hit.y) > .8 && Math.abs(q.y - hit.y) < 2.4 && inPoly(c.poly, q.x, q.z)) { why = 'U-turns are banned on a pedestrian crossing.'; break; }
    if (!why && (hit.road.bridge || this.road.bridge)) why = 'U-turns are banned on bridges.';
    if (!why && this.express) why = 'U-turns are banned on expressways.';
    this.ctx.bus?.emit('uturn', { legal: !why, signalled: L >= 1.5, x: p.x, z: p.z });
    if (why) { if (this.report('illegal_uturn', why, { sign })) this._coach('no_uturn', 'No U-turn here. Find a legal one.'); }
    else if (L < 1.5) this.report('turn_no_signal', L < .3 ? 'U-turn without the left indicator.' : `Left indicator on for only ${L.toFixed(1)} s before the U-turn.`);
    else if (look && L > 2.5) this._praise('Tidy U-turn', 15, 'Quay đầu đúng cách');
  }

  // ---------- pedestrians ----------
  _zebra(p) {
    const x = p.x + this.fx * p.hl, z = p.z + this.fz * p.hl; let on = false;
    for (const c of this.gCross.at(x, z)) {
      const d = polyDist(c.poly, x, z); if (d > 12) continue;
      const inside = d < .4; if (inside) on = true;
      let conf = null; for (const k of this.near) if (k.a.kind === 'ped' && k.f > p.hl - .5 && k.f < 16 && this._pedConflict(k, p, c)) { conf = k; break; }
      if (!conf) { if (inside && this.zebraC === c && this.t - this.zebraWait < 8 && p.speed > .5) { this.zebraWait = -99; this._praise('You let them cross', 15, 'Nhường đường cho người đi bộ'); } continue; }
      if (d > .3 && p.speed < 1.3) { this.zebraWait = this.t; this.zebraC = c; }
      if (inside && this.zebraDone !== c && p.speed > 1.4) { this.zebraDone = c; if (this.report('no_yield_ped', `A pedestrian was on the crossing ${Math.max(.3, Math.abs(conf.r) - p.hw).toFixed(1)} m from your path and you drove on at ${m0(p.kmh)} km/h.`)) this._coach('ped', 'Pedestrian crossing. They go first. Yes, even that one.'); }
    }
    if (!on) this.zebraDone = null;
  }
  _pedConflict(k, p, c) {
    if (polyDist(c.poly, k.a.x, k.a.z) > .6) return false;
    const lat = Math.abs(k.r) - p.hw, toward = k.r * k.hr < 0 && k.v > .3;
    return lat < .5 || (toward && lat < 3.2 && lat / Math.max(.5, k.v) < 2.6);
  }

  // ---------- following & overtaking ----------
  _follow(p, dt) {
    const k = this.leader; if (!k || p.speed < 6) { this.tm.tail = 0; return; }
    if (this.leadId !== k.a.id) { this.leadId = k.a.id; this.leadT = this.t; }
    const need = followingDistance(p.kmh, this.law?.speedRules?.followingDistance?.dry), wet = this.wet > .5 ? 1.25 : 1, big = VEH[k.a.kind], gap = this.leadGap; let bad;
    if (need) bad = big && gap < need * .8 * wet; else bad = gap / p.speed < (big ? .6 : .45) * wet;
    if (this.t - this.leadT < 6 || k.v < p.speed - 4) bad = false; // somebody just cut in, or we are closing on a queue
    if (this._timer('tail', bad && p.brake < .1, dt) > 4) {
      this.tm.tail = 0;
      if (this.report('tailgating', need ? `${m0(gap)} m behind at ${m0(p.kmh)} km/h. The minimum is ${need} m${wet > 1 ? ', and more in the rain' : ''}.` : `Only ${Math.max(0, gap).toFixed(1)} m (${Math.max(0, gap / p.speed).toFixed(1)} s) behind at ${m0(p.kmh)} km/h. You could not stop in time.`)) this._coach('tailgate', 'Too close. Leave a gap big enough for your reaction time.');
    }
  }
  _overtake(p) {
    for (const k of this.near) {
      if (k.pf != null && VEH[k.a.kind] && k.hf > .8 && k.v > 2.8 && k.pf > 0 && k.f <= 0 && Math.abs(k.r) < 6 && p.speed > k.v) {
        const from = this.t - k.sameT < 20;
        if (k.r < 0) { if (from && k.a.signal !== 'left') k.passR = this.t; }
        else if (from || this.loc.wrongWay) {
          const s = this.activeSign(/^P\.125/); let why = null;
          if (s) why = 'Overtaking inside a P.125 no-overtaking zone.'; else if (this.inJ && !this.J?.rb) why = 'Overtaking inside a junction.'; else if (this.signAhead(/^W\.21[01]/, 30)) why = 'Overtaking at a level crossing.'; else if (this.loc.wrongWay && this.road?.bridge) why = 'Overtaking on a narrow bridge.';
          else for (const c of this.gCross.at(p.x, p.z)) if (polyDist(c.poly, p.x, p.z) < 3) { why = 'Overtaking at a pedestrian crossing.'; break; }
          this.ctx.bus?.emit('overtake', { id: k.a.id, legal: !why, signalled: this.sig.left > 0 || this.t - this.sig.offL < 14, side: 'left' });
          if (why && this.report('overtake_prohibited', why, { sign: s ? 'P.125' : null })) this._coach('overtake', 'Overtake on the left, and only when it is actually clear.');
        }
      }
      if (this.t - k.passR < 12 && k.f < 0 && !this.inJ && (k.a.lane === this.lane.id || Math.abs(k.r) < 1)) { k.passR = -99; if (this.report('overtake_right', `You passed the ${k.a.kind} on its right and pulled back in front. Overtake on the left.`)) this._coach('overtake', 'Overtake on the left, and only when it is actually clear.'); }
    }
  }

  // ---------- emergency vehicles ----------
  _emergency(p, dt) {
    const k = this.ambul; if (!k) return;
    let E = this.amb; if (!E || E.id !== k.a.id) E = this.amb = { id: k.a.id, t: 0, ok: false, done: false, warned: false, praised: false };
    if (k.f < 2 && k.hf > .5 && Math.hypot(k.f, k.r) < 60) {
      this.emergT = this.t; const lat = this.loc.lateral || 0, n = this.laneObj(this.lane.right), edge = !n || n.kind === 'moto';
      if (!E.warned) { E.warned = true; this._coach('ambulance', 'Ambulance behind you. Move right and let it through.', 40); }
      const aside = (edge && lat > .25) || Math.abs(k.r) > 2.6 || this.inJ; if (aside) E.ok = true;
      const boxed = p.speed < 1 && this.leadGap < 6; // standing in a queue: nowhere to go
      E.t = !aside && !boxed && k.f > -28 && k.f < 0 ? E.t + dt : Math.max(0, E.t - dt * .5);
      if (E.t > 7 && !E.done) { E.done = true; this.report('no_yield_emergency', `An ambulance with its siren on was stuck behind you for ${m0(E.t)} s. Slow down, move right, let it pass.`); }
    } else if (k.f > 6 && E.warned && E.ok && !E.done && !E.praised) { E.praised = true; this._praise('You let the ambulance through', 25, 'Nhường đường cho xe ưu tiên'); }
  }

  // ---------- stopping, parking, reversing ----------
  /** metres from the right-hand wheels to the kerb (surface probe, else lane widths) */
  kerbGap(p = this.ctx.player?.state) {
    const w = this.ctx.world; if (!p || !w) return null; const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw), hw = p.hw - .1, wb = (p.wheelbase || 2.6) / 2; let worst = -1;
    if (w.surface) for (let a = wb, i = 0; i < 2; i++, a = -wb) for (let d = -.3; d <= 5; d += .05) { const s = w.surface(p.x - sy * a + cy * (hw + d), p.z - cy * a - sy * (hw + d)); if (s === 'sidewalk' || s === 'grass') { worst = Math.max(worst, d, 0); break; } }
    if (worst >= 0) return worst;
    const l = this.loc && this.lane; if (!l || l.junction != null) return null;
    let r = l.width / 2 - (this.loc.lateral || 0) - hw; for (let k = this.laneObj(l.right), n = 0; k && n++ < 6; k = this.laneObj(k.right)) r += k.width; return Math.max(0, r);
  }
  /** why may the car not stand here? {code, why, sign} or null */
  stopProblem(parked = false, p = this.ctx.player?.state) {
    const c = (code, why, sign) => ({ code, why, sign }), code = parked ? 'illegal_park' : 'illegal_stop'; if (!this.lane) return null;
    if (this.express) return c('expressway_stop', 'Stopping on an expressway is only for emergencies, in the emergency lane with hazards on.');
    if (this.inJ) return c(code, 'You are inside a junction.');
    const s0 = this.activeSign(/^P\.130/, 250), s1 = parked && this.activeSign(/^P\.131/, 250);
    if (s0) return c(code, 'P.130: no stopping or parking until the next junction.', 'P.130'); if (s1) return c(code, `${s1.code}: no parking until the next junction.`, s1.code);
    if (this.road?.bridge) return c(code, 'No stopping on bridges.');
    for (const k of this.gCross.at(p.x, p.z)) for (let i = -1; i < 2; i++) if (polyDist(k.poly, p.x + this.fx * p.hl * i, p.z + this.fz * p.hl * i) < .3) return c(code, 'You are standing on a pedestrian crossing.');
    const d = Math.min(this._walk(1), this._walk(-1)) - p.hl; if (d < 5) return c(code, `Only ${m0(d)} m from the junction. The law asks for 5 m.`);
    for (const b of this.gBus.at(p.x, p.z)) if (Math.hypot(b.x - p.x, b.z - p.z) < 14) return c(code, 'This is a bus stop.');
    if (this.loc.wrongWay) return c(code, 'Stop on the right-hand side, facing with the traffic.');
    const r = this.laneObj(this.lane.right); if ((r && r.kind !== 'moto') || (this.kerbGap(p) ?? 0) > 1.6) return c(code, 'You are standing out in the carriageway. Pull over to the right kerb.');
    return null;
  }
  _stopping(p, dt) {
    if (Math.abs(p.speed) > .15) { this.tm.still = 0; this.stopSaid = 0; return; }
    if (this.hold || this.sinceSpawn < 6 || this.crashAt) return;
    const col = this.app ? this.appCol : null, stopD = this.app ? this.toStop : Math.max(0, this._walk(1) - p.hl); let wait = false; // (roundabout and side-road entries have no painted stop line)
    for (const k of this.near) if ((k.a.kind === 'ped' && k.f > 0 && k.f < 12 && Math.abs(k.r) < 4) || (k.f > 0 && k.f < 25 && Math.abs(k.hf) < .8 && k.v > .4 && (this.inJ || stopD < 15)) || (k.f > 0 && k.f < p.hl + 5 && Math.abs(k.r) < p.hw + .9)) /* crossing traffic, or something standing right in front of us */ { wait = true; break; }
    if (wait || (this.leader && this.leadGap < 12) || col === 'red' || col === 'yellow' || (stopD < 12 && !col && (this.tm.still || 0) < 25 && p.engineOn) || this.t - this.emergT < 4 || this.J?.blocked || (this.express && p.signal === 'hazard' && this.lane.kind === 'shoulder')) { this.tm.still = Math.max(0, (this.tm.still || 0) - dt); return; }
    const s = this.tm.still = (this.tm.still || 0) + dt, parked = s > 60 || (!p.engineOn && !p.stalled && s > 4) || (p.handbrake && s > 20);
    if (s < (this.express ? 5 : this.inJ ? 8 : 12) || this.stopSaid >= (parked ? 2 : 1)) return;
    const q = this.stopProblem(parked, p); if (!q) return;
    this.stopSaid = parked ? 2 : 1;
    if (this.report(q.code, (col === 'green' ? 'The light is green and you are not moving. ' : '') + q.why, { sign: q.sign })) this._coach('no_stop', 'No stopping here. The sign was fairly clear about it.');
  }
  _reverse(p, step) {
    if (p.speed > -.3) { if (p.speed > .3) this.revS = 0; return; }
    this.revS = (this.revS || 0) + step; if (this.revS < 2.5 || this.revSaid > this.travel) return;
    let why = null; if (this.express) why = 'Reversing on an expressway.'; else if (this.inJ) why = 'Reversing inside a junction.'; else if (this.road?.oneway && !this.road.divided) why = 'Reversing on a one-way road.'; else if (this.activeSign(/^P\.130/, 200)) why = 'Reversing in a no-stopping zone (P.130).';
    else for (const c of this.gCross.at(p.x, p.z)) if (polyDist(c.poly, p.x - this.fx * p.hl, p.z - this.fz * p.hl) < .2) { why = 'Reversing across a pedestrian crossing.'; break; }
    if (why) { this.revSaid = this.travel + 25; this.report('reverse_prohibited', why); }
  }
  _sidewalk(p, step, dt) {
    const w = this.ctx.world; if (!w?.surface || !w.graph) return;
    const wb = (p.wheelbase || 2.6) / 2, hw = p.hw - .1, S = this.walk; let n = 0, rail = false;
    for (let i = 0; i < 4; i++) { const a = i < 2 ? wb : -wb, b = i & 1 ? hw : -hw, s = w.surface(p.x + this.fx * a + this.rx * b, p.z + this.fz * a + this.rz * b); if (s === 'sidewalk') n++; else if (s === 'rail') rail = true; }
    if (n) { S.off = 0; S.d += step * (n > 1 ? 1 : .5); if (S.d > 5 && !S.done && !this.evading) { S.done = true; if (this.report('sidewalk', `${n} wheel${n > 1 ? 's' : ''} on the pavement for ${m0(S.d)} m. Pavements are for people and, occasionally, phở.`)) this._coach('sidewalk', 'That is the pavement. The car goes on the other bit.'); } }
    else if ((S.off += step) > 2) { S.d = 0; S.done = false; }
    if (rail) {
      this.tm.rail = Math.abs(p.speed) < .2 ? (this.tm.rail || 0) + dt : 0;
      if (this.tm.rail > 3) { this.tm.rail = -60; this.report('railway', 'Stopped on the railway track. Never enter unless you can clear it.'); this._coach('rail', 'Railway crossing. Stop, look, listen. Trains do not swerve.'); }
      if (!this.wasRail && w.railClosed?.(p.x, p.z)) this.report('railway', 'You crossed while the level crossing was closing.');
    }
    this.wasRail = rail;
  }

  _collision(d) {
    const p = this.ctx.player?.state || {}, v = Math.abs(d.speed ?? p.speed ?? 0), who = { car: 'a car', taxi: 'a taxi', bus: 'a bus', truck: 'a truck', moto: 'a motorbike', ped: 'a pedestrian' }[d.with];
    if (!who) { if (d.with === 'curb') { if (v > 2) this._coach('curb', 'You found the kerb. The wheel would like you not to.', 30); } else if (v > 1) this._toast('You hit something solid. The insurer sends regards.', 'bad'); return; }
    if (v < .8) return;
    if (d.fault === false || Math.abs(p.speed || 0) < .5) { if ((this.cool.get('hitStill') ?? -1e9) < this.t) this._toast('You were hit while standing still. Not your fault.'); this.cool.set('hitStill', this.t + 20); return; }
    const k = this.tracks.get(d.id), own = this.lane && !this.inJ && !this.loc?.wrongWay && Math.abs(this.loc?.lateral || 0) + p.hw < this.lane.width / 2 + .15;
    if (k && ((k.hf < -.3 && own) || k.a.wrongWay || (k.f < -1 && k.v > Math.abs(p.speed) + .3))) { this._toast(k.f < -1 ? 'You were hit from behind. Not your fault.' : 'They came into your lane. Not your fault. Next time, leave them room anyway.'); return; }
    if (this.report('collision', `Hit ${who} at ${m0(v * 3.6)} km/h.`)) { this._coach('crash', 'That was a collision. In real life, stop and stay at the scene.'); this.crashAt = { x: p.x, z: p.z, t: this.t, stop: 0, who }; }
  }
}

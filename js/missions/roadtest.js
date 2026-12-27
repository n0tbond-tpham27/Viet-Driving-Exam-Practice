// RoadTest(ctx): the on-road part of the class B test (sát hạch trên đường), scored from data/exam.json roadTest.
// format from settings 'examFormat' ('current' >= 2 km, '2027' >= 5 km and 12 exercises). start(), update(dt), abort(), dispose(); state {score,km,step,steps,penalties,done}
// Bus: exam:start/step/penalty/end with kind:'road'; examiner lines go out as 'say' with ids road.*.
import { Nav } from './nav.js';
import { resolveCourse, hash } from './course.js';
import { indexFor } from './missions.js';
import { laneAt } from '../rules/geo.js';

const SAY = { start: ['Thắt dây an toàn, bắt đầu xuất phát.', 'Fasten your seat belt and move off.'], upshift: ['Tăng số, tăng tốc.', 'Change up and speed up.'], downshift: ['Giảm số, giảm tốc độ.', 'Change down and slow down.'], right_next: ['Rẽ phải ở ngã tư tiếp theo.', 'Turn right at the next junction.'], left_next: ['Rẽ trái ở ngã tư tiếp theo.', 'Turn left at the next junction.'], straight: ['Đi thẳng qua ngã tư.', 'Go straight over the junction.'], stop_right: ['Dừng xe bên phải.', 'Pull over on the right.'], uturn: ['Quay đầu xe ở nơi được phép.', 'Make a U-turn where permitted.'], lane_left: ['Chuyển làn sang trái.', 'Change to the left lane.'], lane_right: ['Chuyển làn sang phải.', 'Change to the right lane.'], end: ['Kết thúc bài thi đường trường.', 'End of the road test.'] };
const BIG = ['secondary', 'tertiary', 'primary'];
// law violation -> 2027 penalty id
const MAP27 = { turn_no_signal: 'signal', lane_change_no_signal: 'signal', no_yield_ped: 'peds', no_yield_right: 'oncoming', no_yield_priority: 'priority', no_yield_roundabout: 'priority', tailgating: 'distance', stop_line: 'stopline', red_light: 'redlight', yellow_light: 'redlight', wrong_way: 'encroach', no_entry: 'encroach', solid_line: 'banlane', wrong_lane: 'turnlane', no_seatbelt: 'belt' };
const T = (id, name, nameVi, hint) => ({ id, name, nameVi, hint });

export class RoadTest {
  constructor(ctx) { this.ctx = ctx; this.own = !ctx.missions?.nav; this.nav = ctx.missions?.nav || new Nav(ctx, { ribbon: false }); this.off = []; this.running = false; this.def = null; this.state = { score: 100, km: 0, penalties: [], steps: [], done: false }; }
  async init() { try { this.def = (await this.ctx.assets.json('data/exam.json')).roadTest; } catch (e) { console.warn('road test: no exam.json', e?.message); } }
  dispose() { for (const f of this.off) f(); this.off.length = 0; if (this.running) { this.running = false; this.nav.clear(); } this._restore(); if (this.own) this.nav.dispose(); }
  _restore() { this.nav.voice = true; if (this.nav.ribbon) this.nav.ribbon.mute = false; if (this.ctx.rules) this.ctx.rules.hold = false; }
  abort() { if (this.running) this._end('Stopped by you.'); }

  start(opt = {}) {
    const { settings, player, rules, traffic, bus } = this.ctx; this.format = opt.format || settings?.get?.('examFormat') || 'current'; const D = this.cfg = this.def?.[this.format] || { startScore: 100, passMark: 80, minKm: this.format === '2027' ? 5 : 2, penalties: [], steps: [] };
    this.pen = new Map((D.penalties || []).map((p) => [p.id, p])); this.manual = settings?.get?.('transmission') === 'manual';
    const ix = this.ix = indexFor(this.ctx.world); if (!ix) throw new Error('the road test needs a city map');
    const C = this._course(ix, opt.seed ?? Math.floor(Math.random() * 1e6)); if (!C) throw new Error('no suitable road test route on this map'); this.course = C;
    const l = C.start.lane, p = laneAt(l, C.start.s, {}), k = Math.max(0, l.width / 2 - (player?.state?.hw || .85) - .3); player?.spawn?.({ x: p.x - p.fz * k, z: p.z + p.fx * k, yaw: p.yaw, cold: true });
    traffic?.script?.clear?.(28); if (rules) { rules.enabled = true; rules.reset?.(); rules.hold = true; }
    this.nav.voice = false; this.nav.reroutes = 0; if (this.nav.ribbon) this.nav.ribbon.mute = opt.ribbon !== true;
    this.reached = new Set(); this.said = new Set(); this.t = 0; this.idle = 0; this.odo = 0; this.last = null; this.path = []; this.miss = 0; this.phase = 'start'; this.tasks = this._tasks(); this.task = null; this.taskGap = 6; this.tm = {}; this.lcT = -9; this.cool = new Map(); this.skips = 0;
    this.state = { score: D.startScore ?? 100, km: 0, minKm: D.minKm, format: this.format, penalties: [], steps: this._steps(), done: false }; this.running = true;
    for (const f of this.off) f(); this.off.length = 0; const on = (t, f) => { const o = bus?.on(t, f); if (o) this.off.push(o); };
    on('violation', (v) => this._law(v)); on('engine:stall', () => this._pen(this.pen.has('stall') ? 'stall' : 'jerk', 6)); on('nav:reroute', () => this._missed()); on('lane:change', (d) => this._lane(d)); on('overtake', () => { this.passedCar = true; }); on('junction:exit', (d) => this._turned(d)); on('uturn', (d) => { if (d.legal) this._mark('uturn'); });
    this.targets = C.anchors.map((a) => ({ lane: a.lane, s: a.s, id: a.id, early: a.want === 'spot' ? .2 : 2, a, onReach: () => this._reach(a) })); this.nav.setTargets(this.targets);
    bus?.emit('exam:start', { kind: 'road', mode: 'road', format: this.format, title: `Road test, ${D.minKm} km or more`, titleVi: 'Sát hạch lái xe trên đường', score: this.state.score, passMark: D.passMark, steps: this.state.steps });
    this._say('start'); this._step(this.format === '2027' ? 'safety_start' : 'start', 'Belt, engine, left indicator, handbrake off. Move off within 30 seconds.'); this.tStart = 0; return this;
  }
  _course(ix, seed) {
    const need = (this.cfg.minKm || 2) * 1000, base = this.format === '2027'
      ? [{ id: 'right', want: 'right', min: 260, max: 1500 }, { id: 'left', want: 'left', control: 'signal', min: 150, max: 2500 }, { id: 'peds', want: 'zebra', min: 180, max: 2000 }, { id: 'merge', want: 'right', minor: true, cls: BIG.concat('trunk'), min: 80, max: 2500 }, { id: 'lights', want: 'through', control: 'signal', min: 120, max: 2500 }, { id: 'rb', want: 'roundabout', min: 80, max: 3000, optional: true }, { id: 'uturn', want: 'uturn', min: 120, max: 3000, optional: true }]
      : [{ id: 'right', want: 'right', min: 260, max: 1500 }, { id: 'left', want: 'left', control: 'signal', min: 150, max: 2500 }, { id: 'lights', want: 'through', control: 'signal', min: 120, max: 2500 }];
    for (let k = 0; k < 6; k++) {
      const C = resolveCourse(ix, { id: 'roadtest' + seed + ':' + k, seed: hash(seed + k), start: { cls: BIG, len: 60, at: 14 }, length: need * .8, course: base }, { tries: 12 }); if (C.error) continue;
      let from = C.anchors[C.anchors.length - 1], ok = true; const add = (q) => { const a = ix.ahead(from, q); if (!a) return false; C.length += a.dist; C.anchors.push({ ...a, id: q.id, want: q.want, at: C.length, q }); from = a; return true; };
      for (let n = 0; C.length < need - 250 && n < 14 && ok; n++) { const w = ['left', 'right', 'through', 'right', 'left'][(n + seed) % 5]; ok = add({ id: 'x' + n, want: w, min: 320, max: 1900 }) || add({ id: 'x' + n, want: 'junction', min: 200, max: 3000 }); }
      if (ok && add({ id: 'finish', want: 'spot', min: Math.max(90, need + 40 - C.length), max: 4500 })) return C;
    }
    return null;
  }
  _steps() { return (this.cfg.steps || []).map((s, i) => ({ id: s.id, n: s.n ?? i + 1, title: s.name || { start: 'Move off', gear_up: 'Change up, speed up', gear_down: 'Change down, slow down', finish: 'Finish' }[s.id] || s.id, titleVi: s.nameVi, done: false, penalties: [] })); }
  _tasks() { return this.format === '2027' ? ['accel_lane', 'overtake', 'oncoming', 'hazard_stop'] : ['gear_up', 'gear_down', 'lane_left', 'lane_right', 'gear_up', 'gear_down']; }
  _say(k) { const s = SAY[k]; if (s) this.ctx.bus?.emit('say', { id: 'road.' + k, text: s[0], en: s[1], lang: 'vi', priority: 3 }); }
  _step(id, hint) { const s = this.state.steps.find((q) => q.id === id); this.cur = s || this.cur; this.ctx.bus?.emit('exam:step', { kind: 'road', index: s?.n, id, title: s?.title || id, titleVi: s?.titleVi, hint, status: 'start' }); }
  _cmd(text, vi, hint) { this.ctx.bus?.emit('exam:step', { kind: 'road', title: text, titleVi: vi, hint, status: 'start' }); }
  _mark(id) { const s = this.state.steps.find((q) => q.id === id); if (s && !s.done) { s.done = true; this.ctx.bus?.emit('exam:step', { kind: 'road', index: s.n, id, title: s.title, titleVi: s.titleVi, status: 'done' }); } }

  // ---------- scoring ----------
  _pen(id, cool = 8, note) {
    if (!this.running || (this.cool.get(id) ?? -1) > this.t) return; this.cool.set(id, this.t + cool); const P = this.pen.get(id); if (!P) return; const fail = P.points === 'fail', pts = fail ? 0 : P.points, p = this.ctx.player.state;
    this.state.score = Math.max(0, this.state.score - pts); const e = { kind: 'road', id, title: note ? `${P.title}: ${note}` : P.title, titleVi: P.titleVi, points: pts, score: this.state.score, disqualified: fail, step: this.cur?.n, x: p.x, z: p.z, t: this.t };
    this.state.penalties.push(e); this.cur?.penalties.push(e); this.ctx.bus?.emit('exam:penalty', e); if (fail) this._end(e.title, true); else if (this.state.score < (this.cfg.passMark ?? 80) && !this.under) { this.under = true; this.ctx.bus?.emit('toast', { text: `Below ${this.cfg.passMark ?? 80}. The rest is practice.`, kind: 'bad' }); }
  }
  _law(v) {
    if (v.code === 'collision') return this._pen('crash'); if (v.code === 'horn_night' || v.code === 'hit_and_run') return;
    if (this.format !== '2027') return v.code === 'no_seatbelt' ? this._pen('belt', 60) : this._pen('law', 3, v.title);
    const id = MAP27[v.code]; if (id && this.pen.has(id)) this._pen(id, 5); else this.ctx.bus?.emit('toast', { text: `${v.title}: a fine on the street, not on this score sheet.`, kind: 'bad' });
  }
  _missed() { if (!this.running) return; this.miss++; if (this.miss >= 3) return this._pen('cmd'); this.ctx.bus?.emit('toast', { text: 'You missed the instruction. In the real test that can end it. Carry on, new route.', kind: 'bad' }); }
  _lane(d) { if (!this.running) return; if (d.dir === this.lcDir && this.t - this.lcT < 2.5) this._pen('twolanes', 10); this.lcT = this.t; this.lcDir = d.dir; const k = this.task; if (k?.id === 'accel_lane' || k?.id === 'lane_' + d.dir) k.ok = true; }
  _turned(d) { if (!this.running || this.format !== '2027') return; if ((d.turn === 'left' || d.turn === 'right') && !d.roundabout && this.ctx.rules && !this.ctx.rules.lookedAt(d.turn, 14)) this._pen('mirrors', 4); }
  _reach(a) { this.reached.add(a.id); for (const k of ['left', 'right', 'peds', 'merge', 'lights']) if (a.id === k) this._mark(k); if (a.want === 'uturn') this._mark('uturn'); }

  // ---------- loop ----------
  update(dt) {
    if (!this.running || !(dt > 0)) return; const p = this.ctx.player?.state; if (!p) return; this.t += dt; if (this.own) this.nav.update(dt);
    if (this.last) { const d = Math.hypot(p.x - this.last.x, p.z - this.last.z); if (d < 8) this.odo += d; this.last.x = p.x; this.last.z = p.z; } else this.last = { x: p.x, z: p.z }; this.state.km = this.odo / 1000;
    if ((this.tm.path = (this.tm.path || 0) + dt) > .5) { this.tm.path = 0; if (this.path.length < 6000) this.path.push([+p.x.toFixed(1), +p.z.toFixed(1)]); }
    if (p.rpm > 4000 && p.engineOn) { if ((this.tm.rpm = (this.tm.rpm || 0) + dt) > .6) this._pen('rpm', 15); } else this.tm.rpm = 0;
    if (this.manual && this.pen.has('lug') && p.gear >= 3 && p.kmh < 20 && p.clutch < .5) { if ((this.tm.lug = (this.tm.lug || 0) + dt) > 3) { this.tm.lug = 0; this._pen('lug', 0); } } else this.tm.lug = 0;
    if (!this.running) return;
    if (this.phase === 'start') return this._start(dt, p); if (this.phase === 'finish') return this._finish(dt, p);
    this._commands(p); this._task(dt, p);
  }
  _start(dt, p) {
    if (p.signal === 'left') this.sigL = true; this.tStart += dt; const moved = this.odo;
    if (moved < .6 && this.tStart > 30) return this._pen('start30');
    if (moved > .6 && !this.moving) { this.moving = true; if (!p.seatbelt) this._pen('belt', 60); if (!this.sigL) this._pen(this.pen.has('sig_start') ? 'sig_start' : 'signal', 5); if (p.handbrake) this._pen('hb', 20); }
    if (moved > 16) { if (this.manual && this.pen.has('gear3') && p.gear < 3 && !this.g3) { this.g3 = true; this._pen('gear3', 30); } this._mark(this.format === '2027' ? 'safety_start' : 'start'); this.phase = 'drive'; if (this.ctx.rules) this.ctx.rules.hold = false; }
    else if (this.manual && p.gear >= 3) this.g3 = true;
  }
  _commands(p) {
    const n = this.nav, t = n.targets[0]; if (!t || !n.plan) return; const m = n.plan.man.find((q) => q.b > n.s + 1), end = n.plan.length - n.s;
    if (t.id === 'finish' && n.targets.length === 1 && end < 70) { this.phase = 'finish'; this.finAt = { o: this.odo, sig: false, v: p.speed }; this._say('stop_right'); this._step('finish', 'Right indicator, stop at the right kerb, P or N, handbrake.'); this.tm.fin = 0; return; }
    if (t.id === 'peds' && n.ends[0] - n.s < 42 && !this.said.has('ped')) { this.said.add('ped'); this._step('peds', 'Pedestrian crossing ahead.'); try { this.ctx.traffic?.script?.pedDart?.({ ahead: Math.max(18, n.ends[0] - n.s), speed: 1.4, trigger: 34 }); } catch (e) { console.warn('road test ped', e?.message); } }
    if (!m || m.a - n.s > Math.max(110, p.speed * 9) || m.a - n.s < 5) return; const key = m.lane + ':' + n.reroutes; if (this.said.has(key)) return; this.said.add(key);
    const k = m.type === 'rb' ? null : { left: 'left_next', right: 'right_next', straight: 'straight', uturn: 'uturn' }[m.type]; if (m.type === 'straight' && t.id !== 'lights' && !n.lane) return;
    if (k) { if (k !== 'straight' || this.ctx.world?.graph?.lanes.get(m.lane)?.group != null) this._say(k); } else this.ctx.bus?.emit('say', { id: `nav.vi.rb${Math.min(4, m.exit)}`, text: n.textVi, en: n.text, lang: 'vi', priority: 3 });
    const id = { left: 'left', right: t.id === 'merge' ? 'merge' : 'right', uturn: 'uturn', straight: 'lights' }[m.type]; if (this.state.steps.some((s) => s.id === id && !s.done)) this._step(id, SAY[k]?.[1]); else if (k && k !== 'straight') this._cmd(SAY[k][1], SAY[k][0]); else if (!k) this._cmd(n.text, n.textVi);
  }
  _task(dt, p) {
    const n = this.nav, k = this.task, R = this.ctx.rules, S = this.ctx.traffic?.script; const free = n.next && n.dist != null ? n.dist : 0;
    if (!k) {
      this.taskGap -= dt; if (this.taskGap > 0 || !this.tasks.length || !R?.lane || R.inJ || p.speed < 4) return; const id = this.tasks[0], room = { gear_up: 150, gear_down: 140, lane_left: 200, lane_right: 200, accel_lane: 220, overtake: 260, oncoming: 60, hazard_stop: 120 }[id];
      const L = R.lane, okL = (d) => { const q = R.laneObj(L[d]); return q && q.kind !== 'moto'; };
      if (id === 'lane_left' && !okL('left')) { this.tasks.push(this.tasks.shift()); this.taskGap = 5; if (++this.skips > 12) this.tasks.pop(); return; } if (id === 'lane_right' && !okL('right')) { this.tasks.push(this.tasks.shift()); this.taskGap = 5; if (++this.skips > 12) this.tasks.pop(); return; } if ((id === 'accel_lane' || id === 'overtake') && !okL('left') && !okL('right')) { this.tasks.push(this.tasks.shift()); this.taskGap = 6; return; }
      if (free < room || (id === 'gear_up' && R.limit && p.kmh > R.limit - 7) || (id === 'gear_down' && p.kmh < 22)) return;
      this.tasks.shift(); const q = this.task = { id, t: 0, o: this.odo, v: p.kmh, g: p.gear, ok: false, low: p.speed };
      if (id === 'gear_up') { this._say('upshift'); this._step(id, 'One gear up and at least 5 km/h faster within 100 m.'); } else if (id === 'gear_down') { this._say('downshift'); this._step(id, 'One gear down and at least 5 km/h slower within 100 m.'); }
      else if (id === 'lane_left' || id === 'lane_right') { this._say(id); this._cmd(SAY[id][1], SAY[id][0]); } else if (id === 'accel_lane') { const d = okL('left') ? 'left' : 'right'; this._say('upshift'); this._say('lane_' + d); this._step(id, `Speed up, then change to the ${d} lane with a signal.`); }
      else if (id === 'overtake') { this._step(id, 'Pass the slow vehicle ahead on its left, with a signal.'); this.passedCar = false; q.agent = S?.spawnAgent?.({ kind: 'car', ahead: 48, speed: 4.5, behaviour: 'slow' }); }
      else if (id === 'oncoming') this._step(id, 'Keep right and pass oncoming traffic.'); else if (id === 'hazard_stop') { this._step(id, 'Expect something. That is the hint.'); S?.pedDart?.({ ahead: 30, speed: 2 }); }
      return;
    }
    k.t += dt; k.low = Math.min(k.low, p.speed); const run = this.odo - k.o; let end = false;
    if (k.id === 'gear_up') { if (p.kmh >= k.v + 5 && (!this.manual || p.gear > k.g)) k.ok = end = true; else if (run > 100) { this._pen(this.pen.has('shift') ? 'shift' : 'gear', 2); end = true; } }
    else if (k.id === 'gear_down') { if (p.kmh <= k.v - 5 && (!this.manual || p.gear < k.g)) k.ok = end = true; else if (run > 100) { this._pen(this.pen.has('shift') ? 'shift' : 'gear', 2); end = true; } }
    else if (k.id === 'overtake') { if (this.passedCar) k.ok = end = true; else if (k.t > 45) end = true; }
    else if (k.id === 'oncoming') { for (const q of R.near) if (q.hf < -.8 && q.f < 0 && q.f > -20) k.ok = end = true; if (k.t > 40) end = true; }
    else if (k.id === 'hazard_stop') { if (k.t > 7) { k.ok = true; end = true; } }
    else if (k.ok) end = true; else if (k.t > 22) { this.ctx.bus?.emit('toast', { text: 'Lane change not done. Never force it if the lane is full.', kind: 'hint' }); end = true; }
    if (end) { if (k.ok || k.id !== 'overtake') this._mark(k.id); this.task = null; this.taskGap = 9; }
  }
  _finish(dt, p) {
    const f = this.finAt, run = this.odo - f.o, R = this.ctx.rules; this.tm.fin += dt; if (R) R.hold = true; if (p.signal === 'right') f.sig = true;
    // 5 m by the book, plus reaction time at speed
    if (!f.sig && run > Math.max(5, f.v * 1.8) && !f.late) { f.late = true; this._pen(this.pen.has('end_sig') ? 'end_sig' : 'signal', 10); }
    if (run > 220) return this._pen('cmd');
    if (Math.abs(p.speed) > .1) { f.still = 0; return; } f.still = (f.still || 0) + dt; const neutral = p.trans === 'manual' ? p.gear === 0 : p.selector === 'P' || p.selector === 'N';
    if (run < 4 || (f.still < 12 && !(neutral && p.handbrake && f.still > 1))) return;
    if (!neutral) this._pen(this.pen.has('neutral') ? 'neutral' : 'gear', 5); if (!p.handbrake) this._pen(this.pen.has('end_hb') ? 'end_hb' : 'hb', 5); const gap = R?.kerbGap?.(p); if (gap != null && gap > .25) { if (this.pen.has('curbgap')) this._pen('curbgap', 5, `${gap.toFixed(2)} m`); else this.ctx.bus?.emit('toast', { text: `${gap.toFixed(2)} m from the kerb. The parking rule is 0.25 m.`, kind: 'hint' }); }
    this._mark('finish'); this._say('end'); this._end(null);
  }
  _end(reason, dq = false) {
    if (!this.running) return; this.running = false; const S = this.state, short = S.km < (this.cfg.minKm || 0) * .95, passed = !dq && !short && !reason && S.score >= (this.cfg.passMark ?? 80); S.done = true; S.passed = passed;
    this.nav.clear(); this._restore(); for (const f of this.off) f(); this.off.length = 0; const r = { kind: 'road', mode: 'road', format: this.format, score: S.score, passed, disqualified: dq, reason: reason || (short ? `Only ${S.km.toFixed(1)} km driven.` : null), penalties: S.penalties, steps: S.steps, path: this.path, km: S.km, time: this.t };
    const sv = this.ctx.save; if (sv) sv.set('exams', [...(sv.get('exams') || []), { kind: 'road', format: this.format, score: S.score, passed, date: Date.now() }].slice(-60)); this.ctx.bus?.emit('exam:end', r);
  }
}

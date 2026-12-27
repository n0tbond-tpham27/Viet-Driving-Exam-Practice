// Campaign, free drive and in-drive quizzes.
// Missions(ctx): list, chapters, get(id), start(id), stop(), startFree({map}), nextDestination(), answerQuiz(i), rank(), nav (shared turn-by-turn), active, mode:'mission'|'free'|null
// Bus out: mission:brief, mission:start, mission:objective, mission:end, quiz:show/select/result/hide, toast, say. XP lives in save 'xp', results in save 'missions'.
import { Nav, bindJunctions } from './nav.js';
import { MapIndex, resolveCourse, randomDestination } from './course.js';
import { laneAt, lenOf, project, clamp } from '../rules/geo.js';

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
const indexes = new WeakMap();
export function indexFor(world) { const g = world?.graph, map = world?.map || g?.map; if (!g || !map) return null; let i = indexes.get(g); if (!i) { bindJunctions(g, map); i = new MapIndex(g, map); indexes.set(g, i); } return i; }

/** instant checks used by 'check' steps */
export const CHECKS = {
  belt: (p) => p.seatbelt, engine: (p) => p.engineOn, handbrake_off: (p) => !p.handbrake, handbrake_on: (p) => p.handbrake, drive: (p) => (p.trans === 'manual' ? p.gear === 1 : p.selector === 'D'),
  neutral: (p) => (p.trans === 'manual' ? p.gear === 0 : p.selector === 'P' || p.selector === 'N'), lowbeam: (p) => p.lowBeam, wipers: (p) => p.wipers > 0, left: (p) => p.signal === 'left', right: (p) => p.signal === 'right', hazard: (p) => p.signal === 'hazard', stopped: (p) => Math.abs(p.speed) < .1,
  look_left: (p, m) => m.looked('left'), look_right: (p, m) => m.looked('right'),
};
export function starsFor({ violations = [], focus = [], quizWrong = 0, parkGap = null }) {
  const bad = violations.filter((v) => v.severity !== 'minor').length, n = violations.length, hit = violations.some((v) => focus.includes(v.code));
  if (!n && !quizWrong && !(parkGap > .6)) return 3;
  return bad === 0 && n <= 2 && !hit ? 2 : bad <= 1 && n <= 2 && !hit ? 2 : 1;
}

export class Missions {
  constructor(ctx) { this.ctx = ctx; this.data = { chapters: [], ranks: [], missions: [] }; this.maps = null; this.nav = new Nav(ctx); this.active = null; this.mode = null; this.off = []; this.late = []; this.lookT = { left: -9, right: -9 }; this.t = 0; }
  async init() {
    const get = async (p) => { try { return await this.ctx.assets.json(p); } catch { return null; } };
    this.data = (await get('data/missions.json')) || this.data; const ix = await get('data/maps/index.json'); this.maps = ix ? new Set((Array.isArray(ix) ? ix : ix.maps || []).map((m) => m.id || m)) : null; this._listen();
  }
  _listen() {
    const { bus, input } = this.ctx, on = (t, f) => { const o = bus?.on(t, f); if (o) this.off.push(o); }, key = (a, f) => { const o = input?.on?.(a, (d) => { if (d !== false) f(); }); if (typeof o === 'function') this.off.push(o); };
    on('violation', (v) => this._violation(v)); on('lane:change', (d) => { if (this.step?.type === 'lanes' && d.signalled) this.count++; }); on('uturn', (d) => { if (this.step?.type === 'uturn' && d.legal) this.uturned = true; });
    on('praise', (d) => { if (this.mode) this.bonus += d.amount || 0; }); on('collision', (d) => { if (this.active && ['car', 'moto', 'ped', 'bus', 'truck'].includes(d.with)) this.crashes++; });
    for (const d of ['left', 'right']) key(d === 'left' ? 'lookLeft' : 'lookRight', () => { this.lookT[d] = this.t; });
    key('menuUp', () => this._quizMove(-1)); key('menuLeft', () => this._quizMove(-1)); key('menuDown', () => this._quizMove(1)); key('menuRight', () => this._quizMove(1)); key('confirm', () => { if (this.quiz && now() - this.quiz.t0 > .4) this.answerQuiz(this.quiz.index); });
    if (typeof window !== 'undefined') { const k = (e) => { const i = +e.key - 1; if (this.quiz && i >= 0 && i < this.quiz.options.length) this.answerQuiz(i); }; window.addEventListener('keydown', k); this.off.push(() => window.removeEventListener('keydown', k)); }
  }
  dispose() { this.stop(); for (const f of this.off) f(); this.off.length = 0; this.nav.dispose(); }
  get list() { return this.data.missions; }
  get chapters() { return this.data.chapters; }
  /** mission with its map already chosen: altMap (with the overrides in `alt`) wins when that map is installed */
  get(id) { const m = this.list.find((x) => x.id === id); if (!m) return null; return m.altMap && this.maps?.has(m.altMap) ? { ...m, ...m.alt, map: m.altMap } : m; }
  looked(d) { const y = this.ctx.player?.headYaw ?? this.ctx.player?.state?.headYaw; return this.t - this.lookT[d] < 6 || (typeof y === 'number' && (d === 'left' ? y > .35 : y < -.35)); }
  rank(xp = this.ctx.save?.get?.('xp') || 0) { let r = this.data.ranks[0] || { title: 'Learner', titleVi: 'Người mới', xp: 0 }, next = null; for (const q of this.data.ranks) if (q.xp <= xp) r = q; else { next = q; break; } return { ...r, total: xp, next }; }
  _emit(t, d) { this.ctx.bus?.emit(t, d); }
  _addXp(n) { const a = this.rank(), xp = (this.ctx.save?.get?.('xp') || 0) + Math.round(n); this.ctx.save?.set?.('xp', xp); const b = this.rank(xp); return { xp: Math.round(n), xpTotal: xp, rank: b.title, rankVi: b.titleVi, rankUp: b.xp > a.xp }; }

  // ---------- running a mission ----------
  async start(id) {
    this.stop(); const m = this.get(id); if (!m) throw new Error('unknown mission ' + id);
    const { world, player, traffic, rules } = this.ctx, ix = indexFor(world); let C = { anchors: [], start: null, length: 0 };
    if (m.course.length) { if (!ix) throw new Error('this mission needs a city map'); C = resolveCourse(ix, m); if (C.error) throw new Error('no route for this mission: ' + C.error); }
    this.active = m; this.mode = 'mission'; this.anchors = new Map(C.anchors.map((a) => [a.id, a])); this.reached = new Set(); this.violations = []; this.crashes = 0; this.bonus = 0; this.quizWrong = 0; this.parkGap = null; this.t = 0; this.i = -1; this.count = 0; this.late.length = 0;
    // optional anchors that this map does not offer take their steps with them
    this.steps = m.steps.filter((s) => !s.at || this.anchors.has(s.at)); this.events = m.events.filter((e) => !e.at || this.anchors.has(e.at)).map((e) => ({ ...e, done: false, next: e.every ? e.every * .7 : 0 }));
    if (C.start) { const l = C.start.lane, p = laneAt(l, C.start.s, {}), off = l.n > 1 || l.width > 3 ? Math.max(0, l.width / 2 - (player?.state?.hw || .85) - .35) : 0; player?.spawn?.({ x: p.x - p.fz * off, z: p.z + p.fx * off, yaw: p.yaw, running: !m.cold, cold: !!m.cold }); traffic?.script?.clear?.(28); }
    else if (m.cold) { const s = world?.spawns?.[0]; if (s) player?.spawn?.({ ...s, cold: true }); }
    traffic?.script?.setChaos?.(m.chaos ?? .2); if (rules) { rules.enabled = true; rules.reset?.(); }
    if (this.nav.ribbon) this.nav.ribbon.mute = m.ribbon === false; this._route();
    this._emit('mission:start', { id: m.id, title: m.title, titleVi: m.titleVi, brief: m.brief, length: C.length, total: this.steps.length }); // first: the HUD clears itself on this
    this._emit('mission:brief', { id: m.id, title: m.title, titleVi: m.titleVi, brief: m.brief, teaches: m.teaches, objectives: this.steps.filter((s) => s.type !== 'quiz').map((s) => ({ text: s.text, textVi: s.textVi })) });
    this._next(); return m;
  }
  _route() { const T = []; for (const a of this.anchors.values()) if (!this.reached.has(a.id)) T.push({ lane: a.lane, s: a.s, early: a.want === 'spot' ? .2 : 2, id: a.id, onReach: (t) => { this.reached.add(t.id); this.lastReached = t.id; } }); if (T.length) this.nav.setTargets(T); else this.nav.clear(); }
  stop() { if (this.quiz) this._closeQuiz(); this.active = null; this.step = null; this.mode = null; this.dest = null; this.late.length = 0; this.nav.clear(); this.nav.reroutes = 0; if (this.nav.ribbon) this.nav.ribbon.mute = false; if (this.ctx.rules) this.ctx.rules.hold = false; }
  _next() {
    this.i++; const s = this.step = this.steps[this.i]; this.hold = 0; this.count = 0; this.uturned = false; this.done = new Set(); this.stepT = 0; this.stepAt = this.ctx.player?.state ? { x: this.ctx.player.state.x, z: this.ctx.player.state.z } : null; this.trip = 0;
    if (!s) return this._finish();
    if (this.ctx.rules) this.ctx.rules.hold = s.type === 'park' || s.type === 'check';
    if (s.type === 'quiz') return; // opens on the next update
    this._emit('mission:objective', { index: this.i, total: this.steps.length, text: s.text, textVi: s.textVi, hint: s.hint, type: s.type });
  }
  _violation(v) {
    if (this.mode === 'free') { this.freeViol = (this.freeViol || 0) + 1; return; } const m = this.active; if (!m) return; this.violations.push(v);
    if (m.fail.includes(v.code)) this._later(1.6, () => this._end(false, `${v.title}. ${v.detail || ''}`.trim()));
  }
  _later(t, f) { this.late.push({ t, f }); }
  _finish() { this._later(.8, () => this._end(true)); }
  _end(ok, reason) {
    const m = this.active; if (!m) return; const V = this.violations, stars = ok ? starsFor({ violations: V, focus: m.focus, quizWrong: this.quizWrong, parkGap: this.parkGap }) : 0, S = this.ctx.save, all = { ...(S?.get?.('missions') || {}) }, old = all[m.id] || { stars: 0, tries: 0 };
    const gain = ok ? Math.max(0, stars - old.stars) * 40 + 20 + Math.min(60, this.bonus) : 5, x = this._addXp(gain);
    all[m.id] = { stars: Math.max(old.stars, stars), tries: (old.tries || 0) + 1, time: ok ? Math.min(old.time || 1e9, Math.round(this.t)) : old.time }; S?.set?.('missions', all);
    const i = this.list.findIndex((q) => q.id === m.id), why = ok && stars < 3 ? (this.quizWrong && !V.length ? 'A wrong answer or a skipped task cost you the third star.' : this.parkGap > .6 && !V.length ? `You stopped ${this.parkGap.toFixed(2)} m from the kerb.` : null) : null;
    this.stop(); this._emit('mission:end', { id: m.id, title: m.title, titleVi: m.titleVi, passed: ok, stars, reason: reason || why, time: this.t, violations: V, next: this.list[i + 1]?.id || null, ...x });
  }

  // ---------- quiz ----------
  _openQuiz(s) {
    const n = s.options.length, k = (this.i * 7 + (this.active?.id.length || 0)) % n, order = Array.from({ length: n }, (_, i) => (i + k) % n); // rotate so the answer is not always in the same place
    this.quiz = { ...s, options: order.map((i) => s.options[i]), answer: order.indexOf(s.answer), index: 0, t0: now(), secs: s.seconds || 25, closed: 0 };
    this.scale0 = this.ctx.time?.scale || 1; if (this.ctx.time) this.ctx.time.scale = .02; if (this.ctx.input) this.ctx.input.menuMode = true; if (this.ctx.rules) this.ctx.rules.hold = true;
    this._emit('quiz:show', { id: s.id || `${this.active?.id}:${this.i}`, q: s.q, qVi: s.qVi, sign: s.sign, options: this.quiz.options, index: 0, seconds: this.quiz.secs });
  }
  _quizMove(d) { const q = this.quiz; if (!q || q.closed) return; q.index = (q.index + d + q.options.length) % q.options.length; this._emit('quiz:select', { index: q.index }); }
  answerQuiz(i) { const q = this.quiz; if (!q || q.closed) return; const ok = i === q.answer; q.closed = now(); q.ok = ok; if (!ok) this.quizWrong++; else this.bonus += 10; this._emit('quiz:result', { index: i, answer: q.answer, correct: ok, why: q.why }); }
  _closeQuiz() { this.quiz = null; if (this.ctx.time) this.ctx.time.scale = 1; if (this.ctx.input) this.ctx.input.menuMode = false; if (this.ctx.rules) this.ctx.rules.hold = false; this._emit('quiz:hide', {}); }

  // ---------- events ----------
  _events(dt) {
    for (const e of this.events) {
      if (e.every) { if ((e.next -= dt) <= 0 && this.ctx.player.state.speed > 4) { e.next = e.every; this._fire(e); } continue; }
      if (e.done) continue; const d = this.distTo(e.at); if (d != null && d < e.dist) { e.done = true; this._fire(e, d); }
    }
  }
  _fire(e, d) {
    const T = this.ctx.traffic?.script, a = e.at && this.anchors.get(e.at), args = { ...e.args };
    if (e.call === 'light') return this._light(a, args); if (!T || typeof T[e.call] !== 'function') return null;
    if (args.toAnchor) { delete args.toAnchor; args.ahead = clamp(d ?? 30, 16, 60); args.trigger = args.trigger ?? 34; }
    try { return T[e.call](args); } catch (err) { console.warn('mission event', e.call, err?.message); return null; }
  }
  /** arrange the lights for the approach to a junction anchor */
  _light(a, { color = 'red', secs = 8 }) {
    const S = this.ctx.signals, g = this.ctx.world?.graph; if (!S?.force || !a) return; const G = new Set(); if (a.lane.group != null) G.add(a.lane.group); for (const p of a.lane.prev || []) { const l = g.lanes.get(p); if (l?.group != null) G.add(l.group); }
    for (const id of G) { if (color === 'yellow') { S.force(id, 'yellow', 3.2); this._later(3, () => S.force(id, 'red', 9)); } else S.force(id, color, secs); }
  }
  /** driving distance to an anchor along the current plan (null when unknown) */
  distTo(id) { const n = this.nav; if (!n.plan) return null; for (let i = 0; i < n.targets.length; i++) if (n.targets[i].id === id) return n.ends[i] - n.s; return null; }

  // ---------- loop ----------
  update(dt) {
    if (!this.mode) { if (this.ctx.roadtest) this.nav.update(dt); return; }
    if (this.quiz) { const q = this.quiz; if (!q.closed && now() - q.t0 > q.secs) this.answerQuiz(-1); if (q.closed && now() - q.closed > (q.ok ? 1.8 : 4.2)) { this._closeQuiz(); this._next(); } return; }
    const p = this.ctx.player?.state; if (!p || !(dt > 0)) return;
    this.t += dt; this.nav.update(dt);
    for (let i = this.late.length - 1; i >= 0; i--) { const l = this.late[i]; if (l && (l.t -= dt) <= 0) { this.late.splice(i, 1); l.f(); if (!this.mode) return; } }
    if (this.mode === 'free') return this._free(dt, p);
    this._events(dt); const s = this.step; if (!s) return; this.stepT += dt; if (this._test(s, p, dt)) { if (s.done) this._emit('toast', { text: s.done, kind: 'good' }); /* otherwise the next objective says enough */ this._next(); }
  }
  _test(s, p, dt) {
    switch (s.type) {
      case 'check': for (const k of s.items) if (!this.done.has(k) && CHECKS[k]?.(p, this)) this.done.add(k); return s.items.every((k) => this.done.has(k)) && (!s.items.includes('stopped') || CHECKS.stopped(p));
      case 'go': return this.reached.has(s.at);
      case 'uturn': return this.reached.has(s.at) && (this.uturned || this.stepT > 5);
      case 'speed': if (p.kmh >= s.min && p.kmh <= s.max) this.hold += dt; else this.hold = Math.max(0, this.hold - dt * .5); if (this.hold >= s.hold) return true; if (!this.nav.plan ? this.anchors.size && this.stepT > 3 : this.nav.ends[0] - this.nav.s < 60) { this._emit('toast', { text: 'No room to hold that speed any longer. Moving on, minus a star.', kind: 'hint' }); this.quizWrong++; return true; } return false;
      case 'lanes': if (this.count >= s.count) return true; if (this.anchorSoon()) { if (this.stepT < 4) return true; /* the road ran out before the task began: no blame */ this._emit('toast', { text: `${this.count} of ${s.count} signalled lane changes. We run out of road here, so on we go.`, kind: 'hint' }); this.quizWrong++; return true; } return false;
      case 'reverse': { const a = this.stepAt, d = -((p.x - a.x) * -Math.sin(p.yaw) + (p.z - a.z) * -Math.cos(p.yaw)); if (p.speed > .3) { a.x = p.x; a.z = p.z; } return d >= s.dist; }
      case 'gap': { const r = this.ctx.rules; if (r?.leader && r.leadGap >= s.min) this.hold += dt; return this.hold >= s.hold || this.stepT > 60; }
      case 'park': return this._park(s, p, dt);
      case 'quiz': this._openQuiz(s); return false;
      default: console.warn('unknown step', s.type); return true;
    }
  }
  anchorSoon() { const n = this.nav; return !n.plan || (n.next && n.next.type !== 'straight' && n.next.a - n.s < 130) || (n.ends[0] - n.s < 90); }
  _park(s, p, dt) {
    const a = this.anchors.get(s.at), d = Math.hypot(p.x - a.x, p.z - a.z), R = this.ctx.rules; this.hintT = (this.hintT || 0) - dt;
    if (this.reached.has(s.at) && d > 45) { this.reached.delete(s.at); this._route(); this._emit('toast', { text: 'You went past it. Round again.', kind: 'hint' }); return false; }
    if (Math.abs(p.speed) > .1 || d > 24) { this.hold = 0; return false; }
    if ((this.hold += dt) < 1) return false;
    const say = (t) => { if (this.hintT <= 0 || (t !== this.hintSaid && this.hintT < 10)) { this.hintT = 15; this.hintSaid = t; this._emit('toast', { text: t, kind: 'hint' }); } return false; };
    if (p.wheels?.some((w) => w.surface === 'sidewalk' || w.surface === 'grass')) return say('A wheel is on the pavement. All four belong on the road.');
    const bad = R?.stopProblem?.(true, p); if (bad) return say(bad.why); const gap = R?.kerbGap?.(p); if (gap != null && gap > (s.gap ?? .8) + .04) return say(`${gap.toFixed(2)} m from the kerb. Get within ${s.gap ?? .8} m.`);
    if (!p.handbrake) return say('Handbrake on.'); if (!CHECKS.neutral(p)) return say(p.trans === 'manual' ? 'Now neutral.' : 'Now select P.');
    if (gap != null) { this.parkGap = Math.max(this.parkGap ?? 0, gap); this._emit('toast', { text: `${Math.round(gap * 100)} cm from the kerb.${gap <= .25 ? ' Textbook.' : ' The rule is 25 cm.'}`, kind: 'good' }); }
    this.reached.add(s.at); if (this.nav.targets[0]?.id === s.at) { this.nav.targets.shift(); this.nav.ends?.shift(); if (!this.nav.targets.length) this.nav.clear(); } return true;
  }

  // ---------- free drive: "Lái tự do" ----------
  startFree(a = {}) {
    this.stop(); this.mode = 'free'; this.t = 0; this.bonus = 0; this.freeViol = 0; this.trips = 0; this.evT = 45; this.chaos = a.chaos ?? .35; const r = this.ctx.rules; if (r) { r.enabled = true; r.reset?.(); r.hold = false; } this.ctx.traffic?.script?.setChaos?.(this.chaos);
    if (this.ctx.world?.graph) this.nextDestination(); this._emit('mission:objective', { index: 0, total: 0, text: this.dest ? `Free drive. Head for ${this.dest.name}` : 'Free drive', textVi: 'Lái tự do', type: 'free' });
  }
  nextDestination() {
    const ix = indexFor(this.ctx.world), h = this.nav.here(); if (!ix || !h) return null; const d = randomDestination(ix, h); if (!d) return null;
    let poi = null, b = 90; for (const q of ix.map.pois || []) { if (!q.name || /bus/.test(q.kind || '')) continue; const e = Math.hypot(q.x - d.x, q.z - d.z); if (e < b) { b = e; poi = q.name; } } const road = ix.roads.get(d.lane.road)?.name;
    this.dest = { x: d.x, z: d.z, name: [poi, road].filter(Boolean).join(', ') || 'somewhere without a name' }; this.freeViol = 0; this.nav.goTo({ lane: d.lane, s: d.s, onReach: () => this._arrived() }); return this.dest;
  }
  _newDest() { if (this.nextDestination()) this._emit('mission:objective', { index: this.trips, total: 0, text: `Next stop: ${this.dest.name}`, textVi: 'Điểm đến tiếp theo', type: 'free' }); }
  _arrived() { this.trips++; const clean = !this.freeViol, x = this._addXp(clean ? 30 : 10); this._emit('praise', { title: clean ? 'Arrived, spotless' : 'Arrived, with paperwork', amount: x.xp }); if (x.rankUp) this._emit('toast', { text: `New rank: ${x.rankVi} (${x.rank})`, kind: 'good' }); this._later(4, () => this._newDest()); }
  _free(dt, p) {
    // some dead ends offer no destination: ask again from further along instead of leaving the driver without one
    if (this.nav.plan || this.late.length || !this.ctx.world?.graph) this.destT = 6; else if ((this.destT = (this.destT ?? 6) - dt) <= 0) { this.destT = 6; this._newDest(); }
    if ((this.evT -= dt) > 0 || p.speed < 6 || this.ctx.rules?.inJ) return; this.evT = 50 + Math.random() * 70; const T = this.ctx.traffic?.script; if (!T) return;
    const L = [['cutIn', { side: 'right' }], ['cutIn', { side: 'right' }], ['brakeAhead', { ahead: 24 }], ['pedDart', { ahead: 30, speed: 1.8 }], ['carDoor', { ahead: 40 }], ['busPull', { ahead: 46 }], ['reverseOut', { ahead: 36 }], ['wrongWay', { ahead: 85 }], ['ambulance', { behind: 95 }]], [f, q] = L[Math.floor(Math.random() * L.length)];
    if (typeof T[f] === 'function') try { T[f](q); } catch (e) { console.warn('free event', f, e?.message); }
  }
}

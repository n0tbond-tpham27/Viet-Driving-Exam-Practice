// Driving HUD. DOM is written only when a shown value changes.
import { h, icon, signFig, violationFig, fineText } from './dom.js';
import { renderRoads } from './minimap.js';

const TURN = { left: 'Turn left', right: 'Turn right', through: 'Straight on', uturn: 'U-turn', straight: 'Straight on', rb: 'Roundabout', arrive: 'Arriving' };
const ICON = { straight: 'through', rb: 'uturn', arrive: 'star' };

export class HUD {
  constructor(ui) {
    this.ui = ui; this.ctx = ui.ctx; this.c = new Map(); this.timers = []; this.t = 0; this.mapT = 0; this.slowT = 0; this.sampleT = 0;
    this.exam = null; this.score = null; this.violations = []; this.penalties = []; this.path = []; this.street = null; this.limit = null; this.light = null; this.last = null; this.hint = null;
    const tell = (label, cls = '') => h('span.tell', { class: cls }, label, h('kbd'));
    this.tells = {
      left: h('span.tell.arr.pos.blink', icon('left')), right: h('span.tell.arr.pos.blink', icon('right')),
      belt: tell('BELT', 'neg'), hand: tell('P-BRAKE', 'neg'), engine: tell('ENGINE OFF', 'neg'),
      low: tell('LIGHTS', 'pos opt2'), high: tell('HIGH', 'opt2'), wipers: tell('WIPER', 'opt2'),
    };
    this.speed = h('div.num'); this.limitEl = h('div.limit', { 'aria-label': 'speed limit' }, h('span')); this.gear = h('span'); this.gearSub = h('small');
    this.turnIcon = h('div'); this.turnDist = h('div.num'); this.turnText = h('div');
    this.turn = h('div.box.turn', this.turnIcon, this.turnDist, this.turnText);
    this.streetEl = h('div.plate.street');
    this.lamp = h('i'); this.count = h('div.num');
    this.lightEl = h('div.box.light', this.lamp, this.count, h('div.sm.dim', 'seconds'));
    this.objText = h('div'); this.obj = h('div.box', this.objText);
    this.scoreNum = h('span.num'); this.scoreLabel = h('span.dim.sm'); this.scoreEl = h('div.box.score', this.scoreNum, this.scoreLabel);
    this.side = h('div.side'); this.toasts = h('div.side.toasts');
    this.sub = h('div.box.sub'); this.praise = h('div.praise');
    this.canvas = h('canvas.map', { width: 300, height: 300 });
    this.quiz = h('div.box.quiz'); this.brief = h('div.box.brief');
    this.danger = h('div.box.danger', { role: 'alert' }, h('h2', 'Tình huống nguy hiểm'), h('div', 'Emergency: brake now, then switch on the hazard lights.'));
    this.el = h('div.hud', { hidden: true },
      h('div.obj', this.obj, this.scoreEl),
      h('div.top', this.turn, this.streetEl, this.lightEl),
      this.side, this.toasts,
      h('div.bottom', this.praise, this.sub),
      this.brief, this.quiz, this.danger,
      h('div.dash',
        h('div.box.speed', this.speed, h('div.dim.sm', 'km/h'), this.limitEl),
        h('div.box', h('div.gear', this.gear, this.gearSub)),
        h('div.box', h('div.tells', this.tells.left, this.tells.right, this.tells.belt, this.tells.hand), h('div.tells', this.tells.engine, this.tells.low, this.tells.high, this.tells.wipers))),
      this.canvas);
    for (const e of [this.turn, this.streetEl, this.lightEl, this.obj, this.limitEl, this.sub, this.praise, this.quiz, this.brief, this.danger]) e.hidden = true;
  }

  // write helpers
  set(key, v, fn) { if (this.c.get(key) !== v) { this.c.set(key, v); fn(v); } }
  text(key, el, v) { this.set(key, v, () => { el.textContent = v; }); }
  show(key, el, on) { this.set(key, !!on, () => { el.hidden = !on; }); }

  listen(bus) {
    const on = (t, f) => this.ui.off.push(bus.on(t, f));
    on('violation', (v) => this.violation(v));
    on('toast', (d) => this.toast(d.text, d.kind));
    on('praise', (d) => { this.praise.textContent = d.amount ? `${d.title} +${d.amount}` : d.title; this.praise.hidden = false; this.c.delete('praise'); this.after('praise', 3, () => { this.praise.hidden = true; }); });
    on('say', (d) => this.say(d));
    on('mission:start', (d) => { this.reset(); this.objective(d?.objective || d?.title); });
    on('mission:brief', (d = {}) => {
      this.brief.textContent = '';
      this.brief.append(h('h2', this.ui.tx(d.title, d.titleVi)), h('p', d.brief || ''), d.objectives?.length ? h('p.dim.sm', [].concat(d.objectives).map((o) => o.text || o).join('. ')) : '');
      this.brief.hidden = false; this.after('brief', 10, () => { this.brief.hidden = true; });
    });
    on('quiz:show', (d) => this.quizShow(d));
    on('quiz:select', (d) => this.quizOptions?.forEach((b, i) => b.classList.toggle('sel', i === d.index)));
    on('quiz:result', (d) => this.quizResult(d));
    on('quiz:hide', () => this.quizHide());
    on('mission:objective', (d) => {
      if (typeof d === 'string' || !d) return this.objective(d);
      const en = d.text || d.title, vi = d.textVi, m = this.ctx.settings?.get('hints');
      this.objective([d.total > 1 && d.index != null ? `${Math.min(d.total, d.index + 1)}/${d.total}` : '', m === 'vi' && vi ? vi : en, d.hint ? `\n${d.hint}` : ''].join(' ').trim());
    });
    on('exam:start', (d) => { this.reset(); this.exam = d || {}; this.score = d?.score ?? 100; this.objective(d?.title); });
    on('exam:step', (d = {}) => {
      if (d.status === 'done') return;
      const n = d.index ?? d.n;
      this.stepHead = [d.kind !== 'road' && n != null ? `Bài ${n}.` : '', d.title || d.titleVi || ''].join(' ').trim();
      this.stepHint(d.hint);
    });
    on('exam:hint', (d) => this.stepHint(d));
    on('exam:parked', () => this.stepHint(this.ctx.exam?.state?.hint));
    on('exam:penalty', (d = {}) => {
      const p = this.ctx.player?.state, lost = Math.abs(d.points ?? 5);
      this.penalties.push({ ...d, points: lost, disqualified: !!d.disqualified, x: d.x ?? p?.x, z: d.z ?? p?.z });
      this.score = d.score ?? (this.score ?? 100) - lost;
      this.card(h('div.box.viol', h('span.chip', d.disqualified ? 'LOẠI' : `−${lost}`), h('div', h('div', d.titleVi || d.title || d.text || d.code), d.titleVi && d.title ? h('div.dim.sm', d.title) : null)), 6);
    });
    on('exam:end', () => { this.objective(null); });
    on('mission:end', () => { this.objective(null); });
  }

  quizShow(d = {}) {
    const m = this.ctx.settings?.get('hints') || 'both';
    this.quizClock = h('span.num'); this.quizLeft = d.seconds || 0; this.quizWhy = h('p.sm');
    this.quizOptions = (d.options || []).map((o, i) => h('button.btn.ans', { type: 'button', class: i === d.index ? 'sel' : '', onclick: () => this.ctx.missions?.answerQuiz?.(i) }, h('i', 'ABC'[i]), h('div', o)));
    this.quiz.textContent = '';
    this.quiz.append(h('div', { style: 'display:flex;gap:.8em;align-items:center' }, d.sign ? signFig(this.ctx, d.sign) : '',
      h('div.grow', { style: 'flex:1' }, h('b', m === 'vi' ? d.qVi || d.q : d.q), m === 'both' && d.qVi ? h('div.dim.sm', d.qVi) : ''), this.quizClock), ...this.quizOptions, this.quizWhy);
    this.quiz.hidden = false; this.brief.hidden = true; this.c.delete('quizt');
  }
  quizResult(d = {}) {
    this.quizLeft = 0;
    this.quizOptions?.forEach((b, i) => { b.classList.remove('sel'); b.classList.toggle('ok', i === d.answer); b.classList.toggle('bad', i === d.index && !d.correct); });
    if (this.quizWhy) this.quizWhy.textContent = `${d.correct ? 'Right.' : 'Wrong.'} ${d.why || ''}`;
    this.after('quiz', 6, () => this.quizHide());
  }
  quizHide() { this.quiz.hidden = true; this.quizOptions = null; this.quizLeft = 0; this.timers = this.timers.filter((t) => t.key !== 'quiz'); }

  reset() {
    this.quizHide(); this.brief.hidden = true;
    this.violations = []; this.penalties = []; this.path = []; this.exam = null; this.score = null; this.last = null; this.t = 0; this.timers = [];
    this.side.textContent = ''; this.toasts.textContent = ''; this.sub.hidden = this.praise.hidden = true; this.c.delete('sub'); this.c.delete('praise');
    this.objective(null);
  }
  endSession() {
    const s = { violations: this.violations.slice(), penalties: this.penalties.slice(), path: this.path.slice(), time: this.t, score: this.score ?? undefined };
    this.exam = null; this.score = null;
    return s;
  }
  enter(p) { if (p?.reset) this.reset(); this.c.clear(); this.mapT = this.slowT = 0; this.paint(); }
  // hints are plain text (road test) or {en, vi} (yard)
  stepHint(q) {
    const t = q && typeof q === 'object' ? (this.ctx.settings?.get('hints') === 'vi' ? q.vi || q.en : q.en || q.vi) : q;
    this.objective((this.stepHead || '') + (t ? `\n${t}` : ''));
  }
  objective(text) { this.objText.textContent = text || ''; this.obj.hidden = !text; }
  after(key, sec, fn) { this.timers = this.timers.filter((t) => t.key !== key); this.timers.push({ key, left: sec, fn }); }

  card(el, sec) {
    this.side.prepend(el);
    while (this.side.children.length > 2) this.side.lastChild.remove();
    this.after(el, sec, () => el.remove());
  }
  toast(text, kind = '') {
    if (!text) return;
    const el = h('div.box.toast', { class: kind === 'error' ? 'bad' : kind, role: 'status' }, text);
    this.toasts.append(el);
    while (this.toasts.children.length > 3) this.toasts.firstChild.remove();
    this.after(el, 4.5, () => el.remove());
  }
  say(d = {}) {
    const m = this.ctx.settings?.get('hints') || 'both';
    const en = d.en || d.textEn || this.ui.data.exam?.roadTest?.commands?.list?.find((c) => d.text && c.vi.toLowerCase() === d.text.toLowerCase().replace(/[.!]$/, ''))?.en;
    this.sub.textContent = '';
    this.sub.append(d.lang === 'en' ? d.text : (m === 'en' && en ? en : d.text));
    if (m === 'both' && en && d.lang !== 'en') this.sub.append(h('div.dim.sm', en));
    this.sub.hidden = !d.text;
    this.after('sub', 2 + (d.text?.length || 0) * .07, () => { this.sub.hidden = true; });
  }

  violation(v = {}) {
    this.violations.push(v);
    if (this.exam) return; // the exam shows its own -5 chip
    this.last = v;
    if (this.ctx.settings?.get('lawPopups') === false) { this.toast(v.title || v.code, 'bad'); return; }
    const money = fineText(v.fineMin || null, v.fineMax), unsure = v.verified === false;
    this.card(h('div.box.viol', violationFig(this.ctx, v),
      h('div', h('h3', this.ui.tx(v.title || v.code, v.titleVi)), v.article ? h('div.dim.sm', v.article) : null,
        h('div.fine', money ? h('span.neg', money) : null, v.points ? h('span', `−${v.points} licence points`) : null, unsure && (money || v.points) ? h('span.dim', '(unconfirmed)') : null),
        v.explain ? h('button.btn.sm', { type: 'button', style: 'margin-top:.5em;pointer-events:auto', onclick: () => this.why() }, 'Why? (A / Enter)') : null)), 9);
  }
  why() {
    const v = this.last;
    if (!v?.explain) return;
    this.last = null; this.ui.emit('pause'); this.ui.show('why', { violation: v });
  }

  update(dt) {
    this.t += dt;
    for (let i = this.timers.length - 1; i >= 0; i--) { const t = this.timers[i]; if ((t.left -= dt) <= 0) { this.timers.splice(i, 1); t.fn(); } }
    this.paint();
    if (this.quizLeft > 0) { this.quizLeft = Math.max(0, this.quizLeft - dt); this.text('quizt', this.quizClock, String(Math.ceil(this.quizLeft))); }
    if ((this.slowT -= dt) <= 0) { this.slowT = .25; this.locate(); }
    if ((this.mapT -= dt) <= 0) { this.mapT = .1; this.drawMap(); }
    const p = this.ctx.player?.state;
    if (p && this.exam && (this.sampleT -= dt) <= 0) { this.sampleT = .25; if (this.path.length < 8000) this.path.push([p.x, p.z]); }
  }

  paint() {
    this.set('inset', !!this.ctx.exam?.state?.inset, (on) => this.el.classList.toggle('inset', on)); // the overhead view takes the bottom right
    this.set('min', this.ctx.settings?.get('hud') === 'minimal', (on) => this.el.classList.toggle('minimal', on));
    this.show('danger', this.danger, this.exam && this.ctx.exam?.state?.danger);
    const p = this.ctx.player?.state;
    if (p) {
      const kmh = Math.round(Math.abs(p.kmh ?? 0));
      this.text('kmh', this.speed, String(kmh));
      this.set('hot', this.limit != null && kmh > this.limit, (v) => this.speed.classList.toggle('hot', v));
      const g = p.gear === -1 ? 'R' : p.gear === 0 ? 'N' : String(p.gear);
      this.text('gear', this.gear, p.trans === 'manual' ? g : p.selector || 'N');
      this.text('gsub', this.gearSub, p.trans === 'manual' ? 'manual' : 'auto');
      const s = p.signal;
      this.flag('left', s === 'left' || s === 'hazard'); this.flag('right', s === 'right' || s === 'hazard');
      this.set('kbd', this.ctx.input?.state.device, () => this.tagKeys());
      this.flag('belt', !p.seatbelt); this.flag('hand', p.handbrake); this.flag('engine', !p.engineOn);
      this.flag('low', p.lowBeam); this.flag('high', p.highBeam); this.flag('wipers', p.wipers > 0);
    }
    this.show('lim', this.limitEl, this.limit);
    if (this.limit) this.text('limn', this.limitEl.firstChild, String(this.limit));
    const lic = this.ctx.rules?.licence;
    if (this.exam) { this.text('score', this.scoreNum, String(this.ctx.exam?.state?.score ?? this.score ?? 100)); const tl = this.ctx.exam?.state?.stepTimeLeft ?? this.ctx.exam?.state?.timeLeft; this.text('scorel', this.scoreLabel, tl != null ? `exam score, ${Math.max(0, Math.ceil(tl))} s left` : 'exam score'); }
    else { this.text('score', this.scoreNum, String(lic?.points ?? this.ctx.save?.get('licence')?.points ?? 12)); this.text('scorel', this.scoreLabel, 'licence points'); }
    const nav = this.ctx.missions?.nav || this.ctx.exam?.nav;
    this.show('turn', this.turn, nav?.turn);
    if (nav?.turn) {
      this.set('ticon', nav.turn, (t) => { this.turnIcon.textContent = ''; this.turnIcon.append(icon(ICON[t] || t)); });
      this.text('tdist', this.turnDist, nav.dist != null ? (nav.dist > 950 ? (nav.dist / 1000).toFixed(1) + ' km' : Math.max(0, Math.round(nav.dist / 10) * 10) + ' m') : '');
      this.text('ttext', this.turnText, (this.ctx.settings?.get('hints') === 'vi' && nav.textVi) || nav.text || (TURN[nav.turn] || nav.turn) + (nav.street ? ` into ${nav.street}` : ''));
    }
    const L = this.light, lit = L && p && Math.abs(p.speed) < .5;
    this.show('light', this.lightEl, lit);
    if (lit) {
      const st = this.ctx.signals?.state(L);
      if (st) {
        this.set('lcol', st.color, (c) => { this.lamp.style.background = { green: '#2fd06f', yellow: '#ffcc00', red: '#ff3b4e' }[c] || '#777'; this.lamp.setAttribute('aria-label', c); });
        this.text('lrem', this.count, String(Math.ceil(st.remaining ?? 0)));
      }
    }
  }
  // the key or wheel button that clears each warning, for whatever is being used to drive
  tagKeys() {
    const I = this.ctx.input; if (!I?.getBindings) return;
    const kb = I.state.device === 'keyboard', m = new Map(I.getBindings().map((b) => [b.action, b]));
    for (const [t, a] of [['belt', 'seatbelt'], ['hand', 'handbrake'], ['engine', 'engine']]) { const b = m.get(a); this.tells[t].lastChild.textContent = (kb ? b.keys[0] || b.keys[1] : (b.wheel || b.gamepad).split(' / ')[0]) || ''; }
  }
  flag(k, v) { this.set('f' + k, !!v, (on) => this.tells[k].classList.toggle('on', on)); }

  // street name, speed limit and the signal ahead, a few times a second
  locate() {
    const w = this.ctx.world, g = w?.graph, p = this.ctx.player?.state;
    let name = null, limit = null, light = null;
    if (g && p) {
      try {
        const at = g.locate(p.x, p.z, p.yaw, this.hint);
        if (at) {
          this.hint = at.lane?.id ?? at.lane;
          const lane = typeof at.lane === 'object' ? at.lane : g.lanes.get(at.lane);
          const road = lane?.roadRef || (typeof at.road === 'object' && at.road) || g.roads?.get?.(at.road ?? lane?.road);
          name = road?.name || null;
          limit = g.speedLimitAt?.(this.hint, at.s) ?? lane?.speed ?? null;
          if (at.distToStop != null && at.distToStop < 40 && at.distToStop > -3) light = lane?.group || (lane?.next || []).map((id) => g.lanes.get(id)?.group).find(Boolean) || null;
        }
      } catch (e) { if (!this.warned) { this.warned = true; console.warn('hud locate', e); } }
    }
    this.limit = this.ctx.rules?.limit ?? limit; this.light = light;
    this.show('st', this.streetEl, name);
    if (name) this.text('stn', this.streetEl, name);
  }

  drawMap() {
    const w = this.ctx.world, p = this.ctx.player?.state;
    const has = !!(w && p && (w.graph || w.bounds));
    this.show('map', this.canvas, has && !(this.exam && w.id === 'yard'));
    if (!has) return;
    if (this.mapWorld !== w) {
      this.mapWorld = w;
      const b = Array.isArray(w.bounds) ? w.bounds : w.bounds ? [w.bounds.minx ?? w.bounds.min?.x, w.bounds.minz ?? w.bounds.min?.z, w.bounds.maxx ?? w.bounds.max?.x, w.bounds.maxz ?? w.bounds.max?.z] : [-500, -500, 500, 500];
      this.base = renderRoads(b, w.graph ? [...w.graph.lanes.values()] : [], 3000);
    }
    const g = this.canvas.getContext('2d'), m = this.base, k = 1.35 / m.scale; // ~220 m across
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, 300, 300);
    g.translate(150, 195); g.rotate(p.yaw); g.scale(k, k);
    g.translate(-(p.x - m.x0) * m.scale, -(p.z - m.z0) * m.scale);
    g.drawImage(m.canvas, 0, 0);
    const route = this.ctx.missions?.nav?.route;
    if (route?.length) {
      g.strokeStyle = '#ffcc00'; g.lineWidth = 4 * m.scale; g.beginPath();
      for (let i = 0; i < route.length; i++) g[i ? 'lineTo' : 'moveTo']((route[i][0] - m.x0) * m.scale, (route[i][1] - m.z0) * m.scale);
      g.stroke();
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#ffcc00'; g.strokeStyle = '#111'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(150, 180); g.lineTo(162, 208); g.lineTo(150, 201); g.lineTo(138, 208); g.closePath(); g.stroke(); g.fill();
  }

  dispose() { this.el.remove(); }
}

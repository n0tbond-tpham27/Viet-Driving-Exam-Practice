// Game audio. Everything except the voice clips is synthesised at runtime.
import { noiseBuffer, loop, gain, filter, osc, wave, glide, ping, burst } from './synth.js';
import { TrafficAudio } from './traffic.js';
import { Voice } from './voice.js';

const BASE = new URL('../../', import.meta.url).href;
const OPEN = 19000;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

export class AudioSys {
  /** opts.context: use an existing (e.g. Offline) context; opts.base: asset root URL. */
  constructor(ctx = {}, opts = {}) {
    this.ctx = ctx; this.ac = null; this.off = [];
    this.voice = new Voice(opts.base ?? BASE, on => this.duck(on));
    this.prev = { engineOn: false, stalled: false, handbrake: undefined, sidewalk: [false, false, false, false] };
    this.tick = 0; this.tock = false; this.chime = 0; this.chimes = 0; this.wipe = 0; this.thudAt = -1; this.stallAt = -9; this.startAt = -9;

    const on = (t, f) => { const u = ctx.bus?.on(t, f); if (u) this.off.push(u); };
    on('say', m => this.voice.say(m));
    on('collision', m => this.collision(m));
    on('engine:start', () => this.starter());
    on('engine:stall', () => this.stall());
    on('violation', () => this.beep('violation'));
    on('exam:penalty', () => this.beep('penalty'));
    on('exam:step', () => this.beep('step'));
    on('exam:start', () => this.beep('start'));
    on('praise', () => this.beep('praise'));
    on('rail:crossing', m => this.setCrossingBell(m?.active, m?.x, m?.z));
    on('railway', m => this.setCrossingBell(m?.active, m?.x, m?.z));
    on('npcHorn', m => this.traffic?.npcHorn(m, ctx.player?.state));
    on('npcSiren', m => this.traffic?.setSiren(m));
    on('mission:end', () => this.voice.clear());
    for (const k of ['master', 'engine', 'traffic', 'voice', 'ui']) {
      const u = ctx.settings?.onChange?.('volume.' + k, () => this.volumes());
      if (u) this.off.push(u);
    }

    if (opts.context) this.init(opts.context);
    else if (typeof window !== 'undefined') {
      this.gesture = () => this.unlock();
      for (const e of ['pointerdown', 'keydown', 'touchend']) window.addEventListener(e, this.gesture, true);
    }
  }

  /** Call from any user gesture; automatic for pointer/key events (wheel buttons do not count in Chrome). */
  unlock() {
    if (!this.ac) {
      const C = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!C) return;
      this.init(new C({ latencyHint: 'interactive' }));
    }
    if (this.ac.state === 'suspended') this.ac.resume?.();
    if (this.ac.state === 'running' && this.gesture) {
      for (const e of ['pointerdown', 'keydown', 'touchend']) window.removeEventListener(e, this.gesture, true);
      this.gesture = null;
    }
  }
  get unlocked() { return this.ac?.state === 'running'; }

  init(ac) {
    this.ac = ac;
    this.white = noiseBuffer(ac, 2.3); this.brown = noiseBuffer(ac, 3.1, 'brown');
    const limiter = ac.createDynamicsCompressor();
    limiter.threshold.value = -8; limiter.ratio.value = 12; limiter.attack.value = 0.003;
    limiter.connect(ac.destination);
    this.master = gain(ac, 0.8, limiter);
    this.duckGain = gain(ac, 1, this.master);
    // buses: engine (own car), outside (muffled in cockpit), ui (cabin), voice
    this.engineLP = filter(ac, 'lowpass', OPEN, 0.5, this.engineBus = gain(ac, 0.7, this.duckGain));
    this.outLP = filter(ac, 'lowpass', OPEN, 0.5, this.outBus = gain(ac, 0.7, this.duckGain));
    this.ui = gain(ac, 0.6, this.master);
    this.voiceBus = gain(ac, 1, this.master);
    this.buildEngine(); this.buildRoad(); this.buildCabin();
    this.traffic = new TrafficAudio(ac, this.outLP, this.brown);
    this.volumes();
    this.voice.attach(ac, this.voiceBus);
  }

  volumes() {
    if (!this.ac) return;
    const v = (k, d) => this.ctx.settings?.get('volume.' + k) ?? d;
    glide(this.ac, this.master.gain, v('master', .8));
    glide(this.ac, this.engineBus.gain, v('engine', .7));
    glide(this.ac, this.outBus.gain, v('traffic', .7));
    glide(this.ac, this.ui.gain, v('ui', .6));
    glide(this.ac, this.voiceBus.gain, v('voice', 1));
    this.voice.volume = v('voice', 1) * v('master', .8);
  }
  duck(on) { if (this.ac) glide(this.ac, this.duckGain.gain, on ? 0.45 : 1, on ? 0.08 : 0.3); }

  buildEngine() {
    const ac = this.ac;
    this.engine = gain(ac, 0, this.engineLP);
    this.rough = gain(ac, 1, this.engine);
    // fundamental = one 4-stroke cycle (rpm/120); 4 cylinders make harmonic 4, 8, 12... dominant
    const soft = wave(ac, [.06, .12, .07, 1, .06, .1, .05, .42, .03, .05, .02, .16, .01, .02, .01, .07]);
    const hard = wave(ac, [.1, .25, .14, 1, .12, .3, .1, .8, .07, .18, .06, .55, .04, .1, .03, .38, .02, .05, .02, .22, .01, .02, .01, .14]);
    this.softGain = gain(ac, 0.5, this.rough); this.hardGain = gain(ac, 0, this.rough);
    this.softOsc = osc(ac, soft, 7, this.softGain); this.hardOsc = osc(ac, hard, 7, this.hardGain);
    this.intakeBP = filter(ac, 'bandpass', 600, 1.2, this.intake = gain(ac, 0, this.engine));
    loop(ac, this.white).connect(this.intakeBP);
    // irregular firing at idle
    this.jitter = gain(ac, 0.3, this.rough.gain);
    loop(ac, this.brown, 1.7).connect(filter(ac, 'lowpass', 28, 0.7, this.jitter));
  }

  buildRoad() {
    const ac = this.ac;
    const layer = (buf, type, freq, q, to, rate) => {
      const g = gain(ac, 0, to), f = filter(ac, type, freq, q, g);
      loop(ac, buf, rate).connect(f);
      return { g, f };
    };
    this.tyre = layer(this.brown, 'lowpass', 400, 0.7, this.engineLP);
    this.hiss = layer(this.white, 'bandpass', 1400, 0.6, this.engineLP, 0.8);
    this.spray = layer(this.white, 'highpass', 2600, 0.5, this.engineLP, 1.1);
    this.skid = layer(this.white, 'bandpass', 950, 9, this.outBus);
    this.wind = layer(this.brown, 'bandpass', 500, 0.5, this.master, 0.7);
    this.rain = layer(noiseBuffer(ac, 2.7, 'rain'), 'bandpass', 2200, 0.5, this.duckGain);
  }

  buildCabin() {
    const ac = this.ac;
    this.hornGain = gain(ac, 0, this.ui);
    const lp = filter(ac, 'lowpass', 2800, 0.7, this.hornGain);
    osc(ac, 'sawtooth', 415, lp); osc(ac, 'sawtooth', 522, lp);
  }

  // ---- one-shots ----
  beep(kind = 'step') {
    if (!this.ac) return;
    const a = this.ac, o = this.ui;
    if (kind === 'violation') { ping(a, o, 'square', 330, 330, .14, .16); ping(a, o, 'square', 247, 247, .22, .16, .16); }
    else if (kind === 'penalty') { for (let i = 0; i < 3; i++) ping(a, o, 'square', 880, 880, .09, .14, i * .13); }
    else if (kind === 'praise') { ping(a, o, 'sine', 784, 784, .18, .25); ping(a, o, 'sine', 1175, 1175, .35, .25, .12); }
    else if (kind === 'start') ping(a, o, 'square', 1000, 1000, .7, .18);
    else ping(a, o, 'square', 1200, 1200, .12, .14);
  }
  /** menu feedback: a small tick, a slightly higher one for select */
  menu(action) { if (this.ac) ping(this.ac, this.ui, 'triangle', action === 'confirm' ? 1250 : action === 'back' ? 620 : 900, action === 'confirm' ? 1500 : 700, .045, .1); }
  handbrakeClick(up) {
    if (!this.ac) return;
    for (let i = 0; i < (up ? 6 : 2); i++) burst(this.ac, this.white, this.ui, 'bandpass', 2600, 4, .03, up ? .5 : .7, i * .045);
  }
  thud(strength = 0.5) {
    if (!this.ac) return;
    const s = clamp(strength, 0.1, 1);
    ping(this.ac, this.ui, 'sine', 110, 38, .28, .8 * s);
    burst(this.ac, this.brown, this.ui, 'lowpass', 500, .7, .22, 1.2 * s);
  }
  door() { this.thud(0.45); if (this.ac) burst(this.ac, this.white, this.ui, 'bandpass', 1800, 2, .05, .25, .02); }
  collision(m) {
    if (!this.ac) return;
    const s = clamp(Math.abs(m?.speed ?? 3) / 10, 0.15, 1);
    this.thud(s);
    if (m?.with !== 'curb' && m?.with !== 'ped' && s > 0.25) {
      burst(this.ac, this.white, this.ui, 'bandpass', 2400, .8, .5 * s + .1, .7 * s, .01);
      for (let i = 0; i < 5; i++) ping(this.ac, this.ui, 'triangle', 1500 + Math.random() * 2500, 900, .12, .12 * s, .05 + Math.random() * .25);
    }
  }
  starter() {
    if (!this.ac || this.ac.currentTime - this.startAt < 1) return;
    const a = this.ac;
    this.startAt = a.currentTime;
    for (let i = 0; i < 8; i++) {
      ping(a, this.engineBus, 'sawtooth', 190 + i * 4, 120, .085, .22, i * .085);
      burst(a, this.brown, this.engineBus, 'lowpass', 300, .7, .08, .6, i * .085);
    }
  }
  stall() {
    if (!this.ac || this.ac.currentTime - this.stallAt < 1) return;
    this.stallAt = this.ac.currentTime;
    let t = 0;
    for (let i = 0; i < 4; i++) {
      burst(this.ac, this.brown, this.engineBus, 'lowpass', 380 - i * 50, 1, .12, 1.3 - i * .22, t);
      ping(this.ac, this.engineBus, 'sine', 80 - i * 10, 35, .13, .5 - i * .08, t);
      t += .11 + i * .05;
    }
  }
  setCrossingBell(active, x, z) { this.traffic?.crossing(active, x, z); }
  say(m) { this.voice.say(m); }

  // ---- per frame ----
  isCockpit(s) {
    const p = this.ctx.player, mode = p?.cameraMode ?? p?.view;
    if (typeof mode === 'string') return mode === 'cockpit';
    const c = this.ctx.camera?.position;
    return !c || !s || ((c.x - s.x) ** 2 + (c.z - s.z) ** 2 < 2 && c.y - (s.y || 0) < 2);
  }

  listener() {
    const cam = this.ctx.camera, L = this.ac.listener;
    if (!cam?.matrixWorld) return;
    const e = cam.matrixWorld.elements;
    if (L.positionX) {
      const a = this.ac;
      glide(a, L.positionX, e[12], .03); glide(a, L.positionY, e[13], .03); glide(a, L.positionZ, e[14], .03);
      glide(a, L.forwardX, -e[8], .03); glide(a, L.forwardY, -e[9], .03); glide(a, L.forwardZ, -e[10], .03);
      glide(a, L.upX, e[4], .03); glide(a, L.upY, e[5], .03); glide(a, L.upZ, e[6], .03);
    } else { L.setPosition(e[12], e[13], e[14]); L.setOrientation(-e[8], -e[9], -e[10], e[4], e[5], e[6]); }
  }

  update(dt) {
    const ac = this.ac, s = this.ctx.player?.state;
    if (!ac) return;
    const paused = !s || this.ctx.time?.scale === 0 || this.ctx.ui?.blocking || (this.ctx.mode ?? 'drive') !== 'drive';
    glide(ac, this.engineBus.gain, paused ? 0 : this.ctx.settings?.get('volume.engine') ?? .7, .08);
    glide(ac, this.outBus.gain, paused ? 0 : this.ctx.settings?.get('volume.traffic') ?? .7, .08);
    if (paused) {
      glide(ac, this.hornGain.gain, 0, .02); glide(ac, this.wind.g.gain, 0, .1); glide(ac, this.rain.g.gain, 0, .1);
      return;
    }
    const cockpit = this.isCockpit(s), p = this.prev;
    const speed = Math.abs(s.speed || 0), thr = clamp(s.throttle || 0, 0, 1), rpm = s.rpm || 0;
    const env = this.ctx.env, wet = env?.wetness ?? 0;
    const raining = (env?.weather ?? this.ctx.settings?.get('weather')) === 'rain';
    const night = env?.isNight ?? this.ctx.settings?.get('time') === 'night';

    // engine
    if (s.engineOn && !p.engineOn) this.starter();
    if (s.stalled && !p.stalled) this.stall();
    p.engineOn = !!s.engineOn; p.stalled = !!s.stalled;
    const cranking = ac.currentTime - this.startAt < 0.65;
    const run = s.engineOn && !cranking;
    const rev = clamp((rpm - 800) / 5200, 0, 1);
    const f0 = Math.max(300, rpm) / 120;
    glide(ac, this.softOsc.frequency, f0, .03); glide(ac, this.hardOsc.frequency, f0 * 1.003, .03);
    glide(ac, this.engine.gain, run ? 0.2 + rev * 0.26 + thr * 0.1 : 0, run ? .08 : .12);
    glide(ac, this.softGain.gain, 0.75 - thr * 0.45);
    glide(ac, this.hardGain.gain, 0.1 + thr * 0.6 + rev * 0.2);
    glide(ac, this.intakeBP.frequency, 350 + rev * 1900);
    glide(ac, this.intake.gain, 0.03 + thr * (0.12 + rev * 0.3));
    glide(ac, this.jitter.gain, rpm < 1100 ? 0.9 : Math.max(0.12, 0.9 - (rpm - 1100) / 1200));
    glide(ac, this.engineLP.frequency, cockpit ? 900 + rev * 2200 + thr * 900 : OPEN, .08);
    glide(ac, this.outLP.frequency, cockpit ? 1700 : OPEN, .12);

    // road surface
    const w = this.ctx.world;
    const surf = w?.surface?.(s.x, s.z) ?? 'asphalt';
    const sp = clamp(speed / 30, 0, 1);
    const coarse = surf === 'grass' || surf === 'sidewalk' || surf === 'rail';
    glide(ac, this.tyre.f.frequency, coarse ? 260 : 320 + speed * 22, .1);
    glide(ac, this.tyre.g.gain, Math.min(1, speed / 3) * sp ** 0.6 * (coarse ? 1.4 : 0.55), .1);
    glide(ac, this.hiss.f.frequency, surf === 'grass' ? 3200 : surf === 'concrete' ? 2100 : 1300, .1);
    glide(ac, this.hiss.g.gain, sp * (surf === 'grass' ? 0.3 : surf === 'concrete' ? 0.12 : 0.07), .1);
    glide(ac, this.spray.g.gain, wet * sp * 0.3, .15);
    const lat = Math.abs(s.ay || 0), slip = Math.max((lat - (6 - wet * 2)) / 3, (-(s.ax || 0) * Math.sign(s.speed || 1) - (7 - wet * 2)) / 2);
    glide(ac, this.skid.g.gain, speed > 4 ? clamp(slip, 0, 1) * (wet > .5 ? .3 : .6) : 0, .05);
    glide(ac, this.wind.g.gain, sp * sp * (cockpit ? 0.35 : 0.8), .2);
    glide(ac, this.rain.g.gain, raining ? (cockpit ? 0.5 : 0.22) : 0, .5);
    glide(ac, this.rain.f.frequency, cockpit ? 1500 : 3000, .2);

    // kerb bumps: any wheel crossing on/off the sidewalk
    if (w?.surface && s.wheels) for (let i = 0; i < s.wheels.length && i < 4; i++) {
      const on = w.surface(s.wheels[i].x, s.wheels[i].z) === 'sidewalk';
      if (on !== p.sidewalk[i] && speed > 0.3 && ac.currentTime - this.thudAt > .12) { this.thudAt = ac.currentTime; this.thud(0.2 + speed / 20); }
      p.sidewalk[i] = on;
    }

    // wipers
    if (s.wipers > 0) {
      this.wipe -= dt;
      if (this.wipe <= 0) {
        const half = s.wipers > 1 ? .4 : .7;
        this.wipe = half * 2;
        for (let i = 0; i < 2; i++) burst(ac, this.white, this.ui, 'bandpass', i ? 700 : 950, 2.5, half * .9, .09, i * half, half * .4);
      }
    } else this.wipe = 0;

    // indicator relay
    if (s.signal && s.signal !== 'off') {
      this.tick -= dt;
      if (this.tick <= 0) {
        this.tick += 0.375;
        this.tock = !this.tock;
        burst(ac, this.white, this.ui, 'bandpass', this.tock ? 3400 : 2300, 6, .025, .9);
        ping(ac, this.ui, 'triangle', this.tock ? 1500 : 1100, 700, .03, .12);
      }
    } else { this.tick = 0; this.tock = false; }

    // horn
    glide(ac, this.hornGain.gain, s.horn ? 0.3 : 0, .012);

    // handbrake
    const hb = !!s.handbrake;
    if (p.handbrake !== undefined && hb !== p.handbrake) this.handbrakeClick(hb);
    p.handbrake = hb;

    // seat-belt chime (gives up after a while, the violation system does not)
    if (s.engineOn && !s.seatbelt && speed > 1) {
      this.chime -= dt;
      if (this.chime <= 0 && this.chimes < 20) { this.chime = 1.2; this.chimes++; ping(ac, this.ui, 'sine', 950, 950, .5, .22); }
    } else { this.chime = 0; if (s.seatbelt) this.chimes = 0; }

    this.listener();
    const lv = s.speed || 0;
    this.traffic.update(dt, this.ctx.traffic, s.x || 0, s.z || 0, -Math.sin(s.yaw || 0) * lv, -Math.cos(s.yaw || 0) * lv,
      night, this.ctx.settings?.get('trafficDensity') ?? .6);
  }

  dispose() {
    for (const u of this.off) u();
    this.off.length = 0;
    if (this.gesture) for (const e of ['pointerdown', 'keydown', 'touchend']) window.removeEventListener(e, this.gesture, true);
    this.voice.clear();
    this.ac?.close?.();
    this.ac = null;
  }
}

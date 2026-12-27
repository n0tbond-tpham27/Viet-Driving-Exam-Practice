// Spatialised traffic: up to 8 engine voices, one siren, one horn, one crossing bell.
import { gain, filter, osc, wave, glide, loop } from './synth.js';

const N = 8, RANGE = 60;
//           base Hz, Hz per m/s, level, lowpass, putt depth, putt Hz
const KIND = {
  moto:      [62, 7.0, 0.30, 1900, 0.75, 26],
  car:       [48, 3.6, 0.22, 700, 0.15, 30],
  truck:     [31, 2.0, 0.55, 480, 0.55, 14],
  bus:       [34, 2.1, 0.48, 520, 0.45, 15],
  ambulance: [46, 3.2, 0.25, 800, 0.15, 30],
  bicycle:   [30, 0, 0, 100, 0, 1],
};

function panner(ac, to, ref = 4, rolloff = 1.3) {
  const p = ac.createPanner();
  p.panningModel = 'equalpower'; p.distanceModel = 'inverse';
  p.refDistance = ref; p.rolloffFactor = rolloff; p.maxDistance = 200;
  p.connect(to);
  return p;
}
function place(ac, p, x, y, z) {
  if (p.positionX) { glide(ac, p.positionX, x, 0.06); glide(ac, p.positionY, y, 0.06); glide(ac, p.positionZ, z, 0.06); }
  else p.setPosition(x, y, z);
}

export class TrafficAudio {
  constructor(ac, out, noise) {
    this.ac = ac;
    const w = wave(ac, [1, .7, .55, .4, .32, .22, .18, .12, .09, .06]);
    this.slots = [];
    for (let i = 0; i < N; i++) {
      const pan = panner(ac, out), vol = gain(ac, 0, pan), am = gain(ac, 1, vol), lp = filter(ac, 'lowpass', 800, 0.8, am);
      const a = osc(ac, w, 50, lp), b = osc(ac, 'sawtooth', 75, gain(ac, 0.25, lp));
      const depth = gain(ac, 0, am.gain), lfo = osc(ac, 'square', 20, depth);
      this.slots.push({ pan, vol, am, lp, a, b, lfo, depth, id: null, agent: null, keep: false });
    }
    // siren: two-tone
    this.sirenPan = panner(ac, out, 10, 1);
    this.sirenVol = gain(ac, 0, this.sirenPan);
    this.siren = osc(ac, 'square', 800, filter(ac, 'lowpass', 2200, 0.7, this.sirenVol));
    osc(ac, 'square', 0.9, gain(ac, 170, this.siren.frequency));
    // horn from other road users
    this.hornPan = panner(ac, out, 6, 1);
    this.hornVol = gain(ac, 0, this.hornPan);
    const hlp = filter(ac, 'lowpass', 3200, 0.7, this.hornVol);
    this.hornA = osc(ac, 'square', 520, hlp); this.hornB = osc(ac, 'square', 655, hlp);
    this.hornWait = 3;
    // level crossing bell
    this.bellPan = panner(ac, out, 8, 1);
    this.bellVol = gain(ac, 0, this.bellPan);
    const am = gain(ac, 0.5, this.bellVol);
    osc(ac, 'sine', 1180, am); osc(ac, 'sine', 1765, gain(ac, 0.5, am));
    osc(ac, 'sawtooth', 3.3, gain(ac, -0.5, am.gain));
    this.bellOn = false;
    loop(ac, noise, 0.5).connect(filter(ac, 'bandpass', 350, 0.4, this.ambVol = gain(ac, 0, out)));

    this.found = []; this.near = new Array(N).fill(null); this.dist = new Float64Array(N);
    this.acc = 1; this.t = 0; this.ambulance = null;
  }

  crossing(active, x = 0, z = 0) {
    this.bellOn = !!active;
    place(this.ac, this.bellPan, x, 2.5, z);
    glide(this.ac, this.bellVol.gain, active ? 0.4 : 0, 0.05);
  }

  /** somebody in the simulation really hooted (random city hooting then stays quiet for a while) */
  npcHorn(m, p) {
    if (!m || (p && (m.x - p.x) ** 2 + (m.z - p.z) ** 2 > 4900) || this.t - (this.hornT ?? -9) < 1.2) return;
    this.hornT = this.t; this.hornWait = 6 + Math.random() * 8; this.honk(m);
  }
  setSiren(m) { if (m?.on) this.sirenAgent = m.agent || null; else if (!m || !this.sirenAgent || this.sirenAgent.id === m.id) this.sirenAgent = null; }

  update(dt, traffic, lx, lz, lvx, lvz, night, density) {
    this.t += dt; this.acc += dt;
    glide(this.ac, this.ambVol.gain, (night ? 0.05 : 0.13) * (0.4 + density), 0.8);
    this.hornWait -= dt;
    if (this.sirenAgent && traffic?.get?.(this.sirenAgent.id) !== this.sirenAgent) this.sirenAgent = null;
    if (this.acc < 0.09) return;
    this.acc = 0;
    const ac = this.ac, out = this.found;
    out.length = 0;
    let list = out;
    if (traffic?.query) list = traffic.query(lx, lz, RANGE, out) || out;

    // nearest N by insertion, no sorting allocations
    let count = 0, amb = null, ambD = 1e9;
    for (let i = 0; i < list.length; i++) {
      const g = list[i], d = (g.x - lx) * (g.x - lx) + (g.z - lz) * (g.z - lz);
      if (g.kind === 'ambulance' && g.siren !== false && d < ambD) { amb = g; ambD = d; }
      if (g.kind === 'ped' || g.kind === 'bicycle' || (count === N && d >= this.dist[N - 1])) continue;
      let j = count < N ? count++ : N - 1;
      for (; j > 0 && this.dist[j - 1] > d; j--) { this.dist[j] = this.dist[j - 1]; this.near[j] = this.near[j - 1]; }
      this.dist[j] = d; this.near[j] = g;
    }
    // keep each agent on its own slot
    for (const s of this.slots) { s.keep = false; s.agent = null; }
    for (let i = 0; i < count; i++) {
      const g = this.near[i];
      for (const s of this.slots) if (s.id === g.id) { s.agent = g; s.keep = true; this.near[i] = null; break; }
    }
    for (const s of this.slots) if (!s.keep) {
      s.id = null;
      for (let i = 0; i < count; i++) if (this.near[i]) { s.agent = this.near[i]; s.id = s.agent.id; this.near[i] = null; break; }
    }
    for (const s of this.slots) {
      const g = s.agent;
      if (!g) { glide(ac, s.vol.gain, 0, 0.1); continue; }
      const k = KIND[g.kind] || KIND.car, speed = Math.abs(g.speed || 0);
      const dx = lx - g.x, dz = lz - g.z, d = Math.hypot(dx, dz) || 1;
      // doppler from closing speed
      const vx = -Math.sin(g.yaw) * g.speed, vz = -Math.cos(g.yaw) * g.speed;
      const closing = ((vx - lvx) * dx + (vz - lvz) * dz) / d;
      const dop = 343 / (343 - Math.max(-40, Math.min(40, closing)));
      const gearish = speed < 4 ? speed : 4 + ((speed - 4) % 5) * 0.55; // fake gear changes
      const f = (k[0] + k[1] * gearish * 1.6 + ((g.id | 0) % 7) * 1.3) * dop;
      glide(ac, s.a.frequency, f, 0.09); glide(ac, s.b.frequency, f * 1.503, 0.09);
      glide(ac, s.lfo.frequency, k[5] + speed * 1.5, 0.1);
      glide(ac, s.depth.gain, k[4] * 0.5, 0.1);
      glide(ac, s.am.gain, 1 - k[4] * 0.5, 0.1);
      glide(ac, s.lp.frequency, k[3] + speed * 60, 0.1);
      glide(ac, s.vol.gain, k[2] * (0.6 + Math.min(1, speed / 10) * 0.4), 0.1);
      place(ac, s.pan, g.x, 0.8, g.z);
    }
    if (this.sirenAgent) amb = this.sirenAgent; // audible before it is within query range
    if (amb) {
      place(ac, this.sirenPan, amb.x, 2, amb.z);
      glide(ac, this.sirenVol.gain, 0.35, 0.2);
    } else glide(ac, this.sirenVol.gain, 0, 0.3);
    this.ambulance = amb;

    if (this.hornWait <= 0 && count) {
      this.hornWait = (night ? 14 : 4) + Math.random() * (night ? 20 : 9);
      let g = null;
      for (const s of this.slots) if (s.agent && (!g || Math.random() < 0.3)) g = s.agent;
      if (g) this.honk(g);
    }
  }

  honk(g) {
    const ac = this.ac, p = this.hornVol.gain, t = ac.currentTime + 0.05;
    const big = g.kind === 'truck' || g.kind === 'bus', moto = g.kind === 'moto';
    const f = big ? 277 : moto ? 610 : 415;
    this.hornA.frequency.setValueAtTime(f, t); this.hornB.frequency.setValueAtTime(f * 1.26, t);
    place(ac, this.hornPan, g.x, 1, g.z);
    const level = big ? 0.3 : 0.14, len = big ? 0.7 : 0.11;
    const times = big ? 1 : 1 + (Math.random() * 3 | 0); // bíp / bíp-bíp
    p.cancelScheduledValues(t);
    for (let i = 0; i < times; i++) {
      const a = t + i * (len + 0.09);
      p.setValueAtTime(0, a); p.linearRampToValueAtTime(level, a + 0.01);
      p.setValueAtTime(level, a + len); p.linearRampToValueAtTime(0, a + len + 0.02);
    }
  }
}

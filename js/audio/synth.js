// Small WebAudio building blocks. Nothing here touches the DOM.
export function noiseBuffer(ac, seconds, kind = 'white') {
  const n = Math.floor(ac.sampleRate * seconds), b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0);
  let last = 0;
  if (kind === 'rain') { // sparse decaying droplets
    let env = 0;
    for (let i = 0; i < n; i++) {
      if (Math.random() < 180 / ac.sampleRate) env = 0.25 + Math.random() * 0.75;
      env *= 0.992;
      d[i] = (Math.random() * 2 - 1) * env;
    }
    return b;
  }
  for (let i = 0; i < n; i++) {
    const w = Math.random() * 2 - 1;
    if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
    else d[i] = w;
  }
  return b;
}

export function loop(ac, buffer, rate = 1) {
  const s = ac.createBufferSource();
  s.buffer = buffer; s.loop = true; s.playbackRate.value = rate;
  s.start(0, Math.random() * buffer.duration * 0.9);
  return s;
}
export function gain(ac, v, to) { const g = ac.createGain(); g.gain.value = v; if (to) g.connect(to); return g; }
export function filter(ac, type, freq, q, to) {
  const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; if (to) f.connect(to); return f;
}
export function osc(ac, type, freq, to) {
  const o = ac.createOscillator();
  if (typeof type === 'string') o.type = type; else o.setPeriodicWave(type);
  o.frequency.value = freq; if (to) o.connect(to); o.start();
  return o;
}
export function wave(ac, amps) { // amps[k] = amplitude of harmonic k+1
  const re = new Float32Array(amps.length + 1), im = new Float32Array(amps.length + 1);
  for (let k = 0; k < amps.length; k++) { // scattered phases avoid a buzzy pulse
    const ph = k * k * 0.7;
    re[k + 1] = amps[k] * Math.sin(ph); im[k + 1] = amps[k] * Math.cos(ph);
  }
  return ac.createPeriodicWave(re, im);
}

// smooth parameter change, skipped when nothing moved (keeps automation lists short)
export function glide(ac, param, v, tc = 0.05) {
  const last = param._v;
  if (last !== undefined && Math.abs(v - last) <= Math.abs(last) * 0.004 + 1e-4) return;
  param._v = v;
  param.setTargetAtTime(v, ac.currentTime, tc);
}

// one-shot tone with exponential decay
export function ping(ac, to, type, f0, f1, dur, peak, at = 0) {
  const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
  o.connect(g).connect(to); o.start(t); o.stop(t + dur + 0.02);
}
// one-shot filtered noise burst
export function burst(ac, buf, to, type, freq, q, dur, peak, at = 0, attack = 0.004) {
  const t = ac.currentTime + at, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = buf; f.type = type; f.frequency.value = freq; f.Q.value = q;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + attack); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
  s.connect(f).connect(g).connect(to); s.start(t, Math.random() * Math.max(0, buf.duration - dur - 0.05)); s.stop(t + dur + 0.02);
}

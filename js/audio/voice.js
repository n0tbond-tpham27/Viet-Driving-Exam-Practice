// Voice queue: Piper clips from assets/audio/voice/manifest.json, speechSynthesis fallback.
const LEVEL = { low: 0, normal: 1, high: 2, critical: 3 };
const level = p => typeof p === 'number' ? p : LEVEL[p] ?? 1;
const MAX_AGE = 9000; // ms; queued lines below 'high' go stale after this

export class Voice {
  constructor(base, duck) {
    this.base = base + 'assets/audio/voice/';
    this.duck = duck;               // (bool) => void
    this.ac = null; this.out = null;
    this.manifest = null; this.byText = new Map(); this.buffers = new Map();
    this.queue = []; this.current = null; this.recent = new Map(); this.volume = 1;
    this.ready = this.load();
  }
  async load() {
    try {
      if (typeof fetch !== 'function') return;
      const r = await fetch(this.base + 'manifest.json');
      if (!r.ok) throw new Error(r.status);
      this.manifest = await r.json();
      for (const id in this.manifest) this.byText.set(this.manifest[id].text, id);
    } catch (e) { console.warn('audio: voice manifest missing, using speechSynthesis', e.message); }
  }
  attach(ac, out) { this.ac = ac; this.out = out; this.next(); }

  say(m) {
    if (!m || (!m.id && !m.text)) return;
    const now = performance.now(), key = m.id || m.text, pri = level(m.priority);
    if (now - (this.recent.get(key) ?? -1e9) < 1500) return;
    this.recent.set(key, now);
    const item = { id: m.id, text: m.text, lang: m.lang, pri, t: now };
    let i = this.queue.findIndex(q => q.pri < pri);
    if (i < 0) i = this.queue.length;
    this.queue.splice(i, 0, item);
    if (this.queue.length > 8) this.queue.length = 8;
    if (this.current && pri >= 3 && this.current.pri < 3) this.stopCurrent();
    this.next();
  }

  async next() {
    if (this.current || !this.ac) return;
    const now = performance.now();
    let item;
    while ((item = this.queue.shift())) if (item.pri >= 2 || now - item.t < MAX_AGE) break;
    if (!item) { this.duck(false); return; }
    this.current = item;
    this.duck(true);
    await this.ready;
    const id = this.manifest?.[item.id] ? item.id : this.byText.get(item.text);
    const clip = id && this.manifest[id];
    const buf = clip ? await this.buffer(clip.file) : null;
    if (this.current !== item) return; // interrupted while loading
    const done = () => { if (this.current !== item) return; clearTimeout(item.watch); this.current = null; this.next(); };
    if (buf) {
      const s = this.ac.createBufferSource();
      s.buffer = buf; s.connect(this.out); s.onended = done; s.start();
      item.stop = () => { s.onended = null; s.stop(); };
      item.watch = setTimeout(done, buf.duration * 1000 + 800);
    } else this.speak(item, clip, done);
  }

  speak(item, clip, done) {
    const text = item.text || clip?.text, syn = globalThis.speechSynthesis;
    if (!text || !syn) return done();
    const u = new SpeechSynthesisUtterance(text);
    const vi = (item.lang || clip?.lang) === 'vi';
    u.lang = vi ? 'vi-VN' : 'en-GB'; u.volume = Math.min(1, this.volume);
    const v = syn.getVoices().find(x => x.lang.replace('_', '-').startsWith(vi ? 'vi' : 'en'));
    if (v) u.voice = v;
    u.onend = u.onerror = done;
    item.stop = () => syn.cancel();
    item.watch = setTimeout(done, 1500 + text.length * 110); // onend is unreliable
    syn.speak(u);
  }

  buffer(file) {
    let p = this.buffers.get(file);
    if (!p) {
      p = fetch(this.base + file)
        .then(r => { if (!r.ok) throw new Error(file + ' ' + r.status); return r.arrayBuffer(); })
        .then(a => this.ac.decodeAudioData(a))
        .catch(e => { console.warn('audio: clip failed', e.message); return null; });
      this.buffers.set(file, p);
    }
    return p;
  }

  stopCurrent() {
    const c = this.current;
    if (!c) return;
    this.current = null; clearTimeout(c.watch); c.stop?.();
  }
  clear() { this.queue.length = 0; this.stopCurrent(); this.duck(false); }
}

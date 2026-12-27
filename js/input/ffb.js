// G920 force feedback over WebHID, using Logitech HID++ 2.0 feature 0x8123.
// Protocol layout follows the behaviour of Linux drivers/hid/hid-logitech-hidpp.c (independent implementation).
// Sign convention: constant/align/bump > 0 turns the wheel to the RIGHT (flip with setInvert if the test says otherwise).
export const VENDOR = 0x046d, PID_HID = 0xc262, PID_XBOX = 0xc261;
export const RID_SHORT = 0x10, RID_LONG = 0x11, RID_VLONG = 0x12;
const DEVICE_IDX = 0xff, SW_ID = 0x0a, FEATURE = 0x8123;
export const FN = { GET_INFO: 0x01, RESET_ALL: 0x11, DOWNLOAD: 0x21, SET_STATE: 0x31, DESTROY: 0x41, SET_APERTURE: 0x61, SET_GAIN: 0x81 };
export const FX = { CONSTANT: 0, SINE: 1, SPRING: 6, DAMPER: 7, FRICTION: 8, AUTOSTART: 0x80 };
const MAX_FORCE = 0.85, SLEW = 8 /* full scale per second */, FADE_S = 1, STALE_S = 0.3, MIN_GAP_MS = 12, TIMEOUT_MS = 250;

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const num = v => Number.isFinite(v) ? v : 0;
const put16 = (p, i, v) => { p[i] = (v >> 8) & 255; p[i + 1] = v & 255; };

// parameter blocks (slot 0 = allocate new)
export function constantParams(slot, type, level) {
  const p = new Uint8Array(14); p[0] = slot; p[1] = type;
  put16(p, 6, Math.round(clamp(level, -1, 1) * 0x7fff));
  return p;
}
export function sineParams(slot, type, magnitude, periodMs) {
  const p = new Uint8Array(20); p[0] = slot; p[1] = type;
  put16(p, 6, Math.round(clamp(magnitude, 0, 1) * 0x7fff));
  put16(p, 10, clamp(Math.round(periodMs), 1, 0xffff));
  return p;
}
export function conditionParams(slot, type, k, sat = 1) {
  const p = new Uint8Array(18); p[0] = slot; p[1] = type;
  const s = Math.round(clamp(sat, 0, 1) * 0x7fff), c = Math.round(clamp(k, 0, 1) * 0x7fff);
  put16(p, 6, s); put16(p, 8, c); put16(p, 14, c); put16(p, 16, s);
  return p;
}

export class FFB {
  constructor(ctx = {}, opts = {}) {
    this.ctx = ctx;
    this.hid = opts.hid !== undefined ? opts.hid : (typeof navigator !== 'undefined' ? navigator.hid ?? null : null);
    this.win = opts.win ?? (typeof window !== 'undefined' ? window : null);
    this.doc = opts.doc ?? (typeof document !== 'undefined' ? document : null);
    this.now = opts.now ?? (() => performance.now());
    this.status = { supported: !!this.hid, connected: false, reason: this.hid ? 'no permission yet: press "Connect force feedback"' : 'WebHID not available (use Chrome or Edge on http://localhost)' };
    this.range = 900; this.slots = 0; this.feature = 0; this._route = {}; this._devices = [];
    this._in = { align: 0, damper: 0, friction: 0, vibration: 0, vibrationHz: 30, bump: 0, spring: 0 };
    this._bump = 0; this._age = 99; this._fade = 0; this._force = 0; this._blurred = false; this._test = null; this._pending = null; this._busy = false;
    this._gen = 0; this._lastSend = -1e9; this._lastUpdate = 0; this._off = []; this._ready = false; this._errors = 0; this._lastFx = null;
    this._fx = [
      { name: 'constant', type: FX.CONSTANT, slot: 0, want: 0, sent: null },
      { name: 'spring', type: FX.SPRING, slot: 0, want: 0, sent: null },
      { name: 'damper', type: FX.DAMPER, slot: 0, want: 0, sent: null },
      { name: 'friction', type: FX.FRICTION, slot: 0, want: 0, sent: null },
      { name: 'sine', type: FX.SINE, slot: 0, want: 0, sent: null, period: 33, sentPeriod: 0 },
    ];
    this._gainDirty = true; this._rangeDirty = true;
    this._onReport = e => this._input(e);
  }

  async init() {
    const listen = (t, type, f) => { if (t?.addEventListener) { t.addEventListener(type, f); this._off.push(() => t.removeEventListener(type, f)); } };
    listen(this.win, 'pagehide', () => this.panic());
    listen(this.win, 'blur', () => { this._blurred = true; this.panic(); });
    listen(this.win, 'focus', () => { this._blurred = false; });
    listen(this.doc, 'visibilitychange', () => { if (this.doc.hidden) this.panic(); });
    listen(this.hid, 'connect', () => { if (!this.status.connected) this._reconnect(); });
    listen(this.hid, 'disconnect', e => { if (this._devices.includes(e.device)) this._lost('wheel unplugged'); });
    const s = this.ctx.settings;
    if (s?.onChange) this._off.push(s.onChange('ffbStrength', () => { this._gainDirty = true; }), s.onChange('steeringRange', () => { this._rangeDirty = true; }));
    if (this.win?.setInterval) { // stop forces if the game loop stalls
      const id = this.win.setInterval(() => { if (this._ready && this._fx.some(f => f.slot && f.sent) && this.now() - this._lastUpdate > 500) this.panic(); }, 200);
      this._off.push(() => this.win.clearInterval(id));
    }
    await this._reconnect();
  }

  async _reconnect() {
    if (!this.hid) return false;
    try { return await this.connect(await this.hid.getDevices()); }
    catch (e) { this.status.reason = String(e?.message || e); return false; }
  }

  // must be called from a user gesture (click/keypress)
  async request() {
    if (!this.hid) return false;
    try {
      const list = await this.hid.requestDevice({ filters: [{ vendorId: VENDOR, productId: PID_HID }, { vendorId: VENDOR, productId: PID_XBOX }] });
      const granted = await this.hid.getDevices();
      return await this.connect([...new Set([...list, ...granted])]);
    } catch (e) { this.status.reason = String(e?.message || e); return false; }
  }

  setXboxMode() {
    if (!this.status.connected) this.status.reason = 'wheel is in Xbox mode (046d:c261): install or open Logitech G HUB, then replug';
  }

  async connect(devices) {
    if (this.status.connected || this._connecting) return this.status.connected;
    const wheel = devices.filter(d => d.vendorId === VENDOR && d.productId === PID_HID);
    if (!wheel.length) { if (devices.some(d => d.vendorId === VENDOR && d.productId === PID_XBOX)) this.setXboxMode(); return false; }
    this._connecting = true;
    try {
      this._route = {}; this._devices = [];
      // Windows may expose each vendor report id as its own HIDDevice
      for (const d of wheel) {
        const found = [];
        const walk = cols => { for (const c of cols || []) { for (const r of c.outputReports || []) if (r.reportId === RID_LONG || r.reportId === RID_VLONG) found.push(r); walk(c.children); } };
        walk(d.collections);
        if (!found.length) continue;
        if (!d.opened) await d.open();
        d.addEventListener('inputreport', this._onReport);
        this._devices.push(d);
        for (const r of found) {
          const bytes = (r.items || []).reduce((n, it) => n + it.reportSize * it.reportCount, 0) / 8;
          this._route[r.reportId] = { device: d, size: bytes || (r.reportId === RID_LONG ? 19 : 63) };
        }
      }
      if (!this._route[RID_LONG] || !this._route[RID_VLONG]) throw new Error('HID++ reports 0x11/0x12 not found on this device');
      const root = await this._call(0, 0x01, [FEATURE >> 8, FEATURE & 255]);
      if (!root[0]) throw new Error('force feedback feature 0x8123 not found');
      this.feature = root[0];
      this.slots = (await this._call(this.feature, FN.GET_INFO))[0];
      await this._call(this.feature, FN.RESET_ALL);
      this._forget();
      await this._autocentreOff();
      this._ready = true;
      this.status.connected = true; this.status.reason = 'ok';
      this._pump();
      return true;
    } catch (e) {
      this._lost(String(e?.message || e) + ' (close other apps using the wheel and replug)');
      return false;
    } finally { this._connecting = false; }
  }

  // the firmware's own centring spring is replaced by our spring slot with zero coefficient
  async _autocentreOff() {
    const fx = this._fx[1], gen = this._gen;
    const r = await this._call(this.feature, FN.DOWNLOAD, conditionParams(0, FX.SPRING | FX.AUTOSTART, 0, 0));
    if (gen === this._gen) { fx.slot = r[0]; fx.sent = 0; }
  }

  _lost(reason) {
    this._ready = false; this.status.connected = false; this.status.reason = reason;
    for (const d of this._devices) d.removeEventListener?.('inputreport', this._onReport);
    this._devices = []; this._route = {}; this._forget();
  }

  _forget() {
    this._gen++;
    for (const f of this._fx) { f.slot = 0; f.sent = null; }
    this._gainDirty = this._rangeDirty = true;
    this._force = 0; this._fade = 0;
  }

  // ---- transport ----------------------------------------------------------
  _send(feature, fn, params) {
    const rid = params && params.length > 16 ? RID_VLONG : RID_LONG;
    const route = this._route[rid];
    if (!route) return Promise.reject(new Error('not connected'));
    const buf = new Uint8Array(route.size);
    buf[0] = DEVICE_IDX; buf[1] = feature; buf[2] = (fn & 0xf0) | SW_ID;
    if (params) buf.set(params, 3);
    return route.device.sendReport(rid, buf);
  }

  // one request at a time; resolves with the reply parameters
  async _call(feature, fn, params) {
    while (this._pending) await this._pending.done;
    let finish;
    const req = { feature, func: (fn & 0xf0) | SW_ID };
    req.done = new Promise(r => { finish = r; });
    const reply = new Promise((resolve, reject) => {
      const timer = setTimeout(() => req.fail(new Error('wheel did not reply')), TIMEOUT_MS);
      const end = () => { clearTimeout(timer); this._pending = null; finish(); };
      req.ok = v => { end(); resolve(v); };
      req.fail = e => { end(); reject(e); };
    });
    this._pending = req;
    try { Promise.resolve(this._send(feature, fn, params)).catch(e => req.fail(e)); } catch (e) { req.fail(e); }
    return reply;
  }

  _input(e) {
    const req = this._pending, d = e.data;
    if (!req || !d || d.byteLength < 4) return;
    const b1 = d.getUint8(1), b2 = d.getUint8(2);
    if (b1 === req.feature && b2 === req.func) req.ok(new Uint8Array(d.buffer, d.byteOffset + 3, d.byteLength - 3).slice());
    else if ((b1 === 0xff || b1 === 0x8f) && b2 === req.feature && d.getUint8(3) === req.func) req.fail(new Error('HID++ error ' + d.getUint8(4)));
  }

  // ---- forces -------------------------------------------------------------
  setForces(f) {
    const i = this._in;
    for (const k in i) if (k !== 'bump' && f[k] !== undefined) i[k] = num(f[k]);
    if (f.bump) this._bump = clamp(num(f.bump), -1, 1);
    this._age = 0;
  }

  get invert() { return !!this.ctx.settings?.get('ffbInvert'); }
  setInvert(v) { this.ctx.settings?.set('ffbInvert', !!v); }

  // nudges left then right; resolves when done. Then ask "did it pull LEFT first?" and call confirmTest(answer).
  testForce() {
    if (!this.status.connected) return Promise.resolve(false);
    this._test?.resolve(false);
    return new Promise(resolve => { this._test = { t: 0, resolve }; });
  }
  confirmTest(pulledLeftFirst) { if (!pulledLeftFirst) this.setInvert(!this.invert); }

  // call every frame; driving=false (menus/pause) releases all forces
  update(dt, driving = true) {
    this._lastUpdate = this.now();
    this._age += dt;
    if (!this._ready) return;
    const fx = this._fx, i = this._in;
    const hidden = this.doc?.hidden || this._blurred;
    const live = !hidden && driving && this._age < STALE_S;
    this._fade = live ? Math.min(1, this._fade + dt / FADE_S) : 0;
    const k = this._fade;
    this._bump *= Math.exp(-dt / 0.06);
    let target = live ? clamp(i.align + this._bump, -MAX_FORCE, MAX_FORCE) * k : 0;
    const t = this._test;
    if (t && !hidden) {
      t.t += dt;
      target = t.t < 0.45 ? -0.35 : t.t < 0.8 ? 0 : t.t < 1.25 ? 0.35 : 0;
      if (t.t >= 1.5) { this._test = null; t.resolve(true); }
    }
    this._force += clamp(target - this._force, -SLEW * dt, SLEW * dt);
    if (Math.abs(this._force) < 0.005 && target === 0) this._force = 0;
    fx[0].want = Math.round(this._force * (this.invert ? -1 : 1) * 200) / 200;
    fx[1].want = live ? Math.round(clamp(i.spring, 0, 1) * k * 50) / 50 : 0;
    fx[2].want = live ? Math.round(clamp(i.damper, 0, 1) * k * 50) / 50 : 0;
    fx[3].want = live ? Math.round(clamp(i.friction, 0, 1) * k * 50) / 50 : 0;
    fx[4].want = live ? Math.round(clamp(i.vibration, 0, 1) * k * 30) / 100 : 0; // capped at 30 % of full force
    if (fx[4].want) fx[4].period = Math.round(1000 / clamp(i.vibrationHz || 30, 8, 80) / 2) * 2;
    this._pump();
  }

  // immediate stop: clears every effect on the wheel without waiting for replies
  panic() {
    if (!this._ready) return;
    if (this._test) { this._test.resolve(false); this._test = null; }
    for (const f of this._fx) f.want = 0;
    this._age = 99;
    try { Promise.resolve(this._send(this.feature, FN.RESET_ALL)).catch(() => {}); } catch { /* device gone */ }
    this._forget();
  }

  _dirty(f) { return f.sent !== f.want || (f.name === 'sine' && f.want !== 0 && f.sentPeriod !== f.period); }
  _needs(f) { return this._dirty(f) && (f.slot !== 0 || f.want !== 0); }

  // send at most one command; the next goes out on a later frame once this one is answered
  async _pump() {
    if (!this._ready || this._busy || this._pending) return;
    const now = this.now();
    if (now - this._lastSend < MIN_GAP_MS || this.doc?.hidden || this._blurred) return;
    let fn, params, fx = null;
    const gen = this._gen;
    if (this._gainDirty) {
      const g = Math.round(clamp(this.ctx.settings?.get('ffbStrength') ?? 0.7, 0, 1) * 0xffff);
      fn = FN.SET_GAIN; params = [g >> 8, g & 255, 0, 0]; this._gainDirty = false;
    } else if (this._rangeDirty) {
      this.range = clamp(Math.round(this.ctx.settings?.get('steeringRange') || 900), 180, 900);
      fn = FN.SET_APERTURE; params = [this.range >> 8, this.range & 255]; this._rangeDirty = false;
    } else {
      // constant force has priority but alternates with the others
      const first = this._fx[0];
      if (this._needs(first) && this._lastFx !== first) fx = first;
      else {
        for (let n = 1; n < this._fx.length && !fx; n++) {
          const f = this._fx[(this._rr = ((this._rr || 0) % (this._fx.length - 1)) + 1)];
          if (this._needs(f)) fx = f;
        }
        if (!fx && this._needs(first)) fx = first;
      }
      if (!fx) return;
      const type = fx.slot ? fx.type : fx.type | FX.AUTOSTART, v = fx.want;
      fn = FN.DOWNLOAD;
      params = fx.type === FX.CONSTANT ? constantParams(fx.slot, type, v)
        : fx.type === FX.SINE ? sineParams(fx.slot, type, v, fx.period)
          : conditionParams(fx.slot, type, v, v ? 1 : 0);
      fx.sent = v; fx.sentPeriod = fx.period;
    }
    this._lastFx = fx; this._lastSend = now; this._busy = true;
    try {
      const r = await this._call(this.feature, fn, params);
      if (fx && !fx.slot && gen === this._gen) fx.slot = r[0];
      this._errors = 0;
    } catch (e) {
      if (fx && gen === this._gen) fx.sent = null;
      if (++this._errors > 8) { this.panic(); this._lost('wheel stopped responding: ' + e.message); }
    } finally { this._busy = false; }
  }

  dispose() {
    this.panic();
    for (const f of this._off) f();
    this._off.length = 0;
    this._lost('disposed');
  }
}

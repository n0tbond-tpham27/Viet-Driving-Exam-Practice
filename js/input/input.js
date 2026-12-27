// Driver input: Logitech G920 (Gamepad API), standard gamepad and keyboard.
//
// input.state {steer -1..1 (+ right), throttle, brake, clutch 0..1, gearReq null|-1|0|1..6, device 'g920'|'gamepad'|'keyboard'}
// input.on(action, fn(down, action)) -> off. Held actions (horn, flash, lookLeft/Right/Back) call fn(true) then fn(false);
//   all others only fn(true). Actions: bindings.js LABELS plus selectorUp (toward D) / selectorDown when transmission='auto'.
// input.menuMode = true while a menu/dialog is open: only menu*, confirm, back, pause, restart fire, and forces are released.
//   Keyboard: arrows = menu*, Enter = confirm, Esc/P = pause. Wheel: D-pad, A = confirm, B = back, Menu = pause.
//   ctx.ui.blocking counts as menuMode. Wheel A in the HUD: confirm while moving, handbrake when stopped.
//   Treat both 'back' and 'pause' as back/close in menus. ('back' only fires while menuMode.)
// input.update(dt) must be called every frame, also in menus.
// Calibration (wheel only): input.calibrate.steps; await input.calibrate.start(step) -> {ok, step, reason?, axis?, button?, name?};
//   .status -> null | {step, phase, axis, value}; .cancel(); .reset(). Persisted in settings 'g920map'.
// Raw device for setup screens: input.pad (Gamepad|null: .id .axes .buttons), input.isWheel. getBindings() -> [{action,label,wheel,gamepad,keyboard}].
// Keyboard remapping (settings 'keymap'): await input.captureKey() -> code|null (Esc cancels); input.bindKey(action, slot 0|1, code) -> {ok, reason?, swapped?};
//   input.clearKey(action, slot); input.resetKeys(); input.keyFor(action) -> 'B'. A key already in use trades places, so nothing is left without one by accident.
// Force feedback: input.ffb.status {supported, connected, reason}; input.ffb.request() (needs a click/keypress);
//   await input.ffb.testForce() (pushes left then right) then input.ffb.confirmTest(pulledLeftFirst); input.ffb.setInvert(bool).
import { G920, STANDARD, KEYS, GEAR_OF, FIXED, reservedKey, LABELS, HELD, HAZARD_CHORD, HAT, TOKENS, tokenName, keyName } from './bindings.js';
import { FFB } from './ffb.js';

const HOLD_S = 0.5, DEBOUNCE_S = 0.04, CHORD_S = 0.15;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const DRIVE = ['steerLeft', 'steerRight', 'throttle', 'brake', 'clutch'];
const MENU_OK = /^(menu|confirm|back|pause|restart)/;
const WHEEL_ID = /c262|c261|c29b|c24f|c266|c26d|c26e|g920|g29|g923|racing wheel|driving force/i;
export const PEDALS = ['throttle', 'brake', 'clutch'];
export const CALIBRATION_STEPS = ['steerLeft', 'steerRight', 'centre', ...PEDALS,
  'signalLeft', 'signalRight', 'shiftDown', 'shiftUp', 'handbrake', 'confirm', 'back', 'engine', 'lights', 'highBeam', 'horn', 'wipers', 'seatbelt', 'camera',
  'lookLeft', 'lookRight', 'lookBack', 'pause', 'menuUp', 'menuDown', 'menuLeft', 'menuRight', 'gear1', 'gear2', 'gear3', 'gear4', 'gear5', 'gear6', 'gearR'];
// these may share a button with a driving action
const shares = a => /^menu/.test(a) || a === 'confirm' || a === 'back';

function memStore() { const d = {}; return { get: k => d[k], set: (k, v) => { d[k] = v; }, onChange: () => () => {} }; }

export class Input {
  constructor(ctx = {}, opts = {}) {
    this.ctx = ctx;
    this.nav = opts.nav !== undefined ? opts.nav : (typeof navigator !== 'undefined' ? navigator : null);
    this.win = opts.win ?? (typeof window !== 'undefined' ? window : null);
    this.settings = ctx.settings ?? memStore();
    this.state = { steer: 0, throttle: 0, brake: 0, clutch: 0, gearReq: null, device: 'keyboard' };
    this.menuMode = false;
    this.pad = null; this.isWheel = false;
    this.ffb = new FFB({ ...ctx, settings: this.settings }, opts);
    this._h = new Map(); this._keys = new Set(); this._kbHeld = new Set(); this._kb = false; this._kbGear = null; this._shifter = false;
    this._cur = new Uint8Array(TOKENS); this._down = new Uint8Array(TOKENS); this._holdDone = new Uint8Array(TOKENS);
    this._t0 = new Float64Array(TOKENS); this._tUp = new Float64Array(TOKENS).fill(-1); this._swallow = new Uint8Array(TOKENS);
    this._touched = []; this._snap = null; this._t = 0; this._sig = { signalLeft: -1, signalRight: -1 };
    this._cal = null; this._listeners = [];
    const self = this;
    this.calibrate = {
      steps: CALIBRATION_STEPS,
      start: step => this._calStart(step),
      cancel: () => this._calEnd(false, { reason: 'cancelled' }),
      reset: () => { this.settings.set('g920map', null); this._build(); },
      get status() { const c = self._cal; return c && { step: c.step, phase: c.phase, axis: c.axis, value: c.value }; },
    };
    this._build(); this._buildKeys();
  }

  async init() {
    const w = this.win;
    if (w?.addEventListener) {
      const on = (t, f) => { w.addEventListener(t, f); this._listeners.push([t, f]); };
      on('keydown', e => this._onKey(e, true));
      on('keyup', e => this._onKey(e, false));
      on('blur', () => { for (const c of [...this._keys]) this._onKey({ code: c }, false); });
    }
    await this.ffb.init();
  }

  dispose() {
    for (const [t, f] of this._listeners) this.win.removeEventListener(t, f);
    this._listeners.length = 0; this._h.clear(); this.ffb.dispose();
  }

  on(action, fn) {
    if (!this._h.has(action)) this._h.set(action, new Set());
    this._h.get(action).add(fn);
    return () => this._h.get(action)?.delete(fn);
  }
  setForces(f) { this.ffb.setForces(f); }
  get menuActive() { return !!(this.menuMode || this.ctx.ui?.blocking || this.ctx.ui?.menuOpen || this.ctx.mode === 'menu'); }

  _emit(action, down = true) {
    if (down) {
      if (this.menuActive ? !MENU_OK.test(action) : action === 'back') return;
      if ((action === 'shiftUp' || action === 'shiftDown') && this.settings.get('transmission') === 'auto') action = action === 'shiftUp' ? 'selectorUp' : 'selectorDown';
      if (action === 'shiftUp' || action === 'shiftDown') this._kbGear = null;
    }
    const s = this._h.get(action);
    if (s) for (const f of [...s]) { try { f(down, action); } catch (e) { console.error('input', action, e); } }
  }

  // ---- maps -------------------------------------------------------------
  _build() {
    const user = this.settings.get('g920map') || {};
    this.map = { steer: user.steer ?? G920.steer, hatAxis: user.hatAxis ?? G920.hatAxis, gears: { ...G920.gears, ...user.gears },
      tap: { ...G920.tap, ...user.tap }, hold: { ...G920.hold, ...user.hold } };
    for (const p of PEDALS) this.map[p] = user[p] ?? G920[p];
    this._index();
  }

  _index() {
    const src = this.isWheel || !this.pad ? this.map : STANDARD;
    this._tap = Array.from({ length: TOKENS }, () => []); this._hold = Array.from({ length: TOKENS }, () => []);
    for (const [a, list] of Object.entries(src.tap)) for (const t of list) this._tap[t].push(a);
    for (const [a, list] of Object.entries(src.hold)) for (const t of list) this._hold[t].push(a);
  }

  getBindings() {
    const wheel = this.isWheel || !this.pad, src = wheel ? this.map : STANDARD;
    return Object.keys(LABELS).map(action => {
      const parts = (src.tap[action] ?? []).map(t => tokenName(t, wheel));
      for (const t of src.hold[action] ?? []) parts.push(`${tokenName(t, wheel)} (hold)`);
      let w = parts.join(' / ');
      if (action === 'steerLeft' || action === 'steerRight') w = wheel ? 'Steering wheel' : 'Left stick';
      else if (action === 'throttle') w = wheel ? 'Right pedal' : 'RT';
      else if (action === 'brake') w = wheel ? 'Middle pedal' : 'LT';
      else if (action === 'clutch') w = wheel ? 'Left pedal' : 'Right stick down';
      else if (action === 'hazard' && !w) w = HAZARD_CHORD;
      else if (action in GEAR_OF && wheel) w = action === 'gearN' ? 'Shifter in neutral' : (this.map.gears[action.slice(4)] ?? []).map(t => tokenName(t, true)).join(' / ');
      return { action, label: LABELS[action], wheel: wheel ? w : '', gamepad: wheel ? '' : w, keyboard: (this.keys[action] ?? []).filter(Boolean).map(keyName).join(' / '), keys: [0, 1].map(i => { const c = this.keys[action]?.[i]; return c ? keyName(c) : ''; }), fixed: FIXED.has(action) };
    });
  }

  // ---- keyboard ----------------------------------------------------------
  _buildKeys() {
    const user = this.settings.get('keymap') || {};
    this.keys = {}; this._gearKey = new Map();
    for (const a in KEYS) this.keys[a] = !FIXED.has(a) && Array.isArray(user[a]) ? user[a].slice(0, 2) : KEYS[a].slice();
    this._drive = new Set(DRIVE.flatMap(a => this.keys[a]).filter(Boolean));
    for (const a in GEAR_OF) for (const c of this.keys[a]) if (c) this._gearKey.set(c, GEAR_OF[a]);
  }
  _saveKeys(patch) {
    this.settings.set('keymap', { ...(this.settings.get('keymap') || {}), ...patch });
    for (const c of [...this._keys]) this._onKey({ code: c }, false); // nothing stays pressed under its old meaning
    this._kbGear = null; this._buildKeys();
  }
  keyFor(action) { return (this.keys[action] ?? []).filter(Boolean).map(keyName)[0] ?? ''; }
  bindKey(action, slot, code) {
    if (!KEYS[action] || FIXED.has(action)) return { ok: false, reason: 'That one is fixed.' };
    if (reservedKey(code)) return { ok: false, reason: `${keyName(code || '?')} is reserved. Pick another key.` };
    const menuSafe = (a, c) => !((a === 'pause' || a === 'restart') && /^Arrow/.test(c || '')); // both also work in menus, where arrows move
    if (!menuSafe(action, code)) return { ok: false, reason: 'Arrow keys move around the menus, so pick another key for this.' };
    const mine = [this.keys[action][0] ?? null, this.keys[action][1] ?? null], old = mine[slot], patch = {};
    let swapped = null;
    if (mine[1 - slot] === code) mine[1 - slot] = old; // same action, other column
    else for (const a in this.keys) {
      if (a === action || FIXED.has(a)) continue;
      const i = this.keys[a].indexOf(code);
      if (i >= 0) { const k = [this.keys[a][0] ?? null, this.keys[a][1] ?? null]; const give = menuSafe(a, old) ? old : null; k[i] = give; patch[a] = k; swapped = { action: a, label: LABELS[a], key: give ? keyName(give) : '' }; }
    }
    mine[slot] = code; patch[action] = mine; this._saveKeys(patch);
    return { ok: true, swapped };
  }
  clearKey(action, slot) { if (!KEYS[action] || FIXED.has(action)) return; const k = [this.keys[action][0] ?? null, this.keys[action][1] ?? null]; k[slot] = null; this._saveKeys({ [action]: k }); }
  resetKeys() { this.settings.set('keymap', null); this._kbGear = null; this._buildKeys(); }
  // Next key pressed, kept away from the game and the menus. Resolves null on Esc, on cancelCapture() or after 10 s.
  captureKey() {
    this.cancelCapture();
    return new Promise(resolve => {
      const w = this.win, seen = new Set();
      const stop = e => { e.preventDefault?.(); e.stopImmediatePropagation?.(); };
      const down = e => { stop(e); if (e.repeat || e.isComposing) return; seen.add(e.code); done(e.code === 'Escape' ? null : e.code); };
      const up = e => { if (seen.delete(e.code)) stop(e); w.removeEventListener('keyup', up, true); };
      const done = code => { if (!this._cap) return; this._cap = null; clearTimeout(timer); w.removeEventListener('keydown', down, true); resolve(code); };
      const timer = setTimeout(() => done(null), 10000);
      this._cap = done; w.addEventListener('keydown', down, true); w.addEventListener('keyup', up, true);
    });
  }
  cancelCapture() { this._cap?.(null); }
  _onKey(e, down) {
    const code = e.code;
    if (down) {
      const t = e.target;
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || (t && /INPUT|TEXTAREA|SELECT/.test(t.tagName))) return;
      if (code === 'Space' || code.startsWith('Arrow') || code === 'Backspace') e.preventDefault?.();
      if (this._cal) { if (code === 'Escape') this._calEnd(false, { reason: 'cancelled' }); return; }
      this._keys.add(code);
      if (this._drive.has(code) && !this.menuActive) { this._kb = true; this._snap = null; }
      if (this._gearKey.has(code)) this._kbGear = this._gearKey.get(code);
    } else if (!this._keys.delete(code)) return;
    for (const a in this.keys) {
      if (a === 'throttle' || a === 'brake' || a === 'clutch' || a.startsWith('steer') || a in GEAR_OF || !this.keys[a].includes(code)) continue;
      if (down) { if (HELD.has(a)) this._kbHeld.add(a); this._emit(a, true); }
      else if (this._kbHeld.delete(a)) this._emit(a, false);
    }
  }
  _key(name) { for (const c of this.keys[name]) if (this._keys.has(c)) return 1; return 0; }

  // ---- polling -----------------------------------------------------------
  _findPad() {
    const pads = this.nav?.getGamepads?.() ?? [];
    let best = null, score = 0;
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      if (!p || p.connected === false) continue;
      const s = p.mapping !== 'standard' && WHEEL_ID.test(p.id) ? 3 : p.mapping === 'standard' ? 2 : p.axes.length >= 3 ? 1 : 0;
      if (s > score) { best = p; score = s; }
    }
    return best;
  }

  _setPad(p) {
    const old = this.pad;
    const changed = !old !== !p || (old && p && (old.index !== p.index || old.id !== p.id));
    this.pad = p;
    if (!changed) return;
    this._releaseAll();
    this.isWheel = !!p && p.mapping !== 'standard';
    this._touched.length = 0; this._snap = null; this._shifter = false; this._kb = !p;
    this._index();
    if (p) {
      this.state.device = this.isWheel ? 'g920' : 'gamepad';
      if (/c261/i.test(p.id)) this.ffb.setXboxMode();
      this.ctx.bus?.emit('input:connected', { id: p.id, device: this.state.device });
    } else {
      this.state.device = 'keyboard';
      this._calEnd(false, { reason: 'disconnected' });
      this.ctx.bus?.emit('input:disconnected', { id: old.id });
    }
  }

  _releaseAll() {
    for (let t = 0; t < TOKENS; t++) if (this._down[t]) this._release(t, true);
  }

  // value of an axis; NaN until the browser has ever reported it (Chrome reports exactly 0 before first movement)
  _axis(i) {
    const v = this.pad.axes[i];
    if (v === undefined) return NaN;
    if (v !== 0) this._touched[i] = true;
    return this._touched[i] ? v : NaN;
  }

  _pedal(spec) {
    const v = this._axis(spec.axis);
    if (Number.isNaN(v)) return 0;
    return clamp(((v - spec.rest) / (spec.full - spec.rest) - 0.03) / 0.95, 0, 1);
  }

  _readTokens() {
    const cur = this._cur, p = this.pad;
    cur.fill(0);
    for (let i = 0; i < p.buttons.length && i < HAT; i++) cur[i] = p.buttons[i].pressed ? 1 : 0;
    if (!this.isWheel) return;
    const h = p.axes[this.map.hatAxis];
    if (h !== undefined && h !== 0 && Math.abs(h) <= 1.01) {
      const d = Math.round((h + 1) * 3.5); // 0=up, clockwise in 45° steps
      if (d === 7 || d === 0 || d === 1) cur[HAT] = 1;
      if (d >= 1 && d <= 3) cur[HAT + 1] = 1;
      if (d >= 3 && d <= 5) cur[HAT + 2] = 1;
      if (d >= 5 && d <= 7) cur[HAT + 3] = 1;
    }
  }

  _buttons() {
    const now = this._t;
    for (let t = 0; t < TOKENS; t++) {
      const c = this._cur[t];
      if (c && !this._down[t]) {
        if (this._tUp[t] >= 0 && now - this._tUp[t] < DEBOUNCE_S) continue;
        this._down[t] = 1; this._t0[t] = now; this._holdDone[t] = 0; this._swallow[t] = 0;
        this._kb = false;
        if (!this._hold[t].length) this._fire(t);
        else if (this.menuActive) { this._fire(t); this._swallow[t] = 1; } // menus react on press, not on release
        else for (const a of this._tap[t]) if (HELD.has(a)) this._emit(a, true);
      } else if (!c && this._down[t]) this._release(t, false);
      else if (c && !this._holdDone[t] && !this._swallow[t] && this._hold[t].length && now - this._t0[t] >= HOLD_S) {
        this._holdDone[t] = 1;
        for (const a of this._hold[t]) this._emit(a, true);
      }
    }
  }

  _fire(t) {
    const list = this._tap[t];
    // one button for confirm and handbrake: handbrake when (nearly) stopped, confirm when moving or in a menu
    const both = list.includes('confirm') && list.includes('handbrake');
    const moving = Math.abs(this.ctx.player?.state?.kmh || 0) >= 5;
    for (const a of list) {
      if (both && !this.menuActive && a === (moving ? 'handbrake' : 'confirm')) continue;
      if (a === 'signalLeft' || a === 'signalRight') {
        const other = a === 'signalLeft' ? 'signalRight' : 'signalLeft';
        const chord = this._sig[other] >= 0 && this._t - this._sig[other] < CHORD_S;
        this._sig[a] = this._t;
        if (chord) { this._sig.signalLeft = this._sig.signalRight = -1; this._emit('hazard'); continue; }
      }
      this._emit(a, true);
    }
  }

  // buttons with a hold action fire their tap actions on a short release
  _release(t, silent) {
    this._down[t] = 0; this._tUp[t] = this._t;
    if (this._swallow[t]) return;
    const hasHold = this._hold[t].length > 0;
    if (hasHold && !this._holdDone[t] && !silent) this._fire(t);
    for (const a of this._tap[t]) if (HELD.has(a)) this._emit(a, false);
    if (this._holdDone[t]) for (const a of this._hold[t]) if (HELD.has(a)) this._emit(a, false);
  }

  update(dt) {
    dt = dt > 0 ? Math.min(dt, 0.1) : 0;
    this._t += dt;
    this._setPad(this._findPad());
    const st = this.state;
    if (this._cal) {
      this._calUpdate(dt);
      st.steer = st.throttle = st.brake = st.clutch = 0;
      this.ffb.update(dt, false);
      return;
    }
    if (this.pad) { this._readTokens(); this._buttons(); }

    let steer = 0, throttle = 0, brake = 0, clutch = 0, gear = null;
    if (this.pad) {
      const p = this.pad;
      if (this.isWheel) {
        const m = this.map.steer, raw = this._axis(m.axis);
        if (!Number.isNaN(raw)) {
          const d = raw - m.centre;
          const right = d * (m.right - m.centre) > 0;
          const side = right ? m.right : m.left;
          const v = clamp(Math.abs(d / ((side - m.centre) || 1)), 0, 1) * (right ? 1 : -1);
          // without WebHID the wheel keeps its own 900° range, so scale to the requested range in software
          const range = this.settings.get('steeringRange') || 900;
          const dev = this.ffb.status.connected ? this.ffb.range : 900;
          steer = this._shape(clamp(v * dev / range, -1, 1), 0.004, this.settings.get('steerLinearity') || 1);
        }
        throttle = this._pedal(this.map.throttle);
        brake = Math.pow(this._pedal(this.map.brake), this.settings.get('brakeGamma') || 1.4);
        clutch = this._pedal(this.map.clutch);
        let g = 0;
        for (const k in this.map.gears) for (const t of this.map.gears[k]) if (this._cur[t]) g = k === 'R' ? -1 : +k;
        if (g) this._shifter = true;
        if (this._shifter) gear = g;
      } else {
        steer = this._shape(p.axes[0] || 0, 0.12, 1.6);
        throttle = clamp(((p.buttons[7]?.value || 0) - 0.05) / 0.95, 0, 1);
        brake = clamp(((p.buttons[6]?.value || 0) - 0.05) / 0.95, 0, 1);
        clutch = clamp(((p.axes[3] || 0) - 0.2) / 0.7, 0, 1);
      }
      if (this._kb) { // any movement on the device takes control back from the keyboard
        const s = this._snap;
        if (!s) this._snap = [steer, throttle, brake, clutch];
        else if (Math.abs(steer - s[0]) > 0.04 || Math.abs(throttle - s[1]) > 0.08 || Math.abs(brake - s[2]) > 0.08 || Math.abs(clutch - s[3]) > 0.08) this._kb = false;
      }
    } else this._kb = true;

    if (this._kb) {
      if (!this.menuActive) {
        const dir = this._key('steerRight') - this._key('steerLeft');
        const kmh = Math.abs(this.ctx.player?.state?.kmh || 0);
        const rate = dir === 0 || dir * st.steer < 0 ? 3.2 : 2 / (1 + kmh / 60);
        st.steer += clamp(dir - st.steer, -rate * dt, rate * dt);
        st.throttle += clamp(this._key('throttle') - st.throttle, -5 * dt, 2 * dt);
        st.brake += clamp(this._key('brake') - st.brake, -6 * dt, 2.5 * dt);
        st.clutch += clamp(this._key('clutch') - st.clutch, -1.2 * dt, 8 * dt); // slow release so a manual can pull away
      }
      st.gearReq = this._kbGear ?? gear;
      st.device = 'keyboard';
    } else {
      st.steer = steer; st.throttle = throttle; st.brake = brake; st.clutch = clutch;
      st.gearReq = gear;
      st.device = this.isWheel ? 'g920' : 'gamepad';
    }
    this.ffb.update(dt, !this.menuActive);
  }

  _shape(v, dz, exp) {
    const a = Math.abs(v);
    if (a <= dz) return 0;
    return Math.sign(v) * Math.pow(clamp((a - dz) / (1 - dz), 0, 1), exp);
  }

  // ---- calibration -------------------------------------------------------
  _calStart(step) {
    this._calEnd(false, { reason: 'cancelled' });
    return new Promise(resolve => {
      this._setPad(this._findPad());
      const known = CALIBRATION_STEPS.includes(step) || (step in LABELS && !FIXED.has(step));
      if (!known || !this.pad || !this.isWheel) return resolve({ ok: false, step, reason: known ? 'no wheel detected (press a wheel button)' : 'unknown step' });
      this._releaseAll();
      this._readTokens();
      this._cal = { step, resolve, phase: 'waiting', axis: null, value: 0, t: 0, still: 0, last: 0, peak: 0, rest: 0,
        base: Array.from(this.pad.axes), tok: this._cur.slice() };
    });
  }

  _calEnd(ok, data) {
    const c = this._cal;
    if (!c) return;
    this._cal = null;
    if (this.pad) { // buttons still held from calibration must not fire afterwards
      this._readTokens();
      for (let t = 0; t < TOKENS; t++) if (this._cur[t]) { this._down[t] = 1; this._swallow[t] = 1; }
    }
    c.resolve({ ok, step: c.step, ...data });
  }

  _save(patch) {
    this.settings.set('g920map', { ...(this.settings.get('g920map') || {}), ...patch });
    this._build();
  }

  _calUpdate(dt) {
    const c = this._cal, p = this.pad;
    c.t += dt;
    if (c.t > 20) return this._calEnd(false, { reason: 'timeout' });
    const step = c.step, isPedal = PEDALS.includes(step), isSteer = step === 'steerLeft' || step === 'steerRight';

    if (step === 'centre') {
      const i = this.map.steer.axis, v = this._axis(i) || 0;
      c.still = Math.abs(v - c.last) < 0.004 ? c.still + dt : 0;
      c.last = c.value = v;
      if (c.still > 0.6 && Math.abs(v) < 0.3) { this._save({ steer: { ...this.map.steer, centre: v } }); this._calEnd(true, { axis: i, centre: v }); }
      return;
    }

    if (isSteer || isPedal) {
      if (c.axis === null) {
        for (let i = 0; i < p.axes.length; i++) {
          const v = p.axes[i];
          if (i === this.map.hatAxis || (isPedal && i === this.map.steer.axis)) continue;
          // an axis reading exactly 0 has not reported yet: its first value marks the start position
          // (a separate pedal starts at ±1, combined pedals near 0)
          if (c.base[i] === 0 && v !== 0 && isPedal) c.base[i] = Math.abs(v) > 0.5 ? Math.sign(v) : v;
          if (Math.abs(v - c.base[i]) > (isSteer ? 0.12 : 0.35)) { c.axis = i; c.rest = c.base[i]; c.peak = v; c.phase = isSteer ? 'hold' : 'release'; break; }
        }
        return;
      }
      const v = p.axes[c.axis];
      c.value = v;
      if (Math.abs(v - c.rest) > Math.abs(c.peak - c.rest)) c.peak = v;
      c.still = Math.abs(v - c.last) < 0.01 ? c.still + dt : 0;
      c.last = v;
      if (isSteer) {
        if (c.still > 0.8 && Math.abs(c.peak - c.rest) > 0.12) {
          const same = this.map.steer.axis === c.axis;
          const centre = same ? this.map.steer.centre : 0;
          const key = step === 'steerLeft' ? 'left' : 'right', other = key === 'left' ? 'right' : 'left';
          const s = { axis: c.axis, centre, left: same ? this.map.steer.left : -1, right: same ? this.map.steer.right : 1 };
          s[key] = c.peak;
          if ((s[other] - centre) * (c.peak - centre) >= 0) s[other] = -Math.sign(c.peak - centre);
          this._save({ steer: s });
          this._calEnd(true, { axis: c.axis, [key]: c.peak });
        }
      } else {
        const travel = Math.abs(c.peak - c.rest);
        if (travel > 0.35 && c.still > 0.5 && Math.abs(v - c.rest) < 0.25 * travel) {
          const spec = { axis: c.axis, rest: v, full: c.peak };
          this._save({ [step]: spec });
          this._calEnd(true, spec);
        }
      }
      return;
    }

    // buttons, hat directions and shifter gears
    this._readTokens();
    for (let t = 0; t < TOKENS; t++) {
      if (!this._cur[t]) { c.tok[t] = 0; continue; }
      if (c.tok[t]) continue;
      if (step.startsWith('gear')) {
        const gears = {};
        for (const k in this.map.gears) gears[k] = this.map.gears[k].filter(x => x !== t);
        gears[step.slice(4)] = [t];
        this._save({ gears });
      } else {
        const tap = {}, hold = {}, isHold = step === 'highBeam' || step === 'flash';
        const keep = isHold || shares(step);
        for (const a in this.map.tap) tap[a] = keep || shares(a) ? this.map.tap[a] : this.map.tap[a].filter(x => x !== t);
        for (const a in this.map.hold) hold[a] = keep ? this.map.hold[a] : this.map.hold[a].filter(x => x !== t);
        tap[step] = [t];
        if (step in hold) hold[step] = [];
        this._save({ tap, hold });
      }
      return this._calEnd(true, { button: t, name: tokenName(t, true) });
    }
  }
}
